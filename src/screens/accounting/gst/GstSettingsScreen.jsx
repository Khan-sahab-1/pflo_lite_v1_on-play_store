import React, { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import ScreenContainer from '../../../components/ScreenContainer';
import Button from '../../../components/Button';
import { ErrorBanner, LoadingOverlay } from '../../../components/Feedback';
import { getErrorMessage } from '../../../api/client';
import { gstApi } from '../../../api/gst';
import { colors, radius, spacing } from '../../../theme/theme';

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/**
 * Company GST settings (Odoo res.company): the state decides CGST+SGST vs IGST,
 * e-way bill limits, and the LUT for exports without payment of tax.
 */
export default function GstSettingsScreen() {
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const s = await gstApi.getSettings();
      setForm({
        state: s.state || '',
        country: s.country || 'India',
        gstin: s.gstin || '',
        ewayBillLimit: s.ewayBillLimit !== false,
        ewayWithinStateLimit: String(s.ewayWithinStateLimit ?? 50000),
        ewayOutsideStateLimit: String(s.ewayOutsideStateLimit ?? 50000),
        lutNumber: s.lutNumber || '',
        lutValidFrom: s.lutValidFrom ? String(s.lutValidFrom).slice(0, 10) : '',
        lutValidTo: s.lutValidTo ? String(s.lutValidTo).slice(0, 10) : '',
      });
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const save = async () => {
    const gstin = form.gstin.trim().toUpperCase();
    if (gstin && !GSTIN_RE.test(gstin)) {
      Alert.alert('GSTIN', 'GSTIN is not valid (e.g. 07AAAAA0000A1Z5)');
      return;
    }
    const dateOk = d => !d || /^\d{4}-\d{2}-\d{2}$/.test(d);
    if (!dateOk(form.lutValidFrom) || !dateOk(form.lutValidTo)) {
      Alert.alert('LUT', 'LUT dates must be YYYY-MM-DD');
      return;
    }
    setSaving(true);
    try {
      await gstApi.saveSettings({
        state: form.state.trim(),
        country: form.country.trim() || 'India',
        gstin,
        ewayBillLimit: form.ewayBillLimit,
        ewayWithinStateLimit: Number(form.ewayWithinStateLimit) || 0,
        ewayOutsideStateLimit: Number(form.ewayOutsideStateLimit) || 0,
        lutNumber: form.lutNumber.trim() || null,
        lutValidFrom: form.lutValidFrom || null,
        lutValidTo: form.lutValidTo || null,
      });
      Alert.alert('GST Settings', 'Saved.');
      load();
    } catch (e) {
      Alert.alert('GST Settings', getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  if (loading && !form) return <LoadingOverlay full />;

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}
        {form ? (
          <>
            <Section title="Company GST" hint="Same state as the customer / vendor → CGST + SGST, other state → IGST.">
              <Field label="State *" value={form.state} onChange={v => set('state', v)} placeholder="e.g. Delhi" />
              <Field label="Country" value={form.country} onChange={v => set('country', v)} />
              <Field
                label="GSTIN"
                value={form.gstin}
                onChange={v => set('gstin', v.toUpperCase())}
                placeholder="07AAAAA0000A1Z5"
                autoCapitalize="characters"
                maxLength={15}
              />
            </Section>

            <Section title="E-Way Bill" hint="An invoice above the limit is flagged E-Way Bill required.">
              <View style={styles.switchRow}>
                <Text style={styles.label}>Check e-way bill limit</Text>
                <Switch value={form.ewayBillLimit} onValueChange={v => set('ewayBillLimit', v)} />
              </View>
              <Field
                label="Within state limit (₹)"
                value={form.ewayWithinStateLimit}
                onChange={v => set('ewayWithinStateLimit', v)}
                keyboardType="numeric"
              />
              <Field
                label="Outside state limit (₹)"
                value={form.ewayOutsideStateLimit}
                onChange={v => set('ewayOutsideStateLimit', v)}
                keyboardType="numeric"
              />
            </Section>

            <Section title="LUT (Letter of Undertaking)" hint="Export / SEZ supplies without payment of tax.">
              <Field label="LUT Number" value={form.lutNumber} onChange={v => set('lutNumber', v)} autoCapitalize="characters" />
              <Field label="Valid From (YYYY-MM-DD)" value={form.lutValidFrom} onChange={v => set('lutValidFrom', v)} />
              <Field label="Valid To (YYYY-MM-DD)" value={form.lutValidTo} onChange={v => set('lutValidTo', v)} />
            </Section>

            <Button title="Save GST Settings" onPress={save} loading={saving} disabled={saving || !form.state.trim()} />
          </>
        ) : null}
      </ScrollView>
    </ScreenContainer>
  );
}

function Section({ title, hint, children }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {children}
    </View>
  );
}

function Field({ label, value, onChange, ...rest }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChange}
        placeholderTextColor={colors.textMuted}
        {...rest}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl * 2 },
  section: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  hint: { fontSize: 11.5, color: colors.textMuted, marginTop: 2, marginBottom: spacing.sm },
  field: { marginTop: spacing.sm },
  label: { fontSize: 12, fontWeight: '700', color: colors.text, marginBottom: 4 },
  input: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 9,
    fontSize: 13,
    color: colors.text,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm },
});
