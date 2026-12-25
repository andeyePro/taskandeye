import{linkPlace}from'./app-links';
// Plain text only: rendering never fetches a URL or interprets markup.
export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));

export function plainLinks(text: string): string {
  const parts: string[] = [];
  let cursor = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"'`\\\u0000-\u001f\u007f]+|(?:\/(?:app)?)?#(?:t\/[a-z0-9-]*[0-9a-f]{8}(?:\/[0-9a-f-]{8,36})?|(?:settings|time)(?:\/[a-z0-9/-]*)?)(?![\p{L}\p{N}_-])/giu)) {
    const start = match.index;
    // Do not turn embedded schemes (e.g. javascript:https://...) into links.
    if (start && /[\p{L}\p{N}_@:/.-]/u.test(text[start - 1])) continue;
    let url = match[0];
    // A place in Task&I by its short form alone.
    if (/^\/?(?:app)?#/i.test(url)) {
      const place = linkPlace(url, '');
      if (place) { parts.push(escapeHtml(text.slice(cursor,start)), `<a href="${escapeHtml(place.href)}">${escapeHtml(url)}</a>`); cursor = start + url.length; }
      continue;
    }
    const balance = new Map<string, number>([[')',0],[']',0],['}',0]]);
    for (const c of url) {
      const close = ({'(':')','[':']','{':'}'} as Record<string,string>)[c];
      if (close) balance.set(close, balance.get(close)! + 1);
      else if (balance.has(c)) balance.set(c, balance.get(c)! - 1);
    }
    while (url && (/[.,!;]/.test(url.at(-1)!) || (balance.has(url.at(-1)!) && balance.get(url.at(-1)!)! < 0))) {
      const last = url.at(-1)!;
      if (balance.has(last)) balance.set(last, balance.get(last)! + 1);
      url = url.slice(0,-1);
    }
    try {
      const parsed = new URL(url);
      if (!['http:','https:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) continue;
    } catch { continue; }
    parts.push(escapeHtml(text.slice(cursor,start)), `<a href="${escapeHtml(url)}"${linkPlace(url, '')?.external === false ? '' : ' target="_blank" rel="noopener noreferrer"'}>${escapeHtml(url)}</a>`);
    cursor = start + url.length;
  }
  parts.push(escapeHtml(text.slice(cursor)));
  return parts.join('');
}
