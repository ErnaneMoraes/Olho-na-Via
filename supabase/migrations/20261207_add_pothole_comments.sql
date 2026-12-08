-- Migração: Comentários comunitários em relatos e notificação automática ao autor
-- Execute no SQL Editor do projeto Supabase para habilitar a seção "Comentários (N)" e o selo no mapa.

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
