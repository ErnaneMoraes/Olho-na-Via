import { FontAwesome6 } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SharedStyles } from '../../components/StyleSheet/Styles';
import { SecondaryButton } from '../../components/common/Buttons';
import { useAppSettings } from '../context/AppSettingsContext';
import { potholeRepository } from '../services/potholeRepository';
import { hapticSelection } from '../utils/haptics';
import { StaggeredItem, useModalScaleIn } from '../utils/motion';

const STATUS_FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'open', label: 'Em Aberto' },
  { id: 'fixed', label: 'Resolvidos' },
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatShortPtBrDateTime(isoString, fallbackText = '') {
  const ts = Date.parse(isoString || '');
  if (!Number.isFinite(ts)) {
    return fallbackText || 'Data indisponível';
  }
  const d = new Date(ts);
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)} às ${pad2(d.getHours())}:${pad2(
    d.getMinutes()
  )}`;
}

function sortByCreatedAtDesc(items = []) {
  return [...items].sort((a, b) => {
    const tsA = Date.parse(a?.createdAtIso || a?.created_at || 0) || 0;
    const tsB = Date.parse(b?.createdAtIso || b?.created_at || 0) || 0;
    return tsB - tsA;
  });
}

export function RecentReportsModal({
  visible,
  session,
  userLocation = null,
  initialReports = [],
  onSelectReport,
  onClose,
}) {
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === 'web';
  const { animatedCardStyle } = useModalScaleIn(visible);
  const {
    colors,
    isDark,
    radiusCard,
    radiusButton,
    radiusInput,
    borderWidth,
    cardShadow,
    typography,
  } = useAppSettings();

  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const loadChronologicalReports = useCallback(
    async ({ showSpinner = true } = {}) => {
      if (showSpinner) {
        setLoading(true);
      }
      setErrorMsg('');
      try {
        const list = await potholeRepository.listReports({
          center: userLocation,
          radiusKm: null,
          isDemoSession: Boolean(session?.isDemo),
        });
        setReports(sortByCreatedAtDesc(Array.isArray(list) ? list : []));
      } catch (err) {
        if (Array.isArray(initialReports) && initialReports.length > 0) {
          setReports(sortByCreatedAtDesc(initialReports));
        } else {
          setErrorMsg(err?.message || 'Não foi possível carregar os relatos recentes.');
        }
      } finally {
        setLoading(false);
      }
    },
    [userLocation, session?.isDemo, initialReports]
  );

  useEffect(() => {
    if (!visible) return;
    setStatusFilter('all');
    if (Array.isArray(initialReports) && initialReports.length > 0) {
      setReports(sortByCreatedAtDesc(initialReports));
    }
    loadChronologicalReports({
      showSpinner: !(Array.isArray(initialReports) && initialReports.length > 0),
    });
  }, [visible, initialReports, loadChronologicalReports]);

  const counts = useMemo(() => {
    let open = 0;
    let fixed = 0;
    for (const item of reports) {
      if (item?.status === 'fixed') fixed += 1;
      else open += 1;
    }
    return {
      all: reports.length,
      open,
      fixed,
    };
  }, [reports]);

  const filteredReports = useMemo(() => {
    const base =
      statusFilter === 'open'
        ? reports.filter((item) => item?.status !== 'fixed')
        : statusFilter === 'fixed'
          ? reports.filter((item) => item?.status === 'fixed')
          : reports;
    return sortByCreatedAtDesc(base);
  }, [reports, statusFilter]);

  const openColor = '#DC2626';
  const openBg = isDark ? 'rgba(220, 38, 38, 0.18)' : '#FEE2E2';
  const fixedColor = '#16A34A';
  const fixedBg = isDark ? 'rgba(22, 163, 74, 0.18)' : '#DCFCE7';

  const renderReportCard = ({ item, index }) => {
    const isFixed = item?.status === 'fixed';
    const statusColor = isFixed ? fixedColor : openColor;
    const statusBg = isFixed ? fixedBg : openBg;
    const statusLabel = isFixed ? 'Resolvido' : 'Em Aberto';
    const commentsCount = Number(item?.commentsCount || 0) || 0;
    const authorLabel = item?.isAnonymous ? 'Anônimo' : item?.authorNickname || 'Anônimo';
    const dateLabel = formatShortPtBrDateTime(item?.createdAtIso, item?.createdAt);
    const address = item?.streetAddress || item?.streetHint || 'Via localizada por GPS';
    const thumbUri = item?.thumbUri || item?.remoteThumbUrl || item?.fullUri || null;

    return (
      <StaggeredItem index={Math.min(index || 0, 8)}>
        <Pressable
          onPress={() => {
            hapticSelection();
            onSelectReport?.(item);
          }}
        accessibilityRole="button"
        accessibilityLabel={`${statusLabel}, ${authorLabel}, ${address}`}
        style={({ pressed, hovered }) => [
          styles.reportCard,
          isWeb ? styles.webPointer : null,
          {
            backgroundColor: isWeb && hovered ? colors.surfaceMuted : colors.surfaceMuted,
            borderColor: hovered ? colors.primary : colors.border,
            borderWidth: 1,
            borderRadius: radiusCard,
            opacity: pressed ? 0.84 : 1,
          },
        ]}
      >
        <View style={styles.cardLeftCol}>
          <View style={styles.statusRow}>
            <View style={[styles.statusBadge, { backgroundColor: statusBg }]}>
              <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
              <Text style={[styles.statusText, { color: statusColor }]}>{statusLabel}</Text>
            </View>

            {commentsCount > 0 ? (
              <View
                style={[
                  styles.commentBadge,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    borderWidth: 1,
                  },
                ]}
              >
                <FontAwesome6 name="comment-dots" size={10} color={colors.textSecondary} />
                <Text
                  style={[
                    styles.commentBadgeText,
                    { color: colors.textSecondary, fontVariant: typography.fontVariant },
                  ]}
                >
                  {commentsCount}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.metaRow}>
            <FontAwesome6 name="user" size={11} color={colors.textMuted} />
            <Text
              numberOfLines={1}
              style={[
                styles.metaText,
                { color: colors.textSecondary, fontVariant: typography.fontVariant },
              ]}
            >
              {authorLabel} • {dateLabel}
            </Text>
          </View>

          <View style={styles.addressRow}>
            <FontAwesome6
              name="location-dot"
              size={11}
              color={colors.primary}
              style={styles.addressIcon}
            />
            <Text numberOfLines={2} style={[styles.addressText, { color: colors.text }]}>
              {address}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.thumbBox,
            {
              backgroundColor: colors.card,
              borderColor: statusColor,
              borderRadius: radiusInput,
            },
          ]}
        >
          {thumbUri ? (
            <Image source={{ uri: thumbUri }} style={styles.thumbImage} resizeMode="cover" />
          ) : (
            <FontAwesome6 name="camera" size={18} color={colors.textMuted} />
          )}
        </View>
        </Pressable>
      </StaggeredItem>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.overlay,
          {
            backgroundColor: colors.overlay,
            paddingTop: Math.max(18, insets.top + 8),
            paddingBottom: Math.max(18, insets.bottom + 8),
          },
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <Animated.View
          style={[
            SharedStyles.contentContainer,
            styles.card,
            cardShadow,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth,
              borderRadius: radiusCard,
              maxHeight: isWeb ? '88dvh' : '86%',
            },
            animatedCardStyle,
          ]}
        >
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Pressable
                onPress={onClose}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Voltar"
                style={({ pressed, hovered }) => [
                  styles.iconBtn,
                  isWeb ? styles.webPointer : null,
                  {
                    backgroundColor: colors.surfaceMuted,
                    opacity: pressed ? 0.8 : hovered ? 0.92 : 1,
                  },
                ]}
              >
                <FontAwesome6 name="arrow-left" size={14} color={colors.text} />
              </Pressable>

              <View style={styles.headerTitleWrap}>
                <Text numberOfLines={1} style={[styles.headerTitle, { color: colors.text }]}>
                  Relatos Recentes
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.headerSubtitle,
                    { color: colors.textSecondary, fontVariant: typography.fontVariant },
                  ]}
                >
                  Mais recentes primeiro • {filteredReports.length}{' '}
                  {filteredReports.length === 1 ? 'registro' : 'registros'}
                </Text>
              </View>
            </View>

            <View style={styles.headerActions}>
              <Pressable
                onPress={() => loadChronologicalReports({ showSpinner: true })}
                disabled={loading}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Atualizar relatos recentes"
                style={({ pressed, hovered }) => [
                  styles.iconBtn,
                  isWeb ? styles.webPointer : null,
                  {
                    backgroundColor: colors.surfaceMuted,
                    opacity: loading ? 0.6 : pressed ? 0.8 : hovered ? 0.92 : 1,
                  },
                ]}
              >
                {loading ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <FontAwesome6 name="rotate" size={14} color={colors.primary} />
                )}
              </Pressable>

              <Pressable
                onPress={onClose}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Fechar relatos recentes"
                style={({ pressed, hovered }) => [
                  styles.iconBtn,
                  isWeb ? styles.webPointer : null,
                  {
                    backgroundColor: colors.surfaceMuted,
                    opacity: pressed ? 0.8 : hovered ? 0.92 : 1,
                  },
                ]}
              >
                <FontAwesome6 name="xmark" size={15} color={colors.text} />
              </Pressable>
            </View>
          </View>

          <View style={styles.filtersRow}>
            {STATUS_FILTERS.map((f) => {
              const active = statusFilter === f.id;
              const count = counts[f.id] ?? 0;
              return (
                <Pressable
                  key={f.id}
                  onPress={() => {
                    hapticSelection();
                    setStatusFilter(f.id);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={({ pressed, hovered }) => [
                    styles.filterPill,
                    isWeb ? styles.webPointer : null,
                    {
                      backgroundColor: active
                        ? colors.primary
                        : isWeb && hovered
                          ? colors.surfaceMuted
                          : colors.background,
                      borderColor: active ? colors.primary : colors.border,
                      borderWidth: 1,
                      borderRadius: radiusButton,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.filterPillText,
                      {
                        color: active ? colors.primaryText : colors.text,
                        fontVariant: typography.fontVariant,
                      },
                    ]}
                  >
                    {f.label} ({count})
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {loading && filteredReports.length === 0 ? (
            <View style={styles.stateBox}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={[styles.stateText, { color: colors.textSecondary }]}>
                Carregando relatos em ordem cronológica...
              </Text>
            </View>
          ) : errorMsg ? (
            <View style={styles.stateBox}>
              <FontAwesome6 name="triangle-exclamation" size={24} color={colors.danger} />
              <Text style={[styles.stateText, { color: colors.danger }]}>{errorMsg}</Text>
              <SecondaryButton
                compact
                label="Tentar Novamente"
                icon="rotate"
                onPress={() => loadChronologicalReports({ showSpinner: true })}
              />
            </View>
          ) : filteredReports.length === 0 ? (
            <View style={styles.stateBox}>
              <FontAwesome6 name="inbox" size={24} color={colors.textMuted} />
              <Text style={[styles.stateText, { color: colors.textSecondary }]}>
                Nenhum relato encontrado neste filtro.
              </Text>
            </View>
          ) : (
            <FlatList
              data={filteredReports}
              keyExtractor={(item, idx) => String(item?.id || idx)}
              renderItem={renderReportCard}
              showsVerticalScrollIndicator={false}
              style={styles.listScroll}
              contentContainerStyle={styles.listContent}
            />
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 500,
    padding: 16,
    gap: 12,
    overflow: 'hidden',
  },
  webPointer: {
    cursor: 'pointer',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitleWrap: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  headerSubtitle: {
    fontSize: 12,
    fontWeight: '500',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filtersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filterPill: {
    flex: 1,
    minHeight: 38,
    paddingHorizontal: 8,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  listScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  listContent: {
    gap: 10,
    paddingBottom: 6,
  },
  reportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 12,
  },
  cardLeftCol: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexWrap: 'wrap',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    gap: 5,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  commentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 999,
    gap: 4,
  },
  commentBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  addressIcon: {
    marginTop: 2,
  },
  addressText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  thumbBox: {
    width: 66,
    height: 66,
    borderWidth: 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  stateBox: {
    paddingVertical: 36,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  stateText: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
});

export default RecentReportsModal;
