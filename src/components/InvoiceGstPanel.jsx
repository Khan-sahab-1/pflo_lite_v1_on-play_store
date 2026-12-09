import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { customerInvoicesApi } from '../api/sales';
import { getErrorMessage } from '../api/client';
import { colors, radius, spacing } from '../theme/theme';

const GSTR1_LABELS = {
  '4A': 'B2B (Registered)',
  '5A': 'B2C Large (Inter-State > 2.5L)',
  '6A': 'Export',
  '7': 'B2C Small',
  '8A': 'Nil / Exempt / SEZ',
  '9B': 'Credit / Debit Note',
};

/**
 * GST box of a customer invoice / credit note, as in this company's Odoo:
 * LUT (export without tax), supply type, place of supply, GSTR-1 type,
 * e-way bill requirement and number, and the E-Invoice (IRN) details.
 */
export default function InvoiceGstPanel({ invoice, isDraft, isCreditNote, lutApplied, onLutChange, onUpdated }) {
  const [eway, setEway] = useState(invoice?.ewayBillNo || '');
  const [busy, setBusy] = useState(null);
  const [irnOpen, setIrnOpen] = useState(false);
  const [irnForm, setIrnForm] = useState({ irn: '', ackNo: '', ackDate: '', signedQrCode: '' });

  useEffect(() => setEway(invoice?.ewayBillNo || ''), [invoice?.ewayBillNo]);
  if (!invoice?.id) return null;

  const state = String(invoice.state || '').toLowerCase();
  const validated = ['open', 'posted', 'paid'].includes(state);
  const cancelled = state === 'cancelled';
  const einvoiceStatus = invoice.einvoiceStatus || 'none';
  const supply =
    invoice.interState === true ? 'Inter-State (IGST)' : invoice.interState === false ? 'Intra-State (CGST + SGST)' : null;

  const run = async (key, fn) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      Alert.alert('GST', getErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const saveEway = () =>
    run('eway', async () => {
      const updated = await customerInvoicesApi.setEwayBill(invoice.id, eway.trim() || null);
      onUpdated?.(updated);
      Alert.alert('E-Way Bill', eway.trim() ? 'E-Way Bill No saved.' : 'E-Way Bill No cleared.');
    });

  const shareJson = () =>
    run('json', async () => {
      const json = await customerInvoicesApi.getEInvoice(invoice.id);
      await Share.share({
        title: `E-Invoice ${invoice.invoiceNumber}.json`,
        message: JSON.stringify(json, null, 2),
      });
    });

  const saveIrn = () =>
    run('irn', async () => {
      const updated = await customerInvoicesApi.saveEInvoice(invoice.id, {
        irn: irnForm.irn.trim(),
        ackNo: irnForm.ackNo.trim(),
        ackDate: irnForm.ackDate.trim() || undefined,
        signedQrCode: irnForm.signedQrCode.trim() || undefined,
      });
      setIrnOpen(false);
      onUpdated?.(updated);
    });

  const markIrnCancelled = () =>
    Alert.alert(
      'E-Invoice cancelled?',
      'Confirm that the IRN was cancelled on the e-invoice portal. The invoice can then be cancelled here.',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Yes, cancelled',
          style: 'destructive',
          onPress: () =>
            run('irnCancel', async () => {
              onUpdated?.(await customerInvoicesApi.saveEInvoice(invoice.id, { status: 'cancelled' }));
            }),
        },
      ],
    );

  return (
    <View style={styles.box}>
      <Text style={styles.title}>🧾 GST</Text>

      {/* LUT: export / SEZ without payment of tax */}
      {!isCreditNote ? (
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>LUT (Export without tax)</Text>
            <Text style={styles.hint}>
              {isDraft
                ? 'On: no GST on the lines, export income account. Save to apply.'
                : lutApplied
                  ? 'Supplied under LUT'
                  : 'Not under LUT'}
            </Text>
          </View>
          <Switch value={lutApplied} onValueChange={onLutChange} disabled={!isDraft} />
        </View>
      ) : null}

      {validated || cancelled ? (
        <>
          {supply ? <Info label="Supply" value={supply} /> : null}
          {invoice.placeOfSupply ? <Info label="Place of Supply" value={invoice.placeOfSupply} /> : null}
          {invoice.gstr1Type ? (
            <Info label="GSTR-1" value={`${invoice.gstr1Type} · ${GSTR1_LABELS[invoice.gstr1Type] || ''}`} />
          ) : null}
        </>
      ) : (
        <Text style={styles.hint}>
          Supply type, place of supply and GSTR-1 section are set on Validate. Taxes must follow GST norms: CGST + SGST
          in your state, IGST outside.
        </Text>
      )}

      {/* E-Way Bill */}
      {!isCreditNote && !cancelled ? (
        <>
          {invoice.ewayBillRequired ? (
            <Text style={styles.warn}>⚠ E-Way Bill required: the total is above the company limit.</Text>
          ) : null}
          <Text style={[styles.label, { marginTop: spacing.sm }]}>E-Way Bill No</Text>
          <View style={styles.row}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={eway}
              onChangeText={setEway}
              placeholder="12-digit E-Way Bill No"
              placeholderTextColor={colors.textMuted}
              keyboardType="number-pad"
              maxLength={12}
            />
            <TouchableOpacity
              style={[styles.btn, (busy || eway === (invoice.ewayBillNo || '')) && styles.disabled]}
              disabled={!!busy || eway === (invoice.ewayBillNo || '')}
              onPress={saveEway}>
              {busy === 'eway' ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.btnText}>Save</Text>}
            </TouchableOpacity>
          </View>
        </>
      ) : null}

      {/* E-Invoice (IRN) */}
      {validated ? (
        <View style={styles.einv}>
          <Text style={styles.label}>
            E-Invoice:{' '}
            <Text style={{ color: einvoiceStatus === 'generated' ? colors.success || '#16A34A' : colors.textMuted }}>
              {einvoiceStatus === 'generated' ? 'IRN generated' : einvoiceStatus === 'cancelled' ? 'IRN cancelled' : 'Not generated'}
            </Text>
          </Text>
          {invoice.irn ? (
            <>
              <Text style={styles.mono} selectable numberOfLines={2}>IRN: {invoice.irn}</Text>
              <Text style={styles.hint}>
                Ack No {invoice.ackNo || '-'}
                {invoice.ackDate ? ` · ${String(invoice.ackDate).slice(0, 10)}` : ''}
              </Text>
            </>
          ) : null}
          <View style={[styles.row, { flexWrap: 'wrap' }]}>
            <TouchableOpacity style={styles.btnOutline} disabled={!!busy} onPress={shareJson}>
              <Text style={styles.btnOutlineText}>{busy === 'json' ? 'Preparing…' : '📄 E-Invoice JSON'}</Text>
            </TouchableOpacity>
            {einvoiceStatus !== 'generated' ? (
              <TouchableOpacity
                style={styles.btnOutline}
                disabled={!!busy}
                onPress={() => {
                  setIrnForm({ irn: '', ackNo: '', ackDate: '', signedQrCode: '' });
                  setIrnOpen(true);
                }}>
                <Text style={styles.btnOutlineText}>✎ Enter IRN</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.btnOutline} disabled={!!busy} onPress={markIrnCancelled}>
                <Text style={[styles.btnOutlineText, { color: colors.danger }]}>IRN cancelled on portal</Text>
              </TouchableOpacity>
            )}
          </View>
          <Text style={styles.hint}>
            Upload the JSON on the e-invoice portal (einvoice1.gst.gov.in), then enter the IRN and Ack No it returns.
          </Text>
        </View>
      ) : null}

      <Modal visible={irnOpen} transparent animationType="fade" onRequestClose={() => setIrnOpen(false)}>
        <View style={styles.overlay}>
          <View style={styles.modal}>
            <Text style={styles.title}>E-Invoice details</Text>
            {[
              ['irn', 'IRN (64 characters) *'],
              ['ackNo', 'Ack No *'],
              ['ackDate', 'Ack Date (YYYY-MM-DD HH:mm)'],
              ['signedQrCode', 'Signed QR Code'],
            ].map(([key, label]) => (
              <View key={key}>
                <Text style={[styles.label, { marginTop: spacing.sm }]}>{label}</Text>
                <TextInput
                  style={styles.input}
                  value={irnForm[key]}
                  onChangeText={v => setIrnForm(f => ({ ...f, [key]: v }))}
                  autoCapitalize="none"
                  multiline={key === 'signedQrCode'}
                />
              </View>
            ))}
            <View style={[styles.row, { marginTop: spacing.md }]}>
              <TouchableOpacity
                style={[styles.btn, (!irnForm.irn.trim() || !irnForm.ackNo.trim() || busy) && styles.disabled]}
                disabled={!irnForm.irn.trim() || !irnForm.ackNo.trim() || !!busy}
                onPress={saveIrn}>
                <Text style={styles.btnText}>{busy === 'irn' ? 'Saving…' : 'Save'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btnOutline} onPress={() => setIrnOpen(false)}>
                <Text style={styles.btnOutlineText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Info({ label, value }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  title: { fontSize: 14, fontWeight: '800', color: colors.text, marginBottom: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { fontSize: 12, fontWeight: '700', color: colors.text },
  hint: { fontSize: 11, color: colors.textMuted, marginTop: 4 },
  warn: { fontSize: 12, color: colors.warning, fontWeight: '700', marginTop: spacing.sm },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  infoLabel: { fontSize: 12, color: colors.textMuted },
  infoValue: { fontSize: 12, color: colors.text, fontWeight: '700', flexShrink: 1, textAlign: 'right', marginLeft: spacing.sm },
  input: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    fontSize: 13,
    color: colors.text,
    marginTop: 4,
  },
  btn: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    marginTop: 4,
  },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  btnOutline: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    marginTop: spacing.sm,
  },
  btnOutlineText: { color: colors.primary, fontWeight: '700', fontSize: 12 },
  disabled: { opacity: 0.45 },
  einv: { marginTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm },
  mono: { fontSize: 11, color: colors.text, fontFamily: 'Courier', marginTop: 4 },
  overlay: { flex: 1, backgroundColor: 'rgba(15,18,40,0.55)', justifyContent: 'center', padding: spacing.lg },
  modal: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg },
});
