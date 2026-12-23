# v1.9.1 fix round 3, group P (fix/v191-r3p, from ec9759e)

Goal: P1 (protection-writer.n5) and P2 (protection-writer.n6) from helpers/rv191_fixes_r3.md, section Group P.

- [x] P1 Document info's signature row after Download ran the check (view2.js DocPanel.update)
- [x] P2 a duplicate of the base's page keeps its position label (save.js pageLabels)
- [x] rows seen failing without the fix
- [x] unit, server, FOLIO_PART=3, 2, 1

Done: both confirmed as defects and fixed as the Decisions say (commit 4367197). Rows in the smoke.js section
"v1.9.1 fix round 3, group P" (before the "After stage 7 part 6b" anchor); both failed with view2.js and save.js
from ec9759e (P1: row 0 after Download's check; P2: labels ... iv, v, 7 ...) and pass with the fix.
Runs: unit 1257/0, server 64/0, browser mode 3: part 1 640/0, part 2 936/0, part 3 705/1 (the known round 2 T4 flake,
`[false,{"whole":false}]`, group T fixes it). No UI text changed, so no screenshots.

Next: nothing left for this group.

## Doc lines for the docs group
- docs/files.md, view2.js row: replace "a check that failed runs again at the next `update`" with "a signed file still without the row is asked again at the next `update`: after a check that failed, one that Download ran, or one that ended while the panel was out of the page".
- docs/notes/pdf-output.md, `pageLabels`: the base file's own pages keep their position numbers, duplicates of them included (kind 'repeat' of the base source); blank pages and other files' unlabelled pages still carry the run on.
- docs/testing.md, fix round 3: group P, rows "P1" (a signed file whose check failed at open and ran for Download shows the Digital signature row once) and "P2" (a duplicate of the document's own page after an inserted "iv" page is labelled 6); fixtures from mk_r2p.py.
- status.md, decisions.md, model.md: nothing.
