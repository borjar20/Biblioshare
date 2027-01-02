import { beforeEach, expect, it, vi } from "vitest";
import { POLICY_VERSION } from "@/lib/legal/policy";
import { signup } from "../actions";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), signUp: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc: mocks.rpc, auth: { signUp: mocks.signUp } }),
}));

const code = "32c858bf-0001-4cd7-8558-0079bdf12aa3";
function registration() {
  const form = new FormData();
  form.set("email", "lectora@example.invalid");
  form.set("username", "lectora");
  form.set("password", "test-only");
  form.set("adult", "yes");
  form.set("terms", POLICY_VERSION);
  form.set("invitation", code);
  return form;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.rpc.mockResolvedValue({ data: "valid" });
  mocks.signUp.mockResolvedValue({ data: { session: null } });
});

it.each(["adult", "terms", "invitation"])("no envía el alta si falta %s", async key => {
  const form = registration();
  form.delete(key);
  expect((await signup({}, form)).error).toBeTruthy();
  expect(mocks.signUp).not.toHaveBeenCalled();
});

it.each(["invalid", "taken", null])("no llama a Auth si falla la invitación o el alias (%s)", async data => {
  mocks.rpc.mockResolvedValue({ data });
  expect((await signup({}, registration())).error).toBeTruthy();
  expect(mocks.signUp).not.toHaveBeenCalled();
});

it("valida por correo, respeta la confirmación y no envía franja de edad", async () => {
  const form = registration();
  form.set("age", "dato-no-solicitado");
  expect(await signup({}, form)).toEqual({ checkEmail: true });
  expect(mocks.rpc).toHaveBeenCalledWith("check_beta_signup", {
    p_code: code, p_email: "lectora@example.invalid", p_username: "lectora",
  });
  expect(mocks.signUp.mock.calls[0][0].options.data).toEqual({
    username: "lectora", adult: true, terms_version: POLICY_VERSION, invitation: code,
  });
});
