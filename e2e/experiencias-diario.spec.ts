import { test, expect } from "@playwright/test";
import {
  experienceOwner,
  clearExperienceFixtures,
  loginExperienceUser,
  chooseExperienceRadio,
  EXPERIENCE_QA_PREFIX,
} from "./support/experience-fixtures";

test("guarda una cena privada con platos y recupera el diario en escritorio", async ({
  page,
}) => {
  const owner = await experienceOwner();
  const title = EXPERIENCE_QA_PREFIX + "La mesa del fondo " + Date.now();
  try {
    await loginExperienceUser(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/experiencias/nueva?kind=food");

    await page.getByLabel("Nombre *", { exact: true }).fill(title);
    await chooseExperienceRadio(
      page.getByRole("radio", { name: "Vivida", exact: true }),
    );
    await page.getByRole("button", { name: /Añadir plato/ }).click();
    await page.getByLabel("plato 1", { exact: true }).fill("Arroz de verduras");
    await page
      .getByLabel("Tu recuerdo", { exact: true })
      .fill("Una sobremesa larguísima");
    const image = {
      name: "recuerdo.png",
      mimeType: "image/png",
      buffer: await page
        .getByRole("heading", { name: "Fotografías" })
        .screenshot(),
    };
    await page
      .locator("input[type=file][multiple]")
      .setInputFiles([image, { ...image, name: "mesa.png" }]);
    await expect(
      page.getByRole("button", { name: "Portada", exact: true }),
    ).toHaveCount(2);
    await page.getByRole("button", { name: "Vista previa" }).click();
    await expect(
      page.getByText("Una sobremesa larguísima").last(),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.body.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "Guardar experiencia" }).click();
    await expect(page).toHaveURL(/\/experiencia\/[a-f0-9-]+$/);
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Arroz de verduras" }),
    ).toBeVisible();
    await expect(page.getByText("Una sobremesa larguísima")).toBeVisible();
    await page
      .getByRole("button", { name: "Abrir foto completa" })
      .first()
      .click();
    const viewer = page.getByRole("dialog", { name: "Abrir foto completa" });
    await expect(viewer).toBeVisible();
    await viewer.press("ArrowRight");
    await viewer.getByRole("button", { name: "Ampliar", exact: true }).click();
    await viewer.press("Escape");
    await expect(viewer).not.toBeVisible();
    const url = page.url();
    await page.goto(url + "/editar");
    await expect(page.getByLabel("Tu recuerdo", { exact: true })).toHaveValue(
      "Una sobremesa larguísima",
    );
    await page
      .getByLabel("Tu recuerdo", { exact: true })
      .fill("Recuerdo editado");
    await page
      .getByRole("button", { name: "Guardar cambios", exact: true })
      .click();
    await expect(page).toHaveURL(url);
    await expect(
      page.getByRole("blockquote").filter({ hasText: "Recuerdo editado" }),
    ).toBeVisible();
    await page.goto("/experiencias");
    for (const name of [
      "Cronología",
      "Entradas",
      "Mapa",
      "Pasaporte",
      "Álbum",
    ]) {
      await page.getByRole("button", { name, exact: true }).click();
      await expect(
        page.getByRole("button", { name, exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
    }
    await page.goto("/experiencias/nueva?kind=concert");

    await page
      .getByLabel("Nombre *", { exact: true })
      .fill("Una noche en Madrid");
    await page.reload();
    await expect(page.getByLabel("Nombre *", { exact: true })).toHaveValue(
      "Una noche en Madrid",
    );
  } finally {
    await clearExperienceFixtures(owner, title);
  }
});
