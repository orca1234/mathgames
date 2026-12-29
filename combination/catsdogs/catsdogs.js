/**
 * 고양이와 개(Cats and Dogs) 메인 UI 컨트롤러
 */
import {
  SIZE,
  canPlace,
  chooseAiMove,
  createBoard,
  getValidMoves,
} from './ai.js?v=1';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BOARD_PX = 420;
const PAD = 14;
const CELL = (BOARD_PX - PAD * 2) / SIZE;

const dom = {
  tabPlay: document.getElementById('tab-play'),
  tabRules: document.getElementById('tab-rules'),
  panelPlay: document.getElementById('panel-play'),
  panelRules: document.getElementById('panel-rules'),
  roleGroup: document.getElementById('role-group'),
  orderGroup: document.getElementById('order-group'),
  diffGroup: document.getElementById('diff-group'),
  btnNewGame: document.getElementById('btn-new-game'),
  btnRetry: document.getElementById('btn-result-retry'),
  hudTurn: document.getElementById('hud-turn'),
  hudRole: document.getElementById('hud-role'),
  hudPMoves: document.getElementById('hud-p-moves'),
  hudAMoves: document.getElementById('hud-a-moves'),
  boardSvg: document.getElementById('board-svg'),
  statusText: document.getElementById('status-text'),
  resultBanner: document.getElementById('result-banner'),
  resultTitle: document.getElementById('result-title'),
  resultDetail: document.getElementById('result-detail'),
};

let playerSpecies = 'X';
let orderMode = 'player';
let difficulty = 'normal';
let board = [];
let turn = 'player';
let gameOver = false;
let lastCell = null;
let aiTimer = null;

function el(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function clearTimer() {
  if (aiTimer !== null) {
    clearTimeout(aiTimer);
    aiTimer = null;
  }
}

function aiSpecies() {
  return playerSpecies === 'X' ? 'O' : 'X';
}

function drawMark(species, cx, cy) {
  if (species === 'X') {
    const g = el('g', { stroke: '#0369a1', 'stroke-width': 4.4, 'stroke-linecap': 'round', 'pointer-events': 'none' });
    const d = CELL * 0.28;
    g.appendChild(el('line', { x1: cx - d, y1: cy - d, x2: cx + d, y2: cy + d }));
    g.appendChild(el('line', { x1: cx + d, y1: cy - d, x2: cx - d, y2: cy + d }));
    return g;
  }
  return el('circle', {
    cx,
    cy,
    r: CELL * 0.28,
    fill: 'none',
    stroke: '#0f766e',
    'stroke-width': 4.4,
    'pointer-events': 'none',
  });
}

function renderBoard() {
  dom.boardSvg.innerHTML = '';
  const end = PAD + SIZE * CELL;

  // 칸 배경 (내 기준 금지 칸은 옅게 표시)
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const val = board[r][c];
      const blockedForPlayer = val === null && !canPlace(board, r, c, playerSpecies);
      const isLast = lastCell && lastCell.r === r && lastCell.c === c;
      let fill = '#ffffff';
      if (isLast) fill = '#fef9c3';
      else if (blockedForPlayer) fill = '#fef2f2';
      dom.boardSvg.appendChild(el('rect', {
        x: PAD + c * CELL,
        y: PAD + r * CELL,
        width: CELL,
        height: CELL,
        fill,
      }));
      if (blockedForPlayer) {
        dom.boardSvg.appendChild(el('circle', {
          cx: PAD + c * CELL + CELL / 2,
          cy: PAD + r * CELL + CELL / 2,
          r: 2.5,
          fill: '#fca5a5',
          'pointer-events': 'none',
        }));
      }
    }
  }

  // 격자 선
  const grid = el('g', { stroke: '#94a3b8', 'stroke-width': 1.5 });
  for (let i = 0; i <= SIZE; i++) {
    const pos = PAD + i * CELL;
    grid.appendChild(el('line', { x1: pos, y1: PAD, x2: pos, y2: end }));
    grid.appendChild(el('line', { x1: PAD, y1: pos, x2: end, y2: pos }));
  }
  dom.boardSvg.appendChild(grid);

  const active = !gameOver && turn === 'player';

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const val = board[r][c];
      if (val) {
        dom.boardSvg.appendChild(drawMark(val, PAD + c * CELL + CELL / 2, PAD + r * CELL + CELL / 2));
        continue;
      }

      const clickable = active && canPlace(board, r, c, playerSpecies);
      const hit = el('rect', {
        x: PAD + c * CELL,
        y: PAD + r * CELL,
        width: CELL,
        height: CELL,
        class: `cell-hit ${clickable ? 'hoverable' : 'disabled'}`,
      });
      if (clickable) {
        hit.addEventListener('click', (e) => {
          if (e.button !== 0) return;
          executeMove(r, c, playerSpecies, 'player');
        });
      }
      dom.boardSvg.appendChild(hit);
    }
  }
}

