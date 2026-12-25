-- طابور طلبات العملاء + سجل التنفيذ (RLS: صفر صلاحيات لـanon)
create table if not exists public.client_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'queued'
    check (status in ('queued','running','done','failed','rejected','built_not_published')),
  payload jsonb not null,
  result_url text,
  note text
);
alter table public.client_requests enable row level security;
drop policy if exists "own requests select" on public.client_requests;
create policy "own requests select" on public.client_requests for select to authenticated using (auth.uid() = user_id);
drop policy if exists "own requests insert" on public.client_requests;
create policy "own requests insert" on public.client_requests for insert to authenticated with check (auth.uid() = user_id);
revoke all on public.client_requests from anon;
revoke update, delete on public.client_requests from authenticated;

create table if not exists public.client_runs (
  id uuid primary key default gen_random_uuid(),
  request_id uuid references public.client_requests(id) on delete cascade,
  slug text, status text, step text, note text, result_url text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
alter table public.client_runs enable row level security;
drop policy if exists "own runs select" on public.client_runs;
create policy "own runs select" on public.client_runs for select to authenticated using (
  exists (select 1 from public.client_requests r where r.id = client_runs.request_id and r.user_id = auth.uid())
);
revoke all on public.client_runs from anon;
revoke insert, update, delete on public.client_runs from authenticated;
