# -*- coding: utf-8 -*-
"""PQC(공정품질검사, Process Quality Control) 더미 데이터 — CSV 백엔드.

이 파일이 하는 일:
① 공정 중 7개 분석지점(합성 / 용매제거 / Pre·1차·2차·3차 정제 각 '본류' / 충진)에서 채취한 시료의
   분석값(Assay 순도·잔류 AD-30·이합체·이종금속 불순물·색도 APHA·YI)을 배치별로 한 줄씩 기록한다.
② `data/pqc.csv`가 없으면 기동 시 1회, 스케줄에서 '오늘까지 지나간 공정 단계'를 전부 뽑아
   더미를 시드하고 이후엔 항상 CSV에서만 읽는다. 화면에서 추가 입력하면 CSV에 append된다.
③ 결과(build())는 대시보드 '품질 데이터' 탭의 PQC 하위탭(분류 선택 → 추세/SPC) 데이터 소스이며,
   데이터분석 탭의 배치 원인분석·정제단계 비교에도 같은 값이 재사용된다.
컬럼: idx·batchNo·분류(cat)·정제기(tank)·세부사항(detail)·분석일(date) + ASSAY·FREE AD-30·이합체(2채널)·이종금속(2채널)·색도(APHA)·YI
"""
import os          # os = 운영체제(파일·폴더) 도구상자. 경로 만들기·파일 있는지 확인 등
import csv         # csv = 엑셀에서 여는 그 CSV(쉼표로 칸을 나눈 표 파일)를 읽고 쓰는 도구상자
import safe_io   # CSV 저장은 임시파일+원자 교체(쓰다 실패해도 반쪽 파일을 안 남긴다)
import align_metrics as _A   # 배치 이름의 연도 두 자리
import datetime    # datetime = 날짜·시각 계산 도구상자
import math        # math = 수학 함수 상자(여기선 sin·floor만 씀)

import warehouse as WH   # 배치번호·분석일의 단일 출처(스케줄)를 읽어 오는 곳

# ════════ [1] 경로·분류(분석지점) 정의 ════════
DIR = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(DIR, "data")     # 데이터 폴더(…/fp_project/data)
CSV = os.path.join(DATA, "pqc.csv")  # 이 파일이 읽고 쓸 CSV 파일(…/data/pqc.csv)

# 분류(공정 분석지점) = 공정 순서대로 7개 — 시료를 뜨는 설비가 다르면 분석값의 성격도 다르다.
#   합성 → 용매제거 → Pre정제 → 1·2·3차 정제 → 충진. 정제를 거칠수록 순도↑·불순물↓·색도↓가 된다.
CATS = ['FP 합성', '용매제거', 'Pre 정제 본류', '1차 정제 본류', '2차 정제 본류', '3차 정제 본류', '충진']
# 합류(1차정제) 전 단계는 A·B 두 라인에서 각각 시료를 뜬다 → 배치명에 라인이 붙는다(26#66A/26#66B).
# 1차정제부터는 두 라인이 합쳐진 하나의 흐름이라 라인 표기가 없다(26#66).
AB_CATS = ('FP 합성', '용매제거', 'Pre 정제 본류')
# 분류별로 시료를 뜨는 공정 스텝(스케줄의 설비 이름) — 그 스텝이 끝난 시각이 곧 분석일이 된다
CAT_LANE = {'FP 합성': 'R2', '용매제거': 'DRYER', 'Pre 정제 본류': 'PRE', '1차 정제 본류': 'D1',
            '2차 정제 본류': 'D2', '3차 정제 본류': 'D3', '충진': 'FILL'}
TANK = {'FP 합성': 'R-H041B', '용매제거': 'T-H051', 'Pre 정제 본류': 'T-H056', '1차 정제 본류': 'T-H063',
        '2차 정제 본류': 'T-H073', '3차 정제 본류': 'T-H083', '충진': 'T-H091'}   # 분류별 시료를 채취한 설비(탱크)
DETAIL = {'FP 합성': 'CV-10 39.1kg Low Aging', '용매제거': '용매 제거 후', 'Pre 정제 본류': '', '1차 정제 본류': '',
          '2차 정제 본류': '', '3차 정제 본류': '재정제', '충진': '충진 직전 최종'}
