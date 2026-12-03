# -*- coding: utf-8 -*-
"""공정 구간(substep) SPC(통계적 공정 관리) 더미 데이터 — CSV 백엔드.

이 파일이 하는 일:
① 스텝(반응1·반응2·필터·용매제거·정제 4차수·충진)을 각각 여러 '구간(phase)'으로 쪼개서,
   구간마다 소요시간(h)·온도 상/하한(℃)·유량 상/하한(kg/h) 스펙(관리한계)을 정의한다.
   예) 반응1 = SV-90/RB-20/AD-30 투입 → 저온숙성 → 승온 → 탈기 → MX-40투입 → 온숙성.
② 데이터 출처는 실측 트렌드(반응1·반응2·필터·용매제거·정제 모니터링 화면)를 참고한 더미값이며,
   `data/process_spec.csv`가 없으면 기동 시 이 파일 하단의 _SEED를 1회 시드하고, 이후엔 CSV만 읽는다.
   (CSV를 지우면 다음 기동 때 재시드된다.)
③ build()의 결과가 대시보드 '가동 중 설비' 카드를 클릭했을 때 뜨는 세부공정 그래프의 근거 데이터다.
   온도는 빨간선(상/하한), 유량은 파란선으로 그려지며, 유량은 실제로 피딩·여과·유출이 일어나는
   구간에만 값을 크게 잡아 그래프가 비어 보이지 않도록 했다.
컬럼: step(스텝) · phase(구간) · dur_h(소요시간) · temp_lo/temp_hi(온도℃) · flow_lo/flow_hi(유량kg/h) · note
"""
import os
import re
import csv
import safe_io   # CSV 저장은 임시파일+원자 교체(쓰다 실패해도 반쪽 파일을 안 남긴다)

# ════════ [1] 경로·CSV 헤더 정의 ════════
DIR = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(DIR, "data")
CSV = os.path.join(DATA, "process_spec.csv")  # 스텝별 phase 스펙이 저장되는 CSV 파일 경로

HEADER = ['step', 'phase', 'dur_h', 'temp_lo', 'temp_hi', 'flow_lo', 'flow_hi', 'cond', 'cond_tag', 'note']   # CSV 열 제목(순서 포함)
# 사람이 설정 화면에서 고친 구간 조건 — 저장소 문서. {"공정|구간": {dur_h, temp_lo, temp_hi, flow_lo, flow_hi, cond}}
#   CSV 는 **기본값**(현장 판정 기준 문서와 `_check_stage_rules` 가 대조하는 원본)이고, 고친 값은 저장소에 산다 —
#   CSV 를 고치면 그 대조가 기본값을 못 보고, 사람이 고치는 값은 저장소에 둔다는 규칙과도 어긋난다.
SPEC_DOC = "step_spec"
SPEC_FIELDS = ('dur_h', 'temp_lo', 'temp_hi', 'flow_lo', 'flow_hi')
# 관리범위 — {"공정|구간": {계기 열쇠: [하한, 상한] | None}}. 기본값(CSV 의 온도·유량)과 다른 칸만. None = 그 구간에는 그 계기의
#   관리범위가 없다(승온처럼 값이 지나가는 구간 — 현장: "관리범위가 필요 없는 구간도 있다"). 그래프의 관리범위 선·점수·이탈과
#   공정 데이터 탭의 이탈 판정이 이 값을 본다. 온도·유량 말고 다른 계기(LT·압력·무게 …)도 열쇠로 적는다.
LIMIT_DOC = "graph_limits"

