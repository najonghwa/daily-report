# -*- coding: utf-8 -*-
"""IQC(원재료 수입검사, Incoming Quality Control) 더미 데이터 — CSV 백엔드.

이 파일이 하는 일:
① 공정에 투입되기 전 원재료 2종을 입고 검사한 결과를 lot별로 기록한다.
   CV-10는 GC-FID로 순도·유기 불순물·수분을, MX-40는 ICP-MS로 금속 미량 불순물(ppb)을 측정한다.
   두 원재료는 측정 항목(채널)이 서로 달라 컬럼 구성이 동적으로 짜인다(data.cols + channels).
② `data/iqc_cv10.csv` · `data/iqc_mx40.csv`가 없으면 기동 시 1회 각각 더미 시드를 생성하고,
   이후엔 항상 CSV에서만 읽는다.
③ 결과(build())는 `/api/iqc`로 서빙되어 대시보드 '품질 데이터' 탭의 IQC CV-10 / IQC MX-40
   하위탭 데이터 소스가 된다. PQC와 동일한 rows·channels 구조라 프런트가 같은 표/추세
   컴포넌트(QcPanel)로 렌더링한다.
"""
import os
import csv
import safe_io   # CSV 저장은 임시파일+원자 교체(쓰다 실패해도 반쪽 파일을 안 남긴다)
import datetime
import math

import bom as BM   # 배치·Lot의 단일 출처 — IQC는 BOM에 적힌 그 Lot의 입고 성적서다

# ════════ [1] 경로 정의 ════════
DIR = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(DIR, "data")   # pqc처럼 CSV 파일이 놓일 data 폴더 경로. 파일명은 아래에서 원재료별로 붙인다.
CSVS = [os.path.join(DATA, f"iqc_{n}.csv") for n in ("cv10", "mx40")]   # 이 모듈이 만드는 CSV 전부(재생성 때 지울 대상)


def _sd(n):   # 결정론적 가짜난수(0~1). 원리·이유는 pqc.py의 _sd 설명 참고.
    """시드용 결정론적 '난수'(0~1). 같은 n을 넣으면 항상 같은 값 → 매번 똑같은 더미가 재현됨."""
    x = math.sin(n * 97.13) * 10000.0
    return x - math.floor(x)


# ════════ [2] 원재료별 분석 채널·표 컬럼 정의 ════════
# ── CV-10 (GC-FID) — 순도(Assay) + 유기 불순물 + Karl Fischer 수분 ──
CV_CH = [('assay', 'Assay'), ('mono_a', '단량체'), ('ald_a', '알데히드'),
          ('iso_c', '이성체C'), ('iso_a', '이성체A'), ('iso_b', '이성체B'),
          ('dim_x', '이량체EX'), ('dim_n', '이량체EN'), ('etc', 'ETC'), ('h2o', 'H2O(KF)')]
CV_COLS = [('batchNo', 'BATCH NO'), ('lot', 'LOT NO'), ('remark', 'REMARK'), ('date', '분석일')]

# ── MX-40 (ICP-MS, ppb) — 금속 불순물 ──
MX_CH = [('al', 'Al'), ('as_', 'As'), ('ba', 'Ba'), ('be', 'Be'), ('ca', 'Ca'), ('cd', 'Cd'),
         ('co', 'Co'), ('cr', 'Cr'), ('cu', 'Cu'), ('fe', 'Fe'), ('ga', 'Ga'), ('in_', 'In'),
         ('k', 'K'), ('mg', 'Mg'), ('mn', 'Mn'), ('na', 'Na'), ('nb', 'Nb'), ('ni', 'Ni'),
         ('pb', 'Pb'), ('sr', 'Sr')]
MX_COLS = [('batchNo', 'BATCH NO'), ('lot', 'LOT'), ('date', '분석일')]


# ════════ [3] 시드 데이터 생성 ════════
def _lots_of(mat):
    """그 원재료가 실제로 투입된 (배치, Lot, 투입일시) 목록 — 최근 투입분부터.

    IQC는 '입고 검사'라 따로 만들 것 같지만, 성적서에 적히는 BATCH NO·LOT은 결국 그 Lot이
    들어간 배치다. 여기서 번호를 새로 지어내면 원재료 투입(BOM)에 없는 Lot이 품질 화면에
    뜨고, Lot으로 배치를 거꾸로 찾는 추적이 끊긴다."""
    seen, out = set(), []
    for r in BM.build()['rows']:
        for l in (r.get('materials') or {}).get(mat, []):
            if l.get('lot') and l['lot'] not in seen:
                seen.add(l['lot'])
                out.append((r['batchNo'], l['lot'], l.get('at') or ''))
    out.sort(key=lambda x: x[2], reverse=True)
    return out


