-- قناة أوامر تطبيق الوصولية — النسخة ٢
-- السرّ المشترك (agent key) بيتحفظ هنا كـhash بس، والنسخة الأصلية عند الإيجنت.
-- التطبيق بيسجّل نفسه بمعرّف جهاز عشوائي، ومش محتاج أي إدخال من المستخدم.

-- النسخة ١ كانت بتخزّن hash للتوكن. الجداول فاضية، فبنعيد بناءها بالشكل الجديد.
drop table if exists public.a11y_commands cascade;
drop table if exists public.a11y_devices cascade;

create table if not exists public.a11y_devices (
  id uuid primary key default gen_random_uuid(),
  device_id text not null unique,
  label text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);

create table if not exists public.a11y_commands (
  id uuid primary key default gen_random_uuid(),
  device_id text not null,
  kind text not null check (kind in ('open_app','tap','type','back','read_screen')),
  args jsonb not null default '{}'::jsonb,
  requested_by text not null default 'agent',
  state text not null default 'pending' check (state in ('pending','running','done','rejected','error')),
  result text,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  finished_at timestamptz
);

create table if not exists public.a11y_config (
  key text primary key,
  value text not null
);

create index if not exists a11y_commands_pending_idx on public.a11y_commands (device_id, state, created_at);

alter table public.a11y_devices enable row level security;
alter table public.a11y_commands enable row level security;
alter table public.a11y_config enable row level security;
revoke all on public.a11y_devices from anon, authenticated;
revoke all on public.a11y_commands from anon, authenticated;
revoke all on public.a11y_config from anon, authenticated;

insert into public.a11y_config (key, value)
values ('agent_key_hash', '52a38d577a3c49b446e97c094a8ed7c3947f9580a20a1bafd7eee12b3806c598')
on conflict (key) do update set value = excluded.value;

-- دوال قديمة (نسخة التوكن) تتشال
drop function if exists public.a11y_register(text, text);
drop function if exists public.a11y_push(text, text, jsonb, text);
drop function if exists public.a11y_poll(text);
drop function if exists public.a11y_report(text, uuid, text, text);
drop function if exists public.a11y_result(text, uuid);
drop function if exists public.a11y_history(text, int);

create or replace function public.a11y_key_ok(p_key text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select coalesce(p_key, '') <> '' and exists (
    select 1 from public.a11y_config
     where key = 'agent_key_hash'
       and value = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
  );
$$;

-- تسجيل الجهاز: من غير أي سرّ. المعرّف نفسه هو اللي بيحمي الجهاز.
create or replace function public.a11y_register(p_device text, p_label text default 'android')
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_device is null or length(p_device) < 32 or length(p_device) > 80 then
    raise exception 'bad device id';
  end if;
  insert into public.a11y_devices (device_id, label)
    values (p_device, coalesce(nullif(p_label, ''), 'android'))
  on conflict (device_id) do update set last_seen_at = now();
  return true;
end $$;

-- الإيجنت بيكتب أمر — لازم السرّ المشترك.
create or replace function public.a11y_push(p_key text, p_device text, p_kind text, p_args jsonb default '{}'::jsonb, p_by text default 'agent')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid;
begin
  if not public.a11y_key_ok(p_key) then
    raise exception 'unauthorized';
  end if;
  if not exists (select 1 from public.a11y_devices where device_id = p_device) then
    raise exception 'device not registered';
  end if;
  if p_kind not in ('open_app','tap','type','back','read_screen') then
    raise exception 'unknown kind';
  end if;
  insert into public.a11y_commands (device_id, kind, args, requested_by)
    values (p_device, p_kind, coalesce(p_args, '{}'::jsonb), coalesce(nullif(p_by, ''), 'agent'))
    returning id into v_id;
  return v_id;
end $$;

-- التطبيق بيسأل: معرّف الجهاز بس.
create or replace function public.a11y_poll(p_device text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare r public.a11y_commands;
begin
  if p_device is null or length(p_device) < 32 then
    return 'null'::jsonb;
  end if;
  update public.a11y_devices set last_seen_at = now() where device_id = p_device;

  select * into r from public.a11y_commands
   where device_id = p_device and state = 'pending'
   order by created_at asc
   limit 1
   for update skip locked;

  if r.id is null then
    return 'null'::jsonb;
  end if;

  update public.a11y_commands set state = 'running', claimed_at = now() where id = r.id;

  return jsonb_build_object('id', r.id, 'kind', r.kind, 'args', r.args, 'requested_by', r.requested_by);
end $$;

create or replace function public.a11y_report(p_device text, p_id uuid, p_state text, p_result text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_device is null or length(p_device) < 32 then
    return false;
  end if;
  if p_state not in ('done','rejected','error') then
    raise exception 'bad state';
  end if;
  update public.a11y_commands
     set state = p_state, result = left(coalesce(p_result, ''), 4000), finished_at = now()
   where id = p_id and device_id = p_device;
  return found;
end $$;

-- الإيجنت: قائمة الأجهزة
create or replace function public.a11y_devices(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare out jsonb;
begin
  if not public.a11y_key_ok(p_key) then
    raise exception 'unauthorized';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'device_id', d.device_id, 'label', d.label,
      'created_at', d.created_at, 'last_seen_at', d.last_seen_at,
      'pending', (select count(*) from public.a11y_commands c
                   where c.device_id = d.device_id and c.state in ('pending','running'))
    ) order by d.created_at desc), '[]'::jsonb)
    into out from public.a11y_devices d;
  return out;
end $$;

create or replace function public.a11y_result(p_key text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare r public.a11y_commands;
begin
  if not public.a11y_key_ok(p_key) then
    raise exception 'unauthorized';
  end if;
  select * into r from public.a11y_commands where id = p_id;
  if r.id is null then
    return 'null'::jsonb;
  end if;
  return jsonb_build_object(
    'id', r.id, 'device_id', r.device_id, 'kind', r.kind, 'args', r.args,
    'state', r.state, 'result', r.result, 'requested_by', r.requested_by,
    'created_at', r.created_at, 'finished_at', r.finished_at
  );
end $$;

create or replace function public.a11y_history(p_key text, p_device text, p_limit int default 20)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare out jsonb;
begin
  if not public.a11y_key_ok(p_key) then
    raise exception 'unauthorized';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'kind', c.kind, 'args', c.args, 'state', c.state,
      'result', left(coalesce(c.result,''), 300), 'requested_by', c.requested_by,
      'created_at', c.created_at
    ) order by c.created_at desc), '[]'::jsonb)
    into out
    from (select * from public.a11y_commands
           where device_id = p_device
           order by created_at desc
           limit greatest(1, least(coalesce(p_limit, 20), 100))) c;
  return out;
end $$;

grant execute on function public.a11y_register(text, text) to anon;
grant execute on function public.a11y_push(text, text, text, jsonb, text) to anon;
grant execute on function public.a11y_poll(text) to anon;
grant execute on function public.a11y_report(text, uuid, text, text) to anon;
grant execute on function public.a11y_devices(text) to anon;
grant execute on function public.a11y_result(text, uuid) to anon;
grant execute on function public.a11y_history(text, text, int) to anon;

notify pgrst, 'reload schema';
