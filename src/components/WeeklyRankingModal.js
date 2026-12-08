import { FontAwesome6 } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PrimaryButton, SecondaryButton } from '../../components/common/Buttons';
import { useAppSettings } from '../context/AppSettingsContext';
import { getCurrentWeekRange, potholeRepository } from '../services/potholeRepository';

function formatContributionBreakdown(entry, compact = false) {
  const r = Number(entry?.reportsCount) || 0;
  const v = Number(entry?.verificationsCount) || 0;
  const c = Number(entry?.commentsCount) || 0;
  if (compact) {
    return `${r}r • ${v}v • ${c}c`;
  }
  return `${r} reg • ${v} verif • ${c} com`;
}

export function WeeklyRankingModal({
  visible,
  session,
  isAnonymousMode = false,
  radiusKm = 5,
  userLocation = null,
  onClose,
}) {
  const isWeb = Platform.OS === 'web';
  const { colors, isDark, radiusCard, radiusInput, borderWidth, cardShadow, typography } =
    useAppSettings();

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [rulesOverlayVisible, setRulesOverlayVisible] = useState(false);
  const [rankingData, setRankingData] = useState(() => ({
    rangeLabel: getCurrentWeekRange().rangeLabel,
    entries: [],
  }));

  const userLat = userLocation?.latitude ?? null;
  const userLng = userLocation?.longitude ?? null;

  const loadRanking = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const locationArg =
        Number.isFinite(Number(userLat)) && Number.isFinite(Number(userLng))
          ? { latitude: Number(userLat), longitude: Number(userLng) }
          : null;
      const result = await potholeRepository.fetchWeeklyRanking({
        userLocation: locationArg,
        radiusKm,
        isDemoSession: Boolean(session?.isDemo),
      });
      setRankingData({
        rangeLabel: result?.rangeLabel || getCurrentWeekRange().rangeLabel,
        entries: Array.isArray(result?.entries) ? result.entries : [],
      });
    } catch (err) {
      setErrorMsg(err?.message || 'Não foi possível carregar o Ranking Semanal.');
    } finally {
      setLoading(false);
    }
  }, [session?.isDemo, radiusKm, userLat, userLng]);

  useEffect(() => {
    if (visible) {
      setRulesOverlayVisible(false);
      loadRanking();
    }
  }, [visible, loadRanking]);

  const entries = rankingData.entries || [];
  const topThree = entries.slice(0, 3);
  const remaining = entries.slice(3);
  const currentUserId = !session?.isDemo ? session?.userId || null : null;
  const shouldMaskNames = Boolean(session?.isDemo || isAnonymousMode);

  const getDisplayName = (entry) =>
    shouldMaskNames ? `Colaborador #${entry.rank}` : entry.nickname;

  const myEntry = currentUserId
    ? entries.find((item) => item.userId === currentUserId) || null
    : null;

  const goldPalette = {
    bg: isDark ? 'rgba(217, 119, 6, 0.24)' : '#FFFBEB',
    border: isDark ? 'rgba(251, 191, 36, 0.65)' : '#F59E0B',
    accent: isDark ? '#FBBF24' : '#D97706',
    medalBg: isDark ? 'rgba(251, 191, 36, 0.28)' : '#FDE68A',
    icon: 'crown',
  };
  const silverPalette = {
    bg: isDark ? 'rgba(100, 116, 139, 0.24)' : '#F8FAFC',
    border: isDark ? 'rgba(148, 163, 184, 0.45)' : '#CBD5E1',
    accent: isDark ? '#CBD5E1' : '#64748B',
    medalBg: isDark ? 'rgba(148, 163, 184, 0.22)' : '#E2E8F0',
    icon: 'medal',
  };
  const bronzePalette = {
    bg: isDark ? 'rgba(194, 65, 12, 0.22)' : '#FFF7ED',
    border: isDark ? 'rgba(251, 146, 60, 0.48)' : '#FDBA74',
    accent: isDark ? '#FB923C' : '#C2410C',
    medalBg: isDark ? 'rgba(251, 146, 60, 0.22)' : '#FED7AA',
    icon: 'medal',
  };

  const getPodiumConfig = (rank) => {
    if (rank === 1) return goldPalette;
    if (rank === 2) return silverPalette;
    return bronzePalette;
  };

  const podiumSlots =
    topThree.length === 1
      ? [topThree[0]]
      : topThree.length === 2
        ? [topThree[1], topThree[0]]
        : [topThree[1], topThree[0], topThree[2]];

  const scopeSubtitle =
    radiusKm === null || radiusKm === 'all'
      ? `${rankingData.rangeLabel} • Todos os locais`
      : `${rankingData.rangeLabel} • Raio de ${radiusKm} km`;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (rulesOverlayVisible) {
          setRulesOverlayVisible(false);
        } else {
          onClose();
        }
      }}
    >
      <View style={styles.centeredBackdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (rulesOverlayVisible) {
              setRulesOverlayVisible(false);
            } else {
              onClose();
            }
          }}
        />

        <View
          style={[
            styles.modalCard,
            cardShadow,
            {
              backgroundColor: colors.background,
              borderColor: colors.border,
              borderWidth,
              maxHeight: isWeb ? '84dvh' : '82%',
            },
          ]}
        >
          {/* Cabeçalho enxuto com botão (i) e botão fechar (X) */}
          <View style={[styles.header, { borderBottomColor: colors.dividerColor }]}>
            <View style={styles.headerLeft}>
              <View
                style={[
                  styles.headerTrophyBadge,
                  {
                    backgroundColor: goldPalette.bg,
                    borderColor: goldPalette.border,
                  },
                ]}
              >
                <FontAwesome6 name="trophy" size={18} color={goldPalette.accent} />
              </View>
              <View style={styles.headerTitles}>
                <Text numberOfLines={1} style={[styles.headerTitle, { color: colors.text }]}>
                  Ranking Semanal
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.headerSubtitle,
                    { color: colors.textSecondary, fontVariant: typography.fontVariant },
                  ]}
                >
                  {scopeSubtitle}
                </Text>
              </View>
            </View>

            <View style={styles.headerRightActions}>
              <Pressable
                onPress={() => setRulesOverlayVisible(true)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Como funciona a pontuação semanal"
                style={({ pressed, hovered }) => [
                  styles.headerCircleBtn,
                  isWeb ? styles.webPointer : null,
                  {
                    backgroundColor: isDark ? 'rgba(217, 119, 6, 0.22)' : '#FEF3C7',
                    borderColor: isDark ? 'rgba(251, 191, 36, 0.45)' : '#FDE68A',
                    borderWidth: 1,
                    opacity: pressed ? 0.8 : hovered ? 0.9 : 1,
                  },
                ]}
              >
                <FontAwesome6 name="info" size={14} color={goldPalette.accent} />
              </Pressable>

              <Pressable
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Fechar Ranking Semanal"
                style={({ pressed, hovered }) => [
                  styles.headerCircleBtn,
                  isWeb ? styles.webPointer : null,
                  {
                    backgroundColor: colors.surfaceMuted,
                    opacity: pressed ? 0.8 : hovered ? 0.9 : 1,
                  },
                ]}
              >
                <FontAwesome6 name="xmark" size={15} color={colors.text} />
              </Pressable>
            </View>
          </View>

          {/* Corpo rolável */}
          <ScrollView
            style={styles.scrollArea}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {shouldMaskNames ? (
              <View
                style={[
                  styles.privacyNoticePill,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                    borderRadius: radiusInput,
                  },
                ]}
              >
                <FontAwesome6 name="shield-halved" size={13} color={colors.textSecondary} />
                <Text style={[styles.privacyNoticeText, { color: colors.textSecondary }]}>
                  {session?.isDemo
                    ? 'Modo demonstração: nomes ocultos por privacidade'
                    : 'Modo anônimo: nomes ocultos por privacidade'}
                </Text>
              </View>
            ) : null}

            {loading ? (
              <View
                style={[
                  styles.stateCard,
                  cardShadow,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    borderWidth,
                    borderRadius: radiusCard,
                  },
                ]}
              >
                <ActivityIndicator size="large" color={goldPalette.accent} />
                <Text style={[styles.stateTitle, { color: colors.text }]}>
                  Calculando ranking da semana...
                </Text>
                <Text style={[styles.stateBody, { color: colors.textSecondary }]}>
                  Somando registros, verificações e comentários de segunda a domingo.
                </Text>
              </View>
            ) : errorMsg ? (
              <View
                style={[
                  styles.stateCard,
                  cardShadow,
                  {
                    backgroundColor: colors.dangerSoft,
                    borderColor: colors.danger,
                    borderWidth: 1,
                    borderRadius: radiusCard,
                  },
                ]}
              >
                <FontAwesome6 name="circle-exclamation" size={24} color={colors.danger} />
                <Text style={[styles.stateTitle, { color: colors.dangerText }]}>{errorMsg}</Text>
                <SecondaryButton label="Tentar novamente" icon="rotate" onPress={loadRanking} />
              </View>
            ) : entries.length === 0 ? (
              <View
                style={[
                  styles.stateCard,
                  cardShadow,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    borderWidth,
                    borderRadius: radiusCard,
                  },
                ]}
              >
                <View
                  style={[
                    styles.emptyTrophyCircle,
                    { backgroundColor: goldPalette.bg, borderColor: goldPalette.border },
                  ]}
                >
                  <FontAwesome6 name="trophy" size={26} color={goldPalette.accent} />
                </View>
                <Text style={[styles.stateTitle, { color: colors.text }]}>
                  Ranking aberto para esta semana
                </Text>
                <Text style={[styles.stateBody, { color: colors.textSecondary }]}>
                  Nenhuma contribuição registrada nesta área ainda. Seja o primeiro a colaborar!
                </Text>
              </View>
            ) : (
              <View style={styles.contentStack}>
                {/* Pódio Top 3 escalonado (alinhado pela base) */}
                <View style={styles.podiumRow}>
                  {podiumSlots.map((item) => {
                    const isFirst = item.rank === 1;
                    const isSecond = item.rank === 2;
                    const isMe = Boolean(currentUserId && item.userId === currentUserId);
                    const cfg = getPodiumConfig(item.rank);

                    return (
                      <View
                        key={item.userId}
                        style={[
                          styles.podiumCard,
                          isFirst
                            ? styles.podiumCardFirst
                            : isSecond
                              ? styles.podiumCardSecond
                              : styles.podiumCardThird,
                          topThree.length === 1 ? styles.podiumCardSolo : null,
                          isFirst ? styles.firstElevatedShadow : cardShadow,
                          {
                            backgroundColor: cfg.bg,
                            borderColor: isMe ? colors.primary : cfg.border,
                            borderWidth: isMe || isFirst ? 2 : 1,
                            borderRadius: radiusCard,
                          },
                        ]}
                      >
                        <View
                          style={[
                            isFirst
                              ? styles.medalCircleFirst
                              : isSecond
                                ? styles.medalCircleSecond
                                : styles.medalCircleThird,
                            { backgroundColor: cfg.medalBg },
                          ]}
                        >
                          <FontAwesome6
                            name={cfg.icon}
                            size={isFirst ? 19 : isSecond ? 13 : 12}
                            color={cfg.accent}
                          />
                        </View>

                        <View
                          style={[
                            styles.rankBadgePill,
                            isFirst
                              ? { backgroundColor: cfg.accent }
                              : { backgroundColor: 'transparent' },
                          ]}
                        >
                          <Text
                            style={[
                              isFirst ? styles.podiumRankTextFirst : styles.podiumRankTextSide,
                              {
                                color: isFirst ? '#FFFFFF' : cfg.accent,
                                fontVariant: typography.fontVariant,
                              },
                            ]}
                          >
                            #{item.rank}
                          </Text>
                        </View>

                        <Text
                          numberOfLines={1}
                          ellipsizeMode="tail"
                          style={[
                            isFirst ? styles.podiumNameFirst : styles.podiumNameSide,
                            { color: colors.text },
                          ]}
                        >
                          {getDisplayName(item)}
                        </Text>

                        {isMe ? (
                          <View style={[styles.youPill, { backgroundColor: colors.primary }]}>
                            <Text style={[styles.youPillText, { color: colors.primaryText }]}>
                              Você
                            </Text>
                          </View>
                        ) : null}

                        <Text
                          numberOfLines={1}
                          style={[
                            isFirst ? styles.podiumPointsFirst : isSecond ? styles.podiumPointsSecond : styles.podiumPointsThird,
                            { color: cfg.accent, fontVariant: typography.fontVariant },
                          ]}
                        >
                          {item.totalPoints} {item.totalPoints === 1 ? 'pt' : 'pts'}
                        </Text>

                        <Text
                          numberOfLines={1}
                          style={[
                            styles.podiumBreakdown,
                            { color: colors.textSecondary, fontVariant: typography.fontVariant },
                          ]}
                        >
                          {formatContributionBreakdown(item, true)}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                {/* Lista #4 em diante */}
                {remaining.length > 0 ? (
                  <View style={styles.listSection}>
                    <Text style={[styles.listSectionTitle, { color: colors.textSecondary }]}>
                      Demais colaboradores ({remaining.length})
                    </Text>
                    <View style={styles.listStack}>
                      {remaining.map((entry) => {
                        const isMe = Boolean(currentUserId && entry.userId === currentUserId);
                        return (
                          <View
                            key={entry.userId}
                            style={[
                              styles.rankRowCard,
                              cardShadow,
                              {
                                backgroundColor: isMe ? colors.accentSoft : colors.card,
                                borderColor: isMe ? colors.primary : colors.border,
                                borderWidth: isMe ? 1.5 : borderWidth,
                                borderRadius: radiusCard,
                              },
                            ]}
                          >
                            <View
                              style={[
                                styles.rankNumberBadge,
                                {
                                  backgroundColor: isMe ? colors.primary : colors.surfaceMuted,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.rankNumberText,
                                  {
                                    color: isMe ? colors.primaryText : colors.text,
                                    fontVariant: typography.fontVariant,
                                  },
                                ]}
                              >
                                #{entry.rank}
                              </Text>
                            </View>

                            <View style={styles.rankInfoCol}>
                              <View style={styles.rankNameRow}>
                                <Text
                                  numberOfLines={1}
                                  ellipsizeMode="tail"
                                  style={[styles.rankNameText, { color: colors.text }]}
                                >
                                  {getDisplayName(entry)}
                                </Text>
                                {isMe ? (
                                  <View
                                    style={[
                                      styles.youInlineBadge,
                                      { backgroundColor: colors.primary },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.youInlineBadgeText,
                                        { color: colors.primaryText },
                                      ]}
                                    >
                                      (Você)
                                    </Text>
                                  </View>
                                ) : null}
                              </View>
                              <Text
                                numberOfLines={1}
                                style={[
                                  styles.rankBreakdownText,
                                  { color: colors.textSecondary, fontVariant: typography.fontVariant },
                                ]}
                              >
                                {formatContributionBreakdown(entry, false)}
                              </Text>
                            </View>

                            <View style={styles.rankPointsCol}>
                              <Text
                                style={[
                                  styles.rankPointsValue,
                                  {
                                    color: isMe ? colors.primary : colors.text,
                                    fontVariant: typography.fontVariant,
                                  },
                                ]}
                              >
                                {entry.totalPoints}
                              </Text>
                              <Text style={[styles.rankPointsUnit, { color: colors.textMuted }]}>
                                {entry.totalPoints === 1 ? 'pt' : 'pts'}
                              </Text>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                ) : null}
              </View>
            )}
          </ScrollView>

          {/* Rodapé fixo */}
          <View
            style={[
              styles.stickyFooter,
              {
                backgroundColor: colors.card,
                borderTopColor: colors.dividerColor,
              },
            ]}
          >
            <View style={styles.footerRow}>
              <FontAwesome6
                name={session?.isDemo ? 'lock' : myEntry ? 'trophy' : 'star'}
                size={15}
                color={
                  session?.isDemo
                    ? colors.textSecondary
                    : myEntry
                      ? goldPalette.accent
                      : colors.primary
                }
              />
              <View style={styles.footerTextWrap}>
                {session?.isDemo ? (
                  <Text style={[styles.footerPrimaryText, { color: colors.textSecondary }]}>
                    Modo Demonstração — crie uma conta para pontuar no ranking semanal.
                  </Text>
                ) : myEntry ? (
                  <>
                    <Text
                      style={[
                        styles.footerPrimaryText,
                        { color: colors.text, fontVariant: typography.fontVariant },
                      ]}
                    >
                      Sua posição: #{myEntry.rank} • {myEntry.totalPoints}{' '}
                      {myEntry.totalPoints === 1 ? 'pt' : 'pts'}
                    </Text>
                    <Text
                      style={[
                        styles.footerSecondaryText,
                        { color: colors.textSecondary, fontVariant: typography.fontVariant },
                      ]}
                    >
                      {formatContributionBreakdown(myEntry, false)}
                    </Text>
                  </>
                ) : (
                  <Text style={[styles.footerPrimaryText, { color: colors.text }]}>
                    Faça sua 1ª contribuição esta semana para entrar no ranking!
                  </Text>
                )}
              </View>
            </View>
          </View>

          {/* Popover/Overlay detalhado das regras de pontuação (aberto pelo botão (i)) */}
          {rulesOverlayVisible ? (
            <View style={[styles.rulesOverlayBackdrop, { backgroundColor: colors.overlay }]}>
              <Pressable
                style={StyleSheet.absoluteFill}
                onPress={() => setRulesOverlayVisible(false)}
              />
              <View
                style={[
                  styles.rulesOverlayCard,
                  cardShadow,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    borderWidth,
                    borderRadius: radiusCard,
                  },
                ]}
              >
                <View style={styles.rulesHeaderRow}>
                  <View
                    style={[
                      styles.rulesIconCircle,
                      { backgroundColor: goldPalette.bg, borderColor: goldPalette.border },
                    ]}
                  >
                    <FontAwesome6 name="info" size={15} color={goldPalette.accent} />
                  </View>
                  <Text style={[styles.rulesOverlayTitle, { color: colors.text }]}>
                    Como funciona a pontuação semanal
                  </Text>
                </View>

                <View style={styles.rulesItemsList}>
                  <View
                    style={[
                      styles.ruleItemBox,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        borderRadius: radiusInput,
                      },
                    ]}
                  >
                    <Text style={[styles.rulePointsBadge, { color: colors.danger }]}>+3 pontos</Text>
                    <Text style={[styles.ruleItemText, { color: colors.text }]}>
                      Novo registro de ocorrência publicada na via
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.ruleItemBox,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        borderRadius: radiusInput,
                      },
                    ]}
                  >
                    <Text style={[styles.rulePointsBadge, { color: colors.success }]}>+2 pontos</Text>
                    <Text style={[styles.ruleItemText, { color: colors.text }]}>
                      Atualização de status (confirmar que continua em aberto ou marcar como resolvido)
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.ruleItemBox,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        borderRadius: radiusInput,
                      },
                    ]}
                  >
                    <Text style={[styles.rulePointsBadge, { color: colors.primary }]}>+1 ponto</Text>
                    <Text style={[styles.ruleItemText, { color: colors.text }]}>
                      Comentário útil publicado no relato de outro usuário
                    </Text>
                  </View>
                </View>

                <Text style={[styles.rulesFootnote, { color: colors.textSecondary }]}>
                  A pontuação é reiniciada toda segunda-feira à 00h e considera apenas as atividades
                  dentro do raio selecionado no mapa.
                </Text>

                <PrimaryButton
                  label="Entendi"
                  icon="check"
                  onPress={() => setRulesOverlayVisible(false)}
                />
              </View>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  centeredBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    paddingHorizontal: 16,
    paddingVertical: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCard: {
    width: '100%',
    maxWidth: 480,
    borderRadius: 24,
    overflow: 'hidden',
    position: 'relative',
  },
  webPointer: Platform.select({
    web: { cursor: 'pointer' },
    default: {},
  }),
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  headerTrophyBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitles: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: '700',
  },
  headerSubtitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  headerCircleBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollArea: {
    flexShrink: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 16,
    gap: 12,
  },
  privacyNoticePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  privacyNoticeText: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    flexShrink: 1,
  },
  stateCard: {
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  emptyTrophyCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateTitle: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  stateBody: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  contentStack: {
    gap: 16,
  },
  podiumRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 8,
    paddingTop: 6,
  },
  podiumCard: {
    minWidth: 0,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  podiumCardFirst: {
    flex: 1.28,
    minHeight: 168,
    paddingVertical: 14,
  },
  podiumCardSecond: {
    flex: 0.9,
    minHeight: 134,
    paddingVertical: 11,
  },
  podiumCardThird: {
    flex: 0.86,
    minHeight: 122,
    paddingVertical: 10,
  },
  podiumCardSolo: {
    maxWidth: 230,
  },
  firstElevatedShadow: Platform.select({
    ios: {
      shadowColor: '#D97706',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.24,
      shadowRadius: 12,
    },
    android: {
      elevation: 7,
    },
    web: {
      boxShadow: '0 8px 20px rgba(217, 119, 6, 0.22)',
    },
  }),
  medalCircleFirst: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medalCircleSecond: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medalCircleThird: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankBadgePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  podiumRankTextFirst: {
    fontSize: 12,
    fontWeight: '800',
  },
  podiumRankTextSide: {
    fontSize: 12,
    fontWeight: '800',
  },
  podiumNameFirst: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
    maxWidth: '100%',
  },
  podiumNameSide: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    maxWidth: '100%',
  },
  youPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  youPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  podiumPointsFirst: {
    fontSize: 20,
    fontWeight: '800',
    marginTop: 2,
  },
  podiumPointsSecond: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 1,
  },
  podiumPointsThird: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 1,
  },
  podiumBreakdown: {
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  listSection: {
    gap: 10,
  },
  listSectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    paddingHorizontal: 2,
  },
  listStack: {
    gap: 8,
  },
  rankRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 11,
  },
  rankNumberBadge: {
    minWidth: 38,
    height: 34,
    borderRadius: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankNumberText: {
    fontSize: 13,
    fontWeight: '800',
  },
  rankInfoCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rankNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rankNameText: {
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  youInlineBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  youInlineBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  rankBreakdownText: {
    fontSize: 13,
    fontWeight: '500',
  },
  rankPointsCol: {
    alignItems: 'flex-end',
  },
  rankPointsValue: {
    fontSize: 17,
    fontWeight: '800',
    lineHeight: 20,
  },
  rankPointsUnit: {
    fontSize: 11,
    fontWeight: '600',
  },
  stickyFooter: {
    borderTopWidth: 1,
    paddingVertical: 13,
    paddingHorizontal: 16,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  footerTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  footerPrimaryText: {
    fontSize: 14,
    fontWeight: '700',
  },
  footerSecondaryText: {
    fontSize: 12,
    fontWeight: '500',
  },
  rulesOverlayBackdrop: {
    ...StyleSheet.absoluteFillObject,
    padding: 18,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 30,
  },
  rulesOverlayCard: {
    width: '100%',
    maxWidth: 400,
    padding: 18,
    gap: 14,
  },
  rulesHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rulesIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rulesOverlayTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
  },
  rulesItemsList: {
    gap: 9,
  },
  ruleItemBox: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 3,
  },
  rulePointsBadge: {
    fontSize: 14,
    fontWeight: '800',
  },
  ruleItemText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  rulesFootnote: {
    fontSize: 13,
    lineHeight: 19,
  },
});

export default WeeklyRankingModal;
