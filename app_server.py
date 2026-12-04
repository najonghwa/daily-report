# -*- coding: utf-8 -*-
"""
════════════════════════════════════════════════════════════════════════
 이 파일이 하는 일 (도메인 담당자를 위한 안내)
════════════════════════════════════════════════════════════════════════
 이 파일은 "웹서버"다. 비유하면 식당 주방과 같다.
   · 브라우저(화면, React SPA) = 손님이 앉는 홀. 손님이 메뉴(버튼·탭)를 누르면
     주방(이 서버)에 "주문서"(HTTP 요청, 예: /api/plan_global)가 들어온다.
   · 이 파일의 do_GET / do_POST 안에 있는 각 elif 블록 하나하나가
     "이 주문서가 오면 이렇게 요리해서 내보낸다"는 조리법이다.
   · 요리 결과(숫자·표·그래프용 데이터)는 JSON이라는 글자 형식으로 포장해서
     다시 브라우저로 돌려준다. 브라우저는 그걸 받아 화면(그래프·표·캘린더)으로 그린다.

 ── 웹 서버가 도대체 어떻게 동작하는가 (파이썬을 처음 보는 분을 위한 5줄 요약) ──
  ① '서버'는 특별한 물건이 아니라 **계속 켜져서 기다리는 파이썬 프로그램**이다. 맨 아래 serve_forever()가
     "끌 때까지 계속 손님을 기다려라"는 뜻이고, 그동안 이 프로그램은 종료되지 않는다.
  ② 브라우저 주소창의 `http://localhost:8002` 에서 localhost = "이 컴퓨터 자신", 8002 = "그 컴퓨터의 8002번 창구".
     즉 인터넷에 나가는 게 아니라 내 PC 안에서 브라우저(손님)와 이 파이썬(주방)이 서로 이야기하는 것이다.
  ③ 브라우저가 주소를 부르는 것 = **요청(request)**, 서버가 돌려주는 글자 뭉치 = **응답(response)**.
     요청에는 주소(/api/history)와 조건(?from=20&to=50)이 들어 있고, 응답에는 JSON 글자가 담겨 나간다.
  ④ 요청이 하나 들어올 때마다 파이썬이 아래 Handler 클래스의 do_GET(읽기 요청)/do_POST(보내기 요청)를
     **자동으로 불러준다.** 우리가 직접 부르는 게 아니라, 이름을 do_GET으로 지어 두면 라이브러리가 부른다.
  ⑤ 그 안의 if/elif 줄이 "이 주소면 이 함수를 실행해 결과를 JSON으로 돌려준다"는 분기(라우팅)다.
     그래서 이 파일을 읽는 법 = "어떤 화면 동작이 어떤 elif로 들어오는지"를 따라가는 것이다.

 실행법:  python app_server.py  → 브라우저에서 http://localhost:8002

 전체 흐름 (4단계)
  ① 데이터 로드 — 서버가 켜질 때 더미 실적/계획(plan_actual.json), 각종 CSV(원재료·품질·캐니스터 등)를
     한 번 읽어 메모리(HISTORY 등 전역 변수)에 올려둔다. '오늘'은 매번 실제 현재 시각으로 재계산.
  ② API 라우팅 — 화면의 각 탭·버튼이 `/api/...` 주소로 요청을 보내면, 아래 Handler 클래스의
     do_GET(조회)/do_POST(계산·저장)가 해당 요청을 알맞은 함수로 연결하고, 결과를 JSON으로 반환한다.
     핵심은 `/api/plan_global` — "이번 달부터 연말까지, 어떤 배치를 언제 넣으면 판매계획을 맞추는가"를
     그 자리에서 시뮬레이션(simpy 엔진)으로 다시 계산한다(계획).
  ③ 정적파일 서빙 — 화면 자체(React로 미리 빌드된 fp-web/dist 폴더의 html/js/css)를 그대로 내려준다.
     즉 이 서버는 "화면 그림"과 "화면이 쓸 데이터" 둘 다 담당하는 1인 주방이다.

 참고
  · 달력(며칠이 몇 월인지)은 plan_actual.json의 메타데이터(start_date/ms/month_labels/today_h)로 정해지고,
    서버가 켜질 때마다 '오늘'을 실제 컴퓨터 시각으로 다시 맞춘다.
  · Event(설비 정비·사용불가 구간)는 화면에서 드래그로 지정하면 blk라는 값으로 서버에 전달되고,
    시뮬레이션이 그 구간을 피해서 계획한다.
  · 파이썬 의존성: simpy(폴더에 동봉돼 있어 별도 설치 불필요) · (선택) sklearn/scipy(데이터분석 탭에서만 필요).
    그 외에는 파이썬 표준 기능만 사용 — 인터넷이 없는 환경에도 그대로 옮겨 실행할 수 있다.
"""
# ════════ [1] 임포트 · 기본 설정 ════════
# 파이썬 표준 기능(json 변환, 파일/시각 계산, 정규식 등)과, HTTP 서버를 만들 때 쓰는
# BaseHTTPRequestHandler(손님 주문을 받는 창구 직원 역할) · ThreadingHTTPServer(여러 손님을
# 동시에 받을 수 있게 해주는 다중창구)를 불러온다.
import json, os, sys, datetime, math, re, csv, io
import threading
from statistics import mean
from urllib.parse import urlparse, parse_qs
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

os.chdir(os.path.dirname(os.path.abspath(__file__)))   # 어느 위치에서 실행해도 데이터 찾게
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# ── 같은 폴더의 다른 파이썬 파일(모듈)들을 불러온다. 각각 "이 데이터/계산은 내가 전담"하는 담당자다 ──
import engine_v2 as E          # 공정 시뮬레이션 엔진(simpy) — 배치가 설비를 거쳐가는 것을 실제로 흉내내는 두뇌
import plan_simpy as R       # "오늘 스냅샷에서 계획" — 이월 배치+신규 배치를 오늘부터 다시 짬
import align_metrics as A      # 달력(날짜) 계산 전용(월 경계·라벨)
import safe_io                  # 모든 파일 저장은 임시파일+원자 교체로(동기화 폴더 잠금에서 원본 보호)
import warehouse as WH         # 원재료 창고관리(스케줄 연동 재고)
import canister as CAN         # 캐니스터(리워크) CSV 데이터
import workpermit as WP        # 금일 안전작업허가(CSV)
import staff as STAFF          # 근무 인원 명부(CSV)
import store as ST             # 설정·사람이 적은 것의 저장소(SQLite 파일 하나)
import shift as SHIFT          # 교대조 근무표(4조 2교대) — 날짜별 주간·야간 조
import pqc as PQC              # PQC 공정품질 분석 데이터(더미)
import iqc as IQC              # 원재료 수입검사(IQC — CV-10 GC-FID · MX-40 ICP-MS)
import process as PROC
import stepdata as SD          # 공정 데이터(배치·구간별 실측 집계)         # 공정 조건(스텝별 시간·온도·유량 SPC) — 세부공정 그래프 근거(CSV)
import product as PRODUCT      # 제품(완제품) 재고관리(CSV)
import bom as BOM              # 배치별 원재료 투입(BOM) 더미
import ship as SH              # 출하 탭 — 캔 시리얼 엑셀 읽기(출하·보관·유효기간)
import qcimport as QI          # 품질 데이터 — 현장 품질 엑셀(PQC·Rework·IQC 시트) 읽기
import plant as PLANT          # 6공장 통합 현황(plant.html) — 여러 제품의 생산·배치 기록·재고·공정 현황·폐수/유틸리티
import plant_xlsx as PLANT_X   # 6공장 통합 현황 → 현장 일일 보고 엑셀 양식(/api/plant/xlsx)
# 데이터 분석(랜덤포레스트·선형 계수·t검정 — sklearn 필요)과 그 밑감(analysis_real — 대시보드가 든 자료로 배치당 한 줄 넓은 표).
#   못 불러와도 서버는 그대로 돌고 데이터분석 탭만 꺼진다(ANALYSIS=None 이면 /api/analysis* 가 까닭만 돌려준다).
#   깔려 있어도 못 불러오는 때가 있다 — 윈도우 '스마트 앱 컨트롤'이 서명 없는 sklearn 파일(.pyd)을 평판 조회가 늦으면 막는다.
#   그래서 꺼진 채면 분석 요청이 올 때 다시 불러 보고(1분에 한 번 — _analysis_ready), 화면에는 진짜 까닭을 적는다.
ANALYSIS = AR = None
ANALYSIS_WHY = "scikit-learn 미설치"
_analysis_tried = 0.0


def _load_analysis():
    global ANALYSIS, AR, ANALYSIS_WHY, _analysis_tried
    import time as _t
    _analysis_tried = _t.time()
    try:
        import analysis as _an
        import analysis_real as _ar
    except Exception as e:
        _miss = isinstance(e, ModuleNotFoundError) and (e.name or "").split(".")[0] in ("sklearn", "scipy")
        ANALYSIS_WHY = "scikit-learn 미설치" if _miss else "분석 모듈 불러오기 실패 — " + str(e).splitlines()[0][:120]
        print("[analysis] 비활성:", e)
        return False
    ANALYSIS, AR = _an, _ar
    return True


def _build_wide():
    """데이터 분석의 넓은 표 — 화면 자료(HISTORY)를 다 만든 뒤 배치당 한 줄로. 분석 모듈이 꺼져 있으면 건너뛴다."""
    if ANALYSIS is None or AR is None:
        return
    try:
        ANALYSIS.set_wide(*AR.build_wide(_wide_src()))
    except Exception as _we:
        print("[analysis] 넓은 표 실패:", _we)
        ANALYSIS.set_wide(None, None)


def _analysis_ready():
    """분석 요청마다 — 꺼져 있으면 1분에 한 번 다시 불러 보고, 살아나면 넓은 표부터 만든다."""
    if ANALYSIS is not None:
        return True
    import time as _t
    if _t.time() - _analysis_tried < 60 or not _load_analysis():
        return False
    _build_wide()
    return True


_load_analysis()
# 예시 값을 감추나 — 사내 실적(FP_SRC 로 다른 원본)이면 늘, 예시 원본이면 FP_EMPTY=1 일 때만.
#   현장: "더미 값 때문에 실제 값을 넣은 내부망에서 어떤 게 더미고 실제인지 헷갈린다 — 전체적으로". 표시만 다르게 하는 것으로는 부족했다.
_HIDE_DEMO = ((os.environ.get("FP_EMPTY") or "").lower() in ("1", "true", "yes", "on")
              or (os.environ.get("FP_SRC") or "plan_actual.json") != "plan_actual.json")
# 데이터 분석 탭은 사내 실적에서도 켜진다 — 넓은 표가 예시 데이터셋이 아니라 **그 PC 에 든 자료**(실적·품질 엑셀·투입 기록·생산량)로 만들어지므로(reload_data 끝).


# 배치 이름 → (산출량 kg, 종류코드) 판별은 계획 엔진과 같은 함수를 쓴다 —
#   여기에 한 벌 더 두면 산출량 설정을 바꿨을 때 계획과 집계가 서로 다른 kg으로 돌게 된다.
yield_of = R.yield_of


# 재공(WIP) 계산은 계획 엔진과 같은 정의를 쓴다 — 두 계획 경로가 서로 다른 잣대로 재면
#   '이 안이 더 낫다'는 판단 자체가 갈린다.
avg_wip = R.avg_wip


PORT = int(os.environ.get("PORT", 8002))   # 배포 환경(Render 등)은 PORT를 환경변수로 준다
# 데일리 리포트만 쓰는 판(FP_HOME=plant — daily-report 저장소의 run.sh) — 첫 화면이 6공장 통합 현황(plant.html)이고,
#   그 화면의 'CpHf 대시보드' 바로가기를 숨기고, 마스킹은 실제 이름으로 시작한다(고르면 그 값이 남는다)
PLANT_HOME = (os.environ.get("FP_HOME") or "").strip().lower() in ("plant", "plant.html")


def _unprefix(path):
    """앞에 붙은 프록시 경로를 걷어 낸다 — 공유 주소(…/apps/8088/)로 열면 그 앞경로까지 그대로 들어온다.
       창구(/api/) · 화면 파일(/assets/)이 주소 가운데 있으면 그 앞을 버린다(? 뒤 조건값은 안 본다). 처음부터 그 자리면 그대로."""
    q = path.find("?")
    head = path if q < 0 else path[:q]
    for key in ("/api/", "/assets/"):
        i = head.find(key)
        if i > 0:
            return path[i:]
    return path
# 아래 이름들은 **저장소(store.py) 안의 문서 이름**이다. 예전에는 같은 이름의 JSON 파일이었고
#   store.migrate() 가 그 파일들을 한 번 옮겨 온다. 옮긴 뒤로는 파일을 읽지 않는다 —
#   두 곳을 다 읽으면 화면에서 저장한 값과 파일 값이 갈라져 어느 쪽이 진짜인지 흐려진다.
SALES_DOC = "sales_plan"     # 월별 판매계획(kg) — 앞으로 팔 양
SOLD_DOC  = "sales_actual"   # 월별 판매실적(kg) — 이미 판 양(일자별 표가 있으면 그것이 이긴다)
YLD_DOC   = "yield_target"   # 연도별 목표 수율(%) — {"2026": 92}
BPROD_DOC = "batch_prod"     # 배치별 제품 생산량(kg) — {"26#28": 330} · 수율의 분자
DAILY_DOC = "prod_daily"     # 일자별 생산·출하 실적 — {"2026-09-03": {"p": 300, "s": 20}} · 연말 이월은 "_carry"
CFGO_DOC  = "cfg_override"   # 공정 조건 변경분 — 브라우저가 아니라 서버에 남긴다(PC를 바꿔도 유지)
# 실적·계획 데이터 원본. 기본은 더미(gen_dummy.py가 만듦)이고,
#   FP_SRC 로 다른 파일을 가리킬 수 있다 — 사내망에서 MES 실적을 띄울 때 쓴다.
#   더미를 덮어쓰지 않고 나란히 두기 위해서다(시연 자료가 더미 위에 있다).
SRC = os.environ.get("FP_SRC") or "plan_actual.json"
PROD_PLAN_DOC = "prod_plan"  # 월별 생산목표(kg) — 달성률의 분모
EXCL_DOC = "batch_exclude"   # 사람이 화면에서 뺀 배치 — 기록이 잘못 남은 것을 계산에서 제외한다
RENM_DOC = "batch_rename"    # 배치번호 정정 — 설비가 잘못 찍었거나 아예 안 찍은 것에 바른 번호를 준다
DOUBT_DOC = "batch_doubt"    # 판단 필요(겹치는 두 기록 · 같은 번호가 두 번) 중 사람이 '둘 다 진짜'로 본 쌍 — {"ok": [쌍 열쇠, …]}. 한쪽만 고른 것은 batch_exclude 의 steps 로 간다
OVERLAP_MIN_H = float(os.environ.get("MES_OVERLAP_MIN") or 30) / 60.0   # 이보다 짧은 겹침은 겹침이 아니다 — 수집기 mes_pull.OVERLAP_MIN 과 같은 값(분)
# 예시 데이터를 감춘다 — **사내 실적이면 늘**(위 _HIDE_DEMO), 예시 원본이면 FP_EMPTY=1 일 때. **예시값이 실측으로 보이면 안 된다** —
#   화면에 숫자가 차 있으면 그것이 채워야 할 자리인지 이미 받은 값인지 구분할 방법이 없다.
#   감추는 것은 **원천이 연결 안 된 자리**(_real_sources 가 거짓)뿐이다 — 사람이 적은 값·실제 기록은 그대로 둔다.
#   지우는 것이 아니라 감추는 것이다: 예시 파일은 그대로 두고 시연(기본 포트)은 지금처럼 돈다.
EMPTY = _HIDE_DEMO
DIST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fp-web", "dist")  # React 빌드 산출물(화면 그 자체)
# 정적파일을 내려줄 때 "이 확장자는 이런 형식"이라고 브라우저에 알려주는 표(Content-Type). 없으면 파일이 깨져 보임.
_MIME = {".html": "text/html", ".js": "application/javascript", ".css": "text/css",
         ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png",
         ".ico": "image/x-icon", ".woff2": "font/woff2", ".webp": "image/webp"}

# ── 설정창(⚙)에서 사용자가 바꿀 수 있는 엔진 조건(현재 더미값=engine_v2.DEFAULT) ──
# 화면 '설정' 모달의 입력칸 목록. (엔진의 파라미터 키, 화면에 보일 한글 라벨, 단위) 3개씩 짝지어 놓은 것.
# 예: R1=1차합성 소요시간(h), YIELD_PROD=FP 한 배치당 산출량(kg). 사용자가 값을 바꾸면 그 값으로 재시뮬레이션.
# 설정 화면에서 사람이 고치는 값 — (키, 이름, 단위, 묶음).
#   **묶음까지 여기서 정한다.** 열여덟 칸을 한 벌로 늘어놓으면 무엇이 무엇과 관련된 값인지
#   화면만 봐서는 알 수 없고, 화면 쪽에서 따로 묶으면 값을 하나 더할 때 한쪽만 고쳐져
#   새 값이 아무 묶음에도 안 들어가 맨 끝에 홀로 남는다.
EDIT_CFG = [
    ('R1', '1차합성(Step1+2)', 'h', '배치타임'), ('R2', '2차합성(Step3)', 'h', '배치타임'),
    ('FILTER', '필터', 'h', '배치타임'), ('DRYER', '용매제거', 'h', '배치타임'),
    ('PRE', 'Pre 정제', 'h', '배치타임'),
    ('D1', '1차정제', 'h', '배치타임'), ('D2', '2차정제', 'h', '배치타임'), ('D3', '3차정제', 'h', '배치타임'),
    ('FILL', '충진', 'h', '배치타임'),
    ('YIELD_PROD', 'FP 산출무게', 'kg', '산출량'),
    ('YIELD_B', '제품B 산출무게', 'kg', '산출량'),
    ('PRE_B', '제품B Pre 정제', 'h', '제품B(부산물 재활용)'),
    ('B_TRIGGER', '제품B 트리거', 'kg', '제품B(부산물 재활용)'),
    # 발생량은 한 값이다(전엔 최소·최대 두 칸이었다 — 현장 결정: 정제 1차수당 30kg).
    #   탱크 시작 잔량은 적는 칸이 아니라 **설비가 잰 값**(T-H055)이라 여기 없다 — cfg_spec 이 읽기 전용 행으로 낸다.
    ('B_KG', '제품B 발생량(정제 1차수당)', 'kg', '제품B(부산물 재활용)'),
    ('AB_MIN_TERM', 'A/B 최소 텀', 'h', 'A·B 라인 텀'),
    ('AB_GAP', 'A/B 라인 텀(0=자동)', 'h', 'A·B 라인 텀'),
]
CFG_KEYS = {c[0] for c in EDIT_CFG}

# ── 데이터/달력/대시보드/비교 = reload_data()에서 일괄 로드(더미 새로고침 시 재호출). 아래는 자리표시(빈 값) ──
# 이 전역 변수들은 서버가 켜질 때(맨 아래 reload_data() 호출)와, 화면에서 '더미 재생성'을 누를 때 다시 채워진다.
# 파일 곳곳의 함수들이 이 변수들(d=원본 데이터, today=오늘 시각(시간 단위), cfg=현재 공정 설정 등)을 그대로 참조한다.
# 아래 이름들은 파일 전체에서 계속 나온다:
#   d          = plan_actual.json에서 읽은 원본 데이터 전체(실적·계획 블록, 달력 메타, 판매계획 등)
#   today      = '지금'이 시뮬 시작일(start_date)로부터 몇 시간째인지(시간 단위 숫자). 화면 빨간 현재선의 기준.
#   cfg        = 현재 적용 중인 공정 조건 묶음(각 스텝 소요시간·배치 산출량 등)
#   ADOPT_H    = 이 도구를 도입(채택)한 시점이 몇 시간째인지
#   CUR        = 지금이 몇 번째 달인지(0=1월). MON0/MON1 = 그 달의 시작·끝 시각, CUR_LABEL = '7월' 같은 표시용 이름
#   hist_actual= 이미 지나간 실적 블록(설비 점유 기록)들 = 화면 간트차트의 '실적' 막대
#   oct_first  = 이번 달에 '오늘까지' 이미 충진 완료된 FP 생산량(kg)
#   cfg_spec   = 설정창(⚙)에 뿌릴 입력칸 목록(키·한글라벨·단위·현재값)
d = None; today = 0; cfg = None; ADOPT_H = 0
CUR = 0; MON0 = 0; MON1 = 0; CUR_LABEL = ""
hist_actual = []; oct_first = 0; cfg_spec = []
TANKS = None   # 탱크 실측·CUT 설정값(실데이터 모드에서만). reload_data가 채운다
HISTORY = {}  # /api/history 한 방으로 화면 초기 로딩에 필요한 대부분의 데이터를 담아 돌려주는 큰 바구니
HELD_NAMES = []   # 배치번호 규칙(1분 이상 유지된 마지막 값)으로 이름을 바꾼 기록 — _apply_held_names 가 채운다
ACT_ALL = []      # 빼기 **전** 실적 막대(유지값 규칙·정정·이름 통일을 거친 것) — 배치 정리 목록이 화면과 같은 이름·같은 빼기 열쇠로 서게(reload_data)
DOUBTS = []       # 판단 필요 쌍(겹치는 두 기록 · 같은 번호가 두 번) — reload_data 가 빼기 전 막대로 채운다(_doubt_pairs), 설정 › 배치 정리가 보여 준다

# ── 생산관리 대시보드 더미 데이터 (원단위·재고·수율) ──
# 배치 1개당 원재료 투입량은 재고를 깎는 쪽(warehouse)이 단일 출처다.
#   여기에 같은 표를 한 벌 더 두면 한쪽만 고쳤을 때 '원단위 그래프'와 '재고 차감'이 조용히 어긋난다.
RAW_PER_BATCH = WH.RAW_PER_BATCH
RAW_ORDER = list(RAW_PER_BATCH.keys())   # 화면 표·그래프에 나오는 순서
BATCH_KG = 250.0   # 설정을 아직 못 읽은 시점의 기본값. 실제 계산은 _batch_kg()로 지금 설정을 따른다


def _batch_kg():
    """지금 설정의 일반 배치 산출량(kg). 원단위(제품 1kg당 원재료 kg)의 분모다.
       250을 박아 두면 산출량이 다른 공장에서 원단위 그래프가 통째로 틀어진다."""
    try:
        return float(cfg["YIELD_PROD"])
    except (TypeError, KeyError, ValueError):
        return BATCH_KG   # 아직 설정을 안 읽었으면(기동 직후) 기본값


def _sd(n):
    """숫자 n을 받아 0~1 사이의 '항상 똑같이 재현되는 가짜 난수'를 돌려준다(진짜 랜덤이 아니라
       sin 함수로 흔든 값). 같은 n을 넣으면 언제나 같은 결과 → 배치#번호별 수율·원단위 등
       더미 수치가 서버를 새로 켜도 매번 똑같이 나오게 하는 용도(더미데이터는 자유지만 재현성은 유지)."""
    x = math.sin(n * 97.13) * 10000.0
    return x - math.floor(x)


# ════════ [2] 대시보드 데이터 빌드 ════════
# 아래 함수들은 원본 데이터(d, 배치 스케줄)를 화면(생산관리 탭)이 바로 그릴 수 있는
# "월별/일별 집계표" 형태로 가공한다. 실제 공식(수율·원단위)은 배치번호에서 결정론적으로 파생시켜
# 배치 리포트(개별 배치 상세보기)와 숫자가 항상 일치한다.
def _load_month_map(name):
    """{열쇠: 숫자} 모양의 문서를 그대로 읽는다(공정 조건처럼 열쇠가 달이 아닌 것도 쓴다).
       **달별 문서(생산·판매계획·판매실적)는 이것이 아니라 `month_doc` 으로 읽는다** —
       거기는 열쇠가 날짜라 달 번호로 풀어야 한다."""
    try:
        return {str(k): float(v) for k, v in (ST.doc(name) or {}).items()}
    except (AttributeError, TypeError, ValueError):
        return {}


def _plan_kg(v, default=0.0):
    """월 목표(kg) 한 칸을 숫자로 바꾼다. prod_plan.json은 사람이 직접 열어 고칠 수 있는 파일이라
       "1500.5"(글자로 적힌 소수)·빈 값·음수가 들어올 수 있다. 그대로 int()에 넣으면 예외가 나
       계획 시뮬·화면 데이터가 통째로 못 뜬다 — 목표 한 칸 때문에 서버가 멈추는 것은 과하다.
       음수도 default로 되돌린다: 목표가 음수면 달성률이 음수로 나와 화면이 뒤집힌다."""
    try:
        f = float(v)
    except (TypeError, ValueError):   # None·빈 글자·숫자가 아닌 글자
        return default
    if f != f or f in (float('inf'), float('-inf')) or f < 0:   # f != f 는 NaN(숫자 아님) 판정
        return default
    return f


def _achieve(got, tgt):
    """달성률(%). 부족이 1kg이라도 있으면 99를 넘기지 않는다 — 100%는 부족 0일 때만 나오는 값이다.
       그냥 반올림하면 0.5% 미만 부족(예: 목표 2315에 계획 2310)이 100%로 올라가는데,
       부족 금지가 1순위인 계획에서 실부족이 '달성'으로 보이면 볼 사람이 볼 이유가 없어진다."""
    if tgt <= 0:                       # 목표가 없는 달은 견줄 대상이 없다
        return 0
    a = round(100 * got / tgt)
    return min(a, 99) if got < tgt else a


def load_sales_plan():
    """월별 판매계획(kg) — 앞으로 팔 양. 생산계획(prod_plan)이 '얼마나 만드나'라면 이건 '얼마나 나가나'다."""
    return month_doc(SALES_DOC)[0]


def load_sales_actual():
    """월별 판매실적(kg) — 이미 판 양. 과거 달의 제품 재고는 계획이 아니라 이 값으로 움직인다.

       **일자별 표에 적힌 출하가 있으면 그 달은 그것을 쓴다.** 두 자리에 같은 뜻의 값이 있으면
       어느 쪽이 진짜인지 흐려지는데, 사람이 날짜까지 적어 둔 쪽이 더 자세하다.
       일자별에 아무것도 없는 달만 예전 월별 입력값으로 떨어진다."""
    out = month_doc(SOLD_DOC, fill=False)[0]   # 실적은 다른 해 값을 깔지 않는다 — 없는 달은 없는 것
    rows, _ = load_daily_doc()
    # 출하 엑셀의 캔 출하 합이 자동값이다 — 사람이 적은 날은 그 값, 안 적은 날은 캔 합(생산 칸의 충진 자동값과 같은 규칙)
    eff = dict(ship_by_day())
    for k, cell in rows.items():
        if cell.get("s") is not None:
            eff[k] = float(cell["s"])
    bym = {}
    for k, sv in eff.items():
        try:                       # month_index 는 '시작일로부터 몇 시간째'를 받는다 — 날짜를 그 자로 바꾼다
            y, m, dd = (int(x) for x in str(k).split("-"))
            mi = A.month_index((datetime.date(y, m, dd) - A.START_DATE).days * 24.0)
        except (ValueError, TypeError):
            continue
        if mi is None:
            continue
        bym[str(mi)] = bym.get(str(mi), 0.0) + float(sv)
    out.update({k: round(v, 1) for k, v in bym.items()})
    return out


YLD_DFLT = 95.0          # 목표를 적어 두지 않은 해에 쓰는 값


def load_yield_target():
    """연도별 목표 수율(%). {"2026": 92.0} — 적어 두지 않은 해는 빠져 있다."""
    v = ST.doc(YLD_DOC)
    if not isinstance(v, dict):
        return {}
    out = {}
    for y, x in v.items():
        try:
            f = float(x)
        except (TypeError, ValueError):
            continue
        if 0 < f <= 100:
            out[str(y)] = round(f, 1)
    return out


def yield_target_of(year):
    """그 해의 목표 수율(%). **해마다 다른 값이다** — 코드에 박아 두면 해가 바뀌어도 작년
       기준으로 월 성적표의 수율 축이 매겨진다."""
    return load_yield_target().get(str(year), YLD_DFLT)


def load_daily_doc():
    """일자별 생산·출하 실적(사람이 적은 것). {"2026-09-03": {"p": …, "s": …}} · `_carry` 는 해마다의 이월 재고."""
    v = ST.doc(DAILY_DOC)
    if not isinstance(v, dict):
        return {}, {}
    carry = v.get("_carry") if isinstance(v.get("_carry"), dict) else {}
    rows = {}
    for k, x in v.items():
        if k == "_carry" or not isinstance(x, dict):
            continue
        cell = {}
        for f in ("p", "s"):
            try:
                if x.get(f) is not None and str(x.get(f)).strip() != "":
                    cell[f] = float(x[f])
            except (TypeError, ValueError):
                pass
        if cell:
            rows[str(k)] = cell
    return rows, {str(y): float(v2 or 0) for y, v2 in carry.items()}


def daily_auto():
    """충진이 끝난 날짜마다 그 배치들의 산출량을 더한다 — 생산 칸의 자동값.

       **오늘 이후는 세지 않는다.** 예시 데이터는 실적이 연말까지 미리 있어 그대로 더하면
       아직 만들지 않은 제품이 실적표에 찍힌다(실적을 오늘로 자르는 것과 같은 규칙)."""
    out = {}
    for b in d.get("actual", []):
        if b.get("lane") != "FILL" or b.get("kind") == "maint":
            continue
        try:
            e = float(b["end"])
        except (KeyError, TypeError, ValueError):
            continue
        if e > today:
            continue
        day = (datetime.datetime.combine(A.START_DATE, datetime.time())
               + datetime.timedelta(hours=e)).date().isoformat()
        kg, _kind = R.yield_of(b.get("batch") or "", cfg)   # (산출량, 종류) 두 값을 돌려준다
        out[day] = round(out.get(day, 0.0) + float(kg), 1)
    return out


# ── 수율의 분모 = 이론 생산량 ───────────────────────────────────────────────
#   HfCl4 한 몰이 CpHf 한 몰이 된다. 그래서 투입한 HfCl4 를 몰로 바꾸고(÷320.3) 다시 CpHf
#   무게로 되돌린다(×375.8) — 320.3·375.8 은 각각의 분자량이다.
#       이론 생산량(kg) = HfCl4 투입(kg) ÷ 320.3 × 375.8
#       수율(%)         = 실제 생산량 ÷ 이론 생산량 × 100
#   **투입량의 단일 출처는 원재료 투입 기록(BOM)이다.** 설정에 또 적게 하면 두 값이 갈리고,
#   어느 쪽이 진짜인지 아무도 모르게 된다.
M_HFCL4, M_CPHF = 320.3, 375.8
HFCL4_MAT = "MX-40"          # BOM 에 적히는 이름. 실물은 HfCl4.


def theory_kg(hfcl4_kg):
    """HfCl4 투입 kg → 이론 생산량 kg."""
    return hfcl4_kg / M_HFCL4 * M_CPHF


def load_batch_prod():
    """배치마다 나온 제품 kg(사람이 적은 것). {"26#28": 330.0} — 열쇠는 통일한 표기(대문자)로 읽는다."""
    return {norm_batch(k): v for k, v in _load_batch_prod_raw().items()}


def _load_batch_prod_raw():
    v = ST.doc(BPROD_DOC)
    if not isinstance(v, dict):
        return {}
    out = {}
    for k, x in v.items():
        try:
            f = float(x)
        except (TypeError, ValueError):
            continue
        if f >= 0:
            out[str(k)] = round(f, 1)
    return out


# ── 엑셀 경로 자동 갱신 — 출하·품질이 같은 규칙 ──
#   설정에 엑셀 경로를 적어 두면 그 파일의 수정 시각이 바뀌었을 때만 다시 읽는다(실적 원본 `refresh_if_changed` 와 같은 규칙).
#   열려 있는 엑셀도 읽을 수 있게 통째로 읽어 메모리에서 푼다(파일에는 아무것도 쓰지 않는다). 다 읽은 수정 시각은 저장소 문서(mdoc)의 mtime·read_at 에 적는다 —
#   손으로 올리면(그 문서를 새로 쓰면) mtime 이 빠져 다음 요청에 경로 파일을 다시 읽는다: 경로가 적혀 있으면 그 파일이 원본이다.
_XL_SEEN = {}                 # {열쇠: 마지막으로 본 수정 시각} — 요청마다 파일 시각 하나만 본다
_XL_ERR = {}                  # {열쇠: (수정 시각, 못 읽은 까닭)} — 설정 화면의 '상태' 줄
_XL_LOCK = threading.Lock()   # 동시에 온 두 요청이 같은 변경을 두 번 읽지 않게


def xl_refresh(key, path, mdoc, load):
    """load(bytes, 파일 이름) → 못 읽은 까닭(읽었으면 None). 다시 읽었으면 True."""
    path = (path or "").strip()
    if not path:
        return False
    try:
        m = os.path.getmtime(path)
    except OSError:
        return False
    with _XL_LOCK:
        doc = ST.doc(mdoc)
        if _XL_SEEN.get(key) == m or (isinstance(doc, dict) and doc.get("mtime") == m):
            _XL_SEEN[key] = m
            return False
        try:
            with open(path, "rb") as f:
                data = f.read()
        except OSError:
            _XL_ERR[key] = (m, "파일을 열 수 없음")    # 잠깐 잠긴 파일(동기화·저장 중) — 다음 요청에 다시 해 본다
            return False
        _XL_SEEN[key] = m                             # 못 읽는 내용이면 파일이 바뀔 때까지 다시 안 읽는다
        try:
            err = load(data, os.path.basename(path))
        except Exception:
            err = "엑셀로 못 읽음"
        if err:
            _XL_ERR[key] = (m, err)
            return False
        _XL_ERR.pop(key, None)
        doc = ST.doc(mdoc)
        doc = doc if isinstance(doc, dict) else {}
        doc.update(mtime=m, read_at=datetime.datetime.now().strftime("%Y-%m-%d %H:%M"))
        ST.put_doc(mdoc, doc)
        _XL_SEEN[key] = m
    reload_data()                     # 자동값·숨김 목록이 화면 자료(HISTORY)에 바로 따라오게 — 올리기와 같은 길
    return True


def xl_forget(key, mdoc):
    """설정을 저장한 뒤 — 경로 파일을 새 설정(경로·시트·열 대응)으로 바로 다시 읽게 다 읽은 표시를 지운다."""
    _XL_SEEN.pop(key, None)
    _XL_ERR.pop(key, None)
    doc = ST.doc(mdoc)
    if isinstance(doc, dict) and "mtime" in doc:
        doc.pop("mtime")
        ST.put_doc(mdoc, doc)


def xl_state(key, path, mdoc):
    """설정 화면 '상태' 줄 — 경로가 없으면 None, 있으면 {ok, msg, at}: 읽음(읽은 때) · 파일 없음 · 못 읽음 — 까닭.
       경로가 틀려도 '설정 저장' 알림만 뜨고 아무것도 안 읽혀, 맞게 적었는지 알 길이 없었다."""
    path = (path or "").strip()
    if not path:
        return None
    try:
        m = os.path.getmtime(path)
    except OSError:
        return dict(ok=False, msg="파일 없음")
    e = _XL_ERR.get(key)
    if e and e[0] == m:
        return dict(ok=False, msg="못 읽음 — " + e[1])
    doc = ST.doc(mdoc)
    if isinstance(doc, dict) and doc.get("mtime") == m:
        return dict(ok=True, msg="읽음", at=doc.get("read_at"))
    return dict(ok=False, msg="아직 안 읽음")


QC_DOC = "pqc_rows"          # 품질 엑셀에서 읽은 공정 분석 줄 {rows, extra, sheets, file, at}
QC_CFG_DOC = "qc_cfg"        # 품질 데이터 › 설정 {path(엑셀 경로 — 자동 갱신), sheets(지난번 고른 시트), mtime·read_at(경로 파일을 다 읽은 수정 시각·때)}


def _qc_doc():
    v = ST.doc(QC_DOC)
    return v if isinstance(v, dict) and isinstance(v.get("rows"), list) and v["rows"] else None


def pqc_build(td):
    """품질 데이터(PQC) 한 벌 — 올린 품질 엑셀(저장소 `pqc_rows`)이 있으면 그것, 없으면 예시 CSV(`pqc.build`). 화면·SPC 경보·월 성적표·배치 리포트가 같은 함수를 본다."""
    doc = _qc_doc()
    return PQC.from_rows(doc["rows"], doc.get("extra"), doc.get("names"), doc.get("order")) if doc else PQC.build(td)


def qc_import(data, fname="", sheets=None, save=True):
    """품질 엑셀 bytes → 공정 품질 시트(PQC_CpHf·Rework_CpHf)는 저장소 `pqc_rows` 에, 수입검사 시트(IQC_CpH·IQC_HfCl4)는 `iqc_rows` 에 (save 면) 통째로 둔다.
       엑셀이 원본이라 **그 종류의 시트를 하나라도 골랐으면** 지난 줄은 전부 바꿔 끼우고, 안 고른 종류는 그대로 둔다(IQC 를 빼고 올리면 수입검사는 안 바뀐다).
       돌려주는 것: {sheets:[{name, kind, ok, picked, n, hdr, skip, cols, cats, spec, error}], n(공정 줄), n_iqc(수입검사 줄), unknown, file, at}."""
    res = QI.read(data, sheets, norm_batch)
    picked = [s for s in res["sheets"] if s.get("picked") and s.get("ok")]
    rows, extra, seen, names, order = [], [], set(), {}, []
    for s in [s for s in picked if s["kind"] == "pqc"]:
        rows.extend(s["rows"])
        for c in s.get("extra") or []:
            if c["k"] not in seen:
                seen.add(c["k"]); extra.append(c)
        for k in s.get("order") or []:               # 항목 순서·이름은 엑셀 그대로 — 먼저 고른 시트가 앞, 다음 시트에만 있는 열은 뒤에
            if k not in names:
                names[k] = (s.get("names") or {}).get(k, k); order.append(k)
    mats = [dict(k=s["mat_k"], name=s["mat"], unit=s.get("unit") or "", sheet=s["name"], hdr=s.get("hdr"), n=s["n"], rows=s["rows"], names=s["names"], order=s["order"],
                 spec=s.get("spec") or {}, groups=s.get("groups") or {}, cols_text=s.get("cols_text") or []) for s in picked if s["kind"] == "iqc"]
    have = {norm_batch(b.get("batch") or "") for b in d.get("actual", [])}
    bats = [r["batchNo"] for r in rows] + [r["batchNo"] for m in mats for r in m["rows"] if r.get("batchNo")]
    unknown = sorted({b for b in bats if b not in have and re.sub(r"[AB]$", "", b) not in have})
    summ = dict(sheets=[{k: v for k, v in s.items() if k != "rows"} for s in res["sheets"]], n=len(rows), n_iqc=sum(m["n"] for m in mats), file=fname,
                unknown=unknown[:30], n_unknown=len(unknown))
    if not save or not (rows or mats):
        return summ
    at = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    if rows:
        ST.put_doc(QC_DOC, dict(rows=rows, extra=extra, names=names, order=order, sheets={s["name"]: dict(n=s["n"], hdr=s.get("hdr")) for s in picked if s["kind"] == "pqc"},
                                file=fname, at=at))
    if mats:
        ST.put_doc(IQC_DOC, dict(mats=mats, file=fname, at=at))
    summ["at"] = at
    c = ST.doc(QC_CFG_DOC)
    c = c if isinstance(c, dict) else {}
    c["sheets"] = [s["name"] for s in picked]      # 경로 파일을 다시 읽을 때는 지난번 고른 시트 그대로
    c.pop("mtime", None)                           # 손으로 올렸으면 경로 파일을 다시 읽는다(경로가 적혀 있으면 그 파일이 원본 — 출하와 같다)
    ST.put_doc(QC_CFG_DOC, c)
    _XL_SEEN.pop("qc", None)
    return summ


IQC_DOC = "iqc_rows"         # 품질 엑셀에서 읽은 수입검사 줄 {mats:[{k, name, unit, sheet, hdr, n, rows, names, order, spec, groups, cols_text}], file, at}


def _iqc_doc():
    v = ST.doc(IQC_DOC)
    return v if isinstance(v, dict) and isinstance(v.get("mats"), list) and any(isinstance(m, dict) and m.get("rows") for m in v["mats"]) else None


def _lot_key(s):
    return re.sub(r"[\s\-_]+", "", str(s or "")).upper()


def _bom_lot_batches():
    """창고 › 원재료 투입 기록의 Lot → 그 Lot 이 들어간 배치들 {Lot 열쇠: ['26#37A', …]} — 투입 배치 칸이 없는 수입검사 시트(CpH)에 배치를 붙일 때 쓴다."""
    out = {}
    try:
        for r in BOM.build().get("rows", []):
            for lots in (r.get("materials") or {}).values():
                for l in lots or []:
                    k = _lot_key(l.get("lot"))
                    if k and r.get("batchNo") and r["batchNo"] not in out.setdefault(k, []):
                        out[k].append(r["batchNo"])
    except Exception:
        return {}
    return out


def iqc_build(td):
    """수입검사(IQC) 한 벌 — 올린 품질 엑셀의 IQC 시트(저장소 `iqc_rows`)가 있으면 원재료마다 한 벌(`mats` — 항목·이름·상한·묶음은 엑셀 그대로), 없으면 예시 CSV
       (`iqc.build` — cv10·mx40 를 같은 `mats` 모양으로도). 엑셀에 투입 Batch 칸이 없는 원재료(CpH)는 창고 › 원재료 투입 기록의 Lot 과 맞는 줄에만 배치를 붙인다
       (`batch_src='bom'` — 지어내지 않는다). 화면의 하위 탭(IQC · CpH …)·표·관리도가 이것을 본다."""
    doc = _iqc_doc()
    if not doc:
        v = IQC.build(td)
        v["mats"] = [dict(k="cv10", name="CV-10", **v["cv10"]), dict(k="mx40", name="MX-40", **v["mx40"])]
        v["real"] = False
        return v
    lot2b = _bom_lot_batches()
    mats = []
    for m in doc["mats"]:
        rows = [dict(r) for r in m.get("rows") or []]
        cols = [dict(k=c[1], name=c[0]) for c in m.get("cols_text") or []]
        if lot2b and not any(c["k"] == "batchNo" for c in cols):
            hit = 0
            for r in rows:
                b = lot2b.get(_lot_key(r.get("lot")))
                if b:
                    r["batchNo"] = " · ".join(b); r["batch_src"] = "bom"; hit += 1
            if hit:
                cols.insert(0, dict(k="batchNo", name="투입 배치", src="bom"))
        rows.sort(key=lambda r: (r.get("date") or "", r.get("idx") or 0), reverse=True)
        names, spec, grp = m.get("names") or {}, m.get("spec") or {}, m.get("groups") or {}
        mats.append(dict(k=m.get("k"), name=m.get("name"), unit=m.get("unit") or "", sheet=m.get("sheet"), n=len(rows), rows=rows, cols=cols,
                         channels=[dict(k=k, name=names.get(k, k), spec=spec.get(k), grp=grp.get(k)) for k in m.get("order") or []]))
    return dict(mats=mats, real=True, file=doc.get("file"), at=doc.get("at"))


def qc_cfg():
    v = ST.doc(QC_CFG_DOC)
    v = v if isinstance(v, dict) else {}
    return dict(path=str(v.get("path") or ""), sheets=[s for s in v.get("sheets") or [] if isinstance(s, str)])


def qc_refresh_if_changed():
    """품질 엑셀 경로가 적혀 있으면 그 파일이 바뀌었을 때만 지난번 고른 시트로 다시 읽는다 — 출하와 같은 규칙(`xl_refresh`)."""
    c = qc_cfg()

    def load(data, name):
        return None if qc_import(data, name, c["sheets"] or None, True).get("at") else "읽을 시트 없음"
    return xl_refresh("qc", c["path"], QC_CFG_DOC, load)


def _dict_doc(name):
    v = ST.doc(name)
    return v if isinstance(v, dict) else {}


def qc_stamp(q=None, i=None):
    """품질 자료의 판 — 공정 품질·수입검사를 저장한 때 + 경로 파일의 수정 시각. 화면은 받아 둔 PQC 의 판이 이것과 다르면 품질 자료를 다시 받는다."""
    q = _dict_doc(QC_DOC) if q is None else q
    i = _dict_doc(IQC_DOC) if i is None else i
    return "%s|%s|%s" % (q.get("at") or "", i.get("at") or "", _dict_doc(QC_CFG_DOC).get("mtime") or "")


def qc_info():
    """품질 데이터 › 설정·탭 줄 — 설정(경로·지난번 고른 시트) · 경로 상태 · 올린 기록(파일 · 때 · 줄 수 — 공정 품질 + 수입검사) · 판(stamp)."""
    c = qc_cfg()
    q, i = _dict_doc(QC_DOC), _dict_doc(IQC_DOC)
    last = max((q, i), key=lambda x: str(x.get("at") or ""))
    n = len(q.get("rows") or []) + sum(int(m.get("n") or 0) for m in i.get("mats") or [] if isinstance(m, dict))
    log = dict(file=last.get("file"), at=last.get("at"), n=n) if last.get("at") else {}
    return dict(cfg=c, state=xl_state("qc", c["path"], QC_CFG_DOC), log=log, stamp=qc_stamp(q, i))


SHIP_DOC = "ship_cans"       # 출하 엑셀에서 읽은 캔 줄 {rows, sheet, file, at, n, skip, mtime·read_at(경로 파일을 다 읽은 수정 시각·때)}
SHIP_CFG_DOC = "ship_cfg"    # 출하 탭 설정 {sheet, shelf_months, warn_days, path, cols, spec}


def ship_cfg():
    """출하 탭 설정 — 저장소 값 위에 기본값을 깐다. spec(규격)·cols(열 대응)은 사전째."""
    c = dict(SH.DEFAULT_CFG)
    c["spec"] = dict(SH.DEFAULT_CFG["spec"])
    c["cols"] = {}
    v = ST.doc(SHIP_CFG_DOC)
    if isinstance(v, dict):
        for k in ("sheet", "path"):
            if isinstance(v.get(k), str):
                c[k] = v[k]
        for k in ("shelf_months", "warn_days"):
            try:
                c[k] = int(v[k]) if v.get(k) is not None else c[k]
            except (TypeError, ValueError):
                pass
        if isinstance(v.get("cols"), dict):
            c["cols"] = {str(a): str(b) for a, b in v["cols"].items() if str(b).strip()}
        if isinstance(v.get("spec"), dict):
            for k in ("leak", "particle", "moisture"):
                try:
                    if v["spec"].get(k) is not None:
                        c["spec"][k] = float(v["spec"][k])
                except (TypeError, ValueError):
                    pass
    return c


def _ship_day(h):
    return (datetime.datetime.combine(A.START_DATE, datetime.time()) + datetime.timedelta(hours=float(h))).date()


def _ship_cands():
    """엑셀의 '#33' 을 이을 후보 — 번호 → [(이름, 그 배치의 마지막 기록이 끝난 날짜)]. 실적 기록(오늘 이전 시작)만."""
    last = {}
    for b in d.get("actual", []):
        if b.get("kind") == "maint" or float(b.get("start") or 0) >= today:
            continue
        nm = norm_batch(b.get("batch") or "")
        if not re.match(r"^\d{2}#[0-9A-Z+]+$", nm):
            continue
        last[nm] = max(last.get(nm, 0.0), min(float(b.get("end") or 0), today))
    out = {}
    for nm, e in last.items():
        out.setdefault(nm.split("#", 1)[1], []).append((nm, _ship_day(e)))
    return out


def _ship_batches():
    """실적의 배치마다 날짜 넷 {이름: {start: 첫 기록 시작일, end: 마지막 기록 끝일, d3: 3차정제 끝일, fill: 첫 충진 시작일}} — 출하 탭의 리드타임(합성 시작 → 충진 → 출하)과
       번호로 못 이은 엑셀 배치를 **순서로 잇는 것**이 쓴다. 오늘 이전에 시작한 기록만, 번호 없는 기록(nan-…)은 뺀다."""
    out = {}
    for b in d.get("actual", []):
        if b.get("kind") == "maint" or float(b.get("start") or 0) >= today:
            continue
        nm = norm_batch(b.get("batch") or "")
        if not nm or nm.lower().startswith(NONUM_PREFIX):
            continue
        s, e = float(b.get("start") or 0), min(float(b.get("end") or 0), today)
        o = out.setdefault(nm, dict(start=s, end=e, d3=None, fill=None))
        o["start"] = min(o["start"], s); o["end"] = max(o["end"], e)
        if b.get("lane") == "D3":
            o["d3"] = max(o["d3"] if o["d3"] is not None else e, e)
        if b.get("lane") == "FILL":
            o["fill"] = min(o["fill"] if o["fill"] is not None else s, s)
    return {nm: dict(start=_ship_day(o["start"]), end=_ship_day(o["end"]), d3=(_ship_day(o["d3"]) if o["d3"] is not None else None),
                     fill=(_ship_day(o["fill"]) if o["fill"] is not None else None)) for nm, o in out.items()}


def _ship_resolver(rows=None):
    """엑셀 줄의 배치 이름을 정하는 함수 (raw, 충진일) → (이름, how). 번호로 잇는 것(`SH.resolve_batch` — exact·match·year)이 먼저고, 줄 전체(rows)를 주면
       **번호로 못 이은 엑셀 배치(재처리 '제품B#13'·'Re28' 같은 이름 · 실적에 없는 번호)는 순서로 잇는다**(현장 2026-10-28: "그 배치와 맞춰서 순서대로"):
       번호로 이어진 배치를 뺀 실적 배치 중, 그 엑셀 배치의 첫 충진일 전 30일 안에 마지막 기록이 끝난 가장 가까운 것 — 한 실적 배치는 한 엑셀 배치에만(how='order').
       창이 30일인 이유: 충진은 3차정제 직후라 한 달 넘게 떨어진 배치는 다른 배치다(엑셀에만 있는 배치가 뒤 배치를 밀어 가져가지 않게)."""
    cands = _ship_cands()
    base = lambda raw, day: SH.resolve_batch(raw, day, cands, norm_batch)
    if not rows:
        return base
    allb, claimed, pend = _ship_batches(), set(), {}
    for r in rows:
        day = SH.day_of(r.get("filled")) or SH.day_of(r.get("made"))
        nm, how = base(r.get("batch_raw"), day)
        if how in ("exact", "match"):
            claimed.add(nm)
        elif day:
            k = (str(r.get("batch_raw") or "").strip().upper(), nm)
            pend[k] = min(pend.get(k) or day, day)
    order, taken = {}, set(claimed)
    for k, d0 in sorted(pend.items(), key=lambda kv: kv[1]):
        best = None
        for nm, o in allb.items():
            if nm in taken or not o["end"] or o["end"] > d0 + datetime.timedelta(days=1) or o["end"] < d0 - datetime.timedelta(days=30):
                continue
            if best is None or o["end"] > allb[best]["end"]:
                best = nm
        if best:
            order[k] = best; taken.add(best)

    def res(raw, day):
        nm, how = base(raw, day)
        if how in ("exact", "match"):
            return nm, how
        k = (str(raw or "").strip().upper(), nm)
        return (order[k], "order") if k in order else (nm, how)
    return res


def ship_import(data, fname="", sheet=None, save=True):
    """엑셀 bytes → 읽어서(save 면) 저장소에 통째로 둔다 — 엑셀이 원본이라 **지난 줄은 전부 바꿔 끼운다**.
       돌려주는 것: 요약 {sheets, sheet, hdr, headers, cols(칸 → 머리 글자), n, skip, error, file, preview(앞 8줄 — 배치 이름까지)}."""
    cfg = ship_cfg()
    res = SH.read(data, sheet or cfg["sheet"], cfg.get("cols"))
    rs = _ship_resolver(res["rows"])
    hdrs = res["headers"]
    summ = dict(sheets=res["sheets"], sheet=res["sheet"], hdr=(res["hdr"] + 1) if res["hdr"] is not None else None,
                headers=hdrs, cols={f: (hdrs[i] if i < len(hdrs) else "") for f, i in (res["cols"] or {}).items()},
                n=len(res["rows"]), skip=res["skip"], error=res["error"], file=fname,
                preview=[dict(r, batch=rs(r["batch_raw"], SH.day_of(r.get("filled")) or SH.day_of(r.get("made")))[0]) for r in res["rows"][:8]])
    if res["error"] or not save:
        return summ
    at = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    ST.put_doc(SHIP_DOC, dict(rows=res["rows"], sheet=res["sheet"], file=fname, at=at, n=len(res["rows"]), skip=res["skip"]))
    _XL_SEEN.pop("ship", None)
    summ["at"] = at
    return summ


def ship_refresh_if_changed():
    """출하 엑셀 경로가 적혀 있으면 그 파일이 바뀌었을 때만 다시 읽는다 — 품질과 같은 규칙(`xl_refresh` · 읽으면 출하 칸·배치별 생산량 자동값이 따라온다)."""
    return xl_refresh("ship", ship_cfg().get("path"), SHIP_DOC, lambda data, name: ship_import(data, name, None, True).get("error"))


def _ship_doc_rows():
    doc = ST.doc(SHIP_DOC)
    return (doc if isinstance(doc, dict) else {}), (doc.get("rows") if isinstance(doc, dict) and isinstance(doc.get("rows"), list) else [])


def ship_view():
    """출하 탭이 그리는 것 — 저장한 캔 줄에 배치 이름·상태·잔여일·규격 판정을 붙이고 배치별·월별·출하처별로 더한 것 + 지표(kpi) + 설정 + 올린 기록.
       배치별에는 실적의 합성 시작과 리드타임(합성 시작 → 첫 충진 · 충진 → Packing · Packing → 출하 · 충진 → 출하 체류 · 합성 시작 → 출하)을, 월별에는 판매계획을 붙인다
       (Packing 도 센다 — 현장 2026-10-28: "패킹도 있긴 하구나, 이것도 포함")."""
    cfg = ship_cfg()
    doc, rows = _ship_doc_rows()
    td = _ship_day(today)
    sm = SH.summarize(rows, td, cfg, _ship_resolver(rows))
    bi = _ship_batches()
    byb = {}
    for x in sm["rows"]:
        byb.setdefault(x["batch"], []).append(x)
    for b in sm["by_batch"]:
        info, xs, ff = bi.get(b["batch"]), byb.get(b["batch"], []), SH.day_of(b.get("first_fill"))
        b["synth_start"] = info["start"].isoformat() if info else None
        b["d3_end"] = info["d3"].isoformat() if info and info.get("d3") else None
        b["lead_fill_d"] = (ff - info["start"]).days if info and ff else None
        dw = [(SH.day_of(x["shipped"]) - SH.day_of(x["filled"])).days for x in xs if x.get("shipped") and x.get("filled")]
        b["dwell_d"] = round(sum(dw) / len(dw)) if dw else None
        pk = [(SH.day_of(x["packed"]) - SH.day_of(x["filled"])).days for x in xs if x.get("packed") and x.get("filled")]
        b["pack_d"] = round(sum(pk) / len(pk)) if pk else None                      # 충진 → Packing(포장한 캔 평균)
        pss = [(SH.day_of(x["shipped"]) - SH.day_of(x["packed"])).days for x in xs if x.get("shipped") and x.get("packed")]
        b["pack_ship_d"] = round(sum(pss) / len(pss)) if pss else None              # Packing → 출하(출하한 캔 평균)
        ls = [(SH.day_of(x["shipped"]) - info["start"]).days for x in xs if x.get("shipped")] if info else []
        b["lead_ship_d"] = round(sum(ls) / len(ls)) if ls else None
    plan = month_doc(SALES_DOC)[1]                      # {"YYYY-MM": kg} — 판매계획(설정 › 계획·공정 조건)
    for m in sm["by_month"]:
        m["plan"] = plan.get(m["key"])
    # 출하처별 — 캔·kg·점유율·첫/마지막 출하·체류(충진 → 출하) 평균
    shipped = [x for x in sm["rows"] if x.get("shipped")]
    tot = sum(float(x.get("kg") or 0) for x in shipped)
    dests = {}
    for x in shipped:
        dk = x.get("dest") or "(출하처 없음)"
        o = dests.setdefault(dk, dict(dest=dk, n=0, kg=0.0, first=None, last=None, dw=[], ps=[]))
        o["n"] += 1; o["kg"] += float(x.get("kg") or 0)
        s = str(x["shipped"])[:10]
        o["first"] = min(o["first"] or s, s); o["last"] = max(o["last"] or s, s)
        if x.get("filled"):
            o["dw"].append((SH.day_of(x["shipped"]) - SH.day_of(x["filled"])).days)
        if x.get("packed"):
            o["ps"].append((SH.day_of(x["shipped"]) - SH.day_of(x["packed"])).days)
    by_dest = [dict(dest=o["dest"], n=o["n"], kg=round(o["kg"], 2), share=(round(100.0 * o["kg"] / tot, 1) if tot else None), first=o["first"], last=o["last"],
                    dwell_d=(round(sum(o["dw"]) / len(o["dw"])) if o["dw"] else None), pack_ship_d=(round(sum(o["ps"]) / len(o["ps"])) if o["ps"] else None))
               for o in sorted(dests.values(), key=lambda o: -o["kg"])]
    # 지표 — 재고(미출하 캔) · 재고 일수(최근 90일 일평균 출하로 나눈 것) · 만료 임박 · 이달 출하와 판매계획
    stock_kg = sum(float(x.get("kg") or 0) for x in sm["stock"])
    last90 = sum(float(x.get("kg") or 0) for x in shipped if 0 <= (td - SH.day_of(x["shipped"])).days < 90)
    mk = td.strftime("%Y-%m")
    kpi = dict(stock_n=len(sm["stock"]), stock_kg=round(stock_kg, 1), ship90_kg=round(last90, 1), days_of_stock=(round(stock_kg / (last90 / 90.0)) if last90 > 0 else None),
               expiring_n=len(sm["expiring"]), expiring_kg=round(sum(float(x.get("kg") or 0) for x in sm["expiring"]), 1),
               month=mk, month_kg=round(sum(float(x.get("kg") or 0) for x in shipped if str(x["shipped"])[:7] == mk), 1), month_plan=plan.get(mk))
    log = {k: doc.get(k) for k in ("sheet", "file", "at", "n", "skip")}
    return dict(sm, by_dest=by_dest, kpi=kpi, cfg=cfg, log=log, path_state=xl_state("ship", cfg.get("path"), SHIP_DOC), today=td.isoformat())


def ship_rows():
    """배치 이름을 붙인 캔 줄 — 배치별 생산량·출하 자동값·재고 대사·추적이 쓴다. 저장한 것이 없으면 빈 목록."""
    _doc, rows = _ship_doc_rows()
    if not rows:
        return []
    rs = _ship_resolver(rows)
    return [dict(r, batch=rs(r.get("batch_raw"), SH.day_of(r.get("filled")) or SH.day_of(r.get("made")))[0]) for r in rows]


def _ship_stock_at(day, rows):
    """그날 끝의 캔 재고 kg — 충진했고(충진일 ≤ 그날) 아직 안 나간(출하일 없음 또는 > 그날) 캔의 충전량 합."""
    tot = 0.0
    for r in rows:
        f = SH.day_of(r.get("filled")) or SH.day_of(r.get("made"))
        if not f or f > day:
            continue
        s = SH.day_of(r.get("shipped"))
        if s and s <= day:
            continue
        tot += float(r.get("kg") or 0)
    return round(tot, 1)


def _batch_base(nm):
    return re.sub(r"[AB]$", "", norm_batch(nm or ""))


def trace_view(q):
    """영향 범위 조회(출하 탭 › 추적) — 배치 번호·캔 번호·원재료 Lot(창고 투입·수입검사) 하나로 그 배치들의 원재료 Lot(수입검사 결과) → 공정(합성 시작·3차정제 끝·충진)
       → 최종 Tank(T-H101) 분석 → 캔(충진·출하처·출하일)을 한 줄로 잇는다. 앞으로(원재료 Lot → 어느 고객사까지 갔나)와 뒤로(캔 → 어느 Lot 이 들어갔나)가 같은 함수.
       돌려주는 것 {q, batches:[{batch, synth_start, d3_end, fill, lots[{mat, lot, kg, maker, line, iqc[]}], pqc{date, tank, items[]}, cans[], n, shipped_n, dests}], n}.
       배치는 번호로 묶는다(26#37A·26#37B·26#37 = 한 배치)."""
    qs = re.sub(r"\s+", "", str(q or "")).upper()
    if not qs:
        return dict(q=q, batches=[], n=0)
    rows = ship_view()["rows"]                           # 상태·규격 판정·만료일까지 붙은 캔 줄(COA 가 쓴다)
    info = {}                                            # 번호마다 실적 날짜(라인 기록을 합친다)
    for nm, o in _ship_batches().items():
        k = _batch_base(nm)
        c = info.setdefault(k, dict(start=o["start"], end=o["end"], d3=o["d3"], fill=o["fill"]))
        c["start"] = min(c["start"], o["start"]); c["end"] = max(c["end"], o["end"])
        c["d3"] = max(c["d3"] or o["d3"], o["d3"]) if (c["d3"] or o["d3"]) else None
        c["fill"] = min(c["fill"] or o["fill"], o["fill"]) if (c["fill"] or o["fill"]) else None
    lots_by, lot2b = {}, {}                              # 창고 투입 기록 — 배치(번호)마다 Lot · Lot → 배치
    try:
        for r in BOM.build().get("rows", []):
            bno, raw = _batch_base(r.get("batchNo")), str(r.get("batchNo") or "")
            for mat, ls in (r.get("materials") or {}).items():
                for l in ls or []:
                    lots_by.setdefault(bno, []).append(dict(mat=mat, lot=l.get("lot"), kg=l.get("kg"), maker=l.get("maker"), line=(raw[-1] if re.search(r"[AB]$", raw) else "")))
                    if _lot_key(l.get("lot")):
                        lot2b.setdefault(_lot_key(l.get("lot")), set()).add(bno)
    except Exception:
        pass
    iqc_by = {}                                          # 수입검사 — Lot → [{원재료, 분석일, 상한 넘은 항목, 투입 Batch}]
    for m in (_iqc_doc() or {}).get("mats", []):
        names, spec = m.get("names") or {}, m.get("spec") or {}
        for r in m.get("rows") or []:
            over = [names.get(k, k) for k, v in spec.items() if v is not None and r.get(k) is not None and float(r[k]) > float(v)]
            iqc_by.setdefault(_lot_key(r.get("lot")), []).append(dict(mat=m.get("name"), date=r.get("date"), over=over, batch=r.get("batchNo") or ""))
            if r.get("batchNo") and _lot_key(r.get("lot")):
                lot2b.setdefault(_lot_key(r.get("lot")), set()).add(_batch_base(r["batchNo"]))
    cans_by = {}
    for x in rows:
        cans_by.setdefault(_batch_base(x["batch"]), []).append(x)
    hit = {k for k in list(info) + list(cans_by) if qs in k.upper()}
    for x in rows:
        if qs in str(x.get("can") or "").upper().replace(" ", "") or (x.get("lot") and qs in str(x["lot"]).upper().replace(" ", "")):
            hit.add(_batch_base(x["batch"]))
    for lk, bs in lot2b.items():
        if qs in lk:
            hit |= bs
    pq = pqc_build(A.START_DATE + datetime.timedelta(days=today / 24.0))
    ch = {c["k"]: c["name"] for c in pq.get("channels", [])}
    final = {}                                           # 번호 → 최종 Tank(충진 · T-H101) 분석 중 가장 최근
    for r in pq.get("rows", []):
        if (r.get("cat_std") or r.get("cat")) == "충진" or str(r.get("tank") or "").upper() == "T-H101":
            k = _batch_base(r.get("batchNo"))
            if k not in final or str(r.get("date") or "") > str(final[k].get("date") or ""):
                final[k] = r
    out = []
    for k in sorted(hit, key=lambda n: ((info.get(n) or {}).get("start") or datetime.date.min, n), reverse=True)[:30]:
        o, cs, fr = info.get(k) or {}, sorted(cans_by.get(k, []), key=lambda x: str(x.get("filled") or "")), final.get(k)
        out.append(dict(batch=k, synth_start=(o["start"].isoformat() if o.get("start") else None), d3_end=(o["d3"].isoformat() if o.get("d3") else None),
                        fill=(o["fill"].isoformat() if o.get("fill") else None),
                        lots=[dict(e, iqc=iqc_by.get(_lot_key(e["lot"]), [])) for e in lots_by.get(k, [])],
                        cans=[{f: x.get(f) for f in ("can", "kg", "filled", "packed", "shipped", "dest", "status", "ng", "lot", "expiry_day", "batch", "made", "leak", "particle", "moisture")} for x in cs],
                        n=len(cs), shipped_n=sum(1 for x in cs if x.get("shipped")), dests=sorted({x.get("dest") for x in cs if x.get("dest")}),
                        pqc=(dict(date=fr.get("date"), tank=fr.get("tank"), cat=fr.get("cat"), items=[dict(name=ch.get(kk, kk), v=fr.get(kk)) for kk in ch if fr.get(kk) is not None]) if fr else None)))
    return dict(q=q, batches=out, n=len(out))


def ship_by_day():
    """날짜별 출하 kg(캔 kg 합) — 설정 › 생산 실적 출하 칸의 자동값. 저장한 캔이 없으면 {}."""
    out = {}
    for r in ship_rows():
        if r.get("shipped") and r.get("kg") is not None:
            k = str(r["shipped"])[:10]
            out[k] = round(out.get(k, 0.0) + float(r["kg"]), 1)
    return out


def fill_kg_map():
    """배치별 충진 무게 {배치: kg} — **출하 엑셀의 캔 kg 합이 먼저**(실제로 담은 양), 없으면 MES 충진 표의 무게(`MES_FILL_KG_COL`).
       둘 다 배치별 생산량의 자동값이고 사람이 적은 값이 이긴다."""
    mes = d.get("mes") if isinstance(d.get("mes"), dict) else None
    v = (mes or {}).get("fill_kg")
    out = dict(v) if isinstance(v, dict) else {}
    out.update(SH.kg_by_batch(ship_rows()))
    return out


def batch_feed_rows():
    """HfCl4 를 넣은 배치 한 줄씩 — 화면의 '배치별 생산량' 표가 그리는 것.

       [{batch, t0, month, hf, theory, prod}]  — `prod` 는 안 적었으면 None.

       **언제 넣었다고 보나** — 배치의 가장 이른 합성 구간이 착수한 시각. 창고가 원재료를 빼는
       시점과 같은 기준이다(`warehouse`: 1차합성 A라인 착수 = BOM 전량 소비). 두 자리가 다른
       날을 쓰면 같은 배치가 창고에서는 지난달, 수율에서는 이번 달이 된다.

       **재처리·블렌딩으로 생긴 배치(합성 구간이 없는 배치 — 26#RE28·제품B)도 한 줄로 둔다**(`rework=True`) — 새로 넣은 HfCl4 가
       없으니 투입·이론은 비고 **생산량만** 적는다. 현장은 수율을 재처리까지 포함해 센다(2026-11-02: "수율은 rework 포함으로 하긴 해") —
       그 배치가 만든 양이 수율의 분자(그 달 생산량)에 들어가야 하고, 분모(이론)는 HfCl4 를 넣은 배치만이다. 달은 그 배치의 첫 기록이 시작한 달."""
    # 생산량 = 사람이 적은 값 > MES 충진 무게·출하 캔 kg(있으면 저절로) > 없음
    hf, made, auto = BOM.feed_by_batch(HFCL4_MAT), load_batch_prod(), fill_kg_map()
    stops = drain_stops(with_merged=False)   # 사람이 찍은(또는 대기 기준으로 걸린) 드레인 — 제품이 안 나온다(생산량 칸은 비워 둔다)
    merged = merged_into()                   # 이름을 바꿔 이어진 배치(37 → 37+L) — 드레인이 아니다. 제품은 새 이름으로 나온다
    first, any_first = {}, {}
    for b in d.get("actual", []):
        if b.get("kind") == "maint":
            continue
        k = str(b.get("batch") or "")
        try:
            t = float(b["start"])
        except (KeyError, TypeError, ValueError):
            continue
        if not k or k.lower().startswith("nan") or t > today:
            continue                       # 아직 착수 안 한 배치 — 넣지 않았다 · 번호 없는 기록은 배치가 아니다
        if t < any_first.get(k, float("inf")):
            any_first[k] = t
        if b.get("kind") == "synth" and t < first.get(k, float("inf")):
            first[k] = t
    rows = []
    for k, t in sorted(any_first.items(), key=lambda x: x[1]):
        rework = k not in first            # 합성 기록이 없다 — 재처리·블렌딩으로 생긴 배치
        t = first.get(k, t)
        day = (datetime.datetime.combine(A.START_DATE, datetime.time())
               + datetime.timedelta(hours=t)).date()
        v = None if rework else hf.get(k)
        rows.append(dict(batch=k, t0=round(t, 2), day=day.isoformat(),
                         month="%04d-%02d" % (day.year, day.month),
                         hf=v, theory=(round(theory_kg(v), 1) if v else None), rework=rework,
                         prod=made.get(k, auto.get(k)), auto=auto.get(k), drained=stops.get(k),
                         merged=(merged.get(k) or {}).get("to")))
    return rows


def theory_by_month():
    """달마다의 수율 밑감. {"2026-09": {"hf": 900.0, "kg": 1056.0, "prod": 1000.0, "n": 3, "miss": [...]}}

       **생산량을 적은 배치만 센다.** HfCl4 를 넣었어도 그 배치가 얼마 나왔는지 적기 전에는
       분자도 분모도 없다 — 분모만 먼저 넣으면 그 달 수율이 이유 없이 낮아진다.
       분자·분모가 **배치 한 줄 안에** 같이 있어서 짝이 어긋날 자리가 없다.

       **어느 달에 넣을지** — 그 배치에 HfCl4 를 넣은 달(합성 착수월). 창고가 원재료를 빼는
       달과 같다. 월말에 걸친 배치는 투입과 출하가 다른 달로 갈리지만, 수율은 배치 안에서
       닫혀 있어 값 자체는 안 흔들린다.

       `miss` = 생산량은 적혔는데 투입 기록이 없는 배치. **하나라도 있으면 수율을 내지 않는다** —
       분모만 작아져 실제보다 높은 수율이 나오는데, 화면에서는 그게 좋은 달로 보인다."""
    out = {}
    for r in batch_feed_rows():
        if r["prod"] is None:
            continue                       # 아직 안 나온(안 적은) 배치 — 넣은 HfCl4 도 안 센다
        cell = out.setdefault(r["month"], dict(hf=0.0, kg=0.0, prod=0.0, n=0, miss=[], rework=0.0))
        if r.get("rework"):                # 재처리 배치 — 새 HfCl4 없이 만든 양. 분자(생산량)에만 들어간다(현장: 수율은 rework 포함)
            cell["prod"] = round(cell["prod"] + r["prod"], 1)
            cell["rework"] = round(cell["rework"] + r["prod"], 1)
            continue
        if not r["hf"]:
            cell["miss"].append(r["batch"])
            continue
        cell["hf"] = round(cell["hf"] + r["hf"], 1)
        cell["kg"] = round(cell["kg"] + r["theory"], 1)
        cell["prod"] = round(cell["prod"] + r["prod"], 1)
        cell["n"] += 1
    return out


def batch_prod_by_month():
    """배치별 표에 적은 생산량의 월 합(kg). {달번호: kg} — 적은 달만 들어 있다.

       **이것이 그 달 생산 실적이다.** 배치마다 얼마 나왔는지 적은 것이 가장 자세하고,
       수율의 분자도 같은 값이라 화면 어디서 봐도 같은 수를 말한다.

       달은 그 배치에 HfCl4 를 넣은 달(합성 착수월)이다 — **수율과 같은 묶음이라야**
       월별 그래프에서 '생산량 ÷ 이론 = 수율'이 눈으로도 맞는다. 다른 자로 묶으면
       같은 화면의 두 숫자가 서로 다른 배치를 말하게 된다.

       투입 기록이 없는 배치(`miss`)도 여기서는 더한다 — 만들기는 만든 것이다.
       수율만 그 달을 안 낸다(분모가 빈다)."""
    out = {}
    for r in batch_feed_rows():
        if r["prod"] is None:
            continue
        mi = A.month_index(r["t0"])
        if mi is None:
            continue
        out[mi] = round(out.get(mi, 0.0) + r["prod"], 1)
    return out


def daily_kg_by_day():
    """날짜별 생산량(kg) 한 벌. {"2026-09-03": 300.0}

       자동값(그날 충진이 끝난 배치들의 합) 위에 **사람이 적은 값을 덮는다** — 설정 > 생산 실적의
       표가 그리는 것과 같은 셈이다. 사내망에는 충진 기록이 없어 적은 값만 남는다.
       첫 화면의 '일별 생산량' 막대도 이것을 본다 — 표와 그래프가 다른 수를 말하면 안 된다."""
    out = dict(daily_auto())
    rows, _ = load_daily_doc()
    for k, c in rows.items():
        if c.get("p") is not None:
            out[str(k)] = float(c["p"])
    return out


def daily_prod_by_month():
    """일자별 표에서 **사람이 적은 생산량이 있는 달**의 월 합(kg). {달번호: kg}

       그런 달은 자동값(충진)이 아니라 이 값이 그 달 실적이다 — 사내망에는 충진 기록이 없어
       사람이 적은 것이 유일한 생산 실적이고, 예시 모드에서도 고친 쪽이 이겨야 한다.
       고치지 않은 날은 자동값으로 채워 더한다(화면 표의 '생산 계'와 같은 셈).
       **아무도 안 고친 달은 아예 뺀다** — 그 달은 기존 실적 집계가 그대로 쓰여야 한다.
       (출하도 같은 규칙이다 — load_sales_actual)

       **수율에는 안 쓴다.** 수율의 분자는 배치별 생산량이다(`theory_by_month`) — 여기는 그 달에
       출하까지 갈 수 있는 양이라 달 경계가 다르고, 섞으면 분자와 분모가 서로 다른 배치를 말한다."""
    rows, _ = load_daily_doc()
    auto = daily_auto()
    touched, tot = set(), {}
    for day in set(list(rows) + list(auto)):
        try:                       # month_index 는 '시작일로부터 몇 시간째'를 받는다
            y, mm, dd = (int(x) for x in str(day).split("-"))
            mi = A.month_index((datetime.date(y, mm, dd) - A.START_DATE).days * 24.0)
        except (ValueError, TypeError):
            continue
        if mi is None:
            continue
        v = (rows.get(day) or {}).get("p")
        if v is not None:
            touched.add(mi)
        else:
            v = auto.get(day)
        if v is None:
            continue
        tot[mi] = tot.get(mi, 0.0) + float(v)
    return {m: round(v, 1) for m, v in tot.items() if m in touched}


def month_key(m):
    """달 번호(0=시작달) → "2026-09". 달력 기준 열쇠가 필요한 표와 맞추는 자리."""
    dt = (datetime.datetime.combine(A.START_DATE, datetime.time())
          + datetime.timedelta(hours=A.MS[m]))
    return "%04d-%02d" % (dt.year, dt.month)


def _key_index():
    """"2026-09" → 달 번호. 지금 달력 기준."""
    return {month_key(m): m for m in range(len(A.MONTH_LABEL))}


_MKEY = re.compile(r"^\d{4}-\d{2}$")


def norm_mkey(k):
    """화면·옛 문서가 주는 달 열쇠를 "YYYY-MM" 으로. 달 번호(0~)는 지금 달력으로 푼다. 못 풀면 None."""
    ks = str(k).strip()
    if _MKEY.match(ks):
        return ks
    if ks.lstrip("-").isdigit() and 0 <= int(ks) < len(A.MONTH_LABEL):
        return month_key(int(ks))
    return None


def month_doc(name, fill=True):
    """월별 문서 한 벌 — (달 번호 → 값, 날짜 열쇠 → 값).

       **저장은 날짜 열쇠("2026-09")로 한다.** 달 번호로 저장하면 달력이 바뀌는 순간(해가 넘어가
       달력이 2026~2027 이 되면) 같은 번호가 다른 달을 가리킨다 — 작년 9월 목표가 올해 9월에 선다.
       그리고 달력 밖의 해(내년)는 달 번호 자체가 없어 미리 적을 수가 없다.
       옛 문서(달 번호 열쇠)는 지금 달력으로 읽어 날짜 열쇠로 **한 번 되쓴다.**
       달력 안의 달인데 값이 없으면 **같은 달의 가장 가까운 해** 값을 깐다(해마다 같은 목표를
       되풀이한다 — 그 해 값을 따로 적으면 그것이 이긴다). `fill=False` 면 안 깐다 — **실적**
       (판매실적)은 계획이 아니라 지나간 사실이라, 작년 같은 달 값이 서면 지어낸 출하가 된다."""
    raw = ST.doc(name)
    if not isinstance(raw, dict):
        return {}, {}
    doc, legacy = {}, False
    for k, v in raw.items():
        try:
            fv = float(v)
        except (TypeError, ValueError):
            continue
        ks = str(k).strip()
        if _MKEY.match(ks):
            doc[ks] = fv
        elif ks.lstrip("-").isdigit():
            legacy = True
            if 0 <= int(ks) < len(A.MONTH_LABEL):
                doc.setdefault(month_key(int(ks)), fv)
    if legacy and doc:
        ST.put_doc(name, doc)            # 다음부터는 날짜 열쇠
    by_mon = {}
    for ks, fv in doc.items():
        by_mon.setdefault(ks[5:], {})[int(ks[:4])] = fv
    idx = {}
    for ks, m in _key_index().items():
        if ks in doc:
            idx[str(m)] = doc[ks]
        elif fill:
            cand = by_mon.get(ks[5:])
            if cand:
                y = int(ks[:4])
                idx[str(m)] = cand[min(cand, key=lambda x: (abs(x - y), x))]
    return idx, doc


def daily_view():
    """화면이 그릴 일자별 표 한 벌 — 자동값·사람이 적은 값·이월 재고를 따로 준다.
       합치지 않는 이유: 어느 칸이 고쳐진 칸인지 화면이 표시해야 하고, 빈 칸으로 지우면
       자동값으로 되돌아가야 한다."""
    rows, carry = load_daily_doc()
    return dict(auto=daily_auto(), auto_s=ship_by_day(), edit=rows, carry=carry, theory=theory_by_month(),
                mol=dict(hfcl4=M_HFCL4, cphf=M_CPHF), batches=batch_feed_rows())


def load_cfg_override():
    """공정 조건 변경분(배치타임 등) — 서버 파일에 저장해 어느 브라우저에서 열어도 같은 값이 보이게.
       옛 저장값도 읽는다 — 정제 시간이 한 칸(D)이던 때의 값은 세 차수(D1·D2·D3)에 같이 편다
       (따로 적은 차수는 그것이 이긴다)."""
    raw = _load_month_map(CFGO_DOC)
    out = {k: v for k, v in raw.items() if k in CFG_KEYS}
    if "D" in raw:
        for k in ("D1", "D2", "D3"):
            out.setdefault(k, raw["D"])
    # 제품B 발생량이 최소·최대 두 칸이던 때의 값은 그 중간값 한 칸으로
    if "B_KG" not in out and ("B_MIN" in raw or "B_MAX" in raw):
        _lo = float(raw.get("B_MIN", raw.get("B_MAX"))); _hi = float(raw.get("B_MAX", raw.get("B_MIN")))
        out["B_KG"] = round((_lo + _hi) / 2.0, 1)
    return out


def prod_actual_map(cur, m0, m1, tcap):
    """달마다의 생산 실적(kg) — **화면 어디서나 같은 값을 쓰는 단 하나의 자.** {달번호: kg}

       우선순위: 배치별 표(실데이터 모드) > 일자별 표(적은 날이 있는 달) > 자동 집계.
       자동 집계는 지난 달이면 만들 때 낸 월별 집계(`actual_monthly`), 이번 달(`cur`)이면
       `m0~m1` 창에서 `tcap`(오늘) 전에 충진이 끝난 배치의 산출량 합이다.
       첫 화면(생산량·달성률·누적·월별 그래프)과 제품 재고 흐름이 **같은 함수**를 본다 — 따로
       세면 같은 달 생산량이 두 화면에서 다른 수가 된다."""
    am = d.get("actual_monthly", {})
    fp = lambda mm: mm.get("prod", 0) + mm.get("prodB", 0)
    cur_act = round(sum(yield_of(b["batch"], cfg)[0] for b in d["actual"]
                        if b["lane"] == "FILL" and m0 <= b["end"] < m1 and b["end"] < tcap))
    out = {m: (cur_act if m == cur else round(fp(am.get(str(m), {})))) for m in range(cur + 1)}
    # **사람이 적은 것이 이긴다** — 배치별이 가장 앞, 다음이 일자별. 배치별은 실데이터 모드에서만
    #   (예시 모드의 실적·수율은 배치 리포트까지 한 덩어리로 맞물려 있다).
    for m, v in daily_prod_by_month().items():
        out[m] = v
    if SRC != "plan_actual.json":
        for m, v in batch_prod_by_month().items():
            out[m] = v
    return out


def year_months(year):
    """그 해에 드는 달 번호들. 달력이 두 해에 걸쳐도(이월 배치 때문에) 표는 **한 해**만 본다."""
    return [m for m in range(len(A.MONTH_LABEL)) if month_key(m).startswith("%04d-" % year)]


def build_product_flow():
    """제품 재고 흐름 = 기초 + 생산 − 출하 → 기말, 그 해 달마다.

       · **기초 = 설정 > 생산 실적의 '전년 이월 재고'**(그 해). 예시 모드에서만 제품 재고표(CSV)의
         지금 재고를 출발점으로 쓴다 — 실데이터에서 더미 CSV 를 보면 있지도 않은 재고가 선다.
       · 생산 = 지난 달·이번 달은 실적(`prod_actual_map` — 첫 화면과 같은 값), 다음 달부터 생산계획.
       · 출하 = 지난 달은 일자별 표의 출하(판매실적), 다음 달부터 판매계획. 안 넣은 달은 0
         (모르는 것을 지어내지 않는다)."""
    plan_sell, act_sell = load_sales_plan(), load_sales_actual()
    sp = d.get("prod_plan", {})
    real = (SRC != "plan_actual.json")
    year = int(month_key(CUR)[:4])
    months = year_months(year) or list(range(min(12, len(A.MONTH_LABEL))))
    _, carry = load_daily_doc()
    if real:
        begin = float(carry.get(str(year), 0.0))
        src = "이월" if str(year) in carry else "없음"
    else:
        try:    # 예시 모드 — 지금 창고에 있는 FP 본품 재고를 출발점으로
            begin = float(next((r["stock_kg"] for r in PRODUCT.build()["rows"] if "A" in r["product"]), 0))
        except Exception:
            begin = 0.0
        src = "예시"
    pa = prod_actual_map(CUR, MON0, MON1, today)
    srows, tday = ship_rows(), _ship_day(today)   # 출하 엑셀의 캔 — 있으면 지난 달마다 월말 캔 재고를 옆에 두어 기말과 견준다(재고 대사 — 현장 2026-10-28)
    rows = []
    for m in months:
        # 생산·출하 모두 '지나간 달과 이번 달은 실적, 다음 달부터는 계획'으로 잡는다(같은 기준이라야 재고가 말이 된다)
        past = m <= CUR
        made = round(pa.get(m, 0)) if past else int(_plan_kg(sp.get(str(m))))
        sold = round(act_sell.get(str(m), 0)) if past else round(plan_sell.get(str(m), 0))
        end = begin + made - sold
        row = dict(m=m, label=A.MONTH_LABEL[m], begin=round(begin), made=made,
                   sold=sold, end=round(end), past=(m < CUR), cur=(m == CUR),
                   sold_src=("실적" if past else "계획"),
                   short=(end < 0))                 # 재고가 마이너스 = 판매를 못 맞춤
        if srows and past:                          # 캔 재고(월말 · 이번 달은 오늘) = 충진했고 아직 안 나간 캔의 충전량 합 · 차이 = 기말 − 캔 재고
            yk, mk2 = (int(x) for x in month_key(m).split("-"))
            mend = min(datetime.date(yk + (mk2 == 12), (mk2 % 12) + 1, 1) - datetime.timedelta(days=1), tday)
            row["can_stock"] = _ship_stock_at(mend, srows); row["diff"] = round(end - row["can_stock"])
        rows.append(row)
        begin = end
    return dict(rows=rows, year=year, begin_src=src)


def product_stock_view():
    """창고 > 제품 재고 카드가 보는 것.

       예시 모드는 제품 재고표(CSV)다. **실데이터 모드는 설정 > 생산 실적에서 계산한다** —
       전년 이월 + 생산 − 출하. 사내 MES 에는 제품 재고 표가 없고, 사람이 적은 것이 곧 재고다.
       CSV 를 그대로 보여 주면 있지도 않은 제품·안전재고·입출고 날짜가 실측처럼 선다."""
    if SRC == "plan_actual.json":
        v = PRODUCT.build()
        if ship_rows():                      # 출하 엑셀을 올렸으면 달마다의 흐름과 캔 재고 대사 표를 함께(예시 재고표와 견주는 참고)
            fl = build_product_flow(); v.update(flow=fl["rows"], year=fl["year"], begin_src=fl["begin_src"])
        return v
    flow = build_product_flow()
    upto = [r for r in flow["rows"] if r["past"] or r["cur"]]
    stock = upto[-1]["end"] if upto else 0
    made = sum(r["made"] for r in upto)
    sold = sum(r["sold"] for r in upto)
    return dict(rows=[dict(product="CpHf (FP)", grade="본품", stock_kg=round(stock), safety_kg=0,
                           location="설정 > 생산 실적에서 계산", last_in="", last_in_kg=round(made),
                           last_out="", last_out_kg=round(sold), note="", light="green")],
                total_kg=round(stock), computed=True, flow=flow["rows"], year=flow["year"],
                begin_src=flow["begin_src"])


def plant_view():
    """6공장 통합 현황(plant.html) 한 벌 — 제품 A(CpHf)는 이 서버의 실적 막대·대시보드 집계에서, 나머지는 plant.py 의 예시 값.
       달력·오늘·산출량·원단위 식을 이 서버 것으로 넘겨 CpHf 화면과 같은 배치·같은 생산량이 되게 한다.
       A 의 이월 재고 = 제품 재고 흐름의 연초 기초(CpHf 창고 › 제품 재고와 같은 출발점).
       배치 진행 현황은 사람이 적은 칸(저장소 문서 plant_progress)이다."""
    pf = HISTORY.get("product_flow") or []
    v = PLANT.build(dict(
        start=A.START_DATE, ms=A.MS, labels=A.MONTH_LABEL, cur=CUR, today_h=today,
        blocks=d.get("actual", []), dash=HISTORY.get("dash") or build_dashboard_data(),
        raw=RAW_PER_BATCH, bkg=_batch_kg(), yb=float(cfg["YIELD_B"]), sd=_sd, theory=theory_kg, hf_key="MX-40",
        carry_a=(pf[0].get("begin", 0) if pf and isinstance(pf[0], dict) else 0),
        real=(SRC != "plan_actual.json"), progress=ST.doc(PLANT.PROGRESS_DOC, {})))
    v["home"] = "plant" if PLANT_HOME else "cphf"     # 화면이 'CpHf 대시보드' 바로가기를 둘지(데일리 리포트만 쓰는 판은 없다)
    return v


_mcmp_cache = {}


MCMP_PAD_D = 5           # 월별 간트에서 그 달 앞뒤로 더 보여줄 날짜 수.
#   **화면(viz.js MG.PAD)과 같은 값이어야 한다.** 여기서 더 넓게 잘라 보내면 화면에 없는 날짜의
#   막대가 그림 왼쪽 밖(설비 이름칸) 좌표로 그려져 이름을 덮는다.


def _month_blocks(blocks, m):
    """m월 간트에 그릴 막대만 골라 화면에 필요한 항목만 남긴다.
       그 달과 조금이라도 겹치면 포함하고(달 경계에 걸친 배치도 보여야 함), 화면 밖으로는
       삐져나가지 않게 잘라 둔다. 달 경계에서 딱 자르면 월초·월말 배치가 토막나 보여
       앞뒤로 `MCMP_PAD_D`일씩 더 보여준다(생산 스케줄 간트와 같은 방식)."""
    pad = MCMP_PAD_D * 24
    w0, w1 = max(A.MS[0], A.MS[m] - pad), min(A.MS[-1], A.MS[m + 1] + pad)
    out = []
    for b in blocks or []:
        s0, e0 = b.get("start"), b.get("end")
        if s0 is None or e0 is None or e0 <= w0 or s0 >= w1:
            continue
        out.append(dict(lane=b.get("lane"), batch=b.get("batch"), kind=b.get("kind"),
                        # stream(A/B) — 필터·용매제거·Pre정제는 설비가 한 대라 설비 이름에 A/B가 없다.
                        #   이 값을 빼면 같은 배치의 A분·B분이 화면에서 구분되지 않아 같은 번호가 두 번 찍힌다.
                        stream=b.get("stream"),
                        start=max(s0, w0), end=min(e0, w1),
                        cut=(s0 < w0 or e0 > w1)))       # cut = 달 경계에서 잘린 막대인지
    out.sort(key=lambda x: (x["lane"] or "", x["start"]))
    return out


def _new_batch_names(order, first_start, asof_h, used=()):
    """신규 배치('신규1'…, 합성 착수 순)에 실제 이름을 붙인다 — 생산계획 탭(`_process_fwd`)과 월초 계획(`_name_new`)이 같은 자를 쓴다.
       **해 접두는 그 배치의 합성이 들어가는 해**다(현장: 26년에 들어간 배치는 27년까지 만들어도 26년 배치). 번호는 해마다 따로 —
       그 해에서 기준시점(asof_h) 전에 시작한 실적의 마지막 번호 다음부터. 기준시점 앞에 그 해 실적이 없으면 그 뒤 실적의 첫 번호 바로
       앞부터(달력 첫 달 — 예시 1월 실적이 26#30 부터라 계획도 거기에 맞춘다), 그 해 실적이 아예 없으면(새해) 1번부터.
       전에는 이월 번호의 최대(없으면 60) 다음부터 오늘의 해로만 붙여, 이월이 없는 때는 실적 번호와 겹치고 해를 넘기면 26#83 뒤 신규가
       27#84 가 됐다. used = 이미 쓰이는 이름(사람이 적은 것) — 건너뛴다."""
    before, after = {}, {}
    for b in d.get('actual', []):
        nm = str(b.get('batch') or '')
        m = re.match(r'^(\d{2})#(\d+)[A-Z]?$', nm)
        if not m or not A.is_batch(nm):
            continue
        yy, n = m.group(1), int(m.group(2))
        if float(b.get('start') or 0) < asof_h:
            before[yy] = max(before.get(yy, 0), n)
        else:
            after[yy] = min(after.get(yy, 10 ** 9), n)
    last = {yy: before.get(yy, after[yy] - 1 if yy in after else 0) for yy in set(before) | set(after)}
    used, out = set(used or ()), {}
    for bn in order:
        yy = '%02d' % A.yy(first_start[bn])
        n = last.get(yy, 0) + 1
        while '%s#%d' % (yy, n) in used:
            n += 1
        out[bn] = '%s#%d' % (yy, n)
        used.add(out[bn])
        last[yy] = n
    return out


def _name_new(blocks, asof_h):
    """계획 결과 안의 '신규1·신규2…'(아직 번호를 못 받은 배치)에 실제 배치번호를 붙인다 — `_new_batch_names`(해 접두 = 합성이 들어가는 해,
       번호는 그 해 기준시점 앞 실적의 마지막 다음부터). _process_fwd가 생산계획 탭에서 하는 일과 같다 — 월별 비교 간트에도 같은 이름이 나가야 한다."""
    order, first = [], {}
    for b in sorted(blocks, key=lambda x: x['start']):
        bn = str(b.get('batch', ''))
        if bn.startswith('신규') and bn not in first:
            first[bn] = float(b['start']); order.append(bn)
    rename = _new_batch_names(order, first, asof_h)
    for b in blocks:
        if str(b.get('batch', '')) in rename:
            b['batch'] = rename[str(b['batch'])]


def _actual_wip(m):
    """m월의 실적 WIP(h) — **그 달 안에 실제로 발생한** 대기의 합.
       생산계획 탭 KPI '총 대기'와 같은 정의(wait_in)라 사과 대 사과로 견줄 수 있다.
       '그 달에 완료된 배치'로 묶지 않는다 — 8월에 기다리다 9월에 끝난 배치의 8월 몫이 9월로 넘어가면
       간트에 보이는 빈칸과 표의 숫자가 어긋난다."""
    return R.wait_in(d["actual"], A.MS[m], A.MS[m + 1], max_h=drain_h(), drop=load_drains())


WIP_HIST_DOC = "wip_hist"


def _wip_doc():
    """기록 문서 이름 — **실적 원본마다 따로**. 예시(더미)와 사내 실적은 다른 세계라 한 문서에 쓰면 한쪽 값이
       다른 쪽을 덮는다(로컬에서 8002·8003 을 같이 띄우면 실제로 그랬다). 기본 더미는 'wip_hist', 다른 원본은
       'wip_hist:<파일 이름>'."""
    base = os.path.splitext(os.path.basename(SRC))[0]
    return WIP_HIST_DOC if SRC == "plan_actual.json" else WIP_HIST_DOC + ":" + base


def _ym(m):
    """달 번호(달력 전체 기준) → (연도, 그 해의 달 0~11). 달력이 두 해에 걸치면 12번째 칸부터는 다음 해다."""
    k = A.START_DATE.month - 1 + m
    return A.START_DATE.year + k // 12, k % 12


def _month_key(m):
    """달 번호(달력 전체 기준) → "YYYY-MM" — 저장소의 달별 문서가 쓰는 열쇠와 같은 모양."""
    y, mo = _ym(m)
    return "%04d-%02d" % (y, mo + 1)


WIP_W = 2      # 대기를 세는 자의 판 — 2 = 대기한 시간을 모두 센다(2026-10-24 · 1 = 합류 전 A·B 라인 대기를 절반씩)


def _wip_hist_build(with_plan=False):
    """달마다 총 대기(WIP)가 얼마였는지 — 저장소 문서(wip_hist)에 쌓아 두고 돌려준다. {"YYYY-MM": {...}}
       h      = 그 달 안에 **실제로 발생한** 대기 합(h). 생산계획 탭 KPI·월 성적표 '재공'과 같은 자(wait_in).
       by     = 종류별 내역 {일반, 제품B}. 계획 쪽 내역(신규·제품B·이월)과 이름이 다른 이유: 실적엔 신규/이월 구분이 없다.
       part   = 진행 중인 달(오늘까지만 센 값)인가.
       plan_h = 그 달 1일 0시 계획이 그 달 안에 생길 것으로 본 대기(월초 스냅샷 — build_month_compare 의 wip_plan).
                달마다 시뮬 1회라 무거워 with_plan 일 때만 채우고, **한 번 적힌 값은 그대로 둔다** — 월초의 계획은
                그때의 사실이라 나중에 다시 계산해 바뀌면 안 된다.
       wv     = 대기를 세는 자의 판(`WIP_W`). 자가 바뀌면 그 판이 아닌 기록의 월초 계획 값을 한 번 다시 잰다 — 계획은 그 시각에 알던 실적으로
                다시 세우므로 같고, 재는 자만 실적과 맞춘다(안 하면 실적은 새 자, 월초 계획은 옛 자로 '차이'가 어긋난다).
       지난 해 달은 그 해 실적 파일이 바뀌어도 기록이 남는다(score_hist 와 같은 이유 — 1월에 작년 12월을 나란히 본다)."""
    hist = ST.doc(_wip_doc()) or {}
    if not isinstance(hist, dict):
        hist = {}
    drops, gap = load_drains(), drain_h()
    _nm = lambda b: str(b.get("batch", "") or "")
    names_B = {_nm(b) for b in d["actual"] if _nm(b).startswith("제품B")}
    names_N = {_nm(b) for b in d["actual"]
               if b.get("kind") != "maint" and _nm(b) and _nm(b) not in names_B and not _nm(b).lower().startswith("nan")}
    now_s = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    for m in range(len(A.MS) - 1):
        if A.MS[m] >= today:
            break                                    # 아직 시작도 안 한 달은 기록하지 않는다
        done = m < CUR
        hi = A.MS[m + 1] if done else min(A.MS[m + 1], today)
        if hi <= A.MS[m]:
            continue
        src = d["actual"] if done else [b for b in d["actual"] if b["start"] < today]   # 진행 중인 달은 오늘까지(§실적은 오늘까지다)
        # 실적이 한 건도 없는 달은 적지 않는다 — 사내 실적은 수집을 시작한 달부터만 있어서, 그 앞 달에 0h 와 월초 계획을
        #   적으면 '대기가 없던 달'처럼 읽힌다(실제로는 기록이 없는 달이다).
        if not any(b["start"] < hi and b["end"] > A.MS[m] and b.get("kind") != "maint" for b in src):
            continue
        h = R.wait_in(src, A.MS[m], hi, max_h=gap, drop=drops)
        by = {}
        for k, sel in (("일반", names_N), ("제품B", names_B)):
            if sel:
                v = R.wait_in(src, A.MS[m], hi, sel, max_h=gap, drop=drops)
                if v:
                    by[k] = round(float(v), 1)
        rec = dict(hist.get(_month_key(m)) or {})
        if rec.get("wv") != WIP_W:
            rec.pop("plan_h", None)                   # 옛 자로 잰 월초 계획 대기 — 아래(with_plan)에서 새 자로 다시 잰다
        rec.update(h=round(float(h), 1), by=by, part=(not done), at=now_s, m=m, wv=WIP_W)
        if with_plan and rec.get("plan_h") is None:
            try:    # 월초 스냅샷 계획(월별 계획 vs 실적 표와 같은 함수) — 그 달 목표가 없으면 세우지 않는다
                _sp = {int(k): _plan_kg(v) for k, v in d.get("prod_plan", {}).items()}
                if _sp.get(m):
                    _pp = _month_start_plan(m, _sp)
                    rec["plan_h"] = round(float(R.wait_in(_pp.blocks, A.MS[m], A.MS[m + 1])), 1)
            except Exception:
                pass
        hist[_month_key(m)] = rec
    try:
        ST.put_doc(_wip_doc(), hist)
    except Exception:
        pass                                          # 기록 실패가 화면을 막을 이유는 없다
    return hist


SCORE_HIST_DOC = "score_hist"


def _month_scores():
    """월 성적표가 쓰는 **원값**을 달마다 낸다 — 달성·수율·품질·재공·병목 가동.
       점수(0~10)로 바꾸는 것은 화면이 한다(기준을 바꿔도 기록은 그대로 쓰려고 원값만 남긴다).

       여기서 내는 이유: 화면에서 계산하면 그 해 데이터가 사라지는 순간(연도가 바뀌면 실적 파일이
       새 해로 갈린다) 지난해 성적을 다시 만들 수 없다. 서버가 달마다 원값을 파일에 쌓아 두면
       내년 1월에도 올해 12월과 나란히 볼 수 있다.

       리드타임 준수 = 계획 리드타임 ÷ 그 달 완료된 배치의 실제 소요시간(첫 착수→충진 완료)의 평균.
       **목표 크기에 휘둘리지 않는다** — 분모가 그 배치의 실제 소요이고 분자는 설정에서 나오는 상수라,
       목표가 작은 달이라고 값이 흔들리지 않는다. 병목 점유율(util)도 기록에는 남긴다(지난 기록과의
       호환 · 참고용)지만 성적표 축에서는 쓰지 않는다: 목표가 작은 달에 분모가 같이 작아져 값이
       터지고(실측 234%), 대부분의 달이 100%를 넘겨 만점으로 눌려 축이 정보를 주지 못했다."""
    CUR = A.month_index(today)
    # 배치별 실제 소요 — 첫 착수부터 충진 완료까지. 제품B는 여정이 짧아 같은 잣대로 못 잰다.
    LEAD = R.lead_time(cfg)
    span = {}
    for b in hist_actual:
        nm = str(b.get('batch') or '')
        if not nm or b.get('kind') == 'maint' or nm.startswith('제품'):
            continue
        sp = span.setdefault(nm, [float('inf'), None])
        sp[0] = min(sp[0], float(b['start']))
        if b.get('lane') == 'FILL':
            sp[1] = float(b['end'])
    dash = HISTORY.get('dash') or build_dashboard_data()
    mp = {x['m']: x for x in (dash.get('month_perf') or [])}
    # 품질 — 분류(공정 단계)×항목마다 3σ를 따로 잡고, 달마다 이탈 수와 '중심에서의 여유(σ)'를 센다
    CH = ('assay', 'resid_a', 'imp_d_1', 'imp_d_2', 'imp_z_1', 'imp_z_2', 'apha')
    rows = [] if _hidden("quality") else (pqc_build(A.START_DATE + datetime.timedelta(days=today / 24)).get('rows') or [])
    lim, qc = {}, {}
    for ch in CH:
        by = {}
        for r in rows:
            if r.get(ch) is not None:
                by.setdefault(r.get('cat'), []).append(float(r[ch]))
        for cat, vs in by.items():
            if len(vs) >= 2:
                mu = sum(vs) / len(vs)
                sd = (sum((v - mu) ** 2 for v in vs) / len(vs)) ** 0.5 or abs(mu) * 0.02 or 1e-9
                lim[(cat, ch)] = (mu, sd)
    for r in rows:
        # 분석일의 연·월을 달력 칸 번호로 — 달력이 두 해에 걸치면(사내 실적) 다음 해 달도 제 칸에 든다.
        #   달력 밖(연말 배치의 분석일이 이듬해로 넘어간 것 등)은 뺀다
        try:
            ds = str(r.get('date'))
            m = (int(ds[:4]) - A.START_DATE.year) * 12 + int(ds[5:7]) - A.START_DATE.month
            if not 0 <= m < len(A.MS) - 1:
                continue
        except Exception:
            continue
        for ch in CH:
            st = lim.get((r.get('cat'), ch))
            if not st or r.get(ch) is None:
                continue
            c = qc.setdefault(m, dict(n=0, bad=0, zsum=0.0, zn=0))
            c['n'] += 1
            z = abs((float(r[ch]) - st[0]) / st[1])
            if z > 3:
                c['bad'] += 1
            else:
                c['zsum'] += z; c['zn'] += 1
    # 병목 가동 — 실제 Pre정제 점유 ÷ 그 달 목표를 만드는 데 필요한 점유
    per_batch = 2 * float(cfg.get('PRE', 48))            # 한 배치가 Pre정제를 잡는 시간(A분 + B분)
    ykg = float(cfg.get('YIELD_PROD', 250)) or 250
    tgt = {int(k): float(v) for k, v in (d.get('prod_plan') or {}).items() if str(k).isdigit()}
    out = {}
    for m in range(0, len(A.MS) - 1):
        w0, w1 = A.MS[m], A.MS[m + 1]
        if w0 >= today:
            break                                        # 아직 시작도 안 한 달은 기록하지 않는다
        hi = min(w1, today)
        busy = sum(max(0.0, min(float(b['end']), hi) - max(float(b['start']), w0))
                   for b in hist_actual if b.get('lane') == 'PRE')
        need = (tgt.get(m, 0) / ykg) * per_batch * ((hi - w0) / (w1 - w0) if w1 > w0 else 1)
        x = mp.get(m) or {}
        c = qc.get(m)
        out[m] = dict(
            ach=(x.get('ach') if x.get('plan') else None),
            yld=(x.get('yld') if (x.get('prod') or 0) > 0 else None),
            # z는 **규격 안 측정치**의 평균이라, 연간으로 합칠 때 전체 수(n)로 가중하면 이탈이 많은
            #   달이 부당하게 무거워진다. 그 수(zn)를 함께 남겨 화면이 제대로 가중하게 한다.
            qc=(dict(bad=(100.0 * c['bad'] / c['n']) if c['n'] else None,
                     z=(c['zsum'] / c['zn']) if c['zn'] else None, n=c['n'], zn=c['zn']) if c else None),
            wip=(_actual_wip(m) if m < CUR else _actual_wip_sofar(m)),
            # 병목 가동률 = 그 설비가 실제로 붙잡힌 시간 ÷ 그 기간. 생산계획 탭이 앞으로의 달에
            #   쓰는 R.bottleneck_util과 분모를 같게 맞춘다 — 예전에는 여기만 '목표 소요시간'으로
            #   나눠서, 목표가 작은 달(1월 500kg)에 분모가 같이 작아져 233.6% 같은 값이 나왔다.
            #   같은 이름표를 단 두 값이 서로 다른 것을 재고 있었다.
            util=(round(100.0 * busy / (hi - w0), 1) if hi > w0 else None),   # 참고용 기록(축에는 안 쓴다)
            lead=_lead_keep(span, LEAD, w0, hi),
            lead_n=sum(1 for v in span.values() if v[1] is not None and w0 <= v[1] < hi),
            part=(m == CUR), prod=x.get('prod'), plan=x.get('plan'))
    return out


def _lead_keep(span, lead, w0, hi):
    """그 달 충진을 끝낸 배치들의 '계획 리드타임 ÷ 실제 소요' 평균(%). 100%면 계획한 속도 그대로."""
    rs = [lead / (v[1] - v[0]) * 100.0 for v in span.values()
          if v[1] is not None and w0 <= v[1] < hi and v[1] > v[0]]
    return round(sum(rs) / len(rs), 1) if rs else None


def _score_doc():
    """기록 문서 이름 — **실적 원본마다 따로**(wip_hist 와 같은 이유: 예시와 사내 실적을 한 문서에 쓰면 서로 덮는다)."""
    base = os.path.splitext(os.path.basename(SRC))[0]
    return SCORE_HIST_DOC if SRC == "plan_actual.json" else SCORE_HIST_DOC + ":" + base


def _score_hist_merge(cal_scores):
    """연도별 월 성적 기록 {"2026": {"9": {...}}} — 이번 달력의 달을 갱신해 두고, 달력 밖(지난 연도) 기록은 그대로 읽어 돌려준다.
       이렇게 쌓아 두면 해가 바뀐 뒤에도 지난해 달과 나란히 볼 수 있다(1월에 작년 12월 비교).
       열쇠는 **실제 연도와 그 해의 달(0~11)** 이다 — 달력 칸 번호를 그대로 쓰면 두 해에 걸친 달력(사내 실적)에서 다음 해 달이
       '지난해 13~22월'로 적힌다. 그렇게 적힌 옛 칸(12 이상)은 읽을 때 버린다(이번 달력에서 다시 계산해 제 칸에 적힌다)."""
    hist = ST.doc(_score_doc()) or {}
    if not isinstance(hist, dict):
        hist = {}
    hist = {yy: {k: v for k, v in mm.items() if str(k).isdigit() and int(k) < 12}
            for yy, mm in hist.items() if isinstance(mm, dict)}
    fresh = set()
    for m, v in cal_scores.items():
        y, mo = _ym(int(m))
        hist.setdefault(str(y), {})[str(mo)] = v           # 진행 중인 달도 남긴다(part 표시로 구분)
        fresh.add((str(y), str(mo)))
    # 이번에 다시 계산하지 않은 기록은 이미 끝난 달이다 — 기록될 당시 '진행 중'이었던 달이 그대로 남으면 연간 합산에서 영원히 빠진다
    for yy, mm in hist.items():
        for k, v in mm.items():
            if (yy, k) not in fresh and isinstance(v, dict):
                v['part'] = False
    hist = {yy: mm for yy, mm in hist.items() if mm}
    try:
        ST.put_doc(_score_doc(), hist)
    except Exception:
        pass                                              # 기록 실패가 화면을 막을 이유는 없다
    return hist


# ── 드레인(중간에 빼낸 배치) 판정 기준 ────────────────────────────────
#   현장은 배치를 공정 중간에서 빼내는 일이 있는데 MES 에는 그런 구간이 없다. 그래서 데이터만 보면
#   '다음 설비를 오래 기다린 것'과 '빼내서 애초에 안 이어진 것'이 똑같이 생겼고, 둘 다 대기로 그려져
#   간트에 몇 주짜리 빨간 줄이 남는다.
#   하나씩 손으로 표시하기엔 양이 많아 **기준 하나로 가른다** — 대기가 이 시간을 넘으면 드레인으로 본다.
#   기준을 넘긴 자리는 대기로 세지 않는다: 그 시간을 '기다린 시간'으로 세면 WIP·리드타임이 실제보다
#   부풀고, 줄일 수 있는 대상도 아니다(설비가 밀린 것이 아니라 물질이 빠진 것이다).
#   기준값은 설계 배치타임 중 가장 긴 것(66h)의 두 배를 넘는 자리라, 정상적인 대기와 섞이지 않는다.
# 자동 제외 기준 — **시간**으로 잰다. 설계 대비 배수로 재면 공정마다 기준이 달라져
#   '이건 왜 빠지고 저건 왜 남았나'를 사람이 설명할 수 없다. 값은 화면(설정 > 배치 정리)에서
#   바꾸고 저장소에 남는다 — 현장마다 '너무 길다'의 기준이 다르다.
DRAIN_WAIT_H = 100.0     # 대기(WIP)가 이 시간을 넘으면 중간에 빼낸 것으로 본다
AUTO_RULE_DOC = "auto_rule"   # 사람이 바꾼 기준 — {"long_h": …, "drain_h": …}
LONG_BAR_H = 200.0       # 막대가 이 시간을 넘으면 끝 시각이 안 찍힌 기록으로 본다
NONUM_PREFIX = "nan"     # 배치번호를 못 읽은 기록에 설비가 남기는 말


def norm_batch(name):
    """배치번호 표기 통일 — 앞뒤 공백을 떼고 **대문자**로. 현장이 'Re'·'RE'·'re' 를 섞어 적어 같은
       배치가 둘로 보였다(26#Re28 과 26#RE28). 수집기도 같은 규칙으로 저장하지만(`mes_pull.norm_batch`),
       전에 받아 둔 파일·예시 파일·사람이 적은 문서(정정·제외·드레인·생산량·투입)에도 같은 자를 댄다.
       번호가 없는 자리 이름(nan-…)은 번호가 아니라 그대로 둔다.
       **번호 뒤의 '.0' 은 뗀다** — 배치번호 태그 값이 숫자로 쌓여 '36.0' 으로 읽히면 '26#36.0' 이 '26#36' 과 다른 배치가 됐다(사내 2026-10-22 간트의
       정제 줄 '31.0'·'36.0'). 정수 뒤 '.0'(…'.000')만 떼고 '36.5' 처럼 다른 소수는 그대로 둔다."""
    s = str(name if name is not None else "").strip()
    return s if s.lower().startswith(NONUM_PREFIX) else re.sub(r"(\d)\.0+(?!\d)", r"\1", s.upper())


def _norm_key(k):
    """'배치|설비|…' 꼴 열쇠의 배치 부분만 통일한다(드레인·공정 제외 열쇠)."""
    p = str(k if k is not None else "").split("|")
    p[0] = norm_batch(p[0])
    return "|".join(p)


def _norm_batch_names(dd):
    """실적·계획·구간·집계 표의 배치 이름을 전부 통일한다 — 읽어 온 직후 한 번."""
    for key in ("actual", "plan"):
        for b in dd.get(key) or []:
            if isinstance(b, dict) and b.get("batch") is not None:
                b["batch"] = norm_batch(b["batch"])
    mes = dd.get("mes") if isinstance(dd.get("mes"), dict) else None
    if mes:
        for key in ("segments", "purify_weight", "feed_weight", "batch_vote", "trend", "entries"):
            for r in mes.get(key) or []:
                if isinstance(r, dict) and r.get("batch") is not None:
                    r["batch"] = norm_batch(r["batch"])
        for r in mes.get("entries") or []:             # 배치 기록에 적힌 번호도 같은 자('26#36.0' → '26#36')
            if isinstance(r, dict) and r.get("batch_no"):
                r["batch_no"] = norm_batch(r["batch_no"])
        for r in mes.get("batch_vote") or []:          # 배치번호 규칙의 값도
            if isinstance(r, dict) and r.get("held_name"):
                r["held_name"] = norm_batch(r["held_name"])
OPEN_EPS_H = 0.1         # 진행 중 막대를 오늘보다 이만큼 뒤로 — 화면에는 안 보이는 폭이다
AUTO_KEEP_DOC = "auto_keep"   # 자동 제외를 사람이 푼 목록 — {"batches": [...], "steps": [...]}


def load_auto_rules():
    """자동 제외 기준(h)과 **자동 규칙을 쓸지** — 사람이 바꾼 값이 있으면 그것, 없으면 기본값.
       auto_drain=대기 기준을 넘긴 자리를 자동으로 드레인으로 볼지 · auto_drop=번호 없음·긴 막대를 자동으로 뺄지.
       현장이 '지금 데이터를 기준으로 가고, 기준을 넘는 것은 내가 직접 드레인으로 빼겠다'고 하면 끈다 —
       끄면 사람이 찍은 것만 본다(지금까지 자동으로 처리한 것은 `freeze_auto_rules` 가 손으로 찍은 것으로 옮긴다)."""
    v = ST.doc(AUTO_RULE_DOC) or {}
    out = dict(long_h=LONG_BAR_H, drain_h=DRAIN_WAIT_H, auto_drain=True, auto_drop=True)
    if isinstance(v, dict):
        for k in ("long_h", "drain_h"):
            try:
                x = float(v.get(k))
                if x > 0:
                    out[k] = x
            except (TypeError, ValueError):
                pass
        for k in ("auto_drain", "auto_drop"):
            if k in v:
                out[k] = bool(v[k])
    return out


def save_auto_rules(long_h, drain_h, auto_drain=None, auto_drop=None):
    cur = load_auto_rules()
    ST.put_doc(AUTO_RULE_DOC, {"long_h": float(long_h), "drain_h": float(drain_h),
                               "auto_drain": cur["auto_drain"] if auto_drain is None else bool(auto_drain),
                               "auto_drop": cur["auto_drop"] if auto_drop is None else bool(auto_drop)})


def drain_h():
    """지금 쓰는 대기 기준(h). 한 자리에서 읽어야 간트·KPI·배치 정리가 같은 값을 본다.
       자동 드레인을 껐으면 무한 — 어떤 대기도 저절로 드레인이 되지 않고, 사람이 찍은 것만 빠진다."""
    r = load_auto_rules()
    return r["drain_h"] if r["auto_drain"] else float("inf")


def _raw_actual():
    """원본 파일의 실적(뺀 것까지) — 배치 이름은 통일한 표기(대문자)로. 배치 정리·굳히기가 본다."""
    try:
        raw = json.load(open(SRC, encoding="utf-8")).get("actual") or []
    except Exception:
        return list(d.get("actual", []))
    for b in raw:
        if isinstance(b, dict) and b.get("batch") is not None:
            b["batch"] = norm_batch(b["batch"])
    return raw


def freeze_auto_rules():
    """**지금 상태로 굳힌다** — 자동으로 뺀 것·자동으로 드레인으로 본 것을 손으로 찍은 것으로 옮기고
       자동 규칙을 끈다. 그 뒤로 화면은 그대로이고, 새로 들어오는 이상 기록은 사람이 판단한다.
       (현장: '과거 이상 데이터는 걸러냈으니 이 데이터를 기준으로 가고, 앞으로 대기 기준을 넘는 것은
       내가 따로 드레인으로 빼겠다.')"""
    abat, asteps, _why = auto_drop(_raw_actual())
    ex_b, ex_s = load_excluded()
    save_excluded(ex_b | abat, ex_s | asteps)
    keys = set(load_drains())
    for w in HISTORY.get("act_waits") or []:
        if w.get("drain") and not w.get("by_hand"):
            keys.add(w["key"])
    save_drains(keys)
    cur = load_auto_rules()
    save_auto_rules(cur["long_h"], cur["drain_h"], auto_drain=False, auto_drop=False)
    return dict(batches=sorted(abat), steps=sorted(asteps), drains=sorted(keys))


def load_keeps():
    """자동 제외를 **사람이 되살린** 목록. 규칙이 뭉툭해서 필요한 것까지 뺐을 때 푸는 길이다."""
    v = ST.doc(AUTO_KEEP_DOC) or {}
    try:
        return ({norm_batch(x) for x in (v.get("batches") or [])},
                {_norm_key(x) for x in (v.get("steps") or [])})
    except AttributeError:
        return set(), set()


def save_keeps(batches, steps):
    ST.put_doc(AUTO_KEEP_DOC, {"batches": sorted(batches), "steps": sorted(steps)})


def auto_drop(blocks):
    """**규칙으로 자동 제외할 것**을 고른다 — 사람이 매번 손으로 빼지 않게.

       기록이 잘못 남은 자리는 세 모양으로 온다. 셋 다 '데이터가 이상하다'가 아니라
       '이 기록은 배치의 실제 점유가 아니다'라는 판단이고, 그래서 **되돌릴 수 있어야 한다** —
       규칙이 뭉툭해 필요한 것까지 빼면 사람이 배치 정리 화면에서 풀 수 있다.

         ① 배치번호를 못 읽은 기록(`nan…`)  서로 무관한 점유가 한 이름으로 몰린 바구니다.
            번호를 붙여 주면(번호정정.txt) 제 배치로 살아난다.
         ② 막대 길이가 기준을 넘는 것        설계 66h 짜리 공정이 1200h 로 남았다면 끝 시각이
            안 찍힌 기록이다. 그 막대가 설비 줄을 통째로 덮어 다른 배치를 가린다.
         ③ 대기가 기준을 넘는 것             다음 공정으로 안 가고 중간에 빼낸 것으로 본다.
            이건 막대를 지우는 것이 아니라 **대기에서 빼는** 것이라 드레인 쪽에서 다룬다.

       돌려주는 것: (뺄 배치 이름 집합, 뺄 공정 열쇠 집합, 왜 뺐는지)."""
    keep_b, keep_s = load_keeps()
    _ar = load_auto_rules()
    if not _ar["auto_drop"]:
        return set(), set(), {}            # 자동 제외를 껐다 — 사람이 뺀 것만 본다
    lim = _ar["long_h"]
    bat, steps, why = set(), set(), {}
    for b in blocks:
        nm = str(b.get("batch") or "")
        if not nm:
            continue
        if nm.lower().startswith(NONUM_PREFIX) and nm not in keep_b:
            bat.add(nm)
            why[nm] = "번호 없음"
            continue
        dur = float(b.get("end", 0)) - float(b.get("start", 0))
        if dur >= lim:
            k = "%s|%s|%s" % (nm, b.get("lane"), round(float(b.get("start", 0)), 2))
            if k not in keep_s:
                steps.add(k)
                why[k] = "막대 %dh (기준 %gh)" % (round(dur), lim)
    return bat, steps, why
DRAIN_DOC = "batch_drain"     # 손으로 표시한 드레인 — {"keys": ["26#31|D1|", ...]}


def _wkey(batch, lane, stream):
    """대기 구간 하나를 가리키는 열쇠 — 배치·머문 설비·라인. 시각은 넣지 않는다:
       실적을 다시 받으면 시각이 조금씩 달라지는데, 그때마다 표시가 풀리면 손으로 찍은 것이 헛일이 된다."""
    return "%s|%s|%s" % (norm_batch(batch), lane, stream or "")


def load_drains():
    v = ST.doc(DRAIN_DOC) or {}
    try:
        return {_norm_key(x) for x in (v.get("keys") or [])}   # 옛 문서의 소문자 번호도 같은 배치로
    except AttributeError:
        return set()


def save_drains(keys, why=None):
    """드레인 열쇠 목록을 통째로 갈아 끼운다. why = {열쇠: '블렌딩'|'드레인'|…} — 왜 거기서 끝냈는지(간트의 계획 막대 편집이 적는다).
       열쇠가 빠지면 그 사유도 지운다 — 사유만 남으면 되살린 공정에 '블렌딩'이라 적힌다."""
    old = ST.doc(DRAIN_DOC) or {}
    w = dict((old.get("why") or {}) if isinstance(old, dict) else {})
    w.update({_norm_key(k): str(v).strip()[:20] for k, v in (why or {}).items() if str(v).strip()})
    keys = {_norm_key(k) for k in keys}
    ST.put_doc(DRAIN_DOC, {"keys": sorted(keys), "why": {k: v for k, v in w.items() if k in keys}})


def load_drain_why():
    """{열쇠: 사유} — 배치 리포트·간트가 '드레인'이 아니라 '블렌딩'이라 말할 근거."""
    v = ST.doc(DRAIN_DOC) or {}
    try:
        return {_norm_key(k): str(x) for k, x in (v.get("why") or {}).items()}
    except AttributeError:
        return {}


_DRAIN_ORDER = ['R1', 'R2', 'FILTER', 'DRYER', 'PRE', 'D1', 'D2', 'D3', 'FILL']


def drain_stops(actual=None, with_merged=True):
    """드레인이 찍힌 배치 → **끝나는 공정 종류**. {"26#31": "D2"}

       드레인은 '이 공정에서 빼냈다(뺄 것이다)'는 뜻이라 그 뒤 공정이 오지 않는다. 계획기가 이
       표를 받아 그 배치의 뒤 공정을 잇지 않는다(`plan_simpy(stop_at=)`). 여러 공정에 찍혔으면
       가장 이른 것. 열쇠의 호기(A/B)는 안 본다 — 한 라인만 빼는 일은 없고, 뺐으면 배치가 끝이다.
       **파생 배치로 이어진 배치도 여기 든다**(`merged_into`) — 37 이 3차정제부터 37+L 로 이름을 바꿔 돌면
       37 은 2차정제에서 끝난 것이다. 안 넣으면 계획기가 37 의 3차정제·충진을 다시 짜서 같은 물질의 충진이 둘 그려진다."""
    out = {}
    for k in load_drains():
        parts = (str(k).split("|") + ["", ""])[:3]
        b, lane = parts[0], parts[1]
        kind = lane[:-2] if lane.endswith(("_A", "_B")) else lane
        if b and kind in _DRAIN_ORDER and (b not in out or _DRAIN_ORDER.index(kind) < _DRAIN_ORDER.index(out[b])):
            out[b] = kind
    for b, m in (merged_into(actual).items() if with_merged else ()):
        kind = m.get("stop")
        if kind in _DRAIN_ORDER and (b not in out or _DRAIN_ORDER.index(kind) < _DRAIN_ORDER.index(out[b])):
            out[b] = kind
    return out


# 파생 이름(37+L·36+35·Re28)을 원배치에 **자동으로 잇지 않는다** — 현장 결정(2026-10-15): 파생 이름은 그냥 독립된 배치고, 원배치(37)의
#   끝은 사람이 간트의 계획 막대를 눌러 '여기서 끝(블렌딩)'으로 찍는다(batch_drain). 이름 조각이 우연히 맞는 자리에서 자동 판정이 틀리면
#   무엇이 왜 이어졌는지 화면에서 되짚기 어렵다. True 로 두면 아래 merged_into 의 옛 판정(이름 + 시간)이 그대로 돌아온다.
LINK_DERIVED = False


def _derived_bases(name):
    """파생 배치 이름이 **이어받은** 배치 이름 후보. 현장은 물질이 이름을 바꿔 이어지면 번호를 그렇게 적는다:
         '26#29+RE28' → 29 와 RE28(=28 의 재처리)을 섞어 정제 → 후보 {'26#29', '26#RE28', '26#28'}
         '26#37+L'    → 37 에 무언가(L)를 섞음 → {'26#37'}  (번호가 아닌 조각은 배치가 아니다)
         '26#RE28'    → 28 의 재처리 → {'26#28'}
       파생 이름이 아니면(26#29 · 26#31·2 · 제품B#3 · nan-…) 빈 집합."""
    s = norm_batch(name)
    m = re.match(r"^(\d{2}#)(.+)$", s)
    if not m:
        return set()
    yy, rest = m.group(1), m.group(2)
    parts = [p.strip() for p in rest.split("+")]
    if len(parts) < 2 and not re.fullmatch(r"RE\d+", rest):
        return set()
    out = set()
    for pt in parts:
        if re.fullmatch(r"\d{2}#\d+", pt):
            out.add(pt)                 # 해가 다른 배치를 통째로 적은 조각(25#68+26#1 의 26#1)
        elif re.fullmatch(r"\d+", pt):
            out.add(yy + pt)
        elif re.fullmatch(r"RE\d+", pt):
            out.add(yy + pt)            # 재처리 배치 자체(26#RE28)
            out.add(yy + pt[2:])        # 그 원배치(26#28)
    out.discard(s)
    return out


def merged_into(actual=None):
    """파생 배치로 **이어진** 배치 → {원배치: {"to": 파생 이름, "stop": 끝난 공정 종류, "at": 그 기록이 끝난 시각}}.

       현장이 3차정제에서 다른 것을 섞거나(37+L) 재처리(Re28)하면 구간 표의 배치번호가 바뀐다. 그러면 원배치는
       그 뒤 기록이 영영 없는데, 계획기는 '아직 안 끝난 배치'로 보고 뒤 공정(3차정제·충진)을 다시 짠다 —
       간트에 37 의 충진과 37+L 의 충진이 둘 그려지고 총 대기도 그만큼 부푼다.
       판정은 **이름과 시간** 둘로 한다: ① 파생 이름에 든 번호의 배치가 실적에 있고 ② 그 배치에 충진 기록이 없고
       ③ 그 배치의 마지막 기록이 파생 배치의 첫 기록보다 앞에 끝났으면(하루 안 겹침은 허용 — 구간 표 시각은 분 단위로
       어긋난다) 이어진 것이다. 끝 시각이 안 찍힌(open) 마지막 기록은 파생 배치가 그 기록 **뒤에** 시작했으면 이어진 것으로
       본다(`_merged_cut` 이 그 기록을 파생 시작 시각에서 끊는다). 시간이 안 맞으면(파생이 먼저 시작) 번호가 같아도 잇지 않는다.
       같은 원배치를 둘이 가리키면 먼저 시작한 파생이 이긴다."""
    if not LINK_DERIVED:
        return {}
    rows = d.get("actual") if actual is None else actual
    by = {}
    for b in rows or []:
        if b.get("kind") == "maint":
            continue
        nm = str(b.get("batch") or "")
        if not nm or nm.lower().startswith(NONUM_PREFIX):
            continue
        r = by.setdefault(nm, {"s": 9e9, "e": -9e9, "e_s": 9e9, "fill": False, "last": "", "open": False})
        s0, e0 = float(b.get("start") or 0), float(b.get("end") or 0)
        r["s"] = min(r["s"], s0)
        if e0 > r["e"] or (e0 == r["e"] and s0 > r["e_s"]):
            r["e"], r["e_s"], r["last"], r["open"] = e0, s0, str(b.get("lane") or ""), bool(b.get("open") or b.get("open_cut"))
            #   open_cut = 같은 설비의 다음 기록이 들어와 끝난 것으로 본 open 기록(_carry_open) — 끝이 안 찍힌 기록이라는 사실은 같다
        if str(b.get("lane") or "").startswith("FILL"):
            r["fill"] = True
    out = {}
    for nm, r in by.items():
        for base in _derived_bases(nm):
            rb = by.get(base)
            if rb is None or rb["fill"]:
                continue
            ok = rb["e"] <= r["s"] + 24.0 or (rb["open"] and rb["e_s"] < r["s"])
            if not ok:
                continue
            prev = out.get(base)
            if prev is not None and by[prev["to"]]["s"] <= r["s"]:
                continue
            lane = rb["last"]
            kind = lane[:-2] if lane.endswith(("_A", "_B")) else lane
            out[base] = {"to": nm, "stop": kind, "at": round(min(rb["e"], r["s"]) if rb["open"] else rb["e"], 1)}
    return out


def _merged_cut():
    """파생 배치로 이어진 원배치의 **끝이 안 찍힌(open) 마지막 기록**을 파생 배치가 시작한 시각에서 끊는다.
       MES 가 37 의 2차정제 END_TIME 을 안 찍은 채 37+L 의 3차정제를 받으면, `_carry_open` 이 그 기록을 설계
       점유시간까지(그리고 오늘 뒤로) 늘려 **이미 다른 이름으로 돌고 있는 물질**이 2차정제에 아직 있는 것처럼
       그려진다. 같은 설비의 다음 기록으로 끊는 `_carry_open` 과 같은 규칙을, 설비가 달라도 이름으로 이어진 자리에 건다."""
    m = merged_into()
    n = 0
    for b in d.get("actual") or []:
        if b.get("kind") == "maint" or not b.get("open"):
            continue
        info = m.get(str(b.get("batch") or ""))
        if not info:
            continue
        cut_at = float(info["at"])
        if float(b.get("end") or 0) > cut_at + 1e-6 and float(b.get("start") or 0) < cut_at:
            b["end"] = cut_at
            b["open"] = False
            b["merged_cut"] = True
            n += 1
    return n


# 공정 종류(호기 없이) → 이름. 사유 글·드레인 표시가 쓴다 — LANE_STEP 은 R1_A 꼴 열쇠라 'R2' 를 못 찾아 글에 'R2' 가 그대로 남았다
_KIND_NAME = {'R1': '1차합성', 'R2': '2차합성', 'FILTER': '필터', 'DRYER': '용매제거', 'PRE': 'Pre정제',
              'D1': '1차정제', 'D2': '2차정제', 'D3': '3차정제', 'FILL': '충진'}
# 사람이 꽂는 일반 배치가 시작할 수 있는 공정. **용매제거는 뺀다** — 용매제거를 든 채로 Pre정제를 기다리는 자리라, 앞 배치의 A분·B분
#   사이에 끼면 앞 배치는 Pre 를 든 채 B분을 기다리고 B분은 용매제거를 기다려 서로 막힌다(필터부터 꽂으면 순번표대로 선다).
_MAN_STEPS = ('R1', 'R2', 'FILTER', 'PRE', 'D1', 'D2', 'D3', 'FILL')
# 설비 → 공정 이름. 공정 데이터는 설비가 아니라 **공정** 단위로 본다
#   (합성 A·B 두 호기가 한 공정이고, 정제는 설비 하나가 한 공정이다).
LANE_STEP = {'R1_A': '1차합성', 'R1_B': '1차합성', 'R2_A': '2차합성', 'R2_B': '2차합성',
             'FILTER': '필터', 'DRYER': '용매제거', 'PRE': 'Pre정제',
             'D1': '1차정제', 'D2': '2차정제', 'D3': '3차정제', 'FILL': '충진'}
# 사내 설비 태그 → 화면에서 무엇으로 쓰는가.
#   번호에 규칙이 있다: 끝자리 1=정제기 · 2=초류탱크 · 3=본류탱크,
#   앞자리 6=1차정제 · 7=2차정제 · 8=3차정제. (T-H063 = 1차정제 본류탱크)
#   그 규칙 밖의 둘은 따로 적는다 — 잔류물 탱크와 충진 탱크다.
TANK_TAG = {
    "T-H055": ("byp",  "잔류물 탱크"),      # 정제가 끝날 때마다 후류가 모이는 곳 = 제품B 원료
    "T-H101": ("fill", "충진 탱크"),
}
# 정제 차수 → (정제기, 초류탱크, 본류탱크, CUT 설정값 앞머리)
#   Pre정제는 아직 못 받았다 — 정제기(T-H056)·본류탱크가 수집 목록에 없고, 초류는 계측기 자체가 없다.
PURIFY_TANK = [
    #   Pre정제: 정제기(T-H056)는 WEIGHT 목록에 없고 초류는 계량 자체가 없다. **본류는 T-H057 로 온다.**
    ("Pre정제", "PRE", None,      None,      "T-H057", "PRE_"),
    ("1차정제", "D1",  "T-H061", "T-H062", "T-H063", "VAC1_"),
    ("2차정제", "D2",  "T-H071", "T-H072", "T-H073", "VAC2_"),
    ("3차정제", "D3",  "T-H081", "T-H082", "T-H083", "VAC3_"),
]

# 설비 → **설정(공정 조건)의 점유시간 키.** 진행 중 배치의 남은 시간을 이 값으로 잰다 —
#   설계시간을 코드에 박으면 설정을 고쳐도 계획이 안 따라온다.
# 설비 하나를 두 라인이 나눠 쓰는 곳 — 여기서는 호기를 `stream` 으로 표시한다
SHARED_LANES = ('FILTER', 'DRYER', 'PRE', 'D1', 'D2', 'D3', 'FILL')
LANE_CFG = {'R1_A': 'R1', 'R1_B': 'R1', 'R2_A': 'R2', 'R2_B': 'R2',
            'FILTER': 'FILTER', 'DRYER': 'DRYER', 'PRE': 'PRE',
            'D1': 'D1', 'D2': 'D2', 'D3': 'D3', 'FILL': 'FILL'}      # 정제는 차수마다(옛 'D' 하나는 설정에 없다 — 찾지 못해 수집기 설계시간으로 떨어졌다)


def lane_cfg_key(b):
    """기록 하나의 설정 점유시간 열쇠 — 제품B 의 Pre정제는 PRE_B(재처리라 일반 배치 PRE 보다 길다), 나머지는 설비대로(LANE_CFG).
       설정 배치타임으로 끝을 잡는 곳(설비 가동 성능 · 지난 시각 실적 자르기 · 끝 안 찍힌 기록)이 모두 이것을 쓴다 — 한 곳만 PRE 로 보면
       그 시각에 돌던 제품B Pre정제가 18시간 일찍 끝난 것으로 계획이 다시 선다."""
    return 'PRE_B' if (b.get("lane") == 'PRE' and b.get("kind") == 'B') else LANE_CFG.get(str(b.get("lane") or ""))


def _stepdata_pairs():
    """공정 데이터를 만들 (배치, 공정) 목록 — **실적에 있는 것만.**
       계획에는 실측이 없다. 계획 구간까지 만들면 아직 일어나지 않은 일의 온도가 화면에 뜬다."""
    seen, out = set(), []
    for b in hist_actual:
        if b.get('kind') == 'maint':
            continue
        st = LANE_STEP.get(str(b.get('lane') or ''))
        nm = str(b.get('batch') or '')
        if not st or not nm:
            continue
        k = (nm, st)
        if k in seen:
            continue
        seen.add(k)
        out.append(k)
    out.sort()
    return out


def _wide_src():
    """데이터 분석 넓은 표의 밑감 — 화면 자료(HISTORY)와 저장소에서 모은다(`analysis_real.build_wide` 가 받는 모양).
       품질(PQC)·수입검사(IQC)는 올린 엑셀이 있으면 그것, 없으면 예시 — 화면이 보는 것과 같은 함수(pqc_build·iqc_build).
       수입검사의 원재료 이름(CpH·HfCl4)은 현장 이름표(site_names)로 투입 기록의 가명(CV-10·MX-40)에 잇는다."""
    mes = d.get("mes") if isinstance(d.get("mes"), dict) else {}
    td = A.START_DATE + datetime.timedelta(days=today / 24.0)
    # 품질·수입검사는 화면이 감춘 자리(사내 실적인데 엑셀을 아직 안 올림)면 표에도 안 넣는다 — 예시 분석값이 사내 배치에 붙으면 안 된다
    try:
        pq = {} if _hidden("quality") else pqc_build(td)
    except Exception:
        pq = {}
    try:
        iq = [] if _hidden("iqc") else (iqc_build(td).get("mats") or [])
    except Exception:
        iq = []
    alias = {"cv10": "CV-10", "mx40": "MX-40"}
    for gan, site in (SITE_TERMS or []):
        alias[site] = gan
        alias[site.lower()] = gan
    sd = HISTORY.get("step_data") or {}
    prod = batch_feed_rows()
    if SRC == "plan_actual.json":
        # 예시 원본 — 생산량·수율은 배치 리포트·생산관리 탭이 쓰는 예시 식 그대로(충진이 끝난 배치만). 사내 실적은 설정 › 생산 실적에 적은 값(batch_feed_rows).
        _byld = lambda num: 89 + _sd(num + 9) * 7
        prod = []
        for b in hist_actual:
            if b.get("lane") != "FILL" or float(b.get("end") or 0) > today:
                continue
            nm = str(b.get("batch") or "")
            kg = float(yield_of(nm, cfg)[0] or 0)
            if kg <= 0:
                continue
            num = A.bnum(nm)
            yld = _byld(int(num)) if (A.is_batch(nm) and num is not None) else None
            prod.append(dict(batch=nm, prod=round(kg, 1), hf=None, theory=(round(kg / (yld / 100.0), 1) if yld else None), rework=not A.is_batch(nm)))
    return dict(bars=hist_actual, today=today, start_date=A.START_DATE,
                waits=HISTORY.get("act_waits") or [], step_rows=sd.get("rows") or [],
                purify_weight=mes.get("purify_weight") or [], feed_weight=mes.get("feed_weight") or [],
                bom_rows=HISTORY.get("bom_rows") or [], pqc=pq, iqc=iq, mat_alias=alias,
                prod=prod, entries=HISTORY.get("batch_entries") or [])


def _act_waits():
    """실적에서 발생한 대기 구간 — 배치마다 '앞 스텝이 끝났는데 다음 설비를 못 잡아 머문' 구간.
       화면(간트)이 계획과 같은 방식으로 그 자리를 표시할 수 있게 실어 보낸다.
       실적은 오늘까지만 쓴다(hist_actual) — 더미가 연말까지 있어도 아직 오지 않은 날의 대기를
       그리면 '계획만 있어야 할 자리'에 실적 표시가 찍힌다.
       0.5h 미만은 싣지 않는다: 계산 잔차 수준이라 표시하면 간트가 얼룩진다.
       대기가 DRAIN_WAIT_H 를 넘으면 `drain=True` 로 실어 보낸다 — **지우지 않고 표시만 바꾼다.**
       지워 버리면 그 배치가 어디서 끊겼는지 화면에서 알 수 없다."""
    by = {}
    for b in hist_actual:
        if b.get('kind') == 'maint':
            continue
        by.setdefault(str(b.get('batch') or ''), []).append(b)
    man, _dh = load_drains(), drain_h()
    out = []
    for nm, bl in by.items():
        for sp in R.wait_spans_detail(bl):
            gap = sp['t1'] - sp['t0']
            if gap < 0.5:
                continue
            # 기준을 넘겼거나(자동), 사람이 찍었거나(수동). 둘을 나눠 실어 보낸다 —
            #   화면이 '기준으로 걸린 것'과 '사람이 정한 것'을 구분해 보여줘야 되돌릴 때 헷갈리지 않는다.
            key = _wkey(nm, sp['lane'], sp['stream'])
            byman = key in man
            drain = byman or gap >= _dh
            out.append(dict(batch=nm, t0=round(sp['t0'], 1), t1=round(sp['t1'], 1), lane=sp['lane'],
                            stream=sp['stream'], next_lane=sp['next_lane'], h=round(gap, 1),
                            drain=drain, by_hand=byman, key=key))
    out.sort(key=lambda x: x['t0'])
    return out


def _ivl_union(iv):
    """구간 목록 → 겹친 것을 합친 정렬된 목록 [[a, b], …]."""
    out = []
    for a, b in sorted((float(x[0]), float(x[1])) for x in iv if float(x[1]) > float(x[0])):
        if out and a <= out[-1][1]:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return out


def _ivl_minus(a_iv, b_iv):
    """합친 구간 a 에서 합친 구간 b 를 뺀 것."""
    out = []
    for a0, a1 in a_iv:
        cur = a0
        for b0, b1 in b_iv:
            if b1 <= cur or b0 >= a1:
                continue
            if b0 > cur:
                out.append([cur, b0])
            cur = max(cur, b1)
            if cur >= a1:
                break
        if cur < a1:
            out.append([cur, a1])
    return out


def _ivl_len(iv, s, e):
    return sum(max(0.0, min(b, e) - max(a, s)) for a, b in iv)


def equip_view():
    """공정 데이터 › 설비 가동 — 설비마다 달마다의 **시간 구성과 성능의 밑감**(비율은 화면이 낸다 — 연간은 시간 합 ÷ 시간 합).
       현장 2026-10-24: "실적으로 설비별 OEE·가동률을 월별로, 연간도" · "달력 시간 전체로도, 정비 이벤트 뺀 것도".
       수율은 없다 — 설비마다 들어오고 나간 양을 모른다(현장: "설비마다 양은 몰라서 수율은 볼 수 없음"). 배치 수율을 설비마다 나눠 붙이면 설비의 수율이 아니다.
       시간은 겹치지 않게 나눈다 — 가동(공정이 진행된 시간 = 실적 막대) > 정비(Event 중 공정이 돌지 않던 시간 — 정지·정지X 를 가리지 않는다: 지난 구간에 그린 정비는
       늘 정지X 로 남는다) > 대기(물질이 설비에 머묾 — 드레인 제외) > 빈 시간. 이번 달은 지금까지.
       성능 밑감 = 그 달에 끝난 공정(배치·설비·라인)의 설정 배치타임 합(des)·실제 합(act) — 설정 시간이 실제보다 길면 100% 를 넘는다.
       실적이 시작되기 전 시간은 달력에 넣지 않는다.
       돌려주는 것: {months: [{m, key 'YYYY-MM', cal, lanes: {설비: {run, wait, stop, n, des, act}}}], real}"""
    def _des(b):
        k = lane_cfg_key(b)
        try:
            return float(cfg[k])
        except (KeyError, TypeError, ValueError):
            return float(b.get("des_h") or 0)
    real = SRC != "plan_actual.json"
    blocks = [b for b in hist_actual if b.get("kind") != "maint" and float(b.get("start") or 0) < today]
    waits = [w for w in (HISTORY.get("act_waits") or []) if not w.get("drain")]
    sp = _saved_plan_load() or {}
    evs = [e for e in (sp.get("blk") or []) if isinstance(e, dict)]
    lanes = [str(l.get("id")) for l in (d.get("lanes") or [])]
    per = {}
    for ln in lanes:
        run = _ivl_union([(b["start"], min(float(b["end"]), today)) for b in blocks if b.get("lane") == ln])
        ev = _ivl_union([(e.get("start_h") or 0, min(float(e.get("end_h") or 0), today)) for e in evs if e.get("lane") == ln])
        stop = _ivl_minus(ev, run)
        wait = _ivl_minus(_ivl_minus(_ivl_union([(w["t0"], min(float(w["t1"]), today)) for w in waits if w.get("lane") == ln]), run), stop)
        per[ln] = (run, stop, wait)
    # 성능은 공정 하나(배치·설비·라인)를 한 단위로 본다 — 한 공정이 기록 둘로 끊겨 적혀도(현장 기록에 있다) 설정 시간은 한 번이고 실제는 두 기록의 합.
    #   기록마다 세면 끊긴 공정의 설정 시간이 두 번 들어가 성능이 반으로 보인다. 끝난 때 = 마지막 기록의 끝, 아직 도는 기록이 있으면 끝나지 않은 공정
    steps, fin_of = {}, {}
    for b in blocks:
        steps.setdefault((str(b.get("batch") or ""), str(b.get("lane") or ""), str(b.get("stream") or "")), []).append(b)
    for (_nm, ln, _sm), bl in steps.items():
        if any(b.get("open") or float(b["end"]) > today for b in bl):
            continue
        fin_of.setdefault(ln, []).append(dict(end=max(float(b["end"]) for b in bl), des=_des(bl[0]),
                                              act=sum(float(b["end"]) - float(b["start"]) for b in bl)))
    t_first = min((float(b["start"]) for b in blocks), default=None)
    months = []
    for m in range(len(A.MS) - 1):
        if t_first is None:
            break
        # 실적이 시작되기 전은 견줄 것이 없다(사내 실적은 수집을 시작한 때부터) — 그 시간을 달력에 넣으면 안 돌린 달처럼 낮게 나온다
        s0, e0 = max(float(A.MS[m]), t_first), min(float(A.MS[m + 1]), today)
        if e0 <= s0:
            continue
        cells = {}
        for ln in lanes:
            run, stop, wait = per[ln]
            fin = [f for f in fin_of.get(ln, []) if s0 <= f["end"] < e0]
            cells[ln] = dict(run=round(_ivl_len(run, s0, e0), 1), stop=round(_ivl_len(stop, s0, e0), 1), wait=round(_ivl_len(wait, s0, e0), 1),
                             n=len(fin), des=round(sum(f["des"] for f in fin), 1), act=round(sum(f["act"] for f in fin), 1))
        months.append(dict(m=m, key=month_key(m), cal=round(e0 - s0, 1), lanes=cells))
    return {"months": months, "real": real}


def _drained_spans():
    """드레인으로 본 구간만 — WIP 집계에서 빼는 데 쓴다. {배치: [(t0, t1), ...]}"""
    r = {}
    for w in HISTORY.get('act_waits') or []:
        if w.get('drain'):
            r.setdefault(w['batch'], []).append((w['t0'], w['t1']))
    return r


def _actual_wip_sofar(m):
    """진행 중인 달의 실적 WIP(h) — **오늘까지** 발생한 대기만.
       더미 실적은 연말까지 만들어 두므로 달 전체 창으로 재면 아직 오지 않은 날의 대기까지 세어
       '이번 달 대기'가 부풀려진다(실적을 오늘로 자르는 것과 같은 규칙). 창도 값도 오늘에서 끊는다."""
    hi = min(A.MS[m + 1], today)
    if hi <= A.MS[m]:
        return None
    return R.wait_in([b for b in d["actual"] if b["start"] < today], A.MS[m], hi,
                     max_h=drain_h(), drop=load_drains())


def _known_at(h):
    """**그 시각에 알던 실적만** — 과거 시점 스냅샷·월초 계획처럼 '그날 기준'으로 다시 짤 때 계획기에 넘긴다.
       그 시각 전에 시작한 기록만 남기고, 그 시각에 걸쳐 있던 기록은 그때 진행 중이던 것으로 본다(끝 = 시작 + 설정 점유시간,
       그 시각보다는 뒤 — 오늘에 대해 `_carry_open` 이 하는 것과 같은 자). 그 뒤에 시작한 기록까지 넘기면 이월 재생이 그날 이후에
       실제로 일어난 일을 계획처럼 다시 그리고, 지금도 진행 중인 기록은 끝이 오늘까지 늘어 있어 스냅샷의 이월 공정이 오늘까지
       이어졌다(사내 사본 9/8 스냅샷 — 26#33 Pre정제 9/8 20:30 시작 기록이 계획에 들어와 10/23 까지)."""
    out = []
    for b in d.get("actual", []):
        s, e = float(b.get("start") or 0), float(b.get("end") or 0)
        if s >= h:
            continue
        if e <= h or b.get("kind") == "maint":
            out.append(b)
            continue
        key = lane_cfg_key(b)
        try:
            dur = float(cfg[key]) if key else float(b.get("des_h") or 0)
        except (KeyError, TypeError, ValueError):
            dur = float(b.get("des_h") or 0)
        nb = dict(b, open=True, end=max(s + dur, h + OPEN_EPS_H))
        nb.pop("open_cut", None)
        out.append(nb)
    return out


def _snap_waits(blocks, h):
    """'그날 기준' 간트에 그릴 대기 — 그 시각까지의 실적 + 그 시각 계획 합본에서 잰다(지금 실적의 대기를 그리면 그날 이후 일이 찍힌다).
       드레인(사람이 찍은 것 · 그 시각 전에 시작해 기준시간을 넘긴 것)은 `drain` 으로 실어 그리지 않는다 — `_act_waits`·`_plan_waits` 와 같은 자."""
    by = {}
    for b in blocks:
        if b.get("kind") != "maint":
            by.setdefault(str(b.get("batch") or ""), []).append(b)
    drains, _dh, out = load_drains(), drain_h(), []
    for nm, bl in by.items():
        for sp in R.wait_spans_detail(bl):
            gap = sp['t1'] - sp['t0']
            if gap < 0.5:
                continue
            out.append(dict(batch=nm, t0=round(sp['t0'], 1), t1=round(sp['t1'], 1), lane=sp['lane'], stream=sp['stream'],
                            next_lane=sp['next_lane'], h=round(gap, 1),
                            drain=(_wkey(nm, sp['lane'], sp['stream']) in drains) or (sp['t0'] < h and gap >= _dh)))
    out.sort(key=lambda x: x['t0'])
    return out


def _month_start_plan(m, sp_i=None):
    """그 달 1일 0시 상태에서 다시 세운 계획(월초 스냅샷). 월별 계획 vs 실적 표와 월별 WIP 기록이 **같은 계획**을 본다 —
       따로 세우면 같은 달의 '월초 계획 대기'가 두 화면에서 다른 수가 된다. 그 시각에 알던 실적만 넘긴다(`_known_at`)."""
    if sp_i is None:
        sp_i = {int(k): _plan_kg(v) for k, v in d.get("prod_plan", {}).items()}
    return R.demand_match_plan(_known_at(A.MS[m]), A.MS[m], sp_i, cfg, tank_init=tank_at(A.MS[m]), stop_at=drain_stops(), carry_gap_h=drain_h())


def build_month_compare():
    """월별 '계획 vs 실적' — 그 달의 계획과 그 달이 실제로 만든 양을 나란히 놓는다.
       왜 1일 0시인가: 계획은 한 번 세우면 그 달을 그 기준으로 굴린다. 나중에 다시 짠 계획과 비교하면
         '결과를 알고 나서 고친 계획'이라 비교가 의미 없어진다 — 그래서 그 달 시작 시점으로 고정한다.
       계획 = 그 시점 실적(진행 중 배치·설비 점유)을 이어받아 demand_match_plan을 다시 돌린 값.
         지금 화면의 계획과 같은 함수·같은 규칙이라 사과 대 사과 비교가 된다.
       ※ 계산이 무거워(달마다 시뮬 1회) 결과를 캐시에 담아 둔다. 더미를 다시 만들면 reload_data가 비운다."""
    if _mcmp_cache.get("rows") is not None:
        return _mcmp_cache["rows"]
    sp_i = {int(k): _plan_kg(v) for k, v in d.get("prod_plan", {}).items()}
    am = d.get("actual_monthly", {})
    fp = lambda mm: mm.get("prod", 0) + mm.get("prodB", 0)
    rows = []
    for m in range(len(A.MS) - 1):          # 달력 전체 — 두 해에 걸치면 24칸이라 12로 끊으면 올해 달이 통째로 빠진다
        tgt = int(sp_i.get(m, 0))
        if not tgt:
            continue
        if not any(b["start"] < A.MS[m + 1] and b["end"] > A.MS[m] for b in d["actual"]):
            continue                        # 실적이 한 건도 없는 달(사내 실적이 시작되기 전·아직 안 온 달)은 견줄 것이 없다
        started = A.MS[m] <= today          # 그 달이 이미 시작됐는가(= 스냅샷을 뜰 수 있는가)
        planned, pblk, wip_plan = None, [], None
        if started:
            try:    # 그 달이 시작되는 시점의 상태에서 계획을 다시 세워, 그 달에 충진될 양을 센다
                # tank_init = 그 달 1일 0시의 부산물 잔량 — 기본값(TANK_INIT)으로 두면 매달 230kg에서
                #   시작해 계획의 제품B 발동 시점이 실제와 계통적으로 어긋난다(수백 h 단위).
                pp = _month_start_plan(m, sp_i)
                planned = round(sum(kg for t, kg, k in pp.prod_hist
                                    if A.MS[m] <= t < A.MS[m + 1] and k in ("prod", "B")))
                # 월별 WIP(계획) — 그 달 1일 0시 계획이 '그 달 안에 발생할 것'으로 본 대기의 합.
                #   생산계획 탭 KPI·실적 WIP와 같은 정의(wait_in)라 셋이 서로 견줘진다.
                wip_plan = R.wait_in(pp.blocks, A.MS[m], A.MS[m + 1])
                _name_new(pp.blocks, A.MS[m])       # '신규1' 같은 내부 이름을 실제 배치번호로 바꾼다(화면에 그대로 나가면 안 됨)
                # inproc(월초에 이미 돌고 있던 스텝)은 뺀다 — 실적 막대가 같은 스텝을 그리므로 겹친다
                pblk = _month_blocks([b for b in pp.blocks if not b.get('inproc')], m)   # 그 달 간트에 그릴 '계획' 막대
            except Exception:
                planned = None
        done = m < CUR                      # 이미 끝난 달만 '실적 확정'
        actual = round(fp(am.get(str(m), {}))) if done else None
        rows.append(dict(m=m, label=A.MONTH_LABEL[m], target=tgt, planned=planned, actual=actual,
                         done=done, started=started,
                         # 월별 WIP — 계획(월초 스냅샷) vs 실적(마감된 달만)
                         # 진행 중인 달도 '오늘까지'로는 잴 수 있다 — 성적표가 이번 달을 보려면 필요하다.
                         #   마감된 달과 구분되게 wip_partial로 표시한다.
                         wip_plan=wip_plan, wip_partial=(not done and m == CUR),
                         wip_act=(_actual_wip(m) if done else (_actual_wip_sofar(m) if m == CUR else None)),
                         # 그 달 간트용 막대 — 계획 vs 실적
                         # 실적 막대는 오늘 이전에 착수한 것만 — 더미 실적은 시연 중 시계가 흘러도
                         #   끊기지 않게 연말까지 만들어 두는데, 그대로 그리면 아직 오지 않은 날짜에
                         #   실적이 찍혀 '계획만 있어야 할 자리'가 실적으로 덮인다.
                         plan_blocks=pblk, act_blocks=_month_blocks([b for b in d["actual"] if b["start"] < today], m),
                         # 달성률 = 실적 / 생산계획
                         vs_target=(round(100 * actual / tgt) if done and tgt else None)))
    _mcmp_cache["rows"] = rows
    return rows


def build_dashboard_data(at=None):
    """이번 달/연간 생산량·수율·원단위·일별생산량 등을 배치 스케줄에서 집계.
       → 생산관리 탭의 실적 카드·2x2 그래프(일별생산량·배치별원단위·월별생산량수율·연간원단위)에 쓰임.
       /api/history 응답의 HISTORY['dash']로 내려간다.

       at = 기준 달(달력 전체 기준 절대 번호). 안 주면 오늘이 든 달.
         **머리줄 연도 선택이 이 인자다** — 지난 해를 보려면 그 해 마지막 달을 준다. 그러면 그
         해가 통째로 '지나간 달'이 되어 실적이 그대로 집계되고, 아래 모든 창(_YR)도 그 해로 간다.
         지어내는 값은 하나도 없다 — 기록이 없는 달은 비어 있는 채로 나온다."""
    _CUR = CUR if at is None else max(0, min(int(at), len(A.MONTH_LABEL) - 1))
    # 그 달의 경계와 '오늘' — 지난 해를 볼 때는 그 달 끝이 곧 오늘이다(그 달은 이미 다 지났다)
    _M0, _M1 = (MON0, MON1) if at is None else (A.MS[_CUR], A.MS[_CUR + 1])
    _TODAY = today if at is None else min(today, _M1)
    # am = plan_actual.json의 '월별 실적 집계', lab = ['1월','2월',...] 월 이름 목록
    am, lab = d.get('actual_monthly', {}), A.MONTH_LABEL
    # 한 달치 집계에서 FP 총량 = 일반 배치(prod) + 제품B(prodB).
    fp = lambda mm: mm.get('prod', 0) + mm.get('prodB', 0)
    # m번째 달의 실적 kg — 이번 달이면 위에서 구한 '오늘까지'분, 과거 달이면 월별 집계 그대로
    #   미래 달은 0 — actual_monthly는 더미를 만들 때 연말까지 미리 낸 집계라, 그대로 쓰면
    #   아직 오지 않은 달에 실적이 잡힌다. 지난 달만 그 집계를 쓰고 이번 달은 오늘까지로 다시 센다.
    # **사람이 적은 것이 이긴다** — 배치별 > 일자별 > 자동 집계. 순서와 셈은 `prod_actual_map` 한 곳에
    #   있다(제품 재고 흐름도 같은 함수를 본다 — 같은 달 생산량이 두 화면에서 달라지면 안 된다).
    #   배치별이 가장 앞인 이유: 수율의 분자와 **같은 값**이라야 화면의 두 숫자가 서로 다른 배치를
    #   말하지 않는다. 사내망에는 충진 기록이 없어 자동 집계는 0 이고, 적은 것만이 실적이다.
    _real_yld = (SRC != "plan_actual.json")
    _pa = prod_actual_map(_CUR, _M0, _M1, _TODAY)
    fp_act = lambda m: _pa.get(m, 0)
    prod_month = fp_act(_CUR)
    # 월별 지표 = '그 달 충진 완료된 배치들'에서 집계(배치 단위 값의 평균).
    #   배치별 수율 공식은 viz.batchData·analysis와 동일(89+_sd(num+9)*7) → 배치 리포트 수율과 정합.
    def _fill_nums(m):
        """m번째 달에 충진(FILL)이 끝난 '일반 FP 배치'들의 배치번호 목록을 뽑는다.
           (수율·원단위 같은 배치 단위 지표를 그 달 평균으로 낼 때 쓰는 대상 명단)"""
        m0, m1 = A.MS[m], A.MS[m + 1]     # 그 달의 시작·끝 시각(달 경계 시각 배열에서)
        out = []
        for b in d['actual']:             # b = 설비 점유 기록 1건(간트차트 막대 하나)을 하나씩 훑는다
            if b['lane'] != 'FILL' or not (m0 <= b['end'] < m1):
                continue
            if b['end'] >= _TODAY:
                continue                                   # 아직 안 끝난 배치는 실적이 아니다(미래 달 포함)
            bn = str(b['batch'])                           # bn = 배치 이름 문자열(예 '26#61')
            if bn.startswith('제품B'):
                continue                                   # 수율/원단위 = 일반 배치 기준
            try:                                           # 이름 뒤쪽 '#번호'를 숫자로 떼어낸다
                out.append(int(bn.split('#')[-1]))
            except ValueError:                             # 번호가 숫자가 아닌 이상한 이름이면 그냥 무시
                pass
        return out
    _byld = lambda num: 89 + _sd(num + 9) * 7              # 배치별 수율(viz.batchData와 동일 공식)
    _th = theory_by_month()
    def yld(m):
        """m번째 달의 수율(%).

           **실데이터는 실제 생산량 ÷ 이론 생산량**이다(이론 = HfCl4 투입 ÷ 320.3 × 375.8).
           그 달 완료된 배치 중 투입 기록이 빠진 것이 있으면 0 으로 둔다 — 분모만 작아진
           수율은 실제보다 높게 나오는데, 화면에서는 그게 성적 좋은 달로 보인다.
           예시(더미) 모드는 예전 공식 그대로다 — 배치 리포트·데이터분석 탭의 배치별 수율이
           같은 공식에서 나와서, 여기만 바꾸면 같은 배치가 탭마다 다른 수율을 말한다."""
        if _real_yld:
            # **분자도 배치별 표에서 온다.** 일자별 생산 실적은 그 달에 출하까지 갈 수 있는 양이라
            #   달 경계가 다르다 — 섞으면 분자와 분모가 서로 다른 배치를 말한다.
            cell = _th.get(month_key(m)) or {}
            t, a = float(cell.get("kg") or 0.0), float(cell.get("prod") or 0.0)
            if cell.get("miss") or t <= 0 or a <= 0:
                return 0                                    # 못 내는 달은 지어내지 않는다
            return round(100.0 * a / t, 1)
        ns = _fill_nums(m)                                  # ns = 그 달 완료 배치의 번호 목록
        return round(sum(_byld(n) for n in ns) / len(ns)) if ns else 0   # 완료 배치가 없으면 0(생산 전)
    # 수율이 나오는 달만 센다. 예시 모드는 '그 달 생산이 있었나'로 가르고, 실데이터는 **배치별
    #   표에 적은 것**으로 갈린다 — 일자별 생산 실적을 안 적어도 배치별로 적었으면 수율은 나온다.
    _has_yld = lambda m: (yld(m) > 0) if _real_yld else (fp_act(m) > 0)
    _YMS = range((_CUR // 12) * 12, min((_CUR // 12) * 12 + 12, len(lab)))
    yields = [yld(m) for m in _YMS if _has_yld(m)]   # 그 해 12달 중 수율이 나오는 달만

    def yield_of_year():
        """그 해 수율. 실데이터는 **달 평균이 아니라 생산 합 ÷ 이론 합**이다 —
           배치 두 개를 만든 달과 열 개를 만든 달을 똑같이 세면 적게 만든 달이 과하게 무겁다.
           배치별 생산량 표의 '연 계' 칸과 같은 값이라야 두 화면이 다른 말을 하지 않는다."""
        if not _real_yld:
            return round(sum(yields) / len(yields)) if yields else 0
        t = p2 = 0.0
        for m in _YMS:
            if m > _CUR:
                continue
            c = _th.get(month_key(m)) or {}
            if c.get("miss"):
                continue                                   # 분모가 빈 달은 연 수율에서도 뺀다
            t += float(c.get("kg") or 0.0); p2 += float(c.get("prod") or 0.0)
        return round(100.0 * p2 / t, 1) if t > 0 and p2 > 0 else 0
    # base = 원재료별 '계획 원단위'(제품 1kg 만드는 데 필요한 원재료 kg) = 배치당 투입량 ÷ 배치 산출량
    bkg = _batch_kg()
    base = {k: RAW_PER_BATCH[k] / bkg for k in RAW_ORDER}
    _bunit = lambda num, k, i: base[k] * (1 + (_sd(num * 5 + i + 1) - 0.5) * 0.10)   # 배치별 원단위(unit_by_batch와 동일)
    def act_unit(m, k, i):
        """m번째 달·원재료 k의 실적 원단위(제품 1kg당 원재료 kg)
             = 그 달 투입한 원재료 총량 ÷ 그 달 만든 제품 총량.
           배치별 원단위의 평균이 아니라 '총량 ÷ 총량'이라 배치 크기가 달라도 정확하다.
           제품B는 원재료를 새로 받지 않으므로 분모·분자 모두에서 뺀다(_fill_nums가 이미 제외)."""
        ns = _fill_nums(m)
        if not ns:
            return None                                     # 아직 생산이 없는 달 — 값 없음
        used = sum(_bunit(n, k, i) * bkg for n in ns)   # 그 달 이 원재료를 쓴 총량(kg)
        made = bkg * len(ns)                            # 그 달 만든 제품 총량(kg)
        return round(used / made, 3) if made else None
    plan_total = round(sum(base.values()), 3)
    # ── 이 화면이 보는 '해'의 창 — **여기 한 곳에서만 정한다** ──────────────
    #   달력은 이월 배치를 그리려고 지난해까지 걸쳐 있지만, 아래 달별 값들은 전부 **그 해의
    #   성적표**다(월별 생산량·원단위·수율·연간 합계·누적·머리줄 월 드롭다운). 지난해는 머리줄
    #   연도 선택에서 그 해를 골라 본다.
    #   창을 안 걸면 ① 달별 그래프가 스물넉 칸이 되어 x축 글자가 서로 덮고 ② '연초부터 누적'에
    #   작년 몫이 얹히고 ③ 연 계획이 두 해 합으로 나와 달성률이 절반으로 보인다.
    #   **여러 자리에서 따로 계산하면 안 된다** — 한쪽만 고쳤을 때 같은 화면의 두 숫자가
    #   서로 다른 해를 세게 되고, 그건 화면만 봐서는 안 드러난다.
    _Y0 = (_CUR // 12) * 12
    _YR = range(_Y0, min(_Y0 + 12, len(lab)))
    # 생산이 있는 달만 — 아직 안 온 달까지 그리면 계획값이 실적처럼 보인다
    _umon = [m for m in _YR if _fill_nums(m)]
    unit_year = [dict(label=lab[m], plan=plan_total,
                      act=round(sum(act_unit(m, k, i) or 0 for i, k in enumerate(RAW_ORDER)), 3))
                 for m in _umon]
    # 연간 원단위 — 원재료별(월별 라인). SV-90은 스케일 커서 프런트에서 보조축
    unit_year_mat = [dict(label=lab[m], **{k: act_unit(m, k, i) for i, k in enumerate(RAW_ORDER)})
                     for m in _umon]
    def _unit_rows(m0, m1):
        """그 달(m0~m1)에 충진을 마친 배치마다 원재료별 원단위 — 배치별 원단위 그래프의 한 점씩."""
        bns = sorted({b['batch'] for b in d['actual']     # 오늘 이후 충진분은 아직 실적이 아니다
                      if b['lane'] == 'FILL' and b.get('kind') not in ('C',) and b['end'] < _TODAY
                      and not str(b['batch']).startswith('제품B') and m0 <= b['end'] < m1})
        out = []
        for bn in bns:                                    # bn = 그 달 충진 완료된 배치 이름, 하나씩 표의 한 줄로 만든다
            try:                                          # 배치 이름 뒤 '#번호'를 숫자로 떼어낸다(더미 수치 생성의 씨앗)
                num = int(str(bn).split('#')[-1])
            except ValueError:                            # 번호를 못 읽으면 임의 기본값 7로 대체(표가 비지 않게)
                num = 7
            row = dict(batch=A.bshort(bn))                # 화면 표시는 '26#61' → '#61'로 짧게
            for i, k in enumerate(RAW_ORDER):             # 원재료 5종(k)을 순서대로 그 배치의 원단위 계산
                row[k] = round(_bunit(num, k, i), 3)      # 배치별 원단위 — 월별 집계와 동일 소스
            row['total'] = round(sum(row[k] for k in RAW_ORDER), 2)   # 그 배치 원단위 합계(표 맨 오른쪽 열)
            out.append(row)
        return out
    unit_by_batch = _unit_rows(_M0, _M1)                  # 이번 달
    # 달마다 — 배치별 원단위 카드가 제 ◀ ▶ 로 달을 옮긴다(그 해 안 · 이번 달까지)
    unit_by_batch_by_month = {m: _unit_rows(A.MS[m], A.MS[m + 1]) for m in _YR if m <= _CUR}
    # ── 월계획/연간계획 (생산량·수율) — 단일 계획 출처 = prod_plan(연말까지 생산계획). 시뮬과 동일 데이터 사용.
    splan = d.get('prod_plan', {})
    pm = {str(m): {'prod': int(_plan_kg(splan[str(m)]))} for m in range(len(lab)) if str(m) in splan}
    fp_p = lambda mm: mm.get('prod', 0) + mm.get('prodB', 0)
    # 실적은 현재 달까지만(미래월은 계획만 — 아직 실적 없음). 계획은 1~12월 전 달 존재
    prod_series = [dict(label=lab[m], plan=round(fp_p(pm.get(str(m), {}))),
                        act=(fp_act(m) if m <= _CUR else 0))
                   for m in range(len(lab))]
    # '연간'도 누적도 그 해 안이다(창은 위 _YR 하나) — 계획이 있는 달만 센다
    planned = [m for m in _YR if fp_p(pm.get(str(m), {})) > 0]
    # 화면이 잘라 그릴 수 있게 창을 같이 내려보낸다
    prod_year_from, prod_year_to = _YR.start, _YR.stop
    prod_month_plan = round(fp_p(pm.get(str(_CUR), {})))
    # 누적(YTD) = 계획 채택~현재월의 같은 구간만 실적 vs 계획 비교(미래월·계획前 달 제외 → 달성률 왜곡 방지)
    #   **실적이 적힌 달은 계획이 없어도 센다** — 사내망에서는 계획을 아직 안 넣은 달에도
    #   배치별 생산량이 적히고, 그 달을 빼면 누적 생산량이 화면에서 통째로 사라진다.
    #   그런 달은 계획 쪽에 0 으로 들어간다(계획이 없으니까) — 누적 달성률이 그만큼 높게
    #   보이지만, 계획을 안 넣은 달의 생산을 **감추는 것보다는 낫다**. 화면의 연간 달성률은
    #   12개월 계획 전체(prod_fullyear_plan)와 견주므로 그쪽은 영향이 없다.
    ytd_months = [m for m in _YR if m <= _CUR and (m in planned or fp_act(m) > 0)]
    prod_year = round(sum(fp_act(m) for m in ytd_months))
    prod_year_plan = round(sum(fp_p(pm.get(str(m), {})) for m in ytd_months))
    # 연간 계획 전체(참고용 — 12개월 계획 합)
    prod_fullyear_plan = round(sum(fp_p(pm.get(str(m), {})) for m in planned))
    yt = yield_target_of(A.START_DATE.year + _CUR // 12)
    yield_series = [dict(label=lab[m], act=yld(m), target=yt) for m in _YR if m <= _CUR and _has_yld(m)]
    # 월 선택용 — 실적 있는 달(현재달까지)별 생산·달성·수율.
    #   **머리줄 '월' 드롭다운이 이 목록이다** — 두 해를 다 실으면 연도를 고르는 뜻이 없어진다.
    month_perf = [dict(m=m, label=lab[m], prod=fp_act(m), plan=round(fp_p(pm.get(str(m), {}))),
                       ach=round(100 * fp_act(m) / fp_p(pm.get(str(m), {}))) if fp_p(pm.get(str(m), {})) else 0,
                       yld=(yld(m) if fp_act(m) > 0 else 0))
                  for m in _YR if fp_p(pm.get(str(m), {})) > 0 and m <= _CUR]   # 계획 있는 달(adoption~현재)만
    # 이번 달 일별 생산량 — 충진 완료일 기준, **사람이 적은 날은 그 값**(설정 > 생산 실적).
    #   사내망에는 충진 구간 표가 없어 자동값이 0 이다. 적은 값을 안 보면 막대가 통째로 비어
    #   있는데, 같은 화면의 월 생산량에는 그 값이 들어가 있어 두 그림이 서로 다른 말을 한다.
    _dkg = daily_kg_by_day()
    _day_of = lambda h: (datetime.datetime.combine(A.START_DATE, datetime.time())
                         + datetime.timedelta(hours=h)).date()

    def _month_daily(m0, m1, cap):
        """그 달의 날짜별 생산량 [kg, ...]. `cap` 이 참이면 오늘까지만 센다(진행 중인 달)."""
        nd = max(1, round((m1 - m0) / 24))
        got = [0.0] * nd
        for i in range(nd):
            if cap and m0 + i * 24 >= _TODAY:
                break
            got[i] = float(_dkg.get(_day_of(m0 + i * 24 + 1).isoformat(), 0.0))
        return got

    ndays = max(1, round((_M1 - _M0) / 24))   # 이번 달 일수 = (달 끝시각 − 달 시작시각) ÷ 24시간
    _daily = _month_daily(_M0, _M1, True)
    daily_prod = [dict(day=i + 1, kg=round(_daily[i])) for i in range(ndays)]   # 화면용 [{day:1, kg:250}, ...]
    # 월별 일별 생산량 — 상단 '월' 드롭다운 선택 시 그 달 일별 그래프로 바뀌게. 당월=오늘까지·과거월=전체.
    daily_by_month = {}
    for m in range(len(lab)):                   # 1월부터 차례로 각 달의 '일별 생산량' 표를 미리 만들어 둔다
        if m > _CUR:
            continue                            # 아직 오지 않은 미래 달은 실적이 없으니 건너뜀
        m0, m1 = A.MS[m], A.MS[m + 1]           # 그 달의 시작·끝 시각
        nd = max(1, round((m1 - m0) / 24))      # 그 달 일수
        dd = _month_daily(m0, m1, m == _CUR)    # 과거 달=전체, 당월=오늘까지
        daily_by_month[m] = [dict(day=i + 1, kg=round(dd[i])) for i in range(nd)]
    return dict(cur_label=lab[_CUR], cur_month=_CUR, year=A.START_DATE.year + _CUR // 12, month_perf=month_perf, daily_prod=daily_prod, daily_by_month=daily_by_month,
                lead_h=round(R.lead_time(cfg), 1),   # 계획 리드타임(h) — 월 성적표 '리드타임' 점수 설명이 쓴다(분자)
                prod_month=round(prod_month), prod_year=round(prod_year),
                prod_month_plan=prod_month_plan, prod_year_plan=prod_year_plan, prod_fullyear_plan=prod_fullyear_plan, prod_series=prod_series,
                prod_year_from=prod_year_from, prod_year_to=prod_year_to,
                yield_month=(yld(_CUR) if _has_yld(_CUR) else 0), yield_year=yield_of_year(),
                yield_target=yt, yield_series=yield_series,
                unit_year=unit_year, unit_year_mat=unit_year_mat, unit_by_batch=unit_by_batch,
                unit_by_batch_by_month=unit_by_batch_by_month)


def build_year_dashboard(year):
    """지난 연도(예: 작년·재작년) 대시보드용 더미 — build_dashboard_data와 같은 모양의 값을,
       12개월 전부 '이미 끝난 실적'으로 가짜로 만들어낸다(연도 숫자로 결정론적 생성 → 같은 연도는
       항상 같은 값). → 생산관리 탭 상단 연도 선택(과거 연도) 시 그 해 카드·그래프에 쓰임."""
    _yt2 = yield_target_of(year)          # 그 해의 목표 수율 — 해마다 다르다
    lab = A.MONTH_LABEL
    sd = lambda n: _sd(year * 131.7 + n)
    base = {k: RAW_PER_BATCH[k] / _batch_kg() for k in RAW_ORDER}
    plan_total = round(sum(base.values()), 3)
    series, mperf, yser, uyear = [], [], [], []
    for m in range(12):                          # 1~12월 각 달의 가짜 계획·실적·수율·원단위를 만들어 담는다
        plan = round(1250 + sd(m * 7 + 1) * 650)
        act = round(plan * (0.90 + sd(m * 5 + 3) * 0.18))
        yldv = round(91 + sd(m * 3 + 2) * 6)
        series.append(dict(label=lab[m], plan=plan, act=act))
        mperf.append(dict(m=m, label=lab[m], prod=act, plan=plan, ach=round(100 * act / plan), yld=yldv))
        yser.append(dict(label=lab[m], act=yldv, target=_yt2))
        uyear.append(dict(label=lab[m], plan=plan_total,
                          act=round(sum(base[k] * (1 + (sd(m * 7 + i + 1) - 0.5) * 0.08) for i, k in enumerate(RAW_ORDER)), 3)))
    prod_year = sum(s['act'] for s in series)
    prod_year_plan = sum(s['plan'] for s in series)
    unit_year_mat = [dict(label=lab[m], **{k: round(base[k] * (1 + (sd(m * 7 + i + 1) - 0.5) * 0.08), 3) for i, k in enumerate(RAW_ORDER)}) for m in range(12)]
    unit_by_batch = []
    for bi in range(6):                          # 과거 연도용 '배치별 원단위' 표는 6줄만 가짜로 만든다
        num = year * 7 + bi                      # 연도+순번으로 만든 씨앗 숫자(같은 연도면 항상 같은 값)
        row = dict(batch='#' + str(40 + bi))
        for i, k in enumerate(RAW_ORDER):        # 원재료 5종의 원단위를 계획값 ±5% 안에서 흔들어 만든다
            row[k] = round(base[k] * (1 + (sd(num * 5 + i + 1) - 0.5) * 0.10), 3)
        row['total'] = round(sum(row[k] for k in RAW_ORDER), 2)
        unit_by_batch.append(row)
    daily_prod = [dict(day=i + 1, kg=(250 if sd(year * 40 + i * 3) > 0.74 else 0)) for i in range(31)]
    return dict(cur_label='12월', cur_month=11, year=year, month_perf=mperf, daily_prod=daily_prod,
                prod_month=series[11]['act'], prod_year=prod_year,
                prod_month_plan=series[11]['plan'], prod_year_plan=prod_year_plan, prod_fullyear_plan=prod_year_plan,
                prod_series=series, prod_year_from=0, prod_year_to=12,
                yield_month=yser[11]['act'], yield_year=round(sum(y['act'] for y in yser) / 12),
                yield_target=95, yield_series=yser,
                unit_year=uyear, unit_year_mat=unit_year_mat, unit_by_batch=unit_by_batch)


# ════════ [3] 계획 시뮬레이션 — 캐시·헬퍼 ════════
# 시뮬레이션(simpy)은 계산량이 있어서, 같은 조건(Event·설정값·목표치)으로 또 요청이 오면
# 다시 계산하지 않고 이전 결과를 재사용한다(아래 _global 딕셔너리가 그 저장소).
# ── Event(정비/설비 사용불가) 파싱 ──
def _blk_norm(blk):
    """화면에서 캘린더에 드래그해 만든 Event(정비 구간) 리스트를 정리한다.
       입력: [{lane(설비명), start_h, end_h, reason(사유), rec(기록 전용인지)}, ...]
       출력: (정리된 리스트, 캐시 키로 쓸 문자열 서명) — 같은 Event 조합이면 같은 서명이 나와 캐시 재사용.
       사유도 함께 넘긴다 — 간트에서 정비 막대에 마우스를 올렸을 때 '왜 세웠는지'가 보여야 하고,
       사유만 고쳐도 화면이 갱신되도록 서명에도 넣는다.
       rec=True(기록 전용)는 설비를 세우지 않는다 — '잠깐 손보고 껐다' 같은 일은 배치를 밀 이유가 없는데
       계획에 넣으면 없던 지연이 생긴다. 화면 표시·배치 리포트 특이사항에만 남긴다."""
    out = []
    for b in (blk or []):     # b = Event 1건(어느 설비를 언제부터 언제까지 못 쓰는지). 목록이 비어 있으면 반복 안 함.
        try:                  # 화면에서 온 값이라 형식이 어긋날 수 있으니 감싸서 숫자로 변환
            s0, e0 = float(b["start_h"]), float(b["end_h"])
            if e0 <= s0 + 1e-6:   # 길이 0·음수 정비는 무시 — 엔진이 0.1h 정지로 바꿔 계획을 흔들었다
                continue
            out.append({"lane": b["lane"], "start_h": s0, "end_h": e0,
                        "reason": str(b.get("reason") or ""), "rec": bool(b.get("rec"))})
        except (KeyError, TypeError, ValueError):
            continue
    out.sort(key=lambda x: (x["lane"], x["start_h"]))   # 설비명·시작시각 순 정렬 → 같은 조합이면 항상 같은 서명이 나오게
    #   시각을 정수로 줄여 쓰면 1시간 안쪽으로 다른 두 Event가 같은 키가 돼, 캐시가 남의 계획을 돌려준다
    sig = json.dumps([[b['lane'], b['start_h'], b['end_h'], b['rec'], b['reason']] for b in out], ensure_ascii=False)   # json 서명 — 사유에 ; : 가 있어도 다른 조합과 안 섞인다
    return out, sig


# ── 설정창(⚙)에서 사용자가 바꾼 공정 조건 값 파싱 ──
def _cfg_norm(cfg_over):
    """설정 모달에서 사용자가 바꾼 값(예: '1차합성 시간을 78→90h로')을 검증해서
       엔진이 쓸 수 있는 설정(cfg) 객체로 만든다. 아무것도 안 바꿨으면 기본 cfg 그대로 사용."""
    out = {}                                # 빈 딕셔너리로 시작 → 아래에서 검증 통과한 항목만 담는다
    for k, v in (cfg_over or {}).items():   # k=바꾼 항목 이름(예 'R1'=1차합성 시간), v=사용자가 입력한 값
        if k in CFG_KEYS:                   # 설정창에 실제로 있는 항목만 허용(엉뚱한 키 차단)
            try:                            # 입력칸 값은 글자로 오므로 숫자로 변환
                out[k] = float(v)
            except (TypeError, ValueError): # 숫자가 아니면 그 항목만 무시(기본값 유지)
                continue
    # 저장된 ⚙ 값이 바탕이고, 화면이 이번에 보낸 값이 그 위를 덮는다 — 화면이 일부만 보내도
    #   나머지 저장값이 살아 있어야 한다(바탕을 DEFAULT로 두면 한 항목만 바꿔도 나머지가 되돌아간다).
    base = dict(load_cfg_override())
    base.update(out)
    sig = ";".join(f"{k}={base[k]:g}" for k in sorted(base))   # 캐시 키로 쓸 서명(같은 설정 = 같은 글자)
    use = E.make_config(**base) if base else cfg
    return use, sig


def _plan_tank0(c):
    """계획 시뮬레이션이 출발할 제품B탱크 잔량(kg).

       **설비가 잰 무게(T-H055)가 먼저다.** 이 탱크는 정제가 끝날 때마다 후류가 모이는 곳이고 계량이
       붙어 있어 지금 몇 kg 인지 설비가 안다. 실적으로 이어 센 값은 기록에 없는 반입·이관을 모르고,
       오차가 쌓이면 제품B 발동 시점이 통째로 어긋난다 — 기준을 넘었는데 계획이 안 띄우거나, 안
       넘었는데 없는 부산물로 제품B를 만든다. 실측이 없을 때(예시 데이터·태그 미수집)만 실적으로
       이어 계산한 값을 쓴다. 손으로 적는 칸(TANK_INIT)은 설정에서 없앴다 — 잰 값이 있는데 적은
       값이 이기면 어느 쪽이 진짜인지 흐려진다."""
    m = _tank_meas()
    if m is not None:
        return m
    return tank_at(today, c)


def _mes_now_live():
    """수집 상태(하트비트 경과·정상 여부)를 **지금 시각**으로 다시 잰다.

    파일에 든 `age_min`·`alive` 는 수집하던 순간의 값이라, 그 파일을 하루 뒤에 열어도 '5분 전 ·
    정상'이라고 말한다. 원본 하트비트 시각(`updated`)은 남아 있으므로 요청마다 다시 계산한다.
    """
    mes = HISTORY.get("mes")
    n = mes.get("now") if isinstance(mes, dict) else None
    if not isinstance(n, dict) or not n.get("updated"):
        return
    try:
        beat = datetime.datetime.strptime(str(n["updated"]), "%Y-%m-%d %H:%M")
    except ValueError:
        return
    age = round((datetime.datetime.now() - beat).total_seconds() / 60.0, 1)
    n["age_min"] = age
    n["alive"] = age <= float(n.get("stale_min") or 30)


_STEP_LANE = {"1차정제": "D1", "2차정제": "D2", "3차정제": "D3"}


def _byp_kg():
    """정제 차수마다 잔류물 탱크로 갈 후류(kg). 사내 집계 표의 `Weight_Final` 이고, 그 값은
       **그 구간 MCUT 설정 태그의 최빈값** — 잰 무게가 아니라 '후류로 남기기로 한 양'이다
       (연동 안내서 4.3). 그래도 평균 추정(B_MIN~B_MAX)보다는 그 배치의 실제 조건에 가깝다."""
    mes = d.get("mes") if isinstance(d.get("mes"), dict) else None
    out = {}
    for r in (mes or {}).get("purify_weight") or []:
        ln = _STEP_LANE.get(r.get("step"))
        if not ln:
            continue
        for c in r.get("cols") or []:
            if c.get("key") == "Weight_Final" and c.get("val") is not None:
                out[(str(r.get("batch")), ln)] = float(c["val"])
    return out


def _tank_src():
    """잔량이 어디서 왔나 — 화면이 '실측'이라고 말해도 되는지 여기서 정한다.
       예시 데이터(시연)는 계량이 없다 — 실적으로 이어 계산한 값이 그 세계의 잔량이라 '추정'이 아니라 **예시 값**이다(다른 카드의 예시 값과 같은 말,
       현장 2026-10-21: "T-H055 는 왜 추정이지")."""
    if _tank_meas() is not None:
        return "meas"
    if SRC == "plan_actual.json":
        return "demo"
    return "tail" if _byp_kg() else "avg"


def _tank_meas():
    """잔류물 탱크의 **실측** 무게(kg). 실데이터 모드가 아니거나 값이 안 오면 None."""
    b = ((TANKS or {}).get("byp")) or {}
    try:
        v = b.get("kg")
        return float(v) if v is not None else None
    except (TypeError, ValueError):
        return None


# ════════ [4] 전역(연말까지) 생산계획 매칭 시뮬레이션 — plan_global ════════
# 이 구역이 이 서버의 핵심 두뇌다. 생산계획 탭의 '▶ 시뮬레이션 시작' 버튼을 누르면 여기가 호출된다.
# 비유: "이번 달만 계획을 짜지 말고, 연말까지 전체를 미리 짜서 각 달 판매목표에 맞게 원료 투입 시점을
#       거꾸로 계산하라"는 요청을 처리하는 곳. 한 달만 보고 짜면 특정 달에 생산이 몰리는 부작용이 있어서
#       (예: 8월 목표가 높으면 7월에 미리 과잉생산해버리는 문제), 그 대신 "8월 충진분은 8월에 필요한 만큼만,
#       단 합성 자체는 리드타임(LEAD_H)만큼 미리 7월 말에 시작"하는 방식으로 역산한다.
# 한 달만 보지 않고 연말까지 '전체'를 짠다. 각 배치의 충진(FILL)이 '그 달 계획'에 떨어지도록
# 합성 시작시각을 수요에서 역산(리드타임 LEAD_H 만큼 당겨서 투입) → 매월 생산량이 그 달 계획에 매칭.
# LEAD_H = 계획용 리드타임(합성 시작 → 충진 완료) = 설정된 스텝 시간의 합(plan_simpy.lead_time).
#   계획은 계획 파라미터로 계산한다 — 실적 평균을 넣으면 계획이 실적을 뒤쫓게 된다.
#   기본 설정에서 456h. 스텝 시간을 바꾸면 자동으로 따라온다.
LEAD_H = R.lead_time(E.make_config())   # 모듈 기본값(설정 변경 시 plan_global 안에서 다시 계산)


def _process_fwd(p, carry, taken=None):
    """시뮬레이션 결과(p, carry) → 신규 배치에 실제 배치번호(이월 배치 다음 번호부터)를 붙이고,
       캘린더가 그릴 미래 블록(fwd) 목록을 만든다(신규는 오늘에
       걸친 블록도 포함해야 화면에서 막대가 사라지지 않는다).
       taken = 이미 쓰이고 있는 배치번호(사람이 직접 적어 넣은 것). 같은 번호를 자동으로 또 매기면
         서로 다른 배치가 한 이름으로 합쳐져 간트에 두 배치 분량이 한 줄로 나온다."""
    # 신규 배치의 이름 — 해 접두는 합성이 들어가는 해, 번호는 그 해 오늘 앞 실적의 마지막 다음부터(`_new_batch_names` — 월초 계획과 같은 자)
    order, first = [], {}
    for b in sorted(p.blocks, key=lambda x: x['start']):   # 설비 점유 기록을 시작 시각 순으로 훑으며
        if b['batch'].startswith('신규') and b['batch'] not in first:   # 아직 번호 못 받은 신규 배치를 처음 만나면 명단에 추가(첫 막대 = 합성 착수)
            first[b['batch']] = float(b['start']); order.append(b['batch'])
    rename = _new_batch_names(order, first, today, taken or [])   # 사람이 적어 넣은 번호는 건너뛴다
    for b in p.blocks:                              # 모든 블록의 배치 이름을 실제 번호로 교체
        if b['batch'] in rename:                    # 표에 있는 것(=신규)만
            b['batch'] = rename[b['batch']]
    p.renamed = rename                              # 교착 배치 이름(p.stuck)도 화면 이름으로 말하려고 남긴다
    fwd = []                                        # fwd = 캘린더에 그릴 '오늘 이후' 블록 목록
    for b in p.blocks:                              # 블록을 하나씩 보며 미래 것만 골라 담는다
        is_carry = b.get('kind') == 'carry'         # 이월(이미 시작된) 배치인지
        # 이월은 오늘 이후 시작하는 것만(진행 중 스텝은 실적이 그림) / 신규는 오늘에 걸친 것도 포함(막대 사라짐 방지)
        keep = (not b.get('inproc')) if is_carry else (b['end'] > today)
        if keep:                                    # 화면에 그릴 대상이면 복사본에 carry 표시를 달아 담는다
            nb = dict(b); nb['carry'] = is_carry; fwd.append(nb)
    return fwd, set(rename.values())                # (미래 블록 목록, 새로 붙인 신규 배치번호 집합)


_global = {}
_global_gen = [0]   # 캐시 세대 — 비울 때마다 오른다. 계산을 시작할 때의 세대와 끝날 때의 세대가 같을 때만 결과를 캐시에 넣는다


def _global_drop():
    """계획 캐시를 비운다. 자료(목표·실적·수동 배치)가 바뀌어 비웠는데, 그 전에 시작한 계산이 끝나면서 옛 자료로 낸 결과를
       다시 써 넣으면 다음 reload 까지 그 계획이 나간다(계산은 수 초, reload 는 락 밖) — 세대 번호로 그 쓰기를 막는다."""
    _global.clear()
    _global_gen[0] += 1
TRIM_CANDS = 6      # 초과 달에서 '빼 볼' 신규 배치 수(늦게 투입된 것부터). 1이면 그 하나가 부산물 연쇄로
                    #   기각될 때 같은 달의 다른 배치를 시도조차 못 해 탐색이 멈춘다. 올릴수록 시뮬 횟수가
                    #   비례해 늘므로, 개선이 실제로 더 나오는 선까지만 둔다.
                    #   3이면 그 달 충진이 5개인 구간에서 '먼저 투입된 것을 빼야 풀리는' 자리를 못 본다 —
                    #   빼도 부족이 안 생기는데 초과가 배치 2개어치 남는다. 6에서 그 자리가 풀리고
                    #   10까지 올려도 결과가 같아 더 넓힐 이유가 없다(응답시간 변화도 없음).


# 실적 원본이 마지막으로 바뀐 시각. 사내망에서는 실적 가져오기(mes_pull)를 돌릴 때마다 이 파일이 새로 써지는데,
#   서버가 기동 때 한 번 읽고 마는 구조라 그대로 두면 화면이 **기동 시점의 세상**에 머문다
#   (사람이 서버를 다시 켜야 최신 구간이 보인다). 파일이 바뀌었을 때만 다시 읽는다 —
#   주기 타이머로 무조건 다시 읽으면 안 바뀐 데이터에 계획 계산이 매번 딸려 온다.
_src_mtime = 0.0
_src_lock = threading.Lock()


def _src_stamp():
    try:
        return os.path.getmtime(SRC)
    except OSError:
        return 0.0


def _store_stamp():
    """저장소가 마지막으로 **쓰인** 시각. 읽기만 하면 안 움직인다(WAL 모드에서 읽기는 -wal 을
       건드리지 않는다 — 확인함). 본체 파일은 체크포인트 때만 바뀌므로 둘 중 늦은 쪽을 쓴다."""
    t = 0.0
    for suf in ("", "-wal"):
        try:
            t = max(t, os.path.getmtime(ST.PATH + suf))
        except OSError:
            pass
    return t


def refresh_if_changed():
    """실적 원본이 바뀌었으면 다시 읽는다. 안 바뀌었으면 아무 일도 안 한다(값 하나 비교)."""
    global _src_mtime
    m = _src_stamp()
    if not m or m == _src_mtime:
        return False
    with _src_lock:
        if m == _src_mtime:          # 다른 요청이 이미 다시 읽었다
            return False
        reload_data()
        _src_mtime = m
        return True


_plan_lock = threading.Lock()   # 계획 계산은 한 번에 하나 — 엔진의 전역 난수가 스레드 사이에 섞이면 같은 입력에 다른 답이 캐시된다


def plan_global(blk=None, cfg_over=None, mode='target', iters=12, lock=0):
    with _plan_lock:
        return _plan_global_impl(blk, cfg_over, mode, iters, lock)


def _plan_global_impl(blk=None, cfg_over=None, mode='target', iters=12, lock=0):
    """생산계획 탭 '▶ 시뮬레이션 시작' 버튼 → `/api/plan_global`이 이 함수를 호출한다.
       입력: blk=Event(정비) 목록, cfg_over=설정값 변경분,
             mode='target'(판매계획 맞춤) 또는 'fullcap'(설비 최대가동, 계획 무시).
       하는 일: 이번 달부터 연말까지, 각 달 판매목표(prod_plan)를 충족하도록 배치 투입 시점을
             반복적으로 보정한다(부족하면 더 넣고, 넘치면 빼거나 한 달 미룸 — 아래 반복문 참고).
       출력: fwd(캘린더에 그릴 미래 배치 블록) + monthly(월별 목표/계획생산/Full Capacity/달성률)
             + pre_util(그 달 병목 설비 가동률)·bot_lane(그 병목이 어느 설비인지)·wip(대기 합) — 전부 생산계획 탭 KPI·
             차트·캘린더에 쓰인다."""
    blk_all, bsig = _blk_norm(blk)               # Event(정비) 목록 정리 + 캐시용 서명
    # 시뮬레이션에는 '계획 반영' Event만 넘긴다 — 기록 전용(rec)은 설비를 안 세우므로 배치가 밀리지 않는다.
    blk = [b for b in blk_all if not b['rec']]
    blk_rec = [b for b in blk_all if b['rec']]   # 기록 전용 — 계산이 끝난 뒤 화면용 막대로만 덧붙인다
    cfguse, csig = _cfg_norm(cfg_over)           # 설정 변경분 정리 + 캐시용 서명
    sig = bsig + "|" + csig
    # 사람이 직접 꽂아 넣은 배치 — '오늘 이후'만 유효(이미 지난 자리는 못 바꾼다)
    MAN = [m for m in _manual_load() if m.get("kind") in ("merge", "rename") or m["t"] > today]   # 합치기·이름 바꾸기는 시각이 아니라 원배치가 정하므로 시각으로 거르지 않는다(늦추기·빼기는 그 시각이 지나면 뜻이 없다)
    msig = json.dumps([[m['t'], m['name'], m.get('kind', 'batch'), m.get('step', 'R1'), m.get('from'), m.get('kg')] for m in MAN], ensure_ascii=False)   # json 이라 이름에 구분자가 있어도 위조 불가
    _stops = drain_stops()                       # 드레인 — 그 공정에서 끝나는 배치(뒤 공정을 계획하지 않는다)
    # **합친 배치의 원배치는 합치는 공정의 앞 공정에서 끝난다**(드레인과 같은 길). 39 와 38 을 3차정제부터 합치면
    #   둘의 2차정제까지만 계획하고, 3차정제·충진은 '26#38+39' 하나가 한다(plan_simpy.merge_feed).
    for m in MAN:
        if m.get("kind") != "merge" or m.get("step") not in _DRAIN_ORDER:
            continue
        _si = _DRAIN_ORDER.index(m["step"])
        if _si <= 0:
            continue
        _pk = _DRAIN_ORDER[_si - 1]
        for _s in m.get("from") or []:
            if _s not in _stops or _DRAIN_ORDER.index(_pk) < _DRAIN_ORDER.index(_stops[_s]):
                _stops[_s] = _pk
    dsig = json.dumps([sorted(_stops.items()), drain_h()])   # 대기 기준(이월 잇기 한도)도 캐시 열쇠에
    key = (sig, mode, msig, int(bool(lock)), dsig)  # 캐시 키 = (Event·설정 서명, 모드, 수동 배치, 잠금, 드레인)
    if key in _global:
        return _global[key]                      # 같은 조건으로 이미 계산했으면 재계산 없이 바로 반환
    _gen0 = _global_gen[0]                        # 계산을 시작한 때의 캐시 세대(끝에서 견준다 — `_global_drop`)
    sp = d.get('prod_plan', {})                  # 월별 판매(생산)목표 — 생산계획 탭에서 사용자가 입력한 값
    last = len(A.MS) - 2                          # last = 마지막 달의 번호(달 경계 시각 배열 길이에서 역산, 보통 11=12월)
    tgt = {m: int(_plan_kg(sp.get(str(m)))) for m in range(CUR, last + 1)}   # 이번 달~12월 목표(읽을 수 없는 값은 0=목표 없음)
    # 사람이 간트에서 **뺀 신규 배치**(kind 'skip') — 그 배치가 충진되던 달의 **계획 목표**를 한 배치만큼 낮춰 다시 짠다.
    #   자동 배치는 그 달 목표를 맞추려고 넣은 것이라, 목표를 그대로 두고 막대만 지우면 채우기가 다른 자리에 도로 넣는다.
    #   자동 배치끼리는 서로 바꿔 끼울 수 있어 '그 막대'가 아니라 그 달 계획에서 한 배치가 빠진다.
    #   화면의 목표·부족·달성률은 **원래 목표**로 낸다(tgt_show) — 뺀 만큼 그 달이 모자라는 것은 사실이고, 숨기면 안 된다.
    tgt_show = dict(tgt)
    skip_kg = {}
    _bkg_s = float((cfguse or cfg).get('YIELD_PROD', BATCH_KG) or BATCH_KG)
    for _sk in MAN:
        if _sk.get('kind') != 'skip':
            continue
        try:
            _mi = A.month_index(float(_sk['t']))
        except Exception:
            continue
        if _mi in tgt and tgt_show[_mi] > 0:
            skip_kg[_mi] = skip_kg.get(_mi, 0.0) + _bkg_s
    for _mi, _v in skip_kg.items():
        tgt[_mi] = max(0, int(round(tgt_show[_mi] - _v)))

    def _month_of(h):
        """시각 h(시뮬레이션 시작에서 몇 시간째)가 몇 번째 달인지. 달력 밖(이듬해)이면 -1."""
        for i in range(last + 1):
            if A.MS[i] <= h < A.MS[i + 1]:
                return i
        return -1

    def kg_in(p, m):
        """시뮬레이션 결과 p에서, m번째 달에 충진 완료된 FP(일반+제품B) 총 kg."""
        w0, w1 = A.MS[m], A.MS[m + 1]
        return round(sum(v for t, v, k in p.prod_hist if w0 <= t < w1 and k in ('prod', 'B')))

    def build(N):
        """월별 투입 개수 딕셔너리 N(예: {7월:3, 8월:2, ...})을 받아, 각 배치의 실제 '합성 투입 시각'
           리스트로 바꾼다. 그 달 충진창(w0~w1)을 리드타임(LEAD_H)만큼 앞으로 당긴 구간에 N[m]개를
           고르게 흩어 넣는다 — 이게 "수요에서 역산해 투입 시점을 정하는" 핵심 로직.
           N[m]은 '자동으로 더 넣을 개수'다 — 사람이 꽂은 배치는 그 창의 자리 하나를 이미 쓰고 있고,
             그 몫은 무주입 기준선(got0)과 상한(CAPS)에서 각각 한 번씩 빠져 있으므로 여기서 또 빼지 않는다."""
        inj = []

        def slots(n, m):
            """m월 몫 투입 창에 자동 배치 n개의 자리를 잡는다.
               사람이 꽂은 자리는 장애물이 아니라 '이 창의 한 자리'로 함께 세운 뒤 그 자리만 결과에서
                 뺀다. 장애물로 취급해 남은 자리를 다시 균등 배분하면, 자동이 스스로 고른 자리에
                 그대로 고정했을 뿐인데 같은 창의 나머지 자리가 전부 옮겨간다.
               배분 기준은 달력이 아니라 'R1이 진짜 비는 시간'(이월 점유·정비 제외) — spread_free.
               창은 '오늘 이후'로 먼저 자른다(과거 자리를 만들었다 버리면 그 달 자리 수가 계산보다 적어진다)."""
            w0, w1 = man_win(m)
            if w1 - w0 <= 0:                    # 창이 통째로 과거면 이 달엔 신규 투입 불가
                return []
            fix = man_w.get(m, [])
            out = R.spread_free(max(0, n) + len(fix), w0, w1, busy_free, min_fit=r1h)
            for ft in sorted(fix, reverse=True):
                # 수동 배치가 쓰고 있는 자리 하나를 걷어낸다. '그 시각 이전의 마지막 자리'로 보는 이유:
                #   설비가 비선점이라 배치는 투입 시각에서 뒤로만 밀린다 — 화면에 보이는 착수시각은
                #   자기 투입 자리와 같거나 그보다 늦다. 가장 가까운 자리를 지우면 사람이 꽂은 자리
                #   바로 앞의 자동 자리가 남아, 간격 강제가 그 자동 배치를 통째로 버린다.
                if out:
                    out.pop(max((i for i, x in enumerate(out) if x <= ft), default=0))
            return out

        for m in range(CUR, last + 1):          # 이번 달부터 12월까지 각 달에 대해
            inj.extend(slots(N[m], m))
        # 이듬해 1월 몫 — 12월 후반에 착수하면 충진이 이듬해로 넘어가 '올해 표'엔 안 잡히지만,
        #   현장은 연말에도 계속 돌린다. 한 달 더 자리를 잡아야 12월 스케줄이 절반부터 텅 비지 않는다
        #   (생산량 집계는 12월까지만 하므로 수치는 안 부풀려진다). 몇 개인지는 `_jan_n` — 내년 1월 계획이 있으면 그것, 없으면 12월과 같은 양.
        inj.extend(slots(_jan_n(N), last + 1))
        # 달마다 따로 잡은 자리를 하나로 합친 뒤, 병목 주기보다 좁게 붙은 자리는 뒤로 민다.
        return gap(inj)


    # 탱크 출발 잔량은 요청 내내 안 바뀐다(today·설정·실적이 전부 고정) — run() 안에 두면
    #   시뮬 한 번마다 실적 전체를 다시 훑고 이벤트를 다시 정렬한다. 한 요청이 수백~천 번 도는 자리다.
    _tank0 = _plan_tank0(cfguse or cfg)

    # **같은 입력은 두 번 돌리지 않는다.** 시뮬은 투입 시각에 대해
    #   결정적이라(`plan_simpy` 가 진입 때 `random.seed`) 같은 자리를 다시 물으면 답이 같다.
    #   채우기·다듬기·밀기가 서로 같은 후보를 밟는 일이 흔하다(실측: 정비 1건에서
    #   시뮬 300회 중 100회가 중복). 여기서 한 번 걸러 주면 결과는 그대로고 시간만 준다.
    #   돌려주는 객체는 부르는 쪽이 읽기만 한다 — 고치는 곳이 생기면 이 메모는 틀린 답을 낸다.
    _memo = {}

    def run(inj):
        """투입 시각 리스트(inj)로 실제 시뮬레이션 한 번 돌리기(engine_v2 위에서 plan_simpy가 실행).
           이월 배치(진행 중인 것들)를 그대로 이어서 재생하고, 그 위에 신규 배치를 inj 시각에 넣는다."""
        k = tuple(inj)
        r = _memo.get(k)
        if r is None:
            r = _memo[k] = R.plan_simpy(d["actual"], today, cfguse or cfg, n_new=len(inj) + 6,
                                        blackouts=blk, tank_init=_tank0,
                                        inject_at=inj, inject_until=A.plan_end(), man_items=MAN,
                                        stop_at=_stops, carry_gap_h=drain_h())
        return r


    # ── 수요매칭 반복: 각 달 충진이 계획에 '맞거나 살짝 초과'하도록 투입개수 보정 ──
    #   부족 금지 원칙: 부족이 있는 안은 부족 없는 안을 절대 못 이긴다.
    #     배치가 250kg 덩어리라 부족 0·초과 0을 동시엔 못 만족 → 초과 쪽으로 기움
    #     (초과분은 시스템이 손대지 않음 — 필요 시 사람이 다음 달 계획 '입력값'을 직접 낮춰 흡수).
    #     달별 독립 채점: 각 달은 자기 목표하고만 비교 — 이번 달 부족을 다음 달 증산으로 벌충하거나,
    #       이번 달 초과로 다음 달 목표를 깎는 자동 보정은 없다(Full Capacity로도 못 채우는 달은 부족으로 남김).
    def score(g, p=None):
        """이번 시도의 점수(낮을수록 좋음). g=달별 실제 생산량, p=그 시뮬 결과(재공 계산용).
           튜플은 앞자리부터 비교되므로 그대로 우선순위가 된다:
             1순위 부족 여부(부족 있는 안은 없는 안을 절대 못 이긴다) → 2순위 총부족kg
             → 3순위 총초과kg → 4순위 평균 재공.
           4순위가 있어야 '목표를 똑같이 맞추는 안'이 여럿일 때 재공이 적은 쪽을 고른다.
           없으면 먼저 찾은 안이 그냥 채택돼, 같은 생산량을 더 많은 재공으로 만드는 계획이 남는다."""
        short = sum(max(0, tgt[m] - g[m]) for m in range(CUR, last + 1) if tgt[m])
        over = sum(max(0, g[m] - tgt[m]) for m in range(CUR, last + 1) if tgt[m])
        return (1 if short > 0 else 0, short, over,
                avg_wip(p.blocks) if p is not None else 0)

    # 배치 1개 산출량 = 사용 중인 설정(YIELD_PROD)에서 — 내부망(배치 산출량이 다른 공장)에서도 수요매칭 유지
    bkg = float((cfguse or cfg).get('YIELD_PROD', BATCH_KG) or BATCH_KG)
    # 초기 N = 무주입 베이스라인(이월 배치+자동 제품B 재처리)이 이미 채우는 양을 뺀 '부족분'만.
    #   목표치를 그대로 배치 수로 나누면, 이월분만으로 이미 달성한 달에도 신규 투입이 끼어 과잉생산이 된다.
    p0, _c0 = run([])                              # 신규 투입 0개로 한 번 돌려본다 = "가만히 둬도 이월분·자동 부산물
                                                     # 재처리로 이만큼은 채워진다"는 기준선(무주입 베이스라인)
    got0 = {m: kg_in(p0, m) + (oct_first if m == CUR else 0) for m in range(CUR, last + 1)}
    # busy_free = '합성을 시작할 수 없는 구간' 목록 = 이월 배치의 R1_A 점유 + R1_A에 걸린 정비(Event).
    #   사람이 꽂은 배치는 기준선 시뮬(p0)에도 함께 도므로 이름으로 걸러 뺀다 — 자리 배분(spread_free)과
    #   달별 상한(CAPS)은 수동 자리도 '이 계획의 한 자리'로 함께 세워야 하기 때문이다(아래 build 참고).
    _man_names = {str(m.get('name') or '') for m in MAN if (m.get('kind') or 'batch') == 'batch'}
    busy_free = [(b['start'], b['end']) for b in p0.blocks
                 if b.get('lane') == 'R1_A' and str(b.get('batch', '')) not in _man_names] + \
                [(bk['start_h'], bk['end_h']) for bk in (blk or []) if bk.get('lane') == 'R1_A']
    LEAD_H = R.lead_time(cfguse or cfg)   # 지금 적용 중인 설정(스텝 시간)으로 리드타임 재계산
    r1h = float((cfguse or cfg).get('R1', 72) or 72)   # R1 스텝 시간(h) — 시작점 뒤로 이만큼 통째로 비는 자리만 투입 후보(비선점이라 스텝 중간에 못 멈추므로)
    # busy_r1 = 거기에 사람이 꽂은 자리까지 더한 것 = '새 배치를 끼워 넣을 수 없는 구간'.
    #   나중에 배치를 하나 더 채워 볼 때(polish) 자동 배치가 수동 자리를 덮지 않게 하는 용도다.
    busy_r1 = busy_free + [(m['t'], m['t'] + r1h) for m in MAN
                           if (m.get('kind') or 'batch') == 'batch' and (m.get('step') or 'R1') == 'R1']
    # 병목 설비가 배치 하나에 붙잡히는 시간(h) = 배치 투입 최소 간격.
    BOT_H = R.bottleneck_cycle(cfguse or cfg)

    # 간격 강제는 '사람이 꽂은 자리'도 함께 세워야 한다 — 수동 배치도 병목을 그만큼 차지한다.
    #   빼고 세면 자동 배치가 수동 자리 바로 앞에 붙고, 그 자동 배치가 병목을 잡고 있는 동안
    #   수동 배치는 자기 자리에서 착수하지 못하고 기다린다(사람이 비워 둔 자리를 덮는 셈).
    _man_t = [round(float(m['t']), 1) for m in MAN
              if (m.get('kind') or 'batch') == 'batch' and (m.get('step') or 'R1') == 'R1']

    def man_win(m):
        """m월 몫을 '합성 투입'하는 창 [w0, w1) — 그 달 충진창을 리드타임만큼 앞으로 당긴 구간."""
        return max(A.MS[m] - LEAD_H, today - 1), (A.MS[m + 1] if m + 1 < len(A.MS) else A.plan_end()) - LEAD_H

    # 수동 배치를 '어느 달 몫'으로 셀지는 달력 달이 아니라 이 투입 창으로 가른다 — 아래 build·상한이
    #   전부 창 기준으로 도는데 달력으로 세면 리드타임만큼 어긋난 달에서 자동 몫을 깎게 된다.
    man_w = {}                               # {달: 그 달 투입 창에 사람이 꽂아 둔 자리 시각들}
    for _mt in _man_t:
        for _k in range(CUR, last + 2):      # last+1 = 이듬해 1월 몫 창
            _w0, _w1 = man_win(_k)
            if _w1 > _w0 and _w0 <= _mt < _w1:
                man_w.setdefault(_k, []).append(_mt)
                break

    def gap(times):
        """자동 투입 목록에 최소 간격을 강제한다(수동 자리는 고정으로 끼워 세운 뒤 결과에서 뺀다)."""
        out = R.enforce_gap(sorted(list(times) + _man_t), BOT_H, horizon=A.plan_end(), fixed=_man_t)
        _mt = set(_man_t)
        return [t for t in out if round(t, 1) not in _mt]

    # 달별 상한(창·이월은 안 변하므로 한 번만). 계산 규칙은 plan_simpy와 같은 함수를 쓴다 —
    #   두 계획 경로(생산계획 탭 / 월별 계획 스냅샷)가 서로 다른 상한을 쓰면 같은 목표에 다른 답이 나온다.
    #   사람이 꽂은 자리는 장애물이 아니라 '이미 쓴 한 자리'로 뺀다 — 장애물로 넣으면 그 72h가
    #   병목 주기 경계를 넘느냐에 따라 한 자리가 깎이기도 하고 안 깎이기도 해서, 같은 고정 1건에
    #   상한이 들쭉날쭉해진다.
    # 상한은 두 가지다 — 섞으면 고정 1건이 여러 번 차감된다.
    #   CAPS_PHYS = 설비가 허용하는 물리 상한(그 달 창에 자리가 몇 개 나는가). 사람이 꽂은 자리와 무관하다.
    #   CAPS      = 그 위에서 '자동 배치가 더 들어갈 수 있는' 자리 = 물리 상한 − 그 달 고정 건수.
    #   최대가동 탐색의 범위(_hi)와 월 투입개수(_nper_best)는 반드시 물리 상한으로 재야 한다. 고정을 뺀 값으로 재면
    #   그 수가 전 달에 일률로 적용돼, **고정과 상관없는 달의 자동 배치까지 한 개씩 깎인다**(자기 자리에 그대로
    #   고정해도 연 생산이 배치 하나 줄고 Full Capacity 참조값까지 함께 떨어진다).
    CAPS_PHYS = R.month_caps(range(CUR, last + 1), LEAD_H, today - 1, busy_free, BOT_H)

    # ── 이듬해 1월 몫 창(12월 중순 ~ 1월 중순 합성)의 개수 ──
    #   전에는 12월 개수(N[last]) 그대로였는데, 오늘이 12월 창 끝(1월 1일 − 리드타임 ≈ 12/13)을 넘으면 12월 창이 닫혀 N[last] = 0 이 되고
    #   그때부터 새 배치가 하나도 안 잡혔다(12/15 로 돌리면 신규 0). 현장 결정(2026-11-25):
    #     ① 설정 › 계획·공정 조건에 **내년 1월 계획**이 있으면 그 양(목표맞춤) — 배치 수로 올림, 그 창에 물리적으로 들어가는 만큼까지
    #     ② 없으면 12월 창이 열려 있는 동안은 지금처럼 12월과 같은 속도(N[last]), 닫힌 뒤에는 12월 목표와 같은 양
    #   Full Capacity 는 목표를 안 보므로 12월 창이 닫힌 뒤에는 그 창의 물리적 상한(month_caps 와 같은 자)
    _jw0, _jw1 = man_win(last + 1)
    _jmerged = []
    for _s, _e in sorted((min(a, b), max(a, b)) for a, b in busy_free):
        if _jmerged and _s <= _jmerged[-1][1]:
            _jmerged[-1] = (_jmerged[-1][0], max(_jmerged[-1][1], _e))
        else:
            _jmerged.append((_s, _e))
    _jfree = max(0.0, _jw1 - _jw0) - sum(max(0.0, min(_e, _jw1) - max(_s, _jw0)) for _s, _e in _jmerged)
    JAN_CAP = max(0, int(_jfree // max(1e-6, BOT_H))) if _jw1 > _jw0 else 0
    try:
        _jan_kg = float((month_doc(PROD_PLAN_DOC)[1] or {}).get(_month_key(last + 1)) or 0)
    except (TypeError, ValueError):
        _jan_kg = 0.0

    def _jan_n(N):
        """이듬해 1월 몫 창에 넣을 신규 개수(위 규칙)."""
        if mode != 'fullcap' and _jan_kg > 0:
            return min(JAN_CAP, int(math.ceil(_jan_kg / bkg)))
        if CAPS_PHYS.get(last, 0) > 0:
            return N[last]
        if mode == 'fullcap':
            return JAN_CAP
        return min(JAN_CAP, int(math.ceil(max(0, tgt.get(last, 0)) / bkg)))
    _manc = {m: len(man_w.get(m, [])) for m in range(CUR, last + 1)}   # 그 달에 사람이 꽂아 둔 자리 수
    CAPS = {m: max(0, v - _manc.get(m, 0)) for m, v in CAPS_PHYS.items()}

    def _full_pick():
        """최대가동 후보 탐색 → 채택안 (월투입개수, 시뮬결과, 이월, 생산kg, 재공, 투입목록).
           목표맞춤·최대가동·잠금 세 경로가 이 함수 하나를 쓴다 — Full Capacity는 '이 설비로
           최대 얼마나 만들 수 있나'라는 참조값이라 어느 경로에서 보든 같은 값이어야 한다."""

        # ── Full Capacity(설비가 허용하는 최대 생산량) — 목표맞춤보다 '먼저' 구한다 ──
        #   목표맞춤과 같은 언어로 계산한다: 각 달의 투입 창에서 1차합성이 비는 시간을 기준으로 자리를 잡고,
        #     병목은 엔진이 알아서 포화시킨다.
        #   단, '많이 넣을수록 좋다'가 아니다. 병목(정제)이 소화할 수 있는 양을 넘겨 합성을 투입하면
        #     생산량은 그대로인데 대기줄만 길어져 WIP(재공)가 폭증하고, 소화 못 한 배치는 연말 뒤로 밀려
        #     '올해 능력'도 아니게 된다.
        #     그래서 월 투입개수를 하나씩 늘려보며 '연말까지 생산량'이 더는 안 느는 지점에서 멈춘다 =
        #     최대 생산량을 내는 안들 중 WIP가 가장 작은 안(최적화 원칙 ①생산량 최대 → ③그 안에서 WIP 최소).
        def _full_run(nper):
            """월 nper개씩 투입했을 때의 (시뮬결과, 이월, 연말까지 생산kg).
               자리 계산도 시뮬 실행도 생산계획 모드와 같은 build/run을 쓴다 —
                 다른 건 '몇 개를 넣느냐'뿐(생산계획 모드는 달마다 다른 수, 여기선 모든 달 같은 수).
                 창 계산을 여기에 따로 한 벌 더 두면 한쪽만 고쳤을 때 두 모드가 어긋난다."""
            # 창에 들어갈 수 있는 수를 넘겨 넣지 않는다(생산계획 모드와 같은 상한)
            #   달마다 '자동 nper개'가 아니라 '고정까지 합쳐 nper개'가 되게 — 고정이 있는 달은 그만큼 자동을 덜 넣는다
            _inj = build({m: max(0, min(nper, CAPS_PHYS[m]) - _manc.get(m, 0)) for m in range(CUR, last + 1)})
            pp, cc = run(_inj)
            HZ = A.MS[-1]                           # 연말 = 집계 경계. 이듬해로 넘어간 생산은 '올해 능력'이 아니므로 안 센다
            kg = sum(v for t, v, k in pp.prod_hist if today <= t < HZ and k in ('prod', 'B'))
            return pp, cc, kg, _inj

        # Full Capacity = '무조건 많이 넣기'가 아니라 최대 생산량을 내는 안 중 재공(WIP)이 가장 적은 안.
        #   생산량이 몇 % 느는 대신 WIP가 몇 배로 뛰는 구간은, 병목(정제)이 이미 포화인데 합성만 더
        #   밀어넣은 것이다(간트에서 1차합성이 빈틈없이 붙어 보이는 모습).
        #   그래서 월 투입개수를 늘려가며 돌려 보다가 생산량이 두 번 연속 안 늘면 멈추고,
        #   그때까지 본 후보 중 '최대 생산량의 FULL_KEEP 이상'인 안들에서 WIP 최소를 고른다.
        FULL_KEEP = 0.97                            # 동률(97% 이내) 최대생산 후보 중 재공 최소를 고른다.
        #   기본 설정에서는 월투입 한 칸이 생산량을 ~12% 움직여 3% 밴드에 차상위 후보가 못 들어온다 —
        #   즉 'kg을 양보하고 wip을 얻는' 선택은 배치가 총량 대비 잘게 쪼개진 공장에서만 일어난다.
        _cands = []                                 # (월투입개수, 시뮬결과, 이월, 생산kg, WIP)
        _hi = max(CAPS_PHYS.values(), default=0)   # 탐색 범위는 물리 상한 — 고정 때문에 좁아지면 안 된다
        for nper in range(2, min(_hi, 12) + 2):
            p_try, c_try, kg_try, inj_try = _full_run(nper)
            _cands.append((nper, p_try, c_try, kg_try, avg_wip(p_try.blocks), inj_try))
            # 두 번 연속 생산량이 안 늘면 더 볼 필요 없음(병목 포화)
            if len(_cands) >= 3 and kg_try <= _cands[-3][3] + 1e-6:
                break
        if not _cands:
            # 어느 달에도 신규 배치가 물리적으로 안 들어가는 상황(투입 창이 다 지났거나, 1차합성이
            #   남은 기간 내내 정비로 막힘). 이때 '최대 생산능력'은 이월 배치와 자동 제품B가 만드는 양이다.
            #   후보를 비워 두면 아래 max()가 터져 계획 요청 전체가 실패하므로 0개 안을 넣어 둔다.
            _p0, _c0, _kg0, _inj0 = _full_run(0)
            _cands.append((0, _p0, _c0, _kg0, avg_wip(_p0.blocks), _inj0))
        _best_kg = max(c[3] for c in _cands)
        _ok = [c for c in _cands if c[3] >= _best_kg * FULL_KEEP] or _cands
        _pick = min(_ok, key=lambda c: c[4])        # 그중 재공이 가장 적은 안
        return _pick

    # ── 잠금(독립 이동) 모드 — 화면의 신규 배치 전부가 사람 손으로 자리에 못박힌 상태.
    #   자동 배분·검증 채우기·다듬기·오른쪽 밀기를 전부 건너뛴다: 여기서 배치를
    #   더하거나 빼면 "옮긴 배치만 움직인다"는 약속이 깨진다(실측: 채우기가 부족해진 달에 새 배치
    #   26#91·92를 끼워 넣었다). 부족·초과가 남아도 그대로 보여준다 — 잠금은 사람이 계획을
    #   통제하겠다는 뜻이고, 제품B(탱크)는 물리 규칙대로만 다시 계산된다.
    if lock and MAN:
        p, carry = run([])
        got = {m: kg_in(p, m) + (oct_first if m == CUR else 0) for m in range(CUR, last + 1)}
        # 최대가동 탐색은 잠금에서도 돌린다 — 결과를 계획에 쓰지 않고 Full Capacity 열(설비 능력
        #   참조선)에만 쓴다. 잠긴 계획을 그대로 능력선으로 두면 '이 달 설비 최대 = 못박은 몫'이
        #   되어, 배치를 안 꽂은 달의 설비 능력이 0kg으로 보고된다.
        pf, _full_inj, _final_inj = _full_pick()[1], [], []
    else:
        _nper_best, pf, cf, _, _, _full_inj = _full_pick()   # _nper_best = 채택안의 '월 투입개수'

        # ── 목표맞춤 모드의 진짜 상한 = min(창 수용량, Full Capacity가 고른 월 투입개수) ──
        #   왜: CAPS는 '창에 자리가 몇 개 나는가'까지만 본다. 그 자리를 다 채웠을 때 정제가 실제로
        #     소화하는지는 돌려 봐야 안다. 목표가 설비 능력을 넘으면(예: 월 5,000kg) N이 CAPS까지
        #     치솟아, 생산량은 하나도 안 늘면서 대기줄만 길어진다(생산량은 Full Capacity와 같은데 WIP만 몇 배).
        #     달성 불가능한 목표는 Full Capacity와 같은 결과를 내야 한다.
        #   그래서 Full Capacity 탐색이 '더 넣어도 생산량이 안 는다'고 확인한 개수(_nper_best)를
        #     그대로 상한으로 쓴다. 목표가 달성 불가능하면 N = min(CAPS, _nper_best) 가 되어
        #     _full_run(_nper_best)와 같은 투입안이 나온다 = 두 모드가 구조적으로 일치한다.
        #     병목이 어느 설비인지 알아낼 필요가 없다 — 실제로 돌려 본 결과로 정하므로 데이터가 바뀌어도 성립.
        CAPW = {m: max(0, min(CAPS_PHYS[m], _nper_best) - _manc.get(m, 0)) for m in range(CUR, last + 1)}   # 고정은 여기서 한 번만 빠진다
        # 목표 - 이미 채워진 양 = 진짜 부족분만 신규 투입. 올림(ceil) — 조금이라도 부족하면 1개 더(부족 금지)
        # [-1e-9] = 부동소수점 보정: 나눗셈이 4.0000000001처럼 나와 4가 5로 올림되는 것 방지(진짜 4.0은 4로)
        # 초기 개수도 상한(CAPW)을 넘지 않게 — 넘겨 봐야 다음 달로 밀리거나 재공만 쌓일 뿐이다
        N = {m: min(CAPW[m], max(0, math.ceil((tgt[m] - got0[m]) / bkg - 1e-9))) for m in range(CUR, last + 1)}
        # best = 지금까지 가장 좋았던 (시뮬결과, 이월배치, 달별 생산량), best_sc = 그때의 점수(작을수록 좋음),
        # best_inj = 그때의 투입 시각 목록. 처음에는 아직 아무것도 없으므로 점수를 아주 큰 값으로 둔다.
        best = None; best_sc = (2, 9e18, 9e18, 9e18); best_inj = []
        # ── 반복 보정: N(달별 투입 개수)을 조금씩 조정하며 시뮬레이션을 여러 번 돌려, 목표에 가장 가까운
        #    조합을 찾는다(탐색적 시뮬레이션). 한 달에 한 번 하는 계산이라 여러 번 돌려도 무리 없음.
        for _ in range(iters + 4):                      # 정해진 횟수만큼 '투입 개수 조정 → 시뮬 → 채점'을 반복
            inj = build(N)                              # 현재 달별 투입 개수 N → 실제 투입 시각 목록
            p, carry = run(inj)                         # 그 투입으로 시뮬레이션 1회
            got = {m: kg_in(p, m) + (oct_first if m == CUR else 0) for m in range(CUR, last + 1)}  # 달별 실제 생산량(당월은 실적 포함)
            sc = score(got, p)                          # 목표와 얼마나 어긋났는지 점수(작을수록 좋음)
            if sc < best_sc:                            # 지금까지 중 가장 목표에 가까운 조합을 기억해 둔다
                best_sc = sc; best = (p, carry, dict(got)); best_inj = list(inj)
            for m in range(CUR, last + 1):              # 각 달을 보며 다음 시도용 투입 개수를 ±1개씩 미세 조정
                if A.MS[m + 1] - LEAD_H <= today - 1:   # 투입 창이 통째로 과거 → 늘려도 소용없음(헛도는 +1 방지)
                    continue
                if tgt[m]:                              # 목표가 정해진 달만 조정(목표 0인 달은 손대지 않음)
                    dd = (tgt[m] - got[m]) / bkg        # 부족·초과분을 '배치 몇 개어치'인지로 환산
                    # +1: 조금이라도 부족하면(부족 금지) · −1: 배치 1개를 빼도 목표 이상일 때만(진동 방지)
                    step = 1 if dd > 1e-6 else -1 if dd < -1.0 else 0
                    # 상한(CAPW)을 넘겨 늘리지 않는다 — 넘겨 봐야 전부 다음 달로 밀려 그 달은 그대로
                    #   부족이고 다음 달만 과잉이 되거나(창 초과), 생산량은 그대로인데 재공만 쌓인다(병목 초과).
                    N[m] = max(0, min(CAPW[m], N[m] + step))
        # ── 트림(다듬기) 패스: 목표를 이미 넘긴 달에 떨어지는 '신규' 배치를 하나씩 빼보고 점수가 좋아지면 확정 ──
        #   (위 반복 보정은 전체 달을 동시에 조정하다 보니 '이미 목표 채운 달에 배치 하나가 남아 초과'가 되는
        #    경우가 남을 수 있음 — 이 패스가 그런 초과분을 ①제거하거나 ②다음 달로 미루는 걸 시도해 걸러낸다)
        #   매핑: feed()가 정렬된 주입시각 순서대로 '신규K'를 투입하므로, 초과 달에 충진된 신규K → sorted(inj)[K-1] 제거.
        for _ in range(6):                                           # 최대 6번까지 '초과분 덜어내기'를 시도
            _p, _c, g = best                                         # g = 현재 최선안의 달별 생산량
            sinj = sorted(best_inj)                                  # 투입 시각을 순서대로(엔진이 이 순서로 신규1,2,3…을 만든다)
            cands = []                                               # cands = 이번에 시험해 볼 '수정된 투입 목록' 후보들
            for m in range(CUR, last + 1):                           # 각 달을 보며 초과한 달을 찾는다
                if tgt[m] and g.get(m, 0) - tgt[m] >= bkg * 0.9:    # 배치 1개 가까이 초과한 달
                    # ks = 그 달에 충진이 끝난 '신규' 배치들의 순번(신규3 → 3)
                    ks = [int(str(b['batch']).replace('신규', '')) for b in _p.blocks
                          if b.get('lane') == 'FILL' and str(b.get('batch', '')).startswith('신규')
                          and A.MS[m] <= b['end'] < A.MS[m + 1]]
                    ks = [k for k in ks if 1 <= k <= len(sinj)]      # 투입 목록 범위를 벗어난 번호는 제외(안전 확인)
                    # 그 달에 충진된 신규를 '늦게 투입된 순서로' 여러 개 후보에 올린다.
                    #   가장 나중 것 하나만 보면, 그 하나를 빼는 게 부산물 연쇄로 제품B를 없애 부족을
                    #   만들 때 같은 달의 다른 배치는 시도조차 안 된다 — 그 자리에서 탐색이 멈춰
                    #   목표를 조금 올렸을 뿐인데 더 나쁜 안이 나오는 일이 생긴다.
                    for k in sorted(ks, reverse=True)[:TRIM_CANDS]:
                        t = sinj[k - 1]                              # 그 배치의 투입 시각
                        ci = best_inj.index(t)                       # 그 시각이 투입 목록에서 몇 번째인지
                        rm = best_inj[:ci] + best_inj[ci + 1:]       # 그 하나만 뺀 목록
                        cands.append(rm)                             # ① 그 주입 제거
                        if m < last:                                 # 12월이 아니면(뒤에 미룰 달이 있으면)
                            cands.append(gap(rm + [t + (A.MS[m + 1] - A.MS[m])]))   # ② 한 달 뒤로 미루기
            if not cands:
                break                                                # 초과한 달이 없으면 더 다듬을 게 없으니 종료
            stepped = False                                          # 이번 회차에 실제로 개선이 있었는지 표시
            for inj2 in cands:                                       # 모든 후보 평가 → 가장 좋은 개선 채택
                p2, c2 = run(inj2)                                   # 후보 투입안으로 다시 시뮬레이션
                got2 = {m: kg_in(p2, m) + (oct_first if m == CUR else 0) for m in range(CUR, last + 1)}
                sc2 = score(got2, p2)
                if sc2 < best_sc:                                    # 점수가 좋아졌으면(부족 생기는 후보는 튜플 1순위에서 탈락) 교체
                    best_sc = sc2; best = (p2, c2, got2); best_inj = inj2; stepped = True
            if not stepped:
                break                                                # 어떤 후보도 개선이 안 되면 더 반복해도 소용없으므로 종료
        # Full Capacity가 고른 투입안은 '마무리 패스를 지난 뒤' 아래에서 같은 점수로 견준다 —
        #   목표맞춤 탐색이 못 만나는 조합이 있어 후보로 꼭 넣어야 하고, 그래야 '목표맞춤이
        #   최대가동보다 나쁜 계획을 내놓는' 일이 없다.
        _gotf = {m: kg_in(pf, m) + (oct_first if m == CUR else 0) for m in range(CUR, last + 1)} if _full_inj else None

        p, carry, got = best                            # 반복+트림 중 가장 목표에 가까웠던 조합을 최종 채택

        # ── 마무리: 오른쪽 밀기 ──
        #   여기까지는 '몇 개를 언제 넣을까'를 정했다. 그 계획을 그대로 돌려 보면, 앞 배치가 병목을
        #   비켜줄 때까지 원료를 넣어 놓고 기다리는 배치가 생긴다(= 재공). 기다릴 거면 늦게 넣는 게 낫다.
        #   그래서 각 배치를 '자기가 기다린 시간'만큼 뒤로 밀어 본다 — 설비를 잡는 시각은 그대로라
        #   달별 생산량은 유지되고 재공만 준다. 한 달이라도 줄면 그 밀기는 버린다.
        def polish(inj0, p0, c0, got0, do_trim, tgt_use=None):
            """계획 하나를 '넣어보고 결과로 판정'하는 마무리 패스 — 부족한 달은 채우고(채우기),
               초과한 달은 덜어낸다(다듬기). target·fullcap 후보 모두 같은 패스를 지나야
               마지막 비교가 같은 잣대가 된다(안 그러면 채우기 전 원본으로 재서 잘못 탈락한다)."""
            p, carry, got, _final_inj = p0, c0, dict(got0), list(inj0)
            tg_ = tgt_use or tgt          # Full Capacity 는 목표 대신 '무한 목표'로 채운다 — 설비 최대가 목표에 매이지 않게

            # ── 검증 채우기: 부족한 달에 배치 1개를 '실제로 넣어 보고' 좋아질 때만 채택 ──
            #   균등 배치 + 개수 보정(±1)은 상한(CAPW)과 자리 규칙 안에서만 움직여서, 창이 오늘로 잘린
            #   당월처럼 물리적으로는 들어가는 자리를 놓칠 수 있다. 여기서는 규칙으로 예측하지 않는다 —
            #   후보를 시뮬레이션으로 돌려 ①총부족이 실제로 줄고 ②합성 밀집(dense_pairs)이 늘지 않을
            #   때만 채택한다. 나쁜 자리(병목 포화·정비 뒤 줄서기)는 결과에서 걸러지므로 예측 규칙이 필요 없다.
            #   후보 순서(이른 자리부터)와 '첫 개선 채택'은 고정 — 같은 입력이면 target/fullcap이 같은 답을
            #   내야 하므로(달성 불가 목표 = Full Capacity와 같은 일정, 불변식 ⑦). 두 모드 모두 이 패스를 지난다.
            for _ in range(4):                                           # 채택될 때마다 처음부터 다시 훑는다(한 패스에 4번까지 — 종결 보장)
                _took = False
                _short0 = sum(max(0, tg_[mm] - got.get(mm, 0)) for mm in range(CUR, last + 1))
                for m in range(CUR, last + 1):
                    if not tg_[m] or tg_[m] - got.get(m, 0) <= 1e-6:     # 부족한 달만 시도
                        continue
                    w0, w1 = man_win(m)                              # 투입 창 정의는 man_win 한 곳에만 둔다
                    if w1 - w0 <= 0:                                     # 창이 통째로 과거면 넣을 방법이 없음
                        continue
                    if sum(1 for _t in _final_inj if w0 <= _t < w1) >= CAPW[m] + 2:   # 시도 한도(검증이 거르니 여유 2개면 충분)
                        continue
                    # 이미 계획된 투입도 '병목 주기 폭'의 장애물로 — 병목 리듬을 깨고 바로 옆에 붙는 자리는 후보에서 제외
                    busy_all = busy_r1 + [(_t, _t + BOT_H) for _t in _final_inj]
                    _t0 = R.earliest_free(w0, w1, busy_all, r1h)
                    seeds = ([_t0] if _t0 is not None else []) + R.spread_free(2, w0, w1, busy_all, min_fit=r1h)
                    # 사람이 꽂은 자리가 든 창은 '창 맨 앞' 자리를 하나 더 본다(장애물=이월·정비·고정만 보고 가장 이른 자리).
                    #   간격 강제(gap)는 자동 배치를 뒤로 밀어 자리를 내지만 고정은 못 민다 — 고정 바로 앞 병목 주기 안에
                    #   든 자동 자리는 버린다. 위 두 후보는 고정을 R1 폭(72h)으로만 세서 고정 앞의 병목 주기보다 좁은 틈을
                    #   빈자리로 보고 전부 거기 떨어져, 넣는 족족 버려진다. 고정이 없으면 앞쪽 후보가 뒤 배치를 병목 주기로
                    #   밀어 붙여 창마다 한 자리를 더 내는데, 고정이 그 길을 막아 자기 자동 자리에 그대로 고정했을 뿐인데
                    #   배치 둘을 잃었다(실측: 목표 2200 · 26#72 고정 19→17). 고정 앞 자동 배치를 창 앞으로 당겨 붙여야 그
                    #   자리가 난다. 맨 뒤에 붙이므로 기존 후보가 통하면 그대로이고, 고정이 없는 창은 후보가 안 바뀐다.
                    if man_w.get(m):
                        _tl = R.earliest_free(w0, w1, busy_r1, r1h)
                        if _tl is not None:
                            seeds.append(_tl)
                    _dense0 = R.dense_pairs(p.blocks)
                    for t2 in dict.fromkeys(round(x, 1) for x in seeds):
                        inj2 = gap(_final_inj + [t2])
                        p2, c2 = run(inj2)
                        got2 = {mm: kg_in(p2, mm) + (oct_first if mm == CUR else 0) for mm in range(CUR, last + 1)}
                        _short2 = sum(max(0, tg_[mm] - got2.get(mm, 0)) for mm in range(CUR, last + 1))
                        if _short2 < _short0 - 1 and R.dense_pairs(p2.blocks) <= _dense0:
                            p, carry, got, _final_inj = p2, c2, got2, inj2
                            _took = True
                            break
                    if _took:
                        break
                if _took:
                    continue
                if not do_trim:                                          # Full Capacity는 '설비 최대'가 정의 —
                    break                                                #   목표 기준 초과를 깎으면 의미가 깨진다(다듬기 제외)
                # ── 검증 다듬기(채우기의 대칭): 초과 달의 신규 배치를 빼거나 한 달 미뤄 보고,
                #    부족이 안 늘면서 총초과가 줄 때만 채택 — ±1 루프가 부족 달 몫을 옆 달에 몰아둔 것을
                #    채우기가 그 달을 직접 채운 뒤에 덜어낸다. 달성 불가 목표에선 초과가 없어 발화하지 않는다(⑦ 무관).
                _over0 = sum(max(0, got.get(mm, 0) - tgt[mm]) for mm in range(CUR, last + 1) if tgt[mm])
                for m in range(CUR, last + 1):
                    if not tgt[m] or got.get(m, 0) - tgt[m] < bkg * 0.9:   # 배치 1개 가까이 초과한 달만
                        continue
                    sinj = sorted(_final_inj)
                    ks = [int(str(b['batch']).replace('신규', '')) for b in p.blocks
                          if b.get('lane') == 'FILL' and str(b.get('batch', '')).startswith('신규')
                          and A.MS[m] <= b['end'] < A.MS[m + 1]]
                    ks = [k for k in ks if 1 <= k <= len(sinj)]
                    if not ks:
                        continue
                    cands2 = []                                            # 늦게 투입된 순서로 여러 개 — 위 트림 패스와 같은 이유
                    for k in sorted(ks, reverse=True)[:TRIM_CANDS]:
                        t = sinj[k - 1]
                        rm = [x for x in _final_inj if x != t]
                        cands2.append(rm)
                        if m < last:
                            cands2.append(gap(rm + [t + (A.MS[m + 1] - A.MS[m])]))
                    _dense0 = R.dense_pairs(p.blocks)
                    for inj2 in cands2:                                    # ① 제거 → ② 한 달 미루기 순서(고정)
                        p2, c2 = run(inj2)
                        got2 = {mm: kg_in(p2, mm) + (oct_first if mm == CUR else 0) for mm in range(CUR, last + 1)}
                        _short2 = sum(max(0, tgt[mm] - got2.get(mm, 0)) for mm in range(CUR, last + 1))
                        _over2 = sum(max(0, got2.get(mm, 0) - tgt[mm]) for mm in range(CUR, last + 1) if tgt[mm])
                        if _short2 <= _short0 + 1 and _over2 < _over0 - 1 and R.dense_pairs(p2.blocks) <= _dense0:
                            p, carry, got, _final_inj = p2, c2, got2, inj2
                            _took = True
                            break
                    if _took:
                        break
                if not _took:
                    break

            return p, carry, got, _final_inj

        # Full Capacity 모드는 자기 투입안(최대가동)을 마무리 패스에 태운다 — 다듬기는 하지 않는다('설비 최대'가 정의)
        if mode == 'fullcap':
            p, carry, got, _final_inj = polish(list(_full_inj), pf, cf, _gotf, False, {mm: 10 ** 9 for mm in range(CUR, last + 1)}) if _full_inj else (p, carry, got, [])
        else:
            p, carry, got, _final_inj = polish(best_inj, p, carry, got, True)
        # Full Capacity가 고른 투입안도 '같은 마무리 패스를 지난 뒤' 같은 점수로 재서, 더 좋으면 그걸 쓴다 —
        #   목표맞춤 탐색이 못 만나는 조합이 있고, 채우기 전 원본으로 재면 최대가동 쪽이 부당하게 진다.
        if mode != 'fullcap' and _full_inj:
            _pf2, _cf2, _gf2, _if2 = polish(_full_inj, pf, cf, _gotf, True)
            if score(_gf2, _pf2) < score(got, p):
                p, carry, got, _final_inj = _pf2, _cf2, _gf2, _if2
    if _final_inj:
        _mkg = lambda pp: {m: kg_in(pp, m) for m in range(CUR, last + 1)}
        # 사람이 꽂은 자리 보호 — 이름으로 건다. 수동 배치는 자동 투입목록(_final_inj)에 없어
        #   man_items로 따로 넘어가므로, 투입시각을 걸러내는 fixed=로는 보호되지 않는다(걸러낼 것이
        #   목록에 없다). 실제로 막아야 하는 것은 '자동 배치가 사람이 비워 둔 자리로 밀려 들어와
        #   고정 배치를 늦추는 것'이라, 밀기 전후로 고정 배치의 착수시각을 견줘 판정한다.
        #   제품B는 뺀다 — 그 착수 시각은 사람이 아니라 부산물 탱크가 문턱을 넘는 때가 정한다.
        #   '사람이 찍은 시각보다 늦게 착수할 수 있다'가 규칙인데 핀으로 묶으면, 트리거를 뒤로
        #   미루는 개선안이 전부 기각돼 걷어낼 수 있는 대기가 남는다.
        _pins = {str(m.get('name') or '') for m in MAN if (m.get('kind') or 'batch') == 'batch'} - {''}   # 사람이 시각을 꽂은 배치만 — 합친·이름 바꾼·늦춘·뺀 것은 시각이 아니라 원배치·목표가 정한다
        p, carry, _final_inj = R.right_shift(run, _final_inj, p, carry, _mkg, BOT_H, A.plan_end(), pins=_pins)
        # 전체 밀기가 한 배치 때문에 통째로 기각되는 계획(배치가 빽빽한 최대가동·높은 목표)에서는
        #   밀어도 손해가 없는 대기가 그대로 남는다 → 배치별로 하나씩 더 밀어 본다.
        p, carry, _final_inj = R.shift_each(run, _final_inj, p, carry, _mkg, BOT_H, A.plan_end(), pins=_pins)
        # 마무리 — **짧은 계단으로 한 번 더.** 큰 이동을 다 훑은 뒤에 남는 대기는 2~4h짜리라
        #   기본 하한(6h)에 걸려 손을 못 댄다(실측: 10월 목표 1600에서 26#77·26#79의 용제제거→
        #   Pre정제 사이 3.6h·2.4h가 그대로 남았다. 짧은 계단을 주면 그 자리가 사라진다).
        #   **순서가 중요하다** — 처음부터 섞으면 짧은 이동이 예산과 경로를 먼저 차지해 큰 이동이
        #   밀린다. 그래서 큰 패스를 끝낸 뒤 별도 예산으로 돌린다.
        #   여기에 '화면 총 대기(wait_in)가 늘면 기각'을 더한다 — 판정자(_wip_raw)는 여정이 끝난
        #   배치만 세므로, 배치가 연말 밖으로 밀리면 점수만 좋아지고 화면 숫자는 커질 수 있다.
        #   이 판정은 옛 자(A·B 라인 대기 절반 — 배치 하나 기준)를 그대로 쓴다: 화면 총 대기는 2026-10-24 부터 대기를 모두 세지만,
        #   이 자리는 '배치가 연말 밖으로 밀려 숫자가 커지는 것'을 막는 판정이라 어느 자로 재도 같은 일을 하고, 바꾸면 계획 결과가 달라진다.
        _wguard = lambda bl: sum(float(R.wait_in(bl, A.MS[m], A.MS[m + 1], ab_w=0.5)) for m in range(CUR + 1, last + 1))
        p, carry, _final_inj = R.shift_each(run, _final_inj, p, carry, _mkg, BOT_H, A.plan_end(),
                                            pins=_pins, budget=240, steps=R.FINE_STEPS,
                                            floor=R.FINE_FLOOR, guard=_wguard, strict_kg=True)
        # ── 마지막 다듬기 — **밀기를 확정한 뒤에 한 번 더** 뺄 배치를 찾는다.
        #   앞의 다듬기는 자리를 옮기기 **전**의 일정에서 판정했다. 그 뒤 배치를 밀면
        #   일정이 달라져, 그때는 부족을 만들던 배치가 지금은 빼도 되는 배치가 된다
        #   (실측: 목표1800에서 첫 투입을 빼면 초과가 배치 하나만큼 줄고 부족은 그대로).
        #   한 번만 훑고 한 개만 뺀다 — 빼면 일정이 또 달라져 밀기부터 다시 해야 하는데, 그걸
        #   반복하면 응답시간이 배로 늘고 수렴도 보장할 수 없다.
        if mode == 'target' and _final_inj:
            _base_got = {m: kg_in(p, m) + (oct_first if m == CUR else 0) for m in range(CUR, last + 1)}
            _base = score(_base_got, p)
            _st0 = R.pin_starts(p.blocks, _pins) if _pins else None
            _bi, _bp, _bc, _bs = None, None, None, _base
            for _i in range(len(_final_inj)):
                _try = _final_inj[:_i] + _final_inj[_i + 1:]
                _p2, _c2 = run(_try)
                if _st0 is not None and not R.pins_ok(_st0, R.pin_starts(_p2.blocks, _pins)):
                    continue                                  # 사람이 꽂은 배치가 늦어지면 기각
                _g2 = {m: kg_in(_p2, m) + (oct_first if m == CUR else 0) for m in range(CUR, last + 1)}
                _s2 = score(_g2, _p2)
                if _s2 < _bs:
                    _bi, _bp, _bc, _bs = _try, _p2, _c2, _s2
            if _bi is not None:
                _final_inj, p, carry = _bi, _bp, _bc
        got = {m: kg_in(p, m) + (oct_first if m == CUR else 0) for m in range(CUR, last + 1)}

    fwd, new_names = _process_fwd(p, carry, taken=[m['name'] for m in MAN])     # fwd = 캘린더에 그릴 미래 블록, new_names = 신규 배치번호들
    # 기록 전용 Event를 화면용 막대로만 덧붙인다 — 시뮬레이션에는 안 넣었으므로 배치는 이 구간에도 그대로 돈다.
    #   rec 표시를 달아 간트가 '설비를 세운 것'과 다르게 그리고, 사유는 note로 실어 툴팁에 띄운다.
    for bk in blk_rec:
        fwd.append(dict(lane=bk['lane'], batch='정비', kind='maint', rec=True,
                        start=round(bk['start_h'], 1), end=round(bk['end_h'], 1),
                        note=bk['reason'], carry=False))
    # 사람이 직접 꽂은 일반 배치도 '이번 계획의 신규'다 — 빼면 그 배치의 대기가 KPI(총 대기·평균 재공)에
    #   안 잡혀, 커스터마이징한 계획인데 카드는 옵티마이저가 넣은 배치만 보고 있는 상태가 된다.
    #   제품B는 자동 생성분과 같은 기준으로 원래부터 제외한다(지표 대상은 일반 배치).
    new_names = set(new_names) | {m['name'] for m in MAN if m.get('kind', 'batch') == 'batch'}
    # 과거 달(1월~전월) = 실적, 현재~12월 = 계획. → 1~12월 전부를 한 표로.
    sp2 = d.get('prod_plan', {})
    # Capacity Limit(회색 참조) = 설비 월 최대. 과거 달도 '실적'이 아니라 일관된 능력선으로(과거를 실적으로 두면 회색이 들쭉날쭉·오해).
    fut_caps = [kg_in(pf, m) + (oct_first if m == CUR else 0) for m in range(CUR, last + 1)]
    cap_ref = round(sum(fut_caps) / len(fut_caps)) if fut_caps else 1800
    monthly = []                                # monthly = 월별 계획/실적 표. 생산계획 탭 KPI 카드(예상 월 생산량·
                                                #   Full Capacity·대비%)와 '미달 예상' 경보 판정이 이 값을 쓴다
    for m in range(0, CUR):                     # 1월부터 지난달까지 = 이미 끝난 '과거' 행을 만든다
        tg = int(_plan_kg(sp2.get(str(m)), 1500))   # 그 달 목표(계획이 없거나 값이 깨졌으면 기본 1500kg).
        #   prod_plan.json은 사람이 직접 여는 파일이라 "1500.5"·빈칸·음수가 들어올 수 있다. 그대로
        #   int()에 넣으면 지난달 칸 하나 때문에 /api/plan_global이 통째로 500이 되고, 화면은
        #   어느 칸이 문제인지 알려 주지 못한다.
        # 과거 달 = 실적. 생산관리 탭·월 성적표가 쓰는 actual_monthly 와 같은 값이어야 세 화면의 지난달 kg 이 같다
        pv = int(round(_actual_kg_month(m)))
        monthly.append(dict(m=m, label=A.MONTH_LABEL[m], target=tg, plan=pv, fullcap=cap_ref, past=True,
                            short=(max(0, tg - pv) if tg > 0 else 0),
                            achieve=_achieve(pv, tg)))
    # 그 달에 충진(생산 완료)되는 배치 이름 — 대기는 '배치가 완료되는 달'에 몰아 집계한다.
    #   KPI 본체는 신규 배치(fill_of)만 센다. 최적화 점수가 줄이려는 대상과 지표를 맞추기 위해서다.
    #   나머지(제품B·이월)는 따로 모아 화면에 병기한다 — 안 보여주면 간트에 뻔히 보이는 대기가
    #   숫자에 없어서 "이건 왜 반영이 안 되나"가 된다. 실제로 제품B 대기가 신규보다 클 수 있다.
    #   정비는 배치가 아니므로 이름 집합에서 뺀다 — 안 빼면 이름이 '정비' 하나뿐이라
    #   아래 '이월'(나머지) 자리에 들어가, 서로 무관한 두 정비 사이의 빈 시간이 이월 대기로 잡힌다.
    all_names = {str(b.get('batch', '')) for b in fwd if b.get('kind') != 'maint'}
    # 이월 = 신규도 제품B도 아닌 나머지 = 오늘 전에 이미 시작한 배치.
    #   '시작 시각이 오늘 이전'으로 가르면 안 된다 — 이월 배치는 fwd에 **남은 스텝만** 들어 있어
    #   그 시작이 오늘 이후로 잡히기 때문이다. 이름 집합으로 빼는 것이 유일하게 맞는 방법이다.
    carry_names = {n2 for n2 in all_names
                   if n2 not in new_names and '제품B' not in n2}
    # **오래 멈춘 배치를 잇고 있다** — 마지막 기록이 대기 기준(설정의 대기 h)보다 오래전인데 계획이 남은 공정을 잇는 배치.
    #   자동 드레인을 끄면(굳히기) 기준이 무한이라, 2차정제에서 블렌딩하고 끝낸 배치처럼 '여기서 끝'을 안 찍은 지난 배치가 오늘부터 다시
    #   설비를 잡는다. 끝난 배치면 그 막대를 눌러 '계획 제외'하면 되는데, 말해 주지 않으면 계획이 왜 이월로 차 있는지 모른다.
    _std, _lst = load_auto_rules()["drain_h"], {}
    for b in hist_actual:
        nm = str(b.get('batch') or '')
        if b.get('kind') == 'maint' or nm not in carry_names:
            continue
        e0 = float('inf') if (b.get('open') or float(b.get('end') or 0) > today) else float(b.get('end') or 0)
        if nm not in _lst or e0 > _lst[nm][0]:
            _lst[nm] = (e0, str(b.get('lane') or ''))
    carry_old = sorted(({"batch": nm, "step": LANE_STEP.get(ln, ln), "days": int((today - e0) // 24)}
                        for nm, (e0, ln) in _lst.items() if today - e0 > _std), key=lambda x: -x["days"])
    # 대기를 재는 밑감 — 이월 배치는 앞부분이 실적, 뒷부분이 계획으로 갈려 있어서 계획(fwd)만 보면
    #   **그 경계의 대기**(실적 마지막 스텝이 끝나고 계획 첫 스텝이 시작할 때까지)가 통째로 빠진다.
    #   아래 간트용 waits가 같은 이유로 실적을 붙여 재는데, KPI가 fwd만 쓰면 같은 화면에서
    #   간트에 그려진 대기 띠보다 KPI 숫자가 작아진다(9월 이월 대기 7h vs 간트 17h).
    #   그래서 합본을 여기서 한 번 만들어 KPI와 간트가 함께 쓴다.
    _wbb = {}
    for b in fwd:
        if b.get('kind') == 'maint':
            continue
        _wbb.setdefault(str(b.get('batch') or ''), []).append(b)
    for b in hist_actual:                      # fwd에 이름이 있는 배치만 붙인다 — 전부 붙이면
        nm = str(b.get('batch') or '')         #   이미 끝난 과거 배치의 대기가 이번 달 KPI로 새로 들어온다
        if b.get('kind') != 'maint' and nm in _wbb:
            _wbb[nm].append(b)
    _wait_src = [b for bl in _wbb.values() for b in bl]
    for m in range(CUR, last + 1):              # 이번 달부터 12월까지 = 앞으로의 '계획' 행을 만든다
        # 월별 Full Capacity = 최대가동 참조 런의 그 달 충진량. 단, 달성 가능한 계획(got)이 그보다 크면 능력≥계획이
        # 증명된 것 → max()로 보정(참조 런은 총량 최대화라 제품B 재처리가 다음 달로 밀리는 등 '그 달' 최대가 아닐 수 있음.
        # 계획이 능력보다 커 보이는 '대비 101%' 모순 방지).
        fc = max(kg_in(pf, m) + (oct_first if m == CUR else 0), got.get(m, 0))
        # 병목 가동률·평균 재공도 '그 달' 값으로 낸다 — 달을 넘기면 카드가 같이 바뀌어야 한다.
        #   이번 달은 지난 시간을 빼고 오늘부터 재야 남은 기간의 가동률이 된다.
        w0, w1 = (max(A.MS[m], today) if m == CUR else A.MS[m]), A.MS[m + 1]
        # 대기는 **그 달 안에 실제로 발생한 만큼**을 센다 — 배치가 언제 끝나는지와 무관하다.
        #   8월에 기다리다 9월에 끝나는 배치도 8월 몫이 8월에 잡혀야 간트의 빈칸과 숫자가 맞는다.
        #   종류를 나누는 이유: 신규 배치 대기만 최적화 점수가 줄일 수 있고, 제품B는 규칙상
        #   양보하며 기다리는 것이라 성격이 다르다. 한 숫자로 뭉치면 무엇을 손대야 할지 안 보인다.
        by = {}                       # by = 배치 종류 → 그 달에 발생한 대기(h)
        for k, sel in (('신규', new_names),
                       ('제품B', {n2 for n2 in all_names if '제품B' in n2}),
                       ('이월', carry_names)):
            if sel:
                by[k] = R.wait_in(_wait_src, w0, w1, sel)   # fwd만 쓰면 이월의 실적↔계획 경계 대기가 빠진다
        # 세 종류가 전체를 빠짐없이 나누므로 총합은 내역의 합으로 낸다 —
        #   따로 재면 반올림 때문에 '내역 합 ≠ 총합'이 되어 화면에서 어긋나 보인다.
        monthly.append(dict(m=m, label=A.MONTH_LABEL[m], target=tgt_show[m], plan=got[m], skip=int(round(skip_kg.get(m, 0))),
                            fullcap=fc, past=False,
                            **dict(zip(('bot_lane', 'pre_util'), R.bottleneck_util(p, w0, w1))),   # 그 달 실제 병목 설비와 가동률
                            wip=sum(by.values()),                             # 그 달에 발생한 대기 전부(모든 배치)
                            wip_by=[dict(kind=k, h=v) for k, v in by.items() if v],   # 종류별 내역
                            # 부족(kg) = 목표 − 계획. 달성률과 따로 싣는 이유: 달성률은 반올림된 값이라
                            #   소량 부족을 가린다. 화면의 색·'미달 예상' 경보는 이 값으로 판정한다.
                            short=(max(0, tgt_show[m] - got[m]) if tgt_show[m] else 0),
                            achieve=_achieve(got[m], tgt_show[m])))
    # 사람이 꽂았지만 **탱크가 문턱을 안 넘어 끝내 안 나온** 제품B 예약. 제품B는 발동에 얹혀야만
    #   나오는 물건이라, 남은 기간에 발동이 없으면 예약만 남고 계획에는 아무것도 안 생긴다.
    #   말해 주지 않으면 사람은 자기가 꽂은 배치가 왜 화면에 없는지 알 길이 없다.
    b_pending = list(getattr(p, 'B_manual', []) or [])
    # 대기가 **어디서** 생겼는지 — 화면(간트)이 그 자리를 표시할 수 있게 구간으로 실어 보낸다.
    #   KPI의 총 대기는 숫자 하나뿐이라 '무엇을 손봐야 줄어드는지'가 안 보인다.
    #   머무는 자리는 다음 설비가 아니라 **앞 설비**다 — 다음 설비를 못 잡으면 앞 탱크에 그대로 있다.
    #   0.5h 미만은 싣지 않는다: 계산 잔차 수준이라 표시하면 간트가 얼룩진다.
    waits = _plan_waits(_wbb)
    # 끝까지 못 간 배치(교착) — 설비를 든 채로 서로 기다려 뒤 공정이 계획에 없다. 조용히 비면 왜 비었는지 알 수 없다(plan_simpy p.stuck)
    stuck = [getattr(p, 'renamed', {}).get(n, n) for n in (getattr(p, 'stuck', []) or [])]
    res = dict(fwd=fwd, monthly=monthly, cur_month=CUR, mode=mode, manual=MAN, b_pending=b_pending, waits=waits, stuck=stuck, carry_old=carry_old,
               pre_util=R.bottleneck_util(p, today, today + 60 * 24)[1],
               # _process_fwd가 이름을 26#nn 으로 바꿔 놓았으므로, 그 새 이름 목록(new_names)으로 센다
               wip=avg_wip(fwd, new_names))
    if _global_gen[0] == _gen0:                   # 계산하는 사이 캐시를 비웠으면(자료가 바뀌었다) 이 결과는 캐시에 안 넣는다
        _global[key] = res
    return res


# ════════ [6] 데이터 로딩 · 서버 기동 초기화 ════════
def tank_at(h, c=None):
    """h 시점의 부산물 탱크 잔량. 계획은 이 값에서 이어 돌기 때문에 시점을 안 맞추면
       이미 제품B가 인출해 간 잔량을 계획이 한 번 더 써서 같은 부산물로 제품B가 두 번 생긴다.
       데이터에 박힌 스냅샷은 '더미를 만든 시각(GEN_H)' 기준인데 화면의 오늘은 실시간으로 흘러가고,
       과거 시점 보기는 아무 시각이나 고를 수 있다 — 그래서 실적 기록으로 그 시점까지 이어 계산한다.
       스냅샷보다 앞선 시점은 이어 계산으로 되돌릴 수 없으므로(인출은 역산이 안 된다) 처음부터 되짚는다.
       c = 이어 계산에 쓸 공정 설정(생략하면 서버 기본 설정). 한 차수당 적립량(B_MIN·B_MAX)을
       ⚙설정에서 바꾸면 잔량 계산도 같은 값을 따라야 계획과 어긋나지 않는다."""
    c = c or cfg
    if h >= GEN_H:
        return R.tank_forward(d.get("tank_at_today"), GEN_H, h, d.get("actual", []), c, byp_kg=_byp_kg())
    return R.tank_forward(c["TANK_INIT"], 0.0, h, d.get("actual", []), c, byp_kg=_byp_kg())


# ── 전체 데이터 로드(서버 켜질 때 1회 + '더미 재생성' 버튼 클릭 시 재호출) ──
def _nonum_name(name):
    """배치번호를 못 읽어 자리만 세워 둔 이름인가(`nan-1` 꼴)."""
    return str(name or "").strip().lower().startswith(NONUM_PREFIX)


# '26#5A+5B' = 5번 배치의 A분·B분을 **합친 한 줄**(번호가 같고 호기만 둘 — 사내 2026-10-28 1차정제). 다른 번호끼리 붙인 이름(26#29+RE28)은 안 걸린다
_AB_MERGE = re.compile(r"^(.*#)([0-9A-Za-z]+?)[Aa]\+\2[Bb]$")


def _excl_base(name):
    """배치 이름에서 라인 표시(뒤의 A·B)를 뗀다 — 26#32·26#32A·26#32B 는 한 배치다. '26#5A+5B'(A분+B분 합친 한 줄)도 26#5.
       'Re'는 번호 안쪽이라 안 떨어진다(재작업분은 원배치와 다른 배치)."""
    nm = str(name or "").strip()
    m = _AB_MERGE.match(nm)
    if m:
        return m.group(1) + m.group(2)
    return re.sub(r"([#0-9])[ABab]$", r"\1", nm)


def _split_line(name):
    """'26#39A' → ('26#39', 'A') · '26#39' → ('26#39', '') · '26#5A+5B' → ('26#5', ''). **배치 이름에는 호기 글자를 남기지 않는다** — 호기는 설비 이름(R1_A)이나
       stream 이 든다(수집기 `mes_pull.split_batch` 와 같은 자). 이름에 남기면 계획기가 26#39·26#39A·26#39B 를 서로 다른 배치로 보고
       (갈라진 26#39A 의 Pre정제~충진이 다시 계획에 붙는다), 화면은 호기를 한 번 더 붙여 '39AA' 로 적는다(사내 지적)."""
    nm = str(name or "").strip()
    base = _excl_base(nm)
    if _AB_MERGE.match(nm):
        return base, ""
    return base, nm[len(base):].upper()


def load_renames():
    """배치번호 정정표. {잘못된 이름: 바른 이름}"""
    v = ST.doc(RENM_DOC) or {}
    try:
        return {norm_batch(k): norm_batch(x) for k, x in (v.get("map") or {}).items() if str(x).strip()}
    except AttributeError:
        return {}


def save_renames(m):
    """정정표를 저장하고 **그 배치에 적힌 노트도 새 번호로 옮긴다** — 노트를 두고 오면
       그 배치를 열었을 때 기록이 사라진 것으로 보인다. 둘은 한 묶음으로 쓴다."""
    old = load_renames()
    with ST.tx():
        ST.put_doc(RENM_DOC, {"map": m})
        for k, v in (m or {}).items():
            if old.get(k) != v:
                ST.note_rename(str(k), str(v))


def _apply_held_names():
    """**배치번호 = 그 공정 시간 안에서 1분 이상 유지된 마지막 값**(배치번호 태그 원시값 — 수집기 `batch_held`).

    MES 구간 표의 번호는 수집 서비스가 정한 최빈값이라, 작업자가 번호를 늦게 바꾸면(공정이 끝나 갈 때 바꾸면) 이전 배치의
    번호가 된다(현장 지적). MES 원본은 그대로 두고 **읽을 때만** 바꿔 끼운다 — 정정(`_apply_renames`)과 같은 방식.
    바꾸는 단위는 **기록 하나**(설비·호기·시작 시각)다 — 같은 이름이라도 설비마다 태그가 따로라 한 설비만 다를 수 있다.
    막대·구간·곡선·집계·무게수지·투입 중량·번호 대조를 같이 바꾼다(이름으로 이어지므로). 라인 표시(뒤의 A·B)는 살린다.
    - 사람이 배치 정리에서 정정한 기록은 건드리지 않는다(사람이 이긴다). 유지된 값이 없으면 MES 번호 그대로.
    - **같은 설비에 그 이름의 기록이 시간이 겹치게 이미 있으면 하나로 합친다** — 번호를 늦게 넣으면 MES 가 옛 번호(또는 nan)
      행과 새 번호 행을 따로 두는데(열쇠가 제품·배치·구간), 둘은 같은 물질의 한 회차다. 수집기의 설비 겹침 합치기와 뜻은 같고 자는 다르다(수집기는 30분 넘게 겹치면, 여기는 사이가 30분 안이면).
    - 그 이름이 같은 설비에 **떨어진 시각으로** 이미 있으면 바꾸지 않는다(한 배치가 그 설비를 두 번 거친 그림이 된다) — '확인 필요'로 센다.
    바꾼 것·못 바꾼 것은 HELD_NAMES 에 남긴다 — 설정 > 기타가 보여 준다."""
    global HELD_NAMES
    mes = d.get("mes") if isinstance(d.get("mes"), dict) else None
    votes = (mes or {}).get("batch_vote") or []
    manual = load_renames()
    acts = d.get("actual", [])
    done, merged = [], set()
    for v in votes:
        hn = _split_line(norm_batch(v.get("held_name") or ""))[0]   # 태그에 '39A' 처럼 호기까지 적어 두기도 한다 — 이름에는 번호만(호기는 기록이 이미 든다)
        cur = str(v.get("batch") or "")
        if not hn or not cur or hn.lower().startswith(NONUM_PREFIX):
            continue
        base = _excl_base(cur)
        if norm_batch(base) == hn or norm_batch(cur) == hn or base in manual or norm_batch(base) in manual:
            continue
        new = hn + cur[len(base):]                 # 뒤의 A·B 는 그대로
        ln, sm = str(v.get("lane") or ""), str(v.get("stream") or "")
        try:
            t0 = float(v.get("t0"))
            t1 = float(v.get("t1")) if v.get("t1") is not None else None
        except (TypeError, ValueError):
            continue
        same = lambda r, nm=cur: (str(r.get("batch") or "") == nm and str(r.get("lane") or "") == ln
                                  and (not sm or str(r.get("stream") or sm) == sm))
        mine = [b for b in acts if same(b) and abs(float(b.get("start") or 0) - t0) < 1.0]
        if not mine:
            continue
        m0, m1 = min(float(b["start"]) for b in mine), max(float(b["end"]) for b in mine)
        other = [b for b in acts if same(b, new) and b not in mine]
        apart = [b for b in other if float(b["start"]) > m1 + 0.5 or float(b["end"]) < m0 - 0.5]
        if apart:                                  # 같은 설비에 떨어져서 이미 있다 — 바꾸면 한 배치가 그 설비를 두 번 거친다
            done.append({"from": cur, "to": new, "lane": ln, "t0": t0, "held_at": v.get("held_at") or "", "skip": "같은 설비에 그 이름이 따로 있음"})
            continue
        for b in mine:
            b["batch"] = new
        if other:
            merged.add((new, ln, sm))
        end = t1 if t1 is not None else m1
        for r in (mes or {}).get("segments") or []:
            if same(r) and t0 - 0.1 <= float(r.get("t0") or 0) <= end + 0.1:
                r["batch"] = new
        for r in (mes or {}).get("entries") or []:      # 배치 기록 — 그 기록의 시간 안에 적힌 것은 바뀐 이름을 따른다
            if same(r) and t0 - 0.1 <= float(r.get("t") or 0) <= max(end, m1) + 0.1:
                r["batch"] = new
        for r in (mes or {}).get("trend") or []:
            ts = r.get("t0_seg") if r.get("t0_seg") is not None else r.get("t0")
            if same(r) and ts is not None and abs(float(ts) - t0) < 1.6:
                r["batch"] = new
        stp = LANE_STEP.get(ln) or ""
        for key in ("step_rows", "purify_weight", "feed_weight"):
            for r in (mes or {}).get(key) or []:
                if (str(r.get("batch") or "") == cur and str(r.get("step") or "") == stp
                        and (not sm or str(r.get("line") or r.get("stream") or sm) == sm)):
                    r["batch"] = new
        v["batch"] = new
        done.append({"from": cur, "to": new, "lane": ln, "t0": t0, "held_at": v.get("held_at") or "", "merged": bool(other)})
    # 같은 이름·같은 설비에서 시간이 겹친 막대는 하나로 — 앞 막대에 뒤 막대의 끝을 잇는다.
    #   **끝 시각이 찍힌 막대가 하나라도 있으면 끝난 것**(끝 = 찍힌 쪽의 가장 늦은 끝) — 번호가 바뀌며 영영 안 닫힌 옛 행(open)을 살리면 끝난 공정이
    #   몇 달째 진행 중으로 그려진다(수집기 `merge_overlap` 과 같은 자). 끝 없는 막대의 '지금' 끝은 뒤 막대와의 겹침 판정에도 안 쓴다.
    if merged:
        for nm, ln, sm in merged:
            grp = sorted([b for b in acts if str(b.get("batch")) == nm and str(b.get("lane")) == ln
                          and (not sm or str(b.get("stream") or sm) == sm)], key=lambda b: float(b["start"]))
            cur_b, ce = None, None                   # ce = 묶음 안에서 끝이 찍힌 막대의 가장 늦은 끝
            for b in grp:
                eff = (ce if ce is not None else float(cur_b["end"])) if cur_b is not None else None
                if cur_b is not None and float(b["start"]) <= eff + 0.5:
                    if not b.get("open"):
                        ce = float(b["end"]) if ce is None else max(ce, float(b["end"]))
                    if ce is not None:
                        cur_b["end"], cur_b["open"] = ce, False
                    else:
                        cur_b["end"], cur_b["open"] = max(float(cur_b["end"]), float(b["end"])), True
                    b["_drop"] = True
                else:
                    cur_b, ce = b, (None if b.get("open") else float(b["end"]))
        d["actual"] = [b for b in acts if not b.pop("_drop", False)]
    HELD_NAMES = done
    return len(done)


def _apply_renames():
    """잘못 찍힌 배치번호를 바른 번호로 바꿔 읽는다.

    설비에 남은 원본은 우리가 못 고친다(MES 는 읽기 전용). 그래서 **읽을 때만 바꿔 끼우고**
    원본은 그대로 둔다 — 되돌릴 수 있고, 나중에 원본과 대조도 된다.
    라인 표시(뒤의 A·B)는 살린다: 26#32B 의 번호를 26#40 으로 고치면 26#40B 가 된다.
    같은 번호를 여럿에 주면 그것들이 한 배치로 합쳐진다(번호를 안 찍은 기록을 이어 붙일 때 쓴다).

    **바른 번호에 호기를 붙여 주면 그 기록이 제 라인으로 간다** — 이름만 바꾸면 이름은 B인데
    막대는 A 줄에 남아, 화면이 '26#33B 가 A호기에서 돌았다'는 있을 수 없는 그림을 그린다.
    번호를 못 읽은 기록(`nan-1` 꼴)은 호기도 같이 모르는 채로 들어오므로, 사람이 번호를 줄 때
    호기까지 정해 주는 것이 유일한 길이다."""
    m = load_renames()
    if not m:
        return 0
    cnt = 0
    for arr in (d.get("actual", []), d.get("plan", [])):
        for b in arr:
            nm = str(b.get("batch") or "")
            base = _excl_base(nm)
            if base not in m:
                continue
            to, ln = _split_line(m[base])                 # 바른 번호에 붙여 준 호기는 이름이 아니라 라인으로(아래)
            b["batch"] = to + nm[len(base):]              # 뒤에 붙은 A·B 는 그대로 둔다
            cnt += 1
            # 바른 번호가 호기를 달고 있으면 막대도 그 라인으로 옮긴다.
            #   **번호를 못 읽었던 기록에만** 건다 — 보통 배치는 막대마다 자기 호기가 이미 있고,
            #   거기에 한 호기를 강제하면 A분·B분이 통째로 한 줄로 몰린다.
            if not ln or not _nonum_name(base):
                continue
            lane = str(b.get("lane") or "")
            if lane.endswith(("_A", "_B")):
                b["lane"] = lane[:-1] + ln                # R1_A ↔ R1_B
            elif lane in SHARED_LANES:
                b["stream"] = ln                          # 설비 하나를 두 라인이 나눠 쓰는 곳

    # **관계 자료에도 같은 정정을 건다.** 구간(segments)·곡선(trend)·집계(step_rows)·무게수지·원재료
    #   중량·배치번호 대조는 전부 배치 이름으로 막대와 이어지는데, 막대만 바꾸면 정정한 배치의 곡선이
    #   안 붙고 공정 데이터 탭이 옛 이름으로 남는다(실제로 그랬다). 이 기능의 주용도가 '번호를 못 읽은
    #   기록에 번호 주기'라, 여기서 끊기면 정정한 보람이 없다. 호기까지 준 정정은 stream 도 맞춘다.
    mes = d.get("mes") if isinstance(d.get("mes"), dict) else None
    for key in ("segments", "trend", "step_rows", "purify_weight", "feed_weight", "batch_vote", "entries"):
        for r in (mes or {}).get(key) or []:
            nm = str(r.get("batch") or "")
            base = _excl_base(nm)
            if base not in m:
                continue
            to, ln = _split_line(m[base])
            r["batch"] = to + nm[len(base):]
            if ln and _nonum_name(base) and "stream" in r:
                r["stream"] = ln
    return cnt


def _hidden(area):
    """그 자리를 감추나 — 예시를 감추는 중(EMPTY)이고 그 자리의 원천이 아직 연결 안 됐을 때(_real_sources)."""
    return EMPTY and not _real_sources().get(area, True)


def _hide_dummy(v, keys, area):
    """예시 행만 비우고 뼈대는 남긴다 — 원재료 목록·분석 채널 같은 것은 빈 표를 그릴 때도 필요하다."""
    if not _hidden(area) or not isinstance(v, dict):
        return v
    for k in keys:
        cur = v.get(k)
        if isinstance(cur, list):
            v[k] = []
        elif isinstance(cur, dict):
            v[k] = {kk: ([] if isinstance(vv, list) else vv) for kk, vv in cur.items()}
    return v


def _blk_key(b):
    """막대 하나를 가리키는 열쇠 — 배치·설비·시작시각. 같은 배치라도 공정마다 따로 뺄 수 있어야 한다."""
    return "%s|%s|%s" % (_excl_base(b.get("batch")), b.get("lane"), round(float(b.get("start", 0)), 2))


def load_excluded():
    """화면에서 뺀 것. 배치 통째로 뺀 것과 공정 하나만 뺀 것을 따로 둔다.
       파일이 없거나 깨졌으면 '뺀 것 없음'으로 본다."""
    v = ST.doc(EXCL_DOC) or {}
    try:
        return ({norm_batch(x) for x in (v.get("batches") or [])},
                {_norm_key(x) for x in (v.get("steps") or [])})
    except AttributeError:
        return set(), set()


def save_excluded(names, steps=()):
    ST.put_doc(EXCL_DOC, {"batches": sorted(names), "steps": sorted(steps)})


def _doubt_pairs(acts):
    """**사람이 가려야 하는 쌍** — 기록만으로는 어느 쪽이 진짜인지 정해지지 않는 자리(현장 2026-10-28: "겹치는 것 중 뭐가 진짜인지는 봐야 알 것 같다 ·
    그런 애매한 것들은 설정에 탭을 만들어 내가 선택하게"). 자동으로 빼지 않고 설정 › 배치 정리 '판단 필요'가 쌍으로 세워 고르게 한다 —
    고른 쪽만 두는 것은 **다른 쪽 막대를 빼는 것**(batch_exclude 의 steps · '이 공정만 빼기'와 같은 열쇠), 둘 다 진짜는 쌍 열쇠를 적어 두고 다시 안 묻는다.
      ① 겹침            같은 설비에서 OVERLAP_MIN(30분) 넘게 시간이 겹치는 두 막대 — 설비 하나는 한 번에 한 배치만 쓴다. 한 배치의 A분·B분이 나눠 쓰는 것은
                        아니고(합류 지점이 배치마다 달라 설비로는 못 가른다 — 호기로 가른다), 끝 시각 없는 기록 뒤에 다음 기록이 시작된 자리도 아니다
                        (`_carry_open` 이 다음 기록 시작에서 끊는다 — 수집 요약의 '끝 시각 없음').
      ② 같은 번호 두 번  같은 배치가 같은 설비(같은 호기)를 **떨어진 시각에** 두 번 잡은 막대. A분·B분을 따로 돌린 것인지 같은 번호로 다시 돌린 것인지는 기록에 없다.
    수집 요약(mes_pull)의 '설비 겹침'·'막대 여러 개'와 같은 자. **빼기가 걸리기 전**(이름은 배치번호 규칙·정정·대문자로 정리된 뒤)의 막대로 센다 —
    이미 뺀 쪽도 쌍에 남아 있어야 마음을 바꿀 수 있다. 정비 막대·번호 없는 기록끼리는 세지 않는다.
    돌려주는 것: [{key, kind, lane, ov_h | gap_h, a, b}] — a 가 먼저 시작한 쪽. a·b = {key(막대 열쇠 = 빼기 열쇠), batch, base, stream, start, end, open, auto}."""
    _abat, _asteps, _awhy = auto_drop(acts)          # 자동 규칙이 이미 뺀 쪽은 '자동'으로 표시한다(사람이 되살리면 그때 다시 센다)

    def side(b):
        k, nm = _blk_key(b), str(b.get("batch") or "")
        kf = "%s|%s|%s" % (nm, b.get("lane"), round(float(b.get("start") or 0), 2))   # auto_drop 의 열쇠는 이름 그대로(호기 글자를 안 뗀다)
        auto = _awhy.get(k) if k in _asteps else (_awhy.get(kf) if kf in _asteps else (_awhy.get(nm) if nm in _abat else None))
        return dict(key=k, batch=nm, base=_excl_base(nm), stream=str(b.get("stream") or ""),
                    start=round(float(b.get("start") or 0), 2), end=round(float(b.get("end") or 0), 2), open=bool(b.get("open")), auto=auto)

    byl = {}
    for b in acts:
        if not isinstance(b, dict) or b.get("kind") == "maint" or not str(b.get("batch") or "").strip():
            continue
        byl.setdefault(str(b.get("lane") or ""), []).append(b)
    out, seen = [], set()

    def add(kind, ln, a, b, **x):
        sa, sb = side(a), side(b)
        key = "%s::%s::%s" % (kind, sa["key"], sb["key"])
        if key in seen or sa["key"] == sb["key"]:
            return
        seen.add(key)
        out.append(dict(key=key, kind=kind, lane=ln, a=sa, b=sb, **x))

    for ln, bs in byl.items():
        bs = sorted(bs, key=lambda x: (float(x.get("start") or 0), float(x.get("end") or 0)))
        for i, a in enumerate(bs):
            a0, a1 = float(a.get("start") or 0), float(a.get("end") or 0)
            for b in bs[i + 1:]:
                b0 = float(b.get("start") or 0)
                if b0 >= a1 - OVERLAP_MIN_H:
                    break                                        # 시작 순이라 그 뒤는 더 안 겹친다
                if a.get("open") and b0 > a0 + 0.05:
                    continue                                     # 끝 시각 없는 기록 — 다음 기록 시작에서 끝난 것으로 그린다('끝 시각 없음')
                ov = min(a1, float(b.get("end") or 0)) - b0
                if ov <= OVERLAP_MIN_H:
                    continue
                if _excl_base(a.get("batch")) == _excl_base(b.get("batch")) and (a.get("stream") or "A") != (b.get("stream") or "A"):
                    continue                                     # 한 배치의 A분·B분이 같은 설비를 나눠 쓴다 — 겹침이 아니다
                add("겹침", ln, a, b, ov_h=round(ov, 1))
        grp = {}
        for b in bs:
            base = _excl_base(b.get("batch"))
            if str(base).lower().startswith(NONUM_PREFIX):
                continue
            grp.setdefault((base, str(b.get("stream") or "A")), []).append(b)
        for (base, sm), g in grp.items():
            for a, b in zip(g, g[1:]):
                if "겹침::%s::%s" % (_blk_key(a), _blk_key(b)) in seen:
                    continue                                     # 겹친 채 같은 번호면 위에서 이미 셌다
                add("같은 번호 두 번", ln, a, b, gap_h=round(float(b.get("start") or 0) - float(a.get("end") or 0), 1))
    return out


def load_doubt_ok():
    v = ST.doc(DOUBT_DOC) or {}
    try:
        return {str(x) for x in (v.get("ok") or [])}
    except AttributeError:
        return set()


def save_doubt_ok(keys):
    ST.put_doc(DOUBT_DOC, {"ok": sorted(keys)})


def doubt_view():
    """판단 필요 쌍에 **지금 상태**를 붙여 낸다 — 설정 › 배치 정리 '판단 필요'가 그린다. 쪽마다 out = None(화면에 있다) · 'step'(이 막대를 뺌) ·
    'batch'(배치를 통째로 뺌) · 'auto'(자동 규칙이 뺌). 쌍의 state = ''(아직 안 골랐다) · 'a'·'b'(그쪽만 남겼다) · 'both'(둘 다 진짜로 봤다) · 'none'(둘 다 빠졌다).
    안 고른 것이 먼저, 그다음 겹침(긴 것부터) → 같은 번호(이른 것부터). 시각 글자는 달력이 선 뒤에 만든다(_fmt_day)."""
    ex_b, ex_s = load_excluded()
    ok = load_doubt_ok()
    lane_lbl = {l.get("id"): l.get("label") for l in (d.get("lanes") or [])}

    def st(s):
        if s.get("auto"):
            return "auto"
        if s["base"] in ex_b:
            return "batch"
        return "step" if s["key"] in ex_s else None

    rows = []
    for p in DOUBTS:
        a, b = dict(p["a"]), dict(p["b"])
        for s in (a, b):
            s["out"] = st(s)
            s["start_d"], s["end_d"], s["h"] = _fmt_day(s["start"]), ("" if s["open"] else _fmt_day(s["end"])), round(s["end"] - s["start"], 1)
        ao, bo = a["out"] is not None, b["out"] is not None
        state = "none" if (ao and bo) else "b" if ao else "a" if bo else ("both" if p["key"] in ok else "")
        rows.append(dict(key=p["key"], kind=p["kind"], lane=p["lane"], label=lane_lbl.get(p["lane"]) or p["lane"],
                         ov_h=p.get("ov_h"), gap_h=p.get("gap_h"), a=a, b=b, state=state))
    rows.sort(key=lambda r: (r["state"] != "", 0 if r["kind"] == "겹침" else 1, -(r.get("ov_h") or 0), r["a"]["start"]))
    return dict(pending=sum(1 for r in rows if r["state"] == ""), rows=rows)


def doubt_apply(key, pick):
    """한 쌍에 대한 결정 — pick = 'a'·'b'(그쪽만 둔다 = 다른 쪽 막대를 뺀다) · 'both'(둘 다 진짜 — 쌍 열쇠를 적어 두고 다시 안 묻는다) · 'reset'(결정을 푼다).
    두 막대의 빼기 열쇠를 일단 둘 다 걷어내고 고른 대로 다시 넣는다. 고른 쪽이 자동 규칙에 빠져 있으면 되살린다(auto_keep) — '이쪽이 진짜'라는 말이니까.
    배치를 통째로 뺀 쪽은 여기서 되살리지 않는다(배치 목록의 '되돌리기'가 그 자리다 — 화면이 그 단추를 끈다). 저장만 한다 — 부르는 쪽이 reload_data()."""
    p = next((x for x in DOUBTS if x["key"] == key), None)
    if not p:
        raise ValueError("없는 쌍")
    if pick not in ("a", "b", "both", "reset"):
        raise ValueError("pick 은 a·b·both·reset")
    ex_b, ex_s = load_excluded()
    ok = load_doubt_ok()
    keep_b, keep_s = load_keeps()
    ka, kb = p["a"]["key"], p["b"]["key"]
    ex_s.discard(ka); ex_s.discard(kb); ok.discard(key)
    if pick == "a":
        ex_s.add(kb)
    elif pick == "b":
        ex_s.add(ka)
    elif pick == "both":
        ok.add(key)
    for s, chosen in ((p["a"], pick in ("a", "both")), (p["b"], pick in ("b", "both"))):
        if s.get("auto") and chosen:                     # 자동 규칙이 뺀 막대를 '진짜'라 했다 — 되살린다(번호 없는 기록은 배치로, 긴 막대는 그 막대로)
            if s["batch"].lower().startswith(NONUM_PREFIX):
                keep_b.add(s["batch"])
            else:
                keep_s.add(s["key"])
    save_excluded(ex_b, ex_s)
    save_doubt_ok(ok)
    save_keeps(keep_b, keep_s)
    return dict(key=key, pick=pick)


def _apply_excluded():
    """뺀 배치를 **데이터에서 통째로 지운다.**

    화면마다 따로 거르면 한 곳을 빠뜨려 KPI 와 간트가 다른 말을 한다. 여기 한 곳에서 지우면
    간트·공정 현황·배치 리포트·월 집계·분석이 모두 같은 자료를 보게 된다.
    월별 실적 집계(actual_monthly)는 데이터에 미리 계산돼 들어 있어 그냥 두면 뺀 배치의 생산량이
    지난 달 숫자에 그대로 남는다 — 뺀 것이 있을 때만 남은 블록으로 다시 센다."""
    excl, xsteps = load_excluded()
    # 손으로 뺀 것에 **규칙으로 자동 제외할 것**을 얹는다. 사람이 매번 같은 것을 손으로 빼는
    #   일을 없애는 자리다 — 뺀 이유는 화면(배치 정리)이 '자동'이라고 밝히고, 필요하면 푼다.
    abat, asteps, _why = auto_drop(d.get("actual", []))
    excl, xsteps = (excl | abat), (xsteps | asteps)
    if not excl and not xsteps:
        return 0
    keep = lambda b: (_excl_base(b.get("batch")) not in excl) and (_blk_key(b) not in xsteps)
    n0 = len(d.get("actual", []))
    d["actual"] = [b for b in d.get("actual", []) if keep(b)]
    d["plan"] = [b for b in d.get("plan", []) if keep(b)]
    am = {str(m): {"prod": 0, "prodB": 0} for m in range(len(A.MS) - 1)}
    for b in d["actual"]:
        if b.get("lane") != "FILL":
            continue
        mi = A.month_index(b["end"])
        if mi is None:
            continue
        kg, kind = yield_of(b["batch"], cfg)
        am[str(mi)]["prodB" if kind == "B" else "prod"] += kg
    d["actual_monthly"] = am
    return n0 - len(d["actual"])


def rules_doc():
    """**지금 걸려 있는 조건을 한자리에 모아 적는다.**

    조건이 코드·CSV·저장소·연동 문서에 흩어져 있어, 몇 달 뒤에 "그때 뭘 기준으로 걸렀더라"를
    물으면 아무도 못 답한다. 화면(설정 > 기타)이 이 글을 그대로 보여 준다 — 값은 **지금 값**을
    읽어 넣으므로, 기준을 바꾸면 이 글도 같이 바뀐다(따로 적어 두면 반드시 낡는다).
    """
    ar = load_auto_rules()
    mes = d.get("mes") if isinstance(d.get("mes"), dict) else None
    vote = (mes or {}).get("batch_vote") or []
    lost = [v for v in vote if NONUM_PREFIX in str(v.get("batch", "")).lower()]
    held = HELD_NAMES
    n_held = sum(1 for v in vote if v.get("held"))
    # cfg_spec 은 **목록**이다(키·이름·단위·현재값). 사전으로 가정하면 통째로 터진다.
    cfgs = {x.get("key"): x for x in (cfg_spec or []) if isinstance(x, dict)}

    def _g(k, unit=""):
        x = cfgs.get(k) or {}
        v = x.get("val", x.get("dflt"))
        return ("%s%s" % (v, unit or x.get("unit") or "")) if v is not None else "—"

    out = []

    def sec(title, desc, rows, edit=None, two=False):
        out.append({"title": title, "desc": desc, "rows": rows, **({"edit": edit} if edit else {}), **({"two": True} if two else {})})

    # ── 걸러내는 조건 ──────────────────────────────────────────────────
    sec("자동으로 빼는 것", "기준과 되살리기는 설정 › 배치 정리", [
        ["너무 긴 공정 막대", "%g시간 초과" % ar["long_h"],
         "끝 시각이 기록되지 않은 경우 — 그대로 두면 막대 하나가 설비 줄 전체를 덮는다"],
        ["너무 긴 대기(WIP)", ("%g시간 초과 — 자동 드레인" % ar["drain_h"]) if ar.get("auto_drain", True) else "자동 없음 — 직접 찍은 드레인만",
         "다음 공정으로 가지 않고 중간에 빼낸(드레인) 것으로 본다"],
        ["배치번호를 못 읽은 기록", "이름이 '%s'로 시작" % NONUM_PREFIX,
         "기록마다 따로 둔다. 배치 정리에서 번호를 주면 그 배치로 돌아간다"],
        ["다시 쓴 배치번호", "리드타임(%.0fh)의 2배 넘게 떨어진 기록" % R.lead_time(cfg),
         "작년과 올해의 같은 번호를 서로 다른 배치로 나눈다(25#31 → 25#31·2)"],
        ["달력 시작 전 배치", "%s 전에 시작" % A.START_DATE.isoformat(),
         "간트 달력보다 앞이라 그리지 않는다"],
    ])

    # ── 공정 조건 ─────────────────────────────────────────────────────
    sec("공정 조건 (설비 점유시간·산출량)", "계획이 쓰는 값 — 바꾸면 계획이 다시 짜인다", [
        ["1차합성", _g("R1", "h"), ""],
        ["2차합성", _g("R2", "h"), ""],
        ["필터", _g("FILTER", "h"), ""],
        ["용매제거", _g("DRYER", "h"), ""],
        ["Pre정제", _g("PRE", "h"), "제품B 는 %s" % _g("PRE_B", "h")],
        ["1·2·3차정제", "%s / %s / %s" % (_g("D1", "h"), _g("D2", "h"), _g("D3", "h")), ""],
        ["충진", _g("FILL", "h"), ""],
        ["산출량", "%s · 제품B %s" % (_g("YIELD_PROD", "kg"), _g("YIELD_B", "kg")), ""],
        ["A·B 라인 간격", "최소 %s · 기본 %s" % (_g("AB_MIN_TERM", "h"), _g("AB_GAP", "h")), "기본 0 = Pre정제 시간만큼"],
        ["제품B 시작 기준", _g("B_TRIGGER", "kg"), "잔류물 탱크가 이 무게를 넘으면 제품B 시작"],
        ["제품B 적립량", _g("B_KG", "kg"), "정제 한 번 끝날 때마다 잔류물 탱크에 쌓이는 양"],
        ["잔류물 탱크 지금 무게", "%.1f kg" % _plan_tank0(cfg),
         {"meas": "설비 계량값(T-H055)", "tail": "실측이 없어 실적으로 계산", "avg": "실측이 없어 실적으로 계산", "demo": "예시 데이터 — 실적으로 이어 계산"}.get(_tank_src(), "")],
        ["리드타임", "%.0f시간 ≒ %.0f일" % (R.lead_time(cfg), R.lead_time(cfg) / 24), "공정 시간의 합"],
    ], edit="cfg", two=True)   # 화면이 '계획·공정 조건에서 고치기' 단추를 단다(고치는 곳은 한 곳)

    # ── 구간 판정 ─────────────────────────────────────────────────────
    st_rows = [[r[0], r[2], "%g분 넘게 이어지면 배치 시작 · %s" % (
                    r[3], "끊기면 새 배치" if not r[4] else "끊겼다가 %s 안에 다시 시작하면 같은 배치" % ("%g시간" % r[4] if r[4] >= 1 else "%d분" % round(r[4] * 60)))]
               for r in PROC.STAGE_RULES]
    # 충진은 MES 에 구간 표가 없어 **대시보드가** 충진 탱크 무게로 정한다(process.FILL_RULE — 수집기가 이 값으로 판정한다)
    _fr = PROC.FILL_RULE
    _ftag = next(((r.get("tag") or "") for r in PROC.merge_series(ST.doc("trend_tags")) or []
                  if r.get("step") == "충진" and r.get("key") == "mass"), "")
    st_rows.append(["충진(대시보드 판정)", "충진 탱크 무게 %s" % (_ftag or "—"),
                    "3차정제가 끝난 배치가 충진 탱크로 옮겨지면(%g시간 안에 %gkg 넘게 오름) 충진 대기 · 꼭대기에서 %gkg 줄면 그 꼭대기부터 충진 중 · "
                    "%gkg 아래가 되거나 다음 배치가 옮겨 오면(다시 %gkg 넘게 오름) 충진 끝 — 그 전에는 무게가 한동안 안 줄어도 충진 중"
                    % (_fr["arrive_h"], _fr["arrive_kg"], _fr["drop_kg"], _fr["empty_kg"], _fr["arrive_kg"])])
    # 온도로 끝을 정하는 구간(process.COOL_RULES) — 판정 DB 가 끊은 뒤를 대시보드가 반응기 온도로 잇는다(수집기 cool_detect)
    for _st, _ph, _add, _below in getattr(PROC, "COOL_RULES", []):
        st_rows.append(["%s %s(대시보드 판정)" % (_st, _add or _ph), "반응기 온도 %g℃ 이하" % _below,
                        (("%s 이 끝난 때부터 온도가 %g℃ 이하가 될 때까지 %s · 그 뒤 다음 공정 전까지 대기" % (_ph, _below, _add)) if _add else
                         ("%s 의 끝을 온도가 %g℃ 이하가 될 때까지 늘림(판정 DB 의 끝 뒤)" % (_ph, _below)))
                        + " · %g분 평균 · %g시간 안에 안 내려오면 판정 DB 의 끝 그대로 · 그 전에 다음 공정으로 옮기면 거기까지" % (PROC.COOL_STEP_MIN, PROC.COOL_MAX_H)])
    # 기록의 시작 — 판정 DB 의 시작 뒤에 그 배치 시작 신호가 안 보이면 신호가 처음 선 때로 옮긴다(process.start_rule · 수집기 start_detect)
    st_rows.append(["기록 시작(대시보드 확인)", "위 배치 시작 신호(1·2차합성 투입 유량 · 필터·용매제거 탱크 레벨)",
                    "판정 DB 시작 뒤 %g분 안에 신호가 보이면 그대로 · 안 보이면 그 기록 안에서 신호가 처음 선 때(임계를 넘은 채 최소 지속, %g분 칸)로 시작을 옮김 · "
                    "끝내 안 서면 그대로" % (PROC.START_CHECK_MIN, PROC.START_STEP_MIN)])
    # 사이 구간 — 구간 표에 없는 자리라 판정 DB 가 끊어 주지 않는다(process.GAP_PHASES · fill_gaps)
    for _st, _gl in PROC.GAP_PHASES.items():
        for _bf, _gp, _af in _gl:
            st_rows.append(["%s %s(대시보드 판정)" % (_st, _gp), "앞뒤 구간",
                            "%s 끝부터 %s 시작까지 · 앞 구간이 끝났는데 뒤 구간이 아직이면 진행 중일 때만 지금까지 · 두 구간이 붙어 오면 없음" % (_bf, _af)])
    sec("구간(SEGMENT) 판정 기준", "MES 수집 서비스가 이 기준으로 배치와 구간을 나눈다 — 대시보드는 결과를 읽기만 한다(아래 '대시보드' 줄만 대시보드가 정한다)", st_rows)

    # 구간별 설계 시간·전환 조건 / 관리범위 — 지금 값(저장소에서 고친 것까지)을 읽는다. 화면이 두 자리에 편집 카드를 세운다
    try:
        _pb = PROC.build()["phases_by_step"]
    except Exception:
        _pb = {}
    _gname = {}
    for _r in PROC.merge_series(ST.doc("trend_tags")) or []:
        _gname.setdefault((_r.get("step"), _r.get("key")), (_r.get("name") or _r.get("key"), _r.get("unit") or ""))
    _gname.update({(st_, "temp"): _gname.get((st_, "temp"), ("온도", "℃")) for st_ in _pb})
    ph, lm = [], []
    for st_, phs in _pb.items():
        for p in phs:
            ph.append(["%s · %s" % (st_, p["phase"]), "설계 %gh" % p["dur_h"], p.get("cond") or "판정 기준 없음"])
            lim = p.get("lim") or {}
            lm.append(["%s · %s" % (st_, p["phase"]),
                       " · ".join("%s %g~%g%s" % (_gname.get((st_, k), (k, ""))[0], v[0], v[1], _gname.get((st_, k), (k, ""))[1])
                                  for k, v in lim.items()) or "없음", ""])
    if ph:
        sec("구간별 설계 시간과 전환 조건", "", ph, edit="step_spec")   # 화면이 이 자리에 편집 카드(StepSpecCard)를 세운다
        sec("관리범위", "", lm, edit="graph_limits")                    # 화면이 이 자리에 편집 카드(LimitsCard)를 세운다

    # ── 배치번호 ──────────────────────────────────────────────────────
    sec("배치번호가 정해지는 규칙", "MES 번호를 그대로 쓰지 않고, 대시보드가 아래 규칙으로 다시 정한다", [
        ["기본", "공정 동안 1분 이상 유지된 마지막 번호",
         "공정 중에 번호를 바꾸면 마지막 번호를 쓴다. 1분 안에 고친 오타와 공정이 끝난 뒤 적힌 번호(다음 배치)는 무시한다"],
        ["번호가 없을 때", "1분 넘게 유지된 번호가 없으면", "MES 표의 번호(못 읽으면 날짜 YY#MMDD)"],
        ["이 규칙으로 바뀐 기록", "%d건" % len(held),
         (" · ".join("%s → %s(%s)" % (x["from"], x["to"], LANE_STEP.get(x["lane"]) or x["lane"]) for x in held[:6])
          + (" …" if len(held) > 6 else "")) if held else "없음"],
        ["번호를 못 찾은 기록", "%d건" % len(lost), "배치 정리에서 번호를 직접 준다(직접 준 번호가 우선)"],
        ["호기(A·B)", "배치 이름 끝 글자", "합성 A·B 를 이 글자로 나눈다"],
    ])

    # ── 수집 ──────────────────────────────────────────────────────────
    sec("수집", "", [
        ["수집 주기", "10분 (연동 안내서)", "MES 가 10분마다 구간 표를 새로 쓰고, 대시보드도 10분마다 받아 온다"],
        ["설비 지금 값", "최근 6시간 안의 마지막 값",
         "배치가 없는 설비도 계기 값을 보여 준다 — LT·온도·압력, 정제기 무게(WIH061·071·081)·유량"],
        ["배치 기록(초류 리턴·추가 CAN·Flushing·CpH 투입·충진)", "그 배치가 그 설비를 쓰는 동안 적힌 값",
         "1분 넘게 그대로였던 값만(스친 값은 오타) · 기록 시작 전부터 있던 값은 앞 배치 것 · 빈 값·0 은 안 침 · "
         "%d분 안에 적힌 배치·무게는 한 줄(같은 칸을 다시 적으면 마지막 값) — 배치 리포트 관계도의 초류·블렌딩 칸(초류 리턴·CAN·Flushing)과 원재료 칸(CpH 투입)" % PROC.ENTRY_PAIR_MIN],
    ])

    # ── 원재료 ────────────────────────────────────────────────────────
    lot_rows = []
    for m, pats in BOM.LOT_MAKER.items():
        if pats:
            lot_rows.append([m, " · ".join("%s → %s" % (p.replace("^", "").replace(r"\d", "숫자").replace("+$", ""), w) for p, w in pats),
                             "Lot 번호 앞자리로 정한다"])
        else:
            lot_rows.append([m, BOM.LOT_ONLY.get(m) or "—", "제조사가 한 곳"])
    sec("원재료 Lot → 제조사", "제조사는 Lot 번호로 정해진다 — 따로 고르지 않는다", lot_rows, two=True)

    # ── 공정 데이터의 평균·최소·최대 ────────────────────────────────────
    _sr_rows = (mes or {}).get("step_rows") or []
    _mm = sum(1 for _r in _sr_rows if _r.get("min") is not None)
    sec("구간별 평균·최소·최대", "", [
        ["평균·편차", "MES 집계", "MES 수집 서비스가 구간마다 계산한 값을 그대로 쓴다"],
        ["최소·최대", "곡선에서 계산 (%d칸)" % _mm, "MES 집계에는 최소·최대가 없어 곡선 데이터로 채운다"],
        ["비워 두는 칸", "평균이 최소~최대 밖일 때", "서로 다른 계기를 본 값일 수 있어 최소·최대를 넣지 않는다"],
        ["두 줄로 나오는 배치", "번호를 다시 쓴 배치", "MES 집계만으로는 어느 줄이 어느 배치인지 알 수 없어 두 줄로 둔다"],
    ])

    # ── 무엇이 실측이고 무엇이 예시인가 ────────────────────────────────
    rs = _real_sources()
    nm = {"schedule": "공정 실적(간트)", "output": "생산량·달성률·수율", "stepdata": "구간별 집계(공정 데이터)",
          "trend": "온도·유량 곡선", "tanks": "탱크 실측·CUT 설정", "quality": "품질(PQC·IQC)",
          "warehouse": "원재료 재고·Lot", "canister": "캐니스터", "maint": "정비 일정",
          "memo": "공정 메모 기본글", "permit": "안전작업허가", "analysis": "데이터 분석"}
    nm.update({"bom": "원재료 투입(배치별)", "staff": "인원 명부"})
    if EMPTY:
        # 사내 실적 — 예시 값은 보이지 않는다. 생산량·수율은 충진 표가 없으면 설정 › 생산 실적에 적은 값이다
        _st = lambda k, v: "실측" if v else ("설정 › 생산 실적" if k == "output" and SRC != "plan_actual.json" else "연동 전 — 비움")
        sec("실측·연동 전 구분", "연동 전인 자리는 예시 값을 보이지 않고 비워 둔다 — 원천이 연결되면 채워진다",
            [[nm.get(k, k), _st(k, v), ""] for k, v in rs.items() if k in nm], two=True)
    else:
        sec("실측·예시 구분", "예시인 곳은 숫자가 기울어져 보이고 '예시 데이터' 표시가 붙는다",
            [[nm.get(k, k), "실측" if v else "예시", ""] for k, v in rs.items() if k in nm], two=True)

    # ── 확인이 필요한 것 ──────────────────────────────────────────────
    sec("아직 확인이 안 된 것", "모르는 값은 지어내지 않고 비워 둔다", [
        ["MES 표에 같은 구간이 두 줄", "사내 데이터로 확인 필요",
         "공정 중에 번호가 바뀌면 MES 가 새 줄을 만들 수 있다 — 같은 설비에서 겹치면 하나로 합친다"],
        ["Pre정제 초류 계량", "없음", "계측기가 없어 설정값만 보인다"],
        ["Hexane 제조사", "미정", "제조사가 한 곳이라 Lot 으로 나눌 필요 없음"],
        ["정제 유량 태그", "1차만 FIQ", "1차정제 FIQH062 · 2·3차 FICH072·FICH082(설비 화면 기준 — 판정 기준 문서와 다름)"],
        ["충진 실적", "MES 에 표가 없음 — 충진 탱크 무게로 정함",
         "충진 탱크 무게 태그가 사내 DB 에 있으면 충진 막대·완료·배치별 생산량(충진한 양)이 저절로 선다(위 '구간 판정 기준'의 충진 줄). "
         "못 읽으면 생산량은 설정 › 생산 실적에 직접 적는다. 충진 표가 생기면 표 이름(MES_FILL_TABLE)만 정하면 그 표가 이긴다"],
        ["제품 재고", "설정 › 생산 실적으로 계산", "전년 이월 + 생산 − 출하. MES 에 제품 재고 표가 없다"],
        ["수율", "배치별 생산량 ÷ 이론 생산량", "이론 생산량 = 넣은 HfCl4 ÷ 320.3 × 375.8. 생산량을 적은 배치만 센다"],
    ])
    return out


def _real_sources():
    """화면의 각 자리가 **DB 에서 온 값인지 예시인지**를 한 곳에서 판정한다.

    사내망에서 돌리면 어떤 칸은 진짜고 어떤 칸은 아직 예시다. 섞여 있는데 겉모습이 같으면
    사람이 예시 숫자를 보고 판단한다 — 그게 가장 위험하다. 그래서 화면이 두 종류를 다르게
    그릴 수 있도록 **무엇이 진짜인지**를 값으로 내려보낸다(화면에서 추측하지 않는다).

    판정 근거는 하나뿐이다: **그 자리를 채우는 원천이 실제로 연결됐는가.**
    연결 여부를 여기서만 정해야 새 원천이 붙을 때 고칠 곳이 한 군데다.
    """
    mes = d.get("mes") if isinstance(d.get("mes"), dict) else None
    live = bool(mes)
    has_fill = any(b.get("lane") == "FILL" for b in d.get("actual", []))
    return {
        # 공정 실적 — 구간 표에서 그대로 온다
        "schedule": live,
        # 생산량·달성률·수율 — 충진 기록이 있어야 저절로 센다. MES 에 충진 표가 없으면
        #   설정 > 생산 실적 표에 사람이 적은 값이 그 달 실적이 된다(수율은 거기에 HfCl4 투입량을 짝지어 낸다).
        "output": live and has_fill,
        # 구간별 집계(공정 데이터 탭) — 구간마다 평균·편차·소요시간이 DB 에서 온다
        "stepdata": bool(SD.real()),
        # **세부 공정 그래프의 온도·유량 곡선은 이것과 다르다.** 구간 표(`segment.*`)는 '구간이
        #   언제부터 언제까지였나'와 그 구간의 **집계**만 준다. 곡선은 그 표를 만든 **원천**에
        #   있다 — `EDC.dbo.P3_CPHF_*`(설비 태그 이력). 거기까지 읽어 왔으면 곡선도 실측이고,
        #   못 읽었으면 구간 정의의 관리범위로 그린 예시다. 둘이 한 화면에 있어 말해 주지
        #   않으면 곡선의 봉우리를 실측으로 읽는다.
        "trend": bool(mes and mes.get("trend")),
        # 탱크 실측·CUT 설정값
        "tanks": bool(TANKS and (TANKS.get("byp") or TANKS.get("purify"))),
        # 아직 원천이 없는 것들 — 붙으면 여기만 고친다
        "quality": bool(_qc_doc()),   # PQC — 올린 품질 엑셀(PQC_CpHf·Rework_CpHf 시트)이 있으면 실측
        "iqc": bool(_iqc_doc()),      # IQC(수입검사) — 올린 품질 엑셀의 IQC_CpH·IQC_HfCl4 시트가 있으면 실측
        "warehouse": False,      # 원재료 재고·Lot
        # 제품 재고 — 실데이터 모드는 설정 > 생산 실적(전년 이월·생산·출하)에서 계산한다. 사람이 적은 값이라 예시가 아니다.
        "product": SRC != "plan_actual.json",
        "canister": False,
        # 배치별 원재료 투입 — 사내 실적은 저장소의 실제 기록(bom_lot · 엑셀에서 옮긴 것), 예시 원본은 예시 CSV
        "bom": SRC != "plan_actual.json",
        "staff": False,          # 인원 명부(교대조 근무표는 규칙이라 예시가 아니다)
        "maint": False,          # 정비 일정
        "memo": False,           # 공정 메모의 **기본 글**(사람이 적은 것은 예시가 아니다)
        "permit": False,         # 안전작업허가
        # 데이터 분석 — 넓은 표가 그 PC 의 자료(실적·투입 기록·올린 품질 엑셀·생산량)로 만들어진다. 예시 원본에서는 예시 자료로 만든 표라 예시.
        "analysis": SRC != "plan_actual.json",
        # 사람이 넣는 값은 '예시'가 아니다 — 더미와 구분해서 표시하지 않는다
        "plan_input": True,
    }


def _tank_view(mes):
    """탱크 실측과 CUT 설정값을 화면이 쓸 모양으로 묶는다.

    **값과 잰 시각을 함께 낸다.** 이 값들은 수집 서비스가 덮어쓰는 캐시라 갱신이 멈춰도 마지막
    값이 그대로 남는다 — 시각이 없으면 멈춘 값을 지금 값으로 읽는다.
    없는 탱크는 만들지 않는다: Pre정제는 정제기·본류탱크가 수집 목록에 없고 초류는 계측기 자체가
    없어서, 그 자리는 비는 것이 맞다(0으로 채우면 '비었다'는 거짓을 말하게 된다)."""
    if not mes:
        return None
    vals = mes.get("values") or {}
    w = {v["key"]: v for v in (vals.get("WEIGHT") or [])}

    def kg(tag):
        v = w.get(tag)
        return None if not v else dict(kg=v.get("val"), at=v.get("at"))

    cuts = {}
    for grp, items in vals.items():
        if grp == "WEIGHT":
            continue
        for v in items:                       # PRE_FEED_SET_SET · VAC1_LCUT_SET_SET …
            k = str(v.get("key") or "")
            for _nm, _lane, _t1, _t2, _t3, pre in PURIFY_TANK:
                if pre and k.startswith(pre):
                    kind = ("feed" if "FEED" in k else "lead" if "LCUT" in k
                            else "main" if "MCUT" in k else None)
                    if kind:
                        cuts.setdefault(pre, {})[kind] = v.get("val")
    rows = []
    for nm, lane, t_still, t_lead, t_main, pre in PURIFY_TANK:
        c = cuts.get(pre) or {}
        rows.append(dict(step=nm, lane=lane, cut=c,
                         still=kg(t_still) if t_still else None,
                         lead=kg(t_lead) if t_lead else None,
                         main=kg(t_main) if t_main else None,
                         tags=dict(still=t_still, lead=t_lead, main=t_main)))
    return dict(byp=kg("T-H055"), fill=kg("T-H101"), purify=rows,
                # 이름을 화면에 그대로 쓰지 않고 여기서 준다 — 태그 이름을 화면에 박으면
                #   설비가 바뀔 때 화면을 고쳐야 한다
                label={k: v[1] for k, v in TANK_TAG.items()})


def _demo_live():
    """예시 데이터(시연)에는 계기 값이 없다 — 공정 현황 카드의 '지금 값' 칸이 통째로 비지 않게 **예시 값**을 만든다(src='demo').
       진행 중인 설비마다 지금 구간의 관리범위 가운데(온도·유량 — 세부 공정 그래프의 예시 곡선과 같은 자)와 진행률로 낸
       레벨·정제기 무게·압력. **배치가 안 도는 설비도** 낸다 — 다음 설비를 기다리며 물질이 든 채면 공정 끝 무렵의 높이·식어 가는
       온도, 비었으면 바닥 잔량·상온(사내에서는 계기의 지금 값이 이 자리를 채운다). 사내 실적(FP_SRC)에서는 쓰지 않는다 — 지어내지 않는다."""
    if SRC != "plan_actual.json":
        return {}
    pb = (PROC.build() or {}).get("phases_by_step") or {}
    run = {}
    for b in d.get("actual") or []:
        if b.get("kind") == "maint":
            continue
        s0, e0 = float(b.get("start") or 0), float(b.get("end") or 0)
        ln = str(b.get("lane") or "")
        if s0 <= today < e0 and (ln not in run or s0 > float(run[ln].get("start") or 0)):
            run[ln] = b
    U = {"temp": "℃", "level": "%", "level2": "%", "press": "bar", "mass": "kg", "flow": "kg/h"}
    out = {}
    for ln, b in run.items():
        s0, e0 = float(b["start"]), float(b["end"])
        f = max(0.0, min(1.0, (today - s0) / max(1e-6, e0 - s0)))
        try:
            num = int(str(b.get("batch")).split("#")[-1])
        except ValueError:
            num = 7
        jit = lambda k, amp: (_sd(num * 7.3 + k * 1.9 + len(ln)) - 0.5) * 2 * amp   # 배치·설비마다 조금씩 다르게(같은 배치면 늘 같다)
        # 지금 구간 — 구간 설계 시간 비율로 진행률을 나눠 찾는다
        phs = pb.get(LANE_STEP.get(ln) or "") or []
        tot = sum(float(p.get("dur_h") or 0) for p in phs) or 1.0
        acc, ph = 0.0, (phs[-1] if phs else {})
        for p in phs:
            acc += float(p.get("dur_h") or 0) / tot
            if f <= acc:
                ph = p
                break
        mid = lambda lo, hi, dflt: (float(ph[lo]) + float(ph[hi])) / 2 if ph.get(lo) is not None and ph.get(hi) is not None else dflt
        t = mid("temp_lo", "temp_hi", 25.0) + jit(1, 1.5)
        vals = {}
        if ln in ("R1_A", "R1_B", "R2_A", "R2_B"):
            vals = {"level": 35 + 45 * f + jit(2, 4), "temp": t, "press": 1.3 + jit(3, 0.2)}
        elif ln == "FILTER":
            vals = {"level": 75 - 60 * f + jit(2, 3), "level2": 10 + 60 * f + jit(4, 3), "press": 1.8 + jit(3, 0.2)}
        elif ln == "DRYER":
            vals = {"level": 80 - 60 * f + jit(2, 3), "temp": t, "press": 40 - 30 * f + jit(3, 2)}
        elif ln in ("PRE", "D1", "D2", "D3"):
            vals = {"mass": 400 * (1 - 0.7 * f) + jit(2, 8), "temp": t, "flow": max(0.0, mid("flow_lo", "flow_hi", 4.0) + jit(5, 0.3))}
        elif ln == "FILL":                       # 충진 탱크 무게 — 옮겨 온 양에서 담은 만큼 줄어든다
            vals = {"mass": 250 * (1 - f) + jit(2, 5)}
        if not vals:
            continue
        unit = dict(U, press="Torr" if ln == "DRYER" else "bar")
        out[ln] = dict(batch=str(b.get("batch")), stream=str(b.get("stream") or ""), at=round(today, 2), age_h=0.0, src="demo",
                       vals=[dict(key=k, name=k, unit=unit.get(k, ""), axis=k, v=round(max(0.0, v) if k != "temp" else v, 1))
                             for k, v in vals.items()])
    # 배치가 안 도는 설비 — 실적의 대기 구간(앞 공정을 끝내고 다음 설비를 기다리는 자리)이 지금에 걸치면 물질이 든 채다
    by = {}
    for b in d.get("actual") or []:
        if b.get("kind") != "maint":
            by.setdefault(str(b.get("batch")), []).append(b)
    held = {}
    for bn, bl in by.items():
        for w in R.wait_spans_detail(bl):
            if w["t0"] <= today < w["t1"]:
                held[w["lane"]] = bn
    for ln in ("R1_A", "R1_B", "R2_A", "R2_B", "FILTER", "DRYER", "PRE", "D1", "D2", "D3", "FILL"):
        if ln in out:
            continue
        hb = held.get(ln)
        _seed = sum(ord(c) for c in ln)   # 설비마다 조금씩 다르게(같은 설비면 늘 같다)
        jit = lambda k, amp: (_sd(_seed * 0.37 + k * 2.3 + (7 if hb else 0)) - 0.5) * 2 * amp
        if ln == "FILL":                         # 빈 충진 탱크 — 바닥 잔량만
            vals = {"mass": 3.0 + jit(2, 1)}
        elif ln in ("R1_A", "R1_B", "R2_A", "R2_B"):
            vals = {"level": (78 + jit(2, 2)) if hb else (2.5 + jit(2, 0.8)), "temp": (32 if hb else 22) + jit(1, 1.5), "press": (1.05 if hb else 1.0) + jit(3, 0.03)}
        elif ln == "FILTER":
            vals = {"level": (15 + jit(2, 1)) if hb else (1.5 + jit(2, 0.5)), "level2": (68 + jit(4, 2)) if hb else (1.8 + jit(4, 0.5)), "press": (1.1 if hb else 1.0) + jit(3, 0.03)}
        elif ln == "DRYER":
            vals = {"level": (22 + jit(2, 2)) if hb else (1.8 + jit(2, 0.6)), "temp": (34 if hb else 22) + jit(1, 1.5), "press": 760 + jit(3, 4)}
        else:
            vals = {"mass": (120 if hb else 2.0) + jit(2, 6 if hb else 1), "temp": (31 if hb else 22) + jit(1, 1.5), "flow": 0.0}
        unit = dict(U, press="Torr" if ln == "DRYER" else "bar")
        out[ln] = dict(batch=hb or "", stream="", at=round(today, 2), age_h=0.0, src="demo",
                       vals=[dict(key=k, name=k, unit=unit.get(k, ""), axis=k, v=round(max(0.0, v) if k != "temp" else v, 1))
                             for k, v in vals.items()])
    return out


def _live_values():
    """공정 현황 카드가 적을 **지금 값** — 진행 중인 구간의 곡선 끝값(온도·레벨·정제기 무게·압력).

    현재값 캐시(`MNTR_VALUE`)에는 정제기 본체(T-H061·071·081)의 무게가 없고 반응기 LT·온도도 없다.
    그런데 **곡선**(`mes.trend`)에는 그 계기들이 전부 들어온다 — 진행 중 구간은 수집 때마다 다시 읽으므로
    마지막 점이 곧 '수집 시각의 값'이다. 설비마다 지금 돌고 있는 기록을 찾아 그 곡선의 끝값을 낸다.
    돌려주는 것: {설비: {batch, stream, at(h), age_h, src, vals: [{key, name, unit, axis, v}]}}.
    **배치가 돌지 않는 설비도 비우지 않는다** — 수집기가 계기마다 읽어 둔 지금 값(`mes.now_tags`, 최근 몇 시간 안의 마지막 표본)을
    그 설비의 계기 정의(trend_tags)로 붙인다(현장: "반응기 1B 는 LT 가 떠 있는데 대기로 비어 보인다 · 용매제거도 LT 가 높은데
    아무것도 안 나온다"). 돌고 있는 설비도 곡선에 없는 계기는 지금 값으로 채운다. 정의는 있는데 값이 안 온 계기는 v=None 으로 싣는다 —
    화면이 '—' 로 적어, 계기가 없는 것과 값이 안 온 것을 가른다. src = curve(곡선 끝값) · now(지금 값만) · none(아무 값 없음).
    """
    nowt = ((d.get("mes") or {}).get("now_tags") or {}) if isinstance(d.get("mes"), dict) else {}
    if not TREND and not nowt:
        return _demo_live()
    # 태그 탭의 목록(수집기 `mes.tag_catalog` — 원시 표에서 태그마다 **마지막으로 쌓인 값**, 기간 제한 없음). '지금 값'(최근 6시간·3일)에 없으면
    #   그 값을 쓴다 — 값이 바뀔 때만 쌓는 계기는 쉬는 설비에서 며칠씩 새 줄이 없어 공정 현황이 '—' 였다(현장 2026-10-23: "대기 중인 반응기 온도·LT·
    #   압력이 — — 값은 받고 있는데"). 오래된 값은 카드가 흐리게 · 마우스 상자에 시각
    cat_last = {}
    for _x in ((((d.get("mes") or {}).get("tag_catalog") or {}).get("tables") or {}).values() if isinstance(d.get("mes"), dict) else []):
        for _g, _v, _at in (_x or {}).get("tags") or []:
            if isinstance(_v, (int, float)) and not isinstance(_v, bool):
                cat_last[str(_g).strip()] = {"v": float(_v), "at": _at}

    def _h_of(s):
        try:
            dt = datetime.datetime.strptime(str(s)[:16], "%Y-%m-%d %H:%M")
            return (dt - datetime.datetime.combine(A.START_DATE, datetime.time())).total_seconds() / 3600.0
        except (TypeError, ValueError):
            return None

    def _fresh(tag):
        """그 계기의 가장 새 값 — 지금 값과 태그 목록의 마지막 값 중 시각이 늦은 것. (값, 시각 h) · 없으면 (None, None)."""
        best = (None, None)
        for src in (nowt, cat_last):
            x = src.get((tag or "").strip())
            if x and x.get("v") is not None:
                hx = _h_of(x.get("at"))
                if hx is not None and (best[1] is None or hx > best[1]):
                    best = (float(x["v"]), hx)
        return best
    run = {}
    for b in d.get("actual") or []:
        if b.get("kind") == "maint":
            continue
        s0, e0 = float(b.get("start") or 0), float(b.get("end") or 0)
        if (s0 <= today < e0) or b.get("open"):
            ln = str(b.get("lane") or "")
            if ln not in run or s0 > float(run[ln].get("start") or 0):
                run[ln] = b
    out = {}
    for ln, b in run.items():
        stm = "A" if ln.endswith("_A") else "B" if ln.endswith("_B") else str(b.get("stream") or "")
        best, bd = None, 6.0
        for r in TREND:
            if str(r.get("batch")) != str(b.get("batch")):
                continue
            if r.get("lane") and r.get("lane") != ln:
                continue
            if stm and r.get("stream") and r.get("stream") != stm:
                continue
            dd = abs(float(r.get("t0_seg") if r.get("t0_seg") is not None else (r.get("t0") or 0)) - float(b.get("start") or 0))   # 구간 시작으로 견준다(곡선 t0 는 앞 여백만큼 이르다)
            if dd < bd:
                bd, best = dd, r
        if not best:
            continue
        vals, ser = [], best.get("series") or {}
        t1 = float(best.get("t1") or today)
        at_new = t1
        for m in best.get("meta") or []:
            arr = ser.get(m.get("key")) or []
            v = next((x for x in reversed(arr) if x is not None), None)
            if v is None:
                continue
            # 곡선 끝보다 **새 값**(지금 값·태그 목록의 마지막 값)이 있으면 그 값 — 사내 DB 가 느려 곡선을 매 회차 다 못 읽으면 돌고 있는 설비의
            #   곡선이 몇 시간씩 묵는다(사내 2026-10-22: 곡선 104개 중 55개를 못 읽음). 묵은 끝값으로 초류·본류를 가르면 지금 단계가 틀린다
            fv, fh = _fresh(m.get("tag"))
            if fv is not None and fh > t1 + 0.05:
                v, at_new = fv, max(at_new, fh)
            vals.append(dict(key=m.get("key"), name=m.get("name"), unit=m.get("unit"), axis=m.get("axis"),
                             v=round(float(v), 2)))
        out[ln] = dict(batch=str(b.get("batch")), stream=stm, at=round(at_new, 2),
                       age_h=round(max(0.0, today - at_new), 1), vals=vals, src="curve")
    defs = PROC.merge_series(ST.doc("trend_tags")) or []
    for ln, stepnm in LANE_STEP.items():
        stm = "A" if ln.endswith("_A") else "B" if ln.endswith("_B") else ""
        mine = [m for m in defs if m.get("step") == stepnm and (m.get("line") or "") in (stm, "")]
        if not mine:
            continue
        cur = out.get(ln)
        if cur is None:
            cur = out[ln] = dict(batch=None, stream=stm, at=None, age_h=None, vals=[], src="none")
        have = {v["key"] for v in cur["vals"]}
        for m in mine:
            if m.get("key") in have:
                continue
            have.add(m.get("key"))
            fv, h = _fresh(m.get("tag"))                     # 지금 값·태그 목록의 마지막 값 중 새 것(태그 탭과 같은 값)
            if fv is not None:
                cur["vals"].append(dict(key=m.get("key"), name=m.get("name"), unit=m.get("unit"), axis=m.get("axis"),
                                        v=round(fv, 2), now=True))
                if cur["src"] != "curve" and h is not None and (cur["at"] is None or h > cur["at"]):
                    cur["at"], cur["age_h"] = round(h, 2), round(max(0.0, today - h), 1)
                if cur["src"] == "none":
                    cur["src"] = "now"
            else:
                cur["vals"].append(dict(key=m.get("key"), name=m.get("name"), unit=m.get("unit"), axis=m.get("axis"), v=None))
    return out


def _tag_state():
    """설비 태그마다 **사내 DB 에서 찾았는지와 지금 값** — 설정 › 기타 태그 표의 읽기 전용 칸.

    곡선·공정 현황 값이 비면 태그 이름이 틀린 것인지, 그 계기가 쉬는 것인지 화면에서 가를 길이 없었다(현장: "tag 가 전체적으로
    잘못된 건가"). 수집기가 적어 둔 것만 옮긴다 — 찾은 표(저장소 `trend_map`) · 최근 며칠 안에 없던 것(`__없음__`, 찾아본 시각) ·
    계기의 지금 값(`mes.now_tags`). 실적을 MES 에서 받지 않는 원본(예시)이면 빈 사전."""
    if not isinstance(d.get("mes"), dict):
        return {}
    m = ST.doc("trend_map")
    m = m if isinstance(m, dict) else {}
    out = {k: {"st": "found", "tab": v} for k, v in m.items() if isinstance(v, str) and not k.startswith("__")}
    nones = m.get("__없음__") or {}
    for k in nones:
        out[k] = {"st": "none", "at": nones.get(k) if isinstance(nones, dict) else ""}
    for k, v in (d["mes"].get("now_tags") or {}).items():
        if isinstance(v, dict):
            out.setdefault(k, {"st": "found"}).update(v=v.get("v"), vat=v.get("at"))
    # 배치 기록 태그(초류 리턴·추가 CAN·Flushing·CpH 투입·충진) — 표를 받아 두고 바로 묻는다(찾기 없음). 최근 며칠에 값이 한 번도 없으면 '없음',
    #   마지막 값 = 가장 최근 값 덩어리(글자일 수 있다 — 배치 번호)
    _er = d["mes"].get("entry_runs") or {}
    _tabs = {(r.get("tag") or "").strip(): r.get("table") for r in PROC.entry_defs(ST.doc("entry_tags"))}
    for k, f in (d["mes"].get("entry_found") or {}).items():
        s = out.setdefault(k, {"st": "found" if f else "none", "tab": _tabs.get(k) or ""})
        if not f and s.get("st") != "found":
            s["st"] = "none"
        last = (_er.get(k) or [None])[-1]
        if last:
            s.update(vt=str(last[0]), vat=str(last[1])[:16])
    return {"tags": out, "at": m.get("__찾은때__") or ""}


_TAGSER_CACHE = {}   # (태그, 표, 일) → (지울 때, 답) — 같은 태그를 잇달아 눌러도 DB 에 다시 묻지 않게(5분)


def tag_series(tag, table, days=7):
    """태그 탭 — 태그 하나의 최근 days 일 값(10분 평균)을 **누를 때** 사내 DB 에서 읽는다(현장 2026-10-23: "태그 누르면 태그값 시계열로").
       읽기만 한다. 접속은 수집기와 같은 자리(conn.ini 또는 MES_* 환경변수 — 코드에는 없다)·같은 조회(mes_trend.series_many — DB 가 칸 평균을 낸다).
       사내 실적(MES)을 받지 않는 원본(예시)이면 안 읽는다. 돌려주는 것: {tag, table, t0, t1, step_min, vals[]} 또는 {error}."""
    import time as _t
    if not isinstance(d.get("mes"), dict):
        return {"error": "사내 DB 연결 전"}
    tag, table = str(tag or "").strip(), str(table or "").strip()
    if not tag or not table:
        return {"error": "태그·표 없음"}
    days = max(1, min(30, int(days or 7)))
    key = (tag, table, days)
    hit = _TAGSER_CACHE.get(key)
    if hit and hit[0] > _t.time():
        return hit[1]
    ml = os.path.join(os.path.dirname(os.path.abspath(__file__)), os.pardir, "mes_local")
    if os.path.isdir(ml) and os.path.abspath(ml) not in [os.path.abspath(x) for x in sys.path]:
        sys.path.append(os.path.abspath(ml))
    import db as _MDB          # 수집기의 접속(읽기 전용 계정 · conn.ini)
    import mes_trend as _TR
    cn = _MDB.connect()
    try:
        if not _TR._prepare(cn, log=lambda *a: None):
            return {"error": "원시 표를 못 찾음"}
        if table not in _TR._TABCOLS:
            return {"error": "원시 표 목록에 %s 가 없음" % table}
        t1 = datetime.datetime.now().replace(second=0, microsecond=0)
        t0 = t1 - datetime.timedelta(days=days)
        n = days * 144
        book = {}
        vals = (_TR.series_many(cn, table, [tag], t0, t1, n=n, book=book) or {}).get(tag) or []
    finally:
        cn.close()
    if not vals:
        out = {"error": "표가 늦어 못 읽음" if book.get(table) else "최근 %d일 값 없음" % days, "tag": tag, "table": table}
    else:
        out = {"tag": tag, "table": table, "t0": t0.strftime("%Y-%m-%d %H:%M"), "t1": t1.strftime("%Y-%m-%d %H:%M"), "step_min": 10,
               "vals": [None if v is None else round(float(v), 3) for v in vals]}
    _TAGSER_CACHE[key] = (_t.time() + 300, out)
    return out


# 공정 데이터 '태그' 탭 — 설비 묶음 순서와 공정 → 묶음
_EQ_ORDER = ["R1", "R1_A", "R1_B", "R2", "R2_A", "R2_B", "FILTER", "DRYER", "PRE", "BYP", "D1", "D2", "D3", "FILL", "ETC"]
_STEP_EQ = {"1차합성": "R1", "2차합성": "R2", "필터": "FILTER", "용매제거": "DRYER", "Pre정제": "PRE",
            "1차정제": "D1", "2차정제": "D2", "3차정제": "D3", "충진": "FILL"}


def _eq_of(step, line):
    """공정·호기 → 태그 탭의 설비 묶음(합성은 호기마다, 호기 없는 합성 계기는 '공용' 묶음)."""
    e = _STEP_EQ.get(str(step or ""))
    ln = str(line or "").upper()
    return (e + "_" + ln) if e in ("R1", "R2") and ln in ("A", "B") else (e or "ETC")


def _eq_num(num, suf=""):
    """태그·표 이름의 설비 번호(021·051·061…) → 설비 묶음. 대시보드가 안 쓰는 태그를 어림하는 자리라 범위로만 본다."""
    try:
        n = int(str(num)[:3])
    except ValueError:
        return None
    suf = "_" + suf if suf in ("A", "B") else ""
    for lo, hi, e in ((11, 29, "R1" + suf), (31, 39, "FILTER"), (41, 49, "R2" + suf), (50, 52, "DRYER"), (55, 55, "BYP"),
                      (53, 59, "PRE"), (130, 130, "PRE"), (60, 69, "D1"), (70, 79, "D2"), (80, 89, "D3"), (100, 109, "FILL")):
        if lo <= n <= hi:
            return e
    return None


def _eq_guess(tag, table=""):
    """대시보드가 안 쓰는 태그 — 이름의 설비 번호로 설비를 어림한다(TICH021A → 반응기1 A · SICAH061 → 1차정제). 번호가 없으면 이름의 낱말
       (VAC1·PRE·SOLV·CPHA), 그래도 모르면 표 이름(P3_CPHF_P1 → 1차정제), 끝내 모르면 '기타'."""
    t = str(tag or "").upper()
    m = re.search(r"(\d{3,4})([AB])?", t)
    e = _eq_num(m.group(1), m.group(2) or "") if m else None
    if e:
        return e
    for k, e in (("VAC1", "D1"), ("VAC2", "D2"), ("VAC3", "D3"), ("CPHA", "R2_A"), ("CPHB", "R2_B"), ("SOLV", "DRYER"), ("PRE", "PRE"), ("CPH", "R2")):
        if k in t:
            return e
    tb = str(table or "").upper()
    for k, e in (("P3_CPHF_PRE", "PRE"), ("P3_CPHF_P1", "D1"), ("P3_CPHF_P2", "D2"), ("P3_CPHF_P3", "D3")):
        if tb == k:
            return e
    m = re.search(r"(\d{3})([AB])?", tb)
    return (_eq_num(m.group(1), m.group(2) or "") if m else None) or "ETC"


def tag_catalog_view():
    """공정 데이터 '태그' 탭 — **설비마다 그 설비의 태그 전부**(현장 2026-10-21: "각 설비별로 그 설비와 관련된 tag 다 가져와서 정리 — 대시보드가
       쓰는 태그는 체크"). 줄 = 원시 표에서 찾은 태그(수집기 `mes.tag_catalog` — 마지막 값·시각·표) + 대시보드가 쓰는 태그(설비 태그·배치번호 태그·
       배치 기록 태그 — 원시 표에서 못 찾았으면 '사내 DB 없음/확인 전') + 현재값 캐시(MNTR_VALUE — 정제 탱크 무게·CUT 설정, 옛 '설비 현재값' 카드).
       쓰는 태그는 정의의 공정·호기로, 안 쓰는 태그는 이름의 설비 번호로 묶는다(_eq_guess)."""
    mes = d.get("mes") if isinstance(d.get("mes"), dict) else None
    cat = (mes or {}).get("tag_catalog") or {}
    st = (_tag_state().get("tags") or {}) if mes else {}
    used = {}
    for r in PROC.merge_series(ST.doc("trend_tags")) or []:
        tg = (r.get("tag") or "").strip()
        if tg:
            used.setdefault(tg, dict(eq=_eq_of(r.get("step"), r.get("line")), name=r.get("name") or "", unit=r.get("unit") or "", kind="설비 태그"))
    _tb = ST.doc("trend_batch")
    for r in (_tb if isinstance(_tb, list) and _tb else PROC.TREND_BATCH):
        tg = (r.get("tag") or "").strip() if isinstance(r, dict) else ""
        if tg:
            used.setdefault(tg, dict(eq=_eq_of(r.get("step"), r.get("line")), name="배치번호", unit="", kind="배치번호 태그"))
    for r in PROC.entry_defs(ST.doc("entry_tags")):
        tg = (r.get("tag") or "").strip()
        lane = PROC.entry_lane(r.get("step"), r.get("line")) or ""
        used.setdefault(tg, dict(eq=lane if lane in _EQ_ORDER else _eq_of(r.get("step"), r.get("line")),
                                 name="%s %s" % (PROC.ENTRY_KINDS.get(r.get("kind"), r.get("kind")), "배치" if r.get("field") == "batch" else "무게"),
                                 unit="" if r.get("field") == "batch" else "kg", kind="배치 기록 태그"))
    rows, seen = [], set()
    for tb, x in sorted((cat.get("tables") or {}).items()):
        for tg, v, at in x.get("tags") or []:
            u = used.get(tg)
            seen.add(tg)
            rows.append(dict(eq=u["eq"] if u else _eq_guess(tg, tb), tag=tg, name=u["name"] if u else "", unit=u["unit"] if u else "",
                             kind=u["kind"] if u else "", used=bool(u), v=v, at=at or "", table=tb, st="found", src="raw"))
    for tg, u in used.items():
        if tg in seen:
            continue
        s = st.get(tg) or {}
        v = s.get("v") if s.get("v") is not None else s.get("vt")
        rows.append(dict(eq=u["eq"], tag=tg, name=u["name"], unit=u["unit"], kind=u["kind"], used=True, v=v, at=s.get("vat") or "",
                         table=s.get("tab") or "", st=s.get("st") or "unknown", src="raw"))
    # 현재값 캐시(MNTR_VALUE) — 무게는 탱크 번호로, CUT 설정은 묶음 이름(PreCUT·1차CUT…)으로 설비를 정한다. 시각은 믿을 수 없어 안 적는다(§5-c)
    for g, vals in ((mes or {}).get("values") or {}).items():
        gu = str(g).upper()
        for vv in vals or []:
            k = str(vv.get("key") or "")
            if gu.startswith("PRE"):
                e = "PRE"
            elif gu[:1] in "123" and "CUT" in gu:
                e = "D" + gu[:1]
            else:
                e = _eq_guess(k)
            rows.append(dict(eq=e, tag=k, name="%s(현재값 캐시)" % ("무게" if gu == "WEIGHT" else "CUT 설정"), unit="kg",
                             kind="현재값 캐시", used=True, v=vv.get("val"), at="", table="MNTR_VALUE", st="found", src="cache"))
    order = {e: i for i, e in enumerate(_EQ_ORDER)}
    groups = {}
    for r in rows:
        groups.setdefault(r["eq"], []).append(r)
    out = []
    for e in sorted(groups, key=lambda k: order.get(k, 99)):
        rs = sorted(groups[e], key=lambda r: (not r["used"], r["src"] == "cache", r["tag"]))
        out.append(dict(eq=e, rows=rs))
    tabs = {tb: {k: x.get(k) for k in ("idx", "n", "slow", "no_index")} for tb, x in (cat.get("tables") or {}).items()}
    return {"real": bool(mes), "at": cat.get("at") or "", "off": bool(cat.get("off")), "tables": tabs, "groups": out,
            "pulled": (mes or {}).get("pulled_at") or ""}


ENTRY_FIX_DOC = "entry_fix"


def entry_fix_key(e):
    """배치 기록 한 줄의 열쇠 — 설비 · 구분 · 처음 적힌 때(분). 수집기가 회차마다 다시 붙여도 같은 줄이면 같다."""
    return "%s|%s|%s" % (e.get("lane") or "", e.get("kind") or "", str(e.get("at") or "")[:16])


def _apply_entry_fix(es):
    """작업자가 잘못 적은 배치 기록의 배치 번호를 **사람이 고친 번호로 읽는다**(배치 리포트 관계도 초류·블렌딩 칸에서 고친 것 — 저장소 `entry_fix`,
       {열쇠: 바른 번호}). MES 원시값은 그대로다(현장 2026-10-21: "배치넘버가 잘못 입력되어 있을 수 있으니 수정할 수 있게"). 고친 줄은
       `fixed`·`orig`(적힌 번호)를 단다."""
    fx = ST.doc(ENTRY_FIX_DOC)
    if not isinstance(fx, dict) or not fx:
        return es
    for e in es:
        k = entry_fix_key(e)
        if k in fx:
            e["orig"] = e.get("batch_no") or ""
            e["batch_no"] = fx[k]
            e["fixed"] = True
    return es


def _user_changes():
    """설정 › 기타 맨 위 '기본값과 다른 설정' — 그 PC 저장소(cphf.db)의 설정 문서 중 **코드 기본값과 다른 것만**(현장 2026-10-21: "혹시 내가 수정한 것들은 있는지").
       저장소는 반입본에 안 실려 여기서는 볼 수 없으므로 그 PC 에서 스스로 보여 준다. 읽을 때 고쳐지는 옛 값(TAG_FIX·SHOW_FIX·TAG_DROP)은 고친 것이 아니다.
       돌려주는 것: [{doc, what, n, items[:30]}] — 비어 있으면 기본값 그대로."""
    out = []

    def add(doc, what, items):
        items = [str(x) for x in items if x]
        if items:
            out.append({"doc": doc, "what": what, "n": len(items), "items": items[:30]})
    try:   # 설비 태그 이름
        cur = ST.doc("trend_tags")
        if isinstance(cur, list) and cur:
            base = {(str(d.get("step")), str(d.get("line") or ""), str(d.get("key"))): d for d in PROC.TREND_SERIES}
            drop = {tuple(str(x) for x in k) for k in PROC.TAG_DROP}
            seen, items = set(), []
            for r in cur:
                if not isinstance(r, dict):
                    continue
                k = (str(r.get("step")), str(r.get("line") or ""), str(r.get("key")))
                seen.add(k)
                b, tag = base.get(k), (r.get("tag") or "").strip()
                nm = "%s %s %s" % (k[0], k[1], (b or r).get("name") or k[2])
                if k in drop:
                    continue
                if not b:
                    items.append("%s: %s (기본값에 없는 줄)" % (nm, tag))
                    continue
                fx = PROC.TAG_FIX.get(k)
                if tag != b["tag"] and not (fx and tag == fx[0]):
                    items.append("%s: 태그 %s → %s" % (nm, b["tag"], tag or "(비움)"))
                sf = PROC.SHOW_FIX.get(k)
                if int(bool(r.get("show"))) != int(bool(b.get("show"))) and not (sf and int(bool(r.get("show"))) == sf[0]):
                    items.append("%s: 처음 %s" % (nm, "켬" if r.get("show") else "끔"))
            for k, b in base.items():
                if k not in seen:
                    items.append("%s %s %s: 줄 없음(기본 %s)" % (k[0], k[1], b.get("name"), b["tag"]))
            add("trend_tags", "설비 태그 이름", items)
    except Exception:
        pass
    try:   # 배치번호 태그 · 배치 기록 태그
        for doc, what, base, keyf in (("trend_batch", "배치번호 태그", PROC.TREND_BATCH, lambda r: (str(r.get("step")), str(r.get("line") or ""))),
                                      ("entry_tags", "배치 기록 태그", PROC.ENTRY_TAGS, lambda r: (str(r.get("step")), str(r.get("line") or ""), str(r.get("kind")), str(r.get("field"))))):
            cur = ST.doc(doc)
            if not (isinstance(cur, list) and cur):
                continue
            bm = {keyf(d): d for d in base}
            items, seen = [], set()
            for r in cur:
                if not isinstance(r, dict):
                    continue
                k = keyf(r); seen.add(k); b = bm.get(k)
                if not b:
                    items.append("%s: %s (기본값에 없는 줄)" % (" ".join(k), r.get("tag"))); continue
                for f in ("tag", "table"):
                    v = str(r.get(f) or "").strip()
                    if doc == "entry_tags" and f == "tag":
                        v = PROC.ENTRY_TAG_FIX.get(v, v)          # 읽을 때 고쳐지는 옛 이름 — 고친 것이 아니다
                    if f in b and v != str(b.get(f) or ""):
                        items.append("%s: %s %s → %s" % (" ".join(k), "표" if f == "table" else "태그", b.get(f), str(r.get(f) or "").strip() or "(비움)"))
            for k, b in bm.items():
                if k not in seen:
                    items.append("%s: 줄 없음(기본 %s)" % (" ".join(k), b.get("tag")))
            add(doc, what, items)
    except Exception:
        pass
    try:   # 원재료 현장 이름
        cur = ST.doc(SITE_DOC)
        if isinstance(cur, list) and cur:
            seed = {str(a): str(b) for a, b in SITE_SEED}
            items = ["%s: %s → %s" % (r[0], seed.get(str(r[0]), "(없음)"), r[1]) for r in cur
                     if isinstance(r, (list, tuple)) and len(r) >= 2 and seed.get(str(r[0])) != str(r[1])]
            add(SITE_DOC, "원재료 현장 이름", items)
    except Exception:
        pass
    try:   # 구간별 설계 시간·전환 조건 · 관리범위(기본값과 다른 칸만 저장된다)
        for doc, what in (("step_spec", "구간별 설계 시간·전환 조건"), ("graph_limits", "관리범위")):
            cur = ST.doc(doc)
            if isinstance(cur, dict) and cur:
                add(doc, what, ["%s: %s" % (k, json.dumps(v, ensure_ascii=False)) for k, v in cur.items()])
    except Exception:
        pass
    try:   # 자동 규칙
        ar, df = load_auto_rules(), dict(long_h=LONG_BAR_H, drain_h=DRAIN_WAIT_H, auto_drain=True, auto_drop=True)
        add(AUTO_RULE_DOC, "자동 규칙(배치 정리)", ["%s: %s → %s" % (k, df[k], ar.get(k)) for k in df if ar.get(k) != df[k]])
    except Exception:
        pass
    try:   # 배치 정리 — 정정 · 제외 · 드레인 · 되살림
        add(RENM_DOC, "배치번호 정정", ["%s → %s" % (k, v) for k, v in load_renames().items()])
        fx = ST.doc(ENTRY_FIX_DOC)
        add(ENTRY_FIX_DOC, "배치 기록 번호 정정", ["%s → %s" % (k, v) for k, v in (fx.items() if isinstance(fx, dict) else [])])
        ex = ST.doc(EXCL_DOC) or {}
        add(EXCL_DOC, "뺀 배치·공정", list(ex.get("batches") or []) + list(ex.get("steps") or []))
        dr = ST.doc(DRAIN_DOC) or {}
        why = dr.get("why") or {}
        add(DRAIN_DOC, "드레인·여기서 끝", ["%s%s" % (k, (" · " + str(why.get(k))) if why.get(k) else "") for k in (dr.get("keys") or [])])
        kp = ST.doc(AUTO_KEEP_DOC) or {}
        add(AUTO_KEEP_DOC, "자동 제외를 되살린 것", list(kp.get("batches") or []) + list(kp.get("steps") or []))
        add(DOUBT_DOC, "판단 필요 — 둘 다 진짜로 본 쌍", [k.replace("::", " · ") for k in sorted(load_doubt_ok())])
    except Exception:
        pass
    try:   # 공정 조건 · 목표 수율
        add(CFGO_DOC, "공정 조건(기본값과 다른 칸)", ["%s: %s" % (k, v) for k, v in (load_cfg_override() or {}).items()])
        yt = ST.doc("yield_target")
        if isinstance(yt, dict) and yt:
            add("yield_target", "목표 수율", ["%s년 %s%%" % (k, v) for k, v in yt.items()])
    except Exception:
        pass
    return out


_HOLD_ORD = ['R1', 'R2', 'FILTER', 'DRYER', 'PRE', 'D1', 'D2', 'D3', 'FILL']     # 공정 순서 — 배치의 '다음 공정'을 찾는 자


def _hold_end(b, ln, sm, e):
    """그 배치가 그 설비를 떠난 때(h) — 그 배치(같은 호기)의 다음 공정 시작 · 같은 설비의 다음 기록 시작 중 이른 것. 아직 안 떠났으면 None.
       세부 그래프 뒤 여백의 '대기'(아직 그 설비에 있다) / '이후'(떠난 뒤)를 가른다 — 설비는 다음 설비를 잡을 때까지 비지 않는다(§2-9).
       충진은 다음 공정이 없다 — 끝나면 바로 '이후'."""
    kind = (ln or "").split("_")[0]
    if kind not in _HOLD_ORD:
        return None
    if kind == "FILL":
        return e
    x = ln[-1] if ln.endswith(("_A", "_B")) else (sm or "")
    ki = _HOLD_ORD.index(kind)
    cand = []
    for blk in hist_actual:
        if blk.get("kind") == "maint":
            continue
        bl = str(blk.get("lane") or "")
        bk = bl.split("_")[0]
        s = float(blk.get("start") or 0)
        if s < e - 0.05:
            continue
        if bl == ln:
            cand.append(s)                     # 같은 설비에 다음 기록이 들어왔다 — 그 전에 떠났다
        elif str(blk.get("batch")) == b and bk in _HOLD_ORD and _HOLD_ORD.index(bk) > ki:
            if not x or bl.endswith("_" + x) or (not bl.endswith(("_A", "_B")) and (blk.get("stream") or x) == x):
                cand.append(s)                 # 그 배치(같은 호기)가 다음 공정을 시작했다
    return min(cand) if cand else None


_LIVE_CACHE = {}          # (배치, 설비, 호기, 시작) → (지울 때, 곡선) — 그래프를 열 때 사내 DB 에서 바로 읽은 곡선. 끝난 기록은 서버가 켜져 있는 동안, 진행 중은 10분
_LIVE_LOCK = None         # 같은 때 여러 그래프가 열려도 사내 DB 에는 한 번에 하나씩 묻는다
LIVE_TIMEOUT = int(os.environ.get("MES_LIVE_TIMEOUT") or 120)   # 그때 읽기의 제한시간(초) — 수집기(60초)보다 길다. 사람이 기다리는 자리라 한 번만 묻고 나누지 않는다


def _live_series(cn, TR, table, tags, t0, t1, n=96):
    """수집기 `series_many` 와 같은 SQL(칸 평균 · 최소 · 최대)을 **긴 제한시간 한 번**으로 — (값 {태그: [n]}, 최소·최대 {태그: ([lo],[hi])}, 제한시간을 넘겼나)."""
    c_tag, c_val, c_ts = TR._TABCOLS[table]
    span = (t1 - t0).total_seconds()
    w = max(1, int(round(span / n)))
    marks = ",".join("?" * len(tags))
    sql = ("SELECT g, k, AVG(v) AS v, MIN(v) AS lo, MAX(v) AS hi FROM ("
           "  SELECT [{tag}] AS g, CASE WHEN DATEDIFF(second, ?, [{ts}]) / ? >= ? THEN ? - 1 ELSE DATEDIFF(second, ?, [{ts}]) / ? END AS k,"
           "         TRY_CONVERT(float, [{val}]) AS v FROM [{sch}].[{tab}] WHERE [{tag}] IN ({marks}) AND [{ts}] >= ? AND [{ts}] < ?"
           ") x WHERE v IS NOT NULL GROUP BY g, k").format(sch=TR.RAW_SCHEMA, tab=table, tag=c_tag, val=c_val, ts=c_ts, marks=marks)
    rows = TR._run(cn, sql, tuple([t0, w, n, n, t0, w] + list(tags) + [t0, t1]), timeout=LIVE_TIMEOUT)
    if rows is None:
        return {}, {}, True
    by, lo_, hi_ = {}, {}, {}
    for g, k, v, lo, hi in rows:
        if v is None:
            continue
        tg = str(g).strip()
        by.setdefault(tg, {})[int(k)] = float(v)
        lo_.setdefault(tg, {})[int(k)] = float(lo if lo is not None else v)
        hi_.setdefault(tg, {})[int(k)] = float(hi if hi is not None else v)
    out, mm = {}, {}
    for tg, got in by.items():
        vals, last = [], None
        for i in range(n):                       # 빈 칸은 앞 값으로(수집기와 같다 — 그림용)
            if i in got:
                last = got[i]
            vals.append(last)
        first = next((x for x in vals if x is not None), None)
        if first is None:
            continue
        out[tg] = [round(first if x is None else x, 2) for x in vals]
        mm[tg] = ([None if lo_[tg].get(i) is None else round(lo_[tg][i], 2) for i in range(n)], [None if hi_[tg].get(i) is None else round(hi_[tg][i], 2) for i in range(n)])
    return out, mm, False


def _trend_live(b, ln, sm, t0, step):
    """수집기가 아직 못 읽은 기록의 곡선을 **그래프를 열 때** 사내 DB 에서 바로 읽는다(현장 2026-10-28: "저 그래프나 우리 대시보드나 같은 RTDB 인데 왜 안 나오나").
       수집기는 10분 회차마다 시간 예산 안에서 읽어 사내 DB 처럼 조회가 느리면 긴 창(정제 66h)이 뒤로 밀려 '실측 곡선 없음'이 오래 남았다. 현장 그래프 도구처럼
       그 기록 하나만 그때 읽으면 된다 — 수집기와 **같은 태그 표·같은 SQL**, 제한시간만 길게(LIVE_TIMEOUT). 읽은 곡선은 기억해 두어(끝난 기록은 서버가 켜져 있는 동안,
       진행 중은 10분) 다음 열 때는 바로 뜬다. 사내 실적(MES)이 아닌 원본이면 아무것도 안 한다. 돌려주는 것: 수집기 곡선과 같은 모양의 사전(`live=True`) 또는 None."""
    global _LIVE_LOCK
    if not isinstance(d.get("mes"), dict):
        return None
    import threading
    import time as _t
    if _LIVE_LOCK is None:
        _LIVE_LOCK = threading.Lock()
    known = set(LANE_STEP.values())
    cands = [x for x in d.get("actual", []) if x.get("batch") == b and x.get("kind") != "maint"
             and (not ln or x.get("lane") == ln) and (not sm or (x.get("stream") or "") == sm)
             and (ln or step not in known or LANE_STEP.get(x.get("lane")) == step)]
    if not cands or not (t0 == t0):
        return None
    bar = min(cands, key=lambda x: abs(float(x.get("start") or 0) - t0))
    if abs(float(bar.get("start") or 0) - t0) > 6.0:
        return None
    lane, stream = str(bar.get("lane") or ""), str(bar.get("stream") or "")
    stp = LANE_STEP.get(lane) or step
    if not stp:
        return None
    key = (b, lane, stream, round(float(bar.get("start") or 0), 2))
    hit = _LIVE_CACHE.get(key)
    if hit and hit[0] > _t.time():
        return hit[1]
    ml = os.path.join(os.path.dirname(os.path.abspath(__file__)), os.pardir, "mes_local")
    if os.path.isdir(ml) and os.path.abspath(ml) not in [os.path.abspath(x) for x in sys.path]:
        sys.path.append(os.path.abspath(ml))
    try:
        import db as _MDB
        import mes_trend as TR
    except Exception:
        return None
    START_DT = datetime.datetime.combine(A.START_DATE, datetime.time())
    now_dt = datetime.datetime.now()
    s0 = START_DT + datetime.timedelta(hours=float(bar.get("start") or 0))
    open_ = bool(bar.get("open")) or float(bar.get("end") or 0) >= today
    z0 = now_dt if open_ else START_DT + datetime.timedelta(hours=float(bar.get("end") or 0))
    span_s = max(1.0, (z0 - s0).total_seconds())
    lead_s = TR.pad_s(span_s)
    tail_s = 0 if open_ else max(0, min(TR.pad_s(span_s), int((now_dt - z0).total_seconds())))
    line = "A" if lane.endswith("_A") else "B" if lane.endswith("_B") else stream
    want = TR.series_for(stp, line) or TR.series_for(stp, "")
    if not want:
        return None
    with _LIVE_LOCK:
        hit = _LIVE_CACHE.get(key)
        if hit and hit[0] > _t.time():
            return hit[1]
        try:
            cn = _MDB.connect()
        except Exception:
            return None
        try:
            if not TR._prepare(cn, log=lambda *a: None):
                return None
            tags = [(x.get("tag") or "").strip() for x in want if (x.get("tag") or "").strip()]
            where = dict(TR.find_tags(cn, tags, TR.Budget(30), lambda *a: None))
            a, z = s0 - datetime.timedelta(seconds=lead_s), z0 + datetime.timedelta(seconds=tail_s)
            # 최근 며칠 값으로 못 찾은 계기는 **이 기록의 시간창 안에서** 찾아본다 — 옛 기록(최근에 값이 없는 계기·이름이 바뀐 계기)의 곡선도 그때 자리로 읽게
            for tg in [t for t in tags if t not in where]:
                for tb, (c_tag, _cv, c_ts) in TR._TABCOLS.items():
                    hit = TR._run(cn, "SELECT TOP 1 1 FROM [%s].[%s] WHERE [%s] = ? AND [%s] >= ? AND [%s] < ?" % (TR.RAW_SCHEMA, tb, c_tag, c_ts, c_ts), (tg, a, z), timeout=LIVE_TIMEOUT)
                    if hit:
                        where[tg] = tb
                        break
            by_tab = {}
            for x in want:
                tg = (x.get("tag") or "").strip()
                if tg in where:
                    by_tab.setdefault(where[tg], []).append(x)
            vals, mms, slow = {}, {}, set()
            for tb, ds in by_tab.items():
                got, mm, late = _live_series(cn, TR, tb, [x["tag"] for x in ds], a, z)
                if late:
                    slow.add(tb)
                for x in ds:
                    v = got.get(x["tag"])
                    if v:
                        vals[x["key"]] = v
                        if x["tag"] in mm:
                            mms[x["key"]] = mm[x["tag"]]
        finally:
            try:
                cn.close()
            except Exception:
                pass
        if not vals:
            _LIVE_CACHE[key] = (_t.time() + 600, None)      # 못 읽었으면 10분 뒤에 다시 — 그래프를 열 때마다 사내 DB 를 2분씩 붙들지 않게
            return None
        tot = lead_s + span_s + tail_s
        h0 = float(bar.get("start") or 0)
        phx = []
        for g in HISTORY.get("mes_segments") or []:
            if g.get("batch") != b or g.get("lane") != lane or (stream and (g.get("stream") or "") not in ("", stream)):
                continue
            if not (h0 - 0.25 <= float(g.get("t0") or 0) <= h0 + span_s / 3600.0 + 0.25):
                continue
            ga = max(0.0, (float(g.get("t0") or 0) - h0) * 3600.0)
            gb = min(span_s, ((float(g.get("t1") or 0) - h0) * 3600.0) if g.get("t1") is not None else span_s)
            phx.append(dict(nm=g.get("phase"), a=round((lead_s + ga) / tot, 5), b=round((lead_s + max(ga, gb)) / tot, 5)))
        why = {}
        for x in want:
            tg = (x.get("tag") or "").strip()
            if tg and x["key"] not in vals:
                why[tg] = "nodb" if tg not in where else ("slow" if where[tg] in slow else "empty")
        rec = dict(batch=b, lane=lane, stream=stream, step=stp, t0=round(h0 - lead_s / 3600.0, 3), t0_seg=h0,
                   t1=round(h0 + span_s / 3600.0, 3), t1w=round(h0 + (span_s + tail_s) / 3600.0, 3),
                   lead=round(lead_s / tot, 5), tail=round(tail_s / tot, 5), lead_s=lead_s, tail_s=tail_s, n=96,
                   read_at=now_dt.strftime("%Y-%m-%d %H:%M"), live=True, series=vals,
                   meta=[dict(key=x["key"], name=x.get("name") or x["key"], tag=x["tag"], unit=x.get("unit") or "", axis=x.get("axis") or "temp", show=1 if x.get("show") else 0)
                         for x in want if x["key"] in vals],
                   stats={k: TR.phase_stats(v, phx, lo=(mms.get(k) or (None, None))[0], hi=(mms.get(k) or (None, None))[1]) for k, v in vals.items()},
                   **({"miss": why} if why else {}))
        _LIVE_CACHE[key] = (_t.time() + (600 if open_ else 10 * 86400), rec)
        return rec


def trend_answer(b, ln="", sm="", t0=float("nan"), step=""):
    """세부 공정 그래프 한 장의 실측 재료 — /api/trend 가 그대로 내보낸다(검사 _check_graph 도 이 함수를 부른다).
    **수집기 곡선이 없으면(또는 비었으면) 그 자리에서 사내 DB 를 읽는다**(`_trend_live` — 현장 그래프 도구와 같은 방식, 2026-10-28).

    **고르는 규칙은 여기 한 곳에만 둔다** — 화면에도 같은 규칙을 적으면 한쪽만 고쳤을 때 엉뚱한 회차의 곡선이 붙는다.
    맞대는 것: 배치번호 · (있으면) 설비 · (있으면) 호기 · (설비가 없으면) 공정 이름, 그리고 **시작 시각이 가장 가까운 것**
    (같은 배치가 같은 설비를 두 번 거친 재작업을 가른다 — 6시간 넘게 어긋나면 안 준다).
    **구간 칸은 그 설비 한 회차의 것만** 준다 — 설비를 모르고 연 그래프(배치 리포트의 공정 막대)가 그 배치의 다른 설비 구간까지
    받아, 1차정제가 아직 Heat-Up 인데 Pre정제의 초류·본류 칸이 함께 그려졌다(현장 지적). 설비를 끝내 모르면 곡선의 설비 →
    공정 이름의 설비 → 시작이 가장 가까운 설비 하나 순으로 좁힌다.
    **겹친 구간은 다음 구간의 시작에서 끊는다** — 판정이 다시 돌면(재작업·재판정) 같은 이름이 두 번 적혀 띠가 포개진다.
    t0w·t1 = 그림의 왼쪽·오른쪽 끝 시각(앞뒤 여백 포함, 진행 중이면 오른쪽 끝이 '지금'), open = 진행 중 구간이 있다,
    lead = 앞 여백('시작 전')의 비율, post = 뒤 여백의 띠('대기' — 그 배치가 아직 그 설비에 있다 · '이후' — 떠난 뒤, `_hold_end`)."""
    known = set(LANE_STEP.values())
    lanes = ({k for k, v in LANE_STEP.items() if v == step} or None) if (step in known and not ln) else None
    best, bd = None, 6.0
    for r in TREND:
        if r.get("batch") != b:
            continue
        if ln and r.get("lane") and r.get("lane") != ln:
            continue
        if lanes is not None and r.get("lane") and r.get("lane") not in lanes:
            continue
        if sm and r.get("stream") and r.get("stream") != sm:
            continue
        dd = abs(float(r.get("t0_seg") if r.get("t0_seg") is not None else (r.get("t0") or 0)) - t0)   # 구간 시작으로 견준다 — 곡선 t0 는 앞 여백(최대 6시간)만큼 이르다
        if dd < bd:
            bd, best = dd, r
    if best is None or not (best.get("series") or {}):
        _lv = _trend_live(b, ln, sm, t0, step)      # 수집기가 못 읽은 기록 — 그래프를 열 때 사내 DB 에서 바로
        if _lv:
            best = _lv
    if not ln and best and best.get("lane"):
        ln = str(best.get("lane"))             # 설비를 안 받았으면 곡선이 붙은 설비로
    w0 = best.get("t0") if best else t0
    # 오른쪽 끝 = 곡선을 읽은 끝(뒤 여백 포함 `t1w` — 옛 곡선은 구간 끝 `t1`)
    w1 = (best.get("t1w") if best.get("t1w") is not None else best.get("t1")) if best else None
    # 그 곡선 기록이 아직 진행 중인가(끝 시각 없음 — 실적 막대의 open) — 그러면 구간을 거르는 창의 끝은 곡선을 마지막으로 읽은 때가 아니라 지금이다.
    #   곡선이 늦은 회차(지난 곡선 대타)이면 곡선 끝(t1)이 몇 시간 전이라, 그 사이 넘어간 구간('본류 정제' 등)이 빠져 초류에서 멈춘 그래프가 됐다
    _rec_open = False
    if best is not None and best.get("t1") is not None:
        _bs = float(best.get("t0_seg") if best.get("t0_seg") is not None else best.get("t0") or 0)
        _bl = ln or str(best.get("lane") or "")
        for _r in d.get("actual") or []:
            if (_r.get("open") and _excl_base(_r.get("batch")) == _excl_base(b) and (not _bl or _r.get("lane") == _bl)
                    and (not sm or not _r.get("stream") or _r.get("stream") == sm)
                    and float(_r.get("start") or 0) - 0.25 <= _bs <= float(_r.get("end") or 0) + 0.25):
                _rec_open = True
                break
    ph = []
    for g in HISTORY.get("mes_segments") or []:
        if g.get("batch") != b:
            continue
        if ln and g.get("lane") and g.get("lane") != ln:
            continue
        if not ln and lanes is not None and g.get("lane") not in lanes:
            continue
        if sm and g.get("stream") and g.get("stream") != sm:
            continue
        if abs(float(g.get("t0") or 0) - float(w0 or 0)) > 168:   # 다른 회차(일주일 밖)
            continue
        # 곡선이 있으면 **그 기록의 시간 안에서 시작한 구간만** — 같은 이름·같은 설비의 다른 회차(번호가 앞서 바뀐 자리·판정이 다시 돈 자리)의
        #   구간이 일주일 안에 있으면 한 그래프에 구간 이름이 두 벌 섰다(사내 26#39A)
        if best is not None and best.get("t1") is not None:
            _s, _e = float(best.get("t0_seg") if best.get("t0_seg") is not None else best.get("t0") or 0), float(best.get("t1"))
            if _rec_open:
                _e = max(_e, float(today))
            if not (_s - 0.25 <= float(g.get("t0") or 0) <= _e + 0.25):
                continue
        ph.append(g)
    if not ln and len({g.get("lane") for g in ph}) > 1:   # 설비를 끝내 모른다 — 시작이 가장 가까운 설비 하나만
        first = {}
        for g in ph:
            first[g.get("lane")] = min(first.get(g.get("lane"), 9e9), float(g.get("t0") or 0))
        pick = min(first, key=lambda k: abs(first[k] - float(w0 or 0)))
        ph = [g for g in ph if g.get("lane") == pick]
    ph.sort(key=lambda g: float(g.get("t0") or 0))
    # 진행 중 = 열린 구간이 있거나 **그 기록(실적 막대)이 아직 안 끝났다**. 구간만 보면 DMA Degassing 이 닫히고 HfCl4 Warm Aging 이 아직인 동안
    #   (= 바로 HfCl4 투입 중 — 구간 표에 없는 사이 구간) 열린 구간이 없어, 그 시간이 '대기'로 그려졌다. 수집기는 이미 기록의 진행 중(_op)으로 끼운다
    is_open = any(g.get("open") for g in ph) or _rec_open
    seg = []
    for i, g in enumerate(ph):
        s0, e0 = float(g["t0"]), float(g["t1"])
        if i + 1 < len(ph):
            e0 = min(e0, float(ph[i + 1]["t0"]))   # 겹친 구간은 다음 구간의 시작에서 끊는다
        seg.append((g, s0, max(s0, e0)))
    # 사이 구간(HfCl4 투입 — 구간 표에 없다)을 앞뒤 구간 사이에 끼운다. 앞 구간은 끝났는데 뒤 구간이 아직이면 진행 중일 때만 지금까지
    _stp = LANE_STEP.get(ln) if ln else (step if step in known else "")
    if _stp in PROC.GAP_PHASES and seg:
        _end = ((max(float(w1), float(today)) if _rec_open else float(w1)) if (is_open and w1 is not None) else None)
        _orig = {(g.get("phase"), round(s0, 4)): g for g, s0, e0 in seg}
        _gap = {gp: (bf, af) for bf, gp, af in PROC.GAP_PHASES[_stp]}
        seg = [(_orig.get((n, round(a, 4))) or ({"phase": n, "sb": "%s 끝(사이 구간 — 대시보드)" % _gap[n][0], "eb": "%s 시작(사이 구간 — 대시보드)" % _gap[n][1]}
                                                 if n in _gap else {"phase": n}), a, b)
               for n, a, b in PROC.fill_gaps(_stp, [(g.get("phase"), s0, e0) for g, s0, e0 in seg], end=_end)]
    out, a, z, post, lead = [], None, None, [], float((best or {}).get("lead") or 0)
    ser = (best or {}).get("series") or None
    if seg:
        a, z = min(x[1] for x in seg), max(x[2] for x in seg)
        s_first, e_last = a, z
        if w1 is not None:
            a, z = min(a, float(w0)), max(z, float(w1))
        # **곡선은 제 시각에 선다** — 화면은 곡선 점을 그림 창(a~z)에 고르게 편다. 곡선을 읽은 창(w0~w1)보다 구간이 길면(이번 회차에 다시 못 읽어
        #   지난 곡선을 쓴 진행 중 기록 · 곡선을 읽은 뒤 구간이 늘어난 기록) 곡선이 늘어나 구간 경계·마우스 시각과 어긋났다(사내 2026-10-22: "초류가
        #   늘고 있는데 초류 정제가 중간에 끝나고 본류 정제처럼"). 그림 창을 곡선의 칸 간격에 맞춰 잡고, 곡선이 없는 앞뒤는 빈 칸으로 채운다
        _n = max((len(v) for v in (ser or {}).values() if isinstance(v, list)), default=0)
        if _n > 1 and w1 is not None and float(w1) > float(w0):
            _c0, _c1 = float(w0), float(w1)
            _dt = (_c1 - _c0) / (_n - 1)
            _pre, _post = int(round(max(0.0, _c0 - a) / _dt)), int(round(max(0.0, z - _c1) / _dt))
            if _pre or _post:
                ser = {k: ([None] * _pre + list(v) + [None] * _post) if isinstance(v, list) else v for k, v in ser.items()}
            a, z = _c0 - _pre * _dt, _c1 + _post * _dt
        span = max(1e-6, z - a)
        # 경계의 근거 — 대시보드가 정한 경계(Cooling·30℃·시작 신호·사이 구간)만 메모가 있다(sb = 시작 근거 · eb = 끝 근거). 없으면 판정 DB 의 전환 조건이 근거
        out = [dict({"nm": g.get("phase"), "a": round(min(1.0, max(0.0, (s0 - a) / span)), 5), "b": round(min(1.0, max(0.0, (e0 - a) / span)), 5)},
                    **{k: g[k] for k in ("sb", "eb") if g.get(k)}) for g, s0, e0 in seg]
        lead = round((s_first - a) / span, 5) if s_first > a + 0.05 else 0.0
        # 뒤 여백 — 그 배치가 아직 그 설비에 있으면 '대기', 옮겨 간 뒤면 '이후'(간트의 대기 띠와 같은 자: 다음 공정 시작까지 설비에 남는다 — §2-9)
        if not is_open and z > e_last + 0.05:     # 진행 중이면 오른쪽 끝이 지금이라 뒤 여백이 없다
            hold = _hold_end(b, ln, sm, e_last)
            m = z if hold is None else max(e_last, min(hold, z))
            if m > e_last + 0.05:
                post.append({"nm": "대기", "a": round((e_last - a) / span, 5), "b": round((m - a) / span, 5)})
            if z > m + 0.05:
                post.append({"nm": "이후", "a": round((m - a) / span, 5), "b": 1.0})
    elif best is not None:
        a, z = float(w0), (float(w1) if w1 is not None else None)
    meta = list((best or {}).get("meta") or [])
    if meta:
        # 범례 순서와 처음 켜짐은 **지금 태그 표**를 따른다 — 곡선 파일의 meta 는 수집하던 때의 값이라, 표를 고쳐도(현장 옛 범례 순서·
        #   WIH011·PIH035 꺼짐) 다시 가져오기 전까지 안 바뀐다. 표에 없는 계기는 뒤에 그대로 둔다.
        _defs = PROC.merge_series(ST.doc("trend_tags")) or []
        _bst = (best or {}).get("step") or LANE_STEP.get(ln) or ""
        _line = "A" if ln.endswith("_A") else "B" if ln.endswith("_B") else str((best or {}).get("stream") or "")
        _ord = {}
        for _i, _d in enumerate(_defs):
            if _d.get("step") == _bst and (_d.get("line") or "") in (_line, ""):
                _ord.setdefault(_d.get("key"), (_i, 1 if _d.get("show") else 0))
        meta = sorted([dict(m, show=_ord[m.get("key")][1]) if m.get("key") in _ord else dict(m) for m in meta],
                      key=lambda m: _ord.get(m.get("key"), (10 ** 6, 0))[0])
    # 빠진 계기와 그 까닭(수집기가 곡선에 적어 둔 것) — 범례가 흐리게 보인다. 태그 표 순서로, 이름·단위를 붙여서
    miss = []
    _mw = (best or {}).get("miss") or {}
    if _mw:
        _dd = {(_d.get("tag") or "").strip(): _d for _d in (PROC.merge_series(ST.doc("trend_tags")) or [])}
        _seen = {m.get("tag") for m in meta}
        _pos = {t: i for i, t in enumerate(_dd)}
        for tg, why in sorted(_mw.items(), key=lambda kv: _pos.get(kv[0], 10 ** 6)):
            if tg in _seen:
                continue
            _d = _dd.get(tg) or {}
            miss.append({"tag": tg, "name": _d.get("name") or tg, "unit": _d.get("unit") or "", "why": why})
    # **행을 통째로 주지 않는다.** 곡선이 한 계기에서 열 계기로 늘면서 행 안에 `series`(값) · `meta`(계기 정의) ·
    #   `stats`(구간별 집계)가 갈렸다. 통째로 주면 화면이 `r.series.series` 를 뒤져야 하고, 한쪽이 이름을 바꾸면 조용히 빈 그래프가 된다.
    return {
        "series": ser,
        "meta": meta,
        "stats": (best or {}).get("stats") or {},
        "step": (best or {}).get("step") or "",
        "lane": ln or "",
        "phases": out,
        # 앞서 읽은 몫(전체 창의 비율)과 구간 시작 — 화면은 왼쪽 끝을 구간 시작이 아니라 그만큼 앞으로 두고 교대 띠·마우스 시각을 그린다
        "lead": lead,
        "t0_seg": (best or {}).get("t0_seg"),
        # 뒤 여백의 띠 — [{nm: '대기'|'이후', a, b}] (전체 창의 비율). 점수·관리범위에는 안 들어간다
        "post": post,
        # 빠진 계기 [{tag, name, unit, why: nodb|slow|empty}] · 호기를 몰라 호기별 계기를 안 읽은 기록인가
        "miss": miss,
        "guessed": bool((best or {}).get("guessed")),
        # 수집기 곡선이 아니라 지금 사내 DB 에서 읽은 것인가(그래프 머리의 '실측 · 지금 읽음')
        "live": bool((best or {}).get("live")),
        # 그림의 양 끝 시각과 진행 중 여부 — 진행 중 구간의 그림은 카드의 예정 끝이 아니라 **지금**까지다(아직 안 온 구간을 그리지 않는다)
        "t0w": a,
        "t1": z,
        "open": bool(is_open),
    }


def _fill_minmax(rows):
    """공정 데이터 행의 빈 최소·최대를 **곡선(mes.trend)의 구간별 통계**로 채운다.

    수집기(`merge_trend_stats`)가 같은 일을 하지만 그 전에 받아 둔 파일에는 안 들어 있고, 사내에서 "구간별 집계에
    최대·최소가 여전히 안 나온다"는 말이 실제로 나왔다. 서버가 읽을 때 한 번 더 채우면 파일이 언제 것이든 같다.
    집계 평균이 곡선의 최소~최대 밖이면(태그가 다른 계기) 집계 줄에 섞지 않고 `raw` 로 따로 싣는다 — 수집기와 같은 규칙.
    돌려주는 것: 채운 칸 수."""
    if not TREND or not rows:
        return 0
    item_of = {'temp': 'temp', 'top': 'temp_top', 'flow': 'flow', 'reflux': 'flow_rfx', 'press': 'press'}
    idx = {}
    for r in TREND:
        base = _excl_base(r.get("batch"))
        for key, phs in (r.get("stats") or {}).items():
            item = item_of.get(key)
            if not item:
                continue
            for p in phs or []:
                k = (base, str(r.get("stream") or ""), r.get("step"), p.get("phase"), item)
                old = idx.get(k)
                if old is None or (p.get("n") or 0) > (old.get("n") or 0):
                    idx[k] = p
    n = 0
    for row in rows:
        if row.get("have") == "exact" or (row.get("min") is not None and row.get("max") is not None):
            continue
        base, line = _excl_base(row.get("batch")), str(row.get("line") or "")
        k0 = (base, row.get("step"), row.get("phase"), row.get("item"))
        p = idx.get((k0[0], line) + k0[1:])
        if p is None and line:
            p = idx.get((k0[0], "") + k0[1:])
        if p is None and not line:
            p = idx.get((k0[0], "A") + k0[1:]) or idx.get((k0[0], "B") + k0[1:])
        if p is None or p.get("min") is None or p.get("max") is None:
            continue
        a0, lo, hi = row.get("avg"), p["min"], p["max"]
        pad = max(1e-9, (hi - lo) * 0.05)
        if a0 is not None and not (lo - pad <= a0 <= hi + pad):
            row["raw"] = dict(avg=p.get("avg"), sd=p.get("sd"), min=lo, max=hi, n=p.get("n"))
            continue
        row["min"], row["max"] = lo, hi
        if row.get("sd") is None and p.get("sd") is not None:
            row["sd"] = p["sd"]
        if row.get("avg") is None and p.get("avg") is not None:
            row["avg"] = p["avg"]
        row["have"] = SD._have_row(row)
        n += 1
    return n


def _carry_open():
    """진행 중인(아직 안 끝난) 막대의 끝을 **설정된 점유시간**까지 늘린다.

    수집 쪽은 실적 막대를 '지금까지'로 끊어 둔다 — 아직 안 일어난 시간을 실적으로 그릴 수 없기
    때문이고 그것이 맞다. 그런데 그 값만 있으면 시간이 조금 흐른 뒤에는 '이미 끝난 막대'와
    구별이 안 돼, 계획을 다시 짤 때 **진행 중 배치가 이월로 안 잡힌다**: 공정 현황이
    '가동 설비 0대'가 되고, 남은 공정이 계획에 그려지지 않는다.

    그래서 `open` 표시가 있는 막대만 **설정의 공정 점유시간**만큼 끝을 늘린다.
    남은 시간 = 점유시간 − 이미 지난 시간 이고, 그 몫이 오늘 오른쪽에 계획으로 나온다.
    설정을 고치면 이 값이 바로 따라온다 — 수집 쪽에 설계시간을 박아 두면 안 따라온다.
    간트의 실적 막대는 따로 오늘로 자르므로(§실적은 오늘까지만) 늘어난 부분이 실적으로 보이지 않는다.
    """
    # **같은 설비의 다음 기록이 시작되면 거기서 끝난 것이다.** 설비 하나에 배치 둘이 동시에 있을 수 없다.
    #   MES 가 앞 배치의 END_TIME 을 안 찍은 채 다음 배치를 받으면 두 기록이 겹치는데, 앞 기록을 설계
    #   점유시간까지 늘리면 다음 배치 위에 얹혀 그려지고 이월 재생도 그 설비를 두 번 잡는다
    #   (실측: 사내망 9/22 — 35B 의 Pre정제 잔여가 36A 위에 17시간 겹쳐 보였다).
    _by_lane = {}
    for b in d.get("actual", []):
        if b.get("kind") == "maint":
            continue
        _by_lane.setdefault(str(b.get("lane") or ""), []).append(b)
    _next_start = {}                     # open 기록 → 같은 설비에서 그 뒤에 시작하는 첫 기록의 시작 시각
    for _ln, _bl in _by_lane.items():
        _bl.sort(key=lambda x: float(x.get("start") or 0))
        for _i, _b in enumerate(_bl):
            if not _b.get("open"):
                continue
            _s0 = float(_b.get("start") or 0)
            for _o in _bl[_i + 1:]:
                if float(_o.get("start") or 0) > _s0 + 1e-6:
                    _next_start[id(_b)] = float(_o.get("start") or 0)
                    break
    n = 0
    for b in d.get("actual", []):
        if not b.get("open"):
            continue
        lane = str(b.get("lane") or "")
        key = lane_cfg_key(b)
        dur = None
        if key:
            try:
                dur = float(cfg[key])
            except (KeyError, TypeError, ValueError):
                dur = None
        if dur is None:                      # 설정에 없는 설비면 수집이 실어 보낸 설계시간
            dur = float(b.get("des_h") or 0)
        # **끝은 반드시 오늘보다 뒤여야 한다.** 'open' 은 '아직 안 끝났다'는 뜻이고, 그 사실은
        #   설계시간을 넘겼든 아니든 참이다. 설정 점유시간만으로 늘리면 이미 설계보다 오래 돈
        #   배치는 끝이 과거에 남아, 시간이 조금만 흘러도 이월에서 빠진다 — 그게 '가동 설비 0대'와
        #   '남은 공정이 계획에 없음'의 원인이었다. 설계를 넘긴 배치는 '곧 끝난다'로 본다:
        #   언제 끝날지는 알 수 없고, 지연을 지어내는 것보다 낫다.
        want = max(float(b["start"]) + dur, today + OPEN_EPS_H)
        nxt = _next_start.get(id(b))
        if nxt is not None and want > nxt:
            want = nxt
            b["open_cut"] = True          # 다음 배치가 들어와 끝난 것으로 본 기록 — 화면·검사가 안다
            if nxt <= today:              # 다음 배치가 이미 들어왔다 — 이 기록은 진행 중이 아니다
                b["open"] = False
        if want > float(b["end"]):
            b["end"] = want
            n += 1
        elif nxt is not None and float(b["end"]) > nxt:   # 수집이 넣어 둔 '지금+6분'도 다음 기록 앞으로
            b["end"] = nxt
            b["open_cut"] = True
            if nxt <= today:
                b["open"] = False
    return n


def batch_overview():
    """배치별 한 줄 요약 — 총 시간이 얼마나 되는지 보고 이상한 것을 골라내는 화면용.

    뺀 배치는 d 에서 이미 지워져 있으므로 **빼기 전 막대(ACT_ALL)** 로 뺀 것까지 함께 낸다.
    그래야 화면에서 되돌릴 수 있다(뺀 것이 목록에서 사라지면 되살릴 방법이 없다).
    **원본 파일이 아니라 빼기 전 막대다** — 원본은 유지값 규칙(1분 이상 유지된 마지막 값)·정정 전 이름이라, 이름이 바뀐 기록(MES 26#30 → 화면 26#31)을
    목록에서 빼면 '26#30' 열쇠로 저장돼 화면의 26#31 막대가 안 빠졌다. 원래 이름은 '정정 전'(was)으로 함께 보인다.
    줄마다 manual(사람이 뺀 것)을 실어, 화면이 저장할 때 자동 제외를 사람이 뺀 것으로 옮기지 않게 한다."""
    (excl, xsteps), renm, drains = load_excluded(), load_renames(), load_drains()
    merged = merged_into()                   # 파생 배치로 이어진 원배치 — 표에 '→ 26#37+L 로 이어짐'을 단다
    # 자동으로 뺀 것도 함께 낸다 — 화면이 '자동'이라고 밝히고, 필요하면 사람이 푼다.
    #   푼 목록(keeps)이 이미 반영된 값이라, 여기 남은 것이 곧 '지금 자동으로 빠져 있는 것'이다.
    _raw0 = _raw_actual()
    raw = ACT_ALL or _raw0             # 빼기 전 막대(이름이 화면과 같다) — 아직 읽기 전이면 원본
    abat, asteps, awhy = auto_drop(raw)    # 자동 제외도 같은 막대로 — `_apply_excluded` 와 같은 열쇠
    keep_b, keep_s = load_keeps()
    _rules = load_auto_rules()
    lane_lbl = {l.get("id"): l.get("label") for l in (d.get("lanes") or [])}
    _orig = {(r0.get("lane"), round(float(r0.get("start", 0)), 2)): _excl_base(r0.get("batch")) for r0 in _raw0}   # 원본(MES) 이름 — '정정 전'
    by = {}
    for b in raw:
        nm = _excl_base(b.get("batch"))
        if not nm:
            continue
        was = _orig.get((b.get("lane"), round(float(b.get("start", 0)), 2)), nm) if ACT_ALL else nm
        if not ACT_ALL:
            nm = renm.get(nm, nm)      # 원본으로 그릴 때만 — 정정한 번호로 묶어 보여 준다
        r = by.setdefault(nm, {"batch": nm, "s": b["start"], "e": b["end"], "n": 0,
                               "lanes": set(), "was": set(), "steps": [], "blk": []})
        r["blk"].append(b)
        if was != nm:
            r["was"].add(was)
        # 공정마다 따로 보여 주고 따로 뺄 수 있어야 하므로 막대를 그대로 들고 간다
        k = "%s|%s|%s" % (nm, b.get("lane"), round(float(b.get("start", 0)), 2))
        r["steps"].append({"key": k, "lane": b.get("lane"),
                           "label": lane_lbl.get(b.get("lane")) or b.get("lane"),
                           "stream": b.get("stream") or "",
                           "h": round(b["end"] - b["start"], 1),
                           "start_d": _fmt_day(b["start"]), "end_d": _fmt_day(b["end"]),
                           "excluded": k in xsteps or k in asteps,
                           "manual": k in xsteps,          # 사람이 뺀 것 — 화면이 저장할 때 이것만 보낸다(자동 제외는 자동으로 남게)
                           # 자동으로 뺀 것은 **왜** 뺐는지 함께 — '누가 뺐지'를 묻지 않게 한다
                           "auto": awhy.get(k) if k in asteps else None,
                           # 드레인 열쇠는 **시각을 안 넣는다**(빼기 열쇠와 다르다) — 실적을 다시 받으면
                           #   시각이 조금씩 달라지는데 그때마다 표시가 풀리면 손으로 찍은 것이 헛일이 된다.
                           "dkey": _wkey(nm, b.get("lane"), b.get("stream"))})
        r["s"] = min(r["s"], b["start"]); r["e"] = max(r["e"], b["end"])
        r["n"] += 1; r["lanes"].add(b.get("lane"))
    out = []
    for r in by.values():
        # 그 공정 뒤에 얼마나 서 있었나 — 드레인 판단의 근거다. 기준시간을 넘긴 것은 손으로
        #   찍지 않아도 이미 빠진 것으로 세므로, 화면이 '자동'과 '손으로'를 갈라 보여야 한다.
        wmap = {}
        for sp in R.wait_spans_detail(r["blk"]):
            k = _wkey(r["batch"], sp["lane"], sp["stream"])
            wmap[k] = max(wmap.get(k, 0.0), sp["t1"] - sp["t0"])
        for st in r["steps"]:
            wh = wmap.get(st["dkey"])
            st["wait_h"] = round(wh, 1) if wh is not None else None
            st["auto_drain"] = bool(_rules["auto_drain"]) and wh is not None and wh >= _rules["drain_h"]
            st["drained"] = st["dkey"] in drains
        span = r["e"] - r["s"]
        out.append({"batch": r["batch"], "total_h": round(span, 1),
                    "start": round(r["s"], 1), "end": round(r["e"], 1),
                    "start_d": _fmt_day(r["s"]), "end_d": _fmt_day(r["e"]),
                    "bars": r["n"],
                    "kind": yield_of(r["batch"], cfg)[1],
                    "merged": (merged.get(r["batch"]) or {}).get("to"),
                    "was": sorted(r["was"]),
                    "steps": sorted(r["steps"], key=lambda x: x["start_d"]),
                    "n_out": sum(1 for x in r["steps"] if x["excluded"]),
                    "auto": awhy.get(r["batch"]) if r["batch"] in abat else None,
                    "n_drain": sum(1 for x in r["steps"] if x["drained"] or x["auto_drain"]),
                    "excluded": r["batch"] in excl or r["batch"] in abat,
                    "manual": r["batch"] in excl})
    out.sort(key=lambda x: -x["total_h"])
    return {"rows": out, "excluded": sorted(excl), "steps_out": sorted(xsteps),
            "drains": sorted(drains), "drain_h": _rules["drain_h"], "long_h": _rules["long_h"],
            "auto_drain": bool(_rules["auto_drain"]), "auto_drop": bool(_rules["auto_drop"]),
            # 자동으로 빠진 것과, 사람이 되살린 것 — 화면이 둘을 갈라 보여 준다
            "auto_batches": sorted(abat), "auto_steps": sorted(asteps),
            "kept_batches": sorted(keep_b), "kept_steps": sorted(keep_s),
            "doubts": doubt_view()}          # 판단 필요 쌍(겹침 · 같은 번호 두 번)과 지금 상태 — 같은 탭의 '판단 필요'가 그린다


def _fmt_day(h):
    """시각(h) → '9/04 08:00' — 표에서 언제 일인지 바로 읽히게."""
    try:
        t = datetime.datetime.combine(A.START_DATE, datetime.time()) + datetime.timedelta(hours=float(h))
        return "%d/%02d %02d:%02d" % (t.month, t.day, t.hour, t.minute)
    except Exception:
        return ""


def reload_data():
    """plan_actual.json(더미 실적·계획) 및 각 도메인 CSV(재고·캐니스터·품질 등)를 전부 읽어
       전역 변수(d, today, HISTORY 등)에 채워 넣는다. '오늘'을 실제 현재 시각으로 다시 계산하는 것도
       여기서 한다 — 그래서 서버를 오래 켜 둬도 화면의 '현재선'이 실제 시각을 따라간다.
       결과물 HISTORY는 화면이 처음 열릴 때 `/api/history` 한 번으로 통째로 받아가는 데이터 뭉치다."""
    global d, today, cfg, GEN_H, ADOPT_H, CUR, MON0, MON1, CUR_LABEL
    global hist_actual, oct_first, cfg_spec, HISTORY, SITE_TERMS
    # 현장 이름표는 여기서 읽는다 — 파일을 고치고 새로고침하면 바로 반영된다(재기동 없이)
    SITE_TERMS = load_site_names()
    # 예전에 JSON 파일로 흩어져 있던 설정을 저장소로 한 번 옮긴다(이미 옮겼으면 아무 일도 안 한다).
    #   기동 때 해야 한다 — 첫 화면이 뜨기 전에 월 목표·확정 계획이 제자리에 있어야 하기 때문이다.
    ST.migrate()
    try:
        d = json.load(open(SRC, encoding="utf-8"))     # 더미 실적/계획 원본(배치별 시작~끝 시각 등)
    except (FileNotFoundError, json.JSONDecodeError) as e:
        # 이 파일 없이는 아무것도 못 한다 — 트레이스백 대신 복구 방법을 담은 예외를 올린다.
        #   여기서 sys.exit를 부르면 안 된다 — reload_data는 기동 때만 아니라 /api/regen·월 목표 저장
        #   같은 요청 처리 중에도 불린다. 핸들러 스레드에서 SystemExit을 올리면 안내문도 응답도 없이
        #   그 스레드만 조용히 죽는다. 기동 시에는 모듈 마지막 호출부가 이걸 잡아 종료로 바꾼다.
        raise RuntimeError(
            "[오류] %s을(를) 읽을 수 없습니다(%s).\n"
            "  이 파일은 실적·계획 원본이라 없으면 서버가 동작할 수 없습니다.\n"
            "  복구:  python gen_dummy.py  로 다시 생성한 뒤 서버를 재실행하세요." % (SRC, type(e).__name__)) from e
    # 설정을 **먼저** 읽는다 — 자동 제외가 '이 막대가 설계보다 몇 배 긴가'를 재는데,
    #   그 설계시간이 곧 ⚙ 설정의 공정 점유시간이다. 뒤에 읽으면 기본값으로 재게 된다.
    global cfg
    cfg = E.make_config(**load_cfg_override())   # 기본값 위에 사람이 적은 값을 덮는다
    _apply_held_names()                      # 배치번호 = 그 공정 시간 안에서 1분 이상 유지된 마지막 값(원시 태그) — 사람이 정정한 기록은 빼고
    _apply_renames()                         # 번호를 먼저 바로잡고 — 그래야 뺄 때도 바른 이름으로 고른다
    _norm_batch_names(d)                     # 배치번호 표기 통일(대문자) — 그 뒤의 정정·제외·드레인 열쇠가 다 이 표기를 본다
    global DOUBTS
    global ACT_ALL
    ACT_ALL = [dict(b) for b in d.get("actual", [])]   # 빼기 전 막대 — 배치 정리 목록(batch_overview)·빼기 저장이 이 이름·열쇠를 쓴다
    DOUBTS = _doubt_pairs(d.get("actual", []))   # 판단 필요 쌍 — **빼기 전** 막대로(이미 뺀 쪽도 쌍에 남아야 마음을 바꿀 수 있다). 설정 › 배치 정리가 보여 준다
    _apply_excluded()                        # 사람이 뺀 배치를 여기서 한 번에 지운다(아래 모든 계산이 따라온다)
    if d.get("start_date"):                  # 데이터에 시뮬 시작일이 적혀 있으면 그 날짜로 달력(월 경계·라벨)을 세팅
        A.set_calendar(datetime.date.fromisoformat(d["start_date"]), len(d.get("month_labels") or []) or 8)
    # 월별 생산계획 — **저장소 문서가 단일 출처**이고, 열쇠는 날짜("2026-09")다(`month_doc`).
    #   달력을 세운 **뒤에** 읽어야 날짜 열쇠를 이 달력의 달 번호로 풀 수 있다.
    #   plan_actual.json 안의 prod_plan 사본은 더미를 만들 때 박아 둔 값이라 저장분이 있으면 그쪽이 이긴다.
    #   달력 안인데 값이 없는 달은 같은 달의 가장 가까운 해 값이 깔린다(해마다 되풀이).
    _nm = len(d.get("month_labels") or []) or 12
    _sp_idx, _ = month_doc(PROD_PLAN_DOC)
    if _sp_idx:
        d["prod_plan"] = _sp_idx
    # 더미를 만들 때 쓴 목표(gen_prod_plan)는 파일 안의 12칸 그대로다 — 달력이 길면 되풀이해 깐다
    _src = d.get("gen_prod_plan") or {}
    if isinstance(_src, dict) and _src and len(_src) < _nm:
        d["gen_prod_plan"] = {str(_m): _src.get(str(_m), _src.get(str(_m % 12), 0)) for _m in range(_nm)}
    # 달력 밖의 해까지 담긴 원본(날짜 열쇠)도 화면에 준다 — 설정 표가 내년 계획을 미리 적는 자리
    d["plan_docs"] = dict(prod_plan=month_doc(PROD_PLAN_DOC)[1],
                          sales_plan=month_doc(SALES_DOC)[1], sales_actual=month_doc(SOLD_DOC)[1])
    # today = '서버 기동 시각(실시간)' 기준으로 재앵커 — 데이터 생성 시점에 박제된 today_h를 그대로 쓰면
    #   시간이 흘러 빨간 현재선(실시간 Date.now)이 데이터 경계에서 멀어져 '현재선 왼쪽에 점선이월/계획이 보이는'
    #   드리프트가 생김. 실적(d['actual'])은 today_h 이후로도 충분히(≈3개월) 생성돼 있어 today를 올리면 그만큼 실적으로 채워짐.
    #   범위: [생성시점 today_h, 실적데이터 끝]으로 클램프 — 뒤로 가거나(실적 되돌리기) 데이터 없는 미래로 넘어가지 않게.
    _gen_h = float(d["today_h"])     # 더미를 만들던 시점의 '오늘'(시뮬 시작일로부터 몇 시간째)
    _act_cap = max((b["end"] for b in d.get("actual", [])), default=_gen_h)   # 실적 데이터가 존재하는 마지막 시각
    try:                             # 시뮬 시작일부터 '실제 지금'까지 몇 시간 지났는지 계산
        _real_h = (datetime.datetime.now() - datetime.datetime.combine(
            datetime.date.fromisoformat(d["start_date"]), datetime.time())).total_seconds() / 3600.0
    except Exception:                # 날짜 형식이 이상해 계산이 안 되면 더미 생성 시점을 그대로 쓴다
        _real_h = _gen_h
    # 예시 데이터는 실적이 연말까지 미리 있어 '데이터 끝'으로 막아야 한다. **사내 실적은 막지 않는다** —
    #   실적 끝 = 마지막 수집 시각이라, 거기에 묶으면 수집이 하루 늦을 때 계획도 하루 뒤로 서고
    #   화면의 현재선(실시간)과 그만큼 벌어진다(실측 43시간). 오늘은 오늘이고, 실적이 오래됐다는
    #   사실은 머리줄 수집 상태 배지가 말한다(_mes_now_live).
    today = (max(_gen_h, _real_h) if SRC != "plan_actual.json"
             else min(max(_gen_h, _real_h), _act_cap))   # 예시: 뒤로 가지도 데이터 없는 미래로 가지도 않게
    A.NOW_H = today                  # 새 배치 이름의 연도는 이 시각이 든 해(align_metrics.yy)
    # 저장해 둔 ⚙ 설정값을 여기서 바로 반영한다 — 안 하면 화면(cfg_spec)은 저장값을 보여 주는데
    #   계획·집계는 기본값으로 돌아, 같은 화면에서 산출kg이 서로 다른 숫자가 된다
    #   (실측: YIELD_PROD를 300으로 저장했는데 새로고침 직후 계획은 250으로 1790kg, 명시로 넘기면 1940kg).
    _over = load_cfg_override()   # 서버에 저장해 둔 공정 조건 변경분(없으면 빈 사전)
    cfg = E.make_config(**_over)   # 기본값 위에 사람이 적은 값을 덮는다
    # 진행 중인 막대의 끝을 **설정의 점유시간**까지 늘린다 — 설정을 읽은 **뒤**여야 한다.
    #   이걸 해야 계획이 진행 중 배치를 이어받고(남은 시간이 오늘 오른쪽에 그려진다),
    #   공정 현황이 '지금 무엇이 돌고 있나'를 답할 수 있다.
    _merged_cut()                            # 파생 배치(37+L)로 이어진 원배치의 open 기록은 파생이 시작한 시각에서 끊는다.
    #   **_carry_open 보다 먼저** — 뒤에 두면 늘어난 끝(설계 점유시간·오늘 뒤)이 파생 시작을 하루 넘게 지나 '이어짐' 판정이 깨지고,
    #   open 표시도 이미 걷혀 끊을 기록을 못 찾는다(실측: 사내 실적의 open 2차정제 + 37+L).
    _carry_open()
    # 탱크 실측을 **여기서** 만든다. 아래 HISTORY 조립 도중에 잔량을 쓰는 자리가 있어,
    #   HISTORY 에 넣을 때 만들면 그 값이 한 박자 늦는다(첫 기동에는 아예 없다).
    global TANKS
    TANKS = _tank_view(d.get("mes") if isinstance(d.get("mes"), dict) else None)
    GEN_H = _gen_h
    ADOPT_H = d.get("adopt_h") or A.MS[d.get("adopt_m", 4)]
    d.setdefault("adopt_h", ADOPT_H)
    CUR = A.month_index(today)          # '오늘'이 몇 번째 달인지(0=1월)
    if CUR is None:                     # 달력 범위를 벗어난 경우(데이터 끝을 넘어감) → 마지막 달로 간주
        CUR = len(A.MS) - 2
    MON0, MON1 = A.MS[CUR], A.MS[CUR + 1]   # 이번 달의 시작·끝 시각
    CUR_LABEL = A.MONTH_LABEL[CUR]          # '7월' 같은 표시용 이름
    hist_actual = [b for b in d["actual"] if b["start"] < today]   # 이미 시작한 설비 점유 기록 = 화면의 '실적' 막대
    # 현재 진행 중(오늘 걸친) 배치 = 합성 시작됨 → 수정불가. 남은 공정(오늘 이후 블록)을 '확정 이월'로 분리(충진까지 고정)
    _crossing = {b["batch"] for b in d["actual"] if b["start"] < today <= b["end"]}
    carry_fixed = [b for b in d["actual"] if b["batch"] in _crossing and b["start"] >= today]
    oct_first = sum(yield_of(b["batch"], cfg)[0] for b in d["actual"]
                    if b["lane"] == "FILL" and MON0 <= b["end"] < MON1 and b["end"] < today)
    # 현재값은 **계획이 실제로 쓰는 값**(cfg)이다.
    cfg_spec = [dict(key=k, label=l, unit=u, group=g, val=cfg.get(k, E.DEFAULT[k]),
                     dflt=E.DEFAULT[k]) for k, l, u, g in EDIT_CFG]
    # 제품B탱크 시작 잔량은 **적는 값이 아니라 설비가 잰 값**(T-H055 무게)이다 — 읽기 전용 행으로 보인다.
    #   실측이 없으면(예시 데이터·태그 미수집) 실적으로 이어 센 값이고, 어느 쪽인지 함께 말한다.
    _tm = _tank_meas()
    _tv = TANKS.get("byp") if isinstance(TANKS, dict) else None
    cfg_spec.append(dict(key="TANK_NOW", label="제품B탱크 시작 잔량", unit="kg", group="제품B(부산물 재활용)", ro=True,
                         val=round(float(_tm if _tm is not None else (tank_at(today) or 0)), 1),
                         note=("실측 T-H055 무게" + (" · " + str(_tv.get("at")) if _tv and _tv.get("at") else "")) if _tm is not None
                              else "실측 없음 — 실적으로 이어 계산한 값(T-H055 무게가 오면 그 값이 이깁니다)"))
    _global_drop(); _mcmp_cache.clear()   # 데이터가 바뀌었으므로 이전에 계산해 둔 시뮬 결과(캐시)는 전부 버린다
    _expire_stale_state()                    # 다른 세계의 저장물을 먼저 치워야 아래 HISTORY가 안 담는다
    # 수동 파일을 정리 결과로 되쓴다 — 읽기가 매번 거르긴 하지만(지나간 행·이월과 이름 겹침),
    #   파일에 그대로 쌓이면 손으로 열어 본 사람이 낡은 행을 실재로 오해하고, 오래 두면
    #   '왜 있는데 화면엔 없지'가 된다. 신원이 아직 없는 옛 형식도 이때 새 형식으로 넘어온다.
    _mrows = [m for m in _manual_load() if m.get("kind") in ("merge", "rename") or m["t"] > today]
    ST.put_doc(MANUAL_DOC, {"data_id": _data_id(), "rows": _mrows})
    HISTORY = dict(lanes=d["lanes"], today_h=today, adopt_h=ADOPT_H, dash=build_dashboard_data(),
                   start_date=d.get("start_date") or A.START_DATE.isoformat(),
                   month_labels=A.MONTH_LABEL, ms=A.MS, cur_month=CUR, cur_label=CUR_LABEL,
                   # 그리기용 달력 — 집계용(ms)보다 한 달 길다. 12월 중순에 착수한 배치는 이듬해
                   #   1월에 끝나는데, 간트를 12월 말에서 자르면 그 구간이 통째로 안 보인다.
                   #   (월별 표·KPI는 그대로 ms(12월까지)로 집계한다 — 이듬해 몫은 올해에 안 센다.)
                   ms_draw=list(A.MS) + [A.plan_end()],
                   # 실적에서 발생한 대기 구간 — 계획(생산계획 탭)과 같은 방식으로 화면에 표시한다.
                   #   실적은 오늘까지만 쓰므로(§실적은 오늘까지다) 아직 안 온 날의 대기는 안 나온다.
                   act_waits=_act_waits(),
                   # 월 성적표가 쓰는 달별 원값 — 연도별로 파일에 쌓아 둔다(해가 바뀌어도 지난해와 비교)
                   score_hist=_score_hist_merge(_month_scores()),
                   # 월별 총 대기(WIP) 기록 — 생산계획 탭의 표. 월초 계획값은 /api/wip_hist?plan=1 이 뒤에 채운다(시뮬이라 느리다)
                   wip_hist=_wip_hist_build(),
                   # 배치 이름 접두 연도(`26`) — 화면 문구가 이걸 따른다. 연도를 박아 두면
                   #   해가 바뀌었을 때 간트·분석 화면이 지난해 번호를 보여 준다.
                   byy='%02d' % A.yy(),
                   hist_actual=hist_actual, carry_fixed=carry_fixed,
                   cfg_spec=cfg_spec, prod_plan=d.get("prod_plan", {}),
                   # 부산물 탱크 — 지금 잔량과 제품B 발동 문턱. 공정 현황의 '설비3' 카드가 LT·kg 로 보여 준다
                   tank_now_kg=round(float(_tank_meas() if _tank_meas() is not None else (tank_at(today) or 0)), 1),
                   tank_src=_tank_src(),        # meas=설비 실측 · tail=후류 합산 · avg=평균 추정
                   b_trigger=float(cfg.get("B_TRIGGER", E.DEFAULT["B_TRIGGER"])),
                   sales_plan=load_sales_plan(), sales_actual=load_sales_actual(),
                   prod_daily=daily_view(), yield_targets=load_yield_target(),
                   yield_target_dflt=YLD_DFLT,
                   product_flow=build_product_flow()["rows"], saved_plan=_plan_drop_stale(_saved_plan_load()))
    # 멀티이어 대시보드 — 현재연도=라이브, 과거 3개연도=완결 더미. dash_by_year[str(year)]
    # 라이브 연도는 **오늘이 든 해**다 — 달력 시작 해가 아니다.
    #   달력이 여러 해에 걸치면(실데이터를 재작년부터 담는 경우) 시작 해를 올해로 삼아
    #   그 해 대시보드를 만들게 되는데, 거기엔 이번 달이 없어 달성률이 통째로 빈다.
    _cur_year = A.START_DATE.year + CUR // 12
    _live = HISTORY["dash"]
    # **달력이 담고 있는 해는 전부 만든다 — 실제 기록으로.** 실적이 두 해에 걸쳐 있는데 연도
    #   목록에 올해만 뜨면, 있는 기록을 화면에서 꺼내 볼 길이 없다. 지난 해는 그 해 마지막 달을
    #   기준으로 만들면 그 해가 통째로 지나간 달이 되어 실적이 그대로 집계된다(지어내지 않는다).
    HISTORY["dash_by_year"] = {}
    for _yy in sorted({A.START_DATE.year + _m // 12 for _m in range(len(A.MONTH_LABEL))}):
        if _yy == _cur_year:
            HISTORY["dash_by_year"][str(_yy)] = _live
            continue
        _ylast = min((_yy - A.START_DATE.year) * 12 + 11, len(A.MONTH_LABEL) - 1)
        HISTORY["dash_by_year"][str(_yy)] = build_dashboard_data(_ylast)
    # 지난 해는 완결된 **예시**로 채워 둔다 — 시연에서 '작년과 견주기'를 보여 주려는 것이다.
    #   두 가지를 지킨다:
    #   ① 달력이 이미 담고 있는 해는 안 만든다 — 실적이 있는 해를 지어낸 값으로 덮게 된다.
    #   ② **사내 실적을 보는 중에는 아예 안 만든다** — 없는 해가 연도 목록에 떠서, 고르면
    #      지어낸 숫자가 실적인 양 나온다(실제로 2024·2023 이 그렇게 떠 있었다).
    _real_from = A.START_DATE.year
    if SRC == "plan_actual.json":
        for _yy in (_cur_year - 1, _cur_year - 2, _cur_year - 3):
            if _yy < _real_from:
                HISTORY["dash_by_year"][str(_yy)] = build_year_dashboard(_yy)
    HISTORY["years"] = sorted((int(y) for y in HISTORY["dash_by_year"]), reverse=True)
    HISTORY["wh"] = WH.build(d, today)
    _today_date = A.START_DATE + datetime.timedelta(days=today / 24.0)   # date + 정수일(현재월의 오늘)
    HISTORY["work_permits"] = WP.load(_today_date)             # 안전작업허가(CSV) — 더보기 검색은 전체 기준
    HISTORY["staff"] = STAFF.load()                            # 근무 인원 명부(CSV)
    # 교대조는 **날짜 계산 규칙**이라 실적이 없어도 성립한다 — 날짜별로 펼쳐 보내지 않고
    #   규칙만 넘겨 화면이 달력을 넘길 때마다 자기가 계산하게 한다.
    HISTORY["shift"] = SHIFT.spec()
    # 실적이 예시(더미)인지 — 화면이 '예시 데이터 재생성' 단추를 보일지 정한다.
    #   MES 실적을 보는 중에는 다시 만들 것이 없고, 눌러도 서버가 막는다(안 보이는 편이 낫다).
    HISTORY["dummy_src"] = (SRC == "plan_actual.json")
    HISTORY["process_spec"] = PROC.build()                     # 공정 조건(스텝별 시간·온도·유량) — 세부공정 그래프 근거(CSV)
    # 공정 데이터 — 실제로 그 공정을 지난 (배치, 공정) 조합만 만든다.
    #   안 지난 공정까지 만들면 화면에 '측정된 적 없는 값'이 실측처럼 늘어선다.
    # 사내 집계 표가 실려 왔으면 **그것을 본다.** 없으면 지금까지처럼 구간 정의에서 만든 값을
    #   쓴다 — 어느 쪽인지는 화면이 밝힌다(`step_data.real`).
    mes = d.get("mes") if isinstance(d.get("mes"), dict) else None
    SD.set_loader((lambda: mes.get("step_rows") or []) if (mes and mes.get("step_rows")) else None)
    HISTORY["step_data"] = SD.build(_stepdata_pairs())
    if _hidden("stepdata"):
        HISTORY["step_data"]["rows"] = []                 # 사내 집계가 없으면 예시 값을 만들지 않는다
    if mes:
        # 구간별 무게수지·투입 중량은 지표 표와 단위가 달라(구간이 아니라 배치×단계) 따로 싣는다
        HISTORY["step_data"]["purify_weight"] = mes.get("purify_weight") or []
        HISTORY["step_data"]["feed_weight"] = mes.get("feed_weight") or []
    # 수집 서비스 상태·탱크 현재값·구간 이력 — 실데이터 모드에서만 있다.
    #   최신성은 행 생성 시각이 아니라 수집 서비스가 찍는 하트비트로 판단한다.
    HISTORY["mes"] = ({k: mes.get(k) for k in ("now", "values", "routes", "tables",
                                               "caveats", "pulled_at")}
                      if mes else None)
    HISTORY["mes_segments"] = (mes.get("segments") or []) if mes else []
    # 배치 기록(초류 리턴·추가 CAN·Flushing·CpH 투입·충진) — 적힌 시각에 그 설비를 쓰던 배치에 붙인 것(수집기 batch_entries). 배치 리포트가 그린다
    HISTORY["batch_entries"] = _apply_entry_fix((mes.get("entries") or []) if mes else [])
    HISTORY["entry_kinds"] = PROC.ENTRY_KINDS
    HISTORY["user_changes"] = _user_changes()
    # 배치 리포트의 '투입 원재료'가 **창고 탭에 적힌 그 Lot**을 그대로 보여 주게 한다.
    #   예전에는 리포트가 배치번호로 Lot 을 지어내서, 같은 배치인데 두 화면의 Lot·제조사가
    #   서로 달랐다 — 추적에 쓰라고 만든 화면이 추적을 못 하게 만드는 셈이었다.
    #   납작한 줄로 내린다(화면이 배치·라인으로 다시 묶는다).
    #   `st` = 그 원재료를 넣는 공정 — 이름과 함께 현장 이름·마스킹으로 바뀌어 나가므로(`_send`) 화면이 이름으로 공정을 되찾지 않아도 된다
    #   (현장 이름 'CpH' 는 화면의 가명 표에 없어 배치 리포트에서 1차합성 줄로 떨어졌다)
    _MAT_STEP = {"RB-20": "1차합성", "AD-30": "1차합성", "MX-40": "1차합성", "CV-10": "2차합성", "SV-90": "공통(용매)"}
    try:
        _bom = []
        for _r in (BOM.build().get("rows") or []):
            for _m, _ls in (_r.get("materials") or {}).items():
                for _l in _ls:
                    _bom.append({"b": _r.get("batchNo"), "m": _m, "st": _MAT_STEP.get(_m, ""), "lot": _l.get("lot"),
                                 "kg": _l.get("kg"), "maker": _l.get("maker"),
                                 "at": _l.get("at")})
        HISTORY["bom_rows"] = _bom
    except Exception:
        HISTORY["bom_rows"] = []
    # 원시 트렌드(온도·유량 곡선)는 **여기 안 싣는다.** 곡선 하나가 1.3KB 인데 배치마다·설비마다
    #   있어 몇백 KB가 되고, 실데이터 모드는 이 응답을 5분마다 다시 받는다. 정작 쓰이는 때는
    #   사람이 그래프 팝업을 열었을 때뿐이라, 그때 `/api/trend` 로 한 개만 가져간다.
    global TREND
    TREND = (mes.get("trend") or []) if mes else []
    # 공정 데이터의 빈 최소·최대를 곡선 통계로 채운다(수집기가 안 채운 파일이어도) — 채웠으면 지표 안내표도 다시 낸다
    try:
        _sdd = HISTORY.get("step_data") or {}
        if _fill_minmax(_sdd.get("rows") or []):
            _sdd["items"] = [dict(key=k, name=nm, unit=u,
                                  have_synth=SD.HAVE_LABEL[SD._have_of(_sdd["rows"], k, 'synth')],
                                  have_purify=SD.HAVE_LABEL[SD._have_of(_sdd["rows"], k, 'purify')])
                             for k, nm, u, _h in SD.ITEMS]
            _sdd["note"] = SD.note_for(_sdd["rows"])   # 안내문도 채운 뒤의 행으로 — 채우기 전 글은 '최대·최소가 한 칸도 없다'고 한다
    except Exception:
        pass
    HISTORY["live"] = _live_values()      # 공정 현황 카드의 '지금 값' — 진행 중 구간 곡선의 끝값(정제기 무게·LT·온도·압력)
    HISTORY["tanks"] = TANKS
    # 화면이 '이 숫자는 예시'라고 말할 수 있게 — 판정은 서버가 한다(화면이 추측하면 갈라진다)
    HISTORY["real_src"] = _real_sources()
    # 지금 걸려 있는 조건을 한자리에 — 설정 > 기타 가 이 글을 그대로 보여 준다
    try:
        HISTORY["rules"] = rules_doc()
        HISTORY["held_names"] = HELD_NAMES
    except Exception as _e:
        HISTORY["rules"] = [{"title": "조건 목록을 만들지 못했습니다", "desc": str(_e), "rows": []}]
    # 배치번호 추천 — 번호를 잃은 기록에 '마지막으로 적힌 값'을 알려 준다(배치 정리에서 쓴다)
    _mv = d.get("mes") if isinstance(d.get("mes"), dict) else None
    HISTORY["batch_vote"] = (_mv or {}).get("batch_vote") or []
    # 방금 읽은 파일의 시각을 기준으로 삼는다 — 안 하면 다음 요청이 '바뀌었다'고 보고 또 읽는다
    global _src_mtime
    _src_mtime = _src_stamp()
    HISTORY["product_stock"] = product_stock_view()            # 제품(완제품) 재고 — 예시는 CSV, 실데이터는 설정에서 계산
    HISTORY["drains"] = sorted(load_drains())                  # 드레인 — 배치 리포트가 '여기서 끝'을 말하는 근거
    HISTORY["drain_why"] = load_drain_why()                     # 그 사유(블렌딩·드레인) — 간트의 계획 막대 편집이 적는다
    HISTORY["merged_into"] = {k: v["to"] for k, v in merged_into().items()}   # 파생 배치로 이어진 원배치 — 리포트·배치 정리가 '○○로 이어짐'을 말한다
    HISTORY["plan_docs"] = d.get("plan_docs") or {}            # 월별 계획 원본(날짜 열쇠) — 설정 표가 내년 계획을 적는 자리
    # 데이터 분석의 넓은 표 — 위에서 다 만든 자료(실적·대기·구간 집계·무게수지·투입량·투입 기록·품질·수입검사·생산량)로 배치당 한 줄.
    #   자료를 다시 읽을 때마다 새로 만든다(품질 엑셀·생산량을 올리면 reload_data 가 돌아 따라온다).
    _build_wide()
    # 화면이 감춘 자리를 안다 — '예시 데이터' 대신 '연동 전'을 달고, 화면에서 만드는 예시(메모 첫 글·날씨·예시 곡선)도 그리지 않는다
    HISTORY["hide_demo"] = EMPTY
    #   예시로 메우던 자리만 센다 — 생산량·수율(충진 표 없음)은 사람이 적은 값이고, 공정 실적·탱크는 비면 빈 대로 보인다
    HISTORY["hidden"] = [k for k in ("quality", "iqc", "warehouse", "canister", "permit", "analysis", "stepdata", "trend", "memo") if _hidden(k)]
    if EMPTY:
        # 아직 원천이 없는 자리는 **비워서 보여 준다** — 예시값을 남기면 무엇을 더 받아야 하는지 안 보인다.
        if SRC == "plan_actual.json":                     # 예시 원본의 판매·성적·제품 흐름은 예시 씨앗이다(사내 실적은 사람이 적은 값·실적에서 낸 값)
            for _k in ("sales_plan", "sales_actual", "score_hist"):
                HISTORY[_k] = [] if isinstance(HISTORY.get(_k), list) else {}
            HISTORY["product_flow"] = []
        if _hidden("permit"):
            HISTORY["work_permits"] = []                  # 안전작업허가 — 아직 원천 없음
        if _hidden("staff"):
            HISTORY["staff"] = {}                         # 인원 명부 — 아직 원천 없음(교대조 근무표는 규칙이라 남긴다)
        if _hidden("warehouse"):
            # 원재료 재고·입고 예측·결품 경보는 예시다 — 비운다(배치별 원재료 투입은 따로다: /api/bom)
            _wh = HISTORY.get("wh") or {}
            for _mk in ("materials", "proj"):
                if isinstance(_wh.get(_mk), (list, dict)):
                    _wh[_mk] = [] if isinstance(_wh.get(_mk), list) else {}
            _wh["alerts"], _wh["low_count"], _wh["mat_count"] = [], 0, 0
            HISTORY["wh"] = _wh
        # **지어낸 과거 연도만** 뺀다 — 달력이 실제로 담고 있는 해는 기록이 있으므로 남긴다.
        #   (지어낸 해는 위에서 예시 모드일 때만 만든다.)
        _keep = {str(A.START_DATE.year + _m // 12) for _m in range(len(A.MONTH_LABEL))}
        HISTORY["dash_by_year"] = {k: v for k, v in HISTORY["dash_by_year"].items() if k in _keep}
        HISTORY["years"] = sorted((int(y) for y in HISTORY["dash_by_year"]), reverse=True)


# ════════ [8] 데이터 분석 리포트 저장 ════════
#   DB 이관용 폴더(analysis_reports/)에 JSON(전체) + index.csv(요약) 로 남긴다.
#   데이터분석 탭에서 "리포트 저장" 버튼을 누르면 `/api/analysis/save`가 아래 함수를 호출한다.
REPORT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "analysis_reports")


def _save_analysis_report(payload):
    """데이터분석 탭의 분석 결과 화면 하나를 파일로 영구 저장한다(제목·요약·전체 결과 JSON +
       index.csv 한 줄 추가). → 나중에 '저장된 리포트' 목록에서 다시 열어볼 수 있게."""
    os.makedirs(REPORT_DIR, exist_ok=True)     # 저장 폴더가 없으면 만든다(이미 있으면 그대로 사용)
    kind = str(payload.get("kind") or "report")   # kind = 어떤 분석인지(파일명 앞부분에 붙음)
    title = re.sub(r'[^0-9A-Za-z가-힣_#\-]', '', str(payload.get("title") or "report"))[:40] or "report"
    ts = datetime.datetime.now()
    fname = f"{kind}_{title}_{ts.strftime('%Y%m%d_%H%M%S')}.json"
    rec = {"saved_at": ts.strftime("%Y-%m-%d %H:%M:%S"), "kind": kind, "title": payload.get("title"),
           "summary": payload.get("summary", ""), "result": payload.get("result")}
    safe_io.write_json(os.path.join(REPORT_DIR, fname), rec, indent=2)   # 분석 결과 전체를 JSON 파일로 저장
    idx = os.path.join(REPORT_DIR, "index.csv")   # 목록용 요약 표(엑셀로 열어볼 수 있게)
    new = not os.path.exists(idx)                 # 목록 파일이 아직 없으면 이번에 새로 만드는 것
    esc = lambda s: '"' + str(s if s is not None else "").replace('"', '""') + '"'   # CSV에 안전하게 넣도록 따옴표 처리
    with open(idx, "a", encoding="utf-8-sig") as f:   # 기존 목록 끝에 한 줄 덧붙이기(append)
        if new:                                   # 파일을 처음 만드는 경우엔 맨 위에 제목 줄부터 쓴다
            f.write("저장시각,종류,대상,요약,파일\n")
        f.write(",".join(esc(x) for x in [rec["saved_at"], kind, rec["title"], rec["summary"], fname]) + "\n")
    n = len([x for x in os.listdir(REPORT_DIR) if x.endswith(".json")])   # 지금까지 저장된 리포트 개수
    return {"ok": True, "file": fname, "dir": "analysis_reports", "count": n}


MANUAL_DOC = "manual_plan"
SAVED_PLAN_DOC = "saved_plan"


def _actual_kg_month(m):
    """그 달의 실적 생산량(kg). actual_monthly 는 더미를 만들 때 낸 월별 집계 — 값이 숫자면 그대로,
       {kg|actual|prod} 사전이면 그 칸을 읽는다. 없으면 0."""
    am = d.get("actual_monthly") or {}
    v = am.get(str(m), am.get(m)) if isinstance(am, dict) else (am[m] if isinstance(am, (list, tuple)) and m < len(am) else 0)
    if isinstance(v, dict):
        v = v.get("kg", v.get("actual", v.get("prod", 0)))
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def _data_id():
    """지금 로드된 더미 데이터 세계의 신원 — (시드 : 생성 시각). 재생성하면 반드시 바뀐다
       (같은 시드로 다시 만들어도 생성 시각이 분 단위라 다른 세계다)."""
    # gen_id = 재생성(/api/regen·gen_dummy.py) 때만 새로 찍힌다. 월 목표 저장(/api/sales)은 같은 세계를 유지하므로
    #   today_h 로 재면 저장할 때마다 '다른 세계'가 되어 확정 계획·수동 배치가 .old 로 밀려났다.
    return "%s:%s" % (d.get("seed"), d.get("gen_id") or d.get("today_h"))


def _expire_stale_state():
    """확정 계획·수동 배치 저장물이 **다른 데이터 세계**에서 만든 것이면 .old로 보관하고 치운다.
       재생성을 하면 배치 이름·시각이 전부 새로 배정되는데, 옛 저장물은 그 이름·시각으로 새 세계를
       가리킨다 — 확정 계획의 막대가 새 실적과 겹쳐 그려지고, 수동 핀이 엉뚱한 배치를 고정한다.
       낡음 판정(_plan_drop_stale)은 같은 세계 안에서 시간이 흐른 경우를 거르는 것이라 이걸 못 잡는다
       (재생성 후에는 이름이 우연히 같은 '다른 배치'와 비교된다). 신원이 찍히기 전에 저장된 파일은
       판별할 근거가 없으므로 그대로 둔다 — 같은 세계 안의 보호 장치들이 처리한다.
       지우지 않고 .old로 두는 이유: 실수로 재생성한 사람이 방금 만든 계획을 되찾을 길을 남긴다."""
    cur = _data_id()
    for name in (SAVED_PLAN_DOC, MANUAL_DOC):
        v = ST.doc(name)
        sid = v.get("data_id") if isinstance(v, dict) else None
        if sid is not None and sid != cur:
            with ST.tx():
                ST.put_doc(name + ".old", v)   # 지우지 않고 옆에 둔다 — 되찾을 길을 남긴다
                ST.del_doc(name)


def _saved_plan_load():
    """사용자가 '저장'으로 확정한 계획(간트 블록·월별 KPI·Event 목록). 없으면 None.
       확정 계획은 서버가 꺼져도 남아야 한다 — 메모리에만 두면 새로고침 한 번에 날아가,
       Event까지 넣어 다듬은 계획이 통째로 사라진다."""
    return ST.doc(SAVED_PLAN_DOC)


def _blk_stream(b):
    """그 블록이 A라인·B라인 중 어디를 지나는지. 합류 뒤(1~3차정제·충진)는 ''(라인 구분 없음).
       viz.js의 streamSuffix와 같은 규칙 — 설비 이름이 R1_A/R2_B면 거기서, 공용 설비(필터·용매제거·
       Pre정제)는 엔진이 기록한 b['stream']에서 뽑는다."""
    m = re.match(r'^R[12]_(A|B)$', str(b.get('lane') or ''))
    return m.group(1) if m else str(b.get('stream') or '')


_STEP_ORD = {'R1': 0, 'R2': 1, 'FILTER': 2, 'DRYER': 3, 'PRE': 4}    # 라인 안 순서
_MERGE_ORD = {'D1': 5, 'D2': 6, 'D3': 7, 'FILL': 8}                  # 합류 뒤 순서


def _batch_coherent(bl):
    """실적과 계획을 한 줄에 이어 붙인 배치 하나가 **물리적으로 말이 되나**.
       보는 것 셋 — A·B 착수 간격이 정상 범위인가 · 라인 안 공정 순서가 뒤집히지 않았나 ·
       합류 뒤 순서가 뒤집히지 않았나. 설비 겹침 검사로는 이 부류가 안 잡힌다(서로 다른 설비라
       겹치지 않는다). 착수한 배치의 계획을 남길지 버릴지는 이 판정으로 정한다."""
    st = {}
    for b in bl:
        ln = str(b.get('lane') or '')
        base = ln.split('_')[0] if ln.startswith('R') else ln
        k = (base, _blk_stream(b))
        v = float(b.get('start') or 0.0)
        st[k] = v if k not in st else min(st[k], v)
    a1, b1 = st.get(('R1', 'A')), st.get(('R1', 'B'))
    # A·B는 ab_gap(기본 48h) 안팎으로 붙어 돈다. 크게 벌어졌으면 한쪽이 낡은 그림이다.
    if a1 is not None and b1 is not None and not (12.0 <= abs(b1 - a1) <= 120.0):
        return False
    for sm in ('A', 'B'):
        sq = sorted((_STEP_ORD[k[0]], v) for k, v in st.items() if k[0] in _STEP_ORD and k[1] == sm)
        for i in range(1, len(sq)):
            if sq[i][1] < sq[i - 1][1] - 1e-6:
                return False
    sq = sorted((_MERGE_ORD[k[0]], v) for k, v in st.items() if k[0] in _MERGE_ORD)
    for i in range(1, len(sq)):
        if sq[i][1] < sq[i - 1][1] - 1e-6:
            return False
    # 합류는 두 라인이 다 끝난 뒤다 — 1차정제가 Pre정제보다 먼저 시작할 수 없다
    d1 = st.get(('D1', ''))
    if d1 is not None:
        for sm in ('A', 'B'):
            pr = st.get(('PRE', sm))
            if pr is not None and d1 < pr - 1e-6:
                return False
    return True


# ════════ 마스킹 — 사외 공유·시연용 일반 명칭 ════════
# 공정 단계·설비·원재료·정제 컷 이름은 사외에 나가면 안 된다. 시연이나 캡처 때마다 사람이
#   가리는 것은 반드시 한 군데를 빠뜨리므로, **서버가 내보내는 모든 응답을 한 자리에서** 바꾼다.
#   화면 쪽 고정 이름표(설비명·세부 스텝 등)도 같은 표를 받아 같은 규칙으로 바꾼다 — 표가 둘이면
#   한쪽만 고쳤을 때 화면에서 두 이름이 섞인다.
MASK_DOC = "mask_on"
MASK_TERMS = [
    # 긴 것을 먼저 — '충진'을 먼저 바꾸면 '충진동'이 '공정9동'이 된다
    ("충진동", "포장동"),
    ("R-H021A", "EQ-101A"), ("R-H021B", "EQ-101B"), ("R-H041A", "EQ-102A"), ("R-H041B", "EQ-102B"),
    ("F-H031", "EQ-103"), ("T-H051", "EQ-104"), ("T-H056", "EQ-105"),
    ("T-H061", "EQ-106"), ("T-H063", "EQ-106"), ("T-H071", "EQ-107"), ("T-H073", "EQ-107"),
    ("T-H081", "EQ-108"), ("T-H083", "EQ-108"), ("T-H091", "EQ-109"), ("FILL-01", "EQ-109"),
    ("반응기1", "설비1"), ("반응기2", "설비2"),
    ("FP 합성", "공정1·2"),
    ("1차합성", "공정1"), ("2차합성", "공정2"),
    ("Pre 정제", "공정5"), ("Pre정제", "공정5"), ("Pre.정제", "공정5"),
    ("1차 정제", "공정6"), ("1차정제", "공정6"),
    ("2차 정제", "공정7"), ("2차정제", "공정7"),
    ("3차 정제", "공정8"), ("3차정제", "공정8"),
    ("용매제거", "공정4"), ("용제제거", "공정4"), ("필터", "공정3"), ("Filter", "공정3"),
    # '합성'은 **이름표(뒤에 공백)만** 가린다 — '합성_수율' 같은 컬럼 키까지 바뀌면
    #   화면이 그 키를 그대로 되돌려 보낼 때 서버가 못 알아본다(영향 변수 분석이 깨진다).
    ('"합성"', '"공정1·2"'),   # JSON 토큰으로 홀로 나가는 스텝 이름표(분석 탭 steps[].label) — 뒤에 공백이 없어 아래 규칙에 안 걸린다
    ("합성 공정", "공정1·2 조건"), ("합성 품질", "공정1·2 품질"), ("합성 ", "공정1·2 "),
    ("충진", "공정9"),
    ("SV-90", "원료A"), ("RB-20", "원료B"), ("AD-30", "원료C"), ("MX-40", "원료D"), ("CV-10", "원료E"),
    # 구간 정의가 연동 문서의 실제 이름을 쓰므로 화학명도 같은 자리로 가린다.
    #   **긴 것을 먼저** — "CpHf"(제품)를 뒤에 두면 "CpH"가 먼저 걸려 "원료Ef"가 된다.
    # 품질 시트의 분석 항목(pqc.NMR_NAME·KEY) — 화학명이라 같이 가린다. CpHf·DMA·Butoxy 보다 **먼저**(긴 이름이 먼저 걸리게)
    ("ButoxyCpHf", "성분B"), ("Ethylene amine", "성분E"), ("TDMAHf", "성분D"), ("Cp2Hf", "성분C"),
    ("CpHf", "FP"), ("HfCl4", "원료D"), ("n-BuLi", "원료B"), ("N-BuLi", "원료B"),
    # 판정 계기(설비 태그) — 사외로 나가면 안 되는 이름이라 일련번호로 바꾼다.
    #   **긴 이름을 먼저** 둔다: 짧은 것이 먼저 걸리면 긴 이름의 앞부분만 바뀐다.
    ("PICH051_MV", "계기-01"), ("TICH051_MV", "계기-02"), ("TICH057_MV", "계기-03"),
    ("TICH061_MV", "계기-04"), ("TICH071_MV", "계기-05"), ("TICH081_MV", "계기-06"),
    ("SICAH061", "계기-07"), ("SICAH071", "계기-08"), ("SICAH081", "계기-09"),
    ("FICH041", "계기-10"), ("FICH053", "계기-11"), ("FIQH014", "계기-12"),
    ("FIQH062", "계기-13"), ("FIQH072", "계기-14"), ("FIQH082", "계기-15"),
    ("TICH021", "계기-16"), ("TICH041", "계기-17"), ("AH031A", "계기-18"),
    ("PIH035", "계기-19"), ("A-130", "계기-20"),
    ("DMA", "원료C"), ("CpH", "원료E"), ("헥산", "원료A"),
    ("UK초류", "구분A-1"), ("UK본류", "구분A-2"), ("UK후류", "구분A-3"), ("UK미반응", "구분A-4"),
    ("PRE초류", "구분C-1"), ("UK1", "구분A"), ("UK2", "구분B"), ("BUTOXY", "성분B"), ("Butoxy", "성분B"), ("UK", "성분A"),
    ("초류", "컷1"), ("본류", "컷2"), ("후류", "컷3"), ("블렌딩", "혼합"),
    # ── 캡처에 남아 있던 구멍들(최종 검토에서 잡힘) ──
    # Lot 번호 접두가 원재료 코드를 그대로 드러낸다(SV546 ↔ SV-90). 접두는 Lot에만 쓰여 충돌이 없다.
    ("SV", "LA"), ("RB", "LB"), ("AD", "LC"), ("MX", "LD"), ("CV", "LE"),
    # 분석 화면의 분류 배지·각주에 남은 공정 계열 이름
    ("합성품질", "전공정품질"), ("정제품질", "후공정품질"),
    ("1차 반응기", "설비1"), ("2차 반응기", "설비2"), ("메인 반응기", "주설비"), ("반응기", "설비"),
    ("합성·전처리", "공정1·2"), ("정제·충진", "공정5~9"),
    ("정제차수", "처리차수"), ("전처리", "앞단"),
    ("투입정제", "투입공정"), ("정제 단계", "처리 단계"), ("정제 전후", "처리 전후"),
    ("정제(Pre·1·2·3차)", "처리(1~4차)"), ("정제(Pre-1-2-3차)", "처리(1~4차)"),
    ("정제동", "가공동"), ("정제로", "처리로"), ("정제", "처리"),
    ("우리회사", "우리회사"), ("1부지 반응동", "반응동"), ("2부지 정제동", "정제동"),
    ("2부지", "제2공장"), ("1부지", "제1공장"), ("행복동", "사무동"),
    ("DT팀", "데이터팀"), ("T-PJT", "설비개선"),
    # ── 6공장 통합 현황(plant.py) — 다른 제품 이름 · 그 설비 · 폐수·유틸리티 설비와 계기 ──
    ("BDMAMS", "FP-3"), ("TMDSO", "FP-2"), ("LiDMA", "성분L"), ("Hexane", "원료A"),   # Hexane = 엑셀 내보내기의 헥산 칸 이름
    ("T-1050A", "EQ-201"), ("T-1020", "EQ-202"), ("T-1060", "EQ-203"), ("T-1070", "EQ-204"), ("T-1082", "EQ-205"),
    ("FIQ-H3201", "계기-31"), ("CIAH3201", "계기-32"), ("CIAH3202", "계기-33"), ("LTH3201", "계기-34"),
    ("FIQH2171", "계기-35"), ("FIQH2172", "계기-36"), ("FTH2210", "계기-37"), ("FTH2128", "계기-38"),
    ("PHH2115", "계기-39"), ("PHH2125", "계기-40"), ("LTIH362", "계기-41"), ("LIH311", "계기-42"),
    ("LIH312", "계기-43"), ("LIH392", "계기-44"), ("LIH393", "계기-45"), ("LIH211", "계기-46"),
    ("LIH351", "계기-47"), ("FIH341", "계기-48"), ("ACB-102", "계기-49"), ("ACB-201", "계기-50"),
    ("T-H311", "EQ-301"), ("T-H312", "EQ-302"), ("Z-H392", "EQ-303"), ("Z-H393", "EQ-304"), ("T-H321", "EQ-305"),
    ("T-H211", "EQ-306"), ("S-H211", "EQ-307"), ("S-H212", "EQ-308"), ("B-H213", "EQ-309"), ("T-H213", "EQ-310"),
    ("T-H351", "EQ-311"), ("T-H361", "EQ-312"),
]

# ── 현장 이름표 — 마스킹의 **반대 방향** ────────────────────────────────────
# 코드는 원재료를 가명(MX-40·CV-10…)으로 부른다. 그 이름이 분석 컬럼·BOM·IQC·창고에 열쇠로
#   박혀 있어(백 군데가 넘는다) 이름을 바꾸는 것은 이름 바꾸기가 아니라 자료구조 바꾸기다.
#   그런데 **사내에서는 현장이 쓰는 진짜 이름으로 보여야 한다** — 같은 화면의 공정 구간은 이미
#   현장 이름(DMA Feeding·HfCl4 Warm Aging)을 쓰고 있어서, 원재료만 가명이면 같은 물질이 한
#   화면에서 두 이름으로 나온다.
# 그래서 마스킹과 같은 통로를 **반대로** 쓴다: 가릴 때는 가명 → 일반명, 안 가릴 때는 가명 →
#   현장 이름. 코드는 그대로 가명으로 계산하고, 내보낼 때만 이름을 갈아 끼운다.
# 표는 현장이 관리하는 품목마스터에서 옮겨 적은 것이고, **저장소**에 둔다(`store.py` 규칙 — 사람이 고치는 설정은 파일로 흩지 않는다).
#   처음 한 번 아래 기본값을 심고, 그 뒤로는 저장소 값이 진짜다(화면에서 고친다).
SITE_DOC = "site_names"
SITE_SEED = [
    # (코드가 쓰는 가명, 현장 이름) — 창고 탭·분석 컬럼·배치 리포트가 모두 이 이름으로 바뀐다
    ["MX-40", "HfCl4"], ["AD-30", "DMA"], ["RB-20", "n-BuLi"],
    ["CV-10", "CpH"], ["SV-90", "헥산"],
]
SITE_TERMS = []


def load_site_names():
    """현장 이름표. 저장소에 없으면 기본값을 한 번 심고 그것을 쓴다."""
    got = ST.doc(SITE_DOC)
    if not isinstance(got, list) or not got:
        got = SITE_SEED
        try:
            ST.put_doc(SITE_DOC, got)
        except Exception:
            pass
    out = []
    for row in got:
        try:
            a, b = str(row[0]).strip(), str(row[1]).strip()
        except Exception:
            continue
        if a and b and a != b:
            out.append((a, b))
    # 긴 것을 먼저 — 짧은 이름이 긴 이름 속을 파고드는 것을 막는다(마스킹 표와 같은 규칙)
    return sorted(out, key=lambda ab: -len(ab[0]))


def site_text(t):
    """가명을 현장 이름으로. `mask_text` 와 같은 낱말 경계 규칙을 쓴다."""
    for a, b in SITE_TERMS:
        if a not in t:
            continue
        if _MASK_ASCII.match(a):
            t = re.sub(r"\b" + re.escape(a) + r"\b", lambda m, b=b: b, t, flags=re.ASCII)
        else:
            t = t.replace(a, b)
    return t


def mask_on():
    """마스킹이 켜져 있나.

       고른 적이 없을 때의 기본값은 **어디서 도는지에 따라 다르다.**
       · 시연용 예시 데이터  → 켜짐. 사외에서 열릴 수 있는 화면이라, 꺼진 채로 잊고 시연하는
         쪽이 더 위험하다.
       · 사내 실적(FP_SRC 로 다른 파일을 준 경우) → 꺼짐. 사내망에서 쓰는 화면이고, 여기서
         가리면 사내 DB 의 실제 구간·원재료 이름과 화면 글자가 서로 달라 대조가 안 된다.
       공개 데모(DEMO=1 환경변수)에서는 **항상 켜짐** — 접속자가 토글로 실명을 열어 볼 수 없어야 한다.
       어느 쪽이든 사람이 한 번 고르면 그 선택이 남는다(저장소 문서)."""
    if os.environ.get("DEMO"):
        return True
    v = ST.doc(MASK_DOC)
    dflt = (SRC == "plan_actual.json") and not PLANT_HOME     # 데일리 리포트만 쓰는 판은 실제 이름으로 시작(현장 보고서라)
    return bool(v.get("on", dflt)) if isinstance(v, dict) else dflt


def mask_set(on):
    ST.put_doc(MASK_DOC, {"on": bool(on)})
    return bool(on)


def _year_prefix_of(name):
    """배치 이름의 해 접두 'YY#' — 이름에 있으면 그것, 번호 없는 기록(nan-…)이면 그 기록이 시작한 해(못 찾으면 '')."""
    m = re.match(r"^(\d{2})#", str(name or ""))
    if m:
        return m.group(1) + "#"
    for src in ((d.get("actual") or []), _raw_actual()):
        for b in src:
            if str(b.get("batch")) == str(name):
                t = A.START_DATE + datetime.timedelta(hours=float(b.get("start") or 0))
                return "%02d#" % (t.year % 100)
    return ""


def unmask_name(t):
    """마스킹된 이름 하나를 **원래 이름으로 되돌린다**.

       화면은 서버가 가려서 내려준 이름(원료D·EQ-101A…)을 그대로 다시 보내온다.
       그 이름으로 데이터를 찾으면 당연히 없다 — 제조사별 비교가 '원료D의 제조사
       데이터가 없습니다'로 끝나던 이유다. 되돌리기는 **이름 하나가 통째로 같을 때만**
       한다(부분 치환은 사람이 쓴 글을 망가뜨린다). 한 가린 이름에 원래 이름이 여럿
       걸리면(EQ-106 ← T-H061·T-H063) 손대지 않는다 — 어느 쪽인지 알 수 없다."""
    t = ('' + (t or '')).strip()
    if not t:
        return t
    # 앞뒤 공백을 떼고 견준다 — 화면이 넘겨주는 값에 공백이 붙어 오는 일이 있다.
    #   단 공백을 뗀 뒤 원래 이름이 여럿으로 갈리면(공정1·2 ← 'FP 합성'·'합성 ') 손대지 않는다.
    hit = {a.strip() for a, b in MASK_TERMS if b.strip() == t}
    return hit.pop() if len(hit) == 1 else t


def name_back(v, cands):
    """화면이 돌려보낸 이름 v 를 **서버가 내보낸 후보** 중에서 찾는다 — 내보낼 때 바뀐 꼴(가린 이름 · 현장 이름)이 v 와 같은 후보.
       이름이 곧 열쇠인 자리(제조사 비교의 원재료 · 정제 단계의 단계)에 쓴다. `unmask_name` 은 가린 이름 하나에 원래 이름이 여럿이면
       (원료B ← RB-20·n-BuLi) 포기하고, 현장 이름(RB-20 → n-BuLi)은 되돌리는 표가 없다 — 그러면 받는 쪽이 못 찾고 말없이 첫 후보로 계산한다
       (둘째 원재료를 골라도 첫 원재료 결과 · 마스킹을 켜면 어느 구간을 골라도 처음→끝). 후보가 하나로 서지 않으면 v 그대로."""
    v = ('' + (v or '')).strip()
    if not v or v in cands:
        return v
    out = mask_text if mask_on() else site_text
    hit = [c for c in cands if out(c).strip() == v]
    return hit[0] if len(hit) == 1 else v


def unmask_col(c):
    """컬럼 이름 하나를 원래 이름으로. 'MX-40_K'는 가려지면 '원료D_K'가 되는데,
       화면이 그 이름을 그대로 되돌려 보내면 서버가 못 찾고 **말없이 버린다**
       (영향 변수 분석에서 원재료 컬럼 24개가 통째로 빠지던 자리).
       통째로 같은 이름을 먼저 보고, 아니면 밑줄 앞머리만 되돌린다."""
    c = '' + (c or '')
    w = unmask_name(c)
    if w != c:
        return w
    if '_' in c:
        # 밑줄로 쪼갠 **모든 조각**을 되돌린다 — '원단위_원료D'처럼 가린 말이 뒤에 오기도 한다
        parts = c.split('_')
        back = [unmask_name(x) for x in parts]
        if back != parts:
            return '_'.join(back)
    # 쪼개도 안 되면 이름 한가운데에 낀 경우다('공정1시간' ← '1차합성시간').
    #   먼저, 되돌릴 수 없는(원래 이름이 여럿인) 가린 말이 섞여 있으면 아예 손대지 않는다 —
    #   '공정1·2'가 그런 경우인데, 손을 대면 안쪽의 '공정1'만 걸려 '1차합성·2'가 된다.
    for a, b in MASK_TERMS:
        bs = b.strip()
        if bs and bs in c and sum(1 for _, y in MASK_TERMS if y.strip() == bs) > 1:
            return c
    # 가장 긴 것부터 한 번만 바꾼다 — 짧은 말이 먼저 걸려 엉뚱하게 잘리는 것을 막는다.
    for a, b in sorted(MASK_TERMS, key=lambda ab: -len(ab[1].strip())):
        bs = b.strip()
        if bs and bs in c and sum(1 for _, y in MASK_TERMS if y.strip() == bs) == 1:
            return c.replace(bs, a.strip(), 1)
    return c


def unmask_cols(lst):
    """컬럼 이름 목록을 통째로 되돌린다(None은 그대로 — '전체'라는 뜻)."""
    return None if lst is None else [unmask_col(c) for c in lst]


# 영문·숫자로만 된 이름표는 **낱말 경계에서만** 바꾼다. 통짜로 바꾸면 'Filter'가 구간 이름
#   'Filtering' 속까지 파고들어 '공정3ing'이 된다 — 가린 것도 아니고 읽히지도 않는다.
#   한글 이름표('2차정제')는 낱말 경계라는 것이 없으므로 지금처럼 통짜로 바꾼다.
_MASK_ASCII = re.compile(r"^[A-Za-z0-9][A-Za-z0-9.\-_]*$")


def mask_text(t):
    """응답 본문 전체를 한 번에 바꾼다. JSON 글자열이라 따옴표·역슬래시가 끼어들 여지가 없는
       평범한 낱말만 표에 두면 안전하다."""
    for a, b in MASK_TERMS:
        if a not in t:
            continue
        if _MASK_ASCII.match(a):
            # 바꿀 글자는 람다로 넘긴다 — 문자열로 주면 re가 그 안의 역슬래시를 또 해석한다.
            # re.ASCII 필수 — 안 주면 파이썬은 한글도 낱말 글자로 보아 'SV-90워싱'의 경계를
            #   인정하지 않고 **안 가린다**(자바스크립트 \b 는 원래 ASCII 기준이라 가린다 — 두
            #   쪽이 갈라지면 같은 화면에서 한 곳만 가려진다).
            t = re.sub(r"\b" + re.escape(a) + r"\b", lambda m, b=b: b, t, flags=re.ASCII)
        else:
            t = t.replace(a, b)
    return t


def _plan_waits(wbb):
    """간트에 그릴 **계획 쪽 대기** — 실적+계획 합본에서 잰다.

    과거로만 끝나는 구간은 실적 대기가 이미 그리므로 여기서 또 실으면 두 겹으로 겹친다.
    0.5h 미만은 싣지 않는다: 계산 잔차 수준이라 표시하면 간트가 얼룩진다.

    **이미 오래 서 있던 자리는 드레인으로 본다.** 대기가 오늘 **전에** 시작했고 기준시간을
    넘겼다면, 그것은 '계획이 만든 대기'가 아니라 **중간에 빼낸 배치**다 — 작년에 2차정제까지
    하고 뺀 배치가 올해 3차정제 계획과 이어지면 그 사이 몇 달이 통째로 한 줄이 된다.
    오늘 **뒤에** 시작하는 긴 대기는 그대로 그린다: 그건 계획이 실제로 만든 것이고, 가리면
    사람이 고칠 기회를 잃는다(실적에만 드레인을 거는 것과 같은 이유다).
    """
    drains, out, _dh = load_drains(), [], drain_h()
    for nm, bl in (wbb or {}).items():
        for sp in R.wait_spans_detail(bl):
            gap = sp['t1'] - sp['t0']
            if sp['t1'] <= today or gap < 0.5:
                continue
            if sp['t0'] < today and (gap >= _dh
                                     or _wkey(nm, sp['lane'], sp['stream']) in drains):
                continue
            out.append(dict(batch=nm, t0=round(sp['t0'], 1), t1=round(sp['t1'], 1),
                            lane=sp['lane'], stream=sp['stream'], next_lane=sp['next_lane'],
                            h=round(gap, 1)))
    out.sort(key=lambda x: x['t0'])
    return out


def _plan_drop_stale(sp):
    """저장된 계획에서 **지금 실적과 어긋난 이월 막대**를 걸러 낸다.
       계획은 저장하던 시점의 '오늘'로 이월 배치를 재생한 것이라, 그 뒤로 시간이 흐르면
       재생 구간이 이미 지나가 버린 자리와 겹친다. 그대로 그리면 같은 배치가 두 벌
       (실적 + 낡은 이월) 서로 다른 시각에 나오고, 한 배치의 2차·3차 정제가 동시에
       시작한 것처럼 보인다.
       판정: **그 배치의 실적이 이미 지나간 시각에서 시작하는 이월 막대**는 버린다.
       신규(계획) 막대는 ③(실적이 치른 스텝)에서만 빠진다 — 아직 안 일어난 일이라 그 배치의 실적과 겨룰 대상이 아니다. ①②(오늘 앞 · 진행 중 실적이
       붙잡은 설비)는 누구의 막대든 건다 — 설비 시간은 하나씩만 쓴다. Event(정비) 막대는 거르지도 세지도 않는다.
       버린 개수를 stale로 함께 실어 보낸다 — 조용히 없애면 계획이 왜 비어 보이는지 알 수 없다."""
    if not sp or not sp.get('fwd'):
        return sp
    # A·B 두 라인은 나란히 흐른다 — 한 배치를 한 덩어리로 재면 **B라인이 늦어졌다는 이유로
    #   멀쩡한 A라인 막대가 버려진다**(실측: 갓 계산한 계획에서 26#69의 R2_A가 R1_B 끝과 비교돼 탈락).
    #   그래서 라인 스텝은 **그 라인의 실적**하고만 견준다. 합류 뒤(1~3차정제·충진)는 두 라인이 다
    #   끝나야 시작하므로 그 배치 실적 전체의 끝과 견딘다.
    # 지금 이 순간 설비를 붙잡고 있는 실적(진행 중) — 그 설비는 그 시각까지 비지 않는다.
    #   저장 시점엔 비어 있을 예정이던 자리라 계획이 거기에 배치를 넣어 두었을 수 있다.
    busy_until = {}                 # 설비 → 진행 중인 실적이 끝나는 시각
    for b in hist_actual:
        if float(b.get('end') or 0.0) > today:
            ln = str(b.get('lane') or '')
            busy_until[ln] = max(busy_until.get(ln, 0.0), float(b.get('end') or 0.0))
    # 착수한 배치 — 그 배치는 실적이 진실이라, 계획 쪽은 실적과 대조해 걸러야 한다.
    started_batch, act_step, act_by = set(), set(), {}
    for b in hist_actual:
        nm = str(b.get('batch') or '')
        if not nm or b.get('kind') == 'maint':
            continue
        started_batch.add(nm)
        act_step.add((nm, str(b.get('lane') or ''), _blk_stream(b)))
        act_by.setdefault(nm, []).append(b)
    line_end, all_end = {}, {}      # (배치,라인) → 그 라인 실적의 끝 / 배치 → 실적 전체의 끝
    for b in hist_actual:
        nm = str(b.get('batch') or '')
        if not nm:
            continue
        e = float(b.get('end') or 0.0)
        k = (nm, _blk_stream(b))
        line_end[k] = max(line_end.get(k, 0.0), e)
        all_end[nm] = max(all_end.get(nm, 0.0), e)
    keep, dropped = [], 0
    for b in sp['fwd']:
        # Event(정비) 막대는 계획 막대가 아니다 — 거르지도 세지도 않는다. 시작이 지난 Event(지난 구간에 그린 기록 · 지금 걸려 있는 정지)를
        #   ①② 가 '오늘보다 앞선 계획 막대'로 세면, 저장하자마자 '저장된 계획이 오래됨' 경보가 뜨고 그 Event 막대가 간트에서 빠진다
        if b.get('kind') == 'maint':
            keep.append(b)
            continue
        # ① **오늘보다 앞서 시작하는 계획 막대는 버린다.** 계획은 '앞으로 할 일'이라 지나간 자리에
        #   있을 수 없다. 저장 시점의 '오늘'과 지금 사이에 실제 착수 순서가 달라지면(계획은 26#68을
        #   먼저 넣기로 했는데 현장은 26#69를 먼저 넣은 식) 그 구간의 계획 막대가 실적과 **같은 설비에서
        #   겹쳐 그려진다** — 실측: 저장 9일 뒤 화면에서 실적×계획 겹침 8쌍(R1_A·R2_A·PRE·FILTER 등).
        #   이월 판정(아래 ②)은 '그 배치의 실적'하고만 견주므로 이렇게 배치가 뒤바뀐 겹침을 못 잡는다.
        if float(b.get('start') or 0.0) < today - 1e-6:
            dropped += 1
            continue
        # ② 진행 중인 실적이 아직 붙잡고 있는 설비에 들어가는 계획 막대도 버린다 —
        #   저장 시점엔 그 시각에 비어 있을 자리였지만 실제로는 앞 배치가 아직 돌고 있다.
        if float(b.get('start') or 0.0) < busy_until.get(str(b.get('lane') or ''), 0.0) - 1e-6:
            dropped += 1
            continue
        # ③ **실적이 이미 치른 스텝**의 계획 막대는 버린다 — 같은 공정이 두 번 그려진다.
        nm = str(b.get('batch') or '')
        if (nm, str(b.get('lane') or ''), _blk_stream(b)) in act_step:
            dropped += 1
            continue
        # ④ 그 배치의 실적이 이미 지나간 시각에서 시작하는 막대도 버린다. 라인 스텝은 **그 라인의
        #   실적**하고만 견준다 — 한 배치를 한 덩어리로 재면 'B라인이 늦어졌다'는 이유로 멀쩡한
        #   A라인 막대가 버려진다. 합류 뒤는 두 라인이 다 끝나야 시작하므로 실적 전체와 견준다.
        if nm in started_batch:
            st = _blk_stream(b)
            ref = all_end.get(nm, 0.0) if st == '' else line_end.get((nm, st), 0.0)
            if float(b.get('start') or 0.0) < ref - 1e-6:
                dropped += 1
                continue
        keep.append(b)
    # ⑤ 여기까지 남은 것을 실적과 이어 붙여 **배치 하나로서 말이 되는지** 본다. 안 되면 그 배치의
    #   계획을 통째로 버린다 — A라인은 실적, B라인은 낡은 계획이 되어 두 라인이 열흘 벌어진 그림이
    #   실재한다(실측 268h). ①~④는 시각·설비 점유·스텝 중복만 보므로 이 부류를 못 잡는다.
    #   **먼저 어긋난 막대만 걸러 보고, 그러고도 말이 안 될 때만 통째로 버린다** — 통째로 버리는
    #   것을 먼저 하면 실적과 분 단위까지 일치하는 멀쩡한 계획까지 같이 사라진다.
    by_nm = {}
    for b in keep:
        nm = str(b.get('batch') or '')
        if nm in started_batch:
            by_nm.setdefault(nm, []).append(b)
    bad = {nm for nm, bl in by_nm.items() if not _batch_coherent(bl + act_by.get(nm, []))}
    if bad:
        out = [b for b in keep if str(b.get('batch') or '') not in bad]
        dropped += len(keep) - len(out)
        keep = out
    # **대기 줄도 다시 잰다.** 막대만 걸러 내면 그 막대를 가리키던 줄이 남아, 아무 막대도 없는
    #   자리에 빨간 줄이 화면을 가로질러 그어진다(저장한 지 며칠 지난 계획에서 실제로 그랬다).
    #   남은 막대와 지금 실적으로 다시 재면 그 자리가 저절로 사라진다.
    wbb = {}
    for b in hist_actual:
        if b.get('kind') != 'maint':
            wbb.setdefault(str(b.get('batch') or ''), []).append(b)
    for b in keep:
        if b.get('kind') != 'maint':
            wbb.setdefault(str(b.get('batch') or ''), []).append(b)
    return dict(sp, fwd=keep, stale=dropped, waits=_plan_waits(wbb))


def _saved_plan_save(obj):
    ST.put_doc(SAVED_PLAN_DOC, obj)
    return obj


def _carry_names():
    """지금 진행 중인(이월) 배치 이름 — 실적에서 오늘 전에 시작해 오늘 이후까지 이어지는 것.
       엔진은 이 배치들의 남은 공정을 계획에 그대로 이어 그린다. 그래서 같은 이름을 수동으로 또 꽂으면
       서로 다른 두 배치의 여정이 한 이름 아래 겹쳐, 간트에 공정 순서가 뒤집힌 막대가 나온다."""
    first, last = {}, {}
    for b in (d.get("actual") or []):
        n = str(b.get("batch"))
        s, e = b.get("start", 0), b.get("end", 0)
        if n not in first or s < first[n]:
            first[n] = s
        if n not in last or e > last[n]:
            last[n] = e
    return {n for n in first if first[n] < today < last[n]}


def _manual_clean(rows):
    """수동 배치 목록을 '한 이름 = 한 배치'로 정리한다. 돌려주는 값 = (쓸 목록, 뺀 항목+사유).
       ① 같은 이름이 여러 번 있으면 뒤엣것만 남긴다 — 화면에서 같은 배치를 다시 끌어 놓으면 앞자리를
          갈아끼우는 것과 같은 규칙. 둘 다 살리면 한 이름으로 배치 두 벌이 그려진다.
       ② 이월(진행 중) 배치 이름은 뺀다 — 원료가 이미 들어가 자리를 못 바꾼다. 화면도 이월 막대는
          드래그를 막고 있으니, API로 들어오는 길만 열려 있으면 안 된다.
       ③ **합치기(kind 'merge')** — 현장은 두 배치의 중간품을 섞어 한 배치로 돌린다(39 를 38 의 2차정제 결과와 합쳐
          3차정제 → 이름 26#38+39). 행은 {name, kind:'merge', step, from:[원배치…], t, kg?} 이고, 원배치가 **실적에 있고**
          충진이 없고 그 공정을 아직 시작하지 않았을 때만 산다. 어긋나면 사유를 붙여 뺀다 — 조용히 사라지면 왜 안 보이는지 모른다.
       ④ **계획 막대 편집**(간트에서 계획 막대를 눌러 적는 것) —
          늦추기 {name:배치, kind:'delay', step, t:이 시각 이후} · 이름 바꾸기 {name:새 이름, kind:'rename', from:배치, step:그 공정부터}
          — 시작했고 아직 충진 전인 배치의 **아직 시작 안 한 공정**에만. 새 이름은 실적에 있는 이름이면 안 된다(독립된 배치가 되는 자리라
          겹치면 두 여정이 한 이름이 된다).
          빼기 {name:신규 배치, kind:'skip', t:그 배치의 충진 시각} — 그 달의 계획 목표를 한 배치만큼 낮춘다(_plan_global_impl)."""
    carry, keep, dropped = _carry_names(), {}, []
    # **오늘까지의 실적만** 본다 — 예시 데이터는 연말까지 기록이 미리 있어 전부 보면 모든 배치가 '이미 충진을 끝낸' 배치가 된다
    _acts = [b for b in (d.get("actual") or []) if b.get("kind") != "maint" and float(b.get("start") or 0) < today]
    _names = {str(b.get("batch")) for b in _acts}
    _reached, _fill = {}, set()
    for b in _acts:
        _ln = str(b.get("lane") or "")
        _k = _ln[:-2] if _ln.endswith(("_A", "_B")) else _ln
        if _k in _DRAIN_ORDER:
            _reached[str(b.get("batch"))] = max(_reached.get(str(b.get("batch")), -1), _DRAIN_ORDER.index(_k))
        if _k == "FILL":
            _fill.add(str(b.get("batch")))
    for x in (rows or []):
        try:
            _nm = str(x.get("name") or "").strip() or "수동"
            if x.get("kind") not in (None, "", "batch", "B", "merge", "rename", "delay", "skip"):
                continue                                   # 모르는 종류(옛 저장물에 남은 행)는 버린다
            if x.get("kind") == "merge":
                _nm = norm_batch(_nm)
                _srcs = list(dict.fromkeys(norm_batch(s) for s in (x.get("from") or []) if str(s).strip()))
                _step = str(x.get("step") or "D3")
                if _step not in _DRAIN_ORDER or len(_srcs) < 2:
                    dropped.append(dict(name=_nm, kind="merge", why="합칠 배치가 둘 이상이고 공정이 맞아야 한다"))
                    continue
                _bad = [s for s in _srcs if s not in _names]
                if _bad:
                    dropped.append(dict(name=_nm, kind="merge", why="실적에 없는 배치: " + ", ".join(_bad)))
                    continue
                _mi = merged_into()
                _gone = [s for s in _srcs if s in _mi]
                if _gone:   # 실적이 이미 그 물질을 다른 이름으로 잇고 있다 — 계획에서 또 합치면 같은 물질이 둘이 된다
                    dropped.append(dict(name=_nm, kind="merge", why="실적이 이미 이었다: " + ", ".join("%s → %s" % (s, _mi[s]["to"]) for s in _gone)))
                    continue
                _si = _DRAIN_ORDER.index(_step)
                _late = [s for s in _srcs if _reached.get(s, -1) >= _si or s in _fill]
                if _late:
                    dropped.append(dict(name=_nm, kind="merge", why="이미 %s 을(를) 시작했거나 끝난 배치: %s" % (_KIND_NAME.get(_step) or _step, ", ".join(_late))))
                    continue
                if _nm in _names:
                    dropped.append(dict(name=_nm, kind="merge", why="그 이름이 이미 실적에 있다"))
                    continue
                try:
                    _t = float(x.get("t"))
                    if not (_t == _t and abs(_t) != float("inf")):
                        _t = today
                except (TypeError, ValueError):
                    _t = today
                it = {"t": round(_t, 1), "name": _nm, "kind": "merge", "step": _step, "from": _srcs}
                try:
                    if x.get("kg") not in (None, ""):
                        it["kg"] = float(x.get("kg"))
                        if not (0 < it["kg"] < float("inf")):   # 0·음수·NaN 은 산출량이 아니다(비워 두면 원배치 산출량의 합)
                            dropped.append(dict(name=_nm, kind="merge", why="산출량은 0 보다 커야 한다(비우면 원배치 산출량의 합)"))
                            continue
                except (TypeError, ValueError):
                    pass
            elif x.get("kind") in ("rename", "delay"):
                _kd = x.get("kind")
                _src = norm_batch(str((x.get("from") if _kd == "rename" else x.get("name")) or "")).strip()
                _step = str(x.get("step") or "")
                if _step not in _DRAIN_ORDER or not _src:
                    dropped.append(dict(name=_nm, kind=_kd, why="공정과 배치가 있어야 한다"))
                    continue
                # 아직 시작 안 한 제품B(T-H055 재처리 — 엔진이 탱크 발동으로 띄운다)도 받는다: 정제·충진 공정만
                _futB = _src.startswith("제품B#") and _src not in _names
                if _futB and _step not in ("PRE", "D1", "D2", "D3", "FILL"):
                    dropped.append(dict(name=_nm, kind=_kd, why="제품B 는 Pre정제부터 — %s 에는 없다" % (_KIND_NAME.get(_step) or _step)))
                    continue
                if not _futB and (_src not in _names or _src in _fill):
                    dropped.append(dict(name=_nm, kind=_kd, why="시작했고 아직 충진 전인 배치의 계획에만 — %s 은(는) 아니다" % _src))
                    continue
                if not _futB and _reached.get(_src, -1) >= _DRAIN_ORDER.index(_step):
                    dropped.append(dict(name=_nm, kind=_kd, why="%s 은(는) 이미 %s 을(를) 시작했다" % (_src, _KIND_NAME.get(_step) or _step)))
                    continue
                try:
                    _t = float(x.get("t"))
                    if not (_t == _t and abs(_t) != float("inf")):
                        _t = today
                except (TypeError, ValueError):
                    _t = today
                if _kd == "rename":
                    _new = norm_batch(_nm)
                    if not _new or _new == _src or _new in _names:
                        dropped.append(dict(name=_nm, kind=_kd, why="새 이름이 비었거나 이미 실적에 있는 이름이다"))
                        continue
                    it = {"t": round(_t, 1), "name": _new, "kind": "rename", "from": _src, "step": _step}
                else:
                    if _t <= today:
                        dropped.append(dict(name=_nm, kind=_kd, why="지금 이후 시각으로만 정할 수 있다"))
                        continue
                    it = {"t": round(_t, 1), "name": _src, "kind": "delay", "step": _step}
            elif x.get("kind") == "skip":
                try:
                    _t = float(x.get("t"))
                except (TypeError, ValueError):
                    _t = float("nan")
                if not (_t == _t and abs(_t) != float("inf")) or _t <= today:
                    dropped.append(dict(name=_nm, kind="skip", why="빼는 배치의 충진 시각이 오늘 뒤여야 한다"))
                    continue
                it = {"t": round(_t, 1), "name": _nm, "kind": "skip"}
            else:
                _t = float(x.get("t"))
                if not (_t == _t and abs(_t) != float("inf")):   # NaN·Infinity 는 JSON 으로 나가면 브라우저가 못 읽는다
                    continue
                _kd = x.get("kind") if x.get("kind") in ("batch", "B") else "batch"
                if _nm.startswith("제품B#"): _kd = "B"        # 이름이 종류를 말하면 이름을 따른다 — 어긋나면 kg 집계와 간트 무게가 갈린다
                it = {"t": round(_t, 1), "name": _nm, "kind": _kd, "step": str(x.get("step") or "R1")}
                if _kd == "batch" and it["step"] not in _MAN_STEPS:
                    dropped.append(dict(it, why=("용매제거부터는 꽂을 수 없다 — 용매제거를 든 채로 Pre정제를 기다리는 자리라 앞 배치의 "
                                                 "A분·B분 사이에 끼면 서로 막힌다(필터부터 꽂으면 순번대로 선다)")
                                        if it["step"] == "DRYER" else ("모르는 시작 공정: " + it["step"])))
                    continue
        except Exception:
            continue
        if it["name"] in carry and it["kind"] in ("batch", "B"):
            dropped.append(dict(it, why="진행 중(이월) 배치라 자리를 바꿀 수 없음 — 계획 막대를 눌러 늦추거나 이름을 바꾸거나 끝낼 수 있다"))
            continue
        # 한 자리에 하나 — 착수 고정·합치기는 이름마다, 늦추기·이름 바꾸기는 (종류·배치·공정)마다, 빼기는 충진 시각마다
        kk = (it["name"] if it["kind"] in ("batch", "B", "merge")
              else ("skip", it["t"]) if it["kind"] == "skip"
              else (it["kind"], it.get("from") or it["name"], it.get("step")))
        if kk in keep:
            dropped.append(dict(keep[kk], why="같은 자리가 뒤에 또 있어 뒷것으로 대체"))
        keep[kk] = it
    return sorted(keep.values(), key=lambda x: x["t"]), dropped


def _manual_load():
    """사람이 직접 꽂아 넣은 배치 목록 — [{t: 합성 착수시각(h), name: '26#71'}, ...].
       계획을 다시 돌려도 이 자리는 그대로 두고, 나머지를 그 옆으로 비켜 배치한다.
       읽을 때도 정리를 거친다 — 손으로 고친 파일이나 예전에 저장된 이름 충돌이 남아 있어도
       계획 계산이 그걸 그대로 먹지 않게 한다."""
    v = ST.doc(MANUAL_DOC)
    if isinstance(v, dict):                  # 신원이 함께 저장된 형식 {data_id, rows}
        v = v.get("rows")
    if not isinstance(v, list):
        return []
    return _manual_clean([x for x in v if isinstance(x, dict) and "t" in x])[0]


def _manual_save(rows):
    """수동 배치 목록을 통째로 저장한다(화면에서 추가·삭제한 결과를 그대로 받는다).
       돌려주는 값 {rows: 저장된 목록, dropped: 뺀 항목과 사유} — 조용히 버리면 사람은 자기가 꽂은
       배치가 왜 안 보이는지 알 길이 없으므로, 사유를 함께 돌려 화면이 알릴 수 있게 한다."""
    out, dropped = _manual_clean(rows)
    # 데이터 신원을 함께 적는다 — 재생성으로 세계가 바뀌면 reload가 이 값을 보고 파일을 보관·무효화한다
    ST.put_doc(MANUAL_DOC, {"data_id": _data_id(), "rows": out})
    _global_drop()          # 계획 캐시를 비워야 다음 요청에서 새 자리로 다시 짠다
    _mcmp_cache["rows"] = None
    return {"rows": out, "dropped": dropped}


ACK_DOC = "alarm_ack"
ACK_MAX = 5000          # 해제해 둔 경보 열쇠를 이만큼만 남긴다(오래된 것부터 버린다 — 지난 이탈은 다시 뜨지 않는 창 밖이다)


def _ack_keys():
    """사람이 보고 해제한 경보 열쇠 목록(SPC 이탈 — 'spc|시료번호|항목'). 화면이 경보 목록에서 뺀다 — 어느 PC 에서 봐도 같다."""
    v = ST.doc(ACK_DOC)
    return list((v or {}).get("keys") or []) if isinstance(v, dict) else []


MEMO_DOC = "memo_log"
MEMO_MAX = 300          # 화면 하나당 보관할 최대 건수(넘으면 오래된 것부터 버린다)


def _memo_load():
    """저장된 메모 이력 전체를 읽는다. {화면키: [{ts, text}, ...]} 모양(최신이 앞)."""
    v = ST.doc(MEMO_DOC)
    return v if isinstance(v, dict) else {}   # 없거나 깨졌으면 빈 이력부터 시작


def _memo_add(key, text, date=None):
    """메모를 '한 건 추가'한다 — 덮어쓰기가 아니라 저장할 때마다 기록이 하나씩 쌓인다.
       key = 어느 화면의 메모인지(공정 메모 / 작업지시서 지시사항이 서로 안 섞이게)."""
    log = _memo_load()
    rows = log.get(key) or []
    ts = datetime.datetime.now()
    wd = "월화수목금토일"[ts.weekday()]        # strftime('%a')는 영어(Fri)로 나와 직접 붙인다
    rows.insert(0, {"ts": f"{ts.strftime('%Y-%m-%d')}({wd}) {ts.strftime('%H:%M')}",
                    "at": ts.strftime("%Y-%m-%d %H:%M:%S"), "date": str(date or ""),   # date = 메모가 가리키는 날(적은 날과 다를 수 있다)
                    "text": str(text or "")})
    log[key] = rows[:MEMO_MAX]
    ST.put_doc(MEMO_DOC, log)
    return {"ok": True, "rows": log[key]}


def _list_analysis_reports():
    """저장된 분석 리포트 최신순 목록(최대 50개) — `/api/analysis/reports`가 이 함수를 호출해
       데이터분석 탭의 '저장된 리포트' 목록에 뿌려준다."""
    if not os.path.isdir(REPORT_DIR):   # 저장 폴더 자체가 없으면(아직 한 번도 저장 안 함) 빈 목록
        return []
    out = []
    # 파일명이 '종류_제목_날짜시각.json'이라 이름 역순 정렬 = 대체로 최신순
    for n in sorted((x for x in os.listdir(REPORT_DIR) if x.endswith(".json")), reverse=True):
        try:                            # 파일이 깨졌을 수도 있으니 한 건씩 감싸서 읽는다
            with open(os.path.join(REPORT_DIR, n), encoding="utf-8") as f:
                r = json.load(f)
            out.append({"file": n, "saved_at": r.get("saved_at"), "kind": r.get("kind"),
                        "title": r.get("title"), "summary": r.get("summary", "")})
        except (OSError, ValueError):   # 못 읽거나 형식이 깨진 파일은 목록에서 조용히 건너뛴다
            pass
    return out[:50]                     # 화면에는 최근 50건까지만


try:
    reload_data()  # 서버 파일이 파이썬에 의해 처음 읽히는 순간 바로 1회 실행 — 화면을 열기 전에 데이터 준비 완료
except RuntimeError as _e:
    # 기동 시에만 종료로 바꿔 안내문을 보여 준다(런타임 재로딩 실패는 핸들러의 except가 500으로 돌려준다).
    raise SystemExit(str(_e))


# ════════ [9] HTTP 핸들러 — 손님(브라우저) 주문을 받는 창구 ════════
# Handler는 브라우저가 보내는 요청 1건마다 새로 만들어지는 "접객 담당자"라고 보면 된다.
# BaseHTTPRequestHandler(파이썬 표준 라이브러리)를 상속받아, 요청 종류에 따라 do_GET(조회성 요청)
# 또는 do_POST(계산·저장이 필요한 요청)가 자동으로 호출된다. 그 안의 if/elif 하나하나가 하나의
# "API 주소"(예: /api/history)를 처리하는 조리법이다.
class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass    # 터미널에 매 요청 로그를 찍지 않는다(콘솔이 지저분해지는 것 방지)

    def _send(self, code, body, ctype, raw=False):
        """응답 1건을 실제로 브라우저에 써서 보낸다(상태코드+헤더+본문). 다른 메서드들이 공통으로 사용.
           raw=True는 마스킹을 건너뛴다 — 마스킹 용어표 자체가 자기 자신에게 바뀌면 안 되기 때문이다."""
        # 이름표는 **둘 중 하나만** 걸린다. 가릴 때는 일반명으로, 안 가릴 때는 현장 이름으로.
        #   둘 다 걸면 가명이 일반명이 된 뒤라 현장 이름표가 붙을 자리가 없다.
        if not raw and ctype.startswith("application/json"):
            body = mask_text(body) if mask_on() else site_text(body)
        self.send_response(code)
        self.send_header("Content-Type", ctype + "; charset=utf-8")   # 이 응답이 무슨 형식인지(예: application/json) 알려줌
        self.send_header("Access-Control-Allow-Origin", "*")   # React(vite) dev에서 호출 허용
        self.end_headers()
        self.wfile.write(body.encode("utf-8"))

    def _serve_static(self, path):
        """화면(React 빌드 파일: html/js/css/이미지)을 그대로 읽어 내려준다.
           요청한 파일이 없으면 index.html로 대신 응답(SPA 폴백 — React 라우터가 브라우저에서 알아서 처리)."""
        home = "plant.html" if PLANT_HOME else "index.html"   # 첫 화면 — 데일리 리포트만 쓰는 판(FP_HOME=plant)은 6공장 통합 현황
        rel = (path.lstrip("/") or home)            # 주소가 '/'뿐이면 첫 화면을 뜻함
        fp = os.path.normpath(os.path.join(DIST, rel))   # fp = 실제로 읽을 파일의 경로(normpath=경로를 깔끔한 표준형으로)
        if not fp.startswith(DIST):                # 빌드 폴더 밖의 파일을 요구하면(경로 조작) 거부
            self._send(403, "no", "text/plain"); return
        if not os.path.isfile(fp):                 # 그런 파일이 없으면(예: /prod 같은 화면 내 주소)
            base = os.path.basename(rel.rstrip("/"))
            # 앞경로가 붙은 맨 위 파일(…/apps/8088/favicon.svg · …/plant.html)은 이름으로 찾고, 그래도 없으면 첫 화면(SPA 폴백)
            fp = os.path.join(DIST, base) if base and os.path.isfile(os.path.join(DIST, base)) and rel.endswith(base) else os.path.join(DIST, home)
        ext = os.path.splitext(fp)[1]              # 확장자(.js/.css 등) — 브라우저에 형식을 알려줄 때 사용
        mime = _MIME.get(ext, "application/octet-stream")
        with open(fp, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", mime + ("; charset=utf-8" if ext in (".html", ".js", ".css", ".svg", ".json") else ""))
        self.send_header("Access-Control-Allow-Origin", "*")
        # index.html(=SPA 진입점)은 절대 캐시 금지 — 캐시되면 낡은 index가 낡은 해시 번들을 물어와 '빌드해도 화면이 안 바뀜'.
        #   해시가 박힌 assets/*.js·css는 파일명이 바뀌므로 오래 캐시해도 안전(immutable).
        if os.path.basename(fp) in ("index.html", "plant.html"):   # 진입 화면 파일(CpHf · 6공장 통합 현황) = 브라우저가 저장(캐시)하지 못하게 막는다
            self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        elif "/assets/" in fp.replace("\\", "/"):  # 파일명에 해시가 박힌 js/css = 오래 저장해도 안전
            self.send_header("Cache-Control", "public, max-age=31536000, immutable")
        self.end_headers()
        self.wfile.write(data)

    # ── POST 요청 처리 (do_POST = 조회가 아니라 저장하는 요청 — 분석 리포트·수동 배치·메모) ──
    # 용어: POST = 화면이 서버에 '내용물'(질문 글, 저장할 데이터)을 실어 보내는 방식.
    #       `/api/...` = 화면이 데이터를 달라고 부르는 창구 주소. 아래 if/elif가 창구별 처리 담당이다.
    def do_POST(self):
        self.path = _unprefix(self.path)          # 공유 주소의 앞경로를 걷어 낸다
        u = urlparse(self.path)                   # u = 요청 주소를 쪼갠 것(u.path = 창구 주소)
        if u.path == "/api/analysis/save":       # 데이터 분석 결과를 리포트로 DB(analysis_reports/)에 저장
            # 호출: 데이터분석 탭에서 '리포트 저장' 버튼.
            # 받는 값: kind(분석 종류)·title(제목)·summary(요약)·result(분석 결과 전체) — 화면이 만들어 보냄.
            # 돌려주는 값: 저장된 파일명·저장 개수.
            try:      # 저장 중 오류(디스크 문제 등)가 나도 서버가 죽지 않게 감싼다
                n = int(self.headers.get("Content-Length", 0))   # 화면이 보낸 내용물 길이
                payload = json.loads(self.rfile.read(n).decode("utf-8")) if n else {}   # 저장할 리포트 내용
                self._send(200, json.dumps(_save_analysis_report(payload), ensure_ascii=False), "application/json")
            except Exception as e:    # 저장 실패 → 화면에 오류 메시지 전달
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/plant/progress":      # 6공장 통합 현황 › 배치 진행 현황 — 사람이 적은 칸 저장
            # 받는 값: {"cells": {"A|L1_R1": {"batch", "time", "note"}}} — **바뀐 칸만**. 저장된 것에 합친다(plant.progress_merge).
            #   마스킹이 켜진 화면은 가린 글을 보고 있으므로, 받은 값이 저장값을 가린 모양과 같으면 원래 값을 둔다.
            try:
                _n = int(self.headers.get("Content-Length", 0))
                body = json.loads(self.rfile.read(_n).decode("utf-8")) if _n else {}
                if not isinstance(body.get("cells"), dict):
                    self._send(400, json.dumps({"error": "cells 가 사전이어야 합니다"}, ensure_ascii=False), "application/json", raw=True); return
                saved = PLANT.progress_merge(ST.doc(PLANT.PROGRESS_DOC, {}), body["cells"], mask_text if mask_on() else None)
                saved["at"] = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
                ST.put_doc(PLANT.PROGRESS_DOC, saved)
                self._send(200, json.dumps({"ok": True, "at": saved["at"], "n": len(saved["cells"])}, ensure_ascii=False), "application/json", raw=True)
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}, ensure_ascii=False), "application/json", raw=True)
        elif u.path == "/api/step_spec":           # 구간별 조건 저장 — 세부 공정 그래프의 칸·관리범위·종료 조건
            # 받는 값: {"over": {"공정|구간": {dur_h, temp_lo, temp_hi, flow_lo, flow_hi, cond}}} — 기본값과 다른
            #   칸만, 문서를 통째로 교체. 또는 {"reset": true}. 원본은 data/process_spec.csv(현장 판정 기준과
            #   대조되는 표)이고 고친 값은 저장소(step_spec)에 산다 — 그래프·공정 데이터 탭·예시 곡선이 그 값을 본다.
            try:
                _n = int(self.headers.get("Content-Length", 0))
                body = json.loads(self.rfile.read(_n).decode("utf-8")) if _n else {}
                if body.get("reset"):
                    ST.del_doc(PROC.SPEC_DOC)
                else:
                    over = body.get("over")
                    if not isinstance(over, dict):
                        self._send(400, json.dumps({"error": "over 가 사전이어야 합니다"}), "application/json"); return
                    known = {p["key"] for ph in PROC.build()["phases_by_step"].values() for p in ph}
                    # 마스킹이 켜진 화면은 열쇠도 가린 이름("공정1|원료C Degassing")으로 보낸다 — 가린 이름을 원래
                    #   열쇠로 되돌려 받는다(가리는 규칙이 결정적이라 역표를 만들 수 있다). 안 되돌리면 조용히 버려진다.
                    _rev = {mask_text(k): k for k in known}
                    clean = {}
                    for k, o in over.items():
                        k = _rev.get(str(k), str(k))
                        if k not in known or not isinstance(o, dict):
                            continue
                        c = {}
                        for f in PROC.SPEC_FIELDS:
                            if o.get(f) is None or str(o.get(f)).strip() == "":
                                continue
                            try:
                                fv = float(o[f])
                            except (TypeError, ValueError):
                                self._send(400, json.dumps({"error": "%s 의 %s 는 숫자여야 합니다" % (k, f)}, ensure_ascii=False), "application/json"); return
                            if fv != fv or abs(fv) == float("inf") or (f == "dur_h" and fv <= 0) or (f.startswith("flow") and fv < 0):
                                self._send(400, json.dumps({"error": "%s 의 %s 값이 범위 밖입니다(%r)" % (k, f, o[f])}, ensure_ascii=False), "application/json"); return
                            c[f] = fv
                        if isinstance(o.get("cond"), str):
                            c["cond"] = o["cond"].strip()[:200]
                        if c:
                            clean[k] = c
                    ST.put_doc(PROC.SPEC_DOC, clean)
                reload_data()
                self._send(200, json.dumps({"ok": True, "process_spec": HISTORY.get("process_spec")}, ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/graph_limits":        # 관리범위 저장 — 세부 공정 그래프의 구간마다·계기마다 하한·상한(None = 없음)
            # 받는 값: {"over": {"공정|구간": {계기 열쇠: [하한, 상한] | null}}} — 기본값(CSV 온도·유량)과 다른 칸만, 문서를 통째로 교체.
            #   또는 {"reset": true}. 저장하면 구간 조건 문서(step_spec)에 남은 옛 온도·유량 칸은 지운다 — 관리범위를 고치는 곳은 이 표 하나다.
            try:
                _n = int(self.headers.get("Content-Length", 0))
                body = json.loads(self.rfile.read(_n).decode("utf-8")) if _n else {}
                if body.get("reset"):
                    ST.del_doc(PROC.LIMIT_DOC)
                else:
                    over = body.get("over")
                    if not isinstance(over, dict):
                        self._send(400, json.dumps({"error": "over 가 사전이어야 합니다"}), "application/json"); return
                    known = {p["key"] for ph in PROC.build()["phases_by_step"].values() for p in ph}
                    _rev = {mask_text(k): k for k in known}
                    clean = {}
                    for k, o in over.items():
                        k = _rev.get(str(k), str(k))
                        if k not in known or not isinstance(o, dict):
                            continue
                        c = {}
                        for gk, rv in o.items():
                            gk = str(gk)
                            if not re.match(r"^[A-Za-z0-9_]{1,32}$", gk):
                                continue
                            if rv is None:
                                c[gk] = None
                                continue
                            try:
                                a_, b_ = float(rv[0]), float(rv[1])
                            except (TypeError, ValueError, IndexError, KeyError):
                                self._send(400, json.dumps({"error": "%s 의 %s 관리범위는 숫자 둘이어야 합니다" % (k, gk)}, ensure_ascii=False), "application/json"); return
                            if any(x != x or abs(x) == float("inf") for x in (a_, b_)):
                                self._send(400, json.dumps({"error": "%s 의 %s 관리범위가 숫자가 아닙니다" % (k, gk)}, ensure_ascii=False), "application/json"); return
                            c[gk] = [min(a_, b_), max(a_, b_)]
                        if c:
                            clean[k] = c
                    ST.put_doc(PROC.LIMIT_DOC, clean)
                    _sp = ST.doc(PROC.SPEC_DOC)
                    if isinstance(_sp, dict) and _sp:
                        _sp2 = {k: {f: v for f, v in o.items() if f not in ("temp_lo", "temp_hi", "flow_lo", "flow_hi")}
                                for k, o in _sp.items() if isinstance(o, dict)}
                        _sp2 = {k: o for k, o in _sp2.items() if o}
                        if _sp2:
                            ST.put_doc(PROC.SPEC_DOC, _sp2)
                        else:
                            ST.del_doc(PROC.SPEC_DOC)
                reload_data()
                self._send(200, json.dumps({"ok": True, "process_spec": HISTORY.get("process_spec")}, ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/alarm_ack":           # 경보 해제 — {add: [열쇠…]} 더하기 · {remove: [열쇠…]} 되돌리기
            try:
                _n = int(self.headers.get("Content-Length", 0))
                body = json.loads(self.rfile.read(_n).decode("utf-8")) if _n else {}
                keys = _ack_keys()
                add = [str(k) for k in (body.get("add") or []) if str(k).strip()]
                rem = {str(k) for k in (body.get("remove") or [])}
                keys = [k for k in keys if k not in rem] + [k for k in add if k not in set(keys)]
                keys = list(dict.fromkeys(keys))[-ACK_MAX:]
                ST.put_doc(ACK_DOC, {"keys": keys})
                self._send(200, json.dumps({"ok": True, "keys": keys}, ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path in ("/api/pqc/preview", "/api/pqc/upload"):     # 품질 엑셀 — 미리 보기(저장 안 함) / 저장. 본문 {b64, name, sheets?}
            try:
                import base64 as _b64
                _n = int(self.headers.get("Content-Length", 0))
                body = json.loads(self.rfile.read(_n).decode("utf-8")) if _n else {}
                raw = _b64.b64decode(str(body.get("b64") or ""))
                if not raw:
                    self._send(400, json.dumps({"error": "파일이 비어 있음"}, ensure_ascii=False), "application/json"); return
                sheets = body.get("sheets") if isinstance(body.get("sheets"), list) else None
                summ = qc_import(raw, str(body.get("name") or ""), sheets, save=(u.path == "/api/pqc/upload"))
                if u.path == "/api/pqc/upload" and summ.get("at"):
                    reload_data()                  # 품질 자리가 '실측'으로 — 숨김 목록·월 성적표가 바로 따라오게
                self._send(200, json.dumps(summ, ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}, ensure_ascii=False), "application/json")
        elif u.path in ("/api/ship/preview", "/api/ship/upload"):   # 출하 엑셀 — 미리 보기(저장 안 함) / 저장. 본문 {b64, name, sheet}
            try:
                import base64 as _b64
                _n = int(self.headers.get("Content-Length", 0))
                body = json.loads(self.rfile.read(_n).decode("utf-8")) if _n else {}
                raw = _b64.b64decode(str(body.get("b64") or ""))
                if not raw:
                    self._send(400, json.dumps({"error": "파일이 비어 있음"}, ensure_ascii=False), "application/json"); return
                summ = ship_import(raw, str(body.get("name") or ""), (str(body.get("sheet")).strip() or None) if body.get("sheet") else None,
                                   save=(u.path == "/api/ship/upload"))
                if u.path == "/api/ship/upload" and not summ.get("error"):
                    reload_data()                  # 출하 칸·배치별 생산량 자동값이 바로 따라오게
                # 미리 보기는 오류여도 200 — 화면의 올리기 한 줄이 까닭·시트 고르기·열 대응을 그 자리에 보인다(저장은 오류면 422)
                self._send(200 if not summ.get("error") or u.path == "/api/ship/preview" else 422, json.dumps(summ, ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}, ensure_ascii=False), "application/json")
        elif u.path == "/api/ship/cfg":            # 출하 탭 설정 저장 — 시트 이름·유효기간 개월·경고 잔여일·엑셀 경로·규격·열 대응
            try:
                _n = int(self.headers.get("Content-Length", 0))
                body = json.loads(self.rfile.read(_n).decode("utf-8")) if _n else {}
                cur = ST.doc(SHIP_CFG_DOC) if isinstance(ST.doc(SHIP_CFG_DOC), dict) else {}
                for k in ("sheet", "path"):
                    if k in body:
                        cur[k] = str(body.get(k) or "").strip()
                for k in ("shelf_months", "warn_days"):
                    if k in body:
                        try:
                            cur[k] = max(0, int(float(body[k])))
                        except (TypeError, ValueError):
                            self._send(400, json.dumps({"error": k + " 는 정수"}, ensure_ascii=False), "application/json"); return
                if isinstance(body.get("spec"), dict):
                    sp = dict(cur.get("spec") or {})
                    for k in ("leak", "particle", "moisture"):
                        if k in body["spec"]:
                            try:
                                sp[k] = float(body["spec"][k])
                            except (TypeError, ValueError):
                                self._send(400, json.dumps({"error": "규격 " + k + " 는 수"}, ensure_ascii=False), "application/json"); return
                    cur["spec"] = sp
                if isinstance(body.get("cols"), dict):
                    cur["cols"] = {str(a): str(b) for a, b in body["cols"].items()}
                ST.put_doc(SHIP_CFG_DOC, cur)
                xl_forget("ship", SHIP_DOC)
                if not ship_refresh_if_changed():  # 경로를 적었으면 그 파일을 새 설정(시트·열 대응)으로 바로 읽는다(읽으면 그 안에서 다시 만든다)
                    reload_data()
                self._send(200, json.dumps({"ok": True, "cfg": ship_cfg()}, ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}, ensure_ascii=False), "application/json")
        elif u.path == "/api/qc/cfg":              # 품질 데이터 › 설정 저장 — 엑셀 경로(자동 갱신). 경로를 적었으면 그 파일을 바로 읽는다
            try:
                _n = int(self.headers.get("Content-Length", 0))
                body = json.loads(self.rfile.read(_n).decode("utf-8")) if _n else {}
                cur = _dict_doc(QC_CFG_DOC)
                if "path" in body:
                    cur["path"] = str(body.get("path") or "").strip()
                ST.put_doc(QC_CFG_DOC, cur)
                xl_forget("qc", QC_CFG_DOC)
                qc_refresh_if_changed()
                self._send(200, json.dumps(qc_info(), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}, ensure_ascii=False), "application/json")
        elif u.path == "/api/batch_prod":          # 배치별 제품 생산량 저장 — 수율의 분자
            try:
                _n = int(self.headers.get("Content-Length", 0))
                body = json.loads(self.rfile.read(_n).decode("utf-8")) if _n else {}
                _rows = body.get("rows")
                if not isinstance(_rows, dict):
                    self._send(400, json.dumps({"error": "rows 가 사전이어야 합니다"}), "application/json"); return
                # **빈 칸은 저장하지 않는다** — '아직 안 나왔다'와 '0kg 나왔다'는 다른 말이고,
                #   비어 있는 배치는 수율에서 통째로 빠져야 한다(분모도 같이).
                doc, bad = {}, []
                for k, v in _rows.items():
                    k = norm_batch(k)
                    if v is None or str(v).strip() == "":
                        continue
                    try:
                        f = float(v)
                    except (TypeError, ValueError):
                        bad.append(str(k)); continue
                    if f < 0 or f != f or f in (float("inf"), float("-inf")):
                        bad.append(str(k)); continue
                    doc[str(k)] = round(f, 1)
                if bad:
                    self._send(400, json.dumps({"error": "숫자가 아닌 값: " + ", ".join(sorted(set(bad))[:5])},
                                               ensure_ascii=False), "application/json", raw=True); return
                ST.put_doc(BPROD_DOC, doc)
                reload_data()                      # 월별 수율이 바로 따라오게
                self._send(200, json.dumps({"ok": True, "n": len(doc)}), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/prod_daily":          # 일자별 생산·출하 실적 저장
            try:
                _n = int(self.headers.get("Content-Length", 0))
                body = json.loads(self.rfile.read(_n).decode("utf-8")) if _n else {}
                _rows = body.get("rows")
                if not isinstance(_rows, dict):
                    self._send(400, json.dumps({"error": "rows 가 사전이어야 합니다"}), "application/json"); return
                # **빈 칸은 저장하지 않는다** — 생산 칸을 비우면 자동값으로 돌아가야 하고,
                #   0 을 적어 두면 '그날 하나도 안 만들었다'는 다른 뜻이 된다.
                doc, bad = {}, []
                for k, cell in _rows.items():
                    if not isinstance(cell, dict):
                        continue
                    keep = {}
                    for f in ("p", "s"):
                        v = cell.get(f)
                        if v is None or str(v).strip() == "":
                            continue
                        try:
                            fv = float(v)
                        except (TypeError, ValueError):
                            bad.append(k); continue
                        if fv < 0 or fv != fv or fv in (float("inf"), float("-inf")):
                            bad.append(k); continue
                        keep[f] = round(fv, 1)
                    if keep:
                        doc[str(k)] = keep
                if bad:
                    self._send(400, json.dumps({"error": "숫자가 아닌 값: " + ", ".join(sorted(set(bad))[:5])},
                                               ensure_ascii=False), "application/json", raw=True); return
                _cy = body.get("carry")
                if isinstance(_cy, dict):
                    _c2 = {}
                    for y, v in _cy.items():
                        try:
                            _c2[str(y)] = round(float(v), 1)
                        except (TypeError, ValueError):
                            pass
                    if _c2:
                        doc["_carry"] = _c2
                ST.put_doc(DAILY_DOC, doc)
                reload_data()                      # 판매실적 월 합계가 제품 재고로 바로 흘러가게
                self._send(200, json.dumps({"ok": True, "n": len(doc)}), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/settings":            # 저장소 설정 표 고치기(현장 이름·태그)
            try:
                # 몸통은 **여기서 읽는다.** 이 창구들은 각자 읽는 구조라, 다른 창구가 만든
                #   변수를 빌려 쓰면 이름은 그럴듯한데 실행하면 NameError 로 500 이 난다.
                _n = int(self.headers.get("Content-Length", 0))
                payload = json.loads(self.rfile.read(_n).decode("utf-8")) if _n else {}
                _nm = payload.get("name")
                if _nm not in ("site_names", "trend_tags", "trend_batch", "entry_tags"):
                    self._send(400, json.dumps({"error": "고칠 수 없는 이름"}), "application/json", raw=True); return
                _rows = payload.get("rows")
                if not isinstance(_rows, list):
                    self._send(400, json.dumps({"error": "rows 가 목록이어야 합니다"}), "application/json", raw=True); return
                ST.put_doc(_nm, _rows)
                if _nm == "site_names":
                    global SITE_TERMS
                    SITE_TERMS = load_site_names()
                self._send(200, json.dumps({"ok": True, "n": len(_rows)}), "application/json", raw=True)
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}), "application/json", raw=True)
        elif u.path == "/api/mask":                # 마스킹 켜고 끄기 — 파일로 남겨 재기동해도 유지
            if os.environ.get("DEMO"):             # 공개 데모에서는 끄기 금지 — 누구나 여는 주소다
                self._send(403, json.dumps({"error": "데모에서는 마스킹을 끌 수 없습니다", "on": True}), "application/json", raw=True); return
            try:
                n = int(self.headers.get("Content-Length", 0))
                payload = json.loads(self.rfile.read(n).decode("utf-8")) if n else {}
                self._send(200, json.dumps({"on": mask_set(payload.get("on"))}), "application/json", raw=True)
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}), "application/json", raw=True)
        elif u.path == "/api/plan_save":           # '저장' 버튼 — 확정 계획을 파일로(새로고침·재기동에도 유지)
            # 받는 값: fwd(간트 블록)·monthly(월별 KPI)·blk(Event 목록)·mode. Event를 함께 저장해야
            #   저장 안 한 Event는 새로고침 때 사라지고, 저장한 Event만 계획과 같이 남는 구분이 생긴다.
            try:
                n = int(self.headers.get("Content-Length", 0))
                payload = json.loads(self.rfile.read(n).decode("utf-8")) if n else {}
                # 경보가 읽는 값은 여기 목록에 있어야 저장을 거쳐 살아남는다 — 빠뜨리면 화면에선
                #   맞게 보이다가 저장 뒤 조용히 사라진다(b_pending = 발동 못 받은 제품B 예약).
                _fwd, _blk = payload.get("fwd"), payload.get("blk")
                if not isinstance(_fwd, list) or not all(isinstance(b, dict) and "lane" in b and "start" in b and "end" in b for b in _fwd) \
                        or (_blk is not None and not isinstance(_blk, list)):
                    self._send(400, json.dumps({"error": "계획 저장 형식이 맞지 않습니다(fwd 는 lane/start/end 를 가진 목록, blk 는 목록)"}, ensure_ascii=False), "application/json")
                    return
                keep = {k: payload.get(k) for k in ("fwd", "monthly", "blk", "mode", "cur_month",
                                                    "wip", "pre_util", "manual", "b_pending", "waits", "stuck", "carry_old")}
                keep["data_id"] = _data_id()   # 어느 데이터 세계의 계획인지 — 재생성 뒤 낡은 계획 무효화 근거
                _saved_plan_save(keep)
                HISTORY["saved_plan"] = _plan_drop_stale(keep)   # 다음 /api/history부터 바로 반영
                self._send(200, json.dumps({"ok": True}), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/manual":              # 수동 배치 목록 저장(화면에서 추가·삭제한 결과 전체)
            # 호출: 월별 계획 vs 실적 탭 '계획 편집'에서 배치를 넣거나 뺐을 때.
            try:
                n = int(self.headers.get("Content-Length", 0))
                payload = json.loads(self.rfile.read(n).decode("utf-8")) if n else {}
                # 응답에 rows(저장된 목록)와 dropped(뺀 항목·사유)가 함께 들어간다 — 화면이 사유를 띄운다
                self._send(200, json.dumps(_manual_save(payload.get("rows")), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/exclude":             # 배치 빼기/되돌리기 — 저장하고 데이터를 다시 읽는다
            # 받는 값: batches(뺄 배치 이름 목록, 통째로 교체). 돌려주는 값: 새 목록과 배치 요약.
            try:
                ln = int(self.headers.get("Content-Length", 0))
                payload = json.loads(self.rfile.read(ln).decode("utf-8")) if ln else {}
                names = {_excl_base(x) for x in (payload.get("batches") or []) if str(x).strip()}
                steps = {str(x) for x in (payload.get("steps") or []) if str(x).strip()}
                # 화면은 목록에 선 것만 안다 — 목록에 없는 막대를 가리키는 지난 결정(다른 곳에서 정한 것)은 지우지 않고 그대로 둔다
                _ob, _os = load_excluded()
                _kb = {_excl_base(b.get("batch")) for b in ACT_ALL}
                _ks = {_blk_key(b) for b in ACT_ALL}
                names |= {x for x in _ob if x not in _kb}
                steps |= {x for x in _os if x not in _ks}
                save_excluded(names, steps)
                reload_data()                      # 뺀 것을 반영해 전 화면 데이터를 다시 만든다
                self._send(200, json.dumps(batch_overview(), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps(dict(error=str(e)), ensure_ascii=False), "application/json")
        elif u.path == "/api/autorule":            # 자동 제외 기준(시간)을 바꾼다
            # 받는 값: long_h(막대)·drain_h(대기). '너무 길다'의 기준은 현장마다 달라
            #   코드에 박아 두면 매번 고쳐 달라는 말이 된다.
            try:
                ln = int(self.headers.get("Content-Length", 0))
                p = json.loads(self.rfile.read(ln).decode("utf-8")) if ln else {}
                cur = load_auto_rules()
                if p.get("freeze"):
                    freeze_auto_rules()          # 지금 상태로 굳히고 자동을 끈다
                else:
                    save_auto_rules(p.get("long_h") or cur["long_h"], p.get("drain_h") or cur["drain_h"],
                                    auto_drain=p.get("auto_drain"), auto_drop=p.get("auto_drop"))
                reload_data()
                self._send(200, json.dumps(batch_overview(), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps(dict(error=str(e)), ensure_ascii=False), "application/json")
        elif u.path == "/api/keep":                # 자동으로 뺀 것을 되살린다
            # 받는 값: batches·steps(되살릴 목록, 통째로 교체).
            #   자동 규칙(번호 없음·긴 막대)은 뭉툭해서 필요한 것까지 뺄 수 있다. 그때 푸는 길이다 —
            #   규칙을 느슨하게 만드는 대신 예외를 사람이 지목하게 한다.
            try:
                ln = int(self.headers.get("Content-Length", 0))
                payload = json.loads(self.rfile.read(ln).decode("utf-8")) if ln else {}
                save_keeps({norm_batch(x) for x in (payload.get("batches") or []) if str(x).strip()},
                           {_norm_key(x) for x in (payload.get("steps") or []) if str(x).strip()})
                reload_data()
                self._send(200, json.dumps(batch_overview(), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps(dict(error=str(e)), ensure_ascii=False), "application/json")
        elif u.path == "/api/doubt":               # 판단 필요 — 겹치는 두 기록·같은 번호 두 번 중 어느 쪽이 진짜인지 고른다
            # 받는 값: key(쌍 열쇠 — /api/batches 의 doubts.rows[].key) · pick('a'·'b' 그쪽만 · 'both' 둘 다 진짜 · 'reset' 결정 풀기).
            #   한쪽만 고르면 다른 쪽 막대가 빠진다(batch_exclude 의 steps — '이 공정만 빼기'와 같은 자리). 돌려주는 값은 /api/batches 와 같다.
            try:
                ln = int(self.headers.get("Content-Length", 0))
                payload = json.loads(self.rfile.read(ln).decode("utf-8")) if ln else {}
                doubt_apply(str(payload.get("key") or ""), str(payload.get("pick") or ""))
                reload_data()
                self._send(200, json.dumps(batch_overview(), ensure_ascii=False), "application/json")
            except ValueError as e:
                self._send(400, json.dumps(dict(error=str(e)), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps(dict(error=str(e)), ensure_ascii=False), "application/json")
        elif u.path == "/api/drain":               # 드레인 표시 — 중간에 빼낸 공정을 손으로 찍는다
            # 받는 값: keys(드레인으로 볼 대기 구간 열쇠 목록, 통째로 교체).
            #   기준시간(DRAIN_WAIT_H)을 넘긴 것은 찍지 않아도 자동으로 드레인이 된다 —
            #   여기 찍는 것은 그보다 짧은데도 실제로는 빼낸 자리다.
            try:
                ln = int(self.headers.get("Content-Length", 0))
                payload = json.loads(self.rfile.read(ln).decode("utf-8")) if ln else {}
                keys = {_norm_key(x) for x in (payload.get("keys") or []) if str(x).strip()}
                save_drains(keys, payload.get("why") if isinstance(payload.get("why"), dict) else None)
                reload_data()                      # 대기·WIP 를 다시 세어 화면 전체에 반영
                self._send(200, json.dumps(batch_overview(), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps(dict(error=str(e)), ensure_ascii=False), "application/json")
        elif u.path == "/api/entry_fix":           # 배치 기록의 배치 번호 고치기 — 원시값은 두고 읽을 때만 바꾼다. batch_no 가 비면 고친 것을 푼다
            try:
                ln = int(self.headers.get("Content-Length", 0))
                p = json.loads(self.rfile.read(ln).decode("utf-8")) if ln else {}
                k = str(p.get("key") or "").strip()
                if k.count("|") != 2:
                    self._send(400, json.dumps({"error": "열쇠가 없습니다"}), "application/json", raw=True); return
                v = norm_batch(str(p.get("batch_no") or "").strip())
                if v and "#" not in v:            # 번호만 적었으면 그 기록이 적힌 해의 접두(배치번호 태그와 같은 자)
                    try:
                        v = "%02d#%s" % (int(k.split("|")[2][:4]) % 100, v)
                    except ValueError:
                        pass
                fx = ST.doc(ENTRY_FIX_DOC)
                fx = dict(fx) if isinstance(fx, dict) else {}
                if v:
                    fx[k] = v
                else:
                    fx.pop(k, None)
                ST.put_doc(ENTRY_FIX_DOC, fx)
                reload_data()
                self._send(200, json.dumps({"ok": True, "key": k, "batch_no": v}, ensure_ascii=False), "application/json", raw=True)
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}), "application/json", raw=True)
        elif u.path == "/api/rename":              # 배치번호 정정 — 원본은 두고 읽을 때만 바꾼다
            # 받는 값: from(지금 이름)·to(바른 번호). to 가 비면 정정을 취소한다(원래 이름으로 돌아간다).
            #
            # **번호를 못 읽은 기록(`nan…`)에는 호기까지 줄 수 있다.** 그 기록은 점유 하나라
            #   '이 막대가 26#33 의 B호기다'라고 지목하는 것이 유일한 길이고, 호기를 안 주면
            #   이름만 바뀐 채 엉뚱한 줄에 남는다. 다른 배치는 호기를 떼고 받는다 —
            #   26#32 를 26#40 으로 고치면 A분·B분이 **각자 자기 호기를 지킨 채** 번호만 바뀐다.
            try:
                ln = int(self.headers.get("Content-Length", 0))
                p = json.loads(self.rfile.read(ln).decode("utf-8")) if ln else {}
                src_ = _excl_base(p.get("from"))
                _to = norm_batch(p.get("to") or "")   # 바른 번호도 대문자로
                if _to and "#" not in _to:            # 번호만 적으면 그 배치의 해 접두 — 정정하는 곳(배치 정리 · 특이사항 표)이 모두 이 한 곳을 지난다
                    _to = _year_prefix_of(src_) + _to
                dst = _to if _nonum_name(src_) else _excl_base(_to)
                m = load_renames()
                # 이미 정정된 이름을 또 고치면 **원본 키**를 갈아끼워야 한다 —
                #   새 키를 만들면 원본이 두 번 매핑돼 되돌릴 길이 끊긴다.
                # 저장된 바른 이름에는 호기가 붙어 있을 수 있다(번호 없던 기록에 준 것) —
                #   찾을 때 호기를 떼고만 보면 그 짝을 못 찾아 **되돌리기가 안 먹는다**.
                keys = [k for k, v in m.items() if v == src_ or _excl_base(v) == src_]                     or ([src_] if src_ else [])
                for k in keys:
                    if dst and dst != k:
                        m[k] = dst
                    else:
                        m.pop(k, None)             # 원래 이름으로 되돌리기
                save_renames(m)
                reload_data()
                self._send(200, json.dumps(batch_overview(), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps(dict(error=str(e)), ensure_ascii=False), "application/json")
        elif u.path == "/api/memo":                # 메모 저장 — 저장할 때마다 이력이 한 건씩 쌓인다
            # 호출: 공정 메모·작업지시서 지시사항의 '저장' 버튼.
            # 받는 값: key(어느 화면의 메모인지)·text(내용). 돌려주는 값: 그 화면의 전체 이력.
            try:
                n = int(self.headers.get("Content-Length", 0))
                payload = json.loads(self.rfile.read(n).decode("utf-8")) if n else {}
                key = str(payload.get("key") or "memo")
                self._send(200, json.dumps(_memo_add(key, payload.get("text"), payload.get("date")), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        else:     # 위에 없는 POST 주소 = 그런 창구는 없다고 응답(404)
            self._send(404, json.dumps({"error": "not found"}), "application/json")

    # ── GET 요청 처리 (do_GET = "조회" — 값을 바꾸지 않고 데이터를 읽어서 돌려주는 요청 담당) ──
    # 화면의 거의 모든 탭이 열릴 때/버튼을 누를 때 이 아래 elif 목록 중 하나가 실행된다.
    # 공통 패턴: u = 요청 주소 분석(경로 + ?뒤의 조건값들) → 해당 계산/조회 함수 호출 →
    #           json.dumps(파이썬 데이터 → 브라우저가 읽는 글자 형식으로 변환) → self._send로 전송.
    # 데이터분석 계열(/api/analysis*) 라우트들은 전부 분석 모듈(ANALYSIS — sklearn)이 꺼져 있으면 까닭(ANALYSIS_WHY)만 돌려준다.
    # do_GET = 브라우저가 어떤 주소를 요청할 때 자동으로 실행되는 함수(GET = '읽어만 간다'는 뜻).
    def do_GET(self):
        self.path = _unprefix(self.path)   # 공유 주소의 앞경로를 걷어 낸다
        u = urlparse(self.path)      # u = 요청 주소를 쪼갠 것. u.path = 창구 주소, u.query = ?뒤의 조건값들.
        # ── 이 아래 20여 개의 elif가 전부 같은 구조다. 이 첫 두 개에서 구조를 익히면 나머지는 '주소만 다른 반복'이다:
        #     ① u.path(주소)가 맞는지 확인 → ② (필요하면) 조건값을 꺼내고 담당 함수 호출 →
        #     ③ json.dumps로 결과를 글자로 → ④ self._send(200, ...)로 브라우저에 전송. 오류 대비로 try/except로 감싼다.
        # 실적 원본이 바뀌었으면 먼저 다시 읽는다. 사내망에서는 실적 가져오기를 돌릴 때마다 이 파일이 새로 써진다.
        #   비용은 평소에 '파일 시각 하나 읽기'뿐이라 창구마다 걸어도 부담이 없다.
        try:
            refresh_if_changed()
        except Exception:
            pass                       # 다시 읽다 실패해도 이미 들고 있는 데이터로 답한다
        if u.path == "/api/history":   # 화면 초기 로딩용 창구
            # 호출: 화면(React)이 처음 열릴 때 딱 한 번 — 초기 데이터를 통째로 받아간다.
            # 돌려주는 값: HISTORY 전체(대시보드 집계·배치 일정·재고·품질·설정 등 거의 모든 초기 화면 데이터).
            # (이 창구는 조건값이 필요 없고 오류 위험도 낮아 try 없이 바로 HISTORY를 글자로 바꿔 보낸다.)
            _mes_now_live()                     # 수집 상태는 지금 시각으로(파일 속 값은 수집 순간의 것)
            self._send(200, json.dumps(HISTORY, ensure_ascii=False), "application/json")
        elif u.path == "/api/tag_series":    # 태그 탭 — 누른 태그 하나의 최근 값(10분 평균)을 사내 DB 에서 바로 읽는다(읽기만)
            try:
                q = parse_qs(u.query)
                self._send(200, json.dumps(tag_series((q.get("tag") or [""])[0], (q.get("table") or [""])[0], (q.get("days") or ["7"])[0]),
                                           ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(200, json.dumps({"error": "못 읽음 — %s" % e}, ensure_ascii=False), "application/json")
        elif u.path == "/api/ship":          # 출하 탭 — 캔 줄·배치별·월별·출하처별·지표·설정·올린 기록(엑셀 경로가 적혀 있으면 바뀐 파일을 먼저 다시 읽는다)
            try:
                ship_refresh_if_changed()
                self._send(200, json.dumps(ship_view(), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}, ensure_ascii=False), "application/json")
        elif u.path == "/api/qc/cfg":        # 품질 데이터 › 설정·탭 줄 — 경로·지난번 고른 시트·상태·올린 기록·판(엑셀 경로가 적혀 있으면 바뀐 파일을 먼저 다시 읽는다)
            try:
                qc_refresh_if_changed()
                self._send(200, json.dumps(qc_info(), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}, ensure_ascii=False), "application/json")
        elif u.path == "/api/trace":         # 출하 탭 '추적' — 배치·캔·원재료 Lot 하나로 원재료 → 공정 → 최종 Tank 분석 → 캔·출하처를 잇는다(영향 범위)
            try:
                q = parse_qs(u.query)
                self._send(200, json.dumps(trace_view((q.get("q") or [""])[0]), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}, ensure_ascii=False), "application/json")
        elif u.path == "/api/plant":         # 6공장 통합 현황(plant.html) — 제품별 생산·배치 기록·재고·공정 현황(정제품)·폐수/유틸리티
            try:
                self._send(200, json.dumps(plant_view(), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}, ensure_ascii=False), "application/json")
        elif u.path == "/api/plant/xlsx":    # 6공장 통합 현황 → 현장 일일 보고 엑셀(Daily Report · Utility · 생산실적 · 배치 시트)
            # 같은 자료(plant_view)로 만든다 — 마스킹이 켜져 있으면 엑셀 글자도 가린다(JSON 과 같은 표)
            try:
                from urllib.parse import quote as _q
                data, fname = PLANT_X.build(plant_view(), mk=(mask_text if mask_on() else None))
                self.send_response(200)
                self.send_header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
                self.send_header("Content-Disposition", "attachment; filename=\"%s\"; filename*=UTF-8''%s"
                                 % (fname.encode("ascii", "ignore").decode() or "daily_report.xlsx", _q(fname)))
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(data)
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}, ensure_ascii=False), "application/json")
        elif u.path == "/api/equip":         # 공정 데이터 '설비 가동' 탭 — 설비마다 달마다 가동·대기·정비 시간과 성능·수율 밑감
            try:
                self._send(200, json.dumps(equip_view(), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}, ensure_ascii=False), "application/json")
        elif u.path == "/api/tag_catalog":   # 공정 데이터 '태그' 탭 — 설비마다 그 설비의 태그 전부(대시보드가 쓰는 것에 체크)
            try:
                self._send(200, json.dumps(tag_catalog_view(), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}), "application/json", raw=True)
        elif u.path == "/api/trend":   # 세부 공정 그래프의 실측 곡선 한 개 — 고르는 규칙은 trend_answer 한 곳에만
            _q = parse_qs(u.query)
            try:
                _t0 = float((_q.get("t0") or ["nan"])[0])
            except ValueError:
                _t0 = float("nan")
            self._send(200, json.dumps(trend_answer((_q.get("batch") or [""])[0], (_q.get("lane") or [""])[0],
                                                    (_q.get("stream") or [""])[0], _t0, (_q.get("step") or [""])[0]),
                                       ensure_ascii=False), "application/json")
        elif u.path == "/api/stamp":      # 무엇이 언제 바뀌었나 — 화면이 자주 묻는 아주 작은 답
            # 화면은 이 두 값만 자주 보고, **달라졌을 때만** /api/history 를 받아 간다.
            #   주기마다 자료를 통째로 받으면 대부분 같은 값인데도 화면을 다시 그리게 되고,
            #   그때 입력 중이던 칸이 되돌아간다. 답이 작아 자주 물어도 부담이 없다.
            #   src = 실적 원본 파일(수집이 돌 때만 바뀐다) · db = 저장소(사람이 저장할 때만 바뀐다).
            #   저장소를 함께 보는 이유: 다른 창에서 설정을 고쳐도 이 창이 따라오게.
            self._send(200, json.dumps({"src": round(_src_stamp(), 3),
                                        "db": round(_store_stamp(), 3)}), "application/json", raw=True)
        elif u.path == "/api/settings":   # 저장소에 든 설정 표(현장 이름·태그) 읽기
            # 화면에서 고치게 하려고 내려보낸다. **저장소가 단일 출처다** — 파일로 흩어 두면
            #   무엇이 진짜인지 흐려지고 사내망에서는 고칠 길도 없다.
            self._send(200, json.dumps({
                "site_names": ST.doc(SITE_DOC) or SITE_SEED,
                # 저장소가 비었으면 **공정 정의의 기본값**을 보여 준다 — 수집기를 한 번도
                #   안 돌린 상태에서도 화면에서 미리 고칠 수 있게(고치면 저장소에 들어간다).
                "trend_tags": PROC.merge_series(ST.doc("trend_tags")),
                "trend_batch": ST.doc("trend_batch") or PROC.TREND_BATCH,
                # 배치 기록 태그(초류 리턴·추가 CAN·Flushing·CpH 투입·충진) — 공정·호기·구분은 코드가 정하고 태그·표 이름만 고친다
                "entry_tags": PROC.entry_defs(ST.doc("entry_tags")),
                "entry_kinds": PROC.ENTRY_KINDS,
                "tag_state": _tag_state(),
            }, ensure_ascii=False), "application/json", raw=True)
        elif u.path == "/api/mask":   # 마스킹 상태와 용어표
            # 이 창구만 마스킹을 건너뛴다(raw) — 용어표 자체가 자기 자신에게 바뀌면 표가 망가진다.
            # 화면은 이 표를 받아 자기 고정 이름표(설비명·세부 스텝)에 같은 규칙으로 적용한다.
            # 공개 데모에서는 용어표를 내리지 않는다 — 표 자체가 실명 목록이다.
            #   화면 번들은 배포 단계에서 이미 치환돼 있어 표 없이도 가려져 있다(make_deploy.py).
            _terms = [] if os.environ.get("DEMO") else MASK_TERMS
            # 현장 이름표도 같이 내린다 — 화면의 고정 이름표(설비·원재료 카드)도 서버와 같은
            #   이름을 써야 한다. 공개 데모에서는 내리지 않는다(표 자체가 실명 목록이다).
            _site = [] if os.environ.get("DEMO") else SITE_TERMS
            self._send(200, json.dumps({"on": mask_on(), "demo": bool(os.environ.get("DEMO")),
                                        "terms": _terms, "site": _site}, ensure_ascii=False),
                       "application/json", raw=True)
        elif u.path == "/api/analysis/batches":   # 분석 선택 UI용 — 배치 목록
            # 호출: 데이터분석 탭에서 배치를 직접 선택하는 UI(칩 목록)를 그릴 때.
            try:      # 목록 조회 중 오류가 나도 서버가 죽지 않게 감싼다
                if not _analysis_ready():   # 분석 모듈이 꺼져 있으면(1분에 한 번 다시 불러 본다) 까닭만 보낸다
                    self._send(200, json.dumps({"error": ANALYSIS_WHY}, ensure_ascii=False), "application/json"); return
                self._send(200, json.dumps(ANALYSIS.list_batches(), ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/analysis/relation":   # 관계 분석 — 입력 스텝 컬럼 → 타깃 스텝 지표 (군내/군간/A·B그룹)
            # 호출: 데이터분석 탭 '영향 변수 분석'. 받는 값: in_step/in_cols(원인으로 볼 스텝·컬럼들),
            # tgt_step/tgt_metric(영향받는 결과 지표). 돌려주는 값: 상관관계·RF중요도·산점도용 데이터.
            try:      # 분석 계산 중 오류가 나도 서버가 죽지 않게 감싼다
                if not _analysis_ready():   # 분석 모듈이 꺼져 있으면(1분에 한 번 다시 불러 본다) 계산 대신 까닭만 보낸다
                    self._send(200, json.dumps({"error": ANALYSIS_WHY}, ensure_ascii=False), "application/json"); return
                # ── 조건값(?뒤) 꺼내는 기본 패턴 — 아래 다른 analysis 창구들도 전부 이 방식이다 ──
                q = parse_qs(u.query)   # 주소 뒤 조건값들 → {'이름':['값'], ...} 형태
                def _int2(k):
                    """조건값 하나를 정수로 꺼낸다. 없으면 None(=지정 안 함)."""
                    v = q.get(k, [None])[0]
                    return int(v) if v not in (None, "") else None
                ic = q.get("in_cols", [""])[0]   # ic = 원인으로 볼 항목 이름들이 콤마로 이어진 글자
                in_cols = [c for c in ic.split(",") if c] if ic else None   # 콤마로 잘라 목록으로(없으면 전체 사용)
                res = ANALYSIS.analyze_relation(
                    in_step=q.get("in_step", ["synth"])[0], in_cols=unmask_cols(in_cols),
                    in_from=_int2("in_from"), in_to=_int2("in_to"),
                    tgt_step=q.get("tgt_step", ["pre"])[0], tgt_metric=unmask_col(q.get("tgt_metric", [None])[0]),
                    tgt_from=_int2("tgt_from"), tgt_to=_int2("tgt_to"))
                self._send(200, json.dumps(res, ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/analysis/fail":       # 배치 실패 분석 — 규격 미달 지표 + 원인(입력변수 z-score)
            # 호출: 데이터분석 탭 '배치 원인 분석'에서 배치 1개만 선택했을 때(단일 진단).
            # 받는 값: batch(배치번호). 돌려주는 값: 그 배치가 규격을 벗어난 지표 + 원인 후보(투입값 편차).
            try:      # 분석 계산 중 오류가 나도 서버가 죽지 않게 감싼다
                if not _analysis_ready():   # 분석 모듈이 꺼져 있으면(1분에 한 번 다시 불러 본다) 계산 대신 까닭만 보낸다
                    self._send(200, json.dumps({"error": ANALYSIS_WHY}, ensure_ascii=False), "application/json"); return
                q = parse_qs(u.query)   # 주소 뒤 조건값(batch=진단할 배치 이름 또는 시작 순 번호)
                self._send(200, json.dumps(ANALYSIS.analyze_fail(q.get("batch", [""])[0]), ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/analysis/maker":      # 제조사 비교 — BOM(maker) × 품질지표, 투입비중 가중
            # 호출: 데이터분석 탭 '제조사별 비교'. 받는 값: mat(원재료 종류)·metric/metrics(볼 지표들).
            # 돌려주는 값: 제조사(A/B/C사)별 투입비중 가중 평균 품질 비교표.
            try:      # 분석 계산 중 오류가 나도 서버가 죽지 않게 감싼다
                if not _analysis_ready():   # 분석 모듈이 꺼져 있으면(1분에 한 번 다시 불러 본다) 계산 대신 까닭만 보낸다
                    self._send(200, json.dumps({"error": ANALYSIS_WHY}, ensure_ascii=False), "application/json"); return
                q = parse_qs(u.query)
                def _i(k):
                    """주소 뒤 조건값(?from=40 같은 것) 하나를 정수로 꺼낸다. 값이 없으면 None(=지정 안 함)."""
                    v = q.get(k, [None])[0]
                    return int(v) if v not in (None, "") else None   # 빈 값이면 '조건 없음'으로 취급
                mts = unmask_cols([x for x in q.get("metrics", [""])[0].split(",") if x])   # 볼 지표들(콤마로 온 것을 목록으로)
                res = ANALYSIS.analyze_maker(mat=name_back(q.get("mat", [""])[0], list(ANALYSIS.META.get("mats") or [])),
                                             metric=unmask_col(q.get("metric", [""])[0]),
                                             metrics=mts or None, b_from=_i("from"), b_to=_i("to"))
                self._send(200, json.dumps(res, ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/analysis/hilo":       # 특정 분석값 — 그 지표 상/하위 배치 갈라 무엇이 다른지
            # 호출: 데이터분석 탭 '상·하위 배치 비교'. 받는 값: metric(기준 지표)·pct(상/하위 비율).
            # 돌려주는 값: 상위군 vs 하위군의 원인 후보(투입·공정) 차이 + 동반 품질(참고) 분리 결과.
            try:      # 분석 계산 중 오류가 나도 서버가 죽지 않게 감싼다
                if not _analysis_ready():   # 분석 모듈이 꺼져 있으면(1분에 한 번 다시 불러 본다) 계산 대신 까닭만 보낸다
                    self._send(200, json.dumps({"error": ANALYSIS_WHY}, ensure_ascii=False), "application/json"); return
                q = parse_qs(u.query)
                def _i(k):
                    """주소 뒤 조건값(?from=40 같은 것) 하나를 정수로 꺼낸다. 값이 없으면 None(=지정 안 함)."""
                    v = q.get(k, [None])[0]
                    return int(v) if v not in (None, "") else None   # 빈 값이면 '조건 없음'으로 취급
                thr_raw = q.get("thr", [None])[0]   # 사용자가 상/하위를 가를 기준값을 직접 넣었으면 그 값(글자)
                res = ANALYSIS.analyze_hilo(metric=unmask_col(q.get("metric", ["d3_color"])[0]), pct=int(q.get("pct", ["30"])[0]),
                                            thr=(float(thr_raw) if thr_raw not in (None, "") else None),
                                            b_from=_i("from"), b_to=_i("to"))
                self._send(200, json.dumps(res, ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/analysis/multi":      # 다중 타깃 — 타깃별 영향 TOP + 입력×타깃 상관표
            # 받는 값: in_cols(원인 후보 컬럼들)·tgts(동시에 볼 결과 지표 여러 개).
            # 돌려주는 값: 지표별 영향 TOP 변수 + 상관표(보조 분석용).
            try:      # 분석 계산 중 오류가 나도 서버가 죽지 않게 감싼다
                if not _analysis_ready():   # 분석 모듈이 꺼져 있으면(1분에 한 번 다시 불러 본다) 계산 대신 까닭만 보낸다
                    self._send(200, json.dumps({"error": ANALYSIS_WHY}, ensure_ascii=False), "application/json"); return
                q = parse_qs(u.query)
                def _i(k):
                    """주소 뒤 조건값(?from=40 같은 것) 하나를 정수로 꺼낸다. 값이 없으면 None(=지정 안 함)."""
                    v = q.get(k, [None])[0]
                    return int(v) if v not in (None, "") else None   # 빈 값이면 '조건 없음'으로 취급
                ic = [x for x in q.get("in_cols", [""])[0].split(",") if x]   # 원인 후보로 볼 항목들
                ts = [x for x in q.get("tgts", [""])[0].split(",") if x]      # 동시에 볼 결과 지표들
                res = ANALYSIS.analyze_multi(in_cols=unmask_cols(ic) or None, tgts=unmask_cols(ts), b_from=_i("from"), b_to=_i("to"))
                self._send(200, json.dumps(res, ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/analysis/change":     # 변경 전후 — 전 항목(품질·공정·원재료) t검정 스캔
            # 호출: 데이터분석 탭 '변경 전후 비교'(예: 원료 Lot 교체 전/후 배치를 직접 골라서 비교).
            # 받는 값: pre/post(변경 전/후 배치번호들)·cols(비교할 항목). 돌려주는 값: 항목별 t검정(p값) 결과.
            try:      # 분석 계산 중 오류가 나도 서버가 죽지 않게 감싼다
                if not _analysis_ready():   # 분석 모듈이 꺼져 있으면(1분에 한 번 다시 불러 본다) 계산 대신 까닭만 보낸다
                    self._send(200, json.dumps({"error": ANALYSIS_WHY}, ensure_ascii=False), "application/json"); return
                q = parse_qs(u.query)
                def _i(k):
                    """주소 뒤 조건값(?from=40 같은 것) 하나를 정수로 꺼낸다. 값이 없으면 None(=지정 안 함)."""
                    v = q.get(k, [None])[0]
                    return int(v) if v not in (None, "") else None   # 빈 값이면 '조건 없음'으로 취급
                pn = [x for x in q.get("pre", [""])[0].split(",") if x]    # 변경 '전' 배치번호들
                qn = [x for x in q.get("post", [""])[0].split(",") if x]   # 변경 '후' 배치번호들
                cn = unmask_cols([x for x in q.get("cols", [""])[0].split(",") if x])   # 비교할 항목들(비면 전체 항목)
                res = ANALYSIS.analyze_change(pre_nums=pn, post_nums=qn, cols=cn or None)
                self._send(200, json.dumps(res, ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/analysis/purif":      # 정제 전후 비교 — 단계별 개선
            # 호출: 데이터분석 탭 '정제 단계 분석'. 받는 값: metric(볼 지표)·s1/s2(비교할 두 정제 단계, 예 Pre→3차).
            # 돌려주는 값: 정제 단계를 거치며 그 지표가 얼마나 좋아지는지(제거율) 요약.
            try:      # 분석 계산 중 오류가 나도 서버가 죽지 않게 감싼다
                if not _analysis_ready():   # 분석 모듈이 꺼져 있으면(1분에 한 번 다시 불러 본다) 계산 대신 까닭만 보낸다
                    self._send(200, json.dumps({"error": ANALYSIS_WHY}, ensure_ascii=False), "application/json"); return
                q = parse_qs(u.query)
                def _i(k):
                    """주소 뒤 조건값(?from=40 같은 것) 하나를 정수로 꺼낸다. 값이 없으면 None(=지정 안 함)."""
                    v = q.get(k, [None])[0]
                    return int(v) if v not in (None, "") else None   # 빈 값이면 '조건 없음'으로 취급
                # 단계는 이름이 곧 열쇠라 화면이 돌려보낸 꼴(가린 이름·현장 이름)을 후보에서 되찾는다 · 축(품질 분석 지점 / 정제 수지 차수)도 넘긴다 —
                #   안 넘기면 '전체 지표(요약)'가 늘 첫 축으로 계산된다
                _st = [s["key"] for a in (ANALYSIS.META.get("stage_axes") or []) for s in a.get("stages") or []]
                res = ANALYSIS.analyze_purif(metric=unmask_col(q.get("metric", ["all"])[0]), s1=name_back(q.get("s1", [""])[0], _st),
                                             s2=name_back(q.get("s2", [""])[0], _st), b_from=_i("from"), b_to=_i("to"),
                                             axis=q.get("axis", [None])[0])
                self._send(200, json.dumps(res, ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/analysis/stats":      # 지표 분포 요약 — 값 기준 잡을 때 참고
            # 호출: 상·하위 배치 비교 화면의 '값 분포 참고' 패널. 받는 값: metric(지표)·from/to(배치 범위).
            # 돌려주는 값: 그 지표의 평균·표준편차 등 분포 요약(기준값을 정할 때 참고용).
            try:      # 분석 계산 중 오류가 나도 서버가 죽지 않게 감싼다
                if not _analysis_ready():   # 분석 모듈이 꺼져 있으면(1분에 한 번 다시 불러 본다) 계산 대신 까닭만 보낸다
                    self._send(200, json.dumps({"error": ANALYSIS_WHY}, ensure_ascii=False), "application/json"); return
                q = parse_qs(u.query)
                def _i(k):
                    """주소 뒤 조건값(?from=40 같은 것) 하나를 정수로 꺼낸다. 값이 없으면 None(=지정 안 함)."""
                    v = q.get(k, [None])[0]
                    return int(v) if v not in (None, "") else None   # 빈 값이면 '조건 없음'으로 취급
                res = ANALYSIS.metric_stats(metric=unmask_col(q.get("metric", ["d3_color"])[0]), b_from=_i("from"), b_to=_i("to"))
                self._send(200, json.dumps(res, ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/manual":              # 사람이 직접 꽂은 배치 목록
            self._send(200, json.dumps({"rows": _manual_load()}, ensure_ascii=False), "application/json")
        elif u.path == "/api/alarm_ack":           # 해제한 경보 열쇠 — 머리줄 경보가 SPC 이탈 중 이것들은 뺀다
            self._send(200, json.dumps({"keys": _ack_keys()}, ensure_ascii=False), "application/json")
        elif u.path == "/api/memo":                # 그 화면의 메모 이력(저장할 때마다 한 건씩 쌓인 기록)
            # 호출: 공정 메모·작업지시서 지시사항 패널이 열릴 때.
            #   prefix=… 이면 그 글자로 시작하는 화면 전부(배치별 특이사항 'fp_batch_note_*' 을 한 번에 — 공정 데이터 '특이사항' 탭)
            qs = parse_qs(u.query)
            pre = (qs.get("prefix") or [""])[0]
            if pre:
                self._send(200, json.dumps({"keys": {k: v[:5] for k, v in _memo_load().items() if str(k).startswith(pre) and v}},
                                           ensure_ascii=False), "application/json")
            else:
                key = (qs.get("key") or ["memo"])[0]
                self._send(200, json.dumps({"rows": _memo_load().get(key) or []}, ensure_ascii=False), "application/json")
        elif u.path == "/api/batches":             # 배치 정리 탭 — 배치별 총 시간과 제외 여부
            # 호출: '배치 정리' 탭이 열릴 때. 뺀 배치는 d 에서 이미 지워졌으므로 원본을 다시 읽어 함께 낸다.
            try:
                self._send(200, json.dumps(batch_overview(), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps(dict(error=str(e)), ensure_ascii=False), "application/json")
        elif u.path == "/api/analysis/reports":    # 저장된 분석 리포트 목록(DB)
            # 호출: 데이터분석 탭 홈에서 '저장된 리포트' 배지/목록을 그릴 때.
            try:      # 저장 폴더를 읽는 중 오류가 나도 서버가 죽지 않게 감싼다
                self._send(200, json.dumps({"reports": _list_analysis_reports()}, ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/plan_global":        # 전역(연말까지) 생산계획 매칭 시뮬 — 생산계획 탭 '▶ 시뮬레이션 시작' 버튼이 호출
            # 받는 값: mode(생산계획 맞춤/Full Capacity)·blk(설정된 Event 목록, JSON)·
            # cfg(설정 모달에서 바꾼 공정 조건값, JSON). 돌려주는 값: plan_global()의 결과(캘린더용 fwd·
            # 월별 계획달성표 monthly·KPI) — 이게 화면에 그려지는 '프리뷰'가 되고, '💾 저장'을 눌러야 확정된다.
            q = parse_qs(u.query)   # 주소 뒤 조건값들
            try:      # 시뮬레이션 도중 오류가 나도 서버가 죽지 않게 감싼다
                mode = q.get("mode", ["target"])[0]        # 모드 = 판매계획 맞춤(target) / 최대가동(fullcap)
                try:                                       # Event 목록은 JSON 글자로 오므로 변환을 감싼다
                    blk = json.loads(q.get("blk", ["[]"])[0])
                except (ValueError, TypeError):            # 형식이 깨졌으면 'Event 없음'으로 보고 계속
                    blk = []
                try:                                       # 설정 변경분도 JSON 글자 → 파이썬 데이터로
                    cfg_over = json.loads(q.get("cfg", ["{}"])[0])
                except (ValueError, TypeError):            # 깨졌으면 '변경 없음'(기본 설정)으로 계속
                    cfg_over = {}
                # 모드 값이 이상하면 안전하게 'target'(판매계획 맞춤)으로 돌린다
                res = plan_global(blk, cfg_over, mode if mode in ("target", "fullcap") else "target",
                                  lock=int(q.get("lock", ["0"])[0] or 0))
                self._send(200, json.dumps(res, ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/snapshot":          # 과거 시점 스냅샷 — 그날 기준 실적+계획
            # 호출: 생산관리 탭 '과거 시점 보기'에서 날짜 선택 시. 받는 값: h(시작일로부터 몇 시간째).
            # 돌려주는 값: 그 시점까지의 실적 + 그 시점에서 수요매칭으로 다시 짠 계획(= 그날의 계획 스냅샷).
            q = parse_qs(u.query)   # 주소 뒤 조건값들 → {'h': ['1234.5']}
            try:      # 시뮬 도중 오류가 나도 서버가 죽지 않게 감싼다
                h = float(q.get("h", [str(today)])[0])                        # h = 기준 시각(시작일로부터 h)
                sp_i = {int(k): _plan_kg(v) for k, v in d.get("prod_plan", {}).items()}   # {달인덱스: 목표kg}
                known = _known_at(h)           # 그 시각에 알던 실적만 — 그 뒤 기록을 넘기면 계획이 그날 이후 일을 다시 그린다
                p = R.demand_match_plan(known, h, sp_i, cfg, tank_init=tank_at(h), stop_at=drain_stops(), carry_gap_h=drain_h())   # 그 시점에서 계획(부산물 잔량도 그 시점 것으로)
                # inproc(그 시점에 이미 돌고 있던 스텝)은 뺀다 — 실적(act)이 같은 스텝을 그리므로 두 번 그려진다
                plan = sorted([b for b in p.blocks if b['end'] > h and not b.get('inproc')],
                              key=lambda b: (b['start'], b['lane']))   # 그 시점 이후 계획
                # 그 시점까지 실적 — 그때 돌던 기록은 설정 점유시간으로 끝을 잡은 모양(간트가 선택 시점 뒤를 계획처럼 옅게 그린다)
                act = sorted(known, key=lambda b: (b['start'], b['lane']))
                self._send(200, json.dumps(dict(asof_h=round(h, 1), actual=act, plan=plan, waits=_snap_waits(act + plan, h),
                    lanes=d["lanes"], ms=d["ms"], month_labels=d["month_labels"],
                    start_date=d["start_date"], today_h=today), ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/wip_hist":            # 월별 총 대기(WIP) 기록. plan=1 이면 월초 계획 대기까지(달마다 시뮬 1회 — 처음만 느리고 저장된다)
            q = parse_qs(u.query)
            try:
                _wp = (q.get("plan", ["0"])[0] or "0").lower() in ("1", "true", "yes")
                self._send(200, json.dumps({"hist": _wip_hist_build(_wp)}, ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/month_compare":
            # 호출: 생산계획 탭의 '월별 계획 vs 실적' 서브탭이 열릴 때(계산이 무거워 필요할 때만).
            # 돌려주는 값: 달마다 목표·그 달 시작 시점에 세운 계획·실제 실적·목표 대비 달성률,
            #   그리고 그 달 간트에 그릴 계획/실적 막대(plan_blocks·act_blocks).
            try:
                self._send(200, json.dumps({"rows": build_month_compare()}, ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/canister":          # 캐니스터 CSV(cans·hist·clean)
            # 호출: 캐니스터 탭이 열릴 때. 돌려주는 값: 보유 캐니스터 목록·충전/배출 이력·세정상태.
            try:      # 캐니스터 CSV가 없거나 깨졌을 수 있으니 감싸서 실행
                self._send(200, json.dumps(_hide_dummy(CAN.load(), ("cans", "hist", "clean"), "canister"), ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/pqc":                # PQC 공정품질 분석 데이터
            # 호출: 품질 데이터 탭의 PQC 하위탭. 돌려주는 값: 공정품질(합성·정제 각 차수) 분석값·추세 데이터.
            try:      # 품질 CSV가 없거나 깨졌을 수 있으니 감싸서 실행
                qc_refresh_if_changed()   # 품질 엑셀 경로가 적혀 있으면 바뀐 파일을 먼저 다시 읽는다
                _st = qc_stamp()          # 판은 자료보다 먼저 — 그 사이에 다시 읽으면 판이 옛것이라 화면이 한 번 더 받는다(거꾸로면 옛 자료에 새 판이 붙는다)
                _td = A.START_DATE + datetime.timedelta(days=today / 24.0)   # _td = '오늘'을 실제 날짜로 환산
                self._send(200, json.dumps(_hide_dummy(dict(pqc_build(_td), stamp=_st), ("rows",), "quality"), ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/iqc":                # 원재료 수입검사(IQC) — 올린 품질 엑셀의 IQC 시트(CpH·HfCl4), 없으면 예시(CV-10·MX-40)
            # 호출: 품질 데이터 탭의 IQC 하위탭(원재료마다 하나). 돌려주는 값: {mats:[{k, name, unit, rows, channels(spec), cols}], real}.
            try:      # 수입검사 CSV가 없거나 깨졌을 수 있으니 감싸서 실행
                qc_refresh_if_changed()   # 품질 엑셀 경로가 적혀 있으면 바뀐 파일을 먼저 다시 읽는다
                _td = (A.START_DATE + datetime.timedelta(days=today / 24.0))   # _td = '오늘'을 실제 날짜로 환산
                self._send(200, json.dumps(_hide_dummy(iqc_build(_td), ("cv10", "mx40", "mats"), "iqc"), ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/bom":                # 배치별 원재료 투입(BOM) — CSV
            # 호출: 원재료 탭에서 배치별 BOM(투입 실적) 표를 조회할 때. 돌려주는 값: 배치별 투입 원재료(Lot·kg·규격) 기록.
            try:      # BOM CSV가 없거나 깨졌을 수 있으니 감싸서 실행
                self._send(200, json.dumps(_hide_dummy(BOM.build(), ("rows",), "bom"), ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/bom/renamerow":      # 배치번호만 고치기 — 투입 기록은 그대로 두고 이름만 바꾼다
            try:
                q = parse_qs(u.query)
                old = q.get("batchNo", [""])[0].strip()
                new = q.get("to", [""])[0].strip()
                bom, n, why = BOM.rename_batch(old, new)
                # 재고 출고 기록의 꼬리표도 함께 바꾼다 — 안 바꾸면 나중에 그 행을 지울 때 재고가 안 돌아온다
                if n:
                    u_ = WH.load_user()
                    hit = False
                    for tx in u_["txns"]:
                        if tx.get("note") == f"BOM 투입 {old}":
                            tx["note"] = f"BOM 투입 {new}"
                            hit = True
                    if hit:
                        WH.save_user(u_)
                self._send(200, json.dumps(dict(ok=bool(n), bom=bom, moved=n, why=why), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps(dict(ok=False, error=str(e)), ensure_ascii=False), "application/json")
        elif u.path == "/api/bom/delrow":         # 배치 행 삭제(잘못 만든 행 되돌리기) — 그 배치의 'BOM 투입' 출고 기록도 지워 재고 복구
            try:
                q = parse_qs(u.query)
                batchNo = q.get("batchNo", [""])[0].strip()
                bom, removed = BOM.del_batch(batchNo)
                restored = False
                if removed:
                    u_ = WH.load_user()
                    keep = [t for t in u_["txns"] if t.get("note") != f"BOM 투입 {batchNo}"]
                    if len(keep) != len(u_["txns"]):      # 이 배치가 차감했던 출고만 골라 지운다 → 재고가 그만큼 돌아온다
                        u_["txns"] = keep
                        WH.save_user(u_)
                        restored = True
                self._send(200, json.dumps(dict(ok=True, bom=bom, removed=removed, restored=restored), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps(dict(ok=False, error=str(e)), ensure_ascii=False), "application/json")
        elif u.path == "/api/bom/additem":        # 원재료 1건 단위 투입(칸 클릭 팝업) → CSV 저장 + 신규면 재고 차감
            # 받는 값: batchNo·mat(빈 값이면 배치 행만 등록)·lot·kg·maker·at(투입 일시).
            try:
                q = parse_qs(u.query)
                g = lambda k: q.get(k, [""])[0].strip()
                batchNo, mat = g("batchNo"), unmask_name(g("mat"))   # 화면은 가린 이름(원료D)을 보내온다
                lots = json.loads(g("lots")) if g("lots") else None   # 여러 Lot을 다른 무게로 한 번에 투입할 수 있다
                kg = sum(float(l.get("kg") or 0) for l in lots) if lots else float(g("kg") or 0)   # 출고량 = Lot 합계
                bom, was_new = BOM.add_item(batchNo, mat, lot=g("lot"), kg=g("kg") or 0, maker=g("maker"),
                                            at=g("at"), lots=lots)
                stocked = False
                if mat and kg > 0 and was_new:    # 교체 저장엔 출고를 또 잡지 않는다(이중 차감 방지)
                    date = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()
                    lot_txt = ", ".join(l.get("lot") or "" for l in lots).strip(", ") if lots else g("lot")
                    u_ = WH.load_user()
                    u_["txns"].append(dict(mat=mat, brand="", type="출고", qty=kg, date=date,
                                           lot=lot_txt, note=f"BOM 투입 {batchNo}"))
                    WH.save_user(u_)
                    stocked = True
                self._send(200, json.dumps(dict(ok=True, bom=bom, stocked=stocked), ensure_ascii=False), "application/json")
            except Exception as e:
                self._send(500, json.dumps(dict(ok=False, error=str(e)), ensure_ascii=False), "application/json")
        elif u.path == "/api/bom/add":            # 배치 투입 입력 → CSV 저장 + 재고 차감
            # 호출: 원재료 탭에서 사용자가 배치의 원재료 투입 내역을 직접 입력·저장할 때.
            # 받는 값: batchNo(배치번호)·materials(원재료별 Lot·kg 목록, JSON)·at(투입 일시). 하는 일: BOM CSV에 기록 +
            # 그만큼 창고 재고에서 '출고(소비)' 거래를 추가해 즉시 재고를 차감한다.
            try:      # 저장·재고 반영 도중 오류가 나도 서버가 죽지 않게 감싼다
                q = parse_qs(u.query)   # 주소 뒤 조건값들
                batchNo = q.get("batchNo", [""])[0].strip()             # 어느 배치에 투입한 기록인지
                # 키가 원재료 이름이라 화면이 가린 이름으로 보내온다 — 되돌려야 재고·BOM이 맞는다
                materials = {unmask_name(k): v for k, v in json.loads(q.get("materials", ["{}"])[0]).items()}   # {mat:[{lot,kg,std,iqc}]}
                num = int(float(q.get("num", [str(BOM.next_num())])[0]))   # 배치 순번(안 오면 다음 번호 자동)
                # 투입 조건 — 언제 넣었는지(배치 단위, 안 적었으면 빈 값). 온습도는 더 받지 않는다(2026-10 — 현장이 기록하지 않기로 했다)
                at = q.get("at", [""])[0].strip()
                bom = BOM.add(batchNo, num, materials, at=at)   # CSV append
                # 재고 연동: Lot마다 출고(투입). 어제자 → 현재고 즉시 반영
                date = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()
                u_ = WH.load_user()   # u_ = 사용자가 손으로 넣은 입출고·기준값 모음(창고 사용자 데이터)
                for m, lots in materials.items():   # m = 원재료 이름, lots = 그 원재료로 투입한 Lot 목록
                    for l in lots:                  # l = Lot 1건(어느 Lot을 몇 kg 넣었는지)
                        kg = float(l.get("kg") or 0)
                        if kg <= 0:
                            continue                # 0kg이거나 값이 없으면 재고에서 뺄 게 없으므로 건너뜀
                        u_["txns"].append(dict(mat=m, brand="", type="출고", qty=kg, date=date,
                                               lot=l.get("lot", ""), note=f"BOM 투입 {batchNo}"))
                WH.save_user(u_)                        # 바뀐 입출고 내역을 파일에 저장
                HISTORY["wh"] = WH.build(d, today, u_)  # 화면이 쓰는 재고 현황을 즉시 다시 계산
                self._send(200, json.dumps({"ok": True, "bom": bom, "wh": HISTORY["wh"]}, ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/regen":              # 더미 데이터 통째 재생성
            # 공개 데모에서는 막는다 — 주소만 알면 누구나 시연 데이터를 갈아엎을 수 있는 창구다.
            if os.environ.get("DEMO"):
                self._send(403, json.dumps({"error": "데모에서는 데이터 재생성을 할 수 없습니다"}), "application/json", raw=True); return
            # 실적을 MES 에서 받아 보고 있으면 **재생성할 것이 없다.** 그래도 돌리면 예시 실적 파일을
            #   통째로 새로 써서, 지금 보고 있는 실데이터와 무관한 파일이 덮인다.
            if SRC != "plan_actual.json":
                self._send(403, json.dumps({"error": "실적을 MES에서 받는 중이라 예시 데이터를 다시 만들지 않습니다"}), "application/json", raw=True); return
            # 호출: 설정 모달의 '더미 재생성' 버튼 — 랜덤 시드로 실적·계획 더미 데이터를 통째로 새로 만든다.
            # 돌려주는 값: 새로 뽑힌 시드 번호(재현하고 싶으면 이 번호를 기록해두면 됨).
            try:      # 더미 재생성은 파일을 다시 쓰는 작업이라 오류 대비로 감싼다
                import random as _r
                import gen_dummy
                seed = _r.randint(1, 99999)   # seed = 더미 생성용 난수 씨앗(같은 숫자면 같은 데이터가 나옴)
                gen_dummy.build(seed)        # 새 시드로 더미 전체 재생성(prod_plan.json 자동 반영)
                reload_data()                # 서버 메모리 갱신(HISTORY·캐시)
                self._send(200, json.dumps({"ok": True, "seed": seed}), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/sales":              # 월별 판매(생산)계획 저장
            # 호출: 생산계획 탭에서 '{월} 생산계획' 값을 직접 수정해 저장할 때(월별 판매/생산 목표).
            # 받는 값: plan(수정한 달의 목표 kg, JSON).
            # 하는 일: 저장소 prod_plan 문서에 그 달만 병합 저장 후, 같은 시드로 계획을 다시 만들고
            # (실적은 그대로 유지) 서버 데이터를 새로 불러온다 — 이후 계획(plan_global)이 새 목표를 반영.
            try:      # 파일 저장·재생성 도중 오류가 나도 서버가 죽지 않게 감싼다
                import gen_dummy
                q = parse_qs(u.query)   # 주소 뒤 조건값들
                plan = json.loads(q.get("plan", ["{}"])[0])             # {"2026-09":1500} — 저장한 달만 옴(옛 화면은 달 번호)
                # 기존 prod_plan 에 '그 달만' 갱신(병합) — 다른 달 계획 유실 방지. 열쇠는 날짜("2026-09").
                #   달 번호로 오면 지금 달력으로 푼다 — 달력 밖(내년)은 날짜 열쇠로만 적을 수 있다.
                cur_sp = dict(month_doc(PROD_PLAN_DOC)[1])
                for k, v in plan.items():   # 사용자가 이번에 고친 달만 덮어쓴다(나머지 달은 그대로 유지)
                    ks = norm_mkey(k)
                    try:                    # 값 검증 — 글자·음수·무한대가 파일에 들어가면 다음 기동까지 조용히 깨진다
                        fv = float(v)
                        if ks is None or not (fv == fv and abs(fv) != float("inf")) or fv < 0:
                            raise ValueError
                    except (TypeError, ValueError):
                        self._send(400, json.dumps({"error": "월 목표는 0 이상 숫자여야 합니다(달 %s: %r)" % (k, v)}, ensure_ascii=False), "application/json")
                        return
                    cur_sp[ks] = int(round(fv))
                ST.put_doc(PROD_PLAN_DOC, cur_sp)   # 병합된 계획을 저장소에
                # 연도별 목표 수율 — 온 해만 병합한다(다른 해 값은 그대로 둔다)
                yraw = q.get("y", [""])[0]
                if yraw:
                    try:
                        ymap = json.loads(yraw)
                    except ValueError:
                        ymap = None
                    if isinstance(ymap, dict):
                        cur_y = load_yield_target()
                        for ky, vy in ymap.items():
                            try:
                                fy = float(vy)
                            except (TypeError, ValueError):
                                self._send(400, json.dumps({"error": "목표 수율은 0~100 사이 숫자여야 합니다(%s: %r)" % (ky, vy)}, ensure_ascii=False), "application/json"); return
                            if not (0 < fy <= 100):
                                self._send(400, json.dumps({"error": "목표 수율은 0~100 사이 숫자여야 합니다(%s: %r)" % (ky, vy)}, ensure_ascii=False), "application/json"); return
                            cur_y[str(ky)] = round(fy, 1)
                        ST.put_doc(YLD_DOC, cur_y)
                # 월별 판매계획(s)·판매실적(a) — 각각 파일에 '고친 달만' 병합 저장.
                #   제품 재고 계산에만 쓰이고 스케줄은 건드리지 않는다.
                def _merge_month_doc(name, raw):
                    if not raw:
                        return
                    cur = dict(month_doc(name)[1])            # 날짜 열쇠
                    for k, v in json.loads(raw).items():
                        ks = norm_mkey(k)
                        if ks is not None:
                            cur[ks] = float(v)
                    ST.put_doc(name, cur)
                _merge_month_doc(SALES_DOC, q.get("s", [""])[0])   # 판매계획
                _merge_month_doc(SOLD_DOC, q.get("a", [""])[0])    # 판매실적
                targets = {int(k): _plan_kg(v) for k, v in month_doc(PROD_PLAN_DOC)[0].items()}   # 더미 생성기에 넘길 달별 목표(지금 달력의 달 번호)
                # 지난 달 목표는 더미를 만들 때 쓴 값(gen_prod_plan)을 그대로 — 지난 달 목표를 고쳤다고 실적이 다시 만들어지면 안 된다.
                #   gen_id 도 유지해 확정 계획·수동 배치가 '다른 세계'로 밀려나지 않게 한다(재생성은 /api/regen 만).
                _prev = d.get("gen_prod_plan")
                if not _prev:   # 옛 더미(gen_prod_plan 없음) — 메모리의 prod_plan 은 파일값으로 덮여 있으니, 파일 안에 박힌 생성 당시 사본을 읽는다
                    try:
                        _prev = json.load(open("plan_actual.json", encoding="utf-8")).get("prod_plan") or {}
                    except Exception:
                        _prev = {}
                _curm = A.month_index(today)
                _tb = {M: (int(_plan_kg(_prev.get(str(M)), 1500)) if M < _curm else int(_plan_kg(targets.get(M, targets.get(str(M))), 1500)))
                       for M in range(12)}
                # **실적이 더미일 때만 다시 만든다.** 재생성은 `plan_actual.json`(더미)을 통째로 새로 쓰는
                #   일이라, MES 실적을 보고 있는데 여기까지 오면 목표 한 칸을 저장했다고 남의 파일이
                #   덮인다. 실데이터에는 애초에 '다시 만들' 것이 없다 — 목표만 저장하고 다시 읽으면 된다.
                if SRC == "plan_actual.json":
                    gen_dummy.build(d.get("seed", 7), _tb, gen_id=d.get("gen_id"))          # 같은 시드(실적 유지) + 병합 판매계획으로 월초계획 재생성
                reload_data()
                self._send(200, json.dumps({"ok": True}), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/cfg":
            # 호출: ⚙설정의 '공정 조건 → 적용'. 배치타임 등 엔진 파라미터 변경분을 서버 저장소에 남긴다.
            # 받는 값: cfg(바꾼 항목만 담은 JSON). 빈 사전이면 '기본값으로 되돌리기'.
            # 왜 서버냐: 브라우저에만 두면 PC를 바꾸거나 캐시를 지울 때 사라지고, 다른 환경으로 넘길 때 설정이 안 따라간다.
            try:
                cfg_new = json.loads(parse_qs(u.query).get("cfg", ["{}"])[0])
                keep = {str(k): float(v) for k, v in cfg_new.items() if str(k) in CFG_KEYS}
                ST.put_doc(CFGO_DOC, keep)
                reload_data()      # cfg_spec의 '현재값'을 새 값으로 다시 계산해 화면에 반영
                self._send(200, json.dumps({"ok": True, "cfg": keep}), "application/json")
            except Exception as e:
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/wh/txn":            # 원재료 수동 입고/출고
            # 호출: 원재료 탭에서 사용자가 직접 입고/출고 거래를 하나 기록할 때(발주 도착·수동 소비 등).
            # 받는 값: mat(원재료명)·type(입고/출고)·qty(수량)·date·lot·note. 돌려주는 값: 갱신된 재고 현황.
            try:      # 저장 도중 오류가 나도 서버가 죽지 않게 감싼다
                q = parse_qs(u.query)   # 주소 뒤 조건값들
                g = lambda k, dv="": q.get(k, [dv])[0]   # 조건값 하나를 글자로 꺼내는 짧은 도우미(없으면 기본값)
                u_ = WH.load_user()     # u_ = 사용자가 손으로 넣은 입출고·기준값 모음
                u_["txns"].append(dict(mat=unmask_name(g("mat")), brand=g("brand"), type=g("type", "입고"),
                                       qty=float(g("qty", "0")), date=g("date") or A.START_DATE.isoformat(),
                                       lot=g("lot"), note=g("note", "수동입력")))
                WH.save_user(u_)
                HISTORY["wh"] = WH.build(d, today, u_)
                self._send(200, json.dumps({"ok": True, "wh": HISTORY["wh"]}, ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path == "/api/wh/limit":          # 안전/주의 기준 수정
            # 호출: 원재료 모달의 ⚙ 아이콘에서 원재료별 안전재고/주의재고/납기(lead) 기준을 수정할 때.
            # 받는 값: mat(원재료명)·safety/warn(재고 기준값)·lead(발주 납기일). 돌려주는 값: 갱신된 재고 현황(신호등·재주문점 재계산 포함).
            try:      # 저장 도중 오류가 나도 서버가 죽지 않게 감싼다
                q = parse_qs(u.query)         # 주소 뒤 조건값들
                mat = unmask_name(q.get("mat", [""])[0])   # 기준을 바꿀 원재료 이름(화면이 가린 이름으로 보내온다)
                u_ = WH.load_user()           # 사용자가 지정한 기준값 모음
                lm = u_.setdefault("limits", {}).setdefault(mat, {})   # lm = 그 원재료의 기준값 칸(없으면 새로 만듦)
                if q.get("safety"):           # 안전재고를 보냈을 때만 갱신(안 보낸 항목은 기존값 유지)
                    lm["safety"] = float(q["safety"][0])
                if q.get("warn"):             # 주의재고를 보냈을 때만 갱신
                    lm["warn"] = float(q["warn"][0])
                if q.get("lead"):             # 발주 납기일을 보냈을 때만 갱신
                    lm["lead"] = float(q["lead"][0])
                WH.save_user(u_)              # 바뀐 기준을 파일에 저장
                HISTORY["wh"] = WH.build(d, today, u_)
                self._send(200, json.dumps({"ok": True, "wh": HISTORY["wh"]}, ensure_ascii=False), "application/json")
            except Exception as e:   # 실패하면 화면에 오류 메시지를 돌려주고 서버는 계속 동작
                self._send(500, json.dumps({"error": str(e)}), "application/json")
        elif u.path.startswith("/api/"):              # /api/로 시작하는데 위 목록엔 없는 창구를 부른 경우
            self._send(404, "not found", "text/plain")     # 위 목록에 없는 API 주소는 '없음' 처리(404=그런 주소 없음)
        elif os.path.isdir(DIST):                     # API가 아니고 React 빌드 폴더가 있으면 = 화면 파일 요청
            self._serve_static(u.path)                # 그 외 주소는 전부 React 빌드(화면 그 자체) 서빙
        elif u.path in ("/", "/index.html"):          # 빌드 폴더가 아예 없는데 첫 화면을 열려고 한 경우
            self._send(503, "React 빌드가 없습니다 — fp-web에서 npm run build 후 다시 실행합니다.", "text/plain")
        else:                                         # 그 외 = 알 수 없는 주소
            self._send(404, "not found", "text/plain")


# ════════ [10] 서버 기동 ════════
# 이 파일을 직접 실행했을 때만(다른 파일이 import해서 쓸 때는 실행 안 됨) 아래가 돈다.
# ThreadingHTTPServer = 여러 손님(브라우저 탭)의 요청을 동시에 받을 수 있는 다중창구 서버.
# serve_forever()는 Ctrl+C로 끄기 전까지 계속 손님을 받는다(무한 대기 루프).
if __name__ == "__main__":   # 'python app_server.py'로 직접 실행했을 때만 참(다른 파일이 import하면 거짓)
    # 기동 전에 같은 포트에 이미 서버가 떠 있는지 확인한다.
    #   Windows에서는 SO_REUSEADDR 때문에 포트가 점유돼 있어도 두 번째 bind가 조용히 성공하고,
    #   요청은 전부 먼저 뜬 프로세스가 받는다 — 코드를 고치고 재기동해도 낡은 서버가 계속
    #   서빙되는데 화면만 봐서는 알 수 없다. 그래서 접속이 되는 포트면 기동을 멈추고 알린다.
    import socket
    _probe = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    _probe.settimeout(0.5)
    _in_use = _probe.connect_ex(("127.0.0.1", PORT)) == 0
    _probe.close()
    if _in_use:
        sys.exit(f"[오류] {PORT} 포트에 이미 서버가 떠 있습니다.\n"
                 f"  지금 실행해도 요청은 기존 프로세스가 받으므로 새 코드·데이터가 반영되지 않습니다.\n"
                 f"  기존 창(또는 프로세스)을 종료한 뒤 다시 실행하세요.")
    print(f"FP 생산계획 서버 시작 → 브라우저에서 http://localhost:{PORT} 열기")
    print(f"  (오늘={today}h={A.START_DATE}+{today}h, 현재달={CUR_LABEL}, 종료=Ctrl+C)")
    ThreadingHTTPServer(("", PORT), Handler).serve_forever()
