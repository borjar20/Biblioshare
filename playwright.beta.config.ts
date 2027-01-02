import { defineConfig } from "@playwright/test";

// Sin globalSetup, barrido de usuarios ni restauración de la semilla compartida.
if (process.env.NEXT_PUBLIC_SUPABASE_URL !== "https://tyvzpuhxfwxrnkcpzxyg.supabase.co") {
  throw new Error("Esta verificación requiere el proyecto de desarrollo");
}

export default defineConfig({
  testDir: "./e2e",
  testMatch: ["legal-public.spec.ts", "signup.spec.ts", "beta-private.spec.ts"],
  timeout: 100_000,
  workers: 1,
  use: { baseURL: "http://localhost:3000", trace: "off", screenshot: "off" },
  webServer: {
    command: "npm run start",
    url: "http://localhost:3000/legal",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
