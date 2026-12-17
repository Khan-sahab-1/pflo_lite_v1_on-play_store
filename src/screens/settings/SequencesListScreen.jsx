// code start by jamshed ali - Sequences list screen under Settings -> Sequences
import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ScreenContainer from '../../components/ScreenContainer';
import SearchBar from '../../components/SearchBar';
import HeaderActionButton from '../../components/HeaderActionButton';
import {
  EmptyState,
  ErrorBanner,
  LoadingOverlay,
} from '../../components/Feedback';
import { getErrorMessage } from '../../api/client';
import {
  formatSequencePreview,
  getModelLabel,
  getResetLabel,
  sequencesApi,
} from '../../api/sequences';
import { useAuth } from '../../context/AuthContext';
import { isAdminUser, isManagementUser } from '../../utils/access';
import { navigationScreen } from '../../navigation/navigationScreen/navigationScreen';
import { colors, radius, shadows, spacing, typography } from '../../theme/theme';

export default function SequencesListScreen({ navigation }) {
  const { user } = useAuth();
  const canEdit =
    isAdminUser(user) || isManagementUser(user) || user?.role === 'accountant';

  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: canEdit
        ? () => (
            <HeaderActionButton
              title="New"
              icon="+"
              accessibilityLabel="Create new sequence"
              onPress={() => navigation.navigate(navigationScreen.SEQUENCE_FORM)}
            />
          )
        : undefined,
    });
  }, [navigation, canEdit]);

  const load = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await sequencesApi.list(
          debouncedSearch.trim() ? { search: debouncedSearch.trim() } : {},
        );
        setItems(Array.isArray(res?.data) ? res.data : []);
      } catch (e) {
        setError(getErrorMessage(e));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [debouncedSearch],
  );

  useFocusEffect(
    useCallback(() => {
      load(false);
    }, [load]),
  );

  const renderItem = ({ item }) => {
    const preview = formatSequencePreview(item);
    const rangeCount = Array.isArray(item.dateRanges) ? item.dateRanges.length : 0;

    return (
      <TouchableOpacity
        style={[styles.card, shadows.sm]}
        activeOpacity={0.75}
        onPress={() =>
          navigation.navigate(navigationScreen.SEQUENCE_FORM, {
            sequenceId: item.id,
          })
        }>
        <View style={styles.cardTopRow}>
          <View style={styles.titleBlock}>
            <Text style={styles.name} numberOfLines={1}>
              {item.name}
            </Text>
            <View style={styles.metaBadges}>
              <View style={styles.modelPill}>
                <Text style={styles.modelPillText}>
                  {getModelLabel(item.model)}
                </Text>
              </View>
              {item.code ? (
                <Text style={styles.codeText} numberOfLines={1}>
                  {item.code}
                </Text>
              ) : null}
            </View>
          </View>
          <View style={styles.previewBadge}>
            <Text style={styles.previewLabel}>PREVIEW</Text>
            <Text style={styles.previewValue} numberOfLines={1}>
              {preview}
            </Text>
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.statsRow}>
          <View style={styles.statItem}>
            <Text style={styles.statLabel}>Prefix / Suffix</Text>
            <Text style={styles.statValue} numberOfLines={1}>
              {item.prefix || '—'}
              {item.suffix ? ` … ${item.suffix}` : ''}
            </Text>
          </View>
          <View style={styles.statItemCompact}>
            <Text style={styles.statLabel}>Size</Text>
            <Text style={styles.statValue}>{item.sequenceSize ?? 5}</Text>
          </View>
          <View style={styles.statItemCompact}>
            <Text style={styles.statLabel}>Step</Text>
            <Text style={styles.statValue}>{item.step ?? 1}</Text>
          </View>
          <View style={styles.statItemCompact}>
            <Text style={styles.statLabel}>Next</Text>
            <Text style={styles.statValue}>{item.nextNumber ?? 1}</Text>
          </View>
        </View>

        {(item.useDateRange || (item.reset && item.reset !== 'none')) && (
          <View style={styles.rangeFooter}>
            <Text style={styles.rangeFooterText}>
              Reset: {getResetLabel(item.reset)}
              {item.useDateRange ? `  •  ${rangeCount} date range(s)` : ''}
            </Text>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <ScreenContainer>
      <View style={styles.headerBlock}>
        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder="Search sequence name, model, or prefix..."
        />
        <View style={styles.summaryRow}>
          <Text style={styles.summaryText}>
            {items.length} sequence{items.length === 1 ? '' : 's'} configured
          </Text>
          {/* <Text style={styles.summaryHint}>Odoo-style per company</Text> */}
        </View>
      </View>

      <ErrorBanner message={error} onRetry={() => load(false)} />

      {loading && items.length === 0 ? (
        <LoadingOverlay label="Loading sequences..." full />
      ) : (
        <FlatList
          data={items}
          keyExtractor={item => item.id}
          renderItem={renderItem}
          contentContainerStyle={
            items.length === 0 ? styles.emptyList : styles.listContent
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => load(true)}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="🔢"
              title="No sequences found"
              subtitle={
                debouncedSearch.trim()
                  ? 'Try another search term.'
                  : 'Create your first numbering sequence for this company.'
              }
              actionLabel={canEdit ? '+ New Sequence' : undefined}
              onAction={
                canEdit
                  ? () => navigation.navigate(navigationScreen.SEQUENCE_FORM)
                  : undefined
              }
            />
          }
        />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerBlock: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
    paddingHorizontal: 2,
  },
  summaryText: {
    ...typography.captionBold,
    color: colors.textMuted,
  },
  summaryHint: {
    ...typography.tiny,
    color: colors.primary,
  },
  listContent: {
    padding: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xxl,
    gap: spacing.sm + 2,
  },
  emptyList: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  titleBlock: {
    flex: 1,
  },
  name: {
    ...typography.h3,
    color: colors.text,
  },
  metaBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
    marginTop: spacing.xs,
  },
  modelPill: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  modelPillText: {
    ...typography.tiny,
    color: colors.primaryDark,
  },
  codeText: {
    ...typography.caption,
    color: colors.textMuted,
  },
  previewBadge: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    alignItems: 'flex-end',
    maxWidth: '46%',
  },
  previewLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 0.6,
  },
  previewValue: {
    ...typography.captionBold,
    color: colors.primary,
    marginTop: 1,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.sm,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  statItem: {
    flex: 1.6,
  },
  statItemCompact: {
    flex: 0.7,
    alignItems: 'flex-end',
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  statValue: {
    ...typography.captionBold,
    color: colors.text,
    marginTop: 2,
  },
  rangeFooter: {
    marginTop: spacing.sm,
    paddingTop: spacing.xs + 2,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceSubtle,
  },
  rangeFooterText: {
    ...typography.caption,
    color: colors.secondary,
    fontWeight: '600',
  },
});
// code end by jamshed ali
