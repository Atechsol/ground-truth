import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { computeClaims, computeProgramme } from "../../shared/compute";
import { IngestRequest, TagRequest, type Theme } from "../../shared/schemas";
import { clearAll, ingest, loadBatches, loadNotes, loadRaw, loadUntagged, saveThemes } from "./db";
import { isChatter, keywordTheme, tagWithGroq } from "./tagger";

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

/**
 * Tags untagged notes with a theme. Chatter is caught by free rules, the rest go to Groq in
 * one batched call, and keywords are the fallback when there is no key or the call fails.
 */
app.post("/notes/tag", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { limit } = TagRequest.parse(body ?? {});
  const pending = await loadUntagged(c.env.DB, limit);
  const updates: { id: string; theme: Theme; source: "rule" | "ai" }[] = [];

  const needModel: typeof pending = [];
  for (const n of pending) {
    if (isChatter(n.text)) updates.push({ id: n.id, theme: "Chatter", source: "rule" });
    else needModel.push(n);
  }

  let aiError: string | null = null;
  const key = c.env.GROQ_API_KEY;
  for (let i = 0; i < needModel.length; i += 40) {
    const part = needModel.slice(i, i + 40);
    let themes: (Theme | null)[] = part.map(() => null);
    if (key) {
      try { themes = await tagWithGroq(part.map((n) => n.text), key, c.env.GROQ_MODEL); }
      catch (e) { aiError = e instanceof Error ? e.message : "AI tagging failed"; }
    }
    part.forEach((n, j) => {
      const ai = themes[j];
      updates.push(ai ? { id: n.id, theme: ai, source: "ai" } : { id: n.id, theme: keywordTheme(n.text), source: "rule" });
    });
  }

  await saveThemes(c.env.DB, updates);
  return c.json({
    tagged: updates.length,
    byAi: updates.filter((u) => u.source === "ai").length,
    byRule: updates.filter((u) => u.source === "rule").length,
    aiEnabled: Boolean(key),
    aiError,
  });
});

/** Wipes the shared workspace. Open to everyone while the prototype has no accounts. */
app.delete("/data", async (c) => {
  await clearAll(c.env.DB);
  return c.json({ ok: true });
});

// Hono v5 ships no Pages adapter; a Pages Function only needs a fetch handler.
export const onRequest: PagesFunction<Env["Bindings"]> = (ctx) =>
  app.fetch(ctx.request, ctx.env, { waitUntil: (p) => ctx.waitUntil(p), passThroughOnException: () => ctx.passThroughOnException(), props: {} });
