# -*- coding: utf-8 -*-
"""원재료 창고관리 — 스케줄 연동 재고 모듈. 대시보드 '원재료 재고' 탭 전체의 데이터 소스.

이 파일이 하는 일 (전체 흐름):
  ① 생산 스케줄(plan_actual.json 의 실적/계획 블록)을 읽어, 배치가 합성에 들어가는 시각마다
     BOM(원재료 5종: RB-20·AD-30·MX-40·CV-10·SV-90)이 자동으로 소비(출고)된다고 가정하고,
     월별 입고(정기납품)와 함께 시간순 입출고 타임라인을 만든다(_consumption_events, build 내부 tl).
  ② 그 타임라인을 적분해 브랜드별 잔량을 계산 → 재고 신호등(초록/노랑/빨강), 재고추이 그래프(series),
     결품 예측(proj), 발주 필요 시점(reorder/ROP) 을 산출한다. 오늘(today_h) 이전은 '실적'(실선),
     이후는 '계획소비를 반영한 예측'(점선)으로 구분해 그린다.
  ③ 사용자가 웹에서 입력한 수동 입고/출고 이력과 안전·주의 재고 기준(override)은 data/wh_txns.csv,
     data/wh_limits.csv 에 저장되어 다음 계산에 반영된다(save_user/load_user).
  ④ 물질 정의(브랜드/IQC 규격/MSDS 정보)는 이 파일 안의 MATERIALS 상수에 고정(더미).
  출력(build()의 반환 dict)은 app_server.py 의 /api/wh/* 로 서빙되어 원재료 탭의 재고 카드·추이 차트
  (whChart)·발주 안내 카드·Lot/IQC 모달에 쓰인다. 모든 수치는 더미(데모용) — 실제값 연동 시
  MATERIALS 시드·_LEAD_DAYS·_ORDER_QTY 등 설정값만 교체하면 된다.
"""
#   딕셔너리 컴프리헨션이 자주 나온다 — 처음 나오는 자리에 읽는 법을 적어 뒀다.
import json      # json = 파이썬 데이터 ↔ 파일 텍스트(.json) 변환 상자
import safe_io   # 파일 저장은 임시파일+원자 교체(사용자 입력 보호)
import csv
import align_metrics as _A   # 배치 이름 판별(연도 두 자리)
import math
import os
import datetime

# ════════ [1] 상수/설정 — BOM 소비량·물질정의·발주 파라미터 ════════
# ── BOM: 정상배치(A+B 합) 1회당 원재료 소비 (단위는 MATERIALS.unit) ── 배치 1개 합성 착수 시 한번에 이만큼 차감
RAW_PER_BATCH = {'RB-20': 900.0, 'AD-30': 180.0, 'MX-40': 230.0, 'CV-10': 75.0, 'SV-90': 360.0}
B_SOLV = 100.0   # 제품B 1회 워싱에 쓰는 SV-90(정상배치 외 소비) — Pre정제 B라인 착수 시 추가로 소비
WH_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'warehouse.json')

