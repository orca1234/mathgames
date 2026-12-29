/**
 * 질서와 혼돈(Order and Chaos) 메인 게임 모듈
 */

import {
  SIZE,
  canOrderStillWin,
  checkFiveInRow,
  chooseAiMove,
} from './ai.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BOARD_SIZE = 420;
const BOARD_PAD = 12;
const CELL = (BOARD_SIZE - BOARD_PAD * 2) / SIZE;

const ORDER_COLOR = '#16a34a';
const CHAOS_COLOR = '#ec4899';

const tabPlay = document.getElementById('tab-play');
const tabRules = document.getElementById('tab-rules');
const panelPlay = document.getElementById('panel-play');
const panelRules = document.getElementById('panel-rules');

const orderGroup = document.getElementById('order-group');
const roleGroup = document.getElementById('role-group');
const diffGroup = document.getElementById('diff-group');
const btnNewGame = document.getElementById('btn-new-game');
const symBar = document.getElementById('sym-bar');

const hudTurn = document.getElementById('hud-turn');
const hudSymbol = document.getElementById('hud-symbol');
const hudEmpty = document.getElementById('hud-empty');
const hudPossible = document.getElementById('hud-possible');
const statusText = document.getElementById('status-text');
const boardSvg = document.getElementById('board-svg');

const resultBanner = document.getElementById('result-banner');
const resultTitle = document.getElementById('result-title');
const resultDetail = document.getElementById('result-detail');
const btnResultRetry = document.getElementById('btn-result-retry');

let turnOrderPref = 'player';
let playerRole = 'order';
let aiDifficulty = 'normal';
let selectedSym = 'X';
let board = [];
let currentRole = 'order'; // 질서 선공
let winLine = null;
let gameOver = false;
let aiTimer = null;

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function clearTimer() {
  if (aiTimer !== null) {
    clearTimeout(aiTimer);
    aiTimer = null;
  }
}

function countEmpties() {
  let c = 0;
  for (let r = 0; r < SIZE; r++) {
    for (let col = 0; col < SIZE; col++) {
      if (!board[r][col]) c++;
    }
  }
  return c;
}

function startNewGame() {
  clearTimer();
  board = Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
  const firstIsPlayer = turnOrderPref === 'random' ? Math.random() < 0.5 : turnOrderPref === 'player';
  currentRole = firstIsPlayer ? playerRole : (playerRole === 'order' ? 'chaos' : 'order');
  winLine = null;
  gameOver = false;
  resultBanner.classList.add('hidden');
  symBar.classList.remove('hidden');
  updateHud();
  renderBoard();
  if (turnOrderPref === 'random') {
    statusText.textContent = firstIsPlayer ? '랜덤 결과: 내 선공 / X 또는 O 선택' : '랜덤 결과: AI 선공 / 선택 중';
  }
  maybeScheduleAi();
}

function updateHud() {
  const empties = countEmpties();
  const possible = canOrderStillWin(board);
  hudSymbol.textContent = selectedSym;
  hudEmpty.textContent = String(empties);
  hudPossible.textContent = possible ? '가능' : '불가';
  hudPossible.style.color = possible ? '#16a34a' : '#ec4899';

  if (gameOver) {
    hudTurn.textContent = resultTitle.textContent;
    return;
  }

  const roleName = currentRole === 'order' ? '질서' : '혼돈';
  const ownerName = currentRole === playerRole ? '플레이어' : 'AI';
  hudTurn.textContent = `${roleName} (${ownerName})`;
  statusText.textContent =
    currentRole === playerRole ? 'X 또는 O 선택 후 빈 칸 클릭' : `AI(${roleName}) 선택 중`;
}

function finishGame(winnerRole, detail) {
  gameOver = true;
  symBar.classList.add('hidden');
  const winnerLabel = winnerRole === 'order' ? '질서 승리' : '혼돈 승리';
  resultTitle.textContent = winnerLabel;
  resultDetail.textContent = detail;
  statusText.textContent = `${winnerLabel} / ${detail}`;
  resultBanner.classList.remove('hidden');
  updateHud();
  renderBoard();
}