# ════════ [1-b] 공정 단위 배치 판정 규칙 ════════
# 구간이 아니라 **배치 자체**가 언제 시작하고 어떻게 묶이는지. 설비 판정 프로그램이 쓰는 기준과 같다.
#   merge_h = 인접한 두 배치 간격이 이보다 짧으면 한 배치로 합친다(짧은 정지로 배치가 쪼개지는 것 방지).
#   min_min = 조건을 만족한 상태가 이만큼 이어져야 배치로 인정한다.
# 이 값들을 화면에 함께 두는 이유 — 간트에서 막대가 둘로 갈렸을 때 '기록이 이상한 것'인지
#   '원래 병합 기준이 그런 것'인지 이 표를 봐야 갈린다.
# ── 설비 태그 — 곡선을 어느 계기에서 읽나 ────────────────────────────────
# DT 가 준 [실시간 모니터링 항목] 표 넉 장을 **그대로** 옮긴 것이다. 추측한 이름은 없다.
#   공정이 어느 것인지는 그 표의 왼쪽 묶음이 정해 준 것이고, 태그 번호와도 맞는다
#   (H01x=원료 공급 · H02x=반응기1 · H03x=필터 · H04x=반응기2 · H05x=용매제거/Pre · H06x~H08x=1~3차정제).
#
# **여기 있는 것은 처음 한 번 심을 기본값이고, 그 뒤로는 저장소 값이 진짜다**(설정 > 기타에서 고친다).
#   서버와 수집기가 둘 다 이 정의를 읽으므로 한자리에 둔다 — 두 곳에 적으면 화면이 보여 주는
#   태그와 실제로 읽는 태그가 갈라진다.
#
# axis = 그래프에서 어느 자로 잴지.
#   temp  왼쪽 축(℃)   ·  flow  오른쪽 축(kg/h)  ·  mass  옅은 면(kg)
#   level 오른쪽 축(%)  ·  press 오른쪽 축(bar)
# show = 처음에 켜 둘 것. 나머지는 그래프 위 단추로 켠다 — 한 공정에 계기가 열 개가 넘어
#   전부 그리면 못 읽는 그림이 된다.
TREND_SERIES = [
    # ── 1차합성 (반응기 R-H021 A/B · 원료 공급 H01x) ──
    dict(step='1차합성', line='A', key='temp',   name='반응기 온도',     tag='TICH021A',  unit='℃',   axis='temp',  show=1),
    dict(step='1차합성', line='B', key='temp',   name='반응기 온도',     tag='TICH021B',  unit='℃',   axis='temp',  show=1),
    dict(step='1차합성', line='A', key='flow',   name='DMA 유량',       tag='FIQH014',   unit='kg/h', axis='flow',  show=1),
    dict(step='1차합성', line='B', key='flow',   name='DMA 유량',       tag='FIQH015',   unit='kg/h', axis='flow',  show=1),
    dict(step='1차합성', line='',  key='fq_hex', name='Hexane 적산',    tag='FIQH011',   unit='kg',   axis='mass',  show=0),
    dict(step='1차합성', line='',  key='fq_bu',  name='n-BuLi 적산',    tag='FIQH012',   unit='kg',   axis='mass',  show=0),
    dict(step='1차합성', line='A', key='level',  name='반응기 LT',      tag='LIH021A',   unit='%',    axis='level', show=0),
    dict(step='1차합성', line='B', key='level',  name='반응기 LT',      tag='LIH021B',   unit='%',    axis='level', show=0),
    dict(step='1차합성', line='A', key='press',  name='반응기 압력',     tag='PICH021A',  unit='bar',  axis='press', show=0),
    dict(step='1차합성', line='B', key='press',  name='반응기 압력',     tag='PICH021B',  unit='bar',  axis='press', show=0),
    dict(step='1차합성', line='',  key='mass',   name='DMA 무게',       tag='WIH011',    unit='kg',   axis='mass',  show=0),
    # ── 2차합성 (반응기 R-H041 A/B · CpH 탱크 T-H041) ──
    #   유량이 호기 없이 하나인 이유: T-H041(CpH 저장탱크)에서 반응기 A·B 로 **이송**하는데
    #   계기가 그 공급 라인 하나에 달려 있다. 온도는 반응기 안의 값이라 호기별이다.
    dict(step='2차합성', line='A', key='temp',   name='반응기 온도',     tag='TICH041A',  unit='℃',   axis='temp',  show=1),
    dict(step='2차합성', line='B', key='temp',   name='반응기 온도',     tag='TICH041B',  unit='℃',   axis='temp',  show=1),
    dict(step='2차합성', line='',  key='flow',   name='CpH 유량',       tag='FICH041',   unit='kg/h', axis='flow',  show=1),
    dict(step='2차합성', line='A', key='level',  name='반응기 LT',      tag='LIH041A',   unit='%',    axis='level', show=0),
    dict(step='2차합성', line='B', key='level',  name='반응기 LT',      tag='LIH041B',   unit='%',    axis='level', show=0),
    dict(step='2차합성', line='A', key='press',  name='반응기 압력',     tag='PIH041A',   unit='bar',  axis='press', show=0),
    dict(step='2차합성', line='B', key='press',  name='반응기 압력',     tag='PIH041B',   unit='bar',  axis='press', show=0),
    dict(step='2차합성', line='',  key='press2', name='T-H041 압력',    tag='PIH042',    unit='bar',  axis='press', show=0),
    # ── 필터 — 온도·유량 계기가 없다. 레벨과 압력이 이 공정의 값이다. ──
    dict(step='필터', line='', key='level',  name='T-H031 LT',    tag='LIH031', unit='%',   axis='level', show=1),
    dict(step='필터', line='', key='level2', name='T-H033 LT',    tag='LIH033', unit='%',   axis='level', show=1),
    dict(step='필터', line='', key='press',  name='필터 압력',      tag='PIH035', unit='bar', axis='press', show=0),
    dict(step='필터', line='', key='rpm',    name='교반기 회전수',   tag='AH031A', unit='RPM', axis='rpm',   show=0),
    # ── 용매제거 ──
    dict(step='용매제거', line='', key='level',  name='T-H051 LT',   tag='LIH051',   unit='%',   axis='level', show=1),
    dict(step='용매제거', line='', key='temp',   name='T-H051 온도',  tag='TICH051',  unit='℃',   axis='temp',  show=1),
    dict(step='용매제거', line='', key='level2', name='T-H052 LT',   tag='LIH052',   unit='%',   axis='level', show=1),
    #   진공이라 압력 단위가 **Torr** 다(설비 화면 범례). bar 로 적어 두면 같은 숫자가 다른 뜻이 된다.
    dict(step='용매제거', line='', key='press',  name='T-H051 압력',  tag='PICH051',  unit='Torr', axis='press', show=0),
    dict(step='용매제거', line='', key='mv_t',   name='온도 제어 출력', tag='TICH051_MV', unit='%', axis='level', show=0),
    #   **진공밸브 개도가 곧 압력 제어 출력이다.** 따로 있는 태그(PCV-H051)가 아니라 이것 하나다.
    dict(step='용매제거', line='', key='mv_p',   name='진공밸브 개도',  tag='PICH051_MV', unit='%', axis='level', show=0),
    #   교반기 AH051A_PV — 현장이 알려 준 이름(2026-10-22). 공정 현황 그림의 교반이 이 값을 따른다(없거나 값이 안 오면 배치가 돌 때 돈다)
    dict(step='용매제거', line='', key='rpm',    name='교반기 회전수',   tag='AH051A_PV',  unit='RPM', axis='rpm', show=0),
    # ── Pre정제 ──
    dict(step='Pre정제', line='', key='temp',      name='정제기 내부온도',   tag='TICH057', unit='℃',   axis='temp', show=1),
    dict(step='Pre정제', line='', key='top',       name='탑온도',          tag='TIH0510', unit='℃',   axis='temp', show=1),
    dict(step='Pre정제', line='', key='cond',      name='Condenser 하부', tag='TIH0511', unit='℃',   axis='temp', show=0),
    dict(step='Pre정제', line='', key='flow',      name='유량',            tag='FICH053', unit='kg/h', axis='flow', show=1),
    dict(step='Pre정제', line='', key='mass',      name='정제기 무게',      tag='WIH056',  unit='kg',   axis='mass', show=1),
    dict(step='Pre정제', line='', key='mass_main', name='본류탱크 무게',    tag='WIH057',  unit='kg',   axis='mass', show=0),
    dict(step='Pre정제', line='', key='mv',        name='온도 제어 출력',   tag='TICH057_MV', unit='%', axis='level', show=0),
    #   **교반기 이름에는 규칙이 없다** — 정제는 SICAH0x1, 필터는 AH031A, 여기는 A-130 이다.
    #   설비 화면 범례를 보고 적는 수밖에 없다(번호로 유추하면 없는 태그를 뒤진다).
    dict(step='Pre정제', line='', key='rpm',       name='교반기 회전수',    tag='A-130',      unit='RPM', axis='rpm', show=0),
    # ── 1차정제 ──
    dict(step='1차정제', line='', key='temp',      name='정제기 내부온도',   tag='TICH061', unit='℃',   axis='temp', show=1),
    dict(step='1차정제', line='', key='top',       name='탑온도',          tag='TIH065',  unit='℃',   axis='temp', show=1),
    dict(step='1차정제', line='', key='cond',      name='Condenser 하부', tag='TICH067', unit='℃',   axis='temp', show=0),
    dict(step='1차정제', line='', key='flow',      name='유량',            tag='FIQH062', unit='kg/h', axis='flow', show=1),
    dict(step='1차정제', line='', key='mass',      name='정제기 무게',      tag='WIH061',  unit='kg',   axis='mass', show=1),
    dict(step='1차정제', line='', key='mass_main', name='본류탱크 무게',    tag='WIH063',  unit='kg',   axis='mass', show=0),
    dict(step='1차정제', line='', key='mass_lead', name='초류탱크 무게',    tag='WIH062',  unit='kg',   axis='mass', show=0),
    dict(step='1차정제', line='', key='rpm',       name='교반기 회전수',    tag='SICAH061', unit='RPM', axis='rpm',   show=0),
    dict(step='1차정제', line='', key='mv',        name='온도 제어 출력',   tag='TICH061_MV', unit='%', axis='level', show=0),
    # ── 2차정제 ──
    dict(step='2차정제', line='', key='temp',      name='정제기 내부온도',   tag='TICH071',  unit='℃',   axis='temp', show=1),
    dict(step='2차정제', line='', key='top',       name='탑온도',          tag='TIH075',   unit='℃',   axis='temp', show=1),
    dict(step='2차정제', line='', key='cond',      name='Condenser 하부', tag='TICH071D', unit='℃',   axis='temp', show=0),
    dict(step='2차정제', line='', key='flow',      name='Product 유량',   tag='FICH072',  unit='kg/h', axis='flow', show=1),
    dict(step='2차정제', line='', key='reflux',    name='Reflux 유량',    tag='FICH073',  unit='kg/h', axis='flow', show=1),
    dict(step='2차정제', line='', key='mass',      name='정제기 무게',      tag='WIH071',   unit='kg',   axis='mass', show=1),
    dict(step='2차정제', line='', key='mass_main', name='본류탱크 무게',    tag='WIH073',   unit='kg',   axis='mass', show=0),
    dict(step='2차정제', line='', key='mass_lead', name='초류탱크 무게',    tag='WIH072',   unit='kg',   axis='mass', show=0),
    dict(step='2차정제', line='', key='rpm',       name='교반기 회전수',    tag='SICAH071', unit='RPM', axis='rpm',   show=0),
    dict(step='2차정제', line='', key='mv',        name='온도 제어 출력',   tag='TICH071_MV', unit='%', axis='level', show=0),
    # ── 3차정제 ──
    dict(step='3차정제', line='', key='temp',      name='정제기 내부온도',   tag='TICH081',  unit='℃',   axis='temp', show=1),
    dict(step='3차정제', line='', key='top',       name='탑온도',          tag='TIH085',   unit='℃',   axis='temp', show=1),
    dict(step='3차정제', line='', key='cond',      name='Condenser 하부', tag='TICH081D', unit='℃',   axis='temp', show=0),
    dict(step='3차정제', line='', key='flow',      name='Product 유량',   tag='FICH082',  unit='kg/h', axis='flow', show=1),
    dict(step='3차정제', line='', key='reflux',    name='Reflux 유량',    tag='FICH083',  unit='kg/h', axis='flow', show=1),
    dict(step='3차정제', line='', key='mass',      name='정제기 무게',      tag='WIH081',   unit='kg',   axis='mass', show=1),
    dict(step='3차정제', line='', key='mass_main', name='본류탱크 무게',    tag='WIH083',   unit='kg',   axis='mass', show=0),
    dict(step='3차정제', line='', key='mass_lead', name='초류탱크 무게',    tag='WIH082',   unit='kg',   axis='mass', show=0),
    dict(step='3차정제', line='', key='rpm',       name='교반기 회전수',    tag='SICAH081', unit='RPM', axis='rpm',   show=0),
    dict(step='3차정제', line='', key='mv',        name='온도 제어 출력',   tag='TICH081_MV', unit='%', axis='level', show=0),
    # ── 충진 (충진 탱크 T-H101) — 무게로 충진 구간을 정한다(FILL_RULE). 원시 태그 이름은 무게 태그 관례(WIH+탱크 번호)로 둔 것이라
    #   사내에서 다르면 설정 › 기타 › 설비 태그 이름에서 고친다('사내 DB' 칸이 없음이면 이름이 다른 것)
    dict(step='충진', line='', key='mass',      name='충진 탱크 무게',   tag='WIH101',  unit='kg',  axis='mass',  show=1),
]

