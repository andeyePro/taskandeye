import{test}from'node:test';import assert from'node:assert/strict';
import{estimateDisplay,estimateMinutes,estimateText,stepEstimate,estimateStep,MAX_ESTIMATE_MINUTES}from'../.test-output/estimate-units.mjs';
test('minutes show in the largest unit they fill in whole quarters',()=>{
 for(const[m,value,unit]of[[1,1,'min'],[5,5,'min'],[45,45,'min'],[60,1,'h'],[90,1.5,'h'],[100,100,'min'],[1500,25,'h'],[1440,1,'days'],[2160,1.5,'days'],[10080,1,'weeks'],[14400,10,'days'],[15120,1.5,'weeks'],[43200,1,'months'],[64800,1.5,'months'],[518400,12,'months'],[525600,1,'years'],[1051200,2,'years']])assert.deepEqual(estimateDisplay(m),{value,unit},String(m));
 assert.equal(estimateText(90),'1.5 h');assert.equal(estimateText(1440),'1 day');assert.equal(estimateText(20160),'2 weeks');assert.equal(estimateText(30),'30 min');
});
test('a unit just chosen is kept while it shows the minutes to two decimals',()=>{
 assert.deepEqual(estimateDisplay(129600,'days'),{value:90,unit:'days'});assert.deepEqual(estimateDisplay(129600),{value:3,unit:'months'});
 assert.deepEqual(estimateDisplay(100,'h'),{value:100,unit:'min'},'1.6667 h is not exact, so the natural unit');assert.deepEqual(estimateDisplay(30,'h'),{value:0.5,unit:'h'});
});
test('number and unit convert to whole minutes with the native nominal lengths',()=>{
 assert.equal(estimateMinutes(25,'min'),25);assert.equal(estimateMinutes(1.5,'h'),90);assert.equal(estimateMinutes(2,'days'),2880);assert.equal(estimateMinutes(1,'weeks'),10080);assert.equal(estimateMinutes(1,'months'),43200);assert.equal(estimateMinutes(1,'years'),525600);assert.equal(estimateMinutes(0.25,'days'),360);
 for(const[v,u]of[[0,'min'],[-1,'h'],[NaN,'days'],[Infinity,'min'],[0.4,'min'],[11,'years']])assert.equal(estimateMinutes(v,u),null,`${v} ${u}`);
 assert.equal(estimateMinutes(10,'years'),MAX_ESTIMATE_MINUTES);
});
test('stepping moves one unit, and 15 minutes for minutes',()=>{
 assert.equal(estimateStep('min'),15);assert.equal(estimateStep('weeks'),1);
 assert.equal(stepEstimate(20,'min',1),35);assert.equal(stepEstimate(35,'min',-1),20);assert.equal(stepEstimate(10,'min',-1),1);assert.equal(stepEstimate(1,'min',-1),1);
 assert.equal(stepEstimate(1.5,'h',1),2.5);assert.equal(stepEstimate(1.5,'h',-1),0.5);assert.equal(stepEstimate(1,'days',-1),1,'never to zero');assert.equal(stepEstimate(10,'years',1),10,'never past the maximum');
});
