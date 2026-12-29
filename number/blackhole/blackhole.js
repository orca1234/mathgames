/**
 * 블랙홀(Black Hole) 메인 게임 모듈
 * 6줄 21개 원, 1~10 순차 배치, 마지막 빈 원 인접 파괴
 */

import { MAX_NUM, buildPyramid, chooseAiNode } from './ai.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const tabPlay = document.getElementById('tab-play');
const tabRules = document.getElementById('tab-rules');
const panelPlay = document.getElementById('panel-play');
const panelRules = document.getElementById('panel-rules');

const orderGroup = document.getElementById('order-group');
const diffGroup = document.getElementById('diff-group');
const btnNewGame = document.getElementById('btn-new-game');

const hudTurn = document.getElementById('hud-turn');
const hudNext = document.getElementById('hud-next');
const hudPLoss = document.getElementById('hud-p-loss');
const hudALoss = document.getElementById('hud-a-loss');
const statusText = document.getElementById('status-text');
const pyramidSvg = document.getElementById('pyramid-svg');

const resultBanner = document.getElementById('result-banner');
const resultTitle = document.getElementById('result-title');
const resultDetail = document.getElementById('result-detail');
const btnResultRetry = document.getElementById('btn-result-retry');

let turnOrderPref = 'player'; // 'player' | 'ai' | 'random'
let aiDifficulty = 'normal';
let nodes = [];
let currentTurn = 'player';
let playerNext = 1;
let aiNext = 1;
let gameOver = false;
let aiTimer = null;
let blackHoleId = null;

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

function startNewGame() {
  clearTimer();
  nodes = buildPyramid();
  if (turnOrderPref === 'random') {
    currentTurn = Math.random() < 0.5 ? 'player' : 'ai';
  } else {
    currentTurn = turnOrderPref;
  }
  playerNext = 1;
  aiNext = 1;
  gameOver = false;
  blackHoleId = null;

  hudPLoss.textContent = '-';
  hudALoss.textContent = '-';
  resultBanner.classList.add('hidden');
  updateHud();
  renderPyramid();

  if (currentTurn === 'ai') {
    const prefix = turnOrderPref === 'random' ? '랜덤 결과: AI 선공 / ' : '';
    statusText.textContent = `${prefix}AI가 ${aiNext} 배치 중`;
    aiTimer = setTimeout(() => {
      aiTimer = null;
      if (gameOver) return;
      const pickId = chooseAiNode(nodes, aiNext, aiDifficulty);
      if (pickId !== null) placeNumber(pickId, 'ai');
    }, 420);
  } else {
    const prefix = turnOrderPref === 'random' ? '랜덤 결과: 내 선공 / ' : '';
    statusText.textContent = `${prefix}빈 원 클릭하여 1 배치`;
  }
}

function updateHud() {
  if (gameOver) {
    hudTurn.textContent = resultTitle.textContent;
    hudNext.textContent = '종료';
    return;
  }

  hudTurn.textContent = currentTurn === 'player' ? '플레이어 (분홍)' : 'AI (빨강)';
  hudNext.textContent = currentTurn === 'player' ? String(playerNext) : String(aiNext);
}

function triggerBlackHole() {
  const hole = nodes.find((n) => n.owner === null);
  if (!hole) return;

  hole.isBlackHole = true;
  blackHoleId = hole.id;

  let pLoss = 0;
  let aLoss = 0;
  for (const nid of hole.neighbors) {
    const adj = nodes[nid];
    if (adj.owner === 'player') {
      adj.destroyed = true;
      pLoss += adj.value || 0;
    } else if (adj.owner === 'ai') {
      adj.destroyed = true;
      aLoss += adj.value || 0;
    }
  }

  gameOver = true;
  hudPLoss.textContent = `${pLoss}`;
  hudALoss.textContent = `${aLoss}`;

  if (pLoss < aLoss) {
    resultTitle.textContent = '플레이어 승리';
  } else if (pLoss > aLoss) {
    resultTitle.textContent = 'AI 승리';
  } else {
    resultTitle.textContent = '무승부';
  }

  resultDetail.textContent = `손실 합 분홍 ${pLoss} : 빨강 ${aLoss} (작은 쪽 승리)`;
  statusText.textContent = `블랙홀 붕괴 완료 / ${resultDetail.textContent}`;
  resultBanner.classList.remove('hidden');
  updateHud();
  renderPyramid();
}

