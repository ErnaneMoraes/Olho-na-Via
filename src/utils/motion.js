import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform } from 'react-native';
import { hapticError } from './haptics';

export const USE_NATIVE_DRIVER = Platform.OS !== 'web';

export const MOTION_DURATION = {
  fast: 160,
  normal: 240,
  modalIn: 250,
  modalOut: 180,
  celebration: 360,
  staggerStep: 35,
  maxStaggerItems: 6,
};

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let active = true;

    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia) {
      const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
      if (active) setReduced(Boolean(mql.matches));
      const handleWebChange = (event) => {
        if (active) setReduced(Boolean(event?.matches));
      };
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', handleWebChange);
        return () => {
          active = false;
          mql.removeEventListener('change', handleWebChange);
        };
      }
      return () => {
        active = false;
      };
    }

    if (AccessibilityInfo && typeof AccessibilityInfo.isReduceMotionEnabled === 'function') {
      AccessibilityInfo.isReduceMotionEnabled()
        .then((enabled) => {
          if (active) setReduced(Boolean(enabled));
        })
        .catch(() => {});
    }

    const sub =
      AccessibilityInfo && typeof AccessibilityInfo.addEventListener === 'function'
        ? AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
            if (active) setReduced(Boolean(enabled));
          })
        : null;

    return () => {
      active = false;
      sub?.remove?.();
    };
  }, []);

  return reduced;
}

export function useShakeAnimation() {
  const reducedMotion = useReducedMotion();
  const translateX = useRef(new Animated.Value(0)).current;
  const activeAnimRef = useRef(null);

  const triggerShake = useCallback(() => {
    hapticError();
    if (reducedMotion) {
      translateX.setValue(0);
      return;
    }

    if (activeAnimRef.current) {
      activeAnimRef.current.stop();
    }
    translateX.setValue(0);

    const anim = Animated.sequence([
      Animated.timing(translateX, {
        toValue: -8,
        duration: 50,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateX, {
        toValue: 8,
        duration: 60,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateX, {
        toValue: -5,
        duration: 55,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateX, {
        toValue: 5,
        duration: 55,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateX, {
        toValue: 0,
        duration: 60,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]);

    activeAnimRef.current = anim;
    anim.start(() => {
      activeAnimRef.current = null;
    });
  }, [reducedMotion, translateX]);

  useEffect(() => {
    return () => {
      activeAnimRef.current?.stop?.();
    };
  }, []);

  return {
    shakeStyle: { transform: [{ translateX }] },
    triggerShake,
  };
}

export function useModalScaleIn(visible) {
  const reducedMotion = useReducedMotion();
  const opacity = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const scale = useRef(new Animated.Value(visible ? 1 : 0.94)).current;
  const translateY = useRef(new Animated.Value(visible ? 0 : 12)).current;

  useEffect(() => {
    if (!visible) {
      opacity.setValue(0);
      scale.setValue(0.94);
      translateY.setValue(12);
      return undefined;
    }

    if (reducedMotion) {
      opacity.setValue(1);
      scale.setValue(1);
      translateY.setValue(0);
      return undefined;
    }

    opacity.setValue(0);
    scale.setValue(0.94);
    translateY.setValue(12);

    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: MOTION_DURATION.modalIn,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(scale, {
        toValue: 1,
        duration: MOTION_DURATION.modalIn,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: MOTION_DURATION.modalIn,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]);

    anim.start();
    return () => {
      anim.stop();
    };
  }, [visible, reducedMotion, opacity, scale, translateY]);

  return {
    animatedCardStyle: {
      opacity,
      transform: [{ translateY }, { scale }],
    },
  };
}

export function StaggeredItem({ index = 0, enabled = true, style, children }) {
  const reducedMotion = useReducedMotion();
  const skip = !enabled || reducedMotion || index >= MOTION_DURATION.maxStaggerItems;
  const opacity = useRef(new Animated.Value(skip ? 1 : 0)).current;
  const translateY = useRef(new Animated.Value(skip ? 0 : 10)).current;

  useEffect(() => {
    if (skip) {
      opacity.setValue(1);
      translateY.setValue(0);
      return undefined;
    }

    opacity.setValue(0);
    translateY.setValue(10);

    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 210,
        delay: index * MOTION_DURATION.staggerStep,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 210,
        delay: index * MOTION_DURATION.staggerStep,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]);

    anim.start();
    return () => {
      anim.stop();
    };
  }, [skip, index, opacity, translateY]);

  return (
    <Animated.View style={[{ opacity, transform: [{ translateY }] }, style]}>
      {children}
    </Animated.View>
  );
}
