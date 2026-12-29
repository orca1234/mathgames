/**
 * 붐비는 도미노 게임(Domineering) 규칙 및 AI 모듈
 * 역할: 'v' (세로 2x1, 분홍) / 'h' (가로 1x2, 파랑)
 */

export function createBoard(size) {
  return Array.from({ length: size }, () => new Array(size).fill(null));
}

export function getValidPlacements(board, orient) {
  const size = board.length;
  const list = [];
  if (orient === 'v') {
    for (let r = 0; r + 1 < size; r++) {
      for (let c = 0; c < size; c++) {
        if (board[r][c] === null && board[r + 1][c] === null) {
          list.push({ r, c, orient: 'v' });
        }
      }
    }
  } else {
    for (let r = 0; r < size; r++) {
      for (let c = 0; c + 1 < size; c++) {
        if (board[r][c] === null && board[r][c + 1] === null) {
          list.push({ r, c, orient: 'h' });
        }
      }
    }
  }
  return list;
}

export function placeDomino(board, r, c, orient, id) {
  board[r][c] = { orient, id };
  if (orient === 'v') board[r + 1][c] = { orient, id };
  else board[r][c + 1] = { orient, id };
}

function unplaceDomino(board, r, c, orient) {
  board[r][c] = null;
  if (orient === 'v') board[r + 1][c] = null;
  else board[r][c + 1] = null;
}

export function chooseAiMove(board, aiOrient, difficulty = 'normal') {
  const moves = getValidPlacements(board, aiOrient);
  if (moves.length === 0) return null;

  if (difficulty === 'easy') {
    return moves[Math.floor(Math.random() * moves.length)];
  }

  const oppOrient = aiOrient === 'v' ? 'h' : 'v';
  let best = moves[0];
  let bestScore = -Infinity;

  for (const mv of moves) {
    placeDomino(board, mv.r, mv.c, aiOrient, -1);
    const myCount = getValidPlacements(board, aiOrient).length;
    const oppCount = getValidPlacements(board, oppOrient).length;
    unplaceDomino(board, mv.r, mv.c, aiOrient);

    let score;
    if (oppCount === 0) {
      score = 100000;
    } else if (difficulty === 'hard') {
      score = myCount * 1.4 - oppCount * 1.8 + (Math.random() - 0.5) * 0.4;
    } else {
      score = myCount - oppCount * 1.05 + (Math.random() - 0.5) * 2.2;
    }

    if (score > bestScore) {
      bestScore = score;
      best = mv;
    }
  }

  return best;
}
