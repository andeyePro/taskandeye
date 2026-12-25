import {test} from 'node:test';import assert from 'node:assert/strict';import {plainLinks,escapeHtml} from '../.test-output/plain-links.mjs';
const credentialFixture=new URL('https://example.invalid');credentialFixture.username='fixture-user';
const anchor=u=>`<a href="${escapeHtml(u)}" target="_blank" rel="noopener noreferrer">${escapeHtml(u)}</a>`;
test('literal HTTP(S) links preserve escaped text, Unicode, query strings and newlines',()=>{const u='https://example.invalid/🙂?a=1&b=2';assert.equal(plainLinks(`Notes <b>\n${u}\nHTTP://example.invalid/x`),`Notes &lt;b&gt;\n${anchor(u)}\n${anchor('HTTP://example.invalid/x')}`)});
test('sentence punctuation remains outside links, balanced path parentheses stay inside',()=>{for(const [raw,url]of[['(https://example.invalid/a_(b)).','https://example.invalid/a_(b)'],['[https://example.invalid/x],','https://example.invalid/x'],['https://example.invalid/x?!','https://example.invalid/x?']]){const start=raw.indexOf(url);assert.equal(plainLinks(raw),escapeHtml(raw.slice(0,start))+anchor(url)+escapeHtml(raw.slice(start+url.length)))}});
test('markup, non-HTTP schemes, embedded schemes, credentials and invalid URLs stay inert',()=>{for(const raw of['<img src=x onerror="alert(1)">','javascript:alert(1)','data:text/html,<svg/onload=alert(1)>','javascript:https://example.invalid','xhttps://example.invalid',credentialFixture.href,'https://','https://example.invalid:bad/x'])assert.equal(plainLinks(raw),escapeHtml(raw))});
test('quotes cannot escape attributes or inject markup and multiple links are independent',()=>{assert.equal(plainLinks('https://example.invalid/" onclick="oops'),anchor('https://example.invalid/')+'&quot; onclick=&quot;oops');const u='https://example.invalid/x';assert.equal(plainLinks(`${u}; ${u}`),`${anchor(u)}; ${anchor(u)}`)});

test('lone query delimiter and trailing colon remain part of valid literal URLs',()=>{for(const u of ['https://example.invalid/?','https://example.invalid:','https://example.invalid/x?q=a:b?'])assert.equal(plainLinks(u),anchor(u))});
test('a place in Task&I, bare or whole, opens in the same tab, as does its guide; another site in a new one',()=>{
 for(const [text,href]of [['#t/buy-roses-11111111','#t/buy-roses-11111111'],['/#t/11111111','#t/11111111'],['/app#t/11111111/22222222','#t/11111111/22222222'],['#settings','#settings'],['#time','#time']])assert.equal(plainLinks(`See ${text}.`),`See <a href="${href}">${text}</a>.`);
 globalThis.location=new URL('https://task-beta.andeye.com/');
 try{for(const url of ['https://task.andeye.com/docs/plus/','https://task-beta.andeye.com/#t/11111111','https://task.andeye.com/app#t/11111111'])assert.equal(plainLinks(url),`<a href="${url}">${url}</a>`);}finally{delete globalThis.location;}
 for(const text of ['issue#time','#timeless','#t/short','/evil#t/11111111','#pair=x'])assert.equal(plainLinks(text),text);
 assert.equal(plainLinks('https://task.andeye.com/pricing'),anchor('https://task.andeye.com/pricing'));
});
