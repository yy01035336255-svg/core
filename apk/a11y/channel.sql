-- قناة أوامر تطبيق الوصولية (com.youssef.a11y)
-- كل الوصول عبر دوال RPC. مفيش وصول مباشر للجداول من العميل.

create table if not exists public.a11y_devices (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  label text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);

create table if not exists public.a11y_commands (
  id uuid primary key default gen_random_uuid(),
  device_hash text not null,
  kind text not null check (kind in ('open_app','tap','type','back','read_screen')),
  args jsonb not null default '{}'::jsonb,
  requested_by text not null default 'agent',
  state text not null default 'pending' check (state in ('pending','running','done','rejected','error')),
  result text,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  finished_at timestamptz
);

create index if not exists a11y_commands_pending_idx
  on public.a11y_commands (device_hash, state, created_at);

alter table public.a11y_devices enable row level security;
alter table public.a11y_commands enable row level security;
revoke all on public.a11y_devices from anon, authenticated;
revoke all on public.a11y_commands from anon, authenticated;

create or replace function public.a11y_register(p_token text, p_label text default 'android')
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare h text;
begin
  if p_token is null or length(p_token) < 20 then
    raise exception 'bad token';
  end if;
  h := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  insert into public.a11y_devices (token_hash, label)
    values (h, coalesce(nullif(p_label, ''), 'android'))
  on conflict (token_hash) do update set last_seen_at = now();
  return true;
end $$;

create or replace function public.a11y_push(p_token text, p_kind text, p_args jsonb default '{}'::jsonb, p_by text default 'agent')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  h text;
  v_id uuid;
begin
  if p_token is null or length(p_token) < 20 then
    raise exception 'bad token';
  end if;
  h := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  if not exists (select 1 from public.a11y_devices where token_hash = h) then
    raise exception 'device not registered';
  end if;
  if p_kind not in ('open_app','tap','type','back','read_screen') then
    raise exception 'unknown kind';
  end if;
  insert into public.a11y_commands (device_hash, kind, args, requested_by)
    values (h, p_kind, coalesce(p_args, '{}'::jsonb), coalesce(nullif(p_by, ''), 'agent'))
    returning id into v_id;
  return v_id;
end $$;

create or replace function public.a11y_poll(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  h text;
  r public.a11y_commands;
begin
  if p_token is null or length(p_token) < 20 then
    return 'null'::jsonb;
  end if;
  h := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  update public.a11y_devices set last_seen_at = now() where token_hash = h;

  select * into r
    from public.a11y_commands
   where device_hash = h and state = 'pending'
   order by created_at asc
   limit 1
   for update skip locked;

  if r.id is null then
    return 'null'::jsonb;
  end if;

  update public.a11y_commands
     set state = 'running', claimed_at = now()
   where id = r.id;

  return jsonb_build_object(
    'id', r.id,
    'kind', r.kind,
    'args', r.args,
    'requested_by', r.requested_by
  );
end $$;

create or replace function public.a11y_report(p_token text, p_id uuid, p_state text, p_result text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare h text;
begin
  if p_token is null or length(p_token) < 20 then
    return false;
  end if;
  if p_state not in ('done','rejected','error') then
    raise exception 'bad state';
  end if;
  h := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  update public.a11y_commands
     set state = p_state,
         result = left(coalesce(p_result, ''), 4000),
         finished_at = now()
   where id = p_id and device_hash = h;
  return found;
end $$;

grant execute on function public.a11y_register(text, text) to anon;
grant execute on function public.a11y_push(text, text, jsonb, text) to anon;
grant execute on function public.a11y_poll(text) to anon;
grant execute on function public.a11y_report(text, uuid, text, text) to anon;

create or replace function public.a11y_result(p_token text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  h text;
  r public.a11y_commands;
begin
  if p_token is null or length(p_token) < 20 then
    return 'null'::jsonb;
  end if;
  h := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  select * into r from public.a11y_commands where id = p_id and device_hash = h;
  if r.id is null then
    return 'null'::jsonb;
  end if;
  return jsonb_build_object(
    'id', r.id,
    'kind', r.kind,
    'args', r.args,
    'state', r.state,
    'result', r.result,
    'requested_by', r.requested_by,
    'created_at', r.created_at,
    'finished_at', r.finished_at
  );
end $$;

create or replace function public.a11y_history(p_token text, p_limit int default 20)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  h text;
  out jsonb;
begin
  if p_token is null or length(p_token) < 20 then
    return '[]'::jsonb;
  end if;
  h := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'kind', c.kind, 'args', c.args, 'state', c.state,
      'result', left(coalesce(c.result,''), 300), 'requested_by', c.requested_by,
      'created_at', c.created_at
    ) order by c.created_at desc), '[]'::jsonb)
    into out
    from (select * from public.a11y_commands
           where device_hash = h
           order by created_at desc
           limit greatest(1, least(coalesce(p_limit, 20), 100))) c;
  return out;
end $$;

grant execute on function public.a11y_result(text, uuid) to anon;
grant execute on function public.a11y_history(text, int) to anon;

notify pgrst, 'reload schema';
