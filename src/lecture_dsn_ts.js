/* Taxe sur les salaires à partir des DSN de l'année — module en test.
   Base reconstituée salarié par salarié, liquidation selon les lignes du formulaire 2502-SD, comparaison avec ce que la DSN déclare.
   Tout le calcul a lieu dans le navigateur. Textes lus sur Légifrance le 1er janvier 2027. */
(function (G) {
"use strict";
/* Seuils : CGI art. 231, 2 bis. Abattement : CGI art. 1679 A. Le numéro Cerfa 2026 est déduit de la série (*18 pour 2018, *25 pour 2025), pas encore lu. */
const BAREMES = {
  2024: {s1: 8985, s2: 17936, abattement: 23616, cerfa: "11824*24"},
  2025: {s1: 9147, s2: 18259, abattement: 24041, cerfa: "11824*25"},
  2026: {s1: 9229, s2: 18423, abattement: 24256, cerfa: "11824*26 (à confirmer)"}};
const DERNIER = 2026;
const PMSS = {2024: 3864, 2025: 3925, 2026: 4005, 2027: 4075};
/* SMIC mensuel brut, 35 h : [aaaamm d'effet, montant] */
const SMIC = [[202401, 1766.92], [202411, 1801.80], [202601, 1823.03], [202606, 1867.02], [202612, 1897.35]];
const TAUX = {A: 4.25, A1: 4.25, A2: 9.35, B: 2.95, C: 2.55};
const ZONES = {A: "Métropole", B: "Guadeloupe, Martinique, La Réunion", C: "Guyane, Mayotte"};
const FRANCHISE = 1200, DECOTE = 2040;
const DEFAUT = {mode: "total", rapport: 100, caExo: null, caTotal: null, abattement: false, apprentis: "auto", source: "csg",
  acomptes: 0, soldeVerse: 0, rembDemande: 0, s1: null, s2: null, abattementMax: null, exclus: {}, ajust: {}};
const SRC = [
  ["Assiette, taux, seuils", "CGI, art. 231 (1, 2 bis et 5) : base de la CSG sur les revenus d'activité, sans la réduction de 1,75 % pour frais professionnels"],
  ["Année de rattachement", "CGI, art. 231 et annexe III, art. 51 et 369 : rémunérations payées dans l'année civile. L'outil retient la date de versement (S21.G00.50.001)"],
  ["Seuils annuels entiers", "CGI, annexe II, art. 143 : régularisation sur la rémunération allouée au cours de l'année civile, sans réduction pour une présence partielle"],
  ["Rapport d'assujettissement", "CGI, art. 231, 1 et annexe III, art. 51 : recettes de l'année précédente n'ouvrant pas droit à déduction de la TVA / recettes totales"],
  ["Rapport entre 10 % et 20 %", "Notice 2502-NOT-SD : rapport réduit à l'entier inférieur, puis 2 × (rapport - 10) ; 0 jusqu'à 10 %. Table lue dans une copie de la notice, à relire sur l'original"],
  ["Franchise et décote", "CGI, art. 1679 : 1 200 € et trois quarts de la différence avec 2 040 €"],
  ["Abattement", "CGI, art. 1679 A : associations, fondations reconnues d'utilité publique, fonds de dotation, syndicats, certaines mutuelles, centres de lutte contre le cancer"],
  ["Apprentis", "CGI, art. 231 bis I : exonération jusqu'à 10 salariés ; au-delà, fraction égale à 11 % du SMIC hors assiette"],
  ["Contrats aidés (CAE)", "CGI, art. 231 bis N : exonération des contrats d'accompagnement dans l'emploi"],
  ["Arrondis", "Notice 2502-NOT-SD : bases et montants arrondis à l'euro le plus proche à chaque ligne"]];

const nb = s => { if (s === undefined || s === null || s === "") return null; const x = Number(s); return Number.isFinite(x) ? x : null; };
const r2 = x => { const y = Math.round((Math.abs(x) + 1e-9) * 100) / 100; return x < 0 ? -y : y; };
const r0 = x => { const y = Math.round(Math.abs(x) + 1e-9); return x < 0 ? -y : y + 0; };
const somme = a => a.reduce((x, y) => x + y, 0);
const moisDe = s => s && s.length === 8 && +s.slice(4) > 1900 && +s.slice(2, 4) >= 1 && +s.slice(2, 4) <= 12 ? [+s.slice(4), +s.slice(2, 4)] : null;
const mtxt = m => String(m[1]).padStart(2, "0") + "/" + m[0];
const eur = (x, d = 2) => x.toLocaleString("fr-FR", {minimumFractionDigits: d, maximumFractionDigits: d}).replace(/\u202f/g, "\u00a0");
const smicDe = (a, m) => { let v = SMIC[0][1]; for (const [k, x] of SMIC) if (k <= a * 100 + m) v = x; return v; };
const zoneDe = cp => /^97[124]/.test(cp) ? "B" : /^97[36]/.test(cp) ? "C" : "A";

/* ---------- lecture : une ligne par salarié, mois de paiement et établissement ---------- */
function lignesPaie(decls, ident, initiales) {
  const out = [];
  for (const d of decls) for (const i of d.individus) {
    const [nir, sal] = ident(i["30"], initiales), cs = i["40"] || [], disp = cs.map(c => c["008"] || "");
    const zone = zoneDe(d.ent["S21.G00.11.004"] || d.ent["S21.G00.06.005"] || "");
    const par = new Map();
    for (const b of i.bases) {
      const code = b.champs["001"]; if (code !== "03" && code !== "04" && !b.composants.some(c => c["001"] === "91")) continue;
      const pay = moisDe(b.versement && b.versement["001"]), m = pay || d.mois, k = m.join("-");
      if (!par.has(k)) par.set(k, {d, siren: d.siren, nic: d.nic, dsn: d.mois, paye: m, sansDate: !pay, zone, nir, sal, matricule: [...new Set(cs.map(c => c["009"]).filter(Boolean))].join(", "), emploi: (cs[0] || {})["006"] || "",
        mandataire: cs.some(c => c["007"] === "80"), apprenti: disp.length > 0 && disp.every(x => x === "64" || x === "65"), aide: disp.length > 0 && disp.every(x => x === "41" || x === "42"), brut: null, csg: null, decl: null});
      const L = par.get(k), v = nb(b.champs["004"]);
      if (code === "03" && v !== null) L.brut = r2((L.brut || 0) + v);
      if (code === "04" && v !== null) L.csg = r2((L.csg || 0) + v);
      for (const c of b.composants) if (c["001"] === "91" && nb(c["004"]) !== null) L.decl = r2((L.decl || 0) + nb(c["004"]));
    }
    for (const L of par.values()) { if (L.decl === 0 && (L.brut || L.csg)) L.decl = null; // 0.00 écrit par défaut : donnée absente
      if (L.csg === 0 && L.brut) L.csg = null;
      L.nature = L.apprenti ? "Apprenti" : L.csg === null ? "Sans base CSG" : "Salarié"; out.push(L); }
  }
  return out;
}
/* sociétés et années de paiement présentes dans les DSN */
function perimetre(A, retenir) {
  const {decls, ecartees} = retenir(A.decls), m = new Map();
  for (const d of decls) { if (!m.has(d.siren)) m.set(d.siren, {siren: d.siren, soc: A.code_soc[d.siren], annees: new Map()});
    for (const i of d.individus) for (const v of i["50"] || []) { const p = moisDe(v["001"]) || d.mois; const s = m.get(d.siren).annees; if (!s.has(p[0])) s.set(p[0], new Set()); s.get(p[0]).add(p[1]); } }
  return {decls, ecartees, societes: [...m.values()].map(s => { const an = [...s.annees].map(([a, x]) => ({annee: a, mois: x.size})).sort((a, b) => b.annee - a.annee);
    return {siren: s.siren, soc: s.soc, annees: an, defaut: an.slice().sort((a, b) => b.mois - a.mois || b.annee - a.annee)[0]?.annee}; }).sort((a, b) => a.soc.localeCompare(b.soc))};
}

/* ---------- rapport d'assujettissement (ligne 12) ---------- */
function rapport(P) {
  if (P.mode === "total") return {brut: 100, entier: 100, H: 100, detail: "Aucune recette ouvrant droit à déduction de la TVA : 100 %"};
  let x = P.mode === "ca" ? (P.caTotal > 0 && P.caExo !== null && P.caExo >= 0 && P.caExo <= P.caTotal ? P.caExo / P.caTotal * 100 : null) : nb(P.rapport);
  if (x === null || x < 0 || x > 100) return {brut: null, entier: null, H: null, detail: P.mode === "ca" ? "Renseignez les recettes : la part sans droit à déduction ne peut pas dépasser le total" : "Renseignez un rapport entre 0 et 100 %"};
  const e = Math.floor(x + 1e-9), H = e <= 10 ? 0 : e < 20 ? 2 * (e - 10) : e;
  return {brut: x, entier: e, H, detail: `Rapport ${eur(x)} %, retenu ${e} %` + (e <= 10 ? " : la société n'est pas redevable (au moins 90 % de recettes soumises à la TVA)" : e < 20 ? ` : ramené à ${H} % par la table de la notice` : "")};
}

/* ---------- liquidation : lignes du 2502-SD ---------- */
function liquider(B, H, b, P) {
  const t = (x, k) => r0(x * TAUX[k] / 100), L = {A: r0(B.A), A1: r0(B.A1), A2: r0(B.A2), B: r0(B.B), C: r0(B.C)};
  L.D0 = t(L.A, "A"); L.D1 = t(L.A1, "A1"); L.D2 = t(L.A2, "A2"); L.E = t(L.B, "B"); L.F = t(L.C, "C");
  L.G = L.D0 + L.D1 + L.D2 + L.E + L.F; L.H = H; L.I = r0(L.G * H / 100);
  L.J = L.I <= FRANCHISE ? L.I : 0; L.K = L.I > FRANCHISE && L.I <= DECOTE ? r0((DECOTE - L.I) * 0.75) : 0;
  L.L = P.abattement ? Math.min(b.abattement, L.I - L.J - L.K) : 0; L.M = L.I - L.J - L.K - L.L;
  L.N = r0(P.acomptes || 0); L.T = r0(P.soldeVerse || 0); L.U = r0(P.rembDemande || 0);
  const s = L.M - L.N - L.T + L.U; L.P = Math.max(s, 0); L.Q = Math.max(-s, 0);
  return L;
}
const LIGNES = [
  ["01", "A", "Base au taux normal, métropole"], ["02", "A1", "Base au 1er taux majoré, métropole"], ["03", "A2", "Base au 2e taux majoré, métropole"],
  ["04", "B", "Base Guadeloupe, Martinique, La Réunion"], ["05", "C", "Base Guyane, Mayotte"],
  ["06", "D0", "A × 4,25 %"], ["07", "D1", "A1 × 4,25 %"], ["08", "D2", "A2 × 9,35 %"], ["09", "E", "B × 2,95 %"], ["10", "F", "C × 2,55 %"],
  ["11", "G", "Total D0 + D1 + D2 + E + F"], ["12", "H", "Pourcentage d'imposition (rapport d'assujettissement)"], ["13", "I", "Total de la taxe brute (G × H)"],
  ["14", "J", "Franchise : ligne 13 si elle ne dépasse pas 1 200 €"], ["15", "K", "Décote : (2 040 - ligne 13) × 3/4 si la ligne 13 est comprise entre 1 200 € et 2 040 €"],
  ["16", "L", "Abattement des employeurs visés à l'article 1679 A du CGI"], ["17", "M", "Taxe nette avant imputation des acomptes"],
  ["18", "N", "Acomptes déjà versés ou excédents reportés"], ["26", "T", "Déclaration initiale déposée : solde déjà versé"], ["27", "U", "Déclaration initiale déposée : remboursement déjà demandé"],
  ["20", "P", "Solde à acquitter"], ["21", "Q", "Excédent de versement (à répartir en lignes 22, 22 bis et 23)"]];

/* ---------- calcul complet pour une société et une année ---------- */
function calculer(A, ident, retenir, siren, annee, P0) {
  const P = Object.assign({}, DEFAUT, P0 || {}), {decls, ecartees} = retenir(A.decls), ds = decls.filter(d => d.siren === siren);
  const toutes = lignesPaie(ds, ident, A.P && A.P.initiales), L = toutes.filter(x => x.paye[0] === annee), hors = toutes.length - L.length;
  const ref = BAREMES[annee], base = ref || BAREMES[DERNIER];
  const b = {s1: nb(P.s1) ?? base.s1, s2: nb(P.s2) ?? base.s2, abattement: nb(P.abattementMax) ?? base.abattement, provisoire: !ref, cerfa: ref ? ref.cerfa : "à confirmer"};
  const alertes = [], alerte = (n, t) => alertes.push({niveau: n, texte: t});
  // apprentis : exonération jusqu'à 10 salariés (apprentis non comptés)
  const parMois = new Map(); for (const x of L) if (!x.apprenti && !x.mandataire) { const k = x.paye[1]; if (!parMois.has(k)) parMois.set(k, new Set()); parMois.get(k).add(x.nir); }
  const effectif = parMois.size ? somme([...parMois.values()].map(s => s.size)) / parMois.size : 0;
  const appExo = P.apprentis === "exo" || (P.apprentis === "auto" && effectif <= 10), pmss = PMSS[annee] || PMSS[2027];
  // salariés : une ligne par salarié et par zone de taux
  const m = new Map();
  for (const x of L) {
    x.smic = smicDe(annee, x.paye[1]);
    x.avant = x.nature === "Apprenti" ? (appExo ? 0 : Math.max(0, r2((x.brut || 0) - r2(0.11 * x.smic)))) : x.nature === "Sans base CSG" ? (x.brut ?? x.decl ?? 0) : x.csg;
    const k = x.nir + "|" + x.zone; if (!m.has(k)) m.set(k, {nir: x.nir, sal: x.sal, zone: x.zone, lignes: []}); m.get(k).lignes.push(x);
  }
  const salaries = [...m.values()].sort((a, c) => a.sal.localeCompare(c.sal) || a.nir.localeCompare(c.nir) || a.zone.localeCompare(c.zone));
  salaries.forEach((s, n) => {
    const S = s.lignes, N = S.filter(x => x.nature === "Salarié"), rem = [];
    s.n = n + 1; S.forEach(x => x.n = s.n); s.matricule = [...new Set(S.map(x => x.matricule).filter(Boolean))].join(", "); s.emploi = S[S.length - 1].emploi;
    s.brut = r2(somme(S.map(x => x.brut || 0))); s.csg = r2(somme(S.map(x => x.csg || 0))); s.avant = r2(somme(S.map(x => x.avant)));
    s.brutN = r2(somme(N.map(x => x.brut || 0))); s.csgN = r2(somme(N.map(x => x.csg))); s.moisN = new Set(N.map(x => x.paye[1])).size; s.plafond = r2(4 * pmss * s.moisN);
    // réduction de 1,75 % à réintégrer : sur le brut, dans la limite de 4 plafonds, et jamais plus que la base CSG ne le permet
    s.reint = r2(Math.max(0, Math.min(s.brutN, s.plafond, s.csgN / 0.9825)) * 0.0175);
    s.decl = S.some(x => x.decl !== null) ? r2(somme(S.map(x => x.decl || 0))) : null;
    s.ajust = nb(P.ajust[s.nir + "|" + s.zone]) || 0;
    s.calc = r2(s.avant + s.reint); s.source = P.source === "91" && s.decl !== null ? "Base déclarée (79, code 91)" : "Reconstituée";
    s.base = r2((s.source === "Reconstituée" ? s.calc : s.decl) + s.ajust);
    s.auto = S.every(x => x.aide); s.exclu = P.exclus[s.nir] ?? s.auto;
    s.ret = s.exclu ? 0 : s.base;
    s.b1 = s.zone === "A" ? r2(Math.min(Math.max(s.ret - b.s1, 0), b.s2 - b.s1)) : 0; s.b2 = s.zone === "A" ? r2(Math.max(s.ret - b.s2, 0)) : 0;
    s.taxe = r2(s.zone === "A" ? (s.ret * 4.25 + s.b1 * 4.25 + s.b2 * 9.35) / 100 : s.ret * TAUX[s.zone] / 100);
    s.ecart = s.decl === null ? null : r2(s.decl - s.calc);
    const nm = S.filter(x => x.nature === "Sans base CSG").length, na = S.filter(x => x.nature === "Apprenti").length;
    if (s.auto) rem.push("Contrat aidé (CAE) : exclu d'office, à confirmer");
    if (na) rem.push(appExo ? `Apprenti : ${na} mois exonéré(s)` : `Apprenti : ${na} mois, brut moins 11 % du SMIC`);
    if (nm) rem.push(`${nm} mois sans base CSG (78, code 04) : brut retenu, à vérifier`);
    if (S.some(x => x.mandataire)) rem.push("Mandataire social : dans l'assiette s'il est assimilé salarié");
    if (s.csgN < 0.9825 * Math.min(s.brutN, s.plafond) + Math.max(0, s.brutN - s.plafond) - Math.max(5, s.brutN * 0.005)) rem.push("Base CSG inférieure au brut attendu : à vérifier");
    if (s.calc < 0) rem.push("Base annuelle négative : à vérifier");
    if (s.ecart !== null && Math.abs(s.ecart) > 1) rem.push("Base déclarée différente de la base reconstituée");
    s.remarques = rem;
  });
  const inc = salaries.filter(s => !s.exclu), T = z => somme(inc.filter(s => s.zone === z).map(s => s.ret));
  const bases = {A: r2(T("A")), A1: r2(somme(inc.map(s => s.b1))), A2: r2(somme(inc.map(s => s.b2))), B: r2(T("B")), C: r2(T("C"))};
  const R = rapport(P), F = liquider(bases, R.H ?? 0, b, P);
  // contrôles
  if (R.H === null) alerte("bloquant", R.detail); else if (R.H === 0) alerte("info", R.detail);
  const mois = new Set(L.map(x => x.paye[1])), manque = Array.from({length: 12}, (_, i) => i + 1).filter(k => !mois.has(k));
  if (manque.length) alerte("bloquant", `Année incomplète : aucune paie versée en ${manque.map(k => String(k).padStart(2, "0")).join(", ")}/${annee}. Le calcul ne porte que sur les mois présents.`);
  else for (const nic of new Set(ds.map(d => d.nic))) { const v = new Set(L.filter(x => x.nic === nic).map(x => x.paye[1])), q = [...mois].filter(k => !v.has(k)).sort((a, c) => a - c); if (q.length) alerte("vérifier", `Établissement ${nic} : pas de paie versée en ${q.map(k => String(k).padStart(2, "0")).join(", ")}/${annee}`); }
  if (hors) alerte("info", `${hors} ligne(s) de paie versée(s) hors de ${annee}, non retenue(s) : la taxe suit la date de paiement. Avec un décalage de paie, la DSN de décembre ${annee - 1} est aussi nécessaire.`);
  if (L.some(x => x.sansDate)) alerte("vérifier", "Date de versement absente pour certaines lignes : mois de la DSN retenu.");
  if (!ref) alerte("bloquant", `Barème ${annee} absent de l'outil : seuils ${DERNIER} repris à titre provisoire, à remplacer dans les réglages.`);
  const ec = ecartees.filter(([p]) => (A.decls.find(d => d.path === p) || {}).siren === siren); ec.forEach(([p, r]) => alerte("vérifier", `Fichier écarté, ${p} : ${r}`));
  const nsc = salaries.filter(s => !s.exclu && s.lignes.some(x => x.nature === "Sans base CSG")).length; if (nsc) alerte("vérifier", `${nsc} salarié(s) avec au moins un mois sans base CSG : le brut a été retenu.`);
  if (salaries.some(s => s.lignes.some(x => x.apprenti))) alerte("vérifier", `Apprentis ${appExo ? "exonérés" : "taxés sur le brut moins 11 % du SMIC"}` + (P.apprentis === "auto" ? ` : effectif moyen lu ${eur(effectif, 1)} hors apprentis, seuil de 10 salariés` : " (choix manuel)"));
  // ce que la DSN déclare à l'année : bloc 44
  const fisc = ds.flatMap(d => d.fiscal.filter(f => +f["003"] === annee)), lit = c => { const v = fisc.filter(f => f["001"] === c).map(f => nb(f["002"])).filter(x => x !== null); return v.length ? r2(somme(v)) : null; };
  const declare = {assujetti: fisc.some(f => f["001"] === "009"), non: fisc.some(f => f["001"] === "010"), A: lit("009"), A1: lit("015"), A2: lit("016")};
  const compare = [["Base au taux normal", declare.A, bases.A + bases.B + bases.C], ["Base au 1er taux majoré", declare.A1, bases.A1], ["Base au 2e taux majoré", declare.A2, bases.A2]]
    .map(([l, d, c]) => ({libelle: l, declare: d, calcule: r2(c), ecart: d === null ? null : r2(d - c)}));
  if (declare.non && F.I > 0) alerte("vérifier", `La DSN déclare un non-assujettissement à la taxe sur les salaires pour ${annee} (bloc 44, code 010), alors que le rapport saisi donne une taxe.`);
  if (!declare.assujetti && !declare.non && mois.has(12)) alerte("vérifier", `Aucune déclaration de taxe sur les salaires pour ${annee} dans les DSN (bloc 44, codes 009 ou 010).`);
  compare.forEach(c => { if (c.ecart !== null && Math.abs(c.ecart) > Math.max(2, inc.length)) alerte("vérifier", `${c.libelle} : ${eur(c.declare)} € déclarés dans la DSN, ${eur(c.calcule)} € recalculés, écart ${eur(c.ecart)} €`); });
  const ent = (ds[ds.length - 1] || {ent: {}}).ent;
  return {P, siren, soc: A.code_soc[siren], nic: ent["S21.G00.06.002"] || "", annee, b, pmss, rapport: R, appExo, effectif, salaries, bases, F, lignes: L, mois: [...mois].sort((a, c) => a - c), alertes, declare, compare,
    dispense: R.H !== null && F.M === 0, exclus: salaries.length - inc.length, totalExclu: r2(somme(salaries.filter(s => s.exclu).map(s => s.base)))};
}

/* ---------- classeur : toutes les étapes en formules ---------- */
async function ecrireExcel(ExcelJS, C, code) {
  const wb = new ExcelJS.Workbook(); wb.creator = "Lecture DSN"; wb.calcProperties.fullCalcOnLoad = true;
  const ACC = "FF0D6656", SAISIE = {type: "pattern", pattern: "solid", fgColor: {argb: "FFFFF6D6"}}, EUR = "#,##0.00", E0 = "#,##0";
  const head = (ws, row) => { const r = ws.addRow(row); r.font = {bold: true, color: {argb: "FFFFFFFF"}}; r.alignment = {wrapText: true, vertical: "middle"}; r.eachCell(c => c.fill = {type: "pattern", pattern: "solid", fgColor: {argb: ACC}}); return r; };
  const larg = (ws, l) => l.forEach((w, i) => ws.getColumn(i + 1).width = w), f = (formula, result) => ({formula, result});
  const w1 = wb.addWorksheet("2502-SD"), wp = wb.addWorksheet("Paramètres"), ws = wb.addWorksheet("Salariés"), wd = wb.addWorksheet("Détail mensuel"), wc = wb.addWorksheet("Contrôles et sources");
  const F = C.F, P = C.P, nS = C.salaries.length, nD = C.lignes.length, s1 = 2, sN = nS + 1, dN = nD + 1;
  // Paramètres (les cellules jaunes se modifient, le reste suit)
  wp.addRow([`Paramètres, taxe sur les salaires ${C.annee}`]).font = {bold: true, size: 14}; wp.addRow(["Les cellules jaunes se modifient : tout le classeur se recalcule."]); wp.addRow([]); head(wp, ["Paramètre", "Valeur", "Précision"]);
  const par = (l, v, n, fmt, saisie = true) => { const r = wp.addRow([l, v, n]); if (fmt) r.getCell(2).numFmt = fmt; if (saisie) r.getCell(2).fill = SAISIE; r.getCell(3).alignment = {wrapText: true}; return `Paramètres!$B$${r.number}`; };
  const p = {s1: par("Seuil du 1er taux majoré", C.b.s1, "Rémunération annuelle par salarié", E0), s2: par("Seuil du 2e taux majoré", C.b.s2, "Rémunération annuelle par salarié", E0)};
  p.H = par("Pourcentage d'imposition (ligne 12)", C.rapport.H ?? 0, C.rapport.detail, "0");
  p.ab = par("Abattement de l'article 1679 A applicable", P.abattement ? "Oui" : "Non", "Oui ou Non"); p.abm = par("Montant de l'abattement", C.b.abattement, "", E0);
  p.app = par("Apprentis exonérés", C.appExo ? "Oui" : "Non", "Oui jusqu'à 10 salariés ; sinon brut moins 11 % du SMIC");
  p.pmss = par("Plafond mensuel de la sécurité sociale", C.pmss, "La réduction de 1,75 % de la base CSG s'arrête à 4 plafonds", E0);
  p.N = par("Acomptes versés (ligne 18)", F.N, "Relevés 2501 de l'année et excédent reporté", E0); p.T = par("Solde déjà versé (ligne 26)", F.T, "Si une déclaration initiale a été déposée", E0); p.U = par("Remboursement déjà demandé (ligne 27)", F.U, "Si une déclaration initiale a été déposée", E0);
  larg(wp, [46, 16, 90]);
  ["ab", "app"].forEach(k => wp.getCell(p[k].split("!")[1].replace(/\$/g, "")).dataValidation = {type: "list", allowBlank: false, formulae: ['"Oui,Non"']});
  // Détail mensuel
  head(wd, ["N°", "Salarié", "Payé en", "DSN de", "Établissement", "Zone", "Nature", "Brut (78, code 03)", "Base CSG (78, code 04)", "Base taxe déclarée (79, code 91)", "SMIC du mois", "Base avant réintégration"]);
  C.lignes.slice().sort((a, c) => a.n - c.n || a.paye[1] - c.paye[1] || a.nic.localeCompare(c.nic)).forEach((x, i) => { const r = i + 2;
    const row = wd.addRow([x.n, x.sal, mtxt(x.paye), mtxt(x.dsn), x.nic, x.zone, x.nature, x.brut, x.csg, x.decl, x.smic,
      f(`IF(G${r}="Apprenti",IF(${p.app}="Oui",0,MAX(0,ROUND(H${r}-ROUND(0.11*K${r},2),2))),IF(G${r}="Sans base CSG",IF(H${r}<>"",H${r},J${r}),I${r}))`, x.avant)]);
    for (let c = 8; c <= 12; c++) row.getCell(c).numFmt = EUR; });
  wd.views = [{state: "frozen", ySplit: 1, xSplit: 2}]; wd.autoFilter = {from: {row: 1, column: 1}, to: {row: 1, column: 12}}; larg(wd, [6, 16, 10, 10, 14, 7, 15, 15, 15, 17, 12, 17]);
  // Salariés
  head(ws, ["N°", "Salarié", "Matricule", "Emploi", "Zone", "Inclus dans le calcul", "Brut annuel", "Base CSG annuelle", "Base avant réintégration", "Mois payés (hors apprentissage)", "Réduction de 1,75 % réintégrée", "Ajustement saisi", "Base de la taxe", "Base retenue", "Fraction au 1er taux majoré", "Fraction au 2e taux majoré", "Taxe avant rapport", "Taxe après rapport", "Base déclarée en DSN", "Écart déclaré - reconstitué", "Remarques"]);
  const det = (c, r, n) => `SUMIFS('Détail mensuel'!$${c}$2:$${c}$${dN},'Détail mensuel'!$A$2:$A$${dN},$A${r}${n ? `,'Détail mensuel'!$G$2:$G$${dN},"Salarié"` : ""})`;
  C.salaries.forEach((s, i) => { const r = i + 2, direct = s.source !== "Reconstituée";
    const row = ws.addRow([s.n, s.sal, s.matricule, s.emploi, s.zone, s.exclu ? "Non" : "Oui", f(det("H", r), s.brut), f(det("I", r), s.csg), f(det("L", r), s.avant), s.moisN,
      f(`ROUND(MAX(0,MIN(${det("H", r, 1)},4*${p.pmss}*J${r},${det("I", r, 1)}/0.9825))*0.0175,2)`, s.reint), s.ajust,
      direct ? f(`ROUND(S${r}+L${r},2)`, s.base) : f(`ROUND(I${r}+K${r}+L${r},2)`, s.base), f(`IF(F${r}="Oui",M${r},0)`, s.ret),
      f(`IF(E${r}="A",MIN(MAX(N${r}-${p.s1},0),${p.s2}-${p.s1}),0)`, s.b1), f(`IF(E${r}="A",MAX(N${r}-${p.s2},0),0)`, s.b2),
      f(`ROUND(IF(E${r}="A",N${r}*4.25%+O${r}*4.25%+P${r}*9.35%,IF(E${r}="B",N${r}*2.95%,N${r}*2.55%)),2)`, s.taxe), f(`ROUND(Q${r}*${p.H}/100,2)`, r2(s.taxe * F.H / 100)),
      s.decl, s.decl === null ? null : f(`ROUND(S${r}-I${r}-K${r},2)`, s.ecart), s.remarques.join(" ; ")]);
    [7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].forEach(c => row.getCell(c).numFmt = EUR); row.getCell(6).fill = SAISIE; row.getCell(12).fill = SAISIE; row.getCell(6).dataValidation = {type: "list", allowBlank: false, formulae: ['"Oui,Non"']}; });
  if (nS) { const t = ws.addRow(["", "Total"]); t.font = {bold: true}; const val = {G: "brut", H: "csg", I: "avant", K: "reint", L: "ajust", M: "base", N: "ret", O: "b1", P: "b2", Q: "taxe"};
    for (const [c, k] of Object.entries(val)) { const x = t.getCell(c); x.value = f(`SUM(${c}${s1}:${c}${sN})`, r2(somme(C.salaries.map(s => s[k])))); x.numFmt = EUR; }
    const x = t.getCell("R"); x.value = f(`SUM(R${s1}:R${sN})`, r2(somme(C.salaries.map(s => r2(s.taxe * F.H / 100))))); x.numFmt = EUR; }
  ws.views = [{state: "frozen", ySplit: 1, xSplit: 2}]; ws.autoFilter = {from: {row: 1, column: 1}, to: {row: 1, column: 21}}; larg(ws, [6, 16, 13, 24, 7, 11, 14, 14, 14, 13, 14, 12, 14, 14, 14, 14, 13, 13, 14, 14, 70]); ws.getRow(1).height = 46;
  // Lignes du formulaire
  w1.addRow([`Taxe sur les salaires ${C.annee} : lignes du formulaire 2502-SD`]).font = {bold: true, size: 14};
  w1.addRow([`${C.soc}, SIREN ${C.siren}. Dossier ${code}. Cerfa ${C.b.cerfa}. Montants à reporter dans la télédéclaration, secteur unique.`]);
  w1.addRow([C.alertes.some(a => a.niveau === "bloquant") ? "Calcul incomplet : voir l'onglet « Contrôles et sources » avant tout report." : "Module en test : chaque montant se vérifie avant dépôt."]).font = {bold: true, color: {argb: "FFB2461A"}};
  w1.addRow([]); head(w1, ["Ligne", "Case", "Libellé", "Montant"]);
  const at = {}; LIGNES.forEach(([n, c], i) => at[c] = `D${6 + i}`);
  const sumZ = (c, z) => `ROUND(SUMIFS(Salariés!$${c}$${s1}:$${c}$${Math.max(sN, 2)},Salariés!$E$${s1}:$E$${Math.max(sN, 2)},"${z}"),0)`;
  const FO = {A: sumZ("N", "A"), A1: sumZ("O", "A"), A2: sumZ("P", "A"), B: sumZ("N", "B"), C: sumZ("N", "C"), D0: `ROUND(${at.A}*4.25%,0)`, D1: `ROUND(${at.A1}*4.25%,0)`, D2: `ROUND(${at.A2}*9.35%,0)`, E: `ROUND(${at.B}*2.95%,0)`, F: `ROUND(${at.C}*2.55%,0)`,
    G: `SUM(${at.D0}:${at.F})`, H: p.H, I: `ROUND(${at.G}*${at.H}/100,0)`, J: `IF(${at.I}<=1200,${at.I},0)`, K: `IF(AND(${at.I}>1200,${at.I}<=2040),ROUND((2040-${at.I})*0.75,0),0)`, L: `IF(${p.ab}="Oui",MIN(${p.abm},${at.I}-${at.J}-${at.K}),0)`, M: `${at.I}-${at.J}-${at.K}-${at.L}`,
    N: p.N, T: p.T, U: p.U, P: `MAX(0,${at.M}-${at.N}-${at.T}+${at.U})`, Q: `MAX(0,${at.N}+${at.T}-${at.U}-${at.M})`};
  LIGNES.forEach(([n, c, l]) => { const r = w1.addRow([n, c, l, f(FO[c], F[c])]); r.getCell(4).numFmt = c === "H" ? '0" %"' : E0; r.getCell(3).alignment = {wrapText: true}; if (["G", "I", "M", "P", "Q"].includes(c)) r.font = {bold: true}; });
  larg(w1, [8, 8, 78, 16]);
  // Contrôles
  head(wc, ["Niveau", "Constat"]); (C.alertes.length ? C.alertes : [{niveau: "info", texte: "Aucune alerte"}]).forEach(a => wc.addRow([a.niveau, a.texte]));
  wc.addRow([]); head(wc, ["Comparaison", "Détail", "Déclaré en DSN (bloc 44)", "Recalculé", "Écart"]); C.compare.forEach(c => { const r = wc.addRow(["Annuel", c.libelle, c.declare === null ? "Non déclaré" : c.declare, c.calcule, c.ecart]); [3, 4, 5].forEach(k => r.getCell(k).numFmt = EUR); });
  wc.addRow([]); head(wc, ["Règle", "Source"]); SRC.forEach(s => wc.addRow(s));
  larg(wc, [28, 130, 22, 16, 14]); wc.eachRow(r => r.getCell(2).alignment = {wrapText: true, vertical: "top"});
  return wb.xlsx.writeBuffer();
}

/* ---------- PDF : report des lignes, sans imiter l'imprimé officiel ---------- */
function pdf(jsPDF, C, code) {
  const doc = new jsPDF({unit: "mm", format: "a4", compress: true}), ACC = [13, 102, 86], M = 15, net = s => String(s).replace(/[\u202f\u00a0]/g, " "), F = C.F;
  doc.setFillColor(...ACC); doc.rect(0, 0, 210, 3, "F"); doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(25); doc.text(`Taxe sur les salaires ${C.annee}`, M, 17);
  doc.setFontSize(11); doc.text("Report des lignes de la déclaration annuelle 2502-SD", M, 23.5); doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(80);
  const intro = [`Société : ${C.soc}, SIREN ${C.siren}${C.nic ? ", siège " + C.nic : ""}. Dossier : ${code}.`, `Cerfa ${C.b.cerfa}. Année entière, secteur unique. ${C.rapport.detail}.`,
    "Document de préparation établi par Lecture DSN (module en test). Il ne remplace pas le formulaire : la déclaration se dépose en ligne."];
  let y = 30; for (const t of intro) for (const l of doc.splitTextToSize(net(t), 180)) { doc.text(l, M, y); y += 4.3; }
  const bloc = C.alertes.filter(a => a.niveau === "bloquant"); if (bloc.length) { doc.setTextColor(178, 70, 26); doc.setFont("helvetica", "bold"); for (const a of bloc) for (const l of doc.splitTextToSize(net("Calcul incomplet. " + a.texte), 180)) { doc.text(l, M, y + 1); y += 4.3; } doc.setFont("helvetica", "normal"); }
  const T = {"01": "I. Liquidation de la taxe", "14": "II. Mesures d'allègement", "18": "III. Paiement ou excédent"}, corps = [];
  for (const [n, c, l] of LIGNES) { if (T[n]) corps.push([{content: T[n], colSpan: 4, styles: {fontStyle: "bold", fillColor: [225, 239, 235], textColor: 25}}]); const g = ["G", "I", "M", "P", "Q"].includes(c) ? {fontStyle: "bold"} : {};
    corps.push([{content: n, styles: g}, {content: c, styles: g}, {content: net(l), styles: g}, {content: net(c === "H" ? F.H + " %" : eur(F[c], 0) + " €"), styles: {...g, halign: "right"}}]); }
  const opt = {theme: "grid", margin: {left: M, right: M}, styles: {fontSize: 8.8, cellPadding: 1.5, lineColor: [215, 212, 204], textColor: 40}, headStyles: {fillColor: ACC, textColor: 255}};
  doc.autoTable({...opt, startY: y + 2, head: [["Ligne", "Case", "Libellé", "Montant"]], body: corps, columnStyles: {0: {cellWidth: 14}, 1: {cellWidth: 14}, 3: {cellWidth: 34}}});
  y = doc.lastAutoTable.finalY + 6; doc.setFontSize(9); doc.setTextColor(60);
  const fin = [`${C.salaries.length - C.exclus} ligne(s) salarié retenue(s), ${C.exclus} exclue(s) pour ${eur(C.totalExclu)} € de base.`];
  if (C.dispense && !bloc.length) fin.push("Taxe nette nulle : la déclaration annuelle n'est pas exigée lorsque la taxe ne dépasse pas la franchise ou l'abattement (CGI, annexe III, art. 369, 5).");
  fin.push(...C.alertes.filter(a => a.niveau === "vérifier").map(a => "À vérifier : " + a.texte));
  for (const t of fin) for (const l of doc.splitTextToSize(net(t), 180)) { if (y > 285) { doc.addPage(); y = 18; } doc.text(l, M, y); y += 4.3; }
  return doc.output("arraybuffer");
}
const API = {BAREMES, DERNIER, DEFAUT, ZONES, LIGNES, SRC, SMIC, perimetre, rapport, liquider, calculer, ecrireExcel, pdf, eur, mtxt};
if (typeof module !== "undefined" && module.exports) module.exports = API; else G.TS = API;
})(typeof window !== "undefined" ? window : globalThis);
