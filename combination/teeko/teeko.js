/**
 * 티코(Teeko) 메인 게임 모듈
 * 책 원본: 파랑 단추 4개(플레이어) vs 분홍 클립 4개(AI), 직선 4목 / 정사각형 승리
 */

import {
  SIZE,
  TOKENS_PER_PLAYER,
  checkTeekoWin,
  chooseAiMove,
  chooseAiPlacement,
  getAdjacentEmpty,
} from './ai.js?v=4';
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
const BOARD_SIZE = 400;
const BOARD_PAD = 12;
const CELL = (BOARD_SIZE - BOARD_PAD * 2) / SIZE;

const tabPlay = document.getElementById('tab-play');
const tabRules = document.getElementById('tab-rules');
const panelPlay = document.getElementById('panel-play');
const panelRules = document.getElementById('panel-rules');

const orderGroup = document.getElementById('order-group');
const diffGroup = document.getElementById('diff-group');
const btnNewGame = document.getElementById('btn-new-game');

const hudTurn = document.getElementById('hud-turn');
const hudPhase = document.getElementById('hud-phase');
const hudPCount = document.getElementById('hud-p-count');
const hudACount = document.getElementById('hud-a-count');
const statusText = document.getElementById('status-text');
const boardSvg = document.getElementById('board-svg');

const resultBanner = document.getElementById('result-banner');
const resultTitle = document.getElementById('result-title');
const resultDetail = document.getElementById('result-detail');
const btnResultRetry = document.getElementById('btn-result-retry');

let turnOrderPref = 'player';
let aiDifficulty = 'normal';
let board = [];
let playerPlaced = 0;
let aiPlaced = 0;
let phase = 'place'; // 'place' | 'move'
let currentTurn = 'player';
let selectedCell = null;
let winInfo = null;
let gameOver = false;
let aiTimer = null;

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
    updateRoom(urlRoomId, { phase: 'setup', voteP1: null, voteP2: null, winnerId: null, status: 'playing' });
    mpRecordedKey = null;
    return;
  }
  clearTimer();
  board = Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
  playerPlaced = 0;
  aiPlaced = 0;
  phase = 'place';
  currentTurn = turnOrderPref === 'random' ? (Math.random() < 0.5 ? 'player' : 'ai') : turnOrderPref;
  selectedCell = null;
  winInfo = null;
  gameOver = false;

  resultBanner.classList.add('hidden');
  updateHud();
  renderBoard();

  if (currentTurn === 'ai') {
    const prefix = turnOrderPref === 'random' ? '랜덤 결과: AI 선공 / ' : '';
    statusText.textContent = `${prefix}AI 배치 중`;
    scheduleAiTurn();
  } else {
    const prefix = turnOrderPref === 'random' ? '랜덤 결과: 내 선공 / ' : '';
    statusText.textContent = `${prefix}빈 칸 클릭하여 파란 단추 배치`;
  }
}

function updateHud() {
  hudPCount.textContent = `${playerPlaced} / ${TOKENS_PER_PLAYER}`;
  hudACount.textContent = `${aiPlaced} / ${TOKENS_PER_PLAYER}`;

  if (gameOver) {
    hudTurn.textContent = resultTitle.textContent;
    hudPhase.textContent = '종료';
    return;
  }

  hudTurn.textContent = currentTurn === 'player' ? '플레이어 (파랑)' : 'AI (분홍)';
  hudPhase.textContent = phase === 'place' ? '배치 단계' : '이동 단계';
}

function finishGame(info) {
  gameOver = true;
  winInfo = info;
  selectedCell = null;
  const winnerLabel = info.owner === 'player' ? '플레이어 승리' : 'AI 승리';
  const detail = info.kind === 'line' ? '직선 4목 완성' : `${info.size}x${info.size} 정사각형 완성`;
  resultTitle.textContent = winnerLabel;
  resultDetail.textContent = detail;
  statusText.textContent = `${winnerLabel} / ${detail}`;
  resultBanner.classList.remove('hidden');
  updateHud();
  renderBoard();
}

