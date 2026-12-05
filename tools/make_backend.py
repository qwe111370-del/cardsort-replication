"""產生可貼入 Apps Script 編輯器的程式，保留既有匯出金鑰。"""

import re
import secrets
from pathlib import Path


def build(directory):
    template = (directory / "Code.gs").read_text(encoding="utf-8")
    marker = "const EXPORT_KEY = '__EXPORT_KEY__';"
    if template.count(marker) != 1:
        raise ValueError("Code.gs 必須含有唯一的匯出金鑰常數")
    key_file = directory / "export_key.txt"
    try:
        with key_file.open("x", encoding="ascii") as output:
            key = secrets.token_hex(16)
            output.write(key + "\n")
    except FileExistsError:
        key = key_file.read_text(encoding="ascii").strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{32}", key):
        raise ValueError("既有金鑰格式有誤，請確認 export_key.txt")
    filled = directory / "Code.filled.gs"
    filled.write_text(template.replace(marker, f"const EXPORT_KEY = '{key}';"), encoding="utf-8")
    print(f"部署程式：{filled}\n匯出金鑰檔：{key_file}")


if __name__ == "__main__":
    build(Path(__file__).resolve().parents[1] / "backend")
