import { FontAwesome6 } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SharedStyles } from '../../components/StyleSheet/Styles';
import { useAppSettings } from '../context/AppSettingsContext';
import { StaggeredItem, useModalScaleIn } from '../utils/motion';
import { ConfirmModal } from '../../components/common/ConfirmModal';
import { UndoSnackbar } from './UndoSnackbar';

export function NotificationsModal({
  visible,
  notifications = [],
  openingNotificationId = null,
  markingAllRead = false,
  undoAllReadVisible = false,
  undoDeleteVisible = false,
  undoDeleteType = 'single',
  onSelectNotification,
  onDeleteNotification,
  onClearAll,
  onMarkAllRead,
  onUndoMarkAllRead,
  onCommitMarkAllRead,
  onUndoDelete,
  onCommitDelete,
  onClose,
}) {
  const isWeb = Platform.OS === 'web';
  const [confirmClearAllVisible, setConfirmClearAllVisible] = useState(false);

  useEffect(() => {
    if (!visible) {
      setConfirmClearAllVisible(false);
    }
  }, [visible]);
  const { animatedCardStyle } = useModalScaleIn(visible);
  const {
    colors,
    isDark,
    radiusCard,
    radiusButton,
    borderWidth,
    cardShadow,
    typography,
  } = useAppSettings();

  const reportItems = useMemo(
    () =>
      (Array.isArray(notifications) ? notifications : []).filter(
        (item) => item && item.type !== 'ranking'
      ),
    [notifications]
  );

  const unreadCount = useMemo(
    () => reportItems.filter((item) => !item.is_read).length,
    [reportItems]
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <Animated.View
          style={[
            SharedStyles.contentContainer,
            styles.card,
            cardShadow,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderWidth,
              borderRadius: radiusCard,
              maxHeight: isWeb ? '88dvh' : '82%',
            },
            animatedCardStyle,
          ]}
        >
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <FontAwesome6 name="bell" size={16} color={colors.primary} />
              <Text numberOfLines={1} style={[styles.headerTitle, { color: colors.text }]}>
                Notificações
              </Text>
              {unreadCount > 0 ? (
                <View style={[styles.unreadCountPill, { backgroundColor: colors.primary }]}>
                  <Text style={[styles.unreadCountText, { color: colors.primaryText }]}>
                    {unreadCount} {unreadCount === 1 ? 'nova' : 'novas'}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.headerActions}>
              {reportItems.length > 0 && typeof onClearAll === 'function' ? (
                <Pressable
                  onPress={() => setConfirmClearAllVisible(true)}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Limpar todas as notificações"
                  style={({ pressed, hovered }) => [
                    styles.clearHeaderBtn,
                    isWeb ? styles.webPointer : null,
                    {
                      backgroundColor: colors.surfaceMuted,
                      opacity: pressed ? 0.78 : hovered ? 0.9 : 1,
                    },
                  ]}
                >
                  <FontAwesome6 name="trash-can" size={13} color={colors.textSecondary} />
                </Pressable>
              ) : null}

              <Pressable
                onPress={onClose}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Fechar notificações"
                style={({ pressed, hovered }) => [
                  styles.closeBtn,
                  isWeb ? styles.webPointer : null,
                  {
                    backgroundColor: colors.surfaceMuted,
                    opacity: pressed ? 0.8 : hovered ? 0.9 : 1,
                  },
                ]}
              >
                <FontAwesome6 name="xmark" size={15} color={colors.text} />
              </Pressable>
            </View>
          </View>

          {unreadCount > 0 && typeof onMarkAllRead === 'function' ? (
            <View style={styles.actionsBar}>
              <Pressable
                onPress={onMarkAllRead}
                disabled={markingAllRead}
                accessibilityRole="button"
                accessibilityLabel="Marcar todas como lidas"
                style={({ pressed, hovered }) => [
                  styles.markAllBtn,
                  isWeb ? styles.webPointer : null,
                  {
                    backgroundColor: colors.accentSoft,
                    borderColor: colors.primary,
                    borderRadius: radiusButton,
                    opacity: markingAllRead ? 0.6 : pressed ? 0.82 : hovered ? 0.92 : 1,
                  },
                ]}
              >
                <FontAwesome6 name="check-double" size={12} color={colors.primary} />
                <Text style={[styles.markAllBtnText, { color: colors.primary }]}>
                  {markingAllRead ? 'Marcando...' : 'Marcar todas como lidas'}
                </Text>
              </Pressable>
            </View>
          ) : null}

          <ScrollView
            style={styles.scrollArea}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
          >
            {reportItems.length === 0 ? (
              <View
                style={[
                  styles.emptyBox,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                    borderWidth: 1,
                    borderRadius: radiusCard,
                  },
                ]}
              >
                <FontAwesome6 name="circle-check" size={20} color={colors.success} />
                <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                  Nenhuma notificação de relato registrada ainda.
                </Text>
              </View>
            ) : (
              reportItems.map((item, idx) => {
                const isCommentNotif =
                  item.type === 'pothole_comment' || item.type === 'comment';
                const isStatusNotif = item.type === 'status';
                const isStreakNotif = item.type === 'streak';
                const isReplyNotif =
                  isCommentNotif &&
                  String(item.title || '').toLowerCase().includes('resposta');
                const isUnread = !item.is_read;

                return (
                  <StaggeredItem key={item.id} index={Math.min(idx, 8)}>
                    <Pressable
                      onPress={() => onSelectNotification?.(item)}
                    disabled={openingNotificationId === item.id}
                    style={({ pressed, hovered }) => [
                      styles.itemCard,
                      isWeb ? styles.webPointer : null,
                      {
                        backgroundColor: isUnread
                          ? isDark
                            ? 'rgba(37, 99, 235, 0.14)'
                            : colors.accentSoft
                          : colors.surfaceMuted,
                        borderColor: isUnread ? (isStreakNotif ? '#EF4444' : colors.primary) : colors.border,
                        borderWidth: isUnread ? 1.5 : 1,
                        borderRadius: radiusCard,
                        opacity: pressed ? 0.85 : hovered ? 0.94 : isUnread ? 1 : 0.86,
                      },
                    ]}
                  >
                    <View style={styles.itemTop}>
                      <View style={styles.itemBadgesLeft}>
                        <View
                          style={[
                            styles.typePill,
                            {
                              backgroundColor: isUnread ? colors.card : colors.background,
                            },
                          ]}
                        >
                          <FontAwesome6
                            name={
                              isStreakNotif
                                ? 'fire'
                                : isCommentNotif
                                  ? 'comment-dots'
                                  : isStatusNotif
                                    ? 'bell'
                                    : 'circle-check'
                            }
                            size={11}
                            color={
                              isStreakNotif
                                ? '#EF4444'
                                : isUnread
                                  ? colors.primary
                                  : colors.textSecondary
                            }
                          />
                          <Text
                            style={[
                              styles.typeText,
                              {
                                color: isStreakNotif
                                  ? '#EF4444'
                                  : isUnread
                                    ? colors.primary
                                    : colors.textSecondary,
                              },
                            ]}
                          >
                            {isStreakNotif
                              ? 'Ofensiva Diária'
                              : isCommentNotif
                                ? isReplyNotif
                                  ? 'Nova resposta'
                                  : 'Novo comentário'
                                : isStatusNotif
                                  ? 'Atividade / Status'
                                  : 'Revisão solicitada'}
                          </Text>
                        </View>

                        {isUnread ? (
                          <View style={[styles.statusBadge, { backgroundColor: colors.primary }]}>
                            <View style={styles.unreadDot} />
                            <Text style={[styles.statusBadgeText, { color: colors.primaryText }]}>
                              Nova
                            </Text>
                          </View>
                        ) : (
                          <View
                            style={[
                              styles.statusBadge,
                              {
                                backgroundColor: colors.background,
                                borderColor: colors.border,
                                borderWidth: 1,
                              },
                            ]}
                          >
                            <Text style={[styles.statusBadgeText, { color: colors.textMuted }]}>
                              Lida
                            </Text>
                          </View>
                        )}
                      </View>

                      <View style={styles.itemTopRight}>
                        <Text
                          style={[
                            styles.dateText,
                            { color: colors.textMuted, fontVariant: typography.fontVariant },
                          ]}
                        >
                          {item.createdAtFormatted}
                        </Text>
                        {typeof onDeleteNotification === 'function' ? (
                          <Pressable
                            onPress={(e) => {
                              e?.stopPropagation?.();
                              onDeleteNotification(item);
                            }}
                            hitSlop={10}
                            accessibilityRole="button"
                            accessibilityLabel="Excluir notificação"
                            style={({ pressed }) => [
                              styles.itemDeleteBtn,
                              isWeb ? styles.webPointer : null,
                              { opacity: pressed ? 0.6 : 0.8 },
                            ]}
                          >
                            <FontAwesome6 name="xmark" size={12} color={colors.textMuted} />
                          </Pressable>
                        ) : null}
                      </View>
                    </View>

                    <Text
                      style={[
                        styles.itemTitle,
                        {
                          color: colors.text,
                          fontWeight: isUnread ? '700' : '600',
                        },
                      ]}
                    >
                      {item.title}
                    </Text>

                    <Text style={[styles.itemBody, { color: colors.textSecondary }]}>
                      {item.body}
                    </Text>

                    <Text
                      style={[
                        styles.itemAction,
                        { color: isUnread ? colors.primary : colors.textSecondary },
                      ]}
                    >
                      {openingNotificationId === item.id
                        ? 'Abrindo relato...'
                        : isCommentNotif
                          ? 'Toque para abrir e ver o comentário'
                          : 'Toque para abrir e avaliar'}
                    </Text>
                    </Pressable>
                  </StaggeredItem>
                );
              })
            )}
          </ScrollView>
        </Animated.View>

        <UndoSnackbar
          visible={Boolean(undoAllReadVisible || undoDeleteVisible)}
          message={
            undoDeleteVisible
              ? undoDeleteType === 'all'
                ? 'Todas as notificações foram limpas'
                : 'Notificação removida'
              : 'Todas as notificações marcadas como lidas'
          }
          durationMs={4000}
          onUndo={undoDeleteVisible ? onUndoDelete : onUndoMarkAllRead}
          onTimeout={undoDeleteVisible ? onCommitDelete : onCommitMarkAllRead}
        />

        <ConfirmModal
          inline
          danger
          visible={confirmClearAllVisible}
          title="Limpar todas as notificações?"
          message="Esta ação removerá todas as notificações do histórico."
          icon="trash-can"
          confirmLabel="Limpar Tudo"
          cancelLabel="Cancelar"
          onConfirm={() => {
            setConfirmClearAllVisible(false);
            onClearAll?.();
          }}
          onCancel={() => setConfirmClearAllVisible(false)}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    padding: 18,
    gap: 12,
    width: '100%',
    maxWidth: 480,
  },
  webPointer: Platform.select({
    web: { cursor: 'pointer' },
    default: {},
  }),
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  clearHeaderBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  itemDeleteBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  unreadCountPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  unreadCountText: {
    fontSize: 11,
    fontWeight: '700',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionsBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  markAllBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  scrollArea: {
    flexShrink: 1,
  },
  listContent: {
    gap: 10,
    paddingBottom: 6,
  },
  emptyBox: {
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  emptyText: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  itemCard: {
    padding: 13,
    gap: 6,
  },
  itemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  itemBadgesLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
    flex: 1,
    minWidth: 0,
  },
  typePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    gap: 5,
  },
  typeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  unreadDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  dateText: {
    fontSize: 11,
    flexShrink: 0,
  },
  itemTitle: {
    fontSize: 14,
  },
  itemBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  itemAction: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
});

export default NotificationsModal;
