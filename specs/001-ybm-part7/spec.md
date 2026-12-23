# Feature Specification: YBM 2026 TOEIC Reading Part 7 (Test 1 – Test 10)

## Overview
Build and deploy a unified GitHub Pages TOEIC Reading Part 7 web app covering 10 tests (`RC-TEST 1.pdf` .. `RC-TEST 10.pdf`, Questions 147–200, 54 questions/test = 540 questions total), syncing scores to tab `YBM2026_Part 7_Tests 1-10_54Qs` on the shared Google Sheet.

## Functional Requirements
- **Section Separation & Submission**: Filter and submit independently by `Đoạn Đơn` (147–175, 29 Qs), `Đoạn Đôi` (176–185, 10 Qs), `Đoạn Ba` (186–200, 15 Qs), or `Cả Test` (54 Qs).
- **Hybrid Document Rendering**: Clean prose as selectable HTML text; tables/forms/chats/ads/web pages/2-col layouts as crisp zoomable PDF image crops.
- **Admin Suite**: Server-side passcode auth, sequential unlock (`Test 1` open by default), per-test & bulk grading mode selector, Email toggle, Scoreboard with scope filter & `Thời lượng`, and Teacher Review with 5-color text + SVG image highlighter.
