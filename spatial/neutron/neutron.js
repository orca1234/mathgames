/**
 * 중성자(Neutron) 메인 게임 모듈
 * 책 원본: 노란 원판 5개(플레이어, 아래), 회색 클립 5개(AI, 위), 파란 중성자(N) 중앙
 */

import {
  SIZE,
  chooseAiTurn,
  findNeutron,
  getNeutronMoves,
  getPieceSlideMoves,
} from './ai.js';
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
const BOARD_SIZE = 400;
const BOARD_PAD = 12;
const CELL = (BOARD_SIZE - BOARD_PAD * 2) / SIZE;

// DOM 요소
const tabPlay = document.getElementById('tab-play');
const tabRules = document.getElementById('tab-rules');
const panelPlay = document.getElementById('panel-play');
const panelRules = document.getElementById('panel-rules');

const orderGroup = document.getElementById('order-group');
const diffGroup = document.getElementById('diff-group');
const btnNewGame = document.getElementById('btn-new-game');

const hudTurn = document.getElementById('hud-turn');
const hudStep = document.getElementById('hud-step');
const statusText = document.getElementById('status-text');
const boardSvg = document.getElementById('board-svg');

const resultBanner = document.getElementById('result-banner');
const resultTitle = document.getElementById('result-title');
const resultDetail = document.getElementById('result-detail');
const btnResultRetry = document.getElementById('btn-result-retry');

// 상태
let turnOrderPref = 'player';
let aiDifficulty = 'normal';
let board = [];
let currentTurn = 'player';
let turnStep = 'piece'; // 첫 수 예외: 'piece'만 수행, 이후 'neutron' -> 'piece'
let selectedPiece = null;
let lastArrow = null; // { fromR, fromC, toR, toC }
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
function myMpSide() { return mpRoom && mpUser && mpRoom.p1Id === mpUser.uid ? 'player' : 'ai'; }

function makeInitialNeutronBoard() {
  const b = Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
  for (let c = 0; c < SIZE; c++) {
    b[0][c] = 'ai';
    b[SIZE - 1][c] = 'player';
  }
  b[2][2] = 'N';
  return b;
}

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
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
  if (aiTimer !== null) {
    clearTimeout(aiTimer);
    aiTimer = null;
  }

  board = Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
  for (let c = 0; c < SIZE; c++) {
    board[0][c] = 'ai';
    board[SIZE - 1][c] = 'player';
  }
  board[2][2] = 'N';

  currentTurn = turnOrderPref === 'random' ? (Math.random() < 0.5 ? 'player' : 'ai') : turnOrderPref;
  turnStep = 'piece'; // 책 규칙: 선공 첫 수 중성자 제외
  selectedPiece = null;
  lastArrow = null;
  gameOver = false;

  resultBanner.classList.add('hidden');
  updateHud();
  renderBoard();

  if (currentTurn === 'ai') {
    const prefix = turnOrderPref === 'random' ? '랜덤 결과: AI 선공 / ' : '';
    statusText.textContent = `${prefix}AI 첫 수: 회색 말 이동 중`;
    aiTimer = setTimeout(() => {
      aiTimer = null;
      if (gameOver) return;
      const aiPieces = [];
      for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
          if (board[r][c] === 'ai') {
            for (const m of getPieceSlideMoves(board, r, c)) aiPieces.push(m);
          }
        }
      }
      if (aiPieces.length > 0) {
        const pm = aiPieces[Math.floor(Math.random() * aiPieces.length)];
        board[pm.fromR][pm.fromC] = null;
        board[pm.toR][pm.toC] = 'ai';
        lastArrow = pm;
      }
      currentTurn = 'player';
      turnStep = 'neutron';
      statusText.textContent = '파란 중성자(N) 1칸 이동';
      updateHud();
      renderBoard();
    }, 420);
  } else {
    const prefix = turnOrderPref === 'random' ? '랜덤 결과: 내 선공 / ' : '';
    statusText.textContent = `${prefix}첫 수: 노란 말 1개 선택 후 끝까지 이동`;
  }
}

