# daily-report — 6공장 데일리 리포트

현장 '6공장 Daily Report'(제품별 생산·수율·재고·원단위 · 1-2) Batch 진행 현황 · 제품별 배치 시트 · 연간 생산 실적 · 폐수/Utility 표)를
여러 제품을 한 화면에서 보는 대시보드로 옮긴 것과, 그 값을 현장 엑셀 양식 그대로 내려받는 엑셀 내보내기.

**이 저장소는 비공개로 둔다** — 제품 이름 · 설비 태그 · 계기 태그가 들어 있다.

## 어디서 도나

CpHf 대시보드 서버(`cphf_project/app_server.py`)가 이 화면과 자료를 함께 낸다 — 혼자 도는 서버는 없다(나중에 CpHf 화면의 탭으로 합친다).
원본은 cphf_project 안에 있고 이 저장소는 그 사본이다 — `python sync.py` 로 다시 가져온다. 사내망에는 CpHf 반입본(cphf-bundle)에 실려 간다.

| 주소 | 무엇 |
|---|---|
| `/plant.html` | 화면 — 종합 현황 · 배치 진행 현황 · 제품별 실적 · 폐수·유틸리티 |
| `/api/plant` | 화면 자료 한 벌(`plant.py`) |
| `POST /api/plant/progress` | 배치 진행 현황 칸 저장 — 바뀐 칸만(저장소 문서 `plant_progress`) |
| `/api/plant/xlsx` | 현장 일일 보고 엑셀(`plant_xlsx.py`) — Daily Report · Utility · 생산실적 · 배치 시트 |

보는 주소: 로컬(예시 자료) `http://localhost:8002/plant.html` · 사내망 `http://localhost:8003/plant.html`.

## 파일

| 파일 | 무엇 |
|---|---|
| `plant.py` | 자료 — 제품 A(CpHf)는 CpHf 서버의 실적 막대 · 대시보드 집계에서, 정제품 B·C · 재고 품목 D~H · 폐수/유틸리티는 예시 값 |
| `plant_xlsx.py` | 엑셀 내보내기 — 현장 양식의 칸 배치 · 병합 · 색 · 숫자 형식 · 그래프. 비율 · 합 · 환산은 엑셀 수식, 글꼴 맑은 고딕 |
| `fp-web/plant.html` · `fp-web/src/plant/` | 화면(React) — `PlantApp.jsx` 메뉴 넷 · `charts.jsx` 그래프 · `plant.css` |
| `docs/연결.md` | CpHf 서버 · 화면 빌드에 붙인 자리(app_server.py · vite.config.js · api.js 에서 뽑은 줄) |
| `docs/화면.md` | 화면 기준 — 메뉴마다 무엇이 있나 · 수율 규칙 · 엑셀 칸 폭 기준 |
| `sync.py` | cphf_project 에서 위 파일을 다시 가져온다 |

## 규칙

- 수율 = 생산량(제품B 재생품까지 다 포함) ÷ 이론 생산량(HfCl4 ÷ 320.3 × 375.8). 원단위는 원료를 넣은 배치만.
- 배치 진행 현황은 사람이 적는 빈칸이다 — 설비 태그 · 구간 값을 아직 못 받아 탱크 그림 대신 일일 보고 양식의 표다.
- 마스킹이 켜져 있으면 화면 · 엑셀 글자를 CpHf 와 같은 용어표로 가린다(데일리 리포트 몫 용어는 `docs/연결.md`).
- 엑셀 칸 폭은 보드맨이 적는 값(진행 현황 배치 둘 · 시작~종료 · 두 줄 진행 사항 · 작성자 · 계기 값)이 줄이지 않고 다 들어가는 폭이다.
