// Candidate native MP4 intake. Bytes are stored/served directly by a dedicated private
// object store, not through the main site CDN. Inspect a bounded prefix server-side.
export const MAX_VIDEO_BYTES=12*1024*1024, MAX_VIDEO_HEADER=1024*1024, MAX_VIDEO_SECONDS=60;
export const MEDIA_CAPS=Object.freeze({storedBytes:2_000_000_000,monthlyEgressBytes:3_500_000_000,uploadTicketSeconds:120,viewTicketSeconds:60});
const fail=c=>{throw Object.assign(Error(c),{code:c})};
const type=(b,p)=>String.fromCharCode(...b.subarray(p,p+4));
function boxes(b,start,end,{partial=false,total=0}={}){const d=new DataView(b.buffer,b.byteOffset,b.byteLength),list=[];let p=start;while(p<end){if(end-p<8)fail('invalid_mp4_box');let n=d.getUint32(p),name=type(b,p+4),h=8;if(n===1){if(end-p<16)fail('invalid_mp4_box');const wide=d.getBigUint64(p+8);if(wide>BigInt(Number.MAX_SAFE_INTEGER))fail('invalid_mp4_box');n=Number(wide);h=16}else if(n===0){if(name!=='mdat'||!partial)fail('invalid_mp4_box');n=total-p}if(n<h||!Number.isSafeInteger(p+n))fail('invalid_mp4_box');if(p+n>end){if(partial&&name==='mdat'&&p+n<=total){list.push({name,start:p,data:p+h,end:p+n,partial:true});break}fail('incomplete_mp4_header')}list.push({name,start:p,data:p+h,end:p+n,partial:false});p+=n;if(list.length>2048)fail('too_many_mp4_boxes')}return list}
function one(list,name){const a=list.filter(x=>x.name===name);if(a.length!==1||a[0].partial)fail('missing_or_duplicate_'+name);return a[0]}
function children(b,box){return boxes(b,box.data,box.end)}
function seconds(b,x){const d=new DataView(b.buffer,b.byteOffset,b.byteLength),v=b[x.data];let scale,amount;if(v===0){if(x.end-x.data<20)fail('invalid_duration');scale=d.getUint32(x.data+12);amount=d.getUint32(x.data+16)}else if(v===1){if(x.end-x.data<32)fail('invalid_duration');scale=d.getUint32(x.data+20);const val=d.getBigUint64(x.data+24);if(val>BigInt(Number.MAX_SAFE_INTEGER))fail('invalid_duration');amount=Number(val)}else fail('invalid_duration');if(!scale||!amount)fail('invalid_duration');let s=amount/scale;if(!Number.isFinite(s)||s<1||s>MAX_VIDEO_SECONDS)fail('video_duration');return s}
export function inspectMp4Prefix(b,totalBytes){
 if(!(b instanceof Uint8Array)||!Number.isSafeInteger(totalBytes)||totalBytes<32||totalBytes>MAX_VIDEO_BYTES||b.length>MAX_VIDEO_HEADER||b.length>totalBytes||b.length<32)fail('video_size');
 const top=boxes(b,0,b.length,{partial:b.length<totalBytes,total:totalBytes});const ftyp=one(top,'ftyp'),moov=one(top,'moov');if(ftyp.start!==0||ftyp.end-ftyp.data<8||!top.some(x=>x.name==='mdat'&&x.start>moov.start))fail('mp4_faststart_required');
 const brand=type(b,ftyp.data);if(!['isom','iso2','iso5','iso6','mp41','mp42','avc1','dash'].includes(brand))fail('unsupported_mp4_brand');
 const movie=children(b,moov);if(movie.some(x=>x.name==='mvex'))fail('fragmented_mp4_unsupported');const duration=seconds(b,one(movie,'mvhd'));const tracks=movie.filter(x=>x.name==='trak');if(tracks.length<1||tracks.length>2)fail('invalid_tracks');let info=null,audio=false;
 for(const tr of tracks){const mdia=one(children(b,tr),'mdia'),sub=children(b,mdia),hdlr=one(sub,'hdlr');if(hdlr.end-hdlr.data<12)fail('invalid_handler');const handler=type(b,hdlr.data+8);const minf=one(sub,'minf'),stbl=one(children(b,minf),'stbl'),stsd=one(children(b,stbl),'stsd');const d=new DataView(b.buffer,b.byteOffset,b.byteLength);if(stsd.end-stsd.data<8||d.getUint32(stsd.data+4)!==1)fail('unsupported_sample_description');const sample=one(boxes(b,stsd.data+8,stsd.end),handler==='vide'?'avc1':'mp4a');
  if(handler==='vide'){if(info||sample.end-sample.data<28)fail('invalid_video_track');const width=d.getUint16(sample.data+24),height=d.getUint16(sample.data+26),trackDuration=seconds(b,one(sub,'mdhd'));if(width<16||height<16||Math.max(width,height)>1920||Math.min(width,height)>1080||Math.abs(trackDuration-duration)>2)fail('video_dimensions_or_duration');info={width,height,durationSeconds:duration,codec:'h264'}}else if(handler==='soun'){if(audio)fail('invalid_audio_track');audio=true}else fail('unsupported_track');
 }
 if(!info)fail('no_video_track');return Object.freeze({...info,bytes:totalBytes,hasAudio:audio});
}
// Pure arithmetic for independently metered upload storage. Persist/reconcile reservations
// atomically, pessimistically reserve full declared bytes before issuing a short-lived URL.
export function reserveUploadBytes({bytes,storedBytes,pendingBytes}){
 if(!Number.isSafeInteger(bytes)||bytes<32||bytes>MAX_VIDEO_BYTES||![storedBytes,pendingBytes].every(x=>Number.isSafeInteger(x)&&x>=0))fail('invalid_upload_quota');const reservedBytes=bytes*2;if(storedBytes+pendingBytes+reservedBytes>MEDIA_CAPS.storedBytes)fail('media_storage_limit');return {reservedBytes,remainingBytes:MEDIA_CAPS.storedBytes-storedBytes-pendingBytes-reservedBytes};
}
// Conservative full-object reservation per issued viewing ticket. This is not a guarantee
// against re-use of a presigned URL. The separate Free project has its own hard egress cap.
export function reserveViewBytes({size,monthReservedBytes,monthProviderBytes}){if(!Number.isSafeInteger(size)||size<32||size>MAX_VIDEO_BYTES||![monthReservedBytes,monthProviderBytes].every(x=>Number.isSafeInteger(x)&&x>=0))fail('invalid_view_quota');const used=Math.max(monthReservedBytes,monthProviderBytes),reserve=size*2;if(used+reserve>MEDIA_CAPS.monthlyEgressBytes)fail('media_egress_limit');return {reservedBytes:reserve,remainingBytes:MEDIA_CAPS.monthlyEgressBytes-used-reserve};}
