import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import ScreenContainer from '../../components/ScreenContainer';
import StateBadge from '../../components/StateBadge';
import { customerInvoicesApi } from '../../api/sales';
import { navigationScreen } from '../../navigation/navigationScreen/navigationScreen';
import { colors, radius, spacing, shadows, typography } from '../../theme/theme';
import { formatDate } from '../../utils/dateUtils';

const BILL_TABS = [
  { key: 'all', label: 'All Bills' },
  { key: 'draft', label: 'Draft' },
  { key: 'open', label: 'Open' },
  { key: 'paid', label: 'Paid' },
  { key: 'cancelled', label: 'Cancelled' },
];

/** Credit note states (Odoo): Draft -> Confirm (Product Wise) -> Posted. */
const CREDIT_TABS = [
  { key: 'all', label: 'All Credit Notes' },
  { key: 'draft', label: 'Draft' },
  { key: 'confirm', label: 'Confirm' },
  { key: 'open', label: 'Posted' },
  { key: 'cancelled', label: 'Cancelled' },
];

/** Customer Bills and Credit Notes share this screen. */
const MODES = [
  { key: 'bills', label: '🧾 Customer Bills' },
  { key: 'credit', label: '↩ Credit Notes' },
];

const isCreditNote = inv =>
  inv.moveType === 'out_refund' || /^(RINV|CN)\//.test(String(inv.invoiceNumber || ''));

