# -*- coding: utf-8 -*-
"""캐니스터(리워크) 관리 — CSV 3종을 읽어 프런트(React CanisterTab)로 전달.

  이 파일이 하는 일:
  ① 캐니스터(제품을 담아 옮기는 실린더形 용기) 관련 3종 CSV(canister_data/ 폴더)를 읽어온다.
     보유 중인 캐니스터 기본정보, 충전/배출 사용이력, 세정·공장이동 이력.
  ② 각 CSV의 열 이름(스네이크케이스: cyl_no, clean_status 등)을 프런트엔드가 쓰기 편한
     camelCase(cylNo, cleanStatus 등)로 바꿔주는 "번역기" 역할만 한다 — 값 자체는 그대로 옮긴다.
  ③ 결과는 대시보드 '캐니스터' 탭(보유 현황·이력·세정 상태)의 데이터 소스가 된다.
     실제 캐니스터 현재무게(잔량) 계산은 이 파일이 아니라 프런트(canisterCalculations)에서
     "충전 합 − 배출 합" 방식으로 수행한다.

  canister_data/
    rework_cans_dashboard.csv   기본정보(구분·세부·UK/Butoxy·세정상태)
    rework_hist_dashboard.csv   사용이력(충전 fill / 배출 drain) → 현재무게=Σfill-Σdrain
    clean_hist_dashboard.csv    세정/공장이동 이력

  현재무게 계산은 프런트(canisterCalculations)에서 수행 → 여기선 원본 행을 camelCase로 정규화만.
"""
import os, csv

DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "canister_data")


# ════════ [1] CSV 파일 읽기 ════════
def _rows(name):
    """canister_data/<name> CSV 파일을 열어 각 행을 딕셔너리로 돌려준다.
    파일이 아직 없으면(실제 캐니스터 CSV가 아직 전달되기 전) 빈 목록을 돌려줘 화면이 비어 보이되
    에러는 나지 않게 한다."""
    path = os.path.join(DIR, name)
    if not os.path.exists(path):   # 파일이 아직 없으면(실제 캐니스터 CSV 전달 전) 빈 목록 — 에러 대신 빈 화면
        return []
    with open(path, "r", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))   # 각 행을 {컬럼명: 값} 사전으로 읽어 목록으로 반환


# ════════ [2] 숫자 안전 변환 ════════
def _f(v):
    """CSV 셀 값을 숫자(무게 kg 등)로 바꾼다. 빈칸/비정상 값이면 0.0으로 대체해 화면이 깨지지 않게 한다."""
    try:                                # 정상적인 숫자 문자열이면 숫자로 변환
        return float(v)
    except (TypeError, ValueError):     # 빈칸이거나 숫자가 아닌 글자면 0.0으로 대체(화면이 깨지지 않게)
        return 0.0


# ════════ [3] 4종 CSV를 화면용 데이터로 합치기 ════════
def load():
    """3개 CSV(보유목록·사용이력·세정이력)를 각각 읽어 camelCase 딕셔너리 목록으로
    정규화하고 한 번에 묶어서 돌려준다. 대시보드 '캐니스터' 탭이 이 결과를 그대로 그린다.
    반환값: {cans: 보유 캐니스터 목록, hist: 충전/배출 사용이력, clean: 세정 이력}"""
    # 캐니스터 보유 목록: 실린더 번호별 구분/세부·불순물(UK1/UK2/Butoxy) 값·세정 여부/상태.
    cans = [dict(
        cylNo=r.get("cyl_no", "").strip(),
        type=(r.get("category") or "").strip() or "기타",
        detail=(r.get("detail") or "").strip(),
        # 응답 키도 중립 이름으로 — 마스킹은 값만 바꿔서, 키에 실명이 남으면 공개 데모에서 그대로 새어 나간다
        comp_a=_f(r.get("uk1")), comp_b=_f(r.get("uk2")), comp_c=_f(r.get("butoxy")),
        impurityModifiedDate=(r.get("impurity_modified_date") or "").strip(),
        modifiedDate=(r.get("modified_date") or "").strip(),
        cleaned=str(r.get("cleaned", "")).strip().lower() in ("true", "1"),
        cleanedDate=(r.get("cleaned_date") or "").strip(),
        cleanStatus=(r.get("clean_status") or "").strip(),
    # r = 보유목록 CSV의 한 줄(캐니스터 1대). 실린더 번호가 비어 있는 줄은 빈 행이므로 버린다.
    ) for r in _rows("rework_cans_dashboard.csv") if r.get("cyl_no")]

    # 사용 이력: 캐니스터에 제품을 채운(fill) 기록과 비운(drain) 기록. 프런트가 배치별로
    # (Σfill − Σdrain)을 계산해 "지금 이 캐니스터에 몇 kg이 들어있는지"를 구한다.
    hist = [dict(
        category=(r.get("category") or "").strip(),
        cylNo=r.get("cyl_no", "").strip(),
        batchType=(r.get("batch") or "").strip(),
        refineType=(r.get("refine_type") or "").strip(),
        detail=(r.get("detail") or "").strip(),
        date=(r.get("datetime") or "").strip(),
        worker=(r.get("operator") or "").strip(),
        drain=_f(r.get("drain")), fill=_f(r.get("fill")),
    # r = 사용이력 CSV의 한 줄(충전 또는 배출 1건). 실린더 번호 없는 빈 줄은 제외.
    ) for r in _rows("rework_hist_dashboard.csv") if r.get("cyl_no")]

    # 세정/공장이동 이력: 언제 누가 세정했는지(또는 다른 공장으로 이동시켰는지) 기록.
    clean = [dict(
        id=r.get("id", ""),
        cylNo=r.get("cyl_no", "").strip(),
        cleanedDate=(r.get("cleaned_date") or "").strip(),
        recordTime=(r.get("logged_at") or "").strip(),
        memo=(r.get("memo") or "").strip(),
        worker=(r.get("operator") or "").strip(),
        kind=(r.get("kind") or "세정").strip(),
    # r = 세정/공장이동 이력 CSV의 한 줄(작업 1건). 실린더 번호 없는 빈 줄은 제외.
    ) for r in _rows("clean_hist_dashboard.csv") if r.get("cyl_no")]

    return dict(cans=cans, hist=hist, clean=clean)


# ════════ [4] 단독 실행 시 확인용 출력 ════════
if __name__ == "__main__":   # `python canister.py`로 직접 돌렸을 때만 실행(다른 파일이 import할 땐 건너뜀)
    import json
    d = load()   # d = load()가 만든 결과 묶음(보유목록·사용이력·세정이력·원료기록)
    print({k: len(v) for k, v in d.items()})   # 종류별 몇 건씩 읽혔는지 확인용 출력(k=종류 이름, v=그 목록)
    print(json.dumps(d["cans"][:2], ensure_ascii=False, indent=2))
