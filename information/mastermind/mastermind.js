/**
 * 숫자야구(Mastermind) UI 컨트롤러
 * 1인용: AI 랜덤 4자리 최소 횟수 추리
 * 2인용: 각자 비밀 숫자 설정 -> 턴제 추측 -> 상대 수동 S/B/OUT 판정
 */
import { DIGITS, generateSecret, isValidGuess, judgeGuess } from './logic.js?v=1';
import {
  getUserProfile,
  parseRoomState,
  recordMatchResult,
  subscribeRoom,
  updateRoom,
  watchAuth,
} from '../../firebase-auth.js?v=5';
import { createMpLobby, pickFirstTurnId } from '../../mp-lobby.js?v=3';

const BEST_KEY = 'mathgames_mastermind_best_v1';

const dom = {
  tabPlay: document.getElementById('tab-play'),
  tabRules: document.getElementById('tab-rules'),
  panelPlay: document.getElementById('panel-play'),
  panelRules: document.getElementById('panel-rules'),
  btnGiveUp: document.getElementById('btn-give-up'),
  btnNewGame: document.getElementById('btn-new-game'),
  btnRetry: document.getElementById('btn-result-retry'),
  hudTries: document.getElementById('hud-tries'),
  hudBest: document.getElementById('hud-best'),
  hudLast: document.getElementById('hud-last'),
  hudState: document.getElementById('hud-state'),
  slots: [
    document.getElementById('slot-0'),
    document.getElementById('slot-1'),
    document.getElementById('slot-2'),
    document.getElementById('slot-3'),
  ],
  keypad: document.getElementById('keypad'),
  historyList: document.getElementById('history-list'),
  statusText: document.getElementById('status-text'),
  resultBanner: document.getElementById('result-banner'),
  resultTitle: document.getElementById('result-title'),
  resultDetail: document.getElementById('result-detail'),
};

let secret = '';
let current = '';
let history = [];
let gameOver = false;

// 2인 멀티플레이 상태
const urlRoomId = new URLSearchParams(window.location.search).get('room');
let mpUser = null;
let mpRoom = null;
let mpUnsub = null;
let mpRecordedKey = null;
let mpMySecret = '';
let mpPhase = 'secret'; // 'secret' | 'guess' | 'judge'
let mpPendingGuess = null;
let mpPendingBy = null;
let mpLog = [];
let judgeS = 0;
let judgeB = 0;
let mpSecretBanner = null;
let mpJudgePanel = null;

function isMp() { return Boolean(urlRoomId); }
function isMpP1() { return Boolean(mpRoom && mpUser && mpRoom.p1Id === mpUser.uid); }
function secretStorageKey() { return `mathgames_mm_secret_${urlRoomId}_${mpUser?.uid || ''}`; }
function loadLocalSecret() {
  try { return sessionStorage.getItem(secretStorageKey()) || ''; } catch { return ''; }
}
function saveLocalSecret(val) {
  try {
    if (val) sessionStorage.setItem(secretStorageKey(), val);
    else sessionStorage.removeItem(secretStorageKey());
  } catch {}
}

function getBest() {
  try {
    const val = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(val) && val > 0 ? val : null;
  } catch {
    return null;
  }
}

function saveBest(tries) {
  const cur = getBest();
  if (cur === null || tries < cur) {
    try { localStorage.setItem(BEST_KEY, String(tries)); } catch {}
  }
}

function buildKeypad() {
  dom.keypad.innerHTML = '';
  for (let d = 0; d <= 9; d++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'key-btn mono';
    btn.dataset.digit = String(d);
    btn.textContent = String(d);
    btn.addEventListener('click', () => appendDigit(String(d)));
    dom.keypad.appendChild(btn);
  }
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'key-btn clear-key';
  back.textContent = '삭제';
  back.addEventListener('click', backspace);
  dom.keypad.appendChild(back);

  const submit = document.createElement('button');
  submit.type = 'button';
  submit.className = 'key-btn action-key';
  submit.id = 'btn-submit';
  submit.textContent = '제출';
  submit.addEventListener('click', submitGuess);
  dom.keypad.appendChild(submit);
}

