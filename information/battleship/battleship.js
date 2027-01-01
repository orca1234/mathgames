/**
 * 배틀쉽(Battleship - Salvo) 메인 UI 컨트롤러
 */
import {
  COLS_LABEL,
  SALVO_SIZE,
  SIZE,
  chooseAiSalvo,
  createRandomFleet,
  resolveSalvo,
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
const PX = 320;
const LABEL_PAD = 22;
const CELL = (PX - LABEL_PAD - 4) / SIZE;

const dom = {
  tabPlay: document.getElementById('tab-play'),
  tabRules: document.getElementById('tab-rules'),
  panelPlay: document.getElementById('panel-play'),
  panelRules: document.getElementById('panel-rules'),
  diffGroup: document.getElementById('diff-group'),
  btnShuffle: document.getElementById('btn-shuffle'),
  btnNewGame: document.getElementById('btn-new-game'),
  btnRetry: document.getElementById('btn-result-retry'),
  btnClearQueue: document.getElementById('btn-clear-queue'),
  btnFire: document.getElementById('btn-fire'),
  hudTurn: document.getElementById('hud-turn'),
  hudPShips: document.getElementById('hud-p-ships'),
  hudAShips: document.getElementById('hud-a-ships'),
  hudQueued: document.getElementById('hud-queued'),
  aiSvg: document.getElementById('ai-svg'),
  playerSvg: document.getElementById('player-svg'),
  salvoLog: document.getElementById('salvo-log'),
  statusText: document.getElementById('status-text'),
  resultBanner: document.getElementById('result-banner'),
  resultTitle: document.getElementById('result-title'),
  resultDetail: document.getElementById('result-detail'),
};

let difficulty = 'normal';
let playerShips = [];
let aiShips = [];
let playerFired = new Set();
let aiFired = new Set();
let queue = [];
let salvoLog = [];
let aiLog = [];
let turnCount = 0;
let gameOver = false;

const urlRoomId = new URLSearchParams(window.location.search).get('room');
let mpUser = null;
let mpRoom = null;
let mpUnsub = null;
let mpRecordedKey = null;

function isMp() { return Boolean(urlRoomId); }
function isMpP1() { return Boolean(mpRoom && mpUser && mpRoom.p1Id === mpUser.uid); }
function isMyMpTurn() { return Boolean(mpRoom && mpUser && mpRoom.status === 'playing' && mpRoom.phase !== 'setup' && mpRoom.turnId === mpUser.uid); }

function el(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function neededShots() {
  const remain = SIZE * SIZE - playerFired.size;
  return Math.min(SALVO_SIZE, remain);
}

function renderGrid(svg, ships, firedSet, showShips, isTargetBoard) {
  svg.innerHTML = '';

  for (let i = 0; i < SIZE; i++) {
    const colTxt = el('text', {
      x: LABEL_PAD + i * CELL + CELL / 2,
      y: 14,
      'text-anchor': 'middle',
      'font-size': 10,
      'font-weight': 700,
      fill: '#475569',
    });
    colTxt.textContent = COLS_LABEL[i];
    svg.appendChild(colTxt);

    const rowTxt = el('text', {
      x: 10,
      y: LABEL_PAD + i * CELL + CELL / 2 + 3.5,
      'text-anchor': 'middle',
      'font-size': 10,
      'font-weight': 700,
      fill: '#475569',
    });
    rowTxt.textContent = String(i + 1);
    svg.appendChild(rowTxt);
  }

  const shipCells = new Set();
  const sunkCells = new Set();
  for (const s of ships) {
    for (const c of s.cells) {
      shipCells.add(c.key);
      if (s.sunk) sunkCells.add(c.key);
    }
  }

  const queuedSet = new Set(queue.map((q) => `${q.r},${q.c}`));

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const key = `${r},${c}`;
      const x = LABEL_PAD + c * CELL;
      const y = LABEL_PAD + r * CELL;

      let fill = '#ffffff';
      if (sunkCells.has(key)) fill = '#fecaca';
      else if (showShips && shipCells.has(key)) fill = isTargetBoard ? '#fed7aa' : '#86efac';
      else if (isTargetBoard && queuedSet.has(key)) fill = '#fef08a';
      else if (firedSet.has(key)) fill = '#f1f5f9';

      svg.appendChild(el('rect', {
        x,
        y,
        width: CELL,
        height: CELL,
        fill,
        stroke: '#94a3b8',
        'stroke-width': 1,
      }));

      if (firedSet.has(key)) {
        // 적 판은 정확한 명중 여부 비공개(단, 격침된 배는 표시)
        svg.appendChild(el('circle', {
          cx: x + CELL / 2,
          cy: y + CELL / 2,
          r: 4.5,
          fill: isTargetBoard ? (sunkCells.has(key) ? '#dc2626' : '#0f766e') : (shipCells.has(key) ? '#be123c' : '#94a3b8'),
          'pointer-events': 'none',
        }));
      }

      if (isTargetBoard && queuedSet.has(key)) {
        svg.appendChild(el('circle', {
          cx: x + CELL / 2,
          cy: y + CELL / 2,
          r: 6,
          fill: 'none',
          stroke: '#ca8a04',
          'stroke-width': 2.2,
          'pointer-events': 'none',
        }));
      }

      if (isTargetBoard && !gameOver && !firedSet.has(key) && (!isMp() || isMyMpTurn())) {
        const hit = el('rect', { x, y, width: CELL, height: CELL, class: 'cell-hit' });
        hit.addEventListener('click', (e) => {
          if (e.button !== 0) return;
          toggleTarget(r, c);
        });
        svg.appendChild(hit);
      }
    }
  }
}