def _cv_rows(today_date, n=173):
    """CV-10 IQC 더미 결과를 최대 n건(기본 173) 생성. 배치·Lot·분석일은 BOM 투입 기록에서 가져온다."""
    rows = []
    for i, (bno, lot, at) in enumerate(_lots_of('CV-10')[:n]):   # i = 순번. i가 달라지면 값도 조금씩 달라진다
        day = (datetime.datetime.fromisoformat(at) - datetime.timedelta(days=1 + int(_sd(i * 3.1) * 20))).date()             if at else today_date   # 입고 검사는 투입보다 앞선다 — 투입일 1~20일 전
        r = dict(idx=173 - i, batchNo=bno, lot=lot, remark='', date=day.isoformat())
        r['assay'] = round(99.60 + _sd(i * 1.27) * 0.09, 4)          # CV-10 순도(%, GC-FID)
        r['mono_a'] = round(0.0020 + _sd(i * 2.13) * 0.0010, 4)  # 유기 불순물
        r['ald_a'] = round(0.0008 + _sd(i * 3.71) * 0.0010, 4)     # 유기 불순물
        r['iso_c'] = round(0.0002 + _sd(i * 4.11) * 0.0006, 4)       # 이성질체 불순물
        r['iso_a'] = round(0.0075 + _sd(i * 5.33) * 0.0028, 4)       # 이성질체 불순물
        r['iso_b'] = round(0.0068 + _sd(i * 6.17) * 0.0022, 4)       # 이성질체 불순물
        r['dim_x'] = round(0.014 + _sd(i * 7.71) * 0.012, 4)        # 이량체 불순물
        r['dim_n'] = round(0.26 + _sd(i * 8.31) * 0.09, 4)         # 이량체 불순물
        r['etc'] = round(0.0030 + _sd(i * 9.11) * 0.0060, 4)         # 기타 미확인 불순물
        r['h2o'] = round(26 + _sd(i * 10.3) * 20, 1)                 # 수분(ppm, Karl Fischer)
        rows.append(r)
    return rows


def _mx_rows(today_date, n=264):
    """MX-40 IQC 더미 결과를 최대 n건(기본 264) 생성. 배치·Lot·분석일은 BOM 투입 기록에서 가져온다.
    일부 lot은 결정론적으로 'spike'(Al/Na/Fe 급증 = 오염 lot 시나리오)를 만들어 이상치 데모용으로 섞는다."""
    for_seed = []
    for i, (bno, lot, at) in enumerate(_lots_of('MX-40')[:n]):   # i = 순번
        day = (datetime.datetime.fromisoformat(at) - datetime.timedelta(days=1 + int(_sd(i * 2.7) * 20))).date()             if at else today_date   # 입고 검사는 투입보다 앞선다 — 투입일 1~20일 전
        spike = _sd(i * 13.1) > 0.86              # 일부 lot에서 Al/Na/Fe 급증(오염 lot)
        r = dict(idx=264 - i, batchNo=bno, lot=lot, date=day.isoformat())
        base = {'al': 20, 'as_': 21, 'ba': 1.01, 'be': 0.10, 'ca': 1.46, 'cd': 0.30, 'co': 0.12,
                'cr': 0.33, 'cu': 0.25, 'fe': 32, 'ga': 0.26, 'in_': 0.19, 'k': 0.73, 'mg': 0.25,
                'mn': 0.56, 'na': 49, 'nb': 1.96, 'ni': 0.28, 'pb': 0.29, 'sr': 0.48}
        for k, b in base.items():   # k = 금속 원소 기호(al·fe·na 등), b = 그 원소의 평상시 기준 농도(ppb)
            v = b * (0.8 + _sd(i * 1.7 + hash(k) % 7) * 0.5)   # 기준값의 0.8~1.3배로 흔들어 실제 측정값처럼 만든다
            if spike and k in ('al', 'na', 'fe'):   # 이 Lot이 오염 시나리오이고, 오염 지표 3원소(Al·Na·Fe)일 때만
                v = b * (30 + _sd(i * 3.3) * 60)  # 오염 lot 급증
            r[k] = round(v, 4)
        for_seed.append(r)
    return for_seed


