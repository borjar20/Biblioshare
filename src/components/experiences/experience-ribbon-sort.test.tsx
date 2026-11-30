// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/experiencias" }));
vi.mock("@/lib/experiences/participant-actions", () => ({ setFavorite: vi.fn() }));
vi.mock("@/lib/social/post-actions", () => ({ deletePost: vi.fn() }));
vi.mock("next/image", () => ({ default: ({ alt, src }: { alt: string; src: string }) => <span role="img" aria-label={alt} data-src={src} /> }));
import type { ExperienceFeedEvent } from "@/lib/social/feed";
import { MomentFavorite } from "./moment-favorite";
import { ExperienceCard } from "./experience-card";
import { ExperienceFiltersBar } from "./experience-filters";
import { ExperienceFeedCard } from "@/components/social/experience-feed-card";
import { withIntl, detailFixture } from "./test-helpers";
afterEach(cleanup);
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});

describe("favorito, nota en tarjetas y orden del hub", () => {
  it("favorite uses the ribbon, never a star", () => {
    const e = detailFixture({ state: "lived", ownAttendance: "attended" });
    const { container } = render(withIntl(<MomentFavorite experience={e} moment={e.moments[0]} />));
    expect(container.querySelector("[data-icon='ribbon']")).not.toBeNull();
    expect(screen.getByRole("button", { name: /mi momento/i })).toBeTruthy();
    expect(screen.getByText("Mi momento")).toBeTruthy();
  });

  it("card shows the visible average only when there is one", () => {
    const e = detailFixture({});
    const { rerender } = render(withIntl(<ExperienceCard viewerId={null} experience={{ ...e, rating: null }} />));
    expect(screen.queryByText(/reseña/)).toBeNull();
    rerender(withIntl(<ExperienceCard viewerId={null} experience={{ ...e, rating: { avg: 8.5, count: 2 } }} />));
    expect(screen.getByText("8.5")).toBeTruthy();
    expect(screen.getByText(/2 reseñas/)).toBeTruthy();
  });

  it("hub offers sorting by rating", () => {
    render(withIntl(<ExperienceFiltersBar filters={{ state: "all", sort: "recent" }} people={[]} showSort />));
    expect(screen.getByRole("link", { name: "Mejor valoradas" }).getAttribute("href")).toBe("/experiencias?sort=rating");
    expect(screen.getByRole("link", { name: "Recientes" }).getAttribute("aria-current")).toBe("page");
  });

  it("recent sort writes a clean URL and any filter change resets cursor and offset", () => {
    render(withIntl(<ExperienceFiltersBar filters={{ state: "lived", sort: "rating", offset: 24, cursor: "c" }} people={[]} showSort />));
    expect(screen.getByRole("link", { name: "Recientes" }).getAttribute("href")).toBe("/experiencias?state=lived");
    expect(screen.getByRole("link", { name: "Por vivir" }).getAttribute("href")).toBe("/experiencias?state=planned&sort=rating");
  });

  it("profile filters do not offer sorting", () => {
    render(withIntl(<ExperienceFiltersBar filters={{ state: "all" }} people={[]} basePath="/u/mar?tab=experiencias" />));
    expect(screen.queryByRole("link", { name: "Mejor valoradas" })).toBeNull();
  });

  it("excerpt shows the rating in dots and keeps «Solo puso nota» as text fallback", () => {
    const e = detailFixture({});
    const { rerender } = render(withIntl(<ExperienceCard viewerId={null} experience={e} excerpt={{ momentId: "moment-1", rating: 8, body: "Muy bonito" }} />));
    expect(screen.getByRole("img", { name: "4 de 5" })).toBeTruthy();
    expect(screen.getByText("Muy bonito")).toBeTruthy();
    expect(screen.queryByText("Solo puso nota")).toBeNull();
    rerender(withIntl(<ExperienceCard viewerId={null} experience={e} excerpt={{ momentId: "moment-1", rating: 7, body: null }} />));
    expect(screen.getByRole("img", { name: "3,5 de 5" })).toBeTruthy();
    expect(screen.getByText("Solo puso nota")).toBeTruthy();
    rerender(withIntl(<ExperienceCard viewerId={null} experience={e} excerpt={{ momentId: "moment-1", rating: null, body: "Solo texto" }} />));
    expect(screen.queryByRole("img", { name: /de 5/ })).toBeNull();
  });

  it("feed review header starts uppercase when the actor is hidden", () => {
    const e = detailFixture({});
    const event = { id: "ev", postId: null, actorId: "viewer", actorUsername: "yo", actorDisplayName: "Yo", actorAvatarUrl: null, eventDate: "2026-10-04T10:00:00Z", orderDate: "2026-10-04T10:00:00Z", sortDate: "2026-10-04T10:00:00Z", interactionTarget: null, reactionCount: 0, viewerReacted: false, commentCount: 0, comments: [], reactions: [], viewerCanDelete: false, kind: "experience", experience: e, body: null, review: { id: "r1", momentId: "moment-1", momentTitle: "Museo", rating: 8, body: null } } as unknown as ExperienceFeedEvent;
    const { rerender } = render(withIntl(<ExperienceFeedCard event={event} viewerLoggedIn hideActor knownUsernames={[]} />));
    expect(screen.getByText(/reseñó Museo/i).className).toContain("first-letter:uppercase");
    rerender(withIntl(<ExperienceFeedCard event={event} viewerLoggedIn knownUsernames={[]} />));
    expect(screen.getByText(/reseñó Museo/i).className).not.toContain("first-letter:uppercase");
  });

  it("feed card shows only the shared photos: cover from the first one, the rest in a strip, text above", () => {
    const e = { ...detailFixture({}), coverPhotoId: "group-only" };
    const event = { id: "ev", postId: null, actorId: "viewer", actorUsername: "flufli", actorDisplayName: "Flufli", actorAvatarUrl: null, eventDate: "2026-10-04T10:00:00Z", orderDate: "2026-10-04T10:00:00Z", sortDate: "2026-10-04T10:00:00Z", interactionTarget: null, reactionCount: 0, viewerReacted: false, commentCount: 0, comments: [], reactions: [], viewerCanDelete: false, kind: "experience", experience: e, body: "Qué noche", review: null, photoIds: ["a", "b", "c"] } as unknown as ExperienceFeedEvent;
    const { container, rerender } = render(withIntl(<ExperienceFeedCard event={event} viewerLoggedIn knownUsernames={[]} />));
    const srcs = [...container.querySelectorAll("[data-src]")].map(n => n.getAttribute("data-src"));
    expect(srcs).toEqual(["/api/experience-photos/a", "/api/experience-photos/b", "/api/experience-photos/c"]);
    const text = screen.getByText("Qué noche");
    const card = container.querySelector(`a[href="/experiencia/${e.id}"]`)!;
    expect(text.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Sin fotos compartidas no se cuela la portada solo del grupo: ilustración.
    rerender(withIntl(<ExperienceFeedCard event={{ ...event, photoIds: [] }} viewerLoggedIn knownUsernames={[]} />));
    expect(container.querySelector("[data-src]")).toBeNull();
    // El nombre va en su propia línea, separado del rótulo.
    expect(screen.getByRole("link", { name: "Flufli" }).parentElement?.className).toContain("flex-col");
  });

  describe("tarjeta del feed con visor", () => {
    const feedEvent = (photoIds: string[]) => ({ id: "ev", postId: null, actorId: "viewer", actorUsername: "flufli", actorDisplayName: "Flufli", actorAvatarUrl: null, eventDate: "2026-10-04T10:00:00Z", orderDate: "2026-10-04T10:00:00Z", sortDate: "2026-10-04T10:00:00Z", interactionTarget: null, reactionCount: 0, viewerReacted: false, commentCount: 0, comments: [], reactions: [], viewerCanDelete: false, kind: "experience", experience: detailFixture({}), body: null, review: null, photoIds }) as unknown as ExperienceFeedEvent;
    it("tocar una foto abre el visor en ella sin salir del feed y sin «Opciones»", () => {
      render(withIntl(<ExperienceFeedCard event={feedEvent(["a", "b", "c"])} viewerLoggedIn knownUsernames={[]} />));
      const photo = screen.getByRole("button", { name: "Ver foto 2 de 3" });
      expect(photo.closest("a")).toBeNull();
      fireEvent.click(photo);
      const viewer = screen.getByRole("dialog", { name: "Fotos de Madrid" });
      expect(within(viewer).getByText("2 / 3")).toBeTruthy();
      expect(within(viewer).queryByRole("button", { name: "Opciones" })).toBeNull();
    });
    it("el título sigue llevando al recuerdo", () => {
      render(withIntl(<ExperienceFeedCard event={feedEvent(["a"])} viewerLoggedIn knownUsernames={[]} />));
      expect(screen.getByRole("heading", { level: 2, name: "Madrid" }).closest("a")?.getAttribute("href")).toBe("/experiencia/experience-1");
    });
    it("con más de tres fotos enseña tres y resume el resto con «+N»", () => {
      const { container } = render(withIntl(<ExperienceFeedCard event={feedEvent(["a", "b", "c", "d", "e"])} viewerLoggedIn knownUsernames={[]} />));
      expect(screen.getAllByRole("button", { name: /^Ver foto \d de 5$/ })).toHaveLength(3);
      expect(screen.getByText("+2")).toBeTruthy();
      expect(container.querySelectorAll("[data-src]")).toHaveLength(3);
    });
    it("sin fotos, la ilustración lleva al recuerdo y no hay botones de foto", () => {
      render(withIntl(<ExperienceFeedCard event={feedEvent([])} viewerLoggedIn knownUsernames={[]} />));
      expect(screen.queryByRole("button", { name: /^Ver foto/ })).toBeNull();
    });
  });
  describe("tarjeta del álbum (hub y perfil)", () => {
    it("enseña el mosaico de fotos compartidas sin botones: toda la tarjeta lleva al recuerdo", () => {
      const { container } = render(withIntl(<ExperienceCard viewerId={null} experience={{ ...detailFixture({}), coverPhotoId: "cover" }} photoIds={["a", "b", "c", "d"]} />));
      expect(screen.queryByRole("button")).toBeNull();
      const link = container.querySelector("a");
      expect(link?.getAttribute("href")).toBe("/experiencia/experience-1");
      expect([...link!.querySelectorAll("[data-src]")].map(n => n.getAttribute("data-src"))).toEqual(["/api/experience-photos/a", "/api/experience-photos/b", "/api/experience-photos/c"]);
      expect(screen.getByText("+1")).toBeTruthy();
    });
    it("sin fotos compartidas usa la portada", () => {
      const { container } = render(withIntl(<ExperienceCard viewerId={null} experience={{ ...detailFixture({}), coverPhotoId: "cover" }} photoIds={[]} />));
      expect([...container.querySelectorAll("[data-src]")].map(n => n.getAttribute("data-src"))).toEqual(["/api/experience-photos/cover"]);
    });
    it("un viaje nombra sus tres primeros momentos y resume el resto", () => {
      render(withIntl(<ExperienceCard viewerId={null} experience={{ ...detailFixture({ moments: 4 }), shape: "trip" }} />));
      expect(screen.getByText("Museo · Cena · Concierto · +1")).toBeTruthy();
    });
  });
});
