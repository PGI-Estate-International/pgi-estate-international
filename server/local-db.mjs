// Local SQLite adapter for the same prepared-statement contract used by D1.
// This is not a D1 emulator, nor a production deployment.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
export function openLocal(filename=':memory:'){
 const raw=new DatabaseSync(filename);raw.exec('PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS schema_versions(name TEXT PRIMARY KEY)');
 const dir=new URL('../migrations/',import.meta.url);
 for(const name of readdirSync(dir).filter(n=>/^\d{4}\.sql$/.test(n)).sort()){
  if(raw.prepare('SELECT name FROM schema_versions WHERE name=?').get(name))continue;
  raw.exec('BEGIN');try{raw.exec(readFileSync(new URL(name,dir),'utf8'));raw.prepare('INSERT INTO schema_versions VALUES(?)').run(name);raw.exec('COMMIT')}catch(e){raw.exec('ROLLBACK');throw e}
 }
 class Prepared{constructor(sql,args=[]){this.sql=sql;this.args=args}bind(...args){return new Prepared(this.sql,args)}async first(){return raw.prepare(this.sql).get(...this.args)||null}async all(){return {results:raw.prepare(this.sql).all(...this.args)}}async run(){return {meta:raw.prepare(this.sql).run(...this.args)}}}
 const DB={prepare(sql){return new Prepared(sql)},async batch(items){raw.exec('BEGIN IMMEDIATE');try{const results=items.map(p=>({meta:raw.prepare(p.sql).run(...p.args)}));raw.exec('COMMIT');return results}catch(e){raw.exec('ROLLBACK');throw e}}};return {DB,raw,close:()=>raw.close()};
}
