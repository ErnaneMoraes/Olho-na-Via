import { FontAwesome6 } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  KeyboardAvoidingView,
  LayoutAnimation,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  UIManager,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hapticSelection, hapticSuccess } from '../utils/haptics';
import { playReportResolvedSound } from '../services/soundEffectsService';
import { USE_NATIVE_DRIVER, useReducedMotion } from '../utils/motion';
import { UndoSnackbar } from './UndoSnackbar';
import { ReportSharePreviewModal } from './ReportSharePreviewModal';
import { SharedStyles } from '../../components/StyleSheet/Styles';
import {
  CancelButton,
  DangerButton,
  PrimaryButton,
  SaveButton,
  SecondaryButton,
} from '../../components/common/Buttons';
import { useAppSettings } from '../context/AppSettingsContext';
import {
  adminDeletePothole,
  adminDeletePotholeUpdate,
  fetchAdminUserIdentitiesMap,
  formatAdminRealAuthorLabel,
} from '../services/adminService';
import { reverseGeocodeCoordinate } from '../services/geocodingService';
import {
  getProblemTypeMeta,
  getSeverityMeta,
  recordLocalDailyActivity,
  shareAppContent,
} from '../services/gamificationService';
import {
  fetchPendingRepairReviewForPothole,
  fetchPendingReviewsForPothole,
  submitAdminStatusModeration,
  submitRepairAuthorReview,
} from '../services/notificationService';
import { deletePotholePhotos } from '../services/potholeMediaService';
import {
  getResolvedAgeDays,
  getResolvedLifecycleStage,
  getVerificationCooldownInfo,
  isInitialSnapshotVerification,
  potholeRepository,
  recordUniquePotholeView,
  RESOLVED_MAIN_MAP_DAYS,
  RESOLVED_TAB_MAX_DAYS,
} from '../services/potholeRepository';
import { formatDateTimePtBr } from '../services/potholeSeedService';

