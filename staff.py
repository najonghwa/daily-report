# -*- coding: utf-8 -*-
"""근무 인원(근무표) — CSV 백엔드.

  이 파일이 하는 일:
  ① 사업장 인원 명부(누가 팀장/엔지니어/작업자인지, 지금 근무 중인지·휴가인지·교육 중인지)를
     data/staff.csv 에 저장/관리한다.
  ② 이 명부는 생산 스케줄 간트차트에서 교대조(누가 근무 중인지) 등을 표시할 때 쓰인다.
  ③ 흐름: CSV가 없으면(최초 실행) 아래 SEED 값으로 더미 명부를 만들어 저장(_ensure)
          → 이후에는 CSV를 읽어(load) 근무/휴가/교육 3개 그룹으로 나눠 돌려준다.
          날짜별로 "오늘 누가 쉬는지" 같은 세부 계산은 이 파일이 아니라 프런트에서 한다
          (여기서는 기본 인원 명부만 제공).
  data/staff.csv 에 인원 명부를 저장(group=근무/휴가/교육, role, name).
  - 파일이 없으면 최초 1회 시드 생성 → 이후 CSV에서 읽음.
  - 날짜별 근무/휴가/교육 상태는 프런트에서 결정론적으로 계산(여기선 기본 명부만 제공).
  컬럼: group,role,name
"""
import os
import csv
import safe_io   # CSV 저장은 임시파일+원자 교체(쓰다 실패해도 반쪽 파일을 안 남긴다)

DIR = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(DIR, "data")
CSV = os.path.join(DATA, "staff.csv")
HEADER = ['group', 'role', 'name']  # group=근무/휴가/교육 · role=직책 · name=성명

# ════════ [1] 더미 인원 명부 ════════
# (group, role, name) — 사외 공유본이라 사람 이름을 쓰지 않고 직책+식별기호로만 둔다.
SEED = [
    ('근무', '팀장', '팀장 A'),
    ('근무', '엔지니어', '엔지니어 A'), ('근무', '엔지니어', '엔지니어 B'),
    ('근무', '작업자', '작업자 A'), ('근무', '작업자', '작업자 B'),
    ('근무', '작업자', '작업자 C'), ('근무', '작업자', '작업자 D'),
    ('휴가', '작업자', '작업자 E'), ('휴가', '엔지니어', '엔지니어 C'),
    ('교육', '작업자', '작업자 F'),
]


# ════════ [2] 최초 1회 시드 생성 ════════
def _ensure():
    """staff.csv 가 아직 없으면(맨 처음 실행) 위 SEED 값으로 새로 만들어 저장한다.
    이미 파일이 있으면 아무것도 하지 않고 기존 명부를 그대로 유지한다."""
    if not os.path.exists(CSV):   # 명부 CSV가 아직 없을 때만 = 맨 처음 실행일 때만 새로 만든다
        os.makedirs(DATA, exist_ok=True)
        safe_io.write_csv(CSV, HEADER, SEED)   # 헤더 + 시드 명부(구분·직책·성명 순서 그대로)


# ════════ [3] 화면용 명부 조립 ════════
def load():
    """staff.csv 를 읽어 인원을 근무/휴가/교육 3개 그룹으로 나눠 돌려준다(그룹별 목록 + 전체 목록).
    생산 스케줄 간트차트의 교대조 표시 등에 쓰인다."""
    _ensure()   # 파일이 없으면 먼저 시드 생성
    groups = {'근무': [], '휴가': [], '교육': []}   # 구분별로 사람을 담을 상자
    allp = []   # allp = 구분 상관없이 전 인원을 모아 둔 목록
    with open(CSV, "r", encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):   # r = 명부의 한 줄(사람 1명: 구분·직책·성명)
            g = r.get('group', '근무') or '근무'  # group 값이 비어 있으면 기본으로 '근무' 취급
            p = dict(role=r.get('role', '작업자'), name=r.get('name', ''))   # p = 화면에 넘길 사람 1명 정보
            groups.setdefault(g, []).append(p)   # 해당 구분 상자에 넣는다(없는 구분이면 상자를 새로 만듦)
            allp.append(p)
    return dict(근무=groups.get('근무', []), 휴가=groups.get('휴가', []),
                교육=groups.get('교육', []), all=allp)


# ════════ [4] 단독 실행 시 확인용 출력 ════════
if __name__ == "__main__":   # `python staff.py`로 직접 돌렸을 때만 실행(다른 파일이 import할 땐 건너뜀)
    import json
    print(json.dumps(load(), ensure_ascii=False, indent=1))
