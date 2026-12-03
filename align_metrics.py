# -*- coding: utf-8 -*-
"""이 파일이 하는 일 — 공장 달력(월 경계·월 라벨)의 '단일 출처' 한 부를 관리한다.
 ① 오늘부터 몇 개월치를 "1월/2월/…" 같은 월 단위로 잘라, 각 달이 시뮬레이션 시간축(시간 단위 h)에서
   몇 시부터 몇 시까지인지 표(MS)와 라벨(MONTH_LABEL)로 만들어 둔다.
 ② gen_dummy.py가 더미데이터를 만들 때 set_calendar()를 호출해 "실제 오늘" 기준으로 이 달력을
   재설정하면, 그 이후로는 app_server·plan_simpy 등 이 모듈을 import한 모든 곳이
   같은 달력(A.MS / A.MONTH_LABEL / A.month_index)을 실시간으로 공유해 본다.
   (반드시 'A.MS'처럼 호출 시점에 참조할 것 — import 때 값을 복사해 두면 재설정 전 값이 굳어버림.)
 ③ 결과는 화면(캘린더 월 구분선·월 라벨 표시)과 다른 계산 모듈들이 "이 시각이 몇 월인지" 판정할 때
   공통으로 가져다 쓴다. 대시보드에 직접 그려지는 화면 컴포넌트는 아니고, 날짜 계산용 헬퍼 모듈.
"""
import datetime

# ════════ [1] 기본 달력 범위 ════════
# 기본 = 올해 1월부터 12개월. gen_dummy가 build()에서 set_calendar()로 실제 현재 기준 재설정.
START_DATE = datetime.date(datetime.date.today().year, 1, 1)
N_MONTHS = 12


# ════════ [2] 달력 계산 로직 ════════
def _build_calendar(start_date, n_months):
    """start_date부터 n_months개월치 달력을 만든다.
    각 달의 일수(mdays), 달 경계를 '시간(h)' 단위로 누적한 리스트(ms, 0시부터 시작),
    "N월" 라벨(labels)을 함께 돌려준다 — 시뮬레이션은 전부 시(h) 단위로 시간을 다루므로,
    "이 시각(h)이 몇 월인지" 판정하려면 이 ms 경계표가 필요하다."""
    y, m = start_date.year, start_date.month   # y=지금 계산 중인 연도, m=지금 계산 중인 월(1~12)
    mdays, labels = [], []   # mdays=달마다 며칠인지 · labels=달마다 표시할 이름("7월")
    # 달력이 한 해를 넘는가 — 넘으면 이름표에 연도를 붙여야 같은 달 이름이 두 번 나오지 않는다
    _multi = (start_date.month - 1 + n_months) > 12
    for _ in range(n_months):   # 요청받은 개월 수만큼 한 달씩 앞으로 나아간다
        # nd = 이 달의 일수. '다음 달 1일 − 이번 달 1일'로 구하면 28/29/30/31을 따질 필요가 없다.
        #   ① (m == 12) — 참/거짓이지만 파이썬에선 True=1, False=0으로 계산에 쓸 수 있다.
        #      → y + (m==12) = "12월이면 연도에 1을 더하고(내년), 아니면 그대로". 다음 달의 '해'를 구하는 것.
        #   ② (m % 12) + 1 — % 는 나머지. 12월(12)이면 12%12=0 → +1 = 1월. 그 외엔 m+1. → 다음 달의 '월' 번호.
        #      datetime.date(연,월,1) = 그 해 그 달 1일. 두 날짜의 뺄셈(.days) = 며칠 차이.
        nd = (datetime.date(y + (m == 12), (m % 12) + 1, 1) - datetime.date(y, m, 1)).days
        mdays.append(nd)         # 이 달의 일수를 목록에 추가
        # 이름표 — 달력이 **한 해를 넘으면 연도를 붙인다.** 안 붙이면 '12월'이 두 번 나와
        #   25년 12월과 26년 12월이 같은 글자가 되고, 달을 넘길 때 어느 해인지 알 수 없다.
        #   한 해짜리 달력은 지금까지처럼 '7월'로 둔다(연도를 붙이면 화면이 좁아진다).
        labels.append(f"{y % 100}년 {m}월" if _multi else f"{m}월")
        m += 1                    # 다음 달로 한 칸 넘기기
        if m == 13:            # 12월 다음은 13월이 아니라 이듬해 1월 → 해를 넘긴다
            m, y = 1, y + 1    # 월을 1로 되돌리고 연도를 +1
    # ms = 달 경계를 '시간(h)' 단위로 누적한 눈금표. 시작을 0h로 두고 달마다 (일수×24시간)씩 더한다.
    #      예) [0, 744, 1416, …] = 0h부터 첫 달, 744h부터 둘째 달 …
    ms = [0]
    for x in mdays:   # x = 한 달의 일수
        ms.append(ms[-1] + x * 24)   # 직전 경계 + 이 달 길이(시간) = 다음 달이 시작되는 시각
    return mdays, ms, labels