# ════════ [4] CSV 시드/로드 ════════
def _ensure(name, header, seedfn, today_date):
    """iqc_<name>.csv(cv10 또는 mx40)가 없으면 seedfn()으로 더미 데이터를 새로 만든다(최초 1회만). 파일 경로를 반환."""
    path = os.path.join(DATA, f"iqc_{name}.csv")   # 원재료 이름을 끼워 파일명 완성(iqc_cv10.csv / iqc_mx40.csv)
    # 아래 파일 열기/쓰기 형태는 pqc.py _ensure와 동일 — open 모드·utf-8-sig·newline·DictWriter 설명은 그쪽 참고.
    if not os.path.exists(path):   # 그 CSV가 아직 없을 때만 = 처음 켠 1회만 더미를 만든다(있으면 손대지 않음)
        os.makedirs(DATA, exist_ok=True)
        safe_io.write_csv(path, header, seedfn(today_date))   # 헤더 + 더미 성적서 줄들
    return path   # 만들었든 이미 있었든, 그 파일 경로를 돌려준다(뒤에서 이 경로로 읽는다)


def _num(v):   # 문자열→float 변환(못 바꾸면 None). 원리는 pqc.py의 _num 설명 참고.
    """CSV 문자열 값을 숫자(float)로 변환. 비었거나 이상하면 None(값 없음)으로 처리."""
    try:   # CSV에서 읽은 값은 전부 문자열이라 숫자로 바꿔본다
        return float(v)
    except (TypeError, ValueError):   # 칸이 비었거나 숫자가 아닌 글자면 → 값 없음(None)으로 넘긴다
        return None


# ════════ [5] 화면용 데이터 조립 ════════
def _load(name, header, seedfn, chans, cols, today_date, unit):
    """한 원재료(CV-10 또는 MX-40)의 IQC CSV를 읽어 최신 분석일 순으로 정렬해 반환.
    반환값: rows(분석결과) · channels(수치 분석항목 정의) · cols(BATCH NO/LOT 등 식별 컬럼) · unit(분석장비/단위).
    컬럼(cols)과 채널(channels)이 원재료마다 다르게 동적으로 구성되는 부분이 핵심."""
    path = _ensure(name, header, seedfn, today_date)
    # CSV 읽기(open "r" + DictReader)는 pqc.py build와 동일 패턴 — 자세한 설명은 그쪽 참고.
    with open(path, "r", encoding="utf-8-sig", newline="") as f:   # 저장된 CSV를 읽기 모드로 열어서
        raw = list(csv.DictReader(f))   # 한 줄 = 딕셔너리 하나로 전부 읽어 들인다(값은 아직 전부 문자열)
    numk = [c[0] for c in chans]   # 숫자로 바꿔야 할 분석항목 키 목록(예: assay, h2o, al, fe …)
    rows = []
    for r in raw:   # r = CSV에서 읽은 표의 한 줄(성적서 1건)
        row = dict(idx=int(float(r['idx'])))   # 먼저 idx만 담은 딕셔너리로 시작해, 아래에서 칸을 채워간다
        for c, _l in cols:   # c = 식별 컬럼 키(batchNo·lot·date 등). 이 값들은 글자 그대로 옮긴다
            row[c] = r.get(c, '')   # r.get(c, '') = 그 칸이 없으면 빈 문자열로(오류 방지)
        for k in numk:   # k = 숫자 분석항목 하나. 문자열을 숫자로 바꿔 담는다
            row[k] = _num(r.get(k))
        rows.append(row)
    rows.sort(key=lambda r: (r['date'], r['idx']), reverse=True)   # 분석일 최근 순(같은 날이면 일련번호 큰 순)으로 위에 오게
    return dict(rows=rows, channels=[dict(k=k, name=nm) for k, nm in chans],
                cols=[dict(k=k, name=nm) for k, nm in cols], unit=unit)


def build(today_date):
    """CV-10·MX-40 두 원재료의 IQC 결과를 한 번에 조립. `/api/iqc`가 그대로 이 반환값을 서빙하며,
    대시보드 '품질 데이터' 탭의 IQC CV-10 / IQC MX-40 하위탭이 각각 cv10/mx40 키를 사용한다."""
    cv10_h = ['idx'] + [c[0] for c in CV_COLS] + [c[0] for c in CV_CH]
    mx_h = ['idx'] + [c[0] for c in MX_COLS] + [c[0] for c in MX_CH]
    return dict(
        cv10=_load('cv10', cv10_h, _cv_rows, CV_CH, CV_COLS, today_date, 'GC-FID'),
        mx40=_load('mx40', mx_h, _mx_rows, MX_CH, MX_COLS, today_date, 'ICP-MS (ppb)'))


if __name__ == "__main__":   # 이 파일을 직접 실행(python iqc.py)했을 때만 = 다른 파일이 불러 쓸 땐 실행 안 됨(동작 확인용)
    import json
    d = build(datetime.date.today())
    print("cv10 rows:", len(d['cv10']['rows']), "· mx40 rows:", len(d['mx40']['rows']))
    print(json.dumps(d['cv10']['rows'][0], ensure_ascii=False))
    print(json.dumps(d['mx40']['rows'][0], ensure_ascii=False))
