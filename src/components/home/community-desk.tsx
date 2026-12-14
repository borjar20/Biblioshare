"use client";

import materials from "@/components/stage/materials.module.css";
import { WorkDeck } from "./work-deck";
import { HomeCover } from "./home-cover";
import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { createPortal } from "react-dom";
import { useSyncExternalStore, useRef, useState, useTransition } from "react";
import { itemHref } from "@/lib/catalog/item-href";
import { saveHomeAction } from "@/lib/home/actions";
import { workKey, type Work } from "@/lib/home/community";
import type { HomeData } from "@/lib/home/queries";
import { quickAddToLibrary } from "@/lib/library/quick-add-actions";
import { PetSprite } from "@/components/pet/pet-sprite";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  BookIcon,
  LibraryIcon,
  EllipsisIcon,
  FilmIcon,
  InboxIcon,
  PollIcon,
  XIcon,
  DiceIcon,
  UsersIcon,
  CommentIcon,
} from "@/components/ui/icons";

// La página del servidor reserva ambos destinos fuera del árbol de la portada.
const subscribe = () => () => {};
function useRail(id: string) {
  return useSyncExternalStore(
    subscribe,
    () => document.getElementById(id),
    () => null,
  );
}
type Panel = "mail" | "write" | "letter" | "question" | "duel" | "news" | "saga" | "plans";
function Artwork({ work }: { work: Work }) {
  return (
    <span className="desk-art" aria-hidden="true">
      <HomeCover url={work.coverUrl} title={work.title} sizes="76px" />
    </span>
  );
}

