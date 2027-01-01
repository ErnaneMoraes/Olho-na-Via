import { FontAwesome6, MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SharedStyles } from '../../components/StyleSheet/Styles';
import { PrimaryButton, SecondaryButton } from '../../components/common/Buttons';
import { ConfirmModal } from '../../components/common/ConfirmModal';
import { SettingsModal } from '../../components/modals/SettingsModal';
import { LeafletMapView } from '../components/LeafletMapView';
import { NewReportModal } from '../components/NewReportModal';
import { NotificationsModal } from '../components/NotificationsModal';
import { PotholeCameraModal } from '../components/PotholeCameraModal';
import { PotholeDetailModal } from '../components/PotholeDetailModal';
import { WeeklyRankingModal } from '../components/WeeklyRankingModal';
import {
  WHATS_NEW_V1_9_11_KEY,
  WHATS_NEW_VERSION,
  WhatsNewModal,
} from '../components/WhatsNewModal';
import { ForcePasswordChangeModal } from '../components/ForcePasswordChangeModal';
import { RecentReportsModal } from '../components/RecentReportsModal';
import { CitizenProfileModal } from '../components/CitizenProfileModal';
import { WeeklyRecapModal } from '../components/WeeklyRecapModal';
import { WebAccessQrCard } from '../components/WebAccessQrCard';
import { OnboardingScreen } from './OnboardingScreen';
import {
  getAnonymousModeConfirmationCopy,
  useAppSettings,
} from '../context/AppSettingsContext';
import { authService } from '../services/authService';
import { recordDiagnosticEvent } from '../services/diagnosticLogService';
import {
  fetchPendingRepairReviews,
  fetchReportNotificationHistory,
  fetchUnreadRankingNotifications,
  clearAllReportNotifications,
  deleteNotificationById,
  markAllReportNotificationsRead,
  markNotificationRead,
  markRankingNotificationsRead,
} from '../services/notificationService';
import { deletePotholePhotos } from '../services/potholeMediaService';
import {
  reverseGeocodeCoordinate,
  searchBrazilianCities,
} from '../services/geocodingService';
import {
  calculateDistanceKm,
  getResolvedLifecycleStage,
  isRealCityName,
  potholeRepository,
} from '../services/potholeRepository';
import { generateSeedPotholes } from '../services/potholeSeedService';
import {
  playLevelUpSound,
  playNotificationSound,
  playReportCreatedSound,
  playTopOneSound,
} from '../services/soundEffectsService';
import {
  checkGamificationProgression,
  clearAllStreakNotifications,
  deleteStreakNotification,
  fetchPreviousWeekRecap,
  fetchUserGamificationProfile,
  listStreakNotifications,
  markAllStreakNotificationsRead,
  markStreakNotificationRead,
  markWeeklyRecapSeen,
  recordDailyStreakNotificationIfNew,
} from '../services/gamificationService';
import { isSupabaseConfigured } from '../services/supabaseClient';
import { canCapturePotholePhotos } from '../utils/devicePlatform';
import { hapticSelection, hapticSuccess } from '../utils/haptics';
import { USE_NATIVE_DRIVER, useModalScaleIn, useReducedMotion } from '../utils/motion';

const GPS_TIMEOUT_MS = 10000;
const DEFAULT_REGION = { latitude: -19.4683, longitude: -42.5367 };
const DEFAULT_RADIUS_KM = 5;

function normalizeRadiusValue(value) {
  if (value === null || value === 'all') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_RADIUS_KM;
}

function getWebPositionWithTimeout(timeoutMs = GPS_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('WEB_GEO_UNAVAILABLE'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve(pos),
      (err) => reject(err),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 15000 }
    );
  });
}

function getCurrentPositionWithTimeout(timeoutMs = GPS_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('GPS_TIMEOUT'));
      }
    }, timeoutMs);

    Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    })
      .then((pos) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(pos);
        }
      })
      .catch((err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      });
  });
}

