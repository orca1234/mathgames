/**
 * 숫자야구(Mastermind) 1인용 UI 컨트롤러
 */
import { DIGITS, generateSecret, isValidGuess, judgeGuess } from './logic.js?v=1';
import {
  getUserProfile,
  parseRoomState,
  recordMatchResult,
  subscribeRoom,
  updateRoom,
  watchAuth,
} from '../../firebase-auth.js?v=4';
import { createMpLobby, pickFirstTurnId } from '../../mp-lobby.js?v=2';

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

const urlRoomId = new URLSearchParams(window.location.search).get('room');
let mpUser = null;
let mpRoom = null;
let mpUnsub = null;
let mpRecordedKey = null;
let mpOppTries = 0;

function isMp() { return Boolean(urlRoomId); }
function isMpP1() { return Boolean(mpRoom && mpUser && mpRoom.p1Id === mpUser.uid); }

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

function appendDigit(d) {
  if (gameOver || current.length >= DIGITS) return;
  if (current.includes(d)) return;
  current += d;
  render();
}

function backspace() {
  if (gameOver || current.length === 0) return;
  current = current.slice(0, -1);
  render();
}

function submitGuess() {
  if (gameOver) return;
  if (isMp() && (!mpRoom || mpRoom.phase === 'setup')) return;
  if (!isValidGuess(current)) {
    dom.statusText.textContent = '중복 없는 4자리 숫자 입력 필요';
    return;
  }

  const guess = current;
  current = '';
  const res = judgeGuess(secret, guess);
  history.unshift({ guess, ...res, tryNum: history.length + 1 });

  if (isMp()) {
    const field = isMpP1() ? 'p1Tries' : 'p2Tries';
    if (res.strikes === DIGITS) {
      updateRoom(urlRoomId, { [field]: history.length, status: 'finished', winnerId: mpUser.uid });
    } else {
      updateRoom(urlRoomId, { [field]: history.length });
      dom.hudLast.textContent = res.out ? 'OUT' : `${res.strikes}S ${res.balls}B`;
      dom.statusText.textContent = res.out ? `${guess} → OUT` : `${guess} → ${res.strikes}S ${res.balls}B`;
    }
    render();
    return;
  }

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

function render() {
  for (let i = 0; i < DIGITS; i++) {
    const ch = current[i] || '';
    dom.slots[i].textContent = ch;
    dom.slots[i].classList.toggle('filled', ch !== '');
  }

  dom.keypad.querySelectorAll('[data-digit]').forEach((btn) => {
    btn.disabled = gameOver || current.length >= DIGITS || current.includes(btn.dataset.digit);
  });
  const submitBtn = document.getElementById('btn-submit');
  if (submitBtn) submitBtn.disabled = gameOver || current.length !== DIGITS;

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
  if (gameOver) return;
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
    updateRoom(urlRoomId, { phase: 'setup', voteP1: null, voteP2: null, p1Tries: 0, p2Tries: 0, winnerId: null, status: 'playing' });
    mpRecordedKey = null;
    history = [];
    current = '';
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
  dom.statusText.textContent = '로그인 확인 중...';

  const mpLobby = createMpLobby({
    gameTitle: '숫자야구 (레이스)',
    onUpdateSettings: (patch) => updateRoom(urlRoomId, patch),
    onStart: (r) => {
      const firstId = pickFirstTurnId(r);
      mpRecordedKey = null;
      history = [];
      current = '';
      updateRoom(urlRoomId, {
        phase: 'playing',
        firstTurnId: firstId,
        turnId: firstId,
        p1Tries: 0,
        p2Tries: 0,
        winnerId: null,
        status: 'playing',
        stateJson: JSON.stringify({ secret: generateSecret() }),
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
      if (st.secret && st.secret !== secret) {
        secret = st.secret;
        history = [];
        current = '';
      }
      const amP1 = room.p1Id === user.uid;
      mpOppTries = Number(amP1 ? room.p2Tries : room.p1Tries) || 0;
      dom.hudBest.textContent = `상대 ${mpOppTries}회`;
      gameOver = room.status === 'finished';

      if (gameOver) {
        const won = room.winnerId === user.uid;
        dom.hudState.textContent = won ? '승리' : '패배';
        dom.resultTitle.textContent = won ? `승리! 정답: ${secret}` : `패배! 정답: ${secret}`;
        dom.resultDetail.textContent = `나 ${history.length}회 vs 상대 ${mpOppTries}회`;
        dom.statusText.textContent = dom.resultTitle.textContent;
        dom.resultBanner.classList.remove('hidden');
        if (mpRecordedKey !== `${urlRoomId}_${secret}`) {
          mpRecordedKey = `${urlRoomId}_${secret}`;
          recordMatchResult(user.uid, won ? 'win' : 'loss');
        }
      } else {
        dom.hudState.textContent = '레이스 중';
        dom.resultBanner.classList.add('hidden');
      }
      render();
      if (isMp()) dom.hudBest.textContent = `상대 ${mpOppTries}회`;
    });
  });
}

if (isMp()) initMp();
else startNewGame();
