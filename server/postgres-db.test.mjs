import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compilePostgres,postgresAdapter} from './postgres-db.mjs';
import {searchQuery} from '../core/catalog.mjs';
test('Postgres placeholders preserve literal strings and bind untrusted values',()=>{
 const raw="SELECT '?' AS label, ? AS value, 'it''s ?' AS example";
 assert.deepEqual(compilePostgres(raw,["x'; DROP TABLE listings;--"]),{text:"SELECT '?' AS label, $1 AS value, 'it''s ?' AS example",values:["x'; DROP TABLE listings;--"]});
 assert.throws(()=>compilePostgres('SELECT ?',[]));assert.throws(()=>compilePostgres('SELECT 1; SELECT 2',[]));
 const q=searchQuery({city:'Paris',currency:'EUR',maxPrice:30000000},1700000000000);const p=compilePostgres(q.sql,q.params);assert.match(p.text,/l.city ILIKE \$3 ESCAPE/);assert.equal(p.values[2],'%Paris%');
});
test('SQLite conflict and window syntax is translated for PostgreSQL',()=>{
 assert.equal(compilePostgres('INSERT OR IGNORE INTO favorites VALUES(?,?,?)',[1,2,3]).text,'INSERT INTO favorites VALUES($1,$2,$3) ON CONFLICT DO NOTHING');
 const rate=compilePostgres('INSERT INTO rate_buckets(key,window,hits) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN window=excluded.window THEN hits+1 ELSE 1 END,window=excluded.window RETURNING hits',['x',1]);assert.match(rate.text,/rate_buckets\."window"=excluded\."window"/);assert.match(rate.text,/,"window"=excluded\."window" RETURNING/);
});
test('adapter returns safe numeric values, counts rows and rolls back failed batch',async()=>{
 const calls=[];const DB=postgresAdapter({async query(q){calls.push(q);if(q.text==='FAIL')throw Error('failure');return {rowCount:1,fields:[{name:'price_minor',dataTypeID:20}],rows:[{price_minor:'30000000000',id:'00123'}]};}});
 assert.deepEqual(await DB.prepare('SELECT ?').bind(1).first(),{price_minor:30000000000,id:'00123'});assert.equal((await DB.prepare('UPDATE x SET y=?').bind(1).run()).meta.changes,1);
 await assert.rejects(DB.batch([DB.prepare('UPDATE x SET y=?').bind(2),DB.prepare('FAIL')]),/failure/);assert.equal(calls.at(-1),'ROLLBACK');
 await DB.batch([DB.prepare('UPDATE x SET y=?').bind(3)]);assert.equal(calls.at(-1),'COMMIT');
 const unsafe=postgresAdapter({async query(){return {fields:[{name:'amount',dataTypeID:20}],rows:[{amount:'9007199254740993'}]};}});await assert.rejects(unsafe.prepare('SELECT 1').first(),/unsafe_database_integer/);
});

test('login transaction serializes identity provisioning, keeps batch in transaction and rolls back on failure',async()=>{
 const calls=[];const DB=postgresAdapter({async query(q){calls.push(q);if(q.text==='FAIL')throw Error('failure');return {rowCount:1,rows:[],fields:[]};}});
 await DB.transaction(async tx=>{await tx.lockIdentity('same@example.invalid');await tx.batch([tx.prepare('INSERT INTO accounts VALUES(?)').bind('a')]);});
 assert.deepEqual(calls.map(x=>typeof x==='string'?x:x.text),['BEGIN','SELECT pg_advisory_xact_lock(hashtextextended($1, 0))','INSERT INTO accounts VALUES($1)','COMMIT']);
 assert.deepEqual(calls[1].values,['pgi:identity:same@example.invalid']);
 calls.length=0;await assert.rejects(DB.transaction(async tx=>{await tx.lockIdentity('same@example.invalid');await tx.batch([tx.prepare('FAIL')]);}),/failure/);assert.equal(calls.at(-1),'ROLLBACK');
});
