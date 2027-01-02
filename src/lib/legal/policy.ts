export const POLICY_VERSION = "2026-12-15";
export const CONTACT = "biblioshare00@gmail.com";
export const OWNER = "Borja Rondan";

export function declaration(form: FormData) {
  return form.get("adult") === "yes" && form.get("terms") === POLICY_VERSION;
}

export function inviteCode(form: FormData) {
  const code = String(form.get("invitation") ?? "").trim().toLowerCase();
  return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(code) ? code : null;
}
