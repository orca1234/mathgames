/**
 * 틱택토 메인 게임 모듈
 * 모드: N x N (3~15 숫자 입력) / 궁극 틱택토 3x3 (81칸 자유 배치 + 큰 X/O 표시)
 */

import {
  checkLineWinner,
  chooseGravityUltimateMove,
  chooseNxNMove,
  getGravityDropRow,
  getWinLength,
  isBoardFull,
} from './ai.js?v=4';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BOARD_SIZE = 450;
const BOARD_PAD = 14;

const PLAYER_MARK = 'X';
const AI_MARK = 'O';
const PLAYER_COLOR = '#0284c7';
const AI_COLOR = '#dc2626';

// DOM 요소
const tabPlay = document.getElementById('tab-play');
const tabRules = document.getElementById('tab-rules');
const panelPlay = document.getElementById('panel-play');
const panelRules = document.getElementById('panel-rules');

const modeNxnWrap = document.getElementById('mode-nxn-wrap');
const btnModeNxn = document.getElementById('btn-mode-nxn');
const inputN = document.getElementById('input-n');
const nMirror = document.getElementById('n-mirror');
const btnModeUltimate = document.getElementById('btn-mode-ultimate');
const orderGroup = document.getElementById('order-group');
const diffGroup = document.getElementById('diff-group');
const btnNewGame = document.getElementById('btn-new-game');

const hudTurn = document.getElementById('hud-turn');
const hudMode = document.getElementById('hud-mode');
const hudGoal = document.getElementById('hud-goal');
const hudMoves = document.getElementById('hud-moves');
const statusText = document.getElementById('status-text');
const boardSvg = document.getElementById('board-svg');

const resultBanner = document.getElementById('result-banner');
const resultTitle = document.getElementById('result-title');
const resultDetail = document.getElementById('result-detail');
const btnResultRetry = document.getElementById('btn-result-retry');

// 상태
let mode = 'nxn'; // 'nxn' | 'ultimate'
let gridN = 3;
let winK = 3;
let turnOrderPref = 'player';
let aiDifficulty = 'normal';
let currentTurn = 'player';
let moveCount = 0;
let gameOver = false;
let aiTimer = null;

// N x N 상태
let nxnBoard = [];
let winLine = null; // [{ r, c }, ...]

// 궁극 틱택토 상태
let miniBoards = []; // [3][3][3][3]
let miniWinners = []; // [3][3] -> null | 'X' | 'O' | 'D'
let bigWinLine = null;
let forcedBoard = null; // { br, bc } | null (중력 궁극 전용)
let lastDrop = null; // { br, bc, cr, cc } | null

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function clampN(val) {
  const num = parseInt(val, 10);
  if (Number.isNaN(num)) return 3;
  return Math.max(3, Math.min(15, num));
}

function clearAiTimer() {
  if (aiTimer !== null) {
    clearTimeout(aiTimer);
    aiTimer = null;
  }
}

function startNewGame() {
  clearAiTimer();
  currentTurn = turnOrderPref === 'random' ? (Math.random() < 0.5 ? 'player' : 'ai') : turnOrderPref;
  moveCount = 0;
  gameOver = false;
  winLine = null;
  bigWinLine = null;
  forcedBoard = null;
  lastDrop = null;

  if (mode === 'nxn') {
    gridN = clampN(inputN.value);
    inputN.value = String(gridN);
    nMirror.textContent = String(gridN);
    winK = getWinLength(gridN);
    nxnBoard = Array.from({ length: gridN }, () => new Array(gridN).fill(null));
  } else {
    miniBoards = Array.from({ length: 3 }, () =>
      Array.from({ length: 3 }, () =>
        Array.from({ length: 3 }, () => new Array(3).fill(null))
      )
    );
    miniWinners = Array.from({ length: 3 }, () => new Array(3).fill(null));
  }

  resultBanner.classList.add('hidden');
  updateHud();
  renderBoard();

  if (currentTurn === 'ai') {
    const prefix = turnOrderPref === 'random' ? '랜덤 결과: AI 선공 / ' : '';
    statusText.textContent = `${prefix}AI 선택 중`;
    aiTimer = setTimeout(() => {
      aiTimer = null;
      if (gameOver) return;
      if (mode === 'nxn') {
        const move = chooseNxNMove(nxnBoard, gridN, winK, AI_MARK, PLAYER_MARK, aiDifficulty);
        if (move) handleNxNMove(move.r, move.c, 'ai');
      } else {
        const cleanBig = miniWinners.map((row) => row.map((v) => (v === 'X' || v === 'O' ? v : null)));
        const move = chooseGravityUltimateMove(miniBoards, cleanBig, forcedBoard, AI_MARK, PLAYER_MARK, aiDifficulty);
        if (move) handleUltimateMove(move.br, move.bc, move.cr, move.cc, 'ai');
      }
    }, 300);
  } else {
    const prefix = turnOrderPref === 'random' ? '랜덤 결과: 내 선공 / ' : '';
    statusText.textContent =
      mode === 'nxn'
        ? `${prefix}빈 칸 클릭 배치 (X 파랑 / O 빨강)`
        : `${prefix}파란 강조 칸 클릭 낙하 (상대 보드 지정)`;
  }
}

