-- Migração v1.9.9: Respostas em comentários (1 nível) + Cooldown de 24h por usuário/relato em pothole_updates
-- Execute no SQL Editor do projeto Supabase antes de ativar em produção.

-- 1. Colunas e índice para respostas encadeadas (1 nível) em public.pothole_comments
alter table public.pothole_comments
  add column if not exists parent_id uuid null references public.pothole_comments(id) on delete cascade;

alter table public.pothole_comments
  add column if not exists reply_to_nickname text null;

alter table public.pothole_comments
  add column if not exists reply_to_user_id uuid null references auth.users(id) on delete set null;

create index if not exists idx_pothole_comments_pothole_parent_created
  on public.pothole_comments (pothole_id, parent_id, created_at asc);

-- 2. Notificações de comentários e respostas sem duplicidade
create or replace function public.notify_pothole_owner_on_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id uuid;
  v_replied_user_id uuid;
  v_author text;
  v_snippet text;
begin
  select user_id
    into v_owner_id
    from public.potholes
   where id = NEW.pothole_id;

  v_author := coalesce(nullif(trim(NEW.author_nickname), ''), 'Cidadão');
  v_snippet := case
    when char_length(trim(NEW.content)) > 110
      then left(trim(NEW.content), 107) || '...'
    else trim(NEW.content)
  end;

  if NEW.parent_id is not null then
    v_replied_user_id := NEW.reply_to_user_id;

    if v_replied_user_id is null then
      select user_id
        into v_replied_user_id
        from public.pothole_comments
       where id = NEW.parent_id;
    end if;

    -- Notifica o autor do comentário respondido (se diferente de quem respondeu)
    if v_replied_user_id is not null and v_replied_user_id <> NEW.user_id then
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
        v_replied_user_id,
        NEW.user_id,
        NEW.pothole_id,
        null,
        'comment',
        'Nova resposta ao seu comentário',
        v_author || ' respondeu: "' || v_snippet || '"',
        false,
        null
      );
    end if;

    -- Notifica o autor do relato se for diferente tanto de quem comentou quanto de quem recebeu a resposta
    if v_owner_id is not null
       and v_owner_id <> NEW.user_id
       and (v_replied_user_id is null or v_owner_id <> v_replied_user_id) then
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
        'comment',
        'Nova resposta no seu relato',
        v_author || ' respondeu em um comentário: "' || v_snippet || '"',
        false,
        null
      );
    end if;
  else
    if v_owner_id is not null and v_owner_id <> NEW.user_id then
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
        'comment',
        'Novo comentário no seu relato',
        v_author || ' comentou: "' || v_snippet || '"',
        false,
        null
      );
    end if;
  end if;

  return NEW;
end;
$$;

drop trigger if exists trg_notify_pothole_owner_on_comment on public.pothole_comments;
create trigger trg_notify_pothole_owner_on_comment
  after insert on public.pothole_comments
  for each row
  execute function public.notify_pothole_owner_on_comment();

-- 3. Limite de 24 horas por usuário e por relato para novas verificações de status com foto
create or replace function public.enforce_24h_pothole_update_cooldown()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pothole_owner_id uuid;
  v_pothole_created_at timestamptz;
  v_last_update_at timestamptz;
  v_remaining_hours integer;
begin
  if NEW.user_id is null then
    return NEW;
  end if;

  -- Avaliações/decisões sem foto (aprovação do autor ou moderação administrativa) não sofrem bloqueio
  if NEW.thumb_url is null and NEW.full_url is null then
    return NEW;
  end if;

  select user_id, created_at
    into v_pothole_owner_id, v_pothole_created_at
    from public.potholes
   where id = NEW.pothole_id;

  -- Permite arquivamento canônico da foto original (snapshot criado junto do relato)
  if NEW.status = 'open'
     and v_pothole_created_at is not null
     and abs(extract(epoch from (coalesce(NEW.created_at, now()) - v_pothole_created_at))) <= 5 then
    return NEW;
  end if;

  -- Impede o criador do relato de enviar verificação de status antes de 24h da criação
  if v_pothole_owner_id = NEW.user_id
     and v_pothole_created_at is not null
     and v_pothole_created_at >= now() - interval '24 hours' then
    v_remaining_hours := greatest(
      1,
      ceil(extract(epoch from ((v_pothole_created_at + interval '24 hours') - now())) / 3600.0)::integer
    );
    raise exception 'Você já atualizou este relato nas últimas 24h. Nova verificação liberada em %h.', v_remaining_hours
      using errcode = 'P0001';
  end if;

  -- Impede mais de 1 verificação de status com foto do mesmo usuário no mesmo relato a cada 24h
  select max(u.created_at)
    into v_last_update_at
    from public.pothole_updates u
   where u.pothole_id = NEW.pothole_id
     and u.user_id = NEW.user_id
     and coalesce(u.thumb_url, u.full_url) is not null
     and not (
       u.status = 'open'
       and v_pothole_created_at is not null
       and abs(extract(epoch from (u.created_at - v_pothole_created_at))) <= 5
     )
     and u.created_at >= now() - interval '24 hours';

  if v_last_update_at is not null then
    v_remaining_hours := greatest(
      1,
      ceil(extract(epoch from ((v_last_update_at + interval '24 hours') - now())) / 3600.0)::integer
    );
    raise exception 'Você já atualizou este relato nas últimas 24h. Nova verificação liberada em %h.', v_remaining_hours
      using errcode = 'P0001';
  end if;

  return NEW;
end;
$$;

drop trigger if exists trg_enforce_24h_pothole_update_cooldown on public.pothole_updates;
create trigger trg_enforce_24h_pothole_update_cooldown
  before insert on public.pothole_updates
  for each row
  execute function public.enforce_24h_pothole_update_cooldown();

notify pgrst, 'reload schema';
