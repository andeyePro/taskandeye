import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftReviewDiff } from '../.test-output/draft-review.mjs';

const value = (notes = '', title = 'Same', assignee = null) => ({ title, notes, assignee });
const line = (kind, text, omittedCount = 0) => ({ kind, text, omittedCount });
const notesDiff = (saved, draft) => draftReviewDiff(value(saved), value(draft))[0];

test('native example omits identical fields and compacts unchanged blocks', () => {
  assert.deepEqual(draftReviewDiff(value('one\ntwo\nthree\nfour\nfive'), value('one\ntwo\nTHREE\nfour\nfive')), [{
    id: 'notes', label: 'Notes', changeCount: 2,
    lines: [line('omitted', '1', 1), line('context', 'two'), line('deletion', 'three'),
      line('insertion', 'THREE'), line('context', 'four'), line('omitted', '1', 1)]
  }]);
});

test('native example puts largest change first and resolves field ties in source order', () => {
  const fields = draftReviewDiff(value('a\nb\nc', 'Old'), value('x\ny\nz', 'New', 'astra'));
  assert.deepEqual(fields.map(({ id, label, changeCount }) => ({ id, label, changeCount })), [
    { id: 'notes', label: 'Notes', changeCount: 6 },
    { id: 'title', label: 'Title', changeCount: 2 },
    { id: 'assignee', label: 'Assignee', changeCount: 2 }
  ]);
  assert.deepEqual(draftReviewDiff(value('old', 'Old', 'before'), value('new', 'New', 'after')).map(f => f.id),
    ['title', 'notes', 'assignee']);
});

test('native example never duplicates a single context line between edits', () => {
  assert.deepEqual(notesDiff('old one\nshared\nold two', 'new one\nshared\nnew two').lines, [
    line('deletion', 'old one'), line('insertion', 'new one'), line('context', 'shared'),
    line('deletion', 'old two'), line('insertion', 'new two')
  ]);
});

test('equal values, including empty values, have no fields', () => {
  assert.deepEqual(draftReviewDiff(value(), value()), []);
  assert.deepEqual(draftReviewDiff(value('', '', ''), value('', '', '')), []);
  assert.deepEqual(draftReviewDiff(value('a\r\nb\n'), value('a\r\nb\n')), []);
});

test('null assignment uses the native Unassigned presentation fallback', () => {
  assert.deepEqual(draftReviewDiff(value(), value('', 'Same', 'Unassigned')), []);
  assert.deepEqual(draftReviewDiff(value(), value('', 'Same', '')).at(0), {
    id: 'assignee', label: 'Assignee', changeCount: 2,
    lines: [line('deletion', 'Unassigned'), line('insertion', '')]
  });
});

test('empty strings are one line and trailing blank lines are retained', () => {
  assert.deepEqual(notesDiff('', 'new').lines, [line('deletion', ''), line('insertion', 'new')]);
  assert.deepEqual(notesDiff('old', '').lines, [line('deletion', 'old'), line('insertion', '')]);
  assert.deepEqual(notesDiff('a', 'a\n').lines, [line('context', 'a'), line('insertion', '')]);
  assert.deepEqual(notesDiff('a\n', 'a').lines, [line('context', 'a'), line('deletion', '')]);
});

test('only LF splits lines; CRLF, bare CR and other separators retain literal text', () => {
  assert.deepEqual(notesDiff('a\r\nb', 'a\nb').lines, [
    line('deletion', 'a\r'), line('insertion', 'a'), line('context', 'b')
  ]);
  assert.deepEqual(notesDiff('a\rb\u2028c', 'x').lines, [line('deletion', 'a\rb\u2028c'), line('insertion', 'x')]);
});

test('Swift canonical equivalence applies to whole fields including assignees', () => {
  assert.deepEqual(draftReviewDiff(value('café', '\uAC00', 'Å'), value('cafe\u0301', '\u1100\u1161', 'A\u030A')), []);
  assert.deepEqual(draftReviewDiff(value('a\u0315\u0300'), value('a\u0300\u0315')), []);
  assert.equal(notesDiff('①', '1').changeCount, 2);
});

test('canonical line comparisons preserve saved context and verbatim changed strings', () => {
  const saved = Object.freeze(value('old\ne\u0301\n👩‍💻'));
  const draft = Object.freeze(value('new\né\n👩‍💻'));
  assert.deepEqual(draftReviewDiff(saved, draft)[0].lines, [
    line('deletion', 'old'), line('insertion', 'new'), line('context', 'e\u0301'), line('omitted', '1', 1)
  ]);
  assert.deepEqual(notesDiff('old', ' e\u0301 <literal> 😀 ').lines, [
    line('deletion', 'old'), line('insertion', ' e\u0301 <literal> 😀 ')
  ]);
  assert.equal(saved.notes, 'old\ne\u0301\n👩‍💻');
  assert.equal(draft.notes, 'new\né\n👩‍💻');
});

test('LCS ties choose deletion first, preserving the source alignment', () => {
  assert.deepEqual(notesDiff('a\nb', 'b\na').lines, [
    line('deletion', 'a'), line('context', 'b'), line('insertion', 'a')
  ]);
  assert.deepEqual(notesDiff('a\na', 'a').lines, [line('context', 'a'), line('deletion', 'a')]);
});

test('interior matching runs retain both edges and omit only the middle', () => {
  assert.deepEqual(notesDiff('old\na\nb\nc\nend', 'new\na\nb\nc\nEND').lines, [
    line('deletion', 'old'), line('insertion', 'new'), line('context', 'a'),
    line('omitted', '1', 1), line('context', 'c'), line('deletion', 'end'), line('insertion', 'END')
  ]);
  assert.deepEqual(notesDiff('old\na\nb\nend', 'new\na\nb\nEND').lines, [
    line('deletion', 'old'), line('insertion', 'new'), line('context', 'a'), line('context', 'b'),
    line('deletion', 'end'), line('insertion', 'END')
  ]);
});

test('250000 cells still use LCS; larger products use whole-value replacement', () => {
  const old = Array.from({ length: 500 }, (_, i) => `line ${i}`);
  const next = [...old]; next[250] = 'changed';
  const atBound = notesDiff(old.join('\n'), next.join('\n'));
  assert.equal(atBound.changeCount, 2);
  assert.deepEqual(atBound.lines, [line('omitted', '249', 249), line('context', 'line 249'),
    line('deletion', 'line 250'), line('insertion', 'changed'), line('context', 'line 251'), line('omitted', '248', 248)]);
  next.push('extra');
  for (const [before, after] of [[old, next], [next, old]]) {
    const fallback = notesDiff(before.join('\n'), after.join('\n'));
    assert.equal(fallback.changeCount, 1001);
    assert.deepEqual(fallback.lines, [...before.map(text => line('deletion', text)), ...after.map(text => line('insertion', text))]);
  }
});