function updateHud() {
  if (mode === 'nxn') {
    hudMode.textContent = `${gridN} x ${gridN}`;
    hudGoal.textContent = `${winK}목 연속`;
  } else {
    hudMode.textContent = '궁극 3 x 3';
    hudGoal.textContent = '낙하 · 상대 지정';
  }
  hudMoves.textContent = `${moveCount}수`;

  if (gameOver) return;
  hudTurn.textContent = currentTurn === 'player' ? '플레이어 (X)' : 'AI (O)';
}

function showResult(title, detail) {
  gameOver = true;
  hudTurn.textContent = title;
  resultTitle.textContent = title;
  resultDetail.textContent = detail;
  statusText.textContent = title;
  resultBanner.classList.remove('hidden');
  renderBoard();
}

function drawMark(mark, cx, cy, size, strokeWidth, opacity = 1) {
  if (mark === PLAYER_MARK) {
    const g = createSvgEl('g', {
      stroke: PLAYER_COLOR,
      'stroke-width': strokeWidth,
      'stroke-linecap': 'round',
      opacity,
    });
    const d = size * 0.34;
    g.appendChild(createSvgEl('line', { x1: cx - d, y1: cy - d, x2: cx + d, y2: cy + d }));
    g.appendChild(createSvgEl('line', { x1: cx + d, y1: cy - d, x2: cx - d, y2: cy + d }));
    return g;
  }

  return createSvgEl('circle', {
    cx,
    cy,
    r: size * 0.34,
    fill: 'none',
    stroke: AI_COLOR,
    'stroke-width': strokeWidth,
    opacity,
  });
}

// N x N 플레이
function handleNxNMove(r, c, owner) {
  if (gameOver || owner !== currentTurn) return;
  if (nxnBoard[r][c]) return;

  nxnBoard[r][c] = owner === 'player' ? PLAYER_MARK : AI_MARK;
  moveCount++;

  const win = checkLineWinner(nxnBoard, gridN, winK);
  if (win) {
    winLine = win.line;
    showResult(owner === 'player' ? '플레이어 승리' : 'AI 승리', `${winK}목 완성 (${moveCount}수)`);
    return;
  }
  if (isBoardFull(nxnBoard, gridN)) {
    showResult('무승부', '모든 칸 채움');
    return;
  }

  currentTurn = owner === 'player' ? 'ai' : 'player';
  updateHud();
  renderBoard();

  if (currentTurn === 'ai') {
    statusText.textContent = 'AI 선택 중';
    aiTimer = setTimeout(() => {
      aiTimer = null;
      const move = chooseNxNMove(nxnBoard, gridN, winK, AI_MARK, PLAYER_MARK, aiDifficulty);
      if (move) handleNxNMove(move.r, move.c, 'ai');
    }, 260);
  } else {
    statusText.textContent = '빈 칸 클릭 배치 (X 파랑 / O 빨강)';
  }
}

