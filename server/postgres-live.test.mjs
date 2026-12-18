// Real PostgreSQL regression. Only accepts an empty disposable local CI database.
// Never point this script at Neon, production, or an existing database.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import worker from './worker.mjs';
import {postgresAdapter} from './postgres-db.mjs';
import {reserveMailBudget} from './mail.mjs';
const url=process.env.PGI_PG_TEST_URL;
const origin='https://pgi-estate.com';
test('real PostgreSQL: concurrent login, publication, search and repeated contacts', {skip:!url,timeout:60000},async()=>{
 const target=new URL(url);
 assert.equal(target.protocol,'postgresql:');assert.equal(target.hostname,'127.0.0.1');assert.equal(target.pathname,'/pgi_ci');assert.equal(target.username,'pgi_ci');assert.equal(target.search,'');
 const {default:pg}=await import('pg');
 const config={connectionString:url,connectionTimeoutMillis:5000,query_timeout:10000};
 const admin=new pg.Client(config);await admin.connect();
 try{
  const tables=await admin.query("SELECT count(*) n FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'");assert.equal(tables.rows[0].n,'0','test database must be empty');
  const dir=new URL('../postgres/',import.meta.url);
  // Only the standalone Worker schema belongs in this disposable database; Neon migrations target a different backend.
  await admin.query('BEGIN');try{for(const name of (await readdir(dir)).filter(n=>/^\d{4}\.sql$/.test(n)).sort()){await admin.query(await readFile(new URL(name,dir),'utf8'));}await admin.query('COMMIT');}catch(e){await admin.query('ROLLBACK');throw e;}
  // Real concurrent budget reservations across different database connections.
  const reserve=async()=>{const c=new pg.Client(config);await c.connect();try{await reserveMailBudget(postgresAdapter(c),Date.UTC(2026,0,1),{daily:2,monthly:3});return true;}catch(e){if(e.message==='mail_budget_exhausted')return false;throw e;}finally{await c.end();}};
  const reserved=await Promise.all([reserve(),reserve(),reserve(),reserve()]);assert.equal(reserved.filter(Boolean).length,2);
  const totals=await admin.query("SELECT key,hits FROM rate_buckets WHERE key LIKE 'mail:%' ORDER BY key");assert.deepEqual(totals.rows.map(x=>x.hits),[2,2]);
  const out=[];const env={APP_ORIGIN:origin,DB_ENGINE:'postgres',COMMERCIAL_ENABLED:'false',MAIL_ENABLED:'true',MAILER:{async send(m){out.push(m)}}};
  const call=async(path,{method='GET',data,session}={})=>{const client=new pg.Client(config);await client.connect();try{const req=new Request(origin+'/api/v1'+path,{method,headers:{Origin:origin,...(data?{'Content-Type':'application/json'}:{}),...(session?{Cookie:session}:{})},...(data?{body:JSON.stringify(data)}:{})});const res=await worker.fetch(req,{...env,DB:postgresAdapter(client)});return {status:res.status,data:await res.json(),session:res.headers.get('set-cookie')?.split(';')[0]};}finally{await client.end();}};
  const request=async email=>{const r=await call('/auth/request',{method:'POST',data:{email,locale:'fr',currency:'EUR'}});assert.equal(r.status,202,JSON.stringify(r));return new URL(out.at(-1).url).hash.slice(7);};
  const verify=token=>call('/auth/verify',{method:'POST',data:{token}});
  const login=async email=>{const r=await verify(await request(email));assert.equal(r.status,200,JSON.stringify(r));return {session:r.session,...(await call('/me',{session:r.session})).data};};
  const tokenA=await request('owner@example.invalid'),tokenB=await request('owner@example.invalid');
  const [a,b]=await Promise.all([verify(tokenA),verify(tokenB)]);assert.equal(a.status,200,JSON.stringify(a));assert.equal(b.status,200,JSON.stringify(b));
  const owner=(await call('/me',{session:a.session})).data, other=(await call('/me',{session:b.session})).data;
  assert.equal(owner.account.id,other.account.id);assert.equal(owner.tenants[0].tenant_id,other.tenants[0].tenant_id);
  assert.equal((await admin.query('SELECT count(*) n FROM accounts')).rows[0].n,'1');assert.equal((await admin.query('SELECT count(*) n FROM tenants')).rows[0].n,'1');
  assert.equal((await verify(tokenA)).status,401);
  const buyer=await login('buyer@example.invalid'),staff=await login('staff@example.invalid');await admin.query('INSERT INTO staff VALUES($1,$2)',[staff.account.id,'admin']);
  const draft={country:'FR',city:'Paris',type:'flat',transaction_type:'sale',price_minor:35000000,currency:'EUR',area_m2:75,title:'Synthetic listing',description:'Fixture only',original_lang:'fr'};
  const listing=await call('/me/listings',{method:'POST',session:a.session,data:draft});assert.equal(listing.status,201,JSON.stringify(listing));const id=listing.data.id;
  env.COMMERCIAL_ENABLED='true';await admin.query("UPDATE markets SET enabled=1,rule_version='test-rule' WHERE country='FR'");
  const submit=await call('/me/listings/'+id+'/submit',{method:'POST',session:a.session,data:{version:1}});assert.equal(submit.status,200,JSON.stringify(submit));
  const approve=await call('/admin/review/'+id+'/approve',{method:'POST',session:staff.session,data:{version:2,legalVerified:true,ruleVersion:'test-rule'}});assert.equal(approve.status,200,JSON.stringify(approve));
  const found=await call('/listings?country=FR&city=paris&currency=EUR&maxPrice=40000000');assert.equal(found.status,200,JSON.stringify(found));assert.deepEqual(found.data.items.map(x=>x.id),[id]);
  const send=message=>call('/me/contacts',{method:'POST',session:buyer.session,data:{listingId:id,message}});
  const contacts=await Promise.all([send('First synthetic contact'),send('Second synthetic contact')]);assert.ok(contacts.every(x=>x.status===201),JSON.stringify(contacts));
  assert.equal((await admin.query('SELECT contacts FROM listing_stats WHERE listing_id=$1',[id])).rows[0].contacts,2);
  const storage=await call('/admin/storage',{session:staff.session});assert.equal(storage.status,200,JSON.stringify(storage));assert.equal(storage.data.available,true);
 }finally{await admin.end();}
});
