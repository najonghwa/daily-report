# -*- coding: utf-8 -*-
"""이 파일이 하는 일 — 더미데이터 전체 재생성 파이프라인(가장 상위 진입점).
 ① gen_dummy.py를 실행해 plan_actual.json(계획·실적 스케줄)을 새로 만든다. 이때 "오늘"이
   실행 시점의 실제 날짜로 다시 고정된다 — 그래서 대시보드의 "오늘" 표시를 최신화하려면
   이 스크립트를 다시 돌려야 한다.
 ② export_csv.py를 실행해 사내 DB 이관용 CSV 번들(db_export/)도 함께 갱신한다.
 ③ check.py로 방금 만든 plan_actual.json에 설비 겹침(같은 설비를 두 배치가 동시 점유) 같은
   논리 오류가 없는지 검사하고, 결과를 요약해 출력한다.
 대시보드의 `/rebuild` 엔드포인트가 이 스크립트를 그대로 호출하며, 결과는 화면이 아니라
 콘솔 출력(및 plan_actual.json/db_export/ 파일)로 나온다.

 쓰는 때: 엔진·더미 코드(engine_v2·gen_dummy·plan_simpy 등)를 고친 뒤,
 app_server.py가 읽는 plan_actual.json 을 다시 만들고 설비 겹침을 검사할 때.

 실행:
   python rebuild.py          # 더미 재생성(plan_actual.json) + 겹침 검사

 (데모를 그냥 돌려보는 것뿐이면 rebuild 필요 없음 → python app_server.py)
"""
import subprocess, sys, os

os.chdir(os.path.dirname(os.path.abspath(__file__)))
os.environ["PYTHONIOENCODING"] = "utf-8"

# ════════ [1] 재생성 단계 정의 ════════
# 데이터만 재생성 (배포 서버 app_server.py가 읽는 파일)
DATA_STEPS = [
    ("gen_dummy.py", "더미 생성 (plan_actual.json: 계획·실적) — app_server.py가 읽는 파일"),
    ("export_csv.py", "DB 이관용 CSV 번들 갱신 (db_export/)"),
]


# ════════ [2] 서브프로세스 실행 헬퍼 ════════
def run(f):
    """파이썬 스크립트 f를 하위 프로세스로 실행하고 결과(stdout/stderr/returncode)를 그대로 반환."""
    return subprocess.run([sys.executable, f], capture_output=True, text=True, encoding="utf-8")


def last_line(s):
    """스크립트 출력(s)에서 마지막 비어있지 않은 줄만 뽑아 콘솔 요약에 쓴다(각 단계 결과 한 줄 표시용)."""
    # s = 하위 스크립트가 뱉은 출력 전체. 빈 줄을 걸러낸 뒤(x = 출력의 한 줄) 마지막 줄만 남긴다.
    lines = [x for x in (s or "").strip().splitlines() if x.strip()]
    return lines[-1] if lines else ""   # 출력이 아예 없으면 빈 문자열


# ════════ [3] 전체 파이프라인 실행 ════════
def main():
    # 1단계: gen_dummy(+export_csv)를 순서대로 실행 — 하나라도 실패하면 즉시 중단(뒤 단계는 의미 없음)
    for f, desc in DATA_STEPS:   # f = 실행할 파이썬 파일 이름, desc = 화면에 보여줄 그 단계 설명
        print(f"▶ {desc}")
        r = run(f)   # r = 그 스크립트의 실행 결과(화면출력·에러메시지·성공여부)
        if r.returncode != 0:   # 종료코드가 0이 아니면 = 그 단계 실패 → 뒤 단계는 의미 없으니 즉시 중단
            print(f"  ❌ {f} 실패:\n{(r.stderr or r.stdout)[-700:]}")   # 에러 메시지 마지막 700글자만 표시
            sys.exit(1)   # 한 단계라도 실패하면 이 파이프라인 전체를 실패(1)로 끝낸다
        print(f"  {last_line(r.stdout)}")   # 성공했으면 그 스크립트의 마지막 출력 한 줄만 요약 표시

    # 2단계: 방금 만든 스케줄 파일(들)에 설비 겹침이 없는지 check.py로 검사
    print("▶ 설비 겹침 검사 (check.py)")
    r = subprocess.run([sys.executable, "check.py", "plan_actual.json"], capture_output=True, text=True, encoding="utf-8")
    line = last_line(r.stdout)   # line = check.py가 마지막에 찍은 결론 한 줄
    print(f"  {line}")
    ok = "총 0건" in line   # check.py 출력 문구로 겹침 유무 판정("총 0건"이 아니면 겹침 발생)

    if ok:   # 겹침 0건 → 정상 완료 안내
        print("재생성 완료 — python app_server.py 로 확인")
    else:    # 겹침이 있었음 → 경고만 남기고 종료코드 1로 실패를 알린다
        print("설비 겹침 발생! 위 check 결과 확인")
    sys.exit(0 if ok else 1)   # 종료코드: 정상 0 / 겹침 있으면 1 (/rebuild·훅이 이 값으로 성패를 판단)


if __name__ == "__main__":   # `python rebuild.py`로 직접 돌렸을 때만 파이프라인 시작
    main()
