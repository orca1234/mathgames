/**
 * 젓가락(Chopsticks) 규칙 및 AI 모듈
 * 원본 규칙: 합이 5면 아웃(0), 5 초과면 합-5, 나누기 허용(무효/단순 맞바꿈 제외)
 */

export function applyTapValue(targetVal, attackerVal) {
  const sum = targetVal + attackerVal;
  if (sum === 5) return 0;
  if (sum > 5) return sum - 5;
  return sum;
}

export function getWinner(state) {
  const pOut = state.player[0] === 0 && state.player[1] === 0;
  const aOut = state.ai[0] === 0 && state.ai[1] === 0;
  if (aOut) return 'player';
  if (pOut) return 'ai';
  return null;
}

export function getValidTaps(myHands, oppHands) {
  const moves = [];
  for (let from = 0; from < 2; from++) {
    if (myHands[from] <= 0) continue;
    for (let to = 0; to < 2; to++) {
      if (oppHands[to] <= 0) continue;
      moves.push({ type: 'tap', from, to });
    }
  }
  return moves;
}

export function getValidSplits(myHands) {
  const [curL, curR] = myHands;
  const total = curL + curR;
  if (total < 2) return [];

  const moves = [];
  for (let nl = 0; nl <= Math.min(4, total); nl++) {
    const nr = total - nl;
    if (nr < 0 || nr > 4) continue;
    if (nl === curL && nr === curR) continue; // 변화 없음 제외
    if (nl === curR && nr === curL) continue; // 단순 맞바꿈 제외
    moves.push({ type: 'split', hands: [nl, nr] });
  }
  return moves;
}

export function getAllMoves(state, side) {
  const opp = side === 'player' ? 'ai' : 'player';
  return [
    ...getValidTaps(state[side], state[opp]),
    ...getValidSplits(state[side]),
  ];
}

export function applyMove(state, side, move) {
  const opp = side === 'player' ? 'ai' : 'player';
  const next = {
    player: [state.player[0], state.player[1]],
    ai: [state.ai[0], state.ai[1]],
  };
  if (move.type === 'tap') {
    next[opp][move.to] = applyTapValue(next[opp][move.to], next[side][move.from]);
  } else {
    next[side] = [move.hands[0], move.hands[1]];
  }
  return next;
}

export function stateKey(state, turn) {
  const p = [state.player[0], state.player[1]].sort((a, b) => a - b).join('');
  const a = [state.ai[0], state.ai[1]].sort((a, b) => a - b).join('');
  return `${turn}:${p}-${a}`;
}

function canKnockOutOne(attackerHands, defenderHands) {
  for (let i = 0; i < 2; i++) {
    if (attackerHands[i] <= 0) continue;
    for (let j = 0; j < 2; j++) {
      if (defenderHands[j] <= 0) continue;
      if (attackerHands[i] + defenderHands[j] === 5) return true;
    }
  }
  return false;
}

function canWinInOne(attackerHands, defenderHands) {
  const liveDef = (defenderHands[0] > 0 ? 1 : 0) + (defenderHands[1] > 0 ? 1 : 0);
  if (liveDef !== 1) return false;
  return canKnockOutOne(attackerHands, defenderHands);
}

function evaluateState(state, depthRemaining) {
  const winner = getWinner(state);
  if (winner === 'ai') return 1000 + depthRemaining * 10;
  if (winner === 'player') return -1000 - depthRemaining * 10;

  const aiLive = (state.ai[0] > 0 ? 1 : 0) + (state.ai[1] > 0 ? 1 : 0);
  const plLive = (state.player[0] > 0 ? 1 : 0) + (state.player[1] > 0 ? 1 : 0);

  let score = (aiLive - plLive) * 40;
  // 생존 손이 많고 상대 손 제거 가능 상태 가산
  if (canWinInOne(state.ai, state.player)) score += 60;
  if (canWinInOne(state.player, state.ai)) score -= 60;
  if (canKnockOutOne(state.ai, state.player)) score += 12;
  if (canKnockOutOne(state.player, state.ai)) score -= 12;

  return score;
}

function minimax(state, turn, depth, alpha, beta, seen) {
  const winner = getWinner(state);
  if (winner !== null || depth === 0) {
    return evaluateState(state, depth);
  }

  const key = stateKey(state, turn);
  if (seen.has(key)) {
    return 0; // 순환 상태 중립 처리
  }

  const moves = getAllMoves(state, turn);
  if (moves.length === 0) return 0;

  const nextTurn = turn === 'ai' ? 'player' : 'ai';
  seen.add(key);

  if (turn === 'ai') {
    let best = -Infinity;
    for (const move of moves) {
      const next = applyMove(state, 'ai', move);
      const val = minimax(next, nextTurn, depth - 1, alpha, beta, seen);
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (beta <= alpha) break;
    }
    seen.delete(key);
    return best;
  }

  let best = Infinity;
  for (const move of moves) {
    const next = applyMove(state, 'player', move);
    const val = minimax(next, nextTurn, depth - 1, alpha, beta, seen);
    if (val < best) best = val;
    if (val < beta) beta = val;
    if (beta <= alpha) break;
  }
  seen.delete(key);
  return best;
}

function pickNormalMove(state, moves) {
  // 1. 즉시 승리
  for (const m of moves) {
    const next = applyMove(state, 'ai', m);
    if (getWinner(next) === 'ai') return m;
  }

  const scored = moves.map((m) => {
    const next = applyMove(state, 'ai', m);
    let score = Math.random() * 2;
    const prevPlLive = (state.player[0] > 0 ? 1 : 0) + (state.player[1] > 0 ? 1 : 0);
    const nextPlLive = (next.player[0] > 0 ? 1 : 0) + (next.player[1] > 0 ? 1 : 0);
    if (nextPlLive < prevPlLive) score += 30;
    if (canWinInOne(next.player, next.ai)) score -= 80;
    else if (canKnockOutOne(next.player, next.ai)) score -= 18;
    const nextAiLive = (next.ai[0] > 0 ? 1 : 0) + (next.ai[1] > 0 ? 1 : 0);
    const prevAiLive = (state.ai[0] > 0 ? 1 : 0) + (state.ai[1] > 0 ? 1 : 0);
    if (nextAiLive > prevAiLive) score += 20;
    return { m, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0].m;
}

export function chooseAiMove(state, difficulty, recentCounts) {
  const moves = getAllMoves(state, 'ai');
  if (moves.length === 0) return null;

  if (difficulty === 'easy') {
    return moves[Math.floor(Math.random() * moves.length)];
  }

  if (difficulty === 'normal') {
    return pickNormalMove(state, moves);
  }

  // hard: 알파-베타 미니맥스 + 반복 상태 감점
  let bestMove = moves[0];
  let bestScore = -Infinity;
  const depth = 5;

  for (const move of moves) {
    const next = applyMove(state, 'ai', move);
    const key = stateKey(next, 'player');
    const seen = new Set([stateKey(state, 'ai')]);
    let score = minimax(next, 'player', depth - 1, -Infinity, Infinity, seen);
    const repeatCount = recentCounts.get(key) || 0;
    score -= repeatCount * 15;
    score += Math.random() * 0.5;
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return bestMove;
}
