-- Schema SQL de Referência — Olho na Via (Iteração 4 / Supabase)
-- Execute no SQL Editor do projeto Supabase antes de ativar a sincronização em produção.

create extension if not exists "pgcrypto";

-- 1. Perfis públicos (apelido dos usuários autenticados)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null check (char_length(trim(nickname)) >= 2),
  is_blocked boolean not null default false,
  anonymous_in_ranking boolean not null default false,
  onboarding_completed boolean not null default false,
  whats_new_seen_version text,
  created_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists is_blocked boolean not null default false;

alter table public.profiles
  add column if not exists anonymous_in_ranking boolean not null default false;

alter table public.profiles
  add column if not exists onboarding_completed boolean not null default false;

alter table public.profiles
  add column if not exists whats_new_seen_version text;

alter table public.profiles enable row level security;

create policy "Perfis visíveis para leitura pública"
  on public.profiles for select
  using (true);

create policy "Usuário cria o próprio perfil"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

create policy "Usuário atualiza o próprio perfil"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id);

-- 2. Relatos de buracos (exibe "Usuário Anônimo" ao público preservando user_id para moderação administrativa)
create table if not exists public.potholes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  author_nickname text,
  is_anonymous boolean not null default false,
  latitude double precision not null,
  longitude double precision not null,
  street_address text not null,
  comment text not null default '',
  status text not null default 'open' check (status in ('open', 'fixed')),
  thumb_url text not null,
  full_url text not null,
  confirmations integer not null default 1,
  view_count integer not null default 0,
  resolved_at timestamptz null,
  created_at timestamptz not null default now()
);

alter table public.potholes
  add column if not exists view_count integer not null default 0;

alter table public.potholes
  add column if not exists resolved_at timestamptz null;

alter table public.potholes
  drop constraint if exists potholes_lgpd_anonymous_check;

alter table public.potholes
  drop constraint if exists potholes_comment_check;

alter table public.potholes
  add constraint potholes_comment_check
  check (comment is null or char_length(comment) <= 280);

alter table public.potholes
  alter column comment set default '';

create index if not exists idx_potholes_lat_lng
  on public.potholes (latitude, longitude);

alter table public.potholes enable row level security;

drop policy if exists "Buracos visíveis para leitura pública" on public.potholes;
create policy "Buracos visíveis para leitura pública"
  on public.potholes for select
  to anon, authenticated
  using (true);

create policy "Usuários autenticados publicam buracos mantendo vínculo interno"
  on public.potholes for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and (
      not is_anonymous
      or author_nickname is null
      or author_nickname = 'Usuário Anônimo'
    )
  );

create policy "Usuários autenticados atualizam status do buraco"
  on public.potholes for update
  to authenticated
  using (true)
  with check (status in ('open', 'fixed'));

drop policy if exists "Autor original atualiza status do proprio relato" on public.potholes;
create policy "Autor original atualiza status do proprio relato"
  on public.potholes for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and status in ('open', 'fixed'));

drop policy if exists "Administradores atualizam status de qualquer relato" on public.potholes;
create policy "Administradores atualizam status de qualquer relato"
  on public.potholes for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin() and status in ('open', 'fixed'));

-- 3. Histórico de verificações comunitárias ("Continua Aberto" / "Já foi Tampado")
create table if not exists public.pothole_updates (
  id uuid primary key default gen_random_uuid(),
  pothole_id uuid not null references public.potholes(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  author_nickname text,
  is_anonymous boolean not null default false,
  status text not null check (status in ('open', 'fixed')),
  note text default '',
  thumb_url text,
  full_url text,
  created_at timestamptz not null default now()
);

alter table public.pothole_updates
  alter column thumb_url drop not null;

alter table public.pothole_updates
  alter column full_url drop not null;

alter table public.pothole_updates
  drop constraint if exists pothole_updates_lgpd_anonymous_check;

alter table public.pothole_updates
  drop constraint if exists updates_lgpd_anonymous_check;

create index if not exists idx_pothole_updates_pothole_id
  on public.pothole_updates (pothole_id, created_at desc);

alter table public.pothole_updates enable row level security;

drop policy if exists "Verificações visíveis para leitura pública" on public.pothole_updates;
create policy "Verificações visíveis para leitura pública"
  on public.pothole_updates for select
  to anon, authenticated
  using (true);

create policy "Usuários autenticados registram verificações mantendo vínculo interno"
  on public.pothole_updates for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and (
      not is_anonymous
      or author_nickname is null
      or author_nickname = 'Usuário Anônimo'
    )
  );

