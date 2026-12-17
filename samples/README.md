# Sample files

Made-up files for an imaginary NGO ("Akshar Reading Clubs", Pune) to try in the Inbox. No real people or records.

## Try this order

1. `sessions.csv` and `children-scores.csv`: add both first, so the five centres exist. Together: 200 children, 146 of 180 sessions held, 39 children with no endline score.
2. `facilitators-whatsapp.txt`: a WhatsApp export. Assign each facilitator to their centre in the report.
3. `coordinator-monthly-report.pdf` and `october-field-report.docx`: reports. Centre headings link paragraphs to centres.
4. `katraj-endline-followup.csv`: adds 12 missing endline scores. Watch data coverage rise and the claims regrade.

## Reports (PDF and Word)

| File | What it shows |
|---|---|
| `coordinator-monthly-report.pdf` | Centre headings link paragraphs; "Overall summary" resets the link so nothing is credited to the wrong centre |
| `yerwada-parents-meeting-minutes.pdf` | Single-centre minutes with the date inside the text |
| `october-field-report.docx` | Headings, a scores table for 11 Wanowrie children (read as its own sheet) and a cost table (ignored) |
| `kothrud-visit-note.docx` | No headings: paragraphs link by the centre named in the text |

## Files that should be questioned or refused

| File | What the Inbox should do |
|---|---|
| `messy-sessions.csv` | Different column names, semicolons, day-first dates. Skips 2 rows with reasons and warns about a duplicate |
| `messy-scores.csv` | Word levels (Letters, Words), a level out of range, and a child ID that looks like a name |
| `not-programme-data.csv` | Refused: "does not look like programme data". Nothing is uploaded |
| `scanned-register-photo.pdf` | Refused: no text to read (a photo of a page). There is no OCR |

## Regenerating

The CSV and text files come from `shared/sample.ts`: `pnpm dlx tsx scripts/write-samples.ts`.
