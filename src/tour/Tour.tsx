import { useEffect, useMemo, useState, type ReactNode, type RefObject } from "react";
import type { Summary } from "../api";
import type { WorldScene } from "../world/scene";
import { demoAfter, demoBefore } from "./demo";

const pct = (x: number | null) => (x === null ? "unknown" : `${Math.round(x * 100)}%`);

export interface TourProps {
  step: number;
  demo: Summary;
  sceneRef: RefObject<WorldScene | null>;
  bubbleRef: RefObject<HTMLDivElement | null>;
  onStep: (n: number) => void;
  onSelect: (id: string | null) => void;
  onAddFollowUp: () => void;
  onExit: (startOwn: boolean) => void;
}

export const TOUR_STEPS = 7;

/** Pip the guide: a speech bubble that follows the 3D character while it walks the real scene. */
export function Tour({ step, demo, sceneRef, bubbleRef, onStep, onSelect, onAddFollowUp, onExit }: TourProps) {
  const t = demo.programme.totals;
  const after = useMemo(() => demoAfter().programme.totals, []);
  const before = useMemo(() => demoBefore().programme.totals, []);
  const [added, setAdded] = useState(false);
  const worst = demo.programme.centres.find((c) => c.id === "katraj") ?? demo.programme.centres[0];

  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    s.guideShow(true);
    s.guideWave(step === 0 || step === TOUR_STEPS - 1);
    if (step === 0) { onSelect(null); s.guideGoto("inbox", true); }
    else if (step === 3) { onSelect(worst.id); s.guideGoto({ centre: worst.id }); }
    else { onSelect(null); s.guideGoto("inbox"); }
  }, [step, sceneRef, onSelect, worst.id]);

  const steps: { title: string; body: ReactNode }[] = [
    { title: "Hi, I’m Pip!", body: <>I’ll show you how Ground Truth works in about two minutes, using made-up data for an imaginary reading programme in Pune. Nothing in the tour is saved.</> },
    { title: "Every building is a centre", body: <>Each building is one reading centre. The children at the desks are the children enrolled. A <b>✕ tile</b> on the floor means about five children have <b>no endline score</b>. The pin above shows how far we can trust that centre’s numbers: green, amber or red.</> },
    {
      title: "Did, Reached, Changed",
      body: <>Top left: <b>{t.sessionsHeld} of {t.sessionsPlanned}</b> sessions held, <b>{t.enrolled}</b> children reached, and <b>{pct(t.moveRate)}</b> moved up a reading level. That last figure covers only the <b>{t.withBothScores}</b> children with both scores. <b>{t.missingScores}</b> have no endline score, so we say so, and we never count a missing score as zero.</>,
    },
    { title: `Let’s visit ${worst.name}`, body: <>The pin is set by fixed, visible rules, not by AI: sessions held against planned, and children with both scores. Tap any building later to see its gaps, its WhatsApp notes and a question for the team.</> },
    {
      title: "The claims ledger",
      body: (
        <>
          Before a funder report, the ledger grades what you may claim:
          <ul className="tour-claims">
            {demo.claims.slice(0, 4).map((c) => <li key={c.id}><span className={`pill ${c.status === "supported" ? "s" : c.status === "weak" ? "w" : "n"}`}>{c.status === "cannot-say" ? "Can’t say" : c.status === "weak" ? "Weak" : "Supported"}</span> {c.claim}</li>)}
          </ul>
          It never says the programme <i>caused</i> the gains, because there is no comparison group.
        </>
      ),
    },
    {
      title: "Now feed it data",
      body: added ? (
        <>Data coverage went from <b>{pct(before.coverage)}</b> to <b>{pct(after.coverage)}</b>. The couriers carried the new scores to Katraj and the claims were graded again. Better data changes what you can say. That is the point.</>
      ) : (
        <>One person drops files in the <b>Inbox</b>: sessions, child scores, a WhatsApp export, even a PDF or Word report. Field staff keep using WhatsApp as they do today. Want to see a follow-up file with 12 missing Katraj scores arrive?</>
      ),
    },
    { title: "Your turn", body: <>That’s the idea. The live map is empty, so you can drop in your own made-up files. The project has ready-made ones in its <code>samples</code> folder.</> },
  ];
  const cur = steps[Math.min(step, steps.length - 1)];
  const last = TOUR_STEPS - 1;

  return (
    <div className="tour-layer">
      <div className="tour-bubble" ref={bubbleRef} role="dialog" aria-live="polite" aria-label="Tour guide">
        <button className="x sm" type="button" aria-label="Skip the tour" onClick={() => onExit(false)}>✕</button>
        <small className="tour-count">{step === 0 ? "Pip · your guide" : `Step ${step} of ${last - 1}`}</small>
        <h3>{cur.title}</h3>
        <div className="tour-body">{cur.body}</div>
        <div className="row-actions">
          {step === 0 && (<><button className="btn" type="button" onClick={() => onStep(1)}>Show me</button><button className="btn ghost" type="button" onClick={() => onExit(false)}>No thanks</button></>)}
          {step > 0 && step < last && step !== 5 && (<button className="btn" type="button" onClick={() => onStep(step + 1)}>Next</button>)}
          {step === 5 && !added && (<button className="btn" type="button" onClick={() => { setAdded(true); onAddFollowUp(); }}>Add the Katraj file</button>)}
          {step === 5 && added && (<button className="btn" type="button" onClick={() => onStep(last)}>Next</button>)}
          {step === last && (<><button className="btn" type="button" onClick={() => onExit(true)}>Start with my own data</button><button className="btn ghost" type="button" onClick={() => { setAdded(false); onStep(1); }}>Replay</button></>)}
          {step > 1 && step < last && (<button className="btn ghost" type="button" onClick={() => onStep(step - 1)}>Back</button>)}
        </div>
      </div>
    </div>
  );
}
