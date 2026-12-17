import { describe, expect, it } from "vitest";
import { computeClaims, computeProgramme, healthOf, type RawData } from "./compute";

const kids = (centreId: string, n: number, up: number, untested: number) =>
  Array.from({ length: n }, (_, i) => ({
    centreId,
    baseline: 1,
    endline: i >= n - untested ? null : i < up ? 3 : 1,
  }));

const raw: RawData = {
  centres: [{ id: "a", name: "Alpha" }, { id: "b", name: "Beta" }],
  sessions: [
    ...Array.from({ length: 10 }, () => ({ centreId: "a", status: "held" as const, present: 8 })),
    ...Array.from({ length: 4 }, () => ({ centreId: "b", status: "held" as const, present: null })),
    ...Array.from({ length: 6 }, () => ({ centreId: "b", status: "cancelled" as const, present: null })),
  ],
  children: [...kids("a", 10, 6, 0), ...kids("b", 10, 1, 5)],
  notes: [
    { centreId: "b", theme: "Facilitator cover" },
    { centreId: "b", theme: "Venue access" },
    { centreId: null, theme: null },
  ],
};

describe("computeProgramme", () => {
  const p = computeProgramme(raw);
  const b = p.centres.find((c) => c.id === "b")!;
  it("counts delivery, coverage and change per centre", () => {
    expect(b.sessionsHeld).toBe(4);
    expect(b.sessionsPlanned).toBe(10);
    expect(b.missingScores).toBe(5);
    expect(b.coverage).toBe(0.5);
    expect(b.moveRate).toBe(0.2);
  });
  it("reports unknown attendance as null, never 0", () => {
    expect(b.attendance).toBeNull();
    expect(p.centres[0].attendance).toBeCloseTo(0.8);
  });
  it("totals only children with both scores for the change rate", () => {
    expect(p.totals.withBothScores).toBe(15);
    expect(p.totals.moveRate).toBeCloseTo(7 / 15);
  });
  it("counts notes by theme and ignores unlinked notes per centre", () => {
    expect(b.notes.total).toBe(2);
    expect(b.notes.byTheme["Venue access"]).toBe(1);
  });
  it("marks an empty programme", () => {
    expect(computeProgramme({ centres: [], sessions: [], children: [], notes: [] }).isEmpty).toBe(true);
  });
});

describe("healthOf", () => {
  it("treats unknowns as gaps", () => {
    expect(healthOf(null, 1)).toBe("gap");
    expect(healthOf(0.95, null)).toBe("gap");
    expect(healthOf(0.95, 0.95)).toBe("good");
    expect(healthOf(0.85, 0.95)).toBe("watch");
    expect(healthOf(0.5, 0.95)).toBe("gap");
  });
});

describe("computeClaims", () => {
  const claims = computeClaims(computeProgramme(raw));
  const by = (id: string) => claims.find((c) => c.id === id)!;
  it("grades the change claim as weak and shows the worst case", () => {
    expect(by("change").status).toBe("weak");
    expect(by("change").evidence).toMatch(/If none of them moved up/);
  });
  it("never lets cause be claimed", () => {
    expect(by("cause").status).toBe("cannot-say");
  });
  it("frames centre gaps as leads, not findings", () => {
    expect(by("gap").status).toBe("cannot-say");
    expect(by("gap").evidence).toMatch(/lead to check/);
  });
  it("says so when there is no data at all", () => {
    const empty = computeClaims(computeProgramme({ centres: [], sessions: [], children: [], notes: [] }));
    expect(empty.find((c) => c.id === "reach")!.status).toBe("cannot-say");
    expect(empty.find((c) => c.id === "change")!.status).toBe("cannot-say");
  });
});