function Recipients({ contacts }: { contacts: HomeData["contacts"] }) {
  const t = useTranslations("homeLive");
  const [query, setQuery] = useState("");
  const people = contacts.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <fieldset className="desk-recipients">
      <legend>{t("who")}</legend>
      {contacts.length > 5 && (
        <input
          type="search"
          placeholder={t("findContact")}
          aria-label={t("findContact")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <div>
        {people.map((c) => (
          <label key={c.id}>
            <input type="radio" name="id" value={c.id} required className="sr-only" />
            {c.avatar ? <Image src={c.avatar} width={30} height={30} alt="" /> : <i>{c.name.slice(0, 1)}</i>}
            <span>{c.name}</span>
          </label>
        ))}
        {!people.length && <small>{t("noPeople")}</small>}
      </div>
    </fieldset>
  );
}

function Screening({ day }: { day: string }) {
  const t = useTranslations("homeLive");
  const [when, setWhen] = useState("");
  const date = new Date(day + "T12:00Z");
  const saturday = (6 - date.getUTCDay() + 7) % 7 || 7;
  const slot = (days: number) =>
    new Date(date.getTime() + days * 86400000).toISOString().slice(0, 10) + "T21:00";
  return (
    <div className="desk-field">
      <label>
        {t("when")}
        <input
          type="datetime-local"
          required
          name="when"
          min={day + "T00:00"}
          value={when}
          onChange={(e) => setWhen(e.target.value)}
        />
      </label>
      <div className="showtimes">
        <button type="button" aria-pressed={when === slot(1)} onClick={() => setWhen(slot(1))}>
          {t("tomorrow")} · 21:00
        </button>
        {saturday !== 1 && (
          <button
            type="button"
            aria-pressed={when === slot(saturday)}
            onClick={() => setWhen(slot(saturday))}
          >
            {t("saturday")} · 21:00
          </button>
        )}
      </div>
    </div>
  );
}

function Cover({ work }: { work: Work }) {
  return (
    <Link href={itemHref(work.itemType, work.itemId)} className="desk-work">
      <Artwork work={work} />
      <b>{work.title}</b>
    </Link>
  );
}

export function CommunityDesk({ viewer, data }: { viewer: string; data: HomeData }) {
  const personal = useRail("home-side-personal");
  const stats = useRail("home-side-stats");
  const t = useTranslations("homeLive");
  const dialog = useRef<HTMLDialogElement>(null);
  const [more, setMore] = useState(false);
  const [panel, setPanel] = useState<Panel>("mail");
  const [chosen, setChosen] = useState("");
  const [chapter, setChapter] = useState(0);
  const [active, setActive] = useState("");
  const [message, setMessage] = useState("");
  const [pending, transition] = useTransition();
  const [added, setAdded] = useState<string[]>([]);
  const incoming = data.mail.filter((m) => !m.sent);
  const unread = incoming.filter((m) => !m.opened);
  const first = unread[0];
  const letter = data.mail.find((m) => m.id === active);
  const mine = data.answers.find((a) => a.own);
  const library = new Set([...data.library.map(workKey), ...added]);
  const question = t((["q0", "q1", "q2", "q3", "q4", "q5", "q6"] as const)[data.index % 7]);
  const total = data.duel.reduce((n, r) => n + r.count, 0);
  function open(p: Panel) {
    setChosen(
      p === "plans" && feature ? workKey(feature) : p === "question" && mine?.work ? workKey(mine.work) : "",
    );
    setChapter(0);
    setPanel(p);
    setMessage("");
    if (!dialog.current?.open) dialog.current?.showModal();
    dialog.current?.querySelector(".desk-inside")?.scrollTo?.(0, 0);
  }
  function submit(kind: string, values: FormData = new FormData(), id?: string) {
    values.set("kind", kind);
    values.set("viewer", viewer);
    values.set("day", data.day);
    if (id) values.set("id", id);
    transition(async () => {
      try {
        if (!(await saveHomeAction(values))) {
          setMessage(t(kind === "letter" ? "duplicate" : "error"));
          return;
        }
        if (kind === "letter" || kind === "delete") open("mail");
        if (kind !== "open") setMessage(t("ok"));
        if (kind === "answer") dialog.current?.querySelector(".desk-inside")?.scrollTo?.(0, 0);
      } catch {
        setMessage(t("error"));
      }
    });
  }
  function read(m: HomeData["mail"][number]) {
    setActive(m.id);
    open("letter");
    if (!m.sent && !m.opened) submit("open", undefined, m.id);
  }
  function add(w: Work, label: string) {
    const key = workKey(w);
    return library.has(key) ? (
      <small>{t("saved")}</small>
    ) : (
      <button
        className={`desk-primary ${materials.leather}`}
        disabled={pending}
        onClick={() =>
          transition(async () => {
            try {
              const result = await quickAddToLibrary(w.itemType, w.itemId);
              if (result.kind === "askResume") setMessage(t("resume"));
              else {
                setAdded((a) => [...a, key]);
                setMessage(t("saved"));
              }
            } catch {
              setMessage(t("error"));
            }
          })
        }
      >
        {label}
      </button>
    );
  }
  const stories = data.people;
  const films = data.library.filter((w) => w.itemType === "movie" && w.status === "planned");
  const shared = stories.find((e) =>
    data.library.some((w) => workKey(w) === workKey(e) && w.status === "in_progress"),
  );
  const next = data.next[0];
  const feature = films[0];
  const current = data.next[chapter] ?? next;
  const stamp = new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeZone: "Europe/Madrid" }).format(
    new Date(data.day),
  );
  const writing = panel === "write" || panel === "plans";
  return (
    <>
      {personal &&
        createPortal(
          <div className="live-side">
            {next && (
              <button className="side-saga" onClick={() => open("saga")}>
                <Artwork work={next.work} />
                <small>{t("saga")}</small>
                <strong>{next.work.title}</strong>
                <span>{next.saga}</span>
              </button>
            )}
            <button className="side-question" onClick={() => open("question")}>
              <small>{t("question")}</small>
              <strong>{question}</strong>
            </button>
            {data.duel.length === 2 && (
              <button className="side-duel" onClick={() => open("duel")}>
                <span className="side-pair">
                  {data.duel.map(({ work }) => (
                    <Artwork key={work.itemId} work={work} />
                  ))}
                </span>
                <small>{t("duel")}</small>
                <strong>{data.duel.map((d) => d.work.title).join(" · ")}</strong>
              </button>
            )}
          </div>,
          personal,
        )}
      {stats &&
        createPortal(
          <div className="live-side">
            {feature && (
              <button className="side-film" onClick={() => open("plans")}>
                <Artwork work={feature} />
                <small>{t("plans")}</small>
                <strong>{feature.title}</strong>
                <span>{t("planAction")} →</span>
              </button>
            )}
            <button className="side-news" onClick={() => open("news")}>
              <small>{t("week")}</small>
              <strong>{t("news")}</strong>
              <span>{t("weekly")} →</span>
            </button>
            {data.memory && (
              <Link className="side-memory" href={itemHref(data.memory.itemType, data.memory.itemId)}>
                <Artwork work={data.memory} />
                <small>{t("anniversary")}</small>
                <strong>{data.memory.title}</strong>
              </Link>
            )}
            {shared && (
              <Link href={`/post/${shared.post}`}>
                <small>{t("match")}</small>
                <strong>{shared.title}</strong>
                {shared.name}
              </Link>
            )}
          </div>,
          stats,
        )}
      <div className="live-pets">
        {first && (
          <button
            type="button"
            className="visit"
            onClick={() => read(first)}
            aria-label={t("visitor", { name: first.name || t("unknown") })}
          >
            <span>
              <InboxIcon className="size-5" />
              <b>{t("visitor", { name: first.name || t("unknown") })}</b>
            </span>
            {data.guest && <PetSprite {...data.guest} mood="happy" scale={1} label={data.guest.name} />}
          </button>
        )}
        {data.pet && (
          <Link href="/mascota">
            <PetSprite {...data.pet} scale={1} label={data.pet.name} />
          </Link>
        )}
      </div>
      <div className="desk-tools" data-more={more} data-rails={Boolean(stats && personal)}>
        <button onClick={() => open("mail")}>
          <InboxIcon />
          {t("mail")}
          {unread.length + data.found.length > 0 && <b>{unread.length + data.found.length}</b>}
        </button>
        <button onClick={() => open("news")}>
          <BookIcon />
          {t("news")}
        </button>
        <button className="desk-more" aria-expanded={more} onClick={() => setMore(!more)}>
          <EllipsisIcon />
          {t("tools")}
        </button>
        <button onClick={() => open("question")}>
          <CommentIcon />
          {t("question")}
        </button>
        {data.duel.length === 2 && (
          <button onClick={() => open("duel")}>
            <PollIcon />
            {t("duel")}
          </button>
        )}
        {data.next.length > 0 && (
          <button onClick={() => open("saga")}>
            <LibraryIcon />
            {t("saga")}
          </button>
        )}
        {films.length > 0 && (
          <button onClick={() => open("plans")}>
            <FilmIcon />
            {t("plans")}
          </button>
        )}
        <Link href="/clubes">
          <UsersIcon />
          {t("club")}
        </Link>
        <Link href="/partidas">
          <DiceIcon />
          {t("games")}
        </Link>
      </div>
      {stories.length > 0 && (
        <div className="live-people">
          <strong>{t("recent")}</strong>
          {stories.map((e) => (
            <Link key={e.post} href={`/post/${e.post}`}>
              {e.avatar ? (
                <Image src={e.avatar} width={40} height={40} alt="" />
              ) : (
                <i>{e.name.slice(0, 1)}</i>
              )}
              <span>
                {e.name}
                <small>
                  {e.title}
                  {e.percent != null ? " · " + e.percent + "%" : ""}
                </small>
              </span>
            </Link>
          ))}
        </div>
      )}
      <dialog
        className={`desk-sheet ${materials.ritualScope}`}
        data-panel={panel}
        ref={dialog}
        aria-labelledby="desk-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <header className="desk-mast">
          <span aria-hidden="true">
            {panel === "duel" ? (
              <PollIcon />
            ) : panel === "plans" ? (
              <FilmIcon />
            ) : panel === "question" ? (
              <CommentIcon />
            ) : panel === "saga" ? (
              <LibraryIcon />
            ) : panel === "news" ? (
              <BookIcon />
            ) : (
              <InboxIcon />
            )}
          </span>
          <h2 id="desk-title">{t(panel)}</h2>
          <button aria-label={t("close")} onClick={() => dialog.current?.close()}>
            <XIcon className="size-5" />
          </button>
        </header>
        <div className="desk-inside" key={panel}>
          {message && (
            <p role="status" className={panel === "duel" && message === t("ok") ? "sr-only" : ""}>
              {message}
            </p>
          )}
          {!data.available && panel !== "news" && panel !== "saga" ? (
            <p>{t("unavailable")}</p>
          ) : (
            <>
              {panel === "mail" && (
                <>
                  <div className="desk-postmark" aria-hidden="true" />
                  <button className={`desk-primary ${materials.leather}`} onClick={() => open("write")}>
                    {t("write")}
                  </button>
                  {data.found.map((n) => (
                    <Link className="desk-row" key={n.id} href={`/margen/${n.id}`}>
                      {t("found", { name: n.name })}
                    </Link>
                  ))}
                  {!data.mail.length && !data.found.length && <p>{t("noMail")}</p>}
                  {data.mail.map((m) => (
                    <button
                      key={m.id}
                      className="desk-row desk-envelope"
                      data-unread={!m.opened && !m.sent}
                      onClick={() => read(m)}
                    >
                      {m.work && <Artwork work={m.work} />}
                      <b>{t(m.sent ? "sentTo" : "from", { name: m.name || t("unknown") })}</b>
                      <span>{m.work?.title ?? t("notFound")}</span>
                      <small>{m.thanked ? t("thanked") : m.opened ? t("seen") : t("new")}</small>
                    </button>
                  ))}
                </>
              )}
              {panel === "letter" && letter && (
                <>
                  <h3>{t(letter.sent ? "sentTo" : "from", { name: letter.name || t("unknown") })}</h3>
                  <blockquote className="desk-note">{letter.body}</blockquote>
                  {letter.work && (
                    <>
                      <Cover work={letter.work} />
                      {!letter.sent && add(letter.work, t("save"))}
                    </>
                  )}
                  {!letter.sent && (
                    <div className="flex flex-wrap gap-3">
                      <button
                        disabled={pending || letter.thanked}
                        onClick={() => submit("thank", undefined, letter.id)}
                      >
                        {t(letter.thanked ? "thanked" : "thanks")}
                      </button>
                      <button
                        disabled={pending}
                        onClick={() => {
                          if (window.confirm(t("confirm"))) submit("delete", undefined, letter.id);
                        }}
                      >
                        {t("remove")}
                      </button>
                    </div>
                  )}
                  <button onClick={() => open("mail")}>{t("mail")}</button>
                </>
              )}
              {writing &&
                (data.contacts.length && data.library.length ? (
                  <form
                    key={panel}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!chosen) return;
                      if (!e.currentTarget.querySelector("input[name=id]:checked")) {
                        setMessage(t("who"));
                        return;
                      }
                      const values = new FormData(e.currentTarget);
                      if (panel === "plans")
                        values.set(
                          "body",
                          t("plan", { date: String(values.get("when")).replace("T", " ") }) +
                            " " +
                            values.get("body"),
                        );
                      submit("letter", values);
                    }}
                  >
                    {panel === "plans" && <h3>{t("ticket")}</h3>}
                    <WorkDeck
                      works={panel === "plans" ? films : data.library}
                      value={chosen}
                      onPick={setChosen}
                    />
                    <Recipients contacts={data.contacts} />
                    {panel === "plans" && <Screening day={data.day} />}
                    <textarea
                      name="body"
                      aria-label={t(panel === "plans" ? "planNote" : "why")}
                      placeholder={t(panel === "plans" ? "planNote" : "why")}
                      required={panel === "write"}
                      maxLength={420}
                    />
                    <button disabled={pending || !chosen} className={`desk-primary ${materials.leather}`}>
                      {t(panel === "write" ? "send" : "planAction")}
                    </button>
                  </form>
                ) : (
                  <p>{t("noContacts")}</p>
                ))}
              {panel === "question" && (
                <>
                  <div className="desk-riddle">
                    <small>{stamp}</small>
                    <h3>{question}</h3>
                  </div>
                  <small>{t("visibility")}</small>
                  {data.library.length ? (
                    <form
                      key={data.day}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!chosen) return;
                        submit("answer", new FormData(e.currentTarget));
                      }}
                    >
                      <WorkDeck works={data.library} initial={mine?.work} value={chosen} onPick={setChosen} />
                      <textarea
                        hidden={!chosen}
                        aria-label={t("optional")}
                        name="body"
                        defaultValue={mine?.body}
                        placeholder={t("optional")}
                        maxLength={240}
                      />
                      {chosen && (
                        <button disabled={pending} className={`desk-primary ${materials.leather}`}>
                          {t(mine ? "update" : "answer")}
                        </button>
                      )}
                    </form>
                  ) : (
                    <Link href="/buscar">{t("catalog")}</Link>
                  )}
                  {data.answers.length > 0 && <h3>{t("savedAnswers")}</h3>}
                  {data.answers.map((a, i) => (
                    <div className="desk-row" key={i}>
                      <b>{a.own ? t("you") : a.name || t("unknown")}</b>
                      {a.work && <Cover work={a.work} />}
                      <p>{a.body}</p>
                    </div>
                  ))}
                  {data.duel.length === 2 && (
                    <button className="desk-link" onClick={() => open("duel")}>
                      {t("duel")} →
                    </button>
                  )}
                </>
              )}
              {panel === "duel" && (
                <>
                  <h3>{t("duelPrompt")}</h3>
                  <small>{t("voteInfo")}</small>
                  <div className="desk-ballot" aria-busy={pending}>
                    <i aria-hidden="true">VS</i>
                    {data.duel.map(({ work, count, mine }) => (
                      <button
                        key={work.itemId}
                        aria-pressed={mine}
                        disabled={pending}
                        onClick={() => {
                          const form = new FormData();
                          form.set("work", workKey(work));
                          submit("duel", form);
                        }}
                      >
                        <span className="desk-art">
                          <HomeCover url={work.coverUrl} title={work.title} sizes="160px" />
                        </span>
                        <b>{work.title}</b>
                        <span className="desk-score">
                          {mine && <em>✓ {t("yourVote")}</em>}
                          {total ? Math.round((count / total) * 100) + "%" : t("vote")}
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className="desk-tally" aria-live="polite">
                    <div aria-hidden="true">
                      <i style={{ width: (total ? (100 * data.duel[0].count) / total : 50) + "%" }} />
                    </div>
                    <b>{t("votes", { count: total })}</b>
                    {data.duel.some((d) => d.mine) && <small>{t("revote")}</small>}
                  </div>
                </>
              )}
              {panel === "news" && (
                <section className="desk-paper">
                  <small>{stamp}</small>
                  <h3>{t("weekly")}</h3>
                  {!data.stories.length && <p>{t("empty")}</p>}
                  {data.memory && (
                    <>
                      <small>{t("anniversary")}</small>
                      <Cover work={data.memory} />
                    </>
                  )}
                  {data.stories.map((e) => (
                    <Link className="desk-story" key={e.post} href={`/post/${e.post}`}>
                      <Artwork work={e} />
                      <strong>{e.title}</strong>
                      <span>
                        {e.name} · {t("comments", { count: e.comments })}
                      </span>
                    </Link>
                  ))}
                  {data.duel.length === 2 && (
                    <button className="desk-link" onClick={() => open("duel")}>
                      {t("duel")} →
                    </button>
                  )}
                </section>
              )}
              {panel === "saga" && current && (
                <>
                  <div className="desk-pager">
                    <button
                      aria-label={t("previous")}
                      disabled={chapter === 0 || pending}
                      onClick={() => {
                        setMessage("");
                        setChapter(chapter - 1);
                      }}
                    >
                      <ChevronLeftIcon />
                    </button>
                    <span aria-live="polite">
                      {chapter + 1} / {data.next.length}
                    </span>
                    <button
                      aria-label={t("next")}
                      disabled={chapter >= data.next.length - 1 || pending}
                      onClick={() => {
                        setMessage("");
                        setChapter(chapter + 1);
                      }}
                    >
                      <ChevronRightIcon />
                    </button>
                  </div>
                  <section key={current.sagaId} className="desk-chapter">
                    <Link href={`/saga/${current.sagaId}`}>{current.saga} ↗</Link>
                    <Cover work={current.work} />
                    {add(current.work, t("prepare"))}
                  </section>
                  <Link className="desk-link" href="/sagas">
                    {t("shelf")} →
                  </Link>
                </>
              )}
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
