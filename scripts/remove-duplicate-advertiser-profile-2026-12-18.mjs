// Advertiser type remains required on each listing. Preserve profile data and API.
export const patches=[
  [
    "const prefBox=e('div',undefined,'pgi-advertiser-profile-box');p.append(prefBox);const loadProfile=()=>{prefBox.replaceChildren(e('p',pgiPhotoWords().load,'live-muted'));void pgiAdvertiserProfilePanel().then(form=>{if(prefBox.isConnected)prefBox.replaceChildren(form)}).catch(()=>{if(prefBox.isConnected)prefBox.replaceChildren(e('p',t('serverError'),'live-muted'),button(pgiAccountText()[3],loadProfile,'outline'))})};loadProfile();",
    ""
  ]
];
