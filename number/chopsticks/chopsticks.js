/**
 * 젓가락(Chopsticks) 메인 UI 컨트롤러
 */
import {
  applyMove,
  chooseAiMove,
  getValidSplits,
  getWinner,
  stateKey,
} from './ai.js?v=2';
import {
  getUserProfile,
  parseRoomState,
  recordMatchResult,
  subscribeRoom,
  updateRoom,
  watchAuth,
} from '../../firebase-auth.js?v=4';
import { createMpLobby, pickFirstTurnId } from '../../mp-lobby.js?v=3';

const HAND_LABELS = ['왼손', '오른손'];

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
  hudAiHands: document.getElementById('hud-ai-hands'),
  hudPlayerHands: document.getElementById('hud-player-hands'),
  hudMoves: document.getElementById('hud-moves'),
  lastMoveBadge: document.getElementById('last-move-badge'),
  splitButtons: document.getElementById('split-buttons'),
  statusText: document.getElementById('status-text'),
  resultBanner: document.getElementById('result-banner'),
  resultTitle: document.getElementById('result-title'),
  resultDetail: document.getElementById('result-detail'),
  aiHands: [
    document.getElementById('ai-hand-0'),
    document.getElementById('ai-hand-1'),
  ],
  playerHands: [
    document.getElementById('player-hand-0'),
    document.getElementById('player-hand-1'),
  ],
};

let orderMode = 'player';
let difficulty = 'normal';
let state = { player: [1, 1], ai: [1, 1] };
let turn = 'player';
let selectedPlayerIdx = null;
let moveCount = 0;
let gameOver = false;
let aiTimer = null;
let recentCounts = new Map();
let lastFlash = null;
let lastMoveText = '시작 상태 1 / 1';

// 멀티플레이 상태
const urlRoomId = new URLSearchParams(window.location.search).get('room');
let mpUser = null;
let mpRoom = null;
let mpUnsub = null;
let mpRecordedKey = null;

function isMp() { return Boolean(urlRoomId); }
function isMyMpTurn() { return Boolean(mpRoom && mpUser && mpRoom.status === 'playing' && mpRoom.phase !== 'setup' && mpRoom.turnId === mpUser.uid); }
function isMpHost() { return Boolean(mpRoom && mpUser && mpRoom.p1Id === mpUser.uid); }

function handPalette(side, count) {
  if (count === 0) {
    return { fill: '#e2e8f0', stroke: '#64748b', text: '#475569' };
  }
  if (side === 'ai') {
    return { fill: '#fecaca', stroke: '#b91c1c', text: '#7f1d1d' };
  }
  return { fill: '#bae6fd', stroke: '#0369a1', text: '#0c4a6e' };
}

function buildHandSvg(count, side) {
  const { fill, stroke, text } = handPalette(side, count);

  let fingers = '';
  if (count === 0) {
    fingers = `
      <rect x="18" y="32" width="44" height="36" rx="14" fill="${fill}" stroke="${stroke}" stroke-width="2.6" />
      <line x1="29" y1="34" x2="29" y2="50" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" />
      <line x1="40" y1="34" x2="40" y2="50" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" />
      <line x1="51" y1="34" x2="51" y2="50" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" />
      <text x="40" y="61" text-anchor="middle" font-size="14" font-weight="800" fill="${text}">0</text>
    `;
  } else {
    if (count === 1) {
      fingers = `<rect x="24" y="9" width="11" height="35" rx="5.5" fill="${fill}" stroke="${stroke}" stroke-width="2.4" />`;
    } else if (count === 2) {
      fingers = `
        <rect x="23" y="9" width="10.5" height="35" rx="5.2" fill="${fill}" stroke="${stroke}" stroke-width="2.4" />
        <rect x="37" y="7" width="10.5" height="37" rx="5.2" fill="${fill}" stroke="${stroke}" stroke-width="2.4" />
      `;
    } else if (count === 3) {
      fingers = `
        <rect x="19" y="11" width="10" height="33" rx="5" fill="${fill}" stroke="${stroke}" stroke-width="2.4" />
        <rect x="32" y="7" width="10" height="37" rx="5" fill="${fill}" stroke="${stroke}" stroke-width="2.4" />
        <rect x="45" y="10" width="10" height="34" rx="5" fill="${fill}" stroke="${stroke}" stroke-width="2.4" />
      `;
    } else if (count === 4) {
      fingers = `
        <rect x="16" y="13" width="9.5" height="31" rx="4.7" fill="${fill}" stroke="${stroke}" stroke-width="2.3" />
        <rect x="28" y="8" width="9.5" height="36" rx="4.7" fill="${fill}" stroke="${stroke}" stroke-width="2.3" />
        <rect x="40" y="9" width="9.5" height="35" rx="4.7" fill="${fill}" stroke="${stroke}" stroke-width="2.3" />
        <rect x="52" y="14" width="9.5" height="30" rx="4.7" fill="${fill}" stroke="${stroke}" stroke-width="2.3" />
      `;
    }

    const palmX = count === 4 ? 15 : 17;
    const palmW = count === 4 ? 50 : 46;
    fingers += `
      <rect x="${palmX}" y="36" width="${palmW}" height="32" rx="13" fill="${fill}" stroke="${stroke}" stroke-width="2.6" />
      <text x="40" y="58" text-anchor="middle" font-size="16" font-weight="800" fill="${text}">${count}</text>
    `;
  }

  return `<svg viewBox="0 0 80 80" class="hand-svg" aria-hidden="true">${fingers}</svg>`;
}

