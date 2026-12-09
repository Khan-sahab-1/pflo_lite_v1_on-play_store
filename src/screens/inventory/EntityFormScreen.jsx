import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ScrollView,
  Alert,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import ScreenContainer from '../../components/ScreenContainer';
import Button from '../../components/Button';
import FormField from '../../components/FormField';
import { LoadingOverlay, ErrorBanner } from '../../components/Feedback';
import { createCrudApi } from '../../api/crud';
import client, { getErrorMessage } from '../../api/client';
import { getEntity } from '../../config/entities';
import ProductStockModal from '../../components/ProductStockModal';
import ProductImageField from '../../components/ProductImageField';
import { productsStockApi } from '../../api/stock';
import { productImageApi } from '../../api/products';
import {
  buildInitialValues,
  buildPayload,
  isFieldVisible,
  validateRequired,
} from '../../utils/formTransforms';
import { colors, radius, spacing, typography } from '../../theme/theme';

export default function EntityFormScreen({ route, navigation }) {
  const { entityKey, id } = route.params || {};
  const entity = getEntity(entityKey);
  const api = entity ? createCrudApi(entity.endpoint) : null;
  const isEdit = !!id;

  const [values, setValues] = useState(() =>
    entity ? buildInitialValues(entity, null) : {},
  );
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [stockModalVisible, setStockModalVisible] = useState(false);
  const [onHandQuantity, setOnHandQuantity] = useState(0);
  // Image changes are kept here and applied on Save: null | { asset } | 'remove'
  const [pendingImage, setPendingImage] = useState(null);
  // The saved record's image info ({ id, name, imageUpdatedAt }), for entities with images.
  const [imageRecord, setImageRecord] = useState(null);
  // Odoo-style notebook: entities with `tabs` show their tabbed fields one tab at a time.
  const [activeTab, setActiveTab] = useState(entity?.tabs?.[0]?.key ?? null);
  useLayoutEffect(() => {
    if (!entity) return;
    navigation.setOptions({
      title: isEdit ? `Edit ${entity.singular}` : `New ${entity.singular}`,
    });
  }, [navigation, entity, isEdit]);

  useEffect(() => {
    if (!isEdit || !api || !entity) return;
    let isMounted = true;
    (async () => {
      try {
        setLoading(true);
        const record = await api.get(id);
        if (isMounted && entity.hasImage) {
          setImageRecord({
            id: record.id,
            name: record.name,
            imageUpdatedAt: record.imageUpdatedAt,
          });
        }
        const initial = buildInitialValues(entity, record);
        loadedRef.current = { categoryId: record.categoryId ?? null, sku: record.sku ?? '' };
        const initialOnHand = Number(record.onHandQuantity ?? 0);
        initial.onHandQuantity = initialOnHand;
        if (isMounted) {
          setValues(initial);
          setOnHandQuantity(initialOnHand);
        }

        // For products, also fetch accurate location breakdown immediately
        if (entityKey === 'products' || entityKey === 'product') {
          try {
            const stockRes = await productsStockApi.getLocationsStock(id);
            if (isMounted && stockRes?.totalOnHand !== undefined) {
              const liveQty = Number(stockRes.totalOnHand);
              setOnHandQuantity(liveQty);
              setValues(prev => ({ ...prev, onHandQuantity: liveQty }));
            }
          } catch (_) {}
        }
      } catch (e) {
        if (isMounted) setError(getErrorMessage(e));
      } finally {
        if (isMounted) setLoading(false);
      }
    })();
    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Products: like Odoo's category onchange, picking a category fills the
  // Internal Reference from the category sequence (e.g. "PRD/GDS/1001").
  // A reference the user typed is kept; the final number is taken on save.
  const isProductForm = entityKey === 'products' || entityKey === 'product';
  const loadedRef = useRef(null); // { categoryId, sku } of the record being edited
  const autoSkuRef = useRef(null); // last reference filled in automatically
  const pickedCategoryId = values?.categoryId?.id ?? null;
  useEffect(() => {
    if (!isProductForm || loading) return;
    const loaded = loadedRef.current;
    const isAutoOrEmpty = sku =>
      !sku || sku === autoSkuRef.current || (loaded && sku === loaded.sku);
    if (!pickedCategoryId || (loaded && pickedCategoryId === loaded.categoryId)) {
      // Back to the saved category (or none): restore the saved reference.
      setValues(prev =>
        prev.sku && prev.sku === autoSkuRef.current
          ? { ...prev, sku: loaded?.sku ?? '' }
          : prev,
      );
      autoSkuRef.current = null;
      return;
    }
    let active = true;
    client
      .get('/products/next-reference', {
        params: { categoryId: pickedCategoryId, ...(isEdit ? { excludeId: id } : {}) },
      })
      .then(res => {
        if (!active) return;
        const reference = res.data?.reference ?? null;
        setValues(prev => {
          if (prev.categoryId?.id !== pickedCategoryId || !isAutoOrEmpty(prev.sku)) return prev;
          const sku = reference ?? (prev.sku === autoSkuRef.current ? loaded?.sku ?? '' : prev.sku);
          autoSkuRef.current = reference;
          return { ...prev, sku };
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedCategoryId, loading]);

  const setFieldValue = (name, val, extra) => {
    setValues(prev => {
      const next = { ...prev, ...(extra || {}), [name]: val };
      // Dependent fields (e.g. country → state → city) reset when their parent changes.
      const changedField = entity?.fields?.find(f => f.name === name);
      if (changedField?.clears && prev[name] !== val) {
        changedField.clears.forEach(dep => {
          next[dep] = null;
        });
      }
      if (entityKey === 'products' || entityKey === 'product') {
        // Only storable goods can be tracked; no tracking means no lot / serial.
        if (name === 'type' && val !== 'goods') next.tracking = 'none';
        if (next.tracking === 'none' || !next.tracking) next.lotNumber = null;
      }
      if (name === 'companyType') {
        if (val === 'individual') {
          next.companyStructure = null;
        } else if (val === 'company') {
          next.parentId = null;
          if (!next.companyStructure) {
            next.companyStructure = 'pvt_ltd';
          }
        }
      }
      return next;
    });
  };

  // Auto-fetch default accounting and location relations for Customers & Vendors
  useEffect(() => {
    if (isEdit) return;

    const isCust = entityKey === 'customers' || entityKey === 'customer';
    const isVend = entityKey === 'vendors' || entityKey === 'vendor';

    if (isCust || isVend) {
      client
        .get('/account-accounts', { params: { type: 'receivable', limit: 1 } })
        .then(res => {
          const list =
            res.data?.data ||
            res.data?.items ||
            (Array.isArray(res.data) ? res.data : []);
          const acc = list[0];
          if (acc) {
            setFieldValue('accountReceivableId', {
              id: acc.id,
              label: `${acc.code} - ${acc.name}`,
            });
          }
        })
        .catch(() => {});
    }

    if (isCust) {
      client
        .get('/locations', { params: { usage: 'customer', limit: 1 } })
        .then(res => {
          const list =
            res.data?.data ||
            res.data?.items ||
            (Array.isArray(res.data) ? res.data : []);
          const loc = list[0];
          if (loc) {
            setFieldValue('customerLocationId', {
              id: loc.id,
              label: loc.completeName || loc.name,
            });
          }
        })
        .catch(() => {});
    }

    if (isCust || isVend) {
      client
        .get('/account-accounts', { params: { type: 'payable', limit: 1 } })
        .then(res => {
          const list =
            res.data?.data ||
            res.data?.items ||
            (Array.isArray(res.data) ? res.data : []);
          const acc = list[0];
          if (acc) {
            setFieldValue('accountPayableId', {
              id: acc.id,
              label: `${acc.code} - ${acc.name}`,
            });
          }
        })
        .catch(() => {});
    }

    if (isVend) {
      client
        .get('/locations', { params: { usage: 'vendor', limit: 1 } })
        .then(res => {
          const list =
            res.data?.data ||
            res.data?.items ||
            (Array.isArray(res.data) ? res.data : []);
          const loc = list[0];
          if (loc) {
            setFieldValue('vendorLocationId', {
              id: loc.id,
              label: loc.completeName || loc.name,
            });
          }
        })
        .catch(() => {});
    }
  }, [isEdit, entityKey]);

  const isPartner = [
    'partners',
    'partner',
    'customers',
    'customer',
    'vendors',
    'vendor',
  ].includes(entityKey);
  const isIndividual = isPartner && values?.companyType === 'individual';
  const isCompany = isPartner && !isIndividual;

  const visibleFields = entity?.fields
    ? entity.fields.filter(f => {
        if (f.createOnly && isEdit) return false;
        if (!isFieldVisible(f, values)) return false;
        // Both Account Receivable and Account Payable are shown on customers and vendors.
        if (entityKey === 'customers' || entityKey === 'customer') {
          if (['vendorLocationId', 'isVendor'].includes(f.name)) return false;
        }
        if (entityKey === 'vendors' || entityKey === 'vendor') {
          if (['customerLocationId', 'isCustomer'].includes(f.name))
            return false;
        }

        // Conditional display based on Company vs Individual (only for partners)
        if (isPartner) {
          if (f.name === 'companyStructure' && !isCompany) return false;
          if (f.name === 'parentId' && !isIndividual) return false;
        }

        return true;
      })
    : [];

  const headerFields = visibleFields.filter(f => !f.tab);

  const renderField = field => {
    let fieldProps = field;
    if (field.name === 'parentId' && isPartner) {
      const rel =
        entityKey === 'vendors' || entityKey === 'vendor'
          ? 'vendors'
          : 'customers';
      fieldProps = {
        ...field,
        relation: rel,
        params: {
          companyType: 'company',
          strict: true,
          ...(isEdit ? { excludeId: id } : {}),
        },
      };
    } else if (
      field.name === 'name' &&
      (entityKey === 'customers' ||
        entityKey === 'customer' ||
        entityKey === 'vendors' ||
        entityKey === 'vendor')
    ) {
      const isVend = entityKey === 'vendors' || entityKey === 'vendor';
      fieldProps = {
        ...field,
        label: isIndividual
          ? isVend
            ? 'Vendor Contact Name'
            : 'Customer Contact Name'
          : isVend
          ? 'Vendor Company Name'
          : 'Customer Company Name',
        placeholder: isIndividual
          ? 'e.g. John Doe'
          : isVend
          ? 'e.g. Acme Supplies Pvt Ltd'
          : 'e.g. Acme Corp',
      };
    } else if (isEdit && field.relation === entityKey) {
      fieldProps = {
        ...field,
        params: { ...(field.params || {}), excludeId: id },
      };
    }
    return (
      <FormField
        key={field.name}
        field={fieldProps}
        value={values[field.name]}
        formValues={values}
        onChange={(val, extra) => setFieldValue(field.name, val, extra)}
      />
    );
  };

  const handleSave = async () => {
    if (!entity || !api) return;
    const missing = validateRequired(entity, { ...values, __isEdit: isEdit });
    if (missing.length) {
      Alert.alert(
        'Missing Information',
        `Please fill in required fields: ${missing.join(', ')}`,
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = buildPayload(entity, { ...values, __isEdit: isEdit });
      if (values.companyType === 'company') {
        delete payload.parentId;
        if (!payload.companyStructure) {
          payload.companyStructure = 'pvt_ltd';
        }
      } else if (values.companyType === 'individual') {
        delete payload.companyStructure;
        if (!payload.parentId) {
          delete payload.parentId;
        }
      }
      delete payload.creditLimit;

      if (
        (entityKey === 'account-groups' || entityKey === 'account-group') &&
        isEdit
      ) {
        if (!values.parentId || !values.parentId.id) {
          payload.parentId = null;
        }
      }

      const saved = isEdit
        ? await api.update(id, payload)
        : await api.create(payload);
      const savedId = saved?.id || id;

      if (entity.hasImage && pendingImage && savedId) {
        try {
          if (pendingImage === 'remove') {
            if (imageRecord?.imageUpdatedAt)
              await productImageApi.remove(savedId);
          } else {
            await productImageApi.upload(savedId, pendingImage.asset);
          }
        } catch (imgErr) {
          // The record itself is saved. Stay on the form in edit mode so the
          // user can retry the image without creating a duplicate record.
          const msg = getErrorMessage(imgErr);
          if (!isEdit) navigation.setParams({ id: savedId });
          setError(
            `${entity.singular} saved, but the image was not updated: ${msg}`,
          );
          return;
        }
      }
      navigation.goBack();
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  if (!entity) {
    return (
      <ScreenContainer>
        <ErrorBanner
          message={`Entity configuration for "${entityKey}" not found.`}
        />
      </ScreenContainer>
    );
  }

  if (loading) {
    return (
      <ScreenContainer>
        <LoadingOverlay
          full
          label={`Loading ${entity.singular.toLowerCase()}...`}
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.banner}>
          <View style={styles.bannerIconBox}>
            <Text style={styles.bannerIcon}>{entity.icon}</Text>
          </View>
          <View style={styles.bannerTextWrap}>
            <Text style={styles.bannerTitle}>
              {isEdit
                ? `Update ${entity.singular}`
                : `Create New ${entity.singular}`}
            </Text>
            <Text style={styles.bannerSubtitle}>{entity.endpoint}</Text>
          </View>
        </View>

        {entity.hasImage ? (
          <ProductImageField
            product={imageRecord}
            pending={pendingImage}
            onChange={setPendingImage}
            disabled={saving}
          />
        ) : null}

        {/* Odoo-style On Hand Quantity Smart Button */}
        {isEdit && (entityKey === 'products' || entityKey === 'product') && (
          <TouchableOpacity
            style={styles.stockSmartCard}
            onPress={() => setStockModalVisible(true)}
            activeOpacity={0.7}
          >
            <View style={styles.stockSmartLeft}>
              <View style={styles.stockSmartIconWrap}>
                <Text style={styles.stockSmartIcon}>📊</Text>
              </View>
              <View>
                <Text style={styles.stockSmartLabel}>Quantity On Hand</Text>
                <Text style={styles.stockSmartVal}>
                  {onHandQuantity} {values.uomId?.label || 'Units'}
                </Text>
              </View>
            </View>
            <View style={styles.stockSmartRight}>
              <Text style={styles.stockSmartAction}>View ›</Text>
            </View>
          </TouchableOpacity>
        )}

        <ErrorBanner message={error} />

        <View style={styles.formCard}>
          {(entity.tabs ? headerFields : visibleFields).map(renderField)}
        </View>

        {entity.tabs ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.tabBarScroll}
              contentContainerStyle={styles.tabBar}
              keyboardShouldPersistTaps="handled"
            >
              {entity.tabs.map(tab => {
                const active = tab.key === activeTab;
                return (
                  <TouchableOpacity
                    key={tab.key}
                    style={[styles.tab, active && styles.tabActive]}
                    onPress={() => setActiveTab(tab.key)}
                    activeOpacity={0.7}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[styles.tabText, active && styles.tabTextActive]}
                    >
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <View style={[styles.formCard, styles.tabCard]}>
              {visibleFields.filter(f => f.tab === activeTab).map(renderField)}
            </View>
          </>
        ) : null}

        <View style={styles.buttonGroup}>
          <Button
            title={isEdit ? 'Save Changes' : `Create ${entity.singular}`}
            onPress={handleSave}
            loading={saving}
            size="lg"
          />
          <Button
            title="Cancel"
            variant="ghost"
            onPress={() => navigation.goBack()}
            disabled={saving}
            style={styles.cancelBtn}
          />
        </View>
      </ScrollView>

      {/* Stock on Hand Location Breakdown Modal */}
      {isEdit && (entityKey === 'products' || entityKey === 'product') && (
        <ProductStockModal
          visible={stockModalVisible}
          productId={id}
          product={values}
          onClose={() => setStockModalVisible(false)}
        />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: {
    padding: spacing.md,
    paddingBottom: spacing.xxl * 2,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  bannerIconBox: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  bannerIcon: {
    fontSize: 22,
  },
  bannerTextWrap: {
    flex: 1,
  },
  bannerTitle: {
    ...typography.h3,
    color: colors.text,
  },
  bannerSubtitle: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  formCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  tabBarScroll: {
    flexGrow: 0,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tabBar: {
    flexDirection: 'row',
  },
  tab: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderTopLeftRadius: radius.sm,
    borderTopRightRadius: radius.sm,
    borderWidth: 1,
    borderColor: 'transparent',
    marginBottom: -1,
  },
  tabActive: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderBottomColor: colors.surface,
  },
  tabText: {
    ...typography.captionBold,
    color: colors.textMuted,
  },
  tabTextActive: {
    color: colors.primary,
  },
  tabCard: {
    borderTopWidth: 0,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
  },
  buttonGroup: {
    marginTop: spacing.xs,
  },
  cancelBtn: {
    marginTop: spacing.sm,
  },
  stockSmartCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: radius.md,
    padding: spacing.sm + 4,
    marginBottom: spacing.md,
  },
  stockSmartLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stockSmartIconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm + 2,
  },
  stockSmartIcon: {
    fontSize: 18,
  },
  stockSmartLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: '#15803D',
  },
  stockSmartVal: {
    ...typography.h3,
    fontSize: 16,
    color: '#166534',
    fontWeight: '800',
    marginTop: 1,
  },
  stockSmartRight: {
    paddingLeft: spacing.sm,
  },
  stockSmartAction: {
    ...typography.captionBold,
    color: '#057A60',
  },
});
