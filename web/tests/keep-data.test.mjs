// Whether a browser may delete the tasks it holds (src/keep-data.ts), for the browsers people have. Invented values only.
import{test}from'node:test';import assert from'node:assert/strict';
import{asksPerson,browserName,deviceWord,goneCard,isWebKit,storageRisk,usedBefore}from'../.test-output/keep-data.mjs';

const kit='AppleWebKit/605.1.15 (KHTML, like Gecko)',nav=(userAgent,maxTouchPoints=0)=>({userAgent,maxTouchPoints});
const mac='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',phone='Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)';
const B={
 safari:nav(`${mac} ${kit} Version/27.2 Safari/605.1.15`),
 iphone:nav(`${phone} ${kit} Version/27.2 Mobile/15E148 Safari/604.1`,5),
 ipad:nav(`${mac} ${kit} Version/27.2 Safari/605.1.15`,5),
 chromeOnIphone:nav(`${phone} ${kit} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`,5),
 chrome:nav(`${mac} AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36`),
 android:nav('Mozilla/5.0 (Linux; Android 15; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',5),
 firefox:nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0'),
};
const risk=(name,o={})=>storageRisk({nav:B[name],installed:false,synced:false,persistent:false,...o});

test('Safari in a tab, and any browser on an iPhone or iPad, clears after a time unused',()=>{
 for(const name of ['safari','iphone','ipad','chromeOnIphone']){assert.equal(isWebKit(B[name]),true,name);assert.equal(risk(name),'clears',name);}
});
test('on the Home Screen or in the Dock, with Sync, or once promised, there is nothing to say',()=>{
 for(const name of ['safari','iphone','ipad'])assert.equal(risk(name,{installed:true}),null,name);
 for(const name of Object.keys(B)){assert.equal(risk(name,{synced:true}),null,name);assert.equal(risk(name,{persistent:true}),null,name);}
});
test('other browsers may clear only when space runs low, installed or not',()=>{
 for(const name of ['chrome','android','firefox']){assert.equal(isWebKit(B[name]),false,name);assert.equal(risk(name),'space',name);assert.equal(risk(name,{installed:true}),'space',name);}
});
test('only Firefox asks the person, so only there does the request wait for a press',()=>{
 assert.deepEqual(Object.keys(B).filter(name=>asksPerson(B[name])),['firefox']);
});
test('the browser and the device have their own names',()=>{
 assert.deepEqual(Object.values(B).map(browserName),['Safari','Safari','Safari','This browser','This browser','This browser','Firefox']);
 assert.deepEqual(Object.values(B).map(deviceWord),['Mac','iPhone','iPad','iPhone','Mac','device','Mac']);
});
test('the marker is found among other cookies, and nothing else counts as it',()=>{
 assert.equal(usedBefore('taskandeye=1'),true);assert.equal(usedBefore('a=b; taskandeye=1; c=d'),true);
 for(const none of ['','taskandeye=12','xtaskandeye=1','taskandeye=0'])assert.equal(usedBefore(none),false,none);
});
test('the card that says the tasks are gone is off until the privacy page covers it',()=>{
 assert.equal(goneCard(),true);
});
