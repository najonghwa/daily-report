# daily-report — 6공장 데일리 리포트

현장 '6공장 Daily Report'(제품별 생산·수율·재고·원단위 · 1-2) Batch 진행 현황 · 제품별 배치 시트 · 연간 생산 실적 · 폐수/Utility 표)를
여러 제품을 한 화면에서 보고 적는 화면과, 그 값을 현장 엑셀 양식 그대로 내려받는 엑셀 내보내기(머리줄 '엑셀' 단추).
데일리 리포트는 CpHf 대시보드 서버 위에서 돈다 — 이 저장소에는 그 서버 · 예시 자료 · 빌드된 화면이 함께 들어 있고,
`sh run.sh` 로 켜면 데일리 리포트 화면만 보인다(첫 화면 = 데일리 리포트 · 실제 이름으로 시작).

## 켜기 — 리눅스(AWS)

```bash
git clone https://github.com/najonghwa/daily-report.git
cd daily-report
sh run.sh
```

- 데일리 리포트 `http://localhost:8002/` — 메뉴 넷(종합 현황 · 배치 진행 현황 · 제품별 실적 · 폐수·유틸리티) · 머리줄 '엑셀'
- 처음 한 번 numpy · pandas · scipy · scikit-learn 을 깐다(simpy · openpyxl 은 저장소에 들어 있다)
- 다른 포트 `PORT=8090 sh run.sh` · 끄기 `Ctrl+C`
- 윈도우: `pip install -r requirements.txt` 뒤 `set FP_HOME=plant` · `python app_server.py`

## 새 판 받기

```bash
cd daily-report && git fetch && git reset --hard origin/main
```

켜 둔 서버는 끄고 받은 뒤 다시 켠다. 예시 자료 파일(*.json)은 서버가 고쳐 쓰므로 `git pull` 대신 위 줄로 받는다 —
배치 진행 현황에 적은 칸(`data/cphf.db`)은 저장소 밖이라 그대로 남는다.

## 자료

- 전부 예시 자료다 — CpHf 생산 · 배치는 예시 스케줄(`plan_actual.json`), 정제품 B·C · 재고 품목 D~H · 폐수/유틸리티도 예시 값.
  사내 실적(MES)은 사내망에서만 읽힌다.
- 저장소(`data/cphf.db`)는 처음 켤 때 빈 것으로 생긴다.
- 실제 이름으로 시작한다 — 머리줄 단추로 일반 이름(마스킹)과 바꾼다.

## 파일

| 파일 | 무엇 |
|---|---|
| `app_server.py` 외 `*.py` | CpHf 대시보드 서버와 계산 모듈 — 데일리 리포트 자료는 `plant.py`, 엑셀은 `plant_xlsx.py` |
| `fp-web/dist` | 빌드된 화면(서버가 그대로 낸다) |
| `fp-web/src` 등 | 화면 원본 — 고치면 `cd fp-web && npm install && npm run build`. 데일리 리포트는 `plant.html` · `src/plant/` |
| `data/` · `canister_data/` · `*.json` | 예시 자료 |
| `simpy/` · `openpyxl/` · `et_xmlfile/` | 함께 싣는 파이썬 라이브러리 |
| `docs/연결.md` · `docs/화면.md` | 데일리 리포트가 서버 · 화면 빌드에 붙은 자리 · 화면 기준 |
| `run.sh` · `sync.py` | 켜기 · 원본(cphf_project)에서 다시 채우기 |

## 규칙

- 수율 = 생산량(제품B 재생품까지 다 포함) ÷ 이론 생산량(HfCl4 ÷ 320.3 × 375.8). 원단위는 원료를 넣은 배치만.
- 배치 진행 현황은 사람이 적는 빈칸이다 — 설비 태그 · 구간 값을 아직 못 받아 일일 보고 양식의 표로 적는다.
- 엑셀 칸 폭은 보드맨이 적는 값(진행 현황 배치 둘 · 시작~종료 · 두 줄 진행 사항 · 작성자 · 계기 값)이 줄이지 않고 다 들어가는 폭이다.
