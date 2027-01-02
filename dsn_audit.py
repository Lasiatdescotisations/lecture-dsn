# -*- coding: utf-8 -*-
"""
dsn_audit.py - Lecture des DSN mensuelles et tests d'audit social (kit v2)

Usage :
    python dsn_audit.py DOSSIER_DSN [--kit Kit_audit_social_v2.xlsx] [--sortie DOSSIER]
                        [--code CLIENT-001] [--contingent 220] [--nominatif]

Le script lit tous les fichiers DSN au format texte (.txt, .dsn) du dossier et de ses
sous-dossiers, sans jamais les modifier, puis écrit :
  - Tests_DSN_<code>.xlsx : résultats détaillés par test ;
  - Kit_<code>_prerempli.xlsx (si --kit est fourni) : copie du kit v2 avec les onglets
    Entités, Contrôles, Constats et Détail constats préremplis.

Confidentialité : par défaut, les salariés sont désignés par leurs initiales et un
identifiant de 4 caractères tiré du NIR (non réversible). --nominatif ajoute nom et
prénom pour les feuilles de travail internes ; ne pas diffuser ce fichier.

Dépendance : openpyxl (pip install openpyxl). Python 3.8 ou plus.
"""
import argparse, collections, datetime as dt, hashlib, os, re, shutil, sys

try:
    import openpyxl
    from openpyxl.styles import Font, PatternFill, Alignment
except ImportError:
    sys.exit("Module openpyxl manquant : lancer « pip install openpyxl ».")

VERSION = "1.1 (janvier 2027)"

# ----------------------------------------------------------------- libellés
MOTIF_CDD = {"01": "Remplacement d'un salarié absent", "02": "Accroissement temporaire d'activité",
             "03": "Emploi saisonnier"}
MOTIF_FIN = {"020": "Licenciement (autre motif)", "031": "Fin de CDD", "043": "Rupture conventionnelle",
             "058": "Prise d'acte", "059": "Démission",
             "091": "Licenciement pour inaptitude d'origine non professionnelle",
             "092": "Licenciement pour inaptitude d'origine professionnelle"}
NATURE = {"01": "CDI", "02": "CDD", "03": "Intérim", "07": "CDI intermittent", "29": "Formation",
          "80": "Mandat social", "81": "Mandat électif", "90": "Autre"}
DISPO_ALT = {"61": "Contrat de professionnalisation", "64": "Apprentissage (public)", "65": "Apprentissage"}
STATUT = {"01": "Cadre dirigeant", "02": "Autre cadre", "03": "Cadre (art. 4 bis)", "04": "Profession intermédiaire",
          "05": "Employé administratif", "06": "Employé de commerce", "07": "Ouvrier"}
# CTP URSSAF utiles
CTP_FNAL_DEPL, CTP_FNAL_PLAF = "236", "332"
CTP_CFP_PLUS11, CTP_CFP_MOINS11 = "971", "959"
CTP_VM = "900"

# ----------------------------------------------------------------- lecture
def lire(path):
    """Renvoie la liste (rubrique, valeur) d'un fichier DSN texte."""
    raw = open(path, "rb").read()
    for enc in ("utf-8", "latin-1"):
        try:
            txt = raw.decode(enc); break
        except UnicodeDecodeError:
            continue
    out = []
    for line in txt.splitlines():
        m = re.match(r"^(S\d\d\.G\d\d\.\d\d\.\d\d\d),'?(.*?)'?\s*$", line.strip())
        if m:
            out.append((m.group(1), m.group(2)))
    return out, hashlib.md5(raw).hexdigest()

def date(s):
    try:
        return dt.date(int(s[4:8]), int(s[2:4]), int(s[0:2]))
    except Exception:
        return None

def num(s):
    try:
        return float(s)
    except Exception:
        return 0.0

