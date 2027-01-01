/**
 * 예언(Prophecies) 메인 게임 모듈
 * 4행 x 5열, 중복 금지, 자동 X, 종료 시 한 줄씩 점수 집계 연출
 */

import {
  COLS,
  ROWS,
  applyAutoXs,
  chooseAiMove,
  getEmptyCells,
  getValidNumbers,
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
const PAD_X = 24;
const PAD_Y = 20;
const CELL_W = 68;
const CELL_H = 62;

// DOM 요소
const tabPlay = document.getElementById('tab-play');
const tabRules = document.getElementById('tab-rules');
const panelPlay = document.getElementById('panel-play');
const panelRules = document.getElementById('panel-rules');

const orderGroup = document.getElementById('order-group');
const diffGroup = document.getElementById('diff-group');
const btnNewGame = document.getElementById('btn-new-game');
const paletteBar = document.getElementById('palette-bar');

const hudTurn = document.getElementById('hud-turn');
const hudPlayerScore = document.getElementById('hud-player-score');
const hudAiScore = document.getElementById('hud-ai-score');
const hudEmpty = document.getElementById('hud-empty');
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
let selectedTool = { kind: 'num', value: 1 };
let playerScore = 0;
let aiScore = 0;
let scoringPhase = false;
let gameOver = false;
let aiTimer = null;
let scoreTimer = null;

// 줄별 집계 표시 상태
let activeLine = null; // { isRow: bool, index: number, count: number, matched: bool }
let rowBadges = new Array(ROWS).fill(null); // { count, matched }
let colBadges = new Array(COLS).fill(null);
let matchedCells = new Set(); // "r,c" -> 적중 동그라미 누적 표시

// 멀티플레이 상태
const urlRoomId = new URLSearchParams(window.location.search).get('room');
let mpUser = null;
let mpRoom = null;
let mpUnsub = null;
let mpRecordedKey = null;
let mpScoredRoomKey = null;

function isMp() { return Boolean(urlRoomId); }
function myMpSide() { return mpRoom && mpUser && mpRoom.p1Id === mpUser.uid ? 'player' : 'ai'; }
function isMyMpTurn() { return Boolean(mpRoom && mpUser && mpRoom.status === 'playing' && mpRoom.phase !== 'setup' && mpRoom.turnId === mpUser.uid); }

function calcPropheciesScores(b) {
  let p = 0;
  let a = 0;
  for (let r = 0; r < ROWS; r++) {
    let cnt = 0;
    for (let c = 0; c < COLS; c++) if (b[r][c]?.kind === 'num') cnt++;
    for (let c = 0; c < COLS; c++) {
      if (b[r][c]?.kind === 'num' && b[r][c].value === cnt) {
        if (b[r][c].owner === 'player') p += cnt;
        else a += cnt;
      }
    }
  }
  for (let c = 0; c < COLS; c++) {
    let cnt = 0;
    for (let r = 0; r < ROWS; r++) if (b[r][c]?.kind === 'num') cnt++;
    for (let r = 0; r < ROWS; r++) {
      if (b[r][c]?.kind === 'num' && b[r][c].value === cnt) {
        if (b[r][c].owner === 'player') p += cnt;
        else a += cnt;
      }
    }
  }
  return { p, a };
}

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function clearTimers() {
  if (aiTimer !== null) {
    clearTimeout(aiTimer);
    aiTimer = null;
  }
  if (scoreTimer !== null) {
    clearTimeout(scoreTimer);
    scoreTimer = null;
  }
}

function startNewGame() {
  if (isMp()) {
    if (!mpRoom || !mpUser) return;
    clearTimers();
    mpScoredRoomKey = null;
    mpRecordedKey = null;
    updateRoom(urlRoomId, {
      phase: 'setup', voteP1: null, voteP2: null,
      winnerId: null,
      status: 'playing',
    });
    return;
  }
  clearTimers();
  board = Array.from({ length: ROWS }, () => new Array(COLS).fill(null));
  currentTurn = turnOrderPref === 'random' ? (Math.random() < 0.5 ? 'player' : 'ai') : turnOrderPref;
  playerScore = 0;
  aiScore = 0;
  scoringPhase = false;
  gameOver = false;
  activeLine = null;
  rowBadges = new Array(ROWS).fill(null);
  colBadges = new Array(COLS).fill(null);
  matchedCells = new Set();

  resultBanner.classList.add('hidden');
  paletteBar.classList.remove('hidden');
  updateHud();
  renderBoard();
  if (currentTurn === 'ai') {
    const prefix = turnOrderPref === 'random' ? '랜덤 결과: AI 선공 / ' : '';
    statusText.textContent = `${prefix}AI 선택 중`;
    scheduleAiTurn();
  } else {
    const prefix = turnOrderPref === 'random' ? '랜덤 결과: 내 선공 / ' : '';
    statusText.textContent = `${prefix}숫자 또는 X 선택 후 빈 칸 클릭`;
  }
}

function updateHud() {
  const empty = getEmptyCells(board).length;
  hudPlayerScore.textContent = String(playerScore);
  hudAiScore.textContent = String(aiScore);
  hudEmpty.textContent = String(empty);

  if (scoringPhase) {
    hudTurn.textContent = '점수 집계 중';
  } else if (gameOver) {
    hudTurn.textContent =
      playerScore > aiScore ? '플레이어 승리' : playerScore < aiScore ? 'AI 승리' : '무승부';
  } else {
    hudTurn.textContent = currentTurn === 'player' ? '플레이어 (빨강)' : 'AI (노랑)';
  }
}

function applyMove(r, c, tool, owner) {
  if (isMp()) {
    if (gameOver || scoringPhase || !isMyMpTurn() || owner !== myMpSide()) return;
    if (board[r][c] !== null) return;
    const nextBoard = board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
    if (tool.kind === 'num') {
      const valid = getValidNumbers(nextBoard, r, c);
      if (!valid.includes(tool.value)) {
        statusText.textContent = '같은 행·열 중복 숫자 불가';
        return;
      }
      nextBoard[r][c] = { kind: 'num', value: tool.value, owner };
    } else {
      nextBoard[r][c] = { kind: 'x', owner, auto: false };
    }
    applyAutoXs(nextBoard);
    const emptyLeft = getEmptyCells(nextBoard).length;
    const oppId = mpRoom.p1Id === mpUser.uid ? mpRoom.p2Id : mpRoom.p1Id;
    const stateJson = JSON.stringify({ board: nextBoard.flat() });
    if (emptyLeft === 0) {
      const { p, a } = calcPropheciesScores(nextBoard);
      const winnerId = p === a ? 'DRAW' : p > a ? mpRoom.p1Id : mpRoom.p2Id;
      updateRoom(urlRoomId, { stateJson, status: 'finished', winnerId });
    } else {
      updateRoom(urlRoomId, { stateJson, turnId: oppId });
    }
    return;
  }
  if (gameOver || scoringPhase || owner !== currentTurn) return;
  if (board[r][c] !== null) return;

  if (tool.kind === 'num') {
    const valid = getValidNumbers(board, r, c);
    if (!valid.includes(tool.value)) {
      if (owner === 'player') {
        statusText.textContent = '같은 행·열 중복 숫자 불가';
      }
      return;
    }
    board[r][c] = { kind: 'num', value: tool.value, owner };
  } else {
    board[r][c] = { kind: 'x', owner, auto: false };
  }

  const autoXs = applyAutoXs(board);
  const emptyLeft = getEmptyCells(board).length;

  if (emptyLeft === 0) {
    beginLineByLineScoring();
    return;
  }

  currentTurn = owner === 'player' ? 'ai' : 'player';
  if (currentTurn === 'ai') {
    statusText.textContent = autoXs.length > 0 ? `자동 X ${autoXs.length}칸 / AI 선택 중` : 'AI 선택 중';
    updateHud();
    renderBoard();
    scheduleAiTurn();
  } else {
    statusText.textContent = autoXs.length > 0 ? `자동 X ${autoXs.length}칸 / 내 차례` : '숫자 또는 X 선택 후 빈 칸 클릭';
    updateHud();
    renderBoard();
  }
}

function scheduleAiTurn() {
  if (aiTimer !== null) clearTimeout(aiTimer);
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (gameOver || scoringPhase || currentTurn !== 'ai') return;
    const move = chooseAiMove(board, aiDifficulty, 'ai');
    if (move) {
      applyMove(move.r, move.c, { kind: move.kind, value: move.value }, 'ai');
    }
  }, 420);
}

