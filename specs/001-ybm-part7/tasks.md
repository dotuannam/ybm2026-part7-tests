# Implementation Tasks: YBM 2026 TOEIC Reading Part 7 (Test 1 – Test 10)

- [x] T001 Initialize Spec Kit project `ybm2026-part7-tests`, SDD docs, `config.js`, and shared modules.
- [x] T002 Render, deskew, and data-driven segment all 210 Part 7 pages (Q147–200) and run single-column question OCR.
- [x] T003 Classify docs (`text` vs `image`), run prose OCR + 540-question content-integrity audit + visual QA contact sheets, and generate `data.js` + `images/*.jpg`.
- [x] T004 Upgrade `review-mode.{js,css}` & `verify-toeic-app.js` and build `index.html`, `styles.css`, and `app.js` with 3-section filters, partial/full submission, and per-test Admin grading modes.
- [x] T005 Run `verify-toeic-app.js` automated quality gate and confirm exit code `0`.
- [x] T006 Provision Google Sheet tab `YBM2026_Part 7_Tests 1-10_54Qs`, deploy to GitHub Pages, and register in `TOEIC PRACTICE HUB`.