class Declaration:
    def __init__(self, path, recs):
        self.path = path
        self.ent = {}          # rubriques entreprise / établissement (première occurrence)
        self.bordereau = []    # blocs S21.G00.23
        self.versements = []   # blocs S21.G00.20
        self.individus = []
        cur = None; blocs = None
        for k, v in recs:
            bloc, champ = k[8:10], k[11:14]
            if k.startswith("S20") or bloc in ("06", "11"):
                if bloc in ("06", "11") and not k.startswith("S21"):
                    pass
                self.ent.setdefault(k, v)
                continue
            if bloc == "20" and k.startswith("S21"):
                if champ == "001": self.versements.append({})
                if self.versements: self.versements[-1][champ] = v
                continue
            if bloc == "23":
                if champ == "001": self.bordereau.append({})
                if self.bordereau: self.bordereau[-1][champ] = v
                continue
            if k == "S21.G00.30.001" or (bloc == "30" and cur is None):
                cur = {"30": {}}; self.individus.append(cur)
            if cur is None:
                continue
            if bloc == "30":
                cur["30"][champ] = v
            else:
                lst = cur.setdefault(bloc, [])
                if champ == "001" or not lst:
                    lst.append({})
                lst[-1][champ] = v
        p = self.ent.get("S20.G00.05.005", "")
        self.mois = (int(p[4:8]), int(p[2:4])) if len(p) == 8 else None
        self.fin_mois = date(self.ent.get("S20.G00.05.007", "")) or (
            dt.date(self.mois[0], self.mois[1], 28) if self.mois else None)
        self.siren = self.ent.get("S21.G00.06.001", "?")
        self.nic = self.ent.get("S21.G00.11.001", "")
        self.ape = self.ent.get("S21.G00.06.003", "")  # supprimée en norme P27V01 (janvier 2027)
        self.idcc = self.ent.get("S21.G00.06.015", "") or self.ent.get("S21.G00.11.022", "")
        self.nature_decl = self.ent.get("S20.G00.05.001", "")

def ident(p30, nominatif):
    nir = p30.get("001") or p30.get("020") or (p30.get("002", "") + p30.get("006", ""))
    h = hashlib.sha1(("dsn_audit|" + nir).encode()).hexdigest()[:4].upper()
    ini = (p30.get("004", "?")[:1] + "." + p30.get("002", "?")[:1] + ".").upper()
    lib = f"{ini} #{h}"
    if nominatif:
        lib += f" {p30.get('002','')} {p30.get('004','')}"
    return nir, lib

# ----------------------------------------------------------------- analyse
def analyser(dossier, nominatif, contingent):
    decls, vus, doublons, ignores = [], {}, [], []
    for racine, _, fichiers in os.walk(dossier):
        for f in sorted(fichiers):
            if not f.lower().endswith((".txt", ".dsn", ".edi")):
                continue
            p = os.path.join(racine, f)
            recs, h = lire(p)
            if not recs or not any(k == "S20.G00.05.005" for k, _ in recs):
                ignores.append(p); continue
            if h in vus:
                doublons.append((p, vus[h])); continue
            vus[h] = p
            decls.append(Declaration(p, recs))
    if not decls:
        sys.exit("Aucune DSN lisible dans " + dossier)

    code_soc = {}
    for d in decls:
        code_soc.setdefault(d.siren, os.path.basename(os.path.dirname(d.path)) or d.siren)
    lignes = []        # une ligne par contrat et par mois
    bord = []          # lignes de bordereau
    mensuel = collections.defaultdict(lambda: collections.Counter())
    taux_at = collections.defaultdict(collections.Counter)
    for d in decls:
        soc = code_soc[d.siren]
        km = (soc, d.siren, d.nic, d.mois)
        for v in d.versements:
            org = v.get("001", "")
            lib = "URSSAF" if re.fullmatch(r"\d{14}", org) and org != "30558637200321" else org
            mensuel[km]["Versement " + ("PAS" if org == "DGFIP" else org)] += num(v.get("005"))
        for b in d.bordereau:
            bord.append(dict(soc=soc, siren=d.siren, nic=d.nic, mois=d.mois, ctp=b.get("001"),
                             qual=b.get("002"), taux=b.get("003"), assiette=num(b.get("004")),
                             montant=num(b.get("005"))))
        for i in d.individus:
            nir, lib = ident(i["30"], nominatif)
            naiss = date(i["30"].get("006", ""))
            r51 = i.get("51", []); r62 = i.get("62", []); r52 = i.get("52", [])
            for c in i.get("40", []):
                num_c = c.get("009")
                def s51(t, champ="013"):
                    return sum(num(x.get(champ)) for x in r51 if x.get("011") == t and x.get("010") in (num_c, None))
                brut = s51("001")
                taux_at[soc][c.get("043")] += 1
                mensuel[km]["Brut (51.001)"] += brut
                mensuel[km]["Contrats"] += 1
                lignes.append(dict(
                    soc=soc, siren=d.siren, nic=d.nic, mois=d.mois, fin_mois=d.fin_mois, nir=nir, sal=lib,
                    naiss=naiss, debut=date(c.get("001", "")), fin_prev=date(c.get("010", "")),
                    statut=c.get("002"), nature=c.get("007"), dispo=c.get("008"), num=num_c,
                    unite=c.get("011"), quot=num(c.get("013")), quot_ref=num(c.get("012")), modal=c.get("014"),
                    idcc=c.get("017"), motif=c.get("021"), classif=c.get("041"), emploi=c.get("006"),
                    risque=c.get("040"), at=c.get("043"), brut=brut, base=s51("010"),
                    hs_h=s51("017", "012"), hs_m=s51("017"), hs_x=s51("036", "012"),
                    fins=[(date(x.get("001", "")), x.get("002")) for x in r62],
                    ifc=sum(num(x.get("002")) for x in r52 if x.get("001") == "004")))
    return dict(decls=decls, doublons=doublons, ignores=ignores, code_soc=code_soc, lignes=lignes,
                bord=bord, mensuel=mensuel, taux_at=taux_at, contingent=contingent, dossier=dossier)