function liveHandIndices(hands) {
  const arr = [];
  if (hands[0] > 0) arr.push(0);
  if (hands[1] > 0) arr.push(1);
  return arr;
}

function recordState() {
  const key = stateKey(state, turn);
  recentCounts.set(key, (recentCounts.get(key) || 0) + 1);
}

function describeMove(side, prevState, move, nextState) {
  const actor = side === 'player' ? '내' : 'AI';
  const target = side === 'player' ? 'AI' : '내';
  if (move.type === 'tap') {
    const atkVal = prevState[side][move.from];
    const oldVal = prevState[side === 'player' ? 'ai' : 'player'][move.to];
    const newVal = nextState[side === 'player' ? 'ai' : 'player'][move.to];
    const sum = oldVal + atkVal;
    const tail = newVal === 0 ? '아웃 (0)' : sum > 5 ? `${sum}→${newVal}` : `${newVal}`;
    return `${actor} ${HAND_LABELS[move.from]}(${atkVal}) → ${target} ${HAND_LABELS[move.to]} ${tail}`;
  }
  return `${actor} 나누기: ${prevState[side][0]}/${prevState[side][1]} → ${move.hands[0]}/${move.hands[1]}`;
}

function renderSplitPanel() {
  dom.splitButtons.innerHTML = '';
  const splits = getValidSplits(state.player);
  const canInteract = !gameOver && turn === 'player';

  if (splits.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'split-empty';
    empty.textContent = '가능 나누기 없음';
    dom.splitButtons.appendChild(empty);
    return;
  }

  for (const sp of splits) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'split-btn mono';
    btn.disabled = !canInteract;
    btn.textContent = `${sp.hands[0]} / ${sp.hands[1]}`;
    btn.addEventListener('click', () => {
      if (gameOver || turn !== 'player') return;
      executeMove('player', sp);
    });
    dom.splitButtons.appendChild(btn);
  }
}

function renderHandButton(btn, side, idx) {
  const count = state[side][idx];
  const isOut = count === 0;
  const isPlayerTurn = !gameOver && turn === 'player';

  btn.innerHTML = `${buildHandSvg(count, side)}<span class="hand-meta">${HAND_LABELS[idx]} ${isOut ? '(아웃)' : `(${count})`}</span>`;
  btn.classList.toggle('is-out', isOut);

  const isSelected = side === 'player' && selectedPlayerIdx === idx && !isOut && isPlayerTurn;
  btn.classList.toggle('selected', isSelected);

  const pLive = liveHandIndices(state.player);
  const targetable = side === 'ai' && isPlayerTurn && !isOut && (selectedPlayerIdx !== null || pLive.length === 1);
  btn.classList.toggle('targetable', targetable);

  if (side === 'player') {
    btn.disabled = !isPlayerTurn || isOut;
  } else {
    btn.disabled = !targetable;
  }

  if (lastFlash && lastFlash.side === side && lastFlash.indices.includes(idx)) {
    btn.classList.remove('flash');
    void btn.offsetWidth;
    btn.classList.add('flash');
  }
}

