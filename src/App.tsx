import { useCallback, useEffect, useRef, useState } from "react";
import type { ClaimStatus } from "@shared/schemas";
import { ApiError, getSummary, tagNotes, type Summary } from "./api";
import { CentreCard } from "./components/CentreCard";
import { Hud } from "./components/Hud";
import { Inbox } from "./components/Inbox";
import { About, Ledger, Modal, NotesPanel } from "./components/Panels";
import { World } from "./components/World";
import { Tour } from "./tour/Tour";
import { demoAfter, demoBefore } from "./tour/demo";
import type { WorldScene } from "./world/scene";

const SEEN = "ground-truth-tour-seen";
const wasSeen = () => { try { return localStorage.getItem(SEEN) === "1"; } catch { return true; } };
const markSeen = () => { try { localStorage.setItem(SEEN, "1"); } catch { /* private mode: the tour is simply offered again */ } };

type Panel = "inbox" | "ledger" | "notes" | "about" | null;
const pct = (x: number | null) => (x === null ? "none" : `${Math.round(x * 100)}%`);
const LABEL: Record<ClaimStatus, string> = { supported: "Supported", weak: "Weak", "cannot-say": "Can’t say" };

/** Describes what a save changed, so the team sees why better data matters. */
function whatChanged(a: Summary | null, b: Summary): string[] {
  const out: string[] = [];
  if (!a || a.programme.isEmpty) {
    if (!b.programme.isEmpty) out.push(`${b.programme.centres.length} centres and ${b.programme.totals.enrolled} children are now on the map.`);
    return out;
  }
  const [c0, c1] = [pct(a.programme.totals.coverage), pct(b.programme.totals.coverage)];
  const [m0, m1] = [pct(a.programme.totals.moveRate), pct(b.programme.totals.moveRate)];
  if (c0 !== c1) out.push(`Data coverage: ${c0} → ${c1}`);
  if (m0 !== m1) out.push(`Moved up: ${m0} → ${m1} of tested children`);
  for (const c of b.claims) {
    const old = a.claims.find((x) => x.id === c.id);
    if (old && old.status !== c.status) out.push(`“${c.claim}” changed from ${LABEL[old.status]} to ${LABEL[c.status]}.`);
  }
  return out;
}

