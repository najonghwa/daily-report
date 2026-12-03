# -*- coding: utf-8 -*-
"""대시보드가 스스로 쌓는 것들의 저장소 — SQLite 파일 하나.

  왜 파일 하나인가
    사내 MES DB(EDC)는 **읽기 전용**이고 거기에 표를 새로 만들 수 없다. 그래서 대시보드가
    받아 적는 것(월 목표·공정 조건·확정 계획·배치 노트·원재료 Lot·입출고·정비)은 대시보드가
    따로 들고 있어야 한다. 예전에는 JSON·CSV 로 흩어 뒀는데 두 가지가 걸렸다 —
    ① 파일이 열 몇 개로 늘어 무엇이 어디 있는지 사람이 못 따라간다
    ② 한 요청이 여러 파일을 고칠 때 중간에 실패하면 반만 반영된다(되돌릴 방법이 없다).
    SQLite 는 파이썬에 들어 있어 설치가 필요 없고, 파일 하나에 트랜잭션이 있어 둘 다 풀린다.

  무엇이 여기 들어오고 무엇이 안 들어오나
    들어온다 — 사람이 화면에서 입력한 것과 대시보드가 정한 설정.
    안 들어온다 — `plan_actual.json`(MES 에서 받아 통째로 새로 쓰는 실적)과 도메인 시드 CSV.
      실적은 원천이 따로 있어 여기 복사해 두면 두 벌이 되고, 어느 쪽이 진짜인지 흐려진다.

  두 가지 모양
    · `doc`  — JSON 문서 한 덩어리(월 목표, 확정 계획처럼 통째로 읽고 통째로 쓰는 것)
    · 표     — 줄 단위로 넣고 지우고 찾는 것(배치 노트·원재료 Lot·입출고·정비)
    문서로 둘 수 있는 것을 표로 쪼개면 읽을 때마다 조립해야 하고, 표로 둘 것을 문서에 넣으면
    한 줄 고치려고 전체를 다시 쓴다.
"""
import os
import json
import sqlite3
import datetime
import threading
import contextlib

DIR = os.path.dirname(os.path.abspath(__file__))
# 저장 위치는 바꿀 수 있게 둔다 — 동기화 폴더(OneDrive) 안에서는 동기화 클라이언트가 파일을
#   붙잡아 쓰기가 막힐 수 있다. 사내망처럼 동기화가 없는 곳이면 기본값 그대로 쓰면 된다.
PATH = os.environ.get("FP_DB") or os.path.join(DIR, "data", "cphf.db")
# 씨앗 — 반입본이 싣는 저장소는 이 이름이다. **저장소가 없을 때만** 이것을 복사해 시작한다.
SEED = os.path.join(os.path.dirname(PATH), "cphf.seed.db")

