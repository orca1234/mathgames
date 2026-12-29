/**
 * 종이권투(Paper Boxing) 규칙 및 AI 모듈
 * 판: 4x4, 좌상단 (0,0) 빈칸(시작점) + 나머지 15칸 1~15 무작위 배치
 */

export const SIZE = 4;
export const TOTAL_ROUNDS = 15;

const DIRS_8 = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

export function createShuffledGrid() {
  const nums = [];
  for (let i = 1; i <= TOTAL_ROUNDS; i++) nums.push(i);
  for (let i = nums.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [nums[i], nums[j]] = [nums[j], nums[i]];
  }
  const grid = Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
  let idx = 0;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (r === 0 && c === 0) continue; // 좌상단 시작점 빈칸
      grid[r][c] = nums[idx++];
    }
  }
  return grid;
}

export function getNeighbors(r, c, visitedSet) {
  const list = [];
  for (const [dr, dc] of DIRS_8) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
    if (nr === 0 && nc === 0) continue;
    if (visitedSet.has(`${nr},${nc}`)) continue;
    list.push({ r: nr, c: nc });
  }
  return list;
}

export function chooseAiMove(aiGrid, aiPos, aiVisited, pGrid, pPos, pVisited, difficulty = 'normal') {
  const moves = getNeighbors(aiPos.r, aiPos.c, aiVisited);
  if (moves.length === 0) return null;

  if (difficulty === 'easy') {
    return moves[Math.floor(Math.random() * moves.length)];
  }

  // 플레이어가 이번 라운드에 고를 수 있는 숫자 목록
  const pOptions = getNeighbors(pPos.r, pPos.c, pVisited).map((pt) => pGrid[pt.r][pt.c]);
  const pAvg = pOptions.length > 0 ? pOptions.reduce((a, b) => a + b, 0) / pOptions.length : 0;

  let best = moves[0];
  let bestScore = -Infinity;

  for (const mv of moves) {
    const val = aiGrid[mv.r][mv.c];
    const nextVisited = new Set(aiVisited);
    nextVisited.add(`${mv.r},${mv.c}`);
    const futureCount = getNeighbors(mv.r, mv.c, nextVisited).length;

    let winProb = 0.5;
    if (pOptions.length === 0) {
      winProb = 1;
    } else {
      let wins = 0;
      for (const pv of pOptions) {
        if (val > pv) wins += 1;
        else if (val === pv) wins += 0.5;
      }
      winProb = wins / pOptions.length;
    }

    let score = winProb * 10 + futureCount * (difficulty === 'hard' ? 1.4 : 0.7);
    // 너무 낮은 숫자를 고르기보다 평균 근방/약간 위 선호, 너무 이른 막힘 회피
    if (futureCount === 0 && aiVisited.size < TOTAL_ROUNDS - 2) {
      score -= difficulty === 'hard' ? 18 : 8;
    }
    if (val > pAvg) score += 0.4;
    score += difficulty === 'normal' ? (Math.random() - 0.5) * 3.0 : (Math.random() - 0.5) * 0.6;

    if (score > bestScore) {
      bestScore = score;
      best = mv;
    }
  }

  return best;
}
