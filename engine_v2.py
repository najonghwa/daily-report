# -*- coding: utf-8 -*-
"""
════════════════════════════════════════════════════════════════════════
 이 파일이 하는 일 (engine_v2.py) — FP 생산 시뮬레이션 "엔진" 본체
════════════════════════════════════════════════════════════════════════
 · 왜 필요한가: 실제 공장(설비 A/B 2라인, 정제 3단계, 충진 등)의 하루하루를
   컴퓨터 안에서 "가짜로 돌려 보는" 시계 역할을 한다. 설비가 한 대뿐이면
   배치들이 순서를 기다려야 하는데, 이 파일이 그 대기·점유·완료 시각을
   전부 계산해 준다. (simpy = "가상의 공장 시계"를 만들어 주는 라이브러리.
   실제 공장의 배치 스케줄을 미리 눈으로 볼 수 있게 해 준다.)
 · 입력: DEFAULT(아래 CONFIG 딕셔너리 — 스텝별 소요시간·산출량·규칙),
   배치 개수(n_batches), 배치 투입 간격(term), 모드(plan=계획대로/actual=편차 있는 실적).
 · 출력: Plant 객체 — 배치별 완료시각(done), 설비별 점유기록(blocks:
   어느 배치가 어느 설비를 언제~언제 썼는지 = 간트차트 원본 데이터),
   생산이력(prod_hist: 언제 몇 kg 나왔는지).
 · 누가 부르는가: plan_simpy.py(오늘 스냅샷 계획이 이 Plant 클래스를
   그대로 가져다 씀)·app_server.py(간접, plan_simpy 경유)·
   gen_dummy.py(더미 계획/실적을 만들 때 Plant·DEFAULT를 가져다 자체 루프로 돌림).
 · 전체 흐름:
   ① DEFAULT로 "공장 규칙"(스텝 시간·산출량·A/B텀·부산물 트리거 등) 정의
   ② hold() = 설비 1대를 "차례로" 쓰게 만드는 공용 함수(정비 회피 포함). **가공이 끝나도 다음 설비를
      잡을 때까지 비우지 않는다**(prev/keep) — 물질이 든 설비에 다음 배치가 들어올 수 없다
   ③ Plant = 공장 전체(설비들 + 제품B탱크 + 누적 생산량)를 담는 상자
   ④ Plant.prod/prodB = 배치 하나가 태어나서 완제품이 되기까지의 여정
   ⑤ simulate() = 여러 배치를 정해진 간격으로 계속 투입하며 전체를 실행
 - 모든 시간/수량/옵션을 CONFIG(DEFAULT)로 분리
 - A/B 두 라인은 각자 Pre정제를 거친 뒤 1차정제에서 합류(합류 지점 고정)
 - 계획=배치타임 그대로 / 실적=편차(jitter)

"""
import align_metrics as _A   # 배치 이름의 연도 두 자리(달력 단일 출처)
import simpy, random, copy
# simpy = 가상의 공장 시계(설비 점유·대기·시간흐름을 시뮬레이션해 주는 라이브러리)
# ── 줄서기 우선순위 사다리 ─────────────────────────────────────────────────────
#   PriorityResource는 **숫자가 작을수록 먼저** 배정한다. 여기 다섯 단이 전부이고,
#   plan_simpy도 이 이름을 가져다 쓴다 — 값을 흩어 놓으면 한 단을 옮겼을 때 다른 파일의
#   주석과 규칙이 조용히 거짓이 된다(예: 이월을 -60으로 내리면 A분·B분 사이 페어 보호가 깨진다).
PRI_MAINT = -100    # 정비(설비 정지) — 어떤 배치보다 앞. 단 이미 돌고 있는 스텝은 못 끊는다
PRE_RESUME = -50    # A분과 B분 사이에서 정비 때문에 놓았던 PRE를 다시 잡을 때.
                    #   정비보다는 뒤, 이월·제품B보다는 앞 — **정비만** 페어 사이로 들어오게 해서
                    #   그 틈에 다른 배치가 끼지 못하게 한다(줄 끝으로 가면 페어 보호가 깨진다)
PRI_CARRY = -10     # 이월 스텝 — "이미 시작된 일"이 새 일보다 먼저
PRI_FIRST = 0       # 제품B 재처리 — 새치기 허용(설비를 오래 놀리지 않으려는 설계)
PRI_BATCH = 1       # 일반 신규·제품B의 3차정제 — 이월(PRI_CARRY) 뒤에 선다
#   (일반 배치가 Pre정제에 설 때만 1.0~2.0의 미세 순위를 쓴다 — `_pre_pri` 참고.
#    PRI_BATCH보다 크거나 같아 이 사다리를 넘지 않는다.)

# random = 실적 모드의 편차(jitter)·부산물 적립량에 쓰는 난수
# copy   = DEFAULT 설정값을 안전하게 복제(원본 훼손 방지)

# ════════ [1] 파라미터 — 여기 숫자/옵션만 고치면 공장 전체 규칙이 바뀐다 ════════
DEFAULT = dict(
    # --- 스텝 시간(h) : 배치 하나가 그 설비를 붙잡고 있는 시간(=배치타임) ---
    R1=72, R2=36, FILTER=12, DRYER=18, PRE=48, D1=66, D2=66, D3=66, FILL=24,   # 정제는 차수마다 따로 적는다(옛 설정의 D 하나는 make_config 가 셋에 편다)
    PRE_B=66,            # 제품B(부산물 재처리) 배치의 Pre정제 시간 — 부산물은 합성 없이 바로 Pre부터 도는데 일반 Pre(48h)보다 김
    # --- 산출량(kg) : 배치 1개가 완료되면 나오는 제품 무게 ---
    YIELD_PROD=250, YIELD_B=270,   # 일반 FP=250 / 부산물 재처리(제품B)=270
    # --- 제품B(부산물 재처리) ---
    B_KG=30, B_TRIGGER=360, TANK_INIT=230,   # 정제(D1·D2·D3) 한 차수가 끝날 때마다 부산물 B_KG(kg)이 탱크에 쌓이고, B_TRIGGER 를 넘으면 그 순간 재처리 배치 자동 투입. TANK_INIT 은 실적 이어 계산의 출발값(예시 데이터)
    # --- 라인 텀 최소(h) : A라인·B라인을 동시에 투입할 수 없고 최소 이만큼은 간격을 둬야 하는 하드 제약 ---
    AB_MIN_TERM=24,
    AB_GAP=0,                  # A/B 라인 텀(h). 0이면 자동 = Pre정제 시간(A의 Pre가 끝날 때 B가 도착 → 대기 0)
                               #   이 자동 규칙은 계획 경로(plan_simpy)에서 적용된다 — 이 파일의 simulate()는 AB_MIN_TERM을 쓴다
    # defer(투입 지연)는 상시 적용: 제품B가 병목을 점유하면 그 순간 가장 막힌 설비의 대기시간만큼
    # 다음 합성 투입을 미룬다(안 미루면 정제 앞에 재공만 쌓임).
)
HMON = 30*24   # 한 달 = 30일 × 24h. 이 시뮬레이션의 모든 시간 단위는 "시간(h)"이고, 시각은 0시부터 흘러가는 상대시각
SYNTH_ORDER=["R1","R2","FILTER","DRYER"]   # 합성부(A·B 라인이 각자 통과) 순서
DIST_ORDER=["D1","D2","D3"]                # 합류 후 정제 순서
LANES=["R1_A","R1_B","R2_A","R2_B","FILTER","DRYER","PRE","D1","D2","D3","FILL"]   # 공정 순서대로 나열한 설비(레인) 이름 목록
LANE_LABEL={"R1_A":"1차합성 A","R1_B":"1차합성 B","R2_A":"2차합성 A","R2_B":"2차합성 B",
 "FILTER":"필터","DRYER":"용매제거","PRE":"Pre.정제","D1":"1차정제","D2":"2차정제","D3":"3차정제","FILL":"충진"}   # 레인 코드 → 화면에 보여줄 한글 이름