SCHEMA = [
    # ── JSON 문서: 통째로 읽고 통째로 쓰는 설정·저장물 ──
    "CREATE TABLE IF NOT EXISTS doc("
    " name TEXT PRIMARY KEY, val TEXT NOT NULL, updated TEXT NOT NULL)",

    # ── 배치 특이사항: 배치 하나에 노트 하나 ──
    #   MES 의 공정별 노트와 다르다 — 공정마다 따로 적으면 한 배치를 보려고 여덟 줄을 모아야 하고,
    #   정작 사람이 남기고 싶은 말은 '이 배치에 무슨 일이 있었나' 한 덩어리다.
    "CREATE TABLE IF NOT EXISTS batch_note("
    " batch TEXT PRIMARY KEY, note TEXT NOT NULL DEFAULT '',"
    " author TEXT NOT NULL DEFAULT '', updated TEXT NOT NULL)",

    # ── 원재료 투입 Lot: (배치, 라인, 원재료, 순번)이 한 줄 ──
    #   한 번 투입에 Lot 을 여러 개 나눠 넣으므로 순번이 있어야 한다. 무게는 계량하는 원재료만
    #   들어오고 나머지는 비어 있는 것이 정상이다(빈 값과 0 은 다르다 — REAL NULL 로 구분한다).
    "CREATE TABLE IF NOT EXISTS bom_lot("
    " id INTEGER PRIMARY KEY AUTOINCREMENT, batch TEXT NOT NULL, line TEXT NOT NULL DEFAULT '',"
    " material TEXT NOT NULL, seq INTEGER NOT NULL DEFAULT 1, lot TEXT NOT NULL DEFAULT '',"
    " kg REAL, maker TEXT NOT NULL DEFAULT '', fed_at TEXT, updated TEXT NOT NULL)",
    "CREATE INDEX IF NOT EXISTS ix_bom_lot_batch ON bom_lot(batch, material, seq)",
    "CREATE INDEX IF NOT EXISTS ix_bom_lot_lot ON bom_lot(lot)",

    # ── 원재료 입출고 ──
    "CREATE TABLE IF NOT EXISTS wh_txn("
    " id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, material TEXT NOT NULL,"
    " lot TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL, kg REAL NOT NULL DEFAULT 0,"
    " note TEXT NOT NULL DEFAULT '', updated TEXT NOT NULL)",
    "CREATE INDEX IF NOT EXISTS ix_wh_txn ON wh_txn(material, ts)",

    # ── 정비 일정 ──
    "CREATE TABLE IF NOT EXISTS maint("
    " id INTEGER PRIMARY KEY AUTOINCREMENT, lane TEXT NOT NULL, start_at TEXT NOT NULL,"
    " end_at TEXT NOT NULL, stop INTEGER NOT NULL DEFAULT 1, reason TEXT NOT NULL DEFAULT '',"
    " updated TEXT NOT NULL)",
    "CREATE INDEX IF NOT EXISTS ix_maint ON maint(lane, start_at)",
]

_tl = threading.local()      # 연결은 스레드마다 따로 — sqlite3 연결은 스레드를 건너 쓸 수 없다
_init_lock = threading.Lock()
_ready = False


def _now():
    return datetime.datetime.now().isoformat(timespec="seconds")


def _seed_if_missing():
    """저장소 파일이 없고 곁에 씨앗(`cphf.seed.db`)이 있으면 그것을 복사해 시작한다.

       반입본은 저장소를 **다른 이름**(`cphf.seed.db`)으로 싣는다 — 과거 원재료 투입 기록을 실어야
       하는데, `cphf.db` 그대로 실으면 사내망에 이미 있는 저장소(사람이 적어 둔 월별 계획·공정 조건·
       현장 이름표·정정·드레인) 위에 풀리는 순간 그것이 씨앗으로 덮인다. 있는 저장소는 절대 손대지
       않는다. 씨앗을 만드는 쪽(`pack_intranet`, FP_DB 가 씨앗 자체)에서는 아무것도 안 한다."""
    if os.path.exists(PATH) or not os.path.exists(SEED):
        return
    if os.path.abspath(SEED) == os.path.abspath(PATH):
        return
    import shutil
    shutil.copy2(SEED, PATH)


def conn():
    """이 스레드의 연결. 서버가 ThreadingHTTPServer 라 요청마다 다른 스레드에서 들어온다."""
    c = getattr(_tl, "c", None)
    if c is None:
        os.makedirs(os.path.dirname(PATH), exist_ok=True)
        _seed_if_missing()
        # timeout — 다른 스레드가 쓰는 중이면 즉시 죽지 않고 기다린다(기본값 5초는 짧다)
        c = sqlite3.connect(PATH, timeout=30, isolation_level=None)
        c.row_factory = sqlite3.Row
        c.execute("PRAGMA busy_timeout=30000")
        c.execute("PRAGMA foreign_keys=ON")
        try:
            # WAL 은 읽기와 쓰기가 서로 안 막아 화면이 저장 중에도 뜬다.
            #   동기화 폴더에서는 곁딸린 -wal/-shm 파일이 문제를 일으킬 수 있어 실패하면 기본 방식으로 둔다.
            c.execute("PRAGMA journal_mode=WAL")
        except sqlite3.DatabaseError:
            pass
        _tl.c = c
    _init()
    return c


