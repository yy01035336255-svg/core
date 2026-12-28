-- ============================================================
-- مخطط المستأجرين والأدوار — مستر يوسف
-- يتنفّذ مرة واحدة في Supabase (SQL Editor) لما يتظبط المشروع.
-- العزل هنا في قاعدة البيانات نفسها (RLS)، مش في الواجهة بس.
-- ============================================================

-- 1) الأقسام/الفروع: كل صف = مستأجر
create table if not exists public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- 2) الأعضاء: مين ينتمي لأي مستأجر وبأي دور
do $$ begin
  create type public.member_role as enum ('owner', 'franchise');
exception when duplicate_object then null; end $$;

create table if not exists public.tenant_members (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null default 'franchise',
  approved boolean not null default false,   -- مفيش وصول غير بعد موافقة صاحب الحساب
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

-- 3) دالة مساعدة: هل المستخدم الحالي عضو معتمد في المستأجر ده؟
create or replace function public.is_member(target uuid)
returns boolean language sql stable security definer as $$
  select exists (
    select 1 from public.tenant_members m
    where m.tenant_id = target and m.user_id = auth.uid() and m.approved = true
  );
$$;

-- 4) بيانات العمل: كل جدول فيه tenant_id إلزامي
create table if not exists public.records (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  kind text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

create index if not exists records_tenant_idx on public.records (tenant_id, kind);

-- 5) تشغيل RLS وقفل كل حاجة على المعتمدين بس
alter table public.tenants enable row level security;
alter table public.tenant_members enable row level security;
alter table public.records enable row level security;

-- المستأجرين: بتشوف اللي انت عضو معتمد فيه بس
drop policy if exists tenants_read on public.tenants;
create policy tenants_read on public.tenants
  for select using (public.is_member(id));

-- الأعضاء: بتشوف عضويتك، وصاحب المستأجر بيشوف ويدير كل أعضائه
drop policy if exists members_read on public.tenant_members;
create policy members_read on public.tenant_members
  for select using (user_id = auth.uid() or public.is_member(tenant_id));

-- ملاحظة: مينفعش البوليصة تقرا نفس الجدول جوه نفسها (Postgres بيرمي infinite recursion)،
-- فبنستخدم دالة security definer بتتخطى الـRLS.
create or replace function public.is_owner(target uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.tenant_members m
    where m.tenant_id = target and m.user_id = auth.uid()
      and m.role = 'owner' and m.approved = true
  );
$$;

drop policy if exists members_owner_write on public.tenant_members;
create policy members_owner_write on public.tenant_members
  for all using (public.is_owner(tenant_id)) with check (public.is_owner(tenant_id));

-- البيانات: قراءة وكتابة للمعتمدين في نفس المستأجر فقط
drop policy if exists records_member_all on public.records;
create policy records_member_all on public.records
  for all using (public.is_member(tenant_id))
  with check (public.is_member(tenant_id));

-- 5ب) صلاحيات الوصول للجداول (Supabase مابيديهاش تلقائي للجداول المتعملة بـSQL)
grant select, insert, update, delete on public.tenants, public.tenant_members, public.records to authenticated;
grant execute on function public.is_member(uuid), public.is_owner(uuid) to authenticated;

-- 6) أول مستأجر لصاحب الحساب (يتنفّذ بعد ما يعمل حساب)
-- insert into public.tenants (name, owner_id) values ('مستر يوسف', auth.uid());
-- insert into public.tenant_members (tenant_id, user_id, role, approved)
--   select id, auth.uid(), 'owner', true from public.tenants where owner_id = auth.uid();
