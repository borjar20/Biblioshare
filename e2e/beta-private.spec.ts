import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { processErasure } from "../scripts/privacy/process-erasure.mjs";
import { betaMetadata } from "./support/beta";

test("una cuenta de prueba exporta, solicita la baja y se elimina solo tras retirar sus archivos", async ({ page }) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const username = "beta_" + randomUUID().replaceAll("-", "").slice(0, 15);
  const email = username + "@example.com";
  const password = "Test!" + randomUUID();
  const metadata = await betaMetadata(email);
  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const actor = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: metadata });
  if (actor.error) throw actor.error;
  const id = actor.data.user.id;
  const path = id + "/" + randomUUID() + ".webm";
  const bucket = admin.storage.from("voice-notes");
  let uploaded = false;
  let removed = false;
  try {
    const profile = await admin.from("profiles").insert({ user_id: id, username, onboarded_at: new Date().toISOString() });
    expect(profile.error).toBeNull();
    const stored = await admin.auth.admin.getUserById(id);
    expect(stored.data.user?.id).toBe(id);
    for (const metadata of [stored.data.user!.user_metadata, ...(stored.data.user!.identities ?? []).map(i => i.identity_data)]) {
      expect(Object.keys(metadata ?? {})).not.toContain("invitation");
      expect(Object.keys(metadata ?? {})).not.toContain("adult");
      expect(Object.keys(metadata ?? {})).not.toContain("terms_version");
    }
    const upload = await bucket.upload(path, Buffer.from("synthetic QA"), { contentType: "audio/webm" });
    if (upload.error) throw upload.error;
    uploaded = true;
    await page.goto("/login?next=%2Fcuenta%2Fprivacidad");
    await page.locator("[name=email]").fill(email);
    await page.locator("[name=password]").fill(password);
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByRole("heading", { name: "Cuenta y privacidad" })).toBeVisible({ timeout: 25000 });
    const download = await page.request.get("/api/mis-datos");
    expect(download.status()).toBe(200);
    expect(download.headers()["cache-control"]).toContain("no-store");
    const copy = await download.json();
    expect(copy.account.id).toBe(id);
    expect(copy.profiles).toHaveLength(1);
    expect(copy.profiles[0].is_public).toBe(false);
    expect(copy.privacy).not.toHaveProperty("age_band");
    await page.getByText("Solicitar eliminación de cuenta", { exact: true }).click();
    await page.locator("input[name=confirm]").check();
    await page.getByRole("button", { name: "Confirmar solicitud de baja" }).click();
    await expect(page.getByText(/Solicitud de baja registrada/)).toBeVisible({ timeout: 15000 });
    const host = new URL(url).host;
    await expect(processErasure(admin, host, id, undefined)).rejects.toThrow(/files/);
    expect((await bucket.remove([path])).error).toBeNull();
    uploaded = false;
    const preflight = await admin.rpc("erasure_preflight", { p_account: id });
    expect(preflight.data?.requested).toBeTruthy();
    const confirmation = [host, id, preflight.data.requested].join("/");
    expect(await processErasure(admin, host, id, undefined)).toContain(confirmation);
    expect(await processErasure(admin, host, id, confirmation)).toContain("Cuenta eliminada");
    removed = true;
    expect((await admin.rpc("erasure_preflight", { p_account: id })).data).toBeNull();
    expect((await page.request.get("/api/mis-datos")).status()).toBe(401);
  } finally {
    if (uploaded) expect((await bucket.remove([path])).error).toBeNull();
    if (!removed) {
      const current = await admin.auth.admin.getUserById(id);
      if (current.data.user?.email === email) expect((await admin.auth.admin.deleteUser(id)).error).toBeNull();
      else expect(current.error?.code).toBe("user_not_found");
    }
  }
});

test("la cuenta previa de QA entra sin invitación ni declaración adicional", async ({ page }) => {
  await page.goto("/login?next=%2Fajustes");
  await page.locator("[name=email]").fill(process.env.TEST_USER_EMAIL!);
  await page.locator("[name=password]").fill(process.env.TEST_USER_PASSWORD!);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/ajustes$/, { timeout: 25000 });
  await expect(page.getByRole("link", { name: "Descargar mis datos o solicitar la baja" })).toBeVisible();
  await expect(page.locator("input[name=invitation],input[name=adult]")).toHaveCount(0);
});

test("administración emite y revoca un código vinculado al correo", async ({ page }) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const username = "beta_" + randomUUID().replaceAll("-", "").slice(0, 15);
  const email = username + "@example.com";
  const recipient = "invite_" + username + "@example.com";
  const password = "Test!" + randomUUID();
  const metadata = await betaMetadata(email);
  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const actor = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: metadata });
  if (actor.error) throw actor.error;
  const id = actor.data.user.id;
  try {
    const profile = await admin.from("profiles").insert({ user_id: id, username, role: "admin", onboarded_at: new Date().toISOString() });
    expect(profile.error).toBeNull();
    await page.goto("/login?next=%2Fadmin");
    await page.locator("[name=email]").fill(email);
    await page.locator("[name=password]").fill(password);
    await page.locator('form button[type="submit"]').click();
    const input = page.getByLabel("Correo de la persona invitada");
    await input.fill(recipient);
    await page.getByRole("button", { name: "Generar código" }).click();
    const code = await page.locator('[role=status] code').innerText({ timeout: 10000 });
    const anon = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const check = async (address: string) => (await anon.rpc("check_beta_signup", {
      p_email: address, p_code: code, p_username: "qa_" + username,
    })).data;
    expect(await check(email)).toBe("invalid");
    expect(await check(recipient)).toBe("valid");
    await input.fill(recipient);
    await page.getByRole("button", { name: "Revocar invitación" }).click();
    await expect(page.getByText("Invitación revocada.")).toBeVisible();
    expect(await check(recipient)).toBe("invalid");
  } finally {
    await admin.rpc("manage_beta_invitation", { p_email: recipient, p_revoke: true });
    expect((await admin.auth.admin.deleteUser(id)).error).toBeNull();
  }
});
