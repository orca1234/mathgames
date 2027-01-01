/**
 * 포도송이(Bunch of Grapes) 메인 게임 모듈
 * 책 원본 규칙: 약 50알 불규칙 송이, 파랑 vs 초록, 두 번째 시작 배치 쪽 선공
 */

import {
  chooseAiMove,
  chooseAiStartNode,
  generateGrapeCluster,
  getAvailableNeighbors,
} from './ai.js';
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

// DOM 요소
const tabPlay = document.getElementById('tab-play');
const tabRules = document.getElementById('tab-rules');
const panelPlay = document.getElementById('panel-play');
const panelRules = document.getElementById('panel-rules');

const diffGroup = document.getElementById('diff-group');
const btnNewGame = document.getElementById('btn-new-game');

const hudTurn = document.getElementById('hud-turn');
const hudPlayer = document.getElementById('hud-player');
const hudAi = document.getElementById('hud-ai');
const hudLeft = document.getElementById('hud-left');
const statusText = document.getElementById('status-text');
const grapesSvg = document.getElementById('grapes-svg');

const resultBanner = document.getElementById('result-banner');
const resultTitle = document.getElementById('result-title');
const resultDetail = document.getElementById('result-detail');
const btnResultRetry = document.getElementById('btn-result-retry');

// 상태
let aiDifficulty = 'normal';
let nodes = [];
let phase = 'setup-player'; // 'setup-player' | 'setup-ai' | 'play' | 'over'
let playerPos = null;
let aiPos = null;
let currentTurn = 'ai'; // 두 번째 배치(AI)가 선공
let aiTimer = null;

// 멀티플레이 상태
const urlRoomId = new URLSearchParams(window.location.search).get('room');
let mpUser = null;
let mpRoom = null;
let mpUnsub = null;
let mpRecordedKey = null;

function isMp() { return Boolean(urlRoomId); }
function isMyMpTurn() { return Boolean(mpRoom && mpUser && mpRoom.status === 'playing' && mpRoom.turnId === mpUser.uid); }
function myMpSide() { return mpRoom && mpUser && mpRoom.p1Id === mpUser.uid ? 'player' : 'ai'; }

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
  nodes = generateGrapeCluster();
  phase = 'setup-player';
  playerPos = null;
  aiPos = null;
  currentTurn = 'ai';
  resultBanner.classList.add('hidden');
  statusText.textContent = '시작할 포도알 1개 클릭 (두 번째 배치 쪽 선공)';
  updateHud();
  renderGrapes();
}

function getCounts() {
  let p = 0;
  let a = 0;
  let left = 0;
  for (const n of nodes) {
    if (n.consumed) {
      if (n.owner === 'player') p++;
      else if (n.owner === 'ai') a++;
    } else {
      left++;
    }
  }
  return { p, a, left };
}

function updateHud() {
  const c = getCounts();
  hudPlayer.textContent = `${c.p}알`;
  hudAi.textContent = `${c.a}알`;
  hudLeft.textContent = `${c.left}알`;

  if (phase === 'setup-player') {
    hudTurn.textContent = '시작 포도 선택';
  } else if (phase === 'setup-ai') {
    hudTurn.textContent = 'AI 시작 배치 중';
  } else if (phase === 'over') {
    hudTurn.textContent = resultTitle.textContent;
  } else {
    hudTurn.textContent = currentTurn === 'player' ? '플레이어 (파랑)' : 'AI (초록)';
  }
}

function endGame(loser) {
  phase = 'over';
  const playerWon = loser === 'ai';
  resultTitle.textContent = playerWon ? '플레이어 승리' : 'AI 승리';
  resultDetail.textContent = playerWon ? 'AI 이동 불가' : '플레이어 이동 불가';
  statusText.textContent = resultTitle.textContent;
  resultBanner.classList.remove('hidden');
  updateHud();
  renderGrapes();
}

function checkCurrentTurnMovable() {
  const occupied = new Set([playerPos, aiPos]);
  if (currentTurn === 'player') {
    const moves = getAvailableNeighbors(nodes, playerPos, occupied);
    if (moves.length === 0) {
      endGame('player');
      return false;
    }
  } else {
    const moves = getAvailableNeighbors(nodes, aiPos, occupied);
    if (moves.length === 0) {
      endGame('ai');
      return false;
    }
  }
  return true;
}

