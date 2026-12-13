// Read-only administrator indicator; provider billing usage is a distinct metric.
const requireBytes=v=>{if(!Number.isSafeInteger(v)||v<0)throw new Error('invalid_storage_measurement');return v;};
export function storageBudget(bytes,limit=1_000_000_000){
 requireBytes(bytes);if(!Number.isSafeInteger(limit)||limit<=0)throw new Error('invalid_storage_limit');
 const ratio=bytes/limit;return {bytes,limit,percent:Math.round(ratio*10000)/100,status:ratio>=.95?'critical':ratio>=.85?'high':ratio>=.7?'warning':'normal'};
}
export async function storageReport(env){
 if(env.DB_ENGINE!=='postgres')return {available:false,reason:'postgres_measurement_unavailable'};
 const row=await env.DB.prepare('SELECT pg_database_size(current_database()) AS database_bytes, COALESCE((SELECT SUM(bytes) FROM pgi_storage_usage),0) AS application_bytes, COALESCE((SELECT SUM(bytes) FROM photos),0) AS photo_metadata_bytes').first();
 const limit=env.DB_STORAGE_BUDGET_BYTES===undefined?1_000_000_000:Number(env.DB_STORAGE_BUDGET_BYTES);
 return {available:true,measurement:'postgres_database_size_not_provider_quota',database:storageBudget(row.database_bytes,limit),application_table_and_index_bytes:requireBytes(row.application_bytes),referenced_photo_object_bytes:requireBytes(row.photo_metadata_bytes),provider_quota_bytes:null,automatic_deletion:false};
}
