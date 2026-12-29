/**
 * 배틀쉽(Battleship - Salvo) 규칙 및 AI 모듈
 * 판: 10x10, 함선 5척 (길이 2, 3, 3, 4, 5), 매 턴 3발 일제 사격(명중 수만 공개)
 */

export const SIZE = 10;
export const SALVO_SIZE = 3;
export const SHIP_LENGTHS = [5, 4, 3, 3, 2];
export const COLS_LABEL = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

export function createRandomFleet() {
  const occupied = new Set();
  const ships = [];

  for (let i = 0; i < SHIP_LENGTHS.length; i++) {
    const len = SHIP_LENGTHS[i];
    let placed = false;
    for (let attempt = 0; attempt < 500; attempt++) {
      const horizontal = Math.random() < 0.5;
      const r = Math.floor(Math.random() * (horizontal ? SIZE : SIZE - len + 1));
      const c = Math.floor(Math.random() * (horizontal ? SIZE - len + 1 : SIZE));
      const cells = [];
      let clash = false;
      for (let k = 0; k < len; k++) {
        const cr = horizontal ? r : r + k;
        const cc = horizontal ? c + k : c;
        const key = `${cr},${cc}`;
        if (occupied.has(key)) {
          clash = true;
          break;
        }
        cells.push({ r: cr, c: cc, key });
      }
      if (!clash) {
        for (const cell of cells) occupied.add(cell.key);
        ships.push({ id: i, length: len, cells, sunk: false });
        placed = true;
        break;
      }
    }
    if (!placed) return createRandomFleet();
  }

  return ships;
}

export function resolveSalvo(ships, firedSet, targets) {
  let hits = 0;
  const newlySunk = [];

  for (const t of targets) {
    firedSet.add(`${t.r},${t.c}`);
    for (const ship of ships) {
      if (ship.cells.some((c) => c.r === t.r && c.c === t.c)) {
        hits++;
        break;
      }
    }
  }

  for (const ship of ships) {
    if (ship.sunk) continue;
    if (ship.cells.every((c) => firedSet.has(c.key))) {
      ship.sunk = true;
      newlySunk.push(ship.length);
    }
  }

  return {
    hits,
    misses: targets.length - hits,
    newlySunk,
    allSunk: ships.every((s) => s.sunk),
  };
}

export function chooseAiSalvo(aiFiredSet, aiLog, difficulty = 'normal') {
  const available = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const key = `${r},${c}`;
      if (!aiFiredSet.has(key)) available.push({ r, c, key });
    }
  }

  const count = Math.min(SALVO_SIZE, available.length);
  if (count === 0) return [];

  if (difficulty === 'easy') {
    const pool = available.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, count);
  }

  // 이전 명중이 나온 사격 주변 칸에 가중치 부여
  const heat = new Map();
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const entry of aiLog) {
    if (entry.hits <= 0) continue;
    const w = entry.hits * (difficulty === 'hard' ? 2.5 : 1.2);
    for (const t of entry.targets) {
      for (const [dr, dc] of dirs) {
        const key = `${t.r + dr},${t.c + dc}`;
        heat.set(key, (heat.get(key) || 0) + w);
      }
    }
  }

  const scored = available.map((cell) => ({
    cell,
    score: (heat.get(cell.key) || 0) +
      ((cell.r + cell.c) % 2 === 0 && difficulty === 'hard' ? 0.6 : 0) +
      Math.random() * (difficulty === 'hard' ? 0.8 : 2.2),
  }));
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, count).map((s) => s.cell);
}
