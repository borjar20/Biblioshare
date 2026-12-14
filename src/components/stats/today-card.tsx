import { HomeCover } from "@/components/home/home-cover";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { TodayPass } from "@/lib/stats/get-today-focus";
import type { DayActivity } from "@/lib/stats/types";
import { MEDIA_ACCENT } from "@/lib/catalog/media-accent";
import { getProgress, passPercent } from "@/lib/library/progress";
import { itemHref } from "@/lib/catalog/item-href";
import { TodayActions } from "./today-actions";

// La tarjeta destacada del frame G: el ítem sobre el que más vas a actuar hoy,
// con todo lo que necesitas para decidir en un vistazo — dónde vas, cuánto te
// falta de la meta y qué racha te juegas.
//
// El filo de color de la izquierda (.today::before) y las barras van con la var
// cruda --type-*, no con --color-type-*: `@theme inline` no las emite.
export async function TodayCard({
  pass,
  weekly,
  dailyGoalMinutes,
  nextEpisode,
  compactSummary,
}: {
  pass: TodayPass;
  /** Recuento breve de Inicio, solo visible en el estado resumido móvil. */
  compactSummary?: string;
  /** Solo para la meta de HOY, que es tuya y no de la obra: minutos de lectura
   *  del día, de todos los libros juntos. La racha y los puntos de la semana
   *  salen del propio pase. */
  weekly: DayActivity[];
  dailyGoalMinutes: number | null;
  /** Solo series: el primer episodio sin ver. null = serie al día o sin datos. */
  nextEpisode: { season: number; episode: number } | null;
}) {
  const t = await getTranslations("today");
  const tPasses = await getTranslations("passes");

  const { item } = pass;
  const accent = MEDIA_ACCENT[item.itemType];
  const progress = getProgress(item);
  const percent = progress ? passPercent(progress.current, progress.total) : null;
  // El pase de esta tarjeta está ABIERTO por definición (el destacado solo
  // pinta `in_progress`), así que el 100 solo aparece con el final alcanzado —
  // y entonces la fila de acciones ofrece «Marcar terminada».
  // Una serie AL DÍA también está al 100 %, pero no ha terminado: no se ofrece
  // «Marcar terminada» (fase 2 del rediseño de series).
  const reachedEnd =
    progress !== null && progress.current >= progress.total && !item.upToDate;

  const todayMinutes = weekly[weekly.length - 1]?.minutes ?? 0;
  const goalPercent = dailyGoalMinutes
    ? Math.min(100, Math.round((todayMinutes / dailyGoalMinutes) * 100))
    : 0;

  // Las películas no tienen sesiones, así que tampoco "⏱ Sesión": su registro
  // es la ficha.
  const sessionHref =
    item.itemType !== "movie" && item.activePassId ? `/sesion/${item.activePassId}` : null;

  const actions = (
    <TodayActions
      passId={item.activePassId}
      itemType={item.itemType}
      itemId={item.itemId}
      seriesId={item.itemId}
      nextEpisode={nextEpisode}
      reachedEnd={reachedEnd}
      sessionHref={sessionHref}
      logHref={`${itemHref(item.itemType, item.itemId)}?tab=log`}
      labels={{
        session: t("session"),
        log: t("log"),
        cancel: t("timerCancel"),
        register: t("timerRegister"),
        notes: t("timerNotes"),
        timerLabel: t("timerLabel"),
        markSeen: t("markSeen"),
        markDone: t("markDone"),
        nextEpisode: nextEpisode
          ? t("markEpisode", { season: nextEpisode.season, episode: nextEpisode.episode })
          : null,
      }}
    />
  );

  return (
    <article
      className="today-card relative overflow-hidden rounded-[14px] border border-border bg-surface shadow-card"
      style={{ ["--acc" as string]: `var(${accent.varName})` }}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 z-1 w-1 bg-[var(--acc)]" />

      <div className="today-card-body flex gap-3.5 p-3.5">
        <Link
          href={itemHref(item.itemType, item.itemId)}
          aria-label={item.title}
          className="today-card-cover relative h-[87px] w-[58px] shrink-0 overflow-hidden rounded-md bg-surface-muted shadow-cover"
        >
          <HomeCover url={item.coverUrl} title={item.title} sizes="(min-width: 1100px) 144px, 80px" />
        </Link>

        <div className="today-card-info min-w-0 flex-1">
          {/* Sin el tipo ("Libro · "): ya lo dicen el verbo —lectura/visionado—
              y el color de la tarjeta, así que repetirlo era ruido.

              `rereadCount` cuenta los pases CERRADOS ("leído N veces"), no el
              que tienes abierto ahora: el ordinal de ESTE pase es uno más. Sin
              el +1, una segunda lectura se anunciaba como la primera. */}
          <div className="home-focus-reveal"><p className="today-card-nth font-mono text-[9px] tracking-[0.1em] uppercase text-[var(--acc)]">
            {tPasses(`nth.${item.itemType}`, { n: item.rereadCount + 1 })}
          </p></div>
          <div className="today-title-slot">
            <Link
              href={itemHref(item.itemType, item.itemId)}
              title={item.title}
              className="today-card-title mt-[3px] block font-serif text-base leading-tight font-semibold text-foreground hover:underline"
            >
              {item.title}
            </Link>
          </div>

          <div className="home-focus-reveal"><p className="today-card-meta font-mono text-[10.5px] text-muted-foreground">
            {[
              pass.dayNumber != null ? t("day", { n: pass.dayNumber }) : null,
              pass.startedOn ? t("since", { date: shortDate(pass.startedOn) }) : null,
              pass.noteCount > 0 ? t("notes", { count: pass.noteCount }) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p></div>

          {/* Una película en el foco es una elección del sorteo «para ver», no
              algo a medias: ni barra de progreso ni meta de lectura (minutos)
              tienen sentido para ella — se queda solo la etiqueta de estado. El
              resto de tipos SÍ pintan la barra SIEMPRE (0% con «Sin avance» si no
              hay posición), para que el destacado no salte de alto al
              intercambiar un ítem con avance por otro sin él. */}
          {item.itemType === "movie" ? (
            <p className="mt-2 font-mono text-[10px] text-muted-foreground">{t("pickToWatch")}</p>
          ) : (
            <>
              <div className="today-card-progress mt-2">
                <div className="today-card-progress-bar h-[5px] overflow-hidden rounded-full bg-surface-3">
                  <div
                    className="h-full rounded-full bg-[var(--acc)]"
                    style={{ width: `${percent ?? 0}%` }}
                  />
                </div>
                <div className="today-card-progress-label mt-1.5 flex items-center justify-between font-mono text-[10px] text-muted-foreground">
                  <span>{progress ? progressLabel(item.itemType, progress, t) : t("noProgress")}</span>
                  {percent != null && <span>{`${percent}%`}</span>}
                </div>
              </div>

              {dailyGoalMinutes ? (
                <div className="home-focus-reveal"><div><div className="today-card-goal mt-[9px] flex items-center gap-2">
                  <span className="font-mono text-[9px] tracking-[0.05em] whitespace-nowrap uppercase text-muted-foreground">
                    {t("goalToday")}
                  </span>
                  <div className="h-[5px] flex-1 overflow-hidden rounded-full bg-surface-3">
                    <div className="h-full rounded-full bg-gold" style={{ width: `${goalPercent}%` }} />
                  </div>
                  <span className="font-mono text-[10px] font-medium text-gold-ink">
                    {t("goalMinutes", { done: todayMinutes, goal: dailyGoalMinutes })}
                  </span>
                </div></div></div>
              ) : null}
            </>
          )}

          {/* Racha y semana DE ESTE PASE: en una tarjeta que habla de un título
              concreto, "Racha 6 d" solo puede querer decir seis días seguidos
              con ESE título. La global sigue en el rail y en Perfil › Panel,
              donde sí habla de ti. En película no va: no tiene sesiones, así que
              racha y semana serían siempre cero.
              `min-h`: reserva el alto de la píldora ◆ para que un pase sin racha
              (solo WeekDots, más bajos) no encoja la fila y descuadre el destacado
              al intercambiarlo. */}
          {item.itemType !== "movie" && (
            <div className="home-focus-reveal"><div><div className="today-card-streak mt-2.5 flex min-h-[22px] flex-wrap items-center gap-2">
              {pass.streakDays > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-gold/16 px-2.5 py-[3px] font-mono text-[10px] font-medium text-gold-ink">
                  <span aria-hidden className="text-gold">
                    ◆
                  </span>
                  {t("streak", { count: pass.streakDays })}
                </span>
              )}
              <WeekDots days={pass.week} />
            </div></div></div>
          )}
          {compactSummary && <p className="today-card-summary-meta">{compactSummary}</p>}
        </div>
      </div>

      <div className="home-focus-reveal today-card-actions">{actions}</div>
    </article>
  );
}

// Los 7 días como cuadraditos: hoy va en hueco con borde, los días que tocaste
// ESTE título, rellenos. No es la barra del rail en miniatura: aquella son tus
// minutos de lectura de todo junto; esta, tu constancia con esta obra.
function WeekDots({ days }: { days: { date: string; active: boolean }[] }) {
  const todayIndex = days.length - 1;
  return (
    <span aria-hidden className="ml-auto flex gap-[3px]">
      {days.map((day, i) => (
        <i
          key={day.date}
          className={`h-[9px] w-[9px] rounded-[2px] ${
            i === todayIndex
              ? "border-[1.5px] border-[var(--acc)] bg-transparent"
              : day.active
                ? "bg-[var(--acc)]"
                : "bg-surface-3"
          }`}
        />
      ))}
    </span>
  );
}

function shortDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d}/${m}`;
}

function progressLabel(
  itemType: string,
  progress: { current: number; total: number },
  t: Awaited<ReturnType<typeof getTranslations<"today">>>,
): string {
  return itemType === "book"
    ? t("page", { current: progress.current, total: progress.total })
    : t("episode", { current: progress.current, total: progress.total });
}