# **DB 에 없던 옛 기본값 → 바른 이름.** (공정, 호기, 계기) 자리의 값이 왼쪽 그대로일 때만 바꾼다 —
#   사람이 다른 이름으로 고쳐 두었으면 그것이 이긴다. 근거는 사내망 `--probe`(옛 이름은 '없음')와
#   합성 집계의 category(`TICH021A_MEAN` — 접미사 앞이 곧 태그 이름).
# **없는 계기라 지울 줄.** 기본값에서 뺀 것만으로는 이미 심어 둔 저장소에 그대로 남아,
#   다음 수집 때도 DB 를 헛되이 뒤지고 '없는 태그' 목록에 계속 뜬다.
TAG_DROP = {('용매제거', '', 'valve')}

# **처음 켜짐(show) 기본값이 바뀐 줄.** 저장소에 옛 기본값 그대로 있으면 새 값으로(사람이 바꿔 둔 값은 그대로 — 옛 기본값과 다르다).
#   근거 = 현장의 옛 그래프 범례(꺼진 태그는 회색으로 두고 누르면 그려진다): 1차합성 WIH011 · 필터 PIH035 는 꺼져 있다.
SHOW_FIX = {
    ('1차합성', '', 'mass'): (1, 0),
    ('필터', '', 'press'): (1, 0),
    # 정제 — 현장 그래프(graph version 25.11, 2026-10-28)의 범례와 같게: 본류탱크 무게(WIH0x3·WIH057)는 꺼 두고, 2·3차정제의 Reflux 유량(FICH073·083)은 켜 둔다
    ('Pre정제', '', 'mass_main'): (1, 0),
    ('1차정제', '', 'mass_main'): (1, 0),
    ('2차정제', '', 'mass_main'): (1, 0),
    ('2차정제', '', 'reflux'): (0, 1),
    ('3차정제', '', 'mass_main'): (1, 0),
    ('3차정제', '', 'reflux'): (0, 1),
}

TAG_FIX = {
    ('1차합성', 'A', 'temp'): ('TICH021A1', 'TICH021A'),
    ('1차합성', 'B', 'temp'): ('TICH021B1', 'TICH021B'),
    ('2차합성', 'A', 'temp'): ('TICH041A1', 'TICH041A'),
    ('2차합성', 'B', 'temp'): ('TICH041B1', 'TICH041B'),
    ('1차정제', '',  'flow'): ('FICH062', 'FIQH062'),
    ('용매제거', '', 'rpm'):  ('A-051', 'AH051A_PV'),      # 10/21 반입본에 먼저 넣었던 이름(현장이 10/22 에 바로잡음)
}


def merge_series(saved, default=None):
    """저장해 둔 계열 목록에 **기본값에만 있는 계열을 더해** 돌려준다.

    계기를 새로 알게 되면(문서를 다시 읽거나 현장에서 알려 주면) 기본값에 한 줄이 늘지만,
    저장소에 이미 심어 둔 목록이 이기므로 화면에는 영영 안 나타난다. 사람이 고친 줄은
    그대로 두고 **없는 계열만** 더한다 — 열쇠는 (공정, 호기, 계기)다.
    """
    base = TREND_SERIES if default is None else default
    if not isinstance(saved, list) or not saved:
        return list(base)
    saved = [r for r in saved if not (isinstance(r, dict) and
             (str(r.get('step')), str(r.get('line') or ''), str(r.get('key'))) in TAG_DROP
             and str(r.get('tag') or '') == 'PCV-H051')]
    for r in saved:                      # 틀린 기본값 그대로인 줄만 바로잡는다
        if not isinstance(r, dict):
            continue
        fix = TAG_FIX.get((str(r.get('step')), str(r.get('line') or ''), str(r.get('key'))))
        if fix and str(r.get('tag') or '') == fix[0]:
            r['tag'] = fix[1]
    for r in saved:                      # 처음 켜짐 기본값이 바뀐 줄 — 옛 기본값 그대로일 때만
        if not isinstance(r, dict):
            continue
        sf = SHOW_FIX.get((str(r.get('step')), str(r.get('line') or ''), str(r.get('key'))))
        if sf and int(r.get('show') or 0) == sf[0]:
            r['show'] = sf[1]
    have = {(str(r.get('step')), str(r.get('line') or ''), str(r.get('key'))) for r in saved
            if isinstance(r, dict)}
    add = [d for d in base
           if (str(d.get('step')), str(d.get('line') or ''), str(d.get('key'))) not in have]
    out = list(saved) + add if add else list(saved)
    # **기본값 순서로 세운다** — 그래프 범례가 이 순서다(현장의 옛 범례와 같게). 기본값에 없는 줄(사람이 더한 것)은 그 공정 끝에
    _ix = {(str(d.get('step')), str(d.get('line') or ''), str(d.get('key'))): i for i, d in enumerate(base)}
    _st = {}
    for d in base:
        _st.setdefault(str(d.get('step')), len(_st))
    return sorted(out, key=lambda r: ((_st.get(str(r.get('step')), 999), _ix.get((str(r.get('step')), str(r.get('line') or ''), str(r.get('key'))), 10 ** 6))
                                      if isinstance(r, dict) else (999, 10 ** 6)))


# 배치번호 태그 — 구간 판정 문서의 To-Be 열 그대로
TREND_BATCH = [
    dict(step='1차합성', line='A', tag='RH021AMDWDT02'),
    dict(step='1차합성', line='B', tag='RH021BMDWDT02'),
    dict(step='2차합성', line='A', tag='RH041AMDWDT02'),
    dict(step='2차합성', line='B', tag='RH041BMDWDT02'),
    dict(step='필터',    line='',  tag='FILTMDWDT02'),
    dict(step='용매제거', line='',  tag='SOLVMDWDT02'),
    dict(step='Pre정제', line='',  tag='BDA3PREMDWDT02'),
    dict(step='1차정제', line='',  tag='BDA3VAC1MDWDT02'),
    dict(step='2차정제', line='',  tag='BDA3VAC2MDWDT02'),
    dict(step='3차정제', line='',  tag='BDA3VAC3MDWDT02'),
]

# ── 배치 기록 태그 — 작업자가 설비 화면에 적는 값(초류 리턴·추가 CAN·Flushing·CpH 투입·충진) ──
#   DT 가 준 목록(2026-10-21 'CpHf 신규 TAG 28종 — EDC 적재 위치') 그대로. 원시 표 모양은 다른 태그와 같다(TAG_ID · TIME_STAMP · TAG_VALUE).
#   **배치가 그 설비를 쓰는 동안 적힌 값이 그 배치의 것이다**(현장 2026-10-21). 수집기가 값이 바뀐 자리(1분 넘게 유지된 값)를 읽어
#   그 시각에 그 설비를 쓰던 기록에 붙인다(`batch_entries`). 표 이름까지 받아 두어 찾기 없이 바로 묻는다 — 충진 두 태그는 전용 표가 없어
#   3차정제 표(P3_CPHF_P3)에 함께 쌓인다(TAG_ID 가 달라 섞이지 않는다). 저장소 문서 `entry_tags` 가 있으면 그것이 이긴다(설정 › 기타에서 고친다).
#   field = batch(어느 배치의 것인가 — 글자) · kg(무게).
ENTRY_KINDS = {'rret': '초류 리턴', 'can': '추가 CAN', 'flush': 'Flushing', 'cph': 'CpH 투입', 'fill': '충진'}


