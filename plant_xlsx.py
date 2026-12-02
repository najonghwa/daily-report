# -*- coding: utf-8 -*-
"""plant_xlsx.py — 6공장 통합 현황(/api/plant 자료)을 현장 일일 보고 엑셀 양식으로 내보낸다. 창구 /api/plant/xlsx.

현장 엑셀(캡처 넷)의 칸 배치 · 병합 · 색 · 숫자 형식 · 그래프를 따른다. 시트 넷:
  · Daily Report — 1-1) 생산량(A·B·C 월/연 계획·실적·달성율 · 주요 원재료 원단위 a~e) · 재고량(A~H) · 그래프 넷 ·
                   1-2) Batch 진행 현황(CpHf 1·2라인 · TMDSO · BDMAMS — 화면에서 사람이 적은 칸)
  · Utility      — 폐수 및 Utility 사용 현황(그 달 날짜마다 계기 값 · 전월 누적량 · 일일 전기 사용량)
  · 생산실적     — 연간 생산 실적(달 × 날짜 생산 · 출하, 생산 계 · 출하 계 · 재고) · 그래프 둘 · 생산계획 · 원단위 운영 계획
  · {해}년       — 제품별 배치 시트(CpHf · TMDSO · BDMAMS, 달마다 한 묶음 · Sub total · 연 합계)
값은 화면과 같은 자료(plant.build)에서 오고, 비율 · 합 · 환산은 엑셀 수식이다 — 엑셀에서 값을 고치면 따라 바뀐다
(수식 칸은 엑셀이 열 때 계산한다). 현장 표처럼 사람이 적는 계기 값 칸은 회색 바탕 빨간 글씨, 수식 칸은 흰 바탕 검은 글씨.
수율 = 생산량(제품B 재생품 포함) ÷ (HfCl4 ÷ 320.3 × 375.8) — 분자량 둘은 배치 시트 오른쪽 위 칸에 두고 수식이 그 칸을 본다.
"""
import datetime
import io
from copy import copy

from openpyxl import Workbook
from openpyxl.chart import BarChart, LineChart, Reference, Series
from openpyxl.chart.label import DataLabelList
from openpyxl.chart.shapes import GraphicalProperties
from openpyxl.drawing.line import LineProperties
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import column_index_from_string as CI
from openpyxl.utils import get_column_letter as CL
from openpyxl.utils.indexed_list import IndexedList
from openpyxl.writer.theme import theme_xml

FONT = "맑은 고딕"
# 통합 문서 기본 글꼴(Normal) — 빈 칸 · 기본 줄 높이 · 칸 폭 단위가 이 글꼴을 따른다. 테마 글꼴도 바꿔 그래프 글자까지 맑은 고딕
BASE_FONT = Font(name=FONT, sz=11, family=2, charset=129)
THEME = theme_xml.replace('<a:latin typeface="Calibri"/>', '<a:latin typeface="%s"/>' % FONT)                  .replace('<a:latin typeface="Cambria"/>', '<a:latin typeface="%s"/>' % FONT).encode("utf-8")
MDW = 8                                       # 맑은 고딕 11 숫자 폭(px) — 엑셀은 칸 폭(글자 단위)을 이 폭으로 px 로 바꾼다
DW = 4.6                                      # 일일 보고 · 생산실적 격자 칸 폭(37px) — 'can' · 캔 수 · 진행 현황 시작~종료가 줄이지 않고 들어가는 폭
M_HF, M_CP = 320.3, 375.8                     # HfCl4 · CpHf 분자량 — app_server.theory_kg 와 같은 값
# 원재료 — (코드, 엑셀 이름, 일일 보고 기호). 배치 시트 투입 칸 순서와 원단위 칸 순서가 현장 표에서 다르다
MATS = {"MX-40": ("HfCl4", "a"), "RB-20": ("n-BuLi", "b"), "AD-30": ("DMA", "c"), "CV-10": ("CpH", "d"), "SV-90": ("Hexane", "e")}
IN_ORDER = ["RB-20", "SV-90", "AD-30", "MX-40", "CV-10"]      # 배치 시트 D~H — n-BuLi · Hexane · DMA · HfCl4 · CpH
UNIT_ORDER = ["MX-40", "RB-20", "AD-30", "CV-10", "SV-90"]    # 원단위 N~R · 일일 보고 a~e — HfCl4 · n-BuLi · DMA · CpH · Hexane
IN_COL = dict(zip(IN_ORDER, "DEFGH"))
UNIT_COL = dict(zip(UNIT_ORDER, "NOPQR"))
SERIES_C = {"MX-40": "4472C4", "RB-20": "ED7D31", "AD-30": "A5A5A5", "CV-10": "FFC000", "SV-90": "5B9BD5"}   # 엑셀 기본 색 순서

YELLOW, GRAY, LGRAY, ORANGE, GREEN, LGREEN = "FFFF00", "D9D9D9", "F2F2F2", "FFC000", "92D050", "C6E0B4"
PRODUCT_FILL = {"A": "E2EFDA", "B": "FCE4D6", "C": "D9E1F2"}
RED = "FF0000"

# 배치 시트 묶음 — 달마다 43줄: 원료 넣은 배치 40줄 · 재생품 2줄 · Sub total 1줄. 첫 묶음은 3행부터
BLK0, BLK, NORMAL, REWORK = 3, 43, 40, 2


def _s(mi):
    return BLK0 + BLK * mi


def _t(mi):
    return _s(mi) + NORMAL + REWORK


YEAR_ROW = BLK0 + BLK * 12                    # 배치 시트 연 합계 줄

# 생산실적 시트 줄
P_HDR, P_SUM = 4, 5                           # 날짜 머리 · 생산 현황(달 합계 두 줄)


def _pr(mi):                                  # 그 달 '생산' 줄(바로 아래가 '출하')
    return 7 + 2 * mi


P_TOT = 31                                    # 생산 계 · 출하 계 · 재고(31~33)
P_PLAN_H = 53                                 # 생산계획 표 머리(54 계획 · 55 Batch · 56 Yield · 57 실적 · 58 Batch · 59 Yield)
P_UNIT_H = 62                                 # 원단위 운영 계획 머리(63~67 계획 a~e · 68~72 실적 a~e)
P_HELP = 75                                   # 그래프 자료(숨긴 줄) — 75 달 이름 · 76~80 월 원단위 실적 a~e. 표가 달마다 두 칸이라 그래프는 이 줄을 본다


def _mc(mi):
    """생산계획 · 원단위 표의 그 달 두 칸(현장 표 — 달마다 날짜 칸 둘을 합친다)"""
    return CL(4 + 2 * mi), CL(5 + 2 * mi)


# ── 서식 도우미 ──────────────────────────────────────────────────────────────
def _side(k):
    return Side(style={"t": "thin", "m": "medium", "d": "dotted", "h": "hair", "dd": "double"}[k], color="000000") if k else Side()


def _font(sz=9, b=False, color="000000", u=None):
    return Font(name=FONT, size=sz, bold=b, color=color, underline=u)


def _fill(c):
    return PatternFill("solid", fgColor=c)


def _rng(r):
    """'B5:D6' → (행0, 열0, 행1, 열1)"""
    a, _, b = r.partition(":")
    b = b or a

    def rc(x):
        i = 0
        while x[i].isalpha():
            i += 1
        return int(x[i:]), CI(x[:i])
    (r0, c0), (r1, c1) = rc(a), rc(b)
    return r0, c0, r1, c1


def _cells(ws, r):
    r0, c0, r1, c1 = _rng(r)
    for rr in range(r0, r1 + 1):
        for cc in range(c0, c1 + 1):
            yield ws.cell(rr, cc), rr, cc


