# -*- coding: utf-8 -*-
"""BOM(Bill of Materials, 배치별 원재료 투입 기록) 더미 데이터 — CSV 백엔드.

이 파일이 하는 일:
① 배치 하나가 시작될 때 실제로 투입된 원재료(RB-20·AD-30·MX-40·CV-10·SV-90)를,
   (배치 × 원재료 × Lot) 조합 한 줄씩으로 `data/bom.csv`에 기록한다.
   Lot마다 제조사(A/B/C사 등, 더미)가 붙어 있어 — 예를 들어 MX-40는 한 배치에
   서로 다른 제조사 원료가 섞여 투입될 수 있다. 이 제조사 정보는 데이터분석 탭의
   '제조사별 비교'(MX-40_A/B/C사 비중, Lot수 파생값)에 쓰인다.
② CSV가 없으면 기동 시 1회 더미 배치 60건을 시드하고, 이후엔 CSV에서만 읽는다.
   사용자가 대시보드에서 새 배치를 입력(add)하면 CSV에 append되어 영구 반영된다.
③ 결과(build())는 대시보드 '원재료 재고' 탭의 배치별 BOM 입력/검색 화면에 쓰인다.
컬럼: batchNo,num,mat,lot,kg,std,iqc,fresh,maker
※ 무게 미기재(표준 일괄투입) = std=1, kg=정해진 표준무게(STD). 일부 원재료는 여러 Lot 분할.
"""
import os
import align_metrics as _A   # 배치 이름의 연도 두 자리
import csv
import re
import math

import safe_io   # 파일 저장은 임시파일+원자 교체(사용자 입력 fresh 행 보호)
import warehouse as WH   # 배치당 원재료 투입량의 단일 출처

# ════════ [1] 경로·상수 정의 ════════
DIR = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(DIR, "data")
CSV = os.path.join(DATA, "bom.csv")
# **사내 실적 모드(FP_SRC)에서는 저장소(store.bom_lot)가 주인이다.** 과거 투입 기록을 거기 넣었고,
#   화면에서 더한 줄도 거기로 간다. 예시 모드는 예전처럼 CSV 시드를 쓴다 — 더미를 다시 만들 때
#   함께 새로 만드는 파생 자료라 저장소에 두면 재생성과 어긋난다.
#   실적 모드에서 CSV 를 쓰면 안 되는 이유: 사내망에는 그 파일이 없어 `_ensure()` 가 **실제 배치
#   이름으로 예시 Lot 을 시드**한다 — 미연동을 실측처럼 보이게 만드는 바로 그 자리다.
_STORE = bool(os.environ.get("FP_SRC"))
import re as _re
import store as ST
import align_metrics as _A
_LINE_RE = _re.compile(r"([#0-9])([ABab])$")


def _split_line(batchNo):
    """'26#32B' → ('26#32', 'B') · '26#32' → ('26#32', '')."""
    t = str(batchNo or "").strip().upper()   # 번호는 대문자로 통일한다
    m = _LINE_RE.search(t)
    return (t[:-1], m.group(2).upper()) if m else (t, "")


def _num_str(batch):
    m = _re.search(r"#(\d+)", str(batch or ""))
    return int(m.group(1)) if m else 0


def _from_store(r):
    """저장소 한 줄 → CSV 와 같은 모양(HEADER). 아래 build() 가 두 원천을 구분하지 않게."""
    return dict(batchNo=str(r.get("batch") or "").strip().upper() + (r.get("line") or ""), num=_num_str(r.get("batch")),
                mat=r.get("material") or "", lot=r.get("lot") or "",
                kg=("" if r.get("kg") is None else r["kg"]),
                std=int(r.get("std") or 0), iqc=int(r.get("iqc") or 0), fresh=int(r.get("fresh") or 0),
                maker=r.get("maker") or "", at=r.get("fed_at") or "",
                temp=r.get("temp") or "", hum=r.get("hum") or "")


