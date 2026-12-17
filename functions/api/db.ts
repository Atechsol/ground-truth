import { centreId } from "../../shared/parse";
import type { RawData } from "../../shared/compute";
import type { IngestRequest, NoteView, Theme } from "../../shared/schemas";

/** D1 caps statement size, so rows go in as JSON chunks read with json_each (one bound parameter per chunk). */
const CHUNK = 250;
const chunks = <T,>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / CHUNK) }, (_, i) => xs.slice(i * CHUNK, (i + 1) * CHUNK));

async function noteId(sender: string, date: string, text: string) {
  const bytes = new TextEncoder().encode(`${sender}|${date}|${text}`);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function ingest(db: D1Database, req: IngestRequest) {
  const batchId = crypto.randomUUID();
  const stmts: D1PreparedStatement[] = [];

  const names = new Map<string, string>();
  for (const r of req.rows) if (r.centre) names.set(centreId(r.centre), r.centre);
  for (const [id, name] of names) {
    stmts.push(db.prepare("INSERT OR IGNORE INTO centres (id, name) VALUES (?1, ?2)").bind(id, name));
  }

  if (req.kind === "sessions") {
    for (const part of chunks(req.rows)) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO sessions (centre_id, date, status, present, batch_id)
             SELECT json_extract(value,'$.c'), json_extract(value,'$.d'), json_extract(value,'$.s'), json_extract(value,'$.p'), ?2
             FROM json_each(?1) WHERE true
             ON CONFLICT (centre_id, date) DO UPDATE SET
               status = excluded.status,
               present = excluded.present,
               batch_id = excluded.batch_id`,
          )
          .bind(JSON.stringify(part.map((r) => ({ c: centreId(r.centre), d: r.date, s: r.status, p: r.present }))), batchId),
      );
    }
  } else if (req.kind === "children") {
    for (const part of chunks(req.rows)) {
      // A new file with a blank score must not erase a score we already hold.
      stmts.push(
        db
          .prepare(
            `INSERT INTO children (centre_id, child_id, baseline, endline, batch_id)
             SELECT json_extract(value,'$.c'), json_extract(value,'$.i'), json_extract(value,'$.b'), json_extract(value,'$.e'), ?2
             FROM json_each(?1) WHERE true
             ON CONFLICT (centre_id, child_id) DO UPDATE SET
               baseline = COALESCE(excluded.baseline, children.baseline),
               endline = COALESCE(excluded.endline, children.endline),
               batch_id = excluded.batch_id`,
          )
          .bind(JSON.stringify(part.map((r) => ({ c: centreId(r.centre), i: r.childId, b: r.baseline, e: r.endline }))), batchId),
      );
    }
  } else {
    const prepared = await Promise.all(
      req.rows.map(async (r) => ({ id: await noteId(r.sender, r.date, r.text), c: r.centre ? centreId(r.centre) : null, d: r.date, s: r.sender, t: r.text })),
    );
    for (const part of chunks(prepared)) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO notes (id, centre_id, date, sender, text, batch_id)
             SELECT json_extract(value,'$.id'), json_extract(value,'$.c'), json_extract(value,'$.d'), json_extract(value,'$.s'), json_extract(value,'$.t'), ?2
             FROM json_each(?1) WHERE true
             ON CONFLICT (id) DO UPDATE SET centre_id = COALESCE(excluded.centre_id, notes.centre_id)`,
          )
          .bind(JSON.stringify(part), batchId),
      );
    }
  }

  stmts.push(
    db
      .prepare("INSERT INTO batches (id, kind, filename, rows_accepted, rows_skipped) VALUES (?1, ?2, ?3, ?4, ?5)")
      .bind(batchId, req.kind, req.filename, req.rows.length, req.skipped),
  );
  await db.batch(stmts);
  return { batchId, accepted: req.rows.length };
}

export async function loadRaw(db: D1Database): Promise<RawData> {
  const [c, s, k, n] = await db.batch([
    db.prepare("SELECT id, name FROM centres"),
    db.prepare("SELECT centre_id, status, present FROM sessions"),
    db.prepare("SELECT centre_id, baseline, endline FROM children"),
    db.prepare("SELECT centre_id, theme FROM notes"),
  ]);
  return {
    centres: c.results as RawData["centres"],
    sessions: (s.results as { centre_id: string; status: "held" | "cancelled"; present: number | null }[]).map((r) => ({ centreId: r.centre_id, status: r.status, present: r.present })),
    children: (k.results as { centre_id: string; baseline: number | null; endline: number | null }[]).map((r) => ({ centreId: r.centre_id, baseline: r.baseline, endline: r.endline })),
    notes: (n.results as { centre_id: string | null; theme: Theme | null }[]).map((r) => ({ centreId: r.centre_id, theme: r.theme })),
  };
}

export async function loadNotes(db: D1Database, limit = 300): Promise<NoteView[]> {
  const { results } = await db
    .prepare(
      `SELECT n.id, n.centre_id, c.name AS centre_name, n.date, n.sender, n.text, n.theme
       FROM notes n LEFT JOIN centres c ON c.id = n.centre_id
       ORDER BY n.date DESC, n.id LIMIT ?1`,
    )
    .bind(limit)
    .all<{ id: string; centre_id: string | null; centre_name: string | null; date: string; sender: string; text: string; theme: Theme | null }>();
  return results.map((r) => ({ id: r.id, centre: r.centre_id, centreName: r.centre_name, date: r.date, sender: r.sender, text: r.text, theme: r.theme }));
}

export async function loadUntagged(db: D1Database, limit: number) {
  const { results } = await db
    .prepare("SELECT id, text FROM notes WHERE theme IS NULL ORDER BY date DESC LIMIT ?1")
    .bind(limit)
    .all<{ id: string; text: string }>();
  return results;
}

export async function saveThemes(db: D1Database, updates: { id: string; theme: Theme; source: "rule" | "ai" }[]) {
  if (!updates.length) return;
  await db.batch(updates.map((u) => db.prepare("UPDATE notes SET theme = ?2, theme_source = ?3 WHERE id = ?1 AND theme IS NULL").bind(u.id, u.theme, u.source)));
}

export async function loadBatches(db: D1Database) {
  const { results } = await db
    .prepare("SELECT id, kind, filename, rows_accepted AS accepted, rows_skipped AS skipped, created_at AS createdAt FROM batches ORDER BY created_at DESC, rowid DESC LIMIT 8")
    .all<{ id: string; kind: string; filename: string; accepted: number; skipped: number; createdAt: string }>();
  return results;
}

export async function clearAll(db: D1Database) {
  await db.batch(["notes", "children", "sessions", "batches", "centres"].map((t) => db.prepare(`DELETE FROM ${t}`)));
}
