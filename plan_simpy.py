# -*- coding: utf-8 -*-
"""
════════════════════════════════════════════════════════════════════════
 이 파일이 하는 일 (plan_simpy.py) — "오늘 스냅샷"에서 진짜 계획하기
════════════════════════════════════════════════════════════════════════
 · 왜 필요한가: engine_v2.py가 "처음부터 끝까지 깨끗한 상태로" 공장을 돌리는
   반면, 이 파일은 "오늘 이 순간 실제로 진행 중인 배치·설비 점유·제품B탱크
   잔량"을 그대로 이어받아 "오늘부터 월말/연말까지" 다시 계획을 짠다.
   즉 방식2(오늘 스냅샷 계획) = 실제 공장의 진짜 쓰임새.
 · 입력: actual_blocks(오늘까지의 실적 — 어느 배치가 어느 설비를 언제 썼는지),
   today_h(오늘 시각), cfg(engine_v2의 DEFAULT류 설정), inject_at(신규 배치를 넣을
   시각 목록 — app_server.plan_global이 생산목표에서 역산해 넘겨줌),
   정비/블랙아웃(Event)·제품B(부산물) 탱크 잔량 등.
 · 출력: (Plant 객체, 이월배치 목록) — Plant.blocks(계획된 전체 설비 점유
   기록)·Plant.prod_hist(언제 몇 kg 나오는지 예측)를 화면 캘린더·KPI가 사용.
 · 누가 부르는가: app_server.plan_global(넣을 배치 개수를 바꿔가며 이 함수를 반복
   호출해 '모든 달이 생산목표 이상'인 안을 찾음)과, 같은 일을 하는 이 파일의
   demand_match_plan(gen_dummy·월별 계획 스냅샷이 쓴다).
 · plan_simpy() 안의 흐름:
   ① 이월(carry) 배치 식별 — "오늘 이전에 시작해서 오늘 이후에 끝나는" 배치
   ② carry_chain() — 이월 배치의 남은 공정을 원래 설비 위에 재생
   ③ blackout_proc() — 정비(Event) 구간을 설비에 최우선으로 미리 박아둠
   ④ feed() — 신규 배치를 inject_at(역산한 투입시각 목록)대로 투입
   ⑤ env.run() 실행 후 시간축을 다시 절대시각(+today_h)으로 복원해 반환

 이 파일이 밖으로 내보내는 것
 ─ plan_simpy()        : 위 시뮬레이션 1회
 ─ demand_match_plan() : 월 목표를 맞출 때까지 plan_simpy를 반복 호출하는 계획 생성기
                         (gen_dummy·월별 계획 스냅샷·/api/snapshot이 공용으로 쓴다)
 ─ bottleneck_cycle()  : 한 배치가 설비 한 대를 가장 오래 붙잡는 시간 = 투입 최소 간격
 ─ month_caps()        : 그 간격으로 각 달 창에 몇 개까지 들어가는지 = 투입 개수 상한
 ─ enforce_gap()       : 투입 시각 목록에서 병목 주기보다 좁게 붙은 자리를 뒤로 민다
 ─ recycle_rate() · lead_time() · yield_of() · spread_free() · earliest_free() · dense_pairs() · bottleneck_util() · wait_spans() · wait_in()
 ─ hold_violations()   : 설비 점유 위반(앞 배치가 다음 설비로 가기 전에 다음 배치가 들어온 자리) 세기 — 검사용
 ─ pin_starts() · pins_ok()   : 사람이 꽂은 배치의 착수시각이 밀기 전후로 늦어지지 않았는지 (app_server의 다듬기·밀기 판정도 이걸 쓴다)
 ─ 상수 SPREAD_MARGIN(자리 배치의 앞 여백) · B_LOAD_W(제품B를 병목 부하로 셀 비율)

 핵심 아이디어
 ─ 이월(carry) 배치의 '남은 스텝'을 그 설비를 점유한 채 재생하고,
   새 합성 배치는 그 위에 얹는다. simpy 자원 경합이 직렬화를 보장하므로
   설비 겹침이 0이 된다.
 ─ 점유 기록은 '계획상 시각'이 아니라 '실제로 자원을 획득→해제한 시각'으로 남긴다
   (계획상 시각으로 적으면 simpy가 직렬화했어도 기록상 겹쳐 보인다).
 ─ 내부 계산은 today=0인 상대시각으로 하고, 반환 직전에 블록과 prod_hist 모두
   +T0(=today_h)로 절대시각을 복원한다.
 ─ 이월 처리:
    · A라인·B라인은 서로 다른 설비를 쓰므로 두 프로세스로 나란히 돌리고,
      둘 다 끝난 뒤 합류 구간(1차정제~충진)을 이어 붙인다.
      한 줄로 세우면 뒤 라인이 통째로 밀려 다음 배치에게 추월당한다.
    · 같은 라인 안에서는 순서대로 — 앞 스텝이 정비로 밀리면 뒤 스텝도 따라 밀린다.
    · 진행중(in-progress) 블록은 잔여시간(end-today)만 점유.
    · **스텝 사이에 설비를 비우지 않는다** — 다음 설비를 잡을 때까지 앞 설비에 든 채로 기다린다
      (engine_v2.hold 의 prev/keep). 신규 배치와 같은 물리라야 한 간트에서 둘이 같은 말을 한다.
    · 이월 스텝은 E.PRI_CARRY로 점유해 신규 배치에 자리를 양보하지 않는다
      (이미 시작된 일이 새 일보다 우선). 정비는 그보다 앞선 -100.
 ─ 배치를 넣는 간격은 합성 시간이 아니라 병목 설비 기준이다(bottleneck_cycle).
   병목이 못 삼키는 속도로 넣으면 생산량은 그대로인 채 대기줄(재공)만 길어진다.

"""
import re
import simpy, random, json, datetime, math
from statistics import mean
import engine_v2 as E   # 여기서 만드는 Plant/hold는 engine_v2와 완전히 동일한 것 — "같은 공장 규칙"을 오늘 스냅샷에서 재사용
import align_metrics as A   # 달력(A.MS/A.month_index) 단일 출처 — 몇 월이 며칠부터인지는 여기서만 계산


