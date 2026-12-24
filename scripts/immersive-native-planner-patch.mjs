// Pure source transformation; no deployment. Refuses altered anchors, preserves the existing planner.
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export function patchImmersiveNativePlanner(source){
 if(typeof source!=='string')throw Error('invalid_source');
 const first='const pgiNativeManualPlanner=(()=>{',last='return {makeManualCardIntent};})();';
 if(source.split(first).length!==2||source.split(last).length!==2)throw Error('planner_boundary_changed');
 const start=source.indexOf(first),end=source.indexOf(last,start)+last.length;if(end<=start)throw Error('planner_boundary_changed');
 let part=source.slice(start,end);
 function once(a,b){if(part.split(a).length!==2)throw Error('planner_anchor_changed:'+a.slice(0,40));part=part.replace(a,b)}
 once('bump:[30,null],premium7:[1,7],premium30:[1,30]','bump:[30,null],premium7:[1,7],premium30:[1,30],immersive_video:[1,null],immersive_360:[1,null],immersive_3d:[1,null],immersive_pack:[1,null]');
 once('premiumByDraft=new Set();','premiumByDraft=new Set(),immersiveByDraft=new Map();');
 once("  const p=prices.get(x.priceId);", "  if(['immersive_video','immersive_360','immersive_3d','immersive_pack'].includes(x.code)){if(![30,90,180].includes(x.days)||x.quantity!==1)return fail('invalid_immersive_duration');const g=immersiveByDraft.get(x.draftId)||new Set();if(g.has(x.code)||g.has('immersive_pack')||x.code==='immersive_pack'&&g.size)return fail('invalid_immersive_overlap');g.add(x.code);immersiveByDraft.set(x.draftId,g);}\n  const p=prices.get(x.priceId);");
 return source.slice(0,start)+part+source.slice(end);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){const [input,output]=process.argv.slice(2);if(!input||!output||input===output)throw Error('Separate input/output required');writeFileSync(output,patchImmersiveNativePlanner(readFileSync(input,'utf8')),{flag:'wx'});}