# ── 물질정의 — 원재료 탭 각 카드의 이름/보관위치/IQC규격/MSDS 원본 ──
MATERIALS = [
    {'id': 'm_rb20', 'name': 'RB-20', 'unit': 'kg', 'loc': '저온창고', 'brands': ['A사', 'G사'],
     'iqc': [{'l': '농도', 'u': 'M', 'lo': 2.45, 'hi': 2.60, 'd': 2},
             {'l': '총 염기도', 'u': 'M', 'lo': 2.50, 'hi': 2.70, 'd': 2},
             {'l': '활성 수율', 'u': '%', 'lo': 96, 'hi': 99.5, 'd': 1}],
     'msds': {'sig': '위험', 'haz': ['자연발화성 — 공기와 접촉 시 발화', '물과 격렬히 반응', '고인화성 액체(용매 SV-90)', '피부·눈 부식'],
              'flash': '매우 낮음(SV-90 용매 약 -22℃), 자연발화',
              'store': '불활성기체(N₂/Ar)하 밀폐, 냉암소(저온창고), 물·공기·점화원 차단',
              'ppe': ['난연 보호복', '내화학 장갑', '얼굴 보호구(face shield)'],
              'aid': '화상/발화 주의. 피부 접촉 시 즉시 제거·세척, 즉시 의료조치. 물 사용 금지(초기), 건조분말 소화',
              'inc': '물, 공기, 산소, CO₂, 알코올, 할로겐화 탄화수소'}},
    {'id': 'm_ad30', 'name': 'AD-30', 'unit': 'kg', 'loc': '비위험물창고', 'brands': ['P사'],
     'iqc': [{'l': '순도(assay)', 'u': '%', 'lo': 99.0, 'hi': 99.9, 'd': 2},
             {'l': '수분', 'u': '%', 'lo': 0.01, 'hi': 0.10, 'd': 3},
             {'l': '색도(APHA)', 'u': '', 'lo': 1, 'hi': 18, 'd': 0}],
     'msds': {'sig': '위험', 'haz': ['저비점 아민계 — 극인화성 가스/고인화성 액화가스', '흡입 시 유독, 호흡기에 심한 자극', '피부·눈에 부식성(중증 화상·실명 위험)', '가열 시 용기 파열·폭발 위험'],
              'flash': '약 -18℃ (인화성 가스), 자연발화 약 400℃ — 보관 형태에 따라 상이',
              'store': '환기되는 냉암소, 점화원·열·직사광 차단, 용기 직립·고정, 산·산화제 격리',
              'ppe': ['내화학 장갑', '밀폐 고글/안면보호구', '호흡보호구(가스·증기용)', '보호복'],
              'aid': '흡입: 신선한 공기·안정·보온. 피부·눈: 다량의 물로 15분 이상 세척. 즉시 의료조치',
              'inc': '강산화제, 강산, 할로겐, 수은, 구리·아연 등 일부 금속'}},
    {'id': 'm_mx40', 'name': 'MX-40', 'unit': 'kg', 'loc': '비위험물창고', 'brands': ['F사', 'H사', 'F사(국)', 'V사', 'A사'],
     'iqc': [{'l': '금속 순도', 'u': '%', 'lo': 99.0, 'hi': 99.99, 'd': 2},
             {'l': '수분', 'u': 'ppm', 'lo': 50, 'hi': 480, 'd': 0},
             {'l': 'Fe', 'u': 'ppm', 'lo': 1, 'hi': 40, 'd': 1},
             {'l': '외관', 'txt': '백색 결정성 분말'}],
     'msds': {'sig': '위험', 'haz': ['물·습기와 격렬히 반응하여 부식성 산성가스 발생', '피부·눈·호흡기에 부식성/심한 자극', '흡입 시 유해'],
              'flash': '불연성(고체)',
              'store': '밀폐·건조 보관, 습기 차단, 환기. 물·염기·강산화제와 격리 (비위험물창고)',
              'ppe': ['내산성 장갑', '밀착 보안경/고글', '방진마스크', '보호복'],
              'aid': '피부·눈: 다량의 물로 15분 이상 세척. 흡입: 신선한 공기, 즉시 의료조치',
              'inc': '물, 습기, 알코올, 염기, 강산화제'}},
    {'id': 'm_cv10', 'name': 'CV-10', 'unit': 'kg', 'loc': '냉동창고', 'brands': ['L사'],
     'iqc': [{'l': '순도', 'u': '%', 'lo': 95.0, 'hi': 99.0, 'd': 1},
             {'l': '이량체', 'u': '%', 'lo': 0.1, 'hi': 3.0, 'd': 1},
             {'l': '색상(APHA)', 'u': '', 'lo': 1, 'hi': 25, 'd': 0}],
     'msds': {'sig': '위험', 'haz': ['저비점 디엔계 — 고인화성 액체·증기', '상온에서 이량체화 진행 → 반드시 냉동 보관', '흡입·피부·눈 자극', '증기는 공기보다 무거워 낮은 곳에 체류'],
              'flash': '약 -8℃ (고인화성), 끓는점 약 41℃',
              'store': '냉동 보관(이량체화 억제), 점화원 격리, 환기, 산화제·라디칼개시제 격리 (냉동창고)',
              'ppe': ['내화학 장갑', '보안경/고글', '증기 흡입 방지(환기/호흡보호)'],
              'aid': '신선한 공기로 이동, 피부·눈 다량의 물로 세척, 의료조치',
              'inc': '산화제, 강산, 라디칼 개시제, 과산화물'}},
    {'id': 'm_sv90', 'name': 'SV-90', 'unit': 'kg', 'loc': '4류 위험물저장소', 'brands': ['미정'],   # 제조사 미확인 — 단일 제조사라 Lot 으로 가를 필요는 없다
     'iqc': [{'l': '순도', 'u': '%', 'lo': 99.0, 'hi': 99.9, 'd': 2},
             {'l': '수분', 'u': 'ppm', 'lo': 5, 'hi': 45, 'd': 0},
             {'l': '방향족 불순물', 'u': 'ppm', 'lo': 0.1, 'hi': 4.5, 'd': 1}],
     'msds': {'sig': '위험', 'haz': ['고인화성 액체·증기(제4류 제1석유류)', '흡입 시 졸음·현기', '장기·반복 노출 시 신경 손상(말초신경병증)', '흡인 시 폐 손상 위험'],
              'flash': '약 -22℃',
              'store': '4류 위험물 보관기준, 점화원 격리, 환기, 정전기 방지 접지 (4류 위험물저장소)',
              'ppe': ['내화학 장갑', '보안경', '환기/호흡보호'],
              'aid': '신선한 공기, 피부 세척, 삼켰을 때 토하게 하지 말고 즉시 의료조치',
              'inc': '강산화제'}},
]
NAME2ID = {m['name']: m['id'] for m in MATERIALS}   # 물질명 → id 역참조(타임라인/BOM은 이름, 저장은 id 기준이라 필요)
# 월별 정기납품량 = 그 달 소비량 × 이 배율. 1에 가까울수록 빠듯하게 들여온다.
_TIGHT = {'RB-20': 1.05, 'AD-30': 1.06, 'MX-40': 1.05, 'CV-10': 1.04, 'SV-90': 1.07}
# 원재료별 1회 구매량(발주 로트, kg) — 더미. 배치 소비량의 몇 배 = 한 번에 사는 양.
#   발주 일정 투영에 사용: 재고가 재주문점(ROP)에 닿으면 이 양만큼 발주 → 리드타임 후 입고.
_ORDER_QTY = {'RB-20': 5000, 'AD-30': 1200, 'MX-40': 1200, 'CV-10': 400, 'SV-90': 3000}
_START_RATIO = {'RB-20': 1.85, 'AD-30': 1.55, 'MX-40': 1.75, 'CV-10': 2.0, 'SV-90': 1.55}  # 초기재고=주의선×배율 — 시뮬 시작 시점(H0) 기초재고 산출용
# 원재료별 발주 리드타임(납기, 일) — 주문요청→입고까지. 특수/수입품일수록 길다(더미·설정에서 조정 가능).
#   이 값이 재주문점(ROP) 계산의 핵심 입력 — 납기가 길수록 재고가 넉넉해도 더 일찍 발주 신호가 뜬다.
_LEAD_DAYS = {'RB-20': 7, 'AD-30': 6, 'MX-40': 8, 'CV-10': 6, 'SV-90': 5}


def _f(v):
    """문자열/None 등을 안전하게 float으로 변환. 실패하면 0.0(CSV 빈 칸·잘못된 값 방어)."""
    try:   # CSV에서 읽은 값은 전부 문자열이라 숫자로 바꿔본다
        return float(v)
    except (TypeError, ValueError):   # 칸이 비었거나 숫자가 아닌 글자면 → 0.0으로 두고 넘어간다
        return 0.0


def _sd(n):
    """결정론적 의사난수(0~1) — 더미 납품량 변동폭(jit) 등에 사용. 같은 n이면 항상 같은 값(재현 가능).
    (진짜 난수를 쓰면 새로고침할 때마다 숫자가 바뀌어 데모가 어수선해지므로 이 가짜 난수를 쓴다.)"""
    x = math.sin(n * 97.13) * 10000.0
    return x - math.floor(x)


def _hash01(s):
    """문자열 → 0~1 해시값(FNV 유사). Lot 번호별 IQC 더미 분석값을 결정론적으로 생성하는 데 사용.
    (s = Lot 번호 + 항목명 같은 문자열. 같은 문자열이면 언제나 같은 값이 나온다.)"""
    h = 2166136261   # h = 글자를 하나씩 섞어 넣을 누적 숫자(FNV 해시의 정해진 출발값)
    for ch in s:   # ch = 문자열의 글자 하나. 글자마다 누적값을 뒤섞는다
        h ^= ord(ch)
        h = (h * 16777619) & 0xFFFFFFFF
    return h / 4294967295.0   # 최댓값으로 나눠 0~1 범위로 만든다


_DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data')
TXN_CSV = os.path.join(_DATA, 'wh_txns.csv')      # 사용자 입출고(입고/출고) — CSV 저장. 원재료 모달에서 입력한 내역이 여기 쌓인다.
LIM_CSV = os.path.join(_DATA, 'wh_limits.csv')    # 안전/주의 기준 override — CSV 저장. 원재료 모달 ⚙에서 기준/납기 수정 시 반영.
_TXN_HEADER = ['date', 'type', 'mat', 'brand', 'qty', 'lot', 'note']


