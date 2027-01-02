import { describe, expect, it } from "vitest";
import { declaration, inviteCode, POLICY_VERSION } from "./policy";

describe("beta privada", () => {
  it("requiere mayoría de edad y condiciones vigentes sin franja", () => {
    const form = new FormData();
    form.set("age", "18+");
    form.set("terms", POLICY_VERSION);
    expect(declaration(form)).toBe(false);
    form.delete("age");
    form.set("adult", "yes");
    expect(declaration(form)).toBe(true);
    form.set("terms", "anterior");
    expect(declaration(form)).toBe(false);
  });
  it("rechaza códigos ausentes y normaliza al pegar", () => {
    const form = new FormData();
    expect(inviteCode(form)).toBeNull();
    form.set("invitation", "mal");
    expect(inviteCode(form)).toBeNull();
    const id = "32c858bf-0001-4cd7-8558-0079bdf12aa3";
    form.set("invitation", " " + id.toUpperCase() + " ");
    expect(inviteCode(form)).toBe(id);
  });
});