def _to_store(rows):
    """HEADER 줄 목록 → 저장소 줄 목록. 순번은 (배치·라인·원재료) 안에서 나오는 차례."""
    out, seq = [], {}
    for r in rows:
        batch, line = _split_line(r.get("batchNo"))
        mat = (r.get("mat") or "").strip()
        k = (batch, line, mat)
        seq[k] = seq.get(k, 0) + 1
        kg = r.get("kg")
        out.append(dict(batch=batch, line=line, material=mat, seq=seq[k], lot=r.get("lot") or "",
                        kg=(None if kg in (None, "") else float(kg)),
                        maker=maker_of(mat, r.get("lot")) if mat else "",
                        fed_at=r.get("at") or None, std=r.get("std") or 0, iqc=r.get("iqc") or 0,
                        fresh=r.get("fresh") or 0, temp=r.get("temp") or "", hum=r.get("hum") or ""))
    return out

# 배치 1회분 표준 투입량(kg)은 재고를 깎는 쪽(warehouse)이 단일 출처다.
#   여기에 따로 적어 두면 'BOM 화면에 적힌 투입량'과 '재고에서 빠지는 양'이 서로 달라진다.
STD = dict(WH.RAW_PER_BATCH)          # 배치 1회분 총량(A라인 + B라인 합)
# 한 배치는 A·B 두 반응기로 갈라져 각각 합성하므로, 원재료도 두 라인이 나눠 받는다.
#   BOM의 한 줄은 '한 라인'(26#66A)이므로 그 줄의 표준 투입량은 배치 총량의 절반이다.
STD_LINE = {k: round(v / 2, 1) for k, v in STD.items()}
MATS = list(STD.keys())   # 원재료 목록(순서 있음 — 아래 enumerate로 번호도 씀)
# ── Lot 번호로 제조사를 읽는다 ──────────────────────────────────────────
# **제조사는 따로 적는 값이 아니라 Lot 번호가 이미 말해 주는 것이다.** 현장이 쓰는 규칙이고,
#   사람이 제조사를 따로 고르게 두면 Lot 과 어긋난 값이 들어와 제조사별 비교가 거짓이 된다.
# 무늬는 **긴 것을 먼저** 본다 — 'EH' 를 'E' 뒤에 두면 EH1234 가 H사로 잡힌다.
LOT_MAKER = {
    # 무늬는 **긴 것부터** — 'EH' 를 'E' 뒤에 두면 EH1234 가 H사로 잡힌다
    'MX-40': [(r'^EH', 'V사'), (r'^E\d', 'H사'), (r'^D', 'F사(국)'), (r'^H', 'F사(국)'),
              (r'^F', 'F사'), (r'^XLO', 'A사')],
    'RB-20': [(r'^J', 'G사'), (r'^\d+$', 'A사')],
    # 아래 셋은 제조사가 하나뿐이라 Lot 으로 가를 필요가 없다(무늬를 비워 두면 아래 기본값이 붙는다)
    'CV-10': [], 'AD-30': [], 'SV-90': [],
}
# 제조사가 하나뿐인 원재료의 그 하나. 창고 탭의 brands 와 같은 이름이라야 두 화면이 안 갈라진다.
LOT_ONLY = {'CV-10': 'L사', 'AD-30': 'P사', 'SV-90': '미정'}
# 더미 Lot 을 만들 때 쓸 접두어 — **위 규칙을 그대로 만족하는 글자**여야 한다.
#   안 그러면 더미가 자기 규칙을 어겨, 화면이 보여 주는 제조사와 Lot 이 서로 다른 말을 한다.
LOT_SEED = {'MX-40': ['E', 'D', 'F', 'EH'], 'RB-20': ['J', ''],
            'CV-10': ['CV'], 'AD-30': ['AD'], 'SV-90': ['SV']}
LOTP = {'RB-20': 'RB', 'AD-30': 'AD', 'MX-40': 'MX', 'CV-10': 'CV', 'SV-90': 'SV'}   # (옛 접두어 — 남겨 둔다)
# 원재료별 제조사 풀 — **창고 탭(warehouse.MATERIALS[].brands)과 같은 이름을 쓴다.**
#   두 곳에 따로 적으면 같은 흐름에서 다른 제조사 이름이 보인다(예전에 그랬다).
# **창고 탭(warehouse.MATERIALS[].brands)에서 그대로 읽는다.** 두 곳에 따로 적으면 같은 흐름에서
#   다른 제조사 이름이 보인다(실제로 그랬다 — BOM 은 A/B/C사, 창고는 F/H/V사였다).
MAKERS = {m['name']: list(m.get('brands') or []) for m in WH.MATERIALS}


