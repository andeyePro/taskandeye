// Connecting Claude so that a message starts it (wake.ts): what it needs and what is done with the key, the steps at Claude with one
// thing to copy at each, and a press that wakes it and says how long that took.
import{openSession}from'../hosted/account';
import{agentGrants,revokeGrant}from'../hosted/agents';
import{makeSkillConnection}from'../hosted/skill';
import{INSTRUCTIONS,WAKE_LABEL,routineIn,setupScript,tokenIn}from'../hosted/wake';
import{escapeHtml as esc}from'../plain-links';
import{assistantCredit,assistantOffered}from'./assistant-offer';
import type{AgentSheets}from'./hosted-agents';
import{setWakeKey,testWake}from'./wake';
import{message}from'./dom';

const NAME='Task&I',HOME='https://claude.ai/code',TASKS='https://claude.ai/code/routines',PATIENCE=180_000;
const $=<T extends HTMLElement>(id:string)=>document.querySelector<T>(`#hosted-dialog #hosted-wake-${id}`);
const away=(href:string,words:string)=>`<a href="${href}" target="_blank" rel="noopener noreferrer">${words}</a>`;
const copies=(what:string,words:string)=>`<button type="button" data-wake-copy="${what}">${words}</button>`;
const seconds=(ms:number)=>{const n=Math.max(1,Math.round(ms/1000));return`${n} second${n===1?'':'s'}`;};
export async function connectWake(ui:AgentSheets,scope:string,skill:()=>Promise<void>):Promise<void>{
 const current=ui.link()!;
 ui.sheet('Connect Claude on claude.ai',`<p><strong>You need Claude Pro or higher.</strong>${assistantOffered()?` Without it, Assistant needs no setup: choose it under the Message box.${assistantCredit()?' You pay for what you use, from credit you add.':''}`:''}</p>${scope}
  <p>A message you send Claude here then starts it, with your computer on or off. It answers in Task&amp;I and uses your Claude plan.</p>
  <p class="hosted-fine"><span><strong>The key.</strong> Claude gives you a key that starts one scheduled task and does nothing else. It is kept with your tasks, encrypted. Our server passes it to Claude at each start and doesn’t keep it. Nothing you write goes with it.</span></p>
  <p class="hosted-fine">Starting Claude this way is a preview at Anthropic, so it may change.</p>
  <div class="hosted-actions"><button id="hosted-wake-cancel" type="button" class="hosted-quiet">Cancel</button><button id="hosted-wake-make" type="button" class="primary">Agree and set up</button></div>
  <p class="hosted-fine"><span>No paid plan? <button id="hosted-wake-skill" type="button" class="hosted-inline">Give Claude a skill</button>, and ask it there. A message here won’t start it.</span></p>`);
 const chose=await ui.choose(['hosted-wake-make','hosted-wake-cancel','hosted-wake-skill']).catch(()=>null);
 if(chose==='hosted-wake-skill'){await skill();return;}
 if(chose!=='hosted-wake-make'){await ui.openPanel();return;}
 const root=document.querySelector<HTMLSelectElement>('#hosted-dialog #hosted-agent-scope')?.value||null;
 ui.busy('Connect Claude on claude.ai','Making the keys…');
 const made=await makeSkillConnection({session:current.session,transport:ui.transport,keyring:current.keyring,ws:current.ws,origin:location.origin},root,WAKE_LABEL),gid=made.grant.gid;
 const refresh=async()=>{current.session=await openSession(ui.transport,current.session.u,current.session.device);ui.host()?.setGrants(await agentGrants(current.session,current.keyring));void ui.round();};
 await refresh();
 const text:Record<string,string>={name:NAME,host:location.host,script:setupScript(location.origin,made.connection.trim()),instructions:INSTRUCTIONS};
 ui.sheet('Set up Claude',`<ol class="hosted-wake-steps">
  <li>Open ${away(HOME,'claude.ai/code')}. In the row under the message box, press the first control, then <strong>New environment</strong>. Name it: ${copies('name','Copy the name')}</li>
  <li>Choose <strong>Network access</strong>, then <strong>Limited</strong>. In <strong>Allowed domains</strong>, paste: ${copies('host','Copy the address')} It lets Claude reach Task&amp;I.</li>
  <li>Choose <strong>Setup script</strong> and paste: ${copies('script','Copy the script')} It holds Claude’s keys to your tasks, so paste it nowhere else. Press <strong>Add environment</strong>.</li>
  <li>Open ${away(TASKS,'claude.ai/code/routines')}. Press <strong>New</strong>, then <strong>Set up manually</strong>. Name it Task&amp;I, and in the large box paste: ${copies('instructions','Copy the instructions')}</li>
  <li>Under <strong>Trigger</strong>, choose <strong>API</strong>. Under <strong>Cloud environment</strong>, choose <strong>Task&amp;I</strong>. Leave <strong>Repository</strong> empty. Press <strong>Create</strong>.</li>
  <li>Claude shows an <strong>API token</strong>, once. Copy it and paste it here.<label class="hosted-field">API token<input id="hosted-wake-token" type="password" autocomplete="off" spellcheck="false" data-1p-ignore data-lpignore="true"></label></li>
  <li>Open the menu beside the task’s name at Claude, choose <strong>Edit</strong>, then <strong>API</strong>, copy the <strong>Fire URL</strong> and paste it here.<label class="hosted-field">Fire URL<input id="hosted-wake-url" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"></label></li>
  <li>Try it.<div class="hosted-wake-try"><button id="hosted-wake-test" type="button" class="primary">Wake Claude</button><span id="hosted-wake-said" role="status"></span></div></li></ol>
  <div class="hosted-actions"><button id="hosted-wake-cancel" type="button" class="hosted-quiet">Cancel</button><button id="hosted-wake-done" type="button" class="primary" hidden>Done</button></div>`);
 document.querySelectorAll<HTMLButtonElement>('#hosted-dialog [data-wake-copy]').forEach(b=>{const words=b.textContent!;b.onclick=()=>void navigator.clipboard.writeText(text[b.dataset.wakeCopy!]!).then(()=>{b.textContent='Copied';setTimeout(()=>{b.textContent=words;},2000);},()=>{b.textContent='Not copied: press again';});});
 // It opens at the first step, not at the button at its end.
 document.querySelector<HTMLElement>('#hosted-dialog [data-wake-copy]')!.focus();
 let saved=false,busy=false;const say=(html:string)=>{const s=$('said');if(s)s.innerHTML=html;};
 const button=$<HTMLButtonElement>('test')!,refuse=(words:string)=>{say('');message(words,{sticky:true,at:button});};
 button.onclick=async()=>{
  if(busy)return;const pasted=`${$<HTMLInputElement>('token')!.value} ${$<HTMLInputElement>('url')!.value}`,token=tokenIn(pasted),routine=routineIn(pasted);
  if(!token){refuse('Step 6: paste the token. It starts with sk-ant-oat01.');$('token')!.focus();return;}
  if(!routine){refuse('Step 7: paste the Fire URL. It has trig_ in it.');$('url')!.focus();return;}
  busy=true;say('Starting Claude…');const pressed=Date.now(),open=()=>!!$('said');
  try{
   const s=await testWake({routine,token},gid);
   if(!s.started){refuse(s.next_at?`Claude’s limit is reached. Try again at ${new Date(s.next_at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}.`:'Try again in a moment.');return;}
   const took=seconds(Date.now()-pressed),see=s.session?` ${away(esc(s.session),'See it at Claude')}`:'';
   await setWakeKey(gid,{routine,token});saved=true;
   for(;open();){
    await ui.host()?.readSeen().catch(()=>false);const at=ui.host()?.contactOf(gid)?.at??null;
    if(at!==null&&at>=pressed-2000){say(`It works. Claude started in ${took} and reached Task&amp;I ${seconds(Date.now()-pressed)} after you pressed.`);$('done')!.hidden=false;$('cancel')!.hidden=true;$('done')!.focus();return;}
    if(Date.now()-pressed>PATIENCE){say(`Claude started in ${took} but hasn’t reached Task&amp;I. Check steps 2, 3 and 5.${see}`);$('done')!.hidden=false;return;}
    say(`Claude started in ${took}. Waiting for it to reach Task&amp;I, usually within a minute or two: ${seconds(Date.now()-pressed)}.${see}`);
    await new Promise(r=>setTimeout(r,5000));
   }
  }catch(e){refuse((e as Error).message);}
  finally{busy=false;}
 };
 const ended=await ui.choose(['hosted-wake-done','hosted-wake-cancel']).catch(()=>null);
 // Left before Claude would start: nothing is left connected that can do nothing.
 if(ended==='hosted-wake-cancel'||!saved){await setWakeKey(gid,null);current.keyring=await revokeGrant(current.session,ui.transport,current.keyring,current.ws,gid);await refresh();}
 await ui.openPanel(ended==='hosted-wake-done'?'Claude is connected. Send it a message on any task it can see.':undefined);
}
