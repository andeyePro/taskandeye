import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as model from '../.test-output/model.mjs';
import * as ai from '../.test-output/hide-ai.mjs';
import * as bot from '../.test-output/help-bot.mjs';
import * as h from '../.test-output/hosted.mjs';
import {mergeWorkspaces} from '../.test-output/merge.mjs';
import {onlySample,withoutAiStep} from '../.test-output/sample.mjs';

const CODE='ABCDE-FGHJK-MNPQR-STVWX',words=w=>w.tasks.flatMap(t=>[t.title,t.context]);
test('a present’s link can ask for no AI, and still redeems',()=>{
 const link=h.giftLink('https://task.andeye.com/app',CODE,true),hash=new URL(link).hash;
 assert.equal(hash,`#redeem=${CODE}&ai=no`);assert.equal(h.readRedeemLink(hash),CODE);assert.equal(h.brokenRedeemLink(hash),null);
 assert.equal(ai.linkHidesAi(hash),true);for(const no of['',`#redeem=${CODE}`,'#ai=yes','#task=1'])assert.equal(ai.linkHidesAi(no),false,no);
});
test('the setting is one more record of commandPrefs: valid, later wins, and other choices stay',()=>{
 const w=model.workspace('empty');assert.equal(ai.hideAiIn(w),undefined);
 w.commandPrefs=[{command:'new-task',at:1,key:null}];ai.setHideAi(w,true,10);model.declareFeatures(w);
 const on=model.validate(w);assert.equal(ai.hideAiIn(on),true);assert.equal(on.commandPrefs.length,2);assert.ok(on.requiredFeatures.includes('command-prefs-v1'));
 const off=structuredClone(on);ai.setHideAi(off,false,10);assert.equal(ai.hideAiIn(model.validate(off)),false);
 assert.equal(ai.hideAiIn(mergeWorkspaces(on,off,on,model.validate).workspace??mergeWorkspaces(on,off,on,model.validate)),false);
});
test('until the tasks say, the device does; someone who uses an agent keeps seeing it unless they choose',()=>{
 const plain=model.workspace('empty'),agents={...model.workspace('demo')};agents.tasks[0].tags=['agent:claude'];
 let shown=plain;ai.hideAiFor(()=>shown);assert.equal(ai.aiHidden(),false);
 ai.hideAiHere(true);assert.equal(ai.aiHidden(),true);shown=agents;assert.equal(ai.aiHidden(),false);
 shown=structuredClone(agents);ai.setHideAi(shown,true,1);assert.equal(ai.aiHidden(),true);
 shown=structuredClone(plain);ai.setHideAi(shown,false,1);assert.equal(ai.aiHidden(),false);ai.hideAiHere(false);
});
test('the first steps leave out the one about AI, and an untouched one goes when AI is hidden later',()=>{
 const all=model.workspace('steps',false),few=model.workspace('steps',true);
 assert.deepEqual([all.tasks.length,few.tasks.length],[9,8]);assert.ok(ai.mentionsAi(...words(all)));assert.ok(!ai.mentionsAi(...words(few)));
 assert.ok(onlySample(few));const later=withoutAiStep(all);assert.deepEqual(words(later),words(few));assert.equal(withoutAiStep(few),few);
 const wrote=structuredClone(all);wrote.tasks[8].context='My notes';assert.equal(withoutAiStep(wrote).tasks.length,9);
});
test('Help without AI: neither the guide nor its own words mention it, and it still answers',async()=>{
 const index=JSON.parse(await readFile(new URL('../.test-output/help-index.json',import.meta.url),'utf8')),plain=bot.withoutAi(index);
 for(const p of plain.parts)assert.ok(!ai.mentionsAi(p.page,p.head,...p.says,...p.text),`${p.page}: ${p.head}`);
 assert.ok(plain.parts.length>index.parts.length/2,`${plain.parts.length} of ${index.parts.length}`);
 for(const q of['deadline','repeat','back up','sync'])assert.ok(bot.answerHelp(plain,[],q).found.length,q);
 for(const person of[true,false])assert.ok(!ai.mentionsAi(bot.helpFirst(false,person,true)));
});
