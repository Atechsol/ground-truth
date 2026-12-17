import { z } from "zod";
import { IngestRequest, type Claim, type NoteView, type Programme } from "@shared/schemas";

export interface Batch { id: string; kind: string; filename: string; accepted: number; skipped: number; createdAt: string }
export interface Summary {
  programme: Programme;
  claims: Claim[];
  notes: NoteView[];
  batches: Batch[];
  untagged: number;
  aiEnabled: boolean;
}

/** Checks the response has the shape the 3D world and panels rely on before they use it. */
const SummaryShape = z.object({
  programme: z.object({
    centres: z.array(z.object({ id: z.string(), name: z.string(), enrolled: z.number(), health: z.enum(["good", "watch", "gap"]) }).loose()),
    totals: z.object({ enrolled: z.number() }).loose(),
    isEmpty: z.boolean(),
  }).loose(),
  claims: z.array(z.object({ id: z.string(), status: z.enum(["supported", "weak", "cannot-say"]), claim: z.string(), evidence: z.string() })),
  notes: z.array(z.object({ id: z.string(), text: z.string() }).loose()),
  batches: z.array(z.object({ id: z.string() }).loose()),
  untagged: z.number(),
  aiEnabled: z.boolean(),
});

export class ApiError extends Error {}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  } catch {
    throw new ApiError("Could not reach the server. Check your connection and try again.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError((body as { error?: string } | null)?.error ?? `Server error (${res.status}).`);
  return body as T;
}

export async function getSummary(): Promise<Summary> {
  const data = await call<unknown>("/summary");
  const checked = SummaryShape.safeParse(data);
  if (!checked.success) throw new ApiError("The server sent data in an unexpected shape.");
  return data as Summary;
}

export async function postIngest(req: unknown): Promise<{ batchId: string; accepted: number }> {
  const parsed = IngestRequest.safeParse(req);
  if (!parsed.success) throw new ApiError(`${parsed.error.issues[0].path.join(".") || "Data"}: ${parsed.error.issues[0].message}`);
  return call("/ingest", { method: "POST", body: JSON.stringify(parsed.data) });
}

export const tagNotes = () => call<{ tagged: number; byAi: number; byRule: number; aiEnabled: boolean; aiError: string | null }>("/notes/tag", { method: "POST", body: "{}" });
export const clearData = () => call<{ ok: boolean }>("/data", { method: "DELETE" });