def societes(A):
    out = []
    par = collections.defaultdict(list)
    for d in A["decls"]:
        par[d.siren].append(d)
    for siren, ds in sorted(par.items(), key=lambda x: A["code_soc"][x[0]]):
        soc = A["code_soc"][siren]
        mois = sorted({d.mois for d in ds})
        eff = []
        for m in mois:
            nirs = {l["nir"] for l in A["lignes"] if l["siren"] == siren and l["mois"] == m
                    and l["nature"] not in ("80", "81")}
            eff.append(len(nirs))
        ctps = collections.defaultdict(set)
        for b in A["bord"]:
            if b["siren"] == siren:
                ctps[b["ctp"]].add(b["taux"])
        fnal = "0,50 % déplafonné" if CTP_FNAL_DEPL in ctps else ("0,10 % plafonné" if CTP_FNAL_PLAF in ctps else "?")
        cfp = "1 %" if CTP_CFP_PLUS11 in ctps else ("0,55 %" if CTP_CFP_MOINS11 in ctps else "?")
        vm_t = sorted(t for t in ctps.get(CTP_VM, set()) if t and t != "0.00")
        vm = "Oui" if CTP_VM in ctps else "Non"
        at = [k for k, _ in A["taux_at"][soc].most_common() if k]
        out.append(dict(soc=soc, siren=siren, ape=next((d.ape for d in sorted(ds, key=lambda d: d.mois or (0, 0), reverse=True) if d.ape), ""), idcc=sorted({d.idcc for d in ds}),
                        etabs=sorted({d.nic for d in ds}), mois=mois, eff=eff,
                        eff_moy=round(sum(eff) / len(eff), 1) if eff else 0,
                        fnal=fnal, cfp=cfp, vm=vm, vm_taux=", ".join(t.replace(".", ",") + " %" for t in vm_t),
                        at=[a.replace(".", ",") + " %" for a in at]))
    return out

def attendu(eff):
    return ("0,50 % déplafonné" if eff >= 50 else "0,10 % plafonné", "1 %" if eff >= 11 else "0,55 %",
            "Oui" if eff >= 11 else "Non")

