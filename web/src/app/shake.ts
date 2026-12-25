import{ShakeDetector}from'../shake-detector';

// Shake to undo on a touch device (this-device/shake-to-undo): a choice for this device only, kept in localStorage. iOS
// asks for motion access only from a press, so it is never asked on load: the first Undo notice on a touch screen offers
// it once (app/undo.ts), and a Settings page can call enable() and disable().
type ShakeChoice='allowed'|'declined'|'not asked';
const KEY='taskandeye-shake-to-undo',OFFERED='taskandeye-shake-to-undo-offered';
type Permission={requestPermission?:()=>Promise<'granted'|'denied'>};
let shaken:()=>void=()=>{},detector=new ShakeDetector(),listening=false;
const read=(key:string):string|null=>{try{return localStorage.getItem(key);}catch{return null;}};
const write=(key:string,value:string):void=>{try{localStorage.setItem(key,value);}catch{/* Private mode: the choice lasts this page. */}};
function heard(e:DeviceMotionEvent):void{
 const a=e.acceleration;if(document.visibilityState!=='visible'||!a||a.x===null||a.y===null||a.z===null)return;
 if(detector.sample({x:a.x,y:a.y,z:a.z,at:e.timeStamp}))shaken();
}
// Listening only while allowed and shown, so a hidden page or a declined choice costs no battery.
function listen():void{
 const on=state()==='allowed'&&document.visibilityState==='visible';
 if(on===listening)return;listening=on;detector=new ShakeDetector();
 if(on)addEventListener('devicemotion',heard);else removeEventListener('devicemotion',heard);
}
function state():ShakeChoice{const v=read(KEY);return v==='allowed'||v==='declined'?v:'not asked';}
export const shakeToUndo={
 state,
 // From a press: iOS shows its motion permission prompt only then.
 async enable():Promise<ShakeChoice>{
  const ask=(globalThis.DeviceMotionEvent as unknown as Permission|undefined)?.requestPermission;
  const answer=ask?await ask.call(globalThis.DeviceMotionEvent).catch(()=>'denied' as const):'granted';
  write(KEY,answer==='granted'?'allowed':'declined');listen();return state();
 },
 disable():void{write(KEY,'declined');listen();},
};
// Until a choice is made the touch ⋯ menus end with the offer; an Undo notice offers it once on this device.
export const undecidedShake=():boolean=>state()==='not asked'&&typeof DeviceMotionEvent!=='undefined';
export function offerShake():boolean{
 if(!undecidedShake()||read(OFFERED))return false;
 write(OFFERED,'1');return true;
}
export function bindShake(undo:()=>void):void{
 shaken=undo;listen();document.addEventListener('visibilitychange',listen);
}
