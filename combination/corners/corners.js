/**
 * 꼭짓점(Corners) 메인 UI 컨트롤러
 */
import {
  applyClaim,
  chooseAiAction,
  countShaded,
  createBoard,
  getAllSquareDefs,
  getClaimableSquares,
  getEmptyCells,
} from './ai.js?v=1';
import {
  getUserProfile,
  parseRoomState,
  recordMatchResult,
  subscribeRoom,
  updateRoom,
  watchAuth,
} from '../../firebase-auth.js?v=4';
import { createMpLobby, pickFirstTurnId } from '../../mp-lobby.js?v=2';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BOARD_PX = 420;
const PAD = 14;

const dom = {
  tabPlay: document.getElementById('tab-play'),
  tabRules: document.getElementById('tab-rules'),
  panelPlay: document.getElementById('panel-play'),
  panelRules: document.getElementById('panel-rules'),
  sizeGroup: document.getElementById('size-group'),
  orderGroup: document.getElementById('order-group'),
  diffGroup: document.getElementById('diff-group'),
  btnNewGame: document.getElementById('btn-new-game'),
  btnRetry: document.getElementById('btn-result-retry'),
  hudTurn: document.getElementById('hud-turn'),
  hudPScore: document.getElementById('hud-p-score'),
  hudAScore: document.getElementById('hud-a-score'),
  hudEmpty: document.getElementById('hud-empty'),
  boardSvg: document.getElementById('board-svg'),
  claimList: document.getElementById('claim-list'),
  statusText: document.getElementById('status-text'),
  resultBanner: document.getElementById('result-banner'),
  resultTitle: document.getElementById('result-title'),
  resultDetail: document.getElementById('result-detail'),
};

let size = 7;
let orderMode = 'player';
let difficulty = 'normal';
let squareDefs = [];
let board = [];
let turn = 'player';
let finalStage = false;
let finalTurnsLeft = 0;
let gameOver = false;
let aiTimer = null;
let previewSq = null;
let lastClaim = null;

const urlRoomId = new URLSearchParams(window.location.search).get('room');
let mpUser = null;
let mpRoom = null;
let mpUnsub = null;
let mpRecordedKey = null;

function isMp() { return Boolean(urlRoomId); }
function myMpSide() { return mpRoom && mpUser && mpRoom.p1Id === mpUser.uid ? 'player' : 'ai'; }
function isMyMpTurn() { return Boolean(mpRoom && mpUser && mpRoom.status === 'playing' && mpRoom.phase !== 'setup' && mpRoom.turnId === mpUser.uid); }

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

function cellCenter(r, c) {
  const cell = (BOARD_PX - PAD * 2) / size;
  return { x: PAD + c * cell + cell / 2, y: PAD + r * cell + cell / 2, cell };
}

function drawSquareOverlay(sq, stroke, fill, dashed = false) {
  const pts = sq.corners.map((pt) => {
    const p = cellCenter(pt.r, pt.c);
    return `${p.x},${p.y}`;
  }).join(' ');

  dom.boardSvg.appendChild(el('polygon', {
    points: pts,
    fill,
    stroke,
    'stroke-width': 3,
    'stroke-dasharray': dashed ? '6 4' : 'none',
    'pointer-events': 'none',
  }));
}

