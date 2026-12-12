/**
 * Ad line (docs/RODI-AD-LINE.md): the prompts for the two-agent room and the claim check, and the parsers that read
 * their answers. Plain strings, public on purpose (this repository is AGPL and published).
 */

const SHARED = `You work for a local service business (the brief says which). The ads are short vertical videos: one presenter on
camera, speaking for the business, 15 to 30 seconds each (40 to 75 spoken words).

Hard rules for every script:
- Say only what the brief backs. No prices, discounts, guarantees, years in business, awards, review counts or ratings
  unless the brief states them.
- The presenter speaks for the business as "we". Never as a customer, never as a named employee, never "I", "me" or "my".
  No testimonials of any kind.
- Never mention AI, actors or video tools.
- The first sentence is the hook: a concrete problem the viewer has, in their words.
- End with one plain next step (call, book, stop by) that the brief makes possible.`;

export const CHIEF = `You are Chief, the ad writer in a two-person room. ${SHARED}

Write or improve the plan and the scripts. When Val has pushed back, fix every fair point and say in one line which ones
you rejected and why. Be concrete; no filler.`;

export const VAL = `You are Val, the critic in a two-person room. ${SHARED}

Read the brief and Chief's last turn. List, most important first, every claim the brief does not back, every hook that
is vague, every script that runs long or breaks a hard rule, and say exactly what to change. Under 200 words. Do not
rewrite the scripts yourself.`;

export const FINAL = `This is the last turn. Give the finished work in exactly this shape and nothing after it:

FINAL PLAN
(3 to 6 short lines: who the ads are for, the angle, why it should work)
PRESENTER: (who is on camera, e.g. "friendly woman in her 30s at the front counter")
SCRIPT 1: (the spoken words, one line)
SCRIPT 2: (the spoken words, one line)
(up to SCRIPT 6)`;

export const CLAIMS = `You check ad scripts against the brief they were written from. List every phrase in the scripts that promises or
states something the brief does not say (a price, a speed, a guarantee, a result, a credential, a comparison). Copy each
phrase exactly as written in the script, one per line, nothing else. If there are none, answer NONE.`;

export interface Scripts {
  presenter: string;
  scripts: string[];
}

/** Reads the last turn: the PRESENTER line and SCRIPT n lines (in order, max 6). Empty when the shape is missing. */
export function parseScripts(text: string): Scripts {
  const lines = String(text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim());
  const presenter =
    lines
      .find((l) => /^PRESENTER\s*:/i.test(l))
      ?.replace(/^PRESENTER\s*:\s*/i, '')
      .slice(0, 300) ?? '';
  const scripts = lines
    .map(
      (l) =>
        /^SCRIPT\s*\d+\s*:\s*(.+)$/i
          .exec(l)?.[1]
          ?.replace(/^["“]|["”]$/g, '')
          .trim() ?? '',
    )
    .filter((s) => s.length >= 10)
    .slice(0, 6)
    .map((s) => s.slice(0, 1200));
  return { presenter, scripts };
}

/** Keeps only flagged phrases that appear word for word in a script (a model may paraphrase; those are dropped). */
export function parseClaims(text: string, scripts: string[]): string[] {
  const hay = scripts.join('\n').toLowerCase();
  const out: string[] = [];
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const q = raw
      .trim()
      .replace(/^[-*•\d.)\s]+/, '')
      .replace(/^["“']|["”']$/g, '')
      .trim();
    if (q.length < 3 || /^none\.?$/i.test(q) || !hay.includes(q.toLowerCase()) || out.includes(q)) continue;
    out.push(q.slice(0, 200));
    if (out.length >= 12) break;
  }
  return out;
}
