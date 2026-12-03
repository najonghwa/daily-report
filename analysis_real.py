# -*- coding: utf-8 -*-
"""데이터 분석 탭의 밑감 — 대시보드가 이미 들고 있는 자료로 **배치당 한 줄 넓은 표**를 만든다.

분석(analysis.py)은 이 표 하나만 본다. 표의 열은 셋으로 나뉜다(현장 2026-11-02: "배치별 원재료 데이터랑
품질 데이터, 그리고 공정 데이터로 할 수 있는 것들로"):
  · 원재료 — 창고 › 원재료 투입 기록(Lot·제조사 비중·kg) · 수입검사(IQC, 그 배치에 들어간 Lot 의 값) · 합성 투입량(DMA·n-BuLi) · CpH 투입량(태그)
  · 공정   — 실적 막대(설비별 가동시간·A/B 착수텀·야간 착수·교대조·설비 사이 대기) · 구간별 집계(온도·유량·압력·소요시간) ·
             정제 무게수지의 설정값(초기·초류·후류) · 재처리 투입(초류 리턴·추가 CAN·Flushing)
  · 품질   — 올린 품질 엑셀(PQC)의 분류(분석 지점)마다 항목 전부 + 주요 항목 합
  · 결과   — 생산량·수율(설정 › 생산 실적과 같은 값) · 정제 본류 kg·본류 비율 · 리드타임 · 대기 합
예시 원본(시연)도 같은 길로 만든다 — 예시 PQC·IQC·투입 기록·연습 구간값이 그대로 열이 된다. 지어낸 인과는 없다.

열 열쇠는 이름의 해시(`c` + 7자리)다 — 이름에 든 원재료·공정 글자는 서버가 내보낼 때 가리거나 현장 이름으로 바꾸는데,
열쇠까지 바뀌면 화면이 돌려보낸 열쇠를 서버가 못 찾는다(라벨만 바뀌고 열쇠는 그대로).
"""
import collections
import datetime
import hashlib
import math
import re

import pandas as pd

CAT_RAW, CAT_PROC, CAT_QC, CAT_OUT = '원재료', '공정', '품질', '결과'
CAUSE_CATS = (CAT_RAW, CAT_PROC)
OUTCOME_CATS = (CAT_QC, CAT_OUT)

# 설비 → 공정 이름·순서(표의 '어느 시점 값인가' — 뒤 시점 값으로 앞 시점 값을 설명하면 잘 맞는 게 당연하다)
LANE_STEP = {'R1_A': ('1차합성', 'A'), 'R1_B': ('1차합성', 'B'), 'R2_A': ('2차합성', 'A'), 'R2_B': ('2차합성', 'B'),
             'FILTER': ('여과', ''), 'DRYER': ('용매제거', ''), 'PRE': ('Pre정제', ''), 'D1': ('1차정제', ''),
             'D2': ('2차정제', ''), 'D3': ('3차정제', ''), 'FILL': ('충진', '')}
STEP_ORDER = ['1차합성', '2차합성', '여과', '용매제거', 'Pre정제', '1차정제', '2차정제', '3차정제', '충진']
PURIFY_STEPS = ['Pre정제', '1차정제', '2차정제', '3차정제']
# 품질 분류(표준 이름)의 공정 순서 — 올린 엑셀의 분류 글자는 cat_std 로 여기에 맞춘다. 모르는 분류는 뒤에 선다
QC_STAGE_ORDER = ['FP 합성', '용매제거', 'Pre 정제 본류', '1차 정제 본류', '2차 정제 본류', '3차 정제 본류', '충진']
QC_STAGE_STEP = {'FP 합성': '2차합성', '용매제거': '용매제거', 'Pre 정제 본류': 'Pre정제', '1차 정제 본류': '1차정제',
                 '2차 정제 본류': '2차정제', '3차 정제 본류': '3차정제', '충진': '충진'}
