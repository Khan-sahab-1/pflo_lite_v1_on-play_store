import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePickerModal from 'react-native-modal-datetime-picker';
import ScreenContainer from '../../../components/ScreenContainer';
import Button from '../../../components/Button';
import { ErrorBanner, LoadingOverlay } from '../../../components/Feedback';
import { getErrorMessage } from '../../../api/client';
import { EXPORT_MODES, tallyApi, tallyErrorMessage } from '../../../api/tally';
import { colors, radius, shadows, spacing, typography } from '../../../theme/theme';
import { formatDate } from '../../../utils/dateUtils';
import { downloadXmlFile, shareXmlFile } from '../../../utils/xmlFile';
import { navigationScreen } from '../../../navigation/navigationScreen/navigationScreen';

const toISODate = d => {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

const fromISODate = iso => {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

function Card({ title, subtitle, children }) {
  return (
    <View style={styles.card}>
      {title ? <Text style={styles.cardTitle}>{title}</Text> : null}
      {subtitle ? <Text style={styles.cardSubtitle}>{subtitle}</Text> : null}
      {children}
    </View>
  );
}

function Label({ children }) {
  return <Text style={styles.fieldLabel}>{children}</Text>;
}

function Field({ label, value, onChangeText, placeholder, hint, autoCapitalize = 'none' }) {
  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        style={styles.input}
      />
      {hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

function ReadOnlyField({ label, value, hint }) {
  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <View style={[styles.input, styles.inputReadOnly]}>
        <Text style={styles.readOnlyText}>{value || '—'}</Text>
      </View>
      {hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

/** Optional date: tap to pick, ✕ to clear. */
function DateField({ label, value, onChange, minimumDate, maximumDate }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.field, styles.flex]}>
      <Label>{label}</Label>
      <View style={styles.dateRow}>
        <TouchableOpacity style={[styles.input, styles.dateInput]} onPress={() => setOpen(true)}>
          <Text style={value ? styles.readOnlyText : styles.placeholder}>
            {value ? formatDate(value) : 'Any'}
          </Text>
        </TouchableOpacity>
        {value ? (
          <TouchableOpacity onPress={() => onChange(null)} style={styles.clearBtn} hitSlop={8}>
            <Text style={styles.clearText}>✕</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <DateTimePickerModal
        isVisible={open}
        mode="date"
        date={value ? fromISODate(value) : new Date()}
        minimumDate={minimumDate}
        maximumDate={maximumDate}
        onConfirm={d => {
          setOpen(false);
          onChange(toISODate(d));
        }}
        onCancel={() => setOpen(false)}
      />
    </View>
  );
}

function CountBox({ label, value, tone }) {
  return (
    <View style={[styles.countBox, tone === 'bad' && styles.countBoxBad]}>
      <Text style={styles.countValue}>{value ?? 0}</Text>
      <Text style={styles.countLabel}>{label}</Text>
    </View>
  );
}

/** What to export. UI only for now: only Product Master is wired to the export. */
const EXPORT_SECTIONS = [
  {
    key: 'accounts',
    title: 'Accounts',
    options: [
      { key: 'accountMaster', label: 'Master', hint: 'Ledgers & groups', ready: false },
      { key: 'accountVoucher', label: 'Voucher / Invoice', hint: 'Invoices, bills & entries', ready: false },
    ],
  },
  {
    key: 'product',
    title: 'Product',
    options: [{ key: 'productMaster', label: 'Master', hint: 'Units, stock groups & items', ready: true }],
  },
];

function SelectOption({ label, hint, checked, ready, onPress }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      style={[styles.option, checked && styles.optionActive]}>
      <View style={[styles.checkbox, checked && styles.checkboxActive]}>
        {checked ? <Text style={styles.checkMark}>✓</Text> : null}
      </View>
      <View style={styles.flex}>
        <Text style={[styles.optionLabel, checked && styles.optionLabelActive]}>{label}</Text>
        {hint ? <Text style={styles.optionHint}>{hint}</Text> : null}
      </View>
      {!ready ? (
        <View style={styles.soonBadge}>
          <Text style={styles.soonText}>Coming soon</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

function HistoryLink({ onPress }) {
  return (
    <TouchableOpacity onPress={onPress}>
      <Text style={styles.headerLink}>History</Text>
    </TouchableOpacity>
  );
}

const renderHistoryLink = navigation => () => (
  <HistoryLink onPress={() => navigation.navigate(navigationScreen.TALLY_EXPORT_HISTORY)} />
);

export default function TallyExportScreen({ navigation }) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  // "Migrate data" form (like Odoo's Tally wizard)
  const [companyName, setCompanyName] = useState(''); // From Company = logged-in company
  const [tallyCompany, setTallyCompany] = useState(''); // Migrate Data into Tally Company
  const [savedTallyCompany, setSavedTallyCompany] = useState('');
  const [godownName, setGodownName] = useState('');
  const [mode, setMode] = useState('all'); // Data Transfer
  const [fromDate, setFromDate] = useState(null);
  const [toDate, setToDate] = useState(null);
  const [savingDefault, setSavingDefault] = useState(false);
  const [selected, setSelected] = useState({
    accountMaster: false,
    accountVoucher: false,
    productMaster: true,
  });
  const toggleSelected = key => setSelected(prev => ({ ...prev, [key]: !prev[key] }));

  // Check & export
  const [check, setCheck] = useState(null);
  const [checking, setChecking] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [lastExport, setLastExport] = useState(null); // { xml, runId, fileName, confirmed }
  const [confirming, setConfirming] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({ headerRight: renderHistoryLink(navigation) });
  }, [navigation]);

  const options = useCallback(
    (overrides = {}) => ({ mode, fromDate, toDate, tallyCompanyName: tallyCompany, ...overrides }),
    [mode, fromDate, toDate, tallyCompany],
  );

  const runCheck = useCallback(
    async (overrides = {}) => {
      setChecking(true);
      setError(null);
      try {
        setCheck(await tallyApi.validateProductMasters(options(overrides)));
      } catch (e) {
        setError(getErrorMessage(e));
      } finally {
        setChecking(false);
      }
    },
    [options],
  );

  const load = useCallback(async () => {
    setError(null);
    try {
      const settings = await tallyApi.getSettings();
      setCompanyName(settings?.companyName || '');
      setTallyCompany(settings?.tallyCompanyName || '');
      setSavedTallyCompany(settings?.tallyCompanyName || '');
      setGodownName(settings?.tallyGodownName || '');
      setCheck(
        await tallyApi.validateProductMasters({
          mode,
          fromDate,
          toDate,
          tallyCompanyName: settings?.tallyCompanyName || '',
        }),
      );
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [mode, fromDate, toDate]);

  useEffect(() => {
    load();
    // Load once on open; later reloads come from pull-to-refresh or the filters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Changing a filter re-runs the check with the new value right away.
  const changeMode = next => {
    if (next === mode) return;
    setMode(next);
    runCheck({ mode: next });
  };
  const changeFromDate = next => {
    setFromDate(next);
    runCheck({ fromDate: next });
  };
  const changeToDate = next => {
    setToDate(next);
    runCheck({ toDate: next });
  };

  const saveAsDefault = async () => {
    const name = tallyCompany.trim();
    if (!name) {
      Alert.alert('Tally company', 'Enter the company name exactly as it is in Tally.');
      return;
    }
    setSavingDefault(true);
    setError(null);
    try {
      const saved = await tallyApi.updateSettings({
        tallyCompanyName: name,
        tallyGodownName: godownName.trim() || null,
      });
      setSavedTallyCompany(saved?.tallyCompanyName || name);
      Alert.alert('Saved', 'This Tally company will be filled in next time.');
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setSavingDefault(false);
    }
  };

  const shareFile = async file => {
    try {
      const how = await shareXmlFile(file.fileName, file.xml);
      if (how === 'text') {
        Alert.alert(
          'Shared as text',
          'Sharing the .xml file needs the rebuilt app. Until then, save the shared text as a .xml file on the Tally computer.',
        );
      }
    } catch (e) {
      setError(e?.message || 'Could not share the file');
    }
  };

  const downloadFile = async file => {
    setDownloading(true);
    try {
      const { location } = await downloadXmlFile(file.fileName, file.xml);
      if (location) Alert.alert('Downloaded', `Saved to ${location}`);
    } catch (e) {
      setError(e?.message || 'Could not save the file');
    } finally {
      setDownloading(false);
    }
  };

  const doExport = async () => {
    if (!tallyCompany.trim()) {
      Alert.alert('Tally company', 'Enter "Migrate Data into Tally Company" first.');
      return;
    }
    setExporting(true);
    setError(null);
    try {
      const file = await tallyApi.exportProductMasters(options());
      setLastExport(file);
      runCheck();
      Alert.alert(
        'Export ready',
        `${file.fileName}\n\nDownload or share the file to the computer that runs Tally, ` +
          'then in Tally use Import → Masters. After the import succeeds, tap "Mark as imported".',
        [
          { text: 'Later', style: 'cancel' },
          { text: 'Download', onPress: () => downloadFile(file) },
          { text: 'Share', onPress: () => shareFile(file) },
        ],
      );
    } catch (e) {
      setError(tallyErrorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const confirmImported = () => {
    if (!lastExport?.runId) return;
    Alert.alert('Imported in Tally?', 'Mark this export as imported only after Tally showed no errors.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Yes, imported',
        onPress: async () => {
          setConfirming(true);
          try {
            await tallyApi.confirmExport(lastExport.runId);
            setLastExport(prev => (prev ? { ...prev, confirmed: true } : prev));
            runCheck();
          } catch (e) {
            setError(getErrorMessage(e));
          } finally {
            setConfirming(false);
          }
        },
      },
    ]);
  };

  if (loading) return <LoadingOverlay label="Loading Tally settings..." full />;

  const counts = check?.counts || {};
  const nothingToSend = !counts.units && !counts.groups && !counts.items;
  const noTallyCompany = !tallyCompany.trim();
  const productSelected = selected.productMaster;
  const accountsSelected = selected.accountMaster || selected.accountVoucher;
  const isDefault = tallyCompany.trim() && tallyCompany.trim() === savedTallyCompany;

  return (
    <ScreenContainer>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
          />
        }>
        {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}

        <Card title="What to Export" subtitle="Select the data to migrate to Tally.">
          {EXPORT_SECTIONS.map(section => (
            <View key={section.key} style={styles.section}>
              <Text style={styles.sectionTitle}>{section.title}</Text>
              {section.options.map(o => (
                <SelectOption
                  key={o.key}
                  label={o.label}
                  hint={o.hint}
                  ready={o.ready}
                  checked={!!selected[o.key]}
                  onPress={() => toggleSelected(o.key)}
                />
              ))}
            </View>
          ))}
          {accountsSelected ? (
            <Text style={styles.fieldHint}>Accounts export is not available yet. Only Product Master is exported for now.</Text>
          ) : null}
        </Card>

        <Card title="Migrate Data To Tally" subtitle="Product masters: Units → Stock Groups → Stock Items.">
          <ReadOnlyField
            label="Migrate Data from Company"
            value={companyName}
            hint="Your login company. Only its data is exported."
          />
          <Field
            label="Migrate Data into Tally Company *"
            value={tallyCompany}
            onChangeText={setTallyCompany}
            placeholder="Company name exactly as in Tally"
            autoCapitalize="words"
          />
          <View style={styles.defaultRow}>
            <Text style={styles.fieldHint}>
              {isDefault ? 'Saved as default ✓' : savedTallyCompany ? `Default: ${savedTallyCompany}` : 'No default saved'}
            </Text>
            {!isDefault ? (
              <TouchableOpacity onPress={saveAsDefault} disabled={savingDefault}>
                <Text style={styles.link}>{savingDefault ? 'Saving...' : 'Save as default'}</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <Label>Data Transfer</Label>
          <View style={styles.modeRow}>
            {EXPORT_MODES.map(m => (
              <TouchableOpacity
                key={m.key}
                onPress={() => changeMode(m.key)}
                style={[styles.modeChip, mode === m.key && styles.modeChipActive]}>
                <Text style={[styles.modeText, mode === m.key && styles.modeTextActive]}>{m.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.fieldHint}>{EXPORT_MODES.find(m => m.key === mode)?.hint}</Text>

          <View style={styles.dateRowWrap}>
            <DateField
              label="From Date"
              value={fromDate}
              onChange={changeFromDate}
              maximumDate={toDate ? fromISODate(toDate) : undefined}
            />
            <View style={{ width: spacing.sm }} />
            <DateField
              label="End Date"
              value={toDate}
              onChange={changeToDate}
              minimumDate={fromDate ? fromISODate(fromDate) : undefined}
            />
          </View>
          <Text style={styles.fieldHint}>Products created or changed between these dates. Leave empty for any date.</Text>
        </Card>

        <Card title="Check">
          <View style={styles.countRow}>
            <CountBox label="Units" value={counts.units} />
            <CountBox label="Groups" value={counts.groups} />
            <CountBox label="Items" value={counts.items} />
            <CountBox label="Skipped" value={counts.skipped} tone={counts.skipped ? 'bad' : undefined} />
          </View>

          <Button title="Check again" onPress={() => runCheck()} loading={checking} variant="ghost" size="sm" />

          {check?.items?.length ? (
            <View style={styles.list}>
              <Text style={styles.listTitle}>Will be sent</Text>
              {check.items.map(i => (
                <View key={i.id} style={styles.listRow}>
                  <Text style={styles.listName}>{i.tallyName}</Text>
                  <Text style={styles.listMeta}>
                    {i.group} · {i.unit} · HSN {i.hsnCode} · GST {i.gstRate}%
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {check?.skipped?.length ? (
            <View style={styles.list}>
              <Text style={[styles.listTitle, { color: colors.danger }]}>Skipped: fix these and check again</Text>
              {check.skipped.map(s => (
                <View key={s.id} style={[styles.listRow, styles.listRowBad]}>
                  <Text style={styles.listName}>{s.name}</Text>
                  {s.reasons.map(r => (
                    <Text key={r} style={styles.reason}>• {r}</Text>
                  ))}
                </View>
              ))}
            </View>
          ) : null}

          {check?.warnings?.length ? (
            <View style={styles.list}>
              <Text style={[styles.listTitle, { color: colors.amberText }]}>Warnings (still exported)</Text>
              {check.warnings.map((w, idx) => (
                <View key={`${w.id}-${idx}`} style={[styles.listRow, styles.listRowWarn]}>
                  <Text style={styles.listName}>{w.name}</Text>
                  <Text style={styles.reason}>• {w.message}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </Card>

        <Card title="Export XML">
          {!productSelected ? (
            <Text style={styles.note}>Select Product → Master above to export.</Text>
          ) : noTallyCompany ? (
            <Text style={styles.note}>Enter "Migrate Data into Tally Company" first.</Text>
          ) : nothingToSend ? (
            <Text style={styles.note}>
              {mode === 'not_migrated'
                ? 'Nothing left to migrate for these filters.'
                : 'No product passed the checks for these filters.'}
            </Text>
          ) : (
            <Text style={styles.note}>
              {counts.units} unit(s), {counts.groups} group(s) and {counts.items} item(s) go to "{tallyCompany.trim()}".
            </Text>
          )}
          <Button
            title="Migrate Data To Xml"
            onPress={doExport}
            loading={exporting}
            disabled={!productSelected || noTallyCompany || nothingToSend}
          />

          {lastExport ? (
            <View style={styles.lastExport}>
              <Text style={styles.listName}>{lastExport.fileName}</Text>
              <View style={styles.actionsRow}>
                <Button
                  title="Download"
                  onPress={() => downloadFile(lastExport)}
                  loading={downloading}
                  variant="outline"
                  size="sm"
                  style={styles.flex}
                />
                <View style={{ width: spacing.sm }} />
                <Button
                  title="Share"
                  onPress={() => shareFile(lastExport)}
                  variant="outline"
                  size="sm"
                  style={styles.flex}
                />
              </View>
              <View style={styles.actionsRow}>
                <Button
                  title={lastExport.confirmed ? 'Imported ✓' : 'Mark as imported'}
                  onPress={confirmImported}
                  loading={confirming}
                  disabled={!lastExport.runId || lastExport.confirmed}
                  variant="secondary"
                  size="sm"
                  style={styles.flex}
                />
              </View>
            </View>
          ) : null}
        </Card>

        <Card title="Tally settings" subtitle='Saved with "Save as default".'>
          <Field
            label="Godown name"
            value={godownName}
            onChangeText={setGodownName}
            placeholder="e.g. Main Location"
            hint="Not used yet; needed later for opening stock."
            autoCapitalize="words"
          />
          <Button title="Save settings" onPress={saveAsDefault} loading={savingDefault} variant="outline" size="sm" />
        </Card>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl * 2 },
  flex: { flex: 1 },
  headerLink: { ...typography.bodyBold, color: colors.primary, paddingHorizontal: spacing.sm },
  link: { ...typography.captionBold, color: colors.primary },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  cardTitle: { ...typography.h3, color: colors.text },
  cardSubtitle: { ...typography.caption, color: colors.textMuted, marginTop: 2, marginBottom: spacing.md },
  field: { marginBottom: spacing.sm },
  fieldLabel: { ...typography.captionBold, color: colors.text, marginBottom: 6 },
  fieldHint: { ...typography.caption, color: colors.textMuted, marginTop: 4, marginBottom: spacing.sm },
  input: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    ...typography.body,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  inputReadOnly: { backgroundColor: colors.surfaceSubtle },
  readOnlyText: { ...typography.body, color: colors.text },
  placeholder: { ...typography.body, color: colors.textMuted },
  defaultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: -spacing.xs,
    marginBottom: spacing.sm,
  },
  section: { marginBottom: spacing.sm },
  sectionTitle: {
    ...typography.tiny,
    color: colors.textMuted,
    textTransform: 'uppercase',
    marginBottom: spacing.xs,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    marginBottom: spacing.xs,
  },
  optionActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
    backgroundColor: colors.surface,
  },
  checkboxActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkMark: { color: '#fff', fontWeight: '700', fontSize: 14, lineHeight: 16 },
  optionLabel: { ...typography.bodyBold, color: colors.text },
  optionLabelActive: { color: colors.primary },
  optionHint: { ...typography.caption, color: colors.textMuted, marginTop: 1 },
  soonBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.warningSoft,
  },
  soonText: { ...typography.tiny, color: colors.amberText },
  modeRow: { flexDirection: 'row', flexWrap: 'wrap' },
  modeChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    marginRight: spacing.sm,
    marginBottom: spacing.xs,
  },
  modeChipActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  modeText: { ...typography.captionBold, color: colors.textMuted },
  modeTextActive: { color: colors.primary },
  dateRowWrap: { flexDirection: 'row', marginTop: spacing.xs },
  dateRow: { flexDirection: 'row', alignItems: 'center' },
  dateInput: { flex: 1 },
  clearBtn: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  clearText: { ...typography.bodyBold, color: colors.textMuted },
  countRow: { flexDirection: 'row', marginVertical: spacing.sm },
  countBox: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    marginHorizontal: 3,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
  },
  countBoxBad: { backgroundColor: colors.dangerSoft },
  countValue: { ...typography.h2, color: colors.text },
  countLabel: { ...typography.tiny, color: colors.textMuted },
  list: { marginTop: spacing.md },
  listTitle: { ...typography.tiny, color: colors.textMuted, textTransform: 'uppercase', marginBottom: spacing.xs },
  listRow: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSubtle,
    marginBottom: spacing.xs,
  },
  listRowBad: { backgroundColor: colors.dangerSoft },
  listRowWarn: { backgroundColor: colors.warningSoft },
  listName: { ...typography.bodyBold, color: colors.text },
  listMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  reason: { ...typography.caption, color: colors.text, marginTop: 2 },
  note: { ...typography.body, color: colors.textMuted, marginBottom: spacing.md },
  lastExport: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  actionsRow: { flexDirection: 'row', marginTop: spacing.sm },
});
