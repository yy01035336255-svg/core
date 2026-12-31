"""المسار الأول: تدريب نموذج لغوي من الصفر على المعالج.

أمر واحد:
    python3 src/train_scratch.py --data data/corpus_ar.txt --steps 400 --out out
"""
import argparse
import json
import os
import sys
import time

import torch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from model_scratch import TinyGPT  # noqa: E402
from tokenizer import CharTokenizer  # noqa: E402


def get_batch(data, block, batch, device="cpu"):
    ix = torch.randint(len(data) - block - 1, (batch,))
    x = torch.stack([data[i : i + block] for i in ix])
    y = torch.stack([data[i + 1 : i + block + 1] for i in ix])
    return x.to(device), y.to(device)


def lr_at(step, total, base, warmup):
    if step < warmup:
        return base * (step + 1) / max(warmup, 1)
    progress = (step - warmup) / max(total - warmup, 1)
    return base * (0.1 + 0.9 * 0.5 * (1 + torch.cos(torch.tensor(progress * 3.14159)).item()))


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--data", default="data/corpus_ar.txt")
    p.add_argument("--out", default="out")
    p.add_argument("--steps", type=int, default=400)
    p.add_argument("--batch", type=int, default=16)
    p.add_argument("--block", type=int, default=64)
    p.add_argument("--n-layer", type=int, default=2)
    p.add_argument("--n-head", type=int, default=2)
    p.add_argument("--n-embd", type=int, default=64)
    p.add_argument("--lr", type=float, default=3e-3)
    p.add_argument("--dropout", type=float, default=0.05)
    p.add_argument("--seed", type=int, default=1337)
    p.add_argument("--log-every", type=int, default=50)
    args = p.parse_args()

    torch.manual_seed(args.seed)
    os.makedirs(args.out, exist_ok=True)

    text = open(args.data, encoding="utf-8").read()
    tok = CharTokenizer.from_text(text)
    ids = torch.tensor(tok.encode(text), dtype=torch.long)
    split = int(len(ids) * 0.9)
    train_ids, val_ids = ids[:split], ids[split:]

    model = TinyGPT(len(tok), args.block, args.n_layer, args.n_head, args.n_embd, args.dropout)
    opt = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=0.01, betas=(0.9, 0.95))
    print(f"[scratch] حروف={len(text)} مفردات={len(tok)} بارامترات={model.num_params():,} خطوات={args.steps}", flush=True)

    t0 = time.time()
    losses = []
    for step in range(args.steps):
        for g in opt.param_groups:
            g["lr"] = lr_at(step, args.steps, args.lr, max(10, args.steps // 20))
        x, y = get_batch(train_ids, args.block, args.batch)
        _, loss = model(x, y)
        opt.zero_grad(set_to_none=True)
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        opt.step()
        losses.append(loss.item())
        if (step + 1) % args.log_every == 0 or step == 0:
            avg = sum(losses[-args.log_every :]) / len(losses[-args.log_every :])
            print(f"[scratch] خطوة {step+1}/{args.steps} خسارة={loss.item():.4f} متوسط={avg:.4f} lr={opt.param_groups[0]['lr']:.2e}", flush=True)

    train_time = time.time() - t0

    model.eval()
    with torch.no_grad():
        vl = []
        for _ in range(20):
            x, y = get_batch(val_ids, args.block, args.batch)
            _, l = model(x, y)
            vl.append(l.item())
    val_loss = sum(vl) / len(vl)

    sample = tok.decode(
        model.generate(torch.zeros((1, 1), dtype=torch.long), max_new_tokens=200, temperature=0.8).tolist()[0]
    )

    ckpt = os.path.join(args.out, "scratch.pt")
    torch.save({"model": model.state_dict(), "config": model.config}, ckpt)
    tok.save(os.path.join(args.out, "scratch_tokenizer.json"))

    metrics = {
        "run": "scratch",
        "chars": len(text),
        "vocab": len(tok),
        "params": model.num_params(),
        "steps": args.steps,
        "batch": args.batch,
        "block": args.block,
        "n_layer": args.n_layer,
        "n_embd": args.n_embd,
        "lr": args.lr,
        "train_loss_final": round(sum(losses[-20:]) / 20, 4),
        "train_loss_first20": round(sum(losses[:20]) / 20, 4),
        "val_loss": round(val_loss, 4),
        "val_perplexity": round(float(torch.exp(torch.tensor(val_loss))), 2),
        "seconds": round(train_time, 1),
        "tokens_per_sec": round(args.steps * args.batch * args.block / max(train_time, 1e-6)),
        "checkpoint": ckpt,
    }
    with open(os.path.join(args.out, "scratch_metrics.json"), "w", encoding="utf-8") as f:
        json.dump(metrics, f, ensure_ascii=False, indent=2)
    with open(os.path.join(args.out, "scratch_sample.txt"), "w", encoding="utf-8") as f:
        f.write(sample)

    print(f"[scratch] خسارة التحقق={val_loss:.4f} حيرة={metrics['val_perplexity']} زمن={train_time:.1f}ث", flush=True)
    print("[scratch] عينة:\n" + sample[:300], flush=True)
    print(f"[scratch] تم الحفظ: {ckpt}", flush=True)


if __name__ == "__main__":
    main()
