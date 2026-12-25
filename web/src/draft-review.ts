interface DraftReviewValue {
  title: string;
  notes: string;
  assignee: string | null;
}

interface DraftReviewLine {
  kind: 'context' | 'insertion' | 'deletion' | 'omitted';
  text: string;
  omittedCount: number;
}

interface DraftReviewField {
  id: 'title' | 'notes' | 'assignee';
  label: string;
  changeCount: number;
  lines: DraftReviewLine[];
}

type RawLine = Pick<DraftReviewLine, 'kind' | 'text'>;

// Swift String equality is canonically equivalent. Normalize comparison keys only;
// displayed text remains verbatim. Unicode versions can differ between runtimes.
export function draftReviewTextEqual(left: string, right: string): boolean {
  return left.normalize('NFC') === right.normalize('NFC');
}

function lineDiff(old: string[], next: string[]): RawLine[] {
  if (next.length > Math.floor(250_000 / old.length)) {
    return [
      ...old.map(text => ({ kind: 'deletion' as const, text })),
      ...next.map(text => ({ kind: 'insertion' as const, text }))
    ];
  }
  const oldKeys = old.map(text => text.normalize('NFC'));
  const nextKeys = next.map(text => text.normalize('NFC'));
  const table = Array.from({ length: old.length + 1 }, () => new Uint32Array(next.length + 1));
  for (let i = old.length - 1; i >= 0; i--) {
    for (let j = next.length - 1; j >= 0; j--) {
      table[i][j] = oldKeys[i] === nextKeys[j]
        ? table[i + 1][j + 1] + 1
        : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const result: RawLine[] = [];
  let i = 0, j = 0;
  while (i < old.length || j < next.length) {
    if (i < old.length && j < next.length && oldKeys[i] === nextKeys[j]) {
      result.push({ kind: 'context', text: old[i] });
      i++; j++;
    } else if (j < next.length && (i === old.length || table[i][j + 1] > table[i + 1][j])) {
      result.push({ kind: 'insertion', text: next[j++] });
    } else {
      result.push({ kind: 'deletion', text: old[i++] });
    }
  }
  return result;
}

function compact(lines: RawLine[]): DraftReviewLine[] {
  const result: RawLine[] = [];
  let index = 0;
  while (index < lines.length) {
    if (lines[index].kind !== 'context') {
      result.push(lines[index++]);
      continue;
    }
    const start = index;
    while (index < lines.length && lines[index].kind === 'context') index++;
    const count = index - start;
    const keepFirst = start > 0 ? 1 : 0;
    const keepLast = index < lines.length ? 1 : 0;
    if (count === 1 && keepFirst === 1 && keepLast === 1) {
      result.push(lines[start]);
      continue;
    }
    const omitted = count - keepFirst - keepLast;
    if (keepFirst) result.push(lines[start]);
    if (omitted > 0) result.push({ kind: 'omitted', text: String(omitted) });
    if (keepLast) result.push(lines[index - 1]);
  }
  return result.map(line => ({ ...line, omittedCount: line.kind === 'omitted' ? Number(line.text) : 0 }));
}

/** Presentation-only port of b8dc0a2 DraftReviewDiff; does not change saved data. */
export function draftReviewDiff(saved: DraftReviewValue, draft: DraftReviewValue): DraftReviewField[] {
  const candidates: { id: DraftReviewField['id']; label: string; saved: string; draft: string }[] = [
    { id: 'title', label: 'Title', saved: saved.title, draft: draft.title },
    { id: 'notes', label: 'Notes', saved: saved.notes, draft: draft.notes },
    { id: 'assignee', label: 'Assignee', saved: saved.assignee ?? 'Unassigned', draft: draft.assignee ?? 'Unassigned' }
  ];
  const fields: DraftReviewField[] = [];
  for (const candidate of candidates) {
    if (draftReviewTextEqual(candidate.saved, candidate.draft)) continue;
    const raw = lineDiff(candidate.saved.split('\n'), candidate.draft.split('\n'));
    fields.push({
      id: candidate.id,
      label: candidate.label,
      changeCount: raw.reduce((count, line) => count + Number(line.kind === 'insertion' || line.kind === 'deletion'), 0),
      lines: compact(raw)
    });
  }
  // Stable sort retains title/notes/assignee order when change counts tie.
  return fields.sort((left, right) => right.changeCount - left.changeCount);
}
