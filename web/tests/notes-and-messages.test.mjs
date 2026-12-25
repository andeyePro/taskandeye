import {test} from 'node:test';
import assert from 'node:assert/strict';
import {messageBodyHtml,notesHtml} from '../.test-output/native-inline.mjs';
import {checkLines,tickedLine} from '../.test-output/message-checks.mjs';
import {columnOf,messageLookHtml} from '../.test-output/message-look.mjs';
import {hostToShow,linkPlace} from '../.test-output/app-links.mjs';
import {continueList,makeLink,toggleList,toggleMark} from '../.test-output/markdown-keys.mjs';

const W='invented-workspace',ID='11111111-1111-4111-8111-111111111111',TASKS=[{id:ID,title:'Buy <roses>'}];
const html=text=>messageBodyHtml(text,W,[],null,TASKS),bare=text=>html(text).replace(/ data-line="\d+"/g,'');
const at=(href,f)=>{const was=globalThis.location;globalThis.location=new URL(href);try{return f();}finally{globalThis.location=was;}};

test('a note is drawn exactly as a message is, whatever is in it',()=>{
 for(const text of ['Plain words','**Bold** _em_ ~~gone~~ `code`','# Head\n\nwords\nmore words','- a\n  - b\n\n1. x\n2. y','> said\n> more\n\nmine','| a | b |\n|---|---|\n| 1 | **2** |','```js\nlet x=1;\n```','https://example.invalid/a and me\u0040example.invalid','2*3*4 = 24'])
  assert.equal(notesHtml(text,W,TASKS).replace(/ data-line="\d+"/g,'').replace(/^<span>([\s\S]*)<\/span>$/,'$1'),bare(text),JSON.stringify(text));
});
test('plain text written before keeps its meaning',()=>{
 for(const text of ['2 * 3 * 4','2*3*4 = 24','a*b*c','x**2 + y**2','snake_case_name','#hashtag and C# and #1','Name: ____ Date: ____','>5 people\n>6 people','---','Title\n=====','    four spaces','[ref]: https://example.invalid','C:\\Users\\me','~5 or ~10','a < b & c > d'])
  assert.doesNotMatch(html(text),/<(?:em|strong|s|h\d|ul|ol|blockquote|pre|hr)\b/,JSON.stringify(text));
 assert.match(html('**5**kg'),/<strong>5<\/strong>kg/);assert.match(html('これは**重要**です'),/<strong>/,'an alphabet with no spaces still has bold');
});
test('numbers show as typed, and lines at the margin stay out of the list or quote above',()=>{
 assert.match(html('1. a\n2. b\n5. c'),/<li>a<\/li><li>b<\/li><li value="5">c<\/li>/);
 assert.match(html('3. x\n4. y'),/<ol start="3"><li>x<\/li><li>y<\/li>/);assert.match(html('1. a\n1. b'),/<li>a<\/li><li>b<\/li>/);
 assert.match(html('- eggs\nCall Bob'),/<ul><li>eggs<\/li><\/ul><p>Call Bob<\/p>/);assert.match(html('- eggs\n  and milk'),/<li>eggs\nand milk<\/li>/);
 assert.match(html('> theirs\nmine'),/<blockquote><p>theirs<\/p><\/blockquote><p>mine<\/p>/);assert.match(html('> a\n>> b'),/<blockquote><p>a<\/p><blockquote><p>b<\/p>/);
});
test('hostile text makes no element, no script link and no request, and a link says where it goes',()=>{
 for(const text of ['<img src=x onerror=alert(1)>','<script>alert(1)</script>','[x](javascript:alert(1))','[x](JaVaScRiPt:alert(1))','[x](java\tscript:alert(1))','[x](data:text/html,<script>1</script>)','[x](vbscript:x)','[x](file:///etc/passwd)','<javascript:alert(1)>','[x](&#106;avascript:alert(1))','![x](javascript:alert(1))','![x](data:image/svg+xml,<svg onload=alert(1)>)','[x](https://user:pw\u0040example.invalid)','[x](//example.invalid)','> <iframe src=x>','| <b onclick=x> |\n|---|\n| <i> |','```"><img src=x>\nx\n```','# <svg onload=x>','- [ ] <img src=x onerror=y>','[a](https://example.invalid/"onmouseover="x)','[x](blob:https://example.invalid/1)']){
  for(const out of [html(text),notesHtml(text,W,TASKS)]){
   assert.doesNotMatch(out.replace(/<svg viewBox="0 0 20 20" aria-hidden="true">.*?<\/svg>/g,''),/<(?:img|script|iframe|svg|b|i|object|link|style)\b/i,text);
   for(const [tag] of out.matchAll(/<[^>]*>/g))assert.doesNotMatch(tag.replace(/"[^"]*"/g,'""'),/\son\w+=|javascript:/i,text);
   for(const [,href] of out.matchAll(/href="([^"]*)"/g))assert.match(href,/^(?:https?:\/\/|mailto:|#)/,text);
  }
 }
 const image=html('![a cat](https://example.invalid/track.png)');assert.match(image,/^<a href="https:\/\/example\.invalid\/track\.png" target="_blank" rel="noopener noreferrer"[^>]*data-host="example\.invalid">a cat<\/a>$/);
 assert.match(html('[bank.example](https://evil.example/x)'),/data-host="evil\.example">bank\.example</);assert.match(html('[https://bank.example/login](https://evil.example)'),/data-host="evil\.example"/);
 assert.match(html('[Your bank](https://evil.example)'),/title="https:\/\/evil\.example" data-host="evil\.example"/);
 assert.doesNotMatch(html('https://example.invalid/a and [example.invalid/b](https://www.example.invalid/b)'),/data-host/);
 assert.match(html('https://аpple.com/x'),/data-host="xn--pple-43d\.com"/);assert.doesNotMatch(html('[\u202emoc.knab](https://evil.example)'),/\u202e/);
 assert.equal(hostToShow('https://bank.example\u0040evil.example','evil.example'),'evil.example');
});
test('a link to a place in this Task&I opens here in every form people use; anything else opens in a new tab',()=>{
 const inside=(value,from='https://task-beta.andeye.com/')=>at(from,()=>linkPlace(value,W,TASKS)),long=`#task=${encodeURIComponent(JSON.stringify([W,ID]))}`;
 for(const value of [`https://task-beta.andeye.com/#t/buy-roses-11111111`,`https://task-beta.andeye.com/app#t/11111111`,`http://task-beta.andeye.com/#t/11111111`,`https://task.andeye.com/#t/11111111`,`https://task.andeye.com/app#t/roses-${ID}`,`https://task.andeye.com/${long}`,`taskandeye://node/${ID}`,`taskandeye://node/${ID}/message/${ID}`,'#t/11111111/22222222','#settings/themes','https://task-beta.andeye.com/#settings','https://task.andeye.com/#settings/themes','https://task-beta.andeye.com/#time'])
  assert.deepEqual([inside(value)?.external,inside(value)?.href[0]],[false,'#'],value);
 assert.equal(inside('https://task-beta.andeye.com/#t/99999999').external,false,'one not here is said here, not opened blank');
 for(const value of ['https://task.andeye.com/#t/99999999','https://task.andeye.com/#task=%5B%22another%22%2C%22x%22%5D','https://task.andeye.com/docs/','https://task-beta.andeye.com/docs/plus/','/docs/','https://task.andeye.com/','https://task.andeye.com/app'])
  assert.deepEqual(inside(value),{href:value,external:false},value+': Task&I elsewhere, in this tab');
 assert.deepEqual([inside('/#t/11111111').href,inside('/app#t/roses-11111111/22222222').href,inside('/#settings').href],['#t/11111111','#t/roses-11111111/22222222','#settings']);
 for(const hash of ['#settings/backups','#time'])assert.equal(inside('https://task.andeye.com/'+hash).href,hash,'the other address\'s Settings and time view are these ones');
 for(const value of ['//evil.example/#t/11111111','/evil','/pricing','/#pair=x'])assert.equal(inside(value),null,value);
 for(const text of ['/#t/11111111','/app#t/11111111','See #settings/themes, or #time.','[here](/app#t/11111111)','[Settings](#settings)'])assert.match(at('https://task-beta.andeye.com/',()=>html(text)),/<a href="#(?:t|settings|time)[^"]*">/,text);
 assert.doesNotMatch(html('issue#settings and #timeless'),/<a /);
 for(const value of ['https://task-beta.andeye.com/pricing#t/11111111','https://task-beta.andeye.com/#pair=x','https://task-beta.andeye.com/#here=x','https://evil.example/#t/11111111','https://task.andeye.com.evil.example/#t/11111111','mailto:me\u0040example.invalid'])assert.equal(inside(value).external,true,value);
 assert.equal(inside('https://task.andeye.com/#settings','https://own.example/').external,true,'another server\'s Settings');
 assert.equal(at('https://task-beta.andeye.com/',()=>html(`See taskandeye://node/${ID} and https://task.andeye.com/#t/11111111.`)).match(/">Buy &lt;roses&gt;<\/a>/g).length,2);
});
test('a bare task link ends where its letters do',()=>{
 assert.doesNotMatch(html('x #t/11111111p and #t/11111111é'),/<a /);assert.match(html('(#t/11111111)'),/<a /);
});
test('ticks: a line in a box of text is text, and a tick changes only what is between its brackets',()=>{
 assert.deepEqual(checkLines('[] a\n```\n- [ ] b\n```\n1. [x] c\n~~~\n[ ] d').map(l=>l.line),[0,4]);
 const text='Before\n  - [ ] milk  \n[] eggs\n1. [X] tea\nAfter';
 assert.equal(tickedLine(text,1,true),text.replace('- [ ]','- [x]'));assert.equal(tickedLine(text,2,true),text.replace('[] eggs','[x] eggs'));assert.equal(tickedLine(text,3,false),text.replace('[X]','[ ]'));assert.equal(tickedLine(text,0,true),null);
 assert.match(notesHtml(text,W,[]),/data-note-line="1"/);assert.match(notesHtml(text,W,[],false),/data-note-line="1" disabled/);
});
test('a press on a drawn note finds its place in the text',()=>{
 for(const [line,drawn,want] of [['## A **bold** word','A bold','## A **bold'],['- [ ] buy [milk](https://example.invalid/milk) now','buy milk n','- [ ] buy [milk](https://example.invalid/milk) n'],['plain','pla','pla'],['> quoted','','> '],['1. one','one','1. one'],['a \\* b','a * ','a \\* ']])assert.equal(line.slice(0,columnOf(line,drawn)),want);
});
const after=(value,edit)=>edit?value.slice(0,edit.from)+edit.text+value.slice(edit.to):value,shown=(value,edit)=>{const v=after(value,edit);return v.slice(0,edit.start)+'<'+v.slice(edit.start,edit.end)+'>'+v.slice(edit.end);};
test('bold, italic, link and list keys put marks on and take them off, and touch nothing else',()=>{
 assert.equal(shown('one two',toggleMark('one two',4,7,'**')),'one **<two>**');assert.equal(shown('one **two**',toggleMark('one **two**',6,9,'**')),'one <two>');
 assert.equal(shown('**two**',toggleMark('**two**',0,7,'**')),'<two>');assert.equal(shown('**two**',toggleMark('**two**',2,5,'*')),'***<two>***');assert.equal(shown('a  ',toggleMark('a  ',0,3,'*')),'*<a>*  ');assert.equal(shown('',toggleMark('',0,0,'**')),'**<>**');
 assert.equal(shown('see here',makeLink('see here',4,8)),'see [here](<>)');assert.equal(shown('https://example.invalid',makeLink('https://example.invalid',0,23)),'[<>](https://example.invalid)');
 assert.equal(after('a\nb\n\nc',toggleList('a\nb\n\nc',0,6,false)),'- a\n- b\n\n- c');assert.equal(after('- a\n- b',toggleList('- a\n- b',0,7,false)),'a\nb');assert.equal(after('- a\n  - b',toggleList('- a\n  - b',0,9,true)),'1. a\n  2. b');
 assert.equal(shown('a\nbc',toggleList('a\nbc',3,3,false)),'a\n- b<>c');
});
test('Return goes on with a list, numbers on, clears a tick, and ends the list on an empty item',()=>{
 const pressed=text=>{const at=text.indexOf('|'),value=text.slice(0,at)+'\n'+text.slice(at+1),edit=continueList(value,at+1);return edit?shown(value,edit).replace('<>','|'):value.slice(0,at+1)+'|'+value.slice(at+1);};
 for(const [was,now] of [['- a|','- a\n- |'],['  * a|b','  * a\n  * |b'],['9. a|','9. a\n10. |'],['2) a|','2) a\n3) |'],['- [x] a|','- [x] a\n- [ ] |'],['[] a|','[] a\n[] |'],['x\n- |','x\n|'],['- [ ] |\ny','|\ny'],['plain|','plain\n|'],['-5 degrees|','-5 degrees\n|'],['|- a','\n|- a'],['```\n- a|','```\n- a\n|'],['1.5 kg|','1.5 kg\n|'],['[link](x)|','[link](x)\n|']])assert.equal(pressed(was),now,was);
});
test('the box typed in marks a quote as it marks the rest, and keeps every character',()=>{
 const look=messageLookHtml('> a **b**');assert.match(look,/<span class="m">&gt;<\/span>/);assert.match(look,/<span class="b">b<\/span>/);
});
