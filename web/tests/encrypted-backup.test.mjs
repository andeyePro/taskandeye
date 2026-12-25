// The password question an encrypted backup asks (src/app/encrypted-backup.ts). Enter in a field presses the form's first
// submit button, which must open the backup and not cancel the restore.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('Enter after the password opens the backup: Cancel is no submit button',async()=>{
 const form=/<form method="dialog">.*?<\/form>/s.exec(await readFile(new URL('../src/app/encrypted-backup.ts',import.meta.url),'utf8'))[0];
 const buttons=[...form.matchAll(/<button([^>]*)>([^<]*)</g)].map(([,attributes,name])=>({name,submits:!/type="button"/.test(attributes)}));
 assert.deepEqual(buttons,[{name:'Cancel',submits:false},{name:'Open',submits:true}]);
});