function placeNumber(nodeId, owner) {
  if (gameOver || owner !== currentTurn) return;
  const node = nodes[nodeId];
  if (!node || node.owner !== null) return;

  node.owner = owner;
  if (owner === 'player') {
    node.value = playerNext++;
  } else {
    node.value = aiNext++;
  }

  if (playerNext > MAX_NUM && aiNext > MAX_NUM) {
    triggerBlackHole();
    return;
  }

  currentTurn = owner === 'player' ? 'ai' : 'player';
  updateHud();
  renderPyramid();

  if (currentTurn === 'ai') {
    statusText.textContent = `AI가 ${aiNext} 배치 중`;
    aiTimer = setTimeout(() => {
      aiTimer = null;
      if (gameOver) return;
      const pickId = chooseAiNode(nodes, aiNext, aiDifficulty);
      if (pickId !== null) {
        placeNumber(pickId, 'ai');
      }
    }, 380);
  } else {
    statusText.textContent = `빈 원 클릭하여 ${playerNext} 배치`;
  }
}

function renderPyramid() {
  pyramidSvg.innerHTML = '';

  // 블랙홀 흡수 선 (종료 시)
  if (blackHoleId !== null) {
    const hole = nodes[blackHoleId];
    for (const nid of hole.neighbors) {
      const adj = nodes[nid];
      pyramidSvg.appendChild(
        createSvgEl('line', {
          x1: hole.x,
          y1: hole.y,
          x2: adj.x,
          y2: adj.y,
          stroke: '#0f172a',
          'stroke-width': 3.2,
          'stroke-linecap': 'round',
          opacity: 0.6,
        })
      );
    }
  }

  // 피라미드 원 렌더링
  for (const node of nodes) {
    let fill = '#ffffff';
    let stroke = '#475569';
    let strokeWidth = 2;

    if (node.isBlackHole) {
      fill = '#0f172a';
      stroke = '#020617';
      strokeWidth = 3;
    } else if (node.destroyed) {
      fill = node.owner === 'player' ? 'rgba(219, 39, 119, 0.25)' : 'rgba(220, 38, 38, 0.25)';
      stroke = '#0f172a';
      strokeWidth = 2.4;
    } else if (node.owner === 'player') {
      fill = 'rgba(219, 39, 119, 0.1)';
      stroke = '#db2777';
      strokeWidth = 2.2;
    } else if (node.owner === 'ai') {
      fill = 'rgba(220, 38, 38, 0.1)';
      stroke = '#dc2626';
      strokeWidth = 2.2;
    }

    const canClick = !gameOver && currentTurn === 'player' && node.owner === null;
    const circle = createSvgEl('circle', {
      cx: node.x,
      cy: node.y,
      r: node.r,
      fill,
      stroke,
      'stroke-width': strokeWidth,
      class: `node-circle ${canClick ? '' : 'disabled'}`,
    });

    if (canClick) {
      circle.addEventListener('click', (e) => {
        if (e.button !== 0) return;
        placeNumber(node.id, 'player');
      });
    }
    pyramidSvg.appendChild(circle);

    // 숫자 또는 블랙홀 표시
    if (node.isBlackHole) {
      pyramidSvg.appendChild(
        createSvgEl('circle', { cx: node.x, cy: node.y, r: 9, fill: '#334155', 'pointer-events': 'none' })
      );
    } else if (node.value !== null) {
      const txt = createSvgEl('text', {
        x: node.x,
        y: node.y + 8,
        'text-anchor': 'middle',
        'font-size': 21,
        'font-weight': 800,
        fill: node.owner === 'player' ? '#be185d' : '#b91c1c',
        opacity: node.destroyed ? 0.65 : 1,
        'pointer-events': 'none',
      });
      txt.textContent = String(node.value);
      pyramidSvg.appendChild(txt);
    }
  }
}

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

diffGroup.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    aiDifficulty = btn.dataset.diff;
    diffGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    startNewGame();
  });
});

btnNewGame.addEventListener('click', startNewGame);
btnResultRetry.addEventListener('click', startNewGame);

startNewGame();
