"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { MOMENT_KINDS, type ExperiencePreview } from "@/lib/experiences/types";
import { ExperienceCard } from "./experience-card";
import {
  ExperienceArtwork,
  ExperienceKindIcon,
  ExperiencePeople,
} from "./experience-artwork";
import { ExperienceDate } from "./experience-date";
import { Ticket, Stamp } from "./journal-proof";
import type { AlbumIndex } from "@/lib/experiences/album-index";
import { emptyJournal, inks } from "@/lib/experiences/journal";

function proof(e: ExperiencePreview, index: AlbumIndex) {
  const look = index.looks[e.id];
  return {
    kind: e.moments[0]?.kind ?? "other",
    title: e.title,
    state: e.state,
    date: e.startsOn ?? "",
    place: e.moments[0]?.placeLabel ?? "",
    cover: e.coverPhotoId
      ? "/api/experience-photos/" + e.coverPhotoId
      : undefined,
    j: { ...emptyJournal(), ...look },
  };
}
const tab =
  "min-h-11 rounded-xl border border-border px-3 text-sm aria-pressed:bg-surface-muted aria-pressed:text-accent-ink";
export function AlbumViews({
  items,
  viewerId,
  index,
}: {
  items: ExperiencePreview[];
  viewerId: string;
  index: AlbumIndex;
}) {
  const t = useTranslations("experiences"),
    [mode, setMode] = useState("all"),
    [shared, setShared] = useState(false),
    [search, setSearch] = useState(""),
    [slide, setSlide] = useState(0),
    [tone, setTone] = useState(1),
    [paper, setPaper] = useState(false),
    [blue, setBlue] = useState(false);
  const prefKey = "experience-passport:v1:" + viewerId;
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(prefKey) ?? "null");
        if (saved) {
          if (Number.isInteger(saved.tone) && inks[saved.tone])
            setTone(saved.tone);
          setPaper(saved.paper === true);
          setBlue(saved.blue === true);
        }
      } catch {}
    });
    return () => cancelAnimationFrame(frame);
  }, [prefKey]);
  function personalize(
    v: Partial<{ tone: number; paper: boolean; blue: boolean }>,
  ) {
    const prefs = { tone, paper, blue, ...v };
    setTone(prefs.tone);
    setPaper(prefs.paper);
    setBlue(prefs.blue);
    try {
      localStorage.setItem(prefKey, JSON.stringify(prefs));
    } catch {}
  }
  const matches = items.filter(
    (e) =>
      (!shared ||
        e.participants.some(
          (a) => a.userId !== viewerId && a.invitationState === "accepted",
        )) &&
      [e.title, ...e.moments.flatMap((m) => [m.title, m.placeLabel])]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const sorted = matches
    .slice()
    .sort((a, b) =>
      (b.startsOn || b.createdAt).localeCompare(a.startsOn || a.createdAt),
    );
  const e = matches[slide % matches.length],
    p = e && proof(e, index);
  const spots = matches.flatMap((e) =>
    e.moments.flatMap((m) =>
      m.placeId && index.locations[m.placeId]
        ? [
            {
              ...index.locations[m.placeId],
              title: e.title,
              label: m.placeLabel,
              id: e.id,
              key: m.id,
            },
          ]
        : [],
    ),
  );
  const span = (values: number[]) => {
    const low = Math.min(...values),
      range = Math.max(...values) - low;
    return (v: number) => (range ? 8 + (84 * (v - low)) / range : 50);
  };
  const x = span(spots.map((s) => s.lng)),
    y = span(spots.map((s) => s.lat));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {["all", "timeline", "tickets", "map", "passport"].map((v) => (
            <button
              type="button"
              className={tab}
              aria-pressed={mode === v}
              onClick={() => setMode(v)}
              key={v}
            >
              {t("editor." + v)}
            </button>
          ))}
        </div>
        {mode !== "passport" && (
          <div className="flex min-w-0 flex-wrap gap-2">
            <input
              type="search"
              className="min-h-11 min-w-0 rounded-xl border border-border bg-surface px-3"
              aria-label={t("editor.searchPage")}
              placeholder={t("editor.searchPage")}
              value={search}
              onChange={(ev) => setSearch(ev.target.value)}
            />
            <button
              type="button"
              className={tab}
              aria-pressed={shared}
              onClick={() => setShared(!shared)}
            >
              {t("editor.shared")}
            </button>
          </div>
        )}
      </div>
      {mode === "passport" ? (
        <div className="space-y-5">
          <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
            <div
              className="grid place-content-center gap-5 rounded-2xl p-10 text-center text-[#ffe3a3] outline-1 -outline-offset-8 outline-[#ffe3a355] shadow-cover"
              style={{ backgroundColor: inks[tone] }}
            >
              <small className="tracking-widest">BIBLIOSHARE</small>
              <h2 className="font-serif text-4xl">{t("editor.passport")}</h2>
              <p>
                {Object.keys(index.stamps).length} / {MOMENT_KINDS.length}
              </p>
            </div>
            <div
              className="grid grid-cols-2 rounded-xl bg-gradient-to-r from-transparent via-black/10 to-transparent p-3 text-[#4c3926] shadow-cover sm:grid-cols-4 lg:grid-cols-6"
              style={{ backgroundColor: paper ? "#dae1db" : "#f5e8cb" }}
            >
              {MOMENT_KINDS.map((kind, i) => {
                const a = index.stamps[kind];
                return (
                  <Link
                    key={kind}
                    href={
                      a
                        ? "/experiencia/" + a.id
                        : "/experiencias/nueva?kind=" + kind
                    }
                    className={
                      "flex min-w-0 flex-col items-center justify-center gap-2 p-2 text-center text-xs " +
                      (i === 2 || i === 7 ? "lg:col-span-2" : "")
                    }
                  >
                    {a ? (
                      <>
                        <Stamp
                          p={{
                            ...a,
                            kind,
                            state: "lived",
                            place: "",
                            j: {
                              ...emptyJournal(),
                              ink: blue ? 3 : i % inks.length,
                            },
                          }}
                        />
                        <span className="line-clamp-2 [overflow-wrap:anywhere]">
                          {a.title}
                        </span>
                      </>
                    ) : (
                      <span className="grid size-24 place-content-center justify-items-center gap-2 rounded-full border border-dashed border-current">
                        <ExperienceKindIcon kind={kind} className="size-6" />＋{" "}
                        {t("kinds." + kind)}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            {inks.map((background, i) => (
              <button
                type="button"
                key={background}
                style={{ background }}
                aria-label={t("editor.color", { n: i + 1 })}
                className="size-10 rounded-full text-white"
                onClick={() => personalize({ tone: i })}
              >
                {i === tone ? "✓" : ""}
              </button>
            ))}
            <button
              type="button"
              className={tab}
              aria-pressed={paper}
              onClick={() => personalize({ paper: !paper })}
            >
              {t("editor.paper")}
            </button>
            <button
              type="button"
              className={tab}
              aria-pressed={blue}
              onClick={() => personalize({ blue: !blue })}
            >
              {t("editor.ink")}
            </button>
          </div>
        </div>
      ) : !e ? (
        <p>{t("filteredEmpty")}</p>
      ) : mode === "map" ? (
        spots.length ? (
          <div className="space-y-4">
            <div className="relative h-72 overflow-hidden rounded-xl bg-[#c4cdb0] bg-[repeating-radial-gradient(ellipse_at_20%_10%,transparent_0_16px,#44593b22_17px_18px)] text-[#2e4838]">
              <span className="absolute right-2 top-1">N ↑</span>
              {spots.map((s, i) => (
                <Link
                  title={s.label || s.title}
                  key={s.key}
                  href={"/experiencia/" + s.id}
                  className="absolute grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#9e432a] font-bold text-white"
                  style={{ left: x(s.lng) + "%", top: 100 - y(s.lat) + "%" }}
                >
                  {i + 1}
                </Link>
              ))}
            </div>
            <small>{t("editor.mapHint")}</small>
            {spots.map((s, i) => (
              <div
                key={s.key}
                className="flex flex-wrap justify-between gap-2 border-b border-border pb-3"
              >
                <Link href={"/experiencia/" + s.id}>
                  {i + 1}. {s.label} · {s.title}
                </Link>
                <a
                  rel="noreferrer"
                  target="_blank"
                  className="text-accent-ink"
                  href={
                    "https://www.openstreetmap.org/?mlat=" +
                    s.lat +
                    "&mlon=" +
                    s.lng +
                    "#map=15/" +
                    s.lat +
                    "/" +
                    s.lng
                  }
                >
                  OpenStreetMap ↗
                </a>
              </div>
            ))}
          </div>
        ) : (
          <p>{t("editor.noMap")}</p>
        )
      ) : mode === "tickets" ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {matches.map((a) => (
            <Link key={a.id} href={"/experiencia/" + a.id}>
              <Ticket p={proof(a, index)} />
            </Link>
          ))}
        </div>
      ) : mode === "timeline" ? (
        sorted.map((a) => (
          <Link
            key={a.id}
            href={"/experiencia/" + a.id}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3"
          >
            <span className="flex items-center gap-4">
              <ExperienceKindIcon
                kind={a.moments[0]?.kind ?? "other"}
                className="size-6 shrink-0"
              />
              <b className="font-serif text-xl">{a.title}</b>
            </span>
            <ExperienceDate startsOn={a.startsOn} endsOn={a.endsOn} />
            <ExperiencePeople people={a.participants} />
          </Link>
        ))
      ) : (
        <>
          {matches.length > 1 && (
            <div className="relative isolate overflow-hidden rounded-2xl text-[#fff3dd]">
              {p.cover ? (
                <Image
                  alt=""
                  src={p.cover}
                  fill
                  unoptimized
                  style={{ objectPosition: "50% " + p.j.crop + "%" }}
                  className="-z-20 object-cover"
                />
              ) : (
                <ExperienceArtwork
                  kind={p.kind}
                  className="!absolute inset-0 -z-20"
                />
              )}
              <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#18100eee] to-[#18100e33]" />
              <Link
                className="flex min-h-60 flex-col justify-center gap-4 p-6 sm:p-10"
                href={"/experiencia/" + e.id}
              >
                <small>
                  {t("kinds." + p.kind)} ·{" "}
                  <ExperienceDate startsOn={e.startsOn} endsOn={e.endsOn} />
                </small>
                <h2 className="max-w-2xl font-serif text-3xl font-semibold [overflow-wrap:anywhere] lg:text-5xl">
                  {e.title}
                </h2>
                <span>{p.place}</span>
              </Link>
              <div className="absolute bottom-3 right-4 flex gap-2">
                {[-1, 1].map((n) => (
                  <button
                    type="button"
                    aria-label={t(n === 1 ? "editor.next" : "editor.previous")}
                    className="size-11 rounded-full bg-black/50"
                    key={n}
                    onClick={() =>
                      setSlide((slide + n + matches.length) % matches.length)
                    }
                  >
                    {n === 1 ? "→" : "←"}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="grid items-stretch gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {matches.map((a) => (
              <ExperienceCard key={a.id} experience={a} viewerId={viewerId} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
