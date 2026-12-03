# -*- coding: utf-8 -*-
"""품질 데이터 — 현장 품질 엑셀을 읽는다. 공정 분석(PQC — 분석 한 건이 한 줄)은 `pqc` 의 줄 모양으로, 수입검사(IQC — Lot 한 건이 한 줄)는 원재료마다 한 벌로.

현장 품질 엑셀(2026-10-27 양식 · 시트 'PQC_CpHf (BtoB)'·'Rework_CpHf(BtoB)'): 1~5행은 묶음 이름(Impurity · Main Monitoring Peak · 색도 · Assay …)·
NMR Chemical Shift·Spec·UCL·Detection Limit 이라 보지 않고, **6행이 머리 줄**(Batch No. · 분류 · 정제기 · 세부사항 · 분석일 · 0.05 · 2.410 · … · 2.837(미반응) ·
5.956(미반응) · APHA · YI · APHA · EG … · Assay · Free DMA · Cp2Hf(1) · Cp2Hf(2) · CpZr(1) · CpZr(2) · TDMAHf · H/C · Ethylene Amine · Ethylene Amine · CpHf Oxide ·
Butoxy-CpHf(1)~(4) …), 그 아래가 분석 한 건씩이다. Batch No. 는 병합 셀이라 아래 줄이 비어 온다.

이 파일이 하는 일 — 전부 읽기다:
  ① 머리 줄 찾기(`find_header` — 'Batch No.' 와 '분류' 가 함께 있는 줄)
  ② 칸 잇기(`map_columns`) — 머리 글자를 소문자·공백·붙임표 없이 견줘 대시보드 항목 열쇠(`pqc.NMR`·옛 채널)로. 같은 머리가 둘(APHA · Ethylene Amine)이면
     순서대로(Ethylene Amine → ea_1·ea_2 · APHA 둘째 → 따로). 대응표에 없는 숫자 칸(0.05 · 2.410 · H/C · CpHf Oxide …)은 **그대로 새 항목**으로 둔다(이름 = 머리 글자)
  ③ 줄 읽기(`parse`) — 분류를 대시보드 분류 이름으로(`CAT_MAP` — 'CpHf 합성' → 'FP 합성' · 'Crude (용매제거)' → '용매제거' · 'Pre-Distillation' → 'Pre 정제 본류' ·
     '최종 Tank' → '충진'; 모르는 분류는 그대로), 값은 수로, 분석일은 날짜로. 분류도 값도 없는 줄은 건너뛴다
  ④ 시트 가르기(`classify`) — 이름에 IQC 가 들면 수입검사, PQC_CpHf·Rework_CpHf 는 공정 품질(머리 줄이 있으면), 그 밖(다른 제품·ETC-HfCl4)은 안 읽는다
  ⑤ 수입검사 읽기(`read_iqc_sheet`) — 시트 'IQC_CpH'·'IQC_HfCl4'(2026-10-27 양식):
       · 머리 = 'Lot' 과 '분석일' 이 함께 있는 줄. CpH 시트는 머리가 두 줄(위 줄 Lot No · Remark · 분석일 · GC-FID · Karlfischer / 아래 줄 Assay · Pentadiene · … · H2O ·
         Canister — 병합)이라 **아래 줄 Lot 칸이 비어 있으면 두 줄을 합친다**(위 줄만 있는 칸은 그 이름, 둘 다 있으면 아래가 이름·위가 묶음 — 옆으로 이어진다)
       · 열은 내용으로 가른다 — Lot·분석일·분류·투입 Batch·Remark 는 메타, **수가 하나라도 든 열은 항목**(이름 = 머리 글자 그대로, 같은 머리가 또 오면 ' (2)'), 글자만 든
         열은 글자 칸, 다 빈 열(숨긴 열)은 버린다
       · 머리 위 줄 — 항목 열마다 가장 가까운 **수가 상한**(HfCl4 시트의 15 · 5 … 150 · 200 · 4 — 화면이 넘는 칸을 빨갛게 · 관리도 UCL 기본값), 글자가 든 가장 가까운
         줄의 글자가 **묶음 이름**(ICP-OES (ppm) · TGA (%))이고 그 묶음 이름들이 단위 글자가 된다
       · 줄 — Lot 이 있어야 한 건. Average · Min · Max · Stdev 줄(CpH 시트 맨 아래)은 요약이라 건너뛰고(`IQC_SUMMARY`), 빈 줄도 건너뛴다. 투입 Batch 는 대문자로
       · 원재료 이름은 시트 이름에서('IQC_CpH' → CpH) — 화면의 하위 탭 이름이 된다
"""
import re