function render() {
  const pMoves = getValidMoves(board, playerSpecies).length;
  const aMoves = getValidMoves(board, aiSpecies()).length;
  dom.hudPMoves.textContent = String(pMoves);
  dom.hudAMoves.textContent = String(aMoves);
  dom.hudRole.textContent = playerSpecies === 'X' ? '고양이 (X)' : '개 (O)';
  dom.hudRole.className = `hud-value ${playerSpecies === 'X' ? 'accent-blue' : 'accent-teal'}`;
  dom.hudTurn.textContent = gameOver ? '게임 종료' : turn === 'player' ? '플레이어' : 'AI';
  renderBoard();
}

function finishGame(winner) {
  clearTimer();
  gameOver = true;
  dom.resultTitle.textContent = winner === 'player' ? '플레이어 승리' : 'AI 승리';
  dom.resultDetail.textContent = winner === 'player' ? 'AI 배치 가능 칸 없음' : '내 배치 가능 칸 없음';
  dom.statusText.textContent = dom.resultTitle.textContent;
  dom.resultBanner.classList.remove('hidden');
  render();
}

function executeMove(r, c, species, actor) {
  board[r][c] = species;
  lastCell = { r, c };

  const next = actor === 'player' ? 'ai' : 'player';
  const nextSpecies = next === 'player' ? playerSpecies : aiSpecies();
  if (getValidMoves(board, nextSpecies).length === 0) {
    finishGame(actor);
    return;
  }

  turn = next;
  dom.statusText.textContent = turn === 'player' ? '빈 칸 클릭하여 배치' : 'AI 배치 중';
  render();
  if (turn === 'ai') scheduleAi();
}

function scheduleAi() {
  clearTimer();
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (gameOver || turn !== 'ai') return;
    const mv = chooseAiMove(board, aiSpecies(), difficulty);
    if (!mv) {
      finishGame('player');
      return;
    }
    executeMove(mv.r, mv.c, aiSpecies(), 'ai');
  }, 340);
}

function startNewGame() {
  clearTimer();
  board = createBoard();
  gameOver = false;
  lastCell = null;
  dom.resultBanner.classList.add('hidden');
  turn = orderMode === 'random' ? (Math.random() < 0.5 ? 'player' : 'ai') : orderMode;
  dom.statusText.textContent = turn === 'player' ? '빈 칸 클릭하여 배치' : 'AI 배치 중';
  render();
  if (turn === 'ai') scheduleAi();
}

dom.roleGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.seg-btn');
  if (!btn) return;
  playerSpecies = btn.dataset.role;
  dom.roleGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
  startNewGame();
});

dom.orderGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.seg-btn');
  if (!btn) return;
  orderMode = btn.dataset.order;
  dom.orderGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
  startNewGame();
});

dom.diffGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.seg-btn');
  if (!btn) return;
  difficulty = btn.dataset.diff;
  dom.diffGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
  startNewGame();
});

dom.btnNewGame.addEventListener('click', startNewGame);
dom.btnRetry.addEventListener('click', startNewGame);

dom.tabPlay.addEventListener('click', () => {
  dom.tabPlay.classList.add('active');
  dom.tabRules.classList.remove('active');
  dom.panelPlay.classList.remove('hidden');
  dom.panelRules.classList.add('hidden');
});

dom.tabRules.addEventListener('click', () => {
  dom.tabRules.classList.add('active');
  dom.tabPlay.classList.remove('active');
  dom.panelRules.classList.remove('hidden');
  dom.panelPlay.classList.add('hidden');
});

startNewGame();
