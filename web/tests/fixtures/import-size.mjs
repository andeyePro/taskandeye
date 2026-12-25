import {Readable} from 'node:stream';
import {createGzip} from 'node:zlib';
// Valid JSON expanding to 64 MiB + 1 bytes (or `length`); input is generated in 1 MiB
// chunks so the fixture never allocates the entire expanded payload itself.
export async function oversizedGzip(length=64*1024*1024+1){
 const prefix=Buffer.from('{"padding":"'),suffix=Buffer.from('"}'),chunk=Buffer.alloc(1024*1024,120);
 async function* input(){yield prefix;let remaining=length-prefix.length-suffix.length;while(remaining){const n=Math.min(remaining,chunk.length);yield chunk.subarray(0,n);remaining-=n}yield suffix}
 const parts=[];for await(const part of Readable.from(input()).pipe(createGzip({level:9})))parts.push(part);return Buffer.concat(parts);
}
