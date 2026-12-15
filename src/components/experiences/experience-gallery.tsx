"use client";
import Image from "next/image";
import {
  useSyncExternalStore,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { ExperienceDate } from "./experience-date";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ActionMenu } from "@/components/ui/action-menu";
import { SheetShell } from "@/components/saga/sheet-shell";

import {
  deletePhoto,
  setCoverPhoto,
  setPhotoSharing,
} from "@/lib/experiences/photo-actions";
import type {
  ExperienceDetail,
  ExperienceError,
  ExperiencePhoto,
  ExperienceResult,
} from "@/lib/experiences/types";
import { ExperiencePhotoUpload } from "./experience-photo-upload";
const subscribe = () => () => {};
export function ExperienceGallery({
  experience: e,
}: {
  experience: ExperienceDetail;
}) {
  const t = useTranslations("experiences"),
    router = useRouter(),
    [deleting, setDeleting] = useState<ExperiencePhoto | null>(null),
    [viewingId, setViewingId] = useState<string | null>(null),
    [pending, start] = useTransition(),
    [error, setError] = useState<ExperienceError | null>(null);
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const viewing = e.photos.find((photo) => photo.id === viewingId),
    viewingIndex = e.photos.findIndex((photo) => photo.id === viewingId);
  function run(
    work: () => Promise<ExperienceResult<unknown>>,
    done?: () => void,
  ) {
    setError(null);
    start(async () => {
      const result = await work();
      if (!result.ok) setError(result.error);
      else {
        done?.();
        router.refresh();
      }
    });
  }
  return (
    <section id="experience-photos" className="space-y-4 scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h2 className="font-serif text-xl font-semibold">{t("gallery")}</h2>
          {e.photos.length > 0 && (
            <span className="text-xs text-muted-foreground">
              {t("album.photoCount", { count: e.photos.length })}
            </span>
          )}
        </div>
        {e.canContribute && (
          <ExperiencePhotoUpload experienceId={e.id} moments={e.moments} />
        )}
      </div>
      {e.photos.length ? (
        <div
          className={`grid items-start gap-3 ${e.photos.length === 1 ? "max-w-xl grid-cols-1" : "grid-cols-2 sm:grid-cols-3"}`}
        >
          {e.photos.map((p, index) => (
            <figure
              key={p.id}
              className={`min-w-0 rounded-cover border border-border bg-surface p-2 shadow-card ${e.photos.length > 2 && index === 0 ? "col-span-2 row-span-2" : ""}`}
            >
              <button
                type="button"
                disabled={!hydrated}
                aria-label={t("openPhoto")}
                className="block min-h-11 w-full overflow-hidden rounded-detail"
                onClick={() => {
                  setError(null);
                  setViewingId(p.id);
                }}
              >
                <Image
                  src={`/api/experience-photos/${p.id}`}
                  alt={t("photoAlt", { name: e.title })}
                  width={1200}
                  height={900}
                  unoptimized
                  className="aspect-[4/3] w-full object-cover"
                />
              </button>
              <figcaption className="flex flex-wrap items-center justify-between gap-1 px-1 pb-1 pt-3 text-xs text-muted-foreground">
                <span className="min-w-0 break-words">
                  {p.momentId
                    ? e.moments.find((m) => m.id === p.momentId)?.title
                    : p.authorName
                      ? t("photoAuthor", { name: p.authorName })
                      : t("generalGallery")}
                </span>
                {e.coverPhotoId === p.id && (
                  <span className="font-medium text-foreground">
                    {t("cover")}
                  </span>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : (
        e.canContribute && (
          <div className="flex min-h-40 items-center gap-5 rounded-card border border-dashed border-border bg-surface/50 p-6">
            <svg
              aria-hidden
              viewBox="0 0 80 70"
              className="h-16 w-20 shrink-0 text-muted-foreground"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M12 8H62V51H12Z" transform="rotate(-8 37 29)" />
              <path d="M19 17H72V63H19Z" fill="var(--surface)" />
              <path d="M25 48L37 34L46 43L54 31L66 48" />
              <circle cx="32" cy="27" r="4" />
            </svg>
            <div>
              <p className="font-serif text-lg font-semibold">
                {t("album.photoEmptyTitle")}
              </p>
              <p className="mt-2 max-w-sm text-sm text-muted-foreground">
                {t("album.photoEmptyHint")}
              </p>
            </div>
          </div>
        )
      )}
      {error && !deleting && !viewing && (
        <p role="alert" className="text-sm text-status-dropped">
          {t(`errors.${error}`)}
        </p>
      )}
      {deleting && (
        <SheetShell
          title={t("deletePhoto")}
          onClose={() => {
            setDeleting(null);
            setError(null);
          }}
        >
          <div className="space-y-4">
            <Image
              src={`/api/experience-photos/${deleting.id}`}
              alt={t("photoAlt", { name: e.title })}
              width={800}
              height={600}
              unoptimized
              className="max-h-64 w-full rounded-cover object-contain"
            />
            <p>{t("deletePhotoConfirm")}</p>
            {error && (
              <p role="alert" className="text-sm text-status-dropped">
                {t(`errors.${error}`)}
              </p>
            )}
            <Button
              variant="danger"
              className="min-h-11 w-full"
              disabled={pending}
              onClick={() =>
                run(
                  () => deletePhoto(deleting.id),
                  () => {
                    setDeleting(null);
                    setViewingId(null);
                  },
                )
              }
            >
              {t("deletePhoto")}
            </Button>
          </div>
        </SheetShell>
      )}
      {viewing && !deleting && (
        <PhotoView
          e={e}
          photo={viewing}
          index={viewingIndex}
          select={(id) => {
            setError(null);
            setViewingId(id);
          }}
          close={() => {
            setViewingId(null);
            setError(null);
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-1 text-xs text-muted-foreground">
              {viewing.authorName && (
                <p>{t("photoAuthor", { name: viewing.authorName })}</p>
              )}
              {viewing.momentId && (
                <p>{e.moments.find((m) => m.id === viewing.momentId)?.title}</p>
              )}
              {e.coverPhotoId === viewing.id && (
                <p className="font-medium text-foreground">{t("cover")}</p>
              )}
            </div>
            {viewing.canManage && (
              <ActionMenu
                label={t("photoActions")}
                items={[
                  e.canEdit &&
                    viewing.isAuthor && {
                      key: "cover",
                      label:
                        e.coverPhotoId === viewing.id
                          ? t("clearCover")
                          : t("setCover"),
                      disabled: pending,
                      onSelect: () =>
                        run(() =>
                          setCoverPhoto(
                            e.id,
                            e.coverPhotoId === viewing.id ? null : viewing.id,
                          ),
                        ),
                    },
                  {
                    key: "delete",
                    label: t("deletePhoto"),
                    danger: true,
                    onSelect: () => {
                      setError(null);
                      setDeleting(viewing);
                    },
                  },
                ]}
              />
            )}
          </div>

          {viewing.isAuthor && (
            <div className="border-t border-border pt-3">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={viewing.shareWithProfile}
                  disabled={pending}
                  onChange={(event) =>
                    run(() => setPhotoSharing(viewing.id, event.target.checked))
                  }
                  className="h-5 w-5 accent-accent"
                />
                {t("sharePhoto")}
              </label>
              <p className="mt-1 text-xs text-muted-foreground">
                {t("sharePhotoHint")}
              </p>
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-status-dropped">
              {t(`errors.${error}`)}
            </p>
          )}
        </PhotoView>
      )}
    </section>
  );
}
function PhotoView({
  e,
  photo,
  index,
  close,
  select,
  children,
}: {
  e: ExperienceDetail;
  photo: ExperiencePhoto;
  index: number;
  close: () => void;
  select: (id: string) => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    start = useRef(0),
    [zoom, setZoom] = useState(false),
    [side, setSide] = useState(true);
  const t = useTranslations("experiences"),
    src = "/api/experience-photos/" + photo.id;
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);
  function move(n: number) {
    const p = e.photos[index + n];
    if (p) {
      setZoom(false);
      select(p.id);
    }
  }
  return (
    <dialog
      ref={ref}
      onClose={close}
      aria-label={t("openPhoto")}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-auto bg-[#191411] p-0 text-[#fff3e1] backdrop:bg-black"
      onKeyDown={(ev) => {
        if (ev.key === "ArrowLeft") move(-1);
        if (ev.key === "ArrowRight") move(1);
      }}
    >
      <div className="relative isolate mx-auto max-w-[2180px] px-4 py-4 lg:px-10">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
        >
          <Image
            src={src}
            fill
            unoptimized
            alt=""
            className="scale-110 object-cover opacity-25 blur-3xl"
          />
        </div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm">
          <button
            type="button"
            className="min-h-11"
            onClick={() => ref.current?.close()}
          >
            ← {t("editor.back")}
          </button>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => setZoom(!zoom)}>
              {t(zoom ? "editor.fit" : "editor.zoom")}
            </button>
            <button type="button" onClick={() => setSide(!side)}>
              {t(side ? "editor.hide" : "editor.show")}
            </button>
            <a
              download
              href={src}
              aria-label={t("editor.download")}
              className="p-2 text-xl"
            >
              ↓
            </a>
          </div>
        </div>
        <div
          className={
            "grid items-center gap-6 lg:gap-10 " +
            (side
              ? "lg:grid-cols-[minmax(0,3fr)_minmax(280px,1fr)]"
              : "grid-cols-1")
          }
        >
          <div className="min-w-0 space-y-3">
            <div
              className="max-h-[calc(100dvh-180px)] overflow-auto rounded-xl bg-black/20"
              onTouchStart={(ev) => (start.current = ev.touches[0].clientX)}
              onTouchEnd={(ev) => {
                const delta = start.current - ev.changedTouches[0].clientX;
                if (!zoom && Math.abs(delta) > 65) move(Math.sign(delta));
              }}
            >
              <button
                type="button"
                className={
                  zoom
                    ? "block w-[185%] cursor-zoom-out"
                    : "block w-full cursor-zoom-in"
                }
                onClick={() => setZoom(!zoom)}
              >
                <Image
                  src={src}
                  alt={t("photoAlt", { name: e.title })}
                  width={1600}
                  height={1200}
                  unoptimized
                  className={
                    "w-full object-contain " +
                    (zoom
                      ? ""
                      : side
                        ? "max-h-[55dvh] lg:max-h-[calc(100dvh-180px)]"
                        : "max-h-[calc(100dvh-180px)]")
                  }
                />
              </button>
            </div>
            {e.photos.length > 1 && (
              <div className="mx-auto flex max-w-fit items-center gap-2">
                <button
                  type="button"
                  aria-label={t("album.previousPhoto")}
                  disabled={!index}
                  className="size-11 shrink-0 disabled:opacity-40"
                  onClick={() => move(-1)}
                >
                  ←
                </button>
                <div className="flex min-w-0 gap-2 overflow-auto p-1">
                  {e.photos.map((p, i) => (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() => move(i - index)}
                      aria-pressed={p.id === photo.id}
                      className="w-16 shrink-0 rounded-md aria-pressed:ring-2 aria-pressed:ring-amber-300"
                    >
                      <Image
                        src={"/api/experience-photos/" + p.id}
                        width={64}
                        height={48}
                        unoptimized
                        alt={t("album.photoPosition", {
                          index: i + 1,
                          count: e.photos.length,
                        })}
                        className="h-12 w-16 rounded-md object-cover"
                      />
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  aria-label={t("album.nextPhoto")}
                  disabled={index === e.photos.length - 1}
                  className="size-11 shrink-0 disabled:opacity-40"
                  onClick={() => move(1)}
                >
                  →
                </button>
              </div>
            )}
          </div>
          <aside
            hidden={!side}
            className="min-w-0 space-y-5 rounded-xl bg-surface p-5 text-foreground [overflow-wrap:anywhere]"
          >
            <small>
              <ExperienceDate startsOn={e.startsOn} endsOn={e.endsOn} />
            </small>
            <h2 className="font-serif text-3xl font-semibold">{e.title}</h2>
            <p>
              {e.moments.find((m) => m.id === photo.momentId)?.placeLabel ??
                e.moments[0]?.placeLabel}
            </p>
            {children}
          </aside>
        </div>
      </div>
    </dialog>
  );
}
