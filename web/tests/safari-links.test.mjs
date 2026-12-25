// External links in a Home Screen app on iOS 17 or later open in Safari (platform.ts safariAddress); everywhere else they stay as they are.
import{test}from'node:test';import assert from'node:assert/strict';
import{safariAddress}from'../.test-output/platform.mjs';
const origin='https://task.example',link='https://dash.example/a/b?c=1&d=2#e';
const iphone=v=>({userAgent:`Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148`,maxTouchPoints:5});
const ipadDesktop=(v,touch=5)=>({userAgent:`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${v} Safari/605.1.15`,maxTouchPoints:touch});
test('an iPhone or iPad Home Screen app on iOS 17 or later hands another site\'s https link to Safari',()=>{
  assert.equal(safariAddress(link,origin,true,iphone('17_0')),'x-safari-https://dash.example/a/b?c=1&d=2#e');
  assert.equal(safariAddress(link,origin,true,iphone('18_6')),'x-safari-'+link);
  assert.equal(safariAddress(link,origin,true,{userAgent:'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',maxTouchPoints:5}),'x-safari-'+link);
  assert.equal(safariAddress(link,origin,true,ipadDesktop('17.4')),'x-safari-'+link,'an iPad asking for the desktop page');
});
test('links stay as they are elsewhere',()=>{
  assert.equal(safariAddress(link,origin,false,iphone('18_6')),null,'a Safari tab');
  assert.equal(safariAddress(link,origin,true,iphone('16_7')),null,'iOS 16 has no x-safari-https');
  assert.equal(safariAddress(link,origin,true,ipadDesktop('16.6')),null);
  assert.equal(safariAddress(link,origin,true,{userAgent:ipadDesktop('17.4').userAgent.replace(/ Version\S+ Safari\S+/,''),maxTouchPoints:5}),null,'version not told');
  assert.equal(safariAddress(link,origin,true,ipadDesktop('17.4',0)),null,'a Mac');
  assert.equal(safariAddress(link,origin,true,{userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',maxTouchPoints:5}),null,'Android');
  assert.equal(safariAddress(link,origin,true,{}),null);
});
test('only https links to another site',()=>{
  const ua=iphone('18_6');
  for(const href of[origin+'/#t/x-0123abcd',origin+'/account','http://dash.example/','mailto:','https://user:pw\u0040dash.example/','javascript:alert(1)','not a url'])assert.equal(safariAddress(href,origin,true,ua),null,href);
});
