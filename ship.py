# -*- coding: utf-8 -*-
"""출하 탭 — 제품을 담은 캔(Canister) 한 개가 한 줄인 엑셀을 읽어 대시보드 형식으로 바꾼다.

현장의 출하 엑셀(2026-10-27 양식): 시트가 제품마다 있고(처음에는 'CpHf(합성)' 하나만), 한 줄이 캔 하나 —
  실제 Batch(#33) · 가상 Batch · 가상 Lot No · Canister No. · 실제 충전량(20.10kg) · Leak Rate(6.8×10^(-10) mbar·ℓ/sec) ·
  Canister Particle · Canister Moisture · Canister 무게 · 충전량 · 충진 후 총무게 · 제조일 · 분석일 · 충진일 · 만료일(9개월) ·
  출하일 · 출하처 · 비고 · Packing · 유효기간 잔여일.
가상 Batch 는 보지 않는다(현장). 유효기간 잔여일은 엑셀 수식이라 여기서 다시 센다.

이 파일이 하는 일 — 전부 **읽기**다(엑셀에는 아무것도 쓰지 않는다):
  ① 통합문서에서 시트를 고른다(`pick_sheet` — 이름에 'CpHf' 가 든 것, 설정에 적은 이름이 먼저)
  ② 머리 줄을 찾는다(`find_header` — 'Canister' 와 '충진일' 이 함께 있는 줄 · 위에 제목 줄이 몇 줄 있어도 된다)
  ③ 머리 글자로 칸을 잇는다(`map_columns` — 괄호 안의 규격(Spec …)은 떼고 견준다 · 설정의 열 대응이 이긴다)
  ④ 줄을 읽는다(`parse_rows` — 'kg' 꼬리·'6.8×10^(-10)' 꼴 숫자·날짜를 푼다 · 캔 번호가 '1' 뿐이고 충진 기록이 없는 줄은
     아직 충진 전의 자리라 건너뛰고 센다)
  ⑤ 배치 이름을 대시보드 이름으로(`resolve_batch` — '#33' 은 충진일 전에 3차정제를 마친 같은 번호의 배치 · 없으면 그 해 접두)
  ⑥ 상태·잔여일·규격 판정·배치별·월별·날짜별 합(`summarize`)
openpyxl 은 반입본에 동봉한다(사내망엔 pip 이 없다 — simpy 와 같은 길).
"""
import datetime as _dt
import io
import re

# 칸 이름 → 머리 글자 후보(앞뒤 공백·줄바꿈을 떼고 소문자로, 괄호 앞까지만 견준다). **순서가 곧 우선순위** — '실제 충전량'이
#   '충전량' 보다 앞에 있어야 '실제충전량' 열을 '충전량' 이 먼저 집어 가지 않는다.
FIELDS = [
    ("batch", ("실제batch", "실제배치", "batch", "배치")),
    ("vbatch", ("가상batch", "가상배치")),
    ("lot", ("가상lotno", "lotno", "lot")),
    ("can", ("canisterno", "canister", "canno", "캔번호", "캔no")),
    ("kg", ("실제충전량", "실제충진량")),
    ("leak", ("leakrate", "leak")),
    ("particle", ("canisterparticle", "particle")),
    ("moisture", ("canistermoisture", "moisture")),
    ("tare", ("canister무게", "캔무게", "공캔무게")),
    ("gross", ("충진후총무게", "충전후총무게", "총무게")),
    ("kg_nom", ("충전량", "충진량")),
    ("made", ("제조일",)),
    ("analyzed", ("분석일",)),
    ("filled", ("충진일", "충전일")),
    ("expiry", ("만료일",)),
    ("shipped", ("출하일",)),
    ("dest", ("출하처",)),
    ("returned", ("회수일", "반납일", "회수", "반입일")),      # 고객사에서 캔이 돌아온 날 — 지금 엑셀에는 없고, 칸을 더하면 읽힌다
    ("note", ("비고",)),
    ("packed", ("packing", "포장일")),
    ("remain", ("유효기간잔여일", "잔여일")),
]
FIELD_KR = {"batch": "실제 Batch", "vbatch": "가상 Batch", "lot": "Lot No", "can": "Canister No.", "kg": "실제 충전량", "leak": "Leak Rate",
            "particle": "Particle", "moisture": "Moisture", "tare": "Canister 무게", "gross": "충진 후 총무게", "kg_nom": "충전량",
            "made": "제조일", "analyzed": "분석일", "filled": "충진일", "expiry": "만료일", "shipped": "출하일", "dest": "출하처",
            "returned": "회수일", "note": "비고", "packed": "Packing", "remain": "잔여일(엑셀)"}
