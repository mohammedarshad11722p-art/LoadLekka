import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { processNote, suggestions } from '../speech.js'

test('translation retry retains the Kannada transcript and skips completed recordings', async () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec("CREATE TABLE loads(id INTEGER PRIMARY KEY,audio BLOB); INSERT INTO loads VALUES(1,x'01')")
    db.exec(readFileSync(new URL('../migrations/005-speech.sql',import.meta.url),'utf8'))
    const query = (sql,...args) => ({rowsAffected:db.prepare(sql).run(...args).changes})
    const first = (sql,...args) => db.prepare(sql).get(...args)
    let calls = 0
    const transcript = 'ಗ್ರಾಹಕರ ಹೆಸರು ರವಿ, ವಸ್ತು ಮರಳು, ಪ್ರಮಾಣ 2 ಟನ್'
    const recognize = () => { calls++; return transcript }
    await processNote(1,query,first,recognize,() => { throw Error() })
    assert.equal(first('SELECT status FROM load_speech').status,'failed')
    await processNote(1,query,first,recognize,() => 'Ravi, sand, 2 tons')
    await processNote(1,query,first,recognize,() => assert.fail())
    assert.equal(calls,1)
    const row = first('SELECT * FROM load_speech')
    assert.equal(row.translation,'Ravi, sand, 2 tons')
    assert.equal(row.status,'ready')
    assert.deepEqual(suggestions(row.transcript),{customer:'ರವಿ',material:'ಮರಳು',quantity:'2 ಟನ್'})
  } finally { db.close() }
})