async function handleNodeClick(nodeId) {
  if (isMp()) {
    if (!isMyMpTurn() || phase === 'over') return;
    const st = parseRoomState(mpRoom);
    const oppId = mpRoom.p1Id === mpUser.uid ? mpRoom.p2Id : mpRoom.p1Id;
    const isP1 = mpRoom.p1Id === mpUser.uid;
    const nextNodes = nodes.map((n) => ({ ...n }));

    if (st.phase === 'setup') {
      const p1Pos = isP1 ? nodeId : st.p1Pos;
      const p2Pos = isP1 ? st.p2Pos : nodeId;
      if (p1Pos !== null && p2Pos !== null && p1Pos === p2Pos) return;
      const bothPlaced = p1Pos !== null && p2Pos !== null;
      await updateRoom(urlRoomId, {
        stateJson: JSON.stringify({
          nodes: nextNodes,
          phase: bothPlaced ? 'play' : 'setup',
          p1Pos,
          p2Pos,
        }),
        // 책 규칙: 두 번째 배치 쪽이 바로 선공 (turnId 유지)
        turnId: bothPlaced ? mpUser.uid : oppId,
        winnerId: null,
        status: 'playing',
      });
      return;
    }

    // play 단계
    const myPos = isP1 ? st.p1Pos : st.p2Pos;
    const oppPos = isP1 ? st.p2Pos : st.p1Pos;
    const occupied = new Set([myPos, oppPos]);
    const valid = getAvailableNeighbors(nextNodes, myPos, occupied);
    if (!valid.includes(nodeId)) return;

    nextNodes[myPos].consumed = true;
    nextNodes[myPos].owner = isP1 ? 'player' : 'ai';
    const nextP1Pos = isP1 ? nodeId : st.p1Pos;
    const nextP2Pos = isP1 ? st.p2Pos : nodeId;
    const nextOcc = new Set([nextP1Pos, nextP2Pos]);
    const oppMoves = getAvailableNeighbors(nextNodes, oppPos, nextOcc);
    const done = oppMoves.length === 0;

    await updateRoom(urlRoomId, {
      stateJson: JSON.stringify({
        nodes: nextNodes,
        phase: 'play',
        p1Pos: nextP1Pos,
        p2Pos: nextP2Pos,
      }),
      turnId: done ? null : oppId,
      winnerId: done ? mpUser.uid : null,
      status: done ? 'finished' : 'playing',
    });
    return;
  }

  if (phase === 'setup-player') {
    playerPos = nodeId;
    phase = 'setup-ai';
    statusText.textContent = 'AI 시작 위치 선택 중';
    updateHud();
    renderGrapes();

    aiTimer = setTimeout(() => {
      aiTimer = null;
      aiPos = chooseAiStartNode(nodes, playerPos, aiDifficulty);
      phase = 'play';
      currentTurn = 'ai'; // 책 규칙: 두 번째로 놓은 쪽 선공
      statusText.textContent = 'AI(두 번째 배치) 선공 진행 중';
      updateHud();
      renderGrapes();
      scheduleAiMove();
    }, 420);
    return;
  }

  if (phase === 'play' && currentTurn === 'player') {
    const occupied = new Set([playerPos, aiPos]);
    const valid = getAvailableNeighbors(nodes, playerPos, occupied);
    if (!valid.includes(nodeId)) return;

    // 현재 포도알 소비(색칠) 후 이동
    nodes[playerPos].consumed = true;
    nodes[playerPos].owner = 'player';
    playerPos = nodeId;
    currentTurn = 'ai';

    if (!checkCurrentTurnMovable()) return;
    statusText.textContent = 'AI 이동 중';
    updateHud();
    renderGrapes();
    scheduleAiMove();
  }
}

function scheduleAiMove() {
  if (aiTimer !== null) clearTimeout(aiTimer);
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (phase !== 'play' || currentTurn !== 'ai') return;
    const nextId = chooseAiMove(nodes, aiPos, playerPos, aiDifficulty);
    if (nextId === null) {
      endGame('ai');
      return;
    }

    nodes[aiPos].consumed = true;
    nodes[aiPos].owner = 'ai';
    aiPos = nextId;
    currentTurn = 'player';

    if (!checkCurrentTurnMovable()) return;
    statusText.textContent = '인접한 흰 포도알 클릭 이동';
    updateHud();
    renderGrapes();
  }, 420);
}

