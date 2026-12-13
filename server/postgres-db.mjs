// D1-shaped interface over a dedicated node-postgres Client. No SQL or identifiers from users.
// This adapter is request-scoped; batch uses one transaction on that same client.
export function compilePostgres(source, args = []) {
  if (typeof source !== 'string' || typeof args.length !== 'number') throw new TypeError('invalid_sql');
  let sql = source.trim();
  // Only these static SQLite constructs occur in the application.
  if (/^INSERT OR IGNORE INTO /i.test(sql)) {
    sql = sql.replace(/^INSERT OR IGNORE INTO /i, 'INSERT INTO ').replace(/;$/, '') + ' ON CONFLICT DO NOTHING';
  }
  sql = sql.replace("l.city LIKE ? ESCAPE '\\' COLLATE NOCASE", "l.city ILIKE ? ESCAPE '\\'");
  if (sql.startsWith('INSERT INTO rate_buckets(key,window,hits)')) {
    sql = sql.replace('key,window,hits','key,"window",hits')
      .replace('WHEN window=excluded.window THEN hits+1','WHEN rate_buckets."window"=excluded."window" THEN rate_buckets.hits+1')
      .replace('window=excluded.window RETURNING','"window"=excluded."window" RETURNING');
  }
  let count=0, out='', quote=null;
  for(let i=0;i<sql.length;i++) {
    const c=sql[i];
    if(quote) { out+=c; if(c===quote) {if(sql[i+1]===quote)out+=sql[++i];else quote=null;} continue; }
    if(c==="'"||c==='"'){quote=c;out+=c;continue;}
    if(c==='?' ){out+='$'+(++count);continue;}
    // Current statements are single queries with no comment/dollar-quoted bodies.
    if(c===';'||c==='$'||sql.slice(i,i+2)==='--'||sql.slice(i,i+2)==='/*')throw new Error('unsupported_sql');
    out+=c;
  }
  if(quote||count!==args.length)throw new Error('sql_parameter_mismatch');
  return {text:out,values:[...args]};
}
function normalize(result){
  const ints=(result.fields||[]).filter(f=>[20,1700].includes(f.dataTypeID)).map(f=>f.name);
  return (result.rows||[]).map(row=>{const out={...row};for(const k of ints){if(out[k]===null||out[k]===undefined)continue;const s=String(out[k]);if(!/^-?\d+$/.test(s)||!Number.isSafeInteger(Number(s)))throw new Error('unsafe_database_integer');out[k]=Number(s);}return out;});
}
export function postgresAdapter(client){
  class Prepared {
    constructor(sql,args=[]){this.sql=sql;this.args=args;}
    bind(...args){return new Prepared(this.sql,args);}
    query(){return client.query(compilePostgres(this.sql,this.args));}
    async first(){return normalize(await this.query())[0]??null;}
    async all(){return {results:normalize(await this.query())};}
    async run(){const r=await this.query();return {meta:{changes:r.rowCount??0}};}
  }
  // Every adapter belongs to one request/client, never shared across requests.
  const execute=async statements=>{const results=[];for(const s of statements){const r=await client.query(s);results.push({meta:{changes:r.rowCount??0}});}return results;};
  const transaction=async fn=>{await client.query('BEGIN');try{const result=await fn(scoped);await client.query('COMMIT');return result;}catch(e){try{await client.query('ROLLBACK');}catch{}throw e;}};
  const prepare=sql=>new Prepared(sql);
  const compile=items=>items.map(p=>compilePostgres(p.sql,p.args));
  const scoped={prepare,async batch(items){return execute(compile(items));},async lockIdentity(email){
    // Serialize first-login provisioning for the same normalized email, even across Workers.
    // The transaction-level lock is released on commit or rollback; no stored personal-data key.
    await client.query({text:'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',values:['pgi:identity:'+email]});
  }};
  return {prepare,transaction,async batch(items){const statements=compile(items);return transaction(()=>execute(statements));}};
}