function updateHud() {
  if (gameOver) {
    hudTurn.textContent = resultTitle.textContent;
    hudStep.textContent = '종료';
    return;
  }

  hudTurn.textContent = currentTurn === 'player' ? '플레이어 (노랑)' : 'AI (회색)';
  if (currentTurn === 'player') {
    hudStep.textContent = turnStep === 'neutron' ? '1단계: 중성자 이동' : '2단계: 내 말 이동';
  } else {
    hudStep.textContent = 'AI 진행 중';
  }
}

function finishGame(winner, reason) {
  gameOver = true;
  selectedPiece = null;
  resultTitle.textContent = winner === 'player' ? '플레이어 승리' : 'AI 승리';
  resultDetail.textContent = reason;
  statusText.textContent = `${resultTitle.textContent} / ${reason}`;
  resultBanner.classList.remove('hidden');
  updateHud();
  renderBoard();
}

function checkNeutronWin(nextOwner) {
  const n = findNeutron(board);
  if (!n) return false;
  if (n.r === SIZE - 1) {
    finishGame('player', '중성자 노랑 홈 도달');
    return true;
  }
  if (n.r === 0) {
    finishGame('ai', '중성자 회색 홈 도달');
    return true;
  }
  if (getNeutronMoves(board).length === 0) {
    const winner = nextOwner === 'player' ? 'ai' : 'player';
    finishGame(winner, '중성자 이동 불가');
    return true;
  }
  return false;
}

async function handleCellClick(r, c) {
  if (isMp()) {
    if (gameOver || !isMyMpTurn()) return;
    const mySide = myMpSide();
    const oppId = mpRoom.p1Id === mpUser.uid ? mpRoom.p2Id : mpRoom.p1Id;

    if (turnStep === 'neutron') {
      const nMoves = getNeutronMoves(board);
      const match = nMoves.find((m) => m.toR === r && m.toC === c);
      if (!match) return;
      const nextBoard = board.map((row) => row.slice());
      nextBoard[match.fromR][match.fromC] = null;
      nextBoard[match.toR][match.toC] = 'N';
      const n = findNeutron(nextBoard);
      let winnerId = null;
      if (n.r === SIZE - 1) winnerId = mpRoom.p1Id;
      else if (n.r === 0) winnerId = mpRoom.p2Id;
      await updateRoom(urlRoomId, {
        stateJson: JSON.stringify({ board: nextBoard, turnStep: 'piece', lastArrow: match }),
        turnId: winnerId ? null : mpUser.uid,
        winnerId,
        status: winnerId ? 'finished' : 'playing',
      });
      return;
    }

    if (board[r][c] === mySide) {
      const slides = getPieceSlideMoves(board, r, c);
      if (slides.length === 0) { statusText.textContent = '이동 불가 말 / 다른 말 선택'; return; }
      selectedPiece = { r, c };
      statusText.textContent = '표시된 끝 칸 클릭 이동';
      renderBoard();
      return;
    }

    if (selectedPiece && board[r][c] === null) {
      const slides = getPieceSlideMoves(board, selectedPiece.r, selectedPiece.c);
      const match = slides.find((m) => m.toR === r && m.toC === c);
      if (!match) return;
      const nextBoard = board.map((row) => row.slice());
      nextBoard[match.fromR][match.fromC] = null;
      nextBoard[match.toR][match.toC] = mySide;
      selectedPiece = null;
      const oppHasNeutron = getNeutronMoves(nextBoard).length > 0;
      const winnerId = oppHasNeutron ? null : mpUser.uid;
      await updateRoom(urlRoomId, {
        stateJson: JSON.stringify({ board: nextBoard, turnStep: 'neutron', lastArrow: match }),
        turnId: winnerId ? null : oppId,
        winnerId,
        status: winnerId ? 'finished' : 'playing',
      });
    }
    return;
  }

  if (gameOver || currentTurn !== 'player') return;

  if (turnStep === 'neutron') {
    const nMoves = getNeutronMoves(board);
    const match = nMoves.find((m) => m.toR === r && m.toC === c);
    if (!match) return;

    board[match.fromR][match.fromC] = null;
    board[match.toR][match.toC] = 'N';
    lastArrow = match;
    if (checkNeutronWin('player')) return;

    turnStep = 'piece';
    selectedPiece = null;
    statusText.textContent = '노란 말 1개 선택 후 끝까지 이동';
    updateHud();
    renderBoard();
    return;
  }

  // 말 이동 단계
  if (board[r][c] === 'player') {
    const slides = getPieceSlideMoves(board, r, c);
    if (slides.length === 0) {
      statusText.textContent = '이동 불가 말 / 다른 노란 말 선택';
      return;
    }
    selectedPiece = { r, c };
    statusText.textContent = '표시된 끝 칸 클릭 이동';
    renderBoard();
    return;
  }

  if (selectedPiece && board[r][c] === null) {
    const slides = getPieceSlideMoves(board, selectedPiece.r, selectedPiece.c);
    const match = slides.find((m) => m.toR === r && m.toC === c);
    if (!match) return;

    board[match.fromR][match.fromC] = null;
    board[match.toR][match.toC] = 'player';
    lastArrow = match;
    selectedPiece = null;

    if (checkNeutronWin('ai')) return;

    currentTurn = 'ai';
    turnStep = 'neutron';
    statusText.textContent = 'AI 중성자 이동 중';
    updateHud();
    renderBoard();
    scheduleAiTurn();
  }
}

