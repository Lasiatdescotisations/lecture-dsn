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
test("barèmes 2026 et 2027 : indexation sur la 1re tranche de l'impôt sur le revenu", () => {
  const index = (a, x, y) => [Math.ceil(a.s1 * y / x - 1e-9), Math.ceil(a.s2 * y / x - 1e-9), Math.round(a.abattement * y / x)], v = a => [a.s1, a.s2, a.abattement], B = TS.BAREMES;
  assert.deepEqual(index(B[2025], 11497, 11600), v(B[2026])); // même règle vérifiée sur les montants publiés de 2026
  assert.deepEqual(index(B[2026], 11600, 11855), v(B[2027]));
  const C = lancer({annee: 2027}, {}, 2027), D = lancer({annee: 2027}, {periode: "M1"}, 2027), t = sal(C, "T04");
  assert.equal(C.b.abattement, 24789); assert.deepEqual([D.b.m1, D.b.m2], [786, 1569]); assert.ok(Math.abs(t.b1 - (18000 - 9432)) < 0.1);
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
  const D = lancer({decalage: true}, {}, 2027); assert.deepEqual(D.mois, [1]); assert.equal(D.b.s1, 9432); assert.ok(D.alertes.some(a => a.niveau === "info" && /Seuils 2027 calculés/.test(a.texte)));
  const E = lancer({annee: 2028}, {}, 2028); assert.ok(E.alertes.some(a => a.niveau === "bloquant" && /Barème 2028/.test(a.texte)));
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

/* ---------- relevés 2501 : mois et trimestre ---------- */
const perio = (o, periode, P) => lancer(o, {periode, ...P}), proche = (a, b, t = 0.1) => assert.ok(Math.abs(a - b) <= t, `${a} au lieu de ${b}`);
const un = (brut, x = {}) => [{id: "T01", brut, ...x}], SEUILS20 = {s1: 8004, s2: 15981};
test("mois seul : seuils au douzième, exemple de la doctrine (1 000 € par mois, seuils 2020)", () => {
  const C = perio({mois: [5], salaries: un(1000)}, "M5", SEUILS20), s = sal(C, "T01");
  assert.deepEqual([C.b.m1, C.b.m2], [667, 1332]); proche(s.taxe, 56.65, 0.02); assert.ok(!C.alertes.some(a => a.niveau === "bloquant"));
});
test("trimestre : somme des trois mois ; mois manquant signalé", () => {
  const C = perio({mois: [4, 5, 6]}, "T2"), M = [4, 5, 6].map(m => perio({mois: [4, 5, 6]}, "M" + m));
  for (const k of ["A", "A1", "A2", "B"]) proche(C.bases[k], M.reduce((n, x) => n + x.bases[k], 0), 0.05);
  assert.ok(perio({mois: [4, 6]}, "T2").alertes.some(a => a.niveau === "bloquant" && /05\/2026/.test(a.texte)));
});
test("calcul cumulé : la somme des douze mois redonne l'année ; janvier obligatoire", () => {
  const an = lancer(), S = {A: 0, A1: 0, A2: 0, B: 0};
  for (let m = 1; m <= 12; m++) { const C = perio({}, "M" + m, {methode: "cumul"}); for (const k in S) S[k] += C.bases[k]; }
  for (const k in S) proche(S[k], an.bases[k], 1);
  assert.ok(perio({mois: [4, 5]}, "M5", {methode: "cumul"}).alertes.some(a => a.niveau === "bloquant" && /janvier/.test(a.texte)));
});
test("abattement : premiers euros de l'année, exemple de la doctrine (8 000 € par mois, 21 044 €)", () => {
  // salaire unique calibré pour une taxe proche de 8 000 € par mois
  const [m1, m2] = [769, 1535], brut = (7999.3 - (m2 - m1) * 0.0425 + m2 * 0.0935) / 0.136, P = {abattement: true, abattementMax: 21044}, o = {salaries: un(brut)};
  const t = perio(o, "M1", P).F.I, mars = 3 * t - 21044; proche(t, 8000, 1); // l'arrondi de chaque ligne laisse 1 € d'écart avec 8 000 €
  assert.deepEqual([1, 2, 3, 4].map(m => perio(o, "M" + m, P).F.X3), [0, 0, mars, t]); proche(perio(o, "T1", P).F.X3, mars, 2);
  assert.ok(perio({...o, mois: [3]}, "M3", P).alertes.some(a => a.niveau === "bloquant" && /Abattement/.test(a.texte)));
  const C = perio({...o, mois: [3]}, "M3", {...P, abattementUtilise: 16000}); assert.equal(C.F.X3, t - 5044); assert.ok(!C.alertes.some(a => a.niveau === "bloquant"));
});
test("décote facultative sur le versement, excédent reporté, exclusion et ajustement", () => {
  const o = {mois: [1, 2, 3], salaries: un(350 / 0.0425 / 3)}, P = {s1: 90000, s2: 180000}; // sans taux majoré : taxe trimestrielle de 350 €
  assert.equal(perio(o, "T1", P).F.X1, 350); assert.equal(perio(o, "T1", {...P, decotePeriode: true}).F.X1, 230);
  assert.equal(perio(o, "T1", {...P, excedent: 100}).F.X3, 250); assert.equal(perio(o, "T1", {...P, excedent: 900}).F.X3, 0);
  const c = perio(o, "T1", P), n = sal(c, "T01").nir; assert.equal(perio(o, "T1", {...P, exclus: {[n]: true}}).F.I, 0);
  proche(perio(o, "T1", {...P, ajust: {[n + "|A"]: -500}}).bases.A, c.bases.A - 500, 0.01);
});
test("paie décalée et période proposée", () => {
  const C = perio({decalage: true, mois: [3]}, "M4"); assert.ok(C.F.I > 0); assert.ok(perio({decalage: true, mois: [3]}, "M3").alertes.some(a => a.niveau === "bloquant"));
  assert.deepEqual([[1,2,3,4,5,6,7,8,9,10,11,12], [4,5,6], [5], [2,3,4], [1,2]].map(TS.periodeDefaut), ["an", "T2", "M5", "M4", "M2"]);
});
test("classeur et PDF d'une période", async () => {
  const ExcelJS = require("exceljs"), {jsPDF} = require("jspdf"); require("jspdf-autotable").applyPlugin?.(jsPDF);
  const C = perio({}, "T2", {methode: "cumul"}), wb = new ExcelJS.Workbook(); await wb.xlsx.load(await TS.ecrireExcel(ExcelJS, C, "TEST"));
  assert.deepEqual(wb.worksheets.map(w => w.name), ["2501-SD", "Paramètres", "Salariés", "Mois par salarié", "Détail mensuel", "Contrôles et sources"]);
  assert.equal(Buffer.from(TS.pdf(jsPDF, C, "TEST")).subarray(0, 4).toString(), "%PDF");
});
