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

startNewGame();
