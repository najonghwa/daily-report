# -*- coding: utf-8 -*-
"""CpHf 대시보드 프로젝트(cphf_project)에서 이 저장소를 다시 채운다 — 받아서 바로 켜지는 판.

    python sync.py [cphf_project 경로]        # 기본 ../schedule/cphf_project

데일리 리포트(plant.html)는 CpHf 대시보드 서버(app_server.py) 위에서 돈다 — 그래서 이 저장소에는 서버 · 예시 자료 ·
빌드된 화면 · 화면 원본까지 함께 싣는다(받은 쪽에서 `sh run.sh` 한 줄).
싣지 않는 것: 저장소 원본(data/*.db — 사람이 적은 값) · 사내 실적 사본(*.mes.json) · 검사·시험 스크립트(_*, check*) ·
배포 도구(make_*) · 작업 기준서(CLAUDE.md · ctx/) · 현장 문서(DT/ · docs/) · node_modules.
회사 이름은 일반 이름으로 바꿔 싣는다(예시 작업허가 번호 · 마스킹 용어표에 들어 있다) · 쓰지 않는 로고 그림은 싣지 않는다.
README.md · run.sh · sync.py · .gitignore · .gitattributes 는 이 저장소 것이라 덮지 않는다.
"""
import glob
import io
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'schedule', 'cphf_project'))
KEEP = {'.git', 'README.md', 'run.sh', 'sync.py', '.gitignore', '.gitattributes'}      # 이 저장소 몫 — 지우지도 덮지도 않는다
DIRS = ['simpy', 'openpyxl', 'et_xmlfile', 'canister_data']                             # 함께 싣는 라이브러리 · 자료 폴더
WEB = ['dist', 'src', 'public', 'index.html', 'plant.html', 'package.json', 'package-lock.json', 'vite.config.js', '.oxlintrc.json']   # fp-web/.gitignore 는 dist 를 빼서 싣지 않는다(받은 쪽에 화면이 없어진다)
GENERIC = '우리회사'          # 회사 이름의 일반 이름 — 원본 마스킹 용어표에서 이 값과 짝인 말이 회사 이름이다(이 파일엔 회사 이름을 적지 않는다)
TEAMS = [('생산1팀', '생산1팀'), ('생산2팀', '생산2팀'), ('HR팀', '인사팀'), ('설비팀', '설비팀')]   # 회사 이름 + 팀 → 팀(예시 작업허가 번호)
TEXT = {'.py', '.js', '.jsx', '.css', '.html', '.json', '.md', '.csv', '.txt', '.svg'}


def _py_ok(name):
    return name.endswith('.py') and not name.startswith(('_', 'check', 'make_'))


def _json_ok(name):
    # mask_on.json 은 싣지 않는다 — 저장소가 처음 켤 때 옮겨 와 마스킹을 켜 버린다(이 판은 실제 이름으로 시작 — FP_HOME=plant 기본값)
    return (name.endswith('.json') and not name.startswith('_') and not name.endswith('.mes.json')
            and name not in ('sim_view.json', 'mask_on.json'))


def _ignore(d, names):
    return [n for n in names if n in ('node_modules', '__pycache__') or n.endswith(('.pyc', '.db', '.db-wal', '.db-shm'))
            or ('logo' in n.lower() and n.lower().endswith('.png'))]          # 회사 로고 그림 — 화면이 쓰지 않는다


def _wipe():
    """지난번에 실은 것을 지운다(원본에서 없어진 파일이 남지 않게) — 이 저장소 몫(KEEP)은 둔다.
       OneDrive 가 빈 폴더를 붙잡고 있으면 폴더 지우기가 막힌다 — 파일은 다 지우고 빈 폴더는 남겨 둔다(git 은 빈 폴더를 안 싣는다)"""
    for n in os.listdir(HERE):
        if n in KEEP:
            continue
        p = os.path.join(HERE, n)
        if not os.path.isdir(p):
            os.remove(p)
            continue
        for r, ds, fs in os.walk(p, topdown=False):
            for f in fs:
                os.remove(os.path.join(r, f))
            for d in ds:
                try:
                    os.rmdir(os.path.join(r, d))
                except OSError:
                    pass
        try:
            os.rmdir(p)
        except OSError:
            pass


def _copy():
    n = 0
    for f in sorted(os.listdir(SRC)):
        if _py_ok(f) or _json_ok(f) or f == 'requirements.txt':
            shutil.copy2(os.path.join(SRC, f), os.path.join(HERE, f))
            n += 1
    os.makedirs(os.path.join(HERE, 'data'), exist_ok=True)
    for f in sorted(os.listdir(os.path.join(SRC, 'data'))):
        if f.endswith('.csv'):
            shutil.copy2(os.path.join(SRC, 'data', f), os.path.join(HERE, 'data', f))
            n += 1
    for d in DIRS:
        shutil.copytree(os.path.join(SRC, d), os.path.join(HERE, d), ignore=_ignore, dirs_exist_ok=True)
    os.makedirs(os.path.join(HERE, 'fp-web'), exist_ok=True)
    for w in WEB:
        s = os.path.join(SRC, 'fp-web', w)
        if os.path.isdir(s):
            shutil.copytree(s, os.path.join(HERE, 'fp-web', w), ignore=_ignore, dirs_exist_ok=True)
        elif os.path.exists(s):
            shutil.copy2(s, os.path.join(HERE, 'fp-web', w))
    return n


