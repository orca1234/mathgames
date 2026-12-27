/**
 * 수연(Sequencium) 메인 게임 모듈
 * 책 원본 규칙: 6x6 기본 / 7x7 중앙 막힘 / 8x8, 빨강 vs 갈색
 */

import {
  chooseAiMove,
  getAllMoves,
  getEmptyNeighbors,
  getMaxValue,
} from './ai.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BOARD_SIZE = 420;
const BOARD_PAD = 12;

// DOM 요소
const tabPlay = document.getElementById('tab-play');
const tabRules = document.getElementById('tab-rules');
const panelPlay = document.getElementById('panel-play');
const panelRules = document.getElementById('panel-rules');

const orderGroup = document.getElementById('order-group');
const sizeGroup = document.getElementById('size-group');
const diffGroup = document.getElementById('diff-group');
const btnNewGame = document.getElementById('btn-new-game');

const hudTurn = document.getElementById('hud-turn');
const hudPlayerMax = document.getElementById('hud-player-max');
const hudAiMax = document.getElementById('hud-ai-max');
const hudEmpty = document.getElementById('hud-empty');
const statusText = document.getElementById('status-text');
const boardSvg = document.getElementById('board-svg');

const resultBanner = document.getElementById('result-banner');
const resultTitle = document.getElementById('result-title');
const resultDetail = document.getElementById('result-detail');
const btnResultRetry = document.getElementById('btn-result-retry');

// 상태
let turnOrderPref = 'player';
let gridSize = 6;
let aiDifficulty = 'normal';
let board = [];
let links = []; // { fromR, fromC, toR, toC, owner }
let currentTurn = 'player';
let selectedCell = null; // { r, c }
let gameOver = false;
let aiTimer = null;

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function startNewGame() {
  if (aiTimer !== null) {
    clearTimeout(aiTimer);
    aiTimer = null;
  }

  board = Array.from({ length: gridSize }, () => new Array(gridSize).fill(null));
  links = [];

  // 7x7 중앙 칸 막기 (책 규칙)
  if (gridSize === 7) {
    board[3][3] = { owner: null, value: 0, blocked: true };
  }

  // 시작 배치: 빨강(좌상단 1-2-3), 갈색(우하단 1-2-3)
  const pCoords = [
    [0, 0, 1],
    [1, 1, 2],
    [2, 2, 3],
  ];
  for (const [r, c, v] of pCoords) {
    board[r][c] = { owner: 'player', value: v, blocked: false };
  }
  links.push({ fromR: 0, fromC: 0, toR: 1, toC: 1, owner: 'player' });
  links.push({ fromR: 1, fromC: 1, toR: 2, toC: 2, owner: 'player' });

  const last = gridSize - 1;
  const aCoords = [
    [last, last, 1],
    [last - 1, last - 1, 2],
    [last - 2, last - 2, 3],
  ];
  for (const [r, c, v] of aCoords) {
    board[r][c] = { owner: 'ai', value: v, blocked: false };
  }
  links.push({ fromR: last, fromC: last, toR: last - 1, toC: last - 1, owner: 'ai' });
  links.push({ fromR: last - 1, fromC: last - 1, toR: last - 2, toC: last - 2, owner: 'ai' });

  currentTurn = turnOrderPref === 'random' ? (Math.random() < 0.5 ? 'player' : 'ai') : turnOrderPref;
  selectedCell = currentTurn === 'player' ? { r: 2, c: 2 } : null;
  gameOver = false;
  resultBanner.classList.add('hidden');
  updateHud();
  renderBoard();
  if (currentTurn === 'ai') {
    const prefix = turnOrderPref === 'random' ? '랜덤 결과: AI 선공 / ' : '';
    statusText.textContent = `${prefix}AI 선택 중`;
    scheduleAiTurn();
  } else {
    const prefix = turnOrderPref === 'random' ? '랜덤 결과: 내 선공 / ' : '';
    statusText.textContent = `${prefix}빨강 숫자 선택 후 인접 빈 칸 클릭`;
  }
}

function countEmptyCells() {
  let empty = 0;
  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      if (board[r][c] === null) empty++;
    }
  }
  return empty;
}

function updateHud() {
  const pMax = getMaxValue(board, gridSize, 'player');
  const aMax = getMaxValue(board, gridSize, 'ai');
  hudPlayerMax.textContent = String(pMax);
  hudAiMax.textContent = String(aMax);
  hudEmpty.textContent = String(countEmptyCells());

  if (gameOver) {
    hudTurn.textContent =
      pMax > aMax ? '플레이어 승리' : pMax < aMax ? 'AI 승리' : '무승부';
    return;
  }

  hudTurn.textContent = currentTurn === 'player' ? '플레이어 (빨강)' : 'AI (갈색)';
}

