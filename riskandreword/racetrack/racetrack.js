/**
 * 경주로(Racetrack) 메인 UI 컨트롤러
 */
import {
  COLS,
  INNER_POLY,
  OUTER_POLY,
  ROWS,
  START_X,
  chooseAiMove,
  getCandidateMoves,
  isFinishCrossed,
} from './ai.js?v=1';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SCALE = 25;

const dom = {
  tabPlay: document.getElementById('tab-play'),
  tabRules: document.getElementById('tab-rules'),
  panelPlay: document.getElementById('panel-play'),
  panelRules: document.getElementById('panel-rules'),
  diffGroup: document.getElementById('diff-group'),
  btnNewGame: document.getElementById('btn-new-game'),
  btnRetry: document.getElementById('btn-result-retry'),
  hudTurn: document.getElementById('hud-turn'),
  hudPVel: document.getElementById('hud-p-vel'),
  hudAVel: document.getElementById('hud-a-vel'),
  hudTurns: document.getElementById('hud-turns'),
  trackSvg: document.getElementById('track-svg'),
  statusText: document.getElementById('status-text'),
  resultBanner: document.getElementById('result-banner'),
  resultTitle: document.getElementById('result-title'),
  resultDetail: document.getElementById('result-detail'),
};

let difficulty = 'normal';
let playerCar = null;
let aiCar = null;
let crashes = [];
let turn = 'player';
let turnCount = 0;
let gameOver = false;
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

function polyPath(poly) {
  return poly.map(([x, y]) => `${x * SCALE},${y * SCALE}`).join(' ');
}

function drawTrail(trail, color) {
  if (trail.length >= 2) {
    dom.trackSvg.appendChild(el('polyline', {
      points: trail.map((p) => `${p.x * SCALE},${p.y * SCALE}`).join(' '),
      fill: 'none',
      stroke: color,
      'stroke-width': 2.5,
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round',
      'pointer-events': 'none',
    }));
  }
  for (let i = 0; i < trail.length - 1; i++) {
    const p = trail[i];
    dom.trackSvg.appendChild(el('circle', {
      cx: p.x * SCALE,
      cy: p.y * SCALE,
      r: 3,
      fill: color,
      opacity: 0.75,
      'pointer-events': 'none',
    }));
  }
}

function renderTrack() {
  dom.trackSvg.innerHTML = '';

  // 모눈종이 격자
  const grid = el('g', { stroke: '#e2e8f0', 'stroke-width': 0.8 });
  for (let x = 0; x <= COLS; x++) {
    grid.appendChild(el('line', { x1: x * SCALE, y1: 0, x2: x * SCALE, y2: ROWS * SCALE }));
  }
  for (let y = 0; y <= ROWS; y++) {
    grid.appendChild(el('line', { x1: 0, y1: y * SCALE, x2: COLS * SCALE, y2: y * SCALE }));
  }
  dom.trackSvg.appendChild(grid);

  // 트랙 외곽/내곽 (책 원본 구불구불한 사각 루프)
  dom.trackSvg.appendChild(el('polygon', {
    points: polyPath(OUTER_POLY),
    fill: 'rgba(226, 232, 240, 0.35)',
    stroke: '#1e293b',
    'stroke-width': 2.8,
    'stroke-linejoin': 'round',
  }));
  dom.trackSvg.appendChild(el('polygon', {
    points: polyPath(INNER_POLY),
    fill: '#ffffff',
    stroke: '#1e293b',
    'stroke-width': 2.6,
    'stroke-linejoin': 'round',
  }));

  // START / FINISH 선
  dom.trackSvg.appendChild(el('line', {
    x1: START_X * SCALE,
    y1: 1.0 * SCALE,
    x2: START_X * SCALE,
    y2: 5.5 * SCALE,
    stroke: '#111827',
    'stroke-width': 3,
  }));
  const startLabel = el('text', {
    x: START_X * SCALE,
    y: 18,
    'text-anchor': 'middle',
    'font-size': 11,
    'font-weight': 800,
    fill: '#111827',
  });
  startLabel.textContent = 'START';
  dom.trackSvg.appendChild(startLabel);

  // 이동 궤적
  drawTrail(playerCar.trail, '#15803d');
  drawTrail(aiCar.trail, '#b45309');

  // 충돌 X 표시
  for (const cr of crashes) {
    const cx = cr.x * SCALE;
    const cy = cr.y * SCALE;
    const col = cr.who === 'player' ? '#15803d' : '#b45309';
    dom.trackSvg.appendChild(el('line', { x1: cx - 5, y1: cy - 5, x2: cx + 5, y2: cy + 5, stroke: col, 'stroke-width': 2.4 }));
    dom.trackSvg.appendChild(el('line', { x1: cx + 5, y1: cy - 5, x2: cx - 5, y2: cy + 5, stroke: col, 'stroke-width': 2.4 }));
  }

  // 플레이어 이동 가능 9개 점
  if (!gameOver && turn === 'player' && playerCar.skip === 0) {
    const moves = getCandidateMoves(playerCar, aiCar);
    for (const m of moves) {
      dom.trackSvg.appendChild(el('line', {
        x1: playerCar.x * SCALE,
        y1: playerCar.y * SCALE,
        x2: m.x * SCALE,
        y2: m.y * SCALE,
        stroke: m.crashed ? '#f87171' : '#16a34a',
        'stroke-width': 1.2,
        'stroke-dasharray': '3 3',
        opacity: 0.7,
        'pointer-events': 'none',
      }));
      const dot = el('circle', {
        cx: m.x * SCALE,
        cy: m.y * SCALE,
        r: 5.5,
        fill: m.crashed ? '#fecaca' : '#22c55e',
        stroke: m.crashed ? '#dc2626' : '#14532d',
        'stroke-width': 1.8,
        class: 'move-dot',
      });
      dot.addEventListener('click', () => applyCarMove('player', m));
      dom.trackSvg.appendChild(dot);
    }
  }

  // 현재 자동차 위치
  dom.trackSvg.appendChild(el('circle', {
    cx: playerCar.x * SCALE,
    cy: playerCar.y * SCALE,
    r: 6.5,
    fill: '#15803d',
    stroke: '#ffffff',
    'stroke-width': 2,
    'pointer-events': 'none',
  }));
  dom.trackSvg.appendChild(el('circle', {
    cx: aiCar.x * SCALE,
    cy: aiCar.y * SCALE,
    r: 6.5,
    fill: '#b45309',
    stroke: '#ffffff',
    'stroke-width': 2,
    'pointer-events': 'none',
  }));
}