def maker_of(mat, lot):
    """Lot 번호에서 제조사를 읽는다. 규칙에 안 걸리면 '미상' — 지어내지 않는다."""
    t = str(lot or '').strip().upper()
    for pat, who in LOT_MAKER.get(mat) or []:
        if re.match(pat, t):
            return who
    return LOT_ONLY.get(mat) or ('미상' if t else '')
# at = 투입 일시(배치 단위, Lot 줄마다 같은 값). temp·hum 열은 옛 CSV 와 호환되게 남겨 둔 빈 칸이다 —
#   화면은 더 받지도 보이지도 않는다(2026-10 — 현장이 투입 온습도를 기록하지 않기로 했다)
HEADER = ['batchNo', 'num', 'mat', 'lot', 'kg', 'std', 'iqc', 'fresh', 'maker', 'at', 'temp', 'hum']


# ════════ [2] 결정론적 더미 난수 & 시드 데이터 생성 ════════
def _sd(n):
    """시드용 결정론적 '난수'(0~1). 같은 n을 넣으면 항상 같은 값 → 매번 똑같은 더미가 재현됨."""
    x = math.sin(n * 97.13) * 10000.0
    return x - math.floor(x)


def _maker(mat, key):
    """(옛 통로) 제조사는 이제 Lot 번호가 정한다 — `maker_of` 를 쓴다.
       여기 남겨 둔 것은 옛 호출부가 있을 때를 위한 것이고, 새 코드는 쓰지 않는다."""
    return LOT_ONLY.get(mat) or (MAKERS.get(mat) or ['미상'])[0]


def _seed_lot(mat, n):
    """더미 Lot 번호 하나 — **자기 규칙(LOT_MAKER)을 지키는 글자**로 만든다.
       n 으로 접두어를 골라, 같은 원재료도 Lot 마다 제조사가 달라지게 한다."""
    pre = LOT_SEED.get(mat) or ['']
    return '%s%d' % (pre[n % len(pre)], 100 + (n * 7) % 900)


def _lots(mat, num, mi, ln='A'):
    """그 배치·그 라인·그 원재료의 Lot 목록. MX-40/RB-20는 가끔 2~다수 Lot 분할.
    mat = 원재료 한 종류, num = 배치 번호, mi = 원재료가 MATS 목록에서 몇 번째인지(0=RB-20 …),
    ln = 라인('A'/'B') — 한 배치가 두 반응기로 갈라지므로 라인마다 따로 투입받는다.
    (num·mi·ln을 가짜 난수 _sd에 넣기 때문에 같은 배치·라인·원재료면 언제 실행해도 결과가 똑같다.)"""
    lo = 0 if ln == 'A' else 1     # 라인별로 난수·Lot 번호가 갈리게 하는 오프셋
    std = STD_LINE[mat]            # 그 라인 몫(kg) — 여러 Lot로 나눠도 그 라인 총합은 이 값
    base = 100 + (num * 7 + lo * 37) % 900   # Lot 번호 시작값(배치·라인마다 다르게)
    if mat == 'MX-40':   # MX-40는 여러 제조사 원료를 섞어 쓰는 일이 잦다 → Lot을 1~4개로 쪼갬
        k = 1 + int(_sd(num * 3.1 + mi + lo * 0.7) * 3.2)       # 1~4 Lot
    elif mat == 'RB-20':   # RB-20는 가끔(약 40% 확률) 2개 Lot로 나뉨
        k = 1 + (1 if _sd(num * 2.3 + mi + lo * 0.7) > 0.6 else 0)
    else:   # 나머지 원재료(AD-30·CV-10·SV-90)는 항상 Lot 1개로 한 번에 투입
        k = 1
    if k == 1:   # Lot이 하나뿐이면 표준량 전부를 그 Lot으로 투입한 것으로 기록하고 끝
        _l = _seed_lot(mat, base)
        # maker 는 **Lot 이 정한다** — 부르는 쪽(분석 데이터셋)이 이 값을 그대로 쓴다.
        return [dict(lot=_l, kg=std, std=True, iqc=_sd(num + mi) > 0.3, maker=maker_of(mat, _l))]
    out, rem = [], std   # out = 만들어질 Lot 목록, rem = 아직 배분하지 않고 남은 무게(kg)
    for j in range(k):   # j = 몇 번째 Lot인지(0부터). 표준량을 k개 Lot로 쪼개 나눠 담는다
        if j == k - 1:   # 마지막 Lot이면 남은 무게를 전부 몰아준다(합계가 표준량과 정확히 맞게)
            kg = round(rem, 1)
        else:   # 마지막이 아니면 균등분할값을 0.7~1.3배로 흔들어 현실감 있게 배분
            kg = round(std / k * (0.7 + _sd(num * 5 + j) * 0.6), 1)
            kg = min(kg, rem - 1)   # 남은 양을 넘지 않게(뒤 Lot 몫 최소 1kg은 남겨둠)
            rem -= kg
        _l = _seed_lot(mat, base + j * 3)
        out.append(dict(lot=_l, kg=max(0, kg), std=False, iqc=_sd(num + mi + j) > 0.3, maker=maker_of(mat, _l)))
    return out