function toggleTarget(r, c) {
  if (gameOver) return;
  if (isMp() && !isMyMpTurn()) return;
  const key = `${r},${c}`;
  if (playerFired.has(key)) return;

  const idx = queue.findIndex((q) => q.r === r && q.c === c);
  if (idx >= 0) {
    queue.splice(idx, 1);
  } else if (queue.length < neededShots()) {
    queue.push({ r, c });
  }
  render();
}

function formatTargets(list) {
  return list.map((t) => `${COLS_LABEL[t.c]}${t.r + 1}`).join(', ');
}

function fireSalvo() {
  if (gameOver) return;
  if (isMp() && !isMyMpTurn()) return;
  const need = neededShots();
  if (queue.length !== need || need === 0) return;

  if (isMp()) {
    const amP1 = isMpP1();
    const targets = queue.slice();
    queue = [];
    const nextOppShips = aiShips.map((s) => ({ ...s, cells: s.cells.map((c) => ({ ...c })) }));
    const nextFired = new Set(playerFired);
    const res = resolveSalvo(nextOppShips, nextFired, targets);
    const sunkMsg = res.newlySunk.length > 0 ? ` · 격침(길이 ${res.newlySunk.join(',')})` : '';
    const nextLog = [{
      who: amP1 ? 'p1' : 'p2',
      text: `${amP1 ? (mpRoom.p1Name || 'P1') : (mpRoom.p2Name || 'P2')}: ${formatTargets(targets)}`,
      result: `${res.hits}명중 ${res.misses}빗나감${sunkMsg}`,
    }, ...salvoLog].slice(0, 20);
    const stateJson = JSON.stringify({
      p1Ships: amP1 ? playerShips : nextOppShips,
      p2Ships: amP1 ? nextOppShips : playerShips,
      p1Fired: amP1 ? Array.from(nextFired) : Array.from(aiFired),
      p2Fired: amP1 ? Array.from(aiFired) : Array.from(nextFired),
      salvoLog: nextLog,
      turnCount: turnCount + 1,
    });
    const oppId = amP1 ? mpRoom.p2Id : mpRoom.p1Id;
    if (res.allSunk) updateRoom(urlRoomId, { stateJson, status: 'finished', winnerId: mpUser.uid });
    else updateRoom(urlRoomId, { stateJson, turnId: oppId });
    return;
  }

  turnCount += 1;
  const targets = queue.slice();
  queue = [];

  const pRes = resolveSalvo(aiShips, playerFired, targets);
  const sunkMsg = pRes.newlySunk.length > 0 ? ` · 격침(길이 ${pRes.newlySunk.join(',')})` : '';
  salvoLog.unshift({
    who: 'player',
    text: `나: ${formatTargets(targets)}`,
    result: `${pRes.hits}명중 ${pRes.misses}빗나감${sunkMsg}`,
  });

  if (pRes.allSunk) {
    gameOver = true;
    dom.resultTitle.textContent = '플레이어 승리';
    dom.resultDetail.textContent = `${turnCount}턴 만에 AI 함대 격침`;
    dom.statusText.textContent = '승리 완료';
    dom.resultBanner.classList.remove('hidden');
    render();
    return;
  }

  // AI 3발 응사
  const aiTargets = chooseAiSalvo(aiFired, aiLog, difficulty);
  const aRes = resolveSalvo(playerShips, aiFired, aiTargets);
  aiLog.push({ targets: aiTargets, hits: aRes.hits });
  const aSunkMsg = aRes.newlySunk.length > 0 ? ` · 격침(길이 ${aRes.newlySunk.join(',')})` : '';
  salvoLog.unshift({
    who: 'ai',
    text: `AI: ${formatTargets(aiTargets)}`,
    result: `${aRes.hits}명중 ${aRes.misses}빗나감${aSunkMsg}`,
  });

  if (aRes.allSunk) {
    gameOver = true;
    dom.resultTitle.textContent = 'AI 승리';
    dom.resultDetail.textContent = `${turnCount}턴 만에 내 함대 격침`;
    dom.statusText.textContent = '패배 종료';
    dom.resultBanner.classList.remove('hidden');
  } else {
    dom.statusText.textContent = `나 ${pRes.hits}명중${sunkMsg} / AI ${aRes.hits}명중${aSunkMsg}`;
  }

  render();
}

