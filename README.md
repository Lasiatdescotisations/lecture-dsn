# Lecture DSN : contrôles d'audit social et paie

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

Chaque contrôle peut être exclu de l'analyse. Les paramètres utilisés sont reportés dans le classeur produit.

## Confidentialité

Les salariés sont désignés par un identifiant de 4 caractères tiré du NIR (empreinte SHA-1 non réversible), avec ou sans initiales. Ne publiez jamais de DSN réelles dans ce dépôt.

## Limites

- Pas de contrôle des minima conventionnels ni du SMIC : le salaire de base déclaré est réduit par les absences.
- Le gel des seuils d'effectif sur 5 ans n'est pas connu de l'outil : les écarts de taux sont des pistes.
- L'effectif retenu est le nombre de salariés en fin de mois, hors mandataires.
- Une alerte n'est pas un constat : chaque point se vérifie sur pièces.

## Construire la page

```
npm install jszip@3.10.1 exceljs@4.4.0
python build.py            # sans kit
python build.py --kit mon_kit.xlsx
```

Le moteur (`src/lecture_dsn_core.js`) fonctionne aussi sous Node.js pour les tests.

## Composants tiers

Voir `NOTICE.md`.

## Licence

MIT, voir `LICENSE`. Outil fourni sans garantie : les résultats sont des pistes de contrôle, pas un avis juridique.
