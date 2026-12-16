import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import ScreenContainer from '../../components/ScreenContainer';
import Button from '../../components/Button';
import GeoSelect from '../../components/GeoSelect';
import { ErrorBanner, LoadingOverlay } from '../../components/Feedback';
import { getErrorMessage } from '../../api/client';
import { companiesApi } from '../../api/companies';
import { useAuth } from '../../context/AuthContext';
import { isAdminUser, isManagementUser } from '../../utils/access';
import { colors, radius, spacing } from '../../theme/theme';

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const COMPANY_TYPES = [
  { key: 'pvt_ltd', label: 'Pvt Ltd' },
  { key: 'llc', label: 'LLC' },
  { key: 'proprietorship', label: 'Proprietorship' },
  { key: 'partnership', label: 'Partnership' },
  { key: 'other', label: 'Other' },
];

// code start by jamshed ali - Company profile screen under Settings -> Company tab
export default function CompanySettingsScreen() {
  const { user } = useAuth();
  const canEdit = isAdminUser(user) || isManagementUser(user) || user?.role === 'accountant';

  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const c = await companiesApi.getMe();
      setForm({
        name: c?.name || '',
        code: c?.code || '',
        companyType: c?.companyType || 'pvt_ltd',
        email: c?.email || '',
        phone: c?.phone || '',
        street: c?.street || '',
        country: c?.country || 'India',
        state: c?.state || '',
        city: c?.city || '',
        zip: c?.zip || '',
        currency: c?.currency || 'INR',
        gstin: c?.gstin || '',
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
    if (!form) return;
    if (!form.name.trim()) {
      Alert.alert('Validation', 'Company Name is required.');
      return;
    }
    if (!form.street.trim() || !form.country.trim() || !form.state.trim() || !form.city.trim() || !form.zip.trim()) {
      Alert.alert('Validation', 'Street, Country, State, City and ZIP / Pincode are required.');
      return;
    }
    const gstin = form.gstin.trim().toUpperCase();
    if (gstin && !GSTIN_RE.test(gstin)) {
      Alert.alert('GSTIN', 'GSTIN is not valid (e.g. 07AAAAA0000A1Z5)');
      return;
    }
    setSaving(true);
    try {
      await companiesApi.updateMe({
        name: form.name.trim(),
        code: form.code.trim(),
        companyType: form.companyType,
        email: form.email.trim(),
        phone: form.phone.trim(),
        street: form.street.trim(),
        country: form.country.trim(),
        state: form.state.trim(),
        city: form.city.trim(),
        zip: form.zip.trim(),
        currency: form.currency.trim().toUpperCase() || 'INR',
        gstin,
      });
      Alert.alert('Company', 'Company details saved.');
      load();
    } catch (e) {
      Alert.alert('Company', getErrorMessage(e));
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
            <Section title="Company Info" hint="Basic details used on invoices, bills, and Tally exports.">
              <Field
                label="Company Name *"
                value={form.name}
                onChange={v => set('name', v)}
                editable={canEdit}
                placeholder="Enter company name"
              />
              <Field
                label="Company Code"
                value={form.code}
                onChange={v => set('code', v)}
                editable={canEdit}
                placeholder="e.g. CI"
                autoCapitalize="characters"
              />
              <View style={styles.field}>
                <Text style={styles.label}>Company Type</Text>
                <View style={styles.chipRow}>
                  {COMPANY_TYPES.map(t => {
                    const active = form.companyType === t.key;
                    return (
                      <TouchableOpacity
                        key={t.key}
                        disabled={!canEdit}
                        activeOpacity={0.8}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => set('companyType', t.key)}>
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {t.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Currency</Text>
                {canEdit ? (
                  <GeoSelect
                    kind="currency"
                    value={form.currency}
                    onChange={v => set('currency', v || 'INR')}
                    placeholder="Select currency"
                    style={styles.input}
                  />
                ) : (
                  <TextInput style={[styles.input, styles.readOnly]} value={form.currency} editable={false} />
                )}
              </View>
            </Section>

            <Section title="Contact Details">
              <Field
                label="Email"
                value={form.email}
                onChange={v => set('email', v)}
                editable={canEdit}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="contact@company.com"
              />
              <Field
                label="Phone"
                value={form.phone}
                onChange={v => set('phone', v)}
                editable={canEdit}
                keyboardType="phone-pad"
                placeholder="+91 9876543210"
              />
            </Section>

            <Section title="Address" hint="Company state is used for intra-state (CGST+SGST) vs inter-state (IGST) tax.">
              <Field
                label="Street Address *"
                value={form.street}
                onChange={v => set('street', v)}
                editable={canEdit}
                placeholder="Building, street, area"
              />
              <View style={styles.field}>
                <Text style={styles.label}>Country *</Text>
                {canEdit ? (
                  <GeoSelect
                    kind="country"
                    value={form.country}
                    onChange={v =>
                      setForm(f => ({
                        ...f,
                        country: v || '',
                        state: v !== f.country ? '' : f.state,
                        city: v !== f.country ? '' : f.city,
                      }))
                    }
                    placeholder="Select country"
                    style={styles.input}
                  />
                ) : (
                  <TextInput style={[styles.input, styles.readOnly]} value={form.country} editable={false} />
                )}
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>State *</Text>
                {canEdit ? (
                  <GeoSelect
                    kind="state"
                    country={form.country}
                    value={form.state}
                    onChange={v =>
                      setForm(f => ({
                        ...f,
                        state: v || '',
                        city: v !== f.state ? '' : f.city,
                      }))
                    }
                    placeholder="Select state"
                    style={styles.input}
                  />
                ) : (
                  <TextInput style={[styles.input, styles.readOnly]} value={form.state} editable={false} />
                )}
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>City *</Text>
                {canEdit ? (
                  <GeoSelect
                    kind="city"
                    country={form.country}
                    state={form.state}
                    value={form.city}
                    onChange={v => set('city', v || '')}
                    placeholder="Select city"
                    style={styles.input}
                  />
                ) : (
                  <TextInput style={[styles.input, styles.readOnly]} value={form.city} editable={false} />
                )}
              </View>
              <Field
                label="ZIP / Pincode *"
                value={form.zip}
                onChange={v => set('zip', v)}
                editable={canEdit}
                keyboardType="numeric"
                placeholder="e.g. 110001"
              />
            </Section>

            <Section title="Tax & Compliance">
              <Field
                label="GSTIN"
                value={form.gstin}
                onChange={v => set('gstin', v.toUpperCase())}
                editable={canEdit}
                placeholder="07AAAAA0000A1Z5"
                autoCapitalize="characters"
                maxLength={15}
              />
            </Section>

            {canEdit ? (
              <Button
                title="Save Company Details"
                onPress={save}
                loading={saving}
                disabled={saving || !form.name.trim()}
              />
            ) : null}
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

function Field({ label, value, onChange, editable = true, ...rest }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, !editable && styles.readOnly]}
        value={value}
        onChangeText={onChange}
        editable={editable}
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
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  hint: { fontSize: 12, color: colors.textMuted, marginTop: 2, marginBottom: spacing.sm },
  field: { marginTop: spacing.sm },
  label: { fontSize: 12, fontWeight: '600', color: colors.textMuted, marginBottom: 4 },
  input: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.text,
  },
  readOnly: { opacity: 0.7 },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
  },
  chip: {
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
  },
  chipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  chipTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
});
// code end by jamshed ali