# ════════ [1] 메인 함수: plan_simpy — 오늘 스냅샷에서 계획 시뮬레이션 실행 ════════
def plan_simpy(actual_blocks, today_h, cfg, term=115, n_new=12, seed=7,
                 blackouts=None, tank_init=None,
                 inject_until=None, inject_at=None, man_items=None,
                 stop_at=None, carry_gap_h=None):
    """오늘(today_h) 시점의 실적(actual_blocks)을 이어받아, 그 이후를 다시 시뮬레이션한다.
       stop_at = {배치: 공정 종류} — 그 공정에서 **끝나는** 배치(드레인). 현장이 중간에 빼내기로 한
         배치는 뒤 공정이 오지 않는다. 그 뒤를 계획하면 설비를 없는 배치가 잡고 있어 다음 배치가 밀린다.
       반환값: (Plant, 이월배치 이름 목록). Plant.blocks = 이월+신규 전체 설비 점유 기록,
       Plant.prod_hist = 언제 몇 kg 나올지에 대한 예측 이력."""
    random.seed(seed)   # 난수 씨앗 고정 — 같은 입력이면 항상 같은 결과가 나오게(재현 가능)
    env = simpy.Environment()   # env = 이 계획 전용의 새 가상 시계(engine_v2.simulate가 만드는 것과 동일한 개념)
    p = E.Plant(env, cfg, jitter=0.0)   # p = 공장 전체 상태 상자(설비들+제품B탱크+점유기록). jitter=0: 계획은 "계획"이므로 편차 없이 배치타임 그대로 사용
    if tank_init is not None:                 # 스냅샷 시점의 제품B탱크 잔량이 넘어온 경우에만 그 값으로 이어받기(안 넘어오면 설정 기본값 250kg 사용)
        p.B_tank = float(tank_init)   # 제품B탱크 현재 잔량(kg)을 오늘 실제 값으로 세팅
    # 신규 제품B 번호 = 이미 시작된 제품B의 최대 번호 다음부터 (이월 '제품B#14'와 신규 '제품B#14' 이름 충돌 방지)
    # _rn = 오늘까지 실제로 시작한 제품B(부산물) 번호들. b = 실적 점유기록 1건, b['batch'] = 배치 이름(예: "제품B#14")
    #   오늘 이후 시작하는 실적 기록까지 세면 안 된다 — 그건 화면에 안 나오는데 번호만 앞당겨,
    #   보이는 마지막 제품B와 계획 첫 제품B 사이가 통째로 비어 버린다(16 다음이 21).
    _rn = [int(str(b.get('batch', '')).split('#')[1]) for b in actual_blocks
           if str(b.get('batch', '')).startswith('제품B#') and str(b.get('batch', '')).split('#')[1].isdigit()
           and b['start'] < today_h]
    p.nB = max(_rn) if _rn else 0   # 신규 부산물은 이 번호 다음부터 매겨짐(실적에 없으면 0부터 시작)
    T0 = today_h  # 시간축을 today=0 으로 이동(내부 계산은 전부 "오늘부터 몇 시간 후"로 하고, 맨 끝에 다시 절대시각으로 복원)

    lane_res = {'R1_A': p.R1['A'], 'R1_B': p.R1['B'], 'R2_A': p.R2['A'], 'R2_B': p.R2['B'],
                'FILTER': p.FILTER, 'DRYER': p.DRYER, 'PRE': p.PRE,
                'D1': p.D1, 'D2': p.D2, 'D3': p.D3, 'FILL': p.FILL}
    # 레인 이름(문자열, 예: "D1") → 실제 simpy 자원 객체를 찾기 위한 사전. carry_chain·blackout_proc이 공용으로 사용.

    # ── 정비/블랙아웃(범용): 지정 설비를 그 기간 '사용 불가'로 점유 ──
    #    규칙: 생산이 진행 중인 설비는 정비 불가. 정비 구간과 겹치는 배치 스텝은 '정비가 끝난 뒤' 시작한다
    #      (중간에 멈췄다 재개 X). → 정비 구간을 p.maint 에 등록하면 engine.hold 가 룩어헤드로 그 뒤로 미룬다.
    #      **정지는 등록한 시각 그대로다 — 그 설비에 물질이 든 채로 있어도 미루지 않는다**(아래 blackout_proc).
    #      물질은 다음 설비를 잡을 때까지 앞 설비에 남는다(§2-9) — 정지 동안 그 설비는 가공만 쉬고 물질은 그대로 둔다.
    #  ① 같은 설비의 겹치는 창은 하나로 합친다. 창마다 점유 프로세스를 따로 띄우면 설비 한 대를 두고
    #     서로 줄을 서서, 세워지는 시간이 '합집합'이 아니라 '길이의 합'이 된다 —
    #     아무도 등록하지 않은 정지 시간이 생기고 뒤 배치가 그만큼 밀린다.
    #  ② 오늘 이전에 시작한 정비는 그 설비에서 지금 돌고 있는 스텝이 끝난 뒤로 미룬다.
    #     '반응 중인 설비는 못 세운다'가 규칙인데, 0시에 자원부터 잡으면 진행 중인 배치를 끊게 된다.
    _inproc_end = {}                       # 설비별 '지금 돌고 있는 스텝'이 끝나는 시각(상대)
    for _b in actual_blocks:
        if _b['start'] < today_h < _b['end']:
            _inproc_end[_b['lane']] = max(_inproc_end.get(_b['lane'], 0.0), _b['end'] - T0)
    _mw = {}                               # 설비 → [(시작, 끝, 사유)] 합치기 전 목록
    for bk in (blackouts or []):   # 화면에서 등록된 정비(Event) 건들을 하나씩 살펴본다. bk = 정비 1건(어느 설비를 언제~언제 세우는지)
        lane = bk.get('lane')   # lane = 그 정비가 세우는 설비 이름
        if bk.get('end_h', 0) <= today_h or lane not in lane_res:   # 정비 끝시각이 이미 오늘 이전이거나, 알 수 없는 설비 이름이면
            continue   # 이미 지나간 정비이거나 알 수 없는 설비면 등록하지 않음
        ms = max(0.0, bk['start_h'] - T0, _inproc_end.get(lane, 0.0))   # 오늘 이전 시작분·진행 중 스텝을 함께 반영
        # 남은 길이를 보존한 채 미른다 — 오늘 이전 분은 지나갔으니 잘라내고,
        #   진행 중 스텝 때문에 미룬 분은 끝도 같이 밀어야 한다. 시작만 밀고 끝을 등록 시각에 그대로 두면
        #   그만큼 길이가 깎여, 사람이 등록한 24h 정지가 계획에서 0.1h로 사라진다(정비가 계획에 안 들어간다).
        _dur = max(0.1, (bk['end_h'] - T0) - max(bk['start_h'] - T0, 0.0))   # 오늘 이후로 잘린 정지 길이
        me = ms + _dur
        _mw.setdefault(lane, []).append((ms, me, str(bk.get('reason') or '')))
    maint_win = {}                         # 설비 → 합쳐진 [(시작, 끝, 사유)] — 점유 프로세스도 이걸로 띄운다
    for lane, ws in _mw.items():
        ws.sort()
        merged = []
        for a, z, why in ws:
            if merged and a <= merged[-1][1] + 1e-9:      # 앞 창과 겹치거나 맞닿으면 하나로
                pz = max(merged[-1][1], z)
                pw = merged[-1][2]
                if why and why not in pw:
                    pw = (pw + ' · ' + why) if pw else why
                merged[-1] = (merged[-1][0], pz, pw)
            else:
                merged.append((a, z, why))
        maint_win[lane] = merged
        p.maint[lane] = [(a, z) for a, z, _ in merged]   # 룩어헤드(engine_v2.hold)가 참조하는 정비표

    def blackout_proc(lane, s_h, e_h, reason=''):
        # ─── blackout_proc: 정비(Event) 구간 자체를 "가장 우선순위 높은 가짜 배치"처럼 설비에 실제로 점유시키는 프로세스 ───
        #     lane = 세울 설비 이름 / reason = 화면에서 적은 사유
        #     s_h·e_h = **이미 오늘 이후로 잘리고 같은 설비끼리 합쳐진** 창의 시작·종료 절대시각(h).
        #       자르기(오늘 이전·진행 중 스텝)와 합치기는 위 maint_win에서 끝났다 — 여기서 또 자르면
        #       두 곳이 길이를 각자 계산하게 돼, 한쪽만 고쳤을 때 조용히 어긋난다.
        res = lane_res.get(lane)   # res = 그 이름에 해당하는 실제 simpy 설비 객체
        if res is None:   # 모르는 설비 이름이면 아무것도 하지 않고 끝
            return
        s_rel = max(0.0, s_h - T0)   # s_rel = 정비 시작시각을 "오늘부터 몇 시간 뒤"로 환산
        dur = e_h - s_h                              # dur = 설비를 세워둘 시간(창 길이 그대로)
        if s_rel > env.now:   # 정비 시작 시각이 아직 미래면
            yield env.timeout(s_rel - env.now)   # 정비 시작 시각까지 대기
        # **정지 창은 등록한 시각 그대로다**(현장: "대정비 때 남겨 두고 말고는 모든 탱크 가능하게 — 예외도 있으니").
        #   그 설비에 물질이 든 채로 있어도(앞 배치가 다음 설비를 기다리며 남아 있다 — §2-9) 미루지 않는다. 물질은 남고
        #   가공만 쉰다 — 정지 창과 겹치는 가공은 룩어헤드(engine_v2.hold)가 창 뒤로 미루므로, 창 동안 그 설비에 새로 시작하는
        #   일은 없다. 전에는 설비가 빌 때까지 정비가 기다렸다가 길이를 통째로 다시 잡아서, 전 설비 2주 정지에 물질이 남은
        #   설비가 정지가 끝난 뒤 2주를 더 서 있었다(실측: Pre정제가 4주 — 1차정제에 남은 제품B 가 Pre정제의 배치를 잡아 두었다).
        #   설비가 비어 있으면(또는 창 안에서 비면) 창 끝까지 잡아 둔다 — 창이 끝나는 순간 줄의 우선순위대로 넘기려는 것이다
        #   (Pre정제 페어를 풀었던 B분이 PRE_RESUME 로 먼저 다시 잡는다). 창 끝까지 못 잡으면 줄에서 빠진다(cancel).
        e_rel = s_rel + dur
        req = res.request(priority=E.PRI_MAINT)
        yield req | env.timeout(max(0.0, e_rel - env.now))
        if req.triggered:
            if env.now < e_rel:
                yield env.timeout(e_rel - env.now)   # 창 끝까지 이 설비를 잡아 둔다(다른 배치는 못 쓴다)
            res.release(req)
        else:
            req.cancel()                             # 물질이 든 채로 창이 끝났다 — 정지는 끝났고 그 배치가 이어서 간다
        p.rec(lane, '정비', 'maint', s_rel, e_rel, note=reason)   # 등록한 창 그대로 · 생산 집계 없음 — 화면엔 '정비' 막대로만 표시됨

    for lane, ws in maint_win.items():   # 합쳐진 창 하나당 점유 프로세스 하나 — 합치지 않으면 길이가 더해진다
        for a, z, why in ws:
            env.process(blackout_proc(lane, a + T0, z + T0, why))

    # ── 이월 배치 식별: 시작은 today 전, 끝은 today 후 ──
    first = {}   # first = {배치이름: 그 배치가 처음 시작한 시각}
    for b in actual_blocks:   # 오늘까지의 실적 점유기록을 하나씩 훑는다. b = 기록 1건(어느 배치가 어느 설비를 언제~언제 썼는지)
        first[b['batch']] = min(first.get(b['batch'], 9e9), b['start'])   # 배치별로 가장 이른 시작 시각(=그 배치의 첫 스텝 시작). 9e9=아직 아무것도 없을 때 쓰는 아주 큰 초기값
    carry_batches = {b['batch'] for b in actual_blocks
                     if first[b['batch']] < today_h and b['end'] > today_h}
    # **기록이 끊긴 채 기다리는 배치도 이월이다.** 앞 공정은 끝났고 다음 공정 기록은 아직 없으면(설비 사이의
    #   대기) 오늘에 걸친 막대가 없어 위 규칙에 안 잡히고, 그 배치의 남은 공정이 계획에서 통째로 사라진다
    #   (실측: 앞 배치 Pre정제의 END_TIME 이 안 찍혀 다음 배치 시작에서 잘라 준 뒤, 그 배치의 1차정제가 계획에 없었다).
    #   여정이 안 끝났고(충진 기록 없음) 마지막 기록이 끝난 지 carry_gap_h 안이면 남은 공정을 잇는다.
    #   너무 오래 멈춘 배치는 잇지 않는다 — 작년에 2차정제까지 하고 뺀 배치를 올해 3차정제로 잇게 된다.
    #   carry_gap_h 가 None 이면 예전 규칙만(예시 데이터는 미래 기록이 있어 이 규칙이 필요 없다).
    if carry_gap_h is not None:
        last_end, has_fill, d3_end = {}, set(), {}
        for b in actual_blocks:
            if b.get('kind') == 'maint':
                continue
            last_end[b['batch']] = max(last_end.get(b['batch'], -9e9), b['end'])
            if str(b['lane']).startswith('FILL'):
                has_fill.add(b['batch'])
            if b['lane'] == 'D3' and b['end'] <= today_h:
                d3_end[b['batch']] = max(d3_end.get(b['batch'], -9e9), b['end'])
        # **충진 기록이 시작되기 전에 3차정제를 마친 배치는 끝난 배치다** — 사내 MES 에는 충진 구간 표가 없어(붙어도 그 뒤부터만 적힌다)
        #   그런 배치의 충진 기록은 영영 안 온다. '충진 기록 없음'으로 가르면 지난 배치가 전부 여정이 안 끝난 것이 되어 — 자동 드레인을
        #   끄면(굳히기) 기준이 무한이라 — 오늘부터 지난 배치들의 충진이 줄줄이 붙고, 그 몫이 목표를 채워 새 배치가 안 들어간다
        #   (사내: "월 목표가 있는데 계획이 이월만 나온다"). 예시 데이터처럼 충진이 처음부터 적힌 원천에서는 아무것도 안 바뀐다.
        fill_from = min((b['start'] for b in actual_blocks if str(b['lane']).startswith('FILL')), default=float('inf'))
        done = has_fill | {bn for bn, e in d3_end.items() if e < fill_from}
        for bn, le in last_end.items():
            if bn in carry_batches or bn in done or first.get(bn, 9e9) >= today_h:
                continue
            if str(bn).lower().startswith('nan'):
                continue                      # 번호 없는 자리 이름은 배치가 아니다
            if le <= today_h and (today_h - le) <= carry_gap_h:
                carry_batches.add(bn)
    carry_batches = sorted(carry_batches)
    # ↑ "오늘 이전에 시작됐고, 아직 오늘 이후까지 안 끝난" 배치 = 이월(carry) 배치. 이런 배치들은 처음부터 다시 만드는 게 아니라
    #    "이미 진행된 부분은 실적 그대로 두고, 남은 부분만" 재생해야 함(carry_chain 담당).

    def _carry_line(blk):
        """이월 배치가 어느 라인(A/B)에 속한 스텝인지 판별. 합류 후(1차정제~충진)는 None.
           합성은 설비 이름에 _A/_B가 붙어 있고, 필터·용매제거·Pre정제는 stream 표시로 구분한다."""
        ln = blk['lane']
        if ln.endswith('_A'):
            return 'A'
        if ln.endswith('_B'):
            return 'B'
        return blk.get('stream')          # 'A'·'B' 또는 None(합류 후)

    def _drop(hand):
        """들고 있던 설비를 비운다 — 여정이 끝났거나(충진) 거기서 빼낸(드레인) 자리."""
        if hand.get('req') is not None:
            hand['res'].release(hand['req'])
        hand.clear()

    # 합류 전 라인 공정 · 합류 후 공정 · 각 공정의 점유시간을 찾을 설정 키.
    #   기록이 끊긴 뒤를 이어 갈 때 쓴다 — **설정값으로** 이어야 설정을 고치면 계획이 따라온다.
    CARRY_LINE = ['R1', 'R2', 'FILTER', 'DRYER', 'PRE']
    CARRY_MERGE = ['D1', 'D2', 'D3', 'FILL']
    CARRY_DUR = {'R1': 'R1', 'R2': 'R2', 'FILTER': 'FILTER', 'DRYER': 'DRYER', 'PRE': 'PRE',
                 'D1': 'D1', 'D2': 'D2', 'D3': 'D3', 'FILL': 'FILL'}
    _ORD = CARRY_LINE + CARRY_MERGE
    _LANE_POS = {k: i for i, k in enumerate(_ORD)}

    # 사람이 간트의 계획 막대에서 고친 이월 배치의 계획(app_server._manual_clean 이 걸러 준 man_items):
    #   늦추기(kind 'delay') — 그 공정은 이 시각 이후에(앞 설비에 든 채로 기다린다. 물질은 갈 곳이 없다)
    #   이름 바꾸기(kind 'rename') — 그 공정부터 새 이름으로 기록한다 = 독립된 배치(블렌딩·재처리로 번호가 바뀌는 자리, 26#37 → 26#37+L)
    rename_at, delay_at = {}, {}
    for it in (man_items or []):
        k_, st_ = (it.get('kind') or ''), str(it.get('step') or '')
        if st_ not in _LANE_POS:
            continue
        if k_ == 'rename' and it.get('from') and it.get('name'):
            rename_at[str(it['from'])] = (_LANE_POS[st_], str(it['name']))
        elif k_ == 'delay' and it.get('name'):
            try:
                delay_at.setdefault(str(it['name']), {})[st_] = float(it.get('t', 0)) - T0
            except (TypeError, ValueError):
                pass

    def _name_at(bn, kind):
        """이 공정의 기록에 쓸 이름 — 이름을 바꾼 공정부터는 새 이름."""
        r = rename_at.get(bn)
        return r[1] if (r and _LANE_POS.get(kind, -1) >= r[0]) else bn

    # 아직 시작 안 한 제품B(엔진이 탱크 발동으로 띄운다)도 같은 편집을 받는다 — 이 공정부터 새 이름·시작 시각·여기서 끝
    p.ed_name, p.ed_delay, p.ed_stop = _name_at, delay_at, dict(stop_at or {})

    def _lane_kind(ln):
        """'R1_A' → 'R1'. 설비 이름에서 공정 종류만."""
        return ln[:-2] if ln.endswith(('_A', '_B')) else ln

    def _busy_by_other(lane, bn):
        """그 설비를 **다른 배치**가 잡고 있나(설비가 비어 있으면 거짓)."""
        res = lane_res.get(lane)
        return bool(res is not None and len(res.users) > 0 and p.holder.get(lane) != bn)

    def _pre_hazard(bn, pair, sfx):
        """A분 Pre 가 끝난 뒤 B분을 기다리며 Pre 를 든 채로 있어도 되나 — 안 되는 자리를 판정한다.
           위험 = 다른 배치의 어느 라인이 필터·용매제거에 **우리 B분보다 앞서** 들어 있다(또는 앞선 순번표가 아직 남아 있다).
           그 라인은 Pre 를 기다리고(우리가 들고 있다), 우리 B분은 그 라인이 든 설비를 기다린다 — 서로 막혀 영영 안 풀린다.
           실적이 이미 그 순서로 놓여 있을 수 있다(현장은 A분이 Pre 에 든 동안 다음 배치 A분을 용매제거에 넣기도 한다).
           그때는 페어를 풀어 Pre 를 비우고(그 라인이 먼저 지나간다), 우리 B분은 PRE_RESUME 순위로 다시 잡는다 —
           정비 때 페어를 푸는 것과 같은 길이다."""
        for s in pair['pos']:
            if s == sfx:
                continue
            pos = pair['pos'].get(s, -1)
            if pos >= _LANE_POS['DRYER']:
                continue                      # 이미 용매제거에 들었다 — 앞에 아무도 못 낀다
            if _busy_by_other('DRYER', bn):
                return True
            if pos < _LANE_POS['FILTER']:
                if _busy_by_other('FILTER', bn):
                    return True
                tk = ticks.get(bn, {}).get(s)
                if tk is not None and any(k < tk and not ev.triggered for k, ev in p._ftick.items()):
                    return True               # 우리 B분보다 먼저 필터에 들 줄이 아직 남아 있다 — 그 줄이 용매제거까지 와서 Pre 를 기다리면 막힌다
        return False

    def _pre_take(res, pair):
        """Pre정제 블록 앞에서 — 이 배치의 다른 줄이 Pre 유닛을 잡고 있으면 **이어 받는다**(새로 줄 서지 않는다).
           돌려주는 것: 이어 받은 번호표(없으면 None = 이 줄이 직접 줄을 선다).
           A분·B분은 한 유닛(정제기 + 본류탱크 T-H057)을 나눠 쓴다 — A분 본류가 탱크에 든 채로 B분이 이어 들어오므로,
           그 사이 다른 배치(제품B)가 끼면 물질이 섞인다. 신규 배치는 prod() 가 페어로 잡고, 이월은 두 줄이 따로 돌아
           여기서 소유권을 넘긴다. 둘이 같은 자원에 동시에 줄을 서면 뒤 요청이 남아 영영 안 풀리므로(교착) 요청은 한 줄만 한다.
           기다림은 **새 신호**로 한다 — 한 번 울린 신호를 다시 기다리면 바로 깨어나 남의 번호표를 또 쓴다(끊겨 기록된 Pre)."""
        if res is not p.PRE or pair is None or pair['need'] <= 0:
            return None
        if pair['req'] is None and not pair['requesting']:
            pair['requesting'] = True          # 이 줄이 잡는다 — 다른 줄은 이 줄의 Pre분이 끝나길 기다려 이어 받는다
            return None
        while not pair['ready']:
            yield pair['ev']                   # 다른 줄의 Pre분이 끝나길(넘겨주거나 비우길) 기다린다
            if pair['req'] is None and not pair['requesting']:   # 넘기지 않고 비웠다(위험 회피·정비) — 직접 줄을 선다
                pair['requesting'] = True
                return None
        pair['ready'] = False
        return pair['req']

    def _pre_done(res, req, hand, pair, bn, sfx):
        """Pre정제 가공이 끝난 뒤 — 다른 줄의 Pre분이 남아 있으면 유닛을 비우지 않고 넘긴다(그 줄이 held 로 이어 받는다).
           단 넘겨 두면 서로 막히는 자리(_pre_hazard)면 비운다 — 다른 줄은 PRE_RESUME 순위로 직접 잡는다."""
        if res is not p.PRE or pair is None:
            return
        pair['need'] -= 1
        ev, pair['ev'] = pair['ev'], env.event()    # 기다리던 줄을 깨우고, 다음 기다림용 새 신호
        if pair['need'] > 0 and not _pre_hazard(bn, pair, sfx):
            pair['req'] = req; pair['ready'] = True
            hand.clear()                       # 소유권을 넘겼다 — 이 줄은 빈손으로 끝난다(비우지 않는다)
        elif pair['need'] > 0:
            hand['res'].release(hand['req']); hand.clear()   # 위험 — 비운다. 앞에 든 다른 배치가 지나간 뒤 다른 줄이 다시 잡는다
            pair['req'] = None; pair['requesting'] = False; pair['resume'] = True; pair['ready'] = False
            if p.blocks and p.blocks[-1].get('batch') == bn and p.blocks[-1].get('lane') == 'PRE':
                p.blocks[-1]['pair_break'] = True   # 페어를 풀어 비운 Pre 기록 — 화면·검사기가 안다(hold_violations 는 이 기록을 안 센다)
        else:
            pair['req'] = None; pair['requesting'] = False; pair['ready'] = False   # 마지막 — 든 채로 합류 구간으로
        if not ev.triggered:
            ev.succeed()

    def _hold_one(bn, lane, res, dur, hand, pri, rec, maint, tick=None, inproc=False, pair=None, sfx=None, pre_held=None, final=True):
        """이월 재생의 점유 한 번 — 앞 설비에 든 채로 잡고(hand), 필터는 순번표대로, Pre 는 페어 규칙대로.
           pre_held = 합류 구간의 호기 없는 Pre 블록이 이어 받을 번호표(먼저 끝난 라인이 물질을 Pre 유닛에 넣어 두었다).
           final = 이 줄의 **마지막** Pre 구간인가. 현장 기록은 한 줄의 Pre 가 끊겨 둘로 적히기도 한다 — 그때 첫 구간이 끝났다고
             페어를 넘기면 둘째 구간이 남의 번호표를 또 쓰고, 줄이 끝나며 Pre 를 비워 다른 배치가 끼어든다. 같은 설비에 이어진
             구간은 번호표를 그대로 쓰고(hold 의 prev[0] is res), 페어 처리는 마지막 구간에서만 한다."""
        _oa_tick = None
        if lane == 'FILTER' and tick is not None:
            if inproc or hand.get('res') is res:
                p.ftick_enter(tick)           # 이미 필터에 들어 있다 — 뒤 순번이 기다릴 것이 없다
            else:
                yield from p.ftick_wait(tick)  # 앞 순번(앞 배치의 두 라인)이 들어간 뒤에야
                _oa_tick = tick
        held = None
        if hand.get('res') is not res:         # 같은 설비에 이어 적힌 구간이면 번호표를 그대로 쓴다 — 페어 처리는 첫 구간이 이미 했다
            held = yield from _pre_take(res, pair)
            if held is None and pre_held is not None and res is p.PRE:
                held = pre_held                # 먼저 끝난 라인이 Pre 유닛에 넣어 둔 물질 — 그 번호표를 이어 받는다
            if held is not None and p._maint_cross('PRE', dur):
                p.PRE.release(held); held = None   # 이어 받은 Pre 가 정비와 겹친다 — 정비에 양보하고(룩어헤드) PRE_RESUME 로 다시 잡는다
                if pair is not None:
                    pair['resume'] = True
            if res is p.PRE and pair is not None and pair.get('resume') and held is None:
                pri = E.PRE_RESUME             # 페어를 풀었던 자리 — 정비 뒤·다른 배치보다 먼저 다시 잡는다

        def _oa(k=_oa_tick, ln=lane):
            p.holder[ln] = bn
            if k is not None:
                p.ftick_enter(k)
        prev = (hand['res'], hand['req']) if hand.get('req') is not None else None
        req = yield from E.hold(env, res, max(0.1, dur), pri, rec=rec, maint=maint, prev=prev, keep=True,
                                on_acquire=_oa, held=held)
        hand['res'], hand['req'] = res, req
        if pair is not None and sfx is not None:
            pair['pos'][sfx] = _LANE_POS.get(_lane_kind(lane), -1)   # 이 줄이 지금 어디까지 왔나(위험 판정용)
        if final:
            _pre_done(res, req, hand, pair, bn, sfx)
        return req

    def _reacquire(bn, hand, lane):
        """오늘 경계 앞에서 가공은 끝났지만 다음 설비로 아직 못 간 물질 — 그 설비를 든 채로 시작한다(새 기록은 남기지 않는다).
           전에는 그 틈에 다른 배치가 그 설비에 들어오는 계획이 나왔다(§2-9 가 오늘 경계에서 끊겼다).
           기록상 그 설비에 지금 다른 기록이 돌고 있으면 물질은 거기 없다(기록이 사실이다) — 잡지 않는다."""
        res = lane_res.get(lane)
        if res is None or hand.get('req') is not None:
            return
        if any(b.get('kind') != 'maint' and b['lane'] == lane and b['start'] < today_h < b['end'] for b in actual_blocks):
            return
        req = yield from E.hold(env, res, 0.0, E.PRI_CARRY, keep=True)
        p.holder[lane] = bn
        hand['res'], hand['req'] = res, req

    def carry_seq(bn, rem, hand, tick=None, pair=None, sfx=None, pre_held=None):
        """이월 배치의 잔여 스텝들을 받은 순서대로 하나씩 점유한다.
           앞 스텝이 끝나야 뒤 스텝이 시작하므로, 정비로 한 스텝이 밀리면 뒤 스텝도 따라 밀린다.
           **앞 설비에 든 채로 다음 설비를 잡는다**(engine_v2.hold 의 prev/keep) — 가공이 끝났다고 설비가 비는 것이
           아니라, 다음 설비에 자리가 나야 물질이 옮겨 간다. 신규 배치(prod)와 같은 규칙이라야 한 간트 위에서
           이월과 신규가 같은 물리를 따른다.
           hand = {'res', 'req'} 지금 물질이 들어 있는 설비(없으면 빈 dict). 끝나면 마지막 설비를 든 채로 남긴다 —
             놓을지 넘길지는 부르는 쪽(carry_chain)이 정한다.
           tick = 이 줄이 필터에 **새로** 들어갈 때 쓸 순번표 열쇠(Plant.ftick_*). 이미 필터에 들어 있으면 그 사실만 알린다."""
        for i, blk in enumerate(rem):   # 남은 스텝을 하나씩 순서대로 재생. blk = 그 스텝의 기록(어느 설비를 언제~언제)
            res = lane_res[blk['lane']]   # res = 그 스텝이 쓰는 실제 설비 객체
            _final = not (blk['lane'] == 'PRE' and any(b['lane'] == 'PRE' for b in rem[i + 1:]))   # 이 줄의 마지막 Pre 구간인가(끊겨 적힌 Pre)
            s_orig, e_orig = blk['start'], blk['end']   # s_orig·e_orig = 실적에 적혀 있던 원래 시작·종료 절대시각
            rel_start = max(0.0, s_orig - T0)   # 원래(실적 계획상) 시작 시각을 "오늘부터 몇 시간 뒤"로 환산
            inproc = s_orig < today_h   # 오늘에 걸쳐 이미 돌고 있던 스텝
            dur = (e_orig - today_h) if inproc else (e_orig - s_orig)   # 진행중인 스텝(오늘 이전에 시작)이면 "남은 시간"만, 아직 시작 전이면 전체 시간
            #   미착수 스텝은 **실적에 적힌 소요시간을 그대로** 쓴다(설계값을 참조하지 않는다). 실적은 ±6% 지터를
            #   갖고 있으므로 이월 블록은 설계 배치타임보다 길 수도 짧을 수도 있다 — 충진 설계 24h인데 25.3h로
            #   그려지는 것이 정상이다. 여기를 설계값으로 덮으면 이미 시작된 배치의 실제 일정이 왜곡된다.
            if rel_start > env.now:               # 원래 시작 시각이 아직 안 됐으면 그때까지 대기(앞 설비에 든 채로)
                yield env.timeout(rel_start - env.now)   # 원래 시작 시각까지 시간 흐름
            _dl = delay_at.get(bn, {}).get(_lane_kind(blk['lane']))
            if _dl is not None and not inproc and _dl > env.now:
                yield env.timeout(_dl - env.now)   # 사람이 '이 시각 이후'로 미룬 공정 — 앞 설비에 든 채로 기다린다(계획 막대 편집 '늦추기')
            _mw = p.maint.get(blk['lane']) if not inproc else None   # _mw = 이 스텝이 피해야 할 정비 구간 목록. 이미 진행중인 스텝은 정비를 새로 검사하지 않는다
            _stm = blk.get('stream')   # _stm = A라인/B라인 표시(있으면 화면 라벨에 그대로 보존)

            def _rec(s, e, ln=blk['lane'], st=_stm, ip=inproc):
                p.rec(ln, _name_at(bn, _lane_kind(ln)), 'carry', s, e, st)
                if ip:   # 오늘에 걸쳐 이미 돌고 있던 스텝 — 화면은 이걸 실적으로 그리므로 계획에서는 뺀다
                    p.blocks[-1]['inproc'] = True   # 시각으로 가르면 재생 시작이 오늘과 같아 반올림에 따라 새어 나간다

            yield from _hold_one(bn, blk['lane'], res, dur, hand, E.PRI_CARRY, _rec, _mw, tick=tick, inproc=inproc,
                                 pair=pair, sfx=sfx, pre_held=pre_held, final=_final)
            pre_held = None
            # 이월이 신규 배치(PRI_FIRST/PRI_BATCH)보다 항상 먼저 — "이미 시작된 일"이 새 일보다 우선
            rel = env.now   # rel = 이 스텝이 실제로 끝난 시각
            if blk['lane'] in ('D1', 'D2', 'D3'):   # 방금 끝낸 스텝이 정제라면
                p.add_B()   # 이월 배치도 정제 한 차수를 지날 때마다 부산물 적립.
                #   여기서 재생되는 건 '오늘 이후에 끝나는 정제'뿐이다 — 오늘 전에 끝난 차수의 적립분은
                #   이미 탱크 잔량(tank_init)에 들어 있으므로, 3차수를 한꺼번에 세면 그만큼 이중 적립이 된다.
            if blk['lane'] == 'FILL':   # 방금 끝낸 스텝이 충진이면 = 이 배치가 완제품이 된 순간 → 생산량 집계
                if bn.startswith('제품B'):   # 부산물 재처리 배치면
                    kg, kind = cfg["YIELD_B"], 'B'   # kg = 이 배치가 만든 무게(270kg), kind = 종류 표시
                else:   # 그 외 = 일반 FP 배치
                    kg, kind = cfg["YIELD_PROD"], 'prod'   # 250kg
                p.prod_hist.append((rel, kg, kind))   # 이 이월 배치가 충진을 마치는 순간 = 생산 완료 → 생산이력에 기록

    def carry_tail(bn, keys, line, hand, tick=None, pair=None):
        """**기록이 끊긴 자리부터 남은 공정을 설정 점유시간으로 이어 간다.**

           실적은 '지금까지 일어난 것'이라 진행 중인 배치의 뒤 공정은 기록이 아예 없다.
           그것을 그대로 두면 이월 배치가 지금 도는 공정에서 멈춘 채 계획이 끝나, 화면에는
           오늘 오른쪽이 텅 비고 '이 배치가 언제 끝나는지'를 아무도 답할 수 없다.
           (더미 실적은 연말까지 미리 만들어 두어 이 자리가 안 드러났다 — 재생할 기록이 늘 있었다.)

           이어 가는 구간은 **계획**이다. 그래서 설계 지터를 흉내 내지 않고 설정값을 그대로 쓰고,
           합류 지점도 계획의 규칙(1차정제)을 따른다 — 지나간 자리의 합류는 데이터가 정하지만,
           아직 안 일어난 자리는 정할 데이터가 없다.
           hand·tick 은 carry_seq 와 같다 — 앞 설비에 든 채로 다음을 잡고, 필터는 순번표대로."""
        for key in keys:
            lane = (key + '_' + line) if (key in ('R1', 'R2') and line) else key
            res = lane_res.get(lane)
            if res is None:
                continue
            try:
                dur = float(cfg[CARRY_DUR[key]])
            except (KeyError, TypeError, ValueError):
                continue
            _stm = line if key in ('FILTER', 'DRYER', 'PRE') else None

            def _rec(s, e, ln=lane, st=_stm):
                p.rec(ln, _name_at(bn, _lane_kind(ln)), 'carry', s, e, st)

            _dl = delay_at.get(bn, {}).get(key)
            if _dl is not None and _dl > env.now:
                yield env.timeout(_dl - env.now)   # 사람이 '이 시각 이후'로 미룬 공정(계획 막대 편집 '늦추기')
            yield from _hold_one(bn, lane, res, dur, hand, E.PRI_CARRY, _rec, p.maint.get(lane), tick=tick,
                                 pair=pair, sfx=line)
            if key in ('D1', 'D2', 'D3'):
                p.add_B()
            if key == 'FILL':
                if bn.startswith('제품B'):
                    kg, kind = cfg["YIELD_B"], 'B'
                else:
                    kg, kind = cfg["YIELD_PROD"], 'prod'
                p.prod_hist.append((env.now, kg, kind))

    def _carry_view(bn):
        """이월 배치 하나의 재생 재료 — 남은 기록(라인별)·드레인 자름·라인별 이어 붙일 공정·필터 순번 추정·지금 위치.
           carry_chain 과 순번표 선계산(아래)이 같은 것을 본다."""
        rem = sorted([b for b in actual_blocks if b['batch'] == bn and b['end'] > today_h],
                     key=lambda x: (x['start'], x['end']))   # 이 배치의 "아직 안 끝난" 블록들만, 공정 순서대로
        lines = {'A': [], 'B': [], None: []}
        for blk in rem:
            lines[_carry_line(blk)].append(blk)
        # **드레인 — 찍힌 공정에서 끝난다.** 그 공정까지의 기록(진행 중이면 남은 시간)만 재생하고
        #   뒤 공정은 잇지 않는다. 사람이 '2차정제하고 뺀다'고 미리 찍어 두는 자리다.
        _stop = (stop_at or {}).get(bn)
        _stop_i = _ORD.index(_stop) if _stop in _ORD else None
        if _stop_i is not None:
            rem = [b for b in rem if _lane_kind(b['lane']) not in _ORD or _ORD.index(_lane_kind(b['lane'])) <= _stop_i]
            for _s in lines:
                lines[_s] = [b for b in lines[_s] if b in rem]

        def _cut(keys):
            """드레인 뒤 공정을 잇는 목록에서 뺀다."""
            return [k for k in keys if _stop_i is None or _ORD.index(k) <= _stop_i]
        # 기록이 어디까지 있나 — **끝난 것까지 포함해** 봐야 한다(rem 은 안 끝난 것만이라
        #   이미 지난 공정이 빠져, 그 배치가 처음부터 다시 도는 계획이 나온다).
        allb = [b for b in actual_blocks if b['batch'] == bn]
        mrg_i = max([CARRY_MERGE.index(_lane_kind(b['lane']))
                     for b in allb if _lane_kind(b['lane']) in CARRY_MERGE] or [-1])

        def _line_tail(sfx):
            """그 라인이 마지막으로 기록된 공정 다음부터 Pre정제까지.
               이미 합류 뒤(1차정제~) 기록이 있으면 라인 구간은 끝난 것이라 이을 것이 없다."""
            if mrg_i >= 0:
                return []
            # **라인 표시가 없는 기록은 두 라인 모두가 지난 것으로 센다.** 현장이 필터에서
            #   이미 합쳤으면 그 기록에는 A·B 구분이 없는데, 그것을 A라인 기록이 아니라고 빼면
            #   두 라인이 필터·용매제거를 아직 안 지난 것으로 보여 **이미 지난 공정을 계획이 다시
            #   만든다**(한 배치에 필터가 셋이 된다).
            got = [CARRY_LINE.index(_lane_kind(b['lane'])) for b in allb
                   if _lane_kind(b['lane']) in CARRY_LINE
                   and _carry_line(b) in (sfx, None)]
            return _cut(CARRY_LINE[(max(got) + 1):]) if got else []
        tails = {s: _line_tail(s) for s in ('A', 'B')}
        merge_tail = _cut(CARRY_MERGE[(mrg_i + 1):])
        # 필터 순번표 추정 — 줄마다 필터에 **새로** 들어갈 것이 있으면 '그 줄이 필터에 닿는 시각'의 어림값과 지금 위치
        est, pos = {}, {}
        for sfx in ('A', 'B'):
            done = [b for b in allb if _carry_line(b) == sfx and b['start'] <= today_h]
            pos[sfx] = max([_LANE_POS.get(_lane_kind(b['lane']), -1) for b in done] or [-1])
            fut = [b for b in lines[sfx] if _lane_kind(b['lane']) == 'FILTER']
            if fut:
                est[sfx] = float(fut[0]['start'])
            elif 'FILTER' in tails[sfx]:
                base = max([b['end'] for b in allb if _carry_line(b) == sfx
                            and _lane_kind(b['lane']) in ('R1', 'R2')] or [today_h])
                extra = 0.0
                for k in tails[sfx][:tails[sfx].index('FILTER')]:
                    try:
                        extra += float(cfg[CARRY_DUR[k]])
                    except (KeyError, TypeError, ValueError):
                        pass
                est[sfx] = float(max(base, today_h) + extra)
        fut0 = [b for b in lines[None] if _lane_kind(b['lane']) == 'FILTER']
        if fut0:
            est[None] = float(fut0[0]['start'])
        return dict(rem=rem, lines=lines, allb=allb, mrg_i=mrg_i, stop_i=_stop_i, tails=tails,
                    merge_tail=merge_tail, est=est, pos=pos)

    # ── 필터 순번표 선계산 — 이월 배치 전부를 한 번에 본다.
    #   열쇠는 (0, 그 줄이 필터에 닿는 시각의 어림값, 줄). 이월은 신규(1, …)보다 늘 앞이다.
    #   '먼저 시작한 배치'로 세우지 않는 이유: 실적은 현장이 적은 순서 그대로라, 뒤 배치의 B분이 앞 배치의 B분보다 먼저
    #   2차합성에 들어가 있는 자리가 실제로 있다. 그때 시작 순으로 세우면 서로 막힌다.
    #   **같은 라인(A끼리·B끼리)에서는 앞서 가 있는 줄이 늘 먼저다** — 어림값이 역전돼도(기록된 필터 시각이 다른 배치를
    #   기다린 만큼 늦게 적혀 있고, 뒤 줄은 기다림 없이 어림한 경우) 앞 줄은 2차합성을 든 채로 뒤 줄의 순번을 기다리고
    #   뒤 줄은 그 2차합성이 비길 기다려 서로 막힌다. 위치 순으로 세우고 어림값은 그 순서를 거스르지 않게 올린다.
    views = {bn: _carry_view(bn) for bn in carry_batches}
    ticks = {bn: {} for bn in carry_batches}
    for sfx in ('A', 'B'):
        rows = [(views[bn]['pos'][sfx], views[bn]['est'][sfx], bn) for bn in carry_batches if sfx in views[bn]['est']]
        rows.sort(key=lambda x: (-x[0], x[1], x[2]))        # 앞서 간 줄부터, 같은 자리면 이른 어림값부터
        last = None
        for pos_, est_, bn in rows:
            if last is not None and est_ <= last:
                est_ = last + 1e-3                            # 뒤 줄은 앞 줄보다 늦게
            last = est_
            ticks[bn][sfx] = (0, est_, 0 if sfx == 'A' else 1)
    for bn in carry_batches:
        if None in views[bn]['est']:
            ticks[bn][None] = (0, views[bn]['est'][None], 2)
        for _k in ticks[bn].values():
            p.ftick_reg(_k)

    def carry_chain(bn):
        """이월 배치 하나를 재생한다. 신규 배치와 같은 구조로 —
           A라인과 B라인은 서로 다른 설비를 쓰므로 나란히 돌리고, 둘 다 끝난 뒤 1차정제~충진으로 합친다.
           (두 라인을 한 줄로 세우면 뒤 라인이 통째로 밀려 다음 배치에게 추월당한다)
           bn = 이 이월 배치의 이름(예: "26#48")."""
        v = views[bn]
        lines, allb, tails = v['lines'], v['allb'], v['tails']
        # Pre정제 페어 — 두 줄이 Pre정제를 쓰면 유닛을 한 번만 잡고 소유권을 넘긴다(_pre_take/_pre_done).
        #   라인 기록에 Pre 가 없고 합류 뒤 기록에 호기 없는 Pre 가 있으면(현장이 Pre 에서 합침) 그건 합류 줄 몫이다.
        _uses_pre = {s: (any(_lane_kind(b['lane']) == 'PRE' for b in lines[s]) or 'PRE' in tails[s]) for s in ('A', 'B')}
        pair = {'req': None, 'requesting': False, 'ready': False, 'resume': False, 'ev': env.event(),
                'need': sum(1 for s in ('A', 'B') if _uses_pre[s]), 'pos': dict(v['pos'])}
        # 라인이 끝나면 마지막 설비를 든 채로 둔다 — 둘 중 **늦게 끝난 라인**만(합류 구간이 첫 설비를 잡을 때까지).
        #   먼저 끝난 라인은 비운다 — 단 Pre정제는 비우지 않고 다른 라인에 넘기고(위 페어), 합류 구간이 호기 없는 Pre 로
        #   시작하면(현장이 Pre 에서 합침) 물질을 그 Pre 유닛에 넣어 둔다(아래 pre_held).
        _merge_first = lines[None][0] if lines[None] else None
        _merge_pre = (_merge_first is not None and _merge_first['lane'] == 'PRE' and _merge_first['start'] >= today_h)
        _st = {'left': 0, 'hand': {}, 'pre_held': None}

        def _last_done_lane(sfx):
            """그 줄에서 오늘 전에 끝난 마지막 기록의 설비 — 물질이 지금 거기 들어 있다(다음 기록이 오늘 뒤에 시작하면)."""
            done = [b for b in allb if _carry_line(b) == sfx and b['end'] <= today_h]
            if not done:
                return None
            b = max(done, key=lambda x: (x['end'], x['start']))
            return b['lane']

        def _one_line(sfx):
            hand = {}
            first = lines[sfx][0] if lines[sfx] else None
            if (first is None or first['start'] >= today_h) and (lines[sfx] or tails[sfx]):
                ln = _last_done_lane(sfx)
                if ln:
                    yield from _reacquire(bn, hand, ln)   # 오늘 경계 앞에서 끝난 설비에 든 채로 시작한다
            yield from carry_seq(bn, lines[sfx], hand, ticks[bn].get(sfx), pair, sfx)
            if tails[sfx]:
                yield from carry_tail(bn, tails[sfx], sfx, hand, ticks[bn].get(sfx), pair)
            _st['left'] -= 1
            if _st['left'] == 0:
                _st['hand'] = hand            # 마지막 라인 — 합류 구간이 첫 설비(1차정제)를 잡을 때까지 든 채로
            elif _merge_pre and hand.get('req') is not None and _st['pre_held'] is None:
                # 먼저 끝난 라인 — 물질을 합류 Pre 유닛에 넣어 둔다(앞 설비는 그때 비운다). 합류 Pre 블록이 이어 받는다
                req = yield from E.hold(env, p.PRE, 0.0, E.PRI_CARRY, prev=(hand['res'], hand['req']), keep=True)
                p.holder['PRE'] = bn
                hand.clear(); _st['pre_held'] = req
            else:
                _drop(hand)

        # 라인이 하나만 기록된 배치도 있다 — 그때는 그 라인만 이어 간다(없는 라인을 만들지 않는다)
        _sides = [s for s in ('A', 'B') if lines[s] or tails[s]]
        _st['left'] = len(_sides)
        procs = [env.process(_one_line(s)) for s in _sides]
        if procs:
            yield env.all_of(procs)          # 두 라인이 모두 끝날 때까지 기다린다
        hand = _st['hand']
        if pair['ready'] and pair['req'] is not None:
            # 한 줄이 Pre 를 넘겨 둔 채 다른 줄이 Pre 없이 끝난 드문 자리 — 받을 사람이 없으니 여기서 비운다
            p.PRE.release(pair['req']); pair['ready'] = False; pair['req'] = None
        if not _sides and hand.get('req') is None and (lines[None] or v['merge_tail']):
            first = lines[None][0] if lines[None] else None
            if first is None or first['start'] >= today_h:
                done = [b for b in allb if b['end'] <= today_h]
                if done:
                    b = max(done, key=lambda x: (x['end'], x['start']))
                    yield from _reacquire(bn, hand, b['lane'])   # 합류 구간 앞에서 끝난 설비(예: 1차정제)에 든 채로
        yield from carry_seq(bn, lines[None], hand, ticks[bn].get(None), pre_held=_st['pre_held'])   # 합류 후(1차정제~충진)는 한 줄로
        if _st['pre_held'] is not None and hand.get('req') is not _st['pre_held']:
            # 넣어 둔 Pre 유닛을 합류 블록이 이어 받지 못한 자리(합류 첫 블록이 Pre 가 아니었다) — 여기서 비운다
            if hand.get('res') is not p.PRE:
                p.PRE.release(_st['pre_held'])
        # 기록이 끊긴 뒤의 합류 구간을 설정 점유시간으로 잇는다
        yield from carry_tail(bn, v['merge_tail'], None, hand, None)
        # 여정 끝(충진) — 또는 드레인·합치기로 잘린 자리. **합친 배치의 마지막 원배치는 비우지 않고 넘긴다** — 물질이 그 설비
        #   (예: 2차정제)에 든 채로 합친 배치가 3차정제를 잡을 때까지 기다린다. 비우면 그 틈에 다른 배치가 들어온다.
        g = merge_src.get(bn)
        if g is not None:
            merge_left[g] -= 1
        if g is not None and merge_left[g] <= 0 and hand.get('req') is not None:
            merge_hands[g] = dict(hand); hand.clear()
        else:
            _drop(hand)

    # 이월 배치마다 재생 프로세스 하나씩 (배치끼리는 병렬). 프로세스를 들고 있는 이유 — 합친 배치가 '원배치가
    #   끝나는 때'를 기다려야 한다(merge_feed).
    carry_proc = {bn: env.process(carry_chain(bn)) for bn in carry_batches}

    def _spawn(nm, gen):
        """신규·수동·합친 배치의 여정을 띄우고 기억한다 — 끝까지 못 간 여정(교착)을 뒤에서 찾는다."""
        p.procs.append((nm, env.process(gen)))

    # ── 새 합성 투입: '월초/스냅샷 순간'에 몰지 않고 '직전 배치 합성시작 + term'(리듬)부터 ──
    # (스냅샷 순간에 바로 넣으면 직전 배치가 끝나자마자 다음 배치가 붙어 리듬이 깨진다)
    synth_starts = [b['start'] for b in actual_blocks
                    if b['lane'] == 'R1_A' and b['start'] < today_h]   # 오늘 이전에 이미 시작된 1차합성(A라인) 배치들의 시작시각 목록
    last_synth = max(synth_starts) if synth_starts else (today_h - term)   # 가장 최근에 합성을 시작한 시각(없으면 today-term으로 가정)
    first_offset = max(0.0, last_synth + term - today_h)   # 다음 신규 배치를 투입할 첫 시각(오늘 기준 상대) — 직전 배치 리듬을 이어감

    # A/B 라인 텀 — 설정에서 직접 지정(AB_GAP>0)했으면 그 값, 안 했으면(0) 자동 = Pre정제 시간(48h).
    #   자동이 기본인 이유: B를 Pre정제 시간만큼 늦추면 A의 Pre가 끝나는 순간 B가 도착해 대기가 0이 된다.
    #   하한(AB_MIN_TERM)에 붙이면 B가 너무 일찍 끝나 합성 중간품이 Pre를 기다리며 논다(처리량은 같다).
    #   어느 쪽이든 AB_MIN_TERM(동시 착수 금지 하한) 밑으로는 못 내려간다.
    ab_gap = max(cfg["AB_MIN_TERM"], cfg.get("AB_GAP") or cfg["PRE"])
    def feed():
        # ─── feed: 신규 배치를 계속 투입하는 흐름 ───
        # 운영 경로(app_server.plan_global·demand_match_plan·gen_dummy)는 항상 inject_at을 넘긴다 —
        #   '충진이 그 달 계획에 떨어지도록' 리드타임으로 역산한 합성 시작시각 목록이다.
        #   term(고정 간격) 경로는 이 파일을 직접 실행하는 자체 테스트에서만 쓴다.
        if inject_at is not None:   # 투입 시각이 명시적으로 지정된 경우. 빈 리스트 = '신규 주입 없음'(베이스라인) — 텀 자동주입으로 폴백하지 않음
            times = sorted(max(first_offset, t - T0) for t in inject_at)   # times = 투입 시각들을 "오늘부터 몇 시간 뒤"로 바꿔 정렬한 목록(직전 배치 리듬보다 이르면 그 시점으로 당겨 붙임)
            for i, tr in enumerate(times[:n_new]):   # 앞에서부터 최대 n_new개(안전 상한)까지만 투입. tr = 이번 배치를 넣을 시각, i = 몇 번째인지
                if tr > env.now:   # 아직 그 시각이 안 됐으면
                    yield env.timeout(tr - env.now)   # 지정된 투입 시각까지 대기
                _spawn(f"신규{i+1}", p.prod(f"신규{i+1}", ab_gap))   # 신규 배치 하나 투입(engine_v2.Plant.prod와 완전히 동일한 여정)
            return   # 지정된 시각들을 다 넣었으면 이 흐름 종료(아래 텀 반복은 하지 않음)
        yield env.timeout(first_offset)   # (투입 시각이 지정 안 된 경우) 첫 신규 배치 투입 시점까지 대기
        i = 0   # i = 지금까지 투입한 신규 배치 수
        while i < n_new and (inject_until is None or (T0 + env.now) < inject_until):   # 안전 상한에 닿거나, 주입 종료시각(보통 연말)을 넘기 전까지 계속 투입
            _spawn(f"신규{i+1}", p.prod(f"신규{i+1}", ab_gap)); i += 1   # 신규 배치 하나 투입하고 개수 세기
            w = term + p.extra_defer   # w = 다음 투입까지 기다릴 시간 = 고정 텀 + 제품B가 병목을 점유해 생긴 추가 지연
            p.extra_defer = 0.0   # 추가 지연은 한 번 반영했으니 0으로 비움
            yield env.timeout(w)   # 다음 신규 배치 투입까지 대기(시간 흐름)
    env.process(feed())

    horizon = max(n_new * term + 1500, (inject_until or A.MS[-1]) - T0 + 200)   # 시뮬레이션 끝(상대) — 이 뒤의 수동 투입은 결과가 안 나온다
    # 합친 배치의 원배치(이월) → 합친 이름. 마지막으로 끝나는 원배치가 든 설비를 합친 배치에 넘긴다(carry_chain 끝·merge_feed).
    merge_src, merge_left, merge_hands = {}, {}, {}
    for it in (man_items or []):
        try:
            _tr = max(0.0, float(it.get('t', 0) or 0) - T0)
        except (TypeError, ValueError):
            _tr = 0.0
        if (it.get('kind') or 'batch') != 'merge' or _tr >= horizon:
            continue
        _nm = str(it.get('name') or '수동')
        _srcs = [str(s) for s in (it.get('from') or []) if str(s) in carry_batches]
        for s in _srcs:
            merge_src[s] = _nm
        merge_left[_nm] = len(_srcs)
    # ── 사람이 직접 꽂은 배치 ── 지정한 시각·설비에서 시작해 충진까지 자동으로 이어진다.
    #   kind: 'batch'(일반, step 설비부터) · 'B'(부산물 재처리, 그 시각 이후 첫 발동을 예약)
    #   이름은 사용자가 적은 그대로 쓴다 — 자동 번호를 덮어씌우지 않는다.
    _merge_names = {}          # 합친 배치 이름 → 산출량(kg). 블록에 실어 화면(viz.yieldKg)이 같은 값을 보게 한다

    def merge_feed(it, nm):
        """**합친 배치** — 현장이 두 배치의 중간품을 섞어 한 배치로 돌리는 자리(39 + 38 의 2차정제 결과 → 3차정제).
           원배치들은 앞 공정에서 끝나고(stop_at — app_server 가 넣어 준다), 그 둘이 다 끝난 때부터 이 이름 하나가
           지정한 공정(기본 3차정제)에서 충진까지 돈다. 산출량은 적어 준 값, 없으면 원배치 산출량의 합."""
        srcs = [str(s) for s in (it.get('from') or [])]
        waits = [carry_proc[s] for s in srcs if s in carry_proc and not carry_proc[s].triggered]
        if waits:
            yield env.all_of(waits)
        tr = max(0.0, float(it.get('t', 0)) - T0)
        if tr > env.now:
            yield env.timeout(tr - env.now)
        kg = it.get('kg')
        try:
            kg = float(kg) if kg not in (None, '') else None
        except (TypeError, ValueError):
            kg = None                                   # 글자가 들어왔다 — 원배치 산출량의 합으로
        if not kg or kg <= 0:
            kg = sum(float(yield_of(s, cfg)[0]) for s in srcs) or None
        _merge_names[nm] = kg
        hand = merge_hands.pop(nm, None)                # 마지막으로 끝난 원배치가 물질을 든 채로 넘긴 설비 — 그것을 비우며 시작한다
        yield from p.prod(nm, ab_gap, it.get('step') or 'D3', kg=kg,
                          hand0=((hand['res'], hand['req']) if hand else None))

    def man_feed():
        for it in sorted(man_items or [], key=lambda x: x.get('t', 0)):
            tr = max(0.0, float(it.get('t', 0)) - T0)
            if tr >= horizon:      # 시뮬레이션 끝 이후면 넣어도 결과가 안 나온다
                continue
            if tr > env.now:
                yield env.timeout(tr - env.now)
            nm, k = str(it.get('name') or '수동'), (it.get('kind') or 'batch')
            if k == 'B':
                # 제품B는 탱크에 문턱만큼 모였을 때만 나온다 — 여기서 바로 띄우면 잔량과 무관하게
                #   전량 인출(→0)이 일어나, 모이지도 않은 부산물로 제품B가 생기고 발동을 기다리던
                #   자동 제품B가 같은 잔량을 한 번 더 써서 발동 1회에 제품B가 둘이 된다.
                #   그래서 '이 시각 이후 첫 발동을 이 이름으로 쓴다'는 예약만 건다 —
                #   사람이 꽂은 것을 지우지 않으면서 질량수지(발동==인출)를 지킨다.
                p.B_manual.append(nm)             # 부산물 재처리 — 탱크가 문턱에 차는 순간 이 이름으로 시작
            elif k == 'batch':
                _spawn(nm, p.prod(nm, ab_gap, it.get('step') or 'R1'))   # 일반 배치 — 지정한 설비부터
            elif k == 'merge':
                _spawn(nm, merge_feed(it, nm))                            # 합친 배치 — 원배치들이 끝나면 그 공정부터
            # 그 밖의 종류(옛 저장물에 남은 행 등)는 넣지 않는다 — app_server._manual_clean 이 먼저 걸러 준다
    if man_items:
        env.process(man_feed())
    if tank_init is not None:
        # 출발 잔량이 이미 문턱 이상이면 시작하자마자 제품B 를 띄운다 — 엔진은 정제 한 차수가 끝날 때만 문턱을 보므로, 그대로 두면 다음
        #   정제가 끝날 때까지 제품B 가 안 섰다(예시 스냅샷 6878.8·7407.7·7932.2 — 실적은 몇 시간 뒤 시작, 계획은 +67h. 사내는 T-H055 실측이
        #   출발값이라 '탱크는 찼는데 재처리 전'인 날 그대로 드러난다). 0시간 기다린 뒤 띄워 같은 시각의 이월·수동 예약(제품B 이름)이 먼저 선다.
        def _fire0():
            yield env.timeout(0)
            p.fire_B()
        env.process(_fire0())
    env.run()   # 여기서 실제로 시뮬레이션이 처음부터 끝까지(더 이상 일어날 이벤트가 없을 때까지) 실행됨
    # **끝까지 못 간 여정 = 교착.** 설비를 든 채로 기다리는 규칙은 서로 막힐 수 있고, 그러면 시뮬은 오류 없이 끝나며 그 배치의
    #   뒤 공정만 조용히 사라진다(실측: 순서가 어긋난 실적·2차합성부터 꽂은 수동 배치). 사라진 배치 이름을 실어 화면이 알리게 한다.
    p.stuck = sorted({str(bn) for bn, pr in carry_proc.items() if not pr.triggered}
                     | {str(nm) for nm, pr in p.procs if not pr.triggered})

    # ── 시간축 복원(+T0): 블록 + 생산이력 ──
    # 지금까지 모든 계산은 "오늘=0"인 상대시각으로 했으므로, 화면에 보여줄 절대시각(달력 날짜)으로 다시 되돌림
    for b in p.blocks:   # 계획으로 만들어진 설비 점유기록을 하나씩 고친다. b = 기록 1건(간트차트 막대 하나)
        b['start'] = round(b['start'] + T0, 1)   # 상대시각(오늘=0) → 절대시각으로 되돌림
        b['end'] = round(b['end'] + T0, 1)
        if b.get('batch') in _merge_names:
            b['merge'] = True                    # 합친 배치 — 화면이 끌어 옮기지 못하게 하고 설명을 단다
            if _merge_names[b['batch']]:
                b['kg'] = float(_merge_names[b['batch']])   # 산출량 — 리포트·간트가 설정 기본값(250) 대신 이 값을 읽는다
    p.prod_hist = [(t + T0, kg, k) for (t, kg, k) in p.prod_hist]   # 생산이력도 마찬가지로 복원. t=생산 완료시각, kg=그때 나온 무게, k=종류(prod/B)
    return p, carry_batches