def _entry_seed():
    rows = []
    # 초류 리턴 무게 태그는 Pre정제만 '_RBATCH_WT_WT', 1·2·3차정제는 '_RBATCHNO_WT_WT' — DT 목록에 적힌 그대로(규칙으로 맞추지 않는다)
    for st, tk, tb, rwt in (('Pre정제', 'TH056', 'P3_CPHF_PRE', '_RBATCH_WT_WT'), ('1차정제', 'TH061', 'P3_CPHF_P1', '_RBATCHNO_WT_WT'),
                            ('2차정제', 'TH071', 'P3_CPHF_P2', '_RBATCHNO_WT_WT'), ('3차정제', 'TH081', 'P3_CPHF_P3', '_RBATCHNO_WT_WT')):
        rows += [dict(step=st, line='', kind='rret', field='batch', tag=tk + '_RBATCHNO_RBATCHNO', table=tb),
                 dict(step=st, line='', kind='rret', field='kg', tag=tk + rwt, table=tb),
                 dict(step=st, line='', kind='can', field='batch', tag=tk + '_ADDBATCHNO_ADDBATCHNO', table=tb),
                 dict(step=st, line='', kind='can', field='kg', tag=tk + '_ADDBATCH_WT_WT', table=tb),
                 dict(step=st, line='', kind='flush', field='kg', tag=tk + '_FLUSHING_WT_WT', table=tb)]
    rows += [dict(step='충진', line='', kind='fill', field='batch', tag='TH101_BATCHNO_BATCHNO', table='P3_CPHF_P3'),
             dict(step='충진', line='', kind='fill', field='kg', tag='TH101_BATCH_WT_WT', table='P3_CPHF_P3')]
    for ln in ('A', 'B'):
        rows += [dict(step='2차합성', line=ln, kind='cph', field='kg', tag='CPH%sFEED_WT_WT' % ln, table='P3_CPHF_TH041'),
                 dict(step='2차합성', line=ln, kind='rret', field='batch', tag='CPH%s_RBATCHNO_RBATCHNO' % ln, table='P3_CPHF_TH041'),
                 dict(step='2차합성', line=ln, kind='rret', field='kg', tag='CPH%s_RBATCH_WT_WT' % ln, table='P3_CPHF_TH041')]
    return rows


ENTRY_TAGS = _entry_seed()
# 옛 기본값으로 잘못 적었던 이름 → DT 목록의 이름. 저장소(설정 › 기타 '배치 기록 태그')에 옛 이름 그대로 남은 줄도 읽을 때 고친다
#   (사람이 다른 이름으로 고친 줄은 그대로). 1·2·3차정제 초류 리턴 무게를 Pre정제 꼴로 적어 사내에서 값이 하나도 안 왔다(현장 2026-10-21).
ENTRY_TAG_FIX = {'TH061_RBATCH_WT_WT': 'TH061_RBATCHNO_WT_WT', 'TH071_RBATCH_WT_WT': 'TH071_RBATCHNO_WT_WT',
                 'TH081_RBATCH_WT_WT': 'TH081_RBATCHNO_WT_WT'}
ENTRY_PAIR_MIN = 30      # 한 번 적은 묶음 — 이 시간(분) 안에 적힌 배치·무게는 한 줄(같은 칸을 그 안에 다시 적으면 고친 것으로 본다)
ENTRY_NONE = {'', 'NAN', 'NULL', 'NONE', '0', '0.0', '-', '--'}   # 빈 값·지운 값 — 적은 것으로 안 친다


def entry_defs(doc=None):
    """배치 기록 태그 — 저장소 문서(사람이 고친 것)가 있으면 그것, 없으면 기본값. 줄마다 step·line·kind·field·tag·table."""
    rows = doc if isinstance(doc, list) and doc else ENTRY_TAGS
    out = []
    for r in rows:
        tg = (r.get('tag') or '').strip() if isinstance(r, dict) else ''
        if tg:
            out.append(dict(r, tag=ENTRY_TAG_FIX.get(tg, tg)))
    return out


def entry_lane(step, line):
    """배치 기록의 공정·호기 → 설비(간트 줄)."""
    if step == '2차합성':
        return 'R2_' + (line or 'A')
    return {'Pre정제': 'PRE', '1차정제': 'D1', '2차정제': 'D2', '3차정제': 'D3', '충진': 'FILL'}.get(step)


def entry_batch_no(v, t):
    """적힌 배치 글자 → 배치 이름(번호만 적었으면 그 해 접두 — 배치번호 태그와 같은 자). 빈 값이면 ''."""
    v = str(v or '').strip().upper()
    if v in ENTRY_NONE:
        return ''
    v = re.sub(r'(\d)\.0+(?!\d)', r'\1', v)          # 숫자로 쌓인 값 '36.0' → '36'(배치번호와 같은 자)
    return v if '#' in v else '%02d#%s' % (t.year % 100, v)


def batch_entries(records, runs, defs):
    """배치 기록 — **그 배치가 그 설비를 쓰는 동안 적힌 값**을 그 배치에 붙인다.
       records = [(배치, 설비, 호기, 시작, 끝)] (시각은 datetime) · runs = {태그: [(값, 시작, 마지막)]} — 값이 1분 넘게 그대로였던 덩어리,
       시간순(수집기가 원시 표에서 값이 바뀐 자리를 읽어 만든다) · defs = entry_defs().
       적힌 것 = 기록 안에서 **시작한** 덩어리(그 앞부터 이어져 온 값은 앞 배치 때 적은 것이라 안 친다) · 빈 값·0 은 안 친다.
       한 번 적은 묶음 = 첫 값부터 ENTRY_PAIR_MIN 분 안의 값들 — 배치·무게를 한 줄로, 같은 칸을 그 안에 다시 적었으면 마지막 값.
       돌려주는 것: [{batch, lane, stream, step, kind, t, batch_no, kg}] — t 는 묶음의 첫 시각(datetime)."""
    import datetime as _dt
    pair = _dt.timedelta(minutes=ENTRY_PAIR_MIN)
    groups = {}
    for d in defs:
        lane = entry_lane(d.get('step'), d.get('line'))
        if lane:
            groups.setdefault((d.get('step'), lane, d.get('kind')), {})[d.get('field')] = (d.get('tag') or '').strip()
    out = []
    for (step, lane, kind), fields in groups.items():
        for batch, ln, stream, s0, e0 in records:
            if ln != lane:
                continue
            ev = []
            for field, tag in fields.items():
                for v, a, _z in runs.get(tag) or ():
                    if not (s0 <= a <= e0):
                        continue
                    sv = str(v or '').strip().upper()
                    if sv in ENTRY_NONE:
                        continue
                    if field == 'kg':
                        try:
                            sv = float(sv)
                        except ValueError:
                            continue
                        if sv <= 0:
                            continue
                    ev.append((a, field, sv))
            ev.sort(key=lambda x: x[0])
            cur = None
            for a, field, sv in ev:
                if cur is None or a - cur['t'] > pair:
                    cur = dict(batch=batch, lane=lane, stream=stream or '', step=step, kind=kind, t=a, batch_no='', kg=None)
                    out.append(cur)
                if field == 'kg':
                    cur['kg'] = round(sv, 2)
                else:
                    cur['batch_no'] = entry_batch_no(sv, a)
    out.sort(key=lambda x: (x['t'], x['lane'], x['kind']))
    return out

STAGE_RULES = [
    # (step, 시작 신호, 시작 임계, 최소 지속(분), 병합 간격(h), 비고)
    ('1차합성',  '투입 유량', '유량 > 0',                    30, 0,   'A·B 라인 각각 독립'),
    ('2차합성',  '투입 유량', '유량 > 0.2',                  30, 0,   'A·B 공용 신호 — 시작 시점 온도가 낮은 라인으로 배정'),
    ('필터',    '탱크 레벨', '레벨 > 10',                   30, 0,   ''),
    ('용매제거',  '탱크 레벨', '레벨 > 10',                   10, 0,   ''),
    ('Pre정제', '교반·무게', '교반 > 0.5 그리고 무게 > 10',    15, 3,   '인접 간격 3시간 미만이면 한 배치'),
    ('1차정제',  '교반·무게', '교반 > 1 그리고 무게 > 1',       15, 2,   '인접 간격 2시간 미만이면 한 배치'),
    ('2차정제',  '교반·무게', '교반 > 10 그리고 무게 > 10',     15, 2,   '인접 간격 2시간 미만이면 한 배치'),
    ('3차정제',  '교반·무게', '교반 > 10 그리고 무게 > 10',     60, 0.5, '인접 간격 30분 미만이면 한 배치'),
]
# 판정에 쓰는 원시값은 1초 단위이고, 10초로 모아 판정한다. 화면 그래프는 1분 평균으로 그린다.
RAW_SEC, JUDGE_SEC, PLOT_SEC = 1, 10, 60