if (
  Platform.OS === 'android' &&
  !global?.nativeFabricUIManager &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

function notifyUser(title, message) {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.alert === 'function') {
    window.alert(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
}

function confirmActionDouble(title1, msg1, title2, msg2, confirmLabel, onConfirmed) {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
    if (window.confirm(`${title1}\n\n${msg1}`)) {
      if (window.confirm(`${title2}\n\n${msg2}`)) {
        onConfirmed();
      }
    }
    return;
  }

  Alert.alert(title1, msg1, [
    { text: 'Cancelar', style: 'cancel' },
    {
      text: 'Continuar',
      style: 'destructive',
      onPress: () => {
        Alert.alert(title2, msg2, [
          { text: 'Voltar', style: 'cancel' },
          {
            text: confirmLabel,
            style: 'destructive',
            onPress: onConfirmed,
          },
        ]);
      },
    },
  ]);
}

function getPinchDistance(touches) {
  if (!touches || touches.length < 2) return 0;
  const t0 = touches[0];
  const t1 = touches[1];
  const x0 = t0?.pageX ?? t0?.clientX ?? t0?.locationX ?? 0;
  const y0 = t0?.pageY ?? t0?.clientY ?? t0?.locationY ?? 0;
  const x1 = t1?.pageX ?? t1?.clientX ?? t1?.locationX ?? 0;
  const y1 = t1?.pageY ?? t1?.clientY ?? t1?.locationY ?? 0;
  const dx = x0 - x1;
  const dy = y0 - y1;
  const dist = Math.sqrt(dx * dx + dy * dy);
  return Number.isFinite(dist) ? dist : 0;
}

export function PotholeDetailModal({
  visible,
  pothole,
  session,
  initialAnonymous,
  initialExpandComments = false,
  pendingVerificationDraft,
  pendingReviewNotification = null,
  onClose,
  onStartVerification,
  onCancelVerificationDraft,
  onVerificationSaved,
  onViewCountUpdated,
  onCommentAdded,
  onAuthorReviewCompleted,
  onAdminPotholeDeleted,
  onAdminUpdateDeleted,
  stackNav = null,
}) {
  const detailScrollRef = useRef(null);
  const sheetContainerRef = useRef(null);
  const webSwipeHostRef = useRef(null);
  const lastWebSwipeAtRef = useRef(0);
  const cardSwipeX = useRef(new Animated.Value(0)).current;
  const edgeTabOpacity = useRef(new Animated.Value(0.95)).current;
  const edgeTabScale = useRef(new Animated.Value(1)).current;
  const hasPulsedForOpenRef = useRef(false);
  const stackNavRef = useRef(stackNav);
  stackNavRef.current = stackNav;
  const sheetWidthRef = useRef(520);
  const sheetLeftXRef = useRef(0);
  const [sheetWidth, setSheetWidth] = useState(520);
  const isStackAnimatingRef = useRef(false);

  const pulseEdgeTabs = useCallback(
    (holdMs = 1100) => {
      edgeTabOpacity.stopAnimation();
      edgeTabScale.stopAnimation();
      edgeTabOpacity.setValue(0.94);
      edgeTabScale.setValue(1.06);
      Animated.parallel([
        Animated.timing(edgeTabScale, {
          toValue: 1,
          duration: 280,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.sequence([
          Animated.delay(holdMs),
          Animated.timing(edgeTabOpacity, {
            toValue: 0.38,
            duration: 550,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
      ]).start();
    },
    [edgeTabOpacity, edgeTabScale]
  );

  useEffect(() => {
    if (!visible) {
      cardSwipeX.setValue(0);
      isStackAnimatingRef.current = false;
      hasPulsedForOpenRef.current = false;
      setSharePreviewPayload(null);
      return;
    }
    if (pothole?.id) {
      detailScrollRef.current?.scrollTo?.({ y: 0, animated: false });
      if (!isStackAnimatingRef.current) {
        cardSwipeX.setValue(0);
      }
    }
    if (stackNav && stackNav.total > 1 && !hasPulsedForOpenRef.current) {
      hasPulsedForOpenRef.current = true;
      pulseEdgeTabs(1100);
    }
  }, [visible, pothole?.id, stackNav?.total, cardSwipeX, pulseEdgeTabs]);

  const reducedMotionForSwipe = useReducedMotion();

  const triggerStackNavigate = useCallback(
    (direction) => {
      const nav = stackNavRef.current;
      const fn = direction === 'next' ? nav?.onNext : nav?.onPrev;
      if (!fn || isStackAnimatingRef.current) return;
      hapticSelection();
      if (reducedMotionForSwipe) {
        cardSwipeX.setValue(0);
        fn();
        return;
      }
      isStackAnimatingRef.current = true;
      const w = Math.max(280, sheetWidthRef.current || 360);
      const targetX = direction === 'next' ? -w : w;
      Animated.timing(cardSwipeX, {
        toValue: targetX,
        duration: 210,
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start(() => {
        fn();
        requestAnimationFrame(() => {
          cardSwipeX.setValue(0);
          isStackAnimatingRef.current = false;
        });
      });
    },
    [cardSwipeX, reducedMotionForSwipe]
  );

  const shouldClaimEdgeGesture = (gs) => {
    const nav = stackNavRef.current;
    if (!nav || nav.total <= 1 || isStackAnimatingRef.current) return false;
    const absDx = Math.abs(gs.dx);
    const absDy = Math.abs(gs.dy);
    if (absDx < 8 || absDx <= absDy * 1.15) return false;
    const canGoNext = gs.dx < 0 && Boolean(nav.onNext);
    const canGoPrev = gs.dx > 0 && Boolean(nav.onPrev);
    if (!canGoNext && !canGoPrev) return false;
    edgeTabOpacity.setValue(0.88);
    return true;
  };

  const edgeGesturePanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponderCapture: (_evt, gs) => shouldClaimEdgeGesture(gs),
      onMoveShouldSetPanResponder: (_evt, gs) => shouldClaimEdgeGesture(gs),
      onShouldBlockNativeResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_evt, gs) => {
        const nav = stackNavRef.current;
        const w = Math.max(280, sheetWidthRef.current || 360);
        let dx = gs.dx;
        if (dx < 0 && !nav?.onNext) dx = dx * 0.12;
        if (dx > 0 && !nav?.onPrev) dx = dx * 0.12;
        const clamped = Math.max(-w, Math.min(w, dx));
        cardSwipeX.setValue(clamped);
      },
      onPanResponderRelease: (_evt, gs) => {
        const nav = stackNavRef.current;
        const w = Math.max(280, sheetWidthRef.current || 360);
        const threshold = Math.min(96, Math.max(58, Math.round(w * 0.22)));
        if ((gs.dx <= -threshold || gs.vx < -0.5) && nav?.onNext) {
          triggerStackNavigate('next');
        } else if ((gs.dx >= threshold || gs.vx > 0.5) && nav?.onPrev) {
          triggerStackNavigate('prev');
        } else {
          Animated.spring(cardSwipeX, {
            toValue: 0,
            bounciness: 4,
            useNativeDriver: USE_NATIVE_DRIVER,
          }).start();
        }
        pulseEdgeTabs(350);
      },
      onPanResponderTerminate: () => {
        Animated.spring(cardSwipeX, {
          toValue: 0,
          bounciness: 4,
          useNativeDriver: USE_NATIVE_DRIVER,
        }).start();
        pulseEdgeTabs(250);
      },
    })
  ).current;

  const rightEdgeStripPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: (_evt, gs) =>
        Boolean(stackNavRef.current?.onNext) &&
        !isStackAnimatingRef.current &&
        gs.dx < -5 &&
        Math.abs(gs.dx) > Math.abs(gs.dy) * 1.1,
      onMoveShouldSetPanResponder: (_evt, gs) =>
        Boolean(stackNavRef.current?.onNext) &&
        !isStackAnimatingRef.current &&
        gs.dx < -5 &&
        Math.abs(gs.dx) > Math.abs(gs.dy) * 1.1,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        edgeTabOpacity.setValue(0.88);
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_evt, gs) => {
        const w = Math.max(280, sheetWidthRef.current || 360);
        cardSwipeX.setValue(Math.min(0, Math.max(-w, gs.dx)));
      },
      onPanResponderRelease: (_evt, gs) => {
        const w = Math.max(280, sheetWidthRef.current || 360);
        const threshold = Math.min(92, Math.max(54, Math.round(w * 0.2)));
        if (gs.dx <= -threshold || gs.vx < -0.45) {
          triggerStackNavigate('next');
        } else {
          Animated.spring(cardSwipeX, {
            toValue: 0,
            bounciness: 4,
            useNativeDriver: USE_NATIVE_DRIVER,
          }).start();
        }
        pulseEdgeTabs(350);
      },
      onPanResponderTerminate: () => {
        Animated.spring(cardSwipeX, {
          toValue: 0,
          bounciness: 4,
          useNativeDriver: USE_NATIVE_DRIVER,
        }).start();
        pulseEdgeTabs(250);
      },
    })
  ).current;

  const leftEdgeStripPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: (_evt, gs) =>
        Boolean(stackNavRef.current?.onPrev) &&
        !isStackAnimatingRef.current &&
        gs.dx > 5 &&
        Math.abs(gs.dx) > Math.abs(gs.dy) * 1.1,
      onMoveShouldSetPanResponder: (_evt, gs) =>
        Boolean(stackNavRef.current?.onPrev) &&
        !isStackAnimatingRef.current &&
        gs.dx > 5 &&
        Math.abs(gs.dx) > Math.abs(gs.dy) * 1.1,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        edgeTabOpacity.setValue(0.88);
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_evt, gs) => {
        const w = Math.max(280, sheetWidthRef.current || 360);
        cardSwipeX.setValue(Math.max(0, Math.min(w, gs.dx)));
      },
      onPanResponderRelease: (_evt, gs) => {
        const w = Math.max(280, sheetWidthRef.current || 360);
        const threshold = Math.min(92, Math.max(54, Math.round(w * 0.2)));
        if (gs.dx >= threshold || gs.vx > 0.45) {
          triggerStackNavigate('prev');
        } else {
          Animated.spring(cardSwipeX, {
            toValue: 0,
            bounciness: 4,
            useNativeDriver: USE_NATIVE_DRIVER,
          }).start();
        }
        pulseEdgeTabs(350);
      },
      onPanResponderTerminate: () => {
        Animated.spring(cardSwipeX, {
          toValue: 0,
          bounciness: 4,
          useNativeDriver: USE_NATIVE_DRIVER,
        }).start();
        pulseEdgeTabs(250);
      },
    })
  ).current;

  const rightTabPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () =>
        Boolean(stackNavRef.current?.onNext) && !isStackAnimatingRef.current,
      onPanResponderGrant: () => {
        edgeTabOpacity.setValue(0.92);
      },
      onMoveShouldSetPanResponder: (_evt, gs) =>
        Boolean(stackNavRef.current?.onNext) &&
        !isStackAnimatingRef.current &&
        Math.abs(gs.dx) > 4,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_evt, gs) => {
        const w = Math.max(280, sheetWidthRef.current || 360);
        cardSwipeX.setValue(Math.min(0, Math.max(-w, gs.dx)));
      },
      onPanResponderRelease: (_evt, gs) => {
        const w = Math.max(280, sheetWidthRef.current || 360);
        const threshold = Math.min(96, Math.max(58, Math.round(w * 0.22)));
        const isTap = Math.abs(gs.dx) < 8 && Math.abs(gs.dy) < 8;
        if (isTap || gs.dx <= -threshold || gs.vx < -0.5) {
          triggerStackNavigate('next');
        } else {
          Animated.spring(cardSwipeX, {
            toValue: 0,
            bounciness: 4,
            useNativeDriver: USE_NATIVE_DRIVER,
          }).start();
        }
        pulseEdgeTabs(350);
      },
      onPanResponderTerminate: () => {
        Animated.spring(cardSwipeX, {
          toValue: 0,
          bounciness: 4,
          useNativeDriver: USE_NATIVE_DRIVER,
        }).start();
        pulseEdgeTabs(250);
      },
    })
  ).current;

  const leftTabPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () =>
        Boolean(stackNavRef.current?.onPrev) && !isStackAnimatingRef.current,
      onPanResponderGrant: () => {
        edgeTabOpacity.setValue(0.92);
      },
      onMoveShouldSetPanResponder: (_evt, gs) =>
        Boolean(stackNavRef.current?.onPrev) &&
        !isStackAnimatingRef.current &&
        Math.abs(gs.dx) > 4,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_evt, gs) => {
        const w = Math.max(280, sheetWidthRef.current || 360);
        cardSwipeX.setValue(Math.max(0, Math.min(w, gs.dx)));
      },
      onPanResponderRelease: (_evt, gs) => {
        const w = Math.max(280, sheetWidthRef.current || 360);
        const threshold = Math.min(96, Math.max(58, Math.round(w * 0.22)));
        const isTap = Math.abs(gs.dx) < 8 && Math.abs(gs.dy) < 8;
        if (isTap || gs.dx >= threshold || gs.vx > 0.5) {
          triggerStackNavigate('prev');
        } else {
          Animated.spring(cardSwipeX, {
            toValue: 0,
            bounciness: 4,
            useNativeDriver: USE_NATIVE_DRIVER,
          }).start();
        }
        pulseEdgeTabs(350);
      },
      onPanResponderTerminate: () => {
        Animated.spring(cardSwipeX, {
          toValue: 0,
          bounciness: 4,
          useNativeDriver: USE_NATIVE_DRIVER,
        }).start();
        pulseEdgeTabs(250);
      },
    })
  ).current;

  useEffect(() => {
    if (Platform.OS !== 'web' || !visible || !stackNav || stackNav.total <= 1) return undefined;
    if (typeof window === 'undefined') return undefined;
    const onKeyDown = (ev) => {
      const tag = String(ev?.target?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || ev?.target?.isContentEditable) return;
      if (ev.key === 'ArrowLeft' && stackNav.onPrev) {
        ev.preventDefault();
        triggerStackNavigate('prev');
      } else if (ev.key === 'ArrowRight' && stackNav.onNext) {
        ev.preventDefault();
        triggerStackNavigate('next');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, stackNav, triggerStackNavigate]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !visible || !stackNav || stackNav.total <= 1) return undefined;
    if (typeof window === 'undefined') return undefined;
    const hostEl = webSwipeHostRef.current;
    if (!hostEl || typeof hostEl.addEventListener !== 'function') return undefined;

    let activeCleanup = null;

    const onDragStart = (ev) => {
      ev.preventDefault();
    };

    const onCaptureClick = (ev) => {
      if (Date.now() - lastWebSwipeAtRef.current < 280) {
        ev.stopPropagation();
        ev.preventDefault();
      }
    };

    const onPointerDown = (ev) => {
      if (isStackAnimatingRef.current) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      if (
        ev.target &&
        typeof ev.target.closest === 'function' &&
        ev.target.closest('[data-edge-tab="true"], input, textarea, [contenteditable="true"]')
      ) {
        return;
      }

      if (activeCleanup) {
        activeCleanup();
        activeCleanup = null;
      }

      const rect = hostEl.getBoundingClientRect();
      if (rect.width > 0) {
        sheetLeftXRef.current = rect.left;
        sheetWidthRef.current = rect.width;
      }
      const w = Math.max(280, rect.width || sheetWidthRef.current || 360);
      const pointerId = ev.pointerId;
      const startX = ev.clientX;
      const startY = ev.clientY;
      const startT = Date.now();
      let mode = 'undecided';
      let lastDx = 0;

      const detachWindowListeners = () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerEnd);
        window.removeEventListener('pointercancel', onPointerEnd);
        activeCleanup = null;
      };

      const onPointerMove = (moveEv) => {
        if (moveEv.pointerId !== pointerId) return;
        const nav = stackNavRef.current;
        if (!nav || nav.total <= 1 || isStackAnimatingRef.current) {
          detachWindowListeners();
          return;
        }
        const dx = moveEv.clientX - startX;
        const dy = moveEv.clientY - startY;
        const absDx = Math.abs(dx);
        const absDy = Math.abs(dy);
        lastDx = dx;

        if (mode === 'undecided') {
          if (absDy > 10 && absDy > absDx * 1.15) {
            mode = 'vertical';
            detachWindowListeners();
            return;
          }
          const startRelX = startX - rect.left;
          const edgeZone = Math.min(150, Math.max(96, Math.round(w * 0.34)));
          const nearRightEdge = startRelX >= w - edgeZone && dx < -6 && Boolean(nav.onNext);
          const nearLeftEdge = startRelX <= edgeZone && dx > 6 && Boolean(nav.onPrev);
          const strongSwipeAnywhere =
            absDx >= 14 &&
            absDx > absDy * 1.3 &&
            ((dx < 0 && Boolean(nav.onNext)) || (dx > 0 && Boolean(nav.onPrev)));
          if (nearRightEdge || nearLeftEdge || strongSwipeAnywhere) {
            mode = 'horizontal';
            edgeTabOpacity.setValue(0.88);
            window.getSelection?.()?.removeAllRanges?.();
          } else {
            return;
          }
        }

        if (mode === 'horizontal') {
          if (moveEv.cancelable) moveEv.preventDefault();
          let effectiveDx = dx;
          if (effectiveDx < 0 && !nav.onNext) effectiveDx = effectiveDx * 0.12;
          if (effectiveDx > 0 && !nav.onPrev) effectiveDx = effectiveDx * 0.12;
          const clamped = Math.max(-w, Math.min(w, effectiveDx));
          cardSwipeX.setValue(clamped);
        }
      };

      const onPointerEnd = (endEv) => {
        if (endEv.pointerId !== pointerId) return;
        detachWindowListeners();
        if (mode === 'horizontal') {
          lastWebSwipeAtRef.current = Date.now();
          const nav = stackNavRef.current;
          const dx = lastDx;
          const vx = dx / Math.max(1, Date.now() - startT);
          const threshold = Math.min(92, Math.max(54, Math.round(w * 0.2)));
          if (endEv.type === 'pointerup' && (dx <= -threshold || vx < -0.45) && nav?.onNext) {
            triggerStackNavigate('next');
          } else if (endEv.type === 'pointerup' && (dx >= threshold || vx > 0.45) && nav?.onPrev) {
            triggerStackNavigate('prev');
          } else {
            Animated.spring(cardSwipeX, {
              toValue: 0,
              bounciness: 4,
              useNativeDriver: USE_NATIVE_DRIVER,
            }).start();
          }
          pulseEdgeTabs(350);
        }
      };

      activeCleanup = detachWindowListeners;
      window.addEventListener('pointermove', onPointerMove, { passive: false });
      window.addEventListener('pointerup', onPointerEnd);
      window.addEventListener('pointercancel', onPointerEnd);
    };

    hostEl.addEventListener('dragstart', onDragStart);
    hostEl.addEventListener('click', onCaptureClick, true);
    hostEl.addEventListener('pointerdown', onPointerDown);

    return () => {
      if (activeCleanup) activeCleanup();
      hostEl.removeEventListener('dragstart', onDragStart);
      hostEl.removeEventListener('click', onCaptureClick, true);
      hostEl.removeEventListener('pointerdown', onPointerDown);
    };
  }, [visible, stackNav?.total, triggerStackNavigate, pulseEdgeTabs, cardSwipeX, edgeTabOpacity]);
  const insets = useSafeAreaInsets();
  const {
    colors,
    isDark,
    adminModeEnabled,
    radiusCard,
    radiusButton,
    radiusInput,
    borderWidth,
    cardShadow,
    typography,
    notifyDataRestored,
  } = useAppSettings();

  const isDemo = Boolean(session?.isDemo);
  const effectiveIsAdmin = Boolean(session?.isAdmin && !isDemo && adminModeEnabled);

  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const isWeb = Platform.OS === 'web';
  const isCompactWidth = windowWidth < 600;
  const sheetTranslateY = useRef(new Animated.Value(windowHeight)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const isClosingRef = useRef(false);

  const [resolvedAddress, setResolvedAddress] = useState('');
  const [loadingAddress, setLoadingAddress] = useState(false);

  // Estado do visualizador zoom inline (sem empilhar dois Modals no Android)
  const [zoomViewerMedia, setZoomViewerMedia] = useState(null);
  const [zoomFullStatus, setZoomFullStatus] = useState('idle');
  const [zoomScaleDisplay, setZoomScaleDisplay] = useState(1);
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const panXAnim = useRef(new Animated.Value(0)).current;
  const panYAnim = useRef(new Animated.Value(0)).current;
  const currentScaleRef = useRef(1);
  const currentPanRef = useRef({ x: 0, y: 0 });
  const panStartRef = useRef({ x: 0, y: 0 });
  const stageSizeRef = useRef({ width: 0, height: 0 });
  const pinchBaseDistanceRef = useRef(0);
  const pinchBaseScaleRef = useRef(1);
  const isPinchingRef = useRef(false);
  const isDraggingRef = useRef(false);
  const lastTapRef = useRef(0);
  const zoomStageRef = useRef(null);
  const zoomScaleDisplayRef = useRef(1);

  // Estado do formulário de confirmação de verificação comunitária
  const [note, setNote] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(Boolean(initialAnonymous));
  const [savingVerification, setSavingVerification] = useState(false);
  const [verificationUploadProgress, setVerificationUploadProgress] = useState(0);
  const [verificationSaveStatus, setVerificationSaveStatus] = useState('idle');
  const [verificationError, setVerificationError] = useState('');
  const [quickConfirming, setQuickConfirming] = useState(false);
  const [quickConfirmMsg, setQuickConfirmMsg] = useState('');
  const [shareFeedback, setShareFeedback] = useState('');
  const [sharingReport, setSharingReport] = useState(false);
  const [sharePreviewPayload, setSharePreviewPayload] = useState(null);
  const [submittingAuthorReview, setSubmittingAuthorReview] = useState(false);
  const [submittingReviewId, setSubmittingReviewId] = useState(null);
  const [authorReviewFeedback, setAuthorReviewFeedback] = useState('');
  const [authorReviewError, setAuthorReviewError] = useState('');
  const [activePendingReview, setActivePendingReview] = useState(pendingReviewNotification);
  const [pendingReviews, setPendingReviews] = useState([]);
  const [hasLoadedPendingReviews, setHasLoadedPendingReviews] = useState(false);
  const [displayViewCount, setDisplayViewCount] = useState(Number(pothole?.viewCount ?? 0));
  const [activeTab, setActiveTab] = useState(initialExpandComments ? 'comments' : 'summary');
  const [comments, setComments] = useState([]);
  const [commentsCount, setCommentsCount] = useState(Number(pothole?.commentsCount ?? 0));
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [replyingTo, setReplyingTo] = useState(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [commentError, setCommentError] = useState('');
  const [pendingCommentDelete, setPendingCommentDelete] = useState(null);
  const pendingCommentDeleteRef = useRef(null);
  const commentInputRef = useRef(null);
  const [recoveredOriginalPhoto, setRecoveredOriginalPhoto] = useState(null);
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminIdentities, setAdminIdentities] = useState({});
  const [anonToastMsg, setAnonToastMsg] = useState('');
  const anonToastTimerRef = useRef(null);
  const savingRef = useRef(false);
  const recordedViewForIdRef = useRef(null);

  const triggerAnonToast = () => {
    if (anonToastTimerRef.current) {
      clearTimeout(anonToastTimerRef.current);
    }
    setAnonToastMsg(
      'Modo anônimo ativado: sua identidade continua visível apenas para administradores.'
    );
    anonToastTimerRef.current = setTimeout(() => {
      setAnonToastMsg('');
    }, 4000);
  };

  useEffect(() => {
    return () => {
      if (anonToastTimerRef.current) {
        clearTimeout(anonToastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    savingRef.current = savingVerification || adminBusy || submittingAuthorReview;
  }, [savingVerification, adminBusy, submittingAuthorReview]);

  useEffect(() => {
    setActiveTab(initialExpandComments ? 'comments' : 'summary');
    setCommentDraft('');
    setReplyingTo(null);
    setCommentError('');
  }, [pothole?.id, visible, initialExpandComments]);

  useEffect(() => {
    if (pendingVerificationDraft) {
      setActiveTab('summary');
    }
  }, [pendingVerificationDraft]);

  useEffect(() => {
    setAuthorReviewFeedback('');
    setAuthorReviewError('');
    setDisplayViewCount(Number(pothole?.viewCount ?? 0));
    setCommentsCount(Number(pothole?.commentsCount ?? 0));
  }, [pothole?.id, pothole?.viewCount, pothole?.commentsCount, visible]);

  const loadComments = useCallback(async () => {
    if (!visible || !pothole?.id) {
      setComments([]);
      return;
    }

    setLoadingComments(true);
    try {
      const list = await potholeRepository.listComments(pothole.id, {
        isDemoSession: isDemo,
      });
      const safeList = Array.isArray(list) ? list : [];
      setComments(safeList);
      setCommentsCount(safeList.length);
      if (safeList.length !== (Number(pothole?.commentsCount) || 0)) {
        onCommentAdded?.(pothole.id, safeList.length);
      }
    } catch {
      setComments([]);
    } finally {
      setLoadingComments(false);
    }
  }, [visible, pothole?.id, pothole?.commentsCount, isDemo, onCommentAdded]);

  useEffect(() => {
    if (!visible || !pothole?.id) {
      setComments([]);
      return;
    }
    loadComments();
  }, [visible, pothole?.id, loadComments]);

  const handleSelectTab = (nextTab) => {
    if (nextTab === activeTab) return;
    hapticSelection();
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setActiveTab(nextTab);
  };

  const handleStartReply = (parentId, targetComment) => {
    if (isDemo || !parentId || !targetComment) return;
    setReplyingTo({
      parentId,
      replyToNickname: targetComment.authorNickname || 'Cidadão',
      replyToUserId: targetComment.userId || null,
    });
    if (activeTab !== 'comments') {
      setActiveTab('comments');
    }
    setTimeout(() => {
      commentInputRef.current?.focus?.();
    }, 60);
  };

  const handleSubmitComment = async () => {
    if (isDemo || submittingComment || !pothole?.id) return;
    const trimmed = String(commentDraft || '').trim();
    if (!trimmed) {
      setCommentError('Escreva um comentário antes de enviar.');
      return;
    }
    if (trimmed.length > 500) {
      setCommentError('O comentário pode ter no máximo 500 caracteres.');
      return;
    }

    setSubmittingComment(true);
    setCommentError('');
    try {
      const created = await potholeRepository.addComment(pothole.id, {
        content: trimmed,
        authorNickname: session?.nickname || 'Cidadão',
        authorUserId: session?.userId || null,
        parentId: replyingTo?.parentId || null,
        replyToNickname: replyingTo?.replyToNickname || null,
        replyToUserId: replyingTo?.replyToUserId || null,
        isDemoSession: isDemo,
      });
      const nextList = [...comments, created];
      setComments(nextList);
      setCommentsCount(nextList.length);
      setCommentDraft('');
      setReplyingTo(null);
      onCommentAdded?.(pothole.id, nextList.length);
    } catch (err) {
      setCommentError(err?.message || 'Não foi possível publicar seu comentário.');
    } finally {
      setSubmittingComment(false);
    }
  };

  const commitPendingCommentDelete = useCallback(
    async (overridePayload = null) => {
      const target = overridePayload || pendingCommentDeleteRef.current;
      if (!target) return;
      pendingCommentDeleteRef.current = null;
      setPendingCommentDelete(null);
      try {
        await potholeRepository.deleteComment(target.commentItem.id, {
          isDemoSession: target.isDemoSession,
        });
      } catch (err) {
        setComments(target.previousList);
        setCommentsCount(target.previousList.length);
        onCommentAdded?.(target.potholeId, target.previousList.length);
        setCommentError(err?.message || 'Não foi possível excluir o comentário.');
      }
    },
    [onCommentAdded]
  );

  const handleUndoCommentDelete = useCallback(() => {
    const target = pendingCommentDeleteRef.current;
    if (!target) return;
    pendingCommentDeleteRef.current = null;
    setPendingCommentDelete(null);
    hapticSelection();
    setComments(target.previousList);
    setCommentsCount(target.previousList.length);
    onCommentAdded?.(target.potholeId, target.previousList.length);
  }, [onCommentAdded]);

  useEffect(() => {
    if (!visible && pendingCommentDeleteRef.current) {
      commitPendingCommentDelete();
    }
  }, [visible, commitPendingCommentDelete]);

  useEffect(
    () => () => {
      if (pendingCommentDeleteRef.current) {
        commitPendingCommentDelete();
      }
    },
    [commitPendingCommentDelete]
  );

  const handleDeleteComment = async (commentItem) => {
    if (!commentItem?.id || isDemo || !pothole?.id) return;
    if (pendingCommentDeleteRef.current) {
      await commitPendingCommentDelete();
    }
    setCommentError('');
    hapticSelection();
    const previousList = comments;
    const nextList = comments.filter(
      (c) => c.id !== commentItem.id && c.parentId !== commentItem.id
    );
    const payload = {
      commentItem,
      previousList,
      potholeId: pothole.id,
      isDemoSession: isDemo,
    };
    setComments(nextList);
    setCommentsCount(nextList.length);
    if (replyingTo?.parentId === commentItem.id) {
      setReplyingTo(null);
    }
    pendingCommentDeleteRef.current = payload;
    setPendingCommentDelete(payload);
    onCommentAdded?.(pothole.id, nextList.length);
  };

  useEffect(() => {
    if (!visible) {
      recordedViewForIdRef.current = null;
      return;
    }

    if (!pothole?.id || !pothole?.isCloudReport) {
      return;
    }

    if (recordedViewForIdRef.current === pothole.id) {
      return;
    }

    let active = true;
    recordedViewForIdRef.current = pothole.id;

    recordUniquePotholeView(pothole.id).then((nextCount) => {
      if (!active || nextCount === null || !Number.isFinite(nextCount)) return;
      setDisplayViewCount(nextCount);
      onViewCountUpdated?.(pothole.id, nextCount);
    });

    return () => {
      active = false;
    };
  }, [visible, pothole?.id, pothole?.isCloudReport, onViewCountUpdated]);

  const loadPendingReviews = useCallback(async () => {
    if (!visible || !pothole?.id || !pothole?.isCloudReport) {
      setPendingReviews([]);
      setHasLoadedPendingReviews(false);
      return;
    }

    try {
      const list = await fetchPendingReviewsForPothole(pothole.id);
      setPendingReviews(Array.isArray(list) ? list : []);
    } catch {
      setPendingReviews([]);
    } finally {
      setHasLoadedPendingReviews(true);
    }
  }, [visible, pothole?.id, pothole?.isCloudReport]);

  useEffect(() => {
    setHasLoadedPendingReviews(false);
    if (!visible || !pothole?.id || !pothole?.isCloudReport) {
      setPendingReviews([]);
      return;
    }
    loadPendingReviews();
  }, [
    visible,
    pothole?.id,
    pothole?.isCloudReport,
    pothole?.status,
    pothole?.pendingReviewCount,
    pothole?.verifications?.length,
    loadPendingReviews,
  ]);

  useEffect(() => {
    setActivePendingReview(pendingReviewNotification || null);
    if (
      !visible ||
      !pothole?.id ||
      !session?.userId ||
      session?.isDemo ||
      !pothole?.isCloudReport ||
      pothole?.authorUserId !== session.userId
    ) {
      return;
    }

    let active = true;
    fetchPendingRepairReviewForPothole(session.userId, pothole.id)
      .then((pending) => {
        if (active) {
          setActivePendingReview(pending || null);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [
    visible,
    pothole?.id,
    pothole?.isCloudReport,
    pothole?.authorUserId,
    pothole?.verifications?.length,
    session?.userId,
    session?.isDemo,
    pendingReviewNotification,
  ]);

  useEffect(() => {
    if (visible) {
      isClosingRef.current = false;
      if (reducedMotion) {
        sheetTranslateY.setValue(0);
        backdropOpacity.setValue(1);
        return;
      }
      sheetTranslateY.setValue(windowHeight);
      backdropOpacity.setValue(0);
      Animated.parallel([
        Animated.spring(sheetTranslateY, {
          toValue: 0,
          useNativeDriver: USE_NATIVE_DRIVER,
          bounciness: 3,
          speed: 14,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 220,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]).start();
    }
  }, [visible, windowHeight, sheetTranslateY, backdropOpacity, reducedMotion]);

  useEffect(() => {
    if (!visible || !pothole) {
      setZoomViewerMedia(null);
      setZoomFullStatus('idle');
      return;
    }

    let active = true;

    if (pothole.streetAddress) {
      setResolvedAddress(pothole.streetAddress);
      setLoadingAddress(false);
      return () => {
        active = false;
      };
    }

    setResolvedAddress('');
    setLoadingAddress(true);
    reverseGeocodeCoordinate(pothole.latitude, pothole.longitude)
      .then((addr) => {
        if (active) {
          setResolvedAddress(addr.formattedAddress || pothole.streetHint || '');
        }
      })
      .finally(() => {
        if (active) setLoadingAddress(false);
      });

    return () => {
      active = false;
    };
  }, [visible, pothole]);

  useEffect(() => {
    if (pendingVerificationDraft) {
      setNote('');
      setIsAnonymous(Boolean(initialAnonymous));
      setAnonToastMsg('');
      setVerificationError('');
    }
  }, [pendingVerificationDraft, initialAnonymous]);

  useEffect(() => {
    setRecoveredOriginalPhoto(null);
    if (
      !visible ||
      !pothole?.id ||
      !pothole?.isCloudReport ||
      pothole?.originalThumbUri ||
      pothole?.originalFullUri
    ) {
      return undefined;
    }

    let active = true;
    potholeRepository
      .recoverOriginalPhoto(pothole)
      .then((recovered) => {
        if (active && recovered) {
          setRecoveredOriginalPhoto(recovered);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [
    visible,
    pothole,
    pothole?.id,
    pothole?.isCloudReport,
    pothole?.originalThumbUri,
    pothole?.originalFullUri,
  ]);

  useEffect(() => {
    if (!visible || !effectiveIsAdmin || !pothole) {
      setAdminIdentities({});
      return;
    }

    let active = true;
    fetchAdminUserIdentitiesMap()
      .then((map) => {
        if (active && map) {
          setAdminIdentities(map);
        }
      })
      .catch(() => {
        if (active) setAdminIdentities({});
      });

    return () => {
      active = false;
    };
  }, [visible, effectiveIsAdmin, pothole]);

  const animateDismiss = useCallback(() => {
    if (savingRef.current || isClosingRef.current) return;
    isClosingRef.current = true;
    const finishDismiss = async () => {
      if (pendingVerificationDraft?.media) {
        await deletePotholePhotos(
          pendingVerificationDraft.media.thumbUri,
          pendingVerificationDraft.media.fullUri
        );
        onCancelVerificationDraft();
      }
      isClosingRef.current = false;
      onClose();
    };
    if (reducedMotion) {
      sheetTranslateY.setValue(windowHeight);
      backdropOpacity.setValue(0);
      finishDismiss();
      return;
    }
    Animated.parallel([
      Animated.timing(sheetTranslateY, {
        toValue: windowHeight,
        duration: 220,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start(finishDismiss);
  }, [
    sheetTranslateY,
    backdropOpacity,
    windowHeight,
    pendingVerificationDraft,
    onCancelVerificationDraft,
    onClose,
    reducedMotion,
  ]);

  const closeZoomViewer = useCallback(() => {
    setZoomViewerMedia(null);
    setZoomFullStatus('idle');
  }, []);

  const handleRequestClose = useCallback(() => {
    if (savingRef.current) return;
    if (zoomViewerMedia) {
      closeZoomViewer();
      return;
    }
    animateDismiss();
  }, [zoomViewerMedia, closeZoomViewer, animateDismiss]);

  const sheetPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !savingRef.current,
        onMoveShouldSetPanResponder: (_, gestureState) =>
          !savingRef.current && gestureState.dy > 4 && Math.abs(gestureState.dy) > Math.abs(gestureState.dx),
        onPanResponderMove: (_, gestureState) => {
          if (gestureState.dy >= 0) {
            sheetTranslateY.setValue(gestureState.dy);
          }
        },
        onPanResponderRelease: (_, gestureState) => {
          if (gestureState.dy > 100 || gestureState.vy > 0.5) {
            animateDismiss();
          } else {
            Animated.spring(sheetTranslateY, {
              toValue: 0,
              useNativeDriver: USE_NATIVE_DRIVER,
              bounciness: 5,
            }).start();
          }
        },
      }),
    [sheetTranslateY, animateDismiss]
  );

  const clampPan = useCallback((x, y, scale) => {
    if (scale <= 1.01) {
      return { x: 0, y: 0 };
    }
    const { width, height } = stageSizeRef.current;
    const maxOffsetX = Math.max(0, (width * (scale - 1)) / 2);
    const maxOffsetY = Math.max(0, (height * (scale - 1)) / 2);
    return {
      x: Math.max(-maxOffsetX, Math.min(maxOffsetX, x)),
      y: Math.max(-maxOffsetY, Math.min(maxOffsetY, y)),
    };
  }, []);

  const applyZoomScale = useCallback(
    (nextScale, targetPan = null) => {
      const clamped = Math.min(3.5, Math.max(1, Number(nextScale.toFixed(2))));
      const rawPanX = targetPan ? targetPan.x : currentPanRef.current.x;
      const rawPanY = targetPan ? targetPan.y : currentPanRef.current.y;
      const nextPan = clampPan(rawPanX, rawPanY, clamped);
      currentScaleRef.current = clamped;
      currentPanRef.current = nextPan;
      zoomScaleDisplayRef.current = Number(clamped.toFixed(1));
      setZoomScaleDisplay(clamped);
      if (reducedMotion) {
        scaleAnim.setValue(clamped);
        panXAnim.setValue(nextPan.x);
        panYAnim.setValue(nextPan.y);
        return;
      }
      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: clamped,
          useNativeDriver: USE_NATIVE_DRIVER,
          bounciness: 4,
        }),
        Animated.spring(panXAnim, {
          toValue: nextPan.x,
          useNativeDriver: USE_NATIVE_DRIVER,
          bounciness: 4,
        }),
        Animated.spring(panYAnim, {
          toValue: nextPan.y,
          useNativeDriver: USE_NATIVE_DRIVER,
          bounciness: 4,
        }),
      ]).start();
    },
    [clampPan, panXAnim, panYAnim, reducedMotion, scaleAnim]
  );

  const applyZoomScaleRef = useRef(applyZoomScale);
  applyZoomScaleRef.current = applyZoomScale;

  const openZoomViewer = (mediaInput) => {
    const thumbUri =
      typeof mediaInput === 'string' ? mediaInput : mediaInput?.thumbUri || null;
    const fullUri =
      typeof mediaInput === 'string' ? mediaInput : mediaInput?.fullUri || null;
    const label =
      (typeof mediaInput === 'object' && String(mediaInput?.label || '').trim()) ||
      'Foto Original';
    const resolvedFull = fullUri || thumbUri || null;
    const resolvedThumb = thumbUri || resolvedFull;
    if (!resolvedFull && !resolvedThumb) return;
    const hasDistinctFull = Boolean(
      resolvedFull && resolvedThumb && resolvedFull !== resolvedThumb
    );
    currentScaleRef.current = 1;
    currentPanRef.current = { x: 0, y: 0 };
    panStartRef.current = { x: 0, y: 0 };
    zoomScaleDisplayRef.current = 1;
    setZoomScaleDisplay(1);
    scaleAnim.setValue(1);
    panXAnim.setValue(0);
    panYAnim.setValue(0);
    setZoomFullStatus(hasDistinctFull ? 'loading' : 'loaded');
    setZoomViewerMedia({
      thumbUri: resolvedThumb,
      fullUri: resolvedFull,
      hasDistinctFull,
      label,
    });
  };

  const handleZoomStageLayout = useCallback(
    (evt) => {
      const { width, height } = evt?.nativeEvent?.layout || {};
      if (width > 0 && height > 0) {
        stageSizeRef.current = { width, height };
        const clampedPan = clampPan(
          currentPanRef.current.x,
          currentPanRef.current.y,
          currentScaleRef.current
        );
        currentPanRef.current = clampedPan;
        panXAnim.setValue(clampedPan.x);
        panYAnim.setValue(clampedPan.y);
      }
    },
    [clampPan, panXAnim, panYAnim]
  );

  useEffect(() => {
    if (!isWeb || !zoomViewerMedia) return undefined;
    const node = zoomStageRef.current;
    if (!node || typeof node.addEventListener !== 'function') return undefined;

    const handleTouchStart = (e) => {
      if (e.touches && e.touches.length >= 2) {
        e.preventDefault();
        scaleAnim.stopAnimation();
        panXAnim.stopAnimation();
        panYAnim.stopAnimation();
        isPinchingRef.current = true;
        isDraggingRef.current = false;
        pinchBaseDistanceRef.current = getPinchDistance(e.touches);
        pinchBaseScaleRef.current = currentScaleRef.current;
      }
    };

    const handleTouchMove = (e) => {
      if (e.touches && e.touches.length >= 2) {
        e.preventDefault();
        const dist = getPinchDistance(e.touches);
        if (dist <= 0) return;
        if (!isPinchingRef.current || pinchBaseDistanceRef.current <= 0) {
          isPinchingRef.current = true;
          pinchBaseDistanceRef.current = dist;
          pinchBaseScaleRef.current = currentScaleRef.current;
          return;
        }
        const ratio = dist / pinchBaseDistanceRef.current;
        const nextScale = Math.min(3.5, Math.max(1, pinchBaseScaleRef.current * ratio));
        const nextPan = clampPan(currentPanRef.current.x, currentPanRef.current.y, nextScale);
        currentScaleRef.current = nextScale;
        currentPanRef.current = nextPan;
        scaleAnim.setValue(nextScale);
        panXAnim.setValue(nextPan.x);
        panYAnim.setValue(nextPan.y);
        const rounded = Number(nextScale.toFixed(1));
        if (rounded !== zoomScaleDisplayRef.current) {
          zoomScaleDisplayRef.current = rounded;
          setZoomScaleDisplay(rounded);
        }
      }
    };

    const handleTouchEnd = (e) => {
      if (!e.touches || e.touches.length < 2) {
        pinchBaseDistanceRef.current = 0;
        if (!e.touches || e.touches.length === 0) {
          isPinchingRef.current = false;
        }
      }
    };

    node.addEventListener('touchstart', handleTouchStart, { passive: false });
    node.addEventListener('touchmove', handleTouchMove, { passive: false });
    node.addEventListener('touchend', handleTouchEnd, { passive: true });
    node.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      node.removeEventListener('touchstart', handleTouchStart);
      node.removeEventListener('touchmove', handleTouchMove);
      node.removeEventListener('touchend', handleTouchEnd);
      node.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [isWeb, zoomViewerMedia, clampPan, scaleAnim, panXAnim, panYAnim]);

  const zoomPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: (evt) =>
          (evt.nativeEvent.touches?.length || 0) >= 2,
        onMoveShouldSetPanResponder: (evt, gs) =>
          (evt.nativeEvent.touches?.length || 0) >= 2 ||
          (currentScaleRef.current > 1.01 && (Math.abs(gs.dx) > 3 || Math.abs(gs.dy) > 3)),
        onMoveShouldSetPanResponderCapture: (evt) =>
          (evt.nativeEvent.touches?.length || 0) >= 2,
        onPanResponderTerminationRequest: () => false,
        shouldBlockNativeResponder: () => true,
        onPanResponderGrant: (evt) => {
          scaleAnim.stopAnimation();
          panXAnim.stopAnimation();
          panYAnim.stopAnimation();
          isDraggingRef.current = false;
          const touches = evt.nativeEvent.touches || [];
          if (touches.length >= 2) {
            isPinchingRef.current = true;
            pinchBaseDistanceRef.current = getPinchDistance(touches);
            pinchBaseScaleRef.current = currentScaleRef.current;
          } else {
            isPinchingRef.current = false;
            panStartRef.current = { ...currentPanRef.current };
          }
        },
        onPanResponderMove: (evt, gs) => {
          const touches = evt.nativeEvent.touches || [];
          if (touches.length >= 2) {
            const dist = getPinchDistance(touches);
            if (dist <= 0) return;
            if (!isPinchingRef.current || pinchBaseDistanceRef.current <= 0) {
              scaleAnim.stopAnimation();
              panXAnim.stopAnimation();
              panYAnim.stopAnimation();
              isPinchingRef.current = true;
              pinchBaseDistanceRef.current = dist;
              pinchBaseScaleRef.current = currentScaleRef.current;
              return;
            }
            const ratio = dist / pinchBaseDistanceRef.current;
            const nextScale = Math.min(3.5, Math.max(1, pinchBaseScaleRef.current * ratio));
            const nextPan = clampPan(currentPanRef.current.x, currentPanRef.current.y, nextScale);
            currentScaleRef.current = nextScale;
            currentPanRef.current = nextPan;
            scaleAnim.setValue(nextScale);
            panXAnim.setValue(nextPan.x);
            panYAnim.setValue(nextPan.y);
            const rounded = Number(nextScale.toFixed(1));
            if (rounded !== zoomScaleDisplayRef.current) {
              zoomScaleDisplayRef.current = rounded;
              setZoomScaleDisplay(rounded);
            }
            return;
          }

          if (currentScaleRef.current > 1.01 && !isPinchingRef.current) {
            if (Math.abs(gs.dx) > 3 || Math.abs(gs.dy) > 3) {
              isDraggingRef.current = true;
            }
            const nextPan = clampPan(
              panStartRef.current.x + gs.dx,
              panStartRef.current.y + gs.dy,
              currentScaleRef.current
            );
            currentPanRef.current = nextPan;
            panXAnim.setValue(nextPan.x);
            panYAnim.setValue(nextPan.y);
          }
        },
        onPanResponderRelease: (evt, gs) => {
          if (
            !isPinchingRef.current &&
            !isDraggingRef.current &&
            Math.abs(gs.dx) < 8 &&
            Math.abs(gs.dy) < 8
          ) {
            const now = Date.now();
            if (now - lastTapRef.current < 280) {
              if (currentScaleRef.current > 1.2) {
                applyZoomScaleRef.current(1, { x: 0, y: 0 });
              } else {
                const targetScale = 2.2;
                const { width, height } = stageSizeRef.current;
                const ne = evt?.nativeEvent || {};
                const lx = Number.isFinite(ne.locationX) ? ne.locationX : width / 2;
                const ly = Number.isFinite(ne.locationY) ? ne.locationY : height / 2;
                const targetPan =
                  width > 0 && height > 0
                    ? {
                        x: (width / 2 - lx) * (targetScale - 1),
                        y: (height / 2 - ly) * (targetScale - 1),
                      }
                    : { x: 0, y: 0 };
                applyZoomScaleRef.current(targetScale, targetPan);
              }
            }
            lastTapRef.current = now;
          }
          pinchBaseDistanceRef.current = 0;
          isPinchingRef.current = false;
          isDraggingRef.current = false;
        },
        onPanResponderTerminate: () => {
          pinchBaseDistanceRef.current = 0;
          isPinchingRef.current = false;
          isDraggingRef.current = false;
        },
      }),
    [clampPan, panXAnim, panYAnim, scaleAnim]
  );

  const handleCancelDraft = async () => {
    if (savingVerification) return;
    if (pendingVerificationDraft?.media) {
      await deletePotholePhotos(
        pendingVerificationDraft.media.thumbUri,
        pendingVerificationDraft.media.fullUri
      );
    }
    onCancelVerificationDraft();
  };

  const handleConfirmVerification = async () => {
    if (!pothole || !pendingVerificationDraft || savingVerification) return;
    setVerificationError('');
    setSavingVerification(true);
    setVerificationUploadProgress(5);
    setVerificationSaveStatus('loading');
    try {
      const updated = await potholeRepository.addVerification(pothole.id, {
        nextStatus: pendingVerificationDraft.nextStatus,
        note,
        isAnonymous,
        authorNickname: session?.nickname || 'Cidadão',
        authorUserId: session?.userId || null,
        isDemoSession: Boolean(session?.isDemo),
        thumbUri: pendingVerificationDraft.media.thumbUri,
        fullUri: pendingVerificationDraft.media.fullUri,
        thumbBase64: pendingVerificationDraft.media.thumbBase64,
        fullBase64: pendingVerificationDraft.media.fullBase64,
        currentPothole: pothole,
        onUploadProgress: (pct) => setVerificationUploadProgress(pct),
      });
      setVerificationUploadProgress(100);
      setVerificationSaveStatus('success');
      hapticSuccess();
      recordLocalDailyActivity(session?.userId);
      if (pendingVerificationDraft.nextStatus === 'fixed') {
        playReportResolvedSound();
      }
      if (!reducedMotion) {
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
      notifyDataRestored();
      onVerificationSaved(updated);
      await loadPendingReviews();
    } catch (err) {
      setVerificationError(err?.message || 'Não foi possível salvar a verificação.');
    } finally {
      setSavingVerification(false);
      setVerificationSaveStatus('idle');
      setVerificationUploadProgress(0);
    }
  };

  const handleQuickConfirmStillOpen = async () => {
    if (!pothole || quickConfirming || isDemo || verificationCooldown.isLimited) return;
    setQuickConfirming(true);
    setQuickConfirmMsg('');
    try {
      const updated = await potholeRepository.confirmStillOpen(pothole.id, {
        isAnonymous: Boolean(initialAnonymous),
        authorNickname: session?.nickname || 'Cidadão',
        authorUserId: session?.userId || null,
        currentPothole: pothole,
        isDemoSession: isDemo,
      });
      hapticSuccess();
      recordLocalDailyActivity(session?.userId);
      notifyDataRestored();
      onVerificationSaved?.(updated);
      setQuickConfirmMsg('Confirmação registrada! Obrigado por manter o mapa atualizado.');
    } catch (err) {
      setQuickConfirmMsg(err?.message || 'Não foi possível confirmar este relato agora.');
    } finally {
      setQuickConfirming(false);
    }
  };

  const handleShareReport = () => {
    if (!pothole || sharingReport) return;
    hapticSelection();
    const typeMeta = getProblemTypeMeta(pothole.problemType);
    const sevMeta = getSeverityMeta(pothole.severity);
    const addr = resolvedAddress || pothole.streetAddress || pothole.streetHint || 'Via pública';
    const hasPendingShare =
      !isFixed &&
      (Boolean(activePendingReview) ||
        pendingReviews.length > 0 ||
        (Number(pothole?.pendingReviewCount) || 0) > 0);
    const statusKey = isFixed
      ? 'fixed'
      : hasPendingShare
        ? 'pending_review'
        : 'open';
    const statusLabel = isFixed
      ? 'Resolvido'
      : hasPendingShare
        ? 'Revisão Solicitada'
        : 'Em Aberto';
    const authorLabel = isDemo
      ? 'Cidadão'
      : pothole.isAnonymous
        ? 'Usuário Anônimo'
        : pothole.authorNickname || 'Cidadão';
    const text = isFixed
      ? `✅ Problema resolvido no Olho na Via!\n${typeMeta.label} em ${addr} foi confirmado como resolvido pela comunidade.`
      : `⚠️ Alerta no Olho na Via (${sevMeta.label}): ${typeMeta.label} em ${addr}.\nConfira a localização e ajude a monitorar a via!`;

    setSharePreviewPayload({
      title: `Olho na Via — ${statusLabel}`,
      message: text,
      fileName: 'olho-na-via-relato.png',
      cardData: {
        kind: 'report',
        statusKey,
        statusLabel,
        latitude: Number(pothole.latitude),
        longitude: Number(pothole.longitude),
        photoUrl: pothole.fullUri || pothole.thumbUri || pothole.remoteThumbUrl || null,
        fallbackPhotoUrl: pothole.thumbUri || pothole.remoteThumbUrl || null,
        address: addr,
        comment: pothole.comment?.trim() || '',
        categoryLabel: typeMeta.label,
        severityKey: isFixed ? 'fixed' : pothole.severity || 'medium',
        severityLabel: isFixed ? 'Reparo Confirmado' : `Gravidade ${sevMeta.label}`,
        authorLabel,
        dateLabel: pothole.createdAt || '',
        confirmations: Number(pothole.confirmations || 1),
      },
    });
  };

  const handleConfirmShareReport = async (photoTransform) => {
    if (!sharePreviewPayload || sharingReport) return;
    setSharingReport(true);
    try {
      const res = await shareAppContent({
        ...sharePreviewPayload,
        cardData: {
          ...sharePreviewPayload.cardData,
          photoTransform: photoTransform || { zoom: 1, panNormX: 0, panNormY: 0 },
        },
      });
      setSharePreviewPayload(null);
      if (res?.method === 'image-download') {
        setShareFeedback('Imagem do relato salva! Pronta para compartilhar.');
        setTimeout(() => setShareFeedback(''), 3000);
      } else if (res?.method === 'clipboard') {
        setShareFeedback('Link copiado para compartilhar!');
        setTimeout(() => setShareFeedback(''), 2500);
      }
    } catch {
      // Usuário cancelou compartilhamento
    } finally {
      setSharingReport(false);
    }
  };

  const handleAdminDeletePotholePress = () => {
    if (!pothole?.id || adminBusy) return;
    confirmActionDouble(
      'Moderação: Excluir Registro?',
      'Esta ação removerá o relato do mapa, todas as fotos (miniatura e original) e os comentários vinculados.',
      'Confirmar Exclusão Permanente',
      'Tem certeza absoluta? Os arquivos serão apagados permanentemente do Storage.',
      'Excluir Agora',
      async () => {
        setAdminBusy(true);
        try {
          await adminDeletePothole(pothole.id);
          notifyDataRestored();
          onAdminPotholeDeleted?.(pothole.id);
        } catch (err) {
          notifyUser('Erro de Moderação', err?.message || 'Não foi possível excluir o registro.');
        } finally {
          setAdminBusy(false);
        }
      }
    );
  };

  const handleAdminDeleteUpdatePress = (entry) => {
    if (!entry?.id || adminBusy) return;
    confirmActionDouble(
      'Apagar Comentário/Atualização?',
      'A foto e o texto desta atualização comunitária serão removidos.',
      'Confirmar Remoção',
      'Deseja realmente apagar esta atualização permanentemente?',
      'Apagar Agora',
      async () => {
        setAdminBusy(true);
        try {
          await adminDeletePotholeUpdate(entry.id);
          notifyDataRestored();
          onAdminUpdateDeleted?.(pothole.id, entry.id);
        } catch (err) {
          notifyUser('Erro de Moderação', err?.message || 'Não foi possível apagar o comentário.');
        } finally {
          setAdminBusy(false);
        }
      }
    );
  };

  const handleRepairAuthorReview = async (approved, targetReview = null) => {
    if (!pothole || submittingAuthorReview || savingVerification || adminBusy) return;
    const selectedId = targetReview?.id || activePendingReview?.id || null;
    const isAdminOverride = Boolean(
      effectiveIsAdmin && (!pothole.authorUserId || pothole.authorUserId !== session?.userId)
    );
    setAuthorReviewError('');
    setAuthorReviewFeedback('');
    setSubmittingAuthorReview(true);
    setSubmittingReviewId(selectedId || (approved ? 'approve' : 'reject'));
    try {
      const reviewRes = await submitRepairAuthorReview({
        pothole,
        potholeId: pothole.id,
        selectedNotificationId: selectedId,
        approvedReview: targetReview,
        approved,
        isAdminOverride,
        authorNickname:
          session?.nickname || (isAdminOverride ? 'Administrador' : 'Autor do relato'),
      });

      if (approved) {
        setActivePendingReview(null);
        setPendingReviews([]);
      } else {
        setPendingReviews((prev) => prev.filter((r) => r.id !== selectedId));
        if (activePendingReview?.id === selectedId) {
          setActivePendingReview(null);
        }
      }

      let refreshed = await potholeRepository.getReportById(pothole.id);
      if (!refreshed) {
        const nextStatus = reviewRes.status;
        const entry = {
          id: reviewRes.updateId || `rev_${Date.now()}`,
          status: nextStatus,
          statusLabel: nextStatus === 'fixed' ? 'Já foi Resolvido' : 'Continua em Aberto',
          note: reviewRes.note,
          isAnonymous: false,
          authorNickname:
            session?.nickname || (isAdminOverride ? 'Administrador' : 'Autor do relato'),
          authorUserId: session?.userId || null,
          thumbUri: null,
          fullUri: null,
          createdAt: formatDateTimePtBr(reviewRes.createdAt),
          createdAtIso: reviewRes.createdAt,
        };
        refreshed = {
          ...pothole,
          status: nextStatus,
          statusLabel: nextStatus === 'fixed' ? 'Resolvido' : 'Em Aberto',
          pendingReviewCount: nextStatus === 'fixed' ? 0 : pothole.pendingReviewCount,
          verifications: [entry, ...(Array.isArray(pothole.verifications) ? pothole.verifications : [])],
        };
      }

      notifyDataRestored();
      onVerificationSaved?.(refreshed);
      onAuthorReviewCompleted?.();
      await loadPendingReviews();

      const successText = approved
        ? 'Correção aprovada! O relato agora está confirmado como resolvido.'
        : 'Revisão recusada! O relato segue em aberto no mapa para outros motoristas.';
      if (approved) {
        hapticSuccess();
        playReportResolvedSound();
      }
      setAuthorReviewFeedback(successText);
    } catch (err) {
      setAuthorReviewError(
        err?.message || 'Não foi possível registrar a avaliação da correção.'
      );
    } finally {
      setSubmittingAuthorReview(false);
      setSubmittingReviewId(null);
    }
  };

  const handleAdminDirectModeration = async (approved) => {
    if (!pothole?.id || !effectiveIsAdmin || adminBusy || submittingAuthorReview) return;
    setAuthorReviewError('');
    setAuthorReviewFeedback('');
    setAdminBusy(true);
    try {
      const reviewRes = await submitAdminStatusModeration({
        pothole,
        approved,
        adminNickname: session?.nickname || 'Administrador',
      });

      if (approved || effectivePendingReviews.length > 0) {
        setActivePendingReview(null);
        setPendingReviews([]);
      }

      let refreshed = await potholeRepository.getReportById(pothole.id);
      if (!refreshed) {
        const nextStatus = reviewRes.status;
        const entry = {
          id: reviewRes.updateId || `adm_${Date.now()}`,
          status: nextStatus,
          statusLabel: nextStatus === 'fixed' ? 'Já foi Resolvido' : 'Continua em Aberto',
          note: reviewRes.note,
          isAnonymous: false,
          authorNickname: session?.nickname || 'Administrador',
          authorUserId: session?.userId || null,
          thumbUri: null,
          fullUri: null,
          createdAt: formatDateTimePtBr(reviewRes.createdAt),
          createdAtIso: reviewRes.createdAt,
        };
        refreshed = {
          ...pothole,
          status: nextStatus,
          statusLabel: nextStatus === 'fixed' ? 'Resolvido' : 'Em Aberto',
          pendingReviewCount: 0,
          verifications: [entry, ...(Array.isArray(pothole.verifications) ? pothole.verifications : [])],
        };
      }

      notifyDataRestored();
      onVerificationSaved?.(refreshed);
      onAuthorReviewCompleted?.();
      await loadPendingReviews();

      if (approved) {
        hapticSuccess();
        playReportResolvedSound();
      }
      setAuthorReviewFeedback(
        approved
          ? 'Status atualizado pelo administrador: relato marcado como resolvido.'
          : 'Status atualizado pelo administrador: relato mantido em aberto.'
      );
    } catch (err) {
      notifyUser(
        'Erro de Moderação',
        err?.message || 'Não foi possível alterar o status administrativo do relato.'
      );
    } finally {
      setAdminBusy(false);
    }
  };

  const threadedComments = useMemo(() => {
    const topLevel = [];
    const repliesByParent = {};
    const topIds = new Set();

    for (const item of comments) {
      if (!item?.parentId) {
        topLevel.push(item);
        topIds.add(item.id);
      }
    }

    for (const item of comments) {
      if (item?.parentId) {
        if (topIds.has(item.parentId)) {
          if (!repliesByParent[item.parentId]) {
            repliesByParent[item.parentId] = [];
          }
          repliesByParent[item.parentId].push(item);
        } else {
          topLevel.push(item);
        }
      }
    }

    return topLevel.map((top) => ({
      top,
      replies: repliesByParent[top.id] || [],
    }));
  }, [comments]);

  const verificationCooldown = useMemo(
    () => getVerificationCooldownInfo(pothole, !isDemo ? session?.userId : null),
    [pothole, isDemo, session?.userId]
  );

  if (!pothole) {
    return null;
  }

  const canModerateCloud = Boolean(effectiveIsAdmin && pothole?.isCloudReport);
  const isFixed = pothole.status === 'fixed';
  const isPotholeOpen = !isFixed;
  const effectivePendingReviews =
    pendingReviews.length > 0
      ? pendingReviews
      : activePendingReview && isPotholeOpen
        ? [activePendingReview]
        : [];
  const displayedPendingCount = isPotholeOpen
    ? hasLoadedPendingReviews
      ? effectivePendingReviews.length
      : Math.max(effectivePendingReviews.length, Number(pothole?.pendingReviewCount) || 0)
    : 0;
  const hasPendingReviews = isPotholeOpen && displayedPendingCount > 0;
  const isAuthorOwner = Boolean(
    session && !isDemo && pothole?.authorUserId && pothole.authorUserId === session.userId
  );
  const isAuthorOrAdminWithPendingReviews = Boolean(
    session &&
      !isDemo &&
      pothole?.isCloudReport &&
      hasPendingReviews &&
      effectivePendingReviews.length > 0 &&
      (isAuthorOwner || effectiveIsAdmin)
  );
  const userAlreadySubmittedPendingReview = Boolean(
    session &&
      !isDemo &&
      !isAuthorOrAdminWithPendingReviews &&
      hasPendingReviews &&
      effectivePendingReviews.some((r) => r.actor_user_id === session.userId)
  );

  const amberBg = isDark ? 'rgba(245, 158, 11, 0.2)' : '#FEF3C7';
  const amberBorder = '#F59E0B';
  const amberText = isDark ? '#FDE68A' : '#92400E';
  const amberAccent = isDark ? '#F59E0B' : '#D97706';

  const statusColor = isFixed
    ? colors.success
    : hasPendingReviews
      ? colors.warning
      : colors.danger;
  const statusSoft = isFixed
    ? colors.successSoft
    : hasPendingReviews
      ? colors.surfaceMuted
      : colors.dangerSoft;
  const statusBadgeText = isFixed
    ? 'Problema Resolvido'
    : hasPendingReviews
      ? `Revisão solicitada (${displayedPendingCount})`
      : 'Problema na Via';
  const statusBadgeIcon = isFixed
    ? 'circle-check'
    : hasPendingReviews
      ? 'clock'
      : 'triangle-exclamation';
  const verifications = Array.isArray(pothole.verifications) ? pothole.verifications : [];
  const nonInitialVerifications = verifications.filter(
    (entry) =>
      entry?.id !== pothole.originalSnapshotUpdateId &&
      !isInitialSnapshotVerification(entry, pothole.createdAtIso)
  );
  const fallbackLocalInitialThumb =
    !pothole.isCloudReport && verifications.length === 0 ? pothole.thumbUri || null : null;
  const fallbackLocalInitialFull =
    !pothole.isCloudReport && verifications.length === 0
      ? pothole.fullUri || pothole.thumbUri || null
      : null;
  const originalThumbUri =
    pothole.originalThumbUri ||
    recoveredOriginalPhoto?.thumbUri ||
    fallbackLocalInitialThumb ||
    null;
  const originalFullUri =
    pothole.originalFullUri ||
    recoveredOriginalPhoto?.fullUri ||
    originalThumbUri ||
    fallbackLocalInitialFull ||
    null;
  const totalTimelineCount = nonInitialVerifications.length + 1;
  const pendingUpdateIdSet = new Set([
    ...(Array.isArray(pothole.pendingReviewUpdateIds) ? pothole.pendingReviewUpdateIds : []),
    ...effectivePendingReviews.map((r) => r.pothole_update_id).filter(Boolean),
  ]);
  const heroPreviewUri = pothole.thumbUri || pothole.fullUri || null;
  const hasAnyPhoto = Boolean(heroPreviewUri);

  const safeTopPad = isWeb ? 16 : Math.max(16, insets.top + 10);
  const safeBottomPad = isWeb ? (isCompactWidth ? 12 : 20) : Math.max(16, insets.bottom + 12);
  const availableSheetHeight = Math.max(360, windowHeight - safeTopPad - safeBottomPad);
  const targetSheetHeight = Math.min(Math.round(windowHeight * 0.86), availableSheetHeight);

  const renderAdjacentReportPreview = (adjReport, adjIndex, translateXAnim) => {
    if (!adjReport || !stackNav) return null;
    const adjIsFixed = adjReport.status === 'fixed';
    const adjStatusColor = adjIsFixed ? colors.success : colors.danger;
    const adjStatusSoft = adjIsFixed ? colors.successSoft : colors.dangerSoft;
    const adjStatusLabel = adjIsFixed ? 'Problema Resolvido' : 'Problema na Via';
    const adjStatusIcon = adjIsFixed ? 'circle-check' : 'triangle-exclamation';
    const adjHeroUri =
      adjReport.thumbUri || adjReport.fullUri || adjReport.remoteThumbUrl || null;
    const adjTypeMeta = getProblemTypeMeta(adjReport.problemType);
    const adjSevMeta = getSeverityMeta(adjReport.severity);
    const adjSevColor = colors[adjSevMeta.colorKey] || colors.primary;
    const adjSevBg =
      adjSevMeta.colorKey === 'success'
        ? colors.successSoft
        : adjSevMeta.colorKey === 'danger'
          ? colors.dangerSoft
          : colors.accentSoft;
    const adjVerifications = Array.isArray(adjReport.verifications) ? adjReport.verifications : [];
    const adjNonInitial = adjVerifications.filter(
      (entry) =>
        entry?.id !== adjReport.originalSnapshotUpdateId &&
        !isInitialSnapshotVerification(entry, adjReport.createdAtIso)
    );
    const adjTimelineCount = adjNonInitial.length + 1;
    const adjCommentsCount = Number(adjReport.commentsCount ?? 0);
    const adjViewCount = Number(adjReport.viewCount ?? 0);
    const adjConfirmations = Number(adjReport.confirmations || 1);
    const adjHideAuthor = Boolean(isDemo || adjReport.isAnonymous);

    return (
      <Animated.View
        pointerEvents="none"
        style={[
          styles.adjacentPreviewOverlay,
          {
            backgroundColor: colors.background,
            transform: [{ translateX: translateXAnim }],
          },
        ]}
      >
        <View
          style={[
            styles.dragZone,
            {
              backgroundColor: colors.card,
              borderBottomColor: colors.dividerColor,
            },
          ]}
        >
          <View style={[styles.dragHandlePill, { backgroundColor: colors.border }]} />

          <View style={[SharedStyles.contentContainer, styles.header]}>
            <View style={[styles.statusBadge, { backgroundColor: adjStatusSoft }]}>
              <FontAwesome6 name={adjStatusIcon} size={13} color={adjStatusColor} />
              <Text
                numberOfLines={1}
                style={[styles.statusBadgeText, { color: adjStatusColor }]}
              >
                {adjStatusLabel}
              </Text>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={[styles.closeBtn, { backgroundColor: colors.surfaceMuted }]}>
                <FontAwesome6 name="share-nodes" size={15} color={colors.primary} />
              </View>
              <View style={[styles.closeBtn, { backgroundColor: colors.surfaceMuted }]}>
                <FontAwesome6 name="xmark" size={16} color={colors.text} />
              </View>
            </View>
          </View>

          <View
            style={[
              SharedStyles.contentContainer,
              styles.stackNavBar,
              { borderTopColor: colors.dividerColor },
            ]}
          >
            <Text
              style={[
                styles.stackNavCounter,
                { color: colors.textSecondary, fontVariant: typography.fontVariant },
              ]}
            >
              {adjIndex + 1} de {stackNav.total} neste trecho
            </Text>
          </View>
        </View>

        <View style={{ flex: 1, overflow: 'hidden' }}>
          <View style={[SharedStyles.contentContainer, styles.scrollBody, { paddingBottom: 24 }]}>
            {adjHeroUri ? (
              <View
                style={[
                  styles.heroPhotoCard,
                  isWeb ? cardShadow : null,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    borderWidth,
                    borderRadius: radiusCard,
                  },
                ]}
              >
                <View style={[styles.heroImageContainer, { backgroundColor: colors.surfaceMuted }]}>
                  <Image
                    source={{ uri: adjHeroUri }}
                    style={StyleSheet.absoluteFill}
                    resizeMode="cover"
                  />
                  <View style={[styles.zoomHintPill, { backgroundColor: colors.overlay }]}>
                    <FontAwesome6 name="expand" size={11} color="#FFFFFF" />
                    <Text style={styles.loadingPhotoText}>Toque para ampliar</Text>
                  </View>
                </View>
              </View>
            ) : (
              <View
                style={[
                  styles.noPhotoCard,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                    borderWidth,
                    borderRadius: radiusCard,
                  },
                ]}
              >
                <FontAwesome6 name="camera" size={20} color={colors.textMuted} />
                <Text style={[styles.noPhotoText, { color: colors.textSecondary }]}>
                  Ocorrência de exemplo sem foto anexada. Envie uma verificação com foto abaixo!
                </Text>
              </View>
            )}

            <View
              style={[
                styles.sectionCard,
                isWeb ? cardShadow : null,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  borderWidth,
                  borderRadius: radiusCard,
                },
              ]}
            >
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <View
                  style={[
                    styles.authorBadge,
                    { backgroundColor: colors.surfaceMuted, borderRadius: radiusButton },
                  ]}
                >
                  <FontAwesome6 name={adjTypeMeta.icon} size={12} color={colors.textSecondary} />
                  <Text style={[styles.authorName, { color: colors.text }]}>
                    {adjTypeMeta.label}
                  </Text>
                </View>
                <View
                  style={[
                    styles.authorBadge,
                    { backgroundColor: adjSevBg, borderRadius: radiusButton },
                  ]}
                >
                  <FontAwesome6 name={adjSevMeta.icon} size={12} color={adjSevColor} />
                  <Text style={[styles.authorName, { color: adjSevColor }]}>
                    Gravidade {adjSevMeta.label}
                  </Text>
                </View>
              </View>

              <View style={styles.addressRow}>
                <FontAwesome6 name="location-dot" size={14} color={colors.primary} />
                <Text style={[styles.addressText, { color: colors.text }]}>
                  {adjReport.streetAddress || adjReport.streetHint || 'Localização detectada por GPS'}
                </Text>
              </View>

              <View style={[styles.metaFooter, { borderTopColor: colors.dividerColor }]}>
                <View style={styles.metaStatItem}>
                  <FontAwesome6 name="users" size={13} color={colors.primary} />
                  <Text
                    style={[
                      styles.confirmationsText,
                      { color: colors.textSecondary, fontVariant: typography.fontVariant },
                    ]}
                  >
                    {adjConfirmations === 1
                      ? '1 confirmação'
                      : `${adjConfirmations} confirmações`}
                  </Text>
                </View>

                <View style={styles.metaStatItem}>
                  <FontAwesome6 name="eye" size={13} color={colors.textSecondary} />
                  <Text
                    style={[
                      styles.confirmationsText,
                      { color: colors.textSecondary, fontVariant: typography.fontVariant },
                    ]}
                  >
                    {adjViewCount === 1
                      ? '1 visualização única'
                      : `${adjViewCount} visualizações únicas`}
                  </Text>
                </View>
              </View>
            </View>

            <View
              style={[
                styles.tabBar,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  borderWidth: 1,
                  borderRadius: radiusCard,
                },
              ]}
            >
              {[
                { id: 'summary', label: 'Resumo' },
                { id: 'comments', label: `Comentários (${adjCommentsCount})` },
                { id: 'history', label: `Histórico (${adjTimelineCount})` },
              ].map((tab) => {
                const isActive = tab.id === 'summary';
                return (
                  <View
                    key={tab.id}
                    style={[
                      styles.tabItem,
                      isActive && isWeb ? cardShadow : null,
                      {
                        backgroundColor: isActive ? colors.card : 'transparent',
                        borderRadius: Math.max(10, radiusCard - 6),
                      },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.82}
                      style={[
                        styles.tabItemText,
                        {
                          color: isActive ? colors.primary : colors.textSecondary,
                          fontWeight: isActive ? '700' : '600',
                          fontVariant: typography.fontVariant,
                        },
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </View>
                );
              })}
            </View>

            <View
              style={[
                styles.sectionCard,
                isWeb ? cardShadow : null,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  borderWidth,
                  borderRadius: radiusCard,
                },
              ]}
            >
              <View style={styles.authorRow}>
                <View
                  style={[
                    styles.authorBadge,
                    {
                      backgroundColor: adjHideAuthor ? colors.surfaceMuted : colors.accentSoft,
                      borderRadius: radiusButton,
                    },
                  ]}
                >
                  <FontAwesome6
                    name={adjHideAuthor ? 'user-secret' : 'user'}
                    size={13}
                    color={adjHideAuthor ? colors.textSecondary : colors.primary}
                  />
                  <Text
                    style={[
                      styles.authorName,
                      { color: adjHideAuthor ? colors.text : colors.primary },
                    ]}
                  >
                    {isDemo
                      ? 'Cidadão (oculto)'
                      : adjReport.isAnonymous
                        ? 'Usuário Anônimo'
                        : adjReport.authorNickname || 'Cidadão'}
                  </Text>
                  {!isDemo && adjReport.isAnonymous ? (
                    <FontAwesome6 name="shield-halved" size={12} color={colors.textMuted} />
                  ) : null}
                </View>

                <Text
                  style={[
                    styles.dateText,
                    { color: colors.textSecondary, fontVariant: typography.fontVariant },
                  ]}
                >
                  {adjReport.createdAt}
                </Text>
              </View>

              {adjReport.comment?.trim() ? (
                <Text style={[styles.authorInitialBody, { color: colors.text }]}>
                  {adjReport.comment.trim()}
                </Text>
              ) : (
                <Text style={[styles.authorInitialFallback, { color: colors.textMuted }]}>
                  Nenhuma observação adicional informada pelo autor.
                </Text>
              )}
            </View>
          </View>
        </View>
      </Animated.View>
    );
  };

  return (
    <>
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleRequestClose}
    >
      <View
        style={[
          styles.overlayRoot,
          {
            paddingHorizontal: 16,
            paddingTop: safeTopPad,
            paddingBottom: safeBottomPad,
            justifyContent: isCompactWidth ? 'flex-end' : 'center',
          },
        ]}
      >
        {/* Backdrop escuro semitransparente */}
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleRequestClose} />
        </Animated.View>

        {/* Bottom Sheet / Cartão adaptável ao conteúdo */}
        <Animated.View
          ref={sheetContainerRef}
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            if (w > 0) {
              sheetWidthRef.current = w;
              sheetLeftXRef.current = e.nativeEvent.layout.x;
              setSheetWidth(w);
            }
            const node = sheetContainerRef.current;
            if (node && typeof node.measureInWindow === 'function') {
              node.measureInWindow((mx, _my, mw) => {
                if (typeof mx === 'number') sheetLeftXRef.current = mx;
                if (typeof mw === 'number' && mw > 0) {
                  sheetWidthRef.current = mw;
                  setSheetWidth(mw);
                }
              });
            }
          }}
          style={[
            styles.sheetContainer,
            isWeb ? cardShadow : null,
            {
              backgroundColor: colors.background,
              borderColor: colors.border,
              borderWidth: 1,
              borderRadius: 24,
              height: targetSheetHeight,
              maxHeight: isWeb ? '88dvh' : availableSheetHeight,
              transform: [{ translateY: sheetTranslateY }],
            },
          ]}
        >
          <View
            ref={webSwipeHostRef}
            style={[
              styles.sheetSwipeHost,
              isWeb && stackNav && stackNav.total > 1 ? { touchAction: 'pan-y' } : null,
            ]}
          >
            <Animated.View
              {...(isWeb ? {} : edgeGesturePanResponder.panHandlers)}
              style={[
                styles.sheetSwipeContent,
                { transform: [{ translateX: cardSwipeX }] },
              ]}
            >
            <KeyboardAvoidingView
              style={styles.sheetInner}
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
            {/* Zona exclusiva de arraste no topo (alça + cabeçalho) */}
            <View
              {...sheetPanResponder.panHandlers}
              style={[
                styles.dragZone,
                {
                  backgroundColor: colors.card,
                  borderBottomColor: colors.dividerColor,
                },
              ]}
            >
              <View style={[styles.dragHandlePill, { backgroundColor: colors.border }]} />

              <View style={[SharedStyles.contentContainer, styles.header]}>
                <View
                  style={[
                    styles.statusBadge,
                    {
                      backgroundColor: statusSoft,
                      borderColor: !isFixed && hasPendingReviews ? colors.border : 'transparent',
                      borderWidth: !isFixed && hasPendingReviews ? 1 : 0,
                    },
                  ]}
                >
                  <FontAwesome6 name={statusBadgeIcon} size={13} color={statusColor} />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.statusBadgeText,
                      {
                        color:
                          !isFixed && hasPendingReviews ? colors.text : statusColor,
                      },
                    ]}
                  >
                    {statusBadgeText}
                  </Text>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Pressable
                    onPress={handleShareReport}
                    disabled={sharingReport}
                    hitSlop={8}
                    accessibilityLabel="Compartilhar relato"
                    style={[
                      styles.closeBtn,
                      { backgroundColor: colors.surfaceMuted, opacity: sharingReport ? 0.72 : 1 },
                    ]}
                  >
                    {sharingReport ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <FontAwesome6 name="share-nodes" size={15} color={colors.primary} />
                    )}
                  </Pressable>
                  <Pressable
                    onPress={handleRequestClose}
                    disabled={savingVerification}
                    hitSlop={10}
                    accessibilityLabel="Fechar detalhes"
                    style={[styles.closeBtn, { backgroundColor: colors.surfaceMuted }]}
                  >
                    <FontAwesome6 name="xmark" size={16} color={colors.text} />
                  </Pressable>
                </View>
              </View>

              {stackNav && stackNav.total > 1 ? (
                <View
                  style={[
                    SharedStyles.contentContainer,
                    styles.stackNavBar,
                    { borderTopColor: colors.dividerColor },
                  ]}
                >
                  <Text
                    style={[
                      styles.stackNavCounter,
                      { color: colors.textSecondary, fontVariant: typography.fontVariant },
                    ]}
                  >
                    {stackNav.index + 1} de {stackNav.total} neste trecho
                  </Text>
                </View>
              ) : null}
            </View>

            <ScrollView
              ref={detailScrollRef}
              style={styles.sheetScroll}
              removeClippedSubviews={false}
              overScrollMode={Platform.OS === 'android' ? 'never' : undefined}
              contentContainerStyle={[
                SharedStyles.contentContainer,
                styles.scrollBody,
                { paddingBottom: 24 },
              ]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* Miniatura imediata no cartão; foto original HD carregada somente ao ampliar */}
              {hasAnyPhoto ? (
                <Pressable
                  onPress={() =>
                    openZoomViewer({
                      thumbUri: pothole.thumbUri || null,
                      fullUri: pothole.fullUri || pothole.thumbUri || null,
                      label: pothole.status === 'fixed' ? 'Foto da Resolução' : 'Foto Original',
                    })
                  }
                  style={[
                    styles.heroPhotoCard,
                    cardShadow,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                      borderWidth,
                      borderRadius: radiusCard,
                    },
                  ]}
                >
                  <View style={[styles.heroImageContainer, { backgroundColor: colors.surfaceMuted }]}>
                    {heroPreviewUri ? (
                      <Image
                        source={{ uri: heroPreviewUri }}
                        style={StyleSheet.absoluteFill}
                        resizeMode="cover"
                      />
                    ) : null}

                    <View style={[styles.zoomHintPill, { backgroundColor: colors.overlay }]}>
                      <FontAwesome6 name="expand" size={11} color="#FFFFFF" />
                      <Text style={styles.loadingPhotoText}>Toque para ampliar</Text>
                    </View>
                  </View>
                </Pressable>
              ) : (
                <View
                  style={[
                    styles.noPhotoCard,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      borderWidth,
                      borderRadius: radiusCard,
                    },
                  ]}
                >
                  <FontAwesome6 name="camera" size={20} color={colors.textMuted} />
                  <Text style={[styles.noPhotoText, { color: colors.textSecondary }]}>
                    Ocorrência de exemplo sem foto anexada. Envie uma verificação com foto abaixo!
                  </Text>
                </View>
              )}

              {/* Metadados principais */}
              <View
                style={[
                  styles.sectionCard,
                  cardShadow,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    borderWidth,
                    borderRadius: radiusCard,
                  },
                ]}
              >
                {shareFeedback ? (
                  <View
                    style={[
                      styles.cooldownBanner,
                      {
                        backgroundColor: colors.successSoft,
                        borderColor: colors.success,
                        borderRadius: radiusInput,
                      },
                    ]}
                  >
                    <FontAwesome6 name="check" size={12} color={colors.success} />
                    <Text style={[styles.cooldownBannerText, { color: colors.success }]}>
                      {shareFeedback}
                    </Text>
                  </View>
                ) : null}

                {(() => {
                  const typeMeta = getProblemTypeMeta(pothole.problemType);
                  const sevMeta = getSeverityMeta(pothole.severity);
                  const sevColor = colors[sevMeta.colorKey] || colors.primary;
                  const sevBg =
                    sevMeta.colorKey === 'success'
                      ? colors.successSoft
                      : sevMeta.colorKey === 'danger'
                        ? colors.dangerSoft
                        : colors.accentSoft;
                  return (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      <View
                        style={[
                          styles.authorBadge,
                          { backgroundColor: colors.surfaceMuted, borderRadius: radiusButton },
                        ]}
                      >
                        <FontAwesome6 name={typeMeta.icon} size={12} color={colors.textSecondary} />
                        <Text style={[styles.authorName, { color: colors.text }]}>
                          {typeMeta.label}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.authorBadge,
                          { backgroundColor: sevBg, borderRadius: radiusButton },
                        ]}
                      >
                        <FontAwesome6 name={sevMeta.icon} size={12} color={sevColor} />
                        <Text style={[styles.authorName, { color: sevColor }]}>
                          Gravidade {sevMeta.label}
                        </Text>
                      </View>
                    </View>
                  );
                })()}

                <View style={styles.addressRow}>
                  <FontAwesome6 name="location-dot" size={14} color={colors.primary} />
                  {loadingAddress ? (
                    <Text style={[styles.addressText, { color: colors.textMuted }]}>
                      Buscando rua próxima...
                    </Text>
                  ) : (
                    <Text style={[styles.addressText, { color: colors.text }]}>
                      {resolvedAddress || pothole.streetHint || 'Localização detectada por GPS'}
                    </Text>
                  )}
                </View>

                <View style={[styles.metaFooter, { borderTopColor: colors.dividerColor }]}>
                  <View style={styles.metaStatItem}>
                    <FontAwesome6 name="users" size={13} color={colors.primary} />
                    <Text
                      style={[
                        styles.confirmationsText,
                        { color: colors.textSecondary, fontVariant: typography.fontVariant },
                      ]}
                    >
                      {(pothole.confirmations || 1) === 1
                        ? '1 confirmação'
                        : `${pothole.confirmations} confirmações`}
                    </Text>
                  </View>

                  <View style={styles.metaStatItem}>
                    <FontAwesome6 name="eye" size={13} color={colors.textSecondary} />
                    <Text
                      style={[
                        styles.confirmationsText,
                        { color: colors.textSecondary, fontVariant: typography.fontVariant },
                      ]}
                    >
                      {displayViewCount === 1
                        ? '1 visualização única'
                        : `${displayViewCount} visualizações únicas`}
                    </Text>
                  </View>
                </View>

                {isFixed ? (() => {
                  const stage = getResolvedLifecycleStage(pothole);
                  const ageDays = getResolvedAgeDays(pothole) ?? 0;
                  const mainDaysLeft = Math.max(1, Math.ceil(RESOLVED_MAIN_MAP_DAYS - ageDays));
                  const tabDaysLeft = Math.max(1, Math.ceil(RESOLVED_TAB_MAX_DAYS - ageDays));
                  let lifecycleNote = '';
                  if (stage === 'main_and_resolved') {
                    lifecycleNote = `Janela de confirmação: permanece no mapa principal por ${mainDaysLeft} ${mainDaysLeft === 1 ? 'dia' : 'dias'} (e em Resolvidos por ${tabDaysLeft} ${tabDaysLeft === 1 ? 'dia' : 'dias'}) se não for reaberto.`;
                  } else if (stage === 'resolved_only') {
                    lifecycleNote = `Oculto do mapa principal após 7 dias • Visível em Resolvidos por mais ${tabDaysLeft} ${tabDaysLeft === 1 ? 'dia' : 'dias'}.`;
                  } else {
                    lifecycleNote = 'Arquivado do mapa após 14 dias sem contestação (histórico preservado).';
                  }
                  return (
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 8,
                        marginTop: 8,
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        borderRadius: 10,
                        backgroundColor: colors.successSoft,
                      }}
                    >
                      <FontAwesome6 name="clock-rotate-left" size={12} color={colors.success} />
                      <Text
                        style={{
                          flex: 1,
                          fontSize: 12,
                          lineHeight: 16,
                          fontWeight: '600',
                          color: colors.success,
                        }}
                      >
                        {lifecycleNote}
                      </Text>
                    </View>
                  );
                })() : null}
              </View>

              {/* Barra de abas: Resumo | Comentários | Histórico */}
              <View
                style={[
                  styles.tabBar,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                    borderWidth: 1,
                    borderRadius: radiusCard,
                  },
                ]}
              >
                {[
                  { id: 'summary', label: 'Resumo' },
                  { id: 'comments', label: `Comentários (${commentsCount})` },
                  { id: 'history', label: `Histórico (${totalTimelineCount})` },
                ].map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <Pressable
                      key={tab.id}
                      onPress={() => handleSelectTab(tab.id)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: isActive }}
                      style={({ pressed }) => [
                        styles.tabItem,
                        Platform.OS === 'web' ? styles.webPointer : null,
                        isActive ? cardShadow : null,
                        {
                          backgroundColor: isActive ? colors.card : 'transparent',
                          borderRadius: Math.max(10, radiusCard - 6),
                          opacity: pressed ? 0.85 : 1,
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.82}
                        style={[
                          styles.tabItemText,
                          {
                            color: isActive ? colors.primary : colors.textSecondary,
                            fontWeight: isActive ? '700' : '600',
                            fontVariant: typography.fontVariant,
                          },
                        ]}
                      >
                        {tab.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {activeTab === 'summary' ? (
                <>
                  {/* Card de autor e relato inicial (exibido uma única vez) */}
                  <View
                    style={[
                      styles.sectionCard,
                      cardShadow,
                      {
                        backgroundColor: colors.card,
                        borderColor: colors.border,
                        borderWidth,
                        borderRadius: radiusCard,
                      },
                    ]}
                  >
                    <View style={styles.authorRow}>
                      <View
                        style={[
                          styles.authorBadge,
                          {
                            backgroundColor:
                              isDemo || pothole.isAnonymous ? colors.surfaceMuted : colors.accentSoft,
                            borderRadius: radiusButton,
                          },
                        ]}
                      >
                        <FontAwesome6
                          name={isDemo || pothole.isAnonymous ? 'user-secret' : 'user'}
                          size={13}
                          color={
                            isDemo || pothole.isAnonymous ? colors.textSecondary : colors.primary
                          }
                        />
                        <Text
                          style={[
                            styles.authorName,
                            { color: isDemo || pothole.isAnonymous ? colors.text : colors.primary },
                          ]}
                        >
                          {isDemo
                            ? 'Cidadão (oculto)'
                            : pothole.isAnonymous
                              ? 'Usuário Anônimo'
                              : pothole.authorNickname}
                        </Text>
                        {!isDemo && pothole.isAnonymous ? (
                          <FontAwesome6 name="shield-halved" size={12} color={colors.textMuted} />
                        ) : null}
                      </View>

                      <Text
                        style={[
                          styles.dateText,
                          { color: colors.textSecondary, fontVariant: typography.fontVariant },
                        ]}
                      >
                        {pothole.createdAt}
                      </Text>
                    </View>

                    {effectiveIsAdmin && pothole.isAnonymous ? (
                      <View
                        style={[
                          styles.adminAuthorBadge,
                          {
                            backgroundColor: colors.adminCardBg,
                            borderColor: colors.adminCardBorder,
                          },
                        ]}
                      >
                        <FontAwesome6 name="user-shield" size={12} color={colors.adminCardTitle} />
                        <Text style={[styles.adminAuthorBadgeText, { color: colors.adminCardTitle }]}>
                          {formatAdminRealAuthorLabel(
                            adminIdentities[pothole.authorUserId],
                            pothole.authorUserId
                          )}
                        </Text>
                      </View>
                    ) : null}

                    {pothole.comment?.trim() ? (
                      <Text style={[styles.authorInitialBody, { color: colors.text }]}>
                        {pothole.comment.trim()}
                      </Text>
                    ) : (
                      <Text style={[styles.authorInitialFallback, { color: colors.textMuted }]}>
                        Nenhuma observação adicional informada pelo autor.
                      </Text>
                    )}
                  </View>

              {/* Cartão de avaliação pelo autor original quando alguém marca como Tampado */}
              {authorReviewFeedback ? (
                <View
                  style={[
                    styles.sectionCard,
                    cardShadow,
                    {
                      backgroundColor: colors.successSoft,
                      borderColor: colors.success,
                      borderWidth: 1,
                      borderRadius: radiusCard,
                    },
                  ]}
                >
                  <View style={styles.timelineHeaderRow}>
                    <FontAwesome6 name="circle-check" size={16} color={colors.success} />
                    <Text style={[styles.sectionTitle, { color: colors.success }]}>
                      Avaliação Registrada
                    </Text>
                  </View>
                  <Text style={[styles.helperText, { color: colors.text }]}>
                    {authorReviewFeedback}
                  </Text>
                </View>
              ) : null}

              {/* Fluxo de Verificação Comunitária / Avaliação Exclusiva do Autor */}
              {session?.isDemo ? (
                <View
                  style={[
                    styles.sectionCard,
                    cardShadow,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      borderWidth,
                      borderRadius: radiusCard,
                    },
                  ]}
                >
                  <View style={styles.anonSwitchRow}>
                    <FontAwesome6 name="lock" size={16} color={colors.primary} />
                    <View style={styles.flexOne}>
                      <Text style={[styles.sectionTitle, { color: colors.text }]}>
                        Modo Demonstração (Somente Leitura)
                      </Text>
                      <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                        Faça login ou crie uma conta gratuita para confirmar status ou enviar fotos.
                      </Text>
                    </View>
                  </View>
                </View>
              ) : isAuthorOrAdminWithPendingReviews ? (
                <View
                  style={[
                    styles.sectionCard,
                    cardShadow,
                    {
                      backgroundColor: colors.accentSoft,
                      borderColor: colors.primary,
                      borderWidth: 1.5,
                      borderRadius: radiusCard,
                    },
                  ]}
                >
                  <View style={styles.timelineHeaderRow}>
                    <FontAwesome6 name="bell" size={15} color={colors.primary} />
                    <Text style={[styles.sectionTitle, { color: colors.text }]}>
                      Avaliar Correções Informadas ({effectivePendingReviews.length})
                    </Text>
                  </View>
                  <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                    Cidadãos informaram que este problema na via foi resolvido. Analise cada envio
                    abaixo e escolha qual comprovação aprovar ou rejeitar:
                  </Text>
                  {authorReviewError ? (
                    <Text style={[styles.errorText, { color: colors.danger }]}>
                      {authorReviewError}
                    </Text>
                  ) : null}

                  <View style={styles.pendingReviewsList}>
                    {effectivePendingReviews.map((reviewItem, rIdx) => {
                      const reviewThumb = reviewItem.thumb_url || reviewItem.full_url;
                      const isThisBusy =
                        submittingAuthorReview && submittingReviewId === reviewItem.id;
                      const authorLabel = isDemo
                        ? 'Cidadão (oculto)'
                        : reviewItem.is_anonymous
                          ? 'Usuário Anônimo'
                          : reviewItem.author_nickname || 'Cidadão colaborador';
                      const reviewNoteText = reviewItem.note || reviewItem.comment || '';

                      return (
                        <View
                          key={reviewItem.id || `pending-${rIdx}`}
                          style={[
                            styles.pendingReviewItemCard,
                            {
                              backgroundColor: colors.card,
                              borderColor: colors.border,
                              borderWidth: 1,
                              borderRadius: radiusInput,
                            },
                          ]}
                        >
                          <View style={styles.pendingReviewItemRow}>
                            {reviewThumb ? (
                              <Pressable
                                onPress={() =>
                                  openZoomViewer({
                                    thumbUri: reviewItem.thumb_url || null,
                                    fullUri: reviewItem.full_url || reviewItem.thumb_url || null,
                                    label: 'Foto da Resolução',
                                  })
                                }
                                style={[
                                  styles.pendingReviewThumbWrap,
                                  { borderColor: colors.border, borderRadius: radiusInput },
                                ]}
                              >
                                <Image
                                  source={{ uri: reviewThumb }}
                                  style={styles.timelineThumbImg}
                                  resizeMode="cover"
                                />
                              </Pressable>
                            ) : (
                              <View
                                style={[
                                  styles.timelineIconBadge,
                                  {
                                    backgroundColor: colors.warningSoft,
                                    borderColor: colors.warning,
                                    borderRadius: radiusInput,
                                  },
                                ]}
                              >
                                <FontAwesome6 name="camera" size={16} color={colors.warning} />
                              </View>
                            )}

                            <View style={styles.flexOne}>
                              <View style={styles.timelineAuthorRow}>
                                <FontAwesome6
                                  name={reviewItem.is_anonymous ? 'user-secret' : 'user'}
                                  size={11}
                                  color={colors.primary}
                                />
                                <Text style={[styles.timelineAuthor, { color: colors.text }]}>
                                  {authorLabel}
                                </Text>
                              </View>
                              {reviewItem.createdAtFormatted ? (
                                <Text
                                  style={[
                                    styles.timelineDate,
                                    { color: colors.textMuted, fontVariant: typography.fontVariant },
                                  ]}
                                >
                                  {reviewItem.createdAtFormatted}
                                </Text>
                              ) : null}
                              {reviewNoteText ? (
                                <Text
                                  style={[styles.timelineNote, { color: colors.textSecondary }]}
                                >
                                  {reviewNoteText}
                                </Text>
                              ) : null}
                            </View>
                          </View>

                          <View style={styles.actionRow}>
                            <SaveButton
                              compact
                              label={effectiveIsAdmin ? 'Aprovar' : 'Aprovar esta Correção'}
                              icon="circle-check"
                              loading={isThisBusy}
                              disabled={submittingAuthorReview || savingVerification}
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              onPress={() => handleRepairAuthorReview(true, reviewItem)}
                              style={[styles.flexOne, styles.moderationBtn]}
                            />
                            <DangerButton
                              compact
                              label={effectiveIsAdmin ? 'Recusar' : 'Rejeitar / Ainda está em Aberto'}
                              icon="rotate-left"
                              loading={isThisBusy}
                              disabled={submittingAuthorReview || savingVerification}
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              onPress={() => handleRepairAuthorReview(false, reviewItem)}
                              style={[styles.flexOne, styles.moderationBtn]}
                            />
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </View>
              ) : userAlreadySubmittedPendingReview ? (
                <View
                  style={[
                    styles.sectionCard,
                    cardShadow,
                    {
                      backgroundColor: isDark ? 'rgba(245, 158, 11, 0.14)' : '#FEF3C7',
                      borderColor: '#F59E0B',
                      borderWidth: 1,
                      borderRadius: radiusCard,
                    },
                  ]}
                >
                  <View style={styles.timelineHeaderRow}>
                    <FontAwesome6
                      name="clock"
                      size={16}
                      color={isDark ? '#FDE68A' : '#92400E'}
                    />
                    <Text
                      style={[
                        styles.sectionTitle,
                        { color: isDark ? '#FDE68A' : '#92400E' },
                      ]}
                    >
                      Revisão já enviada
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.helperText,
                      { color: isDark ? '#FEF3C7' : '#78350F' },
                    ]}
                  >
                    Você já informou que este problema na via foi resolvido. Aguardando avaliação do
                    autor original do relato.
                  </Text>
                </View>
              ) : pendingVerificationDraft ? (
                <View
                  style={[
                    styles.sectionCard,
                    cardShadow,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.primary,
                      borderWidth: 1.5,
                      borderRadius: radiusCard,
                    },
                  ]}
                >
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    Confirmar Atualização da Via
                  </Text>

                  <View style={styles.draftRow}>
                    <Image
                      source={{ uri: pendingVerificationDraft.media.thumbUri }}
                      style={[
                        styles.draftThumb,
                        { borderColor: colors.border, borderRadius: radiusInput },
                      ]}
                      resizeMode="cover"
                    />
                    <View style={styles.draftInfo}>
                      <View
                        style={[
                          styles.statusBadge,
                          {
                            alignSelf: 'flex-start',
                            backgroundColor:
                              pendingVerificationDraft.nextStatus === 'fixed'
                                ? colors.successSoft
                                : colors.dangerSoft,
                          },
                        ]}
                      >
                        <FontAwesome6
                          name={
                            pendingVerificationDraft.nextStatus === 'fixed'
                              ? 'circle-check'
                              : 'triangle-exclamation'
                          }
                          size={12}
                          color={
                            pendingVerificationDraft.nextStatus === 'fixed'
                              ? colors.success
                              : colors.danger
                          }
                        />
                        <Text
                          style={[
                            styles.statusBadgeText,
                            {
                              color:
                                pendingVerificationDraft.nextStatus === 'fixed'
                                  ? colors.success
                                  : colors.danger,
                            },
                          ]}
                        >
                          {pendingVerificationDraft.nextStatus === 'fixed'
                            ? 'Já foi Resolvido'
                            : 'Continua em Aberto'}
                        </Text>
                      </View>
                      <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                        Nova foto comprobatória pronta (miniatura + HD).
                      </Text>
                    </View>
                  </View>

                  <TextInput
                    value={note}
                    onChangeText={setNote}
                    placeholder="Observação opcional (ex.: problema agravando / reparo concluído)"
                    placeholderTextColor={colors.textMuted}
                    multiline
                    maxLength={200}
                    textAlignVertical="top"
                    style={[
                      styles.noteInput,
                      {
                        backgroundColor: colors.inputBackground,
                        borderColor: colors.border,
                        borderWidth,
                        borderRadius: radiusInput,
                        color: colors.text,
                      },
                    ]}
                  />

                  <View style={styles.anonSwitchRow}>
                    <FontAwesome6 name="user-secret" size={15} color={colors.primary} />
                    <View style={styles.flexOne}>
                      <Text style={[styles.switchLabel, { color: colors.text }]}>
                        Publicar atualização de forma anônima
                      </Text>
                      <Text style={[styles.switchHint, { color: colors.textSecondary }]}>
                        Seu apelido ficará oculto para o público ('Usuário Anônimo'), mas
                        administradores podem visualizar sua identidade para moderação.
                      </Text>
                    </View>
                    <Switch
                      value={isAnonymous}
                      onValueChange={(nextVal) => {
                        if (nextVal && !isAnonymous) {
                          triggerAnonToast();
                        } else if (!nextVal) {
                          setAnonToastMsg('');
                        }
                        setIsAnonymous(nextVal);
                      }}
                      trackColor={{ false: colors.border, true: colors.primary }}
                      thumbColor="#FFFFFF"
                    />
                  </View>

                  {isAnonymous ? (
                    <View
                      style={[
                        styles.infoCallout,
                        {
                          backgroundColor: colors.infoBannerBg,
                          borderColor: colors.infoBannerBorder,
                          borderRadius: radiusInput,
                        },
                      ]}
                    >
                      <FontAwesome6 name="circle-info" size={14} color={colors.primary} />
                      <Text style={[styles.infoCalloutText, { color: colors.infoBannerText }]}>
                        Aviso de transparência: sua identidade continua visível apenas para
                        administradores do sistema para prevenção de abusos e moderação.
                      </Text>
                    </View>
                  ) : null}

                  {anonToastMsg ? (
                    <View style={[styles.toastPill, { backgroundColor: colors.text }]}>
                      <FontAwesome6 name="circle-info" size={12} color={colors.background} />
                      <Text style={[styles.toastPillText, { color: colors.background }]}>
                        {anonToastMsg}
                      </Text>
                    </View>
                  ) : null}

                  {verificationError ? (
                    <Text style={[styles.errorText, { color: colors.danger }]}>
                      {verificationError}
                    </Text>
                  ) : null}

                  {savingVerification ? (
                    <View style={styles.uploadProgressBox}>
                      <View style={styles.uploadProgressHeader}>
                        <Text style={[styles.uploadProgressText, { color: colors.textSecondary }]}>
                          Enviando fotos...
                        </Text>
                        <Text
                          style={[
                            styles.uploadProgressText,
                            {
                              color: colors.primary,
                              fontWeight: '700',
                              fontVariant: typography.fontVariant,
                            },
                          ]}
                        >
                          {Math.round(verificationUploadProgress)}%
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.uploadProgressTrack,
                          { backgroundColor: colors.surfaceMuted },
                        ]}
                      >
                        <View
                          style={[
                            styles.uploadProgressFill,
                            {
                              backgroundColor: colors.primary,
                              width: `${Math.min(100, Math.max(5, verificationUploadProgress))}%`,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  ) : null}

                  <View style={styles.actionRow}>
                    <CancelButton
                      label="Cancelar"
                      onPress={handleCancelDraft}
                      disabled={savingVerification}
                      style={styles.flexOne}
                    />
                    <SaveButton
                      label={savingVerification ? 'Enviando...' : 'Confirmar'}
                      status={verificationSaveStatus}
                      successLabel="Enviado!"
                      icon="check"
                      onPress={handleConfirmVerification}
                      loading={savingVerification}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={styles.flexOne}
                    />
                  </View>
                </View>
              ) : effectiveIsAdmin ? null : (
                <View
                  style={[
                    styles.updateAccordionCard,
                    cardShadow,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                      borderWidth,
                      borderRadius: radiusCard,
                    },
                  ]}
                >
                  <View style={styles.updateAccordionHeader}>
                    <View
                      style={[
                        styles.updateAccordionIcon,
                        { backgroundColor: colors.accentSoft },
                      ]}
                    >
                      <FontAwesome6 name="camera" size={18} color={colors.primary} />
                    </View>
                    <View style={styles.updateAccordionTitleWrap}>
                      <Text style={[styles.sectionTitle, { color: colors.text }]}>
                        Atualizar Situação da Via
                      </Text>
                      <Text
                        numberOfLines={2}
                        style={[styles.updateAccordionSubtitle, { color: colors.textSecondary }]}
                      >
                        {verificationCooldown.isLimited
                          ? `Nova verificação liberada em ${verificationCooldown.remainingHours}h`
                          : 'Confirme se o problema continua ou já foi resolvido'}
                      </Text>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.updateAccordionBody,
                      { borderTopColor: colors.dividerColor },
                    ]}
                  >
                      {verificationCooldown.isLimited ? (
                        <View
                          style={[
                            styles.cooldownNoticeBox,
                            {
                              backgroundColor: amberBg,
                              borderColor: amberBorder,
                              borderRadius: radiusInput,
                            },
                          ]}
                        >
                          <FontAwesome6 name="clock" size={14} color={amberAccent} />
                          <Text style={[styles.cooldownNoticeText, { color: amberText }]}>
                            {`Você já atualizou este relato nas últimas 24h. Nova verificação liberada em ${verificationCooldown.remainingHours}h.`}
                          </Text>
                        </View>
                      ) : (
                        <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                          Passou por este local agora? Tire uma foto rápida para confirmar se o
                          problema na via continua em aberto ou já foi resolvido.
                        </Text>
                      )}

                      <View style={styles.updateButtonsColumn}>
                        {!isFixed ? (
                          <SecondaryButton
                            label={
                              quickConfirming
                                ? 'Confirmando...'
                                : 'Confirmar em 1 toque (Ainda está lá)'
                            }
                            icon="hand-point-up"
                            loading={quickConfirming}
                            disabled={quickConfirming || verificationCooldown.isLimited}
                            onPress={handleQuickConfirmStillOpen}
                          />
                        ) : null}
                        <DangerButton
                          label="Continua em Aberto (com foto)"
                          icon="triangle-exclamation"
                          disabled={verificationCooldown.isLimited}
                          onPress={() => {
                            if (!verificationCooldown.isLimited) {
                              onStartVerification(pothole, 'open');
                            }
                          }}
                        />
                        <SaveButton
                          label="Já foi Resolvido"
                          icon="circle-check"
                          disabled={verificationCooldown.isLimited}
                          onPress={() => {
                            if (!verificationCooldown.isLimited) {
                              onStartVerification(pothole, 'fixed');
                            }
                          }}
                        />
                      </View>

                      {quickConfirmMsg ? (
                        <Text style={[styles.helperText, { color: colors.primary, fontWeight: '700' }]}>
                          {quickConfirmMsg}
                        </Text>
                      ) : null}

                      <View
                        style={[
                          styles.updateScopeHintBox,
                          {
                            backgroundColor: colors.surfaceMuted,
                            borderColor: colors.border,
                            borderRadius: radiusInput,
                          },
                        ]}
                      >
                        <FontAwesome6 name="circle-info" size={12} color={colors.textMuted} />
                        <Text
                          style={[styles.updateScopeHintText, { color: colors.textSecondary }]}
                        >
                          Use esta opção apenas para atualizar este mesmo problema na via. Para
                          outro local, toque em + na tela do mapa.
                        </Text>
                      </View>
                    </View>
                </View>
              )}
                </>
              ) : null}

              {/* Aba Comentários da comunidade */}
              {activeTab === 'comments' ? (
              <View
                style={[
                  styles.updateAccordionCard,
                  cardShadow,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    borderWidth,
                    borderRadius: radiusCard,
                  },
                ]}
              >
                <View style={styles.updateAccordionHeader}>
                  <View
                    style={[
                      styles.updateAccordionIcon,
                      { backgroundColor: colors.accentSoft },
                    ]}
                  >
                    <FontAwesome6 name="comment-dots" size={18} color={colors.primary} />
                  </View>
                  <View style={styles.updateAccordionTitleWrap}>
                    <Text style={[styles.sectionTitle, { color: colors.text }]}>
                      Comentários ({commentsCount})
                    </Text>
                    <Text
                      numberOfLines={2}
                      style={[styles.updateAccordionSubtitle, { color: colors.textSecondary }]}
                    >
                      Conversa da comunidade sobre este local
                    </Text>
                  </View>
                </View>

                  <View
                    style={[
                      styles.updateAccordionBody,
                      { borderTopColor: colors.dividerColor },
                    ]}
                  >
                    {loadingComments && comments.length === 0 ? (
                      <View style={styles.commentsLoadingRow}>
                        <ActivityIndicator size="small" color={colors.primary} />
                        <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                          Carregando comentários...
                        </Text>
                      </View>
                    ) : comments.length === 0 ? (
                      <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                        Nenhum comentário ainda. Seja o primeiro a comentar!
                      </Text>
                    ) : (
                      <View style={styles.commentsList}>
                        {threadedComments.map(({ top: commentItem, replies }) => {
                          const renderCommentBubble = (item, topParentId, isReply = false) => {
                            const canDelete =
                              !isDemo &&
                              ((Boolean(session?.userId) && item.userId === session.userId) ||
                                effectiveIsAdmin);

                            return (
                              <View
                                key={item.id}
                                style={[
                                  styles.commentCardItem,
                                  isReply ? styles.commentReplyCardItem : null,
                                  {
                                    backgroundColor: colors.surfaceMuted,
                                    borderColor: colors.border,
                                    borderRadius: radiusInput,
                                  },
                                ]}
                              >
                                <View style={styles.commentCardHeader}>
                                  <View style={styles.commentAuthorWrap}>
                                    <FontAwesome6
                                      name={isDemo ? 'user-secret' : 'user'}
                                      size={12}
                                      color={colors.primary}
                                    />
                                    <Text
                                      numberOfLines={1}
                                      style={[styles.commentAuthorName, { color: colors.text }]}
                                    >
                                      {item.authorNickname}
                                    </Text>
                                  </View>
                                  <View style={styles.commentHeaderRight}>
                                    <Text
                                      style={[
                                        styles.commentDateText,
                                        {
                                          color: colors.textMuted,
                                          fontVariant: typography.fontVariant,
                                        },
                                      ]}
                                    >
                                      {item.createdAt}
                                    </Text>
                                    {canDelete ? (
                                      <Pressable
                                        onPress={() => handleDeleteComment(item)}
                                        hitSlop={10}
                                        accessibilityLabel="Excluir comentário"
                                        style={[
                                          styles.commentDeleteBtn,
                                          Platform.OS === 'web' ? styles.webPointer : null,
                                        ]}
                                      >
                                        <FontAwesome6
                                          name="trash-can"
                                          size={13}
                                          color={colors.danger}
                                        />
                                      </Pressable>
                                    ) : null}
                                  </View>
                                </View>

                                <Text style={[styles.commentBodyText, { color: colors.text }]}>
                                  {isReply && item.replyToNickname ? (
                                    <Text
                                      style={[styles.commentMentionText, { color: colors.primary }]}
                                    >
                                      @{item.replyToNickname}{' '}
                                    </Text>
                                  ) : null}
                                  {item.content}
                                </Text>

                                {!isDemo ? (
                                  <View style={styles.commentActionsRow}>
                                    <Pressable
                                      onPress={() => handleStartReply(topParentId, item)}
                                      hitSlop={10}
                                      accessibilityRole="button"
                                      accessibilityLabel={`Responder a ${item.authorNickname}`}
                                      style={({ pressed, hovered }) => [
                                        styles.commentReplyBtn,
                                        Platform.OS === 'web' ? styles.webPointer : null,
                                        {
                                          opacity: pressed ? 0.72 : hovered ? 0.86 : 1,
                                        },
                                      ]}
                                    >
                                      <FontAwesome6 name="reply" size={11} color={colors.primary} />
                                      <Text
                                        style={[
                                          styles.commentReplyBtnText,
                                          { color: colors.primary },
                                        ]}
                                      >
                                        Responder
                                      </Text>
                                    </Pressable>
                                  </View>
                                ) : null}
                              </View>
                            );
                          };

                          return (
                            <View key={commentItem.id} style={styles.commentThreadGroup}>
                              {renderCommentBubble(commentItem, commentItem.id, false)}

                              {replies.length > 0 ? (
                                <View
                                  style={[
                                    styles.commentRepliesContainer,
                                    { borderLeftColor: isDark ? '#475569' : '#CBD5E1' },
                                  ]}
                                >
                                  {replies.map((replyItem) =>
                                    renderCommentBubble(replyItem, commentItem.id, true)
                                  )}
                                </View>
                              ) : null}
                            </View>
                          );
                        })}
                      </View>
                    )}

                    {commentError ? (
                      <Text style={[styles.errorText, { color: colors.danger }]}>
                        {commentError}
                      </Text>
                    ) : null}

                    {isDemo ? (
                      <View
                        style={[
                          styles.updateScopeHintBox,
                          {
                            backgroundColor: colors.surfaceMuted,
                            borderColor: colors.border,
                            borderRadius: radiusInput,
                          },
                        ]}
                      >
                        <FontAwesome6 name="lock" size={13} color={colors.primary} />
                        <Text
                          style={[styles.updateScopeHintText, { color: colors.textSecondary }]}
                        >
                          Modo Demonstração: faça login ou crie uma conta para publicar comentários.
                        </Text>
                      </View>
                    ) : (
                      <View style={styles.commentComposerWrap}>
                        {replyingTo ? (
                          <View
                            style={[
                              styles.replyingBanner,
                              {
                                backgroundColor: colors.accentSoft,
                                borderColor: colors.primary,
                                borderRadius: radiusInput,
                              },
                            ]}
                          >
                            <View style={styles.replyingBannerLeft}>
                              <FontAwesome6 name="reply" size={12} color={colors.primary} />
                              <Text
                                numberOfLines={1}
                                style={[styles.replyingBannerText, { color: colors.primary }]}
                              >
                                Respondendo a @{replyingTo.replyToNickname}
                              </Text>
                            </View>
                            <Pressable
                              onPress={() => setReplyingTo(null)}
                              hitSlop={8}
                              accessibilityRole="button"
                              accessibilityLabel="Cancelar resposta"
                              style={[
                                styles.replyingCancelBtn,
                                Platform.OS === 'web' ? styles.webPointer : null,
                              ]}
                            >
                              <FontAwesome6 name="xmark" size={13} color={colors.primary} />
                            </Pressable>
                          </View>
                        ) : null}

                        <TextInput
                          ref={commentInputRef}
                          value={commentDraft}
                          onChangeText={(text) => {
                            if (commentError) setCommentError('');
                            setCommentDraft(text);
                          }}
                          placeholder={
                            replyingTo
                              ? `Escreva uma resposta para @${replyingTo.replyToNickname}...`
                              : 'Escreva um comentário sobre esta ocorrência...'
                          }
                          placeholderTextColor={colors.textMuted}
                          multiline
                          maxLength={500}
                          textAlignVertical="top"
                          editable={!submittingComment}
                          style={[
                            styles.commentInput,
                            {
                              backgroundColor: colors.inputBackground,
                              borderColor: colors.border,
                              borderWidth,
                              borderRadius: radiusInput,
                              color: colors.text,
                            },
                          ]}
                        />
                        <View style={styles.commentComposerFooter}>
                          <Text
                            style={[
                              styles.commentCounterText,
                              {
                                color: colors.textMuted,
                                fontVariant: typography.fontVariant,
                              },
                            ]}
                          >
                            {commentDraft.trim().length}/500
                          </Text>
                          <PrimaryButton
                            label={submittingComment ? 'Enviando...' : 'Enviar'}
                            icon="paper-plane"
                            loading={submittingComment}
                            disabled={!commentDraft.trim() || submittingComment}
                            onPress={handleSubmitComment}
                          />
                        </View>
                      </View>
                    )}
                  </View>
              </View>
              ) : null}

              {/* Barra administrativa restrita (visível apenas quando effectiveIsAdmin === true na aba Resumo) */}
              {activeTab === 'summary' && canModerateCloud ? (
                <View
                  style={[
                    styles.adminBar,
                    {
                      backgroundColor: colors.dangerSoft,
                      borderColor: colors.danger,
                      borderWidth: 1,
                      borderRadius: radiusCard,
                    },
                  ]}
                >
                  <View style={styles.adminBarHeader}>
                    <FontAwesome6 name="gavel" size={14} color={colors.danger} />
                    <Text style={[styles.adminBarTitle, { color: colors.dangerText }]}>
                      Moderação Administrativa
                    </Text>
                  </View>
                  <View style={styles.actionRow}>
                    <SaveButton
                      compact
                      label="Aprovar"
                      icon="circle-check"
                      onPress={() => handleAdminDirectModeration(true)}
                      loading={adminBusy}
                      disabled={adminBusy || submittingAuthorReview}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={[styles.flexOne, styles.moderationBtn]}
                    />
                    <SecondaryButton
                      compact
                      label="Recusar"
                      icon="rotate-left"
                      onPress={() => handleAdminDirectModeration(false)}
                      loading={adminBusy}
                      disabled={adminBusy || submittingAuthorReview}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={[styles.flexOne, styles.moderationBtn]}
                    />
                  </View>
                  <DangerButton
                    compact
                    label={adminBusy ? 'Excluindo...' : 'Excluir Registro e Fotos (Admin)'}
                    icon="trash-can"
                    onPress={handleAdminDeletePotholePress}
                    loading={adminBusy}
                    disabled={adminBusy || submittingAuthorReview}
                  />
                </View>
              ) : null}

              {/* Linha do tempo cronológica de verificações */}
              {activeTab === 'history' ? (
              <View
                style={[
                  styles.sectionCard,
                  cardShadow,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    borderWidth,
                    borderRadius: radiusCard,
                  },
                ]}
              >
                <View style={styles.timelineHeaderRow}>
                  <FontAwesome6 name="clock-rotate-left" size={14} color={colors.primary} />
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    Histórico de Verificações ({totalTimelineCount})
                  </Text>
                </View>

                <View style={styles.timelineList}>
                  {nonInitialVerifications.map((entry, idx) => {
                      const entryThumb = entry.thumbUri || entry.fullUri;
                      const entryFixed = entry.status === 'fixed';
                      const isAuthorApproval = Boolean(
                        (!entryThumb &&
                          entry.authorUserId &&
                          entry.authorUserId === pothole.authorUserId) ||
                          (isFixed &&
                            (!pothole.authorUserId || entry.authorUserId === pothole.authorUserId))
                      );
                      const isCitizenReviewRequest =
                        entryFixed &&
                        !isAuthorApproval &&
                        (pendingUpdateIdSet.has(entry.id) ||
                          !isFixed ||
                          Boolean(
                            pothole.authorUserId && entry.authorUserId !== pothole.authorUserId
                          ));

                      const entryAccentColor = isCitizenReviewRequest
                        ? amberAccent
                        : entryFixed
                          ? colors.success
                          : colors.danger;
                      const entryColor = isCitizenReviewRequest
                        ? amberText
                        : entryFixed
                          ? colors.success
                          : colors.danger;
                      const entrySoft = isCitizenReviewRequest
                        ? amberBg
                        : entryFixed
                          ? colors.successSoft
                          : colors.dangerSoft;
                      const entryIcon = isCitizenReviewRequest
                        ? 'clock'
                        : entryFixed
                          ? 'circle-check'
                          : 'triangle-exclamation';
                      const entryBadgeLabel = isCitizenReviewRequest
                        ? 'Revisão solicitada'
                        : entryFixed
                          ? !entryThumb
                            ? 'Correção aprovada'
                            : 'Já foi Resolvido'
                          : entry.statusLabel;

                      return (
                        <View
                          key={entry.id || idx}
                          style={[styles.timelineItem, { borderLeftColor: entryAccentColor }]}
                        >
                          <View style={styles.timelineItemTop}>
                            <View
                              style={[
                                styles.miniBadge,
                                {
                                  backgroundColor: entrySoft,
                                  borderColor: isCitizenReviewRequest ? amberBorder : 'transparent',
                                  borderWidth: isCitizenReviewRequest ? 1 : 0,
                                },
                              ]}
                            >
                              <FontAwesome6
                                name={entryIcon}
                                size={10}
                                color={entryColor}
                              />
                              <Text style={[styles.miniBadgeText, { color: entryColor }]}>
                                {entryBadgeLabel}
                              </Text>
                            </View>
                            <Text
                              style={[
                                styles.timelineDate,
                                { color: colors.textMuted, fontVariant: typography.fontVariant },
                              ]}
                            >
                              {entry.createdAt}
                            </Text>
                          </View>

                          <View style={styles.timelineContentRow}>
                            <View style={styles.flexOne}>
                              <View style={styles.timelineAuthorRow}>
                                <FontAwesome6
                                  name={isDemo || entry.isAnonymous ? 'user-secret' : 'user'}
                                  size={11}
                                  color={colors.textSecondary}
                                />
                                <Text style={[styles.timelineAuthor, { color: colors.text }]}>
                                  {isDemo
                                    ? 'Cidadão (oculto)'
                                    : entry.isAnonymous
                                      ? 'Usuário Anônimo'
                                      : entry.authorNickname}
                                </Text>
                              </View>
                              {effectiveIsAdmin && entry.isAnonymous ? (
                                <View
                                  style={[
                                    styles.adminAuthorBadge,
                                    {
                                      backgroundColor: colors.adminCardBg,
                                      borderColor: colors.adminCardBorder,
                                    },
                                  ]}
                                >
                                  <FontAwesome6
                                    name="user-shield"
                                    size={11}
                                    color={colors.adminCardTitle}
                                  />
                                  <Text
                                    style={[
                                      styles.adminAuthorBadgeText,
                                      { color: colors.adminCardTitle },
                                    ]}
                                  >
                                    {formatAdminRealAuthorLabel(
                                      adminIdentities[entry.authorUserId],
                                      entry.authorUserId
                                    )}
                                  </Text>
                                </View>
                              ) : null}
                              {entry.note ? (
                                <Text style={[styles.timelineNote, { color: colors.textSecondary }]}>
                                  {entry.note}
                                </Text>
                              ) : null}
                            </View>

                            {entryThumb ? (
                              <Pressable
                                onPress={() =>
                                  openZoomViewer({
                                    thumbUri: entry.thumbUri || null,
                                    fullUri: entry.fullUri || entry.thumbUri || null,
                                    label:
                                      entry.status === 'fixed'
                                        ? 'Foto da Resolução'
                                        : 'Foto Original',
                                  })
                                }
                                style={[
                                  styles.timelineThumbWrap,
                                  { borderColor: colors.border, borderRadius: radiusInput },
                                ]}
                              >
                                <Image
                                  source={{ uri: entryThumb }}
                                  style={styles.timelineThumbImg}
                                  resizeMode="cover"
                                />
                              </Pressable>
                            ) : (
                              <View
                                style={[
                                  styles.timelineIconBadge,
                                  {
                                    backgroundColor: entrySoft,
                                    borderColor: entryColor,
                                    borderRadius: radiusInput,
                                  },
                                ]}
                              >
                                <FontAwesome6
                                  name={entryFixed ? 'circle-check' : 'rotate-left'}
                                  size={16}
                                  color={entryColor}
                                />
                              </View>
                            )}

                            {canModerateCloud && entry.id ? (
                              <Pressable
                                onPress={() => handleAdminDeleteUpdatePress(entry)}
                                disabled={adminBusy}
                                hitSlop={8}
                                accessibilityLabel="Apagar comentário/atualização"
                                style={[
                                  styles.adminDeleteEntryBtn,
                                  { backgroundColor: colors.dangerSoft },
                                ]}
                              >
                                <FontAwesome6 name="trash-can" size={13} color={colors.danger} />
                              </Pressable>
                            ) : null}
                          </View>
                        </View>
                      );
                    })}

                  {/* Entrada canônica do Registro Inicial preservando a foto original do relato */}
                  <View
                    key="initial-report"
                    style={[styles.timelineItem, { borderLeftColor: colors.primary }]}
                  >
                    <View style={styles.timelineItemTop}>
                      <View
                        style={[
                          styles.miniBadge,
                          {
                            backgroundColor: colors.accentSoft,
                            borderColor: colors.primary,
                            borderWidth: 1,
                          },
                        ]}
                      >
                        <FontAwesome6 name="flag" size={10} color={colors.primary} />
                        <Text style={[styles.miniBadgeText, { color: colors.primary }]}>
                          Registro inicial
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.timelineDate,
                          { color: colors.textMuted, fontVariant: typography.fontVariant },
                        ]}
                      >
                        {pothole.createdAt}
                      </Text>
                    </View>

                    <View style={styles.timelineContentRow}>
                      <View style={styles.flexOne}>
                        <View style={styles.timelineAuthorRow}>
                          <FontAwesome6
                            name={isDemo || pothole.isAnonymous ? 'user-secret' : 'user'}
                            size={11}
                            color={colors.textSecondary}
                          />
                          <Text style={[styles.timelineAuthor, { color: colors.text }]}>
                            {isDemo
                              ? 'Cidadão (oculto)'
                              : pothole.isAnonymous
                                ? 'Usuário Anônimo'
                                : pothole.authorNickname}
                          </Text>
                        </View>
                        {effectiveIsAdmin && pothole.isAnonymous ? (
                          <View
                            style={[
                              styles.adminAuthorBadge,
                              {
                                backgroundColor: colors.adminCardBg,
                                borderColor: colors.adminCardBorder,
                              },
                            ]}
                          >
                            <FontAwesome6
                              name="user-shield"
                              size={11}
                              color={colors.adminCardTitle}
                            />
                            <Text
                              style={[
                                styles.adminAuthorBadgeText,
                                { color: colors.adminCardTitle },
                              ]}
                            >
                              {formatAdminRealAuthorLabel(
                                adminIdentities[pothole.authorUserId],
                                pothole.authorUserId
                              )}
                            </Text>
                          </View>
                        ) : null}
                        <Text style={[styles.timelineNote, { color: colors.textSecondary }]}>
                          {pothole.comment?.trim() || 'Problema na via reportado.'}
                        </Text>
                      </View>

                      {originalThumbUri || originalFullUri ? (
                        <Pressable
                          onPress={() =>
                            openZoomViewer({
                              thumbUri: originalThumbUri || originalFullUri,
                              fullUri: originalFullUri || originalThumbUri,
                              label: 'Foto Original',
                            })
                          }
                          style={[
                            styles.timelineThumbWrap,
                            { borderColor: colors.border, borderRadius: radiusInput },
                          ]}
                        >
                          <Image
                            source={{ uri: originalThumbUri || originalFullUri }}
                            style={styles.timelineThumbImg}
                            resizeMode="cover"
                          />
                        </Pressable>
                      ) : (
                        <View
                          style={[
                            styles.timelineIconBadge,
                            {
                              backgroundColor: colors.accentSoft,
                              borderColor: colors.primary,
                              borderRadius: radiusInput,
                            },
                          ]}
                        >
                          <FontAwesome6 name="camera" size={16} color={colors.primary} />
                        </View>
                      )}
                    </View>
                  </View>
                </View>
              </View>
              ) : null}
            </ScrollView>
          </KeyboardAvoidingView>
          </Animated.View>
          </View>

          {stackNav && stackNav.prevReport
            ? renderAdjacentReportPreview(
                stackNav.prevReport,
                stackNav.index - 1,
                cardSwipeX.interpolate({
                  inputRange: [0, Math.max(1, sheetWidth)],
                  outputRange: [-Math.max(1, sheetWidth), 0],
                  extrapolate: 'clamp',
                })
              )
            : null}

          {stackNav && stackNav.nextReport
            ? renderAdjacentReportPreview(
                stackNav.nextReport,
                stackNav.index + 1,
                cardSwipeX.interpolate({
                  inputRange: [-Math.max(1, sheetWidth), 0],
                  outputRange: [0, Math.max(1, sheetWidth)],
                  extrapolate: 'clamp',
                })
              )
            : null}

          {!isWeb && stackNav && stackNav.total > 1 && stackNav.onPrev ? (
            <View
              {...leftEdgeStripPanResponder.panHandlers}
              style={[styles.edgeSwipeStrip, styles.edgeSwipeStripLeft]}
            />
          ) : null}

          {!isWeb && stackNav && stackNav.total > 1 && stackNav.onNext ? (
            <View
              {...rightEdgeStripPanResponder.panHandlers}
              style={[styles.edgeSwipeStrip, styles.edgeSwipeStripRight]}
            />
          ) : null}

          {stackNav && stackNav.total > 1 && stackNav.onPrev ? (
            <Animated.View
              dataSet={isWeb ? { edgeTab: 'true' } : undefined}
              {...leftTabPanResponder.panHandlers}
              accessibilityRole="button"
              accessibilityLabel="Arraste ou toque para relato anterior"
              style={[
                styles.edgePullTab,
                styles.edgePullTabLeft,
                Platform.OS === 'web' ? { cursor: 'pointer' } : null,
                {
                  backgroundColor: isDark
                    ? 'rgba(30, 41, 59, 0.78)'
                    : 'rgba(100, 116, 139, 0.72)',
                  opacity: edgeTabOpacity,
                  transform: [{ scale: edgeTabScale }],
                },
              ]}
            >
              <FontAwesome6 name="chevron-left" size={16} color="#FFFFFF" />
            </Animated.View>
          ) : null}

          {stackNav && stackNav.total > 1 && stackNav.onNext ? (
            <Animated.View
              dataSet={isWeb ? { edgeTab: 'true' } : undefined}
              {...rightTabPanResponder.panHandlers}
              accessibilityRole="button"
              accessibilityLabel="Arraste ou toque para próximo relato"
              style={[
                styles.edgePullTab,
                styles.edgePullTabRight,
                Platform.OS === 'web' ? { cursor: 'pointer' } : null,
                {
                  backgroundColor: isDark
                    ? 'rgba(30, 41, 59, 0.78)'
                    : 'rgba(100, 116, 139, 0.72)',
                  opacity: edgeTabOpacity,
                  transform: [{ scale: edgeTabScale }],
                },
              ]}
            >
              <FontAwesome6 name="chevron-right" size={16} color="#FFFFFF" />
            </Animated.View>
          ) : null}
        </Animated.View>

        <UndoSnackbar
          visible={Boolean(pendingCommentDelete)}
          message="Comentário excluído"
          durationMs={4000}
          onUndo={handleUndoCommentDelete}
          onTimeout={commitPendingCommentDelete}
        />
      </View>
    </Modal>

    {/* Modal dedicado de visualização de foto em tela cheia com fechamento ao toque fora */}
    <Modal
      visible={Boolean(zoomViewerMedia)}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={closeZoomViewer}
    >
      <View
        style={[
          styles.zoomModalRoot,
          {
            paddingTop: Math.max(insets.top, 20) + 8,
            paddingBottom: Math.max(20, insets.bottom + 12),
          },
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={closeZoomViewer}
          accessibilityLabel="Fechar visualização da foto"
        />

        {zoomViewerMedia ? (
          <View pointerEvents="box-none" style={styles.zoomContentWrap}>
            <View style={styles.zoomHeader}>
              <View
                style={[
                  styles.zoomPill,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    borderWidth,
                    borderRadius: radiusButton,
                  },
                ]}
              >
                <FontAwesome6 name="magnifying-glass" size={12} color={colors.primary} />
                <Text
                  style={[
                    styles.zoomPillText,
                    { color: colors.text, fontVariant: typography.fontVariant },
                  ]}
                >
                  {zoomViewerMedia.label || 'Foto Original'} ({zoomScaleDisplay}x)
                </Text>
              </View>

              <Pressable
                onPress={closeZoomViewer}
                accessibilityRole="button"
                accessibilityLabel="Fechar visualização"
                style={({ pressed, hovered }) => [
                  styles.zoomCloseBtn,
                  isWeb ? { cursor: 'pointer' } : null,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    borderWidth,
                    borderRadius: radiusButton,
                    opacity: pressed ? 0.8 : hovered ? 0.92 : 1,
                  },
                ]}
              >
                <FontAwesome6 name="xmark" size={18} color={colors.text} />
              </Pressable>
            </View>

            <View
              ref={zoomStageRef}
              collapsable={false}
              onLayout={handleZoomStageLayout}
              style={[
                styles.zoomStageCard,
                {
                  height: Math.min(Math.round(windowHeight * 0.62), 540),
                  borderColor: 'rgba(148, 163, 184, 0.28)',
                },
                isWeb
                  ? {
                      touchAction: 'none',
                      userSelect: 'none',
                      cursor: zoomScaleDisplay > 1 ? 'grab' : 'zoom-in',
                    }
                  : null,
              ]}
              {...zoomPanResponder.panHandlers}
            >
              <View style={styles.zoomTapArea} pointerEvents="none">
                <Animated.View
                  style={[
                    styles.zoomImageFrame,
                    {
                      transform: [
                        { translateX: panXAnim },
                        { translateY: panYAnim },
                        { scale: scaleAnim },
                      ],
                    },
                  ]}
                >
                  {zoomViewerMedia.thumbUri ? (
                    <Image
                      source={{ uri: zoomViewerMedia.thumbUri }}
                      style={StyleSheet.absoluteFill}
                      resizeMode="contain"
                    />
                  ) : null}

                  {zoomViewerMedia.hasDistinctFull &&
                  zoomViewerMedia.fullUri &&
                  zoomFullStatus !== 'error' ? (
                    <Image
                      key={zoomViewerMedia.fullUri}
                      source={{ uri: zoomViewerMedia.fullUri }}
                      style={[
                        StyleSheet.absoluteFill,
                        { opacity: zoomFullStatus === 'loaded' ? 1 : 0 },
                      ]}
                      resizeMode="contain"
                      onLoad={() => setZoomFullStatus('loaded')}
                      onError={() => setZoomFullStatus('error')}
                    />
                  ) : null}
                </Animated.View>
              </View>

              {zoomFullStatus === 'loading' ? (
                <View
                  pointerEvents="none"
                  style={[styles.zoomLoadingPill, { backgroundColor: colors.overlay }]}
                >
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text style={styles.loadingPhotoText}>Carregando foto original...</Text>
                </View>
              ) : null}
            </View>

            <View style={styles.zoomControlsBar}>
              <PrimaryButton
                compact
                label="- Zoom"
                icon="minus"
                onPress={() => applyZoomScale(currentScaleRef.current - 0.5)}
              />
              <PrimaryButton
                compact
                label="1x"
                icon="rotate"
                onPress={() => applyZoomScale(1)}
              />
              <PrimaryButton
                compact
                label="+ Zoom"
                icon="plus"
                onPress={() => applyZoomScale(currentScaleRef.current + 0.5)}
              />
            </View>
          </View>
        ) : null}
      </View>
    </Modal>

    <ReportSharePreviewModal
      visible={Boolean(sharePreviewPayload)}
      reportCardData={sharePreviewPayload?.cardData || null}
      sharing={sharingReport}
      onClose={() => {
        if (!sharingReport) setSharePreviewPayload(null);
      }}
      onConfirmShare={handleConfirmShareReport}
    />
    </>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    flex: 1,
    justifyContent: 'flex-end',
    position: 'relative',
  },
  backdrop: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  sheetContainer: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    borderRadius: 24,
    overflow: 'hidden',
  },
  sheetInner: {
    flex: 1,
  },
  sheetSwipeHost: {
    flex: 1,
    width: '100%',
  },
  sheetSwipeContent: {
    flex: 1,
    width: '100%',
  },
  edgeSwipeStrip: {
    position: 'absolute',
    top: 76,
    bottom: 0,
    width: 36,
    zIndex: 25,
  },
  edgeSwipeStripLeft: {
    left: 0,
  },
  edgeSwipeStripRight: {
    right: 0,
  },
  edgePullTab: {
    position: 'absolute',
    top: '50%',
    marginTop: -22,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 35,
    ...Platform.select({
      android: {},
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.22,
        shadowRadius: 6,
      },
    }),
  },
  edgePullTabLeft: {
    left: 10,
  },
  edgePullTabRight: {
    right: 10,
  },
  adjacentPreviewOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 12,
  },
  sheetScroll: {
    flex: 1,
  },
  flexOne: {
    flex: 1,
  },
  moderationBtn: {
    paddingHorizontal: 14,
    overflow: 'hidden',
  },
  dragZone: {
    paddingTop: 10,
    paddingBottom: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    alignItems: 'center',
    gap: 10,
  },
  dragHandlePill: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  statusHeaderStack: {
    flex: 1,
    alignItems: 'flex-start',
    gap: 6,
  },
  statusPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    gap: 6,
  },
  statusBadgeText: {
    fontSize: 14,
    fontWeight: '700',
  },
  amberPendingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    gap: 5,
  },
  amberPendingPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  pendingReviewSubBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 6,
  },
  pendingReviewSubBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    flexShrink: 1,
  },
  pendingReviewsList: {
    gap: 10,
  },
  pendingReviewItemCard: {
    padding: 11,
    gap: 10,
  },
  pendingReviewItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pendingReviewThumbWrap: {
    width: 60,
    height: 60,
    borderWidth: 1,
    overflow: 'hidden',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 14,
  },
  heroPhotoCard: {
    overflow: 'hidden',
  },
  heroImageContainer: {
    width: '100%',
    height: 210,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomHintPill: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    gap: 6,
  },
  loadingPhotoText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  noPhotoCard: {
    padding: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  noPhotoText: {
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  sectionCard: {
    padding: 15,
    gap: 11,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  authorBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    gap: 6,
  },
  authorName: {
    fontSize: 14,
    fontWeight: '700',
  },
  adminAuthorBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#FCE8E6',
    borderWidth: 1,
    borderColor: '#F5C2C0',
  },
  adminAuthorBadgeText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
    color: '#8C1D18',
  },
  dateText: {
    fontSize: 13,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  addressText: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
  },
  commentText: {
    fontSize: 15,
    lineHeight: 22,
  },
  metaFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    borderTopWidth: 1,
    paddingTop: 9,
    gap: 10,
  },
  metaStatItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  confirmationsText: {
    fontSize: 14,
    fontWeight: '600',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  helperText: {
    fontSize: 15,
    lineHeight: 22,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  updateButtonsColumn: {
    gap: 10,
  },
  draftRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  draftThumb: {
    width: 68,
    height: 68,
    borderWidth: 1,
  },
  draftInfo: {
    flex: 1,
    gap: 6,
  },
  noteInput: {
    minHeight: 78,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    lineHeight: 22,
  },
  anonSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  infoCallout: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 10,
    borderWidth: 1,
    gap: 8,
  },
  infoCalloutText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
  toastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    gap: 8,
  },
  toastPillText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  switchLabel: {
    fontSize: 15,
    fontWeight: '700',
  },
  switchHint: {
    fontSize: 13,
    lineHeight: 19,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '700',
  },
  timelineHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timelineList: {
    gap: 12,
  },
  timelineItem: {
    borderLeftWidth: 3,
    paddingLeft: 12,
    gap: 6,
  },
  timelineItemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  miniBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    gap: 5,
  },
  miniBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  timelineDate: {
    fontSize: 11,
  },
  timelineContentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  timelineAuthorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  timelineAuthor: {
    fontSize: 14,
    fontWeight: '700',
  },
  timelineNote: {
    fontSize: 15,
    lineHeight: 22,
    marginTop: 2,
  },
  timelineThumbWrap: {
    width: 52,
    height: 52,
    borderWidth: 1,
    overflow: 'hidden',
  },
  timelineIconBadge: {
    width: 44,
    height: 44,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineThumbImg: {
    width: '100%',
    height: '100%',
  },
  adminBar: {
    padding: 13,
    gap: 10,
  },
  adminBarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  adminBarTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  adminDeleteEntryBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomModalRoot: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  zoomContentWrap: {
    width: '100%',
    maxWidth: 720,
    gap: 14,
  },
  zoomHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  zoomPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
    gap: 8,
  },
  zoomPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  zoomCloseBtn: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomStageCard: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  zoomTapArea: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  zoomImageFrame: {
    width: '100%',
    height: '100%',
    position: 'relative',
  },
  zoomLoadingPill: {
    position: 'absolute',
    bottom: 12,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    gap: 7,
  },
  zoomControlsBar: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
  },
  updateScopeHintBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    marginTop: 2,
  },
  updateScopeHintText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  updateAccordionCard: {
    overflow: 'hidden',
  },
  webPointer: Platform.select({
    web: { cursor: 'pointer' },
    default: {},
  }),
  updateAccordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    minHeight: 52,
  },
  updateAccordionIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  updateAccordionTitleWrap: {
    flex: 1,
    gap: 3,
  },
  updateAccordionSubtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  updateAccordionBody: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    paddingTop: 12,
    gap: 10,
    borderTopWidth: 1,
  },
  authorInitialCard: {
    borderWidth: 1,
    borderLeftWidth: 4,
    padding: 13,
    gap: 8,
  },
  authorInitialHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  authorInitialBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    gap: 6,
  },
  authorInitialBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  authorInitialMeta: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  authorInitialBody: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500',
  },
  authorInitialFallback: {
    fontSize: 15,
    lineHeight: 22,
    fontStyle: 'italic',
  },
  commentsLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  commentsList: {
    gap: 10,
  },
  commentThreadGroup: {
    gap: 8,
  },
  commentRepliesContainer: {
    marginLeft: 20,
    paddingLeft: 12,
    borderLeftWidth: 2,
    gap: 8,
  },
  commentCardItem: {
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  commentReplyCardItem: {
    padding: 10,
  },
  commentMentionText: {
    fontWeight: '700',
  },
  commentActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  commentReplyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 2,
    paddingRight: 8,
  },
  commentReplyBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  replyingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 8,
    gap: 8,
  },
  replyingBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  replyingBannerText: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  replyingCancelBtn: {
    padding: 4,
  },
  cooldownNoticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  cooldownNoticeText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '600',
  },
  commentCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  commentAuthorWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  commentAuthorName: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  commentHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  commentDateText: {
    fontSize: 12,
  },
  commentDeleteBtn: {
    padding: 4,
  },
  commentBodyText: {
    fontSize: 15,
    lineHeight: 22,
  },
  commentComposerWrap: {
    gap: 10,
    marginTop: 4,
  },
  commentInput: {
    minHeight: 82,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    lineHeight: 22,
  },
  commentComposerFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  commentCounterText: {
    fontSize: 13,
    fontWeight: '600',
  },
  uploadProgressBox: {
    gap: 6,
  },
  uploadProgressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  uploadProgressText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  uploadProgressTrack: {
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  uploadProgressFill: {
    height: '100%',
    borderRadius: 999,
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
    gap: 4,
  },
  tabItem: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabItemText: {
    fontSize: 12.5,
    textAlign: 'center',
  },
  stackNavBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingTop: 6,
    marginTop: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  stackNavCounter: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    flexShrink: 1,
  },
});

export default PotholeDetailModal;