def real_month_range(month_label_idx):
    """달 인덱스 → (start_h, end_h). 달력은 align_metrics(A.MS) 단일 출처."""
    return A.MS[month_label_idx], A.MS[month_label_idx + 1]


def yield_of(batch, cfg):
    """배치 이름(예: '26#61'·'제품B#3')을 보고 → (충진 완료 시 나오는 산출량 kg, 종류코드)를 돌려준다.
       종류코드: 'prod'=일반 FP, 'B'=제품B(부산물 재처리).
       생산량 집계·대시보드 KPI 어디서든 '이 배치가 몇 kg짜리인지' 알아야 할 때 이 함수를 거친다 —
       설정에서 산출량을 바꾸면 모든 집계가 함께 따라오도록 값을 cfg에서 읽는다."""
    if batch.startswith('제품B'):   # 이름이 '제품B'로 시작하면 부산물 재처리 배치
        return cfg["YIELD_B"], 'B'
    return cfg["YIELD_PROD"], 'prod'   # 그 외는 전부 일반 FP 배치


def lead_time(cfg):
    """계획용 리드타임(h) = 설정된 스텝 시간의 합. R1 착수 → 충진 완료.
       ─ 왜 실측이 아니라 설정값인가: 이건 '계획'이므로 계획 파라미터(각 스텝 배치타임)로
         계산해야 한다. 실적에서 나온 평균을 넣으면 계획이 실적을 뒤쫓게 된다.
       ─ 계산: A라인 R1+R2+F+DR+PRE를 지나고, B라인은 A/B 텀만큼 늦게 출발하므로
         B의 PRE 종료가 합류 시점 → 거기서 D1·D2·D3 + FILL.
       ─ A/B 텀은 실제 투입과 같은 식을 쓴다 — 여기만 다르게 잡으면 AB_GAP을 바꿨을 때
         리드타임과 실제 스케줄이 어긋난다."""
    gap = max(cfg.get('AB_MIN_TERM', 24), cfg.get('AB_GAP') or cfg.get('PRE', 48))   # A/B 라인 출발 간격
    a = cfg.get('R1',72)+cfg.get('R2',36)+cfg.get('FILTER',12)+cfg.get('DRYER',18)+cfg.get('PRE',48)
    return gap + a + cfg.get('D1',66)+cfg.get('D2',66)+cfg.get('D3',66) + cfg.get('FILL',24)  # = 48+186+198+24 = 456h (기본 설정)


