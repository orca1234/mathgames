# 퍼즐 게임 (Puzzle Collection)

정적 웹 배포용 퍼즐 게임 모음. 루트 접속 시 게임 선택 화면 표시.

## 폴더 구조
- `index.html`: 게임 선택 메인 화면
- `style.css`: 모눈종이 라이트 허브 스타일
- `dandelion/`: 민들레 게임 (5x5 초원, 순수 원형 8선 바람 휠, 플레이어 vs AI 3단계, 규칙 보기 탭)
- `dotsandboxes/`: 점과 상자 (6x6 점 기본, 플레이어 B vs AI O, AI 3단계, 규칙 보기 탭)
- `sequencium/`: 수연 (6x6 기본 / 7x7 중앙 막힘 / 8x8, 빨강 vs 갈색, AI 3단계, 규칙 보기 탭)
- `prophecies/`: 예언 (4x5 행·열 숫자 개수 예언, 자동 X, 한 줄씩 점수 집계 연출, AI 3단계)

## 실행 방법
로컬 웹 서버로 `puzzlegame/` 폴더를 열어 실행.

```bash
python -m http.server 8000
```