ITEM_NAME = {'temp': '내부온도', 'temp_top': '탑온도', 'flow': '유량', 'flow_rfx': 'Reflux 유량', 'dur': '소요시간', 'press': '압력'}
ITEM_UNIT = {'temp': '℃', 'temp_top': '℃', 'flow': 'kg/h', 'flow_rfx': 'kg/h', 'dur': 'h', 'press': 'bar'}
ENTRY_KIND = {'rret': '초류 리턴', 'can': '추가 CAN', 'flush': 'Flushing', 'cph': 'CpH 투입'}
# 품질 항목의 좋은 방향 — 순도만 높을수록 좋고 나머지(불순물·색도)는 낮을수록 좋다. 모르는 항목은 낮을수록 좋음으로 둔다(품질 시트는 전부 불순물·색도다)
QC_HIGH_GOOD = ('assay',)
WAIT_MAX_H = 150.0        # 설비 사이 빈 시간이 이보다 길면 대기가 아니라 빠져나간 것(드레인)으로 보고 안 더한다 — 서버 자동 드레인 기준과 같은 자


def base_name(nm):
    """'26#37A' → '26#37' (번호 뒤 호기 글자만 뗀다. 'RE28'·'+' 는 번호 안쪽이라 그대로)."""
    s = str(nm or '').strip().upper()
    return re.sub(r'([#0-9])[AB]$', r'\1', s)


def _line_of(nm):
    m = re.search(r'([#0-9])([AB])$', str(nm or '').strip().upper())
    return m.group(2) if m else ''


def _key(slug):
    return 'c' + hashlib.md5(slug.encode('utf-8')).hexdigest()[:7]


def _f(v):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return None if (x != x or x in (float('inf'), float('-inf'))) else x


class _Table:
    """열을 하나씩 등록하며 배치별 값을 모은다 — 열의 뜻(범주·묶음·방향·단위·시점)은 등록할 때 함께 적는다."""

    def __init__(self):
        self.vals = collections.defaultdict(dict)    # key → {batch: value}
        self.meta = {}                               # key → dict(key, label, cat, l1, l2, dir, unit, rank)
        self.order = []

    def put(self, batch, label, cat, l2, value, dir=None, unit='', rank=-1, slug=None):
        v = _f(value)
        if v is None or not batch:
            return
        k = _key(slug or ('%s|%s|%s' % (cat, l2, label)))
        if k not in self.meta:
            self.meta[k] = dict(key=k, label=label, cat=cat, l1=cat, l2=l2, dir=dir, unit=unit, rank=rank)
            self.order.append(k)
        self.vals[k][batch] = v

    def frame(self, batches):
        cols = {k: [self.vals[k].get(b) for b in batches] for k in self.order}
        df = pd.DataFrame(cols, index=batches, dtype=float)
        return df


def _bars_by_batch(bars, today):
    by = collections.defaultdict(list)
    for b in bars or []:
        if not isinstance(b, dict) or b.get('kind') == 'maint':
            continue
        nm = str(b.get('batch') or '').strip()
        if not nm or nm.lower().startswith('nan'):
            continue
        try:
            s, e = float(b['start']), float(b['end'])
        except (KeyError, TypeError, ValueError):
            continue
        if today is not None and s >= float(today):
            continue
        by[base_name(nm)].append(dict(b, start=s, end=e, lane=str(b.get('lane') or ''),
                                      stream=str(b.get('stream') or _line_of(nm) or '')))
    return by


def _shift_team(dt):
    """그 시각의 교대조 — A·B·C·D 를 1~4 로(그룹 비교용 숫자, 크기에 뜻은 없다). 근무표 규칙은 shift.py 하나."""
    try:
        import shift as SH
        o = SH.of(dt.date())
        day0 = int(str(o.get('day_hours') or '08:00')[:2])
        night0 = int(str(o.get('night_hours') or '20:00')[:2])
        team = o['day'] if day0 <= dt.hour < night0 else SH.of((dt - datetime.timedelta(hours=day0)).date())['night']
        return float('ABCD'.index(str(team)[0]) + 1) if str(team)[:1] in 'ABCD' else None
    except Exception:
        return None