// 궁극 틱택토 플레이 (중력 낙하 + 상대 보드 지정)
function handleUltimateMove(br, bc, cr, cc, owner) {
  if (gameOver || owner !== currentTurn) return;
  if (miniWinners[br][bc]) return;
  if (forcedBoard && (forcedBoard.br !== br || forcedBoard.bc !== bc)) return;

  const targetRow = getGravityDropRow(miniBoards[br][bc], cc);
  if (targetRow < 0) return;

  const mark = owner === 'player' ? PLAYER_MARK : AI_MARK;
  miniBoards[br][bc][targetRow][cc] = mark;
  lastDrop = { br, bc, cr: targetRow, cc };
  moveCount++;

  const miniRes = checkLineWinner(miniBoards[br][bc], 3, 3);
  if (miniRes) {
    miniWinners[br][bc] = miniRes.winner;
  } else if (isBoardFull(miniBoards[br][bc], 3)) {
    miniWinners[br][bc] = 'D';
  }

  // 방금 착지한 (targetRow, cc) 위치로 상대 보드 지정
  if (miniWinners[targetRow][cc] || isBoardFull(miniBoards[targetRow][cc], 3)) {
    forcedBoard = null;
  } else {
    forcedBoard = { br: targetRow, bc: cc };
  }

  // 큰 보드 승패 판정 (D 제외)
  const cleanBig = miniWinners.map((row) =>
    row.map((v) => (v === 'X' || v === 'O' ? v : null))
  );
  const bigRes = checkLineWinner(cleanBig, 3, 3);
  if (bigRes) {
    bigWinLine = bigRes.line;
    showResult(owner === 'player' ? '플레이어 승리' : 'AI 승리', `큰 3개 연속 (${moveCount}수)`);
    return;
  }

  if (isBoardFull(miniWinners, 3)) {
    let xCount = 0;
    let oCount = 0;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        if (miniWinners[r][c] === 'X') xCount++;
        else if (miniWinners[r][c] === 'O') oCount++;
      }
    }
    const title = xCount > oCount ? '플레이어 승리' : xCount < oCount ? 'AI 승리' : '무승부';
    showResult(title, `큰 칸 X ${xCount} : O ${oCount}`);
    return;
  }

  currentTurn = owner === 'player' ? 'ai' : 'player';
  updateHud();
  renderBoard();

  if (currentTurn === 'ai') {
    statusText.textContent = 'AI 선택 중';
    aiTimer = setTimeout(() => {
      aiTimer = null;
      const move = chooseGravityUltimateMove(miniBoards, cleanBig, forcedBoard, AI_MARK, PLAYER_MARK, aiDifficulty);
      if (move) handleUltimateMove(move.br, move.bc, move.cr, move.cc, 'ai');
    }, 320);
  } else {
    statusText.textContent = forcedBoard
      ? '파란 강조 칸 클릭 낙하'
      : '자유 턴 · 원하는 강조 칸 클릭 낙하';
  }
}

function renderNxN() {
  const step = (BOARD_SIZE - BOARD_PAD * 2) / gridN;
  const end = BOARD_PAD + gridN * step;
  const strokeW = Math.max(2.2, Math.min(6, step * 0.1));

  // 승리 칸 배경
  if (winLine) {
    for (const pt of winLine) {
      boardSvg.appendChild(
        createSvgEl('rect', {
          x: BOARD_PAD + pt.c * step + 1,
          y: BOARD_PAD + pt.r * step + 1,
          width: step - 2,
          height: step - 2,
          fill: 'rgba(16, 185, 129, 0.16)',
        })
      );
    }
  }

  // 격자 선
  const gridG = createSvgEl('g', { stroke: '#64748b', 'stroke-width': gridN >= 10 ? 1.2 : 2 });
  gridG.appendChild(createSvgEl('rect', { x: BOARD_PAD, y: BOARD_PAD, width: gridN * step, height: gridN * step, fill: 'none' }));
  for (let i = 1; i < gridN; i++) {
    const p = BOARD_PAD + i * step;
    gridG.appendChild(createSvgEl('line', { x1: p, y1: BOARD_PAD, x2: p, y2: end }));
    gridG.appendChild(createSvgEl('line', { x1: BOARD_PAD, y1: p, x2: end, y2: p }));
  }
  boardSvg.appendChild(gridG);

  // X / O 표시 및 클릭 영역
  for (let r = 0; r < gridN; r++) {
    for (let c = 0; c < gridN; c++) {
      const val = nxnBoard[r][c];
      const cx = BOARD_PAD + c * step + step / 2;
      const cy = BOARD_PAD + r * step + step / 2;
      if (val) {
        boardSvg.appendChild(drawMark(val, cx, cy, step, strokeW));
      } else {
        const canClick = !gameOver && currentTurn === 'player';
        const hit = createSvgEl('rect', {
          x: BOARD_PAD + c * step,
          y: BOARD_PAD + r * step,
          width: step,
          height: step,
          class: `cell-hit ${canClick ? 'hoverable' : 'disabled'}`,
        });
        if (canClick) {
          hit.addEventListener('click', (e) => {
            if (e.button !== 0) return;
            handleNxNMove(r, c, 'player');
          });
        }
        boardSvg.appendChild(hit);
      }
    }
  }
}

