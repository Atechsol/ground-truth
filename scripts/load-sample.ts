/**
 * Loads the made-up sample data into a running API, through the same parsers the Inbox uses.
 * Usage: pnpm dlx tsx scripts/load-sample.ts [baseUrl]   (default http://localhost:8788)
 */
import { centreId, parseChildren, parseSessions, parseWhatsApp } from "../shared/parse";
import { SAMPLE_FILES, SAMPLE_SENDERS } from "../shared/sample";

const base = process.argv[2] ?? "http://localhost:8788";
const names = Object.values(SAMPLE_SENDERS);
const post = async (path: string, body: unknown) => {
  const res = await fetch(`${base}/api${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${path} failed: ${res.status} ${await res.text()}`);
  return res.json();
};

for (const f of SAMPLE_FILES.filter((x) => x.name !== "katraj-endline-followup.csv")) {
  const rows = f.kind === "sessions" ? parseSessions(f.text).rows : f.kind === "children" ? parseChildren(f.text).rows : parseWhatsApp(f.text, names, SAMPLE_SENDERS).rows;
  const out = await post("/ingest", { kind: f.kind, filename: f.name, rows });
  console.log(`${f.name}: ${out.accepted} rows added (${new Set((rows as { centre?: string }[]).map((r) => r.centre && centreId(r.centre))).size} centres)`);
}
console.log("tagging:", await post("/notes/tag", {}));
