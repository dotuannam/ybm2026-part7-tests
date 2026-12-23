# Project Constitution: YBM 2026 TOEIC Reading Part 7 (Test 1 – Test 10)

## Core Principles
1. **Static GitHub Pages Architecture**: Pure HTML/CSS/JS frontend (`index.html`, `styles.css`, `config.js`, `data.js`, `exam-features.js`, `review-mode.js`, `app.js`) with `.nojekyll` and optimized `images/*.jpg` assets.
2. **Zero Frontend Passcode**: Admin passcode is never stored or hashed in frontend code; verification runs exclusively server-side against Google Apps Script (`Code.gs`).
3. **100% Content Integrity (Hybrid Passage Rendering)**:
   - Single-column clean prose passages are extracted via clean interior OCR and verified programmatically against `[1]–[4]` insertion markers and quoted vocabulary tokens.
   - Tables, invoices, receipts, forms, schedules, chats, web pages, ads, reviews, charts, and 2-column articles are preserved as crisp cropped original PDF images (`kind: "image"`).
4. **Separated Sections & Student/Teacher Controls**:
   - Unified app with 3 section filters & independent partial/full submission (`Đoạn Đơn 147–175`, `Đoạn Đôi 176–185`, `Đoạn Ba 186–200`, `Cả Test 147–200`).
   - Sequential test unlocking (`Test 1` open by default), per-test & bulk Admin grading mode control (`right_wrong_only`, `show_answers`, `score_only`), anti-reload draft auto-save, Start Gate + hidden timer, Email toggle, and Teacher Review with 5-color text & SVG image highlighting.