function afterAction(owner) {
  if (phase === 'move') {
    const win = checkTeekoWin(board, owner);
    if (win) {
      finishGame(win);
      return;
    }
  }

  if (phase === 'place' && playerPlaced === TOKENS_PER_PLAYER && aiPlaced === TOKENS_PER_PLAYER) {
    phase = 'move';
  }

  currentTurn = owner === 'player' ? 'ai' : 'player';
  updateHud();
  renderBoard();

  if (currentTurn === 'ai') {
    statusText.textContent = phase === 'place' ? 'AI 배치 중' : 'AI 이동 중';
    scheduleAiTurn();
  } else {
    statusText.textContent =
      phase === 'place' ? '빈 칸 클릭하여 파란 단추 배치' : '파란 단추 선택 후 인접 빈 칸 이동';
  }
}

function handleCellClick(r, c) {
  const mySide = isMp() ? myMpSide() : 'player';
  if (isMp()) {
    if (gameOver || !isMyMpTurn()) return;
  } else {
    if (gameOver || currentTurn !== 'player') return;
  }

  if (phase === 'place') {
    if (board[r][c] !== null) return;
    const nextBoard = board.map((row) => [...row]);
    nextBoard[r][c] = mySide;
    if (checkTeekoWin(nextBoard, mySide)) {
      statusText.textContent = '배치 단계 즉시 승리 불가 / 다른 칸 선택';
      return;
    }
    if (isMp()) {
      const nextP = mySide === 'player' ? playerPlaced + 1 : playerPlaced;
      const nextA = mySide === 'ai' ? aiPlaced + 1 : aiPlaced;
      const nextPhase = nextP === TOKENS_PER_PLAYER && nextA === TOKENS_PER_PLAYER ? 'move' : 'place';
      const oppId = mpRoom.p1Id === mpUser.uid ? mpRoom.p2Id : mpRoom.p1Id;
      updateRoom(urlRoomId, {
        stateJson: JSON.stringify({ board: nextBoard.flat(), playerPlaced: nextP, aiPlaced: nextA, phase: nextPhase, winInfo: null }),
        turnId: oppId,
      });
      return;
    }
    board[r][c] = 'player';
    playerPlaced++;
    afterAction('player');
    return;
  }

  // 이동 단계
  if (board[r][c] === mySide) {
    const moves = getAdjacentEmpty(board, r, c);
    if (moves.length === 0) {
      statusText.textContent = '주변 빈 칸 없음 / 다른 말 선택';
      return;
    }
    selectedCell = { r, c };
    statusText.textContent = '표시된 인접 빈 칸 클릭 이동';
    renderBoard();
    return;
  }

  if (selectedCell && board[r][c] === null) {
    const dr = Math.abs(r - selectedCell.r);
    const dc = Math.abs(c - selectedCell.c);
    if (dr <= 1 && dc <= 1 && (dr + dc > 0)) {
      if (isMp()) {
        const nextBoard = board.map((row) => [...row]);
        nextBoard[selectedCell.r][selectedCell.c] = null;
        nextBoard[r][c] = mySide;
        selectedCell = null;
        const win = checkTeekoWin(nextBoard, mySide);
        const oppId = mpRoom.p1Id === mpUser.uid ? mpRoom.p2Id : mpRoom.p1Id;
        const stateJson = JSON.stringify({ board: nextBoard.flat(), playerPlaced, aiPlaced, phase: 'move', winInfo: win || null });
        if (win) updateRoom(urlRoomId, { stateJson, status: 'finished', winnerId: mpUser.uid });
        else updateRoom(urlRoomId, { stateJson, turnId: oppId });
        return;
      }
      board[selectedCell.r][selectedCell.c] = null;
      board[r][c] = 'player';
      selectedCell = null;
      afterAction('player');
    }
  }
}

function scheduleAiTurn() {
  if (aiTimer !== null) clearTimeout(aiTimer);
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (gameOver || currentTurn !== 'ai') return;

    if (phase === 'place') {
      const pick = chooseAiPlacement(board, aiDifficulty);
      if (pick) {
        board[pick.r][pick.c] = 'ai';
        aiPlaced++;
        afterAction('ai');
      }
    } else {
      const move = chooseAiMove(board, aiDifficulty);
      if (move) {
        board[move.fromR][move.fromC] = null;
        board[move.toR][move.toC] = 'ai';
        afterAction('ai');
      }
    }
  }, 380);
}

