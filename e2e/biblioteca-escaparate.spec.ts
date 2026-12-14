import { test, expect } from "@playwright/test";
import { withBattleUsers } from "./support/battle-users";
import { submitLogin } from "./support/visible-form";

test("Biblioteca conserva el escaparate, la vista y las selecciones", async ({ page }) => {
  test.setTimeout(150_000);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  expect(url, "solo datos de prueba en dev").toBe("https://tyvzpuhxfwxrnkcpzxyg.supabase.co");
  expect(key).toBeTruthy();
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    Prefer: "return=representation",
  };
  async function rest(path: string, method = "GET", body?: unknown) {
    const response = await fetch(`${url}/rest/v1/${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    expect(response.ok, `${method} ${path}: HTTP ${response.status}`).toBe(true);
    return response.status === 204 ? null : response.json();
  }
  const suffix = Date.now().toString(36);

  const titles = Array.from({ length: 6 }, (_, i) => "QA-shelf-" + suffix + "-" + i);
  await withBattleUsers(url, key, async (create) => {
    const user = await create("shelf_" + suffix);
    try {
      await rest("profiles?user_id=eq." + user.id, "PATCH", { onboarded_at: new Date().toISOString() });
      const books = (await rest(
        "books",
        "POST",
        titles.map((title) => ({ title })),
      )) as { id: string }[];
      await rest(
        "passes",
        "POST",
        books.map((book, i) => ({
          user_id: user.id,
          item_type: "book",
          item_id: book.id,
          status: "planned",
          is_active: true,
          pinned_order: i < 5 ? i + 1 : null,
        })),
      );
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/login");
      await submitLogin(page, user.email, user.password);
      await page.waitForURL("/");
      await page.goto("/coleccion?type=todos");
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      const covers = page.locator(".showcase:not(.sample) .exhibit:visible");
      await expect(covers).toHaveCount(5);
      const original = await covers.first().getAttribute("title");
      await button("Personalizar").click();
      await button("Celeste").click();
      await button("Bajar " + original).click();
      await page.locator("dialog[open] button.sortPin").first().click();
      await expect(page.locator(".sample .exhibit")).toHaveCount(6);
      await button("Guardar cambios").click();
      await expect(covers).toHaveCount(6);
      await page.reload();
      await expect(page.locator(".showcase.wall2 .stage:visible")).toHaveCount(2);
      await expect(covers.nth(1)).toHaveAttribute("title", original!);
      await button("Personalizar").click();
      await button("Quitar " + original).click();
      await button("Cancelar").click();
      await expect(covers).toHaveCount(6);
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const rows = page.locator(".showcase .stage:visible");
        await expect(rows).toHaveCount(width < 768 ? 2 : 1);
        await expect(rows.first().locator(".exhibit")).toHaveCount(width < 768 ? 3 : 6);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
      await button("Estantería").click();
      await page.reload();
      await expect(page.locator(".work-rack .book-spine")).toHaveCount(6);
      await button("Lista").click();
      await button("Seleccionar").click();
      await page.locator(".work-open").first().click();
      await page.locator(".work-open").nth(1).click();
      await button("Añadir a colección").click();
      await page.getByPlaceholder("Nombre de la nueva colección").fill("Mis dos obras");
      await button("Crear con la selección").click();
      await expect(page.getByText("Obras añadidas a la colección")).toBeVisible();
      await page.goto("/coleccion?tab=colecciones");
      await page.getByRole("link", { name: /Mis dos obras/ }).click();
      await expect(page.locator(".work-open")).toHaveCount(2);
    } finally {
      await rest("collections?user_id=eq." + user.id, "DELETE");
      await rest("passes?user_id=eq." + user.id, "DELETE");
      await rest("books?title=in.(" + titles.join(",") + ")", "DELETE");
    }
  });
});
