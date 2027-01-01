/**
 * 블랙홀(Black Hole) 메인 게임 모듈
 * 6줄 21개 원, 1~10 순차 배치, 마지막 빈 원 인접 파괴
 */

import { MAX_NUM, buildPyramid, chooseAiNode } from './ai.js';
import {
  getUserProfile,
  parseRoomState,
  recordMatchResult,
  subscribeRoom,
  updateRoom,
  watchAuth,
} from '../../firebase-auth.js?v=4';
import { createMpLobby, pickFirstTurnId } from '../../mp-lobby.js?v=3';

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

// 멀티플레이 상태
const urlRoomId = new URLSearchParams(window.location.search).get('room');
let mpUser = null;
let mpRoom = null;
let mpUnsub = null;
let mpRecordedKey = null;

function isMp() { return Boolean(urlRoomId); }
function myMpSide() { return mpRoom && mpUser && mpRoom.p1Id === mpUser.uid ? 'player' : 'ai'; }
function isMyMpTurn() { return Boolean(mpRoom && mpUser && mpRoom.status === 'playing' && mpRoom.phase !== 'setup' && mpRoom.turnId === mpUser.uid); }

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
  if (isMp()) {
    if (!mpRoom || !mpUser) return;
    updateRoom(urlRoomId, {
      phase: 'setup', voteP1: null, voteP2: null,
      winnerId: null,
      status: 'playing',
    });
    mpRecordedKey = null;
    return;
  }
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
  if (isMp()) {
    if (gameOver || !isMyMpTurn() || owner !== myMpSide()) return;
    const nextNodes = nodes.map((n) => ({ ...n, neighbors: [...n.neighbors] }));
    const node = nextNodes[nodeId];
    if (!node || node.owner !== null) return;
    let nextP1 = playerNext;
    let nextP2 = aiNext;
    node.owner = owner;
    if (owner === 'player') {
      node.value = nextP1++;
    } else {
      node.value = nextP2++;
    }
    const oppId = mpRoom.p1Id === mpUser.uid ? mpRoom.p2Id : mpRoom.p1Id;
    if (nextP1 > MAX_NUM && nextP2 > MAX_NUM) {
      const hole = nextNodes.find((n) => n.owner === null);
      let pLoss = 0;
      let aLoss = 0;
      if (hole) {
        hole.isBlackHole = true;
        for (const nid of hole.neighbors) {
          const adj = nextNodes[nid];
          adj.destroyed = true;
          if (adj.owner === 'player') pLoss += adj.value || 0;
          if (adj.owner === 'ai') aLoss += adj.value || 0;
        }
      }
      const winnerId = pLoss === aLoss ? 'DRAW' : pLoss < aLoss ? mpRoom.p1Id : mpRoom.p2Id;
      updateRoom(urlRoomId, {
        stateJson: JSON.stringify({
          nodes: nextNodes,
          p1Next: nextP1,
          p2Next: nextP2,
          blackHoleId: hole ? hole.id : null,
          pLoss,
          aLoss,
        }),
        status: 'finished',
        winnerId,
      });
    } else {
      updateRoom(urlRoomId, {
        stateJson: JSON.stringify({
          nodes: nextNodes,
          p1Next: nextP1,
          p2Next: nextP2,
          blackHoleId: null,
        }),
        turnId: oppId,
      });
    }
    return;
  }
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

    const canClick = !gameOver && (isMp() ? isMyMpTurn() : currentTurn === 'player') && node.owner === null;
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
        placeNumber(node.id, isMp() ? myMpSide() : 'player');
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

function initMp() {
  orderGroup.closest('.option-group').classList.add('hidden');
  diffGroup.closest('.option-group').classList.add('hidden');
  statusText.textContent = '로그인 확인 중...';

  const mpLobby = createMpLobby({
    gameTitle: '블랙홀 (Black Hole)',
    onUpdateSettings: (patch) => updateRoom(urlRoomId, patch),
    onStart: (r) => {
      const firstId = pickFirstTurnId(r);
      mpRecordedKey = null;
      updateRoom(urlRoomId, {
        phase: 'playing',
        firstTurnId: firstId,
        turnId: firstId,
        winnerId: null,
        status: 'playing',
        stateJson: JSON.stringify({ nodes: buildPyramid(), p1Next: 1, p2Next: 1, blackHoleId: null }),
      });
    },
  });

  watchAuth(async (user) => {
    if (!user) { statusText.textContent = '허브에서 로그인 후 입장 필요'; return; }
    mpUser = user;
    const prof = await getUserProfile(user.uid, true);
    if (mpUnsub) mpUnsub();
    mpUnsub = subscribeRoom(urlRoomId, (room) => {
      if (!room) { statusText.textContent = '존재하지 않는 대전 방'; return; }
      mpRoom = room;
      mpLobby.sync(room, user.uid);
      if (room.p2Id === user.uid && !room.p2Name && prof) {
        updateRoom(urlRoomId, { p2Name: prof.nickname || prof.username });
      }
      const st = parseRoomState(room);
      nodes = Array.isArray(st.nodes) && st.nodes.length > 0 ? st.nodes : buildPyramid();
      playerNext = Number(st.p1Next) || 1;
      aiNext = Number(st.p2Next) || 1;
      blackHoleId = st.blackHoleId ?? null;
      gameOver = room.status === 'finished';

      const mySide = myMpSide();
      const myNext = mySide === 'player' ? playerNext : aiNext;
      hudNext.textContent = myNext <= MAX_NUM ? String(myNext) : '완료';

      if (gameOver) {
        const pLoss = st.pLoss ?? 0;
        const aLoss = st.aLoss ?? 0;
        hudPLoss.textContent = String(pLoss);
        hudALoss.textContent = String(aLoss);
        const title = room.winnerId === 'DRAW' ? '무승부' : room.winnerId === user.uid ? '승리' : '패배';
        resultTitle.textContent = title;
        resultDetail.textContent = `손실 합 분홍 ${pLoss} : 빨강 ${aLoss} (작은 쪽 승리)`;
        statusText.textContent = `블랙홀 붕괴 완료 / ${title}`;
        hudTurn.textContent = title;
        resultBanner.classList.remove('hidden');
        if (mpRecordedKey !== `${urlRoomId}_${pLoss}_${aLoss}`) {
          mpRecordedKey = `${urlRoomId}_${pLoss}_${aLoss}`;
          recordMatchResult(user.uid, room.winnerId === 'DRAW' ? 'draw' : room.winnerId === user.uid ? 'win' : 'loss');
        }
      } else {
        hudPLoss.textContent = '-';
        hudALoss.textContent = '-';
        resultBanner.classList.add('hidden');
        const myTurn = isMyMpTurn();
        const myColor = mySide === 'player' ? '분홍' : '빨강';
        const oppName = room.p1Id === user.uid ? (room.p2Name || '상대') : (room.p1Name || '상대');
        hudTurn.textContent = myTurn ? `내 차례 (${myColor})` : `${oppName} 차례`;
        statusText.textContent = myTurn ? `빈 원 클릭하여 ${myNext} 배치` : `${oppName} 배치 대기 중...`;
      }
      renderPyramid();
    });
  });
}

if (isMp()) initMp();
else startNewGame();
