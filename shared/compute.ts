import type { CentreStats, Claim, Health, Programme, Theme } from "./schemas";

/** Plain rows as stored in D1. All maths happens here, never in the AI. */
export interface RawData {
  centres: { id: string; name: string }[];
  sessions: { centreId: string; status: "held" | "cancelled"; present: number | null }[];
  children: { centreId: string; baseline: number | null; endline: number | null }[];
  notes: { centreId: string | null; theme: Theme | null }[];
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
export const pct = (x: number) => `${Math.round(x * 100)}%`;

/**
 * Health uses fixed, visible rules. Anything unknown counts as a gap, because
 * "we have no data" must never look as good as "we checked and it is fine".
 */
export function healthOf(delivery: number | null, coverage: number | null): Health {
  if (delivery === null || coverage === null) return "gap";
  if (delivery < 0.65 || coverage < 0.6) return "gap";
  if (delivery < 0.9 || coverage < 0.85) return "watch";
  return "good";
}

export function computeProgramme(raw: RawData): Programme {
  const centres: CentreStats[] = raw.centres
    .map((c) => {
      const sess = raw.sessions.filter((s) => s.centreId === c.id);
      const kids = raw.children.filter((k) => k.centreId === c.id);
      const held = sess.filter((s) => s.status === "held");
      const both = kids.filter((k) => k.baseline !== null && k.endline !== null);
      const up = both.filter((k) => k.endline! > k.baseline!).length;
      const counted = held.filter((s) => s.present !== null);
      const attendance =
        kids.length > 0 && counted.length > 0
          ? Math.min(1, counted.reduce((a, s) => a + s.present!, 0) / (counted.length * kids.length))
          : null;
      const delivery = ratio(held.length, sess.length);
      const coverage = ratio(both.length, kids.length);
      const byTheme: Partial<Record<Theme, number>> = {};
      let total = 0;
      for (const n of raw.notes) {
        if (n.centreId !== c.id) continue;
        total++;
        if (n.theme) byTheme[n.theme] = (byTheme[n.theme] ?? 0) + 1;
      }
      return {
        id: c.id,
        name: c.name,
        sessionsPlanned: sess.length,
        sessionsHeld: held.length,
        enrolled: kids.length,
        attendance,
        sessionsWithoutAttendance: held.length - counted.length,
        withBothScores: both.length,
        movedUp: up,
        missingScores: kids.length - both.length,
        delivery,
        coverage,
        moveRate: ratio(up, both.length),
        health: healthOf(delivery, coverage),
        notes: { total, byTheme },
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const sum = (k: "sessionsPlanned" | "sessionsHeld" | "enrolled" | "withBothScores" | "movedUp" | "missingScores") =>
    centres.reduce((a, c) => a + c[k], 0);
  const withAtt = centres.filter((c) => c.attendance !== null && c.enrolled > 0);
  const attWeight = withAtt.reduce((a, c) => a + c.enrolled, 0);
  return {
    centres,
    totals: {
      sessionsPlanned: sum("sessionsPlanned"),
      sessionsHeld: sum("sessionsHeld"),
      enrolled: sum("enrolled"),
      withBothScores: sum("withBothScores"),
      movedUp: sum("movedUp"),
      missingScores: sum("missingScores"),
      coverage: ratio(sum("withBothScores"), sum("enrolled")),
      moveRate: ratio(sum("movedUp"), sum("withBothScores")),
      attendance: attWeight > 0 ? withAtt.reduce((a, c) => a + c.attendance! * c.enrolled, 0) / attWeight : null,
    },
    isEmpty: centres.length === 0,
  };
}

/** Which claims a funder report could make, and whether the data allows them. */
export function computeClaims(p: Programme): Claim[] {
  const t = p.totals;
  const claims: Claim[] = [];

  claims.push(
    t.enrolled > 0
      ? {
          id: "reach",
          status: "supported",
          claim: `We reached ${t.enrolled} children.`,
          evidence: `Counted from enrolment rows across ${p.centres.length} ${p.centres.length === 1 ? "centre" : "centres"}. This is enrolment, not regular attendance${
            t.attendance !== null ? `; average attendance on session days is about ${pct(t.attendance)}` : "; attendance has not been recorded"
          }.`,
        }
      : { id: "reach", status: "cannot-say", claim: "We reached a number of children.", evidence: "No child records have been added yet." },
  );

  claims.push(
    t.sessionsPlanned > 0
      ? (() => {
          const worst = [...p.centres].filter((c) => c.delivery !== null).sort((a, b) => a.delivery! - b.delivery!)[0];
          return {
            id: "sessions",
            status: "supported" as const,
            claim: `We held ${t.sessionsHeld} of ${t.sessionsPlanned} planned sessions (${pct(t.sessionsHeld / t.sessionsPlanned)}).`,
            evidence: `From session logs.${worst && worst.delivery! < 0.9 ? ` ${worst.name} held ${worst.sessionsHeld} of ${worst.sessionsPlanned}, the lowest.` : ""}`,
          };
        })()
      : { id: "sessions", status: "cannot-say", claim: "We held our planned sessions.", evidence: "No session logs have been added yet." },
  );

  if (t.withBothScores === 0) {
    claims.push({
      id: "change",
      status: "cannot-say",
      claim: "Children moved up reading levels.",
      evidence: t.enrolled > 0 ? "No child has both a baseline and an endline score yet." : "No assessment data has been added yet.",
    });
  } else {
    const strong = (t.coverage ?? 0) >= 0.9;
    const worstCase = t.movedUp / t.enrolled;
    claims.push({
      id: "change",
      status: strong ? "supported" : "weak",
      claim: `${pct(t.moveRate!)} of tested children moved up at least one reading level.`,
      evidence: `${t.movedUp} of ${t.withBothScores} children with both scores. ${
        t.missingScores > 0
          ? `${t.missingScores} children (${pct(t.missingScores / t.enrolled)}) have no endline score. If none of them moved up, the figure for all enrolled children would be ${pct(worstCase)}.`
          : "Every enrolled child has both scores."
      }`,
    });
  }

  claims.push({
    id: "cause",
    status: "cannot-say",
    claim: "The programme caused these gains.",
    evidence:
      "There is no comparison group and no data on how similar children progress without the programme. Say “children in the programme moved up”, not “the programme made them move up”.",
  });

  const eligible = p.centres.filter((c) => c.moveRate !== null && c.withBothScores >= 5);
  if (t.moveRate !== null && eligible.length > 1) {
    const worst = [...eligible].sort((a, b) => a.moveRate! - b.moveRate!)[0];
    if (t.moveRate - worst.moveRate! >= 0.1) {
      const leads = (worst.notes.byTheme["Facilitator cover"] ?? 0) + (worst.notes.byTheme["Venue access"] ?? 0);
      claims.push({
        id: "gap",
        status: "cannot-say",
        claim: `${worst.name}'s lower results are caused by facilitator absence or venue problems.`,
        evidence:
          `${worst.name}: ${pct(worst.moveRate!)} moved up against ${pct(t.moveRate)} overall` +
          (worst.delivery !== null && worst.delivery < 0.9 ? `, with ${worst.sessionsPlanned - worst.sessionsHeld} fewer sessions held` : "") +
          `. ${leads > 0 ? `${leads} field note${leads > 1 ? "s" : ""} mention cover or room access. That is a lead to check with the team, not a finding.` : "No field note explains it, so the cause is unknown."}`,
      });
    }
  }
  return claims;
}
