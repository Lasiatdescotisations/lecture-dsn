#!/usr/bin/env node
/* Générateur de DSN mensuelles FICTIVES pour tester le contre-calcul.
   Usage : node outils/generer_dsn_fictives.js DOSSIER [--sans-erreurs]
   Tout est inventé : SIREN en 999, NIR au lieu de naissance inexistant (99 999), noms « FICTIF ».
   Les fichiers couvrent les rubriques lues par Lecture DSN ; ils ne passeraient pas un contrôle DSN-Val et ne doivent pas être déposés.
   Le montant de RGDU est une valeur de remplissage : il teste la concordance avec le bordereau, pas la formule. */
"use strict";
const PMSS = 4075, ANNEE = 2027, MOIS = [1, 2, 3];
const r2 = x => Math.round((x + 1e-9) * 100) / 100, p2 = n => String(n).padStart(2, "0"), eur = x => (x < 0 ? "-" : "") + Math.abs(r2(x)).toFixed(2);
const jours = m => new Date(Date.UTC(ANNEE, m, 0)).getUTCDate(), dt = (j, m, a = ANNEE) => p2(j) + p2(m) + a;
const LYON = "69123", VILLEURBANNE = "69266";

/* Salariés : brut mensuel, ou liste par mois ; entree et sortie = [jour, mois] de 2027 ; tp = heures ; proratise = choix 40.084 ; absence = {mois: jours entiers non payés} ;
   decale = embauche après la clôture de la paie, déclarée le mois suivant ; retour = [jour, mois] d'une nouvelle embauche après la sortie.
   zeros (société) = le logiciel écrit 0.00 dans les rubriques que la norme ne demande pas, comme le font des logiciels réels. */
const SOCIETES = [
  {code: "ALPHA", siren: "999000001", nic: "00011", ape: "4711F", idcc: "2216", logiciel: ["PaieFictive", "Editeur Fictif A", "12.1"], at: 1.10, petite: true, zeros: true, vm: {},
    salaries: [
      {id: "A01", brut: 2300}, {id: "A02", brut: 5200, cadre: true}, {id: "A03", brut: 1500, tp: 104, proratise: "01"},
      {id: "A04", brut: 3000, tp: 121.33, proratise: "02"}, {id: "A05", brut: [2400, 2400, 1300], entree: null, sortie: [16, 3]},
      {id: "A06", brut: [1100, 2100, 2100], entree: [16, 1], nature: "02"}, {id: "A07", brut: 900, apprenti: true},
      {id: "A08", brut: [0, 1500, 1200], entree: [28, 1], sortie: [6, 3], decale: true}, {id: "A09", brut: [2500, 0, 1500], sortie: [6, 1], retour: [15, 3]}]},
  {code: "BETA", siren: "999000002", nic: "00029", ape: "2562B", idcc: "3248", logiciel: ["GestionPaie Démo", "Editeur Fictif B", "2027.0"], at: 2.35, petite: false, vm: {[LYON]: 2.00, [VILLEURBANNE]: 1.85},
    salaries: [
      {id: "B01", brut: [9000, 3000, 3000], cadre: true}, {id: "B02", brut: [2600, 5000, 5000], entree: [18, 1], cadre: true}, {id: "B03", brut: [4600, 3200, 4600], absence: {2: 9}, cadre: true},
      ...Array.from({length: 52}, (_, i) => ({id: "B" + p2(i + 4), brut: 1950 + (i * 137) % 2900, commune: i % 3 ? LYON : VILLEURBANNE}))]},
  {code: "GAMMA", siren: "999000003", nic: "00037", ape: "6201Z", idcc: "1486", logiciel: ["PaieFictive", "Editeur Fictif A", "12.1"], at: 0.70, petite: false, fnalPetit: true, vm: {[LYON]: 2.00},
    salaries: Array.from({length: 14}, (_, i) => ({id: "C" + p2(i + 1), brut: 2500 + i * 310, cadre: i > 6}))}];

