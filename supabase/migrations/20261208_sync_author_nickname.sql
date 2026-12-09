-- Migração v1.9.7: Sincronização de apelido (author_nickname) entre perfil, relatos, verificações e comentários
-- Execute no SQL Editor do projeto Supabase para permitir atualização atômica de apelido em registros antigos.

create or replace function public.sync_user_author_nickname(p_nickname text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_nick text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Usuário não autenticado.';
  end if;

  v_nick := trim(coalesce(p_nickname, ''));
  if char_length(v_nick) < 2 or char_length(v_nick) > 40 then
    raise exception 'O apelido deve ter entre 2 e 40 caracteres.';
  end if;

  update public.profiles
     set nickname = v_nick
   where id = v_user_id;

  update public.potholes
     set author_nickname = v_nick
   where user_id = v_user_id
     and coalesce(is_anonymous, false) = false;

  update public.pothole_updates
     set author_nickname = v_nick
   where user_id = v_user_id
     and coalesce(is_anonymous, false) = false;

  update public.pothole_comments
     set author_nickname = v_nick
   where user_id = v_user_id;
end;
$$;

revoke all on function public.sync_user_author_nickname(text) from public, anon;
grant execute on function public.sync_user_author_nickname(text) to authenticated;

notify pgrst, 'reload schema';
