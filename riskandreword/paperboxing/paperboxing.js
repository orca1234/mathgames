/**
 * 종이권투(Paper Boxing) 메인 UI 컨트롤러
 */
import {
  SIZE,
  TOTAL_ROUNDS,
  chooseAiMove,
  createShuffledGrid,
  getNeighbors,
} from './ai.js?v=1';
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
const PX = 260;
const PAD = 10;
const CELL = (PX - PAD * 2) / SIZE;

const dom = {
  tabPlay: document.getElementById('tab-play'),
  tabRules: document.getElementById('tab-rules'),
  panelPlay: document.getElementById('panel-play'),
  panelRules: document.getElementById('panel-rules'),
  diffGroup: document.getElementById('diff-group'),
  btnNewGame: document.getElementById('btn-new-game'),
  btnRetry: document.getElementById('btn-result-retry'),
  btnPassZero: document.getElementById('btn-pass-zero'),
  hudRound: document.getElementById('hud-round'),
  hudPScore: document.getElementById('hud-p-score'),
  hudAScore: document.getElementById('hud-a-score'),
  hudLast: document.getElementById('hud-last'),
  playerSvg: document.getElementById('player-svg'),
  aiSvg: document.getElementById('ai-svg'),
  statusText: document.getElementById('status-text'),
  resultBanner: document.getElementById('result-banner'),
  resultTitle: document.getElementById('result-title'),
  resultDetail: document.getElementById('result-detail'),
};

let difficulty = 'normal';
let round = 1;
let pGrid = [];
let aGrid = [];
let pPath = [];
let aPath = [];
let pVisited = new Set();
let aVisited = new Set();
let pScore = 0;
let aScore = 0;
let lastText = '-';
let gameOver = false;

const urlRoomId = new URLSearchParams(window.location.search).get('room');
let mpUser = null;
let mpRoom = null;
let mpUnsub = null;
let mpRecordedKey = null;

function isMp() { return Boolean(urlRoomId); }
function isMpP1() { return Boolean(mpRoom && mpUser && mpRoom.p1Id === mpUser.uid); }

function el(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function center(r, c) {
  return { x: PAD + c * CELL + CELL / 2, y: PAD + r * CELL + CELL / 2 };
}

function renderOneBoard(svg, grid, path, visited, isPlayer) {
  svg.innerHTML = '';
  const color = isPlayer ? '#0284c7' : '#be123c';
  const curPos = path[path.length - 1];
  const validSet = new Set();
  if (isPlayer && !gameOver) {
    for (const pt of getNeighbors(curPos.r, curPos.c, visited)) {
      validSet.add(`${pt.r},${pt.c}`);
    }
  }

  // 칸 배경
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const key = `${r},${c}`;
      let fill = '#ffffff';
      if (r === 0 && c === 0) fill = '#e2e8f0';
      else if (curPos.r === r && curPos.c === c) fill = isPlayer ? '#bae6fd' : '#fecdd3';
      else if (validSet.has(key)) fill = '#f0f9ff';
      else if (visited.has(key)) fill = '#f1f5f9';

      svg.appendChild(el('rect', {
        x: PAD + c * CELL,
        y: PAD + r * CELL,
        width: CELL,
        height: CELL,
        fill,
        stroke: validSet.has(key) ? '#0284c7' : '#94a3b8',
        'stroke-width': validSet.has(key) ? 2 : 1.2,
      }));
    }
  }

  // 경로 선
  if (path.length >= 2) {
    const pts = path.map((p) => {
      const m = center(p.r, p.c);
      return `${m.x},${m.y}`;
    }).join(' ');
    svg.appendChild(el('polyline', {
      points: pts,
      fill: 'none',
      stroke: color,
      'stroke-width': 3.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      opacity: 0.72,
      'pointer-events': 'none',
    }));
  }

  // 숫자 및 클릭 영역
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const val = grid[r][c];
      const { x, y } = center(r, c);
      if (val !== null) {
        const isCurrent = curPos.r === r && curPos.c === c;
        const txt = el('text', {
          x,
          y: y + 6,
          'text-anchor': 'middle',
          'font-size': 18,
          'font-weight': 800,
          fill: isCurrent ? color : visited.has(`${r},${c}`) ? '#94a3b8' : '#1e293b',
          'pointer-events': 'none',
        });
        txt.textContent = String(val);
        svg.appendChild(txt);
      }

      if (isPlayer) {
        const key = `${r},${c}`;
        const clickable = !gameOver && validSet.has(key);
        const hit = el('rect', {
          x: PAD + c * CELL,
          y: PAD + r * CELL,
          width: CELL,
          height: CELL,
          class: `cell-hit ${clickable ? 'hoverable' : 'disabled'}`,
        });
        if (clickable) {
          hit.addEventListener('click', (e) => {
            if (e.button !== 0) return;
            playRound({ r, c });
          });
        }
        svg.appendChild(hit);
      }
    }
  }
}

