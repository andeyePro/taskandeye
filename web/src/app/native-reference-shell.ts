import{ensureSidebarVisible}from'./native-sidebar';
import{drawNext}from'./next-mode-menu';
import'../native-reference-shell.css';
let searchOpen=false;
const icons:Record<string,string>={
 'capture-link':'M10 3v14M3 10h14',next:'m7 3 7 7-7 7',
 'native-settings':'M16 8.6L18.1 8.9L18.1 11.1L16 11.4L15.3 13.2L16.5 15L15 16.5L13.2 15.3L11.4 16L11.1 18.1L8.9 18.1L8.6 16L6.8 15.3L5 16.5L3.5 15L4.7 13.2L4 11.4L1.9 11.1L1.9 8.9L4 8.6L4.7 6.8L3.5 5L5 3.5L6.8 4.7L8.6 4L8.9 1.9L11.1 1.9L11.4 4L13.2 4.7L15 3.5L16.5 5L15.3 6.8ZM12.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
 'development-queue':'M4 4h2M9 4h7M4 10h2M9 10h7M4 16h2M9 16h7',
 'native-toolbar-more':'M3 10h.01M10 10h.01M17 10h.01'
};
export function bindReferenceShell():void{
 const toggle=document.getElementById('search-toggle') as HTMLButtonElement|null,field=document.getElementById('search') as HTMLInputElement,search=document.getElementById('sidebar-search')!;
 search.append(document.querySelector('.search-filters')!,document.querySelector('.search-tools')!);
 const update=()=>{if(!toggle)return;search.hidden=!(searchOpen||field.value.length||document.getElementById('search-within'));toggle.setAttribute('aria-expanded',String(!search.hidden));};
 // On a beta phone the field lives in the list pane, so search shows that pane first.
 if(toggle)toggle.onclick=()=>{ensureSidebarVisible();searchOpen=true;update();field.focus();field.select();};
 search.onkeydown=event=>{if(event.key!=='Escape'||event.isComposing)return;event.preventDefault();event.stopPropagation();if(field.value){field.value='';field.dispatchEvent(new Event('input',{bubbles:true}));field.focus();}else if(document.getElementById('search-within'))document.getElementById('clear-search-within')!.click();else if(toggle){searchOpen=false;update();toggle.focus();}};
 field.addEventListener('input',update);update();
 const settings=document.getElementById('native-settings-menu'),time=document.getElementById('time-available-menu');
 if(time){
  // Beta: Time available moves into the clock popover beside My next task; choosing re-renders, so focus returns to the clock.
  const status=document.querySelector('.sidebar-status');if(status)time.append(status);
  document.getElementById('available')?.addEventListener('change',()=>setTimeout(()=>document.getElementById('time-available')?.focus({preventScroll:true})));
 }
 // The beta outline keeps Show archived branches in the Outline menu.
 else for(const selector of ['#workspace-name-display','.sidebar-status','#show-archived-branches']){const item=document.querySelector(selector);if(item&&settings)settings.append(item);}
 for(const[id,path]of Object.entries(icons)){
  const button=document.getElementById(id);if(!button)continue;
  const svg=`<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${path}"/></svg>`;
  // My next task keeps a word beside the chevron so it is never mistaken for another command.
  if(id==='next'){drawNext(button,svg);continue;}
  const label=button.getAttribute('aria-label')||button.textContent?.trim()||button.title;
  button.setAttribute('aria-label',label);button.title=button.title||label;
  button.classList.add('toolbar-icon');button.innerHTML=svg;
 }
}
