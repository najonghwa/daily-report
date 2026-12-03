# -*- coding: utf-8 -*-
"""이 파일이 하는 일 — 더미데이터 전체를 사내 DB 이관용 CSV 묶음으로 내보내는 배치 스크립트.
 ① plan_actual.json(시뮬레이션이 만든 계획·실적 스케줄)을 읽어, 배치별로 흩어진 점유 블록들을
   묶어서 batches(배치 마스터)·process_steps(공정 스텝별 시간)·batch_quality(정제차수별 분석값)
   ·monthly_summary(월별 계획/실적 요약) 4개의 '정규화된' 표로 재구성한다.
 ② warehouse.py를 호출해 원재료 입출고 이력·현재고 표(warehouse_txns/warehouse_stock)도 만들고,
   이미 CSV로 관리 중인 운영 데이터(data/, canister_data/ 폴더의 BOM·PQC·공정SPC·재고 등)는
   그대로 복사해 온다.
 ③ 이렇게 모은 모든 CSV 파일을 db_export/ 폴더 한 곳에 모으고, 파일 목록·행수·설명을 적은
   _manifest.csv도 함께 만든다. 결과 db_export/ 폴더는 실제 DB에 적재할 때 그대로 가져다
   쓰는 산출물이며, 화면(대시보드)에는 나타나지 않는다 — CLI로 직접 실행하는 배치성 스크립트.
 ※ 모든 CSV = UTF-8(BOM) · ISO 날짜(YYYY-MM-DD HH:MM) · snake_case 컬럼 → 엑셀/DB import 호환.
   더미데이터 특성상 깨진 한글 배치명(제품B 시리즈)·월 라벨은 이 과정에서 정규화해서 내보낸다.

  실행:  python export_csv.py     →  db_export/ 폴더에 *.csv + _manifest.csv 생성

 ─────────────────────────────────────────────────────────────
 이 파일이 하는 일의 핵심 개념 = '정규화(normalize)' = 중첩된 데이터를 표로 펴기
   JSON(plan_actual.json)은 상자 안에 상자가 든 계층 구조다 — 예: actual(전체) 안에
   여러 '설비 점유 기록'이 있고, 그 기록들이 배치별로 흩어져 있다.
   그런데 엑셀·DB는 '반듯한 표'(가로줄·세로칸)만 받는다. 그래서 이 파일은 계층 데이터를
   'batches(배치 표)·process_steps(공정 표)…' 같은 납작한 표 여러 개로 펴서 CSV로 내보낸다.
   이 '펴기'를 정규화라고 부른다.
 ─────────────────────────────────────────────────────────────
"""
import csv
import datetime
import json
import math
import os
import shutil

import engine_v2 as E

CFG = E.DEFAULT   # 배치 산출량 등 공정 설정 — 계획 엔진과 같은 출처

ROOT = os.path.dirname(os.path.abspath(__file__))   # ROOT = 이 파일이 있는 폴더
OUT = os.path.join(ROOT, 'db_export')               # OUT = 결과 CSV들을 모을 db_export 폴더 경로
ENC = 'utf-8-sig'   # 기존 data/*.csv 와 동일(엑셀 한글 호환) — 'sig'=엑셀이 한글을 알아보게 하는 표식(BOM) 포함

# ════════ [1] 공정 스텝 ↔ 설비 레인 매핑 테이블 ════════
# 논리 스텝 ↔ 설비 레인
STEP_LANES = [
    ('1차합성', ['R1_A', 'R1_B']), ('2차합성', ['R2_A', 'R2_B']),
    ('필터', ['FILTER']), ('용매제거', ['DRYER']), ('Pre정제', ['PRE']),
    ('1차정제', ['D1']), ('2차정제', ['D2']), ('3차정제', ['D3']), ('충진', ['FILL']),
]
# 위 표를 뒤집어서 두 개의 조회용 사전을 만든다.
#   LANE_STEP  = 설비이름 → 그 설비가 담당하는 공정 스텝이름   (예: 'R1_A' → '1차합성')
#   STEP_ORDER = 공정 스텝이름 → 공정 순서번호(0부터)          (예: '1차합성' → 0, '충진' → 8)
LANE_STEP, STEP_ORDER = {}, {}
for _i, (_nm, _ls) in enumerate(STEP_LANES):   # 위 STEP_LANES를 순서대로 훑는다. _i=공정 순서번호, _nm=공정 스텝이름, _ls=그 스텝이 쓰는 설비 목록
    STEP_ORDER[_nm] = _i     # 사전에 "스텝이름 → 순서번호" 항목을 넣기
    for _l in _ls:                             # 한 스텝이 설비 여러 대를 쓸 수 있으므로(예: 1차합성=A라인·B라인) 설비 하나씩 등록
        LANE_STEP[_l] = _nm  # 사전에 "설비이름 → 스텝이름" 항목을 넣기(위 표를 거꾸로 뒤집는 것)
