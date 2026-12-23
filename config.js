// Configuration for YBM 2026 TOEIC Reading Part 7 (Test 1 – Test 10)
// Security note: Admin passcode is NEVER stored in frontend code; authentication is verified server-side via Google Apps Script.
window.APP_CONFIG = {
  APP_TITLE: "YBM 2026 TOEIC Reading Part 7 (Test 1 – Test 10)",
  APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycbzTyp0NFa1SbLwz_fSdT4-XnjBzO9A5npU2dApcTuYHIIpxskJ97TYLcTgFTyr2-yiC/exec",
  SHEET_NAME: "YBM2026_Part 7_Tests 1-10_54Qs",
  CONFIG_KEY: "ybm2026_part7_unlocked_tests",
  GRADING_CONFIG_KEY: "ybm2026_part7_grading_modes",
  DEFAULT_GRADING_MODE: "right_wrong_only",
  SYNC_URL_STORAGE_KEY: "ybm2026_part7_apps_script_url",
  TOTAL_QUESTIONS: 54,
  TOTAL_QUESTIONS_PER_TEST: 54,
  QUESTION_START: 147,
  QUESTION_END: 200,
  SECTIONS: {
    single: { id: "single", label: "Đoạn Đơn", start: 147, end: 175, total: 29 },
    double: { id: "double", label: "Đoạn Đôi", start: 176, end: 185, total: 10 },
    triple: { id: "triple", label: "Đoạn Ba", start: 186, end: 200, total: 15 }
  }
};