# **기록의 시작은 배치 시작 신호가 정한다** — 위 표의 시작 신호가 계기 하나인 공정(투입 유량 · 탱크 레벨)은 그 계기로 확인한다(수집기 mes_pull.start_detect).
#   판정 DB 의 시작 뒤 START_CHECK_MIN 안에 그 신호가 안 보이면 시작이 잘못 잡힌 것이라 그 기록 안에서 신호가 처음 선 때로 옮긴다(사내 2026-10-20:
#   26#39A 1차합성이 9/29 00:00 에 시작한 것으로 나왔는데 DMA 유량은 10/2 에야 움직였다 — 현장: "조건은 파란색 유량이 움직이면 시작하는 것 아닌가").
#   교반·무게 두 신호로 정하는 정제는 대상이 아니다.
START_SIGNAL = {'투입 유량': 'flow', '탱크 레벨': 'level'}
START_CHECK_MIN = 60      # 판정 DB 시작 뒤 이 분 안에 신호가 보이면 정상(손대지 않는다)
START_STEP_MIN = 10       # 신호를 읽는 칸(분)


def start_rule(step):
    """그 공정의 배치 시작 신호 — (태그 표의 계기 열쇠, 임계, 최소 지속(분)). 계기 하나로 정하지 않는 공정이면 None.
       숫자는 STAGE_RULES 한 곳에서 읽는다('유량 > 0.2' → 0.2)."""
    import re as _re
    for r in STAGE_RULES:
        if r[0] != step:
            continue
        key = START_SIGNAL.get(r[1])
        m = _re.search(r'>\s*(-?\d+(?:\.\d+)?)', r[2] or '')
        if key and m and '그리고' not in (r[2] or ''):
            return key, float(m.group(1)), int(r[3])
    return None


