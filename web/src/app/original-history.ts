import{nativeOriginalHistory,type OriginalHistoryField}from'../native-original-history';
import{parseNativeBridge,type NativeNode,type NativeSource}from'../native-schema';
import type{Workspace}from'../model';
import{taskLink}from'../navigation';
import{escapeHtml as esc}from'../plain-links';
import{jsonHtml}from'../ui';
const labels={ref_number:'Original reference number',consequence_class:'Consequence class',class_source:'Class source',deadline_hardness:'Deadline hardness',repeat_mode:'Repeat mode',rrule:'RRULE text',repeat_interval:'Repeat interval',repeat_horizon:'Repeat horizon'};
export function originalHistoryPanel(n:NativeNode,source:NativeSource):string{
 const context=nativeOriginalHistory(n,source),row=(f:OriginalHistoryField)=>`<article data-original-history-field="${f.field}"><h4>${labels[f.field]}</h4>${f.value===undefined?'<p>Never assigned in supplied history.</p>':f.value===null?'<p>Cleared in supplied history.</p>':`<pre>${esc(String(f.value))}</pre>`}${f.omitted?'<p>Retained raw value; omitted from the native projection.</p>':''}${f.record?`<p>Supplied author: ${esc(f.record.author)} · Record time: ${esc(f.record.ts)} · Operation: ${esc(f.record.opID)}</p>${f.record.agent===undefined?'':`<details><summary>Supplied agent assertion</summary><pre>${jsonHtml(f.record.agent)}</pre></details>`}`:''}</article>`;
 const group=(title:string,entries:OriginalHistoryField[],extra='')=>entries.some(f=>f.record)?`<section class="original-planning-history" aria-label="${title}"><h3>${title}</h3><p>Read-only supplied history; no new authority or scheduling effect is inferred.</p>${extra}${entries.map(row).join('')}</section>`:'';
 return group('Original reference',context.fields.slice(0,1))+group('Original consequence context',context.fields.slice(1,4))+group('Original repeat configuration',context.fields.slice(4),`<p>Historical configuration only. Existing web task rules apply; no repeat execution, native template-count exclusion or automatic scheduling is activated.</p>${context.incoherent?'<p>Incomplete repeat group: omitted from the native projection; no configuration is repaired or executed.</p>':''}`);
}
export function originalReferenceIndex(w:Workspace):string{
 if(!w.nativeImport)return'';const{bridge}=parseNativeBridge(w.nativeImport.bridgeJSON,w.dependencyPolicy),nodes=bridge.snapshot.nodes.filter(n=>n.fields.ref_number!==undefined);if(!nodes.length)return'';const counts=new Map<number,number>();for(const n of nodes){const ref=n.fields.ref_number as number;counts.set(ref,(counts.get(ref)??0)+1);}
 return `<details class="original-reference-index"><summary>Original reference index</summary><p>Original numbers label imported live task IDs, including archived tasks. No number is allocated or reassigned here. Archive-only node logs remain in the preserved source outside this index.</p><ul>${nodes.map(n=>`<li>${esc(String(n.fields.ref_number))}${counts.get(n.fields.ref_number as number)!>1?' — shared number; distinct task ID':''}: <a href="${esc(taskLink(w.id,n.id))}">${esc(w.tasks.find(t=>t.id===n.id)?.title??n.title)}</a> <span>${esc(n.id)}</span></li>`).join('')}</ul></details>`;
}
