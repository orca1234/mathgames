/**
 * 수연(Sequencium) AI 모듈
 * 난이도: easy(무작위) / normal(성장+자유도) / hard(성장+공간 차단)
 */

export const DIRS_8 = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

export function inBounds(r, c, size) {
  return r >= 0 && r < size && c >= 0 && c < size;
}

export function getEmptyNeighbors(board, size, r, c) {
  const result = [];
  for (const [dr, dc] of DIRS_8) {
    const nr = r + dr;
    const nc = c + dc;
    if (inBounds(nr, nc, size) && board[nr][nc] === null) {
      result.push({ r: nr, c: nc });
    }
  }
  return result;
}

export function getAllMoves(board, size, owner) {
  const moves = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const cell = board[r][c];
      if (!cell || cell.blocked || cell.owner !== owner) continue;
      const neighbors = getEmptyNeighbors(board, size, r, c);
      for (const n of neighbors) {
        moves.push({
          fromR: r,
          fromC: c,
          toR: n.r,
          toC: n.c,
          nextValue: cell.value + 1,
        });
      }
    }
  }
  return moves;
}

export function getMaxValue(board, size, owner) {
  let maxVal = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const cell = board[r][c];
      if (cell && !cell.blocked && cell.owner === owner && cell.value > maxVal) {
        maxVal = cell.value;
      }
    }
  }
  return maxVal;
}

// 특정 칸 기준 도달 가능 빈 공간 크기 (BFS)
function floodEmptyCount(board, size, startR, startC, limit = 18) {
  const seen = new Set([`${startR},${startC}`]);
  const queue = [{ r: startR, c: startC }];
  let count = 0;

  while (queue.length > 0 && count < limit) {
    const curr = queue.shift();
    count++;
    for (const [dr, dc] of DIRS_8) {
      const nr = curr.r + dr;
      const nc = curr.c + dc;
      const key = `${nr},${nc}`;
      if (inBounds(nr, nc, size) && board[nr][nc] === null && !seen.has(key)) {
        seen.add(key);
        queue.push({ r: nr, c: nc });
      }
    }
  }
  return count;
}

function randomPick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export function chooseAiMove(board, size, owner, difficulty = 'normal') {
  const moves = getAllMoves(board, size, owner);
  if (moves.length === 0) return null;

  if (difficulty === 'easy') {
    return randomPick(moves);
  }

  const opp = owner === 'player' ? 'ai' : 'player';
  const myMax = getMaxValue(board, size, owner);
  const oppMax = getMaxValue(board, size, opp);

  let bestScore = -Infinity;
  let bestMoves = [];

  for (const m of moves) {
    // 임시 배치 후 평가
    board[m.toR][m.toC] = { owner, value: m.nextValue, blocked: false };
    const localEmpty = getEmptyNeighbors(board, size, m.toR, m.toC).length;
    const regionSize = floodEmptyCount(board, size, m.toR, m.toC, difficulty === 'hard' ? 24 : 12);

    let score = m.nextValue * 6 + localEmpty * 2.2 + regionSize * 0.45;
    if (m.nextValue > myMax) {
      score += 10;
    }

    if (difficulty === 'hard') {
      // 상대 최대 숫자 근처 차단 가산점
      for (const [dr, dc] of DIRS_8) {
        const nr = m.toR + dr;
        const nc = m.toC + dc;
        if (!inBounds(nr, nc, size)) continue;
        const adj = board[nr][nc];
        if (adj && !adj.blocked && adj.owner === opp) {
          const adjEmpty = getEmptyNeighbors(board, size, nr, nc).length;
          if (adj.value === oppMax) {
            score += 9 + (adjEmpty === 0 ? 14 : (3 - Math.min(3, adjEmpty)) * 2);
          } else {
            score += 1.5;
          }
        }
      }
      // 고립되는 끝자리 감점
      if (localEmpty === 0 && m.nextValue <= myMax) {
        score -= 12;
      }
    }

    board[m.toR][m.toC] = null;

    if (score > bestScore + 1e-6) {
      bestScore = score;
      bestMoves = [m];
    } else if (Math.abs(score - bestScore) <= 1e-6) {
      bestMoves.push(m);
    }
  }

  return randomPick(bestMoves);
}
