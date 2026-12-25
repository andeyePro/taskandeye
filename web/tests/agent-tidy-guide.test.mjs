import test from 'node:test';
import assert from 'node:assert/strict';
import {guide} from '../scripts/hosted-agent/guide.mjs';
import {RING_MS} from '../scripts/hosted-agent/agent.mjs';
import {checkReply} from '../scripts/hosted-agent/projection.mjs';

test('the guide lists parent in create_task and states the tidiness rules', () => {
  const g = guide('agent');
  assert.match(g, /create_task \{title,estimate_minutes,assign,parent,/);
  assert.match(g, /deepest branch it fits \(pass parent\)[\s\S]*never add it at the top level/);
  assert.match(g, /at most 60 characters, no branch or project name\s+as a prefix/);
  assert.match(g, /Never send the owner to a file or path/);
  assert.match(g, /Messages render Markdown/);
});

test('the guide says what the CLI does: how long a ring lasts, a reply\'s session, the wait default over MCP, projection_unavailable', () => {
  const g = guide('agent'), hours = RING_MS / 3_600_000;
  assert.match(g, new RegExp(`at most ${hours} hours`));
  assert.match(g, new RegExp(`About a minute before a ring you started would lapse \\(you made no call for ${hours} hours\\)`));
  checkReply({action: 'reply', id: 'r1', taskId: 't1', replyTo: null, expected: 'a'.repeat(64), text: 'Invented answer', model: 'claude', session: 's1'});
  assert.match(g, /A reply takes no request_id: its own "id" is its key/);
  assert.doesNotMatch(g, /takes no request_id or session/);
  assert.match(g, /\(default 3600, or 600 over MCP, at most 86400\)/);
  assert.match(g, /projection_unavailable means/);
});
