import { FontAwesome6 } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { PrimaryButton, SecondaryButton } from '../../components/common/Buttons';
import { useAppSettings } from '../context/AppSettingsContext';
import { getCurrentWeekRange, potholeRepository } from '../services/potholeRepository';
import { fetchUserGamificationProfile, shareAppContent } from '../services/gamificationService';
import { playOpenRankingSound, playTopOneSound } from '../services/soundEffectsService';
import { hapticSelection } from '../utils/haptics';
import { StaggeredItem, useModalScaleIn } from '../utils/motion';
import { mapUnlockedBadgesToEmojis } from '../utils/shareCardGenerator';

export function WeeklyRankingModal({
  visible,
  session,
  isAnonymousMode = false,
  radiusKm = 5,
  selectedCity = 'all',
  userLocation = null,
  rankingAlerts = [],
  onMarkAlertsRead,
  onRankingLoaded,
  onOpenCitizenProfile,
  onClose,
}) {
  const isWeb = Platform.OS === 'web';
  const { animatedCardStyle } = useModalScaleIn(visible);
  const { colors, isDark, radiusCard, radiusInput, borderWidth, cardShadow, typography } =
    useAppSettings();

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [rulesOverlayVisible, setRulesOverlayVisible] = useState(false);
  const [selectedUserEntry, setSelectedUserEntry] = useState(null);
  const [selectedUserProfile, setSelectedUserProfile] = useState(null);
  const [selectedProfileLoading, setSelectedProfileLoading] = useState(false);
  const [myGamificationProfile, setMyGamificationProfile] = useState(null);
  const [selectedBadgeId, setSelectedBadgeId] = useState(null);
  const [displayedBadge, setDisplayedBadge] = useState(null);
  const badgePopoverAnim = useRef(new Animated.Value(0)).current;
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [shareFeedback, setShareFeedback] = useState('');
  const hasMarkedAlertsRef = useRef(false);
  const hasPlayedOpenSoundRef = useRef(false);
  const isVisibleRef = useRef(visible);
  isVisibleRef.current = visible;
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
        city: selectedCity,
        isDemoSession: Boolean(session?.isDemo),
      });
      const nextEntries = Array.isArray(result?.entries) ? result.entries : [];
      setRankingData({
        rangeLabel: result?.rangeLabel || getCurrentWeekRange().rangeLabel,
        entries: nextEntries,
      });
      onRankingLoaded?.(nextEntries);
      if (isVisibleRef.current && !hasPlayedOpenSoundRef.current) {
        hasPlayedOpenSoundRef.current = true;
        const activeUid = !session?.isDemo ? session?.userId || null : null;
        const mine = activeUid ? nextEntries.find((item) => item.userId === activeUid) : null;
        if (mine && mine.rank === 1) {
          playTopOneSound();
        } else {
          playOpenRankingSound();
        }
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Não foi possível carregar o Ranking Semanal.');
    } finally {
      setLoading(false);
    }
  }, [session?.isDemo, radiusKm, selectedCity, userLat, userLng, onRankingLoaded]);

  useEffect(() => {
    if (visible) {
      setRulesOverlayVisible(false);
      setSelectedUserEntry(null);
      setBannerDismissed(false);
      setShareFeedback('');
      loadRanking();
    } else {
      hasMarkedAlertsRef.current = false;
      hasPlayedOpenSoundRef.current = false;
    }
  }, [visible, loadRanking]);

  useEffect(() => {
    if (
      visible &&
      !hasMarkedAlertsRef.current &&
      Array.isArray(rankingAlerts) &&
      rankingAlerts.length > 0 &&
      typeof onMarkAlertsRead === 'function'
    ) {
      hasMarkedAlertsRef.current = true;
      onMarkAlertsRead();
    }
  }, [visible, rankingAlerts, onMarkAlertsRead]);

  const entries = rankingData.entries || [];
  const topThree = entries.slice(0, 3);
  const currentUserId = !session?.isDemo ? session?.userId || null : null;
  const shouldMaskNames = Boolean(session?.isDemo || isAnonymousMode);

  const getDisplayName = (entry) => {
    if (!entry) return 'Cidadão';
    if (shouldMaskNames) {
      return `Colaborador #${entry.rank}`;
    }
    if (entry.isAnonymousInRanking) {
      return 'Anônimo';
    }
    return entry.nickname;
  };

  useEffect(() => {
    if (!visible || !currentUserId || session?.isDemo) {
      setMyGamificationProfile(null);
      return;
    }
    let active = true;
    fetchUserGamificationProfile(currentUserId)
      .then((prof) => {
        if (active) setMyGamificationProfile(prof || null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [visible, currentUserId, session?.isDemo]);

  useEffect(() => {
    const badges = selectedUserProfile?.badges || [];
    const targetBadge = selectedBadgeId
      ? badges.find((b) => b.id === selectedBadgeId) || null
      : null;

    if (targetBadge) {
      setDisplayedBadge(targetBadge);
      badgePopoverAnim.stopAnimation();
      Animated.timing(badgePopoverAnim, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }).start();

      const timer = setTimeout(() => {
        setSelectedBadgeId(null);
      }, 5000);
      return () => clearTimeout(timer);
    }

    if (displayedBadge) {
      badgePopoverAnim.stopAnimation();
      Animated.timing(badgePopoverAnim, {
        toValue: 0,
        duration: 220,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setDisplayedBadge(null);
        }
      });
    }
    return undefined;
  }, [selectedBadgeId, selectedUserProfile?.badges, badgePopoverAnim]);

  useEffect(() => {
    setSelectedBadgeId(null);
    setDisplayedBadge(null);
    badgePopoverAnim.setValue(0);
    if (!visible || !selectedUserEntry?.userId || session?.isDemo) {
      setSelectedUserProfile(null);
      setSelectedProfileLoading(false);
      return;
    }
    let active = true;
    setSelectedProfileLoading(true);
    fetchUserGamificationProfile(selectedUserEntry.userId)
      .then((prof) => {
        if (active) setSelectedUserProfile(prof || null);
      })
      .catch(() => {
        if (active) setSelectedUserProfile(null);
      })
      .finally(() => {
        if (active) setSelectedProfileLoading(false);
      });
    return () => {
      active = false;
    };
  }, [visible, selectedUserEntry?.userId, session?.isDemo]);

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

  const activeCityLabel =
    selectedCity && selectedCity !== 'all' ? selectedCity : 'Todas as cidades';
  const scopeSubtitle = `${rankingData.rangeLabel} • ${activeCityLabel}`;
  const visibleAlerts = !bannerDismissed && Array.isArray(rankingAlerts) ? rankingAlerts.slice(0, 2) : [];

  const handleBackdropOrBack = () => {
    if (rulesOverlayVisible) {
      setRulesOverlayVisible(false);
    } else if (selectedUserEntry) {
      setSelectedUserEntry(null);
    } else {
      onClose();
    }
  };

  const selectedPalette = selectedUserEntry
    ? selectedUserEntry.rank === 1
      ? goldPalette
      : selectedUserEntry.rank === 2
        ? silverPalette
        : selectedUserEntry.rank === 3
          ? bronzePalette
          : {
              bg: colors.surfaceMuted,
              border: colors.border,
              accent: colors.primary,
              medalBg: colors.accentSoft,
              icon: 'trophy',
            }
    : null;
  const selectedReportsCount = Number(selectedUserEntry?.reportsCount) || 0;
  const selectedVerificationsCount = Number(selectedUserEntry?.verificationsCount) || 0;
  const selectedCommentsCount = Number(selectedUserEntry?.commentsCount) || 0;
  const isSelectedMe = Boolean(
    currentUserId && selectedUserEntry && selectedUserEntry.userId === currentUserId
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleBackdropOrBack}
    >
      <View style={styles.centeredBackdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleBackdropOrBack}
          accessibilityLabel="Fechar visualização"
        />

        <Animated.View
          style={[
            styles.modalCard,
            cardShadow,
            {
              backgroundColor: colors.background,
              borderColor: colors.border,
              borderWidth,
              maxHeight: isWeb ? '84dvh' : '82%',
            },
            animatedCardStyle,
          ]}
        >
          {rulesOverlayVisible ? (
            <>
              {/* Cabeçalho da visualização de regras de pontuação */}
              <View style={[styles.header, { borderBottomColor: colors.dividerColor }]}>
                <View style={styles.headerLeft}>
                  <View
                    style={[
                      styles.rulesIconCircle,
                      {
                        backgroundColor: goldPalette.bg,
                        borderColor: goldPalette.border,
                      },
                    ]}
                  >
                    <FontAwesome6 name="info" size={15} color={goldPalette.accent} />
                  </View>
                  <View style={styles.headerTitles}>
                    <Text numberOfLines={1} style={[styles.headerTitle, { color: colors.text }]}>
                      Como funciona a pontuação
                    </Text>
                  </View>
                </View>

                <Pressable
                  onPress={() => setRulesOverlayVisible(false)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Voltar para o ranking"
                  style={({ pressed, hovered }) => [
                    styles.headerCircleBtn,
                    isWeb ? styles.webPointer : null,
                    {
                      backgroundColor: colors.surfaceMuted,
                      opacity: pressed ? 0.8 : hovered ? 0.9 : 1,
                    },
                  ]}
                >
                  <FontAwesome6 name="arrow-left" size={14} color={colors.text} />
                </Pressable>
              </View>

              <ScrollView
                style={styles.scrollArea}
                contentContainerStyle={styles.rulesScrollContent}
                showsVerticalScrollIndicator={false}
              >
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
                  A pontuação é reiniciada toda segunda-feira à 00h e considera as atividades da
                  cidade selecionada na tela principal.
                </Text>
              </ScrollView>

              <View
                style={[
                  styles.rulesFooterBar,
                  {
                    backgroundColor: colors.card,
                    borderTopColor: colors.dividerColor,
                  },
                ]}
              >
                <PrimaryButton
                  label="Entendi"
                  icon="check"
                  onPress={() => setRulesOverlayVisible(false)}
                />
              </View>
            </>
          ) : selectedUserEntry && selectedPalette ? (
            <>
              {/* Cabeçalho de detalhes do colaborador selecionado */}
              <View style={[styles.header, { borderBottomColor: colors.dividerColor }]}>
                <View style={styles.headerLeft}>
                  <View
                    style={[
                      styles.rulesIconCircle,
                      {
                        backgroundColor: selectedPalette.bg,
                        borderColor: selectedPalette.border,
                      },
                    ]}
                  >
                    <FontAwesome6
                      name={selectedPalette.icon}
                      size={16}
                      color={selectedPalette.accent}
                    />
                  </View>
                  <View style={styles.headerTitles}>
                    <Text numberOfLines={1} style={[styles.headerTitle, { color: colors.text }]}>
                      {getDisplayName(selectedUserEntry)}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.headerSubtitle,
                        { color: colors.textSecondary, fontVariant: typography.fontVariant },
                      ]}
                    >
                      Posição #{selectedUserEntry.rank} • {selectedUserEntry.totalPoints}{' '}
                      {selectedUserEntry.totalPoints === 1 ? 'ponto' : 'pontos'}
                    </Text>
                  </View>
                </View>

                <Pressable
                  onPress={() => setSelectedUserEntry(null)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Voltar ao ranking"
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

              <ScrollView
                style={styles.scrollArea}
                contentContainerStyle={styles.rulesScrollContent}
                showsVerticalScrollIndicator={false}
              >
                <View
                  style={[
                    styles.userDetailHeroCard,
                    {
                      backgroundColor: selectedPalette.bg,
                      borderColor: isSelectedMe ? colors.primary : selectedPalette.border,
                      borderRadius: radiusInput,
                    },
                  ]}
                >
                  <View style={styles.userDetailHeroLeft}>
                    <Text
                      style={[
                        styles.userDetailRankLabel,
                        { color: selectedPalette.accent, fontVariant: typography.fontVariant },
                      ]}
                    >
                      #{selectedUserEntry.rank} na semana
                    </Text>
                    <View style={styles.rankNameRow}>
                      <Text numberOfLines={1} style={[styles.userDetailNameText, { color: colors.text }]}>
                        {getDisplayName(selectedUserEntry)}
                      </Text>
                      {isSelectedMe ? (
                        <View style={[styles.youInlineBadge, { backgroundColor: colors.primary }]}>
                          <Text style={[styles.youInlineBadgeText, { color: colors.primaryText }]}>
                            Você
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    {isSelectedMe && selectedUserEntry.isAnonymousInRanking && !shouldMaskNames ? (
                      <Text style={[styles.detailMetricSub, { color: colors.textSecondary }]}>
                        Exibido como &quot;Anônimo&quot; para os demais usuários
                      </Text>
                    ) : null}
                  </View>

                  <View
                    style={[
                      styles.userDetailTotalPill,
                      { backgroundColor: selectedPalette.medalBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.userDetailTotalText,
                        { color: selectedPalette.accent, fontVariant: typography.fontVariant },
                      ]}
                    >
                      {selectedUserEntry.totalPoints}{' '}
                      {selectedUserEntry.totalPoints === 1 ? 'pt' : 'pts'}
                    </Text>
                  </View>
                </View>

                <View style={styles.detailCompactGrid}>
                  <View
                    style={[
                      styles.detailCompactCard,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        borderRadius: radiusInput,
                      },
                    ]}
                  >
                    <View style={[styles.detailCompactIcon, { backgroundColor: colors.dangerSoft }]}>
                      <FontAwesome6 name="map-pin" size={12} color={colors.danger} />
                    </View>
                    <Text
                      style={[
                        styles.detailCompactValue,
                        { color: colors.text, fontVariant: typography.fontVariant },
                      ]}
                    >
                      {selectedReportsCount}
                    </Text>
                    <Text numberOfLines={1} style={[styles.detailCompactLabel, { color: colors.textSecondary }]}>
                      Relatos
                    </Text>
                    <Text
                      style={[
                        styles.detailCompactPts,
                        { color: colors.danger, fontVariant: typography.fontVariant },
                      ]}
                    >
                      +{selectedReportsCount * 3} pts
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.detailCompactCard,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        borderRadius: radiusInput,
                      },
                    ]}
                  >
                    <View style={[styles.detailCompactIcon, { backgroundColor: colors.successSoft }]}>
                      <FontAwesome6 name="circle-check" size={12} color={colors.success} />
                    </View>
                    <Text
                      style={[
                        styles.detailCompactValue,
                        { color: colors.text, fontVariant: typography.fontVariant },
                      ]}
                    >
                      {selectedVerificationsCount}
                    </Text>
                    <Text numberOfLines={1} style={[styles.detailCompactLabel, { color: colors.textSecondary }]}>
                      Verificações
                    </Text>
                    <Text
                      style={[
                        styles.detailCompactPts,
                        { color: colors.success, fontVariant: typography.fontVariant },
                      ]}
                    >
                      +{selectedVerificationsCount * 2} pts
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.detailCompactCard,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        borderRadius: radiusInput,
                      },
                    ]}
                  >
                    <View style={[styles.detailCompactIcon, { backgroundColor: colors.accentSoft }]}>
                      <FontAwesome6 name="comment-dots" size={12} color={colors.primary} />
                    </View>
                    <Text
                      style={[
                        styles.detailCompactValue,
                        { color: colors.text, fontVariant: typography.fontVariant },
                      ]}
                    >
                      {selectedCommentsCount}
                    </Text>
                    <Text numberOfLines={1} style={[styles.detailCompactLabel, { color: colors.textSecondary }]}>
                      Comentários
                    </Text>
                    <Text
                      style={[
                        styles.detailCompactPts,
                        { color: colors.primary, fontVariant: typography.fontVariant },
                      ]}
                    >
                      +{selectedCommentsCount} {selectedCommentsCount === 1 ? 'pt' : 'pts'}
                    </Text>
                  </View>
                </View>

                {/* Nível e Medalhas do colaborador */}
                <View style={styles.detailGamificationSection}>
                  {selectedProfileLoading ? (
                    <View
                      style={[
                        styles.detailLoadingBox,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderColor: colors.border,
                          borderRadius: radiusInput,
                        },
                      ]}
                    >
                      <ActivityIndicator size="small" color={colors.primary} />
                      <Text style={[styles.detailMetricSub, { color: colors.textSecondary }]}>
                        Carregando nível e medalhas...
                      </Text>
                    </View>
                  ) : selectedUserProfile ? (
                    <>
                      <View
                        style={[
                          styles.detailLevelCompactRow,
                          {
                            backgroundColor: colors.accentSoft,
                            borderColor: colors.primary,
                            borderRadius: radiusInput,
                          },
                        ]}
                      >
                        <View style={[styles.detailMetricIcon, { backgroundColor: colors.primary }]}>
                          <FontAwesome6
                            name={selectedUserProfile.levelInfo?.icon || 'award'}
                            size={14}
                            color={colors.primaryText}
                          />
                        </View>
                        <View style={styles.detailMetricInfo}>
                          <Text
                            numberOfLines={1}
                            style={[styles.detailMetricLabel, { color: colors.text, fontWeight: '800' }]}
                          >
                            Nível {selectedUserProfile.levelInfo?.level} •{' '}
                            {selectedUserProfile.levelInfo?.name}
                          </Text>
                        </View>
                        <View style={[styles.detailLevelPtsPill, { backgroundColor: colors.card }]}>
                          <Text
                            style={[
                              styles.detailLevelPtsText,
                              { color: colors.primary, fontVariant: typography.fontVariant },
                            ]}
                          >
                            {selectedUserProfile.stats?.lifetimePoints || 0} pts
                          </Text>
                        </View>
                      </View>

                      {(() => {
                        const unlocked = (selectedUserProfile.badges || []).filter(
                          (b) => b.unlocked
                        );
                        const activeBadgeDescription =
                          displayedBadge?.description || displayedBadge?.desc || '';
                        if (unlocked.length === 0) {
                          return (
                            <Text
                              style={[
                                styles.detailMetricSub,
                                { color: colors.textSecondary, textAlign: 'center' },
                              ]}
                            >
                              Nenhuma medalha conquistada ainda.
                            </Text>
                          );
                        }
                        return (
                          <View style={styles.detailBadgesList}>
                            {displayedBadge ? (
                              <Animated.View
                                pointerEvents="none"
                                style={[
                                  styles.detailWideBadgePopover,
                                  {
                                    backgroundColor: isDark ? '#1E293B' : '#0F172A',
                                    borderColor: goldPalette.border,
                                    borderRadius: radiusInput,
                                    opacity: badgePopoverAnim,
                                    transform: [
                                      {
                                        translateY: badgePopoverAnim.interpolate({
                                          inputRange: [0, 1],
                                          outputRange: [6, 0],
                                        }),
                                      },
                                    ],
                                  },
                                ]}
                              >
                                <Text style={styles.detailWideBadgePopoverTitle}>
                                  {displayedBadge.title}
                                </Text>
                                {activeBadgeDescription ? (
                                  <Text style={styles.detailWideBadgePopoverDesc}>
                                    {activeBadgeDescription}
                                  </Text>
                                ) : null}
                              </Animated.View>
                            ) : null}
                            <Text
                              style={[
                                styles.detailBadgesCaption,
                                { color: colors.textSecondary, textAlign: 'center' },
                              ]}
                            >
                              Medalhas ({unlocked.length}/{selectedUserProfile.badges.length}) •
                              toque no ícone para ver o nome
                            </Text>
                            <View style={styles.detailBadgeIconsWrap}>
                              {unlocked.map((badge) => {
                                const isSelected = selectedBadgeId === badge.id;
                                return (
                                  <TouchableOpacity
                                    key={badge.id}
                                    activeOpacity={0.78}
                                    onPress={() => {
                                      hapticSelection();
                                      setSelectedBadgeId((prev) =>
                                        prev === badge.id ? null : badge.id
                                      );
                                    }}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Medalha ${badge.title}`}
                                    style={[
                                      styles.detailBadgeIconBtn,
                                      isWeb ? styles.webPointer : null,
                                      {
                                        backgroundColor: isSelected
                                          ? goldPalette.accent
                                          : goldPalette.medalBg,
                                        borderColor: isSelected
                                          ? goldPalette.accent
                                          : goldPalette.border,
                                      },
                                    ]}
                                  >
                                    <FontAwesome6
                                      name={badge.icon || 'medal'}
                                      size={17}
                                      color={isSelected ? '#FFFFFF' : goldPalette.accent}
                                    />
                                  </TouchableOpacity>
                                );
                              })}
                            </View>
                          </View>
                        );
                      })()}
                    </>
                  ) : null}
                </View>
              </ScrollView>

              <View
                style={[
                  styles.rulesFooterBar,
                  {
                    backgroundColor: colors.card,
                    borderTopColor: colors.dividerColor,
                    gap: 8,
                  },
                ]}
              >
                {isSelectedMe && typeof onOpenCitizenProfile === 'function' ? (
                  <SecondaryButton
                    label="Ver minhas conquistas"
                    icon="award"
                    onPress={() => {
                      setSelectedUserEntry(null);
                      onOpenCitizenProfile();
                    }}
                  />
                ) : null}
                <PrimaryButton
                  label="Voltar ao ranking"
                  icon="arrow-left"
                  onPress={() => setSelectedUserEntry(null)}
                />
              </View>
            </>
          ) : (
            <>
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
              {!session?.isDemo && myEntry ? (
                <Pressable
                  onPress={async () => {
                    hapticSelection();
                    const text =
                      myEntry.rank === 1
                        ? `👑 Estou em #1 no Ranking Semanal do Olho na Via (${rankingData.rangeLabel}) com ${myEntry.totalPoints} pontos!`
                        : `🏆 Estou em #${myEntry.rank} no Ranking Semanal do Olho na Via (${rankingData.rangeLabel}) com ${myEntry.totalPoints} pontos!`;
                    try {
                      const prof =
                        myGamificationProfile ||
                        (selectedUserProfile && selectedUserEntry?.userId === myEntry.userId
                          ? selectedUserProfile
                          : null);
                      const levelLabel = prof?.levelInfo
                        ? `🛡️ Nível ${prof.levelInfo.level} • ${prof.levelInfo.name}`
                        : '';
                      const medalIcons = mapUnlockedBadgesToEmojis(prof?.badges);
                      const res = await shareAppContent({
                        title: 'Ranking Semanal — Olho na Via',
                        message: text,
                        fileName: `olho-na-via-ranking-top${myEntry.rank}.png`,
                        cardData: {
                          crownSymbol: myEntry.rank === 1 ? '👑' : '🏆',
                          badgeText: `Top #${myEntry.rank} da Semana`,
                          titleName: getDisplayName(myEntry),
                          subtitle: `Ranking Semanal • ${rankingData.rangeLabel}`,
                          metrics: [
                            { value: String(myEntry.totalPoints || 0), label: 'Pontos' },
                            { value: String(myEntry.reportsCount || 0), label: 'Relatos' },
                            {
                              value: String(myEntry.verificationsCount || 0),
                              label: 'Verificações',
                            },
                          ],
                          levelLabel,
                          medalIcons,
                          footerLine: 'Olho na Via • Colabore você também!',
                        },
                      });
                      if (res?.method === 'image-download') {
                        setShareFeedback('Imagem do pódio salva! Pronta para compartilhar.');
                        setTimeout(() => setShareFeedback(''), 3000);
                      } else if (res?.method === 'clipboard') {
                        setShareFeedback('Posição copiada para compartilhar!');
                        setTimeout(() => setShareFeedback(''), 2500);
                      }
                    } catch {
                      // Cancelado
                    }
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Compartilhar minha posição no ranking"
                  style={({ pressed, hovered }) => [
                    styles.headerCircleBtn,
                    isWeb ? styles.webPointer : null,
                    {
                      backgroundColor: colors.accentSoft,
                      opacity: pressed ? 0.8 : hovered ? 0.9 : 1,
                    },
                  ]}
                >
                  <FontAwesome6 name="share-nodes" size={14} color={colors.primary} />
                </Pressable>
              ) : null}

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
            {visibleAlerts.length > 0 ? (
              <View
                style={[
                  styles.rankingAlertBanner,
                  {
                    backgroundColor: goldPalette.bg,
                    borderColor: goldPalette.border,
                    borderRadius: radiusInput,
                  },
                ]}
              >
                <View style={styles.rankingAlertHeader}>
                  <View style={styles.rankingAlertTitleRow}>
                    <FontAwesome6 name="bell" size={13} color={goldPalette.accent} />
                    <Text style={[styles.rankingAlertTitle, { color: goldPalette.accent }]}>
                      Movimentação no Ranking
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => setBannerDismissed(true)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Dispensar aviso do ranking"
                    style={({ pressed }) => [
                      styles.rankingAlertDismissBtn,
                      isWeb ? styles.webPointer : null,
                      { opacity: pressed ? 0.7 : 1 },
                    ]}
                  >
                    <FontAwesome6 name="xmark" size={13} color={goldPalette.accent} />
                  </Pressable>
                </View>

                <View style={styles.rankingAlertBodyList}>
                  {visibleAlerts.map((alertItem) => (
                    <Text
                      key={alertItem.id}
                      style={[styles.rankingAlertBodyText, { color: colors.text }]}
                    >
                      {alertItem.body}
                    </Text>
                  ))}
                </View>
              </View>
            ) : null}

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
                <Text style={[styles.tapHintText, { color: colors.textSecondary }]}>
                  Toque em um colaborador para ver os detalhes da pontuação
                </Text>

                {/* Pódio Top 3 escalonado (alinhado pela base) */}
                <View style={styles.podiumRow}>
                  {podiumSlots.map((item, idx) => {
                    const isFirst = item.rank === 1;
                    const isMe = Boolean(currentUserId && item.userId === currentUserId);
                    const cfg = getPodiumConfig(item.rank);

                    return (
                      <StaggeredItem
                        key={item.userId}
                        index={idx}
                        style={[
                          isFirst ? styles.podiumSlotFirst : styles.podiumSlotSide,
                          topThree.length === 1 ? styles.podiumCardSolo : null,
                        ]}
                      >
                        <TouchableOpacity
                          activeOpacity={0.78}
                          onPress={() => {
                            hapticSelection();
                            setSelectedUserEntry(item);
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`Ver detalhes de ${getDisplayName(item)}`}
                          style={[
                            styles.podiumCard,
                            styles.podiumCardFullWidth,
                            isWeb ? styles.webPointer : null,
                            isFirst ? styles.podiumCardFirstHeight : styles.podiumCardSideHeight,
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
                            isFirst ? styles.medalCircleFirst : styles.medalCircleSide,
                            { backgroundColor: cfg.medalBg },
                          ]}
                        >
                          <FontAwesome6
                            name={cfg.icon}
                            size={isFirst ? 19 : 13}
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
                            isFirst ? styles.podiumPointsFirst : styles.podiumPointsSide,
                            { color: cfg.accent, fontVariant: typography.fontVariant },
                          ]}
                        >
                          {item.totalPoints} {item.totalPoints === 1 ? 'pt' : 'pts'}
                        </Text>
                        </TouchableOpacity>
                      </StaggeredItem>
                    );
                  })}
                </View>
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
            <View style={styles.footerSummaryRow}>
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
                  <Text
                    style={[
                      styles.footerPrimaryText,
                      { color: colors.text, fontVariant: typography.fontVariant },
                    ]}
                  >
                    Sua posição: #{myEntry.rank} • {myEntry.totalPoints}{' '}
                    {myEntry.totalPoints === 1 ? 'pt' : 'pts'}
                    {myEntry.isAnonymousInRanking ? ' (Anônimo para os demais)' : ''}
                  </Text>
                ) : (
                  <Text style={[styles.footerPrimaryText, { color: colors.text }]}>
                    Faça sua 1ª contribuição esta semana para entrar no ranking!
                  </Text>
                )}
                {shareFeedback ? (
                  <Text
                    style={[
                      styles.footerSecondaryText,
                      { color: colors.success, fontWeight: '700' },
                    ]}
                  >
                    {shareFeedback}
                  </Text>
                ) : null}
              </View>
            </View>

            {!session?.isDemo && (myEntry || typeof onOpenCitizenProfile === 'function') ? (
              <View style={styles.footerActionsRow}>
                {myEntry ? (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => {
                      hapticSelection();
                      setSelectedUserEntry(myEntry);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Ver detalhes da sua pontuação"
                    style={[
                      styles.footerActionBtn,
                      isWeb ? styles.webPointer : null,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        borderRadius: radiusInput,
                      },
                    ]}
                  >
                    <View style={styles.footerActionLeft}>
                      <FontAwesome6 name="chart-simple" size={13} color={colors.primary} />
                      <Text
                        numberOfLines={1}
                        style={[styles.footerActionText, { color: colors.text }]}
                      >
                        Ver detalhes
                      </Text>
                    </View>
                    <FontAwesome6 name="chevron-right" size={11} color={colors.textSecondary} />
                  </TouchableOpacity>
                ) : null}

                {typeof onOpenCitizenProfile === 'function' ? (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => {
                      hapticSelection();
                      onOpenCitizenProfile();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Ver meu nível, ofensiva diária e medalhas"
                    style={[
                      styles.footerActionBtn,
                      isWeb ? styles.webPointer : null,
                      {
                        backgroundColor: colors.accentSoft,
                        borderColor: colors.primary,
                        borderRadius: radiusInput,
                      },
                    ]}
                  >
                    <View style={styles.footerActionLeft}>
                      <FontAwesome6 name="award" size={13} color={colors.primary} />
                      <Text
                        numberOfLines={1}
                        style={[styles.footerActionText, { color: colors.primary }]}
                      >
                        Nível e medalhas
                      </Text>
                    </View>
                    <FontAwesome6 name="chevron-right" size={11} color={colors.primary} />
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </View>
            </>
          )}
        </Animated.View>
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
  rankingAlertBanner: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  rankingAlertHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rankingAlertTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  rankingAlertTitle: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  rankingAlertDismissBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankingAlertBodyList: {
    gap: 4,
  },
  rankingAlertBodyText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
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
    gap: 14,
  },
  tapHintText: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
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
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  podiumCardFullWidth: {
    width: '100%',
  },
  podiumSlotFirst: {
    flex: 1.25,
    minWidth: 0,
  },
  podiumSlotSide: {
    flex: 0.9,
    minWidth: 0,
  },
  podiumCardFirstHeight: {
    height: 168,
    paddingVertical: 12,
    gap: 3,
  },
  podiumCardSideHeight: {
    height: 134,
    paddingVertical: 7,
    gap: 2,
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
  medalCircleSide: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankBadgePill: {
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 999,
  },
  podiumRankTextFirst: {
    fontSize: 12,
    fontWeight: '800',
  },
  podiumRankTextSide: {
    fontSize: 11,
    fontWeight: '800',
  },
  podiumNameFirst: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
    maxWidth: '100%',
  },
  podiumNameSide: {
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
    maxWidth: '100%',
  },
  youPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  youPillText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  podiumPointsFirst: {
    fontSize: 20,
    fontWeight: '800',
    marginTop: 2,
  },
  podiumPointsSide: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 1,
  },
  podiumBreakdown: {
    fontSize: 10.5,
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
  footerMyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  footerDetailCta: {
    fontSize: 12.5,
    fontWeight: '700',
    flexShrink: 0,
  },
  userDetailHeroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  userDetailHeroLeft: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  userDetailRankLabel: {
    fontSize: 12,
    fontWeight: '800',
  },
  userDetailNameText: {
    fontSize: 16,
    fontWeight: '700',
    flexShrink: 1,
  },
  userDetailTotalPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    flexShrink: 0,
  },
  userDetailTotalText: {
    fontSize: 15,
    fontWeight: '800',
  },
  detailMetricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 10,
  },
  detailMetricIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  detailMetricInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  detailMetricLabel: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  detailMetricSub: {
    fontSize: 12,
    lineHeight: 16,
  },
  detailMetricPoints: {
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 0,
  },
  rulesScrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    gap: 12,
  },
  rulesFooterBar: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  rulesIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rulesItemsList: {
    gap: 8,
  },
  ruleItemBox: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 2,
  },
  rulePointsBadge: {
    fontSize: 14,
    fontWeight: '800',
  },
  ruleItemText: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '500',
  },
  rulesFootnote: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  detailCompactGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  detailCompactCard: {
    flex: 1,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 10,
    alignItems: 'center',
    gap: 3,
  },
  detailCompactIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  detailCompactValue: {
    fontSize: 16,
    fontWeight: '800',
  },
  detailCompactLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  detailCompactPts: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  detailLevelCompactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  detailLevelPtsPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  detailLevelPtsText: {
    fontSize: 12,
    fontWeight: '800',
  },
  detailBadgeIconsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
    overflow: 'visible',
  },
  detailWideBadgePopover: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 54,
    zIndex: 30,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: 'center',
    gap: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 10,
  },
  detailWideBadgePopoverTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FCD34D',
    textAlign: 'center',
  },
  detailWideBadgePopoverDesc: {
    fontSize: 12,
    lineHeight: 16,
    color: '#E2E8F0',
    textAlign: 'center',
  },
  detailBadgeIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailSelectedBadgePill: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
  },
  detailSelectedBadgeTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  detailGamificationSection: {
    gap: 8,
    marginTop: 4,
  },
  detailSectionTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  detailLoadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  detailBadgesList: {
    gap: 8,
  },
  detailBadgesCaption: {
    fontSize: 12,
    fontWeight: '700',
  },
  footerSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  footerActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  footerActionBtn: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  footerActionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexShrink: 1,
  },
  footerActionText: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
});

export default WeeklyRankingModal;
