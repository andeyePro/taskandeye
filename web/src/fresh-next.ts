export const LATE=5000,RECENT=30_000,FAILED=15_000;
export class Freshness{
 private shownAt=-Infinity;private pulledAt=-Infinity;private failedAt=-Infinity;private waiting=new Set<()=>void>();
 shown():void{this.shownAt=Date.now();this.failedAt=-Infinity;}
 pulled(asked:number):void{this.pulledAt=Math.max(this.pulledAt,asked);this.failedAt=-Infinity;if(this.fresh())for(const done of[...this.waiting])done();}
 failed():void{this.failedAt=Date.now();}
 fresh():boolean{return this.pulledAt>=this.shownAt&&Date.now()-this.pulledAt<=RECENT;}
 failing():boolean{return Date.now()-this.failedAt<FAILED;}
 landed(ms:number):Promise<boolean>{
  return new Promise(resolve=>{const end=(yes:boolean)=>{clearTimeout(timer);this.waiting.delete(done);resolve(yes);},done=()=>end(true),timer=setTimeout(()=>end(false),ms);this.waiting.add(done);});
 }
}
export type Source=Pick<Freshness,'fresh'|'landed'>&{reach:()=>boolean;check:()=>Promise<boolean>};
export type Pressed={choose:()=>void;correct:()=>()=>void};
export class NextPress{
 private turn=0;private checking:Promise<boolean>|undefined;
 constructor(private source:()=>Source|null){}
 async press(p:Pressed):Promise<void>{
  const turn=++this.turn,source=this.source(),fresh=!source||source.fresh();
  p.choose();if(fresh)return;
  const correct=p.correct(),landed=source.landed(LATE);
  if(source.reach())this.checking??=source.check().catch(()=>false).finally(()=>{this.checking=undefined;});
  if(await landed&&turn===this.turn)correct();
 }
}
