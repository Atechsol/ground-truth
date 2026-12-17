import { useRef, useState } from "react";
import { centreId } from "@shared/parse";
import { SAMPLE_FILES, SAMPLE_SENDERS, type SampleFile } from "@shared/sample";
import { ApiError, clearData, postIngest, tagNotes, type Summary } from "../api";
import { tableToCsv } from "@shared/docs";
import { DocumentError, isDocument, readDocument } from "../documents";
import { buildDocItem, buildItem, centresIn, defaultDocOptions, FileMeta, PastedText, toRequest, type DocOptions, type TrayItem } from "../ingest";

interface Props {
  summary: Summary;
  /** Called after data is saved, with the centre ids that received something. */
  onSaved: (centreIds: string[]) => void;
  onCleared: () => void;
}

const KIND_LABEL = { sessions: "Sessions", children: "Child scores", notes: "WhatsApp notes" } as const;
const FIELD_LABEL: Record<string, string> = { centre: "Centre", date: "Date", status: "Held?", present: "Attendance", childId: "Child ID", baseline: "Baseline", endline: "Endline" };

export function Inbox({ summary, onSaved, onCleared }: Props) {
  const [tray, setTray] = useState<TrayItem[]>([]);
  const [message, setMessage] = useState<{ tone: "ok" | "bad" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [paste, setPaste] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const knownCentres = (items: TrayItem[]) => [...new Set([...summary.programme.centres.map((c) => c.name), ...items.flatMap(centresIn)])];
  const say = (tone: "ok" | "bad" | "info", text: string) => setMessage({ tone, text });

  /** Adds an item, then re-reads any WhatsApp items so they can link to centres that just appeared. */
  function addItem(filename: string, text: string, senderCentres: Record<string, string> = {}): boolean {
    const known = knownCentres(tray);
    const built = buildItem(filename, text, known, senderCentres);
    if (!built.ok) { say("bad", `${filename}: ${built.error}`); return false; }
    setMessage(null);
    setTray((cur) => {
      const next = [...cur, built.item];
      const names = knownCentres(next);
      return next.map((it) => {
        if (it.kind !== "notes" || it.id === built.item.id || it.status !== "ready") return it;
        return it.doc ? buildDocItem(it.filename, it.doc, names, it.id) : rebuild(it, names, it.senderCentres);
      });
    });
    return true;
  }

  function rebuild(it: TrayItem, names: string[], senderCentres: Record<string, string>): TrayItem {
    const b = buildItem(it.filename, it.text, names, senderCentres, it.id);
    return b.ok ? b.item : it;
  }

  async function onFiles(files: FileList | null) {
    if (!files) return;
    for (const f of Array.from(files)) {
      const meta = FileMeta.safeParse({ name: f.name, size: f.size });
      if (!meta.success) { say("bad", `${f.name}: ${meta.error.issues[0].message}`); continue; }
      if (isDocument(f.name)) await addDocument(f);
      else addItem(f.name, await f.text());
    }
    if (fileInput.current) fileInput.current.value = "";
  }

  /** A report can hold field notes (paragraphs) and tables. Tables that look like sheets become their own items. */
  async function addDocument(f: File) {
    say("info", `Reading ${f.name}…`);
    try {
      const content = await readDocument(f);
      const known = knownCentres(tray);
      const added: TrayItem[] = [];
      let ignored = 0;
      content.tables.forEach((t, i) => {
        const b = buildItem(`${f.name} · table ${i + 1}`, tableToCsv(t), known);
        if (b.ok) added.push(b.item); else ignored++;
      });
      const notes = buildDocItem(f.name, defaultDocOptions(f.name, content.text, f.lastModified), known);
      if (notes.rows.length) added.push(notes);
      if (!added.length) return say("bad", `${f.name}: no usable text or sheet-like tables were found.`);
      setTray((cur) => [...cur, ...added]);
      say("info", ignored
        ? `${ignored} ${ignored === 1 ? "table" : "tables"} in ${f.name} did not look like a sessions or scores sheet and ${ignored === 1 ? "was" : "were"} ignored.`
        : `Read ${f.name}. Check the report below before adding.`);
    } catch (e) {
      say("bad", `${f.name}: ${e instanceof DocumentError ? e.message : "Could not read this document."}`);
    }
  }

  function setDoc(id: string, patch: Partial<DocOptions>) {
    setTray((cur) => {
      const names = knownCentres(cur);
      return cur.map((it) => (it.id === id && it.doc ? buildDocItem(it.filename, { ...it.doc, ...patch }, names, it.id) : it));
    });
  }

  function addPasted() {
    const t = PastedText.safeParse(paste);
    if (!t.success) return say("bad", t.error.issues[0].message);
    if (addItem("pasted text", t.data)) {
      setPaste("");
      setPasteOpen(false);
    }
  }

  function assign(id: string, sender: string, centre: string) {
    setTray((cur) => {
      const names = knownCentres(cur);
      return cur.map((it) => {
        if (it.id !== id) return it;
        const map = { ...it.senderCentres };
        if (centre) map[sender] = centre; else delete map[sender];
        return rebuild(it, names, map);
      });
    });
  }

  const patch = (id: string, p: Partial<TrayItem>) => setTray((cur) => cur.map((it) => (it.id === id ? { ...it, ...p } : it)));

  async function save(it: TrayItem): Promise<string[]> {
    patch(it.id, { status: "saving", error: undefined });
    try {
      await postIngest(toRequest(it));
      if (it.kind === "notes") await tagNotes().catch(() => undefined);
      patch(it.id, { status: "saved" });
      return centresIn(it).map(centreId);
    } catch (e) {
      patch(it.id, { status: "error", error: e instanceof ApiError ? e.message : "Could not save this file." });
      return [];
    }
  }

  async function saveAll() {
    setBusy(true);
    const order = { sessions: 0, children: 1, notes: 2 } as const;
    const ids: string[] = [];
    for (const it of [...tray].filter((i) => i.status === "ready" && !i.blocked).sort((a, b) => order[a.kind] - order[b.kind])) ids.push(...(await save(it)));
    setBusy(false);
    if (ids.length) { say("ok", "Added. Watch the couriers deliver it to the centres."); onSaved([...new Set(ids)]); }
  }

  async function saveOne(it: TrayItem) {
    setBusy(true);
    const ids = await save(it);
    setBusy(false);
    if (ids.length || it.kind === "notes") { say("ok", "Added."); onSaved([...new Set(ids)]); }
  }

  async function loadSample() {
    setBusy(true);
    const files = SAMPLE_FILES.filter((f) => f.name !== "katraj-endline-followup.csv");
    const ids: string[] = [];
    try {
      for (const f of files) {
        say("info", `Reading ${f.name}…`);
        const b = buildItem(f.name, f.text, ["Kothrud", "Hadapsar", "Yerwada", "Katraj", "Wanowrie"], SAMPLE_SENDERS);
        if (!b.ok) throw new ApiError(b.error);
        await postIngest(toRequest(b.item));
        ids.push(...centresIn(b.item).map(centreId));
        if (f.kind === "notes") await tagNotes().catch(() => undefined);
      }
      say("ok", "Sample data loaded: 5 centres, 200 children, 12 field notes.");
      onSaved([...new Set(ids)]);
    } catch (e) {
      say("bad", e instanceof ApiError ? e.message : "Could not load the sample data.");
    }
    setBusy(false);
  }

  function addSample(f: SampleFile) {
    addItem(f.name, f.text, f.kind === "notes" ? SAMPLE_SENDERS : {});
  }

  async function wipe() {
    setBusy(true);
    try { await clearData(); setTray([]); setConfirmClear(false); say("ok", "All data cleared."); onCleared(); }
    catch (e) { say("bad", e instanceof ApiError ? e.message : "Could not clear the data."); }
    setBusy(false);
  }

  const ready = tray.filter((i) => i.status === "ready" && !i.blocked);

  return (
    <div className="inbox">
      <h2>Inbox</h2>
      <p className="lede">
        Drop the files you already have: a sessions sheet, a child scores sheet, a WhatsApp chat export, or a PDF or Word report.
        You see a plain-language report first. Nothing is saved until you confirm.
      </p>

      <label
        className={`drop${dragOver ? " over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); void onFiles(e.dataTransfer.files); }}
      >
        <input ref={fileInput} id="inbox-file" type="file" accept=".csv,.tsv,.txt,.pdf,.docx" multiple onChange={(e) => void onFiles(e.target.files)} />
        <b>Drop files here or choose files</b>
        <span>.csv or .txt up to 2 MB, .pdf or .docx up to 8 MB. Files are read in your browser. Scanned PDFs (photos of pages) can’t be read. In WhatsApp: open the group, then Export chat, Without media.</span>
      </label>

      <div className="row-actions">
        <button className="btn ghost" type="button" onClick={() => setPasteOpen((o) => !o)} aria-expanded={pasteOpen}>Paste text instead</button>
        <button className="btn ghost" type="button" disabled={busy} onClick={() => void loadSample()}>Load sample data</button>
      </div>

      {pasteOpen && (
        <div className="paste">
          <label htmlFor="inbox-paste" className="sr">Pasted rows or chat</label>
          <textarea id="inbox-paste" rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"Centre,Child ID,Baseline,Endline\nKothrud,K001,1,3"} />
          <button className="btn" type="button" onClick={addPasted}>Read this text</button>
        </div>
      )}

      {message && <p className={`msg ${message.tone}`} role="status">{message.text}</p>}

      {tray.map((it) => (
        <TrayCard key={it.id} item={it} centres={knownCentres(tray)} busy={busy} onAssign={assign} onDoc={setDoc} onSave={saveOne} onRemove={() => setTray((c) => c.filter((x) => x.id !== it.id))} />
      ))}
      {ready.length > 1 && (
        <button className="btn big" type="button" disabled={busy} onClick={() => void saveAll()}>Add all {ready.length} files</button>
      )}

      <details className="soft">
        <summary>Try the sample files one at a time</summary>
        <p className="legend">Made-up data for an imaginary NGO. Add sessions and scores first, then the chat, then the Katraj follow-up to watch the gap close.</p>
        {SAMPLE_FILES.map((f) => (
          <div className="sample" key={f.name}>
            <div><b>{f.name}</b><small>{f.blurb}</small></div>
            <button className="btn ghost sm" type="button" onClick={() => addSample(f)}>Add to tray</button>
          </div>
        ))}
      </details>

      {summary.batches.length > 0 && (
        <>
          <h3 className="h3">Recently added</h3>
          <ul className="history">
            {summary.batches.map((b) => (
              <li key={b.id}><b>{b.filename}</b> <span>{b.accepted} rows{b.skipped ? `, ${b.skipped} skipped` : ""}</span></li>
            ))}
          </ul>
        </>
      )}

      <div className="danger">
        {!confirmClear ? (
          <button className="btn ghost sm" type="button" onClick={() => setConfirmClear(true)}>Clear all data</button>
        ) : (
          <>
            <span>This deletes everything for everyone, because this prototype has no accounts.</span>
            <button className="btn warn sm" type="button" disabled={busy} onClick={() => void wipe()}>Yes, delete everything</button>
            <button className="btn ghost sm" type="button" onClick={() => setConfirmClear(false)}>Keep it</button>
          </>
        )}
      </div>
    </div>
  );
}

function TrayCard({ item, centres, busy, onAssign, onDoc, onSave, onRemove }: {
  item: TrayItem; centres: string[]; busy: boolean;
  onAssign: (id: string, sender: string, centre: string) => void;
  onDoc: (id: string, patch: Partial<DocOptions>) => void;
  onSave: (it: TrayItem) => void; onRemove: () => void;
}) {
  const r = item.report;
  const saved = item.status === "saved";
  const noun = item.kind !== "notes" ? ["row", "rows"] : item.doc ? ["paragraph", "paragraphs"] : ["message", "messages"];
  const preview = item.rows.slice(0, 3) as Record<string, unknown>[];
  const cols = preview[0] ? Object.keys(preview[0]) : [];
  return (
    <section className={`tray ${item.status}`} aria-label={item.filename}>
      <header>
        <span className={`kind ${item.kind}`}>{item.doc ? "Report notes" : KIND_LABEL[item.kind]}</span>
        <b className="fn">{item.filename}</b>
        {!saved && <button className="x sm" type="button" aria-label={`Remove ${item.filename}`} onClick={onRemove}>✕</button>}
      </header>

      <p className="report">
        Read <b>{r.rowsRead}</b> {noun[1]}. <b>{r.accepted}</b> usable
        {r.skipped.length > 0 && <>, <b className="bad">{r.skipped.length} skipped</b></>}.
      </p>

      {r.mapping && Object.keys(r.mapping).length > 0 && (
        <p className="map">
          {Object.entries(r.mapping).map(([f, h]) => <span key={f} className="chipmap">{FIELD_LABEL[f] ?? f} ← “{h}”</span>)}
        </p>
      )}

      {r.warnings.map((w, i) => <p className="gap" key={i}>{w}</p>)}

      {r.skipped.length > 0 && (
        <details className="soft">
          <summary>Why {r.skipped.length} {r.skipped.length === 1 ? "row was" : "rows were"} skipped</summary>
          <ul className="skips">
            {r.skipped.slice(0, 8).map((s, i) => <li key={i}>{item.kind === "notes" ? "Line" : "Row"} {s.row}: {s.reason}</li>)}
            {r.skipped.length > 8 && <li>…and {r.skipped.length - 8} more.</li>}
          </ul>
        </details>
      )}

      {item.kind === "notes" && item.senders.length > 0 && !saved && (
        <div className="senders">
          <b>Who works where?</b>
          {item.senders.map((s) => (
            <div className="sender" key={s.sender}>
              <label htmlFor={`${item.id}-${s.sender}`}>{s.sender} <small>{s.count} {s.count === 1 ? "message" : "messages"}</small></label>
              <select id={`${item.id}-${s.sender}`} value={item.senderCentres[s.sender] ?? ""} onChange={(e) => onAssign(item.id, s.sender, e.target.value)}>
                <option value="">Not assigned</option>
                {centres.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          ))}
        </div>
      )}

      {item.doc && !saved && (
        <div className="docopts">
          <div className="field">
            <label htmlFor={`${item.id}-date`}>Report date</label>
            <input id={`${item.id}-date`} type="date" value={item.doc.date} onChange={(e) => onDoc(item.id, { date: e.target.value })} />
            <small>{item.doc.dateNote}</small>
          </div>
          <div className="field">
            <label htmlFor={`${item.id}-author`}>Author or source</label>
            <input id={`${item.id}-author`} type="text" maxLength={60} value={item.doc.author} onChange={(e) => onDoc(item.id, { author: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor={`${item.id}-centre`}>Centre for paragraphs that name none</label>
            <select id={`${item.id}-centre`} value={item.doc.centre} onChange={(e) => onDoc(item.id, { centre: e.target.value })}>
              <option value="">Leave unassigned</option>
              {centres.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>
      )}

      {preview.length > 0 && !saved && (
        <div className="scroll">
          <table className="preview">
            <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>{preview.map((row, i) => <tr key={i}>{cols.map((c) => <td key={c}>{row[c] === null ? "—" : String(row[c])}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}

      {item.blocked && <p className="msg bad">{item.blocked}</p>}
      {item.error && <p className="msg bad">{item.error}</p>}
      {saved ? <p className="msg ok">Added to Ground Truth.</p> : (
        <button className="btn" type="button" disabled={busy || !!item.blocked || item.status === "saving"} onClick={() => onSave(item)}>
          {item.status === "saving" ? "Adding…" : `Add ${r.accepted} ${noun[r.accepted === 1 ? 0 : 1]}`}
        </button>
      )}
    </section>
  );
}