# 배치 합성 시작 기준, 원재료별 투입 시점(h) — 한 배치 안에서도 재료마다 들어가는 때가 다르다
# (용매·RB-20·AD-30는 1차합성 초반, MX-40는 1차합성 후반, CV-10는 2차합성). 그래서 앞 배치의 CV-10를
# 넣기 전에 다음 배치의 RB-20가 먼저 들어가는 식으로 배치 간 투입이 겹친다.
_FEED_H = {'SV-90': 0, 'RB-20': 2, 'AD-30': 10, 'MX-40': 50, 'CV-10': 78}
_MON_T = [-2, 0, 5, 12, 18, 22, 25, 24, 19, 13, 6, 0]   # 월별 야외 기온 중심값(℃) — 투입 시 기상 더미용


def _feed_env(num, mi, m, t_start):
    """그 배치·라인·원재료의 투입일시('YYYY-MM-DDTHH:MM')와 투입 시점 기온(℃)·습도(%) 더미.
    t_start = 스케줄에 적힌 그 라인의 1차합성 시작 시각. 여기에 원재료별 투입 순서(_FEED_H)를 더한다.
    A/B 텀은 스케줄이 이미 갖고 있으므로 여기서 따로 밀지 않는다."""
    import datetime as _dt
    t0 = t_start + _dt.timedelta(hours=_FEED_H[m] + int(_sd(num * 9 + mi) * 4))
    temp = round(_MON_T[t0.month - 1] + (_sd(num * 11 + mi) - 0.5) * 8, 1)
    hum = round(40 + _sd(num * 13 + mi) * 35 + (12 if t0.month in (6, 7, 8) else 0), 1)   # 여름철 습도↑
    return t0, t0.strftime('%Y-%m-%dT%H:%M'), temp, min(hum, 95.0)


def _seed_rows():
    """스케줄에서 '이미 합성을 시작한 배치'를 가져와, 배치·라인·원재료·Lot 단위 BOM 행을 만든다.

    배치번호와 투입일시를 여기서 따로 만들면 안 된다 — 그러면 원재료 투입 화면의 26#66과
    스케줄의 26#66이 서로 다른 배치가 되고, 지금 돌고 있는 배치엔 투입 기록이 없게 된다."""
    steps, today = WH.sched_steps()
    out = []
    for num in sorted(steps):
        # 한 배치는 A·B 두 반응기로 갈라져 각각 원재료를 받는다 → 배치마다 두 줄(26#66A, 26#66B)
        for ln in ('A', 'B'):
            r1 = steps[num].get('R1_' + ln)
            if not r1 or r1[0] >= today:   # 아직 합성에 안 들어간 라인은 원재료도 안 들어갔다
                continue
            bno = _A.bname(num, ln)
            for mi, m in enumerate(MATS):   # m = 원재료 한 종류(RB-20·AD-30·MX-40·CV-10·SV-90), mi = 그게 몇 번째인지(0~4)
                t, at, temp, hum = _feed_env(num, mi, m, r1[0])   # 같은 배치·라인·원재료면 Lot이 여러 개라도 투입 시점·기상은 한 번
                if t >= today:
                    continue   # 아직 안 넣은 원재료는 기록이 없다 — 지금 돌고 있는 배치는 뒤 순서 재료 칸이 비어 있는 게 정상
                temp, hum = '', ''   # 온습도는 기록하지 않는다(화면 입력 정책과 동일) — 열만 호환용으로 남는다
                for l in _lots(m, num, mi, ln):   # l = 그 원재료의 Lot 1건(Lot번호·투입kg·표준여부·IQC여부·제조사)
                    out.append(dict(batchNo=bno, num=num, mat=m, lot=l['lot'], kg=l['kg'],
                                    std=int(l['std']), iqc=int(l['iqc']), fresh=0, maker=maker_of(m, l['lot']),
                                    at=at, temp=temp, hum=hum))
    return out