function renderUltimate() {
  const totalW = BOARD_SIZE - BOARD_PAD * 2;
  const bigStep = totalW / 3;
  const smallStep = bigStep / 3;

  // 승리한 큰 보드 배경
  if (bigWinLine) {
    for (const pt of bigWinLine) {
      boardSvg.appendChild(
        createSvgEl('rect', {
          x: BOARD_PAD + pt.c * bigStep,
          y: BOARD_PAD + pt.r * bigStep,
          width: bigStep,
          height: bigStep,
          fill: 'rgba(16, 185, 129, 0.16)',
        })
      );
    }
  }

  // 미니 보드 내용 + 작은 격자
  for (let br = 0; br < 3; br++) {
    for (let bc = 0; bc < 3; bc++) {
      const bx = BOARD_PAD + bc * bigStep;
      const by = BOARD_PAD + br * bigStep;
      const winner = miniWinners[br][bc];

      if (winner === 'X' || winner === 'O') {
        boardSvg.appendChild(
          createSvgEl('rect', {
            x: bx + 2,
            y: by + 2,
            width: bigStep - 4,
            height: bigStep - 4,
            fill: winner === 'X' ? 'rgba(2, 132, 199, 0.1)' : 'rgba(220, 38, 38, 0.1)',
          })
        );
      } else if (winner === 'D') {
        boardSvg.appendChild(
          createSvgEl('rect', {
            x: bx + 2,
            y: by + 2,
            width: bigStep - 4,
            height: bigStep - 4,
            fill: 'rgba(148, 163, 184, 0.14)',
          })
        );
      } else if (!gameOver) {
        const isAllowed = !forcedBoard || (forcedBoard.br === br && forcedBoard.bc === bc);
        if (isAllowed && forcedBoard) {
          boardSvg.appendChild(
            createSvgEl('rect', {
              x: bx + 2,
              y: by + 2,
              width: bigStep - 4,
              height: bigStep - 4,
              fill: currentTurn === 'player' ? 'rgba(2, 132, 199, 0.05)' : 'rgba(220, 38, 38, 0.05)',
              stroke: currentTurn === 'player' ? '#0284c7' : '#dc2626',
              'stroke-width': 2.2,
              'pointer-events': 'none',
            })
          );
        }
        // 각 열의 가장 아래 빈 칸 강조 (책 이미지 연출)
        if (isAllowed) {
          for (let cc = 0; cc < 3; cc++) {
            const dropR = getGravityDropRow(miniBoards[br][bc], cc);
            if (dropR >= 0) {
              boardSvg.appendChild(
                createSvgEl('rect', {
                  x: bx + cc * smallStep + 2,
                  y: by + dropR * smallStep + 2,
                  width: smallStep - 4,
                  height: smallStep - 4,
                  rx: 4,
                  fill: currentTurn === 'player' ? 'rgba(2, 132, 199, 0.22)' : 'rgba(220, 38, 38, 0.22)',
                  'pointer-events': 'none',
                })
              );
            }
          }
        }
      }

      // 작은 격자 선
      const smG = createSvgEl('g', { stroke: '#cbd5e1', 'stroke-width': 1.2 });
      for (let i = 1; i <= 2; i++) {
        smG.appendChild(createSvgEl('line', { x1: bx + i * smallStep, y1: by + 3, x2: bx + i * smallStep, y2: by + bigStep - 3 }));
        smG.appendChild(createSvgEl('line', { x1: bx + 3, y1: by + i * smallStep, x2: bx + bigStep - 3, y2: by + i * smallStep }));
      }
      boardSvg.appendChild(smG);

      // 작은 X / O (승부 난 보드는 흐리게)
      const dim = winner ? 0.2 : 1;
      for (let cr = 0; cr < 3; cr++) {
        for (let cc = 0; cc < 3; cc++) {
          const val = miniBoards[br][bc][cr][cc];
          const cx = bx + cc * smallStep + smallStep / 2;
          const cy = by + cr * smallStep + smallStep / 2;
          if (val) {
            if (lastDrop && lastDrop.br === br && lastDrop.bc === bc && lastDrop.cr === cr && lastDrop.cc === cc && !winner) {
              boardSvg.appendChild(
                createSvgEl('rect', {
                  x: bx + cc * smallStep + 2,
                  y: by + cr * smallStep + 2,
                  width: smallStep - 4,
                  height: smallStep - 4,
                  rx: 4,
                  fill: 'rgba(250, 204, 21, 0.28)',
                  'pointer-events': 'none',
                })
              );
            }
            boardSvg.appendChild(drawMark(val, cx, cy, smallStep, 3.2, dim));
          } else if (!winner) {
            const allowedBoard = !forcedBoard || (forcedBoard.br === br && forcedBoard.bc === bc);
            const dropRow = getGravityDropRow(miniBoards[br][bc], cc);
            const canClick = !gameOver && currentTurn === 'player' && allowedBoard && dropRow >= 0;
            const hit = createSvgEl('rect', {
              x: bx + cc * smallStep,
              y: by + cr * smallStep,
              width: smallStep,
              height: smallStep,
              class: `cell-hit ${canClick ? 'hoverable' : 'disabled'}`,
            });
            if (canClick) {
              hit.addEventListener('click', (e) => {
                if (e.button !== 0) return;
                handleUltimateMove(br, bc, cr, cc, 'player');
              });
            }
            boardSvg.appendChild(hit);
          }
        }
      }

      // 승부 난 미니 보드 큰 X / O 표시
      if (winner === 'X' || winner === 'O') {
        boardSvg.appendChild(
          drawMark(winner, bx + bigStep / 2, by + bigStep / 2, bigStep * 0.92, 10, 0.95)
        );
      } else if (winner === 'D') {
        const dash = createSvgEl('line', {
          x1: bx + bigStep * 0.28,
          y1: by + bigStep / 2,
          x2: bx + bigStep * 0.72,
          y2: by + bigStep / 2,
          stroke: '#94a3b8',
          'stroke-width': 6,
          'stroke-linecap': 'round',
        });
        boardSvg.appendChild(dash);
      }
    }
  }

  // 큰 격자 선
  const bigG = createSvgEl('g', { stroke: '#1e293b', 'stroke-width': 3.4 });
  bigG.appendChild(createSvgEl('rect', { x: BOARD_PAD, y: BOARD_PAD, width: totalW, height: totalW, fill: 'none' }));
  for (let i = 1; i <= 2; i++) {
    const p = BOARD_PAD + i * bigStep;
    bigG.appendChild(createSvgEl('line', { x1: p, y1: BOARD_PAD, x2: p, y2: BOARD_PAD + totalW }));
    bigG.appendChild(createSvgEl('line', { x1: BOARD_PAD, y1: p, x2: BOARD_PAD + totalW, y2: p }));
  }
  boardSvg.appendChild(bigG);
}

