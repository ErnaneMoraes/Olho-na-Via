-- Garante snapshot de usuário-alvo (apelido e e-mail mascarado LGPD-safe) nos logs de auditoria admin

create or replace function public._mask_email_for_audit(p_email text)
returns text
language plpgsql
immutable
as $$
declare
  v_clean text := lower(trim(coalesce(p_email, '')));
  v_at int;
  v_local text;
  v_domain text;
begin
  v_at := position('@' in v_clean);
  if v_at <= 1 then
    return null;
  end if;
  v_local := left(v_clean, v_at - 1);
  v_domain := substring(v_clean from v_at + 1);
  if v_domain = '' then
    return null;
  end if;
  return left(v_local, least(2, length(v_local))) || '***@' || v_domain;
end;
$$;

create or replace function public._resolve_audit_user_snapshot(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_nickname text;
  v_email text;
begin
  if p_user_id is null then
    return '{}'::jsonb;
  end if;

  select
    coalesce(nullif(trim(p.nickname), ''), nullif(trim(u.raw_user_meta_data ->> 'nickname'), '')),
    u.email
  into v_nickname, v_email
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = p_user_id;

  if v_nickname is null then
    select nullif(trim(p.nickname), '') into v_nickname
    from public.profiles p
    where p.id = p_user_id;
  end if;

  return jsonb_strip_nulls(
    jsonb_build_object(
      'target_nickname', v_nickname,
      'target_masked_email', public._mask_email_for_audit(v_email)
    )
  );
end;
$$;

drop function if exists public.admin_delete_user_account(uuid);
create or replace function public.admin_delete_user_account(target_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_snapshot jsonb;
begin
  if not public.is_app_admin() then
    raise exception 'Acesso negado: somente administradores podem excluir contas.';
  end if;

  if target_user_id is null then
    raise exception 'ID de usuário inválido.';
  end if;

  if target_user_id = auth.uid() then
    raise exception 'Operação bloqueada: você não pode excluir a própria conta administrativa.';
  end if;

  if exists (select 1 from public.app_admins where user_id = target_user_id) then
    raise exception 'Operação bloqueada: remova os privilégios de administrador antes de excluir esta conta.';
  end if;

  v_snapshot := public._resolve_audit_user_snapshot(target_user_id);

  delete from auth.users where id = target_user_id;

  insert into public.admin_audit_logs (admin_user_id, action, target_type, target_id, details)
  values (
    auth.uid(),
    'DELETE_FULL_ACCOUNT',
    'auth_user',
    target_user_id::text,
    v_snapshot || jsonb_build_object('summary', 'Exclusão completa de conta pelo administrador')
  );

  return true;
end;
$$;
revoke all on function public.admin_delete_user_account(uuid) from public;
grant execute on function public.admin_delete_user_account(uuid) to authenticated;

drop function if exists public.admin_set_admin_role(uuid, boolean);
create or replace function public.admin_set_admin_role(target_user_id uuid, make_admin boolean)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_snapshot jsonb;
begin
  if not public.is_app_admin() then
    raise exception 'Acesso negado: somente administradores podem alterar privilégios administrativos.';
  end if;

  if target_user_id is null then
    raise exception 'ID de usuário inválido.';
  end if;

  if not make_admin and target_user_id = auth.uid() then
    raise exception 'Operação bloqueada: você não pode remover o próprio acesso de administrador.';
  end if;

  v_snapshot := public._resolve_audit_user_snapshot(target_user_id);

  if make_admin then
    insert into public.app_admins (user_id)
    values (target_user_id)
    on conflict (user_id) do nothing;

    insert into public.admin_audit_logs (admin_user_id, action, target_type, target_id, details)
    values (auth.uid(), 'GRANT_ADMIN', 'auth_user', target_user_id::text, v_snapshot);
  else
    delete from public.app_admins where user_id = target_user_id;

    insert into public.admin_audit_logs (admin_user_id, action, target_type, target_id, details)
    values (auth.uid(), 'REVOKE_ADMIN', 'auth_user', target_user_id::text, v_snapshot);
  end if;

  return true;
end;
$$;
revoke all on function public.admin_set_admin_role(uuid, boolean) from public;
grant execute on function public.admin_set_admin_role(uuid, boolean) to authenticated;

drop function if exists public.admin_set_user_blocked(uuid, boolean);
create or replace function public.admin_set_user_blocked(target_user_id uuid, blocked boolean)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_snapshot jsonb;
begin
  if not public.is_app_admin() then
    raise exception 'Acesso negado: somente administradores podem bloquear ou desbloquear usuários.';
  end if;

  if target_user_id is null then
    raise exception 'ID de usuário inválido.';
  end if;

  if target_user_id = auth.uid() then
    raise exception 'Operação bloqueada: você não pode bloquear a própria conta administrativa.';
  end if;

  if blocked and exists (select 1 from public.app_admins where user_id = target_user_id) then
    raise exception 'Operação bloqueada: remova os privilégios de administrador antes de bloquear este usuário.';
  end if;

  v_snapshot := public._resolve_audit_user_snapshot(target_user_id);

  update public.profiles
  set is_blocked = blocked
  where id = target_user_id;

  if not found then
    raise exception 'Perfil de usuário não encontrado.';
  end if;

  insert into public.admin_audit_logs (admin_user_id, action, target_type, target_id, details)
  values (
    auth.uid(),
    case when blocked then 'BLOCK_USER' else 'UNBLOCK_USER' end,
    'profile',
    target_user_id::text,
    v_snapshot
  );

  return true;
end;
$$;
revoke all on function public.admin_set_user_blocked(uuid, boolean) from public;
grant execute on function public.admin_set_user_blocked(uuid, boolean) to authenticated;

drop function if exists public.admin_set_force_password_change(uuid, boolean);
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
  v_snapshot jsonb;
begin
  if not public.is_app_admin() then
    raise exception 'Acesso negado: somente administradores podem exigir troca de senha.';
  end if;

  if target_user_id is null then
    raise exception 'ID de usuário inválido.';
  end if;

  v_snapshot := public._resolve_audit_user_snapshot(target_user_id);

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
    v_snapshot || jsonb_build_object('required', v_flag)
  );

  return true;
end;
$$;
revoke all on function public.admin_set_force_password_change(uuid, boolean) from public, anon;
grant execute on function public.admin_set_force_password_change(uuid, boolean) to authenticated;