# ════════ [3] CSV 시드/읽기 ════════
# _ensure/_read = pqc.py와 똑같은 'CSV 없으면 시드, 있으면 읽기' 패턴 — open 모드 등 상세는 pqc.py 참고.
def _write_all(rows):
    """전체를 다시 쓴다 — 실적 모드는 저장소에, 예시 모드는 CSV(임시파일+원자 교체)에."""
    if _STORE:
        ST.bom_replace_all(_to_store(rows))
        return
    safe_io.write_csv(CSV, HEADER, rows)


def _ensure():
    """bom.csv가 없으면 _seed_rows()로 더미(스케줄에서 합성을 시작한 배치들)를 만든다(최초 1회만).
       이미 있는데 컬럼이 옛 형식이면(투입 조건 컬럼 없음) 값을 지키면서 헤더만 새로 맞춘다 —
       안 맞추면 append 할 때 열이 밀려 표가 통째로 어긋난다."""
    if _STORE:
        return                     # 실적 모드에는 시드가 없다 — 없는 기록은 없는 채로 둔다
    if not os.path.exists(CSV):   # CSV가 아직 없을 때만 = 처음 켠 1회만 시드(있으면 사용자가 입력한 내역을 덮지 않음)
        os.makedirs(DATA, exist_ok=True)
        _write_all(list(_seed_rows()))   # 새 CSV 시드(엑셀 한글 안 깨지게 BOM 포함)
        return
    with open(CSV, "r", encoding="utf-8-sig", newline="") as f:
        rd = csv.DictReader(f); old = list(rd); cols = rd.fieldnames or []
    # 빠진 컬럼이 하나라도 있으면 전체를 새 헤더로 다시 쓴다(기존 값은 그대로, 새 컬럼은 빈 값)
    if [c for c in HEADER if c not in cols]:
        _write_all(old)


def _read():
    """bom.csv 전체를 읽어 행(딕셔너리) 리스트로 반환. 없으면 먼저 시드한다."""
    _ensure()
    if _STORE:
        return [_from_store(r) for r in ST.bom_all()]
    with open(CSV, "r", encoding="utf-8-sig", newline="") as f:   # 저장된 CSV를 읽기 모드로 열어서 한 줄=딕셔너리로 전부 반환
        return list(csv.DictReader(f))


def _truthy(v):
    """CSV의 '1'/'true'/'y' 같은 문자열 값을 파이썬 bool로 변환."""
    return str(v).strip().lower() in ("1", "true", "y")


def feed_by_batch(mat):
    """배치마다 그 원재료를 몇 kg 넣었는지. {'26#28': 300.0, …}

       한 배치가 라인(A/B)·Lot 으로 여러 줄에 나뉘어 있어 배치 하나로 묶어 더한다.
       **무게 미기재('미정')는 더하지 않는다** — 0 으로 읽으면 안 넣은 것이 되어, 이 값을
       분모로 쓰는 수율이 조용히 높게 나온다. 아예 없는 배치는 열쇠 자체가 빠진다."""
    out = {}
    for r in _read():
        if (r.get('mat') or '').strip() != mat:
            continue
        if r.get('kg') in ('', None):
            continue
        try:
            kg = float(r['kg'])
        except (TypeError, ValueError):
            continue
        b = _split_line(r.get('batchNo') or '')[0]
        if b:
            out[b] = round(out.get(b, 0.0) + kg, 1)
    return out