/* Erreurs injectables : une par défaut de paramétrage à repérer. controle, soc, mois et salarié : ce que le contre-calcul doit signaler. */
const ERREURS = {
  MONTANT_VIEILLESSE: {soc: "ALPHA", mois: 2, id: "A01", controle: "montant", code: "076", texte: "Vieillesse plafonnée calculée à 15,35 % au lieu du taux déclaré de 15,45 %"},
  PLAFOND_OUBLIE: {soc: "ALPHA", mois: 1, id: "A02", controle: "plafond", code: "Base 02", texte: "Cadre au-dessus du plafond : base plafonnée égale au brut"},
  PLAFOND_ENTREE: {soc: "BETA", mois: 1, id: "B02", controle: "plafond", code: "Base 02", texte: "Embauche en cours de mois : plafond non réduit aux jours de présence"},
  PLAFOND_TEMPS_PARTIEL: {soc: "ALPHA", mois: 3, id: "A03", controle: "plafond", code: "Base 02", texte: "Temps partiel : base plafonnée réduite une seconde fois par la quotité"},
  PLAFOND_BASE_BASSE: {soc: "BETA", mois: 2, id: "B01", controle: "plafond", code: "Base 02", texte: "Base plafonnée trop basse de 1 000 € un mois, juste ensuite en cumul"},
  FNAL_SALARIE: {soc: "BETA", mois: 2, id: "B10", controle: "taux", code: "049", texte: "FNAL à 0,10 % pour un salarié d'une entreprise au taux de 0,50 %"},
  VM_TAUX: {soc: "BETA", mois: 3, id: "B11", controle: "taux", code: "081", texte: "Taux de versement mobilité de l'année précédente (1,75 %)"},
  MALADIE_2026: {soc: "BETA", mois: 1, id: "B12", controle: "taux", code: "075", texte: "Cotisation maladie restée au taux de 2026 (13 %) au lieu de 12,93 %"},
  BORDEREAU_SALARIE_OUBLIE: {soc: "GAMMA", mois: 2, id: "", controle: "bordereau", code: "Base 03", texte: "Bordereau : un salarié absent de l'assiette déplafonnée du CTP 100"},
  BORDEREAU_RGDU: {soc: "GAMMA", mois: 3, id: "", controle: "bordereau", code: "018", texte: "Bordereau : réduction du CTP 671 supérieure de 150 € aux montants individuels"},
  BORDEREAU_VM_COMMUNE: {soc: "BETA", mois: 1, id: "", controle: "bordereau", code: "081", texte: "Bordereau : versement mobilité d'une commune non déclaré"}};

function nir(soc, k) { const n = `${1 + k % 2}${p2(70 + k % 30)}${p2(1 + k % 12)}99999${String(SOCIETES.indexOf(soc) * 100 + k + 1).padStart(3, "0")}`; return n; }

