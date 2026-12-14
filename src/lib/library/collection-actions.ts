"use server";
import { createClient } from "@/lib/supabase/server";
import { revalidateCollection, revalidateLibrary, revalidateProfilePages } from "@/lib/reactivity/revalidate";
import type { ItemType } from "@/lib/catalog/types";
import type { LibraryItem } from "@/lib/library/types";
import { getLibraryItems } from "@/lib/library/get-library-items";
import { listCollections, getCollectionsForItem, type CollectionCard } from "@/lib/library/collections";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("unauthenticated");
  return { supabase, userId: user.id };
}

export async function createCollection(name: string): Promise<{ id: string } | { error: string }> {
  const clean = name.trim();
  if (!clean || clean.length > 80) return { error: "invalid_name" };
  const { supabase, userId } = await requireUser();
  const { data, error } = await supabase
    .from("collections")
    .insert({ user_id: userId, name: clean })
    .select("id")
    .single();
  if (error || !data) return { error: "create_failed" };
  revalidateLibrary();
  return { id: data.id };
}

export async function renameCollection(id: string, name: string): Promise<{ error?: string }> {
  const clean = name.trim();
  if (!clean || clean.length > 80) return { error: "invalid_name" };
  const { supabase } = await requireUser();
  const { error } = await supabase
    .from("collections")
    .update({ name: clean, updated_at: new Date().toISOString() })
    .eq("id", id); // RLS restringe al dueño
  if (error) return { error: "rename_failed" };
  revalidateCollection(id);
  return {};
}

// Patrón de `renameCollection`: mismo gateo (RLS + `requireUser`), mismo par
// validación-cliente/error-servidor. `char_length(description) <= 500` es la
// restricción de la tabla (`20260718_collections.sql`); se valida antes de
// llegar a la BD para no gastar un roundtrip en un texto que se va a rechazar
// igual. Vaciar el campo (textarea en blanco) es válido: guarda `null`, no
// una cadena vacía, para que el resto del código siga tratando "sin
// descripción" como ya lo hacía (`detail.description &&` en CollectionDetail).
export async function updateCollectionDescription(id: string, text: string): Promise<{ error?: string }> {
  const clean = text.trim();
  if (clean.length > 500) return { error: "invalid_description" };
  const { supabase } = await requireUser();
  const { error } = await supabase
    .from("collections")
    .update({ description: clean || null, updated_at: new Date().toISOString() })
    .eq("id", id); // RLS restringe al dueño
  if (error) return { error: "description_failed" };
  revalidateCollection(id);
  return {};
}

// «Usar en el sorteo» (§7.28): marca la colección como pool acotado del sorteo.
// Opt-in por colección — con 19 colecciones, ofrecerlas todas en el filtro lo
// hacía inservible. Revalida también el perfil, que es donde vive el Rincón y
// por tanto el selector del sorteo.
export async function setCollectionSorteable(id: string, isSorteable: boolean): Promise<{ error?: string }> {
  const { supabase } = await requireUser();
  const { error } = await supabase
    .from("collections")
    .update({ is_sorteable: isSorteable, updated_at: new Date().toISOString() })
    .eq("id", id); // RLS restringe al dueño
  if (error) return { error: "sorteable_failed" };
  revalidateCollection(id);
  // El Rincón (y con él el selector del sorteo) vive en el perfil, que se
  // enruta por username — aquí solo tenemos el id, así que patrón dinámico.
  revalidateProfilePages();
  return {};
}

export async function deleteCollection(id: string): Promise<{ error?: string }> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("collections").delete().eq("id", id);
  if (error) return { error: "delete_failed" };
  revalidateLibrary();
  return {};
}

// Atajo «＋ Añadir ítems» del detalle de colección: busca en TODA la
// biblioteca del usuario por título y descarta lo que la colección YA tiene
// (si no, cada tecleo repetiría en la lista lo que el propio detalle ya
// enseña debajo). La exclusión se recalcula en cada búsqueda contra
// `collection_items` en vez de fiarse de una lista pasada por el cliente: así
// un ítem añadido a mitad de sesión no puede reaparecer en un tecleo
// posterior por estado del cliente desactualizado.
export async function searchAddableLibraryItems(collectionId: string, query: string): Promise<LibraryItem[]> {
  const { supabase, userId } = await requireUser();
  const { data: existing } = await supabase
    .from("collection_items")
    .select("item_type, item_id")
    .eq("collection_id", collectionId); // RLS restringe a colecciones del dueño
  const excluded = new Set((existing ?? []).map((r) => `${r.item_type}:${r.item_id}`));

  // Sin `limit` aquí: se recorta DESPUÉS de excluir, o una colección con
  // varias decenas de ítems recientes vaciaría casi entera la primera página
  // de resultados antes de aplicar el tope.
  const items = await getLibraryItems(supabase, userId, { search: query });
  return items.filter((item) => !excluded.has(`${item.itemType}:${item.itemId}`)).slice(0, 20);
}

