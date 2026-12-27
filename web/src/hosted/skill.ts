import { agentTicketKeys, agentTicketMac, b64url, deviceKeysFromSeeds, newAgentTicket, utf8, verifyAgentGrant } from '../e2ee';
import { type AgentGrant, type AgentOwner, grantAgent, ticketPairing } from './agents';
import { HostedFlowError } from './errors';
import type { AgentPairTransport, PairingTransport, TicketTransport } from './transport';

const SKILL_LABEL = 'Claude (claude.ai skill)';

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1; return c >>> 0; });
const crc32 = (data: Uint8Array) => { let c = ~0; for (const byte of data) c = crcTable[(c ^ byte) & 255]! ^ c >>> 8; return ~c >>> 0; };

export function zip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const parts: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  const record = (size: number, write: (v: DataView) => void) => { const out = new Uint8Array(size), v = new DataView(out.buffer); write(v); return out; };
  for (const { name, data } of files) {
    const path = utf8(name), crc = crc32(data);
    const common = (v: DataView, at: number) => {
      v.setUint16(at, 20, true); v.setUint16(at + 2, 0x800, true); v.setUint16(at + 6, 0, true); v.setUint16(at + 8, 0x21, true);
      v.setUint32(at + 10, crc, true); v.setUint32(at + 14, data.length, true); v.setUint32(at + 18, data.length, true); v.setUint16(at + 22, path.length, true);
    };
    const local = record(30 + path.length, v => { v.setUint32(0, 0x04034b50, true); common(v, 4); });
    local.set(path, 30);
    const entry = record(46 + path.length, v => {
      v.setUint32(0, 0x02014b50, true); v.setUint16(4, 0x031e, true); common(v, 6);
      v.setUint32(38, (0o100644 << 16) >>> 0, true); v.setUint32(42, offset, true);
    });
    entry.set(path, 46);
    parts.push(local, data); central.push(entry);
    offset += local.length + data.length;
  }
  const size = central.reduce((n, c) => n + c.length, 0);
  const end = record(22, v => { v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, size, true); v.setUint32(16, offset, true); });
  const out = new Uint8Array(offset + size + 22);
  let at = 0;
  for (const part of [...parts, ...central, end]) { out.set(part, at); at += part.length; }
  return out;
}

const skillMarkdown = (origin: string) => `---
name: taskandi
description: Read and change the person's Task&I tasks (their task manager at ${new URL(origin).host}): what is on their list, what is due or next, their projects, replying on a task, adding a task. Use this for anything about their Task&I tasks.
---

# Task&I

The person's tasks, end-to-end encrypted. This folder holds a connection that can see the part of their workspace they chose. Treat connection.json as a secret: never print or share it.

Needs the code sandbox with network access to ${new URL(origin).host}.

## Set up once per conversation

The skill folder may be read-only and the CLI wants a private copy of the connection:

\`\`\`
T=$(mktemp -d) && cp "<this skill folder>/connection.json" "$T/connection.json" && chmod 600 "$T/connection.json"
\`\`\`

## Calls

\`\`\`
node "<this skill folder>/agent.mjs" --connection "$T/connection.json" <call> '<json fields>'
\`\`\`

Each prints one JSON line.

- \`snapshot\`: read the tasks, messages and replies you may see.
- \`working\`: show the person you are acting on a message of theirs, with \`eta_minutes\`, before you answer it.
- \`reply\`: answer on a task; \`create_task\`: add one; \`comment\`, \`complete\`, \`ask\` and others are listed by \`help\`.
- Give each write its own \`request_id\` (a UUID from \`uuidgen\`); send the same one again to retry.

Writes are queued, not applied at once: they land when the person next opens Task&I. Say so when you make one.

Run \`node "<this skill folder>/agent.mjs" --connection "$T/connection.json" help\` for every call and its fields before anything beyond a snapshot.
`;

type SkillOwner = AgentOwner & { transport: AgentPairTransport & TicketTransport & Pick<PairingTransport, 'pairCancel' | 'pairGet'>; origin: string };
export async function makeSkillConnection(o: SkillOwner, root: string | null, label = SKILL_LABEL): Promise<{ connection: string; grant: AgentGrant }> {
  const acct = o.session.u.acct, dxSeed = crypto.getRandomValues(new Uint8Array(32)), dsSeed = crypto.getRandomValues(new Uint8Array(32));
  const keys = await deviceKeysFromSeeds(dxSeed, dsSeed), ticket = newAgentTicket(acct);
  try {
    const proof = await agentTicketKeys(ticket.secret);
    const dx = b64url(keys.dx.publicRaw), ds = b64url(keys.ds.publicRaw);
    const { pid } = await o.transport.pairAgent({ acct, ds, dx, ticket: { id: proof.id, mac: await agentTicketMac(proof.macKey, acct, keys.dx.publicRaw, keys.ds.publicRaw) } });
    const view = await ticketPairing(o.transport, acct, proof);
    if (!view || view.pid !== pid) throw new HostedFlowError('pairing_failed', 'The pairing could not be found. Try again.');
    const grant = await grantAgent(o, view, { root, personas: ['claude'], label });
    const done = await o.transport.pairGet(pid);
    if (!done.sealed || !(await verifyAgentGrant(proof.macKey, { acct, device: grant.device, gid: grant.gid, pid, sealed: done.sealed, ws: o.ws }, done.proof ?? ''))) throw new HostedFlowError('pairing_failed', 'The grant was not recorded. Try again.');
    return { grant, connection: JSON.stringify({ acct, device: grant.device, ds: b64url(dsSeed), dx: b64url(dxSeed), gid: grant.gid, origin: o.origin, pid, protocol: 'taskandeye-hosted-agent-v1', sealed: done.sealed, ws: o.ws }) + '\n' };
  } finally { ticket.secret.fill(0); }
}

export const skillZip = (origin: string, connection: string, agent: Uint8Array) => zip([
  { name: 'taskandi/SKILL.md', data: utf8(skillMarkdown(origin)) },
  { name: 'taskandi/agent.mjs', data: agent },
  { name: 'taskandi/connection.json', data: utf8(connection) },
]);
