// How an agent stopped on a permission question reads in the app (src/agent-permission.ts). Invented questions only.
import test from 'node:test';
import assert from 'node:assert/strict';
const {PERMISSION_ASK, isPermissionAsk, waitingText} = await import('../.test-output/agent-permission.mjs');

test('only an unanswered permission question makes the agent "waiting for your answer"', () => {
  const ask = (question, answered_at = null) => ({question, answered_at});
  assert.equal(isPermissionAsk(ask(PERMISSION_ASK + 'Claude Code is stopped')), true);
  assert.equal(isPermissionAsk(ask(PERMISSION_ASK + 'Claude Code is stopped', 5)), false, 'answered');
  assert.equal(isPermissionAsk(ask('Which colour?')), false, 'an ordinary question');
  const hook = (question, answered_at = null) => ({question, answered_at, default: 'Deny', options: ['Allow', 'Deny']});
  assert.equal(isPermissionAsk(hook('Let Claude take screenshots')), true, 'the hook\'s Allow / Deny question');
  assert.equal(isPermissionAsk(hook('Let Claude take screenshots', 5)), false, 'answered');
  assert.equal(isPermissionAsk({...hook('Let me know which?'), options: ['Yes', 'No']}), false, 'other options');
  assert.equal(waitingText('Claude · Music'), 'Claude · Music is waiting for your answer');
});
