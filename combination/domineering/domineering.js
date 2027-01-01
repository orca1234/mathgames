/**
 * 붐비는 도미노 게임(Domineering) 메인 UI 컨트롤러
 */
import {
  chooseAiMove,
  createBoard,
  getValidPlacements,
  placeDomino,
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
const BOARD_PX = 420;
const PAD = 14;

const dom = {
  tabPlay: document.getElementById('tab-play'),
  tabRules: document.getElementById('tab-rules'),
  panelPlay: document.getElementById('panel-play'),
  panelRules: document.getElementById('panel-rules'),
  sizeGroup: document.getElementById('size-group'),
  roleGroup: document.getElementById('role-group'),
  orderGroup: document.getElementById('order-group'),
  diffGroup: document.getElementById('diff-group'),
  btnNewGame: document.getElementById('btn-new-game'),
  btnRetry: document.getElementById('btn-result-retry'),
  hudTurn: document.getElementById('hud-turn'),
  hudRole: document.getElementById('hud-role'),
  hudPMoves: document.getElementById('hud-p-moves'),
  hudAMoves: document.getElementById('hud-a-moves'),
  boardSvg: document.getElementById('board-svg'),
  statusText: document.getElementById('status-text'),
  resultBanner: document.getElementById('result-banner'),
  resultTitle: document.getElementById('result-title'),
  resultDetail: document.getElementById('result-detail'),
};

let size = 6;
let playerOrient = 'v';
let orderMode = 'player';
let difficulty = 'normal';
let board = [];
let dominoes = [];
let nextId = 1;
let turn = 'player';
let gameOver = false;
let aiTimer = null;
let previewEl = null;

const urlRoomId = new URLSearchParams(window.location.search).get('room');
let mpUser = null;
let mpRoom = null;
let mpUnsub = null;
let mpRecordedKey = null;

function isMp() { return Boolean(urlRoomId); }
function myMpOrient() { return mpRoom && mpUser && mpRoom.p1Id === mpUser.uid ? 'v' : 'h'; }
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

function aiOrient() {
  return playerOrient === 'v' ? 'h' : 'v';
}

function canPlaceAt(r, c, orient) {
  if (orient === 'v') {
    return r >= 0 && r + 1 < size && c >= 0 && c < size && !board[r][c] && !board[r + 1][c];
  }
  return r >= 0 && r < size && c >= 0 && c + 1 < size && !board[r][c] && !board[r][c + 1];
}

function updatePreview(r, c) {
  if (!previewEl) return;
  if (gameOver || turn !== 'player') {
    previewEl.setAttribute('visibility', 'hidden');
    return;
  }

  let anchorR = r;
  let anchorC = c;
  if (!canPlaceAt(anchorR, anchorC, playerOrient)) {
    if (playerOrient === 'v' && canPlaceAt(r - 1, c, 'v')) anchorR = r - 1;
    else if (playerOrient === 'h' && canPlaceAt(r, c - 1, 'h')) anchorC = c - 1;
    else {
      previewEl.setAttribute('visibility', 'hidden');
      return;
    }
  }

  const cell = (BOARD_PX - PAD * 2) / size;
  const x = PAD + anchorC * cell + 3;
  const y = PAD + anchorR * cell + 3;
  const w = playerOrient === 'h' ? cell * 2 - 6 : cell - 6;
  const h = playerOrient === 'v' ? cell * 2 - 6 : cell - 6;
  const stroke = playerOrient === 'v' ? '#be123c' : '#0284c7';
  const fill = playerOrient === 'v' ? 'rgba(244, 63, 94, 0.25)' : 'rgba(14, 165, 233, 0.25)';

  previewEl.setAttribute('x', String(x));
  previewEl.setAttribute('y', String(y));
  previewEl.setAttribute('width', String(w));
  previewEl.setAttribute('height', String(h));
  previewEl.setAttribute('fill', fill);
  previewEl.setAttribute('stroke', stroke);
  previewEl.setAttribute('visibility', 'visible');
}

function resolveClickAnchor(r, c) {
  if (canPlaceAt(r, c, playerOrient)) return { r, c };
  if (playerOrient === 'v' && canPlaceAt(r - 1, c, 'v')) return { r: r - 1, c };
  if (playerOrient === 'h' && canPlaceAt(r, c - 1, 'h')) return { r, c: c - 1 };
  return null;
}

function renderBoard() {
  dom.boardSvg.innerHTML = '';
  const cell = (BOARD_PX - PAD * 2) / size;
  const end = PAD + size * cell;

  // 격자 선
  const grid = el('g', { stroke: '#cbd5e1', 'stroke-width': 1.4 });
  for (let i = 0; i <= size; i++) {
    const pos = PAD + i * cell;
    grid.appendChild(el('line', { x1: pos, y1: PAD, x2: pos, y2: end }));
    grid.appendChild(el('line', { x1: PAD, y1: pos, x2: end, y2: pos }));
  }
  dom.boardSvg.appendChild(grid);

  // 놓인 도미노들
  for (const d of dominoes) {
    const isV = d.orient === 'v';
    const x = PAD + d.c * cell + 3;
    const y = PAD + d.r * cell + 3;
    const w = isV ? cell - 6 : cell * 2 - 6;
    const h = isV ? cell * 2 - 6 : cell - 6;
    dom.boardSvg.appendChild(el('rect', {
      x,
      y,
      width: w,
      height: h,
      rx: 7,
      fill: isV ? '#fecdd3' : '#bae6fd',
      stroke: isV ? '#be123c' : '#0369a1',
      'stroke-width': 2.2,
      'pointer-events': 'none',
    }));
  }

  // 재사용 호버 미리보기 (DOM 재생성 없음)
  previewEl = el('rect', {
    rx: 7,
    'stroke-width': 2,
    'stroke-dasharray': '5 3',
    visibility: 'hidden',
    'pointer-events': 'none',
  });
  dom.boardSvg.appendChild(previewEl);

  // 클릭 영역
  const active = !gameOver && (isMp() ? isMyMpTurn() : turn === 'player');
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const hit = el('rect', {
        x: PAD + c * cell,
        y: PAD + r * cell,
        width: cell,
        height: cell,
        class: `cell-hit ${active ? '' : 'disabled'}`,
      });
      if (active) {
        hit.addEventListener('mouseenter', () => updatePreview(r, c));
        hit.addEventListener('click', (e) => {
          if (e.button !== 0) return;
          const anchor = resolveClickAnchor(r, c);
          if (!anchor) return;
          executeMove(anchor.r, anchor.c, playerOrient, 'player');
        });
      }
      dom.boardSvg.appendChild(hit);
    }
  }
  dom.boardSvg.addEventListener('mouseleave', () => {
    if (previewEl) previewEl.setAttribute('visibility', 'hidden');
  }, { once: true });
}

