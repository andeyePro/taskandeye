import test from'node:test';import assert from'node:assert/strict';import{editTextareaSource,textareaOffset,textareaRawOffset,textareaText}from'../.test-output/textarea-source.mjs';
test('viewing and selecting source CRLF, CR, NFD and emoji cannot rewrite the logical draft',()=>{
 const raw='cafe\u0301\r\n👩‍👩‍👧‍👦\rnext\nend',visible=textareaText(raw);assert.equal(visible,'cafe\u0301\n👩‍👩‍👧‍👦\nnext\nend');assert.equal(editTextareaSource(raw,visible),raw);for(let i=0;i<=visible.length;i++)assert.equal(textareaOffset(raw,textareaRawOffset(raw,i)),i);
});
test('typing and replacement change only their selected logical span, preserving untouched line endings and scalars',()=>{
 const raw='first\r\ncafe\u0301\rmiddle\nlast';assert.equal(editTextareaSource(raw,textareaText(raw).replace('middle','edited')),'first\r\ncafe\u0301\redited\nlast');assert.equal(editTextareaSource(raw,textareaText(raw).normalize('NFC')),'first\r\ncafé\rmiddle\nlast');assert.equal(editTextareaSource(raw,'added\n'+textareaText(raw)),'added\n'+raw);assert.equal(editTextareaSource(raw,textareaText(raw)+'\nadded'),raw+'\nadded');assert.equal(editTextareaSource(raw,''),'');
});
test('separated canonicalization and autocorrection retain the untouched line endings between changed spans',()=>{
 const raw='cafe\u0301\r\nKEEP\r\ncafe\u0301';assert.equal(editTextareaSource(raw,'café\nKEEP\ncafé'),'café\r\nKEEP\r\ncafé');
 const mixed='first\r\nKEEP\rsecond\nKEEP\r\nlast';assert.equal(editTextareaSource(mixed,'FIRST\nKEEP\nSECOND\nKEEP\nLAST'),'FIRST\r\nKEEP\rSECOND\nKEEP\r\nLAST');
});
test('large replacements keep logical input and available source line-ending forms without quadratic work',()=>{
 const raw=('old words\r\n').repeat(600),value=('completely new words\n').repeat(600);const result=editTextareaSource(raw,value);assert.equal(textareaText(result),value);assert.equal((result.match(/\r\n/g)??[]).length,600);
});

test('large separated changes and inserted lines keep the unchanged middle and suffix line-ending anchors',()=>{
 const old='a'.repeat(400)+'\r\nKEEP\r'+'b'.repeat(400)+'\r\nTAIL',value='c'.repeat(400)+'\nNEW\nKEEP\n'+'d'.repeat(400)+'\nTAIL';assert.equal(editTextareaSource(old,value),'c'.repeat(400)+'\nNEW\r\nKEEP\r'+'d'.repeat(400)+'\r\nTAIL');
});

test('deleting text between a lone CR and LF preserves two logical line breaks',()=>{
 const value=editTextareaSource('a\rb\nc','a\n\nc');assert.equal(value,'a\r\n\nc');assert.equal(textareaText(value),'a\n\nc');for(let i=0;i<=4;i++)assert.equal(textareaOffset(value,textareaRawOffset(value,i)),i);
});
test('all short combinations of CR, LF, inserted text and deleted text keep logical value and selection roundtrips',()=>{
 const words=(alphabet,length)=>{let level=[''],all=[''];for(let i=0;i<length;i++){level=level.flatMap(prefix=>alphabet.map(c=>prefix+c));all.push(...level);}return all;};
 for(const raw of words(['a','b','\r','\n'],4))for(const visible of words(['a','b','\n'],3)){const value=editTextareaSource(raw,visible);assert.equal(textareaText(value),visible,JSON.stringify({raw,visible,value}));for(let i=0;i<=visible.length;i++)assert.equal(textareaOffset(value,textareaRawOffset(value,i)),i);}
});

test('new literal CRLF and CR input survives exact recovery even when the previous draft used LF',()=>{
 for(const raw of ['Original pending edit','first\nlast','first\r\nlast'])for(const value of ['Old view edit with\r\nexact text','first\rnew\nlast'])assert.equal(editTextareaSource(raw,value),value);
});
