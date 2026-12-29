/**
 * 이웃(Neighbors) 점수 집계 및 AI 모듈
 * 판: 5 x 5, 주사위: 1~10 (25회), 행·열 인접 동일 숫자 합산(가로+세로 중복 가능)
 */

export const SIZE = 5;
export const TOTAL_CELLS = SIZE * SIZE;
export const MAX_DIE = 10;

export function createEmptyGrid() {
  return Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
}

export function rollDie() {
  return Math.floor(Math.random() * MAX_DIE) + 1;
}

// 특정 행 또는 열의 연속 동일 숫자(길이>=2) 묶음 반환
export function findLineRuns(grid, kind, index) {
  const runs = [];
  let start = 0;

  while (start < SIZE) {
    const val = kind === 'row' ? grid[index][start] : grid[start][index];
    if (val === null) {
      start++;
      continue;
    }

    let end = start + 1;
    while (end < SIZE) {
      const nextVal = kind === 'row' ? grid[index][end] : grid[end][index];
      if (nextVal !== val) break;
      end++;
    }

    const length = end - start;
    if (length >= 2) {
      const cells = [];
      for (let i = start; i < end; i++) {
        cells.push(kind === 'row' ? { r: index, c: i } : { r: i, c: index });
      }
      runs.push({ kind, index, start, end: end - 1, length, value: val, score: val * length, cells });
    }
    start = end;
  }

  return runs;
}

// 행 0~4, 열 0~4 순서 점수 단계 목록 생성
export function buildScoringSteps(grid) {
  const steps = [];
  let rowTotal = 0;
  let colTotal = 0;

  for (let r = 0; r < SIZE; r++) {
    const runs = findLineRuns(grid, 'row', r);
    const delta = runs.reduce((acc, run) => acc + run.score, 0);
    rowTotal += delta;
    steps.push({ kind: 'row', index: r, runs, delta });
  }

  for (let c = 0; c < SIZE; c++) {
    const runs = findLineRuns(grid, 'col', c);
    const delta = runs.reduce((acc, run) => acc + run.score, 0);
    colTotal += delta;
    steps.push({ kind: 'col', index: c, runs, delta });
  }

  return { steps, rowTotal, colTotal, total: rowTotal + colTotal };
}

function getEmptyCells(grid) {
  const list = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (grid[r][c] === null) list.push({ r, c });
    }
  }
  return list;
}

function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

const ORTHO_DIRS = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
];

// 숫자 크기(1~10)에 따른 목표 구역 (큰 숫자는 중앙~하단 밀집 유도)
function zoneDistance(r, c, value) {
  const targetMap = {
    10: [0, 0],
    9: [0, 2],
    8: [0, 4],
    7: [2, 4],
    6: [2, 2],
    5: [2, 0],
    4: [4, 0],
    3: [4, 2],
    2: [4, 4],
    1: [3, 3],
  };
  const [tr, tc] = targetMap[value] || [2, 2];
  return Math.abs(r - tr) + Math.abs(c - tc);
}

function evalPlacement(grid, r, c, value, difficulty) {
  let score = 0;

  let sameCount = 0;
  let emptyNeighbors = 0;
  let diffCount = 0;
  let sameRowMatch = false;
  let sameColMatch = false;

  for (const [dr, dc] of ORTHO_DIRS) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(nr, nc)) continue;
    const nv = grid[nr][nc];
    if (nv === value) {
      sameCount++;
      if (dr === 0) sameRowMatch = true;
      if (dc === 0) sameColMatch = true;
    } else if (nv === null) {
      emptyNeighbors++;
    } else {
      diffCount++;
    }
  }

  // 즉시 동일 숫자 인접 점수 (숫자가 클수록 가치 상승)
  const weight = difficulty === 'hard' ? value * 2.2 : value * 1.4;
  score += sameCount * weight * 10;

  // 가로+세로 동시 연결 시 중복 득점 보너스
  if (sameRowMatch && sameColMatch) {
    score += value * (difficulty === 'hard' ? 18 : 10);
  }

  // 2칸 건너 동일 숫자 (가운데 끼우기 가능성)
  if (difficulty === 'hard') {
    for (const [dr, dc] of ORTHO_DIRS) {
      const r1 = r + dr;
      const c1 = c + dc;
      const r2 = r + dr * 2;
      const c2 = c + dc * 2;
      if (inBounds(r2, c2) && grid[r1][c1] === null && grid[r2][c2] === value) {
        score += value * 3.5;
      }
    }
  }

  // 인접한 다른 숫자 패널티
  score -= diffCount * (difficulty === 'hard' ? 4.5 : 2.5);

  // 구역 유도 및 빈 이웃 유지
  const zDist = zoneDistance(r, c, value);
  score -= zDist * (difficulty === 'hard' ? 4.2 : 2.5);
  score += emptyNeighbors * (sameCount > 0 ? 3.0 : 1.0);

  if (difficulty === 'normal') {
    score += (Math.random() - 0.5) * 14;
  } else {
    score += (Math.random() - 0.5) * 0.8;
  }

  return score;
}

export function chooseAiCell(grid, value, difficulty = 'normal') {
  const empties = getEmptyCells(grid);
  if (empties.length === 0) return null;

  if (difficulty === 'easy') {
    return empties[Math.floor(Math.random() * empties.length)];
  }

  let best = empties[0];
  let bestScore = -Infinity;
  for (const cell of empties) {
    const sc = evalPlacement(grid, cell.r, cell.c, value, difficulty);
    if (sc > bestScore) {
      bestScore = sc;
      best = cell;
    }
  }
  return best;
}
