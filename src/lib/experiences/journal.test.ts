import { describe, expect, it } from "vitest";
import { emptyJournal, parseJournal } from "./journal";

describe("diario privado", () => {
  it("mantiene los identificadores de momento aunque el recorrido se reordene", () => {
    const id = "84cb7b48-18a8-459f-858e-524db05ad9a6";
    const journal = parseJournal({
      rows: [{ title: "Ensalada", detail: "9 €", favorite: true, stars: 5 }],
      momentIds: [id],
      works: [{ id, type: "book", title: "Recetas" }],
    });
    expect(journal.rows[journal.momentIds.indexOf(id)]).toEqual({
      title: "Ensalada",
      detail: "9 €",
      favorite: true,
      stars: 5,
    });
    expect(journal.works[0].id).toBe(id);
  });
  it("descarta rutas, estilos, tipos y campos ajenos al contrato", () => {
    expect(
      parseJournal({
        ink: 400,
        crop: -10,
        mood: "error",
        facts: { arbitrary: "hidden" },
        works: [{ id: "../", type: "book" }],
        text: [],
        picture: "true",
        rating: 6,
      }),
    ).toEqual(emptyJournal());
  });
  it("limita el tamaño de las colecciones y valida la puntuación", () => {
    const j = parseJournal({
      rows: Array(55).fill({ title: "A", stars: 9 }),
      guests: Array(60).fill("Ana"),
    });
    expect(j.rows).toHaveLength(50);
    expect(j.rows[0].stars).toBe(0);
    expect(j.guests).toHaveLength(29);
  });
});