def _put(ws, r, v=None, sz=9, b=False, color="000000", fill=None, h="center", va="center", wrap=False, fmt=None, u=None, merge=True, shrink=False):
    """칸(또는 범위)에 값과 서식 — 범위면 병합하고 서식은 칸마다(병합 칸의 바탕·테두리가 끝까지 칠해지게).
       shrink = 칸보다 긴 글·숫자를 줄여 넣는다(### 대신)"""
    r0, c0, r1, c1 = _rng(r)
    if merge and (r0, c0) != (r1, c1):
        ws.merge_cells(start_row=r0, start_column=c0, end_row=r1, end_column=c1)
    first = ws.cell(r0, c0)
    if v is not None:
        first.value = v
    for c, _rr, _cc in _cells(ws, r):
        c.font = _font(sz, b, color, u)
        c.alignment = Alignment(horizontal=h, vertical=va, wrap_text=wrap, shrink_to_fit=shrink and not wrap)
        if fill:
            c.fill = _fill(fill)
        if fmt:
            c.number_format = fmt
    return first


def _grid(ws, r, outer="m", ih="t", iv="t"):
    """범위의 칸마다 테두리 — 바깥 outer · 안쪽 가로 ih · 안쪽 세로 iv"""
    r0, c0, r1, c1 = _rng(r)
    for c, rr, cc in _cells(ws, r):
        c.border = Border(top=_side(outer if rr == r0 else ih), bottom=_side(outer if rr == r1 else ih),
                          left=_side(outer if cc == c0 else iv), right=_side(outer if cc == c1 else iv),
                          diagonal=c.border.diagonal, diagonalUp=c.border.diagonalUp)


def _edge(ws, r, side, k):
    """범위의 한쪽 변만 바꾼다(묶음 사이 굵은 선 · 점선)"""
    for c, _rr, _cc in _cells(ws, r):
        b = c.border
        d = dict(top=b.top, bottom=b.bottom, left=b.left, right=b.right, diagonal=b.diagonal, diagonalUp=b.diagonalUp)
        d[side] = _side(k)
        c.border = Border(**d)


def _px(w):
    """칸 폭(글자 단위) → px — 엑셀 계산식"""
    return int(((256 * w + int(128 / MDW)) / 256) * MDW)


def _cols_cm(ws, a, b, gap=0.3):
    """열 a~b 의 폭(cm) — 그래프를 그 칸들 안에 놓는다(gap = 오른쪽 여백)"""
    return sum(_px(ws.column_dimensions[CL(c)].width) for c in range(CI(a), CI(b) + 1)) * 2.54 / 96 - gap


def _rows_cm(ws, r0, r1, gap=0.25):
    """줄 r0~r1 의 높이(cm)"""
    return sum(ws.row_dimensions[r].height for r in range(r0, r1 + 1)) / 72 * 2.54 - gap


def _labels(ch):
    """막대 위에 값만(계열 이름 · 항목 이름 · 범례 표시 없이)"""
    ch.dataLabels = DataLabelList()
    ch.dataLabels.showVal = True
    ch.dataLabels.showSerName = ch.dataLabels.showCatName = ch.dataLabels.showLegendKey = ch.dataLabels.showPercent = False


def _chart_common(ch, title, w, h, legend=True):
    ch.title = title
    ch.width, ch.height = w, h
    if hasattr(ch, "roundedCorners"):
        ch.roundedCorners = False
    if ch.title is not None and hasattr(ch.title, "overlay"):
        ch.title.overlay = False
    if legend:
        ch.legend.position = "b"
        ch.legend.overlay = False
    else:
        ch.legend = None
    ch.x_axis.delete = False
    ch.y_axis.delete = False
    ch.visible_cells_only = False          # 그래프 자료가 숨긴 줄에 있어도 그린다(생산실적 시트의 그래프 자료 줄)


