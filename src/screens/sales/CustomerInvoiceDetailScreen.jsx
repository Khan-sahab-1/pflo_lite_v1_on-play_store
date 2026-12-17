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
import DateTimePickerModal from 'react-native-modal-datetime-picker';
import { customerInvoicesApi } from '../../api/sales';
import { createCrudApi } from '../../api/crud';
import { productTaxesApi } from '../../api/products';
import { accountingApi } from '../../api/purchase';
import { navigationScreen } from '../../navigation/navigationScreen/navigationScreen';
import { colors, radius, spacing, shadows, typography } from '../../theme/theme';
import { formatDate } from '../../utils/dateUtils';
import { getErrorMessage } from '../../api/client';
import CancelReasonModal from '../../components/CancelReasonModal';
import CreditNoteWizard from '../../components/CreditNoteWizard';
import InvoiceGstPanel from '../../components/InvoiceGstPanel';
import {
  lineTaxLabel,
  lineTaxPayload,
  lineTaxState,
  lineTaxesFromServer,
  previewLineTax,
  toggleLineTax,
} from '../../utils/lineTaxes';

const paymentTermsApi = createCrudApi('/payment-terms');
const warehousesApi = createCrudApi('/warehouses');

// Same maths as the server: subtotal = qty × price − discount, tax = subtotal × rate.
function computeLineAmounts(l) {
  const qty = parseFloat(l.quantity) || 0;
  const price = parseFloat(l.unitPrice) || 0;
  const disc = parseFloat(l.discount) || 0;
  const subtotal = qty * price * (1 - disc / 100);
  // Server values once saved (exact for group / fixed / price-included taxes); preview while editing.
  const taxAmount = l.dirty || l.serverTax === undefined ? previewLineTax(l, subtotal, qty) : l.serverTax;
  return {
    subtotal: Math.round(subtotal * 100) / 100,
    taxAmount: Math.round(taxAmount * 100) / 100,
  };
}

function mapInvoiceLine(l, index) {
  const line = {
    id: l.id || 'line-' + index,
    productId: l.productId || l.product?.id,
    product: l.product || null,
    onHandQuantity: l.product?.onHandQuantity ?? l.onHandQuantity,
    salesOrderLineId: l.salesOrderLineId || null,
    isDownPayment: Boolean(l.isDownPayment),
    description: l.description || l.product?.name || 'Product Item',
    quantity: Number(l.quantity ?? 1),
    unitPrice: Number(l.unitPrice || 0),
    discount: Number(l.discount || 0),
    hsnCode: l.hsnCode || null,
    ...lineTaxesFromServer(l),
    serverTax: l.taxAmount !== undefined ? Number(l.taxAmount) : undefined,
  };
  return { ...line, ...computeLineAmounts(line) };
}

const CURRENCIES = [
  { value: 'INR', label: 'INR (₹) - Indian Rupee' },
  { value: 'USD', label: 'USD ($) - US Dollar' },
  { value: 'EUR', label: 'EUR (€) - Euro' },
  { value: 'GBP', label: 'GBP (£) - British Pound' },
];

/** Same as the server's formatCustomerAddress (street, city, state, zip, country). */
function formatCustomerAddress(c) {
  if (!c) return '';
  return [c.street, c.street2, c.city, c.state, c.zip, c.country].filter(Boolean).join(', ');
}

/**
 * Due date under a payment term (Odoo invoice_date_due), same rule as the
 * server: the last installment, each `daysDue` days after the invoice date
 * (or after the end of that month when `endOfMonth` is set).
 */
function computeDueDate(term, invoiceDate) {
  // Calendar days in UTC, like the server ("YYYY-MM-DD" is read as UTC midnight).
  const inv = parseSafeDate(invoiceDate);
  const y = inv.getUTCFullYear();
  const m = inv.getUTCMonth();
  const d = inv.getUTCDate();
  let latest = Date.UTC(y, m, d);
  for (const line of term?.lines || []) {
    const days = Number(line.daysDue || 0);
    const due = line.endOfMonth ? Date.UTC(y, m + 1, days) : Date.UTC(y, m, d + days);
    if (due > latest) latest = due;
  }
  return new Date(latest).toISOString().slice(0, 10);
}

/** Customer / journal / payment term / currency fields of the form, from an invoice. */
function headerFieldsFromInvoice(b) {
  const address = b?.customerAddress && b.customerAddress !== 'No address provided' ? b.customerAddress : '';
  return {
    customerAddress: address || formatCustomerAddress(b?.customer),
    journalId: b?.journalId || b?.journal?.id || null,
    journalName: b?.journal ? `${b.journal.name}${b.journal.code ? ` (${b.journal.code})` : ''}` : '',
    paymentTermId: b?.paymentTermId || b?.paymentTerm?.id || null,
    paymentTermName: b?.paymentTerm?.name || '',
    paymentTerm: b?.paymentTerm || null,
    currency: b?.currency || 'INR',
    // Credit note (Odoo crm_extension) - code by jamshed ali: default to product_wise (value_wise commented out for now)
    creditNoteType: 'product_wise',
    customerDebitNoteRefNo: b?.customerDebitNoteRefNo || '',
    customerDebitDate: b?.customerDebitDate ? String(b.customerDebitDate).slice(0, 10) : '',
    // GST: LUT / export without payment of tax
    lutApplied: Boolean(b?.lutApplied),
  };
}