# ════════ [4] 화면용 데이터 조립 ════════
def build():
    """CSV를 읽어 배치 단위로 원재료·Lot를 묶어준다. '원재료 재고' 탭의 BOM 조회/검색 화면 데이터.

    반환값: rows(배치별 {batchNo,num,materials:{원재료:[{lot,kg,std,iqc,maker}]},total,fresh} 리스트,
    최신 배치번호 순 정렬) · mats(원재료 목록) · std(원재료별 표준 투입량 kg).
    """
    flat = _read()   # flat = CSV를 그대로 읽은 '한 줄 = Lot 1건' 형태의 평평한 목록
    # 이 함수의 핵심: '평평한 줄 목록'을 '배치별로 묶은 중첩 구조'로 다시 짜는 것.
    bybatch = {}     # bybatch = 배치번호별로 묶어 담을 상자 {배치명: 배치 1건 데이터}
    for r in flat:   # r = CSV 표의 한 줄(어떤 배치에 어떤 원재료의 어떤 Lot을 몇 kg 넣었는지)
        bno = r['batchNo']   # bno = 배치명(예: 26#7A)
        if bno not in bybatch:   # 이 배치가 처음 나온 것이면 → 빈 배치 카드를 먼저 만들어 둔다
            bybatch[bno] = dict(batchNo=bno, num=int(float(r['num'])),
                                materials={m: [] for m in MATS}, total=0.0,   # m = 원재료 한 종류. 5종 자리를 미리 비워 둠
                                fresh=_truthy(r.get('fresh', '')),
                                # 투입 조건 — 사람이 적어 넣은 배치에만 값이 있다(더미 시드는 빈 값)
                                at=r.get('at', '') or '', temp=r.get('temp', '') or '', hum=r.get('hum', '') or '')
        b = bybatch[bno]   # b = 그 배치의 카드(위에서 만들었거나 이미 있던 것)
        if not (r.get('mat') or '').strip():
            continue       # mat이 빈 줄 = '배치만 먼저 등록'한 표시줄 — 카드만 만들고 원재료는 없음
        # **빈 무게는 0 이 아니다** — 계량이 아직 안 붙은 원재료(CpH)는 '미정'이고, 0 으로 읽으면
        #   '안 넣었다'가 되어 원단위·재고 차감이 조용히 틀어진다. None 으로 두고 합계에서만 뺀다.
        kg = None if r.get('kg') in ('', None) else float(r['kg'])
        # .setdefault(키, []).append(x) = 그 키가 없으면 빈 목록을 만들고, 거기에 한 건을 덧붙인다.
        # at·temp·hum을 Lot 단위로 담는다 — 원재료마다 투입 시점·조건이 다를 수 있어서(1번 배치 B를
        # 넣을 때 2번 배치는 A를 넣는 식). 화면 표는 무게·날짜만 보여주고 나머지는 팝업에서 쓴다.
        b['materials'].setdefault(r['mat'], []).append(
            # **제조사는 읽을 때 Lot 에서 다시 뽑는다** — 파일에 적힌 값이 낡았거나 손으로 잘못
            #   들어갔을 수 있고, 그때 Lot 과 제조사가 서로 다른 말을 하면 제조사별 비교가 거짓이 된다.
            dict(lot=r['lot'], kg=kg, std=_truthy(r['std']), iqc=_truthy(r['iqc']), maker=maker_of(r['mat'], r['lot']),
                 at=r.get('at', '') or '', temp=r.get('temp', '') or '', hum=r.get('hum', '') or ''))
        b['total'] += (kg or 0)
    rows = list(bybatch.values())
    for b in rows:   # b = 배치 카드 하나. 합산하며 생긴 소수점 오차를 소수 1자리로 정리
        b['total'] = round(b['total'], 1)
    # 최신 배치가 위로. 68A·68B처럼 번호가 같으면 **나중에 넣은 라인(B)**이 위로 온다 —
    #   추가한 줄이 늘 맨 위에 나타나야 방금 뭘 넣었는지 눈으로 찾지 않는다.
    #   **해가 먼저다** — 번호는 해마다 1부터 다시 시작해서, 번호만 보면 작년 68 이 올해 33 위에 선다.
    rows.sort(key=lambda b: (-_yy_of(b.get('batchNo', '')), -b['num'], _line_rank(b.get('batchNo', ''))))
    # makers = 원재료별 제조사 후보 — 투입 팝업의 제조사 선택지. 후보가 1개뿐인 원재료는
    # 화면에서 선택칸을 안 보여주고 그 하나를 자동 기록한다(데이터분석 제조사별 비교와 연결).
    return dict(rows=rows, mats=MATS, std=STD_LINE, makers=MAKERS)   # std = 라인 한 줄의 표준 투입량(배치 총량의 절반)


