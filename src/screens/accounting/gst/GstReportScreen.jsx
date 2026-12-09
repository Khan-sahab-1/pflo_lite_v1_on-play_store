import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import DateTimePickerModal from 'react-native-modal-datetime-picker';
import ScreenContainer from '../../../components/ScreenContainer';
import { ErrorBanner, LoadingOverlay } from '../../../components/Feedback';
import { getErrorMessage } from '../../../api/client';
import { gstApi } from '../../../api/gst';
import { formatDate } from '../../../utils/dateUtils';
import { colors, radius, spacing } from '../../../theme/theme';

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const money = n => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * GST summary for a period: outward supplies by GSTR-1 section, by rate and by
 * HSN, inward supplies (input tax credit) and the net tax payable (GSTR-3B).
 */
export default function GstReportScreen() {
  const now = new Date();
  const [from, setFrom] = useState(iso(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [to, setTo] = useState(iso(now));
  const [picker, setPicker] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await gstApi.report(from, to));
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const out = data?.outward;
  const inn = data?.inward;
  const net = data?.netPayable;

  return (
    <ScreenContainer>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading && !!data} onRefresh={load} />}>
        <View style={styles.periodRow}>
          <TouchableOpacity style={styles.dateBtn} onPress={() => setPicker('from')}>
            <Text style={styles.dateLabel}>From</Text>
            <Text style={styles.dateValue}>{formatDate(from)} 📅</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.dateBtn} onPress={() => setPicker('to')}>
            <Text style={styles.dateLabel}>To</Text>
            <Text style={styles.dateValue}>{formatDate(to)} 📅</Text>
          </TouchableOpacity>
        </View>

        {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}
        {loading && !data ? <LoadingOverlay /> : null}

        {data ? (
          <>
            <Card title="Net GST Payable (Output − ITC)">
              <Amounts a={net} keys={['igst', 'cgst', 'sgst', 'cess']} />
              <Row label="Total" value={money(net.total)} bold />
            </Card>

            <Card title={`Outward Supplies · ${out.invoiceCount} documents`}>
              <Row label="Taxable value" value={money(out.totals.taxable)} />
              <Amounts a={out.totals} keys={['igst', 'cgst', 'sgst', 'cess', 'other']} />
              <Row label="Invoice value" value={money(out.totals.total)} bold />
            </Card>

            <Card title="GSTR-1 sections">
              {out.byGstr1Type.length ? (
                out.byGstr1Type.map(t => (
                  <View key={t.type} style={styles.block}>
                    <Text style={styles.blockTitle}>
                      {t.type} · {t.label} ({t.count})
                    </Text>
                    <Row label="Taxable" value={money(t.taxable)} />
                    <Row label="Tax" value={money(t.igst + t.cgst + t.sgst + t.cess + t.other)} />
                  </View>
                ))
              ) : (
                <Text style={styles.empty}>No validated invoices in this period.</Text>
              )}
              {out.notClassified.length ? (
                <Text style={styles.warn}>
                  {out.notClassified.length} invoice(s) were validated before the GST rules and have no GSTR-1 section.
                </Text>
              ) : null}
            </Card>

            <Card title="Rate-wise">
              {out.byRate.map(r => (
                <Row key={r.rate} label={`${r.rate}%  ·  taxable ${money(r.taxable)}`} value={money(r.igst + r.cgst + r.sgst + r.cess + r.other)} />
              ))}
            </Card>

            <Card title="HSN Summary (GSTR-1 Table 12)">
              {out.hsnSummary.map(h => (
                <View key={h.hsnCode} style={styles.block}>
                  <Text style={styles.blockTitle}>
                    {h.hsnCode === 'NO-HSN' ? '⚠ No HSN' : `HSN ${h.hsnCode}`} · Qty {h.quantity}
                  </Text>
                  <Row label="Taxable" value={money(h.taxable)} />
                  <Amounts a={h} keys={['igst', 'cgst', 'sgst', 'cess']} compact />
                </View>
              ))}
            </Card>

            <Card title={`Inward Supplies (ITC) · ${inn.billCount} documents`}>
              <Row label="Taxable value" value={money(inn.totals.taxable)} />
              <Amounts a={inn.totals} keys={['igst', 'cgst', 'sgst', 'cess', 'other']} />
              <Row label="From registered vendors" value={money(inn.registeredVendors.total)} />
              <Row label="From unregistered vendors" value={money(inn.unregisteredVendors.total)} />
            </Card>
          </>
        ) : null}
      </ScrollView>

      <DateTimePickerModal
        isVisible={!!picker}
        mode="date"
        date={new Date(picker === 'to' ? to : from)}
        onConfirm={d => {
          if (picker === 'from') setFrom(iso(d));
          else setTo(iso(d));
          setPicker(null);
        }}
        onCancel={() => setPicker(null)}
      />
    </ScreenContainer>
  );
}

const LABELS = { igst: 'IGST', cgst: 'CGST', sgst: 'SGST', cess: 'Cess', other: 'Other (GST / TCS)' };

function Amounts({ a, keys, compact }) {
  return keys
    .filter(k => !compact || Number(a[k]))
    .map(k => <Row key={k} label={LABELS[k]} value={money(a[k])} />);
}

function Card({ title, children }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Row({ label, value, bold }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, bold && styles.bold]}>{label}</Text>
      <Text style={[styles.rowValue, bold && styles.bold]}>₹ {value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl * 2 },
  periodRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  dateBtn: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  dateLabel: { fontSize: 11, color: colors.textMuted },
  dateValue: { fontSize: 14, fontWeight: '700', color: colors.text, marginTop: 2 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  cardTitle: { fontSize: 14, fontWeight: '800', color: colors.text, marginBottom: spacing.sm },
  block: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.xs, marginTop: spacing.xs },
  blockTitle: { fontSize: 12.5, fontWeight: '700', color: colors.text, marginBottom: 2 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  rowLabel: { fontSize: 12.5, color: colors.textMuted, flexShrink: 1 },
  rowValue: { fontSize: 12.5, color: colors.text, fontWeight: '600' },
  bold: { fontWeight: '800', color: colors.text },
  empty: { fontSize: 12, color: colors.textMuted },
  warn: { fontSize: 11.5, color: colors.warning, marginTop: spacing.sm, fontWeight: '600' },
});
