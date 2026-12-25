// The message box's layer (src/message-look.ts) shows what is typed as the finished message will: the same bold, links, headings,
// lists, boxes of text and tick boxes as messageBodyHtml and checklistHtml draw, over exactly the characters typed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {messageLookHtml as look} from '../.test-output/message-look.mjs';
import {messageBodyHtml} from '../.test-output/native-inline.mjs';
const plain=s=>s.replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&#39;',"'").replaceAll('&amp;','&');
// The characters the layer holds, line by line, and the words it draws in one way.
const typed=text=>look(text).split(/(?=<span class="line)/).map(l=>plain(l.replace(/<br>/,'').replace(/<[^>]*>/g,''))).join('\n');
const drawn=(text,name)=>[...look(text).matchAll(/<span class="([^"]*)">([^<]*)<\/span>/g)].filter(m=>m[1].split(' ').includes(name)).map(m=>plain(m[2]));
const CORPUS=['','Plain words','Two\nlines\n','**Bold** and *italic* and ~~struck~~ and `code`','**bold *both* bold**','2 * 3 * 4 is not bold','\\*not bold\\* **yes**','[a link](https://example.invalid/a_(b)) then **more**','https://example.invalid/x and www.example.invalid','<https://example.invalid>',
 '# Heading\nwords\n## Second **bold** ##','- one\n- **two**\n  - nested\n* star\n+ plus','1. first\n2) second\n3. - inside','```\nlet x = **no**;\n\n  # not a heading\n```\nafter','~~~js\nunclosed','| a | **b** |\n|---|---|\n| 1 | `2` |','- [ ] milk\n- [x] **eggs**\n[] bread\n1. [X] numbered','before\n- [ ] item\n# after','<b>raw</b> &amp; &copy; & more','a **b\nc** d','\t tab  and  spaces  ','😀 **😀 bold** é','***all***','** not bold **','`` ` `` tick','![alt](https://example.invalid/i.png) end','- ','#','```','> quoted','# a\n\n- b\n\n\n- c\n'];
test('every character typed is in the layer, in order, whatever is typed',()=>{
 for(const text of CORPUS)assert.equal(typed(text),text,JSON.stringify(text));
 const bits=['**','*','`','```','\n','- ','[ ] ','[x] ','# ','](','[',')','(','|','---','~~','\\','&amp;','<','>','word',' ','😀','1. ','https://e.invalid/a'];let seed=7;
 const next=n=>(seed=seed*48271%2147483647)%n;
 for(let i=0;i<3000;i++){const text=Array.from({length:1+next(14)},()=>bits[next(bits.length)]).join('');assert.equal(typed(text),text,JSON.stringify(text));}
});
test('what is bold in the message is bold in the box, and Markdown’s own marks are faint',()=>{
 for(const text of ['**Bold** words','a **b** and **c d**','- **two** things','\\*not bold\\* **yes**','before **a\nb** after']){
  const finished=[...messageBodyHtml(text,'w').matchAll(/<strong>([\s\S]*?)<\/strong>/g)].map(m=>plain(m[1])).join('').replaceAll('\n','');
  assert.equal(drawn(text,'b').join(''),finished,text);
 }
 assert.deepEqual(drawn('**Bold** words','m'),['**','**']);assert.deepEqual(drawn('2 * 3 * 4','m'),[]);assert.deepEqual(drawn('** not bold **','m'),[]);
});
test('links, struck words and code are drawn as such',()=>{
 assert.deepEqual([drawn('See [the plan](https://example.invalid/a_(b)) now','a'),drawn('See [the plan](https://example.invalid/a_(b)) now','m')],[['the plan'],['[','](https://example.invalid/a_(b))']]);
 assert.deepEqual(drawn('at https://example.invalid/x today','a'),['https://example.invalid/x']);
 assert.deepEqual([drawn('~~old~~ `new`','s'),drawn('~~old~~ `new`','c')],[['old'],['new']]);
});
test('headings are bold, bullets are dots and a box of text is one box',()=>{
 assert.deepEqual([drawn('# Plan','b'),drawn('# Plan','m')],[['Plan'],['# ']]);
 assert.deepEqual(drawn('- one\n- two\n  - three','dot'),['-','-','-']);assert.deepEqual(drawn('- one','dot').concat(drawn('a - b','dot')),['-']);
 const box=look('```\n**x**\n```\nafter');assert.match(box,/^<span class="line code first"><span class="m">```<\/span><\/span><span class="line code">\*\*x\*\*<\/span><span class="line code last"><span class="m">```<\/span><\/span><span class="line">after<\/span>$/);
});
test('tick boxes are drawn over their brackets, ticked where the text says so',()=>{
 const text='- [ ] milk\n[x] **eggs**';
 assert.deepEqual([drawn(text,'box'),drawn(text,'on'),drawn(text,'gone'),drawn(text,'b')],[['[ ]','[x]'],['[x]'],['- '],['eggs']]);
});
test('raw HTML typed in the box is shown as it is typed',()=>{
 for(const text of ['<img src=x onerror=alert(1)>','```\n<script>alert(1)</script>\n```','| <i onclick=x> |\n|---|'])assert.doesNotMatch(look(text),/<(img|script|i )/);
});