function canTypeMp() {
  if (!isMp()) return !gameOver;
  if (!mpRoom || !mpUser || mpRoom.phase === 'setup' || gameOver) return false;
  if (mpPhase === 'secret') {
    const myReadyField = isMpP1() ? 'p1Ready' : 'p2Ready';
    return !mpRoom[myReadyField];
  }
  if (mpPhase === 'guess') {
    return mpRoom.turnId === mpUser.uid;
  }
  return false;
}

function appendDigit(d) {
  if (!canTypeMp() || current.length >= DIGITS) return;
  if (current.includes(d)) return;
  current += d;
  render();
}

function backspace() {
  if (!canTypeMp() || current.length === 0) return;
  current = current.slice(0, -1);
  render();
}

function submitGuess() {
  if (!canTypeMp()) return;
  if (!isValidGuess(current)) {
    dom.statusText.textContent = '중복 없는 4자리 숫자 입력 필요';
    return;
  }

  if (isMp()) {
    const val = current;
    current = '';
    if (mpPhase === 'secret') {
      mpMySecret = val;
      saveLocalSecret(val);
      const amP1 = isMpP1();
      const myReadyField = amP1 ? 'p1Ready' : 'p2Ready';
      const oppReady = amP1 ? Boolean(mpRoom.p2Ready) : Boolean(mpRoom.p1Ready);
      if (oppReady) {
        updateRoom(urlRoomId, {
          [myReadyField]: true,
          turnId: mpRoom.firstTurnId || mpRoom.p1Id,
          stateJson: JSON.stringify({ phase: 'guess', pendingGuess: null, pendingBy: null, log: [] }),
        });
      } else {
        updateRoom(urlRoomId, { [myReadyField]: true });
      }
      render();
      return;
    }

    if (mpPhase === 'guess') {
      updateRoom(urlRoomId, {
        stateJson: JSON.stringify({
          phase: 'judge',
          pendingGuess: val,
          pendingBy: mpUser.uid,
          log: mpLog,
        }),
      });
      render();
      return;
    }
    return;
  }

  // 1인용 모드
  const guess = current;
  current = '';
  const res = judgeGuess(secret, guess);
  history.unshift({ guess, ...res, tryNum: history.length + 1 });

  if (res.strikes === DIGITS) {
    gameOver = true;
    saveBest(history.length);
    dom.resultTitle.textContent = `정답: ${secret}`;
    dom.resultDetail.textContent = `${history.length}회 시도 성공`;
    dom.hudState.textContent = '성공';
    dom.hudLast.textContent = '4S';
    dom.statusText.textContent = '정답 달성';
    dom.resultBanner.classList.remove('hidden');
  } else {
    dom.hudLast.textContent = res.out ? 'OUT' : `${res.strikes}S ${res.balls}B`;
    dom.statusText.textContent = res.out ? `${guess} → OUT` : `${guess} → ${res.strikes}S ${res.balls}B`;
  }

  render();
}

function sendManualJudgment() {
  if (!isMp() || !mpRoom || !mpUser || mpPhase !== 'judge' || mpPendingBy === mpUser.uid) return;
  if (judgeS + judgeB > DIGITS) return;
  const out = judgeS === 0 && judgeB === 0;
  const nextLog = [{
    by: mpPendingBy,
    guess: mpPendingGuess,
    strikes: judgeS,
    balls: judgeB,
    out,
  }, ...mpLog];
  const stateJson = JSON.stringify({
    phase: 'guess',
    pendingGuess: null,
    pendingBy: null,
    log: nextLog,
  });

  if (judgeS === DIGITS) {
    updateRoom(urlRoomId, { stateJson, status: 'finished', winnerId: mpPendingBy });
  } else {
    updateRoom(urlRoomId, { stateJson, turnId: mpUser.uid });
  }
  judgeS = 0;
  judgeB = 0;
}

