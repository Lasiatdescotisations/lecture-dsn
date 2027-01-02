/* Tests du contre-calcul : node --test tests/*.test.js (aucune dépendance, sauf ExcelJS pour le classeur). */
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const DSN = require("../src/lecture_dsn_core.js"), COTIS = require("../src/lecture_dsn_cotis.js"), {generer, ERREURS, SOCIETES} = require("../outils/generer_dsn_fictives.js");
const lancer = fichiers => { const A = DSN.analyser(fichiers.map(f => ({path: f.path, bytes: new TextEncoder().encode(f.texte)}))); return {A, C: COTIS.controler(A, DSN.societes(A), DSN.ident)}; };
const modifier = (fs, chemin, f) => fs.map(x => x.path === chemin ? {...x, texte: f(x.texte)} : x);
const court = C => C.ecarts.map(e => [e.soc, e.mois[1], e.sal.slice(-5), e.controle, e.code, e.niveau, e.detail].join(" | "));
const FICHIER = "ALPHA/ALPHA_202702.txt";

test("lecteur : cotisations rattachées à leur base, logiciel émetteur, bordereau", () => {
  const {A} = lancer(generer()), d = A.decls.find(x => x.path === FICHIER), i = d.individus[0];
  assert.equal(d.logiciel.nom, "PaieFictive"); assert.equal(d.logiciel.norme, "P27V01");
  assert.deepEqual(i.bases.map(b => b.champs["001"]), ["02", "03", "07", "04"]);
  assert.deepEqual(i.bases[0].cotisations.map(c => c["001"]), ["076", "049", "131", "142"]);
  assert.equal(i.bases[1].composants[0]["001"], "01");
  assert.equal(i.bases.flatMap(b => b.cotisations).length, i["81"].length);
  assert.equal(d.bordereaux[0].lignes.length, d.bordereau.length);
});

test("DSN fictives justes : aucun écart, et chaque contrôle a tourné", () => {
  const {C} = lancer(generer());
  assert.deepEqual(court(C), []);
  for (const k in COTIS.CONTROLES) assert.ok(C.stats[k].testes > 0, k);
  const attendus = SOCIETES.reduce((n, s) => n + s.salaries.length, 0); assert.equal(C.salaries, attendus);
});

for (const [nom, e] of Object.entries(ERREURS)) test(`erreur injectée ${nom} : signalée au bon endroit`, () => {
  const {A, C} = lancer(generer({erreurs: [nom]}));
  const k = e.id && SOCIETES.find(s => s.code === e.soc).salaries.findIndex(s => s.id === e.id);
  const sal = e.id ? A.indiv.filter(x => x.soc === e.soc)[k].sal : "";
  assert.ok(C.ecarts.some(x => x.controle === e.controle && x.code === e.code && x.soc === e.soc && x.mois[1] === e.mois && x.sal === sal && x.niveau === "Erreur certaine"), court(C).join("\n"));
  assert.equal(C.ecarts.length, 1, "écart répété :\n" + court(C).join("\n"));
  assert.ok(C.ecarts.every(x => x.soc === e.soc && (!x.sal || x.sal === sal)), "autre salarié ou société signalé :\n" + court(C).join("\n"));
});

