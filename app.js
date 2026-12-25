(() => {
  'use strict';

  const data = window.CHESS_DATA;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const STORAGE_KEY = 'ahmedtalb48chess-site-progress-v1';
  const whitePieces = new Set(['♔', '♕', '♖', '♗', '♘', '♙']);
  const pieceNames = new Map([['♔', 'ملك أبيض'], ['♕', 'وزير أبيض'], ['♖', 'رخ أبيض'], ['♗', 'فيل أبيض'], ['♘', 'حصان أبيض'], ['♙', 'بيدق أبيض'], ['♚', 'ملك أسود'], ['♛', 'وزير أسود'], ['♜', 'رخ أسود'], ['♝', 'فيل أسود'], ['♞', 'حصان أسود'], ['♟', 'بيدق أسود']]);
  const files = 'abcdefgh';
  const number = value => new Intl.NumberFormat('ar').format(value);

  let state = readState();
  let activeLessonLevel = state.activeLessonLevel;
  let activePuzzleLevel = state.activePuzzleLevel;
  let puzzleIndex = 0;
  let board = Array(64).fill('');
  let selectedSquare = null;
  let hinted = false;
  let solvedThisRun = false;

  function emptyState() {
    return { completedLessons: [], solvedPuzzles: [], xp: 0, activityDates: [], activeLessonLevel: 0, activePuzzleLevel: 0 };
  }

  function normalizeState(value) {
    const fallback = emptyState();
    if (!value || typeof value !== 'object') return fallback;
    const lessonIds = new Set(data.lessons.flat().map(lesson => lesson.id));
    const puzzleIds = new Set(data.puzzles.flat().map(puzzle => puzzle.id));
    return {
      completedLessons: Array.isArray(value.completedLessons) ? [...new Set(value.completedLessons.filter(id => lessonIds.has(id)))] : [],
      solvedPuzzles: Array.isArray(value.solvedPuzzles) ? [...new Set(value.solvedPuzzles.filter(id => puzzleIds.has(id)))] : [],
      xp: Number.isFinite(Number(value.xp)) ? Math.max(0, Math.floor(Number(value.xp))) : 0,
      activityDates: Array.isArray(value.activityDates) ? [...new Set(value.activityDates.filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day)))].sort().slice(-400) : [],
      activeLessonLevel: boundedLevel(value.activeLessonLevel),
      activePuzzleLevel: boundedLevel(value.activePuzzleLevel)
    };
  }

  function boundedLevel(value) {
    const parsed = Number(value);
    return Number.isInteger(parsed) ? Math.max(0, Math.min(data.levels.length - 1, parsed)) : 0;
  }

  function readState() {
    try { return normalizeState(JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')); }
    catch { return emptyState(); }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      $('#save-status').textContent = 'تقدّمك محفوظ على هذا الجهاز';
    } catch {
      $('#save-status').textContent = 'تعذّر الحفظ؛ تحقق من إعدادات المتصفح';
    }
    renderStats();
  }

  function localDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function addDays(date, offset) {
    const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset, 12);
    return copy;
  }

  function markTrainingDay() {
    const today = localDateKey();
    if (!state.activityDates.includes(today)) state.activityDates.push(today);
    state.activityDates.sort();
    state.activityDates = state.activityDates.slice(-400);
  }

  function currentStreak() {
    const active = new Set(state.activityDates);
    const today = new Date();
    let cursor = active.has(localDateKey(today)) ? today : addDays(today, -1);
    let streak = 0;
    while (active.has(localDateKey(cursor))) {
      streak += 1;
      cursor = addDays(cursor, -1);
    }
    return streak;
  }

  function lessonById(id) {
    for (let level = 0; level < data.lessons.length; level += 1) {
      const index = data.lessons[level].findIndex(lesson => lesson.id === id);
      if (index >= 0) return { lesson: data.lessons[level][index], level, index };
    }
    return null;
  }

  function firstIncompleteLesson() {
    for (let level = 0; level < data.lessons.length; level += 1) {
      const index = data.lessons[level].findIndex(lesson => !state.completedLessons.includes(lesson.id));
      if (index >= 0) return { lesson: data.lessons[level][index], level, index };
    }
    return { lesson: data.lessons[0][0], level: 0, index: 0 };
  }

  function goTo(page, addHistory = true) {
    const validPage = ['home', 'learn', 'puzzles', 'progress'].includes(page) ? page : 'home';
    $$('.page').forEach(section => section.classList.toggle('active', section.id === validPage));
    $$('.nav-link').forEach(link => {
      const active = link.dataset.page === validPage;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    if (addHistory && location.hash !== `#${validPage}`) history.pushState({ page: validPage }, '', `#${validPage}`);
    if (validPage === 'learn') renderLessons();
    if (validPage === 'puzzles') renderPuzzle();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  $$('[data-page]').forEach(link => link.addEventListener('click', event => {
    event.preventDefault();
    goTo(link.dataset.page);
  }));
  $$('[data-go]').forEach(button => button.addEventListener('click', () => goTo(button.dataset.go)));
  window.addEventListener('popstate', () => goTo(location.hash.slice(1), false));

  function renderLevelTabs(containerSelector, selected, onChoose) {
    const container = $(containerSelector);
    container.innerHTML = data.levels.map((level, index) => `<button class="level-tab${index === selected ? ' active' : ''}" type="button" role="tab" aria-selected="${index === selected}" data-level="${index}"><span aria-hidden="true">${level.icon}</span><span>${level.name}</span></button>`).join('');
    $$('.level-tab', container).forEach(button => button.addEventListener('click', () => onChoose(Number(button.dataset.level))));
  }

  function renderHome() {
    const paths = $('#home-paths');
    paths.innerHTML = data.levels.map((level, index) => {
      const lessons = data.lessons[index];
      const done = lessons.filter(lesson => state.completedLessons.includes(lesson.id)).length;
      const percent = Math.round((done / lessons.length) * 100);
      return `<button class="path-card" type="button" data-open-level="${index}" aria-label="افتح دروس مستوى ${level.name}"><span class="path-head"><span class="path-icon" aria-hidden="true">${level.icon}</span><span class="path-count">${number(done)} / ${number(lessons.length)}</span></span><h3>${level.name}</h3><p>${level.subtitle}</p><span class="mini-track" aria-hidden="true"><i style="width:${percent}%"></i></span></button>`;
    }).join('');
    $$('[data-open-level]', paths).forEach(button => button.addEventListener('click', () => {
      activeLessonLevel = Number(button.dataset.openLevel);
      state.activeLessonLevel = activeLessonLevel;
      saveState();
      goTo('learn');
    }));
    const next = firstIncompleteLesson();
    $('#next-level').textContent = data.levels[next.level].name;
    $('#next-lesson-title').textContent = next.lesson.title;
    $('#next-lesson-summary').textContent = next.lesson.summary;
    $('#continue-learning').onclick = () => {
      activeLessonLevel = next.level;
      state.activeLessonLevel = next.level;
      saveState();
      goTo('learn');
      window.setTimeout(() => openLesson(next.index), 0);
    };
  }

  function renderLessons(resetDetail = true) {
    renderLevelTabs('#lesson-levels', activeLessonLevel, level => {
      activeLessonLevel = level;
      state.activeLessonLevel = level;
      saveState();
      renderLessons();
    });
    const lessons = data.lessons[activeLessonLevel];
    $('#lesson-level-title').textContent = `دروس ${data.levels[activeLessonLevel].name}`;
    const query = $('#lesson-search').value.trim().toLocaleLowerCase('ar');
    const filtered = lessons.map((lesson, index) => ({ lesson, index })).filter(({ lesson }) => `${lesson.title} ${lesson.summary}`.toLocaleLowerCase('ar').includes(query));
    $('#lesson-count').textContent = `${number(filtered.length)} من ${number(lessons.length)} دروس`;
    $('#lesson-list').innerHTML = filtered.length ? filtered.map(({ lesson, index }) => {
      const complete = state.completedLessons.includes(lesson.id);
      return `<article class="lesson-row${complete ? ' is-complete' : ''}"><span class="lesson-number" aria-hidden="true">${complete ? '✓' : number(index + 1)}</span><div class="lesson-copy"><h3>${lesson.title}</h3><p>${lesson.summary}</p><small>${number(lesson.minutes)} دقائق</small></div><button class="lesson-open" type="button" data-open-lesson="${index}">${complete ? 'مراجعة الدرس' : 'ابدأ الدرس'} <span aria-hidden="true">←</span></button></article>`;
    }).join('') : '<p class="empty-message">لم نعثر على درس بهذا الاسم. جرّب كلمة أخرى.</p>';
    $$('#lesson-list [data-open-lesson]').forEach(button => button.addEventListener('click', () => openLesson(Number(button.dataset.openLesson))));
    if (resetDetail) showEmptyLesson();
  }

  function showEmptyLesson() {
    $('#lesson-detail').classList.add('empty-detail');
    $('#lesson-detail').innerHTML = '<span class="detail-icon" aria-hidden="true">♟</span><h2>اختر درساً للبدء</h2><p>ستجد الشرح المختصر وسؤال مراجعة في هذه المساحة.</p>';
  }

  function openLesson(index) {
    const lesson = data.lessons[activeLessonLevel][index];
    if (!lesson) return;
    const complete = state.completedLessons.includes(lesson.id);
    const detail = $('#lesson-detail');
    detail.classList.remove('empty-detail');
    detail.innerHTML = `<div class="detail-kicker">${data.levels[activeLessonLevel].name} · الدرس ${number(index + 1)} من ${number(data.lessons[activeLessonLevel].length)}</div><h2>${lesson.title}</h2><p class="lesson-body">${lesson.body}</p><div class="memory-tip"><span aria-hidden="true">✦</span><p><b>تذكّر:</b> ${lesson.tip}</p></div><section class="quiz-box" aria-labelledby="quiz-question"><div class="quiz-label">سؤال مراجعة</div><h3 id="quiz-question">${lesson.quiz.question}</h3><div class="quiz-answers">${lesson.quiz.options.map((choice, choiceIndex) => `<button class="quiz-answer" type="button" data-choice="${choiceIndex}">${choice}</button>`).join('')}</div><p class="quiz-result" aria-live="polite">${complete ? 'أكملت هذا الدرس من قبل. أجب مجدداً للتدريب.' : ''}</p></section>`;
    $$('.quiz-answer', detail).forEach(button => button.addEventListener('click', () => {
      const choice = Number(button.dataset.choice);
      $$('.quiz-answer', detail).forEach(answer => answer.classList.remove('wrong', 'correct'));
      if (choice !== lesson.quiz.answer) {
        button.classList.add('wrong');
        $('.quiz-result', detail).textContent = 'ليست الإجابة الصحيحة. راجع الفكرة وحاول مجدداً.';
        return;
      }
      button.classList.add('correct');
      $('.quiz-result', detail).textContent = complete ? 'إجابة صحيحة. أحسنت في المراجعة.' : 'إجابة صحيحة! اكتمل الدرس وأُضيفت نقاط الخبرة.';
      if (!state.completedLessons.includes(lesson.id)) {
        state.completedLessons.push(lesson.id);
        state.xp += 20;
        markTrainingDay();
        saveState();
        renderHome();
        const rowButton = $(`#lesson-list [data-open-lesson="${index}"]`);
        if (rowButton) {
          rowButton.textContent = 'مراجعة الدرس ←';
          rowButton.closest('.lesson-row')?.classList.add('is-complete');
        }
      }
    }));
  }

  function squareIndex(square) {
    const file = files.indexOf(square[0]);
    const rank = Number(square[1]);
    return (8 - rank) * 8 + file;
  }

  function squareName(index) {
    return `${files[index % 8]}${8 - Math.floor(index / 8)}`;
  }

  function renderPuzzleTabs() {
    renderLevelTabs('#puzzle-levels', activePuzzleLevel, level => {
      activePuzzleLevel = level;
      puzzleIndex = 0;
      state.activePuzzleLevel = level;
      saveState();
      renderPuzzle();
    });
  }

  function renderPuzzle() {
    renderPuzzleTabs();
    const puzzles = data.puzzles[activePuzzleLevel];
    const puzzle = puzzles[puzzleIndex];
    board = Array(64).fill('');
    Object.entries(puzzle.pieces).forEach(([square, piece]) => { board[squareIndex(square)] = piece; });
    selectedSquare = null;
    hinted = false;
    solvedThisRun = false;
    $('#puzzle-pattern').textContent = puzzle.pattern;
    $('#puzzle-name').textContent = puzzle.name;
    $('#puzzle-number').textContent = `${number(puzzleIndex + 1)} من ${number(puzzles.length)}`;
    $('#puzzle-prompt').textContent = puzzle.prompt;
    $('#puzzle-description').textContent = puzzle.description;
    $('#puzzle-difficulty').textContent = data.levels[activePuzzleLevel].name;
    $('#puzzle-goal').textContent = activePuzzleLevel === 3 ? 'اختر أقوى نقلة' : 'ما النقلة الأفضل؟';
    $('#puzzle-feedback').textContent = '';
    drawBoard();
    renderPuzzleScore();
  }

  function drawBoard() {
    const boardElement = $('#chessboard');
    boardElement.innerHTML = '';
    board.forEach((piece, index) => {
      const row = Math.floor(index / 8);
      const col = index % 8;
      const square = document.createElement('button');
      square.type = 'button';
      square.className = `square ${(row + col) % 2 ? 'light' : 'dark'}`;
      if (selectedSquare === index) square.classList.add('selected');
      if (selectedSquare === squareIndex(data.puzzles[activePuzzleLevel][puzzleIndex].from) && index === squareIndex(data.puzzles[activePuzzleLevel][puzzleIndex].to)) square.classList.add('solution-target');
      if (hinted && [data.puzzles[activePuzzleLevel][puzzleIndex].from, data.puzzles[activePuzzleLevel][puzzleIndex].to].includes(squareName(index))) square.classList.add('hint-square');
      square.setAttribute('role', 'gridcell');
      square.setAttribute('aria-label', `${squareName(index)}${piece ? `، ${pieceNames.get(piece) || piece}` : '، فارغ'}`);
      square.setAttribute('aria-pressed', String(selectedSquare === index));
      square.textContent = piece;
      square.draggable = whitePieces.has(piece) && !solvedThisRun;
      square.addEventListener('click', () => clickSquare(index));
      square.addEventListener('dragstart', event => {
        if (!whitePieces.has(board[index]) || solvedThisRun) {
          event.preventDefault();
          return;
        }
        selectedSquare = index;
        event.dataTransfer?.setData('text/plain', String(index));
        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
        $$('.square.selected', boardElement).forEach(item => item.classList.remove('selected'));
        square.classList.add('selected');
      });
      square.addEventListener('dragover', event => {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        square.classList.add('drop-target');
      });
      square.addEventListener('dragleave', () => square.classList.remove('drop-target'));
      square.addEventListener('drop', event => {
        event.preventDefault();
        square.classList.remove('drop-target');
        const from = Number(event.dataTransfer?.getData('text/plain'));
        if (Number.isInteger(from)) attemptMove(from, index);
      });
      boardElement.append(square);
    });
  }

  function clickSquare(index) {
    if (solvedThisRun) {
      $('#puzzle-feedback').textContent = 'أكملت هذا اللغز. أعد الوضعية للتدرب عليه من جديد.';
      return;
    }
    const puzzle = data.puzzles[activePuzzleLevel][puzzleIndex];
    if (selectedSquare === null) {
      if (whitePieces.has(board[index])) {
        selectedSquare = index;
        $('#puzzle-feedback').textContent = index === squareIndex(puzzle.from) ? 'اختر مربع الوصول المناسب.' : 'هذه قطعة بيضاء. ابحث عن القطعة التي تحقق هدف اللغز.';
        drawBoard();
      } else {
        $('#puzzle-feedback').textContent = 'اختر قطعة بيضاء أولاً.';
      }
      return;
    }
    if (index === selectedSquare) {
      selectedSquare = null;
      drawBoard();
      $('#puzzle-feedback').textContent = '';
      return;
    }
    attemptMove(selectedSquare, index);
  }

  function attemptMove(fromIndex, toIndex) {
    if (solvedThisRun) return;
    const puzzle = data.puzzles[activePuzzleLevel][puzzleIndex];
    const solutionFrom = squareIndex(puzzle.from);
    const solutionTo = squareIndex(puzzle.to);
    if (fromIndex === toIndex) {
      selectedSquare = null;
      drawBoard();
      $('#puzzle-feedback').textContent = '';
      return;
    }
    if (fromIndex === solutionFrom && toIndex === solutionTo) {
      board[toIndex] = puzzle.promote || board[fromIndex];
      board[fromIndex] = '';
      selectedSquare = null;
      drawBoard();
      solvePuzzle(puzzle);
      return;
    }
    if (whitePieces.has(board[toIndex])) {
      selectedSquare = toIndex;
      drawBoard();
      $('#puzzle-feedback').textContent = toIndex === solutionFrom ? 'هذه القطعة تنفذ الفكرة. اختر مربع الوصول.' : 'جرّب قطعة أخرى؛ راجع هدف اللغز.';
      return;
    }
    selectedSquare = null;
    drawBoard();
    $('#puzzle-feedback').textContent = 'ليست النقلة المطلوبة. جرّب مجدداً أو اطلب تلميحاً.';
  }

  function solvePuzzle(puzzle) {
    const alreadySolved = state.solvedPuzzles.includes(puzzle.id);
    $('#puzzle-feedback').textContent = alreadySolved ? `أحسنت في إعادة الحل. ${puzzle.explanation}` : `أحسنت! ${puzzle.explanation}`;
    if (!solvedThisRun && !alreadySolved) {
      state.solvedPuzzles.push(puzzle.id);
      state.xp += 15;
      markTrainingDay();
      saveState();
      renderHome();
    }
    solvedThisRun = true;
    renderPuzzleScore();
  }

  function renderPuzzleScore() {
    const current = data.puzzles[activePuzzleLevel];
    const solved = current.filter(puzzle => state.solvedPuzzles.includes(puzzle.id)).length;
    $('#puzzle-total').textContent = `${number(solved)} / ${number(current.length)}`;
  }

  $('#reset-puzzle').addEventListener('click', renderPuzzle);
  $('#show-hint').addEventListener('click', () => {
    const puzzle = data.puzzles[activePuzzleLevel][puzzleIndex];
    hinted = true;
    drawBoard();
    $('#puzzle-feedback').textContent = puzzle.hint;
  });
  $('#next-puzzle').addEventListener('click', () => {
    puzzleIndex = (puzzleIndex + 1) % data.puzzles[activePuzzleLevel].length;
    renderPuzzle();
  });

  function renderStats() {
    const lessonTotal = data.lessons.flat().length;
    const puzzleTotal = data.puzzles.flat().length;
    const lessonsDone = state.completedLessons.length;
    const puzzlesDone = state.solvedPuzzles.length;
    const percent = Math.round(((lessonsDone + puzzlesDone) / (lessonTotal + puzzleTotal)) * 100);
    const streak = currentStreak();
    $('#current-level').textContent = data.levels[activeLessonLevel].name;
    $('#home-lessons').textContent = number(lessonsDone);
    $('#home-puzzles').textContent = number(puzzlesDone);
    $('#home-xp').textContent = number(state.xp);
    $('#home-streak').textContent = number(streak);
    $('#progress-lessons').textContent = `${number(lessonsDone)} / ${number(lessonTotal)}`;
    $('#progress-puzzles').textContent = `${number(puzzlesDone)} / ${number(puzzleTotal)}`;
    $('#progress-xp').textContent = number(state.xp);
    $('#progress-streak').textContent = `${number(streak)} يوم`;
    $('#progress-percent').textContent = `${number(percent)}٪`;
    $('#progress-bar').style.width = `${percent}%`;
    $('#progress-bar').parentElement.setAttribute('aria-valuenow', String(percent));
    $('#progress-summary').textContent = `أنجزت ${number(lessonsDone)} من ${number(lessonTotal)} درساً، وحللت ${number(puzzlesDone)} من ${number(puzzleTotal)} لغزاً.`;
    renderWeek();
  }

  function renderWeek() {
    const today = new Date();
    const days = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const date = addDays(today, -offset);
      days.push({ date, key: localDateKey(date) });
    }
    const names = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    $('#week-grid').innerHTML = days.map(({ date, key }) => {
      const done = state.activityDates.includes(key);
      return `<div class="week-day${done ? ' done' : ''}" aria-label="${names[date.getDay()]}، ${done ? 'تدرّبت' : 'لم تتدرّب'}"><span class="week-mark" aria-hidden="true">${done ? '✓' : ''}</span><small>${names[date.getDay()]}</small></div>`;
    }).join('');
    $('#week-caption').textContent = 'آخر ٧ أيام';
  }

  $('#lesson-search').addEventListener('input', () => renderLessons(false));
  $('#export-progress').addEventListener('click', () => {
    const backup = { app: 'Ahmedtalb48chess', version: 1, exportedAt: new Date().toISOString(), progress: state };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Ahmedtalb48chess-progress.json';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('#save-status').textContent = 'تم تنزيل نسخة احتياطية من تقدمك';
  });
  $('#import-progress-button').addEventListener('click', () => $('#import-progress-file').click());
  $('#import-progress-file').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const incoming = normalizeState(parsed.progress || parsed);
      if (!window.confirm('سيتم استبدال التقدم الموجود بالنسخة المختارة. هل تريد المتابعة؟')) return;
      state = incoming;
      activeLessonLevel = state.activeLessonLevel;
      activePuzzleLevel = state.activePuzzleLevel;
      saveState();
      renderHome();
      renderLessons();
      renderPuzzle();
      $('#save-status').textContent = 'تمت استعادة تقدمك';
    } catch {
      window.alert('تعذّر قراءة النسخة. اختر ملف Ahmedtalb48chess صالحاً بصيغة JSON.');
    } finally {
      event.target.value = '';
    }
  });
  $('#reset-progress').addEventListener('click', () => {
    if (!window.confirm('هل تريد مسح الدروس والألغاز ونقاط الخبرة المحفوظة على هذا الجهاز؟')) return;
    state = emptyState();
    activeLessonLevel = 0;
    activePuzzleLevel = 0;
    puzzleIndex = 0;
    saveState();
    renderHome();
    renderLessons();
    renderPuzzle();
  });

  renderHome();
  renderLessons();
  renderStats();
  renderPuzzle();
  window.addEventListener('pagehide', () => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* Keep the last successful save. */ }
  });
  const initialPage = location.hash.slice(1);
  if (initialPage && ['home', 'learn', 'puzzles', 'progress'].includes(initialPage)) goTo(initialPage, false);
})();
