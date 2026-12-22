# fix/v191-w2c: the catalog on save (wave 2, group C)

Goal: C1 (PDF/A claim and stale XMP), C2 (signed files, usage rights), C3 (structure keys and page labels) per the wave 2 Decisions.

## Checklist
- [x] C1 fixXmp in save.js (writeInfo): pdfaid out, Producer/ModifyDate/MetadataDate match Info, broken XMP deleted, OutputIntents kept
- [x] C2 signedFirst dialog (Out.save, Out.extract, Out.split), sigSigned (cached on the source), dropUsageRights, Document info row
- [x] C3 PdfWriter.noStruct (StructParent/StructParents/MarkInfo when no tree), PdfWriter.pageLabels + pageLabelRuns (pure, unit-tested)
- [x] Rows: unit 'page labels: ...'; smoke.js section "v1.9.1 wave 2, group C" (fixtures: tests/browser/mkv92c.py)
- [x] Full runs: part 1 640, part 2 935, part 3 532 (mode 3), whole suite mode 5 2102, all 0 failed; C1 rows fail at bc89fa4 (checked: C1 rows fail, signed dialog row crashes without the fix)

## Gotchas
- The Document info row is added when sigSigned resolves (pdf-lib reads the file once per source; cached as src.signed).
- Cancel at the signed dialog is not remembered; Download is (src.sigOk).
- Page labels: a page without a source label gets its output number; only rewritten when order or count changed (unchanged order keeps the original /PageLabels).
- Python on Windows rewrites LF as CRLF: write sources with newline=''.
- Scratch smoke tests/browser/_v191-w2c.js is never committed.

## Doc lines for the docs group
- pdf-output.md: a download drops the PDF/A claim (pdfaid part, conformance, amd, rev and their xmlns) from a kept XMP and sets pdf:Producer, xmp:ModifyDate and xmp:MetadataDate to match Info; an XMP that doesn't parse is left out; OutputIntents stay. /Perms /UR3 and /UR are always removed (Perms goes when empty); /Perms /DocMDP and signature fields stay.
- pdf-output.md: when the structure tree goes (a base page was deleted) /MarkInfo, the pages' /StructParents and the annotations' /StructParent go too. When the page order or count changes, /PageLabels are written for the saved order from each page's own source labels (PDF.js getPageLabels; a page with none gets its number), as runs of a numbering style and prefix; none when every label is its number.
- status.md / decisions.md: signed files: the first download of a signed document (signature field with a value, or /Perms /DocMDP) asks "This PDF is digitally signed" (Cancel, Download) once per document; Document info shows "Digital signature: Yes (not valid in changed copies)". Claude's choice, the user can change it at the checkpoint.
- files.md: tests/browser/mkv92c.py (fixtures and a reader for group C's rows).
