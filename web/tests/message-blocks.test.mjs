import{test}from'node:test';import assert from'node:assert/strict';
import{messageBodyHtml,nativeInlineHtml}from'../.test-output/native-inline.mjs';
import{occurrenceMatches}from'../.test-output/search-occurrences.mjs';

const html=(text,tasks=[])=>messageBodyHtml(text,'w',[],null,tasks);

test('headings, bullet and numbered lists, tables and fenced code are drawn as blocks',()=>{
 const out=html('# Plan\n\nIntro with **bold**.\n\n- one\n- two\n\n1. first\n2. second\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```js\nconst x = 1 < 2;\n```');
 assert.match(out,/^<div class="message-blocks"><h1>Plan<\/h1><p>Intro with <strong>bold<\/strong>\.<\/p><ul><li>one<\/li><li>two<\/li><\/ul><ol><li>first<\/li><li>second<\/li><\/ol>/);
 assert.match(out,/<table><thead><tr><th>a<\/th><th>b<\/th><\/tr><\/thead><tbody><tr><td>1<\/td><td>2<\/td><\/tr><\/tbody><\/table>/);
 assert.match(out,/<pre><code class="language-js">const x = 1 &lt; 2;\n<\/code><\/pre><\/div><\/div>$/);
 assert.match(out,/<div class="copy-box"><button [^>]*data-copy-box[^>]*aria-label="Copy this text"[^>]*><svg[\s\S]*?<\/svg><\/button><pre>/,'each box has a copy button without words of its own');
 assert.doesNotMatch(out.replace(/<pre>[\s\S]*<\/pre>/,''),/\n/,'no line break between tags: the message text keeps its own, and would show it as a blank line');
});

test('raw HTML is never passed through, in any block',()=>{
 for(const text of ['# <img src=x onerror=alert(1)>','- <script>alert(1)</script>\n- two','<div onclick="x()">hi</div>\n\n# Title','| <b>a</b> |\n|---|\n| <i onmouseover=x>1</i> |','```html\n<script>alert(1)</script>\n```\n\n- x']){
  const out=html(text);
  assert.doesNotMatch(out,/<(script|img|div onclick|b>|i )/,text);assert.match(out,/message-blocks|&lt;/,text);
 }
});

test('links and task titles work inside blocks as they do in plain text',()=>{
 const tasks=[{id:'abcd1234-aaaa',title:'Choose layout'}];
 const out=html('## Next\n\n- see #t/abcd1234 and [site](https://example.invalid/x)\n- [bad](javascript:alert(1))',tasks);
 assert.match(out,/<li>see <a href="#t\/abcd1234">Choose layout<\/a> and <a href="https:\/\/example.invalid\/x" target="_blank" rel="noopener noreferrer" title="https:\/\/example.invalid\/x" data-host="example.invalid">site<\/a><\/li>/);
 assert.doesNotMatch(out,/href="javascript/);
});

test('a message with no block is drawn exactly as before, and the inline renderer itself is unchanged',()=>{
 for(const text of ['plain **bold** and `code`','two\n\nparagraphs','    ## four spaces','    indented','---','[ref]: https://example.invalid','Title\n====='])
  assert.equal(html(text),nativeInlineHtml(text,'w'),JSON.stringify(text));
 assert.equal(nativeInlineHtml('# Plan','w'),'# Plan','nativeInlineHtml stays inline-only, as the native app’s text rules are');
});

test('while a search marks words the message is drawn inline, so the marks keep their offsets',()=>{
 const text='# Plan needle\n\n- needle',found=occurrenceMatches([{kind:'message',id:'m',text}],'needle');
 const out=messageBodyHtml(text,'w',found,found[0],[]);
 assert.equal(out,nativeInlineHtml(text,'w',found,found[0]));assert.equal((out.match(/<mark /g)||[]).length,2);
});

test('a soft line break inside a paragraph or a list item survives, and nested lists render',()=>{
 const out=html('# T\n\nline one\nline two\n\n- a\n  - nested\n- b');
 assert.match(out,/<p>line one\nline two<\/p>/);assert.match(out,/<ul><li>a<ul><li>nested<\/li><\/ul><\/li><li>b<\/li><\/ul>/);
});
test('a table, and lines that keep their shape, stand in a frame that moves sideways; one line and prose wrap as they did',()=>{
 const html=t=>messageBodyHtml(t,'w');
 const table=html('| A | B |\n|---|---|\n| 1 | '+'word '.repeat(12)+'|');assert.match(table,/<div class="wide"><div class="wide-frame"><table>/);assert.match(table,/data-wide-open[^>]* hidden>/);assert.match(table,/<td data-cell="long">/);
 assert.match(html('```\na\n  b\n```'),/<div class="copy-box wide">.*<pre class="wide-frame">/s);
 for(const t of ['```\nnpm ci\n```','```\n'+'word '.repeat(60)+'\nb\n```'])assert.doesNotMatch(html(t),/wide/);
});