# ----------------------------------------------------------------- tests
def tests(A):
    L = A["lignes"]; R = {}
    # T1 heures supplémentaires : cumul annuel
    # cumul par année civile ; type 036 (norme 2027) compté à part
    hs = collections.defaultdict(lambda: [0.0, 0.0, set(), None, 0.0])
    for l in L:
        if l["hs_h"] or l["hs_m"] or l["hs_x"]:
            k = (l["soc"], l["nir"], l["mois"][0])
            h = hs[k]; h[0] += l["hs_h"]; h[1] += l["hs_m"]; h[2].add(l["mois"]); h[3] = l["sal"]; h[4] += l["hs_x"]
    nb_mois = {}
    for l in L:
        nb_mois.setdefault((l["soc"], l["mois"][0]), set()).add(l["mois"])
    rows = []
    for (soc, nir, an), (hh, mm, ms, sal, hx) in hs.items():
        n = len(nb_mois[(soc, an)]); proj = hh * 12 / n if n else hh
        taux_hs = mm / hh if hh else 0
        rows.append(dict(soc=soc, sal=sal, nir=nir, annee=an, heures_036=round(hx, 2), heures=round(hh, 2), montant=round(mm, 2), mois_hs=len(ms),
                         mois_couverts=n, projection=round(proj, 1),
                         depassement=round(max(0, hh - A["contingent"]), 2),
                         depassement_proj=round(max(0, proj - A["contingent"]), 1),
                         taux_base_estime=round(taux_hs / 1.25, 2) if taux_hs else None))
    R["HS"] = sorted(rows, key=lambda r: -r["heures"])
    # T2 CDD
    cdd = {}
    for l in L:
        if l["nature"] != "02":
            continue
        k = (l["soc"], l["nir"], l["num"], l["debut"])
        c = cdd.setdefault(k, dict(soc=l["soc"], sal=l["sal"], nir=l["nir"], debut=l["debut"], fin_prev=l["fin_prev"],
                                   motif=l["motif"], dispo=l["dispo"], emploi=l["emploi"], mois=set(), fin_reelle=None))
        c["mois"].add(l["mois"]); c["fin_prev"] = l["fin_prev"] or c["fin_prev"]
        for f, m in l["fins"]:
            c["fin_reelle"] = f
    lst = []
    par_sal = collections.defaultdict(list)
    for c in cdd.values():
        fin = c["fin_reelle"] or c["fin_prev"]
        dur = round((fin - c["debut"]).days / 30.44, 1) if fin and c["debut"] else None
        alerte = []
        if c["dispo"] not in DISPO_ALT and dur and dur > 18: alerte.append("Durée > 18 mois")
        if not c["fin_prev"]: alerte.append("Sans date de fin prévue")
        if not c["motif"] and c["dispo"] not in DISPO_ALT: alerte.append("Motif absent")
        if c["fin_prev"] and c["dispo"] not in DISPO_ALT:
            dernier = max(c["mois"])
            dern_jour = dt.date(dernier[0], dernier[1], 1)
            depasse = (c["fin_reelle"] and (c["fin_reelle"] - c["fin_prev"]).days > 0) or \
                      (not c["fin_reelle"] and dern_jour > c["fin_prev"])
            if depasse:
                alerte.append("Poursuivi après la fin prévue déclarée : renouvellement écrit à vérifier (risque CDI, L1243-11)")
        c.update(duree=dur, alerte=alerte); lst.append(c)
        par_sal[(c["soc"], c["nir"])].append(c)
    for k, v in par_sal.items():
        v = sorted(v, key=lambda c: c["debut"] or dt.date(1900, 1, 1))
        for a, b in zip(v, v[1:]):
            fa = a["fin_reelle"] or a["fin_prev"]
            if fa and b["debut"] and a["duree"] and b["dispo"] not in DISPO_ALT:
                ecart = (b["debut"] - fa).days
                if 0 < ecart < a["duree"] * 30.44 / 3 and b["motif"] == a["motif"] and a["motif"] in ("02",):
                    b["alerte"].append(f"Successif à {ecart} j d'un CDD de même motif : carence à vérifier")
    R["CDD"] = sorted(lst, key=lambda c: (c["soc"], c["debut"] or dt.date(1900, 1, 1)))
    # T3 temps partiel < 24 h (104 h par mois)
    tp = {}
    for l in L:
        if l["modal"] == "20" and l["unite"] == "10" and 0 < l["quot"] < 104 and l["dispo"] not in DISPO_ALT:
            tp[(l["soc"], l["nir"])] = dict(soc=l["soc"], sal=l["sal"], quotite=l["quot"], mois=l["mois"], emploi=l["emploi"])
    R["TP"] = list(tp.values())
    # T4 mineurs
    mn = {}
    for l in L:
        if l["naiss"] and l["fin_mois"]:
            age = (l["fin_mois"] - l["naiss"]).days / 365.25
            if age < 18:
                mn[(l["soc"], l["nir"])] = dict(soc=l["soc"], sal=l["sal"], age=int(age), mois=l["mois"],
                                               nature=NATURE.get(l["nature"], l["nature"]),
                                               dispositif=DISPO_ALT.get(l["dispo"], ""), emploi=l["emploi"])
    R["Mineurs"] = list(mn.values())
    # T5 multi-sociétés
    pm = collections.defaultdict(set); lib = {}
    for l in L:
        if l["nature"] not in ("80", "81"):
            pm[(l["nir"], l["mois"])].add(l["soc"]); lib[l["nir"]] = l["sal"]
    R["Multi"] = [dict(sal=lib[n], mois=m, societes=", ".join(sorted(s))) for (n, m), s in pm.items() if len(s) > 1]
    # T6 sorties
    so = {}
    for l in L:
        for f, m in l["fins"]:
            so[(l["soc"], l["nir"], f)] = dict(soc=l["soc"], sal=l["sal"], date=f, code=m,
                                              motif=MOTIF_FIN.get(m, "Voir nomenclature S21.G00.62.002"),
                                              nature=NATURE.get(l["nature"], l["nature"]))
    R["Sorties"] = sorted(so.values(), key=lambda s: (s["soc"], s["date"] or dt.date(1900, 1, 1)))
    # T7 qualité DSN
    q = collections.defaultdict(collections.Counter)
    for l in L:
        if l["fin_mois"] and l["mois"] == max(x["mois"] for x in L if x["soc"] == l["soc"]):
            q[l["soc"]]["Contrats du dernier mois"] += 1
            if not l["classif"] or "SANS CLASSEMENT" in (l["classif"] or "").upper():
                q[l["soc"]]["Classification conventionnelle absente"] += 1
            if l["nature"] == "02" and not l["fin_prev"]:
                q[l["soc"]]["CDD sans date de fin prévue"] += 1
            if l["nature"] == "02" and not l["motif"] and l["dispo"] not in DISPO_ALT:
                q[l["soc"]]["CDD sans motif de recours"] += 1
            if not l["at"]:
                q[l["soc"]]["Taux AT absent"] += 1
    R["Qualite"] = q
    return R

