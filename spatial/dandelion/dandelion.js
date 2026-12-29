/**
 * 민들레 게임 메인 모듈
 * 5x5 초원 SVG + 순수 원형 8선 바람 휠 + 플레이어 vs AI
 */

import {
  DIRECTIONS,
  GRID_SIZE,
  MAX_TURNS,
  applyFlower,
  applyWind,
  chooseFlowerMove,
  chooseWindMove,
  countCovered,
  getNewSeedCells,
} from './ai.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BOARD_SIZE = 360;
const BOARD_PAD = 12;
const CELL_SIZE = (BOARD_SIZE - BOARD_PAD * 2) / GRID_SIZE;

const WHEEL_CENTER = 105;
const WHEEL_RADIUS = 62;
const WHEEL_LINE_END = 88;

// DOM 요소
const tabPlay = document.getElementById('tab-play');
const tabRules = document.getElementById('tab-rules');
const panelPlay = document.getElementById('panel-play');
const panelRules = document.getElementById('panel-rules');

const roleGroup = document.getElementById('role-group');
const diffGroup = document.getElementById('diff-group');
const btnNewGame = document.getElementById('btn-new-game');

const hudTurn = document.getElementById('hud-turn');
const hudLeft = document.getElementById('hud-left');
const hudCovered = document.getElementById('hud-covered');
const hudEmpty = document.getElementById('hud-empty');
const statusText = document.getElementById('status-text');

const meadowSvg = document.getElementById('meadow-svg');
const windWheelSvg = document.getElementById('wind-wheel-svg');

const resultModal = document.getElementById('result-modal');
const resultTag = document.getElementById('result-tag');
const resultTitle = document.getElementById('result-title');
const resultCovered = document.getElementById('result-covered');
const resultEmpty = document.getElementById('result-empty');
const btnResultRetry = document.getElementById('btn-result-retry');

// 상태
let playerRole = 'dandelion';
let aiDifficulty = 'normal';
let state = null;
let currentTurn = 'dandelion';
let gameOver = false;
let aiTimer = null;
let previewDir = null;

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function createInitialState() {
  return {
    grid: Array.from({ length: GRID_SIZE }, () => new Array(GRID_SIZE).fill(0)),
    usedDirs: new Set(),
    dandelionTurns: 0,
    windTurns: 0,
  };
}

function startNewGame() {
  if (aiTimer !== null) {
    clearTimeout(aiTimer);
    aiTimer = null;
  }
  state = createInitialState();
  currentTurn = 'dandelion';
  gameOver = false;
  previewDir = null;
  resultModal.classList.add('hidden');
  updateHud();
  renderAll();
  maybeScheduleAiTurn();
}

function isPlayerTurn() {
  return !gameOver && currentTurn === playerRole;
}

function updateHud() {
  const covered = countCovered(state.grid);
  const empty = GRID_SIZE * GRID_SIZE - covered;
  const dLeft = MAX_TURNS - state.dandelionTurns;
  const wLeft = MAX_TURNS - state.windTurns;

  hudLeft.textContent = `민들레 ${dLeft} / 바람 ${wLeft}`;
  hudCovered.textContent = `${covered} / 25`;
  hudEmpty.textContent = String(empty);

  if (gameOver) {
    hudTurn.textContent = empty === 0 ? '민들레 승리' : '바람 승리';
    return;
  }

  const turnLabel = currentTurn === 'dandelion' ? '민들레' : '바람';
  const owner = currentTurn === playerRole ? '플레이어' : 'AI';
  hudTurn.textContent = `${turnLabel} (${owner})`;

  if (currentTurn === playerRole) {
    statusText.textContent =
      currentTurn === 'dandelion' ? '빈 칸 클릭 배치' : '원형 휠 방위 끝 클릭';
  } else {
    statusText.textContent = `AI(${turnLabel}) 선택 중`;
  }
}

function checkGameEnd() {
  const covered = countCovered(state.grid);
  if (covered === GRID_SIZE * GRID_SIZE || state.windTurns >= MAX_TURNS) {
    gameOver = true;
    const empty = GRID_SIZE * GRID_SIZE - covered;
    const dandelionWon = empty === 0;
    const playerWon =
      (dandelionWon && playerRole === 'dandelion') || (!dandelionWon && playerRole === 'wind');

    resultTag.textContent = playerWon ? '플레이어 승리' : 'AI 승리';
    resultTitle.textContent = dandelionWon ? '민들레 승리' : '바람 승리';
    resultCovered.textContent = `${covered} / 25`;
    resultEmpty.textContent = String(empty);
    statusText.textContent = dandelionWon ? '민들레 승리' : '바람 승리';
    resultModal.classList.remove('hidden');
    updateHud();
    renderAll();
    return true;
  }
  return false;
}

