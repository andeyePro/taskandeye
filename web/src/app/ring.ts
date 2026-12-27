// The ring that shows which control is meant: for a picture of one in the guide (guide-end.ts), and for Help (explain.ts). One at a time.
let ring:HTMLElement|null=null,follow:ReturnType<typeof setInterval>|undefined;
export function unring():void{clearInterval(follow);ring?.remove();ring=null;}
// It follows the control, as when a phone's keyboard goes down, and leaves with it. ms: for that long.
export function ringRound(at:HTMLElement,ms?:number):void{
 unring();const until=ms===undefined?Infinity:Date.now()+ms;ring=document.createElement('div');ring.className='guide-ring';
 const place=():void=>{
  if(!at.isConnected||Date.now()>until){unring();return;}
  const r=at.getBoundingClientRect();ring!.toggleAttribute('data-large',r.height>64);
  ring!.style.cssText=`left:${r.left-6}px;top:${r.top-6}px;width:${r.width+12}px;height:${r.height+12}px`;
 };
 place();document.body.append(ring);follow=setInterval(place,100);
}
