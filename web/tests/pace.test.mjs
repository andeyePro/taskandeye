// What a sync works out in pieces, and quicker, so that a letter being typed shows at once (src/pace.ts) is byte for byte what it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import * as e from '../.test-output/e2ee.mjs';
import * as h from '../.test-output/hosted.mjs';
import {workspace} from '../dist/model.mjs';
import {largeWorkspace,randomly} from './helpers/large-workspace.mjs';

const load=async contents=>import('data:text/javascript;base64,'+Buffer.from((await build({stdin:{contents,resolveDir:new URL('../src/',import.meta.url).pathname,loader:'ts'},bundle:true,write:false,format:'esm',platform:'node'})).outputFiles[0].text).toString('base64'));
const {canonicalInPieces,parseInPieces,utf8InPieces}=await load(`export*from'./e2ee/canonical'`);
// As they were written before.
const utf8=t=>new TextEncoder().encode(t),byteOrder=(a,b)=>Buffer.compare(utf8(a),utf8(b)),SHORT={'"':'\\"','\\':'\\\\','\b':'\\b','\t':'\\t','\n':'\\n','\f':'\\f','\r':'\\r'};
const string=v=>'"'+v.normalize('NFC').replace(/["\\\u0000-\u001f]/g,c=>SHORT[c]??'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))+'"';
const write=v=>v===null||typeof v!=='object'?typeof v==='string'?string(v):String(v):Array.isArray(v)?'['+v.map(write).join(',')+']':'{'+Object.entries(v).map(([k,x])=>[k.normalize('NFC'),x]).sort((a,b)=>byteOrder(a[0],b[0])).map(([k,x])=>string(k)+':'+write(x)).join(',')+'}';
const PIECES=['a','Z','~',' ','"','\\','\n','\u0001','\u007f','é','e\u0301','\ue000','\uffff','😀','𐀀','日本','{','_'];

test('canonical JSON is the same bytes, whole and in pieces, for any text and any keys',async()=>{
 const random=randomly(77),text=()=>Array.from({length:random(6)},()=>PIECES[random(PIECES.length)]).join(''),value=depth=>{const kind=random(depth>3?4:6);return kind===0?null:kind===1?random(2)===1:kind===2?random(1e9)-5e8:kind===3?text():kind===4?Array.from({length:random(5)},()=>value(depth+1)):Object.fromEntries(Array.from({length:random(7)},()=>[text().normalize('NFC'),value(depth+1)]));};
 for(let i=0;i<3000;i++){const v=value(0),want=write(v);assert.equal(e.canonicalString(v),want);const bytes=await canonicalInPieces(v);assert.equal(new TextDecoder().decode(bytes),want);assert.deepEqual(await parseInPieces(bytes),JSON.parse(want));}
 const w=largeWorkspace(workspace('Invented'),{tasks:340,messages:900,seed:3,now:1.7e12});assert.equal(new TextDecoder().decode(await canonicalInPieces(w)),write(w));
});
test('a long text is the same bytes a piece at a time, wherever it is cut',async()=>{
 const text='aé日😀𐀀\ud800b'.repeat(40);for(let size=1;size<24;size++)assert.deepEqual(await utf8InPieces(text,size),utf8(text));
});
test('what is not canonical is refused in pieces as it is whole',async()=>{
 for(const bad of['{"b":1,"a":2}','{"a":1.5}','{"a": 1}','{"a":1,"a":1}','{"a":"e\u0301"}','nonsense'])await assert.rejects(parseInPieces(utf8(bad)),e.FormatError.name?{name:e.FormatError.name}:Error,bad);
 for(const bad of[{a:undefined},{a:1.5},{a:-0},{a:'\ud800'},{a:[{b:()=>1}]},{'é':1,'e\u0301':2}]){assert.throws(()=>e.canonical(bad));await assert.rejects(canonicalInPieces(bad));}
});
test('base64url is as Node writes it, and any other spelling is refused',()=>{
 const random=randomly(5);
 for(let n=0;n<400;n++){const bytes=Uint8Array.from({length:n%67},()=>random(256)),text=Buffer.from(bytes).toString('base64url');assert.equal(e.b64url(bytes),text);assert.deepEqual([...e.fromB64url(text)],[...bytes]);}
 for(const bad of['A','AB=','A+==','AB','ABD','é234','AAAAA','AA A','/w'])assert.throws(()=>e.fromB64url(bad),bad);
 assert.throws(()=>e.fromB64url('AAAA',2));
});
test('a whole workspace sealed and opened again is the same one',async()=>{
 const acct='01980000-0000-7000-8000-0000000000a1',ws='01980000-0000-7000-8000-0000000000b1',dev='01980000-0000-7000-8000-0000000000c1',keyring=e.Keyring.create(acct,ws),device=await e.generateDeviceKeys(),w=largeWorkspace(workspace('Invented'),{tasks:340,messages:800,seed:9,now:1.7e12});
 const sealed=await e.sealPayload('doc',w,{acct,ws,dev,ver:1,z:'deflate-raw'},{baseKey:keyring.baseKey(),signKey:device.ds.privateKey}),opened=await e.openEnvelope(e.decodeBinary(e.encodeBinary(sealed)),{baseKey:keyring.baseKey(),verifyKey:device.ds.publicKey});
 assert.deepEqual(opened.value,JSON.parse(JSON.stringify(w)));
});
test('the fingerprint an agent’s copy says is the hash of its tasks, messages and replies, asked for beforehand or not',async()=>{
 const w=largeWorkspace(workspace('Invented'),{tasks:60,messages:200,seed:4,now:1.7e12}),x={workspace:w,journal:h.emptyJournal(),version:1,now:()=>1.7e12,order:()=>0},c={id:'invented',workspace:w.id,root:null,personas:['claude'],account:'invented'};
 const want=s=>createHash('sha256').update(JSON.stringify({tasks:s.tasks,messages:s.messages,replies:s.replies})).digest('hex');
 let s=h.agentSnapshot(x,c);assert.equal(s.fingerprint,want(s));
 w.tasks=w.tasks.map((t,i)=>i?t:{...t,title:'Invented change'});await h.primeSnapshot(x,c);s=h.agentSnapshot(x,c);assert.equal(s.fingerprint,want(s));
 w.tasks=w.tasks.map((t,i)=>i?t:{...t,title:'Invented chance'});s=h.agentSnapshot(x,c);assert.equal(s.fingerprint,want(s));assert.equal(JSON.parse(JSON.stringify(s)).fingerprint,s.fingerprint);
});
test('work that cannot be cut up waits for a pause in typing, and for what a press draws',async()=>{
 const heard={},was={document:globalThis.document,HTMLElement:globalThis.HTMLElement,HTMLTextAreaElement:globalThis.HTMLTextAreaElement,HTMLInputElement:globalThis.HTMLInputElement};
 globalThis.HTMLElement=class{};globalThis.HTMLInputElement=class{};globalThis.HTMLTextAreaElement=class{};globalThis.document={visibilityState:'visible',addEventListener:(kind,run)=>{heard[kind]=run;}};
 try{
  const {watchTyping,whenQuiet,typingFor}=await load(`export*from'./pace'`),took=async()=>{const t=performance.now();await whenQuiet();return performance.now()-t;};
  watchTyping();assert.ok(await took()<50,'at once with nobody there');
  heard.input({target:new HTMLTextAreaElement()});assert.ok(typingFor(3000)>2900);const typed=await took();assert.ok(typed>950&&typed<1800,`${typed}`);
  heard.input({target:new HTMLTextAreaElement()});heard.pointerdown({});assert.ok(typingFor(3000)<=500,'a press ends the wait for typing');const pressed=await took();assert.ok(pressed>450&&pressed<1300,`${pressed}`);
  heard.input({target:new HTMLTextAreaElement()});document.visibilityState='hidden';heard.visibilitychange({});assert.ok(await took()<50,'at once as the page is left');
 }finally{Object.assign(globalThis,was);}
});