# ════════ [2] hold() — 설비 1대를 "줄 서서" 쓰는 공용 함수 ════════
def hold(env, res, dur, priority=0, rec=None, on_acquire=None, maint=None, prev=None, keep=False, held=None):
    """설비 한 대를 빌려서 → dur 시간 동안 쓰고 → 반납한다. (예: Pre정제기를 45시간 쓴다)

    ┌─ 받는 값 7개 ────────────────────────────────────────────────────────────
    │  ※ 앞의 3개(env·res·dur)는 반드시 줘야 하고, 뒤의 4개는 안 주면 기본값이 쓰인다.
    │    (`priority=0`, `rec=None` 처럼 =뒤에 적힌 게 "안 주면 이 값" 이라는 뜻. None = 없음)
    │
    │  env   : 가상 시계. 공장 전체가 이거 하나를 같이 본다.
    │            들어있는 값은 딱 둘 — env.now(지금 몇 시, 숫자) + 앞으로 할 일 예약장부.
    │            env.timeout(45) = "45시간 뒤에 깨워줘"를 그 장부에 적는 것.
    │
    │  res   : 쓸 설비 한 대. Plant가 미리 만들어 둔 것이 넘어온다.
    │            예) self.PRE(Pre정제기) · self.D1(1차정제기) · self.R1["A"](1차합성 A라인)
    │            설비 안에는 users(지금 쓰는 중) / queue(줄 서서 대기) 목록이 들어 있다.
    │
    │  dur   : 그 설비를 몇 시간 붙잡고 있을지. duration(소요시간)의 줄임. 숫자(h).
    │            예) Pre정제 45 · 1차합성 78 · 충진 30
    │
    │  priority : 줄 설 때의 우선순위. 숫자가 '작을수록' 먼저 배정된다(기본 0).
    │            예) 제품B가 Pre정제를 먼저 잡을 때 0, 정비는 -100(무조건 1등).
    │
    │  rec   : "다 쓰고 나면 이 함수로 알려줘" — 숫자가 아니라 함수 자체를 받는다.
    │            hold는 시작·끝 시각만 알 뿐 '어느 배치의 무슨 스텝'인지는 모르기 때문에,
    │            부르는 쪽이 그 정보를 미리 담아둔 함수를 건네준다. 결과 = 간트차트 막대 1개.
    │            None이면 기록 안 하고 넘어감.
    │
    │  on_acquire : "설비를 잡는 그 순간 딱 한 번 실행할 함수". rec과 달리 작업 '시작 전'에 불린다.
    │            쓰임: A라인이 실제로 착수한 시각을 찍어 두고, 거기서 48h 뒤에 B라인을 투입(A/B 텀 규칙).
    │            투입시각이 아니라 착수시각 기준이라야 정비로 A가 밀릴 때 B도 같이 밀린다.
    │
    │  maint : 그 설비에 잡힌 정비 구간 목록. [(시작시각, 끝시각), ...] 모양.
    │            예) [(120, 130)] = 120시~130시 정비.  None이면 정비 없음(검사 통째로 건너뜀).
    │
    │  prev  : (앞 설비, 그 설비의 번호표). **앞 설비에 든 채로 줄을 선다** — 물질은 다음 설비를 잡기
    │            전에는 갈 곳이 없다. 이 설비를 잡는 순간 앞 설비를 반납한다(그때 물질이 옮겨 간다).
    │            앞 설비가 이 설비와 같은 것이면(같은 설비에 두 구간이 이어 기록된 경우) 새로 뽑지 않고
    │            그 번호표를 그대로 이어 쓴다. None 이면 빈손으로 줄을 선다(첫 공정·제품B의 Pre정제).
    │
    │  keep  : True 면 가공이 끝나도 반납하지 않고 번호표를 **돌려준다** — 다음 설비를 잡을 때까지 물질이
    │            여기 남아 있어야 하므로, 부르는 쪽이 그 번호표를 다음 hold 의 prev 로 넘긴다.
    │            마지막 공정(충진)과 중간에 빼내는(드레인) 자리만 False 로 바로 반납한다.
    │
    │  held  : **이미 이 설비를 잡고 있는 번호표**(같은 배치의 다른 줄이 넘겨준 것). 새로 줄을 서지 않고 그대로 쓴다 —
    │            이월 재생에서 A분 Pre정제가 끝난 뒤 B분이 같은 유닛을 이어 받는 자리다(prev 는 그대로 비운다).
    └──────────────────────────────────────────────────────────────────────────

    simpy의 Resource = "설비 1대를 쓰는 순번표"라고 생각하면 된다. 앞 배치가 그 설비를 다 쓰고
      반납(release)하기 전엔, 뒤 배치는 request()를 걸어놓고 자기 차례가 올 때까지 그냥 기다린다.
    정비 룩어헤드: 지금 시작하면 그 스텝이 정비 구간과 겹치는 경우, '진행 중 정비 불가' 규칙에 따라
      **정비가 끝난 뒤**부터 시작하도록 대기한다(중간에 멈췄다 재개 X — 반응 중인 설비는 못 세우므로).

    ── 예시로 따라가기 (지금 100시, Pre정제 48h, 이 설비에 정비 120~130시) ──
      1바퀴: 100시에 시작하면 100~148시 → 정비 120~130시와 겹침 → 130시까지 대기(시계 100→130)
      2바퀴: 130시에 시작하면 130~178시 → 안 겹침 → 번호표 뽑고 → 차례 오면 사용 시작
             → 48시간 가공(시계 130→178) → rec(130,178)로 간트막대 기록 → 설비 반납

    ── 설비는 가공이 끝났다고 비는 것이 아니다 ──
      A 공정이 끝난 물질은 B 설비에 자리가 나야 옮겨 간다. 그동안 A 설비에는 그 물질이 그대로 들어 있어
      다음 배치가 A 에 들어올 수 없다. 전에는 가공이 끝나는 순간 반납해서, B 가 C 를 기다리느라 꽉 막혀
      있는데도 다음 배치가 A 를 시작하는 계획이 나왔다(현장: "이러면 안 되는데"). 그래서 기다리는 자리가
      앞 설비 안이 되게 — 줄은 앞 설비에 든 채로 서고(prev), 잡으면 그때 앞 설비를 비운다.
      기록(rec)은 전처럼 **가공 구간**만 남긴다. 가공 끝 ~ 다음 설비 획득 사이가 곧 그 설비에서의 대기이고,
      간트는 그 틈을 '대기' 띠로 그린다(wait_spans_detail) — 두 그림이 같은 사실을 말하게 된다.
    """
    if held is not None:
        req = held   # 같은 배치의 다른 줄이 잡아 둔 설비를 이어 받는다 — 줄을 서지 않는다
    elif prev is not None and prev[0] is res:   # 같은 설비에 이어 기록된 구간 — 이미 들고 있는 번호표를 그대로 쓴다
        req = prev[1]; prev = None
        #   이미 잡고 있는 설비라 놓고 다시 설 수가 없다(놓으면 물질이 갈 곳이 없다). 정지 창과 겹치면 **든 채로** 창이
        #   끝나길 기다린다 — 정지는 물질이 남은 설비도 등록한 시각 그대로라(plan_simpy.blackout_proc), 물질은 남고 가공만 쉰다.
        while maint:
            wait_to = max((me for ms, me in maint if env.now < me - 1e-9 and env.now + dur > ms + 1e-9), default=None)
            if wait_to is None or wait_to <= env.now:
                break
            yield env.timeout(wait_to - env.now)
    else:
        while True:
            if maint:
                wait_to = None   # 담을 내용: 가장 늦게 끝나는 정비의 종료시각(= 언제까지 기다려야 하는지)
                for ms, me in maint:   # ms = 그 정비의 시작시각, me = 끝나는 시각
                    #   조건1  env.now < me      : 지금이 정비 끝나기 전이다
                    #   조건2  env.now+dur > ms  : 지금부터 dur시간 돌리면 정비 시작 시각을 넘어선다
                    #   → 둘 다 참 = 내 작업 구간과 정비 구간이 시간상 겹친다는 뜻
                    if env.now < me - 1e-9 and env.now + dur > ms + 1e-9:
                        #   → 처음 걸린 정비면 그 종료시각을, 이미 있으면 둘 중 더 늦은 시각을 남긴다
                        #     (여러 정비와 겹치면 제일 늦게 끝나는 것까지 기다려야 하므로)
                        wait_to = me if wait_to is None else max(wait_to, me)
                if wait_to is not None and wait_to > env.now:
                    yield env.timeout(wait_to - env.now)   # 앞 설비(prev)에 든 채로 기다린다
                    #   → 기다린 뒤 처음부터 다시 검사(기다리는 사이 또 다른 정비와 겹치게 될 수 있으므로)
                    continue
            # ── 이 설비를 쓰겠다고 "줄 서는" 부분 ──
            #   res.request() = 은행 번호표를 뽑는 것과 같다. 뽑아서 나온 번호표를 req에 담아 두고,
            #   바로 아래 `yield req`에서 내 번호가 불릴 때까지 기다렸다가, 다 쓰면 res.release(req)로 반납한다.
            #   (req = request(요청)의 줄임말. 내용물은 없고, 나중에 반납할 때 '아까 그 번호표'를 가리키는 용도)
            #   이 공장의 설비는 전부 '우선순위 줄서기'(PriorityResource) — 숫자가 작을수록 먼저 배정(0=최우선, 정비는 -100).
            req = res.request(priority=priority)
            yield req   # 시간이 흐른다 — 내 번호가 불릴 때까지(앞 배치가 반납할 때까지) 대기
            # 설비를 잡은 뒤 다시 검사한다 — 줄을 서는 동안 시간이 흘러 정비 구간에 걸릴 수 있다.
            #   걸리면 설비를 놓고 처음부터 재시도(정비 이후로 다시 대기).
            if maint and any(env.now < me - 1e-9 and env.now + dur > ms + 1e-9 for ms, me in maint):
                res.release(req)   # release = 반납. 방금 받은 번호표를 도로 돌려준다(다른 배치가 쓸 수 있게)
                continue   # 처음부터 다시(다음 바퀴에서 정비 이후로 재대기)
            break
    if prev is not None and prev[0] is not res:
        prev[0].release(prev[1])   # 다음 설비를 잡았다 — 물질이 옮겨 갔으니 이제 앞 설비를 비운다
    if on_acquire:
        on_acquire()
    s = env.now   # s = 가공을 실제로 시작한 시각(나중에 '언제부터 언제까지' 기록할 때 쓰려고 지금 붙잡아 둠)
    yield env.timeout(dur)   # 여기서 dur시간(예: 48h) 동안 이 설비를 붙잡은 채로 가공 — 시뮬 시계가 그만큼 진행
    if rec:   # 기록 함수가 넘어온 경우에만(안 넘어오면 기록 없이 그냥 지나감)
        rec(s, env.now)   # 시작시각 s, 끝난시각 env.now 두 개를 넘겨 호출 → 간트차트 막대 1개가 만들어짐
    if keep:
        return req   # 반납하지 않는다 — 다음 설비를 잡을 때(다음 hold 의 prev) 비운다
    res.release(req)   # 마지막 공정 — 다 썼으니 반납. 줄 서 있던 다음 배치가 이어서 이 설비를 씀

