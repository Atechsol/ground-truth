import type { Programme } from "@shared/schemas";

const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 100)}%`);

interface Props {
  programme: Programme;
  onLedger: () => void;
  onNotes: () => void;
  onInbox: () => void;
  onAbout: () => void;
}

export function Hud({ programme, onLedger, onNotes, onInbox, onAbout }: Props) {
  const t = programme.totals;
  return (
    <div className="top">
      <div className="stack">
        <div className="chip" title="Sessions held against sessions planned">
          <svg viewBox="0 0 40 40" aria-hidden="true"><rect x="5" y="9" width="30" height="24" rx="4" fill="#ef86a8" stroke="#4a3426" strokeWidth="2.5" /><path d="M5 16h30" stroke="#4a3426" strokeWidth="2.5" /><rect x="11" y="4" width="4" height="8" rx="2" fill="#fff8e2" stroke="#4a3426" strokeWidth="2" /><rect x="25" y="4" width="4" height="8" rx="2" fill="#fff8e2" stroke="#4a3426" strokeWidth="2" /><path d="M13 25l5 5 9-9" stroke="#fff8e2" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <div><b>{t.sessionsPlanned ? `${t.sessionsHeld} / ${t.sessionsPlanned}` : "—"}</b><small>Did · sessions held</small></div>
        </div>
        <div className="chip" title="Children on enrolment records">
          <svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="13" r="7" fill="#e8a33a" stroke="#4a3426" strokeWidth="2.5" /><path d="M6 35c0-9 6-14 14-14s14 5 14 14z" fill="#5f9ea0" stroke="#4a3426" strokeWidth="2.5" strokeLinejoin="round" /></svg>
          <div><b>{t.enrolled || "—"}</b><small>Reached · children enrolled</small></div>
        </div>
        <div className="chip" title="Share of children with both scores who moved up at least one reading level">
          <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M6 34h28" stroke="#4a3426" strokeWidth="2.5" strokeLinecap="round" /><rect x="8" y="22" width="6" height="12" fill="#ef86a8" stroke="#4a3426" strokeWidth="2.5" /><rect x="17" y="15" width="6" height="19" fill="#e8a33a" stroke="#4a3426" strokeWidth="2.5" /><rect x="26" y="7" width="6" height="27" fill="#4f9d4f" stroke="#4a3426" strokeWidth="2.5" /></svg>
          <div><b>{t.moveRate === null ? "—" : `${pct(t.moveRate)}*`}</b><small>{t.withBothScores ? `Changed · *of ${t.withBothScores} with both scores` : "Changed · no scores yet"}</small></div>
        </div>
      </div>

      <div className="cover">
        <div className="row"><span>Data coverage</span><span>{t.enrolled ? `${t.withBothScores} / ${t.enrolled} children` : "no children yet"}</span></div>
        <div className="bar" role="progressbar" aria-label="Children with both scores" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((t.coverage ?? 0) * 100)}>
          <i style={{ width: `${Math.round((t.coverage ?? 0) * 100)}%` }} />
        </div>
        <small>
          {t.enrolled === 0 ? "Add data in the Inbox to see what your records can and cannot say."
            : t.missingScores > 0 ? `${t.missingScores} children have no endline score, so “changed” covers ${pct(t.coverage)} of the programme.`
            : "Every enrolled child has both scores."}
        </small>
      </div>

      <div className="tools">
        <button className="tool" type="button" onClick={onInbox} aria-label="Open the Inbox" title="Inbox: add data">
          <svg viewBox="0 0 32 32" fill="none" stroke="#4a3426" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M4 18l4-11h16l4 11v7a2 2 0 01-2 2H6a2 2 0 01-2-2z" fill="#fff8e2" /><path d="M4 18h7l1.5 3h7L21 18h7" /><path d="M16 4v8m0 0l-3-3m3 3l3-3" stroke="#e0603f" /></svg>
        </button>
        <button className="tool" type="button" onClick={onLedger} aria-label="Open claims ledger" title="Claims ledger">
          <svg viewBox="0 0 32 32" fill="none" stroke="#4a3426" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="5" width="20" height="23" rx="3" fill="#fff8e2" /><rect x="11" y="3" width="10" height="5" rx="2" fill="#ef86a8" /><path d="M11 16l3 3 6-6" /><path d="M11 23h10" /></svg>
        </button>
        <button className="tool" type="button" onClick={onNotes} aria-label="Open field notes" title="Field notes">
          <svg viewBox="0 0 32 32" fill="none" stroke="#4a3426" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 7a3 3 0 013-3h16a3 3 0 013 3v12a3 3 0 01-3 3H15l-6 6v-6H8a3 3 0 01-3-3z" fill="#fff8e2" /><path d="M11 10h10M11 15h6" /></svg>
        </button>
        <button className="tool" type="button" onClick={onAbout} aria-label="How to read this world" title="How to read this world">
          <svg viewBox="0 0 32 32" fill="none" stroke="#4a3426" strokeWidth="2.4" strokeLinecap="round"><circle cx="16" cy="16" r="11" fill="#fff8e2" /><path d="M16 15v7" /><circle cx="16" cy="10.5" r=".8" fill="#4a3426" /></svg>
        </button>
      </div>
    </div>
  );
}
