
const startOf = (out, task) => out.start_ring?.find(call => JSON.parse(call.slice(call.indexOf('{'))).task === task);

export function eventsOf(out, told) {
  const events = [];
  for (const m of out.awaiting ?? []) {
    const key = `${m.id} ${m.also?.length ?? 0}`, start = startOf(out, m.task);
    events.push({event: 'message', ...m, ...start ? {session: out.session, start_ring: start} : {}, ...told.has(key) ? {again: true} : {}});
    told.add(key);
  }
  if (out.brief) events.push({event: 'brief', ...out.brief});
  for (const r of out.status_requests ?? []) events.push({event: 'status_request', ...r});
  for (const h of out.handovers ?? []) events.push({event: 'handover', ...h});
  for (const h of out.handovers_withdrawn ?? []) events.push({event: 'handover_withdrawn', ...h});
  for (const r of out.ring_expiring ?? []) events.push({event: 'ring_expiring', ...r});
  for (const r of out.refused ?? []) if (!told.has(r.id)) { told.add(r.id); events.push({event: 'refused', ...r}); }
  return events;
}

export async function listen({open, emit, signal, timeout_s = 3600, pause = ms => new Promise(resolve => setTimeout(resolve, ms))}) {
  const told = new Set();
  let agent = null, failures = 0;
  emit({event: 'listening'});
  while (!signal?.aborted) {
    try {
      agent ??= await open();
      const out = await agent.call({action: 'wait', timeout_s});
      if (failures) emit({event: 'listening'});
      failures = 0;
      for (const event of eventsOf(out, told)) emit(event);
    } catch (error) {
      if (error?.code === 'grant_revoked') throw error;
      if (!failures) emit({event: 'not_listening', error: typeof error?.code === 'string' ? error.code : 'hosted_agent_failed', ...typeof error?.detail?.was === 'string' ? {was: error.detail.was} : {}});
      agent = null;
      await pause(Math.min(60_000, 5000 * 2 ** failures++));
    }
  }
}
