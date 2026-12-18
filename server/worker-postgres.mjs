// Target worker entry point for Cloudflare Hyperdrive + PostgreSQL.
// This entry point must not be deployed until the separate least-privilege database role,
// Hyperdrive binding, package lock, live connectivity and concurrency tests are verified.
import pg from 'pg';
import app from './worker.mjs';
import {postgresAdapter} from './postgres-db.mjs';
export default {async fetch(request,env){
 const url=new URL(request.url);if(!url.pathname.startsWith('/api/v1/')&&url.pathname!=='/mcp')return app.fetch(request,env);
 if(!env.HYPERDRIVE?.connectionString)return new Response('{"code":"database_not_connected"}',{status:503,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
 const client=new pg.Client({connectionString:env.HYPERDRIVE.connectionString,connectionTimeoutMillis:5000,query_timeout:10000});
 try{await client.connect();return await app.fetch(request,{...env,DB:postgresAdapter(client),DB_ENGINE:'postgres'});}
 catch{return new Response('{"code":"database_unavailable"}',{status:503,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});}
 finally{try{await client.end();}catch{}}
}};
