/**
 * 중성자(Neutron) AI 및 규칙 모듈
 * 판: 5 x 5, P(노랑 원판, r=4 홈), AI(회색 클립, r=0 홈), N(파랑 중성자)
 */

export const SIZE = 5;
export const DIRS_8 = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

export function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

export function cloneBoard(board) {
  return board.map((row) => row.slice());
}

export function findNeutron(board) {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] === 'N') return { r, c };
    }
  }
  return null;
}

// 중성자 1칸 이동 가능 좌표 (8방향)
export function getNeutronMoves(board) {
  const n = findNeutron(board);
  if (!n) return [];
  const moves = [];
  for (const [dr, dc] of DIRS_8) {
    const nr = n.r + dr;
    const nc = n.c + dc;
    if (inBounds(nr, nc) && board[nr][nc] === null) {
      moves.push({ fromR: n.r, fromC: n.c, toR: nr, toC: nc });
    }
  }
  return moves;
}

// 말 슬라이드 이동 (장애물/벽 직전까지 끝까지 이동)
export function getPieceSlideMoves(board, r, c) {
  const moves = [];
  for (const [dr, dc] of DIRS_8) {
    let nr = r;
    let nc = c;
    while (inBounds(nr + dr, nc + dc) && board[nr + dr][nc + dc] === null) {
      nr += dr;
      nc += dc;
    }
    if (nr !== r || nc !== c) {
      moves.push({ fromR: r, fromC: c, toR: nr, toC: nc });
    }
  }
  return moves;
}

export function getAllPieceMoves(board, owner) {
  const all = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] === owner) {
        all.push(...getPieceSlideMoves(board, r, c));
      }
    }
  }
  return all;
}

function randomPick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// AI 턴 평가 (회색 AI 홈은 r=0, 노랑 플레이어 홈은 r=4)
function evaluateTurn(boardAfter, nextOwner) {
  const n = findNeutron(boardAfter);
  if (!n) return 0;
  if (n.r === 0) return 100000; // AI 승리
  if (n.r === SIZE - 1) return -100000; // 플레이어 승리

  const nextNMoves = getNeutronMoves(boardAfter);
  if (nextNMoves.length === 0) {
    return nextOwner === 'player' ? 95000 : -95000;
  }

  // 플레이어가 다음 턴에 r=4로 즉시 밀 수 있는지 체크
  let oppImmediateWin = false;
  let aiImmediateThreat = false;
  for (const nm of nextNMoves) {
    if (nm.toR === SIZE - 1) oppImmediateWin = true;
    if (nm.toR === 0) aiImmediateThreat = true;
  }

  let score = (SIZE - 1 - n.r) * 28 - nextNMoves.length * 4;
  if (nextOwner === 'player' && oppImmediateWin) score -= 5000;
  if (nextOwner === 'ai' && aiImmediateThreat) score += 2000;
  return score;
}

// AI 한 턴(중성자 이동 + 말 이동) 선택
export function chooseAiTurn(board, difficulty = 'normal') {
  const nMoves = getNeutronMoves(board);
  if (nMoves.length === 0) return null;

  // 중성자 즉시 승리 수 우선
  for (const nm of nMoves) {
    if (nm.toR === 0) {
      const tmp = cloneBoard(board);
      tmp[nm.fromR][nm.fromC] = null;
      tmp[nm.toR][nm.toC] = 'N';
      const pMoves = getAllPieceMoves(tmp, 'ai');
      return { nMove: nm, pMove: pMoves[0] || null, instantWin: true };
    }
  }

  const allTurns = [];
  for (const nm of nMoves) {
    const afterN = cloneBoard(board);
    afterN[nm.fromR][nm.fromC] = null;
    afterN[nm.toR][nm.toC] = 'N';

    const pMoves = getAllPieceMoves(afterN, 'ai');
    for (const pm of pMoves) {
      const afterP = cloneBoard(afterN);
      afterP[pm.fromR][pm.fromC] = null;
      afterP[pm.toR][pm.toC] = 'ai';
      allTurns.push({ nMove: nm, pMove: pm, boardAfter: afterP });
    }
  }

  if (allTurns.length === 0) return null;

  if (difficulty === 'easy') {
    const safe = allTurns.filter((t) => t.nMove.toR !== SIZE - 1);
    return randomPick(safe.length > 0 ? safe : allTurns);
  }

  let bestScore = -Infinity;
  let bestTurns = [];

  for (const t of allTurns) {
    let score = evaluateTurn(t.boardAfter, 'player');
    if (difficulty === 'normal') {
      score += (Math.random() - 0.5) * 20;
    } else {
      // 어려움: 상대의 최선 응수 1수 시뮬레이션
      const oppNMoves = getNeutronMoves(t.boardAfter);
      if (oppNMoves.some((m) => m.toR === SIZE - 1)) {
        score -= 40000;
      } else {
        // 중성자 이동 가능 수 압박 가중치
        score += (8 - oppNMoves.length) * 12;
      }
    }

    if (score > bestScore + 1e-6) {
      bestScore = score;
      bestTurns = [t];
    } else if (Math.abs(score - bestScore) <= 1e-6) {
      bestTurns.push(t);
    }
  }

  return randomPick(bestTurns);
}
