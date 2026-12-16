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

// code start by jamshed ali - enable Accounts Master, Voucher & Product Master export
const EXPORT_SECTIONS = [
  {
    key: 'accounts',
    title: 'Accounts',
    options: [
      { key: 'accountMaster', label: 'Master', hint: 'Account groups & ledgers', ready: true },
      { key: 'accountVoucher', label: 'Voucher / Invoice', hint: 'Invoices, bills, credit/debit notes & entries', ready: true },
    ],
  },
  {
    key: 'product',
    title: 'Product',
    options: [{ key: 'productMaster', label: 'Master', hint: 'Units, stock groups & items', ready: true }],
  },
];
// code end by jamshed ali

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
  // code start by jamshed ali - support Account Master + Voucher + Product Master dry-run & multi-export state
  const toggleSelected = key => {
    const next = { ...selected, [key]: !selected[key] };
    setSelected(next);
    if (key === 'accountMaster' && next.accountMaster && !accountCheck) {
      runCheck({}, next);
    }
    if (key === 'accountVoucher' && next.accountVoucher && !voucherCheck) {
      runCheck({}, next);
    }
    if (key === 'productMaster' && next.productMaster && !check) {
      runCheck({}, next);
    }
  };

  // Check & export
  const [check, setCheck] = useState(null);
  const [accountCheck, setAccountCheck] = useState(null);
  const [voucherCheck, setVoucherCheck] = useState(null);
  const [checking, setChecking] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [lastExports, setLastExports] = useState([]); // [{ kind, xml, runId, fileName, confirmed }]
  const [confirmingId, setConfirmingId] = useState(null);
  const [downloadingName, setDownloadingName] = useState(null);

  useLayoutEffect(() => {
    navigation.setOptions({ headerRight: renderHistoryLink(navigation) });
  }, [navigation]);

  const options = useCallback(
    (overrides = {}) => ({ mode, fromDate, toDate, tallyCompanyName: tallyCompany, ...overrides }),
    [mode, fromDate, toDate, tallyCompany],
  );

  const runCheck = useCallback(
    async (overrides = {}, sel = selected) => {
      setChecking(true);
      setError(null);
      try {
        const opts = options(overrides);
        const [prodRes, accRes, vchRes] = await Promise.all([
          sel.productMaster ? tallyApi.validateProductMasters(opts) : Promise.resolve(null),
          sel.accountMaster ? tallyApi.validateAccountMasters(opts) : Promise.resolve(null),
          sel.accountVoucher ? tallyApi.validateVouchers(opts) : Promise.resolve(null),
        ]);
        if (sel.productMaster) setCheck(prodRes);
        if (sel.accountMaster) setAccountCheck(accRes);
        if (sel.accountVoucher) setVoucherCheck(vchRes);
      } catch (e) {
        setError(getErrorMessage(e));
      } finally {
        setChecking(false);
      }
    },
    [options, selected],
  );

  const load = useCallback(async () => {
    setError(null);
    try {
      const settings = await tallyApi.getSettings();
      setCompanyName(settings?.companyName || '');
      setTallyCompany(settings?.tallyCompanyName || '');
      setSavedTallyCompany(settings?.tallyCompanyName || '');
      setGodownName(settings?.tallyGodownName || '');
      const initOpts = {
        mode,
        fromDate,
        toDate,
        tallyCompanyName: settings?.tallyCompanyName || '',
      };
      const [prodRes, accRes, vchRes] = await Promise.all([
        selected.productMaster ? tallyApi.validateProductMasters(initOpts) : Promise.resolve(null),
        selected.accountMaster ? tallyApi.validateAccountMasters(initOpts) : Promise.resolve(null),
        selected.accountVoucher ? tallyApi.validateVouchers(initOpts) : Promise.resolve(null),
      ]);
      if (prodRes) setCheck(prodRes);
      if (accRes) setAccountCheck(accRes);
      if (vchRes) setVoucherCheck(vchRes);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [mode, fromDate, toDate, selected.productMaster, selected.accountMaster, selected.accountVoucher]);
  // code end by jamshed ali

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

  // code start by jamshed ali - download, share, export & confirm for Product + Account Masters
  const downloadFile = async file => {
    setDownloadingName(file.fileName);
    try {
      const { location } = await downloadXmlFile(file.fileName, file.xml);
      if (location) Alert.alert('Downloaded', `Saved to ${location}`);
    } catch (e) {
      setError(e?.message || 'Could not save the file');
    } finally {
      setDownloadingName(null);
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
      const opts = options();
      const files = [];
      if (selected.accountMaster && (accCounts.accountGroups || accCounts.ledgers)) {
        const file = await tallyApi.exportAccountMasters(opts);
        files.push({ ...file, kind: 'Accounting Masters' });
      }
      if (selected.productMaster && (counts.units || counts.groups || counts.items)) {
        const file = await tallyApi.exportProductMasters(opts);
        files.push({ ...file, kind: 'Product Masters' });
      }
      if (selected.accountVoucher && voucherCounts.total) {
        const file = await tallyApi.exportVouchers(opts);
        files.push({ ...file, kind: 'Vouchers' });
      }
      if (!files.length) {
        setError('Nothing ready to export for the selected options.');
        return;
      }
      setLastExports(files);
      runCheck();
      const first = files[0];
      Alert.alert(
        files.length > 1 ? `${files.length} Exports ready` : 'Export ready',
        `${files.map(f => f.fileName).join('\n')}\n\nDownload or share the file(s) to the computer that runs Tally, ` +
          'then in Tally use Import → Masters (or Import → Vouchers). After the import succeeds, tap "Mark as imported".',
        files.length === 1
          ? [
              { text: 'Later', style: 'cancel' },
              { text: 'Download', onPress: () => downloadFile(first) },
              { text: 'Share', onPress: () => shareFile(first) },
            ]
          : [{ text: 'OK' }],
      );
    } catch (e) {
      setError(tallyErrorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const confirmImported = file => {
    if (!file?.runId) return;
    Alert.alert('Imported in Tally?', 'Mark this export as imported only after Tally showed no errors.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Yes, imported',
        onPress: async () => {
          setConfirmingId(file.runId);
          try {
            await tallyApi.confirmExport(file.runId);
            setLastExports(prev => prev.map(f => (f.runId === file.runId ? { ...f, confirmed: true } : f)));
            runCheck();
          } catch (e) {
            setError(getErrorMessage(e));
          } finally {
            setConfirmingId(null);
          }
        },
      },
    ]);
  };

  if (loading) return <LoadingOverlay label="Loading Tally settings..." full />;

  const counts = check?.counts || {};
  const accCounts = accountCheck?.counts || {};
  const voucherCounts = voucherCheck?.counts || {};
  const productSelected = selected.productMaster;
  const accountMasterSelected = selected.accountMaster;
  const voucherSelected = selected.accountVoucher;
  const anySelected = productSelected || accountMasterSelected || voucherSelected;
  const productNothingToSend = !productSelected || (!counts.units && !counts.groups && !counts.items);
  const accountNothingToSend = !accountMasterSelected || (!accCounts.accountGroups && !accCounts.ledgers);
  const voucherNothingToSend = !voucherSelected || !voucherCounts.total;
  const nothingToSend = productNothingToSend && accountNothingToSend && voucherNothingToSend;
  const noTallyCompany = !tallyCompany.trim();
  const isDefault = tallyCompany.trim() && tallyCompany.trim() === savedTallyCompany;
  // code end by jamshed ali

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
        </Card>

        <Card title="Migrate Data To Tally" subtitle="Masters (Groups/Ledgers/Items) & Vouchers (Invoices/Bills/Entries).">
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
          <Text style={styles.fieldHint}>Records created or changed between these dates. Leave empty for any date.</Text>
        </Card>

        {/* code start by jamshed ali - Check & Export cards for Product Masters and Accounting Masters */}
        {/* {accountMasterSelected ? (
          <Card title="Check (Accounting Masters)">
            <View style={styles.countRow}>
              <CountBox label="Groups" value={accCounts.accountGroups} />
              <CountBox label="Ledgers" value={accCounts.ledgers} />
              <CountBox label="Skipped" value={accCounts.skipped} tone={accCounts.skipped ? 'bad' : undefined} />
            </View>

            <Button title="Check again" onPress={() => runCheck()} loading={checking} variant="ghost" size="sm" />

            {accountCheck?.ledgers?.length ? (
              <View style={styles.list}>
                <Text style={styles.listTitle}>Ledgers to send</Text>
                {accountCheck.ledgers.map(l => (
                  <View key={l.id} style={styles.listRow}>
                    <Text style={styles.listName}>{l.tallyName}</Text>
                    <Text style={styles.listMeta}>
                      {l.code ? `${l.code} · ` : ''}{l.parent}
                      {l.gstDutyHead ? ` · GST ${l.gstDutyHead}` : ''}
                      {l.gstin ? ` · GSTIN ${l.gstin}` : ''}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            {accountCheck?.skipped?.length ? (
              <View style={styles.list}>
                <Text style={[styles.listTitle, { color: colors.danger }]}>Skipped: fix these and check again</Text>
                {accountCheck.skipped.map(s => (
                  <View key={s.id} style={[styles.listRow, styles.listRowBad]}>
                    <Text style={styles.listName}>{s.name}</Text>
                    {s.reasons.map(r => (
                      <Text key={r} style={styles.reason}>• {r}</Text>
                    ))}
                  </View>
                ))}
              </View>
            ) : null}

            {accountCheck?.warnings?.length ? (
              <View style={styles.list}>
                <Text style={[styles.listTitle, { color: colors.amberText }]}>Warnings (still exported)</Text>
                {accountCheck.warnings.map((w, idx) => (
                  <View key={`${w.id}-${idx}`} style={[styles.listRow, styles.listRowWarn]}>
                    <Text style={styles.listName}>{w.name}</Text>
                    <Text style={styles.reason}>• {w.message}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </Card>
        ) : null} */}

        {/* {productSelected ? (
          <Card title="Check (Product Masters)">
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
        ) : null} */}

        {/* {voucherSelected ? (
          <Card title="Check (Vouchers)">
            <View style={styles.countRow}>
              <CountBox label="Sales" value={voucherCounts.sales} />
              <CountBox label="Purchase" value={voucherCounts.purchase} />
              <CountBox label="CN / DN" value={(voucherCounts.creditNotes || 0) + (voucherCounts.debitNotes || 0)} />
              <CountBox
                label="Rcpt / Pay / Jrn"
                value={(voucherCounts.receipts || 0) + (voucherCounts.payments || 0) + (voucherCounts.journals || 0)}
              />
            </View>

            <Button title="Check again" onPress={() => runCheck()} loading={checking} variant="ghost" size="sm" />

            {voucherCheck?.vouchers?.length ? (
              <View style={styles.list}>
                <Text style={styles.listTitle}>Vouchers to send ({voucherCheck.vouchers.length})</Text>
                {voucherCheck.vouchers.map(v => (
                  <View key={`${v.sourceKind}-${v.id}`} style={styles.listRow}>
                    <Text style={styles.listName}>
                      {v.voucherNumber} · {v.voucherType}{v.isCancelled ? ' (Cancel)' : ''}
                    </Text>
                    <Text style={styles.listMeta}>
                      {v.date} · {v.partyName || '—'} · ₹{Number(v.amountTotal || 0).toLocaleString('en-IN')}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            {voucherCheck?.skipped?.length ? (
              <View style={styles.list}>
                <Text style={[styles.listTitle, { color: colors.danger }]}>Skipped: fix these and check again</Text>
                {voucherCheck.skipped.map(s => (
                  <View key={s.id} style={[styles.listRow, styles.listRowBad]}>
                    <Text style={styles.listName}>{s.name}</Text>
                    {s.reasons.map(r => (
                      <Text key={r} style={styles.reason}>• {r}</Text>
                    ))}
                  </View>
                ))}
              </View>
            ) : null}

            {voucherCheck?.warnings?.length ? (
              <View style={styles.list}>
                <Text style={[styles.listTitle, { color: colors.amberText }]}>Warnings (still exported)</Text>
                {voucherCheck.warnings.map((w, idx) => (
                  <View key={`${w.id}-${idx}`} style={[styles.listRow, styles.listRowWarn]}>
                    <Text style={styles.listName}>{w.name}</Text>
                    <Text style={styles.reason}>• {w.message}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </Card>
        ) : null} */}

        <Card title="Export XML">
          {!anySelected ? (
            <Text style={styles.note}>Select Accounts Master, Voucher / Invoice, or Product Master above to export.</Text>
          ) : noTallyCompany ? (
            <Text style={styles.note}>Enter "Migrate Data into Tally Company" first.</Text>
          ) : nothingToSend ? (
            <Text style={styles.note}>
              {mode === 'not_migrated'
                ? 'Nothing left to migrate for these filters.'
                : 'No record passed the checks for these filters.'}
            </Text>
          ) : (
            <Text style={styles.note}>
              {[
                accountMasterSelected && (accCounts.accountGroups || accCounts.ledgers)
                  ? `${accCounts.accountGroups || 0} account group(s) & ${accCounts.ledgers || 0} ledger(s)`
                  : null,
                voucherSelected && voucherCounts.total
                  ? `${voucherCounts.total} voucher(s)`
                  : null,
                productSelected && (counts.units || counts.groups || counts.items)
                  ? `${counts.units || 0} unit(s), ${counts.groups || 0} stock group(s) & ${counts.items || 0} item(s)`
                  : null,
              ]
                .filter(Boolean)
                .join(' + ')}{' '}
              go to "{tallyCompany.trim()}".
            </Text>
          )}
          <Button
            title="Migrate Data To Xml"
            onPress={doExport}
            loading={exporting}
            disabled={!anySelected || noTallyCompany || nothingToSend}
          />

          {lastExports.map(file => (
            <View key={file.fileName} style={styles.lastExport}>
              <Text style={styles.listMeta}>{file.kind}</Text>
              <Text style={styles.listName}>{file.fileName}</Text>
              <View style={styles.actionsRow}>
                <Button
                  title="Download"
                  onPress={() => downloadFile(file)}
                  loading={downloadingName === file.fileName}
                  variant="outline"
                  size="sm"
                  style={styles.flex}
                />
                <View style={{ width: spacing.sm }} />
                <Button
                  title="Share"
                  onPress={() => shareFile(file)}
                  variant="outline"
                  size="sm"
                  style={styles.flex}
                />
              </View>
              <View style={styles.actionsRow}>
                <Button
                  title={file.confirmed ? 'Imported ✓' : 'Mark as imported'}
                  onPress={() => confirmImported(file)}
                  loading={confirmingId === file.runId}
                  disabled={!file.runId || file.confirmed}
                  variant="secondary"
                  size="sm"
                  style={styles.flex}
                />
              </View>
            </View>
          ))}
        </Card>
        {/* code end by jamshed ali */}

        {/* <Card title="Tally settings" subtitle='Saved with "Save as default".'>
          <Field
            label="Godown name"
            value={godownName}
            onChangeText={setGodownName}
            placeholder="e.g. Main Location"
            hint="Default godown used in Voucher XML inventory entries."
            autoCapitalize="words"
          />
          <Button title="Save settings" onPress={saveAsDefault} loading={savingDefault} variant="outline" size="sm" />
        </Card> */}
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
