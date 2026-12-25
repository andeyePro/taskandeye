import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {releaseAssets} from '../scripts/release-assets.mjs';

const app='a'.repeat(64),core='b'.repeat(64),version=(await readFile(new URL('../../VERSION',import.meta.url),'utf8')).trim();
const {buildIdentifier}=await import('../.test-output/app-build-identifier.mjs');

test('requires exactly one full app and core hash; URLs and other query data are not copied',()=>{
 assert.deepEqual(buildIdentifier(`https://example.test/app.js?v=${app}&core=${core}&private=synthetic`),{app,core});
 for(const query of ['',`v=${app}`,`v=${app}&core=${core.slice(0,12)}`,`v=${app.toUpperCase()}&core=${core}`,`v=${app}&core=${core}&v=${app}`,`v=${app}&core=${core}&core=${core}`,`v=<script>&core=${core}`])assert.equal(buildIdentifier(`https://example.test/app.js?${query}`),null);
});

class ElementDouble{
 children=[];textContent='';value='';disabled=false;open=false;focused=false;selected=false;
 append(...children){this.children.push(...children);}
 setAttribute(name,value){this[name]=value;}
 focus(){this.focused=true;}
 select(){this.selected=true;}
}

test('MOCK DOM: copy exact loaded hashes, reject clipboard failure honestly, and work without clipboard',async()=>{
 const priorDocument=globalThis.document,priorNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 globalThis.document={createElement(tag){return Object.assign(new ElementDouble(),{tag});}};
 try{
  const {appendBuildIdentifier}=await import(`../.test-output/app-build-identifier.mjs?v=${app}&core=${core}`);
  const parent=new ElementDouble();appendBuildIdentifier(parent);
  const [shown,line,copy,details,status]=parent.children[0].children,input=details.children[1].children[1];
  assert.equal(shown.textContent,`Task&I ${version}`);
  assert.equal(line.children[1].textContent,`${app.slice(0,12)} / ${core.slice(0,12)}`);
  assert.equal(input.readOnly,true);
  let copied;
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{async writeText(text){copied=text;}}}});
  await copy.onclick();assert.equal(copied,`Task&I ${version} web app=${app} core=${core}`);assert.equal(status.textContent,'Build identifier copied.');assert.equal(copy.disabled,false);
  for(const navigator of [{clipboard:{async writeText(){throw Error('denied');}}},{}]){
   Object.defineProperty(globalThis,'navigator',{configurable:true,value:navigator});
   await copy.onclick();assert.equal(details.open,true);assert.equal(input.focused,true);assert.equal(input.selected,true);assert.match(status.textContent,/Copy unavailable/);assert.equal(copy.disabled,false);
  }
  const unknown=await import('../.test-output/app-build-identifier.mjs');
  const unversioned=new ElementDouble();unknown.appendBuildIdentifier(unversioned);
  assert.equal(unversioned.children[0].children.length,2);assert.match(unversioned.children[0].children[1].children[1].textContent,/Unavailable/);
 }finally{
  globalThis.document=priorDocument;
  if(priorNavigator)Object.defineProperty(globalThis,'navigator',priorNavigator);else delete globalThis.navigator;
 }
});

test('actual release metadata identifies both payloads and keeps an old loaded identifier after a newer release',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'build-identifier-'));
 try{
  const files={'index.html':'<script type="module" src="./app.js"></script><link href="./app.css">','app.js':'old app','app.css':'style','core.wasm':'old core','manifest.webmanifest':'{}','icon.svg':'icon'};
  const release=async()=>{
   for(const [name,bytes]of Object.entries(files))await writeFile(join(directory,name),bytes);
   await releaseAssets(directory);
   const html=await readFile(join(directory,'index.html'),'utf8');
   return new URL(html.match(/src="([^"]+)"/)[1].replaceAll('&amp;','&'),'https://example.test/').href;
  };
  const firstURL=await release(),loaded=buildIdentifier(firstURL);
  assert.ok(loaded);assert.equal(buildIdentifier(await release()).app,loaded.app);
  files['core.wasm']='new core';const changedCore=buildIdentifier(await release());
  assert.equal(changedCore.app,loaded.app);assert.notEqual(changedCore.core,loaded.core);
  files['app.js']='new app';const newer=buildIdentifier(await release());
  assert.notEqual(newer.app,loaded.app);assert.deepEqual(buildIdentifier(firstURL),loaded);
 }finally{await rm(directory,{recursive:true,force:true});}
});
