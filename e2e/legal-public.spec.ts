import { test, expect } from "@playwright/test";

test("privacidad antes del alta y acceso sin sesión", async ({ page, request }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/comunidad");
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.goto("/signup");
  await expect(page.getByText(/Borja Rondan/)).toBeVisible();
  await expect(page.getByRole("heading", { name: /beta privada/i })).toBeVisible();
  await expect(page.locator("[name=age]")).toHaveCount(0);
  await expect(page.locator("input[name=invitation]")).toHaveAttribute("required", "");
  await expect(page.locator("input[name=adult]")).not.toBeChecked();
  await expect(page.locator("input[name=adult]")).toHaveAttribute("required", "");
  await expect(page.locator("input[name=terms]")).not.toBeChecked();
  await expect(page.getByRole("link", { name: /Privacidad, condiciones/ })).toHaveAttribute("href", "/legal");
  await page.goto("/legal");
  await expect(page.getByText(/región de Dublín/)).toBeVisible();
  await expect(page.getByText(/no implican la eliminación automática/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Denuncias y recursos" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Denunciar contenido por correo" })).toHaveAttribute("href", /^mailto:biblioshare00@gmail\.com/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await request.get("/api/mis-datos")).status()).toBe(401);
});
