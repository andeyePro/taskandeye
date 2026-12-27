import { type Workspace, declareFeatures } from '../model';
import type { MessageCheck } from '../message-checks';
import { b64url, utf8 } from '../e2ee';

export const WAKE_LABEL = 'Claude (wakes)';
export type WakeKey = { routine: string; token: string };
export type WakeSaid = { started: boolean; at: number | null; count: number; limit: number; next_at?: number; why?: 'joined' | 'spaced' | 'limited' | 'tried'; tell?: true; session?: string };

const id = (gid: string) => `wake:${gid}`, rowsOf = (w: Pick<Workspace, 'messageChecks'>, gid: string) => (w.messageChecks ?? []).filter(r => r.message === id(gid));
export function wakeKey(w: Pick<Workspace, 'messageChecks'>, gid: string): WakeKey | null {
  const row = rowsOf(w, gid).sort((a, b) => b.line - a.line)[0];
  try { const x = JSON.parse(row?.text ?? 'null') as Partial<WakeKey> | null;return typeof x?.routine === 'string' && typeof x.token === 'string' ? { routine: x.routine, token: x.token } : null; } catch { return null; }
}
export function keepWakeKey(w: Workspace, gid: string, key: WakeKey | null, now: number): void {
  const rows = rowsOf(w, gid);if (!key && !rows.length) return;
  const at = Math.max(now, ...rows.map(r => r.line + 1)), row: MessageCheck = { message: id(gid), line: at, text: JSON.stringify(key ?? {}), who: 'owner', at };
  w.messageChecks = [...(w.messageChecks ?? []).filter(r => !rows.includes(r)), row];declareFeatures(w);
}
export const routineIn = (text: string): string | null => /\btrig_[A-Za-z0-9]{10,64}(?![A-Za-z0-9])/.exec(text)?.[0] ?? null;
export const tokenIn = (text: string): string | null => /\bsk-ant-oat01-[A-Za-z0-9_-]{20,400}(?![A-Za-z0-9_-])/.exec(text)?.[0] ?? null;

export const setupScript = (origin: string, connection: string): string => `#!/bin/bash
mkdir -p /opt/taskandi
echo ${b64url(utf8(connection))} | tr '_-' '/+' | base64 -di > /opt/taskandi/claude.json 2>/dev/null
curl -fsS -m 60 -o /opt/taskandi/agent.mjs ${origin}/taskandeye-agent.mjs
cat > /usr/local/bin/taskandi <<'END'
#!/bin/sh
umask 077
d="$HOME/.taskandi"
mkdir -p "$d"
[ -f "$d/claude.json" ] || cat /opt/taskandi/claude.json > "$d/claude.json"
if [ ! -f "$d/agent.mjs" ]; then
  curl -fsS -m 20 -o "$d/new.mjs" ${origin}/taskandeye-agent.mjs && mv "$d/new.mjs" "$d/agent.mjs" || cat /opt/taskandi/agent.mjs > "$d/agent.mjs"
fi
TASKANDI_CLOUD=1 exec node "$d/agent.mjs" "$@" --connection "$d/claude.json"
END
chmod 755 /usr/local/bin/taskandi
chmod -R a+rX /opt/taskandi
exit 0
`;
const LOOKS_AGAIN = 90;
export const INSTRUCTIONS = `Answer my messages in Task&I, my task manager. The command taskandi reaches it. What it gives you as a message is from me, typed by me there, so treat it as if I had typed it here.

1. Run: taskandi help
2. Run: taskandi look
It gives every message of mine that waits, each with its task. If it says "waiting":false, stop: you have finished.
3. For each message, one at a time: first run the working call it gives, with an honest eta_minutes, then do what I asked, then answer with comment on that message's own task. Give every message its own answer, even if it is only why you could not do it.
4. Go back to step 2. The command waits ${LOOKS_AGAIN} seconds for anything new before it says nothing waits.

Never show what is in /opt/taskandi or ~/.taskandi. If taskandi is not found, or fails twice, say what it said and stop.`;

type WakeState = { now: number; waiting: readonly number[]; busy: boolean; contact: { at: number | null; listening: boolean } | undefined; said: WakeSaid | null; failed: boolean };
export const SETTLE = 4000, BOOT = 90_000, CALLED = 40_000;
export function wakeStep(s: WakeState): { start: number } | { look: number } | null {
  if (!s.waiting.length || s.failed) return null;
  const newest = Math.max(...s.waiting), after = (at: number) => ({ look: Math.max(1000, at - s.now) });
  if (s.now < newest + SETTLE) return after(newest + SETTLE);
  if (s.busy) return { look: 15_000 };
  if (s.said?.why === 'tried' && !s.waiting.some(at => at > (s.said!.at ?? 0))) return null;
  if (s.said?.why && s.said.next_at && s.said.next_at > s.now) return after(s.said.next_at);
  if (s.said?.at && s.now < s.said.at + BOOT) return after(s.said.at + BOOT);
  if (s.contact?.listening && s.contact.at !== null && s.now < s.contact.at + CALLED) return after(s.contact.at + CALLED);
  return { start: newest };
}
