# -*- coding: utf-8 -*-
"""공정 데이터 — 배치별·구간별 실측 집계(평균·편차·최대·최소).

  무엇인가
    설비 태그의 1초 원시값을 구간 시간창으로 잘라 요약한 것. 원시 시계열은 배치당 수만 행이라
    화면에 들고 올 것이 못 되고, 조건이 규격 안에 있었는지 보는 데에는 이 요약이면 충분하다.

  어디서 오나 — **지표마다 다르다.** 이 차이가 이 파일의 핵심이다.
    · 합성(1·2차)  MES 집계 표가 구간별 `*_MEAN`·`*_STD` 를 준다. **최대·최소는 없다.**
      호기(A·B)마다 태그 이름이 달라 태그를 통째로 박으면 한 호기가 통째로 빈다.
    · 정제(Pre·1·2·3차)  MES 집계 표가 **평균만** 준다. 편차도 최대·최소도 없다.
    · Reflux 유량  2차·3차정제에만 있다. Pre정제·1차정제는 그 계기가 없어 늘 비어 있다 —
      결측이 아니라 구조상 없는 값이다.
    · 압력  3공장 집계에는 아예 없다.
    2공장 집계 표에는 최소·최대·평균이 다 있으므로, 3공장에도 같은 컬럼을 넣어 달라고 요청하면
    이 표가 그대로 채워진다. 그때까지는 `have` 가 '없음'인 칸이 화면에서 비어 보이는 것이 맞다 —
    지어낸 숫자로 채우면 사람이 그것을 실측으로 읽는다.

  값은 어디서 나오나
    `set_loader()` 가 등록돼 있으면 **그것이 전부다**(실데이터). 사내망에서 집계 표를 읽어 오면
    서버가 그 통로를 걸어 준다. 등록이 없으면 구간 정의(process_spec)의 관리범위 안에서
    배치번호로 결정되는 값을 만든다 — 같은 배치는 언제 봐도 같은 값이고, 구간마다 다른 범위를
    따르므로 그래프·표가 서로 어긋나지 않는다. 화면은 둘 중 무엇을 보고 있는지 밝힌다.
"""
import math
import re
import process as PROC

# 지표 — (키, 화면 이름, 단위, **집계 표만 있을 때** MES 가 주는 정도)
#   원시 트렌드를 함께 읽어 오면 최소·최대가 채워진다. 그래서 실측일 때 화면에 적는 말은
#   이 표가 아니라 **실제로 들어온 행**에서 낸다(`_have_of`) — 표에 박아 두면 채워진 뒤에도
#   '최대·최소 없음'이라고 말한다.
#   'mean_std' = 평균·편차까지 온다 · 'mean' = 평균만 온다 · 'exact' = 통계가 아닌 값 하나
#   'none' = 3공장 집계에 없다
ITEMS = [
    ('temp',     '내부온도',    '℃',    {'synth': 'mean_std', 'purify': 'mean'}),
    ('temp_top', '탑온도',      '℃',    {'synth': 'none',     'purify': 'mean'}),
    ('flow',     '유량',        'kg/h', {'synth': 'mean_std', 'purify': 'mean'}),
    # Reflux 유량은 정제에만, 그것도 2·3차에만 있다. 합성 집계에는 이 계기가 없다.
    ('flow_rfx', 'Reflux 유량', 'kg/h', {'synth': 'none',     'purify': 'mean'}),
    ('dur',      '소요시간',    'h',    {'synth': 'exact',    'purify': 'exact'}),
    ('press',    '압력',        'bar',  {'synth': 'none',     'purify': 'none'}),
]
SYNTH_STEPS = ('1차합성', '2차합성')     # 집계 표가 전치 구조인 쪽
HAVE_LABEL = {'mean_std_mm': '평균·편차·최소·최대', 'mean_mm': '평균·최소·최대',
              'mean_std': '평균·편차', 'mean': '평균만', 'exact': '값 하나', 'none': '없음'}
# 지표 → 그 값을 재는 계기(설비 태그 표의 열쇠). 수집기(mes_trend.ITEM_OF)와 같은 짝이다.
#   예시 값은 **그 공정에 달린 계기에 있는 지표만** 만든다 — 용매제거·필터에는 탑온도·Reflux 계기가 없고(필터는 온도·유량도 없다),
#   Reflux 는 2·3차정제에만 있다. 공정을 합성/정제 둘로만 갈라 만들면 없는 계기의 값이 선다(현장: "용매제거는 저런 거 안 보는데").
ITEM_SERIES = {'temp': 'temp', 'temp_top': 'top', 'flow': 'flow', 'flow_rfx': 'reflux', 'press': 'press'}


