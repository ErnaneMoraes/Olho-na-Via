-- Migração v1.9.12: Notificações cruzadas de Ranking (SECURITY DEFINER + seed inicial),
-- notificações de teste administrativas e troca obrigatória de senha no próximo login.
-- Execute no SQL Editor do projeto Supabase antes de testar a v1.9.12.

-- 0. Sincroniza public.is_app_admin() delegando para public.is_admin() / public.is_admin(uuid)
--    com fallback seguro para public.app_admins (evitando recursão circular).
create or replace function public.is_app_admin()
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_result boolean := false;
begin
  if auth.uid() is null then
    return false;
  end if;

  if exists (
    select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'is_admin'
       and p.pronargs = 1
  ) then
    execute 'select coalesce(public.is_admin($1), false)'
       into v_result
      using auth.uid();
    return coalesce(v_result, false);
  end if;

  if exists (
    select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'is_admin'
       and p.pronargs = 0
       and p.prosrc not ilike '%is_app_admin%'
  ) then
    execute 'select coalesce(public.is_admin(), false)'
       into v_result;
    return coalesce(v_result, false);
  end if;

  if to_regclass('public.app_admins') is not null then
    execute 'select exists (select 1 from public.app_admins where user_id = $1)'
       into v_result
      using auth.uid();
    return coalesce(v_result, false);
  end if;

  return false;
end;
$$;

revoke all on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated;

-- 1. Garante coluna pothole_id anulável em user_notifications e tabela weekly_rank_snapshots
alter table public.user_notifications
  alter column pothole_id drop not null;

create index if not exists idx_user_notifications_recipient_type_created
  on public.user_notifications (recipient_user_id, type, created_at desc);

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

-- 2. Função SECURITY DEFINER corrigida para avaliar subidas/ultrapassagens no Ranking Semanal
--    (retornando resumo JSON e garantindo inserção em user_notifications mesmo entre usuários distintos)
drop function if exists public.evaluate_weekly_ranking_notifications(uuid);

create or replace function public.evaluate_weekly_ranking_notifications(
  p_actor_user_id uuid default null
)
returns jsonb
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

-- 3. Recria triggers automáticos nos eventos de pontuação semanal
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

-- 4. Seed inicial dos snapshots da semana atual (garante linha de base para alertas futuros)
do $$
declare
  v_week_start date := date_trunc('week', timezone('America/Sao_Paulo', now()))::date;
  v_week_start_ts timestamptz := (v_week_start::timestamp at time zone 'America/Sao_Paulo');
  v_week_end_ts timestamptz := ((v_week_start + 7)::timestamp at time zone 'America/Sao_Paulo');
begin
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
      row_number() over (
        order by ag.total_points desc, ag.reports_count desc, ag.earliest_ts asc
      )::integer as current_rank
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
  insert into public.weekly_rank_snapshots (
    week_start,
    user_id,
    last_rank,
    last_points,
    updated_at
  )
  select
    v_week_start,
    rk.user_id,
    rk.current_rank,
    rk.total_points,
    now()
  from ranked rk
  on conflict (week_start, user_id) do nothing;
end;
$$;

-- 5. RPC administrativa para enviar notificação de teste (Troféu ou Sininho) para qualquer usuário
create or replace function public.admin_send_test_notification(
  target_user_id uuid,
  notif_type text default 'ranking',
  custom_message text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_admin_id uuid := auth.uid();
  v_clean_type text := lower(trim(coalesce(notif_type, 'ranking')));
  v_db_type text;
  v_title text;
  v_body text;
  v_custom text := nullif(trim(coalesce(custom_message, '')), '');
  v_notif_id uuid;
begin
  if not public.is_app_admin() then
    raise exception 'Acesso negado: somente administradores podem enviar notificações de teste.';
  end if;

  if target_user_id is null then
    raise exception 'Selecione um usuário destinatário válido.';
  end if;

  if not exists (select 1 from auth.users where id = target_user_id) then
    raise exception 'Usuário destinatário não encontrado.';
  end if;

  if v_clean_type = 'ranking' then
    v_db_type := 'ranking';
    v_title := 'Teste: Ranking Semanal';
    v_body := coalesce(v_custom, 'Notificação de teste do Ranking Semanal enviada pelo administrador.');
  elsif v_clean_type = 'comment' then
    v_db_type := 'comment';
    v_title := 'Teste: Novo comentário';
    v_body := coalesce(v_custom, 'Notificação de teste de comentário enviada pelo administrador.');
  else
    v_db_type := 'status';
    v_title := 'Teste: Atualização de status';
    v_body := coalesce(v_custom, 'Notificação de teste de atividade/status enviada pelo administrador.');
  end if;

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
    target_user_id,
    v_admin_id,
    null,
    null,
    v_db_type,
    v_title,
    v_body,
    false,
    null
  )
  returning id into v_notif_id;

  insert into public.admin_audit_logs (admin_user_id, action, target_type, target_id, details)
  values (
    v_admin_id,
    'ADMIN_TEST_NOTIFICATION',
    'user_notification',
    v_notif_id::text,
    jsonb_build_object(
      'target_user_id', target_user_id::text,
      'notif_type', v_db_type
    )
  );

  return v_notif_id;
end;
$$;

revoke all on function public.admin_send_test_notification(uuid, text, text) from public, anon;
grant execute on function public.admin_send_test_notification(uuid, text, text) to authenticated;

-- 6. RPC administrativa para exigir ou cancelar troca obrigatória de senha no próximo login
create or replace function public.admin_set_force_password_change(
  target_user_id uuid,
  required boolean
)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_admin_id uuid := auth.uid();
  v_flag boolean := coalesce(required, false);
begin
  if not public.is_app_admin() then
    raise exception 'Acesso negado: somente administradores podem exigir troca de senha.';
  end if;

  if target_user_id is null then
    raise exception 'ID de usuário inválido.';
  end if;

  update auth.users
     set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) ||
                              jsonb_build_object('force_password_change', v_flag),
         updated_at = now()
   where id = target_user_id;

  if not found then
    raise exception 'Usuário não encontrado.';
  end if;

  insert into public.admin_audit_logs (admin_user_id, action, target_type, target_id, details)
  values (
    v_admin_id,
    case when v_flag then 'FORCE_PASSWORD_CHANGE_ENABLED' else 'FORCE_PASSWORD_CHANGE_CLEARED' end,
    'auth_user',
    target_user_id::text,
    jsonb_build_object('required', v_flag)
  );

  return true;
end;
$$;

revoke all on function public.admin_set_force_password_change(uuid, boolean) from public, anon;
grant execute on function public.admin_set_force_password_change(uuid, boolean) to authenticated;

-- 7. Atualiza admin_get_user_identities() para retornar também o status force_password_change
drop function if exists public.admin_get_user_identities();

create or replace function public.admin_get_user_identities()
returns table (
  user_id uuid,
  email text,
  nickname text,
  force_password_change boolean
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if not public.is_app_admin() then
    raise exception 'Acesso negado: somente administradores podem consultar identidades de autores.';
  end if;

  return query
  select
    u.id as user_id,
    u.email::text as email,
    coalesce(p.nickname, 'Cidadão')::text as nickname,
    coalesce((u.raw_user_meta_data ->> 'force_password_change')::boolean, false) as force_password_change
  from auth.users u
  left join public.profiles p on p.id = u.id;
end;
$$;

revoke all on function public.admin_get_user_identities() from public, anon;
grant execute on function public.admin_get_user_identities() to authenticated;

notify pgrst, 'reload schema';
