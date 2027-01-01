/**
 * LAP (6x6 영역 추리) UI 컨트롤러
 */
import {
  COLS_LABEL,
  REGION_META,
  SIZE,
  compareMaps,
  generateSecretMap,
  isGuessComplete,
  queryRectangle,
} from './logic.js?v=1';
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
const PX = 360;
const LABEL_PAD = 24;
const CELL = (PX - LABEL_PAD - 8) / SIZE;

const dom = {
  tabPlay: document.getElementById('tab-play'),
  tabRules: document.getElementById('tab-rules'),
  panelPlay: document.getElementById('panel-play'),
  panelRules: document.getElementById('panel-rules'),
  toolGroup: document.getElementById('tool-group'),
  brushBar: document.getElementById('brush-bar'),
  btnNewGame: document.getElementById('btn-new-game'),
  btnRetry: document.getElementById('btn-result-retry'),
  btnSubmit: document.getElementById('btn-submit-guess'),
  hudQueries: document.getElementById('hud-queries'),
  hudFilled: document.getElementById('hud-filled'),
  hudLast: document.getElementById('hud-last'),
  hudState: document.getElementById('hud-state'),
  boardSvg: document.getElementById('board-svg'),
  queryLog: document.getElementById('query-log'),
  statusText: document.getElementById('status-text'),
  resultBanner: document.getElementById('result-banner'),
  resultTitle: document.getElementById('result-title'),
  resultDetail: document.getElementById('result-detail'),
};

let secretMap = [];
let guessMap = [];
let tool = 'probe'; // 'probe' | 'paint'
let brush = 1;
let probeStart = null;
let lastRect = null;
let queries = [];
let gameOver = false;

const urlRoomId = new URLSearchParams(window.location.search).get('room');
let mpUser = null;
let mpRoom = null;
let mpUnsub = null;
let mpRecordedKey = null;
let mpMapId = null;

function isMp() { return Boolean(urlRoomId); }

function el(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function countFilled() {
  let n = 0;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) if (guessMap[r][c]) n++;
  }
  return n;
}

function renderBoard() {
  dom.boardSvg.innerHTML = '';

  // 열/행 좌표 라벨
  for (let i = 0; i < SIZE; i++) {
    const colTxt = el('text', {
      x: LABEL_PAD + i * CELL + CELL / 2,
      y: 16,
      'text-anchor': 'middle',
      'font-size': 12,
      'font-weight': 700,
      fill: '#475569',
    });
    colTxt.textContent = COLS_LABEL[i];
    dom.boardSvg.appendChild(colTxt);

    const rowTxt = el('text', {
      x: 11,
      y: LABEL_PAD + i * CELL + CELL / 2 + 4,
      'text-anchor': 'middle',
      'font-size': 12,
      'font-weight': 700,
      fill: '#475569',
    });
    rowTxt.textContent = String(i + 1);
    dom.boardSvg.appendChild(rowTxt);
  }

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const reg = gameOver ? secretMap[r][c] : guessMap[r][c];
      const meta = reg ? REGION_META[reg] : null;
      const x = LABEL_PAD + c * CELL;
      const y = LABEL_PAD + r * CELL;

      dom.boardSvg.appendChild(el('rect', {
        x,
        y,
        width: CELL,
        height: CELL,
        fill: meta ? meta.fill : '#ffffff',
        stroke: '#94a3b8',
        'stroke-width': 1.2,
      }));

      if (meta) {
        const txt = el('text', {
          x: x + CELL / 2,
          y: y + CELL / 2 + 5,
          'text-anchor': 'middle',
          'font-size': 13,
          'font-weight': 800,
          fill: meta.text,
          'pointer-events': 'none',
        });
        txt.textContent = meta.code;
        dom.boardSvg.appendChild(txt);
      }

      if (gameOver && guessMap[r][c] !== secretMap[r][c]) {
        dom.boardSvg.appendChild(el('rect', {
          x: x + 2,
          y: y + 2,
          width: CELL - 4,
          height: CELL - 4,
          fill: 'none',
          stroke: '#dc2626',
          'stroke-width': 2.6,
          'pointer-events': 'none',
        }));
      }

      if (!gameOver) {
        const hit = el('rect', { x, y, width: CELL, height: CELL, class: 'cell-hit' });
        hit.addEventListener('click', (e) => {
          if (e.button !== 0) return;
          handleCellClick(r, c);
        });
        dom.boardSvg.appendChild(hit);
      }
    }
  }

  if (lastRect && !gameOver) {
    dom.boardSvg.appendChild(el('rect', {
      x: LABEL_PAD + lastRect.minC * CELL + 1.5,
      y: LABEL_PAD + lastRect.minR * CELL + 1.5,
      width: (lastRect.maxC - lastRect.minC + 1) * CELL - 3,
      height: (lastRect.maxR - lastRect.minR + 1) * CELL - 3,
      fill: 'none',
      stroke: '#111827',
      'stroke-width': 3,
      'stroke-dasharray': '6 3',
      'pointer-events': 'none',
    }));
  }

  if (probeStart && !gameOver) {
    dom.boardSvg.appendChild(el('rect', {
      x: LABEL_PAD + probeStart.c * CELL + 2,
      y: LABEL_PAD + probeStart.r * CELL + 2,
      width: CELL - 4,
      height: CELL - 4,
      fill: 'rgba(15, 118, 110, 0.25)',
      stroke: '#0f766e',
      'stroke-width': 2.6,
      'pointer-events': 'none',
    }));
  }
}

