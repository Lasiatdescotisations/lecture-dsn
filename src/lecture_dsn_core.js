/* Lecture des DSN et tests d'audit social (kit v2) — portage JavaScript de dsn_audit.py.
   Tout le traitement a lieu dans le navigateur : aucun fichier n'est envoyé. */
(function (G) {
"use strict";
const VERSION = "1.4 bêta (décembre 2026)";
/* Paramètres par défaut : identiques au script Python dsn_audit.py */
const DEFAUTS = {contingent: 220, majoration: 1.25, charges: 0.42, cddMax: 18, tpHebdo: 24, carence: 3, tolFin: 0,
  seuilFnal: 50, seuilCfp: 11, seuilVm: 11, initiales: true,
  tests: {hs: true, cdd: true, tp: true, mineurs: true, multi: true, taux: true, qualite: true, sorties: true, mensuel: true, postes: true}};
function opts(P) { P = Object.assign({}, DEFAUTS, P || {}); P.tests = Object.assign({}, DEFAUTS.tests, (P || {}).tests || {}); return P; }
const MOTIF_CDD = {"01": "Remplacement d'un salarié absent", "02": "Accroissement temporaire d'activité", "03": "Emploi saisonnier"};
const MOTIF_FIN = {"020": "Licenciement (autre motif)", "031": "Fin de CDD", "043": "Rupture conventionnelle",
  "058": "Prise d'acte", "059": "Démission", "091": "Licenciement pour inaptitude d'origine non professionnelle",
  "092": "Licenciement pour inaptitude d'origine professionnelle"};
const NATURE = {"01": "CDI", "02": "CDD", "03": "Intérim", "07": "CDI intermittent", "29": "Formation",
  "80": "Mandat social", "81": "Mandat électif", "90": "Autre"};
const DISPO_ALT = {"61": "Contrat de professionnalisation", "64": "Apprentissage (public)", "65": "Apprentissage"};
const DAY = 86400000;
const STATUT = {"01": "Agriculteur salarié", "02": "Artisan ou commerçant salarié", "03": "Cadre dirigeant", "04": "Autre cadre",
  "05": "Profession intermédiaire", "06": "Employé", "07": "Ouvrier", "08": "Fonction publique d'État", "09": "Fonction publique hospitalière", "10": "Fonction publique territoriale"};
const UNITE = {"10": "h", "12": "j", "20": "j (forfait)", "21": "forfait", "31": "pièces", "32": "missions", "33": "tâches", "34": "unités", "40": "cachets", "41": "mois", "42": "années", "99": "sans"};
/* Liens vers la convention : fiche du Code du travail numérique (toute convention, renvoie vers Légifrance)
   et lien Légifrance direct pour les conventions de l'index SocialGouv kali-data (Apache-2.0). */
const KALI = {"2511":"000017577652","1597":"000005635220","3127":"000027084096","1404":"000005635653","3043":"000027172335","1517":"000005635870","1527":"000005635413","2941":"000025805800","1043":"000005635953","2596":"000018563755","2614":"000018926209","1483":"000005635594","3239":"000044594539","2216":"000005635085","2148":"000005635557","2098":"000005635550","2120":"000005635780","1996":"000005635528","1979":"000005635534","1702":"000005635467","1672":"000005635918","1516":"000005635435","1606":"000005635871","1501":"000005635596","1505":"000005635421","1480":"000005635444","1351":"000005635405","1266":"000005635418","1147":"000005635409","1090":"000005635191","0843":"000005635886","0675":"000005635617","0292":"000005635856","0275":"000005635872","0176":"000005635184","0086":"000005635630","0044":"000005635613","0016":"000005635624","2420":"000017941839","0787":"000005635826","0573":"000005635373","1596":"000005635221","3248":"000046993250","2609":"000018773893","2264":"000005635813","1518":"000005635177","1486":"000005635173","0413":"000005635407","0029":"000005635234"};
function liensCCN(idcc) {
  const n = parseInt(idcc, 10); if (!n) return {fiche: "", legifrance: ""};
  const k = KALI[String(n).padStart(4, "0")];
  return {fiche: "https://code.travail.gouv.fr/convention-collective/" + n, legifrance: k ? "https://www.legifrance.gouv.fr/conv_coll/id/KALICONT" + k : ""};
}

/* ---------- SHA-1 (identifiant pseudonyme identique au script Python) ---------- */
function sha1(bytes) {
  const l = bytes.length, words = new Uint32Array(((l + 8 >> 6) + 1) * 16);
  for (let i = 0; i < l; i++) words[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
  words[l >> 2] |= 0x80 << (24 - (l % 4) * 8);
  words[words.length - 1] = l * 8;
  let h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0;
  const w = new Uint32Array(80);
  for (let j = 0; j < words.length; j += 16) {
    for (let t = 0; t < 16; t++) w[t] = words[j + t];
    for (let t = 16; t < 80; t++) { const x = w[t-3] ^ w[t-8] ^ w[t-14] ^ w[t-16]; w[t] = (x << 1) | (x >>> 31); }
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let t = 0; t < 80; t++) {
      const f = t < 20 ? (b & c) | (~b & d) : t < 40 ? b ^ c ^ d : t < 60 ? (b & c) | (b & d) | (c & d) : b ^ c ^ d;
      const k = t < 20 ? 0x5A827999 : t < 40 ? 0x6ED9EBA1 : t < 60 ? 0x8F1BBCDC : 0xCA62C1D6;
      const tmp = (((a << 5) | (a >>> 27)) + f + e + k + w[t]) >>> 0;
      e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = tmp;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  return [h0, h1, h2, h3, h4].map(x => x.toString(16).padStart(8, "0")).join("");
}
const utf8 = s => new TextEncoder().encode(s);

/* ---------- utilitaires ---------- */
function decode(buf) {
  try { return new TextDecoder("utf-8", {fatal: true}).decode(buf); }
  catch (e) { return new TextDecoder("windows-1252").decode(buf); }
}
function date(s) {
  if (!s || s.length < 8) return null;
  const d = +s.slice(0, 2), m = +s.slice(2, 4), y = +s.slice(4, 8);
  if (!d || !m || !y) return null;
  const t = Date.UTC(y, m - 1, d); const o = new Date(t);
  return o.getUTCDate() === d ? o : null;
}
const num = s => { const x = parseFloat(s); return isFinite(x) ? x : 0; };
const days = (a, b) => Math.round((a - b) / DAY);
const r1 = x => Math.round(x * 10) / 10, r2 = x => Math.round(x * 100) / 100;
const moisTxt = m => String(m[1]).padStart(2, "0") + "/" + m[0];
const mkey = m => m[0] * 100 + m[1];
function lire(text) {
  const out = [];
  for (const raw of text.split(/\r?\n|\r/)) {
    const m = /^(S\d\d\.G\d\d\.\d\d\.\d\d\d),'?(.*?)'?\s*$/.exec(raw.trim());
    if (m) out.push([m[1], m[2]]);
  }
  return out;
}
function Declaration(path, recs) {
  const D = {path, ent: {}, bordereau: [], versements: [], individus: []};
  let cur = null;
  for (const [k, v] of recs) {
    const bloc = k.slice(8, 10), champ = k.slice(11, 14);
    if (k.startsWith("S20") || bloc === "06" || bloc === "11") { if (!(k in D.ent)) D.ent[k] = v; continue; }
    if (bloc === "20" && k.startsWith("S21")) { if (champ === "001") D.versements.push({}); if (D.versements.length) D.versements[D.versements.length - 1][champ] = v; continue; }
    if (bloc === "23") { if (champ === "001") D.bordereau.push({}); if (D.bordereau.length) D.bordereau[D.bordereau.length - 1][champ] = v; continue; }
    if (k === "S21.G00.30.001" || (bloc === "30" && cur === null)) { cur = {"30": {}}; D.individus.push(cur); }
    if (cur === null) continue;
    if (bloc === "30") cur["30"][champ] = v;
    else { const lst = cur[bloc] || (cur[bloc] = []); if (champ === "001" || !lst.length) lst.push({}); lst[lst.length - 1][champ] = v; }
  }
  const p = D.ent["S20.G00.05.005"] || "";
  D.mois = p.length === 8 ? [+p.slice(4, 8), +p.slice(2, 4)] : null;
  D.fin_mois = date(D.ent["S20.G00.05.007"] || "") || (D.mois ? new Date(Date.UTC(D.mois[0], D.mois[1] - 1, 28)) : null);
  D.siren = D.ent["S21.G00.06.001"] || "?";
  D.nic = D.ent["S21.G00.11.001"] || "";
  D.ape = D.ent["S21.G00.06.003"] || "";
  D.idcc = D.ent["S21.G00.06.015"] || D.ent["S21.G00.11.022"] || "";
  return D;
}
function ident(p30, initiales) {
  const nir = p30["001"] || p30["020"] || ((p30["002"] || "") + (p30["006"] || ""));
  const h = sha1(utf8("dsn_audit|" + nir)).slice(0, 4).toUpperCase();
  const g = (k) => (k in p30 ? p30[k] : "?").slice(0, 1);
  return [nir, (initiales === false ? "" : (g("004") + "." + g("002") + ".").toUpperCase() + " ") + "#" + h];
}
function counter() { return new Map(); }
function inc(m, k, n = 1) { m.set(k, (m.get(k) || 0) + n); }

/* ---------- analyse : files = [{path, bytes(Uint8Array)}] ---------- */
function analyser(files, P) {
  P = opts(typeof P === "number" ? {contingent: P} : P);
  const decls = [], vus = new Map(), doublons = [], ignores = [];
  for (const f of files) {
    if (!/\.(txt|dsn|edi)$/i.test(f.path)) continue;
    const recs = lire(decode(f.bytes));
    if (!recs.length || !recs.some(r => r[0] === "S20.G00.05.005")) { ignores.push(f.path); continue; }
    const h = sha1(f.bytes);
    if (vus.has(h)) { doublons.push([f.path, vus.get(h)]); continue; }
    vus.set(h, f.path);
    decls.push(Declaration(f.path, recs));
  }
  if (!decls.length) throw new Error("Aucune DSN lisible parmi les fichiers déposés.");
  decls.sort((a, b) => a.siren.localeCompare(b.siren) || mkey(a.mois || [0, 0]) - mkey(b.mois || [0, 0]));
  // code société : dossier parent, sinon début du nom de fichier, sinon SIREN (sans doublon)
  const parts = p => p.split("/"), parent = p => { const s = parts(p); return s.length > 1 ? s[s.length - 2] : ""; };
  const token = p => ((/^[A-Za-z0-9]+/.exec(parts(p).pop()) || [""])[0]).toUpperCase();
  const firstPath = new Map(); for (const d of decls) if (!firstPath.has(d.siren)) firstPath.set(d.siren, d.path);
  const code_soc = {};
  for (const rule of [parent, token]) {
    const cand = {}; for (const [s, p] of firstPath) cand[s] = rule(p);
    const vals = Object.values(cand);
    if (vals.every(v => v && vals.filter(x => x === v).length === 1)) { Object.assign(code_soc, cand); break; }
  }
  for (const [s] of firstPath) if (!code_soc[s]) code_soc[s] = s;
  const lignes = [], bord = [], mensuel = new Map(), taux_at = {};
  for (const d of decls) {
    const soc = code_soc[d.siren], kmk = [soc, d.siren, d.nic, moisTxt(d.mois)].join("|");
    if (!mensuel.has(kmk)) mensuel.set(kmk, {k: [soc, d.siren, d.nic, d.mois], v: counter()});
    const M = mensuel.get(kmk).v;
    for (const v of d.versements) { const org = v["001"] || ""; inc(M, "Versement " + (org === "DGFIP" ? "PAS" : org), num(v["005"])); }
    for (const b of d.bordereau) bord.push({soc, siren: d.siren, nic: d.nic, mois: d.mois, ctp: b["001"], taux: b["003"], montant: num(b["005"])});
    for (const i of d.individus) {
      const [nir, lib] = ident(i["30"], P.initiales);
      const naiss = date(i["30"]["006"] || "");
      const r51 = i["51"] || [], r62 = i["62"] || [], r52 = i["52"] || [], r86 = i["86"] || [];
      const sexe = i["30"]["005"] || ({"1": "01", "2": "02"})[(i["30"]["001"] || "").slice(0, 1)] || "";
      for (const c of (i["40"] || [])) {
        const num_c = c["009"];
        const s51 = (t, champ = "013") => r51.filter(x => x["011"] === t && (x["010"] === undefined || (num_c !== undefined && x["010"] === num_c)))
          .reduce((a, x) => a + num(x[champ]), 0);
        const brut = s51("001");
        taux_at[soc] = taux_at[soc] || counter(); inc(taux_at[soc], c["043"] || "");
        inc(M, "Brut (51.001)", brut); inc(M, "Contrats", 1);
        lignes.push({soc, siren: d.siren, nic: d.nic, mois: d.mois, fin_mois: d.fin_mois, nir, sal: lib, naiss,
          debut: date(c["001"] || ""), fin_prev: date(c["010"] || ""), statut: c["002"], nature: c["007"], dispo: c["008"],
          num: num_c, unite: c["011"], quot: num(c["012"]), modal: c["014"], motif: c["021"], classif: c["041"],
          emploi: c["006"], at: c["043"], quot_ref: num(c["013"]), idcc_c: c["017"] || d.idcc, base: s51("010"), brut, hs_h: s51("017", "012"), hs_m: s51("017"),
          fins: r62.map(x => [date(x["001"] || ""), x["002"]]), sexe,
          anc_j: (() => { const t = r86.filter(x => x["001"] === "07" && (x["002"] || "01") === "01"); const m = t.filter(x => x["005"] && x["005"] === num_c); const u = (m.length ? m : t).map(x => num(x["003"])); return u.length ? Math.max(...u) : null; })()});
      }
    }
  }
  return {decls, doublons, ignores, code_soc, lignes, bord, mensuel, taux_at, contingent: P.contingent, P};
}
const attendu = (eff, P) => { P = opts(P); return [eff >= P.seuilFnal ? "0,50 % déplafonné" : "0,10 % plafonné", eff >= P.seuilCfp ? "1 %" : "0,55 %", eff >= P.seuilVm ? "Oui" : "Non"]; };
function societes(A) {
  const par = new Map(); for (const d of A.decls) { if (!par.has(d.siren)) par.set(d.siren, []); par.get(d.siren).push(d); }
  const out = [];
  for (const [siren, ds] of [...par].sort((a, b) => A.code_soc[a[0]].localeCompare(A.code_soc[b[0]]))) {
    const soc = A.code_soc[siren];
    const mois = [...new Map(ds.map(d => [mkey(d.mois), d.mois])).values()].sort((a, b) => mkey(a) - mkey(b));
    const eff = mois.map(m => new Set(A.lignes.filter(l => l.siren === siren && mkey(l.mois) === mkey(m) && l.nature !== "80" && l.nature !== "81").map(l => l.nir)).size);
    const ctps = new Map(); for (const b of A.bord) if (b.siren === siren) { if (!ctps.has(b.ctp)) ctps.set(b.ctp, new Set()); ctps.get(b.ctp).add(b.taux); }
    const fnal = ctps.has("236") ? "0,50 % déplafonné" : ctps.has("332") ? "0,10 % plafonné" : "?";
    const cfp = ctps.has("971") ? "1 %" : ctps.has("959") ? "0,55 %" : "?";
    const vmT = [...(ctps.get("900") || [])].filter(t => t && t !== "0.00").sort();
    const at = [...(A.taux_at[soc] || new Map())].sort((a, b) => b[1] - a[1]).map(x => x[0]).filter(Boolean);
    const effMoy = eff.length ? r1(eff.reduce((a, b) => a + b, 0) / eff.length) : 0;
    out.push({soc, siren, ape: ds[0].ape, idcc: [...new Set(ds.map(d => d.idcc))].sort(), etabs: [...new Set(ds.map(d => d.nic))].sort(),
      mois, eff, eff_moy: effMoy, fnal, cfp, vm: ctps.has("900") ? "Oui" : "Non",
      vm_taux: vmT.map(t => t.replace(".", ",") + " %").join(", "), at: at.map(a => a.replace(".", ",") + " %")});
  }
  return out;
}
function tests(A) {
  const L = A.lignes, R = {}, ALT = k => k in DISPO_ALT, P = A.P, T = P.tests;
  const tpMax = P.tpHebdo * 52 / 12;
  // HS
  const hs = new Map(), nb = {};
  for (const l of L) { (nb[l.soc] = nb[l.soc] || new Set()).add(mkey(l.mois));
    if (l.hs_h || l.hs_m) { const k = l.soc + "|" + l.nir; const h = hs.get(k) || {soc: l.soc, hh: 0, mm: 0, ms: new Set()}; h.hh += l.hs_h; h.mm += l.hs_m; h.ms.add(mkey(l.mois)); h.sal = l.sal; hs.set(k, h); } }
  R.HS = [...hs.values()].map(h => { const n = nb[h.soc].size, proj = n ? h.hh * 12 / n : h.hh, t = h.hh ? h.mm / h.hh : 0;
    return {soc: h.soc, sal: h.sal, heures: r2(h.hh), montant: r2(h.mm), mois_hs: h.ms.size, mois_couverts: n, projection: r1(proj),
      depassement: r2(Math.max(0, h.hh - A.contingent)), depassement_proj: r1(Math.max(0, proj - A.contingent)), taux_base_estime: t ? r2(t / P.majoration) : null}; })
    .sort((a, b) => b.heures - a.heures);
  if (!T.hs) R.HS = [];
  // CDD
  const cdd = new Map();
  for (const l of L) { if (l.nature !== "02") continue;
    const k = [l.soc, l.nir, l.num, l.debut ? +l.debut : ""].join("|");
    let c = cdd.get(k); if (!c) { c = {soc: l.soc, sal: l.sal, nir: l.nir, debut: l.debut, fin_prev: l.fin_prev, motif: l.motif, dispo: l.dispo, emploi: l.emploi, mois: [], fin_reelle: null}; cdd.set(k, c); }
    c.mois.push(l.mois); c.fin_prev = l.fin_prev || c.fin_prev; for (const [f] of l.fins) c.fin_reelle = f; }
  const lst = [], parSal = new Map();
  for (const c of cdd.values()) {
    const fin = c.fin_reelle || c.fin_prev, dur = fin && c.debut ? r1(days(fin, c.debut) / 30.44) : null, al = [];
    if (!ALT(c.dispo) && dur && dur > P.cddMax) al.push(`Durée > ${P.cddMax} mois`);
    if (!c.fin_prev) al.push("Sans date de fin prévue");
    if (!c.motif && !ALT(c.dispo)) al.push("Motif absent");
    if (c.fin_prev && !ALT(c.dispo)) { const dm = c.mois.reduce((a, b) => mkey(b) > mkey(a) ? b : a); const dj = Date.UTC(dm[0], dm[1] - 1, 1);
      if ((c.fin_reelle && days(c.fin_reelle, c.fin_prev) > P.tolFin) || (!c.fin_reelle && days(dj, c.fin_prev) > P.tolFin))
        al.push("Poursuivi après la fin prévue déclarée : renouvellement écrit à vérifier (risque CDI, L1243-11)"); }
    c.duree = dur; c.alerte = al; lst.push(c);
    const k = c.soc + "|" + c.nir; if (!parSal.has(k)) parSal.set(k, []); parSal.get(k).push(c);
  }
  for (const v0 of parSal.values()) { const v = v0.slice().sort((a, b) => (a.debut ? +a.debut : -1e15) - (b.debut ? +b.debut : -1e15));
    for (let i = 0; i + 1 < v.length; i++) { const a = v[i], b = v[i + 1], fa = a.fin_reelle || a.fin_prev;
      if (fa && b.debut && a.duree && !ALT(b.dispo)) { const e = days(b.debut, fa);
        if (P.carence > 0 && e > 0 && e < a.duree * 30.44 / P.carence && b.motif === a.motif && a.motif === "02") b.alerte.push(`Successif à ${e} j d'un CDD de même motif : carence à vérifier`); } } }
  R.CDD = !T.cdd ? [] : lst.sort((a, b) => a.soc.localeCompare(b.soc) || (a.debut ? +a.debut : -1e15) - (b.debut ? +b.debut : -1e15));
  // Temps partiel
  const tp = new Map(); for (const l of L) if (l.modal === "20" && l.unite === "10" && l.quot > 0 && l.quot < tpMax && !ALT(l.dispo)) tp.set(l.soc + "|" + l.nir, {soc: l.soc, sal: l.sal, quotite: l.quot, mois: l.mois, emploi: l.emploi});
  R.TP = T.tp ? [...tp.values()] : [];
  // Mineurs
  const mn = new Map(); for (const l of L) if (l.naiss && l.fin_mois) { const age = days(l.fin_mois, l.naiss) / 365.25;
    if (age < 18) mn.set(l.soc + "|" + l.nir, {soc: l.soc, sal: l.sal, age: Math.floor(age), mois: l.mois, nature: NATURE[l.nature] || l.nature, dispositif: DISPO_ALT[l.dispo] || "", emploi: l.emploi}); }
  R.Mineurs = T.mineurs ? [...mn.values()] : [];
  // Multi-sociétés
  const pm = new Map(), lib = {}; for (const l of L) if (l.nature !== "80" && l.nature !== "81") { const k = l.nir + "|" + mkey(l.mois); if (!pm.has(k)) pm.set(k, {nir: l.nir, mois: l.mois, s: new Set()}); pm.get(k).s.add(l.soc); lib[l.nir] = l.sal; }
  R.Multi = !T.multi ? [] : [...pm.values()].filter(x => x.s.size > 1).map(x => ({sal: lib[x.nir], mois: x.mois, societes: [...x.s].sort().join(", ")}));
  // Sorties
  const so = new Map(); for (const l of L) for (const [f, m] of l.fins) so.set([l.soc, l.nir, f ? +f : ""].join("|"), {soc: l.soc, sal: l.sal, date: f, code: m, motif: MOTIF_FIN[m] || "Voir nomenclature S21.G00.62.002", nature: NATURE[l.nature] || l.nature});
  R.Sorties = !T.sorties ? [] : [...so.values()].sort((a, b) => a.soc.localeCompare(b.soc) || (a.date ? +a.date : -1e15) - (b.date ? +b.date : -1e15));
  // Qualité DSN (dernier mois de chaque société)
  const last = {}; for (const l of L) last[l.soc] = Math.max(last[l.soc] || 0, mkey(l.mois));
  const q = {}; for (const l of L) if (l.fin_mois && mkey(l.mois) === last[l.soc]) { const Q = q[l.soc] = q[l.soc] || counter();
    inc(Q, "Contrats du dernier mois");
    if (!l.classif || l.classif.toUpperCase().includes("SANS CLASSEMENT")) inc(Q, "Classification conventionnelle absente");
    if (l.nature === "02" && !l.fin_prev) inc(Q, "CDD sans date de fin prévue");
    if (l.nature === "02" && !l.motif && !ALT(l.dispo)) inc(Q, "CDD sans motif de recours");
    if (!l.at) inc(Q, "Taux AT absent"); }
  R.Qualite = T.qualite ? q : {};
  // Postes : un enregistrement par contrat (dernier mois connu), base ramenée au temps plein
  const po = new Map();
  for (const l of L) { if (l.nature === "80" || l.nature === "81") continue;
    const k = [l.soc, l.nir, l.num, l.debut ? +l.debut : ""].join("|");
    const etp = l.base > 0 ? (l.unite === "10" && l.quot > 0 && l.quot_ref > 0 ? l.base * l.quot_ref / l.quot : l.base) : 0;
    const p = po.get(k) || {soc: l.soc, sal: l.sal, nir: l.nir, max_etp: 0, nb: 0, sum_brut: 0};
    Object.assign(p, {idcc: l.idcc_c || "", emploi: l.emploi || "", statut: STATUT[l.statut] || l.statut || "", classif: l.classif || "",
      nature: NATURE[l.nature] || l.nature || "", dispo: DISPO_ALT[l.dispo] || "", unite: l.unite, quot: l.quot, quot_ref: l.quot_ref,
      tp: l.modal === "20", mois: l.mois, brut: r2(l.brut), base: r2(l.base), etp: r2(etp),
      taux_h: l.unite === "10" && l.quot > 0 && l.base > 0 ? r2(l.base / l.quot) : null});
    p.max_etp = Math.max(p.max_etp, r2(etp)); p.nb++; p.sum_brut += l.brut; po.set(k, p); }
  R.Postes = !T.postes ? [] : [...po.values()].map(p => ({...p, classif_absente: !p.classif || p.classif.toUpperCase().includes("SANS CLASSEMENT"), liens: liensCCN(p.idcc)}))
    .sort((a, b) => a.idcc.localeCompare(b.idcc) || a.soc.localeCompare(b.soc) || a.emploi.localeCompare(b.emploi) || a.max_etp - b.max_etp);
  // Vue par poste : société, IDCC, emploi, statut, classification
  const ag = new Map();
  for (const p of R.Postes) { const k = [p.soc, p.idcc, p.emploi, p.statut, p.classif].join("|");
    const a = ag.get(k) || {soc: p.soc, idcc: p.idcc, emploi: p.emploi, statut: p.statut, classif: p.classif, classif_absente: p.classif_absente, liens: p.liens, v: []};
    if (p.max_etp > 0 && !p.dispo) (p.nb >= 2 ? (a.v2 = a.v2 || []) : a.v).push(p.max_etp); a.n = (a.n || 0) + 1; ag.set(k, a); }
  R.PostesAgg = [...ag.values()].map(({v: v1, v2, ...a}) => { const v = (v2 && v2.length ? v2 : v1).sort((x, y) => x - y);
    return {...a, nb: a.n, nb_val: v.length, min: v.length ? v[0] : null, med: v.length ? v[Math.floor((v.length - 1) / 2)] : null, max: v.length ? v[v.length - 1] : null}; })
    .sort((a, b) => a.idcc.localeCompare(b.idcc) || a.soc.localeCompare(b.soc) || (a.min ?? 1e12) - (b.min ?? 1e12));
  return R;
}
function synthese(A, S, R) {
  const c = A.contingent, dep = R.HS.filter(h => h.depassement > 0), ms = A.decls.map(d => d.mois).sort((a, b) => mkey(a) - mkey(b));
  const P = A.P, ecarts = P.tests.taux ? S.filter(s => [s.fnal, s.cfp, s.vm].join() !== attendu(s.eff_moy, P).join()) : [];
  return {
    decls: A.decls.length, doublons: A.doublons.length, ignores: A.ignores.length, societes: S.length,
    periode: moisTxt(ms[0]) + " à " + moisTxt(ms[ms.length - 1]),
    hs_sal: dep.length, hs_h: Math.round(dep.reduce((a, h) => a + h.depassement, 0)), hs_proj: R.HS.filter(h => h.depassement_proj > 0).length,
    cdd: R.CDD.length, cdd_al: R.CDD.filter(x => x.alerte.length).length, tp: R.TP.length, mineurs: R.Mineurs.length,
    postes: R.PostesAgg.length, postes_sal: R.Postes.length, multi: R.Multi.length, ecarts: ecarts.map(s => s.soc), sorties: R.Sorties.length,
    classif: Object.entries(R.Qualite).map(([k, v]) => [k, v.get("Classification conventionnelle absente") || 0, v.get("Contrats du dernier mois")]),
  };
}

/* ---------- classeur de tests (ExcelJS) ---------- */
async function ecrireTests(ExcelJS, A, S, R, code) {
  const Y = synthese(A, S, R), c = A.contingent, wb = new ExcelJS.Workbook(), P = A.P, T = P.tests, NA = "Non analysé (contrôle désactivé)";
  const H = {font: {bold: true, color: {argb: "FFFFFFFF"}}, fill: {type: "pattern", pattern: "solid", fgColor: {argb: "FF1F3A5F"}}, alignment: {wrapText: true, vertical: "top"}};
  const fmt = v => Array.isArray(v) && v.length === 2 && typeof v[0] === "number" ? moisTxt(v) : (v === undefined ? null : v);
  function feuille(nom, ent, rows, larg, note) {
    const ws = wb.addWorksheet(nom.slice(0, 31)); let r0 = 1;
    if (note) { ws.getCell(1, 1).value = note; ws.getCell(1, 1).font = {italic: true, color: {argb: "FF595959"}}; r0 = 3; }
    ent.forEach((e, j) => { const x = ws.getCell(r0, j + 1); x.value = e; Object.assign(x, H); });
    rows.forEach((row, i) => row.forEach((v, j) => { const x = ws.getCell(r0 + 1 + i, j + 1); x.value = fmt(v); if (v instanceof Date) x.numFmt = "dd/mm/yyyy"; }));
    (larg || []).forEach((w, j) => ws.getColumn(j + 1).width = w);
    ws.views = [{state: "frozen", ySplit: r0}];
    if (rows.length) ws.autoFilter = {from: {row: r0, column: 1}, to: {row: r0 + rows.length, column: ent.length}};
    return ws;
  }
  const ws = wb.addWorksheet("Synthèse"), today = new Date();
  const L = [["Outil", "Lecture DSN " + VERSION], ["Client", code], ["Date d'exécution", today.toLocaleDateString("fr-FR")],
    ["Déclarations lues", Y.decls], ["Doublons ignorés", Y.doublons], ["Fichiers non DSN ignorés", Y.ignores], ["Sociétés (SIREN)", Y.societes],
    ["Période", Y.periode], ["", ""], ["Test", "Résultat"],
    ["C312 Heures supplémentaires", T.hs ? `${Y.hs_sal} salariés au-delà de ${c} h ; ${Y.hs_h} h au-delà ; ${Y.hs_proj} au-delà en projection annuelle` : NA],
    ["C304 / C305 CDD", T.cdd ? `${Y.cdd} CDD distincts ; ${Y.cdd_al} avec alerte` : NA], [`C306 Temps partiel < ${P.tpHebdo} h`, T.tp ? `${Y.tp} salariés` : NA],
    ["C204 Mineurs", T.mineurs ? `${Y.mineurs} salariés` : NA], ["C317 Plusieurs sociétés le même mois", T.multi ? `${Y.multi} cas` : NA],
    ["C419 Taux URSSAF", T.taux ? `${Y.ecarts.length} sociétés à analyser (voir Sociétés)` : NA],
    ["C420 Qualité DSN", T.qualite ? Y.classif.map(([k, a, t]) => `${k} : ${a}/${t} sans classification`).join("; ") : NA],
    ["Sorties", T.sorties ? `${Y.sorties} fins de contrat déclarées` : NA],
    ["C402 Postes et minima", T.postes ? `${Y.postes} postes distincts (${Y.postes_sal} contrats) : comparer aux minima de la convention (onglets Postes)` : NA], ["", ""],
    ["Limites", "L'effectif est le nombre de salariés présents en fin de mois (hors mandataires), pas l'effectif moyen légal. Le contingent appliqué est celui saisi ; vérifier l'accord collectif. Les taux attendus supposent le gel des seuils levé : les confronter à l'onglet Entités du kit."]];
  L.forEach(([a, b], i) => { ws.getCell(i + 1, 1).value = a; ws.getCell(i + 1, 1).font = {bold: true}; ws.getCell(i + 1, 2).value = b; ws.getCell(i + 1, 2).alignment = {wrapText: true, vertical: "top"}; });
  ws.getColumn(1).width = 36; ws.getColumn(2).width = 110;
  const pr = wb.addWorksheet("Paramètres");
  [["Paramètre", "Valeur"], ["Contingent annuel d'heures supplémentaires (h)", P.contingent], ["Majoration retenue pour estimer le taux de base", P.majoration],
   ["Taux de charges patronales pour le chiffrage", P.charges], ["Durée maximale d'un CDD (mois)", P.cddMax], ["Durée minimale du temps partiel (h par semaine)", P.tpHebdo],
   ["Carence : fraction de la durée du contrat précédent (1/x)", P.carence], ["Tolérance après la fin prévue d'un CDD (jours)", P.tolFin],
   ["Seuil FNAL déplafonné (salariés)", P.seuilFnal], ["Seuil CFP 1 % (salariés)", P.seuilCfp], ["Seuil versement mobilité (salariés)", P.seuilVm],
   ["Initiales des salariés dans les résultats", P.initiales ? "Oui" : "Non"],
   ...Object.entries({hs: "C312 Heures supplémentaires", cdd: "C304 / C305 CDD", tp: "C306 Temps partiel", mineurs: "C204 Mineurs", multi: "C317 Plusieurs sociétés",
     taux: "C419 Taux URSSAF", qualite: "C420 Qualité DSN", sorties: "Sorties", mensuel: "C418 Totaux mensuels", postes: "C402 Postes et minima"}).map(([k, l]) => ["Contrôle " + l, T[k] ? "Inclus" : "Exclu"])]
    .forEach((r, i) => { pr.getCell(i + 1, 1).value = r[0]; pr.getCell(i + 1, 2).value = r[1]; if (!i) { Object.assign(pr.getCell(1, 1), H); Object.assign(pr.getCell(1, 2), H); } });
  pr.getColumn(1).width = 58; pr.getColumn(2).width = 16;
  feuille("Sociétés", ["Société", "SIREN", "APE", "IDCC", "Établissements", "Mois", "Salariés fin de mois (moyenne)", "Salariés par mois", "FNAL déclaré", "CFP déclarée", "VM déclaré", "Taux VM", "Taux AT", "FNAL attendu*", "CFP attendue*", "VM attendu*", "Écart"],
    S.map(s => [s.soc, s.siren, s.ape, s.idcc.join(", "), s.etabs.join(", "), s.mois.length, s.eff_moy, s.eff.join(" "), s.fnal, s.cfp, s.vm, s.vm_taux, s.at.join(", "), ...(T.taux ? attendu(s.eff_moy, P) : ["", "", ""]), T.taux && [s.fnal, s.cfp, s.vm].join() !== attendu(s.eff_moy, P).join() ? "À analyser" : ""]),
    [14, 11, 7, 7, 12, 6, 12, 30, 16, 9, 8, 10, 14, 16, 9, 8, 11], "* Attendu selon le nombre de salariés de la période, sans gel des seuils ni zone VM : point de départ, pas une conclusion.");
  if (T.mensuel) {
  const cols = [...new Set([...A.mensuel.values()].flatMap(x => [...x.v.keys()]))].sort();
  feuille("Mensuel", ["Société", "SIREN", "NIC", "Mois", ...cols],
    [...A.mensuel.values()].sort((a, b) => a.k[0].localeCompare(b.k[0]) || mkey(a.k[3]) - mkey(b.k[3]) || a.k[2].localeCompare(b.k[2])).map(x => [...x.k, ...cols.map(k => r2(x.v.get(k) || 0))]),
    [14, 11, 7, 9], "C418 : total brut et versements par mois et par établissement, à rapprocher du journal de paie et de la comptabilité.");
  }
  if (T.hs) feuille("HS", ["Société", "Salarié", "Heures sup. cumulées", "Montant (€)", "Mois avec HS", "Mois couverts", "Projection 12 mois (h)", `Au-delà de ${c} h`, "Au-delà en projection", "Taux de base estimé (€/h)"],
    R.HS.map(h => [h.soc, h.sal, h.heures, h.montant, h.mois_hs, h.mois_couverts, h.projection, h.depassement, h.depassement_proj, h.taux_base_estime]),
    [14, 22, 12, 12, 8, 8, 12, 12, 12, 12], `C312 : rubrique S21.G00.51.011 = 017. Contingent retenu : ${c} h. Taux de base estimé = montant des HS / heures / ${String(P.majoration).replace('.', ',')}.`);
  if (T.cdd) feuille("CDD", ["Société", "Salarié", "Début", "Fin prévue", "Fin réelle", "Durée (mois)", "Motif", "Libellé du motif", "Dispositif", "Emploi", "Alertes"],
    R.CDD.map(x => [x.soc, x.sal, x.debut, x.fin_prev, x.fin_reelle, x.duree, x.motif, MOTIF_CDD[x.motif] || "", DISPO_ALT[x.dispo] || "", x.emploi, x.alerte.join(" ; ")]),
    [14, 22, 11, 11, 11, 8, 6, 28, 18, 26, 40], "C304 / C305 : rubriques S21.G00.40.007 = 02, .021, .010 et S21.G00.62.");
  if (T.tp) feuille("Temps partiel", ["Société", "Salarié", "Quotité mensuelle (h)", "Dernier mois", "Emploi"], R.TP.map(t => [t.soc, t.sal, t.quotite, t.mois, t.emploi]),
    [14, 22, 12, 10, 30], `C306 : temps partiels sous ${r1(P.tpHebdo * 52 / 12)} h par mois (${P.tpHebdo} h par semaine), hors alternance. Vérifier dérogation écrite ou accord de branche.`);
  if (T.mineurs) feuille("Mineurs", ["Société", "Salarié", "Âge", "Mois", "Contrat", "Dispositif", "Emploi"], R.Mineurs.map(m => [m.soc, m.sal, m.age, m.mois, m.nature, m.dispositif, m.emploi]),
    [14, 22, 6, 10, 10, 18, 30], "C204 : visite avant affectation, interdiction du travail de nuit et des travaux dangereux sauf dérogation.");
  if (T.multi) feuille("Multi-sociétés", ["Salarié", "Mois", "Sociétés"], R.Multi.map(m => [m.sal, m.mois, m.societes]), [22, 10, 40],
    "C317 : même NIR déclaré par plusieurs sociétés le même mois. Vérifier durées cumulées et mise à disposition.");
  if (T.sorties) feuille("Sorties", ["Société", "Salarié", "Date", "Code DSN", "Motif", "Contrat"], R.Sorties.map(s => [s.soc, s.sal, s.date, s.code, s.motif, s.nature]),
    [14, 22, 11, 8, 50, 10], "C501 à C511 : rapprocher chaque motif du dossier de rupture et des rubriques d'indemnités.");
  if (T.qualite) {
  const cles = [...new Set(Object.values(R.Qualite).flatMap(v => [...v.keys()]))].sort();
  feuille("Qualité DSN", ["Société", ...cles], Object.keys(R.Qualite).sort().map(s => [s, ...cles.map(k => R.Qualite[s].get(k) || 0)]), [14, ...cles.map(() => 18)],
    "C420 : contrôles de complétude sur le dernier mois déclaré de chaque société.");
  }
  if (T.postes) {
    const lk = (u, t) => u ? {text: t, hyperlink: u} : "";
    // colonne « Classification » masquée quand aucune DSN n'en déclare
    const sc = R.Postes.length > 0 && R.Postes.every(p => p.classif_absente), dp = a => sc ? a.filter((_, j) => j !== 5) : a, da = a => sc ? a.filter((_, j) => j !== 4) : a;
    const cP = sc ? ["P", "S", 20] : ["Q", "T", 21], cA = sc ? ["G", "J", 11] : ["H", "K", 12];
    const wp = feuille("Postes", dp(["Société", "Salarié", "IDCC", "Emploi", "Statut", "Classification déclarée", "Contrat", "Dispositif", "Unité", "Quotité", "Quotité de référence", "Temps partiel", "Dernier mois", "Brut du dernier mois", "Base du dernier mois", "Base temps plein (dernier mois)", "Base temps plein (maximum)", "Taux horaire de base", "Mois présents", "Minimum conventionnel (à saisir)", "Écart (base temps plein max − minimum)", "Fiche convention", "Légifrance"]),
      R.Postes.map(p => dp([p.soc, p.sal, p.idcc, p.emploi, p.statut, p.classif, p.nature, p.dispo, UNITE[p.unite] || p.unite || "", p.quot || null, p.quot_ref || null, p.tp ? "Oui" : "", p.mois, p.brut, p.base, p.etp || null, p.max_etp || null, p.taux_h, p.nb, null, null, lk(p.liens.fiche, "Fiche CCN"), lk(p.liens.legifrance, "Légifrance")])),
      dp([10, 14, 7, 30, 18, 26, 8, 16, 9, 9, 10, 8, 9, 12, 12, 13, 13, 10, 8, 14, 16, 12, 12]),
      `C402 : base mensuelle (rubrique 51.010) ramenée au temps plein (quotité de référence / quotité). Le maximum sur la période limite l'effet des absences. Saisir le minimum de la grille en colonne ${cP[1]} : l'écart se calcule. Comparaison à faire par l'utilisateur, sans calcul automatique des minima.${sc ? " Aucune classification déclarée dans les DSN : colonne masquée." : ""}`);
    R.Postes.forEach((p, i) => { const r = 4 + i, [q, t, c0] = cP; wp.getCell(r, c0).value = {formula: `IF(OR(${t}${r}="",${q}${r}=""),"",${q}${r}-${t}${r})`}; (sc ? [13, 14, 15, 16, 17, 19, 20] : [14, 15, 16, 17, 18, 20, 21]).forEach(c => wp.getCell(r, c).numFmt = "#,##0.00"); });
    const wa = feuille("Postes (synthèse)", da(["Société", "IDCC", "Emploi", "Statut", "Classification déclarée", "Contrats", "Contrats retenus", "Base temps plein mini", "Médiane", "Maxi", "Minimum conventionnel (à saisir)", "Écart mini − minimum", "Fiche convention", "Légifrance"]),
      R.PostesAgg.map(a => da([a.soc, a.idcc, a.emploi, a.statut, a.classif, a.nb, a.nb_val, a.min, a.med, a.max, null, null, lk(a.liens.fiche, "Fiche CCN"), lk(a.liens.legifrance, "Légifrance")])),
      da([10, 7, 32, 18, 26, 8, 8, 13, 11, 11, 14, 14, 12, 12]),
      `Une ligne par poste (société, IDCC, emploi, statut${sc ? "" : ", classification"}). Base temps plein maximale de chaque contrat ; contrats présents au moins 2 mois quand il y en a, alternants exclus. Saisir le minimum en colonne ${cA[1]}.${sc ? " Aucune classification déclarée dans les DSN : colonne masquée." : ""}`);
    R.PostesAgg.forEach((a, i) => { const r = 4 + i, [h, k, c0] = cA; wa.getCell(r, c0).value = {formula: `IF(OR(${k}${r}="",${h}${r}=""),"",${h}${r}-${k}${r})`}; (sc ? [7, 8, 9, 10, 11] : [8, 9, 10, 11, 12]).forEach(c => wa.getCell(r, c).numFmt = "#,##0.00"); });
  }
  feuille("Fichiers", ["Fichier", "Statut"], [...A.decls.map(d => [d.path, "Lu"]), ...A.doublons.map(([a, b]) => [a, "Doublon de " + b.split("/").pop()]), ...A.ignores.map(p => [p, "Ignoré (pas une DSN)"])], [90, 40]);
  return wb.xlsx.writeBuffer();
}

/* ---------- kit prérempli : écriture directe dans le XML pour garder formules, listes et mises en forme ---------- */
const arr = x => Array.prototype.slice.call(x);
const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const colNum = s => s.split("").reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0);
const colLet = n => { let s = ""; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; } return s; };
const excelDate = d => (d - Date.UTC(1899, 11, 30)) / DAY;
async function remplirKit(JSZip, Parser, Serializer, kitBytes, A, S, R, code) {
  const zip = await JSZip.loadAsync(kitBytes);
  const XP = new Parser(), X = new Serializer();
  const xml = async p => XP.parseFromString(await zip.file(p).async("string"), "application/xml");
  const wbx = await xml("xl/workbook.xml"), rels = await xml("xl/_rels/workbook.xml.rels");
  const tgt = {}; for (const r of arr(rels.getElementsByTagName("Relationship"))) tgt[r.getAttribute("Id")] = r.getAttribute("Target");
  const sheets = {};
  for (const s of arr(wbx.getElementsByTagName("sheet"))) {
    let t = tgt[s.getAttribute("r:id")] || tgt[s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id")];
    t = t.startsWith("/") ? t.slice(1) : "xl/" + t; sheets[s.getAttribute("name")] = t;
  }
  if (!sheets["Entités"]) throw new Error("Le kit fourni n'a pas d'onglet Entités : il faut le kit v2.");
  let sst = [];
  if (zip.file("xl/sharedStrings.xml")) { const d = await xml("xl/sharedStrings.xml");
    sst = arr(d.getElementsByTagName("si")).map(si => arr(si.getElementsByTagName("t")).map(t => t.textContent).join("")); }
  const docs = {};
  const sheet = async n => docs[n] || (docs[n] = await xml(sheets[n]));
  function findCell(doc, ref, create) {
    const rn = +ref.replace(/[A-Z]+/, ""), cn = colNum(ref.replace(/\d+/, ""));
    const sd = doc.getElementsByTagName("sheetData")[0];
    let row = null, before = null;
    for (const r of arr(sd.getElementsByTagName("row"))) { const n = +r.getAttribute("r"); if (n === rn) { row = r; break; } if (n > rn) { before = r; break; } }
    if (!row) { if (!create) return null; row = doc.createElementNS(NS, "row"); row.setAttribute("r", rn); sd.insertBefore(row, before); }
    let cell = null, cb = null;
    for (const c of arr(row.getElementsByTagName("c"))) { const n = colNum(c.getAttribute("r").replace(/\d+/, "")); if (n === cn) { cell = c; break; } if (n > cn) { cb = c; break; } }
    if (!cell) { if (!create) return null; cell = doc.createElementNS(NS, "c"); cell.setAttribute("r", ref); row.insertBefore(cell, cb); }
    return cell;
  }
  function get(doc, ref) {
    const c = findCell(doc, ref, false); if (!c) return null;
    const v = c.getElementsByTagName("v")[0], t = c.getAttribute("t");
    if (t === "s" && v) return sst[+v.textContent];
    if (t === "inlineStr") return arr(c.getElementsByTagName("t")).map(x => x.textContent).join("");
    if (!v) return null; return t === "str" ? v.textContent : num(v.textContent);
  }
  function set(doc, ref, val) {
    const c = findCell(doc, ref, val !== null && val !== undefined && val !== "");
    if (!c) return;
    for (const tag of ["f", "v", "is"]) for (const e of arr(c.getElementsByTagName(tag))) c.removeChild(e);
    c.removeAttribute("t");
    if (val === null || val === undefined || val === "") return;
    if (val instanceof Date) val = excelDate(val);
    if (typeof val === "number") { const v = doc.createElementNS(NS, "v"); v.textContent = String(val); c.appendChild(v); }
    else { c.setAttribute("t", "inlineStr"); const is = doc.createElementNS(NS, "is"), t = doc.createElementNS(NS, "t");
      t.setAttribute("xml:space", "preserve"); t.textContent = String(val); is.appendChild(t); c.appendChild(is); }
  }
  const at = (doc, r, c, v) => set(doc, colLet(c) + r, v);
  const M = await sheet("Mission"), E = await sheet("Entités"), C = await sheet("Contrôles"), K = await sheet("Constats"), D = await sheet("Détail constats");
  set(M, "B4", code);
  const m0 = A.decls.map(d => d.mois).sort((a, b) => mkey(a) - mkey(b))[0];
  set(M, "B9", new Date(Date.UTC(m0[0], m0[1] - 1, 1)));
  const P = A.P, T = P.tests, charges = P.charges; set(M, "B18", charges);
  S.slice(0, 15).forEach((s, i) => { const r = 6 + i;
    [s.soc, s.siren, s.ape, s.idcc.join(", "), s.eff_moy].forEach((v, j) => at(E, r, j + 1, v));
    at(E, r, 21, s.fnal); at(E, r, 22, s.cfp); at(E, r, 23, s.vm); at(E, r, 24, s.at[0] || null);
    at(E, r, 27, "Effectif = salariés en fin de mois selon la DSN : remplacer par l'effectif moyen légal N-1. Saisir les 1res années de seuil." + (s.at.length > 1 ? " Autres taux AT : " + s.at.slice(1).join(", ") : "")); });
  const row = {}; for (let r = 8; r < 200; r++) { const v = get(C, "A" + r); if (v) row[v] = r; }
  const res = (id, r1_, com) => { if (row[id]) { at(C, row[id], 13, r1_); at(C, row[id], 14, "Tests_DSN"); at(C, row[id], 15, com); } };
  const c = A.contingent, dep = R.HS.filter(h => h.depassement > 0), hsH = Math.round(dep.reduce((a, h) => a + h.depassement, 0));
  if (T.hs) res("C312", dep.length ? "Non conforme" : "Conforme", dep.length ? `${dep.length} salariés au-delà de ${c} h (${hsH} h). Contrôler l'accord sur le contingent et les repos.` : `Aucun salarié au-delà de ${c} h sur la période`);
  const acc = counter(); R.CDD.filter(x => x.motif === "02").forEach(x => inc(acc, x.soc));
  if (T.cdd) res("C304", acc.size ? "À surveiller" : "Conforme", "CDD pour accroissement par société : " + [...acc].sort((a, b) => b[1] - a[1]).map(([k, v]) => k + " " + v).join(", "));
  const al = R.CDD.filter(x => x.alerte.length).length;
  if (T.cdd) res("C305", al ? "À surveiller" : "Conforme", `${al} CDD avec alerte (durée, motif, poursuite après le terme, carence) : voir l'onglet CDD`);
  if (T.tp) res("C306", R.TP.length ? "À surveiller" : "Conforme", `${R.TP.length} temps partiels sous ${P.tpHebdo} h par semaine`);
  if (R.Mineurs.length) res("C204", "À surveiller", `${R.Mineurs.length} salarié(s) mineur(s) : vérifier la visite avant affectation`);
  if (T.multi) res("C317", R.Multi.length ? "À surveiller" : "Conforme", `${R.Multi.length} cas de salariés déclarés par plusieurs sociétés le même mois`);
  const ec = S.filter(s => [s.fnal, s.cfp, s.vm].join() !== attendu(s.eff_moy, P).join()).map(s => s.soc);
  if (T.taux) res("C419", ec.length ? "À surveiller" : "Conforme", ec.length ? "Taux à analyser (gel des seuils, zone VM) : " + ec.join(", ") : "Taux cohérents avec l'effectif déclaré");
  const Q = Object.values(R.Qualite), sans = Q.reduce((a, v) => a + (v.get("Classification conventionnelle absente") || 0), 0), tot = Q.reduce((a, v) => a + v.get("Contrats du dernier mois"), 0);
  if (T.postes && row.C402) { at(C, row.C402, 14, "Tests_DSN"); at(C, row.C402, 15, `${R.PostesAgg.length} postes extraits avec leur base temps plein : comparer aux minima (onglets Postes du classeur de tests, liens vers la convention)`); }
  if (T.qualite) res("C420", sans ? "À surveiller" : "Conforme", `Classification conventionnelle absente pour ${sans} contrats sur ${tot}`);
  for (let r = 6; r < 106; r++) for (const col of [2, 4, 5, 6, 7, 8, 9, 14, 16, 18, 19]) at(K, r, col, null);
  if (dep.length) {
    const val = dep.reduce((a, h) => a + h.depassement * (h.taux_base_estime || 0), 0);
    at(K, 6, 2, "C312"); at(K, 6, 4, `Contingent de ${c} h dépassé sans contrepartie en repos visible (${hsH} h au-delà)`);
    at(K, 6, 5, `${dep.length} salariés (détail n° 1)`); at(K, 6, 6, "Rappel de salaire"); at(K, 6, 7, "Critique");
    at(K, 6, 14, Math.round(val * (1 + charges)));
    at(K, 6, 16, "Vérifier l'accord fixant le contingent ; à défaut, ouvrir les repos (100 % au-delà de 20 salariés) et consulter le CSE"); at(K, 6, 19, "À traiter");
    dep.forEach((h, i) => { const r = 5 + i; [1, h.soc, h.sal.split(" ").slice(0, 2).join(" "), "Période DSN", h.depassement, h.taux_base_estime].forEach((v, j) => at(D, r, j + 1, v));
      at(D, r, 8, "Heures au-delà du contingent × taux de base estimé (repos à 100 %)"); });
  }
  for (const n in docs) zip.file(sheets[n], X.serializeToString(docs[n]));
  // recalcul à l'ouverture
  const cp = wbx.getElementsByTagName("calcPr")[0];
  if (cp) { cp.setAttribute("fullCalcOnLoad", "1"); zip.file("xl/workbook.xml", X.serializeToString(wbx)); }
  zip.remove("xl/calcChain.xml");
  return zip.generateAsync({type: "uint8array", compression: "DEFLATE"});
}
const API = {VERSION, DEFAUTS, liensCCN, STATUT, analyser, societes, tests, synthese, attendu, ecrireTests, remplirKit, moisTxt, sha1};
if (typeof module !== "undefined" && module.exports) module.exports = API; else G.DSN = API;
})(typeof window !== "undefined" ? window : globalThis);
