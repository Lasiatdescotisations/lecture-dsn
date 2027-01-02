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

## Variante en ligne de commande

`dsn_audit.py` réalise les mêmes contrôles d'audit en Python (sans le bloc Indicateurs RH ni le module IFC) : `pip install openpyxl`, puis `python dsn_audit.py DOSSIER_DSN --kit Kit_audit_social_v2.1.xlsx --code CLIENT-001`. Le mode d'emploi complet est dans [Mode_emploi_outil_DSN.md](Mode_emploi_outil_DSN.md).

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

Les moteurs (`src/lecture_dsn_core.js`, `src/lecture_dsn_ifc.js`) fonctionnent aussi sous Node.js pour les tests.

## Composants tiers

Voir `NOTICE.md`.

## Licence

MIT, voir `LICENSE`. Outil fourni sans garantie : les résultats sont des pistes de contrôle, pas un avis juridique.
