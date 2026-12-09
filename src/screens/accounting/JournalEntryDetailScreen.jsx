import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import {
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePickerModal from 'react-native-modal-datetime-picker';
import ScreenContainer from '../../components/ScreenContainer';
import Button from '../../components/Button';
import StateBadge from '../../components/StateBadge';
import { ErrorBanner, LoadingOverlay } from '../../components/Feedback';
import { getErrorMessage } from '../../api/client';
import {
  displayMoveName,
  formatAmount,
  formatDateTime,
  isDraftName,
  journalEntriesApi,
  MOVE_TYPE_LABELS,
} from '../../api/journalEntries';
import { colors, radius, shadows, spacing, typography } from '../../theme/theme';
import { formatDate } from '../../utils/dateUtils';
import { navigationScreen } from '../../navigation/navigationScreen/navigationScreen';

const toISODate = d => {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

function InfoRow({ label, value }) {
  if (!value) return null;
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

export default function JournalEntryDetailScreen({ navigation, route }) {
  const id = route?.params?.id;
  const [move, setMove] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  // Reverse dialog: reversal date (default today) + optional reason.
  const [reverseOpen, setReverseOpen] = useState(false);
  const [reverseDate, setReverseDate] = useState(new Date());
  const [reverseReason, setReverseReason] = useState('');
  const [reverseDateVisible, setReverseDateVisible] = useState(false);

  const load = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      try {
        setError(null);
        setMove(await journalEntriesApi.get(id));
      } catch (e) {
        setError(getErrorMessage(e));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id],
  );

  useEffect(() => {
    // 'focus' also fires on first mount, so this covers the initial load.
    const unsub = navigation.addListener('focus', () => load(true));
    return unsub;
  }, [navigation, load]);

  useLayoutEffect(() => {
    navigation.setOptions({ title: move ? displayMoveName(move) : 'Journal Entry' });
  }, [navigation, move]);

  const run = async (key, fn, after) => {
    setBusy(key);
    setError(null);
    try {
      const res = await fn();
      if (after) after(res);
      else if (res?.id) setMove(res);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const confirm = (title, message, confirmText, onConfirm, destructive = false) =>
    Alert.alert(title, message, [
      { text: 'Back', style: 'cancel' },
      { text: confirmText, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
    ]);

  if (loading) {
    return (
      <ScreenContainer>
        <LoadingOverlay label="Loading journal entry..." />
      </ScreenContainer>
    );
  }

  if (!move) {
    return (
      <ScreenContainer>
        <ErrorBanner message={error || 'Journal entry not found'} />
      </ScreenContainer>
    );
  }

  const lines = move.lines || [];
  const totalDebit = lines.reduce((s, l) => s + Number(l.debit || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + Number(l.credit || 0), 0);
  const isManual = move.moveType === 'entry';
  const { state } = move;

  const openReverse = () => {
    setReverseDate(new Date());
    setReverseReason('');
    setReverseOpen(true);
  };

  const submitReverse = () => {
    setReverseOpen(false);
    run(
      'reverse',
      () =>
        journalEntriesApi.reverse(move.id, {
          date: toISODate(reverseDate),
          reason: reverseReason.trim() || undefined,
        }),
      reversal => navigation.push(navigationScreen.JOURNAL_ENTRY_DETAIL, { id: reversal.id }),
    );
  };

  // Main action, pinned to the bottom so it is visible right after saving.
  let primaryAction = null;
  if (isManual && state === 'draft') {
    primaryAction = (
      <Button
        title="Post Entry"
        icon="✓"
        loading={busy === 'post'}
        disabled={Boolean(busy)}
        onPress={() =>
          confirm('Post journal entry?', 'Posted entries update the ledger and can no longer be edited.', 'Post', () =>
            run('post', () => journalEntriesApi.post(move.id)),
          )
        }
      />
    );
  } else if (state === 'posted') {
    primaryAction = (
      <Button
        title="Reverse Entry"
        icon="↺"
        variant="outline"
        loading={busy === 'reverse'}
        disabled={Boolean(busy)}
        onPress={openReverse}
      />
    );
  }

  const actions = [];
  if (isManual && state === 'draft') {
    actions.push(
      <View key="row1" style={styles.btnRow}>
        <Button
          title="Edit"
          variant="outline"
          style={styles.flex}
          disabled={Boolean(busy)}
          onPress={() => navigation.navigate(navigationScreen.JOURNAL_ENTRY_FORM, { id: move.id })}
        />
        <Button
          title="Cancel Entry"
          variant="secondary"
          style={styles.flex}
          loading={busy === 'cancel'}
          disabled={Boolean(busy)}
          onPress={() =>
            confirm('Cancel journal entry?', 'The entry will be kept for audit but will not affect the ledger.', 'Cancel Entry', () =>
              run('cancel', () => journalEntriesApi.cancel(move.id)),
            )
          }
        />
      </View>,
    );
  }
  if (isManual && (state === 'posted' || state === 'cancelled')) {
    actions.push(
      <Button
        key="reset"
        title="Reset to Draft"
        variant="ghost"
        loading={busy === 'reset'}
        disabled={Boolean(busy)}
        onPress={() => run('reset', () => journalEntriesApi.resetToDraft(move.id))}
      />,
    );
  }
  if (isManual && state !== 'posted' && isDraftName(move.name)) {
    actions.push(
      <Button
        key="delete"
        title="Delete"
        variant="danger"
        loading={busy === 'delete'}
        disabled={Boolean(busy)}
        onPress={() =>
          confirm('Delete journal entry?', 'This cannot be undone.', 'Delete', () =>
            run('delete', () => journalEntriesApi.remove(move.id), () => navigation.goBack()),
            true,
          )
        }
      />,
    );
  }

  return (
    <ScreenContainer>
      {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}>
        {/* Summary */}
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={styles.flex}>
              <Text style={styles.typeLabel}>{MOVE_TYPE_LABELS[move.moveType] || 'Journal Entry'}</Text>
              <Text style={[styles.title, isDraftName(move.name) && styles.titleDraft]}>{displayMoveName(move)}</Text>
            </View>
            <StateBadge state={state} />
          </View>
          <Text style={styles.total}>{formatAmount(move.amountTotal || totalDebit)}</Text>

          <View style={styles.divider} />
          <InfoRow label="Journal" value={move.journal?.name} />
          <InfoRow label="Accounting Date" value={formatDate(move.date)} />
          <InfoRow label="Created Date" value={formatDateTime(move.createdAt)} />
          <InfoRow label="Partner" value={move.partner?.name} />
          <InfoRow label="Reference" value={move.ref} />
        </View>

        {!isManual ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>
              ℹ️ This entry was generated automatically from a {MOVE_TYPE_LABELS[move.moveType]?.toLowerCase() || 'document'}.
              Manage it from its source document.
            </Text>
          </View>
        ) : null}

        {/* Lines */}
        <Text style={styles.sectionTitle}>Journal Items</Text>
        <View style={styles.card}>
          <View style={[styles.lineRow, styles.lineHead]}>
            <Text style={[styles.colAccount, styles.headText]}>Account</Text>
            <Text style={[styles.colAmt, styles.headText]}>Debit</Text>
            <Text style={[styles.colAmt, styles.headText]}>Credit</Text>
          </View>
          {lines.map(l => (
            <View key={l.id} style={styles.lineRow}>
              <View style={styles.colAccount}>
                <Text style={styles.accountName} numberOfLines={2}>
                  {l.account ? `${l.account.code} ${l.account.name}` : 'Account'}
                </Text>
                {l.name ? <Text style={styles.lineLabel} numberOfLines={2}>{l.name}</Text> : null}
                {l.partner?.name ? <Text style={styles.lineLabel}>👤 {l.partner.name}</Text> : null}
                {l.againstMove?.name ? <Text style={styles.lineLabel}>🔗 Against {l.againstMove.name}</Text> : null}
              </View>
              <Text style={[styles.colAmt, styles.amt, Number(l.debit) === 0 && styles.amtZero]}>
                {Number(l.debit) ? formatAmount(l.debit) : '—'}
              </Text>
              <Text style={[styles.colAmt, styles.amt, Number(l.credit) === 0 && styles.amtZero]}>
                {Number(l.credit) ? formatAmount(l.credit) : '—'}
              </Text>
            </View>
          ))}
          <View style={[styles.lineRow, styles.totalRow]}>
            <Text style={[styles.colAccount, styles.totalText]}>Total</Text>
            <Text style={[styles.colAmt, styles.amt, styles.totalText]}>{formatAmount(totalDebit)}</Text>
            <Text style={[styles.colAmt, styles.amt, styles.totalText]}>{formatAmount(totalCredit)}</Text>
          </View>
        </View>

        {actions.length ? <View style={styles.actions}>{actions}</View> : null}
      </ScrollView>

      {primaryAction ? <View style={styles.footer}>{primaryAction}</View> : null}

      {/* Hidden while the calendar is open: iOS can't show two modals at once. */}
      <Modal
        visible={reverseOpen && !reverseDateVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setReverseOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Reverse Entry</Text>
            <Text style={styles.modalText}>
              A new posted entry with debits and credits swapped will be created.
            </Text>

            <Text style={styles.modalLabel}>Reversal Date *</Text>
            <TouchableOpacity
              style={styles.modalInput}
              onPress={() => setReverseDateVisible(true)}
              activeOpacity={0.7}>
              <Text style={styles.modalInputText}>📅 {formatDate(reverseDate)}</Text>
            </TouchableOpacity>

            <Text style={styles.modalLabel}>Reason</Text>
            <TextInput
              style={styles.modalInput}
              value={reverseReason}
              onChangeText={setReverseReason}
              placeholder="Optional"
              placeholderTextColor={colors.textMuted}
            />

            <View style={[styles.btnRow, styles.modalButtons]}>
              <Button
                title="Cancel"
                variant="outline"
                style={styles.flex}
                onPress={() => setReverseOpen(false)}
              />
              <Button title="Reverse" style={styles.flex} onPress={submitReverse} />
            </View>
          </View>
        </View>
      </Modal>
      <DateTimePickerModal
          isVisible={reverseDateVisible}
          mode="date"
          date={reverseDate}
          onConfirm={d => {
            setReverseDate(d);
            setReverseDateVisible(false);
          }}
          onCancel={() => setReverseDateVisible(false)}
        />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { padding: spacing.md, paddingBottom: spacing.xl * 2 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start' },
  typeLabel: { ...typography.tiny, color: colors.textMuted, textTransform: 'uppercase' },
  title: { ...typography.h2, color: colors.text, marginTop: 2 },
  titleDraft: { color: colors.textMuted, fontStyle: 'italic' },
  total: { ...typography.h1, color: colors.text, marginTop: spacing.sm, fontVariant: ['tabular-nums'] },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.sm + 4 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5 },
  infoLabel: { ...typography.caption, color: colors.textMuted },
  infoValue: { ...typography.bodyBold, color: colors.text, flexShrink: 1, textAlign: 'right', marginLeft: spacing.md },
  notice: {
    marginTop: spacing.sm + 4,
    padding: spacing.sm + 4,
    borderRadius: radius.sm,
    backgroundColor: colors.primaryLight,
  },
  noticeText: { ...typography.caption, color: colors.inkSoft },
  sectionTitle: {
    ...typography.captionBold,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  lineHead: { paddingTop: 0 },
  headText: { ...typography.tiny, color: colors.textMuted, textTransform: 'uppercase' },
  colAccount: { flex: 1.6, paddingRight: spacing.sm },
  colAmt: { flex: 1, textAlign: 'right' },
  accountName: { ...typography.captionBold, color: colors.text },
  lineLabel: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  amt: { ...typography.caption, color: colors.text, fontVariant: ['tabular-nums'] },
  amtZero: { color: colors.textMuted },
  totalRow: { borderBottomWidth: 0, paddingBottom: 0 },
  totalText: { ...typography.captionBold, color: colors.text },
  actions: { marginTop: spacing.lg, gap: spacing.sm },
  btnRow: { flexDirection: 'row', gap: spacing.sm },
  footer: {
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
    ...shadows.sm,
  },
  modalTitle: { ...typography.h2, color: colors.text },
  modalText: { ...typography.caption, color: colors.textMuted, marginTop: spacing.xs },
  modalLabel: { ...typography.captionBold, color: colors.textMuted, marginTop: spacing.md, marginBottom: spacing.xs },
  modalInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.sm + 2,
    color: colors.text,
    ...typography.body,
  },
  modalInputText: { ...typography.body, color: colors.text },
  modalButtons: { marginTop: spacing.lg },
});