# ── Daily Report ────────────────────────────────────────────────────────────
def _daily(ws, P, X, mk):
    A, B, C = X["A"], X["B"], X["C"]
    m, bn, pn = X["m"], X["bn"], X["pn"]
    ws.sheet_view.showGridLines = False
    ws.column_dimensions["A"].width = 1.5
    for c in range(2, CI("AO") + 1):
        ws.column_dimensions[CL(c)].width = DW              # 32px — 'can'·세 자리 캔 수·kg 값이 줄이지 않고 들어가는 폭
    for r in range(1, 63):
        ws.row_dimensions[r].height = 16.5
    d = X["date"]
    _put(ws, "N1:AB1", mk("6공장 Daily Report"), sz=16, b=True, u="single")
    ws.row_dimensions[1].height = 30
    _put(ws, "AJ2:AO2", "%d년   %d월 %d일" % (d.year, d.month, d.day), sz=9, b=True, fill=YELLOW)
    _put(ws, "AJ3:AK3", "작성자", sz=9, b=True, fill=YELLOW)
    _put(ws, "AL3:AO3", None, fill=YELLOW)
    _put(ws, "B3", "1. 생산 및  가동 현황", sz=11, b=True, h="left", merge=False)
    _put(ws, "B4", "1-1) 생산량 ( kg )", sz=9, b=True, h="left", merge=False)

    # 1-1) 생산량 — 머리
    ml = "%d월" % (m + 1)
    _put(ws, "B5:D6", "구분", b=True)
    _put(ws, "E5:G6", "월\n생산량", b=True, wrap=True)
    _put(ws, "H5:P5", ml, b=True)
    _put(ws, "Q5:Y5", "%d년" % X["year"], b=True)
    for c0, t in (("H", "계획"), ("K", "실적"), ("N", "달성율"), ("Q", "계획"), ("T", "실적"), ("W", "달성율")):
        _put(ws, "%s6:%s6" % (c0, CL(CI(c0) + 2)), t, b=True)
    kg, pct = '#,##0 "kg"', "0.0%"
    t_m = _t(m)

    def prow(r, code, label, plan, act_f, yplan, yact_f, year=None):
        f = PRODUCT_FILL[code]
        _put(ws, "B%d:D%d" % (r, r), label, b=True, fill=f)
        _put(ws, "B%d:D%d" % (r + 1, r + 1), "Yield(%)", b=True, fill=f)
        _put(ws, "E%d:G%d" % (r, r), None, fill=GRAY)
        _put(ws, "E%d:G%d" % (r + 1, r + 1), None)
        for c, _rr, cc in _cells(ws, "E%d:G%d" % (r + 1, r + 1)):     # 대각선(빈 칸 표시)
            c.border = Border(diagonal=_side("t"), diagonalUp=True)
        _put(ws, "H%d:J%d" % (r, r), plan, fmt=kg, h="right")
        _put(ws, "K%d:M%d" % (r, r), act_f, fmt=kg, h="right")
        _put(ws, "N%d:P%d" % (r, r), '=IFERROR(K%d/H%d,"")' % (r, r), fmt=pct, b=True, h="right")
        _put(ws, "H%d:J%d" % (r + 1, r + 1), yplan, fmt=pct, h="right")
        _put(ws, "K%d:M%d" % (r + 1, r + 1), yact_f, fmt=pct, h="right")
        _put(ws, "N%d:P%d" % (r + 1, r + 1), '=IFERROR(K%d/H%d,"")' % (r + 1, r + 1), fmt=pct, b=True, h="right")
        if year:
            yp, ya, yyp, yya = year
            _put(ws, "Q%d:S%d" % (r, r), yp, fmt="#,##0", h="right")
            _put(ws, "T%d:V%d" % (r, r), ya, fmt=kg, h="right")
            _put(ws, "W%d:Y%d" % (r, r), '=IFERROR(T%d/Q%d,"")' % (r, r), fmt=pct, b=True, h="right")
            _put(ws, "Q%d:S%d" % (r + 1, r + 1), yyp, fmt=pct, h="right")
            _put(ws, "T%d:V%d" % (r + 1, r + 1), yya, fmt=pct, h="right")
            _put(ws, "W%d:Y%d" % (r + 1, r + 1), '=IFERROR(T%d/Q%d,"")' % (r + 1, r + 1), fmt=pct, b=True, h="right")
        else:
            for c0 in ("Q", "T", "W"):
                for rr in (r, r + 1):
                    _put(ws, "%s%d:%s%d" % (c0, rr, CL(CI(c0) + 2), rr), None)

    ya = A["year"]
    prow(7, "A", "A", A["months"][m]["plan"], "='%s'!I%d" % (bn, t_m), (ya["yld_plan"] or 0) / 100.0, "='%s'!J%d" % (bn, t_m),
         year=(ya["plan"], "='%s'!I%d" % (bn, YEAR_ROW), (ya["yld_plan"] or 0) / 100.0, "='%s'!J%d" % (bn, YEAR_ROW)))
    prow(9, "B", "B", B["months"][m]["plan"], "='%s'!V%d" % (bn, t_m), B["year"]["yld_plan"] / 100.0, "='%s'!W%d" % (bn, t_m))
    prow(11, "C", "C", C["months"][m]["plan"], "='%s'!AB%d" % (bn, t_m), C["year"]["yld_plan"] / 100.0, "='%s'!AC%d" % (bn, t_m))
    # 주요 원재료 원단위 a~e — 실적은 생산실적 시트 '원단위 운영 계획'의 실적 줄
    _put(ws, "B13:D17", "주요 원재료\n원단위", b=False, wrap=True)
    plan_u = {x["k"]: x["plan"] for x in A["mats"]}
    for i, code in enumerate(UNIT_ORDER):
        r = 13 + i
        _put(ws, "E%d:G%d" % (r, r), MATS[code][1])
        _put(ws, "H%d:J%d" % (r, r), plan_u.get(code), fmt="0.00", h="right")
        _put(ws, "K%d:M%d" % (r, r), "='%s'!%s%d" % (pn, _mc(m)[0], P_UNIT_H + 6 + i), fmt="0.00", h="right")
        _put(ws, "N%d:P%d" % (r, r), '=IFERROR(H%d/K%d,"")' % (r, r), fmt=pct, h="right")
        _put(ws, "Q%d:S%d" % (r, r), plan_u.get(code), fmt="0.00", h="right")
        _put(ws, "T%d:V%d" % (r, r), "='%s'!AB%d" % (pn, P_UNIT_H + 6 + i), fmt="0.00", h="right")
        _put(ws, "W%d:Y%d" % (r, r), '=IFERROR(Q%d/T%d,"")' % (r, r), fmt=pct, h="right")
    _grid(ws, "B5:Y17", outer="m", ih="t", iv="t")
    for c, _rr, _cc in _cells(ws, "E8:G8"):
        c.border = Border(diagonal=_side("t"), diagonalUp=True, top=_side("t"), bottom=_side("t"), left=c.border.left, right=c.border.right)
    for rr in (10, 12):
        for c, _r2, _c2 in _cells(ws, "E%d:G%d" % (rr, rr)):
            c.border = Border(diagonal=_side("t"), diagonalUp=True, top=_side("t"), bottom=_side("t"), left=c.border.left, right=c.border.right)
    _edge(ws, "B6:Y6", "bottom", "m")
    for rr in (8, 10, 12):
        _edge(ws, "B%d:Y%d" % (rr, rr), "bottom", "dd")
    for col in ("D", "G", "P"):
        _edge(ws, "%s5:%s17" % (col, col), "right", "m")
    _edge(ws, "B13:D17", "right", "m")

    # 재고량(A~H) — 이월 · 충진 · 출하 · 재고, kg 과 캔. 표 전체 옅은 회색, 캔 칸 노랑, 빨간 바깥 테두리
    _put(ws, "Z5:AO5", "재고량", b=True, fill=LGRAY)
    for rng, t in (("Z6:AC6", "'%02d년 이월 재고" % ((X["year"] - 1) % 100)), ("AD6:AG6", "'%02d 충진 완료" % (X["year"] % 100)),
                   ("AH6:AK6", "'%02d 출하" % (X["year"] % 100)), ("AL6:AO6", "Total")):
        _put(ws, rng, t, b=True, fill=LGRAY)
    num = '#,##0;-#,##0;"-"'
    rows = [(7, 8), (9, 10), (11, 12), (13, 13), (14, 14), (15, 15), (16, 16), (17, 17)]
    for (r0, r1), p in zip(rows, X["all"]):
        s = p["stock"]
        span = lambda c0, c1: "%s%d:%s%d" % (c0, r0, c1, r1)
        _put(ws, span("Z", "AA"), p["code"], b=True, fill=LGRAY)
        _put(ws, span("AB", "AB"), s["carry_can"], b=True, fill=YELLOW, fmt=num, h="right", shrink=True)
        _put(ws, span("AC", "AC"), "can", fill=LGRAY)
        _put(ws, span("AD", "AE"), s["fill"], fill=LGRAY, fmt=num, h="right", shrink=True)
        _put(ws, span("AF", "AF"), s["fill_can"], b=True, fill=LGRAY, fmt=num, h="right", shrink=True)
        _put(ws, span("AG", "AG"), "can", fill=LGRAY)
        _put(ws, span("AH", "AI"), s["ship"], fill=LGRAY, fmt=num, h="right", shrink=True)
        _put(ws, span("AJ", "AJ"), s["ship_can"], b=True, fill=LGRAY, fmt=num, h="right", shrink=True)
        _put(ws, span("AK", "AK"), "can", fill=LGRAY)
        _put(ws, span("AL", "AM"), s["now"], b=True, fill=LGRAY, fmt=num, h="right", shrink=True)
        _put(ws, span("AN", "AN"), s["now_can"], b=True, fill=YELLOW, fmt=num, h="right", shrink=True)
        _put(ws, span("AO", "AO"), "can", fill=LGRAY)
    _grid(ws, "Z5:AO17", outer="m", ih="t", iv="t")
    for c0 in ("AB", "AF", "AJ", "AN"):                       # 캔 | can 사이 점선
        _edge(ws, "%s7:%s17" % (c0, c0), "right", "d")
    for c0 in ("AE", "AI", "AM"):                             # 값 | 캔 사이 점선
        _edge(ws, "%s7:%s17" % (c0, c0), "right", "d")
    for rr in (8, 10, 12):
        _edge(ws, "Z%d:AO%d" % (rr, rr), "bottom", "dd")
    for c, rr, cc in _cells(ws, "Z5:AO17"):                   # 바깥 테두리는 빨강
        b = c.border
        red = Side(style="medium", color=RED)
        c.border = Border(top=red if rr == 5 else b.top, bottom=red if rr == 17 else b.bottom,
                          left=red if cc == CI("Z") else b.left, right=red if cc == CI("AO") else b.right)

    # 그래프 넷 — 생산실적 · 배치 시트의 칸을 본다
    wp, wb_ = X["ws_p"], X["ws_b"]
    r_m = _pr(m)
    w1, w2, ch_h = _cols_cm(ws, "B", "U"), _cols_cm(ws, "W", "AO"), _rows_cm(ws, 19, 32)    # 왼쪽 B~U · 오른쪽 W~AO · 14줄
    c1 = BarChart(); c1.type = "col"
    c1.add_data(Reference(wp, min_col=4, max_col=34, min_row=r_m, max_row=r_m), from_rows=True, titles_from_data=False)
    c1.set_categories(Reference(wp, min_col=4, max_col=34, min_row=P_HDR, max_row=P_HDR))
    c1.series[0].graphicalProperties = GraphicalProperties(solidFill="4472C4")
    c1.gapWidth = 150
    c1.y_axis.scaling.min = 0
    _chart_common(c1, mk("(%d) 월 생산량" % (m + 1)), w1, ch_h, legend=False)
    ws.add_chart(c1, "B19")
    c2 = BarChart(); c2.type = "col"
    c2.add_data(Reference(wp, min_col=4, max_col=15, min_row=P_SUM, max_row=P_SUM), from_rows=True, titles_from_data=False)
    c2.set_categories(Reference(wp, min_col=4, max_col=15, min_row=P_HELP, max_row=P_HELP))
    c2.series[0].graphicalProperties = GraphicalProperties(solidFill="4472C4")
    c2.y_axis.scaling.min = 0
    _labels(c2)
    _chart_common(c2, mk("연간 생산량 ('%02d년)" % (X["year"] % 100)), w2, ch_h, legend=False)
    ws.add_chart(c2, "W19")
    # 원단위 — 왼쪽 축 HfCl4 · DMA · CpH(0~4), 오른쪽 축 n-BuLi · Hexane(0~20)
    nrow = X["normal_n"][m]

    def unit_chart(title, refs, cats, w):
        left, right = LineChart(), LineChart()
        for code, ref in refs:
            ch = right if code in ("RB-20", "SV-90") else left
            sr = Series(ref, title=mk(MATS[code][0]))
            sr.graphicalProperties = GraphicalProperties(ln=LineProperties(solidFill=SERIES_C[code], w=19050))
            sr.smooth = False
            ch.series.append(sr)
        left.set_categories(cats)
        left.y_axis.scaling.min, left.y_axis.scaling.max = 0, 4
        left.y_axis.number_format = "0.00"
        right.y_axis.axId = 200
        right.y_axis.scaling.min, right.y_axis.scaling.max = 0, 20
        right.y_axis.number_format = "0.00"
        right.y_axis.crosses = "max"
        right.y_axis.majorGridlines = None
        right.y_axis.delete = False
        _chart_common(left, title, w, ch_h)
        left += right
        return left
    if nrow:
        s0 = _s(m)
        refs = [(code, Reference(wb_, min_col=CI(UNIT_COL[code]), min_row=s0, max_row=s0 + nrow - 1)) for code in UNIT_ORDER]
        ws.add_chart(unit_chart(mk("(%d) 월 원단위" % (m + 1)), refs, Reference(wb_, min_col=3, min_row=s0, max_row=s0 + nrow - 1), w1), "B33")
    # 월 원단위 — 지난 달까지만(아직 안 온 달을 0 으로 그리면 선이 바닥으로 꺾인다)
    lastc = 4 + m
    refs = [(code, Reference(wp, min_col=4, max_col=lastc, min_row=P_HELP + 1 + i, max_row=P_HELP + 1 + i)) for i, code in enumerate(UNIT_ORDER)]
    ws.add_chart(unit_chart(mk("%d년 원단위" % X["year"]), refs, Reference(wp, min_col=4, max_col=lastc, min_row=P_HELP, max_row=P_HELP), w2), "W33")

    # 1-2) Batch 진행 현황 — 화면에서 사람이 적은 칸
    _put(ws, "B47", "1-2)  Batch 진행 현황", b=True, h="left", merge=False)
    pr = P["progress"]
    cells = pr["cells"]
    steps = {s["code"]: s["rows"] for s in pr["steps"]}
    names = {p["code"]: p["name"] for p in P["products"]}

    def table(r0, c0, row):
        """r0 = Step 줄, c0 = 이름 칸 첫 열(4칸) — 공정마다 4칸"""
        lab = lambda r, t: _put(ws, "%s%d:%s%d" % (CL(c0), r, CL(c0 + 3), r), t, sz=8, b=True, shrink=True)
        for i, t in enumerate(("Step", "Batch no", "Time(Start/End)", "진행 사항")):
            lab(r0 + i, t)
        for j, st in enumerate(row):
            a = c0 + 4 + 4 * j
            b = a + 3
            rng = lambda r: "%s%d:%s%d" % (CL(a), r, CL(b), r)
            name = st["name"] + ("\n(%s)" % st["tag"] if st["tag"] else "")
            _put(ws, rng(r0), mk(name), sz=8, b=True, wrap=True)
            v = cells.get(st["key"]) or {}
            _put(ws, rng(r0 + 1), mk(v.get("batch") or "") or None, sz=8, fill=LGRAY, shrink=True)
            _put(ws, rng(r0 + 2), mk(v.get("time") or "") or None, sz=8, fill=LGRAY, shrink=True)
            _put(ws, rng(r0 + 3), mk(v.get("note") or "") or None, sz=8, fill=LGRAY, wrap=True)
        last = c0 + 4 + 4 * len(row) - 1
        _grid(ws, "%s%d:%s%d" % (CL(c0), r0, CL(last), r0 + 3), outer="m", ih="t", iv="t")
        for j in range(len(row) + 1):
            col = CL(c0 + 3 + 4 * j)
            _edge(ws, "%s%d:%s%d" % (col, r0, col, r0 + 3), "right", "m")
        ws.row_dimensions[r0].height = 42            # 공정 이름 · 설비 태그 세 줄
        ws.row_dimensions[r0 + 3].height = 60

    _put(ws, "B48:D48", "■  " + mk(names.get("A", "CpHf")), b=True, fill=GREEN, h="left")
    rows_a = steps.get("A", [[], []])
    table(49, CI("B"), rows_a[0])
    if len(rows_a) > 1:
        table(53, CI("B"), rows_a[1])
    _put(ws, "B57:D57", "■  " + mk(names.get("B", "TMDSO")), b=True, fill=YELLOW, h="left")
    _put(ws, "R57:U57", "■  " + mk(names.get("C", "BDMAMS")), b=True, fill=YELLOW, h="left")
    table(58, CI("B"), steps.get("B", [[]])[0])
    table(58, CI("R"), steps.get("C", [[]])[0])
    ws.page_setup.orientation = "portrait"
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = 1, 1
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.print_area = "A1:AO61"