# 자리를 균등 배치할 때 '앞쪽 여백'을 한 칸의 몇 배로 둘지.
#   가용 시간을 n칸으로 나눈 뒤 각 칸의 (k+SPREAD_MARGIN)/n 지점에 놓는다.
#   0.5면 칸 한가운데, 작을수록 앞당겨 놓는다(앞 여백이 줄고 뒤 여백이 늘어남).
SPREAD_MARGIN = 0.3

# 제품B가 병목을 점유하는 시간을 '남의 부하'로 얼마나 셀지(0~1).
#   제품B도 그 자체로 생산물이라 전부(1.0) 세면 투입 간격이 과하게 벌어져 설비를 놀리고,
#   전혀(0) 안 세면 병목이 소화 못 할 속도로 넣게 돼 병목 앞에 줄(재공)이 생긴다.
#   절반만 세는 0.5가 생산량을 지키면서 재공이 가장 적은 지점이다(값을 바꾸려면 check_stress로 재확인).
B_LOAD_W = 0.5


def tank_forward(tank0, t0, t1, actual_blocks, cfg, byp_kg=None):
    """스냅샷 시점(t0)의 부산물 탱크 잔량을 실적 기록으로 t1까지 이어 계산한다.

       데이터에 박힌 잔량은 '더미를 만든 시각' 기준인데 화면의 오늘은 실시간으로 흘러간다.
       그 사이에 제품B가 Pre정제를 시작해 탱크를 비웠다면, 이어 계산하지 않은 잔량을 계획이
       한 번 더 쓴다 — 같은 부산물로 제품B가 두 번 생긴다.
       적립·인출 규칙은 엔진과 같다: 정제 한 차수가 끝날 때마다 적립, 제품B가 Pre정제를
       시작할 때 전량 인출. 적립량은 **후류 실측(byp_kg — (배치, 설비) → kg)** 이 있으면 그 값,
       없으면 평균치를 쓴다 — 사내 집계 표는 정제 차수마다 후류 무게를 주므로 지어낼 이유가 없다."""
    if tank0 is None or t1 <= t0:
        return tank0
    avg = (cfg.get('B_MIN', E.DEFAULT['B_KG']) + cfg.get('B_MAX', E.DEFAULT['B_KG'])) / 2.0   # 옛 기본값(35·45)이 아니라 엔진 기본값
    ev = []                                   # ev = (시각, 적립이면 0·인출이면 1) 목록
    for b in actual_blocks:
        bn = str(b.get('batch', ''))
        if bn.startswith('제품B') and b['lane'] == 'PRE' and t0 < b['start'] <= t1:
            ev.append((b['start'], 1, None))
        elif b['lane'] in ('D1', 'D2', 'D3') and t0 < b['end'] <= t1:
            ev.append((b['end'], 0, (byp_kg or {}).get((bn, b['lane']))))
    tank = float(tank0)
    # 같은 시각이면 적립이 먼저다 — 발동은 적립으로 임계치를 넘는 순간 일어나고,
    #   대기 없이 Pre정제를 바로 잡으면 인출 시각이 그 적립 시각과 같아진다.
    for _, kind, kg in sorted(ev, key=lambda x: (x[0], x[1])):
        tank = 0.0 if kind else tank + (avg if kg is None else float(kg))
    return round(tank, 1)


