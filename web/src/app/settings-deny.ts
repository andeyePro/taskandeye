import type{Weekday}from'../strategy';
import{setDenySchedule,type DenySchedule}from'../deny-recheck';
import{DENY_RETURN_MS}from'../deny-checks';
import{personaName}from'../agent-exchange';
import{taskLink}from'../navigation';
import{escapeHtml as esc}from'../plain-links';
import{shortWhen}from'../priority-navigation';
import{checkAll,recheckNow}from'./deny-recheck';
import{error}from'./dom';
import{commit,local,render,workspaceView}from'./state';
import{dayCircles}from'./strategy';
import'./settings-deny.css';

const PAGE=20,count=(n:number)=>n===1?'1':`all ${n}`;
const clock=(m:number)=>`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
const names=(l:readonly string[])=>new Intl.ListFormat('en-GB').format([...new Set(l)]);
export function mountSettings(host:HTMLElement):void{
 let limit=PAGE;
 const draw=(focus?:string)=>{
  const w=local.workspace,now=Date.now(),{items,asks,unread,last,next,schedule}=recheckNow(now),able=items.length-unread.length,waiting=!!last?.waiting.length&&now-last.at<DENY_RETURN_MS,when=(at:number)=>esc(shortWhen(at,now).replace(/^Today/,'today'));
  const asked=last?`<p class="settings-note" role="status">Asked ${when(last.at)}. ${last.waiting.length?`Waiting for ${esc(names(last.waiting))}.`:'Checked. Any that are wrong have a message on their own task.'}</p>`:'';
  const away=unread.length?`<p class="settings-note">${unread.length===1?'1 is':`${unread.length} are`} for an agent that isn’t connected, so ${unread.length===1?'it can’t':'they can’t'} be checked.</p>`:'';
  const list=items.length?`<ul class="settings-list deny-list" aria-label="Ticked, the longest ago first">${items.slice(0,limit).map(x=>`<li><a class="device-row" href="${esc(taskLink(w.id,x.message.taskId,x.message.id))}"><span><strong>${esc(x.says)}</strong><small>${esc(w.tasks.find(t=>t.id===x.message.taskId)?.title||'Untitled task')} · ${esc(personaName(x.by))}, ${when(x.at)}</small></span></a></li>`).join('')}</ul>${items.length>limit?`<button type="button" class="settings-add" data-more>Show ${Math.min(PAGE,items.length-limit)} more</button>`:''}`:'<p class="settings-note">Nothing is ticked. When an agent ticks a Deny of yours, it is listed here until its task is finished.</p>';
  host.innerHTML=`<section class="settings-section"><p class="settings-note">Asks each agent once, about everything it covers: is this still right? You hear only about what is wrong.</p>
   <button type="button" class="settings-verb deny-all" data-tone="accent" data-check-all${able&&!waiting?'':' disabled'}>${able?`Check ${count(able)} again`:'Check all again'}</button>${asked}${away}${list}</section>
  <section class="settings-section" aria-labelledby="deny-schedule-name"><h4 id="deny-schedule-name">Check by itself</h4><div class="deny-when">${dayCircles('class="rule-days"','rule-day',schedule?.days??[])}<label>at <input type="time" required value="${clock(schedule?.time??540)}" aria-label="Time of day"></label></div>
   <p class="settings-note" role="status">${next===null?'Off. Choose a day to switch it on.':`Next: ${when(next)}${asks.length?`, ${asks.length===1?'one message':`${asks.length} messages`}`:''}, or when you next open Task&amp;I after that.`} Each check, by you or by itself, uses your agents’ usage.</p></section>`;
  if(focus)host.querySelector<HTMLElement>(focus)?.focus();
 };
 const save=(change:(s:DenySchedule|undefined)=>{days:readonly Weekday[];time:number},focus:string)=>{
  const id=local.workspace.id,view=workspaceView;
  void commit(c=>{if(c.workspace.id!==id)return null;const s=change(c.workspace.denySchedule),next=structuredClone(c.workspace);return setDenySchedule(next,s.days,s.time,Date.now())?{...c,workspace:next,dirty:true}:null;},true,{view}).then(()=>{render();draw(focus);}).catch(error);
 };
 host.addEventListener('click',e=>{
  const on=(s:string)=>(e.target as Element).closest<HTMLButtonElement>(s);
  if(on('[data-more]')){limit+=PAGE;draw();host.querySelectorAll<HTMLElement>('.deny-list a')[limit-PAGE]?.focus();return;}
  const all=on('[data-check-all]');if(all){all.disabled=true;void checkAll().then(()=>draw('[data-check-all]')).catch(x=>{error(x);draw();});}
 });
 host.addEventListener('change',e=>{
  const field=e.target as HTMLInputElement,time=host.querySelector<HTMLInputElement>('input[type=time]')!;
  if(field===time){const[h,m]=time.value.split(':').map(Number);if(time.value)save(s=>({days:s?.days??[],time:h!*60+m!}),'input[type=time]');return;}
  const day=Number(field.value) as Weekday,on=field.checked;
  save(s=>({days:on?[...s?.days??[],day]:(s?.days??[]).filter(d=>d!==day),time:s?.time??540}),`.rule-day[value="${day}"]`);
 });
 draw();
}
