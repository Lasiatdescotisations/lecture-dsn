"""Assemble index.html : page.html + JSZip + ExcelJS + moteur, en un seul fichier autonome.
Usage : python build.py [--kit chemin/vers/kit.xlsx]
Prérequis : npm install jszip@3.10.1 exceljs@4.4.0 jspdf@2.5.2 jspdf-autotable@3.8.4 (dans ce dossier)."""
import argparse, base64, os
H = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser(); ap.add_argument("--kit"); ap.add_argument("--sortie", default=os.path.join(H, "index.html")); a = ap.parse_args()
js = lambda p: open(os.path.join(H, p), encoding="utf-8").read().replace("</script", "<\\/script")
h = open(os.path.join(H, "src", "page.html"), encoding="utf-8").read()
h = h.replace("/*JSZIP*/", js("node_modules/jszip/dist/jszip.min.js"), 1).replace("/*EXCELJS*/", js("node_modules/exceljs/dist/exceljs.min.js"), 1)
h = h.replace("/*CORE*/", js("src/lecture_dsn_core.js"), 1)
h = h.replace("/*JSPDF*/", js("node_modules/jspdf/dist/jspdf.umd.min.js"), 1).replace("/*AUTOTABLE*/", js("node_modules/jspdf-autotable/dist/jspdf.plugin.autotable.min.js"), 1)
h = h.replace("/*IFC*/", js("src/lecture_dsn_ifc.js"), 1)
h = h.replace("/*COTIS*/", js("src/lecture_dsn_cotis.js"), 1)
h = h.replace("/*TS*/", js("src/lecture_dsn_ts.js"), 1)
h = h.replace("/*KIT*/", base64.b64encode(open(a.kit, "rb").read()).decode() if a.kit else "", 1)
open(a.sortie, "w", encoding="utf-8").write(h); print("Écrit :", a.sortie)
