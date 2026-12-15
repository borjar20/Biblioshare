"use client";
import Image from "next/image";
import { useState, useRef } from "react";
import { useTranslations } from "next-intl";
import {
  categories,
  inks,
  moods,
  type Journal,
} from "@/lib/experiences/journal";
import type {
  ExperienceCompanion,
  ExperienceState,
  MomentKind,
} from "@/lib/experiences/types";
import { searchJournalWorks } from "@/lib/experiences/journal-search";
import { findExperienceAccount } from "@/lib/experiences/participant-actions";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export type Invite = { id: string; name: string };
export type Upload = { file: File; url: string; row?: number };
const chip =
  "min-h-10 rounded-full border border-border px-3 text-sm aria-pressed:border-accent aria-pressed:bg-accent/10";
const section = "min-w-0 space-y-3 border-t border-border pt-5";
const heading = "font-serif text-xl font-semibold";
async function resize(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw Error();
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject()), "image/jpeg", 0.8),
  );
  if (blob.size > 2097152) throw Error();
  return new File([blob], "foto.jpg", { type: "image/jpeg" });
}

export function Extras({
  kind,
  state,
  j,
  set,
  files,
  changeFiles,
  busy,
  setBusy,
  invites,
  invite,
  companions,
  editing,
  changeDate,
}: {
  kind: MomentKind;
  state: ExperienceState;
  j: Journal;
  set: (v: Partial<Journal>) => void;
  files: Upload[];
  changeFiles: (v: Upload[]) => void;
  busy: boolean;
  setBusy: (v: boolean) => void;
  invites: Invite[];
  invite: (v: Invite[]) => void;
  companions: ExperienceCompanion[];
  editing: boolean;
  changeDate: (date: string) => void;
}) {
  const t = useTranslations("experiences.editor"),
    base = useTranslations("experiences");
  const [error, setError] = useState(""),
    [personError, setPersonError] = useState(""),
    [date, setDate] = useState(""),
    [name, setName] = useState(""),
    [query, setQuery] = useState(""),
    [works, setWorks] = useState<Awaited<
      ReturnType<typeof searchJournalWorks>
    > | null>(null);
  const running = useRef(false);
  async function add(filesIn: File[], row?: number) {
    if (running.current || !filesIn.length) return;
    if (files.length + filesIn.length > 40) {
      setError(base("errors.limit"));
      return;
    }
    running.current = true;
    setBusy(true);
    setError("");
    const batch: Upload[] = [];
    try {
      for (const image of filesIn) {
        const file = await resize(image);
        batch.push({ file, row, url: URL.createObjectURL(file) });
      }
      changeFiles([...files, ...batch]);
      if (filesIn[0].lastModified)
        setDate(new Date(filesIn[0].lastModified).toISOString().slice(0, 10));
    } catch {
      batch.forEach((f) => URL.revokeObjectURL(f.url));
      setError(base("errors.unsupported_image"));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  function picker(text: string, row?: number, camera = false) {
    return (
      <label className="relative inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-dashed border-border px-3 text-sm focus-within:ring-2">
        {text}
        <input
          className="sr-only"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture={camera ? "environment" : undefined}
          multiple={!camera && row === undefined}
          onChange={(e) => {
            void add(Array.from(e.target.files ?? []), row);
            e.target.value = "";
          }}
        />
      </label>
    );
  }
  function move(i: number, to: number) {
    const next = files.slice();
    next.splice(to, 0, ...next.splice(i, 1));
    changeFiles(next);
  }
  function stars(n: number, update: (value: number) => void) {
    return (
      <div className="flex">
        {[1, 2, 3, 4, 5].map((x) => (
          <button
            type="button"
            className={
              "size-9 text-xl " +
              (n >= x ? "text-gold-ink" : "text-muted-foreground")
            }
            aria-pressed={x <= n}
            key={x}
            aria-label={t("score", { n: x })}
            onClick={() => update(n === x ? 0 : x)}
          >
            ★
          </button>
        ))}
      </div>
    );
  }
  function guest(n: string) {
    if (n && !j.guests.includes(n)) set({ guests: [...j.guests, n] });
    setName("");
  }
  function account(a: Invite) {
    invite(
      invites.some((b) => a.id === b.id)
        ? invites.filter((b) => a.id !== b.id)
        : [...invites, a],
    );
  }
  async function lookup() {
    setPersonError("");
    const res = await findExperienceAccount(name.trim());
    if (!res.ok) setPersonError(base("errors." + res.error));
    else {
      account(res.data);
      setName("");
    }
  }
  const lived = state === "lived";
  return (
    <>
      <section
        className={section}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!e.currentTarget.closest("fieldset:disabled"))
            void add(Array.from(e.dataTransfer.files));
        }}
      >
        <h2 className={heading}>{t("photos")}</h2>
        <p className="text-xs text-muted-foreground">{t("first")}</p>
        <div className="flex flex-wrap gap-3">
          {files.map((f, i) => (
            <div key={f.url} className="relative w-24">
              <button
                type="button"
                aria-label={t("cover")}
                onClick={() => move(i, 0)}
              >
                <Image
                  src={f.url}
                  alt=""
                  width={100}
                  height={80}
                  unoptimized
                  className={
                    "h-20 rounded-lg object-cover " +
                    (!i ? "ring-2 ring-accent" : "")
                  }
                />
              </button>
              <button
                type="button"
                aria-label={t("remove")}
                className="absolute right-0 top-0 size-8 rounded-full bg-black/70 text-white"
                onClick={() => {
                  URL.revokeObjectURL(f.url);
                  changeFiles(files.filter((x) => x !== f));
                }}
              >
                ×
              </button>
              {i > 0 && (
                <button
                  type="button"
                  aria-label={t("move")}
                  className="absolute bottom-1 left-0 size-8 rounded-full bg-black/70 text-white"
                  onClick={() => move(i, i - 1)}
                >
                  ←
                </button>
              )}
            </div>
          ))}
          {picker(t("add"))}
          <span className="lg:hidden">
            {picker(t("camera"), undefined, true)}
          </span>
        </div>
        {busy && <p role="status">{t("pending")}</p>}
        {error && <p role="alert">{error}</p>}
        {date && (
          <button
            className="text-sm text-accent-ink"
            type="button"
            onClick={() => {
              changeDate(date);
              setDate("");
            }}
          >
            {t("date")} · {date}
          </button>
        )}
        {(files.length > 0 || editing) && (
          <label className="flex gap-4 text-sm">
            {t("crop")}
            <input
              type="range"
              value={j.crop}
              onChange={(e) => set({ crop: +e.target.value })}
            />
          </label>
        )}
      </section>
      <section className={section}>
        <h2 className={heading}>{base("kinds." + kind)}</h2>
        <p className="text-xs text-muted-foreground">{t("private")}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            "city",
            ...categories[kind],
            ...(state === "planned"
              ? [
                  "booking",
                  "reminder",
                  ...(!categories[kind].includes("time") ? ["time"] : []),
                ]
              : []),
          ].map((k) => (
            <label key={k} className="text-sm">
              {t("fields." + k)}
              <Input
                maxLength={160}
                className="mt-1 w-full"
                type={k === "time" ? "time" : "text"}
                value={j.facts[k] ?? ""}
                onChange={(e) =>
                  set({ facts: { ...j.facts, [k]: e.target.value } })
                }
              />
            </label>
          ))}
        </div>
      </section>
      {!editing && (
        <section className={section}>
          <h2 className={heading}>{t("headings." + kind)}</h2>
          <p className="text-xs text-muted-foreground">{t("publicRows")}</p>
          {j.rows.map((r, i) => {
            const update = (v: Partial<typeof r>) =>
              set({
                rows: j.rows.map((a, n) => (i === n ? { ...a, ...v } : a)),
              });
            return (
              <div key={i} className="space-y-2 border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs">{i + 1}</span>
                  <Input
                    required
                    maxLength={160}
                    className="min-w-0 flex-1"
                    aria-label={t("rows." + kind) + " " + (i + 1)}
                    value={r.title}
                    onChange={(e) => update({ title: e.target.value })}
                  />
                  <button
                    type="button"
                    className="size-9 text-xl text-accent-ink"
                    aria-label={t("fav")}
                    aria-pressed={r.favorite}
                    onClick={() =>
                      set({
                        rows: j.rows.map((a, n) => ({
                          ...a,
                          favorite: i === n && !r.favorite,
                        })),
                      })
                    }
                  >
                    {r.favorite ? "♥" : "♡"}
                  </button>
                  <button
                    type="button"
                    className="size-9"
                    aria-label={t("remove")}
                    onClick={() => {
                      set({ rows: j.rows.filter((a) => a !== r) });
                      changeFiles(
                        files.map((f) => ({
                          ...f,
                          row:
                            f.row === undefined || f.row === i
                              ? undefined
                              : f.row > i
                                ? f.row - 1
                                : f.row,
                        })),
                      );
                    }}
                  >
                    ×
                  </button>
                </div>
                <Input
                  value={r.detail}
                  maxLength={160}
                  aria-label={t("rowDetail")}
                  placeholder={t("rowDetail")}
                  onChange={(e) => update({ detail: e.target.value })}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {picker(
                    t("add") + " · " + files.filter((f) => f.row === i).length,
                    i,
                  )}
                  {lived && stars(r.stars, (stars) => update({ stars }))}
                </div>
              </div>
            );
          })}
          <button
            className={chip}
            type="button"
            disabled={j.rows.length >= 50}
            onClick={() =>
              set({
                rows: [
                  ...j.rows,
                  { title: "", detail: "", stars: 0, favorite: false },
                ],
              })
            }
          >
            ＋ {t("addRow", { name: t("rows." + kind) })}
          </button>
        </section>
      )}
      {!editing && (
        <section className={section}>
          <h2 className={heading}>{t("guests")}</h2>
          {personError && <p role="alert">{personError}</p>}
          <p className="text-xs text-muted-foreground">{t("inviteHint")}</p>
          <div className="flex flex-wrap gap-2">
            {companions
              .filter(
                (a) => a.userId && !invites.some((b) => b.id === a.userId),
              )
              .map((a) => (
                <button
                  type="button"
                  className={chip}
                  key={a.id}
                  onClick={() =>
                    account({
                      id: a.userId!,
                      name: a.displayName || a.username || "",
                    })
                  }
                >
                  {a.avatarUrl && (
                    <Image
                      src={a.avatarUrl}
                      alt=""
                      width={24}
                      height={24}
                      className="mr-2 inline-block rounded-full"
                      unoptimized
                    />
                  )}
                  @{a.username}
                </button>
              ))}
            {invites.map((a) => (
              <button
                type="button"
                aria-pressed
                className={chip}
                key={a.id}
                onClick={() => account(a)}
              >
                @{a.name} ×
              </button>
            ))}
            {j.guests.map((a) => (
              <button
                type="button"
                key={a}
                className={chip}
                onClick={() => set({ guests: j.guests.filter((n) => n !== a) })}
              >
                {a} ×
              </button>
            ))}
          </div>
          <Input
            value={name}
            maxLength={80}
            aria-label={t("guests")}
            placeholder={"@usuario · " + t("guest")}
            onChange={(e) => setName(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={!name.trim() || j.guests.length >= 29}
              onClick={() => guest(name.trim())}
            >
              {t("addGuest")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={!name.trim()}
              onClick={lookup}
            >
              {t("invite")}
            </Button>
          </div>
        </section>
      )}
      <section className={section}>
        <h2 className={heading}>{t("works")}</h2>
        {j.works.map((w) => (
          <button
            className={chip}
            type="button"
            key={w.id}
            onClick={() => set({ works: j.works.filter((a) => a !== w) })}
          >
            {w.title} ×
          </button>
        ))}
        <div className="flex gap-2">
          <Input
            value={query}
            className="min-w-0 flex-1"
            maxLength={100}
            aria-label={t("search")}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Button
            type="button"
            variant="secondary"
            onClick={async () => setWorks(await searchJournalWorks(query))}
          >
            {t("search")}
          </Button>
        </div>
        {works?.length === 0 && <p>{t("none")}</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          {works?.map((w) => (
            <button
              key={w.id}
              disabled={
                j.works.length >= 20 || j.works.some((a) => a.id === w.id)
              }
              className="flex items-center gap-3 text-left disabled:opacity-40"
              type="button"
              onClick={() =>
                set({
                  works: [
                    ...j.works,
                    { id: w.id, type: w.type, title: w.title },
                  ],
                })
              }
            >
              {w.coverUrl && (
                <Image
                  unoptimized
                  width={38}
                  height={55}
                  src={w.coverUrl}
                  alt=""
                />
              )}
              {w.title}
            </button>
          ))}
        </div>
      </section>
      <section className={section}>
        <h2 className={heading}>{t(lived ? "notes" : "plans")}</h2>
        {lived && (
          <div className="flex flex-wrap items-center justify-between gap-1">
            {t("rating")}
            {stars(j.rating, (rating) => set({ rating }))}
          </div>
        )}
        <textarea
          aria-label={t(lived ? "notes" : "plans")}
          className="min-h-28 w-full rounded-xl border border-border bg-surface p-3"
          maxLength={4000}
          value={j.text}
          onChange={(e) => set({ text: e.target.value })}
        />
        {lived && (
          <div className="flex flex-wrap gap-2">
            {moods.map((m) => (
              <button
                key={m}
                className={chip}
                type="button"
                aria-pressed={m === j.mood}
                onClick={() => set({ mood: m === j.mood ? "" : m })}
              >
                {t("moods." + m)}
              </button>
            ))}
          </div>
        )}
      </section>
      <section className={section}>
        <h2 className={heading}>{t("ticket")}</h2>
        <div className="flex flex-wrap items-center gap-3">
          {inks.map((background, i) => (
            <button
              type="button"
              key={background}
              aria-label={t("color", { n: i + 1 })}
              aria-pressed={j.ink === i}
              style={{ background }}
              className="size-9 rounded-full text-white"
              onClick={() => set({ ink: i })}
            >
              {j.ink === i ? "✓" : ""}
            </button>
          ))}
          <label>
            <input
              type="checkbox"
              checked={j.picture}
              onChange={(e) => set({ picture: e.target.checked })}
            />{" "}
            {t("photo")}
          </label>
        </div>
      </section>
    </>
  );
}
