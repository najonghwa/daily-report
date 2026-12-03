#!/bin/sh
# 6공장 데일리 리포트 켜기 — CpHf 대시보드 서버를 예시 자료로 켠다(끄기 Ctrl+C).
#   sh run.sh             → http://localhost:8002/plant.html  (CpHf 대시보드는 http://localhost:8002/)
#   PORT=8090 sh run.sh   → 다른 포트
cd "$(dirname "$0")" || exit 1
PY=python3
[ -x .venv/bin/python ] && PY=.venv/bin/python
if ! "$PY" -c "import numpy, pandas" 2>/dev/null; then
  echo "필요한 파이썬 묶음 설치(numpy · pandas · scipy · scikit-learn) ..."
  "$PY" -m pip install --user -r requirements.txt || {
    echo "설치가 막히면: python3 -m venv .venv && .venv/bin/pip install -r requirements.txt  뒤에 다시 sh run.sh"
    exit 1
  }
fi
echo "켜는 중 — http://localhost:${PORT:-8002}/plant.html"
PORT="${PORT:-8002}" exec "$PY" app_server.py
