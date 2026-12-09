import { FontAwesome6 } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { PrimaryButton } from '../../components/common/Buttons';
import { APP_NAME } from '../constants/appVersion';
import { useAppSettings } from '../context/AppSettingsContext';

export const ONBOARDING_STORAGE_KEY = '@olhonavia:onboarding_completed';

const ONBOARDING_SLIDES = [
  {
    id: 'slide-map',
    icon: 'map-location-dot',
    badge: '1 de 3 • Mapa Colaborativo',
    title: 'Mapeie os problemas na via da sua cidade',
    description:
      'Veja no mapa os problemas na via reportados por motoristas e cidadãos em tempo real. Ao aproximar o zoom, os pinos mostram miniaturas das fotos para identificar o risco no trajeto.',
    tip: 'Dica: toque em qualquer marcador para abrir a foto completa e o histórico da via.',
  },
  {
    id: 'slide-safety',
    icon: 'camera',
    badge: '2 de 3 • Segurança e Captura no Celular',
    title: 'Fotografe apenas o problema na via pelo celular',
    description:
      'Nunca tire fotos enquanto dirige — estacione em local seguro antes de registrar. Os relatos funcionam pela câmera traseira no aplicativo Android ou no navegador do celular (bloqueado em computadores) e passam por revisão antes do envio.',
    tip: 'Proibido fotografar rostos, crianças, selfies, placas de veículos, números de casas ou conteúdo impróprio.',
  },
  {
    id: 'slide-lgpd',
    icon: 'shield-halved',
    badge: '3 de 3 • Privacidade e LGPD',
    title: 'Privacidade e proteção de dados (LGPD)',
    description:
      'Você pode publicar de forma anônima (exibindo "Usuário Anônimo" ao público) sempre que quiser. Também contamos com checagem automática de rostos e ferramenta de tarja escura com o dedo antes do envio.',
    tip: 'Use a ferramenta de tarja na revisão caso apareça alguma placa ou endereço ao fundo.',
  },
];

