/**
 * 전환점(Turning Points) 메인 UI 컨트롤러
 */
import {
  applyPlacement,
  chooseAiMove,
  countScores,
  createBoard,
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
import { createMpLobby, pickFirstTurnId } from '../../mp-lobby.js?v=3';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BOARD_PX = 400;
const PAD = 14;

const dom = {
  tabPlay: document.getElementById('tab-play'),
  tabRules: document.getElementById('tab-rules'),
  panelPlay: document.getElementById('panel-play'),
  panelRules: document.getElementById('panel-rules'),
  sizeGroup: document.getElementById('size-group'),
  orderGroup: document.getElementById('order-group'),
  diffGroup: document.getElementById('diff-group'),
  dirGroup: document.getElementById('dir-group'),
  btnNewGame: document.getElementById('btn-new-game'),
  btnRetry: document.getElementById('btn-result-retry'),
  hudTurn: document.getElementById('hud-turn'),
  hudPScore: document.getElementById('hud-p-score'),
  hudAScore: document.getElementById('hud-a-score'),
  hudEmpty: document.getElementById('hud-empty'),
  boardSvg: document.getElementById('board-svg'),
  statusText: document.getElementById('status-text'),
  resultBanner: document.getElementById('result-banner'),
  resultTitle: document.getElementById('result-title'),
  resultDetail: document.getElementById('result-detail'),
};

let size = 4;
let orderMode = 'player';
let difficulty = 'normal';
let selectedDir = 2; // 기본 아래(내 점수)
let board = [];
let turn = 'player';
let gameOver = false;
let animating = false;
let aiTimer = null;
let flashCell = null;
let lastPlaced = null;

const urlRoomId = new URLSearchParams(window.location.search).get('room');
let mpUser = null;
let mpRoom = null;
let mpUnsub = null;
let mpRecordedKey = null;

function isMp() { return Boolean(urlRoomId); }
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

function arrowColors(dir) {
  if (dir === 2) return { fill: '#bae6fd', stroke: '#0369a1' }; // 아래: 내 점수
  if (dir === 0) return { fill: '#fecdd3', stroke: '#be123c' }; // 위: AI 점수
  return { fill: '#f1f5f9', stroke: '#64748b' }; // 좌우: 중립
}

function drawArrow(cx, cy, cell, dir, isFlash) {
  const angle = dir * 90; // 0: up, 90: right, 180: down, 270: left
  const { fill, stroke } = arrowColors(dir);
  const g = el('g', { transform: `translate(${cx},${cy}) rotate(${angle})`, 'pointer-events': 'none' });
  const s = cell * 0.34;
  g.appendChild(el('circle', {
    cx: 0,
    cy: 0,
    r: cell * 0.4,
    fill: isFlash ? '#fef08a' : fill,
    stroke: isFlash ? '#ca8a04' : stroke,
    'stroke-width': isFlash ? 3 : 2.2,
  }));
  g.appendChild(el('polygon', {
    points: `0,${-s} ${s * 0.78},${s * 0.45} 0,${s * 0.1} ${-s * 0.78},${s * 0.45}`,
    fill: stroke,
  }));
  return g;
}

function renderBoard() {
  dom.boardSvg.innerHTML = '';
  const cell = (BOARD_PX - PAD * 2) / size;
  const end = PAD + size * cell;

  // 격자 선
  const grid = el('g', { stroke: '#64748b', 'stroke-width': 2 });
  for (let i = 0; i <= size; i++) {
    const pos = PAD + i * cell;
    grid.appendChild(el('line', { x1: pos, y1: PAD, x2: pos, y2: end }));
    grid.appendChild(el('line', { x1: PAD, y1: pos, x2: end, y2: pos }));
  }
  dom.boardSvg.appendChild(grid);

  const canClick = !gameOver && !animating && (isMp() ? isMyMpTurn() : turn === 'player');

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const cx = PAD + c * cell + cell / 2;
      const cy = PAD + r * cell + cell / 2;
      const piece = board[r][c];

      if (lastPlaced && lastPlaced.r === r && lastPlaced.c === c) {
        dom.boardSvg.appendChild(el('rect', {
          x: PAD + c * cell + 2,
          y: PAD + r * cell + 2,
          width: cell - 4,
          height: cell - 4,
          fill: 'rgba(14, 165, 233, 0.1)',
          'pointer-events': 'none',
        }));
      }

      if (piece) {
        const isFlash = flashCell && flashCell.r === r && flashCell.c === c;
        dom.boardSvg.appendChild(drawArrow(cx, cy, cell, piece.dir, isFlash));
      }

      const clickable = canClick && piece === null;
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
          executeTurn(r, c, selectedDir, 'player');
        });
      }
      dom.boardSvg.appendChild(hit);
    }
  }
}