function parseSafeDate(d) {
  if (!d) return new Date();
  const parsed = new Date(d);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

function formatWarehouseDeliverTo(wh) {
  if (!wh) return '';
  const code = wh.code ? ` (${wh.code}: Outgoing)` : ': Outgoing';
  return `${wh.name || 'Warehouse'}${code}`;
}

function formatWarehouseAddress(wh) {
  if (!wh) return '';
  const parts = [wh.address, wh.city, wh.country].filter(Boolean);
  return parts.join(', ') || '';
}

export default function CustomerInvoiceDetailScreen({ route, navigation }) {
  const initialInvoice = route?.params?.invoice || route?.params?.bill;
  const invoiceId = route?.params?.invoiceId || route?.params?.billId || initialInvoice?.id;
  const isCreateMode = Boolean(route?.params?.isNew) || (!invoiceId && !initialInvoice);
  // code start by jamshed ali - direct Credit Note creation flag from route params
  const isNewCreditNote = Boolean(route?.params?.isCreditNote || route?.params?.moveType === 'out_refund');
  // code end by jamshed ali

  const [bill, setBill] = useState(initialInvoice || null);
  const [loading, setLoading] = useState(!initialInvoice && !isCreateMode);
  const [activeTab, setActiveTab] = useState('lines'); // 'lines' | 'other_info'
  const [actionLoading, setActionLoading] = useState(false);

  // Form State (Structured form card UI matching Vendor Bill)
  const [editForm, setEditForm] = useState(() => {
    if (!initialInvoice) {
      return {
        invoiceNumber: '',
        deliverTo: '',
        deliveryAddress: '',
        receiptDate: new Date().toISOString().slice(0, 10),
        billDate: new Date().toISOString().slice(0, 10),
        dueDate: '',
        sourceDocument: '',
        notes: '',
        customerId: null,
        customerName: '',
        warehouseId: null,
        warehouseName: '',
        ...headerFieldsFromInvoice(null),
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
                discount: 0,
                ...lineTaxState([]),
                dirty: true,
                taxAmount: 0,
                subtotal: 0,
                isDownPayment: false,
              },
            ]
          : [],
      };
    }
    const defaultDeliverTo = initialInvoice.deliveryAddress || initialInvoice.deliverTo || formatWarehouseDeliverTo(initialInvoice.warehouse);
    const defaultDeliveryAddress = initialInvoice.deliveryAddress || formatWarehouseAddress(initialInvoice.warehouse);
    return {
      invoiceNumber: initialInvoice.invoiceNumber || '',
      deliverTo: defaultDeliverTo,
      deliveryAddress: defaultDeliveryAddress,
      receiptDate: initialInvoice.invoiceDate
        ? String(initialInvoice.invoiceDate).slice(0, 10)
        : (initialInvoice.createdAt ? String(initialInvoice.createdAt).slice(0, 10) : new Date().toISOString().slice(0, 10)),
      billDate: initialInvoice.invoiceDate
        ? String(initialInvoice.invoiceDate).slice(0, 10)
        : new Date().toISOString().slice(0, 10),
      dueDate: initialInvoice.dueDate ? String(initialInvoice.dueDate).slice(0, 10) : '',
      sourceDocument: initialInvoice.sourceDocument || '',
      notes: initialInvoice.notes || '',
      customerId: initialInvoice.customerId || initialInvoice.customer?.id,
      customerName: initialInvoice.customerName || initialInvoice.customer?.name || '',
      warehouseId: initialInvoice.warehouseId || initialInvoice.warehouse?.id,
      warehouseName: initialInvoice.warehouse?.name || '',
      ...headerFieldsFromInvoice(initialInvoice),
      lines: (initialInvoice.lines || []).map(mapInvoiceLine),
    };
  });

  const populateFormFromInvoice = useCallback((b) => {
    if (!b) return;
    const defaultDeliverTo = b.deliveryAddress || b.deliverTo || formatWarehouseDeliverTo(b.warehouse);
    const defaultDeliveryAddress = b.deliveryAddress || formatWarehouseAddress(b.warehouse);
    setEditForm({
      invoiceNumber: b.invoiceNumber || '',
      deliverTo: defaultDeliverTo,
      deliveryAddress: defaultDeliveryAddress,
      receiptDate: b.invoiceDate
        ? String(b.invoiceDate).slice(0, 10)
        : (b.createdAt ? String(b.createdAt).slice(0, 10) : new Date().toISOString().slice(0, 10)),
      billDate: b.invoiceDate
        ? String(b.invoiceDate).slice(0, 10)
        : new Date().toISOString().slice(0, 10),
      dueDate: b.dueDate ? String(b.dueDate).slice(0, 10) : '',
      sourceDocument: b.sourceDocument || '',
      notes: b.notes || '',
      customerId: b.customerId || b.customer?.id,
      customerName: b.customerName || b.customer?.name || '',
      warehouseId: b.warehouseId || b.warehouse?.id,
      warehouseName: b.warehouse?.name || '',
      ...headerFieldsFromInvoice(b),
      lines: (b.lines || []).map(mapInvoiceLine),
    });
  }, []);

  // Date Picker State
  const [isDatePickerVisible, setDatePickerVisibility] = useState(false);
  const [activeDateField, setActiveDateField] = useState('billDate');

  // Generic Picker Modal (Customer / Warehouse)
  const [pickerModal, setPickerModal] = useState({
    visible: false,
    title: '',
    relation: null,
    field: null,
    params: undefined,
    options: undefined,
    selectedValue: undefined,
    hideClear: false,
  });

  // Payment Modal State
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentReference, setPaymentReference] = useState('UTR-' + Date.now().toString().slice(-6));
  const [journals, setJournals] = useState([]);
  const [selectedJournal, setSelectedJournal] = useState(null);

  // Cancel Invoice + Add Credit Note wizards (Odoo style)
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [creditModalOpen, setCreditModalOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const fetchInvoice = useCallback(async () => {
    if (!invoiceId) return;
    try {
      const res = await customerInvoicesApi.getById(invoiceId);
      if (res) {
        setBill(res);
        populateFormFromInvoice(res);
        setPaymentAmount(String(res.residualAmount ?? res.amountTotal ?? 0));
      }
    } catch {
      // keep fallback
    } finally {
      setLoading(false);
    }
  }, [invoiceId, populateFormFromInvoice]);

  useEffect(() => {
    fetchInvoice();
  }, [fetchInvoice]);

  // Load Journals (payment modal + default Sales journal) and default Warehouse
  useEffect(() => {
    accountingApi
      .getJournals({ limit: 100 })
      .then(res => {
        const items = res?.items || res?.data || [];
        const bankCash = items.filter(j => j.type === 'bank' || j.type === 'cash');
        setJournals(bankCash.length > 0 ? bankCash : items);
        if (bankCash.length > 0) {
          setSelectedJournal(bankCash[0]);
        }
        const defaultSaleJournal =
          items.find(j => j.type === 'sale' && j.code === 'INV') ||
          items.find(j => j.type === 'sale');
        if (defaultSaleJournal) {
          setEditForm(prev =>
            prev.journalId
              ? prev
              : {
                  ...prev,
                  journalId: defaultSaleJournal.id,
                  journalName: defaultSaleJournal.code
                    ? `${defaultSaleJournal.name} (${defaultSaleJournal.code})`
                    : defaultSaleJournal.name,
                },
          );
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

  // Line editing handlers: subtotal and tax are recalculated on every change
  // (the server recalculates them again when saving).
  const handleUpdateLine = (index, key, val) => {
    setEditForm(prev => {
      const nextLines = [...prev.lines];
      const target = { ...nextLines[index], [key]: val, dirty: true };
      if (key === 'quantity' || key === 'unitPrice' || key === 'discount') {
        Object.assign(target, computeLineAmounts(target));
      }
      nextLines[index] = target;
      return { ...prev, lines: nextLines };
    });
  };

  // Payload for PATCH /customer-invoices/:id. Line ids keep each line linked to
  // its sales order line, so the SO's invoiced quantities stay correct.
  const buildSavePayload = () => ({
    customerId: editForm.customerId,
    customerName: editForm.customerName,
    customerAddress: editForm.customerAddress?.trim() || undefined,
    journalId: editForm.journalId || undefined,
    currency: editForm.currency || undefined,
    paymentTermId: editForm.paymentTermId || null, // null = no payment terms
    deliveryAddress: editForm.deliveryAddress?.trim() || undefined,
    warehouseId: editForm.warehouseId || undefined,
    invoiceDate: editForm.billDate ? new Date(editForm.billDate).toISOString() : undefined,
    dueDate: editForm.dueDate ? new Date(editForm.dueDate).toISOString() : undefined,
    sourceDocument: editForm.sourceDocument,
    notes: editForm.notes,
    // Credit note fields (ignored by the server on invoices)
    ...(isCreditNote && !bill?.id ? { moveType: 'out_refund' } : {}),
    creditNoteType: isCreditNote ? (editForm.creditNoteType || 'product_wise') : null,
    customerDebitNoteRefNo: editForm.customerDebitNoteRefNo || '',
    customerDebitDate: editForm.customerDebitDate || null,
    lutApplied: Boolean(editForm.lutApplied),
    lines: editForm.lines.map(l => ({
      id: String(l.id).startsWith('temp-') ? undefined : l.id,
      productId: l.productId || undefined,
      description: l.description,
      quantity: Number(l.quantity),
      unitPrice: Number(l.unitPrice || 0),
      discount: Number(l.discount || 0),
      ...lineTaxPayload(l),
    })),
  });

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
          discount: 0,
          ...lineTaxState([]),
          dirty: true,
          taxAmount: 0,
          subtotal: 0,
          isDownPayment: false,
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

  const refreshLinesTaxesFor = (customerId, billDate, linesSnapshot) => {
    // code start by jamshed ali - refresh HSN + state taxes on customer or billDate change
    (linesSnapshot || []).forEach((l, idx) => {
      if (!l.productId || l.isDownPayment) return;
      productTaxesApi
        .get(l.productId, billDate, customerId)
        .then(taxRes => {
          if (!taxRes || !Array.isArray(taxRes.saleTaxes)) return;
          const resolvedHsnCode =
            typeof taxRes.hsnCode === 'object' ? taxRes.hsnCode?.code || null : taxRes.hsnCode || null;
          setEditForm(prev => {
            if (prev.customerId !== customerId || prev.billDate !== billDate) return prev;
            return {
              ...prev,
              lines: prev.lines.map((line, i) => {
                if (i !== idx || line.productId !== l.productId) return line;
                const next = {
                  ...line,
                  hsnCode: resolvedHsnCode || line.hsnCode,
                  ...lineTaxState(taxRes.saleTaxes),
                  dirty: true,
                };
                return { ...next, ...computeLineAmounts(next) };
              }),
            };
          });
        })
        .catch(() => {});
    });
    // code end by jamshed ali
  };

  const handleConfirmDate = date => {
    const formatted = date.toISOString().split('T')[0];
    const customerIdSnapshot = editForm.customerId;
    const linesSnapshot = editForm.lines || [];
    setEditForm(prev => {
      const next = { ...prev, [activeDateField]: formatted };
      // Odoo: with payment terms the due date follows the invoice date.
      if (activeDateField === 'billDate' && prev.paymentTerm) {
        next.dueDate = computeDueDate(prev.paymentTerm, formatted);
      }
      return next;
    });
    if (activeDateField === 'billDate') {
      refreshLinesTaxesFor(customerIdSnapshot, formatted, linesSnapshot);
    }
    setDatePickerVisibility(false);
  };

  // Generic Picker Select. PickerModal sends { value, label, record } (value null = Clear).
  const handleSelectPicker = item => {
    const rec = item?.record || {};
    const id = item?.value ?? rec.id ?? null;
    const name = rec.name || item?.label || '';
    const field = pickerModal.field;
    const lineIndex = pickerModal.lineIndex;
    setPickerModal(p => ({ ...p, visible: false }));
    if (!id && field !== 'paymentTerm' && field !== 'lineProduct') return;

    if (field === 'lineProduct') {
      if (!id) {
        setEditForm(prev => ({
          ...prev,
          lines: prev.lines.map((l, i) =>
            i === lineIndex
              ? { ...l, productId: null, product: null, hsnCode: null, dirty: true }
              : l,
          ),
        }));
        return;
      }
      const defaultPrice = Number(rec.salesPrice ?? rec.listPrice ?? rec.standardPrice ?? 0);
      const fallbackTaxes = Array.isArray(rec.salesTaxes) ? rec.salesTaxes : [];
      setEditForm(prev => ({
        ...prev,
        lines: prev.lines.map((l, i) => {
          if (i !== lineIndex) return l;
          const next = {
            ...l,
            productId: id,
            product: rec,
            hsnCode: rec.hsnCode || null,
            description: name || l.description,
            unitPrice: defaultPrice,
            ...lineTaxState(fallbackTaxes),
            dirty: true,
          };
          return { ...next, ...computeLineAmounts(next) };
        }),
      }));
      productTaxesApi
        .get(id, editForm.billDate || undefined, editForm.customerId || undefined)
        .then(taxRes => {
          if (!taxRes) return;
          if (taxRes.saleNote) Alert.alert('GST', taxRes.saleNote);
          const resolvedTaxes = Array.isArray(taxRes.saleTaxes) ? taxRes.saleTaxes : fallbackTaxes;
          const resolvedHsnCode =
            typeof taxRes.hsnCode === 'object' ? taxRes.hsnCode?.code || null : taxRes.hsnCode || null;
          setEditForm(prev => ({
            ...prev,
            lines: prev.lines.map((l, i) => {
              if (i !== lineIndex || l.productId !== id) return l;
              const next = {
                ...l,
                hsnCode: resolvedHsnCode || l.hsnCode,
                ...lineTaxState(resolvedTaxes),
                dirty: true,
              };
              return { ...next, ...computeLineAmounts(next) };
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
        lines: prev.lines.map((l, i) =>
          i === lineIndex ? { ...toggleLineTax(l, { id, ...rec, name }), dirty: true } : l,
        ),
      }));
      return;
    }

    if (field === 'customer') {
      // Odoo onchange partner: address and payment terms come from the customer.
      const term = rec.paymentTerm || null;
      const linesSnapshot = editForm.lines || [];
      setEditForm(prev => ({
        ...prev,
        customerId: id,
        customerName: name,
        customerAddress: formatCustomerAddress(rec) || prev.customerAddress,
        ...(term ? { paymentTermId: term.id, paymentTermName: term.name } : {}),
      }));
      // Re-resolve GST taxes for selected products when customer changes (intra vs inter-state).
      refreshLinesTaxesFor(id, editForm.billDate, linesSnapshot);
      // The customer list doesn't include the term's installments: load them for the due date.
      if (term?.id) {
        paymentTermsApi
          .get(term.id)
          .then(full => {
            setEditForm(prev =>
              prev.paymentTermId === full?.id
                ? { ...prev, paymentTerm: full, dueDate: computeDueDate(full, prev.billDate) }
                : prev,
            );
          })
          .catch(() => {});
      }
    } else if (field === 'warehouse') {
      const deliverTo = formatWarehouseDeliverTo(rec);
      const deliveryAddress = formatWarehouseAddress(rec);
      setEditForm(prev => ({
        ...prev,
        warehouseId: id,
        warehouseName: name,
        deliverTo: deliverTo || prev.deliverTo,
        deliveryAddress: deliveryAddress || prev.deliveryAddress,
      }));
    } else if (field === 'journal') {
      setEditForm(prev => ({
        ...prev,
        journalId: id,
        journalName: rec.code ? `${name} (${rec.code})` : name,
      }));
    } else if (field === 'paymentTerm') {
      setEditForm(prev =>
        id
          ? {
              ...prev,
              paymentTermId: id,
              paymentTermName: name,
              paymentTerm: rec,
              dueDate: computeDueDate(rec, prev.billDate),
            }
          : { ...prev, paymentTermId: null, paymentTermName: '', paymentTerm: null },
      );
    } else if (field === 'currency') {
      setEditForm(prev => ({ ...prev, currency: id }));
    }
  };

  const validateInvoiceDraft = () => {
    if (!editForm.customerId) {
      Alert.alert('Validation Error', 'Please select a Customer first.');
      return false;
    }
    if (!editForm.lines || editForm.lines.length === 0) {
      Alert.alert('Validation Error', 'A customer invoice must have at least one product line.');
      return false;
    }
    if (editForm.lines.some(l => !(Number(l.quantity) > 0) && !l.isDownPayment)) {
      Alert.alert('Validation Error', 'Every product line needs a quantity greater than 0.');
      return false;
    }
    if (editForm.lines.some(l => !l.productId && !String(l.description || '').trim())) {
      Alert.alert('Validation Error', 'Each line needs a Product or Description.');
      return false;
    }
    return true;
  };

  // Save Draft (POST /customer-invoices when new, PATCH /customer-invoices/:id when existing)
  const handleSaveEdits = async () => {
    if (!validateInvoiceDraft()) return;

    setActionLoading(true);
    try {
      if (!bill?.id) {
        const created = await customerInvoicesApi.create(buildSavePayload());
        setBill(created);
        populateFormFromInvoice(created);
        setPaymentAmount(String(created.residualAmount ?? created.amountTotal ?? 0));
        navigation.setParams({ invoiceId: created.id, invoice: created, isNew: false });
        Alert.alert(
          isCreditNote ? 'Credit Note Created' : 'Invoice Created',
          isCreditNote
            ? 'Customer credit note has been saved as Draft.'
            : 'Customer invoice has been saved as Draft.',
        );
      } else {
        const updated = await customerInvoicesApi.update(bill.id, buildSavePayload());
        setBill(updated);
        populateFormFromInvoice(updated);
        Alert.alert('Bill Saved', 'Customer bill details and lines have been saved successfully.');
        fetchInvoice();
      }
    } catch (err) {
      Alert.alert(
        'Save Failed',
        err?.response?.data?.message || err?.message || 'Failed to save customer invoice',
      );
    } finally {
      setActionLoading(false);
    }
  };

  // Action 1: Validate Bill (action_invoice_open)
  const handleValidateBill = async () => {
    // code start by jamshed ali - default creditNoteType to product_wise when validating (also covers direct Credit Note create)
    const refundDoc =
      isNewCreditNote ||
      bill?.moveType === 'out_refund' ||
      /^(RINV|CN)\//.test(String(bill?.invoiceNumber || ''));
    // if (refundDoc && !editForm.creditNoteType) {
    //   Alert.alert('Type required', 'Select the credit note Type (Product Wise / Value Wise) first.');
    //   return;
    // }
    // code end by jamshed ali
    if (!bill?.id && !validateInvoiceDraft()) return;

    Alert.alert(
      refundDoc ? 'Validate Credit Note' : 'Validate Customer Bill',
      refundDoc
        ? `Validate ${bill?.invoiceNumber || 'Credit Note'}? This will assign the official Credit Note Number and post a balanced Double-Entry Journal Entry to the General Ledger.`
        : `Validate ${bill?.invoiceNumber || 'Customer Invoice'}? This will assign the official Invoice Number, post a balanced Double-Entry Journal Entry to the General Ledger, and update warehouse stock for goods lines.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Validate (Post to Ledger)',
          onPress: async () => {
            setActionLoading(true);
            try {
              let targetId = bill?.id;
              if (!targetId) {
                const created = await customerInvoicesApi.create(buildSavePayload());
                targetId = created.id;
              } else if (bill.state === 'draft' && editForm.lines?.length > 0) {
                // Save pending edits first. If saving fails, stop: validating
                // would post the old figures to the ledger.
                await customerInvoicesApi.update(targetId, buildSavePayload());
              }

              const updated = await customerInvoicesApi.validate(targetId);
              setBill(updated);
              populateFormFromInvoice(updated);
              setPaymentAmount(String(updated.residualAmount ?? updated.amountTotal ?? 0));
              navigation.setParams({ invoiceId: updated.id, invoice: updated, isNew: false });
              Alert.alert(
                'Bill Validated!',
                `Official Invoice ${updated.invoiceNumber || ''} generated and posted to Ledger Voucher!`,
              );
              if (bill?.id) fetchInvoice();
            } catch (err) {
              const errMsg =
                err?.response?.data?.message ||
                err?.message ||
                'Failed to validate customer invoice';
              const isStockError =
                errMsg.toLowerCase().includes('stock not available') ||
                errMsg.toLowerCase().includes('out of stock') ||
                errMsg.toLowerCase().includes('insufficient stock');

              if (isStockError) {
                const cleanBody = errMsg.replace(
                  /^Stock not available for this action:?\s*/i,
                  '',
                );
                Alert.alert(
                  'Stock not available for this action',
                  cleanBody ||
                    'There is not enough quantity available in stock for this action.',
                  [{ text: 'OK', style: 'default' }],
                );
              } else {
                Alert.alert('Validation Error', errMsg);
              }
            } finally {
              setActionLoading(false);
            }
          },
        },
      ],
    );
  };

  // Action 2: Confirm Payment
  const handleConfirmPayment = async () => {
    if (!selectedJournal?.id) {
      Alert.alert('Validation Error', 'Please select a Payment Journal.');
      return;
    }
    const amt = parseFloat(paymentAmount);
    if (isNaN(amt) || amt <= 0) {
      Alert.alert('Validation Error', 'Please enter a valid payment amount.');
      return;
    }

    setActionLoading(true);
    try {
      const updated = await customerInvoicesApi.registerPayment(bill.id, {
        journalId: selectedJournal.id,
        amount: amt,
        paymentDate: new Date().toISOString(),
        paymentMethod: selectedJournal.type === 'bank' ? 'bank' : 'cash',
        reference: paymentReference.trim() || undefined,
        communication: `Receipt for ${bill.invoiceNumber || 'Bill'}`,
      });

      setPaymentModalOpen(false);
      setBill(updated);
      populateFormFromInvoice(updated);
      Alert.alert(
        'Payment Recorded!',
        `Receipt of ₹${amt.toFixed(2)} recorded successfully against ${updated.invoiceNumber || 'Invoice'}.`,
      );
      fetchInvoice();
    } catch (err) {
      Alert.alert(
        'Payment Error',
        err?.response?.data?.message || err?.message || 'Failed to record customer payment',
      );
    } finally {
      setActionLoading(false);
    }
  };

  // Action 3: Cancel Invoice (Odoo: action_invoice_cancel)
  const handleCancelInvoice = async ({ reason, remarks }) => {
    setCancelling(true);
    try {
      const updated = await customerInvoicesApi.cancel(bill.id, { reason, remarks });
      setCancelModalOpen(false);
      if (updated) {
        setBill(updated);
        populateFormFromInvoice(updated);
      }
      Alert.alert('Cancelled', `${bill.invoiceNumber || 'Draft invoice'} has been cancelled.`);
      fetchInvoice();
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
      `Move ${bill.invoiceNumber || 'this document'} back to draft? You can edit it again, and it gets a new number when validated.`,
      [
        { text: 'Close', style: 'cancel' },
        {
          text: 'Set to Draft',
          onPress: async () => {
            setResetting(true);
            try {
              const updated = await customerInvoicesApi.resetToDraft(bill.id);
              if (updated) {
                setBill(updated);
                populateFormFromInvoice(updated);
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

  // Action 4: Credit note created from the Odoo wizard -> open the draft credit note (like Odoo)
  const handleCreditNoteCreated = creditNote => {
    setCreditModalOpen(false);
    fetchInvoice();
    if (creditNote?.id) {
      navigation.push(navigationScreen.CUSTOMER_INVOICE_DETAIL, {
        invoiceId: creditNote.id,
        invoice: creditNote,
      });
    }
  };

  // code start by jamshed ali - direct Validate on Credit Note without Receipt At Gate step
  // (confirmCreditNote / Receipt At Gate picking flow removed)
  // code end by jamshed ali

  if (loading) {
    return (
      <ScreenContainer>
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Loading Customer Bill...</Text>
        </View>
      </ScreenContainer>
    );
  }

  if (!bill && !isCreateMode) {
    return (
      <ScreenContainer>
        <View style={styles.centerBox}>
          <Text style={typography.h3}>Customer Bill Not Found</Text>
          <TouchableOpacity
            style={[styles.btnSave, { marginTop: spacing.md, paddingHorizontal: 20 }]}
            onPress={() => navigation.goBack()}>
            <Text style={styles.btnSaveText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </ScreenContainer>
    );
  }

  const billState = bill?.state?.toLowerCase() || 'draft';
  const isReadOnly = billState !== 'draft';
  const residualAmt = Number(bill?.residualAmount ?? bill?.amountTotal ?? 0);
  const currencyCode = editForm.currency || bill?.currency || 'INR';

  const operationTypeDisplay = bill?.warehouse?.name
    ? `${bill.warehouse.name}: Outgoing Delivery`
    : editForm.warehouseName
    ? `${editForm.warehouseName}: Outgoing Delivery`
    : 'Outgoing Delivery (Warehouse Stock)';

  // Real-time calculated totals
  const editUntaxed = editForm.lines.reduce(
    (s, l) => s + computeLineAmounts(l).subtotal,
    0,
  );
  const editTax = editForm.lines.reduce(
    (s, l) => s + computeLineAmounts(l).taxAmount,
    0,
  );
  const editTotal = editUntaxed + editTax;
  const isCreditNote =
    isNewCreditNote ||
    (Boolean(bill) &&
      (bill.moveType === 'out_refund' ||
        String(bill.invoiceNumber || '').startsWith('RINV/') ||
        String(bill.invoiceNumber || '').startsWith('CN/')));
  const isDirectInvoice = !bill?.salesOrderId && !isCreditNote;
  // code start by jamshed ali - hide Cancel Credit Note button for now (keep Cancel Invoice on customer bills)
  const canCancel = !isCreditNote && ['open', 'posted', 'confirm'].includes(billState);
  // code end by jamshed ali
  // code start by jamshed ali - show Add Credit Note button on validated customer bills
  const SHOW_ADD_CREDIT_NOTE = true;
  // code end by jamshed ali
  const canCredit =
    SHOW_ADD_CREDIT_NOTE && !isCreditNote && ['open', 'posted', 'paid'].includes(billState);
  // Odoo shows "Reset to Draft" on cancelled invoices (not on credit notes here).
  const canResetDraft = billState === 'cancelled' && !isCreditNote;

  return (
    <ScreenContainer>
      {/* The whole form scrolls (header fields + lines); the tab bar (child 1) stays pinned on top. */}
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        stickyHeaderIndices={[1]}>
      {/* Top Header Card (Always Structured Odoo Form UI - Matching Vendor Bill) */}
      <View style={[styles.headerCard, shadows.sm]}>
        <View style={styles.headerTopRow}>
          <View style={{ flex: 1, paddingRight: spacing.sm }}>
            <Text style={styles.billNumber}>
              {isCreditNote
                ? bill?.invoiceNumber
                  ? `Credit Note ${bill.invoiceNumber}`
                  : 'Create Credit Note'
                : bill?.invoiceNumber || (isDirectInvoice ? 'Create Invoice' : 'Draft Bill')}
            </Text>
            <TouchableOpacity
              style={styles.vendorPickerTrigger}
              disabled={isReadOnly}
              onPress={() =>
                setPickerModal({
                  visible: true,
                  title: 'Select Customer',
                  relation: 'customers',
                  field: 'customer',
                  selectedValue: editForm.customerId,
                  hideClear: true,
                })
              }>
              <Text style={styles.vendorPickerText}>
                👤 {editForm.customerName || bill?.customerName || bill?.customer?.name || 'Select Customer (Tap to choose)'}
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

              {/* code start by jamshed ali - direct Validate button without Receipt At Gate Confirm step */}
              <TouchableOpacity
                style={styles.btnValidate}
                activeOpacity={0.8}
                disabled={actionLoading}
                onPress={handleValidateBill}>
                <Text style={styles.btnValidateText}>
                  {actionLoading ? 'Validating...' : isCreditNote ? '✓ Validate' : '✓ Validate Bill'}
                </Text>
              </TouchableOpacity>
              {/* code end by jamshed ali */}
            </View>
          )}

          {/* Credit note already in Confirm state (legacy): allow direct Validate */}
          {billState === 'confirm' && (
            <View style={styles.validatedActionsRow}>
              <TouchableOpacity
                style={styles.btnPayment}
                activeOpacity={0.8}
                disabled={actionLoading}
                onPress={handleValidateBill}>
                <Text style={styles.btnPaymentText}>{actionLoading ? 'Validating...' : '✓ Validate'}</Text>
              </TouchableOpacity>
            </View>
          )}

          {(billState === 'open' || billState === 'posted') && (
            <View style={styles.validatedActionsRow}>
              {!isCreditNote && (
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

          {/* Secondary actions: Cancel Invoice → Add Credit Note */}
          {(canCancel || canCredit) && (
            <View style={styles.secondaryActionsRow}>
              {canCancel && (
                <TouchableOpacity
                  style={[styles.btnOutline, styles.btnOutlineDanger]}
                  activeOpacity={0.75}
                  disabled={actionLoading || cancelling}
                  onPress={() => setCancelModalOpen(true)}>
                  <Text
                    style={styles.btnOutlineTextDanger}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}>
                    {isCreditNote ? '✕ Cancel Credit Note' : '✕ Cancel Invoice'}
                  </Text>
                </TouchableOpacity>
              )}
              {canCredit && (
                <TouchableOpacity
                  style={[styles.btnOutline, styles.btnOutlineCredit]}
                  activeOpacity={0.75}
                  disabled={actionLoading}
                  onPress={() => setCreditModalOpen(true)}>
                  <Text
                    style={styles.btnOutlineTextCredit}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}>
                    ↩ Add Credit Note
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* GST: LUT, place of supply, GSTR-1, E-Way Bill, E-Invoice (Odoo crm_extension) */}
          {/* <InvoiceGstPanel
            invoice={bill}
            isDraft={!isReadOnly}
            isCreditNote={isCreditNote}
            lutApplied={Boolean(editForm.lutApplied)}
            onLutChange={v => setEditForm(prev => ({ ...prev, lutApplied: v }))}
            onUpdated={updated => {
              setBill(updated);
              populateFormFromInvoice(updated);
            }}
          /> */}

          {isCreditNote && billState !== 'cancelled' && bill?.sourceDocument ? (
            <View style={styles.creditInfoBanner}>
              <Text style={styles.creditInfoText}>↩ Credit note against {bill.sourceDocument}</Text>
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

        {/* Header Details Fields (Structured Form Box) */}
        <View style={styles.editHeaderFields}>
          {/* Credit note fields (Odoo crm_extension credit note form) */}
          {isCreditNote && (
            <View style={styles.cnBox}>
              <View style={styles.editRow}>
                <View style={styles.editFieldCol}>
                  <Text style={styles.editFieldLabel}>Against Invoice</Text>
                  <View style={[styles.editInput, styles.cnReadOnly]}>
                    <Text style={styles.cnReadOnlyText}>{bill?.sourceDocument || 'Direct (Standalone)'}</Text>
                  </View>
                </View>
                <View style={styles.editFieldCol}>
                  <Text style={styles.editFieldLabel}>Reason</Text>
                  {bill?.sourceDocument || isReadOnly ? (
                    <View style={[styles.editInput, styles.cnReadOnly]}>
                      <Text style={styles.cnReadOnlyText} numberOfLines={2}>
                        {bill?.notes || editForm.notes || '—'}
                      </Text>
                    </View>
                  ) : (
                    <TextInput
                      style={styles.editInput}
                      value={editForm.notes}
                      onChangeText={v => setEditForm(prev => ({ ...prev, notes: v }))}
                      placeholder="e.g. Goods returned / rate diff"
                      placeholderTextColor={colors.textMuted}
                    />
                  )}
                </View>
              </View>

              <Text style={styles.editFieldLabel}>
                Type <Text style={{ color: colors.danger, fontWeight: '900' }}>*</Text>
              </Text>
              <View style={styles.cnTypeRow}>
                {[
                  { key: 'product_wise', label: 'Product Wise' },
                  // code start by jamshed ali - Value Wise commented out for now, run Product Wise directly
                  // { key: 'value_wise', label: 'Value Wise' },
                  // code end by jamshed ali
                ].map(t => {
                  const on = (editForm.creditNoteType || 'product_wise') === t.key;
                  return (
                    <TouchableOpacity
                      key={t.key}
                      disabled={isReadOnly}
                      activeOpacity={0.8}
                      style={[styles.cnTypeChip, on && styles.cnTypeChipOn, isReadOnly && !on && styles.cnTypeChipOff]}
                      onPress={() => setEditForm(prev => ({ ...prev, creditNoteType: t.key }))}>
                      <Text style={[styles.cnTypeText, on && styles.cnTypeTextOn]}>{t.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.cnHint}>
                Product Wise: select quantities and validate directly.
              </Text>

              <View style={styles.editRow}>
                <View style={styles.editFieldCol}>
                  <Text style={styles.editFieldLabel}>Customer Debit Note Ref. No.</Text>
                  <TextInput
                    style={styles.editInput}
                    editable={!isReadOnly}
                    value={editForm.customerDebitNoteRefNo}
                    onChangeText={v => setEditForm(prev => ({ ...prev, customerDebitNoteRefNo: v }))}
                    placeholder="Customer's ref no."
                    placeholderTextColor={colors.textMuted}
                  />
                </View>
                <View style={styles.editFieldCol}>
                  <Text style={styles.editFieldLabel}>Customer Debit Date</Text>
                  <TouchableOpacity
                    style={styles.editDateField}
                    disabled={isReadOnly}
                    onPress={() => showDatePicker('customerDebitDate')}>
                    <Text style={styles.editDateFieldText}>
                      {editForm.customerDebitDate ? formatDate(editForm.customerDebitDate) : 'Select date'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          )}

          {/* Customer (auto from the sales order) */}
          <View style={{ marginBottom: spacing.xs }}>
            <Text style={styles.editFieldLabel}>
              Customer <Text style={{ color: colors.danger, fontWeight: '900' }}>*</Text>
            </Text>
            <TouchableOpacity
              style={styles.editDateField}
              disabled={isReadOnly}
              onPress={() =>
                setPickerModal({
                  visible: true,
                  title: 'Select Customer',
                  relation: 'customers',
                  field: 'customer',
                  selectedValue: editForm.customerId,
                  hideClear: true,
                })
              }>
              <Text style={styles.editDateFieldText} numberOfLines={1}>
                👤 {editForm.customerName || bill?.customer?.name || 'Select Customer'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Customer Address (auto from the customer, editable) */}
          <View style={{ marginBottom: spacing.xs }}>
            <Text style={styles.editFieldLabel}>Customer Address</Text>
            <TextInput
              style={[styles.editInput, { minHeight: 44 }]}
              editable={!isReadOnly}
              multiline
              value={editForm.customerAddress}
              onChangeText={v => setEditForm(p => ({ ...p, customerAddress: v }))}
              placeholder="Filled from the customer"
              placeholderTextColor={colors.textMuted}
            />
          </View>

          {/* Journal & Currency */}
          <View style={styles.editRow}>
            <View style={styles.editFieldCol}>
              <Text style={styles.editFieldLabel}>
                Journal <Text style={{ color: colors.danger, fontWeight: '900' }}>*</Text>
              </Text>
              <TouchableOpacity
                style={styles.editDateField}
                disabled={isReadOnly}
                onPress={() =>
                  setPickerModal({
                    visible: true,
                    title: 'Select Sales Journal',
                    relation: 'account-journals',
                    field: 'journal',
                    params: { type: 'sale', strict: true },
                    selectedValue: editForm.journalId,
                    hideClear: true,
                  })
                }>
                <Text style={styles.editDateFieldText} numberOfLines={1}>
                  📒 {editForm.journalName || 'Customer Invoices (default)'}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.editFieldCol}>
              <Text style={styles.editFieldLabel}>Currency</Text>
              <TouchableOpacity
                style={styles.editDateField}
                disabled={isReadOnly}
                onPress={() =>
                  setPickerModal({
                    visible: true,
                    title: 'Select Currency',
                    relation: null,
                    field: 'currency',
                    options: CURRENCIES,
                    selectedValue: editForm.currency,
                    hideClear: true,
                  })
                }>
                <Text style={styles.editDateFieldText} numberOfLines={1}>
                  💱 {editForm.currency || 'INR'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Payment Terms (sets the due date, like Odoo) */}
          <View style={{ marginBottom: spacing.xs }}>
            <Text style={styles.editFieldLabel}>Payment Terms</Text>
            <TouchableOpacity
              style={styles.editDateField}
              disabled={isReadOnly}
              onPress={() =>
                setPickerModal({
                  visible: true,
                  title: 'Select Payment Terms',
                  relation: 'payment-terms',
                  field: 'paymentTerm',
                  selectedValue: editForm.paymentTermId,
                  hideClear: false,
                })
              }>
              <Text style={styles.editDateFieldText} numberOfLines={1}>
                🗓️ {editForm.paymentTermName || 'No payment terms (set due date by hand)'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Row 1: Invoice Number & Warehouse */}
          <View style={styles.editRow}>
            {/* Invoice Number */}
            <View style={styles.editFieldCol}>
              <Text style={styles.editFieldLabel}>
                Invoice Number <Text style={{ color: colors.danger, fontWeight: '900' }}>*</Text>
              </Text>
              <TextInput
                style={styles.editInput}
                editable={false}
                value={bill?.invoiceNumber || 'Auto on Validate'}
                placeholder="Auto on Validate"
                placeholderTextColor={colors.textMuted}
              />
            </View>

            {/* Warehouse (stock deducted from here on Validate) */}
            {!isCreditNote && (
              <View style={styles.editFieldCol}>
                <Text style={styles.editFieldLabel}>Warehouse (Stock)</Text>
                <TouchableOpacity
                  style={styles.editDateField}
                  disabled={isReadOnly || Boolean(bill?.salesOrderId)}
                  onPress={() =>
                    setPickerModal({
                      visible: true,
                      title: 'Select Delivery Warehouse',
                      relation: 'warehouses',
                      field: 'warehouse',
                      selectedValue: editForm.warehouseId,
                      hideClear: true,
                    })
                  }>
                  <Text style={styles.editDateFieldText} numberOfLines={1}>
                    🏭 {editForm.warehouseName || bill?.warehouse?.name || 'Default Warehouse (Auto)'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* Row 2: Receipt / Invoice Date & Due Date */}
          <View style={styles.editRow}>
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

            {/* Due Date */}
            <View style={styles.editFieldCol}>
              <Text style={styles.editFieldLabel}>
                Due Date{editForm.paymentTermId ? ' (from terms)' : ''}
              </Text>
              <TouchableOpacity
                style={styles.editDateField}
                disabled={isReadOnly || !!editForm.paymentTermId}
                onPress={() => showDatePicker('dueDate')}>
                <Text style={styles.editDateFieldText}>
                  📅 {formatDate(editForm.dueDate) || 'Select Date'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Row 3: Source Document */}
          <View style={styles.editRow}>
            {/* Source Document */}
            <View style={styles.editFieldCol}>
              <Text style={styles.editFieldLabel}>Source SO / Ref</Text>
              <TextInput
                style={styles.editInput}
                editable={!isReadOnly}
                value={editForm.sourceDocument}
                onChangeText={v => setEditForm(p => ({ ...p, sourceDocument: v }))}
                placeholder="SO reference"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>

          {/* Row 4: Delivery Address */}
          <View style={{ marginBottom: spacing.xs }}>
            <Text style={styles.editFieldLabel}>Delivery Address</Text>
            <TextInput
              style={[styles.editInput, { minHeight: 44 }]}
              editable={!isReadOnly}
              multiline
              value={editForm.deliveryAddress}
              onChangeText={v => setEditForm(p => ({ ...p, deliveryAddress: v }))}
              placeholder="Delivery destination address..."
              placeholderTextColor={colors.textMuted}
            />
          </View>

          {/* Row 5: Notes */}
          <View style={[styles.editRow, { marginBottom: 0 }]}>
            <View style={{ flex: 1 }}>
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

        {/* ============================================================== */}
        {/* TAB 1: INVOICE PRODUCT LINES (Structured Line Cards)           */}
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
                    ? 'Products billed for this sales order'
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
                    const { subtotal: sub, taxAmount: lineTax } = computeLineAmounts(l);
                    const lineLocked = isReadOnly || l.isDownPayment;

                    return (
                      <View key={l.id || idx} style={styles.editLineCard}>
                        <View style={styles.editLineHeader}>
                          <Text style={styles.editLineIndex}>
                            Line #{idx + 1}
                            {l.isDownPayment
                              ? Number(l.quantity) < 0
                                ? '  •  Down payment deduction'
                                : '  •  Down payment'
                              : ''}
                            {Number(l.discount) > 0 ? `  •  Disc ${Number(l.discount)}%` : ''}
                            {l.hsnCode ? `  •  HSN ${typeof l.hsnCode === 'object' ? l.hsnCode.code || '' : l.hsnCode}` : ''}
                          </Text>
                          {!isReadOnly && (
                            <TouchableOpacity
                              onPress={() => handleRemoveLine(idx)}
                              style={styles.btnRemoveLine}>
                              <Text style={styles.btnRemoveLineText}>🗑️ Remove</Text>
                            </TouchableOpacity>
                          )}
                        </View>

                        {/* code start by jamshed ali - show Product Picker on direct/draft Credit Notes too so HSN + GST auto-fill */}
                        {!lineLocked && (
                          <View style={{ marginBottom: 4 }}>
                            <Text style={styles.editLabelSmall}>Product</Text>
                            <TouchableOpacity
                              style={styles.editInputLine}
                              onPress={() =>
                                setPickerModal({
                                  visible: true,
                                  title: 'Select Product',
                                  relation: 'products',
                                  // started by jamshed ali - 2026-12-17 only show Can be Sold products on Customer Invoice
                                  params: { canBeSold: true },
                                  // end by jamshed ali - 2026-12-17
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
                          editable={!lineLocked}
                          value={l.description}
                          onChangeText={v => handleUpdateLine(idx, 'description', v)}
                          placeholder="Item or service description"
                          placeholderTextColor={colors.textMuted}
                        />

                        {/* Stock status indicator */}
                        {Boolean(l.productId && !l.isDownPayment && l.product?.type !== 'service' && l.onHandQuantity !== undefined) && (
                          <View style={styles.lineStockPillWrap}>
                            <View
                              style={[
                                styles.lineStockPill,
                                Number(l.onHandQuantity) < Number(l.quantity || 0)
                                  ? styles.lineStockPillShort
                                  : styles.lineStockPillOk,
                              ]}>
                              <Text
                                style={[
                                  styles.lineStockPillText,
                                  Number(l.onHandQuantity) < Number(l.quantity || 0)
                                    ? styles.lineStockPillShortText
                                    : styles.lineStockPillOkText,
                                ]}>
                                {Number(l.onHandQuantity) < Number(l.quantity || 0)
                                  ? `⚠️ Stock: ${l.onHandQuantity} on hand (Short by ${Number(l.quantity || 0) - Number(l.onHandQuantity)})`
                                  : `✓ Stock: ${l.onHandQuantity} available`}
                              </Text>
                            </View>
                          </View>
                        )}

                        {/* Qty, Unit Price, Subtotal */}
                        <View style={styles.editLineNumbersRow}>
                          <View style={styles.editNumberCol}>
                            <Text style={styles.editLabelSmall}>Quantity</Text>
                            <TextInput
                              style={styles.editInputLine}
                              editable={!lineLocked}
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
                              editable={!lineLocked}
                              keyboardType="numeric"
                              value={String(l.unitPrice)}
                              onChangeText={v => handleUpdateLine(idx, 'unitPrice', v)}
                            />
                          </View>

                          <View style={styles.editNumberCol}>
                            <Text style={styles.editLabelSmall}>Disc %</Text>
                            <TextInput
                              style={styles.editInputLine}
                              editable={!lineLocked}
                              keyboardType="numeric"
                              value={String(l.discount ?? 0)}
                              onChangeText={v => handleUpdateLine(idx, 'discount', v)}
                            />
                          </View>
                        </View>

                        <View style={styles.editLineNumbersRow}>
                          <View style={styles.editNumberCol}>
                            <Text style={styles.editLabelSmall}>Subtotal (untaxed)</Text>
                            <View style={styles.editSubtotalBox}>
                              <Text style={styles.editSubtotalText}>
                                {currencyCode} {sub.toFixed(2)}
                              </Text>
                            </View>
                          </View>
                          <View style={styles.editNumberCol}>
                            <Text style={styles.editLabelSmall}>Tax</Text>
                            <View style={styles.editSubtotalBox}>
                              <Text style={styles.editSubtotalText}>
                                {currencyCode} {lineTax.toFixed(2)}
                              </Text>
                            </View>
                          </View>
                        </View>

                        {/* Taxes (several per line, Odoo tax_ids) */}
                        <TouchableOpacity
                          style={styles.editInputLine}
                          disabled={lineLocked || editForm.lutApplied}
                          onPress={() =>
                            setPickerModal({
                              visible: true,
                              title: 'Add / Remove Tax',
                              relation: 'taxes',
                              field: 'lineTax',
                              lineIndex: idx,
                              params: { typeTaxUse: 'sale' },
                              hideClear: true,
                            })
                          }>
                          <Text style={{ color: l.taxName ? colors.text : colors.textMuted, fontSize: 12 }}>
                            🧾 {editForm.lutApplied ? 'No GST (LUT / Export)' : lineTaxLabel(l) || 'No tax'}
                            {!lineLocked && !editForm.lutApplied ? '   ✎ add / remove' : ''}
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
        {/* TAB 2: OTHER INFO (Operation Type & Partner Account)           */}
        {/* ============================================================== */}
        {activeTab === 'other_info' && (
          <View style={styles.tabContent}>
            {/* 1. Accounting Operation Card */}
            <View style={[styles.card, shadows.sm]}>
              <Text style={styles.cardHeaderTitle}>ACCOUNTING & OPERATION INFORMATION</Text>

              {/* Account Operation Type */}
              <View style={styles.otherInfoRow}>
                <View style={styles.otherInfoLeft}>
                  <Text style={styles.otherInfoLabel}>Operation Type</Text>
                  <Text style={styles.otherInfoSub}>Warehouse outgoing delivery operation</Text>
                </View>
                <View style={styles.opTypeBadge}>
                  <Text style={styles.opTypeBadgeText}>{operationTypeDisplay}</Text>
                </View>
              </View>

              <View style={styles.cardDivider} />

              {/* Partner Account */}
              <View style={[styles.otherInfoBox, styles.partnerAccountHighlight]}>
                <View style={styles.otherInfoRowNoMargin}>
                  <Text style={styles.partnerAccountTitle}>
                    Partner Account (Used for this Invoice)
                  </Text>
                  <View style={styles.receivableBadge}>
                    <Text style={styles.receivableBadgeText}>Receivable Asset</Text>
                  </View>
                </View>
                <Text style={styles.partnerAccountDetail}>
                  {bill?.customer?.accountReceivable?.code
                    ? `${bill.customer.accountReceivable.code} · ${bill.customer.accountReceivable.name}`
                    : '105001 · Customer Ledger (Sundry Debtors)'}
                </Text>
                <Text style={styles.partnerAccountSub}>
                  When validated, this account is debited to increase customer balance. When payment is registered, it is credited.
                </Text>
              </View>
            </View>

            {/* 2. Additional Sales Details */}
            <View style={[styles.card, shadows.sm, { marginTop: spacing.md }]}>
              <Text style={styles.cardHeaderTitle}>ADDITIONAL SALES DETAILS</Text>

              {Boolean(bill?.invoiceNumber || editForm.invoiceNumber) && (
                <View style={styles.procureRow}>
                  <Text style={styles.procureLabel}>Invoice Number</Text>
                  <Text style={[styles.procureVal, { fontWeight: '700', color: colors.primary }]}>
                    {bill?.invoiceNumber || editForm.invoiceNumber}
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
            </View>
          </View>
        )}
      </ScrollView>

      {/* REGISTER PAYMENT MODAL (Receipt) */}
      <Modal
        visible={paymentModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPaymentModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalBox, shadows.md]}>
            <Text style={styles.modalTitle}>Register Customer Payment</Text>
            <Text style={styles.modalSub}>
              Bill #{bill?.invoiceNumber || 'Draft'} • Total Due: ₹{residualAmt.toFixed(2)}
            </Text>

            {/* Select Journal */}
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
        title={isCreditNote ? 'Cancel Credit Note' : 'Cancel Invoice'}
        confirmLabel={isCreditNote ? 'Cancel Credit Note' : 'Cancel Invoice'}
        subtitle={`${bill?.invoiceNumber || 'Draft'} · ${bill?.customerName || bill?.customer?.name || 'Customer'} · ₹${Number(bill?.amountTotal || 0).toFixed(2)}`}
        warning={
          billState === 'draft'
            ? null
            : isCreditNote
            ? 'Its journal entry will be cancelled and the amount added back to the original invoice.'
            : 'Its journal entry will be cancelled and removed from the customer ledger.'
        }
        loading={cancelling}
        onClose={() => setCancelModalOpen(false)}
        onConfirm={handleCancelInvoice}
      />

      {/* ADD CREDIT NOTE WIZARD */}
      <CreditNoteWizard
        visible={creditModalOpen}
        invoice={bill}
        onClose={() => setCreditModalOpen(false)}
        onCreated={handleCreditNoteCreated}
      />

      {/* RELATION PICKER MODAL (Customer / Warehouse) */}
      <PickerModal
        visible={pickerModal.visible}
        title={pickerModal.title}
        relation={pickerModal.relation || undefined}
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
  cnBox: {
    backgroundColor: '#F8F5FF',
    borderWidth: 1,
    borderColor: '#E4DAFB',
    borderRadius: radius.md,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  cnReadOnly: { backgroundColor: colors.surfaceSubtle, justifyContent: 'center' },
  cnReadOnlyText: { fontSize: 13, color: colors.text, fontWeight: '600' },
  cnTypeRow: { flexDirection: 'row', gap: spacing.sm },
  cnTypeChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cnTypeChipOn: { borderColor: '#7C3AED', backgroundColor: '#7C3AED' },
  cnTypeChipOff: { opacity: 0.45 },
  cnTypeText: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  cnTypeTextOn: { color: '#FFFFFF' },
  cnHint: { fontSize: 11, color: colors.textMuted, marginTop: 6, marginBottom: spacing.sm },
  secondaryActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  btnOutline: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  btnOutlineDanger: { borderColor: '#FECACA', backgroundColor: '#FEF2F2' },
  btnOutlineCredit: { borderColor: '#DDD6FE', backgroundColor: '#F5F3FF' },
  btnOutlineTextDanger: { color: '#DC2626', fontSize: 12.5, fontWeight: '700', textAlign: 'center' },
  btnOutlineTextCredit: { color: '#6D28D9', fontSize: 12.5, fontWeight: '700', textAlign: 'center' },
  creditInfoBanner: {
    marginTop: spacing.sm,
    backgroundColor: '#F6F1FF',
    borderRadius: radius.sm,
    paddingVertical: 7,
    paddingHorizontal: spacing.sm + 2,
  },
  creditInfoText: { color: '#5B21B6', fontSize: 12, fontWeight: '700' },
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
    marginTop: spacing.sm,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: radius.sm,
    paddingVertical: 8,
    paddingHorizontal: spacing.sm + 2,
    gap: 2,
  },
  cancelledBannerTitle: { color: colors.danger, fontSize: 13, fontWeight: '800' },
  cancelledBannerText: { color: colors.text, fontSize: 12 },
  cancelledBannerLabel: { fontWeight: '700' },
  cancelledBannerMeta: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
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
  headerAddressBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: radius.xs,
    padding: spacing.xs + 2,
    marginTop: spacing.xs,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  headerAddressLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  headerAddressText: {
    fontSize: 12,
    color: colors.text,
    marginTop: 2,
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
    flex: 1,
    paddingVertical: spacing.sm + 2,
    alignItems: 'center',
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  tabItemActive: {
    borderBottomColor: colors.primary,
  },
  tabText: {
    ...typography.caption,
    color: colors.textMuted,
    fontWeight: '600',
  },
  tabTextActive: {
    color: colors.primary,
    fontWeight: '800',
  },
  scrollContent: {
    paddingBottom: spacing.xxl,
  },
  tabContent: {
    padding: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardHeaderTitle: {
    ...typography.caption,
    fontWeight: '800',
    color: colors.textSecondary,
    letterSpacing: 0.5,
  },
  tableTitleRow: {
    marginBottom: spacing.sm,
  },
  tableTitleSub: {
    ...typography.tiny,
    color: colors.textMuted,
    marginTop: 2,
  },
  emptyLinesBox: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  emptyLinesText: {
    ...typography.caption,
    color: colors.textMuted,
  },
  editLineCard: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.xs,
    padding: spacing.sm,
    marginBottom: spacing.xs + 2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  editLineHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  editLineIndex: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  btnRemoveLine: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  btnRemoveLineText: {
    fontSize: 11,
    color: colors.danger,
    fontWeight: '700',
  },
  editLabelSmall: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    marginBottom: 2,
    marginTop: 4,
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
    marginTop: 4,
  },
  editNumberCol: {
    flex: 1,
  },
  editSubtotalBox: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: radius.xs,
    paddingHorizontal: 8,
    paddingVertical: 6,
    alignItems: 'flex-end',
  },
  editSubtotalText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  btnAddLine: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#93C5FD',
    borderRadius: radius.xs,
    paddingVertical: 9,
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  btnAddLineText: {
    color: '#1D4ED8',
    fontSize: 12,
    fontWeight: '700',
  },
  totalsSection: {
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  totalsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  totalsRowGrand: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 6,
    marginTop: 2,
  },
  totalsLabel: {
    ...typography.caption,
    color: colors.textMuted,
  },
  totalsVal: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.text,
  },
  grandLabel: {
    ...typography.bodyBold,
    color: colors.text,
  },
  grandVal: {
    ...typography.h3,
    color: colors.primary,
    fontWeight: '800',
  },
  residualLabel: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textMuted,
  },
  residualVal: {
    ...typography.bodyBold,
  },
  residualDue: {
    color: '#C2410C',
  },
  residualZero: {
    color: '#15803D',
  },
  otherInfoRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  otherInfoRowNoMargin: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  otherInfoLeft: {
    flex: 1,
    minWidth: 140,
  },
  otherInfoLabel: {
    ...typography.bodyBold,
    color: colors.text,
  },
  otherInfoSub: {
    ...typography.tiny,
    color: colors.textMuted,
    marginTop: 2,
  },
  opTypeBadge: {
    flexShrink: 1,
    maxWidth: '100%',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  opTypeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  cardDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.sm,
  },
  otherInfoBox: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.xs,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: spacing.xs,
  },
  partnerAccountHighlight: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  partnerAccountTitle: {
    ...typography.caption,
    flexShrink: 1,
    fontWeight: '800',
    color: '#166534',
  },
  partnerAccountDetail: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
    marginTop: 4,
  },
  partnerAccountSub: {
    ...typography.tiny,
    color: '#475569',
    marginTop: 2,
  },
  receivableBadge: {
    flexShrink: 1,
    maxWidth: '100%',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.xs,
  },
  receivableBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#15803D',
  },
  procureRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceSubtle,
  },
  procureLabel: {
    ...typography.caption,
    color: colors.textMuted,
    flexShrink: 0,
    maxWidth: '45%',
  },
  procureVal: {
    ...typography.caption,
    flex: 1,
    flexShrink: 1,
    color: colors.text,
    fontWeight: '600',
    textAlign: 'right',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: spacing.md,
  },
  modalBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
  },
  modalTitle: {
    ...typography.h3,
    color: colors.text,
    fontWeight: '800',
  },
  modalSub: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
    marginBottom: spacing.md,
  },
  modalFieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    marginBottom: 4,
    marginTop: spacing.xs,
  },
  journalPickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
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
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  journalPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.text,
  },
  journalPillTextActive: {
    color: colors.textInverted,
  },
  modalInput: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  modalActionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  modalBtnCancel: {
    flex: 1,
    backgroundColor: colors.surfaceSubtle,
    paddingVertical: 10,
    borderRadius: radius.sm,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  modalBtnCancelText: {
    ...typography.bodyBold,
    color: colors.textSecondary,
  },
  modalBtnConfirm: {
    flex: 2,
    backgroundColor: colors.primary,
    paddingVertical: 10,
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  modalBtnConfirmText: {
    ...typography.bodyBold,
    color: colors.textInverted,
  },
  lineStockPillWrap: {
    marginTop: 4,
    marginBottom: 6,
    flexDirection: 'row',
  },
  lineStockPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.xs,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
  lineStockPillOk: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  lineStockPillShort: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  lineStockPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  lineStockPillOkText: {
    color: '#15803D',
  },
  lineStockPillShortText: {
    color: '#B91C1C',
  },
});
