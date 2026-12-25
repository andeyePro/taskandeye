import{test}from'node:test';import assert from'node:assert/strict';import{build}from'esbuild';import{option,iso,jsonHtml,localTime}from'../.test-output/ui.mjs';
test('option escapes value and label and marks only the chosen entry selected',()=>{
 assert.equal(option('a"b','<Tom & Jerry\'s>',true),'<option value="a&quot;b" selected>&lt;Tom &amp; Jerry&#39;s&gt;</option>');
 assert.equal(option(15,'15 min',false),'<option value="15" >15 min</option>');
});
test('jsonHtml pretty-prints with two-space indent and escapes markup',()=>{
 assert.equal(jsonHtml({a:'<b>&'}),'{\n  &quot;a&quot;: &quot;&lt;b&gt;&amp;&quot;\n}');
});
test('iso renders a millisecond instant as UTC ISO 8601 and rejects an invalid one',()=>{
 assert.equal(iso(0),'1970-01-01T00:00:00.000Z');assert.throws(()=>iso(NaN),RangeError);
});

test('localTime marks each London fall-back endpoint and retains subsecond UTC instants',()=>{
 const before=process.env.TZ;process.env.TZ='Europe/London';
 try{
  const a=Date.parse('2026-10-25T00:30:00.123Z'),b=a+3600000;
  for(const [at,zone]of [[a,/(?:BST|GMT\+1)/],[b,/(?:GMT|UTC)/]]){
   const html=localTime(at);assert.ok(html.includes(`datetime="${iso(at)}" title="${iso(at)}"`));
   assert.match(html,zone);assert.match(html,/01:30:00/);
  }
  assert.equal(b-a,3600000);
 }finally{if(before===undefined)delete process.env.TZ;else process.env.TZ=before;}
});
test('localTime uses the spring-forward endpoint zones and a zone without DST',()=>{
 const before=process.env.TZ;
 try{
  process.env.TZ='Europe/London';
  assert.match(localTime(Date.parse('2026-03-29T00:30Z')),/(?:00|12):30:00.*(?:GMT|UTC)/);
  assert.match(localTime(Date.parse('2026-03-29T01:30Z')),/02:30:00.*(?:BST|GMT\+1)/);
  process.env.TZ='Asia/Kolkata';
  for(const at of ['2026-03-29T00:30Z','2026-10-25T00:30Z'])assert.match(localTime(Date.parse(at)),/06:00:00.*(?:IST|GMT\+5:30)/);
 }finally{if(before===undefined)delete process.env.TZ;else process.env.TZ=before;}
});
// An en-US browser writes "GMT+1" for BST and Safari "GMT+0" for GMT; the zone's name reads as people say it.
test('localDisplay names the zone, not its offset, in summer and winter',async()=>{
 const bundle=await build({entryPoints:[new URL('../src/app/local-date-input.ts',import.meta.url).pathname],bundle:true,write:false,format:'esm',platform:'neutral',define:{TASKANDEYE_LINK_KERNEL_BASE64:'""'}});
 const {localDisplay}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64')),before=process.env.TZ,Native=Intl.DateTimeFormat;
 try{
  process.env.TZ='Europe/London';assert.match(localDisplay(Date.parse('2026-07-06T12:00Z')),/\bBST$/);assert.match(localDisplay(Date.parse('2026-11-06T12:00Z')),/\bGMT$/);
  process.env.TZ='Europe/Berlin';assert.match(localDisplay(Date.parse('2026-11-06T12:00Z')),/\bCET$/);
  // Safari writes GMT as "GMT+0", in en-US as in en-GB.
  Intl.DateTimeFormat=class extends Native{formatToParts(ms){return super.formatToParts(ms).map(p=>p.type==='timeZoneName'&&p.value==='GMT'?{...p,value:'GMT+0'}:p);}};
  process.env.TZ='Europe/London';assert.match(localDisplay(Date.parse('2026-11-06T12:00Z')),/\bGMT$/);
 }finally{Intl.DateTimeFormat=Native;if(before===undefined)delete process.env.TZ;else process.env.TZ=before;}
});
test('08:00 +01 to 09:00 +00 is two hours independently of any device zone',()=>{
 assert.equal(Date.parse('2026-10-25T09:00:00+00:00')-Date.parse('2026-10-25T08:00:00+01:00'),7200000);
});
