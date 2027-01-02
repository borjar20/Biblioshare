import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  const headers = { "Cache-Control": "private, no-store" };
  if (!user) return new Response(null, { status: 401, headers });
  const { data, error } = await client.rpc("export_my_data");
  if (error || !data) return new Response("No se pudo preparar la descarga.", { status: 503, headers });
  return Response.json(data, { headers: {
    ...headers,
    "Content-Disposition": 'attachment; filename="biblioshare-datos.json"',
    "X-Content-Type-Options": "nosniff",
  } });
}
