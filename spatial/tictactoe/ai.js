/**
 * 틱택토 AI 및 승패 판정 모듈
 * 지원 모드: N x N (K목 자동) / 궁극 틱택토 3x3 (81칸 자유 배치)
 */

const LINE_DIRS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

export function getWinLength(n) {
  if (n <= 3) return 3;
  if (n === 4) return 4;
  return 5;
}

// N x N 승자 및 승리 선분 탐색
export function checkLineWinner(board, n, k) {
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const mark = board[r][c];
      if (!mark) continue;

      for (const [dr, dc] of LINE_DIRS) {
        const endR = r + dr * (k - 1);
        const endC = c + dc * (k - 1);
        if (endR < 0 || endR >= n || endC < 0 || endC >= n) continue;

        let ok = true;
        const line = [];
        for (let step = 0; step < k; step++) {
          const nr = r + dr * step;
          const nc = c + dc * step;
          if (board[nr][nc] !== mark) {
            ok = false;
            break;
          }
          line.push({ r: nr, c: nc });
        }
        if (ok) {
          return { winner: mark, line };
        }
      }
    }
  }
  return null;
}

export function isBoardFull(board, n) {
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!board[r][c]) return false;
    }
  }
  return true;
}

function getEmptyCells(board, n) {
  const list = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!board[r][c]) list.push({ r, c });
    }
  }
  return list;
}

function randomPick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// 3x3 미니맥스 (알파-베타 가지치기)
function minimax3x3(board, isMaximizing, aiMark, playerMark, depth, alpha, beta) {
  const res = checkLineWinner(board, 3, 3);
  if (res) {
    return res.winner === aiMark ? 10 - depth : depth - 10;
  }
  if (isBoardFull(board, 3)) return 0;

  if (isMaximizing) {
    let best = -Infinity;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        if (board[r][c]) continue;
        board[r][c] = aiMark;
        const val = minimax3x3(board, false, aiMark, playerMark, depth + 1, alpha, beta);
        board[r][c] = null;
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (beta <= alpha) return best;
      }
    }
    return best;
  } else {
    let best = Infinity;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        if (board[r][c]) continue;
        board[r][c] = playerMark;
        const val = minimax3x3(board, true, aiMark, playerMark, depth + 1, alpha, beta);
        board[r][c] = null;
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (beta <= alpha) return best;
      }
    }
    return best;
  }
}

// N x N 특정 칸의 연속 위협 점수 계산
function scoreThreatAt(board, n, k, r, c, mark) {
  let score = 0;
  for (const [dr, dc] of LINE_DIRS) {
    let count = 1;
    let openEnds = 0;

    for (let s = 1; s < k; s++) {
      const nr = r + dr * s;
      const nc = c + dc * s;
      if (nr < 0 || nr >= n || nc < 0 || nc >= n) break;
      if (board[nr][nc] === mark) count++;
      else if (!board[nr][nc]) {
        openEnds++;
        break;
      } else {
        break;
      }
    }

    for (let s = 1; s < k; s++) {
      const nr = r - dr * s;
      const nc = c - dc * s;
      if (nr < 0 || nr >= n || nc < 0 || nc >= n) break;
      if (board[nr][nc] === mark) count++;
      else if (!board[nr][nc]) {
        openEnds++;
        break;
      } else {
        break;
      }
    }

    if (count >= k) score += 100000;
    else if (count === k - 1 && openEnds > 0) score += openEnds === 2 ? 900 : 280;
    else if (count === k - 2 && openEnds > 0) score += openEnds === 2 ? 120 : 35;
    else score += count * count * (openEnds + 0.5);
  }
  return score;
}

