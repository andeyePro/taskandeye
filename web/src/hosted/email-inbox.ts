import { type Sealed, b64url, certifyInboxKey, inboxKeyPair, openInboxItem } from '../e2ee';
import { type ParsedEmail, parseEmail } from '../email-task';
import type { Unlocked } from './directory';

type InboxItem = { id: string; received: string; ark_version: number; sealed: Sealed };
export type InboxView = { address: string | null; key: { ark_version: number } | null; items: InboxItem[]; more: boolean };
export interface InboxTransport {
  inbox(): Promise<InboxView>;
  putInboxKey(body: { ark_version: number; cert: string; ik: string }): Promise<{ ark_version: number }>;
  newInboxAddress(): Promise<{ address: string }>;
  inboxOff(): Promise<{ address: null }>;
  deleteInboxItem(id: string): Promise<{ deleted: boolean }>;
}

export async function publishInboxKey(t: InboxTransport, u: Unlocked, view: InboxView): Promise<InboxView> {
  if (view.key?.ark_version === u.arkVersion) return view;
  const ik = (await inboxKeyPair(u.ark)).publicRaw;
  await t.putInboxKey({ ark_version: u.arkVersion, cert: await certifyInboxKey(u.ask.privateKey, u.acct, u.arkVersion, ik), ik: b64url(ik) });
  return { ...view, key: { ark_version: u.arkVersion } };
}
export async function newAddress(t: InboxTransport, u: Unlocked): Promise<string> {
  await publishInboxKey(t, u, await t.inbox());
  return (await t.newInboxAddress()).address;
}

type Drained = { view: InboxView; added: number; unreadable: number };
export async function drainInbox(t: InboxTransport, u: Unlocked, add: (item: { id: string; received: number }, email: ParsedEmail) => Promise<void>): Promise<Drained> {
  let view = await publishInboxKey(t, u, await t.inbox()), added = 0, unreadable = 0;
  const skipped = new Set<string>();
  for (let rounds = 0; rounds < 10; rounds++) {
    for (const item of view.items) {
      if (skipped.has(item.id)) continue;
      let email: ParsedEmail;
      try {
        if (item.ark_version !== u.arkVersion) throw new Error('another key version');
        email = parseEmail(await openInboxItem(await inboxKeyPair(u.ark), u.acct, item.ark_version, item.id, item.sealed));
      } catch { skipped.add(item.id); unreadable++; continue; }
      await add({ id: item.id, received: Date.parse(item.received) }, email);
      await t.deleteInboxItem(item.id);
      added++;
    }
    if (!view.more || view.items.every(i => skipped.has(i.id))) break;
    view = await t.inbox();
  }
  return { view, added, unreadable };
}