export function App() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [toast, setToast] = useState<string[] | null>(null);
  const sceneRef = useRef<WorldScene | null>(null);
  const latest = useRef<Summary | null>(null);
  latest.current = summary;

  // Guided tour: runs on browser-only demo data and never touches the server.
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [demo, setDemo] = useState<Summary | null>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const offered = useRef(false);
  const touring = tourStep !== null && demo !== null;

  const startTour = useCallback(() => {
    setDemo(demoBefore());
    setSelected(null);
    setPanel(null);
    setTourStep(0);
  }, []);
  const exitTour = useCallback((startOwn: boolean) => {
    markSeen();
    sceneRef.current?.guideShow(false);
    setTourStep(null);
    setDemo(null);
    setSelected(null);
    if (startOwn) setPanel("inbox");
  }, []);
  const onGuideScreen = useCallback((x: number, y: number) => {
    const el = bubbleRef.current;
    if (!el) return;
    const w = window.innerWidth;
    const bw = el.offsetWidth || 340;
    const left = Math.min(Math.max(x - bw / 2, 12), w - bw - 12);
    const top = Math.max(y - 12 - (el.offsetHeight || 200), 70);
    el.style.transform = `translate(${left}px, ${top}px)`;
  }, []);
  const onAddFollowUp = useCallback(() => {
    setDemo(demoAfter());
    setTimeout(() => sceneRef.current?.pulse(["katraj"]), 200);
  }, []);
  const onTourStep = useCallback((n: number) => {
    if (n <= 1) setDemo(demoBefore());
    setTourStep(n);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const s = await getSummary();
      setSummary(s);
      setError(null);
      return s;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load the data.");
      return null;
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  // Offer the tour once, to first-time visitors looking at an empty map.
  useEffect(() => {
    if (!summary || offered.current) return;
    offered.current = true;
    if (summary.programme.isEmpty && !wasSeen()) startTour();
  }, [summary, startTour]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 10000);
    return () => clearTimeout(t);
  }, [toast]);

  async function onSaved(ids: string[]) {
    const before = latest.current;
    const next = await refresh();
    if (!next) return;
    const lines = whatChanged(before, next);
    setToast(lines.length ? lines : ["Added. None of the headline numbers changed."]);
    setPanel(null);
    setTimeout(() => sceneRef.current?.pulse(ids), 250);
  }

  const view = touring ? demo : summary;
  const centre = view?.programme.centres.find((c) => c.id === selected) ?? null;
  const closePanel = useCallback(() => setPanel(null), []);
  const empty = !touring && (summary?.programme.isEmpty ?? false);
  // While the tour runs, nothing can open the real Inbox, so nothing can be saved by accident.
  const open = (p: Panel) => { if (!touring) setPanel(p); };

  return (
    <div className="app">
      {view && (
        <World
          programme={view.programme}
          selected={selected}
          sceneRef={sceneRef}
          onSelect={(id) => { if (!touring) setSelected(id); }}
          onInbox={() => open("inbox")}
          onGuideScreen={onGuideScreen}
        />
      )}

      {view && (
        <Hud programme={view.programme} onInbox={() => open("inbox")} onLedger={() => open("ledger")} onNotes={() => open("notes")} onAbout={() => open("about")} />
      )}

      {touring && tourStep !== null && demo && (
        <Tour step={tourStep} demo={demo} sceneRef={sceneRef} bubbleRef={bubbleRef} onStep={onTourStep} onSelect={setSelected} onAddFollowUp={onAddFollowUp} onExit={exitTour} />
      )}

      {!summary && !error && <p className="status-pill">Loading the map…</p>}
      {error && (
        <div className="status-pill bad" role="alert">
          {error} <button className="btn sm" type="button" onClick={() => void refresh()}>Try again</button>
        </div>
      )}

      {view && centre && !panel && !touring && <CentreCard centre={centre} programme={view.programme} notes={view.notes} onClose={() => setSelected(null)} />}

      {summary && empty && !panel && (
        <section className="card welcome">
          <h2>Your map is empty</h2>
          <p>Ground Truth shows what your records can and cannot say. Start by dropping a sessions sheet, a child scores sheet or a WhatsApp export into the Inbox.</p>
          <div className="row-actions">
            <button className="btn" type="button" onClick={() => setPanel("inbox")}>Open the Inbox</button>
            <button className="btn ghost" type="button" onClick={startTour}>Take the 2-minute tour</button>
          </div>
        </section>
      )}

      {toast && (
        <aside className="toast" role="status">
          <b>What changed</b>
          {toast.map((t, i) => <p key={i}>{t}</p>)}
          <button className="x sm" type="button" aria-label="Dismiss" onClick={() => setToast(null)}>✕</button>
        </aside>
      )}

      <div className="zoom">
        {!touring && <button className="tool sm tour-btn" type="button" aria-label="Take the guided tour" title="Take the guided tour" onClick={startTour}>?</button>}
        <button className="tool sm" type="button" aria-label="Zoom in" onClick={() => sceneRef.current?.zoomBy(1.25)}>+</button>
        <button className="tool sm" type="button" aria-label="Zoom out" onClick={() => sceneRef.current?.zoomBy(0.8)}>−</button>
      </div>
      <div className="badge">Prototype · everyone sees the same data · drag to pan · tap a building</div>

      {summary && panel && (
        <Modal title={panel} onClose={closePanel}>
          {panel === "inbox" && <Inbox summary={summary} onSaved={(ids) => void onSaved(ids)} onCleared={() => { setSelected(null); void refresh(); }} />}
          {panel === "ledger" && <Ledger claims={summary.claims} isEmpty={empty} />}
          {panel === "notes" && (
            <NotesPanel notes={summary.notes} programme={summary.programme} untagged={summary.untagged} aiEnabled={summary.aiEnabled} onTag={async () => { await tagNotes().catch(() => undefined); await refresh(); }} />
          )}
          {panel === "about" && <About aiEnabled={summary.aiEnabled} />}
        </Modal>
      )}
    </div>
  );
}
