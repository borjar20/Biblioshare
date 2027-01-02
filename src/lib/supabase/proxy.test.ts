import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { CookieOptions } from "@supabase/ssr";
import { updateSession } from "./proxy";

const privacy = vi.hoisted(() => vi.fn());
const { getClaims, getUser, profile, refresh } = vi.hoisted(() => ({
  getClaims: vi.fn(),
  getUser: vi.fn(),
  profile: vi.fn(),
  refresh: vi.fn(),
}));

// Frontera del SDK externo. El proxy y las peticiones/respuestas de Next son reales.
vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, options: { cookies: {
    setAll: (cookies: { name: string; value: string; options?: CookieOptions }[], headers: Record<string, string>) => void;
  } }) => ({
    rpc: privacy,
    auth: { getClaims: async () => { refresh(options.cookies); return getClaims(); }, getUser },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: profile }) }) }),
  }),
}));

describe("updateSession", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    privacy.mockResolvedValue({ data: "active" });
    getUser.mockRejectedValue(new Error("Auth user endpoint unavailable"));
    getClaims.mockResolvedValue({ data: { claims: { sub: "user-a" } }, error: null });
    profile.mockResolvedValue({ data: { user_id: "user-a", onboarded_at: "2026-09-06" } });
  });

  it.each(["erasure", null])("revisa antes de compartir incluso con bienvenida terminada (%s)", async status => {
    privacy.mockResolvedValue({ data: status });
    const res = await updateSession(new NextRequest("https://biblioshare.test/ajustes", { headers: { cookie: "bs_onb=user-a" } }));
    expect(res.headers.get("location")).toBe("https://biblioshare.test/cuenta/privacidad");
  });

  it.each(["/legal", "/cuenta/privacidad", "/api/mis-datos"])("mantiene accesible %s", async path => {
    privacy.mockResolvedValue({ data: "erasure" });
    expect((await updateSession(new NextRequest("https://biblioshare.test" + path))).status).toBe(200);
  });

  it("deja pasar una sesión verificada aunque el endpoint de usuario no responda", async () => {
    const request = new NextRequest("https://biblioshare.test/coleccion", {
      headers: { cookie: "bs_onb=user-a" },
    });
    const response = await updateSession(request);
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("conserva las cookies renovadas y sus cabeceras al redirigir desde login", async () => {
    refresh.mockImplementation((cookies) => cookies.setAll([
      { name: "sb-session", value: "renewed", options: { httpOnly: true, path: "/" } },
    ], { "cache-control": "private, no-store" }));
    const request = new NextRequest("https://biblioshare.test/login");
    const response = await updateSession(request);
    expect(response.headers.get("location")).toBe("https://biblioshare.test/");
    expect(request.cookies.get("sb-session")?.value).toBe("renewed");
    expect(response.cookies.get("sb-session")?.value).toBe("renewed");
    expect(response.cookies.get("bs_onb")?.value).toBe("user-a");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it.each([
    [null, null],
    [{ claims: { sub: "user-a" } }, { message: "invalid signature" }],
    [{ claims: {} }, null],
  ])("no acepta una identidad sin validar (%j)", async (data, error) => {
    getClaims.mockResolvedValue({ data, error });
    const response = await updateSession(new NextRequest("https://biblioshare.test/onboarding", {
      headers: { cookie: "bs_onb=user-a" },
    }));
    expect(response.headers.get("location")).toBe("https://biblioshare.test/login");
  });

  it("no hereda el onboarding de otra cuenta", async () => {
    profile.mockResolvedValue({ data: null });
    const response = await updateSession(new NextRequest("https://biblioshare.test/coleccion", {
      headers: { cookie: "bs_onb=user-b" },
    }));
    expect(response.headers.get("location")).toBe("https://biblioshare.test/onboarding");
  });

  it.each(["/auth/confirm", "/cuenta/contrasena"])("conserva el acceso a recuperación %s sin perfil", async (path) => {
    profile.mockResolvedValue({ data: null });
    const response = await updateSession(new NextRequest(`https://biblioshare.test${path}`));
    expect(response.status).toBe(200);
  });

  it("permite terminar el onboarding cuando ya hay perfil pero falta el asistente", async () => {
    profile.mockResolvedValue({ data: { user_id: "user-a", onboarded_at: null } });
    const response = await updateSession(new NextRequest("https://biblioshare.test/onboarding"));
    expect(response.status).toBe(200);
    expect(response.cookies.get("bs_onb")).toBeUndefined();
  });

  it.each([
    "/comunidad",
    "/u/lector",
    "/admin",
    "/admin/mascota",
    "/admin/contenido?kind=comment&status=removed&q=un%20texto",
  ])("conserva la ruta y filtros administrativos del anónimo: %s", async (path) => {
    getClaims.mockResolvedValue({ data: null, error: null });
    const response = await updateSession(new NextRequest(`https://biblioshare.test${path}`));
    const location = new URL(response.headers.get("location")!);
    expect(location.origin).toBe("https://biblioshare.test");
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("next")).toBe(path);
    expect(profile).not.toHaveBeenCalled();
  });

  // Con la sesión caducada y la pantalla abierta, la acción tiene que contestar
  // «vuelve a entrar». Redirigirla a /login la convierte en un fallo de red.
  it("deja que una acción del servidor responda ella misma sin sesión", async () => {
    getClaims.mockResolvedValue({ data: null, error: null });
    const url = "https://biblioshare.test/mascota?view=training";
    const action = new NextRequest(url, { method: "POST", headers: { "next-action": "abc123" } });
    expect((await updateSession(action)).status).toBe(200);

    const form = new NextRequest(url, { method: "POST" });
    expect((await updateSession(form)).headers.get("location")).toContain("/login?next=");
    const page = new NextRequest(url, { headers: { "next-action": "abc123" } });
    expect((await updateSession(page)).headers.get("location")).toContain("/login?next=");
  });

  it.each(["/login", "/recuperar", "/signup", "/legal", "/offline", "/auth/confirm", "/api/native/session"])("permite sin sesión %s", async (path) => {
    getClaims.mockResolvedValue({ data: null, error: null });
    const response = await updateSession(new NextRequest(`https://biblioshare.test${path}`));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it.each([
    [null, null],
    [{ claims: { sub: "user-a" } }, { message: "invalid signature" }],
    [{ claims: {} }, null],
  ])("no acepta la cookie de onboarding como sesión administrativa (%j)", async (data, error) => {
    getClaims.mockResolvedValue({ data, error });
    const response = await updateSession(new NextRequest("https://biblioshare.test/admin/mascota", {
      headers: { cookie: "bs_onb=user-a" },
    }));
    expect(response.headers.get("location")).toBe("https://biblioshare.test/login?next=%2Fadmin%2Fmascota");
    expect(profile).not.toHaveBeenCalled();
  });

  it("propaga las cookies y cabeceras del SDK al login administrativo", async () => {
    getClaims.mockResolvedValue({ data: null, error: null });
    refresh.mockImplementation((cookies) => cookies.setAll([
      { name: "sb-session", value: "", options: { httpOnly: true, path: "/", maxAge: 0 } },
    ], { "cache-control": "private, no-store", expires: "0", pragma: "no-cache" }));
    const response = await updateSession(new NextRequest("https://biblioshare.test/admin/mascota"));
    expect(response.headers.get("location")).toBe("https://biblioshare.test/login?next=%2Fadmin%2Fmascota");
    expect(response.cookies.get("sb-session")).toMatchObject({ value: "", maxAge: 0, httpOnly: true });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("expires")).toBe("0");
    expect(response.headers.get("pragma")).toBe("no-cache");
  });
});
