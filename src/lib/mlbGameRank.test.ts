import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchMlbSlate } from "./mlbGameRank";
import type { Game } from "./sportsCore";

function scoreboard(events: Game[]): Response {
  return Response.json({ events });
}

afterEach(() => vi.unstubAllGlobals());

describe("fetchMlbSlate", () => {
  it("keeps late Pacific starts that ESPN lists under the next date", async () => {
    const afternoon = { date: "2027-02-18T21:00Z" };
    const late = { date: "2027-02-19T05:00Z" };
    const fetch = vi.fn()
      .mockResolvedValueOnce(scoreboard([{ date: "2027-02-18T07:59Z" }, afternoon]))
      .mockResolvedValueOnce(scoreboard([late, { date: "2027-02-19T08:00Z" }, {}]));
    vi.stubGlobal("fetch", fetch);

    const result = await fetchMlbSlate(new Date("2027-02-19T07:59Z"));

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "/api/espn/baseball/mlb/scoreboard?dates=20270218",
      "/api/espn/baseball/mlb/scoreboard?dates=20270219",
    ]);
    expect(result.events).toEqual([afternoon, late]);
  });

  it("keeps an unset start time on ESPN's scheduled date", async () => {
    const tbd = { date: "2027-02-19T05:00Z", competitions: [{ timeValid: false }] };
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(scoreboard([]))
      .mockResolvedValueOnce(scoreboard([tbd]))
      .mockResolvedValueOnce(scoreboard([tbd]))
      .mockResolvedValueOnce(scoreboard([])));

    expect((await fetchMlbSlate(new Date("2027-02-19T07:59Z"))).events).toEqual([]);
    expect((await fetchMlbSlate(new Date("2027-02-19T08:00Z"))).events).toEqual([tbd]);
  });

  it("returns an empty slate when neither response has a game on the Pacific date", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(scoreboard([]))
      .mockResolvedValueOnce(scoreboard([{ date: "2027-02-19T05:00Z" }]));
    vi.stubGlobal("fetch", fetch);

    const result = await fetchMlbSlate(new Date("2026-11-29T13:53:22Z"));

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "/api/espn/baseball/mlb/scoreboard?dates=20261129",
      "/api/espn/baseball/mlb/scoreboard?dates=20261130",
    ]);
    expect(result.events).toEqual([]);
  });
});
