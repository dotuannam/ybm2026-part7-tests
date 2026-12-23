(() => {
  const STORAGE_KEY_RESULTS = "ybm2026_part7_results_v1";
  const STORAGE_KEY_SYNC_URL = window.APP_CONFIG.SYNC_URL_STORAGE_KEY || "ybm2026_part7_apps_script_url";
  const STORAGE_KEY_UNLOCKED = "ybm2026_part7_unlocked_cache_v1";
  const STORAGE_KEY_GRADING = "ybm2026_part7_grading_cache_v1";
  const STORAGE_KEY_STUDENT_SESSION = "ybm2026_part7_student_session_v1";

  const CFG = window.APP_CONFIG;
  const APP_TITLE = CFG.APP_TITLE || "YBM 2026 TOEIC Reading Part 7 (Test 1 – Test 10)";
  const TOTAL = CFG.TOTAL_QUESTIONS_PER_TEST || 54;
  const Q_START = CFG.QUESTION_START || 147;
  const Q_END = CFG.QUESTION_END || 200;
  const SHEET_NAME = CFG.SHEET_NAME || "YBM2026_Part 7_Tests 1-10_54Qs";
  const CONFIG_KEY = CFG.CONFIG_KEY || "ybm2026_part7_unlocked_tests";
  const GRADING_CONFIG_KEY = CFG.GRADING_CONFIG_KEY || "ybm2026_part7_grading_modes";
  const DEFAULT_GRADING_MODE = CFG.DEFAULT_GRADING_MODE || "right_wrong_only";
  const VALID_GRADING_MODES = new Set(["show_answers", "right_wrong_only", "score_only"]);
  const EF = window.ToeicExamFeatures;

  const SECTIONS = CFG.SECTIONS || {
    single: { id: "single", label: "Đoạn Đơn", start: 147, end: 175, total: 29 },
    double: { id: "double", label: "Đoạn Đôi", start: 176, end: 185, total: 10 },
    triple: { id: "triple", label: "Đoạn Ba", start: 186, end: 200, total: 15 }
  };
  const SECTION_IDS = ["single", "double", "triple"];

  function getSectionForQuestion(qNum) {
    if (qNum <= SECTIONS.single.end) return "single";
    if (qNum <= SECTIONS.double.end) return "double";
    return "triple";
  }

  const testsList = window.ALL_TESTS || [];
  const testsById = {};
  const adminTitleByAnyLabel = {};
  testsList.forEach((t) => {
    testsById[t.id] = t;
    const adm = t.adminTitle || t.title;
    adminTitleByAnyLabel[t.id.toLowerCase()] = adm;
    adminTitleByAnyLabel[t.title.toLowerCase()] = adm;
    adminTitleByAnyLabel[adm.toLowerCase()] = adm;
    if (t.sourceExam) adminTitleByAnyLabel[t.sourceExam.toLowerCase()] = adm;
  });

  function getAdminBaseLabel(testObj) {
    if (!testObj) return "Test 1 (YBM 2026 - Test 1)";
    return testObj.adminTitle || testObj.title || "Test 1";
  }

  function normalizeAdminTestLabel(rawLabel, fallbackId) {
    if (fallbackId && testsById[fallbackId]) {
      const base = getAdminBaseLabel(testsById[fallbackId]);
      const raw = String(rawLabel || "");
      const bullet = raw.includes("•") ? " • " + raw.split("•").slice(1).join("•").trim() : "";
      return base + bullet;
    }
    const raw = String(rawLabel || "").trim();
    const parts = raw.split("•");
    const key = parts[0].trim().toLowerCase();
    if (key && adminTitleByAnyLabel[key]) {
      const suffix = parts.length > 1 ? " • " + parts.slice(1).join("•").trim() : "";
      return adminTitleByAnyLabel[key] + suffix;
    }
    return raw || "Test 1 (YBM 2026 - Test 1)";
  }

  function getFlatQuestions(testObj, secFilter) {
    if (!testObj || !Array.isArray(testObj.passages)) return [];
    const list = [];
    testObj.passages.forEach((g) => {
      if (secFilter && secFilter !== "all" && g.section !== secFilter) return;
      (g.questions || []).forEach((q) => list.push(q));
    });
    return list;
  }

  let studentName = "";
  let currentTestId = "test1";
  let currentSectionFilter = "all"; // "all" | "single" | "double" | "triple"
  let unlockedTestIds = new Set(["test1"]);
  let gradingModesByTest = {};
  const answersByTest = {};
  const submissionsByTest = {};
  testsList.forEach((t) => {
    answersByTest[t.id] = {};
    submissionsByTest[t.id] = { single: null, double: null, triple: null };
    gradingModesByTest[t.id] = DEFAULT_GRADING_MODE;
  });

  let adminUnlocked = false;
  let adminSessionPasscode = "";
  let cachedResults = [];
  let cloudConfigSupported = true;

  const $ = (id) => document.getElementById(id);
  const nameModal = $("nameModal");
  const studentNameInput = $("studentNameInput");
  const testSelectorBar = $("testSelectorBar");
  const lockedToast = $("lockedToast");

  $("targetSheetLabel").textContent = SHEET_NAME;
  $("syncSheetCode").textContent = SHEET_NAME;

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function sanitizeCsvCell(val) {
    let s = String(val ?? "").replace(/"/g, '""');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s}"`;
  }

  function getGradingModeForTest(testId) {
    const m = gradingModesByTest[testId];
    return VALID_GRADING_MODES.has(m) ? m : DEFAULT_GRADING_MODE;
  }

  function getAppsScriptUrl() {
    return localStorage.getItem(STORAGE_KEY_SYNC_URL) || CFG.APPS_SCRIPT_URL || "";
  }

  function buildSheetSyncUrl(baseUrl) {
    if (!baseUrl) return "";
    const sep = baseUrl.includes("?") ? "&" : "?";
    return `${baseUrl}${sep}sheet=${encodeURIComponent(SHEET_NAME)}`;
  }

  function buildGetConfigUrl(baseUrl, keyName) {
    if (!baseUrl) return "";
    const sep = baseUrl.includes("?") ? "&" : "?";
    return `${baseUrl}${sep}action=getConfig&key=${encodeURIComponent(keyName)}&_t=${Date.now()}`;
  }

  function isSectionSubmitted(testId, secId) {
    const st = submissionsByTest[testId];
    return Boolean(st && st[secId]);
  }

  function isAllSubmitted(testId) {
    return SECTION_IDS.every((s) => isSectionSubmitted(testId, s));
  }

  function isQuestionSubmitted(testId, qNum) {
    return isSectionSubmitted(testId, getSectionForQuestion(qNum));
  }

  // ---------- Anti-Reload Protection & Real-Time Draft Persistence ----------
  function hasUnsubmittedWorkInProgress() {
    if (!studentName) return false;
    return testsList.some((t) => {
      if (isAllSubmitted(t.id)) return false;
      const ans = answersByTest[t.id] || {};
      const hasDraft = Object.keys(ans).some((qStr) => !isQuestionSubmitted(t.id, Number(qStr)));
      const hasTimer = Boolean(EF && EF.isStarted(`${t.id}::all`));
      return hasDraft || hasTimer;
    });
  }

  window.addEventListener("beforeunload", (e) => {
    if (hasUnsubmittedWorkInProgress()) {
      saveStudentSession();
      e.preventDefault();
      e.returnValue = "";
    }
  });

  function saveStudentSession() {
    try {
      const submittedTests = {};
      const draftAnswersByTest = {};
      testsList.forEach((t) => {
        const st = submissionsByTest[t.id];
        if (st && (st.single || st.double || st.triple)) {
          submittedTests[t.id] = st;
        }
        const cur = answersByTest[t.id] || {};
        if (Object.keys(cur).length > 0) {
          draftAnswersByTest[t.id] = { ...cur };
        }
      });
      localStorage.setItem(
        STORAGE_KEY_STUDENT_SESSION,
        JSON.stringify({
          studentName,
          currentTestId,
          currentSectionFilter,
          draftAnswersByTest,
          submittedTests,
          updatedAt: new Date().toISOString()
        })
      );
    } catch {
      // Ignore quota errors
    }
  }

  function loadStudentSession() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY_STUDENT_SESSION) || "null");
      if (!raw || typeof raw !== "object") return;
      if (typeof raw.studentName === "string" && raw.studentName.trim().length >= 2) {
        studentName = raw.studentName.trim();
        if (EF) EF.ensureStudent(studentName);
        $("studentNameDisplay").textContent = studentName;
        $("studentBadge").classList.remove("hidden");
        nameModal.classList.add("hidden");
      }
      if (raw.draftAnswersByTest && typeof raw.draftAnswersByTest === "object") {
        testsList.forEach((t) => {
          const savedDraft = raw.draftAnswersByTest[t.id];
          if (savedDraft && typeof savedDraft === "object") {
            const clean = {};
            Object.keys(savedDraft).forEach((k) => {
              const v = String(savedDraft[k] || "");
              if (/^[ABCD]$/.test(v)) clean[k] = v;
            });
            answersByTest[t.id] = clean;
          }
        });
      }
      if (raw.submittedTests && typeof raw.submittedTests === "object") {
        testsList.forEach((t) => {
          const st = raw.submittedTests[t.id];
          if (st && typeof st === "object") {
            submissionsByTest[t.id] = {
              single: st.single || null,
              double: st.double || null,
              triple: st.triple || null
            };
            SECTION_IDS.forEach((secId) => {
              if (st[secId] && st[secId].selectedAnswers) {
                Object.assign(answersByTest[t.id], st[secId].selectedAnswers);
              }
            });
          }
        });
      }
      if (raw.currentTestId && testsById[raw.currentTestId] && unlockedTestIds.has(raw.currentTestId)) {
        currentTestId = raw.currentTestId;
      }
      if (["all", "single", "double", "triple"].includes(raw.currentSectionFilter)) {
        currentSectionFilter = raw.currentSectionFilter;
      }
    } catch {
      // Ignore malformed session
    }
  }

  // ---------- Cloud Configs (Unlock State + Per-Test Grading Modes) ----------
  function loadCachedConfigs() {
    try {
      const rawU = JSON.parse(localStorage.getItem(STORAGE_KEY_UNLOCKED) || "null");
      if (Array.isArray(rawU) && rawU.length > 0) {
        const valid = rawU.filter((id) => Boolean(testsById[id]));
        if (!valid.includes("test1")) valid.unshift("test1");
        unlockedTestIds = new Set(valid);
      }
    } catch {
      unlockedTestIds = new Set(["test1"]);
    }
    try {
      const rawG = JSON.parse(localStorage.getItem(STORAGE_KEY_GRADING) || "null");
      if (rawG && typeof rawG === "object") {
        testsList.forEach((t) => {
          if (VALID_GRADING_MODES.has(rawG[t.id])) {
            gradingModesByTest[t.id] = rawG[t.id];
          }
        });
      }
    } catch {
      // Keep defaults
    }
  }

  function persistCachedConfigs() {
    localStorage.setItem(STORAGE_KEY_UNLOCKED, JSON.stringify(Array.from(unlockedTestIds)));
    localStorage.setItem(STORAGE_KEY_GRADING, JSON.stringify(gradingModesByTest));
  }

  async function fetchCloudConfigs() {
    const baseUrl = getAppsScriptUrl();
    if (!baseUrl) return false;
    try {
      const [resU, resG] = await Promise.all([
        fetch(buildGetConfigUrl(baseUrl, CONFIG_KEY)),
        fetch(buildGetConfigUrl(baseUrl, GRADING_CONFIG_KEY))
      ]);
      const dataU = await resU.json().catch(() => null);
      const dataG = await resG.json().catch(() => null);

      if (dataU && dataU.configSupported) {
        cloudConfigSupported = true;
        if ($("configUpgradeNotice")) $("configUpgradeNotice").classList.add("hidden");
        if (Array.isArray(dataU.value) && dataU.value.length > 0) {
          const valid = dataU.value.filter((id) => Boolean(testsById[id]));
          if (!valid.includes("test1")) valid.unshift("test1");
          unlockedTestIds = new Set(valid);
        } else {
          unlockedTestIds = new Set(["test1"]);
        }

        if (dataG && dataG.value && typeof dataG.value === "object") {
          testsList.forEach((t) => {
            const m = dataG.value[t.id];
            gradingModesByTest[t.id] = VALID_GRADING_MODES.has(m) ? m : DEFAULT_GRADING_MODE;
          });
        }

        persistCachedConfigs();

        if (!unlockedTestIds.has(currentTestId)) {
          currentTestId = "test1";
          saveStudentSession();
        }
        renderTestSelector();
        renderCurrentTest();
        if (adminUnlocked) renderAdminUnlockManager();
        return true;
      } else {
        cloudConfigSupported = false;
        if ($("configUpgradeNotice") && adminUnlocked) $("configUpgradeNotice").classList.remove("hidden");
      }
    } catch {
      // Offline -> keep cached configs
    }
    return false;
  }

  async function saveUnlockedConfigToCloud(newUnlockedArray) {
    const valid = newUnlockedArray.filter((id) => Boolean(testsById[id]));
    if (!valid.includes("test1")) valid.unshift("test1");

    unlockedTestIds = new Set(valid);
    persistCachedConfigs();
    if (!unlockedTestIds.has(currentTestId)) {
      currentTestId = "test1";
      saveStudentSession();
      renderCurrentTest();
    }
    renderTestSelector();
    renderAdminUnlockManager();

    const baseUrl = getAppsScriptUrl();
    if (!baseUrl) {
      $("unlockSyncStatus").textContent = "Đã lưu trạng thái mở khóa trên trình duyệt này.";
      return;
    }

    $("unlockSyncStatus").textContent = "Đang đồng bộ trạng thái mở khóa lên Google Sheets...";
    try {
      const res = await fetch(baseUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "setConfig",
          passcode: adminSessionPasscode,
          key: CONFIG_KEY,
          value: Array.from(unlockedTestIds)
        })
      });
      const respData = await res.json().catch(() => null);
      if (respData && respData.status === "unauthorized") {
        $("lockAdminBtn").click();
        return;
      }
      const verified = await fetchCloudConfigs();
      if (verified && cloudConfigSupported) {
        $("unlockSyncStatus").textContent = `✓ Đã đồng bộ mở khóa (${unlockedTestIds.size}/${testsList.length} đề đang mở) lên Google Sheets!`;
      } else {
        $("unlockSyncStatus").textContent = "Đã lưu cục bộ. Vui lòng kiểm tra phiên bản Code.gs.";
      }
    } catch {
      $("unlockSyncStatus").textContent = "Đã lưu cục bộ (lỗi kết nối Google Sheets).";
    }
  }

  async function saveGradingModesToCloud(statusLabel) {
    persistCachedConfigs();
    renderAdminUnlockManager();
    const st = submissionsByTest[currentTestId];
    if (st && (st.single || st.double || st.triple)) {
      renderCurrentTest();
    }

    const baseUrl = getAppsScriptUrl();
    if (!baseUrl) {
      $("unlockSyncStatus").textContent = "Đã lưu chế độ hiển thị đáp án trên trình duyệt này.";
      return;
    }

    $("unlockSyncStatus").textContent = "Đang đồng bộ chế độ hiển thị đáp án lên Google Sheets...";
    try {
      const res = await fetch(baseUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "setConfig",
          passcode: adminSessionPasscode,
          key: GRADING_CONFIG_KEY,
          value: gradingModesByTest
        })
      });
      const respData = await res.json().catch(() => null);
      if (respData && respData.status === "unauthorized") {
        $("lockAdminBtn").click();
        return;
      }
      if (respData && respData.status === "ok") {
        $("unlockSyncStatus").textContent = `✓ Đã lưu & đồng bộ ${statusLabel || "chế độ hiển thị đáp án"} cho học viên!`;
      } else {
        $("unlockSyncStatus").textContent = "Đã lưu cục bộ (chưa đồng bộ được lên Cloud).";
      }
    } catch {
      $("unlockSyncStatus").textContent = "Đã lưu cục bộ (lỗi kết nối Google Sheets).";
    }
  }

  // ---------- Local Results Cache ----------
  function getLocalResults() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY_RESULTS) || "[]");
    } catch {
      return [];
    }
  }

  function saveLocalResult(entry) {
    const existing = getLocalResults();
    existing.unshift(entry);
    localStorage.setItem(STORAGE_KEY_RESULTS, JSON.stringify(existing));
  }

  function markLocalEntrySynced(id) {
    const list = getLocalResults();
    let changed = false;
    list.forEach((item) => {
      if (item.id === id) {
        item.source = "Cloud";
        changed = true;
      }
    });
    if (changed) localStorage.setItem(STORAGE_KEY_RESULTS, JSON.stringify(list));
  }

  // ---------- Lightbox ----------
  function openImgLightbox(src, alt) {
    $("imgLightboxImg").src = src;
    $("imgLightboxImg").alt = alt || "Tài liệu đọc";
    $("imgLightbox").classList.remove("hidden");
  }

  function closeImgLightbox() {
    $("imgLightbox").classList.add("hidden");
    $("imgLightboxImg").src = "";
  }

  $("imgLightboxClose").addEventListener("click", closeImgLightbox);
  $("imgLightbox").addEventListener("click", (e) => {
    if (e.target === $("imgLightbox")) closeImgLightbox();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("imgLightbox").classList.contains("hidden")) {
      closeImgLightbox();
    }
  });

  // ---------- Tabs & Name Modal ----------
  function switchTab(tab) {
    const isTest = tab === "test";
    $("tabTestBtn").classList.toggle("active", isTest);
    $("tabAdminBtn").classList.toggle("active", !isTest);
    $("testTab").classList.toggle("hidden", !isTest);
    $("adminTab").classList.toggle("hidden", isTest);

    if (!isTest) {
      nameModal.classList.add("hidden");
      if (adminUnlocked) {
        renderAdminUnlockManager();
        fetchCloudConfigs();
        loadAdminResults();
      }
    } else {
      fetchCloudConfigs();
      if (!studentName) nameModal.classList.remove("hidden");
    }
  }

  $("tabTestBtn").addEventListener("click", () => switchTab("test"));
  $("tabAdminBtn").addEventListener("click", () => switchTab("admin"));
  if ($("modalAdminBtn")) $("modalAdminBtn").addEventListener("click", () => switchTab("admin"));

  $("nameForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const val = studentNameInput.value.trim();
    if (val.length < 2) {
      $("nameError").classList.remove("hidden");
      return;
    }
    $("nameError").classList.add("hidden");
    const prevName = studentName;
    studentName = val;
    if (EF) EF.ensureStudent(val);
    if (prevName && prevName.toLowerCase() !== val.toLowerCase()) {
      testsList.forEach((t) => {
        answersByTest[t.id] = {};
        submissionsByTest[t.id] = { single: null, double: null, triple: null };
      });
      currentTestId = "test1";
    }
    $("studentNameDisplay").textContent = studentName;
    $("studentBadge").classList.remove("hidden");
    nameModal.classList.add("hidden");
    saveStudentSession();
    renderTestSelector();
    renderCurrentTest();
  });

  if ($("changeStudentBtn")) {
    $("changeStudentBtn").addEventListener("click", () => {
      studentNameInput.value = studentName;
      $("nameError").classList.add("hidden");
      nameModal.classList.remove("hidden");
      setTimeout(() => {
        studentNameInput.focus();
        studentNameInput.select();
      }, 30);
    });
  }

  let toastTimer = null;
  function showLockedMessage(msg) {
    lockedToast.textContent = msg;
    lockedToast.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => lockedToast.classList.add("hidden"), 4000);
  }

  // ---------- Render Test Selector (Test 1 -> Test 10) ----------
  function renderTestSelector() {
    testSelectorBar.innerHTML = "";
    testsList.forEach((t) => {
      const isUnlocked = unlockedTestIds.has(t.id);
      const isActive = t.id === currentTestId;
      const st = submissionsByTest[t.id] || {};
      const doneSecs = SECTION_IDS.filter((s) => Boolean(st[s]));
      const draftCount = Object.keys(answersByTest[t.id] || {}).length;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = `select-${t.id}`;
      btn.className = `test-chip${isActive ? " active" : ""}${!isUnlocked ? " locked" : ""}`;

      const icon = isUnlocked ? "" : "🔒 ";
      let html = `<span>${icon}${escapeHtml(t.title)}</span>`;
      if (doneSecs.length === 3) {
        const sumScore = SECTION_IDS.reduce((acc, s) => acc + Number(st[s].score || 0), 0);
        html += `<span class="test-chip-done">✓ ${sumScore}/${TOTAL}</span>`;
      } else if (doneSecs.length > 0) {
        html += `<span class="test-chip-done">✓ ${doneSecs.length}/3 phần</span>`;
      } else if (draftCount > 0) {
        html += `<span class="test-chip-draft">✎ ${draftCount}/${TOTAL}</span>`;
      }
      btn.innerHTML = html;

      btn.addEventListener("click", async () => {
        if (!unlockedTestIds.has(t.id)) {
          btn.disabled = true;
          await fetchCloudConfigs();
          btn.disabled = false;
          if (!unlockedTestIds.has(t.id)) {
            showLockedMessage(`🔒 ${t.title} hiện đang khóa. Vui lòng hoàn thành đề đang mở và đợi giảng viên mở khóa ${t.title}.`);
            return;
          }
        }
        lockedToast.classList.add("hidden");
        if (currentTestId !== t.id) {
          currentTestId = t.id;
          saveStudentSession();
          renderTestSelector();
          renderCurrentTest();
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      });

      testSelectorBar.appendChild(btn);
    });
  }

  $("refreshUnlockStudentBtn").addEventListener("click", async () => {
    $("refreshUnlockStudentBtn").textContent = "Đang kiểm tra...";
    await fetchCloudConfigs();
    $("refreshUnlockStudentBtn").textContent = "✓ Đã cập nhật";
    setTimeout(() => {
      $("refreshUnlockStudentBtn").textContent = "↻ Cập nhật trạng thái đề";
    }, 1800);
  });

  // ---------- Section Filter Controls ----------
  function setSectionFilter(secId) {
    currentSectionFilter = secId;
    saveStudentSession();
    applySectionFilterUI();
    updateProgressAndSubmitBar(false);
    refreshResultBannerForActiveScope();
  }

  ["All", "Single", "Double", "Triple"].forEach((name) => {
    const btn = $(`secFilter${name}`);
    if (btn) {
      btn.addEventListener("click", () => setSectionFilter(btn.dataset.sec));
    }
  });

  function applySectionFilterUI() {
    document.querySelectorAll(".sec-filter-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.sec === currentSectionFilter);
    });
    document.querySelectorAll("#passagesContainer .passage-card").forEach((card) => {
      const sec = card.dataset.section;
      card.classList.toggle("hidden", currentSectionFilter !== "all" && sec !== currentSectionFilter);
    });
    document.querySelectorAll("#questionNavPills .q-pill").forEach((pill) => {
      const sec = pill.dataset.section;
      pill.classList.toggle("hidden", currentSectionFilter !== "all" && sec !== currentSectionFilter);
    });
  }

  // ---------- Render Directions & Hybrid Passages ----------
  function renderDirections() {
    const meta = window.TEST_META;
    const directionsCard = $("directionsCard");
    if (!meta || !directionsCard) return;
    const introHtml = (meta.readingIntro || [])
      .map((p) => `<p class="directions-intro">${escapeHtml(p)}</p>`)
      .join("");
    directionsCard.innerHTML = `
      <h2 class="directions-section-title">${escapeHtml(meta.sectionTitle || "READING TEST")}</h2>
      ${introHtml}
      <hr class="directions-divider" />
      <h3 class="directions-part-title">${escapeHtml(meta.partTitle || "PART 7")} (Questions ${Q_START}–${Q_END})</h3>
      <p class="directions-text">${escapeHtml(meta.directions || "")}</p>
    `;
  }

  function focusQuestionCard(qNum) {
    const card = $(`question-${qNum}`);
    if (!card) return;
    const parentPassage = card.closest(".passage-card");
    if (parentPassage && parentPassage.classList.contains("hidden")) {
      setSectionFilter("all");
    }
    card.scrollIntoView({ behavior: "smooth", block: "center" });
    card.classList.remove("flash-focus");
    void card.offsetWidth;
    card.classList.add("flash-focus");
    setTimeout(() => card.classList.remove("flash-focus"), 1200);
  }

  function buildDocumentsStackEl(group) {
    const stack = document.createElement("div");
    stack.className = "doc-stack";
    const docs = Array.isArray(group.documents) && group.documents.length
      ? group.documents
      : [{ kind: "text", docType: group.type || "Passage", headers: [], body: group.passage || "" }];

    docs.forEach((doc, idx) => {
      const card = document.createElement("div");
      card.className = "doc-card";

      const top = document.createElement("div");
      top.className = "doc-top";
      const badge = document.createElement("span");
      badge.className = "doc-badge";
      badge.textContent =
        docs.length > 1
          ? `Tài liệu ${idx + 1}/${docs.length}${doc.docType ? " • " + doc.docType : ""}`
          : doc.docType || "Tài liệu đọc";
      top.appendChild(badge);

      if (doc.kind === "image") {
        const zBtn = document.createElement("button");
        zBtn.type = "button";
        zBtn.className = "doc-zoom-btn";
        zBtn.textContent = "🔍 Phóng to";
        zBtn.addEventListener("click", () => openImgLightbox(doc.image, doc.alt || doc.docType));
        top.appendChild(zBtn);
      }
      card.appendChild(top);

      if (doc.kind === "image") {
        const wrap = document.createElement("div");
        wrap.className = "doc-img-wrap";
        const img = document.createElement("img");
        img.className = "doc-img";
        img.src = doc.image;
        img.alt = doc.alt || doc.docType || "Reading document";
        img.loading = "lazy";
        if (doc.width && doc.height) {
          img.width = doc.width;
          img.height = doc.height;
        }
        wrap.appendChild(img);
        wrap.addEventListener("click", () => openImgLightbox(doc.image, doc.alt || doc.docType));
        card.appendChild(wrap);
      } else {
        if (Array.isArray(doc.headers) && doc.headers.length > 0) {
          const hdrBox = document.createElement("div");
          hdrBox.className = "doc-headers";
          doc.headers.forEach((h) => {
            const row = document.createElement("div");
            row.className = "doc-hdr-row";
            row.innerHTML = `<span class="doc-hdr-label">${escapeHtml(h.label)}:</span><span>${escapeHtml(h.value)}</span>`;
            hdrBox.appendChild(row);
          });
          card.appendChild(hdrBox);
        }
        const bodyEl = document.createElement("div");
        bodyEl.className = "doc-text";
        bodyEl.textContent = doc.body || "";
        card.appendChild(bodyEl);
      }

      stack.appendChild(card);
    });

    return stack;
  }

  function renderCurrentTest() {
    const test = testsById[currentTestId];
    if (!test) return;

    const currentAnswers = answersByTest[currentTestId] || {};
    $("activeTestBadge").textContent = test.title;
    $("submitTestLabel").textContent = test.title;

    renderDirections();
    const passagesContainer = $("passagesContainer");
    const questionNavPills = $("questionNavPills");
    passagesContainer.innerHTML = "";
    questionNavPills.innerHTML = "";

    (test.passages || []).forEach((group) => {
      const secId = group.section || getSectionForQuestion((group.questions[0] || {}).number || 147);
      const secLabel = SECTIONS[secId] ? SECTIONS[secId].label : "Part 7";

      const pCard = document.createElement("section");
      pCard.className = "passage-card";
      pCard.id = `passage-${group.id}`;
      pCard.dataset.section = secId;

      const pHeader = document.createElement("div");
      pHeader.className = "passage-header";
      pHeader.innerHTML = `
        <span class="passage-title">${escapeHtml(group.title || `Questions ${group.range}`)}</span>
        <span class="passage-type">${escapeHtml(secLabel)} • ${escapeHtml(group.type || "Part 7")}</span>
      `;
      pCard.appendChild(pHeader);

      const pGrid = document.createElement("div");
      pGrid.className = "passage-grid";
      pGrid.appendChild(buildDocumentsStackEl(group));

      const qList = document.createElement("div");
      qList.className = "questions-list";

      (group.questions || []).forEach((q) => {
        const qNum = q.number;
        const qSec = getSectionForQuestion(qNum);
        const qLocked = isSectionSubmitted(currentTestId, qSec);

        const pill = document.createElement("button");
        pill.type = "button";
        pill.className = "q-pill";
        pill.id = `pill-${qNum}`;
        pill.dataset.section = qSec;
        pill.textContent = String(qNum);
        pill.addEventListener("click", () => focusQuestionCard(qNum));
        questionNavPills.appendChild(pill);

        const qItem = document.createElement("article");
        qItem.className = "question-item";
        qItem.id = `question-${qNum}`;

        const promptEl = document.createElement("div");
        promptEl.className = "question-prompt";
        promptEl.innerHTML = `<span class="question-num">${qNum}.</span> ${escapeHtml(q.prompt || "")}`;
        qItem.appendChild(promptEl);

        const optionsList = document.createElement("div");
        optionsList.className = "options-list";

        ["A", "B", "C", "D"].forEach((letter) => {
          const optText = (q.options && q.options[letter]) || "";
          const optLabel = document.createElement("label");
          optLabel.className = `option-label${qLocked ? " locked" : ""}`;
          optLabel.id = `opt-${qNum}-${letter}`;

          const radio = document.createElement("input");
          radio.type = "radio";
          radio.name = `q_${currentTestId}_${qNum}`;
          radio.value = letter;
          radio.checked = (currentAnswers[qNum] || currentAnswers[String(qNum)]) === letter;
          radio.disabled = qLocked;
          radio.addEventListener("change", () => {
            if (isQuestionSubmitted(currentTestId, qNum)) return;
            answersByTest[currentTestId][qNum] = letter;
            saveStudentSession();
            renderTestSelector();
            updateProgressAndSubmitBar(true);
          });

          const textSpan = document.createElement("span");
          textSpan.textContent = `(${letter}) ${optText}`;

          optLabel.appendChild(radio);
          optLabel.appendChild(textSpan);
          optionsList.appendChild(optLabel);
        });

        const feedbackEl = document.createElement("div");
        feedbackEl.className = "question-feedback hidden";
        feedbackEl.id = `feedback-${qNum}`;

        qItem.appendChild(optionsList);
        qItem.appendChild(feedbackEl);
        qList.appendChild(qItem);
      });

      pGrid.appendChild(qList);
      pCard.appendChild(pGrid);
      passagesContainer.appendChild(pCard);
    });

    SECTION_IDS.forEach((secId) => {
      if (isSectionSubmitted(currentTestId, secId)) {
        applyPostSubmitGradingUIForSection(test, secId, currentAnswers);
      }
    });

    applySectionFilterUI();
    updateProgressAndSubmitBar(false);
    refreshResultBannerForActiveScope();
    refreshStartGate();
  }

  function refreshStartGate() {
    if (!EF) return;
    const test = testsById[currentTestId];
    const st = submissionsByTest[currentTestId] || {};
    const hasAnySub = Boolean(st.single || st.double || st.triple);
    const draftCount = Object.keys(answersByTest[currentTestId] || {}).length;
    const label = test ? test.title : currentTestId;
    const timerKey = `${currentTestId}::all`;

    if (!hasAnySub && draftCount > 0 && !EF.isStarted(timerKey)) {
      EF.startTimer(timerKey);
      SECTION_IDS.forEach((s) => EF.startTimer(`${currentTestId}::${s}`));
    }
    EF.syncStartGate({
      isActiveOrDone: hasAnySub || EF.isStarted(timerKey),
      badge: `YBM 2026 PART 7 • ${label.toUpperCase()}`,
      title: `Sẵn sàng làm ${label}`,
      subtitle: `${label} gồm 54 câu (Câu 147–200) chia thành Đoạn Đơn (29), Đoạn Đôi (10) và Đoạn Ba (15). Nhấn Bắt đầu để mở đề; bạn có thể lọc & nộp riêng từng phần hoặc nộp cả Test.`,
      chips: [`Học viên: ${studentName || "Chưa nhập"}`, label, "54 câu (Đơn • Đôi • Ba)"],
      buttonText: `▶ Bắt đầu làm bài (${label})`,
      onStart: () => {
        EF.startTimer(timerKey);
        SECTION_IDS.forEach((s) => EF.startTimer(`${currentTestId}::${s}`));
        saveStudentSession();
        refreshStartGate();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
  }

  function updateProgressAndSubmitBar(showDraftToast) {
    const test = testsById[currentTestId];
    if (!test) return;
    const ans = answersByTest[currentTestId] || {};
    const st = submissionsByTest[currentTestId] || {};

    const totalAnswered = Object.keys(ans).length;
    $("answeredCountBottom").textContent = totalAnswered;

    const secCounts = {};
    SECTION_IDS.forEach((secId) => {
      const qs = getFlatQuestions(test, secId);
      const cnt = qs.filter((q) => Boolean(ans[q.number] || ans[String(q.number)])).length;
      secCounts[secId] = cnt;
      const badgeEl = $(`secBadge${secId[0].toUpperCase() + secId.slice(1)}`);
      const filterBtn = $(`secFilter${secId[0].toUpperCase() + secId.slice(1)}`);
      if (st[secId]) {
        if (badgeEl) badgeEl.textContent = `✓ ${st[secId].score}/${SECTIONS[secId].total}`;
        if (filterBtn) filterBtn.classList.add("is-done");
      } else {
        if (badgeEl) badgeEl.textContent = `${cnt}/${SECTIONS[secId].total}`;
        if (filterBtn) filterBtn.classList.remove("is-done");
      }
    });

    const allDone = isAllSubmitted(currentTestId);
    if (allDone) {
      const sumScore = SECTION_IDS.reduce((acc, s) => acc + Number(st[s].score || 0), 0);
      $("secBadgeAll").textContent = `✓ ${sumScore}/${TOTAL}`;
      $("secFilterAll").classList.add("is-done");
    } else {
      $("secBadgeAll").textContent = `${totalAnswered}/${TOTAL}`;
      $("secFilterAll").classList.remove("is-done");
    }

    const activeTotal = currentSectionFilter === "all" ? TOTAL : SECTIONS[currentSectionFilter].total;
    const activeCnt = currentSectionFilter === "all" ? totalAnswered : secCounts[currentSectionFilter];
    $("answeredCount").textContent = activeCnt;
    $("totalCountHeader").textContent = activeTotal;
    $("progressFill").style.width = `${Math.round((activeCnt / activeTotal) * 100)}%`;

    for (let num = Q_START; num <= Q_END; num++) {
      const secId = getSectionForQuestion(num);
      if (st[secId]) continue;
      const pill = $(`pill-${num}`);
      if (pill) pill.classList.toggle("answered", Boolean(ans[num] || ans[String(num)]));
    }

    if (showDraftToast && !allDone) {
      $("cloudStatusBadge").classList.add("is-draft-saved");
      $("cloudStatusBadge").textContent = `✓ Đã tự động lưu nháp (${totalAnswered}/${TOTAL})`;
    } else if (allDone) {
      $("cloudStatusBadge").classList.remove("is-draft-saved");
      $("cloudStatusBadge").textContent = "Đã nộp cả Test";
    } else {
      const doneParts = SECTION_IDS.filter((s) => Boolean(st[s]));
      if (doneParts.length > 0) {
        $("cloudStatusBadge").classList.remove("is-draft-saved");
        $("cloudStatusBadge").textContent = `Đã nộp ${doneParts.length}/3 phần`;
      } else if (totalAnswered > 0) {
        $("cloudStatusBadge").classList.add("is-draft-saved");
        $("cloudStatusBadge").textContent = `✓ Đã lưu nháp (${totalAnswered}/${TOTAL})`;
      } else {
        $("cloudStatusBadge").classList.remove("is-draft-saved");
        $("cloudStatusBadge").textContent = "Sẵn sàng";
      }
    }

    // Update submit bar buttons
    $("submitBar").classList.toggle("hidden", allDone);
    SECTION_IDS.forEach((secId) => {
      const btn = $(`submit${secId[0].toUpperCase() + secId.slice(1)}Btn`);
      if (!btn) return;
      const sub = st[secId];
      btn.disabled = Boolean(sub);
      btn.textContent = sub
        ? `✓ Đã nộp ${SECTIONS[secId].label} (${sub.score}/${SECTIONS[secId].total})`
        : `Nộp ${SECTIONS[secId].label} (${SECTIONS[secId].total})`;
    });
    const allBtn = $("submitAllBtn");
    if (allBtn) {
      const remainingCount = SECTION_IDS.filter((s) => !st[s]).length;
      allBtn.disabled = remainingCount === 0;
      allBtn.textContent = remainingCount === 3 ? "Nộp cả Test (54)" : `Nộp phần còn lại (${remainingCount} phần)`;
    }
  }

  // ---------- 3 Configurable Post-Submit Grading Modes ----------
  function applyPostSubmitGradingUIForSection(test, secId, chosenAnswers) {
    const mode = getGradingModeForTest(test.id);
    const keyMap = test.answerKey || {};
    getFlatQuestions(test, secId).forEach((q) => {
      const qNum = q.number;
      const chosen = chosenAnswers[qNum] || chosenAnswers[String(qNum)] || null;
      const correct = keyMap[String(qNum)] || keyMap[qNum] || "";
      const isRight = Boolean(chosen && correct && chosen === correct);

      document.querySelectorAll(`input[name="q_${test.id}_${qNum}"]`).forEach((inp) => {
        inp.disabled = true;
      });
      ["A", "B", "C", "D"].forEach((letter) => {
        const lbl = $(`opt-${qNum}-${letter}`);
        if (lbl) {
          lbl.classList.add("locked");
          lbl.classList.remove("correct-answer", "wrong-selected", "chosen-correct", "chosen-wrong");
        }
      });

      const card = $(`question-${qNum}`);
      const pill = $(`pill-${qNum}`);
      const fb = $(`feedback-${qNum}`);

      if (mode === "score_only") {
        if (card) card.classList.remove("is-correct", "is-wrong");
        if (pill) {
          pill.classList.remove("correct", "wrong");
          pill.classList.toggle("answered", Boolean(chosen));
        }
        if (fb) fb.classList.add("hidden");
        return;
      }

      if (card) {
        card.classList.remove("is-correct", "is-wrong");
        card.classList.add(isRight ? "is-correct" : "is-wrong");
      }
      if (pill) {
        pill.classList.remove("answered", "correct", "wrong");
        pill.classList.add(isRight ? "correct" : "wrong");
      }

      if (mode === "show_answers") {
        const correctOpt = $(`opt-${qNum}-${correct}`);
        if (correctOpt) correctOpt.classList.add("correct-answer");
        if (!isRight && chosen) {
          const wrongOpt = $(`opt-${qNum}-${chosen}`);
          if (wrongOpt) wrongOpt.classList.add("wrong-selected");
        }
        if (fb) {
          fb.classList.remove("hidden");
          fb.textContent = isRight
            ? `✓ Chính xác (${correct})`
            : chosen
              ? `✗ Bạn chọn (${chosen}) — Đáp án đúng: (${correct})`
              : `✗ Chưa chọn — Đáp án đúng: (${correct})`;
        }
      } else {
        if (chosen) {
          const chosenLbl = $(`opt-${qNum}-${chosen}`);
          if (chosenLbl) chosenLbl.classList.add(isRight ? "chosen-correct" : "chosen-wrong");
        }
        if (fb) {
          fb.classList.remove("hidden");
          fb.textContent = isRight
            ? `✓ Đúng — Bạn chọn (${chosen})`
            : chosen
              ? `✗ Sai — Bạn chọn (${chosen})`
              : "✗ Sai — Chưa chọn đáp án";
        }
      }
    });
  }

  function refreshResultBannerForActiveScope() {
    const test = testsById[currentTestId];
    const st = submissionsByTest[currentTestId] || {};
    const banner = $("resultBanner");
    if (!test) return;

    let subToShow = null;
    if (currentSectionFilter === "all") {
      if (st.single && st.double && st.triple) {
        const totScore = SECTION_IDS.reduce((a, s) => a + Number(st[s].score || 0), 0);
        subToShow = {
          title: `KẾT QUẢ ${test.title.toUpperCase()} • CẢ TEST`,
          scopeName: `${test.title} • Cả Test (Đơn + Đôi + Ba)`,
          score: totScore,
          total: TOTAL,
          percentage: Math.round((totScore / TOTAL) * 100),
          name: st.triple.name || st.single.name || studentName,
          saveStatus: st.triple.saveStatus || st.single.saveStatus
        };
      } else {
        const done = SECTION_IDS.filter((s) => Boolean(st[s]));
        if (done.length > 0) {
          const latest = st[done[done.length - 1]];
          subToShow = {
            title: `KẾT QUẢ ${test.title.toUpperCase()} • ${SECTIONS[latest.scope].label.toUpperCase()}`,
            scopeName: `${test.title} • ${SECTIONS[latest.scope].label} (${done.length}/3 phần đã nộp)`,
            score: latest.score,
            total: latest.total,
            percentage: latest.percentage,
            name: latest.name,
            saveStatus: latest.saveStatus
          };
        }
      }
    } else if (st[currentSectionFilter]) {
      const sub = st[currentSectionFilter];
      subToShow = {
        title: `KẾT QUẢ ${test.title.toUpperCase()} • ${SECTIONS[currentSectionFilter].label.toUpperCase()}`,
        scopeName: `${test.title} • ${SECTIONS[currentSectionFilter].label}`,
        score: sub.score,
        total: sub.total,
        percentage: sub.percentage,
        name: sub.name,
        saveStatus: sub.saveStatus
      };
    }

    if (!subToShow) {
      banner.classList.add("hidden");
      return;
    }

    const mode = getGradingModeForTest(test.id);
    const wrongCount = subToShow.total - subToShow.score;
    $("resultTestTitle").textContent = subToShow.title;
    $("resultTestName").textContent = subToShow.scopeName;
    $("finalScore").textContent = subToShow.score;
    $("finalTotal").textContent = subToShow.total;
    $("finalPercent").textContent = `${subToShow.percentage}%`;
    $("finalRightCount").textContent = subToShow.score;
    $("finalWrongCount").textContent = wrongCount;
    $("resultStudentName").textContent = subToShow.name;
    $("saveStatusText").textContent = subToShow.saveStatus || "Đã tự động lưu bài làm trên trình duyệt.";

    if (mode === "show_answers") {
      $("resultModeNote").textContent = "Kéo xuống để đối chiếu đáp án chi tiết: câu đúng tô xanh, câu sai tô đỏ kèm đáp án đúng.";
    } else if (mode === "right_wrong_only") {
      $("resultModeNote").textContent = "Kéo xuống để xem kết quả từng câu: câu đúng tô xanh (✓ Đúng), câu sai tô đỏ (✗ Sai). Đáp án đúng được ẩn.";
    } else {
      $("resultModeNote").textContent = "Chế độ chỉ hiển thị tổng điểm theo cài đặt của giáo viên.";
    }

    banner.classList.remove("hidden");
  }

  // ---------- Submit Section(s) & Sync ----------
  async function handleSubmitScope(scope) {
    if (!studentName) {
      nameModal.classList.remove("hidden");
      return;
    }
    if (!unlockedTestIds.has(currentTestId)) {
      showLockedMessage("Đề thi này hiện đang khóa.");
      return;
    }
    const test = testsById[currentTestId];
    const st = submissionsByTest[currentTestId];
    const targetSecs = scope === "all" ? SECTION_IDS.filter((s) => !st[s]) : (st[scope] ? [] : [scope]);
    if (!targetSecs.length) return;

    const currentAnswers = { ...(answersByTest[currentTestId] || {}) };
    const targetQs = [];
    targetSecs.forEach((s) => targetQs.push(...getFlatQuestions(test, s)));

    const answeredInScope = targetQs.filter((q) => Boolean(currentAnswers[q.number] || currentAnswers[String(q.number)])).length;
    const scopeTitle = scope === "all" && targetSecs.length === 3
      ? "Cả Test (54 câu)"
      : targetSecs.map((s) => SECTIONS[s].label).join(" + ");

    if (answeredInScope < targetQs.length) {
      const ok = confirm(`Bạn mới trả lời ${answeredInScope}/${targetQs.length} câu thuộc phần ${scopeTitle} (${test.title}). Bạn vẫn muốn nộp bài chứ?`);
      if (!ok) return;
    }

    const keyMap = test.answerKey || {};
    let totalScore = 0;
    const submittedTestId = currentTestId;
    const adminBase = getAdminBaseLabel(test);

    targetSecs.forEach((secId) => {
      const secQs = getFlatQuestions(test, secId);
      let secScore = 0;
      const secAnswers = {};
      secQs.forEach((q) => {
        const chosen = currentAnswers[q.number] || currentAnswers[String(q.number)] || null;
        if (chosen) secAnswers[q.number] = chosen;
        const correct = keyMap[String(q.number)] || keyMap[q.number] || "";
        if (chosen && correct && chosen === correct) secScore++;
      });
      totalScore += secScore;

      const secTotal = SECTIONS[secId].total;
      const secPct = Math.round((secScore / secTotal) * 100);
      const secDur = EF ? EF.getElapsedSeconds(`${submittedTestId}::${secId}`) : 0;
      if (EF) EF.clearTimer(`${submittedTestId}::${secId}`);

      st[secId] = {
        scope: secId,
        score: secScore,
        total: secTotal,
        percentage: secPct,
        durationSeconds: secDur,
        name: studentName,
        selectedAnswers: secAnswers,
        saveStatus: "Đã tự động lưu bài làm • Đang đồng bộ Google Sheets..."
      };

      applyPostSubmitGradingUIForSection(test, secId, currentAnswers);
    });

    const overallScope = scope === "all" && targetSecs.length === 3 ? "all" : (targetSecs.length === 1 ? targetSecs[0] : "all");
    const timerKey = overallScope === "all" ? `${submittedTestId}::all` : `${submittedTestId}::${overallScope}`;
    const durationSeconds = EF ? EF.getElapsedSeconds(timerKey) : 0;
    const durationFormatted = EF ? EF.formatDuration(durationSeconds) : "";
    if (overallScope === "all" && EF) EF.clearTimer(`${submittedTestId}::all`);

    const questionDetails = EF ? EF.buildQuestionDetails(targetQs, currentAnswers, keyMap) : [];
    const percentage = Math.round((totalScore / targetQs.length) * 100);
    const scopeSuffix = overallScope === "all" && targetSecs.length === 3 ? "Cả Test" : scopeTitle;
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      testId: test.id,
      scope: overallScope,
      studentTestTitle: `${test.title} • ${scopeSuffix}`,
      testTitle: `${adminBase} • ${scopeSuffix}`,
      name: studentName,
      score: totalScore,
      wrongCount: targetQs.length - totalScore,
      total: targetQs.length,
      percentage,
      durationSeconds,
      durationFormatted,
      sheet: SHEET_NAME,
      timestamp: new Date().toISOString(),
      source: "Local"
    };

    saveLocalResult(entry);
    saveStudentSession();
    renderTestSelector();
    updateProgressAndSubmitBar(false);
    refreshResultBannerForActiveScope();
    window.scrollTo({ top: 0, behavior: "smooth" });

    const baseUrl = getAppsScriptUrl();
    if (baseUrl) {
      $("cloudStatusBadge").textContent = "Đang đồng bộ...";
      try {
        const res = await fetch(buildSheetSyncUrl(baseUrl), {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({
            ...entry,
            examLabel: `${APP_TITLE} — ${entry.testTitle}`,
            questionDetails
          })
        });
        const respData = await res.json().catch(() => null);
        const ok = res.ok && (!respData || respData.status === "ok" || respData.result === "success");
        const msg = ok
          ? "Đã tự động lưu bài làm trên trình duyệt & đồng bộ Google Sheets."
          : "Đã tự động lưu bài làm trên trình duyệt (Google Sheets phản hồi lỗi đồng bộ).";
        if (ok) markLocalEntrySynced(entry.id);
        targetSecs.forEach((s) => {
          if (submissionsByTest[submittedTestId][s]) submissionsByTest[submittedTestId][s].saveStatus = msg;
        });
        saveStudentSession();
        if (currentTestId === submittedTestId) {
          $("saveStatusText").textContent = msg;
          updateProgressAndSubmitBar(false);
        }
      } catch {
        const msg = "Đã tự động lưu bài làm trên trình duyệt (lỗi kết nối Google Sheets).";
        targetSecs.forEach((s) => {
          if (submissionsByTest[submittedTestId][s]) submissionsByTest[submittedTestId][s].saveStatus = msg;
        });
        saveStudentSession();
        if (currentTestId === submittedTestId) {
          $("saveStatusText").textContent = msg;
          updateProgressAndSubmitBar(false);
        }
      }
    } else {
      const msg = "Đã tự động lưu bài làm trên trình duyệt này.";
      targetSecs.forEach((s) => {
        if (submissionsByTest[submittedTestId][s]) submissionsByTest[submittedTestId][s].saveStatus = msg;
      });
      saveStudentSession();
      $("saveStatusText").textContent = msg;
    }
  }

  $("submitSingleBtn").addEventListener("click", () => handleSubmitScope("single"));
  $("submitDoubleBtn").addEventListener("click", () => handleSubmitScope("double"));
  $("submitTripleBtn").addEventListener("click", () => handleSubmitScope("triple"));
  $("submitAllBtn").addEventListener("click", () => handleSubmitScope("all"));

  $("retakeBtn").addEventListener("click", () => {
    const test = testsById[currentTestId];
    const targetSecs = currentSectionFilter === "all" ? SECTION_IDS : [currentSectionFilter];
    const scopeLbl = currentSectionFilter === "all" ? "cả 3 phần" : SECTIONS[currentSectionFilter].label;
    if (!confirm(`Bạn muốn xóa bài làm đã lưu của ${scopeLbl} (${test.title}) để làm lại từ đầu chứ?`)) return;

    targetSecs.forEach((secId) => {
      submissionsByTest[currentTestId][secId] = null;
      getFlatQuestions(test, secId).forEach((q) => {
        delete answersByTest[currentTestId][q.number];
        delete answersByTest[currentTestId][String(q.number)];
      });
      if (EF) EF.clearTimer(`${currentTestId}::${secId}`);
    });
    if (currentSectionFilter === "all" && EF) EF.clearTimer(`${currentTestId}::all`);

    saveStudentSession();
    renderTestSelector();
    renderCurrentTest();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // ---------- Admin (Server-Side Auth, Unlock + Per-Test Grading Manager, Scoreboard) ----------
  function extractCloudRowsFromPayload(data) {
    if (!data || data.status !== "ok" || !Array.isArray(data.results)) return null;
    if (!data.configSupported) {
      cloudConfigSupported = false;
      if ($("configUpgradeNotice") && adminUnlocked) $("configUpgradeNotice").classList.remove("hidden");
    } else {
      cloudConfigSupported = true;
      if ($("configUpgradeNotice")) $("configUpgradeNotice").classList.add("hidden");
    }
    const validTotals = new Set([10, 15, 29, 25, 39, 44, 54]);
    const rows = data.multiTab ? data.results : data.results.filter((r) => validTotals.has(Number(r.total)));
    return rows.map((r) => ({ ...r, source: "Cloud" }));
  }

  function detectRowScope(row) {
    const lbl = String(row.testTitle || "").toLowerCase();
    if (lbl.includes("đoạn đơn")) return "single";
    if (lbl.includes("đoạn đôi")) return "double";
    if (lbl.includes("đoạn ba")) return "triple";
    if (lbl.includes("cả test") || Number(row.total) === 54) return "all";
    if (Number(row.total) === 29) return "single";
    if (Number(row.total) === 10) return "double";
    if (Number(row.total) === 15) return "triple";
    return "all";
  }

  function mergeAndCacheResults(cloud) {
    const local = getLocalResults();
    const localById = {};
    local.forEach((item) => {
      if (item.id) localById[item.id] = item;
    });

    const seen = new Set();
    const merged = [];
    [...cloud, ...local].forEach((item) => {
      const key = item.id || `${item.testTitle || ""}-${item.name}-${item.timestamp}`;
      if (!seen.has(key)) {
        seen.add(key);
        const loc = item.id ? localById[item.id] : null;
        merged.push({
          ...item,
          testTitle: normalizeAdminTestLabel(item.testTitle || (loc && loc.testTitle), item.testId || (loc && loc.testId))
        });
      }
    });

    merged.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    cachedResults = merged;
    renderAdminTable();
  }

  $("adminPasscodeForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const entered = $("adminPasscodeInput").value.trim();
    if (!entered) return;

    const baseUrl = getAppsScriptUrl();
    if (!baseUrl) {
      $("passcodeError").textContent = "Chưa cấu hình URL Google Apps Script để xác thực.";
      $("passcodeError").classList.remove("hidden");
      return;
    }

    const btn = $("adminUnlockBtn");
    btn.disabled = true;
    btn.textContent = "Đang xác thực...";
    $("passcodeError").classList.add("hidden");

    try {
      const res = await fetch(`${buildSheetSyncUrl(baseUrl)}&passcode=${encodeURIComponent(entered)}&_t=${Date.now()}`);
      const data = await res.json();
      if (data && data.status === "ok" && Array.isArray(data.results)) {
        adminUnlocked = true;
        adminSessionPasscode = entered;
        $("adminPasscodeInput").value = "";
        $("adminLockCard").classList.add("hidden");
        $("adminDashboard").classList.remove("hidden");
        $("appsScriptUrlInput").value = baseUrl;
        renderAdminUnlockManager();
        fetchCloudConfigs();
        const cloudRows = extractCloudRowsFromPayload(data) || [];
        if (EF) EF.onAdminUnlocked(entered, data);
        mergeAndCacheResults(cloudRows);
      } else {
        $("passcodeError").textContent = "Passcode không đúng. Vui lòng thử lại.";
        $("passcodeError").classList.remove("hidden");
      }
    } catch {
      $("passcodeError").textContent = "Không thể kết nối máy chủ xác thực Google Sheets. Vui lòng thử lại.";
      $("passcodeError").classList.remove("hidden");
    } finally {
      btn.disabled = false;
      btn.textContent = "Mở khóa";
    }
  });

  $("lockAdminBtn").addEventListener("click", () => {
    adminUnlocked = false;
    adminSessionPasscode = "";
    cachedResults = [];
    if (EF) EF.onAdminLocked();
    $("adminDashboard").classList.add("hidden");
    $("adminLockCard").classList.remove("hidden");
  });

  function renderAdminUnlockManager() {
    const grid = $("adminUnlockGrid");
    if (!grid) return;
    grid.innerHTML = "";

    const nextLocked = testsList.find((t) => !unlockedTestIds.has(t.id));
    if (nextLocked) {
      $("unlockNextBtn").disabled = false;
      $("unlockNextBtn").textContent = `🔓 Mở khóa tiếp theo (${nextLocked.title})`;
    } else {
      $("unlockNextBtn").disabled = true;
      $("unlockNextBtn").textContent = `✓ Đã mở khóa đủ Test 1 – Test ${testsList.length}`;
    }

    testsList.forEach((t, idx) => {
      const isOpen = unlockedTestIds.has(t.id);
      const mode = getGradingModeForTest(t.id);
      const item = document.createElement("div");
      item.className = `unlock-item${isOpen ? " is-open" : ""}`;

      const topRow = document.createElement("div");
      topRow.className = "unlock-item-top";
      topRow.innerHTML = `
        <span class="unlock-badge ${isOpen ? "open" : "closed"}">${isOpen ? "Đang mở" : "Đang khóa 🔒"}</span>
        <span class="unlock-test-name">${escapeHtml(t.title)}</span>
        <span class="unlock-source-sub">${escapeHtml(t.sourceExam || t.adminTitle)}</span>
      `;
      item.appendChild(topRow);

      if (t.id === "test1") {
        const fixedBtn = document.createElement("button");
        fixedBtn.type = "button";
        fixedBtn.className = "btn btn-sm btn-secondary";
        fixedBtn.disabled = true;
        fixedBtn.textContent = "Mở mặc định";
        item.appendChild(fixedBtn);
      } else {
        const prevTest = testsList[idx - 1];
        const prevOpen = prevTest ? unlockedTestIds.has(prevTest.id) : true;
        const actionBtn = document.createElement("button");
        actionBtn.type = "button";
        if (isOpen) {
          actionBtn.className = "btn btn-sm btn-outline";
          actionBtn.textContent = `Khóa ${t.title}`;
          actionBtn.addEventListener("click", () => {
            const keep = testsList
              .slice(0, idx)
              .map((x) => x.id)
              .filter((id) => unlockedTestIds.has(id));
            saveUnlockedConfigToCloud(keep);
          });
        } else {
          actionBtn.className = `btn btn-sm ${prevOpen ? "btn-primary" : "btn-secondary"}`;
          actionBtn.textContent = prevOpen ? `🔓 Mở khóa ${t.title}` : `Mở đến ${t.title}`;
          actionBtn.addEventListener("click", () => {
            const openUpToHere = testsList.slice(0, idx + 1).map((x) => x.id);
            saveUnlockedConfigToCloud(openUpToHere);
          });
        }
        item.appendChild(actionBtn);
      }

      const gLbl = document.createElement("label");
      gLbl.className = "unlock-grading-label";
      gLbl.textContent = "Chế độ sau nộp bài:";
      const gSel = document.createElement("select");
      gSel.className = "unlock-grading-select";
      gSel.innerHTML = `
        <option value="right_wrong_only">✓/✗ Chỉ Đúng/Sai (Ẩn đáp án)</option>
        <option value="show_answers">👁️ Hiện đáp án đúng</option>
        <option value="score_only">🔢 Chỉ hiện tổng điểm</option>
      `;
      gSel.value = mode;
      gSel.addEventListener("change", () => {
        gradingModesByTest[t.id] = gSel.value;
        saveGradingModesToCloud(`chế độ đáp án cho ${t.title}`);
      });
      item.appendChild(gLbl);
      item.appendChild(gSel);

      grid.appendChild(item);
    });
  }

  $("unlockNextBtn").addEventListener("click", () => {
    const nextIdx = testsList.findIndex((t) => !unlockedTestIds.has(t.id));
    if (nextIdx !== -1) {
      saveUnlockedConfigToCloud(testsList.slice(0, nextIdx + 1).map((x) => x.id));
    }
  });

  $("resetToTest1Btn").addEventListener("click", () => {
    saveUnlockedConfigToCloud(["test1"]);
  });

  $("applyBulkGradingBtn").addEventListener("click", () => {
    const chosen = $("bulkGradingModeSelect").value;
    if (!VALID_GRADING_MODES.has(chosen)) return;
    testsList.forEach((t) => {
      gradingModesByTest[t.id] = chosen;
    });
    saveGradingModesToCloud("chế độ hiển thị đáp án cho cả 10 Test");
  });

  async function loadAdminResults() {
    if (!adminUnlocked || !adminSessionPasscode) return;
    if (!cachedResults.length) mergeAndCacheResults([]);
    let cloud = [];
    const baseUrl = getAppsScriptUrl();

    if (baseUrl) {
      try {
        const res = await fetch(`${buildSheetSyncUrl(baseUrl)}&passcode=${encodeURIComponent(adminSessionPasscode)}&_t=${Date.now()}`);
        const data = await res.json();
        if (data && data.status === "unauthorized") {
          $("lockAdminBtn").click();
          return;
        }
        const rows = extractCloudRowsFromPayload(data);
        if (rows !== null) {
          cloud = rows;
          if (EF) EF.applyCloudMetadata(data);
        }
      } catch {
        // Fallback to local cache
      }
    }

    mergeAndCacheResults(cloud);
  }

  function getFilteredAdminResults() {
    const filterTest = $("adminTestFilter").value;
    const filterScope = $("adminScopeFilter").value;
    const q = $("adminSearchInput").value.trim().toLowerCase();

    return cachedResults.filter((r) => {
      const label = normalizeAdminTestLabel(r.testTitle, r.testId);
      const baseLabel = label.split("•")[0].trim();
      const matchTest = filterTest === "ALL" || baseLabel === filterTest;
      const matchScope = filterScope === "ALL" || detectRowScope(r) === filterScope;
      const matchName = String(r.name || "").toLowerCase().includes(q);
      return matchTest && matchScope && matchName;
    });
  }

  function renderAdminTable() {
    const filtered = getFilteredAdminResults();

    $("statTotalCount").textContent = filtered.length;
    if (filtered.length > 0) {
      const pcts = filtered.map((r) => r.percentage ?? Math.round((Number(r.score || 0) / Math.max(1, Number(r.total || TOTAL))) * 100));
      const avgPct = pcts.reduce((a, b) => a + b, 0) / pcts.length;
      const maxPct = Math.max(...pcts);
      $("statAvgScore").textContent = `${avgPct.toFixed(1)}%`;
      $("statMaxScore").textContent = `${maxPct}%`;
    } else {
      $("statAvgScore").textContent = "0%";
      $("statMaxScore").textContent = "0%";
    }

    const tbody = $("resultsTableBody");
    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="empty-cell">Chưa có dữ liệu bài làm phù hợp.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map((r, idx) => {
        const dateStr = new Date(r.timestamp).toLocaleString("vi-VN");
        const rowTotal = r.total || TOTAL;
        const pct = r.percentage ?? Math.round((Number(r.score) / Math.max(1, rowTotal)) * 100);
        const testLabel = normalizeAdminTestLabel(r.testTitle, r.testId);
        const dur = r.durationFormatted || (EF && r.durationSeconds ? EF.formatDurationCompact(r.durationSeconds) : "—");
        return `
          <tr>
            <td>${idx + 1}</td>
            <td><span class="test-pill-cell">${escapeHtml(testLabel)}</span></td>
            <td><strong>${escapeHtml(r.name)}</strong></td>
            <td><strong>${r.score} / ${rowTotal}</strong></td>
            <td>${pct}%</td>
            <td>${escapeHtml(dur)}</td>
            <td>${escapeHtml(dateStr)}</td>
            <td>${escapeHtml(r.source || "Local")}</td>
          </tr>
        `;
      })
      .join("");
  }

  $("adminTestFilter").addEventListener("change", renderAdminTable);
  $("adminScopeFilter").addEventListener("change", renderAdminTable);
  $("adminSearchInput").addEventListener("input", renderAdminTable);
  $("refreshResultsBtn").addEventListener("click", () => {
    fetchCloudConfigs();
    loadAdminResults();
  });

  $("clearLocalBtn").addEventListener("click", () => {
    if (confirm("Xóa toàn bộ kết quả lưu cục bộ trên trình duyệt này?")) {
      localStorage.removeItem(STORAGE_KEY_RESULTS);
      loadAdminResults();
    }
  });

  $("exportCsvBtn").addEventListener("click", () => {
    const rowsToExport = getFilteredAdminResults();
    if (rowsToExport.length === 0) {
      alert("Chưa có dữ liệu để xuất.");
      return;
    }

    const header = ["STT", "Bai Test (YBM 2026)", "Ho ten", "Diem", "Tong cau", "Ti le (%)", "Thoi luong", "Thoi gian", "Nguon"];
    const rows = rowsToExport.map((r, i) => [
      i + 1,
      sanitizeCsvCell(normalizeAdminTestLabel(r.testTitle, r.testId)),
      sanitizeCsvCell(r.name || ""),
      r.score,
      r.total || TOTAL,
      r.percentage ?? Math.round((Number(r.score) / Math.max(1, Number(r.total || TOTAL))) * 100),
      sanitizeCsvCell(r.durationFormatted || (EF && r.durationSeconds ? EF.formatDurationCompact(r.durationSeconds) : "")),
      sanitizeCsvCell(new Date(r.timestamp).toLocaleString("vi-VN")),
      sanitizeCsvCell(r.source || "Local")
    ]);
    const csv = "\uFEFF" + [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ybm2026-part7-results-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });

  $("saveSyncUrlBtn").addEventListener("click", () => {
    const val = $("appsScriptUrlInput").value.trim();
    if (val) {
      localStorage.setItem(STORAGE_KEY_SYNC_URL, val);
      $("syncSaveMsg").textContent = "Đã lưu URL Google Apps Script. Đang tải lại dữ liệu...";
    } else {
      localStorage.removeItem(STORAGE_KEY_SYNC_URL);
      $("syncSaveMsg").textContent = "Đã xóa URL cấu hình cục bộ (dùng mặc định từ config.js).";
    }
    fetchCloudConfigs();
    loadAdminResults();
  });

  $("copyGasCodeBtn").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(window.TOEIC_SHARED_GAS_CODE || "");
      $("syncSaveMsg").textContent = "✓ Đã sao chép mã Code.gs mới nhất!";
    } catch {
      $("syncSaveMsg").textContent = "Không thể sao chép tự động. Vui lòng mở file google-apps-script/Code.gs trong mã nguồn.";
    }
  });

  // Initialize
  loadCachedConfigs();
  loadStudentSession();
  renderTestSelector();
  renderCurrentTest();
  fetchCloudConfigs();
})();
