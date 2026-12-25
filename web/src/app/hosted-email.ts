import{addEmailTask,emailTask}from'../email-task';
import{type InboxTransport,type InboxView,drainInbox,newAddress}from'../hosted/email-inbox';
import type{Unlocked}from'../hosted/directory';
import{mergedInto}from'../merged-into';
import{validate}from'../model';
import{message}from'./dom';
import{commit,render}from'./state';

type InboxLink={u:()=>Unlocked;scope:string;live:()=>boolean;offered:()=>boolean};
let view:InboxView|null=null,of='',running:Promise<void>|null=null,last=0;
const EVERY=10*60_000;

export function readInbox(t:InboxTransport,l:InboxLink,force=false):Promise<void>{
 if(of!==l.scope){view=null;of=l.scope;}
 if(!l.offered())return Promise.resolve();
 if(running)return running;
 if(!force&&(Date.now()-last<60_000||document.visibilityState!=='visible'||view&&!view.address&&!view.items.length))return Promise.resolve();
 last=Date.now();
 running=(async()=>{
  const r=await drainInbox(t,l.u(),async(item,e)=>{
   if(!l.live())throw new Error('Signed out.');
   const saved=await commit(c=>{if(c.syncScope!==l.scope)return null;const next=structuredClone(c.workspace);return addEmailTask(next,emailTask(next,item,e))?{...c,workspace:validate(next),dirty:true}:null;},true);
   if(saved.syncScope!==l.scope||!saved.workspace.tasks.some(x=>x.id===mergedInto(saved.workspace,item.id)))throw new Error('Not this account’s tasks.');
  });
  view=r.view;
  if(r.added){render();message(r.added===1?'An email became a task.':`${r.added} emails became tasks.`);}
 })().catch(()=>{}).finally(()=>{running=null;});
 return running;
}
export function watchInbox(read:()=>void):void{
 setInterval(read,EVERY);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')read();});
}

type Row=(icon:string,title:string,note:string,actions?:string,attrs?:string)=>string;
const MAIL='<svg class="hosted-icon" viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="4.5" width="15" height="11" rx="1.5"/><path d="m3 5.5 7 5.5 7-5.5"/></svg>';
const FIND=' class="hosted-email" data-find="email mail forward bcc inbox address gmail task"';
export function emailRow(row:Row,icons:{copy:string;rotate:string;trash:string;plus:string},offered:boolean):string{
 const button=(id:string,label:string,title:string,icon:string)=>`<button id="${id}" type="button" class="hosted-icon-button" aria-label="${label}" title="${title}">${icon}</button>`;
 if(!offered||!view)return row(MAIL,'Email to task',offered?'Can’t be read just now':'Not available yet','',FIND);
 const{address}=view;
 if(!address)return row(MAIL,'Email to task','Forward or BCC an email to your own address: it becomes a task',button('hosted-email-on','Turn on email to task','Make your private address',icons.plus),FIND);
 return row(MAIL,'Email to task',address,button('hosted-email-copy','Copy address','Copy address',icons.copy)+button('hosted-email-new','New address','Make a new address. The old one stops working.',icons.rotate)+button('hosted-email-off','Turn off email to task','Turn off. Mail to the address is dropped.',icons.trash),FIND);
}
export function bindEmailSection(t:InboxTransport,u:()=>Unlocked,act:(id:string,run:(b:HTMLButtonElement)=>Promise<void>)=>void,redraw:(note:string)=>Promise<void>):void{
 const make=async(note:string)=>{const address=await newAddress(t,u());view={...view??{key:null,items:[],more:false},address};await redraw(note);};
 act('hosted-email-on',()=>make('Email to task is on.'));
 act('hosted-email-new',async()=>{if(confirm('Make a new address? Mail to the old one will be dropped.'))await make('New address made. The old one stopped working.');});
 act('hosted-email-off',async()=>{if(!confirm('Turn off email to task? Mail to your address will be dropped.'))return;await t.inboxOff();if(view)view={...view,address:null};await redraw('Email to task is off.');});
 act('hosted-email-copy',async()=>{await navigator.clipboard.writeText(view?.address??'');message('Address copied.');});
}
export async function inboxForSheet(t:InboxTransport,l:InboxLink):Promise<void>{await readInbox(t,l,true);}