test("maladie : taux de l'année, taux particulier non contrôlé, DSN 2026 à 13 %", () => {
  const m = (f, x) => lancer(f.map(y => ({...y, texte: x(y.texte)}))).C, taux = C => C.ecarts.filter(e => e.code === "075").length;
  const A = generer().filter(f => f.path.startsWith("ALPHA")), en26 = t => t.replace(/(\d{4})2027'/g, "$12026'"), a13 = t => t.replace(/'5\.93'/g, "'6.00'");
  assert.equal(taux(m(A, en26)), taux(m(A, a13))); assert.ok(taux(m(A, a13)) > 0); // 12,93 % en 2026 ou 13 % en 2027 : même anomalie
  assert.equal(taux(m(A, t => en26(a13(t)))), 0); assert.equal(taux(m(A, t => t)), 0);
  const p = m(A, t => t.replace(/'5\.93'/g, "'5.13'")); assert.equal(taux(p), 0); assert.ok([...p.stats.taux.non.keys()].some(k => /particulier/.test(k)));
});

test("toutes les erreurs ensemble : chacune reste visible", () => {
  const {C} = lancer(generer({erreurs: Object.keys(ERREURS)}));
  for (const [nom, e] of Object.entries(ERREURS)) assert.ok(C.ecarts.some(x => x.controle === e.controle && x.code === e.code && x.soc === e.soc && x.mois[1] === e.mois), nom);
  assert.equal(C.logiciels.length, 2); assert.equal(C.logiciels.reduce((n, l) => n + l.certaines + l.verifier, 0), C.ecarts.length);
});

test("temps partiel au-dessus du plafond proratisé : 40.013 est la durée du contrat, 40.012 la référence", () => {
  const s = SOCIETES[0].salaries.find(x => x.id === "A03"), brut = s.brut; let f; s.brut = 3500; try { f = generer(); } finally { s.brut = brut; }
  const {A, C} = lancer(f), l = A.lignes.find(x => x.modal === "20");
  assert.deepEqual([l.quot, l.quot_ref], [104, 151.67]);
  assert.deepEqual(court(C), []); // base plafonnée 4 075 × 104 / 151,67 = 2 794,22 €, juste
});

test("donnée manquante : non contrôlé, jamais zéro", () => {
  const {C} = lancer(modifier(generer(), FICHIER, t => t.replace(/S21\.G00\.81\.007,'15\.45'\r\n/, "")));
  assert.deepEqual(court(C), []); assert.equal(C.stats.montant.non.get("Taux absent ou à zéro (81.007)"), 1);
  const sans = lancer(modifier(generer(), FICHIER, t => t.replace(/S21\.G00\.2[23]\.\d+,'.*'\r\n/g, ""))).C;
  assert.deepEqual(court(sans), []); assert.equal(sans.stats.bordereau.non.size, 1);
});

test("zéro par défaut : ni assiette ni taux, donc non contrôlé pour une cotisation Urssaf, sans objet pour l'Agirc-Arrco", () => {
  const {C} = lancer(modifier(generer(), FICHIER, t => t.replace("S21.G00.81.007,'15.45'", "S21.G00.81.007,'0.000'")));
  assert.deepEqual(court(C), []); assert.deepEqual([...C.stats.montant.non], [["Taux absent ou à zéro (81.007)", 1]]);
});

test("plafond suivi malgré un mois sans déclaration : embauche après clôture, retour dans l'année", () => {
  const {A, C} = lancer(generer()), b = (m, id) => A.decls.find(d => d.path === `ALPHA/ALPHA_20270${m}.txt`).individus.find(i => i["30"]["004"].endsWith(id)).bases;
  const v = x => x.map(y => +y.champs["004"]).slice(0, 2);
  const [a02, a03] = v(b(3, "A08")); assert.ok(a02 === a03 && a02 > 4075 * 6 / 31, "dépasse le plafond du mois, admis en cumul");
  const [r02, r03] = v(b(3, "A09")); assert.ok(r02 > r03, "régularisation progressive après le retour");
  assert.ok(!C.ecarts.length);
});

test("régularisation d'une période antérieure : écartée et comptée", () => {
  const {C} = lancer(modifier(generer(), FICHIER, t => t.replace("S21.G00.30.001,'27", "S21.G00.78.001,'03'\r\nS21.G00.78.002,'01012027'\r\nS21.G00.78.003,'31012027'\r\nS21.G00.78.004,'500.00'\r\nS21.G00.81.001,'075'\r\nS21.G00.81.003,'500.00'\r\nS21.G00.81.004,'1.00'\r\nS21.G00.81.007,'13.00'\r\nS21.G00.30.001,'27")));
  assert.deepEqual(court(C), []); assert.deepEqual(C.regul, {bases: 1, salaries: 1});
});

test("pseudo-SIRET en 22.002 : le bordereau reste rattaché à l'établissement déclaré", () => {
  const {C} = lancer(modifier(generer(), FICHIER, t => t.replace("S21.G00.22.003", "S21.G00.22.002,'99999999900015'\r\nS21.G00.22.003")));
  assert.deepEqual(court(C), []); assert.equal(C.stats.bordereau.non.size, 0);
});

test("annule et remplace : seule la dernière déclaration compte", () => {
  const f = generer({erreurs: ["MONTANT_VIEILLESSE"]}), bon = generer().find(x => x.path === FICHIER);
  f.push({path: "ALPHA/ALPHA_202702_AR.txt", texte: bon.texte.replace("S20.G00.05.002,'01'", "S20.G00.05.002,'03'").replace("S20.G00.05.004,'2'", "S20.G00.05.004,'9'")});
  const {C} = lancer(f); assert.deepEqual(court(C), []); assert.equal(C.ecartees.length, 1); assert.equal(C.ecartees[0][0], FICHIER);
});

test("mois précédents absents : un dépassement du plafond devient un point à vérifier", () => {
  const {C} = lancer(generer({erreurs: ["PLAFOND_OUBLIE"]}).filter(f => !f.path.startsWith("ALPHA")).concat(
    modifier(generer(), "x", t => t).filter(f => f.path === FICHIER).map(f => ({...f, texte: f.texte.replace("S21.G00.78.004,'4075.00'", "S21.G00.78.004,'5200.00'")}))));
  const p = C.ecarts.filter(e => e.controle === "plafond"); assert.equal(p.length, 1); assert.equal(p[0].niveau, "À vérifier");
});

test("plafond d'une année inconnue : non contrôlé", () => {
  const {C} = lancer(generer().filter(f => f.path.startsWith("ALPHA")).map(f => ({...f, texte: f.texte.replace(/(\d{4})2027'/g, "$12031'")})));
  assert.equal(C.stats.plafond.testes, 0); assert.ok([...C.stats.plafond.non.keys()][0].includes("2031"));
});

test("effectif : FNAL et CFP comparés aux seuils", () => {
  const f = generer().filter(x => x.path.startsWith("BETA")).map(x => ({...x, texte: x.texte.replace(/S21\.G00\.23\.001,'971'/, "S21.G00.23.001,'959'")}));
  const {C} = lancer(f); assert.ok(C.ecarts.some(e => !e.sal && e.controle === "taux" && e.code === "128" && e.niveau === "À vérifier"));
});

test("classeur Excel : onglets et écarts", async t => {
  let ExcelJS; try { ExcelJS = require("exceljs"); } catch (e) { return t.skip("exceljs non installé"); }
  const {C} = lancer(generer({erreurs: Object.keys(ERREURS)})), wb = new ExcelJS.Workbook(); await wb.xlsx.load(await COTIS.ecrireExcel(ExcelJS, C, "TEST"));
  assert.deepEqual(wb.worksheets.map(w => w.name), ["Synthèse", "Écarts par salarié", "Écarts du bordereau", "Non contrôlé", "Règles et sources"]);
  assert.equal(wb.getWorksheet("Écarts par salarié").rowCount - 1, C.ecarts.filter(e => e.sal).length);
});
