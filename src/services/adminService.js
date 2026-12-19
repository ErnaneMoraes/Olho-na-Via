import { recordDiagnosticEvent } from './diagnosticLogService';
import { fetchPendingReviewsSummaryByPotholeIds } from './notificationService';
import { isSupabaseConfigured, supabase } from './supabaseClient';

const STORAGE_BUCKET = 'pothole-photos';

function createAdminError(message) {
  const err = new Error(message);
  err.isAdminError = true;
  return err;
}

function isMissingRpcError(error, rpcName = '') {
  const code = String(error?.code || '').toUpperCase();
  const msg = String(error?.message || '').toLowerCase();
  const normalizedRpc = String(rpcName || '').trim().toLowerCase();

  if (code === 'PGRST202') {
    return true;
  }

  if (msg.includes('could not find the function')) {
    return !normalizedRpc || msg.includes(normalizedRpc);
  }

  if (code === '42883' && normalizedRpc) {
    return msg.includes(normalizedRpc);
  }

  return !normalizedRpc && code === '42883' && msg.includes('does not exist');
}

/**
 * Extrai o caminho relativo dentro do bucket `pothole-photos` (ex.: `thumbs/uuid.jpg`).
 */
export function extractStoragePathFromUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const marker = `/object/public/${STORAGE_BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx >= 0) {
    const rest = url.slice(idx + marker.length).split('?')[0];
    return decodeURIComponent(rest);
  }
  const directMarker = `${STORAGE_BUCKET}/`;
  const dIdx = url.indexOf(directMarker);
  if (dIdx >= 0 && !url.startsWith('http')) {
    return url.slice(dIdx + directMarker.length).split('?')[0];
  }
  return null;
}

/**
 * Verifica estritamente no servidor (tabela `public.app_admins`) se o usuário autenticado é administrador.
 * Retorna `false` sempre em Modo Demonstração, offline ou sem sessão válida.
 */
export async function checkIsAdmin(explicitUserId = null) {
  if (!isSupabaseConfigured() || !supabase) return false;

  try {
    let targetUid = explicitUserId;
    if (!targetUid) {
      const { data } = await supabase.auth.getUser();
      targetUid = data?.user?.id || null;
    }
    if (!targetUid) return false;

    const { data, error } = await supabase
      .from('app_admins')
      .select('user_id')
      .eq('user_id', targetUid)
      .maybeSingle();

    if (error) return false;
    return Boolean(data?.user_id);
  } catch {
    return false;
  }
}

async function requireAdminSession() {
  if (!isSupabaseConfigured() || !supabase) {
    throw createAdminError('Modo administrativo requer conexão ativa com o Supabase.');
  }
  const { data: userData } = await supabase.auth.getUser();
  const adminUser = userData?.user;
  if (!adminUser?.id) {
    throw createAdminError('Sessão expirada. Faça login novamente como administrador.');
  }
  const isAdmin = await checkIsAdmin(adminUser.id);
  if (!isAdmin) {
    throw createAdminError('Acesso negado: privilégios de administrador não confirmados.');
  }
  return adminUser;
}

async function writeAdminAuditLog(adminUserId, action, targetType, targetId, details = {}) {
  try {
    await supabase.from('admin_audit_logs').insert({
      admin_user_id: adminUserId,
      action,
      target_type: targetType,
      target_id: String(targetId || ''),
      details,
    });
  } catch {
    // Log de auditoria é complementar e não deve travar o retorno após exclusão efetivada
  }
}

async function removeStorageUrls(urls = []) {
  const paths = Array.from(
    new Set(urls.map((u) => extractStoragePathFromUrl(u)).filter(Boolean))
  );
  if (paths.length === 0) return 0;

  const { error } = await supabase.storage.from(STORAGE_BUCKET).remove(paths);
  if (error) {
    const msg = String(error.message || '').toLowerCase();
    const status = error.statusCode ?? error.status;
    const isNotFound =
      status === 404 ||
      msg.includes('not found') ||
      msg.includes('does not exist') ||
      msg.includes('no such') ||
      msg.includes('404');
    if (!isNotFound) {
      throw createAdminError(`Falha ao remover arquivos do Storage: ${error.message}`);
    }
  }
  return paths.length;
}

/**
 * Exclui um registro de buraco, todas as suas atualizações e todas as fotos associadas no Storage.
 */
export async function adminDeletePothole(potholeId) {
  if (!potholeId) throw createAdminError('ID do registro inválido.');
  const adminUser = await requireAdminSession();

  const { data: potholeRow, error: fetchErr } = await supabase
    .from('potholes')
    .select('id, thumb_url, full_url, is_anonymous, status, author_nickname')
    .eq('id', potholeId)
    .maybeSingle();

  if (fetchErr) {
    throw createAdminError(`Não foi possível consultar o registro: ${fetchErr.message}`);
  }
  if (!potholeRow) {
    throw createAdminError('Registro de problema na via não encontrado ou já excluído.');
  }

  const { data: updateRows } = await supabase
    .from('pothole_updates')
    .select('id, thumb_url, full_url')
    .eq('pothole_id', potholeId);

  const urlsToRemove = [potholeRow.thumb_url, potholeRow.full_url];
  if (Array.isArray(updateRows)) {
    for (const u of updateRows) {
      urlsToRemove.push(u.thumb_url, u.full_url);
    }
  }

  const removedFilesCount = await removeStorageUrls(urlsToRemove);

  const { error: deleteErr } = await supabase.from('potholes').delete().eq('id', potholeId);
  if (deleteErr) {
    throw createAdminError(`Não foi possível excluir o registro no banco: ${deleteErr.message}`);
  }

  await writeAdminAuditLog(adminUser.id, 'DELETE_POTHOLE', 'pothole', potholeId, {
    target_nickname: potholeRow.is_anonymous
      ? 'Usuário Anônimo'
      : potholeRow.author_nickname || 'Cidadão',
    removedFilesCount,
    updatesCount: Array.isArray(updateRows) ? updateRows.length : 0,
  });
  await recordDiagnosticEvent('ADMIN', 'Registro e fotos removidos por moderação', {
    removedFilesCount,
  });

  return { potholeId, removedFilesCount };
}

/**
 * Exclui uma única atualização/comentário de buraco e suas fotos no Storage.
 */
export async function adminDeletePotholeUpdate(updateId) {
  if (!updateId) throw createAdminError('ID do comentário inválido.');
  const adminUser = await requireAdminSession();

  const { data: updateRow, error: fetchErr } = await supabase
    .from('pothole_updates')
    .select('id, pothole_id, thumb_url, full_url')
    .eq('id', updateId)
    .maybeSingle();

  if (fetchErr) {
    throw createAdminError(`Não foi possível consultar o comentário: ${fetchErr.message}`);
  }
  if (!updateRow) {
    throw createAdminError('Comentário/atualização não encontrado ou já excluído.');
  }

  const removedFilesCount = await removeStorageUrls([updateRow.thumb_url, updateRow.full_url]);

  const { error: deleteErr } = await supabase
    .from('pothole_updates')
    .delete()
    .eq('id', updateId);
  if (deleteErr) {
    throw createAdminError(`Falha ao excluir comentário no banco: ${deleteErr.message}`);
  }

  await writeAdminAuditLog(adminUser.id, 'DELETE_UPDATE', 'pothole_update', updateId, {
    potholeId: updateRow.pothole_id,
    removedFilesCount,
  });
  await recordDiagnosticEvent('ADMIN', 'Comentário/atualização removido por moderação', {
    removedFilesCount,
  });

  return { updateId, potholeId: updateRow.pothole_id, removedFilesCount };
}

/**
 * Remove apenas o perfil público (`public.profiles`) de um usuário, com trava de autoexclusão.
 */
export async function adminDeleteProfile(targetUserId) {
  if (!targetUserId) throw createAdminError('ID do perfil inválido.');
  const adminUser = await requireAdminSession();

  if (targetUserId === adminUser.id) {
    throw createAdminError('Operação bloqueada: você não pode apagar o próprio perfil de administrador.');
  }

  const { data: targetProfile } = await supabase
    .from('profiles')
    .select('nickname')
    .eq('id', targetUserId)
    .maybeSingle();

  const { error } = await supabase.from('profiles').delete().eq('id', targetUserId);
  if (error) {
    throw createAdminError(`Falha ao apagar perfil: ${error.message}`);
  }

  await writeAdminAuditLog(adminUser.id, 'DELETE_PROFILE', 'profile', targetUserId, {
    target_nickname: targetProfile?.nickname || null,
  });
  await recordDiagnosticEvent('ADMIN', 'Perfil público removido por moderação');
  return true;
}

/**
 * Exclui a conta completa do usuário em `auth.users` (e cascata em `profiles`) via RPC SECURITY DEFINER.
 */
export async function adminDeleteFullAccount(targetUserId) {
  if (!targetUserId) throw createAdminError('ID da conta inválido.');
  const adminUser = await requireAdminSession();

  if (targetUserId === adminUser.id) {
    throw createAdminError(
      'Operação bloqueada: você não pode excluir a própria conta de administrador.'
    );
  }

  const { error } = await supabase.rpc('admin_delete_user_account', {
    target_user_id: targetUserId,
  });

  if (error) {
    throw createAdminError(`Falha ao excluir conta completa: ${error.message}`);
  }

  await recordDiagnosticEvent('ADMIN', 'Conta completa excluída via RPC administrativa');
  return true;
}

/**
 * Exige ou cancela a troca obrigatória de senha no próximo login de um usuário via RPC SECURITY DEFINER.
 */
export async function adminSetForcePasswordChange(targetUserId, required = true) {
  if (!targetUserId) throw createAdminError('ID da conta inválido.');

  await requireAdminSession();

  const flag = Boolean(required);
  const { error } = await supabase.rpc('admin_set_force_password_change', {
    target_user_id: targetUserId,
    required: flag,
  });

  if (error) {
    if (isMissingRpcError(error, 'admin_set_force_password_change')) {
      throw createAdminError(
        'Função admin_set_force_password_change não encontrada no Supabase. Execute a migração 20261208_ranking_notifications_admin_test_and_force_pw_reset.sql no SQL Editor.'
      );
    }
    throw createAdminError(
      `Falha ao atualizar exigência de troca de senha: ${error.message}`
    );
  }

  await recordDiagnosticEvent(
    'ADMIN',
    flag
      ? 'Troca obrigatória de senha ativada para próximo login'
      : 'Troca obrigatória de senha cancelada pelo administrador'
  );
  return true;
}

/**
 * Envia uma notificação de teste (Ranking/Troféu ou Atividade/Sininho) para qualquer usuário via RPC SECURITY DEFINER.
 */
export async function adminSendTestNotification({
  targetUserId = null,
  sendToAll = false,
  notifType = 'ranking',
  customMessage = '',
  customTitle = '',
} = {}) {
  const isBroadcast = Boolean(sendToAll);
  if (!isBroadcast && !targetUserId) {
    throw createAdminError('Selecione um usuário destinatário.');
  }

  await requireAdminSession();

  const normalizedType = ['ranking', 'comment', 'status'].includes(notifType)
    ? notifType
    : 'ranking';
  const cleanMsg = String(customMessage || '').trim();
  const cleanTitle = String(customTitle || '').trim();

  const { data, error } = await supabase.rpc('admin_send_test_notification', {
    target_user_id: isBroadcast ? null : targetUserId,
    notif_type: normalizedType,
    custom_message: cleanMsg || null,
    custom_title: cleanTitle || null,
    send_to_all: isBroadcast,
  });

  if (error) {
    if (isMissingRpcError(error, 'admin_send_test_notification')) {
      throw createAdminError(
        'Função admin_send_test_notification não encontrada no Supabase. Execute a migração 20261208_ranking_notifications_admin_test_and_force_pw_reset.sql no SQL Editor.'
      );
    }
    throw createAdminError(`Falha ao enviar notificação de teste: ${error.message}`);
  }

  await recordDiagnosticEvent('ADMIN', 'Notificação de teste enviada via Painel Admin', {
    targetUserId,
    notifType: normalizedType,
  });
  return { notificationId: data || null };
}

/**
 * Concede ou remove privilégios de administrador de um usuário via RPC SECURITY DEFINER.
 */
export async function adminSetUserAdminRole(targetUserId, makeAdmin) {
  if (!targetUserId) throw createAdminError('ID do usuário inválido.');
  const adminUser = await requireAdminSession();

  if (!makeAdmin && targetUserId === adminUser.id) {
    throw createAdminError('Operação bloqueada: você não pode remover seu próprio acesso de administrador.');
  }

  const { error } = await supabase.rpc('admin_set_admin_role', {
    target_user_id: targetUserId,
    make_admin: Boolean(makeAdmin),
  });

  if (error) {
    if (isMissingRpcError(error, 'admin_set_admin_role')) {
      throw createAdminError(
        'Função admin_set_admin_role não encontrada no Supabase. Execute o script atualizado supabase/schema.sql no SQL Editor.'
      );
    }
    throw createAdminError(`Falha ao atualizar privilégios administrativos: ${error.message}`);
  }

  await recordDiagnosticEvent(
    'ADMIN',
    makeAdmin ? 'Privilégios de admin concedidos' : 'Privilégios de admin removidos'
  );
  return true;
}

/**
 * Bloqueia ou desbloqueia um usuário via RPC SECURITY DEFINER.
 */
export async function adminSetUserBlocked(targetUserId, blocked) {
  if (!targetUserId) throw createAdminError('ID do usuário inválido.');
  const adminUser = await requireAdminSession();

  if (targetUserId === adminUser.id) {
    throw createAdminError('Operação bloqueada: você não pode bloquear a própria conta administrativa.');
  }

  const { error } = await supabase.rpc('admin_set_user_blocked', {
    target_user_id: targetUserId,
    blocked: Boolean(blocked),
  });

  if (error) {
    if (isMissingRpcError(error, 'admin_set_user_blocked')) {
      throw createAdminError(
        'Função admin_set_user_blocked não encontrada no Supabase. Execute o script atualizado supabase/schema.sql no SQL Editor.'
      );
    }
    throw createAdminError(`Falha ao atualizar bloqueio do usuário: ${error.message}`);
  }

  await recordDiagnosticEvent(
    'ADMIN',
    blocked ? 'Usuário bloqueado por moderação' : 'Usuário desbloqueado por moderação'
  );
  return true;
}

export function formatAdminRealAuthorLabel(identity, fallbackUserId = null) {
  if (identity?.nickname && identity?.email) {
    return `Postado como Anônimo • Autor real: ${identity.nickname} (${identity.email})`;
  }
  if (identity?.nickname) {
    return `Postado como Anônimo • Autor real: ${identity.nickname}`;
  }
  if (fallbackUserId) {
    const uidStr = String(fallbackUserId);
    const shortUid = uidStr.length > 12 ? `${uidStr.slice(0, 8)}…` : uidStr;
    return `Postado como Anônimo • Autor real: UID ${shortUid}`;
  }
  return 'Postado como Anônimo • Autor real indisponível (registro antigo)';
}

/**
 * Resolve identidades reais (apelido + e-mail) para moderação administrativa via RPC SECURITY DEFINER,
 * com fallback seguro para `public.profiles` caso a RPC ainda não tenha sido aplicada.
 */
export async function fetchAdminUserIdentitiesMap() {
  await requireAdminSession();
  const map = {};

  try {
    const { data, error } = await supabase.rpc('admin_get_user_identities');
    if (!error && Array.isArray(data)) {
      for (const row of data) {
        if (!row?.user_id) continue;
        map[row.user_id] = {
          userId: row.user_id,
          email: row.email || null,
          nickname: row.nickname || 'Cidadão',
          forcePasswordChange: Boolean(row.force_password_change),
        };
      }
      return map;
    }
  } catch {
    // Fallback para tabela profiles abaixo
  }

  try {
    const { data: profiles } = await supabase.from('profiles').select('id, nickname');
    if (Array.isArray(profiles)) {
      for (const p of profiles) {
        if (!p?.id) continue;
        map[p.id] = {
          userId: p.id,
          email: null,
          nickname: p.nickname || 'Cidadão',
          forcePasswordChange: false,
        };
      }
    }
  } catch {
    // Mantém mapa vazio sem interromper a listagem administrativa
  }

  return map;
}

export async function fetchAdminPotholes(limit = 100) {
  await requireAdminSession();
  const baseCols =
    'id, user_id, author_nickname, is_anonymous, latitude, longitude, street_address, comment, status, thumb_url, full_url, confirmations, created_at';
  const extCols = `${baseCols}, resolved_at`;

  const [potholesRes, identitiesMap] = await Promise.all([
    supabase
      .from('potholes')
      .select(extCols)
      .order('created_at', { ascending: false })
      .limit(limit),
    fetchAdminUserIdentitiesMap(),
  ]);

  let { data, error } = potholesRes;
  if (error && (error.code === '42703' || String(error.message || '').includes('resolved_at'))) {
    ({ data, error } = await supabase
      .from('potholes')
      .select(baseCols)
      .order('created_at', { ascending: false })
      .limit(limit));
  }

  if (error) throw createAdminError(`Erro ao carregar registros: ${error.message}`);
  const rows = Array.isArray(data) ? data : [];
  const pendingSummary = await fetchPendingReviewsSummaryByPotholeIds(
    rows.map((row) => row.id).filter(Boolean)
  ).catch(() => ({}));

  return rows.map((row) => ({
    ...row,
    pending_review_count: pendingSummary[row.id]?.count || 0,
    real_author: row.user_id ? identitiesMap[row.user_id] || null : null,
  }));
}

export async function fetchAdminUpdates(limit = 200) {
  await requireAdminSession();
  const [{ data, error }, identitiesMap] = await Promise.all([
    supabase
      .from('pothole_updates')
      .select(
        'id, pothole_id, user_id, author_nickname, is_anonymous, status, note, thumb_url, full_url, created_at'
      )
      .order('created_at', { ascending: false })
      .limit(limit),
    fetchAdminUserIdentitiesMap(),
  ]);

  if (error) throw createAdminError(`Erro ao carregar comentários: ${error.message}`);
  const rows = Array.isArray(data) ? data : [];
  return rows.map((row) => ({
    ...row,
    real_author: row.user_id ? identitiesMap[row.user_id] || null : null,
  }));
}

export async function fetchAdminProfiles(limit = 100) {
  await requireAdminSession();

  const [profilesRes, identitiesMap, adminsRes, blockedRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, nickname, created_at')
      .order('created_at', { ascending: false })
      .limit(limit),
    fetchAdminUserIdentitiesMap(),
    supabase
      .from('app_admins')
      .select('user_id')
      .then((res) => res)
      .catch(() => ({ data: null, error: true })),
    supabase
      .from('profiles')
      .select('id, is_blocked')
      .limit(limit)
      .then((res) => res)
      .catch(() => ({ data: null, error: true })),
  ]);

  if (profilesRes.error) throw createAdminError(`Erro ao carregar perfis: ${profilesRes.error.message}`);

  const adminSet = new Set(
    !adminsRes?.error && Array.isArray(adminsRes?.data)
      ? adminsRes.data.map((r) => r.user_id).filter(Boolean)
      : []
  );
  const blockedMap = {};
  if (!blockedRes?.error && Array.isArray(blockedRes?.data)) {
    for (const r of blockedRes.data) {
      if (r?.id) blockedMap[r.id] = Boolean(r.is_blocked);
    }
  }

  const rows = Array.isArray(profilesRes.data) ? profilesRes.data : [];
  return rows.map((row) => ({
    ...row,
    email: identitiesMap[row.id]?.email || null,
    is_admin: adminSet.has(row.id),
    is_blocked: Boolean(blockedMap[row.id]),
    force_password_change: Boolean(identitiesMap[row.id]?.forcePasswordChange),
  }));
}

export async function fetchAdminAuditLogs(limit = 50) {
  await requireAdminSession();
  const { data, error } = await supabase
    .from('admin_audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw createAdminError(`Erro ao carregar auditoria: ${error.message}`);
  return Array.isArray(data) ? data : [];
}

/**
 * Carrega em paralelo todos os dados do Painel Administrativo para contagens das abas e visão Master-Detail.
 */
export async function fetchAppTelemetryLogs(limit = 150) {
  await requireAdminSession();

  const { data, error } = await supabase
    .from('app_telemetry_logs')
    .select(
      'id, created_at, category, severity, event_code, message, user_id, masked_email, platform, app_version, metadata'
    )
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    const code = String(error.code || '').toUpperCase();
    const msg = String(error.message || '').toLowerCase();
    if (
      code === '42P01' ||
      code === 'PGRST205' ||
      msg.includes('app_telemetry_logs')
    ) {
      return [];
    }
    throw createAdminError(`Erro ao carregar logs do aplicativo: ${error.message}`);
  }

  return Array.isArray(data) ? data : [];
}

export async function fetchAdminPanelSnapshot() {
  await requireAdminSession();
  const [profiles, potholes, updates, auditLogs, telemetryLogs] = await Promise.all([
    fetchAdminProfiles(100),
    fetchAdminPotholes(100),
    fetchAdminUpdates(200),
    fetchAdminAuditLogs(80),
    fetchAppTelemetryLogs(150),
  ]);
  return { profiles, potholes, updates, auditLogs, telemetryLogs };
}

/**
 * Promove uma atualização comunitária (`pothole_updates`) para um relato independente em `public.potholes`.
 */
export async function adminPromoteUpdateToPothole({
  updateId,
  latitude,
  longitude,
  streetAddress,
  status = 'open',
  comment = '',
}) {
  if (!updateId) throw createAdminError('ID da atualização inválido.');
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw createAdminError('Selecione um ponto válido no mapa para promover a foto.');
  }

  await requireAdminSession();

  const { data, error } = await supabase.rpc('admin_promote_update_to_pothole', {
    target_update_id: updateId,
    new_latitude: Number(latitude),
    new_longitude: Number(longitude),
    new_street_address: String(streetAddress || '').trim(),
    new_status: status === 'fixed' ? 'fixed' : 'open',
    new_comment: String(comment || '').trim(),
  });

  if (error) {
    if (isMissingRpcError(error, 'admin_promote_update_to_pothole')) {
      throw createAdminError(
        'Função admin_promote_update_to_pothole não encontrada no Supabase. Execute o script atualizado supabase/schema.sql no SQL Editor.'
      );
    }
    throw createAdminError(`Falha ao promover atualização: ${error.message}`);
  }

  await recordDiagnosticEvent('ADMIN', 'Atualização promovida para novo relato independente', {
    newPotholeId: data || null,
  });

  return { newPotholeId: data || null };
}

/**
 * Busca no Storage (`originals/`) uma foto órfã cujo horário coincide com a criação do relato pai
 * (útil quando atualizações posteriores sobrescreveram `thumb_url`/`full_url` do relato original).
 */
export async function findRecoveredOriginalPhotoForPothole(
  pothole,
  allPotholes = [],
  allUpdates = []
) {
  if (!pothole?.id || !pothole?.created_at || !isSupabaseConfigured() || !supabase) {
    return null;
  }

  const targetTs = Date.parse(pothole.created_at);
  if (!Number.isFinite(targetTs)) return null;

  try {
    const { data: files, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .list('originals', { limit: 300, sortBy: { column: 'created_at', order: 'desc' } });

    if (error || !Array.isArray(files) || files.length === 0) {
      return null;
    }

    const usedNames = new Set();
    for (const item of allPotholes) {
      const path = extractStoragePathFromUrl(item?.full_url);
      const name = path ? path.split('/').pop() : null;
      if (name) usedNames.add(name);
    }
    for (const upd of allUpdates) {
      const path = extractStoragePathFromUrl(upd?.full_url);
      const name = path ? path.split('/').pop() : null;
      if (name) usedNames.add(name);
    }

    let bestMatch = null;
    let bestDiff = Infinity;
    const MAX_WINDOW_MS = 15000;

    for (const f of files) {
      if (!f?.name || usedNames.has(f.name) || !f.created_at) continue;
      const fTs = Date.parse(f.created_at);
      if (!Number.isFinite(fTs)) continue;
      const diff = Math.abs(fTs - targetTs);
      if (diff <= MAX_WINDOW_MS && diff < bestDiff) {
        bestDiff = diff;
        bestMatch = f;
      }
    }

    if (!bestMatch) return null;

    const { data: thumbPub } = supabase.storage
      .from(STORAGE_BUCKET)
      .getPublicUrl(`thumbs/${bestMatch.name}`);
    const { data: fullPub } = supabase.storage
      .from(STORAGE_BUCKET)
      .getPublicUrl(`originals/${bestMatch.name}`);

    if (!thumbPub?.publicUrl || !fullPub?.publicUrl) return null;

    return {
      fileName: bestMatch.name,
      thumbUrl: thumbPub.publicUrl,
      fullUrl: fullPub.publicUrl,
      createdAt: bestMatch.created_at,
    };
  } catch {
    return null;
  }
}

/**
 * Restaura a foto original (pré-sobrescrita) em `public.potholes` e opcionalmente redefine status/confirmações.
 */
export async function adminRestorePotholeOriginalPhoto(
  potholeId,
  { thumbUrl, fullUrl, resetStatusOpen = true, remainingUpdatesCount = null }
) {
  if (!potholeId) throw createAdminError('ID do registro inválido.');
  if (!thumbUrl || !fullUrl) {
    throw createAdminError('URLs da foto original inválidas.');
  }

  const adminUser = await requireAdminSession();

  const patch = {
    thumb_url: thumbUrl,
    full_url: fullUrl,
  };
  if (resetStatusOpen) {
    patch.status = 'open';
  }
  if (remainingUpdatesCount !== null && Number.isFinite(Number(remainingUpdatesCount))) {
    patch.confirmations = Math.max(1, 1 + Number(remainingUpdatesCount));
  }

  const { error } = await supabase.from('potholes').update(patch).eq('id', potholeId);
  if (error) {
    throw createAdminError(`Falha ao restaurar foto original: ${error.message}`);
  }

  await writeAdminAuditLog(adminUser.id, 'RESTORE_POTHOLE_PHOTO', 'pothole', potholeId, {
    thumbUrl,
    fullUrl,
    resetStatusOpen,
  });
  await recordDiagnosticEvent('ADMIN', 'Foto original restaurada no relato pai');

  return true;
}
