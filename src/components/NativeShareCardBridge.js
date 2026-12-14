import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import {
  buildEpicGoldCardHtml,
  registerNativeShareCardRenderer,
} from '../utils/shareCardGenerator';

/**
 * Ponte oculta em WebView (apenas iOS/Android nativo) para gerar PNG 1080x1080
 * do cartão Pódio Épico Dourado usando a mesma função Canvas 2D da Web.
 */
export function NativeShareCardBridge() {
  const [renderJob, setRenderJob] = useState(null);
  const pendingRef = useRef(null);

  useEffect(() => {
    if (Platform.OS === 'web') return undefined;

    registerNativeShareCardRenderer((cardData) => {
      return new Promise((resolve) => {
        if (pendingRef.current?.timer) {
          clearTimeout(pendingRef.current.timer);
          pendingRef.current.resolve(null);
        }
        const timer = setTimeout(() => {
          if (pendingRef.current) {
            pendingRef.current.resolve(null);
            pendingRef.current = null;
          }
          setRenderJob(null);
        }, 6000);

        pendingRef.current = { resolve, timer };
        setRenderJob({
          key: `${Date.now()}_${Math.random()}`,
          html: buildEpicGoldCardHtml(cardData),
        });
      });
    });

    return () => {
      registerNativeShareCardRenderer(null);
      if (pendingRef.current?.timer) {
        clearTimeout(pendingRef.current.timer);
      }
      pendingRef.current = null;
    };
  }, []);

  if (Platform.OS === 'web' || !renderJob) {
    return null;
  }

  return (
    <View pointerEvents="none" style={styles.hiddenWrap}>
      <WebView
        key={renderJob.key}
        originWhitelist={['*']}
        source={{ html: renderJob.html }}
        javaScriptEnabled
        onMessage={(event) => {
          const raw = String(event?.nativeEvent?.data || '');
          const current = pendingRef.current;
          pendingRef.current = null;
          if (current?.timer) clearTimeout(current.timer);
          setRenderJob(null);

          if (!current) return;
          if (raw.startsWith('data:image/png;base64,')) {
            current.resolve(raw.slice('data:image/png;base64,'.length));
          } else {
            current.resolve(null);
          }
        }}
        onError={() => {
          const current = pendingRef.current;
          pendingRef.current = null;
          if (current?.timer) clearTimeout(current.timer);
          setRenderJob(null);
          current?.resolve(null);
        }}
        style={styles.webview}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hiddenWrap: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    left: -100,
    top: -100,
    overflow: 'hidden',
  },
  webview: {
    width: 1,
    height: 1,
    backgroundColor: 'transparent',
  },
});