def _instr(step):
    """그 공정에 달린 계기 열쇠들 — 설비 태그 기본 표(process.TREND_SERIES)에서."""
    return {s['key'] for s in PROC.TREND_SERIES if s.get('step') == step}

_loader = None


def set_loader(fn):
    """실데이터 통로. fn() -> [dict(batch, line, step, phase, item, avg, sd, max, min, n, have), ...]
       등록되면 아래 생성 코드는 안 돈다. 화면·서버 코드는 그대로 둔다."""
    global _loader
    _loader = fn


def real():
    """지금 보고 있는 것이 실측인가 — 화면이 이 사실을 밝혀야 사람이 숫자를 어떻게 읽을지 안다."""
    return _loader is not None


def _have_row(r):
    """이 행이 실제로 무엇을 들고 있나 — 넘겨받은 `have` 를 믿지 않고 값에서 읽는다.
       한 행에 집계 표 값과 원시 트렌드 값이 섞여 들어오므로, 둘 중 하나를 적어 두면 곧 거짓이 된다."""
    if r.get('have') == 'exact':
        return 'exact'
    if r.get('avg') is None:
        return 'none'
    has_mm = r.get('min') is not None and r.get('max') is not None
    has_sd = r.get('sd') is not None
    if has_mm:
        return 'mean_std_mm' if has_sd else 'mean_mm'
    return 'mean_std' if has_sd else 'mean'


_HAVE_RANK = ['none', 'mean', 'mean_std', 'mean_mm', 'mean_std_mm']


def _have_of(rows, key, kind):
    """(지표, 합성/정제)가 실제로 어디까지 오나 — **가장 적게 온 행**에 맞춘다.
       가장 나은 행으로 적으면 화면이 '최소·최대까지 온다'고 해 놓고 빈 칸이 섞인다."""
    got = {r['have'] for r in rows if r.get('item') == key and r.get('kind') == kind}
    if not got:
        return 'none'
    got.discard('exact')
    return min(got, key=_HAVE_RANK.index) if got else 'exact'


def _kind(step):
    return 'synth' if step in SYNTH_STEPS else 'purify'


def _sd(n):
    """배치번호에서 0~1 사이 값 하나. 같은 배치는 늘 같은 값이 나온다(난수를 쓰면 새로고침마다 바뀐다)."""
    x = math.sin(n * 12.9898 + 78.233) * 43758.5453
    return x - math.floor(x)


def _num(b):
    """'26#71B' → 71. 못 읽으면 0."""
    s = ''.join(c for c in str(b) if c.isdigit())
    return int(s[-4:]) if s else 0


