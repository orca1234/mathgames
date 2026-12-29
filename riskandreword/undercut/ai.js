/**
 * 짤(Undercut) 규칙 및 AI 모듈
 * 양쪽 1~5 동시 공개. 정확히 1 차이면 작은 쪽이 두 숫자 합 독식.
 * 11점 이상 차이 나면 승리.
 */

export const WIN_DIFF = 11;

export function resolveRound(pNum, aNum) {
  if (pNum === aNum - 1) {
    return { pGain: pNum + aNum, aGain: 0, event: 'player_undercut' };
  }
  if (aNum === pNum - 1) {
    return { pGain: 0, aGain: pNum + aNum, event: 'ai_undercut' };
  }
  return { pGain: pNum, aGain: aNum, event: 'normal' };
}

export function chooseAiNumber(history, pScore, aScore, difficulty = 'normal') {
  if (difficulty === 'easy') {
    return Math.floor(Math.random() * 5) + 1;
  }

  // 플레이어 최근 선택 빈도 추정
  const counts = [1, 1, 1, 1, 1];
  const recent = history.slice(-6);
  for (const h of recent) {
    if (h.p >= 1 && h.p <= 5) counts[h.p - 1] += 1.4;
  }
  const total = counts.reduce((a, b) => a + b, 0);
  const probs = counts.map((c) => c / total);

  if (difficulty === 'normal') {
    // 50% 확률로 기대값 최상 수, 50% 가중 무작위
    if (Math.random() < 0.45) {
      return Math.floor(Math.random() * 5) + 1;
    }
  }

  let bestNum = 3;
  let bestEv = -Infinity;

  for (let a = 1; a <= 5; a++) {
    let ev = 0;
    for (let p = 1; p <= 5; p++) {
      const res = resolveRound(p, a);
      ev += probs[p - 1] * (res.aGain - res.pGain);
    }
    // 점수 차가 크게 벌어져 있으면 보수적/공격적 약간 가중
    const diff = aScore - pScore;
    if (diff <= -6 && a <= 3) ev += 0.3;
    if (difficulty === 'normal') ev += (Math.random() - 0.5) * 1.4;
    else ev += (Math.random() - 0.5) * 0.4;

    if (ev > bestEv) {
      bestEv = ev;
      bestNum = a;
    }
  }

  return bestNum;
}
