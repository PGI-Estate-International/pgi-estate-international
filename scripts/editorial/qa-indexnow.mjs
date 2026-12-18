import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const [workerFile='release-02.mjs',dir='batch-release-02']=process.argv.slice(2);
const worker=(await import(pathToFileURL(path.resolve(workerFile)).href)).default;
const state={revision:'20261216-header72',snapshot:JSON.stringify({listings:{},catalogue:false}),last_attempt:'',last_status:''};
const d1={prepare(sql){return {
  async first(){return {...state}},
  bind(...params){return {async run(){
    if(sql.includes('SET revision=?')){
      [state.revision,state.snapshot,state.last_attempt,state.last_success,state.last_status]=params;
    }else [state.last_attempt,state.last_status]=params;
    return {success:true}
  }}}
}}};
const expect=new Set();
for(const name of fs.readdirSync(dir).filter(x=>/^articles-[a-z]{2}-[A-Z]{2}\.json$/.test(x))){
  const tag=name.slice(9,-5),l=tag.slice(0,2),market=tag.slice(3).toLowerCase();
  for(const a of JSON.parse(fs.readFileSync(path.join(dir,name),'utf8')))
    expect.add('https://pgi-estate.com/'+l+'/guides/'+market+'/'+a.slug+'/')
}
let posts=0,mode=429;
globalThis.fetch=async (input,opts)=>{
  if(String(input)!=='https://api.indexnow.org/indexnow')return new Response(null,{status:503});
  posts++;
  assert.equal(opts.method,'POST');
  const data=JSON.parse(opts.body);
  assert.equal(data.host,'pgi-estate.com');
  assert.equal(data.urlList.length,expect.size);
  assert.equal(new Set(data.urlList).size,expect.size);
  for(const route of data.urlList)assert.ok(expect.has(route));
  return new Response(null,{status:mode,headers:{'Retry-After':'3600'}})
};
await worker.scheduled({}, {INTAKE_WATCH:d1},{});
assert.equal(posts,1);
assert.match(state.last_status,/^429\|retry_at=/);
assert.ok(Date.parse(state.last_status.split('=')[1])>Date.now()+86395000);
assert.equal(JSON.parse(state.snapshot).editorial,undefined);
await worker.scheduled({}, {INTAKE_WATCH:d1},{});
assert.equal(posts,1,'no retry before Retry-After');
state.last_status='429|retry_at='+new Date(Date.now()-10000).toISOString();
mode=202;
await worker.scheduled({}, {INTAKE_WATCH:d1},{});
assert.equal(posts,2);
assert.match(state.last_status,/^accepted_202_static_only$/);
assert.equal(JSON.parse(state.snapshot).editorial.length,expect.size);
await worker.scheduled({}, {INTAKE_WATCH:d1},{});
assert.equal(posts,2,'no duplicate submission after acceptance');
console.log(JSON.stringify({candidate:workerFile,urls:expect.size,rateLimitHonored:true,acceptedOnce:true,noDuplicate:true,liveNetwork:false}));
