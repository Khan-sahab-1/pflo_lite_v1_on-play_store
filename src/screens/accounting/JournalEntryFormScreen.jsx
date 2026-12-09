import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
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
import PickerModal from '../../components/PickerModal';
import { ErrorBanner, LoadingOverlay } from '../../components/Feedback';
import { getErrorMessage } from '../../api/client';
import { accountingApi } from '../../api/purchase';
import { displayMoveName, formatAmount, journalEntriesApi } from '../../api/journalEntries';
import { colors, radius, shadows, spacing, typography } from '../../theme/theme';
import { formatDate, parseSafeDate } from '../../utils/dateUtils';
import { navigationScreen } from '../../navigation/navigationScreen/navigationScreen';

let lineSeq = 0;
const newLine = (overrides = {}) => ({
  key: `l${++lineSeq}`,
  accountId: null,
  accountLabel: '',
  partnerId: null,
  partnerLabel: '',
  againstMoveId: null,
  againstLabel: '',
  name: '',
  debit: '',
  credit: '',
  ...overrides,
});

const toNumber = v => {
  const n = parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};

const toISODate = d => {
  const date = d instanceof Date ? d : new Date(d);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${mm}-${dd}`;
};

const accountLabel = account =>
  account ? `${account.code ? `[${account.code}] ` : ''}${account.name || ''}` : '';

// Keep only digits and one decimal point, max 2 decimals.
const sanitizeAmount = text => {
  let t = String(text).replace(/[^0-9.]/g, '');
  const firstDot = t.indexOf('.');
  if (firstDot !== -1) {
    t = t.slice(0, firstDot + 1) + t.slice(firstDot + 1).replace(/\./g, '');
    const [i, dec] = t.split('.');
    t = `${i}.${dec.slice(0, 2)}`;
  }
  return t;
};

export default function JournalEntryFormScreen({ navigation, route }) {
  const editId = route?.params?.id || null;
  const isEdit = Boolean(editId);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(null); // 'draft' | 'post' | null
  const [error, setError] = useState(null);

  const [moveName, setMoveName] = useState(null);
  const [journal, setJournal] = useState(null); // { id, label }
  const [date, setDate] = useState(new Date());
  const [ref, setRef] = useState('');
  const [lines, setLines] = useState([newLine()]);

  const [picker, setPicker] = useState(null); // { kind: 'journal'|'partner'|'account'|'against', index? }
  // "Against Ref" choices for the line whose picker is open.
  const [againstOptions, setAgainstOptions] = useState([]);
  const [dateVisible, setDateVisible] = useState(false);
  const dirty = useRef(false);

  useLayoutEffect(() => {
    navigation.setOptions({ title: isEdit ? 'Edit Journal Entry' : 'New Journal Entry' });
  }, [navigation, isEdit]);

  // Initial load: existing entry (edit) or a default Miscellaneous journal (new).
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (isEdit) {
          const move = await journalEntriesApi.get(editId);
          if (!alive) return;
          setMoveName(displayMoveName(move));
          setJournal(move.journal ? { id: move.journalId, label: move.journal.name } : null);
          setDate(parseSafeDate(move.date));
          setRef(move.ref || '');
          const loaded = (move.lines || []).map(l =>
            newLine({
              accountId: l.accountId,
              accountLabel: accountLabel(l.account),
              // Older entries kept the partner on the header only.
              partnerId: l.partnerId || move.partnerId || null,
              partnerLabel: l.partner?.name || (l.partnerId ? '' : move.partner?.name) || '',
              againstMoveId: l.againstMoveId || null,
              againstLabel: l.againstMove?.name || '',
              name: l.name || '',
              debit: Number(l.debit) ? String(Number(l.debit)) : '',
              credit: Number(l.credit) ? String(Number(l.credit)) : '',
            }),
          );
          setLines(loaded.length ? loaded : [newLine()]);
        } else {
          const res = await accountingApi.getJournals({ type: 'general', limit: 5 });
          const list = res?.data || res?.items || [];
          if (alive && list[0]) {
            setJournal({ id: list[0].id, label: list[0].name });
          }
        }
      } catch (e) {
        if (alive) setError(getErrorMessage(e));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [editId, isEdit]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const unsub = navigation.addListener('beforeRemove', e => {
      if (!dirty.current || saving) return;
      e.preventDefault();
      Alert.alert('Discard changes?', 'Your journal entry has unsaved changes.', [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: () => navigation.dispatch(e.data.action) },
      ]);
    });
    return unsub;
  }, [navigation, saving]);

  const totals = useMemo(() => {
    let debit = 0;
    let credit = 0;
    for (const l of lines) {
      debit += toNumber(l.debit);
      credit += toNumber(l.credit);
    }
    debit = Math.round(debit * 100) / 100;
    credit = Math.round(credit * 100) / 100;
    const diff = Math.round((debit - credit) * 100) / 100;
    return { debit, credit, diff, balanced: Math.abs(diff) < 0.005 && debit > 0 };
  }, [lines]);

  const updateLine = (index, patch) => {
    dirty.current = true;
    setLines(prev => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  };

  const setAmount = (index, side, text) => {
    const value = sanitizeAmount(text);
    const other = side === 'debit' ? 'credit' : 'debit';
    // A line is either a debit or a credit: typing in one side clears the other.
    updateLine(index, value ? { [side]: value, [other]: '' } : { [side]: value });
  };

  const addLine = () => {
    dirty.current = true;
    setLines(prev => {
      // Pre-fill the amount needed to balance the entry, like Odoo does.
      const diff = totals.diff;
      const last = prev[prev.length - 1];
      const balancing =
        diff > 0 ? { credit: String(diff) } : diff < 0 ? { debit: String(Math.abs(diff)) } : {};
      return [
        ...prev,
        newLine({
          name: last?.name || '',
          partnerId: last?.partnerId || null,
          partnerLabel: last?.partnerLabel || '',
          ...balancing,
        }),
      ];
    });
  };

  const removeLine = index => {
    dirty.current = true;
    setLines(prev => (prev.length <= 1 ? [newLine()] : prev.filter((_, i) => i !== index)));
  };

  const validate = post => {
    if (!journal?.id) return 'Please select a journal.';
    const used = lines.filter(l => l.accountId || toNumber(l.debit) || toNumber(l.credit) || l.name.trim());
    if (used.length === 0) return 'Add at least one journal item.';
    const missingAcc = used.findIndex(l => !l.accountId);
    if (missingAcc !== -1) return `Line ${missingAcc + 1}: please select an account.`;
    if (post) {
      if (used.length < 2) return 'A journal entry needs at least two lines.';
      const zero = used.findIndex(l => !toNumber(l.debit) && !toNumber(l.credit));
      if (zero !== -1) return `Line ${zero + 1}: enter a debit or credit amount.`;
      if (!totals.balanced) {
        return totals.debit <= 0
          ? 'Enter the amounts for this entry.'
          : `Entry is not balanced. Difference: ${formatAmount(Math.abs(totals.diff))}`;
      }
    }
    return null;
  };

  const save = async post => {
    const msg = validate(post);
    if (msg) {
      setError(msg);
      return;
    }
    setError(null);
    setSaving(post ? 'post' : 'draft');
    const payloadLines = lines
      .filter(l => l.accountId)
      .map(l => ({
        accountId: l.accountId,
        partnerId: l.partnerId || undefined,
        againstMoveId: (l.partnerId && l.againstMoveId) || undefined,
        name: l.name.trim() || undefined,
        debit: toNumber(l.debit),
        credit: toNumber(l.credit),
      }));
    // Header partner = the single partner used on the lines (for partner filters).
    const linePartners = [...new Set(payloadLines.map(l => l.partnerId).filter(Boolean))];
    const headerPartnerId = linePartners.length === 1 ? linePartners[0] : null;
    const payload = {
      journalId: journal.id,
      date: toISODate(date),
      ref: ref.trim() || undefined,
      partnerId: headerPartnerId || (isEdit ? null : undefined),
      lines: payloadLines,
    };
    try {
      let saved;
      if (isEdit) {
        saved = await journalEntriesApi.update(editId, payload);
        if (post) saved = await journalEntriesApi.post(editId);
      } else {
        saved = await journalEntriesApi.create({ ...payload, post });
      }
      dirty.current = false;
      navigation.replace(navigationScreen.JOURNAL_ENTRY_DETAIL, { id: saved.id });
    } catch (e) {
      setError(getErrorMessage(e));
      setSaving(null);
    }
  };

  const onPickerSelect = ({ value, label, record }) => {
    dirty.current = true;
    if (!picker) return;
    if (picker.kind === 'journal') {
      setJournal(value ? { id: value, label: record?.name || label } : null);
    } else if (picker.kind === 'partner') {
      const partnerLabel = value ? record?.name || label : '';
      dirty.current = true;
      setLines(prev =>
        prev.map((l, i) => {
          if (i === picker.index) {
            // A different partner means the old invoice reference no longer applies.
            const keepRef = l.partnerId === value;
            return {
              ...l,
              partnerId: value || null,
              partnerLabel,
              againstMoveId: keepRef ? l.againstMoveId : null,
              againstLabel: keepRef ? l.againstLabel : '',
            };
          }
          // Auto-fill the partner on lines that don't have one yet.
          return value && !l.partnerId ? { ...l, partnerId: value, partnerLabel } : l;
        }),
      );
    } else if (picker.kind === 'against') {
      updateLine(picker.index, { againstMoveId: value || null, againstLabel: value ? record?.number || label : '' });
    } else if (picker.kind === 'account') {
      updateLine(picker.index, { accountId: value, accountLabel: value ? accountLabel(record) || label : '' });
    }
  };

  const pickerProps = useMemo(() => {
    if (!picker) return null;
    if (picker.kind === 'journal') return { title: 'Journal', relation: 'account-journals', selectedValue: journal?.id, hideClear: true };
    if (picker.kind === 'partner') return { title: 'Partner', relation: 'partners', selectedValue: lines[picker.index]?.partnerId };
    if (picker.kind === 'against') {
      return {
        title: 'Against Ref',
        options: againstOptions,
        selectedValue: lines[picker.index]?.againstMoveId,
      };
    }
    return { title: 'Account', relation: 'account-accounts', selectedValue: lines[picker.index]?.accountId };
  }, [picker, journal, lines, againstOptions]);

  const openAgainstPicker = async index => {
    const partnerId = lines[index]?.partnerId;
    if (!partnerId) return;
    setAgainstOptions([]);
    setPicker({ kind: 'against', index });
    try {
      const docs = await journalEntriesApi.openDocuments(partnerId);
      setAgainstOptions(
        docs.map(d => ({
          value: d.moveId,
          label: `${d.number} · ${d.kind === 'bill' ? 'Bill' : 'Invoice'} · Due ${formatAmount(d.residual)}`,
          record: d,
        })),
      );
    } catch (e) {
      setError(getErrorMessage(e));
    }
  };

  if (loading) {
    return (
      <ScreenContainer>
        <LoadingOverlay label="Loading..." />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {/* Header card */}
          <View style={styles.card}>
            <Text style={styles.entryNumber}>{isEdit ? moveName : 'Draft Entry'}</Text>

            <Text style={styles.label}>Journal *</Text>
            <TouchableOpacity style={styles.select} onPress={() => setPicker({ kind: 'journal' })} activeOpacity={0.7}>
              <Text style={[styles.selectText, !journal && styles.placeholder]} numberOfLines={1}>
                {journal?.label || 'Select journal'}
              </Text>
              <Text style={styles.chevron}>▾</Text>
            </TouchableOpacity>

            <View style={styles.row}>
              <View style={styles.half}>
                <Text style={styles.label}>Accounting Date *</Text>
                <TouchableOpacity style={styles.select} onPress={() => setDateVisible(true)} activeOpacity={0.7}>
                  <Text style={styles.selectText}>📅 {formatDate(date)}</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.half}>
                <Text style={styles.label}>Reference</Text>
                <TextInput
                  style={styles.input}
                  value={ref}
                  onChangeText={t => {
                    dirty.current = true;
                    setRef(t);
                  }}
                  placeholder="e.g. Cheque / UTR no."
                  placeholderTextColor={colors.textMuted}
                />
              </View>
            </View>
          </View>

          {/* Lines */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Journal Items</Text>
            <Text style={styles.sectionCount}>{lines.length} lines</Text>
          </View>

          {lines.map((line, index) => (
            <View key={line.key} style={styles.lineCard}>
              <View style={styles.lineHeader}>
                <Text style={styles.lineNo}>#{index + 1}</Text>
                <TouchableOpacity
                  onPress={() => removeLine(index)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityLabel={`Remove line ${index + 1}`}>
                  <Text style={styles.removeText}>Remove</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[styles.select, !line.accountId && styles.selectEmpty]}
                onPress={() => setPicker({ kind: 'account', index })}
                activeOpacity={0.7}>
                <Text style={[styles.selectText, !line.accountId && styles.placeholder]} numberOfLines={1}>
                  {line.accountLabel || 'Select account *'}
                </Text>
                <Text style={styles.chevron}>▾</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.select, styles.lineLabel]}
                onPress={() => setPicker({ kind: 'partner', index })}
                activeOpacity={0.7}>
                <Text style={[styles.selectText, !line.partnerId && styles.placeholder]} numberOfLines={1}>
                  {line.partnerLabel || 'Partner (optional)'}
                </Text>
                <Text style={styles.chevron}>▾</Text>
              </TouchableOpacity>

              {line.partnerId ? (
                <TouchableOpacity
                  style={[styles.select, styles.lineLabel]}
                  onPress={() => openAgainstPicker(index)}
                  activeOpacity={0.7}>
                  <Text style={[styles.selectText, !line.againstMoveId && styles.placeholder]} numberOfLines={1}>
                    {line.againstMoveId ? `Against: ${line.againstLabel}` : 'Against Ref (invoice / bill)'}
                  </Text>
                  <Text style={styles.chevron}>▾</Text>
                </TouchableOpacity>
              ) : null}

              <TextInput
                style={[styles.input, styles.lineLabel]}
                value={line.name}
                onChangeText={t => updateLine(index, { name: t })}
                placeholder="Label"
                placeholderTextColor={colors.textMuted}
              />

              <View style={styles.row}>
                <View style={styles.half}>
                  <Text style={styles.amountLabel}>Debit</Text>
                  <TextInput
                    style={[styles.input, styles.amountInput, toNumber(line.debit) > 0 && styles.amountActiveDr]}
                    value={line.debit}
                    onChangeText={t => setAmount(index, 'debit', t)}
                    placeholder="0.00"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                  />
                </View>
                <View style={styles.half}>
                  <Text style={styles.amountLabel}>Credit</Text>
                  <TextInput
                    style={[styles.input, styles.amountInput, toNumber(line.credit) > 0 && styles.amountActiveCr]}
                    value={line.credit}
                    onChangeText={t => setAmount(index, 'credit', t)}
                    placeholder="0.00"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                  />
                </View>
              </View>
            </View>
          ))}

          <TouchableOpacity style={styles.addLine} onPress={addLine} activeOpacity={0.7}>
            <Text style={styles.addLineText}>+ Add a line</Text>
          </TouchableOpacity>
        </ScrollView>

        {/* Sticky totals + actions */}
        <View style={styles.footer}>
          <View style={styles.totalsRow}>
            <View style={styles.totalCell}>
              <Text style={styles.totalLabel}>Total Debit</Text>
              <Text style={styles.totalValue}>{formatAmount(totals.debit)}</Text>
            </View>
            <View style={styles.totalCell}>
              <Text style={styles.totalLabel}>Total Credit</Text>
              <Text style={styles.totalValue}>{formatAmount(totals.credit)}</Text>
            </View>
            <View style={[styles.balancePill, totals.balanced ? styles.balanced : styles.unbalanced]}>
              <Text style={[styles.balanceText, totals.balanced ? styles.balancedText : styles.unbalancedText]}>
                {totals.balanced ? '✓ Balanced' : `Diff ${formatAmount(Math.abs(totals.diff))}`}
              </Text>
            </View>
          </View>
          <View style={styles.row}>
            <Button
              title="Save Draft"
              variant="outline"
              style={styles.half}
              loading={saving === 'draft'}
              disabled={Boolean(saving)}
              onPress={() => save(false)}
            />
            <Button
              title="Save & Post"
              style={styles.half}
              loading={saving === 'post'}
              disabled={Boolean(saving) || !totals.balanced}
              onPress={() => save(true)}
            />
          </View>
        </View>
      </KeyboardAvoidingView>

      {pickerProps ? (
        <PickerModal
          visible={Boolean(picker)}
          onClose={() => setPicker(null)}
          onSelect={onPickerSelect}
          {...pickerProps}
        />
      ) : null}

      <DateTimePickerModal
        isVisible={dateVisible}
        mode="date"
        date={date}
        onConfirm={d => {
          dirty.current = true;
          setDate(d);
          setDateVisible(false);
        }}
        onCancel={() => setDateVisible(false)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { padding: spacing.md, paddingBottom: spacing.xl },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  entryNumber: { ...typography.h2, color: colors.text, marginBottom: spacing.xs },
  label: { ...typography.captionBold, color: colors.textMuted, marginTop: spacing.sm + 2, marginBottom: 4 },
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingHorizontal: spacing.sm + 4,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSubtle,
  },
  selectEmpty: { borderStyle: 'dashed' },
  selectText: { ...typography.body, color: colors.text, flex: 1 },
  placeholder: { color: colors.textMuted },
  chevron: { color: colors.textMuted, marginLeft: spacing.xs },
  input: {
    minHeight: 44,
    paddingHorizontal: spacing.sm + 4,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSubtle,
    ...typography.body,
    color: colors.text,
  },
  row: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  sectionTitle: { ...typography.captionBold, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6 },
  sectionCount: { ...typography.tiny, color: colors.textMuted },
  lineCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.sm + 4,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  lineHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.xs + 2 },
  lineNo: { ...typography.captionBold, color: colors.textMuted },
  removeText: { ...typography.captionBold, color: colors.danger },
  lineLabel: { marginTop: spacing.sm },
  amountLabel: { ...typography.tiny, color: colors.textMuted, marginTop: spacing.sm, marginBottom: 4 },
  amountInput: { textAlign: 'right', fontVariant: ['tabular-nums'] },
  amountActiveDr: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  amountActiveCr: { borderColor: colors.secondary, backgroundColor: colors.secondarySoft },
  addLine: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: spacing.sm + 4,
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
  },
  addLineText: { ...typography.bodyBold, color: colors.primary },
  footer: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  totalsRow: { flexDirection: 'row', alignItems: 'center' },
  totalCell: { flex: 1 },
  totalLabel: { ...typography.tiny, color: colors.textMuted },
  totalValue: { ...typography.bodyBold, color: colors.text, fontVariant: ['tabular-nums'] },
  balancePill: { borderRadius: radius.pill, paddingHorizontal: spacing.sm + 2, paddingVertical: 4 },
  balanced: { backgroundColor: '#E6F9F0' },
  unbalanced: { backgroundColor: colors.dangerSoft },
  balanceText: { ...typography.captionBold },
  balancedText: { color: '#047857' },
  unbalancedText: { color: colors.danger },
});