# 모듈 로드 시점의 기본 달력(모든 모듈이 처음 import할 때 보는 값). gen_dummy가 실행되면 아래
# set_calendar()로 실제 현재 기준으로 다시 채워진다.
MDAYS, MS, MONTH_LABEL = _build_calendar(START_DATE, N_MONTHS)


def plan_end():
    """계획을 계산할 때만 쓰는 지평 = 달력 끝(12월 말) + 한 달.
       12월 중순 이후에 합성을 착수하면 충진은 이듬해 1월에 끝난다. 달력 끝까지만 계산하면
       그 자리를 아예 안 잡아 12월 후반 스케줄이 텅 비어 보인다 — 한 달 더 보고 자리를 잡되,
       월별 표·KPI는 12월까지만 보여준다(이듬해 몫은 올해 생산량에 안 센다)."""
    return MS[-1] + 31 * 24


# ════════ [3] 실제 "오늘" 기준 재설정 ════════
def set_calendar(start_date, n_months=12):
    """달력을 실제 현재 기준으로 재설정. start_date는 '1일' 권장(달 정렬).
    gen_dummy.py의 build()가 더미데이터 생성 시 호출 — 이후 이 모듈을 import한
    모든 곳(app_server·plan_simpy 등)이 이 새 달력을 함께 보게 된다."""
    global START_DATE, N_MONTHS, MDAYS, MS, MONTH_LABEL
    START_DATE, N_MONTHS = start_date, n_months
    MDAYS, MS, MONTH_LABEL = _build_calendar(start_date, n_months)   # 새 기준으로 달력 3종을 다시 만들어 갈아끼움


# ════════ [4] 시각 → 월 조회 ════════
def month_index(h):
    """시뮬레이션 시각 h(시작 시점부터 흐른 시간, 단위: 시간)가 몇 번째 달(0=1월째)인지 반환.
    범위를 벗어나면 None — 캘린더에서 막대가 어느 달 칸에 속하는지 판정할 때 쓴다."""
    # 달 경계 눈금표(MS)를 앞에서부터 훑는다. i = 몇 번째 달인지(0부터). 경계가 N+1개면 달은 N개.
    for i in range(len(MS) - 1):
        if MS[i] <= h < MS[i + 1]:   # 찾는 시각이 'i번째 달 시작' 이상이고 '다음 달 시작' 미만이면 그 달
            return i   # 찾았으면 그 달 번호를 돌려주고 함수 끝(뒤 반복은 안 함)
    return None   # 달력 범위(보통 12개월) 밖의 시각이면 해당 달 없음



# ════════ [5] 배치 이름의 연도 두 자리 ════════
# 배치 이름은 '26#61'처럼 **연도 두 자리 + #번호**다. 연도를 코드에 박으면 해가 바뀌었을 때
#   새 배치가 지난해 이름으로 만들어져, 같은 이름이 두 해에 걸쳐 두 배치를 가리키게 된다.
#   그래서 접두는 항상 이 달력(START_DATE)에서 뽑고, 읽을 때는 **어느 두 자리든** 받아들인다
#   (해가 바뀌어도 작년 데이터를 그대로 읽어야 하므로).
import re as _re

_BATCH_RE = _re.compile(r'^(\d{2})#(\d+)([A-Z]?)$')


# 서버가 '오늘'(달력 시작부터 몇 시간째)을 넣어 둔다. 새 배치 이름의 연도는 **이 시각이 든 해**다.
NOW_H = None


def yy(h=None):
    """배치 이름에 붙일 연도 두 자리 — **그 시각이 든 해**(2027 → 27).

    달력이 두 해에 걸치면(사내 실적은 재작년부터 담는다) 시작 해를 붙이는 순간 올해 신규 계획이
    `25#35` 가 되어 **실제 배치 `25#35A` 와 이름이 충돌한다** — 리포트는 번호가 같으면 한 배치로
    묶으므로 작년 실적과 올해 계획이 한 줄에 그려진다. 계획은 오늘부터 연말까지라 한 계획 안의
    연도는 하나이고, 그것이 곧 오늘의 해다. h 를 안 주면 서버가 넣어 둔 오늘(NOW_H)을 쓴다.
    """
    hh = NOW_H if h is None else h
    if hh is None:
        return START_DATE.year % 100
    return (START_DATE + datetime.timedelta(hours=float(hh))).year % 100


def bname(n, suffix=''):
    """배치 이름을 만든다 — bname(61) → '27#61', bname(61, 'A') → '27#61A'."""
    return '%02d#%s%s' % (yy(), n, suffix)


def is_batch(name):
    """일반 배치 이름인가('27#61'·'27#61A'). 제품B#3 같은 이름은 False."""
    return bool(_BATCH_RE.match(str(name or '')))


def bnum(name):
    """배치 이름에서 번호만 — '27#61A'·'#61'·'61' 어느 형태든 받는다. 못 뽑으면 None."""
    m = _re.search(r'#?(\d+)[A-Z]?$', str(name or '').strip())
    return int(m.group(1)) if m else None


def bshort(name):
    """화면 표시용 짧은 이름 — '27#61' → '#61'(연도 두 자리를 뗀다)."""
    return _re.sub(r'^\d{2}#', '#', str(name or ''))
