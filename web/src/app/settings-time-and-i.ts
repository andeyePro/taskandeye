// Settings › This device › Time&I keeps time on this Mac (app/time-and-i.ts): the switch, which Time&I it means where more
// than one is connected, and in plain words which of the two is keeping time now.
import{escapeHtml as esc}from'../plain-links';
import{error}from'./dom';
import{focusTimeOn}from'./focus-setting';
import{openSheet}from'./settings';
import{chooseTimeAndI,onTimeAndI,timeAndIChosen,timeAndIKeeps,timeAndISeen,timeConnections,type TimeConnection}from'./time-and-i';
import'./settings-devices.css';

const when=(at:number,now:number):string=>{const d=new Date(at),time=d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});return d.toDateString()===new Date(now).toDateString()?`at ${time}`:`on ${d.toLocaleDateString([],{day:'numeric',month:'short'})} at ${time}`;};
const connectionWords=(c:TimeConnection):string=>`Connected ${new Date(c.created).toLocaleString([],{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}`;
type State={state:'unknown'|'none'|'off'|'keeping'|'waiting'|'gone';bold:string;rest:string};
function timeAndIState(now=Date.now()):State{
 const gid=timeAndIChosen(),list=timeConnections(),counts=focusTimeOn()?'Task&I is counting by itself.':'Nothing is counting.',off=focusTimeOn()?'':' Log focused time is off.';
 if(gid===null&&!list)return{state:'unknown',bold:'Off.',rest:'Sign in to turn it on.'};
 if(gid===null)return list!.length===0?{state:'none',bold:'Time&I is not connected.',rest:'Connect it first.'}:{state:'off',bold:'Off.',rest:'Task&I keeps time here.'};
 if(list&&!list.some(c=>c.gid===gid))return{state:'gone',bold:counts,rest:`The Time&I chosen here was disconnected.${off}`};
 const at=timeAndISeen(gid);
 if(timeAndIKeeps(now)){const min=Math.floor((now-at!)/60000);return{state:'keeping',bold:'Time&I is keeping time.',rest:`It checked in ${min<1?'just now':`${min} min ago`}.`};}
 return{state:'waiting',bold:counts,rest:(at===null?'Time&I has not checked in yet.':`Time&I last checked in ${when(at,now)}.`)+off};
}
export function mountSettings(container:HTMLElement):void{
 // Switched on with several connected: on only once the one on this Mac is chosen, as another Mac's would stop counting here.
 let choosing=false;
 const draw=()=>{
  const held=container.contains(document.activeElement)?(document.activeElement as HTMLElement).id:'';
  const s=timeAndIState(),gid=timeAndIChosen(),list=timeConnections()??[],ask=choosing||s.state==='gone',pick=ask?list.length>0:gid!==null&&list.length>1;
  container.innerHTML=`<label class="device-row settings-switch"><span id="settings-time-and-i-state" role="status" data-state="${s.state}"><strong>${esc(s.bold)}</strong><small>${esc(s.rest)}</small></span><input type="checkbox" role="switch" id="settings-time-and-i" aria-label="Time&amp;I keeps time on this Mac" aria-describedby="settings-time-and-i-state"${gid!==null||choosing?' checked':''}${s.state==='none'||s.state==='unknown'?' disabled':''}></label>`
   +(pick?`<label class="device-row"><span>Which Time&amp;I is on this Mac</span><select id="settings-time-and-i-which">${ask?'<option value="" selected>Choose</option>':''}${list.map(c=>`<option value="${esc(c.gid)}"${c.gid===gid?' selected':''}>${esc(connectionWords(c))}</option>`).join('')}</select></label>`:'')
   +(s.state==='none'?'<button type="button" class="settings-add" id="settings-time-and-i-connect">Connect Time&amp;I…</button>':'');
  if(held)document.getElementById(held)?.focus();
 };
 container.addEventListener('change',event=>{
  const e=event.target as HTMLInputElement|HTMLSelectElement;
  if(e.id==='settings-time-and-i-which'){if(e.value){choosing=false;void chooseTimeAndI(e.value).then(draw).catch(error);}return;}
  const on=(e as HTMLInputElement).checked,list=timeConnections()??[];
  choosing=on&&list.length>1;if(choosing){draw();container.querySelector<HTMLElement>('select')?.focus();return;}
  void chooseTimeAndI(on&&list.length?list[0]!.gid:null).then(draw).catch(error);
 });
 container.addEventListener('click',event=>{if((event.target as Element).closest('#settings-time-and-i-connect'))openSheet('time-and-i');});
 draw();
 // The minutes since the last check-in move on while the row is open; both stop with it.
 const stop=onTimeAndI(()=>{if(container.isConnected)draw();else end();}),tick=setInterval(()=>{if(container.isConnected){if(!container.contains(document.activeElement))draw();}else end();},30_000);
 const end=()=>{stop();clearInterval(tick);};
}