function render() {
  dom.hudAiHands.textContent = `${state.ai[0]} / ${state.ai[1]}`;
  dom.hudPlayerHands.textContent = `${state.player[0]} / ${state.player[1]}`;
  dom.hudMoves.textContent = String(moveCount);
  dom.lastMoveBadge.textContent = lastMoveText;

  if (gameOver) {
    dom.hudTurn.textContent = '게임 종료';
  } else {
    dom.hudTurn.textContent = turn === 'player' ? '플레이어 (파랑)' : 'AI (빨강)';
  }

  renderHandButton(dom.aiHands[0], 'ai', 0);
  renderHandButton(dom.aiHands[1], 'ai', 1);
  renderHandButton(dom.playerHands[0], 'player', 0);
  renderHandButton(dom.playerHands[1], 'player', 1);
  renderSplitPanel();

  if (gameOver) {
    const winner = getWinner(state);
    dom.resultBanner.classList.remove('hidden');
    if (winner === 'player') {
      dom.resultTitle.textContent = '플레이어 승리';
      dom.resultDetail.textContent = 'AI 양손 아웃';
      dom.statusText.textContent = '승리 완료';
    } else {
      dom.resultTitle.textContent = 'AI 승리';
      dom.resultDetail.textContent = '플레이어 양손 아웃';
      dom.statusText.textContent = '패배 종료';
    }
  } else {
    dom.resultBanner.classList.add('hidden');
    if (turn === 'ai') {
      dom.statusText.textContent = 'AI 계산 중';
    } else if (selectedPlayerIdx !== null) {
      dom.statusText.textContent = `${HAND_LABELS[selectedPlayerIdx]} 선택됨 · AI 손 클릭`;
    } else if (liveHandIndices(state.player).length === 1) {
      dom.statusText.textContent = 'AI 손 클릭 또는 나누기 선택';
    } else {
      dom.statusText.textContent = '내 손 선택 후 AI 손 클릭';
    }
  }

  lastFlash = null;
}

function executeMove(side, move) {
  if (isMp()) {
    if (gameOver || !isMyMpTurn() || side !== 'player') return;
    const prevState = {
      player: [state.player[0], state.player[1]],
      ai: [state.ai[0], state.ai[1]],
    };
    const nextState = applyMove(state, 'player', move);
    const nextText = describeMove('player', prevState, move, nextState);
    const nextMoves = moveCount + 1;
    const host = isMpHost();
    const p1Hands = host ? nextState.player : nextState.ai;
    const p2Hands = host ? nextState.ai : nextState.player;
    const oppId = host ? mpRoom.p2Id : mpRoom.p1Id;
    const winner = getWinner(nextState);
    const stateJson = JSON.stringify({
      p1Hands,
      p2Hands,
      moveCount: nextMoves,
      lastMoveText: nextText,
    });
    selectedPlayerIdx = null;
    if (winner) {
      updateRoom(urlRoomId, { stateJson, status: 'finished', winnerId: mpUser.uid });
    } else {
      updateRoom(urlRoomId, { stateJson, turnId: oppId });
    }
    return;
  }
  const prevState = {
    player: [state.player[0], state.player[1]],
    ai: [state.ai[0], state.ai[1]],
  };
  const nextState = applyMove(state, side, move);
  lastMoveText = describeMove(side, prevState, move, nextState);
  state = nextState;
  moveCount += 1;
  selectedPlayerIdx = null;

  if (move.type === 'tap') {
    lastFlash = { side: side === 'player' ? 'ai' : 'player', indices: [move.to] };
  } else {
    lastFlash = { side, indices: [0, 1] };
  }

  const winner = getWinner(state);
  if (winner) {
    gameOver = true;
    render();
    return;
  }

  turn = side === 'player' ? 'ai' : 'player';
  recordState();
  render();

  if (turn === 'ai') {
    scheduleAiTurn();
  }
}

function scheduleAiTurn() {
  if (aiTimer) clearTimeout(aiTimer);
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (gameOver || turn !== 'ai') return;
    const move = chooseAiMove(state, difficulty, recentCounts);
    if (!move) return;
    executeMove('ai', move);
  }, 460);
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
  if (aiTimer) {
    clearTimeout(aiTimer);
    aiTimer = null;
  }
  state = { player: [1, 1], ai: [1, 1] };
  moveCount = 0;
  gameOver = false;
  selectedPlayerIdx = null;
  lastFlash = null;
  recentCounts = new Map();

  if (orderMode === 'random') {
    turn = Math.random() < 0.5 ? 'player' : 'ai';
  } else {
    turn = orderMode;
  }

  lastMoveText = turn === 'player' ? '선공: 플레이어' : '선공: AI';
  recordState();
  render();

  if (turn === 'ai') {
    scheduleAiTurn();
  }
}