def _make(batches):
    """실데이터가 없을 때 쓰는 값 — 구간 관리범위 안에서 배치번호로 결정된다."""
    spec = PROC.build()
    rows = []
    sidx = {s: i for i, s in enumerate(spec['phases_by_step'] or {})}   # 공정 순번 — 씨앗에 넣는다(아래)
    for bn, step in batches:
        ph = (spec['phases_by_step'] or {}).get(step) or []
        if not ph:
            continue
        base = _num(bn)
        inst = _instr(step)
        si = sidx.get(step, 0)
        for pi, p in enumerate(ph):
            for ii, (key, _nm, _unit, have) in enumerate(ITEMS):
                hv = have[_kind(step)]
                if hv == 'none':
                    continue                      # 원천이 없는 지표는 행 자체를 만들지 않는다
                if key == 'dur':
                    rows.append(dict(batch=bn, line='', step=step, phase=p['phase'], item=key,
                                     kind=_kind(step), avg=p['dur_h'], sd=None, max=None,
                                     min=None, n=None, have='exact'))
                    continue
                if ITEM_SERIES.get(key) not in inst:
                    continue                      # 그 공정에는 그 계기가 없다
                if key == 'temp':
                    lo, hi = p['temp_lo'], p['temp_hi']
                elif key == 'temp_top':
                    lo, hi = p['temp_lo'] - 6, p['temp_hi'] - 4   # 탑온도는 내부보다 낮게 잡힌다
                else:
                    lo, hi = p['flow_lo'], p['flow_hi']
                span = max(0.1, hi - lo)
                # 구간 관리범위 안에서 배치마다 조금씩 다른 자리 — 씨앗을 공정·구간·지표마다 다르게 준다.
                #   공정을 빼면 다른 공정의 같은 순번 구간(1차합성 첫 구간 · 1차정제 첫 구간)이 배치마다 똑같이 움직여,
                #   데이터 분석이 서로 무관한 공정의 값을 '사실상 같은 변수'로 묶는다.
                r1 = _sd(base * 7 + si * 101 + pi * 13 + ii * 29)
                r2 = _sd(base * 11 + si * 103 + pi * 17 + ii * 31)
                r3 = _sd(base * 5 + si * 107 + pi * 19 + ii * 37)
                r4 = _sd(base * 3 + si * 109 + pi * 23 + ii * 41)
                avg = round(lo + span * (0.30 + 0.40 * r1), 2)
                sd = round(span * (0.04 + 0.10 * r2), 3)
                # 최소·최대 — 실데이터는 태그 곡선에서 세는데, 예시에서도 같은 모양을 보인다(관리범위 안, 평균 양옆).
                #   비워 두면 시연 화면이 '없음'이라고 말한다(실제로 그렇게 물었다).
                mn = round(max(lo, avg - sd * (1.8 + 1.2 * r3)), 2)
                mx = round(min(hi, avg + sd * (1.8 + 1.2 * r4)), 2)
                rows.append(dict(
                    batch=bn, line='', step=step, phase=p['phase'], item=key,
                    # 합성/정제 구분을 값으로 싣는다 — 화면이 공정 **이름**으로 가르면
                    #   마스킹된 이름('공정1')에는 '합성'이 없어 판정이 조용히 뒤집힌다.
                    kind=_kind(step),
                    avg=avg,
                    # 편차는 합성 집계에만 있다. 정제는 평균만 오므로 비워 둔다.
                    sd=sd if hv == 'mean_std' else None,
                    # 최대·최소는 3공장 집계에 없고 곡선에서 온다 — 예시는 곡선을 읽은 것처럼 채운다.
                    max=mx, min=mn,
                    n=96, have=hv,
                ))
    return rows


def note_for(rows):
    """화면 안내문 — 무엇이 비어 있고 왜인지 한 곳에서 관리한다. 행을 보고 만든다(서버가 최소·최대를 채운 뒤 다시 부른다 —
       채우기 전 행으로 만든 글은 '최대·최소가 한 칸도 없다'고 말한다)."""
    # 안내문에 공정 이름을 쓸 때는 **줄임말을 쓰지 않는다** — 마스킹이 이름표를 통째로 바꾸는데
    #   '2·3차정제' 처럼 줄여 두면 뒤쪽만 걸려 '2·공정8' 같은 반쪽 글자가 화면에 남는다.
    note = ('합성 쪽 집계는 구간별 평균과 편차를 함께 주고, 정제 쪽 집계는 평균만 줍니다. '
            'Reflux 유량은 2차정제와 3차정제에만 있습니다(Pre정제와 1차정제에는 그 계기가 없어 '
            '비는 것이 정상입니다). ')
    # 최대·최소는 **곡선을 읽은 배치에만** 있다. 몇 배치에 들어왔는지를 숫자로 적는다 —
    #   안 적으면 '이 기능이 없다'와 '이 배치만 없다'를 화면에서 가릴 수 없다(지금 보고 있는 쪽이
    #   곡선을 못 읽은 배치들이면 표 전체가 비어 보인다).
    _all_b = {r.get('batch') for r in rows}
    _mm_b = {r.get('batch') for r in rows if r.get('min') is not None or (r.get('raw') or {}).get('min') is not None}
    if _mm_b:
        note += ('최대·최소는 집계 표에 없어, 곡선을 읽을 때 쓴 **설비 태그 원시값**을 같은 구간으로 '
                 '잘라 냈습니다. 그래서 **곡선을 읽은 배치에만** 있습니다(지금 %d배치 중 %d배치). '
                 '초 단위 원값이 아니라 곡선 한 칸의 평균이라 실제 끝값보다 조금 안쪽입니다 — '
                 '이탈을 최대·최소로 가릴 때 이 점을 함께 보세요.' % (len(_all_b), len(_mm_b)))
        # 집계 평균이 곡선 범위 밖인 칸 — 최소·최대를 집계 줄에 안 붙이고 곡선 값을 따로 적었다. 몇 칸이고
        #   어느 공정·지표인지 말해야 '없음'이 아니라 '어긋남'으로 읽힌다.
        _odd = [r for r in rows if r.get('min') is None and (r.get('raw') or {}).get('min') is not None]
        if _odd:
            _nm = {k: nm for k, nm, _u, _h in ITEMS}
            _cnt = {}
            for r in _odd:
                _k = (r.get('step'), _nm.get(r.get('item'), r.get('item')))
                _cnt[_k] = _cnt.get(_k, 0) + 1
            _top = sorted(_cnt.items(), key=lambda x: -x[1])[:3]
            note += (' 집계 평균이 곡선의 최소~최대 **밖**인 칸이 %d개 있습니다 — 그 칸은 최소·최대를 집계 줄에 붙이지 않고 '
                     '**곡선 값을 따로**(주황 "곡선" 줄) 적었습니다. 집계 표와 설정의 태그가 서로 다른 계기를 보고 있을 수 '
                     '있으니(%s) 설정 > 기타 > 설비 태그를 확인하세요.'
                     % (len(_odd), ', '.join('%s %s %d칸' % (k[0], k[1], n) for k, n in _top)))
    else:
        note += ('최대·최소가 **한 칸도 없습니다.** 집계 표에 그 컬럼이 없어 설비 태그 원시값(곡선)에서 '
                 '내는데, 그 곡선을 한 배치도 못 읽었다는 뜻입니다. 셋 중 하나입니다 — 곡선 읽기가 '
                 '꺼져 있거나(MES_TREND), 태그 이름이 실제와 다르거나, 이 배치들이 곡선을 읽는 기간'
                 '(기본 최근 30일) 밖입니다. `python mes_local\mes_trend.py --probe` 로 실제 태그 '
                 '이름을 확인하고 설정 > 기타 > 설비 태그에서 고칠 수 있습니다.')
    return note