# ── Utility ─────────────────────────────────────────────────────────────────
# (열, 자료 열쇠, 입력 칸인가, 숫자 형식) — 현장 표 열 그대로(I·J 열은 숨김)
U_COLS = [("B", "ws311_pct", True, "General"), ("C", "ws311_kg", False, "0.0"), ("D", "ws312_pct", True, "General"),
          ("E", "ww392_pct", True, "General"), ("F", "ww392_ton", False, "0.000"), ("G", "ww393_pct", True, "General"),
          ("H", "ww393_ton", False, "0.00"), ("K", "cat_air", True, "General"), ("L", "di_lvl", True, "General"),
          ("M", "di_flow", True, "General"), ("N", "di_cond", True, "General"), ("O", "di_res", True, "General"),
          ("P", "cw_bd", True, "General"), ("Q", "cw_sum", True, "General"), ("R", "sc_lvl", True, "General"),
          ("S", "sc_sum", True, "General"), ("T", "sc_ph1", True, "General"), ("U", "sc_ph2", True, "General"),
          ("V", "bo1_sum", True, "General"), ("W", "bo2_sum", True, "General"), ("X", "lbr", True, "General"),
          ("Y", "nbr", True, "General"), ("Z", "e_cat", False, "0.0"), ("AA", "e_dma", False, "0.0"), ("AB", "e_etc", False, "0.0"),
          ("AC", "e_hap", False, "0.0"), ("AD", "e_p3", False, "0.0"), ("AE", "m_cat", True, "0.0"), ("AF", "m_dma", True, "0.0"),
          ("AG", "m_hap", True, "0.0"), ("AH", "m_p3", True, "0.0")]
# 일일 전기 사용량 = 적산 전력량계 차이 × 배수(전월 말 → 첫날)
E_FROM = {"Z": ("AE", 30), "AA": ("AF", 15), "AC": ("AG", 1000), "AD": ("AH", 1000)}
# 환산 칸 = 레벨 × 탱크 크기
CONV = {"C": ("B", 26), "F": ("E", 0.46), "H": ("G", 0.5)}


