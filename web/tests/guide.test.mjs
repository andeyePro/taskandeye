// "Learn to use Task&I" (src/guide-steps.ts, src/sample.ts, src/app/guide.ts): what is kept is plain words, only its own words are drawn, an
// earlier build's guide becomes today's only where nobody has touched it, and a finished one is told from one that isn't.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './helpers/app-module.mjs';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const m = await loadApp("export * from './src/guide-steps.ts';export{OLD_GUIDES}from'./src/old-guide.ts';export{finishedGuide,withTodaysGuide,withoutAiStep,throwaway,onlySample}from'./src/sample.ts';export{newTask,workspace,validate}from'./src/model.ts';export{refuse,skipped}from'./src/energy.ts';export{guideHtml}from'./src/app/guide.ts';export{bold}from'./src/app/guide-text.ts';", ['guide', 'bar-glyphs', 'help-button']);
const texts = m.guideTexts(false), old = g => { const w = m.workspace('empty');w.tasks = g.map(t => ({ ...m.newTask(t.title), context: t.context, bodyEnergy: 1, mindEnergy: 1 }));for (const t of w.tasks.slice(1)) t.parent = w.tasks[0].id;w.tasks[1].priority = 1;return m.validate(w); };
const at = title => texts.steps.find(s => s.title === title), day = (y, mo, d) => new Date(y, mo - 1, d, 12).getTime();
const names = w => w.tasks.map(t => t.title);

