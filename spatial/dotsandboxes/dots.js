/**
 * 점과 상자 메인 게임 모듈
 * 책 원본 스타일: 플레이어(파랑 B) vs AI(빨강 O), 기본 6x6 점
 */

import {
  chooseAiMove,
  countBoxSides,
  getAdjacentBoxes,
  getAllEdges,
} from './ai.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BOARD_SIZE = 420;
const BOARD_PAD = 36;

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
const hudPlayer = document.getElementById('hud-player');
const hudAi = document.getElementById('hud-ai');
const hudLeft = document.getElementById('hud-left');
const statusText = document.getElementById('status-text');
const boardSvg = document.getElementById('board-svg');

const resultModal = document.getElementById('result-modal');
const resultTag = document.getElementById('result-tag');
const resultTitle = document.getElementById('result-title');
const resultPlayer = document.getElementById('result-player');
const resultAi = document.getElementById('result-ai');
const btnResultRetry = document.getElementById('btn-result-retry');

// 상태
let turnOrderPref = 'player';
let dotCount = 6; // 기본 6x6 점 (5x5 = 25상자)
let aiDifficulty = 'normal';
let drawnEdges = new Map(); // edgeKey -> 'player' | 'ai'
let boxes = []; // [r][c] -> null | 'player' | 'ai'
let currentTurn = 'player';
let gameOver = false;
let hoverEdgeKey = null;
let lastEdgeKey = null;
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
  const boxCount = dotCount - 1;
  drawnEdges = new Map();
  boxes = Array.from({ length: boxCount }, () => new Array(boxCount).fill(null));
  currentTurn = turnOrderPref === 'random' ? (Math.random() < 0.5 ? 'player' : 'ai') : turnOrderPref;
  gameOver = false;
  hoverEdgeKey = null;
  lastEdgeKey = null;
  resultModal.classList.add('hidden');
  updateHud();
  renderBoard();
  if (currentTurn === 'ai') {
    const prefix = turnOrderPref === 'random' ? '랜덤 결과: AI 선공 / ' : '';
    statusText.textContent = `${prefix}AI 선택 중`;
    scheduleAiTurn();
  } else {
    const prefix = turnOrderPref === 'random' ? '랜덤 결과: 내 선공 / ' : '';
    statusText.textContent = `${prefix}점 사이 선 클릭 연결`;
  }
}

function getScores() {
  let player = 0;
  let ai = 0;
  const boxCount = dotCount - 1;
  for (let r = 0; r < boxCount; r++) {
    for (let c = 0; c < boxCount; c++) {
      if (boxes[r][c] === 'player') player++;
      else if (boxes[r][c] === 'ai') ai++;
    }
  }
  return { player, ai, total: boxCount * boxCount, left: boxCount * boxCount - player - ai };
}

function updateHud() {
  const s = getScores();
  hudPlayer.textContent = String(s.player);
  hudAi.textContent = String(s.ai);
  hudLeft.textContent = String(s.left);

  if (gameOver) {
    hudTurn.textContent =
      s.player > s.ai ? '플레이어 승리' : s.player < s.ai ? 'AI 승리' : '무승부';
    return;
  }

  hudTurn.textContent = currentTurn === 'player' ? '플레이어 (B)' : 'AI (O)';
}

function checkGameEnd() {
  const s = getScores();
  if (s.left > 0) return false;

  gameOver = true;
  if (s.player > s.ai) {
    resultTag.textContent = '게임 종료';
    resultTitle.textContent = '플레이어 승리';
    statusText.textContent = '플레이어 승리';
  } else if (s.player < s.ai) {
    resultTag.textContent = '게임 종료';
    resultTitle.textContent = 'AI 승리';
    statusText.textContent = 'AI 승리';
  } else {
    resultTag.textContent = '게임 종료';
    resultTitle.textContent = '무승부';
    statusText.textContent = '무승부';
  }

  resultPlayer.textContent = String(s.player);
  resultAi.textContent = String(s.ai);
  resultModal.classList.remove('hidden');
  updateHud();
  renderBoard();
  return true;
}

function applyEdge(edge, owner) {
  if (gameOver || drawnEdges.has(edge.key)) return;
  if (owner !== currentTurn) return;

  drawnEdges.set(edge.key, owner);
  lastEdgeKey = edge.key;
  hoverEdgeKey = null;

  const boxCount = dotCount - 1;
  const edgeSet = new Set(drawnEdges.keys());
  const adj = getAdjacentBoxes(edge, boxCount);
  let completed = 0;

  for (const b of adj) {
    if (boxes[b.r][b.c] === null && countBoxSides(edgeSet, b.r, b.c) === 4) {
      boxes[b.r][b.c] = owner;
      completed++;
    }
  }

  if (checkGameEnd()) return;

  if (completed > 0) {
    statusText.textContent =
      owner === 'player'
        ? `상자 ${completed}개 완성 / 한 번 더`
        : `AI 상자 ${completed}개 완성 / 연속 진행`;
  } else {
    currentTurn = owner === 'player' ? 'ai' : 'player';
    statusText.textContent = currentTurn === 'player' ? '점 사이 선 클릭 연결' : 'AI 선택 중';
  }

  updateHud();
  renderBoard();

  if (currentTurn === 'ai') {
    scheduleAiTurn();
  }
}