def recycle_rate(cfg):
    """일반 배치 1개당 제품B(부산물 재처리)가 몇 번 도는지.
       정제 한 스텝이 끝날 때마다 잔량이 평균 avg만큼 쌓이고, 일반 배치도 제품B도 정제를 3스텝 지난다.
       쌓인 양이 임계치를 넘을 때마다 제품B가 한 번 도므로
         3·avg·(일반 n + 제품B b) = 임계치·b  →  b/n = 3·avg / (임계치 − 3·avg)"""
    avg = (cfg.get('B_MIN', E.DEFAULT['B_KG']) + cfg.get('B_MAX', E.DEFAULT['B_KG'])) / 2.0   # 옛 기본값(35·45)이 아니라 엔진 기본값
    acc = 3 * avg                                   # 배치 하나가 정제를 지나며 쌓는 양
    trig = cfg.get('B_TRIGGER', 360)
    return min(2.0, acc / max(1e-6, trig - acc))    # 임계치가 너무 작으면 폭주하므로 상한을 둔다


def bottleneck_cycle(cfg):
    """한 배치가 설비 한 대를 가장 오래 붙잡는 시간(h) = 배치를 투입할 수 있는 최소 간격.
       설비마다 '일반 배치 1개당 그 설비가 실제로 묶이는 시간'을 구해 그중 최댓값을 쓴다.
       ─ A라인·B라인이 한 대를 나눠 쓰는 설비(필터·용매제거·Pre정제)는 배치당 두 번 점유한다.
       ─ 제품B는 합성을 건너뛰고 Pre정제부터 도므로 Pre정제·정제·충진에만 부하를 얹는다.
       이 간격보다 빨리 합성을 투입하면 병목 앞에 줄만 길어진다 — 생산량은 그대로이고 재공만 는다.
       스텝 시간이나 부산물 조건을 바꾸면 병목이 어느 설비인지도 자동으로 따라 바뀐다."""
    rb = recycle_rate(cfg) * B_LOAD_W               # 배치당 제품B 횟수(생산 기여분만큼 감쇄)
    # 정제는 차수마다 시간이 다르다(D1·D2·D3) — 가장 긴 차수가 그 줄의 병목이다.
    #   (옛 열쇠 'D' 는 make_config 가 세 차수에 펴고 지우므로, 'D' 를 읽으면 설정과 무관하게 늘 기본값만 본다)
    dist = max(cfg.get('D1', 66), cfg.get('D2', 66), cfg.get('D3', 66))
    per = {
        'R1': cfg.get('R1', 72),                    # 합성은 A·B 각각 전용 설비라 배치당 1회
        'R2': cfg.get('R2', 36),
        'FILTER': 2 * cfg.get('FILTER', 12),        # 두 라인이 한 대를 나눠 쓴다(제품B는 안 거침)
        'DRYER': 2 * cfg.get('DRYER', 18),
        'PRE': 2 * cfg.get('PRE', 48) + rb * cfg.get('PRE_B', 66),
        'D': dist * (1 + rb),                       # 정제는 제품B도 받는다
        'FILL': cfg.get('FILL', 24) * (1 + rb),
    }
    return max(per.values())