function render() {
  const emptyCount = getEmptyCells(board).length;
  if (gameOver) {
    const { player, ai } = countScores(board);
    dom.hudPScore.textContent = String(player);
    dom.hudAScore.textContent = String(ai);
  } else {
    dom.hudPScore.textContent = '-';
    dom.hudAScore.textContent = '-';
  }
  dom.hudEmpty.textContent = String(emptyCount);
  dom.hudTurn.textContent = gameOver ? '게임 종료' : turn === 'player' ? '플레이어' : 'AI';
  renderBoard();
}

function finishGame() {
  clearTimer();
  gameOver = true;
  animating = false;
  flashCell = null;
  const { player, ai } = countScores(board);
  if (player > ai) dom.resultTitle.textContent = '플레이어 승리';
  else if (ai > player) dom.resultTitle.textContent = 'AI 승리';
  else dom.resultTitle.textContent = '무승부';
  dom.resultDetail.textContent = `나 ${player}점 vs AI ${ai}점`;
  dom.statusText.textContent = '게임 종료';
  dom.resultBanner.classList.remove('hidden');
  render();
}

function executeTurn(r, c, dir, actor) {
  if (isMp()) {
    if (gameOver || !isMyMpTurn() || board[r][c] !== null) return;
    const nextBoard = board.map((row) => row.map((v) => (v === null ? null : { dir: v.dir })));
    applyPlacement(nextBoard, r, c, dir);
    const left = getEmptyCells(nextBoard).length;
    const oppId = mpRoom.p1Id === mpUser.uid ? mpRoom.p2Id : mpRoom.p1Id;
    const stateJson = JSON.stringify({ size, board: nextBoard.flat(), lastPlaced: { r, c } });
    if (left === 0) {
      const { player, ai } = countScores(nextBoard);
      const winnerId = player === ai ? 'DRAW' : player > ai ? mpRoom.p1Id : mpRoom.p2Id;
      updateRoom(urlRoomId, { stateJson, status: 'finished', winnerId });
    } else {
      updateRoom(urlRoomId, { stateJson, turnId: oppId });
    }
    return;
  }
  if (gameOver || animating || board[r][c] !== null) return;
  animating = true;
  lastPlaced = { r, c };

  // 시뮬레이션으로 단계별 회전 내역 추출 후 연출
  const snap = board.map((row) => row.map((v) => (v === null ? null : { dir: v.dir })));
  const steps = applyPlacement(snap, r, c, dir);
  board[r][c] = { dir };
  flashCell = { r, c };
  render();

  let i = 0;
  const stepNext = () => {
    if (i >= steps.length) {
      flashCell = null;
      animating = false;
      if (getEmptyCells(board).length === 0) {
        finishGame();
        return;
      }
      turn = actor === 'player' ? 'ai' : 'player';
      dom.statusText.textContent = turn === 'player' ? '방향 선택 후 빈 칸 클릭 배치' : 'AI 배치 중';
      render();
      if (turn === 'ai') scheduleAi();
      return;
    }

    const st = steps[i++];
    board[st.r][st.c].dir = st.dir;
    flashCell = { r: st.r, c: st.c };
    dom.statusText.textContent = `연쇄 회전 ${i} / ${steps.length}`;
    render();
    aiTimer = setTimeout(stepNext, 220);
  };

  aiTimer = setTimeout(stepNext, 180);
}