def signal_start(ts, vals, thr, min_min, step_min=START_STEP_MIN):
    """신호 칸(ts·vals — 칸 시작 시각·값, 시간순, 값이 없으면 None)에서 **임계를 넘은 채 min_min 분 이상** 처음 이어진 때(그 첫 칸의 시작). 없으면 None."""
    need = max(1, -(-int(min_min) // int(step_min)))
    run = 0
    for i, v in enumerate(vals):
        if v is not None and v > thr:
            run += 1
            if run >= need:
                return ts[i - need + 1]
        else:
            run = 0
    return None

# **충진 판정** — MES 에 충진 구간 표가 없어 대시보드가 충진 탱크(T-H101) 무게로 정한다(현장 정의 2026-10-19: "같은 이름 배치가
#   3차정제가 끝났을 때 충진 탱크로 옮겨지고, 옮겨진 다음 무게가 줄어들기 시작하면 충진 시작, 그 전은 대기"). 수집기(mes_pull)가
#   `fill_runs` 로 충진 막대·구간('충진 대기'·'충진 중')·충진한 양을 만들고, 설정 › 기타 '구간 판정 기준'이 이 값을 그대로 보인다.
FILL_RULE = dict(
    arrive_kg=20,    # 3차정제가 끝난 뒤 무게가 이만큼 오르면 옮겨 온 것(오르기 시작한 바닥 시각 = 충진 대기 시작)
    arrive_h=24,     # 3차정제 끝(앞 배치 충진이 늦게 끝났으면 그 끝) 뒤 이 시간 안에 옮겨 와야 그 배치의 충진으로 본다
    drop_kg=2,       # 꼭대기에서 이만큼 줄면 충진 시작 — 시작 시각은 그 꼭대기
    empty_kg=5,      # 이보다 가벼워지면 충진 끝(탱크가 빔) — 다음 배치가 옮겨 와도 끝(그 앞 바닥)
    step_min=10,     # 무게를 읽는 칸(분) — 칸 평균이라 순간 튀는 값은 묻힌다
)
# 판정 규칙이 바뀌면 올린다 — 수집기가 지난 회차의 끝난 판정을 그대로 쓰는데, 규칙이 다른 때의 판정은 다시 하게
FILL_V = 3


def fill_runs(d3_ends, ts, ws, end_t=None, rule=None, after=None):
    """충진 판정(FILL_RULE). d3_ends = [(배치, 3차정제 끝), …] 시간순 · ts·ws = 충진 탱크 무게 칸(시각·kg, 시간순, 값이 없으면 None) ·
       end_t = 지금(이 뒤로는 아직 모른다 — 진행 중 판정) · after = 앞서 끝난 충진의 끝(이 앞에서는 옮겨 온 것을 찾지 않는다).
       돌려주는 것: [{batch, d3_end, t_arrive, t_start, t_end, kg, peak, end_by, v}] — 옮겨 온 것이 안 보인 배치는 싣지 않는다(지어내지 않는다).
       t_start None = 아직 충진 대기 · t_end None = 아직 충진 중 · kg = 꼭대기에서 줄어든 양(충진한 양) · peak = 꼭대기 무게 ·
       end_by = 'empty'(탱크가 빔) · 'next'(다음 배치가 옮겨 옴).
       **끝은 탱크가 비거나 다음 배치가 옮겨 올 때뿐이다** — 통에 담는 것은 띄엄띄엄이라 무게가 몇 시간씩 안 줄어도 그 배치는 탱크에 있다(사내
       2026-10-21: 옮겨 온 지 하루가 지나 306kg 이 남았는데 '두 시간 더 안 줄면 끝'이던 판정이 한 시간 만에 끝을 내, 공정 현황 충진 카드가 대기·빈
       탱크로 보였다). 설비는 비울 때까지 그 배치의 것이다(§2-9 와 같은 자)."""
    r = dict(FILL_RULE, **(rule or {}))
    pts = [(t, w) for t, w in zip(ts, ws) if w is not None]
    n = len(pts)
    out = []
    for item in d3_ends:
        bn, e3 = item[0], item[1]
        nx = item[2] if len(item) > 2 else None     # 다음 3차정제 기록의 시작 — 이 배치는 그 앞에 3차정제를 비웠다(옮겨 갔다)
        if out and out[-1]['t_end'] is None:
            break                                   # 앞 배치가 아직 탱크에 있다 — 뒤 배치는 아직 못 옮겨 왔다
        lo = max(e3, after) if after is not None else e3
        i0 = next((i for i in range(n) if pts[i][0] >= lo), None)
        if i0 is None:
            continue
        # 옮겨 옴 — 찾기 창 안에서 그때까지의 바닥보다 arrive_kg 이상 오른 첫 칸. 대기 시작은 바닥의 **마지막** 칸(오르기 시작한 때 —
        #   평평한 바닥의 첫 칸으로 잡으면 탱크가 빈 채로 기다린 시간까지 대기가 된다). 0.5kg 안의 흔들림은 같은 높이로 본다
        lim = lo + _td(hours=r['arrive_h'])
        # **다음 배치가 3차정제에 들어오기 전에** 옮겨 왔어야 한다 — 3차정제는 이 배치가 비워야 다음 배치를 받는다(§2-9). 이 자를 안 두면 충진으로 안 간
        #   옛 배치(드레인·블렌딩)의 찾기 창이 앞 충진의 끝(after)으로 밀려 와 한참 뒤 다른 배치가 옮겨 온 것을 제 것으로 잡았다(사내 2026-10-22: "충진
        #   배치넘버가 엄청 옛날 게"). 기록 시각의 어긋남은 한 시간까지 봐 준다
        if nx is not None:
            lim = min(lim, nx + _td(hours=1))
        minv, bot, ia = pts[i0][1], i0, None
        for i in range(i0, n):
            if pts[i][0] > lim:
                break
            w = pts[i][1]
            if w <= minv + 0.5:
                minv, bot = min(minv, w), i
            elif w >= minv + r['arrive_kg']:
                ia = i
                break
        if ia is None:
            continue
        # 줄기 시작 — 꼭대기에서 drop_kg 이상 줄어든 첫 칸. 시작 시각은 꼭대기의 **마지막** 칸(줄기 시작한 때)
        maxv, top, i_s, i = pts[ia][1], ia, None, ia
        while i < n:
            w = pts[i][1]
            if w >= maxv - 0.5:
                maxv, top = max(maxv, w), i
            elif maxv - w >= r['drop_kg']:
                i_s = top
                break
            i += 1
        run = dict(batch=bn, d3_end=e3, t_arrive=pts[bot][0], t_start=None, t_end=None, kg=None, peak=round(maxv, 1), v=FILL_V)
        out.append(run)
        if i_s is None:
            continue                                # 아직 충진 대기(옮겨 왔는데 무게가 안 준다)
        run['t_start'] = pts[i_s][0]
        # 끝 — 바닥(empty_kg 아래) · 다시 arrive_kg 이상 오름(다음 배치가 옮겨 옴 — 끝은 그 앞 바닥) 중 먼저. 둘 다 아직이면 충진 중이다
        low, end, why = i, None, None
        for j in range(i, n):
            if pts[j][1] <= r['empty_kg']:
                end, why = j, 'empty'
                break
            if pts[j][1] < pts[low][1] - 0.5:
                low = j
            elif pts[j][1] >= pts[low][1] + r['arrive_kg']:
                end, why = low, 'next'
                break
        cur = end if end is not None else low
        run['kg'] = round(pts[i_s][1] - pts[cur][1], 1)
        if end is not None:
            run['t_end'], run['end_by'] = pts[end][0], why
            after = pts[end][0]
    return out


def _td(**k):
    import datetime as _dt
    return _dt.timedelta(**k)


# **온도로 끝을 정하는 구간** — 판정 DB 가 끊는 자리보다 현장이 보는 끝이 뒤인 곳(현장 정의 2026-10-20: "021A/B 는 warm aging 끝나고
#   40도로 쿨링하는 공정이 추가로 있음 — 40도 되면 쿨링 마무리 짓고 대기" · "041A/B 는 30도까지 떨어지면 warm aging 끝").
#   (공정, 구간, 새 구간, 온도) — 새 구간이 있으면 그 구간 끝 뒤에 새 구간을 붙여 온도가 그 아래로 내려간 때까지(1차합성 Cooling),
#   없으면 그 구간의 끝을 그때까지 늘린다(2차합성 Warm Aging). 온도는 그 호기의 대표 온도(태그 표 'temp'). 수집기(mes_pull.cool_detect)가
#   구간과 기록의 끝을 고치고, 설정 › 기타 '구간(SEGMENT) 판정 기준'이 이 값을 그대로 보인다.
COOL_RULES = [
    ('1차합성', 'HfCl4 Warm Aging', 'Cooling', 40.0),
    ('2차합성', 'Warm Aging', None, 30.0),
]
COOL_STEP_MIN = 10   # 온도를 읽는 칸(분) — 칸 평균으로 보므로 순간 튀는 값은 끝으로 안 친다
COOL_MAX_H = 24      # 구간 끝에서 이 시간 안에 못 내려오면 판정 DB 의 끝 그대로(지어내지 않는다)


def cool_end(ts, vals, below):
    """온도 칸(ts·vals — 칸 가운데 시각·℃, 시간순, 값이 없으면 None)에서 **처음으로 below 이하가 된 때**. 없으면 None.
       앞 칸(below 초과)과 그 칸 사이를 직선으로 보고 below 를 지나는 때로 짚는다 — 첫 칸부터 이하면 첫 칸 시각."""
    prev = None
    for t, v in zip(ts, vals):
        if v is None:
            continue
        if v <= below:
            if prev is None or prev[1] <= below:
                return t
            f = (prev[1] - below) / max(1e-9, prev[1] - v)
            return prev[0] + (t - prev[0]) * f
        prev = (t, v)
    return None

# **사이 구간** — 구간 표(판정 DB)에는 없고 앞뒤 구간 사이의 시간으로 정하는 구간. {공정: [(앞 구간, 사이 구간, 뒤 구간), …]}
#   HfCl4 투입 = DMA Degassing 이 끝난 때 ~ HfCl4 Warm Aging 이 시작한 때(현장 정의). 구간 정의(process_spec.csv)에 한 줄로 있고,
#   그래프 칸(app_server.trend_answer)과 곡선 구간 통계(mes_pull → mes_trend.phase_stats)가 같은 함수(fill_gaps)로 끼운다.
GAP_PHASES = {
    '1차합성': [('DMA Degassing', 'HfCl4 투입', 'HfCl4 Warm Aging')],
}


def fill_gaps(step, segs, end=None, eps=0.05):
    """segs = [(구간 이름, 시작, 끝), …] — 시각(h)이든 비율(0~1)이든 같은 자. 사이 구간(GAP_PHASES)을 앞 구간 끝 ~ 뒤 구간 시작으로 끼운다.
       end = 진행 중일 때의 지금(같은 자) — 앞 구간은 끝났는데 뒤 구간이 아직 없으면 거기까지가 사이 구간이다. 끝난 기록이면 None.
       eps 보다 짧은 틈은 끼우지 않는다(앞뒤가 붙은 기록)."""
    rules = GAP_PHASES.get(step) or []
    segs = sorted(list(segs or []), key=lambda x: x[1])
    if not rules or not segs:
        return segs
    out = []
    for i, s in enumerate(segs):
        out.append(s)
        for before, gap, after in rules:
            if s[0] != before:
                continue
            nxt = segs[i + 1] if i + 1 < len(segs) else None
            if nxt is not None:
                if nxt[0] == after and nxt[1] > s[2] + eps:
                    out.append((gap, s[2], nxt[1]))
            elif end is not None and end > s[2] + eps:
                out.append((gap, s[2], end))
    return out


# ════════ [2] SPC 시드 데이터(스텝별 phase 스펙, 최초 1회만 CSV로 기록) ════════
# (step, phase, dur_h, temp_lo, temp_hi, flow_lo, flow_hi, note)
# 설비마다 진행 구간(phase)별로 온도·유량 조건이 다름 → 그래프가 계단형 SPC가 되는 근거.
# 유량(kg/h)은 '피딩·유출이 일어나는 구간'에만 크게 잡는다 — 그 외 구간은 0에 가깝다.
_SEED = [
    # 반응기1 (1차합성) — 설계 72h. 판정 기준의 구간 다섯을 그대로 따른다.
    #   투입 → 저온숙성 → 승온 → 탈기 → 온숙성. 앞서 여덟 구간으로 쪼개 뒀던 것은 기준과 달랐다.
    ('1차합성', 'DMA Feeding', 12, -8, 6, 8.0, 13.0,
     '투입 유량이 멈출 때까지', 'FIQH014', '원료 정량 피딩(고유량)'),
    ('1차합성', 'DMA Cold Aging', 3, -6, 3, 0.0, 0.6,
     '투입 종료 후 3시간 경과까지', '', '저온 숙성(무유량)'),
    ('1차합성', 'DMA Heat-up', 9, -2, 50, 0.0, 0.6,
     '온도가 47℃ 도달까지', 'TICH021', '승온'),
    ('1차합성', 'DMA Degassing', 20, 40, 54, 0.0, 1.2,
     '승온 시작 20시간 경과 후, 온도가 47℃ 이하로 내려갈 때까지', 'TICH021', '탈기(감압)'),
    # HfCl4 투입 — 구간 표(판정 DB)에는 없는 **사이 구간**이다. DMA Degassing 이 끝난 때부터 HfCl4 Warm Aging 이 시작할 때까지
    #   (GAP_PHASES — 서버·수집기가 앞뒤 구간 시각으로 끼운다). 현장 요청으로 넣었다.
    ('1차합성', 'HfCl4 투입', 2, 35, 60, 0.0, 1.2,
     '온도가 55℃ 도달까지(HfCl4 Warm Aging 시작)', 'TICH021', 'HfCl4 투입 — DMA Degassing 종료부터'),
    ('1차합성', 'HfCl4 Warm Aging', 23, 48, 64, 0.0, 4.0,
     '시작 20시간 경과 후, 온도 55℃ 이하가 60분 지속되면 종료', 'TICH021',
     '온간 숙성 — 온도 55℃ 도달로 이 구간이 시작된다'),
    # Cooling — 판정 DB 에는 없다. Warm Aging 이 끝난 때부터 온도가 40℃ 이하로 내려갈 때까지(COOL_RULES — 수집기가 반응기 온도로 정한다).
    #   그 뒤 2차합성으로 옮기기 전까지는 대기다(간트의 대기 띠 · 세부 그래프 끝의 '대기').
    ('1차합성', 'Cooling', 3, 36, 58, 0.0, 0.6,
     '온도가 40℃ 이하로 내려갈 때까지', 'TICH021', '냉각 — 대시보드 판정'),

    # 반응기2 (2차합성) — 설계 36h. **저온분석 대기가 승온보다 앞**이다(앞서는 뒤에 뒀다).
    ('2차합성', 'CpH Feeding', 6, -6, 4, 3.0, 6.0,
     '투입 유량이 멈출 때까지', 'FICH041', '원료 정량 피딩'),
    ('2차합성', 'CpH Cold Aging', 3, -4, 6, 0.0, 0.8,
     '투입 종료 후 3시간 경과까지', '', '저온 숙성'),
    ('2차합성', 'CpH 저온분석 대기', 8, -2, 8, 0.0, 0.4,
     '온도가 3℃ 도달까지', 'TICH041', '저온 분석 결과 대기'),
    ('2차합성', 'CpH Heat-up', 6, 0, 45, 0.0, 0.6,
     '온도가 40℃ 도달까지', 'TICH041', '승온'),
    # 끝은 판정 DB(40℃)보다 뒤인 30℃ — COOL_RULES 로 수집기가 늘린다
    ('2차합성', 'Warm Aging', 13, 28, 48, 0.0, 0.6,
     '승온 시작 1시간 경과 후, 온도 30℃ 이하로 내려갈 때까지(판정 DB 는 40℃ 이하)', 'TICH041', '온간 숙성·반응완결'),

    # 필터 — 설계 12h. 판정 기준은 두 구간이다('여과 완료'는 기준에 없다).
    ('필터', 'Filtering 대기', 4, 22, 32, 0.0, 0.3,
     '배치 시작 1시간 경과 후, 압력이 2 bar 도달까지', 'PIH035', '가압 전 대기'),
    ('필터', 'Filtering 진행중', 8, 24, 36, 4.0, 10.0,
     '대기 종료 1시간 경과 후, 교반이 0.01 이하로 떨어질 때까지', 'AH031A', '여과 진행'),

    # 용매제거 — 설계 18h. 역시 두 구간이다.
    ('용매제거', '용매제거 대기', 5, 26, 50, 0.0, 0.4,
     '온도가 0 초과로 오를 때까지', 'TICH051_MV', '감압 전 대기'),
    ('용매제거', '용매제거 진행중', 13, 26, 82, 3.0, 8.0,
     '온도 0 이하 **그리고** 압력 0 이하가 동시에 될 때까지', 'PICH051_MV', '감압 농축'),

    # Pre정제 — 설계 48h
    ('Pre정제', 'Heat-Up', 13, 40, 96, 0.0, 0.6,
     '배치 시작 1시간 경과 후, 온도가 50 이하로 내려갈 때까지', 'TICH057_MV', '승온'),
    ('Pre정제', '초류 정제', 16, 70, 98, 2.0, 5.0,
     '배치 시작 6시간 경과 후, 유량이 6 도달까지', 'FICH053', '경질분 제거'),
    ('Pre정제', '본류 정제', 19, 78, 100, 3.0, 7.0,
     '교반이 0.05 이하로 30분 지속되면 종료', 'A-130', '주성분 정제'),

    # 1차정제 — 설계 66h
    ('1차정제', 'Heat-Up', 15, 42, 98, 0.0, 0.6,
     '배치 시작 1시간 경과 후, 온도가 50 이하까지', 'TICH061_MV', '승온'),
    ('1차정제', '초류 정제', 21, 72, 100, 2.0, 5.0,
     '승온 종료 6시간 경과 후, 유량 30분 중앙값 6 이상 **또는** 교반 30분 중앙값 0.05 이하가 되는 첫 시점까지',
     'FIQH062', '경질분 제거 — 순간적으로 튀는 값은 중앙값으로 걸러낸다'),
    ('1차정제', '본류 정제', 30, 78, 102, 3.0, 7.0,
     '교반이 0.05 이하로 30분 지속되면 종료', 'SICAH061', '주성분 정제'),

    # 2차정제 — 설계 66h
    ('2차정제', 'Heat-Up', 14, 44, 100, 0.0, 0.6,
     '배치 시작 1시간 경과 후, 온도가 50 이하까지', 'TICH071_MV', '승온'),
    ('2차정제', '초류 정제', 22, 74, 102, 2.0, 5.0,
     '승온 종료 6시간 경과 후, 유량 30분 중앙값 5 이상 **또는** 교반 30분 중앙값 10 이하가 되는 첫 시점까지',
     'FIQH072', '경질분 제거'),
    ('2차정제', '본류 정제', 30, 80, 104, 3.0, 7.0,
     '교반이 10 이하로 30분 지속되면 종료', 'SICAH071', '주성분 정제'),

    # 3차정제 — 설계 66h
    ('3차정제', 'Heat-Up', 14, 46, 102, 0.0, 0.6,
     '배치 시작 1시간 경과 후, 온도가 50 이하까지', 'TICH081_MV', '승온'),
    ('3차정제', '초류 정제', 20, 76, 104, 2.0, 5.0,
     '승온 종료 6시간 경과 후, 유량 30분 중앙값 5 이상 **또는** 교반 30분 중앙값 10 이하가 되는 첫 시점까지',
     'FIQH082', '경질분 제거'),
    ('3차정제', '본류 정제', 32, 82, 106, 3.0, 7.0,
     '교반이 10 이하로 30분 지속되면 종료', 'SICAH081', '주성분 정제'),

    # 충진 — 설계 24h. **MES 판정 대상 밖이라 판정 기준 문서에 없다** — 대시보드가 충진 탱크 무게로 정한다(FILL_RULE, 숫자는 그쪽 한 곳).
    ('충진', '충진 대기', 5, 20, 30, 0.0, 0.3, '충진 탱크로 옮겨진 뒤 무게가 줄기 시작할 때까지', 'WIH101', '충진 전 대기'),
    ('충진', '충진 중', 14, 20, 32, 2.0, 6.0, '탱크가 비거나 다음 배치가 옮겨 올 때까지(무게가 한동안 안 줄어도 충진 중)', 'WIH101', '용기 충전'),
    ('충진', '충진 완료·검사', 5, 20, 30, 0.0, 0.6, '', '', '기밀·중량 확인'),
]


# ════════ [3] CSV 시드 생성 ════════
def _ensure():
    """process_spec.csv가 없으면 위 _SEED 내용으로 새로 만든다(최초 1회만, 이미 있으면 아무 것도 안 함)."""
    if not os.path.exists(CSV):   # 스펙 CSV가 아직 없을 때만 = 처음 켠 1회만 만든다(있으면 사용자가 고친 값을 덮지 않음)
        os.makedirs(DATA, exist_ok=True)
        safe_io.write_csv(CSV, HEADER, _SEED)   # 헤더 + 구간 스펙 줄들(값 순서 그대로)


def _num(v, d=0.0):
    """CSV에서 읽은 문자열 값을 숫자(float)로 변환. 값이 비었거나 이상하면 기본값 d(기본 0.0)로 대체."""
    try:   # CSV에서 읽은 값은 전부 문자열이라 숫자로 바꿔본다
        return float(v)
    except (TypeError, ValueError):   # 칸이 비었거나 숫자가 아닌 글자면 → 기본값 d(보통 0.0)로 대체
        return d


# ════════ [4] CSV 로드·가공 → 화면용 데이터 조립 ════════
def _overrides():
    """저장소의 구간 조건 변경분. 저장소가 없거나 문서가 없으면 빈 사전(= CSV 그대로)."""
    try:
        import store as ST
        v = ST.doc(SPEC_DOC)
        return v if isinstance(v, dict) else {}
    except Exception:
        return {}


def _limit_overrides():
    """저장소의 관리범위 변경분. 없으면 빈 사전(= CSV 의 온도·유량)."""
    try:
        import store as ST
        v = ST.doc(LIMIT_DOC)
        return v if isinstance(v, dict) else {}
    except Exception:
        return {}


# 값이 지나가는 구간 — 승온(Heat-up)·냉각(Cooling). 온도가 한 자리에 머물지 않고 옮겨 가는 동안이라 관리범위(UCL·LCL)·2σ 판정을 하지 않는다
#   (현장 2026-10-21: "힛업이나 쿨링은 SPC 하지 말자 — 별 의미 없어 보임, 전후로 SPC 를 하고 있으니까"). 기본 관리범위가 없고(설정 › 관리범위에서
#   사람이 넣으면 그 값이 선다), 공정 분석의 '참고'(다른 배치와 2σ)·구간별 집계의 노란 칸도 안 본다(`ramp`). 구간 이름 그대로 적는다.
#   CSV 의 온도·유량 칸은 예시 곡선·예시 값의 자로만 쓰인다. 소요시간 판정(구간 지연)은 그대로다.
RAMP_PHASES = {'DMA Heat-up', 'CpH Heat-up', 'Heat-Up', 'Cooling'}


def _lim_of(eff, lo, ramp=False):
    """한 구간의 관리범위 {계기 열쇠: [하한, 상한]} — 기본은 온도(temp)·유량(flow) 둘이고(값이 지나가는 구간은 없음), 관리범위 표에서
       고친 칸이 이긴다(None = 그 계기는 이 구간에 관리범위 없음). 뒤집힌 범위는 바로잡는다."""
    lim = {} if ramp else {'temp': [eff['temp_lo'], eff['temp_hi']], 'flow': [eff['flow_lo'], eff['flow_hi']]}
    for k, v in (lo or {}).items():
        if v is None:
            lim.pop(k, None)
            continue
        try:
            a, b = float(v[0]), float(v[1])
        except (TypeError, ValueError, IndexError, KeyError):
            continue
        lim[str(k)] = [min(a, b), max(a, b)]
    return lim


def _apply_over(base, o):
    """기본값(base) 위에 고친 값(o)을 덮는다. 뒤집힌 범위는 바로잡고, 0 이하 시간은 기본값으로."""
    eff = dict(base)
    if not isinstance(o, dict):
        return eff
    for f in SPEC_FIELDS:
        if o.get(f) is not None:
            eff[f] = _num(o[f], base[f])
    if isinstance(o.get('cond'), str):
        eff['cond'] = o['cond']
    if eff['temp_lo'] > eff['temp_hi']:
        eff['temp_lo'], eff['temp_hi'] = eff['temp_hi'], eff['temp_lo']
    if eff['flow_lo'] > eff['flow_hi']:
        eff['flow_lo'], eff['flow_hi'] = eff['flow_hi'], eff['flow_lo']
    if eff['dur_h'] <= 0:
        eff['dur_h'] = base['dur_h']
    return eff


def build():
    """프런트(세부공정 그래프)·도메인 열람용. 스텝별 구간 리스트 + 스텝 설계시간(구간 합).

    반환값:
      order          — 스텝 등장 순서 리스트(예: ['1차합성','2차합성','필터',...])
      phases_by_step — {스텝: [phase별 스펙 딕셔너리, ...]} — 그래프의 구간 음영·SPC선 그리는 데 사용
      step_des       — {스텝: 설계 소요시간(h)} — 그 스텝의 phase별 dur_h 합계
      rows           — 전체 CSV를 그대로 펼친 행 리스트(도메인 열람·디버그용)
    '가동 중 설비' 클릭 시 뜨는 온도(빨간선)/유량(파란선) 그래프가 이 데이터를 근거로 그려진다.
    """
    _ensure()
    with open(CSV, "r", encoding="utf-8-sig", newline="") as f:   # 저장된 스펙 CSV를 읽기 모드로 열어서
        raw = list(csv.DictReader(f))   # 한 줄 = 딕셔너리 하나로 전부 읽어 들인다(값은 아직 전부 문자열)
    over = _overrides()                # 사람이 설정 화면에서 고친 값(저장소) — CSV 기본값 위를 덮는다
    lov = _limit_overrides()           # 관리범위 표에서 고친 값 — 구간마다·계기마다
    phases_by_step, order, rows = {}, [], []   # phases_by_step = {스텝: 구간목록}, order = 스텝이 처음 나온 순서
    for r in raw:   # r = CSV의 한 줄 = '어떤 스텝의 어떤 구간' 스펙 1건
        st = r['step']   # st = 스텝 이름(1차합성·2차합성·필터·용매제거·Pre정제·1~3차정제·충진)
        if st not in phases_by_step:   # 이 스텝이 처음 나온 것이면 → 빈 구간 목록을 만들고 등장 순서에도 기록
            phases_by_step[st] = []
            order.append(st)
        key = st + '|' + r['phase']    # 설정 화면·저장소가 구간을 가리키는 열쇠
        base = dict(dur_h=_num(r['dur_h']),
                    temp_lo=_num(r['temp_lo']), temp_hi=_num(r['temp_hi']),   # temp_lo/hi = 온도 관리 하한·상한(℃)
                    flow_lo=_num(r['flow_lo']), flow_hi=_num(r['flow_hi']),   # flow_lo/hi = 유량 하한·상한(kg/h)
                    # 다음 구간으로 넘어가는 조건 — 그래프가 '왜 여기서 끊겼나'를 말해 주는 값이다.
                    #   설계시간(dur_h)은 참고용 어림이고, 실제 구간 길이를 정하는 것은 이 조건이다.
                    cond=r.get('cond', ''))
        eff = _apply_over(base, over.get(key))
        ramp = r['phase'] in RAMP_PHASES
        lim = _lim_of(eff, lov.get(key), ramp)
        lim_d = {} if ramp else {'temp': [base['temp_lo'], base['temp_hi']], 'flow': [base['flow_lo'], base['flow_hi']]}
        for _k, _f in (('temp', 'temp'), ('flow', 'flow')):   # 온도·유량 범위를 고쳤으면 옛 칸(temp_lo…)도 그 값으로 — 예시 곡선·옛 화면이 본다
            if lim.get(_k):
                eff[_f + '_lo'], eff[_f + '_hi'] = lim[_k]
        ph = dict(phase=r['phase'], key=key, **eff, cond_tag=r.get('cond_tag', ''), note=r.get('note', ''),
                  dflt=base, over=bool(over.get(key)), lim=lim, lim_dflt=lim_d, ramp=ramp)   # dflt = CSV 값 — 화면이 '기본값과 다른 칸'을 표시하는 근거
        phases_by_step[st].append(ph)
        rows.append(dict(step=st, **{k: v for k, v in ph.items() if k not in ('dflt', 'over')}))
    # 스텝별 설계 소요시간 = 그 스텝에 속한 구간들의 소요시간을 전부 더한 값
    #   (st = 스텝 이름, ph = 그 스텝의 구간 목록, p = 구간 하나)
    step_des = {st: round(sum(p['dur_h'] for p in ph)) for st, ph in phases_by_step.items()}
    # 공정 단위 배치 판정 규칙도 함께 — 간트에서 막대가 갈렸을 때 '병합 기준이 원래 그런 것'인지
    #   판단하려면 화면에 이 값이 있어야 한다.
    stage_rules = [dict(step=r[0], start_sig=r[1], start_thr=r[2], min_min=r[3], merge_h=r[4], note=r[5])
                   for r in STAGE_RULES]
    return dict(order=order, phases_by_step=phases_by_step, step_des=step_des, rows=rows,
                stage_rules=stage_rules, sample=dict(raw_sec=RAW_SEC, judge_sec=JUDGE_SEC, plot_sec=PLOT_SEC))


if __name__ == "__main__":   # 이 파일을 직접 실행(python process.py)했을 때만 = 다른 파일이 불러 쓸 땐 실행 안 됨(동작 확인용)
    import json
    d = build()
    print("steps:", d['order'])
    print("step_des:", d['step_des'])
    print(json.dumps(d['phases_by_step']['1차합성'], ensure_ascii=False, indent=1))
