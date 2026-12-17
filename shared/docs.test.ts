import { describe, expect, it } from "vitest";
import { findDate, parseDocxXml, tableToCsv, textToNotes } from "./docs";

const w = (body: string) => `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${body}</w:body></w:document>`;
const p = (t: string) => `<w:p><w:pPr><w:jc w:val="left"/></w:pPr><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
const cell = (t: string) => `<w:tc><w:tcPr/>${p(t)}</w:tc>`;
const row = (...c: string[]) => `<w:tr>${c.map(cell).join("")}</w:tr>`;

describe("parseDocxXml", () => {
  it("joins text split across runs and decodes entities", () => {
    const xml = w(`<w:p><w:r><w:t>Kids &amp; </w:t></w:r><w:r><w:t>parents came</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>on time</w:t></w:r></w:p>`);
    expect(parseDocxXml(xml).text).toBe("Kids & parents came on time");
  });
  it("keeps tables apart from paragraph text", () => {
    const xml = w(p("Intro paragraph") + `<w:tbl>${row("Centre", "Date", "Held")}${row("Katraj", "12/09/2026", "Yes")}</w:tbl>` + p("Closing paragraph"));
    const d = parseDocxXml(xml);
    expect(d.text).toBe("Intro paragraph\n\nClosing paragraph");
    expect(d.tables).toEqual([[["Centre", "Date", "Held"], ["Katraj", "12/09/2026", "Yes"]]]);
  });
  it("does not mistake paragraph properties for paragraphs", () => {
    expect(parseDocxXml(w(`<w:p><w:pPr/></w:p>`)).text).toBe("");
  });
});

describe("tableToCsv", () => {
  it("quotes cells that contain commas or quotes", () => {
    expect(tableToCsv([["a", 'b,"c"']])).toBe('a,"b,""c"""');
  });
});

describe("findDate", () => {
  it("finds the first date in several formats", () => {
    expect(findDate("Report for week ending 12/09/2026")).toBe("2026-09-12");
    expect(findDate("Prepared 2026-10-03")).toBe("2026-10-03");
    expect(findDate("Visit on 5 October 2026")).toBe("2026-10-05");
    expect(findDate("Visit on October 5, 2026")).toBe("2026-10-05");
  });
  it("returns null when there is no date", () => {
    expect(findDate("No dates here")).toBeNull();
    expect(findDate("Phone 31/02/2026")).toBeNull();
  });
});

describe("textToNotes", () => {
  const centres = ["Kothrud", "Katraj"];
  const text = [
    "Katraj centre report",
    "The room was locked on two Mondays and children waited outside.",
    "Kothrud",
    "Attendance was steady and two children finished their first chapter book.",
    "Page 2",
    "Katraj room was locked again today and the facilitator had to cancel.",
    "Overall summary",
    "General update from the coordinator about the quarter ahead and funding.",
  ].join("\n\n");
  const o = { centres, defaultCentre: null, date: "2026-10-01", author: "Weekly report" };
  const { rows, report } = textToNotes(text, o);

  it("uses headings to set the centre for the paragraphs that follow", () => {
    expect(rows[0]).toMatchObject({ centre: "Katraj", sender: "Weekly report", date: "2026-10-01" });
    expect(rows[1].centre).toBe("Kothrud");
  });
  it("lets a centre named in the paragraph override the heading", () => {
    expect(rows[2].centre).toBe("Katraj");
  });
  it("does not treat a sentence that starts with a centre name as a heading", () => {
    expect(rows.some((r) => r.text.startsWith("Katraj room was locked"))).toBe(true);
  });
  it("ignores short lines and warns about unlinked paragraphs", () => {
    expect(rows).toHaveLength(4);
    expect(report.warnings.join(" ")).toMatch(/2 short lines/);
    expect(report.warnings.join(" ")).toMatch(/1 paragraphs are not linked/);
    expect(rows[3].centre).toBeNull();
  });
  it("forgets the centre at an unrelated section heading instead of misattributing", () => {
    const after = rows.find((r) => r.text.startsWith("General update"))!;
    expect(after.centre).toBeNull();
  });
  it("falls back to the default centre", () => {
    expect(textToNotes(text, { ...o, defaultCentre: "Kothrud" }).rows[3].centre).toBe("Kothrud");
  });
  it("splits very long paragraphs", () => {
    const long = Array.from({ length: 60 }, (_, i) => `Sentence number ${i} about the club session.`).join(" ");
    const r = textToNotes(long, o).rows;
    expect(r.length).toBeGreaterThan(1);
    expect(r.every((x) => x.text.length <= 900)).toBe(true);
  });
  it("says so when nothing is usable", () => {
    expect(textToNotes("Hi", o).report.warnings.join(" ")).toMatch(/No usable paragraphs/);
  });
});