function renderGrapes() {
  grapesSvg.innerHTML = '';

  const occupied = new Set();
  if (playerPos !== null) occupied.add(playerPos);
  if (aiPos !== null) occupied.add(aiPos);

  const playerTargets = new Set();
  if (phase === 'play' && currentTurn === 'player' && playerPos !== null) {
    for (const nid of getAvailableNeighbors(nodes, playerPos, occupied)) {
      playerTargets.add(nid);
    }
  }

  // 포도 줄기(위쪽 작은 꼭지)
  const stem = createSvgEl('path', {
    d: 'M 210 18 Q 214 6 226 4',
    fill: 'none',
    stroke: '#78350f',
    'stroke-width': 3.5,
    'stroke-linecap': 'round',
  });
  grapesSvg.appendChild(stem);

  // 포도알 렌더링
  for (const node of nodes) {
    const isPlayerHere = node.id === playerPos;
    const isAiHere = node.id === aiPos;
    const isTarget = playerTargets.has(node.id);
    const canClick =
      (phase === 'setup-player') ||
      (phase === 'play' && currentTurn === 'player' && isTarget);

    let fill = '#ffffff';
    let stroke = '#334155';
    let strokeWidth = 1.6;
    let dash = 'none';

    if (node.consumed) {
      fill = node.owner === 'player' ? 'rgba(59, 130, 246, 0.48)' : 'rgba(34, 197, 94, 0.48)';
      stroke = node.owner === 'player' ? '#1d4ed8' : '#15803d';
      strokeWidth = 1.8;
    } else if (isPlayerHere) {
      fill = 'rgba(59, 130, 246, 0.22)';
      stroke = '#1d4ed8';
      strokeWidth = 2.4;
    } else if (isAiHere) {
      fill = 'rgba(34, 197, 94, 0.22)';
      stroke = '#15803d';
      strokeWidth = 2.4;
    } else if (isTarget) {
      fill = 'rgba(37, 99, 235, 0.14)';
      stroke = '#2563eb';
      strokeWidth = 2.1;
      dash = '4 2';
    }

    const ellipse = createSvgEl('ellipse', {
      cx: node.x.toFixed(1),
      cy: node.y.toFixed(1),
      rx: node.rx.toFixed(1),
      ry: node.ry.toFixed(1),
      transform: `rotate(${node.rot.toFixed(1)} ${node.x.toFixed(1)} ${node.y.toFixed(1)})`,
      fill,
      stroke,
      'stroke-width': strokeWidth,
      'stroke-dasharray': dash,
      class: `grape-node ${canClick ? '' : 'disabled'}`,
    });

    if (canClick) {
      ellipse.addEventListener('click', (e) => {
        if (e.button !== 0) return;
        handleNodeClick(node.id);
      });
    }
    grapesSvg.appendChild(ellipse);

    // 현재 파리 점 표시
    if (isPlayerHere || isAiHere) {
      grapesSvg.appendChild(
        createSvgEl('circle', {
          cx: node.x.toFixed(1),
          cy: node.y.toFixed(1),
          r: 5.2,
          fill: isPlayerHere ? '#1d4ed8' : '#15803d',
          'pointer-events': 'none',
        })
      );
    }
  }
}

// 탭 전환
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

diffGroup.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    aiDifficulty = btn.dataset.diff;
    diffGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    startNewGame();
  });
});

btnNewGame.addEventListener('click', startNewGame);
btnResultRetry.addEventListener('click', startNewGame);

// 초기 시작 (멀티플레이 감지)
function initMp() {
  diffGroup.closest('.option-group').classList.add('hidden');
  statusText.textContent = '로그인 확인 중...';

  const mpLobby = createMpLobby({
    gameTitle: '포도송이',
    onUpdateSettings: (patch) => updateRoom(urlRoomId, patch),
    onStart: (r) => {
      const firstId = pickFirstTurnId(r);
      const fresh = generateGrapeCluster();
      mpRecordedKey = null;
      updateRoom(urlRoomId, {
        phase: 'playing',
        firstTurnId: firstId,
        turnId: firstId,
        winnerId: null,
        status: 'playing',
        stateJson: JSON.stringify({ nodes: fresh, phase: 'setup', voteP1: null, voteP2: null, p1Pos: null, p2Pos: null }),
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
      if (!Array.isArray(st.nodes) || st.nodes.length === 0) {
        if (room.p1Id === user.uid) {
          const fresh = generateGrapeCluster();
          updateRoom(urlRoomId, {
            stateJson: JSON.stringify({ nodes: fresh, phase: 'setup', voteP1: null, voteP2: null, p1Pos: null, p2Pos: null }),
          });
        }
        statusText.textContent = '포도송이 생성 중...';
        return;
      }

      nodes = st.nodes;
      playerPos = st.p1Pos ?? null;
      aiPos = st.p2Pos ?? null;
      const mySide = myMpSide();
      const myTurn = isMyMpTurn();

      if (room.status === 'finished') {
        phase = 'over';
        const won = room.winnerId === user.uid;
        resultTitle.textContent = won ? '승리' : '패배';
        resultDetail.textContent = won ? '상대 이동 불가' : '내 이동 불가';
        statusText.textContent = resultTitle.textContent;
        resultBanner.classList.remove('hidden');
        if (mpRecordedKey !== `${urlRoomId}_${getCounts().left}`) {
          mpRecordedKey = `${urlRoomId}_${getCounts().left}`;
          recordMatchResult(user.uid, won ? 'win' : 'loss');
        }
      } else {
        resultBanner.classList.add('hidden');
        if (st.phase === 'setup') {
          phase = myTurn ? 'setup-player' : 'setup-ai';
          currentTurn = mySide;
          statusText.textContent = myTurn ? '시작할 포도알 1개 클릭' : '상대 시작 위치 선택 대기...';
        } else {
          phase = 'play';
          // renderGrapes가 playerPos 기준으로 클릭 판정하도록 현재 내 위치 연결
          currentTurn = myTurn ? 'player' : 'ai';
          if (mySide === 'ai') {
            playerPos = st.p2Pos;
            aiPos = st.p1Pos;
          }
          statusText.textContent = myTurn ? '인접한 흰 포도알 클릭 이동' : '상대 이동 대기 중...';
        }
      }
      updateHud();
      renderGrapes();
    });
  });
}

if (isMp()) initMp();
else startNewGame();
