/**
 * 짤(Undercut) 메인 UI 컨트롤러
 */
import { WIN_DIFF, chooseAiNumber, resolveRound } from './ai.js?v=1';
import {
  getUserProfile,
  parseRoomState,
  recordMatchResult,
  subscribeRoom,
  updateRoom,
  watchAuth,
} from '../../firebase-auth.js?v=4';
import { createMpLobby, pickFirstTurnId } from '../../mp-lobby.js?v=2';

const dom = {
  tabPlay: document.getElementById('tab-play'),
  tabRules: document.getElementById('tab-rules'),
  panelPlay: document.getElementById('panel-play'),
  panelRules: document.getElementById('panel-rules'),
  diffGroup: document.getElementById('diff-group'),
  btnNewGame: document.getElementById('btn-new-game'),
  btnRetry: document.getElementById('btn-result-retry'),
  hudRound: document.getElementById('hud-round'),
  hudPScore: document.getElementById('hud-p-score'),
  hudAScore: document.getElementById('hud-a-score'),
  hudDiff: document.getElementById('hud-diff'),
  pReveal: document.getElementById('p-reveal'),
  aReveal: document.getElementById('a-reveal'),
  pGain: document.getElementById('p-gain'),
  aGain: document.getElementById('a-gain'),
  eventTag: document.getElementById('event-tag'),
  pickerRow: document.getElementById('picker-row'),
  historyStrip: document.getElementById('history-strip'),
  statusText: document.getElementById('status-text'),
  resultBanner: document.getElementById('result-banner'),
  resultTitle: document.getElementById('result-title'),
  resultDetail: document.getElementById('result-detail'),
};

let difficulty = 'normal';
let round = 1;
let pScore = 0;
let aScore = 0;
let history = [];
let gameOver = false;

const urlRoomId = new URLSearchParams(window.location.search).get('room');
let mpUser = null;
let mpRoom = null;
let mpUnsub = null;
let mpRecordedKey = null;

function isMp() { return Boolean(urlRoomId); }
function isMpP1() { return Boolean(mpRoom && mpUser && mpRoom.p1Id === mpUser.uid); }

function buildHandSvg(count, side) {
  const fill = side === 'ai' ? '#fecdd3' : '#bae6fd';
  const stroke = side === 'ai' ? '#be123c' : '#0369a1';
  const text = side === 'ai' ? '#881337' : '#0c4a6e';

  if (count === null) {
    return `<svg viewBox="0 0 80 80" class="hand-svg" aria-hidden="true"><rect x="18" y="30" width="44" height="36" rx="14" fill="#e2e8f0" stroke="#94a3b8" stroke-width="2.4"/><text x="40" y="54" text-anchor="middle" font-size="18" font-weight="800" fill="#64748b">?</text></svg>`;
  }

  let fingers = '';
  const xs = count === 1 ? [34] : count === 2 ? [27, 42] : count === 3 ? [21, 35, 49] : count === 4 ? [17, 29, 41, 53] : [13, 24, 35, 46, 57];
  const w = count === 5 ? 8.5 : 9.8;
  xs.forEach((x, idx) => {
    const h = idx === 0 && count === 5 ? 24 : 33;
    const y = 42 - h;
    fingers += `<rect x="${x}" y="${y}" width="${w}" height="${h + 6}" rx="${w / 2}" fill="${fill}" stroke="${stroke}" stroke-width="2.1"/>`;
  });

  const palmX = count === 5 ? 12 : 16;
  const palmW = count === 5 ? 56 : 48;
  return `<svg viewBox="0 0 80 80" class="hand-svg" aria-hidden="true">${fingers}<rect x="${palmX}" y="38" width="${palmW}" height="30" rx="12" fill="${fill}" stroke="${stroke}" stroke-width="2.4"/><text x="40" y="59" text-anchor="middle" font-size="16" font-weight="800" fill="${text}">${count}</text></svg>`;
}

function buildPicker() {
  dom.pickerRow.innerHTML = '';
  for (let n = 1; n <= 5; n++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pick-btn';
    btn.innerHTML = `${buildHandSvg(n, 'player')}<span>${n}</span>`;
    btn.addEventListener('click', () => playRound(n));
    dom.pickerRow.appendChild(btn);
  }
}

function renderHistory() {
  dom.historyStrip.innerHTML = '';
  history.slice(-8).forEach((h) => {
    const chip = document.createElement('span');
    chip.className = `hist-chip mono ${h.event !== 'normal' ? 'cut' : ''}`;
    chip.textContent = `${h.p}:${h.a}`;
    dom.historyStrip.appendChild(chip);
  });
}