# ----------------------------------------------------------------- écriture
H = Font(bold=True, color="FFFFFF"); HF = PatternFill("solid", fgColor="1F3A5F"); WR = Alignment(wrap_text=True, vertical="top")

def uniq(hs):
    """Nombre de salariés distincts (une ligne HS par année civile)."""
    return len({(h["soc"], h["nir"]) for h in hs})

def feuille(wb, nom, entetes, lignes, largeurs=None, note=None):
    ws = wb.create_sheet(nom[:31])
    r0 = 1
    if note:
        ws.cell(1, 1, note).font = Font(italic=True, color="595959"); r0 = 3
    for j, e in enumerate(entetes, 1):
        c = ws.cell(r0, j, e); c.font = H; c.fill = HF; c.alignment = WR
    for i, row in enumerate(lignes, r0 + 1):
        for j, v in enumerate(row, 1):
            if isinstance(v, tuple) and len(v) == 2 and all(isinstance(x, int) for x in v):
                v = f"{v[1]:02d}/{v[0]}"
            ws.cell(i, j, v)
    for j, w in enumerate(largeurs or [], 1):
        ws.column_dimensions[openpyxl.utils.get_column_letter(j)].width = w
    ws.freeze_panes = ws.cell(r0 + 1, 1)
    if lignes:
        ws.auto_filter.ref = f"A{r0}:{openpyxl.utils.get_column_letter(len(entetes))}{r0 + len(lignes)}"
    return ws

