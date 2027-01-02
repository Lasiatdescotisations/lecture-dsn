# Lecture DSN : contrôles d'audit social et paie (bêta)

Une page web autonome qui lit les DSN mensuelles (format texte) et réalise des contrôles d'audit social et paie sur la totalité des salariés. **Le traitement se fait entièrement dans le navigateur** : aucun fichier n'est envoyé, et la page fonctionne hors connexion.

## Utilisation

1. Ouvrir `index.html` dans un navigateur récent (Chrome, Edge, Firefox), en ligne ou en local.
2. Glisser le dossier des DSN dans le cadre (un sous-dossier par société).
3. Choisir les contrôles à inclure et, dans l'onglet Paramètres, ajuster les seuils.
4. Télécharger le classeur de tests (et le kit prérempli si un kit a été fourni).

## Contrôles

| Contrôle | Ce qui est testé | Paramètres |
|---|---|---|
| Heures supplémentaires | Cumul annuel par salarié, dépassement et projection | Contingent, majoration |
| CDD | Durée maximale, motif, poursuite après le terme, carence | Durée, fraction de carence, tolérance |
| Temps partiel | Durée sous le minimum, hors alternance | Heures par semaine |
| Mineurs | Salariés de moins de 18 ans | |
| Plusieurs sociétés | Même salarié déclaré par deux sociétés le même mois | |
| Taux URSSAF | FNAL, CFP, versement mobilité comparés à l'effectif | Seuils |
| Qualité DSN | Classification, motifs et dates manquants | |
| Fins de contrat | Liste et motif des sorties | |
| Totaux mensuels | Brut et versements par établissement | |
| Postes et minima | Emploi, statut, classification et base ramenée au temps plein par poste, avec lien vers la convention (fiche du Code du travail numérique, Légifrance) ; minimum à saisir dans le classeur, écart calculé | |

### Indicateurs RH (en supplément, désactivés par défaut)

| Option | Contenu | Blocs DSN |
|---|---|---|
| Effectifs et mouvements | Effectif et ETP, entrées, sorties, turnover, répartitions, pyramide des âges, motifs de sortie | 30, 40, 62, 86 |
| Absentéisme | Arrêts par motif, jours, taux d'absentéisme, activité partielle et autres suspensions | 60, 65 |
| Cohérence de la DSN | Contrats sans fin déclarée ou déclarés après leur fin, NIR, PCS-ESE, arrêts sans reprise, mois manquants, taux AT | 30, 40, 60, 62 |

Chaque contrôle peut être exclu de l'analyse. Les paramètres utilisés sont reportés dans le classeur produit.

## Indemnités de fin de carrière (module en test)

L'onglet « Fin de carrière » évalue l'engagement d'indemnités de départ à la retraite des salariés en CDI présents à la fin du dernier mois déclaré, par la méthode des unités de crédit projetées (recommandation ANC 2013-02, IAS 19).

