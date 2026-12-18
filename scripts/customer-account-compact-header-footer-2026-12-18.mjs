// Targeted changes to Worker decoration and portal.css. No data or API changes.
export const patches=[
  [
    "'<body class=\"pgi-route-customer\">'",
    "'<body class=\"pgi-route-customer'+(view==='account'?' pgi-account-route':'')+'\">'"
  ],
  [
    "if(!pub)out=out.replace(/<section class=\"pgi-guide-footer\"[\\s\\S]*?<\\/section>/g,'');",
    "if(!pub&&view!=='account')out=out.replace(/<section class=\"pgi-guide-footer\"[\\s\\S]*?<\\/section>/g,'');"
  ],
  [
    "(_,prefix)=>prefix+'20261218-cartcurrency60'",
    "(_,prefix)=>prefix+(view==='account'?'20261218-accountchrome1':'20261218-cartcurrency60')"
  ]
];
export const css="\n/* Private account: compact brand, no duplicated public masthead. Shared footer is retained. */\n:is(body.pgi-account-route,body:has(.pgi-account-dashboard)) .live-header.pgi-home-header{display:flex!important;flex-direction:column;justify-content:center;align-items:center;gap:0!important;grid-template:none!important;min-height:0!important;height:auto!important;padding:8px 12px 4px!important;position:relative;}\n:is(body.pgi-account-route,body:has(.pgi-account-dashboard)) .live-header.pgi-home-header>:not(.brand){display:none!important;}\n:is(body.pgi-account-route,body:has(.pgi-account-dashboard)) .live-header.pgi-home-header>.brand{display:flex!important;position:relative!important;inset:auto!important;flex-direction:column;justify-content:center;align-items:center;gap:0!important;width:auto!important;max-width:100%;margin:0 auto!important;padding:0!important;}\n:is(body.pgi-account-route,body:has(.pgi-account-dashboard)) .live-header.pgi-home-header>.brand>img{width:104px!important;max-width:104px!important;height:auto!important;}\n:is(body.pgi-account-route,body:has(.pgi-account-dashboard)) .live-header.pgi-home-header>.brand>.pgi-country-under-logo{position:static!important;margin:0!important;font-size:12px!important;line-height:1.2;color:#6b5945;}\n:is(body.pgi-account-route,body:has(.pgi-account-dashboard)) .pgi-listing-bubble{display:none!important;}\n:is(body.pgi-account-route,body:has(.pgi-account-dashboard)) .live-main{padding-top:8px!important;padding-bottom:24px!important;}\n:is(body.pgi-account-route,body:has(.pgi-account-dashboard)) .live-main #page>.live-title{margin-top:8px!important;}\n";