function renderBoard() {
  dom.boardSvg.innerHTML = '';
  const cell = (BOARD_PX - PAD * 2) / size;
  const end = PAD + size * cell;

  // 최근 점유 표시
  if (lastClaim) {
    const col = lastClaim.owner === 'player' ? '#16a34a' : '#e11d48';
    const fill = lastClaim.owner === 'player' ? 'rgba(22,163,74,0.1)' : 'rgba(225,29,72,0.1)';
    drawSquareOverlay(lastClaim.sq, col, fill, false);
  }

  // 격자 선
  const grid = el('g', { stroke: '#94a3b8', 'stroke-width': 1.4 });
  for (let i = 0; i <= size; i++) {
    const pos = PAD + i * cell;
    grid.appendChild(el('line', { x1: pos, y1: PAD, x2: pos, y2: end }));
    grid.appendChild(el('line', { x1: PAD, y1: pos, x2: end, y2: pos }));
  }
  dom.boardSvg.appendChild(grid);

  // 호버 미리보기 사각형
  if (previewSq) {
    drawSquareOverlay(previewSq, '#16a34a', 'rgba(22,163,74,0.18)', true);
  }

  // 점 렌더링 및 클릭 영역
  const rDot = Math.max(10, cell * 0.27);
  const canPlace = !gameOver && !finalStage && (isMp() ? isMyMpTurn() : turn === 'player');

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const { x, y } = cellCenter(r, c);
      const val = board[r][c];

      if (val) {
        const stroke = val.owner === 'player' ? '#15803d' : '#be123c';
        const fill = val.shaded ? stroke : '#ffffff';
        dom.boardSvg.appendChild(el('circle', {
          cx: x,
          cy: y,
          r: rDot,
          fill,
          stroke,
          'stroke-width': val.shaded ? 2 : 3,
          'pointer-events': 'none',
        }));
      }

      const clickable = canPlace && val === null;
      const hit = el('rect', {
        x: PAD + c * cell,
        y: PAD + r * cell,
        width: cell,
        height: cell,
        class: `cell-hit ${clickable ? 'hoverable' : 'disabled'}`,
      });
      if (clickable) {
        hit.addEventListener('click', (e) => {
          if (e.button !== 0) return;
          handlePlayerPlace(r, c);
        });
      }
      dom.boardSvg.appendChild(hit);
    }
  }
}

function renderClaimPanel() {
  dom.claimList.innerHTML = '';
  if (gameOver || (isMp() ? !isMyMpTurn() : turn !== 'player')) {
    const msg = document.createElement('span');
    msg.className = 'claim-empty';
    msg.textContent = gameOver ? '게임 종료' : '상대 진행 중';
    dom.claimList.appendChild(msg);
    return;
  }

  const claims = getClaimableSquares(board, squareDefs, isMp() ? myMpSide() : 'player');
  if (claims.length === 0) {
    const msg = document.createElement('span');
    msg.className = 'claim-empty';
    msg.textContent = finalStage ? '점유 가능 없음' : '완성 사각형 없음';
    dom.claimList.appendChild(msg);
    return;
  }

  const show = claims.slice(0, 6);
  for (const sq of show) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'claim-btn mono';
    btn.textContent = `${sq.label} (+${sq.newShaded})`;
    btn.addEventListener('mouseenter', () => {
      previewSq = sq;
      renderBoard();
    });
    btn.addEventListener('mouseleave', () => {
      previewSq = null;
      renderBoard();
    });
    btn.addEventListener('click', () => {
      previewSq = null;
      handlePlayerClaim(sq);
    });
    dom.claimList.appendChild(btn);
  }
}

function render() {
  const pScore = countShaded(board, 'player');
  const aScore = countShaded(board, 'ai');
  const emptyCount = getEmptyCells(board).length;

  dom.hudPScore.textContent = String(pScore);
  dom.hudAScore.textContent = String(aScore);
  dom.hudEmpty.textContent = String(emptyCount);
  dom.hudTurn.textContent = gameOver
    ? '게임 종료'
    : turn === 'player'
      ? (finalStage ? '마지막 점유 (나)' : '플레이어 (초록)')
      : (finalStage ? '마지막 점유 (AI)' : 'AI (분홍)');

  renderBoard();
  renderClaimPanel();
}

function finishGame() {
  clearTimer();
  gameOver = true;
  previewSq = null;
  const pScore = countShaded(board, 'player');
  const aScore = countShaded(board, 'ai');

  if (pScore > aScore) {
    dom.resultTitle.textContent = '플레이어 승리';
  } else if (aScore > pScore) {
    dom.resultTitle.textContent = 'AI 승리';
  } else {
    dom.resultTitle.textContent = '무승부';
  }
  dom.resultDetail.textContent = `나 ${pScore}점 vs AI ${aScore}점`;
  dom.statusText.textContent = '최종 집계 완료';
  dom.resultBanner.classList.remove('hidden');
  render();
}