// 파란 단추 말 (책 원본)
function drawBlueButton(cx, cy, isSelected) {
  const g = createSvgEl('g', { 'pointer-events': 'none' });
  g.appendChild(
    createSvgEl('circle', {
      cx,
      cy,
      r: 22,
      fill: '#bae6fd',
      stroke: isSelected ? '#0f172a' : '#0369a1',
      'stroke-width': isSelected ? 3.5 : 2.6,
    })
  );
  g.appendChild(
    createSvgEl('circle', { cx, cy, r: 16, fill: 'none', stroke: 'rgba(3,105,161,0.35)', 'stroke-width': 1.4 })
  );
  // 단추 구멍 4개
  const off = 4.5;
  for (const [dx, dy] of [[-off, -off], [off, -off], [-off, off], [off, off]]) {
    g.appendChild(createSvgEl('circle', { cx: cx + dx, cy: cy + dy, r: 2.1, fill: '#0c4a6e' }));
  }
  return g;
}

// 분홍 클립 말 (책 원본)
function drawPinkClip(cx, cy) {
  const g = createSvgEl('g', {
    fill: 'none',
    stroke: '#db2777',
    'stroke-width': 3.2,
    'stroke-linecap': 'round',
    'pointer-events': 'none',
  });
  g.appendChild(createSvgEl('rect', { x: cx - 8.5, y: cy - 20, width: 17, height: 40, rx: 8.5 }));
  g.appendChild(createSvgEl('rect', { x: cx - 4.2, y: cy - 12, width: 8.4, height: 22, rx: 4.2, 'stroke-width': 2.2 }));
  return g;
}

