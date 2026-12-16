import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePickerModal from 'react-native-modal-datetime-picker';
import { customerInvoicesApi } from '../api/sales';
import { vendorBillsApi } from '../api/purchase';
import { getErrorMessage } from '../api/client';
import { colors, radius, shadows, spacing, typography } from '../theme/theme';
import { formatDate } from '../utils/dateUtils';

const toISODate = d => {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

/** Customer invoice -> Credit Note, vendor bill -> Debit Note. Same Odoo wizard. */
const KINDS = {
  credit: {
    title: 'Credit Note',
    dateLabel: 'Credit Note Date',
    submitLabel: 'Add Credit Note',
    docNumber: d => d?.invoiceNumber,
    partner: d => d?.customerName || d?.customer?.name || 'Customer',
    create: async (id, payload) => (await customerInvoicesApi.createCreditNote(id, payload))?.creditNote,
  },
  debit: {
    title: 'Debit Note',
    dateLabel: 'Debit Note Date',
    submitLabel: 'Add Debit Note',
    docNumber: d => d?.billNumber,
    partner: d => d?.vendorName || d?.vendor?.name || 'Vendor',
    create: async (id, payload) => (await vendorBillsApi.createDebitNote(id, payload))?.debitNote,
  },
};

/**
 * Odoo "Credit Note" wizard (account.invoice.refund) as customised in this
 * company's Odoo (account_ext): Refund Method has only "Create a draft credit
 * note". Fields: Refund Method · Reason · Credit/Debit Note Date.
 * Buttons: [Add Credit Note] [Cancel]. Calls onCreated(draftNote).
 */
export default function CreditNoteWizard({ visible, invoice, kind = 'credit', onClose, onCreated }) {
  const cfg = KINDS[kind] || KINDS.credit;
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(new Date());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (visible) {
      setReason('');
      setDate(new Date());
      setError(null);
    }
  }, [visible]);

  const canSubmit = reason.trim().length > 0 && !saving;

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      const note = await cfg.create(invoice.id, {
        reason: reason.trim(),
        date: toISODate(date),
      });
      onCreated?.(note);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => !saving && onClose()}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.box, shadows.md]}>
          <View style={styles.header}>
            <Text style={styles.title}>{cfg.title}</Text>
            <TouchableOpacity onPress={onClose} disabled={saving} hitSlop={10}>
              <Text style={styles.closeX}>✕</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.subtitle}>
            {cfg.docNumber(invoice)} · {cfg.partner(invoice)}
          </Text>

          {/* Refund Method (only option in this Odoo) */}
          <Text style={styles.label}>Refund Method</Text>
          <View style={styles.radioRow}>
            <View style={[styles.radio, styles.radioOn]}>
              <View style={styles.radioDot} />
            </View>
            <Text style={styles.radioText}>
              {kind === 'debit' ? 'Create a draft debit note' : 'Create a draft credit note'}
            </Text>
          </View>
          <Text style={styles.help}>
            You will be able to edit and validate this {kind === 'debit' ? 'debit note' : 'credit note'} directly or keep it draft, waiting
            for the document to be issued by your {kind === 'debit' ? 'vendor' : 'customer'}.
          </Text>

          {/* Reason */}
          <Text style={styles.label}>
            Reason <Text style={styles.required}>*</Text>
          </Text>
          <TextInput
            style={styles.input}
            value={reason}
            onChangeText={setReason}
            placeholder="e.g. Goods returned / rate difference"
            placeholderTextColor={colors.textMuted}
            maxLength={255}
            editable={!saving}
          />

          {/* Credit Note Date */}
          <Text style={styles.label}>
            {cfg.dateLabel} <Text style={styles.required}>*</Text>
          </Text>
          <TouchableOpacity
            style={[styles.input, styles.dateInput]}
            activeOpacity={0.8}
            disabled={saving}
            onPress={() => setPickerOpen(true)}>
            <Text style={styles.dateText}>{formatDate(toISODate(date))}</Text>
            <Text>📅</Text>
          </TouchableOpacity>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.footer}>
            <TouchableOpacity
              style={[styles.btnPrimary, !canSubmit && styles.disabled]}
              disabled={!canSubmit}
              onPress={submit}>
              <Text style={styles.btnPrimaryText}>{saving ? 'Please wait...' : cfg.submitLabel}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.btnCancel} disabled={saving} onPress={onClose}>
              <Text style={styles.btnCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>

      <DateTimePickerModal
        isVisible={pickerOpen}
        mode="date"
        date={date}
        onConfirm={d => {
          setPickerOpen(false);
          setDate(d);
        }}
        onCancel={() => setPickerOpen(false)}
      />
    </Modal>
  );
}

const ODOO = '#875A7B';

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 18, 40, 0.55)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  box: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { ...typography.h3, color: colors.text, fontWeight: '800' },
  closeX: { fontSize: 18, color: colors.textMuted, fontWeight: '700', padding: 4 },
  subtitle: { fontSize: 12, color: colors.textMuted, marginTop: 2, marginBottom: spacing.xs },
  label: { fontSize: 12, fontWeight: '700', color: colors.text, marginTop: spacing.md, marginBottom: 6 },
  required: { color: colors.danger, fontWeight: '900' },
  radioRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  radioOn: { borderColor: ODOO },
  radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: ODOO },
  radioText: { flex: 1, fontSize: 13, color: colors.text, fontWeight: '700' },
  help: {
    fontSize: 11.5,
    lineHeight: 17,
    color: colors.textMuted,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginTop: 6,
  },
  input: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 9,
    fontSize: 13,
    color: colors.text,
  },
  dateInput: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dateText: { fontSize: 13, color: colors.text, fontWeight: '600' },
  error: { color: colors.danger, fontSize: 12, marginTop: spacing.md },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
    marginTop: spacing.md,
  },
  btnPrimary: {
    backgroundColor: ODOO,
    paddingHorizontal: spacing.lg,
    paddingVertical: 11,
    borderRadius: radius.sm,
    marginRight: spacing.sm,
  },
  btnPrimaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  btnCancel: { paddingHorizontal: spacing.md, paddingVertical: 11 },
  btnCancelText: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  disabled: { opacity: 0.45 },
});
