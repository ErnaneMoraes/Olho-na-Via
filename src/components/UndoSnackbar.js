import { FontAwesome6 } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppSettings } from '../context/AppSettingsContext';
import { hapticLight } from '../utils/haptics';
import { MOTION_DURATION, USE_NATIVE_DRIVER, useReducedMotion } from '../utils/motion';

export function UndoSnackbar({
  visible,
  message = 'Ação realizada',
  undoLabel = 'Desfazer',
  durationMs = 4000,
  onUndo,
  onTimeout,
}) {
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === 'web';
  const reducedMotion = useReducedMotion();
  const { colors, radiusButton, cardShadow } = useAppSettings();

  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(16)).current;
  const countdownProgress = useRef(new Animated.Value(1)).current;
  const timerRef = useRef(null);

  useEffect(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (!visible) {
      opacity.setValue(0);
      translateY.setValue(16);
      countdownProgress.setValue(1);
      return undefined;
    }

    countdownProgress.setValue(1);

    if (reducedMotion) {
      opacity.setValue(1);
      translateY.setValue(0);
    } else {
      opacity.setValue(0);
      translateY.setValue(16);
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: MOTION_DURATION.fast,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration: 200,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]).start();

      Animated.timing(countdownProgress, {
        toValue: 0,
        duration: durationMs,
        easing: Easing.linear,
        useNativeDriver: false,
      }).start();
    }

    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      onTimeout?.();
    }, durationMs);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      opacity.stopAnimation();
      translateY.stopAnimation();
      countdownProgress.stopAnimation();
    };
  }, [visible, durationMs, reducedMotion, opacity, translateY, countdownProgress, onTimeout]);

  if (!visible) return null;

  const widthInterpolated = countdownProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  const handleUndoPress = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    hapticLight();
    onUndo?.();
  };

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          bottom: Math.max(20, insets.bottom + 14),
        },
      ]}
    >
      <Animated.View
        style={[
          styles.bar,
          cardShadow,
          {
            backgroundColor: '#0F172A',
            borderRadius: radiusButton,
            opacity,
            transform: [{ translateY }],
          },
        ]}
      >
        <View style={styles.row}>
          <FontAwesome6 name="circle-info" size={14} color="#93C5FD" />
          <Text numberOfLines={2} style={styles.msgText}>
            {message}
          </Text>
          <Pressable
            onPress={handleUndoPress}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={undoLabel}
            style={({ pressed }) => [
              styles.undoBtn,
              isWeb ? styles.webPointer : null,
              {
                backgroundColor: colors.primary,
                opacity: pressed ? 0.82 : 1,
              },
            ]}
          >
            <FontAwesome6 name="rotate-left" size={11} color="#FFFFFF" />
            <Text style={styles.undoText}>{undoLabel}</Text>
          </Pressable>
        </View>

        {!reducedMotion ? (
          <View style={styles.track}>
            <Animated.View
              style={[
                styles.fill,
                {
                  width: widthInterpolated,
                  backgroundColor: colors.primary,
                },
              ]}
            />
          </View>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 1100,
  },
  bar: {
    width: '100%',
    maxWidth: 440,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 10,
  },
  msgText: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  undoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    minHeight: 34,
  },
  undoText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  webPointer: {
    cursor: 'pointer',
  },
  track: {
    height: 3,
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  fill: {
    height: '100%',
  },
});

export default UndoSnackbar;