// 종료 시 한 줄씩 체크하며 점수 계산 연출
function beginLineByLineScoring() {
  scoringPhase = true;
  paletteBar.classList.add('hidden');
  updateHud();
  renderBoard();

  const lines = [];
  for (let r = 0; r < ROWS; r++) lines.push({ isRow: true, index: r });
  for (let c = 0; c < COLS; c++) lines.push({ isRow: false, index: c });

  let stepIdx = 0;

  function processNextLine() {
    if (stepIdx >= lines.length) {
      scoringPhase = false;
      gameOver = true;
      activeLine = null;
      const winText = isMp()
        ? (mpRoom?.winnerId === 'DRAW' ? '무승부' : mpRoom?.winnerId === mpUser?.uid ? '승리' : '패배')
        : (playerScore > aiScore ? '플레이어 승리' : playerScore < aiScore ? 'AI 승리' : '무승부');
      statusText.textContent = `집계 완료 / ${winText}`;
      resultTitle.textContent = winText;
      resultDetail.textContent = `빨강 ${playerScore}점 : 노랑 ${aiScore}점`;
      resultBanner.classList.remove('hidden');
      if (isMp() && mpRoom && mpUser && mpRecordedKey !== `${urlRoomId}_${mpRoom.updatedAt?.seconds || 1}`) {
        mpRecordedKey = `${urlRoomId}_${mpRoom.updatedAt?.seconds || 1}`;
        recordMatchResult(mpUser.uid, mpRoom.winnerId === 'DRAW' ? 'draw' : mpRoom.winnerId === mpUser.uid ? 'win' : 'loss');
      }
      updateHud();
      renderBoard();
      return;
    }

    const line = lines[stepIdx];
    const len = line.isRow ? COLS : ROWS;
    let numCount = 0;
    const numCells = [];

    for (let k = 0; k < len; k++) {
      const r = line.isRow ? line.index : k;
      const c = line.isRow ? k : line.index;
      const cell = board[r][c];
      if (cell && cell.kind === 'num') {
        numCount++;
        numCells.push({ r, c, value: cell.value, owner: cell.owner });
      }
    }

    let matchedInfo = null;
    for (const nc of numCells) {
      if (nc.value === numCount) {
        matchedInfo = nc;
        matchedCells.add(`${nc.r},${nc.c}`);
        if (nc.owner === 'player') playerScore += numCount;
        else if (nc.owner === 'ai') aiScore += numCount;
      }
    }

    activeLine = {
      isRow: line.isRow,
      index: line.index,
      count: numCount,
      matched: !!matchedInfo,
    };

    const badge = {
      count: numCount,
      owner: matchedInfo ? matchedInfo.owner : null,
      matched: !!matchedInfo,
    };
    if (line.isRow) rowBadges[line.index] = badge;
    else colBadges[line.index] = badge;

    const lineLabel = line.isRow ? `${line.index + 1}행` : `${line.index + 1}열`;
    if (matchedInfo) {
      const who = matchedInfo.owner === 'player' ? '빨강' : '노랑';
      statusText.textContent = `${lineLabel} 숫자 ${numCount}개 / ${who} +${numCount}점`;
    } else {
      statusText.textContent = `${lineLabel} 숫자 ${numCount}개 / 적중 없음`;
    }

    updateHud();
    renderBoard();
    stepIdx++;
    scoreTimer = setTimeout(processNextLine, 700);
  }

  scoreTimer = setTimeout(processNextLine, 350);
}

