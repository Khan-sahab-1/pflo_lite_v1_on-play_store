import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import ScreenContainer from '../../components/ScreenContainer';
import HeaderActionButton from '../../components/HeaderActionButton';
import StateBadge from '../../components/StateBadge';
import { EmptyState, ErrorBanner, LoadingOverlay } from '../../components/Feedback';
import { getErrorMessage } from '../../api/client';
import {
  displayMoveName,
  formatAmount,
  formatDateTime,
  journalEntriesApi,
  MOVE_TYPE_LABELS,
} from '../../api/journalEntries';
import { colors, radius, shadows, spacing, typography } from '../../theme/theme';
import { formatDate } from '../../utils/dateUtils';
import { navigationScreen } from '../../navigation/navigationScreen/navigationScreen';

const STATE_TABS = [
  { key: 'all', label: 'All' },
  { key: 'draft', label: 'Draft' },
  { key: 'posted', label: 'Posted' },
  { key: 'cancelled', label: 'Cancelled' },
];

// Filter chips: each maps to the account.move types it covers.
const TYPE_FILTERS = [
  { key: 'all', label: 'All', types: [] },
  { key: 'manual', label: 'Manual', types: ['entry'] },
  { key: 'bills', label: 'Vendor Bills', types: ['in_invoice'] },
  { key: 'invoices', label: 'Customer Invoices', types: ['out_invoice'] },
  { key: 'payments', label: 'Payments', types: ['in_payment', 'out_payment'] },
  { key: 'refunds', label: 'Credit Notes', types: ['out_refund', 'in_refund'] },
];

const TYPE_COLORS = {
  entry: { bg: '#EEF0FD', fg: '#3543D6' },
  in_invoice: { bg: '#FFF3DC', fg: '#8A5A00' },
  out_invoice: { bg: '#E6F9F0', fg: '#047857' },
  in_payment: { bg: '#E0F2FE', fg: '#0369A1' },
  out_payment: { bg: '#E0F2FE', fg: '#0369A1' },
  out_refund: { bg: '#FFF0F0', fg: '#B42323' },
  in_refund: { bg: '#FFF0F0', fg: '#B42323' },
};

const PAGE_SIZE = 30;

