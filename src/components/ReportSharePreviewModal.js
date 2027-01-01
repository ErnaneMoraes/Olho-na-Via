import { FontAwesome6 } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CancelButton, PrimaryButton } from '../../components/common/Buttons';
import { useAppSettings } from '../context/AppSettingsContext';
import { hapticSelection } from '../utils/haptics';
import {
  REPORT_CARD_PHOTO_ASPECT_NO_COMMENT,
  REPORT_CARD_PHOTO_ASPECT_WITH_COMMENT,
} from '../utils/shareCardGenerator';

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function getPinchDistance(touches) {
  if (!touches || touches.length < 2) return 0;
  const dx = (touches[0]?.pageX ?? 0) - (touches[1]?.pageX ?? 0);
  const dy = (touches[0]?.pageY ?? 0) - (touches[1]?.pageY ?? 0);
  return Math.hypot(dx, dy);
}

function getCoverBaseSize(frameW, frameH, imgW, imgH) {
  if (frameW <= 0 || frameH <= 0) {
    return { baseW: 0, baseH: 0 };
  }
  const safeImgW = imgW > 0 ? imgW : 4;
  const safeImgH = imgH > 0 ? imgH : 3;
  const imgRatio = safeImgW / safeImgH;
  const frameRatio = frameW / frameH;
  if (imgRatio > frameRatio) {
    return { baseW: frameH * imgRatio, baseH: frameH };
  }
  return { baseW: frameW, baseH: frameW / imgRatio };
}

function getStatusUi(statusKey) {
  if (statusKey === 'fixed') {
    return { bg: '#DCFCE7', text: '#15803D', pin: '#16A34A', icon: 'circle-check' };
  }
  if (statusKey === 'pending_review') {
    return { bg: '#FEF3C7', text: '#92400E', pin: '#D97706', icon: 'triangle-exclamation' };
  }
  return { bg: '#FEE2E2', text: '#B91C1C', pin: '#DC2626', icon: 'triangle-exclamation' };
}

function getSeverityUi(severityKey) {
  if (severityKey === 'fixed' || severityKey === 'low') {
    return { bg: '#DCFCE7', text: '#15803D' };
  }
  if (severityKey === 'high') {
    return { bg: '#FEE2E2', text: '#B91C1C' };
  }
  return { bg: '#FEF3C7', text: '#92400E' };
}

