# -*- coding: utf-8 -*-
"""plant.py — 6공장 통합 현황(여러 제품을 한 화면에) 자료. 화면 fp-web/plant.html 이 창구 /api/plant 로 받는다.

현장 일일 보고(Daily Report)의 내용을 제품마다 같은 모양으로 낸다.
  · 생산      — 달마다 계획 · 실적 · 배치 수 · 수율(계획/실적) · 원단위, 연 합계
  · 배치 기록 — 배치(라인)마다 원료 투입 · 생산량 · 수율 · 충전량 · 충전 수율 · 원단위
  · 생산·출하 — 날짜마다 생산 · 출하(연간 달력), 재고 = 이월 + 충진 − 출하(kg · 캔)
  · 배치 진행 현황 — 공정(설비)마다 배치 · 시작~종료 · 진행 사항. 설비 태그·구간 값을 아직 못 받으므로 사람이 적는
                     칸이다(일일 보고 '1-2) Batch 진행 현황' 양식 그대로 — 저장소 문서 plant_progress)
  · 폐수·유틸리티 — 날짜마다 계기 값(레벨 · 유량 · 전도도 · pH · 적산 · 전력)

제품 A(CpHf)는 이 서버의 자료에서 세운다 — 배치 이름·충진 날짜는 실적 막대, 월 계획은 대시보드 집계,
원료 투입은 대시보드 원단위와 같은 식(app_server `_bunit`)이라 CpHf 대시보드의 생산량·원단위와 같은 값이 된다.
수율 = 생산량(제품B 재생품까지 다 포함) ÷ 이론 생산량(원료를 넣은 배치의 HfCl4 투입에서) — 현장 규칙이다.
재생품은 원료를 새로 넣지 않아 이론 칸이 없고 분자에만 든다(예시 자료는 제품B 가 달마다 1~2번이라 100% 를 넘는 달이 많다).
배치 줄의 수율은 그 배치 하나(생산 ÷ 이론)이고, 재생품 건수·kg 은 따로도 낸다.
나머지 — 제품 B(TMDSO)·C(BDMAMS) 정제품, D~H 재고 품목, 폐수·유틸리티 — 는 예시 값이다.
예시 값은 날짜·배치 번호로 정해진다(다시 불러도 같은 값).
"""
import datetime
import math
import re

WD = "월화수목금토일"


def _sd(n):
    """0~1 사이의 늘 같은 가짜 난수(app_server._sd 와 같은 식) — 같은 씨앗이면 같은 값."""
    x = math.sin(n * 97.13) * 10000.0
    return x - math.floor(x)


def _r(v, n=1):
    return None if v is None else round(float(v), n)


