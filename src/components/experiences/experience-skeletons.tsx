import type { ReactNode } from "react";
import { LoadingAnnounce } from "@/components/ui/loading-announce";
import {
  Skeleton,
  SkeletonAvatar,
  SkeletonLine,
} from "@/components/ui/skeleton";
import { MOMENT_KINDS } from "@/lib/experiences/types";
import { HOME_TWO_COL } from "@/lib/ui/layout";

function LoadingFrame({ children }: { children: ReactNode }) {
  return (
    <>
      <LoadingAnnounce />
      <div
        aria-hidden="true"
        className="motion-reduce:[&_.animate-pulse]:animate-none"
      >
        {children}
      </div>
    </>
  );
}

function Categories({ editor = false }: { editor?: boolean }) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
      {MOMENT_KINDS.map((kind) => (
        <div
          key={kind}
          className={
            editor
              ? "flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-xl border border-border bg-surface last:col-span-3 sm:min-h-20 sm:last:col-span-1"
              : "overflow-hidden rounded-cover border border-border bg-surface"
          }
        >
          <Skeleton className={editor ? "size-5" : "h-20 w-full"} />
          <div
            className={
              editor
                ? "flex h-4 w-full items-center justify-center"
                : "flex h-11 items-center justify-center"
            }
          >
            <SkeletonLine className="w-3/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

function TicketPlaceholder() {
  return (
    <div className="flex min-h-32 overflow-hidden rounded-xl border border-border bg-surface">
      <Skeleton className="w-1/4 rounded-none" />
      <div className="flex flex-1 flex-col justify-center gap-3 border-x border-dashed border-border px-4">
        <SkeletonLine className="w-2/5" />
        <Skeleton className="h-6 w-4/5" />
        <SkeletonLine className="w-3/5" />
      </div>
      <div className="w-8" />
    </div>
  );
}

function Controls() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex gap-2">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-11 w-20 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-11 w-48 rounded-xl" />
    </div>
  );
}

export function AlbumSkeleton() {
  return (
    <LoadingFrame>
      <div className="space-y-7">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="size-11 rounded-full sm:w-44" />
          </div>
          <SkeletonLine className="w-5/6 max-w-xl" />
          <SkeletonLine className="w-2/5 sm:hidden" />
        </div>
        <div className="space-y-3">
          <Skeleton className="h-6 w-52" />
          <SkeletonLine className="w-4/5 max-w-sm" />
          <Categories />
        </div>
        <div className="border-y border-border py-3">
          <Controls />
        </div>
        <div className="space-y-5">
          <Controls />
          <Skeleton className="h-60 w-full rounded-2xl" />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="space-y-3">
                <Skeleton className="aspect-[16/10] rounded-cover" />
                <SkeletonLine className="w-1/2" />
                <Skeleton className="h-6 w-4/5" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </LoadingFrame>
  );
}

export function EditorSkeleton({ editing = false }: { editing?: boolean }) {
  return (
    <LoadingFrame>
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <SkeletonAvatar />
          <Skeleton className="h-8 w-56" />
        </div>
        {!editing && <SkeletonLine className="w-5/6 max-w-lg" />}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] lg:gap-x-14">
          <Skeleton className="h-[52px] rounded-xl lg:hidden" />
          <div className="min-w-0 space-y-5">
            <Skeleton className="h-[52px] rounded-xl" />
            {!editing && (
              <div className="space-y-3">
                <Skeleton className="h-7 w-48" />
                <Categories editor />
              </div>
            )}
            <div className="space-y-2">
              <SkeletonLine className="w-20" />
              <Skeleton className="h-12 rounded-xl" />
            </div>
            <div className="flex h-14 items-center justify-between border-y border-border">
              <SkeletonLine className="w-40" />
              <Skeleton className="size-5" />
            </div>
            {!editing && <SkeletonLine className="w-3/4" />}
            <div className="space-y-3 border-t border-border pt-5">
              <Skeleton className="h-7 w-36" />
              <SkeletonLine className="w-4/5" />
              <Skeleton className="h-11 w-32 rounded-xl" />
            </div>
            <div className="grid gap-3 border-t border-border pt-5 sm:grid-cols-2">
              <Skeleton className="h-12 rounded-xl" />
              <Skeleton className="h-12 rounded-xl" />
            </div>
          </div>
          <div className="hidden space-y-4 pr-3 lg:block">
            <div className="flex items-center justify-between">
              <Skeleton className="h-7 w-36" />
              <SkeletonLine className="w-20" />
            </div>
            <Skeleton className="h-60 rounded-2xl" />
            <TicketPlaceholder />
            <div className="flex items-center gap-5 py-3">
              <SkeletonAvatar className="size-24" />
              <Skeleton className="h-6 w-48" />
            </div>
          </div>
          <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] col-span-full flex items-center justify-between border-t border-border bg-background py-3 sm:bottom-0 lg:justify-end lg:gap-6">
            <SkeletonLine className="w-16" />
            <Skeleton className="h-12 w-44 rounded-full" />
          </div>
        </div>
      </div>
    </LoadingFrame>
  );
}

export function DetailSkeleton() {
  return (
    <LoadingFrame>
      <div className="space-y-7">
        <div className="flex h-11 items-center justify-between">
          <SkeletonLine className="w-32" />
          <SkeletonAvatar />
        </div>
        <div className="grid overflow-hidden rounded-card border border-border bg-surface md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <Skeleton className="min-h-48 rounded-none md:min-h-96" />
          <div className="flex flex-col justify-center gap-4 p-5 sm:p-7">
            <Skeleton className="h-7 w-40 rounded-full" />
            <Skeleton className="h-9 w-5/6 lg:h-12" />
            <SkeletonLine className="w-3/5" />
            <SkeletonLine className="w-1/3" />
            <div className="flex items-center gap-3 border-t border-border pt-4">
              <SkeletonAvatar />
              <SkeletonLine className="w-1/3" />
            </div>
          </div>
        </div>
        <div className={HOME_TWO_COL}>
          <div className="space-y-4">
            <Skeleton className="h-7 w-48" />
            {[1, 2].map((n) => (
              <div
                key={n}
                className="space-y-3 rounded-card border border-border bg-surface p-5"
              >
                <SkeletonLine className="w-24" />
                <Skeleton className="h-7 w-2/3" />
                <SkeletonLine className="w-2/5" />
              </div>
            ))}
          </div>
          <div className="mt-7 space-y-4 lg:mt-0">
            <TicketPlaceholder />
            <SkeletonAvatar className="size-24" />
          </div>
        </div>
      </div>
    </LoadingFrame>
  );
}
