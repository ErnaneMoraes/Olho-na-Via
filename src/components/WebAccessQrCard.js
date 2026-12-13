import { FontAwesome6 } from '@expo/vector-icons';
import React from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppSettings } from '../context/AppSettingsContext';

export const WEB_ACCESS_URL = 'https://ernanemoraes.github.io/Olho-na-Via/';

const WEB_ACCESS_QR_ROWS = [
  '11111110010001001111101111111',
  '10000010110111111010101000001',
  '10111010011100011001101011101',
  '10111010110101100100001011101',
  '10111010001010000001101011101',
  '10000010101000011000001000001',
  '11111110101010101010101111111',
  '00000000000010101011100000000',
  '11111011111011000101010101010',
  '11110101010001001111011110001',
  '01111110010110110010101110000',
  '11100001111100110011011011010',
  '11101011010100100100100001100',
  '00010100001010101001111110001',
  '00000110011001110000100001100',
  '11111000100010011000100100010',
  '10010111111011100100000001100',
  '10111000110001001011111110101',
  '10001011001110011110101000100',
  '10100001001100101010000010010',
  '10000010010101100110111110111',
  '00000000100010011110100011111',
  '11111110111000011101101011100',
  '10000010001010101011100010001',
  '10111010111011000100111110111',
  '10111010100001000110100101111',
  '10111010100111111010011111110',
  '10000010101100101001101111010',
  '11111110110110000101001110100',
];

export function WebAccessQrCard() {
  const { colors, radiusInput } = useAppSettings();

  return (
    <View style={styles.container}>
      <View
        style={[styles.qrWrapper, { borderColor: colors.border, borderRadius: radiusInput }]}
        accessibilityLabel="QR Code para acessar o Olho na Via no celular"
      >
        <View style={styles.qrGrid}>
          {WEB_ACCESS_QR_ROWS.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.qrRow}>
              {row.split('').map((cell, colIndex) => (
                <View
                  key={colIndex}
                  style={[
                    styles.qrCell,
                    { backgroundColor: cell === '1' ? '#111827' : '#FFFFFF' },
                  ]}
                />
              ))}
            </View>
          ))}
        </View>
      </View>

      <Pressable
        onPress={() => Linking.openURL(WEB_ACCESS_URL).catch(() => {})}
        accessibilityRole="link"
        accessibilityLabel="Abrir link do Olho na Via"
        style={({ pressed }) => [
          styles.webLinkPill,
          {
            backgroundColor: colors.accentSoft,
            borderColor: colors.primary,
            borderRadius: radiusInput,
            opacity: pressed ? 0.8 : 1,
          },
          Platform.OS === 'web' ? { cursor: 'pointer' } : null,
        ]}
      >
        <FontAwesome6 name="link" size={12} color={colors.primary} />
        <Text style={[styles.webLinkText, { color: colors.primary }]} selectable>
          {WEB_ACCESS_URL}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    gap: 10,
  },
  qrWrapper: {
    backgroundColor: '#FFFFFF',
    padding: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrGrid: {
    flexDirection: 'column',
  },
  qrRow: {
    flexDirection: 'row',
  },
  qrCell: {
    width: 4,
    height: 4,
  },
  webLinkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    gap: 7,
    maxWidth: '100%',
  },
  webLinkText: {
    fontSize: 12,
    fontWeight: '700',
    textDecorationLine: 'underline',
    flexShrink: 1,
  },
});

export default WebAccessQrCard;