export function chooseNxNMove(board, n, k, aiMark, playerMark, difficulty = 'normal') {
  const empties = getEmptyCells(board, n);
  if (empties.length === 0) return null;

  if (difficulty === 'easy') {
    return randomPick(empties);
  }

  // 즉시 승리 확인
  for (const cell of empties) {
    board[cell.r][cell.c] = aiMark;
    const win = checkLineWinner(board, n, k);
    board[cell.r][cell.c] = null;
    if (win) return cell;
  }

  // 즉시 방어 확인
  for (const cell of empties) {
    board[cell.r][cell.c] = playerMark;
    const win = checkLineWinner(board, n, k);
    board[cell.r][cell.c] = null;
    if (win) return cell;
  }

  // 어려움 3x3: 완전 미니맥스
  if (difficulty === 'hard' && n === 3) {
    let bestScore = -Infinity;
    let bestMoves = [];
    for (const cell of empties) {
      board[cell.r][cell.c] = aiMark;
      const score = minimax3x3(board, false, aiMark, playerMark, 0, -Infinity, Infinity);
      board[cell.r][cell.c] = null;
      if (score > bestScore) {
        bestScore = score;
        bestMoves = [cell];
      } else if (score === bestScore) {
        bestMoves.push(cell);
      }
    }
    return randomPick(bestMoves);
  }

  // 일반/어려움 N x N 휴리스틱
  const center = (n - 1) / 2;
  let bestScore = -Infinity;
  let bestMoves = [];

  for (const cell of empties) {
    const atk = scoreThreatAt(board, n, k, cell.r, cell.c, aiMark);
    const def = scoreThreatAt(board, n, k, cell.r, cell.c, playerMark);
    const dist = Math.abs(cell.r - center) + Math.abs(cell.c - center);
    const total = atk * 1.1 + def * (difficulty === 'hard' ? 1.05 : 0.85) - dist * 0.8;

    if (total > bestScore + 1e-6) {
      bestScore = total;
      bestMoves = [cell];
    } else if (Math.abs(total - bestScore) <= 1e-6) {
      bestMoves.push(cell);
    }
  }

  return randomPick(bestMoves);
}

// 궁극 틱택토 AI (81칸 자유 배치)
export function chooseUltimateMove(miniBoards, miniWinners, aiMark, playerMark, difficulty = 'normal') {
  const candidates = [];
  for (let br = 0; br < 3; br++) {
    for (let bc = 0; bc < 3; bc++) {
      if (miniWinners[br][bc]) continue;
      for (let cr = 0; cr < 3; cr++) {
        for (let cc = 0; cc < 3; cc++) {
          if (!miniBoards[br][bc][cr][cc]) {
            candidates.push({ br, bc, cr, cc });
          }
        }
      }
    }
  }

  if (candidates.length === 0) return null;
  if (difficulty === 'easy') {
    return randomPick(candidates);
  }

  let bestScore = -Infinity;
  let bestMoves = [];

  for (const m of candidates) {
    const mini = miniBoards[m.br][m.bc];
    let score = 0;

    // 1. 미니 보드 즉시 승리 평가
    mini[m.cr][m.cc] = aiMark;
    const miniWin = checkLineWinner(mini, 3, 3);
    const miniAtk = scoreThreatAt(mini, 3, 3, m.cr, m.cc, aiMark);
    mini[m.cr][m.cc] = null;

    if (miniWin) {
      miniWinners[m.br][m.bc] = aiMark;
      const bigWin = checkLineWinner(miniWinners, 3, 3);
      const bigAtk = scoreThreatAt(miniWinners, 3, 3, m.br, m.bc, aiMark);
      miniWinners[m.br][m.bc] = null;
      score += bigWin ? 1000000 : 1200 + bigAtk * 2;
    }

    // 2. 미니 보드 방어 평가
    mini[m.cr][m.cc] = playerMark;
    const oppMiniWin = checkLineWinner(mini, 3, 3);
    const miniDef = scoreThreatAt(mini, 3, 3, m.cr, m.cc, playerMark);
    mini[m.cr][m.cc] = null;

    if (oppMiniWin) {
      miniWinners[m.br][m.bc] = playerMark;
      const oppBigWin = checkLineWinner(miniWinners, 3, 3);
      miniWinners[m.br][m.bc] = null;
      score += oppBigWin ? 90000 : 650;
    }

    // 3. 중앙 보드 및 중앙 칸 가중치
    const boardWeight = (m.br === 1 && m.bc === 1) ? 28 : (m.br % 2 === 0 && m.bc % 2 === 0 ? 16 : 8);
    const cellWeight = (m.cr === 1 && m.cc === 1) ? 14 : (m.cr % 2 === 0 && m.cc % 2 === 0 ? 8 : 3);
    score += miniAtk * 0.7 + miniDef * (difficulty === 'hard' ? 0.65 : 0.4) + boardWeight + cellWeight;

    if (difficulty === 'normal') {
      score += (Math.random() - 0.5) * 18;
    }

    if (score > bestScore + 1e-6) {
      bestScore = score;
      bestMoves = [m];
    } else if (Math.abs(score - bestScore) <= 1e-6) {
      bestMoves.push(m);
    }
  }

  return randomPick(bestMoves);
}

