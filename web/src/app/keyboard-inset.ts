export const keyboardInset=(layoutHeight:number,visible:{height:number;offsetTop:number;scale:number}):number=>visible.scale>1?0:Math.max(0,Math.round(layoutHeight-visible.height-Math.max(0,visible.offsetTop)));
export function trackKeyboardInset():void{
  const visible=window.visualViewport;if(!visible)return;
  let inset='',height='',down='';
  const set=()=>{const style=document.documentElement.style,next=keyboardInset(innerHeight,visible)+'px',tall=visible.height+'px',top=(visible.scale>1?0:Math.max(0,Math.round(visible.offsetTop)))+'px';if(next!==inset){inset=next;style.setProperty('--kb-inset',inset);}if(tall!==height){height=tall;style.setProperty('--kb-vvh',height);}if(top!==down){down=top;style.setProperty('--kb-top',down);}};
  visible.addEventListener('resize',set);visible.addEventListener('scroll',set);
  // A resize missed while the page was away must not leave a stale inset.
  set();addEventListener('pageshow',set);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')set();});
}
