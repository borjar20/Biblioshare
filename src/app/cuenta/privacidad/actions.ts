"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

async function authenticated() {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect("/login");
  return client;
}

export async function requestErasure(form: FormData) {
  if (form.get("confirm") !== "baja") redirect("/cuenta/privacidad?error=confirmar");
  const client = await authenticated();
  const { error } = await client.rpc("request_my_erasure");
  redirect(error ? "/cuenta/privacidad?error=guardar" : "/cuenta/privacidad");
}