function render() {
  const pMoves = getValidPlacements(board, playerOrient).length;
  const aMoves = getValidPlacements(board, aiOrient()).length;
  dom.hudPMoves.textContent = String(pMoves);
  dom.hudAMoves.textContent = String(aMoves);
  dom.hudRole.textContent = playerOrient === 'v' ? '세로 (분홍)' : '가로 (파랑)';
  dom.hudRole.className = `hud-value ${playerOrient === 'v' ? 'accent-rose' : 'accent-blue'}`;
  dom.hudTurn.textContent = gameOver ? '게임 종료' : turn === 'player' ? '플레이어' : 'AI';
  renderBoard();
}

function finishGame(winner) {
  clearTimer();
  gameOver = true;
  dom.resultTitle.textContent = winner === 'player' ? '플레이어 승리' : 'AI 승리';
  dom.resultDetail.textContent = winner === 'player' ? 'AI 배치 가능 공간 없음' : '내 배치 가능 공간 없음';
  dom.statusText.textContent = dom.resultTitle.textContent;
  dom.resultBanner.classList.remove('hidden');
  render();
}

function executeMove(r, c, orient, actor) {
  if (isMp()) {
    if (gameOver || !isMyMpTurn()) return;
    const nextBoard = board.map((row) => [...row]);
    const id = nextId++;
    placeDomino(nextBoard, r, c, orient, id);
    const nextDominoes = [...dominoes, { r, c, orient, id }];
    const oppOrient = orient === 'v' ? 'h' : 'v';
    const oppId = mpRoom.p1Id === mpUser.uid ? mpRoom.p2Id : mpRoom.p1Id;
    const stateJson = JSON.stringify({ size, dominoes: nextDominoes });
    if (getValidPlacements(nextBoard, oppOrient).length === 0) {
      updateRoom(urlRoomId, { stateJson, status: 'finished', winnerId: mpUser.uid });
    } else {
      updateRoom(urlRoomId, { stateJson, turnId: oppId });
    }
    return;
  }
  const id = nextId++;
  placeDomino(board, r, c, orient, id);
  dominoes.push({ r, c, orient, id });

  const next = actor === 'player' ? 'ai' : 'player';
  const nextOrient = next === 'player' ? playerOrient : aiOrient();
  if (getValidPlacements(board, nextOrient).length === 0) {
    finishGame(actor);
    return;
  }

  turn = next;
  dom.statusText.textContent = turn === 'player' ? '빈 칸 클릭하여 도미노 배치' : 'AI 배치 중';
  render();
  if (turn === 'ai') scheduleAi();
}