function scheduleAi() {
  clearTimer();
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (gameOver || turn !== 'ai') return;
    const mv = chooseAiMove(board, difficulty);
    if (!mv) return;
    executeTurn(mv.r, mv.c, mv.dir, 'ai');
  }, 360);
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
  gameOver = false;
  animating = false;
  flashCell = null;
  lastPlaced = null;
  dom.resultBanner.classList.add('hidden');
  turn = orderMode === 'random' ? (Math.random() < 0.5 ? 'player' : 'ai') : orderMode;
  dom.statusText.textContent = turn === 'player' ? '방향 선택 후 빈 칸 클릭 배치' : 'AI 배치 중';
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

dom.dirGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.seg-btn');
  if (!btn) return;
  selectedDir = Number(btn.dataset.dir);
  dom.dirGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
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
    gameTitle: '전환점 (Turning Points)',
    sizes: [
      { val: 4, label: '4×4' },
      { val: 6, label: '6×6' },
    ],
    defaultSize: 4,
    onUpdateSettings: (patch) => updateRoom(urlRoomId, patch),
    onStart: (r) => {
      const firstId = pickFirstTurnId(r);
      const nextSize = Number(r.pendingSize) === 6 ? 6 : 4;
      mpRecordedKey = null;
      updateRoom(urlRoomId, {
        phase: 'playing',
        firstTurnId: firstId,
        turnId: firstId,
        winnerId: null,
        status: 'playing',
        stateJson: JSON.stringify({ size: nextSize, board: Array(nextSize * nextSize).fill(null), lastPlaced: null }),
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
      size = Number(st.size) === 6 ? 6 : 4;
      const flat = Array.isArray(st.board) && st.board.length === size * size ? st.board : Array(size * size).fill(null);
      board = Array.from({ length: size }, (_, r) => Array.from({ length: size }, (_, c) => flat[r * size + c] || null));
      lastPlaced = st.lastPlaced || null;
      gameOver = room.status === 'finished';
      dom.hudEmpty.textContent = String(getEmptyCells(board).length);

      if (gameOver) {
        const { player, ai } = countScores(board);
        dom.hudPScore.textContent = String(player);
        dom.hudAScore.textContent = String(ai);
        const title = room.winnerId === 'DRAW' ? '무승부' : room.winnerId === user.uid ? '승리' : '패배';
        dom.resultTitle.textContent = title;
        dom.resultDetail.textContent = `아래 ${player}점 vs 위 ${ai}점`;
        dom.hudTurn.textContent = title;
        dom.statusText.textContent = title;
        dom.resultBanner.classList.remove('hidden');
        if (mpRecordedKey !== `${urlRoomId}_${player}_${ai}`) {
          mpRecordedKey = `${urlRoomId}_${player}_${ai}`;
          recordMatchResult(user.uid, room.winnerId === 'DRAW' ? 'draw' : room.winnerId === user.uid ? 'win' : 'loss');
        }
      } else {
        dom.hudPScore.textContent = '-';
        dom.hudAScore.textContent = '-';
        dom.resultBanner.classList.add('hidden');
        const myTurn = isMyMpTurn();
        const myGoal = room.p1Id === user.uid ? '아래' : '위';
        dom.hudTurn.textContent = myTurn ? `내 차례 (${myGoal})` : '상대 차례';
        dom.statusText.textContent = myTurn ? `내 점수 방향(${myGoal}) 참고 후 빈 칸 클릭` : '상대 배치 대기 중...';
      }
      renderBoard();
    });
  });
}

if (isMp()) initMp();
else startNewGame();