from ship import _date, _num, _text, load          # 엑셀 공용 — 'kg' 꼬리·'×10^(-10)'·날짜 풀기

CAT_MAP = {
    "cphf합성": "FP 합성", "fp합성": "FP 합성", "합성": "FP 합성",
    "crude(용매제거)": "용매제거", "crude": "용매제거", "용매제거": "용매제거",
    "pre-distillation": "Pre 정제 본류", "predistillation": "Pre 정제 본류", "pre정제본류": "Pre 정제 본류", "pre정제": "Pre 정제 본류",
    "1차정제본류": "1차 정제 본류", "2차정제본류": "2차 정제 본류", "3차정제본류": "3차 정제 본류",
    "최종tank": "충진", "최종탱크": "충진", "충진": "충진",
}
META = {"batchno": "batch", "batch": "batch", "분류": "cat", "정제기": "tank", "세부사항": "detail", "분석일": "date"}
# 머리 글자(소문자·공백·'-'·'_' 없이·한글 괄호 뗀 것) → 대시보드 항목 열쇠. 같은 머리가 여럿이면 순서대로 하나씩 쓴다
KNOWN = {
    "assay": ["assay"], "freedma": ["resid_a"], "apha": ["apha"], "yi": ["yi"],
    "cp2hf(1)": ["cp2hf_1"], "cp2hf(2)": ["cp2hf_2"], "cpzr(1)": ["imp_z_1"], "cpzr(2)": ["imp_z_2"], "tdmahf": ["tdmahf"],
    "ethyleneamine": ["ea_1", "ea_2"], "ethyleneamine(1)": ["ea_1"], "ethyleneamine(2)": ["ea_2"],
    "butoxycphf(1)": ["buto_1"], "butoxycphf(2)": ["buto_2"], "butoxycphf(3)": ["buto_3"], "butoxycphf(4)": ["buto_4"],
    "2.42": ["p242"], "2.420": ["p242"], "2.837": ["p2837"],
}
KNOWN_NAME = {"assay": "Assay", "resid_a": "Free DMA", "apha": "APHA", "yi": "YI", "imp_z_1": "CpZr(1)", "imp_z_2": "CpZr(2)"}


def _hn(h):
    """머리 글자 → 견줄 모양. 숫자 머리(2.42)는 소수 셋째 자리까지('2.420' — 시트 표기와 같다). 한글이 든 괄호((미반응))는 뗀다."""
    if isinstance(h, bool) or h is None:
        return ""
    if isinstance(h, (int, float)):
        return ("%.3f" % float(h)).rstrip("0").rstrip(".") if float(h) != int(h) else str(int(h))
    t = str(h).strip().lower()
    t = re.sub(r"\([^)]*[가-힣][^)]*\)", "", t)
    return re.sub(r"[\s\-_]+", "", t).rstrip(".")


def head_text(h):
    """화면에 보일 머리 글자 — 줄바꿈은 한 칸으로, 숫자 머리는 '2.410' 처럼 세 자리."""
    if isinstance(h, (int, float)) and not isinstance(h, bool):
        return "%.3f" % float(h) if float(h) != int(h) else str(int(h))
    return re.sub(r"\s+", " ", str(h if h is not None else "")).strip()


def find_header(rows, limit=15):
    for i, r in enumerate(rows[:limit]):
        ns = [_hn(c) for c in r]
        if any(n in ("batchno", "batch") for n in ns) and "분류" in ns:
            return i
    return None


def map_columns(header):
    """머리 줄 → (메타 칸 {열: 이름}, 항목 칸 [{j, k, name}], 새 항목 [{k, name}])."""
    meta, chans, extra, used, seen = {}, [], [], {}, {}
    for j, h in enumerate(header):
        n = _hn(h)
        if not n:
            continue
        if n in META:
            if META[n] not in meta.values():
                meta[j] = META[n]
            continue
        keys = KNOWN.get(n) or []                         # 한글 괄호((미반응))는 _hn 이 뗐으므로 똑같을 때만 — 앞만 같은 2.425 를 2.42 로 잡지 않게
        i = used.get(n, 0); used[n] = i + 1
        if i < len(keys):
            chans.append(dict(j=j, k=keys[i], name=head_text(h)))
            continue
        # 대응표에 없는(또는 자리가 다 찬 — APHA 둘째) 항목 — 그대로 새 항목. 열쇠는 글자로, 같은 머리가 또 오면 (2)
        base = "x_" + re.sub(r"[^0-9a-z가-힣]+", "_", n).strip("_")
        c = i + 1
        k = base if c == 1 else "%s_%d" % (base, c)
        name = head_text(h) + ("" if c == 1 else " (%d)" % c)
        chans.append(dict(j=j, k=k, name=name)); extra.append(dict(k=k, name=name))
    return meta, chans, extra