function ensureMpPanels() {
  const stage = document.querySelector('.board-stage');
  if (!stage) return;

  if (!mpSecretBanner) {
    mpSecretBanner = document.createElement('div');
    mpSecretBanner.style.cssText = 'width:100%;padding:0.55rem 0.85rem;border-radius:10px;border:1.5px solid #0d9488;background:rgba(13,148,136,0.12);font-size:0.86rem;font-weight:800;text-align:center;color:#0f766e;';
    stage.prepend(mpSecretBanner);
  }

  if (!mpJudgePanel) {
    mpJudgePanel = document.createElement('div');
    mpJudgePanel.className = 'hidden';
    mpJudgePanel.style.cssText = 'width:100%;padding:1.2rem 1rem;border-radius:14px;border:2.5px solid #0284c7;background:rgba(2,132,199,0.1);display:flex;flex-direction:column;gap:0.9rem;align-items:center;';
    mpJudgePanel.innerHTML = `
      <div style="font-size:1.12rem;font-weight:800;text-align:center;" id="mm-judge-head">상대 추측 판정</div>
      <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;justify-content:center;" id="mm-s-row">
        <span style="font-size:1rem;font-weight:800;width:28px;text-align:center;">S</span>
      </div>
      <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;justify-content:center;" id="mm-b-row">
        <span style="font-size:1rem;font-weight:800;width:28px;text-align:center;">B</span>
      </div>
      <button type="button" class="nav-btn primary" id="mm-judge-send" style="width:100%;max-width:280px;padding:0.78rem 1rem;font-size:1rem;font-weight:800;border-radius:11px;">판정 전송</button>
    `;
    const sRow = mpJudgePanel.querySelector('#mm-s-row');
    const bRow = mpJudgePanel.querySelector('#mm-b-row');
    for (let i = 0; i <= 4; i++) {
      const sb = document.createElement('button');
      sb.type = 'button';
      sb.className = 'seg-btn';
      sb.style.cssText = 'min-width:48px;height:46px;font-size:1.1rem;font-weight:800;border-radius:10px;';
      sb.dataset.s = String(i);
      sb.textContent = String(i);
      sb.addEventListener('click', () => {
        judgeS = i;
        if (judgeS + judgeB > 4) judgeB = 4 - judgeS;
        renderJudgePanel();
      });
      sRow.appendChild(sb);

      const bb = document.createElement('button');
      bb.type = 'button';
      bb.className = 'seg-btn';
      bb.style.cssText = 'min-width:48px;height:46px;font-size:1.1rem;font-weight:800;border-radius:10px;';
      bb.dataset.b = String(i);
      bb.textContent = String(i);
      bb.addEventListener('click', () => {
        if (judgeS + i > 4) return;
        judgeB = i;
        renderJudgePanel();
      });
      bRow.appendChild(bb);
    }
    mpJudgePanel.querySelector('#mm-judge-send').addEventListener('click', sendManualJudgment);
    stage.insertBefore(mpJudgePanel, dom.slots[0].parentElement);
  }
}

function renderJudgePanel() {
  if (!mpJudgePanel) return;
  const needJudge = isMp() && !gameOver && mpPhase === 'judge' && mpPendingBy !== mpUser?.uid;
  mpJudgePanel.classList.toggle('hidden', !needJudge);
  if (!needJudge) return;

  mpJudgePanel.querySelector('#mm-judge-head').textContent =
    `상대 추측: ${mpPendingGuess}  ·  내 비밀: ${mpMySecret || '????'}`;
  mpJudgePanel.querySelectorAll('[data-s]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.s) === judgeS);
  });
  mpJudgePanel.querySelectorAll('[data-b]').forEach((btn) => {
    const val = Number(btn.dataset.b);
    btn.classList.toggle('active', val === judgeB);
    btn.disabled = judgeS + val > 4;
  });
  const label = judgeS === 0 && judgeB === 0 ? 'OUT' : `${judgeS}S ${judgeB}B`;
  mpJudgePanel.querySelector('#mm-judge-send').textContent = `판정 전송 (${label})`;
}

