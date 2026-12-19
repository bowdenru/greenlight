// Brand check for captions, from the park's brand folder (Warner Bros. guidelines, the franchise
// Brand Standards doc and the Jellystone Park Zion 2027 brand standards). Pure functions, so the
// version form, the reviewer's view and the MCP server all give the same answer.
// level 'fix' = breaks a Warner Bros. rule; 'check' = worth a second look.

export const MARKS = [
  { full: 'Jellystone Park', short: /\bJellystone\b(?!\s+Park)/i },
  { full: 'Yogi Bear', short: /\bYogi\b(?!\s+Bear)/i },
  { full: 'Cindy Bear', short: /\bCindy\b(?!\s+Bear)/ },
  { full: 'Ranger Smith', short: /\bRanger\b(?!\s+Smith)/ },
  { full: 'Boo Boo', short: /\bBoo\s+Boo\s+Bear\b/i },
];

/** The legal line, with the season code for the year it goes out: (s26) in 2026, (s27) from Jan 1, 2027. */
export function legalLine(when = new Date()) {
  const yy = String(Number(when.toLocaleString('en-US', { timeZone: 'America/Denver', year: 'numeric' })) % 100).padStart(2, '0');
  return `YOGI BEAR and all related characters and elements © & ™ Hanna-Barbera. (s${yy})`;
}

const RESTRICTED = /\b(beer|wine|cocktails?|margaritas?|vodka|whiskey|tequila|booze|alcohol|vap(e|ing)|cigar(ette)?s?|smok(e|ing)|guns?)\b/i;

/** Problems in a caption, in plain words. Hashtags and @handles are skipped. */
export function brandIssues(caption) {
  const out = [];
  if (!caption) return out;
  const text = caption.replace(/[#@][\p{L}\p{N}_]+/gu, ' ');
  for (const m of MARKS) {
    const hit = text.match(m.short);
    if (hit) out.push({ level: 'fix', text: m.full === 'Boo Boo' ? 'Write "Boo Boo", never "Boo Boo Bear".' : `Write the full name "${m.full}", not "${hit[0]}".` });
  }
  for (const name of ['Jellystone Park', 'Yogi Bear', 'Boo Boo', 'Cindy Bear', 'Ranger Smith']) {
    const re = new RegExp(`${name.replace(' ', '\\s+')}(™)?(\\s*['’]s\\b)?`, 'gi');
    const uses = [...text.matchAll(re)];
    if (!uses.length) continue;
    const plain = uses.filter((u) => !u[2]);
    if (uses.some((u) => u[1] && u[2])) out.push({ level: 'fix', text: `No ™ on a possessive: write "${name}'s", not "${name}™'s".` });
    if (plain.length && !plain[0][1]) out.push({ level: 'fix', text: `Add ™ to the first "${name}": ${name}™.` });
  }
  if (/Jellystone\s+Parks\b/i.test(text)) out.push({ level: 'fix', text: 'Jellystone Park is never plural. Try "Jellystone Park™ locations".' });
  if (RESTRICTED.test(text)) out.push({ level: 'check', text: 'Mentions alcohol, smoking or weapons. Characters can never appear with these; say "adult beverages" if you must.' });
  return out;
}