// La hoja D marca/desmarca varias: aquí solo se AÑADEN las marcadas nuevas
// (upsert idempotente por la PK compuesta). El desmarcado se maneja en S2 con
// setItemCollections; en S1 basta con añadir.
export async function addItemToCollections(
  itemType: ItemType,
  itemId: string,
  collectionIds: string[],
): Promise<{ error?: string }> {
  if (collectionIds.length === 0) return {};
  const { supabase } = await requireUser();
  const rows = collectionIds.map((collection_id) => ({
    collection_id,
    item_type: itemType,
    item_id: itemId,
  }));
  const { error } = await supabase
    .from("collection_items")
    .upsert(rows, { onConflict: "collection_id,item_type,item_id", ignoreDuplicates: true });
  if (error) return { error: "add_failed" };
  // Tocar updated_at de las colecciones afectadas para el orden «Recientes».
  await supabase.from("collections").update({ updated_at: new Date().toISOString() }).in("id", collectionIds);
  // El detalle de cada colección tocada, no solo el listado: la obra acaba de
  // entrar ahí y su rejilla la tiene que enseñar.
  for (const id of collectionIds) revalidateCollection(id);
  return {};
}

// La hoja D en modo "Hecho" (S2, Task 3): deja el ítem EXACTAMENTE en las
// colecciones marcadas — calcula altas/bajas contra el estado actual en vez
// de vaciar-y-reinsertar, para no perder `position`/`added_at` de lo que ya
// estaba. RLS gatea al dueño en ambas tablas.
export async function setItemCollections(
  itemType: ItemType,
  itemId: string,
  collectionIds: string[],
): Promise<{ error?: string }> {
  const { supabase, userId } = await requireUser();
  let current: Set<string>;
  try {
    current = await getCollectionsForItem(supabase, userId, itemType, itemId);
  } catch {
    return { error: "set_failed" };
  }
  const next = new Set(collectionIds);
  const toAdd = collectionIds.filter((id) => !current.has(id));
  const toRemove = [...current].filter((id) => !next.has(id));

  if (toAdd.length > 0) {
    const rows = toAdd.map((collection_id) => ({ collection_id, item_type: itemType, item_id: itemId }));
    const { error } = await supabase
      .from("collection_items")
      .upsert(rows, { onConflict: "collection_id,item_type,item_id", ignoreDuplicates: true });
    if (error) return { error: "set_failed" };
  }

  if (toRemove.length > 0) {
    const { error } = await supabase
      .from("collection_items")
      .delete()
      .in("collection_id", toRemove)
      .eq("item_type", itemType)
      .eq("item_id", itemId);
    if (error) return { error: "set_failed" };
  }

  const touched = [...toAdd, ...toRemove];
  if (touched.length > 0) {
    await supabase.from("collections").update({ updated_at: new Date().toISOString() }).in("id", touched);
  }
  // Las bajas cuentan igual que las altas: la colección de la que se quitó la
  // obra también pinta una rejilla distinta ahora.
  if (touched.length > 0) for (const id of touched) revalidateCollection(id);
  else revalidateLibrary();
  return {};
}

export type SheetCollection = CollectionCard & { checked: boolean };

// Datos de la hoja «Añadir a colección», pedidos por el CLIENTE al abrirla
// (no precargados desde el server component de la ficha/grid): son solo
// necesarios si el usuario de verdad la abre, y así el mismo componente sirve
// a los dos disparadores (ficha y `LibraryItemCard`, este último ya cliente)
// sin duplicar el fetch en cada page.tsx. Mismo patrón que `searchSagas`
// (lectura vía server action, sin `revalidatePath`).
export async function getCollectionsForSheet(
  itemType: ItemType,
  itemId: string,
): Promise<{ collections: SheetCollection[] } | { error: string }> {
  const { supabase, userId } = await requireUser();
  try {
    const [cards, checkedIds] = await Promise.all([
      listCollections(supabase, userId),
      getCollectionsForItem(supabase, userId, itemType, itemId),
    ]);
    return {
      collections: cards.map((c) => ({ ...c, checked: checkedIds.has(c.id) })),
    };
  } catch {
    return { error: "load_failed" };
  }
}

export async function selectionTargets() {
  const { supabase, userId } = await requireUser();
  const { data, error } = await supabase
    .from("collections")
    .select("id,name")
    .eq("user_id", userId)
    .order("name");
  if (error) throw error;
  return data;
}

export async function addSelection(ids: string[], collection: string) {
  if (!Array.isArray(ids) || !ids.length) return false;
  const { supabase, userId } = await requireUser();
  const { data: target } = await supabase
    .from("collections")
    .select("id")
    .eq("user_id", userId)
    .eq("id", collection)
    .maybeSingle();
  if (!target) return false;
  const rows = [];
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const { data } = await supabase
      .from("passes")
      .select("item_type,item_id")
      .eq("user_id", userId)
      .eq("is_active", true)
      .in("id", batch);
    if (!data || data.length !== batch.length) return false;
    rows.push(...data.map((row) => ({ ...row, collection_id: target.id })));
  }
  const { error } = await supabase
    .from("collection_items")
    .upsert(rows, { onConflict: "collection_id,item_type,item_id", ignoreDuplicates: true });
  if (error) return false;
  await supabase
    .from("collections")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", target.id)
    .eq("user_id", userId);
  revalidateCollection(target.id);
  return true;
}