export default function JournalEntriesListScreen({ navigation }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);

  const [stateTab, setStateTab] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const requestId = useRef(0);

  const handleNew = useCallback(() => {
    navigation.navigate(navigationScreen.JOURNAL_ENTRY_FORM);
  }, [navigation]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: 'Journal Entries',
      headerRight: () => <HeaderActionButton title="+ New" onPress={handleNew} />,
    });
  }, [navigation, handleNew]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(
    async ({ nextPage = 1, mode = 'initial' } = {}) => {
      const id = ++requestId.current;
      if (mode === 'refresh') setRefreshing(true);
      else if (mode === 'more') setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await journalEntriesApi.list({
          state: stateTab,
          moveTypes: TYPE_FILTERS.find(f => f.key === typeFilter)?.types,
          search: debouncedSearch || undefined,
          page: nextPage,
          limit: PAGE_SIZE,
        });
        if (id !== requestId.current) return;
        const list = res?.items || res?.data || [];
        setItems(prev => (nextPage === 1 ? list : [...prev, ...list]));
        setTotal(res?.total ?? list.length);
        setTotalPages(res?.totalPages ?? 1);
        setPage(nextPage);
      } catch (e) {
        if (id === requestId.current) setError(getErrorMessage(e));
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [stateTab, typeFilter, debouncedSearch],
  );

  useEffect(() => {
    load();
  }, [load]);

  // Refresh when coming back from the form / detail screens.
  const firstFocus = useRef(true);
  useEffect(() => {
    const unsub = navigation.addListener('focus', () => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      load({ mode: 'refresh' });
    });
    return unsub;
  }, [navigation, load]);

  const loadMore = () => {
    if (loading || loadingMore || refreshing || page >= totalPages) return;
    load({ nextPage: page + 1, mode: 'more' });
  };

  const renderItem = ({ item }) => {
    const lines = item.lines || [];
    const accountsPreview = lines
      .slice(0, 2)
      .map(l => l.account?.name || l.account?.code)
      .filter(Boolean)
      .join(' · ');
    const typeColor = TYPE_COLORS[item.moveType] || TYPE_COLORS.entry;
    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.75}
        onPress={() => navigation.navigate(navigationScreen.JOURNAL_ENTRY_DETAIL, { id: item.id })}>
        <View style={styles.cardTop}>
          <View style={styles.flex}>
            <Text style={[styles.moveName, item.state === 'draft' && styles.moveNameDraft]} numberOfLines={1}>
              {displayMoveName(item)}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              📅 {formatDate(item.date)} · {item.journal?.name || 'Journal'}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              🕒 Created {formatDateTime(item.createdAt)}
            </Text>
          </View>
          <StateBadge state={item.state} />
        </View>

        <View style={styles.badgeRow}>
          <View style={[styles.typeBadge, { backgroundColor: typeColor.bg }]}>
            <Text style={[styles.typeBadgeText, { color: typeColor.fg }]}>
              {MOVE_TYPE_LABELS[item.moveType] || item.moveType}
            </Text>
          </View>
        </View>

        {item.ref ? (
          <Text style={styles.ref} numberOfLines={1}>
            {item.ref}
          </Text>
        ) : null}

        <View style={styles.cardBottom}>
          <Text style={styles.accounts} numberOfLines={1}>
            {item.partner?.name ? `👤 ${item.partner.name}` : accountsPreview || `${lines.length} lines`}
          </Text>
          <Text style={styles.amount}>{formatAmount(item.amountTotal)}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <ScreenContainer>
      {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}

      <View style={styles.searchContainer}>
        <Text style={styles.searchIcon}>🔍</Text>
        <TextInput
          style={styles.searchInput}
          placeholder="Search number, reference, partner..."
          placeholderTextColor={colors.textMuted}
          value={search}
          onChangeText={setSearch}
          autoCorrect={false}
        />
        {search.length > 0 ? (
          <TouchableOpacity onPress={() => setSearch('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={styles.clearBtn}>✕</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.tabBar}>
        {STATE_TABS.map(tab => {
          const active = stateTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[styles.tab, active && styles.tabActive]}
              onPress={() => setStateTab(tab.key)}
              activeOpacity={0.7}>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipScroll}
        contentContainerStyle={styles.chipRow}>
        {TYPE_FILTERS.map(f => {
          const active = typeFilter === f.key;
          return (
            <TouchableOpacity
              key={f.key}
              style={[styles.toggle, active && styles.toggleActive]}
              onPress={() => setTypeFilter(f.key)}
              activeOpacity={0.7}>
              <Text style={[styles.toggleText, active && styles.toggleTextActive]}>{f.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={styles.filterRow}>
        <Text style={styles.countText}>
          {total} {total === 1 ? 'entry' : 'entries'}
        </Text>
      </View>

      {loading && items.length === 0 ? (
        <LoadingOverlay label="Loading journal entries..." />
      ) : (
        <FlatList
          data={items}
          keyExtractor={item => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load({ mode: 'refresh' })} />}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          ListFooterComponent={loadingMore ? <ActivityIndicator style={styles.footer} color={colors.primary} /> : null}
          ListEmptyComponent={
            <EmptyState
              icon="📒"
              title="No journal entries"
              subtitle={
                debouncedSearch
                  ? `Nothing matched "${debouncedSearch}".`
                  : 'Entries appear here when bills/invoices are validated, payments registered, or manual entries created.'
              }
              actionLabel="+ New Journal Entry"
              onAction={handleNew}
            />
          }
        />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, marginRight: spacing.sm },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.sm + 4,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    height: 42,
  },
  searchIcon: { fontSize: 14, marginRight: spacing.xs + 2 },
  searchInput: { flex: 1, ...typography.body, color: colors.text, paddingVertical: 0 },
  clearBtn: { fontSize: 14, color: colors.textMuted, paddingHorizontal: spacing.xs },
  tabBar: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: 6,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.xs + 3,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { ...typography.captionBold, color: colors.textMuted },
  tabTextActive: { color: colors.textInverted },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  countText: { ...typography.caption, color: colors.textMuted },
  chipScroll: { flexGrow: 0, marginTop: spacing.sm },
  chipRow: { paddingHorizontal: spacing.md, gap: 6 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing.sm },
  typeBadge: {
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  typeBadgeText: { ...typography.tiny, fontSize: 10 },
  toggle: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  toggleActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  toggleText: { ...typography.captionBold, color: colors.textMuted },
  toggleTextActive: { color: colors.primary },
  listContent: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl * 2, flexGrow: 1 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start' },
  moveName: { ...typography.h3, color: colors.text },
  moveNameDraft: { color: colors.textMuted, fontStyle: 'italic' },
  meta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  ref: { ...typography.body, color: colors.inkSoft, marginTop: spacing.sm },
  cardBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  accounts: { ...typography.caption, color: colors.textMuted, flex: 1, marginRight: spacing.sm },
  amount: { ...typography.bodyBold, color: colors.text },
  footer: { marginVertical: spacing.md },
});