function renderBoard() {
  boardSvg.innerHTML = '';
  const gridW = COLS * CELL_W;
  const gridH = ROWS * CELL_H;

  // 집계 중인 줄 하이라이트
  if (activeLine) {
    if (activeLine.isRow) {
      boardSvg.appendChild(
        createSvgEl('rect', {
          x: PAD_X - 4,
          y: PAD_Y + activeLine.index * CELL_H - 2,
          width: gridW + 8,
          height: CELL_H + 4,
          rx: 8,
          fill: activeLine.matched ? 'rgba(22, 163, 74, 0.14)' : 'rgba(100, 116, 139, 0.1)',
          stroke: activeLine.matched ? '#16a34a' : '#64748b',
          'stroke-width': 2.2,
        })
      );
    } else {
      boardSvg.appendChild(
        createSvgEl('rect', {
          x: PAD_X + activeLine.index * CELL_W - 2,
          y: PAD_Y - 4,
          width: CELL_W + 4,
          height: gridH + 8,
          rx: 8,
          fill: activeLine.matched ? 'rgba(22, 163, 74, 0.14)' : 'rgba(100, 116, 139, 0.1)',
          stroke: activeLine.matched ? '#16a34a' : '#64748b',
          'stroke-width': 2.2,
        })
      );
    }
  }

  // 격자 선
  const gridG = createSvgEl('g', { stroke: '#64748b', 'stroke-width': 1.8 });
  gridG.appendChild(createSvgEl('rect', { x: PAD_X, y: PAD_Y, width: gridW, height: gridH, fill: 'none' }));
  for (let c = 1; c < COLS; c++) {
    const x = PAD_X + c * CELL_W;
    gridG.appendChild(createSvgEl('line', { x1: x, y1: PAD_Y, x2: x, y2: PAD_Y + gridH }));
  }
  for (let r = 1; r < ROWS; r++) {
    const y = PAD_Y + r * CELL_H;
    gridG.appendChild(createSvgEl('line', { x1: PAD_X, y1: y, x2: PAD_X + gridW, y2: y }));
  }
  boardSvg.appendChild(gridG);

  // 칸 내용 (숫자 / X / 적중 동그라미)
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = board[r][c];
      const cx = PAD_X + c * CELL_W + CELL_W / 2;
      const cy = PAD_Y + r * CELL_H + CELL_H / 2;

      if (cell) {
        if (cell.kind === 'num') {
          const isMatched = matchedCells.has(`${r},${c}`);
          const isPlayer = cell.owner === 'player';
          if (isMatched) {
            boardSvg.appendChild(
              createSvgEl('circle', {
                cx,
                cy,
                r: 22,
                fill: isPlayer ? 'rgba(225, 29, 72, 0.16)' : 'rgba(217, 119, 6, 0.18)',
                stroke: isPlayer ? '#e11d48' : '#d97706',
                'stroke-width': 2.8,
              })
            );
          }

          const txt = createSvgEl('text', {
            x: cx,
            y: cy + 9,
            'text-anchor': 'middle',
            'font-size': 26,
            'font-weight': 800,
            fill: isPlayer ? '#e11d48' : '#d97706',
          });
          txt.textContent = String(cell.value);
          boardSvg.appendChild(txt);
        } else {
          const txt = createSvgEl('text', {
            x: cx,
            y: cy + 8,
            'text-anchor': 'middle',
            'font-size': 22,
            'font-weight': 700,
            fill: cell.auto ? '#cbd5e1' : '#94a3b8',
          });
          txt.textContent = 'X';
          boardSvg.appendChild(txt);
        }
      } else {
        const canClick = !gameOver && !scoringPhase && (isMp() ? isMyMpTurn() : currentTurn === 'player');
        const hit = createSvgEl('rect', {
          x: PAD_X + c * CELL_W + 1,
          y: PAD_Y + r * CELL_H + 1,
          width: CELL_W - 2,
          height: CELL_H - 2,
          class: `cell-hit ${canClick ? 'hoverable' : 'disabled'}`,
        });
        if (canClick) {
          hit.addEventListener('click', (e) => {
            if (e.button !== 0) return;
            applyMove(r, c, selectedTool, isMp() ? myMpSide() : 'player');
          });
        }
        boardSvg.appendChild(hit);
      }
    }
  }

  // 행 오른쪽 집계 배지
  for (let r = 0; r < ROWS; r++) {
    const b = rowBadges[r];
    if (!b) continue;
    const bx = PAD_X + gridW + 12;
    const by = PAD_Y + r * CELL_H + CELL_H / 2 - 13;
    const bg = b.matched ? (b.owner === 'player' ? '#e11d48' : '#d97706') : '#94a3b8';

    boardSvg.appendChild(
      createSvgEl('rect', { x: bx, y: by, width: 72, height: 26, rx: 13, fill: bg })
    );
    const label = createSvgEl('text', {
      x: bx + 36,
      y: by + 17,
      'text-anchor': 'middle',
      'font-size': 11,
      'font-weight': 800,
      fill: '#ffffff',
    });
    label.textContent = b.matched ? `${b.count}개 +${b.count}` : `${b.count}개 (0)`;
    boardSvg.appendChild(label);
  }

  // 열 하단 집계 배지
  for (let c = 0; c < COLS; c++) {
    const b = colBadges[c];
    if (!b) continue;
    const bx = PAD_X + c * CELL_W + 4;
    const by = PAD_Y + gridH + 14;
    const bg = b.matched ? (b.owner === 'player' ? '#e11d48' : '#d97706') : '#94a3b8';

    boardSvg.appendChild(
      createSvgEl('rect', { x: bx, y: by, width: CELL_W - 8, height: 26, rx: 13, fill: bg })
    );
    const label = createSvgEl('text', {
      x: bx + (CELL_W - 8) / 2,
      y: by + 17,
      'text-anchor': 'middle',
      'font-size': 11,
      'font-weight': 800,
      fill: '#ffffff',
    });
    label.textContent = b.matched ? `+${b.count}` : `${b.count}`;
    boardSvg.appendChild(label);
  }
}