# ════════ [2] 사용자 입력(입출고 이력·기준값) 저장/불러오기 ════════
def load_user():
    """data/wh_txns.csv(수동 입출고 이력)·wh_limits.csv(안전/주의 기준 override)를 읽어온다.
    반환: {'txns':[...], 'limits':{자재id: {'safety':.., 'warn':.., 'lead':..}}}. build()의 입력으로 쓰인다."""
    txns = []   # txns = 수동으로 입력된 입출고 기록 목록
    if os.path.exists(TXN_CSV):   # 입출고 CSV가 있으면 그걸 읽는다(사용자가 한 번이라도 입력했다는 뜻)
        with open(TXN_CSV, encoding='utf-8-sig', newline='') as f:   # 입출고 CSV를 읽기 모드로 열어서
            for r in csv.DictReader(f):   # r = CSV 표의 한 줄 = 입출고 기록 1건(날짜·입고/출고·자재·브랜드·수량·Lot·비고)
                txns.append(dict(date=r.get('date', ''), type=r.get('type', '입고') or '입고',
                                 mat=r.get('mat', ''), brand=r.get('brand', ''),
                                 qty=_f(r.get('qty')), lot=r.get('lot', ''), note=r.get('note', '')))
    elif os.path.exists(WH_FILE):                 # 예전 저장 형식(warehouse.json)이 남아 있으면 한 번만 읽어 넘겨받는다
        try:   # 예전 방식(JSON)으로 저장된 파일이 남아 있으면 그걸 대신 읽어본다
            with open(WH_FILE, encoding='utf-8') as f:   # 구버전 JSON 파일을 열어서
                txns = json.load(f).get('txns', [])      # 그 안의 입출고 기록만 꺼내 온다
        except Exception:   # 파일이 깨졌거나 형식이 다르면 그냥 기록 없음으로 시작
            txns = []
    limits = {}   # limits = 사용자가 직접 고친 기준 {자재id: {safety, warn, lead}}
    if os.path.exists(LIM_CSV):   # 기준값 CSV가 있으면 = 사용자가 ⚙에서 기준을 수정한 적이 있다는 뜻
        with open(LIM_CSV, encoding='utf-8-sig', newline='') as f:   # 기준값 CSV를 읽기 모드로 열어서
            for r in csv.DictReader(f):   # r = CSV 한 줄 = 자재 하나의 기준값
                d = {}   # d = 그 자재에 대해 실제로 값이 적혀 있는 기준만 모은 것
                if r.get('safety'):   # 안전재고 칸에 값이 적혀 있을 때만 반영(빈 칸이면 기본 계산값 유지)
                    d['safety'] = _f(r['safety'])
                if r.get('warn'):   # 주의재고 칸에 값이 적혀 있을 때만 반영
                    d['warn'] = _f(r['warn'])
                if r.get('lead'):   # 발주 납기(일) 칸에 값이 적혀 있을 때만 반영 — 재주문점 계산에 쓰인다
                    d['lead'] = _f(r['lead'])
                if d and r.get('mat'):   # 고친 값이 하나라도 있고 자재 id도 제대로 적혀 있을 때만 채택
                    limits[r['mat']] = d
    return {'txns': txns, 'limits': limits}


def save_user(u):
    """load_user()가 읽는 형식 그대로 wh_txns.csv/wh_limits.csv 에 되쓴다. 모달에서 입출고 입력·기준 수정 시 호출."""
    os.makedirs(_DATA, exist_ok=True)
    # 입출고 이력 — t = 입출고 기록 1건(날짜·입고/출고·자재·브랜드·수량·Lot·비고)
    safe_io.write_csv(TXN_CSV, _TXN_HEADER, [
        dict(date=t.get('date', ''), type=t.get('type', '입고'), mat=t.get('mat', ''),
             brand=t.get('brand', ''), qty=t.get('qty', 0), lot=t.get('lot', ''),
             note=t.get('note', ''))
        for t in u.get('txns', [])])
    # 안전/주의 기준·납기 — mid = 자재 id, lm = 그 자재의 기준값 {safety, warn, lead}
    safe_io.write_csv(LIM_CSV, ['mat', 'safety', 'warn', 'lead'], [
        [mid, lm.get('safety', ''), lm.get('warn', ''), lm.get('lead', '')]
        for mid, lm in (u.get('limits') or {}).items()])


# ════════ [3] 스케줄 → 원재료 소비 이벤트 변환 ════════
SCHED_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'plan_actual.json')


def sched_steps():
    """스케줄(plan_actual.json)에서 배치별 공정 스텝의 시작·종료 시각을 읽는다.

       **배치번호와 날짜의 단일 출처는 스케줄이다.** BOM·품질(PQC/IQC) 더미가 각자 번호를 매기면
       같은 '26#66'이 화면마다 다른 배치를 가리키고, 지금 돌고 있는 배치에는 품질 데이터가
       아예 없는 상태가 된다 — 배치 추적이 성립하지 않는다.
       반환: ({배치번호: {스텝키: (시작 datetime, 종료 datetime)}}, 오늘 datetime).
       스텝키는 라인이 갈리는 구간이면 '_A'·'_B'가 붙는다(R1_A·PRE_B …), 합류 후는 그대로(D1·FILL)."""
    with open(SCHED_FILE, encoding='utf-8') as f:
        d = json.load(f)
    t0 = datetime.datetime.combine(datetime.date.fromisoformat(d['start_date']), datetime.time())
    today = t0 + datetime.timedelta(hours=float(d['today_h']))
    out = {}
    for b in d.get('actual', []):
        bn = str(b.get('batch', ''))
        num = bn.split('#')[-1]
        if not _A.is_batch(bn) or not num.isdigit():
            continue                        # 제품B는 원재료를 새로 받지 않는다(일반 배치만)
        ln = b['lane']
        # 필터·용매제거·Pre정제는 설비 이름이 A·B 공용이라 stream 표시로 라인을 가른다
        key = ln if ln.endswith(('_A', '_B')) else (ln + '_' + b['stream'] if b.get('stream') else ln)
        st = out.setdefault(int(num), {})
        s = t0 + datetime.timedelta(hours=b['start'])
        e = t0 + datetime.timedelta(hours=b['end'])
        cur = st.get(key)
        st[key] = (min(cur[0], s), max(cur[1], e)) if cur else (s, e)
    return out, today