function handleFlowerMove(r, c) {
  if (gameOver || currentTurn !== 'dandelion') return;
  if (state.grid[r][c] === 2) return;

  state = applyFlower(state, r, c);
  previewDir = null;
  if (checkGameEnd()) return;

  currentTurn = 'wind';
  updateHud();
  renderAll();
  maybeScheduleAiTurn();
}

function handleWindMove(dir) {
  if (gameOver || currentTurn !== 'wind') return;
  if (state.usedDirs.has(dir.id)) return;

  state = applyWind(state, dir);
  previewDir = null;
  if (checkGameEnd()) return;

  currentTurn = 'dandelion';
  updateHud();
  renderAll();
  maybeScheduleAiTurn();
}

function maybeScheduleAiTurn() {
  if (gameOver || currentTurn === playerRole) return;
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (gameOver) return;
    if (currentTurn === 'dandelion') {
      const move = chooseFlowerMove(state, aiDifficulty);
      if (move) handleFlowerMove(move.r, move.c);
    } else {
      const dir = chooseWindMove(state, aiDifficulty);
      if (dir) handleWindMove(dir);
    }
  }, 420);
}

// 5x5 초원 렌더링 (빨간 별표 민들레 + 빨간 번짐 씨앗)
function renderMeadow() {
  meadowSvg.innerHTML = '';

  const defs = createSvgEl('defs');
  const seedGrad = createSvgEl('radialGradient', { id: 'seedGlow', cx: '50%', cy: '50%', r: '50%' });
  seedGrad.appendChild(createSvgEl('stop', { offset: '0%', 'stop-color': '#ef4444', 'stop-opacity': '0.38' }));
  seedGrad.appendChild(createSvgEl('stop', { offset: '100%', 'stop-color': '#ef4444', 'stop-opacity': '0' }));
  defs.appendChild(seedGrad);
  meadowSvg.appendChild(defs);

  // 격자 선
  const gridG = createSvgEl('g', { stroke: '#52525b', 'stroke-width': '2.2' });
  const end = BOARD_PAD + GRID_SIZE * CELL_SIZE;
  for (let i = 0; i <= GRID_SIZE; i++) {
    const pos = BOARD_PAD + i * CELL_SIZE;
    gridG.appendChild(createSvgEl('line', { x1: pos, y1: BOARD_PAD, x2: pos, y2: end }));
    gridG.appendChild(createSvgEl('line', { x1: BOARD_PAD, y1: pos, x2: end, y2: pos }));
  }
  meadowSvg.appendChild(gridG);

  // 바람 미리보기 씨앗
  if (previewDir && isPlayerTurn() && currentTurn === 'wind') {
    const previewCells = getNewSeedCells(state.grid, previewDir);
    for (const cell of previewCells) {
      const cx = BOARD_PAD + cell.c * CELL_SIZE + CELL_SIZE / 2;
      const cy = BOARD_PAD + cell.r * CELL_SIZE + CELL_SIZE / 2;
      meadowSvg.appendChild(
        createSvgEl('circle', {
          cx,
          cy,
          r: 10,
          fill: 'rgba(239, 68, 68, 0.25)',
          stroke: 'rgba(239, 68, 68, 0.5)',
          'stroke-width': '1.2',
          'stroke-dasharray': '3 2',
        })
      );
    }
  }

  // 민들레 꽃(빨간 별표) & 씨앗(빨간 번짐 점)
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const val = state.grid[r][c];
      const cx = BOARD_PAD + c * CELL_SIZE + CELL_SIZE / 2;
      const cy = BOARD_PAD + r * CELL_SIZE + CELL_SIZE / 2;

      if (val === 1) {
        meadowSvg.appendChild(createSvgEl('circle', { cx, cy, r: 24, fill: 'url(#seedGlow)' }));
        meadowSvg.appendChild(createSvgEl('circle', { cx, cy, r: 8.5, fill: '#ef4444' }));
      } else if (val === 2) {
        const star = createSvgEl('g', {
          transform: `translate(${cx},${cy})`,
          stroke: '#ef4444',
          'stroke-width': '5',
          'stroke-linecap': 'round',
        });
        star.appendChild(createSvgEl('line', { x1: -14, y1: 0, x2: 14, y2: 0 }));
        star.appendChild(createSvgEl('line', { x1: 0, y1: -14, x2: 0, y2: 14 }));
        star.appendChild(createSvgEl('line', { x1: -10, y1: -10, x2: 10, y2: 10 }));
        star.appendChild(createSvgEl('line', { x1: 10, y1: -10, x2: -10, y2: 10 }));
        meadowSvg.appendChild(star);
      }

      // 클릭 영역
      const canClick = isPlayerTurn() && currentTurn === 'dandelion' && val !== 2;
      const hit = createSvgEl('rect', {
        x: BOARD_PAD + c * CELL_SIZE + 1,
        y: BOARD_PAD + r * CELL_SIZE + 1,
        width: CELL_SIZE - 2,
        height: CELL_SIZE - 2,
        class: `cell-hit ${canClick ? 'hoverable' : 'disabled'}`,
      });
      if (canClick) {
        hit.addEventListener('click', () => handleFlowerMove(r, c));
      }
      meadowSvg.appendChild(hit);
    }
  }
}

