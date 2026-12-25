import test from 'node:test';
import assert from 'node:assert/strict';
import {parseOpml,importOpml,OPML_MAX_ROWS,OPML_MAX_DEPTH} from '../.test-output/opml.mjs';
import {workspace,validate} from '../.test-output/model.mjs';
import {activateDependencies} from '../.test-output/dependency-policy.mjs';

const outline=(body,title='Invented trip list')=>`<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head><!-- <editor> <sidebar visible="yes"/> </editor> -->\n    <title>${title}</title>\n  </head>\n  <body>\n${body}\n  </body>\n</opml>\n`;
const invented=outline(`    <outline text="Preparation" _status="indeterminate">
      <outline text="Charge phone" _status="checked"/>
      <outline text="Pack &amp; check &quot;tickets&quot;" _note="Print both &#10;and save a copy"/>
    </outline>
    <outline text="Rucksack">
      <outline text="Front pocket">
        <outline text="Pen"/>
        <outline text=""/>
        <outline text="">
          <outline text="Spare &#x2018;key&#x2019;"/>
        </outline>
      </outline>
      <outline text="Socks
        x 3"/>
    </outline>`);

test('the reader keeps the title, nesting, checked rows and notes, as plain text',()=>{
 const o=parseOpml(invented);
 assert.equal(o.title,'Invented trip list');
 assert.equal(o.count,9,'the count is the rows an import adds: not the empty row with no children');
 assert.deepEqual(o.rows.map(r=>r.text),['Preparation','Rucksack']);
 const [prep,bag]=o.rows;
 assert.equal(prep.checked,false,'part-checked is a parent state, not done');
 assert.deepEqual(prep.children.map(r=>[r.text,r.checked]),[['Charge phone',true],['Pack & check "tickets"',false]]);
 assert.equal(prep.children[1].note,'Print both \nand save a copy','a written line break stays in a note');
 assert.equal(bag.children[1].text,'Socks         x 3','a raw line break in an attribute is a space, as XML reads it');
 assert.equal(bag.children[0].children[2].children[0].text,'Spare ‘key’');
});

test('an import adds one task per kept row under a new top-level task named after the outline',()=>{
 const w=workspace('empty'),at=Date.parse('2031-03-04T15:00:00Z');
 const {workspace:next,added,top}=importOpml(w,parseOpml(invented),null,'trip.opml',at);
 validate(next);
 const byId=new Map(next.tasks.map(t=>[t.id,t])),root=byId.get(top);
 assert.equal(root.title,'Invented trip list');assert.equal(root.parent,null);
 assert.equal(added.length,10,'the empty row with no children is dropped; the one holding a row stays');
 const children=id=>next.tasks.filter(t=>t.parent===id);
 assert.deepEqual(children(top).map(t=>t.title),['Preparation','Rucksack'],'sibling order is kept');
 const [prep,bag]=children(top),pocket=children(bag.id)[0];
 assert.deepEqual(children(prep.id).map(t=>[t.title,t.state]),[['Charge phone','done'],['Pack & check "tickets"','open']]);
 assert.equal(children(prep.id)[1].context,'Print both \nand save a copy');
 assert.deepEqual(children(pocket.id).map(t=>t.title),['Pen','Untitled']);
 assert.equal(children(bag.id)[1].title,'Socks x 3','a title is one line');
 assert.equal(prep.state,'open');
 assert.equal(next.tasks.filter(t=>t.completedAt!==undefined).length,0,'no completion stamp without the typed dependency policy');
});

test('an import into a chosen task adds its rows there, and a done row is stamped under the typed dependency policy',()=>{
 const w=activateDependencies(workspace('demo')),parent=w.tasks.find(t=>t.parent===null);
 const at=Date.parse('2031-03-04T15:00:00Z'),{workspace:next,top}=importOpml(w,parseOpml(invented),parent.id,'trip.opml',at);
 assert.equal(top,parent.id);
 assert.equal(next.tasks.length,w.tasks.length+9);
 assert.deepEqual(next.tasks.filter(t=>t.parent===parent.id).slice(-2).map(t=>t.title),['Preparation','Rucksack']);
 assert.equal(next.tasks.find(t=>t.title==='Charge phone').completedAt,'2031-03-04T15:00:00.000Z');
});