# 분류별 정제 진행도(0=합성 직후 … 1=충진). 값 생성 시 '뒤 단계일수록 깨끗해지도록' 기울이는 데 쓴다.
PURITY_STEP = {'FP 합성': 0.0, '용매제거': 0.15, 'Pre 정제 본류': 0.35,
               '1차 정제 본류': 0.55, '2차 정제 본류': 0.75, '3차 정제 본류': 0.92, '충진': 1.0}

# 분류별로 실제 측정되는 분석 채널(항목) 목록 — 프런트 추세 그래프의 채널 선택기가 여기서 옴
CHANNELS = [
    {'k': 'assay', 'name': 'Assay'}, {'k': 'resid_a', 'name': '잔류 AD-30'},
    {'k': 'imp_d_1', 'name': '이합체_1'}, {'k': 'imp_d_2', 'name': '이합체_2'},
    {'k': 'imp_z_1', 'name': '이종금속_1'}, {'k': 'imp_z_2', 'name': '이종금속_2'},
    {'k': 'apha', 'name': '색도(APHA)'},
]
NUMF = ['assay', 'resid_a', 'imp_d_1', 'imp_d_2', 'imp_z_1', 'imp_z_2', 'apha']   # '숫자로 다뤄야 하는' 항목 이름 목록

# ── 사내 품질 시트의 분석 항목(NMR) ──────────────────────────────────────────
# 2026-10-16 현장: "품질 데이터는 주요 항목만 — Cp2Hf·TDMAHf·EA·2.42·2.837·Butoxy. Ethylene amine (1)(2)는 합산,
#   ButoxyCpHf (1)~(4)도 합산, Cp2Hf (1)(2)도 합산". 원천 칸은 시트 이름 그대로 두고(실데이터가 오면 그 칸으로 들어온다),
#   화면은 KEY(합산한 주요 항목)만 본다. 위 옛 채널(assay…)은 데이터 분석 탭이 아직 쓰므로 남긴다.
NMR = ['cp2hf_1', 'cp2hf_2', 'tdmahf', 'ea_1', 'ea_2', 'p242', 'p2837', 'buto_1', 'buto_2', 'buto_3', 'buto_4']
NMR_NAME = {'cp2hf_1': 'Cp2Hf (1)', 'cp2hf_2': 'Cp2Hf (2)', 'tdmahf': 'TDMAHf', 'ea_1': 'Ethylene amine (1)', 'ea_2': 'Ethylene amine (2)',
            'p242': '2.42', 'p2837': '2.837', 'buto_1': 'ButoxyCpHf (1)', 'buto_2': 'ButoxyCpHf (2)', 'buto_3': 'ButoxyCpHf (3)', 'buto_4': 'ButoxyCpHf (4)'}
KEY = [   # 화면에 서는 주요 항목 — of = 더하는 원천 칸
    {'k': 'cp2hf', 'name': 'Cp2Hf', 'of': ['cp2hf_1', 'cp2hf_2'], 'unit': '%'},
    {'k': 'tdmahf', 'name': 'TDMAHf', 'of': ['tdmahf'], 'unit': '%'},
    {'k': 'ea', 'name': 'EA', 'of': ['ea_1', 'ea_2'], 'unit': '%'},
    {'k': 'p242', 'name': '2.42', 'of': ['p242'], 'unit': '%'},
    {'k': 'p2837', 'name': '2.837', 'of': ['p2837'], 'unit': '%'},
    {'k': 'buto', 'name': 'Butoxy', 'of': ['buto_1', 'buto_2', 'buto_3', 'buto_4'], 'unit': '%'},
]
# 품질 데이터 탭은 **모든 항목**(옛 7 + 시트 원천 칸 11)을 보인다 — 주요 항목(KEY, 합산)만 보는 곳은 배치 리포트 분석값 표다
#   (2026-10-16 현장: "품질 데이터에서 보는 건 과거처럼 많은 것이고, 배치 리포트에서만 주요 분석값")
CHANNELS = CHANNELS + [{'k': k, 'name': NMR_NAME[k]} for k in NMR]
# HEADER = CSV 파일의 맨 윗줄(열 제목 줄). 순서까지 이 목록 그대로 파일에 적힌다.
HEADER = ['idx', 'batchNo', 'cat', 'tank', 'detail', 'date',
          'assay', 'resid_a', 'imp_d_1', 'imp_d_2', 'imp_z_1', 'imp_z_2', 'apha', 'yi'] + NMR


