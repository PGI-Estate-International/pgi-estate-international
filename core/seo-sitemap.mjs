// Sitemap generation only: no HTML or visual changes.
const BASE='https://pgi-estate.com';
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[c]);
export function localizedSitemap({languages,guidePaths,matchGuide}){
 const seen=new Set(), groups=new Map();
 const home=languages.map(lang=>({lang,path:'/'+lang+'/'}));
 home.push({lang:'x-default',path:'/'});
 groups.set('home',home);
 for(const path of guidePaths){
  const m=matchGuide(path);
  if(!m||m.canonical!==path||!languages.includes(m.l))throw Error('invalid_guide_path');
  const key='guide:'+m.i;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push({lang:m.l,path});
 }
 let xml='<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">';
 for(const group of groups.values()){
  const fallback=group.find(x=>x.lang==='x-default')||group.find(x=>x.lang==='en');
  const variants=fallback&&fallback.lang!=='x-default'?[...group,{lang:'x-default',path:fallback.path}]:group;
  if(new Set(variants.map(x=>x.lang)).size!==variants.length)throw Error('duplicate_hreflang');
  const alternates=variants.map(x=>'<xhtml:link rel="alternate" hreflang="'+esc(x.lang)+'" href="'+esc(BASE+x.path)+'"/>').join('');
  for(const x of group){if(seen.has(x.path))throw Error('duplicate_sitemap_url');seen.add(x.path);xml+='<url><loc>'+esc(BASE+x.path)+'</loc>'+alternates+'</url>'}
 }
 return xml+'<url><loc>'+BASE+'/developers.html</loc></url></urlset>';
}
