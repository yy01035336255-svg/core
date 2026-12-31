"""التقييم: حيرة النموذج من الصفر، وأثر الضبط الدقيق على خسارة الإجابات.

    python3 src/eval.py --out out --data data/corpus_ar.txt --eval-data data/eval.jsonl
"""
import argparse
import json
import os
import sys

import torch
from peft import PeftModel
from transformers import AutoModelForCausalLM, AutoTokenizer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from model_scratch import TinyGPT  # noqa: E402
from tokenizer import CharTokenizer  # noqa: E402
from finetune_lora import PROMPT, load_rows  # noqa: E402


def eval_scratch(out_dir, data_path, block=64, batch=16, rounds=20):
    ckpt_path = os.path.join(out_dir, "scratch.pt")
    if not os.path.exists(ckpt_path):
        return {"status": "skipped", "reason": "لا يوجد checkpoint"}
    ck = torch.load(ckpt_path, map_location="cpu", weights_only=False)
    model = TinyGPT(**ck["config"])
    model.load_state_dict(ck["model"])
    model.eval()
    tok = CharTokenizer.load(os.path.join(out_dir, "scratch_tokenizer.json"))
    ids = torch.tensor(tok.encode(open(data_path, encoding="utf-8").read()), dtype=torch.long)
    val = ids[int(len(ids) * 0.9) :]
    torch.manual_seed(0)
    with torch.no_grad():
        losses = []
        for _ in range(rounds):
            ix = torch.randint(len(val) - block - 1, (batch,))
            x = torch.stack([val[i : i + block] for i in ix])
            y = torch.stack([val[i + 1 : i + block + 1] for i in ix])
            _, loss = model(x, y)
            losses.append(loss.item())
    ppl = float(torch.exp(torch.tensor(sum(losses) / len(losses))))
    return {"status": "ok", "val_loss": round(sum(losses) / len(losses), 4), "perplexity": round(ppl, 2)}


def answer_loss(model, tok, rows, device):
    total, n = 0.0, 0
    model.eval()
    with torch.no_grad():
        for r in rows:
            prompt = PROMPT.format(instruction=r["instruction"], input=r.get("input", ""))
            p_ids = tok(prompt, add_special_tokens=False)["input_ids"]
            a_ids = tok(" و ".join(r["expected"]) + tok.eos_token, add_special_tokens=False)["input_ids"]
            ids = torch.tensor([p_ids + a_ids], device=device)
            labels = torch.tensor([[-100] * len(p_ids) + a_ids], device=device)
            loss = model(input_ids=ids, labels=labels).loss
            total += loss.item()
            n += 1
    return total / max(n, 1)


def keyword_accuracy(model, tok, rows, device, max_new_tokens=24):
    hits = 0
    model.eval()
    for r in rows:
        prompt = PROMPT.format(instruction=r["instruction"], input=r.get("input", ""))
        ids = tok(prompt, return_tensors="pt").to(device)
        with torch.no_grad():
            out = model.generate(**ids, max_new_tokens=max_new_tokens, do_sample=False, pad_token_id=tok.pad_token_id)
        text = tok.decode(out[0][ids["input_ids"].shape[1] :], skip_special_tokens=True)
        if any(k in text for k in r["expected"]):
            hits += 1
    return hits / max(len(rows), 1)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--out", default="out")
    p.add_argument("--data", default="data/corpus_ar.txt")
    p.add_argument("--eval-data", default="data/eval.jsonl")
    args = p.parse_args()
    device = "cuda" if torch.cuda.is_available() else "cpu"
    result = {"scratch": eval_scratch(args.out, args.data)}

    adapter = os.path.join(args.out, "lora-adapter")
    meta_path = os.path.join(args.out, "adapter_meta.json")
    if os.path.isdir(adapter) and os.path.exists(meta_path):
        meta = json.load(open(meta_path, encoding="utf-8"))
        rows = load_rows(args.eval_data)
        tok = AutoTokenizer.from_pretrained(meta["model"])
        if tok.pad_token is None:
            tok.pad_token = tok.eos_token
        base = AutoModelForCausalLM.from_pretrained(meta["model"], dtype=torch.float32).to(device)
        base_loss = answer_loss(base, tok, rows, device)
        tuned = PeftModel.from_pretrained(base, adapter).to(device)
        tuned_loss = answer_loss(tuned, tok, rows, device)
        acc = keyword_accuracy(tuned, tok, rows, device)
        result["lora"] = {
            "status": "ok",
            "model": meta["model"],
            "eval_items": len(rows),
            "base_answer_loss": round(base_loss, 4),
            "tuned_answer_loss": round(tuned_loss, 4),
            "improvement_pct": round(100 * (base_loss - tuned_loss) / max(base_loss, 1e-9), 1),
            "keyword_accuracy": round(acc, 3),
        }
    else:
        result["lora"] = {"status": "skipped", "reason": "لا يوجد adapter"}

    # مؤشر تقدم داخلي من 0 لـ 1: نصفه من حيرة النموذج الصغير ونصفه من تحسن الإجابات
    score, parts = 0.0, 0
    if result["scratch"].get("status") == "ok":
        score += max(0.0, 1.0 - min(result["scratch"]["perplexity"] / 40.0, 1.0))
        parts += 1
    if result["lora"].get("status") == "ok":
        score += max(0.0, min(result["lora"]["improvement_pct"] / 10.0, 1.0))
        parts += 1
    result["score"] = round(score / max(parts, 1), 3)

    with open(os.path.join(args.out, "eval.json"), "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