class Cal:
    """달력 — 시간(시작일 0시부터 몇 시간째) ↔ 날짜. CpHf 서버의 달력(align_metrics)을 그대로 받는다.
       화면은 '그 해'만 본다(달력이 두 해에 걸쳐도 일일 보고는 그 해의 성적표다)."""

    def __init__(self, start, ms, labels, cur, now_h):
        self.t0 = datetime.datetime.combine(start, datetime.time())
        self.ms, self.labels, self.cur, self.now = list(ms), list(labels), int(cur), float(now_h)
        self.y0 = (self.cur // 12) * 12
        self.yr = list(range(self.y0, min(self.y0 + 12, len(self.labels))))
        self.cm = self.cur - self.y0                   # 그 해 안에서 지금 달(0 = 1월)
        self.first = self.dt(self.ms[self.y0]).date()  # 그 해 첫날
        self.year = self.first.year
        self.today = self.dt(self.now).date()

    def dt(self, h):
        return self.t0 + datetime.timedelta(hours=h)

    def mon(self, h):
        """그 시각이 든 달 — 그 해 안의 번호(0 = 1월). 해 밖이면 None"""
        for m in self.yr:
            if self.ms[m] <= h < self.ms[m + 1]:
                return m - self.y0
        return None

    def ndays(self, mi):
        m = self.y0 + mi
        return int(round((self.ms[m + 1] - self.ms[m]) / 24.0))

    def fmt(self, h):
        d = self.dt(h)
        return "%d/%d(%s) %02d:%02d" % (d.month, d.day, WD[d.weekday()], d.hour, d.minute)

    def lab(self, mi):
        return self.labels[self.y0 + mi]


def _num(name):
    m = re.search(r"#\s*(\d+)", str(name))
    return int(m.group(1)) if m else 7


# ── 달 집계 · 연 합계 · 날짜별 생산 — 제품 셋이 같은 식을 쓴다 ─────────────────
def _agg(rows, keys):
    """배치 줄 묶음의 합계. 수율 = 생산 합(제품B 재생품 포함) ÷ 이론 합(원료를 넣은 배치 — 정제품은 CRUDE) —
       현장 규칙: 수율은 제품B 까지 다 포함(재생품은 원료를 새로 넣지 않아 이론 칸이 없고 분자에만 든다). 충전 수율도 같은 자.
       재생품은 건수·kg 을 따로도 낸다. 원단위 = 원료 합 ÷ 원료를 넣은 배치의 생산 합(재생품은 원료가 없어 뺀다)."""
    syn = [r for r in rows if not r["rework"]]
    th, sp = sum(r["theory"] for r in syn), sum(r["prod"] for r in syn)
    prod, fill = sum(r["prod"] for r in rows), sum(r["fill"] for r in rows)
    return dict(prod=_r(prod), fill=_r(fill),
                rework_kg=_r(sum(r["prod"] for r in rows if r["rework"])),
                batches=len({r["no"] for r in rows}), rework=len({r["no"] for r in rows if r["rework"]}),
                inp={k: _r(sum(r["inp"].get(k, 0.0) for r in syn)) for k in keys}, theory=_r(th),
                yld=_r(100.0 * prod / th) if th > 0 and prod > 0 else None,
                fill_yld=_r(100.0 * fill / th) if th > 0 and fill > 0 else None,
                units={k: round(sum(r["inp"].get(k, 0.0) for r in syn) / sp, 3) for k in keys} if sp > 0 else {})


def _months(cal, rows, plan, yld_plan, keys, ships):
    """달마다 계획·실적(_agg). 지나지 않은 달은 계획만."""
    out = []
    for mi in range(len(cal.yr)):
        past = mi <= cal.cm
        x = dict(m=mi, label=cal.lab(mi), plan=_r(plan[mi], 0), past=past, yld_plan=yld_plan, ship=None, ach=None)
        if past:
            x.update(_agg([r for r in rows if r["m"] == mi], keys))
            x["ship"] = _r(ships[mi])
            x["ach"] = _r(100.0 * x["prod"] / plan[mi]) if plan[mi] else None
        out.append(x)
    return out


def _year(cal, rows, months, keys, yld_plan):
    plan = sum(x["plan"] or 0 for x in months)
    x = _agg(rows, keys)
    x.update(plan=_r(plan, 0), plan_ytd=_r(sum(x2["plan"] or 0 for x2 in months if x2["past"]), 0),
             ship=_r(sum(x2["ship"] or 0 for x2 in months)), ach=_r(100.0 * x["prod"] / plan) if plan else None,
             yld_plan=yld_plan)
    return x


def _ship_plan(cal, rows, carry, can_kg, ratio, seed):
    """출하(예시) — 평일에 가끔, 캔 단위로. 길게 보면 충진량의 ratio 만큼 나가고, 재고가 목표(이월과 한 달 충진량 중
       큰 쪽) 근처에 머물게 많이 쌓이면 더, 적으면 덜 내보낸다. 한 캔은 남긴다. 돌려주는 것: {날짜: (kg, 캔)}"""
    fills = {}
    for r in rows:
        fills[r["date"]] = fills.get(r["date"], 0.0) + r["fill"]
    days = (cal.today - cal.first).days + 1
    rate = sum(fills.values()) / max(1, days)                 # 하루 평균 충진(kg)
    target = max(float(carry), rate * 30.0, can_kg * 2)       # 머물 재고
    p = 0.42                                                  # 평일 하루에 출하가 있을 가능성
    per = max(can_kg, ratio * rate * 7.0 / 5.0 / p)           # 한 번에 나가는 평균 kg
    stock, out = float(carry), {}
    for i in range(days):
        d = cal.first + datetime.timedelta(days=i)
        ds = d.isoformat()
        stock += fills.get(ds, 0.0)
        if d >= cal.today or d.weekday() >= 5 or _sd(seed * 7 + i) > p:
            continue
        k = max(0.3, min(1.6, stock / target))
        cans = max(1, int(round(per / can_kg * (0.45 + 1.1 * _sd(seed * 13 + i)) * k)))
        cans = min(cans, int((stock - can_kg) // can_kg))     # 한 캔은 남긴다
        if cans <= 0:
            continue
        kg = cans * can_kg
        stock -= kg
        out[ds] = (kg, cans)
    return out


def _days(cal, rows, ships):
    """달마다 날짜별 [생산, 출하] — 연간 달력(현장 '26년 생산 실적' 표)의 칸."""
    prod = {}
    for r in rows:
        prod[r["date"]] = prod.get(r["date"], 0.0) + r["prod"]
    out = []
    for mi in range(len(cal.yr)):
        row = []
        m0 = cal.dt(cal.ms[cal.y0 + mi]).date()
        for di in range(cal.ndays(mi)):
            ds = (m0 + datetime.timedelta(days=di)).isoformat()
            s = ships.get(ds)
            row.append([_r(prod.get(ds)) if ds in prod else None, s[0] if s else None])
        out.append(row)
    return out


def _stock(carry, rows, ships, can_kg):
    fill = sum(r["fill"] for r in rows)
    ship = sum(v[0] for v in ships.values())
    carry_can, fill_can, ship_can = int(round(carry / can_kg)), int(round(fill / can_kg)), sum(v[1] for v in ships.values())
    return dict(can_kg=can_kg, carry=_r(carry), carry_can=carry_can, fill=_r(fill), fill_can=fill_can,
                ship=_r(ship), ship_can=ship_can, now=_r(carry + fill - ship), now_can=carry_can + fill_can - ship_can)


def _ship_by_month(cal, ships):
    out = [0.0] * len(cal.yr)
    for ds, (kg, _c) in ships.items():
        d = datetime.date.fromisoformat(ds)
        mi = (d.year - cal.year) * 12 + d.month - 1
        if 0 <= mi < len(out):
            out[mi] += kg
    return out


# ── 제품 A — CpHf ────────────────────────────────────────────────────────────
def cphf(ctx, cal):
    """제품 A(CpHf) — CpHf 대시보드 자료에서 배치 기록·달 집계를 세운다(배치·충진일·계획은 그 서버의 값)."""
    raw, bkg, hf = ctx["raw"], float(ctx["bkg"]), ctx["hf_key"]
    sd, theory = ctx.get("sd") or _sd, ctx["theory"]
    keys = list(raw.keys())
    base = {k: raw[k] / bkg for k in keys}                    # 계획 원단위(제품 1kg 당 원료 kg)
    y_end = cal.ms[cal.yr[-1] + 1]
    fills = sorted((b for b in ctx["blocks"] if b.get("lane") == "FILL" and b["end"] < cal.now
                    and cal.ms[cal.y0] <= b["end"] < y_end), key=lambda b: b["end"])
    rows = []
    for b in fills:
        nm, num = str(b["batch"]), _num(b["batch"])
        rework = b.get("kind") == "B" or nm.startswith("제품B")
        kg = float(b.get("kg") or (ctx["yb"] if rework else bkg))
        mi, date = cal.mon(b["end"]), cal.dt(b["end"]).date().isoformat()
        if rework:                                            # 재처리 — 원료를 새로 넣지 않는다(이론 칸 없음)
            fill = round(kg - (0.6 + sd(num * 17 + 5) * 1.2), 1)
            rows.append(dict(id=nm, no=nm, line="", m=mi, date=date, rework=True, inp={}, prod=round(kg, 1),
                             theory=None, yld=None, fill=fill, fill_yld=None, units={}))
            continue
        # 배치 전체 투입 = 대시보드 배치별 원단위(같은 씨앗) × 산출량 — CpHf 화면의 원단위 그래프와 같은 값
        tot = {k: base[k] * (1 + (sd(num * 5 + i + 1) - 0.5) * 0.10) * kg for i, k in enumerate(keys)}
        split = re.match(r"^\d\d#\d+$", nm) is not None       # 번호만 있는 이름이면 A·B 라인 두 줄(현장 표가 라인마다 한 줄)
        lines = ("A", "B") if split else ("",)
        for li, ln in enumerate(lines):
            if split:
                sh = {k: 0.5 + (sd(num * 13 + i) - 0.5) * 0.03 for i, k in enumerate(keys)}
                if ln == "B":
                    sh = {k: 1.0 - v for k, v in sh.items()}
            else:
                sh = {k: 1.0 for k in keys}
            inp = {k: round(tot[k] * sh[k], 1) for k in keys}
            prod = round(kg / len(lines), 1)
            th = theory(inp[hf])
            fill = round(prod - (0.3 + sd(num * 17 + li) * 0.9), 1)
            rows.append(dict(id=nm + ln, no=nm, line=ln, m=mi, date=date, rework=False, inp=inp, prod=prod,
                             theory=round(th, 1), yld=_r(100.0 * prod / th), fill=fill, fill_yld=_r(100.0 * fill / th),
                             units={k: round(inp[k] / prod, 3) for k in keys}))
    ps = (ctx["dash"] or {}).get("prod_series") or []
    plan = [float((ps[m] or {}).get("plan") or 0) if m < len(ps) else 0.0 for m in cal.yr]
    ypl = float((ctx["dash"] or {}).get("yield_target") or 0) or None
    can_kg = 20.0
    carry = float(ctx.get("carry_a") or 0)
    ships = _ship_plan(cal, rows, carry, can_kg, 0.93, 31)
    months = _months(cal, rows, plan, ypl, keys, _ship_by_month(cal, ships))
    return dict(code="A", name="CpHf", kind="synth", src="cphf", can_kg=can_kg,
                mats=[dict(k=k, plan=round(base[k], 3)) for k in keys], hf=hf,
                rows=rows, months=months, year=_year(cal, rows, months, keys, ypl),
                days=_days(cal, rows, ships), stock=_stock(carry, rows, ships, can_kg))


# ── 제품 B·C — 정제품(크루드 → 증류 → 충진) · 예시 ─────────────────────────────
#   그 해 첫날 + first 일에 첫 배치, 그 뒤 every 일 간격(번호로 흔든다). 시작에서 충진 끝까지 hours.
PURIFY = [
    dict(code="B", name="TMDSO", can_kg=13.5, every=12.0, first=6.5, hours=68.0, crude=(70.0, 6.0), yld=(64.5, 3.5),
         plan=112.0, yld_plan=64.0, carry=27.0, seed=101),
    dict(code="C", name="BDMAMS", can_kg=14.3, every=13.0, first=9.0, hours=104.0, crude=(66.0, 5.0), yld=(62.0, 4.0),
         plan=96.0, yld_plan=64.0, carry=0.0, seed=211),
]


def _purify_sched(cal, p):
    """배치 일정(예시) — 번호는 그 해 1번부터, 충진이 끝난 시각이 생산일이다."""
    out, t, n = [], cal.ms[cal.y0] + p["first"] * 24.0, 0
    y_end = cal.ms[cal.yr[-1] + 1]
    while t < y_end:
        n += 1
        end = t + p["hours"] * (1 + (_sd(p["seed"] * 7 + n) - 0.5) * 0.12)
        crude = round(p["crude"][0] + (_sd(p["seed"] * 3 + n) - 0.5) * 2 * p["crude"][1], 1)
        yld = p["yld"][0] + (_sd(p["seed"] * 5 + n) - 0.5) * 2 * p["yld"][1]
        out.append(dict(no="%02d#%d" % (cal.year % 100, n), n=n, start=t, end=end, crude=crude,
                        prod=round(crude * yld / 100.0, 1)))
        t += p["every"] * 24.0 * (1 + (_sd(p["seed"] + n) - 0.5) * 0.25)
    return out


def purify(cal, p):
    rows = []
    for bt in _purify_sched(cal, p):
        if bt["end"] >= cal.now:
            continue
        fill = round(bt["prod"] - (0.2 + 0.4 * _sd(p["seed"] * 17 + bt["n"])), 1)
        rows.append(dict(id=bt["no"], no=bt["no"], line="", m=cal.mon(bt["end"]), date=cal.dt(bt["end"]).date().isoformat(),
                         rework=False, inp={"CRUDE": bt["crude"]}, prod=bt["prod"], theory=bt["crude"],
                         yld=_r(100.0 * bt["prod"] / bt["crude"]), fill=fill, fill_yld=_r(100.0 * fill / bt["crude"]),
                         units={"CRUDE": round(bt["crude"] / bt["prod"], 3)}))
    plan = [p["plan"]] * len(cal.yr)
    ships = _ship_plan(cal, rows, p["carry"], p["can_kg"], 0.72, p["seed"])
    months = _months(cal, rows, plan, p["yld_plan"], ["CRUDE"], _ship_by_month(cal, ships))
    return dict(code=p["code"], name=p["name"], kind="purify", src="demo", can_kg=p["can_kg"],
                mats=[dict(k="CRUDE", plan=round(100.0 / p["yld_plan"], 3))], hf="CRUDE",
                rows=rows, months=months, year=_year(cal, rows, months, ["CRUDE"], p["yld_plan"]),
                days=_days(cal, rows, ships), stock=_stock(p["carry"], rows, ships, p["can_kg"]))


# ── 배치 진행 현황 — 사람이 적는 칸(일일 보고 '1-2) Batch 진행 현황' 양식) ─────────────
#   제품마다 줄(보고서의 한 줄) → 칸 = (열쇠, 공정 이름, 설비 태그). CpHf 는 1라인 줄 + 2라인 합성 줄.
#   칸마다 배치 · 시작~종료 · 진행 사항을 적는다. 설비 태그·구간 값을 받게 되면 이 칸을 자동으로 채운다.
PROGRESS_DOC = "plant_progress"
PROGRESS = [
    dict(code="A", rows=[
        [("L1_R1", "1Line LiDMA, TDMAHf Reaction", "R-H021A"), ("L1_R2", "1Line CpHf Reaction", "R-H041A"),
         ("FILTER", "Filtering", "F-H031"), ("EVAP", "Evaporation", "T-H051"), ("PRE", "Pre. Distillation", "T-H056"),
         ("D1", "1st Distillation", "T-H061"), ("D2", "2nd Distillation", "T-H071"), ("D3", "3rd Distillation", "T-H081"),
         ("FILL", "Filling", "")],
        [("L2_R1", "2Line LiDMA, TDMAHf Reaction", "R-H021B"), ("L2_R2", "2Line CpHf Reaction", "R-H041B")]]),
    dict(code="B", rows=[[("D", "Distillation", "T-1050A"), ("FILL", "Filling", "T-1020")]]),
    dict(code="C", rows=[[("D1", "1st Distillation", "T-1060"), ("D2", "2nd Distillation", "T-1070"),
                          ("FILL", "Filling", "T-1082")]]),
]
PROGRESS_FIELDS = {"batch": 24, "time": 40, "note": 200}   # 칸 이름 → 최대 글자 수


def progress_keys():
    return {"%s|%s" % (p["code"], k) for p in PROGRESS for row in p["rows"] for k, _n, _t in row}


def progress_view(saved):
    """화면이 그릴 양식(제품 → 줄 → 칸)과 적힌 값 · 마지막 저장 시각"""
    saved = saved if isinstance(saved, dict) else {}
    cells = saved.get("cells") if isinstance(saved.get("cells"), dict) else {}
    keys = progress_keys()
    return dict(steps=[dict(code=p["code"], rows=[[dict(key="%s|%s" % (p["code"], k), name=n, tag=t) for k, n, t in row]
                                                  for row in p["rows"]]) for p in PROGRESS],
                cells={k: v for k, v in cells.items() if k in keys and isinstance(v, dict)}, at=saved.get("at"))


def progress_merge(saved, incoming, shown=None):
    """받은 칸(바뀐 칸만 — {열쇠: {batch, time, note}})을 저장된 것에 합친다. 모르는 열쇠·모르는 칸은 버리고 길이를 자른다.
       shown = 마스킹이 켜져 있을 때 저장값을 화면이 본 모양으로 바꾸는 함수 — 받은 값이 그 모양과 같으면 원래 값을 둔다
       (가린 글을 그대로 다시 저장하면 원래 이름이 지워진다). 빈 칸은 지운다."""
    saved = dict(saved) if isinstance(saved, dict) else {}
    cells = dict(saved.get("cells") or {})
    keys = progress_keys()
    for k, v in (incoming or {}).items():
        if k not in keys or not isinstance(v, dict):
            continue
        cur = dict(cells.get(k) or {})
        for f, mx in PROGRESS_FIELDS.items():
            if f not in v:
                continue
            new = str(v.get(f) or "").strip()[:mx]
            old = str(cur.get(f) or "")
            if shown and old and new == shown(old):
                continue
            if new:
                cur[f] = new
            else:
                cur.pop(f, None)
        if cur:
            cells[k] = cur
        else:
            cells.pop(k, None)
    saved["cells"] = cells
    return saved


# ── 제품 D~H — 재고만 보는 품목 · 예시(캔 단위 · 올해 누적) ─────────────────────
STOCK_ONLY = [
    dict(code="D", can_kg=100.0, carry=1, fill=10, ship=9),
    dict(code="E", can_kg=100.0, carry=3, fill=7, ship=5),
    dict(code="F", can_kg=100.0, carry=0, fill=0, ship=0),
    dict(code="G", can_kg=18.0, carry=26, fill=163, ship=124),
    dict(code="H", can_kg=18.0, carry=0, fill=0, ship=0),
]


def stock_only(p):
    c = p["can_kg"]
    now = p["carry"] + p["fill"] - p["ship"]
    return dict(code=p["code"], name="", kind="stock", src="demo", can_kg=c,
                stock=dict(can_kg=c, carry=p["carry"] * c, carry_can=p["carry"], fill=p["fill"] * c, fill_can=p["fill"],
                           ship=p["ship"] * c, ship_can=p["ship"], now=now * c, now_can=now))


# ── 폐수 · 유틸리티 · 예시 ───────────────────────────────────────────────────
#   카드 하나 = 묶음 하나. vals = 큰 숫자로 적을 값, chart = 그래프 계열(right = 오른쪽 축, stack = 쌓은 막대).
#   단위는 현장 표에 적힌 것만(%, kg, ton, kWh, MWh)과 물성 단위(µS/cm, MΩ·cm) — 표에 없는 유량·적산 단위는 비운다.
#   주의선: hi = 넘으면 주의, lo = 밑돌면 주의.
UTIL_ITEMS = {
    "ws311_pct": dict(name="T-H311 레벨", unit="%", tag="T-H311", inst="LIH311", hi=70),
    "ws311_kg": dict(name="T-H311 양", unit="kg", tag="T-H311", inst="LIH311"),
    "ws312_pct": dict(name="T-H312 레벨", unit="%", tag="T-H312", inst="LIH312", hi=80),
    "ww392_pct": dict(name="Z-H392 레벨", unit="%", tag="Z-H392", inst="LIH392", hi=60),
    "ww392_ton": dict(name="Z-H392 양", unit="ton", tag="Z-H392", inst="LIH392"),
    "ww393_pct": dict(name="Z-H393 레벨", unit="%", tag="Z-H393", inst="LIH393", hi=60),
    "ww393_ton": dict(name="Z-H393 양", unit="ton", tag="Z-H393", inst="LIH393"),
    "cat_air": dict(name="풍량", unit="", tag="촉매산화탑", inst="FTH2210", lo=1950),
    "di_lvl": dict(name="T-H321 레벨", unit="%", tag="T-H321", inst="LTH3201", lo=45),
    "di_flow": dict(name="유량", unit="", tag="T-H321", inst="FIQ-H3201"),
    "di_cond": dict(name="전도도", unit="µS/cm", tag="T-H321", inst="CIAH3201", hi=2.0),
    "di_res": dict(name="비저항", unit="MΩ·cm", tag="T-H321", inst="CIAH3202", lo=17.8),
    "cw_bd": dict(name="Blow down", unit="", tag="C.W", inst="FIH341"),
    "cw_use": dict(name="Blow down 일량", unit="", tag="C.W", inst="FIH341"),
    "cw_sum": dict(name="Blow down 적산", unit="", tag="C.W", inst="FIH341", counter=True),
    "sc_lvl": dict(name="T-H211 레벨", unit="%", tag="T-H211", inst="LIH211", lo=30),
    "sc_use": dict(name="적산 일량", unit="", tag="T-H211", inst="FTH2128"),
    "sc_sum": dict(name="적산", unit="", tag="T-H211", inst="FTH2128", counter=True),
    "sc_ph1": dict(name="S-H211 pH", unit="", tag="S-H211", inst="PHH2115", lo=2.5, hi=4.5),
    "sc_ph2": dict(name="S-H212 pH", unit="", tag="S-H212", inst="PHH2125", lo=11.0),
    "bo1_use": dict(name="B-H213 일량", unit="", tag="B-H213", inst="FIQH2171"),
    "bo1_sum": dict(name="B-H213 적산", unit="", tag="B-H213", inst="FIQH2171", counter=True),
    "bo2_use": dict(name="T-H213 일량", unit="", tag="T-H213", inst="FIQH2172"),
    "bo2_sum": dict(name="T-H213 적산", unit="", tag="T-H213", inst="FIQH2172", counter=True),
    "lbr": dict(name="L-Br T-H351", unit="%", tag="T-H351", inst="LIH351", lo=15),
    "nbr": dict(name="N-Br T-H361", unit="%", tag="T-H361", inst="LTIH362", lo=25),
    "e_cat": dict(name="촉매산화탑", unit="kWh"),
    "e_dma": dict(name="DMA INICIATOR", unit="kWh"),
    "e_etc": dict(name="기타", unit="kWh"),
    "e_hap": dict(name="행복동", unit="kWh"),
    "e_p3": dict(name="3공장", unit="kWh"),
    "m_cat": dict(name="촉매산화탑 적산", unit="", counter=True),
    "m_dma": dict(name="DMA INICIATOR 적산", unit="", counter=True),
    "m_hap": dict(name="행복동 ACB-102", unit="MWh", counter=True),
    "m_p3": dict(name="3공장 ACB-201", unit="MWh", counter=True),
}
UTIL_GROUPS = [
    dict(key="ws", name="폐용제", tags="T-H311 · T-H312", vals=["ws311_kg", "ws311_pct", "ws312_pct"], chart=["ws311_pct", "ws312_pct"]),
    dict(key="ww", name="폐수 PIT", tags="Z-H392 · Z-H393", vals=["ww392_ton", "ww393_ton", "ww393_pct"], chart=["ww392_pct", "ww393_pct"]),
    dict(key="di", name="순수(D.I Water)", tags="T-H321", vals=["di_lvl", "di_flow", "di_cond", "di_res"], chart=["di_cond", "di_res"], right=["di_res"]),
    dict(key="sc", name="황산 스크러버", tags="T-H211 · S-H211 · S-H212", vals=["sc_lvl", "sc_ph1", "sc_ph2"], chart=["sc_ph1", "sc_ph2"], right=["sc_ph2"]),
    dict(key="cw", name="냉각수(C.W)", tags="FIH341", vals=["cw_bd", "cw_use"], chart=["cw_use"], bars=True, month_sum=["cw_sum"]),
    dict(key="cat", name="촉매산화탑", tags="FTH2210", vals=["cat_air", "e_cat"], chart=["cat_air"]),
    dict(key="bo", name="보일러", tags="B-H213 · T-H213", vals=["bo1_use", "bo2_use"], chart=["bo1_use", "bo2_use"], right=["bo2_use"], month_sum=["bo1_sum", "bo2_sum"]),
    dict(key="br", name="L-Br · N-Br", tags="T-H351 · T-H361", vals=["lbr", "nbr"], chart=["lbr", "nbr"]),
    dict(key="el", name="전력", tags="kWh", vals=["e_total"], chart=["e_cat", "e_dma", "e_etc", "e_hap", "e_p3"], bars=True, stack=True),
]
UTIL_ITEMS["e_total"] = dict(name="일 합계", unit="kWh")
# 일별 표(현장 표의 열 순서) — 머리 두 줄: 묶음 · 항목
UTIL_TABLE = [
    ("폐용제", ["ws311_pct", "ws311_kg", "ws312_pct"]),
    ("폐수 PIT", ["ww392_pct", "ww392_ton", "ww393_pct", "ww393_ton"]),
    ("촉매산화탑", ["cat_air"]),
    ("순수", ["di_lvl", "di_flow", "di_cond", "di_res"]),
    ("냉각수", ["cw_bd", "cw_sum"]),
    ("황산 스크러버", ["sc_lvl", "sc_sum", "sc_ph1", "sc_ph2"]),
    ("보일러", ["bo1_sum", "bo2_sum"]),
    ("L-Br · N-Br", ["lbr", "nbr"]),
    ("일일 전기 사용량 kWh", ["e_cat", "e_dma", "e_etc", "e_hap", "e_p3"]),
    ("적산 전력량계", ["m_cat", "m_dma", "m_hap", "m_p3"]),
]
COUNTERS = [k for k, v in UTIL_ITEMS.items() if v.get("counter")]


def util(cal):
    """날짜마다 계기 값(예시) — 그 해 첫날부터 어제까지(오늘 칸은 하루가 끝나야 찬다).
       레벨은 차오르다 비우고, 적산은 쌓이기만 한다. 일량 = 적산의 하루 차이."""
    n = (cal.today - cal.first).days
    ws311, ws312, ww392, ww393, sc_lvl = 520.0, 31.0, 0.4, 28.0, 52.0
    cnt = dict(cw_sum=3610.4, sc_sum=27240.6, bo1_sum=74210.0, bo2_sum=452.38,
               m_cat=38120.6, m_dma=13990.2, m_hap=6120.0, m_p3=12290.0)
    prev = {"0": dict(cnt)}                                   # 달마다 전월 말 적산(그 달 사용량 = 지금 − 전월 말)
    rows = []
    for i in range(n):
        d = cal.first + datetime.timedelta(days=i)
        s = lambda j: _sd(i * 31 + j)
        wk = d.weekday() >= 5
        if d.day == 1 and i:
            prev[str(d.month - 1)] = dict(cnt)
        # 폐용제 — 하루 30~70kg 들어오고, 70% 를 넘기면 수거(2% 남김) · T-H312 는 하루 1~2%, 82% 넘으면 비움
        ws311 = 52.0 if ws311 > 0.70 * 2600 else ws311 + 30 + 40 * s(1)
        ws312 = 1.5 if ws312 > 82 else ws312 + 0.8 + 1.0 * s(2)
        # 폐수 PIT — Z-H392 는 거의 빈 채(가끔 5%), Z-H393 은 하루 2~3% 차고 55% 넘으면 퍼낸다
        ww392 = 5.0 if s(3) > 0.95 else 0.3 + 0.3 * s(4)
        ww393 = 24.0 + 4 * s(5) if ww393 > 55 else ww393 + 1.8 + 1.4 * s(6)
        sc_lvl = 60.0 if sc_lvl < 31 else sc_lvl - 0.15 - 0.2 * s(7)
        r = dict(date=d.isoformat(), m=d.month - 1)
        r["ws311_pct"] = round(ws311 / 26.0, 1)
        r["ws311_kg"] = round(r["ws311_pct"] * 26.0, 1)     # 양 = 레벨 × 26(2,600kg 탱크) — 엑셀 표도 같은 식
        r["ws312_pct"] = round(ws312, 1)
        r["ww392_pct"] = round(ww392, 1)
        r["ww392_ton"] = round(r["ww392_pct"] * 0.46, 3)    # 46 ton PIT
        r["ww393_pct"] = round(ww393, 1)
        r["ww393_ton"] = round(r["ww393_pct"] * 0.5, 2)     # 50 ton PIT
        r["cat_air"] = round(2085 + 44 * (s(8) - 0.5))
        r["di_lvl"] = round(65 + 18 * (s(9) - 0.5), 1)
        r["di_flow"] = round(1.3 + 0.3 * (s(10) - 0.5), 1)
        r["di_cond"] = round(1.35 + 0.9 * (s(11) - 0.5) + (0.8 if s(12) > 0.97 else 0), 1)
        r["di_res"] = round(18.15 + 0.12 * (s(13) - 0.5), 1)
        bd = 0.150 + 0.013 * s(14)
        r["cw_bd"] = round(bd, 3)
        cnt["cw_sum"] += bd * 24
        sc_add = 0.0 if s(15) < 0.6 else 5 + 110 * s(16)
        cnt["sc_sum"] += sc_add
        r["sc_lvl"] = round(sc_lvl, 1)
        r["sc_ph1"] = round(3.5 + 1.0 * (s(17) - 0.5), 1)
        r["sc_ph2"] = round(11.85 + 0.4 * (s(18) - 0.5), 1)
        b1, b2 = (230 if wk else 300) + 50 * s(19), 0.5 + 0.15 * s(20)
        cnt["bo1_sum"] += b1
        cnt["bo2_sum"] += b2
        r["lbr"] = round(25.5 + 4.6 * (s(21) - 0.5), 1)
        r["nbr"] = round(37.8 + 1.4 * (s(22) - 0.5), 1)
        e = dict(e_cat=1250 + 420 * s(23), e_dma=140 + 70 * s(24),
                 e_etc=(8200 if wk else 9400) + 1400 * (s(25) - 0.5) + (2900 if s(26) > 0.96 else 0),
                 e_hap=4000.0 if wk else 5000.0,
                 e_p3=9000.0 if wk else (14000.0 if s(27) > 0.9 else 11000.0 + 1000 * round(s(28))))
        for k, v in e.items():
            r[k] = round(v, 1)
        r["e_total"] = round(sum(e.values()), 1)
        cnt["m_cat"] += e["e_cat"] / 30.0
        cnt["m_dma"] += e["e_dma"] / 15.0
        cnt["m_hap"] += e["e_hap"] / 1000.0
        cnt["m_p3"] += e["e_p3"] / 1000.0
        r["cw_use"], r["sc_use"], r["bo1_use"], r["bo2_use"] = round(bd * 24, 2), round(sc_add, 1), round(b1, 1), round(b2, 3)
        for k in COUNTERS:
            r[k] = round(cnt[k], 3 if k in ("bo2_sum", "m_cat", "m_dma") else 1)   # 전력 적산은 차이 × 배수가 일 사용량이라 세 자리
        rows.append(r)
    for mi in range(len(cal.yr)):                             # 아직 안 온 달의 전월 말 = 마지막 값
        prev.setdefault(str(mi), dict(cnt))
    return dict(items=UTIL_ITEMS, groups=UTIL_GROUPS, table=[dict(name=a, keys=b) for a, b in UTIL_TABLE],
                rows=rows, prev={k: {kk: round(vv, 3) for kk, vv in v.items()} for k, v in prev.items()})


def build(ctx):
    """6공장 통합 현황 한 벌. ctx = CpHf 서버가 넘기는 달력·실적 막대·대시보드 집계·원료 표(app_server.plant_view)."""
    cal = Cal(ctx["start"], ctx["ms"], ctx["labels"], ctx["cur"], ctx["today_h"])
    prods = [cphf(ctx, cal)] + [purify(cal, p) for p in PURIFY] + [stock_only(p) for p in STOCK_ONLY]
    now = cal.dt(cal.now)
    return dict(asof="%s %02d:%02d" % (now.date().isoformat(), now.hour, now.minute), today=cal.today.isoformat(),
                today_s="%d/%d(%s)" % (now.month, now.day, WD[now.weekday()]),
                year=cal.year, cur=cal.cm, months=[cal.lab(mi) for mi in range(len(cal.yr))],
                ndays=[cal.ndays(mi) for mi in range(len(cal.yr))], first_wd=[cal.dt(cal.ms[m]).weekday() for m in cal.yr],
                real=bool(ctx.get("real")), products=prods, util=util(cal),
                progress=progress_view(ctx.get("progress")))
