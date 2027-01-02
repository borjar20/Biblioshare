import type { MetadataRoute } from "next";

// La app está cerrada a quien no tiene cuenta (beta con invitación): no hay
// nada que indexar y cada visita de un rastreador termina en /login. Por eso
// tampoco hay sitemap. Sin leer cabeceras, esta ruta sale estática y no gasta
// CPU. Es una petición, no una barrera: el cierre real está en
// src/lib/supabase/proxy.ts y en RLS.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
