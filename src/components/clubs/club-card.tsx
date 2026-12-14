"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { ClubWithCount, ClubMembershipStatus } from "@/lib/clubs/clubs";
import { joinClub } from "@/lib/clubs/membership";
import { requestJoinClub } from "@/lib/clubs/join-requests";
import { Button, buttonVariants } from "@/components/ui/button";
import { LockIcon } from "@/components/ui/icons";
import { ClubCoverBand } from "./club-cover";
import { Landscape } from "@/components/home/landscape";
import { sceneFor } from "@/lib/home/scene";

// La tarjeta sirve para "Mis clubes" y para "Descubrir". Un club privado puede
// aparecer aquí (te lo pasaron por enlace, o ya eres miembro), así que sí hace
// falta distinguir unirse (público, inmediato) de solicitar (privado, pendiente
// de moderación).
export function ClubCard({
  club,
  unread = 0,
  community = false,
}: {
  community?: boolean;
  club: ClubWithCount & { viewerStatus: ClubMembershipStatus };
  /** Posts y actividades ajenos desde tu última visita. */
  unread?: number;
}) {
  const t = useTranslations("club");
  const [status, setStatus] = useState(club.viewerStatus);
  const [isPending, startTransition] = useTransition();

  // Unirse a un club público es inmediato. A uno privado se SOLICITA, y queda
  // esperando a que un moderador lo resuelva.
  const isPrivate = club.visibility === "private";

  function handleJoin() {
    startTransition(async () => {
      if (isPrivate) {
        await requestJoinClub(club.id);
        setStatus("requested");
        return;
      }
      await joinClub(club.id);
      setStatus("active");
    });
  }

  const compact = "px-3.5 py-1.5 text-xs";

  return (
    // `h-full` + el pie con `mt-auto`: en una fila de la rejilla, un club sin
    // descripción quedaba más bajo que sus vecinos y el pie flotaba a media
    // altura. La celda ya se estira sola (`items-stretch` es el defecto de
    // grid); lo que faltaba era que la tarjeta ocupase la celda entera.
    <div
      className={
        community
          ? "relative flex flex-col"
          : "relative flex h-full flex-col overflow-hidden rounded-card border border-border bg-surface shadow-card"
      }
    >
      {/* La tarjeta ENTERA es el enlace (F3-014): el `after:inset-0` estira el
          área pulsable de este <Link> sobre toda la tarjeta, así que el botón
          «Abrir» del pie sobraba — repetía en un control lo que ya hacía el
          bloque en el que estaba dentro. Lo que sí es otra acción (unirse,
          solicitar, ver invitación) se levanta con `relative z-10` para quedar
          POR ENCIMA de esa capa; si no, el enlace se comería sus clics. */}
      <Link href={`/club/${club.slug}`} className="block after:absolute after:inset-0">
        <ClubCoverBand
          coverUrl={club.coverUrl}
          seed={club.id}
          className={community ? "flex min-h-44 items-end rounded-xl bg-cover bg-center" : "h-[74px]"}
        >
          {community && !club.coverUrl && (
            <Landscape
              scene={sceneFor({ itemId: club.id, title: club.name, genres: [], backdropUrl: null })}
            />
          )}
          {community && (
            <span className="relative flex min-h-44 w-full items-end bg-linear-to-t from-black/95 via-black/30 to-transparent px-5 pt-14 pb-5 font-serif text-2xl font-semibold wrap-anywhere text-white">
              {club.name}
            </span>
          )}
          <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full border border-border bg-surface/85 px-2 py-0.5 font-mono text-[9px] tracking-wide text-foreground uppercase backdrop-blur-sm">
            {isPrivate && <LockIcon aria-hidden className="h-2.5 w-2.5" />}
            {isPrivate ? t("chipPrivate") : t("chipPublic")}
          </span>
        </ClubCoverBand>

        <span className="flex flex-col gap-1 px-4 pt-3">
          <span
            className={community ? "hidden" : "truncate font-serif text-base font-semibold text-foreground"}
          >
            {club.name}
          </span>
          {club.description && (
            <span className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {club.description}
            </span>
          )}
        </span>
      </Link>

      <div className="mt-auto flex items-center justify-between gap-3 px-4 pt-3 pb-3.5">
        <span className="flex min-w-0 items-center gap-1.5 font-mono text-[10px] text-muted-foreground">
          {unread > 0 && <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-accent" />}
          <span className="truncate">
            {t("memberCount", { count: club.memberCount })}
            {unread > 0 && (
              <>
                {" · "}
                <span className="text-accent">{t("unreadCount", { count: unread })}</span>
              </>
            )}
          </span>
        </span>

        {status === "invited" ? (
          // Aceptar/rechazar vive en la cabecera del club (ClubHeader), que es
          // donde se ve de qué club se trata antes de decidir. Aquí solo hace
          // falta la puerta.
          <Link href={`/club/${club.slug}`} className={buttonVariants("green", `relative z-10 ${compact}`)}>
            {t("seeInvite")}
          </Link>
        ) : status === "requested" ? (
          <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{t("requestPending")}</span>
        ) : status === "none" ? (
          <Button
            type="button"
            variant={isPrivate ? "secondary" : "green"}
            className={`relative z-10 ${compact}`}
            disabled={isPending}
            onClick={handleJoin}
          >
            {isPrivate ? t("requestJoin") : t("join")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
