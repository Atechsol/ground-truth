import { z } from "zod";
import { detectKind, parseChildren, parseCsv, parseSessions, parseWhatsApp } from "@shared/parse";
import { IngestRequest, type IngestKind, type IngestReport } from "@shared/schemas";

/** Browser-side checks that run before anything is parsed. */
export const FileMeta = z.object({
  name: z.string().min(1),
  size: z.number().max(2 * 1024 * 1024, "That file is larger than 2 MB. Split it into smaller files."),
}).refine((f) => /\.(csv|tsv|txt)$/i.test(f.name), "Use a .csv or .txt file (WhatsApp: Export chat, without media).");
export const PastedText = z.string().trim().min(1, "Paste some rows or a chat first.").max(2 * 1024 * 1024, "That is more than 2 MB. Split it up.");

export interface TrayItem {
  id: string;
  filename: string;
  text: string;
  kind: IngestKind;
  rows: unknown[];
  report: IngestReport;
  senders: { sender: string; count: number; centre: string | null }[];
  senderCentres: Record<string, string>;
  status: "ready" | "saving" | "saved" | "error";
  error?: string;
  /** Message from the zod check that stops saving, if any. */
  blocked?: string;
}

const WA_LINE = /^[‎‏]?\[?\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4},?\s+\d{1,2}[:.]\d{2}/;
export const looksLikeWhatsApp = (text: string) =>
  text.split(/\r?\n/).slice(0, 30).filter((l) => WA_LINE.test(l)).length >= 2;

let counter = 0;

export function buildItem(
  filename: string,
  text: string,
  knownCentres: string[],
  senderCentres: Record<string, string> = {},
  id = `item-${++counter}`,
): { ok: true; item: TrayItem } | { ok: false; error: string } {
  let kind: IngestKind | null = null;
  if (looksLikeWhatsApp(text)) kind = "notes";
  else {
    const grid = parseCsv(text);
    kind = grid.length ? detectKind(grid[0]) : null;
    if (!kind) {
      return {
        ok: false,
        error: grid.length
          ? `Could not tell what this is. Columns found: ${grid[0].map((h) => h.trim()).join(", ")}. Expected a sessions sheet (centre, date, held) or a scores sheet (centre, child ID, baseline, endline).`
          : "The file is empty.",
      };
    }
  }

  let rows: unknown[] = [];
  let report: IngestReport;
  let senders: TrayItem["senders"] = [];
  if (kind === "sessions") ({ rows, report } = parseSessions(text));
  else if (kind === "children") ({ rows, report } = parseChildren(text));
  else ({ rows, report, senders } = parseWhatsApp(text, knownCentres, senderCentres));

  const item: TrayItem = { id, filename, text, kind, rows, report, senders, senderCentres, status: "ready" };
  item.blocked = validate(item);
  return { ok: true, item };
}

/** Runs the same zod schema the server uses, so nothing the API would reject can be sent. */
export function validate(item: Pick<TrayItem, "kind" | "filename" | "rows" | "report">): string | undefined {
  if (item.rows.length === 0) return item.report.warnings[0] ?? "No usable rows were found.";
  const r = IngestRequest.safeParse({ kind: item.kind, filename: item.filename, skipped: item.report.skipped.length, rows: item.rows });
  return r.success ? undefined : `${r.error.issues[0].path.join(".")}: ${r.error.issues[0].message}`;
}

export function toRequest(item: TrayItem) {
  return { kind: item.kind, filename: item.filename, skipped: item.report.skipped.length, rows: item.rows };
}

export const centresIn = (item: TrayItem): string[] => {
  const names = new Set<string>();
  for (const r of item.rows as { centre?: string | null }[]) if (r.centre) names.add(r.centre);
  return [...names];
};
