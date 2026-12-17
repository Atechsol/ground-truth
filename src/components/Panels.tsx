import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Claim, NoteView, Programme } from "@shared/schemas";

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <button className="x" type="button" aria-label="Close" onClick={onClose}>✕</button>
        {children}
      </div>
    </div>
  );
}

const STATUS = { supported: ["s", "Supported"], weak: ["w", "Weak"], "cannot-say": ["n", "Can’t say"] } as const;

export function Ledger({ claims, isEmpty }: { claims: Claim[]; isEmpty: boolean }) {
  return (
    <>
      <h2>Claims ledger</h2>
      <p className="lede">What a funder report might say, and whether the data lets us say it. Every number is computed from what is in the Inbox.</p>
      {isEmpty && <p className="msg info">Nothing has been added yet, so every claim is unsupported.</p>}
      {claims.map((c) => (
        <div className="claim" key={c.id}>
          <div className="t"><b>{c.claim}</b><span className={`pill ${STATUS[c.status][0]}`}>{STATUS[c.status][1]}</span></div>
          <p>{c.evidence}</p>
        </div>
      ))}
    </>
  );
}

export function NotesPanel({ notes, programme, untagged, aiEnabled, onTag }: { notes: NoteView[]; programme: Programme; untagged: number; aiEnabled: boolean; onTag: () => Promise<void> }) {
  const [centre, setCentre] = useState("all");
  const [hideChatter, setHideChatter] = useState(true);
  const [busy, setBusy] = useState(false);
  const shown = notes.filter((n) => (centre === "all" || n.centre === centre) && !(hideChatter && n.theme === "Chatter"));
  return (
    <>
      <h2>Field notes</h2>
      <p className="lede">Messages from the facilitators’ WhatsApp group. Themes are leads to check with the team, never proof of a cause.</p>
      <div className="filters">
        {["all", ...programme.centres.map((c) => c.id)].map((id) => (
          <button className="f" type="button" key={id} aria-pressed={centre === id} onClick={() => setCentre(id)}>
            {id === "all" ? "All centres" : programme.centres.find((c) => c.id === id)!.name}
          </button>
        ))}
        <button className="f" type="button" aria-pressed={hideChatter} onClick={() => setHideChatter((h) => !h)}>Hide chatter</button>
      </div>
      {untagged > 0 && (
        <p className="msg info">
          {untagged} {untagged === 1 ? "note is" : "notes are"} waiting for a theme.{" "}
          <button className="btn sm" type="button" disabled={busy} onClick={async () => { setBusy(true); await onTag(); setBusy(false); }}>
            {busy ? "Tagging…" : aiEnabled ? "Tag with AI" : "Tag with keywords"}
          </button>
        </p>
      )}
      {notes.length === 0 && <p className="gap">No notes yet. Drop a WhatsApp export into the Inbox.</p>}
      {shown.map((n) => (
        <div className="note" key={n.id}>
          <em>{n.centreName ?? "Unassigned"} · {n.date} · {n.sender}{n.theme && <span className="theme">{n.theme}</span>}</em>
          {n.text}
        </div>
      ))}
    </>
  );
}

export function About({ aiEnabled }: { aiEnabled: boolean }) {
  return (
    <>
      <h2>How to read this world</h2>
      <p className="lede">Ground Truth helps a programme team see what its data can and cannot say. The sample data is made up for an imaginary NGO.</p>
      <p className="legend"><b>Buildings</b> are reading centres. <b>Figures</b> at desks show enrolment (one per about 9 children, up to six). <b>✕ tiles</b> mark children without both scores (one per about 5, at least one if any are missing). The dot on each pin shows delivery and data coverage: green is on track, amber needs a look, red means gaps. Anything unknown counts as a gap.</p>
      <p className="legend"><b>Top left</b> shows what the team did, who it reached and what changed. The change figure always says how many children it covers.</p>
      <p className="legend"><b>The Inbox</b> is where data goes in. Whoever keeps the records drops a sessions sheet, a scores sheet or a WhatsApp export. A report shows what was read and what was skipped before anything is saved. Couriers then carry the new data to the centres.</p>
      <p className="legend"><b>How AI is used.</b> Code does every calculation. {aiEnabled ? "An AI model (Groq) only reads WhatsApp messages and picks one theme from a fixed list" : "AI tagging is off here, so keyword rules pick the themes"}; clear chatter is filtered for free first. Every theme links back to the original message.</p>
      <p className="legend"><b>Limits.</b> This prototype has no accounts, so everyone sees and can change the same data. Children are identified by a code only.</p>
    </>
  );
}
