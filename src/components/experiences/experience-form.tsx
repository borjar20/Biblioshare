"use client";
import { PlaceCombobox } from "./place-combobox";
import Link from "next/link";
import { useId, useState, useTransition, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import {
  createExperience,
  updateExperience,
  saveExperienceJournal,
} from "@/lib/experiences/actions";
import type {
  ExperienceDetail,
  ExperienceError,
  CreateExperienceInput,
  UpdateExperienceInput,
  MomentKind,
  ExperienceState,
} from "@/lib/experiences/types";
import { ExperienceKindPicker } from "./experience-kind-picker";

import { Extras, type Upload, type Invite } from "./journal-extras";
import { JournalProof } from "./journal-proof";
import {
  emptyJournal,
  parseJournal,
  type Journal,
} from "@/lib/experiences/journal";
import type { ExperienceCompanion } from "@/lib/experiences/types";

import {
  uploadExperiencePhoto,
  setCoverPhoto,
} from "@/lib/experiences/photo-actions";
import { inviteParticipant } from "@/lib/experiences/participant-actions";
type ExperienceFormProps = {
  experience?: ExperienceDetail;
  initialKind?: MomentKind;
  viewerId?: string;
  companions?: ExperienceCompanion[];
};
export function ExperienceForm(props: ExperienceFormProps) {
  const { bfcacheId } = useRouter();
  // A fresh category link starts a new capture; browser back/forward keeps its draft.
  const draftKey = props.experience
    ? `edit:${props.experience.id}:${props.experience.revision}`
    : `new:${bfcacheId}:${props.initialKind ?? "other"}`;
  return (
    <ExperienceFormDraft key={props.viewerId + ":" + draftKey} {...props} />
  );
}

function ExperienceFormDraft({
  viewerId,
  companions = [],
  experience,
  initialKind = "other",
}: ExperienceFormProps) {
  const t = useTranslations("experiences"),
    router = useRouter(),
    prefix = useId();
  const [title, setTitle] = useState(experience?.title ?? "");
  const [kind, setKind] = useState<MomentKind>(
    experience?.moments[0]?.kind ?? initialKind,
  );
  const [state, setState] = useState<ExperienceState>(
    experience?.state ?? "planned",
  );
  const [error, setError] = useState<ExperienceError | null>(null),
    [pending, startTransition] = useTransition();
  const field = (name: string) => `${prefix}-${name}`;

  const [j, setJournal] = useState(experience?.journal ?? emptyJournal),
    [preview, show] = useState(false),
    [busy, setBusy] = useState(false);
  const [files, changeFiles] = useState<Upload[]>([]),
    [invites, invite] = useState<Invite[]>([]);
  const [date, changeDate] = useState(experience?.startsOn ?? ""),
    [end, setEnd] = useState(experience?.endsOn ?? ""),
    [place, setPlace] = useState(experience?.moments[0]?.placeLabel ?? "");
  const [loaded, ready] = useState(!viewerId),
    [stored, mark] = useState(false);
  const key =
    viewerId && !experience
      ? "experience:v1:" + viewerId + ":" + initialKind
      : null;
  const queue = useRef<Array<() => Promise<ExperienceError | null>>>([]),
    [saved, remember] = useState("");
  const uploads = useRef<Upload[]>([]);
  useEffect(() => {
    uploads.current = files;
  }, [files]);
  useEffect(
    () => () => {
      uploads.current.forEach((f) => URL.revokeObjectURL(f.url));
    },
    [],
  );
  useEffect(() => {
    if (!viewerId) return;
    const frame = requestAnimationFrame(() => {
      try {
        const raw = key && sessionStorage.getItem(key);
        if (raw) {
          const d = JSON.parse(raw);
          setTitle(d.title);
          setKind(d.kind);
          setState(d.state);
          changeDate(d.date);
          setEnd(d.end);
          setPlace(d.place);
          setJournal(parseJournal(d.j));
        }
      } catch {}
      ready(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [key, viewerId]);
  useEffect(() => {
    if (!key || !loaded || saved) return;
    let persisted = false;
    try {
      if (
        title ||
        date ||
        end ||
        place ||
        JSON.stringify(j) !== JSON.stringify(emptyJournal()) ||
        kind !== initialKind ||
        state !== "planned"
      ) {
        sessionStorage.setItem(
          key,
          JSON.stringify({ title, kind, state, date, end, place, j }),
        );
        persisted = true;
      } else {
        sessionStorage.removeItem(key);
      }
    } catch {
      /* Almacenamiento restringido. */
    }
    const timer = setTimeout(() => mark(persisted), 100);
    return () => clearTimeout(timer);
  }, [
    loaded,
    key,
    saved,
    title,
    kind,
    state,
    date,
    end,
    place,
    j,
    initialKind,
  ]);
  function change(v: Partial<Journal>) {
    setJournal((prev) => ({ ...prev, ...v }));
  }
  async function finish(id: string) {
    while (queue.current.length) {
      const failure = await queue.current[0]().catch(() => "unknown" as const);
      if (failure) {
        setError(failure);
        return;
      }
      queue.current.shift();
    }
    router.push("/experiencia/" + id);
  }
  const t4 = useTranslations("experiences.editor");
  const proof = {
    title,
    kind,
    state,
    date,
    place,
    j,
    cover:
      files[0]?.url ??
      (experience?.coverPhotoId
        ? "/api/experience-photos/" + experience.coverPhotoId
        : undefined),
  };
  return (
    <form
      method="post"
      className="relative grid min-w-0 scroll-mt-16 gap-6 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] lg:gap-x-14"
      onInvalid={() => show(false)}
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        const data = new FormData(event.currentTarget),
          value = (k: string) => String(data.get(k) ?? "");
        startTransition(async () => {
          if (saved) {
            await finish(saved);
            return;
          }
          const fields = {
            title,
            state,
            startsOn: date || null,
            endsOn: end || null,
          };
          const edit = {
            ...fields,
            shape: value("shape"),
            audience: value("audience"),
          } as UpdateExperienceInput;
          const create = {
            ...fields,
            kind,
            placeLabel: value("placeLabel") || null,
            ...(value("placeToken") ? { placeToken: value("placeToken") } : {}),
          } as CreateExperienceInput;
          const rich =
            !!experience?.journal ||
            JSON.stringify(j) !== JSON.stringify(emptyJournal());
          const result = rich
            ? await saveExperienceJournal(
                experience ? edit : create,
                j,
                experience
                  ? { id: experience.id, revision: experience.revision }
                  : undefined,
              )
            : experience
              ? await updateExperience(experience.id, experience.revision, edit)
              : await createExperience(create);
          if (!result.ok) {
            setError(result.error);
            return;
          }
          const id =
            experience?.id ?? ("id" in result.data ? result.data.id : "");
          const ids =
            "moments" in result.data && Array.isArray(result.data.moments)
              ? result.data.moments
              : [];
          remember(id);
          try {
            if (key) sessionStorage.removeItem(key);
          } catch {}
          files.forEach(({ file, row }, index) => {
            let uploaded: string | undefined;
            queue.current.push(async () => {
              if (!uploaded) {
                const payload = new FormData();
                payload.set("photo", file);
                const res = await uploadExperiencePhoto(
                  id,
                  row == null ? null : (ids[row] ?? null),
                  payload,
                );
                if (!res.ok) return res.error;
                uploaded = res.data.id;
              }
              if (!index) {
                const res = await setCoverPhoto(id, uploaded);
                if (!res.ok) return res.error;
              }
              return null;
            });
          });
          for (const person of invites)
            queue.current.push(async () => {
              const res = await inviteParticipant(id, person.id);
              return res.ok ? null : res.error;
            });
          await finish(id);
        });
      }}
    >
      <div className="sticky top-14 z-10 flex rounded-xl bg-surface-muted p-1 lg:hidden">
        {[false, true].map((b) => (
          <button
            type="button"
            className="min-h-11 flex-1 rounded-lg aria-pressed:bg-surface aria-pressed:shadow-sm"
            key={String(b)}
            aria-pressed={b === preview}
            onClick={(ev) => {
              show(b);
              ev.currentTarget.form?.scrollIntoView({ block: "start" });
            }}
          >
            {t4(b ? "preview" : "edit")}
          </button>
        ))}
      </div>
      <fieldset
        disabled={!loaded || pending || !!saved || busy}
        className={"min-w-0 space-y-5 lg:block " + (preview ? "hidden" : "")}
      >
        <fieldset>
          <legend className="sr-only">{t("state")}</legend>
          <div className="flex gap-1 rounded-xl bg-surface-muted p-1">
            {(
              [
                "planned",
                "lived",
                ...(experience ? ["cancelled"] : []),
              ] as ExperienceState[]
            ).map((option) => (
              <label key={option} className="relative flex-1 cursor-pointer">
                <input
                  type="radio"
                  name="state"
                  value={option}
                  checked={state === option}
                  onChange={() => setState(option)}
                  className="peer sr-only"
                />
                <span className="flex min-h-11 items-center justify-center rounded-lg px-1 text-sm peer-checked:border-foreground peer-checked:bg-foreground peer-checked:text-surface peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
                  {t(`states.${option}`)}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {!experience && (
          <ExperienceKindPicker
            value={kind}
            onChange={setKind}
            legend={t("album.chooseKind")}
          />
        )}
        <Field label={t("name")} htmlFor={field("title")} required>
          <Input
            id={field("title")}
            name="title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t("album.namePlaceholder")}
            maxLength={160}
            required
            className="min-h-12 w-full font-serif text-lg"
          />
        </Field>
        <details className="group border-y border-border">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium">
            {t(experience ? "album.configuration" : "album.dateAndPlace")}
            <span aria-hidden className="text-lg group-open:rotate-45">
              +
            </span>
          </summary>
          <div className="space-y-4 pb-5 pt-2">
            {experience ? (
              <>
                <Field label={t("shape")} htmlFor={field("shape")}>
                  <Select
                    id={field("shape")}
                    name="shape"
                    defaultValue={experience.shape}
                    className="min-h-11 w-full"
                  >
                    <option
                      value="single"
                      disabled={experience.moments.length > 1}
                    >
                      {t("single")}
                    </option>
                    <option value="trip">{t("trip")}</option>
                  </Select>
                </Field>
                <Field
                  label={t("audience")}
                  htmlFor={field("audience")}
                  hint={t("audienceHint")}
                >
                  <Select
                    id={field("audience")}
                    name="audience"
                    defaultValue={experience.audience}
                    className="min-h-11 w-full"
                  >
                    {(["private", "participants", "profile"] as const).map(
                      (audience) => (
                        <option key={audience} value={audience}>
                          {t(audience)}
                        </option>
                      ),
                    )}
                  </Select>
                </Field>
              </>
            ) : (
              <Field label={t("place")} htmlFor={field("place")}>
                <PlaceCombobox
                  key={String(loaded)}
                  defaultLabel={place}
                  onLabel={setPlace}
                  id={field("place")}
                />
              </Field>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("startsOn")} htmlFor={field("startsOn")}>
                <Input
                  type="date"
                  id={field("startsOn")}
                  name="startsOn"
                  value={date}
                  onChange={(e) => changeDate(e.target.value)}
                  className="min-h-11 w-full"
                />
              </Field>
              <Field label={t("endsOn")} htmlFor={field("endsOn")}>
                <Input
                  type="date"
                  id={field("endsOn")}
                  name="endsOn"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                  className="min-h-11 w-full"
                />
              </Field>
            </div>
          </div>
        </details>
        {!experience && (
          <p className="max-w-prose text-xs leading-relaxed text-muted-foreground">
            {t("album.capturePrivate")}
          </p>
        )}

        <Extras
          {...{
            kind,
            state,
            j,
            files,
            changeFiles,
            busy,
            setBusy,
            invites,
            invite,
            companions,
            changeDate,
          }}
          editing={!!experience}
          set={change}
        />
      </fieldset>
      <aside
        className={
          "min-w-0 self-start lg:sticky lg:top-20 lg:block lg:max-h-[calc(100dvh-11rem)] lg:overflow-auto lg:pr-3 " +
          (preview ? "" : "hidden")
        }
      >
        <JournalProof p={proof} />
      </aside>
      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[31] col-span-full space-y-2 border-t border-border bg-background/95 py-3 backdrop-blur-md sm:bottom-0">
        {error && (
          <div role="alert" className="text-sm text-status-dropped">
            {saved && (
              <>
                <span>{t4("failure")} </span>
                <Link className="underline" href={"/experiencia/" + saved}>
                  {t4("open")}
                </Link>{" "}
              </>
            )}
            {t("errors." + error)}{" "}
            {error === "conflict" && (
              <button type="button" onClick={() => router.refresh()}>
                {t("refresh")}
              </button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-muted-foreground">
            {stored && !saved && (
              <>
                {t4("draft")}{" "}
                <button
                  type="button"
                  className="underline"
                  disabled={!loaded || pending || busy}
                  onClick={() => {
                    if (key) sessionStorage.removeItem(key);
                    location.reload();
                  }}
                >
                  {t4("reset")}
                </button>
              </>
            )}
          </div>
          <div className="flex flex-1 items-center justify-between gap-2 lg:justify-end">
            <Link
              onClick={() => {
                try {
                  if (key) sessionStorage.removeItem(key);
                } catch {}
              }}
              href={
                experience ? `/experiencia/${experience.id}` : "/experiencias"
              }
              className={buttonVariants("ghost", "min-h-11")}
            >
              {t("cancel")}
            </Link>
            <Button
              disabled={!loaded || pending || busy}
              className="min-h-12"
              type="submit"
            >
              {pending
                ? t("saving")
                : saved
                  ? t4("retry")
                  : experience
                    ? t("saveChanges")
                    : t("save")}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