# ════════ [3] Plant — 공장 전체를 담는 상자(설비들 + 제품B탱크 + 누적 생산량) ════════
class Plant:
    """공장 전체 상태를 담는 상자. 설비(자원) 하나하나 + 제품B탱크 잔량 + 누적 생산량 +
       지금까지 벌어진 모든 점유 기록(blocks)을 갖고 있다. 배치 하나의 여정(prod/prodB)이
       진행되면서 이 안의 설비들을 공정 순서대로 빌려 쓴다(빌린다=request, 다 쓰면 release)."""
    def __init__(self, env, cfg, jitter=0.0):
        self.env=env; self.cfg=cfg; self.jitter=jitter   # env=가상 시계, cfg=DEFAULT류 파라미터, jitter=실적 모드에서 소요시간을 흔드는 편차 폭(0=계획처럼 딱 맞춤)
        # ── 설비(자원) 만들기 ──
        #   전 설비 = PriorityResource("우선순위 줄서기" 창구): 대기줄에서 급한 것(priority 숫자가 작은 것)이
        #   앞으로 가되, '이미 돌고 있는 배치'는 절대 중간에 끊지 않는다.
        #   이유 = 이 공장 규칙: "한번 시작한 배치는 끝까지 돌린다. 진행 중인 설비는 정비 불가."
        #          (반응 중인 반응기를 도중에 세울 수 없으므로)
        #   정비도 뺏는 방식이 아니라, hold()가 "지금 시작하면 정비와 겹치나?"를 미리 보고
        #   정비가 끝난 뒤로 시작을 미루는 방식(룩어헤드)으로 처리한다.
        PRES=lambda: simpy.PriorityResource(env,1)   # capacity=1 : 이 설비는 한 대뿐 = 동시에 배치 1개만 처리
        self.R1={"A":PRES(),"B":PRES()}   # 1차합성 설비 A라인/B라인(서로 다른 설비라 A·B는 동시에 돌 수 있음)
        self.R2={"A":PRES(),"B":PRES()}   # 2차합성 설비 A/B
        self.FILTER=PRES(); self.DRYER=PRES()   # 필터, 용매제거 — A/B 합류 전, 공용 설비 1대씩(A와 B가 순서대로 통과)
        self.PRE=PRES()   # Pre정제 — A/B 페어를 "묶어서" 직접 점유하는 특수 로직(_acquire_pre)이 쓰는 설비. 종류는 다른 설비와 같음
        self.D1=PRES(); self.D2=PRES()   # 1차정제·2차정제 설비 각 1대
        self.D3=PRES()   # 3차정제: 제품B·일반 배치가 함께 줄 서는 설비(한 대뿐이라 동시 사용 불가)
        self.FILL=PRES()   # 충진 설비 1대
        self.B_tank=float(cfg["TANK_INIT"]); self.B_armed=False   # 제품B탱크 현재 잔량(kg) / armed=이미 360kg 트리거를 쐈는지(중복 발동 방지 플래그)
        self.B_manual=[]   # 사람이 예약해 둔 제품B 이름(대기열) — 다음 발동이 이 이름을 가져간다.
        self.B_skip=set()  # 수동 제품B가 이미 쓰는 번호 — 자동 번호가 피해 간다.
        #   예약 이름을 꺼내 쓸 때 nB는 안 오르므로, 막지 않으면 뒤의 자동 발동이 같은 이름을
        #   다시 만들어 **서로 다른 두 여정이 한 이름으로 뭉친다**(공정 순서가 역전돼 보인다).
        #   제품B는 탱크에서 나오는 물건이라 '언제'는 부산물이 정하고 사람은 '순서'만 정할 수 있다.
        #   발동을 거치지 않고 따로 띄우면 문턱만큼 모이지도 않은 잔량으로 제품B가 생긴다.
        self.nB=0; self.product=0.0   # 제품B(부산물) 일련번호 카운터, 누적 생산량(일반FP+부산물 합산 kg)
        self.done={}; self.blocks=[]; self.extra_defer=0.0; self.prod_hist=[]   # done=배치별 완료시각 / blocks=모든 설비 점유기록(간트차트 원본) / extra_defer=다음 합성 투입을 얼마나 미룰지 누적된 값 / prod_hist=(시각,kg,종류) 생산이력 리스트
        self.maint={}   # {레인: [(ms,me),...]} env상대시각 정비 구간 목록 — hold()의 룩어헤드가 참조(비어있으면 정비 영향 없음)
        self._synth_seq={}   # 배치 → 합성 착수 순번. Pre정제 줄서기에서 '먼저 합성한 배치가 먼저'를 지키는 데 쓴다.
        self._ftick={}   # 필터 진입 순번표 {열쇠: 들어갔다는 신호} — 아래 ftick_* 참고
        self.holder={}   # 설비 → 지금 그 설비를 잡은 배치. 설비가 비어 있으면 뜻이 없다(res.users 와 함께 본다) — 이월 페어의 위험 판정(plan_simpy._pre_hazard)이 쓴다
        self.procs=[]    # (이름, 프로세스) — 계획기가 끝나지 못한 여정(교착)을 찾는 데 쓴다
        self.stuck=[]    # 끝까지 못 간 배치 이름(plan_simpy 가 env.run() 뒤에 채운다)
    def J(self,v): return v*(1+random.uniform(-self.jitter,self.jitter)) if self.jitter>0 else v
    # J(v) = "지터 적용"의 줄임말. 계획(jitter=0)이면 그대로, 실적(jitter>0)이면 소요시간을 ±jitter 비율만큼 무작위로 흔들어 현실의 들쭉날쭉함을 흉내냄
    def bottleneck_ahead(self):
        # 현재 시점 각 정제단계(PRE/D1/D2/D3)의 "점유중+대기줄" 합계 시간을 추정 → 그중 최댓값 = 지금 이 순간 가장 막힌 병목
        c=self.cfg; m=0   # c = 이 공장의 설정값 묶음(DEFAULT 사본) / m = 지금까지 본 것 중 가장 오래 밀린 시간(병목 후보의 최댓값)
        # 정제 4단계(Pre정제·1차·2차·3차정제)를 하나씩 살펴본다. res = 그 설비 객체, dur = 그 설비의 배치 1개당 소요시간(h)
        for res,dur in [(self.PRE,c["PRE"]),(self.D1,c["D1"]),(self.D2,c["D2"]),(self.D3,c["D3"])]:
            occ=(len(res.queue)+len(res.users))*dur   # (대기줄 인원 + 지금 쓰는 인원) × 그 설비 배치타임 = 앞으로 그만큼은 밀린다는 추정 대기시간
            if occ>m: m=occ   # 지금까지 본 것보다 더 오래 밀려 있으면 그 설비가 새로운 "가장 막힌 곳" — 최댓값 갱신
        return m   # 이 값이 "다음 합성 투입을 얼마나 미룰지"(defer)로 그대로 쓰임 — 병목이 막힌 만큼 공장 입구를 쉬게 함
    def rec(self,lane,batch,kind,s,e,stream=None,note=None):
        # rec = "설비 점유 기록 1건 남기기". lane=어느 설비인지, batch=어느 배치인지, kind=종류(일반/부산물/정비 등), s=시작시각, e=끝난시각
        d=dict(lane=lane,batch=batch,kind=kind,start=round(s,1),end=round(e,1))   # d = 간트차트 막대 하나를 표현하는 기록(설비·배치·종류·시작·끝)
        if stream: d['stream']=stream   # A라인 것인지 B라인 것인지가 넘어온 경우에만 표시용으로 붙임(필터/용매제거/Pre는 A·B가 번갈아 통과해서 구분이 필요)
        if note: d['note']=note   # 정비(Event)의 사유 — 간트에서 막대에 마우스를 올렸을 때 '왜 세웠는지'가 보여야 한다
        self.blocks.append(d)   # 설비 점유 기록 1건 추가(이게 쌓여서 간트차트가 됨)
    def add_B(self):
        # 정제(D1/D2/D3) 한 스텝이 끝날 때마다 부산물 35~45kg(B_MIN~B_MAX 사이 변동값)을 탱크에 쌓는 함수.
        # prod()·prodB()가 D1·D2·D3 각각의 완료 직후 한 번씩 호출 — 그래서 D2가 끝난 시점에 360을 넘으면
        # D3를 기다리지 않고 바로 발동한다(현장과 동일).
        c=self.cfg; self.B_tank+=random.uniform(c["B_MIN"],c["B_MAX"])
        self.fire_B()
    def fire_B(self):
        # 탱크가 문턱 이상이고 아직 발동 안 했으면 제품B 를 띄운다 — 정제 한 차수가 끝날 때(add_B)와, 계획을 시작할 때 출발 잔량이 이미
        #   문턱 이상인 경우(plan_simpy) 둘이 쓴다. 시작 때를 안 보면 다음 정제가 끝날 때까지 제품B 가 계획에 안 섰다(약 67시간 늦게).
        c=self.cfg
        if not self.B_armed and self.B_tank>=c["B_TRIGGER"]:   # 부산물 360kg 트리거: 탱크가 기준치를 넘으면 자동으로 재처리 배치를 하나 투입
            self.B_armed=True   # "이미 트리거 쐈음" 표시
            if self.B_manual:   # 사람이 예약해 둔 것이 있으면 이번 발동을 그 이름으로 쓴다 — 발동 1회 = 인출 1회를 지키는 유일한 통로
                rid=self.B_manual.pop(0)
            else:
                self.nB+=1
                while self.nB in self.B_skip:   # 수동 제품B가 쓰는 번호는 건너뛴다(같은 이름 두 벌 방지)
                    self.nB+=1
                rid=f"제품B#{self.nB}"   # 부산물 배치 일련번호
            self.extra_defer += self.bottleneck_ahead()   # 부산물 재처리가 병목을 점유할 예정이니 그만큼 다음 합성 투입을 미룬다(defer).
            #   단, 이 값을 실제로 쓰는 곳은 '텀(고정 간격) 투입' 경로뿐이다 — 계획(inject_at) 경로는
            #   투입 시각이 이미 정해져 있어 bottleneck_cycle(제품B 부하 포함)·enforce_gap·right_shift가 같은 일을 한다.
            self.procs.append((rid,self.env.process(self.prodB(rid))))   # env.process = 이 시점부터 병렬로(다른 배치들과 동시에) prodB 여정을 시작시킴
    def use(self,res,lane,batch,kind,dur,priority=None,stream=None,on_acquire=None,prev=None,keep=False):
        # use = hold를 부르기 전에, hold가 모를 수밖에 없는 것들을 대신 채워 주는 포장 함수.
        #   hold는 "설비 하나를 몇 시간 쓴다"만 아는 범용 함수라 ①어느 배치의 무슨 스텝인지 ②그 설비의 정비표를 모른다.
        #   여기서 ①기록 함수를 만들어 붙이고 ②정비표를 찾아 넘기고 ③소요시간에 편차를 적용하고 ④우선순위 기본값을 채운다.
        #   이 넷을 부르는 곳 13군데에서 매번 반복하지 않으려고 한 곳에 모아 둔 것.
        pr = priority if priority is not None else 0   # 우선순위를 따로 안 정해줬으면 0(가장 높은 일반 우선순위)으로 취급. 숫자가 작을수록 먼저 배정
        def _oa():
            self.holder[lane]=batch   # 지금 이 설비에 든 배치(위험 판정용)
            if on_acquire: on_acquire()
        req = yield from hold(self.env,res,self.J(dur),pr,rec=lambda s,e: self.rec(lane,batch,kind,s,e,stream),on_acquire=_oa,maint=self.maint.get(lane),prev=prev,keep=keep)
        # yield from = hold()이라는 또 다른 "시간이 흐르는 함수"를 그대로 이어서 실행(위임). J(dur)로 지터 적용된 소요시간을 넘김
        return req   # keep=True 였으면 아직 반납 안 한 번호표 — 부르는 쪽이 다음 설비의 prev 로 넘긴다
    def _maint_wait(self,lane,dur):
        """정비 룩어헤드(Pre정제처럼 hold()를 안 쓰고 직접 점유하는 곳 전용):
           지금 이 설비에서 dur시간짜리 작업을 시작하면 정비 구간과 겹치는지 미리 보고, 겹치면 정비가 끝날 때까지 기다린다.
           (lane = 설비 이름 문자열, dur = 이번에 돌릴 작업의 소요시간(h))"""
        while True:   # 정비와 안 겹치는 시점이 될 때까지 반복 — 한 번 기다린 뒤 또 다른 정비와 겹칠 수 있어 다시 검사한다
            wins=self.maint.get(lane)   # wins = 이 설비에 등록된 정비 구간 목록 [(정비 시작시각, 정비 종료시각), ...]
            if not wins: return   # 그 설비에 등록된 정비가 없으면 바로 통과
            wt=None   # wt = 언제까지 기다려야 하는지(가장 늦게 끝나는 정비의 종료시각). None = 아직 기다릴 이유 없음
            for ms,me in wins:   # 등록된 정비 구간을 하나씩 꺼내 본다. ms = 그 정비의 시작시각, me = 끝나는 시각
                if self.env.now<me-1e-9 and self.env.now+dur>ms+1e-9:   # 지금(env.now)부터 dur시간 돌리면 그 구간이 이 정비 구간(정비 시작~정비 끝)과 겹치는가?(1e-9=딱 붙은 걸 겹침으로 오판하지 않으려는 여유값)
                    wt=me if wt is None else max(wt,me)   # 겹치면 이 정비 끝까지 미룸. 여러 개와 겹치면 그중 가장 늦게 끝나는 시각까지 기다려야 함
            if wt is not None and wt>self.env.now:   # 기다릴 이유가 생겼고 그 시각이 아직 미래라면
                yield self.env.timeout(wt-self.env.now)   # 정비 끝나는 시각까지 대기(여기서 시뮬레이션 시계가 흐름) → 다음 바퀴에서 다시 검사
            else:   # 겹치는 정비가 하나도 없으면(또는 이미 다 끝났으면) 더 기다릴 필요 없음
                return   # 지금 바로 시작해도 안전 — 함수 종료
    def _maint_cross(self,lane,dur):
        """지금 이 설비(lane)에서 dur시간짜리 작업을 시작하면 정비 구간과 겹치는지 True/False로만 알려준다.
           (설비 순번을 '받은 뒤' 다시 확인하는 용도 — 줄 서서 기다리는 사이 시간이 흘러 정비에 걸리는 경우가 있어서)"""
        # any(...) = 등록된 정비 구간(ms=정비 시작시각, me=정비 종료시각) 중 "하나라도" 지금 시작 구간과 겹치면 True. 등록된 정비가 없으면 빈 목록 → False
        return any(self.env.now<me-1e-9 and self.env.now+dur>ms+1e-9 for ms,me in (self.maint.get(lane) or []))
    # ── 필터 진입 순번 — 설비를 비우지 않는 규칙(hold 의 prev)이 서로 막히지 않게 하는 한 가지 약속 ──
    #   A분이 용매제거에 든 채로 Pre정제를 기다리는데, Pre정제는 앞 배치가 A분·B분 페어로 붙잡고 자기 B분을
    #   기다리고 있고, 그 B분은 필터에 든 채로 용매제거를 기다린다 — 셋이 서로를 기다려 영원히 멈춘다.
    #   이 고리는 **앞 배치의 두 라인 사이에 다음 배치의 라인이 끼어들 때만** 생긴다. 그래서 공유 설비의
    #   첫 자리(필터)에 들어가는 순서를 '먼저 합성한 배치 → 그 배치의 A분 → B분' 으로 세운다. 순서가 서면
    #   필터→용매제거→Pre정제가 한 줄로 흐르고(앞 배치의 B분이 늘 다음 배치의 A분보다 앞), 고리가 안 생긴다.
    #   순번표는 배치가 **출발할 때 두 라인 몫을 같이** 등록한다 — B분이 48h 뒤에 등록하면 그 사이에
    #   다음 배치 A분이 '앞에 아무도 없다'고 보고 들어간다. 열쇠는 비교 가능한 튜플이면 된다:
    #   이월 배치는 (0, 필터에 닿는 시각, 라인) · 신규 배치는 (1, 합성 순번, 라인) — 이월이 늘 앞이다.
    def ftick_reg(self,key):
        if key not in self._ftick: self._ftick[key]=self.env.event()
    def ftick_enter(self,key):
        ev=self._ftick.get(key)
        if ev is not None and not ev.triggered: ev.succeed()
    def ftick_wait(self,key):
        """내 열쇠보다 앞선 순번표가 전부 필터에 들어갈 때까지 기다린다(앞 설비에 든 채로)."""
        self.ftick_reg(key)
        while True:
            pend=[ev for k,ev in self._ftick.items() if k<key and not ev.triggered]
            if not pend: return
            yield self.env.all_of(pend)
    def _pre_pri(self,bn):
        """일반 배치가 Pre정제 줄에 설 때 쓸 우선순위 — 합성을 먼저 시작한 배치가 먼저 잡는다.
           왜 필요한가: 대기 중 정비에 걸리면 설비를 놓고 다시 줄을 서는데(_acquire_pre), 그 순간
             '먼저 요청한 순서'가 사라진다. 그래서 정비가 끝나는 순간 먼저 준비된 배치가 아니라
             '먼저 룩어헤드 대기에 들어간 배치'가 잡아, 나중 배치가 앞 배치를 추월한다.
             순서를 우선순위 숫자에 담아 두면 몇 번을 다시 서도 결과가 같다.
           값 범위: 1.0~2.0 — PRI_BATCH 이상이라 사다리의 다른 단을 넘지 않는다."""
        seq=self._synth_seq.get(bn)
        if seq is None: return 1.0
        return 1.0+min(seq,999999)*1e-6
    def _acquire_pre(self,dur,priority,prev=None,bn=None):
        """PRE 직접점유 공통: 룩어헤드 대기 → 획득 → 획득시점 재확인(대기 중 정비에 걸리면 놓고 재시도) → req 반환.
           PRE는 hold()를 안 쓰고 여기서 직접 request/release하는데, A+B 페어를 "붙여서" 점유해야 해서다(아래 prod 참고).
           prev = (앞 설비, 번호표) — A분이 들어 있는 용매제거. Pre정제를 잡는 순간 비운다(hold 의 prev 와 같은 규칙)."""
        while True:   # "정비와 안 겹치는 상태로 Pre정제 설비를 잡을 때까지" 반복 — 실패하면 놓고 다시 시도
            yield from self._maint_wait("PRE",dur)   # 정비와 안 겹치는 시점까지 미리 대기(앞 설비에 든 채로)
            req=self.PRE.request(priority=priority)   # req = Pre정제 설비의 '순번표'. priority는 숫자가 작을수록 먼저(0=최우선)
            yield req   # 시간이 흐른다 — Pre정제 설비가 빌 때까지 대기
            if self._maint_cross("PRE",dur):   # 대기하는 동안 시간이 흘러 정비와 겹치게 됐으면
                self.PRE.release(req); continue   # 순번을 반납하고 처음부터 다시(정비 이후로 재시도)
            if prev is not None:
                prev[0].release(prev[1])   # Pre정제에 들어갔다 — 앞 설비를 비운다
            if bn is not None: self.holder["PRE"]=bn
            return req   # 정비와 안 겹치게 잡았으므로, 이 순번표(req)를 호출한 쪽에 돌려줌(나중에 release로 반납해야 함)
    def fill(self,batch,kind,priority=PRI_BATCH,prev=None):
        yield from self.use(self.FILL,"FILL",batch,kind if kind!='prod' else 'fill',self.cfg["FILL"],priority=priority,prev=prev)
        # 충진 설비 사용(모든 배치 종류의 마지막 공정 — 여기서 완료로 집계됨)
    def synth_line(self,bn,ln,ready,started=None,from_step="R1"):
        # ─── synth_line: A 또는 B 라인 하나가 1차합성→2차합성→필터→용매제거를 순서대로 통과하는 흐름 ───
        # from_step: 이 라인을 어느 스텝부터 시작할지. 사람이 중간 설비에 배치를 꽂을 때 쓴다
        #   (예: 용매제거부터 다시 태우는 배치 → 거기서부터 충진까지 자동으로 이어진다).
        c=self.cfg
        i0=SYNTH_ORDER.index(from_step) if from_step in SYNTH_ORDER else 0   # 시작 스텝의 순번(모르는 이름이면 처음부터)
        first=True
        hand=None   # (설비, 번호표) — 지금 물질이 들어 있는 설비. 다음 설비를 잡을 때까지 비우지 않는다(hold 의 prev)
        tk=(1,self._synth_seq.get(bn,0),0 if ln=="A" else 1)   # 이 라인의 필터 진입 순번표 열쇠(prod 가 출발 때 등록해 둔 것)
        for st in SYNTH_ORDER[i0:]:
            # started: 첫 스텝을 '실제로 착수'한 순간 알림(정비로 밀렸으면 그 이후) → A/B 텀을 실제 착수 기준으로 유지
            oa=(lambda: (not started.triggered) and started.succeed()) if (started is not None and first) else None
            if st=="R1":
                req=yield from self.use(self.R1[ln],f"R1_{ln}",bn,"synth",c["R1"],on_acquire=oa,prev=hand,keep=True); hand=(self.R1[ln],req)   # 1차합성 — 반응 2단계를 한 설비에서 연속으로 진행(고체 부산물 생성)
            elif st=="R2":
                if first: yield from self.ftick_wait(tk)   # 2차합성부터 꽂힌 배치 — 설비를 잡기 **전에** 순번을 기다린다(잡은 채로 기다리면 앞 순번의 배치가 이 설비를 못 받아 서로 막힌다)
                req=yield from self.use(self.R2[ln],f"R2_{ln}",bn,"synth",c["R2"],on_acquire=oa,prev=hand,keep=True); hand=(self.R2[ln],req)   # 2차합성 — 최종 제품이 되는 반응
            elif st=="FILTER":
                yield from self.ftick_wait(tk)   # 앞 배치의 두 라인이 모두 필터에 든 뒤에야(2차합성에 든 채로 기다린다) — ftick_* 설명 참고
                _oa=oa
                oa2=(lambda: (self.ftick_enter(tk), _oa() if _oa else None))   # 필터를 잡는 순간 '들어갔다'를 알린다(뒤 순번이 움직인다)
                req=yield from self.use(self.FILTER,"FILTER",bn,"prep",c["FILTER"],stream=ln,on_acquire=oa2,prev=hand,keep=True); hand=(self.FILTER,req)   # 필터 — 고체 부산물 여과. A/B 어느 라인이 지났는지 함께 기록
            else:
                req=yield from self.use(self.DRYER,"DRYER",bn,"prep",c["DRYER"],stream=ln,on_acquire=oa,prev=hand,keep=True); hand=(self.DRYER,req)   # 용매제거 — 반응 용매를 감압으로 걷어냄
            first=False
        ready.succeed(hand)   # "이 라인(A 또는 B) 다 끝났다" + 물질이 든 설비(용매제거)를 넘긴다 → prod()가 Pre정제를 잡은 뒤 그 설비를 비운다
    def prod(self,bn,gap,from_step="R1",kg=None,hand0=None):
        # ─── prod: 배치 하나(bn)의 전체 여정 — A라인+B라인 합성 → Pre정제 페어 → 1·2·3차정제 → 충진 ───
        # from_step: 어느 설비부터 시작할지(기본 = 1차합성 = 전체 여정).
        #   사람이 중간 설비에 배치를 꽂으면 그 설비부터 충진까지만 돈다 — 앞 공정은 이미 끝난 것으로 본다.
        # kg: 산출량(없으면 설정 YIELD_PROD). 두 배치를 합친 배치(plan_simpy.merge_feed)가 원배치 산출량의 합을 준다.
        # hand0: (설비, 번호표) — 합친 배치가 마지막 원배치에서 이어받은, **물질이 든 채로 있는** 설비. 첫 공정을 잡는 순간 비운다.
        #   없으면(보통 배치·중간 설비에 꽂은 수동 배치) 빈손으로 시작한다. 합성부부터 시작하면 쓰지 않는다.
        c=self.cfg; gap=max(c["AB_MIN_TERM"],gap)
        # 합성에 들어간 순서를 남긴다 — Pre정제 줄서기에서 '먼저 합성한 배치가 먼저'의 기준(_pre_pri)
        self._synth_seq.setdefault(bn,len(self._synth_seq))   # A/B 최소 텀(24h) 하드 제약 — 아무리 gap을 짧게 넣으려 해도 24h 밑으로는 못 내려감
        rB=None   # B라인 완료 신호(합성부부터 시작할 때만 생긴다)
        handA=None   # A라인이 끝나며 넘겨 주는 (용매제거, 번호표) — Pre정제를 잡을 때까지 그 설비에 든 채로 둔다
        if from_step in SYNTH_ORDER:
            if SYNTH_ORDER.index(from_step)<=SYNTH_ORDER.index("FILTER"):
                _sq=self._synth_seq[bn]
                self.ftick_reg((1,_sq,0)); self.ftick_reg((1,_sq,1))   # 필터 순번표 — 두 라인 몫을 **출발할 때** 같이 등록한다(ftick_* 설명)
            # A/B 텀은 A가 '실제 착수한 시점' 기준으로 잰다 — 정비로 A가 밀리면 B도 그만큼 뒤로 밀려 텀이 유지된다.
            #   (투입시각 기준으로 재면 정비 구간에서 A·B가 함께 밀려 동시 착수가 되어 버린다.)
            startedA=self.env.event()   # "A라인이 첫 스텝에 착수했다"를 알리는 신호기(이벤트) — 아직 안 울린 상태로 생성
            rA=self.env.event(); self.env.process(self.synth_line(bn,"A",rA,startedA,from_step))   # A라인 여정을 병렬로 시작(rA=A라인 완료 신호)
            yield startedA   # 시간이 흐른다 — A가 실제로 설비를 잡고 시작할 때까지 여기서 대기
            yield self.env.timeout(gap)   # 여기서 시간이 흐른다 — A 착수 후 gap(≥24h)만큼 기다렸다가 B 투입
            rB=self.env.event(); self.env.process(self.synth_line(bn,"B",rB,None,from_step))   # B라인 여정을 병렬로 시작(rB=B라인 완료 신호)
            # A·B는 각자 Pre정제를 거친 뒤 1차정제에서 합류한다(확정 규칙 — 합류 지점 = 1차정제).
            handA=yield rA   # A라인이 필터·용매제거까지 끝나야 Pre를 시작할 수 있음 — 끝난 물질은 용매제거에 든 채로 넘어온다
        hand=hand0 if from_step not in SYNTH_ORDER else None   # 정제·충진으로 넘길 (설비, 번호표) — 이어받은 설비가 있으면 그것부터
        if from_step in SYNTH_ORDER or from_step=="PRE":
            # Pre정제 페어 보호: A+B를 "연속 점유"로 묶어서 요청 → 그 사이에 제품B 같은 다른 배치가 절대 끼어들지 못함.
            #   정비 검사는 **A분 몫만** 본다 — B분은 도착할 때 자기 몫을 따로 검사해(아래) 정비에 걸리면 Pre 를 놓고 정비 뒤
            #   PRE_RESUME 로 이어 잡는다. 그동안 A분 물질은 Pre 에 든 채로 기다린다(정지는 가공만 멈춘다 — 끝나고 탱크에 대기하는 것은 된다).
            #   페어 전체(2×PRE)로 보면 A분이 정비 전에 끝날 수 있는데도 정비 끝까지 기다려, 48h 정지에 Pre 가 정비 앞 3일 + 정비 2일을
            #   놀아 병목 주기(107h)를 넘기고 배치가 둘 빠진다. 길이는 지터의 위 끝까지 본다(J 는 잡은 뒤에 뽑는다 — 뽑는 순서를 안 바꾼다).
            #   B분이 따로 오지 않는 경로(Pre 부터 시작 — rB 없음)는 B분 검사가 없으므로 페어 전체로 본다.
            _look=c["PRE"]*(1+self.jitter) if rB is not None else c["PRE"]*2
            req=yield from self._acquire_pre(_look,self._pre_pri(bn),prev=(handA if handA is not None else hand),bn=bn)   # Pre 를 잡는 순간 A분의 용매제거(또는 이어받은 설비)를 비운다
            s=self.env.now; yield self.env.timeout(self.J(c["PRE"])); self.rec("PRE",bn,"pre",s,self.env.now,"A")   # A분(分) Pre정제 48h
            # B분 길이는 여기서 한 번만 뽑는다 — 정비 검사와 실제 실행이 **같은 값**을 써야 한다.
            #   J()는 부를 때마다 다른 값을 뽑으므로, 따로 부르면 짧게 뽑힌 값으로 검사를 통과하고
            #   긴 값으로 실행해 정비를 물 수 있다(rB가 없는 경로에서도 이 값을 그대로 쓴다).
            _preB = self.J(c["PRE"])
            handB=None   # B라인이 넘겨 주는 (용매제거, 번호표)
            if rB is not None:
                handB=yield rB   # B라인도 필터·용매제거가 끝나길 대기(보통 A-Pre가 도는 동안 B가 도착 — gap=48h로 맞춰져 대기 0)
                # B가 늦게 도착해 B분이 정비 구간을 건드리게 됐으면 설비를 놓고 정비를 보낸 뒤 다시 잡는다.
                #   페어 보호(A·B 사이에 제품B가 못 끼게 붙잡아 두는 것)보다 '반응 중인 설비는
                #   못 세운다'가 우선이다. 붙잡은 채로 기다리면 정비가 영영 못 들어온다 — 비선점이라
                #   우리가 놓아야 시작되는데, 우리는 정비가 끝나기를 기다리고 있으니 서로 막힌다.
                #   페어 점유 예약(_acquire_pre가 2×PRE로 잡는 것)은 'B가 제때 온다'는 가정이라,
                #   B라인이 정비·설비 경합으로 늦으면 그 가정이 깨진 것이고 여기서 바로잡는다.
                #   다시 잡을 때는 PRE_RESUME 우선순위로 — 정비(-100)에는 양보하되 이월(-10)·제품B(0)보다는 앞서서,
                #   정비만 그 툁으로 들어오고 다른 배치는 못 끼게 한다. 그냥 줄 끝으로 가면
                #   A분과 B분 사이에 제품B·이월이 끼어들어 페어 보호(§2-2)가 깨진다.
                if self._maint_cross("PRE", _preB):
                    self.PRE.release(req)
                    req = yield from self._acquire_pre(_preB, PRE_RESUME, bn=bn)   # 다시 잡을 때도 **같은 값**으로(B분은 그동안 용매제거에 든 채로)
            if handB is not None:
                handB[0].release(handB[1])   # B분이 Pre정제에 들어간다 — 이제 B분의 용매제거를 비운다
            s=self.env.now; yield self.env.timeout(_preB); self.rec("PRE",bn,"pre",s,self.env.now,"B")   # B분(分) Pre정제 48h — A+B 합쳐 총 96h를 이 배치가 통째로 점유
            hand=(self.PRE,req)   # 페어는 끝났지만 **1차정제를 잡을 때까지** Pre정제에 든 채로 둔다(다음 use 의 prev 가 비운다)
        # 정제 3차수 — 1차정제가 A·B 합류 지점이라 여기부터는 배치 하나로 진행. 시작 스텝이 정제 중간이면 거기부터
        if from_step!="FILL":
            d0=DIST_ORDER.index(from_step) if from_step in DIST_ORDER else 0
            for st in DIST_ORDER[d0:]:
                pr=PRI_BATCH if st=="D3" else None   # 3차정제만 사다리에 세운다(PRI_BATCH) — 이월(PRI_CARRY) 뒤
                req=yield from self.use(getattr(self,st),st,bn,"distill",c[st],priority=pr,prev=hand,keep=True); hand=(getattr(self,st),req)   # 차수마다 제 시간(D1·D2·D3) — 앞 정제기에 든 채로 다음을 잡는다
                self.add_B()   # 정제 한 차수가 끝날 때마다 부산물 35~45kg 적립(여기서 360 넘으면 제품B 발동)
        yield from self.fill(bn,'prod',prev=hand)   # 충진(마지막 공정) — 충진을 잡는 순간 3차정제를 비우고, 충진은 끝나면 바로 비운다
        _kg=float(kg) if kg else c["YIELD_PROD"]
        self.product+=_kg; self.done[bn]=self.env.now; self.prod_hist.append((self.env.now,_kg,"prod"))   # 완료 처리: 누적 생산량 +250kg, 완료시각 기록, 이력에 추가
    # ── 사람이 간트의 계획 막대에서 정한 편집(계획기가 넣어 준다 — plan_simpy) ──
    #   ed_name(배치, 공정) = 그 공정의 기록 이름(이 공정부터 새 이름) · ed_delay = {배치: {공정: 시작 시각}} · ed_stop = {배치: 끝나는 공정}
    #   아직 시작 안 한 제품B 는 엔진이 띄우는 여정이라 이월 재생(plan_simpy)이 못 닿는다 — 여기서 본다.
    def _ed_name(self,rid,kind):
        f=getattr(self,'ed_name',None)
        return f(rid,kind) if f else rid
    def _ed_wait(self,rid,kind):
        # 사람이 정한 시작 시각까지 기다린다 — 앞 설비에 든 채로(물질은 갈 곳이 없다). 제품B 의 첫 공정(Pre)은 탱크에서 기다린다
        t=((getattr(self,'ed_delay',None) or {}).get(rid) or {}).get(kind)
        if t is not None and t>self.env.now:
            yield self.env.timeout(t-self.env.now)
    def prodB(self,rid):
        # ─── prodB: 부산물(제품B) 재처리 여정 — 합성 없이 바로 Pre정제(66h)부터 시작해 정제·충진만 거침 ───
        c=self.cfg
        stop=(getattr(self,'ed_stop',None) or {}).get(rid)   # 사람이 '여기서 끝'으로 찍은 공정(블렌딩 — 그 뒤는 다른 배치로 간다)
        yield from self._ed_wait(rid,'PRE')
        # priority=0(최우선)으로 Pre 점유 — 부산물 재처리는 새치기 가능(자원을 오래 못 놀리려는 설계).
        #   순서대로 세우면 재공은 줄지만 Pre정제가 비는 시간이 늘어 생산량이 깎인다.
        req=yield from self._acquire_pre(c["PRE_B"],PRI_FIRST,bn=rid)
        s=self.env.now; self.B_tank=0.0; self.B_armed=False   # 제품B탱크 전량 인출(→0)하고 armed 플래그도 해제(다음 360kg 트리거를 다시 받을 수 있게)
        yield self.env.timeout(c["PRE_B"]); self.rec("PRE",self._ed_name(rid,"PRE"),"B",s,self.env.now)   # Pre정제 66h(일반 Pre 48h보다 김) 점유
        hand=(self.PRE,req)   # 1차정제를 잡을 때까지 Pre정제에 든 채로(일반 배치와 같은 규칙)
        if stop=="PRE":
            hand[0].release(hand[1]); return
        for st,pr in (("D1",None),("D2",None),("D3",PRI_BATCH)):   # 정제 세 차수 — 3차정제만 일반과 같은 단(PRI_BATCH)
            yield from self._ed_wait(rid,st)
            req=yield from self.use(getattr(self,st),st,self._ed_name(rid,st),"B",c[st],priority=pr,prev=hand,keep=True); hand=(getattr(self,st),req)
            self.add_B()   # recycle of recycle: 부산물 재처리도 정제마다 또 부산물이 소량 발생(각 차수 완료 직후 적립)
            if stop==st:
                hand[0].release(hand[1]); return
        yield from self._ed_wait(rid,"FILL")
        yield from self.fill(self._ed_name(rid,"FILL"),'B',prev=hand)   # 충진 24h(마지막 공정)
        self.product+=c["YIELD_B"]; self.done[rid]=self.env.now; self.prod_hist.append((self.env.now,c["YIELD_B"],"B"))   # 완료: +270kg