def build_wide(src):
    """src = 서버가 모아 준 자료(아래 열쇠, 없는 것은 빈 값으로) → (배치당 한 줄 DataFrame, meta).
       bars · today · start_date · waits · step_rows · purify_weight · feed_weight · bom_rows · pqc · iqc · prod · entries · mat_alias
       DataFrame: index = 배치(base 이름), 열 = 열쇠(c…), 'batch'·'num'·'rework' 열을 함께 둔다. num = 시작 순(1부터)."""
    src = src or {}
    T = _Table()
    today = src.get('today')
    sd = src.get('start_date')
    start_dt = datetime.datetime.combine(sd, datetime.time()) if isinstance(sd, datetime.date) else None
    by = _bars_by_batch(src.get('bars'), today)
    if not by:
        return pd.DataFrame(columns=['batch', 'num', 'rework']), dict(cols=[], batches=[], stage_axes=[], maker_shares={}, mats=[], n=0)

    # ── 공정: 실적 막대 → 설비별 가동시간 · 리드타임 · A/B 착수텀 · 야간 착수 · 교대조 ──
    info = {}
    for b, bl in by.items():
        per = collections.defaultdict(float)
        for x in bl:
            per[x['lane']] += x['end'] - x['start']
        s0 = min(x['start'] for x in bl)
        synth = [x for x in bl if x['lane'] in ('R1_A', 'R1_B', 'R2_A', 'R2_B')]
        info[b] = dict(start=s0, rework=not synth)
        for ln, h in per.items():
            if today is not None and any(x['lane'] == ln and x['end'] > float(today) for x in bl):
                continue   # 아직 도는 공정 — 진행 중 막대의 끝은 설계시간·계획 끝으로 늘린 값이라 가동시간이 아니다(리드타임과 같은 자)
            st, line = LANE_STEP.get(ln, (ln, ''))
            T.put(b, '%s%s 가동시간 (h)' % (st, (' ' + line) if line else ''), CAT_PROC, st, round(h, 1), unit='h',
                  rank=STEP_ORDER.index(st) if st in STEP_ORDER else -1)
        ra = [x for x in bl if x['lane'] == 'R1_A']
        rb = [x for x in bl if x['lane'] == 'R1_B']
        if ra and rb:
            T.put(b, 'A/B 착수텀 (h)', CAT_PROC, '1차합성', round(min(x['start'] for x in rb) - min(x['start'] for x in ra), 1), unit='h', rank=0)
        if ra and start_dt is not None:
            t = start_dt + datetime.timedelta(hours=min(x['start'] for x in ra))
            T.put(b, '야간 착수 (1=야간)', CAT_PROC, '1차합성', 1.0 if (t.hour >= 20 or t.hour < 8) else 0.0, rank=0)
            tm = _shift_team(t)
            if tm is not None:
                T.put(b, '교대조 (A=1·B=2·C=3·D=4)', CAT_PROC, '1차합성', tm, rank=0)
        d3 = [x for x in bl if x['lane'] == 'D3']
        if synth and d3 and (today is None or max(x['end'] for x in d3) <= float(today)):
            T.put(b, '리드타임 합성 시작→3차정제 끝 (h)', CAT_OUT, '생산', round(max(x['end'] for x in d3) - s0, 1), dir='low', unit='h', rank=7)

    # ── 공정: 설비 사이 대기(실적) — 설비마다, 그리고 합 ──
    wsum = collections.defaultdict(float)
    for w in src.get('waits') or []:
        if not isinstance(w, dict) or w.get('drain'):
            continue
        b = base_name(w.get('batch'))
        if b not in by:
            continue
        h = _f(w.get('h'))
        if h is None or h > WAIT_MAX_H:
            continue
        st, line = LANE_STEP.get(str(w.get('lane') or ''), (str(w.get('lane') or ''), ''))
        k = (b, st)
        wsum[k] += h
    tot = collections.defaultdict(float)
    for (b, st), h in wsum.items():
        T.put(b, '%s 뒤 대기 (h)' % st, CAT_PROC, st, round(h, 1), unit='h', rank=STEP_ORDER.index(st) if st in STEP_ORDER else -1)
        tot[b] += h
    if src.get('waits'):                             # 대기 자료가 있을 때만 — 없는 배치는 0 이 아니라 '모름'이다
        for b in by:
            T.put(b, '대기 합 (h)', CAT_OUT, '생산', round(tot.get(b, 0.0), 1), dir='low', unit='h', rank=7)
        # 설비 뒤 대기도 같은 자 — 그 공정을 지나 다음 공정으로 간 배치에 대기 기록이 없으면 안 기다린 것(0)이다. 비워 두면 상관·z 가
        #   '기다린 배치끼리'만 재고 모델은 중앙값으로 채워, 대기가 없던 배치가 기다린 배치처럼 들어갔다(합계 열은 이미 0)
        for b, bl in by.items():
            _ss = {LANE_STEP.get(x['lane'], (x['lane'], ''))[0] for x in bl}
            _last = max((STEP_ORDER.index(s_) for s_ in _ss if s_ in STEP_ORDER), default=-1)
            for s_ in _ss:
                if s_ in STEP_ORDER and STEP_ORDER.index(s_) < _last and (b, s_) not in wsum:
                    T.put(b, '%s 뒤 대기 (h)' % s_, CAT_PROC, s_, 0.0, unit='h', rank=STEP_ORDER.index(s_))

    # ── 공정: 구간별 집계(평균) — 설비·호기·구간·지표마다 한 열 ──
    agg = collections.defaultdict(list)
    for r in src.get('step_rows') or []:
        if not isinstance(r, dict):
            continue
        v = _f(r.get('avg'))
        if v is None:
            continue
        b = base_name(r.get('batch'))
        if b not in by:
            continue
        st = str(r.get('step') or '')
        st = '여과' if st == '필터' else st                 # 집계 표는 '필터', 설비 이름은 '여과' — 한 공정 한 이름
        line = str(r.get('line') or '').strip().upper()
        if st not in ('1차합성', '2차합성'):
            line = ''
        agg[(b, st, line, str(r.get('phase') or ''), str(r.get('item') or ''))].append(v)
    for (b, st, line, ph, it), vs in agg.items():
        nm = ITEM_NAME.get(it, it)
        T.put(b, '%s%s · %s · %s' % (st, (' ' + line) if line else '', ph, nm), CAT_PROC, st, round(sum(vs) / len(vs), 3),
              unit=ITEM_UNIT.get(it, ''), rank=STEP_ORDER.index(st) if st in STEP_ORDER else -1)

    # ── 정제 무게수지 — 설정값(초기·초류·후류)은 공정 조건, 본류(실측)·본류 비율은 결과 ──
    for w in src.get('purify_weight') or []:
        if not isinstance(w, dict):
            continue
        b = base_name(w.get('batch'))
        st = str(w.get('step') or '')
        if b not in by or st not in PURIFY_STEPS:
            continue
        v = {c.get('key'): _f(c.get('val')) for c in (w.get('cols') or []) if isinstance(c, dict)}
        rk = STEP_ORDER.index(st)
        for kk, lab in (('Weight_Initial', '초기 kg(설정)'), ('Weight_Lead', '초류 kg(설정)'), ('Weight_Final', '후류 kg(설정)')):
            if v.get(kk) is not None:
                T.put(b, '%s %s' % (st, lab), CAT_PROC, st, v[kk], unit='kg', rank=rk)
        if v.get('Weight_Main') is not None:
            T.put(b, '%s 본류 kg(실측)' % st, CAT_OUT, '정제 수지', v['Weight_Main'], dir='high', unit='kg', rank=rk, slug='wt|main|' + st)
            if v.get('Weight_Initial'):
                T.put(b, '%s 본류 비율 (%%)' % st, CAT_OUT, '정제 수지', round(100.0 * v['Weight_Main'] / v['Weight_Initial'], 1), dir='high', unit='%', rank=rk,
                      slug='wt|ratio|' + st)

    # ── 원재료: 합성 투입량(MES) ──
    for w in src.get('feed_weight') or []:
        if not isinstance(w, dict):
            continue
        b = base_name(w.get('batch'))
        if b not in by:
            continue
        ln = str(w.get('line') or '').strip().upper()
        v = {c.get('key'): _f(c.get('val')) for c in (w.get('cols') or []) if isinstance(c, dict)}
        sfx = (' ' + ln) if ln else ''
        # 원재료 이름은 투입 기록과 같은 가명(AD-30=DMA · RB-20=n-BuLi) — 서버가 내보낼 때 현장 이름으로 바꾼다. 한 물질이 두 이름으로 서지 않게
        if v.get('DMA_WEIGHT') is not None:
            T.put(b, 'AD-30 투입 kg(계량)%s' % sfx, CAT_RAW, 'AD-30', v['DMA_WEIGHT'], unit='kg', rank=0)
        if v.get('N_BULI_WEIGHT') is not None:
            T.put(b, 'RB-20 투입 kg(계량)%s' % sfx, CAT_RAW, 'RB-20', v['N_BULI_WEIGHT'], unit='kg', rank=0)
        if v.get('SYNTH_START_LEVEL') is not None:
            T.put(b, '합성 시작 레벨 (%%)%s' % sfx, CAT_PROC, '1차합성', v['SYNTH_START_LEVEL'], unit='%', rank=0)

    # ── 원재료: 투입 기록(BOM) — 투입 kg · Lot 수 · 제조사 비중 ──
    lots_by = collections.defaultdict(list)          # (batch, mat) → [(lot, kg, maker)]
    for r in src.get('bom_rows') or []:
        if not isinstance(r, dict):
            continue
        if 'materials' in r:                         # bom.build() 의 배치 카드 모양
            b = base_name(r.get('batchNo') or r.get('batch'))
            if b not in by:
                continue
            for mat, ls in (r.get('materials') or {}).items():
                for l in ls or []:
                    lots_by[(b, mat)].append((str(l.get('lot') or ''), _f(l.get('kg')), str(l.get('maker') or '미상')))
        else:                                        # 화면 자료(HISTORY.bom_rows)의 Lot 한 줄 모양 {b, m, lot, kg, maker}
            b = base_name(r.get('b') or r.get('batch'))
            mat = str(r.get('m') or r.get('mat') or '')
            if b not in by or not mat:
                continue
            lots_by[(b, mat)].append((str(r.get('lot') or ''), _f(r.get('kg')), str(r.get('maker') or '미상')))
    makers_of = collections.defaultdict(set)
    for (b, mat), ls in lots_by.items():
        for _, _, mk in ls:
            makers_of[mat].add(mk)
    maker_shares = collections.defaultdict(dict)     # mat → {batch: {maker: share}}
    for (b, mat), ls in lots_by.items():
        kgs = [kg for _, kg, _ in ls if kg is not None]
        if kgs:
            T.put(b, '%s 투입 kg(기록)' % mat, CAT_RAW, mat, round(sum(kgs), 1), unit='kg', rank=0)
        T.put(b, '%s Lot 수' % mat, CAT_RAW, mat, float(len({lot for lot, _, _ in ls if lot})), rank=0)
        tot_kg = sum(kgs)
        if tot_kg > 0:
            sh = collections.defaultdict(float)
            for _, kg, mk in ls:
                if kg is not None:
                    sh[mk] += kg / tot_kg
        else:                                   # 무게가 없는 원재료(CpH)는 Lot 수로 나눈다
            sh = collections.defaultdict(float)
            for _, _, mk in ls:
                sh[mk] += 1.0 / len(ls)
        maker_shares[mat][b] = {mk: round(s, 4) for mk, s in sh.items()}
        if len(makers_of[mat]) >= 2:
            for mk, s in sh.items():
                T.put(b, '%s %s 비중 (%%)' % (mat, mk), CAT_RAW, mat, round(100 * s, 1), unit='%', rank=0, slug='share|%s|%s' % (mat, mk))
    mats = sorted(m for m, s in makers_of.items() if len(s) >= 2)

    # ── 원재료: 수입검사(IQC) — 그 배치에 들어간 Lot 의 값(kg 가중, 없으면 평균) ──
    alias = dict(src.get('mat_alias') or {})         # IQC 원재료 열쇠 → 투입 기록의 원재료 이름
    lot_batches = collections.defaultdict(list)      # (mat, LOT) → [(batch, kg)]
    for (b, mat), ls in lots_by.items():
        for lot, kg, _ in ls:
            if lot:
                lot_batches[(mat, re.sub(r'[\s\-_]+', '', lot).upper())].append((b, kg))
    for m in (src.get('iqc') or []):
        if not isinstance(m, dict):
            continue
        mk_name = str(m.get('name') or m.get('k') or '')
        mat = alias.get(m.get('k')) or alias.get(mk_name) or mk_name
        chans = [c for c in (m.get('channels') or []) if isinstance(c, dict) and c.get('k')]
        acc = collections.defaultdict(lambda: collections.defaultdict(lambda: [0.0, 0.0]))   # batch → item → [가중합, 가중치합]
        for r in m.get('rows') or []:
            if not isinstance(r, dict):
                continue
            targets = []
            lk = re.sub(r'[\s\-_]+', '', str(r.get('lot') or '')).upper()
            if lk and (mat, lk) in lot_batches:
                targets = lot_batches[(mat, lk)]
            else:
                for bn in str(r.get('batchNo') or '').split('·'):
                    b = base_name(bn)
                    if b in by:
                        targets.append((b, None))
            if not targets:
                continue
            for b, kg in targets:
                w = kg if (kg is not None and kg > 0) else 1.0
                for c in chans:
                    v = _f(r.get(c['k']))
                    if v is None:
                        continue
                    a = acc[b][c['k']]
                    a[0] += w * v; a[1] += w
        for b, items in acc.items():
            for c in chans:
                a = items.get(c['k'])
                if a and a[1] > 0:
                    T.put(b, '%s IQC %s' % (mat, c.get('name') or c['k']), CAT_RAW, mat, round(a[0] / a[1], 4), rank=0,
                          slug='iqc|%s|%s' % (mat, c['k']))

    # ── 원재료·공정: 배치 기록 태그 — CpH 투입량 · 초류 리턴 · 추가 CAN · Flushing ──
    ent = collections.defaultdict(float)
    ent_n = collections.defaultdict(int)
    for e in src.get('entries') or []:
        if not isinstance(e, dict):
            continue
        b = base_name(e.get('batch'))
        if b not in by:
            continue
        kg = _f(e.get('kg'))
        kind = str(e.get('kind') or '')
        if kind not in ENTRY_KIND or kg is None:
            continue
        ent[(b, kind)] += kg
        ent_n[(b, kind)] += 1
    for (b, kind), kg in ent.items():
        if kind == 'cph':
            T.put(b, 'CV-10 투입 kg(태그)', CAT_RAW, 'CV-10', round(kg, 1), unit='kg', rank=1)
        else:
            T.put(b, '%s kg' % ENTRY_KIND[kind], CAT_PROC, '재처리 투입', round(kg, 1), unit='kg', rank=2)
            if kind == 'rret':
                T.put(b, '초류 리턴 횟수', CAT_PROC, '재처리 투입', float(ent_n[(b, kind)]), rank=2)

    # ── 품질(PQC) — 분류(분석 지점)마다 항목 전부 + 주요 항목 합. 같은 배치·분류를 다시 분석했으면 최근 값,
    #    A분·B분을 따로 분석한 지점(합성·용매제거·Pre)은 두 값의 평균 — 표는 배치 단위다 ──
    pq = src.get('pqc') or {}
    chans = [c for c in (pq.get('channels') or []) if isinstance(c, dict) and c.get('k')]
    keys = [c for c in (pq.get('key') or []) if isinstance(c, dict) and c.get('k')]
    latest = {}
    for r in pq.get('rows') or []:
        if not isinstance(r, dict):
            continue
        nm = str(r.get('batchNo') or r.get('batch') or '')
        b = base_name(nm)
        if b not in by:
            continue
        line = _line_of(nm)
        cat = str(r.get('cat') or '')
        std = str(r.get('cat_std') or cat)
        kk = (b, cat, line)
        stamp = (str(r.get('date') or ''), int(_f(r.get('idx')) or 0))
        if kk not in latest or stamp >= latest[kk][0]:
            latest[kk] = (stamp, r, std)
    qc_stage_rank = {s: i for i, s in enumerate(QC_STAGE_ORDER)}
    qc_stages = {}
    merged = collections.defaultdict(lambda: collections.defaultdict(list))   # (b, cat) → item → [값(라인마다)]
    for (b, cat, line), (_, r, std) in latest.items():
        st = QC_STAGE_STEP.get(std, '')
        qc_stages[cat] = (qc_stage_rank.get(std, 99), st)
        for c in chans:
            v = _f(r.get(c['k']))
            if v is not None:
                merged[(b, cat)][('qc', c['k'], c.get('name') or c['k'])].append(v)
        for c in keys:
            v = _f(r.get(c['k']))
            if v is not None:
                merged[(b, cat)][('qck', c['k'], c.get('name') or c['k'])].append(v)
    for (b, cat), items in merged.items():
        st = qc_stages[cat][1]
        rk = STEP_ORDER.index(st) if st in STEP_ORDER else 9
        for (kind, k, name), vs in items.items():
            v = sum(vs) / len(vs)
            if kind == 'qc':
                T.put(b, '%s %s' % (cat, name), CAT_QC, cat, round(v, 4), dir=('high' if k in QC_HIGH_GOOD else 'low'), rank=rk, slug='qc|%s|%s' % (cat, k))
            else:
                T.put(b, '%s 주요 %s' % (cat, name), CAT_QC, cat, round(v, 4), dir='low', rank=rk, slug='qck|%s|%s' % (cat, k))

    # ── 결과: 생산량·수율(설정 › 생산 실적과 같은 값) ──
    for r in src.get('prod') or []:
        if not isinstance(r, dict):
            continue
        b = base_name(r.get('batch'))
        if b not in by:
            continue
        hf, th, pr = _f(r.get('hf')), _f(r.get('theory')), _f(r.get('prod'))
        if hf is not None:
            T.put(b, 'HfCl4 투입 kg (생산 실적 기준)', CAT_RAW, 'HfCl4', hf, unit='kg', rank=0, slug='prod|hf')
        if pr is not None:
            T.put(b, '생산량 kg', CAT_OUT, '생산', pr, dir='high', unit='kg', rank=8, slug='prod|kg')
        if pr is not None and th:
            T.put(b, '수율 (%)', CAT_OUT, '생산', round(100.0 * pr / th, 1), dir='high', unit='%', rank=8, slug='prod|yield')

    # ── 표로 ──
    batches = sorted(by, key=lambda b: (info[b]['start'], b))
    df = T.frame(batches)
    # 값이 하나도 없거나 하나뿐인 열은 뺀다(분석이 상수 열을 못 쓴다)
    keep = [k for k in T.order if df[k].notna().sum() >= 2 and df[k].nunique(dropna=True) >= 2]
    df = df[keep]
    df.insert(0, 'batch', batches)
    df.insert(1, 'num', list(range(1, len(batches) + 1)))
    df.insert(2, 'rework', [1 if info[b]['rework'] else 0 for b in batches])
    cols = [dict(T.meta[k], n=int(df[k].notna().sum())) for k in keep]
    # 정제 단계 분석이 쓸 축 — 품질(분류 순) · 정제 수지(차수 순). 지표마다 단계별 열 열쇠
    stage_axes = []
    qc_order = [c for c, _ in sorted(qc_stages.items(), key=lambda x: (x[1][0], x[0]))]
    if qc_order:
        metrics = []
        for c in chans + keys:
            per = {}
            for cat in qc_order:
                k = _key(('qck' if c in keys else 'qc') + '|%s|%s' % (cat, c['k']))
                if k in df.columns:
                    per[cat] = k
            if len(per) >= 2:
                metrics.append(dict(key=('k_' if c in keys else 'q_') + c['k'], label=('주요 ' if c in keys else '') + str(c.get('name') or c['k']),
                                    dir=('high' if c['k'] in QC_HIGH_GOOD else 'low'), stages=per))
        if metrics:
            stage_axes.append(dict(key='qc', label='품질(분석 지점)', stages=[dict(key=c, label=c) for c in qc_order], metrics=metrics))
    wt_metrics = []
    for slug, lab, d_ in (('wt|ratio|', '본류 비율 (%)', 'high'), ('wt|main|', '본류 kg(실측)', 'high')):
        per = {st: _key(slug + st) for st in PURIFY_STEPS if _key(slug + st) in df.columns}
        if len(per) >= 2:
            wt_metrics.append(dict(key='w_' + slug.split('|')[1], label=lab, dir=d_, stages=per))
    if wt_metrics:
        stage_axes.append(dict(key='wt', label='정제 수지(차수)', stages=[dict(key=st, label=st) for st in PURIFY_STEPS], metrics=wt_metrics))
    meta = dict(cols=cols, batches=[dict(num=i + 1, label=b, rework=int(info[b]['rework']), start=round(info[b]['start'], 1)) for i, b in enumerate(batches)],
                stage_axes=stage_axes, maker_shares={m: dict(v) for m, v in maker_shares.items()}, mats=mats, n=len(batches),
                yield_key=(_key('prod|yield') if _key('prod|yield') in df.columns else None))
    return df, meta