def _company_pairs():
    """원본 마스킹 용어표(app_server.MASK_TERMS)에서 GENERIC 과 짝인 말 = 회사 이름 → 바꿀 쌍(긴 것부터)"""
    m = re.search(r'\("([^"]+)", "%s"\)' % GENERIC, io.open(os.path.join(SRC, 'app_server.py'), encoding='utf-8').read())
    if not m:
        return None, []
    c = m.group(1)
    return c, [(c + a, b) for a, b in TEAMS] + [(c, GENERIC)]


def _rename_company():
    """회사 이름 → 일반 이름. 라이브러리 폴더는 볼 것 없어 건너뛴다. 이 저장소 몫(KEEP)까지 다 훑어 남은 곳을 돌려준다"""
    c, pairs = _company_pairs()
    if not c:
        return ['(원본 마스킹 용어표에서 회사 이름을 못 찾음)']
    left = []
    for root, ds, fs in os.walk(HERE):
        ds[:] = [d for d in ds if d not in ('.git', 'simpy', 'openpyxl', 'et_xmlfile')]
        for f in fs:
            if os.path.splitext(f)[1].lower() not in TEXT | {'.sh', ''}:
                continue
            p = os.path.join(root, f)
            try:
                t = open(p, 'rb').read().decode('utf-8')
            except UnicodeDecodeError:
                continue
            t2 = t
            if not (root == HERE and f in KEEP):
                for a, b in pairs:
                    t2 = t2.replace(a, b)
                if t2 != t:
                    open(p, 'wb').write(t2.encode('utf-8'))
            if c in t2:
                left.append(os.path.relpath(p, HERE))
    return left


# ── docs — 서버 · 화면 빌드에 붙인 자리 · 화면 기준(원본에서 뽑는다) ──
def _read(rel):
    return io.open(os.path.join(SRC, rel), encoding='utf-8').read().splitlines()


def _indent(s):
    return len(s) - len(s.lstrip())


def _block(lines, key):
    """key 가 든 줄부터 그 줄보다 들여쓰기가 깊은 줄까지"""
    i = next(n for n, s in enumerate(lines) if key in s)
    out, ind = [lines[i]], _indent(lines[i])
    for s in lines[i + 1:]:
        if s.strip() and _indent(s) <= ind:
            break
        out.append(s)
    while out and not out[-1].strip():
        out.pop()
    return out


def _span(lines, first, last):
    i = next(n for n, s in enumerate(lines) if first in s)
    j = next(n for n in range(i, len(lines)) if last in lines[n])
    return lines[i:j + 1]


def _func_js(lines, key):
    i = next(n for n, s in enumerate(lines) if key in s)
    j = next(n for n in range(i + 1, len(lines)) if lines[n].rstrip() == '}')
    return lines[i:j + 1]


def _code(lines, lang='python'):
    pad = min((_indent(s) for s in lines if s.strip()), default=0)
    return '```%s\n%s\n```' % (lang, '\n'.join(s[pad:] for s in lines))


def hooks():
    app, vite, api = _read('app_server.py'), _read('fp-web/vite.config.js'), _read('fp-web/src/api.js')
    parts = [
        '# CpHf 서버 · 화면 빌드에 붙인 자리',
        '',
        '데일리 리포트는 CpHf 대시보드 서버(`app_server.py`)가 화면 파일과 자료를 함께 낸다.',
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
    _wipe()
    n = _copy()
    os.makedirs(os.path.join(HERE, 'docs'), exist_ok=True)
    io.open(os.path.join(HERE, 'docs', '연결.md'), 'w', encoding='utf-8', newline='\n').write(hooks())
    io.open(os.path.join(HERE, 'docs', '화면.md'), 'w', encoding='utf-8', newline='\n').write(screen_doc())
    left = _rename_company()
    files = sum(len(fs) for r, ds, fs in os.walk(HERE) if '.git' not in r.split(os.sep))
    print('가져옴: 맨 위·자료 파일 %d · 폴더 %d · fp-web · docs 둘 — 전체 %d개  ← %s' % (n, len(DIRS), files, SRC))
    if left:
        print('회사 이름이 남은 파일: %s' % ', '.join(left))
        return 1
    print('회사 이름 남은 곳 0')
    return 0


if __name__ == '__main__':
    sys.exit(main())