// 팔레트 선택
paletteBar.querySelectorAll('.pal-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    paletteBar.querySelectorAll('.pal-btn').forEach((b) => b.classList.toggle('active', b === btn));
    if (btn.dataset.kind === 'num') {
      selectedTool = { kind: 'num', value: parseInt(btn.dataset.val, 10) };
    } else {
      selectedTool = { kind: 'x', value: null };
    }
  });
});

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
    gameTitle: '예언 (Prophecies)',
    onUpdateSettings: (patch) => updateRoom(urlRoomId, patch),
    onStart: (r) => {
      const firstId = pickFirstTurnId(r);
      clearTimers();
      mpScoredRoomKey = null;
      mpRecordedKey = null;
      updateRoom(urlRoomId, {
        phase: 'playing',
        firstTurnId: firstId,
        turnId: firstId,
        winnerId: null,
        status: 'playing',
        stateJson: JSON.stringify({ board: Array(ROWS * COLS).fill(null) }),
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
      const flat = Array.isArray(st.board) && st.board.length === ROWS * COLS
        ? st.board
        : Array(ROWS * COLS).fill(null);
      board = Array.from({ length: ROWS }, (_, r) =>
        Array.from({ length: COLS }, (_, c) => flat[r * COLS + c] || null)
      );

      if (room.phase === 'setup') {
        clearTimers();
        playerScore = 0;
        aiScore = 0;
        scoringPhase = false;
        gameOver = false;
        activeLine = null;
        rowBadges = new Array(ROWS).fill(null);
        colBadges = new Array(COLS).fill(null);
        matchedCells = new Set();
        mpScoredRoomKey = null;
        paletteBar.classList.remove('hidden');
        resultBanner.classList.add('hidden');
        updateHud();
        renderBoard();
        return;
      }

      if (room.status === 'finished') {
        const key = `${urlRoomId}_${room.updatedAt?.seconds || 1}`;
        if (mpScoredRoomKey !== key) {
          mpScoredRoomKey = key;
          playerScore = 0;
          aiScore = 0;
          activeLine = null;
          rowBadges = new Array(ROWS).fill(null);
          colBadges = new Array(COLS).fill(null);
          matchedCells = new Set();
          beginLineByLineScoring();
        }
        return;
      }

      gameOver = false;
      scoringPhase = false;
      paletteBar.classList.remove('hidden');
      resultBanner.classList.add('hidden');
      const myTurn = isMyMpTurn();
      const myColor = myMpSide() === 'player' ? '빨강' : '노랑';
      const oppName = room.p1Id === user.uid ? (room.p2Name || '상대') : (room.p1Name || '상대');
      hudTurn.textContent = myTurn ? `내 차례 (${myColor})` : `${oppName} 차례`;
      hudEmpty.textContent = String(getEmptyCells(board).length);
      statusText.textContent = myTurn ? '숫자 또는 X 선택 후 빈 칸 클릭' : `${oppName} 선택 대기 중...`;
      renderBoard();
    });
  });
}

if (isMp()) initMp();
else startNewGame();
