"use client";
import { useLibrarySetting } from "./use-library-setting";
import { useEffect, useId, useState } from "react";
import { WorkImage } from "./work-image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { itemHref } from "@/lib/catalog/item-href";
import { DRAW_HREF } from "@/lib/rincon/draw-href";
import { PetSprite, type PetSpriteProps } from "@/components/pet/pet-sprite";
import { SparklesIcon, ChevronDownIcon, ChevronUpIcon, PencilIcon, XIcon } from "@/components/ui/icons";
import type { LibraryItem } from "@/lib/library/types";
import { defaults, MAX_FAVORITES, ordered, parseDecor, rowsOf, type Decor } from "@/lib/library/showcase";
import { searchHighlights, toggleFavorite } from "@/lib/library/favorite-actions";
import { LibraryDialog } from "./library-dialog";

type Work = Pick<LibraryItem, "entryId" | "title" | "coverUrl" | "itemType" | "itemId">;
type Companion = Pick<PetSpriteProps, "stage" | "petClass" | "label">;
type Props = { items: Work[]; pet: Companion | null; userId: string; hideDropped: boolean };
function Lamp() {
  const id = useId();
  return (
    <svg className="lamp" viewBox="0 0 174 200" aria-hidden="true">
      <defs>
        <linearGradient id={id + "brass"}>
          <stop stopColor="#422417" />
          <stop offset=".35" stopColor="#ffdc8c" />
          <stop offset=".54" stopColor="#98632c" />
          <stop offset="1" stopColor="#46291c" />
        </linearGradient>
        <linearGradient id={id + "glass"} x2="0" y2="1">
          <stop stopColor="#173727" />
          <stop offset=".28" stopColor="#66a276" />
          <stop offset=".56" stopColor="#216449" />
          <stop offset="1" stopColor="#0d3126" />
        </linearGradient>
      </defs>
      <g fill={"url(#" + id + "brass)"}>
        <ellipse cx="87" cy="188" rx="50" ry="7" />
        <path d="M39 187Q86 181 81 153V84H93V153Q88 181 135 187Z" />
        <rect x="78" y="106" width="18" height="9" rx="3" />
        <path
          d="M12 46V66Q12 89 87 90Q162 89 162 66V46"
          fill="none"
          stroke={"url(#" + id + "brass)"}
          strokeWidth="6"
        />
        <path d="M133 53V123" stroke="#fdc779" strokeDasharray="2 1" strokeWidth="2" />
        <circle cx="133" cy="125" r="4" />
        <path
          d="M18 61Q18 20 34 19H138Q156 22 156 61Z"
          fill={"url(#" + id + "glass)"}
          stroke="#d69e58"
          strokeWidth="2"
        />
        <ellipse cx="87" cy="61" rx="68" ry="6" fill="#fff3b7" />
        <path d="M41 25H130" stroke="#fff9cd" strokeOpacity=".55" strokeWidth="3" />
      </g>
    </svg>
  );
}
function Cover({ item }: { item: Work }) {
  return (
    <span className="jacket">
      <WorkImage item={item} sizes="112px" />
    </span>
  );
}
function Shelf({
  items,
  pet,
  style,
  preview = false,
  customize,
  collapse,
}: {
  items: Work[];
  pet: Companion | null;
  style: Decor;
  preview?: boolean;
  customize?: () => void;
  collapse?: () => void;
}) {
  const t = useTranslations("library.display");
  const { wood, back, glow, petOn, plant, fold } = style;
  const companion = petOn && pet;
  const folded = !preview && fold;
  const sprite = companion && <PetSprite {...companion} mood="happy" scale={1} />;
  return (
    <section
      className={`display showcase wood${wood} wall${back} glow${glow} ${preview ? "sample" : ""} ${folded ? "collapsed" : ""}`}
    >
      {!preview && (
        <div className="flex items-center justify-between">
          <button className="shelfTitle" onClick={collapse} aria-expanded={!fold}>
            <SparklesIcon />
            {t("highlights")}
            {folded && " · " + items.length}
            {folded ? <ChevronDownIcon /> : <ChevronUpIcon />}
          </button>
          <button className="custom" onClick={customize}>
            <PencilIcon />
            {t("custom")}
          </button>
        </div>
      )}
      {!folded &&
        (preview ? [true] : [true, false]).map((mobile) => (
          <div key={String(mobile)} className={mobile ? "mini" : "wide"}>
            {rowsOf(items, mobile).map((row, i) => (
              <div className="stage" key={i}>
                {!mobile && i === 0 && glow !== 0 && <Lamp />}
                <div className="highlights">
                  {row.map((item) =>
                    preview ? (
                      <span key={item.entryId} className="exhibit">
                        <Cover item={item} />
                      </span>
                    ) : (
                      <Link
                        key={item.entryId}
                        className="exhibit"
                        title={item.title}
                        aria-label={item.title}
                        href={itemHref(item.itemType, item.itemId)}
                      >
                        <Cover item={item} />
                      </Link>
                    ),
                  )}
                  {!row.length &&
                    (preview ? (
                      <span>{t("none")}</span>
                    ) : (
                      <button className="text-sm underline" onClick={customize}>
                        {t("choose")}
                      </button>
                    ))}
                </div>
                {i === 0 && companion ? (
                  <div className="ornament">
                    <div className="pile">
                      <i />
                      <i />
                      <i />
                    </div>
                    {preview ? (
                      <span className="pet">{sprite}</span>
                    ) : (
                      <Link
                        className="pet"
                        href={DRAW_HREF}
                        aria-label={t("draw", { name: companion.label })}
                      >
                        {sprite}
                      </Link>
                    )}
                  </div>
                ) : plant && i === (companion ? 1 : 0) ? (
                  <div className="fern" aria-hidden>
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                    <b />
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ))}
    </section>
  );
}
export function Showcase({ items, userId, pet, hideDropped }: Props) {
  const key = "biblioshare:showcase:" + userId;
  const [style, store, failed] = useLibrarySetting(key, parseDecor);
  const [editing, edit] = useState(false);
  const t = useTranslations("library.display");
  const sorted = ordered(items, style.order);
  return (
    <div className="showroom">
      <Shelf
        items={sorted}
        style={style}
        pet={pet}
        customize={() => edit(true)}
        collapse={() => store({ ...style, fold: !style.fold })}
      />
      {failed && <p role="alert">{t("storage")}</p>}
      {editing && (
        <Editor
          initial={sorted}
          pet={pet}
          hideDropped={hideDropped}
          style={style}
          close={() => edit(false)}
          save={(value) => {
            store(value);
            edit(false);
          }}
        />
      )}
    </div>
  );
}
function Editor({
  initial,
  pet,
  hideDropped,
  style,
  save,
  close,
}: {
  initial: Work[];
  pet: Companion | null;
  hideDropped: boolean;
  style: Decor;
  save: (v: Decor) => void;
  close: () => void;
}) {
  const t = useTranslations("library.display");
  const [original] = useState(initial);
  const [draft, set] = useState(style);
  const [pins, pin] = useState(initial);
  const [query, search] = useState("");
  const [works, results] = useState<Work[]>([]);
  const [busy, saving] = useState(false);
  const [error, warn] = useState("");
  const [loading, load] = useState(true);
  const full = pins.length >= MAX_FAVORITES;
  useEffect(() => {
    if (full) return;
    let current = true;
    const timer = setTimeout(() => {
      searchHighlights(query, hideDropped)
        .then((data) => {
          if (current) results(data);
        })
        .catch(() => {
          if (current) warn(t("failed"));
        })
        .finally(() => {
          if (current) load(false);
        });
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, hideDropped, t, full]);
  const has = (arr: Work[], item: Work) => arr.some((w) => w.entryId === item.entryId);
  const candidates = [
    ...original.filter((x) => !query && !works.some((w) => w.entryId === x.entryId)),
    ...works,
  ]
    .filter((x) => !has(pins, x))
    .slice(0, 6);
  async function submit() {
    saving(true);
    warn("");
    try {
      for (const item of original) if (!has(pins, item)) await toggleFavorite(item.entryId, false);
      for (const item of pins)
        if (!has(original, item)) {
          const r = await toggleFavorite(item.entryId, true);
          if (r.error) {
            warn(t("limit"));
            return;
          }
        }
      save({ ...draft, fold: false, order: pins.map((w) => w.entryId) });
    } catch {
      warn(t("failed"));
    } finally {
      saving(false);
    }
  }
  return (
    <LibraryDialog title={t("title")} close={close} busy={busy}>
      <div className="previewBox">
        <Shelf items={pins} pet={pet} preview style={draft} />
      </div>
      <fieldset disabled={busy} className="flex min-w-0 flex-col gap-3">
        {(["wood", "back", "glow"] as const).map((k) => (
          <div key={k} className={"choices " + k} role="group" aria-label={t(k + ".title")}>
            <small>{t(k + ".title")}</small>
            {[0, 1, 2].map((j) => (
              <button key={j} aria-pressed={draft[k] === j} onClick={() => set({ ...draft, [k]: j })}>
                <i />
                {t(k + "." + j)}
              </button>
            ))}
          </div>
        ))}
        <div className="extras">
          {(["petOn", "plant"] as const).map((k) => (
            <button
              key={k}
              disabled={k === "petOn" && !pet}
              aria-pressed={k === "petOn" && !pet ? false : draft[k]}
              onClick={() => set({ ...draft, [k]: !draft[k] })}
            >
              {k === "petOn" && pet ? pet.label : t(k)}
              <i />
            </button>
          ))}
        </div>
        <small>{t("preview")}</small>
        {pet && (
          <Link className="text-sm text-accent" href="/mascota">
            {pet.label} →
          </Link>
        )}
        <div className="flex items-center justify-between gap-2">
          <h3>
            {t("highlights")} · {pins.length}/{MAX_FAVORITES}
          </h3>
          <button className="text-xs text-accent" onClick={() => set(defaults)}>
            {t("restore")}
          </button>
        </div>
        <div>
          {pins.map((item, j) => (
            <div key={item.entryId} className="sortPin">
              <Cover item={item} />
              <span className="min-w-0 flex-1">{item.title}</span>
              {[-1, 1].map((d) => (
                <button
                  key={d}
                  aria-label={t(d < 0 ? "up" : "down", { title: item.title })}
                  disabled={!pins[j + d]}
                  onClick={() => {
                    const a = [...pins];
                    a.splice(j + d, 0, ...a.splice(j, 1));
                    pin(a);
                  }}
                >
                  {d < 0 ? <ChevronUpIcon /> : <ChevronDownIcon />}
                </button>
              ))}
              <button
                aria-label={t("remove", { title: item.title })}
                onClick={() => pin(pins.filter((w) => w !== item))}
              >
                <XIcon />
              </button>
            </div>
          ))}
        </div>
        {pins.length < MAX_FAVORITES && (
          <>
            <input
              type="search"
              className="rounded-lg border border-border p-3"
              aria-label={t("add")}
              placeholder={t("add")}
              value={query}
              onChange={(e) => {
                load(true);
                search(e.target.value);
              }}
            />
            {loading ? (
              <span>{t("searching")}</span>
            ) : candidates.length ? (
              candidates.map((x) => (
                <button className="sortPin" key={x.entryId} onClick={() => pin([...pins, x])}>
                  <Cover item={x} />
                  {x.title} ＋
                </button>
              ))
            ) : (
              <small>{t("noResults")}</small>
            )}
          </>
        )}
      </fieldset>
      <div className="saveShelf">
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} onClick={close}>
          {t("cancel")}
        </button>
        <button
          className="rounded-lg bg-accent px-3 py-3 text-accent-foreground"
          disabled={busy}
          onClick={submit}
        >
          {t("save")}
        </button>
      </div>
    </LibraryDialog>
  );
}
