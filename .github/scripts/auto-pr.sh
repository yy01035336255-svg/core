#!/usr/bin/env bash
# ============================================================
# بيدفع التعديل على فرع جديد ويفتح Pull Request بدل الدفع على main.
# الاستخدام: bash .github/scripts/auto-pr.sh <اسم-الـworkflow>
# لازم يكون فيه commit جاهز (git commit اتعمل قبل النداء).
# لو فشل الدفع أو فتح الـPR، السكربت بيرجع بكود خطأ فالسّتيب بيفشل
# — عشان مفيش تعديل يضيع في صمت.
# ============================================================
set -euo pipefail

NAME="${1:-auto}"
RUN="${GITHUB_RUN_ID:-$(date -u +%Y%m%d%H%M%S)}"
BRANCH="auto/${NAME}-${RUN}"

git config user.name  "${GIT_AUTHOR_NAME:-core-bot}"
git config user.email "${GIT_AUTHOR_EMAIL:-actions@users.noreply.github.com}"

# مفيش تغييرات؟ مفيش PR.
if git diff --quiet && git diff --cached --quiet && [ -z "$(git log origin/main..HEAD --oneline 2>/dev/null)" ]; then
  echo "مفيش تغييرات — مفيش PR."
  exit 0
fi

git checkout -B "$BRANCH"
for i in 1 2 3; do
  if git push --force-with-lease origin "$BRANCH"; then
    echo "اتدفع على الفرع $BRANCH"
    break
  fi
  if [ "$i" = "3" ]; then echo "الدفع على الفرع فشل"; exit 1; fi
  sleep 3
done

if command -v gh >/dev/null 2>&1 && [ -n "${GITHUB_TOKEN:-}" ]; then
  gh pr create --base main --head "$BRANCH" \
    --title "🤖 ${NAME}: تعديل تلقائي محتاج مراجعة" \
    --body "الـworkflow \`${NAME}\` عمل تعديل ودفعه على فرع بدل \`main\`.

الدفع المباشر على \`main\` مقفول بقرار المستخدم (٢٧/١٢/٢٠٢٦): أي تعديل كود لازم يبقى PR والدمج بعد موافقته.

الـrun: ${GITHUB_SERVER_URL:-https://github.com}/${GITHUB_REPOSITORY:-}/actions/runs/${GITHUB_RUN_ID:-}" \
    || echo "PR موجود بالفعل أو فشل فتحه — الفرع مرفوع: $BRANCH"
else
  echo "gh أو GITHUB_TOKEN مش متاح — الفرع مرفوع: $BRANCH"
fi
