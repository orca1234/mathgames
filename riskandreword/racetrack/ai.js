/**
 * 경주로(Racetrack) 트랙 지형, 관성 규칙 및 AI 모듈
 * 책 원본 구불구불한 사각 루프 트랙 재현 (시계 방향 주행)
 */

export const COLS = 26;
export const ROWS = 20;
export const START_X = 13;
export const CENTER = { x: 12.5, y: 9.5 };

// 책 원본 외곽 구불구불한 루프 정점 (시계 방향)
export const OUTER_POLY = [
  [2.2, 2.0], [5.0, 1.0], [8.0, 2.2], [11.0, 2.6], [13.0, 1.1],
  [16.0, 2.4], [19.5, 1.8], [22.4, 1.5], [23.8, 3.2], [23.2, 6.2],
  [24.4, 9.2], [23.9, 12.8], [23.1, 16.0], [21.6, 17.8], [18.4, 17.2],
  [15.2, 16.8], [12.0, 18.2], [8.6, 17.4], [5.2, 17.8], [2.4, 16.4],
  [1.6, 13.4], [2.5, 10.4], [1.4, 7.2], [1.8, 4.2],
];

// 책 원본 내곽 구불구불한 루프 정점 (시계 방향)
export const INNER_POLY = [
  [6.0, 5.4], [8.8, 4.6], [11.8, 5.8], [14.8, 4.6], [17.8, 5.4],
  [19.8, 6.0], [19.4, 9.2], [19.6, 12.2], [18.0, 13.8], [15.0, 13.0],
  [12.0, 13.6], [9.2, 14.0], [6.4, 13.0], [5.6, 10.2], [6.2, 7.4],
];

export function pointInPoly(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isOnTrack(px, py) {
  if (px < 0 || px >= COLS || py < 0 || py >= ROWS) return false;
  return pointInPoly(px, py, OUTER_POLY) && !pointInPoly(px, py, INNER_POLY);
}

// 선분 충돌 검사 및 이탈 지점 근접 트랙 점 반환
export function checkSegment(x0, y0, x1, y1) {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(2, Math.ceil(dist * 10));
  let lastValid = { x: x0, y: y0 };

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const px = x0 + (x1 - x0) * t;
    const py = y0 + (y1 - y0) * t;
    if (!isOnTrack(px, py)) {
      const rx = Math.round(lastValid.x);
      const ry = Math.round(lastValid.y);
      const restart = isOnTrack(rx, ry) ? { x: rx, y: ry } : findNearestTrackPoint(px, py);
      return { crashed: true, hit: { x: px, y: py }, restart };
    }
    lastValid = { x: px, y: py };
  }

  return { crashed: false, hit: null, restart: { x: x1, y: y1 } };
}

export function findNearestTrackPoint(px, py) {
  let best = { x: START_X, y: 3 };
  let bestD = Infinity;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!isOnTrack(x, y)) continue;
      const d = Math.hypot(x - px, y - py);
      if (d < bestD) {
        bestD = d;
        best = { x, y };
      }
    }
  }
  return best;
}

// 시계 방향 각도 진행 변화량 (-PI ~ PI, 시계방향=+값)
export function angleDeltaCW(x0, y0, x1, y1) {
  const a0 = Math.atan2(y0 - CENTER.y, x0 - CENTER.x);
  const a1 = Math.atan2(y1 - CENTER.y, x1 - CENTER.x);
  let d = a1 - a0;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// 관성 기반 9개 후보 이동점 반환 (상대 현재 위치 제외)
export function getCandidateMoves(car, rivalPos) {
  const moves = [];
  const baseX = car.x + car.vx;
  const baseY = car.y + car.vy;

  for (let ay = -1; ay <= 1; ay++) {
    for (let ax = -1; ax <= 1; ax++) {
      const tx = baseX + ax;
      const ty = baseY + ay;
      if (tx < 0 || tx >= COLS || ty < 0 || ty >= ROWS) continue;
      if (rivalPos && tx === rivalPos.x && ty === rivalPos.y) continue;
      const seg = checkSegment(car.x, car.y, tx, ty);
      moves.push({
        x: tx,
        y: ty,
        vx: tx - car.x,
        vy: ty - car.y,
        crashed: seg.crashed,
        hit: seg.hit,
        restart: seg.restart,
      });
    }
  }
  return moves;
}

export function isFinishCrossed(car, nextX, nextY, progress) {
  const nextProgress = progress + angleDeltaCW(car.x, car.y, nextX, nextY);
  // 최소 반바퀴(PI) 이상 진행 후 상단 START_X 선을 왼쪽→오른쪽으로 통과 시 완주
  if (progress > Math.PI * 1.4 && car.x <= START_X && nextX >= START_X && nextY < CENTER.y) {
    return { finished: true, nextProgress, overshoot: nextX - START_X };
  }
  if (nextProgress >= Math.PI * 2 - 0.05 && nextY < CENTER.y && nextX >= START_X) {
    return { finished: true, nextProgress, overshoot: nextX - START_X };
  }
  return { finished: false, nextProgress, overshoot: 0 };
}

export function chooseAiMove(car, rivalPos, difficulty = 'normal') {
  const moves = getCandidateMoves(car, rivalPos);
  if (moves.length === 0) return null;

  const safe = moves.filter((m) => !m.crashed);
  if (difficulty === 'easy') {
    const pool = safe.length > 0 && Math.random() < 0.72 ? safe : moves;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  let best = moves[0];
  let bestScore = -Infinity;

  for (const m of moves) {
    let score = 0;
    if (m.crashed) {
      score -= 1000;
    } else {
      const fin = isFinishCrossed(car, m.x, m.y, car.progress);
      if (fin.finished) score += 5000 + fin.overshoot * 10;

      const dAngle = angleDeltaCW(car.x, car.y, m.x, m.y);
      score += dAngle * 140;

      // 다음 턴 안전성 평가 (어려움 강화)
      const simCar = { x: m.x, y: m.y, vx: m.vx, vy: m.vy };
      const nextSafe = getCandidateMoves(simCar, rivalPos).filter((nm) => !nm.crashed).length;
      if (nextSafe === 0) score -= 450;
      else score += nextSafe * (difficulty === 'hard' ? 6 : 2.5);

      const speed = Math.hypot(m.vx, m.vy);
      if (difficulty === 'hard' && speed > 4.2 && nextSafe <= 2) score -= 45;
      score += difficulty === 'normal' ? (Math.random() - 0.5) * 14 : (Math.random() - 0.5) * 2;
    }

    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }

  return best;
}
