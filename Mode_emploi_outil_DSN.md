# Outil de lecture des DSN : mode d'emploi

**Version 1.10 bêta, janvier 2027.** L'outil lit les DSN mensuelles au format texte et prépare le travail d'audit. Il produit deux fichiers :

- **Tests_DSN_<code>.xlsx** : les résultats détaillés, un onglet par test.
- **Kit_<code>_prerempli.xlsx** : une copie du kit d'audit social v2.1 (paramètres 2027), avec les onglets Entités, Contrôles, Constats et Détail constats déjà remplis.

Les DSN d'origine ne sont jamais modifiées : elles sont seulement lues.

## Le plus simple : la page Lecture_DSN_audit_social.html

1. Double-cliquer sur `Lecture_DSN_audit_social.html` (`index.html` dans ce dépôt) : elle s'ouvre dans Chrome ou Edge. Rien à installer.
2. Glisser le dossier des DSN dans le cadre (un sous-dossier par société), ou cliquer sur « Choisir un dossier ».
3. Saisir le code client et, si besoin, le contingent, puis cliquer sur « Analyser les DSN ».
4. Télécharger le kit prérempli et le classeur de tests.

Le traitement se fait entièrement dans le navigateur : les fichiers ne sont envoyés à aucun serveur et la page fonctionne sans connexion. Le kit v2.1 est intégré à la page ; « Utiliser un autre kit » permet d'en choisir une autre version. Les résultats sont identiques à ceux du script Python. Si les fichiers sont choisis un par un et non par dossier, le code de la société est tiré du début du nom de fichier (PRO_202601.txt devient PRO).

### Onglet « Fin de carrière » (en test, v1.4)

