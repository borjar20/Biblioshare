"use client";

import { Landscape } from "./landscape";
import { useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ChevronDownIcon, ChevronUpIcon, LibraryIcon } from "@/components/ui/icons";
import type { TodayEntry } from "@/components/stats/today-picker";

export function LiveFocus({
  media,
  scene,
  focus,
  shelves,
  entries,
  selected,
  pick,
}: {
  media: string;
  scene?: TodayEntry["scene"];
  focus: ReactNode;
  shelves: ReactNode;
  entries: TodayEntry[];
  selected: string;
  pick: (entry: TodayEntry) => void;
}) {
  const [small, setSmall] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const t = useTranslations("homeLive");
  return (
    <>
      <div className="live-focus" data-media={media} data-small={small}>
        {scene && <Landscape key={selected} scene={scene} />}
        {focus}
        <button
          type="button"
          className="live-fold"
          aria-label={t(small ? "expand" : "collapse")}
          aria-expanded={!small}
          onClick={() => setSmall(!small)}
        >
          {small ? <ChevronDownIcon /> : <ChevronUpIcon />}
        </button>
        {entries.length > 1 && (
          <div className="live-dots">
            {entries.map((e) => (
              <button
                type="button"
                key={e.id}
                aria-label={e.focusLabel}
                aria-pressed={e.id === selected}
                onClick={(event) => {
                  event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                  pick(e);
                }}
              >
                <i />
              </button>
            ))}
          </div>
        )}
      </div>
      <button
        type="button"
        ref={toggle}
        className="live-toggle"
        onKeyDown={(event) => {
          if (event.key === "Escape") setExpanded(false);
        }}
        aria-expanded={expanded}
        aria-controls="live-shelves"
        onClick={() => setExpanded(!expanded)}
      >
        <LibraryIcon className="size-4" />
        {t("more")}
        <ChevronDownIcon className="size-4" />
      </button>
      <div
        id="live-shelves"
        className="live-shelves"
        hidden={!expanded}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.defaultPrevented) return;
          setExpanded(false);
          toggle.current?.focus();
        }}
      >
        {shelves}
      </div>
    </>
  );
}
