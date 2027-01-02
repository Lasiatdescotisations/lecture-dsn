#!/usr/bin/env node
/* Générateur de 12 DSN mensuelles FICTIVES (2026) pour tester la taxe sur les salaires.
   Usage : node outils/generer_dsn_ts.js DOSSIER
   Tout est inventé (SIREN en 999, NIR inexistants). Ces fichiers ne sont pas des DSN déposables. */
"use strict";
const p2 = n => String(n).padStart(2, "0"), r2 = x => Math.round((x + 1e-9) * 100) / 100, eur = x => r2(x).toFixed(2);
const PLAFONDS = {2026: 4005, 2027: 4075};
/* brut mensuel ; patronal = prévoyance patronale soumise à CSG ; de, a = premier et dernier mois payés ; disp = dispositif (40.008) */
const SALARIES = [
  {id: "T01", brut: 2000, patronal: 20}, {id: "T02", brut: 20000, patronal: 150}, {id: "T03", brut: 700}, {id: "T04", brut: 3000, de: 7},
  {id: "T05", brut: 1000, disp: "65"}, {id: "T06", brut: 1900, disp: "41"}, {id: "T07", brut: 2500, sansCsg: true}, {id: "T08", brut: 2100, nic: "00022"}];
const ETAB = {"00014": "69003", "00022": "97110"};
/* annee = 2026 par défaut ; decalage = paie du mois versée le mois suivant ; erreur91 = base de taxe déclarée égale à la base CSG (1,75 % oublié) ; bloc44 = déclaration annuelle en décembre */
function generer({annee: ANNEE = 2026, decalage = false, erreur91 = false, bloc44 = null, mois = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], salaries = SALARIES} = {}) {
  const jours = m => new Date(Date.UTC(ANNEE, m, 0)).getUTCDate(), dt = (j, m) => p2(j) + p2(m) + ANNEE, PMSS = PLAFONDS[ANNEE] || PLAFONDS[2027];
  const out = [];
  for (const m of mois) for (const nic of Object.keys(ETAB)) {
    const ss = salaries.filter(s => (s.nic || "00014") === nic && m >= (s.de || 1) && m <= (s.a || 12)); if (!ss.length) continue;
    const R = [], add = (k, v) => R.push(`${k},'${v}'`);
    add("S10.G00.00.001", "PaieFictive"); add("S10.G00.00.006", `P${String(ANNEE).slice(2)}V01`);
    add("S20.G00.05.001", "01"); add("S20.G00.05.002", "01"); add("S20.G00.05.003", "11"); add("S20.G00.05.004", m); add("S20.G00.05.005", dt(1, m)); add("S20.G00.05.007", dt(jours(m), m));
    add("S21.G00.06.001", "999000004"); add("S21.G00.06.002", "00014"); add("S21.G00.06.005", "69003"); add("S21.G00.11.001", nic); add("S21.G00.11.004", ETAB[nic]);
    if (bloc44 && m === 12 && nic === "00014") for (const [c, v] of bloc44) { add("S21.G00.44.001", c); if (v !== undefined) add("S21.G00.44.002", eur(v)); add("S21.G00.44.003", ANNEE); }
    for (const s of ss) {
      const k = SALARIES.findIndex(x => x.id === s.id), pay = decalage ? (m === 12 ? `0501${ANNEE + 1}` : dt(5, m + 1)) : dt(jours(m), m);
      add("S21.G00.30.001", `${1 + k % 2}8${k % 10}0199999${String(401 + k)}`); add("S21.G00.30.002", "FICTIF"); add("S21.G00.30.004", "Salarie " + s.id); add("S21.G00.30.006", "15011980");
      add("S21.G00.40.001", s.de ? dt(1, s.de) : "01092021"); add("S21.G00.40.002", "06"); add("S21.G00.40.006", "Emploi fictif"); add("S21.G00.40.007", "01"); add("S21.G00.40.008", s.disp || "99"); add("S21.G00.40.009", s.id);
      add("S21.G00.50.001", pay); add("S21.G00.50.002", eur(s.brut * 0.8));
      const base = (c, v) => { add("S21.G00.78.001", c); add("S21.G00.78.002", dt(1, m)); add("S21.G00.78.003", dt(jours(m), m)); add("S21.G00.78.004", eur(v)); };
      const abat = Math.min(s.brut, 4 * PMSS) * 0.0175, csg = s.brut - abat + (s.patronal || 0);
      base("03", s.brut);
      if (!s.sansCsg && s.disp !== "65") { base("04", csg); if (erreur91) { add("S21.G00.79.001", "91"); add("S21.G00.79.004", eur(csg)); } }
    }
    R.push(`S90.G00.90.001,'${R.length + 2}'`, "S90.G00.90.002,'1'");
    out.push({path: `DELTA/DELTA_${nic}_${ANNEE}${p2(m)}.txt`, texte: R.join("\r\n") + "\r\n"});
  }
  return out;
}
module.exports = {generer, SALARIES};
if (require.main === module) {
  const fs = require("fs"), path = require("path"), dossier = process.argv[2];
  if (!dossier) { console.error("Usage : node outils/generer_dsn_ts.js DOSSIER"); process.exit(1); }
  const F = generer({erreur91: true});
  for (const f of F) { const p = path.join(dossier, f.path); fs.mkdirSync(path.dirname(p), {recursive: true}); fs.writeFileSync(p, f.texte, "utf8"); }
  console.log(`${F.length} DSN fictives écrites dans ${dossier}`);
}