test('a file without a title is named after the file',()=>{
 const {workspace:next,top}=importOpml(workspace('empty'),parseOpml(outline('<outline text="One"/>','')),null,'Weekend.opml');
 assert.equal(next.tasks.find(t=>t.id===top).title,'Weekend');
});

test('an outline the size of a long-kept list imports in one edit',()=>{
 const rows=Array.from({length:120},(_,i)=>`<outline text="Trip ${i}" _status="checked">${Array.from({length:29},(_,j)=>`<outline text="Item ${j}" _status="checked"/>`).join('')}</outline>`).join('\n');
 const o=parseOpml(outline(rows));
 assert.equal(o.count,3600);
 const {workspace:next,added}=importOpml(workspace('empty'),o,null,'big.opml');
 assert.equal(added.length,3601);assert.equal(next.tasks.length,3601);
});

const refused=(source,why)=>assert.throws(()=>parseOpml(source),e=>e.message.startsWith('This file can’t be imported:')&&e.message.includes(why)&&e.message.endsWith('Nothing has changed.'));
test('the reader refuses entity declarations, unknown entities and broken markup',()=>{
 refused(`<?xml version="1.0"?><!DOCTYPE opml [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]><opml><body><outline text="&b;"/></body></opml>`,'DOCTYPE');
 refused(`<!DOCTYPE opml SYSTEM "file:///etc/passwd"><opml><body/></opml>`,'DOCTYPE');
 refused(outline('<outline text="&nbsp;"/>'),'unknown entity');
 refused(outline('<outline text="fish & chips"/>'),'well-formed');
 refused(outline('<outline text="a"/><outline text=unquoted/>'),'well-formed');
 refused(outline('<outline text="a">'),'well-formed');
 refused('<opml><body><outline text="a">','not an OPML outline');
 refused('<html><body><p>hello</p></body></html>','not an OPML outline');
 refused('<opml><head><outline text="stray"/></head><body/></opml>','outside the body');
 refused(outline('<outline text="&#0;"/>'),'well-formed');
});

test('the reader refuses a file over its size, row and depth limits',()=>{
 refused(' '.repeat(10*1024*1024+1),'larger than 10 MB');
 refused(outline('<outline text="r"/>'.repeat(OPML_MAX_ROWS+1)),'rows');
 refused(outline('<outline text="d">'.repeat(OPML_MAX_DEPTH+1)+'</outline>'.repeat(OPML_MAX_DEPTH+1)),'nests deeper');
 assert.equal(parseOpml(outline('<outline text="d">'.repeat(OPML_MAX_DEPTH)+'</outline>'.repeat(OPML_MAX_DEPTH))).count,OPML_MAX_DEPTH);
});

test('a row or outline title longer than a task title can hold is refused before anything is added',()=>{
 const long='Invented long row '.repeat(30);
 refused(outline(`<outline text="${long}"/>`),'a row is longer than 500 characters');
 refused(outline('<outline text="Bag"/>',long),'its title is longer than 500 characters');
 const fits='x'.repeat(500),{workspace:w,added}=importOpml(workspace('empty'),parseOpml(outline(`<outline text="${fits}"/>`)),null,'fits.opml');
 assert.equal(w.tasks.find(t=>t.id===added[1]).title,fits);
});

test('a row with a note and no text is kept as Untitled with its note, and counted',()=>{
 const o=parseOpml(outline('<outline text="Invented bag"/><outline text="" _note="Invented reminder"/><outline text="" _note="  "/>'));
 assert.equal(o.count,2);
 const {workspace:next,added}=importOpml(workspace('empty'),o,null,'notes.opml');
 assert.deepEqual(added.slice(1).map(id=>next.tasks.find(t=>t.id===id)).map(t=>[t.title,t.context]),[['Invented bag',''],['Untitled','Invented reminder']]);
});

test('an outline with no rows is refused',()=>{
 assert.throws(()=>importOpml(workspace('empty'),parseOpml(outline('<outline text=""/>')),null,'empty.opml'),/it has no rows/);
});
