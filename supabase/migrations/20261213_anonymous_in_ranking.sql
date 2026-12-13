-- Migração: Configuração de privacidade "Exibir como Anônimo no Ranking"
-- Execute no SQL Editor do projeto Supabase.

-- 1. Adiciona coluna de preferência de anonimato no ranking (desativada por padrão)
alter table public.profiles
  add column if not exists anonymous_in_ranking boolean not null default false;

-- 2. Atualiza evaluate_weekly_ranking_notifications para respeitar anonymous_in_ranking
--    ao enviar notificações de ultrapassagem para outros usuários.
create or replace function public.evaluate_weekly_ranking_notifications(
  p_actor_user_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_actor_id uuid;
  v_week_start date;
  v_week_start_ts timestamptz;
  v_week_end_ts timestamptz;
  v_actor_nickname text;
  v_actor_new_rank integer;
  v_actor_new_points integer;
  v_actor_prev_rank integer;
  v_has_rank_up_overtake boolean := false;
  v_sent_count integer := 0;
  rec record;
begin
  v_actor_id := coalesce(p_actor_user_id, auth.uid());
  if v_actor_id is null then
    return jsonb_build_object('evaluated', false, 'reason', 'missing_actor');
  end if;

  v_week_start := date_trunc('week', timezone('America/Sao_Paulo', now()))::date;
  v_week_start_ts := (v_week_start::timestamp at time zone 'America/Sao_Paulo');
  v_week_end_ts := ((v_week_start + 7)::timestamp at time zone 'America/Sao_Paulo');

  -- Trava transacional por semana para evitar condições de corrida em inserções simultâneas
  perform pg_advisory_xact_lock(hashtext('weekly_rank_snapshots_' || v_week_start::text));

  select
    case
      when coalesce(anonymous_in_ranking, false) then 'Anônimo'
      else coalesce(nullif(trim(nickname), ''), 'Cidadão')
    end
    into v_actor_nickname
    from public.profiles
   where id = v_actor_id;

  v_actor_nickname := coalesce(v_actor_nickname, 'Cidadão');

  create temporary table if not exists _tmp_weekly_standings (
    user_id uuid primary key,
    total_points integer not null,
    reports_count integer not null,
    earliest_ts timestamptz not null,
    new_rank integer not null,
    prev_rank integer
  ) on commit drop;

  truncate table _tmp_weekly_standings;

  insert into _tmp_weekly_standings (
    user_id,
    total_points,
    reports_count,
    earliest_ts,
    new_rank,
    prev_rank
  )
  with raw_activities as (
    select
      p.user_id,
      3 as pts,
      1 as is_report,
      p.created_at as activity_ts,
      case when p.is_anonymous then null else p.author_nickname end as raw_nick
    from public.potholes p
    where p.user_id is not null
      and p.created_at >= v_week_start_ts
      and p.created_at < v_week_end_ts

    union all

    select
      u.user_id,
      2 as pts,
      0 as is_report,
      u.created_at as activity_ts,
      case when u.is_anonymous then null else u.author_nickname end as raw_nick
    from public.pothole_updates u
    left join public.potholes p on p.id = u.pothole_id
    where u.user_id is not null
      and u.created_at >= v_week_start_ts
      and u.created_at < v_week_end_ts
      and not (
        u.status = 'open'
        and coalesce(u.thumb_url, u.full_url) is not null
        and p.created_at is not null
        and abs(extract(epoch from (u.created_at - p.created_at))) <= 5
      )

    union all

    select
      c.user_id,
      1 as pts,
      0 as is_report,
      c.created_at as activity_ts,
      c.author_nickname as raw_nick
    from public.pothole_comments c
    join public.potholes p on p.id = c.pothole_id
    where c.user_id is not null
      and p.user_id is not null
      and c.user_id <> p.user_id
      and c.created_at >= v_week_start_ts
      and c.created_at < v_week_end_ts
  ),
  aggregated as (
    select
      a.user_id,
      sum(a.pts)::integer as total_points,
      sum(a.is_report)::integer as reports_count,
      min(a.activity_ts) as earliest_ts,
      coalesce(
        nullif(trim(pr.nickname), ''),
        max(nullif(trim(a.raw_nick), '')),
        'Cidadão'
      ) as display_nick
    from raw_activities a
    left join public.profiles pr on pr.id = a.user_id
    group by a.user_id, pr.nickname
  ),
  ranked as (
    select
      ag.user_id,
      ag.total_points,
      ag.reports_count,
      ag.earliest_ts,
      row_number() over (
        order by ag.total_points desc, ag.reports_count desc, ag.earliest_ts asc
      )::integer as new_rank
    from aggregated ag
    where ag.total_points > 0
      and lower(trim(ag.display_nick)) not in (
        'demonstracao',
        'demonstração',
        'modo demonstracao',
        'modo demonstração',
        'demo',
        'visitante',
        'guest'
      )
  )
  select
    rk.user_id,
    rk.total_points,
    rk.reports_count,
    rk.earliest_ts,
    rk.new_rank,
    snap.last_rank as prev_rank
  from ranked rk
  left join public.weekly_rank_snapshots snap
    on snap.week_start = v_week_start
   and snap.user_id = rk.user_id;

  select s.new_rank, s.total_points, s.prev_rank
    into v_actor_new_rank, v_actor_new_points, v_actor_prev_rank
    from _tmp_weekly_standings s
   where s.user_id = v_actor_id;

  if v_actor_new_rank is not null then
    select exists (
      select 1
        from _tmp_weekly_standings s
       where s.user_id <> v_actor_id
         and s.prev_rank is not null
         and s.new_rank > s.prev_rank
         and v_actor_new_rank < s.new_rank
    )
      into v_has_rank_up_overtake;

    -- Notificação de subida de posição para o usuário ativo
    if (v_actor_prev_rank is not null and v_actor_new_rank < v_actor_prev_rank)
       or (v_actor_prev_rank is null and v_has_rank_up_overtake) then
      insert into public.user_notifications (
        recipient_user_id,
        actor_user_id,
        pothole_id,
        pothole_update_id,
        type,
        title,
        body,
        is_read,
        review_decision
      ) values (
        v_actor_id,
        v_actor_id,
        null,
        null,
        'ranking',
        'Você subiu no Ranking Semanal!',
        'Você subiu para o #' || v_actor_new_rank || 'º lugar no Ranking Semanal (' || v_actor_new_points || ' pts)!',
        false,
        null
      );
      v_sent_count := v_sent_count + 1;
    end if;

    -- Notificação de ultrapassagem para todos os colaboradores superados
    for rec in
      select
        s.user_id,
        s.new_rank,
        s.prev_rank
      from _tmp_weekly_standings s
      where s.user_id <> v_actor_id
        and s.prev_rank is not null
        and s.new_rank > s.prev_rank
        and v_actor_new_rank < s.new_rank
        and (v_actor_prev_rank is null or v_actor_prev_rank >= s.prev_rank)
    loop
      if not exists (
        select 1
          from public.user_notifications n
         where n.recipient_user_id = rec.user_id
           and n.actor_user_id = v_actor_id
           and n.type = 'ranking'
           and n.created_at >= now() - interval '2 hours'
      ) then
        insert into public.user_notifications (
          recipient_user_id,
          actor_user_id,
          pothole_id,
          pothole_update_id,
          type,
          title,
          body,
          is_read,
          review_decision
        ) values (
          rec.user_id,
          v_actor_id,
          null,
          null,
          'ranking',
          'Movimentação no Ranking Semanal',
          v_actor_nickname || ' ultrapassou você e assumiu o #' || v_actor_new_rank || 'º lugar no Ranking Semanal.',
          false,
          null
        );
        v_sent_count := v_sent_count + 1;
      end if;
    end loop;
  end if;

  -- Atualiza snapshots semanais com as posições atuais
  insert into public.weekly_rank_snapshots (
    week_start,
    user_id,
    last_rank,
    last_points,
    updated_at
  )
  select
    v_week_start,
    s.user_id,
    s.new_rank,
    s.total_points,
    now()
  from _tmp_weekly_standings s
  on conflict (week_start, user_id) do update
    set last_rank = excluded.last_rank,
        last_points = excluded.last_points,
        updated_at = excluded.updated_at;

  return jsonb_build_object(
    'evaluated', true,
    'actor_rank', v_actor_new_rank,
    'actor_prev_rank', v_actor_prev_rank,
    'notifications_sent', v_sent_count
  );
end;
$$;

revoke all on function public.evaluate_weekly_ranking_notifications(uuid) from public, anon;
grant execute on function public.evaluate_weekly_ranking_notifications(uuid) to authenticated;

notify pgrst, 'reload schema';