def _util(ws, P, X, mk):
    m = X["m"]
    U = P["util"]
    rows = [r for r in U["rows"] if r["m"] == m]
    prev = U["prev"].get(str(m), {})
    nd = P["ndays"][m]
    ws.sheet_view.showGridLines = False
    ws.column_dimensions["A"].width = 10
    for c in range(2, CI("AH") + 1):
        ws.column_dimensions[CL(c)].width = 10.4           # 'Conductivity'·'BLOW DOWN'·적산 값이 줄이지 않고 들어가는 폭
    ws.column_dimensions["I"].hidden = True
    ws.column_dimensions["J"].hidden = True
    for r in (1, 2, 3):
        ws.row_dimensions[r].height = 21
    for r in (4, 5, 6, 7):
        ws.row_dimensions[r].height = 17
    _put(ws, "A2", "1. 폐수 및 Utility 사용 현황 (%d월)" % (m + 1), sz=12, b=True, h="left", merge=False)
    redf = dict(color=RED, fill="E7E6E6")
    for col, key in (("Q", "cw_sum"), ("S", "sc_sum"), ("V", "bo1_sum"), ("W", "bo2_sum")):
        _put(ws, "%s2" % col, "전월누적량", sz=8, merge=False, shrink=True)
        _put(ws, "%s3" % col, prev.get(key), merge=False, **redf)
        _grid(ws, "%s2:%s3" % (col, col), outer="t")
    _put(ws, "AE1:AH1", "전월 말일 적산전력계 누적량", sz=9)
    for col, t, key in (("AE", "촉매산화탑", "m_cat"), ("AF", "DMA\nINICIATOR", "m_dma"), ("AG", "행복동\n(ACB-102)", "m_hap"), ("AH", "3공장\n(ACB-201)", "m_p3")):
        _put(ws, "%s2" % col, mk(t), sz=6, wrap=True, merge=False)
        _put(ws, "%s3" % col, prev.get(key), merge=False, fmt="0.0", **redf)
    _grid(ws, "AE1:AH3", outer="t")
    # 머리 네 줄
    _put(ws, "A4:A7", "Date")
    hdr = [("B4:D4", "Waste solvent"), ("E4:H4", "Waste water PIT"), ("K4", "촉매산화탑"), ("L4:O4", "D.I Water"), ("P4:Q4", "C.W"),
           ("R4:U4", "H2SO4 Wet Scrubber"), ("V4:W4", "Boiler"), ("X4", "L-Br"), ("Y4", "N-Br"), ("Z4:AD4", "일일 전기 사용량 (KWH)"),
           ("AE4:AH4", "적산 전력량계 누적량"),
           ("B5:C5", "T-H311"), ("D5", "T-H312"), ("E5:F5", "Z-H392"), ("G5:H5", "Z-H393"), ("K5", "풍량"), ("L5", "T-H321"),
           ("M5", "FIQ-H3201"), ("N5", "Conductivity"), ("O5", "비저항"), ("P5", "BLOW DOWN"), ("Q5", "BLOW DOWN"), ("R5", "T-H211"),
           ("S5", "적산"), ("T5", "S-H211"), ("U5", "S-H212"), ("V5", "B-H213"), ("W5", "T-H213"), ("X5", "T-H351"), ("Y5", "T-H361"),
           ("B6:C6", "LIH311"), ("D6", "LIH312"), ("E6", "LIH392"), ("F6", ""), ("G6", "LIH393"), ("H6", ""), ("K6", "FTH2210"),
           ("L6", "LTH3201"), ("M6", "FIQH3201"), ("N6", "CIAH3201"), ("O6", "CIAH3202"), ("P6", "FIH341"), ("Q6", "SUM"),
           ("R6", "LIH211"), ("S6", "FTH2128"), ("T6", "PHH2115"), ("U6", "PHH2125"), ("V6", "FIQH2171"), ("W6", "FIQH2172"),
           ("X6", "LIH351"), ("Y6", "LTIH362"),
           ("AE5:AE6", "촉매산화탑"), ("AF5:AF6", "DMA\nINICIATOR"), ("AG5:AG6", "행복동\n(ACB-102)"), ("AH5:AH6", "3공장\n(ACB-201)")]
    for rng, t in hdr:
        _put(ws, rng, mk(t) if t else None, sz=8, fill=ORANGE, wrap=("\n" in t), shrink=True)
    for rng, t, f in (("Z5:Z6", "촉매산화탑", GRAY), ("AA5:AA6", "DMA\nINICIATOR", GRAY), ("AB5:AB6", "기타", GRAY),
                      ("AC5:AC6", "행복동", ORANGE), ("AD5:AD6", "3공장", "A6A6A6")):
        _put(ws, rng, mk(t), sz=8, fill=f, wrap=("\n" in t), shrink=True)
    for col, t in (("B", "%"), ("C", "kg"), ("D", "%"), ("E", "%"), ("F", "ton"), ("G", "%"), ("H", "ton"),
                   ("Z", "KWH"), ("AA", "KWH"), ("AB", "KWH"), ("AC", "KWH"), ("AD", "KWH"), ("AE", "KWH"), ("AF", "KWH"), ("AG", "MWH"), ("AH", "MWH")):
        _put(ws, "%s7" % col, t, sz=8, merge=False)
    for col in ("K", "L", "M", "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y"):
        _put(ws, "%s7" % col, None, merge=False)
    # 날짜 줄 — 그 달 1일부터 말일까지 + 빈 줄 하나. 지난 날만 값이 있다
    by_day = {int(r["date"][8:]): r for r in rows}
    first = 8
    for i in range(nd + 1):
        rr = first + i
        ws.row_dimensions[rr].height = 19.5
        day = i + 1
        if day <= nd:
            _put(ws, "A%d" % rr, datetime.date(X["year"], m + 1, day), merge=False, fmt="yyyy-mm-dd")
        else:
            _put(ws, "A%d" % rr, None, merge=False)
        r = by_day.get(day) if day <= nd else None
        for col, key, inp, fmt in U_COLS:
            ref = "%s%d" % (col, rr)
            if col in CONV:
                src, k = CONV[col]
                _put(ws, ref, '=IF(%s%d="","",%s%d*%s)' % (src, rr, src, rr, k), merge=False, fmt=fmt)
            elif col in E_FROM:
                mc, k = E_FROM[col]
                before = "%s%d" % (mc, rr - 1) if i else "%s3" % mc
                _put(ws, ref, '=IF(OR(%s%d="",%s=""),"",(%s%d-%s)*%s)' % (mc, rr, before, mc, rr, before, k), merge=False, fmt=fmt)
            elif inp:
                _put(ws, ref, r.get(key) if r else None, merge=False, fmt=fmt, **redf)
            else:                                              # 기타 — 적산계가 없는 사용량(값)
                _put(ws, ref, r.get(key) if r else None, merge=False, fmt=fmt)
    last = first + nd
    _grid(ws, "A4:AH%d" % last, outer="m", ih="t", iv="t")
    _edge(ws, "A7:AH7", "bottom", "m")
    for col in ("A", "D", "H", "K", "O", "Q", "U", "W", "X", "Y", "AD"):
        _edge(ws, "%s4:%s%d" % (col, col, last), "right", "m")
    _edge(ws, "Z7:AH7", "top", "d")
    ws.freeze_panes = "B8"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = 1, 1
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.print_area = "A1:AH%d" % last


