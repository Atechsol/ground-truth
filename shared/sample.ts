/**
 * Made-up data for an imaginary NGO ("Akshar Reading Clubs", Pune). No real people.
 * Built as files so the sample goes through the same Inbox as real data.
 */

interface Spec { name: string; lead: string; enrolled: number; planned: number; held: number; att: number; both: number; up: number }

const SPECS: Spec[] = [
  { name: "Kothrud", lead: "Meera", enrolled: 46, planned: 40, held: 38, att: 0.82, both: 44, up: 21 },
  { name: "Hadapsar", lead: "Pooja", enrolled: 52, planned: 40, held: 34, att: 0.74, both: 47, up: 19 },
  { name: "Yerwada", lead: "Irfan", enrolled: 38, planned: 40, held: 36, att: 0.79, both: 35, up: 17 },
  { name: "Katraj", lead: "Sagar", enrolled: 44, planned: 40, held: 22, att: 0.61, both: 26, up: 6 },
  { name: "Wanowrie", lead: "Kavya", enrolled: 20, planned: 20, held: 16, att: 0.7, both: 9, up: 3 },
];

const code = (s: Spec, i: number) => `${s.name[0]}${String(i + 1).padStart(3, "0")}`;
const dd = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;

function sessionsCsv(): string {
  const lines = ["Centre,Session Date,Held,Children Present"];
  for (const s of SPECS) {
    const cancelled = s.planned - s.held;
    const skip = new Set(Array.from({ length: cancelled }, (_, j) => Math.floor(((j + 0.5) * s.planned) / cancelled)));
    let heldSoFar = 0;
    for (let i = 0; i < s.planned; i++) {
      const date = new Date(Date.UTC(2026, 5, 1 + i * 7 + SPECS.indexOf(s)));
      if (skip.has(i)) { lines.push(`${s.name},${dd(date)},No,`); continue; }
      heldSoFar++;
      const base = Math.round(s.att * s.enrolled) + ((i % 5) - 2);
      // Hadapsar's last two weeks of attendance are on paper only, so they are left blank.
      const blank = s.name === "Hadapsar" && heldSoFar > s.held - 2;
      lines.push(`${s.name},${dd(date)},Yes,${blank ? "" : Math.max(1, Math.min(s.enrolled, base))}`);
    }
  }
  return lines.join("\n") + "\n";
}

function childrenCsv(): string {
  const lines = ["Centre,Child ID,Baseline,Endline"];
  for (const s of SPECS) {
    for (let i = 0; i < s.enrolled; i++) {
      const baseline = i % 3;
      const endline = i < s.up ? baseline + 1 : i < s.both ? baseline : "";
      lines.push(`${s.name},${code(s, i)},${baseline},${endline}`);
    }
  }
  return lines.join("\n") + "\n";
}

/** Later endline tests for Katraj. 12 of the 18 untested children are now tested; 6 are still missing. */
function katrajFollowUpCsv(): string {
  const s = SPECS[3];
  const lines = ["Centre,Child ID,Baseline,Endline"];
  for (let i = s.both; i < s.both + 12; i++) {
    const baseline = i % 3;
    lines.push(`${s.name},${code(s, i)},${baseline},${i < s.both + 5 ? baseline + 1 : baseline}`);
  }
  return lines.join("\n") + "\n";
}

const CHAT: [string, string, string][] = [
  ["12/09/2026, 10:42", "Meera", "Session 14 done 👍 38 kids today. Rani finished her first chapter book!!"],
  ["14/09/2026, 09:10", "Sagar", "Sir I cannot come tomorrow, fever. Will tell Amit to cover?"],
  ["15/09/2026, 08:15", "Coordinator", "Katraj room was locked again. Kids waited outside 30 min then left."],
  ["16/09/2026, 07:58", "Pooja", "Good morning all 🙏"],
  ["19/09/2026, 11:20", "Pooja", "Many kids absent, exam week at school."],
  ["22/09/2026, 12:05", "Sagar", "Rain, only 9 kids came. Cover facilitator did not know the reading level cards."],
  ["24/09/2026, 18:30", "Irfan", "Parents meeting today, 31 parents came. They asked for Marathi books."],
  ["26/09/2026, 09:00", "Kavya", "First week! 20 enrolled. Endline sheets not printed yet, will do next week."],
  ["02/10/2026, 17:45", "Sagar", "Endline: 26 done. Rest absent or shifted."],
  ["09/10/2026, 16:10", "Irfan", "Level cards finished for all 35 kids present 💪"],
  ["11/10/2026, 08:02", "Meera", "Happy Diwali in advance everyone 🪔"],
  ["15/10/2026, 10:33", "Pooja", "Phone broke, attendance for last 2 weeks is on paper."],
];

function whatsappTxt(): string {
  return [
    "12/09/2026, 09:00 - Messages and calls are end-to-end encrypted. No one outside of this chat, not even WhatsApp, can read or listen to them.",
    ...CHAT.map(([when, who, text]) => `${when} - ${who}: ${text}`),
    "20/10/2026, 09:01 - Coordinator: <Media omitted>",
  ].join("\n") + "\n";
}

export interface SampleFile { name: string; kind: "sessions" | "children" | "notes"; blurb: string; text: string }

export const SAMPLE_FILES: SampleFile[] = [
  { name: "sessions.csv", kind: "sessions", blurb: "Sessions held and attendance, 5 centres", text: sessionsCsv() },
  { name: "children-scores.csv", kind: "children", blurb: "Baseline and endline reading levels", text: childrenCsv() },
  { name: "facilitators-whatsapp.txt", kind: "notes", blurb: "Exported WhatsApp group, 12 messages", text: whatsappTxt() },
  { name: "katraj-endline-followup.csv", kind: "children", blurb: "Add later: new endline tests for Katraj", text: katrajFollowUpCsv() },
];

/** Which centre each facilitator works at, used to link sample WhatsApp messages. */
export const SAMPLE_SENDERS: Record<string, string> = Object.fromEntries(SPECS.map((s) => [s.lead, s.name]));
