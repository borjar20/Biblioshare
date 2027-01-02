import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;
const size = 20;

export async function listOwnMedia(client: Client, userId: string, value?: string) {
  const page = value && /^[1-9]\d{0,5}$/.test(value) ? Number(value) : 1;
  const start = (page - 1) * size;
  // Se pide una fila extra para paginar sin contar todo el historial.
  const [photos, voice] = await Promise.all([
    client.from("experience_photos").select("id,created_at")
      .eq("author_id", userId).eq("status", "ready")
      .order("created_at", { ascending: false }).order("id").range(start, start + size),
    client.from("comments").select("id,created_at")
      .eq("author_id", userId).not("audio_path", "is", null)
      .order("created_at", { ascending: false }).order("id").range(start, start + size),
  ]);
  if (photos.error || voice.error) return null;
  return {
    page,
    more: photos.data.length > size || voice.data.length > size,
    items: [
      ...photos.data.slice(0, size).map(row => ({
        label: "Foto", date: row.created_at, href: "/api/experience-photos/" + row.id + "/own",
      })),
      ...voice.data.slice(0, size).map(row => ({
        label: "Nota de voz", date: row.created_at, href: "/api/voice-notes/" + row.id,
      })),
    ],
  };
}
