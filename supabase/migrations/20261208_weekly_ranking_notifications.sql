-- Migração v1.9.6: Rastreamento de posições semanais (snapshots) e notificações automáticas de Ranking Semanal
-- Execute no SQL Editor do projeto Supabase para habilitar alertas de subida e ultrapassagem no Ranking Semanal.

-- 1. Permite notificações do tipo 'ranking' sem vínculo obrigatório a um pothole específico
alter table public.user_notifications
  alter column pothole_id drop not null;

create index if not exists idx_user_notifications_recipient_type_created
  on public.user_notifications (recipient_user_id, type, created_at desc);

-- 2. Tabela de snapshots semanais por colaborador
create table if not exists public.weekly_rank_snapshots (
  week_start date not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  last_rank integer not null,
  last_points integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (week_start, user_id)
);

create index if not exists idx_weekly_rank_snapshots_week_rank
  on public.weekly_rank_snapshots (week_start, last_rank asc);

alter table public.weekly_rank_snapshots enable row level security;

drop policy if exists "Snapshots semanais visíveis para usuários autenticados" on public.weekly_rank_snapshots;
create policy "Snapshots semanais visíveis para usuários autenticados"
  on public.weekly_rank_snapshots for select
  to authenticated
  using (true);

-- 3. Função SECURITY DEFINER para recalcular o ranking da semana atual (Seg a Dom, America/Sao_Paulo),
--    disparar notificações de subida/ultrapassagem e atualizar snapshots.
create or replace function public.evaluate_weekly_ranking_notifications(
  p_actor_user_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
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
  rec record;
begin
  v_actor_id := coalesce(p_actor_user_id, auth.uid());
  if v_actor_id is null then
    return;
  end if;

  v_week_start := date_trunc('week', timezone('America/Sao_Paulo', now()))::date;
  v_week_start_ts := (v_week_start::timestamp at time zone 'America/Sao_Paulo');
  v_week_end_ts := ((v_week_start + 7)::timestamp at time zone 'America/Sao_Paulo');

  -- Trava transacional por semana para evitar condições de corrida em inserções simultâneas
  perform pg_advisory_xact_lock(hashtext('weekly_rank_snapshots_' || v_week_start::text));

  select coalesce(nullif(trim(nickname), ''), 'Cidadão')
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

  -- Alerta de subida de posição para o próprio usuário
  if v_actor_new_rank is not null
     and v_actor_prev_rank is not null
     and v_actor_new_rank < v_actor_prev_rank then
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
  end if;

  -- Alerta de ultrapassagem para usuários do Top 10 que caíram de posição
  if v_actor_new_rank is not null then
    for rec in
      select
        s.user_id,
        s.new_rank,
        s.prev_rank
      from _tmp_weekly_standings s
      where s.user_id <> v_actor_id
        and s.prev_rank is not null
        and s.prev_rank <= 10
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
end;
$$;

revoke all on function public.evaluate_weekly_ranking_notifications(uuid) from public, anon;
grant execute on function public.evaluate_weekly_ranking_notifications(uuid) to authenticated;

-- 4. Triggers automáticos ao registrar ocorrência, verificação ou comentário útil
create or replace function public.trg_fn_evaluate_weekly_ranking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parent_created_at timestamptz;
  v_parent_user_id uuid;
begin
  if TG_TABLE_NAME = 'pothole_updates' then
    if NEW.user_id is null then
      return NEW;
    end if;

    if NEW.status = 'open' and coalesce(NEW.thumb_url, NEW.full_url) is not null then
      select created_at
        into v_parent_created_at
        from public.potholes
       where id = NEW.pothole_id;

      if v_parent_created_at is not null
         and abs(extract(epoch from (NEW.created_at - v_parent_created_at))) <= 5 then
        return NEW;
      end if;
    end if;
  elsif TG_TABLE_NAME = 'pothole_comments' then
    if NEW.user_id is null then
      return NEW;
    end if;

    select user_id
      into v_parent_user_id
      from public.potholes
     where id = NEW.pothole_id;

    if v_parent_user_id is null or v_parent_user_id = NEW.user_id then
      return NEW;
    end if;
  elsif TG_TABLE_NAME = 'potholes' then
    if NEW.user_id is null then
      return NEW;
    end if;
  end if;

  begin
    perform public.evaluate_weekly_ranking_notifications(NEW.user_id);
  exception when others then
    -- Falha na notificação de ranking nunca deve bloquear inserções principais
    null;
  end;

  return NEW;
end;
$$;

drop trigger if exists trg_weekly_ranking_on_potholes on public.potholes;
create trigger trg_weekly_ranking_on_potholes
  after insert on public.potholes
  for each row
  execute function public.trg_fn_evaluate_weekly_ranking();

drop trigger if exists trg_weekly_ranking_on_updates on public.pothole_updates;
create trigger trg_weekly_ranking_on_updates
  after insert on public.pothole_updates
  for each row
  execute function public.trg_fn_evaluate_weekly_ranking();

drop trigger if exists trg_weekly_ranking_on_comments on public.pothole_comments;
create trigger trg_weekly_ranking_on_comments
  after insert on public.pothole_comments
  for each row
  execute function public.trg_fn_evaluate_weekly_ranking();

notify pgrst, 'reload schema';
