#!/usr/bin/env python3
"""Fetch and SHA-256 verify Miai 4P Riichi model weights (v2613).

Usage:
  python3 tools/fetch_miai_weights.py [output_path]
"""
import hashlib
import os
import shutil
import sys
import urllib.request

MODEL_URL = "https://github.com/nanomena/mikiri/releases/download/v2613/riichi-4p-2613.safetensors"
MODEL_SHA256 = "18fcb4e40aab77cb4d652614c27719f87ad446c97b5a6a218fa3cb1c30ef6a69"
MODEL_NAME = "riichi-4p-2613.safetensors"
CACHE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".cache", "miai"))
CACHE_PATH = os.path.join(CACHE_DIR, MODEL_NAME)


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def ensure_cached() -> str:
    os.makedirs(CACHE_DIR, exist_ok=True)
    if os.path.isfile(CACHE_PATH):
        if sha256_file(CACHE_PATH) == MODEL_SHA256:
            print(f"Cache hit: {CACHE_PATH}")
            return CACHE_PATH
        os.remove(CACHE_PATH)

    part_path = CACHE_PATH + ".part"
    print(f"Downloading {MODEL_URL} -> {CACHE_PATH}")
    req = urllib.request.Request(MODEL_URL, headers={"User-Agent": "majsoul-cuoti-fetch/1.0"})
    h, read_bytes, last_pct = hashlib.sha256(), 0, -1
    with urllib.request.urlopen(req, timeout=180) as resp, open(part_path, "wb") as out:
        cl = resp.headers.get("Content-Length")
        total = int(cl) if cl and cl.isdigit() else None
        for chunk in iter(lambda: resp.read(1 << 18), b""):
            out.write(chunk)
            h.update(chunk)
            read_bytes += len(chunk)
            if total:
                pct = read_bytes * 100 // total
                if pct >= last_pct + 10 or pct == 100:
                    last_pct = pct
                    print(f"  {pct}% ({read_bytes / 1048576:.1f} / {total / 1048576:.1f} MB)", flush=True)

    digest = h.hexdigest()
    if digest != MODEL_SHA256:
        os.remove(part_path)
        raise SystemExit(f"SHA-256 mismatch! expected {MODEL_SHA256}, got {digest}")
    os.replace(part_path, CACHE_PATH)
    print(f"Verified and cached: {CACHE_PATH} ({read_bytes / 1048576:.2f} MB)")
    return CACHE_PATH


def main() -> None:
    cached = ensure_cached()
    if len(sys.argv) > 1:
        dest = os.path.abspath(sys.argv[1])
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        shutil.copy2(cached, dest)
        if sha256_file(dest) != MODEL_SHA256:
            raise SystemExit(f"Copied file SHA-256 mismatch at {dest}")
        print(f"Copied and verified -> {dest}")


if __name__ == "__main__":
    main()
