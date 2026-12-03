# -*- coding: utf-8 -*-
"""파일 저장의 단일 통로 — 임시파일에 완성본을 만든 뒤 os.replace로 원자 교체한다.
   덧붙이기(append) 기록만 예외다(리포트 목록·BOM 추가분처럼 뒤에 한 줄 다는 것) — 원자 교체와
   성질이 달라 이 통로를 안 지나간다.
   저장 파일이 전부 동기화 폴더(OneDrive) 안이라 쓰는 도중 잠금(OSError 22/13)이 실제로 난다.
   원본을 truncate로 연 채 실패하면 파일이 빈/부분 상태로 남는데, 그 파일이 plan_actual.json이면
   서버가 다시 기동하지 못하고, 사용자 입력 파일(계획·BOM·입출고)이면 입력이 통째로 사라진다.
   임시파일에 다 쓴 뒤 교체하면 어느 단계에서 실패해도 원본은 그대로다.
   교체 자체가 잠금으로 튕기는 것은 순간이라 잠깐 쉬고 몇 번 다시 시도한다."""
import csv
import json
import os
import threading
import time

# 경로별 쓰기 잠금 — 서버가 ThreadingHTTPServer라 같은 파일을 두 요청이 동시에 저장할 수 있다.
#   임시파일 이름이 같으면 서로의 tmp를 덮어쓰거나 지워 내용이 섞인 문서가 예외 없이 저장된다.
#   락은 경로별로 새로 만들지 않고 고정 개수 통에 나눠 담는다 — 분석 리포트처럼 파일명이 매번
#   새로 생기는 저장이 있어서, 경로마다 하나씩 만들면 서버가 도는 내내 계속 쌓인다.
#   서로 다른 두 경로가 같은 통을 쓸 수는 있지만, 그래 봐야 잠깐 순서대로 저장될 뿐 문제가 아니다.
_LOCKS = [threading.Lock() for _ in range(64)]


def _lock_for(path):
    return _LOCKS[hash(os.path.abspath(str(path))) % len(_LOCKS)]


def write_text(path, writer, encoding='utf-8', newline=None, retries=5):
    """writer(f)로 임시파일에 내용을 전부 쓴 뒤 원자 교체. writer는 열린 파일 객체를 받는 함수.
       실패하면 임시파일을 지우고 예외를 그대로 올린다 — 안 지우면 동기화 폴더에 .tmp 잔해가 쌓인다."""
    # 임시파일 이름을 호출마다 고유하게 — 경로 고정이면 동시 저장 두 건이 같은 tmp를 공유한다.
    tmp = '%s.%d.%d.tmp' % (path, os.getpid(), threading.get_ident())
    with _lock_for(path):        # 같은 파일에 대한 쓰기를 직렬화(읽기-수정-쓰기 순서가 섞이는 것은 호출부 책임)
        try:
            with open(tmp, 'w', encoding=encoding, newline=newline) as f:
                writer(f)
            for i in range(retries):
                try:
                    os.replace(tmp, path)
                    return
                except OSError:
                    if i == retries - 1:
                        raise
                    # 20ms에서 시작해 3배씩 — 동기화 폴더 잠금은 대개 첫 재시도에서 풀린다.
                    #   처음부터 크게 쉬면 그 흔한 경우가 요청 스레드를 통째로 붙잡는다.
                    time.sleep(0.02 * (3 ** i))
        except BaseException:
            try:
                os.remove(tmp)
            except OSError:
                pass
            raise


def write_csv(path, header, rows):
    """헤더 한 줄 + 데이터 줄들을 CSV로 원자 교체. rows는 사전(헤더 이름으로 꺼냄)이든
       순서대로의 목록/튜플이든 받는다.
       인코딩은 utf-8-sig, 줄바꿈은 '' 고정 — 엑셀에서 한글이 안 깨지고 빈 줄이 안 끼는 조합이라,
       CSV를 쓰는 자리마다 다시 적으면 한 곳만 빠져도 그 파일만 조용히 깨져 나간다."""
    header = list(header)

    def _w(f):
        w = csv.writer(f)
        w.writerow(header)
        for r in rows:
            w.writerow([r.get(c, '') for c in header] if isinstance(r, dict) else list(r))
    write_text(path, _w, encoding='utf-8-sig', newline='')


def write_json(path, obj, **kw):
    """json.dump를 원자 교체로. ensure_ascii=False 기본(한글이 파일에 그대로 보이게)."""
    kw.setdefault('ensure_ascii', False)
    write_text(path, lambda f: json.dump(obj, f, **kw))