# ════════ [2] 결정론적 더미 난수 & 시드 데이터 생성 ════════
def _sd(n):
    """시드용 결정론적 '난수'(0~1). 같은 n을 넣으면 항상 같은 값 → 매번 똑같은 더미가 재현됨."""
    # 왜 진짜 난수(random)를 안 쓰는가:
    #   random을 쓰면 화면을 새로고침할 때마다 분석값이 바뀌어 데모가 어수선해진다.
    #   sin(사인) 곡선은 -1~1 사이를 오르내리는데, 여기에 10000을 곱하면 정수부는 제멋대로 튀고
    #   소수점 이하는 사실상 무작위처럼 보인다. 그 '소수점 이하만' 떼어내 0~1 값으로 쓴다.
    #   수식이 정해져 있으니 같은 n → 언제나 같은 값(= 재현 가능한 가짜 난수).
    x = math.sin(n * 97.13) * 10000.0
    return x - math.floor(x)


def _samples():
    """분석 시료 목록 — 스케줄에서 '오늘까지 실제로 지나간 공정 단계'를 최근 것부터 전부 뽑는다.

    배치번호·분석일을 여기서 따로 만들면 품질 화면의 26#66과 스케줄의 26#66이 다른 배치가 되고,
    지금 돌고 있는 배치엔 분석값이 하나도 없게 된다 — 배치 추적이 성립하지 않는다.
    반환: [(분석일, 배치표기, 분류)] — 합류 전 단계는 라인까지 붙는다(26#66A)."""
    steps, today = WH.sched_steps()
    ev = []
    for num, st in steps.items():
        for cat, lane in CAT_LANE.items():
            keys = (lane + '_A', lane + '_B') if cat in AB_CATS else (lane,)
            for k in keys:
                v = st.get(k)
                if not v or v[1] > today:   # 아직 그 단계를 안 지난 배치는 분석값이 없다
                    continue
                ev.append((v[1], num, k.endswith('_B') and 'B' or 'A', cat))
    ev.sort(reverse=True)   # 최근 것부터
    return [(t.date(), _A.bname(num, ln if cat in AB_CATS else ''), cat) for t, num, ln, cat in ev]


def _nmr(idx, cat):
    """NMR 항목 예시 값(%) — 시료 일련번호(idx)와 분석지점으로 정해지는 고정 난수라 다시 읽어도 같다.
    정제를 거칠수록 줄어든다. 2.42 ppm 은 캔 교체 때 들어온 수분에서 생기는 불순물이라(nmr_2p42 종결 보고) 정제로 덜 빠진다."""
    pp = PURITY_STEP.get(cat, 0.5)
    f = 1 - pp * 0.9
    r = lambda k, lo, hi, ff=f: round((lo + _sd(idx * 0.0137 + k) * (hi - lo)) * ff, 4)
    return dict(cp2hf_1=r(1.71, 0.08, 0.32), cp2hf_2=r(1.93, 0.02, 0.10), tdmahf=r(2.29, 0.15, 0.80, 1 - pp * 0.96),
                ea_1=r(2.71, 0.02, 0.12), ea_2=r(2.97, 0.01, 0.06), p242=r(3.37, 0.01, 0.07, 1 - pp * 0.7),
                p2837=r(3.83, 0.005, 0.035), buto_1=r(4.11, 0.01, 0.08), buto_2=r(4.47, 0.005, 0.05),
                buto_3=r(4.83, 0.003, 0.03), buto_4=r(5.19, 0.002, 0.02))


