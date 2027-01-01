/**
 * 아마존(Amazons) 메인 UI 컨트롤러
 */
import {
  SIZE,
  chooseAiTurn,
  countMobility,
  createInitialBoard,
  getQueenTargets,
  hasAnyMove,
} from './ai.js?v=1';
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
const BOARD_PX = 432;
const PAD = 16;
const CELL = (BOARD_PX - PAD * 2) / SIZE;

const dom = {
  tabPlay: document.getElementById('tab-play'),
  tabRules: document.getElementById('tab-rules'),
  panelPlay: document.getElementById('panel-play'),
  panelRules: document.getElementById('panel-rules'),
  orderGroup: document.getElementById('order-group'),
  diffGroup: document.getElementById('diff-group'),
  btnNewGame: document.getElementById('btn-new-game'),
  btnRetry: document.getElementById('btn-result-retry'),
  hudTurn: document.getElementById('hud-turn'),
  hudPhase: document.getElementById('hud-phase'),
  hudPMob: document.getElementById('hud-p-mob'),
  hudBurned: document.getElementById('hud-burned'),
  boardSvg: document.getElementById('board-svg'),
  statusText: document.getElementById('status-text'),
  resultBanner: document.getElementById('result-banner'),
  resultTitle: document.getElementById('result-title'),
  resultDetail: document.getElementById('result-detail'),
};

let orderMode = 'player';
let difficulty = 'normal';
let board = [];
let turn = 'player';
let phase = 'move'; // 'move' | 'shoot'
let selected = null;
let movedPos = null;
let lastArrow = null;
let burnedCount = 0;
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
  return { x: PAD + c * CELL + CELL / 2, y: PAD + r * CELL + CELL / 2 };
}

function drawAmazon(cx, cy, owner, isSelected) {
  const g = el('g', { 'pointer-events': 'none' });
  const fill = owner === 'player' ? '#bae6fd' : '#e0e7ff';
  const stroke = owner === 'player' ? '#0284c7' : '#312e81';
  const eyeColor = owner === 'player' ? '#0c4a6e' : '#1e1b4b';

  g.appendChild(el('circle', {
    cx,
    cy,
    r: CELL * 0.36,
    fill,
    stroke: isSelected ? '#0f172a' : stroke,
    'stroke-width': isSelected ? 3.6 : 2.6,
  }));

  // 간단한 눈 표정 (책 원본 느낌)
  g.appendChild(el('circle', { cx: cx - 5, cy: cy - 1, r: 2.3, fill: '#ffffff', stroke: eyeColor, 'stroke-width': 1.2 }));
  g.appendChild(el('circle', { cx: cx + 5, cy: cy - 1, r: 2.3, fill: '#ffffff', stroke: eyeColor, 'stroke-width': 1.2 }));
  g.appendChild(el('circle', { cx: cx - 4.4, cy: cy - 1, r: 1.1, fill: eyeColor }));
  g.appendChild(el('circle', { cx: cx + 5.6, cy: cy - 1, r: 1.1, fill: eyeColor }));
  return g;
}

function drawBurned(r, c, isLatest) {
  const x = PAD + c * CELL;
  const y = PAD + r * CELL;
  const g = el('g', { 'pointer-events': 'none' });
  g.appendChild(el('rect', {
    x: x + 4,
    y: y + 4,
    width: CELL - 8,
    height: CELL - 8,
    rx: 6,
    fill: isLatest ? '#fecaca' : '#fee2e2',
    stroke: isLatest ? '#b91c1c' : '#f87171',
    'stroke-width': isLatest ? 2.2 : 1.5,
  }));
  const padIn = 13;
  g.appendChild(el('line', { x1: x + padIn, y1: y + padIn, x2: x + CELL - padIn, y2: y + CELL - padIn, stroke: '#dc2626', 'stroke-width': 2.6, 'stroke-linecap': 'round' }));
  g.appendChild(el('line', { x1: x + CELL - padIn, y1: y + padIn, x2: x + padIn, y2: y + CELL - padIn, stroke: '#dc2626', 'stroke-width': 2.6, 'stroke-linecap': 'round' }));
  return g;
}