def norm_cat(s):
    """표준 분류 이름(배치 리포트 분석값 표·분류 순서가 이것을 본다). 모르는 분류는 적힌 그대로."""
    t = re.sub(r"\s+", "", str(s or "")).lower()
    return CAT_MAP.get(t, cat_text(s))


def cat_text(s):
    """화면에 보일 분류 — 엑셀 글자 그대로(공백만 하나로). 현장 2026-10-27: "엑셀에 있는 거 그대로 가져와서 쓰려는 거임"."""
    return re.sub(r"\s+", " ", str(s or "")).strip()


def parse(rows, hdr, meta, chans, norm_batch=None, src=""):
    """머리 줄 아래 → pqc 줄 [{idx, batchNo, cat, cat_raw, tank, detail, date, <항목들>, src}]. 건너뛴 수 {empty, nocat}."""
    out, skip = [], dict(empty=0, nocat=0)
    bj = next((j for j, f in meta.items() if f == "batch"), None)
    g = lambda r, f: next((r[j] for j, ff in meta.items() if ff == f and j < len(r)), None)
    last_batch = ""
    for i, r in enumerate(rows[hdr + 1:], start=hdr + 2):
        braw = _text(r[bj]) if bj is not None and bj < len(r) else ""
        if braw:
            last_batch = braw
        vals = {c["k"]: _num(r[c["j"]]) if c["j"] < len(r) else None for c in chans}
        cat_raw = _text(g(r, "cat"))
        if not cat_raw and all(v is None for v in vals.values()):
            if any(_text(c) for c in r):
                skip["empty"] += 1
            continue
        if not cat_raw:
            skip["nocat"] += 1
            continue
        nm = norm_batch(last_batch) if norm_batch else last_batch.upper()
        row = dict(idx=i, batchNo=nm, cat=cat_text(cat_raw), cat_std=norm_cat(cat_raw), tank=_text(g(r, "tank")), detail=_text(g(r, "detail")),
                   date=(_date(g(r, "date")) or "")[:10], src=src)
        row.update(vals)
        out.append(row)
    return out, skip


def classify(name):
    n = name.lower().replace(" ", "")
    if "iqc" in n:
        return "iqc"
    if "pqc_cphf" in n or "rework_cphf" in n:
        return "pqc"
    return "other"


def read_sheet(ws, name, norm_batch=None):
    rows = [list(r) for r in ws.iter_rows(values_only=True)]
    hdr = find_header(rows)
    if hdr is None:
        return dict(name=name, kind=classify(name), ok=False, error="머리 줄 없음('Batch No.'·'분류')", n=0)
    meta, chans, extra = map_columns(rows[hdr])
    if "batch" not in meta.values() or "cat" not in meta.values():
        return dict(name=name, kind=classify(name), ok=False, error="Batch No.·분류 칸 없음", n=0)
    src = "rework" if "rework" in name.lower() else ""
    out, skip = parse(rows, hdr, meta, chans, norm_batch, src)
    return dict(name=name, kind=classify(name), ok=True, hdr=hdr + 1, n=len(out), skip=skip, rows=out, extra=extra,
                cols=[[c["name"], c["k"]] for c in chans], names={c["k"]: c["name"] for c in chans}, order=[c["k"] for c in chans],
                cats=list(dict.fromkeys(r["cat"] for r in out)))


# ── 수입검사(IQC) ───────────────────────────────────────────────────────────
IQC_META = {"lotno": "lot", "lot": "lot", "remark": "remark", "비고": "remark", "분석일": "date", "분류": "cat",
            "투입batch": "batchNo", "투입배치": "batchNo", "batchno": "batchNo", "batch": "batchNo", "배치": "batchNo"}
IQC_SUMMARY = {"average", "avg", "mean", "min", "max", "stdev", "std", "평균", "최소", "최대", "표준편차"}   # 시트 맨 아래 요약 줄 — 분석 한 건이 아니다
_IQC_RESERVED = {"idx", "lot", "batchNo", "cat", "remark", "date", "src", "batch_src"}


