import { FontAwesome6 } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useAppSettings } from '../../context/AppSettingsContext';
import { formatDateTimePtBr } from '../../services/potholeSeedService';
import { SecondaryButton } from '../../../components/common/Buttons';

function isWithinHours(iso, hours) {
  const ts = Date.parse(iso || '');
  if (!Number.isFinite(ts)) return false;
  return Date.now() - ts <= hours * 3600 * 1000;
}

function isSameLocalDay(iso) {
  const ts = Date.parse(iso || '');
  if (!Number.isFinite(ts)) return false;
  const d = new Date(ts);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

function formatPlatformLabel(platform) {
  if (platform === 'android_apk') return 'APK Android';
  if (platform === 'web_mobile') return 'Web Celular';
  if (platform === 'web_desktop') return 'Web Desktop';
  if (platform === 'ios') return 'iOS';
  return platform || 'Desconhecido';
}

export function AdminOverviewView({
  profiles = [],
  potholes = [],
  telemetryLogs = [],
  isDesktopLayout = false,
  onNavigateTab,
}) {
  const { colors, radiusCard, radiusInput, borderWidth, cardShadow, typography } = useAppSettings();
  const { height: windowHeight } = useWindowDimensions();
  const desktopListMaxHeight = Math.max(300, Math.round(windowHeight * 0.58));

  const stats = useMemo(() => {
    const reportsToday = potholes.filter((p) => isSameLocalDay(p.created_at)).length;
    const pendingReviews = potholes.filter(
      (p) => p.status !== 'fixed' && (Number(p.pending_review_count) || 0) > 0
    ).length;
    const authFails24h = telemetryLogs.filter(
      (l) =>
        (l.category === 'auth_fail' || l.category === 'signup_err') &&
        isWithinHours(l.created_at, 24)
    ).length;

    const platformCounts = { android_apk: 0, web_mobile: 0, web_desktop: 0 };
    for (const l of telemetryLogs) {
      if (l.platform === 'android_apk') platformCounts.android_apk += 1;
      else if (l.platform === 'web_mobile') platformCounts.web_mobile += 1;
      else if (l.platform === 'web_desktop') platformCounts.web_desktop += 1;
    }
    const platformTotal =
      platformCounts.android_apk + platformCounts.web_mobile + platformCounts.web_desktop;

    const recentAlerts = telemetryLogs
      .filter((l) => l.severity === 'error' || l.severity === 'warning')
      .slice(0, 3);

    return {
      reportsToday,
      pendingReviews,
      authFails24h,
      totalUsers: profiles.length,
      platformCounts,
      platformTotal,
      recentAlerts,
    };
  }, [profiles, potholes, telemetryLogs]);

  const kpis = [
    {
      label: 'Relatos Hoje',
      value: stats.reportsToday,
      sub: `${potholes.length} no total`,
      color: colors.primary,
      onPress: () => onNavigateTab?.('moderation'),
    },
    {
      label: 'Fila de Revisão',
      value: stats.pendingReviews,
      sub: 'Aguardando admin',
      color: stats.pendingReviews > 0 ? colors.warning : colors.success,
      onPress: () => onNavigateTab?.('moderation'),
    },
    {
      label: 'Falhas Login/Cad. (24h)',
      value: stats.authFails24h,
      sub: 'Login & Cadastro',
      color: stats.authFails24h > 0 ? colors.danger : colors.success,
      onPress: () => onNavigateTab?.('logs'),
    },
    {
      label: 'Usuários Cadastrados',
      value: stats.totalUsers,
      sub: `${profiles.filter((p) => p.is_blocked).length} bloqueado(s)`,
      color: colors.text,
      onPress: () => onNavigateTab?.('users'),
    },
  ];

  const platformRows = [
    { key: 'android_apk', label: 'APK Android', color: colors.primary },
    { key: 'web_mobile', label: 'Web Celular', color: colors.success },
    { key: 'web_desktop', label: 'Web Desktop', color: colors.warning },
  ];

  return (
    <View style={styles.stack}>
      <View style={isDesktopLayout ? styles.kpiGridDesktop : styles.kpiGridMobile}>
        {kpis.map((k) => (
          <Pressable
            key={k.label}
            onPress={k.onPress}
            style={({ pressed }) => [
              styles.kpiCard,
              isDesktopLayout ? styles.kpiCardDesktop : styles.kpiCardMobile,
              cardShadow,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                borderWidth,
                borderRadius: radiusCard,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Text numberOfLines={1} style={[styles.kpiLabel, { color: colors.textSecondary }]}>
              {k.label}
            </Text>
            <Text
              style={[styles.kpiValue, { color: k.color, fontVariant: typography.fontVariant }]}
            >
              {k.value}
            </Text>
            <Text numberOfLines={1} style={[styles.kpiSub, { color: colors.textMuted }]}>
              {k.sub}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={isDesktopLayout ? styles.overviewSplitDesktop : styles.stack}>
        <View
          style={[
            styles.panelCard,
            isDesktopLayout ? styles.flexOne : null,
            cardShadow,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth,
              borderRadius: radiusCard,
            },
          ]}
        >
          <View style={styles.cardHeaderRow}>
            <FontAwesome6 name="mobile-screen-button" size={14} color={colors.primary} />
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Uso por Plataforma (Telemetria)
            </Text>
          </View>
          {stats.platformTotal === 0 ? (
            <Text style={[styles.mutedText, { color: colors.textSecondary }]}>
              Eventos de uso aparecerão aqui conforme logins e ações forem registrados.
            </Text>
          ) : (
            <View style={styles.platformBars}>
              {platformRows.map((row) => {
                const count = stats.platformCounts[row.key] || 0;
                const pct = Math.round((count / stats.platformTotal) * 100);
                return (
                  <View key={row.key} style={styles.platformBarItem}>
                    <View style={styles.platformBarLabels}>
                      <Text style={[styles.platformLabel, { color: colors.text }]}>
                        {row.label}
                      </Text>
                      <Text
                        style={[
                          styles.platformPct,
                          { color: colors.textSecondary, fontVariant: typography.fontVariant },
                        ]}
                      >
                        {count} ({pct}%)
                      </Text>
                    </View>
                    <View style={[styles.barTrack, { backgroundColor: colors.surfaceMuted }]}>
                      <View
                        style={[
                          styles.barFill,
                          { backgroundColor: row.color, width: `${Math.max(4, pct)}%` },
                        ]}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        <View
          style={[
            styles.panelCard,
            isDesktopLayout ? styles.flexOne : null,
            cardShadow,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth,
              borderRadius: radiusCard,
            },
          ]}
        >
          <View style={styles.cardHeaderRow}>
            <FontAwesome6 name="triangle-exclamation" size={14} color={colors.warning} />
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Alertas Recentes (Auth & Erros)
            </Text>
          </View>
          {stats.recentAlerts.length === 0 ? (
            <Text style={[styles.mutedText, { color: colors.textSecondary }]}>
              Nenhum alerta ou falha recente registrada.
            </Text>
          ) : (
            <View style={styles.alertsList}>
              {stats.recentAlerts.map((a) => (
                <Pressable
                  key={a.id}
                  onPress={() => onNavigateTab?.('logs')}
                  style={[
                    styles.alertRow,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      borderRadius: radiusInput,
                    },
                  ]}
                >
                  <Text numberOfLines={1} style={[styles.alertTitle, { color: colors.text }]}>
                    {a.event_code}: {a.message}
                  </Text>
                  <Text style={[styles.alertMeta, { color: colors.textMuted }]}>
                    {formatPlatformLabel(a.platform)} • {formatDateTimePtBr(a.created_at)}
                    {a.masked_email ? ` • ${a.masked_email}` : ''}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

function parseLogMetadata(raw) {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return {};
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
      if (typeof parsed === 'string' && parsed.trim()) {
        return { summary: parsed.trim() };
      }
    } catch {
      return { summary: trimmed };
    }
  }
  return {};
}

const LOG_BADGE_LABELS = {
  ADMIN_TEST_NOTIFICATION: 'Teste Notif.',
  ADMIN_BROADCAST_NOTIFICATION: 'Aviso Geral',
  FORCE_PASSWORD_CHANGE_ENABLED: 'Troca Senha',
  FORCE_PASSWORD_CHANGE_CLEARED: 'Senha Liberada',
  DELETE_POTHOLE: 'Exclusão Relato',
  DELETE_UPDATE: 'Exclusão Foto',
  DELETE_PROFILE: 'Apagar Perfil',
  DELETE_FULL_ACCOUNT: 'Excluir Conta',
  DELETE_ACCOUNT: 'Excluir Conta',
  GRANT_ADMIN: 'Admin +',
  REVOKE_ADMIN: 'Admin -',
  BLOCK_USER: 'Bloqueio',
  UNBLOCK_USER: 'Desbloqueio',
  PROMOTE_UPDATE_TO_POTHOLE: 'Promoção Foto',
  RESTORE_POTHOLE_PHOTO: 'Restauração Foto',
  LOGIN_SUCCESS: 'Login OK',
  LOGIN_FAILED: 'Falha Login',
  SIGNUP_SUCCESS: 'Cadastro OK',
  SIGNUP_ERROR: 'Erro Cadastro',
  STORAGE_UPLOAD_ERROR: 'Erro Upload',
};

function formatShortLogBadge(code) {
  const key = String(code || '').trim();
  return LOG_BADGE_LABELS[key] || key || 'Evento';
}

function formatMetadataRows(metadata, profileNameMap, shortId) {
  const obj = parseLogMetadata(metadata);
  const rows = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined || v === '') continue;
    if (k === 'notif_type' || k === 'notifType') {
      rows.push({
        label: 'Canal',
        value: v === 'ranking' ? 'Ranking Semanal (Troféu)' : 'Atividade / Comentário (Sininho)',
      });
    } else if (k === 'target_user_id' || k === 'targetUserId') {
      rows.push({
        label: 'Destinatário',
        value: profileNameMap[v] || shortId(v),
      });
    } else if (k === 'send_to_all' || k === 'sendToAll') {
      rows.push({
        label: 'Alcance',
        value: v ? 'Todos os usuários (Broadcast)' : 'Usuário específico',
      });
    } else if (k === 'removedFilesCount') {
      rows.push({ label: 'Arquivos removidos', value: String(v) });
    } else if (k === 'updatesCount') {
      rows.push({ label: 'Atualizações vinculadas', value: String(v) });
    } else if (k === 'isAdmin') {
      rows.push({ label: 'Privilégio', value: v ? 'Administrador' : 'Cidadão' });
    } else if (k === 'rawCode' || k === 'rawMessage') {
      rows.push({ label: 'Detalhe técnico', value: String(v) });
    } else if (k === 'target_nickname' || k === 'targetNickname') {
      rows.push({ label: 'Perfil afetado', value: String(v) });
    } else if (k === 'target_masked_email' || k === 'targetMaskedEmail') {
      rows.push({ label: 'Conta afetada', value: String(v) });
    } else if (k === 'summary') {
      rows.push({ label: 'Resumo', value: String(v) });
    } else if (k === 'required') {
      rows.push({ label: 'Troca obrigatória', value: v ? 'Ativada' : 'Cancelada' });
    } else if (k === 'customTitle' || k === 'title') {
      rows.push({ label: 'Título', value: String(v) });
    } else {
      rows.push({ label: k, value: typeof v === 'object' ? JSON.stringify(v) : String(v) });
    }
  }
  return rows;
}

const LOG_FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'auth_fail', label: 'Falhas Login' },
  { id: 'signup_err', label: 'Erros Cadastro' },
  { id: 'auth_ok', label: 'Logins OK' },
  { id: 'app_err', label: 'Erros App' },
  { id: 'admin', label: 'Ações Admin' },
];

export function AdminLogsView({
  telemetryLogs = [],
  auditLogs = [],
  profiles = [],
  isDesktopLayout = false,
  userFilterId = null,
  onClearUserFilter,
  formatActionLabel,
  shortId,
}) {
  const { colors, radiusCard, radiusInput, borderWidth, cardShadow, typography } = useAppSettings();
  const { height: windowHeight } = useWindowDimensions();
  const desktopListMaxHeight = Math.max(300, Math.round(windowHeight * 0.58));
  const [filterCat, setFilterCat] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedLogId, setSelectedLogId] = useState(null);

  const profileNameMap = useMemo(() => {
    const map = {};
    for (const p of profiles) {
      if (p?.id) map[p.id] = p.nickname || shortId(p.id);
    }
    return map;
  }, [profiles, shortId]);

  const unifiedLogs = useMemo(() => {
    const items = [];
    for (const t of telemetryLogs) {
      const catGroup =
        t.category === 'upload_err' || t.category === 'gps_err' || t.category === 'camera_err'
          ? 'app_err'
          : t.category;
      items.push({
        id: `tel_${t.id}`,
        source: 'telemetry',
        category: catGroup,
        rawCategory: t.category,
        severity: t.severity || 'info',
        code: t.event_code || 'EVENTO',
        message: t.message || t.event_code,
        userId: t.user_id || null,
        maskedEmail: t.masked_email || null,
        platform: formatPlatformLabel(t.platform),
        appVersion: t.app_version || '-',
        createdAt: t.created_at,
        metadata: parseLogMetadata(t.metadata),
      });
    }
    for (const a of auditLogs) {
      const parsedDetails = parseLogMetadata(a.details);
      items.push({
        id: `aud_${a.id}`,
        source: 'audit',
        category: 'admin',
        rawCategory: 'admin',
        severity: 'info',
        code: a.action || 'ADMIN_ACTION',
        message: formatActionLabel ? formatActionLabel(a.action) : a.action,
        actorId: a.admin_user_id || a.actor_id || null,
        userId: a.target_id || a.admin_user_id || null,
        targetId: a.target_id || null,
        targetType: a.target_type || null,
        targetNickname: parsedDetails.target_nickname || parsedDetails.targetNickname || null,
        targetMaskedEmail:
          parsedDetails.target_masked_email || parsedDetails.targetMaskedEmail || null,
        maskedEmail: null,
        platform: 'Admin',
        appVersion: '-',
        createdAt: a.created_at,
        metadata: parsedDetails,
      });
    }
    items.sort((x, y) => (Date.parse(y.createdAt || 0) || 0) - (Date.parse(x.createdAt || 0) || 0));
    return items;
  }, [telemetryLogs, auditLogs, formatActionLabel]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unifiedLogs.filter((item) => {
      if (filterCat !== 'all' && item.category !== filterCat) return false;
      if (userFilterId && item.userId !== userFilterId && item.targetId !== userFilterId) {
        return false;
      }
      if (!q) return true;
      return (
        String(item.message || '').toLowerCase().includes(q) ||
        String(item.code || '').toLowerCase().includes(q) ||
        String(item.maskedEmail || '').toLowerCase().includes(q) ||
        String(item.targetNickname || '').toLowerCase().includes(q) ||
        String(item.targetMaskedEmail || '').toLowerCase().includes(q) ||
        String(item.platform || '').toLowerCase().includes(q)
      );
    });
  }, [unifiedLogs, filterCat, userFilterId, search]);

  const selectedLog = useMemo(
    () => filteredLogs.find((i) => i.id === selectedLogId) || (isDesktopLayout ? filteredLogs[0] : null),
    [filteredLogs, selectedLogId, isDesktopLayout]
  );

  const handleExportLogs = async () => {
    const payload = JSON.stringify(filteredLogs.slice(0, 100), null, 2);
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof Blob !== 'undefined') {
      const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `olho-na-via-logs-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return;
    }
    await Share.share({
      title: 'Logs Olho na Via',
      message: payload.slice(0, 4000),
    });
  };

  const getBadgeMeta = (item) => {
    const shortLabel = formatShortLogBadge(item.code);
    if (item.category === 'signup_err' || item.category === 'app_err') {
      return { bg: colors.dangerSoft, fg: colors.danger, label: shortLabel };
    }
    if (item.category === 'auth_fail') {
      return { bg: 'rgba(217, 119, 6, 0.16)', fg: colors.warning, label: shortLabel };
    }
    if (item.category === 'auth_ok') {
      return { bg: colors.successSoft, fg: colors.success, label: shortLabel };
    }
    return { bg: colors.accentSoft, fg: colors.primary, label: shortLabel };
  };

  return (
    <View style={styles.stack}>
      <View style={styles.logsToolbar}>
        <View
          style={[
            styles.searchWrap,
            styles.flexOne,
            {
              backgroundColor: colors.inputBackground,
              borderColor: colors.border,
              borderWidth,
              borderRadius: radiusInput,
            },
          ]}
        >
          <FontAwesome6 name="magnifying-glass" size={13} color={colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Buscar código, erro, e-mail mascarado ou plataforma..."
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.text }]}
          />
          {search ? (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <FontAwesome6 name="xmark" size={13} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
        <SecondaryButton
          compact
          label="Exportar"
          icon="file-export"
          disabled={filteredLogs.length === 0}
          onPress={handleExportLogs}
        />
      </View>

      {userFilterId ? (
        <View
          style={[
            styles.activeFilterBanner,
            {
              backgroundColor: colors.accentSoft,
              borderColor: colors.primary,
              borderRadius: radiusInput,
            },
          ]}
        >
          <Text style={[styles.activeFilterText, { color: colors.primary }]}>
            Filtrando usuário: {profileNameMap[userFilterId] || shortId(userFilterId)}
          </Text>
          <Pressable onPress={onClearUserFilter} hitSlop={8}>
            <Text style={[styles.clearFilterText, { color: colors.primary }]}>Limpar</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.filterPillsRow}>
        {LOG_FILTERS.map((f) => {
          const active = filterCat === f.id;
          return (
            <Pressable
              key={f.id}
              onPress={() => setFilterCat(f.id)}
              style={[
                styles.filterPill,
                {
                  backgroundColor: active ? colors.primary : colors.surfaceMuted,
                  borderColor: active ? colors.primary : colors.border,
                  borderRadius: radiusInput,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterPillText,
                  { color: active ? colors.primaryText : colors.textSecondary },
                ]}
              >
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {filteredLogs.length === 0 ? (
        <View
          style={[
            styles.panelCard,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth,
              borderRadius: radiusCard,
            },
          ]}
        >
          <Text style={[styles.mutedText, { color: colors.textSecondary }]}>
            Nenhum registro de log encontrado para este filtro.
          </Text>
        </View>
      ) : (
        <View style={isDesktopLayout ? styles.logsSplitDesktop : styles.stack}>
          {isDesktopLayout ? (
            <ScrollView
              nestedScrollEnabled
              showsVerticalScrollIndicator
              style={[styles.logsListCol, { maxHeight: desktopListMaxHeight }]}
              contentContainerStyle={styles.stack}
            >
              {filteredLogs.map((item) => {
                const badge = getBadgeMeta(item);
                const isSelected = selectedLog?.id === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => setSelectedLogId(item.id)}
                    style={[
                      styles.logRowCard,
                      !isSelected ? cardShadow : null,
                      {
                        backgroundColor: colors.card,
                        borderColor: isSelected ? colors.primary : colors.border,
                        borderWidth: isSelected ? 1.5 : borderWidth,
                        borderRadius: radiusCard,
                      },
                    ]}
                  >
                    <View style={styles.logRowTop}>
                      <View style={[styles.logBadge, { backgroundColor: badge.bg }]}>
                        <Text numberOfLines={1} style={[styles.logBadgeText, { color: badge.fg }]}>
                          {badge.label}
                        </Text>
                      </View>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.logMeta,
                          { color: colors.textMuted, fontVariant: typography.fontVariant },
                        ]}
                      >
                        {item.platform} • {formatDateTimePtBr(item.createdAt)}
                      </Text>
                    </View>
                    <Text style={[styles.logMessage, { color: colors.text }]}>{item.message}</Text>
                    {item.source === 'audit' ? (
                      <Text style={[styles.logSub, { color: colors.textSecondary }]}>
                        {item.targetId || item.targetNickname
                          ? `Alvo: ${
                              item.targetNickname ||
                              profileNameMap[item.targetId] ||
                              (item.targetType === 'pothole'
                                ? `Relato #${shortId(item.targetId)}`
                                : `ID ${shortId(item.targetId)}`)
                            }${item.targetMaskedEmail ? ` (${item.targetMaskedEmail})` : ''}`
                          : ''}
                        {(item.targetId || item.targetNickname) && item.actorId ? ' • ' : ''}
                        {item.actorId
                          ? `Por: ${profileNameMap[item.actorId] || shortId(item.actorId)}`
                          : ''}
                      </Text>
                    ) : item.maskedEmail || item.userId ? (
                      <Text style={[styles.logSub, { color: colors.textSecondary }]}>
                        {item.maskedEmail ? `Conta: ${item.maskedEmail}` : ''}
                        {item.maskedEmail && item.userId ? ' • ' : ''}
                        {item.userId ? `Usuário: ${profileNameMap[item.userId] || shortId(item.userId)}` : ''}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : (
            <View style={styles.stack}>
              {filteredLogs.map((item) => {
                const badge = getBadgeMeta(item);
                const isSelected = selectedLog?.id === item.id;
                const detailRows = isSelected
                  ? formatMetadataRows(item.metadata, profileNameMap, shortId)
                  : [];
                return (
                <Pressable
                  key={item.id}
                  onPress={() => setSelectedLogId(isSelected && !isDesktopLayout ? null : item.id)}
                  style={[
                    styles.logRowCard,
                    !isSelected ? cardShadow : null,
                    {
                      backgroundColor: colors.card,
                      borderColor: isSelected ? colors.primary : colors.border,
                      borderWidth: isSelected ? 1.5 : borderWidth,
                      borderRadius: radiusCard,
                    },
                  ]}
                >
                  <View style={styles.logRowTop}>
                    <View style={[styles.logBadge, { backgroundColor: badge.bg }]}>
                      <Text numberOfLines={1} style={[styles.logBadgeText, { color: badge.fg }]}>
                        {badge.label}
                      </Text>
                    </View>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.logMeta,
                        { color: colors.textMuted, fontVariant: typography.fontVariant },
                      ]}
                    >
                      {item.platform} • {formatDateTimePtBr(item.createdAt)}
                    </Text>
                  </View>
                  <Text style={[styles.logMessage, { color: colors.text }]}>{item.message}</Text>
                  {item.source === 'audit' ? (
                    <Text style={[styles.logSub, { color: colors.textSecondary }]}>
                      {item.targetId || item.targetNickname
                        ? `Alvo: ${
                            item.targetNickname ||
                            profileNameMap[item.targetId] ||
                            (item.targetType === 'pothole'
                              ? `Relato #${shortId(item.targetId)}`
                              : `ID ${shortId(item.targetId)}`)
                          }${item.targetMaskedEmail ? ` (${item.targetMaskedEmail})` : ''}`
                        : ''}
                      {(item.targetId || item.targetNickname) && item.actorId ? ' • ' : ''}
                      {item.actorId
                        ? `Por: ${profileNameMap[item.actorId] || shortId(item.actorId)}`
                        : ''}
                    </Text>
                  ) : item.maskedEmail || item.userId ? (
                    <Text style={[styles.logSub, { color: colors.textSecondary }]}>
                      {item.maskedEmail ? `Conta: ${item.maskedEmail}` : ''}
                      {item.maskedEmail && item.userId ? ' • ' : ''}
                      {item.userId ? `Usuário: ${profileNameMap[item.userId] || shortId(item.userId)}` : ''}
                    </Text>
                  ) : null}

                  {isSelected ? (
                    <View
                      style={[
                        styles.inlineDetailBox,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderColor: colors.border,
                          borderRadius: radiusInput,
                        },
                      ]}
                    >
                      <Text style={[styles.inlineDetailText, { color: colors.textSecondary }]}>
                        Origem: {item.source === 'audit' ? 'Auditoria Admin' : 'Telemetria do App'}
                        {item.appVersion && item.appVersion !== '-' ? ` • ${item.appVersion}` : ''}
                      </Text>
                      {detailRows.map((row, idx) => (
                        <Text
                          key={`${row.label}-${idx}`}
                          style={[styles.inlineDetailText, { color: colors.text }]}
                        >
                          <Text style={{ fontWeight: '700' }}>{row.label}:</Text> {row.value}
                        </Text>
                      ))}
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
            </View>
          )}

          {isDesktopLayout && selectedLog ? (
            <View
              style={[
                styles.panelCard,
                styles.logsInspectorCol,
                cardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  borderWidth,
                  borderRadius: radiusCard,
                },
              ]}
            >
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Inspetor do Evento (LGPD-Safe)
              </Text>
              <Text style={[styles.logMessage, { color: colors.text }]}>
                {selectedLog.message}
              </Text>
              <View style={styles.inspectorRows}>
                <Text style={[styles.inspectorLine, { color: colors.textSecondary }]}>
                  Origem: {selectedLog.source === 'audit' ? 'Auditoria Admin' : 'Telemetria do App'}
                </Text>
                <Text style={[styles.inspectorLine, { color: colors.textSecondary }]}>
                  Plataforma: {selectedLog.platform}
                  {selectedLog.appVersion && selectedLog.appVersion !== '-'
                    ? ` (${selectedLog.appVersion})`
                    : ''}
                </Text>
                <Text style={[styles.inspectorLine, { color: colors.textSecondary }]}>
                  Data/Hora: {formatDateTimePtBr(selectedLog.createdAt)}
                </Text>
                {selectedLog.source === 'audit' ? (
                  <>
                    {selectedLog.targetId || selectedLog.targetNickname ? (
                      <Text style={[styles.inspectorLine, { color: colors.textSecondary }]}>
                        Alvo:{' '}
                        {selectedLog.targetNickname ||
                          profileNameMap[selectedLog.targetId] ||
                          (selectedLog.targetType === 'pothole'
                            ? `Relato #${shortId(selectedLog.targetId)}`
                            : `ID ${shortId(selectedLog.targetId)}`)}
                        {selectedLog.targetMaskedEmail ? ` (${selectedLog.targetMaskedEmail})` : ''}
                      </Text>
                    ) : null}
                    {selectedLog.actorId ? (
                      <Text style={[styles.inspectorLine, { color: colors.textSecondary }]}>
                        Executado por:{' '}
                        {profileNameMap[selectedLog.actorId] || shortId(selectedLog.actorId)}
                      </Text>
                    ) : null}
                  </>
                ) : (
                  <>
                    {selectedLog.maskedEmail ? (
                      <Text style={[styles.inspectorLine, { color: colors.textSecondary }]}>
                        E-mail mascarado: {selectedLog.maskedEmail}
                      </Text>
                    ) : null}
                    {selectedLog.userId ? (
                      <Text style={[styles.inspectorLine, { color: colors.textSecondary }]}>
                        Usuário: {profileNameMap[selectedLog.userId] || shortId(selectedLog.userId)}
                      </Text>
                    ) : null}
                  </>
                )}
              </View>
              {(() => {
                const detailRows = formatMetadataRows(
                  selectedLog.metadata,
                  profileNameMap,
                  shortId
                );
                if (detailRows.length === 0) return null;
                return (
                  <View
                    style={[
                      styles.metaJsonBox,
                      { backgroundColor: colors.surfaceMuted, borderRadius: radiusInput },
                    ]}
                  >
                    {detailRows.map((row, idx) => (
                      <Text
                        key={`${row.label}-${idx}`}
                        style={[styles.inlineDetailText, { color: colors.text }]}
                      >
                        <Text style={{ fontWeight: '700' }}>{row.label}:</Text> {row.value}
                      </Text>
                    ))}
                  </View>
                );
              })()}
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  flexOne: { flex: 1 },
  kpiGridDesktop: { flexDirection: 'row', gap: 10 },
  kpiGridMobile: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiCard: { padding: 12, gap: 4 },
  kpiCardDesktop: { flex: 1, minWidth: 0 },
  kpiCardMobile: { width: '48%', flexGrow: 1 },
  kpiLabel: { fontSize: 12, fontWeight: '600' },
  kpiValue: { fontSize: 22, fontWeight: '800' },
  kpiSub: { fontSize: 11.5, fontWeight: '500' },
  overviewSplitDesktop: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  panelCard: { padding: 14, gap: 10 },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 14, fontWeight: '700' },
  mutedText: { fontSize: 12.5, lineHeight: 18 },
  platformBars: { gap: 10 },
  platformBarItem: { gap: 4 },
  platformBarLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  platformLabel: { fontSize: 12.5, fontWeight: '600' },
  platformPct: { fontSize: 12, fontWeight: '600' },
  barTrack: { height: 7, borderRadius: 999, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 999 },
  alertsList: { gap: 8 },
  alertRow: { padding: 10, borderWidth: 1, gap: 3 },
  alertTitle: { fontSize: 12.5, fontWeight: '700' },
  alertMeta: { fontSize: 11.5 },
  logsToolbar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    minHeight: 40,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 13, paddingVertical: 6 },
  activeFilterBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
  },
  activeFilterText: { fontSize: 12.5, fontWeight: '700' },
  clearFilterText: { fontSize: 12.5, fontWeight: '800' },
  filterPillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  filterPill: { paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1 },
  filterPillText: { fontSize: 12, fontWeight: '700' },
  logsSplitDesktop: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  logsListCol: { flex: 1.3, gap: 8 },
  logsInspectorCol: { flex: 0.9 },
  logRowCard: { padding: 12, gap: 6 },
  logRowTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  logBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  logBadgeText: { fontSize: 11, fontWeight: '800' },
  logMeta: { fontSize: 11.5, flexShrink: 1 },
  logMessage: { fontSize: 13, fontWeight: '700', lineHeight: 18 },
  logSub: { fontSize: 12 },
  inlineDetailBox: { borderWidth: 1, padding: 10, marginTop: 4, gap: 4 },
  inlineDetailText: { fontSize: 12, lineHeight: 17 },
  inspectorRows: { gap: 4 },
  inspectorLine: { fontSize: 12.5 },
  metaJsonBox: { padding: 10, gap: 4 },
});