function scheduleAiTurn() {
  if (aiTimer !== null) clearTimeout(aiTimer);
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (gameOver || currentTurn !== 'ai') return;
    const turn = chooseAiTurn(board, aiDifficulty);
    if (!turn) {
      finishGame('player', 'AI 이동 불가');
      return;
    }

    // 1단계: 중성자 이동
    const nm = turn.nMove;
    board[nm.fromR][nm.fromC] = null;
    board[nm.toR][nm.toC] = 'N';
    lastArrow = nm;
    renderBoard();

    if (turn.instantWin || checkNeutronWin('ai')) return;

    // 2단계: AI 말 이동
    aiTimer = setTimeout(() => {
      aiTimer = null;
      if (gameOver) return;
      const pm = turn.pMove;
      if (pm) {
        board[pm.fromR][pm.fromC] = null;
        board[pm.toR][pm.toC] = 'ai';
        lastArrow = pm;
      }
      if (checkNeutronWin('player')) return;

      currentTurn = 'player';
      turnStep = 'neutron';
      statusText.textContent = '파란 중성자(N) 1칸 이동';
      updateHud();
      renderBoard();
    }, 380);
  }, 420);
}

// 회색 클립형 AI 말 그리기 (책 원본 스타일)
function drawPaperclipPiece(cx, cy) {
  const g = createSvgEl('g', {
    fill: 'none',
    stroke: '#64748b',
    'stroke-width': 3,
    'stroke-linecap': 'round',
    'pointer-events': 'none',
  });
  g.appendChild(createSvgEl('rect', { x: cx - 8, y: cy - 19, width: 16, height: 38, rx: 8 }));
  g.appendChild(createSvgEl('rect', { x: cx - 4, y: cy - 12, width: 8, height: 22, rx: 4, 'stroke-width': 2.2 }));
  return g;
}

// 노란 원판형 플레이어 말 그리기 (책 원본 스타일)
function drawYellowCoinPiece(cx, cy, isSelected) {
  const g = createSvgEl('g', { 'pointer-events': 'none' });
  g.appendChild(
    createSvgEl('circle', {
      cx,
      cy,
      r: 21,
      fill: '#fef08a',
      stroke: isSelected ? '#0284c7' : '#a16207',
      'stroke-width': isSelected ? 3.5 : 2.6,
    })
  );
  g.appendChild(
    createSvgEl('circle', {
      cx,
      cy,
      r: 15,
      fill: 'none',
      stroke: 'rgba(161, 98, 7, 0.35)',
      'stroke-width': 1.4,
    })
  );
  return g;
}

