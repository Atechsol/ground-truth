import { describe, expect, it } from "vitest";
import { computeClaims, computeProgramme } from "./compute";
import { centreId, parseChildren, parseSessions, parseWhatsApp } from "./parse";
import { SAMPLE_FILES, SAMPLE_SENDERS } from "./sample";

const file = (n: string) => SAMPLE_FILES.find((f) => f.name === n)!.text;

describe("sample files go through the same parsers as real uploads", () => {
  const sessions = parseSessions(file("sessions.csv"));
  const kids = parseChildren(file("children-scores.csv"));
  const chat = parseWhatsApp(file("facilitators-whatsapp.txt"), ["Kothrud", "Hadapsar", "Yerwada", "Katraj", "Wanowrie"], SAMPLE_SENDERS);

  it("parses without skipping a single row", () => {
    expect(sessions.report.skipped).toEqual([]);
    expect(kids.report.skipped).toEqual([]);
    expect(chat.report.skipped).toEqual([]);
    expect(chat.rows).toHaveLength(12);
  });

  it("reproduces the headline numbers", () => {
    const p = computeProgramme({
      centres: ["Kothrud", "Hadapsar", "Yerwada", "Katraj", "Wanowrie"].map((name) => ({ id: centreId(name), name })),
      sessions: sessions.rows.map((r) => ({ centreId: centreId(r.centre), status: r.status, present: r.present })),
      children: kids.rows.map((r) => ({ centreId: centreId(r.centre), baseline: r.baseline, endline: r.endline })),
      notes: [],
    });
    expect(p.totals).toMatchObject({ enrolled: 200, sessionsPlanned: 180, sessionsHeld: 146, withBothScores: 161, movedUp: 66 });
    expect(computeClaims(p).find((c) => c.id === "change")!.status).toBe("weak");
  });

  it("follow-up file fills Katraj gaps and only touches Katraj children", () => {
    const f = parseChildren(file("katraj-endline-followup.csv"));
    expect(f.rows).toHaveLength(12);
    expect(f.rows.every((r) => r.centre === "Katraj" && r.endline !== null)).toBe(true);
  });
});
