/* Indemnités de fin de carrière (IFC) à partir des DSN — module en test.
   Méthode des unités de crédit projetées (recommandation ANC 2013-02 / IAS 19).
   Tout le calcul a lieu dans le navigateur. */
(function (G) {
"use strict";
const DAY = 86400000, AN = 365.25 * DAY;
/* Table de mortalité : Insee, DEC6, table triennale France 2023-2025 (provisoire), survivants l(x) pour 100 000 naissances.
   Licence Ouverte / Etalab 2.0 — https://www.insee.fr/fr/statistiques/8999019 */
const INSEE = {
  nom: "Insee 2023-2025 (table triennale France, provisoire)",
  source: "Insee, DEC6 - Table de mortalité en données triennales, France, années 2023 à 2025, résultat provisoire. Licence Ouverte / Etalab 2.0.",
  F: [100000,99620,99593,99577,99566,99556,99547,99539,99532,99525,99519,99511,99505,99499,99490,99479,99466,99452,99439,99420,99400,99377,99357,99335,99314,99291,99265,99243,99219,99193,99166,99138,99104,99071,99034,98996,98954,98906,98853,98797,98733,98665,98589,98507,98422,98329,98222,98105,97979,97842,97685,97511,97321,97113,96893,96659,96392,96106,95789,95449,95086,94693,94262,93788,93277,92725,92139,91517,90860,90136,89358,88517,87634,86675,85650,84556,83379,82079,80644,79036,77275,75335,73186,70784,68132,65137,61844,58277,54431,50292,45895,41255,36460,31630,26834,22189,17833,13971,10584,7756,5522,3782,2526,1629,1003],
  H: [100000,99551,99523,99501,99485,99471,99461,99451,99443,99436,99428,99420,99412,99402,99390,99376,99356,99330,99298,99255,99203,99148,99088,99027,98967,98907,98846,98781,98713,98639,98566,98487,98409,98331,98243,98149,98049,97940,97823,97700,97563,97418,97261,97094,96912,96717,96504,96280,96041,95775,95483,95160,94813,94425,93996,93533,93035,92495,91910,91276,90607,89879,89091,88234,87298,86300,85222,84053,82817,81510,80132,78671,77123,75495,73779,71966,70061,68025,65873,63593,61160,58586,55841,52928,49820,46495,42997,39339,35568,31746,27848,23975,20231,16674,13424,10490,7941,5772,4077,2776,1833,1157,715,450,285]};

const HYP = {
  dateEval: "",            // AAAA-MM-JJ ; vide = fin du dernier mois déclaré
  mode: "volontaire",      // "volontaire" | "mise"
  ageNC: 64, ageC: 65,     // âge de départ : non-cadres, cadres
  /* Taux d'actualisation, % : obligations d'entreprises AA en zone euro, durée de 16 à 17 ans (durée mesurée sur une population réelle de CDI), fin décembre 2026.
     Moyenne arrondie de trois courbes ramenées au 21/12/2026 par la variation de celle de Mercer : EY 4,59 % (4,57 % au 30/11, 17 ans),
     Lurse 4,77 % (4,83 % au 30/09, 16 ans), Mercer 5,09 % (17 ans). À justifier à la date d'arrêté. */
  taux: 4.8,
  progression: 2.0,        // progression annuelle des salaires, %
  charges: 45,             // charges patronales sur l'indemnité, % (départ volontaire)
  chargesMise: 40,         // contribution patronale (mise à la retraite) : 40 % depuis le 31 décembre 2025, CSS L137-12
  attribution: "lineaire", // "lineaire" | "ifric"
  ccn: true,               // barème conventionnel s'il est plus favorable
  anc86: true,             // ancienneté déclarée en DSN (bloc 86, type 07) si plus élevée
  turnover: [[29, 8], [39, 5], [49, 3], [54, 1.5], [200, 0]], // [âge max, % par an]
  mortalite: true};

const CAT = {"03": "Cadre", "04": "Cadre", "05": "Agent de maîtrise / technicien", "06": "Employé", "07": "Ouvrier"};
const cat = st => CAT[st] || "Employé";
const estCadre = st => st === "03" || st === "04";

/* ---------- Barèmes ---------- */
// Indemnité légale de départ volontaire (C. trav. L1237-9, D1237-1) : années révolues
function legalVolontaire(N) { const y = Math.floor(N + 1e-9); return y >= 30 ? 2 : y >= 20 ? 1.5 : y >= 15 ? 1 : y >= 10 ? 0.5 : 0; }
// Mise à la retraite : indemnité légale de licenciement (L1237-7, R1234-2), années incomplètes au prorata, 8 mois minimum
function legalMise(N) { if (N < 8 / 12 - 1e-9) return 0; return 0.25 * Math.min(N, 10) + Math.max(N - 10, 0) / 3; }

/* Barèmes conventionnels intégrés : à vérifier sur Légifrance avant usage, le texte en vigueur fait seul foi. */
const CCN = {
  "0016": {nom: "Transports routiers et activités auxiliaires (IDCC 0016)",
    ref: "Annexes I à III (art. 11 quinquies, 17 ter, 21 ter) ; annexe IV ingénieurs et cadres (art. 18)",
    note: "Même barème pour le départ volontaire et la mise à la retraite. Cadres : pourcentage de la rémunération annuelle, sans les minima et maxima par groupe. Transport routier de voyageurs : 3 mois après 30 ans et 3,5 mois après 35 ans (cadres : 27 % après 35 ans), non appliqués automatiquement.",
    f: (N, c, mode) => { const y = Math.floor(N + 1e-9);
      if (c === "Cadre") return y >= 30 ? 3 : y >= 25 ? 2.52 : y >= 20 ? 2.04 : y >= 15 ? 1.2 : y >= 10 ? 0.54 : 0;
      return y >= 30 ? 2.5 : y >= 25 ? 2 : y >= 20 ? 1.5 : y >= 15 ? 1 : y >= 10 ? 0.5 : 0; }},
  "0573": {nom: "Commerces de gros (IDCC 0573)",
    ref: "Art. 41 ; avenant I cadres (art. 5) ; avenant II agents de maîtrise (art. 5)",
    note: "Années de présence révolues. Agents de maîtrise : 2/20 de mois par an dès 2 ans, majoré de 1/20 par an au-delà de 10 ans si plus de 15 ans, plafond 6 mois. Cadres : 2/20, 3/20 ou 4/20 selon la tranche atteinte, appliqué à toutes les années, plafond 6 mois. Autres : 1/10 de mois par an, plafond 3 mois.",
    f: (N, c, mode) => { const y = Math.floor(N + 1e-9); if (y < 2) return 0;
      if (c === "Cadre") return Math.min(6, (y >= 20 ? 0.2 : y >= 10 ? 0.15 : 0.1) * y);
      if (c === "Agent de maîtrise / technicien") return Math.min(6, 0.1 * y + (y > 15 ? 0.05 * (y - 10) : 0));
      return Math.min(3, 0.1 * y); }},
  "1405": {nom: "Expédition et exportation de fruits et légumes (IDCC 1405)",
    ref: "Art. 8 et 8.1 (avenant n° 16 du 2 juin 2021)",
    note: "Départ volontaire uniquement, toutes catégories, ancienneté dans la branche. Mise à la retraite : barème légal.",
    f: (N, c, mode) => { if (mode === "mise") return 0; const y = Math.floor(N + 1e-9);
      if (y < 10) return 0; if (y >= 35) return 4; if (y >= 30) return 3.5 + (y - 30) / 10; if (y >= 25) return 3 + (y - 25) / 10;
      if (y >= 20) return 2 + (y - 20) * 0.2; return 1 + (y - 10) / 10; }}};
const ccnKey = idcc => { const n = parseInt(idcc, 10); return n ? String(n).padStart(4, "0") : ""; };
function mois(N, idcc, c, mode, H) {
  const legal = mode === "mise" ? legalMise(N) : legalVolontaire(N);
  const k = ccnKey(idcc), conv = H.ccn && CCN[k] ? CCN[k].f(N, c, mode) : null;
  if (conv !== null && conv > legal + 1e-9) return {m: conv, base: "CCN " + k, legal, conv};
  return {m: legal, base: "Légal", legal, conv};
}

/* ---------- Probabilités ---------- */
function lx(sexe, x) {
  const t = sexe === "02" ? INSEE.F : sexe === "01" ? INSEE.H : null;
  const f = tab => { if (x >= tab.length - 1) return tab[tab.length - 1]; const i = Math.floor(x), w = x - i; return tab[i] * (1 - w) + tab[i + 1] * w; };
  return t ? f(t) : (f(INSEE.F) + f(INSEE.H)) / 2;
}
const survie = (sexe, a, b) => b <= a ? 1 : lx(sexe, b) / lx(sexe, a);
// taux de rotation par âge atteint (années révolues), appliqué année par année jusqu'au départ
const tRot = (H, age) => { const y = Math.floor(age + 1e-9); for (const [m, t] of H.turnover) if (y <= m) return t / 100; return 0; };
function presence(H, a, b) { let p = 1, x = a; while (x < b - 1e-9) { const s = Math.min(b - x, Math.floor(x + 1e-9) + 1 - x); p *= Math.pow(1 - tRot(H, x), s); x += s; } return p; }

/* ---------- Population ---------- */
const NATURES_CDI = new Set(["01", "07"]), ALT = new Set(["61", "64", "65"]);
const SORTIE_HORS = new Set(["034", "035", "036", "037", "038", "039", "085", "086"]); // retraite, décès, mandat… : exclus du turnover
function population(A, H) {
  const parSoc = new Map(); // dernier mois par société
  for (const d of A.decls) { const s = A.code_soc[d.siren], k = d.mois[0] * 100 + d.mois[1]; const o = parSoc.get(s); if (!o || k > o.k) parSoc.set(s, {k, fin: d.fin_mois}); }
  const pers = new Map();
  for (const l of A.lignes) { const key = l.soc + "|" + l.nir; if (!pers.has(key)) pers.set(key, []); pers.get(key).push(l); }
  const out = [], ecartes = {cdd: 0, sortis: 0, autres: 0, sans_naiss: 0};
  for (const [key, L] of pers) {
    const soc = L[0].soc, last = parSoc.get(soc), mk = l => l.mois[0] * 100 + l.mois[1];
    const der = L.filter(l => mk(l) === last.k);
    if (!der.length) continue;
    const cdi = der.filter(l => NATURES_CDI.has(l.nature) && !ALT.has(l.dispo));
    if (!cdi.length) { ecartes.cdd++; continue; }
    const c = cdi.sort((a, b) => b.brut - a.brut)[0];
    if (c.fins.some(([f]) => f && f <= last.fin)) { ecartes.sortis++; continue; }
    if (!c.naiss) { ecartes.sans_naiss++; continue; }
    // salaire de référence : bruts mensuels, hors mois d'entrée incomplet et mois sans brut
    const parMois = new Map();
    for (const l of L) { const k = mk(l); parMois.set(k, (parMois.get(k) || 0) + l.brut); }
    const deb = L.reduce((m, l) => l.debut && (!m || l.debut < m) ? l.debut : m, null);
    const ks = [...parMois.keys()].sort((a, b) => a - b).filter(k => {
      if (parMois.get(k) <= 0) return false;
      if (deb && Math.floor(k / 100) === deb.getUTCFullYear() && k % 100 === deb.getUTCMonth() + 1 && deb.getUTCDate() > 1) return false;
      return true; });
    const v = ks.map(k => parMois.get(k)), moy = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
    const s12 = moy(v), s3 = moy(v.slice(-3));
    const anc86 = H.anc86 && c.anc_j ? new Date(c.fin_mois.getTime() - c.anc_j * DAY) : null;
    const entree = anc86 && (!deb || anc86 < deb) ? anc86 : deb;
    out.push({soc, sal: c.sal, sexe: c.sexe, naiss: c.naiss, entree, src_anc: entree === anc86 && anc86 ? "DSN bloc 86" : "Début de contrat",
      statut: c.statut, cat: cat(c.statut), cadre: estCadre(c.statut), idcc: ccnKey(c.idcc_c), emploi: c.emploi || "",
      nb_mois: v.length, s_moy: s12, s_3: s3, sref: Math.max(s12, s3), fin: last.fin});
  }
  return {pop: out, ecartes};
}

/* Turnover observé : sorties de CDI (hors retraite et décès) rapportées à l'effectif CDI moyen, par tranche d'âge, annualisé */
function turnoverObserve(A, H) {
  const bands = H.turnover.map(b => b[0]), band = age => bands.findIndex(m => age <= m);
  const eff = bands.map(() => 0), sor = bands.map(() => 0), moisSet = new Set();
  for (const l of A.lignes) {
    if (!NATURES_CDI.has(l.nature) || ALT.has(l.dispo) || !l.naiss) continue;
    moisSet.add(l.soc + "|" + l.mois.join("-"));
    const age = Math.floor((l.fin_mois - l.naiss) / AN), b = band(age); if (b < 0) continue;
    eff[b]++;
    for (const [f, m] of l.fins) if (f && !SORTIE_HORS.has(m)) sor[b]++;
  }
  const socs = new Set(A.lignes.map(l => l.soc)).size, nbm = moisSet.size / Math.max(1, socs);
  return bands.map((m, i) => ({max: m, eff_moy: eff[i] / Math.max(1, nbm), sorties: sor[i], taux: eff[i] ? sor[i] / (eff[i] / nbm) * (12 / nbm) * 100 : 0}));
}

/* ---------- Calcul ---------- */
function evaluer(A, H0, delta) {
  const H = Object.assign({}, HYP, H0 || {}); delta = delta || {};
  const r = (H.taux + (delta.taux || 0)) / 100, g = (H.progression + (delta.progression || 0)) / 100;
  const ch = (H.mode === "mise" ? H.chargesMise : H.charges) / 100;
  const {pop, ecartes} = population(A, H);
  const V = H.dateEval ? new Date(H.dateEval + "T00:00:00Z") : new Date(Math.max(...pop.map(p => p.fin.getTime()), ...A.decls.map(d => d.fin_mois.getTime())));
  const lignes = pop.map(p => {
    const age = (V - p.naiss) / AN, anc = p.entree ? Math.max(0, (V - p.entree) / AN) : 0;
    const R = p.cadre ? H.ageC : H.ageNC, n = Math.max(0, R - age), ageD = age + n, N = anc + n;
    const b = mois(N, p.idcc, p.cat, H.mode, H);
    const sR = p.sref * Math.pow(1 + g, n), IR = b.m * sR;
    const ps = H.mortalite ? survie(p.sexe, age, ageD) : 1, pp = presence(H, age, ageD), v = Math.pow(1 + r, -n);
    // période d'attribution : linéaire sur l'ancienneté totale, ou derniers droits plafonnés (IFRIC, mai 2021)
    let W = N;
    if (H.attribution === "ifric" && b.m > 0) { let s = 0; while (s < N && mois(s, p.idcc, p.cat, H.mode, H).m < b.m - 1e-9) s += 1 / 12; W = Math.min(N, s); }
    const debutW = N - W, prorata = b.m <= 0 ? 0 : W <= 0 ? 1 : Math.min(1, Math.max(0, (anc - debutW) / W));
    const vat = IR * ps * pp * v, dbo = vat * prorata;
    const sc = b.m > 0 && W > 0 && anc >= debutW && anc < N ? vat / W * (1 + r) : 0;
    return Object.assign({}, p, {age, anc, ageD, n, N, mois: b.m, base: b.base, legal: b.legal, conv: b.conv, sR, IR, ps, pp, v, W, prorata,
      dbo, dboC: dbo * (1 + ch), sc: sc * (1 + ch), ic: dbo * (1 + ch) * r});
  }).sort((a, b) => a.soc.localeCompare(b.soc) || b.dboC - a.dboC);
  const sum = (L, k) => L.reduce((a, x) => a + x[k], 0);
  const grp = key => { const m = new Map(); for (const l of lignes) { const k = l[key]; if (!m.has(k)) m.set(k, []); m.get(k).push(l); }
    return [...m].sort((a, b) => String(a[0]).localeCompare(String(b[0]))).map(([k, L]) => ({k, nb: L.length, dbo: sum(L, "dbo"), dboC: sum(L, "dboC"), sc: sum(L, "sc"), ic: sum(L, "ic"), age: sum(L, "age") / L.length, anc: sum(L, "anc") / L.length, sref: sum(L, "sref") / L.length})); };
  return {H, V, r, g, ch, lignes, ecartes, total: {nb: lignes.length, dbo: sum(lignes, "dbo"), dboC: sum(lignes, "dboC"), sc: sum(lignes, "sc"), ic: sum(lignes, "ic"),
    age: lignes.length ? sum(lignes, "age") / lignes.length : 0, anc: lignes.length ? sum(lignes, "anc") / lignes.length : 0,
    sref: lignes.length ? sum(lignes, "sref") / lignes.length : 0, ccn: lignes.filter(l => l.base !== "Légal").length},
    parSoc: grp("soc"), parCat: grp("cat")};
}
function sensibilite(A, H) {
  const c = evaluer(A, H).total.dboC, f = d => evaluer(A, H, d).total.dboC;
  return {central: c, rows: [["Taux d'actualisation − 0,5 pt", f({taux: -0.5})], ["Taux d'actualisation + 0,5 pt", f({taux: 0.5})],
    ["Progression des salaires − 0,5 pt", f({progression: -0.5})], ["Progression des salaires + 0,5 pt", f({progression: 0.5})]].map(([l, v]) => ({l, v, ecart: c ? v / c - 1 : 0}))};
}

/* ---------- Sorties ---------- */
const d2 = d => d ? String(d.getUTCDate()).padStart(2, "0") + "/" + String(d.getUTCMonth() + 1).padStart(2, "0") + "/" + d.getUTCFullYear() : "";
const pct = x => (x).toLocaleString("fr-FR", {minimumFractionDigits: 1, maximumFractionDigits: 2}) + " %";
function hypLignes(E) {
  const H = E.H;
  return [["Date d'évaluation", d2(E.V)], ["Méthode", "Unités de crédit projetées (ANC 2013-02, IAS 19)"],
    ["Attribution des droits", H.attribution === "ifric" ? "Derniers droits plafonnés (décision IFRIC de mai 2021, option ANC révisée en novembre 2021)" : "Linéaire sur l'ancienneté totale"],
    ["Mode de départ", H.mode === "mise" ? "Mise à la retraite à l'initiative de l'employeur" : "Départ volontaire du salarié"],
    ["Âge de départ", `${H.ageNC} ans (non-cadres) · ${H.ageC} ans (cadres)`], ["Taux d'actualisation", pct(H.taux)],
    ["Progression des salaires", pct(H.progression) + " par an"],
    ["Charges patronales", pct(H.mode === "mise" ? H.chargesMise : H.charges) + (H.mode === "mise" ? " (contribution patronale spécifique, CSS L137-12). Mises à la retraite depuis le 1er janvier 2027 : elle porte sur la part jusqu'à un plafond annuel (48 900 € en 2027), le reste est soumis aux cotisations" : "")],
    ["Rotation du personnel", H.turnover.map(([m, t], i) => (i ? "≤ " + m : "≤ " + m) + " ans : " + pct(t)).join(" ; ").replace(/≤ 200 ans/, "au-delà")],
    ["Mortalité", H.mortalite ? INSEE.nom : "Non prise en compte"],
    ["Barème", H.ccn ? "Légal, ou conventionnel s'il est plus favorable (IDCC 0016, 0573, 1405 intégrés)" : "Légal uniquement"],
    ["Ancienneté", H.anc86 ? "Ancienneté dans l'entreprise déclarée en DSN (bloc 86) si plus élevée, sinon début de contrat" : "Début du premier contrat présent dans les DSN"],
    ["Salaire de référence", "Brut mensuel : plus favorable entre la moyenne des mois disponibles et celle des 3 derniers mois"]];
}
async function ecrireExcel(ExcelJS, E, S, code) {
  const wb = new ExcelJS.Workbook(); wb.creator = "Lecture DSN";
  const head = (ws, row) => { const r = ws.addRow(row); r.font = {bold: true, color: {argb: "FFFFFFFF"}}; r.eachCell(c => c.fill = {type: "pattern", pattern: "solid", fgColor: {argb: "FF0D6656"}}); return r; };
  const E2 = '#,##0.00 "€"', E0 = '#,##0 "€"';
  let ws = wb.addWorksheet("Synthèse");
  ws.addRow([`Indemnités de fin de carrière — ${code} — module en test`]).font = {bold: true, size: 14};
  ws.addRow([`Évaluation au ${d2(E.V)}. Résultats à valider : barèmes conventionnels à vérifier sur Légifrance.`]);
  ws.addRow([]); head(ws, ["Indicateur", "Valeur"]);
  [["Salariés évalués (CDI présents)", E.total.nb], ["Engagement hors charges", E.total.dbo], ["Engagement charges comprises", E.total.dboC],
   ["Coût des services de l'exercice suivant (estimation)", E.total.sc], ["Coût financier de l'exercice suivant (estimation)", E.total.ic],
   ["Âge moyen", E.total.age], ["Ancienneté moyenne", E.total.anc], ["Salaire de référence moyen", E.total.sref], ["Salariés au barème conventionnel", E.total.ccn]]
    .forEach(([a, b], i) => { const r = ws.addRow([a, b]); r.getCell(2).numFmt = i >= 1 && i <= 4 || i === 7 ? E0 : i === 5 || i === 6 ? "0.0" : "0"; });
  ws.addRow([]); head(ws, ["Société", "Salariés", "Engagement hors charges", "Engagement charges comprises", "Coût des services N+1", "Âge moyen", "Ancienneté moyenne"]);
  E.parSoc.forEach(s => { const r = ws.addRow([s.k, s.nb, s.dbo, s.dboC, s.sc, s.age, s.anc]); [3, 4, 5].forEach(i => r.getCell(i).numFmt = E0); [6, 7].forEach(i => r.getCell(i).numFmt = "0.0"); });
  ws.addRow([]); head(ws, ["Catégorie", "Salariés", "Engagement hors charges", "Engagement charges comprises", "Coût des services N+1", "Âge moyen", "Ancienneté moyenne"]);
  E.parCat.forEach(s => { const r = ws.addRow([s.k, s.nb, s.dbo, s.dboC, s.sc, s.age, s.anc]); [3, 4, 5].forEach(i => r.getCell(i).numFmt = E0); [6, 7].forEach(i => r.getCell(i).numFmt = "0.0"); });
  ws.columns.forEach((c, i) => c.width = i ? 22 : 46);
  ws = wb.addWorksheet("Hypothèses"); head(ws, ["Hypothèse", "Valeur retenue"]); hypLignes(E).forEach(r => ws.addRow(r));
  ws.addRow([]); ws.addRow(["Salariés écartés", `${E.ecartes.cdd} hors CDI ou en alternance · ${E.ecartes.sortis} sortis à la date · ${E.ecartes.sans_naiss} sans date de naissance`]);
  ws.getColumn(1).width = 30; ws.getColumn(2).width = 110;
  ws = wb.addWorksheet("Sensibilité"); head(ws, ["Scénario", "Engagement charges comprises", "Écart"]);
  ws.addRow(["Hypothèses centrales", S.central, 0]).getCell(2).numFmt = E0;
  S.rows.forEach(x => { const r = ws.addRow([x.l, x.v, x.ecart]); r.getCell(2).numFmt = E0; r.getCell(3).numFmt = "0.0%"; });
  ws.getColumn(1).width = 40; ws.getColumn(2).width = 30; ws.getColumn(3).width = 12;
  ws = wb.addWorksheet("Détail");
  head(ws, ["Société", "Salarié", "Sexe", "Catégorie", "IDCC", "Emploi", "Naissance", "Entrée", "Source ancienneté", "Âge", "Ancienneté", "Âge de départ", "Années restantes", "Ancienneté au départ",
    "Salaire de référence", "Mois légal", "Mois CCN", "Mois retenus", "Barème", "Salaire projeté", "Indemnité projetée", "Survie", "Présence", "Actualisation", "Prorata", "Engagement hors charges", "Engagement charges comprises", "Coût des services N+1"]);
  E.lignes.forEach(l => { const r = ws.addRow([l.soc, l.sal, l.sexe === "02" ? "F" : l.sexe === "01" ? "H" : "?", l.cat, l.idcc, l.emploi, d2(l.naiss), d2(l.entree), l.src_anc, l.age, l.anc, l.ageD, l.n, l.N,
    l.sref, l.legal, l.conv, l.mois, l.base, l.sR, l.IR, l.ps, l.pp, l.v, l.prorata, l.dbo, l.dboC, l.sc]);
    [10, 11, 12, 13, 14].forEach(i => r.getCell(i).numFmt = "0.00"); [16, 17, 18].forEach(i => r.getCell(i).numFmt = "0.00");
    [15, 20, 21, 26, 27, 28].forEach(i => r.getCell(i).numFmt = E2); [22, 23, 24, 25].forEach(i => r.getCell(i).numFmt = "0.0000"); });
  ws.views = [{state: "frozen", ySplit: 1, xSplit: 2}]; ws.autoFilter = {from: "A1", to: "AB1"};
  ws.columns.forEach((c, i) => c.width = i === 5 ? 26 : i === 1 ? 16 : 13);
  ws = wb.addWorksheet("Barèmes"); head(ws, ["Barème", "Références", "Règle"]);
  ws.addRow(["Légal, départ volontaire", "C. trav. L1237-9, D1237-1", "½ mois après 10 ans, 1 mois après 15 ans, 1 mois ½ après 20 ans, 2 mois après 30 ans"]);
  ws.addRow(["Légal, mise à la retraite", "C. trav. L1237-7, R1234-2", "Indemnité légale de licenciement : ¼ de mois par année jusqu'à 10 ans, ⅓ au-delà"]);
  for (const [k, c] of Object.entries(CCN)) ws.addRow([c.nom, c.ref, c.note]);
  ws.addRow([]); ws.addRow(["Barèmes conventionnels vérifiés sur Légifrance le 2 janvier 2027, sans leurs clauses particulières : revoir le texte en vigueur avant usage."]);
  ws.getColumn(1).width = 44; ws.getColumn(2).width = 50; ws.getColumn(3).width = 110;
  ws = wb.addWorksheet("Table de mortalité"); head(ws, ["Âge", "Survivants femmes", "Survivants hommes"]);
  INSEE.F.forEach((f, i) => ws.addRow([i, f, INSEE.H[i]])); ws.addRow([]); ws.addRow([INSEE.source]);
  return await wb.xlsx.writeBuffer();
}
function pdf(jsPDF, E, S, code, auteur) {
  const doc = new jsPDF({unit: "mm", format: "a4", compress: true}), W = 210, M = 16, ACC = [13, 102, 86];
  const T = s => String(s ?? "").replace(/[  ]/g, " ").replace(/≤/g, "<=").replace(/−/g, "-").replace(/[½]/g, "1/2").replace(/[¼]/g, "1/4").replace(/[⅓]/g, "1/3");
  const eur = v => T(Math.round(v).toLocaleString("fr-FR")) + " EUR", eur2 = v => T(v.toLocaleString("fr-FR", {minimumFractionDigits: 2, maximumFractionDigits: 2}));
  const n1 = v => T(v.toLocaleString("fr-FR", {minimumFractionDigits: 1, maximumFractionDigits: 1}));
  let y = 0;
  const titre = t => { if (y > 250) { doc.addPage(); y = 20; } doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...ACC); doc.text(T(t), M, y); doc.setTextColor(23, 25, 28); y += 6; };
  const para = t => { doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); const L = doc.splitTextToSize(T(t), W - 2 * M); if (y + L.length * 4.4 > 280) { doc.addPage(); y = 20; } doc.text(L, M, y); y += L.length * 4.4 + 2; };
  const table = (head, body, opt) => { doc.autoTable(Object.assign({head: [head.map(T)], body: body.map(r => r.map(T)), startY: y, margin: {left: M, right: M},
    styles: {font: "helvetica", fontSize: 8.5, cellPadding: 1.6}, headStyles: {fillColor: ACC, textColor: 255}, alternateRowStyles: {fillColor: [245, 244, 240]}}, opt || {})); y = doc.lastAutoTable.finalY + 7; };
  // couverture
  doc.setFillColor(...ACC); doc.rect(0, 0, W, 64, "F"); doc.setTextColor(255);
  doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.text(T("Évaluation des indemnités de fin de carrière"), M, 30);
  doc.setFont("helvetica", "normal"); doc.setFontSize(12); doc.text(T(`Dossier ${code} · évaluation au ${d2(E.V)}`), M, 40);
  doc.setFontSize(9.5); doc.text(T("Document de travail établi à partir des DSN · module en test, résultats à valider"), M, 50);
  doc.setTextColor(23, 25, 28); y = 78;
  if (auteur) para("Établi par : " + auteur);
  titre("1. Synthèse");
  table(["Indicateur", "Montant"], [["Engagement charges comprises", eur(E.total.dboC)], ["Engagement hors charges", eur(E.total.dbo)],
    ["Coût des services de l'exercice suivant (estimation)", eur(E.total.sc)], ["Coût financier de l'exercice suivant (estimation)", eur(E.total.ic)],
    ["Salariés évalués", String(E.total.nb)], ["Âge moyen / ancienneté moyenne", n1(E.total.age) + " ans / " + n1(E.total.anc) + " ans"]], {columnStyles: {1: {halign: "right"}}});
  para(`L'engagement représente la valeur actuelle, à la date d'évaluation, des indemnités que l'employeur versera lors du départ à la retraite des salariés présents, pour la part des droits déjà acquise. Il tient compte de la probabilité que chaque salarié soit encore présent et en vie à l'âge de départ.`);
  titre("2. Résultats par société");
  table(["Société", "Salariés", "Hors charges", "Charges comprises", "Coût des services N+1"], E.parSoc.map(s => [s.k, String(s.nb), eur(s.dbo), eur(s.dboC), eur(s.sc)])
    .concat([["Total", String(E.total.nb), eur(E.total.dbo), eur(E.total.dboC), eur(E.total.sc)]]), {columnStyles: {1: {halign: "right"}, 2: {halign: "right"}, 3: {halign: "right"}, 4: {halign: "right"}}});
  titre("3. Résultats par catégorie");
  table(["Catégorie", "Salariés", "Âge moyen", "Ancienneté moyenne", "Charges comprises"], E.parCat.map(s => [s.k, String(s.nb), n1(s.age), n1(s.anc), eur(s.dboC)]),
    {columnStyles: {1: {halign: "right"}, 2: {halign: "right"}, 3: {halign: "right"}, 4: {halign: "right"}}});
  titre("4. Sensibilité");
  table(["Scénario", "Engagement charges comprises", "Écart"], [["Hypothèses centrales", eur(S.central), "-"]].concat(S.rows.map(x => [x.l, eur(x.v), (x.ecart >= 0 ? "+" : "") + n1(x.ecart * 100) + " %"])),
    {columnStyles: {1: {halign: "right"}, 2: {halign: "right"}}});
  titre("5. Méthode et hypothèses");
  table(["Hypothèse", "Valeur retenue"], hypLignes(E), {columnStyles: {0: {cellWidth: 46}}});
  para(`Pour chaque salarié : indemnité projetée = mois d'indemnité à l'âge de départ × salaire de référence revalorisé jusqu'au départ. Engagement = indemnité projetée × probabilité de survie × probabilité de présence × facteur d'actualisation × prorata des droits acquis, majoré des charges patronales.`);
  para(`Population : salariés en CDI présents à la fin du dernier mois déclaré par chaque société. Écartés : ${E.ecartes.cdd} salariés hors CDI ou en alternance, ${E.ecartes.sortis} sortis à cette date, ${E.ecartes.sans_naiss} sans date de naissance.`);
  titre("6. Barèmes appliqués");
  table(["Barème", "Références", "Règle"], [["Légal, départ volontaire", "L1237-9, D1237-1", "1/2 mois après 10 ans, 1 mois après 15 ans, 1 mois 1/2 après 20 ans, 2 mois après 30 ans"],
    ["Légal, mise à la retraite", "L1237-7, R1234-2", "1/4 de mois par année jusqu'à 10 ans, 1/3 au-delà"]].concat(Object.values(CCN).map(c => [c.nom, c.ref, c.note])), {columnStyles: {0: {cellWidth: 40}, 1: {cellWidth: 44}}, styles: {fontSize: 7.8, cellPadding: 1.4}});
  titre("7. Limites");
  ["Module en test : les résultats sont une première estimation à valider avant tout usage comptable.",
   "Barèmes conventionnels vérifiés sur Légifrance le 2 janvier 2027 et appliqués sans les clauses particulières (minima et maxima, conditions d'âge, ancienneté de branche). Revoir le texte en vigueur avant usage.",
   "Mise à la retraite : la contribution patronale ne porte que sur la part exonérée de cotisations. Pour les ruptures prenant effet à partir de 2027, l'exonération est limitée à un plafond annuel de la Sécurité sociale (48 900 € en 2027) ; l'excédent, soumis à cotisations, n'est pas modélisé.",
   "Salaire de référence calculé sur les seuls mois présents dans les DSN : primes annuelles et 13e mois versés hors période ne sont pas pris en compte.",
   "L'ancienneté retenue peut différer de l'ancienneté contractuelle (reprise d'ancienneté, transferts) : à rapprocher des contrats.",
   "Taux d'actualisation et rotation du personnel à justifier à la date d'arrêté (référence de taux, historique des sorties)."].forEach(t => para("• " + t));
  // détail
  doc.addPage("a4", "landscape"); y = 16;
  doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...ACC); doc.text(T("Annexe : détail par salarié"), M, y); doc.setTextColor(23, 25, 28); y += 5;
  doc.autoTable({startY: y, margin: {left: 10, right: 10}, styles: {font: "helvetica", fontSize: 7, cellPadding: 1.1}, headStyles: {fillColor: ACC, textColor: 255}, alternateRowStyles: {fillColor: [245, 244, 240]},
    head: [["Société", "Salarié", "Cat.", "IDCC", "Âge", "Anc.", "Anc. départ", "Salaire réf.", "Mois", "Barème", "Indemnité projetée", "Survie x présence", "Actualis.", "Prorata", "Engagement chargé"].map(T)],
    body: E.lignes.map(l => [l.soc, l.sal, l.cat.split(" ")[0], l.idcc, n1(l.age), n1(l.anc), n1(l.N), eur2(l.sref), eur2(l.mois), l.base, eur2(l.IR), (l.ps * l.pp).toFixed(3).replace(".", ","), l.v.toFixed(3).replace(".", ","), l.prorata.toFixed(3).replace(".", ","), eur2(l.dboC)].map(T)),
    columnStyles: Object.fromEntries([4, 5, 6, 7, 8, 10, 11, 12, 13, 14].map(i => [i, {halign: "right"}]))});
  const np = doc.getNumberOfPages();
  for (let i = 1; i <= np; i++) { doc.setPage(i); const w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight();
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(120); doc.text(T(`IFC ${code} · bêta, document de travail · page ${i} / ${np}`), w / 2, h - 7, {align: "center"}); }
  return doc.output("arraybuffer");
}
const API = {HYP, INSEE, CCN, legalVolontaire, legalMise, mois, survie, presence, population, turnoverObserve, evaluer, sensibilite, ecrireExcel, pdf, hypLignes};
if (typeof module !== "undefined" && module.exports) module.exports = API; else G.IFC = API;
})(typeof window !== "undefined" ? window : globalThis);
