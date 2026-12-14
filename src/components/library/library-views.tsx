"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import { useLibrarySetting } from "./use-library-setting";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { itemHref } from "@/lib/catalog/item-href";
import type { LibraryItem } from "@/lib/library/types";
import { LibraryIcon, ListCheckIcon, BookIcon, FilmIcon, SeriesIcon } from "@/components/ui/icons";

const modes = ["covers", "spines", "list"] as const;
type Mode = (typeof modes)[number];
type View = { mode: Mode; density: number };
const initial: View = { mode: "covers", density: 3 };
const Context = createContext<{ view: View; change: (v: View) => void } | null>(null);
export function LibraryViews({ userId, children }: { userId: string; children: ReactNode }) {
  const key = "biblioshare:view:" + userId;
  const [view, change] = useLibrarySetting<View>(key, (raw) => {
    try {
      const data = JSON.parse(raw || "null");
      if (data && modes.includes(data.mode) && [2, 3, 4].includes(data.density))
        return { mode: data.mode, density: data.density };
    } catch {
      /* Valor inválido. */
    }
    return initial;
  });
  return (
    <Context.Provider value={{ view, change }}>
      <div className="library-space" data-view={view.mode} data-columns={view.density}>
        {children}
      </div>
    </Context.Provider>
  );
}
export function useLibraryMode() {
  return useContext(Context)?.view.mode ?? "covers";
}
export function ViewSwitch() {
  const ctx = useContext(Context);
  const t = useTranslations("library.display");
  if (!ctx) return null;
  const { view, change } = ctx;
  return (
    <div className="view-switch" role="group" aria-label={t("view")}>
      {modes.map((m) => (
        <button
          type="button"
          key={m}
          title={t(m)}
          aria-label={t(m)}
          aria-pressed={view.mode === m}
          onClick={() => change({ ...view, mode: m })}
        >
          {m === "list" ? (
            <ListCheckIcon />
          ) : m === "spines" ? (
            <LibraryIcon />
          ) : (
            <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden>
              <path d="M1 1h6v6H1zm8 0h6v6H9zM1 9h6v6H1zm8 0h6v6H9z" />
            </svg>
          )}
        </button>
      ))}
    </div>
  );
}
export function Density() {
  const ctx = useContext(Context);
  const t = useTranslations("library.display");
  return ctx?.view.mode === "covers" ? (
    <select
      aria-label={t("density")}
      className="min-h-10 rounded-lg border border-border bg-surface px-2 text-xs md:hidden"
      value={ctx.view.density}
      onChange={(e) => ctx.change({ ...ctx.view, density: +e.target.value })}
    >
      {[2, 3, 4].map((n) => (
        <option key={n} value={n}>
          {t("columns", { n })}
        </option>
      ))}
    </select>
  ) : null;
}
type Book = Pick<LibraryItem, "title" | "itemType" | "itemId">;
export function Spine({ book }: { book: Book }) {
  const Icon = { book: BookIcon, movie: FilmIcon, series: SeriesIcon }[book.itemType];
  return (
    <>
      <span>{book.title}</span>
      <Icon aria-hidden />
    </>
  );
}
export function GroupShelf({ books }: { books?: Book[] }) {
  const mode = useLibraryMode();
  return mode === "spines" && books?.length ? (
    <div className="book-rack">
      {books.map((book) => (
        <Link
          className="book-spine"
          key={book.itemType + book.itemId}
          title={book.title}
          href={itemHref(book.itemType, book.itemId)}
        >
          <Spine book={book} />
        </Link>
      ))}
    </div>
  ) : null;
}
export function SagaBrowser({
  entries,
}: {
  entries: { name: string; creator: string | null; id: string; card: ReactNode }[];
}) {
  const [query, search] = useState("");
  const t = useTranslations("library.display");
  const [order, sort] = useState("recent");
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  const rows = entries.filter((e) => norm(e.name + " " + (e.creator ?? "")).includes(norm(query.trim())));
  if (order === "name") rows.sort((a, b) => a.name.localeCompare(b.name, "es"));
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          type="search"
          className="h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm sm:w-auto sm:flex-1"
          placeholder={t("searchSaga")}
          aria-label={t("searchSaga")}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          className="h-11 rounded-lg border border-border bg-surface px-2 text-sm"
          aria-label={t("sort")}
          value={order}
          onChange={(e) => sort(e.target.value)}
        >
          <option value="recent">{t("default")}</option>
          <option value="name">{t("name")}</option>
        </select>
        <ViewSwitch />
      </div>
      <div className="flex items-center justify-between text-sm">
        <span>{t("followed", { n: rows.length })}</span>
        <Link className="text-accent" href="/sagas">
          {t("explore")}
        </Link>
      </div>
      <div className="library-groups">
        {rows.map((e) => (
          <div key={e.id} className="min-w-0">
            {e.card}
          </div>
        ))}
      </div>
      {!rows.length && <p>{t("noResults")}</p>}
    </>
  );
}
export function QuickSort({ hrefs, active }: { hrefs: Record<string, string>; active: string }) {
  const router = useRouter();
  const t = useTranslations("library");
  return (
    <select
      value={active}
      onChange={(e) => router.push(hrefs[e.target.value], { scroll: false })}
      className="h-11 max-w-28 rounded-lg border border-border bg-surface px-1 text-xs sm:max-w-44"
      aria-label={t("display.sort")}
    >
      {Object.keys(hrefs).map((k) => (
        <option key={k} value={k}>
          {t("sort." + k)}
        </option>
      ))}
    </select>
  );
}