def _seed_rows():
    """더미 PQC 분석결과 생성. 시료 목록(배치·단계·분석일)은 스케줄에서 가져온다(_samples).
    건수를 임의로 자르지 않는다 — 자르면 오래된 배치만 분석값이 없는 이상한 상태가 된다."""
    rows = []
    for i, (day, bno, cat) in enumerate(_samples()):   # i = 순번. i를 바꿔가며 값이 조금씩 다른 가짜 결과를 찍어낸다
        # pp = 이 분석지점의 정제 진행도(0=합성 직후 … 1=충진). 뒤 단계일수록 순도↑·불순물↓·색도↓가 되게 기울인다
        pp = PURITY_STEP[cat]
        yi = round(_sd(i * 8.3) * 1.2, 2) if cat == '충진' else ''   # YI(황색도)는 최종 제품(충진)에서만 측정
        rows.append(dict(idx=9000 - i, batchNo=bno, cat=cat, tank=TANK[cat], detail=DETAIL[cat],
                         date=day.isoformat(),
                         # 순도(Assay, %) — 합성 직후 91~96%대에서 정제를 거칠수록 99%에 가까워진다
                         assay=round(91 + pp * 7.4 + _sd(i * 1.27) * (2.6 - pp * 1.9), 4),
                         # 아래 불순물·색도는 정제가 진행될수록 (1-pp) 배로 줄어든다
                         resid_a=round((0.002 + _sd(i * 2.13) * 0.017) * (1 - pp * 0.86), 4),
                         imp_d_1=round(_sd(i * 3.71) * 0.72 * (1 - pp * 0.88), 4),   # 이합체 불순물 채널1
                         imp_d_2=round(_sd(i * 4.11) * 0.38 * (1 - pp * 0.88), 4),   # 이합체 불순물 채널2
                         imp_z_1=round((0.040 + _sd(i * 5.33) * 0.040) * (1 - pp * 0.72), 4),
                         imp_z_2=round((0.012 + _sd(i * 6.17) * 0.006) * (1 - pp * 0.72), 4),
                         apha=round((80 + _sd(i * 7.71) * 520) * (1 - pp * 0.82), 1), yi=yi,   # 색도(APHA)
                         **_nmr(9000 - i, cat)))   # NMR 항목 — 이미 있는 파일을 읽을 때 채우는 값과 같은 식(같은 idx 면 같은 값)
    return rows


# ════════ [3] CSV 시드/로드 ════════
def _ensure():
    """pqc.csv가 없으면 _seed_rows()로 더미를 새로 만든다(최초 1회만)."""
    if not os.path.exists(CSV):   # CSV 파일이 아직 없을 때만 = 프로그램을 처음 켠 그 1회만 시드 생성
        os.makedirs(DATA, exist_ok=True)
        # CSV 쓰기 — 엑셀에서 한글이 안 깨지도록 utf-8-sig(BOM)로 저장한다
        safe_io.write_csv(CSV, HEADER, _seed_rows())   # 헤더 + 더미 분석결과 줄들(쓰다 실패하면 파일을 안 남긴다)


def _num(v):
    """CSV 문자열 값을 숫자(float)로 변환. 비었거나 이상하면 None(값 없음)으로 처리."""
    # ※ CSV 파일은 모든 값이 '글자'로 저장된다 — 99.5도 파일 안에서는 문자열 "99.5"다.
    #    그래서 계산에 쓰려면 반드시 float()로 숫자로 되돌려야 한다.
    try:   # CSV에서 읽은 값은 전부 문자열이라 숫자로 바꿔본다
        return float(v)
    except (TypeError, ValueError):   # 칸이 비었거나 숫자가 아닌 글자면 → 값 없음(None)으로 처리해 넘어간다
        return None   # None = "값 없음"을 뜻하는 특별한 값(0과는 다르다 — 0은 '측정했더니 0')


