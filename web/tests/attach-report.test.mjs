import{test}from'node:test';import assert from'node:assert/strict';
import{AttachError,attachSummary,decodeOptions,needsReencode,reasonOf,reasons,saveReasonOf,unreadableReason,within}from'../.test-output/attach-report.mjs';
import{imageSize}from'../.test-output/message-images.mjs';
// Headers only, as a camera or an encoder writes them.
const png=(w,h)=>{const b=new Uint8Array(24);b.set([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);new DataView(b.buffer).setUint32(16,w);new DataView(b.buffer).setUint32(20,h);return b;};
test('image size is read from the header of each supported type',()=>{
 assert.deepEqual(imageSize(png(4032,3024)),{width:4032,height:3024});
 assert.deepEqual(imageSize(Uint8Array.from([0x47,0x49,0x46,0x38,0x39,0x61,0x2c,0x01,0x90,0x01])),{width:300,height:400});
 // An EXIF block before the frame header is skipped by its length.
 const jpeg=Uint8Array.from([0xff,0xd8,0xff,0xe1,0,6,1,2,3,4,0xff,0xc0,0,17,8,0x0b,0xb8,0x0f,0xc0,3,1,0x22,0,2,0x11,1,3,0x11,1]);
 assert.deepEqual(imageSize(jpeg),{width:4032,height:3000});
 const webp=(kind,bytes)=>{const b=new Uint8Array(40);b.set([0x52,0x49,0x46,0x46,0,0,0,0,0x57,0x45,0x42,0x50]);b.set([...kind].map(c=>c.charCodeAt(0)),12);b.set(bytes,kind==='VP8X'?24:kind==='VP8L'?21:26);return b;};
 assert.deepEqual(imageSize(webp('VP8X',[0xff,0x0f,0,0xff,0x07,0])),{width:4096,height:2048});
 assert.deepEqual(imageSize(webp('VP8 ',[0x00,0x04,0x00,0x03])),{width:1024,height:768});
 assert.deepEqual(imageSize(webp('VP8L',[0xff,0xc3,0x0f,0x00])),{width:1024,height:64});
});
test('a header that is cut short or empty has no size',()=>{
 assert.equal(imageSize(png(1,1).subarray(0,20)),null);
 assert.equal(imageSize(png(0,5)),null);
 assert.equal(imageSize(Uint8Array.from([0xff,0xd8,0xff,0xe1,0,4,0,0])),null);
 assert.equal(imageSize(new Uint8Array(0)),null);
});
test('only a photo over 2000 px is shrunk while it is decoded, along its longer side',()=>{
 assert.equal(decodeOptions(null),undefined);
 assert.equal(decodeOptions({width:2000,height:1500}),undefined);
 assert.deepEqual(decodeOptions({width:8000,height:6000}),{resizeWidth:2000,resizeQuality:'high'});
 assert.deepEqual(decodeOptions({width:3000,height:9000}),{resizeHeight:2000,resizeQuality:'high'});
});
test('an unreadable photo over the canvas limit is called too large',()=>{
 assert.equal(unreadableReason({width:8000,height:6000}),reasons.large);
 assert.equal(unreadableReason({width:4000,height:4000}),reasons.read);
 assert.equal(unreadableReason(null),reasons.read);
});
test('the summary names each photo and says how many were added, and is silent when all were',()=>{
 assert.equal(attachSummary(3,[]),null);
 assert.deepEqual(attachSummary(3,[{name:'IMG_1234.HEIC',reason:reasons.read}]),{head:'1 photo not added',rest:': IMG_1234.HEIC could not be read. 3 added.'});
 assert.deepEqual(attachSummary(0,[{name:'a.png',reason:reasons.same},{name:'b.png',reason:reasons.type}]),{head:'2 photos not added',rest:': a.png is already attached; b.png is not a supported type.'});
 assert.match(attachSummary(0,[{name:'x'.repeat(80)+'.png',reason:reasons.read}]).rest,/^: x{37}… /);
});
test('a photo is never blamed with a generic message',()=>{
 assert.equal(reasonOf(new TypeError('boom')),reasons.read);
 assert.equal(reasonOf(new AttachError(reasons.slow)),reasons.slow);
 assert.equal(saveReasonOf(Object.assign(new Error('x'),{name:'QuotaExceededError'})).message,reasons.full);
 assert.equal(saveReasonOf(new Error('x')).message,reasons.save);
});
test('work that never finishes fails as too slow; a value that arrives late is released',async()=>{
 await assert.rejects(within(new Promise(()=>{}),10),e=>e instanceof AttachError&&/iCloud/.test(e.message));
 assert.equal(await within(Promise.resolve(7),50),7);
 await assert.rejects(within(Promise.reject(new Error('own')),50),/own/);
 let late;const slow=new Promise(r=>setTimeout(()=>r('v'),30));
 await assert.rejects(within(slow,5,v=>{late=v;}));await slow;await new Promise(r=>setTimeout(r));assert.equal(late,'v');
});
test('a picture is kept as it is only when its bytes, its header and its decoded size are all within the caps',()=>{
 const flat={width:2880,height:1800},big={width:3000,height:2000};
 assert.equal(needsReencode(500_000,{width:1440,height:900},false,{width:1440,height:900}),false);
 assert.equal(needsReencode(500_000,flat,false,{width:2000,height:1250}),true,'a wide flat picture is not kept as it is');
 assert.equal(needsReencode(500_000,big,false,{width:2000,height:1333}),true,'the header says over 2000 px');
 assert.equal(needsReencode(500_000,null,true,{width:2000,height:1333}),true,'it was shrunk while decoding');
 assert.equal(needsReencode(500_000,null,false,{width:2100,height:100}),true);
 assert.equal(needsReencode(2*1024*1024,{width:100,height:100},false,{width:100,height:100}),true);
 assert.equal(needsReencode(500_000,{width:1999,height:2000},false,{width:1999,height:2000}),false);
});
test('a cut-short lossless WebP header has no size, and a stalled step names its own reason',async()=>{
 const b=new Uint8Array(23);b.set([0x52,0x49,0x46,0x46,0,0,0,0,0x57,0x45,0x42,0x50,0x56,0x50,0x38,0x4c]);
 assert.equal(imageSize(b),null);
 await assert.rejects(within(new Promise(()=>{}),5,undefined,reasons.saveSlow),e=>e.message===reasons.saveSlow);
 assert.match(reasons.cap,/up to 10 images/);
});