// 순수 원형 8선 바람 휠 렌더링 (라벨/박스 없음)
function renderWindWheel() {
  windWheelSvg.innerHTML = '';

  const defs = createSvgEl('defs');
  const glow = createSvgEl('radialGradient', { id: 'windGlow', cx: '50%', cy: '50%', r: '50%' });
  glow.appendChild(createSvgEl('stop', { offset: '0%', 'stop-color': '#f59e0b', 'stop-opacity': '0.58' }));
  glow.appendChild(createSvgEl('stop', { offset: '100%', 'stop-color': '#facc15', 'stop-opacity': '0' }));
  defs.appendChild(glow);
  windWheelSvg.appendChild(defs);

  // 8방향 선
  const linesG = createSvgEl('g', { stroke: '#52525b', 'stroke-width': '1.8' });
  for (let i = 0; i < 4; i++) {
    const rad = (i * 45 * Math.PI) / 180;
    const dx = Math.cos(rad) * WHEEL_LINE_END;
    const dy = Math.sin(rad) * WHEEL_LINE_END;
    linesG.appendChild(
      createSvgEl('line', {
        x1: WHEEL_CENTER - dx,
        y1: WHEEL_CENTER - dy,
        x2: WHEEL_CENTER + dx,
        y2: WHEEL_CENTER + dy,
      })
    );
  }
  windWheelSvg.appendChild(linesG);

  // 원형 테두리
  windWheelSvg.appendChild(
    createSvgEl('circle', {
      cx: WHEEL_CENTER,
      cy: WHEEL_CENTER,
      r: WHEEL_RADIUS,
      fill: 'none',
      stroke: '#3f3f46',
      'stroke-width': '2',
    })
  );

  // 사용한 방향 노란 번짐 점 + 클릭 영역
  const windInteractive = isPlayerTurn() && currentTurn === 'wind';
  for (const dir of DIRECTIONS) {
    const rad = (dir.angle * Math.PI) / 180;
    const px = WHEEL_CENTER + Math.cos(rad) * WHEEL_RADIUS;
    const py = WHEEL_CENTER + Math.sin(rad) * WHEEL_RADIUS;
    const used = state.usedDirs.has(dir.id);

    if (used) {
      windWheelSvg.appendChild(createSvgEl('circle', { cx: px, cy: py, r: 24, fill: 'url(#windGlow)' }));
      windWheelSvg.appendChild(createSvgEl('circle', { cx: px, cy: py, r: 9, fill: '#eab308' }));
    }

    const canSelect = windInteractive && !used;
    const hit = createSvgEl('circle', {
      cx: px,
      cy: py,
      r: 20,
      class: `wind-hit ${canSelect ? 'hoverable' : 'disabled'}`,
    });

    if (canSelect) {
      hit.addEventListener('mouseenter', () => {
        previewDir = dir;
        renderMeadow();
      });
      hit.addEventListener('mouseleave', () => {
        previewDir = null;
        renderMeadow();
      });
      hit.addEventListener('click', () => handleWindMove(dir));
    }
    windWheelSvg.appendChild(hit);
  }
}

function renderAll() {
  renderMeadow();
  renderWindWheel();
}

// 탭 전환 (진행 상태 유지)
function switchTab(tab) {
  const isPlay = tab === 'play';
  tabPlay.classList.toggle('active', isPlay);
  tabPlay.setAttribute('aria-selected', String(isPlay));
  tabRules.classList.toggle('active', !isPlay);
  tabRules.setAttribute('aria-selected', String(!isPlay));
  panelPlay.classList.toggle('hidden', !isPlay);
  panelRules.classList.toggle('hidden', isPlay);
}

tabPlay.addEventListener('click', () => switchTab('play'));
tabRules.addEventListener('click', () => switchTab('rules'));

// 역할 / 난이도 선택
roleGroup.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    playerRole = btn.dataset.role;
    roleGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    startNewGame();
  });
});

diffGroup.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    aiDifficulty = btn.dataset.diff;
    diffGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    startNewGame();
  });
});

btnNewGame.addEventListener('click', startNewGame);
btnResultRetry.addEventListener('click', startNewGame);

// 초기 시작
startNewGame();
