import os
import sys
from pathlib import Path

# 直接從專案根目錄執行 pytest；小矩陣使用單執行緒。
for name in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[name] = "1"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
