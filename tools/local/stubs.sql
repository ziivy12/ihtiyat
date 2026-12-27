-- بدائل محلية لما توفره Supabase: الأدوار ومخطط auth وpg_net وpg_cron
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema net; create schema cron; create schema extensions;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (
  id uuid primary key default gen_random_uuid(), email text unique, encrypted_password text, raw_user_meta_data jsonb default '{}',
  last_sign_in_at timestamptz, banned_until timestamptz, created_at timestamptz default now()
);
create table auth.sessions (
  id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade,
  refresh_token text unique, used boolean default false, created_at timestamptz default now()
);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::jsonb->>'sub', '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated, service_role;
create table net.queue (id bigserial primary key, url text, headers jsonb, body jsonb);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
returns bigint language sql security definer as $$ insert into net.queue(url, headers, body) values (url, headers, body) returning id $$;
create table net.changes (id bigserial primary key, tbl text);
create table cron.job (jobname text primary key, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$
  insert into cron.job values (n, s, c) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command;
  select 1::bigint
$$;