function generer({erreurs = []} = {}) {
  for (const e of erreurs) if (!ERREURS[e]) throw new Error("Erreur inconnue : " + e);
  const active = (nom, soc, m, id) => { const e = ERREURS[nom]; return erreurs.includes(nom) && e.soc === soc.code && e.mois === m && (id === undefined || e.id === id); };
  const fichiers = [];
  for (const soc of SOCIETES) {
    const cumul = {};
    for (const m of MOIS) {
      const J = jours(m), R = [], add = (k, v) => R.push(`${k},'${v}'`), per = pre => { add(pre + ".002", dt(1, m)); add(pre + ".003", dt(J, m)); };
      const agr = {b02: 0, b03: 0, a02: 0, a03: 0, chom: 0, chomA: 0, fnal: 0, csg: 0, rgdu: 0, vm: {}, dernier03: 0}, corps = [];
      const out = (k, v) => corps.push(`${k},'${v}'`);
      soc.salaries.forEach((s, k) => {
        const revenu = s.retour && s.retour[1] <= m, entree = revenu ? s.retour : s.entree, sortie = revenu ? null : s.sortie;
        if ((entree && entree[1] > m) || (sortie && sortie[1] < m) || (s.decale && entree[1] === m)) return;
        const rappel = s.decale && entree[1] === m - 1; // la paie du mois couvre aussi les jours d'embauche du mois précédent
        const brut = Array.isArray(s.brut) ? s.brut[m - 1] : s.brut;
        const deb = entree && entree[1] === m ? entree[0] : 1, fin = sortie && sortie[1] === m ? sortie[0] : J;
        const nbj = r2(fin - deb + 1 - ((s.absence || {})[m] || 0) + (rappel ? (jours(m - 1) - entree[0] + 1) / jours(m - 1) * J : 0));
        // plafond du mois, puis base plafonnée en régularisation progressive
        const q = s.tp && s.proratise === "01" ? s.tp / 151.67 : 1, c = cumul[s.id] = cumul[s.id] || {b03: 0, p: 0, b02: 0};
        c.b03 = r2(c.b03 + brut); c.p = r2(c.p + r2(r2(PMSS * nbj / J) * q));
        let b02 = r2(Math.min(c.b03, c.p) - c.b02); c.b02 = r2(c.b02 + b02);
        if (active("PLAFOND_OUBLIE", soc, m, s.id)) b02 = brut;
        if (active("PLAFOND_ENTREE", soc, m, s.id)) b02 = Math.min(brut, PMSS);
        if (active("PLAFOND_TEMPS_PARTIEL", soc, m, s.id)) b02 = r2(b02 * q);
        if (active("PLAFOND_BASE_BASSE", soc, m, s.id)) b02 = r2(b02 - 1000);
        const num = "0000" + (k + 1);
        out("S21.G00.30.001", nir(soc, k)); out("S21.G00.30.002", "FICTIF"); out("S21.G00.30.004", "Salarie " + s.id); out("S21.G00.30.005", k % 2 ? "02" : "01"); out("S21.G00.30.006", dt(15, 1 + k % 12, s.apprenti ? 2006 : 1970 + k % 30));
        out("S21.G00.40.001", entree ? dt(...entree) : dt(1, 9, 2021)); out("S21.G00.40.002", s.cadre ? "04" : "06"); out("S21.G00.40.004", s.cadre ? "372e" : "543h"); out("S21.G00.40.006", "Emploi fictif");
        out("S21.G00.40.007", s.nature || "01"); out("S21.G00.40.008", s.apprenti ? "65" : "99"); out("S21.G00.40.009", num); if (s.nature === "02") out("S21.G00.40.010", dt(30, 6));
        out("S21.G00.40.011", "10"); out("S21.G00.40.012", "151.67"); out("S21.G00.40.013", (s.tp || 151.67).toFixed(2)); out("S21.G00.40.014", s.tp ? "20" : "10"); if (s.nature === "02") out("S21.G00.40.021", "02");
        out("S21.G00.40.043", soc.at.toFixed(2)); if (s.tp) out("S21.G00.40.084", s.proratise);
        if (sortie && sortie[1] === m) { out("S21.G00.62.001", dt(...sortie)); out("S21.G00.62.002", "059"); }
        out("S21.G00.50.001", dt(J, m)); out("S21.G00.50.002", eur(brut * 0.8));
        for (const type of ["001", "010"]) { out("S21.G00.51.001", rappel ? dt(...entree) : dt(deb, m)); out("S21.G00.51.002", dt(fin, m)); out("S21.G00.51.010", num); out("S21.G00.51.011", type); out("S21.G00.51.013", eur(brut));
          if (type === "001") { out("S21.G00.53.001", "01"); out("S21.G00.53.002", nbj.toFixed(2)); out("S21.G00.53.003", "40"); } }
        const base = (code, mt) => { out("S21.G00.78.001", code); out("S21.G00.78.002", dt(1, m)); out("S21.G00.78.003", dt(J, m)); out("S21.G00.78.004", eur(mt)); out("S21.G00.78.006", num); };
        const cot = (code, a, t, mt, insee) => { out("S21.G00.81.001", code); if (a !== null) out("S21.G00.81.003", eur(a)); out("S21.G00.81.004", eur(mt ?? a * t / 100)); if (insee) out("S21.G00.81.005", insee); if (t !== null) out("S21.G00.81.007", t.toFixed(3).replace(/(\.\d\d)0$/, "$1")); };
        // ligne sans taux ou sans assiette au sens de la norme (Agirc-Arrco, prévoyance, réductions)
        const nu = (code, a, mt, t = 0) => { out("S21.G00.81.001", code); if (a !== null || soc.zeros) out("S21.G00.81.003", eur(a || 0)); out("S21.G00.81.004", eur(mt)); if (t || soc.zeros) out("S21.G00.81.007", t.toFixed(3)); };
        const grand = !soc.petite && !soc.fnalPetit, fnalBas = !grand || active("FNAL_SALARIE", soc, m, s.id);
        base("02", b02);
        cot("076", b02, 15.45, active("MONTANT_VIEILLESSE", soc, m, s.id) ? b02 * 0.1535 : null);
        if (!grand) cot("049", b02, 0.10);
        nu("131", null, b02 * 0.1002); nu("142", null, b02 * 0.0601, 6.01);
        base("03", brut);
        const rgdu = brut < 3000 && !s.apprenti ? r2(brut * 0.15) : 0;
        if (rgdu) { nu("018", brut, -rgdu); out("S21.G00.79.001", "01"); out("S21.G00.79.004", "1900.00"); }
        cot("045", brut, soc.at); cot("068", brut, 0.30); cot("074", brut, 5.25); cot("075", brut, 7.00); cot("907", brut, active("MALADIE_2026", soc, m, s.id) ? 6.00 : 5.93); // total de 12,93 % en 2027 ; la répartition entre 075 et 907 est une hypothèse
         cot("076", brut, 2.51);
        if (!s.apprenti) { nu("021", brut, -12.5); nu("114", brut, -25.4); }
        if (s.cadre) nu("132", null, brut * 0.0006);
        if (grand) cot("049", brut, fnalBas ? 0.10 : 0.50);
        cot("100", brut, 0.016); cot("128", brut, soc.petite ? 0.55 : 1.00); cot("130", brut, 0.59);
        base("07", brut); cot("040", brut, 4.00); cot("048", brut, 0.25);
        const csg = s.apprenti ? 0 : r2(brut * 0.9825); if (csg) { base("04", csg); cot("072", csg, 9.20); cot("079", csg, 0.50); }
        const insee = s.commune || LYON;
        if (soc.vm[insee]) { base("57", brut); cot("081", brut, active("VM_TAUX", soc, m, s.id) ? 1.75 : soc.vm[insee], null, insee); agr.vm[insee] = (agr.vm[insee] || 0) + brut; }
        if (s.apprenti) { agr.a02 += b02; agr.a03 += brut; agr.chomA += brut; } else { agr.b02 += b02; agr.b03 += brut; agr.dernier03 = brut; }
        agr.chom += brut; agr.fnal += grand ? brut : b02; agr.csg += csg; agr.rgdu += rgdu;
      });
      // en-tête, entreprise, bordereau
      add("S10.G00.00.001", soc.logiciel[0]); add("S10.G00.00.002", soc.logiciel[1]); add("S10.G00.00.003", soc.logiciel[2]); add("S10.G00.00.005", "01"); add("S10.G00.00.006", "P27V01"); add("S10.G00.00.007", "01"); add("S10.G00.00.008", "01");
      add("S20.G00.05.001", "01"); add("S20.G00.05.002", "01"); add("S20.G00.05.003", "11"); add("S20.G00.05.004", String(m)); add("S20.G00.05.005", dt(1, m)); add("S20.G00.05.007", dt(J, m)); add("S20.G00.05.010", "01");
      add("S21.G00.06.001", soc.siren); add("S21.G00.06.002", soc.nic); add("S21.G00.06.003", soc.ape); add("S21.G00.06.015", soc.idcc); add("S21.G00.11.001", soc.nic); add("S21.G00.11.002", soc.ape);
      add("S21.G00.22.001", "99900000900019"); add("S21.G00.22.003", dt(1, m)); add("S21.G00.22.004", dt(J, m)); add("S21.G00.22.005", "0.00");
      const ctp = (code, q, a, o = {}) => { if (!a && !o.montant) return; const z = soc.zeros ? "0.00" : null; add("S21.G00.23.001", code); add("S21.G00.23.002", q); if (o.taux || z) add("S21.G00.23.003", (o.taux || 0).toFixed(2)); if (!o.montant || z) add("S21.G00.23.004", eur(Math.round(o.montant ? 0 : a))); if (o.montant || z) add("S21.G00.23.005", eur(Math.round(o.montant || 0))); if (o.insee) add("S21.G00.23.006", o.insee); };
      ctp("100", "920", agr.b03 - (active("BORDEREAU_SALARIE_OUBLIE", soc, m) ? agr.dernier03 : 0), {taux: soc.at}); ctp("100", "921", agr.b02);
      ctp("726", "920", agr.a03, {taux: soc.at}); ctp("726", "921", agr.a02);
      if (soc.petite || soc.fnalPetit) ctp("332", "921", agr.fnal); else ctp("236", "920", agr.fnal);
      ctp("772", "920", agr.chom - agr.chomA); ctp("423", "920", agr.chomA); ctp("937", "920", agr.chom); ctp("027", "920", agr.chom); ctp(soc.petite ? "959" : "971", "920", agr.chom); ctp("992", "920", agr.chom); ctp("260", "920", agr.csg);
      ctp("671", "921", 0, {montant: agr.rgdu + (active("BORDEREAU_RGDU", soc, m) ? 150 : 0)});
      for (const [insee, a] of Object.entries(agr.vm)) if (!(insee === VILLEURBANNE && active("BORDEREAU_VM_COMMUNE", soc, m))) ctp("900", "920", a, {taux: soc.vm[insee], insee});
      const lignes = R.concat(corps); lignes.push(`S90.G00.90.001,'${lignes.length + 2}'`, "S90.G00.90.002,'1'");
      fichiers.push({path: `${soc.code}/${soc.code}_${ANNEE}${p2(m)}.txt`, texte: lignes.join("\r\n") + "\r\n"});
    }
  }
  return fichiers;
}
module.exports = {generer, ERREURS, SOCIETES};

if (require.main === module) {
  const fs = require("fs"), path = require("path"), args = process.argv.slice(2), dossier = args.find(a => !a.startsWith("--")), sans = args.includes("--sans-erreurs");
  if (!dossier) { console.error("Usage : node outils/generer_dsn_fictives.js DOSSIER [--sans-erreurs]"); process.exit(1); }
  const fichiers = generer({erreurs: sans ? [] : Object.keys(ERREURS)});
  for (const f of fichiers) { const p = path.join(dossier, f.path); fs.mkdirSync(path.dirname(p), {recursive: true}); fs.writeFileSync(p, f.texte, "utf8"); }
  console.log(`${fichiers.length} DSN fictives écrites dans ${dossier}`);
  if (!sans) for (const e of Object.values(ERREURS)) console.log(`  ${e.soc} ${p2(e.mois)}/${ANNEE} ${e.id || "bordereau"} : ${e.texte}`);
}
