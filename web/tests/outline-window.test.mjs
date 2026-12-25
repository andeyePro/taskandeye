import test from 'node:test';
import assert from 'node:assert/strict';
import {OutlineWindow} from '../.test-output/outline-window.mjs';

const rows = count => Array.from({length: count}, (_, i) => ({id: `r${i}`}));

test('empty, hidden and negative scroll positions produce bounded ranges', () => {
  const view = new OutlineWindow(2);
  assert.deepEqual(view.window(0, 0), {start: 0, end: 0, top: 0, bottom: 0, total: 0});
  view.setRows(rows(4), 'a');
  assert.deepEqual(view.window(-90, 0), {start: 0, end: 3, top: 0, bottom: 44, total: 176});
});

test('measured heights drive spacers, offsets and anchored reveal', () => {
  const view = new OutlineWindow(1);
  view.setRows(rows(5), 'a');
  assert.equal(view.measure([{id: 'r0', height: 60}, {id: 'r1', height: 30}, {id: 'r3', height: 70}]), true);
  assert.equal(view.measure([{id: 'r0', height: 60}, {id: 'r2', height: 0}]), false);
  assert.equal(view.offset('r2'), 90);
  assert.deepEqual(view.window(65, 45), {start: 0, end: 4, top: 0, bottom: 44, total: 248});
  assert.ok(Math.abs(view.reveal('r2', 90) - (90 + 44 / 3 - 90 / 3)) < 1e-9);
  assert.equal(view.offset('missing'), null);
});

test('binary seeking reaches first, middle and last rows and clamps viewport', () => {
  const view = new OutlineWindow(0);
  view.setRows(rows(100), 'a');
  assert.equal(view.window(0, 44).start, 0);
  assert.equal(view.window(2200, 44).start, 50);
  assert.equal(view.window(99999, 44).start, 99);
  assert.equal(view.window(99999, 44).end, 100);
});

test('same-scope reorder preserves ID heights; new scope resets them', () => {
  const view = new OutlineWindow(0);
  view.setRows(rows(3), 'a');
  view.measure([{id: 'r2', height: 80}]);
  view.setRows([{id: 'r2'}, {id: 'r0'}], 'a');
  assert.equal(view.offset('r0'), 80);
  assert.equal(view.window(0, 500).total, 124);
  view.setRows([{id: 'r2'}, {id: 'r0'}], 'b');
  assert.equal(view.window(0, 500).total, 88);
});

test('ten thousand rows keep exact bounds and bounded visible output', () => {
  const view = new OutlineWindow();
  view.setRows(rows(10000), 'large');
  view.measure([{id: 'r0', height: 90}, {id: 'r5000', height: 60}, {id: 'r9999', height: 70}]);
  const range = view.window(220044, 600);
  assert.equal(range.start, 4991);
  assert.equal(range.total, 440088);
  assert.equal(view.offset('r9999'), 440018);
  assert.ok(range.end - range.start <= 40);
});

test('a row already wholly in view is left where it is; one cut off or near moves the pane just enough; one far off is placed a third down; an unlisted row is null', () => {
  const view = new OutlineWindow(1);
  view.setRows(rows(100), 'a');
  view.measure(rows(100).map(r => ({id: r.id, height: 40})));
  assert.equal(view.placed('r12', 400, 480), 480, 'r12 spans 480 to 520, in view from 480');
  assert.equal(view.placed('r12', 400, 160), 160, 'in view from 160 to 560');
  assert.equal(view.placed('r12', 400, 500), 480, 'cut off at the top: the pane moves up by the hidden 20');
  assert.equal(view.placed('r10', 400, 0), 40, 'the row just below the pane, as an arrow key reaches it: the pane moves by that row');
  assert.equal(view.placed('r19', 400, 0), 400, 'a pane below: still just far enough');
  assert.equal(view.placed('r20', 400, 0), view.reveal('r20', 400), 'further: a third down');
  assert.equal(view.placed('r5', 400, 500), 200, 'above, within a pane: to the top of the pane');
  assert.equal(view.placed('r50', 400, 0), view.reveal('r50', 400), 'far below, so placed');
  assert.equal(view.placed('r0', 400, 0), 0, 'the first row, in view at the top, does not move the pane');
  assert.equal(view.placed('r1', 400, 0), 0, 'a row near the top is not scrolled to the top by being pressed');
  assert.equal(view.placed('nowhere', 400, 0), null);
});

test('rows not yet measured come above the window first, nearest first; a height equal to the estimate still counts as measured', () => {
  const view = new OutlineWindow(0);
  view.setRows(rows(6), 'a');
  assert.equal(view.measure([{id: 'r2', height: 44}, {id: 'r4', height: 50}]), true);
  assert.deepEqual(view.unmeasured(3, 10), ['r1', 'r0', 'r3', 'r5']);
  assert.deepEqual(view.unmeasured(3, 2), ['r1', 'r0']);
  assert.deepEqual(view.unmeasured(0, 10), ['r0', 'r1', 'r3', 'r5']);
});