def ecrire_tests(A, S, R, chemin, code):
    rel = lambda p: os.path.relpath(p, A.get("dossier", os.path.dirname(p)))
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = "Synthèse"
    c = A["contingent"]
    hs_dep = [h for h in R["HS"] if h["depassement"] > 0]; hs_x = round(sum(h["heures_036"] for h in R["HS"]), 2)
    cdd_al = [x for x in R["CDD"] if x["alerte"]]
    lignes = [
        ("Outil", f"dsn_audit.py {VERSION}"), ("Client", code), ("Date d'exécution", dt.date.today().strftime("%d/%m/%Y")),
        ("Déclarations lues", len(A["decls"])), ("Doublons ignorés", len(A["doublons"])),
        ("Fichiers non DSN ignorés", len(A["ignores"])), ("Sociétés (SIREN)", len(S)),
        ("Période", f"{min(d.mois for d in A['decls'])[1]:02d}/{min(d.mois for d in A['decls'])[0]} à "
                    f"{max(d.mois for d in A['decls'])[1]:02d}/{max(d.mois for d in A['decls'])[0]}"),
        ("", ""),
        ("Test", "Résultat"),
        ("C312 Heures supplémentaires", f"{uniq(hs_dep)} salariés au-delà de {c} h ; {round(sum(h['depassement'] for h in hs_dep))} h au-delà ; "
                                        f"{uniq([h for h in R['HS'] if h['depassement_proj'] > 0])} au-delà en projection annuelle"
                                        + (f" ; {hs_x} h déclarées en type 036, non ajoutées au cumul" if hs_x else "")),
        ("C304 / C305 CDD", f"{len(R['CDD'])} CDD distincts ; {len(cdd_al)} avec alerte"),
        ("C306 Temps partiel < 24 h", f"{len(R['TP'])} salariés"),
        ("C204 Mineurs", f"{len(R['Mineurs'])} salariés"),
        ("C317 Plusieurs sociétés le même mois", f"{len(R['Multi'])} cas"),
        ("C419 Taux URSSAF", f"{sum(1 for s in S if (s['fnal'], s['cfp'], s['vm']) != attendu(s['eff_moy']))} sociétés à analyser (voir Sociétés)"),
        ("C420 Qualité DSN", "; ".join(f"{k} : {v.get('Classification conventionnelle absente', 0)}/{v['Contrats du dernier mois']} sans classification" for k, v in R["Qualite"].items())),
        ("Sorties", f"{len(R['Sorties'])} fins de contrat déclarées"),
        ("", ""),
        ("Limites", "L'effectif est le nombre de salariés présents en fin de mois (hors mandataires), pas l'effectif moyen légal. "
                    "Le contingent appliqué est celui saisi ; vérifier l'accord collectif. Les taux attendus supposent le gel des seuils levé : "
                    "les confronter à l'onglet Entités du kit."),
    ]
    for i, (a, b) in enumerate(lignes, 1):
        ws.cell(i, 1, a).font = Font(bold=True); ws.cell(i, 2, b).alignment = WR
    ws.column_dimensions["A"].width = 36; ws.column_dimensions["B"].width = 110
    feuille(wb, "Sociétés", ["Société", "SIREN", "APE", "IDCC", "Établissements", "Mois", "Salariés fin de mois (moyenne)",
                             "Salariés par mois", "FNAL déclaré", "CFP déclarée", "VM déclaré", "Taux VM", "Taux AT",
                             "FNAL attendu*", "CFP attendue*", "VM attendu*", "Écart"],
            [[s["soc"], s["siren"], s["ape"], ", ".join(s["idcc"]), ", ".join(s["etabs"]), len(s["mois"]), s["eff_moy"],
              " ".join(str(e) for e in s["eff"]), s["fnal"], s["cfp"], s["vm"], s["vm_taux"], ", ".join(s["at"])]
             + list(attendu(s["eff_moy"])) + ["À analyser" if (s["fnal"], s["cfp"], s["vm"]) != attendu(s["eff_moy"]) else ""]
             for s in S], [14, 11, 7, 7, 12, 6, 12, 30, 16, 9, 8, 10, 14, 16, 9, 8, 11],
            "* Attendu selon le nombre de salariés de la période, sans gel des seuils ni zone VM : point de départ, pas une conclusion.")
    feuille(wb, "Mensuel", ["Société", "SIREN", "NIC", "Mois"] + sorted({k for v in A["mensuel"].values() for k in v}),
            [[k[0], k[1], k[2], k[3]] + [round(v.get(x, 0), 2) for x in sorted({k for v in A["mensuel"].values() for k in v})]
             for k, v in sorted(A["mensuel"].items(), key=lambda x: (x[0][0], x[0][3]))], [14, 11, 7, 9],
            "C418 : total brut et versements par mois et par établissement, à rapprocher du journal de paie et de la comptabilité.")
    feuille(wb, "HS", ["Société", "Salarié", "Heures sup. cumulées", "Montant (€)", "Mois avec HS", "Mois couverts",
                       "Projection 12 mois (h)", f"Au-delà de {c} h", "Au-delà en projection", "Taux de base estimé (€/h)",
                       "Année", "Heures type 036 (à part)"],
            [[h["soc"], h["sal"], h["heures"], h["montant"], h["mois_hs"], h["mois_couverts"], h["projection"],
              h["depassement"], h["depassement_proj"], h["taux_base_estime"], h["annee"], h["heures_036"] or None] for h in R["HS"]],
            [14, 22, 12, 12, 8, 8, 12, 12, 12, 12, 8, 14],
            f"C312 : rubrique S21.G00.51.011 = 017, cumul par année civile. Le type 036 (norme 2027, heures exclues des réductions de cotisations) est compté à part : vérifier qu'il n'est pas déjà inclus dans le 017. Contingent retenu : {c} h. Taux de base estimé = montant des HS / heures / 1,25.")
    feuille(wb, "CDD", ["Société", "Salarié", "Début", "Fin prévue", "Fin réelle", "Durée (mois)", "Motif", "Libellé du motif",
                        "Dispositif", "Emploi", "Alertes"],
            [[x["soc"], x["sal"], x["debut"], x["fin_prev"], x["fin_reelle"], x["duree"], x["motif"],
              MOTIF_CDD.get(x["motif"], ""), DISPO_ALT.get(x["dispo"], ""), x["emploi"], " ; ".join(x["alerte"])] for x in R["CDD"]],
            [14, 22, 11, 11, 11, 8, 6, 28, 18, 26, 40], "C304 / C305 : rubriques S21.G00.40.007 = 02, .021, .010 et S21.G00.62.")
    feuille(wb, "Temps partiel", ["Société", "Salarié", "Quotité mensuelle (h)", "Dernier mois", "Emploi"],
            [[t["soc"], t["sal"], t["quotite"], t["mois"], t["emploi"]] for t in R["TP"]], [14, 22, 12, 10, 30],
            "C306 : temps partiels sous 104 h par mois (24 h par semaine), hors alternance. Vérifier dérogation écrite ou accord de branche.")
    feuille(wb, "Mineurs", ["Société", "Salarié", "Âge", "Mois", "Contrat", "Dispositif", "Emploi"],
            [[m["soc"], m["sal"], m["age"], m["mois"], m["nature"], m["dispositif"], m["emploi"]] for m in R["Mineurs"]],
            [14, 22, 6, 10, 10, 18, 30], "C204 : visite avant affectation, interdiction du travail de nuit et des travaux dangereux sauf dérogation.")
    feuille(wb, "Multi-sociétés", ["Salarié", "Mois", "Sociétés"], [[m["sal"], m["mois"], m["societes"]] for m in R["Multi"]],
            [22, 10, 40], "C317 : même NIR déclaré par plusieurs sociétés le même mois. Vérifier durées cumulées et mise à disposition.")
    feuille(wb, "Sorties", ["Société", "Salarié", "Date", "Code DSN", "Motif", "Contrat"],
            [[s["soc"], s["sal"], s["date"], s["code"], s["motif"], s["nature"]] for s in R["Sorties"]], [14, 22, 11, 8, 50, 10],
            "C501 à C511 : rapprocher chaque motif du dossier de rupture et des rubriques d'indemnités.")
    q = R["Qualite"]; cles = sorted({k for v in q.values() for k in v})
    feuille(wb, "Qualité DSN", ["Société"] + cles, [[s] + [v.get(k, 0) for k in cles] for s, v in sorted(q.items())], [14] + [18] * len(cles),
            "C420 : contrôles de complétude sur le dernier mois déclaré de chaque société.")
    feuille(wb, "Fichiers", ["Fichier", "Statut"], [[rel(d.path), "Lu"] for d in A["decls"]] +
            [[rel(a), "Doublon de " + os.path.basename(b)] for a, b in A["doublons"]] + [[rel(p), "Ignoré (pas une DSN)"] for p in A["ignores"]], [90, 40])
    for w in wb.worksheets:
        for row in w.iter_rows():
            for cell in row:
                if isinstance(cell.value, dt.date):
                    cell.number_format = "DD/MM/YYYY"
    wb.save(chemin)