REFS = ['Pre정제', '1차정제', '2차정제', '3차정제']   # 정제 차수 끝날 때마다 분석값 측정


def _sd(n):
    """시드값 n으로부터 0~1 사이의 결정론적(재현 가능한) 더미 난수를 만든다.
    같은 n을 넣으면 항상 같은 값이 나오므로, 배치번호 등으로 매번 똑같은 더미 품질값을 재현할 때 쓴다."""
    x = math.sin(n * 97.13) * 10000.0
    return x - math.floor(x)


def write_csv(name, header, rows):
    """db_export/ 폴더에 name이라는 CSV 파일을 만들어 header(컬럼명 행)와 rows(데이터 행들)를 쓴다.
    UTF-8 BOM 인코딩(엑셀 한글 호환)으로 저장하며, 기록한 행 수를 돌려준다(manifest 집계용)."""
    path = os.path.join(OUT, name)
    with open(path, 'w', newline='', encoding=ENC) as f:
        w = csv.writer(f)      # w = 이 파일에 표의 한 줄씩 써 주는 도구
        w.writerow(header)     # 맨 윗줄 = 컬럼 이름 한 줄
        w.writerows(rows)      # 그 아래 = 데이터 여러 줄 한꺼번에
    return len(rows)   # 몇 줄 썼는지 돌려주기(나중에 목록표에서 행수로 씀)


