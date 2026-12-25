import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{nativeInlineHtml,nativeInlineRuns}from'../.test-output/native-inline.mjs';import{taskLink}from'../.test-output/navigation.mjs';
const fixture=JSON.parse(await readFile(new URL('./fixtures/native-inline-foundation.json',import.meta.url),'utf8'));
test('inline rendering agrees with actual Mac Foundation text, styles and links on all synthetic reference cases',()=>{assert.equal(fixture.provenance.options,'inlineOnlyPreservingWhitespace');assert.equal(fixture.cases.length,55);for(const c of fixture.cases)assert.deepEqual(nativeInlineRuns(c.source),c.runs,c.source);});
test('browser output preserves label text and escapes literal HTML without fetching images or activating script URLs',()=>{const html=nativeInlineHtml('**Bold** _em_ `code` ~strike~ <img src=x onerror=alert(1)> ![image alt](https://example.invalid/pixel) [Unsafe](javascript:alert(1))','invented-workspace');assert.match(html,/<strong>Bold<\/strong>/);assert.match(html,/<em>em<\/em>/);assert.match(html,/<code>code<\/code>/);assert.match(html,/<s>strike<\/s>/);assert.match(html,/&lt;img/);assert.match(html,/image alt/);assert.match(html,/Unsafe/);assert.doesNotMatch(html,/<img|javascript:|onerror="|<script/);});
test('explicit safe links open without opener/referrer and native canonical task/message links stay inside the workspace',()=>{const node='11111111-1111-4111-8111-111111111111',message='33333333-3333-4333-8333-333333333333',workspace='invented-workspace';assert.equal(nativeInlineHtml('[Native](taskandeye://node/'+node+'/message/'+message+')',workspace),'<a href="'+taskLink(workspace,node,message)+'">Native</a>');assert.match(nativeInlineHtml('[Web](https://example.invalid/a?q=1&b=2)',workspace),/href="https:\/\/example.invalid\/a\?q=1&amp;b=2" target="_blank" rel="noopener noreferrer"/);assert.equal(nativeInlineHtml('[Changed](taskandeye://node/'+node+'?x=1)',workspace),'Changed');assert.equal(nativeInlineHtml('[Encoded](taskandeye://node/%31'+node.slice(1)+')',workspace),'Encoded');assert.equal(nativeInlineHtml('[Private](https://invented:password@example.invalid)',workspace),'Private');});
test('reference syntax and block markers remain literal while inline spans preserve original whitespace and Unicode',()=>{const text='  ## Header\n- List\n\tTabbed  \n\nUnicode e\u0301 👩🏽‍💻 日本語';assert.equal(nativeInlineRuns(text).map(r=>r.text).join(''),text);assert.equal(nativeInlineHtml('line\\\n  next','w'),'line\n  next');assert.equal(nativeInlineHtml('[**bold**](https://example.invalid)','w'),'<a href="https://example.invalid" target="_blank" rel="noopener noreferrer" title="https://example.invalid" data-host="example.invalid">bold</a>');});

test('the distributed browser bundle contains complete upstream notices for its bundled dependencies',async()=>{const bundle=await readFile(new URL('../dist/app.js',import.meta.url),'utf8');for(const[name,file]of[['markdown-it','LICENSE'],['entities','LICENSE'],['linkify-it','LICENSE'],['mdurl','LICENSE'],['punycode.js','LICENSE-MIT.txt'],['uc.micro','LICENSE.txt'],['@noble/hashes','LICENSE']]){const license=(await readFile(new URL('../node_modules/'+name+'/'+file,import.meta.url),'utf8')).trim();assert.ok(bundle.includes(license),name+' complete license notice');}});

test('empty destination labels flatten inner styling and closed/escaped code delimiters follow the actual native reference',()=>{assert.deepEqual(nativeInlineRuns('[**bold**]()'),[{text:'bold',intent:0,link:null}]);assert.equal(nativeInlineHtml('[**bold**]()','w'),'bold');assert.deepEqual(nativeInlineRuns('An `unfinished code and **strong**`'),[{text:'An ',intent:0,link:null},{text:'unfinished code and **strong**',intent:4,link:null}]);});

test('rendered search spans style/link runs and only bolds an unambiguous source occurrence',async()=>{
 const {occurrenceMatches}=await import('../.test-output/search-occurrences.mjs');
 const source='crossrun cross**run** cross[run](https://example.invalid)';
 const matches=occurrenceMatches([{kind:'message',id:'m',text:source}],'crossrun');
 const html=nativeInlineHtml(source,'w',matches,matches[0]);
 assert.equal((html.match(/data-rendered-match=/g)||[]).length,5);
 assert.equal((html.match(/aria-current=/g)||[]).length,0,'three visible matches but only one source match');
 assert.match(html,/<strong>run<\/strong>/);assert.match(html,/<a href="https:\/\/example.invalid"/);
 const plain='needle **needle**';const both=occurrenceMatches([{kind:'message',id:'m',text:plain}],'needle');
 const selected=nativeInlineHtml(plain,'w',both,both[1]);
 assert.match(selected,/<mark data-rendered-match="1" aria-current="true"><b><strong>needle<\/strong><\/b><\/mark>/);
 assert.doesNotMatch(nativeInlineHtml(plain,'w'),/<mark/);
});
test('rendered search uses canonical and casefold matching without exposing hidden destinations or unsafe HTML',async()=>{
 const {occurrenceMatches}=await import('../.test-output/search-occurrences.mjs');
 for(const [source,query,expected]of [['Straße STRASSE','strasse',['Straße','STRASSE']],['café cafe\u0301','CAFÉ',['café','cafe\u0301']]]){
  const matches=occurrenceMatches([{kind:'message',id:'m',text:source}],query),html=nativeInlineHtml(source,'w',matches,matches[1]);
  for(const text of expected)assert.ok(html.includes(text));assert.equal((html.match(/<mark /g)||[]).length,2);assert.equal((html.match(/aria-current=/g)||[]).length,1);
 }
 const source='needle [needle](https://example.invalid/needle) <script>needle</script> [needle](javascript:needle)';
 const matches=occurrenceMatches([{kind:'message',id:'m',text:source}],'needle');
 const html=nativeInlineHtml(source,'w',matches,matches[0]);
 assert.equal((html.match(/<mark /g)||[]).length,4);assert.doesNotMatch(html,/aria-current|<script|href="javascript:/);assert.match(html,/&lt;script&gt;/);
 const segmenter=Intl.Segmenter;
 try{Intl.Segmenter=undefined;const fallback=occurrenceMatches([{kind:'message',id:'m',text:source}],'needle');assert.doesNotMatch(nativeInlineHtml(source,'w',fallback,fallback[0]),/<mark/);}finally{Intl.Segmenter=segmenter;}
});

test('a task link in a message, bare or as a URL, shows the task’s current title; a Markdown label stays; unknown or ambiguous heads and code stay as written',()=>{
 const tasks=[{id:'1a2b3c4d-0000-4000-8000-000000000001',title:'Buy <roses>'},{id:'5e6f7a8b-0000-4000-8000-000000000002',title:'Pack'},{id:'5e6f7a8b-1111-4000-8000-000000000003',title:'Pack again'}];
 const here=globalThis.location;globalThis.location={origin:'https://task-beta.andeye.com',pathname:'/'};
 try{
  assert.equal(nativeInlineHtml('See #t/1a2b3c4d now',"w",[],null,tasks),'See <a href="#t/1a2b3c4d">Buy &lt;roses&gt;</a> now');
  assert.equal(nativeInlineHtml('See #t/old-title-1a2b3c4d/0badcafe.',"w",[],null,tasks),'See <a href="#t/old-title-1a2b3c4d/0badcafe">Buy &lt;roses&gt;</a>.');
  assert.equal(nativeInlineHtml('https://task-beta.andeye.com/#t/1a2b3c4d',"w",[],null,tasks),'<a href="#t/1a2b3c4d">Buy &lt;roses&gt;</a>');
  assert.equal(nativeInlineHtml('[Roses, please](https://task-beta.andeye.com/#t/1a2b3c4d)',"w",[],null,tasks),'<a href="#t/1a2b3c4d">Roses, please</a>');
  assert.equal(nativeInlineHtml('[Roses](#t/1a2b3c4d)',"w",[],null,tasks),'<a href="#t/1a2b3c4d">Roses</a>');
  assert.equal(nativeInlineHtml('#t/5e6f7a8b and #t/99999999 and `#t/1a2b3c4d`',"w",[],null,tasks),'<a href="#t/5e6f7a8b">#t/5e6f7a8b</a> and <a href="#t/99999999">#t/99999999</a> and <code>#t/1a2b3c4d</code>');
  assert.equal(nativeInlineHtml('x#t/1a2b3c4d',"w",[],null,tasks),'x#t/1a2b3c4d');
  assert.equal(nativeInlineHtml('See #t/1a2b3c4d',"w"),'See #t/1a2b3c4d','without the workspace’s tasks it is plain text, as before');
 }finally{globalThis.location=here;}
});
