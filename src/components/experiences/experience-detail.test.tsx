// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExperienceDetail } from "./experience-detail";
import { detailFixture, withIntl } from "./test-helpers";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/experiencia/x" }));
vi.mock("next/image", () => ({ default: ({ src, alt }: { src: string; alt: string }) => <span role="img" aria-label={alt} data-src={src} /> }));
vi.mock("@/lib/experiences/participant-actions", () => ({ setMomentAttendance: vi.fn(), setGuestAttendance: vi.fn(), setFavorite: vi.fn(), addGuest: vi.fn(), findExperienceAccount: vi.fn(), inviteParticipant: vi.fn(), removeParticipant: vi.fn() }));
vi.mock("@/lib/experiences/review-actions", () => ({ saveMomentReview: vi.fn(), setReviewSharing: vi.fn(), deleteMomentReview: vi.fn(), publishReview: vi.fn(), unpublishReview: vi.fn() }));
vi.mock("@/lib/experiences/report-actions", () => ({ reportReview: vi.fn(), reportExperience: vi.fn() }));
vi.mock("@/lib/experiences/publish-actions", () => ({ publishExperience: vi.fn(), unpublishExperience: vi.fn() }));
vi.mock("@/lib/experiences/photo-actions", () => ({ setPhotoSharing: vi.fn(), deletePhoto: vi.fn(), setCoverPhoto: vi.fn() }));
vi.mock("@/lib/experiences/actions", () => ({ saveMoment: vi.fn(), removeMoment: vi.fn(), reorderMoments: vi.fn(), createExperience: vi.fn(), updateExperience: vi.fn(), deleteExperience: vi.fn() }));
vi.mock("@/components/saga/sheet-shell", () => ({ SheetShell: ({ title, children }: { title: string; children: React.ReactNode }) => <div role="dialog" aria-label={title}>{children}</div> }));
afterEach(cleanup);

describe("detalle: acciones del creador y del grupo", () => {
  it("«Lo vivimos» y «Tu participación» salen dos veces: bajo lg en la columna principal y desde lg en la tarjeta", () => {
    const { container } = render(withIntl(<ExperienceDetail experience={detailFixture({ state: "planned" })} />));
    const aside = container.querySelector("aside")!;
    for (const name of ["Lo vivimos", /^Tu participación/]) {
      const buttons = screen.getAllByRole("button", { name });
      expect(buttons).toHaveLength(2);
      const inCard = buttons.filter(b => aside.contains(b)), inMain = buttons.filter(b => !aside.contains(b));
      expect(inCard).toHaveLength(1);
      expect(inMain).toHaveLength(1);
      expect(inCard[0].parentElement!.className).toContain("hidden lg:block");
      expect(inMain[0].parentElement!.className).toContain("lg:hidden");
    }
  });
});
