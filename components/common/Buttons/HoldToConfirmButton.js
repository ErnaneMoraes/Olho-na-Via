import { FontAwesome6 } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppSettings } from '../../../src/context/AppSettingsContext';
import { hapticWarning } from '../../../src/utils/haptics';
import { useReducedMotion } from '../../../src/utils/motion';

export function HoldToConfirmButton({
  label = 'Segure para confirmar',
  holdingLabel = 'Segure para confirmar...',
  icon = 'trash',
  holdDurationMs = 1200,
  disabled = false,
  loading = false,
  compact = false,
  onConfirm,
  style,
}) {
  const { colors, isDark, radiusButton, borderWidth, typography } = useAppSettings();
  const reducedMotion = useReducedMotion();
  const fillProgress = useRef(new Animated.Value(0)).current;
  const activeAnimRef = useRef(null);
  const completedRef = useRef(false);
  const [holding, setHolding] = useState(false);

  const isDisabled = disabled || loading;

  useEffect(() => {
    return () => {
      activeAnimRef.current?.stop?.();
    };
  }, []);

  const handlePressIn = () => {
    if (isDisabled) return;
    completedRef.current = false;
    setHolding(true);
    hapticWarning();

    if (activeAnimRef.current) {
      activeAnimRef.current.stop();
    }
    fillProgress.setValue(0);

    const anim = Animated.timing(fillProgress, {
      toValue: 1,
      duration: holdDurationMs,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    activeAnimRef.current = anim;
    anim.start(({ finished }) => {
      activeAnimRef.current = null;
      if (finished && !completedRef.current) {
        completedRef.current = true;
        setHolding(false);
        hapticWarning();
        onConfirm?.();
      }
    });
  };

  const handlePressOut = () => {
    if (completedRef.current) return;
    setHolding(false);
    if (activeAnimRef.current) {
      activeAnimRef.current.stop();
      activeAnimRef.current = null;
    }
    Animated.timing(fillProgress, {
      toValue: 0,
      duration: reducedMotion ? 0 : 140,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  };

  const fillWidth = fillProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  const baseBg = isDisabled
    ? colors.disabledBackground
    : isDark
      ? 'rgba(220, 38, 38, 0.18)'
      : '#FEF2F2';
  const borderColor = isDisabled ? colors.border : colors.danger;
  const fgColor = isDisabled ? colors.textMuted : holding ? '#FFFFFF' : colors.danger;

  return (
    <Pressable
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={`${label}. Mantenha pressionado para confirmar.`}
      style={[
        styles.button,
        compact && styles.compactButton,
        Platform.OS === 'web' && !isDisabled ? styles.webPointer : null,
        {
          backgroundColor: baseBg,
          borderColor,
          borderWidth,
          borderRadius: radiusButton,
        },
        style,
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.fillOverlay,
          {
            width: fillWidth,
            backgroundColor: colors.danger,
          },
        ]}
      />

      {loading ? (
        <ActivityIndicator size="small" color={colors.danger} />
      ) : (
        <View style={styles.content}>
          {icon ? <FontAwesome6 name={icon} size={compact ? 13 : 14} color={fgColor} /> : null}
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.82}
            style={[
              styles.label,
              compact && styles.compactLabel,
              {
                color: fgColor,
                fontWeight: typography.labelWeight,
                letterSpacing: typography.letterSpacing,
              },
            ]}
          >
            {holding ? holdingLabel : label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  compactButton: {
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  webPointer: {
    cursor: 'pointer',
  },
  fillOverlay: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    opacity: 0.92,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    zIndex: 2,
    maxWidth: '100%',
  },
  label: {
    fontSize: 14,
    flexShrink: 1,
  },
  compactLabel: {
    fontSize: 12.5,
  },
});

export default HoldToConfirmButton;
