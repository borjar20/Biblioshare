import { describe, expect, it } from "vitest";
import { unstable_doesMiddlewareMatch as proxyMatches } from "next/experimental/testing/server";

import { config } from "@/proxy";
import robots from "./robots";

const runsProxy = (url: string) => proxyMatches({ config, nextConfig: {}, url });

describe("robots", () => {
  it("cierra la app entera y no anuncia sitemap", () => {
    expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  });

  // Si el proxy la interceptara, un rastreador recibiría la redirección a
  // /login en lugar de las reglas y seguiría pidiendo páginas.
  it("se sirve sin pasar por el proxy, y el resto de la app sí pasa", () => {
    expect(runsProxy("/robots.txt")).toBe(false);
    expect(runsProxy("/persona/123")).toBe(true);
    expect(runsProxy("/robots.txt/otra")).toBe(true);
  });
});
