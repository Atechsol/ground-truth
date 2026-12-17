/**
 * Demo data for the guided tour. It is built in the browser from the made-up sample files with the
 * same parsers and calculations as the real app, and it is never sent to the server.
 */
import { computeClaims, computeProgramme, type RawData } from "@shared/compute";
import { centreId, parseChildren, parseSessions, parseWhatsApp } from "@shared/parse";
import { SAMPLE_FILES, SAMPLE_SENDERS } from "@shared/sample";
import type { ChildRow, NoteView, SessionRow } from "@shared/schemas";
import { keywordTheme } from "../../functions/api/tagger";
import type { Summary } from "../api";

const NAMES = ["Kothrud", "Hadapsar", "Yerwada", "Katraj", "Wanowrie"];
const file = (name: string) => SAMPLE_FILES.find((f) => f.name === name)!.text;

function build(withFollowUp: boolean): Summary {
  const sessions: SessionRow[] = parseSessions(file("sessions.csv")).rows;
  const kids = new Map<string, ChildRow>();
  const add = (rows: ChildRow[]) => {
    for (const r of rows) {
      const key = `${centreId(r.centre)}|${r.childId}`;
      const old = kids.get(key);
      // A blank score in a later file never erases an existing one, as on the server.
      kids.set(key, { ...r, baseline: r.baseline ?? old?.baseline ?? null, endline: r.endline ?? old?.endline ?? null });
    }
  };
  add(parseChildren(file("children-scores.csv")).rows);
  if (withFollowUp) add(parseChildren(file("katraj-endline-followup.csv")).rows);

  const notes: NoteView[] = parseWhatsApp(file("facilitators-whatsapp.txt"), NAMES, SAMPLE_SENDERS).rows.map((n, i) => ({
    id: `demo-${i}`,
    centre: n.centre ? centreId(n.centre) : null,
    centreName: n.centre,
    date: n.date,
    sender: n.sender,
    text: n.text,
    theme: keywordTheme(n.text),
  }));

  const raw: RawData = {
    centres: NAMES.map((n) => ({ id: centreId(n), name: n })),
    sessions: sessions.map((s) => ({ centreId: centreId(s.centre), status: s.status, present: s.present })),
    children: [...kids.values()].map((k) => ({ centreId: centreId(k.centre), baseline: k.baseline, endline: k.endline })),
    notes: notes.map((n) => ({ centreId: n.centre, theme: n.theme })),
  };
  const programme = computeProgramme(raw);
  return { programme, claims: computeClaims(programme), notes, batches: [], untagged: 0, aiEnabled: false };
}

export const demoBefore = (): Summary => build(false);
export const demoAfter = (): Summary => build(true);
