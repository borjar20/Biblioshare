import { test, expect } from "@playwright/test";
import { submitLogin } from "./support/visible-form";

// Los round-trips introducen credenciales; ninguna prueba escribe datos.
test.use({ trace: "off" });

// El usuario SIN sesión: la beta está cerrada (#1658). Cualquier pantalla, también
// las que fueron públicas, aterriza en /login?next= para volver tras entrar. Solo
// quedan fuera el acceso, la información legal y la recuperación de contraseña
// (legal-public.spec.ts).
test("sin sesión, toda pantalla cae en /login?next= y no pierde el destino", async ({ page }) => {
  for (const route of [
    "/buscar", "/comunidad", "/sagas", "/novedades", "/partidas", "/u/devtest",
    "/libro/3e80b690-ceef-49fb-b442-ecd2ea88be83",
    "/coleccion", "/coleccion/rincon", "/experiencias",
  ]) {
    await page.goto(route);
    await expect(page).toHaveURL((url) => url.pathname === "/login" && url.searchParams.get("next") === route);
  }
});

test("sin sesión, la portada lleva a /login sin destino", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL((url) => url.pathname === "/login" && url.search === "");
});

// Round-trip completo: el anónimo pisa una página gated, se loguea desde el
// /login?next= al que cae, y vuelve a esa página — no a la home. Es el retorno
// que safeNext + el hidden input hacen posible (la review final marcó que no
// tenía e2e por necesitar un usuario autenticado).
test("tras loguearse desde /login?next=, vuelve a la página gated de origen", async ({ page }) => {
  test.skip(!process.env.TEST_USER_EMAIL || !process.env.TEST_USER_PASSWORD, "TEST_USER_* no configurado");
  await page.goto("/coleccion");
  await expect(page).toHaveURL(/\/login\?next=%2Fcoleccion/);

  await submitLogin(page, process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);

  // Vuelve a /coleccion (el next), no a "/".
  await page.waitForURL("/coleccion");
  await expect(
    page.getByRole("heading", { level: 1, name: "Mi Biblioteca" }),
  ).toBeVisible();
});

test("Comunidad conserva pestaña y búsqueda tras login", async ({ page }) => {
  test.skip(!process.env.TEST_USER_EMAIL || !process.env.TEST_USER_PASSWORD, "TEST_USER_* no configurado");
  const destination = "/comunidad?tab=personas&q=devtest";
  await page.goto(destination);
  await expect(page).toHaveURL((url) => url.pathname === "/login" && url.searchParams.get("next") === destination);
  await submitLogin(page, process.env.TEST_USER_EMAIL!, process.env.TEST_USER_PASSWORD!);
  await page.waitForURL(destination);
  await expect(page.getByRole("heading", { level: 1, name: "Comunidad", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Secciones de Comunidad" }).getByRole("link", { name: "Personas", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("searchbox", { name: "Buscar personas", exact: true })).toHaveValue("devtest");
  await expect(page.getByRole("main").getByRole("link").filter({ hasText: "@devtest" })).toHaveAttribute("href", "/u/devtest");
});