# ── 생산실적 ─────────────────────────────────────────────────────────────────
def _prod(ws, P, X, mk):
    A, m, bn = X["A"], X["m"], X["bn"]
    yy = X["year"] % 100
    ws.sheet_view.showGridLines = False
    widths = {"A": 1.5, "B": 9.5, "C": 6, "AI": 9, "AJ": 11}
    for c in range(1, CI("AK") + 1):
        ws.column_dimensions[CL(c)].width = widths.get(CL(c), DW)
    for r in range(1, P_HELP + 7):
        ws.row_dimensions[r].height = 16.5
    _put(ws, "B2", "■  %02d년 생산 실적" % yy, sz=11, b=True, h="left", merge=False)
    _put(ws, "B3:C3", "A", b=True, fill=GREEN, h="left")
    _put(ws, "D3:E3", "%02d년재고" % (yy - 1), sz=8, h="left")
    _put(ws, "F3:G3", A["stock"]["carry"], fill=YELLOW, fmt="#,##0.0", h="right")
    # 머리 · 생산 현황(달 합계 — 날짜 칸 1~12 에 1~12월)
    _put(ws, "B4:C4", "구분", b=True, fill=LGREEN)
    for d in range(1, 32):
        _put(ws, "%s4" % CL(3 + d), d, b=True, merge=False)
    _put(ws, "AI4", "충진", b=True, merge=False)
    _put(ws, "AJ4", "Total", b=True, merge=False)
    _put(ws, "B5:B6", "생산 현황", b=True, fill=LGREEN, wrap=True)
    _put(ws, "C5", "생산", b=True, fill=LGREEN, merge=False)
    _put(ws, "C6", "출하", b=True, fill=LGREEN, merge=False)
    for mi in range(12):
        c = CL(4 + mi)
        _put(ws, "%s5" % c, "=AJ%d" % _pr(mi), b=True, merge=False, sz=8, fmt="0", shrink=True)
        _put(ws, "%s6" % c, "=AJ%d" % (_pr(mi) + 1), b=True, merge=False, sz=8, fmt="0", shrink=True)
    for mi in range(12, 31):
        for rr in (5, 6):
            _put(ws, "%s%d" % (CL(4 + mi), rr), None, merge=False)
    for ref in ("AI5", "AI6", "AJ5", "AJ6"):
        _put(ws, ref, None, merge=False)
    # 달 × 날짜 — 생산(충진이 끝난 날의 kg) · 출하. 충진 = 그 달 캔에 담은 양, Total = 날짜 칸의 합
    for mi, z in enumerate(A["months"]):
        r = _pr(mi)
        _put(ws, "B%d:B%d" % (r, r + 1), z["label"], h="left", va="top")
        _put(ws, "C%d" % r, "생산", sz=8, merge=False)
        _put(ws, "C%d" % (r + 1), "출하", sz=8, merge=False)
        days = A["days"][mi] if mi < len(A["days"]) else []
        for d in range(31):
            v = days[d] if d < len(days) else [None, None]
            _put(ws, "%s%d" % (CL(4 + d), r), v[0] or None, sz=8, merge=False, fmt="0", h="right", shrink=True)
            _put(ws, "%s%d" % (CL(4 + d), r + 1), v[1] or None, sz=8, merge=False, fmt="0", h="right", shrink=True)
        _put(ws, "AI%d" % r, z["fill"] if z["past"] else None, sz=8, merge=False, fmt="0", h="right")
        _put(ws, "AI%d" % (r + 1), "=SUM(D%d:AH%d)" % (r + 1, r + 1), sz=8, merge=False, fmt="0", h="right")
        _put(ws, "AJ%d" % r, "=SUM(D%d:AH%d)" % (r, r), b=True, merge=False, fmt="0", h="right")
        _put(ws, "AJ%d" % (r + 1), "=SUM(D%d:AH%d)" % (r + 1, r + 1), b=True, merge=False, fmt="0", h="right")
    prod_rows = ",".join("AI%d" % _pr(i) for i in range(12))
    ship_rows = ",".join("AI%d" % (_pr(i) + 1) for i in range(12))
    _put(ws, "B%d:C%d" % (P_TOT, P_TOT), "생산 계", b=True, color="FFFFFF", fill="808080")
    _put(ws, "D%d:AH%d" % (P_TOT, P_TOT), None, fill="808080", merge=False)
    _put(ws, "AI%d" % P_TOT, "=SUM(%s)" % prod_rows, merge=False, fmt="0", h="right", sz=8)
    _put(ws, "AJ%d" % P_TOT, "=SUM(%s)" % ",".join("AJ%d" % _pr(i) for i in range(12)), b=True, merge=False, fmt="#,##0.0", h="right")
    _put(ws, "B%d:C%d" % (P_TOT + 1, P_TOT + 1), "출하 계", color=RED)
    _put(ws, "AI%d" % (P_TOT + 1), "=SUM(%s)" % ship_rows, merge=False, fmt="0", h="right", sz=8, color=RED)
    _put(ws, "AJ%d" % (P_TOT + 1), "=SUM(%s)" % ",".join("AJ%d" % (_pr(i) + 1) for i in range(12)), b=True, merge=False, fmt="#,##0.0", h="right")
    _put(ws, "B%d:C%d" % (P_TOT + 2, P_TOT + 2), "재고", color=RED)
    _put(ws, "AI%d" % (P_TOT + 2), "=F3+AI%d-AI%d" % (P_TOT, P_TOT + 1), merge=False, fmt="#,##0.0", h="right", sz=8, color=RED)
    _put(ws, "AJ%d" % (P_TOT + 2), "=F3+AJ%d-AJ%d" % (P_TOT, P_TOT + 1), b=True, merge=False, fmt="#,##0.0", h="right", color=RED)
    for rr in (P_TOT + 1, P_TOT + 2):
        for c in range(4, 35):
            _put(ws, "%s%d" % (CL(c), rr), None, merge=False)
    _grid(ws, "B4:AJ%d" % (P_TOT + 2), outer="m", ih="t", iv="d")
    for mi in range(12):
        _edge(ws, "C%d:AJ%d" % (_pr(mi), _pr(mi)), "bottom", "d")
    _edge(ws, "B4:AJ4", "bottom", "m")
    _edge(ws, "B6:AJ6", "bottom", "m")
    _edge(ws, "B%d:AJ%d" % (P_TOT - 1, P_TOT - 1), "bottom", "m")
    for col in ("C", "AH", "AI"):
        _edge(ws, "%s4:%s%d" % (col, col, P_TOT + 2), "right", "t")

    # 생산계획 표 — 달마다 두 칸(현장 표)
    H = P_PLAN_H
    _put(ws, "B%d" % (H - 2), "●  생산계획('%02d년)" % yy, h="left", merge=False)
    _put(ws, "B%d" % (H - 1), "1) A", b=True, h="left", merge=False)
    _put(ws, "B%d:C%d" % (H, H), "구분")
    for mi in range(12):
        a, b = _mc(mi)
        _put(ws, "%s%d:%s%d" % (a, H, b, H), "%d월" % (mi + 1))
    for rg, t in (("AB%d:AC%d", "년계"), ("AD%d:AE%d", "Rework"), ("AF%d:AG%d", "년계")):
        _put(ws, rg % (H, H), t)
    labels = ["생산 계획", "Batch 수", "Yield", "생산 실적", "Batch 수", "Yield"]
    ypl = (A["year"]["yld_plan"] or 0) / 100.0
    for i, t in enumerate(labels):
        r = H + 1 + i
        _put(ws, "B%d:C%d" % (r, r), t, fill=GRAY if i == 4 else None)
        for mi, z in enumerate(A["months"]):
            a, b = _mc(mi)
            rg = "%s%d:%s%d" % (a, r, b, r)
            if i == 0:
                _put(ws, rg, z["plan"], fmt="0")
            elif i == 1:
                _put(ws, rg, None)
            elif i == 2:
                _put(ws, rg, ypl, fmt="0.0%")
            elif i == 3:
                _put(ws, rg, "=%s%d" % (CL(4 + mi), P_SUM), fmt="0")
            elif i == 4:
                _put(ws, rg, z["batches"] if z["past"] else 0, fmt="0", fill=GRAY)
            else:
                _put(ws, rg, "=IFERROR('%s'!J%d,\"\")" % (bn, _t(mi)), fmt="0.0%")
        year = {0: ("=SUM(D%d:AA%d)" % (r, r), "#,##0", True), 2: (ypl, "0.0%", False), 3: ("=SUM(D%d:AA%d)" % (r, r), "#,##0", True),
                4: ("=SUM(D%d:AA%d)" % (r, r), "0", True), 5: ("=IFERROR('%s'!J%d,\"\")" % (bn, YEAR_ROW), "0.0%", False)}.get(i)
        _put(ws, "AB%d:AC%d" % (r, r), year[0] if year else None, b=bool(year and year[2]), fmt=year[1] if year else None,
             fill=GRAY if i == 4 else None)
        _put(ws, "AD%d:AE%d" % (r, r), None, fill=GRAY if i == 4 else None)
        tail = {0: ("=AB%d+AD%d" % (r, r), "#,##0"), 1: ("=SUM(D%d:AA%d)" % (r, r), "0")}.get(i)
        _put(ws, "AF%d:AG%d" % (r, r), tail[0] if tail else None, fmt=tail[1] if tail else None, fill=GRAY if i == 4 else None)
    _grid(ws, "B%d:AG%d" % (H, H + 6), outer="m", ih="t", iv="t")
    _edge(ws, "B%d:AG%d" % (H + 3, H + 3), "bottom", "m")

    # 원단위 운영 계획 — 계획 a~e · 실적 a~e(배치 시트 그 달 Sub total), 달마다 두 칸
    UH = P_UNIT_H
    _put(ws, "B%d" % (UH - 1), "원단위 운영 계획", b=True, u="single", h="left", merge=False)
    _put(ws, "B%d:C%d" % (UH, UH), None)
    for mi in range(12):
        a, b = _mc(mi)
        _put(ws, "%s%d:%s%d" % (a, UH, b, UH), "%d월" % (mi + 1))
    _put(ws, "AB%d:AC%d" % (UH, UH), "년계")
    plan_u = {x["k"]: x["plan"] for x in A["mats"]}
    _put(ws, "B%d:B%d" % (UH + 1, UH + 5), "계획")
    _put(ws, "B%d:B%d" % (UH + 6, UH + 10), "실적")
    for i, code in enumerate(UNIT_ORDER):
        for blk, r in (("p", UH + 1 + i), ("a", UH + 6 + i)):
            _put(ws, "C%d" % r, MATS[code][1], b=True, merge=False)
            for mi, z in enumerate(A["months"]):
                a, b = _mc(mi)
                if blk == "p":
                    v = plan_u.get(code)
                else:
                    v = "=IFERROR('%s'!%s%d,\"\")" % (bn, UNIT_COL[code], _t(mi)) if z["past"] else None
                _put(ws, "%s%d:%s%d" % (a, r, b, r), v, fmt="0.00")
            _put(ws, "AB%d:AC%d" % (r, r), plan_u.get(code) if blk == "p" else "=IFERROR('%s'!%s%d,\"\")" % (bn, UNIT_COL[code], YEAR_ROW),
                 fmt="0.00")
    _grid(ws, "B%d:AC%d" % (UH, UH + 10), outer="m", ih="d", iv="t")
    _edge(ws, "B%d:AC%d" % (UH, UH), "bottom", "t")
    _edge(ws, "B%d:AC%d" % (UH + 5, UH + 5), "bottom", "m")
    _edge(ws, "B%d:B%d" % (UH + 1, UH + 10), "right", "t")

    # 그래프 자료(숨긴 줄) — 달 이름 · 월 원단위 실적(표가 달마다 두 칸이라 그래프가 이어진 칸을 보게)
    for mi in range(12):
        c = CL(4 + mi)
        ws["%s%d" % (c, P_HELP)] = "%d월" % (mi + 1)
        for i, code in enumerate(UNIT_ORDER):
            ws["%s%d" % (c, P_HELP + 1 + i)] = "=%s%d" % (_mc(mi)[0], UH + 6 + i)
    ws["C%d" % P_HELP] = "그래프 자료"
    for r in range(P_HELP, P_HELP + 6):
        ws.row_dimensions[r].hidden = True

    # 그래프 둘 — 그 달 일별 생산 · 연간 월별 생산
    c1 = BarChart(); c1.type = "col"
    c1.add_data(Reference(ws, min_col=4, max_col=34, min_row=_pr(m), max_row=_pr(m)), from_rows=True, titles_from_data=False)
    c1.set_categories(Reference(ws, min_col=4, max_col=34, min_row=P_HDR, max_row=P_HDR))
    c1.series[0].graphicalProperties = GraphicalProperties(solidFill="ED7D31")
    c1.y_axis.scaling.min = 0
    _chart_common(c1, "( %d월 ) 생산량" % (m + 1), _cols_cm(ws, "B", "P"), _rows_cm(ws, 35, 48), legend=False)
    ws.add_chart(c1, "B35")
    c2 = BarChart(); c2.type = "col"
    c2.add_data(Reference(ws, min_col=4, max_col=15, min_row=P_SUM, max_row=P_SUM), from_rows=True, titles_from_data=False)
    c2.set_categories(Reference(ws, min_col=4, max_col=15, min_row=P_HELP, max_row=P_HELP))
    c2.series[0].graphicalProperties = GraphicalProperties(solidFill="4472C4")
    c2.y_axis.scaling.min = 0
    _labels(c2)
    _chart_common(c2, mk("(%d 年) CpHf 생산량" % X["year"]), _cols_cm(ws, "R", "AJ"), _rows_cm(ws, 35, 48), legend=False)
    ws.add_chart(c2, "R35")
    ws.page_setup.orientation = "landscape"
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = 1, 1
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.print_area = "A1:AK%d" % (UH + 11)


