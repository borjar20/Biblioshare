"use client";
import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { saveHomeAction } from "@/lib/home/actions";
import { HomeCover } from "@/components/home/home-cover";
import { UserAvatar } from "@/components/social/user-avatar";
import { XIcon, PlusIcon } from "@/components/ui/icons";
import type { FollowUser } from "@/lib/social/follows";
import type { ItemType } from "@/lib/catalog/types";
import s from "./community.module.css";

export function Plan({
  viewer,
  contacts,
  library,
  initialWork,
  initialPerson,
  label,
}: {
  viewer: string;
  contacts: FollowUser[];
  library: { key: string; type: ItemType; title: string; cover: string | null }[];
  initialWork?: string;
  initialPerson?: string;
  label?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const t = useTranslations("community");
  const [busy, start] = useTransition();
  const [message, setMessage] = useState("");
  const [work, choose] = useState(initialWork ?? library[0]?.key);
  const [who, select] = useState(initialPerson ?? contacts[0]?.userId);
  const selected = library.find((w) => w.key === work);
  const person = contacts.find((p) => p.userId === who);
  return (
    <>
      <button
        type="button"
        className={label ? s.cta : s.action}
        onClick={() => {
          setMessage("");
          ref.current?.showModal();
        }}
      >
        {!label && <PlusIcon width={16} />}
        {label ?? t("propose")}
      </button>
      <dialog
        ref={ref}
        className={s.dialog}
        aria-label={t("propose")}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <div className={s.line}>
          <h2>{t("invite")}</h2>
          <button aria-label={t("close")} disabled={busy} onClick={() => ref.current?.close()}>
            <XIcon width={22} />
          </button>
        </div>
        {message === "sent" ? (
          <p role="status">{t("sent")}</p>
        ) : !contacts.length || !library.length ? (
          <p>{t(!contacts.length ? "noContacts" : "noLibrary")}</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const date = new Date(String(form.get("when")));
              if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) {
                setMessage("past");
                return;
              }
              form.set("kind", "letter");
              form.set("viewer", viewer);
              form.set(
                "body",
                t("invitation", {
                  date: new Intl.DateTimeFormat("es-ES", { dateStyle: "full", timeStyle: "short" }).format(
                    date,
                  ),
                }) +
                  " " +
                  form.get("note"),
              );
              setMessage("");
              start(async () => {
                try {
                  setMessage((await saveHomeAction(form)) ? "sent" : "failed");
                } catch {
                  setMessage("failed");
                }
              });
            }}
          >
            <p>{t("private")}</p>
            <label>
              {t("recipient")}
              <span className={s.choose}>
                {person && (
                  <UserAvatar
                    size={38}
                    name={person.displayName || person.username}
                    avatarUrl={person.avatarUrl}
                  />
                )}
                <select name="id" value={who} onChange={(e) => select(e.target.value)} required>
                  {contacts.map((p) => (
                    <option key={p.userId} value={p.userId}>
                      {p.displayName || p.username} · @{p.username}
                    </option>
                  ))}
                </select>
              </span>
            </label>
            <label>
              {t("work")}
              <span className={s.choose}>
                {selected && (
                  <span className={s.cover}>
                    <HomeCover title={selected.title} url={selected.cover} sizes="60px" />
                  </span>
                )}
                <select name="work" value={work} onChange={(e) => choose(e.target.value)} required>
                  {library.map((w) => (
                    <option key={w.key} value={w.key}>
                      {w.title} · {t(w.type)}
                    </option>
                  ))}
                </select>
              </span>
            </label>
            <label>
              {t("date")}
              <input type="datetime-local" name="when" required />
            </label>
            <label>
              {t("note")}
              <textarea name="note" maxLength={380} />
            </label>
            {message && <p role="alert">{t(message === "past" ? "past" : "failed")}</p>}
            <button className={s.cta} disabled={busy}>
              {t("send")}
            </button>
          </form>
        )}
      </dialog>
    </>
  );
}
