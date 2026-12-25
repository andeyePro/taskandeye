import{EMAIL_CHOICES,EMAIL_CHOICE_WORDS,type EmailChoice,openEmailUrl,setEmailChoice}from'../email-task';
import{type Task,validate}from'../model';
import{escapeHtml as esc}from'../plain-links';
import{error}from'./dom';
import{commit,render,workspaceView}from'./state';
import'./email-task.css';

export function emailPanel(t:Task):string{
 const e=t.email;if(!e)return'';
 const gmail=!!(e.gmail&&e.messageId),url=openEmailUrl(e);
 return`<section class="email-task" aria-label="Email"><div class="email-choices" role="group" aria-label="What this email needs">${EMAIL_CHOICES.map(c=>`<button type="button" data-email-choice="${c}" data-task="${esc(t.id)}" aria-pressed="${e.choice===c}">${EMAIL_CHOICE_WORDS[c]}</button>`).join('')}</div><a class="email-open" href="${esc(url)}"${gmail?' target="_blank" rel="noopener noreferrer"':''} title="${gmail?'Open this email in Gmail':`Reply to ${esc(e.from)}`}">Open email</a></section>`;
}
document.addEventListener('click',event=>{
 const b=(event.target as Element).closest?.<HTMLButtonElement>('[data-email-choice]');if(!b)return;
 const id=b.dataset.task!,choice=b.dataset.emailChoice as EmailChoice,view=workspaceView;
 void commit(current=>{const next=structuredClone(current.workspace),t=next.tasks.find(x=>x.id===id);return t&&setEmailChoice(t,choice)?{...current,workspace:validate(next),dirty:true}:null;},true,{view}).then(()=>render(),error);
});
