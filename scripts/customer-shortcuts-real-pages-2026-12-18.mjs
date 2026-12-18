// Existing public routes preserve canonical layout and footer. No new pages or API changes.
export const patches=[
  [
    "actions.append(button(t(\"post\"),()=>customerDraft(),\"gold\"),button(pgiCartName(),()=>pgiCartScreen(),\"outline\"));",
    "const publishLink=e(\"a\",t(\"post\"),\"gold\"),cartLink=e(\"a\",pgiCartName(),\"outline\");publishLink.href=pageHref(\"publish\");cartLink.href=pgiCartHref();actions.append(publishLink,cartLink);"
  ]
];
export const workerPatches=[["20261218-accountchrome2","20261218-accountchrome3"]];
