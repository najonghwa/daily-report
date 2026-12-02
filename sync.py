# -*- coding: utf-8 -*-
"""CpHf 대시보드 프로젝트(cphf_project)에서 데일리 리포트 파일을 이 저장소로 가져온다.

    python sync.py [cphf_project 경로]        # 기본 ../schedule/cphf_project

원본은 cphf_project 안에 있다 — 그 서버(app_server.py)가 이 화면과 자료를 함께 낸다. 이 저장소는 그 사본이다.
화면 · 자료 · 엑셀 파일은 그대로 복사하고, 서버 · 화면 빌드에 붙인 자리는 docs/연결.md 로 뽑아 둔다
(서버 전체는 CpHf 몫이라 싣지 않는다). 화면 기준은 cphf_project/ctx/화면.md 의 '6공장 통합 현황' 절을 docs/화면.md 로.
"""
import io
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'schedule', 'cphf_project'))
FILES = ['plant.py', 'plant_xlsx.py', 'fp-web/plant.html',
         'fp-web/src/plant/main.jsx', 'fp-web/src/plant/PlantApp.jsx', 'fp-web/src/plant/charts.jsx', 'fp-web/src/plant/plant.css']


def _read(rel):
    return io.open(os.path.join(SRC, rel), encoding='utf-8').read().splitlines()


def _indent(s):
    return len(s) - len(s.lstrip())


def _block(lines, key, start=0):
    """key 가 든 줄부터 그 줄보다 들여쓰기가 깊은 줄까지(다음 같은 깊이 줄 앞에서 끊는다)"""
    i = next(n for n in range(start, len(lines)) if key in lines[n])
    out, ind = [lines[i]], _indent(lines[i])
    for s in lines[i + 1:]:
        if s.strip() and _indent(s) <= ind:
            break
        out.append(s)
    while out and not out[-1].strip():
        out.pop()
    return out


def _span(lines, first, last):
    """first 가 든 줄부터 last 가 든 줄까지"""
    i = next(n for n, s in enumerate(lines) if first in s)
    j = next(n for n in range(i, len(lines)) if last in lines[n])
    return lines[i:j + 1]


def _func_js(lines, key):
    """key 가 든 줄(설명 한 줄)부터 그 아래 함수가 닫히는 '}' 줄까지"""
    i = next(n for n, s in enumerate(lines) if key in s)
    j = next(n for n in range(i + 1, len(lines)) if lines[n].rstrip() == '}')
    return lines[i:j + 1]


def _code(lines, lang='python'):
    pad = min((_indent(s) for s in lines if s.strip()), default=0)
    return '```%s\n%s\n```' % (lang, '\n'.join(s[pad:] for s in lines))


def hooks():
    app = _read('app_server.py')
    vite = _read('fp-web/vite.config.js')
    api = _read('fp-web/src/api.js')
    parts = [
        '# CpHf 서버 · 화면 빌드에 붙인 자리',
        '',
        '데일리 리포트는 혼자 도는 서버가 없다 — CpHf 대시보드 서버(`app_server.py`)가 화면 파일과 자료를 함께 낸다.',
        '아래는 그 서버와 화면 빌드에서 데일리 리포트에 닿는 줄만 뽑은 것이다(`python sync.py` 가 원본에서 다시 뽑는다).',
        '',
        '## 불러오기 — 서버가 켤 때',
        _code([s for s in app if 'import plant as PLANT' in s or 'import plant_xlsx as PLANT_X' in s]),
        '',
        '## 자료 한 벌 — plant_view()',
        'CpHf 서버의 달력 · 오늘 · 실적 막대 · 대시보드 집계 · 산출량 · 원단위 식을 넘겨 `plant.build()` 를 부른다 — CpHf 화면과 같은 배치 · 같은 생산량이 된다.',
        '',
        _code(_block(app, 'def plant_view')),
        '',
        '## 창구',
        _code(_block(app, 'elif u.path == "/api/plant/progress"')),
        '',
        _code(_block(app, 'elif u.path == "/api/plant":')),
        '',
        _code(_block(app, 'elif u.path == "/api/plant/xlsx"')),
        '',
        '진입 화면 파일은 브라우저가 저장(캐시)하지 못하게 한다:',
        '',
        _code([s for s in app if 'basename(fp)' in s and 'plant.html' in s]),
        '',
        '## 마스킹 용어(사외용 일반 명칭) — 데일리 리포트 몫',
        _code(_span(app, '6공장 통합 현황(plant.py)', '("T-H361", "EQ-312")')),
        '',
        '## 화면 빌드 — 진입 파일 둘(vite.config.js)',
        _code([s for s in vite if 'plant' in s], 'js'),
        '',
        '## 자료 받기(src/api.js)',
        _code(_func_js(api, '6공장 통합 현황(plant.html)'), 'js'),
    ]
    return '\n'.join(parts).rstrip() + '\n'


def screen_doc():
    ctx = _read('ctx/화면.md')
    i = next(n for n, s in enumerate(ctx) if s.startswith('### 6공장 통합 현황'))
    j = next((n for n in range(i + 1, len(ctx)) if ctx[n].startswith('### ')), len(ctx))
    body = ctx[i:j]
    while body and not body[-1].strip():
        body.pop()
    return '# 화면 기준 — %s\n\n%s\n' % (body[0][4:], '\n'.join(body[1:]))


def main():
    if not os.path.exists(os.path.join(SRC, 'app_server.py')):
        print('cphf_project 를 못 찾음: %s — python sync.py <cphf_project 경로>' % SRC)
        return 1
    for rel in FILES:
        dst = os.path.join(HERE, rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copyfile(os.path.join(SRC, rel), dst)
    os.makedirs(os.path.join(HERE, 'docs'), exist_ok=True)
    io.open(os.path.join(HERE, 'docs', '연결.md'), 'w', encoding='utf-8', newline='\n').write(hooks())
    io.open(os.path.join(HERE, 'docs', '화면.md'), 'w', encoding='utf-8', newline='\n').write(screen_doc())
    print('가져옴: 파일 %d · docs/연결.md · docs/화면.md  ← %s' % (len(FILES), SRC))
    return 0


if __name__ == '__main__':
    sys.exit(main())