function finishGame() {
  gameOver = true;
  selectedCell = null;
  const pMax = getMaxValue(board, gridSize, 'player');
  const aMax = getMaxValue(board, gridSize, 'ai');

  if (pMax > aMax) {
    resultTitle.textContent = '플레이어 승리';
    statusText.textContent = '종료 / 최고 숫자 강조 확인';
  } else if (pMax < aMax) {
    resultTitle.textContent = 'AI 승리';
    statusText.textContent = '종료 / 최고 숫자 강조 확인';
  } else {
    resultTitle.textContent = '무승부';
    statusText.textContent = '종료 / 최고 숫자 강조 확인';
  }

  resultDetail.textContent = `빨강 ${pMax} : 갈색 ${aMax}`;
  resultBanner.classList.remove('hidden');
  updateHud();
  renderBoard();
}

function advanceTurn() {
  const pMoves = getAllMoves(board, gridSize, 'player');
  const aMoves = getAllMoves(board, gridSize, 'ai');

  if (pMoves.length === 0 && aMoves.length === 0) {
    finishGame();
    return;
  }

  if (currentTurn === 'player') {
    if (aMoves.length > 0) {
      currentTurn = 'ai';
      selectedCell = null;
      statusText.textContent = 'AI 선택 중';
      updateHud();
      renderBoard();
      scheduleAiTurn();
    } else {
      statusText.textContent = 'AI 이동 불가 / 계속 진행';
      updateHud();
      renderBoard();
    }
  } else {
    if (pMoves.length > 0) {
      currentTurn = 'player';
      statusText.textContent = '빨강 숫자 선택 후 인접 빈 칸 클릭';
      updateHud();
      renderBoard();
    } else {
      statusText.textContent = '플레이어 이동 불가 / AI 계속 진행';
      updateHud();
      renderBoard();
      scheduleAiTurn();
    }
  }
}

function placeMove(move, owner) {
  if (gameOver || owner !== currentTurn) return;
  if (board[move.toR][move.toC] !== null) return;

  board[move.toR][move.toC] = { owner, value: move.nextValue, blocked: false };
  links.push({
    fromR: move.fromR,
    fromC: move.fromC,
    toR: move.toR,
    toC: move.toC,
    owner,
  });
  selectedCell = owner === 'player' ? { r: move.toR, c: move.toC } : null;
  advanceTurn();
}

function scheduleAiTurn() {
  if (aiTimer !== null) clearTimeout(aiTimer);
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (gameOver || currentTurn !== 'ai') return;
    const move = chooseAiMove(board, gridSize, 'ai', aiDifficulty);
    if (move) {
      placeMove(move, 'ai');
    } else {
      advanceTurn();
    }
  }, 340);
}

function handleCellClick(r, c) {
  if (gameOver || currentTurn !== 'player') return;
  const cell = board[r][c];

  // 내 숫자 선택
  if (cell && !cell.blocked && cell.owner === 'player') {
    const neigh = getEmptyNeighbors(board, gridSize, r, c);
    if (neigh.length === 0) {
      statusText.textContent = '주변 빈 칸 없음 / 다른 숫자 선택';
      return;
    }
    selectedCell = { r, c };
    statusText.textContent = `${cell.value} 선택 / 인접 빈 칸에 ${cell.value + 1} 배치`;
    renderBoard();
    return;
  }

  // 빈 칸 배치
  if (cell === null && selectedCell) {
    const dr = Math.abs(r - selectedCell.r);
    const dc = Math.abs(c - selectedCell.c);
    if (dr <= 1 && dc <= 1 && (dr + dc > 0)) {
      const origin = board[selectedCell.r][selectedCell.c];
      if (origin && origin.owner === 'player') {
        placeMove(
          {
            fromR: selectedCell.r,
            fromC: selectedCell.c,
            toR: r,
            toC: c,
            nextValue: origin.value + 1,
          },
          'player'
        );
      }
    }
  }
}

