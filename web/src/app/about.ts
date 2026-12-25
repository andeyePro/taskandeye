import{bindBuildCopy,buildCopyButton}from'./build-identifier';
import{ISSUES_URL,LICENSE_URL,PUBLIC_REPO_URL,SOURCE_COMMIT,VERSION}from'../build-profile';
import{busyText}from'../busy';
import{escapeHtml as esc}from'../plain-links';
import{problemsText,readProblems}from'../hosted/problem-log';
import{COMMANDS,PLACES,PLACE_NAMES,chordCaps,commandById,commandKey,shownPrefs}from'../commands';

const icon=(paths:string)=>`<svg class="sheet-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">${paths}</svg>`;
const I={
 source:icon('<path d="M7 5.5 2.5 10 7 14.5M13 5.5l4.5 4.5-4.5 4.5M11.5 3.5l-3 13"/>'),
 licence:icon('<path d="M10 3v14M6.5 17h7M4 5.5h12M4 5.5 2 11a2 2 0 0 0 4 0ZM16 5.5 14 11a2 2 0 0 0 4 0Z"/>'),
 feedback:icon('<path d="M3 4h14v9.5H8.5L5 16.5v-3H3Z"/>'),
 privacy:icon('<path d="M10 2.5 4 5v4.5c0 3.8 2.6 6.9 6 8 3.4-1.1 6-4.2 6-8V5Z"/>'),
 lock:icon('<rect x="4" y="9" width="12" height="8.5" rx="1.5"/><path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9"/>'),
 device:icon('<rect x="4" y="4.5" width="12" height="8.5" rx="1"/><path d="M2 15.5h16"/>'),
 close:icon('<path d="M5 5l10 10M15 5 5 15"/>')
};
export const keys=(...caps:string[])=>caps.map(cap=>`<kbd>${cap}</kbd>`).join('');
function shortcuts(apple:boolean):[string,string][]{
 const k=(id:string)=>{const chord=commandKey(shownPrefs.w,commandById(id)!);return chord?keys(...chordCaps(chord,apple)):'';},alt=apple?'⌥':'Alt';
 const rows:[string,string][]=[[k('next'),'My next task'],[k('back')&&k('forward')&&k('back')+k('forward'),'Back, forward'],[k('next-in-list'),'Next in list'],[keys(alt,']')+keys(alt,'['),'Indent, outdent'],[k('collapse-all'),'Collapse all'],[keys('Enter'),'Task below; save and open a new task; send a message'],[k('send-and-next'),'Send and next'],[keys('Shift','Enter'),'New line; in a new task, save and add another'],[['KeyB','KeyI','KeyK'].map(key=>keys(...chordCaps('Mod+'+key,apple))).join(''),'Bold, italic, link'],[['8','7'].map(n=>keys(...chordCaps('Mod+Shift+Digit'+n,apple))).join(''),'Bullets, numbers'],[k('note-to-self'),'Note to self, and back'],[k('done'),'Complete or reopen'],[k('save'),'Save'],[k('palette'),'<button type="button" class="about-all-commands" data-command="palette">All commands</button>']];
 return rows.filter(([caps])=>caps);
}
function everyKey(apple:boolean):string{
 const row=(id:string,name:string)=>{const chord=commandKey(shownPrefs.w,commandById(id)!);return chord?`<dt>${keys(...chordCaps(chord,apple))}</dt><dd>${esc(name)}</dd>`:'';};
 const hosted=!!globalThis.TASKANDEYE_HOSTED;
 return `<details id="about-every-key" class="about-every-key"><summary>Every shortcut</summary>${PLACES.map(place=>`<p class="about-place">${esc(PLACE_NAMES[place])}</p><dl>${COMMANDS.filter(c=>c.place===place&&(c.when!=='hosted'||hosted)).map(c=>row(c.id,c.name)).join('')}</dl>`).join('')}</details>`;
}
const link=(href:string,label:string,glyph:string,extra='target="_blank" rel="noreferrer"')=>`<a href="${esc(href)}" ${extra} aria-label="${label}" title="${label}">${glyph}</a>`;