function render() {
  const pAlive = playerShips.filter((s) => !s.sunk).length;
  const aAlive = aiShips.filter((s) => !s.sunk).length;
  const need = neededShots();

  dom.hudTurn.textContent = String(turnCount);
  dom.hudPShips.textContent = `${pAlive}척`;
  dom.hudAShips.textContent = `${aAlive}척`;
  dom.hudQueued.textContent = `${queue.length} / ${need}`;
  dom.btnFire.disabled = gameOver || queue.length !== need || need === 0;
  dom.btnShuffle.disabled = turnCount > 0 || gameOver;

  renderGrid(dom.aiSvg, aiShips, playerFired, gameOver, true);
  renderGrid(dom.playerSvg, playerShips, aiFired, true, false);

  dom.salvoLog.innerHTML = '';
  for (const row of salvoLog.slice(0, 14)) {
    const div = document.createElement('div');
    div.className = `salvo-row mono ${row.who}`;
    div.innerHTML = `<span>${row.text}</span><span>${row.result}</span>`;
    dom.salvoLog.appendChild(div);
  }
}

function shufflePlayerFleet() {
  if (turnCount > 0 || gameOver) return;
  playerShips = createRandomFleet();
  dom.statusText.textContent = '내 함대 재배치 완료 · AI 바다에서 3칸 선택';
  render();
}

function startNewGame() {
  if (isMp()) {
    if (!mpRoom || !mpUser) return;
    updateRoom(urlRoomId, { phase: 'setup', voteP1: null, voteP2: null, winnerId: null, status: 'playing' });
    mpRecordedKey = null;
    return;
  }
  playerShips = createRandomFleet();
  aiShips = createRandomFleet();
  playerFired = new Set();
  aiFired = new Set();
  queue = [];
  salvoLog = [];
  aiLog = [];
  turnCount = 0;
  gameOver = false;
  dom.resultBanner.classList.add('hidden');
  dom.statusText.textContent = 'AI 바다에서 3칸 선택 후 발사';
  render();
}

dom.btnClearQueue.addEventListener('click', () => {
  queue = [];
  render();
});
dom.btnFire.addEventListener('click', fireSalvo);
dom.btnShuffle.addEventListener('click', shufflePlayerFleet);
dom.btnNewGame.addEventListener('click', startNewGame);
dom.btnRetry.addEventListener('click', startNewGame);

dom.diffGroup.addEventListener('click', (e) => {
  const btn = e.target.closest('.seg-btn');
  if (!btn) return;
  difficulty = btn.dataset.diff;
  dom.diffGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
  startNewGame();
});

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
  dom.diffGroup.closest('.option-group').classList.add('hidden');
  dom.btnShuffle.classList.add('hidden');
  dom.statusText.textContent = '로그인 확인 중...';

  const mpLobby = createMpLobby({
    gameTitle: '배틀쉽 (Battleship)',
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
          p1Ships: createRandomFleet(),
          p2Ships: createRandomFleet(),
          p1Fired: [],
          p2Fired: [],
          salvoLog: [],
          turnCount: 0,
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
      playerShips = (amP1 ? st.p1Ships : st.p2Ships) || createRandomFleet();
      aiShips = (amP1 ? st.p2Ships : st.p1Ships) || createRandomFleet();
      playerFired = new Set((amP1 ? st.p1Fired : st.p2Fired) || []);
      aiFired = new Set((amP1 ? st.p2Fired : st.p1Fired) || []);
      salvoLog = Array.isArray(st.salvoLog) ? st.salvoLog : [];
      turnCount = Number(st.turnCount) || 0;
      gameOver = room.status === 'finished';

      render();
      if (gameOver) {
        const won = room.winnerId === user.uid;
        dom.resultTitle.textContent = won ? '승리' : '패배';
        dom.resultDetail.textContent = won ? `${turnCount}턴 만에 상대 함대 격침` : `${turnCount}턴 만에 내 함대 격침`;
        dom.statusText.textContent = dom.resultTitle.textContent;
        dom.resultBanner.classList.remove('hidden');
        if (mpRecordedKey !== `${urlRoomId}_${turnCount}`) {
          mpRecordedKey = `${urlRoomId}_${turnCount}`;
          recordMatchResult(user.uid, won ? 'win' : 'loss');
        }
      } else {
        dom.resultBanner.classList.add('hidden');
        const myTurn = isMyMpTurn();
        dom.btnFire.disabled = !myTurn || queue.length !== neededShots();
        dom.statusText.textContent = myTurn ? '상대 바다에서 3칸 선택 후 발사' : '상대 사격 대기 중...';
      }
    });
  });
}

if (isMp()) initMp();
else startNewGame();
