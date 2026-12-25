import{editTextareaSource}from'./textarea-source';

type TextField=HTMLTextAreaElement|HTMLInputElement;
const fields=new WeakMap<TextField,()=>string>();
// Keep the raw working copy separate from the browser's newline/single-line view.
export function bindTextareaField(input:TextField,source:string):()=>string {
 const bound=fields.get(input);if(bound)return bound;
 let raw=source;input.value=raw;let shown=input.value;
 const read=()=>{if(input.value!==shown){raw=editTextareaSource(raw,input.value);shown=input.value;}return raw;};
 fields.set(input,read);return read;
}
export function textareaFieldText(input:TextField):string {
 const read=fields.get(input);if(!read)throw new Error('Text field has no working source.');return read();
}
// A field a redraw kept without focus shows the stored text as one drawn afresh would, at the same scroll. True when it changed.
export function showStoredText(input:TextField,source:string):boolean {
 const read=fields.get(input);
 if(!read){bindTextareaField(input,source);return false;}
 if(read()===source)return false;
 const top=input.scrollTop;fields.delete(input);bindTextareaField(input,source);input.scrollTop=top;return true;
}