function applyMove(r, c, sym, role) {
  if (gameOver || role !== currentRole) return;
  if (board[r][c]) return;

  board[r][c] = { sym, role };

  const win = checkFiveInRow(board);
  if (win) {
    winLine = win.line;
    finishGame('order', `${win.sym} 5목 연속 완성`);
    return;
  }

  const empties = countEmpties();
  if (!canOrderStillWin(board)) {
    finishGame('chaos', '5목 가능성 소멸');
    return;
  }
  if (empties === 0) {
    finishGame('chaos', '모든 칸 채움');
    return;
  }

  currentRole = role === 'order' ? 'chaos' : 'order';
  updateHud();
  renderBoard();
  maybeScheduleAi();
}

function maybeScheduleAi() {
  if (gameOver || currentRole === playerRole) return;
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (gameOver) return;
    const move = chooseAiMove(board, currentRole, aiDifficulty);
    if (move) {
      applyMove(move.r, move.c, move.sym, currentRole);
    }
  }, 360);
}

function renderBoard() {
  boardSvg.innerHTML = '';
  const end = BOARD_PAD + SIZE * CELL;

  // 격자 선
  const gridG = createSvgEl('g', { stroke: '#64748b', 'stroke-width': 2 });
  for (let i = 0; i <= SIZE; i++) {
    const p = BOARD_PAD + i * CELL;
    gridG.appendChild(createSvgEl('line', { x1: p, y1: BOARD_PAD, x2: p, y2: end }));
    gridG.appendChild(createSvgEl('line', { x1: BOARD_PAD, y1: p, x2: end, y2: p }));
  }
  boardSvg.appendChild(gridG);

  // 승리 줄 배경 및 연결선
  if (winLine) {
    for (const pt of winLine) {
      boardSvg.appendChild(
        createSvgEl('rect', {
          x: BOARD_PAD + pt.c * CELL + 2,
          y: BOARD_PAD + pt.r * CELL + 2,
          width: CELL - 4,
          height: CELL - 4,
          fill: 'rgba(22, 163, 74, 0.14)',
        })
      );
    }
  }

  // 기호 및 클릭 영역
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const cell = board[r][c];
      const cx = BOARD_PAD + c * CELL + CELL / 2;
      const cy = BOARD_PAD + r * CELL + CELL / 2;

      if (cell) {
        const color = cell.role === 'order' ? ORDER_COLOR : CHAOS_COLOR;
        if (cell.sym === 'X') {
          const g = createSvgEl('g', { stroke: color, 'stroke-width': 5, 'stroke-linecap': 'round' });
          g.appendChild(createSvgEl('line', { x1: cx - 16, y1: cy - 16, x2: cx + 16, y2: cy + 16 }));
          g.appendChild(createSvgEl('line', { x1: cx + 16, y1: cy - 16, x2: cx - 16, y2: cy + 16 }));
          boardSvg.appendChild(g);
        } else {
          boardSvg.appendChild(
            createSvgEl('circle', { cx, cy, r: 17, fill: 'none', stroke: color, 'stroke-width': 5 })
          );
        }
      } else {
        const canClick = !gameOver && currentRole === playerRole;
        const hit = createSvgEl('rect', {
          x: BOARD_PAD + c * CELL,
          y: BOARD_PAD + r * CELL,
          width: CELL,
          height: CELL,
          class: `cell-hit ${canClick ? 'hoverable' : 'disabled'}`,
        });
        if (canClick) {
          hit.addEventListener('click', (e) => {
            if (e.button !== 0) return;
            applyMove(r, c, selectedSym, playerRole);
          });
        }
        boardSvg.appendChild(hit);
      }
    }
  }

  if (winLine && winLine.length >= 2) {
    const first = winLine[0];
    const last = winLine[winLine.length - 1];
    boardSvg.appendChild(
      createSvgEl('line', {
        x1: BOARD_PAD + first.c * CELL + CELL / 2,
        y1: BOARD_PAD + first.r * CELL + CELL / 2,
        x2: BOARD_PAD + last.c * CELL + CELL / 2,
        y2: BOARD_PAD + last.r * CELL + CELL / 2,
        stroke: '#111827',
        'stroke-width': 3.5,
        'stroke-linecap': 'round',
      })
    );
  }
}

symBar.querySelectorAll('.sym-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedSym = btn.dataset.sym;
    symBar.querySelectorAll('.sym-btn').forEach((b) => b.classList.toggle('active', b === btn));
    hudSymbol.textContent = selectedSym;
  });
});

orderGroup.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    turnOrderPref = btn.dataset.order;
    orderGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    startNewGame();
  });
});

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

btnNewGame.addEventListener('click', startNewGame);
btnResultRetry.addEventListener('click', startNewGame);

startNewGame();
