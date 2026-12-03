# -*- coding: utf-8 -*-
"""금일 안전작업허가(Work Permit) — CSV 백엔드.

  이 파일이 하는 일:
  ① 공장 내 "안전작업허가"(화기작업·일반작업을 하기 전에 받아야 하는 허가증) 더미 기록을
     data/work_permits.csv 에 (날짜 × 작업 한 건)씩 저장/관리한다.
     각 건마다 작업명·작업장소(PLACES)·허가번호·화기/일반 구분이 들어있다.
  ② 이 데이터는 대시보드 '생산관리' 탭의 '가동 중 설비' 사이드바 안 '작업허가' 섹션과
     '금일 안전작업허가' 카드에 그대로 쓰인다.
  ③ 흐름: CSV가 없으면(최초 실행) 오늘 기준 -90일~+30일치를 결정론적으로 한 번에 생성해
          저장(_ensure/_seed_rows) → 이후에는 CSV를 읽어(load) 날짜 최신순으로 돌려준다.
          add()로 새 허가 한 건을 CSV에 추가(append)할 수도 있다.
  data/work_permits.csv 에 (날짜 × 작업) 한 줄씩 저장.
  - 파일이 없으면 최초 1회 시드(기동 시점 기준 -90 ~ +30일)를 생성해 CSV 기록.
  - 이후엔 CSV에서 읽음. add()로 한 건 append 가능.
  컬럼: date,type,name,no,place
"""
import os
import csv
import safe_io   # CSV 저장은 임시파일+원자 교체(쓰다 실패해도 반쪽 파일을 안 남긴다)
import datetime
import math

DIR = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(DIR, "data")
CSV = os.path.join(DATA, "work_permits.csv")

# ════════ [1] 더미 데이터용 상수(팀·작업명·장소) ════════
TEAMS = ['생산1팀', '생산2팀', '인사팀', '설비팀']  # 허가번호에 들어가는 발급 팀
FIRE = ['T-PJT 전기공사', 'T-PJT 전기공사 (2부지)', 'T-PJT 기계/배관 작업',
        'T-PJT 기계/배관 보수', '정제탑 화기 용접', '배관 절단·용접 작업', '저장탱크 보온 작업']  # 화기작업(불꽃/용접 등 위험도 높음) 목록
GEN = ['1,2부지 공장동 점검', '행복동 엘리베이터 점검', '유틸리티 정기점검',
       '계장 캘리브레이션', '샘플 채취 작업', '소방설비 점검', '폐수처리 라인 점검']  # 일반작업(점검·점검성 작업) 목록
PLACES = ['1부지 반응동', '2부지 정제동', '충진동', '유틸리티동', '저장탱크 야드',
          '옥외 배관랙', '폐수처리장', '변전실']   # 작업장소(더미) — 화면의 '작업장소' 표시에 그대로 쓰임
HEADER = ['date', 'type', 'name', 'no', 'place']  # date=일자 · type=화기/일반 · name=작업명 · no=허가번호 · place=작업장소


# ════════ [2] 결정론적 난수 ════════
def _sd(n):
    """시드값 n으로부터 항상 같은 0~1 사이 난수를 만든다(진짜 무작위가 아니라 sin 함수를 이용한
    가짜 난수). 같은 n을 넣으면 언제 실행해도 같은 결과가 나와서, 서버를 재시작해도 매번 다른
    더미 데이터가 생기지 않고 "그날의 작업허가"가 항상 동일하게 재현된다."""
    x = math.sin(n * 97.13) * 10000
    return x - math.floor(x)


# ════════ [3] 날짜 범위별 더미 작업허가 생성 ════════
def _seed_rows(today_date, back=90, fwd=30):
    """today 기준 과거 back일 ~ 미래 fwd일의 작업허가(결정론적). today 전후가 항상 채워지게 미래분도 일부 포함."""
    out = []
    # off = 오늘로부터 며칠 차이인지(음수=미래, 양수=과거). 미래 fwd일부터 과거 back-1일까지 하루씩.
    for off in range(-fwd, back):
        day = today_date - datetime.timedelta(days=off)   # day = 이번에 만들 하루(실제 날짜)
        ymd = day.toordinal()   # ymd = 그 날짜를 숫자 하나로 바꾼 값 — 날짜별 고정 난수의 씨앗으로 쓴다
        n = 4 + int(_sd(ymd) * 4)                      # 그날 4~7건
        yymm = f"{day.year % 100:02d}{day.month:02d}"  # 허가번호에 들어갈 '연월' 두자리씩(예: 2607)
        base = 200 + int(_sd(ymd * 3) * 30)            # 그날 허가번호의 시작 일련번호(200~229 사이)
        for i in range(n):   # 그날 만들 허가 건수만큼 반복(i = 그날 몇 번째 허가인지)
            r = _sd(ymd * 7 + i * 3.1)                  # r = 이 허가 1건용 0~1 난수(날짜+순번으로 고정)
            fire = r > 0.42                             # 58% 확률로 화기작업, 나머지는 일반작업
            team = TEAMS[int(_sd(ymd + i * 5) * len(TEAMS)) % len(TEAMS)]   # 발급 팀을 난수로 하나 고름
            # 작업명 = 화기작업이면 FIRE 목록에서, 아니면 GEN(일반작업) 목록에서 난수로 하나 고름
            name = (FIRE if fire else GEN)[int(_sd(ymd * 2 + i) * 7) % 7]
            no = f"{team}-{yymm}-{base - i:03d}"        # 허가번호 = 팀-연월-일련번호
            place = PLACES[int(_sd(ymd * 4 + i * 2.7) * len(PLACES)) % len(PLACES)]   # 작업장소도 난수로 하나
            out.append(dict(date=day.isoformat(), type='화기작업' if fire else '일반작업', name=name, no=no, place=place))
    return out


