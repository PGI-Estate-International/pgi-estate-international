import test from 'node:test';
import assert from 'node:assert/strict';
import {immersiveEnabled,publicImmersiveConfig,immersiveCsp,createImmersivePrivateRpc,createImmersiveWorkerRouter} from './immersive-worker-adapter.mjs';
const host='ep-qa.c-9.eu-central-1.aws.neon.tech',env={PGI_IMMERSIVE_ENABLED:'1',PGI_IMMERSIVE_NATIVE_ENABLED:'1',PGI_IMMERSIVE_DB:'postgresql://pgi_immersive_runtime:FAKE_PASSWORD@'+host+'/neondb?sslmode=require',PGI_IMMERSIVE_DB_HOST:host,PGI_IMMERSIVE_STORAGE_ENDPOINT:'https://br-qa.storage.c-9.eu-central-1.aws.neon.tech/',PGI_IMMERSIVE_STORAGE_BUCKET:'pgi-estate-immersive-private',PGI_IMMERSIVE_STORAGE_ACCESS:'TEST_ACCESS',PGI_IMMERSIVE_STORAGE_SECRET:'TEST_SECRET_NOT_REAL_1234',INTAKE_WATCH:{}};
test('flags fail closed and public config contains no keys',()=>{assert.equal(immersiveEnabled({}),false);assert.equal(publicImmersiveConfig({}).nativeEnabled,false);const c=publicImmersiveConfig(env);assert.equal(c.nativeEnabled,true);assert.ok(!JSON.stringify(c).includes('TEST_'));assert.equal(publicImmersiveConfig({...env,PGI_IMMERSIVE_STORAGE_ENDPOINT:'https://other.invalid/'}).nativeEnabled,false)});
test('CSP adds only relevant origins, preserves existing restrictions',()=>{const h={'Content-Security-Policy':"default-src 'self'; connect-src 'self'; frame-ancestors 'none'"};assert.equal(immersiveCsp(h,{},{}).get('Content-Security-Policy'),h['Content-Security-Policy']);const p=immersiveCsp(h,env,{listing:true}).get('Content-Security-Policy');assert.match(p,/frame-src 'self' https:\/\/www.youtube-nocookie.com https:\/\/kuula.co https:\/\/my.matterport.com/);assert.match(p,/media-src 'self' https:\/\/br-qa.storage/);assert.match(p,/frame-ancestors 'none'/);assert.doesNotMatch(immersiveCsp(h,env,{owner:true}).get('Content-Security-Policy'),/youtube/)});
test('private RPC only allowlisted parameterized functions and pinned host',async()=>{let calls=0;const r=createImmersivePrivateRpc(env,async(url,init)=>{calls++;assert.equal(url,'https://'+host+'/sql');const x=JSON.parse(init.body);assert.deepEqual(x.params,['123']);assert.match(x.query,/crm_option_snapshot\(\$1::text\)/);return Response.json({rows:[{result:'{"contactId":"123"}'}]})});assert.deepEqual(await r('pgi_immersive.crm_option_snapshot',{p_contact:'123'}),{contactId:'123'});await assert.rejects(r('SELECT password',{}));await assert.rejects(r('pgi_immersive.crm_option_snapshot',{p_contact:'123',extra:'bad'}));assert.equal(calls,1);const wrong=createImmersivePrivateRpc({...env,PGI_IMMERSIVE_DB_HOST:'ep-other.c-9.eu-central-1.aws.neon.tech'},async()=>{throw Error('must not fetch')});await assert.rejects(wrong('pgi_immersive.crm_option_snapshot',{p_contact:'123'}))});
test('disabled router preserves old assets and private endpoints closed',async()=>{const err=s=>new Response('',{status:s}),router=createImmersiveWorkerRouter({pgiCookie:()=>'',pgiSession:async()=>{throw Error('guest must not call')},pgiRpc:()=>{},pgiSafeError:err,pgiJson:(x,s)=>Response.json(x,{status:s}),pgiBoundedJson:()=>{},dataBase:'https://qa.invalid',assets:{'/pgi-immersive-copy.json':'{}'},portalAsset:()=> 'preview JS',cssAsset:()=> 'preview CSS'});const req=path=>new Request('https://pgi-estate.com'+path);assert.equal(await router(req('/portal.js'),{}),null);assert.equal((await router(req('/portal.js'),env)).status,200);assert.equal((await router(req('/pgi-immersive-copy.json'),{})).status,404);assert.equal((await router(req('/moderation/immersive'),env)).status,403);assert.equal((await router(req('/customer-immersive'),env)).status,401)});
test('fallback administrative verification explicitly authorizes same-video linkage, owner only',async()=>{
 const id='12345678-1234-1234-1234-123456789abc',fallbackId='12345678-1234-1234-1234-123456789abd';let email='contact.pgi.estate@gmail.com',calls=[];
 const router=createImmersiveWorkerRouter({pgiCookie:()=>true,pgiSession:async()=>({user:{email},jwt:'test'}),pgiRpc:()=>{},pgiSafeError:s=>new Response('',{status:s}),pgiJson:(x,s)=>Response.json(x,{status:s}),pgiBoundedJson:r=>r.json(),dataBase:'https://qa.invalid',assets:{},fetcher:async(url,init)=>{const j=JSON.parse(init.body);calls.push(j);return Response.json({rows:[{result:j.query.includes('admin_fallback_candidates')?'[]':'t'}]})}});
 const req=(method='GET',body)=>new Request('https://pgi-estate.com/moderation/immersive-fallback',{method,headers:{Origin:'https://pgi-estate.com'},...(body?{body:JSON.stringify(body)}:{})});
 assert.equal((await router(req(),env)).status,200);
 assert.equal((await router(req('POST',{id,fallbackId,sameVideo:false}),env)).status,400);
 assert.equal((await router(req('POST',{id,fallbackId,sameVideo:true,extra:1}),env)).status,400);
 assert.equal((await router(req('POST',{id,fallbackId,sameVideo:true}),env)).status,200);assert.deepEqual(calls.at(-1).params,[id,fallbackId]);assert.match(calls.at(-1).query,/review_native_fallback\(\$1::uuid,\$2::uuid\)/);
 email='other@example.com';assert.equal((await router(req(),env)).status,403);assert.equal(calls.length,2);
});

test('private RPC rejects redirect without forwarding credentials', async()=>{
 const host='ep-test-pooler.c-9.eu-central-1.aws.neon.tech';
 let count=0;
 const rpc=createImmersivePrivateRpc({PGI_IMMERSIVE_DB:'postgresql://pgi_immersive_runtime:example-only@'+host+'/neondb?sslmode=require',PGI_IMMERSIVE_DB_HOST:host},async(url,options)=>{
  count++;assert.equal(url,'https://'+host+'/sql');assert.equal(options.redirect,'manual');
  return new Response(null,{status:307,headers:{Location:'https://untrusted.invalid/secret'}});
 });
 await assert.rejects(rpc('pgi_immersive.admin_candidates'),{message:'private_rpc_redirect',upstreamStatus:307});
 assert.equal(count,1);
});