export function ReportSharePreviewModal({
  visible,
  reportCardData,
  sharing = false,
  onClose,
  onConfirmShare,
}) {
  const isWeb = Platform.OS === 'web';
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { colors, radiusCard, radiusButton, borderWidth, cardShadow, typography } =
    useAppSettings();

  const [zoom, setZoom] = useState(1);
  const [panNorm, setPanNorm] = useState({ x: 0, y: 0 });
  const [imageSize, setImageSize] = useState({ w: 0, h: 0 });
  const [frameSize, setFrameSize] = useState({ w: 0, h: 0 });
  const [hasAdjusted, setHasAdjusted] = useState(false);

  const webPhotoFrameRef = useRef(null);
  const zoomRef = useRef(1);
  const panNormRef = useRef({ x: 0, y: 0 });
  const imageSizeRef = useRef({ w: 0, h: 0 });
  const frameSizeRef = useRef({ w: 0, h: 0 });
  const gestureStartRef = useRef({
    panX: 0,
    panY: 0,
    zoom: 1,
    pinchDist: 0,
    isPinching: false,
  });

  zoomRef.current = zoom;
  panNormRef.current = panNorm;
  imageSizeRef.current = imageSize;
  frameSizeRef.current = frameSize;

  const photoUri = reportCardData?.photoUrl || reportCardData?.fallbackPhotoUrl || null;
  const hasComment = Boolean(reportCardData?.comment && String(reportCardData.comment).trim());
  const photoAspect = hasComment
    ? REPORT_CARD_PHOTO_ASPECT_WITH_COMMENT
    : REPORT_CARD_PHOTO_ASPECT_NO_COMMENT;

  const clampPanNorm = useCallback((nx, ny, targetZoom) => {
    const fw = frameSizeRef.current.w;
    const fh = frameSizeRef.current.h;
    if (fw <= 0 || fh <= 0) {
      return { x: 0, y: 0 };
    }
    const { baseW, baseH } = getCoverBaseSize(
      fw,
      fh,
      imageSizeRef.current.w,
      imageSizeRef.current.h
    );
    const scaledW = baseW * targetZoom;
    const scaledH = baseH * targetZoom;
    const maxNormX = Math.max(0, (scaledW - fw) / 2) / fw;
    const maxNormY = Math.max(0, (scaledH - fh) / 2) / fh;
    return {
      x: clamp(nx, -maxNormX, maxNormX),
      y: clamp(ny, -maxNormY, maxNormY),
    };
  }, []);

  const applyTransform = useCallback(
    (nextZoomRaw, nextPanX, nextPanY, markAdjusted = true) => {
      const nextZoom = clamp(nextZoomRaw, MIN_ZOOM, MAX_ZOOM);
      const clampedPan = clampPanNorm(nextPanX, nextPanY, nextZoom);
      zoomRef.current = nextZoom;
      panNormRef.current = clampedPan;
      setZoom(nextZoom);
      setPanNorm(clampedPan);
      if (markAdjusted) setHasAdjusted(true);
    },
    [clampPanNorm]
  );

  const handleReset = useCallback(() => {
    hapticSelection();
    zoomRef.current = 1;
    panNormRef.current = { x: 0, y: 0 };
    setZoom(1);
    setPanNorm({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    if (!visible) return;
    zoomRef.current = 1;
    panNormRef.current = { x: 0, y: 0 };
    setZoom(1);
    setPanNorm({ x: 0, y: 0 });
    setHasAdjusted(false);
    setImageSize({ w: 0, h: 0 });
  }, [visible, photoUri]);

  useEffect(() => {
    if (!visible || !photoUri || typeof Image.getSize !== 'function') return undefined;
    let active = true;
    Image.getSize(
      photoUri,
      (w, h) => {
        if (!active || w <= 0 || h <= 0) return;
        imageSizeRef.current = { w, h };
        setImageSize({ w, h });
      },
      () => {}
    );
    return () => {
      active = false;
    };
  }, [visible, photoUri]);

  useEffect(() => {
    if (frameSize.w <= 0 || frameSize.h <= 0) return;
    const nextPan = clampPanNorm(panNormRef.current.x, panNormRef.current.y, zoomRef.current);
    if (nextPan.x !== panNormRef.current.x || nextPan.y !== panNormRef.current.y) {
      panNormRef.current = nextPan;
      setPanNorm(nextPan);
    }
  }, [frameSize.w, frameSize.h, imageSize.w, imageSize.h, clampPanNorm]);

  const photoPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onShouldBlockNativeResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        const touches = evt?.nativeEvent?.touches || [];
        gestureStartRef.current = {
          panX: panNormRef.current.x,
          panY: panNormRef.current.y,
          zoom: zoomRef.current,
          pinchDist: touches.length >= 2 ? getPinchDistance(touches) : 0,
          isPinching: touches.length >= 2,
        };
      },
      onPanResponderMove: (evt, gs) => {
        const fw = frameSizeRef.current.w;
        const fh = frameSizeRef.current.h;
        if (fw <= 0 || fh <= 0) return;
        const touches = evt?.nativeEvent?.touches || [];
        if (touches.length >= 2) {
          const dist = getPinchDistance(touches);
          if (!gestureStartRef.current.isPinching || gestureStartRef.current.pinchDist <= 0) {
            gestureStartRef.current = {
              panX: panNormRef.current.x,
              panY: panNormRef.current.y,
              zoom: zoomRef.current,
              pinchDist: dist,
              isPinching: true,
            };
            return;
          }
          const scaleFactor = dist / gestureStartRef.current.pinchDist;
          const nextZoom = gestureStartRef.current.zoom * scaleFactor;
          applyTransform(nextZoom, gestureStartRef.current.panX, gestureStartRef.current.panY, true);
          return;
        }
        if (gestureStartRef.current.isPinching) {
          gestureStartRef.current.isPinching = false;
          gestureStartRef.current.panX = panNormRef.current.x;
          gestureStartRef.current.panY = panNormRef.current.y;
        }
        const nextPanX = gestureStartRef.current.panX + gs.dx / fw;
        const nextPanY = gestureStartRef.current.panY + gs.dy / fh;
        applyTransform(zoomRef.current, nextPanX, nextPanY, true);
      },
      onPanResponderRelease: () => {
        gestureStartRef.current.isPinching = false;
      },
      onPanResponderTerminate: () => {
        gestureStartRef.current.isPinching = false;
      },
    })
  ).current;

  useEffect(() => {
    if (!isWeb || !visible) return undefined;
    const hostEl = webPhotoFrameRef.current;
    if (!hostEl || typeof hostEl.addEventListener !== 'function') return undefined;

    let activeCleanup = null;

    const onDragStart = (ev) => {
      ev.preventDefault();
    };

    const onWheel = (ev) => {
      ev.preventDefault();
      const delta = ev.deltaY < 0 ? 0.16 : -0.16;
      applyTransform(
        zoomRef.current + delta,
        panNormRef.current.x,
        panNormRef.current.y,
        true
      );
    };

    const onPointerDown = (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      ev.preventDefault();
      if (activeCleanup) activeCleanup();

      const pointerId = ev.pointerId;
      const startX = ev.clientX;
      const startY = ev.clientY;
      const startPanX = panNormRef.current.x;
      const startPanY = panNormRef.current.y;

      const onPointerMove = (moveEv) => {
        if (moveEv.pointerId !== pointerId) return;
        const fw = frameSizeRef.current.w;
        const fh = frameSizeRef.current.h;
        if (fw <= 0 || fh <= 0) return;
        if (moveEv.cancelable) moveEv.preventDefault();
        const dx = moveEv.clientX - startX;
        const dy = moveEv.clientY - startY;
        applyTransform(zoomRef.current, startPanX + dx / fw, startPanY + dy / fh, true);
      };

      const onPointerEnd = (endEv) => {
        if (endEv.pointerId !== pointerId) return;
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerEnd);
        window.removeEventListener('pointercancel', onPointerEnd);
        activeCleanup = null;
      };

      activeCleanup = () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerEnd);
        window.removeEventListener('pointercancel', onPointerEnd);
      };

      window.addEventListener('pointermove', onPointerMove, { passive: false });
      window.addEventListener('pointerup', onPointerEnd);
      window.addEventListener('pointercancel', onPointerEnd);
    };

    hostEl.addEventListener('dragstart', onDragStart);
    hostEl.addEventListener('wheel', onWheel, { passive: false });
    hostEl.addEventListener('pointerdown', onPointerDown);

    return () => {
      if (activeCleanup) activeCleanup();
      hostEl.removeEventListener('dragstart', onDragStart);
      hostEl.removeEventListener('wheel', onWheel);
      hostEl.removeEventListener('pointerdown', onPointerDown);
    };
  }, [isWeb, visible, applyTransform]);

  const safeTopPad = isWeb ? 16 : Math.max(16, insets.top + 8);
  const safeBottomPad = isWeb ? 16 : Math.max(16, insets.bottom + 8);
  const previewH = Math.max(
    260,
    Math.min(Math.round(windowHeight * 0.56), 470, Math.round(windowHeight - safeTopPad - safeBottomPad - 210))
  );
  const maxPreviewW = Math.max(160, windowWidth - 64);
  const rawPreviewW = Math.round(previewH * (9 / 16));
  const previewW = Math.min(rawPreviewW, maxPreviewW);
  const finalPreviewH = Math.round(previewW * (16 / 9));

  const mapTiles = useMemo(() => {
    const lat = Number(reportCardData?.latitude);
    const lng = Number(reportCardData?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || previewW <= 0 || finalPreviewH <= 0) {
      return [];
    }
    const z = 17;
    const n = Math.pow(2, z);
    const exactX = ((lng + 180) / 360) * n;
    const latRad = (lat * Math.PI) / 180;
    const exactY = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
    const baseTileX = Math.floor(exactX);
    const baseTileY = Math.floor(exactY);
    const scale = previewW / 1080;
    const tileDraw = 340 * scale;
    const pinX = previewW / 2;
    const pinY = Math.round(finalPreviewH * 0.27);
    const out = [];
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dy = -2; dy <= 5; dy += 1) {
        const tx = (((baseTileX + dx) % n) + n) % n;
        const ty = baseTileY + dy;
        if (ty < 0 || ty >= n) continue;
        const left = pinX + (baseTileX + dx - exactX) * tileDraw;
        const top = pinY + (baseTileY + dy - exactY) * tileDraw;
        if (
          left + tileDraw < 0 ||
          left > previewW ||
          top + tileDraw < 0 ||
          top > finalPreviewH
        ) {
          continue;
        }
        out.push({
          key: `${z}_${tx}_${ty}_${dx}_${dy}`,
          uri: `https://tile.openstreetmap.org/${z}/${tx}/${ty}.png`,
          left,
          top,
          size: tileDraw + 0.5,
        });
      }
    }
    return out;
  }, [reportCardData?.latitude, reportCardData?.longitude, previewW, finalPreviewH]);

  if (!visible || !reportCardData) return null;

  const statusUi = getStatusUi(reportCardData.statusKey);
  const sevUi = getSeverityUi(reportCardData.severityKey);
  const { baseW, baseH } = getCoverBaseSize(
    frameSize.w,
    frameSize.h,
    imageSize.w,
    imageSize.h
  );
  const statusLabel = reportCardData.statusLabel || 'Em Aberto';
  const confirmations = Number(reportCardData.confirmations) || 1;
  const confText = confirmations === 1 ? '1 confirmação' : `${confirmations} confirmações`;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (!sharing) onClose?.();
      }}
    >
      <View
        style={[
          styles.overlay,
          {
            paddingTop: safeTopPad,
            paddingBottom: safeBottomPad,
            paddingHorizontal: 14,
          },
        ]}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => {
            if (!sharing) onClose?.();
          }}
          accessibilityLabel="Fechar prévia de compartilhamento"
        />

        <View
          style={[
            styles.dialogCard,
            cardShadow,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth,
              borderRadius: radiusCard,
              maxHeight: isWeb ? '90dvh' : windowHeight - safeTopPad - safeBottomPad,
            },
          ]}
        >
          {/* Cabeçalho */}
          <View style={[styles.header, { borderBottomColor: colors.dividerColor }]}>
            <View style={styles.headerTexts}>
              <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>
                Prévia do Compartilhamento
              </Text>
              <Text numberOfLines={1} style={[styles.subtitle, { color: colors.textSecondary }]}>
                Arraste ou dê zoom na foto para enquadrar
              </Text>
            </View>
            <Pressable
              onPress={() => {
                if (!sharing) onClose?.();
              }}
              disabled={sharing}
              accessibilityRole="button"
              accessibilityLabel="Fechar prévia"
              style={({ pressed }) => [
                styles.closeBtn,
                isWeb ? styles.webPointer : null,
                {
                  backgroundColor: colors.surfaceMuted,
                  opacity: sharing ? 0.45 : pressed ? 0.78 : 1,
                },
              ]}
            >
              <FontAwesome6 name="xmark" size={16} color={colors.text} />
            </Pressable>
          </View>

          {/* Prévia 9:16 fiel à Opção A + Sugestão 2 */}
          <View style={styles.previewStage}>
            <View
              style={[
                styles.storyCanvas,
                {
                  width: previewW,
                  height: finalPreviewH,
                  borderColor: colors.border,
                },
              ]}
            >
              {/* Fundo mapa OpenStreetMap */}
              <View pointerEvents="none" style={styles.mapLayer}>
                {mapTiles.map((tile) => (
                  <Image
                    key={tile.key}
                    source={{ uri: tile.uri }}
                    style={{
                      position: 'absolute',
                      left: tile.left,
                      top: tile.top,
                      width: tile.size,
                      height: tile.size,
                    }}
                  />
                ))}
              </View>

              {/* Card CTA azul no topo da imagem (alinhado com o modal, safe zone Stories) */}
              <View pointerEvents="none" style={styles.previewTopCtaCard}>
                <View style={styles.previewTopCtaIconCircle}>
                  <FontAwesome6 name="location-dot" size={9} color="#FFFFFF" />
                </View>
                <View style={styles.previewTopCtaTexts}>
                  <Text numberOfLines={1} style={styles.previewTopCtaTitle}>
                    Confira este relato no Olho na Via!
                  </Text>
                  <Text numberOfLines={1} style={styles.previewTopCtaUrl}>
                    ernanemoraes.github.io/Olho-na-Via
                  </Text>
                </View>
              </View>

              {/* Status pill no canto superior esquerdo logo abaixo do card CTA */}
              <View
                pointerEvents="none"
                style={[styles.previewStatusPill, { backgroundColor: statusUi.bg }]}
              >
                <FontAwesome6 name={statusUi.icon} size={9} color={statusUi.text} />
                <Text
                  numberOfLines={1}
                  style={[styles.previewStatusText, { color: statusUi.text }]}
                >
                  {statusLabel}
                </Text>
              </View>

              {/* Pino simplificado posicionado acima do modal */}
              <View
                pointerEvents="none"
                style={[
                  styles.previewPinWrap,
                  { top: Math.max(66, Math.round(finalPreviewH * 0.255)) },
                ]}
              >
                <View style={[styles.previewPinDot, { backgroundColor: statusUi.pin }]}>
                  <FontAwesome6
                    name={reportCardData.statusKey === 'fixed' ? 'check' : 'exclamation'}
                    size={9}
                    color="#FFFFFF"
                  />
                </View>
                <View style={[styles.previewPinTip, { borderTopColor: statusUi.pin }]} />
              </View>

              {/* Modal flutuante no padrão do app */}
              <View style={styles.previewFloatingModal}>
                <View style={styles.previewHandle} />

                {/* Área interativa de enquadramento da foto */}
                <View
                  ref={webPhotoFrameRef}
                  {...(isWeb ? {} : photoPanResponder.panHandlers)}
                  onLayout={(e) => {
                    const { width, height } = e.nativeEvent.layout;
                    if (width > 0 && height > 0) {
                      frameSizeRef.current = { w: width, h: height };
                      setFrameSize({ w: width, h: height });
                    }
                  }}
                  style={[
                    styles.previewPhotoFrame,
                    { aspectRatio: photoAspect },
                    isWeb ? styles.webGrab : null,
                  ]}
                >
                  {photoUri && baseW > 0 && baseH > 0 ? (
                    <Image
                      source={{ uri: photoUri }}
                      onLoad={(e) => {
                        const src = e?.nativeEvent?.source;
                        if (src?.width > 0 && src?.height > 0) {
                          imageSizeRef.current = { w: src.width, h: src.height };
                          setImageSize({ w: src.width, h: src.height });
                        }
                      }}
                      style={{
                        position: 'absolute',
                        width: baseW,
                        height: baseH,
                        left: (frameSize.w - baseW) / 2,
                        top: (frameSize.h - baseH) / 2,
                        transform: [
                          { translateX: panNorm.x * frameSize.w },
                          { translateY: panNorm.y * frameSize.h },
                          { scale: zoom },
                        ],
                      }}
                      resizeMode="stretch"
                    />
                  ) : photoUri ? (
                    <Image
                      source={{ uri: photoUri }}
                      onLoad={(e) => {
                        const src = e?.nativeEvent?.source;
                        if (src?.width > 0 && src?.height > 0) {
                          imageSizeRef.current = { w: src.width, h: src.height };
                          setImageSize({ w: src.width, h: src.height });
                        }
                      }}
                      style={StyleSheet.absoluteFill}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.previewNoPhoto}>
                      <FontAwesome6 name="image" size={16} color="#64748B" />
                    </View>
                  )}

                  {!hasAdjusted && photoUri ? (
                    <View pointerEvents="none" style={styles.previewDragHint}>
                      <FontAwesome6 name="up-down-left-right" size={9} color="#FFFFFF" />
                      <Text style={styles.previewDragHintText}>Arraste ou dê zoom</Text>
                    </View>
                  ) : null}
                </View>

                {/* Sub-card compacto de metadados */}
                <View style={styles.previewMetaCard}>
                  <View style={styles.previewPillsRow}>
                    <View style={styles.previewCatPill}>
                      <Text numberOfLines={1} style={styles.previewCatText}>
                        {reportCardData.categoryLabel || 'Buraco'}
                      </Text>
                    </View>
                    <View style={[styles.previewCatPill, { backgroundColor: sevUi.bg }]}>
                      <Text numberOfLines={1} style={[styles.previewCatText, { color: sevUi.text }]}>
                        {reportCardData.severityLabel || 'Gravidade Média'}
                      </Text>
                    </View>
                  </View>
                  <Text numberOfLines={1} style={styles.previewAddress}>
                    {reportCardData.address || 'Localização detectada por GPS'}
                  </Text>
                  <View style={styles.previewMetaFooter}>
                    <Text numberOfLines={1} style={styles.previewAuthor}>
                      {reportCardData.authorLabel || 'Cidadão'}
                    </Text>
                    <Text style={styles.previewConf}>{confText}</Text>
                  </View>
                </View>

                {hasComment ? (
                  <View style={styles.previewCommentCard}>
                    <Text numberOfLines={2} style={styles.previewCommentText}>
                      “{String(reportCardData.comment).trim()}”
                    </Text>
                  </View>
                ) : null}

                {/* Rodapé compacto da marca */}
                <View style={styles.previewBrandCard}>
                  <View style={styles.previewBrandLeft}>
                    <FontAwesome6 name="location-dot" size={8} color="#1A73E8" />
                    <Text style={styles.previewBrandTitle}>Olho na Via</Text>
                  </View>
                  <Text style={styles.previewBrandUrl}>ernanemoraes.github.io</Text>
                </View>
              </View>
            </View>
          </View>

          {/* Controles de zoom e centralização (>= 44px) */}
          <View style={styles.controlsRow}>
            <Pressable
              onPress={() => {
                hapticSelection();
                applyTransform(zoomRef.current - ZOOM_STEP, panNormRef.current.x, panNormRef.current.y, true);
              }}
              disabled={sharing || zoom <= MIN_ZOOM}
              accessibilityRole="button"
              accessibilityLabel="Diminuir zoom da foto"
              style={({ pressed }) => [
                styles.controlBtn,
                isWeb ? styles.webPointer : null,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderRadius: radiusButton,
                  opacity: sharing || zoom <= MIN_ZOOM ? 0.42 : pressed ? 0.78 : 1,
                },
              ]}
            >
              <FontAwesome6 name="minus" size={14} color={colors.text} />
            </Pressable>

            <Pressable
              onPress={handleReset}
              disabled={sharing}
              accessibilityRole="button"
              accessibilityLabel="Resetar zoom da foto"
              style={({ pressed }) => [
                styles.zoomPill,
                isWeb ? styles.webPointer : null,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderRadius: radiusButton,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}
            >
              <Text style={[styles.zoomPillText, { color: colors.text, fontVariant: typography.fontVariant }]}>
                {zoom.toFixed(1)}x
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                hapticSelection();
                applyTransform(zoomRef.current + ZOOM_STEP, panNormRef.current.x, panNormRef.current.y, true);
              }}
              disabled={sharing || zoom >= MAX_ZOOM}
              accessibilityRole="button"
              accessibilityLabel="Aumentar zoom da foto"
              style={({ pressed }) => [
                styles.controlBtn,
                isWeb ? styles.webPointer : null,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderRadius: radiusButton,
                  opacity: sharing || zoom >= MAX_ZOOM ? 0.42 : pressed ? 0.78 : 1,
                },
              ]}
            >
              <FontAwesome6 name="plus" size={14} color={colors.text} />
            </Pressable>

            <Pressable
              onPress={handleReset}
              disabled={sharing}
              accessibilityRole="button"
              accessibilityLabel="Centralizar foto"
              style={({ pressed }) => [
                styles.resetBtn,
                isWeb ? styles.webPointer : null,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderRadius: radiusButton,
                  opacity: sharing ? 0.45 : pressed ? 0.78 : 1,
                },
              ]}
            >
              <FontAwesome6 name="rotate-left" size={13} color={colors.primary} />
              <Text style={[styles.resetBtnText, { color: colors.primary }]}>Centralizar</Text>
            </Pressable>
          </View>

          {/* Rodapé fixo */}
          <View style={[styles.footer, { borderTopColor: colors.dividerColor }]}>
            <View style={styles.footerBtnSlot}>
              <CancelButton
                label="Cancelar"
                disabled={sharing}
                onPress={() => {
                  if (!sharing) onClose?.();
                }}
              />
            </View>
            <View style={styles.footerBtnSlot}>
              <PrimaryButton
                label="Compartilhar"
                icon="share-nodes"
                loading={sharing}
                disabled={sharing}
                onPress={() =>
                  onConfirmShare?.({
                    zoom: zoomRef.current,
                    panNormX: panNormRef.current.x,
                    panNormY: panNormRef.current.y,
                  })
                }
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backdrop: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.62)',
  },
  dialogCard: {
    width: '100%',
    maxWidth: 440,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTexts: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewStage: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  storyCanvas: {
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    backgroundColor: '#EFECE6',
    justifyContent: 'flex-end',
    position: 'relative',
  },
  mapLayer: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: '#EFECE6',
  },
  previewTopCtaCard: {
    position: 'absolute',
    top: '8.5%',
    left: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1A73E8',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  previewTopCtaIconCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(255, 255, 255, 0.20)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  previewTopCtaTexts: {
    flex: 1,
    minWidth: 0,
  },
  previewTopCtaTitle: {
    fontSize: 7.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  previewTopCtaUrl: {
    fontSize: 6.2,
    fontWeight: '600',
    color: '#DBEAFE',
  },
  previewStatusPill: {
    position: 'absolute',
    top: '16.5%',
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  previewStatusText: {
    fontSize: 8.5,
    fontWeight: '800',
  },
  previewPinWrap: {
    position: 'absolute',
    alignSelf: 'center',
    alignItems: 'center',
  },
  previewPinDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewPinTip: {
    width: 0,
    height: 0,
    marginTop: -2,
    borderLeftWidth: 5,
    borderRightWidth: 5,
    borderTopWidth: 7,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  previewFloatingModal: {
    marginHorizontal: 8,
    marginBottom: '12%',
    borderRadius: 14,
    backgroundColor: '#F1F3F4',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.92)',
    padding: 6,
    gap: 5,
  },
  previewHandle: {
    width: 24,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 1,
  },
  previewPhotoFrame: {
    width: '100%',
    borderRadius: 9,
    overflow: 'hidden',
    backgroundColor: '#E8EAED',
    borderWidth: 1,
    borderColor: '#DADCE0',
    position: 'relative',
  },
  previewNoPhoto: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewDragHint: {
    position: 'absolute',
    bottom: 5,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
  },
  previewDragHintText: {
    fontSize: 8,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  previewMetaCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#DADCE0',
    padding: 6,
    gap: 3,
  },
  previewPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 3,
  },
  previewCatPill: {
    backgroundColor: '#E8EAED',
    borderRadius: 999,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
  },
  previewCatText: {
    fontSize: 6.5,
    fontWeight: '700',
    color: '#202124',
  },
  previewAddress: {
    fontSize: 8,
    fontWeight: '700',
    color: '#202124',
  },
  previewMetaFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E8EAED',
    paddingTop: 2.5,
  },
  previewAuthor: {
    fontSize: 6.5,
    fontWeight: '600',
    color: '#5F6368',
    flexShrink: 1,
  },
  previewConf: {
    fontSize: 6.5,
    fontWeight: '700',
    color: '#1A73E8',
  },
  previewCommentCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DADCE0',
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  previewCommentText: {
    fontSize: 6.8,
    fontWeight: '500',
    color: '#334155',
  },
  previewBrandCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DADCE0',
    paddingHorizontal: 6,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewBrandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  previewBrandTitle: {
    fontSize: 7.5,
    fontWeight: '800',
    color: '#202124',
  },
  previewBrandUrl: {
    fontSize: 6.5,
    fontWeight: '700',
    color: '#1A73E8',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingBottom: 12,
  },
  controlBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomPill: {
    minWidth: 56,
    height: 44,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomPillText: {
    fontSize: 13,
    fontWeight: '800',
  },
  resetBtn: {
    height: 44,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  resetBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerBtnSlot: {
    flex: 1,
  },
  webPointer: {
    cursor: 'pointer',
  },
  webGrab: {
    cursor: 'grab',
    touchAction: 'none',
    userSelect: 'none',
  },
});

export default ReportSharePreviewModal;