# ════════ [4] 시뮬레이션 실행 함수 ════════
def make_config(**over):
    """DEFAULT를 복제한 뒤 원하는 값만 덮어써서 새 설정(cfg) 딕셔너리를 만든다. (원본 DEFAULT는 훼손하지 않음)"""
    c=copy.deepcopy(DEFAULT); c.update(over)
    # 정제 시간은 차수마다 따로다(D1·D2·D3). 옛 설정이 D 하나로 오면 셋에 같이 편다 — 따로 적은 차수는 그것이 이긴다.
    if "D" in c:
        _d = c.pop("D")
        for _k in ("D1", "D2", "D3"):
            if _k not in over:
                c[_k] = _d
    # 제품B 적립량은 한 값(B_KG)이다 — 정제 한 차수가 끝날 때마다 이만큼 잔류물 탱크에 쌓인다.
    #   옛 설정이 최소·최대(B_MIN·B_MAX)로 오면 그 중간값. 엔진 안은 아직 두 이름으로 읽으므로 둘을 같은 값으로 둔다.
    if "B_KG" not in over and ("B_MIN" in over or "B_MAX" in over):
        _lo = float(over.get("B_MIN", over.get("B_MAX"))); _hi = float(over.get("B_MAX", over.get("B_MIN")))
        c["B_KG"] = (_lo + _hi) / 2.0
    c["B_MIN"] = c["B_MAX"] = float(c["B_KG"])
    # 제품B 무한루프 가드 — 제품B 1회가 정제 3차수에서 스스로 3×B_MIN~3×B_MAX kg을 적립하므로,
    #   문턱(B_TRIGGER)이 3×B_MAX 이하면 제품B가 자기 부산물만으로 자신을 재발동하는 사슬이 생겨
    #   시뮬레이션이 끝나지 않는다(실측: 문턱 100에서 미종료). 자기유지가 불가능한 최소값으로 끌어올린다.
    _floor = 3 * c["B_MAX"] + 1
    if c["B_TRIGGER"] <= _floor - 1:
        c["B_TRIGGER"] = _floor
    return c