def month_caps(months, lead_h, floor_h, busy_r1, bot_h):
    """달별로 '그 달 몫 투입 창에 신규 배치가 물리적으로 몇 개까지 들어가는가'.
       왜 필요한가: 투입 창은 '그 달 − 리드타임'이라 기준시점이 그 안에 들어와 있으면 앞부분이 잘린다.
         짧아진 창에 목표만큼 넣으라고 하면 자리가 없어 전부 다음 달로 밀리고, 그 달은 여전히
         부족이라 ±1 보정이 +1만 반복하며 헛돈다. 투입개수를 아무리 늘려도 그 달 생산량은
         그대로이고 밀린 배치가 뒤의 달들을 과잉으로 만든다.
       나누는 값(bot_h)은 합성 시간이 아니라 '병목 1배치 점유시간'이다 — 병목이 못 삼키는 속도로
         합성을 넣으면 생산량은 안 늘고 병목 앞 대기줄(재공)만 길어진다.
       months = 볼 달 인덱스 목록 / lead_h = 리드타임 / floor_h = 창의 왼쪽 하한(기준시점)
       busy_r1 = 1차합성A가 이미 막혀 있는 (시작,끝) 구간 목록 / bot_h = bottleneck_cycle 값"""
    # 겹치는 구간을 먼저 하나로 합친다 — 안 합치면 같은 시간을 두 번 빼서 가용시간이 과소평가된다.
    #   (호출자가 이월 점유와 정비를 각각 모아 넘기면 같은 정비가 두 번 들어올 수 있다)
    iv = sorted((min(s, e), max(s, e)) for s, e in busy_r1)
    merged = []
    for s, e in iv:
        if merged and s <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], e))
        else:
            merged.append((s, e))
    out = {}
    for m in months:
        w0, w1 = max(A.MS[m] - lead_h, floor_h), A.MS[m + 1] - lead_h
        if w1 - w0 <= 0:                       # 창이 통째로 지나감 → 넣을 수 없음
            out[m] = 0
            continue
        free = w1 - w0
        for bs, be in merged:                  # 이월 배치·정비가 1차합성A를 쓰는 시간은 뺀다
            ov = min(be, w1) - max(bs, w0)
            if ov > 0:
                free -= ov
        out[m] = max(0, int(free // max(1e-6, bot_h)))
    return out


def chain_waits(bl):
    """배치 하나가 '앞 스텝은 끝났는데 다음 설비를 못 잡아 멈춰 있던' 시간(h)을 라인별로 잰다.
       ─ 왜 라인별인가: A·B 두 라인은 각자 중간재를 들고 따로 기다린다. 배치를 한 덩어리로 보면
         A가 Pre정제 앞에서 기다리는 동안 B라인이 합성을 돌고 있어 '빈 시간'이 사라져 0으로 나온다.
       ─ 필터·용매제거·Pre정제는 두 라인이 한 대를 나눠 쓰므로 stream(A/B)으로 몫을 가른다.
       ─ 합류(Pre정제 뒤 1차정제~충진)는 한 줄이라 그대로 이어 잰다.
       반환: {'A': A라인 대기, 'B': B라인 대기, 'merge': 합류 후 대기}"""
    SHARED = ('FILTER', 'DRYER', 'PRE')          # A·B가 나눠 쓰는 설비 — stream으로 라인을 가른다
    out = {}
    for ln in ('A', 'B'):
        seq = []
        for lane in (f'R1_{ln}', f'R2_{ln}') + SHARED:
            c = [x for x in bl if x['lane'] == lane and (x.get('stream') == ln if lane in SHARED else True)]
            if c:
                seq.append(min(c, key=lambda x: x['start']))   # 그 라인 몫의 첫 점유(이월이면 없을 수도)
        seq.sort(key=lambda x: x['start'])
        out[ln] = sum(max(0.0, seq[i]['start'] - seq[i - 1]['end']) for i in range(1, len(seq)))
    seq = []
    for lane in ('PRE', 'D1', 'D2', 'D3', 'FILL'):
        c = [x for x in bl if x['lane'] == lane]
        if c:   # Pre정제는 A·B 두 몫 중 늦게 끝난 쪽이 합류 기준점
            seq.append(max(c, key=lambda x: x['end']) if lane == 'PRE' else min(c, key=lambda x: x['start']))
    seq.sort(key=lambda x: x['start'])
    out['merge'] = sum(max(0.0, seq[i]['start'] - seq[i - 1]['end']) for i in range(1, len(seq)))
    return out



def wait_spans_detail(bl):
    """배치 하나의 대기 구간 + **어디서 기다렸는지**.
       반환: [{t0, t1, kind('A'|'B'|'merge'), lane, stream, next_lane}]
       lane = 기다리는 동안 배치가 머무는 설비(= 앞 스텝의 설비). 다음 설비를 못 잡으면 앞 탱크에서
       그대로 대기하므로, 화면에 표시할 자리는 다음 설비가 아니라 이 설비다."""
    SHARED = ('FILTER', 'DRYER', 'PRE')
    out = []
    for ln in ('A', 'B'):
        seq = []
        for lane in (f'R1_{ln}', f'R2_{ln}') + SHARED:
            c = [x for x in bl if x['lane'] == lane and (x.get('stream') == ln if lane in SHARED else True)]
            if c:
                seq.append(min(c, key=lambda x: x['start']))
        seq.sort(key=lambda x: x['start'])
        # 앞 스텝 끝 ~ 다음 스텝 시작 사이가 곧 대기 구간이다
        for i in range(1, len(seq)):
            if seq[i]['start'] > seq[i - 1]['end']:
                pv = seq[i - 1]
                out.append(dict(t0=pv['end'], t1=seq[i]['start'], kind=ln, lane=pv['lane'],
                                stream=(ln if pv['lane'] in SHARED else None), next_lane=seq[i]['lane']))
    seq = []
    for lane in ('PRE', 'D1', 'D2', 'D3', 'FILL'):
        c = [x for x in bl if x['lane'] == lane]
        if c:
            seq.append(max(c, key=lambda x: x['end']) if lane == 'PRE' else min(c, key=lambda x: x['start']))
    seq.sort(key=lambda x: x['start'])
    for i in range(1, len(seq)):
        if seq[i]['start'] > seq[i - 1]['end']:
            pv = seq[i - 1]
            out.append(dict(t0=pv['end'], t1=seq[i]['start'], kind='merge', lane=pv['lane'],
                            stream=pv.get('stream'), next_lane=seq[i]['lane']))
    return out


def wait_spans(bl):
    """배치 하나의 대기를 '구간 목록'으로 — chain_waits가 합계만 주는 것을 시각까지 남긴 것.
       기간으로 잘라 세려면(그 달에 실제로 기다린 시간) 합계로는 부족하고 언제부터 언제까지인지가 필요하다.
       반환: [(시작, 끝, 'A'|'B'|'merge')]. A·B는 동시에 흐르므로 세는 쪽에서 절반씩 잡는다.
       설비까지 필요하면 wait_spans_detail을 쓴다 — 이 함수는 그 결과에서 세 값만 꺼낸 것이다."""
    return [(d['t0'], d['t1'], d['kind']) for d in wait_spans_detail(bl)]


def wait_in(blocks, t0, t1, names=None, max_h=None, drop=None, ab_w=1.0):
    """[t0, t1) 안에서 **실제로 발생한** 대기 시간의 합(h).

       max_h·drop 은 **실적에만** 쓴다 — 중간에 빼낸(드레인) 배치를 빼는 통로다.
       현장이 배치를 공정 중간에서 빼내면 다음 스텝이 없어 그 자리가 몇 주짜리 '대기'로 잡히는데,
       그것은 설비가 밀린 시간이 아니라 물질이 빠진 것이라 줄일 수 있는 대상이 아니다.
       계획에는 주지 않는다: 계획에서 그만큼 긴 대기가 나오면 그건 진짜 문제이고 가려선 안 된다.
       max_h = 이 시간을 넘는 구간은 안 센다 · drop = "배치|설비|라인" 열쇠 집합(사람이 찍은 것).
       '완료되는 달에 몰아 집계'와 다른 점 — 8월에 기다리다 9월에 끝나는 배치도 8월 몫이 8월에 잡힌다.
       간트에서 눈에 보이는 빈칸과 숫자가 같아지므로, 화면을 보며 따질 때 이 기준이 맞다.
       **대기한 시간을 모두 센다** — A·B 라인이 따로 기다린 시간도 각각 다 센다(현장 2026-10-24: "A 가 필터 가기 전에 4시간,
       B 도 3시간 기다리면 이 배치는 7시간"). 간트의 대기 띠를 다 더한 값과 같다. ab_w 는 A·B 라인 대기에 곱할 값 —
       계획기 마무리 패스의 보호 조건(app_server `_wguard`)만 옛 자(0.5 — 배치 하나 기준, chain_waits 의 (A+B)/2)를 그대로 써서
       계획 결과가 이 정의와 무관하게 같게 둔다.
       정비(kind='maint')는 배치가 아니므로 세지 않는다."""
    from collections import defaultdict as _dd
    grp = _dd(list)
    for b in blocks:
        # 정비는 배치가 아니다 — 이름이 전부 '정비' 하나라 그대로 묶으면 **서로 무관한 두 정비
        #   사이의 빈 시간이 그 '배치'의 대기**로 잡힌다(Event 2건이면 총 대기의 절반이 이 가짜였다).
        #   화면 KPI는 배치 이름 목록(names)으로 이미 정비를 빼고 세므로, 여기서 빼야 둘이 같아진다.
        #   밀기(shift_each)의 보호 조건이 이 값을 보므로, 안 빼면 정비가 어디 떨어지느냐를 쫓게 된다.
        if b.get("kind") == "maint":
            continue
        bn = str(b.get("batch", ""))
        if names is None or bn in names:
            grp[bn].append(b)
    tot = 0.0
    for bn, bl in grp.items():
        for sp in wait_spans_detail(bl):
            a, z, kind = sp['t0'], sp['t1'], sp['kind']
            if max_h is not None and (z - a) >= max_h:
                continue                          # 기준을 넘긴 구간 = 빼낸 것으로 본다
            if drop and ("%s|%s|%s" % (bn, sp['lane'], sp['stream'] or "")) in drop:
                continue                          # 사람이 빼낸 것으로 찍은 구간
            ov = min(z, t1) - max(a, t0)          # ov = 그 기간과 겹치는 만큼만
            if ov > 0:
                tot += ov * (ab_w if kind in ('A', 'B') else 1.0)
    return round(tot)


def hold_violations(blocks, eps=1e-6):
    """**설비 점유 위반** — (건수, 보기 몇 개). 앞 배치 X 가 설비 L 에서 가공을 끝냈어도 다음 설비를 잡기 전에는
       L 을 비우지 못한다(engine_v2.hold 의 prev/keep). 그래서 L 의 다음 기록 Y 는 X 가 다음 설비에 들어간 시각
       (그 배치의 다음 기록 시작)보다 늦게 시작해야 한다. 같은 배치의 A분·B분이 Pre정제를 이어 쓰는 자리는 한 설비
       안에서 이어지는 것이라 뺀다. 라인(A/B)은 설비 이름 꼬리 또는 stream 으로 가른다.
       check_stress(불변식 ⑫)·_check_block 이 같은 자를 쓴다 — 실적 기록은 현장이 적은 그대로라 어긋날 수 있고,
       **계획 블록**은 어긋나면 안 된다."""
    def stream_of(b):
        ln = str(b.get('lane') or '')
        return 'A' if ln.endswith('_A') else 'B' if ln.endswith('_B') else b.get('stream')
    by_lane, by_b = {}, {}
    for b in blocks:
        if b.get('kind') == 'maint':
            continue
        by_lane.setdefault(b['lane'], []).append(b)
        by_b.setdefault(str(b.get('batch')), []).append(b)

    def depart(b):
        s = stream_of(b)
        c = [x['start'] for x in by_b[str(b.get('batch'))]
             if x['lane'] != b['lane'] and x['start'] >= b['end'] - eps
             and (s is None or stream_of(x) in (s, None))]
        return min(c) if c else None
    n, seen = 0, []
    for lane, seq in by_lane.items():
        seq = sorted(seq, key=lambda x: (x['start'], x['end']))
        for i in range(1, len(seq)):
            X, Y = seq[i - 1], seq[i]
            if str(X.get('batch')) == str(Y.get('batch')):
                continue                      # 같은 배치의 A분→B분 — 앞 분의 물질은 Pre 유닛(또는 합류 Pre)으로 옮겨 가 있다
            if X.get('pair_break'):
                continue                      # 페어를 풀어 비운 Pre 기록(서로 막히는 자리) — 본류는 탱크에 둔 채 정제기를 비운 것으로 본다
            dep = depart(X)
            if dep is not None and Y['start'] < dep - eps:
                n += 1
                if len(seen) < 6:
                    seen.append((lane, X.get('batch'), round(X['end'], 1), round(dep, 1), Y.get('batch'), round(Y['start'], 1)))
    return n, seen


def avg_wip(blocks, names=None):
    """신규 배치의 평균 재공(WIP, h) = 중간재가 다음 설비를 기다리며 멈춰 있던 시간(라인 평균 + 합류 뒤).
       이 값이 크면 배치를 너무 일찍/많이 밀어넣어 원료가 공장에 묶여 있다는 뜻이다.
       blocks = 설비 점유기록 목록 · names = 셀 배치 이름 집합(안 주면 '신규…'로 시작하는 것).
       이름을 인자로 받는 이유: _process_fwd가 신규K를 26#nn 으로 제자리에서 바꾸므로,
         그 뒤에 '신규'로 찾으면 하나도 안 잡혀 WIP가 0으로 나온다."""
    from collections import defaultdict as _dd
    newb = _dd(list)
    for b in blocks:
        bn = str(b.get("batch", ""))
        if (bn in names) if names is not None else bn.startswith("신규"):
            newb[bn].append(b)
    out = []
    for bn, bl in newb.items():
        if not any(x["lane"] == "FILL" for x in bl):
            continue                       # 충진까지 못 간 배치는 여정이 안 끝나 대기를 못 재므로 제외
        w = chain_waits(bl)
        out.append((w['A'] + w['B']) / 2 + w['merge'])   # 라인 둘은 동시에 흐르므로 평균, 합류 뒤는 더한다
    return round(mean(out)) if out else 0



def bottleneck_util(p, t0, t1):
    """그 기간에 실제로 가장 오래 붙잡힌 설비(=병목)와 그 가동률(%). 반환 (설비키, %).
       병목은 고정이 아니다 — 보통은 Pre정제지만 제품B가 몰리는 달엔 정제로 옮겨갈 수 있다.
       그래서 'Pre정제 가동률'로 고정해 부르면 그 달의 실제 율속 설비를 못 본다."""
    if t1 <= t0:
        return None, 0
    from collections import defaultdict as _dd
    busy = _dd(float)
    for b in p.blocks:
        ln = b.get('lane')
        if ln in ('R1_A', 'R1_B', 'R2_A', 'R2_B') or b.get('kind') == 'maint':
            continue                      # 합성은 라인별 전용이라 율속이 아니고, 정비는 가동이 아니다
        s, e = max(b['start'], t0), min(b['end'], t1)
        if e > s:
            busy[ln] += e - s
    if not busy:
        return None, 0
    lane = max(busy, key=lambda k: busy[k])
    return lane, round(100 * busy[lane] / (t1 - t0))


def _shift_times(p, alpha, fixed=None):
    """계획 결과 p에서 신규 배치마다 (합성 착수시각 + alpha × 그 배치가 줄서서 기다린 시간)을 돌려준다.
       기다린 시간 = 두 라인의 대기 중 '작은 쪽'(chain_waits) — 착수를 Δ만큼 늦추면 A·B가 함께
       Δ 밀리므로, 짧은 쪽 대기를 넘겨 밀면 그 라인이 잡아 둔 자리를 놓친다."""
    from collections import defaultdict as _dd
    by = _dd(list)
    for b in p.blocks:
        if str(b.get("batch", "")).startswith("신규"):
            by[b["batch"]].append(b)
    fx = set(round(x, 1) for x in (fixed or []))
    out = []
    for bn, bl in by.items():
        st = min(x["start"] for x in bl)
        if round(st, 1) in fx:            # 사람이 꽂은 자리에서 시작한 배치는 그 자리에 그대로 둔다
            out.append(round(st, 1)); continue
        if not any(x["lane"] == "FILL" for x in bl):
            out.append(round(st, 1)); continue   # 여정이 안 끝난 배치는 대기를 못 재므로 그대로 둔다
        w = chain_waits(bl)
        # 라인 대기는 두 라인이 함께 밀리므로 짧은 쪽까지만 + 합류 후(merge) 대기도 민다.
        #   merge를 빼면 '대기가 전부 합류 후에 쌓인' 계획에서
        #   밀 것이 없다고 판단해 아무 일도 안 한다. 과하게 민 것은 채택 조건(달별 생산량 유지 +
        #   재공 감소)과 alpha 반감이 거른다.
        wait = min(w['A'], w['B']) + w['merge']
        out.append(round(st + alpha * wait, 1))
    return sorted(out)


def right_shift(run, inj, p0, carry0, month_kg, min_gap, horizon, rounds=6, alpha=0.9, fixed=None,
                pins=None):
    """오른쪽 밀기 — 다 짜인 계획을 보고, 각 배치가 '줄 서서 기다린 시간'만큼 그 배치의
       합성 착수를 뒤로 민다. 늦게 도착할 뿐 설비를 잡는 시각은 그대로여서 달별 생산량은
       그대로이고, 공장에 머무는 시간(재공)만 줄어든다.
       ─ 원료를 일찍 넣어 놓고 앞 배치가 끝나기를 기다리는 것 = 재공. 그럴 거면 늦게 넣는 게 낫다.
       ─ 한 달이라도 생산량이 줄면 그 밀기는 버리고 미는 폭(alpha)을 반으로 줄여 다시 시도한다.
       run = 투입시각 목록으로 시뮬 한 번 돌리는 함수 · month_kg = 달별 생산량을 재는 함수.
       pins = 사람이 꽂아 둔 배치 이름들 — 이들의 착수가 늦어지는 밀기는 기각한다. 자동 배치를
         '사람이 비워 둔 자리'로 밀어 넣으면 고정 배치가 그만큼 뒤로 밀리기 때문이다.
       반환: (계획결과, 이월, 투입시각 목록) — 못 줄이면 넣어준 것을 그대로 돌려준다."""
    fx = set(round(x, 1) for x in (fixed or []))   # 사람이 꽂아 둔 자리는 밀지 않는다
    pn = set(pins or [])
    best_p, best_c, best_inj = p0, carry0, list(inj)
    base = month_kg(best_p)                       # 밀기 전 달별 생산량 = 지켜야 할 하한선
    base_pin = pin_starts(best_p.blocks, pn)      # 고정 배치가 지금 언제 착수하는지 — 이보다 늦어지면 기각
    best_wip = avg_wip(best_p.blocks)
    a = alpha
    for _ in range(rounds):
        cand = enforce_gap(_shift_times(best_p, a, fx), min_gap, horizon=horizon, fixed=fx)
        if not cand:
            break
        p2, c2 = run(cand)
        m2 = month_kg(p2)
        if (all(m2.get(k, 0) >= v - 1e-6 for k, v in base.items())      # 어느 달도 안 줄었을 때만 후보로 인정
                and pins_ok(base_pin, pin_starts(p2.blocks, pn))):     # 사람이 꽂은 자리를 늦추지 않았을 때만
            w2 = avg_wip(p2.blocks)
            if w2 < best_wip:
                best_p, best_c, best_inj, best_wip = p2, c2, cand, w2
                continue
        a *= 0.5                                  # 너무 많이 밀어 손해가 났으면 폭을 줄여 다시
        if a < 0.1:
            break
    return best_p, best_c, best_inj


def _wip_raw(blocks):
    """**전 배치**의 대기 합(h, 반올림 없음) — shift_each의 채택 판정용.
       신규만 세면 안 되는 이유: 신규 배치를 미는 이유가 자기 대기를 줄이는 것만이 아니다.
       자기는 안 기다리는데 정제기를 붙잡고 있어 제품B·이월이 며칠씩 기다리는 경우가 있고,
       신규만 세면 그런 밀기가 '개선 없음'으로 기각된다.
       avg_wip(점수용)는 여전히 신규 평균이다 — 배치 수가 다른 안끼리 비교하는 자리라 정의가 다르다."""
    from collections import defaultdict as _dd
    by = _dd(list)
    for b in blocks:
        if str(b.get("batch", "")):
            by[b["batch"]].append(b)
    tot = 0.0
    for bl in by.values():
        if any(x["lane"] == "FILL" for x in bl):
            w = chain_waits(bl)
            tot += (w['A'] + w['B']) / 2 + w['merge']
    return tot


# 밀어 볼 거리(h) — 자기 대기가 0인 배치를 '남을 비켜 주려고' 밀 때 쓰는 계단.
#   짧은 것부터 채택되도록 정렬은 큰 것부터 시도하되, 조건을 만족하는 첫 값에서 멈춘다.
SHIFT_STEPS = (6, 12, 24, 48)
# 마무리 패스에서 쓰는 짧은 계단. 큰 이동을 다 훑은 뒤에만 본다 — 처음부터 섞으면 짧은 이동이
#   예산과 경로를 먼저 차지해 큰 이동이 밀리고, 어떤 조건에서는 결과가 나빠진다(실측: fullcap
#   한 조건에서 370h → 375h). 뒤에 따로 돌리면 채택 조건이 같으므로 나빠질 수 없다.
FINE_STEPS = (3,)
FINE_FLOOR = 1.5


def shift_each(run, inj, p, carry, month_kg, min_gap, horizon, fixed=None, budget=960, pins=None,
               steps=None, floor=6.0, guard=None, strict_kg=False):
    """오른쪽 밀기 보완 — 배치를 '하나씩' 밀어 본다.
       right_shift는 모든 배치를 한 번에 밀어 보고 한 달이라도 생산량이 줄면 통째로 기각한다.
       배치가 많은 계획(최대가동·높은 목표)에서는 한 배치 때문에 전체가 기각돼, 밀어도 아무 손해가
       없는 대기가 그대로 남는다. 여기서는 배치 하나씩만 **앞뒤로** 옮겨 시뮬을 돌려(그 시뮬은 제품B를 자동으로 다시 만든다),
       달별 생산량이 안 줄고 합성 밀집도 안 늘고 **전 배치 대기 합이 실제로 줄 때만** 채택한다
       (예측 없이 결과로 판정). 재공 검사가 필요한 이유: 한 배치를 늦추면 설비를 잡는 순서가
       바뀌어 다른 배치들의 대기가 늘 수 있다 — 그 배치만 보면 개선인데 전체로는 손해인 밀기가 있다.
       budget = 시도할 시뮬 횟수 상한(응답시간 보호). 배치가 많고 연쇄(뒤 배치가 밀려야 앞 배치가
       밀리는)가 긴 계획에서는 예산이 말라 피할 수 있는 대기가 남는다. 여유 있는 계획은 예산을 다
       쓰기 전에 수렴해 조기 종료하므로 **예산을 올려도 흔한 경우의 응답시간은 그대로다** — 시간이
       느는 경우가 곧 대기가 줄어드는 경우라, 비용을 내는 자리와 이득을 보는 자리가 일치한다."""
    from collections import defaultdict as _dd
    fx = set(round(x, 1) for x in (fixed or []))
    base, dense0 = month_kg(p), dense_pairs(p.blocks)
    wip0 = _wip_raw(p.blocks)
    pn = set(pins or [])
    base_pin = pin_starts(p.blocks, pn)        # 사람이 꽂은 배치의 착수 — 늦어지는 밀기는 기각한다
    now_floor = min(inj) if inj else 0.0       # 당길 수 있는 하한 — 원래 첫 투입보다 앞으로는 못 간다
    guard0 = guard(p.blocks) if guard else None
    cur = list(inj)
    tried = 0
    while tried < budget:
        by = _dd(list)
        for b in p.blocks:
            if str(b.get("batch", "")).startswith("신규"):
                by[b["batch"]].append(b)
        cands = []
        for bn, bl in by.items():
            if not any(x["lane"] == "FILL" for x in bl):
                continue                      # 여정이 안 끝난 배치는 대기를 못 잼
            st = min(x["start"] for x in bl)
            if round(st, 1) in fx:
                continue                      # 사람이 꽂은 자리는 안 민다
            w = chain_waits(bl)
            # 라인 대기(두 라인이 함께 밀리므로 짧은 쪽) + 합류 후(merge) 대기.
            #   merge를 빼면 대기가 전부 합류 후에 쌓인 계획에서 후보가 0이 된다.
            # 자기 대기가 0이어도 후보에 넣는다 — 미는 이유가 자기 대기만이 아니기 때문이다.
            #   자기는 안 기다리는데 정제기를 붙잡아 제품B·이월을 며칠씩 세우는 배치가 있고,
            #   '자기 대기 6h 이상'으로 거르면 그런 배치는 시도조차 안 된다.
            #   (자기 대기가 큰 것부터 먼저 시도하도록 정렬 키로만 쓴다.)
            cands.append((min(w['A'], w['B']) + w['merge'], st))
        cands.sort(reverse=True)
        moved = False
        for s, st in cands:                    # 한 번 채택해도 이어서 다음 후보까지 훑는다 —
            if tried >= budget:                #   매번 처음부터 다시 스캔하면 상위 후보만 반복 시도하다 예산이 마른다
                break
            near = min(cur, key=lambda t: abs(t - st))
            if round(near, 1) in fx:
                continue
            # 이 배치 하나만 옮긴다 — enforce_gap으로 뒤 배치까지 밀면 그 여파로 달 생산량이 줄어
            #   기각되고, 밀어도 손해 없던 대기까지 못 걷어낸다. 대신 앞뒤 배치를 추월하지 않는
            #   선까지만 옮긴다(투입 순서 유지 — 불변식 ⑥). 간격이 좁아지는 건 합성 밀집 검사가 거른다.
            nxt = min((t for t in cur if t > near + 1e-6), default=None)
            prv = max((t for t in cur if t < near - 1e-6), default=None)
            cap_r = (nxt - near - 1.0) if nxt is not None else max(SHIFT_STEPS)   # 늦출 수 있는 한도
            cap_l = (near - prv - 1.0) if prv is not None else max(SHIFT_STEPS)   # 당길 수 있는 한도
            # 여기서 `min_gap`을 하한으로 걸지 않는 것은 의도다 — 간격은 목적이 아니라 수단이고,
            #   병목이 노는지는 아래 '달별 생산량 불변' 조건이 결과로 판정한다. 간격을 하한으로 묶으면
            #   생산량은 그대로인데 걷어낼 수 있던 대기만 남는다(하한을 병목 주기까지 올리면 크게 는다).
            #   enforce_gap의 min_gap은 시뮬을 돌리기 전 초안을 깔 때 쓰는 어림값이라 성격이 다르다.
            # 옮길 거리 — ① 자기 대기 전액과 절반(merge 대기는 전액을 밀면 PRE 페어 자리를 놓쳐
            #   남에게 대기를 옮기는 수가 있다) ② 고정 계단. 계단이 필요한 이유는 자기 대기가 0인
            #   배치는 '전액'이 0이라 시도 자체가 성립하지 않기 때문이다 — 남을 비켜 주는 밀기가 그렇다.
            # **당기는 쪽(음수)도 함께 본다.** 늦추기만 하면 '앞 배치가 비켜 주면 뒤가 편해지는' 자리를
            #   못 찾는다 — 앞을 당겨 병목을 일찍 비우는 것이 전체 대기를 줄이는 경우가 실재한다.
            _ST = steps or SHIFT_STEPS
            _r = sorted({min(s, cap_r), min(s, cap_r) / 2} | {d for d in _ST if d <= cap_r},
                        reverse=True)
            _l = [-d for d in sorted((d for d in _ST if d <= cap_l), reverse=True)]
            for delta in _r + _l:
                # floor 미만은 걸러 낸다. 기본 6h는 큰 패스용이고, 마무리 패스는 1.5h까지 본다 —
                #   큰 패스가 끝나면 남는 대기가 2~4h짜리라 6h 하한에 걸려 손도 못 댄다.
                if abs(delta) < floor or tried >= budget:
                    continue
                inj2 = sorted((t + delta if abs(t - near) < 1e-6 else t) for t in cur)
                if min(inj2) < min(cur) - 1e-6 and delta < 0 and min(inj2) < now_floor:
                    continue                   # 당기다 기준시각 앞으로 넘어가면 넣을 수 없는 자리다
                tried += 1                     # 예산은 실제로 돌린 시뮬만 센다 — 걸러낸 자리는 공짜다
                p2, c2 = run(inj2)
                # guard = '화면에 보이는 총 대기가 늘면 채택하지 않는다'는 추가 조건.
                #   판정에 쓰는 _wip_raw는 여정이 끝난 배치만 세므로, 배치가 연말 밖으로 밀리면
                #   그 대기가 통째로 빠져 점수만 좋아진다 — 그때 화면 총 대기는 오히려 늘 수 있다
                #   (실측: 최대가동의 한 조건에서 마무리 패스가 370h를 375h로 만들었다).
                # strict_kg = 달별 생산량이 **정확히 같을 때만** 채택. 기본(>=)은 '줄지만 않으면'
                #   이라서 배치가 연말 밖에서 안으로 들어와 생산이 늘 수 있고, 그러면 초과가 생겨
                #   앞서 끝난 다듬기 패스가 걷어낼 기회를 놓친다(마무리 패스는 다듬기 뒤에 돌기 때문).
                _kg2 = month_kg(p2)
                if ((all(abs(_kg2.get(k, 0) - v) < 1e-6 for k, v in base.items()) if strict_kg
                     else all(_kg2.get(k, 0) >= v - 1e-6 for k, v in base.items()))
                        and dense_pairs(p2.blocks) <= dense0
                        and _wip_raw(p2.blocks) < wip0 - 1e-6
                        and (guard is None or guard(p2.blocks) <= guard0 + 1e-6)
                        and pins_ok(base_pin, pin_starts(p2.blocks, pn))):
                    p, carry, cur = p2, c2, inj2
                    wip0 = _wip_raw(p.blocks)
                    if guard is not None:
                        guard0 = guard(p.blocks)
                    moved = True               # 다른 배치의 투입 시각은 그대로라 남은 후보를 그대로 이어서 시도
                    break
        if not moved:
            break
    return p, carry, cur


def enforce_gap(times, min_gap, horizon=None, fixed=None):
    """투입 시각 목록에서 간격이 min_gap보다 좁은 자리를 뒤로 밀어 최소 간격을 보장한다.
       왜 필요한가: 자리 계산(spread_free)은 달마다 따로 돌기 때문에 '앞 달의 마지막'과
         '뒷 달의 첫 배치'가 붙을 수 있고, 부족한 달을 채우는 보정이 한 개를 더 끼워 넣기도 한다.
         그렇게 붙여 넣으면 합성만 쉬지 않고 돌 뿐 병목은 그대로라, 생산량은 안 늘고 대기줄만 길어진다.
       min_gap = 병목 1배치 점유시간(bottleneck_cycle). horizon = 이 시각 뒤로 밀린 배치는 버린다."""
    fx = set(round(x, 1) for x in (fixed or []))   # 사람이 꽂아 둔 자리 — 이건 밀지 않는다
    out = []
    for t in sorted(times):
        tr = round(t, 1)
        if tr in fx:
            # 수동 자리는 그대로 둔다. 바로 앞에 너무 붙은 '자동' 자리는 뒤로 밀 수 없으니 그 자동 자리를 버린다
            while out and tr - out[-1] < min_gap and round(out[-1], 1) not in fx:
                out.pop()
        elif out and t - out[-1] < min_gap:
            t = out[-1] + min_gap        # 앞 배치의 병목 점유가 끝나는 시점까지 미룬다
        if horizon is not None and t >= horizon:
            continue                     # 계획 지평 밖으로 밀리면 올해 안에 못 만드는 배치이므로 넣지 않는다
        out.append(round(t, 1))
    return out


def spread_free(n, w0, w1, busy, min_fit=0.0):
    """[w0~w1] 구간에서 busy(이미 막힌 구간 목록)를 뺀 '진짜 시작 가능한 시간' 위에 n개를 균등 배치.
       ─ 왜: 달력 기준 균등은 이월 배치가 R1을 쓰고 있거나 정비가 잡힌 날에도 자리를 주게 됨.
         가용 시간만 이어붙인 자 위에 (k+SPREAD_MARGIN)/n을 적용하면 '쉬는 날 기준 균등'이 된다.
       ─ min_fit: 시작점 '뒤로' 이만큼(보통 R1 스텝 72h)이 통째로 비어 있는 자리만 고른다 —
         배치는 스텝 중간에 멈췄다 재개할 수 없으므로(비선점), 다음 장애물까지 스텝이 통째로
         들어가지 않는 짧은 틈에 놓으면 결국 장애물 뒤로 밀린다. 빈 구간의
         끝에서 min_fit을 깎아낸 '유효 시작 구간'만 자로 쓴다.
       ─ busy = [(시작,끝), ...] 절대시각. 가용 시간이 0이면 달력 균등으로 폴백."""
    if n <= 0:
        return []
    iv = sorted((max(w0, s), min(w1, e)) for s, e in busy if e > w0 and s < w1)   # 구간을 [w0,w1] 안으로 자름
    merged = []                                   # 겹치는 busy 구간 합치기
    for s, e in iv:
        if merged and s <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], e))
        else:
            merged.append((s, e))
    segs, cur = [], w0                            # segs = 빈(가용) 구간들
    for s, e in merged:
        if s > cur:
            segs.append((cur, s))
        cur = max(cur, e)
    if cur < w1:
        segs.append((cur, w1))
    if min_fit > 0:                               # 스텝이 통째로 들어갈 수 있는 '유효 시작 구간'으로 축소
        fit = [(s, e - min_fit) for s, e in segs if (e - s) > min_fit]
        if fit:                                   # 유효 구간이 하나라도 있으면 그걸 쓴다
            segs = fit                            # (없으면 축소 전 빈 구간으로 폴백 — 엔진이 알아서 미룸)
    total = sum(e - s for s, e in segs)           # 가용 시간 총량
    if total <= 1e-6:                             # 전부 막혀 있으면 달력 균등 폴백(엔진이 알아서 미룸)
        return [round(w0 + (k + SPREAD_MARGIN) / n * (w1 - w0), 1) for k in range(n)]
    out = []
    for k in range(n):                            # 가용 시간을 하나의 자로 이어붙여 (k+SPREAD_MARGIN)/n 지점을 찾음
        target = (k + SPREAD_MARGIN) / n * total
        acc = 0.0
        for s, e in segs:
            if acc + (e - s) >= target:
                out.append(round(s + (target - acc), 1)); break
            acc += e - s
    return out