const SUPPORT_URL='https://contact.andeye.com/?source=task.andeye.com&topic=support&product=taskandeye';
const PRIVACY_URL='/privacy';
function syncProblems():string{
 const list=readProblems();
 return list.length?`<details id="about-sync-problems" class="about-sync-problems"><summary>Recent sync problems</summary><textarea readonly rows="6" aria-label="Recent sync problems">${esc(problemsText(list))}</textarea><button type="button" id="about-sync-copy">Copy</button></details>`:'';
}
const busy=():string=>`<div id="about-busy" class="about-busy"><p>${esc(busyText())}</p><button type="button" id="about-busy-copy">Copy</button></div>`;
// The source link is the AGPL offer: the shipped archive when the build has one, else the public repository.
// A hosted build is never marked a release, so only the static beta shows the development dot.
function betaMarkup(feedback:string):string{
 const archive=document.body?.dataset?.sourceArchive,development=!globalThis.TASKANDEYE_HOSTED&&document.body?.dataset?.build==='development';
 return `<header><button id="close-about" type="button" aria-label="Close" title="Close" autofocus>${I.close}</button></header><div class="task-help-content about-content">
 <div class="about-mark"><span class="about-icon"><img src="./icon.svg" alt="" width="64" height="41">${development?'<span class="about-development" title="Development build, not for publication" aria-label="Development build, not for publication" role="img"></span>':''}</span><h2 id="about-title">Task&I${VERSION?` ${esc(VERSION)}`:''}</h2>${buildCopyButton()}</div>
 <p class="about-promise">${globalThis.TASKANDEYE_HOSTED?`${I.lock}End-to-end encrypted sync. No analytics.`:`${I.device}Stays in this browser. No analytics, no telemetry.`}</p>
 <nav class="about-links" aria-label="Source and licence">${archive?link(archive,'Source code',I.source,'download'):globalThis.TASKANDEYE_HOSTED?'':link(PUBLIC_REPO_URL,'Source code',I.source)}${link(globalThis.TASKANDEYE_HOSTED?'./LICENSE.txt':LICENSE_URL,'Licence: GNU AGPL',I.licence)}${link(globalThis.TASKANDEYE_HOSTED?SUPPORT_URL:feedback,'Send feedback',I.feedback)}${globalThis.TASKANDEYE_HOSTED?link(PRIVACY_URL,'Privacy policy',I.privacy):link('./privacy.html','Privacy statement',I.privacy,'target="_blank"')}</nav>
 <p id="about-build-status" class="about-build" role="status"></p>${globalThis.TASKANDEYE_HOSTED?busy()+syncProblems():''}
 <section id="about-shortcuts" class="about-shortcuts" aria-label="Keyboard shortcuts" tabindex="-1"><dl>${shortcuts(/Mac|iP(hone|ad|od)/.test(globalThis.navigator?.platform??'')).map(([caps,what])=>`<dt>${caps}</dt><dd>${what}</dd>`).join('')}</dl>${everyKey(/Mac|iP(hone|ad|od)/.test(globalThis.navigator?.platform??''))}</section>
 </div>`;
}
// The beta's About & privacy view; Help opens it at the shortcuts. The static privacy.html beside the app says the same.
export function showAbout(invoker:Element|null=document.activeElement,at?:'shortcuts'):void{
 const existing=document.querySelector<HTMLDialogElement>('#about-dialog');if(existing){(at&&existing.querySelector<HTMLElement>('#about-shortcuts')||existing).focus();return;}
 const dialog=document.createElement('dialog');dialog.id='about-dialog';dialog.className='task-help about-dialog';dialog.setAttribute('aria-label','About Task&I');
 const feedback=`${ISSUES_URL}/new?title=${encodeURIComponent('Feedback')}&body=${encodeURIComponent(`${VERSION?`Version: ${VERSION}\n`:''}Build: ${SOURCE_COMMIT||'unrecorded'}\nBrowser and device:\n\nWhat happened:\n`)}`;
 dialog.innerHTML=betaMarkup(feedback);bindBuildCopy(dialog);
 // Copying selects the text first, so where the browser refuses the clipboard it is ready to copy by hand.
 const problems=dialog.querySelector<HTMLTextAreaElement>('#about-sync-problems textarea'),copy=dialog.querySelector<HTMLButtonElement>('#about-sync-copy');
 if(problems&&copy)copy.onclick=()=>{problems.select();void navigator.clipboard.writeText(problems.value).then(()=>{copy.textContent='Copied';},()=>{copy.textContent='Selected: copy it by hand';});};
 const used=dialog.querySelector<HTMLElement>('#about-busy p'),copyUsed=dialog.querySelector<HTMLButtonElement>('#about-busy-copy');
 if(used&&copyUsed)copyUsed.onclick=()=>{getSelection()?.selectAllChildren(used);void navigator.clipboard.writeText(`Task&I ${VERSION}, build ${SOURCE_COMMIT||'unrecorded'}. ${used.textContent}`).then(()=>{copyUsed.textContent='Copied';},()=>{copyUsed.textContent='Selected: copy it by hand';});};
 dialog.addEventListener('close',()=>{dialog.remove();const target=invoker instanceof HTMLElement&&invoker.isConnected&&invoker.getClientRects().length?invoker:document.getElementById('native-settings')?.getClientRects().length?document.getElementById('native-settings'):document.getElementById('native-toolbar-more');target?.focus({preventScroll:true});},{once:true});
 dialog.querySelector<HTMLButtonElement>('#close-about')!.onclick=()=>dialog.close();document.body.append(dialog);dialog.showModal();
 if(at)dialog.querySelector<HTMLElement>('#about-shortcuts')?.focus();
}
