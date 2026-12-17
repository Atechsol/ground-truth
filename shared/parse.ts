import {
  ChildRow,
  IngestReport,
  NoteRow,
  SessionRow,
  type IngestKind,
} from "./schemas";

/* ---------- helpers ---------- */

export const centreId = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const cleanName = (s: string) => s.replace(/\s+/g, " ").trim();
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Small RFC-4180 style CSV reader. Handles quotes, CRLF, BOM, and comma, semicolon or tab delimiters. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delim = [",", ";", "\t"].sort(
    (a, b) => firstLine.split(b).length - firstLine.split(a).length,
  )[0];
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) out.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) out.push(row);
  return out;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function validIso(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Accepts ISO, day-first dates (India), "12 Sep 2026" and Excel serial numbers. Returns YYYY-MM-DD or null. */
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if (m) return validIso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})$/);
  if (m) return validIso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  m = s.match(/^(\d{1,2})[\s\-]([A-Za-z]{3})[a-z]*[\s\-,]*(\d{2}|\d{4})$/);
  if (m) {
    const mi = MONTHS.indexOf(m[2].toLowerCase());
    if (mi >= 0) return validIso(m[3].length === 2 ? 2000 + +m[3] : +m[3], mi + 1, +m[1]);
  }
  if (/^\d{5}$/.test(s)) {
    const dt = new Date(Date.UTC(1899, 11, 30) + +s * 86400000);
    return validIso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  return null;
}

type Parsed<T> = { ok: true; value: T } | { ok: false; reason: string };

const LEVEL_WORDS: [RegExp, number][] = [
  [/^(beginner|none|nil)$/, 0],
  [/^letters?|akshar/, 1],
  [/^words?/, 2],
  [/^sentences?/, 3],
  [/^paragraphs?/, 4],
  [/^(story|stories|fluent)/, 5],
];

/** Blank means "not recorded" (null), which is different from an invalid value. */
export function parseLevel(raw: string): Parsed<number | null> {
  const s = raw.trim().toLowerCase();
  if (s === "" || ["na", "n/a", "-", "null", "absent", "missing"].includes(s)) return { ok: true, value: null };
  if (/^\d+$/.test(s)) {
    const n = +s;
    return n >= 0 && n <= 5 ? { ok: true, value: n } : { ok: false, reason: `Level ${n} is outside 0 to 5` };
  }
  for (const [re, n] of LEVEL_WORDS) if (re.test(s)) return { ok: true, value: n };
  return { ok: false, reason: `Level "${raw.trim()}" is not recognised` };
}

function parseStatus(raw: string): Parsed<"held" | "cancelled"> {
  const s = raw.trim().toLowerCase();
  if (["held", "yes", "y", "1", "true", "done", "conducted", "completed"].includes(s)) return { ok: true, value: "held" };
  if (["cancelled", "canceled", "no", "n", "0", "false", "missed", "cancel", "not held"].includes(s)) return { ok: true, value: "cancelled" };
  return { ok: false, reason: `Status "${raw.trim()}" is not held or cancelled` };
}

/* ---------- column mapping ---------- */

const SYNONYMS = {
  centre: ["centre", "center", "centre name", "center name", "location", "site", "kendra", "branch"],
  date: ["date", "session date", "day", "session day"],
  status: ["status", "held", "session status", "conducted", "session held"],
  present: ["present", "attendance", "children present", "attended", "kids present", "count", "students present"],
  // Plain "name" is deliberately left out: a column of names is exactly what should not be uploaded.
  childId: ["child id", "child code", "childid", "student id", "id", "code", "student code", "child", "student", "pupil", "pupil id", "learner", "learner id"],
  baseline: ["baseline", "baseline level", "pre", "pre level", "start level", "level start"],
  endline: ["endline", "endline level", "post", "post level", "end level", "level end"],
} as const;
type Field = keyof typeof SYNONYMS;

const FIELDS: Record<IngestKind, { required: Field[]; optional: Field[] }> = {
  sessions: { required: ["centre", "date", "status"], optional: ["present"] },
  children: { required: ["centre", "childId", "baseline", "endline"], optional: [] },
  notes: { required: [], optional: [] },
};