NEED = ("can", "batch")                    # 이 둘이 없으면 읽을 수 없다
DEFAULT_CFG = dict(sheet="CpHf(합성)", shelf_months=9, warn_days=60, path="", cols={},
                   spec=dict(leak=1.0e-9, particle=3, moisture=20))   # 머리에 적힌 규격(Spec) 기본값 — 설정에서 고친다


def _norm(s):
    """머리 글자를 견줄 모양으로 — 소문자, 공백·줄바꿈 없이, 괄호(규격)·'.' 앞까지."""
    t = str(s if s is not None else "").strip().lower()
    t = re.split(r"[\(（]", t, 1)[0]
    return re.sub(r"[\s\.\-_:：]+", "", t)


def _num(v):
    """'20.10kg' · '6.8×10 ^(-10) mbar ℓ/sec' · 7.54 · '1,234' → 수. 못 읽으면 None."""
    if v is None:
        return None
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip().replace(",", "")
    if not s:
        return None
    m = re.match(r"^\s*([+-]?\d+(?:\.\d+)?)\s*[×xX\*]\s*10\s*\^?\s*\(?\s*([+-]?\d+)\s*\)?", s)
    if m:
        return float(m.group(1)) * (10.0 ** int(m.group(2)))
    m = re.match(r"^\s*([+-]?\d+(?:\.\d+)?)(?:[eE]([+-]?\d+))?", s)
    if not m:
        return None
    return float(m.group(1)) * (10.0 ** int(m.group(2)) if m.group(2) else 1.0)


def _date(v):
    """날짜 칸 → 'YYYY-MM-DD'(시각이 있으면 'YYYY-MM-DD HH:MM'). 수식 조각('2026-')·빈 칸은 None."""
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, _dt.datetime):
        return v.strftime("%Y-%m-%d %H:%M") if (v.hour or v.minute) else v.strftime("%Y-%m-%d")
    if isinstance(v, _dt.date):
        return v.isoformat()
    s = str(v).strip()
    m = re.match(r"^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?", s)
    if not m:
        return None
    try:
        d = _dt.date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    except ValueError:
        return None
    return d.isoformat() + (" %02d:%s" % (int(m.group(4)), m.group(5)) if m.group(4) else "")


def day_of(s):
    """'YYYY-MM-DD[ HH:MM]' → date. 아니면 None."""
    try:
        return _dt.date.fromisoformat(str(s)[:10]) if s else None
    except ValueError:
        return None


def _text(v):
    s = str(v if v is not None else "").strip()
    return s if s and s.lower() not in ("none", "nan") else ""


# ── ① 통합문서 ─────────────────────────────────────────────────────────────
def load(data):
    """bytes → openpyxl 통합문서(값만 — 수식은 엑셀이 마지막으로 계산해 둔 값)."""
    import openpyxl
    return openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)


def pick_sheet(names, want=None):
    """설정에 적은 이름 → 이름이 같은 것 → 'cphf' 가 든 것(가상·virtual 글자가 없는 것 먼저) → 첫 시트."""
    if want and want in names:
        return want
    w = _norm(want) if want else ""
    if w:
        for n in names:
            if _norm(n) == w:
                return n
    cands = [n for n in names if "cphf" in _norm(n)]
    for n in cands:
        if "가상" not in n and "virtual" not in n.lower():
            return n
    return cands[0] if cands else (names[0] if names else None)


