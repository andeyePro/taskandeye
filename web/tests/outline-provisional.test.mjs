import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
const h=globalThis.provisionalOutline={active:null};
const source=await readFile(new URL('../src/app/outline.ts',import.meta.url),'utf8');
const keep=new Set(['outline-view','outline-window','navigation','plain-links','search-occurrences','search-policy','paging','model']);
const stubs=new Map();
for(const match of source.matchAll(/import\{([^}]+)\}from'([^']+)'/g)){
 const name=match[2].split('/').at(-1);if(keep.has(name))continue;
 const names=match[1].split(',').map(s=>s.trim()).filter(s=>!s.startsWith('type '));
 stubs.set(name,[stubs.get(name),...names.map(n=>`export const ${n}=()=>{};`)].filter(Boolean).join('\n'));
}
stubs.set('state',`export let local={workspace:null},workspaceView='',selected=null,searchQuery='',outlineStatus='all';export const searchFilters={scope:'all',author:'any'},core={},showArchivedBranches=false,revealOutline=false,completionIntent=null,taskEditorSaving=false;export const lifecycleView=w=>w;export const setRevealOutline=()=>{};export const configure=(w,q='',id=null)=>{local.workspace=w;workspaceView=w.id;searchQuery=q;selected=id};`+stubs.get('state').split('\n').filter(s=>!['local','workspaceView','selected','searchQuery','outlineStatus','searchFilters','core','showArchivedBranches','revealOutline','completionIntent','taskEditorSaving','lifecycleView','setRevealOutline'].some(n=>s.startsWith('export const '+n+'='))).join('\n'));
stubs.set('outline-create',`export const activeOutlineDraft=()=>globalThis.provisionalOutline.active;export const bindOutlineKeyboard=()=>{};`);
stubs.set('task-editor','export const taskEditorOutlineValues=()=>new Map();');
stubs.set('core',`export const priorityLabel=()=>'';`);
stubs.set('lifecycle','export const Lifecycle={inArchive:1};export const lifecycleFlags=()=>new Map();');
const built=await build({stdin:{contents:`export {outline} from './src/app/outline';export {configure} from './src/app/state';`,resolveDir:new URL('..',import.meta.url).pathname},bundle:true,write:false,format:'esm',platform:'node',define:{TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))},plugins:[{name:'outline-fixture',setup(b){b.onResolve({filter:/.*/},a=>{const name=a.path.split('/').at(-1);if(stubs.has(name)&&(a.importer.endsWith('/app/outline.ts')||a.importer.endsWith('<stdin>')))return{path:name,namespace:'fixture'}});b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:stubs.get(a.path)}));}}]});
const {outline,configure}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const task=(id,parent=null)=>({id,parent,title:id,state:'open',context:'',action:'',priority:1000000});
function setup(tasks,q='',id=tasks[0]?.id){const w={id:crypto.randomUUID(),tasks,messages:[]};configure(w,q,id);h.active=null;return w;}
function draft(parent,to,title=''){h.active={birth:{to},draft:{taskId:'reserved-capture-id',parent,title}};}
const ids=html=>[...html.matchAll(/data-window-task="([^"]+)"/g)].map(m=>m[1]);
const depth=html=>Number(html.match(/data-outline-provisional="[^"]+"><svg class="outline-indent" width="(\d+)"/)[1])/18;
test('title escaping, indent into collapsed ancestry, outdent and before position update the presentation only',()=>{
 const w=setup([task('a'),task('b','a'),task('child','b'),task('c','a'),task('last')]);
 draft('a',{kind:'after',sibling:'b'},'<literal> 日本語');let html=outline(w);assert.deepEqual(ids(html),['a','b','reserved-capture-id','c','last']);assert.equal(depth(html),1);assert.match(html,/&lt;literal&gt; 日本語/);
 draft('b',{kind:'parent',parent:'b'},'Typed');html=outline(w);assert.deepEqual(ids(html),['a','b','child','reserved-capture-id','c','last']);assert.equal(depth(html),2);
 draft('a',{kind:'after',sibling:'b'});html=outline(w);assert.deepEqual(ids(html),['a','b','child','reserved-capture-id','c','last']);assert.equal(depth(html),1);
 draft('a',{kind:'before',sibling:'b'});assert.deepEqual(ids(outline(w)),['a','reserved-capture-id','b','child','c','last']);assert.equal(w.tasks.length,5);
});
test('filters retain draft ancestry; a far-away draft is inside the bounded viewport',()=>{
 const w=setup([task('root'),task('branch','root'),task('leaf','branch'),task('other')],'no matching text','other');draft('branch',{kind:'after',sibling:'leaf'});
 let html=outline(w);assert.deepEqual(ids(html),['root','branch','leaf','reserved-capture-id']);assert.equal(depth(html),2);
 const large=setup(Array.from({length:1000},(_,i)=>task('row-'+i)));draft(null,{kind:'after',sibling:'row-950'});html=outline(large);
 assert.ok(ids(html).includes('reserved-capture-id'));assert.ok(ids(html).length<50);assert.match(html,/data-window-total="1001"/);assert.equal(large.tasks.length,1000);
});
test('closing or discarding removes the projection; saved replacement has one ordinary row',()=>{
 const w=setup([task('a'),task('b')]);draft(null,{kind:'after',sibling:'a'});outline(w);h.active=null;
 assert.doesNotMatch(outline(w),/data-outline-provisional/);assert.equal(w.tasks.length,2);
 w.tasks.splice(1,0,task('reserved-capture-id'));configure(w,'','reserved-capture-id');const html=outline(w);
 assert.equal(ids(html).filter(id=>id==='reserved-capture-id').length,1);assert.match(html,/data-task="reserved-capture-id" aria-pressed="true"/);assert.doesNotMatch(html,/data-outline-provisional/);
});
