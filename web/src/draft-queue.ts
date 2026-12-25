// Keystroke drafts share one queued save per key. While that save is still the
// newest queued job and has not started, later text replaces its payload, so a
// burst of typing costs one pending write and the last keystroke still lands in
// queue order.
type Slot<T>={text:string;tail:unknown;job:Promise<T>};
export class DraftCoalescer<T>{
  readonly #slots=new Map<string,Slot<T>>();readonly #tail:()=>unknown;
  constructor(tail:()=>unknown){this.#tail=tail;}
  save(key:string,text:string,enqueue:(latest:()=>string)=>Promise<T>):Promise<T>{
    const slot=this.#slots.get(key);if(slot&&slot.tail===this.#tail()){slot.text=text;return slot.job;}
    const next={text} as Slot<T>,release=()=>{if(this.#slots.get(key)===next)this.#slots.delete(key);};
    next.job=enqueue(()=>{release();return next.text;});next.tail=this.#tail();this.#slots.set(key,next);next.job.then(release,release);
    return next.job;
  }
}
// A draft saves after a pause in typing, not on every key: each save writes the whole workspace. flush saves at once
// (the field loses focus, the page is hidden); take hands back a waiting save, as a send that saves the text itself does.
export class DraftDelay{
  readonly #waiting=new Map<string,{timer:ReturnType<typeof setTimeout>;run:()=>Promise<void>}>();
  constructor(readonly pause:number|(()=>number)){}
  schedule(key:string,run:()=>Promise<void>):void{clearTimeout(this.#waiting.get(key)?.timer);this.#waiting.set(key,{timer:setTimeout(()=>{this.#waiting.delete(key);void run();},typeof this.pause==='number'?this.pause:this.pause()),run});}
  has(key:string):boolean{return this.#waiting.has(key);}
  take(key:string):(()=>Promise<void>)|undefined{const waiting=this.#waiting.get(key);clearTimeout(waiting?.timer);this.#waiting.delete(key);return waiting?.run;}
  flush():Promise<void>{return Promise.all([...this.#waiting.keys()].map(key=>this.take(key)!())).then(()=>{});}
}