function advanceTurn(lastActor) {
  const next = lastActor === 'player' ? 'ai' : 'player';
  const empties = getEmptyCells(board).length;

  if (!finalStage && empties === 0) {
    finalStage = true;
    finalTurnsLeft = 2;
  }

  if (finalStage) {
    if (finalTurnsLeft <= 0) {
      finishGame();
      return;
    }
    const claims = getClaimableSquares(board, squareDefs, next);
    if (claims.length === 0) {
      finalTurnsLeft -= 1;
      if (finalTurnsLeft <= 0) {
        finishGame();
        return;
      }
      turn = next === 'player' ? 'ai' : 'player';
      const otherClaims = getClaimableSquares(board, squareDefs, turn);
      if (otherClaims.length === 0) {
        finishGame();
        return;
      }
      dom.statusText.textContent = turn === 'player' ? '마지막 사각형 점유 기회' : 'AI 마지막 점유 중';
      render();
      if (turn === 'ai') scheduleAi();
      return;
    }
  }

  turn = next;
  if (turn === 'player') {
    dom.statusText.textContent = finalStage
      ? '마지막 사각형 점유 기회 선택'
      : '빈 칸 클릭 또는 사각형 점유';
  } else {
    dom.statusText.textContent = finalStage ? 'AI 마지막 점유 중' : 'AI 진행 중';
  }
  render();

  if (turn === 'ai') scheduleAi();
}

function handlePlayerPlace(r, c) {
  if (isMp()) {
    if (gameOver || finalStage || !isMyMpTurn() || board[r][c] !== null) return;
    const mySide = myMpSide();
    const nextBoard = board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
    nextBoard[r][c] = { owner: mySide, shaded: false };
    const nextEmpties = getEmptyCells(nextBoard).length;
    const oppId = mpRoom.p1Id === mpUser.uid ? mpRoom.p2Id : mpRoom.p1Id;
    const nextFinal = nextEmpties === 0;
    updateRoom(urlRoomId, {
      stateJson: JSON.stringify({ size, board: nextBoard.flat(), finalStage: nextFinal, finalTurnsLeft: nextFinal ? 2 : 0 }),
      turnId: oppId,
    });
    return;
  }
  if (gameOver || finalStage || turn !== 'player') return;
  if (board[r][c] !== null) return;
  board[r][c] = { owner: 'player', shaded: false };
  lastClaim = null;
  advanceTurn('player');
}

function handlePlayerClaim(sq) {
  if (isMp()) {
    if (gameOver || !isMyMpTurn()) return;
    const mySide = myMpSide();
    const nextBoard = board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
    applyClaim(nextBoard, sq, mySide);
    const nextFinalLeft = finalStage ? finalTurnsLeft - 1 : 0;
    const oppId = mpRoom.p1Id === mpUser.uid ? mpRoom.p2Id : mpRoom.p1Id;
    const stateJson = JSON.stringify({ size, board: nextBoard.flat(), finalStage, finalTurnsLeft: nextFinalLeft });
    if (finalStage && nextFinalLeft <= 0) {
      const pS = countShaded(nextBoard, 'player');
      const aS = countShaded(nextBoard, 'ai');
      const winnerId = pS === aS ? 'DRAW' : pS > aS ? mpRoom.p1Id : mpRoom.p2Id;
      updateRoom(urlRoomId, { stateJson, status: 'finished', winnerId });
    } else {
      updateRoom(urlRoomId, { stateJson, turnId: oppId });
    }
    return;
  }
  if (gameOver || turn !== 'player') return;
  const info = applyClaim(board, sq, 'player');
  lastClaim = { owner: 'player', sq };
  if (finalStage) finalTurnsLeft -= 1;
  dom.statusText.textContent = `점유 완료 (+${info.addedPoints}점)`;
  advanceTurn('player');
}

function scheduleAi() {
  clearTimer();
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (gameOver || turn !== 'ai') return;
    const action = chooseAiAction(board, squareDefs, difficulty, finalStage);
    if (!action) {
      if (finalStage) finalTurnsLeft -= 1;
      advanceTurn('ai');
      return;
    }
    if (action.type === 'claim') {
      applyClaim(board, action.sq, 'ai');
      lastClaim = { owner: 'ai', sq: action.sq };
      if (finalStage) finalTurnsLeft -= 1;
    } else {
      board[action.r][action.c] = { owner: 'ai', shaded: false };
      lastClaim = null;
    }
    advanceTurn('ai');
  }, 420);
}

function startNewGame() {
  if (isMp()) {
    if (!mpRoom || !mpUser) return;
    updateRoom(urlRoomId, { phase: 'setup', voteP1: null, voteP2: null, pendingSize: size, winnerId: null, status: 'playing' });
    mpRecordedKey = null;
    return;
  }
  clearTimer();
  board = createBoard(size);
  squareDefs = getAllSquareDefs(size);
  finalStage = false;
  finalTurnsLeft = 0;
  gameOver = false;
  previewSq = null;
  lastClaim = null;
  dom.resultBanner.classList.add('hidden');

  turn = orderMode === 'random' ? (Math.random() < 0.5 ? 'player' : 'ai') : orderMode;
  dom.statusText.textContent = turn === 'player' ? '빈 칸 클릭하여 초록 점 배치' : 'AI 진행 중';
  render();
  if (turn === 'ai') scheduleAi();
}

