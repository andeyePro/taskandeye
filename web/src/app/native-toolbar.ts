import{opening}from'./show-first';
import{bindHostedChip,hostedChip}from'./hosted-chip';
import{helpButton}from'./help-button';
import'../native-usage.css';
let unbindOverflow:(()=>void)|undefined;
function bindToolbarOverflow():void{
 unbindOverflow?.();
 const actions=document.querySelector<HTMLElement>('.workspace-toolbar-actions');if(!actions)return;
 const old=document.getElementById('native-toolbar-overflow');if(old){actions.append(...old.children);old.remove();document.getElementById('native-toolbar-more')?.remove();}
 const secondary=[...actions.children].filter(node=>node.id!=='capture-link'&&node.id!=='next'&&node.id!=='ask-help'&&!node.matches('.command-pin,.command-list'));
 const more=document.createElement('button');more.id='native-toolbar-more';more.type='button';more.textContent='More';more.setAttribute('aria-label','More toolbar commands');more.setAttribute('popovertarget','native-toolbar-overflow');
 const overflow=document.createElement('div');overflow.id='native-toolbar-overflow';overflow.className='native-toolbar-overflow';overflow.setAttribute('role','group');overflow.setAttribute('aria-label','More toolbar commands');
 actions.append(more,overflow);
 const media=matchMedia('(max-width: 759px)');
 const help=document.getElementById('ask-help'),row=document.querySelector('.workspace-primary-actions');
 let compact=media.matches,lastFocused:HTMLElement|undefined;
 const trackFocus=(event:FocusEvent)=>{const target=event.target;lastFocused=target instanceof HTMLElement&&(target===more||secondary.some(node=>node.contains(target))||overflow.contains(target))?target:undefined;};
 const trackBlur=(event:FocusEvent)=>{if(event.target!==lastFocused)return;if(event.relatedTarget||lastFocused?.getClientRects().length)lastFocused=undefined;};
 document.addEventListener('focusin',trackFocus);document.addEventListener('focusout',trackBlur);
 const adapt=()=>{
  // CSS can hide the desktop command before the media-query callback runs.
  const active=document.activeElement,focused=active===document.body&&compact!==media.matches&&lastFocused&&!lastFocused.getClientRects().length?lastFocused:active,secondaryFocused=focused instanceof HTMLElement&&(secondary.some(node=>node.contains(focused))||overflow.contains(focused));
  if(overflow.matches(':popover-open'))overflow.hidePopover();
  more.hidden=!media.matches;
  // Help stands last in either bar: a phone's row spaces it with the others.
  if(help){const here=active===help;if(media.matches)row?.append(help);else actions.insertBefore(help,more);if(here)help.focus({preventScroll:true});}
  if(media.matches){overflow.setAttribute('popover','auto');overflow.append(...secondary);if(focused instanceof HTMLElement&&overflow.contains(focused))more.focus({preventScroll:true});}
  else{overflow.removeAttribute('popover');for(const node of secondary)actions.insertBefore(node,help??more);if(secondaryFocused)(focused.closest('#native-settings-menu')?document.getElementById('native-settings'):focused)?.focus({preventScroll:true});else if(focused===more)(secondary.find(node=>node instanceof HTMLButtonElement&&!node.hidden) as HTMLElement|undefined)?.focus({preventScroll:true});}
  compact=media.matches;
 };
 // Close before the existing handler runs, so dialogs restore focus to the visible overflow button.
 overflow.addEventListener('click',event=>{const control=(event.target as Element).closest('button,a');if(!control||control.id==='native-settings'||control.closest('#native-settings-menu'))return;if(overflow.matches(':popover-open')){overflow.hidePopover();more.focus({preventScroll:true});}},true);
 overflow.addEventListener('click',event=>{if((event.target as Element).closest('#native-settings,#native-settings-menu')||document.querySelector('dialog[open]'))return;document.getElementById('native-toolbar-more')?.focus({preventScroll:true});});
 const settings=document.getElementById('native-settings-menu');
 const escapeSettings=(event:KeyboardEvent)=>{if(event.key!=='Escape'||!settings?.matches(':popover-open'))return;event.preventDefault();event.stopPropagation();settings.hidePopover();document.getElementById('native-settings')?.focus({preventScroll:true});};
 const escapeOverflow=(event:KeyboardEvent)=>{if(event.key!=='Escape'||settings?.matches(':popover-open')||!overflow.matches(':popover-open'))return;event.preventDefault();event.stopPropagation();overflow.hidePopover();more.focus({preventScroll:true});};
 overflow.addEventListener('keydown',escapeOverflow);
 settings?.addEventListener('keydown',escapeSettings);
 // Moved without a redraw, the beta's command pins and list (app/commands.ts) follow the controls.
 const changed=()=>{adapt();document.dispatchEvent(new Event('toolbar-adapted'));};
 adapt();media.addEventListener('change',changed);unbindOverflow=()=>{media.removeEventListener('change',changed);document.removeEventListener('focusin',trackFocus);document.removeEventListener('focusout',trackBlur);overflow.removeEventListener('keydown',escapeOverflow);settings?.removeEventListener('keydown',escapeSettings);};
}
const betaToolbarPanel=()=>`${globalThis.TASKANDEYE_HOSTED?hostedChip():''}<button id="native-settings" type="button" data-setting="">Settings</button>${helpButton()}`;
// A Next press that stays on the open task, because it is the one ready, pulses the title's circle so the press visibly answered.
let nextPulse=false;
function bindNextPulse():void{
 if(nextPulse)return;nextPulse=true;
 document.addEventListener('click',e=>{if(!(e.target as Element).closest?.('#next'))return;const before=location.hash;setTimeout(()=>{
  if(location.hash!==before||opening()||document.querySelector('dialog[open]')||!document.querySelector('.task-essentials[data-next-offered]'))return;
  document.querySelector('#done .completion-circle')?.animate(matchMedia('(prefers-reduced-motion: reduce)').matches?[{opacity:1},{opacity:.3},{opacity:1}]:[{transform:'scale(1)'},{transform:'scale(1.4)'},{transform:'scale(1)'}],{duration:360,easing:'ease-out'});
 });},true);
}
function bindBetaToolbar():void{
 bindToolbarOverflow();bindNextPulse();
 if(globalThis.TASKANDEYE_HOSTED)bindHostedChip();
}
export const nativeToolbarPanel=betaToolbarPanel;
export const bindNativeToolbar=bindBetaToolbar;
