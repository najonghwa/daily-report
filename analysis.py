# -*- coding: utf-8 -*-
"""데이터 분석 탭 — 배치당 한 줄 넓은 표(analysis_real.build_wide 가 만든 것) 위에서 도는 분석 다섯.

  · 영향 요인(analyze_relation · analyze_multi · analyze_hilo · metric_stats) — 수율·품질·공정시간을 무엇이 움직이나
  · 배치 비교(analyze_fail)  — 이 배치는 평소와 무엇이 달랐나(조건·결과의 편차)
  · 전후 비교(analyze_change) — 조건을 바꾼 뒤 달라졌나(전·후 배치 묶음, 전 항목 t검정 + 다중검정 보정)
  · 제조사 비교(analyze_maker) — 원재료 제조사별로 수율·품질이 다른가(투입비중 가중)
  · 정제 단계(analyze_purif)  — 차수마다 kg 을 얼마나 잃고 품질이 얼마나 좋아지나

표는 서버가 자료를 다시 읽을 때마다 `set_wide(df, meta)` 로 넣어 준다 — 예시 원본이든 사내 실적이든 같은 길이다.
열의 뜻(범주·묶음·방향·시점)은 meta 가 들고 있고, 여기서는 그 열쇠로만 다룬다. 빈 칸(NaN)은 어디서나 있을 수 있다:
상관·t검정은 빈 칸을 뺀 배치로, 모델(랜덤포레스트·선형)은 그 변수의 중앙값으로 채워 돌린다.
"""
import math
import re

import numpy as np
import pandas as pd
from scipy import stats
from scipy.ndimage import gaussian_filter
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import ElasticNetCV
from sklearn.metrics import r2_score
from sklearn.model_selection import KFold, cross_val_predict

# ── 표와 열의 뜻 — 서버가 set_wide 로 넣는다 ───────────────────────────────────
_WIDE = None          # pandas.DataFrame — 'batch'·'num'·'rework' + 열쇠(c…) 열
META = dict(cols=[], batches=[], stage_axes=[], maker_shares={}, mats=[], n=0, yield_key=None)
COL_CAT, COL_LABEL, COL_DIR, COL_SUB, COL_RANK, COL_UNIT = {}, {}, {}, {}, {}, {}
ALL_COLS = []
CAUSE_CATS = ('원재료', '공정')       # 사람이 바꿀 수 있는 것 — 원인 후보
OUTCOME_CATS = ('품질', '결과')      # 그 결과 — '동반 결과'로만 보인다
MIN_N = 8             # 관계를 계산하려면 짝지은 배치가 이만큼은 있어야 한다
MODEL_N = 16          # 모델(랜덤포레스트·선형)은 이만큼부터
FDR_Q = 0.05          # q(보정 p)가 이 값보다 작으면 '확실' — 채택한 것들 중 헛다리 비율을 5%로 잡는다는 뜻
DUP_R = 0.995         # 두 변수가 이만큼 같이 움직이면 사실상 같은 변수 — 선형 계수를 못 나눈다
CV_K = 5              # 교차검증 겹 수


def set_wide(df, meta):
    """서버가 만든 넓은 표와 열의 뜻을 받는다(없으면 빈 표)."""
    global _WIDE, META, COL_CAT, COL_LABEL, COL_DIR, COL_SUB, COL_RANK, COL_UNIT, ALL_COLS
    META = dict(cols=[], batches=[], stage_axes=[], maker_shares={}, mats=[], n=0, yield_key=None)
    if isinstance(meta, dict):
        META.update(meta)
    cols = [c for c in META.get('cols') or [] if isinstance(c, dict) and c.get('key')]
    COL_CAT = {c['key']: c.get('cat') for c in cols}
    COL_LABEL = {c['key']: c.get('label') or c['key'] for c in cols}
    COL_DIR = {c['key']: c.get('dir') for c in cols}
    COL_SUB = {c['key']: c.get('l2') for c in cols}
    COL_RANK = {c['key']: int(c.get('rank', -1) or -1) for c in cols}
    COL_UNIT = {c['key']: c.get('unit') or '' for c in cols}
    ALL_COLS = [c['key'] for c in cols]
    _WIDE = df if isinstance(df, pd.DataFrame) else None


def build_chain_dataset():
    """모든 분석이 보는 표 — 서버가 넣어 준 넓은 표의 사본(없으면 빈 표)."""
    if _WIDE is None:
        return pd.DataFrame(columns=['batch', 'num', 'rework'])
    return _WIDE.copy()


def _rng(df, b_from=None, b_to=None):
    """배치 범위(시작 순 번호) 자르기."""
    if b_from is not None:
        df = df[df['num'] >= int(b_from)]
    if b_to is not None:
        df = df[df['num'] <= int(b_to)]
    return df.reset_index(drop=True)


def _col_label(c):
    return COL_LABEL.get(c, c)


def _better_dir(c):
    """클수록 좋은지(high)·작을수록 좋은지(low)·방향 없음(None) — 열의 뜻(meta)이 말한다."""
    return COL_DIR.get(c)


def _stage_rank(c):
    """그 열이 몇 번째 공정에서 나온 값인지(원재료·투입 조건은 -1 또는 0)."""
    return COL_RANK.get(c, -1)


def _g4(x):
    """안내문에 적는 수 — 유효숫자 넷(0.0004 같은 미량 값이 0.0 으로 적히지 않게)."""
    return '%.4g' % float(x)


def _usable(df, cols, min_n=MIN_N):
    """값이 min_n 개 이상 있고 상수가 아닌 열만."""
    out = []
    for c in cols:
        if c not in df.columns:
            continue
        s = pd.to_numeric(df[c], errors='coerce')
        if s.notna().sum() >= min_n and s.nunique(dropna=True) >= 2:
            out.append(c)
    return out


def _filled(X):
    """모델 입력 — 빈 칸을 그 변수의 중앙값으로 채운다(모델은 빈 칸을 못 받는다. 상관·t검정은 이 길을 안 지난다)."""
    X = X.astype(float)
    med = X.median()
    return X.fillna(med).fillna(0.0)


def _default_target():
    if META.get('yield_key') and META['yield_key'] in COL_CAT:
        return META['yield_key']
    for c in ALL_COLS:
        if COL_CAT.get(c) == '결과':
            return c
    for c in ALL_COLS:
        if COL_CAT.get(c) == '품질':
            return c
    return ALL_COLS[0] if ALL_COLS else None


def _ga(w):
    """받침 유무로 '가/이' — 결론 문장용."""
    if not w:
        return '가'
    ch = w[-1]
    if '가' <= ch <= '힣':
        return '이' if (ord(ch) - 0xAC00) % 28 else '가'
    return '가'


# ── 통계 도구 ─────────────────────────────────────────────────────────────────
def _ttest(a, b):
    """t검정(Welch) — 두 묶음 평균이 정말 다른지. 빈 칸은 빼고, 어느 쪽이든 3개 미만이면 (None, None)."""
    a = np.asarray(pd.to_numeric(pd.Series(list(a)), errors='coerce').dropna(), float)
    b = np.asarray(pd.to_numeric(pd.Series(list(b)), errors='coerce').dropna(), float)
    if len(a) < 3 or len(b) < 3:
        return None, None
    if np.std(a) < 1e-12 and np.std(b) < 1e-12:
        return None, None
    t, p = stats.ttest_ind(a, b, equal_var=False)
    return float(t), float(p)


def _bh_fdr(pvals):
    """Benjamini-Hochberg — 항목을 여러 개 훑을 때 우연히 걸린 것을 거른다. (q값 목록, 실제 검정 횟수)."""
    idx = [i for i, p in enumerate(pvals) if p is not None and p == p]
    m = len(idx)
    if m == 0:
        return [None] * len(pvals), 0
    raw = np.asarray([pvals[i] for i in idx], float)
    order = np.argsort(raw, kind='stable')
    ranked = raw[order] * m / np.arange(1, m + 1)
    ranked = np.minimum.accumulate(ranked[::-1])[::-1]
    q = np.empty(m)
    q[order] = np.minimum(ranked, 1.0)
    out = [None] * len(pvals)
    for k, i in enumerate(idx):
        out[i] = float(q[k])
    return out, m


def _p4(p):
    return None if (p is None or p != p) else round(float(p), 4)


