// Build the same public guide documents that the production Worker serves.
import {readFile,mkdir,writeFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {pgiParseGuideData,pgiCreateGuideEngine} from '../core/seo-guides.mjs';
const texts=await Promise.all(['west','central','north','east'].map(x=>readFile('core/seo-guides-'+x+'.txt','utf8')));
const ui=await readFile('core/seo-guide-ui.txt','utf8'),locales=JSON.parse(await readFile('core/public-locales.json','utf8')),market=JSON.parse(await readFile('core/local-market-copy.json','utf8'));
const engine=pgiCreateGuideEngine(pgiParseGuideData(texts,ui,locales,market));
for(const [file,lang] of [['index.html','fr'],['portal.html','fr'],['developers.html','fr']]){
 const p=join('dist',file),html=await readFile(p,'utf8');await writeFile(p,engine.decorate(html,lang,market[lang].defaultCountry,'/'));
}
for(const entry of await readdir('dist',{withFileTypes:true})){
 if(!entry.isDirectory()||!/^([a-z]{2})(?:-([a-z]{2}))?$/.test(entry.name))continue;
 const [lang,c]=entry.name.split('-');if(!market[lang])continue;
 const p=join('dist',entry.name,'index.html'),html=await readFile(p,'utf8');await writeFile(p,engine.decorate(html,lang,c?c.toUpperCase():market[lang].defaultCountry,'/'+entry.name+'/'));
}
for(const path of engine.allPaths()){const match=engine.match(path);if(!match)throw Error('guide_path_invalid');const folder=join('dist',path.slice(1));await mkdir(folder,{recursive:true});await writeFile(join(folder,'index.html'),engine.render(match.l,match.i));}
const sitemap=await readFile('dist/sitemap.xml','utf8');await writeFile('dist/sitemap.xml',sitemap.replace('<url><loc>https://pgi-estate.com/developers.html</loc></url>','').replace('</urlset>',engine.allPaths().map(path=>'<url><loc>https://pgi-estate.com'+path+'</loc></url>').join('')+'</urlset>'));
console.log('Added '+engine.allPaths().length+' localized editorial URLs and floating listing link.');
