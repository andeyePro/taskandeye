import type{Workspace}from'./model';
// How long news of a large workspace waits, so that what comes often is taken in together (app/hosted.ts).
export const GATHER=30_000,LARGE=1500;
// Whether a workspace is large enough that each save, send and copy of it is work a phone feels.
export const large=(w:Pick<Workspace,'tasks'|'messages'>):boolean=>w.tasks.length+(w.messages?.length??0)>=LARGE;
// How long a pause in typing is before what is typed is saved: each save writes the whole workspace. Every key press is kept by
// itself meanwhile (app/typed-log.ts), and leaving the field or the page saves at once.
export const typingPause=(w:Pick<Workspace,'tasks'|'messages'>,usual:number):number=>large(w)?2500:usual;
export const docWait=(heard:readonly number[],now:number,syncedAt:number):number=>heard.filter(t=>now-t<60_000).length>4?Math.max(0,syncedAt+GATHER-now):0;