export function MapHomeScreen({
  session,
  onToggleAnonymousMode,
  onSetAnonymousMode,
  onSetAnonymousInRanking,
  onNicknameUpdated,
  onForcePasswordChangeResolved,
  onWhatsNewSeen,
  onLogout,
  onRequestCreateAccount,
}) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const isDesktopWeb = Platform.OS === 'web' && windowWidth >= 768;
  const {
    colors,
    isDark,
    radiusCard,
    radiusButton,
    borderWidth,
    cardShadow,
    typography,
    defaultAnonymous,
    mapRadiusKm,
    setMapRadiusKm,
    dataRefreshToken,
  } = useAppSettings();

  const initialNormalizedRadius = normalizeRadiusValue(
    mapRadiusKm === undefined ? DEFAULT_RADIUS_KM : mapRadiusKm
  );
  const leafletMapRef = useRef(null);
  const hasInitializedGpsRef = useRef(false);
  const userCoordsRef = useRef(null);
  const gpsStatusRef = useRef('loading');
  const currentBoundsRef = useRef(null);
  const postSubmitTimerRef = useRef(null);
  const whatsNewTimerRef = useRef(null);
  const hasCheckedWhatsNewRef = useRef(false);
  const radiusKmRef = useRef(initialNormalizedRadius);
  const isDemoRef = useRef(Boolean(session?.isDemo));

  const [gpsStatus, setGpsStatus] = useState('loading'); // 'loading' | 'granted' | 'denied' | 'error'
  const [userCoords, setUserCoords] = useState(null);
  const [potholes, setPotholes] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'open' | 'fixed'
  const [radiusKm, setRadiusKm] = useState(initialNormalizedRadius);
  const [detectedCity, setDetectedCity] = useState(null);
  const [selectedCity, setSelectedCity] = useState('all');
  const [isAutoCity, setIsAutoCity] = useState(true);
  const [availableCities, setAvailableCities] = useState([]);
  const [cityMenuOpen, setCityMenuOpen] = useState(false);
  const [citySearchQuery, setCitySearchQuery] = useState('');
  const [citySearchResults, setCitySearchResults] = useState([]);
  const [searchingCities, setSearchingCities] = useState(false);
  const selectedCityRef = useRef('all');
  const isAutoCityRef = useRef(true);
  const hasDetectedGpsCityRef = useRef(false);

  useEffect(() => {
    if (!cityMenuOpen) return undefined;
    const trimmed = citySearchQuery.trim();
    if (trimmed.length < 2) {
      setCitySearchResults([]);
      setSearchingCities(false);
      return undefined;
    }

    let cancelled = false;
    setSearchingCities(true);
    const timer = setTimeout(async () => {
      try {
        const results = await searchBrazilianCities(trimmed);
        if (!cancelled) {
          setCitySearchResults(Array.isArray(results) ? results : []);
        }
      } catch (_err) {
        if (!cancelled) setCitySearchResults([]);
      } finally {
        if (!cancelled) setSearchingCities(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [cityMenuOpen, citySearchQuery]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isCenteringGps, setIsCenteringGps] = useState(false);

  const [selectedPothole, setSelectedPothole] = useState(null);
  const [detailModalVisible, setDetailModalVisible] = useState(false);
  const [expandCommentsOnOpen, setExpandCommentsOnOpen] = useState(false);
  const [activeStackIds, setActiveStackIds] = useState(null);
  const [stackDrawerOpen, setStackDrawerOpen] = useState(false);
  const [detailFromStack, setDetailFromStack] = useState(false);
  const stackScrollRef = useRef(null);
  const stackScrollXRef = useRef(0);
  const stackContentWRef = useRef(0);
  const stackLayoutWRef = useRef(0);
  const [stackScrollBounds, setStackScrollBounds] = useState({ canLeft: false, canRight: false });

  const [settingsVisible, setSettingsVisible] = useState(false);
  const [recentReportsVisible, setRecentReportsVisible] = useState(false);
  const [citizenProfileVisible, setCitizenProfileVisible] = useState(false);
  const [weeklyRecapVisible, setWeeklyRecapVisible] = useState(false);
  const [weeklyRecapData, setWeeklyRecapData] = useState(null);
  const [rankingVisible, setRankingVisible] = useState(false);
  const [onboardingReplayVisible, setOnboardingReplayVisible] = useState(false);
  const [whatsNewVisible, setWhatsNewVisible] = useState(false);
  const [logoutModalVisible, setLogoutModalVisible] = useState(false);
  const [pendingAnonymousTarget, setPendingAnonymousTarget] = useState(null);

  const [cameraModalVisible, setCameraModalVisible] = useState(false);
  const [cameraContext, setCameraContext] = useState({ mode: 'new_report' });
  const [webOnlyModalVisible, setWebOnlyModalVisible] = useState(false);
  const [reportNotifications, setReportNotifications] = useState([]);
  const [rankingNotifications, setRankingNotifications] = useState([]);
  const [activeRankingAlerts, setActiveRankingAlerts] = useState([]);
  const [pendingReviewNotifications, setPendingReviewNotifications] = useState([]);
  const [notificationsVisible, setNotificationsVisible] = useState(false);
  const [openingNotificationId, setOpeningNotificationId] = useState(null);
  const [markingAllNotificationsRead, setMarkingAllNotificationsRead] = useState(false);
  const [userWeeklyRank, setUserWeeklyRank] = useState(null);
  const [forcePasswordChangeRequired, setForcePasswordChangeRequired] = useState(() =>
    Boolean(!session?.isDemo && session?.forcePasswordChange)
  );
  const [passwordResetToast, setPasswordResetToast] = useState('');
  const passwordToastTimerRef = useRef(null);

  const [newReportModalVisible, setNewReportModalVisible] = useState(false);
  const [draftMedia, setDraftMedia] = useState(null);
  const [reviewReturnPhoto, setReviewReturnPhoto] = useState(null);
  const [pendingVerificationDraft, setPendingVerificationDraft] = useState(null);
  const [postSubmitModalVisible, setPostSubmitModalVisible] = useState(false);
  const [pendingMarkAllRead, setPendingMarkAllRead] = useState(null);
  const pendingMarkAllReadRef = useRef(null);
  const [pendingDeleteNotif, setPendingDeleteNotif] = useState(null);
  const pendingDeleteNotifRef = useRef(null);
  const reducedMotion = useReducedMotion();
  const { animatedCardStyle: postSubmitCardStyle } = useModalScaleIn(postSubmitModalVisible);
  const postSubmitCheckScale = useRef(new Animated.Value(1)).current;
  const bellBadgeScale = useRef(new Animated.Value(1)).current;
  const trophyBadgeScale = useRef(new Animated.Value(1)).current;
  const prevBellCountRef = useRef(0);
  const prevTrophyCountRef = useRef(0);
  const notificationsHydratedRef = useRef(false);
  const prevWeeklyRankRef = useRef(undefined);

  const refreshNotifications = useCallback(async () => {
    if (!session?.userId || session?.isDemo) {
      notificationsHydratedRef.current = false;
      setReportNotifications([]);
      setRankingNotifications([]);
      setPendingReviewNotifications([]);
      return;
    }
    const [historyList, rankingList, pendingList, streakList] = await Promise.all([
      fetchReportNotificationHistory(session.userId, 40),
      fetchUnreadRankingNotifications(session.userId),
      fetchPendingRepairReviews(session.userId),
      listStreakNotifications(session.userId),
    ]);
    const cloudList = Array.isArray(historyList)
      ? historyList.filter((item) => item?.type !== 'ranking')
      : [];
    const nextReportList = [
      ...(Array.isArray(streakList) ? streakList : []),
      ...cloudList,
    ].sort((a, b) => Date.parse(b?.created_at || '') - Date.parse(a?.created_at || ''));
    const nextRankingList = Array.isArray(rankingList) ? rankingList : [];
    const nextPendingList = Array.isArray(pendingList) ? pendingList : [];

    if (!notificationsHydratedRef.current) {
      prevBellCountRef.current = nextReportList.filter(
        (item) => !item.is_read && item.type !== 'ranking'
      ).length;
      prevTrophyCountRef.current = nextRankingList.length;
      notificationsHydratedRef.current = true;
    }

    setReportNotifications(nextReportList);
    setRankingNotifications(nextRankingList);
    setPendingReviewNotifications(nextPendingList);
  }, [session?.userId, session?.isDemo]);

  const unreadReportNotificationsCount = useMemo(
    () => reportNotifications.filter((item) => !item.is_read && item.type !== 'ranking').length,
    [reportNotifications]
  );

  const hasUnreadStreakNotification = useMemo(
    () => reportNotifications.some((item) => !item.is_read && item.type === 'streak'),
    [reportNotifications]
  );

  const unreadRankingNotificationsCount = rankingNotifications.length;

  const pulseBadge = useCallback(
    (animValue) => {
      if (reducedMotion) {
        animValue.setValue(1);
        return;
      }
      animValue.setValue(1);
      Animated.sequence([
        Animated.timing(animValue, {
          toValue: 1.2,
          duration: 140,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.spring(animValue, {
          toValue: 1,
          friction: 5,
          tension: 160,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]).start();
    },
    [reducedMotion]
  );

  useEffect(() => {
    if (unreadReportNotificationsCount > prevBellCountRef.current) {
      pulseBadge(bellBadgeScale);
      if (notificationsHydratedRef.current) {
        playNotificationSound();
      }
    }
    prevBellCountRef.current = unreadReportNotificationsCount;
  }, [unreadReportNotificationsCount, pulseBadge, bellBadgeScale]);

  useEffect(() => {
    if (unreadRankingNotificationsCount > prevTrophyCountRef.current) {
      pulseBadge(trophyBadgeScale);
      if (notificationsHydratedRef.current) {
        const hasTopOne = rankingNotifications.some((item) =>
          /1º|líder|liderança|topo do ranking/i.test(`${item?.title || ''} ${item?.message || ''}`)
        );
        const hasRankClimb = rankingNotifications.some((item) =>
          /subiu|pódio|líder|lider|1º/i.test(
            `${item?.title || ''} ${item?.message || ''}`
          ) && !/ultrapassou você/i.test(`${item?.title || ''} ${item?.message || ''}`)
        );
        if (hasTopOne) {
          playTopOneSound();
        } else if (hasRankClimb) {
          playLevelUpSound();
        } else {
          playNotificationSound();
        }
      }
    }
    prevTrophyCountRef.current = unreadRankingNotificationsCount;
  }, [unreadRankingNotificationsCount, rankingNotifications, pulseBadge, trophyBadgeScale]);

  useEffect(() => {
    prevWeeklyRankRef.current = undefined;
  }, [session?.userId]);

  useEffect(() => {
    if (prevWeeklyRankRef.current === undefined) {
      if (userWeeklyRank !== null) {
        prevWeeklyRankRef.current = userWeeklyRank;
      }
      return;
    }
    const prev = prevWeeklyRankRef.current;
    if (userWeeklyRank && (!prev || userWeeklyRank.rank < prev.rank)) {
      if (userWeeklyRank.rank === 1 && (!prev || prev.rank !== 1)) {
        playTopOneSound();
      } else {
        playLevelUpSound();
      }
    }
    prevWeeklyRankRef.current = userWeeklyRank;
  }, [userWeeklyRank]);

  useEffect(() => {
    if (!session?.userId || session?.isDemo) {
      return undefined;
    }
    let active = true;
    fetchUserGamificationProfile(session.userId)
      .then(async (profile) => {
        if (!active || !profile) return;
        const createdStreakNotif = await recordDailyStreakNotificationIfNew(
          session.userId,
          profile.stats
        );
        if (active && createdStreakNotif) {
          setReportNotifications((prev) =>
            prev.some((n) => n.id === createdStreakNotif.id)
              ? prev
              : [createdStreakNotif, ...prev]
          );
        }
        const prog = await checkGamificationProgression(session.userId, profile);
        if (active && (prog.leveledUp || prog.newBadges.length > 0)) {
          playLevelUpSound();
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session?.userId, session?.isDemo, dataRefreshToken]);

  useEffect(() => {
    if (!session?.userId || session?.isDemo) return undefined;
    let active = true;
    fetchPreviousWeekRecap(session.userId, { force: false })
      .then((recap) => {
        if (active && recap) {
          setWeeklyRecapData(recap);
          setWeeklyRecapVisible(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session?.userId, session?.isDemo]);

  useEffect(() => {
    if (!postSubmitModalVisible) return;
    hapticSuccess();
    playReportCreatedSound();
    if (reducedMotion) {
      postSubmitCheckScale.setValue(1);
      return;
    }
    postSubmitCheckScale.setValue(0.4);
    Animated.spring(postSubmitCheckScale, {
      toValue: 1,
      friction: 4,
      tension: 140,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [postSubmitModalVisible, reducedMotion, postSubmitCheckScale]);

  useEffect(() => {
    refreshNotifications();
  }, [refreshNotifications, dataRefreshToken]);

  useEffect(() => {
    isDemoRef.current = Boolean(session?.isDemo);
  }, [session?.isDemo]);

  useEffect(() => {
    if (session?.isDemo || !session?.userId) {
      setForcePasswordChangeRequired(false);
      return undefined;
    }

    let active = true;
    setForcePasswordChangeRequired(Boolean(session?.forcePasswordChange));

    authService
      .checkLiveForcePasswordChange()
      .then((required) => {
        if (active && required) {
          setForcePasswordChangeRequired(true);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [session?.isDemo, session?.userId, session?.forcePasswordChange]);

  const handleForcePasswordCompleted = useCallback(() => {
    setForcePasswordChangeRequired(false);
    onForcePasswordChangeResolved?.();
    setPasswordResetToast('Senha atualizada com sucesso! Bem-vindo de volta.');
    if (passwordToastTimerRef.current) {
      clearTimeout(passwordToastTimerRef.current);
    }
    passwordToastTimerRef.current = setTimeout(() => {
      setPasswordResetToast('');
    }, 4500);
  }, [onForcePasswordChangeResolved]);

  const updateGpsStatus = useCallback((next) => {
    gpsStatusRef.current = next;
    setGpsStatus(next);
  }, []);

  const isAnonymousActive = session?.isDemo
    ? false
    : typeof session?.isAnonymousMode === 'boolean'
      ? session.isAnonymousMode
      : defaultAnonymous;

  const refreshUserWeeklyRank = useCallback(
    async ({
      anchorCoords = null,
      targetRadiusKm = undefined,
      targetCity = undefined,
    } = {}) => {
      if (!session?.userId || session?.isDemo || isAnonymousActive) {
        setUserWeeklyRank(null);
        return;
      }
      try {
        const activeRadius =
          targetRadiusKm === undefined
            ? radiusKmRef.current
            : normalizeRadiusValue(targetRadiusKm);
        const activeCity =
          targetCity === undefined ? selectedCityRef.current : targetCity;
        const center = anchorCoords || userCoordsRef.current || DEFAULT_REGION;
        const result = await potholeRepository.fetchWeeklyRanking({
          userLocation: center,
          radiusKm: activeRadius,
          city: activeCity,
          isDemoSession: false,
        });
        const entries = Array.isArray(result?.entries) ? result.entries : [];
        const mine = entries.find((item) => item.userId === session.userId);
        if (mine && mine.totalPoints > 0) {
          setUserWeeklyRank({ rank: mine.rank, totalPoints: mine.totalPoints });
        } else {
          setUserWeeklyRank(null);
        }
      } catch {
        // Mantém colocação atual em memória em caso de falha transitória
      }
    },
    [session?.userId, session?.isDemo, isAnonymousActive]
  );

  const handleRankingEntriesLoaded = useCallback(
    (entries) => {
      if (!session?.userId || session?.isDemo || isAnonymousActive) {
        setUserWeeklyRank(null);
        return;
      }
      const list = Array.isArray(entries) ? entries : [];
      const mine = list.find((item) => item.userId === session.userId);
      if (mine && mine.totalPoints > 0) {
        setUserWeeklyRank({ rank: mine.rank, totalPoints: mine.totalPoints });
      } else {
        setUserWeeklyRank(null);
      }
    },
    [session?.userId, session?.isDemo, isAnonymousActive]
  );

  useEffect(() => {
    if (!session?.userId || session?.isDemo || isAnonymousActive) {
      setUserWeeklyRank(null);
      return;
    }
    if (gpsStatus === 'granted') {
      refreshUserWeeklyRank();
    }
  }, [session?.userId, session?.isDemo, isAnonymousActive, gpsStatus, refreshUserWeeklyRank]);

  const activeAuthorLabel = session?.isDemo
    ? session?.nickname || 'Visitante'
    : isAnonymousActive
      ? 'Modo Anônimo'
      : session?.nickname || 'Cidadão';

  const topSafeOffset =
    Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 12) + 8;

  const syncPotholesForRadius = useCallback(
    async ({
      anchorCoords = null,
      targetRadiusKm = undefined,
      targetCity = undefined,
      showSpinner = false,
      centerOnResults = false,
    } = {}) => {
      if (showSpinner) setIsRefreshing(true);
      try {
        const isSupabaseReady = isSupabaseConfigured();
        const center = anchorCoords || userCoordsRef.current || DEFAULT_REGION;
        const activeRadius =
          targetRadiusKm === undefined
            ? radiusKmRef.current
            : normalizeRadiusValue(targetRadiusKm);
        const activeCity =
          targetCity === undefined ? selectedCityRef.current : targetCity;

        const reports = await potholeRepository.listReports({
          center,
          radiusKm: activeRadius,
          city: activeCity,
          isDemoSession: isDemoRef.current,
        });

        let combined = reports;
        if (center && !isSupabaseReady) {
          const rawSeeds = generateSeedPotholes(center.latitude, center.longitude);
          const mergedSeeds = await potholeRepository.applySeedOverrides(rawSeeds);
          const allLocal = [...reports, ...mergedSeeds];
          combined =
            activeCity === 'all'
              ? allLocal
              : typeof activeRadius === 'number' && activeRadius > 0
                ? allLocal.filter(
                    (item) =>
                      calculateDistanceKm(
                        center.latitude,
                        center.longitude,
                        Number(item?.latitude),
                        Number(item?.longitude)
                      ) <= activeRadius
                  )
                : allLocal;
        }
        if (centerOnResults && combined.length > 0) {
          const firstWithCoords = combined.find(
            (r) => Number.isFinite(Number(r?.latitude)) && Number.isFinite(Number(r?.longitude))
          );
          if (firstWithCoords) {
            leafletMapRef.current?.centerOn(
              Number(firstWithCoords.latitude),
              Number(firstWithCoords.longitude),
              13
            );
          }
        }

        setPotholes(combined);
        setSelectedPothole((prev) => {
          if (!prev) return null;
          return combined.find((item) => item.id === prev.id) || prev;
        });
        return combined;
      } finally {
        if (showSpinner) setIsRefreshing(false);
      }
    },
    []
  );

  const refreshAvailableCities = useCallback(async () => {
    try {
      const list = await potholeRepository.listAvailableCities();
      if (Array.isArray(list)) {
        setAvailableCities(list);
      }
    } catch {
      // Mantém lista atual
    }
  }, []);

  const detectAndApplyGpsCity = useCallback(
    async (coords) => {
      if (hasDetectedGpsCityRef.current) return;
      if (!coords || !Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) {
        return;
      }
      hasDetectedGpsCityRef.current = true;
      try {
        const geo = await reverseGeocodeCoordinate(coords.latitude, coords.longitude);
        const city = geo?.city;
        if (isRealCityName(city)) {
          setDetectedCity(city);
          if (isAutoCityRef.current) {
            selectedCityRef.current = city;
            setSelectedCity(city);
            await syncPotholesForRadius({
              anchorCoords: coords,
              targetCity: city,
            });
            refreshUserWeeklyRank({
              anchorCoords: coords,
              targetCity: city,
            });
          }
        }
      } catch {
        // Mantém fallback 'all' se geocoding falhar
      }
    },
    [syncPotholesForRadius, refreshUserWeeklyRank]
  );

  const handleSelectCity = useCallback(
    async (nextCity, { autoGps = false, coords: explicitCoords = null } = {}) => {
      hapticSelection();
      setCityMenuOpen(false);
      setCitySearchQuery('');
      setCitySearchResults([]);
      setStackDrawerOpen(false);
      setActiveStackIds(null);
      if (autoGps && detectedCity) {
        isAutoCityRef.current = true;
        setIsAutoCity(true);
        selectedCityRef.current = detectedCity;
        setSelectedCity(detectedCity);
        const coords = userCoordsRef.current || DEFAULT_REGION;
        leafletMapRef.current?.centerOn(coords.latitude, coords.longitude, 15);
        await syncPotholesForRadius({
          showSpinner: true,
          anchorCoords: coords,
          targetCity: detectedCity,
        });
        refreshUserWeeklyRank({ anchorCoords: coords, targetCity: detectedCity });
        return;
      }

      const resolved = nextCity || 'all';
      isAutoCityRef.current = false;
      setIsAutoCity(false);
      selectedCityRef.current = resolved;
      setSelectedCity(resolved);

      const hasExplicitCoords =
        explicitCoords &&
        Number.isFinite(Number(explicitCoords.latitude)) &&
        Number.isFinite(Number(explicitCoords.longitude));

      if (hasExplicitCoords) {
        const targetCoords = {
          latitude: Number(explicitCoords.latitude),
          longitude: Number(explicitCoords.longitude),
        };
        leafletMapRef.current?.centerOn(targetCoords.latitude, targetCoords.longitude, 13);
        await syncPotholesForRadius({
          showSpinner: true,
          anchorCoords: targetCoords,
          targetCity: resolved,
          centerOnResults: false,
        });
        refreshUserWeeklyRank({ anchorCoords: targetCoords, targetCity: resolved });
        return;
      }

      const coords = userCoordsRef.current || DEFAULT_REGION;
      const loaded = await syncPotholesForRadius({
        showSpinner: true,
        anchorCoords: coords,
        targetCity: resolved,
        centerOnResults: resolved !== 'all',
      });
      if (resolved !== 'all') {
        const hasCoordInLoaded =
          Array.isArray(loaded) &&
          loaded.some(
            (r) => Number.isFinite(Number(r?.latitude)) && Number.isFinite(Number(r?.longitude))
          );
        if (!hasCoordInLoaded) {
          const geoMatches = await searchBrazilianCities(resolved);
          const firstMatch = Array.isArray(geoMatches) ? geoMatches[0] : null;
          if (
            firstMatch &&
            Number.isFinite(Number(firstMatch.latitude)) &&
            Number.isFinite(Number(firstMatch.longitude))
          ) {
            leafletMapRef.current?.centerOn(
              Number(firstMatch.latitude),
              Number(firstMatch.longitude),
              13
            );
          }
        }
      }
      refreshUserWeeklyRank({ anchorCoords: coords, targetCity: resolved });
    },
    [detectedCity, syncPotholesForRadius, refreshUserWeeklyRank]
  );

  const acquireLocationOnce = useCallback(async () => {
    updateGpsStatus('loading');

    if (Platform.OS === 'web') {
      let webCoords = null;
      try {
        const webPos = await getWebPositionWithTimeout(GPS_TIMEOUT_MS);
        if (webPos?.coords) {
          webCoords = {
            latitude: webPos.coords.latitude,
            longitude: webPos.coords.longitude,
          };
        }
      } catch {
        try {
          const { status } = await Location.requestForegroundPermissionsAsync();
          if (status === 'granted') {
            const expoWebPos = await getCurrentPositionWithTimeout(GPS_TIMEOUT_MS);
            if (expoWebPos?.coords) {
              webCoords = {
                latitude: expoWebPos.coords.latitude,
                longitude: expoWebPos.coords.longitude,
              };
            }
          }
        } catch {
          // Usa centro padrão de fallback no desktop caso a permissão seja negada
        }
      }

      const resolvedWebCoords = webCoords || DEFAULT_REGION;
      userCoordsRef.current = resolvedWebCoords;
      setUserCoords(resolvedWebCoords);
      updateGpsStatus('granted');
      refreshAvailableCities();
      await syncPotholesForRadius({
        anchorCoords: resolvedWebCoords,
        targetRadiusKm: radiusKmRef.current,
      });
      if (webCoords) {
        detectAndApplyGpsCity(webCoords);
      }
      await recordDiagnosticEvent(
        'GPS',
        webCoords
          ? 'Geolocalização Web obtida com sucesso'
          : 'Geolocalização Web indisponível; usando centro padrão da cidade'
      );
      return;
    }

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        updateGpsStatus('denied');
        await recordDiagnosticEvent('GPS', 'Permissão de localização negada pelo usuário');
        return;
      }

      let hasCenteredInitial = false;

      // 1. Centralização instantânea usando última posição conhecida em cache do Android
      try {
        const lastKnown = await Location.getLastKnownPositionAsync({});
        if (lastKnown?.coords) {
          const quickCoords = {
            latitude: lastKnown.coords.latitude,
            longitude: lastKnown.coords.longitude,
          };
          userCoordsRef.current = quickCoords;
          setUserCoords(quickCoords);
          updateGpsStatus('granted');
          hasCenteredInitial = true;
          await syncPotholesForRadius({
            anchorCoords: quickCoords,
            targetRadiusKm: radiusKmRef.current,
          });
        }
      } catch {
        // Continua para obtenção GPS ativa
      }

      // 2. Refinamento ativo com timeout de 10s sem bloquear ou travar o app
      try {
        const freshPos = await getCurrentPositionWithTimeout(GPS_TIMEOUT_MS);
        if (freshPos?.coords) {
          const freshCoords = {
            latitude: freshPos.coords.latitude,
            longitude: freshPos.coords.longitude,
          };
          userCoordsRef.current = freshCoords;
          setUserCoords(freshCoords);
          leafletMapRef.current?.centerOn(freshCoords.latitude, freshCoords.longitude, 16);

          if (!hasCenteredInitial) {
            updateGpsStatus('granted');
          }
          await syncPotholesForRadius({
            anchorCoords: freshCoords,
            targetRadiusKm: radiusKmRef.current,
          });
          refreshAvailableCities();
          detectAndApplyGpsCity(freshCoords);
          await recordDiagnosticEvent('GPS', 'Localização GPS confirmada com sucesso');
          return;
        }
      } catch {
        // Se já centralizou via lastKnown, mantém o mapa funcionando normalmente
      }

      if (!hasCenteredInitial) {
        updateGpsStatus('error');
        await recordDiagnosticEvent('GPS', 'Não foi possível obter coordenadas GPS atuais');
      }
    } catch {
      updateGpsStatus('error');
    }
  }, [syncPotholesForRadius, updateGpsStatus]);

  // Inicializa o GPS estritamente uma única vez na montagem da tela
  useEffect(() => {
    if (hasInitializedGpsRef.current) return;
    hasInitializedGpsRef.current = true;
    acquireLocationOnce();

    return () => {
      if (postSubmitTimerRef.current) {
        clearTimeout(postSubmitTimerRef.current);
      }
      if (whatsNewTimerRef.current) {
        clearTimeout(whatsNewTimerRef.current);
      }
      if (passwordToastTimerRef.current) {
        clearTimeout(passwordToastTimerRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Exibe modal único "Novidades" somente após entrar no mapa e nunca sobre Onboarding ou troca de senha
  useEffect(() => {
    if (
      gpsStatus !== 'granted' ||
      forcePasswordChangeRequired ||
      hasCheckedWhatsNewRef.current
    ) {
      return;
    }
    hasCheckedWhatsNewRef.current = true;
    if (!session?.isDemo && session?.whatsNewSeenVersion === WHATS_NEW_VERSION) {
      return;
    }
    let active = true;

    AsyncStorage.getItem(WHATS_NEW_V1_9_11_KEY)
      .then((seen) => {
        if (!active) return;
        if (session?.isDemo && seen === 'true') return;
        whatsNewTimerRef.current = setTimeout(() => {
          if (active) {
            setWhatsNewVisible(true);
            AsyncStorage.setItem(WHATS_NEW_V1_9_11_KEY, 'true').catch(() => {});
            onWhatsNewSeen?.(WHATS_NEW_VERSION);
          }
        }, 450);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [
    gpsStatus,
    forcePasswordChangeRequired,
    session?.isDemo,
    session?.whatsNewSeenVersion,
    onWhatsNewSeen,
  ]);

  const handleDismissWhatsNew = useCallback(() => {
    setWhatsNewVisible(false);
    AsyncStorage.setItem(WHATS_NEW_V1_9_11_KEY, 'true').catch(() => {});
    onWhatsNewSeen?.(WHATS_NEW_VERSION);
  }, [onWhatsNewSeen]);

  const handleViewRankingFromWhatsNew = useCallback(() => {
    setWhatsNewVisible(false);
    AsyncStorage.setItem(WHATS_NEW_V1_9_11_KEY, 'true').catch(() => {});
    onWhatsNewSeen?.(WHATS_NEW_VERSION);
    setActiveRankingAlerts(rankingNotifications);
    setTimeout(() => {
      setRankingVisible(true);
    }, Platform.OS === 'web' ? 40 : 180);
  }, [rankingNotifications, onWhatsNewSeen]);

  const handleOpenWhatsNewFromSettings = useCallback(() => {
    setSettingsVisible(false);
    setTimeout(() => {
      setWhatsNewVisible(true);
    }, Platform.OS === 'web' ? 40 : 180);
  }, []);

  const handleOpenOnboardingFromSettings = useCallback(() => {
    setSettingsVisible(false);
    setTimeout(() => {
      setOnboardingReplayVisible(true);
    }, Platform.OS === 'web' ? 40 : 180);
  }, []);

  const handleOpenRecentReportsFromSettings = useCallback(() => {
    setSettingsVisible(false);
    setTimeout(() => {
      setRecentReportsVisible(true);
    }, Platform.OS === 'web' ? 40 : 180);
  }, []);

  const handleOpenCitizenProfileFromModal = useCallback(() => {
    setSettingsVisible(false);
    setRankingVisible(false);
    setTimeout(() => {
      setCitizenProfileVisible(true);
    }, Platform.OS === 'web' ? 40 : 180);
  }, []);

  const handleOpenWeeklyRecapFromProfile = useCallback(async () => {
    if (!session?.userId || session?.isDemo) return;
    setCitizenProfileVisible(false);
    const recap = await fetchPreviousWeekRecap(session.userId, { force: true });
    if (recap) {
      setWeeklyRecapData(recap);
      setTimeout(() => {
        setWeeklyRecapVisible(true);
      }, Platform.OS === 'web' ? 40 : 180);
    }
  }, [session?.userId, session?.isDemo]);

  const handleSelectRecentReport = useCallback((report) => {
    if (!report?.id) return;
    setRecentReportsVisible(false);
    setSettingsVisible(false);
    setPotholes((prev) =>
      prev.some((p) => p.id === report.id)
        ? prev.map((p) => (p.id === report.id ? { ...p, ...report } : p))
        : [report, ...prev]
    );
    if (Number.isFinite(report.latitude) && Number.isFinite(report.longitude)) {
      leafletMapRef.current?.centerOn(report.latitude, report.longitude, 17);
    }
    setSelectedPothole(report);
    setPendingVerificationDraft(null);
    setExpandCommentsOnOpen(false);
    setTimeout(() => {
      setDetailModalVisible(true);
    }, Platform.OS === 'web' ? 40 : 160);
  }, []);

  const handleOpenWeeklyRanking = useCallback(() => {
    setActiveRankingAlerts(rankingNotifications);
    setRankingVisible(true);
  }, [rankingNotifications]);

  const handleMarkRankingAlertsRead = useCallback(async () => {
    if (!session?.userId || session?.isDemo) return;
    const ok = await markRankingNotificationsRead(session.userId);
    if (ok) {
      setRankingNotifications([]);
    }
  }, [session?.userId, session?.isDemo]);

  // Ao voltar das Configurações do Android apenas quando a permissão estava negada
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && gpsStatusRef.current === 'denied') {
        acquireLocationOnce();
      }
    });
    return () => sub.remove();
  }, [acquireLocationOnce]);

  const handleCenterMyLocation = useCallback(async () => {
    if (isCenteringGps) return;
    setIsCenteringGps(true);

    if (userCoordsRef.current) {
      leafletMapRef.current?.centerOn(
        userCoordsRef.current.latitude,
        userCoordsRef.current.longitude,
        16
      );
    }

    try {
      const freshPos =
        Platform.OS === 'web'
          ? await getWebPositionWithTimeout(GPS_TIMEOUT_MS)
          : await getCurrentPositionWithTimeout(GPS_TIMEOUT_MS);
      if (freshPos?.coords) {
        const freshCoords = {
          latitude: freshPos.coords.latitude,
          longitude: freshPos.coords.longitude,
        };
        userCoordsRef.current = freshCoords;
        setUserCoords(freshCoords);
        leafletMapRef.current?.centerOn(freshCoords.latitude, freshCoords.longitude, 16);
      }
    } catch {
      // Mantém centralizado na última posição conhecida sem recarregar a tela
    } finally {
      setIsCenteringGps(false);
    }
  }, [isCenteringGps]);

  const filterCounts = useMemo(() => {
    const nowMs = Date.now();
    let all = 0;
    let open = 0;
    let fixed = 0;
    for (const item of potholes) {
      const stage = getResolvedLifecycleStage(item, nowMs);
      if (stage === 'open') {
        open += 1;
        all += 1;
      } else if (stage === 'main_and_resolved') {
        fixed += 1;
        all += 1;
      } else if (stage === 'resolved_only') {
        fixed += 1;
      }
    }
    return { all, open, fixed };
  }, [potholes]);

  const filteredPotholes = useMemo(() => {
    const nowMs = Date.now();
    if (statusFilter === 'open') {
      return potholes.filter((item) => getResolvedLifecycleStage(item, nowMs) === 'open');
    }
    if (statusFilter === 'fixed') {
      return potholes.filter((item) => {
        const stage = getResolvedLifecycleStage(item, nowMs);
        return stage === 'main_and_resolved' || stage === 'resolved_only';
      });
    }
    return potholes.filter((item) => {
      const stage = getResolvedLifecycleStage(item, nowMs);
      return stage === 'open' || stage === 'main_and_resolved';
    });
  }, [potholes, statusFilter]);

  const handleRegionChange = useCallback((payload) => {
    if (payload?.bounds) {
      currentBoundsRef.current = payload.bounds;
    }
  }, []);

  const handleManualRefresh = useCallback(() => {
    if (isRefreshing) return;
    const coords = userCoordsRef.current || DEFAULT_REGION;
    refreshAvailableCities();
    syncPotholesForRadius({
      showSpinner: true,
      anchorCoords: coords,
      targetRadiusKm: radiusKmRef.current,
      targetCity: selectedCityRef.current,
    });
    refreshNotifications();
    refreshUserWeeklyRank({
      anchorCoords: coords,
      targetRadiusKm: radiusKmRef.current,
      targetCity: selectedCityRef.current,
    });
  }, [
    isRefreshing,
    refreshAvailableCities,
    syncPotholesForRadius,
    refreshNotifications,
    refreshUserWeeklyRank,
  ]);

  const handleSelectRadius = useCallback(
    (nextKm) => {
      const nextValue = normalizeRadiusValue(nextKm);
      if (nextValue === radiusKmRef.current) return;
      radiusKmRef.current = nextValue;
      setRadiusKm(nextValue);
      setMapRadiusKm?.(nextValue);
      const coords = userCoordsRef.current || DEFAULT_REGION;
      syncPotholesForRadius({
        showSpinner: true,
        anchorCoords: coords,
        targetRadiusKm: nextValue,
      });
      refreshUserWeeklyRank({ anchorCoords: coords, targetRadiusKm: nextValue });
    },
    [setMapRadiusKm, syncPotholesForRadius, refreshUserWeeklyRank]
  );

  const handleOpenNotification = useCallback(
    async (item) => {
      if (!item || openingNotificationId) return;
      setOpeningNotificationId(item.id);
      try {
        if (!item.is_read) {
          if (item.type === 'streak') {
            await markStreakNotificationRead(session?.userId, item.id);
          } else {
            await markNotificationRead(item.id);
          }
          setReportNotifications((prev) =>
            prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
          );
        }

        if (item.type === 'streak') {
          setNotificationsVisible(false);
          setTimeout(() => {
            setCitizenProfileVisible(true);
          }, Platform.OS === 'web' ? 40 : 160);
          return;
        }

        if (!item.pothole_id) {
          return;
        }

        let target = potholes.find((p) => p.id === item.pothole_id) || null;
        if (!target) {
          target = await potholeRepository.getReportById(item.pothole_id);
          if (target) {
            setPotholes((prev) =>
              prev.some((p) => p.id === target.id) ? prev : [target, ...prev]
            );
          }
        }

        setNotificationsVisible(false);

        if (target) {
          leafletMapRef.current?.centerOn(target.latitude, target.longitude, 17);
          setSelectedPothole(target);
          setPendingVerificationDraft(null);
          setExpandCommentsOnOpen(
            item.type === 'pothole_comment' || item.type === 'comment'
          );
          setTimeout(() => {
            setDetailModalVisible(true);
          }, Platform.OS === 'web' ? 40 : 160);
        }
      } finally {
        setOpeningNotificationId(null);
      }
    },
    [openingNotificationId, potholes]
  );

  const commitPendingMarkAllRead = useCallback(async () => {
    const pending = pendingMarkAllReadRef.current;
    if (!pending) return;
    pendingMarkAllReadRef.current = null;
    setPendingMarkAllRead(null);
    setMarkingAllNotificationsRead(true);
    try {
      const [ok] = await Promise.all([
        markAllReportNotificationsRead(pending.userId),
        markAllStreakNotificationsRead(pending.userId),
      ]);
      if (!ok) {
        setReportNotifications(pending.previousList);
      }
    } catch {
      setReportNotifications(pending.previousList);
    } finally {
      setMarkingAllNotificationsRead(false);
    }
  }, []);

  const handleUndoMarkAllRead = useCallback(() => {
    const pending = pendingMarkAllReadRef.current;
    if (!pending) return;
    pendingMarkAllReadRef.current = null;
    setPendingMarkAllRead(null);
    hapticSelection();
    setReportNotifications(pending.previousList);
  }, []);

  const commitPendingDeleteNotif = useCallback(async (overridePayload = null) => {
    const pending = overridePayload || pendingDeleteNotifRef.current;
    if (!pending) return;
    pendingDeleteNotifRef.current = null;
    setPendingDeleteNotif(null);
    try {
      let ok = true;
      if (pending.type === 'all') {
        const [cloudOk] = await Promise.all([
          clearAllReportNotifications(pending.userId),
          clearAllStreakNotifications(pending.userId),
        ]);
        ok = cloudOk;
      } else if (String(pending.itemId || '').startsWith('streak_')) {
        await deleteStreakNotification(pending.userId, pending.itemId);
      } else {
        ok = await deleteNotificationById(pending.itemId);
      }
      if (!ok) {
        setReportNotifications(pending.previousList);
      }
    } catch {
      setReportNotifications(pending.previousList);
    }
  }, []);

  const handleUndoDeleteNotif = useCallback(() => {
    const pending = pendingDeleteNotifRef.current;
    if (!pending) return;
    pendingDeleteNotifRef.current = null;
    setPendingDeleteNotif(null);
    hapticSelection();
    setReportNotifications(pending.previousList);
  }, []);

  const handleDeleteNotification = useCallback(
    (item) => {
      if (!item?.id || !session?.userId || session?.isDemo) return;
      if (pendingDeleteNotifRef.current) {
        commitPendingDeleteNotif(pendingDeleteNotifRef.current);
      }
      hapticSelection();
      const payload = {
        type: 'single',
        userId: session.userId,
        itemId: item.id,
        previousList: reportNotifications,
      };
      pendingDeleteNotifRef.current = payload;
      setPendingDeleteNotif(payload);
      setReportNotifications((prev) => prev.filter((n) => n.id !== item.id));
    },
    [session?.userId, session?.isDemo, reportNotifications, commitPendingDeleteNotif]
  );

  const handleClearAllReportNotifications = useCallback(() => {
    if (!session?.userId || session?.isDemo) return;
    if (pendingDeleteNotifRef.current) {
      commitPendingDeleteNotif(pendingDeleteNotifRef.current);
    }
    hapticSelection();
    if (pendingMarkAllReadRef.current) {
      pendingMarkAllReadRef.current = null;
      setPendingMarkAllRead(null);
    }
    const payload = {
      type: 'all',
      userId: session.userId,
      itemId: null,
      previousList: reportNotifications,
    };
    pendingDeleteNotifRef.current = payload;
    setPendingDeleteNotif(payload);
    setReportNotifications([]);
  }, [session?.userId, session?.isDemo, reportNotifications, commitPendingDeleteNotif]);

  const handleMarkAllReportNotificationsRead = useCallback(() => {
    if (!session?.userId || session?.isDemo || markingAllNotificationsRead) return;
    if (pendingMarkAllReadRef.current) return;
    hapticSelection();
    const payload = { userId: session.userId, previousList: reportNotifications };
    pendingMarkAllReadRef.current = payload;
    setPendingMarkAllRead(payload);
    setReportNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
  }, [session?.userId, session?.isDemo, markingAllNotificationsRead, reportNotifications]);

  useEffect(() => {
    if (!notificationsVisible) {
      if (pendingMarkAllReadRef.current) {
        commitPendingMarkAllRead();
      }
      if (pendingDeleteNotifRef.current) {
        commitPendingDeleteNotif();
      }
    }
  }, [notificationsVisible, commitPendingMarkAllRead, commitPendingDeleteNotif]);

  useEffect(
    () => () => {
      if (pendingMarkAllReadRef.current) {
        commitPendingMarkAllRead();
      }
      if (pendingDeleteNotifRef.current) {
        commitPendingDeleteNotif();
      }
    },
    [commitPendingMarkAllRead, commitPendingDeleteNotif]
  );

  const updateStackScrollBounds = useCallback(() => {
    const maxScroll = Math.max(0, stackContentWRef.current - stackLayoutWRef.current);
    const x = stackScrollXRef.current;
    const canLeft = x > 4;
    const canRight = maxScroll - x > 4;
    setStackScrollBounds((prev) =>
      prev.canLeft === canLeft && prev.canRight === canRight ? prev : { canLeft, canRight }
    );
  }, []);

  const scrollStackBy = useCallback((deltaX) => {
    const node = stackScrollRef.current;
    if (!node) return;
    const maxScroll = Math.max(0, stackContentWRef.current - stackLayoutWRef.current);
    const nextX = Math.max(0, Math.min(maxScroll, stackScrollXRef.current + deltaX));
    stackScrollXRef.current = nextX;
    if (typeof node.scrollTo === 'function') {
      node.scrollTo({ x: nextX, animated: true });
    } else if (typeof node.scrollLeft === 'number') {
      node.scrollLeft = nextX;
    }
    updateStackScrollBounds();
  }, [updateStackScrollBounds]);

  const activeStackItems = useMemo(() => {
    if (!Array.isArray(activeStackIds) || activeStackIds.length === 0) return [];
    const byId = new Map(filteredPotholes.map((item) => [item.id, item]));
    return activeStackIds.map((id) => byId.get(id)).filter(Boolean);
  }, [activeStackIds, filteredPotholes]);

  useEffect(() => {
    stackScrollXRef.current = 0;
    if (activeStackItems.length === 0) {
      setStackScrollBounds({ canLeft: false, canRight: false });
      return undefined;
    }
    if (stackScrollRef.current?.scrollTo) {
      stackScrollRef.current.scrollTo({ x: 0, animated: false });
    }
    if (Platform.OS !== 'web') return undefined;
    const scrollNode = stackScrollRef.current?.getScrollableNode?.();
    if (!scrollNode || typeof scrollNode.addEventListener !== 'function') return undefined;

    const handleWheel = (ev) => {
      if (Math.abs(ev.deltaY) > Math.abs(ev.deltaX)) {
        ev.preventDefault();
        scrollNode.scrollLeft += ev.deltaY;
        stackScrollXRef.current = scrollNode.scrollLeft;
        updateStackScrollBounds();
      }
    };
    scrollNode.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      scrollNode.removeEventListener('wheel', handleWheel);
    };
  }, [activeStackItems, updateStackScrollBounds]);

  const handleMarkerPressById = useCallback(
    (markerId, options = null) => {
      const found = potholes.find((item) => item.id === markerId);
      if (!found) return;
      const fromStack = Boolean(options?.fromStack);
      setStackDrawerOpen(false);
      if (!fromStack) {
        setActiveStackIds(null);
      }
      setDetailFromStack(fromStack);
      setSelectedPothole(found);
      setPendingVerificationDraft(null);
      setExpandCommentsOnOpen(false);
      setDetailModalVisible(true);
    },
    [potholes]
  );

  useEffect(() => {
    if (!Array.isArray(activeStackItems) || activeStackItems.length === 0) return;
    if (typeof Image?.prefetch !== 'function') return;
    for (const item of activeStackItems) {
      const heroUrl = item?.fullUri || item?.thumbUri || item?.remoteThumbUrl;
      const thumbUrl = item?.thumbUri || item?.remoteThumbUrl;
      if (heroUrl && typeof heroUrl === 'string' && heroUrl.startsWith('http')) {
        Image.prefetch(heroUrl).catch(() => {});
      }
      if (thumbUrl && thumbUrl !== heroUrl && typeof thumbUrl === 'string' && thumbUrl.startsWith('http')) {
        Image.prefetch(thumbUrl).catch(() => {});
      }
    }
  }, [activeStackItems]);

  const activeStackNav = useMemo(() => {
    if (!detailFromStack || !detailModalVisible || !selectedPothole || activeStackItems.length <= 1) {
      return null;
    }
    const idx = activeStackItems.findIndex((item) => item.id === selectedPothole.id);
    if (idx < 0) return null;
    const prevReport = idx > 0 ? activeStackItems[idx - 1] : null;
    const nextReport = idx < activeStackItems.length - 1 ? activeStackItems[idx + 1] : null;
    return {
      index: idx,
      total: activeStackItems.length,
      prevReport,
      nextReport,
      onPrev: prevReport
        ? () => handleMarkerPressById(prevReport.id, { fromStack: true })
        : null,
      onNext: nextReport
        ? () => handleMarkerPressById(nextReport.id, { fromStack: true })
        : null,
    };
  }, [detailFromStack, detailModalVisible, selectedPothole, activeStackItems, handleMarkerPressById]);

  const closeStackDrawer = useCallback(() => {
    setStackDrawerOpen(false);
    setActiveStackIds(null);
  }, []);

  const handleStackPress = useCallback(
    (payload) => {
      hapticSelection();
      const nextIds = Array.isArray(payload?.ids) ? payload.ids.filter(Boolean) : [];
      if (nextIds.length === 0) {
        closeStackDrawer();
        return;
      }
      const currentIds = Array.isArray(activeStackIds) ? activeStackIds : [];
      const isSameStack =
        currentIds.length > 0 &&
        currentIds.length === nextIds.length &&
        nextIds.every((id) => currentIds.includes(id));
      if (stackDrawerOpen && isSameStack && !detailModalVisible) {
        const firstId = activeStackItems[0]?.id || nextIds[0];
        if (firstId) {
          setStackDrawerOpen(false);
          handleMarkerPressById(firstId, { fromStack: true });
          return;
        }
      }
      setActiveStackIds(nextIds);
      setStackDrawerOpen(true);
    },
    [
      activeStackIds,
      activeStackItems,
      closeStackDrawer,
      detailModalVisible,
      handleMarkerPressById,
      stackDrawerOpen,
    ]
  );

  const handleMapEmptyPress = useCallback(() => {
    closeStackDrawer();
  }, [closeStackDrawer]);

  const handleOpenReportCamera = useCallback(() => {
    if (isDemoRef.current) return;
    hapticSelection();
    if (!canCapturePotholePhotos()) {
      setDetailModalVisible(false);
      setWebOnlyModalVisible(true);
      return;
    }
    if (!userCoordsRef.current) return;
    setDetailModalVisible(false);
    setCameraContext({ mode: 'new_report' });
    setCameraModalVisible(true);
  }, []);

  const handleStartVerification = useCallback((pothole, nextStatus) => {
    if (isDemoRef.current) return;
    if (!canCapturePotholePhotos()) {
      setDetailModalVisible(false);
      setWebOnlyModalVisible(true);
      return;
    }
    setDetailModalVisible(false);
    setCameraContext({
      mode: 'verification',
      pothole,
      nextStatus,
    });
    setCameraModalVisible(true);
  }, []);

  const handleCameraClose = useCallback(() => {
    setCameraModalVisible(false);
    setReviewReturnPhoto(null);
    if (cameraContext.mode === 'verification' && selectedPothole) {
      setDetailModalVisible(true);
    }
  }, [cameraContext, selectedPothole]);

  const handlePhotoConfirmed = useCallback(
    (media) => {
      setCameraModalVisible(false);
      setReviewReturnPhoto(null);
      if (cameraContext.mode === 'verification') {
        setPendingVerificationDraft({
          nextStatus: cameraContext.nextStatus,
          media,
        });
        setDetailModalVisible(true);
      } else {
        setDraftMedia(media);
        setNewReportModalVisible(true);
      }
    },
    [cameraContext]
  );

  const handleRetakeFromReport = useCallback(async () => {
    if (draftMedia) {
      await deletePotholePhotos(draftMedia.thumbUri, draftMedia.fullUri);
    }
    setDraftMedia(null);
    setReviewReturnPhoto(null);
    setNewReportModalVisible(false);
    setCameraContext({ mode: 'new_report' });
    setCameraModalVisible(true);
  }, [draftMedia]);

  const handleBackToPhotoReview = useCallback(() => {
    if (!draftMedia?.fullUri && !draftMedia?.thumbUri) {
      handleRetakeFromReport();
      return;
    }
    setNewReportModalVisible(false);
    setCameraContext({ mode: 'new_report' });
    setReviewReturnPhoto({
      uri: draftMedia.fullUri || draftMedia.thumbUri,
      width: draftMedia.width || null,
      height: draftMedia.height || null,
      capturedCoords: draftMedia.capturedCoords || null,
    });
    setCameraModalVisible(true);
  }, [draftMedia, handleRetakeFromReport]);

  const handleReportPublished = useCallback(
    (newReport) => {
      setNewReportModalVisible(false);
      setCameraModalVisible(false);
      setDraftMedia(null);
      setPotholes((prev) => [newReport, ...prev]);
      setSelectedPothole(null);
      setPendingVerificationDraft(null);
      setDetailModalVisible(false);
      leafletMapRef.current?.centerOn(newReport.latitude, newReport.longitude, 17);
      refreshNotifications();
      refreshUserWeeklyRank();
      if (postSubmitTimerRef.current) {
        clearTimeout(postSubmitTimerRef.current);
      }
      postSubmitTimerRef.current = setTimeout(() => {
        setPostSubmitModalVisible(true);
      }, Platform.OS === 'web' ? 40 : 180);
    },
    [refreshNotifications, refreshUserWeeklyRank]
  );

  const handlePostSubmitBackToMap = useCallback(() => {
    if (postSubmitTimerRef.current) {
      clearTimeout(postSubmitTimerRef.current);
      postSubmitTimerRef.current = null;
    }
    setPostSubmitModalVisible(false);
  }, []);

  const handlePostSubmitNewReport = useCallback(() => {
    setPostSubmitModalVisible(false);
    if (postSubmitTimerRef.current) {
      clearTimeout(postSubmitTimerRef.current);
    }
    postSubmitTimerRef.current = setTimeout(() => {
      handleOpenReportCamera();
    }, Platform.OS === 'web' ? 40 : 180);
  }, [handleOpenReportCamera]);

  const handleVerificationSaved = useCallback(
    (updatedPothole) => {
      setPendingVerificationDraft(null);
      setSelectedPothole(updatedPothole);
      setPotholes((prev) =>
        prev.map((item) => (item.id === updatedPothole.id ? updatedPothole : item))
      );
      refreshNotifications();
      refreshUserWeeklyRank();
    },
    [refreshNotifications, refreshUserWeeklyRank]
  );

  const handleViewCountUpdated = useCallback((potholeId, nextViewCount) => {
    if (!potholeId || !Number.isFinite(nextViewCount)) return;
    setPotholes((prev) =>
      prev.map((item) => (item.id === potholeId ? { ...item, viewCount: nextViewCount } : item))
    );
    setSelectedPothole((prev) =>
      prev && prev.id === potholeId ? { ...prev, viewCount: nextViewCount } : prev
    );
  }, []);

  const handleCommentCountUpdated = useCallback(
    (potholeId, nextCommentsCount) => {
      if (!potholeId || !Number.isFinite(nextCommentsCount)) return;
      const normalized = Math.max(0, Number(nextCommentsCount));
      setPotholes((prev) =>
        prev.map((item) =>
          item.id === potholeId
            ? { ...item, commentsCount: normalized, hasComments: normalized > 0 }
            : item
        )
      );
      setSelectedPothole((prev) =>
        prev && prev.id === potholeId
          ? { ...prev, commentsCount: normalized, hasComments: normalized > 0 }
          : prev
      );
      refreshNotifications();
      refreshUserWeeklyRank();
    },
    [refreshNotifications, refreshUserWeeklyRank]
  );

  const handleAdminPotholeDeleted = useCallback((deletedId) => {
    setDetailModalVisible(false);
    setSelectedPothole(null);
    setPendingVerificationDraft(null);
    setPotholes((prev) => prev.filter((item) => item.id !== deletedId));
  }, []);

  const handleAdminUpdateDeleted = useCallback((potholeId, deletedUpdateId) => {
    const stripUpdate = (item) => {
      if (item.id !== potholeId) return item;
      const nextVerifs = Array.isArray(item.verifications)
        ? item.verifications.filter((v) => v.id !== deletedUpdateId)
        : [];
      return { ...item, verifications: nextVerifs };
    };
    setPotholes((prev) => prev.map(stripUpdate));
    setSelectedPothole((prev) => (prev ? stripUpdate(prev) : null));
  }, []);

  const handleRequestToggleAnonymous = useCallback(() => {
    if (session?.isDemo) return;
    setPendingAnonymousTarget(!isAnonymousActive);
  }, [session?.isDemo, isAnonymousActive]);

  const handleConfirmAnonymousChange = useCallback(async () => {
    if (pendingAnonymousTarget === null) return;
    const targetVal = Boolean(pendingAnonymousTarget);
    setPendingAnonymousTarget(null);
    if (typeof onSetAnonymousMode === 'function') {
      await onSetAnonymousMode(targetVal);
    } else if (typeof onToggleAnonymousMode === 'function') {
      await onToggleAnonymousMode();
    }
  }, [pendingAnonymousTarget, onSetAnonymousMode, onToggleAnonymousMode]);

  const handleRequestLogoutFromSettings = useCallback(() => {
    setSettingsVisible(false);
    setTimeout(() => {
      setLogoutModalVisible(true);
    }, Platform.OS === 'web' ? 40 : 180);
  }, []);

  const anonConfirmCopy = getAnonymousModeConfirmationCopy(Boolean(pendingAnonymousTarget));

  const renderUserRankMicroBadge = () => {
    if (
      session?.isDemo ||
      isAnonymousActive ||
      !userWeeklyRank ||
      !(userWeeklyRank.totalPoints > 0)
    ) {
      return null;
    }

    const rankNum = Number(userWeeklyRank.rank);
    if (!Number.isFinite(rankNum) || rankNum < 1) {
      return null;
    }

    if (rankNum === 1) {
      return (
        <View
          style={[
            styles.rankMicroPill,
            {
              backgroundColor: isDark ? 'rgba(217, 119, 6, 0.24)' : '#FEF3C7',
              borderColor: isDark ? 'rgba(251, 191, 36, 0.48)' : '#F59E0B',
            },
          ]}
        >
          <MaterialCommunityIcons name="crown" size={14} color="#D97706" />
          <Text
            style={[
              styles.rankMicroText,
              { color: isDark ? '#FBBF24' : '#B45309', fontVariant: typography.fontVariant },
            ]}
          >
            #1
          </Text>
        </View>
      );
    }

    if (rankNum === 2) {
      return (
        <View
          style={[
            styles.rankMicroPill,
            {
              backgroundColor: isDark ? 'rgba(100, 116, 139, 0.26)' : '#F1F5F9',
              borderColor: isDark ? 'rgba(148, 163, 184, 0.48)' : '#CBD5E1',
            },
          ]}
        >
          <MaterialCommunityIcons name="medal" size={14} color="#64748B" />
          <Text
            style={[
              styles.rankMicroText,
              { color: isDark ? '#E2E8F0' : '#475569', fontVariant: typography.fontVariant },
            ]}
          >
            #2
          </Text>
        </View>
      );
    }

    if (rankNum === 3) {
      return (
        <View
          style={[
            styles.rankMicroPill,
            {
              backgroundColor: isDark ? 'rgba(194, 65, 12, 0.24)' : '#FFEDD5',
              borderColor: isDark ? 'rgba(251, 146, 60, 0.48)' : '#FDBA74',
            },
          ]}
        >
          <MaterialCommunityIcons name="medal" size={14} color="#C2410C" />
          <Text
            style={[
              styles.rankMicroText,
              { color: isDark ? '#FB923C' : '#9A3412', fontVariant: typography.fontVariant },
            ]}
          >
            #3
          </Text>
        </View>
      );
    }

    return (
      <View
        style={[
          styles.rankMicroPill,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
          },
        ]}
      >
        <Text
          style={[
            styles.rankMicroText,
            { color: colors.textSecondary, fontVariant: typography.fontVariant },
          ]}
        >
          #{rankNum}
        </Text>
      </View>
    );
  };

  const renderTopBarCard = () => (
    <View
      style={[
        !isDesktopWeb ? SharedStyles.contentContainer : styles.desktopCardFullWidth,
        styles.topBar,
        cardShadow,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
          borderWidth,
          borderRadius: radiusCard,
        },
      ]}
    >
      <Pressable
        onPress={session?.isDemo ? undefined : handleRequestToggleAnonymous}
        disabled={Boolean(session?.isDemo)}
        accessibilityRole={session?.isDemo ? undefined : 'button'}
        accessibilityLabel={
          session?.isDemo
            ? 'Modo Demonstração'
            : isAnonymousActive
              ? 'Alternar para Modo Identificado'
              : 'Alternar para Modo Anônimo'
        }
        android_ripple={session?.isDemo ? undefined : { color: colors.accentSoft }}
        style={({ pressed, hovered }) => [
          styles.identityPill,
          Platform.OS === 'web' && !session?.isDemo ? styles.webPointer : null,
          {
            backgroundColor: session?.isDemo
              ? colors.surfaceMuted
              : isAnonymousActive
                ? colors.surfaceMuted
                : colors.accentSoft,
            borderRadius: radiusButton,
            opacity: pressed ? 0.85 : hovered && !session?.isDemo ? 0.92 : 1,
          },
        ]}
      >
        <FontAwesome6
          name={
            session?.isDemo ? 'eye' : isAnonymousActive ? 'user-secret' : 'user-check'
          }
          size={15}
          color={
            session?.isDemo
              ? colors.textSecondary
              : isAnonymousActive
                ? colors.textSecondary
                : colors.primary
          }
        />
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[
            styles.identityText,
            {
              color: session?.isDemo
                ? colors.text
                : isAnonymousActive
                  ? colors.text
                  : colors.primary,
            },
          ]}
        >
          {session?.isDemo ? 'Demonstração' : activeAuthorLabel}
        </Text>
        {renderUserRankMicroBadge()}
      </Pressable>

      <View style={styles.topActions}>
        <Pressable
          onPress={handleOpenWeeklyRanking}
          accessibilityLabel="Abrir Ranking Semanal"
          style={({ pressed, hovered }) => [
            styles.iconActionBtn,
            Platform.OS === 'web' ? styles.webPointer : null,
            {
              backgroundColor: isDark ? 'rgba(217, 119, 6, 0.2)' : '#FEF3C7',
              borderWidth: 1,
              borderColor: isDark ? 'rgba(253, 230, 138, 0.35)' : '#FDE68A',
              borderRadius: radiusButton,
              opacity: pressed ? 0.8 : hovered ? 0.9 : 1,
            },
          ]}
        >
          <FontAwesome6 name="trophy" size={19} color="#D97706" />
          {!session?.isDemo && unreadRankingNotificationsCount > 0 ? (
            <Animated.View
              style={[
                styles.notifBadge,
                { backgroundColor: colors.danger, transform: [{ scale: trophyBadgeScale }] },
              ]}
            >
              <Text style={styles.notifBadgeText}>
                {unreadRankingNotificationsCount > 9 ? '9+' : unreadRankingNotificationsCount}
              </Text>
            </Animated.View>
          ) : null}
        </Pressable>

        {session && !session.isDemo ? (
          <Pressable
            onPress={() => {
              refreshNotifications();
              setNotificationsVisible(true);
            }}
            accessibilityLabel="Abrir Notificações"
            style={({ pressed, hovered }) => [
              styles.iconActionBtn,
              Platform.OS === 'web' ? styles.webPointer : null,
              {
                backgroundColor:
                  unreadReportNotificationsCount > 0 ? colors.accentSoft : colors.surfaceMuted,
                borderRadius: radiusButton,
                opacity: pressed ? 0.8 : hovered ? 0.88 : 1,
              },
            ]}
          >
            <FontAwesome6
              name="bell"
              size={20}
              color={unreadReportNotificationsCount > 0 ? colors.primary : colors.text}
            />
            {unreadReportNotificationsCount > 0 ? (
              <Animated.View
                style={[
                  styles.notifBadge,
                  {
                    backgroundColor: hasUnreadStreakNotification ? '#EF4444' : colors.danger,
                    transform: [{ scale: bellBadgeScale }],
                  },
                ]}
              >
                {hasUnreadStreakNotification ? (
                  <FontAwesome6 name="fire" size={10} color="#FFFFFF" />
                ) : (
                  <Text style={styles.notifBadgeText}>
                    {unreadReportNotificationsCount > 9 ? '9+' : unreadReportNotificationsCount}
                  </Text>
                )}
              </Animated.View>
            ) : null}
          </Pressable>
        ) : null}

        <Pressable
          onPress={() => setSettingsVisible(true)}
          accessibilityLabel="Abrir Configurações"
          style={({ pressed, hovered }) => [
            styles.iconActionBtn,
            Platform.OS === 'web' ? styles.webPointer : null,
            {
              backgroundColor: colors.surfaceMuted,
              borderRadius: radiusButton,
              opacity: pressed ? 0.8 : hovered ? 0.88 : 1,
            },
          ]}
        >
          <FontAwesome6 name="gear" size={20} color={colors.text} />
        </Pressable>
      </View>
    </View>
  );

  const renderCitySelectorContent = () => {
    const isAllCities = selectedCity === 'all';
    const isUsingGpsCity = Boolean(isAutoCity && detectedCity && selectedCity === detectedCity);
    const activeLabel = isAllCities ? 'Todas as cidades' : selectedCity;

    const mergedOptions = [];
    const seenNorm = new Set();
    if (detectedCity && isRealCityName(detectedCity)) {
      const norm = detectedCity.trim().toLowerCase();
      seenNorm.add(norm);
      const match = availableCities.find((c) => c.city.trim().toLowerCase() === norm);
      mergedOptions.push({ city: detectedCity, count: match?.count ?? null, isGps: true });
    }
    for (const entry of availableCities) {
      const norm = String(entry.city || '').trim().toLowerCase();
      if (!norm || seenNorm.has(norm)) continue;
      seenNorm.add(norm);
      mergedOptions.push({ city: entry.city, count: entry.count, isGps: false });
    }

    const trimmedQuery = citySearchQuery.trim();
    const isSearchMode = trimmedQuery.length >= 2;
    const normalizedQuery = trimmedQuery.toLowerCase();

    const displayOptions = [];
    if (isSearchMode) {
      const seenDisplay = new Set();
      for (const opt of mergedOptions) {
        if (String(opt.city || '').toLowerCase().includes(normalizedQuery)) {
          const key = String(opt.city || '').trim().toLowerCase();
          seenDisplay.add(key);
          displayOptions.push(opt);
        }
      }
      for (const geo of citySearchResults) {
        const key = String(geo.city || '').trim().toLowerCase();
        if (!key || seenDisplay.has(key)) continue;
        seenDisplay.add(key);
        const match = availableCities.find((c) => c.city.trim().toLowerCase() === key);
        displayOptions.push({
          city: geo.city,
          state: geo.state || null,
          count: match?.count ?? null,
          isGps: false,
          coords: { latitude: geo.latitude, longitude: geo.longitude },
        });
      }
    } else {
      displayOptions.push(...mergedOptions);
    }

    return (
      <View
        style={[
          !isDesktopWeb ? SharedStyles.contentContainer : styles.desktopCardFullWidth,
          styles.citySelectorBlock,
        ]}
      >
        <View style={styles.citySelectorRow}>
          <Pressable
            onPress={() => {
              hapticSelection();
              setCityMenuOpen((prev) => {
                const next = !prev;
                if (!next) {
                  setCitySearchQuery('');
                  setCitySearchResults([]);
                }
                return next;
              });
            }}
            accessibilityRole="button"
            accessibilityLabel={`Selecionar cidade. Atual: ${activeLabel}`}
            style={({ pressed, hovered }) => [
              styles.cityPill,
              Platform.OS === 'web' ? styles.webPointer : null,
              cardShadow,
              {
                backgroundColor: colors.card,
                borderColor: cityMenuOpen ? colors.primary : colors.border,
                borderWidth,
                borderRadius: radiusButton,
                opacity: pressed ? 0.86 : hovered ? 0.94 : 1,
              },
            ]}
          >
            <View style={styles.cityPillLeft}>
              <FontAwesome6
                name={isAllCities ? 'globe' : isUsingGpsCity ? 'location-crosshairs' : 'city'}
                size={13}
                color={colors.primary}
              />
              <Text numberOfLines={1} style={[styles.cityPillText, { color: colors.text }]}>
                {activeLabel}
              </Text>
              {isUsingGpsCity ? (
                <Text style={[styles.cityGpsTag, { color: colors.textMuted }]}>(GPS)</Text>
              ) : null}
            </View>
            <View style={styles.cityPillRight}>
              <Text style={[styles.cityPillChangeLabel, { color: colors.primary }]}>Trocar</Text>
              <FontAwesome6
                name={cityMenuOpen ? 'chevron-up' : 'chevron-down'}
                size={11}
                color={colors.primary}
              />
            </View>
          </Pressable>

          {!isAutoCity && detectedCity ? (
            <Pressable
              onPress={() => handleSelectCity(detectedCity, { autoGps: true })}
              accessibilityRole="button"
              accessibilityLabel={`Voltar para minha cidade (${detectedCity})`}
              style={({ pressed }) => [
                styles.cityResetGpsBtn,
                Platform.OS === 'web' ? styles.webPointer : null,
                cardShadow,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  borderWidth,
                  borderRadius: radiusButton,
                  opacity: pressed ? 0.82 : 1,
                },
              ]}
            >
              <FontAwesome6 name="location-crosshairs" size={12} color={colors.primary} />
              <Text style={[styles.cityResetGpsText, { color: colors.primary }]}>GPS</Text>
            </Pressable>
          ) : null}
        </View>

        {cityMenuOpen ? (
          <View
            style={[
              styles.cityDropdownCard,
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
                styles.citySearchRow,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  borderWidth,
                  borderRadius: radiusButton,
                },
              ]}
            >
              <FontAwesome6 name="magnifying-glass" size={12} color={colors.textMuted} />
              <TextInput
                value={citySearchQuery}
                onChangeText={setCitySearchQuery}
                placeholder="Buscar cidade..."
                placeholderTextColor={colors.textMuted}
                autoCorrect={false}
                returnKeyType="search"
                style={[styles.citySearchInput, { color: colors.text }]}
              />
              {searchingCities ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : citySearchQuery.length > 0 ? (
                <Pressable
                  onPress={() => {
                    setCitySearchQuery('');
                    setCitySearchResults([]);
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Limpar busca de cidade"
                >
                  <FontAwesome6 name="xmark" size={13} color={colors.textMuted} />
                </Pressable>
              ) : null}
            </View>

            <ScrollView
              style={styles.cityDropdownScroll}
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
            >
              {displayOptions.map((opt) => {
                const isSelected =
                  !isAllCities &&
                  String(opt.city).trim().toLowerCase() ===
                    String(selectedCity).trim().toLowerCase();
                return (
                  <Pressable
                    key={`${opt.city}-${opt.state || ''}`}
                    onPress={() =>
                      handleSelectCity(opt.city, {
                        autoGps: Boolean(opt.isGps),
                        coords: opt.coords || null,
                      })
                    }
                    style={({ pressed, hovered }) => [
                      styles.cityDropdownItem,
                      Platform.OS === 'web' ? styles.webPointer : null,
                      {
                        backgroundColor: isSelected
                          ? colors.accentSoft
                          : Platform.OS === 'web' && hovered
                            ? colors.surfaceMuted
                            : 'transparent',
                        opacity: pressed ? 0.82 : 1,
                      },
                    ]}
                  >
                    <View style={styles.cityDropdownItemLeft}>
                      <FontAwesome6
                        name={opt.isGps ? 'location-crosshairs' : 'city'}
                        size={12}
                        color={isSelected ? colors.primary : colors.textSecondary}
                      />
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.cityDropdownItemText,
                          {
                            color: isSelected ? colors.primary : colors.text,
                            fontWeight: isSelected ? '700' : '600',
                          },
                        ]}
                      >
                        {opt.city}
                        {opt.state ? ` — ${opt.state}` : ''}
                        {opt.isGps ? ' (GPS)' : ''}
                      </Text>
                    </View>
                    <View style={styles.cityDropdownItemRight}>
                      {typeof opt.count === 'number' ? (
                        <Text
                          style={[
                            styles.cityDropdownCount,
                            { color: colors.textMuted, fontVariant: typography.fontVariant },
                          ]}
                        >
                          {opt.count}
                        </Text>
                      ) : null}
                      {isSelected ? (
                        <FontAwesome6 name="check" size={12} color={colors.primary} />
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}

              {isSearchMode && !searchingCities && displayOptions.length === 0 ? (
                <Text style={[styles.citySearchEmptyText, { color: colors.textMuted }]}>
                  Nenhuma cidade encontrada para "{trimmedQuery}".
                </Text>
              ) : null}

              <Pressable
                onPress={() => handleSelectCity('all', { autoGps: false })}
                style={({ pressed, hovered }) => [
                  styles.cityDropdownItem,
                  Platform.OS === 'web' ? styles.webPointer : null,
                  {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: colors.dividerColor,
                    backgroundColor: isAllCities
                      ? colors.accentSoft
                      : Platform.OS === 'web' && hovered
                        ? colors.surfaceMuted
                        : 'transparent',
                    opacity: pressed ? 0.82 : 1,
                  },
                ]}
              >
                <View style={styles.cityDropdownItemLeft}>
                  <FontAwesome6
                    name="globe"
                    size={12}
                    color={isAllCities ? colors.primary : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.cityDropdownItemText,
                      {
                        color: isAllCities ? colors.primary : colors.text,
                        fontWeight: isAllCities ? '700' : '600',
                      },
                    ]}
                  >
                    Todas as cidades
                  </Text>
                </View>
                {isAllCities ? (
                  <FontAwesome6 name="check" size={12} color={colors.primary} />
                ) : null}
              </Pressable>
            </ScrollView>
          </View>
        ) : null}
      </View>
    );
  };

  const renderFilterRowContent = () => {
    const filterOptions = [
      { id: 'all', label: `Todos (${filterCounts.all})`, icon: 'layer-group' },
      { id: 'open', label: `Em Aberto (${filterCounts.open})`, icon: 'triangle-exclamation' },
      { id: 'fixed', label: `Resolvidos (${filterCounts.fixed})`, icon: 'circle-check' },
    ];

    return (
      <View
        style={[
          !isDesktopWeb ? SharedStyles.contentContainer : styles.desktopCardFullWidth,
          styles.filterRow,
        ]}
      >
        {filterOptions.map((opt) => {
          const active = statusFilter === opt.id;
          const activeBg =
            opt.id === 'open'
              ? colors.danger
              : opt.id === 'fixed'
                ? colors.success
                : colors.primary;
          const inactiveIconColor =
            opt.id === 'open'
              ? colors.danger
              : opt.id === 'fixed'
                ? colors.success
                : colors.primary;

          return (
            <Pressable
              key={opt.id}
              onPress={() => {
                if (statusFilter !== opt.id) hapticSelection();
                setStatusFilter(opt.id);
                closeStackDrawer();
              }}
              style={({ pressed, hovered }) => [
                styles.filterPill,
                Platform.OS === 'web' ? styles.webPointer : null,
                cardShadow,
                {
                  backgroundColor: active ? activeBg : colors.card,
                  borderColor: active ? activeBg : colors.border,
                  borderWidth,
                  borderRadius: radiusButton,
                  opacity: pressed ? 0.86 : hovered ? 0.94 : 1,
                },
              ]}
            >
              <FontAwesome6
                name={opt.icon}
                size={14}
                color={active ? '#FFFFFF' : inactiveIconColor}
              />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                style={[
                  styles.filterPillText,
                  {
                    color: active ? '#FFFFFF' : colors.text,
                    fontVariant: typography.fontVariant,
                  },
                ]}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    );
  };

  const renderFloatingTopBar = () => (
    <View
      pointerEvents="box-none"
      style={[
        isDesktopWeb ? styles.desktopHudWrapper : styles.topBarWrapper,
        {
          top: isDesktopWeb ? 16 : topSafeOffset,
          zIndex: 20,
        },
      ]}
    >
      {renderTopBarCard()}
    </View>
  );

  const renderFilterBar = () => {
    if (isDesktopWeb) {
      return null;
    }

    return (
      <View
        pointerEvents="box-none"
        style={[
          styles.filterBarWrapper,
          {
            top: topSafeOffset + 70,
            zIndex: 18,
          },
        ]}
      >
        {renderCitySelectorContent()}
        {renderFilterRowContent()}
      </View>
    );
  };

  const renderDesktopLeftHud = () => (
    <View
      pointerEvents="box-none"
      style={[
        styles.desktopHudWrapper,
        {
          top: 16,
          zIndex: 20,
        },
      ]}
    >
      <View pointerEvents="box-none" style={styles.desktopTopBarLayer}>
        {renderTopBarCard()}
      </View>
      {renderCitySelectorContent()}
      {renderFilterRowContent()}
    </View>
  );

  if (gpsStatus === 'loading') {
    return (
      <View style={[styles.gateRoot, { backgroundColor: colors.background }]}>
        {renderFloatingTopBar()}
        <View
          style={[
            SharedStyles.contentContainer,
            styles.gateCard,
            cardShadow,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth,
              borderRadius: radiusCard,
            },
          ]}
        >
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.gateTitle, { color: colors.text }]}>
            Obtendo sua localização...
          </Text>
          <Text style={[styles.gateBody, { color: colors.textSecondary }]}>
            Estamos centralizando o mapa gratuito na sua cidade e carregando as ocorrências
            próximas.
          </Text>
        </View>
        <SettingsModal
          visible={settingsVisible}
          session={session}
          radiusKm={radiusKm}
          onSelectRadius={handleSelectRadius}
          onNicknameUpdated={onNicknameUpdated}
          onOpenOnboarding={handleOpenOnboardingFromSettings}
          onOpenWhatsNew={handleOpenWhatsNewFromSettings}
          onSetAnonymousMode={onSetAnonymousMode}
          onSetAnonymousInRanking={onSetAnonymousInRanking}
          onModerationChange={handleManualRefresh}
          onRequestLogout={handleRequestLogoutFromSettings}
          onClose={() => setSettingsVisible(false)}
        />
        <WeeklyRankingModal
          visible={rankingVisible}
          session={session}
          isAnonymousMode={isAnonymousActive}
          radiusKm={radiusKm}
          selectedCity={selectedCity}
          userLocation={userCoords || DEFAULT_REGION}
          rankingAlerts={activeRankingAlerts}
          onMarkAlertsRead={handleMarkRankingAlertsRead}
          onRankingLoaded={handleRankingEntriesLoaded}
          onClose={() => setRankingVisible(false)}
        />
        <ConfirmModal
          visible={pendingAnonymousTarget !== null}
          title={anonConfirmCopy.title}
          message={anonConfirmCopy.message}
          icon={anonConfirmCopy.icon}
          confirmLabel={anonConfirmCopy.confirmLabel}
          cancelLabel={anonConfirmCopy.cancelLabel}
          onConfirm={handleConfirmAnonymousChange}
          onCancel={() => setPendingAnonymousTarget(null)}
        />
        <ConfirmModal
          visible={logoutModalVisible}
          title="Sair da conta?"
          message="Você retornará para a tela de entrada do Olho na Via."
          icon="right-from-bracket"
          confirmLabel="Sair"
          danger
          onConfirm={() => {
            setLogoutModalVisible(false);
            onLogout();
          }}
          onCancel={() => setLogoutModalVisible(false)}
        />
      </View>
    );
  }

  if (gpsStatus === 'denied' || gpsStatus === 'error' || !userCoords) {
    const isDenied = gpsStatus === 'denied';
    return (
      <View style={[styles.gateRoot, { backgroundColor: colors.background }]}>
        {renderFloatingTopBar()}
        <View
          style={[
            SharedStyles.contentContainer,
            styles.gateCard,
            cardShadow,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth,
              borderRadius: radiusCard,
            },
          ]}
        >
          <View style={[styles.gateIconCircle, { backgroundColor: colors.warningSoft }]}>
            <FontAwesome6 name="location-crosshairs" size={26} color={colors.warning} />
          </View>
          <Text style={[styles.gateTitle, { color: colors.text }]}>
            {isDenied
              ? 'Permissão de localização necessária'
              : 'Não foi possível localizar o GPS'}
          </Text>
          <Text style={[styles.gateBody, { color: colors.textSecondary }]}>
            {isDenied
              ? 'O Olho na Via precisa acessar sua localização em primeiro plano para exibir os problemas na via da sua cidade e posicionar novos relatos com precisão.'
              : 'Verifique se o GPS do aparelho está ativado e tente novamente para carregar o mapa da sua região.'}
          </Text>

          <View style={styles.gateButtons}>
            <PrimaryButton
              label="Tentar novamente"
              icon="rotate"
              onPress={acquireLocationOnce}
            />
            {Platform.OS !== 'web' ? (
              <SecondaryButton
                label="Abrir Configurações do Android"
                icon="sliders"
                onPress={() => Linking.openSettings()}
              />
            ) : null}
          </View>
        </View>

        <SettingsModal
          visible={settingsVisible}
          session={session}
          radiusKm={radiusKm}
          onSelectRadius={handleSelectRadius}
          onNicknameUpdated={onNicknameUpdated}
          onOpenOnboarding={handleOpenOnboardingFromSettings}
          onOpenWhatsNew={handleOpenWhatsNewFromSettings}
          onSetAnonymousMode={onSetAnonymousMode}
          onSetAnonymousInRanking={onSetAnonymousInRanking}
          onModerationChange={handleManualRefresh}
          onRequestLogout={handleRequestLogoutFromSettings}
          onClose={() => setSettingsVisible(false)}
        />
        <WeeklyRankingModal
          visible={rankingVisible}
          session={session}
          isAnonymousMode={isAnonymousActive}
          radiusKm={radiusKm}
          selectedCity={selectedCity}
          userLocation={userCoords || DEFAULT_REGION}
          rankingAlerts={activeRankingAlerts}
          onMarkAlertsRead={handleMarkRankingAlertsRead}
          onRankingLoaded={handleRankingEntriesLoaded}
          onClose={() => setRankingVisible(false)}
        />
        <ConfirmModal
          visible={pendingAnonymousTarget !== null}
          title={anonConfirmCopy.title}
          message={anonConfirmCopy.message}
          icon={anonConfirmCopy.icon}
          confirmLabel={anonConfirmCopy.confirmLabel}
          cancelLabel={anonConfirmCopy.cancelLabel}
          onConfirm={handleConfirmAnonymousChange}
          onCancel={() => setPendingAnonymousTarget(null)}
        />
        <ConfirmModal
          visible={logoutModalVisible}
          title="Sair da conta?"
          message="Você retornará para a tela de entrada do Olho na Via."
          icon="right-from-bracket"
          confirmLabel="Sair"
          danger
          onConfirm={() => {
            setLogoutModalVisible(false);
            onLogout();
          }}
          onCancel={() => setLogoutModalVisible(false)}
        />
      </View>
    );
  }

  const cameraGuideText =
    cameraContext.mode === 'verification'
      ? cameraContext.nextStatus === 'fixed'
        ? 'Fotografe o problema resolvido'
        : 'Confirme que o problema segue em aberto'
      : 'Enquadre o problema na via';

  const cameraPreviewTitle =
    cameraContext.mode === 'verification'
      ? 'Confirmar Foto da Verificação'
      : 'Confirmar Foto do Problema';

  return (
    <View style={[styles.mapRoot, { backgroundColor: colors.background }]}>
      <LeafletMapView
        ref={leafletMapRef}
        initialCenter={userCoords}
        userLocation={userCoords}
        markers={filteredPotholes}
        selectedId={detailModalVisible ? selectedPothole?.id : null}
        onMarkerPress={handleMarkerPressById}
        onStackPress={handleStackPress}
        onMapEmptyPress={handleMapEmptyPress}
        onRegionChange={handleRegionChange}
      />

      {isDesktopWeb ? renderDesktopLeftHud() : (
        <>
          {renderFloatingTopBar()}
          {renderFilterBar()}
        </>
      )}

      {/* Controles flutuantes inferiores direitos: Recarregar Mapa + Minha Localização */}
      {isDesktopWeb || activeStackItems.length === 0 ? (
      <View
        pointerEvents="box-none"
        style={[
          styles.bottomRightControlsStack,
          {
            bottom: isDesktopWeb
              ? session?.isDemo
                ? 24
                : 94
              : Math.max(20, insets.bottom + 16) + (session?.isDemo ? 78 : 68),
            right: isDesktopWeb ? 24 : 16,
          },
        ]}
      >
        <Pressable
          onPress={() => {
            hapticSelection();
            handleManualRefresh();
          }}
          disabled={isRefreshing}
          accessibilityLabel="Atualizar mapa"
          android_ripple={{ color: colors.accentSoft }}
          style={({ pressed, hovered }) => [
            styles.reloadMapFab,
            Platform.OS === 'web' ? styles.webPointer : null,
            cardShadow,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth,
              opacity: pressed ? 0.85 : hovered ? 0.94 : 1,
            },
          ]}
        >
          {isRefreshing ? (
            <ActivityIndicator size="small" color="#2563EB" />
          ) : (
            <FontAwesome6 name="rotate" size={20} color="#2563EB" />
          )}
        </Pressable>

        <Pressable
          onPress={() => {
            hapticSelection();
            handleCenterMyLocation();
          }}
          disabled={isCenteringGps}
          accessibilityLabel="Minha Localização"
          android_ripple={{ color: colors.accentSoft }}
          style={({ pressed, hovered }) => [
            styles.myLocationFab,
            Platform.OS === 'web' ? styles.webPointer : null,
            cardShadow,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth,
              borderRadius: radiusButton,
              opacity: pressed ? 0.85 : hovered ? 0.94 : 1,
            },
          ]}
        >
          {isCenteringGps ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <FontAwesome6 name="location-crosshairs" size={24} color={colors.primary} />
          )}
        </Pressable>
      </View>
      ) : null}

      {/* Rodapé principal: Modo Demo somente leitura ou FAB Reportar Buraco */}
      {!isDesktopWeb && activeStackItems.length > 0 ? null : session?.isDemo ? (
        <View
          pointerEvents="box-none"
          style={[
            isDesktopWeb ? styles.desktopDemoWrapper : styles.demoReadOnlyWrapper,
            {
              bottom: isDesktopWeb ? 24 : Math.max(16, insets.bottom + 12),
            },
          ]}
        >
          <View
            style={[
              !isDesktopWeb ? SharedStyles.contentContainer : styles.desktopCardFullWidth,
              styles.demoReadOnlyBar,
              cardShadow,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                borderWidth,
                borderRadius: radiusCard,
              },
            ]}
          >
            <FontAwesome6 name="lock" size={15} color={colors.primary} />
            <View style={styles.demoReadOnlyTextWrap}>
              <Text numberOfLines={2} style={[styles.demoReadOnlyText, { color: colors.text }]}>
                Modo Demonstração (Somente Leitura) — Crie uma conta para registrar
              </Text>
            </View>
            <PrimaryButton
              compact
              label="Criar Conta"
              icon="user-plus"
              onPress={() => onRequestCreateAccount?.()}
            />
          </View>
        </View>
      ) : (
        <Pressable
          onPress={handleOpenReportCamera}
          android_ripple={{ color: colors.accentSoft }}
          style={({ pressed, hovered }) => [
            styles.fab,
            Platform.OS === 'web' ? styles.webPointer : null,
            cardShadow,
            {
              bottom: isDesktopWeb ? 24 : Math.max(20, insets.bottom + 16),
              right: isDesktopWeb ? 24 : 16,
              backgroundColor: colors.primary,
              borderRadius: radiusButton,
              opacity: pressed ? 0.9 : hovered ? 0.95 : 1,
            },
          ]}
        >
          <FontAwesome6 name="plus" size={22} color={colors.primaryText} />
          <Text
            style={[
              styles.fabLabel,
              { color: colors.primaryText, fontWeight: '700' },
            ]}
          >
            Novo Registro
          </Text>
        </Pressable>
      )}

      {/* Gaveta horizontal de fotos da pilha selecionada */}
      {stackDrawerOpen && !detailModalVisible && activeStackItems.length > 0 ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.stackDrawerWrap,
            isDesktopWeb
              ? styles.stackDrawerWrapDesktop
              : {
                  bottom: Math.max(14, insets.bottom + 10),
                  left: 12,
                  right: 12,
                },
          ]}
        >
          <View
            style={[
              styles.stackDrawerCard,
              isDesktopWeb ? styles.stackDrawerCardDesktop : null,
              cardShadow,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                borderWidth,
                borderRadius: radiusCard,
              },
            ]}
          >
            <View style={styles.stackDrawerHeader}>
              <View style={styles.stackDrawerTitleWrap}>
                <FontAwesome6 name="images" size={14} color={colors.primary} />
                <View style={styles.stackDrawerTitleTexts}>
                  <Text numberOfLines={1} style={[styles.stackDrawerTitle, { color: colors.text }]}>
                    Trecho com {activeStackItems.length} relatos
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.stackDrawerSubtitle, { color: colors.textSecondary }]}
                  >
                    {activeStackItems[0]?.streetAddress || 'Toque em uma foto para abrir detalhes'}
                  </Text>
                </View>
              </View>
              <View style={styles.stackDrawerHeaderActions}>
                {Platform.OS === 'web' && (stackScrollBounds.canLeft || stackScrollBounds.canRight) ? (
                  <View style={styles.stackScrollArrowsRow}>
                    <Pressable
                      onPress={() => scrollStackBy(-240)}
                      disabled={!stackScrollBounds.canLeft}
                      accessibilityRole="button"
                      accessibilityLabel="Rolar fotos para a esquerda"
                      style={({ pressed }) => [
                        styles.stackScrollArrowBtn,
                        styles.webPointer,
                        {
                          backgroundColor: colors.surfaceMuted,
                          opacity: !stackScrollBounds.canLeft ? 0.38 : pressed ? 0.78 : 1,
                        },
                      ]}
                    >
                      <FontAwesome6 name="chevron-left" size={13} color={colors.text} />
                    </Pressable>
                    <Pressable
                      onPress={() => scrollStackBy(240)}
                      disabled={!stackScrollBounds.canRight}
                      accessibilityRole="button"
                      accessibilityLabel="Rolar fotos para a direita"
                      style={({ pressed }) => [
                        styles.stackScrollArrowBtn,
                        styles.webPointer,
                        {
                          backgroundColor: colors.surfaceMuted,
                          opacity: !stackScrollBounds.canRight ? 0.38 : pressed ? 0.78 : 1,
                        },
                      ]}
                    >
                      <FontAwesome6 name="chevron-right" size={13} color={colors.text} />
                    </Pressable>
                  </View>
                ) : null}
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    closeStackDrawer();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Fechar lista do trecho"
                  style={({ pressed }) => [
                    styles.stackDrawerCloseBtn,
                    Platform.OS === 'web' ? styles.webPointer : null,
                    {
                      backgroundColor: colors.surfaceMuted,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <FontAwesome6 name="xmark" size={16} color={colors.text} />
                </Pressable>
              </View>
            </View>

            <ScrollView
              ref={stackScrollRef}
              horizontal
              scrollEventThrottle={16}
              onScroll={(ev) => {
                stackScrollXRef.current = ev.nativeEvent.contentOffset.x;
                updateStackScrollBounds();
              }}
              onLayout={(ev) => {
                stackLayoutWRef.current = ev.nativeEvent.layout.width;
                updateStackScrollBounds();
              }}
              onContentSizeChange={(cw) => {
                stackContentWRef.current = cw;
                updateStackScrollBounds();
              }}
              showsHorizontalScrollIndicator={Platform.OS === 'web'}
              contentContainerStyle={styles.stackCardsRow}
            >
              {activeStackItems.map((item) => {
                const isFixed = item.status === 'fixed';
                const statusColor = isFixed ? colors.success : colors.danger;
                const statusBg = isFixed ? colors.successSoft : colors.dangerSoft;
                const thumbSrc = item.thumbUri || item.remoteThumbUrl || null;
                const confCount = Number(item.confirmations) || 1;
                const commCount = Number(item.commentsCount ?? item.comments_count ?? 0) || 0;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      hapticSelection();
                      handleMarkerPressById(item.id, { fromStack: true });
                    }}
                    style={({ pressed, hovered }) => [
                      styles.stackItemCard,
                      Platform.OS === 'web' ? styles.webPointer : null,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        borderWidth,
                        borderRadius: radiusButton,
                        opacity: pressed ? 0.84 : hovered ? 0.94 : 1,
                      },
                    ]}
                  >
                    {thumbSrc ? (
                      <Image
                        source={{ uri: thumbSrc }}
                        style={[styles.stackItemThumb, { borderColor: statusColor }]}
                      />
                    ) : (
                      <View
                        style={[
                          styles.stackItemThumbFallback,
                          { backgroundColor: statusBg, borderColor: statusColor },
                        ]}
                      >
                        <FontAwesome6
                          name={isFixed ? 'check' : 'triangle-exclamation'}
                          size={16}
                          color={statusColor}
                        />
                      </View>
                    )}

                    <View style={styles.stackItemBody}>
                      <View style={styles.stackItemBadgesRow}>
                        <View style={[styles.stackItemStatusBadge, { backgroundColor: statusBg }]}>
                          <Text style={[styles.stackItemStatusText, { color: statusColor }]}>
                            {isFixed ? 'Resolvido' : 'Em Aberto'}
                          </Text>
                        </View>
                        {item.severity === 'high' && !isFixed ? (
                          <View
                            style={[
                              styles.stackItemStatusBadge,
                              { backgroundColor: colors.dangerSoft },
                            ]}
                          >
                            <Text style={[styles.stackItemStatusText, { color: colors.danger }]}>
                              Alta
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text
                        numberOfLines={1}
                        style={[styles.stackItemAddress, { color: colors.text }]}
                      >
                        {item.comment || item.streetAddress || 'Ocorrência na via'}
                      </Text>
                      <View style={styles.stackItemMetaRow}>
                        <Text
                          style={[
                            styles.stackItemMetaText,
                            { color: colors.textSecondary, fontVariant: typography.fontVariant },
                          ]}
                        >
                          {confCount} conf.
                        </Text>
                        {commCount > 0 ? (
                          <View style={styles.stackItemCommentMeta}>
                            <FontAwesome6
                              name="comment"
                              size={10}
                              color={colors.textSecondary}
                            />
                            <Text
                              style={[
                                styles.stackItemMetaText,
                                { color: colors.textSecondary, fontVariant: typography.fontVariant },
                              ]}
                            >
                              {commCount}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      ) : null}

      <SettingsModal
        visible={settingsVisible}
        session={session}
        radiusKm={radiusKm}
        onSelectRadius={handleSelectRadius}
        onNicknameUpdated={onNicknameUpdated}
        onOpenOnboarding={handleOpenOnboardingFromSettings}
        onOpenWhatsNew={handleOpenWhatsNewFromSettings}
        onOpenRecentReports={handleOpenRecentReportsFromSettings}
        onOpenCitizenProfile={handleOpenCitizenProfileFromModal}
        onSetAnonymousMode={onSetAnonymousMode}
        onSetAnonymousInRanking={onSetAnonymousInRanking}
        onModerationChange={handleManualRefresh}
        onRequestLogout={handleRequestLogoutFromSettings}
        onClose={() => setSettingsVisible(false)}
      />

      <RecentReportsModal
        visible={recentReportsVisible}
        session={session}
        userLocation={userCoords || DEFAULT_REGION}
        initialReports={potholes}
        onSelectReport={handleSelectRecentReport}
        onClose={() => setRecentReportsVisible(false)}
      />

      <OnboardingScreen
        visible={onboardingReplayVisible}
        isReplay
        onComplete={() => setOnboardingReplayVisible(false)}
      />

      <WeeklyRankingModal
        visible={rankingVisible}
        session={session}
        isAnonymousMode={isAnonymousActive}
        radiusKm={radiusKm}
        selectedCity={selectedCity}
        userLocation={userCoords || DEFAULT_REGION}
        rankingAlerts={activeRankingAlerts}
        onMarkAlertsRead={handleMarkRankingAlertsRead}
        onRankingLoaded={handleRankingEntriesLoaded}
        onOpenCitizenProfile={
          !session?.isDemo ? handleOpenCitizenProfileFromModal : undefined
        }
        onClose={() => setRankingVisible(false)}
      />

      <CitizenProfileModal
        visible={citizenProfileVisible}
        session={session}
        onOpenWeeklyRecap={
          !session?.isDemo ? handleOpenWeeklyRecapFromProfile : undefined
        }
        onClose={() => setCitizenProfileVisible(false)}
      />

      <WeeklyRecapModal
        visible={weeklyRecapVisible}
        recap={weeklyRecapData}
        session={session}
        cityName={selectedCity !== 'all' ? selectedCity : detectedCity}
        onClose={() => {
          setWeeklyRecapVisible(false);
          if (weeklyRecapData?.seenKey) {
            markWeeklyRecapSeen(weeklyRecapData.seenKey);
          }
        }}
      />

      <WhatsNewModal
        visible={whatsNewVisible}
        onViewRanking={handleViewRankingFromWhatsNew}
        onViewAchievements={
          !session?.isDemo
            ? () => {
                handleDismissWhatsNew();
                setTimeout(() => {
                  setCitizenProfileVisible(true);
                }, Platform.OS === 'web' ? 40 : 180);
              }
            : undefined
        }
        onDismiss={handleDismissWhatsNew}
      />

      <ConfirmModal
        visible={pendingAnonymousTarget !== null}
        title={anonConfirmCopy.title}
        message={anonConfirmCopy.message}
        icon={anonConfirmCopy.icon}
        confirmLabel={anonConfirmCopy.confirmLabel}
        cancelLabel={anonConfirmCopy.cancelLabel}
        onConfirm={handleConfirmAnonymousChange}
        onCancel={() => setPendingAnonymousTarget(null)}
      />

      <ConfirmModal
        visible={logoutModalVisible}
        title="Sair da conta?"
        message="Você deseja encerrar sua sessão atual no Olho na Via?"
        icon="right-from-bracket"
        confirmLabel="Sair"
        danger
        onConfirm={() => {
          setLogoutModalVisible(false);
          onLogout();
        }}
        onCancel={() => setLogoutModalVisible(false)}
      />

      <PotholeCameraModal
        visible={cameraModalVisible}
        fallbackCoords={userCoords}
        initialReviewPhoto={reviewReturnPhoto}
        guideText={cameraGuideText}
        previewTitle={cameraPreviewTitle}
        onClose={handleCameraClose}
        onPhotoConfirmed={handlePhotoConfirmed}
      />

      <NewReportModal
        visible={newReportModalVisible}
        capturedMedia={draftMedia}
        session={session}
        initialAnonymous={isAnonymousActive}
        fallbackCoords={userCoords}
        onClose={() => {
          setNewReportModalVisible(false);
          setDraftMedia(null);
        }}
        onRetakePhoto={handleRetakeFromReport}
        onBackToReview={handleBackToPhotoReview}
        onReportPublished={handleReportPublished}
      />

      <PotholeDetailModal
        visible={detailModalVisible}
        pothole={selectedPothole}
        session={session}
        initialAnonymous={isAnonymousActive}
        initialExpandComments={expandCommentsOnOpen}
        pendingVerificationDraft={pendingVerificationDraft}
        pendingReviewNotification={
          pendingReviewNotifications.find((n) => n.pothole_id === selectedPothole?.id) || null
        }
        stackNav={activeStackNav}
        onClose={() => {
          setDetailModalVisible(false);
          setDetailFromStack(false);
          closeStackDrawer();
          setPendingVerificationDraft(null);
          setExpandCommentsOnOpen(false);
        }}
        onStartVerification={handleStartVerification}
        onCancelVerificationDraft={() => setPendingVerificationDraft(null)}
        onVerificationSaved={handleVerificationSaved}
        onViewCountUpdated={handleViewCountUpdated}
        onCommentAdded={handleCommentCountUpdated}
        onAuthorReviewCompleted={refreshNotifications}
        onAdminPotholeDeleted={handleAdminPotholeDeleted}
        onAdminUpdateDeleted={handleAdminUpdateDeleted}
      />

      <Modal
        visible={postSubmitModalVisible}
        transparent
        animationType="fade"
        onRequestClose={handlePostSubmitBackToMap}
      >
        <View style={[styles.webNoticeOverlay, { backgroundColor: colors.overlay }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handlePostSubmitBackToMap} />
          <Animated.View
            style={[
              SharedStyles.contentContainer,
              styles.postSubmitCard,
              cardShadow,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                borderWidth,
                borderRadius: radiusCard,
              },
              postSubmitCardStyle,
            ]}
          >
            <Animated.View
              style={[
                styles.webNoticeIcon,
                {
                  backgroundColor: colors.successSoft,
                  transform: [{ scale: postSubmitCheckScale }],
                },
              ]}
            >
              <FontAwesome6 name="circle-check" size={28} color={colors.success} />
            </Animated.View>
            <Text style={[styles.webNoticeTitle, { color: colors.text }]}>
              Relato Publicado com Sucesso!
            </Text>
            {!session?.isDemo ? (
              <View
                style={[
                  styles.pointsEarnedPill,
                  {
                    backgroundColor: isDark ? 'rgba(217, 119, 6, 0.22)' : '#FEF3C7',
                    borderColor: isDark ? 'rgba(251, 191, 36, 0.45)' : '#FDE68A',
                  },
                ]}
              >
                <FontAwesome6 name="trophy" size={12} color="#D97706" />
                <Text style={[styles.pointsEarnedText, { color: isDark ? '#FBBF24' : '#B45309' }]}>
                  +3 pontos no Ranking Semanal
                </Text>
              </View>
            ) : null}
            <Text style={[styles.webNoticeBody, { color: colors.textSecondary }]}>
              Sua ocorrência já está visível no mapa. Deseja registrar outro problema na via agora?
            </Text>
            <View style={styles.postSubmitActions}>
              <PrimaryButton
                label="Registrar Novo Problema"
                icon="camera"
                onPress={handlePostSubmitNewReport}
              />
              <SecondaryButton
                label="Voltar ao Mapa"
                icon="map-location-dot"
                onPress={handlePostSubmitBackToMap}
              />
            </View>
          </Animated.View>
        </View>
      </Modal>

      <NotificationsModal
        visible={notificationsVisible}
        notifications={reportNotifications}
        openingNotificationId={openingNotificationId}
        markingAllRead={markingAllNotificationsRead}
        undoAllReadVisible={Boolean(pendingMarkAllRead)}
        undoDeleteVisible={Boolean(pendingDeleteNotif)}
        undoDeleteType={pendingDeleteNotif?.type || 'single'}
        onSelectNotification={handleOpenNotification}
        onDeleteNotification={handleDeleteNotification}
        onClearAll={handleClearAllReportNotifications}
        onMarkAllRead={handleMarkAllReportNotificationsRead}
        onUndoMarkAllRead={handleUndoMarkAllRead}
        onCommitMarkAllRead={commitPendingMarkAllRead}
        onUndoDelete={handleUndoDeleteNotif}
        onCommitDelete={commitPendingDeleteNotif}
        onClose={() => setNotificationsVisible(false)}
      />

      <Modal
        visible={webOnlyModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setWebOnlyModalVisible(false)}
      >
        <View style={[styles.webNoticeOverlay, { backgroundColor: colors.overlay }]}>
          <View
            style={[
              SharedStyles.contentContainer,
              styles.webNoticeCard,
              cardShadow,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                borderWidth,
                borderRadius: radiusCard,
              },
            ]}
          >
            <View style={[styles.webNoticeIcon, { backgroundColor: colors.accentSoft }]}>
              <FontAwesome6 name="mobile-screen-button" size={24} color={colors.primary} />
            </View>
            <Text style={[styles.webNoticeTitle, { color: colors.text }]}>
              Registro exclusivo pelo celular
            </Text>
            <Text style={[styles.webNoticeBody, { color: colors.textSecondary }]}>
              Relatos e fotos de problemas na via não podem ser enviados a partir de um computador ou
              notebook. Para registrar com a câmera traseira no local, acesse o Olho na Via pelo
              navegador do seu smartphone apontando a câmera para o QR Code ou pelo link abaixo:
            </Text>
            <WebAccessQrCard />
            <PrimaryButton
              label="Entendi"
              icon="check"
              onPress={() => setWebOnlyModalVisible(false)}
            />
          </View>
        </View>
      </Modal>

      <ForcePasswordChangeModal
        visible={forcePasswordChangeRequired}
        onCompleted={handleForcePasswordCompleted}
        onLogout={onLogout}
      />

      {passwordResetToast ? (
        <View
          pointerEvents="none"
          style={[
            styles.toastBannerWrap,
            {
              bottom: Math.max(24, insets.bottom + 18),
            },
          ]}
        >
          <View
            style={[
              styles.toastBanner,
              cardShadow,
              {
                backgroundColor: colors.success,
                borderRadius: radiusButton,
              },
            ]}
          >
            <FontAwesome6 name="circle-check" size={14} color="#FFFFFF" />
            <Text style={styles.toastBannerText}>{passwordResetToast}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  mapRoot: {
    flex: 1,
  },
  gateRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  gateCard: {
    padding: 24,
    alignItems: 'center',
    gap: 14,
  },
  gateIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gateTitle: {
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
  gateBody: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  gateButtons: {
    width: '100%',
    gap: 10,
    marginTop: 4,
  },
  topBarWrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 20,
  },
  desktopHudWrapper: {
    position: 'absolute',
    left: 16,
    width: 460,
    maxWidth: '46%',
    gap: 10,
    zIndex: 20,
  },
  desktopDemoWrapper: {
    position: 'absolute',
    left: 16,
    width: 460,
    maxWidth: '46%',
    zIndex: 15,
  },
  desktopCardFullWidth: {
    width: '100%',
  },
  webPointer: Platform.select({
    web: { cursor: 'pointer' },
    default: {},
  }),
  desktopTopBarLayer: {
    zIndex: 25,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
    overflow: 'visible',
  },
  identityPill: {
    flex: 1,
    minWidth: 0,
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  identityText: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  rankMicroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 0,
  },
  rankMicroText: {
    fontSize: 11.5,
    fontWeight: '800',
    lineHeight: 14,
  },
  demoBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  demoBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  iconActionBtn: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  filterBarWrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 18,
  },
  filtersSection: {
    gap: 8,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    gap: 6,
  },
  filterPill: {
    flexGrow: 1,
    flexShrink: 1,
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    gap: 5,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  bottomRightControlsStack: {
    position: 'absolute',
    alignItems: 'center',
    gap: 10,
    zIndex: 15,
  },
  reloadMapFab: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  myLocationFab: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fab: {
    position: 'absolute',
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingVertical: 14,
    gap: 10,
    zIndex: 15,
  },
  fabLabel: {
    fontSize: 16,
    fontWeight: '700',
  },
  demoReadOnlyWrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 15,
  },
  demoReadOnlyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  demoReadOnlyTextWrap: {
    flex: 1,
    paddingRight: 8,
  },
  demoReadOnlyText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  webNoticeOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  webNoticeCard: {
    padding: 22,
    alignItems: 'center',
    gap: 12,
  },
  webNoticeIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webNoticeTitle: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  webNoticeBody: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
  webNoticeHighlight: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
    textAlign: 'center',
  },
  postSubmitCard: {
    width: '100%',
    maxWidth: 440,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  postSubmitActions: {
    width: '100%',
    gap: 10,
    marginTop: 6,
  },
  pointsEarnedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  pointsEarnedText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  toastBannerWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 999,
  },
  toastBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: 420,
  },
  toastBannerText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  citySelectorBlock: {
    position: 'relative',
    zIndex: 25,
    gap: 6,
    marginBottom: 8,
  },
  citySelectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    width: '100%',
  },
  cityPill: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  cityPillLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  cityPillRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  cityPillChangeLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  cityPillText: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  cityGpsTag: {
    fontSize: 11.5,
    fontWeight: '600',
    flexShrink: 0,
  },
  cityResetGpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
    flexShrink: 0,
  },
  cityResetGpsText: {
    fontSize: 12,
    fontWeight: '700',
  },
  cityDropdownCard: {
    padding: 8,
    gap: 6,
  },
  citySearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    minHeight: 38,
    gap: 8,
  },
  citySearchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 6,
  },
  cityDropdownScroll: {
    maxHeight: 240,
  },
  citySearchEmptyText: {
    fontSize: 12.5,
    textAlign: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  cityDropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 10,
    gap: 8,
  },
  cityDropdownItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  cityDropdownItemText: {
    fontSize: 13,
    flexShrink: 1,
  },
  cityDropdownItemRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  cityDropdownCount: {
    fontSize: 12,
    fontWeight: '600',
  },
  stackDrawerWrap: {
    position: 'absolute',
    zIndex: 45,
  },
  stackDrawerWrapDesktop: {
    bottom: 24,
    left: 24,
    right: 220,
    alignItems: 'center',
  },
  stackDrawerCard: {
    padding: 10,
    gap: 8,
  },
  stackDrawerCardDesktop: {
    width: '100%',
    maxWidth: 880,
  },
  stackDrawerHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  stackScrollArrowsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  stackScrollArrowBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stackDrawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stackDrawerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  stackDrawerTitleTexts: {
    flex: 1,
    minWidth: 0,
  },
  stackDrawerTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  stackDrawerSubtitle: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  stackDrawerCloseBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stackCardsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingBottom: 2,
  },
  stackItemCard: {
    width: 212,
    minHeight: 74,
    padding: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  stackItemThumb: {
    width: 56,
    height: 56,
    borderRadius: 10,
    borderWidth: 2,
    flexShrink: 0,
  },
  stackItemThumbFallback: {
    width: 56,
    height: 56,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stackItemBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  stackItemBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexWrap: 'wrap',
  },
  stackItemStatusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  stackItemStatusText: {
    fontSize: 10,
    fontWeight: '800',
  },
  stackItemAddress: {
    fontSize: 12,
    fontWeight: '700',
  },
  stackItemMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stackItemCommentMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  stackItemMetaText: {
    fontSize: 11,
    fontWeight: '600',
  },
});

export default MapHomeScreen;
