import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import ScreenContainer from '../../../components/ScreenContainer';
import Button from '../../../components/Button';
import { EmptyState, ErrorBanner, LoadingOverlay } from '../../../components/Feedback';
import { getErrorMessage } from '../../../api/client';
import { EXPORT_MODE_LABELS, tallyApi } from '../../../api/tally';
import { formatDate } from '../../../utils/dateUtils';
import { colors, radius, shadows, spacing, typography } from '../../../theme/theme';

const formatDateTime = value => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString();
};

function RunCard({ run, onConfirm, busy }) {
  const confirmed = run.status === 'confirmed';
  // code start by jamshed ali - show proper label & counts for Accounting Masters, Vouchers & Product Masters
  const isAccount = run.type === 'account_masters';
  const isVoucher = run.type === 'vouchers';
  const typeLabel = isVoucher ? 'Vouchers' : isAccount ? 'Accounting Masters' : 'Product Masters';
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{run.tallyCompanyName}</Text>
        <View style={[styles.badge, confirmed ? styles.badgeOk : styles.badgePending]}>
          <Text style={[styles.badgeText, confirmed ? styles.badgeTextOk : styles.badgeTextPending]}>
            {confirmed ? 'Imported' : 'Exported'}
          </Text>
        </View>
      </View>
      <Text style={styles.meta}>
        {typeLabel} · {formatDateTime(run.createdAt)} · {EXPORT_MODE_LABELS[run.mode] || run.mode}
      </Text>
      {run.fromDate || run.toDate ? (
        <Text style={styles.meta}>
          Dates: {run.fromDate ? formatDate(run.fromDate) : 'any'} → {run.toDate ? formatDate(run.toDate) : 'any'}
        </Text>
      ) : null}
      <Text style={styles.counts}>
        {isVoucher
          ? `${run.itemCount} voucher(s)`
          : isAccount
            ? `${run.groupCount} group(s) · ${run.itemCount} ledger(s)`
            : `${run.unitCount} unit(s) · ${run.groupCount} group(s) · ${run.itemCount} item(s)`}
        {run.skippedCount ? ` · ${run.skippedCount} skipped` : ''}
      </Text>
      {/* code end by jamshed ali */}
      {confirmed ? (
        <Text style={styles.meta}>Imported on {formatDateTime(run.confirmedAt)}</Text>
      ) : (
        <Button
          title="Mark as imported in Tally"
          onPress={() => onConfirm(run)}
          loading={busy}
          variant="secondary"
          size="sm"
          style={styles.confirm}
        />
      )}
    </View>
  );
}

export default function TallyExportHistoryScreen() {
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await tallyApi.listExports({ page: 1, limit: 50 });
      setRuns(Array.isArray(result?.data) ? result.data : []);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const confirm = run => {
    Alert.alert('Imported in Tally?', 'Mark this export as imported only after Tally showed no errors.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Yes, imported',
        onPress: async () => {
          setBusyId(run.id);
          try {
            const updated = await tallyApi.confirmExport(run.id);
            setRuns(prev => prev.map(r => (r.id === run.id ? updated : r)));
          } catch (e) {
            setError(getErrorMessage(e));
          } finally {
            setBusyId(null);
          }
        },
      },
    ]);
  };

  if (loading) return <LoadingOverlay label="Loading exports..." full />;

  return (
    <ScreenContainer>
      {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}
      <FlatList
        data={runs}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
          />
        }
        ListEmptyComponent={
          <EmptyState icon="📤" title="No exports yet" subtitle="Exports to Tally will be listed here." />
        }
        renderItem={({ item }) => <RunCard run={item} onConfirm={confirm} busy={busyId === item.id} />}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl * 2, flexGrow: 1 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { ...typography.h3, color: colors.text, flex: 1, marginRight: spacing.sm },
  badge: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 2 },
  badgeOk: { backgroundColor: colors.secondarySoft },
  badgePending: { backgroundColor: colors.amberSoft },
  badgeText: { ...typography.captionBold },
  badgeTextOk: { color: colors.secondary },
  badgeTextPending: { color: colors.amberText },
  meta: { ...typography.caption, color: colors.textMuted, marginTop: 4 },
  counts: { ...typography.body, color: colors.text, marginTop: spacing.xs },
  confirm: { marginTop: spacing.sm },
});
