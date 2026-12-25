-- daily-digest: الجدول + السر + الـcron
-- شغّله مرة واحدة في SQL Editor. كل حاجة قابلة للإعادة.
--
-- ١) جدول التقرير — RLS على المالك بس، والقراءة بمفتاح الصفحة العام مرفوضة.
-- ٢) السر في Supabase Vault (مش في الكود ولا في الريبو).
-- ٣) pg_cron بينادي الدالة الساعة ١٠ مساءً بتوقيت القاهرة بالسر.
--    مصر بتغيّر التوقيت (UTC+2 شتاء / UTC+3 صيف)، فبنجدول ١٩:٠٠ و٢٠:٠٠ UTC
--    والدالة بتكتب صف واحد لكل يوم (on_conflict) فالنداء التاني بيكتب فوقه.

create table if not exists public.digests (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  body jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.digests enable row level security;
revoke all on public.digests from anon;
grant select, insert, update, delete on public.digests to authenticated;

drop policy if exists digests_owner on public.digests;
create policy digests_owner on public.digests
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

comment on table public.digests is 'daily digest — owner only';

-- السر: جدول مقفول، مفيش سياسات ومفيش صلاحيات لـanon/authenticated.
-- الدالة بتقراه بمفتاح service_role بتاعها، والـcron بيقراه من نفس المكان.
create table if not exists public.runner_secret (value text not null);
alter table public.runner_secret enable row level security;
revoke all on public.runner_secret from anon;
revoke all on public.runner_secret from authenticated;
insert into public.runner_secret (value)
  select encode(gen_random_bytes(24), 'hex')
  where not exists (select 1 from public.runner_secret);

-- الـcron (لو الإضافة متاحة في المشروع)
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('daily-digest-1900') where exists (select 1 from cron.job where jobname = 'daily-digest-1900');
select cron.unschedule('daily-digest-2000') where exists (select 1 from cron.job where jobname = 'daily-digest-2000');

select cron.schedule('daily-digest-1900', '0 19 * * *', $$
  select net.http_post(
    url := 'https://jbmhwoxrvcokvsaerlla.supabase.co/functions/v1/daily-digest',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-runner', (select value from public.runner_secret limit 1)
    ),
    body := '{}'::jsonb
  );
$$);

select cron.schedule('daily-digest-2000', '0 20 * * *', $$
  select net.http_post(
    url := 'https://jbmhwoxrvcokvsaerlla.supabase.co/functions/v1/daily-digest',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-runner', (select value from public.runner_secret limit 1)
    ),
    body := '{}'::jsonb
  );
$$);

-- trigger: يملّي user_id لو الدالة بعتت صف من غير مالك (service_role مالوش auth.uid())
create or replace function public.digests_fill_user() returns trigger language plpgsql as $$
begin
  if new.user_id is null then
    select user_id into new.user_id from public.agent_settings limit 1;
  end if;
  return new;
end $$;

drop trigger if exists digests_fill on public.digests;
create trigger digests_fill before insert on public.digests
for each row execute function public.digests_fill_user();

notify pgrst, 'reload schema';
