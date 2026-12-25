import type { Workspace } from './model';
import { sizeLabel, utf8Size } from './message-length';

export const DOC_MAX_BYTES = 8 * 1024 * 1024;
export const sealedBytes = (envelope: { c: string; h: unknown }): number => 12 + 64 + JSON.stringify(envelope.h).length + Math.floor(envelope.c.length * 3 / 4);

const named = (title: string | undefined): string => `“${(title?.trim() || 'Untitled task').slice(0, 40)}”`;
// The single largest part of the workspace, as a person names it, so the refusal says what to shorten. Sizes are of the
// JSON text, which is what the document is made of before it is compressed.
function biggestPart(w: Workspace): { what: string; bytes: number } | null {
  const title = (id: string) => w.tasks.find(t => t.id === id)?.title;
  const parts: { what: string; size: number; value: unknown }[] = [];
  for (const t of w.tasks) parts.push({ what: `the task ${named(t.title)}`, size: JSON.stringify(t).length, value: t });
  for (const m of w.messages ?? []) parts.push({ what: `a message on ${named(title(m.taskId))}`, size: JSON.stringify(m).length, value: m });
  for (const d of w.drafts ?? []) parts.push({ what: `the draft on ${named(title(d.taskId))}`, size: JSON.stringify(d).length, value: d });
  for (const d of w.editDrafts ?? []) parts.push({ what: 'an edit draft', size: JSON.stringify(d).length, value: d });
  const top = parts.reduce<(typeof parts)[number] | null>((a, p) => !a || p.size > a.size ? p : a, null);
  return top && { what: top.what, bytes: utf8Size(JSON.stringify(top.value)) };
}
// One line: what is too big, and how much.
export function tooBigLine(w: Workspace): string {
  const top = biggestPart(w);
  return top && top.bytes > 64 * 1024
    ? `Can’t sync: ${top.what} is ${sizeLabel(top.bytes)}. Shorten or delete it; your other work is safe here.`
    : `Can’t sync: your workspace is over the ${sizeLabel(DOC_MAX_BYTES)} limit. Delete some of it; your work is safe here.`;
}
