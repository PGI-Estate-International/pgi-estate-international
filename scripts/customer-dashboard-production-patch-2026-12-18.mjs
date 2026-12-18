// Patch against the deployed Worker/portal asset, not the older GitHub portal.js snapshot.
// This restores the exact targeted change only; caller must preserve all existing bindings and verify active deployment.
export const portalReplacements=[
  [
    "void customerRequest('/customer-cart').then(c=>pgiCartBadge(c.count)).catch(()=>{});",
    "void customerRequest('/customer-cart/count').then(c=>{if(p.isConnected&&current==='account')pgiCartBadge(c.count)}).catch(()=>{});"
  ],
  [
    "void pgiAdvertiserProfilePanel().then(form=>{if(prefBox.isConnected)prefBox.append(form)}).catch(()=>{});",
    "const loadProfile=()=>{prefBox.replaceChildren(e('p',pgiPhotoWords().load,'live-muted'));void pgiAdvertiserProfilePanel().then(form=>{if(prefBox.isConnected)prefBox.replaceChildren(form)}).catch(()=>{if(prefBox.isConnected)prefBox.replaceChildren(e('p',t('serverError'),'live-muted'),button(pgiAccountText()[3],loadProfile,'outline'))})};loadProfile();"
  ],
  [
    "root.append(p);const quoteId=new URLSearchParams(location.search).get('photo_quote');",
    "root.append(p);const progress=e('p',pgiPhotoWords().load,'live-muted');progress.setAttribute('role','status');p.append(progress);const overviewPromise=customerRequest('/customer-overview?state='+encodeURIComponent(pgiClientState)+'&page='+pgiClientPage).then(value=>({value}),error=>({error}));const quoteId=new URLSearchParams(location.search).get('photo_quote');"
  ],
  [
    "let list;try{list=await customerRequest('/customer-overview?state='+encodeURIComponent(pgiClientState)+'&page='+pgiClientPage)}catch{if(p.isConnected){p.append",
    "let list;try{const result=await overviewPromise;if(result.error)throw result.error;list=result.value}catch{if(p.isConnected){progress.remove();p.append"
  ],
  [
    "if(current!==\"account\"||!p.isConnected)return;const metrics=",
    "if(current!==\"account\"||!p.isConnected)return;progress.remove();const metrics="
  ]
];
export const edgeReplacements=[
  [
    "if(p==='/customer-auth/session'&&m==='GET'){const s=await pgiSession(request);",
    "if(p==='/customer-auth/session'&&m==='GET'){if(!pgiCookie(request))return pgiJson({user:null});const s=await pgiSession(request);"
  ]
];
export function applyReplacements(source, replacements){for(const [before,after] of replacements){if(source.split(before).length!==2)throw new Error('Unexpected base version');source=source.replace(before,after)}return source;}