function handleCellClick(r, c) {
  if (gameOver) return;

  if (tool === 'paint') {
    guessMap[r][c] = brush === 0 ? 0 : brush;
    render();
    return;
  }

  // probe 모드: 2개 모서리 선택 (최소 2x2)
  if (!probeStart) {
    probeStart = { r, c };
    dom.statusText.textContent = `시작점 ${COLS_LABEL[c]}${r + 1} · 반대 모서리 클릭 (최소 2×2)`;
    render();
    return;
  }

  const h = Math.abs(r - probeStart.r) + 1;
  const w = Math.abs(c - probeStart.c) + 1;
  if (h < 2 || w < 2) {
    dom.statusText.textContent = '최소 2×2 이상 직사각형 필요 · 다시 선택';
    probeStart = null;
    render();
    return;
  }

  const q = queryRectangle(secretMap, probeStart.r, probeStart.c, r, c);
  probeStart = null;
  lastRect = q;
  queries.unshift(q);
  dom.hudLast.textContent = q.label;
  dom.statusText.textContent = `질문 ${q.label} 결과 기록 완료`;
  render();
}

function render() {
  const filled = countFilled();
  dom.hudQueries.textContent = `${queries.length}회`;
  dom.hudFilled.textContent = `${filled} / 36`;
  dom.btnSubmit.disabled = gameOver || filled < 36;
  dom.btnSubmit.textContent = filled === 36 ? '정답 제출' : `정답 제출 (${filled}/36)`;
  dom.brushBar.classList.toggle('hidden', tool !== 'paint');

  dom.queryLog.innerHTML = '';
  for (const q of queries) {
    const row = document.createElement('div');
    row.className = 'log-row mono';
    const badges = [1, 2, 3, 4]
      .filter((k) => q.counts[k] > 0)
      .map((k) => `<span class="rc rc${k}">${REGION_META[k].code}:${q.counts[k]}</span>`)
      .join('');
    row.innerHTML = `<span>${q.label}</span><div class="log-counts">${badges}</div>`;
    dom.queryLog.appendChild(row);
  }

  renderBoard();
}

function submitGuess() {
  if (gameOver || !isGuessComplete(guessMap)) return;
  if (isMp()) {
    if (!mpRoom || mpRoom.phase === 'setup') return;
    const res = compareMaps(secretMap, guessMap);
    const oppId = mpRoom.p1Id === mpUser.uid ? mpRoom.p2Id : mpRoom.p1Id;
    updateRoom(urlRoomId, {
      status: 'finished',
      winnerId: res.exact ? mpUser.uid : oppId,
    });
    return;
  }
  gameOver = true;
  const res = compareMaps(secretMap, guessMap);
  if (res.exact) {
    dom.hudState.textContent = '승리';
    dom.resultTitle.textContent = '정답 일치 승리';
    dom.resultDetail.textContent = `질문 ${queries.length}회로 해독 완료`;
  } else {
    dom.hudState.textContent = '패배';
    dom.resultTitle.textContent = '불일치 패배';
    dom.resultDetail.textContent = `${res.wrong}칸 오답 · 실제 지도 공개`;
  }
  dom.statusText.textContent = dom.resultTitle.textContent;
  dom.resultBanner.classList.remove('hidden');
  render();
}

