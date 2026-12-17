import { describe, expect, it } from "vitest";
import { buildDocItem, buildItem, defaultDocOptions, FileMeta, unrecognised } from "./ingest";

describe("file checks", () => {
  it("accepts spreadsheets, chats and documents", () => {
    for (const name of ["a.csv", "b.TXT", "c.pdf", "d.docx"]) expect(FileMeta.safeParse({ name, size: 1000 }).success).toBe(true);
  });
  it("rejects other types, old .doc files and oversized files", () => {
    expect(FileMeta.safeParse({ name: "a.xlsx", size: 10 }).success).toBe(false);
    expect(FileMeta.safeParse({ name: "a.doc", size: 10 }).success).toBe(false);
    expect(FileMeta.safeParse({ name: "a.csv", size: 3 * 1024 * 1024 }).success).toBe(false);
    expect(FileMeta.safeParse({ name: "a.pdf", size: 3 * 1024 * 1024 }).success).toBe(true);
    expect(FileMeta.safeParse({ name: "a.pdf", size: 9 * 1024 * 1024 }).success).toBe(false);
  });
});

describe("report notes", () => {
  const text = "Katraj centre report\n\nThe room was locked on three Mondays and children waited outside for half an hour.";
  const doc = defaultDocOptions("Oct report.docx", `Prepared 12/10/2026\n\n${text}`, Date.UTC(2026, 0, 1));
  it("takes the date from the document, else from the file", () => {
    expect(doc.date).toBe("2026-10-12");
    expect(defaultDocOptions("x.pdf", text, Date.UTC(2026, 0, 1)).date).toBe("2026-01-01");
  });
  it("builds notes with the chosen author and blocks an invalid date", () => {
    const ok = buildDocItem("Oct report.docx", doc, ["Katraj"]);
    expect(ok.blocked).toBeUndefined();
    expect(ok.rows[0]).toMatchObject({ centre: "Katraj", sender: "Oct report", date: "2026-10-12" });
    const bad = buildDocItem("Oct report.docx", { ...doc, date: "" }, ["Katraj"]);
    expect(bad.blocked).toMatch(/report date/i);
    expect(bad.rows).toHaveLength(0);
  });
});

describe("unrecognised files", () => {
  it("does not echo a title line or account details back", () => {
    const msg = unrecognised(["FIRST HARBOR BANK - BUSINESS CHECKING ****7720"]);
    expect(msg).not.toMatch(/HARBOR|7720/);
    expect(msg).toMatch(/does not look like a list of column names/);
    expect(msg).toMatch(/Nothing was uploaded/);
  });
  it("still lists short column names so a near miss is easy to fix", () => {
    expect(unrecognised(["name", "colour"])).toMatch(/Columns found: name, colour/);
  });
  it("is what the Inbox shows for a statement-like file", () => {
    const r = buildItem("statement.csv", "FIRST HARBOR BANK ****7720\nDate,Description,Amount\n2026-10-01,Rent,-500", []);
    expect(r.ok).toBe(false);
  });
});

describe("recognised files", () => {
  it("accepts a scores sheet", () => {
    const r = buildItem("s.csv", "Centre,Child ID,Baseline,Endline\nKothrud,K1,1,2", []);
    expect(r.ok && r.item.kind).toBe("children");
  });
});
