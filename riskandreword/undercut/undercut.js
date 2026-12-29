/**
 * 짤(Undercut) 메인 UI 컨트롤러
 */
import { WIN_DIFF, chooseAiNumber, resolveRound } from './ai.js?v=1';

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
startNewGame();
