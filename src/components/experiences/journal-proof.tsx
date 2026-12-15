"use client";
import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { itemHref } from "@/lib/catalog/item-href";
import { inks, type Journal } from "@/lib/experiences/journal";
import type { MomentKind, ExperienceState } from "@/lib/experiences/types";
import { ExperienceArtwork, ExperienceKindIcon } from "./experience-artwork";
import { ExperienceDate } from "./experience-date";

export type Proof = {
  title: string;
  kind: MomentKind;
  date: string;
  state: ExperienceState;
  place: string;
  cover?: string;
  j?: Journal;
};
export function Ticket({ p }: { p: Proof }) {
  const t = useTranslations("experiences");
  const tone = inks[p.j?.ink ?? 0];
  return (
    <div className="flex min-h-32 w-full overflow-hidden rounded-xl bg-[#f7e8cb] text-left text-[#39251a] shadow-cover [mask:radial-gradient(circle_at_0_50%,transparent_7px,black_8px)_left/51%_100%_no-repeat,radial-gradient(circle_at_100%_50%,transparent_7px,black_8px)_right/51%_100%_no-repeat]">
      <div
        style={{ backgroundColor: tone }}
        className="relative flex w-1/4 flex-col items-center justify-center gap-2 border-r-2 border-dashed border-black/20 text-xs text-white"
      >
        {p.j?.picture && p.cover && (
          <Image
            src={p.cover}
            alt=""
            fill
            unoptimized
            className="object-cover brightness-50"
          />
        )}
        <span className="relative">
          <ExperienceKindIcon kind={p.kind} className="h-8 w-8" />
        </span>
        <span className="relative text-center">{t("kinds." + p.kind)}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center p-4">
        <span className="text-xs font-semibold" style={{ color: tone }}>
          {t("states." + p.state)}
          {p.date && " · "}
          {p.date && <ExperienceDate startsOn={p.date} endsOn={null} />}
        </span>
        <b className="my-1 line-clamp-2 font-serif text-xl leading-tight [overflow-wrap:anywhere]">
          {p.title || t("album.previewUntitled")}
        </b>
        <span className="truncate text-xs">{p.place}</span>
        <div className="mt-3 h-4 w-4/5 bg-[repeating-linear-gradient(90deg,#302018_0_2px,transparent_2px_4px,#302018_4px_5px,transparent_5px_9px,#302018_9px_12px,transparent_12px_14px)]" />
      </div>
      <span className="border-l border-dashed border-black/40 px-2 text-center font-mono text-[10px] tracking-widest [writing-mode:vertical-rl]">
        BIBLIOSHARE
      </span>
    </div>
  );
}
export function Stamp({ p }: { p: Proof }) {
  const t = useTranslations("experiences");
  return (
    <div
      style={{ color: inks[p.j?.ink ?? 0] }}
      className="grid size-24 shrink-0 -rotate-6 place-content-center justify-items-center gap-1 rounded-full border-4 border-double bg-[#f6e8cb] text-center text-[10px] font-bold uppercase shadow-sm"
    >
      <span>{t("kinds." + p.kind)}</span>
      <ExperienceKindIcon kind={p.kind} className="size-7" />
      <span className="border-y px-1 font-mono">{p.date || "Biblioshare"}</span>
    </div>
  );
}
export function JournalNotes({ j }: { j: Journal }) {
  const t = useTranslations("experiences.editor");
  return (
    <div className="space-y-3 [overflow-wrap:anywhere]">
      {j.rating > 0 && (
        <div
          className="tracking-widest text-gold-ink"
          aria-label={t("score", { n: j.rating })}
        >
          {"★".repeat(j.rating)}
        </div>
      )}
      {j.text && (
        <blockquote className="whitespace-pre-line border-l-2 border-accent pl-3 font-serif text-lg italic">
          {j.text}
        </blockquote>
      )}
      <dl className="flex flex-wrap gap-4">
        {Object.entries(j.facts).map(
          ([k, v]) =>
            v && (
              <div key={k}>
                <dt className="text-xs text-muted-foreground">
                  {t("fields." + k)}
                </dt>
                <dd>{v}</dd>
              </div>
            ),
        )}
      </dl>
      {j.mood && <p>{t("moods." + j.mood)}</p>}
      {j.works.map((w) => (
        <Link
          className="block text-accent-ink underline"
          key={w.id}
          href={itemHref(w.type, w.id)}
        >
          {w.title}
        </Link>
      ))}
    </div>
  );
}
export function JournalProof({ p }: { p: Proof }) {
  const t = useTranslations("experiences");
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-serif text-xl font-semibold">
          {t("editor.preview")}
        </h2>
        <small>{t("states." + p.state)}</small>
      </div>
      <div className="relative isolate flex min-h-60 items-end overflow-hidden rounded-2xl p-6 text-[#fff3dd]">
        {p.cover ? (
          <Image
            alt=""
            fill
            unoptimized
            src={p.cover}
            style={{ objectPosition: "50% " + (p.j?.crop ?? 50) + "%" }}
            className="-z-20 object-cover"
          />
        ) : (
          <ExperienceArtwork
            kind={p.kind}
            className="!absolute inset-0 -z-20"
          />
        )}
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#190f09] via-black/40 to-transparent" />
        <div className="min-w-0 space-y-1">
          <small>
            {t("kinds." + p.kind)}
            {p.j?.facts.city && " · " + p.j.facts.city}
          </small>
          <h2 className="font-serif text-3xl font-semibold leading-tight [overflow-wrap:anywhere] lg:text-4xl">
            {p.title || t("album.previewUntitled")}
          </h2>
          <p>{p.place}</p>
        </div>
      </div>
      {p.j && <JournalNotes j={p.j} />}
      <Ticket p={p} />
      {p.state !== "cancelled" && (
        <div className="flex items-center gap-5 py-3">
          <Stamp p={p} />
          <h3 className="font-serif text-xl">
            {t(p.state === "planned" ? "editor.planStamp" : "editor.stamp")}
          </h3>
        </div>
      )}
      {p.j?.guests.join(" · ")}
      {p.j?.rows.map((r, i) => (
        <div key={i} className="border-t border-border py-2">
          {i + 1}. {r.title} {r.favorite ? "♥" : ""} {r.detail}{" "}
          {"★".repeat(r.stars)}
        </div>
      ))}
    </div>
  );
}
