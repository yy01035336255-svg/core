"""تسجيل تشغيل حقيقي: بيشغّل التدريب والتوقّع ويسجل كل سطر بوقته الحقيقي.

المخرج: out/run_timeline.jsonl — كل سطر: {"t": ثانية, "line": النص}
"""
import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
CMDS = [
    [sys.executable, "-u", "train_text_clf.py"],
    [sys.executable, "-u", "predict.py"],
]


def main():
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, "run_timeline.jsonl")
    start = time.time()
    with open(path, "w", encoding="utf-8") as f:
        for cmd in CMDS:
            line = "$ python3 " + " ".join(cmd[2:])
            f.write(json.dumps({"t": round(time.time() - start, 3), "line": line}, ensure_ascii=False) + "\n")
            print(line, flush=True)
            proc = subprocess.Popen(cmd, cwd=HERE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
            for raw in proc.stdout:
                text = raw.rstrip("\n")
                f.write(json.dumps({"t": round(time.time() - start, 3), "line": text}, ensure_ascii=False) + "\n")
                print(text, flush=True)
            proc.wait()
    print(f"[record] اتسجل {path} — {time.time() - start:.1f} ثانية", flush=True)


if __name__ == "__main__":
    main()
