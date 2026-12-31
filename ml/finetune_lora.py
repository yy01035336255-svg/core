"""المسار الثاني: تعديل نموذج مفتوح المصدر بـ LoRA.

أمر واحد (تجربة سريعة على المعالج):
    python3 src/finetune_lora.py --preset tiny --out out

على كرت رسومي مجاني:
    python3 src/finetune_lora.py --preset qwen05 --out out
"""
import argparse
import json
import os
import sys
import time

import torch
from peft import LoraConfig, get_peft_model
from transformers import AutoModelForCausalLM, AutoTokenizer

PRESETS = {
    # tiny: موديل عشوائي صغير جدا، الغرض الوحيد إثبات أن الأنبوب كله شغال في ثواني
    "tiny": dict(model="sshleifer/tiny-gpt2", targets=["c_attn"], steps=60, batch=4, seq=128, lr=5e-4),
    # distilgpt2: موديل حقيقي مفتوح 82 مليون بارامتر، يتدرب على المعالج ويظهر تحسن فعلي
    "distilgpt2": dict(model="distilgpt2", targets=["c_attn"], steps=60, batch=4, seq=128, lr=5e-4),
    # qwen05: نموذج عربي/متعدد اللغات حقيقي صغير، يعمل على T4 المجاني (حوالي 1 جيجا أوزان)
    "qwen05": dict(model="Qwen/Qwen2.5-0.5B-Instruct", targets=["q_proj", "v_proj"], steps=200, batch=2, seq=256, lr=1e-4),
    # llama1b: أكبر قليلا، يحتاج تكميم أو دفعة أصغر
    "llama1b": dict(model="TinyLlama/TinyLlama-1.1B-Chat-v1.0", targets=["q_proj", "v_proj"], steps=150, batch=1, seq=256, lr=1e-4),
}

PROMPT = "### التعليمات:\n{instruction}\n{input}\n### الإجابة:\n"


def load_rows(path):
    rows = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return rows


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--preset", default="distilgpt2", choices=sorted(PRESETS))
    p.add_argument("--model", default=None, help="اسم موديل مخصص بدل الوصفة الجاهزة")
    p.add_argument("--data", default="data/sft.jsonl")
    p.add_argument("--out", default="out")
    p.add_argument("--steps", type=int, default=None)
    p.add_argument("--batch", type=int, default=None)
    p.add_argument("--seq", type=int, default=None)
    p.add_argument("--lr", type=float, default=None)
    p.add_argument("--lora-r", type=int, default=8)
    p.add_argument("--lora-alpha", type=int, default=16)
    p.add_argument("--seed", type=int, default=1337)
    p.add_argument("--log-every", type=int, default=10)
    args = p.parse_args()

    cfg = dict(PRESETS[args.preset])
    model_name = args.model or cfg["model"]
    steps = args.steps or cfg["steps"]
    batch = args.batch or cfg["batch"]
    seq = args.seq or cfg["seq"]
    lr = args.lr or cfg["lr"]

    torch.manual_seed(args.seed)
    os.makedirs(args.out, exist_ok=True)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    dtype = torch.bfloat16 if device == "cuda" else torch.float32

    print(f"[lora] الموديل={model_name} الجهاز={device} خطوات={steps}", flush=True)
    tok = AutoTokenizer.from_pretrained(model_name)
    if tok.pad_token is None:
        tok.pad_token = tok.eos_token
    model = AutoModelForCausalLM.from_pretrained(model_name, dtype=dtype)

    lcfg = LoraConfig(
        r=args.lora_r,
        lora_alpha=args.lora_alpha,
        lora_dropout=0.05,
        bias="none",
        task_type="CAUSAL_LM",
        target_modules=cfg["targets"],
    )
    model = get_peft_model(model, lcfg)
    model.to(device)
    trainable = sum(p.numel() for p in model.parameters() if p.requires_grad)
    total = sum(p.numel() for p in model.parameters())
    print(f"[lora] بارامترات قابلة للتدريب={trainable:,} من {total:,} ({100*trainable/total:.2f}%)", flush=True)

    rows = load_rows(args.data)
    examples = []
    for r in rows:
        prompt = PROMPT.format(instruction=r["instruction"], input=r.get("input", ""))
        p_ids = tok(prompt, add_special_tokens=False)["input_ids"]
        a_ids = tok(r["output"] + tok.eos_token, add_special_tokens=False)["input_ids"]
        ids = (p_ids + a_ids)[:seq]
        labels = ([-100] * len(p_ids) + a_ids)[:seq]
        if len(ids) > 1 and any(l != -100 for l in labels):
            examples.append((ids, labels))
    if not examples:
        raise SystemExit("لا توجد أمثلة صالحة في ملف البيانات")
    print(f"[lora] أمثلة={len(examples)}", flush=True)

    opt = torch.optim.AdamW([p for p in model.parameters() if p.requires_grad], lr=lr)
    model.train()
    losses = []
    t0 = time.time()
    for step in range(steps):
        idx = torch.randint(len(examples), (batch,))
        chunk = [examples[i] for i in idx]
        maxlen = max(len(c[0]) for c in chunk)
        input_ids = torch.tensor([c[0] + [tok.pad_token_id] * (maxlen - len(c[0])) for c in chunk], device=device)
        labels = torch.tensor([c[1] + [-100] * (maxlen - len(c[1])) for c in chunk], device=device)
        attn = (input_ids != tok.pad_token_id).long()
        out = model(input_ids=input_ids, attention_mask=attn, labels=labels)
        out.loss.backward()
        torch.nn.utils.clip_grad_norm_([p for p in model.parameters() if p.requires_grad], 1.0)
        opt.step()
        opt.zero_grad(set_to_none=True)
        losses.append(out.loss.item())
        if (step + 1) % args.log_every == 0 or step == 0:
            avg = sum(losses[-args.log_every :]) / len(losses[-args.log_every :])
            print(f"[lora] خطوة {step+1}/{steps} خسارة={out.loss.item():.4f} متوسط={avg:.4f}", flush=True)

    elapsed = time.time() - t0
    adapter_dir = os.path.join(args.out, "lora-adapter")
    model.save_pretrained(adapter_dir)
    metrics = {
        "run": "finetune_lora",
        "preset": args.preset,
        "model": model_name,
        "device": device,
        "steps": steps,
        "batch": batch,
        "seq": seq,
        "lr": lr,
        "lora_r": args.lora_r,
        "lora_alpha": args.lora_alpha,
        "examples": len(examples),
        "trainable_params": trainable,
        "total_params": total,
        "trainable_pct": round(100 * trainable / total, 3),
        "loss_first": round(sum(losses[:5]) / min(5, len(losses)), 4),
        "loss_final": round(sum(losses[-5:]) / min(5, len(losses)), 4),
        "seconds": round(elapsed, 1),
        "adapter": adapter_dir,
    }
    with open(os.path.join(args.out, "finetune_metrics.json"), "w", encoding="utf-8") as f:
        json.dump(metrics, f, ensure_ascii=False, indent=2)
    with open(os.path.join(args.out, "adapter_meta.json"), "w", encoding="utf-8") as f:
        json.dump({"model": model_name, "targets": cfg["targets"]}, f, ensure_ascii=False, indent=2)

    print(f"[lora] خسارة أول={metrics['loss_first']} آخر={metrics['loss_final']} زمن={elapsed:.1f}ث", flush=True)
    print(f"[lora] تم حفظ الملفات في: {adapter_dir}", flush=True)


if __name__ == "__main__":
    main()
