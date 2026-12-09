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
import { colors, radius, shadows, spacing, typography } from '../theme/theme';

/** Same list as the backend (src/common/constants/cancel-reasons.ts) and Odoo's e-invoice Cancel Reason. */
export const CANCEL_REASONS = [
  'Order cancellation by the buyer',
  'Incorrect or wrong entry in the e-invoice',
  'Mistakes in e-invoice',
  'Duplicate entry',
  'Others',
];
const OTHERS = 'Others';

/**
 * Odoo-style "Cancel Invoice" wizard: Reason dropdown (required) + Remarks
 * (optional, required for "Others").
 * Calls onConfirm({ reason, remarks }); the parent does the API call.
 */
export default function CancelReasonModal({
  visible,
  title = 'Cancel Invoice',
  subtitle,
  warning,
  confirmLabel = 'Cancel Invoice',
  loading = false,
  onClose,
  onConfirm,
}) {
  const [reason, setReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (visible) {
      setReason('');
      setRemarks('');
      setOpen(false);
    }
  }, [visible]);

  const remarksRequired = reason === OTHERS;
  const canSubmit = !!reason && (!remarksRequired || remarks.trim().length > 0) && !loading;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => !loading && onClose()}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.box, shadows.md]}>
          <View style={styles.headerRow}>
            <View style={styles.iconCircle}>
              <Text style={styles.iconText}>✕</Text>
            </View>
            <View style={styles.flex}>
              <Text style={styles.title}>{title}</Text>
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            </View>
          </View>

          <Text style={styles.label}>
            Reason <Text style={styles.required}>*</Text>
          </Text>
          <TouchableOpacity
            style={[styles.input, styles.select, open && styles.selectOpen]}
            activeOpacity={0.8}
            disabled={loading}
            onPress={() => setOpen(o => !o)}>
            <Text style={reason ? styles.selectValue : styles.selectPlaceholder} numberOfLines={1}>
              {reason || 'Select a reason'}
            </Text>
            <Text style={styles.chevron}>{open ? '▲' : '▼'}</Text>
          </TouchableOpacity>
          {open ? (
            <View style={styles.dropdown}>
              {CANCEL_REASONS.map((r, i) => {
                const selected = r === reason;
                return (
                  <TouchableOpacity
                    key={r}
                    style={[
                      styles.option,
                      i < CANCEL_REASONS.length - 1 && styles.optionDivider,
                      selected && styles.optionSelected,
                    ]}
                    activeOpacity={0.7}
                    onPress={() => {
                      setReason(r);
                      setOpen(false);
                    }}>
                    <View style={[styles.radio, selected && styles.radioOn]}>
                      {selected ? <View style={styles.radioDot} /> : null}
                    </View>
                    <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{r}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}

          <Text style={styles.label}>
            Remarks {remarksRequired ? <Text style={styles.required}>*</Text> : null}
          </Text>
          <TextInput
            style={[styles.input, styles.multiline]}
            value={remarks}
            onChangeText={setRemarks}
            placeholder={remarksRequired ? 'Please explain the reason' : 'Optional details'}
            placeholderTextColor={colors.textMuted}
            multiline
            textAlignVertical="top"
            editable={!loading}
          />

          {remarksRequired && !remarks.trim() ? (
            <Text style={styles.fieldHint}>Remarks are required when the reason is "Others".</Text>
          ) : null}

          {warning ? (
            <View style={styles.warningBox}>
              <Text style={styles.warningText}>⚠ {warning}</Text>
            </View>
          ) : null}

          <View style={styles.actions}>
            <TouchableOpacity style={styles.btnClose} disabled={loading} onPress={onClose}>
              <Text style={styles.btnCloseText}>Close</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btnDanger, !canSubmit && styles.disabled]}
              disabled={!canSubmit}
              onPress={() => onConfirm({ reason: reason.trim(), remarks: remarks.trim() || undefined })}>
              <Text style={styles.btnDangerText}>{loading ? 'Cancelling...' : confirmLabel}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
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
    maxWidth: 440,
    alignSelf: 'center',
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  iconText: { color: colors.danger, fontSize: 18, fontWeight: '900' },
  title: { ...typography.h3, color: colors.text, fontWeight: '800' },
  subtitle: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  label: { fontSize: 12, fontWeight: '700', color: colors.text, marginTop: spacing.sm, marginBottom: 4 },
  required: { color: colors.danger, fontWeight: '900' },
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
  multiline: { minHeight: 72 },
  select: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectOpen: { borderColor: colors.danger },
  selectValue: { flex: 1, fontSize: 13, color: colors.text, fontWeight: '600' },
  selectPlaceholder: { flex: 1, fontSize: 13, color: colors.textMuted },
  chevron: { fontSize: 10, color: colors.textMuted, marginLeft: spacing.sm },
  dropdown: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  option: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: spacing.sm + 2 },
  optionDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  optionSelected: { backgroundColor: colors.dangerSoft },
  optionText: { flex: 1, fontSize: 13, color: colors.text },
  optionTextSelected: { color: colors.danger, fontWeight: '700' },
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
  radioOn: { borderColor: colors.danger },
  radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.danger },
  fieldHint: { fontSize: 11, color: colors.textMuted, marginTop: 4 },
  warningBox: {
    marginTop: spacing.md,
    backgroundColor: colors.dangerSoft,
    borderRadius: radius.sm,
    padding: spacing.sm,
  },
  warningText: { fontSize: 11, color: colors.danger, lineHeight: 16 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: spacing.lg },
  btnClose: { paddingHorizontal: spacing.md, paddingVertical: 10, marginRight: spacing.sm },
  btnCloseText: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  btnDanger: {
    backgroundColor: colors.danger,
    paddingHorizontal: spacing.md + 2,
    paddingVertical: 10,
    borderRadius: radius.sm,
  },
  btnDangerText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  disabled: { opacity: 0.45 },
});
