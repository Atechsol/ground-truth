/**
 * Writes the made-up CSV and text sample files into ./samples so they can be uploaded by hand.
 * Usage: pnpm dlx tsx scripts/write-samples.ts
 * (The PDF and Word samples are generated separately; see samples/README.md.)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { SAMPLE_FILES } from "../shared/sample";

mkdirSync("samples", { recursive: true });
for (const f of SAMPLE_FILES) {
  writeFileSync(`samples/${f.name}`, f.text);
  console.log(`samples/${f.name}`);
}

// Different column names, day-first dates, a bad date, a bad number, and a duplicate row.
writeFileSync(
  "samples/messy-sessions.csv",
  [
    "Center Name;Session Date;Conducted;Children Present",
    "Hadapsar;05/10/2026;Yes;41",
    "Hadapsar;12/10/2026;Yes;39",
    "Hadapsar;19/10/2026;No;",
    "Hadapsar;26-10-26;Yes;forty",
    "Hadapsar;31/02/2026;Yes;40",
    "Hadapsar;12/10/2026;Yes;40",
    "Wanowrie;07 Oct 2026;Yes;17",
    "Wanowrie;14 Oct 2026;Yes;",
    "",
  ].join("\n"),
);

// Child IDs that look like names, a level out of range, and a word level.
writeFileSync(
  "samples/messy-scores.csv",
  [
    "Centre,Student,Start level,End level",
    "Yerwada,Y101,Letters,Words",
    "Yerwada,Y102,1,",
    "Yerwada,Y103,2,9",
    "Yerwada,Asha Kulkarni,1,2",
    "",
  ].join("\n"),
);

// Not programme data at all: the Inbox should refuse it and upload nothing.
writeFileSync("samples/not-programme-data.csv", ["Item,Cost,Supplier", "Chalk,120,Local store", "Chart paper,640,Local store", ""].join("\n"));
console.log("samples/messy-sessions.csv, messy-scores.csv, not-programme-data.csv");
