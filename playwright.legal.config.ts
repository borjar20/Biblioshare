import { defineConfig } from "@playwright/test";

// Solo rutas públicas, sin credenciales ni restauración de la base de QA.
export default defineConfig({
  testDir: "./e2e",
  testMatch: "legal-public.spec.ts",
  timeout: 90000,
  use: { baseURL: "http://localhost:3000" },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000/legal",
    timeout: 120000,
    reuseExistingServer: true,
    env: { NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321", NEXT_PUBLIC_SUPABASE_ANON_KEY: "test" },
  },
});
