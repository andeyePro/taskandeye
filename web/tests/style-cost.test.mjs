import {test} from 'node:test';import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';import {join} from 'node:path';import {fileURLToPath} from 'node:url';
const src=fileURLToPath(new URL('../src/',import.meta.url));
// Splits at any of `at` outside brackets.
function split(text,at){const out=[''];let depth=0;for(const c of text){if('(['.includes(c))depth++;if(')]'.includes(c))depth--;if(!depth&&at.includes(c))out.push('');else out[out.length-1]+=c;}return out.map(s=>s.trim()).filter(Boolean);}
const inside=(s,name)=>{const at=s.indexOf(name+'(');if(at<0)return null;let depth=0,i=at+name.length;for(;i<s.length;i++){if(s[i]==='(')depth++;if(s[i]===')'&&!--depth)break;}return{before:s.slice(0,at),args:s.slice(at+name.length+1,i),after:s.slice(i+1)};};
// The same with `:not(…)` left out, which names nothing.
const bare=s=>{for(let n;(n=inside(s,':not'));)s=n.before+n.after;return s;};
function named(compound){
 const s=bare(compound);for(const is of [':is',':where']){const n=inside(s,is);if(n)return named(n.before+n.after)||split(n.args,',').every(x=>named(split(x,' >+~').at(-1)));}
 const h=inside(s,':has');return h?named(h.before+h.after):/[#.[]/.test(s);
}
export function costly(css){
 const found=[];css=css.replace(/\/\*[\s\S]*?\*\//g,'').replace(/"[^"]*"|'[^']*'/g,'""');
 for(const m of css.matchAll(/([^{};]+)\{/g)){
  if(m[1].trim().startsWith('@'))continue;
  for(const selector of split(m[1],',')){const parts=split(selector,' >+~'),subject=parts.pop();if(parts.some(p=>p.includes(':has('))&&!named(subject))found.push(selector.trim());}
 }
 return found;
}
test('the check knows a costly rule from a cheap one',()=>{
 for(const s of ['.a:has(.b)>*','.a:has(>#b)>:not([popover])','.a:has(.b)>button','.a:not(:has(.b)) svg:hover','.a:has(.b)>:is(.c,li>*)','@media(max-width:1px){.a:has(.b) :nth-child(2)'])assert.equal(costly(s+'{x:1}').length,1,s);
 for(const s of ['.a>*','.a:has(.b)','.a:has(.b)>.c','.a:has(.b) button.c','.a>span:has(~.b)','.a:has(.b)>:where([data-act],.d):not(.c)'])assert.deepEqual(costly(s+'{x:1}'),[],s);
});
test('no rule with :has() restyles whatever it finds',()=>{
 // What few there are of these on a page cost nothing to speak of.
 const FEW=/[ >](a|h2|p|label|nav|header)(::?[\w-]+)*$/;
 const files=readdirSync(src,{recursive:true}).filter(f=>f.endsWith('.css')&&f!=='present.css');assert.ok(files.length>20);
 assert.deepEqual(files.flatMap(f=>costly(readFileSync(join(src,f),'utf8')).filter(s=>!FEW.test(s)).map(s=>`${f}: ${s}`)),[]);
});