export default function CustomerInvoicesScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const [mode, setMode] = useState(route?.params?.mode === 'credit' ? 'credit' : 'bills');

  // code start by jamshed ali - sync mode when navigated with { mode: 'credit' | 'bills' }
  useEffect(() => {
    if (route?.params?.mode === 'credit' || route?.params?.mode === 'bills') {
      setMode(route.params.mode);
      setActiveTab('all');
    }
  }, [route?.params?.mode]);
  // code end by jamshed ali
  const isCreditMode = mode === 'credit';
  const TABS = isCreditMode ? CREDIT_TABS : BILL_TABS;

  useEffect(() => {
    navigation.setOptions({ title: isCreditMode ? 'Credit Notes' : 'Customer Bills' });
  }, [navigation, isCreditMode]);

  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState('list'); // 'list' | 'grid'

  const fetchInvoices = useCallback(async () => {
    try {
      const res = await customerInvoicesApi.list({ limit: 100 });
      const items = res?.items || res?.data || (Array.isArray(res) ? res : []);
      setInvoices(items);
    } catch {
      setInvoices([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  useEffect(() => {
    const unsub = navigation.addListener('focus', () => {
      fetchInvoices();
    });
    return unsub;
  }, [navigation, fetchInvoices]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchInvoices();
  }, [fetchInvoices]);

  // Financial KPI calculations
  const kpis = useMemo(() => {
    let totalInvoiced = 0;
    let totalResidual = 0;
    let paidCount = 0;
    let openCount = 0;
    let toValidate = 0;

    invoices.forEach(inv => {
      if (isCreditNote(inv) !== isCreditMode) return;
      const total = Number(inv.amountTotal || 0);
      const residual = Number(inv.residualAmount ?? inv.amountTotal ?? 0);
      const state = inv.state?.toLowerCase();

      if (state !== 'cancelled') {
        totalInvoiced += total;
        if (state === 'open' || state === 'posted') {
          totalResidual += residual;
          openCount += 1;
        } else if (state === 'paid') {
          paidCount += 1;
        } else if (state === 'draft' || state === 'confirm') {
          toValidate += 1;
        }
      }
    });

    return { totalInvoiced, totalResidual, paidCount, openCount, toValidate };
  }, [invoices, isCreditMode]);

  // Filter & Search
  const filteredInvoices = useMemo(() => {
    return invoices.filter(inv => {
      // Customer Bills vs Credit Notes
      if (isCreditNote(inv) !== isCreditMode) return false;
      const st = inv.state?.toLowerCase() || 'draft';
      if (activeTab === 'draft' && st !== 'draft') return false;
      if (activeTab === 'confirm' && st !== 'confirm') return false;
      if (activeTab === 'open' && st !== 'open' && st !== 'posted') return false;
      if (activeTab === 'paid' && st !== 'paid') return false;
      if (activeTab === 'cancelled' && st !== 'cancelled') return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const num = (inv.invoiceNumber || (inv.state === 'draft' ? 'draft' : '')).toLowerCase();
        const cName = (inv.customerName || inv.customer?.name || '').toLowerCase();
        const deliverTo = (inv.deliveryAddress || '').toLowerCase();
        const soRef = (inv.sourceDocument || '').toLowerCase();
        return (
          num.includes(q) ||
          cName.includes(q) ||
          deliverTo.includes(q) ||
          soRef.includes(q)
        );
      }

      return true;
    });
  }, [invoices, activeTab, searchQuery, isCreditMode]);

  const renderListItem = ({ item }) => {
    const invState = item.state || 'draft';
    const total = Number(item.amountTotal || 0);
    const residual = Number(item.residualAmount ?? item.amountTotal ?? 0);
    const dateStr = item.invoiceDate
      ? formatDate(item.invoiceDate)
      : item.createdAt
      ? formatDate(item.createdAt)
      : '';

    const cn = isCreditNote(item);
    const displayName =
      invState === 'draft' && (!item.invoiceNumber || item.invoiceNumber.startsWith('DRAFT'))
        ? cn
          ? 'Draft Credit Note'
          : 'Draft Bill'
        : item.invoiceNumber || (cn ? 'Credit Note' : 'Customer Bill');
    const customerName = item.customerName || item.customer?.name || 'Customer';

    return (
      <TouchableOpacity
        style={[styles.listCard, shadows.xs]}
        activeOpacity={0.7}
        onPress={() =>
          navigation.navigate(navigationScreen.CUSTOMER_INVOICE_DETAIL, {
            invoiceId: item.id,
            invoice: item,
            bill: item,
            billId: item.id,
          })
        }>
        {/* Top: Bill Number + SO Ref + State Badge */}
        <View style={styles.listCardHeader}>
          <View style={styles.listNumberGroup}>
            <Text style={styles.listBillNumber}>{displayName}</Text>
            {item.sourceDocument ? (
              <View style={styles.listSoBadge}>
                <Text style={styles.listSoBadgeText}>
                  {cn ? 'Against' : 'SO'}: {item.sourceDocument}
                </Text>
              </View>
            ) : null}
          </View>
          <StateBadge state={invState} />
        </View>

        {/* Middle: Customer + Meta + Amount */}
        <View style={styles.listCardMiddle}>
          <View style={styles.listCustomerCol}>
            <Text style={styles.listCustomerText} numberOfLines={1}>
              🏢 {customerName}
            </Text>
            <Text style={styles.listMetaText} numberOfLines={1}>
              📅 {dateStr || 'Today'}{item.dueDate ? ` · Due: ${formatDate(item.dueDate)}` : ''}
            </Text>
          </View>

          <View style={styles.listAmountCol}>
            <Text style={styles.listAmountLabel}>{cn ? 'Credit Total' : 'Grand Total'}</Text>
            <Text style={styles.listAmountValue}>
              {item.currency || 'INR'} {total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </Text>
            {invState !== 'draft' && !cn && (
              <Text
                style={[
                  styles.listResidualText,
                  residual > 0 ? styles.amountResidualDue : styles.amountResidualZero,
                ]}>
                Due: {item.currency || 'INR'} {residual.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </Text>
            )}
          </View>
        </View>

        {/* Bottom Quick Action Strip */}
        <View style={styles.listActionStrip}>
          {cn ? (
            <Text style={invState === 'draft' || invState === 'confirm' ? styles.listActionDraft : styles.listActionPaid}>
              {invState === 'draft'
                ? `✏️ Draft Credit Note${item.creditNoteType === 'value_wise' ? ' · Value Wise' : item.creditNoteType === 'product_wise' ? ' · Product Wise' : ''} (Tap to edit / validate) ›`
                : invState === 'confirm'
                ? '✓ Confirmed (Tap to validate) ›'
                : invState === 'cancelled'
                ? '✕ Cancelled ›'
                : '✓ Posted · View Credit Note & Voucher ›'}
            </Text>
          ) : invState === 'draft' ? (
            <Text style={styles.listActionDraft}>✏️ Draft Bill (Tap to validate / edit quantities) ›</Text>
          ) : invState === 'paid' ? (
            <Text style={styles.listActionPaid}>✓ Paid & Reconciled · View Ledger Voucher ›</Text>
          ) : (
            <Text style={styles.listActionOpen}>💳 Open Bill (Tap to register payment / view voucher) ›</Text>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  const renderInvoiceCard = ({ item }) => {
    const invState = item.state || 'draft';
    const total = Number(item.amountTotal || 0);
    const residual = Number(item.residualAmount ?? item.amountTotal ?? 0);
    const dateStr = item.invoiceDate
      ? formatDate(item.invoiceDate)
      : item.createdAt
      ? formatDate(item.createdAt)
      : '';

    const cn = isCreditNote(item);
    const displayName =
      invState === 'draft' && (!item.invoiceNumber || item.invoiceNumber.startsWith('DRAFT'))
        ? cn
          ? 'Draft Credit Note'
          : 'Draft Bill'
        : item.invoiceNumber || (cn ? 'Credit Note' : 'Customer Bill');

    return (
      <TouchableOpacity
        style={[styles.card, shadows.sm]}
        activeOpacity={0.8}
        onPress={() =>
          navigation.navigate(navigationScreen.CUSTOMER_INVOICE_DETAIL, {
            invoiceId: item.id,
            invoice: item,
            bill: item,
            billId: item.id,
          })
        }>
        {/* Top row: Bill number, Date & State */}
        <View style={styles.cardHeader}>
          <View style={{ flex: 1, marginRight: spacing.xs }}>
            <Text style={styles.billNumber}>{displayName}</Text>
            {item.sourceDocument ? (
              <Text style={styles.invNumber}>SO Ref: {item.sourceDocument}</Text>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: 2 }}>
              {dateStr ? (
                <Text style={styles.billDate}>Bill Date: {dateStr}</Text>
              ) : null}
              {item.dueDate ? (
                <Text style={styles.billDate}> · Due: {formatDate(item.dueDate)}</Text>
              ) : null}
            </View>
          </View>
          <StateBadge state={invState} />
        </View>

        {/* Customer info */}
        <View style={styles.vendorRow}>
          <Text style={styles.vendorLabel}>Customer:</Text>
          <Text style={styles.vendorName} numberOfLines={1}>
            {item.customerName || item.customer?.name || 'Unknown Customer'}
          </Text>
        </View>

        {/* Deliver To */}
        {(Boolean(item.deliveryAddress) || Boolean(item.warehouse?.name)) && (
          <View style={styles.vendorRow}>
            <Text style={styles.vendorLabel}>Deliver To:</Text>
            <Text style={[styles.vendorName, { color: '#059669' }]} numberOfLines={1}>
              📦 {item.deliveryAddress || (item.warehouse?.name ? `${item.warehouse.name}: Outgoing` : '')}
            </Text>
          </View>
        )}

        {/* Extra info: Source SO */}
        <View style={styles.metaRow}>
          {item.sourceDocument ? (
            <View style={styles.tag}>
              <Text style={styles.tagText}>
                {cn ? 'Against' : 'SO'}: {item.sourceDocument}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Divider */}
        <View style={styles.cardDivider} />

        {/* Financial Footer */}
        <View style={styles.cardFooter}>
          <View>
            <Text style={styles.amountLabel}>{cn ? 'Credit Total' : 'Total Invoiced'}</Text>
            <Text style={styles.amountTotal}>
              {item.currency || 'INR'} {total.toFixed(2)}
            </Text>
          </View>

          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.amountLabel}>Residual Due</Text>
            <Text
              style={[
                styles.amountResidual,
                residual > 0 ? styles.amountResidualDue : styles.amountResidualZero,
              ]}>
              {item.currency || 'INR'} {residual.toFixed(2)}
            </Text>
          </View>
        </View>

        {/* View Details Action Link */}
        <View style={styles.actionRow}>
          <Text style={styles.actionText}>
            {cn ? 'View Credit Note & Ledger →' : 'View Bill & Double-Entry Ledger →'}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <ScreenContainer>
      {/* Search Header */}
      <View style={styles.topHeader}>
        <View style={styles.searchRow}>
          <View style={[styles.searchBar, { flex: 1 }]}>
            <Text style={styles.searchIcon}>🔍</Text>
            <TextInput
              style={styles.searchInput}
              placeholder="Search by Bill #, Customer, or SO..."
              placeholderTextColor={colors.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Text style={styles.clearIcon}>✕</Text>
              </TouchableOpacity>
            )}
          </View>
          {/* code start by jamshed ali - direct Create Credit Note / Invoice button (Odoo style) */}
          <TouchableOpacity
            style={styles.directCreateBtn}
            activeOpacity={0.85}
            onPress={() =>
              navigation.navigate(navigationScreen.CUSTOMER_INVOICE_DETAIL, {
                isNew: true,
                ...(isCreditMode ? { isCreditNote: true, moveType: 'out_refund' } : {}),
              })
            }>
            <Text style={styles.directCreateBtnText}>
              {isCreditMode ? '+ Create Credit Note' : '+ Create Invoice'}
            </Text>
          </TouchableOpacity>
          {/* code end by jamshed ali */}
        </View>

        {/* Customer Bills | Credit Notes */}
        <View style={styles.modeSwitch}>
          {MODES.map(m => {
            const on = mode === m.key;
            return (
              <TouchableOpacity
                key={m.key}
                style={[styles.modeItem, on && styles.modeItemActive]}
                activeOpacity={0.8}
                onPress={() => {
                  setMode(m.key);
                  setActiveTab('all');
                }}>
                <Text style={[styles.modeText, on && styles.modeTextActive]}>{m.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* KPI Summary Cards */}
        <View style={styles.kpiContainer}>
          <View style={[styles.kpiCard, styles.kpiCardBlue]}>
            <Text style={styles.kpiTitle}>{isCreditMode ? 'TOTAL CREDITED' : 'TOTAL INVOICED'}</Text>
            <Text style={styles.kpiValue}>₹{kpis.totalInvoiced.toLocaleString('en-IN')}</Text>
          </View>

          <View style={[styles.kpiCard, styles.kpiCardOrange]}>
            <Text style={styles.kpiTitle}>{isCreditMode ? 'TO VALIDATE' : 'OUTSTANDING DUE'}</Text>
            <Text style={[styles.kpiValue, { color: '#C2410C' }]}>
              {isCreditMode ? kpis.toValidate : `₹${kpis.totalResidual.toLocaleString('en-IN')}`}
            </Text>
          </View>

          <View style={[styles.kpiCard, styles.kpiCardGreen]}>
            <Text style={styles.kpiTitle}>{isCreditMode ? 'POSTED' : 'PAID BILLS'}</Text>
            <Text style={[styles.kpiValue, { color: '#15803D' }]}>
              {isCreditMode ? kpis.openCount + kpis.paidCount : kpis.paidCount}
            </Text>
          </View>
        </View>

        {/* Filter Tabs */}
        <View style={styles.tabBar}>
          {TABS.map(tab => {
            const isActive = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.tabButton, isActive && styles.tabButtonActive]}
                onPress={() => setActiveTab(tab.key)}>
                <Text style={[styles.tabButtonText, isActive && styles.tabButtonTextActive]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* View Mode Toggle Row */}
      <View style={styles.viewToggleRow}>
        <Text style={styles.viewCountText}>
          {filteredInvoices.length}{' '}
          {isCreditMode
            ? filteredInvoices.length === 1
              ? 'Credit Note'
              : 'Credit Notes'
            : filteredInvoices.length === 1
            ? 'Customer Bill'
            : 'Customer Bills'}
        </Text>
        <View style={styles.toggleButtonGroup}>
          <TouchableOpacity
            style={[styles.viewToggleBtn, viewMode === 'list' && styles.viewToggleBtnActive]}
            activeOpacity={0.7}
            onPress={() => setViewMode('list')}>
            <Text
              style={[
                styles.viewToggleBtnText,
                viewMode === 'list' && styles.viewToggleBtnTextActive,
              ]}>
              ☰ List
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.viewToggleBtn, viewMode === 'grid' && styles.viewToggleBtnActive]}
            activeOpacity={0.7}
            onPress={() => setViewMode('grid')}>
            <Text
              style={[
                styles.viewToggleBtnText,
                viewMode === 'grid' && styles.viewToggleBtnTextActive,
              ]}>
              ⊞ Grid
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Invoice List */}
      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>{isCreditMode ? 'Loading Credit Notes...' : 'Loading Customer Bills...'}</Text>
        </View>
      ) : (
        <FlatList
          key={viewMode}
          data={filteredInvoices}
          keyExtractor={item => String(item.id)}
          renderItem={viewMode === 'list' ? renderListItem : renderInvoiceCard}
          contentContainerStyle={viewMode === 'list' ? styles.listModeContent : styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[colors.primary]}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>{isCreditMode ? '↩' : '🧾'}</Text>
              <Text style={styles.emptyTitle}>{isCreditMode ? 'No Credit Notes Found' : 'No Customer Bills Found'}</Text>
              <Text style={styles.emptySubtitle}>
                {searchQuery
                  ? 'No documents match your search criteria.'
                  : isCreditMode
                  ? 'Create a credit note directly, or open a validated customer bill and tap "Add Credit Note".'
                  : 'Create a customer invoice directly, or approve a Sales Order.'}
              </Text>
              {!searchQuery && (
                <TouchableOpacity
                  style={styles.emptyDirectBtn}
                  activeOpacity={0.85}
                  onPress={() =>
                    navigation.navigate(navigationScreen.CUSTOMER_INVOICE_DETAIL, {
                      isNew: true,
                      ...(isCreditMode ? { isCreditNote: true, moveType: 'out_refund' } : {}),
                    })
                  }>
                  <Text style={styles.emptyDirectBtnText}>
                    {isCreditMode ? '+ Create Credit Note' : '+ Create Invoice'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          }
        />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topHeader: {
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  directCreateBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  directCreateBtnText: {
    color: colors.textInverted,
    fontSize: 12,
    fontWeight: '800',
  },
  emptyDirectBtn: {
    marginTop: spacing.md,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  emptyDirectBtnText: {
    color: colors.textInverted,
    ...typography.bodyBold,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    height: 42,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchIcon: {
    fontSize: 16,
    marginRight: spacing.xs,
  },
  searchInput: {
    flex: 1,
    ...typography.body,
    color: colors.text,
    paddingVertical: 0,
  },
  clearIcon: {
    fontSize: 14,
    color: colors.textMuted,
    padding: spacing.xs,
  },
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    padding: 3,
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modeItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.sm },
  modeItemActive: { backgroundColor: colors.surface, ...shadows.sm },
  modeText: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  modeTextActive: { color: colors.text },
  kpiContainer: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  kpiCard: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: radius.xs,
    borderWidth: 1,
    alignItems: 'center',
  },
  kpiCardBlue: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  kpiCardOrange: {
    backgroundColor: '#FFF7ED',
    borderColor: '#FFEDD5',
  },
  kpiCardGreen: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  kpiTitle: {
    fontSize: 9,
    fontWeight: '800',
    color: colors.textMuted,
    letterSpacing: 0.5,
    marginBottom: 2,
    textAlign: 'center',
  },
  kpiValue: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1D4ED8',
    textAlign: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    marginTop: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabButtonActive: {
    borderBottomColor: colors.primary,
  },
  tabButtonText: {
    ...typography.caption,
    color: colors.textMuted,
    fontWeight: '600',
  },
  tabButtonTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  listContent: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.xs,
  },
  billNumber: {
    ...typography.h3,
    color: colors.text,
    fontWeight: '700',
  },
  invNumber: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '600',
    marginTop: 1,
  },
  billDate: {
    ...typography.tiny,
    color: colors.textMuted,
  },
  vendorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  vendorLabel: {
    ...typography.caption,
    color: colors.textMuted,
    width: 75,
  },
  vendorName: {
    ...typography.bodyBold,
    color: colors.text,
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.xs,
    flexWrap: 'wrap',
  },
  tag: {
    backgroundColor: colors.surfaceSubtle,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tagText: {
    ...typography.tiny,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  cardDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.sm,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  amountLabel: {
    ...typography.tiny,
    color: colors.textMuted,
    marginBottom: 2,
    textTransform: 'uppercase',
  },
  amountTotal: {
    ...typography.bodyBold,
    color: colors.text,
  },
  amountResidual: {
    ...typography.bodyBold,
  },
  amountResidualDue: {
    color: '#C2410C',
  },
  amountResidualZero: {
    color: '#15803D',
  },
  actionRow: {
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceSubtle,
    alignItems: 'flex-end',
  },
  actionText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: spacing.sm,
    ...typography.body,
    color: colors.textMuted,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxl,
  },
  emptyIcon: {
    fontSize: 40,
    marginBottom: spacing.sm,
  },
  emptyTitle: {
    ...typography.h3,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  emptySubtitle: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
    maxWidth: 260,
  },
  viewToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    backgroundColor: colors.surfaceSubtle,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  viewCountText: {
    ...typography.caption,
    color: colors.textMuted,
    fontWeight: '700',
  },
  toggleButtonGroup: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: radius.xs,
    padding: 2,
  },
  viewToggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.xs,
  },
  viewToggleBtnActive: {
    backgroundColor: colors.surface,
    ...shadows.xs,
  },
  viewToggleBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  viewToggleBtnTextActive: {
    color: colors.primary,
    fontWeight: '800',
  },
  listModeContent: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
  },
  listCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    padding: spacing.sm + 2,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  listCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  listNumberGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.xs,
  },
  listBillNumber: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
  },
  listSoBadge: {
    marginLeft: 6,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.xs,
  },
  listSoBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#2563EB',
  },
  listCardMiddle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  listCustomerCol: {
    flex: 1,
    paddingRight: spacing.sm,
  },
  listCustomerText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  listMetaText: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  listAmountCol: {
    alignItems: 'flex-end',
  },
  listAmountLabel: {
    fontSize: 9,
    color: colors.textMuted,
    textTransform: 'uppercase',
    fontWeight: '700',
  },
  listAmountValue: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.primary,
  },
  listResidualText: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 1,
  },
  listActionStrip: {
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceSubtle,
  },
  listActionDraft: {
    fontSize: 11,
    fontWeight: '700',
    color: '#D97706',
  },
  listActionPaid: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803D',
  },
  listActionOpen: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
});
