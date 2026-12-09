import { FontAwesome6 } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, Platform, Pressable, StyleSheet, Text } from 'react-native';
import { useAppSettings } from '../../../src/context/AppSettingsContext';
import { hapticLight } from '../../../src/utils/haptics';
import { USE_NATIVE_DRIVER, useReducedMotion } from '../../../src/utils/motion';

function BaseAppButton({
  label,
  onPress,
  icon,
  variant = 'primary',
  disabled = false,
  loading = false,
  status = 'idle',
  successLabel = null,
  compact = false,
  numberOfLines = 1,
  adjustsFontSizeToFit = false,
  minimumFontScale = 0.85,
  style,
  textStyle,
}) {
  const { colors, radiusButton, borderWidth, typography } = useAppSettings();
  const reducedMotion = useReducedMotion();
  const pressScale = useRef(new Animated.Value(1)).current;
  const checkPopScale = useRef(new Animated.Value(1)).current;

  const effectiveStatus = loading ? 'loading' : status;
  const isSuccess = effectiveStatus === 'success';
  const isLoading = effectiveStatus === 'loading';

  const variantMap = {
    primary: {
      bg: colors.primary,
      fg: colors.primaryText,
      border: colors.primary,
    },
    save: {
      bg: colors.success,
      fg: '#FFFFFF',
      border: colors.success,
    },
    secondary: {
      bg: colors.surfaceMuted,
      fg: colors.text,
      border: colors.border,
    },
    cancel: {
      bg: colors.surface,
      fg: colors.textSecondary,
      border: colors.border,
    },
    danger: {
      bg: colors.danger,
      fg: '#FFFFFF',
      border: colors.danger,
    },
    ghost: {
      bg: 'transparent',
      fg: colors.primary,
      border: 'transparent',
    },
  };

  const scheme = variantMap[variant] || variantMap.primary;
  const activeBg = isSuccess ? colors.success : scheme.bg;
  const activeFg = isSuccess ? '#FFFFFF' : scheme.fg;
  const activeBorder = isSuccess ? colors.success : scheme.border;
  const isDisabled = disabled || isLoading;

  useEffect(() => {
    if (!isSuccess || reducedMotion) {
      checkPopScale.setValue(1);
      return;
    }
    checkPopScale.setValue(0.75);
    Animated.spring(checkPopScale, {
      toValue: 1,
      friction: 6,
      tension: 180,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [isSuccess, reducedMotion, checkPopScale]);

  const handlePressIn = () => {
    if (isDisabled || isSuccess) return;
    hapticLight();
    if (reducedMotion) return;
    Animated.spring(pressScale, {
      toValue: 0.97,
      friction: 7,
      tension: 260,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  };

  const handlePressOut = () => {
    if (reducedMotion) {
      pressScale.setValue(1);
      return;
    }
    Animated.spring(pressScale, {
      toValue: 1,
      friction: 7,
      tension: 220,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  };

  const resolvedIcon = isSuccess ? 'check' : icon;
  const resolvedLabel = isSuccess && successLabel ? successLabel : label;

  return (
    <Animated.View style={[{ transform: [{ scale: pressScale }] }, style]}>
      <Pressable
        onPress={isSuccess ? undefined : onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={isDisabled}
        android_ripple={{ color: colors.accentSoft }}
        style={({ pressed }) => [
          styles.button,
          compact && styles.compactButton,
          Platform.OS === 'web' && !isDisabled ? styles.webPointer : null,
          {
            backgroundColor: isDisabled && !isSuccess ? colors.disabledBackground : activeBg,
            borderColor: isDisabled && !isSuccess ? colors.border : activeBorder,
            borderWidth: variant === 'ghost' ? 0 : borderWidth,
            borderRadius: radiusButton,
            opacity: pressed && !isDisabled && reducedMotion ? 0.86 : 1,
          },
        ]}
      >
        {isLoading ? (
          <ActivityIndicator size="small" color={activeFg} />
        ) : (
          <Animated.View
            style={[
              styles.content,
              isSuccess ? { transform: [{ scale: checkPopScale }] } : null,
            ]}
          >
            {resolvedIcon ? (
              <FontAwesome6 name={resolvedIcon} size={compact ? 14 : 15} color={activeFg} />
            ) : null}
            <Text
              numberOfLines={numberOfLines}
              adjustsFontSizeToFit={adjustsFontSizeToFit}
              minimumFontScale={adjustsFontSizeToFit ? minimumFontScale : undefined}
              style={[
                styles.label,
                compact && styles.compactLabel,
                {
                  color: isDisabled && !isSuccess ? colors.textMuted : activeFg,
                  fontWeight: typography.labelWeight,
                  letterSpacing: typography.letterSpacing,
                },
                textStyle,
              ]}
            >
              {resolvedLabel}
            </Text>
          </Animated.View>
        )}
      </Pressable>
    </Animated.View>
  );
}

export function PrimaryButton(props) {
  return <BaseAppButton {...props} variant="primary" />;
}

export function SaveButton(props) {
  return <BaseAppButton {...props} variant="save" />;
}

export function SecondaryButton(props) {
  return <BaseAppButton {...props} variant="secondary" />;
}

export function CancelButton(props) {
  return <BaseAppButton {...props} variant="cancel" />;
}

export function DangerButton(props) {
  return <BaseAppButton {...props} variant="danger" />;
}

export function GhostButton(props) {
  return <BaseAppButton {...props} variant="ghost" />;
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  compactButton: {
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  webPointer: {
    cursor: 'pointer',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    maxWidth: '100%',
  },
  label: {
    fontSize: 15,
    flexShrink: 1,
  },
  compactLabel: {
    fontSize: 13,
  },
});