def next_num():
    """다음 신규 배치번호(현재 최댓값+1). 배치 입력 화면에서 새 배치번호 기본값으로 사용."""
    flat = _read()
    # **올해 배치만** 센다 — 번호는 해마다 1부터 다시 시작해서(25#68B 다음이 26#1A), 두 해가 섞인
    #   목록에서 그냥 최댓값을 잡으면 작년 68 다음인 69 를 올해 번호로 내놓는다.
    pre = '%02d#' % _A.yy()
    nums = [int(float(r['num'])) for r in flat if r.get('num') and str(r.get('batchNo') or '').startswith(pre)]
    return (max(nums) if nums else 0) + 1   # 가장 큰 번호 +1(올해 것이 하나도 없으면 1부터)


# ════════ [5] 사용자 입력 반영 ════════
def _yy_of(bno):
    """'26#68B' → 26. 못 읽으면 0(맨 아래)."""
    m = _re.match(r'^(\d{2})#', str(bno or '').strip())
    return int(m.group(1)) if m else 0


def _line_rank(bno):
    """'26#68B' → 라인 글자를 뒤 순서로. 글자가 없으면(옛 표기) 맨 아래."""
    t = str(bno).strip()
    return -ord(t[-1]) if t and t[-1].isalpha() else 1


def add(batchNo, num, materials, at='', temp='', hum=''):
    """사용자 입력 배치 1건을 CSV에 append. materials={mat:[{lot,kg,std,iqc}]}
    at·temp·hum = 그 배치의 투입 일시·온도·습도(배치 단위라 Lot 줄마다 같은 값이 들어간다).
    kg이 0 이하인 항목은 저장하지 않고, 방금 추가한 것은 fresh=1로 표시(화면에서 '신규' 구분용).
    저장 후 build()를 다시 호출해 최신 상태를 반환한다."""
    batchNo = str(batchNo or '').strip().upper()   # 번호는 대문자로 통일
    _ensure()
    new = []
    for m, lots in materials.items():   # m = 원재료 한 종류, lots = 사용자가 그 원재료로 입력한 Lot 목록
        for l in lots:   # l = Lot 1건(Lot번호·투입kg·표준여부·IQC여부)
            kg = float(l.get('kg') or 0)
            if kg <= 0:   # 무게를 안 적었거나 0이면 실제로 투입한 게 아니므로 저장하지 않고 건너뜀
                continue
            new.append(dict(batchNo=batchNo, num=int(num), mat=m, lot=l.get('lot', ''),
                            kg=kg, std=int(bool(l.get('std'))), iqc=int(bool(l.get('iqc'))), fresh=1,
                            maker=maker_of(m, l.get('lot')), at=at, temp=temp, hum=hum))
    if _STORE:
        _write_all(_read() + new)       # 저장소는 통째로 갈아 끼운다(덧붙이면 같은 자리가 두 번 들어간다)
        return build()
    # 여기서 "a"(append=이어쓰기) 모드가 중요 — 시드에서 쓰는 "w"(새로쓰기)와 정반대다.
    #   "w"였다면 기존 60배치가 통째로 날아가고 방금 입력한 1건만 남는다. 사용자 입력은 '덧붙이기'라 반드시 "a".
    #   ('a' 모드에서는 writeheader를 부르지 않는다 — 이미 있는 파일 맨 뒤에 데이터 줄만 붙이므로.)
    with open(CSV, "a", encoding="utf-8-sig", newline="") as f:   # 기존 CSV 끝에 이어쓰기('a'=append, 기존 내용 보존)
        w = csv.DictWriter(f, fieldnames=HEADER)
        for r in new:
            w.writerow(r)
    return build()


def _num_of(batchNo):
    """배치명에서 순번 숫자를 뽑는다('26#67A' → 67). 못 뽑으면 다음 번호."""
    import re
    m = re.search(r'#(\d+)', str(batchNo))
    return int(m.group(1)) if m else next_num()


def del_batch(batchNo):
    """배치 행 통째로 삭제 — 잘못 만든 행을 되돌린다(표시줄 + 그 배치의 원재료 투입 기록 전부).
    차감된 재고 복구는 서버 쪽에서 wh_txns의 'BOM 투입 {배치}' 출고 기록을 지우는 것으로 처리한다.
    반환: (build() 결과, 지운 행 수)."""
    batchNo = str(batchNo or '').strip().upper()   # 번호는 대문자로 통일
    _ensure()
    rows = _read()
    keep = [r for r in rows if r['batchNo'] != batchNo]
    removed = len(rows) - len(keep)
    if removed:
        _write_all(keep)
    return build(), removed


