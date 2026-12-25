// Loads a module of src/app/ in Node with its sibling modules replaced: a test gives what it needs in `mocks` (module name,
// then export name) and every other export is a function that returns ''. `real` names siblings to load as they are. The page
// is a stub: elements come from `els` by id and from `lists` by selector, and what dom.ts `on` binds is kept in `handlers`.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const web=fileURLToPath(new URL('../..',import.meta.url)),none=()=>{};
export const page={mocks:{},handlers:{},els:{},lists:{}};
// What the conversation asks of deny.ts for every task: no agent has said a Deny is wrong, and none is left unchecked.
const DEFAULTS={denialIds:()=>new Map(),denyNoticed:()=>-Infinity};
globalThis.__appModule=(module,name)=>{const m=page.mocks[module];return m&&name in m?m[name]:DEFAULTS[name]??(name==='inNativeMode'?()=>false:()=>'');};
export const el=(over={})=>({dataset:{},isConnected:true,disabled:false,value:'',hidden:false,style:{},classList:{add:none,remove:none},addEventListener:none,removeEventListener:none,setAttribute:none,closest:()=>null,querySelector:()=>null,querySelectorAll:()=>[],focus:none,setSelectionRange:none,dispatchEvent:none,matches:()=>false,contains:()=>false,append:none,click:none,...over});
export function stubPage(){
 const store=new Map();
 Object.assign(globalThis,{addEventListener:none,location:{hash:'',href:'https://example.invalid/'},history:{replaceState:none},getSelection:()=>null,CSS:{escape:x=>x},
  localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
  document:{addEventListener:none,visibilityState:'visible',activeElement:null,body:el(),getElementById:id=>page.els[id]??null,querySelector:s=>page.els[s.replace(/^#/,'')]??null,querySelectorAll:s=>page.lists[s]??[],createElement:()=>el()}});
}
export async function loadApp(entry,real=[]){
 const mocks={name:'mocks',setup(b){
  b.onResolve({filter:/^\.\/[\w-]+(\.css)?$/},a=>{const name=a.path.slice(2);return !a.importer.includes('/src/app/')||real.includes(name)||name.endsWith('.css')?undefined:{path:name,namespace:'mock'};});
  b.onLoad({filter:/.*/,namespace:'mock'},a=>({loader:'js',contents:`module.exports=Object.create(new Proxy({},{get:(_,k)=>typeof k==='symbol'?undefined:globalThis.__appModule(${JSON.stringify(a.path)},k),has:()=>true}))`}));
 }};
 const built=await build({stdin:{contents:entry,resolveDir:web,loader:'ts'},bundle:true,write:false,format:'esm',platform:'node',loader:{'.css':'empty'},logLevel:'error',plugins:[mocks],
  define:{'globalThis.TASKANDEYE_BETA':'true','globalThis.TASKANDEYE_HOSTED':'true','globalThis.TASKANDEYE_VERSION':'"1"','globalThis.TASKANDEYE_PUBLIC_REPO_URL':'""',TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify(readFileSync(web+'/.test-output/link-kernel.wasm','base64'))}});
 return import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
}
