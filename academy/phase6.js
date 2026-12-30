const written = x => x?.body || x?.code ? `${x.body ? `<p class="text">${esc(x.body)}</p>` : ''}${x.code ? `<pre dir="ltr">${esc(x.code)}</pre>` : ''}` : '';
wrap('lesson', (h, id) => { const l = C.courses.flatMap(lessons).find(l => l.id === id), w = written(l); return !w ? h : l.video ? h.replace('<p id="st">', () => w + '<p id="st">') : h.replace('<button class="btn" data-act="done"', m => w + m); });
wrap('item', (h, id) => { const x = C.library.find(x => x.id === id), w = x?.body ? `<p class="text">${esc(x.body)}</p>` : ''; return h.replace('<button class="btn" data-act="fav"', m => w + m); });
// تدريب ذاتي: يصحح على الجهاز ولا يعد اختباراً رسمياً
wrap('quiz', (h, id) => {
  const q = C.quizzes.find(x => x.id === id); if (!q?.answers || API.submitQuiz) return h;
  const r = S.quiz[id];
  return `<p class="muted">تدريب ذاتي لمراجعة فهمك.</p>${r ? card('نتيجتك', `<p>${r.score}/${r.total} - ${r.passed ? 'ناجح' : 'حاول مرة أخرى'}</p>`) : ''}<form data-practice="${esc(id)}">${q.questions.map((x, i) => card(esc(x.q), x.options.map((o, j) => `<label class="sw">${esc(o)}<input type="radio" name="q${i}" value="${j}" required></label>`).join(''))).join('')}<button class="btn gold">صحح إجاباتي</button></form>`;
});
document.addEventListener('submit', e => {
  const id = e.target.dataset.practice; if (!id) return; e.preventDefault();
  const q = C.quizzes.find(x => x.id === id), a = new FormData(e.target), score = q.answers.filter((v, i) => +a.get('q' + i) === v).length;
  run(async () => { S.quiz[id] = { score, total: q.answers.length, passed: score / q.answers.length >= .6, practice: true }; await API.saveState(S); render(); scrollTo(0, 0); }, 'تم التصحيح');
});