def _init():
    """표를 만든다(이미 있으면 아무것도 안 한다). 한 번만 돌면 되므로 잠가서 한 스레드만 들어간다."""
    global _ready
    if _ready:
        return
    with _init_lock:
        if _ready:
            return
        c = _tl.c
        for q in SCHEMA:
            c.execute(q)
        # 표가 이미 있는 저장소에 나중에 더한 컬럼 — 있으면 그냥 지나간다. 화면이 적는 값
        #   (표준 투입 여부·IQC·신규 표시·투입 온습도)을 CSV 가 들고 있던 그대로 옮겨 담는 자리.
        have = {r[1] for r in c.execute("PRAGMA table_info(bom_lot)").fetchall()}
        for col, typ in (("std", "INTEGER NOT NULL DEFAULT 0"), ("iqc", "INTEGER NOT NULL DEFAULT 0"),
                         ("fresh", "INTEGER NOT NULL DEFAULT 0"), ("temp", "TEXT NOT NULL DEFAULT ''"),
                         ("hum", "TEXT NOT NULL DEFAULT ''")):
            if col not in have:
                c.execute("ALTER TABLE bom_lot ADD COLUMN %s %s" % (col, typ))
        _ready = True


@contextlib.contextmanager
def tx():
    """여러 줄을 한 묶음으로 쓴다 — 중간에 실패하면 하나도 안 남는다.

    한 요청이 여러 곳을 고치는 자리에 쓴다(배치번호를 정정하면 노트·Lot·입출고 꼬리표가
    함께 움직인다). 묶지 않으면 절반만 바뀐 상태가 남는데, 그건 되돌릴 방법이 없다.
    """
    c = conn()
    c.execute("BEGIN IMMEDIATE")
    try:
        yield c
    except BaseException:
        c.execute("ROLLBACK")
        raise
    c.execute("COMMIT")


# ════════ [1] JSON 문서 ════════
def doc(name, default=None):
    """문서 하나를 읽는다. 없으면 default(기본 None)."""
    r = conn().execute("SELECT val FROM doc WHERE name=?", (name,)).fetchone()
    if not r:
        return default
    try:
        return json.loads(r["val"])
    except ValueError:
        return default        # 손으로 고치다 깨진 값 — 기본값으로 돌아간다(기동을 막지 않는다)


def put_doc(name, obj):
    """문서 하나를 통째로 바꾼다."""
    conn().execute("INSERT INTO doc(name,val,updated) VALUES(?,?,?) "
                   "ON CONFLICT(name) DO UPDATE SET val=excluded.val, updated=excluded.updated",
                   (name, json.dumps(obj, ensure_ascii=False), _now()))
    return obj


def del_doc(name):
    conn().execute("DELETE FROM doc WHERE name=?", (name,))


def doc_names():
    return [r["name"] for r in conn().execute("SELECT name FROM doc ORDER BY name")]


# ════════ [2] 배치 특이사항 ════════
def note_get(batch):
    r = conn().execute("SELECT note,author,updated FROM batch_note WHERE batch=?", (batch,)).fetchone()
    return dict(batch=batch, note=r["note"], author=r["author"], updated=r["updated"]) if r else None


def note_put(batch, note, author=""):
    """배치 노트를 쓴다. 빈 글로 저장하면 지운다 — 빈 줄이 남아 있으면 '적힌 배치' 목록이 부풀어
       무엇이 실제로 기록된 배치인지 안 보인다."""
    b = (batch or "").strip()
    if not b:
        raise ValueError("배치번호가 비었습니다")
    t = (note or "").strip()
    if not t:
        conn().execute("DELETE FROM batch_note WHERE batch=?", (b,))
        return None
    conn().execute("INSERT INTO batch_note(batch,note,author,updated) VALUES(?,?,?,?) "
                   "ON CONFLICT(batch) DO UPDATE SET note=excluded.note, author=excluded.author,"
                   " updated=excluded.updated", (b, t, author or "", _now()))
    return note_get(b)


def notes_all():
    """적힌 노트 전부 — {배치: {note, author, updated}}. 화면이 배치 목록에 표시를 달 때 쓴다."""
    return {r["batch"]: dict(note=r["note"], author=r["author"], updated=r["updated"])
            for r in conn().execute("SELECT batch,note,author,updated FROM batch_note")}


