import { parseDate } from "./parse";
import { NoteRow, type IngestReport } from "./schemas";

/* ---------- Word (.docx) XML ---------- */

export interface DocContent {
  /** Paragraphs outside tables, separated by blank lines. Lines inside a paragraph are separated by single newlines. */
  text: string;
  /** Each table as rows of cell text. */
  tables: string[][][];
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });

const P = /<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g;
const RUN = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>/g;
const paraText = (inner: string) =>
  decode([...inner.matchAll(RUN)].map((m) => (m[1] !== undefined ? m[1] : " ")).join("")).replace(/\s+/g, " ").trim();

/** Reads word/document.xml. Nested tables are not supported; their text is read as part of the outer cell. */
export function parseDocxXml(xml: string): DocContent {
  const tables: string[][][] = [];
  const body = xml.replace(/<w:tbl>[\s\S]*?<\/w:tbl>/g, (tbl) => {
    const rows = [...tbl.matchAll(/<w:tr(?:\s[^>]*)?>([\s\S]*?)<\/w:tr>/g)].map((tr) =>
      [...tr[1].matchAll(/<w:tc(?:\s[^>]*)?>([\s\S]*?)<\/w:tc>/g)].map((tc) =>
        [...tc[1].matchAll(P)].map((p) => paraText(p[1])).filter(Boolean).join(" "),
      ),
    );
    if (rows.length) tables.push(rows);
    return "";
  });
  const paras = [...body.matchAll(P)].map((p) => paraText(p[1])).filter(Boolean);
  return { text: paras.join("\n\n"), tables };
}

/** Rebuilds a table as CSV text so it can go through the same parsers as an uploaded sheet. */
export function tableToCsv(rows: string[][]): string {
  const q = (c: string) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
  return rows.map((r) => r.map(q).join(",")).join("\n");
}

/* ---------- Text to field notes ---------- */

const LONG_MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** First date in the first part of the text: ISO, day-first numeric, "12 Sep 2026" or "September 12, 2026". */
export function findDate(text: string): string | null {
  const head = text.slice(0, 3000);
  const candidates: { at: number; value: string | null }[] = [];
  for (const m of head.matchAll(/\b(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{1,2}\s+[A-Za-z]{3,9}\.?,?\s+\d{4})\b/g)) {
    candidates.push({ at: m.index ?? 0, value: parseDate(m[1].replace(/\.,/, "").replace(/,/g, "")) });
  }
  for (const m of head.matchAll(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/g)) {
    const mi = LONG_MONTHS.findIndex((x) => x.startsWith(m[1].toLowerCase().slice(0, 3)) && m[1].length >= 3);
    if (mi >= 0) candidates.push({ at: m.index ?? 0, value: parseDate(`${m[2]} ${LONG_MONTHS[mi].slice(0, 3)} ${m[3]}`) });
  }
  return candidates.filter((c) => c.value).sort((a, b) => a.at - b.at)[0]?.value ?? null;
}

const BULLET = /^[•●▪·*\-–—]+\s*/;
const GENERIC = new Set(["centre", "center", "report", "update", "updates", "notes", "field", "weekly", "monthly", "summary", "session", "sessions", "programme", "program", "the", "of", "for", "and", "week", "month", "visit"]);
const PAGE_MARK = /^(page\s*)?\d+(\s*(of|\/)\s*\d+)?$/i;
const MIN_LENGTH = 25;
const CHUNK_LENGTH = 900;
export const MAX_DOC_NOTES = 1000;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const namedIn = (text: string, centres: string[]) => centres.find((c) => new RegExp(`\\b${esc(c)}\\b`, "i").test(text)) ?? null;

/** A short line that only names a centre (plus words like "report" or a date) sets the centre for what follows. */
function headingCentre(line: string, centres: string[]): string | null {
  if (line.length > 60 || /[.!?]$/.test(line)) return null;
  const centre = namedIn(line, centres);
  if (!centre) return null;
  const own = new Set(centre.toLowerCase().split(/\s+/));
  const rest = line.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((t) => t && !own.has(t) && !GENERIC.has(t));
  return rest.length <= 1 ? centre : null;
}

function chunkSentences(text: string): string[] {
  if (text.length <= CHUNK_LENGTH) return [text];
  const out: string[] = [];
  let cur = "";
  for (const s of text.split(/(?<=[.!?])\s+/)) {
    if (cur && cur.length + s.length + 1 > CHUNK_LENGTH) { out.push(cur); cur = ""; }
    cur = cur ? `${cur} ${s}` : s;
    while (cur.length > CHUNK_LENGTH) { out.push(cur.slice(0, CHUNK_LENGTH)); cur = cur.slice(CHUNK_LENGTH); }
  }
  if (cur) out.push(cur);
  return out;
}

export interface DocNoteOptions {
  centres: string[];
  /** Centre used for paragraphs that name no centre and follow no centre heading. */
  defaultCentre: string | null;
  date: string;
  author: string;
}

/**
 * Turns report text into one note per paragraph. A paragraph is linked to a centre when it names one,
 * otherwise to the latest centre heading above it, otherwise to the default centre, otherwise left unassigned.
 */
export function textToNotes(text: string, o: DocNoteOptions): { rows: NoteRow[]; report: IngestReport } {
  const report: IngestReport = { kind: "notes", rowsRead: 0, accepted: 0, skipped: [], warnings: [] };
  const rows: NoteRow[] = [];
  let current: string | null = null;
  let short = 0;
  let truncated = false;

  for (const block of text.replace(/\r/g, "").split(/\n{2,}/)) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    report.rowsRead++;
    const joined = lines.join(" ").replace(/\s+/g, " ").replace(BULLET, "").trim();
    if (lines.length === 1) {
      const heading = headingCentre(joined, o.centres);
      if (heading) { current = heading; continue; }
      // Any other short title starts a new section. Forget the centre rather than risk crediting the wrong one.
      if (joined.length <= 60 && !/[.!?:,]$/.test(joined) && !PAGE_MARK.test(joined) && /\p{L}{2}/u.test(joined) && !namedIn(joined, o.centres)) {
        current = null;
        short++;
        continue;
      }
    }
    if (joined.length < MIN_LENGTH) { short++; continue; }
    for (const chunk of chunkSentences(joined)) {
      if (rows.length >= MAX_DOC_NOTES) { truncated = true; break; }
      const parsed = NoteRow.safeParse({ centre: namedIn(chunk, o.centres) ?? current ?? o.defaultCentre, date: o.date, sender: o.author, text: chunk });
      if (parsed.success) rows.push(parsed.data);
      else report.skipped.push({ row: report.rowsRead, reason: parsed.error.issues[0].message });
    }
  }

  report.accepted = rows.length;
  if (short) report.warnings.push(`${short} short lines (headings, page numbers) were ignored.`);
  if (truncated) report.warnings.push(`Only the first ${MAX_DOC_NOTES} paragraphs were kept. Split the document to add the rest.`);
  const unlinked = rows.filter((r) => !r.centre).length;
  if (unlinked) report.warnings.push(`${unlinked} paragraphs are not linked to a centre. Pick a default centre below, or they will show as unassigned.`);
  if (!rows.length) report.warnings.push("No usable paragraphs were found in this document.");
  return { rows, report };
}
