// Deny and Close? (one-word asks in a message): the helpers and the agent guide's Close? rule.
import{test}from'node:test';import assert from'node:assert/strict';
const{isDeny,isCloseAsk,isTldr}=await import('../.test-output/message-intent.mjs');
const{guide}=await import('../scripts/hosted-agent/guide.mjs');
test('isDeny: Deny in any case with a colon or comma, or Deny if and Deny that; a sentence about Deny is not one; a quote above is passed over',()=>{
 for(const t of['Deny: it is Tuesday','deny, it is Tuesday','DENY IF it is Tuesday','  Deny that\nit is Tuesday','Deny :x','> Invented quote\n> more\n\nDeny: it is Tuesday'])assert.equal(isDeny(t),true,t);
 for(const t of['Denying this','Denied: x','I deny it','Please deny','Deny','Deny.','','Undeny x','Deny is fundamentally broken','Deny asap','Deny iffy things','> Deny: quoted\n\nWhy?'])assert.equal(isDeny(t),false,t);
});
test('isCloseAsk: trimmed text begins with Close? in any case',()=>{
 for(const t of['Close? Is it done','close?','  CLOSE?x'])assert.equal(isCloseAsk(t),true,t);
 for(const t of['Close it','Please close? ','Closed?','Close ?',''])assert.equal(isCloseAsk(t),false,t);
});
test('the agent guide states the Close? rule',()=>{
 assert.match(guide('agent'),/starts with "Close\?"[\s\S]*complete \{task,summary\}/);
 assert.match(guide('agent'),/still has himself is refused[\s\S]*post there "Close\?"[\s\S]*needs_you true/,'on a task that is his, an agent asks');
});
test('isTldr: the message is, or begins with, /tldr in any case',()=>{
 for(const t of['/tldr','/TLDR','  /Tldr please','/tldr:\nthis branch','/tldr, thanks'])assert.equal(isTldr(t),true,t);
 for(const t of['tldr','Please /tldr','/tldrs','/tldr-x','/tld','',' / tldr'])assert.equal(isTldr(t),false,t);
});
test('the agent guide states the /tldr rule',()=>{
 assert.match(guide('agent'),/"\/tldr"[\s\S]*THAT task and\s+everything under it[\s\S]*first character "1"[\s\S]*" → <default>"/);
});