dom.playerHands.forEach((btn, idx) => {
  btn.addEventListener('click', () => {
    if (gameOver || turn !== 'player') return;
    if (state.player[idx] <= 0) return;
    selectedPlayerIdx = selectedPlayerIdx === idx ? null : idx;
    render();
  });
});

dom.aiHands.forEach((btn, idx) => {
  btn.addEventListener('click', () => {
    if (gameOver || turn !== 'player') return;
    if (state.ai[idx] <= 0) return;

    let fromIdx = selectedPlayerIdx;
    if (fromIdx === null) {
      const pLive = liveHandIndices(state.player);
      if (pLive.length === 1) {
        fromIdx = pLive[0];
      }
    }
    if (fromIdx === null || state.player[fromIdx] <= 0) return;

    executeMove('player', { type: 'tap', from: fromIdx, to: idx });
  });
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
  dom.tabPlay.setAttribute('aria-selected', 'true');
  dom.tabRules.classList.remove('active');
  dom.tabRules.setAttribute('aria-selected', 'false');
  dom.panelPlay.classList.remove('hidden');
  dom.panelRules.classList.add('hidden');
});

dom.tabRules.addEventListener('click', () => {
  dom.tabRules.classList.add('active');
  dom.tabRules.setAttribute('aria-selected', 'true');
  dom.tabPlay.classList.remove('active');
  dom.tabPlay.setAttribute('aria-selected', 'false');
  dom.panelRules.classList.remove('hidden');
  dom.panelPlay.classList.add('hidden');
});

function initMp() {
  dom.orderGroup.closest('.option-group').classList.add('hidden');
  dom.diffGroup.closest('.option-group').classList.add('hidden');
  dom.statusText.textContent = '로그인 확인 중...';

  const mpLobby = createMpLobby({
    gameTitle: '젓가락 (Chopsticks)',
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
        stateJson: JSON.stringify({
          p1Hands: [1, 1],
          p2Hands: [1, 1],
          moveCount: 0,
          lastMoveText: '시작 상태 1 / 1',
        }),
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
      if (room.p2Id === user.uid && !room.p2Name && prof) {
        updateRoom(urlRoomId, { p2Name: prof.nickname || prof.username });
      }
      const st = parseRoomState(room);
      const p1 = Array.isArray(st.p1Hands) ? st.p1Hands : [1, 1];
      const p2 = Array.isArray(st.p2Hands) ? st.p2Hands : [1, 1];
      const host = room.p1Id === user.uid;
      state = {
        player: host ? [...p1] : [...p2],
        ai: host ? [...p2] : [...p1],
      };
      moveCount = Number(st.moveCount) || 0;
      lastMoveText = st.lastMoveText || '시작 상태 1 / 1';
      gameOver = room.status === 'finished';
      const myTurn = isMyMpTurn();
      turn = myTurn ? 'player' : 'ai';

      render();
      if (gameOver) {
        const won = room.winnerId === user.uid;
        dom.resultTitle.textContent = won ? '승리' : '패배';
        dom.resultDetail.textContent = won ? '상대 양손 아웃' : '내 양손 아웃';
        dom.statusText.textContent = won ? '승리 완료' : '패배 종료';
        dom.resultBanner.classList.remove('hidden');
        if (mpRecordedKey !== `${urlRoomId}_${moveCount}`) {
          mpRecordedKey = `${urlRoomId}_${moveCount}`;
          recordMatchResult(user.uid, won ? 'win' : 'loss');
        }
      } else {
        const oppName = host ? (room.p2Name || '상대') : (room.p1Name || '상대');
        dom.hudTurn.textContent = myTurn ? '내 차례 (파랑)' : `${oppName} 차례 (빨강)`;
        if (!myTurn) dom.statusText.textContent = `${oppName} 선택 대기 중...`;
      }
    });
  });
}

if (isMp()) initMp();
else startNewGame();