def _isnum(v):
    """칸이 수인가 — 수 그대로이거나 '389.5'·'1,234'·'6.8×10^(-10)' 처럼 수로만 된 글자. '2차 분석' 같은 글자는 아니다(앞 숫자만 읽히지 않게)."""
    if v is None or isinstance(v, bool):
        return False
    if isinstance(v, (int, float)):
        return True
    s = str(v).strip().replace(",", "")
    return bool(re.match(r"^[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$", s) or re.match(r"^[+-]?\d+(?:\.\d+)?\s*[×xX\*]\s*10\s*\^?\s*\(?\s*[+-]?\d+\s*\)?$", s))


def _key(h):
    return re.sub(r"[^0-9a-z가-힣]+", "_", _hn(h)).strip("_")


def iqc_mat(name):
    """시트 이름 → (원재료 이름, 열쇠) — 'IQC_CpH' → ('CpH', 'cph') · 'IQC_HfCl4' → ('HfCl4', 'hfcl4')."""
    m = re.sub(r"^\s*iqc[\s_\-]*", "", str(name or ""), flags=re.I).strip() or str(name or "")
    return m, (re.sub(r"[^0-9a-z가-힣]+", "_", m.lower()).strip("_") or "iqc")


def iqc_header(rows, limit=15):
    """IQC 머리 — 'Lot' 과 '분석일' 이 함께 있는 줄. 바로 아래 줄의 Lot 칸이 비어 있고 다른 칸에 글자가 있으면 병합된 둘째 머리 줄(CpH 시트 — GC-FID › Assay …).
       돌려주는 것: (첫 머리 줄 번호, 머리 줄 수(1·2), 열마다 [이름, 묶음 이름])."""
    for i, r in enumerate(rows[:limit]):
        ns = [_hn(c) for c in r]
        if not (any(n in ("lot", "lotno") for n in ns) and "분석일" in ns):
            continue
        lj = next(j for j, n in enumerate(ns) if n in ("lot", "lotno"))
        nxt = rows[i + 1] if i + 1 < len(rows) else []
        two = bool(nxt) and not _text(nxt[lj] if lj < len(nxt) else None) and any(_text(c) for c in nxt)
        top, low = r, (nxt if two else [])
        cols, grp = [], None
        for j in range(max(len(top), len(low))):
            t = _text(top[j] if j < len(top) else None)
            l = _text(low[j] if j < len(low) else None)
            if two:
                if t:
                    grp = t if l else None                 # 위 칸에만 글자가 있으면 그것이 이름(Lot No · Remark · 분석일)이지 묶음이 아니다
                cols.append([l or t, grp if l else None])
            else:
                cols.append([t, None])
        return i, (2 if two else 1), cols
    return None, 0, []