// 파란 중성자 말 그리기
function drawNeutronPiece(cx, cy, highlight) {
  const g = createSvgEl('g', { 'pointer-events': 'none' });
  g.appendChild(
    createSvgEl('circle', {
      cx,
      cy,
      r: 21,
      fill: '#38bdf8',
      stroke: highlight ? '#0f172a' : '#0369a1',
      'stroke-width': highlight ? 3.4 : 2.6,
    })
  );
  const txt = createSvgEl('text', {
    x: cx,
    y: cy + 7,
    'text-anchor': 'middle',
    'font-size': 20,
    'font-weight': 800,
    fill: '#0c4a6e',
  });
  txt.textContent = 'N';
  g.appendChild(txt);
  return g;
}

function renderBoard() {
  boardSvg.innerHTML = '';
  const end = BOARD_PAD + SIZE * CELL;

  // 홈 줄 배경 강조
  boardSvg.appendChild(
    createSvgEl('rect', { x: BOARD_PAD, y: BOARD_PAD, width: SIZE * CELL, height: CELL, fill: 'rgba(100, 116, 139, 0.11)' })
  );
  boardSvg.appendChild(
    createSvgEl('rect', { x: BOARD_PAD, y: BOARD_PAD + (SIZE - 1) * CELL, width: SIZE * CELL, height: CELL, fill: 'rgba(250, 204, 21, 0.14)' })
  );

  // 이동 가능 대상 계산
  const targetSet = new Set();
  const activeSide = isMp() ? myMpSide() : 'player';
  const myTurnNow = isMp() ? isMyMpTurn() : currentTurn === 'player';
  if (!gameOver && myTurnNow) {
    if (turnStep === 'neutron') {
      for (const m of getNeutronMoves(board)) {
        targetSet.add(`${m.toR},${m.toC}`);
      }
    } else if (selectedPiece) {
      for (const m of getPieceSlideMoves(board, selectedPiece.r, selectedPiece.c)) {
        targetSet.add(`${m.toR},${m.toC}`);
      }
    }
  }

  // 대상 칸 하이라이트
  for (const key of targetSet) {
    const [tr, tc] = key.split(',').map(Number);
    const fill = turnStep === 'neutron' ? 'rgba(56, 189, 248, 0.22)' : 'rgba(250, 204, 21, 0.26)';
    const stroke = turnStep === 'neutron' ? '#0284c7' : '#ca8a04';
    boardSvg.appendChild(
      createSvgEl('rect', {
        x: BOARD_PAD + tc * CELL + 3,
        y: BOARD_PAD + tr * CELL + 3,
        width: CELL - 6,
        height: CELL - 6,
        rx: 8,
        fill,
        stroke,
        'stroke-width': 2,
        'stroke-dasharray': '5 3',
      })
    );
  }

  // 격자 선
  const gridG = createSvgEl('g', { stroke: '#52525b', 'stroke-width': 2.2 });
  for (let i = 0; i <= SIZE; i++) {
    const p = BOARD_PAD + i * CELL;
    gridG.appendChild(createSvgEl('line', { x1: p, y1: BOARD_PAD, x2: p, y2: end }));
    gridG.appendChild(createSvgEl('line', { x1: BOARD_PAD, y1: p, x2: end, y2: p }));
  }
  boardSvg.appendChild(gridG);

  // 직전 이동 빨간 화살표 (책 원본 스타일)
  if (lastArrow) {
    const defs = createSvgEl('defs');
    const marker = createSvgEl('marker', {
      id: 'arrowHead',
      markerWidth: 8,
      markerHeight: 8,
      refX: 6,
      refY: 4,
      orient: 'auto',
    });
    marker.appendChild(createSvgEl('path', { d: 'M 0 0 L 8 4 L 0 8 z', fill: '#dc2626' }));
    defs.appendChild(marker);
    boardSvg.appendChild(defs);

    const x1 = BOARD_PAD + lastArrow.fromC * CELL + CELL / 2;
    const y1 = BOARD_PAD + lastArrow.fromR * CELL + CELL / 2;
    const x2 = BOARD_PAD + lastArrow.toC * CELL + CELL / 2;
    const y2 = BOARD_PAD + lastArrow.toR * CELL + CELL / 2;
    boardSvg.appendChild(
      createSvgEl('line', {
        x1,
        y1,
        x2,
        y2,
        stroke: 'rgba(220, 38, 38, 0.72)',
        'stroke-width': 2.6,
        'marker-end': 'url(#arrowHead)',
        'pointer-events': 'none',
      })
    );
  }

  // 말 렌더링 + 클릭 영역
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const val = board[r][c];
      const cx = BOARD_PAD + c * CELL + CELL / 2;
      const cy = BOARD_PAD + r * CELL + CELL / 2;

      if (val === 'ai') {
        boardSvg.appendChild(drawPaperclipPiece(cx, cy));
      } else if (val === 'player') {
        const sel = selectedPiece && selectedPiece.r === r && selectedPiece.c === c;
        boardSvg.appendChild(drawYellowCoinPiece(cx, cy, sel));
      } else if (val === 'N') {
        const highlight = !gameOver && currentTurn === 'player' && turnStep === 'neutron';
        boardSvg.appendChild(drawNeutronPiece(cx, cy, highlight));
      }

      const canClick =
        !gameOver &&
        myTurnNow &&
        (targetSet.has(`${r},${c}`) || (turnStep === 'piece' && val === activeSide));

      const hit = createSvgEl('rect', {
        x: BOARD_PAD + c * CELL,
        y: BOARD_PAD + r * CELL,
        width: CELL,
        height: CELL,
        class: `cell-hit ${canClick ? '' : 'disabled'}`,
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

// 초기 시작 (멀티플레이 감지)
function initMp() {
  orderGroup.closest('.option-group').classList.add('hidden');
  diffGroup.closest('.option-group').classList.add('hidden');
  statusText.textContent = '로그인 확인 중...';

  const mpLobby = createMpLobby({
    gameTitle: '중성자',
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
        stateJson: JSON.stringify({ board: makeInitialNeutronBoard(), turnStep: 'piece', lastArrow: null }),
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
      board = Array.isArray(st.board) && st.board.length === SIZE ? st.board : makeInitialNeutronBoard();
      turnStep = st.turnStep || 'piece';
      lastArrow = st.lastArrow || null;
      gameOver = room.status === 'finished';

      if (gameOver) {
        const won = room.winnerId === user.uid;
        resultTitle.textContent = won ? '승리' : '패배';
        resultDetail.textContent = won ? '중성자 승부 결정' : '상대 승리';
        hudTurn.textContent = resultTitle.textContent;
        hudStep.textContent = '종료';
        statusText.textContent = resultTitle.textContent;
        resultBanner.classList.remove('hidden');
        if (mpRecordedKey !== `${urlRoomId}_${lastArrow?.toR}_${lastArrow?.toC}`) {
          mpRecordedKey = `${urlRoomId}_${lastArrow?.toR}_${lastArrow?.toC}`;
          recordMatchResult(user.uid, won ? 'win' : 'loss');
        }
      } else {
        resultBanner.classList.add('hidden');
        const myTurn = isMyMpTurn();
        const label = myMpSide() === 'player' ? '노랑' : '회색';
        hudTurn.textContent = myTurn ? `내 차례 (${label})` : '상대 차례';
        hudStep.textContent = myTurn ? (turnStep === 'neutron' ? '1단계: 중성자 이동' : '2단계: 내 말 이동') : '상대 대기 중';
        statusText.textContent = myTurn
          ? (turnStep === 'neutron' ? '파란 중성자(N) 1칸 이동' : `${label} 말 선택 후 끝까지 이동`)
          : '상대 선택 대기 중...';
      }
      renderBoard();
    });
  });
}

if (isMp()) initMp();
else startNewGame();