function updateHud() {
  dom.hudRound.textContent = String(round);
  dom.hudPScore.textContent = String(pScore);
  dom.hudAScore.textContent = String(aScore);
  dom.hudDiff.textContent = String(Math.abs(pScore - aScore));
  dom.pickerRow.querySelectorAll('.pick-btn').forEach((b) => { b.disabled = gameOver; });
}

function playRound(pNum) {
  if (gameOver) return;
  if (isMp()) {
    if (!mpRoom || !mpUser || mpRoom.phase === 'setup') return;
    const myField = isMpP1() ? 'p1Move' : 'p2Move';
    if (mpRoom[myField] !== null && mpRoom[myField] !== undefined) return;
    updateRoom(urlRoomId, { [myField]: String(pNum) });
    dom.pReveal.innerHTML = buildHandSvg(pNum, 'player');
    dom.aReveal.innerHTML = buildHandSvg(null, 'ai');
    dom.statusText.textContent = `내 선택(${pNum}) 완료 · 상대 제출 대기 중...`;
    return;
  }
  const aNum = chooseAiNumber(history, pScore, aScore, difficulty);
  const res = resolveRound(pNum, aNum);
  pScore += res.pGain;
  aScore += res.aGain;
  history.push({ p: pNum, a: aNum, event: res.event });

  dom.pReveal.innerHTML = buildHandSvg(pNum, 'player');
  dom.aReveal.innerHTML = buildHandSvg(aNum, 'ai');
  dom.pGain.textContent = `+${res.pGain}`;
  dom.aGain.textContent = `+${res.aGain}`;
  dom.pGain.classList.toggle('cut', res.event === 'player_undercut');
  dom.aGain.classList.toggle('cut', res.event === 'ai_undercut');

  if (res.event === 'player_undercut') {
    dom.eventTag.textContent = `내 짤! +${res.pGain}`;
    dom.eventTag.classList.remove('hidden');
    dom.statusText.textContent = `${pNum} vs ${aNum} · 내 짤 성공`;
  } else if (res.event === 'ai_undercut') {
    dom.eventTag.textContent = `AI 짤! +${res.aGain}`;
    dom.eventTag.classList.remove('hidden');
    dom.statusText.textContent = `${pNum} vs ${aNum} · AI 짤 성공`;
  } else {
    dom.eventTag.classList.add('hidden');
    dom.statusText.textContent = `${pNum} vs ${aNum} · 일반 득점`;
  }

  renderHistory();

  if (Math.abs(pScore - aScore) >= WIN_DIFF) {
    gameOver = true;
    dom.resultTitle.textContent = pScore > aScore ? '플레이어 승리' : 'AI 승리';
    dom.resultDetail.textContent = `최종 ${pScore} : ${aScore} (${Math.abs(pScore - aScore)}점 차)`;
    dom.resultBanner.classList.remove('hidden');
  } else {
    round += 1;
  }

  updateHud();
}