# ── 배치 시트({해}년) ────────────────────────────────────────────────────────
def _batch(ws, P, X, mk):
    A, B, C = X["A"], X["B"], X["C"]
    ws.sheet_view.showGridLines = False
    widths = {"A": 4, "B": 9, "C": 13, "M": 3, "S": 3, "AF": 3, "AG": 13, "AH": 7}
    for c in range(1, CI("AH") + 1):
        col = CL(c)
        ws.column_dimensions[col].width = widths.get(col, 10.5 if c <= CI("L") else 8.5 if c <= CI("R") else 9.5)
    for r in range(3, YEAR_ROW + 1):
        ws.row_dimensions[r].height = 15
    ws.row_dimensions[2].height = 15
    _put(ws, "B1", "%d년" % X["year"], sz=10, b=True, u="single", h="left", merge=False)
    _put(ws, "N1", "원단위", h="left", merge=False)
    # 분자량 — 수율 수식이 보는 칸
    _put(ws, "AG1", mk("HfCl4 분자량"), sz=8, color="808080", h="right", merge=False)
    _put(ws, "AH1", M_HF, sz=8, color="808080", merge=False)
    _put(ws, "AG2", mk("CpHf 분자량"), sz=8, color="808080", h="right", merge=False)
    _put(ws, "AH2", M_CP, sz=8, color="808080", merge=False)
    _put(ws, "B2", None, merge=False)
    for col, t in zip("CDEFGHIJKL", ["Batch no"] + [MATS[c][0] for c in IN_ORDER] + ["생산량", "Yield(%)", "충전량", "Yield(%)"]):
        _put(ws, "%s2" % col, mk(t), b=True, merge=False, fill=LGRAY if col == "L" else None)
    for col, code in zip("NOPQR", UNIT_ORDER):
        _put(ws, "%s2" % col, mk(MATS[code][0]), b=True, merge=False)
    _put(ws, "T2:Y2", mk(B["name"]), b=True)
    _put(ws, "Z2:AE2", mk(C["name"]), b=True)
    for c0 in ("T", "Z"):
        for j, t in enumerate(["Batch no", "CRUDE", "생산량", "Yield(%)", "충전량", "Yield(%)"]):
            col = CL(CI(c0) + j)
            _put(ws, "%s3" % col, t, b=True, merge=False, fill=LGRAY if j == 5 else None)
    theory = lambda g: "(%s/$AH$1*$AH$2)" % g
    for mi in range(12):
        s, t = _s(mi), _t(mi)
        rows = [r for r in A["rows"] if r["m"] == mi]
        normal = [r for r in rows if not r["rework"]][:NORMAL]
        rework = [r for r in rows if r["rework"]][:REWORK]
        X["normal_n"][mi] = len(normal)
        _put(ws, "B%d:B%d" % (s, t - 1), "%d월" % (mi + 1), b=True)
        place = [(s + i, r) for i, r in enumerate(normal)] + [(s + NORMAL + i, r) for i, r in enumerate(rework)]
        filled = dict(place)
        for rr in range(s, t):
            r = filled.get(rr)
            _put(ws, "C%d" % rr, mk(r["id"]) if r else None, merge=False)
            for code in IN_ORDER:
                col = IN_COL[code]
                v = r["inp"].get(code) if (r and not r["rework"]) else None
                _put(ws, "%s%d" % (col, rr), v, merge=False, fmt="0.00" if col == "H" else "#,##0", h="right")
            _put(ws, "I%d" % rr, r["prod"] if r else None, merge=False, fmt="0.0", h="right")
            _put(ws, "K%d" % rr, r["fill"] if r else None, merge=False, fmt="0", h="right")
            _put(ws, "J%d" % rr, '=IFERROR(I%d/%s,"")' % (rr, theory("G%d" % rr)), merge=False, fmt="0.0%", h="right")
            _put(ws, "L%d" % rr, '=IFERROR(K%d/%s,"")' % (rr, theory("G%d" % rr)), merge=False, fmt="0%", b=True, fill=LGRAY, h="right")
            for code in UNIT_ORDER:
                _put(ws, "%s%d" % (UNIT_COL[code], rr), '=IFERROR(%s%d/I%d,"")' % (IN_COL[code], rr, rr), merge=False, fmt="0.00", h="right")
        # Sub total — 합 · 수율(생산 합 ÷ 이론 합, 재생품 포함) · 원단위(원료 넣은 배치만)
        _put(ws, "C%d" % t, "Sub total", b=True, merge=False, h="left")
        for col in "DEFGHIK":
            _put(ws, "%s%d" % (col, t), "=SUM(%s%d:%s%d)" % (col, s, col, t - 1), b=True, merge=False,
                 fmt="0.0" if col in "IK" else "#,##0", h="right")
        _put(ws, "J%d" % t, '=IFERROR(I%d/%s,"")' % (t, theory("G%d" % t)), b=True, merge=False, fmt="0.0%", h="right")
        _put(ws, "L%d" % t, '=IFERROR(K%d/%s,"")' % (t, theory("G%d" % t)), b=True, merge=False, fmt="0.0%", fill=LGRAY, h="right")
        for code in UNIT_ORDER:
            ic = IN_COL[code]
            _put(ws, "%s%d" % (UNIT_COL[code], t), '=IFERROR(SUM(%s%d:%s%d)/SUM(I%d:I%d),"")' % (ic, s, ic, s + NORMAL - 1, s, s + NORMAL - 1),
                 b=True, merge=False, fmt="0.00", h="right")
        _grid(ws, "B%d:L%d" % (s, t), outer="m", ih="d", iv="t")
        _edge(ws, "B%d:L%d" % (t - 1, t - 1), "bottom", "t")
        _grid(ws, "N%d:R%d" % (s, t), outer="m", ih="t", iv="t")
        # 정제품 — 원료(CRUDE) · 생산 · 수율 · 충전 · 충전 수율
        for p, c0 in ((B, "T"), (C, "Z")):
            cs = [CL(CI(c0) + j) for j in range(6)]
            prow_ = [r for r in p["rows"] if r["m"] == mi][:NORMAL]
            d0 = s + 1 if mi == 0 else s
            for i in range(t - d0):
                rr = d0 + i
                r = prow_[i] if i < len(prow_) else None
                _put(ws, "%s%d" % (cs[0], rr), mk(r["id"]) if r else None, merge=False)
                _put(ws, "%s%d" % (cs[1], rr), r["inp"]["CRUDE"] if r else None, merge=False, fmt="0.0", h="right")
                _put(ws, "%s%d" % (cs[2], rr), r["prod"] if r else None, merge=False, fmt="0.0", h="right")
                _put(ws, "%s%d" % (cs[3], rr), '=IFERROR(%s%d/%s%d,"")' % (cs[2], rr, cs[1], rr), merge=False, fmt="0.0%", h="right")
                _put(ws, "%s%d" % (cs[4], rr), r["fill"] if r else None, merge=False, fmt="0.0", h="right")
                _put(ws, "%s%d" % (cs[5], rr), '=IFERROR(%s%d/%s%d,"")' % (cs[4], rr, cs[1], rr), merge=False, fmt="0.0%", b=True, fill=LGRAY, h="right")
            _put(ws, "%s%d" % (cs[0], t), "Sub total", b=True, merge=False, h="left")
            for j in (1, 2, 4):
                _put(ws, "%s%d" % (cs[j], t), "=SUM(%s%d:%s%d)" % (cs[j], d0, cs[j], t - 1), b=True, merge=False, fmt="0.0", h="right")
            _put(ws, "%s%d" % (cs[3], t), '=IFERROR(%s%d/%s%d,"")' % (cs[2], t, cs[1], t), b=True, merge=False, fmt="0.0%", h="right")
            _put(ws, "%s%d" % (cs[5], t), '=IFERROR(%s%d/%s%d,"")' % (cs[4], t, cs[1], t), b=True, merge=False, fmt="0.0%", fill=LGRAY, h="right")
            _grid(ws, "%s%d:%s%d" % (cs[0], s if mi else 2, cs[5], t), outer="m", ih="d", iv="t")
            _edge(ws, "%s%d:%s%d" % (cs[0], t - 1, cs[5], t - 1), "bottom", "t")
    # 연 합계 — 달 Sub total 의 합
    Y = YEAR_ROW
    subs = [_t(i) for i in range(12)]
    _put(ws, "C%d" % Y, "%d년 합계" % X["year"], b=True, merge=False, h="left")
    for col in "DEFGHIK":
        _put(ws, "%s%d" % (col, Y), "=SUM(%s)" % ",".join("%s%d" % (col, r) for r in subs), b=True, merge=False,
             fmt="0.0" if col in "IK" else "#,##0", h="right")
    _put(ws, "J%d" % Y, '=IFERROR(I%d/%s,"")' % (Y, theory("G%d" % Y)), b=True, merge=False, fmt="0.0%", h="right")
    _put(ws, "L%d" % Y, '=IFERROR(K%d/%s,"")' % (Y, theory("G%d" % Y)), b=True, merge=False, fmt="0.0%", fill=LGRAY, h="right")
    for code in UNIT_ORDER:
        ic = IN_COL[code]
        num = ",".join("%s%d:%s%d" % (ic, _s(i), ic, _s(i) + NORMAL - 1) for i in range(12))
        den = ",".join("I%d:I%d" % (_s(i), _s(i) + NORMAL - 1) for i in range(12))
        _put(ws, "%s%d" % (UNIT_COL[code], Y), '=IFERROR(SUM(%s)/SUM(%s),"")' % (num, den), b=True, merge=False, fmt="0.00", h="right")
    for p, c0 in ((B, "T"), (C, "Z")):
        cs = [CL(CI(c0) + j) for j in range(6)]
        _put(ws, "%s%d" % (cs[0], Y), "%d년 합계" % X["year"], b=True, merge=False, h="left")
        for j in (1, 2, 4):
            _put(ws, "%s%d" % (cs[j], Y), "=SUM(%s)" % ",".join("%s%d" % (cs[j], r) for r in subs), b=True, merge=False, fmt="0.0", h="right")
        _put(ws, "%s%d" % (cs[3], Y), '=IFERROR(%s%d/%s%d,"")' % (cs[2], Y, cs[1], Y), b=True, merge=False, fmt="0.0%", h="right")
        _put(ws, "%s%d" % (cs[5], Y), '=IFERROR(%s%d/%s%d,"")' % (cs[4], Y, cs[1], Y), b=True, merge=False, fmt="0.0%", fill=LGRAY, h="right")
        _grid(ws, "%s%d:%s%d" % (cs[0], Y, cs[5], Y), outer="m")
    _grid(ws, "B%d:L%d" % (Y, Y), outer="m")
    _grid(ws, "N%d:R%d" % (Y, Y), outer="m")
    _grid(ws, "B2:L2", outer="m", ih="t", iv="t")
    _grid(ws, "N2:R2", outer="m", ih="t", iv="t")
    ws.freeze_panes = "C3"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = 1, 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True


