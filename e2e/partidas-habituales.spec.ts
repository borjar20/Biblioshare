import { test, expect } from "./support/member-test";

// Jugadores habituales, fase 6 de BiblioPlay (#931, Task 8): una feature CON
// SESIÓN (decisiones.md 2026-08-31). Con la beta cerrada no se llega a Partidas
// sin cuenta, así que aquí se prueba que la UI asoma en los tres sitios donde
// vive (las dos mesas y el hub) y que empezar una partida sigue intacto.
//
// Sin viewport móvil propio: a diferencia de partidas-puntuacion.spec.ts y
// partidas-mtg.spec.ts, aquí no se interactúa con el TABLERO (hoja de ronda,
// vidas...) -- solo se cruzan pantallas de setup/hub y se mira el DOM, el
// mismo criterio que partidas-navegacion.spec.ts.

for (const mesa of ["puntuacion", "mtg"]) {
  test(`${mesa}: un nombre nuevo se puede recordar como habitual`, async ({ page }) => {
    await page.goto(`/partidas/${mesa}/nueva`);
    // La mesa son fichas: el campo del asiento vive en el panel que abre su ficha.
    await page.getByRole("button", { name: "Editar a Jugador 1" }).click();
    await page.getByLabel("Nombre").fill("Ana");
    await expect(page.getByRole("button", { name: /recordar como habitual/i })).toBeVisible();
  });
}

test("hub: la tarjeta «Tus jugadores» acompaña a «Guardadas»", async ({ page }) => {
  await page.goto("/partidas");
  await expect(page.getByRole("heading", { name: "Partidas" })).toBeVisible();
  // La tarjeta es un botón (título + contador «Ninguno todavía»/«N jugadores»).
  await expect(page.getByRole("button", { name: /^tus jugadores/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Guardadas" })).toBeVisible();
});

test("el flujo básico sigue intacto: partida score libre arranca y el tablero se ve", async ({
  page,
}) => {
  await page.goto("/partidas");
  await page.getByRole("link", { name: /puntuación por rondas/i }).click();
  await expect(page).toHaveURL(/\/partidas\/puntuacion$/);

  await page.getByRole("button", { name: /libre/i }).click();
  await page.getByRole("button", { name: /^jugar ya$/i }).click();
  await expect(page).toHaveURL(/\/partida\/activa$/);
  await expect(page.getByRole("button", { name: /^añadir ronda$/i })).toBeVisible();
});