function renderBoard() {
  dom.boardSvg.innerHTML = '';

  // 연한 체스판 배경
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const dark = (r + c) % 2 === 1;
      dom.boardSvg.appendChild(el('rect', {
        x: PAD + c * CELL,
        y: PAD + r * CELL,
        width: CELL,
        height: CELL,
        fill: dark ? '#f1f5f9' : '#ffffff',
        stroke: '#cbd5e1',
        'stroke-width': 1,
      }));
    }
  }

  // 외곽 테두리
  dom.boardSvg.appendChild(el('rect', {
    x: PAD,
    y: PAD,
    width: CELL * SIZE,
    height: CELL * SIZE,
    fill: 'none',
    stroke: '#475569',
    'stroke-width': 2,
    'pointer-events': 'none',
  }));

  // 이동/화살 가능 칸 계산
  const mySide = isMp() ? myMpSide() : 'player';
  const myTurnNow = isMp() ? isMyMpTurn() : turn === 'player';
  const targetSet = new Set();
  if (!gameOver && myTurnNow) {
    const src = phase === 'move' ? selected : movedPos;
    if (src) {
      for (const pt of getQueenTargets(board, src.r, src.c)) {
        targetSet.add(`${pt.r},${pt.c}`);
        const { x, y } = cellCenter(pt.r, pt.c);
        dom.boardSvg.appendChild(el('circle', {
          cx: x,
          cy: y,
          r: phase === 'move' ? 6.5 : 5.5,
          fill: phase === 'move' ? 'rgba(2, 132, 199, 0.35)' : 'rgba(220, 38, 38, 0.42)',
          stroke: phase === 'move' ? '#0284c7' : '#dc2626',
          'stroke-width': 1.6,
          'pointer-events': 'none',
        }));
      }
    }
  }

  // 말 / 파괴 칸 / 클릭 영역
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const val = board[r][c];
      const { x, y } = cellCenter(r, c);
      const isTarget = targetSet.has(`${r},${c}`);

      if (val === 'burned') {
        const isLatest = lastArrow && lastArrow.r === r && lastArrow.c === c;
        dom.boardSvg.appendChild(drawBurned(r, c, isLatest));
      } else if (val === 'player' || val === 'ai') {
        const isSel =
          (phase === 'move' && selected && selected.r === r && selected.c === c) ||
          (phase === 'shoot' && movedPos && movedPos.r === r && movedPos.c === c);
        dom.boardSvg.appendChild(drawAmazon(x, y, val, isSel));
      }

      const clickable =
        !gameOver &&
        myTurnNow &&
        ((phase === 'move' && (val === mySide || isTarget)) ||
          (phase === 'shoot' && isTarget));

      const cls = clickable
        ? (phase === 'shoot' ? 'cell-hit shootable' : 'cell-hit hoverable')
        : 'cell-hit disabled';

      const hit = el('rect', {
        x: PAD + c * CELL,
        y: PAD + r * CELL,
        width: CELL,
        height: CELL,
        class: cls,
      });
      if (clickable) {
        hit.addEventListener('click', (e) => {
          if (e.button !== 0) return;
          handleCellClick(r, c);
        });
      }
      dom.boardSvg.appendChild(hit);
    }
  }
}

function render() {
  const pMob = countMobility(board, 'player');
  dom.hudPMob.textContent = String(pMob);
  dom.hudBurned.textContent = String(burnedCount);

  if (gameOver) {
    dom.hudTurn.textContent = '게임 종료';
    dom.hudPhase.textContent = '종료';
  } else {
    dom.hudTurn.textContent = turn === 'player' ? '플레이어 (하늘)' : 'AI (남색)';
    dom.hudPhase.textContent = turn === 'ai' ? 'AI 진행 중' : phase === 'move' ? '말 이동' : '불화살 발사';
  }

  renderBoard();
}

function finishGame(winner) {
  clearTimer();
  gameOver = true;
  selected = null;
  movedPos = null;
  dom.resultTitle.textContent = winner === 'player' ? '플레이어 승리' : 'AI 승리';
  dom.resultDetail.textContent = winner === 'player' ? 'AI 이동 가능 아마존 없음' : '내 이동 가능 아마존 없음';
  dom.statusText.textContent = dom.resultTitle.textContent;
  dom.resultBanner.classList.remove('hidden');
  render();
}

function handleCellClick(r, c) {
  const mySide = isMp() ? myMpSide() : 'player';
  if (isMp()) {
    if (gameOver || !isMyMpTurn()) return;
  } else {
    if (gameOver || turn !== 'player') return;
  }

  if (phase === 'move') {
    if (board[r][c] === mySide) {
      const moves = getQueenTargets(board, r, c);
      if (moves.length === 0) {
        dom.statusText.textContent = '이동 불가 아마존 / 다른 말 선택';
        return;
      }
      selected = { r, c };
      dom.statusText.textContent = '파란 점 클릭하여 이동';
      render();
      return;
    }

    if (selected && board[r][c] === null) {
      const moves = getQueenTargets(board, selected.r, selected.c);
      if (moves.some((pt) => pt.r === r && pt.c === c)) {
        board[selected.r][selected.c] = null;
        board[r][c] = mySide;
        movedPos = { r, c };
        selected = null;
        phase = 'shoot';
        dom.statusText.textContent = '빨간 점 클릭하여 불화살 발사';
        render();
      }
    }
    return;
  }

  // phase === 'shoot'
  if (movedPos && board[r][c] === null) {
    const shots = getQueenTargets(board, movedPos.r, movedPos.c);
    if (shots.some((pt) => pt.r === r && pt.c === c)) {
      board[r][c] = 'burned';
      lastArrow = { r, c };
      burnedCount += 1;
      movedPos = null;
      phase = 'move';

      if (isMp()) {
        const oppSide = mySide === 'player' ? 'ai' : 'player';
        const oppId = mpRoom.p1Id === mpUser.uid ? mpRoom.p2Id : mpRoom.p1Id;
        const stateJson = JSON.stringify({ board: board.flat(), lastArrow, burnedCount });
        if (!hasAnyMove(board, oppSide)) {
          updateRoom(urlRoomId, { stateJson, status: 'finished', winnerId: mpUser.uid });
        } else {
          updateRoom(urlRoomId, { stateJson, turnId: oppId });
        }
        return;
      }

      if (!hasAnyMove(board, 'ai')) {
        finishGame('player');
        return;
      }

      turn = 'ai';
      dom.statusText.textContent = 'AI 이동·발사 중';
      render();
      scheduleAi();
    }
  }
}