test('it is few steps, each short, and reads as plain words with nothing of the drawing in them', () => {
  assert.ok(texts.steps.length <= 8);assert.equal(m.guideTexts(true).steps.length, texts.steps.length - 1);
  for (const t of [texts.parent, ...texts.steps, ...m.guideTexts(true).steps]) { assert.doesNotMatch(t.context, /[{}<>]|undefined/, t.title);assert.ok(t.context.length <= 620, `${t.title}: ${t.context.length}`); }
  const all = JSON.stringify(texts);assert.doesNotMatch(all, /Without Plus|bottom left|\+ (?:by|at)|Delete/);assert.doesNotMatch(JSON.stringify(m.guideTexts(true)), /\bAI\b|Claude|agent/i);
  assert.match(texts.steps[0].context, /Press the circle left of the task title[\s\S]*Press › at the top left or bottom right/);
});
test('each of its texts is drawn, › always in its circle and named for a screen reader, and one way through on each size', () => {
  for (const t of [texts.parent, ...texts.steps, ...m.guideTexts(true).steps]) { const h = m.guideHtml(t.context);assert.ok(h, t.title);assert.doesNotMatch(h.replace(/<svg[\s\S]*?<\/svg>/g, ''), /›|\{\w+\}/, t.title); }
  assert.match(m.guideHtml(texts.steps[0].context), /<span class="visually-hidden">Next<\/span><span aria-hidden="true" data-guide-picture="next" class="guide-control guide-next">/);
  const add = m.guideHtml(texts.steps[1].context);assert.equal((add.match(/<li class="guide-phone">/g) ?? []).length, 1);assert.equal((add.match(/<li class="guide-wide">/g) ?? []).length, 1);assert.match(m.guideHtml(at('Keep your tasks safe').context), /<button type="button" class="guide-open" data-guide-backup>Set up backups<\/button><\/p><\/li><li>/, 'the button is in the step that names it');
});
test('the last step says where to ask what something does, with ? drawn, and with AI hidden the step that is last then says it', () => {
  for (const noAi of [false, true]) {
    const all = m.guideTexts(noAi).steps, last = all.at(-1).context;assert.match(last, /\nNot sure what something does\? Press \?\.\nThat was the last step\./);
    assert.equal(all.filter(s => s.context.includes('Not sure what')).length, 1);assert.match(m.guideHtml(last), /Press <span class="visually-hidden">Help<\/span><span aria-hidden="true" data-guide-picture="help"[^>]*><svg[\s\S]*?<\/svg><\/span>\.<\/p>/);
  }
});
test('nobody else’s words are drawn: not a word changed, nor what the drawing is written in', () => {
  for (const no of [texts.steps[0].context + ' ', texts.steps[0].context.replace('circle', 'ring'), '{next}', 'Press › {next}', '<button data-guide-backup>x</button>', '']) assert.equal(m.guideHtml(no), null, no);
});
test('Help and the guide show Next in its circle where they name it, and leave a way through Settings as it is', () => {
  assert.match(m.bold('Press **Next** to go on.'), /guide-next[\s\S]*<strong>Next<\/strong>/);assert.match(m.bold('“› skips this until you’re at Studio”'), /guide-next[\s\S]*Next<\/span> skips/);
  assert.equal(m.bold('**Settings** › **Keys and buttons**'), '<strong>Settings</strong> › <strong>Keys and buttons</strong>');assert.equal(m.bold('Settings › Agents'), 'Settings › Agents');
});
test('an earlier guide nobody has touched becomes today’s in the same tasks, the same on every device; anything done to it keeps it', () => {
  for (const g of m.OLD_GUIDES) for (const noAi of [false, true]) {
    const w = old(g), own = { ...m.newTask('Invented own'), id: 'own' };w.tasks.push(own);
    const now = m.withTodaysGuide(w, noAi);assert.deepEqual(names(now), ['Learn to use Task&I', ...m.guideTexts(noAi).steps.map(s => s.title), 'Invented own']);
    const kept = Math.min(g.length, now.tasks.length - 1);assert.deepEqual(now.tasks.slice(0, kept).map(t => t.id), w.tasks.slice(0, kept).map(t => t.id), 'the same tasks');assert.equal(now.tasks.at(-1), own);
    assert.equal(new Set(now.tasks.map(t => t.id)).size, now.tasks.length);assert.ok(now.tasks.slice(1, -1).every(t => t.parent === w.tasks[0].id && t.priority === 1 && t.bodyEnergy === 1 && t.mindEnergy === 1));m.validate(now);assert.ok(m.onlySample({ ...now, tasks: now.tasks.slice(0, -1) }));
    assert.deepEqual(m.withTodaysGuide(w, noAi), now);assert.equal(m.withTodaysGuide(now, noAi), now, 'once');
  }
  const touch = f => [0, 4, 6, 8].every(i => { const w = old(m.OLD_GUIDES[i]);f(w);return m.withTodaysGuide(w, false) === w; });
  for (const f of [w => { w.tasks[2].bodyEnergy = 10; }, w => { w.tasks[1].state = 'done'; }, w => { w.tasks[3].context += ' Mine.'; }, w => { w.tasks[2].title = 'Mine'; }, w => { w.tasks[2].tags = ['home']; }, w => { w.tasks[4].due = 1e12; }, w => { w.tasks[1].holdUntil = 5; }, w => { w.tasks.pop(); }, w => { w.tasks[2].parent = null; },
    w => { w.tasks.push({ ...m.newTask('Mine'), parent: w.tasks[2].id }); }, w => { w.tasks.push({ ...m.newTask('Mine'), dependencies: [w.tasks[2].id] }); }, w => { w.tasks[2].edited = { priority: 5 }; }, w => { w.focus = { taskId: w.tasks[0].id, startedAt: 1 }; },
    w => { w.entries = [{ id: 'e', taskId: w.tasks[1].id, start: 1, end: 2 }]; }, w => { w.messages = [{ id: 'm', taskId: w.tasks[1].id, author: 'local', model: null, createdAt: 1, text: 'Hello', replyTo: null }]; }]) assert.equal(touch(f), true, String(f));
});
test('hiding AI takes its step away, and the one before says it is the last', () => {
  const w = m.workspace('steps', false), hidden = m.withoutAiStep(w);assert.deepEqual(hidden.tasks.map(t => [t.title, t.context]), m.workspace('steps', true).tasks.map(t => [t.title, t.context]));assert.equal(m.onlySample(hidden), true);
});
test('finished is every step ticked or let go, today’s or an earlier one’s, whatever of his is in it', () => {
  for (const w of [m.workspace('steps', false), old(m.OLD_GUIDES[0])]) {
    assert.equal(m.finishedGuide(w), undefined);w.tasks.slice(1).forEach(t => { t.state = 'done'; });assert.equal(m.finishedGuide(w).guide.id, w.tasks[0].id);w.tasks[2].state = 'dropped';assert.ok(m.finishedGuide(w));
    w.tasks.push({ ...m.newTask('Mine'), parent: w.tasks[0].id });assert.deepEqual(m.finishedGuide(w).own, [w.tasks.at(-1).id], 'his own comes out first');w.tasks.pop();w.tasks[0].title = 'My guide';assert.equal(m.finishedGuide(w), undefined);
  }
});
test('the year ahead is in one title alone: from 15 January it is the next, and any year is still the guide’s own', () => {
  for (const [now, year] of [[day(2026, 12, 26), 2027], [day(2027, 1, 14), 2027], [day(2027, 1, 15), 2028], [day(2027, 2, 1), 2028]]) {
    const g = m.guideTexts(false, now);assert.equal(g.steps[3].title, `Work out what to do in ${year}`);assert.doesNotMatch(JSON.stringify([g.parent, ...g.steps].map(s => s.context)), /20\d\d|\{year\}/);
  }
  for (const noAi of [false, true]) {
    const made = m.guideTexts(noAi, day(2026, 12, 26)), w = old([made.parent, ...made.steps]), later = m.withTodaysGuide(w, noAi, day(2027, 1, 15));
    assert.equal(m.withTodaysGuide(w, noAi, day(2027, 1, 14)), w, 'nothing to do');assert.deepEqual(names(later), names(w).map(t => t.replace('2027', '2028')));assert.deepEqual(later.tasks.map(t => t.id), w.tasks.map(t => t.id));
    for (const x of [w, later]) { assert.equal(m.onlySample(x), true);x.tasks.slice(1).forEach(t => { t.state = 'done'; });assert.ok(m.finishedGuide(x)); }
  }
  const mine = old([m.guideTexts(false, day(2026, 12, 26)).parent, ...m.guideTexts(false, day(2026, 12, 26)).steps]);mine.tasks[1].state = 'done';assert.equal(m.withTodaysGuide(mine, false, day(2027, 1, 15)), mine, 'one he has begun keeps its year');
  mine.tasks[4].title = 'Work out what to do in the garden';assert.equal(m.onlySample(mine), false);
});
test('too tired for the two about it, › still has every other step, and the guide ends without them, which are then his', () => {
  for (const [a, b] of [['body', 'mind'], ['body', 'body'], ['mind', 'mind']]) {
    const w = m.workspace('steps', false), [house, plans] = [w.tasks[3], w.tasks[4]], now = Date.now();assert.match(house.title, /housework/);assert.match(plans.title, /^Work out/);
    m.refuse(w, a, house.id, now);m.refuse(w, b, plans.id, now + 1);assert.deepEqual([...m.skipped(w, now + 2).keys()].sort(), [house.id, plans.id].sort());
    const others = w.tasks.slice(1).filter(t => t !== house && t !== plans);others.slice(1).forEach(t => { t.state = 'done'; });assert.equal(m.finishedGuide(w), undefined);others[0].state = 'done';
    assert.deepEqual(m.finishedGuide(w).later, [house.id, plans.id]);assert.deepEqual(m.finishedGuide(w).own, [house.id, plans.id]);
    assert.equal(m.skipped(w, now + 3 * 7200000).size, 0, 'both are back after a rest');
  }
  const w = m.workspace('steps', false);w.tasks.slice(1).forEach(t => { t.state = /housework/.test(t.title) ? 'open' : 'done'; });assert.equal(m.finishedGuide(w), undefined, 'one not yet pressed is still to do');
});
