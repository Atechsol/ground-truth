import type { CentreStats, NoteView, Programme } from "@shared/schemas";

const pct = (x: number) => `${Math.round(x * 100)}%`;
const HEALTH_TEXT = { good: "On track", watch: "Needs a look", gap: "Gaps in data or delivery" } as const;

function Meter({ value, color }: { value: number | null; color: string }) {
  return <div className="bar"><i style={{ width: `${Math.round((value ?? 0) * 100)}%`, background: color }} /></div>;
}

/** Plain-language gaps, computed from the numbers. */
export function gapsFor(c: CentreStats): string[] {
  const g: string[] = [];
  if (c.enrolled === 0) g.push("No child records for this centre yet.");
  if (c.missingScores > 0 && c.enrolled > 0) g.push(`${c.missingScores} of ${c.enrolled} children (${pct(c.missingScores / c.enrolled)}) have no endline score, so their change is unknown.`);
  if (c.sessionsPlanned === 0) g.push("No session logs for this centre yet.");
  else if (c.delivery !== null && c.delivery < 0.9) g.push(`Only ${c.sessionsHeld} of ${c.sessionsPlanned} planned sessions ran. Reading change here reflects less teaching time.`);
  if (c.sessionsWithoutAttendance > 0) g.push(`${c.sessionsWithoutAttendance} held ${c.sessionsWithoutAttendance === 1 ? "session has" : "sessions have"} no attendance recorded, so average attendance may be off.`);
  g.push("No comparison group, so no way to separate the programme from normal progress at school.");
  return g;
}

/** Questions for the team, derived from the gaps. They never state a cause. */
export function questionsFor(c: CentreStats, p: Programme): string[] {
  const q: string[] = [];
  if (c.missingScores > 0) q.push(`${c.missingScores} children have no endline score. Who can test them this week?`);
  if (c.delivery !== null && c.delivery < 0.9) q.push(`${c.sessionsPlanned - c.sessionsHeld} sessions did not run. What stopped them, and is it fixable?`);
  if (c.sessionsWithoutAttendance > 0) q.push("Some attendance is missing. Who can enter it from the paper sheets?");
  if (c.moveRate !== null && p.totals.moveRate !== null && p.totals.moveRate - c.moveRate >= 0.1) q.push("Results here trail the programme. Ask the facilitator what is different before deciding why.");
  if (c.moveRate !== null && p.totals.moveRate !== null && c.moveRate - p.totals.moveRate >= 0.1) q.push("Results here lead the programme. What is different here that other centres could try?");
  if (!q.length) q.push("No gaps flagged. What is working here that is worth writing down?");
  return q.slice(0, 3);
}

export function CentreCard({ centre: c, programme: p, notes, onClose }: { centre: CentreStats; programme: Programme; notes: NoteView[]; onClose: () => void }) {
  const mine = notes.filter((n) => n.centre === c.id && n.theme !== "Chatter");
  const themes = Object.entries(c.notes.byTheme).filter(([t]) => t !== "Chatter");
  const t = p.totals;
  const diff = c.moveRate !== null && t.moveRate !== null ? c.moveRate - t.moveRate : null;
  return (
    <section className="card" aria-live="polite" aria-label={`${c.name} details`}>
      <button className="x" type="button" aria-label="Close details" onClick={onClose}>✕</button>
      <h2>{c.name}</h2>
      <div className="sub"><span className={`dot h-${c.health} inline`} />{HEALTH_TEXT[c.health]}</div>

      <div className="layer">
        <div className="k"><span>Did</span><b>{c.sessionsPlanned ? `${c.sessionsHeld} / ${c.sessionsPlanned}` : "no data"}</b></div>
        <Meter value={c.delivery} color="var(--teal)" />
        <p>{c.delivery !== null ? `Sessions held (${pct(c.delivery)}).` : "No session logs yet."}{t.sessionsPlanned ? ` Programme: ${pct(t.sessionsHeld / t.sessionsPlanned)}.` : ""}</p>
      </div>
      <div className="layer">
        <div className="k"><span>Reached</span><b>{c.enrolled || "no data"}</b></div>
        <Meter value={c.attendance} color="var(--pink)" />
        <p>{c.attendance !== null ? `Enrolled. Average attendance on session days: ${pct(c.attendance)}.` : "Enrolled. Attendance has not been recorded."}</p>
      </div>
      <div className="layer">
        <div className="k"><span>Changed</span><b>{c.withBothScores ? `${c.movedUp} of ${c.withBothScores}` : "no data"}</b></div>
        <Meter value={c.moveRate} color="var(--good)" />
        <p>
          {c.moveRate === null ? "No child has both a baseline and an endline score yet."
            : `${pct(c.moveRate)} of tested children moved up a level${diff === null || Math.abs(diff) < 0.02 ? "." : `, ${Math.round(Math.abs(diff) * 100)} points ${diff > 0 ? "above" : "below"} the programme (${pct(t.moveRate!)}).`}`}
        </p>
      </div>

      <h3 className="h3">What we can’t see</h3>
      {gapsFor(c).map((g, i) => <p className="gap" key={i}>{g}</p>)}

      <h3 className="h3">From field notes <span className="theme">hypotheses, not causes</span></h3>
      {mine.length === 0 ? <p className="gap">No field notes about this centre yet.</p> : (
        <>
          <div>{themes.map(([th, n]) => <span className="theme" key={th}>{th} · {n}</span>)}</div>
          {mine.map((n) => <div className="note" key={n.id}><em>{n.date} · {n.sender}{n.theme && <span className="theme">{n.theme}</span>}</em>{n.text}</div>)}
        </>
      )}

      <h3 className="h3">Questions for this week</h3>
      <div className="q"><b>Ask the team</b>{questionsFor(c, p).map((q, i) => <p key={i}>{q}</p>)}</div>
    </section>
  );
}