function render() {
  for (let i = 0; i < DIGITS; i++) {
    const ch = current[i] || '';
    dom.slots[i].textContent = ch;
    dom.slots[i].classList.toggle('filled', ch !== '');
  }

  const writable = canTypeMp();
  dom.keypad.querySelectorAll('[data-digit]').forEach((btn) => {
    btn.disabled = !writable || current.length >= DIGITS || current.includes(btn.dataset.digit);
  });
  const submitBtn = document.getElementById('btn-submit');
  if (submitBtn) {
    submitBtn.disabled = !writable || current.length !== DIGITS;
    submitBtn.textContent = isMp() && mpPhase === 'secret' ? '비밀 확정' : '제출';
  }

  if (isMp()) {
    ensureMpPanels();
    if (mpSecretBanner) {
      mpSecretBanner.textContent = mpMySecret
        ? `내 비밀 숫자: ${mpMySecret} (상대 비공개)`
        : '내 비밀 숫자: 아직 미설정';
    }
    renderJudgePanel();

    const myLogs = mpLog.filter((h) => h.by === mpUser?.uid);
    const oppLogs = mpLog.filter((h) => h.by !== mpUser?.uid);
    dom.hudTries.textContent = `나 ${myLogs.length}회`;
    dom.hudBest.textContent = `상대 ${oppLogs.length}회`;
    const last = myLogs[0];
    dom.hudLast.textContent = last ? (last.out ? 'OUT' : `${last.strikes}S ${last.balls}B`) : '-';

    dom.historyList.innerHTML = '';
    for (const h of mpLog) {
      const row = document.createElement('div');
      row.className = 'history-row mono';
      const who = h.by === mpUser?.uid ? '나' : '상대';
      const badges = h.out
        ? `<span class="badge-o">OUT</span>`
        : `<span class="badge-s">${h.strikes}S</span><span class="badge-b">${h.balls}B</span>`;
      row.innerHTML = `<span class="hist-idx">${who}</span><span class="hist-guess">${h.guess}</span><span class="hist-badges">${badges}</span>`;
      dom.historyList.appendChild(row);
    }
    return;
  }

  // 1인용 렌더
  dom.hudTries.textContent = `${history.length}회`;
  const best = getBest();
  dom.hudBest.textContent = best === null ? '-' : `${best}회`;

  dom.historyList.innerHTML = '';
  for (const h of history) {
    const row = document.createElement('div');
    row.className = 'history-row mono';
    const badges = h.out
      ? `<span class="badge-o">OUT</span>`
      : `<span class="badge-s">${h.strikes}S</span><span class="badge-b">${h.balls}B</span>`;
    row.innerHTML = `<span class="hist-idx">#${h.tryNum}</span><span class="hist-guess">${h.guess}</span><span class="hist-badges">${badges}</span>`;
    dom.historyList.appendChild(row);
  }
}

function revealAnswer() {
  if (gameOver || isMp()) return;
  gameOver = true;
  dom.hudState.textContent = '포기';
  dom.resultTitle.textContent = `정답: ${secret}`;
  dom.resultDetail.textContent = `${history.length}회 시도 후 확인`;
  dom.statusText.textContent = `정답 공개: ${secret}`;
  dom.resultBanner.classList.remove('hidden');
  render();
}

function startNewGame() {
  if (isMp()) {
    if (!mpRoom || !mpUser) return;
    mpMySecret = '';
    saveLocalSecret('');
    current = '';
    judgeS = 0;
    judgeB = 0;
    mpRecordedKey = null;
    updateRoom(urlRoomId, {
      phase: 'setup',
      voteP1: null,
      voteP2: null,
      p1Ready: false,
      p2Ready: false,
      winnerId: null,
      status: 'playing',
      stateJson: JSON.stringify({ phase: 'secret', pendingGuess: null, pendingBy: null, log: [] }),
    });
    return;
  }
  secret = generateSecret();
  current = '';
  history = [];
  gameOver = false;
  dom.hudLast.textContent = '-';
  dom.hudState.textContent = '추리 중';
  dom.statusText.textContent = '중복 없는 4자리 숫자 입력 후 제출';
  dom.resultBanner.classList.add('hidden');
  render();
}

window.addEventListener('keydown', (e) => {
  if (dom.panelPlay.classList.contains('hidden')) return;
  if (e.key >= '0' && e.key <= '9') appendDigit(e.key);
  else if (e.key === 'Backspace') backspace();
  else if (e.key === 'Enter') submitGuess();
});

dom.btnGiveUp.addEventListener('click', revealAnswer);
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

buildKeypad();