export function OnboardingScreen({ visible = true, onComplete, isReplay = false }) {
  const isWeb = Platform.OS === 'web';
  const { width: windowWidth } = useWindowDimensions();
  const { colors, borderWidth, cardShadow, typography } = useAppSettings();

  const listRef = useRef(null);
  const [carouselWidth, setCarouselWidth] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);

  const pageWidth =
    carouselWidth > 0 ? carouselWidth : Math.min(420, Math.round(windowWidth * 0.92));
  const isLastSlide = activeIndex === ONBOARDING_SLIDES.length - 1;

  useEffect(() => {
    if (visible) {
      setActiveIndex(0);
      setTimeout(() => {
        listRef.current?.scrollToOffset({ offset: 0, animated: false });
      }, 0);
    }
  }, [visible]);

  const finishOnboarding = async () => {
    if (!isReplay) {
      try {
        await AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, 'true');
      } catch {
        // Ignora erro pontual de escrita
      }
    }
    onComplete?.();
  };

  const goToSlide = (targetIndex) => {
    const clamped = Math.max(0, Math.min(ONBOARDING_SLIDES.length - 1, targetIndex));
    setActiveIndex(clamped);
    listRef.current?.scrollToOffset({
      offset: clamped * pageWidth,
      animated: true,
    });
  };

  const handleNext = () => {
    if (isLastSlide) {
      finishOnboarding();
      return;
    }
    goToSlide(activeIndex + 1);
  };

  const syncIndexFromScroll = (event) => {
    const offsetX = event?.nativeEvent?.contentOffset?.x ?? 0;
    const rawIndex = Math.round(offsetX / Math.max(1, pageWidth));
    const clamped = Math.max(0, Math.min(ONBOARDING_SLIDES.length - 1, rawIndex));
    setActiveIndex((prev) => (prev === clamped ? prev : clamped));
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={finishOnboarding}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={finishOnboarding}
          accessibilityLabel="Fechar tutorial"
        />

        <View
          style={[
            styles.modalCard,
            cardShadow,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth,
              maxHeight: isWeb ? '86dvh' : '85%',
            },
          ]}
        >
          {/* Topo compacto com marca e botão Fechar/Pular */}
          <View style={[styles.topRow, { borderBottomColor: colors.dividerColor }]}>
            <View style={styles.brandRow}>
              <View style={[styles.brandDot, { backgroundColor: colors.primary }]}>
                <FontAwesome6 name="road" size={13} color={colors.primaryText} />
              </View>
              <Text
                style={[
                  styles.brandName,
                  {
                    color: colors.text,
                    fontWeight: typography.headingWeight,
                    letterSpacing: typography.letterSpacing,
                  },
                ]}
              >
                {APP_NAME}
              </Text>
            </View>

            <Pressable
              onPress={finishOnboarding}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={isReplay ? 'Fechar tutorial' : 'Pular tutorial'}
              style={({ pressed, hovered }) => [
                styles.skipPill,
                isWeb ? styles.webPointer : null,
                {
                  backgroundColor: colors.surfaceMuted,
                  opacity: pressed ? 0.8 : hovered ? 0.9 : 1,
                },
              ]}
            >
              <Text style={[styles.skipText, { color: colors.textSecondary }]}>
                {isReplay ? 'Fechar' : 'Pular'}
              </Text>
            </Pressable>
          </View>

          {/* Carrossel horizontal de 3 slides */}
          <FlatList
            ref={listRef}
            data={ONBOARDING_SLIDES}
            keyExtractor={(item) => item.id}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            style={styles.carouselList}
            onLayout={(event) => {
              const nextWidth = Math.round(event.nativeEvent.layout.width);
              if (nextWidth > 0 && nextWidth !== carouselWidth) {
                setCarouselWidth(nextWidth);
              }
            }}
            onScroll={syncIndexFromScroll}
            scrollEventThrottle={16}
            onScrollEndDrag={syncIndexFromScroll}
            onMomentumScrollEnd={syncIndexFromScroll}
            getItemLayout={(_, index) => ({
              length: pageWidth,
              offset: pageWidth * index,
              index,
            })}
            renderItem={({ item }) => (
              <View style={[styles.slidePage, { width: pageWidth }]}>
                <View style={[styles.iconCircle, { backgroundColor: colors.accentSoft }]}>
                  <FontAwesome6 name={item.icon} size={32} color={colors.primary} />
                </View>

                <View style={[styles.stepPill, { backgroundColor: colors.accentSoft }]}>
                  <Text style={[styles.stepPillText, { color: colors.primary }]}>{item.badge}</Text>
                </View>

                <Text
                  style={[
                    styles.slideTitle,
                    {
                      color: colors.text,
                      fontWeight: typography.headingWeight,
                      letterSpacing: typography.letterSpacing,
                    },
                  ]}
                >
                  {item.title}
                </Text>

                <Text style={[styles.slideDescription, { color: colors.textSecondary }]}>
                  {item.description}
                </Text>

                <View
                  style={[
                    styles.tipBox,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.dividerColor,
                      borderWidth: 1,
                      borderRadius: 14,
                    },
                  ]}
                >
                  <FontAwesome6 name="circle-info" size={14} color={colors.primary} />
                  <Text style={[styles.tipText, { color: colors.textSecondary }]}>{item.tip}</Text>
                </View>
              </View>
            )}
          />

          {/* Indicadores de página e botão principal */}
          <View style={[styles.footer, { borderTopColor: colors.dividerColor }]}>
            <View style={styles.dotsRow}>
              {ONBOARDING_SLIDES.map((s, idx) => {
                const active = idx === activeIndex;
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => goToSlide(idx)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Ir para slide ${idx + 1} de ${ONBOARDING_SLIDES.length}`}
                    style={[
                      styles.dot,
                      isWeb ? styles.webPointer : null,
                      {
                        width: active ? 24 : 8,
                        backgroundColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  />
                );
              })}
            </View>

            <View style={styles.ctaWrap}>
              <PrimaryButton
                label={isLastSlide ? 'Começar' : 'Próximo'}
                icon={isLastSlide ? 'check' : 'arrow-right'}
                onPress={handleNext}
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 20,
  },
  modalCard: {
    width: '92%',
    maxWidth: 420,
    borderRadius: 24,
    overflow: 'hidden',
  },
  webPointer: Platform.select({
    web: { cursor: 'pointer' },
    default: {},
  }),
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandDot: {
    width: 28,
    height: 28,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    fontSize: 16,
  },
  skipPill: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 999,
  },
  skipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  carouselList: {
    flexGrow: 0,
    flexShrink: 1,
  },
  slidePage: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 14,
    alignItems: 'center',
    gap: 11,
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  stepPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  stepPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  slideTitle: {
    fontSize: 20,
    lineHeight: 26,
    textAlign: 'center',
  },
  slideDescription: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
  },
  tipBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 11,
    gap: 9,
    marginTop: 2,
  },
  tipText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  footer: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: 1,
    gap: 12,
    alignItems: 'center',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
  ctaWrap: {
    width: '100%',
  },
});

export default OnboardingScreen;
