// The order of the style files is src/styles.ts's alone: one imported anywhere else and not named there would come in where that module does.
import {test} from 'node:test';import assert from 'node:assert/strict';import {glob,readFile} from 'node:fs/promises';
test('every style file a module imports is named in styles.ts, once, and app.ts takes that first',async()=>{
 const web=new URL('../',import.meta.url),read=p=>readFile(new URL(p,web),'utf8'),named=[...(await read('src/styles.ts')).matchAll(/^import'\.\/(.+\.css)';$/gm)].map(m=>m[1]),used=new Set();
 for await(const file of glob('src/**/*.ts',{cwd:web.pathname}))if(file!=='src/styles.ts')for(const m of (await read(file)).matchAll(/^import\s*'(\..+\.css)';/gm))used.add(new URL(m[1],new URL(file,web)).pathname.slice(new URL('src/',web).pathname.length));
 assert.deepEqual([...used].filter(f=>!named.includes(f)),[]);assert.equal(new Set(named).size,named.length);
 assert.match(await read('src/app.ts'),/^import'\.\/styles';/);
});
