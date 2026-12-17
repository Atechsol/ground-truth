import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { computeClaims, computeProgramme } from "../../shared/compute";
import { IngestRequest } from "../../shared/schemas";
import { clearAll, ingest, loadBatches, loadNotes, loadRaw } from "./db";

export type Env = { Bindings: { DB: D1Database; GROQ_API_KEY?: string; GROQ_MODEL?: string } };

const app = new Hono<Env>().basePath("/api");

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "Something went wrong on the server. Try again in a moment." }, 500);
});

app.get("/health", (c) => c.json({ ok: true }));

/** Everything the world, the ledger and the notes list need, in one call. */
app.get("/summary", async (c) => {
  const [raw, notes, batches] = await Promise.all([loadRaw(c.env.DB), loadNotes(c.env.DB), loadBatches(c.env.DB)]);
  const programme = computeProgramme(raw);
  return c.json({
    programme,
    claims: computeClaims(programme),
    notes,
    batches,
    untagged: notes.filter((n) => n.theme === null).length,
    aiEnabled: Boolean(c.env.GROQ_API_KEY),
  });
});

/** Save rows the browser parsed. Everything is validated again here. */
app.post("/ingest", bodyLimit({ maxSize: 2 * 1024 * 1024, onError: (c) => c.json({ error: "That file is too large. Split it into smaller files (under 2 MB)." }, 413) }), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = IngestRequest.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return c.json({ error: `${first.path.join(".") || "request"}: ${first.message}` }, 400);
  }
  return c.json(await ingest(c.env.DB, parsed.data));
});

/** Wipes the shared workspace. Open to everyone while the prototype has no accounts. */
app.delete("/data", async (c) => {
  await clearAll(c.env.DB);
  return c.json({ ok: true });
});

// Hono v5 ships no Pages adapter; a Pages Function only needs a fetch handler.
export const onRequest: PagesFunction<Env["Bindings"]> = (ctx) =>
  app.fetch(ctx.request, ctx.env, { waitUntil: (p) => ctx.waitUntil(p), passThroughOnException: () => ctx.passThroughOnException(), props: {} });