function startNewGame() {
  if (isMp()) {
    if (!mpRoom || !mpUser) return;
    updateRoom(urlRoomId, { phase: 'setup', voteP1: null, voteP2: null, p1Move: null, p2Move: null, winnerId: null, status: 'playing' });
    mpRecordedKey = null;
    return;
  }
  round = 1;
  pScore = 0;
  aScore = 0;
  history = [];
  gameOver = false;
  dom.pReveal.innerHTML = buildHandSvg(null, 'player');
  dom.aReveal.innerHTML = buildHandSvg(null, 'ai');
  dom.pGain.textContent = '-';
  dom.aGain.textContent = '-';
  dom.pGain.classList.remove('cut');
  dom.aGain.classList.remove('cut');
  dom.eventTag.classList.add('hidden');
  dom.resultBanner.classList.add('hidden');
  dom.statusText.textContent = '1~5 중 하나 클릭하여 동시 공개';
  renderHistory();
  updateHud();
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

buildPicker();

function initMp() {
  dom.diffGroup.closest('.option-group').classList.add('hidden');
  dom.statusText.textContent = '로그인 확인 중...';

  const mpLobby = createMpLobby({
    gameTitle: '짤 (Undercut)',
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
        stateJson: JSON.stringify({ round: 1, p1Score: 0, p2Score: 0, history: [], lastRes: null }),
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
      round = Number(st.round) || 1;
      const s1 = Number(st.p1Score) || 0;
      const s2 = Number(st.p2Score) || 0;
      pScore = amP1 ? s1 : s2;
      aScore = amP1 ? s2 : s1;
      const rawHist = Array.isArray(st.history) ? st.history : [];
      history = rawHist.map((h) => ({ p: amP1 ? h.p1 : h.p2, a: amP1 ? h.p2 : h.p1, event: h.event }));
      gameOver = room.status === 'finished';

      // 양쪽 모두 비밀 제출 완료 시 p1이 판정 커밋
      if (amP1 && room.phase === 'playing' && room.status === 'playing' && room.p1Move && room.p2Move) {
        const n1 = Number(room.p1Move);
        const n2 = Number(room.p2Move);
        const res = resolveRound(n1, n2);
        const ns1 = s1 + res.pGain;
        const ns2 = s2 + res.aGain;
        const nextHist = [...rawHist, { p1: n1, p2: n2, event: res.event }];
        const done = Math.abs(ns1 - ns2) >= WIN_DIFF;
        const winnerId = done ? (ns1 > ns2 ? room.p1Id : room.p2Id) : null;
        updateRoom(urlRoomId, {
          p1Move: null,
          p2Move: null,
          status: done ? 'finished' : 'playing',
          winnerId,
          stateJson: JSON.stringify({
            round: done ? round : round + 1,
            p1Score: ns1,
            p2Score: ns2,
            history: nextHist,
            lastRes: { n1, n2, g1: res.pGain, g2: res.aGain, event: res.event },
          }),
        });
        return;
      }

      if (st.lastRes) {
        const myN = amP1 ? st.lastRes.n1 : st.lastRes.n2;
        const oppN = amP1 ? st.lastRes.n2 : st.lastRes.n1;
        const myG = amP1 ? st.lastRes.g1 : st.lastRes.g2;
        const oppG = amP1 ? st.lastRes.g2 : st.lastRes.g1;
        dom.pReveal.innerHTML = buildHandSvg(myN, 'player');
        dom.aReveal.innerHTML = buildHandSvg(oppN, 'ai');
        dom.pGain.textContent = `+${myG}`;
        dom.aGain.textContent = `+${oppG}`;
        const iCut = (amP1 && st.lastRes.event === 'player_undercut') || (!amP1 && st.lastRes.event === 'ai_undercut');
        const oppCut = (amP1 && st.lastRes.event === 'ai_undercut') || (!amP1 && st.lastRes.event === 'player_undercut');
        dom.pGain.classList.toggle('cut', iCut);
        dom.aGain.classList.toggle('cut', oppCut);
        if (iCut) { dom.eventTag.textContent = `내 짤! +${myG}`; dom.eventTag.classList.remove('hidden'); }
        else if (oppCut) { dom.eventTag.textContent = `상대 짤! +${oppG}`; dom.eventTag.classList.remove('hidden'); }
        else { dom.eventTag.classList.add('hidden'); }
      } else {
        dom.pReveal.innerHTML = buildHandSvg(amP1 && room.p1Move ? Number(room.p1Move) : !amP1 && room.p2Move ? Number(room.p2Move) : null, 'player');
        dom.aReveal.innerHTML = buildHandSvg(null, 'ai');
        dom.pGain.textContent = '-';
        dom.aGain.textContent = '-';
        dom.eventTag.classList.add('hidden');
      }

      renderHistory();
      updateHud();

      if (gameOver) {
        const won = room.winnerId === user.uid;
        dom.resultTitle.textContent = won ? '승리' : '패배';
        dom.resultDetail.textContent = `최종 ${pScore} : ${aScore} (${Math.abs(pScore - aScore)}점 차)`;
        dom.statusText.textContent = dom.resultTitle.textContent;
        dom.resultBanner.classList.remove('hidden');
        if (mpRecordedKey !== `${urlRoomId}_${pScore}_${aScore}`) {
          mpRecordedKey = `${urlRoomId}_${pScore}_${aScore}`;
          recordMatchResult(user.uid, won ? 'win' : 'loss');
        }
      } else {
        dom.resultBanner.classList.add('hidden');
        const mySent = amP1 ? Boolean(room.p1Move) : Boolean(room.p2Move);
        dom.statusText.textContent = mySent ? '상대 제출 대기 중...' : '1~5 중 하나 클릭하여 비밀 제출';
      }
    });
  });
}

if (isMp()) initMp();
else startNewGame();