function mapColumns(headers: string[], kind: IngestKind) {
  const normed = headers.map(norm);
  const index: Partial<Record<Field, number>> = {};
  const mapping: Record<string, string> = {};
  const { required, optional } = FIELDS[kind];
  for (const f of [...required, ...optional]) {
    const i = normed.findIndex((h, idx) => SYNONYMS[f].includes(h as never) && !Object.values(index).includes(idx));
    if (i >= 0) { index[f] = i; mapping[f] = headers[i].trim(); }
  }
  return { index, mapping, missing: required.filter((f) => index[f] === undefined) };
}

/** Guess which kind of spreadsheet this is from its header row. */
export function detectKind(headers: string[]): "sessions" | "children" | null {
  const h = headers.map(norm);
  const has = (f: Field) => h.some((x) => SYNONYMS[f].includes(x as never));
  if (has("baseline") || has("endline")) return "children";
  if (has("date")) return "sessions";
  return null;
}

/* ---------- spreadsheet parsers ---------- */

export interface Parsed2<T> { rows: T[]; report: IngestReport }

function blankReport(kind: IngestKind): IngestReport {
  return { kind, rowsRead: 0, accepted: 0, skipped: [], warnings: [] };
}

function prepare(kind: "sessions" | "children", text: string) {
  const report = blankReport(kind);
  const grid = parseCsv(text);
  if (grid.length < 2) {
    report.warnings.push("The file has no data rows. Check that the first row holds column names.");
    return { report, grid, index: null as null | Partial<Record<Field, number>> };
  }
  const { index, mapping, missing } = mapColumns(grid[0], kind);
  report.mapping = mapping;
  if (missing.length) {
    report.warnings.push(
      `Could not find a column for: ${missing.join(", ")}. Columns found: ${grid[0].map((h) => h.trim()).join(", ")}.`,
    );
    return { report, grid, index: null };
  }
  report.rowsRead = grid.length - 1;
  return { report, grid, index };
}

const cell = (r: string[], i: number | undefined) => (i === undefined ? "" : (r[i] ?? ""));

export function parseSessions(text: string): Parsed2<SessionRow> {
  const { report, grid, index } = prepare("sessions", text);
  const rows = new Map<string, SessionRow>();
  if (!index) return { rows: [], report };
  let dupes = 0;
  grid.slice(1).forEach((r, n) => {
    const line = n + 2;
    const date = parseDate(cell(r, index.date));
    if (!date) return report.skipped.push({ row: line, reason: `Date "${cell(r, index.date).trim()}" could not be read` });
    const status = parseStatus(cell(r, index.status));
    if (!status.ok) return report.skipped.push({ row: line, reason: status.reason });
    const presentRaw = cell(r, index.present).trim();
    let present: number | null = null;
    if (presentRaw !== "") {
      if (!/^\d+$/.test(presentRaw)) return report.skipped.push({ row: line, reason: `Attendance "${presentRaw}" is not a whole number` });
      present = status.value === "held" ? +presentRaw : null;
    }
    const parsed = SessionRow.safeParse({ centre: cleanName(cell(r, index.centre)), date, status: status.value, present });
    if (!parsed.success) return report.skipped.push({ row: line, reason: parsed.error.issues[0].message });
    const key = `${centreId(parsed.data.centre)}|${parsed.data.date}`;
    if (rows.has(key)) dupes++;
    rows.set(key, parsed.data);
  });
  if (dupes) report.warnings.push(`${dupes} duplicate session rows (same centre and date). The last one was kept.`);
  if (index.present === undefined) report.warnings.push("No attendance column found, so attendance will show as not recorded.");
  report.accepted = rows.size;
  return { rows: [...rows.values()], report };
}