# ════════ [2] 메인 내보내기 로직 ════════
def main():
    """export_csv.py의 전체 실행 흐름 — plan_actual.json을 읽어 4개 정규화 테이블(배치/공정스텝/
    품질/월별요약)을 만들고, 원재료 입출고 표와 기존 운영 CSV까지 db_export/ 한 곳에 모은 뒤
    _manifest.csv로 목록을 정리한다. `python export_csv.py`로 직접 실행되는 진입점 함수."""
    if not os.path.isdir(OUT):   # 내보낼 db_export/ 폴더가 아직 없으면(맨 처음 실행) 새로 만든다
        os.makedirs(OUT)
    # d = plan_actual.json 파일 전체 내용(시뮬레이션이 만든 계획·실적 스케줄 + 달력 정보)
    d = json.load(open(os.path.join(ROOT, 'plan_actual.json'), encoding='utf-8'))
    start = datetime.datetime.fromisoformat(d['start_date'])   # 시뮬레이션 시간축의 0시에 해당하는 실제 날짜
    today_h = float(d['today_h'])   # '지금 이 순간'이 시뮬레이션 시간축에서 몇 시간째인지(이 값보다 뒤 = 미래)

    def dt(h):
        """시뮬레이션 시각 h(시작시점부터 흐른 시간)를 'YYYY-MM-DD HH:MM' 문자열로 변환(DB용 날짜 포맷)."""
        return (start + datetime.timedelta(hours=float(h))).strftime('%Y-%m-%d %H:%M')

    def clean_batch(bn):
        """더미데이터에서 인코딩이 깨진 한글 배치명(제품B 시리즈)을 정규화해서 돌려준다.
        ASCII(영문/숫자)면 그대로 두고, 아니면 '#'뒤 배치번호만 뽑아 '제품B#N' 형태로 복원."""
        s = str(bn)                # s = 원본 배치명 문자열(예: 'FP#37' 또는 글자가 깨진 이름)
        if s.isascii():            # 영문·숫자만으로 된 멀쩡한 이름이면 손대지 않고 그대로 사용
            return s
        # 인코딩 깨진 한글 배치명 = 제품B 시리즈 → 정규화
        # (여기까지 왔다 = 한글이 깨져 읽을 수 없는 이름. 이 더미데이터에선 그런 이름은 전부 제품B 계열이다)
        n = s.split('#')[-1] if '#' in s else '?'   # n = '#' 뒤에 남아있는 배치번호(번호조차 없으면 '?')
        return '제품B#' + n

    def ptype(bc):
        """정규화된 배치명(bc = 예 '제품B#12')에서 제품 종류(제품B/일반)를 판별."""
        if bc.startswith('제품B'):   # '제품B'로 시작 = 부산물을 되돌려 만든 재생품
            return '제품B'
        return '일반'                # 둘 다 아니면 = 일반 FP 본품 배치

    def bnum(bc):
        """배치명(bc)에서 '#' 뒤의 배치번호만 정수로 추출(실패 시 0)."""
        try:                                    # 이름 맨 뒤가 숫자면 배치번호로 변환
            return int(bc.split('#')[-1])
        except ValueError:                      # 숫자가 아니면(번호 없는 이름) 0으로 처리해 죽지 않게 방어
            return 0

    # ── 블록을 배치별로 묶기 ─────────────────────────────
    # plan_actual.json의 실적(actual)은 "설비 점유 기록"들이 한 줄로 쭉 나열돼 있다.
    # (한 줄 = 어느 배치가 / 어느 설비를 / 몇 시부터 몇 시까지 썼는지)
    # 이걸 배치 이름별로 모아서 by_batch = {배치명: [그 배치의 설비 점유 기록들]} 형태로 재정리한다.
    by_batch = {}
    for b in d.get('actual', []):        # b = 설비 점유 기록 1건(어느 배치가 어느 설비를 언제~언제 썼는지)
        bc = clean_batch(b['batch'])     # bc = 깨진 글자를 고친 배치명(예: '제품B#12')
        by_batch.setdefault(bc, []).append(b)

    manifest = []   # (table, rows, desc)

    # ════════ [3] batches.csv — 배치 마스터 ════════
    brows = []   # 배치 마스터 표에 들어갈 줄들(배치 1개 = 1줄)
    # 배치 하나씩 돌면서: bc = 배치명 · blks = 그 배치가 남긴 설비 점유 기록 전부
    for bc, blks in by_batch.items():
        aS = min(x['start'] for x in blks)   # 이 배치의 실제 착수시각 = 점유 기록들 중 가장 이른 시작
        aE = max(x['end'] for x in blks)     # 이 배치의 실제 완료시각 = 점유 기록들 중 가장 늦은 종료
        # 지금 시각(today_h)이 완료시각을 지났으면 '완료', 아직 착수 전이면 '대기', 그 사이면 '진행중'
        status = '완료' if today_h >= aE else ('대기' if today_h < aS else '진행중')
        num = bnum(bc)                       # 배치번호(숫자)
        typ = ptype(bc)                      # 제품 종류(일반/제품B)
        yld = round(89 + _sd(num + 9) * 7)   # 수율(%) 더미값 — 배치번호로 만든 재현 가능한 89~96% 사이 값
        # 제품 종류별 1배치 생산량(kg) — 계획 엔진과 같은 설정에서 읽는다(공장마다 다르므로 하드코딩 금지)
        kg = CFG['YIELD_B'] if typ == '제품B' else CFG['YIELD_PROD']
        brows.append([bc, typ, num, dt(aS), dt(aE), status, yld, kg])
    brows.sort(key=lambda r: r[3])   # r = 배치 1줄. 4번째 칸(r[3]=착수일시) 기준 시간순 정렬
    n = write_csv('batches.csv',
                  ['batch_no', 'product_type', 'batch_num', 'start_dt', 'end_dt', 'status', 'yield_pct', 'product_kg'],
                  brows)
    manifest.append(('batches.csv', n, '배치 마스터(시작/종료/상태/수율/생산kg)'))

    # ════════ [4] process_steps.csv — 배치×공정스텝(공정시간) ════════
    srows = []   # 공정스텝 표에 들어갈 줄들(배치 1개 × 공정스텝 1개 = 1줄)
    for bc, blks in by_batch.items():   # 배치 하나씩(bc=배치명, blks=그 배치의 설비 점유 기록 전부)
        # 스텝별로 점유구간 통합(같은 스텝 여러 블록 → min start / max end)
        # 정제는 '초류 받기 → 본류 받기'처럼 한 스텝 안에서 기록이 여러 줄로 쪼개져 있다.
        # 그래서 같은 스텝의 기록들을 하나로 합쳐(가장 이른 시작 ~ 가장 늦은 종료) 스텝당 한 구간으로 만든다.
        agg = {}   # agg = {공정 스텝이름: {설비, 시작시각, 종료시각, 초류/본류 구분}}
        for x in blks:   # x = 설비 점유 기록 1건
            # 이 기록이 쓴 설비가 어느 공정 스텝인지 조회(표에 없는 설비면 기록에 적힌 종류/설비명을 그대로 사용)
            step = LANE_STEP.get(x['lane'], x.get('kind', x['lane']))
            # a = 이 스텝의 통합 구간(처음 보는 스텝이면 지금 기록 값으로 새로 만들고, 이미 있으면 기존 것을 가져옴)
            a = agg.setdefault(step, {'lane': x['lane'], 's': x['start'], 'e': x['end'], 'stream': x.get('stream', '')})
            a['s'] = min(a['s'], x['start'])   # 시작시각은 더 이른 쪽으로 넓힌다
            a['e'] = max(a['e'], x['end'])     # 종료시각은 더 늦은 쪽으로 넓힌다
        # 통합된 스텝들을 실제 공정 순서(1차합성 → … → 충진)대로 정렬해 한 줄씩 기록.
        # step = 공정 스텝이름, a = 그 스텝의 통합 점유구간
        for step, a in sorted(agg.items(), key=lambda kv: STEP_ORDER.get(kv[0], 99)):
            # 지금 시각 기준 이 스텝이 끝났는지/아직인지 판정(배치 단위가 아니라 스텝 단위)
            status = '완료' if today_h >= a['e'] else ('대기' if today_h < a['s'] else '진행중')
            dur = round(a['e'] - a['s'], 1)   # 이 스텝에 걸린 시간(h)
            srows.append([bc, STEP_ORDER.get(step, 99), step, a['lane'], a.get('stream', ''),
                          dt(a['s']), dt(a['e']), dur, status])
    srows.sort(key=lambda r: (r[5], r[0]))   # r = 스텝 1줄. 시작일시(r[5]) → 배치명(r[0]) 순으로 정렬
    n = write_csv('process_steps.csv',
                  ['batch_no', 'step_seq', 'step', 'lane', 'stream', 'start_dt', 'end_dt', 'duration_h', 'status'],
                  srows)
    manifest.append(('process_steps.csv', n, '배치별 공정스텝 점유구간(공정시간) — 완료/진행/대기'))

    # ════════ [5] batch_quality.csv — 정제차수별 분석값(측정 완료분만) ════════
    qrows = []   # 품질 표에 들어갈 줄들(배치 1개 × 정제차수 1개 = 1줄)
    for bc, blks in by_batch.items():   # 배치 하나씩(bc=배치명, blks=그 배치의 설비 점유 기록 전부)
        typ = ptype(bc)
        num = bnum(bc)
        # 스텝별 종료시각
        # endh = {정제 스텝이름: 그 스텝이 끝난 시각} — 분석값은 그 정제가 끝나야 측정되므로 종료시각이 곧 측정시각
        endh = {}
        for x in blks:   # x = 설비 점유 기록 1건
            step = LANE_STEP.get(x['lane'], '')   # 이 기록이 쓴 설비가 어느 공정 스텝인지
            if step in REFS:   # 분석값을 재는 정제 4차수(Pre·1·2·3차)에 해당할 때만 종료시각을 기록
                endh[step] = max(endh.get(step, x['end']), x['end'])   # 여러 기록이면 가장 늦게 끝난 시각
        for si, stage in enumerate(REFS):   # 정제 4차수를 순서대로(si=차수 번호 0~3, stage=차수 이름)
            e = endh.get(stage)             # e = 그 차수가 끝난 시각(= 분석 측정 시각)
            if e is None or e > today_h:    # 아직 측정 안 한 차수는 제외(미래기록 X)
                continue                    # (그 차수를 아직 안 거쳤거나, 끝나는 시각이 지금보다 미래인 경우)
            k = num + si * 9   # k = 더미 분석값을 만들 시드값(배치번호+차수로 만들어 항상 같은 값이 재현되게)
            qrows.append([bc, si + 1, stage,
                          round(0.2 + _sd(k) * 0.5, 2),       # 이합체(%)
                          round(1.0 + _sd(k + 1) * 0.8, 2),   # 중간체M(%)
                          round(98.5 + _sd(k + 2) * 1.2, 1),  # Assay(%)
                          round(5 + _sd(k + 3) * 15),         # 색도(APHA)
                          dt(e)])
    qrows.sort(key=lambda r: (r[0], r[1]))   # r = 품질 1줄. 배치명(r[0]) → 정제차수 순서(r[1])로 정렬
    n = write_csv('batch_quality.csv',
                  ['batch_no', 'stage_seq', 'stage', 'imp_d_pct', 'intm_pct', 'assay_pct', 'color_apha', 'measured_dt'],
                  qrows)
    manifest.append(('batch_quality.csv', n, '배치×정제차수 품질 분석값(측정 완료분만 — 미래 미측정 제외)'))

    # ════════ [6] monthly_summary.csv — 월별 계획/실적/생산계획 ════════
    # ms = 달 경계 시각 배열. 시뮬레이션은 시간(h) 단위로만 흐르므로 "몇 시간째부터 새 달인지"를
    #      담아 둔 눈금표다(예: [0, 744, 1416, …] = 0h부터 1월, 744h부터 2월 …).
    ms = d.get('ms', [])
    labels = []   # labels = 각 달의 표시용 이름('2026-07' 형태)
    for i in range(len(ms) - 1):   # 달 경계가 N+1개면 달은 N개 → 마지막 경계는 제외하고 반복
        labels.append((start + datetime.timedelta(hours=ms[i])).strftime('%Y-%m'))
    mrows = []   # 월별 요약 표에 들어갈 줄들(달 1개 = 1줄)
    # 아래는 전부 {달번호: 값} 형태의 월별 집계표들
    #   pm=월별 계획량 · am=월별 실적량 · sp=월별 생산계획(kg)
    pm, am, sp = d.get('plan_monthly', {}), d.get('actual_monthly', {}), d.get('prod_plan', {})

    def _sum(dd, k):
        """월별 딕셔너리(dd)에서 k번째 달 값을 꺼내 합산 — 값이 {제품별:kg} 형태면 전체 합, 단일
        숫자면 그대로, 없으면 빈칸('')을 돌려준다(플랜트에 따라 월별 데이터 형태가 다를 수 있어서)."""
        v = dd.get(str(k))   # v = 그 달의 값(제품별로 쪼개진 사전일 수도, 숫자 하나일 수도, 아예 없을 수도)
        return round(sum(v.values())) if isinstance(v, dict) else (round(v) if isinstance(v, (int, float)) else '')
    for i in range(len(labels)):   # 달을 첫 달(0)부터 마지막 달까지 한 줄씩 기록
        mrows.append([i, labels[i], _sum(pm, i), _sum(am, i), sp.get(str(i), '')])
    n = write_csv('monthly_summary.csv',
                  ['month_idx', 'year_month', 'plan_kg', 'actual_kg', 'prod_plan_kg'],
                  mrows)
    manifest.append(('monthly_summary.csv', n, '월별 계획/실적/생산계획'))

    # ════════ [7] warehouse.json은 런타임 생성 → warehouse.build로 입출고/현재고 테이블 산출 ════════
    try:   # 원재료 재고 모듈이 없거나 계산이 실패해도 나머지 CSV 내보내기는 계속되게 통째로 감싼다
        import warehouse as WH
        wb = WH.build(d, today_h)   # wb = 스케줄을 근거로 계산한 원재료 재고 결과(자재 목록 + 자재별 입출고 이력)
        trows, krows = [], []       # trows=입출고 이력 줄들 · krows=자재별 현재고 줄들
        for m in wb.get('materials', []):   # m = 원재료 1종(예: MX-40)의 재고 정보 한 덩어리
            mid, nm = m.get('id', ''), m.get('name', '')   # mid=자재 코드 · nm=자재 이름
            krows.append([mid, nm, m.get('unit', ''), m.get('loc', ''), m.get('stock', ''),
                          m.get('days', ''), m.get('light', ''), m.get('safety', ''), m.get('warn', ''),
                          (m.get('reorder') or {}).get('lead', '')])
            for t in m.get('txns', []):   # t = 그 자재의 입고/출고 기록 1건
                trows.append([mid, nm, t.get('date', ''), t.get('type', ''), t.get('qty', ''),
                              t.get('brand', ''), t.get('lot', ''), t.get('batch', ''), t.get('note', '')])
        trows.sort(key=lambda r: (r[2], r[1]))   # r = 입출고 1줄. 날짜(r[2]) → 자재명(r[1]) 순 정렬
        n = write_csv('warehouse_txns.csv',
                      ['material_id', 'material', 'date', 'type', 'qty', 'brand', 'lot', 'batch_no', 'note'], trows)
        manifest.append(('warehouse_txns.csv', n, '원재료 입출고 트랜잭션(오늘까지)'))
        n = write_csv('warehouse_stock.csv',
                      ['material_id', 'material', 'unit', 'location', 'stock', 'days_left', 'status', 'safety', 'warn', 'lead_days'], krows)
        manifest.append(('warehouse_stock.csv', n, '원재료 현재고/안전재고/신호등'))
    except Exception as e:   # 재고 계산이 실패하면 이 두 CSV만 건너뛴다 — 왜 빠졌는지는 알려 준다
        print("  [건너뜀] warehouse_txns.csv · warehouse_stock.csv —", e)

    # ════════ [8] 기존 운영 CSV 그대로 복사(data/, canister_data/) ════════
    SKIP = {'wh_txns.csv', 'wh_limits.csv', 'crude_lot_dashboard.csv'}   # 빈 런타임 플레이스홀더(→ 위 warehouse_*) · 쓰지 않는 캐니스터 Crude Lot
    for sub in ('data', 'canister_data'):   # 운영 CSV가 들어있는 두 폴더를 차례로 훑는다
        src = os.path.join(ROOT, sub)
        if not os.path.isdir(src):   # 그 폴더가 아직 없으면(시드 전) 건너뛴다
            continue
        for fn in sorted(os.listdir(src)):   # fn = 폴더 안 파일 이름 하나
            if not fn.endswith('.csv') or fn in SKIP:   # CSV가 아니거나, 빈 껍데기라 제외하기로 한 파일이면 건너뜀
                continue
            shutil.copyfile(os.path.join(src, fn), os.path.join(OUT, fn))   # 가공 없이 db_export/로 그대로 복사
            # 행수 집계
            with open(os.path.join(src, fn), encoding=ENC, errors='replace') as f:
                rc = max(0, sum(1 for _ in f) - 1)   # rc = 데이터 행수(전체 줄수 − 맨 위 컬럼명 행 1줄)
            desc = {
                'bom.csv': '배치별 원재료 투입(BOM) — Lot/투입kg/IQC',
                'pqc.csv': 'PQC 품질검사 이력(탱크/항목/측정값)',
                'process_spec.csv': '공정 설계조건/설계시간(스텝별 표준)',
                'product_stock.csv': '제품 재고',
                'staff.csv': '작업자 명단',
                'work_permits.csv': '안전작업허가(PTW) 이력',
                'clean_hist_dashboard.csv': '캐니스터 세정 이력',
                'rework_cans_dashboard.csv': '리워크 캐니스터',
                'rework_hist_dashboard.csv': '리워크 이력',
            }.get(fn, '운영 데이터(원본 복사)')   # 파일 이름별 한글 설명(목록에 없는 파일이면 기본 문구)
            manifest.append((fn, rc, desc))

    # ── 9) _manifest.csv — 테이블 목록/행수/설명 ──
    write_csv('_manifest.csv', ['table', 'rows', 'description'],
              # 지금까지 만든 표들의 (파일명 t, 행수 r, 설명 ds)를 그대로 목록 CSV 한 줄씩으로
              [[t, r, ds] for (t, r, ds) in manifest])

    # 콘솔 요약(콘솔 인코딩 안전하게 ASCII로)
    import sys
    def _p(s):
        """콘솔 인코딩이 달라도 깨지지 않도록 UTF-8 바이트로 직접 출력(요약 로그용 print 대체)."""
        sys.stdout.buffer.write((s + '\n').encode('utf-8', 'replace'))
    _p(f'[export_csv] -> {OUT}')
    for t, r, ds in manifest:   # 만들어진 표를 한 줄씩 요약 출력(t=파일명, r=행수, ds=설명)
        _p(f'  {t:30s} {r:5d} rows  {ds}')
    _p(f'  total {len(manifest)} tables')


if __name__ == '__main__':   # `python export_csv.py`로 직접 실행했을 때만 내보내기 시작(다른 파일이 import할 땐 실행 안 함)
    main()
