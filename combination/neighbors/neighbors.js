/**
 * 이웃(Neighbors) 메인 UI 컨트롤러
 */
import {
  SIZE,
  TOTAL_CELLS,
  buildScoringSteps,
  chooseAiCell,
  createEmptyGrid,
  rollDie,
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

const dom = {
  tabPlay: document.getElementById('tab-play'),
  tabRules: document.getElementById('tab-rules'),
  panelPlay: document.getElementById('panel-play'),
  panelRules: document.getElementById('panel-rules'),
  diffGroup: document.getElementById('diff-group'),
  btnNewGame: document.getElementById('btn-new-game'),
  btnRetry: document.getElementById('btn-result-retry'),
  hudRound: document.getElementById('hud-round'),
  hudDie: document.getElementById('hud-die'),
  hudPlayerScore: document.getElementById('hud-player-score'),
  hudAiScore: document.getElementById('hud-ai-score'),
  dieSvgText: document.getElementById('die-svg-text'),
  dieCaption: document.getElementById('die-caption'),
  dieValue: document.getElementById('die-value'),
  playerGrid: document.getElementById('player-grid'),
  aiGrid: document.getElementById('ai-grid'),
  playerDelta: document.getElementById('player-delta'),
  aiDelta: document.getElementById('ai-delta'),
  playerBreakdown: document.getElementById('player-breakdown'),
  aiBreakdown: document.getElementById('ai-breakdown'),
  statusText: document.getElementById('status-text'),
  resultBanner: document.getElementById('result-banner'),
  resultTitle: document.getElementById('result-title'),
  resultDetail: document.getElementById('result-detail'),
};

let difficulty = 'normal';
let playerGrid = createEmptyGrid();
let aiGrid = createEmptyGrid();
let round = 1;
let currentDie = 1;
let phase = 'play'; // 'play' | 'scoring' | 'done'
let lastPlayerCell = null;
let lastAiCell = null;
let scoringTimer = null;

const urlRoomId = new URLSearchParams(window.location.search).get('room');
let mpUser = null;
let mpRoom = null;
let mpUnsub = null;
let mpRecordedKey = null;
let mpScoredKey = null;

function isMp() { return Boolean(urlRoomId); }
function isMpP1() { return Boolean(mpRoom && mpUser && mpRoom.p1Id === mpUser.uid); }

// 점수 애니메이션 중 강조 정보
let scanInfo = null; // { kind, index, pHits: Set, aHits: Set }
let pRowRunning = 0;
let pColRunning = 0;
let aRowRunning = 0;
let aColRunning = 0;

function clearScoringTimer() {
  if (scoringTimer !== null) {
    clearTimeout(scoringTimer);
    scoringTimer = null;
  }
}

function buildGridButtons(container, isPlayer) {
  container.innerHTML = '';
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cell-btn mono ${isPlayer ? 'player-cell' : 'ai-cell'}`;
      btn.dataset.r = String(r);
      btn.dataset.c = String(c);
      btn.setAttribute('aria-label', `${isPlayer ? '내 보드' : 'AI 보드'} ${r + 1}행 ${c + 1}열`);
      if (isPlayer) {
        btn.addEventListener('click', () => handlePlayerPlace(r, c));
      } else {
        btn.disabled = true;
      }
      container.appendChild(btn);
    }
  }
}

function renderBoard(container, grid, isPlayer) {
  const buttons = container.querySelectorAll('.cell-btn');
  const recent = isPlayer ? lastPlayerCell : lastAiCell;
  const hitSet = scanInfo ? (isPlayer ? scanInfo.pHits : scanInfo.aHits) : null;

  buttons.forEach((btn) => {
    const r = Number(btn.dataset.r);
    const c = Number(btn.dataset.c);
    const val = grid[r][c];
    const key = `${r},${c}`;

    btn.textContent = val === null ? '' : String(val);
    btn.classList.toggle('filled', val !== null);
    btn.classList.toggle('recent', !scanInfo && recent && recent.r === r && recent.c === c);

    const onScanLine =
      scanInfo && ((scanInfo.kind === 'row' && scanInfo.index === r) || (scanInfo.kind === 'col' && scanInfo.index === c));
    btn.classList.toggle('scan-line', Boolean(onScanLine));
    btn.classList.toggle('run-hit', Boolean(hitSet && hitSet.has(key)));

    if (isPlayer) {
      btn.disabled = phase !== 'play' || val !== null;
    }
  });
}

function render() {
  dom.hudRound.textContent = `${Math.min(round, TOTAL_CELLS)} / ${TOTAL_CELLS}`;
  dom.hudDie.textContent = phase === 'play' ? String(currentDie) : '종료';
  dom.dieSvgText.textContent = phase === 'play' ? String(currentDie) : '끝';
  dom.dieCaption.textContent =
    phase === 'play' ? '이번 주사위 숫자 (동시 배치)' : phase === 'scoring' ? '순차 점수 집계 중' : '최종 집계 완료';
  dom.dieValue.textContent = phase === 'play' ? `${currentDie}` : phase === 'scoring' ? '집계 중' : '완료';

  const pTotal = pRowRunning + pColRunning;
  const aTotal = aRowRunning + aColRunning;
  if (phase === 'play') {
    dom.hudPlayerScore.textContent = '-';
    dom.hudAiScore.textContent = '-';
    dom.playerBreakdown.textContent = '가로 - · 세로 -';
    dom.aiBreakdown.textContent = '가로 - · 세로 -';
  } else {
    dom.hudPlayerScore.textContent = String(pTotal);
    dom.hudAiScore.textContent = String(aTotal);
    dom.playerBreakdown.textContent = `가로 ${pRowRunning} · 세로 ${pColRunning}`;
    dom.aiBreakdown.textContent = `가로 ${aRowRunning} · 세로 ${aColRunning}`;
  }

  renderBoard(dom.playerGrid, playerGrid, true);
  renderBoard(dom.aiGrid, aiGrid, false);
}

function handlePlayerPlace(r, c) {
  if (phase !== 'play') return;
  if (playerGrid[r][c] !== null) return;

  if (isMp()) {
    if (!mpRoom || !mpUser || mpRoom.phase === 'setup') return;
    const myField = isMpP1() ? 'p1Move' : 'p2Move';
    if (mpRoom[myField]) return;
    updateRoom(urlRoomId, { [myField]: `${r},${c}` });
    dom.statusText.textContent = '상대 배치 대기 중...';
    return;
  }

  playerGrid[r][c] = currentDie;
  lastPlayerCell = { r, c };

  const aiMove = chooseAiCell(aiGrid, currentDie, difficulty);
  if (aiMove) {
    aiGrid[aiMove.r][aiMove.c] = currentDie;
    lastAiCell = aiMove;
  }

  if (round >= TOTAL_CELLS) {
    startScoring();
    return;
  }

  round += 1;
  currentDie = rollDie();
  dom.statusText.textContent = `숫자 ${currentDie} 배치 위치 선택`;
  render();
}

function startScoring() {
  phase = 'scoring';
  lastPlayerCell = null;
  lastAiCell = null;
  pRowRunning = 0;
  pColRunning = 0;
  aRowRunning = 0;
  aColRunning = 0;
  dom.playerDelta.textContent = '';
  dom.aiDelta.textContent = '';

  const pData = buildScoringSteps(playerGrid);
  const aData = buildScoringSteps(aiGrid);
  let stepIdx = 0;

  dom.statusText.textContent = '행 → 열 순서 점수 계산 중';
  render();

  const runStep = () => {
    if (stepIdx >= pData.steps.length) {
      finishGame(pData, aData);
      return;
    }

    const ps = pData.steps[stepIdx];
    const as = aData.steps[stepIdx];
    const pHits = new Set();
    const aHits = new Set();
    for (const run of ps.runs) for (const pt of run.cells) pHits.add(`${pt.r},${pt.c}`);
    for (const run of as.runs) for (const pt of run.cells) aHits.add(`${pt.r},${pt.c}`);

    if (ps.kind === 'row') {
      pRowRunning += ps.delta;
      aRowRunning += as.delta;
    } else {
      pColRunning += ps.delta;
      aColRunning += as.delta;
    }

    scanInfo = { kind: ps.kind, index: ps.index, pHits, aHits };
    dom.playerDelta.textContent = ps.delta > 0 ? `+${ps.delta}` : '+0';
    dom.aiDelta.textContent = as.delta > 0 ? `+${as.delta}` : '+0';
    const label = ps.kind === 'row' ? `${ps.index + 1}행` : `${ps.index + 1}열`;
    dom.statusText.textContent = `${label} 집계 · 나 +${ps.delta} / AI +${as.delta}`;
    render();

    stepIdx += 1;
    scoringTimer = setTimeout(runStep, 560);
  };

  scoringTimer = setTimeout(runStep, 420);
}

function finishGame(pData, aData) {
  scoringTimer = null;
  phase = 'done';
  scanInfo = null;
  pRowRunning = pData.rowTotal;
  pColRunning = pData.colTotal;
  aRowRunning = aData.rowTotal;
  aColRunning = aData.colTotal;
  dom.playerDelta.textContent = `총 ${pData.total}`;
  dom.aiDelta.textContent = `총 ${aData.total}`;

  if (isMp() && mpRoom && mpUser) {
    const title = pData.total > aData.total ? '승리' : aData.total > pData.total ? '패배' : '무승부';
    dom.resultTitle.textContent = title;
    dom.resultDetail.textContent = `나 ${pData.total} vs 상대 ${aData.total}`;
    if (mpRecordedKey !== `${urlRoomId}_${mpRoom.updatedAt?.seconds || 1}`) {
      mpRecordedKey = `${urlRoomId}_${mpRoom.updatedAt?.seconds || 1}`;
      recordMatchResult(mpUser.uid, pData.total > aData.total ? 'win' : aData.total > pData.total ? 'loss' : 'draw');
    }
  } else if (pData.total > aData.total) {
    dom.resultTitle.textContent = '플레이어 승리';
    dom.resultDetail.textContent = `나 ${pData.total} vs AI ${aData.total}`;
  } else if (aData.total > pData.total) {
    dom.resultTitle.textContent = 'AI 승리';
    dom.resultDetail.textContent = `나 ${pData.total} vs AI ${aData.total}`;
  } else {
    dom.resultTitle.textContent = '무승부';
    dom.resultDetail.textContent = `나 ${pData.total} vs AI ${aData.total}`;
  }

  dom.statusText.textContent = '최종 집계 완료';
  dom.resultBanner.classList.remove('hidden');
  render();
}

function startNewGame() {
  if (isMp()) {
    if (!mpRoom || !mpUser) return;
    clearScoringTimer();
    mpScoredKey = null;
    mpRecordedKey = null;
    updateRoom(urlRoomId, { phase: 'setup', voteP1: null, voteP2: null, p1Move: null, p2Move: null, winnerId: null, status: 'playing' });
    return;
  }
  clearScoringTimer();
  playerGrid = createEmptyGrid();
  aiGrid = createEmptyGrid();
  round = 1;
  currentDie = rollDie();
  phase = 'play';
  lastPlayerCell = null;
  lastAiCell = null;
  scanInfo = null;
  pRowRunning = 0;
  pColRunning = 0;
  aRowRunning = 0;
  aColRunning = 0;
  dom.playerDelta.textContent = '';
  dom.aiDelta.textContent = '';
  dom.resultBanner.classList.add('hidden');
  dom.statusText.textContent = `숫자 ${currentDie} 배치 위치 선택`;
  render();
}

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

buildGridButtons(dom.playerGrid, true);
buildGridButtons(dom.aiGrid, false);

function initMp() {
  dom.diffGroup.closest('.option-group').classList.add('hidden');
  dom.statusText.textContent = '로그인 확인 중...';

  const mpLobby = createMpLobby({
    gameTitle: '이웃 (Neighbors)',
    onUpdateSettings: (patch) => updateRoom(urlRoomId, patch),
    onStart: (r) => {
      const firstId = pickFirstTurnId(r);
      mpScoredKey = null;
      mpRecordedKey = null;
      updateRoom(urlRoomId, {
        phase: 'playing',
        firstTurnId: firstId,
        turnId: firstId,
        p1Move: null,
        p2Move: null,
        winnerId: null,
        status: 'playing',
        stateJson: JSON.stringify({
          round: 1,
          die: rollDie(),
          p1Grid: Array(TOTAL_CELLS).fill(null),
          p2Grid: Array(TOTAL_CELLS).fill(null),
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
      if (room.p2Id === user.uid && !room.p2Name && prof) updateRoom(urlRoomId, { p2Name: prof.nickname || prof.username });

      const st = parseRoomState(room);
      const amP1 = room.p1Id === user.uid;
      const p1Flat = Array.isArray(st.p1Grid) && st.p1Grid.length === TOTAL_CELLS ? st.p1Grid : Array(TOTAL_CELLS).fill(null);
      const p2Flat = Array.isArray(st.p2Grid) && st.p2Grid.length === TOTAL_CELLS ? st.p2Grid : Array(TOTAL_CELLS).fill(null);
      const myFlat = amP1 ? p1Flat : p2Flat;
      const oppFlat = amP1 ? p2Flat : p1Flat;
      playerGrid = Array.from({ length: SIZE }, (_, r) => Array.from({ length: SIZE }, (_, c) => myFlat[r * SIZE + c]));
      aiGrid = Array.from({ length: SIZE }, (_, r) => Array.from({ length: SIZE }, (_, c) => oppFlat[r * SIZE + c]));
      round = Number(st.round) || 1;
      currentDie = Number(st.die) || 1;

      // 양쪽 모두 이번 라운드 제출 완료 시 p1이 확정 반영
      if (amP1 && room.phase === 'playing' && room.status === 'playing' && room.p1Move && room.p2Move) {
        const [r1, c1] = room.p1Move.split(',').map(Number);
        const [r2, c2] = room.p2Move.split(',').map(Number);
        const nextP1 = [...p1Flat];
        const nextP2 = [...p2Flat];
        nextP1[r1 * SIZE + c1] = currentDie;
        nextP2[r2 * SIZE + c2] = currentDie;
        if (round >= TOTAL_CELLS) {
          updateRoom(urlRoomId, {
            p1Move: null,
            p2Move: null,
            status: 'finished',
            stateJson: JSON.stringify({ round, die: currentDie, p1Grid: nextP1, p2Grid: nextP2 }),
          });
        } else {
          updateRoom(urlRoomId, {
            p1Move: null,
            p2Move: null,
            stateJson: JSON.stringify({ round: round + 1, die: rollDie(), p1Grid: nextP1, p2Grid: nextP2 }),
          });
        }
        return;
      }

      if (room.status === 'finished') {
        const key = `${urlRoomId}_${room.updatedAt?.seconds || 1}`;
        if (mpScoredKey !== key) {
          mpScoredKey = key;
          startScoring();
        }
        return;
      }

      phase = 'play';
      dom.resultBanner.classList.add('hidden');
      const myMoved = amP1 ? Boolean(room.p1Move) : Boolean(room.p2Move);
      dom.statusText.textContent = myMoved ? '상대 배치 대기 중...' : `숫자 ${currentDie} 배치 위치 선택`;
      render();
    });
  });
}

if (isMp()) initMp();
else startNewGame();
