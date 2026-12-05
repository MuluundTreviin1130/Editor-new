# LaTeX-Pakete für 4writing

22 entpackte Pakete mit 38 LaTeX-Einstiegspunkten. Die Ordnerstruktur der Pakete und die mitgelieferten Betriebsmittel bleiben erhalten. Beigefügte Verlagspdfs sind Referenzdateien oder Ressourcen der Pakete. Die beim Test erzeugten PDFs liegen separat unter 4writing-LaTeX-Pruef-PDFs.

## Import und PDF-Kompilierung

1. Den jeweiligen Paketordner vollständig in das Quellprojekt übernehmen. Bei einer Ordnerintegration die relativen Pfade beibehalten, etwa MDPI/Definitions oder Wiley-NJD-v5/Fonts.
2. Pro Variante ausschließlich den im Vorlagenmanifest angegebenen Einstieg im dazugehörigen Arbeitsverzeichnis kompilieren. Der Compiler steht je Variante im Manifest. Die Compile-Umgebung benötigt außerdem die üblichen TeX-Live-Pakete und Schriften.
3. Bei BibTeX zuerst den angegebenen Compiler, dann BibTeX und anschließend den Compiler zweimal ausführen. COLT verwendet im Herstellerbeispiel einen Bibliografie-Platzhalter und enthält keine Zitate. Der erfolgreiche COLT-PDF-Test wurde daher ohne BibTeX durchgeführt. Bei APS, AIP und SOR sind die mitgelieferten Beispielbibliografien zusätzlich unter den von den Vorlagen erwarteten Dateinamen abgelegt.
4. In 4writing den Erfolg des nativen Compilers und die erzeugte PDF kontrollieren. Eine HTML- oder Ersatz-PDF-Vorschau ist kein Nachweis für einen erfolgreichen nativen LaTeX-Lauf.

Für Nature Portfolio ist die im Springer-Paket vorgesehene Option sn-nature in einer eigenen Einstiegskopie aktiviert. MDPI verwendet im Beispiel weiterhin den Platzhalter journal. Die konkrete Journal-Kennung bei Projektanlage auswählen. Wiley verwendet in diesem Paket XeLaTeX, die ACL-LuaLaTeX-Variante LuaLaTeX.

Zusätzlich beigelegt sind benötigte CTAN-Dateien und Beispielgrafiken. Bei MDPI, Springer Nature und Springer LNCS liegen aus den mitgelieferten EPS-Dateien erzeugte PDF-Ressourcen bei. Die Verlagstexte und Klassen wurden dafür nicht bearbeitet.

ACM benötigt eine zueinander passende Version von LaTeX-Kernel, latex-lab, PDF-Management und tagpdf. Der Versuch mit einzeln ergänzten aktuellen Laufzeitdateien scheiterte am älteren lokalen Kernel. Die Testdateien sind daher nicht im Upload-Ordner enthalten. Wiley verlangt einen kompatiblen XeLaTeX-Stand. Das getestete Tectonic-PDF mit Zeichenwarnungen gilt nicht als Freigabe.

## Einreichung nach Ziel und Phase

