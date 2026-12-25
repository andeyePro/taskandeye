import{escapeHtml as esc}from'../plain-links';
import type{Workspace}from'../model';
import type{Asked}from'../hosted/support-chat';
import type{Outgoing}from'../hosted/help-support';
type HostedState='signed-out'|'locked'|'syncing'|'synced'|'pending'|'offline'|'warning'|'conflict'|'full'|'error'|'update';
let state:HostedState='signed-out',text='Not signed in',opener:()=>void=()=>{},onFailing:()=>void=()=>{},failing=false;
const chipLabel=():string=>state==='signed-out'?'Sign in':'Account';
const cloud='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 15.5h8.5a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.2A2.9 2.9 0 0 0 6 15.5Z"/><path class="hosted-status-mark" d="M8 11.5l1.6 1.6L12.5 10"/><path class="hosted-status-alert" d="M10 9v2.4M10 13.4v.1"/></svg>';
export const hostedChip=():string=>`<button id="hosted-status" class="toolbar-icon hosted-status" type="button" data-setting="account" data-state="${state}" title="${esc(text)}" aria-label="${esc(chipLabel())}">${cloud}</button>`;
export const hostedFailing=():boolean=>failing;
export function setHostedFailingHook(hook:()=>void):void{onFailing=hook;}
export function setHostedStatus(next:HostedState,label:string):void{
 const was=failing;state=next;if(next!=='syncing')failing=next==='error'||next==='full';text=label;const b=document.getElementById('hosted-status');
 document.documentElement.dataset.hostedState=next;
 if(b){b.dataset.state=next;b.title=label;b.setAttribute('aria-label',chipLabel());}
 if(was!==failing)onFailing();
}
export const hostedState=():HostedState=>state;
export function setHostedOpener(open:()=>void):void{opener=open;}
export const openAccount=():void=>opener();
let support:()=>(()=>void)|null=()=>null,past=support,supportSet=():void=>{};
export function setHostedSupport(chat:()=>(()=>void)|null,chats:()=>(()=>void)|null):void{support=chat;past=chats;supportSet();}
export function onHostedSupport(heard:()=>void):void{supportSet=heard;}
export const hostedSupport=():(()=>void)|null=>support();
export const hostedPastChats=():(()=>void)|null=>past();
export type HelpSupport={send:((conversation:string,o:Outgoing)=>Promise<Asked>)|null;mine:()=>boolean;open:((conversation:string,closed:()=>void)=>void)|null};
let throughHelp:()=>HelpSupport|null=()=>null;
export function setHelpSupport(f:()=>HelpSupport|null):void{throughHelp=f;}
export const helpSupport=():HelpSupport|null=>throughHelp();
export function bindHostedChip():void{for(const id of['hosted-status','open-hosted']){const b=document.getElementById(id);if(b)b.onclick=()=>opener();}}
type HostedDevices={change:(f:(w:Workspace)=>boolean)=>Promise<void>;remove:(ids:string[])=>Promise<void>;question:(ids:string[])=>string;older?:()=>ReadonlySet<string>};
let devices:HostedDevices|null=null;
export function setHostedDevices(d:HostedDevices):void{devices=d;}
export const hostedDevices=():HostedDevices|null=>devices;
