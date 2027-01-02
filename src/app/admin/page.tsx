import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { loginHref } from "@/lib/auth/safe-next";
import { getCurrentUserRole, hasMinRole, type UserRole } from "@/lib/auth/roles";
import { RoleSelect } from "./role-select";
import { BetaInvitations } from "./beta-invitations";
import { PageHeader } from "@/components/ui/page-header";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Gestión de usuarios — Biblioshare",
};

export default async function AdminPage() {
  const t = await getTranslations("admin");
  const supabase = await createClient();

  const user = await getCurrentUser();
  if (!user) redirect(loginHref("/admin"));
  if (!hasMinRole(await getCurrentUserRole(), "admin")) redirect("/");

  const erasures = await supabase.rpc("pending_erasures");

  // La política RLS "admins select all profiles" permite leer todos (incl.
  // privados). Ordenados por rol (admins primero) y luego por nombre.
  const { data: profiles } = await supabase
    .from("profiles")
    .select("user_id, username, display_name, role, created_at")
    .order("role", { ascending: false })
    .order("username", { ascending: true });

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-1">
        <PageHeader title={t("title")} />
        <p className="text-sm text-muted-foreground">{t("description")}</p>
        <Link href="/admin/mascota" className="text-sm underline underline-offset-2">{t("petLink")}</Link>
      </div>

      <BetaInvitations />
      <section className="space-y-2 rounded-card border border-border p-4">
        <h2 className="font-serif text-lg font-semibold">Solicitudes de baja</h2>
        {erasures.error ? <p role="alert">No se pudo consultar la lista de bajas.</p> :
          erasures.data?.length ? erasures.data.map(row => (
            <p className="break-all" key={row.account_id}>
              {new Date(row.requested_at).toLocaleDateString("es-ES", { timeZone: "Europe/Madrid" })} · {row.account_id}
            </p>
          )) : <p>No hay bajas pendientes.</p>}
      </section>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-muted-foreground">
              <th className="py-2 pr-4 font-medium">{t("colUser")}</th>
              <th className="py-2 pr-4 font-medium">{t("colSince")}</th>
              <th className="py-2 font-medium">{t("colRole")}</th>
            </tr>
          </thead>
          <tbody>
            {(profiles ?? []).map((p) => (
              <tr key={p.user_id} className="border-b border-border">
                <td className="py-2 pr-4">
                  <Link
                    href={`/u/${p.username}`}
                    className="font-medium text-foreground underline-offset-2 hover:underline"
                  >
                    @{p.username}
                  </Link>
                  {p.display_name && (
                    <span className="ml-2 text-muted-foreground">{p.display_name}</span>
                  )}
                </td>
                <td className="py-2 pr-4 text-muted-foreground">
                  {p.created_at.slice(0, 10)}
                </td>
                <td className="py-2">
                  <RoleSelect
                    userId={p.user_id}
                    currentRole={p.role as UserRole}
                    // El admin actual no se cambia su propio rol aquí.
                    disabled={p.user_id === user.id}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