export function parseChildren(text: string): Parsed2<ChildRow> {
  const { report, grid, index } = prepare("children", text);
  const rows = new Map<string, ChildRow>();
  if (!index) return { rows: [], report };
  let dupes = 0;
  let nameLike = 0;
  grid.slice(1).forEach((r, n) => {
    const line = n + 2;
    const b = parseLevel(cell(r, index.baseline));
    if (!b.ok) return report.skipped.push({ row: line, reason: `Baseline: ${b.reason}` });
    const e = parseLevel(cell(r, index.endline));
    if (!e.ok) return report.skipped.push({ row: line, reason: `Endline: ${e.reason}` });
    const childId = cleanName(cell(r, index.childId));
    const parsed = ChildRow.safeParse({ centre: cleanName(cell(r, index.centre)), childId, baseline: b.value, endline: e.value });
    if (!parsed.success) return report.skipped.push({ row: line, reason: parsed.error.issues[0].message });
    if (/^[A-Za-z]+( [A-Za-z]+)+$/.test(childId)) nameLike++;
    const key = `${centreId(parsed.data.centre)}|${parsed.data.childId.toLowerCase()}`;
    if (rows.has(key)) dupes++;
    rows.set(key, parsed.data);
  });
  if (dupes) report.warnings.push(`${dupes} duplicate child IDs within a centre. The last row was kept.`);
  if (nameLike) report.warnings.push(`${nameLike} child IDs look like full names. Use a code instead so no one can be identified.`);
  const noEnd = [...rows.values()].filter((c) => c.endline === null).length;
  if (noEnd) report.warnings.push(`${noEnd} children have no endline score. Their change will be shown as unknown.`);
  report.accepted = rows.size;
  return { rows: [...rows.values()], report };
}

/* ---------- WhatsApp export ---------- */

const WA_HEADER =
  /^[‎‏]?\[?(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}),?\s+\d{1,2}[:.]\d{2}(?::\d{2})?\s*(?:[APap]\.?[Mm]\.?)?\]?\s*(?:-\s*)?(.*)$/;
const WA_SYSTEM =
  /end-to-end encrypted|created (this )?group|\badded\b|\bjoined\b|\bleft$|changed (the|this)|<media omitted>|image omitted|video omitted|document omitted|deleted this message|this message was deleted|security code changed/i;

export interface WhatsAppResult extends Parsed2<NoteRow> {
  senders: { sender: string; count: number; centre: string | null }[];
}

/**
 * Parses an exported WhatsApp chat (Android or iOS format).
 * A message is linked to a centre when its text names one; otherwise through `senderCentres`.
 */
export function parseWhatsApp(
  text: string,
  centres: string[],
  senderCentres: Record<string, string> = {},
): WhatsAppResult {
  const report = blankReport("notes");
  type Raw = { date: string | null; dateRaw: string; sender: string; body: string; line: number };
  const msgs: Raw[] = [];
  let system = 0;
  let last: Raw | null = null;
  text.replace(/^﻿/, "").split(/\r?\n/).forEach((ln, i) => {
    const h = ln.match(WA_HEADER);
    if (h) {
      const rest = h[2];
      const c = rest.indexOf(": ");
      if (c < 0 || WA_SYSTEM.test(rest)) { system++; last = null; return; }
      last = { dateRaw: h[1], date: parseDate(h[1]), sender: rest.slice(0, c).trim(), body: rest.slice(c + 2), line: i + 1 };
      msgs.push(last);
    } else if (last && ln.trim()) last.body += "\n" + ln.trim();
  });
  report.rowsRead = msgs.length;
  const rows: NoteRow[] = [];
  const unlinked = new Set<string>();
  for (const m of msgs) {
    if (!m.date) { report.skipped.push({ row: m.line, reason: `Date "${m.dateRaw}" could not be read` }); continue; }
    const body = m.body.trim();
    if (WA_SYSTEM.test(body)) { system++; continue; }
    const named = centres.find((c) => new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(body));
    const centre = named ?? senderCentres[m.sender] ?? null;
    if (!centre) unlinked.add(m.sender);
    const parsed = NoteRow.safeParse({ centre, date: m.date, sender: m.sender, text: body });
    if (!parsed.success) { report.skipped.push({ row: m.line, reason: parsed.error.issues[0].message }); continue; }
    rows.push(parsed.data);
  }
  const bySender = new Map<string, { count: number; centre: string | null }>();
  for (const r of rows) {
    const s = bySender.get(r.sender) ?? { count: 0, centre: senderCentres[r.sender] ?? null };
    s.count++;
    bySender.set(r.sender, s);
  }
  const noCentre = rows.filter((r) => !r.centre).length;
  if (system) report.warnings.push(`${system} system or media lines were ignored.`);
  if (noCentre) report.warnings.push(`${noCentre} messages are not linked to a centre. Assign each sender to a centre below, or they will show as unassigned.`);
  if (!msgs.length) report.warnings.push("No WhatsApp messages found. Use Export chat (without media) in WhatsApp and drop the .txt file.");
  report.accepted = rows.length;
  return { rows, report, senders: [...bySender].map(([sender, v]) => ({ sender, ...v })) };
}