def build(batches):
    """batches = [(배치이름, 공정이름), ...] — 실제로 그 공정을 지난 배치만 넣는다.
       돌려주는 것: 행 목록 + 화면이 쓸 곁정보(지표 정의·표본 주기)."""
    if _loader:
        rows = [dict(r) for r in _loader()]
        # **화면에 있는 (배치, 공정)만 싣는다.** 집계 표는 몇 해치를 다 들고 있고, 배치 정리에서 뺀
        #   배치도 그대로 들어 있다. batches 는 실적(제외·정정을 거친 뒤)에서 나온 목록이라 그것으로
        #   거르면 간트와 같은 배치만 남는다. 원자료를 그대로 보는 자리는 배치 정리 화면이다.
        if batches:
            _base = lambda x: re.sub(r'([#0-9])[ABab]$', r'\1', str(x or '').strip())
            want = {(_base(b), st) for b, st in batches}
            rows = [r for r in rows if (_base(r.get('batch')), r.get('step')) in want]
        for r in rows:
            r.setdefault('line', '')
            r.setdefault('kind', _kind(r.get('step')))
            r['have'] = _have_row(r)
        items = [dict(key=k, name=nm, unit=u,
                      have_synth=HAVE_LABEL[_have_of(rows, k, 'synth')],
                      have_purify=HAVE_LABEL[_have_of(rows, k, 'purify')])
                 for k, nm, u, _h in ITEMS]
    else:
        rows = _make(batches)
        for r in rows:                       # 예시도 값에서 읽는다 — 최소·최대가 있으니 표가 그것을 말해야 한다
            r['have'] = _have_row(r)
        items = [dict(key=k, name=nm, unit=u,
                      have_synth=HAVE_LABEL[_have_of(rows, k, 'synth')],
                      have_purify=HAVE_LABEL[_have_of(rows, k, 'purify')])
                 for k, nm, u, _h in ITEMS]
    note = note_for(rows)
    return dict(rows=rows, items=items, real=real(),
                # 화면 안내에 그대로 쓰는 문장 — 무엇이 비어 있고 왜인지 한 곳에서 관리한다
                note=note,
                sample=dict(raw_sec=PROC.RAW_SEC, judge_sec=PROC.JUDGE_SEC, plot_sec=PROC.PLOT_SEC))


if __name__ == "__main__":
    import sys
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass
    b = build([('26#71', '1차합성'), ('26#71', 'Pre정제'), ('26#71', '2차정제')])
    print('행 %d개 · 실측 %s' % (len(b['rows']), b['real']))
    for r in b['rows'][:8]:
        print('   %-8s %-8s %-18s %-9s 평균 %-8s 편차 %-6s 최대 %-4s 최소 %-4s (%s)'
              % (r['batch'], r['step'], r['phase'], r['item'], r['avg'], r['sd'],
                 r['max'], r['min'], r['have']))
    print()
    for i in b['items']:
        print('   %-9s %-6s 합성 %-8s 정제 %s' % (i['key'], i['unit'], i['have_synth'], i['have_purify']))