def _consumption_events(d, today_h):
    """스케줄 블록(plan_actual.json)을 원재료 소비 이벤트로 변환. 과거=실적(actual)에서, 미래=계획(plan)에서.
    반환: [(발생시각h, 배치번호, {자재명: 소비량}), ...] — 이후 build()의 입출고 타임라인(tl)에 합쳐진다."""
    ev = []   # ev = 만들어질 소비 이벤트 목록

    def add(blocks, future):
        """스케줄 블록 목록에서 원재료를 쓰는 순간만 골라 ev에 담는다.
        blocks = 스케줄 블록 목록, future=True면 미래(오늘 이후) 블록만·False면 과거 블록만 처리."""
        for b in blocks:   # b = 스케줄 블록 1개(어떤 배치가 어떤 설비를 언제부터 쓰는지)
            fut = b['start'] >= today_h   # 이 블록이 오늘 이후에 시작하는지(미래인지)
            if fut != future:   # 지금 처리하려는 구간(과거/미래)이 아니면 건너뜀
                continue
            if b['lane'] == 'R1_A' and b.get('kind') == 'synth':      # 1차합성 A라인 착수 = BOM 전량(RAW_PER_BATCH) 소비 시점
                ev.append((b['start'], b['batch'], dict(RAW_PER_BATCH)))
            elif b['lane'] == 'PRE' and b.get('kind') == 'B':          # 제품B Pre정제 착수 = 워싱용 SV-90 추가 소비
                ev.append((b['start'], b['batch'], {'SV-90': B_SOLV}))
    add(d['actual'], False)   # 과거(실적) 구간 소비
    add(d['plan'], True)      # 미래(계획) 구간 소비 — 재고추이 점선(예측)·결품 예측(proj)에 반영
    return sorted(ev, key=lambda x: x[0])   # 발생 시각(x[0])이 이른 순으로 정렬해서 돌려준다