function render() {
  dom.hudRound.textContent = `${Math.min(round, TOTAL_ROUNDS)} / ${TOTAL_ROUNDS}`;
  dom.hudPScore.textContent = String(pScore);
  dom.hudAScore.textContent = String(aScore);
  dom.hudLast.textContent = lastText;

  renderOneBoard(dom.playerSvg, pGrid, pPath, pVisited, true);
  renderOneBoard(dom.aiSvg, aGrid, aPath, aVisited, false);

  const pPos = pPath[pPath.length - 1];
  const pMoves = getNeighbors(pPos.r, pPos.c, pVisited);
  dom.btnPassZero.classList.toggle('hidden', gameOver || pMoves.length > 0);
}

function playRound(playerCell) {
  if (gameOver) return;
  if (isMp()) {
    if (!mpRoom || !mpUser || mpRoom.phase === 'setup') return;
    const myField = isMpP1() ? 'p1Move' : 'p2Move';
    if (mpRoom[myField]) return;
    updateRoom(urlRoomId, { [myField]: playerCell ? `${playerCell.r},${playerCell.c}` : 'PASS' });
    dom.statusText.textContent = '내 선택 완료 · 상대 제출 대기 중...';
    return;
  }

  const pPos = pPath[pPath.length - 1];
  const aPos = aPath[aPath.length - 1];
  const aiCell = chooseAiMove(aGrid, aPos, aVisited, pGrid, pPos, pVisited, difficulty);

  const pVal = playerCell ? pGrid[playerCell.r][playerCell.c] : 0;
  const aVal = aiCell ? aGrid[aiCell.r][aiCell.c] : 0;

  if (playerCell) {
    pPath.push(playerCell);
    pVisited.add(`${playerCell.r},${playerCell.c}`);
  }
  if (aiCell) {
    aPath.push(aiCell);
    aVisited.add(`${aiCell.r},${aiCell.c}`);
  }

  if (pVal > aVal) {
    pScore += 1;
    lastText = `${pVal} > ${aVal} (나 +1)`;
    dom.statusText.textContent = `라운드 ${round}: ${pVal} vs ${aVal} · 내 득점`;
  } else if (aVal > pVal) {
    aScore += 1;
    lastText = `${pVal} < ${aVal} (AI +1)`;
    dom.statusText.textContent = `라운드 ${round}: ${pVal} vs ${aVal} · AI 득점`;
  } else {
    lastText = `${pVal} = ${aVal} (동점)`;
    dom.statusText.textContent = `라운드 ${round}: ${pVal} vs ${aVal} · 무득점`;
  }

  if (round >= TOTAL_ROUNDS) {
    gameOver = true;
    if (pScore > aScore) dom.resultTitle.textContent = '플레이어 승리';
    else if (aScore > pScore) dom.resultTitle.textContent = 'AI 승리';
    else dom.resultTitle.textContent = '무승부';
    dom.resultDetail.textContent = `최종 점수 나 ${pScore} : AI ${aScore}`;
    dom.resultBanner.classList.remove('hidden');
  } else {
    round += 1;
    const nextMoves = getNeighbors(pPath[pPath.length - 1].r, pPath[pPath.length - 1].c, pVisited);
    if (nextMoves.length === 0) {
      dom.statusText.textContent += ' · 이동 불가 (갇힘) — 0 제출 진행 클릭';
    }
  }

  render();
}

function startNewGame() {
  if (isMp()) {
    if (!mpRoom || !mpUser) return;
    updateRoom(urlRoomId, { phase: 'setup', voteP1: null, voteP2: null, p1Move: null, p2Move: null, winnerId: null, status: 'playing' });
    mpRecordedKey = null;
    return;
  }
  round = 1;
  pGrid = createShuffledGrid();
  aGrid = createShuffledGrid();
  pPath = [{ r: 0, c: 0 }];
  aPath = [{ r: 0, c: 0 }];
  pVisited = new Set(['0,0']);
  aVisited = new Set(['0,0']);
  pScore = 0;
  aScore = 0;
  lastText = '-';
  gameOver = false;
  dom.resultBanner.classList.add('hidden');
  dom.statusText.textContent = '파란 강조 인접 칸 클릭하여 선택';
  render();
}

