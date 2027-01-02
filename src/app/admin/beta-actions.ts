"use server";

import { getCurrentUserRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export async function manageInvitation(
  _previous: { message: string; code?: string },
  form: FormData
): Promise<{ message: string; code?: string }> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const action = form.get("action");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254 ||
      (action !== "create" && action !== "revoke")) {
    return { message: "Comprueba el correo y la acción." };
  }
  if (await getCurrentUserRole() !== "admin") return { message: "Acceso denegado." };
  const client = await createClient();
  const { data, error } = await client.rpc("manage_beta_invitation", {
    p_email: email,
    p_revoke: action === "revoke",
  });
  if (error || !data) return { message: "No se pudo gestionar la invitación." };
  if (data === "existing") return { message: "Ya tiene cuenta. Puede iniciar sesión sin código." };
  if (data === "absent") return { message: "No hay invitación vigente para este correo." };
  if (data === "revoked") return { message: "Invitación revocada." };
  return { message: "Código para " + email + ". Cópialo ahora y compártelo en privado junto con la dirección de registro.", code: data };
}
