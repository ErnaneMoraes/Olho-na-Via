-- Logs remotos de autenticação, cadastro e erros do aplicativo (LGPD-safe)
create table if not exists public.app_telemetry_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  category text not null,
  severity text not null default 'info',
  event_code text not null,
  message text not null,
  user_id uuid null,
  masked_email text null,
  platform text not null default 'unknown',
  app_version text null,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists idx_app_telemetry_logs_created
  on public.app_telemetry_logs (created_at desc);

create index if not exists idx_app_telemetry_logs_category_created
  on public.app_telemetry_logs (category, created_at desc);

alter table public.app_telemetry_logs enable row level security;

drop policy if exists "Admins podem visualizar logs de telemetria" on public.app_telemetry_logs;
create policy "Admins podem visualizar logs de telemetria"
  on public.app_telemetry_logs for select
  to authenticated
  using (public.is_app_admin());

create or replace function public.log_app_telemetry(
  p_category text,
  p_severity text default 'info',
  p_event_code text default 'EVENT',
  p_message text default '',
  p_user_id uuid default null,
  p_masked_email text default null,
  p_platform text default 'unknown',
  p_app_version text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_category text := left(coalesce(nullif(trim(p_category), ''), 'app_err'), 32);
  v_severity text := case
    when lower(coalesce(p_severity, '')) in ('info', 'warning', 'error') then lower(p_severity)
    else 'info'
  end;
  v_event_code text := left(coalesce(nullif(trim(p_event_code), ''), 'EVENT'), 64);
  v_message text := left(coalesce(trim(p_message), ''), 240);
  v_masked_email text := nullif(left(coalesce(trim(p_masked_email), ''), 120), '');
  v_platform text := left(coalesce(nullif(trim(p_platform), ''), 'unknown'), 32);
  v_app_version text := nullif(left(coalesce(trim(p_app_version), ''), 32), '');
  v_uid uuid := coalesce(auth.uid(), p_user_id);
begin
  if v_category not in ('auth_ok', 'auth_fail', 'signup_err', 'upload_err', 'gps_err', 'camera_err', 'app_err') then
    v_category := 'app_err';
  end if;

  insert into public.app_telemetry_logs (
    category,
    severity,
    event_code,
    message,
    user_id,
    masked_email,
    platform,
    app_version,
    metadata
  ) values (
    v_category,
    v_severity,
    v_event_code,
    v_message,
    v_uid,
    v_masked_email,
    v_platform,
    v_app_version,
    coalesce(p_metadata, '{}'::jsonb)
  );
end;
$$;

revoke all on function public.log_app_telemetry(text, text, text, text, uuid, text, text, text, jsonb) from public;
grant execute on function public.log_app_telemetry(text, text, text, text, uuid, text, text, text, jsonb) to anon, authenticated;
