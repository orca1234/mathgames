/**
 * 민들레 게임 AI 모듈
 * 난이도: easy(무작위) / normal(1수 평가) / hard(2수 탐색)
 */

export const GRID_SIZE = 5;
export const MAX_TURNS = 7;

export const DIRECTIONS = [
  { id: 'N', dr: -1, dc: 0, angle: -90 },
  { id: 'NE', dr: -1, dc: 1, angle: -45 },
  { id: 'E', dr: 0, dc: 1, angle: 0 },
  { id: 'SE', dr: 1, dc: 1, angle: 45 },
  { id: 'S', dr: 1, dc: 0, angle: 90 },
  { id: 'SW', dr: 1, dc: -1, angle: 135 },
  { id: 'W', dr: 0, dc: -1, angle: 180 },
  { id: 'NW', dr: -1, dc: -1, angle: -135 },
];

export function cloneState(state) {
  return {
    grid: state.grid.map((row) => row.slice()), // 0: 빈칸, 1: 씨앗, 2: 꽃
    usedDirs: new Set(state.usedDirs),
    dandelionTurns: state.dandelionTurns,
    windTurns: state.windTurns,
  };
}

export function countCovered(grid) {
  let count = 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (grid[r][c] > 0) count++;
    }
  }
  return count;
}

export function getFlowerMoves(grid) {
  const moves = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (grid[r][c] !== 2) {
        moves.push({ r, c });
      }
    }
  }
  return moves;
}

export function getAvailableDirs(usedDirs) {
  return DIRECTIONS.filter((d) => !usedDirs.has(d.id));
}

// 특정 방향으로 바람 적용 시 새로 채워지는 씨앗 칸 계산
export function getNewSeedCells(grid, dir) {
  const cells = [];
  const seen = new Set();

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (grid[r][c] !== 2) continue;
      let nr = r + dir.dr;
      let nc = c + dir.dc;
      while (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE) {
        if (grid[nr][nc] === 0) {
          const key = `${nr},${nc}`;
          if (!seen.has(key)) {
            seen.add(key);
            cells.push({ r: nr, c: nc });
          }
        }
        nr += dir.dr;
        nc += dir.dc;
      }
    }
  }
  return cells;
}

export function applyFlower(state, r, c) {
  const next = cloneState(state);
  next.grid[r][c] = 2;
  next.dandelionTurns++;
  return next;
}

export function applyWind(state, dir) {
  const next = cloneState(state);
  const newSeeds = getNewSeedCells(next.grid, dir);
  for (const s of newSeeds) {
    next.grid[s.r][s.c] = 1;
  }
  next.usedDirs.add(dir.id);
  next.windTurns++;
  return next;
}