# ════════ [4] build() — 재고 산출 메인 함수 ════════
def build(d, today_h, user=None):
    """원재료 재고 산출 메인 함수. plan_actual.json(d)의 스케줄과 today_h(현재시각), 사용자 입력(user)을
    받아 재고 신호등·추이·결품예측·발주안내 등을 계산한다.
    반환 dict가 그대로 /api/wh/* 로 나가 원재료 탭 전체(재고 카드·whChart 추이·발주 안내·Lot·공병)를 채운다."""
    user = user or load_user()
    ms = d['ms']                # ms = 달 경계 시각 배열 — 각 달이 시작일로부터 몇 시간째에 시작하는지 적어둔 것
    labels = d['month_labels']  # labels = 화면에 쓸 월 이름표 목록('1월','2월'…)
    cur = d['cur_month']        # cur = 지금이 몇 번째 달인지(0=1월)
    H0, H1 = ms[0], ms[-1]      # H0·H1 = 달력 전체의 시작 시각·끝 시각(단위=시간)
    start_date = datetime.date.fromisoformat(d['start_date'])
    limits = user.get('limits', {})
    user_txns = user.get('txns', [])

    def date_of(h):
        """경과시간(h, 시작일 기준 시간)을 실제 datetime으로 변환. 예: h=60 → 달력 시작일의 3일째 낮 12시."""
        return datetime.datetime.combine(start_date, datetime.time()) + datetime.timedelta(hours=float(h))

    WD = ['월', '화', '수', '목', '금', '토', '일']   # 요일 이름표(월요일=0으로 세는 파이썬 순서에 맞춤)

    def label_of(h):
        """경과시간(h)을 'M/D(요일)' 형태 표시 라벨로 변환 — 발주 안내 카드·결품 예측 문구에 쓰임."""
        dt = date_of(h)   # dt = 그 시각의 실제 날짜
        return '%d/%d(%s)' % (dt.month, dt.day, WD[dt.weekday()])

    cons_ev = _consumption_events(d, today_h)

    # ── 월별 소비량(원재료별) ── 신호등 기준값·정기납품량 산출의 기초 데이터
    nmo = len(labels)   # nmo = 달력에 들어있는 달 수(보통 12)
    moncons = {m['name']: [0.0] * nmo for m in MATERIALS}   # 자재별 월별 소비량 표 — m = 원재료 한 종류(MX-40·CV-10 등)

    def month_of(h):
        """경과시간(h)이 몇 번째 월(인덱스)에 속하는지 반환."""
        for i in range(nmo):   # i = 확인 중인 달 번호(0=1월). 달을 하나씩 짚어 본다
            if ms[i] <= h < ms[i + 1]:   # 그 시각이 i월 시작~다음 달 시작 사이면 i월이 정답
                return i
        return nmo - 1   # 달력 범위를 벗어나면 마지막 달로 친다
    for h, _b, use in cons_ev:   # h = 소비가 일어난 시각, _b = 그 배치번호(여기선 안 씀), use = {자재명: 소비량}
        mi = month_of(h)   # mi = 그 소비가 몇 번째 달에 일어났는지
        for k, q in use.items():   # k = 자재 이름, q = 그때 쓴 양(kg)
            moncons[k][mi] += q   # 그 자재의 그 달 칸에 소비량을 누적
    avg_mon = {k: (sum(v) / max(1, sum(1 for x in v if x > 0))) for k, v in moncons.items()}   # 자재별 월평균 소비량(소비 있었던 달만 평균)
    #   ↑ k = 자재 이름, v = 그 자재의 월별 소비량 12칸, x = 그중 한 달치. 아직 안 쓴 달(0)은 평균에서 빼야 값이 왜곡되지 않는다.

    # ── 안전/주의 기준 (소비량 기반, override 가능) ── 재고 신호등(초록/노랑/빨강)의 경계값
    lim = {}
    for m in MATERIALS:   # m = 원재료 한 종류(RB-20·AD-30·MX-40·CV-10·SV-90)
        daily = avg_mon[m['name']] / 30.0   # daily = 그 자재의 하루 평균 소비량(kg) = 월평균 ÷ 30일
        ov = limits.get(m['id'], {})        # ov = 사용자가 ⚙에서 직접 고쳐둔 기준값(없으면 빈 값 → 아래 기본 계산식 사용)
        lim[m['id']] = {'safety': float(ov.get('safety', round(daily * 8))),    # 안전재고 = 일평균소비×8일(기본값, 원재료 모달 ⚙에서 override 가능) — 이 아래면 빨강
                        'warn': float(ov.get('warn', round(daily * 22))),        # 주의재고 = 일평균소비×22일(기본값) — 이 아래면 노랑, 이상이면 초록
                        'lead': _f(ov.get('lead', _LEAD_DAYS.get(m['name'], 14)))}

    # ── 입출고 타임라인 구성: (h, mat_name, brand|None, delta, kind, meta) ──
    tl = []  # delta>0 입고 / <0 출고   ← tl = 입출고 타임라인. 한 칸 = (시각, 자재명, 브랜드, 증감량, 입고/출고, 부가정보)
    # 초기 기초재고(입고) — H0에 브랜드 분산
    lot_seq = {}   # lot_seq = {자재id: 지금까지 부여한 Lot 일련번호} — Lot 번호를 1씩 늘려가며 붙이기 위함
    for m in MATERIALS:   # m = 원재료 한 종류(RB-20·AD-30·MX-40·CV-10·SV-90)
        warn = lim[m['id']]['warn']   # warn = 그 자재의 주의재고(노란선) 수량
        tot0 = warn * _START_RATIO.get(m['name'], 1.3)   # 시뮬레이션 시작 시점 기초재고 = 주의선×배율(더미)
        nb = len(m['brands'])   # nb = 그 자재를 대는 브랜드(공급사) 수
        for i, br in enumerate(m['brands']):   # br = 브랜드 하나. 기초재고를 브랜드 수만큼 똑같이 나눠 넣는다
            q = round(tot0 / nb, 1)   # q = 그 브랜드 몫 수량
            lot_seq[m['id']] = lot_seq.get(m['id'], 0) + 1   # Lot 일련번호 +1
            tl.append((H0 - 24, m['name'], br, q, '입고',   # 달력 시작 하루 전에 들어와 있던 것으로 잡는다
                       {'lot': _lot(m, br, H0 - 24, lot_seq[m['id']]), 'note': '기초재고'}))
    # 월별 납품(입고) — 그 달 소비량 × 배율, 라운드로빈 브랜드
    for m in MATERIALS:   # m = 원재료 한 종류
        tight = _TIGHT.get(m['name'], 1.05)   # tight = 그 달 소비량 대비 몇 배로 납품받을지(1.05 = 소비량보다 5%만 여유)
        nb = len(m['brands'])
        for mi in range(nmo):   # mi = 몇 번째 달인지(0=1월). 달마다 한 번씩 정기납품을 잡는다
            need = moncons[m['name']][mi]   # need = 그 달에 실제로 쓸 예정인 양(kg)
            if need <= 0:   # 그 달에 이 자재를 안 쓰면 납품도 없음 → 건너뜀
                continue
            jit = 0.9 + _sd(lot_seq.get(m['id'], 0) * 13 + mi * 3 + len(m['name'])) * 0.25   # jit = 납품량을 0.9~1.15배로 흔드는 변동폭(늘 딱 떨어지면 부자연스러워서)
            q = round(need * tight * jit, 1)   # q = 실제 납품 수량
            br = m['brands'][mi % nb]   # 브랜드를 달마다 돌아가며 배정(A사 → G사 → A사 …)
            h = ms[mi] + 60  # 그 달이 시작하는 시각에서 60시간 뒤 = 그 달 3일차쯤 입고된 것으로 잡는다
            lot_seq[m['id']] = lot_seq.get(m['id'], 0) + 1
            tl.append((h, m['name'], br, q, '입고',
                       {'lot': _lot(m, br, h, lot_seq[m['id']]), 'note': '정기납품'}))
    # 사용자 수동 입고/출고
    for t in user_txns:   # t = 사용자가 화면에서 입력한 입출고 기록 1건
        try:   # 입력된 날짜 문자열('YYYY-MM-DD')을 '시작일로부터 몇 시간째'로 바꿔본다
            h = (datetime.date.fromisoformat(t['date']) - start_date).days * 24 + 12   # +12 = 그날 낮 12시로 잡는다
        except Exception:   # 날짜가 비었거나 형식이 틀렸으면 오늘 일어난 일로 처리
            h = today_h
        sign = 1 if t.get('type', '입고') == '입고' else -1   # 입고면 +(재고 증가), 출고면 -(재고 감소)
        tl.append((h, t['mat'], t.get('brand'), sign * float(t['qty']), t.get('type', '입고'),
                   {'lot': t.get('lot', ''), 'note': t.get('note', '수동입력'), 'user': True}))
    # 소비(출고) 이벤트
    for h, b, use in cons_ev:   # h = 소비 시각, b = 그 배치번호, use = {자재명: 소비량}
        for k, q in use.items():   # k = 자재 이름, q = 그 배치가 쓴 양(kg)
            tl.append((h, k, None, -q, '출고', {'batch': str(b)}))   # 소비는 마이너스 수량으로 기록

    tl.sort(key=lambda x: (x[0], 0 if x[3] > 0 else 1))   # 시각순, 동시각이면 입고를 출고보다 먼저 처리(재고 마이너스 방지)

    # ════════ [5] 타임라인 적분 — 브랜드별 잔량·이력·추이선 계산 ════════
    # bal = 지금까지 계산된 잔량 {자재id: {브랜드: 남은 수량}} — 타임라인을 앞에서부터 훑으며 계속 갱신된다
    bal = {m['id']: {br: 0.0 for br in m['brands']} for m in MATERIALS}   # m = 원재료 한 종류, br = 브랜드 하나
    lots = {m['id']: [] for m in MATERIALS}      # 입고 Lot 누적 — 원재료 모달 Lot/IQC 표
    txn_log = {m['id']: [] for m in MATERIALS}   # 이력 — 원재료 모달 입출고 이력 표
    series = {m['id']: [] for m in MATERIALS}    # (h, total) — whChart 재고추이 그래프의 좌표열
    out_alerts = []

    def total(mid):
        """자재 mid의 전체 브랜드 잔량 합계(현재 시점의 총 재고량)."""
        return sum(bal[mid].values())

    snap_bal = None  # today_h 경계 잔량(현재고) — 신호등·발주 계산은 전부 이 스냅샷 기준

    # 아래 반복: 시간순으로 늘어놓은 입출고를 앞에서부터 하나씩 적용해 잔량을 계산한다
    #   h = 그 일이 일어난 시각 / name = 자재 이름 / br = 브랜드 / delta = 증감량(+입고 −출고)
    #   kind = '입고' 또는 '출고' / meta = 부가정보(Lot 번호·배치번호·비고 등)
    for h, name, br, delta, kind, meta in tl:
        if snap_bal is None and h > today_h:   # 미래 일이 처음 나온 순간 = 지금 잔량이 '현재고' → 사진 찍듯 따로 저장
            snap_bal = {mid: dict(brs) for mid, brs in bal.items()}   # mid = 자재id, brs = 그 자재의 브랜드별 잔량
        mid = NAME2ID.get(name)   # mid = 자재 이름을 자재 id로 바꾼 것
        if not mid:   # 정의에 없는 자재 이름이면(오타·구버전 데이터) 계산에서 제외
            continue
        if delta >= 0:   # 증감량이 0 이상 = 입고(창고에 들어옴)
            b2 = br or MATERIALS_BY_ID[mid]['brands'][0]   # b2 = 어느 브랜드로 넣을지(브랜드가 안 적혀 있으면 첫 번째 브랜드)
            if b2 not in bal[mid]:   # 정의에 없던 새 브랜드면 잔량 칸을 새로 만들어 준다
                bal[mid][b2] = 0.0
            bal[mid][b2] += delta
            if kind == '입고' and meta.get('lot'):   # Lot 번호가 붙은 정식 입고만 Lot 목록에 기록(모달의 Lot/IQC 표에 표시)
                lots[mid].append({'lot': meta['lot'], 'brand': b2, 'qty': round(delta, 1),
                                  'date': date_of(h).date().isoformat(), 'h': h})
        else:   # 증감량이 음수 = 출고(공정에서 소비하거나 수동 출고)
            need = -delta   # need = 이번에 빼내야 할 수량(아직 못 뺀 잔여분)
            # 최대잔량 브랜드부터 차감 — 여러 브랜드 재고가 있을 때 가장 많이 남은 것부터 소비(재고 균형 유지 방식)
            for b2 in sorted(bal[mid], key=lambda x: -bal[mid][x]):   # b2 = 브랜드 하나. 많이 남은 브랜드부터 훑는다
                if need <= 0:   # 필요한 만큼 다 뺐으면 반복 종료
                    break
                take = min(bal[mid][b2], need)   # take = 그 브랜드에서 실제로 뺄 수 있는 양(있는 만큼만)
                bal[mid][b2] -= take
                need -= take
            if need > 0.5:  # 재고로 못 막음 → 결품(마이너스 재고로 표시되어 out_alerts/proj에서 결품 경고로 잡힘)
                b2 = max(bal[mid], key=lambda x: bal[mid][x])   # 그나마 가장 많이 남은 브랜드에 부족분을 마이너스로 몰아 표시
                bal[mid][b2] -= need
        if h <= today_h:   # 입출고 이력은 '오늘까지'만 기록(미래 예정 납품/소비는 추이선엔 쓰되 이력엔 안 보임)
            txn_log[mid].append({'h': h, 'date': date_of(h).date().isoformat(), 'type': kind,
                                 'brand': br or '', 'qty': round(abs(delta), 1),
                                 'batch': meta.get('batch', ''), 'lot': meta.get('lot', ''),
                                 'note': meta.get('note', ''), 'user': meta.get('user', False)})
        if H0 - 48 <= h <= today_h:   # 과거(실적)만 실선 추이로 — 미래는 아래에서 '소비만' 투영
            series[mid].append([round(h, 1), round(total(mid), 1)])
    if snap_bal is None:   # 미래 이벤트가 없으면 현재 잔량이 곧 스냅샷
        snap_bal = {mid: dict(brs) for mid, brs in bal.items()}

    # ── 미래 소비 이벤트(원재료별) — 아래 '재주문 정책 시뮬'에서 추세선(점선 톱니)과 발주 일정에 함께 사용 ──
    fut_cons = {}   # fut_cons = {자재id: [(소비 시각, 소비량), ...]} — 오늘 이후 예정된 소비만 모은 것
    for h, name, br, delta, kind, meta in tl:   # 위와 같은 타임라인을 한 번 더 훑는다
        if h > today_h and delta < 0:   # 오늘 이후 + 마이너스(출고) = 아직 안 일어난 소비
            mid = NAME2ID.get(name)
            if mid:   # 정의에 있는 자재일 때만 담는다
                fut_cons.setdefault(mid, []).append((h, -delta))   # 소비량은 양수로 바꿔 저장

    # ── 현재고(today 스냅샷)/신호등/일분 ──
    def cons_now_daily(mid):
        """자재 mid의 하루 평균 소비량(kg/일) = 월평균 소비량 ÷ 30일."""
        nm = MATERIALS_BY_ID[mid]['name']   # nm = 자재 id를 자재 이름으로 되돌린 것
        return avg_mon[nm] / 30.0
    materials_out = []
    for m in MATERIALS:   # m = 원재료 한 종류. 자재마다 카드 데이터 한 장씩을 만든다
        mid = m['id']
        cur_total = round(sum(snap_bal[mid].values()), 1)   # cur_total = 오늘 기준 총 재고(모든 브랜드 합)
        daily = cons_now_daily(mid)   # daily = 하루 평균 소비량
        days = round(cur_total / daily) if daily > 0 else 999   # days = 지금 재고로 며칠을 버티는지(안 쓰는 자재면 999)
        sf, wn = lim[mid]['safety'], lim[mid]['warn']   # sf = 안전재고(빨간선), wn = 주의재고(노란선)
        light = 'red' if cur_total < sf else 'amber' if cur_total < wn else 'green'   # 재고 신호등: 안전선 미만=빨강, 주의선 미만=노랑, 그 외=초록. 원재료 카드 색상.
        # ════════ [6] 발주(재주문) 로직 — ROP 계산 & look-ahead 발주 시뮬 ════════
        # ── 발주(재주문) 판단 — 다음 정기납품 없다고 가정하고 현재고·소비속도로 계산(구매 발주 관점) ──
        #   재주문점 ROP = 리드타임 동안 소비 + '주의재고'. → 입고가 도착할 때 재고가 주의선(노란선)에 닿게
        #     발주 = 재고가 주의선 아래로 안 내려가게 유지(안전재고가 아니라 주의재고 기준으로 빠듯하지 않게 운용).
        lead = int(round(_f(lim[mid].get('lead', _LEAD_DAYS.get(m['name'], 14)))))
        rop = round(daily * lead + wn)     # 재주문점(ROP) 계산식 = 일평균소비×리드타임일수 + 주의재고. 이 값 밑으로 재고가 내려가면 발주 시급.
        if daily > 0.01:   # 실제로 소비가 있는 자재만 '며칠 뒤 바닥' 계산이 의미가 있다
            days_to_safety = (cur_total - sf) / daily     # 안전선 도달까지(일)
            days_to_rop = (cur_total - rop) / daily       # 재주문점 도달까지(음수=이미 지남)
        else:   # 거의 안 쓰는 자재는 사실상 무한정 버티므로 999일로 둔다
            days_to_safety = days_to_rop = 999.0
        order_urgent = days_to_rop <= 0    # 이미 재주문점을 지났다 → 원재료탭 '발주 안내' 카드에서 긴급 표시
        deplete_when = label_of(today_h + max(0.0, days_to_safety) * 24)     # 안전재고 소진 예상일
        order_by = label_of(today_h + max(0.0, days_to_rop) * 24)           # 이 날짜까지 발주해야 함(발주 기한일)
        # ── 재주문 정책 시뮬(미래) — '앞으로 리드타임 동안 실제 소비(배치 뭉텅이)'를 미리 계산해,
        #   지금 발주 안 하면 도착 전에 주의선(노란선) 아래로 갈 상황이면 발주한다. → 입고가 도착할 때 재고가 주의선 위에 유지.
        #   평균 소비 기반의 고정 재주문점으로는 뭉텅이 소비를 과소평가해 톱니 저점이 주의선 밑으로 내려간다.
        #   추세선(점선 톱니)과 발주 일정(schedule)을 같은 시뮬로 산출 → 항상 일치. 진행 중 발주 있으면 중복 X.
        oq = float(_ORDER_QTY.get(m['name'], round(daily * 30)))   # oq = 한 번 발주할 때 사는 양(kg)
        cons_list = sorted(fut_cons.get(mid, []))   # cons_list = 오늘 이후 예정 소비 [(시각, 양), ...]를 시간순으로
        lead_h = lead * 24.0   # lead_h = 납기(리드타임)를 시간 단위로 바꾼 것
        tgt = wn * 1.7                                                 # 입고 도착 시 목표 재고(주의선 위 — 배치 뭉텅이 오버슈트 버퍼 포함)
        def lead_dem(t0):                                             # [t0, t0+리드] 동안 실제 소비 합(뭉텅이 반영)
            """시각 t0부터 리드타임(lead_h)이 끝날 때까지 예정된 실제 소비량 합계 — 다음 입고 도착 전 얼마나 빠질지.
            (hh = 예정 소비 시각, qq = 그때 쓸 양. t0 이후 ~ t0+납기 이내 것만 더한다.)"""
            return sum(qq for hh, qq in cons_list if t0 < hh <= t0 + lead_h)
        series[mid].append([round(today_h, 1), round(cur_total, 1)])   # 오늘(현재고) — 실선과 이어짐
        # sim_run = 시뮬레이션을 돌리며 변해가는 가상 재고 / pend = 발주해 놓고 아직 안 들어온 건 (도착시각, 수량) / schedule = 발주 일정 목록
        sim_run = float(cur_total); pend = None; schedule = []
        horizon = H1 + 120 * 24   # horizon = 어디까지 앞을 내다볼지(달력 끝 + 120일)
        def place_order(at_h, urgent):
            """at_h 시각에 발주 1건을 스케줄에 등록(도착=at_h+리드타임). 발주 안내 카드의 schedule 목록에 쓰임.
            (at_h = 발주하는 시각, urgent = 지금 당장 넣어야 하는 긴급 건인지.) 반환 = (도착 시각, 도착 수량)."""
            schedule.append(dict(order_by=label_of(at_h), arrive=label_of(at_h + lead_h),
                                 arrive_h=round(at_h + lead_h, 1), qty=round(oq), urgent=urgent, gap=False))
            return (at_h + lead_h, oq)
        if sim_run - lead_dem(today_h) <= tgt:                         # 리드 내 소비하면 주의선 이하 → 지금 발주
            pend = place_order(today_h, True)
        for h, q in cons_list:   # h = 앞으로 소비가 일어날 시각, q = 그때 쓸 양(kg). 시간순으로 하나씩 진행
            if h > horizon:   # 내다보기로 한 기간을 넘어가면 시뮬레이션 종료
                break
            if pend and pend[0] <= h:                                  # 입고 도착 → 재고 반등
                sim_run += pend[1]; series[mid].append([round(pend[0], 1), round(sim_run, 1)]); pend = None
            sim_run = max(0.0, sim_run - q)                            # 소비
            series[mid].append([round(h, 1), round(sim_run, 1)])
            if sim_run <= 0.1 and pend and schedule:                   # 입고 전 결품
                schedule[-1]['gap'] = True
            if pend is None and len(schedule) < 6 and (sim_run - lead_dem(h)) <= tgt:   # look-ahead 재주문
                # ↑ 진행 중인 발주가 없고 · 발주 건수가 6건 미만이고 · 납기 동안 쓸 양을 빼면 목표선 아래로 떨어질 때만 새로 발주
                pend = place_order(h, h <= today_h + 0.1)
        if pend and pend[0] <= horizon:                               # 지평선 내 마지막 입고 반영
            sim_run += pend[1]; series[mid].append([round(pend[0], 1), round(sim_run, 1)])
        reorder = dict(lead=lead, rop=rop, order_urgent=order_urgent, order_qty=round(oq),
                       order_in_days=int(round(days_to_rop)), deplete_in_days=int(round(days_to_safety)),
                       order_by=order_by, deplete_when=deplete_when, schedule=schedule)
        # ↑ reorder: 원재료탭 '발주 안내' 카드 한 자재분(긴급여부·발주까지 며칠·발주기한일·ROP·소진예상일·발주일정)
        # 브랜드별 현재 재고 목록 — br = 브랜드 이름, q = 그 브랜드 잔량. 0.5kg 이하 찌꺼기는 표시하지 않음
        brands = [{'brand': br, 'stock': round(q, 1)} for br, q in snap_bal[mid].items() if q > 0.5]
        # 월별 사용량(이력 집계)
        mon_use = []
        for mi in range(nmo):   # mi = 몇 번째 달인지(0=1월). 달마다 입고 합계·출고 합계를 낸다
            # t = 입출고 이력 1건. 그 달 구간(ms[mi] ~ 다음 달 시작) 안의 '입고'만 골라 더한다
            inq = sum(t['qty'] for t in txn_log[mid] if t['type'] == '입고' and ms[mi] <= t['h'] < ms[mi + 1])
            outq = sum(t['qty'] for t in txn_log[mid] if t['type'] == '출고' and ms[mi] <= t['h'] < ms[mi + 1])
            if inq or outq:   # 그 달에 입고나 출고가 하나라도 있었을 때만 표에 넣는다(빈 달은 생략)
                mon_use.append({'label': labels[mi], 'in': round(inq), 'out': round(outq)})
        materials_out.append({
            # ↓ 이 dict 1개 = 원재료탭 자재 카드 1장 전체의 데이터(재고량·신호등·Lot·이력·공병·추이·발주안내·IQC/MSDS)
            'id': mid, 'name': m['name'], 'unit': m['unit'], 'loc': m['loc'],
            'stock': cur_total, 'days': days, 'light': light, 'safety': sf, 'warn': wn,
            'brands': brands, 'all_brands': m['brands'], 'monthly': mon_use,
            'lots': _lots_with_iqc(m, lots[mid]),
            'txns': sorted(txn_log[mid], key=lambda t: -t['h'])[:40],   # 입출고 이력 최신순 40건(t = 이력 1건) — 화면 공병 개수도 이 출고 기록에서 계산
            'series': series[mid],               # whChart 추이 그래프 좌표(오늘 이전 실선+오늘 이후 예측 톱니 점선)
            'reorder': reorder,
            'iqc': m['iqc'], 'msds': m['msds'],
        })

    # ════════ [7] 결품/부족 예측 — proj (오늘 이후 재고 투영선) ════════
    # ── 결품/부족 예측: today 스냅샷에서 출발해 앞으로 적분, 안전선·0 하향 첫 시점 ── whChart 점선 구간의 근거
    proj = {}
    for m in MATERIALS:   # m = 원재료 한 종류. 자재마다 미래 재고 곡선을 따로 그린다
        mid = m['id']
        sf, wn = lim[mid]['safety'], lim[mid]['warn']   # sf = 안전재고(빨간선), wn = 주의재고(노란선)
        run = sum(snap_bal[mid].values())   # today 현재고에서 출발   ← run = 앞으로 나아가며 변해갈 재고량
        pts = [[round(today_h, 1), round(run, 1)]]   # pts = 그래프에 찍을 (시각, 재고) 좌표 목록. 첫 점은 오늘
        warned = dict(amber=False, red=False)   # warned = 경보를 이미 냈는지 표시(같은 자재에 중복 경보 방지)
        horizon = today_h + 60 * 24   # horizon = 앞으로 60일까지만 내다본다
        # 아래 반복: 이 자재와 관련된 오늘 이후 60일 이내의 입출고만 골라 시간순으로 적용
        #   h = 시각 / name = 자재명 / br = 브랜드 / dl = 증감량(+입고 −출고) / kind = 입고·출고 / meta = 부가정보
        for (h, name, br, dl, kind, meta) in sorted(
                [(h, name, br, dl, kind, meta) for (h, name, br, dl, kind, meta) in tl
                 if NAME2ID.get(name) == mid and today_h < h <= horizon]):
            run += dl
            pts.append([round(h, 1), round(run, 1)])
            if not warned['red'] and run < 0:                          # 투영 재고가 처음 0 밑으로 내려가는 시점 = 결품(적색) 경보
                out_alerts.append({'mat': m['name'], 'id': mid, 'kind': 'out', 'h': round(h, 1),
                                   'when': label_of(h), 'batch': meta.get('batch', ''),
                                   'shortfall': round(-run)})
                warned['red'] = True
            elif not warned['amber'] and not warned['red'] and run < sf:  # 처음 안전선 밑으로 내려가는 시점 = 주의(황색) 경보
                out_alerts.append({'mat': m['name'], 'id': mid, 'kind': 'warn', 'h': round(h, 1),
                                   'when': label_of(h), 'batch': meta.get('batch', ''),
                                   'shortfall': round(sf - run)})
                warned['amber'] = True
        proj[mid] = pts   # 자재별 미래 재고 투영 좌표열 — 헤더 경보 배지(wh.alerts)·whChart에서 사용

    out_alerts.sort(key=lambda a: a['h'])   # 경보를 발생 시각이 이른 순으로(a = 경보 1건) — 급한 것부터 위에 오게
    low_n = sum(1 for m in materials_out if m['light'] != 'green')   # 신호등이 초록이 아닌 자재 수 — 원재료탭 요약 카운트
    # ════════ [8] API 응답 조립 — /api/wh/* 최종 반환 ════════
    return {
        'cur_label': labels[cur], 'today_h': round(today_h, 1),
        'materials': materials_out, 'proj': proj, 'alerts': out_alerts,
        'low_count': low_n, 'mat_count': len(materials_out),
        'bom': RAW_PER_BATCH,
    }


