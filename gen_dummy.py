# -*- coding: utf-8 -*-
"""실적(actual)·계획(plan) 더미데이터를 만들어 plan_actual.json 파일로 저장하는 스크립트.
   대시보드가 화면에 뿌리는 배치 일정·생산량·달력은 전부 이 파일이 미리 만들어 둔
   plan_actual.json에서 나온다(대시보드가 시뮬을 돌리는 게 아니라, 이 파일이 미리
   돌려 결과를 저장해 놓고, 대시보드는 그 저장된 파일을 읽기만 한다).

  실제 배포 vs 이 데모 ───────────────────────────────────────────────────
  실제 배포에서는 '과거 실적'을 DT팀이 사내 RTDB(설비에서 수집된 진짜 데이터)로 채워준다.
  즉 우리가 직접 계산할 것은 '지금 시점부터의 계획'뿐이다. 그런데 이 데모 PC는 내부망
  RTDB에 접속할 수 없어 실적을 가져올 수 없으므로, 로컬에서 화면이 돌아가도록 실적까지
  전부 가짜(더미)로 만든다 — 그게 아래 run(). ▶ 실제 연동 시 run()의 실적 대신 RTDB에서
  읽은 과거 실적을 넣으면 되고, 나머지(계획 스냅샷·달력)는 그대로 재사용된다.

  '계획'의 정체 = 매달 1일 0시에 찍은 계획 스냅샷 ───────────────────────────
  계획은 실적과 다른 별도 물건이 아니라, "그 달 1일 0시의 실적 상태(진행 중 배치·제품B탱크
  잔량)를 스냅샷으로 떠서 그 순간부터 다시 짠 계획"이다. 매달 1일 0시에 한 장씩 찍어
  '그 달의 계획'으로 저장하고, 월말에 실적과 비교(달성률)한다 — 그래서 계획도 실적도
  같은 시뮬 엔진(plan_simpy) 하나로 만들어져 비교가 사과 대 사과가 된다.

  전체 흐름 ───────────────────────────────────────────────────────────────
   ① 오늘 날짜 기준으로 달력(1~12월)·'오늘' 위치를 잡는다(real-now 앵커) — build() 앞부분.
      실제 컴퓨터 시계에서 오늘을 읽어와, 언제 실행하든 빨간 현재선이 실제 오늘에 오게 한다.
   ② 실적(actual)을 처음부터 오늘까지 시뮬레이션으로 만든다 — run(). (실배포=RTDB로 대체)
   ③ 오늘 시점 스냅샷에서 판매계획을 맞추는 계획을 짠다 — plan_simpy.demand_match_plan().
   ④ 실적·계획·월별 생산량·달력 메타를 모아 plan_actual.json으로 저장 — build() 끝 json.dump.

  ※ seed 고정(random.seed): 난수 시작점을 고정해 몇 번을 다시 실행해도 같은 더미가 나오게 한다.
"""
import json, os, random, datetime
import safe_io                  # 파일 저장은 임시파일+원자 교체(쓰다 실패해도 원본 보존)
import simpy                    # 이산사건 시뮬레이션 엔진 — "몇 시간 후 다음 이벤트" 식으로 공정을 진행시킴
import engine_v2 as E           # 실제 공정 규칙(설비·소요시간·제약조건)이 들어있는 시뮬레이터 본체
import align_metrics as A       # 달력(날짜) 계산 전담 — 월 경계 시각(MS)·달력 시작일 등
import plan_simpy as R        # '오늘 스냅샷에서 계획' 로직

# ════════ [1] 기본 설정값 — 달력 창 크기·배치 산출량 등 ════════
# ── 달력 앵커: 그 해 1~12월 전체 창. '오늘'=현재 달(build에서 CUR_IDX=현재월-1로 재설정) ──
MONTHS = 12            # 창 길이(달) — 그 해 1~12월
CUR_IDX = 5            # 현재 달 인덱스(0=1월). build()에서 실제 현재월로 재설정
ADOPT_M = 0            # 계획 생성 시작 달(0=1월부터 전 달 계획 생성). build()에서 0으로 고정
TODAY_H = 4728          # build()에서 실제 오늘 기준으로 재계산
N = 40                  # 배치 수 — build()에서 TODAY_H 기준 재계산
HMON = 720              # 엔진 월(30일)
# 배치 1개 완료 시 산출량(kg) — 'prod'=일반 배치 250kg / 'B'=제품B(부산물 재처리) 270kg