-- 4. Bucket de Storage para miniaturas (thumbs/) e fotos originais (originals/)
insert into storage.buckets (id, name, public)
values ('pothole-photos', 'pothole-photos', true)
on conflict (id) do nothing;

create policy "Leitura pública de fotos de buracos"
  on storage.objects for select
  using (bucket_id = 'pothole-photos');

create policy "Upload autenticado de fotos de buracos"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'pothole-photos');

-- 5. Sistema de Moderação Administrativa Estritamente Restrito
create table if not exists public.app_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_at timestamptz not null default now()
);

alter table public.app_admins enable row level security;

drop policy if exists "Usuário autenticado verifica apenas o próprio status de admin" on public.app_admins;
create policy "Usuário autenticado verifica apenas o próprio status de admin"
  on public.app_admins for select
  to authenticated
  using (auth.uid() = user_id or public.is_app_admin());

create or replace function public.is_app_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.app_admins where user_id = auth.uid()
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_app_admin();
$$;

-- RPC segura para administradores identificarem autores reais de publicações anônimas
create or replace function public.admin_get_user_identities()
returns table (
  user_id uuid,
  email text,
  nickname text
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then
    raise exception 'Acesso negado: somente administradores podem consultar identidades de autores.';
  end if;

  return query
  select
    u.id as user_id,
    u.email::text as email,
    coalesce(p.nickname, 'Cidadão')::text as nickname
  from auth.users u
  left join public.profiles p on p.id = u.id;
end;
$$;

revoke all on function public.admin_get_user_identities() from public;
grant execute on function public.admin_get_user_identities() to authenticated;

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_audit_logs_created_at
  on public.admin_audit_logs (created_at desc);

alter table public.admin_audit_logs enable row level security;

create policy "Somente admins leem auditoria"
  on public.admin_audit_logs for select
  to authenticated
  using (public.is_app_admin());

create policy "Somente admins gravam auditoria"
  on public.admin_audit_logs for insert
  to authenticated
  with check (public.is_app_admin());

-- Políticas DELETE restritas a administradores
create policy "Somente admins excluem buracos"
  on public.potholes for delete
  to authenticated
  using (public.is_app_admin());

create policy "Somente admins excluem atualizações"
  on public.pothole_updates for delete
  to authenticated
  using (public.is_app_admin());

create policy "Somente admins apagam perfis"
  on public.profiles for delete
  to authenticated
  using (public.is_app_admin());

create policy "Somente admins removem fotos de buracos"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'pothole-photos' and public.is_app_admin());