def read_iqc_sheet(ws, name, norm_batch=None):
    """수입검사 시트 → {mat, mat_k, unit, rows[{idx, lot, batchNo, cat, remark, date, <항목들>}], cols[[이름, 열쇠]], names, order, spec{열쇠: 상한}, groups, cols_text, cats, skip}."""
    rows = [list(r) for r in ws.iter_rows(values_only=True)]
    i0, nh, cols = iqc_header(rows)
    if i0 is None:
        return dict(name=name, kind="iqc", ok=False, error="머리 줄 없음('Lot'·'분석일')", n=0)
    body = rows[i0 + nh:]
    meta, items, texts, used = {}, [], [], {}
    for j, (nm, grp) in enumerate(cols):                   # 열 가르기 — 메타 / 수가 든 열 = 항목 / 글자만 = 글자 칸 / 다 빈 열(숨긴 열) = 버림
        n = _hn(nm)
        if not n:
            continue
        if n in IQC_META:
            if IQC_META[n] not in meta.values():
                meta[j] = IQC_META[n]
            continue
        vals = [r[j] for r in body if j < len(r)]
        if any(_isnum(v) for v in vals):
            items.append((j, nm, grp))
        elif any(_text(v) for v in vals):
            texts.append((j, nm))
    if "lot" not in meta.values():
        return dict(name=name, kind="iqc", ok=False, error="Lot 칸 없음", n=0)
    chans, tcols = [], []
    for j, nm, grp in items:                               # 항목 열쇠 = 머리 글자. 같은 머리(Sr · Sr)는 _2 · ' (2)'
        base = _key(nm) or "v"
        if base in _IQC_RESERVED:
            base += "_v"
        c = used.get(base, 0) + 1; used[base] = c
        chans.append(dict(j=j, k=base if c == 1 else "%s_%d" % (base, c), name=head_text(nm) + ("" if c == 1 else " (%d)" % c), grp=grp))
    for j, nm in texts:
        base = "t_" + (_key(nm) or "x")
        c = used.get(base, 0) + 1; used[base] = c
        tcols.append(dict(j=j, k=base if c == 1 else "%s_%d" % (base, c), name=head_text(nm) + ("" if c == 1 else " (%d)" % c)))
    above = rows[:i0]                                      # 머리 위 줄들 — 제목 · 묶음 이름 · 상한
    spec = {}
    for c in chans:
        for r in reversed(above):
            v = r[c["j"]] if c["j"] < len(r) else None
            if _isnum(v):
                spec[c["k"]] = _num(v); break
    if chans and not any(c["grp"] for c in chans):         # 한 줄 머리(HfCl4) — 글자가 든 가장 가까운 위 줄이 묶음 이름, 옆으로 이어진다
        js = [c["j"] for c in chans]
        grow = next((r for r in reversed(above) if any(j < len(r) and _text(r[j]) and not _isnum(r[j]) for j in js)), None)
        if grow:
            g = None
            for c in chans:
                t = _text(grow[c["j"]] if c["j"] < len(grow) else None)
                if t and not _isnum(t):
                    g = t
                c["grp"] = g
    unit = " · ".join(dict.fromkeys(c["grp"] for c in chans if c["grp"]))
    out, skip = [], dict(empty=0, nolot=0, summary=0)
    lj = next(j for j, f in meta.items() if f == "lot")
    g = lambda r, f: next((r[j] for j, ff in meta.items() if ff == f and j < len(r)), None)
    for i, r in enumerate(body, start=i0 + nh + 1):
        if any(_hn(c) in IQC_SUMMARY for c in r if isinstance(c, str)):
            skip["summary"] += 1; continue
        lot = _text(r[lj] if lj < len(r) else None)
        vals = {c["k"]: (_num(r[c["j"]]) if c["j"] < len(r) and _isnum(r[c["j"]]) else None) for c in chans}
        if not lot:
            if any(v is not None for v in vals.values()):
                skip["nolot"] += 1
            elif any(_text(c) for c in r):
                skip["empty"] += 1
            continue
        bt = _text(g(r, "batchNo"))
        row = dict(idx=i, lot=lot, batchNo=(norm_batch(bt) if (bt and norm_batch) else bt.upper()), cat=_text(g(r, "cat")), remark=_text(g(r, "remark")),
                   date=(_date(g(r, "date")) or "")[:10])
        for c in tcols:
            row[c["k"]] = _text(r[c["j"]] if c["j"] < len(r) else None)
        row.update(vals)
        out.append(row)
    tc = sorted([(j, head_text(cols[j][0]), f) for j, f in meta.items()] + [(c["j"], c["name"], c["k"]) for c in tcols])
    mat, mk = iqc_mat(name)
    return dict(name=name, kind="iqc", ok=True, hdr=i0 + 1, hdr_n=nh, n=len(out), skip=skip, rows=out, mat=mat, mat_k=mk, unit=unit,
                cols=[[c["name"], c["k"]] for c in chans], names={c["k"]: c["name"] for c in chans}, order=[c["k"] for c in chans],
                spec=spec, n_spec=len(spec), groups={c["k"]: c["grp"] for c in chans if c["grp"]}, cols_text=[[nm, k] for _j, nm, k in tc],
                cats=list(dict.fromkeys(r["cat"] for r in out if r["cat"])))


def read(data, sheets=None, norm_batch=None):
    """bytes → {sheets: [시트 요약 …]} — sheets 를 주면 그 시트만 읽고(없으면 PQC·IQC 종류 전부), 그 밖(다른 제품·ETC-HfCl4)은 이름만 적는다."""
    wb = load(data)
    out = []
    for name in wb.sheetnames:
        kind = classify(name)
        if sheets is not None and name not in sheets:
            out.append(dict(name=name, kind=kind, ok=False, picked=False, n=0)); continue
        if kind == "other" and sheets is None:
            out.append(dict(name=name, kind=kind, ok=False, picked=False, n=0)); continue
        r = read_iqc_sheet(wb[name], name, norm_batch) if kind == "iqc" else read_sheet(wb[name], name, norm_batch)
        r["picked"] = bool(r.get("ok"))
        out.append(r)
    return dict(sheets=out)
