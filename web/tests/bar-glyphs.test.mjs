// The bars' pictures (src/app/bar-glyphs.ts): the body and the mind filled to their level round its number, the flag's figure, the four
// orders of the side panel, and mask and clip ids that no two drawings share.
import{test}from'node:test';import assert from'node:assert/strict';
import{loadApp}from'./helpers/app-module.mjs';
const g=await loadApp("export * from './src/app/bar-glyphs.ts';");
test('the body and the mind fill with the level round its number: empty at 0, a gap at the top at 9, solid with no number when full',()=>{
 for(const[draw,foot,top]of[[g.bodyGlyph,22,9.4],[g.mindGlyph,16.8,2.2]]){
  const line=n=>Number(/<rect y="([\d.]+)"/.exec(draw(n))[1]),lines=[0,1,2,3,4,5,6,7,8,9].map(line);
  assert.equal(lines[0],foot,'empty at 0');assert.ok(lines.every((y,i)=>!i||y<lines[i-1]),`each level is higher: ${lines}`);
  assert.ok(lines[9]-top>=2.5&&lines[9]-top<=3.5,`about 2 px of gap inside the line at 9: ${lines[9]}`);
  assert.equal(draw(6).match(/>6<\/text>/g).length,2,'cut out of the fill, and drawn above it');
  for(const full of [null,10])assert.match(draw(full),/^<svg[^>]*><path d="[^"]+" fill="currentColor"\/>/);assert.doesNotMatch(draw(null),/<text|<mask/);
 }
});
test('each order has one picture of its own, an outline until its style fills it',()=>{
 const all=['tree','priority','importance','urgency'].map(g.orderGlyph);assert.equal(new Set(all).size,4);
 for(const s of all){assert.match(s,/^<svg class="order-glyph"[^>]* fill="none"/);assert.doesNotMatch(s,/ id=/);}
});
test('the flag holds its figure',()=>assert.match(g.flagGlyph('12k'),/>12k<\/text><\/mask>/));
test('no two drawings share an id',()=>{
 const ids=[g.mindGlyph(4),g.mindGlyph(4),g.flagGlyph('1'),g.flagGlyph('1')].flatMap(s=>[...s.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]));
 assert.equal(ids.length,8);assert.equal(new Set(ids).size,8);
 for(const s of [g.mindGlyph(4),g.flagGlyph('1')]){const own=new Set([...s.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]));for(const[,ref]of s.matchAll(/url\(#([^)]+)\)/g))assert.ok(own.has(ref),ref);}
});
