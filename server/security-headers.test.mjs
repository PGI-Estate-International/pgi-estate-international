import {test} from 'node:test';
import assert from 'node:assert/strict';
import postgresWorker from './worker-postgres.mjs';
import worker from './worker.mjs';
import {openLocal} from './local-db.mjs';

const origin='https://pgi-estate.com';
const expected="default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
function check(res){
  assert.match(res.headers.get('content-type'),/^application\/json\b/);
  assert.equal(res.headers.get('content-security-policy'),expected);
  assert.equal(res.headers.get('x-frame-options'),'DENY');
  assert.equal(res.headers.get('x-content-type-options'),'nosniff');
  assert.equal(res.headers.get('cache-control'),'no-store');
}
test('Postgres unavailable binding returns protected JSON',async()=>{
  const res=await postgresWorker.fetch(new Request(origin+'/api/v1/listings'),{});
  assert.equal(res.status,503); check(res);
  assert.equal((await res.json()).code,'database_not_connected');
});
test('Anonymous API request remains a protected JSON response',async()=>{
  const db=openLocal();
  try { const res=await worker.fetch(new Request(origin+'/api/v1/unknown-test-route'),{DB:db.DB});
  check(res); assert.equal(res.status,401); } finally { db.close(); }
});
