import { createClient } from "@supabase/supabase-js";
import { pathToFileURL } from "node:url";

import { processErasure } from "./process-erasure.mjs";

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const client = createClient(url.href, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const [id, flag, confirmation] = process.argv.slice(2);
  if (flag && (flag !== "--confirmar" || !confirmation)) throw Error("Usa --confirmar con la referencia completa.");
  console.log(await processErasure(client, url.host, id, confirmation));
}