def remplir_kit(kit, chemin, A, S, R, code):
    shutil.copyfile(kit, chemin)
    wb = openpyxl.load_workbook(chemin)
    if "Entités" not in wb.sheetnames:
        print("Le kit fourni n'a pas d'onglet Entités (kit v2 requis) : kit non rempli."); return
    m = wb["Mission"]; m["B4"] = code
    m["B9"] = dt.datetime(*min(d.mois for d in A["decls"]), 1)
    E = wb["Entités"]
    for i, s in enumerate(S[:15]):
        r = 6 + i
        for col, v in zip((1, 2, 3, 4, 5), (s["soc"], s["siren"], s["ape"], ", ".join(s["idcc"]), s["eff_moy"])):
            E.cell(r, col, v)
        E.cell(r, 21, s["fnal"]); E.cell(r, 22, s["cfp"]); E.cell(r, 23, s["vm"])
        E.cell(r, 24, s["at"][0] if s["at"] else None)
        E.cell(r, 27, "Effectif = salariés en fin de mois selon la DSN : remplacer par l'effectif moyen légal N-1. "
                      "Saisir les 1res années de seuil." + ("" if s["ape"] else " Code APE absent : rubrique supprimée des DSN à partir de janvier 2027, à relever sur sirene.gouv.fr.") + (f" Autres taux AT : {', '.join(s['at'][1:])}" if len(s["at"]) > 1 else ""))
    C = wb["Contrôles"]
    row = {C.cell(r, 1).value: r for r in range(8, 200) if C.cell(r, 1).value}
    c = A["contingent"]; hs_dep = [h for h in R["HS"] if h["depassement"] > 0]
    def res(cid, resultat, commentaire):
        if cid in row:
            C.cell(row[cid], 13, resultat); C.cell(row[cid], 14, "Tests_DSN"); C.cell(row[cid], 15, commentaire)
    res("C312", "Non conforme" if hs_dep else "Conforme",
        f"{uniq(hs_dep)} salariés au-delà de {c} h ({round(sum(h['depassement'] for h in hs_dep))} h). Contrôler l'accord sur le contingent et les repos." if hs_dep
        else f"Aucun salarié au-delà de {c} h sur la période")
    cdd_al = [x for x in R["CDD"] if x["alerte"]]
    acc = collections.Counter(x["soc"] for x in R["CDD"] if x["motif"] == "02")
    res("C304", "À surveiller" if acc else "Conforme", "CDD pour accroissement par société : " + ", ".join(f"{k} {v}" for k, v in acc.most_common()))
    res("C305", "À surveiller" if cdd_al else "Conforme", f"{len(cdd_al)} CDD avec alerte (durée, motif, carence) : voir l'onglet CDD")
    res("C306", "À surveiller" if R["TP"] else "Conforme", f"{len(R['TP'])} temps partiels sous 24 h par semaine")
    if R["Mineurs"]:
        res("C204", "À surveiller", f"{len(R['Mineurs'])} salarié(s) mineur(s) : vérifier la visite avant affectation")
    res("C317", "À surveiller" if R["Multi"] else "Conforme", f"{len(R['Multi'])} cas de salariés déclarés par plusieurs sociétés le même mois")
    ecarts = [s["soc"] for s in S if (s["fnal"], s["cfp"], s["vm"]) != attendu(s["eff_moy"])]
    res("C419", "À surveiller" if ecarts else "Conforme", ("Taux à analyser (gel des seuils, zone VM) : " + ", ".join(ecarts)) if ecarts else "Taux cohérents avec l'effectif déclaré")
    sans = sum(v.get("Classification conventionnelle absente", 0) for v in R["Qualite"].values())
    tot = sum(v["Contrats du dernier mois"] for v in R["Qualite"].values())
    res("C420", "À surveiller" if sans else "Conforme", f"Classification conventionnelle absente pour {sans} contrats sur {tot}")
    # Constats et détail
    K = wb["Constats"]; D = wb["Détail constats"]
    for r in range(6, 106):
        for col in (2, 4, 5, 6, 7, 8, 9, 14, 16, 18, 19):
            K.cell(r, col).value = None
    n = 0
    if hs_dep:
        n += 1
        val = sum(h["depassement"] * (h["taux_base_estime"] or 0) for h in hs_dep)
        K.cell(5 + n, 2, "C312"); K.cell(5 + n, 4, f"Contingent de {c} h dépassé sans contrepartie en repos visible ({round(sum(h['depassement'] for h in hs_dep))} h au-delà)")
        K.cell(5 + n, 5, f"{uniq(hs_dep)} salariés (détail n° {n})"); K.cell(5 + n, 6, "Rappel de salaire"); K.cell(5 + n, 7, "Critique")
        K.cell(5 + n, 14, round(val * (1 + (m["B18"].value or 0.42)), 0))
        K.cell(5 + n, 16, "Vérifier l'accord fixant le contingent ; à défaut, ouvrir les repos (100 % au-delà de 20 salariés) et consulter le CSE")
        K.cell(5 + n, 19, "À traiter")
        for i, h in enumerate(hs_dep):
            r = 5 + i
            for col, v in zip((1, 2, 3, 4, 5, 6, 8), (n, h["soc"], h["sal"].split(" ")[0] + " " + h["sal"].split(" ")[1],
                                                     f"Année {h['annee']}", h["depassement"], h["taux_base_estime"],
                                                     "Heures au-delà du contingent × taux de base estimé (repos à 100 %)")):
                D.cell(r, col, v)
    wb.save(chemin)

