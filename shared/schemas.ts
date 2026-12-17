import { z } from "zod";

/** Reading levels used across the programme. 0 = cannot yet read letters. */
export const LEVEL_LABELS = ["Beginner", "Letters", "Words", "Sentences", "Paragraph", "Story"] as const;

/** Fixed theme list so AI output can only pick from known values. */
export const THEMES = [
  "Facilitator cover",
  "Venue access",
  "School exams",
  "Parents",
  "Materials",
  "Missing data",
  "Chatter",
  "Other",
] as const;
export type Theme = (typeof THEMES)[number];

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");
const centreName = z.string().trim().min(1, "Centre is empty").max(60);
const level = z.number().int().min(0).max(5);

export const SessionRow = z.object({
  centre: centreName,
  date: isoDate,
  status: z.enum(["held", "cancelled"]),
  present: z.number().int().min(0).max(500).nullable(),
});
export type SessionRow = z.infer<typeof SessionRow>;

export const ChildRow = z.object({
  centre: centreName,
  childId: z.string().trim().min(1, "Child ID is empty").max(40),
  baseline: level.nullable(),
  endline: level.nullable(),
});
export type ChildRow = z.infer<typeof ChildRow>;

export const NoteRow = z.object({
  centre: centreName.nullable(),
  date: isoDate,
  sender: z.string().trim().min(1).max(60),
  text: z.string().trim().min(1).max(1000),
});
export type NoteRow = z.infer<typeof NoteRow>;

export const MAX_ROWS = 5000;
const rows = <T extends z.ZodType>(row: T) => z.array(row).min(1, "No rows to add").max(MAX_ROWS);
const filename = z.string().trim().max(120).default("pasted");
/** How many rows the browser skipped, kept only for the import history. */
const skipped = z.number().int().min(0).max(1_000_000).default(0);

/** Body of POST /api/ingest. The server re-validates everything the browser parsed. */
export const IngestRequest = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("sessions"), filename, skipped, rows: rows(SessionRow) }),
  z.object({ kind: z.literal("children"), filename, skipped, rows: rows(ChildRow) }),
  z.object({ kind: z.literal("notes"), filename, skipped, rows: rows(NoteRow) }),
]);
export type IngestRequest = z.infer<typeof IngestRequest>;
export type IngestKind = IngestRequest["kind"];

/** What the Inbox shows before anything is saved. */
export interface IngestReport {
  kind: IngestKind;
  rowsRead: number;
  accepted: number;
  skipped: { row: number; reason: string }[];
  warnings: string[];
  /** Which spreadsheet column was matched to which field, for the user to check. */
  mapping?: Record<string, string>;
}

export const TagRequest = z.object({ limit: z.number().int().min(1).max(200).default(60) });

// ---- Shapes returned by the API (plain interfaces: the server builds them, the UI reads them) ----

export type Health = "good" | "watch" | "gap";

export interface CentreStats {
  id: string;
  name: string;
  sessionsPlanned: number;
  sessionsHeld: number;
  enrolled: number;
  /** Average attendance on held sessions as a 0..1 share of enrolled, or null when not recorded. */
  attendance: number | null;
  /** Held sessions with no attendance figure recorded. */
  sessionsWithoutAttendance: number;
  withBothScores: number;
  movedUp: number;
  /** Children without both scores. Their change is unknown. */
  missingScores: number;
  delivery: number | null;
  coverage: number | null;
  moveRate: number | null;
  health: Health;
  notes: { total: number; byTheme: Partial<Record<Theme, number>> };
}

export interface Programme {
  centres: CentreStats[];
  totals: {
    sessionsPlanned: number;
    sessionsHeld: number;
    enrolled: number;
    withBothScores: number;
    movedUp: number;
    missingScores: number;
    coverage: number | null;
    moveRate: number | null;
    attendance: number | null;
  };
  isEmpty: boolean;
}

export type ClaimStatus = "supported" | "weak" | "cannot-say";
export interface Claim {
  id: string;
  status: ClaimStatus;
  claim: string;
  evidence: string;
}

export interface NoteView {
  id: string;
  centre: string | null;
  centreName: string | null;
  date: string;
  sender: string;
  text: string;
  theme: Theme | null;
}
