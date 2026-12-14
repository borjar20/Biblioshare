import { describe, expect, it, vi } from "vitest";
import { getProfileFollow } from "./follows";

describe("getProfileFollow", () => {
  it.each([
    ["accepted", ["progress"]],
    ["pending", []],
  ] as const)("resuelve estado %s y campana en una sola lectura", async (status, events) => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { status, notify_events: ["progress"] } }),
    };
    const from = vi.fn(() => query);
    expect(await getProfileFollow({ from } as never, "viewer", "author")).toEqual({
      followState: status, notifyEvents: events,
    });
    expect(from).toHaveBeenCalledTimes(1);
    expect(query.select).toHaveBeenCalledWith("status, notify_events");
    expect(query.eq).toHaveBeenCalledWith("follower_id", "viewer");
    expect(query.eq).toHaveBeenCalledWith("followee_id", "author");
  });

  it("sin sesión o en perfil propio no consulta follows", async () => {
    expect(await getProfileFollow({} as never, null, "a")).toEqual({ followState: "none", notifyEvents: [] });
    expect(await getProfileFollow({} as never, "a", "a")).toEqual({ followState: "self", notifyEvents: [] });
  });
});