# ----------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description="Tests d'audit social à partir des DSN (kit v2.1).")
    ap.add_argument("dossier", help="Dossier contenant les DSN au format texte (sous-dossiers inclus)")
    ap.add_argument("--kit", help="Chemin du Kit_audit_social_v2.1.xlsx à préremplir")
    ap.add_argument("--sortie", default=".", help="Dossier où écrire les résultats (défaut : dossier courant)")
    ap.add_argument("--code", default="CLIENT-001", help="Code client (pas de nom en clair)")
    ap.add_argument("--contingent", type=float, default=220, help="Contingent annuel d'heures supplémentaires (défaut 220)")
    ap.add_argument("--nominatif", action="store_true", help="Ajouter nom et prénom (usage interne uniquement)")
    a = ap.parse_args()
    if os.path.abspath(a.sortie).startswith(os.path.abspath(a.dossier)) and os.path.abspath(a.sortie) == os.path.abspath(a.dossier):
        print("Attention : les résultats sont écrits dans le dossier des DSN ; aucun fichier d'origine n'est modifié.")
    os.makedirs(a.sortie, exist_ok=True)
    A = analyser(a.dossier, a.nominatif, a.contingent)
    S = societes(A); R = tests(A)
    t = os.path.join(a.sortie, f"Tests_DSN_{a.code}{'_NOMINATIF' if a.nominatif else ''}.xlsx")
    ecrire_tests(A, S, R, t, a.code); print("Écrit :", t)
    if a.kit:
        k = os.path.join(a.sortie, f"Kit_{a.code}_prerempli.xlsx")
        remplir_kit(a.kit, k, A, S, R, a.code); print("Écrit :", k)

if __name__ == "__main__":
    main()
