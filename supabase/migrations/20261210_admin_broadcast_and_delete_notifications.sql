-- 1. Permite envio de notificação para todos os usuários (broadcast) e título personalizado
drop function if exists public.admin_send_test_notification(uuid, text, text);
drop function if exists public.admin_send_test_notification(uuid, text, text, text);

create or replace function public.admin_send_test_notification(
  target_user_id uuid default null,
  notif_type text default 'ranking',
  custom_message text default null,
  custom_title text default null,
  send_to_all boolean default false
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
  v_custom_title text := nullif(trim(coalesce(custom_title, '')), '');
  v_notif_id uuid;
  v_sent_count integer := 0;
begin
  if not public.is_app_admin() then
    raise exception 'Acesso negado: somente administradores podem enviar notificações.';
  end if;

  if v_clean_type = 'ranking' then
    v_db_type := 'ranking';
    v_title := coalesce(v_custom_title, 'Teste: Ranking Semanal');
    v_body := coalesce(v_custom, 'Notificação de teste do Ranking Semanal enviada pelo administrador.');
  elsif v_clean_type = 'comment' then
    v_db_type := 'comment';
    v_title := coalesce(v_custom_title, 'Teste: Novo comentário');
    v_body := coalesce(v_custom, 'Notificação de teste de comentário enviada pelo administrador.');
  else
    v_db_type := 'status';
    v_title := coalesce(v_custom_title, 'Teste: Atualização de status');
    v_body := coalesce(v_custom, 'Notificação de teste de atividade/status enviada pelo administrador.');
  end if;

  if coalesce(send_to_all, false) then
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
    )
    select
      u.id,
      v_admin_id,
      null,
      null,
      v_db_type,
      v_title,
      v_body,
      false,
      null
    from auth.users u;

    get diagnostics v_sent_count = row_count;

    insert into public.admin_audit_logs (admin_user_id, action, target_type, target_id, details)
    values (
      v_admin_id,
      'ADMIN_BROADCAST_NOTIFICATION',
      'user_notification',
      'all',
      jsonb_build_object(
        'notif_type', v_db_type,
        'recipients_count', v_sent_count
      )
    );

    return null;
  end if;

  if target_user_id is null then
    raise exception 'Selecione um usuário destinatário válido.';
  end if;

  if not exists (select 1 from auth.users where id = target_user_id) then
    raise exception 'Usuário destinatário não encontrado.';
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

revoke all on function public.admin_send_test_notification(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.admin_send_test_notification(uuid, text, text, text, boolean) to authenticated;

-- 2. Permite que o usuário exclua suas próprias notificações
drop policy if exists "Recipients can delete own notifications" on public.user_notifications;
create policy "Recipients can delete own notifications"
  on public.user_notifications for delete
  to authenticated
  using (auth.uid() = recipient_user_id or public.is_admin());
