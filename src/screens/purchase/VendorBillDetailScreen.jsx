import React, { useState, useEffect, useCallback } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ActivityIndicator,
} from 'react-native';
import ScreenContainer from '../../components/ScreenContainer';
import StateBadge from '../../components/StateBadge';
import PickerModal from '../../components/PickerModal';
import {
  lineTaxLabel,
  lineTaxPayload,
  lineTaxState,
  lineTaxesFromServer,
  previewLineTax,
  toggleLineTax,
} from '../../utils/lineTaxes';
import DateTimePickerModal from 'react-native-modal-datetime-picker';
import { createCrudApi } from '../../api/crud';
import { vendorBillsApi, accountingApi } from '../../api/purchase';
import { productTaxesApi } from '../../api/products';
import { navigationScreen } from '../../navigation/navigationScreen/navigationScreen';
import { colors, radius, spacing, shadows, typography } from '../../theme/theme';
import { formatDate } from '../../utils/dateUtils';
import { getErrorMessage } from '../../api/client';
import CancelReasonModal from '../../components/CancelReasonModal';
import CreditNoteWizard from '../../components/CreditNoteWizard';

function parseSafeDate(d) {
  if (!d) return new Date();
  const parsed = new Date(d);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

function formatWarehouseDeliverTo(wh) {
  if (!wh) return '';
  const code = wh.code ? ` (${wh.code}: Receipts)` : ': Receipts';
  return `${wh.name || 'Warehouse'}${code}`;
}

function formatWarehouseAddress(wh) {
  if (!wh) return '';
  const parts = [wh.address, wh.city, wh.country].filter(Boolean);
  return parts.join(', ') || '';
}

const warehousesApi = createCrudApi('/warehouses');

export default function VendorBillDetailScreen({ route, navigation }) {
  const initialBill = route?.params?.bill;
  const billId = route?.params?.billId || initialBill?.id;
  const isCreateMode = Boolean(route?.params?.isNew) || (!billId && !initialBill);

  const [bill, setBill] = useState(initialBill || null);
  const [loading, setLoading] = useState(!initialBill && !isCreateMode);
  const [activeTab, setActiveTab] = useState('lines'); // 'lines' | 'other_info' | 'journal_items' | 'partner_ledger'
  const [actionLoading, setActionLoading] = useState(false);

  // Form State (Always displayed in structured form card UI)
  const [editForm, setEditForm] = useState(() => {
    if (!initialBill) {
      return {
        invoiceNumber: '',
        deliverTo: '',
        deliveryAddress: '',
        receiptDate: new Date().toISOString().slice(0, 10),
        billDate: new Date().toISOString().slice(0, 10),
        dueDate: '',
        sourceDocument: '',
        notes: '',
        vendorId: null,
        vendorName: '',
        journalId: null,
        journalName: '',
        warehouseId: null,
        warehouseName: '',
        lines: isCreateMode
          ? [
              {
                id: 'temp-' + Date.now(),
                productId: null,
                product: null,
                hsnCode: null,
                description: '',
                quantity: 1,
                unitPrice: 0,
                ...lineTaxState([]),
                taxAmount: 0,
                subtotal: 0,
              },
            ]
          : [],
      };
    }
    const defaultDeliverTo = initialBill.deliverTo || formatWarehouseDeliverTo(initialBill.warehouse);
    const defaultDeliveryAddress = initialBill.deliveryAddress || formatWarehouseAddress(initialBill.warehouse);
    return {
      invoiceNumber: initialBill.invoiceNumber || '',
      deliverTo: defaultDeliverTo,
      deliveryAddress: defaultDeliveryAddress,
      receiptDate: initialBill.receiptDate
        ? String(initialBill.receiptDate).slice(0, 10)
        : (initialBill.createdAt ? String(initialBill.createdAt).slice(0, 10) : new Date().toISOString().slice(0, 10)),
      billDate: initialBill.invoiceDate
        ? String(initialBill.invoiceDate).slice(0, 10)
        : new Date().toISOString().slice(0, 10),
      dueDate: initialBill.dueDate ? String(initialBill.dueDate).slice(0, 10) : '',
      sourceDocument: initialBill.sourceDocument || '',
      notes: initialBill.notes || '',
      vendorId: initialBill.vendorId || initialBill.vendor?.id,
      vendorName: initialBill.vendorName || initialBill.vendor?.name || '',
      journalId: initialBill.journalId || initialBill.journal?.id || null,
      journalName: initialBill.journal?.name || '',
      warehouseId: initialBill.warehouseId || initialBill.warehouse?.id,
      warehouseName: initialBill.warehouse?.name || '',
      lines: (initialBill.lines || []).map((l, index) => ({
        id: l.id || 'line-' + index,
        productId: l.productId || l.product?.id,
        product: l.product || null,
        description: l.description || l.product?.name || 'Product Item',
        quantity: Number(l.quantity || 1),
        unitPrice: Number(l.unitPrice || 0),
        ...lineTaxesFromServer(l),
        hsnCode: l.hsnCode || null,
        taxAmount: Number(l.taxAmount || 0),
        subtotal: Number(l.subtotal || (Number(l.quantity || 1) * Number(l.unitPrice || 0))),
      })),
    };
  });

  const populateFormFromBill = useCallback((b) => {
    if (!b) return;
    const defaultDeliverTo = b.deliverTo || formatWarehouseDeliverTo(b.warehouse);
    const defaultDeliveryAddress = b.deliveryAddress || formatWarehouseAddress(b.warehouse);
    setEditForm({
      invoiceNumber: b.invoiceNumber || '',
      deliverTo: defaultDeliverTo,
      deliveryAddress: defaultDeliveryAddress,
      receiptDate: b.receiptDate
        ? String(b.receiptDate).slice(0, 10)
        : (b.createdAt ? String(b.createdAt).slice(0, 10) : new Date().toISOString().slice(0, 10)),
      billDate: b.invoiceDate
        ? String(b.invoiceDate).slice(0, 10)
        : new Date().toISOString().slice(0, 10),
      dueDate: b.dueDate ? String(b.dueDate).slice(0, 10) : '',
      sourceDocument: b.sourceDocument || '',
      notes: b.notes || '',
      vendorId: b.vendorId || b.vendor?.id,
      vendorName: b.vendorName || b.vendor?.name || '',
      journalId: b.journalId || b.journal?.id || null,
      journalName: b.journal?.name || '',
      warehouseId: b.warehouseId || b.warehouse?.id,
      warehouseName: b.warehouse?.name || '',
      lines: (b.lines || []).map((l, index) => ({
        id: l.id || 'line-' + index,
        productId: l.productId || l.product?.id,
        product: l.product || null,
        description: l.description || l.product?.name || 'Product Item',
        quantity: Number(l.quantity || 1),
        unitPrice: Number(l.unitPrice || 0),
        ...lineTaxesFromServer(l),
        hsnCode: l.hsnCode || null,
        taxAmount: Number(l.taxAmount || 0),
        subtotal: Number(l.subtotal || (Number(l.quantity || 1) * Number(l.unitPrice || 0))),
      })),
    });
  }, []);

  // Date Picker State
  const [isDatePickerVisible, setDatePickerVisibility] = useState(false);
  const [activeDateField, setActiveDateField] = useState('receiptDate');

  // Generic Picker Modal (Vendor / Warehouse)
  const [pickerModal, setPickerModal] = useState({
    visible: false,
    title: '',
    relation: null,
    field: null,
  });

  // Payment Modal State
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentReference, setPaymentReference] = useState('UTR-' + Date.now().toString().slice(-6));
  const [journals, setJournals] = useState([]);
  const [selectedJournal, setSelectedJournal] = useState(null);
  // Bill journals (Purchase / Purchase Return) for the Journal field
  const [billJournals, setBillJournals] = useState([]);

  // Cancel Invoice Modal State (Odoo: Cancel Invoice wizard)
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [debitModalOpen, setDebitModalOpen] = useState(false);
  // Debit note fields (Odoo crm_extension): Type + Eway Bill No
  const [dnForm, setDnForm] = useState({
    debitNoteType: initialBill?.debitNoteType || null,
    ewayBillNo: initialBill?.ewayBillNo || '',
  });
  const [resetting, setResetting] = useState(false);

  // Partner Ledger State
  const [partnerLedger, setPartnerLedger] = useState(null);
  const [loadingLedger, setLoadingLedger] = useState(false);

  const fetchBill = useCallback(async () => {
    if (!billId) return;
    try {
      const res = await vendorBillsApi.get(billId);
      if (res) {
        setBill(res);
        populateFormFromBill(res);
        setPaymentAmount(String(res.residualAmount ?? res.amountTotal ?? 0));
      }
    } catch {
      // keep fallback
    } finally {
      setLoading(false);
    }
  }, [billId, populateFormFromBill]);

  useEffect(() => {
    fetchBill();
  }, [fetchBill]);

  useEffect(() => {
    setDnForm({ debitNoteType: bill?.debitNoteType || null, ewayBillNo: bill?.ewayBillNo || '' });
  }, [bill?.id, bill?.debitNoteType, bill?.ewayBillNo]);

  // Load Journals (payment modal + default Purchase journal) and default Warehouse
  useEffect(() => {
    accountingApi
      .getJournals({ limit: 100 })
      .then(res => {
        const items = res?.items || res?.data || [];
        const purchase = items.filter(j => j.type === 'purchase' || j.type === 'purchase_return');
        setBillJournals(purchase.length > 0 ? purchase : items);
        const defaultBillJournal =
          items.find(j => j.type === 'purchase' && j.code === 'BILL') ||
          items.find(j => j.type === 'purchase') ||
          purchase[0];
        if (defaultBillJournal) {
          setEditForm(prev =>
            prev.journalId
              ? prev
              : {
                  ...prev,
                  journalId: defaultBillJournal.id,
                  journalName: defaultBillJournal.code
                    ? `${defaultBillJournal.name} (${defaultBillJournal.code})`
                    : defaultBillJournal.name,
                },
          );
        }
        // Prefer Bank/Cash Payment journals; fall back to plain Bank/Cash ones.
        const payment = items.filter(j => j.type === 'bank_payment' || j.type === 'cash_payment');
        const bankCash = payment.length
          ? payment
          : items.filter(j => j.type === 'bank' || j.type === 'cash');
        setJournals(bankCash.length > 0 ? bankCash : items);
        if (bankCash.length > 0) {
          setSelectedJournal(bankCash[0]);
        }
      })
      .catch(() => {});

    warehousesApi
      .list({ limit: 20 })
      .then(res => {
        const items = res?.data || res?.items || (Array.isArray(res) ? res : []);
        const defaultWh =
          items.find(w => w.code === 'WH' || w.code === 'WH1') || items[0];
        if (!defaultWh) return;
        const deliverTo = formatWarehouseDeliverTo(defaultWh);
        const deliveryAddress = formatWarehouseAddress(defaultWh);
        setEditForm(prev =>
          prev.warehouseId
            ? prev
            : {
                ...prev,
                warehouseId: defaultWh.id,
                warehouseName: defaultWh.name,
                deliverTo: prev.deliverTo || deliverTo,
                deliveryAddress: prev.deliveryAddress || deliveryAddress,
              },
        );
      })
      .catch(() => {});
  }, []);

  // Fetch Partner Ledger when user clicks the Partner Ledger tab
  const fetchPartnerLedger = useCallback(async () => {
    if (!bill?.vendorId) return;
    setLoadingLedger(true);
    try {
      const res = await accountingApi.getPartnerLedger(bill.vendorId);
      setPartnerLedger(res);
    } catch {
      // fallback
    } finally {
      setLoadingLedger(false);
    }
  }, [bill?.vendorId]);

  useEffect(() => {
    if (activeTab === 'partner_ledger' && !partnerLedger) {
      fetchPartnerLedger();
    }
  }, [activeTab, partnerLedger, fetchPartnerLedger]);

  // Line editing handlers
  const handleUpdateLine = (index, key, val) => {
    setEditForm(prev => {
      const nextLines = [...prev.lines];
      const target = { ...nextLines[index] };

      if (key === 'quantity') {
        const q = parseFloat(val) || 0;
        target.quantity = val;
        target.subtotal = Number((q * (parseFloat(target.unitPrice) || 0)).toFixed(2));
      } else if (key === 'unitPrice') {
        const p = parseFloat(val) || 0;
        target.unitPrice = val;
        target.subtotal = Number(((parseFloat(target.quantity) || 0) * p).toFixed(2));
      } else {
        target[key] = val;
      }
      // Preview of the line tax (the server recomputes it on Save).
      target.taxAmount = previewLineTax(target, Number(target.subtotal) || 0, parseFloat(target.quantity) || 0);

      nextLines[index] = target;
      return { ...prev, lines: nextLines };
    });
  };

  const handleAddLine = () => {
    setEditForm(prev => ({
      ...prev,
      lines: [
        ...prev.lines,
        {
          id: 'temp-' + Date.now(),
          productId: null,
          product: null,
          hsnCode: null,
          description: '',
          quantity: 1,
          unitPrice: 0,
          ...lineTaxState([]),
          taxAmount: 0,
          subtotal: 0,
        },
      ],
    }));
  };

  const handleRemoveLine = index => {
    setEditForm(prev => {
      const nextLines = prev.lines.filter((_, i) => i !== index);
      return { ...prev, lines: nextLines };
    });
  };

  // Date Picker trigger
  const showDatePicker = field => {
    setActiveDateField(field);
    setDatePickerVisibility(true);
  };

  const handleConfirmDate = date => {
    const formatted = date.toISOString().split('T')[0];
    setEditForm(prev => ({ ...prev, [activeDateField]: formatted }));
    setDatePickerVisibility(false);
  };

  // Generic Picker Select
  // PickerModal sends { value, label, record }.
  const handleSelectPicker = picked => {
    const rec = picked?.record || {};
    const item = { ...rec, id: picked?.value ?? rec.id ?? null, name: rec.name || picked?.label || '' };
    const field = pickerModal.field;
    const lineIndex = pickerModal.lineIndex;
    setPickerModal(p => ({ ...p, visible: false }));

    if (!item.id && field !== 'lineProduct') {
      return;
    }

    if (field === 'lineProduct') {
      if (!item.id) {
        setEditForm(prev => ({
          ...prev,
          lines: prev.lines.map((l, i) =>
            i === lineIndex ? { ...l, productId: null, product: null, hsnCode: null } : l,
          ),
        }));
        return;
      }
      const defaultPrice = Number(rec.costPrice ?? rec.standardPrice ?? rec.salesPrice ?? 0);
      const fallbackTaxes = Array.isArray(rec.purchaseTaxes) ? rec.purchaseTaxes : [];
      setEditForm(prev => ({
        ...prev,
        lines: prev.lines.map((l, i) => {
          if (i !== lineIndex) return l;
          const qty = parseFloat(l.quantity) || 1;
          const sub = Number((qty * defaultPrice).toFixed(2));
          const next = {
            ...l,
            productId: item.id,
            product: rec,
            hsnCode: rec.hsnCode || null,
            description: item.name || l.description,
            quantity: qty,
            unitPrice: defaultPrice,
            subtotal: sub,
            ...lineTaxState(fallbackTaxes),
          };
          return {
            ...next,
            taxAmount: previewLineTax(next, sub, qty),
          };
        }),
      }));
      productTaxesApi
        .get(item.id, editForm.billDate, editForm.vendorId)
        .then(taxRes => {
          if (!taxRes) return;
          const resolvedTaxes = Array.isArray(taxRes.purchaseTaxes)
            ? taxRes.purchaseTaxes
            : fallbackTaxes;
          setEditForm(prev => ({
            ...prev,
            lines: prev.lines.map((l, i) => {
              if (i !== lineIndex || l.productId !== item.id) return l;
              const qty = parseFloat(l.quantity) || 0;
              const sub = Number(l.subtotal) || 0;
              const next = {
                ...l,
                hsnCode: taxRes.hsnCode || l.hsnCode,
                ...lineTaxState(resolvedTaxes),
              };
              return { ...next, taxAmount: previewLineTax(next, sub, qty) };
            }),
          }));
        })
        .catch(() => {});
      return;
    }

    if (field === 'lineTax') {
      // Several taxes per line (CGST + SGST): picking a tax adds it, picking it again removes it.
      setEditForm(prev => ({
        ...prev,
        lines: prev.lines.map((l, i) => {
          if (i !== lineIndex) return l;
          const next = toggleLineTax(l, item);
          return { ...next, taxAmount: previewLineTax(next, Number(next.subtotal) || 0, parseFloat(next.quantity) || 0) };
        }),
      }));
    } else if (field === 'vendor') {
      const linesSnapshot = editForm.lines || [];
      setEditForm(prev => ({
        ...prev,
        vendorId: item.id,
        vendorName: item.name,
      }));
      linesSnapshot.forEach((l, idx) => {
        if (!l.productId) return;
        productTaxesApi
          .get(l.productId, editForm.billDate, item.id)
          .then(taxRes => {
            if (!taxRes || !Array.isArray(taxRes.purchaseTaxes)) return;
            setEditForm(prev => {
              if (prev.vendorId !== item.id) return prev;
              return {
                ...prev,
                lines: prev.lines.map((line, i) => {
                  if (i !== idx || line.productId !== l.productId) return line;
                  const next = { ...line, ...lineTaxState(taxRes.purchaseTaxes) };
                  return {
                    ...next,
                    taxAmount: previewLineTax(next, Number(next.subtotal) || 0, parseFloat(next.quantity) || 0),
                  };
                }),
              };
            });
          })
          .catch(() => {});
      });
    } else if (field === 'journal') {
      setEditForm(prev => ({
        ...prev,
        journalId: item.id,
        journalName: item.code ? `${item.name} (${item.code})` : item.name,
      }));
    } else if (field === 'warehouse') {
      const deliverTo = formatWarehouseDeliverTo(item);
      const deliveryAddress = formatWarehouseAddress(item);
      setEditForm(prev => ({
        ...prev,
        warehouseId: item.id,
        warehouseName: item.name,
        deliverTo: deliverTo || prev.deliverTo,
        deliveryAddress: deliveryAddress || prev.deliveryAddress,
      }));
    }
  };

  const buildBillSavePayload = () => ({
    vendorId: editForm.vendorId,
    vendorName: editForm.vendorName,
    journalId: editForm.journalId || undefined,
    invoiceNumber: editForm.invoiceNumber?.trim() || undefined,
    deliverTo: editForm.deliverTo?.trim() || undefined,
    deliveryAddress: editForm.deliveryAddress?.trim() || undefined,
    receiptDate: editForm.receiptDate ? new Date(editForm.receiptDate).toISOString() : undefined,
    warehouseId: editForm.warehouseId || undefined,
    invoiceDate: editForm.billDate ? new Date(editForm.billDate).toISOString() : undefined,
    dueDate: editForm.dueDate ? new Date(editForm.dueDate).toISOString() : undefined,
    sourceDocument: editForm.sourceDocument,
    notes: editForm.notes,
    // Debit note fields (ignored by the server on bills)
    debitNoteType: dnForm.debitNoteType || undefined,
    ewayBillNo: dnForm.ewayBillNo,
    lines: editForm.lines.map(l => ({
      productId: l.productId || undefined,
      description: l.description,
      quantity: Number(l.quantity || 1),
      unitPrice: Number(l.unitPrice || 0),
      ...lineTaxPayload(l),
    })),
  });

  const validateBillDraft = () => {
    const refundDoc =
      bill?.moveType === 'in_refund' || String(bill?.billNumber || '').startsWith('DN/');
    if (!refundDoc && !editForm.vendorId && !bill?.vendorId) {
      Alert.alert('Validation Error', 'Please select a Vendor first.');
      return false;
    }
    if (!editForm.lines || editForm.lines.length === 0) {
      Alert.alert('Validation Error', 'A vendor bill must have at least one product line.');
      return false;
    }
    if (editForm.lines.some(l => !(Number(l.quantity) > 0))) {
      Alert.alert('Validation Error', 'Every line needs a quantity greater than 0.');
      return false;
    }
    if (editForm.lines.some(l => !l.productId && !String(l.description || '').trim())) {
      Alert.alert('Validation Error', 'Each line needs a Product or Description.');
      return false;
    }
    return true;
  };

  // Save Draft (POST /vendor-bills when new, PATCH /vendor-bills/:id when existing)
  const handleSaveEdits = async () => {
    if (!validateBillDraft()) return;

    setActionLoading(true);
    try {
      if (!bill?.id) {
        const created = await vendorBillsApi.create(buildBillSavePayload());
        setBill(created);
        populateFormFromBill(created);
        setPaymentAmount(String(created.residualAmount ?? created.amountTotal ?? 0));
        navigation.setParams({ billId: created.id, bill: created, isNew: false });
        Alert.alert('Bill Created', 'Vendor bill has been saved as Draft.');
      } else {
        const updated = await vendorBillsApi.update(bill.id, buildBillSavePayload());
        setBill(updated);
        populateFormFromBill(updated);
        Alert.alert('Bill Saved', 'Vendor bill details and lines have been saved successfully.');
        fetchBill();
      }
    } catch (err) {
      Alert.alert(
        'Save Failed',
        err?.response?.data?.message || err?.message || 'Failed to save vendor bill',
      );
    } finally {
      setActionLoading(false);
    }
  };

  // Action 1: Validate Bill (action_invoice_open)
  const handleValidateBill = async () => {
    const refundDoc =
      bill?.moveType === 'in_refund' || String(bill?.billNumber || '').startsWith('DN/');
    if (refundDoc && !dnForm.debitNoteType) {
      Alert.alert('Type required', 'Select the debit note Type (Product Wise / Value Wise) first.');
      return;
    }
    if (!validateBillDraft()) return;

    Alert.alert(
      'Validate Vendor Bill',
      `Validate ${bill?.billNumber || 'Vendor Bill'}? This will assign the official Bill Number, post a balanced Double-Entry Journal Entry to the General Ledger, and receive warehouse stock for goods lines.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Validate (Post to Ledger)',
          onPress: async () => {
            setActionLoading(true);
            try {
              let targetId = bill?.id;
              if (!targetId) {
                const created = await vendorBillsApi.create(buildBillSavePayload());
                targetId = created.id;
              } else if (bill.state === 'draft' && editForm.lines?.length > 0) {
                await vendorBillsApi.update(targetId, buildBillSavePayload());
              }

              const res = await vendorBillsApi.validate(targetId);
              setBill(res);
              populateFormFromBill(res);
              setPaymentAmount(String(res.residualAmount ?? res.amountTotal ?? 0));
              navigation.setParams({ billId: res.id, bill: res, isNew: false });
              Alert.alert(
                'Bill Validated!',
                `Bill ${res.billNumber || ''} has been validated!` +
                  `${res.invoiceNumber ? `\nInvoice Number: ${res.invoiceNumber}` : ''}` +
                  `\n\nJournal Entry posted to General Ledger.\nVendor Payable balance has been updated.`
              );
              if (bill?.id) fetchBill();
            } catch (err) {
              Alert.alert('Error', err?.response?.data?.message || err?.message || 'Failed to validate bill');
            } finally {
              setActionLoading(false);
            }
          },
        },
      ]
    );
  };

  // Action 2: Register Payment
  const handleConfirmPayment = async () => {
    if (!selectedJournal) {
      Alert.alert('Validation Error', 'Please select a Payment Journal (Bank or Cash).');
      return;
    }
    const amt = parseFloat(paymentAmount);
    if (!amt || amt <= 0) {
      Alert.alert('Validation Error', 'Please enter a valid payment amount.');
      return;
    }

    setActionLoading(true);
    try {
      const res = await vendorBillsApi.registerPayment(bill.id, {
        journalId: selectedJournal.id,
        amount: amt,
        paymentDate: new Date().toISOString(),
        reference: paymentReference,
      });

      setPaymentModalOpen(false);
      setBill(res);
      Alert.alert(
        'Payment Registered!',
        `Payment of ${bill.currency || 'INR'} ${amt.toFixed(2)} registered successfully via ${selectedJournal.name}!\n\nBill status is now PAID and reconciled.`
      );
      fetchBill();
      fetchPartnerLedger();
    } catch (err) {
      Alert.alert('Payment Error', err?.response?.data?.message || 'Failed to register payment');
    } finally {
      setActionLoading(false);
    }
  };

  // Action 3: Cancel Invoice (Odoo: action_invoice_cancel)
  const handleConfirmCancel = async ({ reason, remarks }) => {
    setCancelling(true);
    try {
      const res = await vendorBillsApi.cancel(bill.id, { reason, remarks });
      setCancelModalOpen(false);
      if (res) setBill(res);
      Alert.alert(
        'Bill Cancelled',
        bill.state === 'draft'
          ? `${bill.billNumber || 'Draft bill'} has been cancelled.`
          : `${bill.billNumber} has been cancelled and its journal entry removed from the ledger.`,
      );
      fetchBill();
      fetchPartnerLedger();
    } catch (err) {
      Alert.alert('Cannot Cancel', getErrorMessage(err));
    } finally {
      setCancelling(false);
    }
  };

  // Action 5: Set to Draft (Odoo: action_invoice_draft) for a cancelled document
  const handleResetToDraft = () => {
    Alert.alert(
      'Set to Draft',
      `Move ${bill.billNumber || 'this document'} back to draft? You can edit it again, and it gets a new number when validated.`,
      [
        { text: 'Close', style: 'cancel' },
        {
          text: 'Set to Draft',
          onPress: async () => {
            setResetting(true);
            try {
              const updated = await vendorBillsApi.resetToDraft(bill.id);
              if (updated) {
                setBill(updated);
                populateFormFromBill(updated);
              }
              Alert.alert('Draft', 'The document is back in draft. Edit it and validate again when ready.');
            } catch (err) {
              Alert.alert('Cannot Set to Draft', getErrorMessage(err));
            } finally {
              setResetting(false);
            }
          },
        },
      ],
    );
  };

  // Action 4: Debit note created from the Odoo wizard -> open the draft debit note (like Odoo)
  const handleDebitNoteCreated = debitNote => {
    setDebitModalOpen(false);
    fetchBill();
    if (debitNote?.id) {
      navigation.push(navigationScreen.VENDOR_BILL_DETAIL, { billId: debitNote.id });
    }
  };

  // Action 6: Debit note Confirm (Product Wise) -> Dispatch (Purchase Return)
  const handleConfirmDebitNote = () => {
    if (!dnForm.debitNoteType) {
      Alert.alert('Type required', 'Select the debit note Type (Product Wise / Value Wise) first.');
      return;
    }
    Alert.alert(
      'Confirm Debit Note',
      'Save and confirm this debit note? A Dispatch (Purchase Return) is created to send the goods back to the vendor. After that, validate the debit note.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: async () => {
            setActionLoading(true);
            try {
              await vendorBillsApi.update(bill.id, {
                warehouseId: editForm.warehouseId || undefined,
                invoiceDate: editForm.billDate ? new Date(editForm.billDate).toISOString() : undefined,
                notes: editForm.notes,
                debitNoteType: dnForm.debitNoteType,
                ewayBillNo: dnForm.ewayBillNo,
                lines: editForm.lines.map(l => ({
                  productId: l.productId,
                  description: l.description,
                  quantity: Number(l.quantity || 1),
                  unitPrice: Number(l.unitPrice || 0),
                  ...lineTaxPayload(l),
                })),
              });
              const updated = await vendorBillsApi.confirmDebitNote(bill.id);
              setBill(updated);
              populateFormFromBill(updated);
              Alert.alert('Confirmed', 'Dispatch created. Validate the debit note to post it.');
            } catch (err) {
              Alert.alert('Cannot Confirm', getErrorMessage(err));
            } finally {
              setActionLoading(false);
            }
          },
        },
      ],
    );
  };

  if (loading) {
    return (
      <ScreenContainer>
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Loading Vendor Bill & Ledger...</Text>
        </View>
      </ScreenContainer>
    );
  }

  if (!bill && !isCreateMode) {
    return (
      <ScreenContainer>
        <View style={styles.centerBox}>
          <Text style={typography.h3}>Vendor Bill Not Found</Text>
          <TouchableOpacity
            style={[styles.btnSave, { marginTop: spacing.md, paddingHorizontal: 20 }]}
            onPress={() => navigation.goBack()}>
            <Text style={styles.btnSaveText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </ScreenContainer>
    );
  }

  const billState = bill?.state || 'draft';
  const isReadOnly = billState !== 'draft';
  const residualAmt = Number(bill?.residualAmount ?? bill?.amountTotal ?? 0);
  const moveLines = bill?.accountMove?.lines || [];
  const isDebitNote =
    Boolean(bill) &&
    (bill.moveType === 'in_refund' || String(bill.billNumber || '').startsWith('DN/'));
  const isDirectBill = !bill?.purchaseOrderId && !isDebitNote;
  const currencyCode = bill?.currency || 'INR';
  // Cancel Invoice only on validated (open/posted) documents, not on drafts or once paid; Add Debit Note on validated bills.
  const canCancel = ['open', 'posted', 'confirm'].includes(billState);
  // TEMP: "Add Debit Note" button hidden for this build — set SHOW_ADD_DEBIT_NOTE to true to re-enable.
  const SHOW_ADD_DEBIT_NOTE = false;
  const canDebit =
    SHOW_ADD_DEBIT_NOTE && !isDebitNote && ['open', 'posted', 'paid'].includes(billState);
  // Odoo shows "Reset to Draft" on cancelled bills (not on debit notes here).
  const canResetDraft = billState === 'cancelled' && !isDebitNote;

  // Partner Payable Account (The ONLY account shown in Other Info)
  const payableLine = moveLines.find(
    ml => ml.account?.type === 'payable' || ml.account?.code === '211000' || Number(ml.credit) > 0,
  );

  const partnerAccountName = bill?.vendor?.accountPayable?.code
    ? `${bill.vendor.accountPayable.code} · ${bill.vendor.accountPayable.name}`
    : payableLine?.account
    ? `${payableLine.account.code} · ${payableLine.account.name}`
    : '211000 · Accounts Payable (Sundry Creditors)';

  // Operation Type: Format as WarehouseCode: Receipts (e.g. WH1: Receipts)
  const operationTypeDisplay = bill?.warehouse?.code
    ? `${bill.warehouse.code}: Receipts`
    : bill?.warehouse?.name
    ? `${bill.warehouse.name}: Receipts`
    : editForm.warehouseName
    ? `${editForm.warehouseName}: Receipts`
    : 'WH: Receipts';

  const journalName = bill?.journal?.name
    ? `${bill.journal.name} (${bill.journal.code || 'BILL'})`
    : editForm.journalName || 'Vendor Bills (BILL)';

  // Real-time calculated totals
  const editUntaxed = editForm.lines.reduce(
    (s, l) => s + (Number(l.quantity || 0) * Number(l.unitPrice || 0)),
    0,
  );
  const editTax = editForm.lines.reduce(
    (s, l) => s + Number(l.taxAmount || 0),
    0,
  );
  const editTotal = editUntaxed + editTax;

  return (
    <ScreenContainer>
      {/* Whole page scrolls (header + tabs + content); tab bar sticks to the top */}
      <ScrollView
        style={styles.pageScroll}
        contentContainerStyle={styles.pageScrollContent}
        stickyHeaderIndices={[1]}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}>
      {/* Top Header Card (Always Structured Odoo Form UI - No Stepper) */}
      <View style={[styles.headerCard, shadows.sm]}>
        <View style={styles.headerTopRow}>
          <View style={{ flex: 1, paddingRight: spacing.sm }}>
            <Text style={styles.billNumber}>
              {isDebitNote ? 'Debit Note ' : ''}
              {bill?.billNumber || (isDirectBill ? 'Create Vendor Bill' : 'Draft Bill')}
            </Text>
            {bill?.invoiceNumber ? (
              <Text style={styles.vendorPickerText}>🧾 Invoice No: {bill.invoiceNumber}</Text>
            ) : null}
            <TouchableOpacity
              style={styles.vendorPickerTrigger}
              disabled={isReadOnly}
              onPress={() =>
                setPickerModal({
                  visible: true,
                  title: 'Select Vendor',
                  relation: 'partners',
                  field: 'vendor',
                  selectedValue: editForm.vendorId,
                  hideClear: true,
                })
              }>
              <Text style={styles.vendorPickerText}>
                👤 {editForm.vendorName || bill?.vendorName || bill?.vendor?.name || 'Select Vendor (Tap to choose)'}
              </Text>
              {!isReadOnly && <Text style={styles.editPencil}>✏️</Text>}
            </TouchableOpacity>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <StateBadge state={billState} />
          </View>
        </View>

        {/* Action Command Bar */}
        <View style={styles.actionsBar}>
          {billState === 'draft' && (
            <View style={styles.draftActionsRow}>
              <TouchableOpacity
                style={styles.btnSave}
                activeOpacity={0.8}
                disabled={actionLoading}
                onPress={handleSaveEdits}>
                <Text style={styles.btnSaveText}>
                  {actionLoading ? 'Saving...' : bill?.id ? '💾 Save Changes' : '💾 Save Draft'}
                </Text>
              </TouchableOpacity>

              {isDebitNote && dnForm.debitNoteType !== 'value_wise' ? (
                // Odoo: Product Wise debit note -> Confirm (Dispatch) before Validate
                <TouchableOpacity
                  style={styles.btnValidate}
                  activeOpacity={0.8}
                  disabled={actionLoading}
                  onPress={handleConfirmDebitNote}>
                  <Text style={styles.btnValidateText}>{actionLoading ? 'Please wait...' : '✓ Confirm'}</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.btnValidate}
                  activeOpacity={0.8}
                  disabled={actionLoading}
                  onPress={handleValidateBill}>
                  <Text style={styles.btnValidateText}>
                    {actionLoading ? 'Validating...' : isDebitNote ? '✓ Validate' : '✓ Validate Bill'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Debit note in Confirm: Validate + Dispatch (Odoo smart button) */}
          {billState === 'confirm' && (
            <View style={styles.validatedActionsRow}>
              <TouchableOpacity
                style={styles.btnPayment}
                activeOpacity={0.8}
                disabled={actionLoading}
                onPress={handleValidateBill}>
                <Text style={styles.btnPaymentText}>{actionLoading ? 'Validating...' : '✓ Validate'}</Text>
              </TouchableOpacity>
              {bill?.returnPickingId ? (
                <TouchableOpacity
                  style={styles.btnVoucher}
                  activeOpacity={0.8}
                  onPress={() => navigation.navigate('PickingDetail', { id: bill.returnPickingId })}>
                  <Text style={styles.btnVoucherText}>🚚 Dispatch</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}


          {(billState === 'open' || billState === 'posted') && (
            <View style={styles.validatedActionsRow}>
              {!isDebitNote && (
                <TouchableOpacity
                  style={styles.btnPayment}
                  activeOpacity={0.8}
                  disabled={actionLoading}
                  onPress={() => setPaymentModalOpen(true)}>
                  <Text style={styles.btnPaymentText}>💳 Register Payment</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.btnVoucher}
                activeOpacity={0.8}
                onPress={() =>
                  navigation.navigate(navigationScreen.VOUCHER, {
                    bill,
                    move: bill?.accountMove,
                    moveId: bill?.accountMoveId,
                  })
                }>
                <Text style={styles.btnVoucherText}>📑 Voucher</Text>
              </TouchableOpacity>
              {isDebitNote && bill?.returnPickingId ? (
                <TouchableOpacity
                  style={styles.btnVoucher}
                  activeOpacity={0.8}
                  onPress={() => navigation.navigate('PickingDetail', { id: bill.returnPickingId })}>
                  <Text style={styles.btnVoucherText}>🚚 Dispatch</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}

          {billState === 'paid' && (
            <View style={{ gap: spacing.xs }}>
              <View style={styles.paidBadgeBanner}>
                <Text style={styles.paidBadgeBannerText}>
                  ✓ Reconciled & Fully Paid (Residual: {currencyCode} 0.00)
                </Text>
              </View>
              <TouchableOpacity
                style={styles.btnVoucherPaid}
                activeOpacity={0.8}
                onPress={() =>
                  navigation.navigate(navigationScreen.VOUCHER, {
                    bill,
                    move: bill?.accountMove,
                    moveId: bill?.accountMoveId,
                  })
                }>
                <Text style={styles.btnVoucherPaidText}>📑 View Voucher</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Secondary actions: Cancel Invoice → Add Debit Note (Odoo order) */}
          {(canCancel || canDebit) && (
            <View style={styles.secondaryActionsRow}>
              {canCancel && (
                <TouchableOpacity
                  style={[styles.btnOutline, styles.btnOutlineDanger]}
                  activeOpacity={0.75}
                  disabled={actionLoading || cancelling}
                  onPress={() => setCancelModalOpen(true)}>
                  <View style={[styles.btnOutlineIcon, styles.btnOutlineIconDanger]}>
                    <Text style={styles.btnOutlineIconText}>✕</Text>
                  </View>
                  <Text style={styles.btnOutlineTextDanger}>
                    {isDebitNote ? 'Cancel Debit Note' : 'Cancel Invoice'}
                  </Text>
                </TouchableOpacity>
              )}
              {canDebit && (
                <TouchableOpacity
                  style={[styles.btnOutline, styles.btnOutlineDebit]}
                  activeOpacity={0.75}
                  disabled={actionLoading}
                  onPress={() => setDebitModalOpen(true)}>
                  <View style={[styles.btnOutlineIcon, styles.btnOutlineIconDebit]}>
                    <Text style={styles.btnOutlineIconText}>↩</Text>
                  </View>
                  <Text style={styles.btnOutlineTextDebit}>Add Debit Note</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* GST (set on Validate): supply type, place of supply, vendor GSTIN */}
          {bill?.interState !== null && bill?.interState !== undefined ? (
            <View style={styles.debitInfoBanner}>
              <Text style={styles.debitInfoText}>
                {/* 🧾 {bill.interState ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'} */}
                {bill.placeOfSupply ? `  •  POS ${bill.placeOfSupply}` : ''}
                {bill.vendorGstin ? `  •  GSTIN ${bill.vendorGstin}` : '  •  Unregistered vendor'}
              </Text>
            </View>
          ) : null}

          {isDebitNote && billState !== 'cancelled' && bill?.sourceDocument ? (
            <View style={styles.debitInfoBanner}>
              <Text style={styles.debitInfoText}>↩ Debit note against {bill.sourceDocument}</Text>
            </View>
          ) : null}

          {billState === 'cancelled' && (
            <View style={styles.cancelledBanner}>
              <Text style={styles.cancelledBannerTitle}>✕ Cancelled</Text>
              {bill?.cancelReason ? (
                <Text style={styles.cancelledBannerText}>
                  <Text style={styles.cancelledBannerLabel}>Reason: </Text>
                  {bill.cancelReason}
                </Text>
              ) : null}
              {bill?.cancelRemarks ? (
                <Text style={styles.cancelledBannerText}>
                  <Text style={styles.cancelledBannerLabel}>Remarks: </Text>
                  {bill.cancelRemarks}
                </Text>
              ) : null}
              {bill?.cancelledAt ? (
                <Text style={styles.cancelledBannerMeta}>On {formatDate(bill.cancelledAt)}</Text>
              ) : null}
              {canResetDraft ? (
                <TouchableOpacity
                  style={styles.btnResetDraft}
                  activeOpacity={0.8}
                  disabled={resetting}
                  onPress={handleResetToDraft}>
                  <Text style={styles.btnResetDraftText}>
                    {resetting ? 'Resetting...' : '↺ Set to Draft'}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </View>

        {/* Header Details Fields (Always Structured Form Box) */}
        <View style={styles.editHeaderFields}>
          {/* Debit note fields (Odoo crm_extension debit note form) */}
          {isDebitNote && (
            <View style={styles.dnBox}>
              <View style={styles.editRow}>
                <View style={styles.editFieldCol}>
                  <Text style={styles.editFieldLabel}>Against Bill</Text>
                  <View style={[styles.editInput, styles.dnReadOnly]}>
                    <Text style={styles.dnReadOnlyText}>{bill.sourceDocument || '—'}</Text>
                  </View>
                </View>
                <View style={styles.editFieldCol}>
                  <Text style={styles.editFieldLabel}>Reason</Text>
                  <View style={[styles.editInput, styles.dnReadOnly]}>
                    <Text style={styles.dnReadOnlyText} numberOfLines={2}>
                      {bill.notes || '—'}
                    </Text>
                  </View>
                </View>
              </View>

              <Text style={styles.editFieldLabel}>
                Type <Text style={styles.dnRequired}>*</Text>
              </Text>
              <View style={styles.dnTypeRow}>
                {[
                  { key: 'product_wise', label: 'Product Wise' },
                  { key: 'value_wise', label: 'Value Wise' },
                ].map(t => {
                  const on = dnForm.debitNoteType === t.key;
                  return (
                    <TouchableOpacity
                      key={t.key}
                      disabled={isReadOnly}
                      activeOpacity={0.8}
                      style={[styles.dnTypeChip, on && styles.dnTypeChipOn, isReadOnly && !on && styles.dnTypeChipOff]}
                      onPress={() => setDnForm(prev => ({ ...prev, debitNoteType: t.key }))}>
                      <Text style={[styles.dnTypeText, on && styles.dnTypeTextOn]}>{t.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.dnHint}>
                {dnForm.debitNoteType === 'value_wise'
                  ? 'Value Wise: amount only, no products and no goods sent back. Validate directly.'
                  : dnForm.debitNoteType === 'product_wise'
                  ? 'Product Wise: goods go back to the vendor. Confirm creates the Dispatch, then Validate.'
                  : 'Select the Type before confirming / validating.'}
              </Text>

              <Text style={styles.editFieldLabel}>Eway Bill No</Text>
              <TextInput
                style={styles.editInput}
                editable={!isReadOnly}
                value={dnForm.ewayBillNo}
                onChangeText={v => setDnForm(prev => ({ ...prev, ewayBillNo: v }))}
                placeholder="E-way bill no. for the returned goods"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          )}

          {/* Row 0: Vendor * & Journal */}
          <View style={styles.editRow}>
            <View style={styles.editFieldCol}>
              <Text style={styles.editFieldLabel}>
                Vendor <Text style={{ color: colors.danger, fontWeight: '900' }}>*</Text>
              </Text>
              <TouchableOpacity
                style={styles.editDateField}
                disabled={isReadOnly}
                onPress={() =>
                  setPickerModal({
                    visible: true,
                    title: 'Select Vendor',
                    relation: 'partners',
                    field: 'vendor',
                  })
                }>
                <Text style={styles.editDateFieldText} numberOfLines={1}>
                  👤 {editForm.vendorName || bill?.vendorName || bill?.vendor?.name || 'Select Vendor'}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.editFieldCol}>
              <Text style={styles.editFieldLabel}>Journal</Text>
              <TouchableOpacity
                style={styles.editDateField}
                disabled={isReadOnly}
                onPress={() =>
                  setPickerModal({
                    visible: true,
                    title: 'Select Journal',
                    relation: null,
                    field: 'journal',
                    hideClear: true,
                    options: billJournals.map(j => ({
                      value: j.id,
                      label: j.code ? `${j.name} (${j.code})` : j.name,
                      record: j,
                    })),
                  })
                }>
                <Text style={styles.editDateFieldText} numberOfLines={1}>
                  📒 {editForm.journalName || bill?.journal?.name || 'Vendor Bills (BILL)'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Row 1: Invoice Number */}
          <View style={styles.editRow}>
            {/* Invoice Number (Supplier Ref) */}
            <View style={styles.editFieldCol}>
              <Text style={styles.editFieldLabel}>
                Invoice Number
              </Text>
              <TextInput
                style={styles.editInput}
                editable={!isReadOnly}
                value={editForm.invoiceNumber}
                onChangeText={v => setEditForm(p => ({ ...p, invoiceNumber: v }))}
                placeholder="Auto (Bill No.) if left empty"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>

          {/* Row 2: Receipt Date & Bill Date */}
          <View style={styles.editRow}>
            {/* Receipt Date */}
            <View style={styles.editFieldCol}>
              <Text style={styles.editFieldLabel}>Receipt Date</Text>
              <TouchableOpacity
                style={styles.editDateField}
                disabled={isReadOnly}
                onPress={() => showDatePicker('receiptDate')}>
                <Text style={styles.editDateFieldText}>
                  📅 {formatDate(editForm.receiptDate) || 'Select Date'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Bill Date */}
            <View style={styles.editFieldCol}>
              <Text style={styles.editFieldLabel}>Bill Date</Text>
              <TouchableOpacity
                style={styles.editDateField}
                disabled={isReadOnly}
                onPress={() => showDatePicker('billDate')}>
                <Text style={styles.editDateFieldText}>
                  📅 {formatDate(editForm.billDate) || 'Select Date'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Row 3: Deliver To & Due Date */}
          <View style={styles.editRow}>
            {/* Deliver To */}
            <View style={styles.editFieldCol}>
              <Text style={styles.editFieldLabel}>Deliver To</Text>
              <TouchableOpacity
                style={styles.editDateField}
                disabled={isReadOnly}
                onPress={() =>
                  setPickerModal({
                    visible: true,
                    title: 'Select Destination Warehouse',
                    relation: 'warehouses',
                    field: 'warehouse',
                  })
                }>
                <Text style={styles.editDateFieldText} numberOfLines={1}>
                  📦 {editForm.deliverTo || editForm.warehouseName || bill?.warehouse?.name || 'Select Destination'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Due Date */}
            <View style={styles.editFieldCol}>
              <Text style={styles.editFieldLabel}>Due Date</Text>
              <TouchableOpacity
                style={styles.editDateField}
                disabled={isReadOnly}
                onPress={() => showDatePicker('dueDate')}>
                <Text style={styles.editDateFieldText}>
                  📅 {formatDate(editForm.dueDate) || 'Select Date'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Row 4: Delivery Address (e.g. WH street, city, country) */}
          <View style={{ marginBottom: spacing.xs }}>
            <Text style={styles.editFieldLabel}>Delivery Address</Text>
            <TextInput
              style={[styles.editInput, { minHeight: 44 }]}
              editable={!isReadOnly}
              multiline
              value={editForm.deliveryAddress}
              onChangeText={v => setEditForm(p => ({ ...p, deliveryAddress: v }))}
              placeholder="Delivery destination address (e.g. warehouse address)..."
              placeholderTextColor={colors.textMuted}
            />
          </View>

          {/* Row 5: Source PO & Notes */}
          <View style={[styles.editRow, { marginBottom: 0 }]}>
            {/* Source Document */}
            <View style={styles.editFieldCol}>
              <Text style={styles.editFieldLabel}>Source PO / Ref</Text>
              <TextInput
                style={styles.editInput}
                editable={!isReadOnly}
                value={editForm.sourceDocument}
                onChangeText={v => setEditForm(p => ({ ...p, sourceDocument: v }))}
                placeholder="PO reference"
                placeholderTextColor={colors.textMuted}
              />
            </View>

            {/* Internal Notes */}
            <View style={styles.editFieldCol}>
              <Text style={styles.editFieldLabel}>Notes / Terms</Text>
              <TextInput
                style={styles.editInput}
                editable={!isReadOnly}
                value={editForm.notes}
                onChangeText={v => setEditForm(p => ({ ...p, notes: v }))}
                placeholder="Internal notes or payment terms..."
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>
        </View>

        {/* Vendor Address (ONLY if present & valid) */}
        {Boolean(bill?.vendorAddress && bill.vendorAddress !== 'No address provided') && (
          <View style={styles.headerAddressBox}>
            <Text style={styles.headerAddressLabel}>📍 Vendor Address:</Text>
            <Text style={styles.headerAddressText} numberOfLines={2}>
              {bill.vendorAddress}
            </Text>
          </View>
        )}
      </View>

      {/* Tabs */}
      <View style={styles.tabBarContainer}>
        <View style={styles.tabBarScroll}>
          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'lines' && styles.tabItemActive]}
            onPress={() => setActiveTab('lines')}>
            <Text style={[styles.tabText, activeTab === 'lines' && styles.tabTextActive]}>
              Invoice Lines ({editForm.lines?.length || 0})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'other_info' && styles.tabItemActive]}
            onPress={() => setActiveTab('other_info')}>
            <Text style={[styles.tabText, activeTab === 'other_info' && styles.tabTextActive]}>
              Other Info
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.scrollContent}>
        {/* ============================================================== */}
        {/* TAB 1: INVOICE PRODUCT LINES (Always Structured Line Cards)    */}
        {/* ============================================================== */}
        {activeTab === 'lines' && (
          <View style={styles.tabContent}>
            <View style={[styles.card, shadows.sm]}>
              <View style={styles.tableTitleRow}>
                <Text style={styles.cardHeaderTitle}>
                  INVOICE PRODUCT LINES ({editForm.lines?.length || 0})
                </Text>
                <Text style={styles.tableTitleSub}>
                  {isReadOnly
                    ? 'Products billed for this procurement'
                    : 'Modify quantities, prices, or add items below'}
                </Text>
              </View>

              <View>
                {(!editForm.lines || editForm.lines.length === 0) ? (
                  <View style={styles.emptyLinesBox}>
                    <Text style={styles.emptyLinesText}>No product lines found on this bill.</Text>
                  </View>
                ) : (
                  editForm.lines.map((l, idx) => {
                    const qty = parseFloat(l.quantity) || 0;
                    const price = parseFloat(l.unitPrice) || 0;
                    const sub = Number((qty * price).toFixed(2));

                    return (
                      <View key={l.id || idx} style={styles.editLineCard}>
                        <View style={styles.editLineHeader}>
                          <Text style={styles.editLineIndex}>Line #{idx + 1}</Text>
                          {!isReadOnly && (
                            <TouchableOpacity
                              onPress={() => handleRemoveLine(idx)}
                              style={styles.btnRemoveLine}>
                              <Text style={styles.btnRemoveLineText}>🗑️ Remove</Text>
                            </TouchableOpacity>
                          )}
                        </View>

                        {/* Product Picker (All product types allowed; stock updates on Validate) */}
                        {!isReadOnly && !isDebitNote && (
                          <View style={{ marginBottom: 4 }}>
                            <Text style={styles.editLabelSmall}>Product</Text>
                            <TouchableOpacity
                              style={styles.editInputLine}
                              onPress={() =>
                                setPickerModal({
                                  visible: true,
                                  title: 'Select Product',
                                  relation: 'products',
                                  field: 'lineProduct',
                                  lineIndex: idx,
                                  selectedValue: l.productId,
                                  hideClear: false,
                                })
                              }>
                              <Text
                                style={{
                                  color: l.productId ? colors.text : colors.textMuted,
                                  fontSize: 12,
                                  fontWeight: l.productId ? '600' : '400',
                                }}
                                numberOfLines={1}>
                                📦 {l.product?.name || (l.productId ? l.description : 'Tap to pick product (or enter manual description below)')}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        )}

                        {/* Description */}
                        <Text style={styles.editLabelSmall}>Description</Text>
                        <TextInput
                          style={styles.editInputLine}
                          editable={!isReadOnly}
                          value={l.description}
                          onChangeText={v => handleUpdateLine(idx, 'description', v)}
                          placeholder="Item or service description"
                          placeholderTextColor={colors.textMuted}
                        />

                        {/* Qty, Unit Price, Subtotal */}
                        <View style={styles.editLineNumbersRow}>
                          <View style={styles.editNumberCol}>
                            <Text style={styles.editLabelSmall}>Quantity</Text>
                            <TextInput
                              style={styles.editInputLine}
                              editable={!isReadOnly}
                              keyboardType="numeric"
                              value={String(l.quantity)}
                              onChangeText={v => handleUpdateLine(idx, 'quantity', v)}
                            />
                          </View>

                          <View style={styles.editNumberCol}>
                            <Text style={styles.editLabelSmall}>
                              Unit Price ({currencyCode})
                            </Text>
                            <TextInput
                              style={styles.editInputLine}
                              editable={!isReadOnly}
                              keyboardType="numeric"
                              value={String(l.unitPrice)}
                              onChangeText={v => handleUpdateLine(idx, 'unitPrice', v)}
                            />
                          </View>

                          <View style={styles.editNumberCol}>
                            <Text style={styles.editLabelSmall}>Subtotal</Text>
                            <View style={styles.editSubtotalBox}>
                              <Text style={styles.editSubtotalText}>
                                ₹{sub.toFixed(2)}
                              </Text>
                            </View>
                          </View>
                        </View>

                        {/* Taxes (several per line, Odoo tax_ids) */}
                        <Text style={styles.editLabelSmall}>
                          Taxes{l.hsnCode ? `  •  HSN ${l.hsnCode}` : ''}
                        </Text>
                        <TouchableOpacity
                          style={styles.editInputLine}
                          disabled={isReadOnly}
                          onPress={() =>
                            setPickerModal({
                              visible: true,
                              title: 'Add / Remove Tax',
                              relation: 'taxes',
                              field: 'lineTax',
                              lineIndex: idx,
                              params: { typeTaxUse: 'purchase' },
                              hideClear: true,
                            })
                          }>
                          <Text style={{ color: l.taxName ? colors.text : colors.textMuted, fontSize: 12 }}>
                            🧾 {lineTaxLabel(l) || 'No tax'}  •  ₹{Number(l.taxAmount || 0).toFixed(2)}
                            {!isReadOnly ? '   ✎ add / remove' : ''}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })
                )}

                {!isReadOnly && (
                  <TouchableOpacity
                    style={styles.btnAddLine}
                    activeOpacity={0.8}
                    onPress={handleAddLine}>
                    <Text style={styles.btnAddLineText}>+ Add a Product Line</Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Financial Totals */}
              <View style={styles.totalsSection}>
                <View style={styles.totalsRow}>
                  <Text style={styles.totalsLabel}>Untaxed Amount:</Text>
                  <Text style={styles.totalsVal}>
                    {currencyCode} {editUntaxed.toFixed(2)}
                  </Text>
                </View>
                <View style={styles.totalsRow}>
                  <Text style={styles.totalsLabel}>Taxes (GST):</Text>
                  <Text style={styles.totalsVal}>
                    {currencyCode} {editTax.toFixed(2)}
                  </Text>
                </View>
                <View style={[styles.totalsRow, styles.totalsRowGrand]}>
                  <Text style={styles.grandLabel}>Total Bill Amount:</Text>
                  <Text style={styles.grandVal}>
                    {currencyCode} {editTotal.toFixed(2)}
                  </Text>
                </View>
                {billState !== 'draft' && (
                  <View style={styles.totalsRow}>
                    <Text style={styles.residualLabel}>Amount Due (Residual):</Text>
                    <Text
                      style={[
                        styles.residualVal,
                        residualAmt > 0 ? styles.residualDue : styles.residualZero,
                      ]}>
                      {currencyCode} {residualAmt.toFixed(2)}
                    </Text>
                  </View>
                )}
              </View>
            </View>
          </View>
        )}

        {/* ============================================================== */}
        {/* TAB 2: OTHER INFO (Operation Type & Partner Account ONLY)       */}
        {/* ============================================================== */}
        {activeTab === 'other_info' && (
          <View style={styles.tabContent}>
            {/* 1. Accounting Operation Card */}
            <View style={[styles.card, shadows.sm]}>
              <Text style={styles.cardHeaderTitle}>ACCOUNTING & OPERATION INFORMATION</Text>
              
              {/* Account Operation Type: Warehouse Code/Name: Receipts */}
              <View style={styles.otherInfoRow}>
                <View style={styles.otherInfoLeft}>
                  <Text style={styles.otherInfoLabel}>Operation Type</Text>
                  <Text style={styles.otherInfoSub}>Warehouse procurement receipt operation</Text>
                </View>
                <View style={styles.opTypeBadge}>
                  <Text style={styles.opTypeBadgeText}>{operationTypeDisplay}</Text>
                </View>
              </View>

              <View style={styles.cardDivider} />

              {/* Partner Account (Used for this invoice) - ONLY 1 Account Shown! */}
              <View style={[styles.otherInfoBox, styles.partnerAccountHighlight]}>
                <View style={styles.otherInfoRowNoMargin}>
                  <Text style={styles.partnerAccountTitle}>
                    Partner Account (Used for this Invoice)
                  </Text>
                  <View style={styles.payableBadge}>
                    <Text style={styles.payableBadgeText}>Payable Liability</Text>
                  </View>
                </View>
                <Text style={styles.partnerAccountCodeName}>{partnerAccountName}</Text>
                <Text style={styles.partnerAccountDesc}>
                  Account representing the outstanding credit liability owed to{' '}
                  <Text style={{ fontWeight: '700' }}>
                    {editForm.vendorName || bill?.vendorName || bill?.vendor?.name || 'this vendor'}
                  </Text>{' '}
                  for this invoice.
                </Text>
              </View>

              <View style={styles.cardDivider} />

              {/* Journal */}
              <View style={styles.otherInfoRow}>
                <View style={styles.otherInfoLeft}>
                  <Text style={styles.otherInfoLabel}>Accounting Journal</Text>
                  <Text style={styles.otherInfoValBold}>{journalName}</Text>
                  <Text style={styles.otherInfoSub}>Purchase Journal for recording vendor liabilities</Text>
                </View>
                <View style={styles.journalBadge}>
                  <Text style={styles.journalBadgeText}>Purchase</Text>
                </View>
              </View>

              {/* Journal Entry # if posted */}
              {Boolean(bill?.accountMove?.name || bill?.accountMoveId) && (
                <>
                  <View style={styles.cardDivider} />
                  <TouchableOpacity
                    style={styles.otherInfoRow}
                    activeOpacity={0.7}
                    onPress={() =>
                      navigation.navigate(navigationScreen.VOUCHER, {
                        bill,
                        moveId: bill?.accountMoveId,
                        move: bill?.accountMove,
                      })
                    }>
                    <View style={styles.otherInfoLeft}>
                      <Text style={styles.otherInfoLabel}>General Ledger Entry (Voucher)</Text>
                      <Text style={[styles.otherInfoValBold, { color: colors.primary }]}>
                        📑 {bill?.accountMove?.name || 'Posted Accounting Voucher'}
                      </Text>
                      <Text style={styles.otherInfoSub}>Tap to view accounting voucher</Text>
                    </View>
                    <View style={styles.postedBadge}>
                      <Text style={styles.postedBadgeText}>View Voucher →</Text>
                    </View>
                  </TouchableOpacity>
                </>
              )}
            </View>

            {/* 2. Additional Procurement Details */}
            <View style={[styles.card, shadows.sm, { marginTop: spacing.md }]}>
              <Text style={styles.cardHeaderTitle}>ADDITIONAL PROCUREMENT DETAILS</Text>

              {Boolean(bill?.invoiceNumber || editForm.invoiceNumber) && (
                <View style={styles.procureRow}>
                  <Text style={styles.procureLabel}>Invoice Number</Text>
                  <Text style={[styles.procureVal, { fontWeight: '700', color: colors.primary }]}>
                    {bill?.invoiceNumber || editForm.invoiceNumber}
                  </Text>
                </View>
              )}

              {Boolean(bill?.receiptDate || editForm.receiptDate) && (
                <View style={styles.procureRow}>
                  <Text style={styles.procureLabel}>Receipt Date</Text>
                  <Text style={styles.procureVal}>
                    {formatDate(bill?.receiptDate || editForm.receiptDate)}
                  </Text>
                </View>
              )}

              {Boolean(bill?.deliverTo || editForm.deliverTo) && (
                <View style={styles.procureRow}>
                  <Text style={styles.procureLabel}>Deliver To</Text>
                  <Text style={[styles.procureVal, { fontWeight: '700' }]}>
                    📦 {bill?.deliverTo || editForm.deliverTo}
                  </Text>
                </View>
              )}

              {Boolean(bill?.deliveryAddress || editForm.deliveryAddress) && (
                <View style={styles.procureRow}>
                  <Text style={styles.procureLabel}>Delivery Address</Text>
                  <Text style={styles.procureVal}>
                    {bill?.deliveryAddress || editForm.deliveryAddress}
                  </Text>
                </View>
              )}

              {Boolean(bill?.invoiceDate || editForm.billDate) && (
                <View style={styles.procureRow}>
                  <Text style={styles.procureLabel}>Bill Date</Text>
                  <Text style={styles.procureVal}>{formatDate(bill?.invoiceDate || editForm.billDate)}</Text>
                </View>
              )}

              {Boolean(bill?.dueDate || editForm.dueDate) && (
                <View style={styles.procureRow}>
                  <Text style={styles.procureLabel}>Due Date</Text>
                  <Text style={styles.procureVal}>{formatDate(bill?.dueDate || editForm.dueDate)}</Text>
                </View>
              )}

              {Boolean(bill?.sourceDocument || editForm.sourceDocument) && (
                <View style={styles.procureRow}>
                  <Text style={styles.procureLabel}>Source Document</Text>
                  <Text style={styles.procureVal}>{bill?.sourceDocument || editForm.sourceDocument}</Text>
                </View>
              )}

              {Boolean(bill?.vendor?.paymentTerm?.name) && (
                <View style={styles.procureRow}>
                  <Text style={styles.procureLabel}>Payment Terms</Text>
                  <Text style={styles.procureVal}>{bill.vendor.paymentTerm.name}</Text>
                </View>
              )}
            </View>
          </View>
        )}
      </View>
      </ScrollView>

      {/* REGISTER PAYMENT MODAL */}
      <Modal
        visible={paymentModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPaymentModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalBox, shadows.md]}>
            <Text style={styles.modalTitle}>Register Vendor Payment</Text>
            <Text style={styles.modalSub}>
              Bill #{bill?.billNumber || 'Draft'} • Total Due: ₹{residualAmt.toFixed(2)}
            </Text>

            {/* Select Journal (Bank or Cash) */}
            <Text style={styles.modalFieldLabel}>Payment Journal *</Text>
            <View style={styles.journalPickerRow}>
              {journals.map(j => {
                const isSel = selectedJournal?.id === j.id;
                return (
                  <TouchableOpacity
                    key={j.id}
                    style={[styles.journalPill, isSel && styles.journalPillActive]}
                    onPress={() => setSelectedJournal(j)}>
                    <Text style={[styles.journalPillText, isSel && styles.journalPillTextActive]}>
                      {j.code} · {j.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Amount */}
            <Text style={styles.modalFieldLabel}>Payment Amount (₹) *</Text>
            <TextInput
              style={styles.modalInput}
              keyboardType="numeric"
              value={paymentAmount}
              onChangeText={setPaymentAmount}
            />

            {/* Reference */}
            <Text style={styles.modalFieldLabel}>Payment Reference / Memo</Text>
            <TextInput
              style={styles.modalInput}
              value={paymentReference}
              onChangeText={setPaymentReference}
              placeholder="Cheque # or UTR number"
            />

            {/* Modal Buttons */}
            <View style={styles.modalActionRow}>
              <TouchableOpacity
                style={styles.modalBtnCancel}
                onPress={() => setPaymentModalOpen(false)}>
                <Text style={styles.modalBtnCancelText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalBtnConfirm}
                disabled={actionLoading}
                onPress={handleConfirmPayment}>
                <Text style={styles.modalBtnConfirmText}>
                  {actionLoading ? 'Processing...' : 'Confirm & Reconcile ✓'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* CANCEL INVOICE WIZARD */}
      <CancelReasonModal
        visible={cancelModalOpen}
        title={isDebitNote ? 'Cancel Debit Note' : 'Cancel Invoice'}
        confirmLabel={isDebitNote ? 'Cancel Debit Note' : 'Cancel Invoice'}
        subtitle={`${bill?.billNumber || 'Draft'} · ${bill?.vendorName || bill?.vendor?.name || 'Vendor'} · ₹${Number(bill?.amountTotal || 0).toFixed(2)}`}
        warning={
          billState === 'draft'
            ? null
            : isDebitNote
            ? 'Its journal entry will be cancelled and the amount added back to the original bill.'
            : 'Its journal entry will be cancelled and removed from the vendor ledger.'
        }
        loading={cancelling}
        onClose={() => setCancelModalOpen(false)}
        onConfirm={handleConfirmCancel}
      />

      {/* ADD DEBIT NOTE WIZARD */}
      <CreditNoteWizard
        kind="debit"
        visible={debitModalOpen}
        invoice={bill}
        onClose={() => setDebitModalOpen(false)}
        onCreated={handleDebitNoteCreated}
      />

      {/* RELATION PICKER MODAL (Vendor / Warehouse) */}
      <PickerModal
        visible={pickerModal.visible}
        title={pickerModal.title}
        relation={pickerModal.relation}
        options={pickerModal.options}
        params={pickerModal.params}
        selectedValue={pickerModal.selectedValue}
        hideClear={pickerModal.hideClear}
        onClose={() => setPickerModal(p => ({ ...p, visible: false }))}
        onSelect={handleSelectPicker}
      />

      {/* DATE PICKER MODAL */}
      <DateTimePickerModal
        isVisible={isDatePickerVisible}
        mode="date"
        date={parseSafeDate(editForm[activeDateField])}
        onConfirm={handleConfirmDate}
        onCancel={() => setDatePickerVisibility(false)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  loadingText: {
    marginTop: spacing.md,
    ...typography.bodyBold,
    color: colors.textMuted,
  },
  headerCard: {
    backgroundColor: colors.surface,
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.xs,
  },
  billNumber: {
    ...typography.h2,
    color: colors.text,
    fontWeight: '800',
  },
  vendorPickerTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    marginTop: 4,
  },
  vendorPickerText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1D4ED8',
    flex: 1,
  },
  editPencil: {
    fontSize: 12,
    marginLeft: 4,
  },
  actionsBar: {
    marginTop: 8,
    marginBottom: 4,
  },
  draftActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  btnSave: {
    flex: 1,
    backgroundColor: '#16A34A',
    paddingVertical: 9,
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  btnSaveText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  btnValidate: {
    flex: 1,
    backgroundColor: colors.primary,
    paddingVertical: 9,
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  btnValidateText: {
    color: colors.textInverted,
    fontSize: 13,
    fontWeight: '700',
  },
  validatedActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  btnPayment: {
    flex: 1,
    backgroundColor: colors.secondary,
    paddingVertical: 10,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPaymentText: {
    color: colors.textInverted,
    fontSize: 13,
    fontWeight: '700',
  },
  btnVoucher: {
    flex: 1,
    backgroundColor: '#0284C7',
    paddingVertical: 10,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnVoucherText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  btnVoucherPaid: {
    backgroundColor: '#0284C7',
    paddingVertical: 10,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  btnVoucherPaidText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  paidBadgeBanner: {
    backgroundColor: '#DCFCE7',
    paddingVertical: 8,
    borderRadius: radius.sm,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  paidBadgeBannerText: {
    color: '#15803D',
    fontSize: 12,
    fontWeight: '700',
  },
  editHeaderFields: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginTop: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
  },
  editRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  editFieldCol: {
    flex: 1,
  },
  editFieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    marginBottom: 3,
  },
  editDateField: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
    paddingHorizontal: 8,
    paddingVertical: 7,
  },
  editDateFieldText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text,
  },
  editInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 12,
    color: colors.text,
  },
  headerAddressBox: {
    marginTop: spacing.sm,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.xs,
    padding: 8,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
  },
  headerAddressLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  headerAddressText: {
    fontSize: 11,
    color: colors.text,
    marginTop: 2,
    lineHeight: 15,
  },
  tabBarContainer: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tabBarScroll: {
    flexDirection: 'row',
  },
  tabItem: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabItemActive: {
    borderBottomColor: colors.primary,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  tabTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  pageScroll: {
    flex: 1,
  },
  pageScrollContent: {
    flexGrow: 1,
    paddingBottom: spacing.xxl,
  },
  scrollContent: {
    padding: spacing.md,
  },
  tabContent: {
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardHeaderTitle: {
    ...typography.tiny,
    color: colors.textMuted,
    letterSpacing: 0.8,
    marginBottom: spacing.xs,
  },
  tableTitleRow: {
    marginBottom: spacing.sm,
  },
  tableTitleSub: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 1,
  },
  editLineCard: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  editLineHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  editLineIndex: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  btnRemoveLine: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  btnRemoveLineText: {
    fontSize: 11,
    color: '#DC2626',
    fontWeight: '600',
  },
  editLabelSmall: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textMuted,
    marginBottom: 2,
  },
  editInputLine: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
    paddingHorizontal: 8,
    paddingVertical: 5,
    fontSize: 12,
    color: colors.text,
  },
  editLineNumbersRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: 6,
  },
  editNumberCol: {
    flex: 1,
  },
  editSubtotalBox: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: radius.xs,
    paddingHorizontal: 6,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editSubtotalText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  btnAddLine: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderStyle: 'dashed',
    borderRadius: radius.sm,
    paddingVertical: 10,
    alignItems: 'center',
    marginVertical: spacing.xs,
  },
  btnAddLineText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#16A34A',
  },
  emptyLinesBox: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  emptyLinesText: {
    fontSize: 12,
    color: colors.textMuted,
  },
  totalsSection: {
    marginTop: spacing.sm,
    gap: 4,
  },
  totalsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalsLabel: {
    fontSize: 12,
    color: colors.textMuted,
  },
  totalsVal: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text,
  },
  totalsRowGrand: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 6,
    marginTop: 4,
  },
  grandLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
  },
  grandVal: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.primary,
  },
  residualLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  residualVal: {
    fontSize: 14,
    fontWeight: '800',
  },
  residualDue: {
    color: colors.danger,
  },
  residualZero: {
    color: colors.secondary,
  },
  otherInfoRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    gap: spacing.sm,
  },
  otherInfoRowNoMargin: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
    gap: 6,
  },
  otherInfoLeft: {
    flex: 1,
    minWidth: 140,
  },
  otherInfoLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  otherInfoValBold: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
    marginTop: 2,
  },
  otherInfoSub: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 1,
  },
  cardDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 4,
  },
  otherInfoBox: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginVertical: 4,
  },
  partnerAccountHighlight: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  partnerAccountTitle: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  partnerAccountCodeName: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '800',
    color: '#1E40AF',
    marginVertical: 2,
  },
  partnerAccountDesc: {
    fontSize: 11,
    color: '#3B82F6',
    lineHeight: 15,
  },
  opTypeBadge: {
    flexShrink: 1,
    maxWidth: '100%',
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: '#D8B4FE',
  },
  opTypeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#7E22CE',
  },
  payableBadge: {
    flexShrink: 1,
    maxWidth: '100%',
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: '#93C5FD',
  },
  payableBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1E40AF',
  },
  journalBadge: {
    flexShrink: 1,
    maxWidth: '100%',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  journalBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
  },
  postedBadge: {
    flexShrink: 1,
    maxWidth: '100%',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.xs,
  },
  postedBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#15803D',
  },
  procureRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  procureLabel: {
    flexShrink: 0,
    maxWidth: '45%',
    fontSize: 12,
    color: colors.textMuted,
  },
  procureVal: {
    flex: 1,
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'right',
  },
  journalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.sm,
  },
  journalSubTitle: {
    fontSize: 12,
    color: colors.text,
    fontWeight: '600',
  },
  balancedPill: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  balancedPillText: {
    color: '#15803D',
    fontSize: 11,
    fontWeight: '700',
  },
  emptyJournalBox: {
    alignItems: 'center',
    padding: spacing.lg,
  },
  emptyJournalEmoji: {
    fontSize: 32,
    marginBottom: 6,
  },
  emptyJournalText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  emptyJournalSub: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSubtle,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: radius.xs,
  },
  thCell: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  accNameText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text,
  },
  reconciledTag: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.secondary,
    marginTop: 2,
  },
  drCrText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text,
  },
  tableFooter: {
    flexDirection: 'row',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderTopWidth: 2,
    borderTopColor: colors.ink,
    marginTop: 4,
  },
  tfCell: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.text,
  },
  ledgerSummaryCard: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.sm,
    padding: spacing.sm,
    alignItems: 'center',
    justifyContent: 'space-around',
    marginVertical: spacing.sm,
  },
  ledgerSummaryItem: {
    alignItems: 'center',
    flex: 1,
  },
  ledgerSummaryLabel: {
    fontSize: 11,
    color: colors.textMuted,
  },
  ledgerSummaryVal: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
    marginTop: 2,
  },
  ledgerSummaryDivider: {
    width: 1,
    height: 24,
    backgroundColor: colors.border,
  },
  ledgerItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  ledgerEntryName: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  ledgerDate: {
    fontSize: 11,
    color: colors.textMuted,
  },
  ledgerDrCr: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.text,
  },
  dnBox: {
    backgroundColor: '#FFF8EE',
    borderWidth: 1,
    borderColor: '#FBE0B8',
    borderRadius: radius.md,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  dnReadOnly: { backgroundColor: colors.surfaceSubtle, justifyContent: 'center' },
  dnReadOnlyText: { fontSize: 13, color: colors.text, fontWeight: '600' },
  dnRequired: { color: colors.danger, fontWeight: '900' },
  dnTypeRow: { flexDirection: 'row', gap: spacing.sm },
  dnTypeChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  dnTypeChipOn: { borderColor: '#EA8A00', backgroundColor: '#EA8A00' },
  dnTypeChipOff: { opacity: 0.45 },
  dnTypeText: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  dnTypeTextOn: { color: '#FFFFFF' },
  dnHint: { fontSize: 11, color: colors.textMuted, marginTop: 6, marginBottom: spacing.sm },
  secondaryActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  btnOutline: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1.5,
  },
  btnOutlineDanger: { borderColor: '#F5B5AE', backgroundColor: colors.dangerSoft },
  btnOutlineDebit: { borderColor: '#FCD9A8', backgroundColor: '#FFF7EC' },
  btnOutlineIcon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  btnOutlineIconDanger: { backgroundColor: colors.danger },
  btnOutlineIconDebit: { backgroundColor: '#EA8A00' },
  btnOutlineIconText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  btnOutlineTextDanger: { color: colors.danger, fontSize: 13, fontWeight: '800' },
  btnOutlineTextDebit: { color: '#B45F00', fontSize: 13, fontWeight: '800' },
  debitInfoBanner: {
    marginBottom: spacing.xs,
    backgroundColor: '#FFF7EC',
    borderRadius: radius.sm,
    paddingVertical: 7,
    paddingHorizontal: spacing.sm + 2,
  },
  debitInfoText: { color: '#9A4F00', fontSize: 12, fontWeight: '700' },
  btnResetDraft: {
    marginTop: spacing.sm,
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  btnResetDraftText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  cancelledBanner: {
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: radius.sm,
    paddingVertical: 8,
    paddingHorizontal: spacing.sm + 2,
    gap: 2,
  },
  cancelledBannerTitle: {
    color: colors.danger,
    fontSize: 13,
    fontWeight: '800',
  },
  cancelledBannerText: {
    color: colors.text,
    fontSize: 12,
  },
  cancelledBannerLabel: {
    fontWeight: '700',
  },
  cancelledBannerMeta: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modalBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
    width: '100%',
    maxWidth: 420,
  },
  modalTitle: {
    ...typography.h3,
    color: colors.text,
    fontWeight: '800',
  },
  modalSub: {
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: spacing.md,
  },
  modalFieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 4,
    marginTop: spacing.sm,
  },
  journalPickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: spacing.xs,
  },
  journalPill: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.xs,
  },
  journalPillActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  journalPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  journalPillTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  modalInput: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 8,
    fontSize: 13,
    color: colors.text,
  },
  modalActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  modalBtnCancel: {
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.sm,
  },
  modalBtnCancelText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  modalBtnConfirm: {
    backgroundColor: colors.secondary,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.sm,
  },
  modalBtnConfirmText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textInverted,
  },
});
