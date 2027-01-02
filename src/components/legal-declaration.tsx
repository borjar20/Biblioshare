import Link from "next/link";
import { CONTACT, OWNER, POLICY_VERSION } from "@/lib/legal/policy";

export function LegalDeclaration() {
  return (
    <fieldset className="flex flex-col gap-3 text-sm leading-relaxed">
      <legend className="mb-1 font-semibold">Privacidad y condiciones</legend>
      <p>{OWNER} gestiona tu cuenta y tu biblioteca para prestarte el servicio.
        Tu perfil empieza en privado. Puedes ejercer tus derechos en{" "}
        <a className="break-all underline" href={"mailto:" + CONTACT}>{CONTACT}</a>.</p>
      <Link href="/legal" target="_blank" className="underline">Privacidad, condiciones y normas ↗</Link>
      <label className="flex items-start gap-2">
        <input className="mt-1 size-4 shrink-0" type="checkbox" required name="adult" value="yes" />
        Confirmo que tengo 18 años o más.
      </label>
      <label className="flex items-start gap-2">
        <input className="mt-1 size-4 shrink-0" type="checkbox" required name="terms" value={POLICY_VERSION} />
        Acepto las condiciones de uso y las normas de la comunidad.
      </label>
    </fieldset>
  );
}