# ════════ [4] 화면용 데이터 조립 ════════
def build(today_date):
    """PQC 전체 결과를 읽어 최신 분석일 순으로 정렬해 반환.
    반환값: rows(분석결과 행 리스트) · channels(분석 채널 정의) · cats(분류 목록).
    '품질 데이터' 탭 PQC 하위탭의 표·추세 그래프가 이 데이터를 그대로 사용한다."""
    _ensure()   # 파일이 없으면 먼저 만들어 두고(위 함수), 아래에서 읽는다
    with open(CSV, "r", encoding="utf-8-sig", newline="") as f:   # 저장된 CSV를 읽기 모드로 열어서
        raw = list(csv.DictReader(f))   # 한 줄 = 딕셔너리 하나로 전부 읽어 들인다(값은 아직 전부 문자열)
    rows = []
    for r in raw:   # r = CSV에서 읽은 표의 한 줄(분석결과 1건). 값은 전부 문자열 상태
        row = dict(idx=int(float(r['idx'])), batchNo=r['batchNo'], cat=r['cat'],
                   tank=r['tank'], detail=r['detail'], date=r['date'])
        for k in NUMF:   # k = 숫자 분석항목 이름 하나(assay·resid_a·imp_d_1 등). 문자열 → 숫자로 바꿔 담는다
            row[k] = _num(r.get(k))
        row['yi'] = _num(r.get('yi'))
        # NMR 항목 — 파일에 칸이 없거나 빈 줄(옛 파일)은 예시 값으로 채운다. 실데이터가 그 칸에 들어오면 그것이 이긴다
        fill = None
        for k in NMR:
            v = _num(r.get(k))
            if v is None:
                fill = fill or _nmr(row['idx'], row['cat'])
                v = fill[k]
            row[k] = v
        for ky in KEY:   # 주요 항목 = 원천 칸의 합(하나도 없으면 값 없음)
            vs = [row[k] for k in ky['of'] if row.get(k) is not None]
            row[ky['k']] = round(sum(vs), 4) if vs else None
        rows.append(row)
    rows.sort(key=lambda r: (r['date'], r['idx']), reverse=True)   # 분석일이 최근인 것부터(같은 날이면 일련번호 큰 것부터) 위로
    return dict(rows=rows, channels=CHANNELS, cats=CATS, key=KEY, nmr_name=NMR_NAME)


def from_rows(rows, extra=None, names=None, order=None):
    """현장 품질 엑셀에서 읽은 줄(qcimport)로 build() 와 같은 모양을 만든다 — 예시 값을 채우지 않는다(없는 칸은 None).
       **항목 목록은 엑셀의 열 그대로**(order = 엑셀 열 순서의 열쇠 · names = 열쇠 → 엑셀 머리 글자 — 현장 2026-10-27: "엑셀에 있는 거 그대로").
       엑셀에 없는 대시보드 항목(이합체 …)은 목록에 안 선다. 분류(cat)도 엑셀 글자이고, 순서만 표준 분류(cat_std) 순 → 모르는 분류는 뒤에.
       order 가 없으면(옛 저장) 옛 7 + 시트 원천 칸 11 + extra."""
    keys = NUMF + ['yi'] + NMR
    out = []
    for r in rows:
        row = dict(r)
        for k in keys:
            row[k] = _num(row.get(k)) if row.get(k) is not None else None
        for ky in KEY:
            vs = [row[k] for k in ky['of'] if row.get(k) is not None]
            row[ky['k']] = round(sum(vs), 4) if vs else None
        out.append(row)
    out.sort(key=lambda r: (str(r.get('date') or ''), int(r.get('idx') or 0)), reverse=True)
    first = {}
    for i, r in enumerate(reversed(out)):            # 분류의 첫 등장 순서(엑셀 위쪽부터)
        first.setdefault(r['cat'], (CATS.index(r['cat_std']) if r.get('cat_std') in CATS else 99, i))
    cats = sorted(first, key=lambda c: first[c])
    if order:
        base = {x['k']: x['name'] for x in CHANNELS}
        chans = [{'k': k, 'name': (names or {}).get(k) or base.get(k) or k} for k in order]
    else:
        chans = CHANNELS + [c for c in (extra or []) if c.get('k') and c['k'] not in {x['k'] for x in CHANNELS}]
    return dict(rows=out, channels=chans, cats=cats, key=KEY, nmr_name=NMR_NAME, real=True)


if __name__ == "__main__":   # 이 파일을 직접 실행(python pqc.py)했을 때만 = 다른 파일이 불러 쓸 땐 실행 안 됨(동작 확인용)
    import json
    d = build(datetime.date.today())
    print("rows:", len(d['rows']))
    print(json.dumps(d['rows'][0], ensure_ascii=False, indent=1))
