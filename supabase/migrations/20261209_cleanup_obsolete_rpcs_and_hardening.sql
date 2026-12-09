-- Migração v1.9.14: Limpeza de RPC obsoleta, hardening SECURITY DEFINER em todas as RPCs ativas,
-- trigger automático de cascata de apelido em auth.users e índice cronológico de relatos.
-- Execute no SQL Editor do projeto Supabase.

-- 1. Remove a RPC obsoleta de redefinição direta de senha pelo administrador (substituída por admin_set_force_password_change)
drop function if exists public.admin_reset_user_password(uuid, text);

do $$
declare
  v_sig text;
begin
  for v_sig in
    select n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')'
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'admin_reset_user_password'
  loop
    execute 'drop function if exists ' || v_sig || ' cascade';
  end loop;
end;
$$;

-- 2. Garante public.is_app_admin() com SECURITY DEFINER, delegando para public.is_admin() / public.is_admin(uuid)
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

-- 3. Padroniza verificação administrativa em public.admin_promote_update_to_pothole via public.is_app_admin()
create or replace function public.admin_promote_update_to_pothole(
  target_update_id uuid,
  new_latitude double precision,
  new_longitude double precision,
  new_street_address text,
  new_status text default 'open',
  new_comment text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_update public.pothole_updates%rowtype;
  v_parent public.potholes%rowtype;
  v_new_id uuid;
  v_final_status text;
  v_final_street text;
  v_final_comment text;
  v_remaining_updates integer := 0;
begin
  if not public.is_app_admin() then
    raise exception 'Acesso negado: somente administradores podem promover atualizações.';
  end if;

  if target_update_id is null then
    raise exception 'ID da atualização inválido.';
  end if;

  if new_latitude is null or new_longitude is null
     or new_latitude < -90 or new_latitude > 90
     or new_longitude < -180 or new_longitude > 180 then
    raise exception 'Coordenadas GPS inválidas para o novo relato.';
  end if;

  select * into v_update from public.pothole_updates where id = target_update_id;
  if not found then
    raise exception 'Atualização não encontrada ou já removida.';
  end if;

  if coalesce(v_update.thumb_url, v_update.full_url) is null then
    raise exception 'Esta atualização não possui foto para ser promovida a um novo relato.';
  end if;

  select * into v_parent from public.potholes where id = v_update.pothole_id;

  v_final_status := case when new_status = 'fixed' then 'fixed' else 'open' end;
  v_final_street := coalesce(nullif(trim(new_street_address), ''), v_parent.street_address, 'Via localizada por GPS');
  v_final_comment := left(coalesce(new_comment, v_update.note, ''), 280);

  insert into public.potholes (
    user_id,
    author_nickname,
    is_anonymous,
    latitude,
    longitude,
    street_address,
    comment,
    status,
    thumb_url,
    full_url,
    confirmations,
    view_count,
    created_at
  ) values (
    v_update.user_id,
    v_update.author_nickname,
    coalesce(v_update.is_anonymous, false),
    new_latitude,
    new_longitude,
    v_final_street,
    v_final_comment,
    v_final_status,
    coalesce(v_update.thumb_url, v_update.full_url),
    coalesce(v_update.full_url, v_update.thumb_url),
    1,
    0,
    v_update.created_at
  )
  returning id into v_new_id;

  delete from public.user_notifications
   where pothole_update_id = target_update_id;

  delete from public.pothole_updates
   where id = target_update_id;

  if v_parent.id is not null then
    select count(*) into v_remaining_updates
      from public.pothole_updates
     where pothole_id = v_parent.id;

    update public.potholes
       set confirmations = greatest(1, 1 + coalesce(v_remaining_updates, 0))
     where id = v_parent.id;
  end if;

  insert into public.admin_audit_logs (admin_user_id, action, target_type, target_id, details)
  values (
    auth.uid(),
    'PROMOTE_UPDATE_TO_POTHOLE',
    'pothole',
    v_new_id::text,
    jsonb_build_object(
      'source_update_id', target_update_id,
      'source_pothole_id', v_update.pothole_id,
      'latitude', new_latitude,
      'longitude', new_longitude,
      'status', v_final_status
    )
  );

  return v_new_id;
end;
$$;

-- 4. Auditoria e hardening uniforme (SECURITY DEFINER, search_path e permissões) em todas as RPCs ativas
do $$
declare
  v_sig text;
begin
  for v_sig in
    select n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')'
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in (
         'evaluate_weekly_ranking_notifications',
         'admin_send_test_notification',
         'admin_set_force_password_change',
         'admin_get_user_identities',
         'admin_delete_user_account',
         'admin_promote_update_to_pothole'
       )
  loop
    execute 'alter function ' || v_sig || ' security definer set search_path = public, auth';
    execute 'revoke all on function ' || v_sig || ' from public, anon';
    execute 'grant execute on function ' || v_sig || ' to authenticated';
  end loop;
end;
$$;

-- 5. Garante trigger automático de cascata de apelido em auth.users
create or replace function public.sync_user_nickname_cascade()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_old_nick text;
  v_new_nick text;
begin
  v_old_nick := trim(coalesce(OLD.raw_user_meta_data ->> 'nickname', ''));
  v_new_nick := trim(coalesce(NEW.raw_user_meta_data ->> 'nickname', ''));

  if char_length(v_new_nick) < 2 or v_new_nick is not distinct from v_old_nick then
    return NEW;
  end if;

  update public.profiles
     set nickname = left(v_new_nick, 40)
   where id = NEW.id;

  update public.potholes
     set author_nickname = left(v_new_nick, 40)
   where user_id = NEW.id
     and coalesce(is_anonymous, false) = false;

  update public.pothole_updates
     set author_nickname = left(v_new_nick, 40)
   where user_id = NEW.id
     and coalesce(is_anonymous, false) = false;

  update public.pothole_comments
     set author_nickname = left(v_new_nick, 40)
   where user_id = NEW.id;

  return NEW;
end;
$$;

drop trigger if exists trg_sync_user_nickname on auth.users;
create trigger trg_sync_user_nickname
  after update of raw_user_meta_data on auth.users
  for each row
  execute function public.sync_user_nickname_cascade();

-- 6. Índice cronológico para consultas rápidas de Relatos Recentes (created_at DESC)
create index if not exists idx_potholes_created_at_desc
  on public.potholes (created_at desc);

notify pgrst, 'reload schema';
