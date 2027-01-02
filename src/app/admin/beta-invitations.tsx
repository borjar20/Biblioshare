"use client";

import { useActionState } from "react";
import { manageInvitation } from "./beta-actions";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function BetaInvitations() {
  const [state, action, pending] = useActionState(manageInvitation, { message: "" });
  return (
    <section className="space-y-3 rounded-card border border-border bg-surface p-4">
      <h2 className="font-serif text-lg font-semibold">Invitaciones a la beta</h2>
      <p className="text-sm">Invita solo a personas adultas. Cada código sirve para un correo y un único registro durante siete días. Si generas otro, el anterior deja de funcionar. No se envían correos automáticamente.</p>
      <form action={action} className="space-y-3">
        <label className="grid gap-1 text-sm">Correo de la persona invitada
          <Input name="email" type="email" required maxLength={254} autoComplete="off" />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button name="action" value="create" type="submit" disabled={pending}>Generar código</Button>
          <Button name="action" value="revoke" type="submit" variant="secondary" disabled={pending}>Revocar invitación</Button>
        </div>
      </form>
      <div role="status" className="space-y-2 break-words text-sm">
        {pending ? "Procesando…" : state.message}
        {!pending && state.code && (
          <>
            <code className="block select-all break-all rounded-lg border border-border p-3">{state.code}</code>
            <a href="/signup" className="underline">Enlace de registro para copiar</a>
          </>
        )}
      </div>
    </section>
  );
}
