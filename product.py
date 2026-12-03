# -*- coding: utf-8 -*-
"""제품 재고관리 더미 데이터 — CSV 백엔드.

  이 파일이 하는 일:
  ① 완성된 FP 제품(및 관련 재생품·캐니스터 충진완)의 "재고 현황"을
     data/product_stock.csv 에 제품별 한 줄씩 저장/관리한다.
  ② 대시보드의 '원재료 재고' 탭 안에 있는 '제품 재고' 섹션이 이 데이터를 그대로 보여준다.
     (원재료 재고와는 별개 — 여기는 "다 만들어진 완제품"의 재고다.)
  ③ 흐름: CSV 파일이 없으면(최초 실행) → 더미 재고를 한 번 생성해 CSV로 저장(_ensure)
          → 이후에는 매번 이 CSV를 읽어(build) 화면에 뿌려준다. 실데이터 연동 시
          이 CSV만 실제 재고 시스템 내보내기로 바꿔치면 된다.
  data/product_stock.csv 에 완제품(출하 대상) 재고를 제품별 한 줄씩 저장.
  - 파일이 없으면 최초 1회 시드 생성 후 CSV 기록. 이후엔 CSV에서 읽음.
  컬럼: product(제품) · grade(등급/형태) · stock_kg(현재고) · safety_kg(안전재고)
        · location(보관) · last_in(최근입고일) · last_in_kg · last_out(최근출고일) · last_out_kg · note
"""
# ─────────────────────────────────────────────────────────────
# ─────────────────────────────────────────────────────────────
import os        # 파일·폴더 경로 다루기
import csv       # 표(CSV) 파일 읽기/쓰기
import safe_io   # CSV 저장은 임시파일+원자 교체(쓰다 실패해도 반쪽 파일을 안 남긴다)
import datetime  # 날짜 계산

DIR = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(DIR, "data")                    # 데이터 폴더
CSV = os.path.join(DATA, "product_stock.csv")       # 이 파일이 관리할 CSV의 전체 경로

# 재고 CSV의 열 순서(한글 뜻은 파일 상단 docstring 참고).
HEADER = ['product', 'grade', 'stock_kg', 'safety_kg', 'location',
          'last_in', 'last_in_kg', 'last_out', 'last_out_kg', 'note']

# ════════ [1] 더미 재고 시드값 ════════
# (product, grade, stock_kg, safety_kg, location, in_back, in_kg, out_back, out_kg, note)
# in_back/out_back = 오늘로부터 며칠 전(시드 시점 기준 날짜로 환산).
# 제품 A=FP 본품, 제품 B=재생품(부산물 recycle로 만든 것).
_SEED = [
    ('제품 A', 'FP 본품(반도체급)', 1240, 800, 'FG-Tank A동', 2, 250, 1, 180, '정상'),
    ('제품 B', '제품B 재생품', 380, 240, 'FG-Tank B동', 4, 270, 3, 120, '재생 라인'),
    ('캐니스터(충진완)', '4N5 / 1.2kg캔', 96, 60, '출하 대기장', 1, 24, 1, 36, '출하 예정 36캔'),
]


# ════════ [2] 최초 1회 시드 생성 ════════
def _ensure():
    """product_stock.csv 가 아직 없으면(맨 처음 실행) 위 _SEED 값으로 새로 만들어 저장한다.
    이미 파일이 있으면(2번째 실행부터) 아무것도 하지 않고 기존 CSV를 그대로 둔다 — 즉, 한 번 만든
    더미 재고는 서버를 재시작해도 유지된다(사용자가 화면에서 값을 바꾼 걸 계속 보존하려는 목적)."""
    if not os.path.exists(CSV):   # 재고 CSV가 아직 없을 때만 = 맨 처음 실행일 때만 새로 만든다
        os.makedirs(DATA, exist_ok=True)
        today = datetime.date.today()   # 오늘 날짜
        # 시드값을 한 줄씩. p=제품명 · g=등급/형태 · st=현재고 · sf=안전재고 · loc=보관장소
        # ib/ob = 최근 입고/출고가 "며칠 전"인지 · ik/ok = 그때 입고/출고한 kg · note=비고
        safe_io.write_csv(CSV, HEADER, [
            [p, g, st, sf, loc,   # '며칠 전' 숫자를 실제 날짜(YYYY-MM-DD)로 환산해 저장
             (today - datetime.timedelta(days=ib)).isoformat(), ik,
             (today - datetime.timedelta(days=ob)).isoformat(), ok, note]
            for p, g, st, sf, loc, ib, ik, ob, ok, note in _SEED])


# ════════ [3] 안전 숫자 변환 ════════
def _num(v, d=0.0):
    """CSV 셀 값을 숫자로 바꾼다. 빈칸이거나 숫자가 아니면 기본값(d, 기본 0.0)을 대신 돌려줘 화면이
    깨지지 않게 방어한다."""
    try:                                # 정상적인 숫자면 숫자로 변환
        return float(v)
    except (TypeError, ValueError):     # 빈칸이거나 숫자가 아니면 기본값 d로 대체
        return d


# ════════ [4] 화면용 재고 데이터 조립 ════════
def build():
    """product_stock.csv 를 읽어 화면(원재료 재고 탭 → 제품 재고 섹션)에 바로 뿌릴 수 있는
    형태로 가공해서 돌려준다. 각 제품마다 재고 상태를 신호등(light) 색으로 판정하고,
    전체 재고 합계(total_kg)도 같이 계산한다. 반환값: {rows: 제품별 재고 목록, total_kg: 총 재고}"""
    _ensure()   # 파일이 없으면 먼저 시드 생성
    with open(CSV, "r", encoding="utf-8-sig", newline="") as f:
        raw = list(csv.DictReader(f))   # raw = CSV에서 읽은 원본 줄들({컬럼명: 값} 사전의 목록)
    rows = []   # rows = 화면에 뿌릴 가공된 제품별 재고 목록
    for r in raw:   # r = 재고표의 한 줄(제품 1종의 재고 정보)
        stock, safety = _num(r['stock_kg']), _num(r['safety_kg'])   # stock=현재고(kg), safety=안전재고(kg)
        # 신호등 판정: 안전재고의 절반도 안 되면 빨강(위험), 안전재고 미달이면 노랑(주의), 그 이상이면 초록(정상).
        light = 'red' if stock < safety * 0.5 else 'amber' if stock < safety else 'green'
        rows.append(dict(product=r['product'], grade=r['grade'],
                         stock_kg=round(stock), safety_kg=round(safety), location=r['location'],
                         last_in=r['last_in'], last_in_kg=round(_num(r['last_in_kg'])),
                         last_out=r['last_out'], last_out_kg=round(_num(r['last_out_kg'])),
                         note=r.get('note', ''), light=light))
    # 전체 제품 재고 합계(kg) — 화면 상단 요약치. (r = 위에서 만든 제품별 재고 1줄)
    total = round(sum(r['stock_kg'] for r in rows))
    return dict(rows=rows, total_kg=total)


# ════════ [5] 단독 실행 시 확인용 출력 ════════
if __name__ == "__main__":   # `python product.py`로 직접 돌렸을 때만 실행(다른 파일이 import할 땐 건너뜀)
    import json
    d = build()   # d = build()가 만든 결과({rows: 제품별 재고, total_kg: 총 재고})
    print("total_kg:", d['total_kg'])
    print(json.dumps(d['rows'], ensure_ascii=False, indent=1))
