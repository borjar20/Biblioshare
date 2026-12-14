"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { XIcon } from "@/components/ui/icons";
export function LibraryDialog({
  title,
  children,
  close,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const t = useTranslations("library.display");
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="book-dialog"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (!busy && e.target === ref.current) close();
      }}
    >
      <div className="flex flex-col gap-3 px-4 pb-4 sm:px-6">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-border bg-surface py-2">
          <h2 className="font-serif text-xl font-semibold">{title}</h2>
          <button
            className="grid size-11 shrink-0 place-items-center"
            disabled={busy}
            onClick={close}
            aria-label={t("close")}
          >
            <XIcon className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
