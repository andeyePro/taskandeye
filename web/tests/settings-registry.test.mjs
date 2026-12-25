import{test}from'node:test';import assert from'node:assert/strict';
import{readFileSync,readdirSync}from'node:fs';import{join}from'node:path';import{fileURLToPath}from'node:url';
import{CATEGORIES,NOT_SETTINGS,SETTINGS,SCOPE_WORDS,isSettingPath,searchSettings}from'../.test-output/settings-registry.mjs';

const src=fileURLToPath(new URL('../src/',import.meta.url));
const files=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):e.name.endsWith('.ts')?[join(dir,e.name)]:[]);
const sources=files(src).map(path=>({path:path.slice(src.length),text:readFileSync(path,'utf8')}));
const registered=new Set([...SETTINGS.flatMap(s=>[...(s.keys??[]),...(s.fields??[])]),...Object.keys(NOT_SETTINGS)]);
// Literals that name a key in a file that touches Web Storage; a template's fixed start stands for the key with a '*'.
// File names (taskandeye-time.csv) are not keys.
function storageKeys(){
 const keys=new Map();
 for(const{path,text}of sources){
  if(!/localStorage|sessionStorage|\b(getItem|setItem|removeItem)\(/.test(text))continue;
  for(const m of text.matchAll(/(['"`])(taskandeye[A-Za-z0-9._:/-]*)(\$\{)?/g)){
   const key=m[3]?m[2]+'*':m[2];if(m[1]!=='`'&&m[3])continue;
   if(/\.(json|csv|gz|opml|txt|html)$/.test(key))continue;
   keys.set(key,path);
  }
 }
 return keys;
}
// The optional fields at the top level of model.ts's Workspace type.
function optionalFields(){
 const text=readFileSync(join(src,'model.ts'),'utf8'),start=text.indexOf('export type Workspace = {');assert.ok(start>=0,'Workspace type found');
 const fields=[];let depth=0;
 for(let i=text.indexOf('{',start);i<text.length;i++){
  const c=text[i];if(c==='{'){depth++;continue;}if(c==='}'){if(--depth===0)break;continue;}
  if(depth===1){const m=/^([A-Za-z]\w*)\?:/.exec(text.slice(i));if(m&&!/\w/.test(text[i-1])){fields.push(m[1]);i+=m[1].length;}}
 }
 return fields;
}

test('every Web Storage key in src is a registered setting or in NOT_SETTINGS',()=>{
 const keys=storageKeys();assert.ok(keys.has('taskandeye-strategy-v1')&&keys.has('taskandeye.beta.sidebar-width.v1'),'the scan sees the known keys');
 assert.ok(!keys.has('taskandeye-time.csv'),'file names are not keys');
 const missing=[...keys].filter(([key])=>!registered.has(key)).map(([key,path])=>`${key} (${path})`);
 assert.deepEqual(missing,[],'register each key in settings-registry.ts, or add it to NOT_SETTINGS with why');
});
test('every data-setting in src names a place in the Settings tree',()=>{
 const named=sources.flatMap(({path,text})=>[...text.matchAll(/data-setting="([^"$]*)"/g)].map(m=>({path,value:m[1]})));
 assert.deepEqual(named.filter(n=>!isSettingPath(n.value)),[]);
});
test('each setting has a unique path under a category, plain words and a scope',()=>{
 const paths=SETTINGS.map(s=>s.path);assert.equal(new Set(paths).size,paths.length);
 for(const s of SETTINGS){
  assert.ok(CATEGORIES.some(c=>s.path.startsWith(c.path+'/')),s.path);assert.ok(SCOPE_WORDS[s.scope],s.path);
  assert.ok(s.explain.length<=80,`${s.path}: one short line`);assert.doesNotMatch(s.name+s.explain,/ [-–—] /,`${s.path}: no dashes as punctuation`);
 }
 assert.ok(isSettingPath('')&&isSettingPath('devices')&&isSettingPath('strategy/quick-wins'));assert.ok(!isSettingPath('strategy/nothing')&&!isSettingPath('devices/'));
});
test('search matches names, synonyms and control words, names first',()=>{
 const paths=q=>searchSettings(q).map(m=>m.setting.path);
 assert.deepEqual(paths('photo'),['people/you','people/agents']);
 assert.deepEqual(paths('mac'),['this-device/time-and-i','devices/devices','devices/pair']);
 assert.equal(paths('quick')[0],'strategy/quick-wins');
 assert.deepEqual(paths('15m'),['strategy/quick-wins'],'a word on a control');
 assert.deepEqual(paths('Window  TITLE'),['this-device/window-title'],'any case and spacing');
 assert.equal(paths('recovery')[0],'account/recovery-key');
 assert.equal(paths('close account')[0],'account/delete');
 assert.deepEqual(paths(''),[]);assert.deepEqual(paths('zzzz'),[]);
 assert.deepEqual(searchSettings('photo',SETTINGS.filter(s=>s.when!=='hosted')),[],'only what is shown');
});
test('the Window title switch saves what #window-title= saves',async()=>{
 const store=new Map(),replaced=[];
 globalThis.localStorage={getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v))};
 globalThis.location={hash:'',pathname:'/',search:''};globalThis.history={replaceState:(...a)=>replaced.push(a)};
 const{setTitleNamesTask,titleNamesTask}=await import('../.test-output/window-title.mjs');
 assert.equal(titleNamesTask(),false,'off unless chosen');
 setTitleNamesTask(true);assert.equal(store.get('taskandeye-window-title-v1'),'on');assert.equal(titleNamesTask(),true);
 setTitleNamesTask(false);assert.equal(titleNamesTask(),false);
 const bySwitch=store.get('taskandeye-window-title-v1');store.clear();
 location.hash='#window-title=off';assert.equal(titleNamesTask(),false);assert.equal(store.get('taskandeye-window-title-v1'),bySwitch,'the hash stores the same value');assert.equal(replaced.length,1,'and is taken off');
 location.hash='#window-title=on';assert.equal(titleNamesTask(),true);
 globalThis.localStorage={getItem:()=>{throw Error('blocked');},setItem:()=>{throw Error('blocked');}};location.hash='';
 assert.doesNotThrow(()=>setTitleNamesTask(true));assert.equal(titleNamesTask(),false,'blocked storage stays off');
});