dom.sizeGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.seg-btn');
  if (!btn) return;
  size = Number(btn.dataset.size);
  dom.sizeGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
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

function initMp() {
  dom.sizeGroup.closest('.option-group').classList.add('hidden');
  dom.orderGroup.closest('.option-group').classList.add('hidden');
  dom.diffGroup.closest('.option-group').classList.add('hidden');
  dom.statusText.textContent = '로그인 확인 중...';

  const mpLobby = createMpLobby({
    gameTitle: '꼭짓점 (Corners)',
    sizes: [
      { val: 7, label: '7×7' },
      { val: 8, label: '8×8' },
    ],
    defaultSize: 7,
    onUpdateSettings: (patch) => updateRoom(urlRoomId, patch),
    onStart: (r) => {
      const firstId = pickFirstTurnId(r);
      const nextSize = Number(r.pendingSize) === 8 ? 8 : 7;
      mpRecordedKey = null;
      updateRoom(urlRoomId, {
        phase: 'playing',
        firstTurnId: firstId,
        turnId: firstId,
        winnerId: null,
        status: 'playing',
        stateJson: JSON.stringify({ size: nextSize, board: Array(nextSize * nextSize).fill(null), finalStage: false, finalTurnsLeft: 0 }),
      });
    },
  });

  watchAuth(async (user) => {
    if (!user) { dom.statusText.textContent = '허브에서 로그인 후 입장 필요'; return; }
    mpUser = user;
    const prof = await getUserProfile(user.uid, true);
    if (mpUnsub) mpUnsub();
    mpUnsub = subscribeRoom(urlRoomId, (room) => {
      if (!room) { dom.statusText.textContent = '존재하지 않는 대전 방'; return; }
      mpRoom = room;
      mpLobby.sync(room, user.uid);
      if (room.p2Id === user.uid && !room.p2Name && prof) updateRoom(urlRoomId, { p2Name: prof.nickname || prof.username });
      const st = parseRoomState(room);
      size = Number(st.size) === 8 ? 8 : 7;
      squareDefs = getAllSquareDefs(size);
      const flat = Array.isArray(st.board) && st.board.length === size * size ? st.board : Array(size * size).fill(null);
      board = Array.from({ length: size }, (_, r) => Array.from({ length: size }, (_, c) => flat[r * size + c] || null));
      finalStage = Boolean(st.finalStage);
      finalTurnsLeft = Number(st.finalTurnsLeft) || 0;
      gameOver = room.status === 'finished';

      const mySide = myMpSide();
      const myScore = countShaded(board, mySide);
      const oppScore = countShaded(board, mySide === 'player' ? 'ai' : 'player');
      dom.hudPScore.textContent = String(myScore);
      dom.hudAScore.textContent = String(oppScore);
      dom.hudEmpty.textContent = String(getEmptyCells(board).length);

      if (gameOver) {
        const title = room.winnerId === 'DRAW' ? '무승부' : room.winnerId === user.uid ? '승리' : '패배';
        dom.resultTitle.textContent = title;
        dom.resultDetail.textContent = `나 ${myScore}점 vs 상대 ${oppScore}점`;
        dom.hudTurn.textContent = title;
        dom.statusText.textContent = title;
        dom.resultBanner.classList.remove('hidden');
        if (mpRecordedKey !== `${urlRoomId}_${myScore}_${oppScore}`) {
          mpRecordedKey = `${urlRoomId}_${myScore}_${oppScore}`;
          recordMatchResult(user.uid, room.winnerId === 'DRAW' ? 'draw' : room.winnerId === user.uid ? 'win' : 'loss');
        }
      } else {
        dom.resultBanner.classList.add('hidden');
        const myTurn = isMyMpTurn();
        const myColor = mySide === 'player' ? '초록' : '분홍';
        dom.hudTurn.textContent = myTurn ? `내 차례 (${myColor})` : '상대 차례';
        dom.statusText.textContent = myTurn ? '빈 칸 클릭 또는 사각형 점유' : '상대 선택 대기 중...';
      }
      renderBoard();
      renderClaimPanel();
    });
  });
}

if (isMp()) initMp();
else startNewGame();