def _apply_fdr(rows, praw):
    """행마다 q값·확실 여부를 채우고 검정 회계(화면 띠)를 돌려준다 — 보정은 반올림 전 p 로."""
    qs, m = _bh_fdr(praw)
    for r, q, x in zip(rows, qs, praw):
        r['q_value'] = _p4(q)
        r['significant'] = bool(x is not None and x == x and x < 0.05)
        r['confirmed'] = bool(q is not None and q < FDR_Q)
    return dict(n_tested=m,
                n_sig=sum(1 for x in praw if x is not None and x == x and x < 0.05),
                n_confirmed=sum(1 for r in rows if r['confirmed']),
                n_chance=round(m * 0.05, 1), fdr=FDR_Q)


def _box(vals):
    """상자그림 요약(최소·사분위·최대·수염·이상치·표본 점)."""
    a = np.asarray([float(v) for v in vals if v is not None and v == v], float)
    if len(a) == 0:
        return None
    q1, med, q3 = (float(np.percentile(a, p)) for p in (25, 50, 75))
    iqr = q3 - q1
    lo_f, hi_f = q1 - 1.5 * iqr, q3 + 1.5 * iqr
    inl = a[(a >= lo_f) & (a <= hi_f)]
    whislo = float(inl.min()) if len(inl) else float(a.min())
    whishi = float(inl.max()) if len(inl) else float(a.max())
    outs = [round(float(v), 4) for v in a[(a < lo_f) | (a > hi_f)]]
    step = max(1, len(a) // 60)
    return dict(min=round(float(a.min()), 4), q1=round(q1, 4), med=round(med, 4), q3=round(q3, 4),
                max=round(float(a.max()), 4), whislo=round(whislo, 4), whishi=round(whishi, 4),
                mean=round(float(a.mean()), 4), outliers=outs, n=int(len(a)),
                vals=[round(float(v), 4) for v in a[::step][:60]])


def _dedup_cols(X, cols):
    """선형 모델에 넣기 전 '사실상 같은 변수'를 걷어낸다 — 완전 상관인 둘을 함께 넣으면 계수가 임의로 쪼개진다."""
    keep, drop, V = [], {}, {}
    for c in cols:
        v = X[c].to_numpy(dtype=float)
        sd = float(np.std(v))
        if sd <= 0:
            drop[c] = None
            continue
        z = (v - v.mean()) / sd
        twin = next((k for k in keep if abs(float(np.mean(z * V[k]))) >= DUP_R), None)
        if twin is not None:
            drop[c] = twin
        else:
            keep.append(c); V[c] = z
    return keep, drop


def _linear_fit(X, y, cols):
    """표준화 + ElasticNet 부분 계수 — '1단위 올리면 타깃이 얼마'와 다른 변수를 통제한 순수 효과."""
    keep, drop = _dedup_cols(X, cols)
    if len(keep) < 1 or len(y) < 12:
        return None
    M = X[keep].to_numpy(dtype=float)
    mu, sd = M.mean(0), M.std(0)
    sd[sd == 0] = 1.0
    Z = (M - mu) / sd
    yv = np.asarray(y, dtype=float)
    cv = KFold(n_splits=min(CV_K, max(2, len(yv) // 4)), shuffle=True, random_state=0)
    en = ElasticNetCV(l1_ratio=[.1, .5, .7, .9, .95, 1.0], cv=cv, random_state=0, max_iter=20000)
    try:
        r2 = float(r2_score(yv, cross_val_predict(en, Z, yv, cv=cv)))
        en.fit(Z, yv)
    except (ValueError, np.linalg.LinAlgError):
        return None
    beta = {c: float(b) for c, b in zip(keep, en.coef_)}
    rawb = {c: float(b) / float(sd[i]) for i, (c, b) in enumerate(zip(keep, en.coef_))}
    return dict(r2=round(r2, 3), beta=beta, raw=rawb, drop=drop, kept=keep,
                n_used=int(sum(1 for b in en.coef_ if b != 0)), n_cols=len(keep),
                alpha=round(float(en.alpha_), 5), l1_ratio=round(float(en.l1_ratio_), 2))


SURF_GRID = 22
SURF_LO, SURF_HI = 5, 95
SURF_BG = 70
SURF_SMOOTH = 1.0


def _pdp_surface(model, X, cx, cy, y_true, nums):
    """중요도 상위 두 변수의 반응 곡면(부분의존도) — 모델 예측이지 관측이 아니라 실제 배치 점을 같이 낸다."""
    xs_all, ys_all = X[cx].to_numpy(float), X[cy].to_numpy(float)
    xs = np.linspace(np.percentile(xs_all, SURF_LO), np.percentile(xs_all, SURF_HI), SURF_GRID)
    ys = np.linspace(np.percentile(ys_all, SURF_LO), np.percentile(ys_all, SURF_HI), SURF_GRID)
    if not (np.ptp(xs) > 0 and np.ptp(ys) > 0):
        return None
    gx, gy = np.meshgrid(xs, ys)
    idx = np.linspace(0, len(X) - 1, min(SURF_BG, len(X))).astype(int)
    bg = X.iloc[idx]
    big = pd.concat([bg.assign(**{cx: a, cy: b}) for a, b in zip(gx.ravel(), gy.ravel())], ignore_index=True)
    z = model.predict(big[X.columns]).reshape(SURF_GRID * SURF_GRID, len(bg)).mean(1)
    z = gaussian_filter(z.reshape(SURF_GRID, SURF_GRID), sigma=SURF_SMOOTH, mode='nearest')
    k = int(np.argmax(z))
    mx, my = float(np.median(xs_all)), float(np.median(ys_all))
    ix = int(np.clip(np.searchsorted(xs, mx) - 1, 0, SURF_GRID - 1))
    iy = int(np.clip(np.searchsorted(ys, my) - 1, 0, SURF_GRID - 1))
    return dict(
        x_col=cx, x_label=_col_label(cx), y_col=cy, y_label=_col_label(cy),
        xs=[round(float(v), 4) for v in xs], ys=[round(float(v), 4) for v in ys],
        z=[[round(float(v), 4) for v in row] for row in z], n_bg=int(len(bg)),
        pts=[dict(x=round(float(a), 4), y=round(float(b), 4), z=round(float(c), 4), num=int(d))
             for a, b, c, d in zip(xs_all, ys_all, np.asarray(y_true, float), nums)],
        cur=dict(x=round(mx, 4), y=round(my, 4), z=round(float(z[iy][ix]), 4)),
        opt=dict(x=round(float(xs[k % SURF_GRID]), 4), y=round(float(ys[k // SURF_GRID]), 4), z=round(float(z.ravel()[k]), 4)))


def _late_inputs(tgt, cols):
    """타깃과 같거나 뒤 시점에서 잰 결과값 — 이걸로 타깃을 설명하면 잘 맞는 게 당연하다(막지는 않고 알려 준다)."""
    t = _stage_rank(tgt)
    return [c for c in cols if c != tgt and COL_CAT.get(c) in OUTCOME_CATS and _stage_rank(c) >= max(t, 0)]


def _fit_verdict(r2_rf, r2_lin):
    if r2_rf is None or r2_lin is None:
        return None
    if max(r2_rf, r2_lin) < 0.2:
        return dict(kind='weak', text='두 모델 다 설명력이 낮습니다 — 여기 있는 변수로는 이 지표를 설명하기 어렵습니다. 계수·중요도 순위를 근거로 쓰지 마세요.')
    gap = r2_rf - r2_lin
    if gap > 0.12:
        return dict(kind='curve', text='비선형 모델이 뚜렷하게 낫습니다 — 관계가 굽어 있거나 변수끼리 얽혀 있습니다. 계수를 "1단위당 얼마"로 읽으면 틀립니다.')
    if gap < -0.05:
        return dict(kind='linear', text='선형이 오히려 낫습니다 — 랜덤포레스트가 표본 수에 비해 과하게 복잡한 것입니다. 계수를 그대로 읽으세요.')
    return dict(kind='linear', text='두 모델 성적이 비슷합니다 — 관계가 대체로 직선이라 계수를 "1단위당 얼마"로 읽어도 됩니다.')


# ── 화면 목록 ─────────────────────────────────────────────────────────────────
def relation_meta():
    """변수 고르기 목록 — 열마다 범주(l1)·묶음(l2)·이름·방향·단위·값 있는 배치 수."""
    cols = [dict(key=c['key'], label=c.get('label'), cat=c.get('cat'), l1=c.get('l1'), l2=c.get('l2'),
                 dir=c.get('dir'), unit=c.get('unit') or '', n=c.get('n')) for c in META.get('cols') or []]
    l1s = [x for x in ('원재료', '공정', '품질', '결과') if any(c['l1'] == x for c in cols)]
    l2s = {}
    for c in cols:
        l2s.setdefault(c['l1'], [])
        if c['l2'] not in l2s[c['l1']]:
            l2s[c['l1']].append(c['l2'])
    return dict(all_cols=cols, l1s=l1s, l2s=l2s)


def list_batches():
    """화면이 처음 받는 것 — 배치 목록·변수 목록·정제 단계 축·제조사가 둘 이상인 원재료·기본 타깃."""
    df = build_chain_dataset()
    tgt = _default_target()
    axes = META.get('stage_axes') or []
    note = None
    if not len(df):
        note = '분석할 배치가 없습니다 — 실적 막대가 있는 배치가 표의 줄이 됩니다.'
    elif len(df) < MIN_N:
        note = '배치가 %d개뿐입니다 — 관계·비교 분석은 %d개부터 돕니다(배치 비교는 지금도 됩니다).' % (len(df), MIN_N)
    return dict(batches=list(META.get('batches') or []), relation=relation_meta(),
                purif=dict(axes=axes), mats=list(META.get('mats') or []),
                defaults=dict(target=tgt, hilo_metric=tgt),
                min=(int(df['num'].min()) if len(df) else 0), max=(int(df['num'].max()) if len(df) else 0),
                n=int(len(df)), n_cols=len(ALL_COLS), note=note,
                cats=dict(cause=list(CAUSE_CATS), outcome=list(OUTCOME_CATS)))


# ── 배치 비교 — 이 배치는 평소와 무엇이 달랐나 ────────────────────────────────
def _find_row(df, batch):
    s = str(batch or '').strip()
    if not s:
        return None
    hit = df[df['batch'].astype(str).str.upper() == s.upper()]
    if hit.empty and s.isdigit():
        hit = df[df['num'] == int(s)]
    if hit.empty:
        hit = df[df['batch'].astype(str).str.upper() == re.sub(r'([#0-9])[AB]$', r'\1', s.upper())]
    return None if hit.empty else hit.iloc[0]


def analyze_fail(batch):
    """배치 하나 — 조건(원재료·공정)과 결과(품질·결과)가 다른 배치 평균에서 몇 σ 벗어났나(z).
       빈 칸인 항목은 건너뛰고, 다른 배치 값이 5개 미만이거나 흩어짐이 없는 항목도 뺀다."""
    df = build_chain_dataset()
    row = _find_row(df, batch)
    if row is None:
        return dict(error='%s 배치가 분석 표에 없습니다.' % (batch or ''))
    others = df[df['num'] != int(row['num'])]

    def zs(cats):
        out = []
        for c in ALL_COLS:
            if COL_CAT.get(c) not in cats or c not in df.columns:
                continue
            v = row[c]
            if v is None or v != v:
                continue
            col = pd.to_numeric(others[c], errors='coerce').dropna()
            if len(col) < 5:
                continue
            mu, sd = float(col.mean()), float(col.std())
            if sd <= 1e-9:
                continue
            z = (float(v) - mu) / sd
            out.append(dict(col=c, label=_col_label(c), value=round(float(v), 3), mean=round(mu, 3), z=round(z, 2),
                            cat=COL_CAT.get(c), sub=COL_SUB.get(c), unit=COL_UNIT.get(c), n=int(len(col)), dir=_better_dir(c)))
        out.sort(key=lambda x: -abs(x['z']))
        return out
    drivers, outcomes = zs(CAUSE_CATS), zs(OUTCOME_CATS)
    # '결과가 나쁜 쪽으로 1.5σ 넘게 벗어난 항목' — 규격은 없지만 다른 배치와 견준 자리
    bad = [o for o in outcomes if abs(o['z']) >= 1.5 and ((o['dir'] == 'high' and o['z'] < 0) or (o['dir'] == 'low' and o['z'] > 0))]
    return dict(batch=str(row['batch']), num=int(row['num']), rework=int(row.get('rework', 0) or 0),
                drivers=drivers[:10], outcomes=outcomes[:12], bad=bad[:6], n_other=int(len(others)),
                is_fail=bool(bad), n_fail=len(bad), fails=[], oks=[], fail_list=[])


# ── 그룹 비교 공용 — 두 묶음을 모든 열에서 t검정 + 보정 ────────────────────────
def _scan_groups(df, A, B, skip=(), cols=None):
    rows, ps = [], []
    for c in (ALL_COLS if cols is None else cols):     # 빈 목록은 '훑을 열 없음'(None 만 '전부')
        if c in skip or c not in df.columns:
            continue
        a, b = pd.to_numeric(A[c], errors='coerce'), pd.to_numeric(B[c], errors='coerce')
        if a.notna().sum() < 3 or b.notna().sum() < 3:
            continue
        _, p = _ttest(a, b)
        ma, mb = float(a.mean()), float(b.mean())
        diff = mb - ma
        sd = float(pd.to_numeric(df[c], errors='coerce').std()) or 1e-9
        bt = _better_dir(c)
        ps.append(p if (p is not None and p == p) else None)
        sig = bool(p is not None and p < 0.05)
        verdict = (('개선' if (diff > 0) == (bt == 'high') else '악화') if bt else '변화') if sig else None
        rows.append(dict(col=c, label=_col_label(c), cat=COL_CAT.get(c, '기타'), sub=COL_SUB.get(c),
                         meanA=round(ma, 3), meanB=round(mb, 3), diff=round(diff, 3), nA=int(a.notna().sum()), nB=int(b.notna().sum()),
                         p_value=_p4(p), significant=sig, effect=round(abs(diff) / sd, 2), verdict=verdict,
                         boxA=_box(a.tolist()), boxB=_box(b.tolist())))
    mt = _apply_fdr(rows, ps)
    sig_rows = sorted([r for r in rows if r['significant']], key=lambda r: (not r['confirmed'], -r['effect']))
    return rows, sig_rows, mt


def analyze_hilo(metric=None, pct=30, thr=None, b_from=None, b_to=None):
    """지표가 높은 배치 묶음 vs 낮은 묶음 — 무엇이 달라서 높고 낮은지(원인 후보 / 동반 결과로 나눠)."""
    metric = metric if metric in COL_CAT else _default_target()
    if not metric:
        return dict(error='분석할 지표가 없습니다.')
    pct = min(45, max(10, int(pct)))
    df = _rng(build_chain_dataset(), b_from, b_to)
    df = df[pd.to_numeric(df[metric], errors='coerce').notna()].reset_index(drop=True)
    if len(df) < 10:
        return dict(error='%s 값이 있는 배치가 %d개입니다 — 10개 이상이어야 묶음을 나눌 수 있습니다.' % (_col_label(metric), len(df)))
    vals = pd.to_numeric(df[metric], errors='coerce').astype(float)
    if thr is not None:
        thr = float(thr)
        HI, LO = df[vals > thr], df[vals <= thr]
        split = dict(mode='value', thr=round(thr, 3))
        if len(HI) < 3 or len(LO) < 3:
            return dict(error='기준 %s로 나누니 높은 쪽 %d·낮은 쪽 %d개 — 기준값을 바꾸세요(이 지표 범위 %s~%s).'
                        % (_g4(thr), len(HI), len(LO), _g4(vals.min()), _g4(vals.max())))
    else:
        lo_thr, hi_thr = float(np.percentile(vals, pct)), float(np.percentile(vals, 100 - pct))
        if lo_thr >= hi_thr:   # 값이 몰린 지표(0/1·Lot 수) — 경계 값의 배치가 두 묶음에 다 든다
            return dict(error='%s 값이 몰려 있어 상·하위 %d%% 로 나눌 수 없습니다 — 값 지정으로 나누세요(범위 %s~%s).'
                        % (_col_label(metric), pct, _g4(vals.min()), _g4(vals.max())))
        HI, LO = df[vals >= hi_thr], df[vals <= lo_thr]
        split = dict(mode='pct', pct=pct)
        if len(HI) < 3 or len(LO) < 3:
            return dict(error='높은 쪽·낮은 쪽이 너무 적습니다 — 범위를 넓히거나 % 기준을 키우세요.')
    # 원인 후보와 동반 결과는 **따로** 훑고 따로 보정한다 — 결과 지표로 묶음을 갈랐으니 동반 결과(같은 항목의 이웃 지점·합·생산량)는
    #   p 가 무더기로 작아, 한 묶음으로 보정하면 그 p 들이 앞 순위를 채워 원인 후보의 문턱이 느슨해진다. 화면의 검정 띠(mt)는 원인 후보 것이다.
    _, cause, mt = _scan_groups(df, LO, HI, skip=(metric,), cols=[c for c in ALL_COLS if COL_CAT.get(c) in CAUSE_CATS])
    _, outcome, mt_o = _scan_groups(df, LO, HI, skip=(metric,), cols=[c for c in ALL_COLS if COL_CAT.get(c) in OUTCOME_CATS])
    lab = _col_label(metric)
    lead = [r for r in cause if r['confirmed']] or [r for r in outcome if r['confirmed']]
    if lead:
        desc = ' · '.join('%s%s %s' % (r['label'], _ga(r['label']), '높음' if r['diff'] > 0 else '낮음') for r in lead[:3])
        head = '조건이' if lead[0]['cat'] in CAUSE_CATS else '결과값이'
        concl = ('%s%s 높은 배치는 낮은 배치보다 %s %s 경향입니다 (원인 후보 %d개·동반 결과 %d개 중 확실한 것 %d개).'
                 % (lab, _ga(lab), head, desc, len(cause), len(outcome), mt['n_confirmed'] + mt_o['n_confirmed']))
    elif mt['n_sig']:
        concl = ('%s의 높은 쪽·낮은 쪽을 가른 뚜렷한 항목을 찾지 못했습니다 — 항목 %d개 중 %d개가 걸렸지만 우연히 걸릴 기대 건수가 %s개라 확실한 것이 없습니다.'
                 % (lab, mt['n_tested'], mt['n_sig'], mt['n_chance']))
    else:
        concl = '%s의 높은 쪽·낮은 쪽 배치 사이에 뚜렷한 차이를 찾지 못했습니다.' % lab
    trust = '높음' if min(len(HI), len(LO)) >= 15 else ('보통' if min(len(HI), len(LO)) >= 6 else '낮음(표본 부족)')
    return dict(label=lab, metric=metric, pct=pct, split=split, **mt, nHi=int(len(HI)), nLo=int(len(LO)),
                cause_rows=cause, outcome_rows=outcome, trust=trust, conclusion=concl,
                hi_batches=[r['batch'] for _, r in HI.sort_values(metric, ascending=False).head(10).iterrows()],
                lo_batches=[r['batch'] for _, r in LO.sort_values(metric).head(10).iterrows()])


def metric_stats(metric=None, b_from=None, b_to=None, bins=18):
    """지표 하나의 분포 요약 — 값 기준을 정할 때 참고."""
    metric = metric if metric in COL_CAT else _default_target()
    if not metric:
        return dict(error='지표가 없습니다.')
    df = _rng(build_chain_dataset(), b_from, b_to)
    vals = pd.to_numeric(df[metric], errors='coerce').dropna()
    if len(vals) < 2:
        return dict(error='표본이 부족합니다.')
    a = vals.to_numpy()
    vmin, vmax = float(a.min()), float(a.max())
    q1, med, q3 = (float(np.percentile(a, p)) for p in (25, 50, 75))
    span = max(vmax - vmin, 1e-9)
    nd = (min(8, int(np.ceil(-np.log10(span))) + 2) if span < 0.01 else 3) if span < 1 else (2 if span < 20 else 1)
    r = lambda x: round(float(x), nd)
    edges = np.linspace(vmin, vmax, bins + 1)
    cnt, _ = np.histogram(a, bins=edges)
    hist = [dict(x0=r(edges[i]), x1=r(edges[i + 1]), c=int(cnt[i])) for i in range(bins)]
    return dict(metric=metric, label=_col_label(metric), n=int(len(a)), cat=COL_CAT.get(metric), unit=COL_UNIT.get(metric),
                min=r(vmin), max=r(vmax), mean=r(a.mean()), median=r(med), q1=r(q1), q3=r(q3),
                p10=r(np.percentile(a, 10)), p90=r(np.percentile(a, 90)), std=r(a.std()),
                better=_better_dir(metric), spec=None, lod=None, suggest=r(med), hist=hist, nd=nd)


# ── 전후 비교 ─────────────────────────────────────────────────────────────────
def analyze_change(pre_nums=None, post_nums=None, cols=None):
    """사람이 고른 '전' 배치들과 '후' 배치들 — 전 항목(또는 고른 묶음)을 t검정으로 훑고 보정을 건다."""
    df = build_chain_dataset()
    pre = set(int(x) for x in (pre_nums or []))
    post = set(int(x) for x in (post_nums or []))
    if pre & post:
        return dict(error='같은 배치가 전·후에 모두 들어 있습니다: %s' % sorted(pre & post))
    A = df[df['num'].isin(pre)]
    B = df[df['num'].isin(post)]
    if len(A) < 3 or len(B) < 3:
        return dict(error='전·후 각 3개 이상 배치가 필요합니다(현재 전 %d·후 %d).' % (len(A), len(B)))
    use_cols = [c for c in (cols or []) if c in COL_CAT] or None
    rows, sig_rows, mt = _scan_groups(df, A, B, cols=use_cols)
    conf = [r for r in sig_rows if r['confirmed']]
    qual = [r for r in conf if r['cat'] in OUTCOME_CATS]
    proc = [r for r in conf if r['cat'] == '공정']
    raw = [r for r in conf if r['cat'] == '원재료']
    if conf:
        parts = []
        if qual:
            parts.append('결과·품질 %d개(개선 %d·악화 %d)' % (len(qual), sum(1 for r in qual if r['verdict'] == '개선'), sum(1 for r in qual if r['verdict'] == '악화')))
        if proc:
            parts.append('공정 %d개(예: %s %+g)' % (len(proc), proc[0]['label'], proc[0]['diff']))
        if raw:
            parts.append('원재료 %d개' % len(raw))
        concl = '후에 확실하게 달라진 항목은 %d개입니다 — %s.' % (len(conf), ' · '.join(parts))
    elif sig_rows:
        concl = ('전후에 확실히 달라진 항목이 없습니다 — 항목 %d개를 검정해 %d개가 걸렸지만, 아무 차이가 없어도 우연히 걸릴 기대 건수가 %s개입니다.'
                 % (mt['n_tested'], mt['n_sig'], mt['n_chance']))
    else:
        concl = '전후에 뚜렷한 차이가 없습니다.'
    n_min = min(len(A), len(B))
    trust = '높음' if n_min >= 15 else ('보통' if n_min >= 6 else '낮음(표본 부족)')
    return dict(nA=int(len(A)), nB=int(len(B)), **mt, n_other=len(rows) - len(sig_rows),
                pre_batches=[r['batch'] for _, r in A.sort_values('num').iterrows()],
                post_batches=[r['batch'] for _, r in B.sort_values('num').iterrows()],
                rows=sig_rows, trust=trust, conclusion=concl)


# ── 제조사 비교 ───────────────────────────────────────────────────────────────
def _maker_dist(items, makers_all):
    """제조사별 분포(상자 + 배치 점) — 한 배치 값은 쪼갤 수 없으니 비중이 가장 큰 '주 제조사'에 넣고 비중을 점마다 적는다."""
    grp = {}
    for sh, v, num in items:
        if v is None or v != v:
            continue
        mk = max(sh, key=sh.get)
        grp.setdefault(mk, []).append(dict(v=round(float(v), 4), num=int(num), share=round(sh[mk], 3)))
    out = []
    for mk in makers_all:
        pts = grp.get(mk) or []
        if not pts:
            continue
        vs = np.asarray([p['v'] for p in pts], float)
        q1, med, q3 = (float(x) for x in np.percentile(vs, [25, 50, 75]))
        iqr = q3 - q1
        inr = vs[(vs >= q1 - 1.5 * iqr) & (vs <= q3 + 1.5 * iqr)]
        out.append(dict(maker=mk, n=len(pts), q1=round(q1, 4), med=round(med, 4), q3=round(q3, 4),
                        whislo=round(float(inr.min() if inr.size else vs.min()), 4),
                        whishi=round(float(inr.max() if inr.size else vs.max()), 4),
                        mean=round(float(vs.mean()), 4), pts=pts))
    return out


def _maker_effect(share_rows, col):
    """제조사 전부를 한 숫자로 — 일원분산분석(설명력 η²·p). 묶음은 주 제조사 기준."""
    grp = {}
    for sh, r in share_rows:
        v = r.get(col)
        if v is None or v != v:
            continue
        grp.setdefault(max(sh, key=sh.get), []).append(float(v))
    arrs = [np.asarray(v, float) for v in grp.values() if len(v) >= 2]
    if len(arrs) < 2:
        return None, None
    allv = np.concatenate(arrs)
    gm = allv.mean()
    ss_t = float(((allv - gm) ** 2).sum())
    if ss_t < 1e-12:
        return None, None
    ss_b = float(sum(len(a) * (a.mean() - gm) ** 2 for a in arrs))
    try:
        p = float(stats.f_oneway(*arrs).pvalue)
    except Exception:
        p = float('nan')
    return round(ss_b / ss_t, 4), (float(p) if p == p else None)


def _wmean(share_rows, col):
    """제조사별 투입비중 가중평균 — 한 배치 값을 제조사 비중만큼 쪼개 반영(값이 없는 배치는 뺀다)."""
    acc = {}
    for sh, r in share_rows:
        v = r.get(col)
        if v is None or v != v:
            continue
        for mk, ss in sh.items():
            a = acc.setdefault(mk, [0.0, 0.0]); a[0] += ss; a[1] += ss * float(v)
    return {mk: round(a[1] / a[0], 3) for mk, a in acc.items() if a[0] > 0}


def _auto_diff(share_rows, makers_all, skip=(), top=6):
    """제조사 간 차이가 큰 지표를 자동으로 찾는다(차이 = 가중평균 최대−최소 ÷ 그 지표 전체 표준편차) — 훑은 전체로 보정."""
    out, _praw = [], []
    for c in ALL_COLS:
        if c in skip or COL_SUB.get(c) is None:
            continue
        if COL_CAT.get(c) == '원재료' and '비중' in _col_label(c):
            continue
        vals = np.asarray([float(r[c]) for _, r in share_rows if r.get(c) is not None and r[c] == r[c]], float)
        if len(vals) < 6:
            continue
        sd = float(vals.std())
        if sd < 1e-9:
            continue
        wm = _wmean(share_rows, c)
        if len(wm) < 2:
            continue
        bt = _better_dir(c)
        hi = max(wm, key=wm.get); lo = min(wm, key=wm.get)
        eta2, pv = _maker_effect(share_rows, c)
        _praw.append(pv)
        out.append(dict(metric=c, label=_col_label(c), spread=round((wm[hi] - wm[lo]) / sd, 2), better=bt,
                        means={mk: round(v, 3) for mk, v in wm.items()}, eta2=eta2, p_value=_p4(pv),
                        best=(lo if bt == 'low' else hi) if bt else None, worst=(hi if bt == 'low' else lo) if bt else None))
    mt = _apply_fdr(out, _praw)
    out.sort(key=lambda x: -x['spread'])
    out = out[:top]
    for row in out:
        row['dist'] = _maker_dist([(sh, r.get(row['metric']), int(r['num'])) for sh, r in share_rows], makers_all)
    return out, mt


def analyze_maker(mat=None, metric=None, metrics=None, b_from=None, b_to=None):
    """원재료 mat 의 제조사별 비교 — 한 배치에 여러 제조사 Lot 이 섞이므로 투입 kg 비중으로 가중한다.
       metrics 2개 이상 = 제조사×지표 표 / metric 1개 = 그 지표 분포까지."""
    mats = list(META.get('mats') or [])
    shares_all = META.get('maker_shares') or {}
    if not mats:
        return dict(error='제조사가 둘 이상인 원재료가 없습니다 — 창고 › 원재료 투입 기록의 Lot 으로 제조사를 읽습니다.')
    mat = mat if mat in shares_all else mats[0]
    metric = metric if metric in COL_CAT else _default_target()
    df = _rng(build_chain_dataset(), b_from, b_to)
    shares = shares_all.get(mat) or {}
    share_rows = []
    for _, r in df.iterrows():
        sh = shares.get(str(r['batch']))
        if sh:
            share_rows.append((dict(sh), r))
    if not share_rows:
        return dict(error='%s 의 제조사 기록이 이 범위에 없습니다(창고 › 원재료 투입 · 배치 범위 확인).' % mat)
    makers_all = sorted({mk for sh, _ in share_rows for mk in sh})
    n_batch = len(share_rows)
    mixed = sum(1 for sh, _ in share_rows if len(sh) > 1)
    trust = '높음' if n_batch >= 30 else ('보통' if n_batch >= 12 else '낮음(표본 부족)')
    ms = [m for m in (metrics or []) if m in COL_CAT]
    if len(ms) >= 2:
        cells, _cpraw = [], []
        for m in ms[:8]:
            wm = _wmean(share_rows, m)
            bt = _better_dir(m)
            ordered = sorted(wm, key=wm.get, reverse=(bt != 'low'))
            vs = np.asarray([float(r[m]) for _, r in share_rows if r.get(m) is not None and r[m] == r[m]], float)
            sd = float(vs.std()) if len(vs) else 0.0
            spread = round((max(wm.values()) - min(wm.values())) / sd, 2) if (sd > 1e-12 and wm) else 0.0
            eta2, pv = _maker_effect(share_rows, m)
            _cpraw.append(pv)
            cells.append(dict(metric=m, label=_col_label(m), better=bt, means={mk: wm.get(mk) for mk in makers_all},
                              spread=spread, eta2=eta2, p_value=_p4(pv), n=int(len(vs)),
                              dist=_maker_dist([(sh, r.get(m), int(r['num'])) for sh, r in share_rows], makers_all),
                              best=(ordered[0] if (bt and ordered) else None), worst=(ordered[-1] if (bt and ordered) else None)))
        cell_mt = _apply_fdr(cells, _cpraw)
        cells.sort(key=lambda c: -c['spread'])
        auto, auto_mt = _auto_diff(share_rows, makers_all, skip=set(ms))
        return dict(multi=True, mat=mat, mats=mats, makers_all=makers_all, cells=cells, cell_mt=cell_mt,
                    n=n_batch, n_mixed=mixed, trust=trust, auto=auto, auto_mt=auto_mt,
                    conclusion='%s 제조사별로 %d개 지표를 비교했습니다. 지표마다 가장 좋은 제조사는 아래 표의 초록 값입니다.' % (mat, len(ms)))
    wm = _wmean(share_rows, metric)
    if len(wm) < 2:
        return dict(error='%s 값이 있는 배치에서 %s 제조사가 한 곳뿐입니다 — 배치 범위를 넓히세요.' % (_col_label(metric), mat))
    cnt, wsum = {}, {}
    for sh, r in share_rows:
        if r.get(metric) is None or r[metric] != r[metric]:
            continue
        for mk, ss in sh.items():
            cnt[mk] = cnt.get(mk, 0) + 1; wsum[mk] = wsum.get(mk, 0.0) + ss
    makers = [dict(maker=mk, wmean=wm[mk], n=cnt.get(mk, 0), w=round(wsum.get(mk, 0.0), 1)) for mk in sorted(wm)]
    better = _better_dir(metric)
    ordered = sorted(makers, key=lambda m: m['wmean'], reverse=(better != 'low'))
    best, worst = ordered[0], ordered[-1]
    diff = round(abs(best['wmean'] - worst['wmean']), 3)
    vs = np.asarray([float(r[metric]) for _, r in share_rows if r.get(metric) is not None and r[metric] == r[metric]], float)
    sd = float(vs.std())
    spread = round(diff / sd, 2) if sd > 1e-12 else 0.0
    eta2, pv = _maker_effect(share_rows, metric)
    lab = _col_label(metric)
    if better:
        concl = ('%s %s 기준, %s가 가장 좋고(%s) %s가 가장 나쁩니다(%s, 차이 %s). 투입비중을 반영해 비교했습니다.'
                 % (mat, lab, best['maker'], best['wmean'], worst['maker'], worst['wmean'], diff))
    else:
        concl = ('%s 기준 %s는 %s가 가장 높고(%s) %s가 가장 낮습니다(차이 %s). 좋고 나쁨은 지표 특성에 맞춰 해석합니다.'
                 % (mat, lab, best['maker'], best['wmean'], worst['maker'], diff))
    auto, auto_mt = _auto_diff(share_rows, makers_all, skip={metric})
    return dict(mat=mat, mats=mats, metric=metric, metric_label=lab, better=better,
                makers=makers, makers_all=makers_all, best=best['maker'], worst=worst['maker'], diff=diff, spread=spread,
                eta2=eta2, p_value=_p4(pv), n_metric=int(len(vs)),
                dist=_maker_dist([(sh, r.get(metric), int(r['num'])) for sh, r in share_rows], makers_all),
                auto=auto, auto_mt=auto_mt, n=n_batch, n_mixed=mixed, trust=trust, conclusion=concl)


# ── 정제 단계 — 차수마다 얼마를 잃고 얼마나 좋아지나 ─────────────────────────
def _axis_of(metric):
    for ax in META.get('stage_axes') or []:
        for m in ax.get('metrics') or []:
            if m.get('key') == metric:
                return ax, m
    return None, None


def analyze_purif(metric=None, s1=None, s2=None, b_from=None, b_to=None, axis=None):
    """단계 s1 → s2 로 가며 지표가 얼마나 좋아졌나(제거율·증가율). metric='all' 이면 그 축의 모든 지표를 한 표로.
       축은 둘 — 품질(분석 지점 순)·정제 수지(차수 순). 지표마다 단계별 열이 어느 것인지는 meta 가 말한다."""
    axes = META.get('stage_axes') or []
    if not axes:
        return dict(error='단계별로 잰 값이 없습니다 — 품질 엑셀(분류별 분석값)이나 정제 무게수지가 들어오면 열립니다.')
    ax = next((a for a in axes if a.get('key') == axis), None)
    if metric and metric != 'all':
        ax2, m = _axis_of(metric)
        if ax2 is None:
            return dict(error='지표를 찾을 수 없습니다.')
        ax = ax2
    ax = ax or axes[0]
    order = [s['key'] for s in ax.get('stages') or []]
    label_of = {s['key']: s['label'] for s in ax.get('stages') or []}
    if len(order) < 2:
        return dict(error='비교할 단계가 둘 미만입니다.')
    s1 = s1 if s1 in order else order[0]
    s2 = s2 if s2 in order else order[-1]
    i1, i2 = order.index(s1), order.index(s2)
    if i1 >= i2:
        return dict(error='시작 단계(%s)가 끝 단계(%s)보다 앞이어야 합니다.' % (label_of[s1], label_of[s2]))
    df = _rng(build_chain_dataset(), b_from, b_to)
    if not len(df):
        return dict(error='선택 범위에 배치가 없습니다.')
    metrics = [m for m in ax.get('metrics') or [] if m.get('stages', {}).get(s1) and m['stages'].get(s2)]
    if metric in (None, 'all'):
        rows = []
        for m in metrics:
            c1, c2 = m['stages'][s1], m['stages'][s2]
            if c1 not in df.columns or c2 not in df.columns:
                continue
            both = df[[c1, c2]].apply(pd.to_numeric, errors='coerce').dropna()
            if len(both) < 3:
                continue
            bt = m.get('dir') or 'low'
            v1m, v2m = float(both[c1].mean()), float(both[c2].mean())
            impm = (v1m - v2m) if bt == 'low' else (v2m - v1m)
            pct = round(100 * impm / max(abs(v1m), 1e-9), 1)
            rows.append(dict(metric=m['key'], label=m['label'], better=bt, v1=round(v1m, 4), v2=round(v2m, 4),
                             imp=round(impm, 4), imp_pct=pct, improved=impm > 0, n=int(len(both))))
        if not rows:
            return dict(error='%s→%s 두 단계 값이 함께 있는 배치가 3개 미만입니다.' % (label_of[s1], label_of[s2]))
        n_imp = sum(1 for r in rows if r['improved'])
        top = max(rows, key=lambda r: r['imp_pct'])
        low = min(rows, key=lambda r: r['imp_pct'])
        concl = ('%s→%s 구간에서 %d개 지표 중 %d개가 좋아졌습니다. 가장 크게 좋아진 지표는 %s(%s%%)'
                 % (label_of[s1], label_of[s2], len(rows), n_imp, top['label'], top['imp_pct'])
                 + (', 가장 덜 좋아진 지표는 %s(%s%%)입니다.' % (low['label'], low['imp_pct']) if low['metric'] != top['metric'] else '입니다.'))
        n = max(r['n'] for r in rows)
        trust = '높음' if n >= 30 else ('보통' if n >= 12 else '낮음(표본 부족)')
        return dict(all=True, axis=ax['key'], s1=s1, s2=s2, s1_label=label_of[s1], s2_label=label_of[s2], rows=rows, n=n, trust=trust, conclusion=concl)
    ax2, m = _axis_of(metric)
    stages = [s for s in order[i1:i2 + 1] if m.get('stages', {}).get(s)]
    if len(stages) < 2 or not m['stages'].get(s1) or not m['stages'].get(s2):
        return dict(error='%s 는 %s·%s 두 단계 값이 없습니다.' % (m.get('label'), label_of[s1], label_of[s2]))
    cols = [m['stages'][s] for s in stages]
    c1, c2 = m['stages'][s1], m['stages'][s2]
    sub = df[['batch', 'num'] + cols].copy()
    for c in cols:
        sub[c] = pd.to_numeric(sub[c], errors='coerce')
    both = sub.dropna(subset=[c1, c2])
    if len(both) < 3:
        return dict(error='%s 의 %s·%s 값이 함께 있는 배치가 %d개 — 3개 이상이어야 합니다.' % (m['label'], label_of[s1], label_of[s2], len(both)))
    better = m.get('dir') or 'low'
    # 단계 평균은 **두 끝 단계가 다 있는 배치(both)** 로, 반올림 **전** 값으로 나눈다 — 단계마다 다른 배치로 평균하고 반올림한 값으로 나누면
    #   같은 카드의 '평균 개선'과 숫자가 달랐고(누적 제거율 90% vs 86%), 평균이 0.0005 아래인 미량 항목은 0 으로 나눠 터무니없는 값이 났다.
    #   그 배치들에 값이 없는 가운데 단계는 빈 칸(None) — NaN 을 실으면 화면이 응답을 못 읽는다.
    _mu = [float(pd.to_numeric(both[m['stages'][s]], errors='coerce').mean()) for s in stages]
    means = [dict(stage=s, label=label_of[s], mean=(round(u, 6 if abs(u) < 0.01 else 3) if u == u else None),
                  n=int(pd.to_numeric(both[m['stages'][s]], errors='coerce').notna().sum())) for s, u in zip(stages, _mu)]
    base, prev = _mu[0], _mu[0]
    for i, mm in enumerate(means):
        u = _mu[i]
        if i == 0:
            mm['rm_step'] = None; mm['rm_cum'] = 0.0
        elif u != u:
            mm['rm_step'] = None; mm['rm_cum'] = None
        else:
            step = (prev - u) / max(abs(prev), 1e-12) if better == 'low' else (u - prev) / max(abs(prev), 1e-12)
            cum = (base - u) / max(abs(base), 1e-12) if better == 'low' else (u - base) / max(abs(base), 1e-12)
            mm['rm_step'] = round(100 * step, 1); mm['rm_cum'] = round(100 * cum, 1)
            prev = u
    rm_label = '제거율' if better == 'low' else '증가율'
    v1, v2 = both[c1].astype(float), both[c2].astype(float)
    imp = (v1 - v2) if better == 'low' else (v2 - v1)
    rate = 100 * imp / v1.abs().clip(lower=1e-9)
    if better == 'high' and v1.max() <= 100 and v1.min() >= 50:      # 순도처럼 100 이 천장인 값 — 남은 여유 중 몇 %를 채웠나
        rate = 100 * imp / (100.0 - v1).clip(lower=1e-9)
    df2 = both.assign(_v1=v1, _v2=v2, _imp=imp, _rate=rate)
    imp_mean = round(float(imp.mean()), 3)
    imp_pct = round(100 * float(imp.mean()) / max(abs(float(v1.mean())), 1e-9), 1)
    v2_mean = round(float(v2.mean()), 3)

    def _pick(rows):
        return [dict(batch=r['batch'], num=int(r['num']), v1=round(float(r['_v1']), 3), v2=round(float(r['_v2']), 3),
                     imp=round(float(r['_imp']), 3), rate=round(float(r['_rate']), 1)) for _, r in rows.iterrows()]
    worst = _pick(df2.sort_values('_rate').head(5))
    best = _pick(df2.sort_values('_rate', ascending=False).head(5))
    lab = m['label']
    concl = ('%s→%s 로 %s%s 평균 %s→%s 로 %s' % (label_of[s1], label_of[s2], lab, _ga(lab), means[0]['mean'], means[-1]['mean'],
                                            '좋아졌습니다' if imp_mean > 0 else '그대로이거나 나빠졌습니다')
             + (' (평균 %s, %s%%).' % (imp_mean, abs(imp_pct)) if imp_mean > 0 else '.'))
    trust = '높음' if len(both) >= 30 else ('보통' if len(both) >= 12 else '낮음(표본 부족)')
    return dict(metric=metric, metric_label=lab, better=better, axis=ax['key'], s1=s1, s2=s2, rm_label=rm_label,
                stages=means, n=int(len(both)), imp_mean=imp_mean, imp_pct=imp_pct, v2_mean=v2_mean, nd=None,
                s1_label=label_of[s1], s2_label=label_of[s2], worst=worst, best=best, trust=trust, conclusion=concl,
                series=[dict(num=int(r['num']), batch=r['batch'], v1=round(float(r['_v1']), 3), v2=round(float(r['_v2']), 3)) for _, r in df2.iterrows()])


# ── 영향 요인 — 입력(조건)들 → 타깃(결과) 하나 ───────────────────────────────
def analyze_relation(in_step='all', in_cols=None, in_from=None, in_to=None,
                     tgt_step='all', tgt_metric=None, tgt_from=None, tgt_to=None):
    """입력 열들이 타깃 하나를 얼마나 좌우하나 — 랜덤포레스트 중요도 + 선형 부분 계수 + 상관(보정) + 동반 결과.
       입력을 안 고르면 원인 후보(원재료·공정) 전부. 입력 범위와 타깃 범위가 다르면 두 묶음 평균 비교표도 낸다."""
    df = build_chain_dataset()
    tgt = tgt_metric if tgt_metric in COL_CAT else _default_target()
    if not tgt or not len(df):
        return dict(error='분석할 표가 없습니다.')
    avail = [c for c in _usable(df, [c for c in ALL_COLS if c != tgt])]
    _cause = [c for c in avail if COL_CAT.get(c) in CAUSE_CATS]
    cols = [c for c in (in_cols or []) if c in avail] or (_cause or avail)
    if not cols:
        return dict(error='값이 충분한 입력 변수가 없습니다(변수마다 배치 %d개 이상).' % MIN_N)
    dfA, dfB = _rng(df, in_from, in_to), _rng(df, tgt_from, tgt_to)
    same_batches = set(dfA['num']) == set(dfB['num'])
    inter = dfA[dfA['num'].isin(set(dfB['num']))]
    inter = inter[pd.to_numeric(inter[tgt], errors='coerce').notna()].sort_values('num').reset_index(drop=True)
    n = len(inter)
    r2, note, feats, outcome, feat_mt, lin, surface = None, None, [], [], None, None, None
    rf = None
    if n >= MIN_N:
        # 값이 MIN_N 개 미만인 열은 **함께 든 배치 안에서** 센다 — 표 전체로 세면 범위 안에서는 값이 서넛뿐인 열이 남아
        #   상관은 서너 쌍으로, 모델에는 거의 전부 중앙값인 열로 들어갔다. 다 빠지면 그렇다고 알린다.
        _keep = _usable(inter, cols)
        if not _keep:
            note = '두 범위에 함께 든 배치 %d개 안에서 값이 %d개 이상인 입력 변수가 없습니다.' % (n, MIN_N)
        cols = _keep or cols
    if n >= MIN_N and inter[tgt].nunique() > 1 and note is None:
        y = pd.to_numeric(inter[tgt], errors='coerce').astype(float)
        X = _filled(inter[cols])
        imp = {c: 0.0 for c in cols}
        if n >= MODEL_N:
            rf = RandomForestRegressor(n_estimators=300, max_depth=6, random_state=42, n_jobs=-1)
            cvk = KFold(n_splits=min(CV_K, max(2, n // 4)), shuffle=True, random_state=0)
            r2 = round(float(r2_score(y, cross_val_predict(rf, X, y, cv=cvk))), 3)
            rf.fit(X, y)
            imp = dict(zip(cols, (float(v) for v in rf.feature_importances_)))
            lin = _linear_fit(X, y, cols)
        _praw = []
        for c in cols:
            col = pd.to_numeric(inter[c], errors='coerce')
            ok = col.notna()
            if ok.sum() < 3 or col[ok].nunique() < 2 or y[ok].nunique() < 2:
                rr, pp = 0.0, None
            else:
                rr, pp = stats.pearsonr(col[ok], y[ok])
            cv = round(float(rr), 3) if rr == rr else 0.0
            praw = float(pp) if (pp is not None and pp == pp) else None
            _praw.append(praw)
            bt = lin['beta'].get(c) if lin else None
            feats.append(dict(col=c, label=_col_label(c), cat=COL_CAT.get(c), importance=round(imp.get(c, 0.0), 4),
                              corr=cv, n=int(ok.sum()), p_value=_p4(praw), significant=bool(praw is not None and praw < 0.05),
                              beta=(round(bt, 4) if bt is not None else None),
                              beta_raw=(round(lin['raw'][c], 5) if (lin and c in lin['raw']) else None),
                              dup_of=(_col_label(lin['drop'][c]) if (lin and lin['drop'].get(c)) else None)))
        feat_mt = _apply_fdr(feats, _praw)
        _oc = [c for c in avail if COL_CAT.get(c) in OUTCOME_CATS and c not in cols]
        _op = []
        for c in _oc:
            col = pd.to_numeric(inter[c], errors='coerce')
            ok = col.notna()
            if ok.sum() < 3 or col[ok].nunique() < 2 or y[ok].nunique() < 2:
                rr, pp = 0.0, None
            else:
                rr, pp = stats.pearsonr(col[ok], y[ok])
            _op.append(float(pp) if (pp is not None and pp == pp) else None)
            outcome.append(dict(col=c, label=_col_label(c), cat=COL_CAT.get(c, '기타'), n=int(ok.sum()),
                                corr=(round(float(rr), 3) if rr == rr else 0.0), p_value=_p4(_op[-1]),
                                significant=bool(_op[-1] is not None and _op[-1] < 0.05), derived=False))
        if outcome:
            _apply_fdr(outcome, _op)
            outcome.sort(key=lambda o: -abs(o['corr']))
        feats.sort(key=lambda f: -f['importance'] if r2 is not None else -abs(f['corr']))
        yv = y.tolist(); nums = inter['num'].tolist(); bats = inter['batch'].tolist()
        for f in feats[:4]:
            xv = pd.to_numeric(inter[f['col']], errors='coerce').tolist()
            f['points'] = [dict(x=round(float(a), 3), y=round(float(b), 3), num=int(c), batch=d)
                           for a, b, c, d in zip(xv, yv, nums, bats) if a == a]
        if r2 is not None and len(feats) >= 2:
            try:
                surface = _pdp_surface(rf, X, feats[0]['col'], feats[1]['col'], y.to_numpy(float), inter['num'].tolist())
            except (ValueError, KeyError):
                surface = None
    if n < MIN_N:
        note = '타깃 값이 있고 두 범위에 함께 든 배치가 %d개입니다 — %d개 이상이어야 관계를 계산합니다.' % (n, MIN_N)
    elif n < MODEL_N and note is None and feats:
        note = '배치 %d개 — 모델(설명력·중요도)은 %d개부터라 상관만 봅니다.' % (n, MODEL_N)
    box_src = dfA if len(dfA) >= 5 else df
    box_cols = ([f['col'] for f in feats[:6]] or list(cols[:6]))
    if tgt not in box_cols:
        box_cols = box_cols + [tgt]
    boxes = []
    for c in box_cols:
        b = _box(pd.to_numeric(box_src[c], errors='coerce').tolist())
        if b:
            b.update(col=c, label=_col_label(c), cat=COL_CAT.get(c, '기타'), is_target=(c == tgt))
            boxes.append(b)
    group_rows, group_mt, _gA, _gB, _gnote = [], None, dfA, dfB, None
    if not same_batches:
        _ps = []
        _ov = set(dfA['num']) & set(dfB['num'])
        if _ov:
            _a2, _b2 = dfA[~dfA['num'].isin(_ov)], dfB[~dfB['num'].isin(_ov)]
            if len(_a2) >= 3 and len(_b2) >= 3:
                _gA, _gB = _a2, _b2
                _gnote = '두 범위가 %d개 배치를 공유해 겹치는 배치는 빼고 비교했습니다(A %d·B %d).' % (len(_ov), len(_gA), len(_gB))
            else:
                _gnote = '두 범위가 %d개 배치를 공유합니다 — 겹침을 빼면 한쪽이 3개 미만이라 그대로 비교했으니 p값을 크게 믿지 마세요.' % len(_ov)
        for c in [tgt] + cols:
            t, p = _ttest(_gA[c], _gB[c])
            ma = float(pd.to_numeric(_gA[c], errors='coerce').mean()) if len(_gA) else 0.0
            mb = float(pd.to_numeric(_gB[c], errors='coerce').mean()) if len(_gB) else 0.0
            _ps.append(p if (p is not None and p == p) else None)
            group_rows.append(dict(col=c, label=_col_label(c), is_target=(c == tgt), meanA=round(ma, 3) if ma == ma else None,
                                   meanB=round(mb, 3) if mb == mb else None, diff=round(ma - mb, 3) if (ma == ma and mb == mb) else None,
                                   p_value=_p4(p), significant=bool(p is not None and p < 0.05)))
        group_mt = _apply_fdr(group_rows, _ps)
    return dict(
        in_step=in_step, in_label=('고른 변수' if in_cols else '원인 후보 전체'), in_cols=[_col_label(c) for c in cols],
        tgt_step=tgt_step, tgt_metric=tgt, tgt_metric_label=_col_label(tgt), tgt_unit=COL_UNIT.get(tgt),
        same_batches=same_batches,
        paired=dict(n=int(n), r2=r2, note=note, features=feats, r2_lin=(lin['r2'] if lin else None),
                    linear=(dict(n_used=lin['n_used'], n_cols=lin['n_cols'], alpha=lin['alpha'], l1_ratio=lin['l1_ratio'],
                                 dup=[dict(col=_col_label(k), same_as=_col_label(v)) for k, v in lin['drop'].items() if v]) if lin else None),
                    verdict=_fit_verdict(r2, lin['r2'] if lin else None),
                    late=[dict(col=c, label=_col_label(c)) for c in _late_inputs(tgt, [f['col'] for f in feats[:5]])],
                    outcome=outcome[:12], default_cause=bool(not in_cols), surface=surface),
        boxes=boxes, feat_mt=feat_mt,
        group=dict(nA=int(len(_gA)), nB=int(len(_gB)), rows=group_rows, mt=group_mt, note=_gnote),
        aFrom=int(dfA['num'].min()) if len(dfA) else None, aTo=int(dfA['num'].max()) if len(dfA) else None,
        bFrom=int(dfB['num'].min()) if len(dfB) else None, bTo=int(dfB['num'].max()) if len(dfB) else None,
        aFromLabel=(str(dfA['batch'].iloc[0]) if len(dfA) else None), aToLabel=(str(dfA['batch'].iloc[-1]) if len(dfA) else None),
        bFromLabel=(str(dfB['batch'].iloc[0]) if len(dfB) else None), bToLabel=(str(dfB['batch'].iloc[-1]) if len(dfB) else None))


def analyze_multi(in_cols=None, tgts=None, b_from=None, b_to=None):
    """타깃 2개 이상 — 타깃마다 영향 큰 변수 TOP 과 공통 변수."""
    df = _rng(build_chain_dataset(), b_from, b_to)
    tgts = [t for t in (tgts or []) if t in COL_CAT][:8]
    if len(tgts) < 2:
        return dict(error='타깃 2개 이상 선택이 필요합니다 (1개 선택 시 상세 분석 표시).')
    avail = _usable(df, [c for c in ALL_COLS if c not in tgts])
    pool = [c for c in (in_cols or []) if c in avail] or [c for c in avail if COL_CAT.get(c) in CAUSE_CATS]
    n = int(len(df))
    if n < MIN_N or not pool:
        return dict(error='선택 범위 배치(%d개)나 입력 변수가 부족합니다.' % n)
    per = []
    for t in tgts:
        y_all = pd.to_numeric(df[t], errors='coerce')
        okr = y_all.notna()
        sub = df[okr]
        y = y_all[okr].astype(float)
        nt = int(len(sub))
        imp = {c: 0.0 for c in pool}
        r2 = None
        if nt >= MODEL_N and y.nunique() > 1:
            X = _filled(sub[pool])
            rf = RandomForestRegressor(n_estimators=300, max_depth=6, random_state=42, n_jobs=-1)
            cvk = KFold(n_splits=min(CV_K, max(2, nt // 4)), shuffle=True, random_state=0)
            r2 = round(float(r2_score(y, cross_val_predict(rf, X, y, cv=cvk))), 3)
            rf.fit(X, y)
            imp = dict(zip(pool, (float(v) for v in rf.feature_importances_)))
        feats, _praw = [], []
        for c in pool:
            col = pd.to_numeric(sub[c], errors='coerce')
            ok = col.notna()
            if ok.sum() < 3 or col[ok].nunique() < 2 or y[ok].nunique() < 2:
                rr, pp = 0.0, None
            else:
                rr, pp = stats.pearsonr(col[ok], y[ok])
            _praw.append(float(pp) if (pp is not None and pp == pp) else None)
            feats.append(dict(col=c, label=_col_label(c), corr=round(float(rr), 3) if rr == rr else 0.0,
                              p_value=_p4(_praw[-1]), importance=round(imp.get(c, 0.0), 4)))
        _mt_t = _apply_fdr(feats, _praw)
        feats.sort(key=lambda f: (-f['importance'], -abs(f['corr'])))
        per.append(dict(tgt=t, label=_col_label(t), r2=r2, n=nt, top=feats[:5], mt=_mt_t))
    seen, rows_u = set(), []
    for p_ in per:
        for f in p_['top'][:3]:
            if f['col'] not in seen:
                seen.add(f['col']); rows_u.append(f['col'])
    rows_u = rows_u[:10]
    matrix = []
    for c in rows_u:
        col = pd.to_numeric(df[c], errors='coerce')
        rowv = []
        for p_ in per:
            y = pd.to_numeric(df[p_['tgt']], errors='coerce')
            ok = col.notna() & y.notna()
            rr = stats.pearsonr(col[ok], y[ok])[0] if (ok.sum() >= 3 and col[ok].nunique() > 1 and y[ok].nunique() > 1) else 0.0
            rowv.append(round(float(rr), 2) if rr == rr else 0.0)
        matrix.append(dict(col=c, label=_col_label(c), r=rowv))
    freq = {}
    for p_ in per:
        for f in p_['top'][:3]:
            freq[f['col']] = freq.get(f['col'], 0) + 1
    common = sorted(freq.items(), key=lambda x: -x[1])
    cvar, ccnt = common[0] if common else (None, 0)
    concl = ('타깃 %d개를 함께 분석했습니다. ' % len(tgts)
             + ('공통으로 영향이 큰 변수는 %s(타깃 %d개에서 상위)입니다.' % (_col_label(cvar), ccnt) if cvar and ccnt >= 2
                else '타깃마다 영향 변수가 서로 다릅니다 — 타깃별 결과를 확인합니다.'))
    trust = '높음' if n >= 30 else ('보통' if n >= 12 else '낮음(표본 부족)')
    return dict(multi=True, n=n, tgt_results=per, matrix=matrix, conclusion=concl, trust=trust,
                default_cause=bool(not in_cols), r2_note='R²는 5겹 교차검증 — 단일 타깃 화면과 같은 자')