function startNewGame() {
  if (isMp()) {
    if (!mpRoom || !mpUser) return;
    updateRoom(urlRoomId, { phase: 'setup', voteP1: null, voteP2: null, winnerId: null, status: 'playing' });
    mpRecordedKey = null;
    return;
  }
  secretMap = generateSecretMap();
  guessMap = Array.from({ length: SIZE }, () => new Array(SIZE).fill(0));
  probeStart = null;
  lastRect = null;
  queries = [];
  gameOver = false;
  dom.hudLast.textContent = '-';
  dom.hudState.textContent = '추리 중';
  dom.statusText.textContent = tool === 'probe'
    ? '두 모서리 클릭하여 최소 2×2 직사각형 질문'
    : '색상 선택 후 칸 클릭하여 메모';
  dom.resultBanner.classList.add('hidden');
  render();
}

dom.toolGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.seg-btn');
  if (!btn) return;
  tool = btn.dataset.tool;
  probeStart = null;
  dom.toolGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
  dom.statusText.textContent = tool === 'probe'
    ? '두 모서리 클릭하여 최소 2×2 직사각형 질문'
    : '색상 선택 후 칸 클릭하여 메모';
  render();
});

dom.brushBar.addEventListener('click', (e) => {
  const btn = e.target.closest('.brush-btn');
  if (!btn) return;
  brush = Number(btn.dataset.reg);
  dom.brushBar.querySelectorAll('.brush-btn').forEach((b) => b.classList.toggle('active', b === btn));
});

dom.btnSubmit.addEventListener('click', submitGuess);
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
  dom.statusText.textContent = '로그인 확인 중...';

  const mpLobby = createMpLobby({
    gameTitle: 'LAP (해독 레이스)',
    onUpdateSettings: (patch) => updateRoom(urlRoomId, patch),
    onStart: (r) => {
      const firstId = pickFirstTurnId(r);
      const newMap = generateSecretMap();
      mpRecordedKey = null;
      updateRoom(urlRoomId, {
        phase: 'playing',
        firstTurnId: firstId,
        turnId: firstId,
        winnerId: null,
        status: 'playing',
        stateJson: JSON.stringify({ mapId: Date.now(), secretMap: newMap.flat() }),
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
      if (Array.isArray(st.secretMap) && st.secretMap.length === SIZE * SIZE && st.mapId !== mpMapId) {
        mpMapId = st.mapId;
        secretMap = Array.from({ length: SIZE }, (_, r) => Array.from({ length: SIZE }, (_, c) => st.secretMap[r * SIZE + c]));
        guessMap = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
        probeStart = null;
        lastRect = null;
        queries = [];
      }
      gameOver = room.status === 'finished';

      if (gameOver) {
        const won = room.winnerId === user.uid;
        dom.hudState.textContent = won ? '승리' : '패배';
        dom.resultTitle.textContent = won ? '승리' : '패배';
        dom.resultDetail.textContent = won ? '먼저 정답 해독 완료' : '상대가 먼저 해독 또는 내 오답';
        dom.statusText.textContent = dom.resultTitle.textContent;
        dom.resultBanner.classList.remove('hidden');
        if (mpRecordedKey !== `${urlRoomId}_${mpMapId}`) {
          mpRecordedKey = `${urlRoomId}_${mpMapId}`;
          recordMatchResult(user.uid, won ? 'win' : 'loss');
        }
      } else {
        dom.hudState.textContent = '레이스 중';
        dom.resultBanner.classList.add('hidden');
      }
      render();
    });
  });
}

if (isMp()) initMp();
else startNewGame();