function renderBoard() {
  boardSvg.innerHTML = '';
  if (mode === 'nxn') renderNxN();
  else renderUltimate();
}

// 모드 전환
function setMode(nextMode) {
  mode = nextMode;
  const isNxn = mode === 'nxn';
  modeNxnWrap.classList.toggle('active', isNxn);
  btnModeNxn.classList.toggle('active', isNxn);
  btnModeUltimate.classList.toggle('active', mode === 'ultimate');
  startNewGame();
}

btnModeNxn.addEventListener('click', () => setMode('nxn'));
btnModeUltimate.addEventListener('click', () => setMode('ultimate'));

inputN.addEventListener('input', () => {
  const num = clampN(inputN.value);
  nMirror.textContent = String(num);
});
inputN.addEventListener('change', () => {
  setMode('nxn');
});

orderGroup.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    turnOrderPref = btn.dataset.order;
    orderGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    startNewGame();
  });
});

diffGroup.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    aiDifficulty = btn.dataset.diff;
    diffGroup.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    startNewGame();
  });
});

// 탭 전환 (진행 상태 유지)
function switchTab(tab) {
  const isPlay = tab === 'play';
  tabPlay.classList.toggle('active', isPlay);
  tabPlay.setAttribute('aria-selected', String(isPlay));
  tabRules.classList.toggle('active', !isPlay);
  tabRules.setAttribute('aria-selected', String(!isPlay));
  panelPlay.classList.toggle('hidden', !isPlay);
  panelRules.classList.toggle('hidden', isPlay);
}

tabPlay.addEventListener('click', () => switchTab('play'));
tabRules.addEventListener('click', () => switchTab('rules'));

btnNewGame.addEventListener('click', startNewGame);
btnResultRetry.addEventListener('click', startNewGame);

// 초기 시작
startNewGame();
