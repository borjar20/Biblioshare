"use server";

import { revalidateFeed } from "@/lib/reactivity/revalidate";
import { createClient } from "@/lib/supabase/server";
import { edition, workKey } from "./community";
import { getDuel } from "./queries";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function saveHomeAction(form: FormData) {
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user || user.id !== form.get("viewer")) return false;
  const kind = form.get("kind");
  const id = String(form.get("id"));
  const body = String(form.get("body") ?? "").trim();
  const { day, index } = edition(new Date());
  if (kind === "open" || kind === "thank" || kind === "delete") {
    if (!uuid.test(id)) return false;
    const table = db.from("home_letters");
    const op =
      kind === "delete"
        ? table.delete()
        : table.update(kind === "thank" ? { opened: true, thanked: true } : { opened: true });
    const { error } = await op.eq("recipient_id", user.id).eq("id", id).select("id").single();
    if (error) return false;
  } else {
    const key = String(form.get("work"));
    const [item_type, item_id] = key.split(":");
    if (!uuid.test(item_id) || !(item_type === "book" || item_type === "movie" || item_type === "series"))
      return false;
    if (kind === "letter") {
      if (!uuid.test(id) || !body || body.length > 500) return false;
      const { error } = await db.from("home_letters").insert({ item_type, item_id, body, recipient_id: id });
      if (error) return false;
    } else if (kind === "answer" || kind === "duel") {
      if (form.get("day") !== day || body.length > 240) return false;
      if (kind === "duel" && !(await getDuel(db, index)).some((w) => workKey(w) === key)) return false;
      const { error } = await db
        .from("home_choices")
        .upsert({ kind, item_id, item_type, day, body }, { onConflict: "user_id,day,kind" });
      if (error) return false;
    } else return false;
  }
  revalidateFeed();
  return true;
}
