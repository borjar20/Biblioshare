import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CONTACT } from "@/lib/legal/policy";
import { listOwnMedia } from "@/lib/legal/media";
import { RouteMessages } from "@/components/route-messages";
import { LogoutButton } from "@/app/ajustes/logout-button";
import { requestErasure } from "./actions";

export const instant = false;
export const metadata = { title: "Cuenta y privacidad · Biblioshare" };

export default async function PrivacyPage({ searchParams }: {
  searchParams: Promise<{ error?: string; archivos?: string }>
}) {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect("/login");
  const { error: reason, archivos } = await searchParams;
  const [{ data: status, error }, media] = await Promise.all([
    client.rpc("my_privacy_status"),
    listOwnMedia(client, user.id, archivos),
  ]);
  return (
    <div className="mx-auto max-w-xl space-y-6 px-5 py-10 leading-relaxed">
      <h1 className="font-serif text-3xl font-semibold">Cuenta y privacidad</h1>
      {reason === "confirmar" && <p role="alert">Marca la casilla de confirmación para solicitar la baja.</p>}
      {(error || reason === "guardar") && <p role="alert">No se pudo completar la operación. Vuelve a intentarlo o escribe al contacto de privacidad.</p>}
      <section className="space-y-2">
        <h2 className="font-serif text-xl">Copia de tus datos</h2>
        <p>Incluye datos de tu cuenta, biblioteca, sesiones, notas, publicaciones, retos, juego, preferencias y actividad social en JSON. Guarda la descarga en un lugar seguro.</p>
        <a className="underline" href="/api/mis-datos" download>Descargar mis datos</a>
      </section>
      <section id="archivos" className="scroll-mt-24 space-y-3">
        <h2 className="font-serif text-xl">Tus fotos y notas de voz</h2>
        <p>Descárgalas por separado. Comprobamos los permisos en cada descarga. Si algún archivo ya no está disponible o necesitas otros datos, escribe al contacto de privacidad.</p>
        {!media ? <p role="alert">No se pudieron consultar tus archivos.</p> : (
          <>
            {media.items.length === 0 && <p>No hay archivos disponibles en esta página.</p>}
            <ul className="divide-y divide-border">
              {media.items.map(item => (
                <li key={item.href}>
                  <a className="block py-3 underline" href={item.href} download>
                    {item.label} · {new Date(item.date).toLocaleString("es-ES", { timeZone: "Europe/Madrid" })}
                  </a>
                </li>
              ))}
            </ul>
            <nav aria-label="Páginas de archivos" className="flex gap-4 underline">
              {media.page > 1 && <Link href={"?archivos=" + (media.page - 1) + "#archivos"}>Anterior</Link>}
              {media.more && <Link href={"?archivos=" + (media.page + 1) + "#archivos"}>Siguiente</Link>}
            </nav>
          </>
        )}
      </section>
      {status === "erasure" ? (
        <p role="status">Solicitud de baja registrada. Hemos dejado tu perfil en privado y desactivado los envíos push. La cuenta todavía existe. Revisaremos tus archivos y responsabilidades en clubes y responderemos por correo en un mes. Para retirar la solicitud, escríbenos.</p>
      ) : (
        <details className="rounded-card border border-border p-4">
          <summary className="cursor-pointer font-semibold">Solicitar eliminación de cuenta</summary>
          <form action={requestErasure} className="mt-4 space-y-4">
            <p>Al solicitar la baja se desactivan los avisos push y la publicación automática. La aplicación te llevará a esta página. Puedes seguir descargando tus datos. Revisaremos la solicitud antes de borrar definitivamente tus datos y contactar contigo. Descarga tu copia primero.</p>
            <label className="block"><input type="checkbox" required name="confirm" value="baja" /> Quiero eliminar mi cuenta y mis datos.</label>
            <button className="font-semibold text-status-dropped underline">Confirmar solicitud de baja</button>
          </form>
        </details>
      )}
      <p>Para ejercer derechos o denunciar contenido, escribe a{" "}
        <a href={"mailto:" + CONTACT} className="underline">{CONTACT}</a>.</p>
      <Link href="/legal" className="underline">Información legal y denuncias</Link>
      <RouteMessages ns={["profile"]}><LogoutButton /></RouteMessages>
    </div>
  );
}
