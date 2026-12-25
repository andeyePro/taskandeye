import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';

const sources={
 './native-owner':`export const inNativeMode=()=>true;export const nativeActionBinding=()=>({scope:'invented-scope',check(){if(!globalThis.__projectParity.current)throw Error('Account changed');}});`,
 '../native-owner':`export async function ownerPost(body,scope){const f=globalThis.__projectParity;f.posts.push({body,scope});if(body.action==='project-grant')f.activeRoot=body.root;if(body.action==='project-revoke')f.activeRoot=null;return{connected:f.activeRoot!==null,activeRoot:f.activeRoot};}`,
 './sync-account':`export const accountInfo={localPrivate:true,nativeOwner:{projects:true}};`,
 './state':`export const local={get workspace(){return globalThis.__projectParity.workspace}};export const selected=null;`,
 './dom':`export function error(e){globalThis.__projectParity.errors.push(e);}`,
};
const bundled=await build({entryPoints:[fileURLToPath(new URL('../src/app/native-project.ts',import.meta.url))],bundle:true,write:false,format:'esm',plugins:[{name:'project-parity-boundaries',setup(b){
 b.onResolve({filter:/.*/},args=>{if(args.path in sources)return{path:args.path,namespace:'mock'};if(args.path.endsWith('.css'))return{path:args.path,namespace:'style'};});
 b.onLoad({filter:/.*/,namespace:'mock'},args=>({contents:sources[args.path]}));b.onLoad({filter:/.*/,namespace:'style'},()=>({contents:'',loader:'js'}));
}}]});
const {openNativeProject}=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const root='11111111-1111-4111-8111-111111111111',child='22222222-2222-4222-8222-222222222222',grandchild='33333333-3333-4333-8333-333333333333';
const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
class Element{
 constructor(){this.dataset={};this.handlers={};this.isConnected=false;this.checked=false;this.disabled=false;}
 setAttribute(){}
 addEventListener(name,fn){this.handlers[name]=fn;}
 focus(){document.activeElement=this;}
 click(){if(!this.disabled)this.onclick?.();}
 close(){}
 remove(){this.isConnected=false;}
 showModal(){this.open=true;}
 set innerHTML(value){
  this.html=value;this.nodes=new Map();
  for(const match of value.matchAll(/<([a-z]+)\b([^>]*)>/g)){
   const node=new Element(),attrs=match[2];
   for(const attr of attrs.matchAll(/(data-[\w-]+)(?:="([^"]*)")?/g)){
    this.nodes.set(`[${attr[1]}]`,node);
    if(attr[2]){node.dataset[attr[1].slice(5)]=attr[2];this.nodes.set(`[${attr[1]}="${attr[2]}"]`,node);}
   }
   if(attrs.includes('role="status"'))this.nodes.set('[role=status]',node);
  }
  this.buttons=[...this.html.matchAll(/data-project="([^"]+)"/g)].map(m=>this.nodes.get(`[data-project="${m[1]}"]`));
 }
 querySelector(selector){return this.nodes?.get(selector)??null;}
 querySelectorAll(selector){return selector==='[data-project]'?this.buttons:[...this.buttons,...(this.querySelector('[data-project-confirm]')?[this.querySelector('[data-project-confirm]')]:[])];}
}
function fixture(activeRoot=root){
 const f=globalThis.__projectParity={current:true,activeRoot,posts:[],errors:[],workspace:{tasks:[
  {id:grandchild,parent:child,title:'Grandchild'},
  {id:root,parent:null,title:'Invented project'},
  {id:child,parent:root,title:'Child'},
  {id:'44444444-4444-4444-8444-444444444444',parent:null,title:'Unshared sibling'},
 ]}};
 globalThis.HTMLElement=Element;globalThis.HTMLInputElement=class extends Element{};globalThis.HTMLTextAreaElement=class extends Element{};globalThis.window={};
 const body=new Element();body.append=dialog=>{f.dialog=dialog;dialog.isConnected=true;};
 globalThis.document={body,activeElement:null,createElement:()=>new Element(),querySelector:()=>null};
 f.node=selector=>f.dialog.querySelector(selector);
 f.close=()=>{f.node('[data-project-close]').click();delete globalThis.__projectParity;};
 return f;
}
test('connection options report the entire current subtree, excluding siblings, and revoke removes the scope',async()=>{
 const f=fixture();try{
  openNativeProject(null,false);await settle();
  assert.equal(f.node('[data-project-current]').textContent,'Shared: Invented project · 3 tasks · including descendants');
  assert.equal(f.node('[data-project="revoke"]').disabled,false);
  f.node('[data-project="revoke"]').click();await settle();
  assert.equal(f.node('[data-project-current]').textContent,'No active project connection.');
  assert.equal(f.node('[data-project="descriptor"]').disabled,true);
  assert.deepEqual(f.posts.map(p=>p.body.action),['project-status','project-revoke','project-status']);
  assert.ok(f.posts.every(p=>p.scope==='invented-scope'));assert.deepEqual(f.errors,[]);
 }finally{f.close();}
});
test('grant explains native permissions and rotation, requires explicit consent, and reports refreshed descendants',async()=>{
 const f=fixture(null);try{
  openNativeProject(root,true);await settle();
  assert.match(f.dialog.html,/add question children, and respond to assignments and explicit messages/);
  assert.match(f.dialog.html,/rotates its access key/);
  const grant=f.node('[data-project="grant"]'),confirmation=f.node('[data-project-confirm]');
  assert.equal(grant.disabled,true);grant.click();await settle();assert.equal(f.posts.length,1);
  f.workspace.tasks.push({id:'55555555-5555-4555-8555-555555555555',parent:grandchild,title:'New descendant'});
  confirmation.checked=true;confirmation.handlers.change();grant.click();await settle();
  assert.equal(f.node('[data-project-current]').textContent,'Shared: Invented project · 4 tasks · including descendants');
  assert.deepEqual(f.posts.map(p=>p.body.action),['project-status','project-grant','project-status']);
  assert.equal(f.posts[1].body.root,root);
  assert.match(f.node('[data-project-destination]').textContent,/No macOS folder bookmark or agent connection is confirmed/);
 }finally{f.close();}
});
test('an unavailable granted root does not count unrelated tasks',async()=>{
 const f=fixture('66666666-6666-4666-8666-666666666666');try{
  openNativeProject(null,false);await settle();assert.equal(f.node('[data-project-current]').textContent,'Shared: Unavailable subtree · 0 tasks · including descendants');
 }finally{f.close();}
});
