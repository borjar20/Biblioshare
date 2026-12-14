"use client";
import { ChevronRightIcon } from "@/components/ui/icons";
import { Fragment, useEffect, useState } from "react";
import { WorkImage } from "./work-image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { itemHref } from "@/lib/catalog/item-href";
import { formatDots } from "@/lib/rating/dots";
import { formatPosition } from "@/lib/library/position";
import type { LibraryItem } from "@/lib/library/types";
import { selectionTargets, addSelection, createCollection } from "@/lib/library/collection-actions";
import { NoteForm } from "@/components/notes/note-form";
import { LibraryDialog } from "./library-dialog";
import { ItemActions } from "./library-item-card";
import { Density, Spine, useLibraryMode } from "./library-views";

function Jacket({ item }: { item: LibraryItem }) {
  const value =
    item.itemType === "series" ? item.watchedEpisodes : "page" in item.position ? item.position.page : null;
  const total = item.itemType === "series" ? item.totalEpisodes : item.pageCount;
  return (
    <span className="work-cover">
      <WorkImage item={item} sizes="(max-width:767px) 32vw,200px" />
      {item.status === "in_progress" && !!total && !!value && (
        <span className="absolute inset-x-0 bottom-0 h-1 bg-black/50">
          <span
            className="block h-full bg-accent"
            style={{ width: Math.min(100, (value / total) * 100) + "%" }}
          />
        </span>
      )}
    </span>
  );
}
function Metadata({ item }: { item: LibraryItem }) {
  const t = useTranslations();
  const progress = formatPosition(item.itemType, item.position);
  return (
    <span className="work-meta">
      <span className="work-state" data-status={item.status}>
        <span data-testid="status-badge" className="work-label">
          {item.upToDate ? t("library.upToDate") : t("library.status." + item.status)}
        </span>
        {item.rating != null && <b>★ {formatDots(item.rating)}</b>}
      </span>
      <strong>{item.title}</strong>
      <small>{item.subtitle}</small>
      <small>
        {[
          item.rereadCount
            ? t("library.rereadCount." + item.itemType, { count: item.rereadCount })
            : t("search.types." + item.itemType),
          item.status === "in_progress" && progress,
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
    </span>
  );
}
function Batch({ ids, close, done }: { ids: string[]; close: () => void; done: () => void }) {
  const t = useTranslations("library.display");
  const [targets, set] = useState<{ id: string; name: string }[]>([]);
  const [name, rename] = useState("");
  const [busy, saving] = useState(false);
  const [failed, fail] = useState(false);
  useEffect(() => {
    selectionTargets()
      .then(set)
      .catch(() => fail(true));
  }, []);
  async function save(id?: string) {
    saving(true);
    fail(false);
    try {
      if (!id) {
        const result = await createCollection(name);
        if ("error" in result) {
          fail(true);
          return;
        }
        id = result.id;
        set((old) => [{ id: result.id, name }, ...old]);
        rename("");
      }
      if (await addSelection(ids, id)) done();
      else fail(true);
    } catch {
      fail(true);
    } finally {
      saving(false);
    }
  }
  return (
    <LibraryDialog title={t("batch", { n: ids.length })} close={close} busy={busy}>
      <fieldset disabled={busy} className="flex flex-col gap-2">
        <input
          maxLength={80}
          className="rounded-lg border border-border p-3"
          value={name}
          onChange={(e) => rename(e.target.value)}
          aria-label={t("new")}
          placeholder={t("new")}
        />
        <button
          className="rounded-lg bg-accent p-3 text-accent-foreground disabled:opacity-50"
          disabled={!name.trim()}
          onClick={() => save()}
        >
          {t("create")}
        </button>
        {targets.map((target) => (
          <button
            key={target.id}
            className="border-b border-border py-3 text-left"
            onClick={() => save(target.id)}
          >
            ＋ {target.name}
          </button>
        ))}
      </fieldset>
      {failed && <p role="alert">{t("failed")}</p>}
    </LibraryDialog>
  );
}
export function WorkBrowser({ items }: { items: LibraryItem[] }) {
  const mode = useLibraryMode();
  const t = useTranslations("library");
  const [selected, select] = useState<string[] | null>(null);
  const [active, open] = useState("");
  const [batch, show] = useState(false);
  const [success, notify] = useState(false);
  const current = items.find((w) => w.entryId === active);
  function activate(id: string) {
    if (!selected) return open(id);
    select(selected.includes(id) ? selected.filter((i) => i !== id) : [...selected, id]);
  }
  return (
    <>
      <div className="library-controls flex justify-between gap-2 text-sm">
        <Density />
        <button
          className="ml-auto min-h-10 text-accent"
          onClick={() => {
            notify(false);
            select(selected ? null : []);
          }}
        >
          {selected ? t("display.cancel") : t("display.select")}
        </button>
      </div>
      {success && <p role="status">{t("display.added")}</p>}
      {selected && (
        <div className="sticky top-[calc(var(--topbar-h)+5rem)] z-10 flex items-center justify-between gap-2 rounded-xl border border-border bg-surface p-2 text-sm shadow-card">
          <span>{t("display.selected", { n: selected.length })}</span>
          <button
            className="rounded-lg bg-accent p-2 text-accent-foreground disabled:opacity-50"
            disabled={!selected.length}
            onClick={() => show(true)}
          >
            {t("addToCollection")}
          </button>
        </div>
      )}
      <div className={mode === "spines" ? "book-rack work-rack" : "work-grid"}>
        {items.map((item) => {
          const chosen = selected?.includes(item.entryId);
          const button = (
            <button
              className={mode === "spines" ? "book-spine" : "work-open"}
              title={item.title}
              aria-label={item.title}
              aria-pressed={chosen}
              onClick={() => activate(item.entryId)}
            >
              {mode === "spines" ? (
                <Spine book={item} />
              ) : (
                <>
                  <Jacket item={item} />
                  <Metadata item={item} />
                </>
              )}
              {selected && <i aria-hidden>{chosen ? "✓" : ""}</i>}
            </button>
          );
          return mode === "spines" ? (
            <Fragment key={item.entryId}>{button}</Fragment>
          ) : (
            <article key={item.entryId}>
              {button}
              {!selected && (
                <div className="work-links">
                  <Link
                    href={itemHref(item.itemType, item.itemId)}
                    aria-label={t("display.full") + " · " + item.title}
                    title={t("display.full")}
                  >
                    <ChevronRightIcon className="size-4" />
                  </Link>
                  <ItemActions item={item} />
                </div>
              )}
            </article>
          );
        })}
      </div>
      {batch && selected && (
        <Batch
          ids={selected}
          close={() => show(false)}
          done={() => {
            show(false);
            select(null);
            notify(true);
          }}
        />
      )}
      {current && (
        <LibraryDialog title={t("display.quick")} close={() => open("")}>
          <div className="flex items-center gap-4">
            <div className="w-24 shrink-0">
              <Jacket item={current} />
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <Metadata item={current} />
              <ItemActions item={current} />
            </div>
          </div>
          {current.status === "in_progress" && current.activePassId && current.itemType !== "movie" && (
            <Link
              className="rounded-lg bg-accent p-3 text-center text-accent-foreground"
              onClick={() => open("")}
              href={"/sesion/" + current.activePassId}
            >
              {t("display.log")}
            </Link>
          )}
          <Link
            className="rounded-lg border border-border p-3 text-center"
            href={itemHref(current.itemType, current.itemId)}
            onClick={() => open("")}
          >
            {t("display.full")} →
          </Link>
          {current.notes && (
            <blockquote className="border-l-2 border-accent pl-3 font-serif italic">
              {current.notes}
            </blockquote>
          )}
          <NoteForm
            key={current.entryId}
            compact
            bare
            itemType={current.itemType}
            itemId={current.itemId}
            anchor={{ kind: "none" }}
          />
        </LibraryDialog>
      )}
    </>
  );
}