function scheduleAi() {
  clearTimer();
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (gameOver || turn !== 'ai') return;

    const mv = chooseAiTurn(board, difficulty);
    if (!mv) {
      finishGame('player');
      return;
    }

    board[mv.from.r][mv.from.c] = null;
    board[mv.to.r][mv.to.c] = 'ai';
    board[mv.arrow.r][mv.arrow.c] = 'burned';
    lastArrow = mv.arrow;
    burnedCount += 1;

    if (!hasAnyMove(board, 'player')) {
      finishGame('ai');
      return;
    }

    turn = 'player';
    phase = 'move';
    dom.statusText.textContent = '하늘색 아마존 선택 후 이동';
    render();
  }, 460);
}

function startNewGame() {
  if (isMp()) {
    if (!mpRoom || !mpUser) return;
    updateRoom(urlRoomId, { phase: 'setup', voteP1: null, voteP2: null, winnerId: null, status: 'playing' });
    mpRecordedKey = null;
    return;
  }
  clearTimer();
  board = createInitialBoard();
  phase = 'move';
  selected = null;
  movedPos = null;
  lastArrow = null;
  burnedCount = 0;
  gameOver = false;
  dom.resultBanner.classList.add('hidden');

  turn = orderMode === 'random' ? (Math.random() < 0.5 ? 'player' : 'ai') : orderMode;
  dom.statusText.textContent = turn === 'player' ? '하늘색 아마존 선택 후 이동' : 'AI 이동·발사 중';
  render();
  if (turn === 'ai') scheduleAi();
}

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
  dom.orderGroup.closest('.option-group').classList.add('hidden');
  dom.diffGroup.closest('.option-group').classList.add('hidden');
  dom.statusText.textContent = '로그인 확인 중...';

  const mpLobby = createMpLobby({
    gameTitle: '아마존 (Amazons)',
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
        stateJson: JSON.stringify({ board: createInitialBoard().flat(), lastArrow: null, burnedCount: 0 }),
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
      const flat = Array.isArray(st.board) && st.board.length === SIZE * SIZE ? st.board : createInitialBoard().flat();
      board = Array.from({ length: SIZE }, (_, r) => Array.from({ length: SIZE }, (_, c) => flat[r * SIZE + c] || null));
      lastArrow = st.lastArrow || null;
      burnedCount = Number(st.burnedCount) || 0;
      phase = 'move';
      selected = null;
      movedPos = null;
      gameOver = room.status === 'finished';

      dom.hudBurned.textContent = String(burnedCount);
      dom.hudPMob.textContent = String(countMobility(board, myMpSide()));

      if (gameOver) {
        const won = room.winnerId === user.uid;
        dom.resultTitle.textContent = won ? '승리' : '패배';
        dom.resultDetail.textContent = won ? '상대 이동 가능 아마존 없음' : '내 이동 가능 아마존 없음';
        dom.hudTurn.textContent = dom.resultTitle.textContent;
        dom.hudPhase.textContent = '종료';
        dom.statusText.textContent = dom.resultTitle.textContent;
        dom.resultBanner.classList.remove('hidden');
        if (mpRecordedKey !== `${urlRoomId}_${burnedCount}`) {
          mpRecordedKey = `${urlRoomId}_${burnedCount}`;
          recordMatchResult(user.uid, won ? 'win' : 'loss');
        }
      } else {
        dom.resultBanner.classList.add('hidden');
        const myTurn = isMyMpTurn();
        const myLabel = myMpSide() === 'player' ? '하늘' : '남색';
        dom.hudTurn.textContent = myTurn ? `내 차례 (${myLabel})` : '상대 차례';
        dom.hudPhase.textContent = myTurn ? '말 이동' : '상대 진행 중';
        dom.statusText.textContent = myTurn ? `${myLabel} 아마존 선택 후 이동` : '상대 이동·발사 대기 중...';
      }
      renderBoard();
    });
  });
}

if (isMp()) initMp();
else startNewGame();