# ════════ [9] 보조 함수 — Lot 번호·IQC 더미값 ════════
MATERIALS_BY_ID = {m['id']: m for m in MATERIALS}   # id로 물질정의를 바로 찾기 위한 역참조 테이블(m = 원재료 한 종류)


def _lot(m, brand, h, seq):
    """입고 1건에 부여할 Lot 번호를 생성(예: MX-A-007). 물질 접두어+브랜드 첫글자+일련번호.
    (m = 원재료 한 종류, brand = 공급 브랜드, h = 입고 시각, seq = 그 자재의 몇 번째 입고인지.)"""
    pre = {'RB-20': 'RB', 'AD-30': 'AD', 'MX-40': 'MX', 'CV-10': 'CV', 'SV-90': 'SV'}[m['name']]   # pre = 물질 약칭 2글자
    bc = (brand or '?')[0]   # bc = 브랜드 첫 글자(브랜드가 없으면 '?')
    return '%s-%s-%03d' % (pre, bc, seq)   # 세 조각을 이어 붙인다(일련번호는 3자리로 맞춤)


def _lots_with_iqc(m, lots):
    """입고 Lot 목록에 IQC 더미 분석값(규격 내 결정생성) 부여. 원재료 모달 'Lot/IQC' 탭에 쓰인다.
    (m = 원재료 한 종류, lots = 그 자재로 입고된 Lot 목록.)"""
    out = []
    for lo in sorted(lots, key=lambda x: -x['h'])[:8]:   # lo = Lot 1건. 최근 입고 순으로 8건까지만 성적서를 만든다
        rows = []
        for spec in m['iqc']:   # spec = 검사 항목 하나의 규격(항목명 l · 단위 u · 하한 lo · 상한 hi · 소수자리 d)
            if 'txt' in spec:   # 숫자가 아니라 글로 판정하는 항목(예: 외관='백색 결정성 분말')은 그대로 합격 처리
                rows.append({'l': spec['l'], 'val': spec['txt'], 'pass': True})
                continue
            r = _hash01(lo['lot'] + spec['l'])   # r = Lot번호+항목명으로 만든 0~1 값 — 같은 Lot이면 늘 같은 분석값이 나오게
            v = spec['lo'] + (spec['hi'] - spec['lo']) * (0.15 + r * 0.7)   # 규격 하한~상한 사이 값으로 결정론적 생성(대부분 합격권)
            v = round(v, spec.get('d', 2))   # 항목마다 정해진 소수 자릿수로 반올림
            rows.append({'l': spec['l'], 'val': v, 'u': spec.get('u', ''),
                         'lo': spec['lo'], 'hi': spec['hi'], 'pass': spec['lo'] <= v <= spec['hi']})   # 하한~상한 안에 들면 합격
        out.append({'lot': lo['lot'], 'brand': lo['brand'], 'qty': lo['qty'], 'date': lo['date'], 'iqc': rows})
    return out


