"""The one place every project asks for a model.

Ask for a task type, get an answer back:

    from router import ask
    text = ask("اشرحلي الفرق بين ...", task="analysis")

Task types and their models live in MODELS below. Change a model id there once
and every project that uses this router follows.

Keys come from the environment only. Nothing is stored in this repo:
    OPENROUTER_API_KEY   covers every model (the primary path)
    DEEPSEEK_API_KEY     optional, calls DeepSeek directly when present
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
DEEPSEEK_URL = "https://api.deepseek.com/chat/completions"

def _env(name: str, default: str) -> str:
    """Read an override from the environment; an empty value means "use the default"."""
    return os.environ.get(name, "").strip() or default


# task -> OpenRouter model id.
# Every one of them can be overridden with an env var, no code change needed:
# MODEL_SMALL, MODEL_UI, MODEL_ANALYSIS, MODEL_DEFAULT
MODELS = {
    "small": _env("MODEL_SMALL", "deepseek/deepseek-chat"),
    "ui": _env("MODEL_UI", "anthropic/claude-sonnet-4.5"),
    "analysis": _env("MODEL_ANALYSIS", "moonshotai/kimi-k3.1-pro"),
    "default": _env("MODEL_DEFAULT", "anthropic/claude-sonnet-4.5"),
}

# What each task type is for:
#   small     cheap, short work: summaries, renames, small snippets, quick questions
#   ui        interfaces and front-end code: layout, components, styling
#   analysis  long reading and thinking: reviews, comparisons, plans, research
#   default   anything that does not say

DEEPSEEK_MODEL = _env("DEEPSEEK_MODEL", "deepseek-chat")

DEFAULT_SYSTEM = (
    "أنت مساعد برمجي دقيق. رد بالعربي الواضح، وبكود كامل جاهز للتشغيل لما الكود مطلوب."
)

MISSING_KEY = (
    "مفيش مفتاح لسه، فمش قادر أشتغل.\n\n"
    "ضيف `OPENROUTER_API_KEY` من: Settings ← Secrets and variables ← Actions ← "
    "New repository secret.\n"
    "ولو عايز DeepSeek مباشرة كمان، ضيف `DEEPSEEK_API_KEY` (اختياري).\n\n"
    "أول ما المفتاح يتحفظ، ابعت الأمر تاني هنا وهنفذه على طول."
)

ALIASES = {
    "code": "ui",
    "frontend": "ui",
    "front-end": "ui",
    "interface": "ui",
    "design": "ui",
    "cheap": "small",
    "fast": "small",
    "quick": "small",
    "tiny": "small",
    "analyze": "analysis",
    "analyse": "analysis",
    "research": "analysis",
    "review": "analysis",
    "thinking": "analysis",
}


class MissingKey(RuntimeError):
    """No usable API key in the environment."""


class ModelError(RuntimeError):
    """The provider answered with an error, or with something unexpected."""


def normalize_task(task: str) -> str:
    """Map whatever the caller typed onto a real task type."""
    name = (task or "").strip().lower()
    name = ALIASES.get(name, name)
    return name if name in MODELS else "default"


def _post(url: str, payload: dict, headers: dict, provider: str, model: str, timeout: int = 180) -> str:
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={"Content-Type": "application/json", **headers},
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            data = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")[:700]
        raise ModelError(
            f"{provider} رفض الطلب ({error.code}) للموديل {model}: {detail}"
        ) from None
    except urllib.error.URLError as error:
        raise ModelError(f"مش قادر أوصل لـ {provider}: {error.reason}") from None
    try:
        return data["choices"][0]["message"]["content"].strip()
    except (KeyError, IndexError, TypeError, AttributeError):
        raise ModelError(f"{provider} رد بشكل غير متوقع: {json.dumps(data)[:700]}") from None


def ask(prompt: str, task: str = "default", system: str = DEFAULT_SYSTEM,
        max_tokens: int = 2000, temperature: float = 0.2,
        history: list[dict] | None = None) -> str:
    """Send `prompt` to the model that fits `task` and return the answer text.

    `history` is an optional earlier conversation, oldest first, as
    [{"role": "user" | "assistant", "content": "..."}]. It is sent before the
    new prompt so the model remembers what was already said.
    """
    if not isinstance(prompt, str) or not prompt.strip():
        raise ValueError("prompt is empty")

    task = normalize_task(task)
    model = MODELS[task]
    messages = [{"role": "system", "content": system}]
    if history:
        messages.extend(
            {"role": item["role"], "content": item["content"]}
            for item in history
            if item.get("role") in ("user", "assistant") and item.get("content")
        )
    messages.append({"role": "user", "content": prompt})

    openrouter_key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    deepseek_key = os.environ.get("DEEPSEEK_API_KEY", "").strip()

    if openrouter_key:
        return _post(
            OPENROUTER_URL,
            {
                "model": model,
                "messages": messages,
                "max_tokens": max_tokens,
                "temperature": temperature,
            },
            {
                "Authorization": f"Bearer {openrouter_key}",
                "HTTP-Referer": "https://github.com/yy01035336255-svg/core",
                "X-Title": "core-router",
            },
            provider="OpenRouter",
            model=model,
        )

    if deepseek_key:
        answer = _post(
            DEEPSEEK_URL,
            {
                "model": DEEPSEEK_MODEL,
                "messages": messages,
                "max_tokens": max_tokens,
                "temperature": temperature,
            },
            {"Authorization": f"Bearer {deepseek_key}"},
            provider="DeepSeek",
            model=DEEPSEEK_MODEL,
        )
        if task not in ("small", "default"):
            answer += (
                "\n\n---\n_اتنفذ على DeepSeek مباشرة. ضيف `OPENROUTER_API_KEY` "
                f"عشان أوصل لـ `{model}`._"
            )
        return answer

    raise MissingKey(MISSING_KEY)


def main(argv) -> int:
    args = argv[1:]
    task = "default"
    if args and args[0].startswith("--task="):
        task = args.pop(0).split("=", 1)[1]
    prompt = " ".join(args).strip()
    if not prompt:
        print(__doc__)
        print("task types and models:")
        print(json.dumps(MODELS, indent=2, ensure_ascii=False))
        return 0
    try:
        print(ask(prompt, task=task))
        return 0
    except MissingKey as error:
        print(str(error), file=sys.stderr)
        return 2
    except ModelError as error:
        print(str(error), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
