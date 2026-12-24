import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeMediaEdge} from './immersive-native-edge.mjs';
const a='12345678-1234-1234-1234-123456789abc',d='12345678-1234-1234-1234-123456789abd';
const origin='https://pgi-estate.com',storage={endpoint:'https://br-test.storage.c-1.eu-central-1.aws.neon.tech',bucket:'pgi-immersive-test',region:'eu-central-1',accessKeyId:'FAKEKEY1234',secretAccessKey:'fake-test-key-no-real-secret'};
const req=(path,body,headerOrigin=origin)=>new Request(origin+path,{method:'POST',headers:{Origin:headerOrigin},body:JSON.stringify(body)});
test('disabled and cross-origin fail before any storage/network action',async()=>{let calls=0;const endpoints={storage,ownerRpc:async()=>{calls++},privateRpc:async()=>{calls++},rateLimit:async()=>{calls++;return true}};
 assert.equal((await createNativeMediaEdge(endpoints)(req('/customer-immersive/upload',{}))).status,404);
 assert.equal((await createNativeMediaEdge({...endpoints,enabled:true})(req('/listing-immersive-video',{},'https://example.invalid'))).status,403);assert.equal(calls,0)});
test('upload ticket after owner reservation; no browser-chosen path or bytes through server',async()=>{let calls=0;const edge=createNativeMediaEdge({enabled:true,storage,rateLimit:async()=>true,ownerRpc:async(r,n,b)=>{calls++;assert.equal(n,'pgi_immersive_request_upload');assert.equal(b.p_draft,d);return {assetId:a,expectedBytes:3207}},privateRpc:async()=>{throw Error('no')}});
 const r=await edge(req('/customer-immersive/upload',{draftId:d,bytes:3207,duration:2,rights:true}));assert.equal(r.status,200);const j=await r.json();assert.equal(j.fields.key,'staged/'+a+'.mp4');assert.equal(calls,1);assert.equal((await edge(req('/customer-immersive/upload',{draftId:d,bytes:999999999,duration:2,rights:true}))).status,400)});
test('view ticket only on authoritative paid-public budget reservation',async()=>{let calls=0;const edge=createNativeMediaEdge({enabled:true,storage,rateLimit:async()=>true,ownerRpc:async()=>{throw Error('no')},privateRpc:async(n,b)=>{calls++;assert.equal(n,'pgi_immersive.reserve_native_view');assert.equal(b.p_listing,d);return {assetId:a,bytes:3207}}});
 const r=await edge(req('/listing-immersive-video',{listingId:d,assetId:a}));assert.equal(r.status,200);const j=await r.json();assert.ok(j.url.includes('/checked/'+a+'.mp4'));assert.equal(calls,1)});
test('copy claim is not repeated on checked or in-progress asset',async()=>{let calls=0;const cfg={enabled:true,storage,rateLimit:async()=>true,privateRpc:async()=>{calls++;throw Error('no')}};
 let edge=createNativeMediaEdge({...cfg,ownerRpc:async()=>({assetId:a,state:'checked',mediaId:d})});assert.equal((await edge(req('/customer-immersive/complete',{assetId:a}))).status,200);
 edge=createNativeMediaEdge({...cfg,ownerRpc:async()=>({assetId:a,state:'reserved',expectedBytes:3207,copyStarted:true})});assert.equal((await edge(req('/customer-immersive/complete',{assetId:a}))).status,409);assert.equal(calls,0)});
test('copy and validate immutable checked MP4 before marking moderation pending',async()=>{
 const buf=n=>Buffer.alloc(n),box=(name,...p)=>{const a=Buffer.concat(p),h=buf(8);h.writeUInt32BE(a.length+8);h.write(name,4,'ascii');return Buffer.concat([h,a])};
 const time=buf(20);time.writeUInt32BE(1000,12);time.writeUInt32BE(2000,16);const handler=buf(12);handler.write('vide',8);const sample=buf(28);sample.writeUInt16BE(640,24);sample.writeUInt16BE(360,26);const desc=buf(8);desc.writeUInt32BE(1,4);
 const bytes=Buffer.concat([box('ftyp',Buffer.from('isom'),buf(4)),box('moov',box('mvhd',time),box('trak',box('mdia',box('mdhd',time),box('hdlr',handler),box('minf',box('stbl',box('stsd',desc,box('avc1',sample))))))),box('mdat',buf(128))]);
 let order=[];const edge=createNativeMediaEdge({enabled:true,storage,rateLimit:async()=>true,ownerRpc:async()=>({assetId:a,state:'reserved',expectedBytes:bytes.length,copyStarted:false}),
 privateRpc:async(n,b)=>{order.push(n);if(n.endsWith('claim_checked_copy'))return {assetId:a,expectedBytes:bytes.length};assert.equal(b.p_duration,2);assert.equal(b.p_width,640);assert.equal(b.p_height,360);return d;},
 fetcher:async(url,config)=>{assert.match(url,new RegExp('/checked/'+a+'\\.mp4'));if(config.method==='PUT'){order.push('copy');return new Response('<CopyObjectResult/>',{status:200})}order.push('check');return new Response(bytes,{status:206,headers:{'Content-Type':'video/mp4','Content-Length':String(bytes.length),'Content-Range':'bytes 0-'+(bytes.length-1)+'/'+bytes.length,ETag:'"qa-asset"'}})}});
 const r=await edge(req('/customer-immersive/complete',{assetId:a}));assert.equal(r.status,200);assert.deepEqual(await r.json(),{id:d,state:'pending'});assert.deepEqual(order,['pgi_immersive.claim_checked_copy','copy','check','pgi_immersive.finalize_checked']);
});
