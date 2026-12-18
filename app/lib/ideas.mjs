// Turns whatever an AI (ChatGPT, Grok, Claude, Gemini...) wrote into separate ideas.
const ITEM = /^\s*(?:\d+[.)]|[-*•–]|#{1,6})\s+/;

export function splitIdeas(text) {
  const lines = String(text ?? '').replace(/\r/g, '').split('\n');
  const hasList = lines.some((l) => ITEM.test(l));
  const out = [];
  if (hasList) {
    let cur = null;
    for (const l of lines) {
      if (ITEM.test(l)) { if (cur) out.push(cur); cur = l.replace(ITEM, ''); }
      else if (cur !== null && l.trim() && /^\s/.test(l)) cur += '\n' + l.trim();
      else if (cur !== null && !l.trim()) { out.push(cur); cur = null; }
      else if (cur !== null) { out.push(cur); cur = null; }
    }
    if (cur) out.push(cur);
  } else {
    out.push(...String(text ?? '').split(/\n\s*\n/));
  }
  return out.map((s) => s.trim()).filter((s) => s.length >= 3);
}

export function ideaTitle(idea) {
  let t = String(idea).split('\n')[0].replace(/^#+\s*/, '').replace(/\*\*|__/g, '').trim();
  t = t.split(/\s[–—-]\s|:\s/)[0].trim();
  return t.length > 80 ? t.slice(0, 77).trimEnd() + '…' : t;
}

// The part of an idea after its title, cleaned of markdown, for a one-line preview.
export function ideaBlurb(idea) {
  const clean = String(idea).replace(/\*\*|__|^#+\s*/gm, '').trim();
  const first = clean.split('\n')[0];
  const m = first.match(/^(.*?)(\s[–—-]\s|:\s)(.*)$/);
  const rest = [m ? m[3] : '', ...clean.split('\n').slice(1)].join(' ').replace(/\s+/g, ' ').trim();
  return rest.length > 140 ? rest.slice(0, 137).trimEnd() + '…' : rest;
}