- **Medical Physics.** Das Journal verlinkt sein eigenes Paket mit der Klasse article, lineno und medphy.bst. Für den Erstupload sind zwei getrennte Dokumente vorgesehen. Das Manuskript benötigt Seitenzahlen und durchgehende Zeilennummern. Titelseite, Anonymisierung und Metadaten nach der Journal-Checkliste prüfen. [Offizielle Vorlage](https://medphys.msubmit.net/cgi-bin/main.plex?file_nm=medphys_latex_template.html&form_type=do_cat) · [Autorenrichtlinien](https://aapm.onlinelibrary.wiley.com/hub/journal/24734209/about/author-guidelines)
- **ACM.** Die Konferenz und Phase bestimmen die Optionen. ACM Hypertext 2026 verlangt für das Review manuscript,review,anonymous und für angenommene Beiträge sigconf. Andere Tracks können andere Optionen verlangen. [ACM Hypertext 2026](https://ht.acm.org/ht2026/open-calls/submission-instructions/) · [ACM UIST 2026](https://uist.acm.org/2026/cfp/)
- **Journal of Rheology.** AIP nennt das Journal im offiziellen AIP-Autorentemplate. Das lokale generische AIP-REVTeX-4.2-Beispiel erzeugt ein PDF. Ob es die konkrete Journal-Einreichung abdeckt, bleibt offen. Der alte SOR-Einstieg bleibt wegen des fehlenden Bibliografiestils ungeprüft. [Offizielles AIP-Autorentemplate](https://www.overleaf.com/latex/templates/template-for-submission-to-aip-publishing-journals/xhsskcchtbxf) · [AIP-Autorenrichtlinien](https://pubs.aip.org/pages/author-instructions/)
- **ACS und OUP.** Die Verlagstemplates decken mehrere Journals ab. Welches Format verlangt wird und ob eine andere Vorlage Vorrang hat, entscheidet das Zieljournal. [ACS Fast Format](https://pubs.acs.org/page/publish/fast_format) · [Oxford Academic](https://academic.oup.com/journals/pages/authors/preparing_your_manuscript/)
- **ACL Rolling Review.** Die Autorenrichtlinien verlangen das offizielle Template und nennen zusätzliche Format- und Anonymisierungspunkte. Den PDFLaTeX-Einstieg verwenden, wenn das gewählte Template keinen anderen Compiler verlangt. [Offizielle ARR-Checkliste](https://aclrollingreview.org/authorchecklist)
- **Nature Portfolio.** Die Option sn-nature kann den Manuskriptsatz erzeugen. Das Uploadformat ergibt sich aus dem Zieljournal und der Phase. Nature verlangt bei der Ersteinreichung aus LaTeX ein PDF. [Nature Ersteinreichung](https://www.nature.com/nature/for-authors/initial-submission) · [Nature finale Einreichung](https://www.nature.com/nature/for-authors/final-submission)

## Lokaler Prüfstand

30 von 38 Beispielen haben im lokalen MiKTeX-Test eine PDF erzeugt. Getestet wurden die Beispielmanuskripte, kein vollständiger Upload oder finaler Satz für ein Zieljournal. Fehlende Pakete und abgebrochene Läufe sind unten gekennzeichnet. Die automatische Installation von TeX-Paketen und die Shell-Ausführung im Dokument waren deaktiviert.

| Einstieg | Compiler | Status | Befund |
|---|---|---|---|
| `Elsevier-CAS/cas-sc-template.tex` | pdflatex | PDF erzeugt |  |
| `Elsevier-CAS/cas-dc-template.tex` | pdflatex | PDF erzeugt |  |
| `Elsevier-elsarticle/elsarticle-template-num.tex` | pdflatex | PDF erzeugt |  |
| `Elsevier-elsarticle/elsarticle-template-num-names.tex` | pdflatex | PDF erzeugt |  |
| `Elsevier-elsarticle/elsarticle-template-harv.tex` | pdflatex | PDF erzeugt |  |
| `IEEE/bare_jrnl.tex` | pdflatex | PDF erzeugt |  |
| `IEEE/bare_conf.tex` | pdflatex | PDF erzeugt |  |
| `IEEE/bare_jrnl_compsoc.tex` | pdflatex | PDF erzeugt |  |
| `IEEE/bare_conf_compsoc.tex` | pdflatex | PDF erzeugt |  |
| `IEEE/bare_jrnl_comsoc.tex` | pdflatex | PDF erzeugt |  |
| `IEEE/bare_jrnl_transmag.tex` | pdflatex | PDF erzeugt |  |
| `ACM/samples/sigconf.tex` | pdflatex | Compilerfehler | latex-lab-testphase-block.sty:169: Undefined control sequence. |
| `ACM/samples/acmmanuscript.tex` | pdflatex | Compilerfehler | latex-lab-testphase-block.sty:169: Undefined control sequence. |
| `ACM/samples/acmsmall.tex` | pdflatex | Compilerfehler | latex-lab-testphase-block.sty:169: Undefined control sequence. |
| `ACM/samples/acmsmall-submission.tex` | pdflatex | Compilerfehler | latex-lab-testphase-block.sty:169: Undefined control sequence. |
| `REVTeX/sample/aps/apstemplate.tex` | pdflatex | PDF erzeugt |  |
| `REVTeX/sample/aip/aiptemplate.tex` | pdflatex | PDF erzeugt |  |
| `REVTeX/sample/aapm/aapmtemplate.tex` | pdflatex | Compilerfehler | aapmtemplate.tex:58: You can't use `\unskip' in vertical mode. |
| `REVTeX/sample/sor/sortemplate.tex` | pdflatex | Compilerfehler | I couldn't open style file sornum4-2.bst |
| `ACS/achemso-demo.tex` | pdflatex | PDF erzeugt |  |
| `AAS-7.0.1/aastex701-sample.tex` | pdflatex | PDF erzeugt | Warnungen im letzten Lauf, siehe Compilerprotokoll |
| `AAS-7.0.2/sample702.tex` | pdflatex | PDF erzeugt | Warnungen im letzten Lauf, siehe Compilerprotokoll |
| `OUP/oup-authoring-template.tex` | pdflatex | PDF erzeugt | Warnungen im letzten Lauf, siehe Compilerprotokoll |
| `PLOS-ONE/plos_latex_template.tex` | pdflatex | PDF erzeugt |  |
| `ACL/acl_latex.tex` | pdflatex | PDF erzeugt |  |
| `ACL/acl_lualatex.tex` | lualatex | Compilerlauf nicht abgeschlossen | Zeitlimit im Compilerlauf |
| `ICML-2026/example_paper.tex` | pdflatex | PDF erzeugt |  |
| `UAI-2026/uai2026-template.tex` | pdflatex | PDF erzeugt |  |
| `COLT-2026/colt2026-sample.tex` | pdflatex | PDF erzeugt |  |
| `RSS-2026/paper_template.tex` | pdflatex | PDF erzeugt |  |
| `PVLDB/main.tex` | pdflatex | PDF erzeugt |  |
| `USENIX/USENIX-2019-v3.2.tex` | pdflatex | PDF erzeugt |  |
| `MDPI/template.tex` | pdflatex | PDF erzeugt |  |
| `Springer-Nature/sn-article.tex` | pdflatex | PDF erzeugt | Warnungen im letzten Lauf, siehe Compilerprotokoll |
| `Springer-Nature/sn-article-nature-portfolio.tex` | pdflatex | PDF erzeugt | Warnungen im letzten Lauf, siehe Compilerprotokoll |
| `Springer-LNCS/samplepaper.tex` | pdflatex | PDF erzeugt |  |
| `Wiley-NJD-v5/wileyNJDv5_AMA.tex` | xelatex | Compilerfehler | WileyNJDv5.cls:356: Undefined control sequence. Tectonic mit LaTeX 2021 erzeugt ein PDF, meldet aber fehlende Schriftzeichen. Kein bestandener Test. |
| `Medical-Physics-offiziell/latex_template_MedPhys_2021.tex` | pdflatex | PDF erzeugt | Warnungen im letzten Lauf, siehe Compilerprotokoll |