def simulate(cfg, n_batches, term, mode="plan", seed=7, start_offset=0):
    """mode: plan(편차0, 계획대로 딱딱 맞춰 투입) / actual(편차+불규칙 A/B, 현실처럼 들쭉날쭉)
       n_batches개의 배치를 term(h) 간격으로 계속 투입하며 전체 공장을 처음부터 끝까지 돌린다."""
    jitter = 0.0 if mode=="plan" else 0.08   # 실적 모드는 소요시간을 ±8% 흔들어 현실적인 편차를 만듦
    random.seed(seed); env=simpy.Environment(); p=Plant(env,cfg,jitter=jitter)   # env=이번 실행의 가상 시계, p=공장 상태 상자
    horizon=n_batches*term+2000   # 넉넉하게 여유를 둔 전체 시뮬레이션 길이(마지막 배치까지 다 끝날 시간 확보)
    def gen():
        # ─── gen: 배치들을 term 간격으로 하나씩 계속 투입하는 "투입 담당" 흐름 ───
        yield env.timeout(start_offset)   # 시작 전 대기(있으면)
        for i in range(n_batches):   # 만들어야 할 배치 개수만큼 하나씩 투입(i = 몇 번째 배치인지, 0부터)
            if mode=="plan":   # 계획 모드 — 현실의 들쭉날쭉함 없이 규칙대로만
                gap=cfg["AB_MIN_TERM"]                     # gap = A라인 착수 후 B라인을 얼마나 늦게 넣을지. 계획: 최소값(24h)으로 딱 맞춤
            else:   # 실적 모드 — 현실처럼 A/B 간격이 배치마다 들쭉날쭉
                roll=random.random()                        # roll = 0~1 사이 주사위. 이 값으로 이번 배치의 A/B 간격 유형을 뽑음(24h 이상은 항상 보장)
                if roll<0.2: gap=random.uniform(24,28)      # 20% 확률: 바짝 붙여 투입(24~28h)
                elif roll>0.82: gap=random.uniform(50,72)   # 18% 확률: 많이 늦게 투입(50~72h)
                else: gap=random.uniform(28,44)             # 나머지 62%: 보통 수준(28~44h)
            env.process(p.prod(_A.bname(30 + i), gap))   # 배치 하나의 여정(prod)을 병렬로 시작. 이름은 "26#30", "26#31" 식으로 붙음
            if i<n_batches-1:   # 마지막 배치가 아닐 때만 다음 투입까지 기다림(마지막이면 더 넣을 게 없으니 대기 불필요)
                w=term+p.extra_defer; p.extra_defer=0.0   # w = 다음 배치 투입까지 대기시간 = 기본 투입간격(term) + (제품B가 병목을 점유한 만큼의 추가 지연). 쓴 뒤엔 지연 누적값을 0으로 비움
                if mode!="plan": w*=(1+random.uniform(-jitter,jitter))   # 실적 모드면 투입 간격도 ±8%만큼 살짝 흔듦(계획 모드는 그대로)
                yield env.timeout(w)   # 여기서 시간이 흐른다 — 다음 배치를 투입할 때까지 대기
    env.process(gen()); env.run()   # 투입 흐름을 시작하고, 더 이상 할 일이 없을 때까지 시뮬레이션 실행
    return p   # 다 돌린 공장 상태 상자(완료시각·점유기록·생산이력이 채워진 p)를 부른 쪽에 돌려줌

