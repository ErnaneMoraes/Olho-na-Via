import { FontAwesome6 } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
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
import { PotholeCameraModal } from '../components/PotholeCameraModal';
import { PotholeDetailModal } from '../components/PotholeDetailModal';
import { WeeklyRankingModal } from '../components/WeeklyRankingModal';
import { WHATS_NEW_V1_9_5_KEY, WhatsNewModal } from '../components/WhatsNewModal';
import {
  getAnonymousModeConfirmationCopy,
  useAppSettings,
} from '../context/AppSettingsContext';
import { recordDiagnosticEvent } from '../services/diagnosticLogService';
import {
  fetchPendingRepairReviews,
  fetchUnreadNotifications,
  markNotificationRead,
} from '../services/notificationService';
import { deletePotholePhotos } from '../services/potholeMediaService';
import { calculateDistanceKm, potholeRepository } from '../services/potholeRepository';
import { generateSeedPotholes } from '../services/potholeSeedService';
import { isSupabaseConfigured } from '../services/supabaseClient';
import { canCapturePotholePhotos } from '../utils/devicePlatform';

const GPS_TIMEOUT_MS = 10000;
const DEFAULT_REGION = { latitude: -19.4683, longitude: -42.5367 };
const RADIUS_OPTIONS = [5, 7, 10, null];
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
    dataRefreshToken,
  } = useAppSettings();

  const leafletMapRef = useRef(null);
  const hasInitializedGpsRef = useRef(false);
  const userCoordsRef = useRef(null);
  const gpsStatusRef = useRef('loading');
  const currentBoundsRef = useRef(null);
  const postSubmitTimerRef = useRef(null);
  const whatsNewTimerRef = useRef(null);
  const hasCheckedWhatsNewRef = useRef(false);
  const radiusKmRef = useRef(DEFAULT_RADIUS_KM);
  const isDemoRef = useRef(Boolean(session?.isDemo));

  const [gpsStatus, setGpsStatus] = useState('loading'); // 'loading' | 'granted' | 'denied' | 'error'
  const [userCoords, setUserCoords] = useState(null);
  const [potholes, setPotholes] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'open' | 'fixed'
  const [radiusKm, setRadiusKm] = useState(DEFAULT_RADIUS_KM);
  const [radiusMenuOpen, setRadiusMenuOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isCenteringGps, setIsCenteringGps] = useState(false);

  const [selectedPothole, setSelectedPothole] = useState(null);
  const [detailModalVisible, setDetailModalVisible] = useState(false);
  const [expandCommentsOnOpen, setExpandCommentsOnOpen] = useState(false);

  const [settingsVisible, setSettingsVisible] = useState(false);
  const [rankingVisible, setRankingVisible] = useState(false);
  const [whatsNewVisible, setWhatsNewVisible] = useState(false);
  const [logoutModalVisible, setLogoutModalVisible] = useState(false);
  const [pendingAnonymousTarget, setPendingAnonymousTarget] = useState(null);

  const [cameraModalVisible, setCameraModalVisible] = useState(false);
  const [cameraContext, setCameraContext] = useState({ mode: 'new_report' });
  const [webOnlyModalVisible, setWebOnlyModalVisible] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState([]);
  const [pendingReviewNotifications, setPendingReviewNotifications] = useState([]);
  const [notificationsVisible, setNotificationsVisible] = useState(false);
  const [openingNotificationId, setOpeningNotificationId] = useState(null);

  const [newReportModalVisible, setNewReportModalVisible] = useState(false);
  const [draftMedia, setDraftMedia] = useState(null);
  const [pendingVerificationDraft, setPendingVerificationDraft] = useState(null);
  const [postSubmitModalVisible, setPostSubmitModalVisible] = useState(false);

  const refreshNotifications = useCallback(async () => {
    if (!session?.userId || session?.isDemo) {
      setUnreadNotifications([]);
      setPendingReviewNotifications([]);
      return;
    }
    const [unreadList, pendingList] = await Promise.all([
      fetchUnreadNotifications(session.userId),
      fetchPendingRepairReviews(session.userId),
    ]);
    setUnreadNotifications(Array.isArray(unreadList) ? unreadList : []);
    setPendingReviewNotifications(Array.isArray(pendingList) ? pendingList : []);
  }, [session?.userId, session?.isDemo]);

  useEffect(() => {
    refreshNotifications();
  }, [refreshNotifications, dataRefreshToken]);

  useEffect(() => {
    isDemoRef.current = Boolean(session?.isDemo);
  }, [session?.isDemo]);

  const updateGpsStatus = useCallback((next) => {
    gpsStatusRef.current = next;
    setGpsStatus(next);
  }, []);

  const isAnonymousActive = session?.isDemo
    ? false
    : typeof session?.isAnonymousMode === 'boolean'
      ? session.isAnonymousMode
      : defaultAnonymous;

  const activeAuthorLabel = session?.isDemo
    ? session?.nickname || 'Visitante'
    : isAnonymousActive
      ? 'Modo Anônimo'
      : session?.nickname || 'Cidadão';

  const topSafeOffset =
    Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 12) + 8;

  const syncPotholesForRadius = useCallback(
    async ({ anchorCoords = null, targetRadiusKm = undefined, showSpinner = false } = {}) => {
      if (showSpinner) setIsRefreshing(true);
      try {
        const isSupabaseReady = isSupabaseConfigured();
        const center = anchorCoords || userCoordsRef.current || DEFAULT_REGION;
        const activeRadius =
          targetRadiusKm === undefined
            ? radiusKmRef.current
            : normalizeRadiusValue(targetRadiusKm);

        const reports = await potholeRepository.listReports({
          center,
          radiusKm: activeRadius,
          isDemoSession: isDemoRef.current,
        });

        let combined = reports;
        if (center && !isSupabaseReady) {
          const rawSeeds = generateSeedPotholes(center.latitude, center.longitude);
          const mergedSeeds = await potholeRepository.applySeedOverrides(rawSeeds);
          const allLocal = [...reports, ...mergedSeeds];
          combined =
            typeof activeRadius === 'number' && activeRadius > 0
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

        setPotholes(combined);
        setSelectedPothole((prev) => {
          if (!prev) return null;
          return combined.find((item) => item.id === prev.id) || prev;
        });
      } finally {
        if (showSpinner) setIsRefreshing(false);
      }
    },
    []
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
      await syncPotholesForRadius({
        anchorCoords: resolvedWebCoords,
        targetRadiusKm: radiusKmRef.current,
      });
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
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Exibe modal único "Novidades v1.9.5" somente após entrar no mapa e nunca sobre o Onboarding
  useEffect(() => {
    if (gpsStatus !== 'granted' || hasCheckedWhatsNewRef.current) return;
    hasCheckedWhatsNewRef.current = true;
    let active = true;

    AsyncStorage.getItem(WHATS_NEW_V1_9_5_KEY)
      .then((seen) => {
        if (!active || seen === 'true') return;
        whatsNewTimerRef.current = setTimeout(() => {
          if (active) {
            setWhatsNewVisible(true);
          }
        }, 450);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [gpsStatus]);

  const handleDismissWhatsNew = useCallback(() => {
    setWhatsNewVisible(false);
    AsyncStorage.setItem(WHATS_NEW_V1_9_5_KEY, 'true').catch(() => {});
  }, []);

  const handleViewRankingFromWhatsNew = useCallback(() => {
    setWhatsNewVisible(false);
    AsyncStorage.setItem(WHATS_NEW_V1_9_5_KEY, 'true').catch(() => {});
    setTimeout(() => {
      setRankingVisible(true);
    }, Platform.OS === 'web' ? 40 : 180);
  }, []);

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
    let open = 0;
    let fixed = 0;
    for (const item of potholes) {
      if (item.status === 'fixed') fixed += 1;
      else open += 1;
    }
    return { all: potholes.length, open, fixed };
  }, [potholes]);

  const filteredPotholes = useMemo(() => {
    if (statusFilter === 'open') {
      return potholes.filter((item) => item.status !== 'fixed');
    }
    if (statusFilter === 'fixed') {
      return potholes.filter((item) => item.status === 'fixed');
    }
    return potholes;
  }, [potholes, statusFilter]);

  const handleRegionChange = useCallback((payload) => {
    if (payload?.bounds) {
      currentBoundsRef.current = payload.bounds;
    }
  }, []);

  const handleManualRefresh = useCallback(() => {
    if (isRefreshing) return;
    setRadiusMenuOpen(false);
    syncPotholesForRadius({
      showSpinner: true,
      anchorCoords: userCoordsRef.current || DEFAULT_REGION,
      targetRadiusKm: radiusKmRef.current,
    });
    refreshNotifications();
  }, [isRefreshing, syncPotholesForRadius, refreshNotifications]);

  const handleSelectRadius = useCallback(
    (nextKm) => {
      const nextValue = normalizeRadiusValue(nextKm);
      setRadiusMenuOpen(false);
      if (nextValue === radiusKmRef.current) return;
      radiusKmRef.current = nextValue;
      setRadiusKm(nextValue);
      syncPotholesForRadius({
        showSpinner: true,
        anchorCoords: userCoordsRef.current || DEFAULT_REGION,
        targetRadiusKm: nextValue,
      });
    },
    [syncPotholesForRadius]
  );

  const handleOpenNotification = useCallback(
    async (item) => {
      if (!item?.pothole_id || openingNotificationId) return;
      setOpeningNotificationId(item.id);
      try {
        await markNotificationRead(item.id);
        setUnreadNotifications((prev) => prev.filter((n) => n.id !== item.id));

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
          setExpandCommentsOnOpen(item.type === 'pothole_comment');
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

  const handleMarkerPressById = useCallback(
    (markerId) => {
      const found = potholes.find((item) => item.id === markerId);
      if (!found) return;
      setRadiusMenuOpen(false);
      setSelectedPothole(found);
      setPendingVerificationDraft(null);
      setExpandCommentsOnOpen(false);
      setDetailModalVisible(true);
    },
    [potholes]
  );

  const handleOpenReportCamera = useCallback(() => {
    if (isDemoRef.current) return;
    setRadiusMenuOpen(false);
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
    if (cameraContext.mode === 'verification' && selectedPothole) {
      setDetailModalVisible(true);
    }
  }, [cameraContext, selectedPothole]);

  const handlePhotoConfirmed = useCallback(
    (media) => {
      setCameraModalVisible(false);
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
    setNewReportModalVisible(false);
    setCameraContext({ mode: 'new_report' });
    setCameraModalVisible(true);
  }, [draftMedia]);

  const handleReportPublished = useCallback((newReport) => {
    setNewReportModalVisible(false);
    setCameraModalVisible(false);
    setDraftMedia(null);
    setPotholes((prev) => [newReport, ...prev]);
    setSelectedPothole(null);
    setPendingVerificationDraft(null);
    setDetailModalVisible(false);
    leafletMapRef.current?.centerOn(newReport.latitude, newReport.longitude, 17);
    if (postSubmitTimerRef.current) {
      clearTimeout(postSubmitTimerRef.current);
    }
    postSubmitTimerRef.current = setTimeout(() => {
      setPostSubmitModalVisible(true);
    }, Platform.OS === 'web' ? 40 : 180);
  }, []);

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
    },
    [refreshNotifications]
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

  const handleCommentCountUpdated = useCallback((potholeId, nextCommentsCount) => {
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
  }, []);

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
        onPress={
          session?.isDemo
            ? undefined
            : () => {
                setRadiusMenuOpen(false);
                handleRequestToggleAnonymous();
              }
        }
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
      </Pressable>

      <View style={styles.topActions}>
        {gpsStatus === 'granted' ? (
          <View style={styles.radiusControlWrap}>
            <Pressable
              onPress={() => setRadiusMenuOpen((open) => !open)}
              accessibilityRole="button"
              accessibilityLabel="Selecionar raio de busca no mapa"
              style={({ pressed, hovered }) => [
                styles.radiusTriggerPill,
                Platform.OS === 'web' ? styles.webPointer : null,
                {
                  backgroundColor: radiusMenuOpen ? colors.accentSoft : colors.surfaceMuted,
                  borderColor: radiusMenuOpen ? colors.primary : colors.border,
                  borderWidth: 1,
                  borderRadius: radiusButton,
                  opacity: pressed ? 0.86 : hovered ? 0.94 : 1,
                },
              ]}
            >
              <FontAwesome6 name="bullseye" size={14} color={colors.primary} />
              <Text
                numberOfLines={1}
                style={[
                  styles.radiusTriggerText,
                  { color: colors.text, fontVariant: typography.fontVariant },
                ]}
              >
                {radiusKm === null ? 'Tudo' : `${radiusKm} km`}
              </Text>
              <FontAwesome6
                name={radiusMenuOpen ? 'chevron-up' : 'chevron-down'}
                size={12}
                color={colors.textSecondary}
              />
            </Pressable>

            {radiusMenuOpen ? (
              <View
                style={[
                  styles.radiusDropdownMenu,
                  cardShadow,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    borderWidth,
                    borderRadius: radiusCard,
                  },
                ]}
              >
                {RADIUS_OPTIONS.map((optionKm, idx) => {
                  const isSelected = radiusKm === optionKm;
                  const optionLabel = optionKm === null ? 'Tudo' : `${optionKm} km`;
                  return (
                    <Pressable
                      key={optionKm === null ? 'all' : String(optionKm)}
                      onPress={() => handleSelectRadius(optionKm)}
                      style={({ pressed, hovered }) => [
                        styles.radiusOptionRow,
                        Platform.OS === 'web' ? styles.webPointer : null,
                        idx > 0
                          ? { borderTopWidth: 1, borderTopColor: colors.dividerColor }
                          : null,
                        isSelected
                          ? { backgroundColor: colors.accentSoft }
                          : hovered
                            ? { backgroundColor: colors.surfaceMuted }
                            : null,
                        pressed ? { opacity: 0.82 } : null,
                      ]}
                    >
                      <View style={styles.radiusOptionLeft}>
                        <Text
                          style={[
                            styles.radiusOptionText,
                            {
                              color: isSelected ? colors.primary : colors.text,
                              fontWeight: isSelected ? '700' : '600',
                              fontVariant: typography.fontVariant,
                            },
                          ]}
                        >
                          {optionLabel}
                        </Text>
                        {optionKm === DEFAULT_RADIUS_KM ? (
                          <View
                            style={[
                              styles.radiusDefaultTag,
                              { backgroundColor: colors.surfaceMuted },
                            ]}
                          >
                            <Text
                              style={[
                                styles.radiusDefaultTagText,
                                { color: colors.textSecondary },
                              ]}
                            >
                              Padrão
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      {isSelected ? (
                        <FontAwesome6 name="check" size={12} color={colors.primary} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>
        ) : null}

        <Pressable
          onPress={() => {
            setRadiusMenuOpen(false);
            setRankingVisible(true);
          }}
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
        </Pressable>

        {session && !session.isDemo ? (
          <Pressable
            onPress={() => {
              setRadiusMenuOpen(false);
              refreshNotifications();
              setNotificationsVisible(true);
            }}
            accessibilityLabel="Abrir Notificações"
            style={({ pressed, hovered }) => [
              styles.iconActionBtn,
              Platform.OS === 'web' ? styles.webPointer : null,
              {
                backgroundColor:
                  unreadNotifications.length > 0 ? colors.accentSoft : colors.surfaceMuted,
                borderRadius: radiusButton,
                opacity: pressed ? 0.8 : hovered ? 0.88 : 1,
              },
            ]}
          >
            <FontAwesome6
              name="bell"
              size={20}
              color={unreadNotifications.length > 0 ? colors.primary : colors.text}
            />
            {unreadNotifications.length > 0 ? (
              <View style={[styles.notifBadge, { backgroundColor: colors.danger }]}>
                <Text style={styles.notifBadgeText}>
                  {unreadNotifications.length > 9 ? '9+' : unreadNotifications.length}
                </Text>
              </View>
            ) : null}
          </Pressable>
        ) : null}

        <Pressable
          onPress={() => {
            setRadiusMenuOpen(false);
            setSettingsVisible(true);
          }}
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
                setRadiusMenuOpen(false);
                setStatusFilter(opt.id);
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
          zIndex: radiusMenuOpen ? 30 : 20,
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
          zIndex: radiusMenuOpen ? 30 : 20,
        },
      ]}
    >
      <View pointerEvents="box-none" style={styles.desktopTopBarLayer}>
        {renderTopBarCard()}
      </View>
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
        onSetAnonymousMode={onSetAnonymousMode}
        onModerationChange={handleManualRefresh}
        onRequestLogout={handleRequestLogoutFromSettings}
        onClose={() => setSettingsVisible(false)}
      />
        <WeeklyRankingModal
          visible={rankingVisible}
          session={session}
          isAnonymousMode={isAnonymousActive}
          radiusKm={radiusKm}
          userLocation={userCoords || DEFAULT_REGION}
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
        onSetAnonymousMode={onSetAnonymousMode}
        onModerationChange={handleManualRefresh}
        onRequestLogout={handleRequestLogoutFromSettings}
        onClose={() => setSettingsVisible(false)}
      />
        <WeeklyRankingModal
          visible={rankingVisible}
          session={session}
          isAnonymousMode={isAnonymousActive}
          radiusKm={radiusKm}
          userLocation={userCoords || DEFAULT_REGION}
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
        onRegionChange={handleRegionChange}
      />

      {radiusMenuOpen ? (
        <Pressable
          onPress={() => setRadiusMenuOpen(false)}
          accessibilityLabel="Fechar seletor de raio"
          style={styles.radiusDismissBackdrop}
        />
      ) : null}

      {isDesktopWeb ? renderDesktopLeftHud() : (
        <>
          {renderFloatingTopBar()}
          {renderFilterBar()}
        </>
      )}

      {/* Controles flutuantes inferiores direitos: Recarregar Mapa + Minha Localização */}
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
          onPress={handleManualRefresh}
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
          onPress={handleCenterMyLocation}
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

      {/* Rodapé principal: Modo Demo somente leitura ou FAB Reportar Buraco */}
      {session?.isDemo ? (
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

      <SettingsModal
        visible={settingsVisible}
        session={session}
        onSetAnonymousMode={onSetAnonymousMode}
        onModerationChange={handleManualRefresh}
        onRequestLogout={handleRequestLogoutFromSettings}
        onClose={() => setSettingsVisible(false)}
      />

      <WeeklyRankingModal
        visible={rankingVisible}
        session={session}
        isAnonymousMode={isAnonymousActive}
        radiusKm={radiusKm}
        userLocation={userCoords || DEFAULT_REGION}
        onClose={() => setRankingVisible(false)}
      />

      <WhatsNewModal
        visible={whatsNewVisible}
        onViewRanking={handleViewRankingFromWhatsNew}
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
        onClose={() => {
          setDetailModalVisible(false);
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
          <View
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
            ]}
          >
            <View style={[styles.webNoticeIcon, { backgroundColor: colors.successSoft }]}>
              <FontAwesome6 name="circle-check" size={28} color={colors.success} />
            </View>
            <Text style={[styles.webNoticeTitle, { color: colors.text }]}>
              Relato Publicado com Sucesso!
            </Text>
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
          </View>
        </View>
      </Modal>

      <Modal
        visible={notificationsVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setNotificationsVisible(false)}
      >
        <View style={[styles.webNoticeOverlay, { backgroundColor: colors.overlay }]}>
          <View
            style={[
              SharedStyles.contentContainer,
              styles.notifSheetCard,
              cardShadow,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                borderWidth,
                borderRadius: radiusCard,
                maxHeight: Platform.OS === 'web' ? '88dvh' : '82%',
              },
            ]}
          >
            <View style={styles.notifHeader}>
              <View style={styles.notifHeaderLeft}>
                <FontAwesome6 name="bell" size={16} color={colors.primary} />
                <Text style={[styles.notifTitle, { color: colors.text }]}>
                  Notificações ({unreadNotifications.length})
                </Text>
              </View>
              <Pressable
                onPress={() => setNotificationsVisible(false)}
                hitSlop={10}
                accessibilityLabel="Fechar notificações"
                style={[styles.notifCloseBtn, { backgroundColor: colors.surfaceMuted }]}
              >
                <FontAwesome6 name="xmark" size={15} color={colors.text} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.notifListContent}
            >
              {unreadNotifications.length === 0 ? (
                <View
                  style={[
                    styles.notifEmptyBox,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      borderWidth: 1,
                      borderRadius: radiusCard,
                    },
                  ]}
                >
                  <FontAwesome6 name="circle-check" size={20} color={colors.success} />
                  <Text style={[styles.notifEmptyText, { color: colors.textSecondary }]}>
                    Nenhuma notificação pendente.
                  </Text>
                </View>
              ) : (
                unreadNotifications.map((item) => {
                  const isCommentNotif = item.type === 'pothole_comment';
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => handleOpenNotification(item)}
                      disabled={openingNotificationId === item.id}
                      style={({ pressed }) => [
                        styles.notifItemCard,
                        {
                          backgroundColor: colors.surfaceMuted,
                          borderColor: colors.primary,
                          borderWidth: 1,
                          borderRadius: radiusCard,
                          opacity: pressed ? 0.85 : 1,
                        },
                      ]}
                    >
                      <View style={styles.notifItemTop}>
                        <View style={[styles.notifTypePill, { backgroundColor: colors.accentSoft }]}>
                          <FontAwesome6
                            name={isCommentNotif ? 'comment-dots' : 'circle-check'}
                            size={11}
                            color={colors.primary}
                          />
                          <Text style={[styles.notifTypeText, { color: colors.primary }]}>
                            {isCommentNotif ? 'Novo comentário' : 'Revisão solicitada'}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.notifDate,
                            { color: colors.textMuted, fontVariant: typography.fontVariant },
                          ]}
                        >
                          {item.createdAtFormatted}
                        </Text>
                      </View>
                      <Text style={[styles.notifItemTitle, { color: colors.text }]}>
                        {item.title}
                      </Text>
                      <Text style={[styles.notifItemBody, { color: colors.textSecondary }]}>
                        {item.body}
                      </Text>
                      <Text style={[styles.notifItemAction, { color: colors.primary }]}>
                        {openingNotificationId === item.id
                          ? 'Abrindo relato...'
                          : isCommentNotif
                            ? 'Toque para abrir e ver o comentário'
                            : 'Toque para abrir e avaliar'}
                      </Text>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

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
              navegador do seu smartphone.
            </Text>
            <Text style={[styles.webNoticeHighlight, { color: colors.primary }]}>
              O link oficial para baixar o aplicativo Android será disponibilizado em breve.
            </Text>
            <PrimaryButton
              label="Entendi"
              icon="check"
              onPress={() => setWebOnlyModalVisible(false)}
            />
          </View>
        </View>
      </Modal>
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
  notifSheetCard: {
    padding: 18,
    gap: 12,
    width: '100%',
  },
  notifHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  notifHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  notifTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  notifCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifListContent: {
    gap: 10,
    paddingBottom: 6,
  },
  notifEmptyBox: {
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  notifEmptyText: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  notifItemCard: {
    padding: 13,
    gap: 6,
  },
  notifItemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  notifTypePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    gap: 5,
  },
  notifTypeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  notifDate: {
    fontSize: 11,
  },
  notifItemTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  notifItemBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  notifItemAction: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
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
  radiusDismissBackdrop: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 24,
  },
  radiusControlWrap: {
    position: 'relative',
    flexShrink: 0,
    zIndex: 35,
  },
  radiusTriggerPill: {
    height: 42,
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 6,
  },
  radiusTriggerText: {
    fontSize: 14,
    fontWeight: '700',
  },
  radiusDropdownMenu: {
    position: 'absolute',
    top: 48,
    right: 0,
    minWidth: 180,
    overflow: 'hidden',
    zIndex: 45,
    elevation: 10,
  },
  radiusOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 10,
  },
  radiusOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  radiusOptionText: {
    fontSize: 13,
  },
  radiusDefaultTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  radiusDefaultTagText: {
    fontSize: 10,
    fontWeight: '600',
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
});

export default MapHomeScreen;
