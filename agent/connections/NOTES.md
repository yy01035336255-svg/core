# ملاحظات صفحة دخول المنصات (المرحلة ٥)

## فين الأسرار دلوقتي

- **المصدر الحقيقي:** جدول `settings` في سوبابيز — صف لكل مستخدم (`user_id`) محمي بـRLS،
  والمفاتيح جوه `data.keys` (مفاتيح المزوّدين + `github` + `model_key`).
- **المتصفح:** الذاكرة بس للتاب الحالي. `store` في `assets/app.js` بيمنع تخزين أي مفتاح
  (`core.key.*` · `core.prov.key.*` · `path.gh.*` · `core.gh.*`) في `localStorage`،
  وأي نسخة قديمة بتتنقل للذاكرة وتتمسح أول قراءة.
- **جسر مؤقت:** `assets/path.js` بيلفّ `Storage.prototype.getItem` عشان أي كود قديم لسه
  بيقرا `path.gh.token` من التخزين المحلي ياخده من الذاكرة. **ده حل مؤقت**؛ اللي يعدّل
  بعد كده يخلّي القارئ يستخدم `window.YC.ghToken.get()` ويمسح الجسر.
- **`agent_secret`:** مقفول للكتابة (403 للمستخدم ولحساب الإيجنت). مش مستخدم دلوقتي.
  صفحة `agent/live` بتحفظ مفتاح الموديل في `settings.data.keys.model_key`.

## خطوة مستقبلية (لو احتجنا `agent_secret`)

محتاجة policy تتعمل من داشبورد سوبابيز أو service key — مش من المتصفح:

```sql
alter table public.agent_secret enable row level security;

create policy "agent writes secrets" on public.agent_secret
  for insert to authenticated
  with check ((auth.jwt() ->> 'email') = 'agent@core-agent.local');

create policy "agent updates secrets" on public.agent_secret
  for update to authenticated
  using ((auth.jwt() ->> 'email') = 'agent@core-agent.local')
  with check ((auth.jwt() ->> 'email') = 'agent@core-agent.local');

create policy "owner reads secrets" on public.agent_secret
  for select to authenticated
  using ((auth.jwt() ->> 'email') = 'yy01035336255@gmail.com');
```

ولو عايزين الإيجنت يقرا مفتاح الموديل من `settings` بدل `agent_secret`:

```sql
create policy "agent reads owner settings" on public.settings
  for select to authenticated
  using ((auth.jwt() ->> 'email') = 'agent@core-agent.local');
```

## قرار (٢٧/١٢ ٠١:٢٥)
مفيش SQL هيتعمل دلوقتي. الباقي على `settings` لأنه شغال ومتأكد منه لايف.