function scheduleAi() {
  clearTimer();
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (gameOver || turn !== 'ai') return;
    const mv = chooseAiMove(board, aiOrient(), difficulty);
    if (!mv) {
      finishGame('player');
      return;
    }
    executeMove(mv.r, mv.c, aiOrient(), 'ai');
  }, 340);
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
  dominoes = [];
  nextId = 1;
  gameOver = false;
  dom.resultBanner.classList.add('hidden');
  turn = orderMode === 'random' ? (Math.random() < 0.5 ? 'player' : 'ai') : orderMode;
  dom.statusText.textContent = turn === 'player' ? '빈 칸 클릭하여 도미노 배치' : 'AI 배치 중';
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

dom.roleGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.seg-btn');
  if (!btn) return;
  playerOrient = btn.dataset.role;
  dom.roleGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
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
  dom.roleGroup.closest('.option-group').classList.add('hidden');
  dom.orderGroup.closest('.option-group').classList.add('hidden');
  dom.diffGroup.closest('.option-group').classList.add('hidden');
  dom.statusText.textContent = '로그인 확인 중...';

  const mpLobby = createMpLobby({
    gameTitle: '도미니어링 (Domineering)',
    sizes: [
      { val: 5, label: '5×5' },
      { val: 6, label: '6×6' },
      { val: 7, label: '7×7' },
      { val: 8, label: '8×8' },
    ],
    defaultSize: 6,
    onUpdateSettings: (patch) => updateRoom(urlRoomId, patch),
    onStart: (r) => {
      const firstId = pickFirstTurnId(r);
      const nextSize = [5, 6, 7, 8].includes(Number(r.pendingSize)) ? Number(r.pendingSize) : 6;
      mpRecordedKey = null;
      updateRoom(urlRoomId, {
        phase: 'playing',
        firstTurnId: firstId,
        turnId: firstId,
        winnerId: null,
        status: 'playing',
        stateJson: JSON.stringify({ size: nextSize, dominoes: [] }),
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
      size = [5, 6, 7, 8].includes(Number(st.size)) ? Number(st.size) : 6;
      dominoes = Array.isArray(st.dominoes) ? st.dominoes : [];
      board = createBoard(size);
      nextId = 1;
      for (const d of dominoes) {
        placeDomino(board, d.r, d.c, d.orient, d.id || nextId);
        nextId = Math.max(nextId, (d.id || 0) + 1);
      }
      playerOrient = myMpOrient();
      gameOver = room.status === 'finished';
      dom.hudPMoves.textContent = String(getValidPlacements(board, playerOrient).length);
      dom.hudAMoves.textContent = String(getValidPlacements(board, aiOrient()).length);
      dom.hudRole.textContent = playerOrient === 'v' ? '세로 (분홍)' : '가로 (파랑)';
      dom.hudRole.className = `hud-value ${playerOrient === 'v' ? 'accent-rose' : 'accent-blue'}`;

      if (gameOver) {
        const won = room.winnerId === user.uid;
        dom.resultTitle.textContent = won ? '승리' : '패배';
        dom.resultDetail.textContent = won ? '상대 배치 가능 공간 없음' : '내 배치 가능 공간 없음';
        dom.hudTurn.textContent = dom.resultTitle.textContent;
        dom.statusText.textContent = dom.resultTitle.textContent;
        dom.resultBanner.classList.remove('hidden');
        if (mpRecordedKey !== `${urlRoomId}_${dominoes.length}`) {
          mpRecordedKey = `${urlRoomId}_${dominoes.length}`;
          recordMatchResult(user.uid, won ? 'win' : 'loss');
        }
      } else {
        dom.resultBanner.classList.add('hidden');
        const myTurn = isMyMpTurn();
        turn = myTurn ? 'player' : 'ai';
        dom.hudTurn.textContent = myTurn ? '내 차례' : '상대 차례';
        dom.statusText.textContent = myTurn ? '빈 칸 클릭하여 도미노 배치' : '상대 배치 대기 중...';
      }
      renderBoard();
    });
  });
}

if (isMp()) initMp();
else startNewGame();
