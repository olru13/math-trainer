(() => {
  'use strict';

  const STORAGE_SETTINGS_KEY = 'math_trainer_settings_v1';
  const STORAGE_RUN_KEY = 'math_trainer_active_run_v1';

  const DEFAULT_SETTINGS = {
    composition: {
      enabled: true,
      randomWithinNumber: true
    },
    addition: {
      enabled: true,
      ranges: {
        r1: true,  // (1..9) + (1..9)
        r2: false, // (1..91) + (1..9)
        r3: false  // (1..99) + (1..99), sum <= 99
      },
      sameTen: false,
      sliderRaw: 10 // 0 -> 1, 5..100 -> 5..100
    },
    subtraction: {
      enabled: true,
      ranges: {
        r1: true,  // (1..9) - (1..9)
        r2: false, // (1..99) - (1..9)
        r3: false  // (1..99) - (1..99)
      },
      sameTen: false,
      sliderRaw: 10 // 0 -> 1, 5..100 -> 5..100
    },
    multiplication: {
      enabled: true,
      randomWithinNumber: true
    }
  };

  let settings = loadSettings();
  let runState = loadRunState();
  let activeSession = null; // { modeType, number, queue, currentProblem, attempts, isLocked }
  let toastTimer = null;

  // =========================================================
  // УТИЛІТИ
  // =========================================================
  function sliderRawToCount(raw) {
    const n = Number(raw);
    return n === 0 ? 1 : n;
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function showToast(message) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.add('hidden');
    }, 2200);
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatDuration(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(totalSec / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;
    if (hours > 0) {
      return `${hours} год ${pad2(minutes)} хв ${pad2(seconds)} сек`;
    }
    return `${pad2(minutes)} хв ${pad2(seconds)} сек`;
  }

  function formatDateTime(ts) {
    const d = new Date(ts);
    return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  }

  // =========================================================
  // ЗБЕРЕЖЕННЯ НАЛАШТУВАНЬ ТА СТАНУ ЗАБІГУ
  // =========================================================
  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (!raw) return structuredClone(DEFAULT_SETTINGS);
      const parsed = JSON.parse(raw);
      return {
        composition: {
          enabled: parsed.composition?.enabled ?? true,
          randomWithinNumber: parsed.composition?.randomWithinNumber ?? true
        },
        addition: {
          enabled: parsed.addition?.enabled ?? true,
          ranges: {
            r1: parsed.addition?.ranges?.r1 ?? true,
            r2: parsed.addition?.ranges?.r2 ?? false,
            r3: parsed.addition?.ranges?.r3 ?? false
          },
          sameTen: parsed.addition?.sameTen ?? false,
          sliderRaw: parsed.addition?.sliderRaw ?? 10
        },
        subtraction: {
          enabled: parsed.subtraction?.enabled ?? true,
          ranges: {
            r1: parsed.subtraction?.ranges?.r1 ?? true,
            r2: parsed.subtraction?.ranges?.r2 ?? false,
            r3: parsed.subtraction?.ranges?.r3 ?? false
          },
          sameTen: parsed.subtraction?.sameTen ?? false,
          sliderRaw: parsed.subtraction?.sliderRaw ?? 10
        },
        multiplication: {
          enabled: parsed.multiplication?.enabled ?? true,
          randomWithinNumber: parsed.multiplication?.randomWithinNumber ?? true
        }
      };
    } catch {
      return structuredClone(DEFAULT_SETTINGS);
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ігноруємо помилки квоти сховища
    }
  }

  function loadRunState() {
    try {
      const raw = sessionStorage.getItem(STORAGE_RUN_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function saveRunState() {
    try {
      if (!runState) {
        sessionStorage.removeItem(STORAGE_RUN_KEY);
      } else {
        sessionStorage.setItem(STORAGE_RUN_KEY, JSON.stringify(runState));
      }
    } catch {
      // Ігноруємо
    }
  }

  function clearRunState() {
    runState = null;
    activeSession = null;
    try {
      sessionStorage.removeItem(STORAGE_RUN_KEY);
    } catch {
      // Ігноруємо
    }
  }

  // =========================================================
  // ГЕНЕРАЦІЯ УНІКАЛЬНИХ ПРИКЛАДІВ
  // =========================================================
  function getAllValidAdditionPairs(addCfg) {
    const map = new Map();

    const tryAdd = (a, b) => {
      const sum = a + b;
      if (addCfg.sameTen) {
        if (Math.floor(Math.max(a, b) / 10) !== Math.floor(sum / 10)) {
          return;
        }
      }
      const key = `${a}+${b}`;
      if (!map.has(key)) {
        map.set(key, {
          id: `add_${a}_${b}`,
          section: 'addition',
          a,
          b,
          answer: sum,
          status: 'unprocessed'
        });
      }
    };

    if (addCfg.ranges.r1) {
      for (let a = 1; a <= 9; a++) {
        for (let b = 1; b <= 9; b++) {
          tryAdd(a, b);
        }
      }
    }

    if (addCfg.ranges.r2) {
      for (let a = 1; a <= 91; a++) {
        for (let b = 1; b <= 9; b++) {
          tryAdd(a, b);
        }
      }
    }

    if (addCfg.ranges.r3) {
      for (let a = 1; a <= 99; a++) {
        for (let b = 1; b <= 99; b++) {
          if (a + b <= 99) {
            tryAdd(a, b);
          }
        }
      }
    }

    return Array.from(map.values());
  }

  function getAllValidSubtractionPairs(subCfg) {
    const map = new Map();

    const tryAdd = (a, b) => {
      const diff = a - b;
      if (diff < 0) return;
      if (subCfg.sameTen) {
        if (Math.floor(a / 10) !== Math.floor(diff / 10)) {
          return;
        }
      }
      const key = `${a}-${b}`;
      if (!map.has(key)) {
        map.set(key, {
          id: `sub_${a}_${b}`,
          section: 'subtraction',
          a,
          b,
          answer: diff,
          status: 'unprocessed'
        });
      }
    };

    if (subCfg.ranges.r1) {
      for (let a = 1; a <= 9; a++) {
        for (let b = 1; b <= a; b++) {
          tryAdd(a, b);
        }
      }
    }

    if (subCfg.ranges.r2) {
      for (let a = 1; a <= 99; a++) {
        const maxB = Math.min(9, a);
        for (let b = 1; b <= maxB; b++) {
          tryAdd(a, b);
        }
      }
    }

    if (subCfg.ranges.r3) {
      for (let a = 1; a <= 99; a++) {
        for (let b = 1; b <= a; b++) {
          tryAdd(a, b);
        }
      }
    }

    return Array.from(map.values());
  }

  function calculateMaxProblems() {
    let total = 0;

    if (settings.composition.enabled) {
      // Числа 2..10, для кожного X є (X - 1) прикладів без нуля -> 45
      for (let x = 2; x <= 10; x++) {
        total += (x - 1);
      }
    }

    if (settings.addition.enabled) {
      const validAdd = getAllValidAdditionPairs(settings.addition);
      const requestedAdd = sliderRawToCount(settings.addition.sliderRaw);
      total += Math.min(requestedAdd, validAdd.length);
    }

    if (settings.subtraction.enabled) {
      const validSub = getAllValidSubtractionPairs(settings.subtraction);
      const requestedSub = sliderRawToCount(settings.subtraction.sliderRaw);
      total += Math.min(requestedSub, validSub.length);
    }

    if (settings.multiplication.enabled) {
      // Числа 2..9, для кожного X є 11 прикладів (0..10) -> 88
      total += 8 * 11;
    }

    return total;
  }

  function generateRunPools() {
    const pools = {
      composition: [],
      addition: [],
      subtraction: [],
      multiplication: []
    };

if (settings.composition.enabled) {
      for (let x = 2; x <= 10; x++) {
        for (let a = 1; a < x; a++) {
          pools.composition.push({
            id: `comp_${x}_${a}`,
            section: 'composition',
            number: x,
            a,
            answer: x - a,
            status: 'unprocessed'
          });
        }
      }
    }

    if (settings.addition.enabled) {
      const validAdd = getAllValidAdditionPairs(settings.addition);
      const count = Math.min(sliderRawToCount(settings.addition.sliderRaw), validAdd.length);
      pools.addition = shuffleArray(validAdd).slice(0, count);
    }

    if (settings.subtraction.enabled) {
      const validSub = getAllValidSubtractionPairs(settings.subtraction);
      const count = Math.min(sliderRawToCount(settings.subtraction.sliderRaw), validSub.length);
      pools.subtraction = shuffleArray(validSub).slice(0, count);
    }

    if (settings.multiplication.enabled) {
      for (let x = 2; x <= 9; x++) {
        for (let b = 0; b <= 10; b++) {
          pools.multiplication.push({
            id: `mul_${x}_${b}`,
            section: 'multiplication',
            number: x,
            a: x,
            b,
            answer: x * b,
            status: 'unprocessed'
          });
        }
      }
    }

    return pools;
  }

  // =========================================================
  // НАВІГАЦІЯ МІЖ ЕКРАНАМИ
  // =========================================================
  function showScreen(screenId) {
    document.getElementById('screen-start').classList.toggle('hidden', screenId !== 'screen-start');
    document.getElementById('screen-hub').classList.toggle('hidden', screenId !== 'screen-hub');
    document.getElementById('screen-exercise').classList.toggle('hidden', screenId !== 'screen-exercise');
    document.getElementById('top-status-bar').classList.toggle('hidden', screenId === 'screen-start');
  }

  // =========================================================
  // ЕКРАН 1: СТАРТОВИЙ ЕКРАН ТА НАЛАШТУВАННЯ
  // =========================================================
  function updateGoalHints() {
    const maxM = calculateMaxProblems();
    const recR = Math.round(maxM * 0.75);
    document.getElementById('hint-recommended').textContent = String(recR);
    document.getElementById('hint-max').textContent = String(maxM);
  }

  function hideStartError() {
    const errEl = document.getElementById('start-error-msg');
    errEl.classList.add('hidden');
    errEl.textContent = '';
  }

  function showStartError(msg) {
    const errEl = document.getElementById('start-error-msg');
    errEl.textContent = msg;
    errEl.classList.remove('hidden');
  }

  function syncSettingsUI() {
    document.getElementById('chk-comp-enabled').checked = settings.composition.enabled;
    document.getElementById('chk-comp-random-within').checked = settings.composition.randomWithinNumber;
    document.getElementById('sub-comp').classList.toggle('is-disabled', !settings.composition.enabled);

    document.getElementById('chk-add-enabled').checked = settings.addition.enabled;
    document.getElementById('chk-add-r1').checked = settings.addition.ranges.r1;
    document.getElementById('chk-add-r2').checked = settings.addition.ranges.r2;
    document.getElementById('chk-add-r3').checked = settings.addition.ranges.r3;
    document.getElementById('chk-add-same-ten').checked = settings.addition.sameTen;
    document.getElementById('slider-add-count').value = String(settings.addition.sliderRaw);
    document.getElementById('val-add-count').textContent = String(sliderRawToCount(settings.addition.sliderRaw));
    document.getElementById('sub-add').classList.toggle('is-disabled', !settings.addition.enabled);

    document.getElementById('chk-sub-enabled').checked = settings.subtraction.enabled;
    document.getElementById('chk-sub-r1').checked = settings.subtraction.ranges.r1;
    document.getElementById('chk-sub-r2').checked = settings.subtraction.ranges.r2;
    document.getElementById('chk-sub-r3').checked = settings.subtraction.ranges.r3;
    document.getElementById('chk-sub-same-ten').checked = settings.subtraction.sameTen;
    document.getElementById('slider-sub-count').value = String(settings.subtraction.sliderRaw);
    document.getElementById('val-sub-count').textContent = String(sliderRawToCount(settings.subtraction.sliderRaw));
    document.getElementById('sub-sub').classList.toggle('is-disabled', !settings.subtraction.enabled);

    document.getElementById('chk-mul-enabled').checked = settings.multiplication.enabled;
    document.getElementById('chk-mul-random-within').checked = settings.multiplication.randomWithinNumber;
    document.getElementById('sub-mul').classList.toggle('is-disabled', !settings.multiplication.enabled);
  }

  function handleMainSectionToggle(sectionKey, checkboxEl) {
    const enabledCount = [
      settings.composition.enabled,
      settings.addition.enabled,
      settings.subtraction.enabled,
      settings.multiplication.enabled
    ].filter(Boolean).length;

    if (!checkboxEl.checked && enabledCount <= 1) {
      checkboxEl.checked = true;
      showToast('Має бути увімкнений хоча б один розділ');
      return;
    }

    settings[sectionKey].enabled = checkboxEl.checked;
    saveSettings();
    syncSettingsUI();
    updateGoalHints();
    hideStartError();
  }

  function handleRangeToggle(sectionKey, rangeKey, checkboxEl) {
    const ranges = settings[sectionKey].ranges;
    const activeCount = [ranges.r1, ranges.r2, ranges.r3].filter(Boolean).length;

    if (!checkboxEl.checked && activeCount <= 1) {
      checkboxEl.checked = true;
      showToast('Оберіть хоча б один діапазон');
      return;
    }

    ranges[rangeKey] = checkboxEl.checked;
    saveSettings();
    updateGoalHints();
    hideStartError();
  }

  function startNewRun() {
    const inputGoal = document.getElementById('input-goal');
    const goalVal = Number.parseInt(inputGoal.value, 10);
    const maxM = calculateMaxProblems();

    if (!Number.isInteger(goalVal) || goalVal <= 0) {
      showStartError('Введіть ціле число монет більше 0.');
      return;
    }

    if (goalVal > maxM) {
      showStartError(`Ціль завелика. Зменште кількість монет (не більше ${maxM}).`);
      return;
    }

    hideStartError();

    runState = {
      goal: goalVal,
      score: 0,
      startedAt: Date.now(),
      goalAchieved: false,
      goalReachedAt: null,
      settingsSnapshot: structuredClone(settings),
      pools: generateRunPools()
    };

    saveRunState();
    updateTopBar(null);
    renderHubScreen();
    showScreen('screen-hub');
  }

  // =========================================================
  // СТРІЧКА-ЛІЧИЛЬНИК
  // =========================================================
  function updateTopBar(animationDirection) {
    if (!runState) return;
    const scoreEl = document.getElementById('coin-score');
    const goalEl = document.getElementById('coin-goal');
    const fillEl = document.getElementById('top-progress-fill');
    const trackEl = fillEl.parentElement;

    scoreEl.textContent = String(runState.score);
    goalEl.textContent = String(runState.goal);

    const pct = Math.min(100, Math.round((runState.score / runState.goal) * 100));
    fillEl.style.width = `${pct}%`;
    trackEl.setAttribute('aria-valuenow', String(pct));

    if (animationDirection === 'up') {
      scoreEl.classList.remove('is-bumping-down');
      scoreEl.classList.add('is-bumping-up');
      setTimeout(() => scoreEl.classList.remove('is-bumping-up'), 320);
    } else if (animationDirection === 'down') {
      scoreEl.classList.remove('is-bumping-up');
      scoreEl.classList.add('is-bumping-down');
      setTimeout(() => scoreEl.classList.remove('is-bumping-down'), 320);
    }
  }

  // =========================================================
  // ЕКРАН 2: ОСНОВНИЙ ЕКРАН ЗАБІГУ (HUB)
  // =========================================================
  function computePoolStats(items) {
    const total = items.length;
    let success = 0;
    let failed = 0;
    for (const item of items) {
      if (item.status === 'success') success++;
      else if (item.status === 'failed') failed++;
    }
    const processed = success + failed;
    const pct = total === 0 ? 0 : Math.round((processed / total) * 100);
    let completionState = null; // 'green' | 'orange' | 'red'
    if (total > 0 && processed === total) {
      if (failed === 0) completionState = 'green';
      else if (success === 0) completionState = 'red';
      else completionState = 'orange';
    }
    return { total, processed, success, failed, pct, completionState };
  }

  function applyButtonProgress(btn, stats, orientation) {
    btn.classList.remove('state-green', 'state-orange', 'state-red');
    const fillLayer = btn.querySelector('.btn-fill-layer');

    if (stats.completionState) {
      btn.disabled = true;
      btn.classList.add(`state-${stats.completionState}`);
      if (fillLayer) fillLayer.style.setProperty('--progress', '100%');
    } else {
      btn.disabled = false;
      if (fillLayer) {
        fillLayer.style.setProperty('--progress', stats.pct > 0 ? `${stats.pct}%` : '0%');
      }
    }
  }

  function renderHubScreen() {
    if (!runState) return;

    // Блок досягнення мети
    const banner = document.getElementById('goal-achieved-banner');
    if (runState.goalAchieved) {
      banner.classList.remove('hidden');
      document.getElementById('banner-goal-title').textContent = `Ви досягли мети в ${runState.goal} монет`;
      document.getElementById('banner-duration').textContent = formatDuration(runState.goalReachedAt - runState.startedAt);
      document.getElementById('banner-datetime').textContent = formatDateTime(runState.goalReachedAt);
    } else {
      banner.classList.add('hidden');
    }

    const cfg = runState.settingsSnapshot;

    // 1. Склад числа
    const blockComp = document.getElementById('block-comp');
    blockComp.classList.toggle('hidden', !cfg.composition.enabled);
    if (cfg.composition.enabled) {
      const compStats = computePoolStats(runState.pools.composition);
      document.getElementById('badge-comp-count').textContent = `${compStats.processed} / ${compStats.total}`;

      const gridComp = document.getElementById('grid-comp-numbers');
      gridComp.innerHTML = '';
      for (let x = 2; x <= 10; x++) {
        const itemsForX = runState.pools.composition.filter(p => p.number === x);
        const statsX = computePoolStats(itemsForX);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-num';
        btn.innerHTML = `<span class="btn-fill-layer"></span><span class="btn-label">${x}</span>`;
        applyButtonProgress(btn, statsX, 'vertical');
        btn.addEventListener('click', () => startExerciseMode('comp-number', x));
        gridComp.appendChild(btn);
      }

      const btnCompSeq = document.getElementById('btn-comp-seq');
      const btnCompRand = document.getElementById('btn-comp-rand');
      
      applyButtonProgress(btnCompSeq, compStats, 'horizontal');
      applyButtonProgress(btnCompRand, compStats, 'horizontal');
      
    }

    // 2. Додавання
    const blockAdd = document.getElementById('block-add');
    blockAdd.classList.toggle('hidden', !cfg.addition.enabled);
    if (cfg.addition.enabled) {
      const addStats = computePoolStats(runState.pools.addition);
      document.getElementById('badge-add-count').textContent = `${addStats.processed} / ${addStats.total}`;
      const btnAddStart = document.getElementById('btn-add-start');
      applyButtonProgress(btnAddStart, addStats, 'horizontal');
    }

    // 3. Віднімання
    const blockSub = document.getElementById('block-sub');
    blockSub.classList.toggle('hidden', !cfg.subtraction.enabled);
    if (cfg.subtraction.enabled) {
      const subStats = computePoolStats(runState.pools.subtraction);
      document.getElementById('badge-sub-count').textContent = `${subStats.processed} / ${subStats.total}`;
      const btnSubStart = document.getElementById('btn-sub-start');
      applyButtonProgress(btnSubStart, subStats, 'horizontal');
    }

    // 4. Таблиця множення
    const blockMul = document.getElementById('block-mul');
    blockMul.classList.toggle('hidden', !cfg.multiplication.enabled);
    if (cfg.multiplication.enabled) {
      const mulStats = computePoolStats(runState.pools.multiplication);
      document.getElementById('badge-mul-count').textContent = `${mulStats.processed} / ${mulStats.total}`;

      const gridMul = document.getElementById('grid-mul-numbers');
      gridMul.innerHTML = '';
      for (let x = 2; x <= 9; x++) {
        const itemsForX = runState.pools.multiplication.filter(p => p.number === x);
        const statsX = computePoolStats(itemsForX);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-num';
        btn.innerHTML = `<span class="btn-fill-layer"></span><span class="btn-label">${x}</span>`;
        applyButtonProgress(btn, statsX, 'vertical');
        btn.addEventListener('click', () => startExerciseMode('mul-number', x));
        gridMul.appendChild(btn);
      }

      const btnMulSeq = document.getElementById('btn-mul-seq');
      const btnMulRand = document.getElementById('btn-mul-rand');
      applyButtonProgress(btnMulSeq, mulStats, 'horizontal');
      applyButtonProgress(btnMulRand, mulStats, 'horizontal');
    }
  }

  // =========================================================
  // ЕКРАН 3: ВИКОНАННЯ ВПРАВ
  // =========================================================
  function buildQueueForMode(modeType, paramNumber) {
    const cfg = runState.settingsSnapshot;

    if (modeType === 'comp-number') {
      const list = runState.pools.composition.filter(p => p.number === paramNumber && p.status === 'unprocessed');
      return cfg.composition.randomWithinNumber ? shuffleArray(list) : list;
    }

    if (modeType === 'comp-seq') {
      const result = [];
      for (let x = 2; x <= 10; x++) {
        const list = runState.pools.composition.filter(p => p.number === x && p.status === 'unprocessed');
        result.push(...(cfg.composition.randomWithinNumber ? shuffleArray(list) : list));
      }
      return result;
    }

    if (modeType === 'comp-rand') {
      const list = runState.pools.composition.filter(p => p.status === 'unprocessed');
      return shuffleArray(list);
    }

    if (modeType === 'addition') {
      const list = runState.pools.addition.filter(p => p.status === 'unprocessed');
      return shuffleArray(list);
    }

    if (modeType === 'subtraction') {
      const list = runState.pools.subtraction.filter(p => p.status === 'unprocessed');
      return shuffleArray(list);
    }

    if (modeType === 'mul-number') {
      const list = runState.pools.multiplication.filter(p => p.number === paramNumber && p.status === 'unprocessed');
      return cfg.multiplication.randomWithinNumber ? shuffleArray(list) : list;
    }

    if (modeType === 'mul-seq') {
      const result = [];
      for (let x = 2; x <= 9; x++) {
        const list = runState.pools.multiplication.filter(p => p.number === x && p.status === 'unprocessed');
        result.push(...(cfg.multiplication.randomWithinNumber ? shuffleArray(list) : list));
      }
      return result;
    }

    if (modeType === 'mul-rand') {
      const list = runState.pools.multiplication.filter(p => p.status === 'unprocessed');
      return shuffleArray(list);
    }

    return [];
  }

  function getModeTitle(modeType, paramNumber) {
    switch (modeType) {
      case 'comp-number': return `Склад числа - ${paramNumber}`;
      case 'comp-seq': return 'Склад числа - По порядку';
      case 'comp-rand': return 'Склад числа - Випадково всі';
      
      case 'addition': return 'Додавання';
      case 'subtraction': return 'Віднімання';
      case 'mul-number': return `Таблиця множення - ${paramNumber}`;
      case 'mul-seq': return 'Таблиця множення - По порядку';
      case 'mul-rand': return 'Таблиця множення - Випадково всі';
      default: return '';
    }
  }

  function startExerciseMode(modeType, paramNumber = null) {
    const queue = buildQueueForMode(modeType, paramNumber);
    if (queue.length === 0) {
      renderHubScreen();
      return;
    }

    activeSession = {
      modeType,
      paramNumber,
      queue,
      currentProblem: null,
      input: '',
      attempts: 0,
      isLocked: false
    };

    document.getElementById('exercise-mode-title').textContent = getModeTitle(modeType, paramNumber);
    showScreen('screen-exercise');
    loadNextProblem();
  }

  function resetErrorBar() {
    const segments = document.querySelectorAll('#error-bar .error-segment');
    segments.forEach(seg => seg.classList.remove('is-filled'));
  }

  function fillErrorSegment(attemptIndex) {
    const seg = document.querySelector(`#error-bar .error-segment[data-index="${attemptIndex}"]`);
    if (seg) seg.classList.add('is-filled');
  }

  function renderCurrentProblem() {
    const p = activeSession.currentProblem;
    const promptEl = document.getElementById('task-prompt');
    const prefixEl = document.getElementById('task-prefix');
    const answerBox = document.getElementById('answer-box');
    const answerVal = document.getElementById('answer-value');

    answerBox.classList.remove('is-correct', 'is-wrong');
    answerVal.textContent = activeSession.input;

    if (p.section === 'composition') {
      promptEl.textContent = `Число ${p.number} складається з:`;
      prefixEl.textContent = `${p.a} +`;
      prefixEl.classList.remove('hidden');
    } else if (p.section === 'addition') {
      promptEl.textContent = `${p.a} + ${p.b} =`;
      prefixEl.classList.add('hidden');
    } else if (p.section === 'subtraction') {
      promptEl.textContent = `${p.a} - ${p.b} =`;
      prefixEl.classList.add('hidden');
    } else if (p.section === 'multiplication') {
      promptEl.textContent = `${p.a} × ${p.b} =`;
      prefixEl.classList.add('hidden');
    }
  }

  function loadNextProblem() {
    if (!activeSession) return;

    // Беремо наступний ще не оброблений приклад із черги
    while (activeSession.queue.length > 0 && activeSession.queue[0].status !== 'unprocessed') {
      activeSession.queue.shift();
    }

    if (activeSession.queue.length === 0) {
      activeSession = null;
      renderHubScreen();
      showScreen('screen-hub');
      return;
    }

    activeSession.currentProblem = activeSession.queue.shift();
    activeSession.input = '';
    activeSession.attempts = 0;
    activeSession.isLocked = false;

    resetErrorBar();
    renderCurrentProblem();
  }

  function handleKeypadInput(key) {
    if (!activeSession || activeSession.isLocked || !activeSession.currentProblem) return;

    if (key === 'backspace') {
      if (activeSession.input.length > 0) {
        activeSession.input = activeSession.input.slice(0, -1);
        document.getElementById('answer-value').textContent = activeSession.input;
      }
      return;
    }

    const targetStr = String(activeSession.currentProblem.answer);
    if (activeSession.input.length >= targetStr.length) return;

    activeSession.input += key;
    document.getElementById('answer-value').textContent = activeSession.input;

    // Автоперевірка по розрядності
    if (activeSession.input.length === targetStr.length) {
      evaluateAnswer();
    }
  }

  function evaluateAnswer() {
    const p = activeSession.currentProblem;
    const targetStr = String(p.answer);
    const answerBox = document.getElementById('answer-box');

    activeSession.isLocked = true;

    if (activeSession.input === targetStr) {
      // ПРАВИЛЬНА ВІДПОВІДЬ
      p.status = 'success';
      runState.score += 1;

      const justAchievedGoal = !runState.goalAchieved && runState.score >= runState.goal;
      if (justAchievedGoal) {
        runState.goalAchieved = true;
        runState.goalReachedAt = Date.now();
      }

      saveRunState();
      answerBox.classList.add('is-correct');
      updateTopBar('up');

      setTimeout(() => {
        resetErrorBar();
        if (justAchievedGoal) {
          activeSession = null;
          openGoalReachedModal();
        } else {
          loadNextProblem();
        }
      }, 480);
    } else {
      // НЕПРАВИЛЬНА ВІДПОВІДЬ
      fillErrorSegment(activeSession.attempts);
      activeSession.attempts += 1;
      answerBox.classList.add('is-wrong');

      if (activeSession.attempts < 3) {
        // 1-ша або 2-га помилка
        setTimeout(() => {
          if (!activeSession) return;
          activeSession.input = '';
          activeSession.isLocked = false;
          renderCurrentProblem();
        }, 380);
      } else {
        // 3-тя помилка: приклад провалено, пауза 1 сек і поп-ап
        p.status = 'failed';
        saveRunState();

        setTimeout(() => {
          if (!activeSession) return;
          openFailModal(p.answer);
        }, 1000);
      }
    }
  }

  // =========================================================
  // МОДАЛЬНІ ВІКНА
  // =========================================================
  function openFailModal(correctAnswer) {
    document.getElementById('fail-correct-answer').textContent = String(correctAnswer);
    document.getElementById('modal-fail').classList.remove('hidden');
  }

  function acknowledgeFailModal() {
    const modal = document.getElementById('modal-fail');
    if (modal.classList.contains('hidden')) return;

    modal.classList.add('hidden');
    if (runState) {
      runState.score = Math.max(0, runState.score - 1);
      saveRunState();
      updateTopBar('down');
    }
    resetErrorBar();
    loadNextProblem();
  }

  function openGoalReachedModal() {
    document.getElementById('goal-modal-count').textContent = String(runState.goal);
    document.getElementById('modal-goal-reached').classList.remove('hidden');
  }

  function closeGoalReachedModal() {
    document.getElementById('modal-goal-reached').classList.add('hidden');
    renderHubScreen();
    showScreen('screen-hub');
  }

  // =========================================================
  // ІНІЦІАЛІЗАЦІЯ ПОДІЙ
  // =========================================================
  function initEventListeners() {
    // Екран 1: Крок цілі
    const inputGoal = document.getElementById('input-goal');

    document.getElementById('btn-goal-dec').addEventListener('click', () => {
      const cur = Number.parseInt(inputGoal.value, 10) || 1;
      inputGoal.value = String(Math.max(1, cur - 10));
      hideStartError();
    });

    document.getElementById('btn-goal-inc').addEventListener('click', () => {
      const cur = Number.parseInt(inputGoal.value, 10) || 0;
      inputGoal.value = String(cur + 10);
      hideStartError();
    });

    inputGoal.addEventListener('input', hideStartError);

    document.getElementById('btn-start-run').addEventListener('click', startNewRun);

    // Налаштування
    const modalSettings = document.getElementById('modal-settings');
    document.getElementById('btn-open-settings').addEventListener('click', () => {
      syncSettingsUI();
      modalSettings.classList.remove('hidden');
    });

    const closeSettings = () => modalSettings.classList.add('hidden');
    document.getElementById('btn-close-settings').addEventListener('click', closeSettings);
    document.getElementById('btn-save-settings').addEventListener('click', closeSettings);
    modalSettings.addEventListener('click', (e) => {
      if (e.target === modalSettings) closeSettings();
    });

    // Головні розділи
    document.getElementById('chk-comp-enabled').addEventListener('change', (e) => handleMainSectionToggle('composition', e.target));
    document.getElementById('chk-add-enabled').addEventListener('change', (e) => handleMainSectionToggle('addition', e.target));
    document.getElementById('chk-sub-enabled').addEventListener('change', (e) => handleMainSectionToggle('subtraction', e.target));
    document.getElementById('chk-mul-enabled').addEventListener('change', (e) => handleMainSectionToggle('multiplication', e.target));

    // Підпункти Складу числа та Таблиці множення
    document.getElementById('chk-comp-random-within').addEventListener('change', (e) => {
      settings.composition.randomWithinNumber = e.target.checked;
      saveSettings();
    });

    document.getElementById('chk-mul-random-within').addEventListener('change', (e) => {
      settings.multiplication.randomWithinNumber = e.target.checked;
      saveSettings();
    });

    // Додавання: діапазони, десяток, слайдер
    document.getElementById('chk-add-r1').addEventListener('change', (e) => handleRangeToggle('addition', 'r1', e.target));
    document.getElementById('chk-add-r2').addEventListener('change', (e) => handleRangeToggle('addition', 'r2', e.target));
    document.getElementById('chk-add-r3').addEventListener('change', (e) => handleRangeToggle('addition', 'r3', e.target));
    document.getElementById('chk-add-same-ten').addEventListener('change', (e) => {
      settings.addition.sameTen = e.target.checked;
      saveSettings();
      updateGoalHints();
      hideStartError();
    });
    document.getElementById('slider-add-count').addEventListener('input', (e) => {
      settings.addition.sliderRaw = Number(e.target.value);
      document.getElementById('val-add-count').textContent = String(sliderRawToCount(settings.addition.sliderRaw));
      saveSettings();
      updateGoalHints();
      hideStartError();
    });

    // Віднімання: діапазони, десяток, слайдер
    document.getElementById('chk-sub-r1').addEventListener('change', (e) => handleRangeToggle('subtraction', 'r1', e.target));
    document.getElementById('chk-sub-r2').addEventListener('change', (e) => handleRangeToggle('subtraction', 'r2', e.target));
    document.getElementById('chk-sub-r3').addEventListener('change', (e) => handleRangeToggle('subtraction', 'r3', e.target));
    document.getElementById('chk-sub-same-ten').addEventListener('change', (e) => {
      settings.subtraction.sameTen = e.target.checked;
      saveSettings();
      updateGoalHints();
      hideStartError();
    });
    document.getElementById('slider-sub-count').addEventListener('input', (e) => {
      settings.subtraction.sliderRaw = Number(e.target.value);
      document.getElementById('val-sub-count').textContent = String(sliderRawToCount(settings.subtraction.sliderRaw));
      saveSettings();
      updateGoalHints();
      hideStartError();
    });

    // Екран 2: Кнопки режимів
    document.getElementById('btn-comp-seq').addEventListener('click', () => startExerciseMode('comp-seq'));
    document.getElementById('btn-comp-rand').addEventListener('click', () => startExerciseMode('comp-rand'));
    
    document.getElementById('btn-add-start').addEventListener('click', () => startExerciseMode('addition'));
    document.getElementById('btn-sub-start').addEventListener('click', () => startExerciseMode('subtraction'));
    document.getElementById('btn-mul-seq').addEventListener('click', () => startExerciseMode('mul-seq'));
    document.getElementById('btn-mul-rand').addEventListener('click', () => startExerciseMode('mul-rand'));

    // Вихід із забігу
    const modalExit = document.getElementById('modal-exit');
    document.getElementById('btn-exit-run').addEventListener('click', () => {
      modalExit.classList.remove('hidden');
    });
    document.getElementById('btn-exit-cancel').addEventListener('click', () => {
      modalExit.classList.add('hidden');
    });
    modalExit.addEventListener('click', (e) => {
      if (e.target === modalExit) modalExit.classList.add('hidden');
    });

    const exitToStart = () => {
      modalExit.classList.add('hidden');
      document.getElementById('modal-fail').classList.add('hidden');
      document.getElementById('modal-goal-reached').classList.add('hidden');
      clearRunState();
      updateGoalHints();
      showScreen('screen-start');
    };

    document.getElementById('btn-exit-confirm').addEventListener('click', exitToStart);
    document.getElementById('btn-banner-exit').addEventListener('click', exitToStart);

    // Екран 3: Назад та взаємодія з полем відповіді
    document.getElementById('btn-exercise-back').addEventListener('click', () => {
      activeSession = null;
      renderHubScreen();
      showScreen('screen-hub');
    });

    const answerBox = document.getElementById('answer-box');
    answerBox.addEventListener('click', () => {
      answerBox.classList.add('is-pulse');
      setTimeout(() => answerBox.classList.remove('is-pulse'), 180);
    });

    // Вбудована екранна клавіатура (pointerdown для миттєвого відгуку без затримки 300 мс)
    document.getElementById('keypad').addEventListener('pointerdown', (e) => {
      const btn = e.target.closest('.key-btn');
      if (!btn) return;
      e.preventDefault();
      handleKeypadInput(btn.dataset.key);
    });

    // Поп-ап 3-ї помилки (закриття кнопкою АБО будь-де поза поп-апом)
    const modalFail = document.getElementById('modal-fail');
    document.getElementById('btn-fail-ack').addEventListener('click', acknowledgeFailModal);
    modalFail.addEventListener('click', (e) => {
      if (e.target === modalFail) {
        acknowledgeFailModal();
      }
    });

    // Поп-ап досягнення мети
    document.getElementById('btn-goal-ok').addEventListener('click', closeGoalReachedModal);
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {
          // Service Worker потребує HTTPS або localhost
        });
      });
    }
  }

  // =========================================================
  // СТАРТ ЗАСТОСУНКУ
  // =========================================================
  initEventListeners();
  syncSettingsUI();
  updateGoalHints();
  registerServiceWorker();

  if (runState) {
    updateTopBar(null);
    renderHubScreen();
    showScreen('screen-hub');
  } else {
    showScreen('screen-start');
  }
})();