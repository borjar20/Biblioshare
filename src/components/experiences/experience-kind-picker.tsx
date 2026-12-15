"use client";

import { useTranslations } from "next-intl";
import { MOMENT_KINDS, type MomentKind } from "@/lib/experiences/types";
import { ExperienceKindIcon } from "./experience-artwork";

/** Native radios keep arrow-key navigation and a real form value. */
export function ExperienceKindPicker({ value, onChange, legend, name = "kind" }: {
  value: MomentKind;
  onChange: (kind: MomentKind) => void;
  legend: string;
  name?: string;
}) {
  const t = useTranslations("experiences");
  return <fieldset>
    <legend className="mb-3 font-serif text-lg font-semibold">{legend}</legend>
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{MOMENT_KINDS.map(kind => <label key={kind} className="relative min-w-0 cursor-pointer last:col-span-3 sm:last:col-span-1">
      <input className="peer sr-only" type="radio" name={name} value={kind} checked={value === kind} onChange={() => onChange(kind)}/>
      <span className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border border-border bg-surface px-1 py-2 sm:min-h-20 text-center text-xs transition-colors hover:bg-surface-muted peer-checked:border-accent peer-checked:bg-accent/10 peer-checked:text-accent-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent sm:text-sm">
        <ExperienceKindIcon kind={kind} className="h-5 w-5"/>
        <span>{t(`kinds.${kind}`)}</span>
      </span>
    </label>)}</div>
  </fieldset>;
}