# ════════ [5] 자체 테스트(이 파일을 직접 실행했을 때만 동작) ════════
if __name__=="__main__":   # 이 파일을 `python engine_v2.py`로 직접 실행했을 때만 아래를 돌린다(다른 파일이 import할 때는 실행 안 됨)
    # 검증: 기본 옵션 + 몇 가지 변형 옵션을 각각 돌려보고, 핵심 제약(3차정제 겹침 금지 등)이 지켜지는지 눈으로 확인하는 스모크 테스트
    # desc = 이 경우를 사람이 알아보게 쓴 설명, cfg = 그 경우의 설정값 묶음. 아래 경우들을 하나씩 돌려 본다
    for desc,cfg in [("기본(Pre후 합류)", make_config()),
                     ("정제 80h로 변경", make_config(D=80))]:
        p=simulate(cfg, n_batches=14, term=145, mode="plan")   # p = 그 설정으로 14배치를 145h 간격 투입해 돌린 결과(공장 상태 상자)
        ms=max(p.done.values())   # ms = makespan(마지막 배치가 끝난 시각). p.done = {배치이름: 완료시각}
        # 3차정제를 두 배치가 동시에 쓰지 않는지 검사(설비 1대 = 겹침 0이어야 함)
        d3=sorted([(b['start'],b['end'],b['kind']) for b in p.blocks if b['lane']=='D3'])   # b = 설비 점유기록 1건. 그중 3차정제(D3) 것만 골라 (시작,끝,종류)로 만들고 시작시각 순 정렬
        overlap=any(d3[i][1]>d3[i+1][0]+0.01 for i in range(len(d3)-1))   # 앞 기록의 끝시각이 다음 기록의 시작시각보다 뒤면 = 두 배치가 3차정제를 동시에 쓴 것 → 규칙 위반
        print(f"[{desc}] makespan {round(ms/24)}일 | FP {round(p.product)} (제품B {p.nB}회) | 3차겹침 {overlap}")