def build(P, mk=None, day=None):
    """P = plant.build() 결과(가리기 전) · mk = 글자를 가리는 함수(마스킹이 켜졌을 때) · day = 보고 날짜(기본 오늘).
       돌려주는 것: (xlsx 바이트, 파일 이름)"""
    mk = mk or (lambda s: s)
    prods = {p["code"]: p for p in P["products"]}
    day = day or datetime.date.fromisoformat(P["today"])
    year = P["year"]
    m = max(0, min(int(P["cur"]), len(P["months"]) - 1))
    if day.year == year:
        m = max(0, min(day.month - 1, int(P["cur"])))
    wb = Workbook()
    wb._fonts = IndexedList([BASE_FONT])
    wb._named_styles["Normal"].font = copy(BASE_FONT)
    wb.loaded_theme = THEME
    ws_d = wb.active
    ws_d.title = "Daily Report"
    ws_u = wb.create_sheet("Utility")
    ws_p = wb.create_sheet("생산실적")
    ws_b = wb.create_sheet("%d년" % year)
    X = dict(A=prods["A"], B=prods["B"], C=prods["C"], all=[p for p in P["products"]], m=m, year=year, date=day,
             bn=ws_b.title, pn=ws_p.title, ws_p=ws_p, ws_b=ws_b, normal_n=[0] * 12)
    _batch(ws_b, P, X, mk)          # 먼저 — 일일 보고 그래프가 그 달 배치 줄 수를 본다
    _prod(ws_p, P, X, mk)
    _util(ws_u, P, X, mk)
    _daily(ws_d, P, X, mk)
    wb.calculation.fullCalcOnLoad = True
    wb.active = 0
    bio = io.BytesIO()
    wb.save(bio)
    return bio.getvalue(), "6공장_Daily_Report_%s.xlsx" % day.isoformat()
