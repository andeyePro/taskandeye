export function oneTabAtATime<T>(name:string,run:()=>Promise<T>,skipped:T):Promise<T>{
 if(!navigator.locks)return run();
 const wait=new AbortController(),timer=setTimeout(()=>wait.abort(),20000);let started=false;
 return navigator.locks.request(name,{signal:wait.signal},()=>{started=true;clearTimeout(timer);return run();}).catch(e=>{if(started)throw e;return wait.signal.aborted?skipped:run();});
}
