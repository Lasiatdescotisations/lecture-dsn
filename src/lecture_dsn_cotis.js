/* Contre-calcul des cotisations à partir des DSN — module en test, lot 1 : cohérence interne.
   Aucun recalcul indépendant ici (modele-social viendra ensuite) : on confronte la DSN à elle-même et au plafond.
   Tout le calcul a lieu dans le navigateur. Une donnée manquante donne « non contrôlé », jamais zéro. */
(function (G) {
"use strict";
const DAY = 86400000;
/* Plafond mensuel de la sécurité sociale. 2027 : arrêté du 18 novembre 2026 (JORFTEXT000055159295). */
const PMSS = {2024: 3864, 2025: 3925, 2026: 4005, 2027: 4075};
/* Cotisation maladie patronale, % : CSS D242-3. 2027 : 12,93 %, décret n° 2026-1364 du 30 décembre 2026 (JORFTEXT000055402421), périodes d'emploi à compter du 1er janvier. */
const MALADIE = {2024: 13, 2025: 13, 2026: 13, 2027: 12.93};
const REGLAGES = {
  tolMontant: 0.05,   // € : assiette × taux, parts salariale et patronale arrondies séparément
  tolAssiette: 1,     // € par ligne du bordereau : les assiettes agrégées sont arrondies à l'euro
  tolPlafond: 1,      // € par mois cumulé : arrondi du plafond proratisé
  tolTaux: 0.006};    // point de % : taux reconstitué montant / assiette
const NIVEAUX = ["Erreur certaine", "À vérifier"];
const [ERR, VERIF] = NIVEAUX;
const CONTROLES = {
  montant: "Assiette × taux = montant",
  bordereau: "Individuel = bordereau Urssaf",
  plafond: "Plafonnement des bases",
  taux: "Taux maladie, FNAL, CFP et versement mobilité"};
const COTIS = {"018": "Réduction générale (RGDU)", "040": "Assurance chômage", "045": "Accident du travail", "048": "AGS", "049": "FNAL", "068": "Solidarité autonomie (CSA)",
  "072": "CSG", "074": "Allocations familiales", "075": "Assurance maladie", "076": "Assurance vieillesse", "079": "CRDS", "081": "Versement mobilité", "082": "Versement mobilité additionnel", "100": "Dialogue social",
  "102": "Complément allocations familiales", "106": "Réduction générale, retraite complémentaire", "128": "Formation professionnelle (CFP)", "129": "CPF-CDD", "130": "Taxe d'apprentissage",
  "131": "Agirc-Arrco", "132": "Apec", "142": "Agirc-Arrco, part patronale", "907": "Complément maladie", "918": "Versement mobilité régional et rural"};
/* Cotisations dont le taux (81.007) est à renseigner : Urssaf, MSA et France Travail. Ailleurs (Agirc-Arrco, prévoyance, réductions,
   exonérations) la norme ne demande pas les trois données et des logiciels y écrivent 0.00 : rien à contrôler. */
const AVEC_TAUX = new Set(["040", "045", "048", "049", "068", "072", "074", "075", "076", "079", "081", "082", "100", "102", "115", "128", "129", "130", "133", "140", "141", "143", "907", "918"]);
const BASES = {"02": "Assiette brute plafonnée", "03": "Assiette brute déplafonnée"};
const SRC = {
  guide: "Guide Urssaf « déclarer les cotisations Urssaf en DSN » : correspondance bloc 23, blocs 78 et 81",
  table: "Libellés des codes 81.001 (cahier technique DSN 2027.1) et des CTP : rapprochement par libellé, à confirmer",
  plafond: "CSS L242-1 et R242-2 ; fiche net-entreprises « unité de mesure 40 » (bloc 53, jours calendaires du plafond)",
  montant: "Cahier technique DSN : 81.003 assiette, 81.004 montant, 81.007 taux",
  maladie: "CSS D242-3 : 13 % jusqu'en 2026, 12,93 % pour les périodes d'emploi à compter du 1er janvier 2027 (décret n° 2026-1364 du 30 décembre 2026)",
  taux: "FNAL 0,10 % ou 0,50 %, CFP 0,55 % ou 1 % ; taux de versement mobilité porté par le CTP 900 (23.003)"};
/* Rapprochements d'assiettes par cotisation : code 81.001, puis CTP et qualifiant du bordereau. */
const RAPPROCHEMENTS = [
  {code: "049", ctp: [["236", "920"], ["332", "921"]]}, {code: "040", ctp: [["772", "920"], ["423", "920"]]}, {code: "048", ctp: [["937", "920"]]},
  {code: "128", ctp: [["959", "920"], ["971", "920"]]}, {code: "100", ctp: [["027", "920"]]}, {code: "130", ctp: [["992", "920"], ["993", "920"]]}, {code: "072", ctp: [["260", "920"]]}];
/* CTP dont l'assiette reprend les bases 02 et 03, et CTP sans effet sur ces bases : tout autre CTP rend le rapprochement des bases incertain. */
const CTP_BASES = ["100", "726", "863"];
const CTP_NEUTRES = ["003", "004", "027", "096", "236", "260", "332", "423", "430", "510", "635", "668", "669", "671", "772", "801", "820", "822", "900", "901", "911", "917", "921", "927", "937", "959", "971", "987", "992", "993", "995"];

/* ---------- utilitaires ---------- */
const nb = s => { if (s === undefined || s === null || s === "") return null; const x = Number(s); return Number.isFinite(x) ? x : null; };
const r2 = x => { const y = Math.round((Math.abs(x) + 1e-9) * 100) / 100; return x < 0 ? -y : y; };
/* 0.00 sur une ligne dont le montant n'est pas nul : rubrique remplie par défaut, donc donnée absente. */
const lu = (c, champ) => { const x = nb(c[champ]); return x === 0 && nb(c["004"]) ? null : x; };
const date = s => { if (!s || s.length !== 8) return null; const t = Date.UTC(+s.slice(4), +s.slice(2, 4) - 1, +s.slice(0, 2)); return Number.isFinite(t) ? t : null; };
const mkey = m => m[0] * 100 + m[1], mtxt = m => String(m[1]).padStart(2, "0") + "/" + m[0];
const bornes = m => ({deb: Date.UTC(m[0], m[1] - 1, 1), fin: Date.UTC(m[0], m[1], 0), jours: new Date(Date.UTC(m[0], m[1], 0)).getUTCDate()});
const fr = x => x.toLocaleString("fr-FR", {minimumFractionDigits: 2, maximumFractionDigits: 2}).replace(/\u202f/g, "\u00a0");
const pc = x => String(Math.round(x * 1000) / 1000).replace(".", ",") + " %";
const somme = a => a.reduce((x, y) => x + y, 0);
const cle = l => [l.nom, l.version].filter(Boolean).join(" ") || "Logiciel non déclaré";
const courante = (d1, d2, B) => (d1 === null || d1 >= B.deb) && (d2 === null || d2 <= B.fin);
const grouper = (a, f) => { const m = new Map(); for (const x of a) { const k = f(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; };

/* ---------- choix des déclarations : mensuelles, dernière version de chaque fraction ---------- */
function retenir(decls) {
  const ecartees = [], ok = [];
  for (const d of decls) {
    const nature = d.ent["S20.G00.05.001"];
    if (!d.mois || !(d.mois[1] >= 1 && d.mois[1] <= 12)) ecartees.push([d.path, "Mois déclaré illisible"]);
    else if (nature && nature !== "01") ecartees.push([d.path, "Pas une DSN mensuelle"]);
    else if (d.nb_decl > 1) ecartees.push([d.path, `${d.nb_decl} déclarations dans le même fichier : à séparer`]);
    else ok.push(d);
  }
  const out = [];
  for (const g of grouper(ok, d => [d.siren, d.nic, mkey(d.mois), d.ent["S20.G00.05.003"] || "11"].join("|")).values()) {
    const s = g.map((d, i) => [nb(d.ent["S20.G00.05.004"]) || 0, i, d]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
    const der = s.pop();
    s.forEach(d => ecartees.push([d.path, "Remplacée par une déclaration plus récente du même mois"]));
    if (der.ent["S20.G00.05.002"] === "04") ecartees.push([der.path, "Déclaration annulée"]); else out.push(der);
  }
  return {decls: out, ecartees};
}

/* ---------- contrôles ---------- */
/* A : résultat de DSN.analyser ; S : résultat de DSN.societes (facultatif, pour l'effectif) ; ident : DSN.ident */
function controler(A, S, ident, H) {
  H = Object.assign({}, REGLAGES, H || {});
  const {decls, ecartees} = retenir(A.decls), ecarts = [], stats = {}, regul = {bases: 0, salaries: new Set()};
  for (const k in CONTROLES) stats[k] = {testes: 0, ecarts: 0, non: new Map()};
  const non = (c, raison, n = 1) => stats[c].non.set(raison, (stats[c].non.get(raison) || 0) + n);
  const ajoute = (c, d, x) => { stats[c].ecarts++;
    ecarts.push(Object.assign({controle: c, soc: A.code_soc[d.siren], siren: d.siren, nic: d.nic, mois: d.mois, logiciel: cle(d.logiciel), sal: "", nir: "", code: "", libelle: "", declare: null, attendu: null, ecart: null, unite: "€"}, x)); };
  // préparation : une fiche par salarié et par déclaration, bases du mois seulement
  const fiches = [];
  for (const d of decls) {
    const B = bornes(d.mois);
    for (const i of d.individus) {
      const [nir, sal] = ident(i["30"], A.P && A.P.initiales), f = {d, i, nir, sal, bases: [], regul: false};
      for (const b of i.bases) {
        if (courante(date(b.champs["002"]), date(b.champs["003"]), B)) f.bases.push(b);
        else { regul.bases++; regul.salaries.add(d.siren + "|" + nir); f.regul = true; }
      }
      fiches.push(f);
    }
  }
  ctlMontant(); ctlBordereau(); ctlPlafond(); ctlTaux();

  /* 1. assiette × taux = montant */
  function ctlMontant() {
    for (const f of fiches) for (const b of f.bases) for (const c of b.cotisations) {
      const code = c["001"] || "", a = lu(c, "003"), m = nb(c["004"]), t = lu(c, "007");
      if (!AVEC_TAUX.has(code)) continue;
      if (a === null || t === null || m === null) { non("montant", a === null ? "Assiette absente ou à zéro (81.003)" : t === null ? "Taux absent ou à zéro (81.007)" : "Montant absent (81.004)"); continue; }
      stats.montant.testes++;
      const att = r2(a * t / 100), e = r2(m - att);
      if (Math.abs(e) > H.tolMontant + 1e-9) ajoute("montant", f.d, {niveau: ERR, sal: f.sal, nir: f.nir, code, libelle: COTIS[code] || "Cotisation " + code, declare: m, attendu: att, ecart: e,
        detail: `${fr(a)}\u00a0€ × ${pc(t)} = ${fr(att)} € (base ${b.champs["001"] || "?"})`, source: SRC.montant});
    }
  }

  /* 2. somme des lignes individuelles = bordereau, par établissement et par mois */
  function lignesBordereau() {
    const out = new Map();
    for (const d of decls) { const B = bornes(d.mois);
      for (const b of d.bordereaux) {
        if (!courante(date(b.champs["003"]), date(b.champs["004"]), B)) continue;
        const k = d.siren + d.nic + "|" + mkey(d.mois); // 22.002 est un pseudo-SIRET (population de salariés) : ses lignes restent à l'établissement
        if (!out.has(k)) out.set(k, []); out.get(k).push(...b.lignes);
      } }
    return out;
  }
  function etablissements() { return grouper(fiches, f => f.d.siren + f.d.nic + "|" + mkey(f.d.mois)); }
  function ctlBordereau() {
    const BORD = lignesBordereau();
    for (const [k, fs] of etablissements()) {
      const L = BORD.get(k), d = fs[0].d;
      if (!L || !L.length) { non("bordereau", "Pas de bordereau Urssaf pour le mois et l'établissement"); continue; }
      const cot = code => fs.flatMap(f => f.bases.flatMap(b => b.cotisations.filter(c => c["001"] === code)));
      const lig = (ctp, q) => L.filter(l => l["001"] === ctp && (!q || l["002"] === q));
      const compare = (o) => { stats.bordereau.testes++; const e = r2(o.bord - o.indiv);
        if (Math.abs(e) > H.tolAssiette * Math.max(1, o.n) + 1e-9) ajoute("bordereau", d, {niveau: o.sur ? ERR : VERIF, code: o.code, libelle: o.libelle, declare: r2(o.bord), attendu: r2(o.indiv), ecart: e, detail: o.detail, source: o.sur ? SRC.guide : SRC.table}); };
      // bases 02 et 03 contre les CTP généraux
      const autres = [...new Set(L.map(l => l["001"]))].filter(c => !CTP_BASES.includes(c) && !CTP_NEUTRES.includes(c)).sort();
      for (const [base, q] of [["02", "921"], ["03", "920"]]) {
        const ls = CTP_BASES.flatMap(c => lig(c, q));
        if (!ls.length) { non("bordereau", `Aucun CTP ${CTP_BASES.join(", ")} (qualifiant ${q}) au bordereau`); continue; }
        if (ls.some(l => nb(l["004"]) === null)) { non("bordereau", "Assiette absente au bordereau (23.004)"); continue; }
        compare({bord: somme(ls.map(l => nb(l["004"]))), indiv: somme(fs.flatMap(f => f.bases.filter(b => b.champs["001"] === base).map(b => nb(b.champs["004"]) || 0))), n: ls.length, sur: !autres.length,
          code: "Base " + base, libelle: BASES[base], detail: `CTP ${[...new Set(ls.map(l => l["001"]))].join(" + ")}, qualifiant ${q}, contre la somme des bases ${base}` + (autres.length ? `. Autres CTP au bordereau, à prendre en compte : ${autres.join(", ")}` : "")});
      }
      // réduction générale : 81.004 (code 018) contre 668 et 671, nets de 669 et 801
      const red = cot("018"), ld = [...lig("668"), ...lig("671")], lr = [...lig("669"), ...lig("801")], val = l => nb(l["005"]) || (nb(l["004"]) ?? nb(l["005"]));
      if (red.length || ld.length || lr.length) {
        if (red.some(c => nb(c["004"]) === null)) non("bordereau", "Montant de réduction individuel absent");
        else if ([...ld, ...lr].some(l => val(l) === null)) non("bordereau", "Montant de réduction absent au bordereau");
        else compare({bord: -somme(ld.map(val)) + somme(lr.map(val)), indiv: somme(red.map(c => nb(c["004"]))), n: ld.length + lr.length, sur: true, code: "018", libelle: COTIS["018"],
          detail: `CTP 668 et 671, nets de 669 et 801, contre la somme des montants individuels (${red.length} ligne(s))`});
      }
      // versement mobilité, commune par commune
      const vm = cot("081"), lvm = lig("900");
      if (lvm.length && !vm.length) non("bordereau", "Versement mobilité au bordereau sans détail individuel (code 081)");
      else for (const insee of new Set([...vm.map(c => c["005"] || ""), ...lvm.map(l => l["006"] || "")])) {
        const v = vm.filter(c => (c["005"] || "") === insee), l = lvm.filter(x => (x["006"] || "") === insee);
        if (v.some(c => lu(c, "003") === null) || l.some(x => nb(x["004"]) === null)) { non("bordereau", "Assiette de versement mobilité absente"); continue; }
        compare({bord: somme(l.map(x => nb(x["004"]))), indiv: somme(v.map(c => nb(c["003"]))), n: l.length, sur: true, code: "081", libelle: COTIS["081"],
          detail: `Commune ${insee || "non déclarée"} : assiette du CTP 900 contre la somme des assiettes individuelles`});
      }
      // autres cotisations : assiettes
      for (const R of RAPPROCHEMENTS) {
        const cs = cot(R.code), ls = R.ctp.flatMap(([c, q]) => lig(c, q)), noms = R.ctp.map(x => x[0]).join(" ou ");
        if (!cs.length && !ls.length) continue;
        if (!cs.length) { non("bordereau", `${COTIS[R.code]} : pas de ligne individuelle (code ${R.code})`); continue; }
        if (cs.some(c => lu(c, "003") === null) || ls.some(l => nb(l["004"]) === null)) { non("bordereau", `${COTIS[R.code]} : assiette absente`); continue; }
        compare({bord: somme(ls.map(l => nb(l["004"]))), indiv: somme(cs.map(c => nb(c["003"]))), n: ls.length, sur: false, code: R.code, libelle: COTIS[R.code],
          detail: ls.length ? `Assiette du CTP ${[...new Set(ls.map(l => l["001"]))].join(" + ")} contre la somme des assiettes individuelles` : `Cotisation déclarée par salarié mais CTP ${noms} absent du bordereau`});
      }
    }
  }

  /* 3. base plafonnée = min(base déplafonnée, plafond), au mois ou en cumul depuis janvier */
  function joursPlafond(f, B) {
    // bloc 53, unité 40 : jours calendaires retenus par le logiciel pour le plafond
    // une période commencée avant le mois (embauche après la clôture de la paie) compte aussi les jours du mois précédent
    let j = 0, trouve = false, debut = B.deb;
    for (const r of f.i["51"] || []) { const d1 = date(r["001"]), d2 = date(r["002"]); if (r["011"] !== "001" || (d2 !== null && (d2 < B.deb || d2 > B.fin))) continue;
      for (const a of r.activites || []) if (a["001"] === "01" && a["003"] === "40" && nb(a["002"]) !== null) { trouve = true; j += nb(a["002"]); if (d1 !== null) debut = Math.min(debut, d1); } }
    if (trouve) return {j, declare: true, debut};
    // à défaut : présence d'après les dates de contrat, sans les absences
    const jours = new Set(), fins = f.i["62"] || [];
    for (const c of f.i["40"] || []) { const x = date(c["001"]), y = (f.i["40"].length === 1 && fins.length === 1) ? date(fins[0]["001"]) : null;
      for (let t = Math.max(B.deb, x ?? B.deb); t <= Math.min(B.fin, y ?? B.fin); t += DAY) jours.add(t); }
    return {j: jours.size, declare: false, debut: B.deb};
  }
  function quotite(f) {
    const cs = f.i["40"] || [], c = cs[0];
    if (cs.length !== 1 || (c["014"] !== "20" && !c["084"])) return {q: 1, choix: ""};
    const q = nb(c["013"]), ref = nb(c["012"]);
    return q > 0 && ref > 0 && q < ref ? {q: q / ref, choix: c["084"] || "", hc: (f.i["51"] || []).some(r => r["011"] === "018")} : {q: 1, choix: ""};
  }
  function ctlPlafond() {
    for (const lot of grouper(fiches, f => f.d.siren + "|" + f.nir + "|" + f.d.mois[0]).values()) {
      const parMois = [...grouper(lot, f => mkey(f.d.mois))].sort((a, b) => a[0] - b[0]);
      const debut = Math.min(...lot.flatMap(f => (f.i["40"] || []).map(c => date(c["001"]) ?? -Infinity)), Infinity);
      const annee = lot[0].d.mois[0], premier = Number.isFinite(debut) && new Date(debut).getUTCFullYear() === annee ? new Date(debut).getUTCMonth() + 1 : 1;
      let suivi = !lot.some(f => f.regul), attenduMois = annee * 100 + premier, nbm = 0, sorti = false;
      let justes = [0], parCumul = false; // cumuls possibles une fois corrigés les écarts déjà signalés, pour ne pas les répéter chaque mois
      const cum = {b02: 0, b03: 0, plein: 0, pro: 0};
      for (const [mk, fs] of parMois) {
        const d = fs[0].d, B = bornes(d.mois), pss = PMSS[annee];
        const js = fs.map(f => joursPlafond(f, B)), depuis = Math.min(...js.map(x => x.debut));
        // mois manquant sans perte de suivi : paie d'embauche versée le mois suivant, ou nouvelle embauche dans l'année après un départ
        const entree = Math.min(...fs.flatMap(f => (f.i["40"] || []).map(c => date(c["001"]) ?? -Infinity)), Infinity);
        if (mk !== attenduMois && !((nbm === 0 || sorti) && entree >= Date.UTC(annee, 0, 1) && depuis <= Math.max(entree, B.deb) && (entree >= B.deb || depuis < B.deb))) suivi = false;
        attenduMois = mk + 1; sorti = fs.every(f => (f.i["62"] || []).length);
        const bs = code => fs.flatMap(f => f.bases.filter(b => b.champs["001"] === code)), v02 = bs("02"), v03 = bs("03");
        const rate = r => { non("plafond", r); suivi = false; };
        if (!pss) { rate(`Plafond ${annee} absent de l'outil`); continue; }
        if (!v03.length) { rate("Base déplafonnée (03) absente"); continue; }
        if (fs.some(f => (f.i["40"] || []).some(c => c["007"] === "03"))) { rate("Intérimaire : plafond non proratisé au mois"); continue; }
        const b02 = r2(somme(v02.map(b => nb(b.champs["004"]) || 0))), b03 = r2(somme(v03.map(b => nb(b.champs["004"]) || 0)));
        const j = depuis < B.deb ? Math.max(...js.map(x => x.j)) : Math.min(B.jours, somme(js.map(x => x.j))), declare = js.every(x => x.declare);
        const qs = fs.map(quotite), Q = fs.length === 1 ? qs[0] : {q: 1, choix: ""};
        const plein = r2(pss * j / B.jours), pro = r2(plein * Q.q);
        cum.b03 = r2(cum.b03 + b03); cum.plein = r2(cum.plein + plein); cum.pro = r2(cum.pro + pro); nbm++;
        if (b03 < 0) { cum.b02 = r2(cum.b02 + b02); justes = justes.map(x => r2(x + b02)); non("plafond", "Base déplafonnée négative"); continue; }
        // valeurs admises : plafond plein ou proratisé (choix 40.084 s'il est déclaré), au mois ou en régularisation progressive
        const plafs = Q.q === 1 ? [["plein", plein, cum.plein]] : Q.choix === "01" ? [["proratisé", pro, cum.pro]] : Q.choix === "02" ? [["plein", plein, cum.plein]] : [["plein", plein, cum.plein], ["proratisé", pro, cum.pro]];
        const options = plafs.flatMap(([n, p, c]) => [{n, t: "au mois", p, v: Math.min(b03, p), tol: H.tolPlafond},
          ...(suivi && nbm > 1 ? [...new Set([...justes, cum.b02])].map(x => ({n, t: "en cumul", p: c, v: r2(Math.min(cum.b03, c) - x), tol: H.tolPlafond * nbm})) : [])]);
        const vues = parCumul && options.some(o => o.t === "en cumul") ? options.filter(o => o.t === "en cumul") : options, ok = options.filter(o => Math.abs(r2(b02 - o.v)) <= o.tol + 1e-9);
        const proche = (ok.length ? ok : vues).slice().sort((a, b) => Math.abs(b02 - a.v) - Math.abs(b02 - b.v))[0];
        const e = r2(b02 - proche.v), admis = Math.abs(e) <= proche.tol + 1e-9 || (Q.hc && b02 >= Math.min(b03, pro) - 1 && b02 <= Math.min(b03, plein) + 1);
        cum.b02 = r2(cum.b02 + b02); justes = [...new Set(justes.flatMap(x => (admis ? [b02] : options.map(o => o.v)).map(v => r2(x + v))))].slice(0, 24); stats.plafond.testes++;
        const sal = {sal: fs[0].sal, nir: fs[0].nir, code: "Base 02", libelle: BASES["02"], source: SRC.plafond};
        const jt = `${j} jour(s) sur ${B.jours}${declare ? " (bloc 53)" : " (estimé d'après le contrat, bloc 53 absent)"}`;
        if (ok.length && ok.every(o => o.t === "en cumul")) parCumul = true;
        if (!admis) {
          const complet = suivi; // sans les mois précédents, une régularisation peut expliquer un dépassement
          ajoute("plafond", d, Object.assign({niveau: v02.length && complet && (declare || b02 > proche.v) ? ERR : VERIF, declare: b02, attendu: proche.v, ecart: e,
            detail: (v02.length ? "" : "Aucune base plafonnée déclarée. ") + `Base déplafonnée ${fr(b03)} €, plafond ${proche.n} ${proche.t} ${fr(proche.p)} €, ${jt}` + (complet ? "" : ". Mois précédents absents ou régularisés : une régularisation du plafond peut l'expliquer")}, sal));
        } else if (suivi && nbm > 1 && (d.mois[1] === 12 || fs.every(f => (f.i["62"] || []).length))) {
          // fin d'année ou départ : la régularisation doit être soldée
          const cs = plafs.map(([n, , c]) => ({n, c, v: Math.min(cum.b03, c)})).sort((a, b) => Math.abs(cum.b02 - a.v) - Math.abs(cum.b02 - b.v))[0], ec = r2(cum.b02 - cs.v);
          if (Math.abs(ec) > H.tolPlafond * nbm) ajoute("plafond", d, Object.assign({niveau: VERIF, declare: cum.b02, attendu: cs.v, ecart: ec,
            detail: `Cumul depuis janvier ou l'embauche : base déplafonnée ${fr(cum.b03)} €, plafond ${cs.n} ${fr(cs.c)} €. Régularisation du plafond non soldée`}, sal));
        }
      }
    }
  }

  /* 4. taux individuels contre les taux légaux, le bordereau et l'effectif */
  function ctlTaux() {
    const BORD = lignesBordereau(), LEG = {"049": [["236", 0.5], ["332", 0.1]], "128": [["971", 1], ["959", 0.55]]};
    for (const [k, fs] of etablissements()) {
      const L = BORD.get(k) || [];
      for (const f of fs) for (const b of f.bases) for (const c of b.cotisations) {
        const code = c["001"]; if (!LEG[code] && code !== "081") continue;
        const a = lu(c, "003"), m = nb(c["004"]); let t = lu(c, "007"), tol = 1e-6, orig = "déclaré";
        if (t === null && a > 0 && m !== null) { t = m / a * 100; tol = Math.max(H.tolTaux, 0.6 / a); orig = "reconstitué (montant / assiette)"; }
        if (t === null) { non("taux", "Ni taux ni assiette et montant"); continue; }
        if (a === 0) continue;
        const x = {sal: f.sal, nir: f.nir, code, libelle: COTIS[code], unite: "%", declare: Math.round(t * 1000) / 1000, source: SRC.taux}, eg = v => Math.abs(t - v) <= tol;
        const signale = (niveau, att, detail) => ajoute("taux", f.d, Object.assign(x, {niveau, attendu: att, ecart: Math.round((t - att) * 1000) / 1000, detail}));
        if (code === "081") {
          const l = L.filter(y => y["001"] === "900" && (y["006"] || "") === (c["005"] || "") && nb(y["003"]) !== null).map(y => nb(y["003"]));
          if (!l.length) { non("taux", "Taux de versement mobilité absent du bordereau pour la commune"); continue; }
          stats.taux.testes++;
          if (!l.some(eg)) signale(ERR, l[0], `Commune ${c["005"] || "non déclarée"} : taux ${orig} ${pc(t)}, bordereau ${l.map(pc).join(" ou ")}`);
          continue;
        }
        stats.taux.testes++;
        const leg = LEG[code], au = leg.filter(y => L.some(l => l["001"] === y[0]));
        const pres = (au.length ? au : leg).slice().sort((p, q) => Math.abs(t - p[1]) - Math.abs(t - q[1]))[0];
        if (!leg.some(y => eg(y[1]))) signale(ERR, pres[1], `Taux ${orig} ${pc(t)} : les taux légaux sont ${leg.map(y => pc(y[1])).join(" et ")}`);
        else if (au.length && !au.some(y => eg(y[1]))) signale(ERR, pres[1], `Taux ${orig} ${pc(t)} alors que le bordereau porte le CTP ${pres[0]} (${pc(pres[1])})`);
      }
    }
    // maladie : cotisation (075) et complément (907) d'une même base. Seul le taux d'une autre année est signalé : des taux propres à certains salariés existent.
    for (const f of fiches) for (const b of f.bases) {
      const annee = f.d.mois[0], att = MALADIE[annee], cs = b.cotisations.filter(c => c["001"] === "075" || c["001"] === "907"), ts = cs.map(c => lu(c, "007"));
      if (!cs.some(c => c["001"] === "075")) continue;
      if (!att) { non("taux", `Maladie : taux ${annee} absent de l'outil`); continue; }
      if (ts.some(t => t === null)) { non("taux", "Maladie : taux absent ou à zéro (81.007)"); continue; }
      const t = Math.round(somme(ts) * 1000) / 1000, eg = v => Math.abs(t - v) <= 1e-6;
      if (eg(att)) { stats.taux.testes++; continue; }
      if (!Object.values(MALADIE).some(eg)) { non("taux", "Maladie : taux particulier, ni celui de l'année ni celui d'une autre"); continue; }
      stats.taux.testes++;
      ajoute("taux", f.d, {niveau: ERR, sal: f.sal, nir: f.nir, code: "075", libelle: COTIS["075"], unite: "%", declare: t, attendu: att, ecart: Math.round((t - att) * 1000) / 1000, source: SRC.maladie,
        detail: `Cotisation et complément maladie : ${pc(t)} au total, le taux ${annee} est de ${pc(att)}. Taux d'une autre année à mettre à jour dans le logiciel`});
    }
    // effectif : une ligne par société, sur les CTP du bordereau
    if (!S || !A.P) return;
    for (const s of S) {
      const ds = decls.filter(d => d.siren === s.siren); if (!ds.length || !s.eff_moy) continue;
      const vus = new Set(ds.flatMap(d => d.bordereaux.flatMap(b => b.lignes.map(l => l["001"])))), d = ds[ds.length - 1];
      for (const [code, seuil, haut, bas] of [["049", A.P.seuilFnal, "236", "332"], ["128", A.P.seuilCfp, "971", "959"]]) {
        if (!vus.has(haut) && !vus.has(bas)) { non("taux", `${COTIS[code]} : aucun CTP au bordereau`); continue; }
        stats.taux.testes++;
        const att = s.eff_moy >= seuil ? haut : bas, tx = y => LEG[code].find(z => z[0] === y)[1], autre = att === haut ? bas : haut;
        if (vus.has(autre)) ajoute("taux", d, {niveau: VERIF, code, libelle: COTIS[code], unite: "%", declare: tx(autre), attendu: tx(att), ecart: Math.round((tx(autre) - tx(att)) * 1000) / 1000, source: SRC.taux,
          detail: `CTP ${autre} déclaré alors que l'effectif moyen lu est de ${String(s.eff_moy).replace(".", ",")} (seuil ${seuil}). Gel des seuils sur 5 ans à vérifier`});
      }
    }
  }

  const ord = Object.keys(CONTROLES);
  ecarts.sort((a, b) => a.soc.localeCompare(b.soc) || mkey(a.mois) - mkey(b.mois) || ord.indexOf(a.controle) - ord.indexOf(b.controle) || a.sal.localeCompare(b.sal) || a.code.localeCompare(b.code));
  const logiciels = [...grouper(decls, d => cle(d.logiciel))].map(([nom, ds]) => { const es = ecarts.filter(e => e.logiciel === nom);
    return {nom, editeur: [...new Set(ds.map(d => d.logiciel.editeur).filter(Boolean))].join(", "), societes: new Set(ds.map(d => d.siren)).size, declarations: ds.length,
      certaines: es.filter(e => e.niveau === ERR).length, verifier: es.filter(e => e.niveau === VERIF).length, touchees: new Set(es.map(e => e.siren)).size}; }).sort((a, b) => b.certaines - a.certaines || b.verifier - a.verifier || a.nom.localeCompare(b.nom));
  return {H, ecarts, stats, logiciels, ecartees, declarations: decls.length, salaries: new Set(fiches.map(f => f.d.siren + "|" + f.nir)).size,
    regul: {bases: regul.bases, salaries: regul.salaries.size}, certaines: ecarts.filter(e => e.niveau === ERR).length, verifier: ecarts.filter(e => e.niveau === VERIF).length};
}

/* ---------- classeur ---------- */
async function ecrireExcel(ExcelJS, C, code) {
  const wb = new ExcelJS.Workbook(); wb.creator = "Lecture DSN";
  const head = (ws, row) => { const r = ws.addRow(row); r.font = {bold: true, color: {argb: "FFFFFFFF"}}; r.alignment = {wrapText: true, vertical: "middle"}; r.eachCell(c => c.fill = {type: "pattern", pattern: "solid", fgColor: {argb: "FF0D6656"}}); return r; };
  const larg = (ws, l) => l.forEach((w, i) => ws.getColumn(i + 1).width = w);
  let ws = wb.addWorksheet("Synthèse");
  ws.addRow([`Contre-calcul des cotisations : ${code} (module en test)`]).font = {bold: true, size: 14};
  ws.addRow(["Contrôles de cohérence interne de la DSN. Aucun recalcul indépendant à ce stade. Chaque écart se vérifie sur pièces."]);
  ws.addRow([]); head(ws, ["Contrôle", "Points contrôlés", "Erreurs certaines", "À vérifier", "Non contrôlés"]);
  for (const k in CONTROLES) { const es = C.ecarts.filter(e => e.controle === k); ws.addRow([CONTROLES[k], C.stats[k].testes, es.filter(e => e.niveau === ERR).length, es.filter(e => e.niveau === VERIF).length, somme([...C.stats[k].non.values()])]); }
  ws.addRow([]); head(ws, ["Logiciel émetteur", "Éditeur", "Sociétés", "Déclarations", "Erreurs certaines", "À vérifier", "Sociétés avec écart"]);
  C.logiciels.forEach(l => ws.addRow([l.nom, l.editeur, l.societes, l.declarations, l.certaines, l.verifier, l.touchees]));
  larg(ws, [44, 20, 18, 16, 18, 14, 18]);
  const feuille = (nom, L, sal) => { const w = wb.addWorksheet(nom);
    head(w, ["Société", "NIC", "Mois", ...(sal ? ["Salarié"] : []), "Niveau", "Contrôle", "Code", "Cotisation ou base", "Déclaré", "Attendu", "Écart", "Unité", "Explication", "Logiciel", "Source"]);
    L.forEach(e => { const r = w.addRow([e.soc, e.nic, mtxt(e.mois), ...(sal ? [e.sal] : []), e.niveau, CONTROLES[e.controle], e.code, e.libelle, e.declare, e.attendu, e.ecart, e.unite, e.detail, e.logiciel, e.source]);
      const c0 = sal ? 9 : 8; [c0, c0 + 1, c0 + 2].forEach(c => r.getCell(c).numFmt = e.unite === "%" ? "0.000" : "#,##0.00"); r.getCell(c0 + 4).alignment = {wrapText: true, vertical: "top"}; });
    if (!L.length) w.addRow(["Aucun écart"]);
    w.views = [{state: "frozen", ySplit: 1}]; w.autoFilter = {from: {row: 1, column: 1}, to: {row: 1, column: sal ? 15 : 14}};
    larg(w, [14, 8, 9, ...(sal ? [16] : []), 16, 34, 9, 30, 13, 13, 13, 7, 80, 24, 60]); };
  feuille("Écarts par salarié", C.ecarts.filter(e => e.sal), true);
  feuille("Écarts du bordereau", C.ecarts.filter(e => !e.sal), false);
  ws = wb.addWorksheet("Non contrôlé"); head(ws, ["Contrôle", "Raison", "Nombre"]);
  for (const k in CONTROLES) for (const [r, n] of C.stats[k].non) ws.addRow([CONTROLES[k], r, n]);
  if (C.regul.bases) ws.addRow(["Tous", "Bases de périodes antérieures (régularisations), écartées", C.regul.bases]);
  C.ecartees.forEach(([p, r]) => ws.addRow(["Fichier écarté", `${p} : ${r}`, 1]));
  larg(ws, [38, 90, 10]);
  ws = wb.addWorksheet("Règles et sources"); head(ws, ["Élément", "Valeur ou source"]);
  [["Tolérance, assiette × taux", C.H.tolMontant + " €"], ["Tolérance, bordereau", C.H.tolAssiette + " € par ligne agrégée"], ["Tolérance, plafond", C.H.tolPlafond + " € par mois cumulé"],
    ...Object.entries(PMSS).map(([a, v]) => ["Plafond mensuel " + a, v + " €"]), ...Object.entries(MALADIE).map(([a, v]) => ["Maladie, part patronale " + a, pc(v)]), ...Object.values(SRC).map(s => ["Source", s])].forEach(r => ws.addRow(r));
  larg(ws, [34, 120]);
  return wb.xlsx.writeBuffer();
}
const API = {REGLAGES, PMSS, MALADIE, CONTROLES, NIVEAUX, COTIS, SRC, retenir, controler, ecrireExcel, mtxt};
if (typeof module !== "undefined" && module.exports) module.exports = API; else G.COTIS = API;
})(typeof window !== "undefined" ? window : globalThis);
