// Preserve cart items, currency, notices and payment logic.
export const portalPatches=[
  [
    "async function pgiCartScreen(initial=null,track=true){if(!customerUser)",
    "async function pgiCartScreen(initial=null,track=true,notice=''){if(new URL(location.href).searchParams.get('view')!=='cart'){if(notice)try{sessionStorage.setItem('pgi-cart-notice-once',notice)}catch{}location.assign(pgiCartHref());return}if(!customerUser)"
  ],
  [
    "actions.append(account);box.append(actions)}\nfunction pgiCartAccountAdd",
    "actions.append(account);box.append(actions);try{const pending=notice||sessionStorage.getItem('pgi-cart-notice-once');sessionStorage.removeItem('pgi-cart-notice-once');if(pending)say(pending)}catch{if(notice)say(notice)}}\nfunction pgiCartAccountAdd"
  ],
  [
    "await pgiCartScreen(c);say(pgiCartText().added)",
    "await pgiCartScreen(c,true,pgiCartText().added)"
  ],
  [
    "await pgiCartScreen(c);say(photoFailures?pgiPhotoWords().bad:!renewalSaved?pgiRenewalWords()[4]:pgiCartText().saved)",
    "await pgiCartScreen(c,true,photoFailures?pgiPhotoWords().bad:!renewalSaved?pgiRenewalWords()[4]:pgiCartText().saved)"
  ]
];
export const workerPatches=[
  [
    ".pgi-referral-section,.pgi-guide-footer,.pgi-route-intro a,.pgi-referral-privacy",
    ".pgi-referral-section,.pgi-guide-footer,footer,.pgi-route-intro a,.pgi-referral-privacy"
  ],
  [
    "(view==='account'?'20261218-accountchrome1':'20261218-cartcurrency60')",
    "(view==='account'?'20261218-accountchrome1':view==='cart'?'20261218-cartlayout61':'20261218-cartcurrency60')"
  ]
];
