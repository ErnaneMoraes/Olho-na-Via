-- Gamificação, tags de problema/gravidade e confirmação rápida (1 toque)

alter table public.potholes
  add column if not exists problem_type text not null default 'pothole';

alter table public.potholes
  add column if not exists severity text not null default 'medium';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'potholes_problem_type_check'
      and conrelid = 'public.potholes'::regclass
  ) then
    alter table public.potholes
      add constraint potholes_problem_type_check
      check (problem_type in ('pothole', 'flooding', 'signage', 'uneven', 'sidewalk'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'potholes_severity_check'
      and conrelid = 'public.potholes'::regclass
  ) then
    alter table public.potholes
      add constraint potholes_severity_check
      check (severity in ('low', 'medium', 'high'));
  end if;
end
$$;

create or replace function public.confirm_pothole_still_open(
  p_pothole_id uuid,
  p_is_anonymous boolean default false,
  p_author_nickname text default 'Cidadão'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_pothole record;
  v_recent_exists boolean := false;
  v_update_id uuid;
  v_new_confirmations integer;
  v_nickname text;
begin
  if v_user_id is null then
    raise exception 'Usuário não autenticado.';
  end if;

  select id, status, confirmations, user_id, created_at
  into v_pothole
  from public.potholes
  where id = p_pothole_id;

  if not found then
    raise exception 'Relato não encontrado.';
  end if;

  if v_pothole.status = 'fixed' then
    raise exception 'Este problema já consta como resolvido.';
  end if;

  if v_pothole.user_id = v_user_id and v_pothole.created_at > now() - interval '24 hours' then
    raise exception 'Você já atualizou este relato nas últimas 24h.';
  end if;

  select exists (
    select 1
    from public.pothole_updates
    where pothole_id = p_pothole_id
      and user_id = v_user_id
      and created_at > now() - interval '24 hours'
  )
  into v_recent_exists;

  if v_recent_exists then
    raise exception 'Você já confirmou ou atualizou este relato nas últimas 24h.';
  end if;

  v_nickname := case
    when coalesce(p_is_anonymous, false) then 'Usuário Anônimo'
    else coalesce(nullif(trim(p_author_nickname), ''), 'Cidadão')
  end;

  insert into public.pothole_updates (
    pothole_id,
    user_id,
    author_nickname,
    is_anonymous,
    status,
    note,
    thumb_url,
    full_url
  )
  values (
    p_pothole_id,
    v_user_id,
    v_nickname,
    coalesce(p_is_anonymous, false),
    'open',
    'Confirmação rápida: problema ainda presente na via.',
    null,
    null
  )
  returning id into v_update_id;

  update public.potholes
  set confirmations = coalesce(confirmations, 1) + 1
  where id = p_pothole_id
  returning confirmations into v_new_confirmations;

  return jsonb_build_object(
    'update_id', v_update_id,
    'confirmations', v_new_confirmations,
    'created_at', now()
  );
end;
$$;

revoke all on function public.confirm_pothole_still_open(uuid, boolean, text) from public;
grant execute on function public.confirm_pothole_still_open(uuid, boolean, text) to authenticated;

create or replace function public.get_user_gamification_stats(
  p_user_id uuid default auth.uid()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target_user uuid := coalesce(p_user_id, auth.uid());
  v_total_reports integer := 0;
  v_fixed_reports integer := 0;
  v_night_reports integer := 0;
  v_distinct_streets integer := 0;
  v_total_views integer := 0;
  v_total_verifications integer := 0;
  v_total_comments integer := 0;
  v_lifetime_points integer := 0;
  v_activity_dates jsonb := '[]'::jsonb;
begin
  if v_target_user is null then
    return jsonb_build_object(
      'total_reports', 0,
      'fixed_reports', 0,
      'night_reports', 0,
      'distinct_streets', 0,
      'total_views', 0,
      'total_verifications', 0,
      'total_comments', 0,
      'lifetime_points', 0,
      'activity_dates', '[]'::jsonb
    );
  end if;

  select
    count(*)::int,
    count(*) filter (where status = 'fixed')::int,
    count(*) filter (
      where extract(hour from (created_at at time zone 'America/Sao_Paulo')) >= 20
         or extract(hour from (created_at at time zone 'America/Sao_Paulo')) < 5
    )::int,
    count(distinct nullif(lower(trim(street_address)), ''))::int,
    coalesce(sum(coalesce(view_count, 0)), 0)::int
  into
    v_total_reports,
    v_fixed_reports,
    v_night_reports,
    v_distinct_streets,
    v_total_views
  from public.potholes
  where user_id = v_target_user
    and created_at >= '2026-12-14T09:58:00Z'::timestamptz;

  select count(*)::int
  into v_total_verifications
  from public.pothole_updates
  where user_id = v_target_user
    and created_at >= '2026-12-14T09:58:00Z'::timestamptz;

  select count(*)::int
  into v_total_comments
  from public.pothole_comments
  where user_id = v_target_user
    and created_at >= '2026-12-14T09:58:00Z'::timestamptz;

  v_lifetime_points := (v_total_reports * 3) + (v_total_verifications * 2) + v_total_comments;

  select coalesce(jsonb_agg(day_str order by day_str desc), '[]'::jsonb)
  into v_activity_dates
  from (
    select to_char(created_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') as day_str
    from public.potholes
    where user_id = v_target_user
      and created_at >= '2026-12-14T09:58:00Z'::timestamptz
    union
    select to_char(created_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') as day_str
    from public.pothole_updates
    where user_id = v_target_user
      and created_at >= '2026-12-14T09:58:00Z'::timestamptz
    union
    select to_char(created_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') as day_str
    from public.pothole_comments
    where user_id = v_target_user
      and created_at >= '2026-12-14T09:58:00Z'::timestamptz
  ) days;

  return jsonb_build_object(
    'total_reports', v_total_reports,
    'fixed_reports', v_fixed_reports,
    'night_reports', v_night_reports,
    'distinct_streets', v_distinct_streets,
    'total_views', v_total_views,
    'total_verifications', v_total_verifications,
    'total_comments', v_total_comments,
    'lifetime_points', v_lifetime_points,
    'activity_dates', v_activity_dates
  );
end;
$$;

revoke all on function public.get_user_gamification_stats(uuid) from public;
grant execute on function public.get_user_gamification_stats(uuid) to authenticated;
