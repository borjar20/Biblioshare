"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRightIcon, ChevronLeftIcon, DiceIcon } from "@/components/ui/icons";
import { workKey, type Work } from "@/lib/home/community";
import { HomeCover } from "./home-cover";

const pageSize = 4;
const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function WorkDeck({
  works,
  initial,
  value,
  onPick,
}: {
  works: Work[];
  initial?: Work | null;
  value: string;
  onPick: (key: string) => void;
}) {
  const t = useTranslations("homeLive");
  const [query, setQuery] = useState("");
  const [dealId, setDealId] = useState(0);
  const [offset, setOffset] = useState(0);
  const [order, setOrder] = useState<string[]>([]);
  const list = initial && !works.some((w) => workKey(w) === workKey(initial)) ? [initial, ...works] : works;
  const picked = list.find((w) => workKey(w) === value);
  const filtered = list.filter((w) => normalize(w.title).includes(normalize(query.trim())));
  const rank = new Map(order.map((key, i) => [key, i]));
  if (order.length)
    filtered.sort((a, b) => (rank.get(workKey(a)) ?? Infinity) - (rank.get(workKey(b)) ?? Infinity));
  const page = Math.min(offset, Math.max(0, Math.ceil(filtered.length / pageSize) - 1));
  function deal() {
    const keys = filtered.map(workKey);
    for (let i = keys.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [keys[i], keys[j]] = [keys[j], keys[i]];
    }
    setDealId((n) => n + 1);
    setOrder(keys);
    setOffset(0);
  }
  return (
    <div className="work-deck">
      <input type="hidden" name="work" value={picked ? workKey(picked) : ""} />
      {picked ? (
        <div className="deck-choice">
          <span className="desk-art">
            <HomeCover url={picked.coverUrl} title={picked.title} sizes="90px" />
          </span>
          <div>
            <small>{t("picked")}</small>
            <strong>{picked.title}</strong>
            <button type="button" onClick={() => onPick("")}>
              {t("swap")}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="deck-search">
            <input
              type="search"
              aria-label={t("choose")}
              placeholder={t("findWork")}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setOffset(0);
                setOrder([]);
              }}
            />
            <button type="button" disabled={filtered.length < 2} onClick={deal}>
              <DiceIcon />
              {t("shuffle")}
            </button>
          </div>
          <div key={dealId + "-" + page} className="deck-cards" role="group" aria-label={t("choose")}>
            {filtered.slice(page * pageSize, (page + 1) * pageSize).map((w) => (
              <button
                type="button"
                key={workKey(w)}
                onClick={() => onPick(workKey(w))}
                title={w.title}
                aria-label={w.title}
              >
                <span className="desk-art">
                  <HomeCover url={w.coverUrl} title={w.title} sizes="104px" />
                </span>
                <span>{w.title}</span>
              </button>
            ))}
            {!filtered.length && <p>{t("noResults")}</p>}
          </div>
          {filtered.length > pageSize && (
            <div className="desk-pager">
              <button
                type="button"
                aria-label={t("previous")}
                disabled={!page}
                onClick={() => setOffset(page - 1)}
              >
                <ChevronLeftIcon />
              </button>
              <span aria-live="polite">
                {page + 1} / {Math.ceil(filtered.length / pageSize)}
              </span>
              <button
                type="button"
                aria-label={t("next")}
                disabled={(page + 1) * pageSize >= filtered.length}
                onClick={() => setOffset(page + 1)}
              >
                <ChevronRightIcon />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