def earliest_free(w0, w1, busy, min_fit, margin=8.0):
    """[w0~w1]에서 min_fit(보통 R1 72h)이 통째로 들어가는 '가장 이른' 시작 시각. 없으면 None.
       ─ 쓰임: '검증 채우기'(app_server의 부족 달 채우기)의 첫 후보 — 균등 배치가 놓친 앞쪽
         빈 자리를 시도한다. 채택 여부는 시뮬 결과(점수·밀집)로 판정하므로 여기선 자리만 찾는다.
       ─ margin: 앞 점유(이월 배치)가 끝난 직후에 바로 붙이지 않는 준비 여유(합성 밀집 방지).
       busy 구간 처리 방식은 spread_free와 동일."""
    iv = sorted((max(w0, s), min(w1, e)) for s, e in busy if e > w0 and s < w1)
    merged = []
    for s, e in iv:
        if merged and s <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], e))
        else:
            merged.append((s, e))
    segs, cur = [], w0
    for s, e in merged:
        if s > cur:
            segs.append((cur, s))
        cur = max(cur, e)
    if cur < w1:
        segs.append((cur, w1))
    for s, e in segs:
        t = s + (margin if s > w0 + 1e-9 else 0.0)   # 구간 시작이 앞 점유의 끝이면 준비 여유를 띄운다
        if e - t >= min_fit:
            return round(t, 1)
    return None


def pin_starts(blocks, names):
    """사람이 꽂아 둔 배치들이 실제로 언제 착수하는지 — 이름별 첫 블록 시작시각.
       왜 시각이 아니라 이름으로 찾나: 수동 배치는 투입시각 목록(inj)에 들어 있지 않다.
         자동 배치와 따로 man_items로 넘어가 엔진이 직접 띄우기 때문에, 투입시각을 걸러내는
         방식(fixed)으로는 보호가 안 된다 — 걸러낼 항목이 애초에 목록에 없다.
       무엇에 쓰나: 밀기가 자동 배치를 '사람이 비워 둔 자리'로 밀어 넣어 고정 배치를 늦추는 것을
         막는다. 밀기 전후로 이 값이 늦어지면 그 밀기는 기각한다."""
    out = {}
    for b in blocks:
        n = str(b.get('batch', ''))
        if n in names:
            s = b['start']
            if n not in out or s < out[n]:
                out[n] = s
    return out


def pins_ok(before, after):
    """고정 배치가 하나도 늦어지지 않았나(사라지지도 않았나)."""
    for n, s0 in before.items():
        if after.get(n, float('inf')) > s0 + 1e-6:
            return False
    return True


def dense_pairs(blocks):
    """합성(R1_A·R1_B)에서 앞 배치가 끝나자마자(1h 미만 간격) 다음이 시작하는 쌍의 수.
       check_stress의 '합성 밀집' 불변식과 같은 정의 — '검증 채우기'가 후보를 채택하기 전에
       이 수가 늘지 않는지 확인한다(늘었다 = 투입이 정비·점유 뒤에 줄섰다 한꺼번에 풀린 것)."""
    n = 0
    for ln in ('R1_A', 'R1_B'):
        seq = sorted((b['start'], b['end']) for b in blocks
                     if b.get('lane') == ln and b.get('kind') != 'maint')
        n += sum(1 for i in range(1, len(seq)) if seq[i][0] - seq[i - 1][1] < 1.0)
    return n