def note_rename(old, new):
    """배치번호를 정정하면 노트도 따라간다 — 안 옮기면 그 배치의 기록이 옛 번호에 남아 사라진다.
       옮길 자리에 이미 노트가 있으면 두 글을 잇는다(어느 쪽도 버리지 않는다)."""
    o, n = (old or "").strip(), (new or "").strip()
    if not o or not n or o == n:
        return False
    c = conn()
    cur = note_get(o)
    if not cur:
        return False
    tgt = note_get(n)
    if tgt:
        note_put(n, tgt["note"] + "\n" + cur["note"], tgt["author"] or cur["author"])
    else:
        c.execute("UPDATE batch_note SET batch=?, updated=? WHERE batch=?", (n, _now(), o))
    c.execute("DELETE FROM batch_note WHERE batch=?", (o,))
    return True


# ════════ [3] 옛 파일에서 한 번 옮겨 오기 ════════
# (파일 이름, 저장소 문서 이름) — 값의 모양은 그대로 둔다. 읽는 쪽 코드를 안 고치기 위해서다.
IMPORTS = [
    ("prod_plan.json", "prod_plan"),          # 월 생산목표
    ("cfg_override.json", "cfg_override"),    # 공정 조건 변경분
    ("sales_plan.json", "sales_plan"),        # 월별 판매계획
    ("saved_plan.json", "saved_plan"),        # 확정 계획(+Event)
    ("manual_plan.json", "manual_plan"),      # 사람이 끌어다 고정한 배치
    ("batch_exclude.json", "batch_exclude"),  # 계산에서 뺀 배치·공정
    ("batch_rename.json", "batch_rename"),    # 배치번호 정정
    ("memo_log.json", "memo_log"),            # 공정 메모 기록
    ("mask_on.json", "mask_on"),              # 마스킹 켜짐 여부
    ("score_hist.json", "score_hist"),        # 월 성적표 기록
]


# ════════ 원재료 투입 Lot ════════
#   한 줄 = (배치, 라인, 원재료, 순번). 한 번 투입에 Lot 을 여러 개 나눠 넣으므로 순번이 있다.
#   **kg 은 비어 있을 수 있다**(NULL) — 계량하지 않는 원재료가 있고, 빈 값과 0 은 다르다.
#   0 으로 채우면 '안 넣었다'가 되어 원단위·수지 계산이 조용히 틀어진다.


def bom_put(batch, line, material, lots, fed_at=None, maker_of=None):
    """그 (배치·라인·원재료)의 Lot 목록을 **통째로 갈아 끼운다.**

    lots = [{lot, kg}] — kg 은 None 이면 비워 둔다.
    덧붙이지 않고 갈아 끼우는 이유: 같은 자리를 두 번 넣으면 투입량이 두 배가 되는데, 넣는
    쪽에서 그걸 막으려면 부르는 곳마다 '이미 있나'를 확인해야 한다. 여기서 한 번에 정리한다.
    maker_of = (원재료, Lot) -> 제조사. 안 주면 제조사를 비워 둔다 — **여기서 지어내지 않는다.**
    """
    now = _now()
    with tx() as c:
        c.execute("DELETE FROM bom_lot WHERE batch=? AND line=? AND material=?",
                  (batch, line or '', material))
        n = 0
        for i, it in enumerate(lots or [], 1):
            lot = str(it.get('lot') or '').strip()
            if not lot:
                continue
            kg = it.get('kg')
            c.execute("INSERT INTO bom_lot(batch,line,material,seq,lot,kg,maker,fed_at,updated)"
                      " VALUES(?,?,?,?,?,?,?,?,?)",
                      (batch, line or '', material, i, lot,
                       (None if kg is None else float(kg)),
                       (maker_of(material, lot) if maker_of else ''), fed_at, now))
            n += 1
    return n


def bom_rows(batch=None):
    """투입 Lot 줄들. batch 를 주면 그 배치만. 화면·분석이 그대로 읽는 모양."""
    c = conn()
    if batch:
        r = c.execute("SELECT * FROM bom_lot WHERE batch=? ORDER BY material, line, seq", (batch,))
    else:
        r = c.execute("SELECT * FROM bom_lot ORDER BY batch, material, line, seq")
    return [dict(x) for x in r.fetchall()]