-- RPC segura para exclusão completa de conta em auth.users (cascateando profiles)
create or replace function public.admin_delete_user_account(target_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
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

  delete from auth.users where id = target_user_id;

  insert into public.admin_audit_logs (admin_user_id, action, target_type, target_id, details)
  values (auth.uid(), 'DELETE_FULL_ACCOUNT', 'auth_user', target_user_id::text, '{}'::jsonb);

  return true;
end;
$$;

revoke all on function public.admin_delete_user_account(uuid) from public;
grant execute on function public.admin_delete_user_account(uuid) to authenticated;

-- RPC segura para redefinição administrativa de senha de qualquer usuário
create or replace function public.admin_reset_user_password(target_user_id uuid, new_password text)
returns boolean
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
begin
  if not public.is_app_admin() then
    raise exception 'Acesso negado: somente administradores podem redefinir senhas.';
  end if;

  if target_user_id is null then
    raise exception 'ID de usuário inválido.';
  end if;

  if char_length(coalesce(new_password, '')) < 6 then
    raise exception 'A nova senha deve ter pelo menos 6 caracteres.';
  end if;

  update auth.users
  set encrypted_password = crypt(new_password, gen_salt('bf')),
      updated_at = now()
  where id = target_user_id;

  if not found then
    raise exception 'Usuário não encontrado.';
  end if;

  insert into public.admin_audit_logs (admin_user_id, action, target_type, target_id, details)
  values (auth.uid(), 'RESET_USER_PASSWORD', 'auth_user', target_user_id::text, '{}'::jsonb);

  return true;
end;
$$;

revoke all on function public.admin_reset_user_password(uuid, text) from public;
grant execute on function public.admin_reset_user_password(uuid, text) to authenticated;

-- RPC segura para conceder ou remover privilégios administrativos
create or replace function public.admin_set_admin_role(target_user_id uuid, make_admin boolean)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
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

  if make_admin then
    insert into public.app_admins (user_id)
    values (target_user_id)
    on conflict (user_id) do nothing;

    insert into public.admin_audit_logs (admin_user_id, action, target_type, target_id, details)
    values (auth.uid(), 'GRANT_ADMIN', 'auth_user', target_user_id::text, '{}'::jsonb);
  else
    delete from public.app_admins where user_id = target_user_id;

    insert into public.admin_audit_logs (admin_user_id, action, target_type, target_id, details)
    values (auth.uid(), 'REVOKE_ADMIN', 'auth_user', target_user_id::text, '{}'::jsonb);
  end if;

  return true;
end;
$$;

revoke all on function public.admin_set_admin_role(uuid, boolean) from public;
grant execute on function public.admin_set_admin_role(uuid, boolean) to authenticated;

-- RPC segura para bloquear ou desbloquear um usuário
create or replace function public.admin_set_user_blocked(target_user_id uuid, blocked boolean)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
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
    '{}'::jsonb
  );

  return true;
end;
$$;

revoke all on function public.admin_set_user_blocked(uuid, boolean) from public;
grant execute on function public.admin_set_user_blocked(uuid, boolean) to authenticated;

-- 7. Notificações no App (Revisão de Correção pelo Autor)
create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  pothole_id uuid not null references public.potholes(id) on delete cascade,
  pothole_update_id uuid references public.pothole_updates(id) on delete set null,
  type text not null default 'repair_review_requested',
  title text not null,
  body text not null,
  is_read boolean not null default false,
  review_decision text check (review_decision in ('approved', 'rejected')),
  created_at timestamptz not null default now()
);

create index if not exists idx_user_notifications_recipient_unread
  on public.user_notifications (recipient_user_id, is_read, created_at desc);

create unique index if not exists idx_unique_pending_review_per_actor
  on public.user_notifications (pothole_id, actor_user_id)
  where type = 'repair_review_requested'
    and review_decision is null
    and actor_user_id is not null;

alter table public.user_notifications enable row level security;

drop policy if exists "Recipients can view own notifications" on public.user_notifications;
create policy "Recipients can view own notifications"
  on public.user_notifications for select
  to anon, authenticated
  using (
    auth.uid() = recipient_user_id
    or auth.uid() = actor_user_id
    or (type = 'repair_review_requested' and review_decision is null)
  );

drop policy if exists "Recipients can update own notifications" on public.user_notifications;
create policy "Recipients can update own notifications"
  on public.user_notifications for update
  to authenticated
  using (auth.uid() = recipient_user_id or public.is_admin())
  with check (auth.uid() = recipient_user_id or public.is_admin());

drop policy if exists "Authenticated users can notify repair review" on public.user_notifications;
create policy "Authenticated users can notify repair review"
  on public.user_notifications for insert
  to authenticated
  with check (
    auth.uid() = actor_user_id
    and recipient_user_id is not null
    and recipient_user_id <> auth.uid()
  );

-- 8. Visualizações Únicas por Relato (usuários autenticados + visitantes anônimos persistentes)
create table if not exists public.pothole_views (
  id uuid primary key default gen_random_uuid(),
  pothole_id uuid not null references public.potholes(id) on delete cascade,
  viewer_key text not null,
  created_at timestamptz not null default now(),
  constraint unique_pothole_viewer unique (pothole_id, viewer_key)
);

create index if not exists idx_pothole_views_pothole_id
  on public.pothole_views (pothole_id);

alter table public.pothole_views enable row level security;