function initMp() {
  dom.btnGiveUp.classList.add('hidden');
  const subTag = document.querySelector('.sub-tag');
  if (subTag) subTag.textContent = 'MASTERMIND · 2P';
  const setupLabel = document.querySelector('.setup-strip .option-label');
  if (setupLabel) setupLabel.textContent = '2인용 · 비밀 숫자 설정 → 수동 S/B 판정';
  dom.statusText.textContent = '로그인 확인 중...';

  const mpLobby = createMpLobby({
    gameTitle: '숫자야구 (2인 대전)',
    onUpdateSettings: (patch) => updateRoom(urlRoomId, patch),
    onStart: (r) => {
      const firstId = pickFirstTurnId(r);
      mpMySecret = '';
      saveLocalSecret('');
      current = '';
      mpRecordedKey = null;
      updateRoom(urlRoomId, {
        phase: 'playing',
        firstTurnId: firstId,
        turnId: firstId,
        p1Ready: false,
        p2Ready: false,
        winnerId: null,
        status: 'playing',
        stateJson: JSON.stringify({ phase: 'secret', pendingGuess: null, pendingBy: null, log: [] }),
      });
    },
  });

  watchAuth(async (user) => {
    if (!user) { dom.statusText.textContent = '허브에서 로그인 후 입장 필요'; return; }
    mpUser = user;
    mpMySecret = loadLocalSecret();
    const prof = await getUserProfile(user.uid, true);
    if (mpUnsub) mpUnsub();
    mpUnsub = subscribeRoom(urlRoomId, (room) => {
      if (!room) { dom.statusText.textContent = '존재하지 않는 대전 방'; return; }
      mpRoom = room;
      mpLobby.sync(room, user.uid);
      if (room.p2Id === user.uid && !room.p2Name && prof) updateRoom(urlRoomId, { p2Name: prof.nickname || prof.username });

      const st = parseRoomState(room);
      mpPhase = st.phase || 'secret';
      mpPendingGuess = st.pendingGuess || null;
      mpPendingBy = st.pendingBy || null;
      mpLog = Array.isArray(st.log) ? st.log : [];
      gameOver = room.status === 'finished';

      const amP1 = room.p1Id === user.uid;
      const myReady = amP1 ? Boolean(room.p1Ready) : Boolean(room.p2Ready);
      if (!myReady && mpPhase === 'secret') {
        mpMySecret = '';
      } else if (!mpMySecret) {
        mpMySecret = loadLocalSecret();
      }

      if (gameOver) {
        const won = room.winnerId === user.uid;
        dom.hudState.textContent = won ? '승리' : '패배';
        dom.resultTitle.textContent = won ? '승리! 4S 달성' : '패배! 상대 4S 달성';
        dom.resultDetail.textContent = `총 ${mpLog.length}회 추측 완료`;
        dom.statusText.textContent = dom.resultTitle.textContent;
        dom.resultBanner.classList.remove('hidden');
        if (mpRecordedKey !== `${urlRoomId}_${mpLog.length}`) {
          mpRecordedKey = `${urlRoomId}_${mpLog.length}`;
          recordMatchResult(user.uid, won ? 'win' : 'loss');
        }
      } else {
        dom.resultBanner.classList.add('hidden');
        if (mpPhase === 'secret') {
          dom.hudState.textContent = '비밀 설정';
          dom.statusText.textContent = myReady
            ? '내 비밀 숫자 확정 완료 · 상대 설정 대기 중...'
            : '내 비밀 숫자 4자리 입력 후 [비밀 확정] 클릭';
        } else if (mpPhase === 'guess') {
          const myTurn = room.turnId === user.uid;
          dom.hudState.textContent = myTurn ? '공격 차례' : '상대 추측 중';
          dom.statusText.textContent = myTurn
            ? '상대 비밀 숫자 4자리 추측 후 제출'
            : '상대가 추측하는 중...';
        } else if (mpPhase === 'judge') {
          const iJudge = mpPendingBy !== user.uid;
          dom.hudState.textContent = iJudge ? '판정 차례' : '판정 대기';
          dom.statusText.textContent = iJudge
            ? `상대 추측(${mpPendingGuess})과 내 비밀 숫자 비교 후 S/B 전송`
            : '상대가 S / B를 판정하는 중...';
        }
      }
      render();
    });
  });
}

if (isMp()) initMp();
else startNewGame();