function render() {
  dom.hudPVel.textContent = `(${playerCar.vx}, ${playerCar.vy})`;
  dom.hudAVel.textContent = `(${aiCar.vx}, ${aiCar.vy})`;
  dom.hudTurns.textContent = String(turnCount);
  dom.hudTurn.textContent = gameOver ? '게임 종료' : turn === 'player' ? '플레이어 (초록)' : 'AI (갈색)';
  renderTrack();
}

function finishGame(winner, detail) {
  clearTimer();
  gameOver = true;
  dom.resultTitle.textContent = winner === 'player' ? '플레이어 승리' : 'AI 승리';
  dom.resultDetail.textContent = detail;
  dom.statusText.textContent = dom.resultTitle.textContent;
  dom.resultBanner.classList.remove('hidden');
  render();
}

function applyCarMove(who, mv) {
  const car = who === 'player' ? playerCar : aiCar;
  if (who === 'player') turnCount += 1;

  if (mv.crashed) {
    crashes.push({ x: mv.hit.x, y: mv.hit.y, who });
    car.x = mv.restart.x;
    car.y = mv.restart.y;
    car.vx = 0;
    car.vy = 0;
    car.skip = 2;
    car.trail.push({ x: car.x, y: car.y });
    dom.statusText.textContent = `${who === 'player' ? '내' : 'AI'} 차량 충돌! 2턴 휴식`;
  } else {
    const fin = isFinishCrossed(car, mv.x, mv.y, car.progress);
    car.progress = fin.nextProgress;
    car.x = mv.x;
    car.y = mv.y;
    car.vx = mv.vx;
    car.vy = mv.vy;
    car.trail.push({ x: car.x, y: car.y });

    if (fin.finished) {
      finishGame(who, `${turnCount}턴 완주`);
      return;
    }
  }

  nextTurn(who === 'player' ? 'ai' : 'player');
}

function nextTurn(who) {
  turn = who;
  render();

  const car = who === 'player' ? playerCar : aiCar;
  if (car.skip > 0) {
    car.skip -= 1;
    dom.statusText.textContent = `${who === 'player' ? '내' : 'AI'} 차량 충돌 휴식 (남은 ${car.skip}턴)`;
    aiTimer = setTimeout(() => {
      if (gameOver) return;
      nextTurn(who === 'player' ? 'ai' : 'player');
    }, 520);
    return;
  }

  if (who === 'ai') {
    dom.statusText.textContent = 'AI 주행 중';
    aiTimer = setTimeout(() => {
      aiTimer = null;
      if (gameOver || turn !== 'ai') return;
      const mv = chooseAiMove(aiCar, playerCar, difficulty);
      if (mv) applyCarMove('ai', mv);
    }, 420);
  } else {
    dom.statusText.textContent = '초록 점 클릭하여 이동';
  }
}

function startNewGame() {
  clearTimer();
  playerCar = { x: START_X, y: 3, vx: 0, vy: 0, skip: 0, progress: 0, trail: [{ x: START_X, y: 3 }] };
  aiCar = { x: START_X, y: 4, vx: 0, vy: 0, skip: 0, progress: 0, trail: [{ x: START_X, y: 4 }] };
  crashes = [];
  turn = 'player';
  turnCount = 0;
  gameOver = false;
  dom.resultBanner.classList.add('hidden');
  dom.statusText.textContent = '초록 점 클릭하여 시계 방향 출발';
  render();
}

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