# ── ② 머리 줄 ──────────────────────────────────────────────────────────────
def find_header(rows, limit=20):
    """앞 몇 줄에서 'canister' 와 '충진일'(또는 '충전량') 이 함께 있는 줄 → (줄 번호(0부터), 머리 글자 목록). 없으면 (None, [])."""
    for i, r in enumerate(rows[:limit]):
        ns = [_norm(c) for c in r]
        if any("canister" in c for c in ns) and any(("충진일" in c or "충전일" in c or "충전량" in c) for c in ns):
            return i, [str(c if c is not None else "").strip() for c in r]
    return None, []


# ── ③ 칸 잇기 ──────────────────────────────────────────────────────────────
def map_columns(headers, over=None):
    """머리 글자 → {칸: 열 번호}. over = 설정의 열 대응 {칸: 머리 글자} 가 먼저다.
       같은 머리 글자는 한 칸에만 간다('충전량' 후보가 이미 '실제 충전량' 이 가져간 열을 또 집지 않게)."""
    ns = [_norm(h) for h in headers]
    used, out = set(), {}
    for f, txt in (over or {}).items():
        t = _norm(txt)
        for i, n in enumerate(ns):
            if t and n == t and i not in used:
                out[f] = i; used.add(i); break
    for f, keys in FIELDS:
        if f in out:
            continue
        for k in keys:
            hit = next((i for i, n in enumerate(ns) if n == k and i not in used), None)
            if hit is None:
                hit = next((i for i, n in enumerate(ns) if n.startswith(k) and i not in used), None)
            if hit is not None:
                out[f] = hit; used.add(hit); break
    return out


_PLACEHOLDER = re.compile(r"^\d{1,3}$")      # 캔 번호 자리의 '1' — 아직 충진 전인 줄(현장 엑셀이 미리 만들어 둔 자리)


# ── ④ 줄 읽기 ──────────────────────────────────────────────────────────────
def parse_rows(rows, hdr, cols):
    """머리 줄 아래를 캔 한 줄씩 사전으로. 돌려주는 것 (줄 목록, 건너뛴 수 {empty, placeholder, nobatch}).
       빈 줄 · 캔 번호 없음 → empty · 캔 번호가 숫자 한두 자리뿐이고 충진·제조·무게가 없음 → placeholder(충진 전 자리) ·
       배치가 없는 줄 → nobatch. 실제 Batch 는 병합 셀이라 아래 줄이 비어 올 수 있어 **위 줄 값을 이어 쓴다**."""
    out, skip = [], dict(empty=0, placeholder=0, nobatch=0)
    g = lambda r, f: (r[cols[f]] if f in cols and cols[f] < len(r) else None)
    last_batch = ""
    for i, r in enumerate(rows[hdr + 1:], start=hdr + 2):      # 엑셀 줄 번호(1부터)
        can = _text(g(r, "can"))
        braw = _text(g(r, "batch"))
        if braw:
            last_batch = braw
        if not can:
            if any(_text(c) for c in r):
                skip["empty"] += 1
            continue
        filled, made, kg = _date(g(r, "filled")), _date(g(r, "made")), _num(g(r, "kg"))
        if _PLACEHOLDER.match(can) and not (filled or made or kg):
            skip["placeholder"] += 1
            continue
        if not last_batch:
            skip["nobatch"] += 1
            continue
        out.append(dict(
            row=i, can=can, batch_raw=last_batch, vbatch=_text(g(r, "vbatch")), lot=_text(g(r, "lot")),
            kg=kg, kg_nom=_num(g(r, "kg_nom")), tare=_num(g(r, "tare")), gross=_num(g(r, "gross")),
            leak=_num(g(r, "leak")), particle=_num(g(r, "particle")), moisture=_num(g(r, "moisture")),
            made=made, analyzed=_date(g(r, "analyzed")), filled=filled, expiry=_date(g(r, "expiry")),
            shipped=_date(g(r, "shipped")), dest=_text(g(r, "dest")), note=_text(g(r, "note")), packed=_date(g(r, "packed")),
            returned=_date(g(r, "returned")),
        ))
    return out, skip