function randomItem(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// 남은 방향 기준 민들레 잠재 커버 점수
function flowerPotentialScore(state, r, c) {
  const next = applyFlower(state, r, c);
  const dirs = getAvailableDirs(next.usedDirs);
  let totalPotential = 0;
  let minSpread = Infinity;

  for (const dir of dirs) {
    const gain = getNewSeedCells(next.grid, dir).length;
    totalPotential += gain;
    if (gain < minSpread) minSpread = gain;
  }

  const base = countCovered(next.grid) * 6;
  const centerBonus = (2 - Math.abs(r - 2)) + (2 - Math.abs(c - 2));
  const emptyBonus = state.grid[r][c] === 0 ? 5 : 0;
  return base + totalPotential * 0.7 + (Number.isFinite(minSpread) ? minSpread * 1.4 : 0) + centerBonus * 0.8 + emptyBonus;
}

// 바람 입장 점수 (남은 미감시 칸 유지 유리)
function windScore(state, dir) {
  const next = applyWind(state, dir);
  const uncovered = GRID_SIZE * GRID_SIZE - countCovered(next.grid);
  const remainingDirs = getAvailableDirs(next.usedDirs);
  let futureLeak = 0;
  for (const d of remainingDirs) {
    futureLeak = Math.max(futureLeak, getNewSeedCells(next.grid, d).length);
  }
  return uncovered * 10 - futureLeak * 0.6;
}

// 민들레 AI 수 선택
export function chooseFlowerMove(state, difficulty = 'normal') {
  const moves = getFlowerMoves(state.grid);
  if (moves.length === 0) return null;

  if (difficulty === 'easy') {
    return randomItem(moves);
  }

  if (difficulty === 'normal') {
    let bestScore = -Infinity;
    let bestMoves = [];
    for (const m of moves) {
      const score = flowerPotentialScore(state, m.r, m.c);
      if (score > bestScore + 1e-6) {
        bestScore = score;
        bestMoves = [m];
      } else if (Math.abs(score - bestScore) <= 1e-6) {
        bestMoves.push(m);
      }
    }
    return randomItem(bestMoves);
  }

  // hard: 2수 미니맥스 (민들레 배치 -> 바람 최선 대응)
  let bestScore = -Infinity;
  let bestMoves = [];

  for (const m of moves) {
    const afterFlower = applyFlower(state, m.r, m.c);
    const dirs = getAvailableDirs(afterFlower.usedDirs);
    let worstCovered = Infinity;

    for (const d of dirs) {
      const afterWind = applyWind(afterFlower, d);
      const cov = countCovered(afterWind.grid);
      const nextDirs = getAvailableDirs(afterWind.usedDirs);
      let remGain = 0;
      for (const nd of nextDirs) {
        remGain += getNewSeedCells(afterWind.grid, nd).length;
      }
      const evalVal = cov * 12 + remGain * 0.28 + (m.r === 2 && m.c === 2 ? 1.2 : 0);
      if (evalVal < worstCovered) {
        worstCovered = evalVal;
      }
    }

    if (worstCovered > bestScore + 1e-6) {
      bestScore = worstCovered;
      bestMoves = [m];
    } else if (Math.abs(worstCovered - bestScore) <= 1e-6) {
      bestMoves.push(m);
    }
  }

  return randomItem(bestMoves);
}

// 바람 AI 수 선택
export function chooseWindMove(state, difficulty = 'normal') {
  const dirs = getAvailableDirs(state.usedDirs);
  if (dirs.length === 0) return null;

  if (difficulty === 'easy') {
    return randomItem(dirs);
  }

  if (difficulty === 'normal') {
    let bestScore = -Infinity;
    let bestDirs = [];
    for (const d of dirs) {
      const score = windScore(state, d);
      if (score > bestScore + 1e-6) {
        bestScore = score;
        bestDirs = [d];
      } else if (Math.abs(score - bestScore) <= 1e-6) {
        bestDirs.push(d);
      }
    }
    return randomItem(bestDirs);
  }

  // hard: 2수 미니맥스 (바람 선택 -> 민들레 최선 배치)
  let bestScore = -Infinity;
  let bestDirs = [];

  for (const d of dirs) {
    const afterWind = applyWind(state, d);
    const uncoveredNow = GRID_SIZE * GRID_SIZE - countCovered(afterWind.grid);

    if (afterWind.windTurns >= MAX_TURNS) {
      const finalScore = uncoveredNow > 0 ? 10000 + uncoveredNow : -10000;
      if (finalScore > bestScore) {
        bestScore = finalScore;
        bestDirs = [d];
      }
      continue;
    }

    const flowerMoves = getFlowerMoves(afterWind.grid);
    let worstForWind = Infinity;

    for (const fm of flowerMoves) {
      const afterNextFlower = applyFlower(afterWind, fm.r, fm.c);
      const nextDirs = getAvailableDirs(afterNextFlower.usedDirs);
      let bestReply = -Infinity;
      for (const nd of nextDirs) {
        const val = windScore(afterNextFlower, nd);
        if (val > bestReply) bestReply = val;
      }
      if (bestReply < worstForWind) {
        worstForWind = bestReply;
      }
    }

    const total = worstForWind + uncoveredNow * 0.5;
    if (total > bestScore + 1e-6) {
      bestScore = total;
      bestDirs = [d];
    } else if (Math.abs(total - bestScore) <= 1e-6) {
      bestDirs.push(d);
    }
  }

  return randomItem(bestDirs);
}
