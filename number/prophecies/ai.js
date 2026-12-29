/**
 * 예언(Prophecies) AI 및 규칙 모듈
 * 판: 4행 x 5열 (숫자 범위: 1 ~ 5 또는 X)
 */

export const ROWS = 4;
export const COLS = 5;
export const MAX_NUM = Math.max(ROWS, COLS); // 5

export function getRowUsedNumbers(board, r) {
  const used = new Set();
  for (let c = 0; c < COLS; c++) {
    const cell = board[r][c];
    if (cell && cell.kind === 'num') used.add(cell.value);
  }
  return used;
}

export function getColUsedNumbers(board, c) {
  const used = new Set();
  for (let r = 0; r < ROWS; r++) {
    const cell = board[r][c];
    if (cell && cell.kind === 'num') used.add(cell.value);
  }
  return used;
}

export function getValidNumbers(board, r, c) {
  if (board[r][c] !== null) return [];
  const rowUsed = getRowUsedNumbers(board, r);
  const colUsed = getColUsedNumbers(board, c);
  const valid = [];
  for (let n = 1; n <= MAX_NUM; n++) {
    if (!rowUsed.has(n) && !colUsed.has(n)) {
      valid.push(n);
    }
  }
  return valid;
}

export function getEmptyCells(board) {
  const list = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c] === null) list.push({ r, c });
    }
  }
  return list;
}

// 가능한 숫자가 없는 빈 칸 자동 X 처리
export function applyAutoXs(board) {
  const autoPlaced = [];
  let changed = true;

  while (changed) {
    changed = false;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (board[r][c] !== null) continue;
        if (getValidNumbers(board, r, c).length === 0) {
          board[r][c] = { kind: 'x', owner: null, auto: true };
          autoPlaced.push({ r, c });
          changed = true;
        }
      }
    }
  }
  return autoPlaced;
}

function lineStats(board, isRow, idx) {
  const len = isRow ? COLS : ROWS;
  let nums = 0;
  let empties = 0;
  const prophecies = [];

  for (let k = 0; k < len; k++) {
    const r = isRow ? idx : k;
    const c = isRow ? k : idx;
    const cell = board[r][c];
    if (!cell) empties++;
    else if (cell.kind === 'num') {
      nums++;
      prophecies.push({ r, c, value: cell.value, owner: cell.owner });
    }
  }
  return { nums, empties, maxPossible: nums + empties, prophecies };
}

function evaluateCandidate(board, r, c, move, owner) {
  const opp = owner === 'player' ? 'ai' : 'player';
  const rowBefore = lineStats(board, true, r);
  const colBefore = lineStats(board, false, c);

  // 임시 적용
  const backup = board[r][c];
  board[r][c] = move.kind === 'num'
    ? { kind: 'num', value: move.value, owner }
    : { kind: 'x', owner, auto: false };

  const rowAfter = lineStats(board, true, r);
  const colAfter = lineStats(board, false, c);

  let score = 0;

  if (move.kind === 'num') {
    const target = move.value;
    // 현재 줄 최종 숫자 개수와 실현 가능성 평가
    const rowMid = rowAfter.nums + rowAfter.empties * 0.55;
    const colMid = colAfter.nums + colAfter.empties * 0.55;

    if (target >= rowAfter.nums && target <= rowAfter.maxPossible) {
      score += target * 1.4 - Math.abs(target - rowMid) * 1.8;
    } else {
      score -= 4;
    }

    if (target >= colAfter.nums && target <= colAfter.maxPossible) {
      score += target * 1.4 - Math.abs(target - colMid) * 1.8;
    } else {
      score -= 4;
    }
  } else {
    // X를 두었을 때 내 예언 보존 / 상대 예언 방해 평가
    for (const [before, after] of [[rowBefore, rowAfter], [colBefore, colAfter]]) {
      for (const p of before.prophecies) {
        const wasPossible = p.value >= before.nums && p.value <= before.maxPossible;
        const nowPossible = p.value >= after.nums && p.value <= after.maxPossible;
        if (wasPossible && !nowPossible) {
          score += p.owner === opp ? p.value * 2.5 : -p.value * 2.8;
        }
      }
    }
  }

  // 기존 예언 성사/파괴 영향 보정
  for (const [before, after] of [[rowBefore, rowAfter], [colBefore, colAfter]]) {
    for (const p of before.prophecies) {
      if (move.kind === 'num') {
        const hitBefore = p.value === before.nums && before.empties === 0;
        const stillPossible = p.value >= after.nums && p.value <= after.maxPossible;
        if (!stillPossible) {
          score += p.owner === opp ? p.value * 2.2 : -p.value * 2.6;
        } else if (!hitBefore && after.empties === 0 && p.value === after.nums) {
          score += p.owner === owner ? p.value * 3.0 : -p.value * 3.2;
        }
      }
    }
  }

  board[r][c] = backup;
  return score;
}

function randomPick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export function chooseAiMove(board, difficulty = 'normal', owner = 'ai') {
  const empties = getEmptyCells(board);
  if (empties.length === 0) return null;

  const candidates = [];
  for (const { r, c } of empties) {
    candidates.push({ r, c, kind: 'x', value: null });
    for (const n of getValidNumbers(board, r, c)) {
      candidates.push({ r, c, kind: 'num', value: n });
    }
  }

  if (difficulty === 'easy') {
    return randomPick(candidates);
  }

  let bestScore = -Infinity;
  let bestMoves = [];
  for (const cand of candidates) {
    let score = evaluateCandidate(board, cand.r, cand.c, cand, owner);
    if (difficulty === 'normal') {
      score += (Math.random() - 0.5) * 2.2;
    }
    if (score > bestScore + 1e-6) {
      bestScore = score;
      bestMoves = [cand];
    } else if (Math.abs(score - bestScore) <= 1e-6) {
      bestMoves.push(cand);
    }
  }
  return randomPick(bestMoves);
}
