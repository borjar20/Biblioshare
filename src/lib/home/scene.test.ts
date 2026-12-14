import { expect, it } from "vitest";
import { sceneFor } from "./scene";

it("mantiene la escena de cada obra independientemente del orden de la balda", () => {
  const item = { itemId: "uno", title: "Luna", genres: ["Ciencia ficción"] };
  expect(sceneFor(item).theme).toBe("orbit");
  expect(sceneFor({ ...item, genres: ["Misterio"] }).theme).toBe("city");
  expect(sceneFor({ ...item, genres: ["Fantasía"] }).theme).toBe("dusk");
  expect(sceneFor({ ...item, itemId: "dos" })).not.toEqual(sceneFor(item));
  expect(sceneFor({ ...item })).toEqual(sceneFor(item));
});

it("usa el fondo del catálogo de pantalla y conserva una alternativa local", () => {
  const item = { itemId: "cine", title: "Cine", genres: null };
  const backdropUrl = "https://image.tmdb.org/t/p/w1280/fondo.jpg";
  expect(sceneFor({ ...item, backdropUrl }).backdrop).toBe(backdropUrl);
  expect(sceneFor({ ...item, backdropUrl: "https://example.test/otro.jpg" }).backdrop).toBeNull();
  expect(sceneFor(item).theme).toBeTruthy();
});
