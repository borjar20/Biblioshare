import { randomUUID } from "node:crypto";
import { test as base } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";

import { withBattleUsers } from "./battle-users";

export { expect } from "@playwright/test";

/**
 * La beta está cerrada: sin sesión el proxy manda a /login cualquier pantalla.
 * Los specs que navegaban como anónimos (BiblioPlay, fichas) importan `test` de
 * aquí y cada prueba arranca ya dentro, con una cuenta invitada propia que se
 * borra al acabar. Una por prueba, no compartida: BiblioPlay sincroniza las
 * partidas guardadas con la cuenta y una prueba vería las de la anterior.
 *
 * Las cookies las escribe el mismo cliente que usa la app, así que no hay que
 * pasar por el formulario ni conocer su formato.
 */
export const test = base.extend({
  storageState: async ({ baseURL }, provide) => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const { hostname } = new URL(baseURL!);

    await withBattleUsers(url, serviceKey, async (create) => {
      const member = await create(`qa${randomUUID().replaceAll("-", "").slice(0, 16)}`);
      const onboarded = await fetch(`${url}/rest/v1/profiles?user_id=eq.${member.id}`, {
        method: "PATCH",
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ onboarded_at: new Date().toISOString() }),
      });
      if (!onboarded.ok) throw new Error(`Bienvenida de la cuenta QA: HTTP ${onboarded.status}`);

      const jar = new Map<string, string>();
      const client = createServerClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        cookies: {
          getAll: () => [...jar].map(([name, value]) => ({ name, value })),
          setAll: (cookies) => cookies.forEach(({ name, value }) => jar.set(name, value)),
        },
      });
      const { error } = await client.auth.signInWithPassword(member);
      if (error) throw error;

      await provide({
        cookies: [...jar].map(([name, value]) => ({
          name, value, domain: hostname, path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" as const,
        })),
        origins: [],
      });
    });
  },
});