def bom_batches():
    """투입 기록이 있는 배치 이름 — 화면이 '어디까지 들어왔나'를 보여 줄 때 쓴다."""
    c = conn()
    return [x["batch"] for x in
            c.execute("SELECT DISTINCT batch FROM bom_lot ORDER BY batch").fetchall()]


def bom_count():
    return conn().execute("SELECT COUNT(*) n FROM bom_lot").fetchone()["n"]


def bom_all():
    """투입 Lot 줄 전부, 저장된 순서대로. `bom.py` 가 실적 모드에서 CSV 대신 읽는 줄이다."""
    return [dict(x) for x in conn().execute("SELECT * FROM bom_lot ORDER BY id").fetchall()]


def bom_replace_all(rows):
    """표를 통째로 갈아 끼운다 — `bom.py` 의 `_write_all` 이 CSV 에 하던 일과 같다.
       rows 의 열쇠는 bom_lot 컬럼 이름. 빈 원재료('배치만 먼저 등록' 표시줄)도 그대로 둔다."""
    now = _now()
    with tx() as c:
        c.execute("DELETE FROM bom_lot")
        for r in rows:
            kg = r.get("kg")
            c.execute("INSERT INTO bom_lot(batch,line,material,seq,lot,kg,maker,fed_at,updated,"
                      "std,iqc,fresh,temp,hum) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                      (r.get("batch") or "", r.get("line") or "", r.get("material") or "",
                       int(r.get("seq") or 1), r.get("lot") or "",
                       (None if kg in (None, "") else float(kg)), r.get("maker") or "",
                       r.get("fed_at") or None, now, int(r.get("std") or 0), int(r.get("iqc") or 0),
                       int(r.get("fresh") or 0), r.get("temp") or "", r.get("hum") or ""))
    return len(rows)


def bom_clear(batch=None):
    """지운다. batch 를 주면 그 배치만, 안 주면 전부 — 다시 넣기 전에 쓰는 자리."""
    with tx() as c:
        if batch:
            n = c.execute("DELETE FROM bom_lot WHERE batch=?", (batch,)).rowcount
        else:
            n = c.execute("DELETE FROM bom_lot").rowcount
    return n


def migrate(verbose=False):
    """옛 JSON 파일을 저장소로 한 번 옮긴다.

    **이미 저장소에 있는 문서는 건드리지 않는다** — 옮긴 뒤에 화면에서 저장한 값이 파일에는
    없으므로, 다시 옮기면 새 값이 옛 파일 값으로 되돌아간다. 그래서 '없는 것만' 채운다.
    옮긴 뒤에도 파일은 지우지 않는다(되돌릴 길을 남긴다). 다만 그 뒤로는 **읽지 않는다** —
    두 곳을 다 읽으면 어느 쪽이 진짜인지 흐려진다.
    """
    got = []
    have = set(doc_names())
    for fn, name in IMPORTS:
        if name in have:
            continue
        p = os.path.join(DIR, fn)
        if not os.path.exists(p):
            continue
        try:
            with open(p, encoding="utf-8") as f:
                put_doc(name, json.load(f))
            got.append(name)
        except (ValueError, OSError):
            continue          # 깨진 파일은 건너뛴다 — 기본값으로 도는 편이 기동 실패보다 낫다
    if verbose:
        print("옮긴 문서 %d개: %s" % (len(got), ', '.join(got) or '없음'))
    return got


def info():
    """저장소 상태 한 줄 요약 — 사내망에서 '들어가긴 했나'를 눈으로 확인하는 자리."""
    c = conn()
    n = {t: c.execute("SELECT COUNT(*) n FROM " + t).fetchone()["n"]
         for t in ("doc", "batch_note", "bom_lot", "wh_txn", "maint")}
    return dict(path=PATH, size=os.path.getsize(PATH) if os.path.exists(PATH) else 0,
                counts=n, docs=doc_names())


if __name__ == "__main__":
    import sys
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    migrate(verbose=True)
    i = info()
    print("파일:", i["path"], "(%.1f KB)" % (i["size"] / 1024.0))
    print("표:", ' · '.join('%s %d' % (k, v) for k, v in i["counts"].items()))
    print("문서:", ', '.join(i["docs"]) or '없음')
