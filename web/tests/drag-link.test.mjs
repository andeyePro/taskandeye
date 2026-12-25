import {test} from 'node:test';import assert from 'node:assert/strict';
import {dragLinkText,linkInsertion} from '../.test-output/drag-link.mjs';
import {nativeInlineHtml} from '../.test-output/native-inline.mjs';
globalThis.location={origin:'https://example.invalid',pathname:'/app/'};
const url='https://example.invalid/app/#t/buy-roses-1a2b3c4d',tasks=[{id:'1a2b3c4d-0000-4000-8000-000000000000',title:'Buy <roses>'}];
test('a link dropped between words gets a space on each side, and none beside whitespace',()=>{
  assert.equal(linkInsertion('abcdef',3,url),` ${url} `);
  assert.equal(linkInsertion('abc def',4,url),`${url} `);
  assert.equal(linkInsertion('abc def',3,url),` ${url}`);
  assert.equal(linkInsertion('abc\ndef',4,url),`${url} `);
  assert.equal(linkInsertion('',0,url),`${url} `);
  assert.equal(linkInsertion('abc',3,url),` ${url} `);
});
test('what is typed in the message box or notes turns into the task title as a link',()=>{
  const text='See'+linkInsertion('See',3,url)+'now';
  assert.equal(nativeInlineHtml(text,'w',[],null,tasks),'See <a href="#t/buy-roses-1a2b3c4d">Buy &lt;roses&gt;</a> now');
});
test('the text another app receives is a Markdown link whose label cannot break out',()=>{
  assert.equal(dragLinkText('Buy roses',url),`[Buy roses](${url})`);
  assert.equal(dragLinkText('a [b] \\ c',url),`[a \\[b\\] \\\\ c](${url})`);
  assert.equal(dragLinkText('',url),`[Untitled task](${url})`);
});