- Données tirées des DSN : date de naissance, sexe, ancienneté (début de contrat, ou ancienneté dans l'entreprise du bloc 86 si elle est plus longue), statut, IDCC, salaires bruts.
- Hypothèses réglables : date d'évaluation, départ volontaire ou mise à la retraite, âges de départ, taux d'actualisation, progression des salaires, charges, rotation par tranche d'âge (avec le taux observé dans les DSN), mortalité (table Insee 2023-2025), attribution linéaire ou selon la décision IFRIC de 2021.
- Barème légal, ou barème conventionnel s'il est plus favorable pour les IDCC 0016, 0573 et 1405. Ces barèmes ont été vérifiés sur Légifrance le 2 janvier 2027 ; les clauses particulières ne sont pas reprises.
- Sorties : détail par salarié, total par société et par catégorie, sensibilité au taux et à la progression des salaires, rapport PDF et classeur Excel générés dans le navigateur.

## Contre-calcul des cotisations (module en test)

L'onglet « Contre-calcul » confronte la DSN à elle-même, salarié par salarié, puis regroupe les écarts par logiciel émetteur. Le recalcul indépendant avec modele-social (Urssaf) viendra dans un second temps.

| Contrôle | Ce qui est comparé | Rubriques |
|---|---|---|
| Assiette × taux | Montant déclaré et assiette × taux, pour chaque cotisation qui porte les trois données | 81.003, .004, .007 |
| Bordereau | Somme des lignes individuelles et lignes du bordereau : bases 02 et 03, réduction générale, versement mobilité par commune, FNAL, chômage, AGS, CFP, dialogue social, taxe d'apprentissage, CSG | 22, 23, 78, 81 |
| Plafonnement | Base plafonnée et plafond réduit aux jours d'emploi, au mois ou en régularisation progressive ; temps partiel selon le choix déclaré | 78 (02, 03), 53 (unité 40), 40.012, .013, .084 |
| Taux | Maladie (075 + 907) comparée au taux de l'année ; FNAL et CFP comparés aux taux légaux, au bordereau et à l'effectif ; versement mobilité comparé au taux du CTP 900 | 81.007, 23.003 |

- Deux niveaux : « erreur certaine » et « à vérifier ». Une donnée absente donne « non contrôlé », jamais zéro.
- Les cotisations Agirc-Arrco, la prévoyance, les réductions et les exonérations sont hors du contrôle assiette × taux : la norme n'y demande pas de taux, et des logiciels y écrivent 0.00.
- Les régularisations de périodes antérieures et les déclarations remplacées sont écartées et comptées. Un fichier qui contient plusieurs déclarations est écarté de ce module.
- Plafonds et taux maladie patronal intégrés : 2024 à 2027 (4 075 € par mois et 12,93 % en 2027).

### Tests et DSN fictives

```
node outils/generer_dsn_fictives.js DOSSIER                  # 3 sociétés, 3 mois, 11 erreurs injectées
node outils/generer_dsn_fictives.js DOSSIER --sans-erreurs
node --test tests/*.test.js
```

Le générateur ne contient que des données inventées. Ses fichiers ne sont pas des DSN déposables, et le montant de réduction générale y est une valeur de remplissage.

## Taxe sur les salaires (module en test)

L'onglet « Taxe sur les salaires » recalcule la taxe à partir des DSN dont la paie est versée dans l'année civile, puis prépare les lignes du formulaire 2502-SD.

- Périodes : année (2502-SD), trimestre ou mois (relevé 2501-SD), avec les seules DSN déposées. Taux majorés mois par mois, ou en cumul depuis janvier.
- Base : base CSG de chaque salarié (bloc 78, code 04), plus la réduction de 1,75 % réintégrée dans la limite de 4 plafonds. Comparaison avec la base déclarée (bloc 79, code 91) et la déclaration annuelle (bloc 44, codes 009, 010, 015, 016).
- Réglages : rapport d'assujettissement saisi ou calculé sur les recettes, abattement de l'article 1679 A, apprentis, acomptes, seuils.
- Une coche par salarié pour l'exclure, et un ajustement de sa base. Ces choix ne sont pas enregistrés.
- Sorties : classeur Excel en formules (lignes du 2502-SD, paramètres, salariés, détail mensuel, contrôles) et PDF des lignes. Le PDF n'est pas l'imprimé officiel.
- Barèmes intégrés : salaires 2024 à 2027. Ceux de 2027 sont calculés d'après la loi de finances, à relire sur le BOFiP. Non traités : secteurs d'activité distincts, exonérations propres à certains employeurs.

`node outils/generer_dsn_ts.js DOSSIER` écrit une année fictive de DSN pour essayer le module.

## Variante en ligne de commande

`dsn_audit.py` réalise les mêmes contrôles d'audit en Python (sans le bloc Indicateurs RH ni les modules IFC et Contre-calcul) : `pip install openpyxl`, puis `python dsn_audit.py DOSSIER_DSN --kit Kit_audit_social_v2.1.xlsx --code CLIENT-001`. Le mode d'emploi complet est dans [Mode_emploi_outil_DSN.md](Mode_emploi_outil_DSN.md).

## Confidentialité

Les salariés sont désignés par un identifiant de 4 caractères tiré du NIR (empreinte SHA-1 non réversible), avec ou sans initiales. Ne publiez jamais de DSN réelles dans ce dépôt.

## Limites

- Pas de contrôle des minima conventionnels ni du SMIC : le salaire de base déclaré est réduit par les absences.
- Le gel des seuils d'effectif sur 5 ans n'est pas connu de l'outil : les écarts de taux sont des pistes.
- L'effectif retenu est le nombre de salariés en fin de mois, hors mandataires.
- Une alerte n'est pas un constat : chaque point se vérifie sur pièces.

## Construire la page

```
npm install jszip@3.10.1 exceljs@4.4.0 jspdf@2.5.2 jspdf-autotable@3.8.4
python build.py            # sans kit
python build.py --kit mon_kit.xlsx
```

Les moteurs (`src/lecture_dsn_core.js`, `src/lecture_dsn_ifc.js`, `src/lecture_dsn_cotis.js`, `src/lecture_dsn_ts.js`) fonctionnent aussi sous Node.js pour les tests.

## Composants tiers

Voir `NOTICE.md`.

## Licence

MIT, voir `LICENSE`. Outil fourni sans garantie : les résultats sont des pistes de contrôle, pas un avis juridique.
