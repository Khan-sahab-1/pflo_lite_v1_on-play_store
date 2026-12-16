import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { productsStockApi } from '../api/stock';
import { getErrorMessage } from '../api/client';
import { uomLabel } from '../utils/textFormat';
import { formatDate } from '../utils/dateUtils';
import { colors, radius, spacing, shadows, typography } from '../theme/theme';
import StateBadge from './StateBadge';
import { navigate } from '../navigation/navigationRef';

// code start by jamshed ali - Odoo Product Move History Modal (Incoming & Outgoing)
export default function ProductMoveHistoryModal({
  visible,
  productId,
  product,
  initialDirection = 'all',
  onClose,
}) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [direction, setDirection] = useState(initialDirection || 'all');
  const [stateFilter, setStateFilter] = useState('all');

  useEffect(() => {
    if (visible) {
      setDirection(initialDirection || 'all');
      setStateFilter('all');
    }
  }, [visible, initialDirection]);

  useEffect(() => {
    if (!visible || !productId) {
      setData(null);
      setError(null);
      return;
    }

    let active = true;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await productsStockApi.getMoveHistory(productId);
        if (active) setData(res);
      } catch (e) {
        if (active) setError(getErrorMessage(e));
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [visible, productId]);

  const toText = v =>
    v == null
      ? null
      : typeof v === 'object'
        ? v.name ?? v.label ?? null
        : String(v);

  const rawProd = data?.product || product || {};
  const prodName = toText(rawProd.name) || 'Product';
  const prodSku = toText(rawProd.sku);
  const prodUom = uomLabel(toText(rawProd.uom) || toText(rawProd.uomId), null) || 'Units';

  const summary = data?.summary || {
    totalOnHand: Number(product?.onHandQuantity ?? 0),
    totalIncoming: 0,
    totalOutgoing: 0,
    pendingIncoming: 0,
    pendingOutgoing: 0,
    incomingCount: 0,
    outgoingCount: 0,
    internalCount: 0,
    totalMoves: 0,
  };

  const allMoves = data?.moves || [];
  const filteredMoves = allMoves.filter(m => {
    if (direction !== 'all' && m.direction !== direction) return false;
    if (stateFilter === 'done' && m.state !== 'done') return false;
    if (
      stateFilter === 'pending' &&
      !['confirmed', 'partially_available', 'assigned', 'draft'].includes(m.state)
    ) {
      return false;
    }
    return true;
  });

  const openPicking = pickingId => {
    if (!pickingId) return;
    onClose?.();
    setTimeout(() => navigate('PickingDetail', { id: pickingId }), 280);
  };

  const directionMeta = dir => {
    if (dir === 'incoming') {
      return {
        badge: '↓ IN',
        sign: '+',
        pillStyle: styles.dirInPill,
        textStyle: styles.dirInText,
        qtyStyle: styles.qtyIn,
      };
    }
    if (dir === 'outgoing') {
      return {
        badge: '↑ OUT',
        sign: '-',
        pillStyle: styles.dirOutPill,
        textStyle: styles.dirOutText,
        qtyStyle: styles.qtyOut,
      };
    }
    return {
      badge: '⇄ INT',
      sign: '',
      pillStyle: styles.dirIntPill,
      textStyle: styles.dirIntText,
      qtyStyle: styles.qtyInt,
    };
  };

  const dirTabs = [
    { key: 'all', label: `All (${summary.totalMoves})` },
    { key: 'incoming', label: `Incoming (${summary.incomingCount})` },
    { key: 'outgoing', label: `Outgoing (${summary.outgoingCount})` },
    ...(summary.internalCount > 0
      ? [{ key: 'internal', label: `Internal (${summary.internalCount})` }]
      : []),
  ];

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
        <View style={styles.header}>
          <View style={styles.flex1}>
            <Text style={styles.headerTitle}>Product Move History</Text>
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {prodName}
              {prodSku ? ` · ${prodSku}` : ''}
            </Text>
          </View>
          <TouchableOpacity
            onPress={onClose}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            style={styles.closeBtn}>
            <Text style={styles.closeBtnText}>Done</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          {/* Summary KPI Strip */}
          <View style={styles.kpiRow}>
            <TouchableOpacity
              style={[
                styles.kpiCard,
                styles.kpiInCard,
                direction === 'incoming' && styles.kpiInActive,
              ]}
              activeOpacity={0.75}
              onPress={() =>
                setDirection(d => (d === 'incoming' ? 'all' : 'incoming'))
              }>
              <Text style={styles.kpiLabel}>Incoming (In)</Text>
              <Text style={[styles.kpiVal, styles.kpiInVal]}>
                +{summary.totalIncoming}
              </Text>
              <Text style={styles.kpiSub}>
                {summary.pendingIncoming > 0
                  ? `+${summary.pendingIncoming} pending`
                  : prodUom}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.kpiCard,
                styles.kpiOutCard,
                direction === 'outgoing' && styles.kpiOutActive,
              ]}
              activeOpacity={0.75}
              onPress={() =>
                setDirection(d => (d === 'outgoing' ? 'all' : 'outgoing'))
              }>
              <Text style={styles.kpiLabel}>Outgoing (Out)</Text>
              <Text style={[styles.kpiVal, styles.kpiOutVal]}>
                -{summary.totalOutgoing}
              </Text>
              <Text style={styles.kpiSub}>
                {summary.pendingOutgoing > 0
                  ? `${summary.pendingOutgoing} pending`
                  : prodUom}
              </Text>
            </TouchableOpacity>

            <View style={[styles.kpiCard, styles.kpiNetCard]}>
              <Text style={styles.kpiLabel}>On Hand</Text>
              <Text style={[styles.kpiVal, styles.kpiNetVal]}>
                {summary.totalOnHand}
              </Text>
              <Text style={styles.kpiSub}>{prodUom}</Text>
            </View>
          </View>

          {/* Direction Tabs */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.filterScroll}
            contentContainerStyle={styles.filterRow}>
            {dirTabs.map(t => {
              const active = direction === t.key;
              return (
                <TouchableOpacity
                  key={t.key}
                  style={[styles.filterChip, active && styles.filterChipActive]}
                  onPress={() => setDirection(t.key)}
                  activeOpacity={0.75}>
                  <Text
                    style={[
                      styles.filterChipText,
                      active && styles.filterChipTextActive,
                    ]}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* State Quick Chips */}
          <View style={styles.stateChipRow}>
            {[
              { key: 'all', label: 'All Status' },
              { key: 'done', label: 'Done Only' },
              { key: 'pending', label: 'Pending / Ready' },
            ].map(st => {
              const active = stateFilter === st.key;
              return (
                <TouchableOpacity
                  key={st.key}
                  style={[styles.stateChip, active && styles.stateChipActive]}
                  onPress={() => setStateFilter(st.key)}
                  activeOpacity={0.75}>
                  <Text
                    style={[
                      styles.stateChipText,
                      active && styles.stateChipTextActive,
                    ]}>
                    {st.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {loading ? (
            <View style={styles.loaderBox}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.loaderText}>Loading stock moves...</Text>
            </View>
          ) : filteredMoves.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyIcon}>⇄</Text>
              <Text style={styles.emptyTitle}>No Stock Moves Found</Text>
              <Text style={styles.emptyDesc}>
                No {direction !== 'all' ? `${direction} ` : ''}moves match this filter yet.
              </Text>
            </View>
          ) : (
            filteredMoves.map(m => {
              const meta = directionMeta(m.direction);
              return (
                <TouchableOpacity
                  key={m.id}
                  style={[styles.moveCard, shadows.sm]}
                  activeOpacity={m.pickingId ? 0.75 : 1}
                  disabled={!m.pickingId}
                  onPress={() => openPicking(m.pickingId)}>
                  <View style={styles.moveTopRow}>
                    <View style={[styles.dirPill, meta.pillStyle]}>
                      <Text style={[styles.dirPillText, meta.textStyle]}>
                        {meta.badge}
                      </Text>
                    </View>
                    <View style={styles.flex1}>
                      <Text style={styles.moveRef} numberOfLines={1}>
                        {m.reference}
                        {m.origin ? ` · ${m.origin}` : ''}
                      </Text>
                      {m.partnerName ? (
                        <Text style={styles.movePartner} numberOfLines={1}>
                          {m.partnerName}
                        </Text>
                      ) : null}
                    </View>
                    <View style={styles.qtyWrap}>
                      <Text style={[styles.moveQty, meta.qtyStyle]}>
                        {meta.sign}
                        {m.quantity} {prodUom}
                      </Text>
                      {m.date ? (
                        <Text style={styles.moveDate}>{formatDate(m.date)}</Text>
                      ) : null}
                    </View>
                  </View>

                  <View style={styles.routeRow}>
                    <Text style={styles.routeText} numberOfLines={2}>
                      {m.sourceLocation} → {m.destLocation}
                    </Text>
                  </View>

                  <View style={styles.moveFooterRow}>
                    <StateBadge
                      state={m.state}
                      label={m.state === 'confirmed' ? 'Waiting' : undefined}
                    />
                    {m.pickingId ? (
                      <Text style={styles.openLink}>Open Transfer ›</Text>
                    ) : (
                      <Text style={styles.directTag}>Direct Stock Move</Text>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex1: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: {
    ...typography.h3,
    color: colors.text,
    fontSize: 16,
  },
  headerSubtitle: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  closeBtn: {
    backgroundColor: colors.surfaceSubtle,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.md,
  },
  closeBtnText: {
    ...typography.button,
    color: colors.primary,
    fontSize: 13,
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  kpiCard: {
    flex: 1,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    borderWidth: 1,
  },
  kpiInCard: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  kpiInActive: {
    borderColor: '#16A34A',
    borderWidth: 2,
  },
  kpiOutCard: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  kpiOutActive: {
    borderColor: '#DC2626',
    borderWidth: 2,
  },
  kpiNetCard: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.border,
  },
  kpiLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  kpiVal: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 2,
  },
  kpiInVal: {
    color: '#15803D',
  },
  kpiOutVal: {
    color: '#B91C1C',
  },
  kpiNetVal: {
    color: colors.primary,
  },
  kpiSub: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  filterScroll: {
    flexGrow: 0,
    marginBottom: spacing.sm,
  },
  filterRow: {
    flexDirection: 'row',
    gap: spacing.xs + 2,
  },
  filterChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 3,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterChipText: {
    ...typography.captionBold,
    color: colors.textMuted,
  },
  filterChipTextActive: {
    color: colors.textInverted,
  },
  stateChipRow: {
    flexDirection: 'row',
    gap: spacing.xs + 2,
    marginBottom: spacing.md,
  },
  stateChip: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: radius.xs,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stateChipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  stateChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  stateChipTextActive: {
    color: colors.primary,
  },
  errorBox: {
    backgroundColor: colors.dangerSoft,
    borderRadius: radius.sm,
    padding: spacing.sm + 2,
    marginBottom: spacing.md,
  },
  errorText: {
    ...typography.caption,
    color: colors.danger,
  },
  loaderBox: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
  },
  loaderText: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: spacing.sm,
  },
  emptyBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: 'center',
  },
  emptyIcon: {
    fontSize: 28,
    color: colors.textMuted,
    marginBottom: spacing.xs,
  },
  emptyTitle: {
    ...typography.h3,
    color: colors.text,
  },
  emptyDesc: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 4,
    textAlign: 'center',
  },
  moveCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  moveTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  dirPill: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.xs,
    borderWidth: 1,
    marginTop: 1,
  },
  dirInPill: {
    backgroundColor: '#DCFCE7',
    borderColor: '#86EFAC',
  },
  dirOutPill: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
  },
  dirIntPill: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.border,
  },
  dirPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  dirInText: {
    color: '#166534',
  },
  dirOutText: {
    color: '#991B1B',
  },
  dirIntText: {
    color: colors.primary,
  },
  moveRef: {
    ...typography.bodyBold,
    fontSize: 13,
    color: colors.text,
  },
  movePartner: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 1,
  },
  qtyWrap: {
    alignItems: 'flex-end',
  },
  moveQty: {
    ...typography.bodyBold,
    fontSize: 14,
  },
  qtyIn: {
    color: '#15803D',
  },
  qtyOut: {
    color: '#B91C1C',
  },
  qtyInt: {
    color: colors.primary,
  },
  moveDate: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  routeRow: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    marginTop: spacing.sm,
  },
  routeText: {
    fontSize: 12,
    color: colors.text,
  },
  moveFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  openLink: {
    ...typography.captionBold,
    color: colors.primary,
  },
  directTag: {
    fontSize: 11,
    color: colors.textMuted,
  },
});
// code end by jamshed ali