dom.btnPassZero.addEventListener('click', () => playRound(null));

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
  dom.diffGroup.closest('.option-group').classList.add('hidden');
  dom.statusText.textContent = '로그인 확인 중...';

  const mpLobby = createMpLobby({
    gameTitle: '종이권투 (Paperboxing)',
    onUpdateSettings: (patch) => updateRoom(urlRoomId, patch),
    onStart: (r) => {
      const firstId = pickFirstTurnId(r);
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
          p1Grid: createShuffledGrid().flat(),
          p2Grid: createShuffledGrid().flat(),
          p1Path: [{ r: 0, c: 0 }],
          p2Path: [{ r: 0, c: 0 }],
          p1Score: 0,
          p2Score: 0,
          lastText: '-',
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
      const g1Flat = Array.isArray(st.p1Grid) && st.p1Grid.length === SIZE * SIZE ? st.p1Grid : createShuffledGrid().flat();
      const g2Flat = Array.isArray(st.p2Grid) && st.p2Grid.length === SIZE * SIZE ? st.p2Grid : createShuffledGrid().flat();
      const g1 = Array.from({ length: SIZE }, (_, r) => Array.from({ length: SIZE }, (_, c) => g1Flat[r * SIZE + c]));
      const g2 = Array.from({ length: SIZE }, (_, r) => Array.from({ length: SIZE }, (_, c) => g2Flat[r * SIZE + c]));
      const path1 = Array.isArray(st.p1Path) ? st.p1Path : [{ r: 0, c: 0 }];
      const path2 = Array.isArray(st.p2Path) ? st.p2Path : [{ r: 0, c: 0 }];
      const s1 = Number(st.p1Score) || 0;
      const s2 = Number(st.p2Score) || 0;
      round = Number(st.round) || 1;
      lastText = st.lastText || '-';

      if (amP1 && room.phase === 'playing' && room.status === 'playing' && room.p1Move && room.p2Move) {
        const c1 = room.p1Move === 'PASS' ? null : { r: Number(room.p1Move.split(',')[0]), c: Number(room.p1Move.split(',')[1]) };
        const c2 = room.p2Move === 'PASS' ? null : { r: Number(room.p2Move.split(',')[0]), c: Number(room.p2Move.split(',')[1]) };
        const v1 = c1 ? g1[c1.r][c1.c] : 0;
        const v2 = c2 ? g2[c2.r][c2.c] : 0;
        const np1 = c1 ? [...path1, c1] : path1;
        const np2 = c2 ? [...path2, c2] : path2;
        const ns1 = s1 + (v1 > v2 ? 1 : 0);
        const ns2 = s2 + (v2 > v1 ? 1 : 0);
        const done = round >= TOTAL_ROUNDS;
        const winnerId = done ? (ns1 === ns2 ? 'DRAW' : ns1 > ns2 ? room.p1Id : room.p2Id) : null;
        updateRoom(urlRoomId, {
          p1Move: null,
          p2Move: null,
          status: done ? 'finished' : 'playing',
          winnerId,
          stateJson: JSON.stringify({
            round: done ? round : round + 1,
            p1Grid: g1Flat,
            p2Grid: g2Flat,
            p1Path: np1,
            p2Path: np2,
            p1Score: ns1,
            p2Score: ns2,
            lastText: `${v1} vs ${v2}`,
          }),
        });
        return;
      }

      pGrid = amP1 ? g1 : g2;
      aGrid = amP1 ? g2 : g1;
      pPath = amP1 ? path1 : path2;
      aPath = amP1 ? path2 : path1;
      pVisited = new Set(pPath.map((p) => `${p.r},${p.c}`));
      aVisited = new Set(aPath.map((p) => `${p.r},${p.c}`));
      pScore = amP1 ? s1 : s2;
      aScore = amP1 ? s2 : s1;
      gameOver = room.status === 'finished';

      render();
      if (gameOver) {
        const title = room.winnerId === 'DRAW' ? '무승부' : room.winnerId === user.uid ? '승리' : '패배';
        dom.resultTitle.textContent = title;
        dom.resultDetail.textContent = `최종 점수 나 ${pScore} : 상대 ${aScore}`;
        dom.statusText.textContent = title;
        dom.resultBanner.classList.remove('hidden');
        if (mpRecordedKey !== `${urlRoomId}_${pScore}_${aScore}`) {
          mpRecordedKey = `${urlRoomId}_${pScore}_${aScore}`;
          recordMatchResult(user.uid, room.winnerId === 'DRAW' ? 'draw' : room.winnerId === user.uid ? 'win' : 'loss');
        }
      } else {
        dom.resultBanner.classList.add('hidden');
        const mySent = amP1 ? Boolean(room.p1Move) : Boolean(room.p2Move);
        dom.statusText.textContent = mySent ? '상대 제출 대기 중...' : '파란 강조 인접 칸 클릭하여 선택';
      }
    });
  });
}

if (isMp()) initMp();
else startNewGame();
