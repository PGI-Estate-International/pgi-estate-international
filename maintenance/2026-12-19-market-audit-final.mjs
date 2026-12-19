// Targeted public UI string replacements applied to the production Worker.
export const SERVER_REPLACEMENTS = [
  [
    "Le barème prévisionnel en euros figure ci-dessous. Il n'est pas encore commercialisé. ",
    "",
    1
  ],
  [
    "The proposed euro price schedule below is not yet commercially active. ",
    "",
    1
  ],
  [
    "link(cataloguePath(l),destCopy[2],'pgi-text-link')",
    "link(cataloguePath(l)+'?country=all',destCopy[2],'pgi-text-link')",
    1
  ],
  [
    "<a class=\"pgi-destination pgi-destination-all\" href=\"'+e(cataloguePath(l))+'\">",
    "<a class=\"pgi-destination pgi-destination-all\" href=\"'+e(cataloguePath(l)+'?country=all')+'\">",
    1
  ]
];