// 특정 미니 보드 열에서 중력으로 떨어질 가장 아래 빈 행 반환
export function getGravityDropRow(mini, col) {
  for (let r = 2; r >= 0; r--) {
    if (!mini[r][col]) return r;
  }
  return -1;
}

// 중력 궁극 틱택토 AI (중력 낙하 + 상대 보드 지정)
export function chooseGravityUltimateMove(miniBoards, miniWinners, forcedBoard, aiMark, playerMark, difficulty = 'normal') {
  const candidates = [];
  for (let br = 0; br < 3; br++) {
    for (let bc = 0; bc < 3; bc++) {
      if (miniWinners[br][bc]) continue;
      if (forcedBoard && (forcedBoard.br !== br || forcedBoard.bc !== bc)) continue;
      for (let cc = 0; cc < 3; cc++) {
        const cr = getGravityDropRow(miniBoards[br][bc], cc);
        if (cr >= 0) {
          candidates.push({ br, bc, cr, cc });
        }
      }
    }
  }

  if (candidates.length === 0) return null;
  if (difficulty === 'easy') {
    return randomPick(candidates);
  }

  let bestScore = -Infinity;
  let bestMoves = [];

  for (const m of candidates) {
    const mini = miniBoards[m.br][m.bc];
    let score = 0;

    // 1. 미니/큰 보드 즉시 승리 평가
    mini[m.cr][m.cc] = aiMark;
    const miniWin = checkLineWinner(mini, 3, 3);
    const miniAtk = scoreThreatAt(mini, 3, 3, m.cr, m.cc, aiMark);
    mini[m.cr][m.cc] = null;

    if (miniWin) {
      miniWinners[m.br][m.bc] = aiMark;
      const bigWin = checkLineWinner(miniWinners, 3, 3);
      const bigAtk = scoreThreatAt(miniWinners, 3, 3, m.br, m.bc, aiMark);
      miniWinners[m.br][m.bc] = null;
      score += bigWin ? 1000000 : 1200 + bigAtk * 2;
    }

    // 2. 미니/큰 보드 방어 평가
    mini[m.cr][m.cc] = playerMark;
    const oppMiniWin = checkLineWinner(mini, 3, 3);
    const miniDef = scoreThreatAt(mini, 3, 3, m.cr, m.cc, playerMark);
    mini[m.cr][m.cc] = null;

    if (oppMiniWin) {
      miniWinners[m.br][m.bc] = playerMark;
      const oppBigWin = checkLineWinner(miniWinners, 3, 3);
      miniWinners[m.br][m.bc] = null;
      score += oppBigWin ? 90000 : 650;
    }

    // 3. 상대에게 보내는 보드(m.cr, m.cc) 안전성 체크 (어려움 강화)
    if (miniWinners[m.cr][m.cc]) {
      // 이미 완료된 보드로 보내면 상대 자유 턴 허용
      score -= difficulty === 'hard' ? 140 : 40;
    } else {
      const targetMini = miniBoards[m.cr][m.cc];
      let oppCanWinTarget = false;
      for (let tcc = 0; tcc < 3; tcc++) {
        const tcr = getGravityDropRow(targetMini, tcc);
        if (tcr < 0) continue;
        targetMini[tcr][tcc] = playerMark;
        if (checkLineWinner(targetMini, 3, 3)) oppCanWinTarget = true;
        targetMini[tcr][tcc] = null;
        if (oppCanWinTarget) break;
      }
      if (oppCanWinTarget) {
        score -= difficulty === 'hard' ? 360 : 120;
      }
    }

    const boardWeight = (m.br === 1 && m.bc === 1) ? 24 : (m.br % 2 === 0 && m.bc % 2 === 0 ? 14 : 8);
    const cellWeight = (m.cr === 1 && m.cc === 1) ? 12 : (m.cr % 2 === 0 && m.cc % 2 === 0 ? 7 : 3);
    score += miniAtk * 0.7 + miniDef * (difficulty === 'hard' ? 0.65 : 0.4) + boardWeight + cellWeight;

    if (difficulty === 'normal') {
      score += (Math.random() - 0.5) * 18;
    }

    if (score > bestScore + 1e-6) {
      bestScore = score;
      bestMoves = [m];
    } else if (Math.abs(score - bestScore) <= 1e-6) {
      bestMoves.push(m);
    }
  }

  return randomPick(bestMoves);
}