function renderBoard() {
  boardSvg.innerHTML = '';
  const end = BOARD_PAD + SIZE * CELL;

  // 승리 정사각형/직선 배경 강조
  if (winInfo) {
    const color = winInfo.owner === 'player' ? 'rgba(2, 132, 199, 0.16)' : 'rgba(219, 39, 119, 0.16)';
    const stroke = winInfo.owner === 'player' ? '#0284c7' : '#db2777';

    if (winInfo.kind === 'square') {
      const [tl, , br] = winInfo.cells;
      boardSvg.appendChild(
        createSvgEl('rect', {
          x: BOARD_PAD + tl.c * CELL + CELL / 2,
          y: BOARD_PAD + tl.r * CELL + CELL / 2,
          width: (br.c - tl.c) * CELL,
          height: (br.r - tl.r) * CELL,
          fill: color,
          stroke,
          'stroke-width': 3,
          'stroke-dasharray': '7 4',
        })
      );
    } else {
      for (const pt of winInfo.cells) {
        boardSvg.appendChild(
          createSvgEl('rect', {
            x: BOARD_PAD + pt.c * CELL + 2,
            y: BOARD_PAD + pt.r * CELL + 2,
            width: CELL - 4,
            height: CELL - 4,
            fill: color,
          })
        );
      }
      const first = winInfo.cells[0];
      const last = winInfo.cells[3];
      boardSvg.appendChild(
        createSvgEl('line', {
          x1: BOARD_PAD + first.c * CELL + CELL / 2,
          y1: BOARD_PAD + first.r * CELL + CELL / 2,
          x2: BOARD_PAD + last.c * CELL + CELL / 2,
          y2: BOARD_PAD + last.r * CELL + CELL / 2,
          stroke,
          'stroke-width': 4,
          'stroke-linecap': 'round',
        })
      );
    }
  }

  // 이동 가능 인접 빈 칸 표시
  const mySide = isMp() ? myMpSide() : 'player';
  const myTurnNow = isMp() ? isMyMpTurn() : currentTurn === 'player';
  const targets = new Set();
  if (!gameOver && myTurnNow && phase === 'move' && selectedCell) {
    for (const m of getAdjacentEmpty(board, selectedCell.r, selectedCell.c)) {
      targets.add(`${m.toR},${m.toC}`);
      boardSvg.appendChild(
        createSvgEl('rect', {
          x: BOARD_PAD + m.toC * CELL + 4,
          y: BOARD_PAD + m.toR * CELL + 4,
          width: CELL - 8,
          height: CELL - 8,
          rx: 8,
          fill: 'rgba(2, 132, 199, 0.14)',
          stroke: '#0284c7',
          'stroke-width': 2,
          'stroke-dasharray': '4 3',
        })
      );
    }
  }

  // 격자 선
  const gridG = createSvgEl('g', { stroke: '#52525b', 'stroke-width': 2.2 });
  for (let i = 0; i <= SIZE; i++) {
    const p = BOARD_PAD + i * CELL;
    gridG.appendChild(createSvgEl('line', { x1: p, y1: BOARD_PAD, x2: p, y2: end }));
    gridG.appendChild(createSvgEl('line', { x1: BOARD_PAD, y1: p, x2: end, y2: p }));
  }
  boardSvg.appendChild(gridG);

  // 말 및 클릭 영역
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const val = board[r][c];
      const cx = BOARD_PAD + c * CELL + CELL / 2;
      const cy = BOARD_PAD + r * CELL + CELL / 2;

      if (val === 'player') {
        const sel = selectedCell && selectedCell.r === r && selectedCell.c === c;
        boardSvg.appendChild(drawBlueButton(cx, cy, sel));
      } else if (val === 'ai') {
        boardSvg.appendChild(drawPinkClip(cx, cy));
      }

      const canClick =
        !gameOver &&
        myTurnNow &&
        ((phase === 'place' && val === null) ||
          (phase === 'move' && (val === mySide || targets.has(`${r},${c}`))));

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
          handleCellClick(r, c);
        });
      }
      boardSvg.appendChild(hit);
    }
  }
}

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
  diffGroup.closest('.option-group').classList.add('hidden');
  statusText.textContent = '로그인 확인 중...';

  const mpLobby = createMpLobby({
    gameTitle: '티코 (Teeko)',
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
        stateJson: JSON.stringify({ board: Array(SIZE * SIZE).fill(null), playerPlaced: 0, aiPlaced: 0, phase: 'place', winInfo: null }),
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
      if (room.p2Id === user.uid && !room.p2Name && prof) updateRoom(urlRoomId, { p2Name: prof.nickname || prof.username });
      const st = parseRoomState(room);
      const flat = Array.isArray(st.board) && st.board.length === SIZE * SIZE ? st.board : Array(SIZE * SIZE).fill(null);
      board = Array.from({ length: SIZE }, (_, r) => Array.from({ length: SIZE }, (_, c) => flat[r * SIZE + c] || null));
      playerPlaced = Number(st.playerPlaced) || 0;
      aiPlaced = Number(st.aiPlaced) || 0;
      phase = st.phase || 'place';
      winInfo = st.winInfo || null;
      gameOver = room.status === 'finished';

      hudPCount.textContent = `${playerPlaced} / ${TOKENS_PER_PLAYER}`;
      hudACount.textContent = `${aiPlaced} / ${TOKENS_PER_PLAYER}`;
      hudPhase.textContent = gameOver ? '종료' : phase === 'place' ? '배치 단계' : '이동 단계';

      if (gameOver) {
        const won = room.winnerId === user.uid;
        resultTitle.textContent = won ? '승리' : '패배';
        resultDetail.textContent = winInfo?.kind === 'line' ? '직선 4목 완성' : '정사각형 완성';
        hudTurn.textContent = resultTitle.textContent;
        statusText.textContent = resultTitle.textContent;
        resultBanner.classList.remove('hidden');
        if (mpRecordedKey !== `${urlRoomId}_${playerPlaced}_${aiPlaced}`) {
          mpRecordedKey = `${urlRoomId}_${playerPlaced}_${aiPlaced}`;
          recordMatchResult(user.uid, won ? 'win' : 'loss');
        }
      } else {
        resultBanner.classList.add('hidden');
        const myTurn = isMyMpTurn();
        const myLabel = myMpSide() === 'player' ? '파랑' : '분홍';
        const oppName = room.p1Id === user.uid ? (room.p2Name || '상대') : (room.p1Name || '상대');
        hudTurn.textContent = myTurn ? `내 차례 (${myLabel})` : `${oppName} 차례`;
        statusText.textContent = myTurn
          ? (phase === 'place' ? `빈 칸 클릭하여 ${myLabel} 배치` : `${myLabel} 말 선택 후 인접 이동`)
          : `${oppName} 선택 대기 중...`;
      }
      renderBoard();
    });
  });
}

if (isMp()) initMp();
else startNewGame();
