import { describe, expect, it } from "vitest";
import { buildItem, unrecognised } from "./ingest";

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