def _add_months(d, k):
    """날짜 d에서 k개월을 더한(또는 뺀) '그 달 1일' 날짜를 돌려준다. 예: 3월 15일에 -2 → 그 해 1월 1일.
    (d = 기준 날짜, k = 더할 개월 수. 음수면 과거로 간다.)"""
    t = d.month - 1 + k   # t = 1월을 0으로 센 '통산 월 번호'. 12로 나눈 몫이 해 넘김, 나머지가 그 해의 달
    return datetime.date(d.year + t // 12, t % 12 + 1, 1)


# 월별 판매계획 기본값(달인덱스:kg) — prod_plan.json이 아직 없을 때 쓰는 대체값.
# 월마다 값을 다르게 둔 이유: 전부 같은 값이면 "이 달은 계획이 높아서 배치를 촘촘히 넣었다"
# 같은 시뮬레이션 효과가 안 드러나므로, 일부러 월별로 들쭉날쭉하게 잡아 데모에서 변화가 보이게 한다.
DEFAULT_SALES = {0: 1500, 1: 1600, 2: 1700, 3: 1800, 4: 1700, 5: 1600,
                 6: 1500, 7: 1700, 8: 1600, 9: 1400, 10: 1500, 11: 1600}


def _load_sales():
    """월별 판매계획(kg)을 읽어온다 — prod_plan.json 파일에 {달인덱스: 목표kg} 형태로 저장되어
       있으면 그것을 쓰고, 파일이 아직 없으면(=한 번도 설정한 적 없음) 위의 DEFAULT_SALES
       (월별로 다른 기본값)를 대신 쓴다.
       '설정했는가'를 값이 아니라 파일 존재로 가르는 이유: 열두 달을 같은 값으로 두는 것도
       사람이 의도한 평탄한 계획이다. 값만 보고 미설정으로 단정하면 그 계획이 재생성 때
       조용히 기본값으로 바뀐다."""
    try:   # 저장된 판매계획 파일이 없을 수도 있으니 감싸서 실행
        raw = json.load(open("prod_plan.json", encoding="utf-8"))
    except Exception:   # 파일이 없거나 JSON 자체가 깨졌으면 → 월별로 다른 기본 목표값을 대신 쓴다
        return dict(DEFAULT_SALES)   # dict(다른사전) = 그 사전의 복사본을 만든다(원본 보호)
    # 칸 하나가 이상해도 **그 칸만** 버린다. 전체를 한 번에 감싸면 셀 하나("" · "1,500" · 음수) 때문에
    #   사람이 넣은 열두 달 계획이 통째로 기본값으로 바뀐다 — 더미 재생성이 입력을 조용히 지우는 셈이다.
    #   서버가 같은 파일을 읽을 때 쓰는 규칙(app_server._plan_kg)과 같다.
    if not isinstance(raw, dict):   # 사전이 아니면(목록·숫자 등) 읽을 수 있는 칸이 없다
        return dict(DEFAULT_SALES)
    sp = {}
    for k, v in raw.items():           # k = 달 인덱스(글자), v = 그 달 목표kg
        try:
            m, kg = int(k), float(v)
        except (TypeError, ValueError):
            continue                    # 달 번호나 목표가 숫자가 아니면 그 칸만 건너뛴다
        if kg == kg and kg not in (float('inf'), float('-inf')) and kg >= 0:   # kg != kg 는 NaN 판정
            sp[m] = kg
    return sp if sp else dict(DEFAULT_SALES)   # 쓸 만한 칸이 하나도 없으면 기본값


# ════════ [2] 시뮬레이션 한 번 돌리기 — plan(계획) 또는 actual(실적) 한 벌 만들기 ════════
def run(seed, target_by_month=None):
    """simpy로 공장을 처음부터 오늘까지 돌려 '실적(actual)' 배치 일정 한 벌을 만든다.
       ▶ 실배포에선 이 실적을 DT팀 RTDB가 채우므로, 이 함수는 로컬 데모 전용이다.
       배치 투입 텀(주기)은 '그 시점 달의 판매계획(kg)'에 맞춰 계산한다(계획을 짤 때
       쓰는 최적화 로직과 같은 근거 공식) → 그래서 실적의 월간 생산량이 자연히 계획에
       가까운 값이 된다. 여기에 배치마다 약간의 무작위 편차(±)를 더해 "계획과 비슷하지만
       똑같지는 않은" 현실감을 낸다."""
    random.seed(seed)                             # 난수 시작점 고정 — 같은 seed면 항상 같은 결과(재현 가능)
    cfg = E.make_config()
    jitter = 0.06                                  # 실적: 공정 소요시간에 ±6% 미세한 흔들림(현실감). 계획 스냅샷은 plan_simpy가 따로 만든다
    env = simpy.Environment()                      # simpy의 '가상 시계' — 이 위에서 시간이 흐르며 이벤트가 발생
    p = E.Plant(env, cfg, jitter=jitter)            # 실제 설비·공정 규칙을 가진 가상의 공장 객체
    horizon = A.MS[-1] + 2500                       # 시뮬레이션을 언제까지 돌릴지(달력 끝+여유)

    def term_for(now):
        """지금 시각(now)이 속한 달의 판매계획(kg)을 보고, 그 목표를 채우려면 배치를
           몇 시간 간격으로 투입해야 하는지 역산한다(목표가 높은 달=간격을 좁게)."""
        # 그 달 판매계획 kg → 필요 텀 ≈ 720h / (목표/배치수율). 계획과 같은 기준이라 실적이 계획에 근접.
        mi = month_of(now)   # mi = 지금 시각이 몇 번째 달인지(0=1월). 달력 밖이면 None
        tgt = (target_by_month or {}).get(mi, 1500) if mi is not None else 1500   # tgt = 그 달 판매목표(kg). 못 찾으면 1500
        # 720h/(목표/배치수율) ×1.05 — 계획 옵티마이저(WIP 최소·이산 텀)의 실효 텀에 맞춰 중심이 계획에 오게
        #   끝의 ×1.04는 대기를 줄이려고 텀을 4% 늘린 값이다. 텀이 촘촘하면 병목(공정5) 앞에 줄이
        #   생겨 대기가 불어난다 — 1~9월 대기 합 1,716h → 1,522h, 월 최대 330h → 233h.
        #   생산량은 11,250 → 11,000kg으로 2%만 줄어 달성률 최저값(62%)은 그대로다.
        # **목표에서 제품B 몫을 뺀 나머지가 일반 배치 몫이다.** 부산물이 쌓이면 제품B(270kg)가
        #   저절로 도는데, 그 양까지 일반 배치로 채우면 달마다 목표를 15~35% 넘긴다 — 실적이
        #   계획보다 늘 많아 시연 화면의 달성률이 120% 언저리에 서 있었다. 계획기(demand_match_plan)가
        #   베이스라인에서 제품B 를 먼저 세는 것과 같은 자다. 배치 하나가 만드는 양은 250 + 0.5×270
        #   (recycle_rate 0.5) 이라 일반 몫은 목표 ÷ 1.54 — 실측으로 달성률이 85~103% 에 모인다.
        share = 1.0 + R.recycle_rate(cfg) * cfg['YIELD_B'] / float(cfg['YIELD_PROD'])
        return max(95.0, min(158.0, 180000.0 / max(tgt / share, 1) * 1.05)) * 1.04

    def feed():
        """일반 FP 배치를 계속 투입하는 '흐름'(simpy 프로세스) — 배치를 하나 넣고,
           목표에 맞는 시간만큼 기다렸다가 다음 배치를 넣기를 반복한다."""
        for i in range(N):   # i = 몇 번째 배치를 투입하는지(0부터). 최대 N개까지 넣는다
            if env.now > TODAY_H + 1200:        # 실적은 '현재'까지만(오늘 이후 약간 여유)
                break   # 오늘+50일을 넘어가면 더 투입하지 않고 반복 종료
            ab = random.uniform(26, 32)           # A/B 라인 착수 텀(시간) — 실적이라 배치마다 흔들림.
            #   범위를 26~42에서 좁혔다. A가 크게 앞서면 합류(공정6)에서 B를 기다리는 시간이 그대로 대기가 된다.
            env.process(p.prod(A.bname(30 + i), ab))
            # 그 달 판매계획에 맞춘 텀(계획과 동일 근거) + defer 일부 반영(큰 합성공백 방지)
            w = term_for(env.now) + min(p.extra_defer * 0.5, 60)   # w = 다음 배치를 넣기까지 기다릴 시간(h)
            p.extra_defer = 0.0
            w += random.uniform(-3, 3)            # 배치마다 ± 소폭 → 계획 근처에서 양방향 변동(똑같지 않게).
            #   예전엔 ±10이었는데, 두 배치가 우연히 붙어 들어오는 달이 생겨 그 달 대기가 두 배로 튀었다.
            yield env.timeout(max(cfg['AB_MIN_TERM'], w))   # 다음 배치 투입까지 가상 시계를 그만큼 흘려보냄

    # 제품B(=부산물) 탱크 잔량을 월 경계 시각 + 오늘 시각에 스냅샷(사진 찍듯 기록) 떠 둔다.
    #   나중에 '오늘부터 계획'할 때 "그 시점 탱크에 몇 kg 남아있었는지" 이어받기 위함.
    snap = {}   # snap = {기록 시각: 그때 제품B탱크에 남아있던 kg}
    snap_times = sorted(set([TODAY_H] + list(A.MS)))   # 사진 찍을 시각들 = 오늘 + 각 달 시작 시각(중복 제거 후 시간순)

    def mon():
        """정해진 시각(월 경계·오늘)마다 제품B탱크 잔량을 snap에 기록해 두는 감시용 흐름."""
        for t in snap_times:   # t = 사진 찍기로 정해둔 시각 하나(단위=시간)
            if t > env.now:   # 그 시각이 아직 안 왔으면 그때까지 가상 시계를 흘려보내고 기다린다
                yield env.timeout(t - env.now)
            snap[t] = round(p.B_tank, 1)

    env.process(feed())      # 위에서 정의한 두 가지 흐름을 동시에(가상 시계 위에서 병렬로) 등록
    env.process(mon())
    env.run()                 # 실제로 시뮬레이션 실행 — 여기서 위 흐름들이 시간 순서대로 진행됨
    p.B_tank_snap = snap
    return p


def month_of(h):
    """가상 시계 시각 h(예: 1234시간)가 몇 번째 달(0=1월)에 속하는지 찾아준다.
    (A.MS = 달 경계 시각 배열 — 각 달이 시뮬 시작으로부터 몇 시간째에 시작하는지 적어둔 것.)"""
    for i in range(MONTHS):                 # i = 확인 중인 달 번호(0=1월). 달을 하나씩 짚어 본다
        if A.MS[i] <= h < A.MS[i + 1]:   # 그 시각이 i월 시작~다음 달 시작 사이면 i월이 정답
            return i
    return None                        # 범위 밖(12월+)은 집계 제외


_CFG = E.make_config()


def monthly(blocks):
    """블록 목록(배치별 시작~끝 일정)을 받아, 달별로 '충진(FILL, 배치 완료 시점)'이
       끝난 개수를 세서 월별 생산량(kg)으로 환산한다. prod=일반 FP, prodB=부산물."""
    mm = {str(i): {'prod': 0, 'prodB': 0} for i in range(MONTHS)}   # 달마다 제품 2종의 생산량을 0부터 쌓아 갈 상자
    for b in blocks:   # b = 스케줄 블록 1개(어떤 배치가 어떤 설비를 언제부터 언제까지 쓰는지)
        if b['lane'] != 'FILL':   # 충진 설비가 아닌 블록은 '완료' 시점이 아니므로 생산량 집계에서 제외
            continue
        mi = month_of(b['end'])   # mi = 그 충진이 끝난 시각이 몇 번째 달인지
        if mi is None:   # 달력 창(1~12월) 밖에서 끝난 배치는 집계하지 않는다
            continue
        m = str(mi)   # 집계 상자의 키는 문자열('0'~'11')이라 문자로 바꿔 쓴다
        # 산출량은 설정에서 — 엔진이 실적·계획을 만든 것과 같은 설정(make_config: 기본값 + 사람이 고친 값). 코드에 250·270 을 박으면
        #   산출량을 바꿔도 더미의 월별 실적만 옛 값으로 남는다
        if b['kind'] == 'B' or b['batch'].startswith('제품B'):   # 제품B(부산물 재처리) 배치
            mm[m]['prodB'] += _CFG['YIELD_B']
        else:   # 그 외 = 일반 FP 배치
            mm[m]['prod'] += _CFG['YIELD_PROD']
    return mm


# ════════ [3] 계획(plan) 만들기 — '오늘' 시점에서 계획 한 번 ════════
# 계획 = plan_simpy를 오늘 기준으로 한 번 돌린 것. 이 plan을 쓰는 곳은 원재료 미래소비 예측
# 하나뿐이라(오늘 이후 블록만 필요) 오늘 스냅샷 한 번이면 충분하다. build() 안에서 직접 호출한다.
# ▶ 대시보드의 계획 막대·달성률은 이 plan이 아니라 prod_plan·plan_global을 쓴다.



# ════════ [4] 메인 진입점 — 이 함수 하나가 plan_actual.json을 통째로 만들어낸다 ════════
def build(seed=52, targets=None, gen_id=None):
    """이 파일의 핵심 함수. 아래 순서로 실행되며, 끝에서 결과 전체를 plan_actual.json에 저장한다.
       ① 지금 이 순간의 실제 날짜·시각을 읽어 달력(1~12월, '오늘' 위치)을 다시 맞춘다(real-now 앵커).
          → 그래서 이 스크립트를 언제 실행하든 대시보드의 '오늘' 표시가 실제 오늘과 일치한다.
       ② 실적(actual)을 시뮬레이션으로 만들고, 오늘 시점의 실제 상태를 스냅샷 떠서 계획(plan)을
          다시 짠다(plan_simpy.demand_match_plan) — 판매계획(prod_plan.json)을 반영.
       ③ 계획·실적·월별 생산량·달력 메타데이터를 한데 모아 JSON으로 저장한다.
       seed: 난수 시작점(고정하면 항상 같은 더미가 나옴). targets: 월별 판매목표를 직접
       넘기면 prod_plan.json 대신 이 값을 쓴다(주로 테스트·미리보기용)."""
    global TODAY_H, ADOPT_M, N, CUR_IDX
    # ── 실제 현재 시각 기준으로 앵커 (그 해 1~12월 전체 창, 오늘=현재 시·분 = 빨간 현재선과 일치) ──
    now = datetime.datetime.now()   # datetime.datetime.now() = 지금 이 순간의 실제 날짜·시각을 읽어온다
    CUR_IDX = now.month - 1            # 현재 달 인덱스(1월=0) → 창 = 그 해 1~12월
    ADOPT_M = 0                        # 1월부터 전 달 계획 생성(연초부터 빈 구간 없이 채운다)
    A.set_calendar(_add_months(now.date().replace(day=1), -CUR_IDX), MONTHS)
    TODAY_H = A.MS[CUR_IDX] + (now.day - 1) * 24 + now.hour + now.minute / 60.0   # 오늘 '지금' 시각
    TODAY_H = round(TODAY_H, 2)
    N = int(round(TODAY_H / 95)) + 4                   # 배치 수 상한(최소텀 기준). feed는 오늘+여유에서 시간으로 종료
    sp = dict(targets) if targets is not None else _load_sales()     # 월별 판매계획(달인덱스:kg)
    pa = run(seed=seed, target_by_month=sp)  # 실적(더미). ▶ 실배포에선 이 줄 대신 RTDB에서 읽은 과거 실적을 넣는다
    actual = sorted(pa.blocks, key=lambda b: (b['start'], b['lane']))
    tsnap = getattr(pa, 'B_tank_snap', {})
    tank_at_today = tsnap.get(TODAY_H, float(E.DEFAULT['TANK_INIT']))
    # ── 계획(plan) = 오늘부터 판매계획을 맞추는 수요매칭 계획(inject_at) ──
    #    대시보드 Simulation(plan_global)과 같은 방식. 이 plan은 원재료 미래소비 예측(warehouse)에만 쓰인다.
    #    (대시보드 계획막대·달성률은 이 plan이 아니라 plan_global이 실시간으로 따로 계산한다.)
    cfg_plan = E.make_config()   # 계획에 쓸 공정 설정
    pp = R.demand_match_plan(actual, TODAY_H, sp, cfg_plan, tank_init=tank_at_today)   # 수요매칭 계획(공용 함수)
    plan = sorted([b for b in pp.blocks if b['end'] > TODAY_H], key=lambda b: (b['start'], b['lane']))   # 오늘 이후 계획 블록만
    lanes = [{'id': l, 'label': E.LANE_LABEL[l]} for l in E.LANES]   # l = 설비(레인) 코드 하나 → 화면에 쓸 {코드, 한글 이름} 목록
    makespan = max(b['end'] for b in plan + actual)   # 계획·실적을 통틀어 가장 늦게 끝나는 시각(b = 블록 1개)
    out = dict(
        lanes=lanes,
        plan=plan, actual=actual,
        plan_monthly=monthly(plan), actual_monthly=monthly(actual),   # 월별 계획/실적 생산량(kg) — plan_monthly는 export_csv가 참고
        tank_at_today=round(tank_at_today, 1),
        prod_plan={str(M): int(sp.get(M, 1500)) for M in range(MONTHS)},  # 월별 생산계획 1~12월(설정서 편집). M = 달 번호
        seed=seed,
        gen_id=gen_id or datetime.datetime.now().strftime('%Y%m%d%H%M%S'),   # 데이터 세계의 신원 — 월 목표 저장은 같은 값을 넘겨 유지하고, 재생성만 새로 찍는다
        gen_prod_plan={str(M): int(sp.get(M, sp.get(str(M), 1500))) for M in range(MONTHS)},   # 이 실적을 만들 때 쓴 월 목표 — 지난 달 실적을 다시 만들지 않기 위한 기준
        makespan=round(makespan, 1),
        today_h=TODAY_H,
        adopt_m=ADOPT_M,
        adopt_h=A.MS[ADOPT_M],
        # ── 달력 메타데이터(실제 현재 기준) — 소비자(app_server 등)가 이걸 읽어 동기화 ──
        start_date=A.START_DATE.isoformat(),
        month_labels=A.MONTH_LABEL,
        ms=A.MS,
        cur_month=CUR_IDX,
        actual_done=len(pa.done), actual_nB=pa.nB,
    )
    # ── 여기까지 만든 계획·실적·통계를 전부 plan_actual.json 파일로 저장 ──
    # 대시보드(app_server.py)가 시작될 때 이 파일을 읽어서 화면에 뿌린다.
    safe_io.write_json("plan_actual.json", out)
    _drop_derived()
    return out


def _drop_derived():
    """스케줄에서 파생되는 더미 CSV(BOM·PQC·IQC)를 지운다 — 다음 build() 때 새 스케줄로 다시 시드된다.

       이 파일들은 배치번호도 날짜도 스케줄에서 받아 온다. 스케줄만 새로 만들고 두면
       없는 배치를 가리키는 투입·분석 기록이 남는다.
       단 **사람이 화면에서 입력한 BOM 행(fresh=1)은 남긴다** — 지우면 짝으로 남긴 창고 출고
       기록만 고아로 남아 재고가 어긋나고, 사용자 입력이 경고 없이 사라진다. 새 스케줄에 없는
       배치를 가리키게 될 수는 있지만 화면의 행 삭제(✕)로 정리할 수 있다."""
    import csv as _csv
    import bom, pqc, iqc
    kept = []                # 사용자가 입력한 BOM 행들(fresh=1)
    try:
        if os.path.exists(bom.CSV):
            with open(bom.CSV, encoding='utf-8-sig', newline='') as f:
                kept = [r for r in _csv.DictReader(f) if str(r.get('fresh', '')).strip() in ('1', 'true', 'True')]
    except OSError:
        pass
    for p in [bom.CSV, pqc.CSV] + list(iqc.CSVS):
        try:
            if os.path.exists(p):
                os.remove(p)
        except OSError:      # 다른 프로그램이 열고 있으면 지우지 못한다 — 재생성만 건너뛴다
            pass
    if kept:
        try:
            bom._ensure()    # 새 스케줄로 먼저 시드하고, 그 뒤에 사용자 행을 다시 붙인다
            with open(bom.CSV, 'a', encoding='utf-8-sig', newline='') as f:
                w = _csv.DictWriter(f, fieldnames=bom.HEADER)
                for r in kept:
                    w.writerow({k: r.get(k, '') for k in bom.HEADER})
        except OSError:
            pass


# ════════ [5] 자체 점검 — 이 파일을 직접 실행(python gen_dummy.py)하면 이상 없는지 자동 확인 ════════
#   대시보드와는 무관. "설비 겹침이 없는지" "오늘 걸친 배치가 무엇인지" 같은
#   말이 되는 데이터인지 사람이 눈으로 확인하기 쉽게 요약해서 출력해준다.
if __name__ == "__main__":   # 이 파일을 직접 실행(python gen_dummy.py)했을 때만 = 다른 파일이 불러 쓸 땐 실행 안 됨
    o = build()
    # 검증: 겹침 / 오늘 걸친 배치 / 합성 최대공백
    def overlaps(blocks):
        """같은 설비(lane)에 배정된 배치들이 시간상 겹치는 건수를 센다(0이어야 정상 —
           한 설비에서 두 배치를 동시에 진행할 수는 없으므로)."""
        by = {}   # by = {설비 코드: 그 설비를 쓴 블록 목록}
        for b in blocks:   # b = 블록 1개. 설비별로 나눠 담는다
            by.setdefault(b['lane'], []).append(b)
        ov = 0   # ov = 지금까지 발견한 겹침 건수
        for lane, bl in by.items():   # lane = 설비 코드, bl = 그 설비를 쓴 블록 목록
            bl = sorted(bl, key=lambda x: x['start'])   # 시작이 이른 순으로 줄 세운다
            for i in range(len(bl) - 1):   # i = 앞 블록의 순번. 바로 뒤 블록과 한 쌍씩 비교
                if bl[i]['end'] > bl[i + 1]['start'] + 0.1:   # 앞 블록이 끝나기 전에 뒤 블록이 시작 = 겹침(0.1h는 반올림 오차 허용)
                    ov += 1
        return ov
    print(f"plan {len(o['plan'])}블록(겹침 {overlaps(o['plan'])}) / actual {len(o['actual'])}블록(겹침 {overlaps(o['actual'])})")
    # 오늘 시점에 걸쳐 있는 배치
    first = {}   # first = {배치번호: 그 배치가 가장 먼저 시작한 시각}
    for b in o['actual']:   # b = 실적 블록 1개
        first[b['batch']] = min(first.get(b['batch'], 9e9), b['start'])   # 지금까지 본 것 중 더 이른 시작 시각을 남긴다
    # 오늘 전에 시작해서 오늘 이후까지 이어지는 배치 = 오늘 시점에 진행 중인 '이월 배치'
    carry = sorted({b['batch'] for b in o['actual'] if first[b['batch']] < TODAY_H and b['end'] > TODAY_H})
    print("오늘 걸친 이월배치:", carry)
    # 합성(1차합성A) 배치간 최대공백
    syn = sorted([b for b in o['actual'] if b['lane'] == 'R1_A'], key=lambda x: x['start'])   # 1차합성 A라인 블록만 시간순으로
    gaps = [round(syn[i+1]['start'] - syn[i]['end']) for i in range(len(syn)-1)]   # i번째 배치가 끝나고 다음 배치가 시작할 때까지 쉰 시간(h)
    print(f"실적 1차합성A 배치간 공백(h): 최대 {max(gaps) if gaps else 0}, 평균 {round(sum(gaps)/len(gaps)) if gaps else 0}")
