/**
 * 심(Sim) 메인 UI 컨트롤러
 * 자동 삼각형 판정 없음 — SIM! 버튼 클릭 후 S-I-M 점 3개 직접 지목
 */
import {
  NUM_DOTS,
  checkTriangleColor,
  chooseAiEdge,
  edgeKey,
  getAllEdges,
  getAvailableEdges,
  shouldAiCallSim,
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
const SIM_LETTERS = ['S', 'I', 'M'];

// 육각형 6개 점 좌표 (viewBox 400 x 360)
const DOTS = Array.from({ length: NUM_DOTS }, (_, i) => {
  const angle = -Math.PI * 2 / 3 + (i * Math.PI) / 3;
  return {
    x: 200 + Math.cos(angle) * 132,
    y: 180 + Math.sin(angle) * 124,
  };
});

const dom = {
  tabPlay: document.getElementById('tab-play'),
  tabRules: document.getElementById('tab-rules'),
  panelPlay: document.getElementById('panel-play'),
  panelRules: document.getElementById('panel-rules'),
  orderGroup: document.getElementById('order-group'),
  diffGroup: document.getElementById('diff-group'),
  btnNewGame: document.getElementById('btn-new-game'),
  btnRetry: document.getElementById('btn-result-retry'),
  btnSim: document.getElementById('btn-sim'),
  btnSimCancel: document.getElementById('btn-sim-cancel'),
  hudTurn: document.getElementById('hud-turn'),
  hudPLines: document.getElementById('hud-p-lines'),
  hudALines: document.getElementById('hud-a-lines'),
  hudLeft: document.getElementById('hud-left'),
  simSvg: document.getElementById('sim-svg'),
  statusText: document.getElementById('status-text'),
  resultBanner: document.getElementById('result-banner'),
  resultTitle: document.getElementById('result-title'),
  resultDetail: document.getElementById('result-detail'),
};

let orderMode = 'player';
let difficulty = 'normal';
let edges = new Map();
let turn = 'player';
let selectedDot = null;
let simMode = false;
let simPicks = [];
let winTriangle = null; // { dots: [a,b,c], owner }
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

function renderBoard() {
  dom.simSvg.innerHTML = '';

  // 옅은 안내 외곽 가이드 (선택 안 된 점 위치 식별)
  for (const e of getAllEdges()) {
    const owner = edges.get(e.key);
    if (owner) continue;
    const p1 = DOTS[e.a];
    const p2 = DOTS[e.b];
    dom.simSvg.appendChild(el('line', {
      x1: p1.x,
      y1: p1.y,
      x2: p2.x,
      y2: p2.y,
      stroke: '#f1f5f9',
      'stroke-width': 1.2,
      'pointer-events': 'none',
    }));
  }

  // 연결된 선들 (나: 파랑 실선, AI: 빨강 점선)
  const triSet = new Set(winTriangle ? winTriangle.dots : []);
  for (const e of getAllEdges()) {
    const owner = edges.get(e.key);
    if (!owner) continue;
    const p1 = DOTS[e.a];
    const p2 = DOTS[e.b];
    const inWin = winTriangle && triSet.has(e.a) && triSet.has(e.b);

    dom.simSvg.appendChild(el('line', {
      x1: p1.x,
      y1: p1.y,
      x2: p2.x,
      y2: p2.y,
      stroke: owner === 'player' ? '#0284c7' : '#dc2626',
      'stroke-width': inWin ? 5.5 : 3.4,
      'stroke-dasharray': owner === 'ai' ? '7 5' : 'none',
      'stroke-linecap': 'round',
      'pointer-events': 'none',
    }));
  }

  // 6개 점 및 클릭 영역
  const canInteract = !gameOver && (isMp() ? isMyMpTurn() : turn === 'player');
  for (let i = 0; i < NUM_DOTS; i++) {
    const p = DOTS[i];
    const simIdx = simPicks.indexOf(i);
    const winIdx = winTriangle ? winTriangle.dots.indexOf(i) : -1;
    const isSel = selectedDot === i && !simMode;

    let fill = '#1e293b';
    let stroke = '#ffffff';
    let r = 9.5;
    if (simIdx >= 0) {
      fill = '#dc2626';
      stroke = '#fef08a';
      r = 12;
    } else if (winIdx >= 0) {
      fill = winTriangle.owner === 'player' ? '#0284c7' : '#dc2626';
      stroke = '#fef08a';
      r = 12;
    } else if (isSel) {
      fill = '#0284c7';
      stroke = '#bae6fd';
      r = 12;
    }

    dom.simSvg.appendChild(el('circle', {
      cx: p.x,
      cy: p.y,
      r,
      fill,
      stroke,
      'stroke-width': 3,
      'pointer-events': 'none',
    }));

    const letterIdx = simIdx >= 0 ? simIdx : winIdx;
    if (letterIdx >= 0) {
      const txt = el('text', {
        x: p.x,
        y: p.y - 18,
        'text-anchor': 'middle',
        'font-size': 15,
        'font-weight': 800,
        fill: '#b91c1c',
        'pointer-events': 'none',
      });
      txt.textContent = SIM_LETTERS[letterIdx];
      dom.simSvg.appendChild(txt);
    }

    const hit = el('circle', {
      cx: p.x,
      cy: p.y,
      r: 22,
      fill: 'transparent',
      class: canInteract ? 'dot-hit' : '',
    });
    if (canInteract) {
      hit.addEventListener('click', (e) => {
        if (e.button !== 0) return;
        handleDotClick(i);
      });
    }
    dom.simSvg.appendChild(hit);
  }
}

function countLines(owner) {
  let n = 0;
  for (const val of edges.values()) if (val === owner) n++;
  return n;
}

function render() {
  const pLines = countLines('player');
  const aLines = countLines('ai');
  const left = getAvailableEdges(edges).length;

  dom.hudPLines.textContent = String(pLines);
  dom.hudALines.textContent = String(aLines);
  dom.hudLeft.textContent = String(left);
  dom.hudTurn.textContent = gameOver ? '게임 종료' : turn === 'player' ? '플레이어 (파랑)' : 'AI (빨강)';

  dom.btnSim.disabled = gameOver || turn !== 'player' || edges.size < 3;
  dom.btnSim.classList.toggle('calling', simMode);
  dom.btnSimCancel.classList.toggle('hidden', !simMode || gameOver);

  renderBoard();
}

function finishGame(winner, detail, tri = null) {
  clearTimer();
  gameOver = true;
  simMode = false;
  selectedDot = null;
  if (tri) winTriangle = tri;
  dom.resultTitle.textContent = winner === 'player' ? '플레이어 승리' : 'AI 승리';
  dom.resultDetail.textContent = detail;
  dom.statusText.textContent = `${dom.resultTitle.textContent} · ${detail}`;
  dom.resultBanner.classList.remove('hidden');
  render();
}

function handleDotClick(idx) {
  if (isMp()) {
    if (gameOver || !isMyMpTurn()) return;
  } else {
    if (gameOver || turn !== 'player') return;
  }

  if (simMode) {
    const pos = simPicks.indexOf(idx);
    if (pos >= 0) {
      simPicks.splice(pos, 1);
      render();
      return;
    }
    simPicks.push(idx);
    if (simPicks.length < 3) {
      dom.statusText.textContent = `SIM 지목 중 (${simPicks.length}/3) · 다음 점 클릭`;
      render();
      return;
    }

    // 3점 지목 완료 -> 단색 삼각형 검증
    const [a, b, c] = simPicks;
    const triOwner = checkTriangleColor(edges, a, b, c);
    if (isMp()) {
      const oppId = mpRoom.p1Id === mpUser.uid ? mpRoom.p2Id : mpRoom.p1Id;
      const entries = Array.from(edges.entries());
      if (triOwner) {
        updateRoom(urlRoomId, {
          status: 'finished',
          winnerId: mpUser.uid,
          stateJson: JSON.stringify({ edges: entries, winTriangle: { dots: [a, b, c], owner: triOwner }, detail: 'S-I-M 삼각형 지목 성공' }),
        });
      } else {
        updateRoom(urlRoomId, {
          status: 'finished',
          winnerId: oppId,
          stateJson: JSON.stringify({ edges: entries, winTriangle: null, detail: '오인 SIM 선언 · 즉시 패배' }),
        });
      }
      simMode = false;
      simPicks = [];
      return;
    }
    if (triOwner) {
      finishGame('player', 'S-I-M 삼각형 지목 성공', { dots: [a, b, c], owner: triOwner });
    } else {
      finishGame('ai', '오인 SIM 선언 · 즉시 패배');
    }
    return;
  }

  // 일반 간선 연결
  if (selectedDot === null) {
    selectedDot = idx;
    dom.statusText.textContent = '연결할 다른 점 클릭';
    render();
    return;
  }
  if (selectedDot === idx) {
    selectedDot = null;
    dom.statusText.textContent = '두 점 클릭하여 실선 연결';
    render();
    return;
  }

  const key = edgeKey(selectedDot, idx);
  if (edges.has(key)) {
    dom.statusText.textContent = '이미 연결된 선 · 다른 점 선택';
    selectedDot = idx;
    render();
    return;
  }

  if (isMp()) {
    const nextEdges = new Map(edges);
    nextEdges.set(key, myMpSide());
    selectedDot = null;
    const oppId = mpRoom.p1Id === mpUser.uid ? mpRoom.p2Id : mpRoom.p1Id;
    updateRoom(urlRoomId, {
      stateJson: JSON.stringify({ edges: Array.from(nextEdges.entries()), winTriangle: null, detail: '' }),
      turnId: oppId,
    });
    return;
  }

  edges.set(key, 'player');
  selectedDot = null;
  turn = 'ai';
  dom.statusText.textContent = 'AI 차례 진행 중';
  render();
  scheduleAi();
}

function scheduleAi() {
  clearTimer();
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (gameOver || turn !== 'ai') return;

    // AI가 기존 단색 삼각형을 발견하면 SIM 선언
    const found = shouldAiCallSim(edges, difficulty);
    if (found) {
      finishGame('ai', 'AI가 S-I-M 삼각형 지목', found);
      return;
    }

    const mv = chooseAiEdge(edges, difficulty);
    if (!mv) {
      finishGame('player', '남은 간선 없음');
      return;
    }

    edges.set(mv.key, 'ai');
    turn = 'player';
    dom.statusText.textContent = '두 점 클릭 연결 또는 SIM! 버튼으로 삼각형 지목';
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
  edges = new Map();
  selectedDot = null;
  simMode = false;
  simPicks = [];
  winTriangle = null;
  gameOver = false;
  dom.resultBanner.classList.add('hidden');
  turn = orderMode === 'random' ? (Math.random() < 0.5 ? 'player' : 'ai') : orderMode;
  dom.statusText.textContent = turn === 'player'
    ? '두 점 클릭하여 파란 실선 연결 (삼각형 자동 판정 없음)'
    : 'AI 차례 진행 중';
  render();
  if (turn === 'ai') scheduleAi();
}

dom.btnSim.addEventListener('click', () => {
  if (gameOver || turn !== 'player' || edges.size < 3) return;
  simMode = !simMode;
  simPicks = [];
  selectedDot = null;
  dom.statusText.textContent = simMode
    ? 'SIM! 단색 삼각형 점 3개(S-I-M) 클릭 (오인 시 즉시 패배)'
    : '두 점 클릭하여 파란 실선 연결';
  render();
});

dom.btnSimCancel.addEventListener('click', () => {
  simMode = false;
  simPicks = [];
  dom.statusText.textContent = '두 점 클릭하여 파란 실선 연결';
  render();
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
  dom.orderGroup.closest('.option-group').classList.add('hidden');
  dom.diffGroup.closest('.option-group').classList.add('hidden');
  dom.statusText.textContent = '로그인 확인 중...';

  const mpLobby = createMpLobby({
    gameTitle: '심 (Sim)',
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
        stateJson: JSON.stringify({ edges: [], winTriangle: null, detail: '' }),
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
      edges = new Map(Array.isArray(st.edges) ? st.edges : []);
      winTriangle = st.winTriangle || null;
      gameOver = room.status === 'finished';

      const myTurn = isMyMpTurn();
      turn = myTurn ? 'player' : 'ai';
      dom.hudPLines.textContent = String(countLines('player'));
      dom.hudALines.textContent = String(countLines('ai'));
      dom.hudLeft.textContent = String(getAvailableEdges(edges).length);
      dom.btnSim.disabled = gameOver || !myTurn || edges.size < 3;
      dom.btnSim.classList.toggle('calling', simMode);
      dom.btnSimCancel.classList.toggle('hidden', !simMode || gameOver);

      if (gameOver) {
        const won = room.winnerId === user.uid;
        dom.resultTitle.textContent = won ? '승리' : '패배';
        dom.resultDetail.textContent = st.detail || 'S-I-M 판정 종료';
        dom.hudTurn.textContent = dom.resultTitle.textContent;
        dom.statusText.textContent = `${dom.resultTitle.textContent} · ${dom.resultDetail.textContent}`;
        dom.resultBanner.classList.remove('hidden');
        if (mpRecordedKey !== `${urlRoomId}_${edges.size}`) {
          mpRecordedKey = `${urlRoomId}_${edges.size}`;
          recordMatchResult(user.uid, won ? 'win' : 'loss');
        }
      } else {
        dom.resultBanner.classList.add('hidden');
        const myLabel = myMpSide() === 'player' ? '파랑 실선' : '빨강 점선';
        dom.hudTurn.textContent = myTurn ? `내 차례 (${myLabel})` : '상대 차례';
        dom.statusText.textContent = myTurn ? '두 점 클릭 연결 또는 SIM! 선언' : '상대 선택 대기 중...';
      }
      renderBoard();
    });
  });
}

if (isMp()) initMp();
else startNewGame();
