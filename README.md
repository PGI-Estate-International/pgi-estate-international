# PGI Estate International — aperçu 0.1

Aperçu de développement de la plateforme internationale. Toutes les annonces et illustrations sont des exemples issus de la maquette approuvée ; aucun bien réel, aucun paiement, aucune publication ni collecte de coordonnées. Le référentiel complet et le logo original sont conservés dans le dossier documentaire privé du projet.

## État
- Accueil responsive, recherche sur catalogue fictif, filtres, favoris et brouillon local.
- Interface française, anglaise et italienne ; sélection indépendante de la langue de chaque fiche de démonstration ; prix d'origine conservés. Pas de conversion de devise inventée.
- Pays et territoires extensibles ; activation commerciale par marché non réalisée.
- Comptes réels, photos à l'envoi, publication, messagerie, traduction automatique, alertes envoyées, cockpit, Stripe, comptabilité, API/MCP, hébergement commercial, domaine, e-mails professionnels : à développer ou connecter.

## Démarrage local
Servir ce dossier avec un serveur HTTP statique. Aucune dépendance externe ni secret requis. L'aperçu est non indexable par balise robots ; ce n'est pas une protection d'accès. Ne pas utiliser GitHub Pages comme hébergement commercial.

## v0.2 — business foundation and workspace preview

`workspace.html` is a public **local-only demo**, not an authenticated account or an administrative dashboard. It reads preview drafts, favourites and alert criteria from the current browser. No real metrics, billing or messaging. The nine cockpit modules are placeholders with explicit unavailable-data states.

`migrations/0001.sql` is an initial SQLite-compatible schema, not a deployed database. `core/catalog.mjs` contains pure input validation, parameterised catalog search and fail-closed draft transitions; future server adapters must independently authenticate actors and obtain tenant roles from trusted storage. Market activation, publication entitlements, authentication, payment webhook verification, migration execution, D1 compatibility, real-world QA and integrations are still outstanding. Do not serve private data or accept payments from this demo. All markets start disabled.

Run local core tests with Node 22+: `node --test core/catalog.test.mjs` (uses the built-in experimental SQLite test driver). No paid services or API credentials are required.
