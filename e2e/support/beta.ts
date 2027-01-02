import { POLICY_VERSION } from "../../src/lib/legal/policy";

// Las cuentas sintéticas atraviesan la misma validación de Auth que un alta real.
export async function betaMetadata(
  email: string,
  url = process.env.NEXT_PUBLIC_SUPABASE_URL!,
  key = process.env.SUPABASE_SERVICE_ROLE_KEY!,
  transport: typeof fetch = fetch,
) {
  const destination = new URL(url);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(destination.hostname) &&
      destination.origin !== "https://tyvzpuhxfwxrnkcpzxyg.supabase.co") {
    throw new Error("Las invitaciones de prueba requieren Supabase local o dev");
  }
  if (!key) throw new Error("Falta la credencial administrativa de QA");
  const response = await transport(new URL("/rest/v1/rpc/manage_beta_invitation", destination), {
    method: "POST",
    headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ p_email: email, p_revoke: false }),
    signal: AbortSignal.timeout(15000),
    redirect: "error",
  });
  if (!response.ok) throw new Error("Invitación QA fallida (HTTP " + response.status + ")");
  const invitation = await response.json();
  if (typeof invitation !== "string" || !/^[0-9a-f-]{36}$/.test(invitation)) {
    throw new Error("No se pudo emitir el código de QA. Comprueba que la cuenta sea nueva.");
  }
  return { invitation, adult: true, terms_version: POLICY_VERSION };
}