create or replace function public.record_pothole_view(
  p_pothole_id uuid,
  p_visitor_id text default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_viewer_key text;
  v_inserted integer := 0;
  v_view_count integer := 0;
begin
  if p_pothole_id is null then
    return 0;
  end if;

  if auth.uid() is not null then
    v_viewer_key := 'user:' || auth.uid()::text;
  elsif p_visitor_id is not null and char_length(trim(p_visitor_id)) > 0 then
    v_viewer_key := 'visitor:' || left(trim(p_visitor_id), 128);
  else
    select coalesce(view_count, 0)
      into v_view_count
      from public.potholes
     where id = p_pothole_id;
    return coalesce(v_view_count, 0);
  end if;

  insert into public.pothole_views (pothole_id, viewer_key)
  values (p_pothole_id, v_viewer_key)
  on conflict on constraint unique_pothole_viewer do nothing;

  get diagnostics v_inserted = row_count;

  if v_inserted > 0 then
    update public.potholes
       set view_count = coalesce(view_count, 0) + 1
     where id = p_pothole_id
    returning view_count into v_view_count;
  else
    select coalesce(view_count, 0)
      into v_view_count
      from public.potholes
     where id = p_pothole_id;
  end if;

  return coalesce(v_view_count, 0);
end;
$$;

revoke all on function public.record_pothole_view(uuid, text) from public;
grant execute on function public.record_pothole_view(uuid, text) to anon, authenticated;

-- 9. Promoção Administrativa de Atualização para Novo Relato Independente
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
  if auth.uid() is null or not exists (
    select 1 from public.app_admins where user_id = auth.uid()
  ) then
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

revoke all on function public.admin_promote_update_to_pothole(uuid, double precision, double precision, text, text, text) from public, anon;
grant execute on function public.admin_promote_update_to_pothole(uuid, double precision, double precision, text, text, text) to authenticated;

-- 10. Comentários Comunitários em Relatos e Trigger de Notificação ao Autor
create table if not exists public.pothole_comments (
  id uuid primary key default gen_random_uuid(),
  pothole_id uuid not null references public.potholes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_nickname text not null default 'Cidadão',
  content text not null check (char_length(trim(content)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists idx_pothole_comments_pothole_created
  on public.pothole_comments (pothole_id, created_at asc);

alter table public.pothole_comments enable row level security;

drop policy if exists "Comentários visíveis para usuários autenticados" on public.pothole_comments;
create policy "Comentários visíveis para usuários autenticados"
  on public.pothole_comments for select
  to authenticated
  using (true);

drop policy if exists "Usuários autenticados podem comentar" on public.pothole_comments;
create policy "Usuários autenticados podem comentar"
  on public.pothole_comments for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Autor ou admin pode excluir comentário" on public.pothole_comments;
create policy "Autor ou admin pode excluir comentário"
  on public.pothole_comments for delete
  to authenticated
  using (
    auth.uid() = user_id
    or exists (select 1 from public.app_admins where user_id = auth.uid())
  );

create or replace function public.notify_pothole_owner_on_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id uuid;
  v_author text;
  v_snippet text;
begin
  select user_id
    into v_owner_id
    from public.potholes
   where id = NEW.pothole_id;

  if v_owner_id is not null and v_owner_id <> NEW.user_id then
    v_author := coalesce(nullif(trim(NEW.author_nickname), ''), 'Cidadão');
    v_snippet := case
      when char_length(trim(NEW.content)) > 110
        then left(trim(NEW.content), 107) || '...'
      else trim(NEW.content)
    end;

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
      v_owner_id,
      NEW.user_id,
      NEW.pothole_id,
      null,
      'pothole_comment',
      'Novo comentário no seu relato',
      v_author || ' comentou: "' || v_snippet || '"',
      false,
      null
    );
  end if;

  return NEW;
end;
$$;

drop trigger if exists trg_notify_pothole_owner_on_comment on public.pothole_comments;
create trigger trg_notify_pothole_owner_on_comment
  after insert on public.pothole_comments
  for each row
  execute function public.notify_pothole_owner_on_comment();

notify pgrst, 'reload schema';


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


-- Snapshot de usuário-alvo (apelido e e-mail mascarado LGPD-safe) nos logs de auditoria admin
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


-- Coluna city em potholes e índice para filtro por município
alter table public.potholes
  add column if not exists city text null;

create index if not exists idx_potholes_city
  on public.potholes (city);