function scheduleAiTurn() {
  if (aiTimer !== null) clearTimeout(aiTimer);
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (gameOver || currentTurn !== 'ai') return;
    const edgeSet = new Set(drawnEdges.keys());
    const move = chooseAiMove(edgeSet, dotCount, aiDifficulty);
    if (move) {
      applyEdge(move, 'ai');
    }
  }, 320);
}

function renderBoard() {
  boardSvg.innerHTML = '';
  const boxCount = dotCount - 1;
  const step = (BOARD_SIZE - BOARD_PAD * 2) / boxCount;
  const dotRadius = dotCount >= 6 ? 5.2 : 6;
  const lineWidth = dotCount >= 6 ? 5.2 : 6.2;

  // 완성된 상자 채우기 및 B / O 이니셜
  const fontSize = Math.round(step * 0.44);
  for (let r = 0; r < boxCount; r++) {
    for (let c = 0; c < boxCount; c++) {
      const owner = boxes[r][c];
      if (!owner) continue;
      const x = BOARD_PAD + c * step;
      const y = BOARD_PAD + r * step;

      boardSvg.appendChild(
        createSvgEl('rect', {
          x: x + 2,
          y: y + 2,
          width: step - 4,
          height: step - 4,
          rx: 4,
          fill: owner === 'player' ? 'rgba(2, 132, 199, 0.12)' : 'rgba(239, 68, 68, 0.12)',
        })
      );

      const label = createSvgEl('text', {
        x: x + step / 2,
        y: y + step / 2 + fontSize * 0.35,
        'text-anchor': 'middle',
        'font-size': fontSize,
        'font-weight': 800,
        fill: owner === 'player' ? '#0284c7' : '#dc2626',
      });
      label.textContent = owner === 'player' ? 'B' : 'O';
      boardSvg.appendChild(label);
    }
  }

  let previewLineEl = null;

  // 모든 선 (가이드 선 / 그려진 선 / 호버 미리보기)
  const edges = getAllEdges(dotCount);
  for (const edge of edges) {
    const x1 = BOARD_PAD + edge.c * step;
    const y1 = BOARD_PAD + edge.r * step;
    const x2 = edge.type === 'h' ? x1 + step : x1;
    const y2 = edge.type === 'v' ? y1 + step : y1;
    const owner = drawnEdges.get(edge.key);

    if (owner) {
      boardSvg.appendChild(
        createSvgEl('line', {
          x1,
          y1,
          x2,
          y2,
          stroke: owner === 'player' ? '#0284c7' : '#ef4444',
          'stroke-width': edge.key === lastEdgeKey ? lineWidth + 1.5 : lineWidth,
          'stroke-linecap': 'round',
        })
      );
    } else {
      boardSvg.appendChild(
        createSvgEl('line', {
          x1,
          y1,
          x2,
          y2,
          stroke: '#e2e8f0',
          'stroke-width': 3.6,
          'stroke-linecap': 'round',
        })
      );
    }
  }

  // 호버 미리보기 전용 선 (DOM 재성성 없이 속성만 갱신)
  previewLineEl = createSvgEl('line', {
    stroke: '#0284c7',
    'stroke-width': lineWidth - 0.5,
    'stroke-linecap': 'round',
    'stroke-dasharray': '6 5',
    opacity: 0.72,
    visibility: 'hidden',
    'pointer-events': 'none',
  });
  boardSvg.appendChild(previewLineEl);

  // 미선택 선 클릭 영역 (호버 시 DOM 유지 -> 클릭 누락 방지)
  for (const edge of edges) {
    if (drawnEdges.has(edge.key)) continue;
    const x1 = BOARD_PAD + edge.c * step;
    const y1 = BOARD_PAD + edge.r * step;
    const x2 = edge.type === 'h' ? x1 + step : x1;
    const y2 = edge.type === 'v' ? y1 + step : y1;

    const hit = createSvgEl('line', {
      x1,
      y1,
      x2,
      y2,
      class: `edge-hit ${currentTurn === 'player' && !gameOver ? '' : 'disabled'}`,
    });
    if (currentTurn === 'player' && !gameOver) {
      hit.addEventListener('pointerenter', () => {
        hoverEdgeKey = edge.key;
        previewLineEl.setAttribute('x1', String(x1));
        previewLineEl.setAttribute('y1', String(y1));
        previewLineEl.setAttribute('x2', String(x2));
        previewLineEl.setAttribute('y2', String(y2));
        previewLineEl.setAttribute('visibility', 'visible');
      });
      hit.addEventListener('pointerleave', () => {
        if (hoverEdgeKey === edge.key) {
          hoverEdgeKey = null;
          previewLineEl.setAttribute('visibility', 'hidden');
        }
      });
      hit.addEventListener('click', (e) => {
        if (e.button !== 0) return;
        applyEdge(edge, 'player');
      });
    }
    boardSvg.appendChild(hit);
  }

  // 점 그리기
  for (let r = 0; r < dotCount; r++) {
    for (let c = 0; c < dotCount; c++) {
      boardSvg.appendChild(
        createSvgEl('circle', {
          cx: BOARD_PAD + c * step,
          cy: BOARD_PAD + r * step,
          r: dotRadius,
          fill: '#18181b',
        })
      );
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
    dotCount = parseInt(btn.dataset.size, 10);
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
