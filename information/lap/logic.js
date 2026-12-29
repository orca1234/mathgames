/**
 * LAP (6x6 영역 추리) 규칙 및 지도 생성 모듈
 * 4개 영역(I=1 노랑, II=2 빨강, III=3 보라, IV=4 파랑), 각 정확히 9칸 연결
 */

export const SIZE = 6;
export const COLS_LABEL = ['A', 'B', 'C', 'D', 'E', 'F'];
export const REGION_META = {
  1: { code: 'I', name: 'I 노랑', fill: '#fef08a', stroke: '#ca8a04', text: '#854d0e' },
  2: { code: 'II', name: 'II 빨강', fill: '#fecaca', stroke: '#dc2626', text: '#991b1b' },
  3: { code: 'III', name: 'III 보라', fill: '#ddd6fe', stroke: '#7c3aed', text: '#5b21b6' },
  4: { code: 'IV', name: 'IV 파랑', fill: '#bae6fd', stroke: '#0284c7', text: '#0c4a6e' },
};

const BASE_MAPS = [
  [
    [1, 1, 1, 1, 1, 2],
    [1, 3, 3, 3, 1, 2],
    [1, 3, 3, 3, 1, 2],
    [3, 3, 3, 4, 2, 2],
    [4, 4, 4, 4, 2, 2],
    [4, 4, 4, 4, 2, 2],
  ],
  [
    [3, 1, 1, 1, 1, 2],
    [3, 3, 1, 1, 1, 2],
    [3, 3, 3, 1, 1, 2],
    [3, 3, 3, 2, 2, 2],
    [4, 4, 4, 4, 2, 2],
    [4, 4, 4, 4, 4, 2],
  ],
  [
    [2, 2, 2, 2, 1, 1],
    [2, 2, 1, 1, 1, 1],
    [2, 2, 2, 1, 1, 1],
    [3, 3, 3, 4, 4, 4],
    [3, 3, 3, 4, 4, 4],
    [3, 3, 3, 4, 4, 4],
  ],
];

function rotate90(map) {
  const out = Array.from({ length: SIZE }, () => new Array(SIZE).fill(0));
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      out[c][SIZE - 1 - r] = map[r][c];
    }
  }
  return out;
}

function flipH(map) {
  return map.map((row) => row.slice().reverse());
}

export function generateSecretMap() {
  let map = BASE_MAPS[Math.floor(Math.random() * BASE_MAPS.length)].map((r) => r.slice());
  const rots = Math.floor(Math.random() * 4);
  for (let i = 0; i < rots; i++) map = rotate90(map);
  if (Math.random() < 0.5) map = flipH(map);

  // 영역 번호 1~4 무작위 치환
  const perm = [1, 2, 3, 4];
  for (let i = perm.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  return map.map((row) => row.map((v) => perm[v - 1]));
}

// 최소 2x2 직사각형 내 영역별 칸 수 집계 (정확한 위치 비공개)
export function queryRectangle(secretMap, r1, c1, r2, c2) {
  const minR = Math.min(r1, r2);
  const maxR = Math.max(r1, r2);
  const minC = Math.min(c1, c2);
  const maxC = Math.max(c1, c2);
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };

  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const reg = secretMap[r][c];
      counts[reg] += 1;
    }
  }

  return {
    minR, maxR, minC, maxC,
    label: `${COLS_LABEL[minC]}${minR + 1}–${COLS_LABEL[maxC]}${maxR + 1}`,
    counts,
  };
}

export function isGuessComplete(guessMap) {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (!guessMap[r][c]) return false;
    }
  }
  return true;
}

export function compareMaps(secretMap, guessMap) {
  let wrong = 0;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (secretMap[r][c] !== guessMap[r][c]) wrong++;
    }
  }
  return { exact: wrong === 0, wrong };
}

export function verifyRegionCountsAndConnectivity(map) {
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (let reg = 1; reg <= 4; reg++) {
    const cells = [];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (map[r][c] === reg) cells.push([r, c]);
      }
    }
    if (cells.length !== 9) return false;
    const seen = new Set([`${cells[0][0]},${cells[0][1]}`]);
    const queue = [cells[0]];
    while (queue.length > 0) {
      const [cr, cc] = queue.shift();
      for (const [dr, dc] of dirs) {
        const nr = cr + dr;
        const nc = cc + dc;
        const key = `${nr},${nc}`;
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && map[nr][nc] === reg && !seen.has(key)) {
          seen.add(key);
          queue.push([nr, nc]);
        }
      }
    }
    if (seen.size !== 9) return false;
  }
  return true;
}