def read(data, sheet=None, over=None):
    """bytes → {sheets, sheet, hdr, headers, cols, rows, skip, error}. 시트를 못 고르거나 머리 줄이 없으면 error 에 까닭."""
    wb = load(data)
    names = list(wb.sheetnames)
    sh = pick_sheet(names, sheet)
    res = dict(sheets=names, sheet=sh, hdr=None, headers=[], cols={}, rows=[], skip={}, error=None)
    if not sh:
        res["error"] = "시트가 없음"
        return res
    ws = wb[sh]
    rows = [list(r) for r in ws.iter_rows(values_only=True)]
    hdr, headers = find_header(rows)
    if hdr is None:
        res["error"] = "머리 줄을 못 찾음 — 'Canister No.' 와 '충진일' 이 있는 줄이 앞 20줄 안에 있어야 함"
        return res
    cols = map_columns(headers, over)
    miss = [FIELD_KR[f] for f in NEED if f not in cols]
    if miss:
        res.update(hdr=hdr, headers=headers, cols=cols, error="칸을 못 찾음 — " + " · ".join(miss))
        return res
    out, skip = parse_rows(rows, hdr, cols)
    res.update(hdr=hdr, headers=headers, cols=cols, rows=out, skip=skip)
    return res


# ── ⑤ 배치 이름 ────────────────────────────────────────────────────────────
_BN = re.compile(r"^\s*(?:(\d{2})\s*)?#?\s*([0-9A-Za-z+]+)\s*$")


def resolve_batch(raw, ref_day, cands, norm=None):
    """엑셀의 '#33' → 대시보드 배치 이름. cands = {번호('33'): [(이름 '26#33', 마지막 기록이 끝난 날짜), …]}.
       해 접두가 적혀 있으면('26#33') 그대로. 없으면 **충진일(없으면 제조일) 전에 기록이 끝난 같은 번호의 배치 중 가장 가까운 것** —
       번호는 해마다 1부터 다시 시작해 '#33' 만으로는 작년 33 과 올해 33 을 못 가르는데, 충진은 그 배치가 3차정제를 마친 뒤다.
       그런 배치가 없으면 충진일(제조일)의 해를 붙인다. 돌려주는 것 (이름, 어떻게 정했나 'exact'|'match'|'year'|'none')."""
    s = str(raw or "").strip()
    m = _BN.match(s)
    if not m:
        return (norm(s) if norm else s.upper()), "none"
    yy, num = m.group(1), m.group(2).upper()
    if yy:
        name = "%s#%s" % (yy, num)
        return (norm(name) if norm else name), "exact"
    best = None
    for name, end in (cands or {}).get(num, []):
        if ref_day and end and end <= ref_day + _dt.timedelta(days=1):
            if best is None or end > best[1]:
                best = (name, end)
    if best:
        return best[0], "match"
    if ref_day:
        return "%02d#%s" % (ref_day.year % 100, num), "year"
    return "#" + num, "none"


# ── ⑥ 상태·합 ──────────────────────────────────────────────────────────────
def add_months(d, n):
    y, m = d.year + (d.month - 1 + n) // 12, (d.month - 1 + n) % 12 + 1
    last = (_dt.date(y + (m == 12), (m % 12) + 1, 1) - _dt.timedelta(days=1)).day
    return _dt.date(y, m, min(d.day, last))


def expiry_of(row, shelf_months):
    """만료일 — 엑셀에 적힌 값이 먼저, 없으면 제조일 + 유효기간 개월 − 1일(현장 엑셀의 셈: 9/29 → 다음 해 6/28)."""
    e = day_of(row.get("expiry"))
    if e:
        return e
    md = day_of(row.get("made"))
    return add_months(md, int(shelf_months)) - _dt.timedelta(days=1) if md and shelf_months else None


def status_of(row):
    if row.get("shipped") and row.get("returned") and row["returned"] >= row["shipped"]:
        return "returned"                        # 고객사에서 돌아온 빈 캔(회수일 칸이 있을 때만)
    if row.get("shipped"):
        return "shipped"
    if row.get("packed"):
        return "packed"
    return "filled"