Après l'analyse, l'onglet « Fin de carrière » évalue les indemnités de départ à la retraite des CDI présents à la fin du dernier mois déclaré (unités de crédit projetées, ANC 2013-02 / IAS 19). Régler les hypothèses (date d'évaluation, mode de départ, âges, taux, progression, charges, rotation, attribution linéaire ou IFRIC) : le calcul se met à jour aussitôt. « Reprendre les taux observés » applique la rotation constatée dans les DSN. Les boutons « Rapport PDF » et « Classeur Excel » produisent les fichiers dans le navigateur. Barèmes conventionnels intégrés pour les IDCC 0016, 0573 et 1405 : à vérifier sur Légifrance.

### Onglet « Contre-calcul » (en test, v1.6)

Après l'analyse, l'onglet « Contre-calcul » signale les cotisations incohérentes : montant différent d'assiette × taux, bordereau Urssaf différent de la somme des salariés, base plafonnée qui ne respecte pas le plafond, taux maladie, FNAL, CFP ou versement mobilité inattendu. Commencer par les « erreurs certaines », puis les points « à vérifier ». Le tableau « Par logiciel émetteur » aide à distinguer un défaut de paramétrage d'une erreur isolée. « Ce qui n'a pas pu être contrôlé » liste les données manquantes. Déposer les DSN depuis janvier : sans elles, une régularisation progressive du plafond ne peut pas être suivie. Le bouton « Classeur des écarts » produit le fichier Excel dans le navigateur.

### Indicateurs RH (en supplément, v1.5)

Sous les contrôles d'audit, trois options sont à cocher. Elles sont désactivées par défaut et ne modifient pas le kit prérempli :

- **Effectifs et mouvements** : effectif et ETP en fin de mois, entrées, sorties, turnover et départs de CDI ramenés à 12 mois, répartitions par sexe, catégorie, âge, ancienneté et contrat, pyramide des âges, motifs de sortie. Blocs 30, 40, 62 et 86.
- **Absentéisme** : arrêts par motif (bloc 60, dédoublonnés d'un mois à l'autre), jours calendaires, arrêts courts et longs, taux maladie et taux d'absentéisme (maladie, AT, MP et trajet), activité partielle et autres suspensions (bloc 65).
- **Cohérence de la DSN** : contrat qui disparaît sans fin déclarée, contrat déclaré après sa fin, NIR absent ou provisoire, sexe et NIR discordants, date de naissance, code PCS-ESE, arrêt interrompu sans date de reprise, mois manquant, plusieurs taux AT dans un établissement.

Les résultats s'affichent dans la carte « Indicateurs RH » et dans les onglets « RH » et « Cohérence DSN » du classeur de tests. Ce bloc n'existe que dans la page, pas dans le script Python.

Pour les développeurs : la logique se trouve dans `src/lecture_dsn_core.js`, `src/lecture_dsn_ifc.js` et `src/lecture_dsn_cotis.js`, et la mise en page dans `src/page.html` ; `build.py` assemble `index.html`. La page finale est assemblée avec JSZip 3.10.1, ExcelJS 4.4.0, jsPDF 2.5.2, jsPDF-AutoTable 3.8.4 et le kit v2.1.

## Le script Python (variante en ligne de commande)

### Installation sur Windows (une seule fois)

1. Installer Python 3, depuis python.org ou le Microsoft Store. Pendant l'installation, cocher « Add Python to PATH ».
2. Ouvrir l'Invite de commandes et taper : `pip install openpyxl`
3. Copier `dsn_audit.py` dans un dossier de travail, par exemple `Documents\Outils audit`.

### Lancer l'outil

```
python "Documents\Outils audit\dsn_audit.py" "Documents\Dossier client\DSN" --kit "Kit_audit_social_v2.1.xlsx" --sortie "Documents\Dossier client\Resultats" --code CLIENT-001
```

| Option | Rôle |
|---|---|
| dossier (1er argument) | Dossier des DSN (.txt, .dsn ou .edi). Les sous-dossiers sont lus aussi : prévoir un sous-dossier par société, car son nom devient le code de la société. |
| `--kit` | Chemin du kit v2.1 à préremplir. Le fichier d'origine n'est pas modifié : l'outil en fait une copie. |
| `--sortie` | Dossier où écrire les résultats. Par défaut, le dossier courant. |
| `--code` | Code du client. Ne jamais y mettre le nom en clair. |
| `--contingent` | Contingent annuel d'heures supplémentaires, 220 par défaut. À adapter si un accord prévoit un autre contingent. |
| `--nominatif` | Ajoute les noms et prénoms. Réservé au dossier de travail interne : ne jamais diffuser ce fichier. |

Les doublons, c'est-à-dire les fichiers identiques, sont écartés automatiquement. Les fichiers qui ne sont pas des DSN sont ignorés. Les deux cas sont listés dans l'onglet Fichiers.

## Tests réalisés

| Contrôle du kit | Test | Rubriques DSN |
|---|---|---|
| C312 | Cumul des heures supplémentaires par salarié et par année civile, projection sur 12 mois, dépassement du contingent, chiffrage de la contrepartie en repos | 51.011 = 017 (heures en 51.012, montant en 51.013) ; 036 compté à part (norme 2027) |
| C304 / C305 | CDD : motif, durée de plus de 18 mois, poursuite après la fin prévue, carence entre deux CDD de même motif | 40.007, 40.010, 40.021, 62 |
| C306 | Temps partiel sous 24 h par semaine (104 h par mois), alternance exclue | 40.011, 40.013, 40.014 |
| C204 | Salariés mineurs | 30.006 |
| C317 | Même salarié déclaré par plusieurs sociétés le même mois | 30.001 |
| C419 | Taux FNAL, CFP et VM déclarés, comparés à l'effectif | Bloc 23 (CTP 236, 332, 971, 959, 900) |
| C420 | Qualité de la DSN : classification conventionnelle absente | 40.041 |
| C418 | Bruts et versements par mois, à rapprocher du journal de paie | 51.001, bloc 20 |
| C501 à C511 | Liste des fins de contrat avec leur motif | 62.001, 62.002 |

## DSN 2026 et 2027

- L'outil lit les normes P26V01 et P27V01, et un même dossier peut couvrir les deux années. Le contingent d'heures supplémentaires se compare année par année.
- Le code APE n'est plus déclaré à partir de janvier 2027. L'outil reprend celui des DSN antérieures quand elles sont déposées ; sinon, relevez-le sur sirene.gouv.fr (nomenclature NAF 2025).
- Le type 036 (heures aléatoires exclues d'un dispositif de réduction ou d'exonération) est affiché dans sa propre colonne et n'est pas ajouté au cumul : vérifiez sur les bulletins s'il est déjà compris dans le type 017.
- Le bloc 75 « Aménagement du temps de travail », nouveau en 2027, n'est pas exploité : les ETP des salariés concernés peuvent être surestimés.

## Limites à garder en tête

- **Effectif.** L'outil compte les salariés présents en fin de mois, mandataires exclus. Ce n'est pas l'effectif moyen au sens de la sécurité sociale. Le gel des seuils doit être renseigné à la main dans l'onglet Entités (colonnes F à K). Tant qu'il ne l'est pas, la cohérence affiche « Seuils à vérifier ».
- **Taux de base des heures supplémentaires.** Il est estimé à partir du montant payé divisé par 1,25. Le chiffrage du dépassement reste donc une estimation.
- **Minimum conventionnel (SMIC et minima).** Il n'est pas testé, car le salaire de base déclaré est réduit par les absences. Ce test se fait sur les bulletins.
- **Codes de sortie 62.002.** Certains codes n'ont pas encore de libellé dans l'outil. Ils apparaissent comme « Voir nomenclature ».
- **Alertes.** Une alerte n'est pas un constat. Chaque ligne se confirme sur pièces avant d'être reprise dans l'onglet Constats.