# ════════ [4] 최초 1회 시드 생성 ════════
def _ensure(today_date):
    """work_permits.csv 가 아직 없으면(맨 처음 실행) _seed_rows로 만든 더미 허가 목록을 저장한다.
    이미 파일이 있으면 아무것도 하지 않고 기존 기록(수동으로 add()한 건 포함)을 그대로 둔다."""
    if not os.path.exists(CSV):   # 허가 CSV가 아직 없을 때만 = 맨 처음 실행일 때만 새로 만든다
        os.makedirs(DATA, exist_ok=True)
        safe_io.write_csv(CSV, HEADER, _seed_rows(today_date))   # 헤더 + 더미 작업허가 줄들


# ════════ [5] 화면용 목록 조회 ════════
def _topup(today_date, fwd=30):
    """파일에 든 마지막 날짜가 오늘보다 뒤처져 있으면 그 뒤를 채운다.
       시드는 파일을 처음 만들 때의 '오늘'을 기준으로 잡혀서, 며칠만 지나도 금일 허가가 0건이 된다 —
       화면의 '금일 안전작업허가' 카드가 통째로 비고, 그게 데이터 문제인지 실제로 없는 건지 알 수 없다."""
    try:
        with open(CSV, "r", encoding="utf-8-sig", newline="") as f:
            rows = list(csv.DictReader(f))
    except OSError:
        return
    have = {r["date"] for r in rows}
    last = max(have) if have else None
    need_to = today_date + datetime.timedelta(days=fwd)
    if last and last >= need_to.isoformat():
        return
    add = []
    for r in _seed_rows(need_to, back=(need_to - datetime.date.fromisoformat(last)).days if last else 120, fwd=0):
        if r["date"] not in have:
            add.append(r)
    if not add:
        return
    rows.extend(add)
    safe_io.write_csv(CSV, HEADER, rows)


def load(today_date):
    """work_permits.csv 를 읽어 최신 날짜순으로 정렬해 돌려준다. 대시보드 '작업허가' 섹션과
    '금일 안전작업허가' 카드가 이 목록을 그대로 보여준다."""
    _ensure(today_date)   # 파일이 없으면 먼저 시드 생성
    _topup(today_date)    # 시간이 흘러 앞이 빈 구간을 채운다
    with open(CSV, "r", encoding="utf-8-sig", newline="") as f:
        # r = 허가 CSV의 한 줄(작업허가 1건). 필요한 칸만 골라 담는다(장소 칸이 없는 옛 파일이면 빈칸).
        rows = [dict(date=r['date'], type=r['type'], name=r['name'], no=r['no'], place=r.get('place', ''))
                for r in csv.DictReader(f)]
    rows.sort(key=lambda r: r['date'], reverse=True)   # r = 허가 1건. 날짜 기준 최신순(내림차순) 정렬
    return rows


# ════════ [6] 신규 작업허가 1건 추가 ════════
def add(date, type, name, no, place=''):
    """작업허가 한 건을 CSV 맨 끝에 추가(append)한다."""
    _ensure(datetime.date.fromisoformat(date))   # 파일이 없으면 먼저 시드 생성(추가할 자리를 만들기 위해)
    with open(CSV, "a", encoding="utf-8-sig", newline="") as f:   # "a" = 기존 내용을 지우지 않고 뒤에 덧붙이기
        csv.DictWriter(f, fieldnames=HEADER).writerow(dict(date=date, type=type, name=name, no=no, place=place))



if __name__ == "__main__":   # `python workpermit.py`로 직접 돌렸을 때만 실행(다른 파일이 import할 땐 건너뜀)
    d = load(datetime.date.today())   # d = 읽어온 작업허가 전체 목록
    # 전체 건수와, 그중 오늘 날짜인 건수를 세어 출력(r = 허가 1건)
    print("rows:", len(d), "· today:", sum(1 for r in d if r['date'] == datetime.date.today().isoformat()))
