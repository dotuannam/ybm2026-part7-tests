# Implementation Plan: YBM 2026 TOEIC Reading Part 7 (Test 1 – Test 10)

## Architecture
- **Extraction Pipeline**: Render pages 8–28 (210 pages) at 250 DPI grayscale, deskew, strip outer margin tabs and footers, run WinRT OCR (`ocr_pages.json`), perform data-driven segmentation (`segment_p7_pages.py`) into `q_crops/` and `doc_crops/`, run column-split question OCR (`ocr_questions.json`), classify docs (`text` vs `image`), run clean interior OCR (`ocr_prose.json`) on prose docs, audit 540 keys/questions/`[1]–[4]`/quoted words + visual QA contact sheets, and output `data.js` + `images/*.jpg`.
- **Shared Module Upgrades**: Upgrade `review-mode.{js,css}` (section filter for `part7_multi`, multi-document stack, SVG 5-color image highlighter) and `verify-toeic-app.js` (check `g.documents` images).
- **Frontend & Deployment**: Build `index.html`, `styles.css`, `app.js`; verify with `verify-toeic-app.js`; provision `YBM2026_Part 7_Tests 1-10_54Qs`; deploy to `dotuannam/ybm2026-part7-tests` and sync `dotuannam/toeic-practice-hub`.