def demand_match_plan(actual, asof_h, sales_by_month, cfg, tank_init=None, iters=10, stop_at=None, carry_gap_h=None):
    """asof_h(기준시점)부터 각 미래 달의 판매목표를 맞추도록 신규 배치를 '수요매칭 inject_at'으로
       투입해 계획한다. 텀(고정 간격)을 쓰지 않고 '그 달에 충진이 떨어질 시각'을 리드타임으로
       역산해 넣고, 월별 생산이 목표에 가깝도록 투입 개수를 몇 번 보정한다.
       (gen_dummy의 계획 생성과 /api/snapshot이 공용으로 쓰는 함수 — 두 곳이 같은 계획 방법을 쓴다.)
       actual = 그 시점까지의 실적, sales_by_month = {달인덱스: 목표kg}, 반환 = Plant(계획 결과)."""
    MS = A.MS; MONTHS = len(MS) - 1          # MS = 달 경계 시각 배열, MONTHS = 달 수
    LEAD_H = lead_time(cfg)                   # R1 착수 → 충진 완료까지의 스텝 시간 합 = 456h(기본 설정)
    ykg = float(cfg.get('YIELD_PROD', 250) or 250)   # 배치 1개 산출량(kg)
    cur_m = A.month_index(asof_h)             # 기준시점이 몇 번째 달인지
    if cur_m is None:                         # 달력 밖이면 0월로
        cur_m = 0
    def kg_in(p, m):                          # p의 생산이력에서 m월 구간에 충진된 kg 합(일반+제품B)
        return sum(kg for t, kg, k in p.prod_hist if MS[m] <= t < MS[m + 1] and k in ('prod', 'B'))
    def times(N):                             # 달별 투입 개수 N → 투입 시각 목록(그 달에 충진 떨어지게 당김)
        out = []                              # 배분 기준 = 달력이 아니라 'R1이 진짜 비는 시간'(spread_free)
        for m in range(cur_m, MONTHS):
            n = N.get(m, 0)
            if n <= 0:
                continue
            # 창을 '오늘 이후'로 먼저 자른다 — 과거 자리를 만들었다 나중에 버리면 그 달 자리 수가
            #   계산보다 적어져 초안이 모자라고, 보정이 그걸 메우느라 헛돈다.
            w0, w1 = max(MS[m] - LEAD_H, asof_h), MS[m + 1] - LEAD_H
            if w1 - w0 <= 0:   # 창이 통째로 과거(주로 당월 몫) → 이 달엔 신규를 넣을 방법이 없음
                continue
            out.extend(spread_free(n, w0, w1, busy_r1, min_fit=r1h))
        # 달마다 따로 잡은 자리를 합친 뒤, 병목 주기보다 좁게 붙은 자리는 뒤로 민다.
        return enforce_gap(out, BOT_H, horizon=MS[-1])
    # 베이스라인(신규 0개)으로 진행중+자동 제품B가 이미 채우는 양 확인 → 부족분만 신규 투입 개수 N
    # 부족 금지 원칙: 개수는 올림(ceil) — 목표에 조금이라도 못 미치면 배치 1개를 더 넣는다.
    #   (배치가 250kg 덩어리라 부족 0과 초과 0을 동시엔 못 만족 → 초과 쪽으로 기운다.
    #    초과분은 시스템이 손대지 않는다 — 필요하면 사람이 다음 달 계획 입력값을 직접 낮춰 흡수한다.)
    #   달별 독립: 각 달은 자기 목표하고만 비교 — 부족의 타월 벌충·초과의 타월 상쇄 자동보정 없음.
    base, _ = plan_simpy(actual, asof_h, cfg, stop_at=stop_at, carry_gap_h=carry_gap_h, inject_at=[], inject_until=MS[-1], tank_init=tank_init)
    # busy_r1 = 이월 배치들이 R1_A(합성 시작 설비)를 이미 쓰고 있는 구간 — '시작 가능한 날' 계산의 장애물 목록
    busy_r1 = [(b['start'], b['end']) for b in base.blocks if b.get('lane') == 'R1_A']
    r1h = float(cfg.get('R1', 72) or 72)   # R1 스텝 시간 — 이만큼 통째로 비는 자리만 시작점 후보
    # 달별 상한 — 병목이 소화할 수 있는 개수를 넘겨 넣지 않는다.
    #   상한이 없으면 달성 불가능한 목표(예: 월 5,000kg)에서 '부족하니 +1'이 끝없이 반복돼
    #   투입만 몇 배로 늘고 생산량은 오히려 줄어든다(병목 앞 대기줄이 길어져 연말 밖으로 밀림).
    BOT_H = bottleneck_cycle(cfg)                  # 병목이 배치 하나에 묶이는 시간 = 투입 최소 간격
    CAPS = month_caps(range(cur_m, MONTHS), LEAD_H, asof_h, busy_r1, BOT_H)
    # [-1e-9] = 부동소수점 보정: 나눗셈이 4.0000000001처럼 나와 4가 5로 올림되는 것 방지(진짜 4.0은 4로)
    N = {m: min(CAPS[m], max(0, math.ceil((sales_by_month.get(m, 1500) - kg_in(base, m)) / ykg - 1e-9)))
         for m in range(cur_m, MONTHS)}
    def score(p):
        """(부족 있으면 1, 총부족kg, 총초과kg, 평균재공) — 작을수록 좋음.
           튜플은 앞자리부터 비교되므로 그대로 우선순위가 된다: 부족 0인 안을 항상 우선하고,
           목표를 똑같이 맞추는 안이 여럿이면 재공이 적은 쪽을 고른다.
           [1e-6] = 사실상 0 판정용 허용오차(부동소수점 잔재를 부족으로 오인하지 않게)"""
        short = sum(max(0.0, sales_by_month.get(m, 1500) - kg_in(p, m)) for m in range(cur_m, MONTHS))
        over = sum(max(0.0, kg_in(p, m) - sales_by_month.get(m, 1500)) for m in range(cur_m, MONTHS))
        return (1 if short > 1e-6 else 0, short, over, avg_wip(p.blocks))
    best, best_key, best_inj = base, score(base), []
    for _ in range(iters):                    # 투입→시뮬→월별 확인→부족한 달 +1 (부족 금지 수렴)
        inj = times(N)
        p, _ = plan_simpy(actual, asof_h, cfg, stop_at=stop_at, carry_gap_h=carry_gap_h, inject_at=inj, inject_until=MS[-1],
                            tank_init=tank_init, n_new=len(inj) + 4)
        k = score(p)
        if k < best_key:                      # 부족 없는 안 중 초과가 가장 적은 계획을 기억
            best, best_key, best_inj = p, k, list(inj)
        changed = False
        for m in range(cur_m, MONTHS):
            if MS[m + 1] - LEAD_H <= asof_h:   # 투입 창이 통째로 과거 → 이 달은 개수를 늘려도 소용없음(헛도는 +1 방지)
                continue
            dd = (sales_by_month.get(m, 1500) - kg_in(p, m)) / ykg
            # +1: 조금이라도 부족하면(부족 금지) · −1: 배치 1개를 빼도 목표 이상일 때만(진동 방지)
            step = 1 if dd > 1e-6 else (-1 if dd < -1.0 and N[m] > 0 else 0)
            if step > 0 and N[m] >= CAPS[m]:   # 이미 상한이면 더 넣어도 밀리기만 하므로 그냥 둔다
                step = 0
            if step:
                N[m] += step; changed = True
        if not changed:                       # 더 고칠 달이 없으면 조기 종료
            break
    # 마무리 보정: 그래도 부족한 달이 남았으면 배치 1개만 '외과적으로' 추가해 본다.
    #   (개수를 바꾸면 times()가 그 달 전체를 재배분해 다른 배치가 달 밖으로 밀리는 부작용이 있어서,
    #    여기서는 기존 투입 시각은 그대로 두고 부족한 달 몫 1개만 끼워 넣는다 — 부족 금지 마감.)
    for _ in range(6):
        if best_key[0] == 0:                  # 이미 모든 달이 목표 이상이면 끝
            break
        shorts = [(sales_by_month.get(m, 1500) - kg_in(best, m), m) for m in range(cur_m, MONTHS)
                  if MS[m + 1] - LEAD_H > asof_h]   # 투입 창이 남아 있는 달만 '고칠 수 있는 부족'으로 본다
        shorts = [x for x in shorts if x[0] > 1e-6]
        if not shorts:
            break
        improved = False
        _, m = max(shorts)                    # 가장 많이 부족한 달부터
        w0, w1 = max(MS[m] - LEAD_H, asof_h), MS[m + 1] - LEAD_H
        if w1 - w0 <= 0:
            break
        # 이미 계획된 신규 배치도 장애물로 센다(폭 = 병목 주기) — 이월만 피하면 이미 잡아 둔 배치 옆에
        #   끼워 넣게 되어 합성이 여백 없이 붙는다. 병목은 그대로인데 대기줄만 길어진다.
        busy_all = busy_r1 + [(_t, _t + BOT_H) for _t in best_inj]
        for t2 in spread_free(2, w0, w1, busy_all, min_fit=r1h):   # 남은 빈 시간 중 앞·뒤 두 지점 시도
            inj2 = enforce_gap(best_inj + [t2], BOT_H, horizon=MS[-1])
            p2, _ = plan_simpy(actual, asof_h, cfg, stop_at=stop_at, carry_gap_h=carry_gap_h, inject_at=inj2, inject_until=MS[-1],
                                 tank_init=tank_init, n_new=len(inj2) + 4)
            k2 = score(p2)
            if k2 < best_key:
                best, best_key, best_inj = p2, k2, inj2; improved = True
        if not improved:
            break
    # 마지막으로 오른쪽 밀기 — 줄 서서 기다린 만큼 착수를 뒤로 민다(생산량 유지·재공 감소).
    #   생산계획 탭(app_server)과 같은 마무리를 여기서도 해야 두 계획 경로가 같은 모양의 일정을 낸다.
    if best_inj:
        def _run(_ij):
            return plan_simpy(actual, asof_h, cfg, stop_at=stop_at, carry_gap_h=carry_gap_h, inject_at=_ij, inject_until=MS[-1],
                              tank_init=tank_init, n_new=len(_ij) + 4)
        best, _, best_inj = right_shift(_run, best_inj, best, None,
                                        lambda pp: {m: kg_in(pp, m) for m in range(cur_m, MONTHS)},
                                        BOT_H, MS[-1])
    return best


# ════════ [2] 자체 테스트(이 파일을 직접 실행했을 때만 동작) ════════
if __name__ == "__main__":   # 이 파일을 `python plan_simpy.py`로 직접 실행했을 때만 아래를 돌린다(다른 파일이 import할 때는 실행 안 됨)
    # plan_actual.json(더미로 만든 오늘까지의 실적)을 읽어 실제로 계획을 돌려보고,
    # 설비 겹침이 0인지·이번 달 목표 달성 여부를 눈으로 확인하는 스모크 테스트
    d = json.load(open("plan_actual.json", encoding="utf-8"))   # d = 더미 계획/실적 데이터 전체
    today = d["today_h"]   # today = "오늘"에 해당하는 시각(h)
    cfg = E.make_config()   # cfg = 이번 테스트에 쓸 설정값 묶음
    p, carry = plan_simpy(d["actual"], today, cfg, term=115, n_new=12)   # p = 계획 결과(공장 상태), carry = 이월 배치 이름 목록

    # 겹침 검사 (레이어=계획 블록 하나)
    bylane = {}   # bylane = {설비이름: 그 설비의 점유기록 목록}
    for b in p.blocks:   # 계획 결과의 점유기록을 하나씩 훑어 설비별로 모은다. b = 기록 1건
        bylane.setdefault(b['lane'], []).append(b)
    ov = 0   # ov = 발견된 겹침 건수
    for lane, bl in bylane.items():   # 설비별로 검사. lane = 설비 이름, bl = 그 설비의 점유기록 목록
        bl = sorted(bl, key=lambda x: x['start'])   # 시작시각 순으로 정렬해야 이웃끼리만 비교하면 됨
        for i in range(len(bl) - 1):   # 이웃한 두 기록을 앞에서부터 짝지어 비교(i번째와 i+1번째)
            if bl[i]['end'] > bl[i + 1]['start'] + 0.1:   # 앞 기록이 끝나기 전에 다음 기록이 시작하면 = 한 설비를 두 배치가 동시에 쓴 것(0.1h는 오차 허용치)
                ov += 1
                print(f"  겹침! {lane}: {bl[i]['batch']} ~ {bl[i+1]['batch']}")

    def fmt(h):
        # 시각(h, 0시부터 흐른 시간)을 사람이 읽는 날짜(예: 10/23)로 바꿔 주는 도우미
        return (A.START_DATE + datetime.timedelta(hours=h)).strftime('%m/%d')

    CM = A.month_index(today) or 0                 # CM = '오늘'이 속한 달 — 라벨과 계산이 어긋나지 않게 데이터에서 뽑는다
    M0, M1 = real_month_range(CM)                  # 그 달의 실제 달력 구간 [이달 1일, 다음달 1일)
    LABEL = A.MONTH_LABEL[CM]
    TARGET = float(d.get("prod_plan", {}).get(str(CM), 1500) or 1500)   # 그 달 생산목표(kg) — 없으면 1500

    # (1) 오늘 이전에 이미 충진된 이번 달 실적 (actual 히스토리)
    done = []   # done = 이미 완료된 이번 달 생산 목록 (완료시각, 무게, 종류, 배치이름)
    for b in d["actual"]:   # 실적 기록을 하나씩 훑는다. b = 기록 1건
        if b['lane'] == 'FILL' and M0 <= b['end'] < M1 and b['end'] < today:   # 충진이고, 그 완료시각이 이번 달 안이며, 오늘 이전에 이미 끝난 것만
            kg, k = yield_of(b['batch'], cfg)   # kg = 그 배치가 만든 무게, k = 종류(prod/B/C)
            done.append((b['end'], kg, k, b['batch']))
    m_done = sum(kg for _, kg, _k, _b in done)   # m_done = 오늘 이전까지 이미 만든 이번 달 생산량 합계

    # (2) 오늘 이후 계획에서 이번 달에 충진되는 분 (이월 + 신규)
    proj = []   # proj = 앞으로 이번 달 안에 나올 것으로 예측되는 생산 목록
    for (t, kg, k) in p.prod_hist:   # 계획의 생산 예측 이력을 하나씩. t=완료시각, kg=무게, k=종류
        if M0 <= t < M1 and t >= today:   # 이번 달 안이면서 오늘 이후(=아직 안 일어난 일)인 것만
            proj.append((t, kg, k))
    m_proj = sum(kg for t, kg, k in proj if k in ('prod', 'B'))   # 앞으로 나올 생산량(일반+부산물)

    m_total = m_done + m_proj   # 이번 달 총 생산량 = 이미 만든 것 + 앞으로 만들 것
    achieve = round(100 * m_total / TARGET) if TARGET else 0   # 목표 대비 달성률(%)

    all_fills = sorted(t for t, kg, k in p.prod_hist)   # 모든 생산 완료시각을 이른 순서대로
    gaps = [all_fills[i+1]-all_fills[i] for i in range(len(all_fills)-1)] if len(all_fills) > 1 else [0]   # gaps = 완료와 완료 사이의 빈 시간들(크면 병목이 그만큼 놀았다는 뜻)

    print(f"이월 {len(carry)}배치 이어받음: {carry}")
    print(f"설비 겹침 {ov}건", "" if ov == 0 else "← 문제 있음")
    print(f"충진 최대간격 {round(max(gaps))}h (병목 연속성 지표)")
    print("─" * 50)
    print(f"{LABEL} 이미 충진: {m_done}kg  {[fmt(t)+A.bshort(b) for t,_,_,b in sorted(done)]}")
    print(f"{LABEL} 계획 투영: {m_proj}kg  {[(fmt(t),k) for t,kg,k in sorted(proj)]}")
    print(f"▶ {LABEL} 합계 {m_total}kg / 목표 {round(TARGET)}kg = 달성률 {achieve}%",
          "달성 가능" if m_total >= TARGET else "미달")
