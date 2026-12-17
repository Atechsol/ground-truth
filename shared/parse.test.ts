import { describe, expect, it } from "vitest";
import { detectKind, parseChildren, parseCsv, parseDate, parseLevel, parseSessions, parseWhatsApp } from "./parse";

describe("parseDate", () => {
  it("reads ISO, day-first and named-month dates", () => {
    expect(parseDate("2026-09-12")).toBe("2026-09-12");
    expect(parseDate("12/09/2026")).toBe("2026-09-12");
    expect(parseDate("12-09-26")).toBe("2026-09-12");
    expect(parseDate("12 Sep 2026")).toBe("2026-09-12");
    expect(parseDate("12-Sep-26")).toBe("2026-09-12");
  });
  it("reads Excel serial dates", () => {
    expect(parseDate("46277")).toBe("2026-09-12");
  });
  it("rejects impossible dates", () => {
    expect(parseDate("31/02/2026")).toBeNull();
    expect(parseDate("soon")).toBeNull();
  });
});

describe("parseLevel", () => {
  it("treats blank as not recorded, not as zero", () => {
    expect(parseLevel("")).toEqual({ ok: true, value: null });
    expect(parseLevel("N/A")).toEqual({ ok: true, value: null });
    expect(parseLevel("0")).toEqual({ ok: true, value: 0 });
  });
  it("reads words and rejects nonsense", () => {
    expect(parseLevel("Sentences")).toEqual({ ok: true, value: 3 });
    expect(parseLevel("7").ok).toBe(false);
    expect(parseLevel("great").ok).toBe(false);
  });
});

describe("parseCsv", () => {
  it("handles quotes, CRLF, BOM and semicolons", () => {
    expect(parseCsv('﻿a;b\r\n"x;y";2\r\n')).toEqual([["a", "b"], ["x;y", "2"]]);
  });
});

describe("parseSessions", () => {
  const csv = [
    "Center Name,Session Date,Conducted,Children Present",
    "Kothrud,12/09/2026,Yes,38",
    "Kothrud,19/09/2026,No,",
    "Katraj,14/09/2026,yes,twelve",
    "Katraj,notadate,yes,9",
    "Katraj,21/09/2026,Yes,9",
    "Katraj,21/09/2026,Yes,10",
  ].join("\n");
  const { rows, report } = parseSessions(csv);
  it("maps differently named columns", () => {
    expect(report.mapping).toMatchObject({ centre: "Center Name", date: "Session Date", status: "Conducted", present: "Children Present" });
  });
  it("keeps good rows, dedupes, and explains every skipped row", () => {
    expect(rows).toHaveLength(3);
    expect(report.rowsRead).toBe(6);
    expect(report.accepted).toBe(3);
    expect(report.skipped.map((s) => s.row)).toEqual([4, 5]);
    expect(report.skipped[0].reason).toMatch(/not a whole number/);
    expect(report.warnings.join(" ")).toMatch(/1 duplicate/);
  });
  it("ignores attendance on cancelled sessions", () => {
    expect(rows.find((r) => r.status === "cancelled")?.present).toBeNull();
  });
});

describe("parseChildren", () => {
  const csv = ["Centre,Student ID,Baseline,Endline", "Kothrud,K001,1,3", "Kothrud,K002,2,", "Kothrud,Rani Patil,1,2", "Katraj,T001,9,2"].join("\n");
  const { rows, report } = parseChildren(csv);
  it("keeps missing endline as null", () => {
    expect(rows.find((r) => r.childId === "K002")?.endline).toBeNull();
  });
  it("skips out-of-range levels and warns about name-like IDs", () => {
    expect(report.skipped).toHaveLength(1);
    expect(report.warnings.join(" ")).toMatch(/look like full names/);
    expect(report.warnings.join(" ")).toMatch(/no endline score/);
  });
});

describe("child ID column names", () => {
  it("accepts student, pupil and learner but never a plain name column", () => {
    for (const h of ["Student", "Pupil ID", "Learner"]) {
      expect(parseChildren(`Centre,${h},Start level,End level\nYerwada,Y1,Letters,Words`).rows).toHaveLength(1);
    }
    expect(parseChildren("Centre,Name,Baseline,Endline\nYerwada,Asha,1,2").rows).toHaveLength(0);
  });
  it("reads word levels from start and end level columns", () => {
    const r = parseChildren("Centre,Student,Start level,End level\nYerwada,Y1,Letters,Words").rows[0];
    expect([r.baseline, r.endline]).toEqual([1, 2]);
  });
});

describe("missing columns", () => {
  it("says which column is missing and saves nothing", () => {
    const { rows, report } = parseChildren("Centre,Student ID,Baseline\nKothrud,K1,2");
    expect(rows).toHaveLength(0);
    expect(report.warnings[0]).toMatch(/endline/);
  });
});

describe("detectKind", () => {
  it("tells the two spreadsheets apart", () => {
    expect(detectKind(["Centre", "Student ID", "Baseline", "Endline"])).toBe("children");
    expect(detectKind(["Centre", "Date", "Held"])).toBe("sessions");
    expect(detectKind(["foo", "bar"])).toBeNull();
  });
});

describe("parseWhatsApp", () => {
  const chat = [
    "12/09/2026, 10:00 - Messages and calls are end-to-end encrypted. No one outside of this chat can read them.",
    "12/09/2026, 10:42 - Meera: Session 14 done at Kothrud 👍",
    "14/09/2026, 09:10 - Sagar: Sir I cannot come tomorrow, fever.",
    "second line of the same message",
    "[15/09/26, 8:15:02 AM] Sagar: <Media omitted>",
    "[15/09/26, 8:20:11 AM] Coordinator: Room was locked again",
    "31/02/2026, 10:00 - Pooja: bad date",
  ].join("\n");
  const centres = ["Kothrud", "Katraj"];
  it("reads both formats, joins multi-line messages and drops system lines", () => {
    const { rows, report } = parseWhatsApp(chat, centres, { Sagar: "Katraj" });
    expect(rows).toHaveLength(3);
    expect(rows[1].text).toBe("Sir I cannot come tomorrow, fever.\nsecond line of the same message");
    expect(report.skipped).toHaveLength(1);
  });
  it("links by centre name in text, then by sender mapping, else leaves unassigned", () => {
    const { rows, senders } = parseWhatsApp(chat, centres, { Sagar: "Katraj" });
    expect(rows[0].centre).toBe("Kothrud");
    expect(rows[1].centre).toBe("Katraj");
    expect(rows[2].centre).toBeNull();
    expect(senders.find((s) => s.sender === "Coordinator")?.centre).toBeNull();
  });
});
