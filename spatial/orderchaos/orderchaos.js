/**
 * 질서와 혼돈(Order and Chaos) 메인 게임 모듈
 */

import {
  SIZE,
  canOrderStillWin,
  checkFiveInRow,
  chooseAiMove,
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

// 멀티플레이 상태
const urlRoomId = new URLSearchParams(window.location.search).get('room');
let mpUser = null;
let mpRoom = null;
let mpUnsub = null;
let mpRecordedKey = null;

function isMp() { return Boolean(urlRoomId); }
function isMyMpTurn() { return Boolean(mpRoom && mpUser && mpRoom.status === 'playing' && mpRoom.turnId === mpUser.uid); }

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

async function applyMove(r, c, sym, role) {
  if (isMp()) {
    if (gameOver || !isMyMpTurn() || board[r][c]) return;
    const nextBoard = board.map((row) => row.slice());
    nextBoard[r][c] = { sym, role: playerRole };
    const win = checkFiveInRow(nextBoard);
    const possible = canOrderStillWin(nextBoard);
    let empties = 0;
    for (let rr = 0; rr < SIZE; rr++) for (let cc = 0; cc < SIZE; cc++) if (!nextBoard[rr][cc]) empties++;

    const orderUid = mpRoom.firstTurnId || mpRoom.p1Id;
    const chaosUid = orderUid === mpRoom.p1Id ? mpRoom.p2Id : mpRoom.p1Id;
    const oppId = mpRoom.p1Id === mpUser.uid ? mpRoom.p2Id : mpRoom.p1Id;

    let winnerId = null;
    if (win) winnerId = orderUid;
    else if (!possible || empties === 0) winnerId = chaosUid;

    await updateRoom(urlRoomId, {
      stateJson: JSON.stringify({ board: nextBoard, winLine: win ? win.line : null }),
      turnId: winnerId ? null : oppId,
      winnerId,
      status: winnerId ? 'finished' : 'playing',
    });
    return;
  }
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
        const canClick = isMp() ? (!gameOver && isMyMpTurn()) : (!gameOver && currentRole === playerRole);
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

function initMp() {
  orderGroup.closest('.option-group').classList.add('hidden');
  roleGroup.closest('.option-group').classList.add('hidden');
  diffGroup.closest('.option-group').classList.add('hidden');
  statusText.textContent = '로그인 확인 중...';

  const mpLobby = createMpLobby({
    gameTitle: '질서와 혼돈',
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
        stateJson: JSON.stringify({ board: Array.from({ length: SIZE }, () => Array(SIZE).fill(null)), winLine: null }),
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
      board = Array.isArray(st.board) && st.board.length === SIZE
        ? st.board
        : Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
      winLine = st.winLine || null;
      gameOver = room.status === 'finished';

      const orderUid = room.firstTurnId || room.p1Id;
      playerRole = user.uid === orderUid ? 'order' : 'chaos';
      currentRole = isMyMpTurn() ? playerRole : (playerRole === 'order' ? 'chaos' : 'order');

      const empties = countEmpties();
      const possible = canOrderStillWin(board);
      hudSymbol.textContent = selectedSym;
      hudEmpty.textContent = String(empties);
      hudPossible.textContent = possible ? '가능' : '불가';
      hudPossible.style.color = possible ? '#16a34a' : '#ec4899';

      if (gameOver) {
        symBar.classList.add('hidden');
        const won = room.winnerId === user.uid;
        resultTitle.textContent = won ? '승리' : '패배';
        resultDetail.textContent = room.winnerId === orderUid ? '질서(5목) 승리' : '혼돈 승리';
        hudTurn.textContent = resultTitle.textContent;
        statusText.textContent = resultTitle.textContent;
        resultBanner.classList.remove('hidden');
        if (mpRecordedKey !== `${urlRoomId}_${empties}`) {
          mpRecordedKey = `${urlRoomId}_${empties}`;
          recordMatchResult(user.uid, won ? 'win' : 'loss');
        }
      } else {
        symBar.classList.remove('hidden');
        resultBanner.classList.add('hidden');
        const myTurn = isMyMpTurn();
        const roleLabel = playerRole === 'order' ? '질서' : '혼돈';
        hudTurn.textContent = myTurn ? `내 차례 (${roleLabel})` : '상대 차례';
        statusText.textContent = myTurn ? 'X 또는 O 선택 후 빈 칸 클릭' : '상대 선택 대기 중...';
      }
      renderBoard();
    });
  });
}

if (isMp()) initMp();
else startNewGame();
