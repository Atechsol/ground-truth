# Ground Truth

A game-style isometric dashboard that shows a small NGO what its data can and cannot say.
Built for the 10x Impact Labs AI Changemaker Cohort 2, Round 2 (Option 1: impact intelligence).

All data in this repo is made up for an imaginary NGO ("Akshar Reading Clubs", Pune). No real people's information is used.
Children are identified by a code only.

## The idea

Each reading centre is a building on a 3D map. The map shows what the team did, who it reached and what changed,
and it shows where the data runs out: ✕ tiles for children without both scores, red pins for gaps, and a claims ledger
that grades every headline claim as **Supported**, **Weak** or **Can't say**.

Three rules:

1. **Code does the maths, AI does the reading.** Every number is computed in `shared/compute.ts`. AI only tags WhatsApp messages with a theme.
2. **Unknown is never zero.** Missing data stays `null` and counts as a gap, so "no data" can't look like "fine".
3. **Notes are leads, not causes.** Themes are hypotheses to check with the team. The app ends with questions, not verdicts.

## The Inbox (how data gets in)

No portal for field staff. They keep using WhatsApp and their sheets. One person (the coordinator or programme manager)
drops files into the Inbox:

| File | What it is |
|---|---|
| Sessions sheet | centre, date, held yes/no, children present |
| Child scores sheet | centre, child ID, baseline level, endline level |
| WhatsApp export | the facilitators' group, Export chat, without media |
| PDF or Word (.docx) report | paragraphs become field notes; tables in Word files that look like a sessions or scores sheet are read as sheets |

Reports are read in the browser (`pdfjs-dist` for PDFs, `fflate` plus a small XML reader for Word files), so the file itself is never uploaded.
Centre headings such as "Katraj centre report" link the paragraphs under them to that centre, and any other section heading
resets the link so a paragraph is never credited to the wrong centre. The report date comes from the document or its last-modified date,
and the author, date and default centre can be changed before saving. Scanned PDFs (photos of pages) have no text to read and are refused with a message; there is no OCR.
Older `.doc` files are not supported.

For each file the Inbox shows a plain-language report before anything is saved: what was read, which columns were matched,
which rows were skipped and why, and warnings (for example child IDs that look like names). Parsing runs in the browser,
then the server validates the rows again with the same Zod schema. Re-uploading never duplicates data, and a blank
score in a new file never erases a score already saved.

## Stack

- **Frontend:** React 19, Vite, Three.js (isometric orthographic scene), Zod for input validation
- **API:** Hono as a Cloudflare Pages Function (`functions/api`), Zod validation, D1 (SQLite) storage
- **AI:** Groq (`openai/gpt-oss-20b` by default, set `GROQ_MODEL` to change it; Groq retired `llama-3.1-8b-instant` in August 2026). Tokens are kept low: free rules catch obvious chatter, the rest goes in one
  batched request with one-letter theme codes in and out, replies are checked against a fixed list, and every tag is saved so
  nothing is sent twice. Keyword rules are the fallback if there is no key or Groq fails.
- **Shared:** `shared/` holds the schemas, parsers, computations and sample data used by both sides, with Vitest tests.

FastAPI and Pydantic were considered. Python Workers are still in beta on Cloudflare, so the API uses Hono and Zod instead,
which lets the browser and the server share one validation schema.

## Run locally

Wrangler needs Node 22.19 or newer (`.nvmrc` pins 22.22.1).

```sh
pnpm install
pnpm db:migrate:local          # create the local D1 database
cp .dev.vars.example .dev.vars # optional: add GROQ_API_KEY
pnpm pages:dev                 # builds, then serves UI + API on http://localhost:8788
pnpm dlx tsx scripts/load-sample.ts   # optional: load the sample data
```

`pnpm test` runs the parser, computation, tagger and sample-data tests. `pnpm typecheck` checks everything.

## Deploy to Cloudflare Pages (free plan)

```sh
npx wrangler login
npx wrangler d1 create ground-truth                       # paste the returned id into wrangler.toml
npx wrangler d1 migrations apply DB --remote
npx wrangler pages project create ground-truth --production-branch main
npx wrangler pages secret put GROQ_API_KEY --project-name ground-truth   # optional
pnpm pages:deploy
```

## Limits of this prototype

- **No accounts.** Everyone who opens the link sees and can change the same data, and anyone can clear it. This is deliberate for a demo and is the first thing to change for real use.
- No comparison group exists in the data model, so the tool says it cannot claim the programme caused any change.
- Theme tags come from a small model reading short messages. Treat them as a way to find messages worth reading, and check the original text.
- Reading levels are assumed to be 0 to 5. A real programme would map its own assessment scale.

## What I would do with more time

- Accounts and per-NGO workspaces, with a role for the person who owns the Inbox.
- A Google Sheets connector and a WhatsApp Business hookup so files don't need to be dropped by hand.
- Trend over time (weekly snapshots) so "reach is up but change is flat" shows up as a trend, not a single number.
- A one-page report export that includes only Supported and Weak claims with their caveats.
- Mapping a programme's own assessment scale and its own definition of a "held" session.
