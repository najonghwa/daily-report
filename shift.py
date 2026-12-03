# -*- coding: utf-8 -*-
"""교대조 근무표 — 4조 2교대.

  조가 넷(A·B·C·D)이고 하루는 주간·야간 둘로 나뉜다. 한 조는 **3일씩 묶어**
  야간 → 휴무 → 주간 → 휴무 를 돌아 12일이면 제자리로 온다. 하루를 보면
  주간 한 조 · 야간 한 조가 서고 나머지 두 조는 쉰다.

      블록      0        1        2        3      (다시 0)
      주간     C조      B조      A조      D조
      야간     A조      D조      C조      B조
      휴무    B·D조    A·C조    B·D조    A·C조

  사람 명부는 여기 두지 않는다 — 대시보드가 쓰는 것은 '언제 어느 조가 무슨 시간대를
  맡는가'뿐이고, 누가 그 조에 속하는지는 화면 어디에도 필요하지 않다.

  기준일(ANCHOR)만 맞으면 나머지는 계산으로 나온다. 근무표를 실제와 하루라도 어긋나게
  두면 배치 실적의 '어느 조가 돌렸나'가 통째로 틀어지므로, 기준일은 data/shift.json 에
  덮어쓸 수 있게 둔다(사내망에서 표와 대조해 고칠 자리).
"""
import os
import json
import datetime

DIR = os.path.dirname(os.path.abspath(__file__))
CFG = os.path.join(DIR, "data", "shift.json")

# 기준일 = 아래 PATTERN 의 0번 블록이 시작하는 날. 근무표에서 읽은 값이다.
ANCHOR = datetime.date(2026, 7, 1)
BLOCK_DAYS = 3                                   # 한 조가 같은 시간대를 연달아 맡는 날 수
PATTERN = [["C", "A"], ["B", "D"], ["A", "C"], ["D", "B"]]   # 블록별 [주간조, 야간조]
TEAMS = ["A", "B", "C", "D"]
DAY_HOURS = "08:00~20:00"
NIGHT_HOURS = "20:00~08:00"
OFF = "휴무"


def _cfg():
    """근무표 설정(기준일·블록 길이·조 배치)을 돌려준다. data/shift.json 이 있으면 그 값이 이긴다."""
    c = dict(anchor=ANCHOR.isoformat(), block_days=BLOCK_DAYS, pattern=PATTERN,
             teams=TEAMS, day=DAY_HOURS, night=NIGHT_HOURS)
    try:
        with open(CFG, "r", encoding="utf-8") as f:
            c.update({k: v for k, v in (json.load(f) or {}).items() if v})
    except Exception:
        pass          # 파일이 없거나 깨졌으면 위 기본값 — 근무표는 화면 보조라 여기서 기동을 막지 않는다
    return c


def _to_date(d):
    """date·datetime·'YYYY-MM-DD' 중 무엇이 와도 date 하나로 맞춘다."""
    if isinstance(d, datetime.datetime):
        return d.date()
    if isinstance(d, datetime.date):
        return d
    return datetime.date.fromisoformat(str(d)[:10])


def block_index(d, c=None):
    """그 날짜가 몇 번째 블록인지(0~3). 기준일보다 앞선 날짜도 파이썬 나눗셈이 그대로 처리한다."""
    c = c or _cfg()
    n = (_to_date(d) - _to_date(c["anchor"])).days // int(c["block_days"])
    return n % len(c["pattern"])


def of(d, c=None):
    """하루치 근무 — 주간조·야간조·쉬는 조."""
    c = c or _cfg()
    day, night = c["pattern"][block_index(d, c)]
    return dict(date=_to_date(d).isoformat(), day=day + "조", night=night + "조",
                off=[t + "조" for t in c["teams"] if t not in (day, night)],
                day_hours=c["day"], night_hours=c["night"])


def teams_on(d, c=None):
    """그날 조별로 무슨 시간대인지 — {'A조': '08:00~20:00', 'B조': '휴무', ...}."""
    c = c or _cfg()
    o = of(d, c)
    r = {}
    for t in c["teams"]:
        nm = t + "조"
        r[nm] = o["day_hours"] if nm == o["day"] else o["night_hours"] if nm == o["night"] else OFF
    return r


def spec():
    """화면이 쓸 근무표 규칙 한 덩어리. 날짜별 계산은 이 규칙으로 화면에서 한다 —
       값을 날짜마다 미리 펼쳐 보내면 달력을 넘길 때마다 서버를 다시 불러야 한다."""
    c = _cfg()
    return dict(anchor=str(c["anchor"])[:10], block_days=int(c["block_days"]),
                pattern=[list(p) for p in c["pattern"]], teams=list(c["teams"]),
                day=c["day"], night=c["night"], off=OFF, name="4조 2교대")


if __name__ == "__main__":
    _c = _cfg()
    d = _to_date(_c["anchor"])
    for i in range(12):
        x = d + datetime.timedelta(days=i)
        o = of(x, _c)
        print(x.isoformat(), ['월', '화', '수', '목', '금', '토', '일'][x.weekday()],
              '주', o["day"], '야', o["night"], '휴', '·'.join(o["off"]))