def rename_batch(old, new):
    """배치번호만 바꾼다 — 그 배치의 투입 기록(원재료·Lot·무게·시각)은 그대로 둔다.
       지웠다 다시 만들면 기록이 함께 날아가므로, 번호를 잘못 적은 흔한 실수에는 이 길이 필요하다.
       반환: (build() 결과, 바꾼 줄 수, 사유). 이미 쓰는 번호로는 못 바꾼다 — 두 배치의 투입이
       한 이름으로 뭉쳐 어느 쪽 기록인지 되찾을 수 없다."""
    _ensure()
    old, new = str(old).strip().upper(), str(new).strip().upper()
    if not old or not new:
        return build(), 0, '배치번호가 비어 있음'
    if old == new:
        return build(), 0, '같은 번호'
    rows = _read()
    if not any(r['batchNo'] == old for r in rows):
        return build(), 0, '없는 배치'
    if any(r['batchNo'] == new for r in rows):
        return build(), 0, '이미 있는 번호'
    n = 0
    for r in rows:
        if r['batchNo'] == old:
            r['batchNo'] = new
            r['num'] = _num_of(new)
            n += 1
    _write_all(rows)
    return build(), n, ''


def add_item(batchNo, mat, lot='', kg=0, maker='', at='', temp='', hum='', lots=None):
    """원재료 1건 단위 등록 — 배치가 한 번에 다 넣고 시작하는 게 아니라 재료마다 투입 시점이
    달라서(1번 배치 B를 넣는 사이 2번 배치는 A를 넣는 식), 화면에서 원재료 칸을 눌러 하나씩 채운다.
    · mat이 빈 값 = '배치 행만 먼저 등록'(표시줄 1건 저장, 원재료는 나중에 칸별로).
    · 같은 (배치, 원재료)가 이미 있으면 그 줄들을 새 입력으로 교체한다(팝업에서 다시 저장 = 수정).
    · lots = [{lot,kg,maker}, ...] — 한 번의 투입(같은 일시·온습도)에 Lot 여러 개가 다른 무게로
      들어갈 수 있어 Lot마다 한 줄씩 저장한다. 없으면 단일 lot/kg/maker 인자를 1건으로 취급.
    반환: (build() 결과, was_new) — was_new=True(신규 투입)일 때만 서버가 재고 출고를 잡는다
    (교체 저장에 또 출고를 잡으면 이중 차감이 되므로)."""
    batchNo = str(batchNo or '').strip().upper()   # 번호는 대문자로 통일
    _ensure()
    rows = _read()
    mat = (mat or '').strip()
    num = _num_of(batchNo)
    was_new = True
    if mat:
        entries = lots if lots else [dict(lot=lot, kg=kg, maker=maker)]
        before = len(rows)
        rows = [r for r in rows if not (r['batchNo'] == batchNo and (r.get('mat') or '').strip() == mat)]
        was_new = (len(rows) == before)       # 지워진 게 없으면 이 재료는 처음 넣는 것
        for e in entries:
            rows.append(dict(batchNo=batchNo, num=num, mat=mat, lot=(e.get('lot') or '').strip(),
                             kg=float(e.get('kg') or 0), std=0, iqc=1, fresh=1,
                             maker=maker_of(mat, e.get('lot')), at=at, temp=temp, hum=hum))
    else:
        # 배치 표시줄 — 이미 그 배치가 있으면 아무것도 안 한다(중복 등록 방지)
        if any(r['batchNo'] == batchNo for r in rows):
            return build(), False
        rows.append(dict(batchNo=batchNo, num=num, mat='', lot='', kg=0, std=0, iqc=0, fresh=1,
                         maker='', at='', temp='', hum=''))
        was_new = False
    _write_all(rows)   # 교체가 섞이므로 전체를 다시 쓴다
    return build(), was_new


if __name__ == "__main__":   # 이 파일을 직접 실행(python bom.py)했을 때만 = 다른 파일이 불러 쓸 땐 실행 안 됨(동작 확인용)
    import json
    d = build()
    print("rows:", len(d['rows']))
    print(json.dumps(d['rows'][0], ensure_ascii=False, indent=1))