function renderBoard() {
  boardSvg.innerHTML = '';
  const step = (BOARD_SIZE - BOARD_PAD * 2) / gridSize;
  const end = BOARD_PAD + gridSize * step;
  const fontSize = Math.round(step * 0.44);

  const pMax = getMaxValue(board, gridSize, 'player');
  const aMax = getMaxValue(board, gridSize, 'ai');

  // 유효 인접 빈 칸 계산
  const validTargets = new Set();
  if (!gameOver && currentTurn === 'player' && selectedCell) {
    const sc = board[selectedCell.r][selectedCell.c];
    if (sc && sc.owner === 'player') {
      for (const n of getEmptyNeighbors(board, gridSize, selectedCell.r, selectedCell.c)) {
        validTargets.add(`${n.r},${n.c}`);
      }
    }
  }

  // 칸 배경 (막힌 칸 / 선택 칸 / 배치 가능 칸)
  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      const x = BOARD_PAD + c * step;
      const y = BOARD_PAD + r * step;
      const cell = board[r][c];
      const isSelected = selectedCell && selectedCell.r === r && selectedCell.c === c && currentTurn === 'player' && !gameOver;
      const isTarget = validTargets.has(`${r},${c}`);

      if (cell && cell.blocked) {
        boardSvg.appendChild(createSvgEl('rect', { x, y, width: step, height: step, fill: '#1f2937' }));
      } else if (isSelected) {
        boardSvg.appendChild(createSvgEl('rect', { x: x + 2, y: y + 2, width: step - 4, height: step - 4, rx: 6, fill: 'rgba(220, 38, 38, 0.14)' }));
      } else if (isTarget) {
        boardSvg.appendChild(
          createSvgEl('rect', {
            x: x + 3,
            y: y + 3,
            width: step - 6,
            height: step - 6,
            rx: 6,
            fill: 'rgba(220, 38, 38, 0.08)',
            stroke: 'rgba(220, 38, 38, 0.48)',
            'stroke-width': 1.5,
            'stroke-dasharray': '4 3',
          })
        );
      }
    }
  }

  // 격자 선
  const gridG = createSvgEl('g', { stroke: '#94a3b8', 'stroke-width': '1.6' });
  for (let i = 0; i <= gridSize; i++) {
    const pos = BOARD_PAD + i * step;
    gridG.appendChild(createSvgEl('line', { x1: pos, y1: BOARD_PAD, x2: pos, y2: end }));
    gridG.appendChild(createSvgEl('line', { x1: BOARD_PAD, y1: pos, x2: end, y2: pos }));
  }
  boardSvg.appendChild(gridG);

  // 연결 선 (대각선 교차 허용)
  for (const link of links) {
    const x1 = BOARD_PAD + link.fromC * step + step / 2;
    const y1 = BOARD_PAD + link.fromR * step + step / 2;
    const x2 = BOARD_PAD + link.toC * step + step / 2;
    const y2 = BOARD_PAD + link.toR * step + step / 2;
    boardSvg.appendChild(
      createSvgEl('line', {
        x1,
        y1,
        x2,
        y2,
        stroke: link.owner === 'player' ? 'rgba(220, 38, 38, 0.48)' : 'rgba(120, 53, 15, 0.48)',
        'stroke-width': 2.2,
        'stroke-linecap': 'round',
        opacity: gameOver ? 0.22 : 1,
      })
    );
  }

  // 숫자 및 종료 시 최고 숫자 원형 강조
  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      const cell = board[r][c];
      if (!cell || cell.blocked) continue;
      const cx = BOARD_PAD + c * step + step / 2;
      const cy = BOARD_PAD + r * step + step / 2;
      const isPlayer = cell.owner === 'player';
      const isBest = (isPlayer && cell.value === pMax) || (!isPlayer && cell.value === aMax);

      // 종료 시 최고 숫자 굵은 원 + 펄스 강조 (나머지 은은하게)
      if (gameOver && isBest) {
        boardSvg.appendChild(
          createSvgEl('circle', {
            cx,
            cy,
            r: step * 0.44,
            fill: 'none',
            stroke: isPlayer ? '#dc2626' : '#78350f',
            'stroke-width': 2,
            class: 'winner-ring',
          })
        );
        boardSvg.appendChild(
          createSvgEl('circle', {
            cx,
            cy,
            r: step * 0.39,
            fill: isPlayer ? 'rgba(220, 38, 38, 0.14)' : 'rgba(120, 53, 15, 0.16)',
            stroke: isPlayer ? '#dc2626' : '#78350f',
            'stroke-width': 3.2,
          })
        );
      }

      const txt = createSvgEl('text', {
        x: cx,
        y: cy + fontSize * 0.35,
        'text-anchor': 'middle',
        'font-size': gameOver && isBest ? Math.round(fontSize * 1.1) : fontSize,
        'font-weight': 800,
        fill: isPlayer ? '#dc2626' : '#78350f',
        opacity: gameOver && !isBest ? 0.28 : 1,
      });
      txt.textContent = String(cell.value);
      boardSvg.appendChild(txt);
    }
  }

  // 클릭 영역 (DOM 재성성 없는 안정 클릭)
  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      const cell = board[r][c];
      const interactive =
        !gameOver &&
        currentTurn === 'player' &&
        ((cell && !cell.blocked && cell.owner === 'player') || validTargets.has(`${r},${c}`));

      const hit = createSvgEl('rect', {
        x: BOARD_PAD + c * step,
        y: BOARD_PAD + r * step,
        width: step,
        height: step,
        class: `cell-hit ${interactive ? '' : 'disabled'}`,
      });
      if (interactive) {
        hit.addEventListener('click', (e) => {
          if (e.button !== 0) return;
          handleCellClick(r, c);
        });
      }
      boardSvg.appendChild(hit);
    }
  }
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

orderGroup.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    turnOrderPref = btn.dataset.order;
    orderGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    startNewGame();
  });
});

sizeGroup.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    gridSize = parseInt(btn.dataset.size, 10);
    sizeGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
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
