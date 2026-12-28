# 퍼즐 게임 (Puzzle Collection)

정적 웹 배포용 퍼즐 게임 모음. 루트 접속 시 게임 선택 화면 표시.

## 폴더 구조
- `index.html`: 게임 선택 메인 화면
- `style.css`: 모눈종이 라이트 허브 스타일
- `dandelion/`: 민들레 게임 (5x5 초원, 순수 원형 8선 바람 휠, 플레이어 vs AI 3단계, 규칙 보기 탭)
- `dotsandboxes/`: 점과 상자 (6x6 점 기본, 플레이어 B vs AI O, AI 3단계, 규칙 보기 탭)
- `sequencium/`: 수연 (6x6 기본 / 7x7 중앙 막힘 / 8x8, 빨강 vs 갈색, AI 3단계, 규칙 보기 탭)
- `prophecies/`: 예언 (4x5 행·열 숫자 개수 예언, 자동 X, 한 줄씩 점수 집계 연출, AI 3단계)
- `tictactoe/`: 틱택토 (N x N 숫자 입력 + 궁극 틱택토 3x3 81칸 자유 배치, AI 3단계)
- `grapes/`: 포도송이 (약 50알 랜덤 송이, 파랑 vs 초록, AI 3단계)
- `neutron/`: 중성자 (5x5 보드, 노란 원판 vs 회색 클립, 파란 중성자, AI 3단계)
- `orderchaos/`: 질서와 혼돈 (6x6 자유 X/O, 질서 초록 vs 혼돈 분홍, AI 3단계)
- `blackhole/`: 블랙홀 (21칸 피라미드, 1~10 순차 배치, 인접 파괴, AI 3단계)
- `teeko/`: 티코 (5x5 판, 파랑 단추 vs 분홍 클립, 직선 4목 / 정사각형 승리, AI 3단계)
- `chopsticks/`: 젓가락 (손 모양 SVG 0~4, 탭/나누기, 합 5 아웃 / 5 초과 합-5, AI 3단계)
- `neighbors/`: 이웃 (5x5 동시 배치, 1~10 주사위 25회, 행·열 순차 점수 집계, AI 3단계)

## 실행 방법
로컬 웹 서버로 `puzzlegame/` 폴더를 열어 실행.

```bash
python -m http.server 8000
```
