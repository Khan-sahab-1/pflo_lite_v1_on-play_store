import React, { useCallback, useEffect, useState, useLayoutEffect } from 'react';
import { FlatList, Alert, TouchableOpacity, Text, StyleSheet, View } from 'react-native';
import ScreenContainer from '../../components/ScreenContainer';
import ListRow from '../../components/ListRow';
import SearchBar from '../../components/SearchBar';
import HeaderActionButton from '../../components/HeaderActionButton';
import { LoadingOverlay, EmptyState, ErrorBanner } from '../../components/Feedback';
import { createCrudApi } from '../../api/crud';
import { getErrorMessage } from '../../api/client';
import { getEntity } from '../../config/entities';
import ProductStockModal from '../../components/ProductStockModal';
// code start by jamshed ali - ProductMoveHistoryModal import
import ProductMoveHistoryModal from '../../components/ProductMoveHistoryModal';
// code end by jamshed ali
import { capitalizeWords } from '../../utils/textFormat';
import ProductImage from '../../components/ProductImage';
import { colors, radius, spacing, shadows, typography } from '../../theme/theme';

export default function EntityListScreen({ route, navigation }) {
  const { entityKey } = route.params || {};
  const entity = getEntity(entityKey);
  const api = entity ? createCrudApi(entity.endpoint) : null;

  const [search, setSearch] = useState('');
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [stockModalVisible, setStockModalVisible] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  // code start by jamshed ali - Move History modal state on list screen
  const [moveHistoryVisible, setMoveHistoryVisible] = useState(false);
  // code end by jamshed ali

  const handleAddNew = useCallback(() => {
    navigation.navigate('EntityForm', { entityKey, id: null });
  }, [navigation, entityKey]);

  const renderHeaderRight = useCallback(
    () => <HeaderActionButton title="+ Add" onPress={handleAddNew} />,
    [handleAddNew],
  );

  useLayoutEffect(() => {
    if (!entity) return;
    navigation.setOptions({
      title: entity.title,
      headerRight: renderHeaderRight,
    });
  }, [navigation, entity, renderHeaderRight]);

  const fetchPage = useCallback(
    async (pageNum, searchTerm, mode) => {
      if (!api) {
        setLoading(false);
        return;
      }
      try {
        if (mode === 'refresh') setRefreshing(true);
        else if (pageNum === 1) setLoading(true);
        else setLoadingMore(true);
        setError(null);

        const res = await api.list({
          page: pageNum,
          limit: 20,
          search: searchTerm || undefined,
          ...(entity?.defaultParams || {}),
        });
        const totalCount = res?.total ?? res?.data?.length ?? 0;
        setTotalPages(res.totalPages ?? 1);
        setPage(res.page ?? pageNum);
        setTotal(totalCount);
        setItems(prev => (pageNum === 1 ? (res?.data || []) : [...prev, ...(res?.data || [])]));
      } catch (e) {
        setError(getErrorMessage(e));
      } finally {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entityKey],
  );

  useEffect(() => {
    if (!api) return;
    fetchPage(1, search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  useEffect(() => {
    if (!api) return;
    const unsubscribe = navigation.addListener('focus', () => fetchPage(1, search, 'refresh'));
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation]);

  const handleDelete = item => {
    if (!entity || !api) return;
    Alert.alert(
      `Delete ${entity.singular}?`,
      entity.key === 'products'
        ? `"${item.name}" will be archived and hidden from lists. Stock history is kept.`
        : `"${item[entity.primaryField] ?? item.name ?? item.id}" will be removed. This cannot be undone from the app.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.remove(item.id);
              fetchPage(1, search, 'refresh');
            } catch (e) {
              Alert.alert('Error', getErrorMessage(e));
            }
          },
        },
      ],
    );
  };

  const renderSubtitle = item => {
    // Entities may describe their own list line (see `listSubtitle` in config/entities).
    if (typeof entity?.listSubtitle === 'function') return entity.listSubtitle(item);
    const parts = [];
    if (entity?.secondaryField) {
      const val = item[entity.secondaryField];
      if (val !== null && val !== undefined && val !== '') parts.push(String(val));
    }
    if (entityKey === 'uoms') {
      const cat = item.category?.name ? capitalizeWords(item.category.name) : null;
      if (item.uomType === 'reference') {
        parts.push(cat ? `${cat} · Reference unit` : 'Reference unit');
      } else if (item.uomType) {
        const f = Number(item.factor);
        parts.push(`${cat ? `${cat} · ` : ''}${item.uomType === 'bigger' ? 'Bigger' : 'Smaller'} · ratio ${f}`);
      }
      if (item.uqc?.name) parts.push(`UQC: ${item.uqc.name}`);
    }
    if (entityKey === 'products' || entityKey === 'product') {
      // code start by jamshed ali - richer Odoo Product list subtitle (SKU, category, sales price)
      if (item.category?.name) parts.push(item.category.name);
      if (item.salesPrice != null && Number(item.salesPrice) > 0) {
        parts.push(`₹${Number(item.salesPrice).toFixed(2)}`);
      }
      if (item.lotNumber) {
        parts.push(`Lot/SN: ${item.lotNumber}`);
      } else if (item.tracking && item.tracking !== 'none') {
        const trackingLabel = item.tracking === 'lot' ? 'By Lots' : 'By Serial';
        parts.push(`Tracking: ${trackingLabel}`);
      }
      // code end by jamshed ali
    }
    if (
      (entityKey === 'customers' ||
        entityKey === 'customer' ||
        entityKey === 'vendors' ||
        entityKey === 'vendor') &&
      item.companyType
    ) {
      if (item.companyType === 'individual') {
        if (item.parent?.name) {
          parts.push(`🏢 ${item.parent.name}`);
        } else {
          parts.push('Individual');
        }
      } else if (item.companyStructure) {
        const structureLabels = {
          pvt_ltd: 'Pvt Ltd',
          public_ltd: 'Public Ltd',
          llc: 'LLC',
          proprietorship: 'Proprietorship',
          partnership: 'Partnership',
          other: 'Company',
        };
        parts.push(structureLabels[item.companyStructure] || item.companyStructure);
      }
    }
    // code start by jamshed ali - show Nature & Primary/Parent Group instead of codePrefix
    if (entityKey === 'account-groups') {
      const natureLabels = {
        income: 'Income',
        expense: 'Expense',
        liabilities: 'Liabilities',
        assets: 'Assets',
      };
      if (item.nature) parts.push(natureLabels[item.nature] || item.nature);
      if (!item.isPrimary && item.parent?.name) {
        parts.push(`Parent: ${item.parent.name}`);
      } else {
        parts.push('Primary (Parent: None)');
      }
    }
    // code end by jamshed ali
    // code start by jamshed ali - Odoo product-categories list subtitle
    if (entityKey === 'product-categories' || entityKey === 'product-category') {
      const catTypeLabels = {
        raw_material: 'Raw Material',
        finish_good: 'Finished Good',
        semi_finish: 'Semi Finished Goods',
        service: 'Services',
        capital_good: 'Capital Goods',
      };
      if (item.categSeqCode) parts.push(`Display Code: ${item.categSeqCode}`);
      if (item.categoryType) parts.push(catTypeLabels[item.categoryType] || item.categoryType);
    }
    // code end by jamshed ali
    return parts.length > 0 ? parts.join(' • ') : undefined;
  };

  if (!entity) {
    return (
      <ScreenContainer>
        <View style={styles.topSection}>
          <ErrorBanner message={`Entity configuration for "${entityKey}" not found.`} />
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <View style={styles.topSection}>
        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder={`Search ${entity.title.toLowerCase()}...`}
        />
        <ErrorBanner message={error} />

        {!loading && items.length > 0 ? (
          <View style={styles.metaRow}>
            <Text style={styles.countText}>
              {total > items.length ? `${items.length} of ${total}` : items.length}{' '}
              {(total || items.length) === 1 ? entity.singular.toLowerCase() : entity.title.toLowerCase()}
            </Text>
            <Text style={styles.hintText}>Long-press to delete</Text>
          </View>
        ) : null}
      </View>

      {loading ? (
        <LoadingOverlay full label={`Loading ${entity.title.toLowerCase()}...`} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={item => String(item?.id ?? Math.random())}
          refreshing={refreshing}
          onRefresh={() => fetchPage(1, search, 'refresh')}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (!loadingMore && page < totalPages) fetchPage(page + 1, search);
          }}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <EmptyState
              icon={entity.icon}
              title={`No ${entity.title.toLowerCase()} yet`}
              subtitle={`Tap "+ Add" to create your first ${entity.singular.toLowerCase()}.`}
              actionLabel={`+ Add ${entity.singular}`}
              onAction={handleAddNew}
            />
          }
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <LoadingOverlay label="Loading more..." />
              </View>
            ) : null
          }
          renderItem={({ item }) => {
            const isProduct = entityKey === 'products' || entityKey === 'product';
            const onHand = Number(item.onHandQuantity ?? 0);
            return (
              <ListRow
                icon={entity.icon}
                leading={entity.hasImage ? <ProductImage product={item} size={44} /> : undefined}
                title={(() => {
                  const t = item[entity.primaryField] ?? item.name ?? item.code ?? item.id ?? '—';
                  if (entity.uppercaseLabel) return String(t).toUpperCase();
                  return entity.capitalizeLabel ? capitalizeWords(t) : t;
                })()}
                subtitle={renderSubtitle(item)}
                badge={isProduct ? `${onHand} on hand` : undefined}
                onBadgePress={
                  isProduct
                    ? () => {
                        setSelectedProduct(item);
                        setStockModalVisible(true);
                      }
                    : undefined
                }
                badgeStyle={isProduct ? styles.onHandBadge : undefined}
                badgeTextStyle={isProduct ? styles.onHandBadgeText : undefined}
                onPress={() => navigation.navigate('EntityForm', { entityKey, id: item.id })}
                onLongPress={() => handleDelete(item)}
              />
            );
          }}
        />
      )}

      {/* Floating Action Button for quick add */}
      <TouchableOpacity
        style={[styles.fab, shadows.lg]}
        onPress={handleAddNew}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={`Add new ${entity.singular}`}>
        <Text style={styles.fabIcon}>+</Text>
      </TouchableOpacity>

      {/* Stock on Hand Location Breakdown Modal */}
      <ProductStockModal
        visible={stockModalVisible}
        productId={selectedProduct?.id}
        product={selectedProduct}
        onClose={() => setStockModalVisible(false)}
        onOpenMoveHistory={() => {
          setStockModalVisible(false);
          setTimeout(() => setMoveHistoryVisible(true), 250);
        }}
      />

      {/* code start by jamshed ali - Product Move History Modal */}
      <ProductMoveHistoryModal
        visible={moveHistoryVisible}
        productId={selectedProduct?.id}
        product={selectedProduct}
        onClose={() => setMoveHistoryVisible(false)}
      />
      {/* code end by jamshed ali */}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topSection: {
    paddingTop: spacing.xs,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md + 4,
    marginBottom: spacing.xs + 2,
  },
  countText: {
    ...typography.captionBold,
    color: colors.textMuted,
    textTransform: 'capitalize',
  },
  hintText: {
    ...typography.caption,
    color: colors.textMuted,
    fontSize: 11,
  },
  listContent: {
    paddingBottom: spacing.xxl * 2,
  },
  footerLoader: {
    padding: spacing.md,
  },
  fab: {
    position: 'absolute',
    bottom: spacing.lg,
    right: spacing.lg,
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabIcon: {
    color: colors.onInk,
    fontSize: 30,
    fontWeight: '300',
    lineHeight: 34,
  },
  onHandBadge: {
    backgroundColor: '#E7F9F2',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  onHandBadgeText: {
    color: '#057A60',
    fontWeight: '700',
    fontSize: 11,
  },
});
