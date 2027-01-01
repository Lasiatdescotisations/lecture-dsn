/* Tests de la taxe sur les salaires : node --test tests/taxe_salaires.test.js (ExcelJS et jsPDF pour les fichiers produits). */
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const DSN = require("../src/lecture_dsn_core.js"), COTIS = require("../src/lecture_dsn_cotis.js"), TS = require("../src/lecture_dsn_ts.js"), {generer} = require("../outils/generer_dsn_ts.js");
const lancer = (o, P, annee = 2026) => { const A = DSN.analyser(generer(o).map(f => ({path: f.path, bytes: new TextEncoder().encode(f.texte)}))); return TS.calculer(A, DSN.ident, COTIS.retenir, "999000004", annee, P); };
const sal = (C, id) => C.salaries.find(s => s.matricule === id), B26 = TS.BAREMES[2026];
const liq = (b, H = 100, P = {}) => TS.liquider({A: 0, A1: 0, A2: 0, B: 0, C: 0, ...b}, H, B26, P);

test("exemples chiffrés de la notice 2502 (salaires 2026)", () => {
  let F = liq({A: 180000, A1: 9194, A2: 161577}); assert.deepEqual([F.D0, F.D1, F.D2, F.I], [7650, 391, 15107, 23148]);
  F = liq({A: 360000, A1: 4 * 9194, A2: 360000 - 4 * 18423}); assert.deepEqual([F.D0, F.D1, F.D2, F.I], [15300, 1563, 26770, 43633]);
  F = liq({B: 15000, C: 20000}); assert.deepEqual([F.E, F.F], [443, 510]);
  // taxe de 2 200 € : 60 % puis 50 % d'imposition
  const x = 2200 / 0.0425; F = liq({A: x}, 60); assert.deepEqual([F.I, F.K, F.M], [1320, 540, 780]);
  F = liq({A: x}, 50); assert.deepEqual([F.I, F.J, F.M], [1100, 1100, 0]);
});
test("franchise et décote aux bornes, abattement, solde et excédent", () => {
  const I = (v, P) => liq({A: v / 0.0425}, 100, P);
  assert.equal(I(1200).M, 0); assert.equal(I(1201).K, 629); assert.equal(I(2040).M, 2040); assert.equal(I(2041).M, 2041);
  assert.equal(I(20000, {abattement: true}).M, 0); assert.equal(I(30000, {abattement: true}).M, 30000 - 24256);
  let F = I(30000, {acomptes: 25000}); assert.deepEqual([F.P, F.Q], [5000, 0]);
  F = I(30000, {acomptes: 31000, soldeVerse: 500, rembDemande: 200}); assert.deepEqual([F.P, F.Q], [0, 1300]);
});
test("rapport d'assujettissement : table de 10 à 20 %, entier inférieur, saisies invalides", () => {
  const h = r => TS.rapport({mode: "rapport", rapport: r}).H;
  assert.deepEqual([0, 10, 10.9, 11, 15, 19.99, 20, 20.5, 82.7, 100].map(h), [0, 0, 0, 2, 10, 18, 20, 20, 82, 100]);
  assert.equal(TS.rapport({mode: "ca", caExo: 290, caTotal: 1000}).H, 29);
  for (const P of [{mode: "ca", caExo: null, caTotal: 10}, {mode: "ca", caExo: 11, caTotal: 10}, {mode: "ca", caExo: 1, caTotal: 0}, {mode: "rapport", rapport: 101}, {mode: "rapport", rapport: ""}]) assert.equal(TS.rapport(P).H, null);
});
test("base par salarié : 1,75 % réintégré, quatre plafonds, année partielle, outre-mer", () => {
  const C = lancer();
  assert.equal(C.mois.length, 12);
  assert.ok(Math.abs(sal(C, "T01").base - 12 * 2020) < 0.1); assert.ok(Math.abs(sal(C, "T02").base - 12 * 20150) < 0.1); assert.ok(Math.abs(sal(C, "T03").base - 8400) < 0.1);
  const t4 = sal(C, "T04"); assert.ok(Math.abs(t4.base - 18000) < 0.1); assert.ok(Math.abs(t4.b1 - (18000 - 9229)) < 0.1); assert.equal(t4.b2, 0); // seuils entiers malgré six mois
  const t8 = sal(C, "T08"); assert.equal(t8.zone, "B"); assert.equal(t8.b1, 0); assert.ok(Math.abs(t8.taxe - 25200 * 0.0295) < 0.05);
  assert.equal(sal(C, "T07").base, 30000); // sans base CSG : brut, et signalé
  assert.ok(C.alertes.some(a => /sans base CSG/.test(a.texte)));
});
test("apprentis et contrats aidés", () => {
  let C = lancer(); assert.equal(C.appExo, true); assert.equal(sal(C, "T05").base, 0);
  C = lancer({}, {apprentis: "soumis"}); const att = 12000 - 0.11 * (5 * 1823.03 + 6 * 1867.02 + 1897.35); assert.ok(Math.abs(sal(C, "T05").base - att) < 0.1);
  assert.equal(sal(C, "T06").exclu, true); C = lancer({}, {exclus: {[sal(C, "T06").nir]: false}}); assert.equal(sal(C, "T06").exclu, false);
});
test("exclusion par coche et ajustement", () => {
  const C0 = lancer(), s = sal(C0, "T02"), C = lancer({}, {exclus: {[s.nir]: true}, ajust: {[sal(C0, "T01").nir + "|A"]: -500}});
  assert.ok(Math.abs(C0.bases.A - C.bases.A - s.base - 500) < 0.05); assert.equal(C.exclus, 2); assert.equal(sal(C, "T02").taxe, 0);
});
test("date de paiement : paie décalée, mois manquants, année sans barème", () => {
  const C = lancer({decalage: true}); assert.deepEqual(C.mois, [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]); assert.ok(C.alertes.some(a => a.niveau === "bloquant" && /01\/2026/.test(a.texte)));
  const D = lancer({decalage: true}, {}, 2027); assert.deepEqual(D.mois, [1]); assert.ok(D.alertes.some(a => a.niveau === "bloquant" && /Barème 2027/.test(a.texte)));
});
test("comparaison avec la DSN : code 91 et bloc 44", () => {
  let C = lancer({erreur91: true}); assert.ok(Math.abs(sal(C, "T01").ecart + 420) < 0.1); assert.ok(sal(C, "T01").remarques.some(r => /déclarée différente/.test(r)));
  C = lancer({erreur91: true}, {source: "91"}); assert.equal(sal(C, "T01").base, sal(C, "T01").decl);
  C = lancer(); const b = C.bases, juste = [["009", b.A + b.B], ["015", b.A1], ["016", b.A2]];
  assert.ok(!lancer({bloc44: juste}).alertes.some(a => /déclarés dans la DSN|Aucune déclaration de taxe/.test(a.texte)));
  juste[2][1] -= 5000; assert.ok(lancer({bloc44: juste}).alertes.some(a => /2e taux majoré/.test(a.texte)));
  assert.ok(lancer({bloc44: [["010"]]}).alertes.some(a => /non-assujettissement/.test(a.texte)));
});
test("classeur et PDF produits", async () => {
  const ExcelJS = require("exceljs"), {jsPDF} = require("jspdf"); require("jspdf-autotable").applyPlugin?.(jsPDF);
  const C = lancer({}, {mode: "rapport", rapport: 82.7, acomptes: 1000}), wb = new ExcelJS.Workbook(); await wb.xlsx.load(await TS.ecrireExcel(ExcelJS, C, "TEST"));
  assert.deepEqual(wb.worksheets.map(w => w.name), ["2502-SD", "Paramètres", "Salariés", "Détail mensuel", "Contrôles et sources"]);
  assert.equal(Buffer.from(TS.pdf(jsPDF, C, "TEST")).subarray(0, 4).toString(), "%PDF");
});
