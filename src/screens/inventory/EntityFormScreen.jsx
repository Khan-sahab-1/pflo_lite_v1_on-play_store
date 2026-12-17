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
// code start by jamshed ali - Odoo Product header thumbnail & Move History modal
import ProductImage from '../../components/ProductImage';
import ProductMoveHistoryModal from '../../components/ProductMoveHistoryModal';
// code end by jamshed ali
// started by jamshed ali - 2026-12-17 Odoo Product Invoicing tab (Receivables & Payables)
import ProductInvoicingSection from '../../components/ProductInvoicingSection';
// end by jamshed ali - 2026-12-17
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
  const { entityKey, id, prefill } = route.params || {};
  const entity = getEntity(entityKey);
  const api = entity ? createCrudApi(entity.endpoint) : null;
  const isEdit = !!id;

  const [values, setValues] = useState(() =>
    entity ? { ...buildInitialValues(entity, null), ...(prefill || {}) } : {},
  );
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [stockModalVisible, setStockModalVisible] = useState(false);
  const [onHandQuantity, setOnHandQuantity] = useState(0);
  // code start by jamshed ali - Odoo Product Move History state & summary
  const [moveModalVisible, setMoveModalVisible] = useState(false);
  const [moveModalDirection, setMoveModalDirection] = useState('all');
  const [moveSummary, setMoveSummary] = useState({
    totalIncoming: 0,
    totalOutgoing: 0,
    pendingIncoming: 0,
    pendingOutgoing: 0,
    totalMoves: 0,
  });
  // code end by jamshed ali
  // code start by jamshed ali - Odoo sequence_created lock flag on category edit
  const [categoryLocked, setCategoryLocked] = useState(false);
  // code end by jamshed ali
  // Image changes are kept here and applied on Save: null | { asset } | 'remove'
  const [pendingImage, setPendingImage] = useState(null);
  // The saved record's image info ({ id, name, imageUpdatedAt }), for entities with images.
  const [imageRecord, setImageRecord] = useState(null);
  // Odoo-style notebook: entities with `tabs` show their tabbed fields one tab at a time.
  const [activeTab, setActiveTab] = useState(entity?.tabs?.[0]?.key ?? null);
  useEffect(() => {
    setActiveTab(entity?.tabs?.[0]?.key ?? null);
  }, [entityKey, entity]);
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
          // code start by jamshed ali - store parent Display Code preview & lock flag for categories
          if (entityKey === 'product-categories' || entityKey === 'product-category') {
            initial.__parentCategSeqCode = record.parent?.categSeqCode || null;
            setCategoryLocked(!!record.sequenceCreated);
          }
          if (entityKey === 'account-groups' || entityKey === 'account-group') {
            initial.groupType = record.isPrimary || !record.parentId ? 'primary' : 'sub';
            initial.parentNoneDisplay = 'None';
          }
          // code end by jamshed ali
          // started by jamshed ali - 2026-12-17 keep loaded hsnCode taxLines for Product Invoicing tab
          if (entityKey === 'products' || entityKey === 'product') {
            initial.__hsnRecord = record.hsnCode || null;
          }
          // end by jamshed ali - 2026-12-17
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
          // code start by jamshed ali - fetch product incoming/outgoing move summary
          try {
            const moveRes = await productsStockApi.getMoveHistory(id);
            if (isMounted && moveRes?.summary) {
              setMoveSummary({
                totalIncoming: Number(moveRes.summary.totalIncoming ?? 0),
                totalOutgoing: Number(moveRes.summary.totalOutgoing ?? 0),
                pendingIncoming: Number(moveRes.summary.pendingIncoming ?? 0),
                pendingOutgoing: Number(moveRes.summary.pendingOutgoing ?? 0),
                totalMoves: Number(moveRes.summary.totalMoves ?? 0),
              });
            }
          } catch (_) {}
          // code end by jamshed ali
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
        // started by jamshed ali - 2026-12-17 clear cached HSN taxLines when HSN code is cleared
        if (name === 'hsnCodeId' && !val?.id) {
          next.__hsnRecord = null;
        }
        // end by jamshed ali - 2026-12-17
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
      if (name === 'gstin' && val && String(val).trim()) {
        next.hasGstin = true;
      }
      if (name === 'pan' && val && String(val).trim()) {
        next.hasPan = true;
      }
      // code start by jamshed ali - Odoo category_type clears parentId & live Display Code preview
      if (entityKey === 'product-categories' || entityKey === 'product-category') {
        if (name === 'categoryType' && prev.categoryType !== val) {
          next.parentId = null;
          next.__parentCategSeqCode = null;
        }
        if (name === 'parentId' && !val?.id) {
          next.__parentCategSeqCode = null;
        }
        if (['categoryType', 'parentId', 'prefixSequence'].includes(name)) {
          const cleanPrefix = String(next.prefixSequence || '')
            .trim()
            .toUpperCase();
          if (!cleanPrefix) {
            next.categSeqCode = null;
          } else if (next.parentId?.id) {
            next.categSeqCode = next.__parentCategSeqCode
              ? `${next.__parentCategSeqCode}/${cleanPrefix}`
              : cleanPrefix;
          } else {
            next.categSeqCode = cleanPrefix;
          }
        }
      }
      // code end by jamshed ali
      // code start by jamshed ali - Account Group Type Primary clears parentId to None
      if (entityKey === 'account-groups' || entityKey === 'account-group') {
        if (name === 'groupType') {
          if (val === 'primary') {
            next.parentId = null;
          }
          next.parentNoneDisplay = 'None';
        }
      }
      // code end by jamshed ali
      return next;
    });
  };

  // Auto-fetch default locations & Odoo Debtors/Creditors accounts for Customers, Vendors & Partners
  useEffect(() => {
    if (isEdit) return;

    const isPartnerEntity = [
      'partners',
      'partner',
      'customers',
      'customer',
      'vendors',
      'vendor',
    ].includes(entityKey);
    const isCust = entityKey === 'customers' || entityKey === 'customer';
    const isVend = entityKey === 'vendors' || entityKey === 'vendor';

    const extractList = res =>
      res.data?.data ||
      res.data?.items ||
      (Array.isArray(res.data) ? res.data : []);

    const pickDefaultAccount = (list, preferredCodes, namePattern) => {
      const shared = list.filter(a => !a.partnerId);
      const pool = shared.length ? shared : list;
      for (const code of preferredCodes) {
        const match = pool.find(a => a.code === code);
        if (match) return match;
      }
      return pool.find(a => namePattern.test(a.name || '')) || pool[0] || null;
    };

    if (isPartnerEntity) {
      client
        .get('/account-accounts', { params: { type: 'receivable', limit: 50 } })
        .then(res => {
          const acc = pickDefaultAccount(
            extractList(res),
            ['1000400', '100400', '10040', '105001', '112000'],
            /debtor|customer ledger|accounts receivable/i,
          );
          if (acc) {
            setValues(prev =>
              prev.accountReceivableId?.id
                ? prev
                : {
                    ...prev,
                    accountReceivableId: {
                      id: acc.id,
                      label: `${acc.code} - ${acc.name}`,
                    },
                  },
            );
          }
        })
        .catch(() => {});

      client
        .get('/account-accounts', { params: { type: 'payable', limit: 50 } })
        .then(res => {
          const acc = pickDefaultAccount(
            extractList(res),
            ['11211', '205001', '211000'],
            /creditor|vendor ledger|accounts payable/i,
          );
          if (acc) {
            setValues(prev =>
              prev.accountPayableId?.id
                ? prev
                : {
                    ...prev,
                    accountPayableId: {
                      id: acc.id,
                      label: `${acc.code} - ${acc.name}`,
                    },
                  },
            );
          }
        })
        .catch(() => {});
    }

    if (isCust) {
      client
        .get('/locations', { params: { usage: 'customer', limit: 1 } })
        .then(res => {
          const loc = extractList(res)[0];
          if (loc) {
            setFieldValue('customerLocationId', {
              id: loc.id,
              label: loc.completeName || loc.name,
            });
          }
        })
        .catch(() => {});
    }

    if (isVend) {
      client
        .get('/locations', { params: { usage: 'vendor', limit: 1 } })
        .then(res => {
          const loc = extractList(res)[0];
          if (loc) {
            setFieldValue('vendorLocationId', {
              id: loc.id,
              label: loc.completeName || loc.name,
            });
          }
        })
        .catch(() => {});
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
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
  // code start by jamshed ali - Odoo product.category helper flags
  const isCategory =
    entityKey === 'product-categories' || entityKey === 'product-category';
  const CATEGORY_LOCKED_FIELDS = new Set([
    'name',
    'categoryType',
    'parentId',
    'prefixSequence',
    'sequenceCode',
  ]);
  // code end by jamshed ali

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
    } else if (field.name === 'accountReceivableId' && isPartner) {
      fieldProps = {
        ...field,
        placeholder: 'Default Debtors account (auto-filled)',
        description: values?.isCustomer
          ? 'Defaults to Debtors; a 100xxx Sundry Debtor ledger is auto-created on save unless a custom account is chosen'
          : 'Default company Receivable (Debtors) account',
      };
    } else if (field.name === 'accountPayableId' && isPartner) {
      fieldProps = {
        ...field,
        placeholder: 'Default Creditors account (auto-filled)',
        description: values?.isVendor
          ? 'Defaults to Creditors; a 200xxx Sundry Creditor ledger is auto-created on save unless a custom account is chosen'
          : 'Default company Payable (Creditors) account',
      };
    } else if (isEdit && field.relation === entityKey) {
      // code start by jamshed ali - preserve function params when adding excludeId
      const baseParams = field.params;
      fieldProps = {
        ...field,
        params:
          typeof baseParams === 'function'
            ? formVals => ({ ...(baseParams(formVals) || {}), excludeId: id })
            : { ...(baseParams || {}), excludeId: id },
      };
      // code end by jamshed ali
    }
    // code start by jamshed ali - lock Odoo structural fields when products use category
    if (isCategory && isEdit && categoryLocked && CATEGORY_LOCKED_FIELDS.has(field.name)) {
      fieldProps = {
        ...fieldProps,
        readOnly: true,
        description: 'Locked (products already exist in this category)',
      };
    }
    // code end by jamshed ali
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

  const renderFieldsWithSections = fields => {
    let lastSection = null;
    return fields.map(field => {
      const showSection = field.section && field.section !== lastSection;
      if (field.section) lastSection = field.section;
      return (
        <React.Fragment key={field.name}>
          {showSection ? (
            <View
              style={[
                styles.sectionHeader,
                fields[0]?.name === field.name && styles.sectionHeaderFirst,
              ]}>
              <Text style={styles.sectionHeaderText}>{field.section}</Text>
            </View>
          ) : null}
          {renderField(field)}
        </React.Fragment>
      );
    });
  };

  const handleSave = async () => {
    if (!entity || !api) return;
    const missing = validateRequired(entity, { ...values, __isEdit: isEdit });
    if (missing.length) {
      if (entity.tabs) {
        const firstMissingField = visibleFields.find(
          f => f.required && missing.includes(f.label),
        );
        if (firstMissingField?.tab) {
          setActiveTab(firstMissingField.tab);
        }
      }
      Alert.alert(
        'Missing Information',
        `Please fill in required fields: ${missing.join(', ')}`,
      );
      return;
    }
    if (entityKey === 'uoms' || entityKey === 'uom') {
      const cleanUomName = String(values.name || '').trim();
      if (/[^A-Za-z0-9 ]/.test(cleanUomName)) {
        const msg =
          'Special characters are not allowed in UoM name. Only letters, numbers, and spaces are allowed.';
        setError(msg);
        Alert.alert('Invalid UoM Name', msg);
        return;
      }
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
      // code start by jamshed ali - Display Code is computed by server
      if (isCategory) {
        delete payload.categSeqCode;
      }
      // code end by jamshed ali

      // code start by jamshed ali - map Account Group Type Primary/Sub-Group to isPrimary & parentId
      if (entityKey === 'account-groups' || entityKey === 'account-group') {
        const primary = values.groupType !== 'sub';
        payload.isPrimary = primary;
        delete payload.groupType;
        delete payload.parentNoneDisplay;
        if (primary || !values.parentId || !values.parentId.id) {
          payload.parentId = null;
        }
      }
      // code end by jamshed ali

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
        {isPartner ? (
          <View style={styles.odooHeaderCard}>
            <View style={styles.odooHeaderTopRow}>
              <View style={styles.odooAvatarBox}>
                <Text style={styles.odooAvatarText}>
                  {values.name?.trim()
                    ? values.name
                        .trim()
                        .split(/\s+/)
                        .slice(0, 2)
                        .map(w => w[0]?.toUpperCase())
                        .join('')
                    : isCompany
                    ? '🏢'
                    : '👤'}
                </Text>
              </View>
              <View style={styles.odooHeaderInfo}>
                <View style={styles.odooBadgeRow}>
                  <View style={styles.odooKindBadge}>
                    <Text style={styles.odooKindBadgeText}>
                      {isCompany ? 'COMPANY' : 'INDIVIDUAL'}
                    </Text>
                  </View>
                  {values.isCustomer ? (
                    <View style={[styles.odooRoleBadge, styles.odooCustBadge]}>
                      <Text style={styles.odooCustBadgeText}>Customer</Text>
                    </View>
                  ) : null}
                  {values.isVendor ? (
                    <View style={[styles.odooRoleBadge, styles.odooVendBadge]}>
                      <Text style={styles.odooVendBadgeText}>Vendor</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.odooHeaderTitle} numberOfLines={1}>
                  {values.name?.trim() ||
                    (isEdit
                      ? `Edit ${entity.singular}`
                      : `New ${entity.singular}`)}
                </Text>
                <Text style={styles.odooHeaderSub} numberOfLines={1}>
                  {[values.city, values.state, values.gstin]
                    .filter(Boolean)
                    .join(' · ') ||
                    (isEdit ? 'Partner Sheet' : 'Odoo Partner Form')}
                </Text>
              </View>
            </View>
          </View>
        ) : isProductForm ? (
          /* code start by jamshed ali - Odoo-style Product Sheet Header Card */
          <View style={styles.odooHeaderCard}>
            <View style={styles.odooHeaderTopRow}>
              <ProductImage
                product={pendingImage === 'remove' ? null : imageRecord}
                localUri={
                  pendingImage && pendingImage !== 'remove'
                    ? pendingImage.asset?.uri
                    : undefined
                }
                size={56}
                borderRadius={radius.sm}
              />
              <View style={styles.productHeaderInfo}>
                <View style={styles.odooBadgeRow}>
                  <View style={styles.odooKindBadge}>
                    <Text style={styles.odooKindBadgeText}>
                      {(values.type || 'goods').toUpperCase()}
                    </Text>
                  </View>
                  {values.canBeSold ? (
                    <View style={[styles.odooRoleBadge, styles.odooCustBadge]}>
                      <Text style={styles.odooCustBadgeText}>Can Sell</Text>
                    </View>
                  ) : null}
                  {values.canBePurchased ? (
                    <View style={[styles.odooRoleBadge, styles.odooVendBadge]}>
                      <Text style={styles.odooVendBadgeText}>Can Buy</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.odooHeaderTitle} numberOfLines={1}>
                  {values.name?.trim() ||
                    (isEdit ? 'Edit Product' : 'New Product')}
                </Text>
                <Text style={styles.odooHeaderSub} numberOfLines={1}>
                  {[
                    values.sku,
                    values.categoryId?.label,
                    values.salesPrice != null && Number(values.salesPrice) > 0
                      ? `Sale ₹${Number(values.salesPrice).toFixed(2)}`
                      : null,
                    values.costPrice != null && Number(values.costPrice) > 0
                      ? `Cost ₹${Number(values.costPrice).toFixed(2)}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') ||
                    (isEdit ? 'Product Sheet' : 'Odoo Product Form')}
                </Text>
              </View>
            </View>
          </View>
          /* code end by jamshed ali */
        ) : (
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
        )}

        {entity.hasImage ? (
          <ProductImageField
            product={imageRecord}
            pending={pendingImage}
            onChange={setPendingImage}
            disabled={saving}
          />
        ) : null}

        {/* code start by jamshed ali - Odoo Product Smart Buttons: On Hand + Incoming + Outgoing Move History */}
        {isEdit && isProductForm && (
          <View style={styles.productSmartSection}>
            <View style={styles.productSmartRow}>
              <TouchableOpacity
                style={[styles.productSmartCard, styles.productSmartOnHand]}
                onPress={() => setStockModalVisible(true)}
                activeOpacity={0.75}>
                <Text style={styles.productSmartEmoji}>📊</Text>
                <Text style={[styles.productSmartVal, styles.onHandValColor]}>
                  {onHandQuantity}
                </Text>
                <Text style={styles.productSmartLbl} numberOfLines={1}>
                  On Hand
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.productSmartCard, styles.productSmartIn]}
                onPress={() => {
                  setMoveModalDirection('incoming');
                  setMoveModalVisible(true);
                }}
                activeOpacity={0.75}>
                <Text style={styles.productSmartEmoji}>↓</Text>
                <Text style={[styles.productSmartVal, styles.inValColor]}>
                  +{moveSummary.totalIncoming}
                </Text>
                <Text style={styles.productSmartLbl} numberOfLines={1}>
                  {moveSummary.pendingIncoming > 0
                    ? `In (+${moveSummary.pendingIncoming} wait)`
                    : 'Incoming'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.productSmartCard, styles.productSmartOut]}
                onPress={() => {
                  setMoveModalDirection('outgoing');
                  setMoveModalVisible(true);
                }}
                activeOpacity={0.75}>
                <Text style={styles.productSmartEmoji}>↑</Text>
                <Text style={[styles.productSmartVal, styles.outValColor]}>
                  -{moveSummary.totalOutgoing}
                </Text>
                <Text style={styles.productSmartLbl} numberOfLines={1}>
                  {moveSummary.pendingOutgoing > 0
                    ? `Out (${moveSummary.pendingOutgoing} wait)`
                    : 'Outgoing'}
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.moveHistoryBtn}
              onPress={() => {
                setMoveModalDirection('all');
                setMoveModalVisible(true);
              }}
              activeOpacity={0.75}>
              <Text style={styles.moveHistoryBtnText}>
                ⇄ Move History ({moveSummary.totalMoves} moves · In & Out)
              </Text>
              <Text style={styles.moveHistoryBtnAction}>View ›</Text>
            </TouchableOpacity>
          </View>
        )}
        {/* code end by jamshed ali */}

        <ErrorBanner message={error} />

        <View style={[styles.formCard, isPartner && styles.odooSheetCard]}>
          {renderFieldsWithSections(entity.tabs ? headerFields : visibleFields)}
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
              {isPartner &&
              activeTab === 'accounting' &&
              isIndividual &&
              values.parentId?.id ? (
                <View style={styles.parentAccountingBanner}>
                  <Text style={styles.parentAccountingText}>
                    Accounting settings (Receivable / Payable ledger) are
                    managed on parent company{' '}
                    <Text style={styles.parentAccountingBold}>
                      {values.parentId.label}
                    </Text>
                    .
                  </Text>
                </View>
              ) : null}

              {renderFieldsWithSections(
                visibleFields.filter(f => f.tab === activeTab),
              )}

              {/* started by jamshed ali - 2026-12-17 Product Invoicing Receivables & Payables tax lines */}
              {isProductForm && activeTab === 'invoicing' ? (
                <ProductInvoicingSection values={values} />
              ) : null}
              {/* end by jamshed ali - 2026-12-17 */}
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
          onOpenMoveHistory={() => {
            setStockModalVisible(false);
            setMoveModalDirection('all');
            setTimeout(() => setMoveModalVisible(true), 250);
          }}
        />
      )}

      {/* code start by jamshed ali - Product Move History Modal (Incoming & Outgoing) */}
      {isEdit && isProductForm && (
        <ProductMoveHistoryModal
          visible={moveModalVisible}
          productId={id}
          product={values}
          initialDirection={moveModalDirection}
          onClose={() => setMoveModalVisible(false)}
        />
      )}
      {/* code end by jamshed ali */}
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
    borderTopWidth: 2,
    borderTopColor: colors.primary,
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
  odooHeaderCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderTopWidth: 3,
    borderTopColor: colors.primary,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  odooHeaderTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  odooAvatarBox: {
    width: 52,
    height: 52,
    borderRadius: radius.sm,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  odooAvatarText: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.primary,
  },
  odooHeaderInfo: {
    flex: 1,
  },
  odooBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 4,
  },
  odooKindBadge: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  odooKindBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 0.4,
  },
  odooRoleBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
  },
  odooCustBadge: {
    backgroundColor: colors.secondarySoft,
  },
  odooCustBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#047857',
  },
  odooVendBadge: {
    backgroundColor: colors.amberSoft,
  },
  odooVendBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.amberText,
  },
  odooHeaderTitle: {
    ...typography.h3,
    fontSize: 17,
    color: colors.text,
  },
  odooHeaderSub: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  odooSheetCard: {
    paddingBottom: spacing.xs,
  },
  sectionHeader: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: 4,
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  sectionHeaderFirst: {
    marginTop: 0,
  },
  sectionHeaderText: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    color: colors.primary,
  },
  parentAccountingBanner: {
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: spacing.sm + 2,
    marginBottom: spacing.md,
  },
  parentAccountingText: {
    ...typography.caption,
    color: colors.text,
  },
  parentAccountingBold: {
    fontWeight: '700',
    color: colors.primaryDark,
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
  // code start by jamshed ali - Odoo Product Header & Smart Cards styles
  productHeaderInfo: {
    flex: 1,
    marginLeft: spacing.md,
  },
  productSmartSection: {
    marginBottom: spacing.md,
  },
  productSmartRow: {
    flexDirection: 'row',
    gap: spacing.xs + 2,
    marginBottom: spacing.xs + 2,
  },
  productSmartCard: {
    flex: 1,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.xs + 2,
    alignItems: 'center',
  },
  productSmartOnHand: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  productSmartIn: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  productSmartOut: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  productSmartEmoji: {
    fontSize: 15,
    fontWeight: '800',
  },
  productSmartVal: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  onHandValColor: {
    color: '#166534',
  },
  inValColor: {
    color: '#15803D',
  },
  outValColor: {
    color: '#B91C1C',
  },
  productSmartLbl: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    marginTop: 1,
  },
  moveHistoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  moveHistoryBtnText: {
    ...typography.captionBold,
    color: colors.text,
  },
  moveHistoryBtnAction: {
    ...typography.captionBold,
    color: colors.primary,
  },
  // code end by jamshed ali
});