def spec_ng(row, spec):
    """규격 밖인 항목 이름 목록 — leak ≥ 상한 · particle > 상한 · moisture ≥ 상한(머리에 적힌 '<'·'≤' 그대로)."""
    ng = []
    sp = spec or {}
    if row.get("leak") is not None and sp.get("leak") is not None and row["leak"] >= float(sp["leak"]):
        ng.append("leak")
    if row.get("particle") is not None and sp.get("particle") is not None and row["particle"] > float(sp["particle"]):
        ng.append("particle")
    if row.get("moisture") is not None and sp.get("moisture") is not None and row["moisture"] >= float(sp["moisture"]):
        ng.append("moisture")
    return ng


def summarize(rows, today, cfg, resolver):
    """줄마다 배치 이름·상태·만료·잔여일·규격 판정을 붙이고 배치별·월별·날짜별로 더한다.
       resolver(raw, ref_day) → (이름, how). 돌려주는 것 {rows, by_batch, by_month, by_day, stock, expiring, can_hist}."""
    sp, shelf, warn = cfg.get("spec") or {}, cfg.get("shelf_months") or 0, int(cfg.get("warn_days") or 0)
    out, by_b, by_m, by_d, hist = [], {}, {}, {}, {}
    for r in rows:
        fd = day_of(r.get("filled")) or day_of(r.get("made"))
        name, how = resolver(r.get("batch_raw"), fd)
        e = expiry_of(r, shelf)
        x = dict(r, batch=name, how=how, status=status_of(r), expiry_day=e.isoformat() if e else None,
                 remain=((e - today).days if e else None), ng=spec_ng(r, sp))
        out.append(x)
        hist[r["can"]] = hist.get(r["can"], 0) + 1
        b = by_b.setdefault(name, dict(batch=name, how=how, n=0, kg=0.0, shipped_n=0, shipped_kg=0.0, left_n=0, first_fill=None, last_fill=None,
                                       first_ship=None, last_ship=None, dests=[], ng=0))
        b["n"] += 1; b["kg"] += float(r.get("kg") or 0)
        if x["ng"]:
            b["ng"] += 1
        f = r.get("filled")
        if f:
            b["first_fill"] = min(b["first_fill"] or f, f); b["last_fill"] = max(b["last_fill"] or f, f)
        if r.get("shipped"):
            b["shipped_n"] += 1; b["shipped_kg"] += float(r.get("kg") or 0)
            s = r["shipped"]
            b["first_ship"] = min(b["first_ship"] or s, s); b["last_ship"] = max(b["last_ship"] or s, s)
            if r.get("dest") and r["dest"] not in b["dests"]:
                b["dests"].append(r["dest"])
            mk = s[:7]
            mm = by_m.setdefault(mk, dict(key=mk, kg=0.0, n=0, dest={}))
            mm["kg"] += float(r.get("kg") or 0); mm["n"] += 1
            dk = r.get("dest") or "(출하처 없음)"
            mm["dest"][dk] = round(mm["dest"].get(dk, 0.0) + float(r.get("kg") or 0), 2)
            dd = s[:10]
            by_d[dd] = round(by_d.get(dd, 0.0) + float(r.get("kg") or 0), 2)
        if x["status"] != "shipped" and x["status"] != "returned":
            b["left_n"] += 1
    for b in by_b.values():
        b["kg"] = round(b["kg"], 2); b["shipped_kg"] = round(b["shipped_kg"], 2)
    for mm in by_m.values():
        mm["kg"] = round(mm["kg"], 2)
    for x in out:
        x["reuse"] = hist.get(x["can"], 1)
    stock = [x for x in out if x["status"] != "shipped"]
    expiring = [x for x in stock if x["remain"] is not None and x["remain"] <= warn] if warn else []
    return dict(rows=out, by_batch=sorted(by_b.values(), key=lambda b: (b["first_fill"] or ""), reverse=True),
                by_month=sorted(by_m.values(), key=lambda m: m["key"]), by_day=by_d, stock=stock, expiring=expiring)


def kg_by_batch(rows):
    """배치별 충진 캔 kg 합 — 배치별 생산량 표의 자동값(사람이 적은 값 > 캔 합 > MES 충진 무게)."""
    out = {}
    for r in rows:
        if r.get("batch") and r.get("kg") is not None:
            out[r["batch"]] = round(out.get(r["batch"], 0.0) + float(r["kg"]), 2)
    return out
