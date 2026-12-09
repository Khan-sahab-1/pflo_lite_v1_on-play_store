import React, { useLayoutEffect, useState, useMemo, useEffect } from 'react';
import { uomLabel } from '../../utils/textFormat';
import {
  Alert,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ScreenContainer from '../../components/ScreenContainer';
import Button from '../../components/Button';
import PickerModal from '../../components/PickerModal';
import StateBadge from '../../components/StateBadge';
import { salesApi } from '../../api/sales';
import { productTaxesApi } from '../../api/products';
import { colors, radius, spacing, shadows, typography } from '../../theme/theme';
import { navigationScreen } from '../../navigation/navigationScreen/navigationScreen';
import DateTimePickerModal from 'react-native-modal-datetime-picker';
import { formatDate } from '../../utils/dateUtils';
import { withGstinWarning } from '../../utils/gstinWarning';
import {
  lineTaxLabel,
  lineTaxPayload,
  lineTaxState,
  lineTaxesFromServer,
  previewLineTax,
  toggleLineTax,
} from '../../utils/lineTaxes';

function getTodayString() {
  const d = new Date();
  return d.toISOString().split('T')[0];
}

function getDefaultDeliveryDate() {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return d.toISOString().split('T')[0];
}

function parseSafeDate(dateStr) {
  if (!dateStr) return new Date();
  if (dateStr instanceof Date) return dateStr;
  const parts = String(dateStr).split('T')[0].split('-');
  if (parts.length === 3) {
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    const d = parseInt(parts[2], 10);
    if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
      return new Date(y, m, d);
    }
  }
  const fallback = new Date(dateStr);
  return isNaN(fallback.getTime()) ? new Date() : fallback;
}

function formatCustomerAddress(c) {
  if (!c) return 'No address provided';
  if (typeof c.address === 'string' && c.address) return c.address;
  const streetPart = [c.street, c.street2].filter(Boolean).join(', ');
  const cityPart = [c.city, c.state, c.zip].filter(Boolean).join(' ');
  const parts = [streetPart, cityPart, c.country].filter(Boolean).join('\n');
  return parts || 'No address provided';
}

function formatWarehouseAddress(w) {
  if (!w) return 'No warehouse address';
  const parts = [w.address, w.city, w.state, w.country].filter(Boolean).join(', ');
  return parts || 'No warehouse address';
}

function mapOrderLine(l, idx) {
  const ordered = Number(l.orderedQuantity ?? l.quantity ?? 1);
  const invoiced = Number(l.invoicedQuantity || 0);
  const toInvoice = Number(
    l.qtyToInvoice ?? l.remainingQuantity ?? Math.max(0, ordered - invoiced),
  );
  return {
    id: l.id || `line-${idx}`,
    productId: l.productId || l.product?.id,
    productName: l.productName || l.product?.name || l.description || 'Sales Item',
    uom: uomLabel(l.uom || l.product?.uom),
    quantity: Number(l.quantity || 1),
    orderedQuantity: ordered,
    deliveredQuantity: Number(l.deliveredQuantity || 0),
    invoicedQuantity: invoiced,
    qtyToInvoice: toInvoice,
    remainingQuantity: toInvoice,
    onHandQuantity: l.onHandQuantity ?? l.product?.onHandQuantity,
    unitPrice: Number(l.unitPrice || 0),
    discount: Number(l.discount || 0),
    ...lineTaxesFromServer(l),
  };
}

const fmtMoney = n =>
  Number(n || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

// Odoo sales order "Invoice Status"
const INVOICE_STATUS = {
  no: { label: 'Nothing to Invoice', bg: '#F1F5F9', fg: '#475569' },
  to_invoice: { label: 'To Invoice', bg: '#FEF3C7', fg: '#B45309' },
  invoiced: { label: 'Fully Invoiced', bg: '#DCFCE7', fg: '#15803D' },
};

const DOC_TYPE_LABEL = {
  invoice: 'Invoice',
  down_payment: 'Down Payment',
  credit_note: 'Credit Note',
};

const ORDER_TYPES = [
  { key: 'adhoc', label: 'Adhoc', desc: 'Direct order without prior requisition (Direct Bill flow)' },
  { key: 'normal', label: 'Direct', desc: 'Order based on standard quotation requisition' },
  { key: 'arc', label: 'ARC', desc: 'Annual Rate Contract order' },
  { key: 'open_order', label: 'Open Order', desc: 'Continuous open order blanket agreement' },
  { key: 'scheduled', label: 'Scheduled', desc: 'Periodic scheduled dispatch delivery' },
];

const CURRENCIES = [
  { value: 'INR', label: 'INR (₹) - Indian Rupee' },
  { value: 'USD', label: 'USD ($) - US Dollar' },
  { value: 'EUR', label: 'EUR (€) - Euro' },
  { value: 'GBP', label: 'GBP (£) - British Pound' },
];

export default function SalesOrderFormScreen({ navigation, route }) {
  const initialOrder = route?.params?.order;
  const initialOrderId = route?.params?.orderId || route?.params?.id || initialOrder?.id;

  const [currentOrder, setCurrentOrder] = useState(initialOrder || null);
  const isEditing = Boolean(initialOrderId || currentOrder?.id);

  // Form Fields
  const [orderType, setOrderType] = useState(initialOrder?.type || initialOrder?.orderType || 'adhoc');
  const [customer, setCustomer] = useState(
    initialOrder?.customerRecord || initialOrder?.customer
      ? {
          value:
            initialOrder.customerId ||
            initialOrder.customerRecord?.id ||
            (typeof initialOrder.customer === 'object' ? initialOrder.customer.id : null),
          label:
            typeof initialOrder.customer === 'string'
              ? initialOrder.customer
              : initialOrder.customer?.name || initialOrder.customerRecord?.name || 'Customer',
          address: formatCustomerAddress(
            initialOrder.customerRecord ||
            (typeof initialOrder.customer === 'object' ? initialOrder.customer : null),
          ),
          record:
            initialOrder.customerRecord ||
            (typeof initialOrder.customer === 'object' ? initialOrder.customer : null),
        }
      : null,
  );

  const [warehouse, setWarehouse] = useState(
    initialOrder?.warehouse
      ? {
          value: initialOrder.warehouse.id,
          label: initialOrder.warehouse.name,
          address: formatWarehouseAddress(initialOrder.warehouse),
          record: initialOrder.warehouse,
        }
      : null,
  );

  const [currency, setCurrency] = useState(initialOrder?.currency || 'INR');
  const [orderDate, setOrderDate] = useState(
    initialOrder?.orderDate || initialOrder?.date
      ? String(initialOrder.orderDate || initialOrder.date).slice(0, 10)
      : getTodayString(),
  );
  const [deliveryDate, setDeliveryDate] = useState(
    initialOrder?.deliveryDate
      ? String(initialOrder.deliveryDate).slice(0, 10)
      : getDefaultDeliveryDate(),
  );
  const [clientPoDate, setClientPoDate] = useState(
    initialOrder?.clientPoDate ? String(initialOrder.clientPoDate).slice(0, 10) : '',
  );
  const [poRefNo, setPoRefNo] = useState(
    initialOrder?.poRefNo || initialOrder?.clientRef || '',
  );
  const [deliveryAddress, setDeliveryAddress] = useState(
    initialOrder?.deliveryAddress || initialOrder?.shippingAddress || '',
  );
  const [deliveryDays, setDeliveryDays] = useState(
    initialOrder?.deliveryDays !== undefined && initialOrder?.deliveryDays !== null
      ? String(initialOrder.deliveryDays)
      : '7',
  );
  const [notes, setNotes] = useState(initialOrder?.note || initialOrder?.notes || '');

  // Lines
  const [lines, setLines] = useState(
    initialOrder?.lines && initialOrder.lines.length > 0
      ? initialOrder.lines.map(mapOrderLine)
      : [
          {
            id: 'line-0',
            productId: null,
            productName: '',
            quantity: 1,
            orderedQuantity: 1,
            invoicedQuantity: 0,
            remainingQuantity: 1,
            unitPrice: 0,
            discount: 0,
            ...lineTaxState([]),
          },
        ],
  );

  // Modals & Pickers
  const [pickerModal, setPickerModal] = useState({
    visible: false,
    title: '',
    relation: null,
    options: null,
    field: null,
    lineId: null,
    params: null,
  });

  const [isDatePickerVisible, setDatePickerVisibility] = useState(false);
  const [activeDateField, setActiveDateField] = useState('orderDate');

  const [invoicesModalVisible, setInvoicesModalVisible] = useState(false);
  const [billsViewMode, setBillsViewMode] = useState('list'); // 'list' | 'grid'
  // Odoo "Create invoices" wizard
  const [invoiceWizardVisible, setInvoiceWizardVisible] = useState(false);
  const [invoiceMethod, setInvoiceMethod] = useState('delivered'); // 'delivered' | 'percentage' | 'fixed'
  const [billMode, setBillMode] = useState('full'); // 'full' | 'partial' (regular invoice)
  const [deductDownPayments, setDeductDownPayments] = useState(true);
  const [downPaymentAmount, setDownPaymentAmount] = useState('');
  const [wizardLines, setWizardLines] = useState([]);
  const [creatingInvoice, setCreatingInvoice] = useState(false);
  const [creatingAction, setCreatingAction] = useState(null); // 'draft' | 'view' | null
  const [submitting, setSubmitting] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Fetch full order if ID provided
  useEffect(() => {
    if (!initialOrderId) return;
    salesApi
      .getOrderDetail(initialOrderId)
      .then(res => {
        if (!res) return;
        setCurrentOrder(res);
        if (res.type || res.orderType) setOrderType(res.type || res.orderType);
        if (res.customer || res.customerRecord) {
          const cust = res.customerRecord || (typeof res.customer === 'object' ? res.customer : null);
          setCustomer({
            value: res.customerId || cust?.id,
            label: typeof res.customer === 'string' ? res.customer : cust?.name || 'Customer',
            address: formatCustomerAddress(cust),
            record: cust,
          });
        }
        if (res.warehouse) {
          setWarehouse({
            value: res.warehouse.id,
            label: res.warehouse.name,
            address: formatWarehouseAddress(res.warehouse),
            record: res.warehouse,
          });
        }
        if (res.orderDate || res.date) {
          setOrderDate(String(res.orderDate || res.date).slice(0, 10));
        }
        if (res.deliveryDate) {
          setDeliveryDate(String(res.deliveryDate).slice(0, 10));
        }
        if (res.clientPoDate) {
          setClientPoDate(String(res.clientPoDate).slice(0, 10));
        }
        if (res.poRefNo || res.clientRef) {
          setPoRefNo(res.poRefNo || res.clientRef);
        }
        if (res.deliveryAddress || res.shippingAddress) {
          setDeliveryAddress(res.deliveryAddress || res.shippingAddress);
        }
        if (res.deliveryDays !== undefined && res.deliveryDays !== null) {
          setDeliveryDays(String(res.deliveryDays));
        }
        if (res.note || res.notes) {
          setNotes(res.note || res.notes);
        }
        if (Array.isArray(res.lines) && res.lines.length > 0) {
          setLines(
            res.lines.map(mapOrderLine),
          );
        }
      })
      .catch(err => console.warn('Failed to fetch sales order:', err));
  }, [initialOrderId]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: isEditing
        ? currentOrder?.soNumber || currentOrder?.name || 'Sales Order'
        : 'New Sales Order',
    });
  }, [navigation, isEditing, currentOrder]);

  // Calculations
  const totals = useMemo(() => {
    let untaxed = 0;
    let discountTotal = 0;
    let taxTotal = 0;

    lines.forEach(l => {
      const qty = Number(l.quantity) || 0;
      const price = Number(l.unitPrice) || 0;
      const base = qty * price;
      const disc = base * ((Number(l.discount) || 0) / 100);
      const sub = base - disc;
      const tx = previewLineTax(l, sub, qty);

      untaxed += sub;
      discountTotal += disc;
      taxTotal += tx;
    });

    return {
      untaxed,
      discount: discountTotal,
      tax: taxTotal,
      total: untaxed + taxTotal,
    };
  }, [lines]);

  // Line Handlers
  const handleAddLine = () => {
    setLines(prev => [
      ...prev,
      {
        id: `line-${Date.now()}`,
        productId: null,
        productName: '',
        quantity: 1,
        unitPrice: 0,
        discount: 0,
        ...lineTaxState([]),
      },
    ]);
  };

  const handleRemoveLine = id => {
    setLines(prev => prev.filter(l => l.id !== id));
  };

  const handleUpdateLineQty = (id, delta) => {
    setLines(prev =>
      prev.map(l => {
        if (l.id !== id) return l;
        const newQty = Math.max(1, (Number(l.quantity) || 1) + delta);
        return { ...l, quantity: Math.round(newQty * 10000) / 10000 };
      }),
    );
  };

  // Typed quantity: digits and one decimal point (e.g. 2.5 kg). Kept as text while
  // typing so "2." or an empty box don't jump; fixed up when the box loses focus.
  const handleTypeLineQty = (id, text) => {
    let cleaned = String(text).replace(',', '.').replace(/[^0-9.]/g, '');
    const dot = cleaned.indexOf('.');
    if (dot !== -1) {
      cleaned = cleaned.slice(0, dot + 1) + cleaned.slice(dot + 1).replace(/\./g, '').slice(0, 4);
    }
    setLines(prev => prev.map(l => (l.id === id ? { ...l, quantity: cleaned } : l)));
  };

  const handleBlurLineQty = id => {
    setLines(prev =>
      prev.map(l => {
        if (l.id !== id) return l;
        const n = Number(l.quantity);
        // Empty or 0 is not a valid order quantity: fall back to 1, like the − button.
        return { ...l, quantity: Number.isFinite(n) && n > 0 ? n : 1 };
      }),
    );
  };

  const handleUpdateLinePrice = (id, priceStr) => {
    setLines(prev =>
      prev.map(l => {
        if (l.id !== id) return l;
        return { ...l, unitPrice: priceStr };
      }),
    );
  };

  const handleUpdateLineDiscount = (id, discStr) => {
    setLines(prev =>
      prev.map(l => {
        if (l.id !== id) return l;
        return { ...l, discount: discStr };
      }),
    );
  };

  /** Customer changed: each product line gets the taxes that fit the new customer's state. */
  const refreshLineTaxes = partnerId => {
    lines.forEach(l => {
      if (!l.productId) return;
      productTaxesApi
        .get(l.productId, orderDate, partnerId)
        .then(res => {
          setLines(prev =>
            prev.map(x =>
              x.id === l.id && x.productId === l.productId ? { ...x, ...lineTaxState(res?.saleTaxes || []) } : x,
            ),
          );
        })
        .catch(() => {});
    });
  };

  const handleClearLineTax = id => {
    setLines(prev =>
      prev.map(l => {
        if (l.id !== id) return l;
        return { ...l, ...lineTaxState([]) };
      }),
    );
  };

  // Date Pickers
  const showDatePicker = field => {
    setActiveDateField(field);
    setDatePickerVisibility(true);
  };

  const hideDatePicker = () => {
    setDatePickerVisibility(false);
  };

  const handleConfirmDate = date => {
    const dStr = date.toISOString().split('T')[0];
    if (activeDateField === 'orderDate') setOrderDate(dStr);
    else if (activeDateField === 'deliveryDate') setDeliveryDate(dStr);
    else if (activeDateField === 'clientPoDate') setClientPoDate(dStr);
    hideDatePicker();
  };

  // Picker Select Handler
  const handlePickerSelect = item => {
    if (!item) {
      setPickerModal(p => ({ ...p, visible: false }));
      return;
    }

    const rec = item.record || item;
    const val = item.value !== undefined ? item.value : (rec?.id !== undefined ? rec.id : item?.id);
    const lbl = item.label || rec?.name || item?.name || '';

    if (pickerModal.field === 'customer') {
      if (!val && !lbl) {
        setCustomer(null);
      } else {
        const addr = formatCustomerAddress(rec);
        setCustomer({
          value: val,
          label: lbl,
          address: addr,
          record: rec,
        });
        if (!deliveryAddress || deliveryAddress === 'No address provided') {
          setDeliveryAddress(addr);
        }
        if (rec?.currency) {
          setCurrency(rec.currency);
        }
        // Odoo: a new customer may change the GST (CGST+SGST vs IGST): refresh line taxes.
        if (val !== customer?.value) refreshLineTaxes(val);
      }
    } else if (pickerModal.field === 'warehouse') {
      if (!val && !lbl) {
        setWarehouse(null);
      } else {
        setWarehouse({
          value: val,
          label: lbl,
          address: formatWarehouseAddress(rec),
          record: rec,
        });
      }
    } else if (pickerModal.field === 'currency') {
      setCurrency(val || lbl || 'INR');
    } else if (pickerModal.field === 'product') {
      const price = Number(rec?.salesPrice ?? rec?.listPrice ?? rec?.costPrice ?? 0);
      const lineId = pickerModal.lineId;
      // Product's own customer taxes right away; replaced below by the HSN taxes for the
      // order date that fit the customer's state (CGST+SGST / IGST).
      const ownTaxes = rec?.salesTaxes?.length ? rec.salesTaxes : rec?.taxes || [];

      setLines(prev =>
        prev.map(l => {
          if (l.id !== lineId) return l;
          return {
            ...l,
            productId: val,
            productName: lbl,
            unitPrice: price > 0 ? price : (l.unitPrice || 0),
            ...lineTaxState(ownTaxes),
          };
        }),
      );

      // HSN code → tax in effect on the order date (falls back to the product's taxes on the server).
      if (val) {
        productTaxesApi
          .get(val, orderDate, customer?.value)
          .then(res => {
            const taxes = res?.saleTaxes || [];
            if (res?.saleNote) Alert.alert('GST', res.saleNote);
            setLines(prev =>
              prev.map(l =>
                // Skip if the user picked another product on this line meanwhile.
                l.id === lineId && l.productId === val ? { ...l, ...lineTaxState(taxes) } : l,
              ),
            );
          })
          .catch(() => {});
      }
    } else if (pickerModal.field === 'lineTax') {
      // Several taxes per line (CGST + SGST): picking a tax adds it, picking it again removes it.
      if (rec || val) {
        setLines(prev =>
          prev.map(l => (l.id !== pickerModal.lineId ? l : toggleLineTax(l, rec || { id: val, name: lbl }))),
        );
      }
    }
    setPickerModal(p => ({ ...p, visible: false }));
  };

  // Save / Update Handler
  const handleSave = async (sendImmediately = false) => {
    if (!customer?.value) {
      Alert.alert('Validation Error', 'Please select a Customer.');
      return;
    }
    if (!warehouse?.value) {
      Alert.alert('Validation Error', 'Please select a Warehouse.');
      return;
    }
    const hasEmptyProduct = lines.some(l => !l.productId && !l.productName);
    if (hasEmptyProduct) {
      Alert.alert('Validation Error', 'Please select a Product for each order line.');
      return;
    }

    const payload = {
      orderType,
      customerId: customer.value,
      warehouseId: warehouse.value,
      currency,
      deliveryAddress: deliveryAddress.trim() || undefined,
      poRefNo: poRefNo.trim() || undefined,
      clientPoDate: clientPoDate ? new Date(clientPoDate).toISOString() : undefined,
      orderDate: new Date(orderDate).toISOString(),
      deliveryDate: new Date(deliveryDate).toISOString(),
      deliveryDays: parseInt(deliveryDays, 10) || 7,
      note: notes.trim() || undefined,
      lines: lines.map(l => ({
        productId: l.productId,
        description: l.productName,
        quantity: Number(l.quantity) || 1,
        unitPrice: Number(l.unitPrice) || 0,
        discount: Number(l.discount) || 0,
        ...lineTaxPayload(l),
      })),
    };

    setSubmitting(true);
    try {
      if (currentOrder?.id) {
        const updated = await salesApi.updateOrder(currentOrder.id, payload);
        if (sendImmediately) {
          await salesApi.sendForApproval(currentOrder.id);
          const fullOrder = await salesApi.getOrderDetail(currentOrder.id);
          setCurrentOrder(fullOrder);
          Alert.alert('Success', `Sales Order ${fullOrder.soNumber || fullOrder.name} updated and sent for approval!`);
        } else {
          setCurrentOrder(updated);
          Alert.alert('Draft Saved', 'Sales Order draft has been updated successfully.');
        }
      } else {
        const created = await salesApi.createOrder(payload);
        if (sendImmediately && created?.id) {
          await salesApi.sendForApproval(created.id);
          const fullOrder = await salesApi.getOrderDetail(created.id);
          setCurrentOrder(fullOrder);
          Alert.alert('Success', `Sales Order ${fullOrder.soNumber || fullOrder.name} created and sent for approval!`);
        } else {
          setCurrentOrder(created);
          Alert.alert('Draft Created', 'Sales Order created as Draft Quotation.');
        }
      }
    } catch (err) {
      Alert.alert('Error', err?.response?.data?.message || err?.message || 'Failed to save Sales Order');
    } finally {
      setSubmitting(false);
    }
  };

  // Send for Approval
  const handleSendForApproval = async () => {
    if (!currentOrder?.id) return;
    setActionLoading(true);
    try {
      await salesApi.sendForApproval(currentOrder.id);
      const updated = await salesApi.getOrderDetail(currentOrder.id);
      setCurrentOrder(updated);
      Alert.alert('Sent for Approval!', `Sales Order ${updated.soNumber || updated.name} submitted for management approval.`);
    } catch (err) {
      Alert.alert('Error', err?.response?.data?.message || 'Failed to send for approval');
    } finally {
      setActionLoading(false);
    }
  };

  // Store a fresh order from the server and refresh the line cards from it
  const applyOrder = order => {
    if (!order) return;
    setCurrentOrder(order);
    if (Array.isArray(order.lines) && order.lines.length > 0) {
      setLines(order.lines.map(mapOrderLine));
    }
  };

  const openInvoice = inv => {
    if (!inv?.id) return;
    navigation.navigate(navigationScreen.CUSTOMER_INVOICE_DETAIL, {
      invoice: inv,
      invoiceId: inv.id,
    });
  };

  // Confirm (Approve) the quotation. This creates the delivery order only;
  // invoices are created afterwards with "Create Invoice" (Odoo flow).
  const handleApproveOrder = async () => {
    if (!currentOrder?.id) return;
    setActionLoading(true);
    try {
      const res = await withGstinWarning(proceed =>
        salesApi.approveOrder(currentOrder.id, { gstinWarningProceed: proceed }),
      );
      if (!res) return;
      applyOrder(res);
      Alert.alert(
        'Sales Order Confirmed',
        `${res.soNumber || res.name} is confirmed.\n\n📦 Delivery Order: ${res?.stockPicking?.name || 'Created'}\n\nNext step: create an invoice (full bill, partial bill or down payment).`,
        [
          { text: 'Later', style: 'cancel' },
          { text: 'Create Invoice', onPress: () => openInvoiceWizard(res) },
        ],
      );
    } catch (err) {
      Alert.alert('Error', err?.response?.data?.message || 'Failed to confirm Sales Order');
    } finally {
      setActionLoading(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Create Invoice wizard (Odoo: "Create invoices")
  //   Regular invoice → Full bill (all remaining) or Partial bill (chosen qty)
  //   Down payment (percentage) / Down payment (fixed amount)
  // ---------------------------------------------------------------------------
  const openInvoiceWizard = (order = currentOrder) => {
    if (!order) return;
    const orderLines = (order.lines || []).map(mapOrderLine);
    setWizardLines(
      orderLines.map(l => ({
        ...l,
        selected: l.qtyToInvoice > 0,
        invoicingQty: l.qtyToInvoice > 0 ? String(l.qtyToInvoice) : '0',
      })),
    );
    setInvoiceMethod('delivered');
    setBillMode('full');
    setDeductDownPayments(true);
    setDownPaymentAmount('');
    setInvoiceWizardVisible(true);
  };

  const toggleWizardLine = id => {
    setWizardLines(prev =>
      prev.map(l => (l.id === id ? { ...l, selected: !l.selected } : l)),
    );
  };

  const setWizardQty = (id, text) => {
    const clean = text.replace(/[^0-9.]/g, '');
    setWizardLines(prev =>
      prev.map(l => (l.id === id ? { ...l, invoicingQty: clean, selected: true } : l)),
    );
  };

  const stepWizardQty = (id, delta) => {
    setWizardLines(prev =>
      prev.map(l => {
        if (l.id !== id) return l;
        const next = Math.min(
          l.qtyToInvoice,
          Math.max(0, (Number(l.invoicingQty) || 0) + delta),
        );
        return { ...l, invoicingQty: String(next), selected: next > 0 };
      }),
    );
  };

  const orderTotal = Number(currentOrder?.amountTotal ?? currentOrder?.totalAmount ?? 0);
  const amountLeftToInvoice = Number(currentOrder?.remainingAmountToInvoice ?? 0);
  const downPaymentBalance = Number(currentOrder?.downPayment?.balanceTotal || 0);

  const wizardPreview = useMemo(() => {
    if (invoiceMethod === 'delivered') {
      let untaxed = 0;
      let tax = 0;
      let qty = 0;
      wizardLines.forEach(l => {
        const q =
          billMode === 'full'
            ? l.qtyToInvoice
            : l.selected
            ? Number(l.invoicingQty) || 0
            : 0;
        if (q <= 0) return;
        const sub = q * l.unitPrice * (1 - (Number(l.discount) || 0) / 100);
        untaxed += sub;
        tax += sub * (Number(l.taxRate) || 0);
        qty += q;
      });
      const gross = untaxed + tax;
      // Server deducts per tax and never below zero; this is the same cap
      const deduction = deductDownPayments ? Math.min(downPaymentBalance, gross) : 0;
      return { untaxed, tax, deduction, total: gross - deduction, qty };
    }
    const v = Number(downPaymentAmount) || 0;
    const total = invoiceMethod === 'percentage' ? (orderTotal * v) / 100 : v;
    return { untaxed: null, tax: null, deduction: 0, total, qty: 0 };
  }, [
    invoiceMethod,
    billMode,
    wizardLines,
    deductDownPayments,
    downPaymentBalance,
    downPaymentAmount,
    orderTotal,
  ]);

  const submitInvoice = async openAfter => {
    if (!currentOrder?.id) return;

    let payload;
    if (invoiceMethod === 'delivered') {
      let chosen = [];
      if (billMode === 'partial') {
        chosen = wizardLines.filter(l => l.selected && Number(l.invoicingQty) > 0);
        if (chosen.length === 0) {
          Alert.alert('Nothing Selected', 'Select at least one product and enter a quantity greater than 0.');
          return;
        }
        const tooMuch = chosen.find(l => Number(l.invoicingQty) > l.qtyToInvoice);
        if (tooMuch) {
          Alert.alert(
            'Quantity Too High',
            `"${tooMuch.productName}": you can invoice at most ${tooMuch.qtyToInvoice} (ordered ${tooMuch.orderedQuantity}, already invoiced ${tooMuch.invoicedQuantity}).`,
          );
          return;
        }
      } else {
        if (wizardPreview.qty <= 0) {
          Alert.alert('Nothing to Invoice', 'All ordered quantities are already invoiced.');
          return;
        }
        chosen = wizardLines.filter(l => l.qtyToInvoice > 0);
      }

      // Check stock availability on "Create Draft Invoice" press
      const shortItems = chosen.filter(l => {
        const reqQty =
          billMode === 'partial'
            ? Number(l.invoicingQty || 0)
            : Number(l.qtyToInvoice || 0);
        return (
          reqQty > 0 &&
          l.onHandQuantity !== undefined &&
          Number(l.onHandQuantity) < reqQty
        );
      });

      if (shortItems.length > 0) {
        const details = shortItems
          .map(l => {
            const req =
              billMode === 'partial'
                ? Number(l.invoicingQty || 0)
                : Number(l.qtyToInvoice || 0);
            return `• ${l.productName}: Available ${l.onHandQuantity ?? 0}, Required ${req}`;
          })
          .join('\n');
        Alert.alert(
          'Stock not available for this action',
          `Cannot create draft invoice because there is insufficient stock in the warehouse:\n\n${details}\n\nPlease add inventory or adjust the invoice quantity.`,
          [{ text: 'OK', style: 'default' }],
        );
        return;
      }

      payload = {
        advancePaymentMethod: 'delivered',
        deductDownPayments,
        ...(billMode === 'partial'
          ? { lines: chosen.map(l => ({ lineId: l.id, quantity: Number(l.invoicingQty) })) }
          : {}),
      };
    } else {
      const v = Number(downPaymentAmount);
      if (!(v > 0)) {
        Alert.alert('Enter Amount', 'Enter the down payment amount.');
        return;
      }
      if (invoiceMethod === 'percentage' && v > 100) {
        Alert.alert('Invalid Percentage', 'The down payment cannot be more than 100%.');
        return;
      }
      if (wizardPreview.total > amountLeftToInvoice + 0.01) {
        Alert.alert(
          'Amount Too High',
          `The down payment (${currency} ${fmtMoney(wizardPreview.total)}) is more than the amount left to invoice (${currency} ${fmtMoney(amountLeftToInvoice)}).`,
        );
        return;
      }
      payload = { advancePaymentMethod: invoiceMethod, amount: v };
    }

    setCreatingInvoice(true);
    setCreatingAction(openAfter ? 'view' : 'draft');
    try {
      const res = await salesApi.createInvoice(currentOrder.id, payload);
      setInvoiceWizardVisible(false);
      applyOrder(res);
      const inv = res?.createdInvoice;
      if (openAfter && inv) {
        openInvoice(inv);
        return;
      }
      Alert.alert(
        'Draft Invoice Created',
        `${DOC_TYPE_LABEL[inv?.documentType] || 'Invoice'} for ${currency} ${fmtMoney(inv?.amountTotal)} is saved as a draft.\n\nValidate it to post it to the ledger.`,
        [
          { text: 'Stay Here', style: 'cancel' },
          { text: 'Open Invoice', onPress: () => openInvoice(inv) },
        ],
      );
    } catch (err) {
      const errMsg =
        err?.response?.data?.message ||
        err?.message ||
        'Failed to create the invoice';
      const isStockError =
        errMsg.toLowerCase().includes('stock not available') ||
        errMsg.toLowerCase().includes('out of stock');

      if (isStockError) {
        const cleanBody = errMsg.replace(
          /^Stock not available for this action:?\s*/i,
          '',
        );
        Alert.alert(
          'Stock not available for this action',
          cleanBody ||
            'There is not enough inventory on hand in the warehouse for this action.',
          [{ text: 'OK', style: 'default' }],
        );
      } else {
        Alert.alert('Could Not Create Invoice', errMsg);
      }
    } finally {
      setCreatingInvoice(false);
      setCreatingAction(null);
    }
  };

  const currentState =
    currentOrder?.state === 'sale' ? 'approved' : currentOrder?.state || 'draft';
  const isConfirmed = currentState === 'approved' || currentState === 'done';
  const linesEditable = !isEditing || currentState === 'draft';
  const invoiceStatus =
    INVOICE_STATUS[currentOrder?.invoiceStatus] || INVOICE_STATUS.no;

  const billsList =
    currentOrder?.customerInvoices && currentOrder.customerInvoices.length > 0
      ? currentOrder.customerInvoices
      : currentOrder?.customerInvoice
      ? [currentOrder.customerInvoice]
      : [];
  const invoiceDocsCount = billsList.filter(b => !b.isCreditNote).length;
  const creditNoteCount = billsList.filter(b => b.isCreditNote).length;

  const renderBillsListItem = ({ item }) => {
    const isCompleted = item.state === 'open' || item.state === 'posted' || item.state === 'paid';
    const linesStr = (item.lines || [])
      .map(l => `${l.product?.name || l.description || 'Product'} (${Number(l.quantity || 1)})`)
      .join(', ');

    return (
      <TouchableOpacity
        style={[styles.invoiceCard, shadows.xs]}
        activeOpacity={0.7}
        onPress={() => {
          setInvoicesModalVisible(false);
          navigation.navigate(navigationScreen.CUSTOMER_INVOICE_DETAIL, {
            invoice: item,
            invoiceId: item.id,
          });
        }}>
        {/* Top: Bill Number + State */}
        <View style={styles.invoiceCardTop}>
          <View style={{ flex: 1, marginRight: spacing.xs }}>
            <Text style={styles.invoiceCardNum}>
              {item.invoiceNumber || 'Draft'}
            </Text>
            <Text
              style={[
                styles.docTypeChip,
                item.isCreditNote && styles.docTypeChipCredit,
                item.isDownPaymentInvoice && styles.docTypeChipDown,
              ]}>
              {DOC_TYPE_LABEL[item.documentType] || 'Invoice'}
            </Text>
            <Text style={styles.invoiceCardDate}>
              📅 Date: {formatDate(item.invoiceDate || item.createdAt) || 'Today'}
              {item.dueDate ? ` · Due: ${formatDate(item.dueDate)}` : ''}
            </Text>
          </View>
          <StateBadge state={item.state} />
        </View>

        {/* Lock / Draft Status Tag */}
        <View
          style={[
            styles.billLockTag,
            isCompleted ? styles.billLockTagCompleted : styles.billLockTagDraft,
          ]}>
          <Text
            style={[
              styles.billLockTagText,
              isCompleted
                ? styles.billLockTagTextCompleted
                : styles.billLockTagTextDraft,
            ]}>
            {isCompleted
              ? '🔒 Completed & Posted to Ledger (Locked / Read-Only)'
              : '✏️ Draft Bill (Can Edit Quantities & Validate)'}
          </Text>
        </View>

        {/* Billed Items Preview */}
        {linesStr ? (
          <View style={styles.billedItemsPreview}>
            <Text style={styles.billedItemsPreviewText} numberOfLines={2}>
              📦 Billed: {linesStr}
            </Text>
          </View>
        ) : null}

        {/* Bottom Amounts */}
        <View style={styles.invoiceCardBottom}>
          <Text style={styles.invoiceCardAmount}>
            Total: {item.isCreditNote ? '− ' : ''}
            {currency} {fmtMoney(item.amountTotal)}
          </Text>
          <Text style={styles.invoiceCardArrow}>
            {isCompleted ? 'View Bill & Voucher ›' : 'Edit / Validate ›'}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderBillsGridCard = ({ item }) => {
    const isCompleted = item.state === 'open' || item.state === 'posted' || item.state === 'paid';
    const linesStr = (item.lines || [])
      .map(l => `${l.product?.name || l.description || 'Product'} (${Number(l.quantity || 1)})`)
      .join(', ');

    return (
      <TouchableOpacity
        style={[styles.invoiceGridCard, shadows.sm]}
        activeOpacity={0.7}
        onPress={() => {
          setInvoicesModalVisible(false);
          navigation.navigate(navigationScreen.CUSTOMER_INVOICE_DETAIL, {
            invoice: item,
            invoiceId: item.id,
          });
        }}>
        <View style={styles.cardHeader}>
          <View style={{ flex: 1, marginRight: spacing.xs }}>
            <Text style={styles.billNumber}>{item.invoiceNumber || 'Draft'}</Text>
            <Text
              style={[
                styles.docTypeChip,
                item.isCreditNote && styles.docTypeChipCredit,
                item.isDownPaymentInvoice && styles.docTypeChipDown,
              ]}>
              {DOC_TYPE_LABEL[item.documentType] || 'Invoice'}
            </Text>
            <Text style={styles.billDate}>
              📅 {formatDate(item.invoiceDate || item.createdAt) || 'Today'}
            </Text>
          </View>
          <StateBadge state={item.state} />
        </View>

        <View
          style={[
            styles.billLockTag,
            isCompleted ? styles.billLockTagCompleted : styles.billLockTagDraft,
            { marginTop: 4 },
          ]}>
          <Text
            style={[
              styles.billLockTagText,
              isCompleted
                ? styles.billLockTagTextCompleted
                : styles.billLockTagTextDraft,
            ]}>
            {isCompleted ? '🔒 Validated & Locked' : '✏️ Draft (Editable)'}
          </Text>
        </View>

        {linesStr ? (
          <View style={[styles.billedItemsPreview, { marginTop: 6 }]}>
            <Text style={styles.billedItemsPreviewText} numberOfLines={2}>
              📦 {linesStr}
            </Text>
          </View>
        ) : null}

        <View style={styles.cardDivider} />

        <View style={styles.cardFooter}>
          <View>
            <Text style={styles.amountLabel}>Total Billed</Text>
            <Text style={styles.amountTotal}>
              {currency}{' '}
              {Number(item.amountTotal || 0).toLocaleString('en-IN', {
                minimumFractionDigits: 2,
              })}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.amountLabel}>Status</Text>
            <Text style={[styles.actionText, { fontSize: 12 }]}>
              {isCompleted ? 'View Ledger ›' : 'Validate ›'}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <ScreenContainer>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        {/* State Banner / Stepper (Exact PO Form Stepper) */}
        {isEditing && (
          <View style={[styles.stepperCard, shadows.sm]}>
            <View style={styles.stepperTop}>
              <Text style={styles.stepperTitle}>
                {currentOrder?.soNumber || currentOrder?.name || 'Sales Order'}
              </Text>
              <StateBadge state={currentState} />
            </View>

            <View style={styles.stepTrack}>
              <View style={[styles.stepDot, styles.stepActive]}>
                <Text style={styles.stepDotNum}>1</Text>
              </View>
              <Text style={styles.stepLabel}>Draft</Text>

              <View
                style={[
                  styles.stepLine,
                  (currentState === 'to_approve' ||
                    currentState === 'sent_for_approval' ||
                    isConfirmed) &&
                    styles.stepLineActive,
                ]}
              />

              <View
                style={[
                  styles.stepDot,
                  (currentState === 'to_approve' ||
                    currentState === 'sent_for_approval' ||
                    isConfirmed) &&
                    styles.stepActive,
                ]}>
                <Text style={styles.stepDotNum}>2</Text>
              </View>
              <Text style={styles.stepLabel}>To Approve</Text>

              <View
                style={[
                  styles.stepLine,
                  isConfirmed && styles.stepLineActive,
                ]}
              />

              <View
                style={[
                  styles.stepDot,
                  isConfirmed && styles.stepActiveSuccess,
                ]}>
                <Text style={styles.stepDotNum}>✓</Text>
              </View>
              <Text style={styles.stepLabel}>
                {currentState === 'done' ? 'Done' : 'Confirmed'}
              </Text>
            </View>

            {/* Invoicing status + smart buttons (Odoo style) */}
            {isConfirmed && (
              <View style={styles.invoiceStatusRow}>
                <Text style={styles.invoiceStatusLabel}>Invoice Status</Text>
                <View style={[styles.invoiceStatusPill, { backgroundColor: invoiceStatus.bg }]}>
                  <Text style={[styles.invoiceStatusText, { color: invoiceStatus.fg }]}>
                    {invoiceStatus.label}
                  </Text>
                </View>
              </View>
            )}

            {isConfirmed && (
              <View style={styles.smartButtonRow}>
                <TouchableOpacity
                  style={styles.smartButton}
                  activeOpacity={0.8}
                  disabled={billsList.length === 0}
                  onPress={() => setInvoicesModalVisible(true)}>
                  <Text style={styles.smartButtonCount}>{invoiceDocsCount}</Text>
                  <Text style={styles.smartButtonLabel}>
                    Invoices{creditNoteCount ? ` · ${creditNoteCount} CN` : ''}
                  </Text>
                </TouchableOpacity>
                <View style={styles.smartButton}>
                  <Text style={styles.smartButtonCount}>
                    {currency} {fmtMoney(currentOrder?.totalInvoicedAmount)}
                  </Text>
                  <Text style={styles.smartButtonLabel}>
                    Invoiced of {currency} {fmtMoney(orderTotal)}
                  </Text>
                </View>
              </View>
            )}

            {isConfirmed && downPaymentBalance > 0.005 && (
              <Text style={styles.downPaymentNote}>
                Down payments not yet deducted: {currency} {fmtMoney(downPaymentBalance)}
              </Text>
            )}

            {currentState === 'approved' && currentOrder?.canCreateInvoice && (
              <TouchableOpacity
                style={styles.linkedBillBtn}
                activeOpacity={0.85}
                onPress={() => openInvoiceWizard()}>
                <Text style={styles.linkedBillBtnText}>🧾 Create Invoice ›</Text>
              </TouchableOpacity>
            )}

            {/* Linked Delivery Order & Goods Dispatch */}
            {currentOrder?.stockPicking && (
              <View style={styles.linkedReceiptBox}>
                <View style={styles.linkedReceiptHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.linkedReceiptTitle}>
                      📦 Outgoing Delivery: {currentOrder.stockPicking.name}
                    </Text>
                    <Text style={styles.linkedReceiptSub}>
                      Origin: {currentOrder.warehouse?.name || 'Warehouse'} ➔ Customer
                    </Text>
                  </View>
                  <StateBadge state={currentOrder.stockPicking.state} />
                </View>

                {currentOrder.stockPicking.state === 'done' ? (
                  <View style={styles.receiptDoneBanner}>
                    <Text style={styles.receiptDoneBannerText}>
                      ✓ Goods Delivered & Warehouse Stock Updated
                    </Text>
                  </View>
                ) : currentState === 'approved' ? (
                  // No "Deliver Goods" button: the server delivers as soon as
                  // every ordered item is invoiced and the invoices are validated.
                  <View style={[styles.btnReceiveGoods, styles.btnReceiveGoodsLocked]}>
                    <Text style={[styles.btnReceiveGoodsText, styles.btnReceiveGoodsTextLocked]}>
                      🚚 Goods are delivered automatically once all items are invoiced & validated
                    </Text>
                  </View>
                ) : null}
              </View>
            )}
          </View>
        )}

        {/* 1. ORDER TYPE SELECTOR */}
        <View style={[styles.card, shadows.sm]}>
          <Text style={styles.cardSectionTitle}>SALE ORDER TYPE</Text>
          <View style={styles.typeSegmentRow}>
            {ORDER_TYPES.map(t => {
              const active = orderType === t.key;
              return (
                <TouchableOpacity
                  key={t.key}
                  style={[styles.typeBtn, active && styles.typeBtnActive]}
                  onPress={() => setOrderType(t.key)}
                  activeOpacity={0.8}>
                  <Text style={[styles.typeText, active && styles.typeTextActive]}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={styles.typeHelpText}>
            💡 {ORDER_TYPES.find(t => t.key === orderType)?.desc}
          </Text>
        </View>

        {/* 2. CORE DETAILS: Customer, Warehouse */}
        <View style={[styles.card, shadows.sm]}>
          <Text style={styles.cardSectionTitle}>SALE PARTNERS & LOCATIONS</Text>

          {/* Customer */}
          <Text style={styles.inputLabel}>Customer *</Text>
          <TouchableOpacity
            style={styles.pickerTrigger}
            onPress={() =>
              setPickerModal({
                visible: true,
                title: 'Select Customer',
                relation: 'customers',
                field: 'customer',
              })
            }>
            <Text style={customer?.label ? styles.pickerTriggerText : styles.pickerPlaceholder}>
              {customer?.label || 'Select Customer...'}
            </Text>
            <Text style={styles.triggerChevron}>⌄</Text>
          </TouchableOpacity>

          {customer?.address ? (
            <View style={styles.addressBox}>
              <Text style={styles.addressBoxTitle}>Customer Address:</Text>
              <Text style={styles.addressBoxContent}>{customer.address}</Text>
            </View>
          ) : null}

          {/* Deliver From Warehouse */}
          <Text style={[styles.inputLabel, { marginTop: spacing.md }]}>
            Warehouse (Dispatch Location) *
          </Text>
          <TouchableOpacity
            style={styles.pickerTrigger}
            onPress={() =>
              setPickerModal({
                visible: true,
                title: 'Select Warehouse',
                relation: 'warehouses',
                field: 'warehouse',
              })
            }>
            <Text style={warehouse?.label ? styles.pickerTriggerText : styles.pickerPlaceholder}>
              {warehouse?.label || 'Select Warehouse...'}
            </Text>
            <Text style={styles.triggerChevron}>⌄</Text>
          </TouchableOpacity>
          {warehouse?.address ? (
            <View style={styles.addressBox}>
              <Text style={styles.addressBoxTitle}>Warehouse Address:</Text>
              <Text style={styles.addressBoxContent}>{warehouse.address}</Text>
            </View>
          ) : null}

          {/* Delivery Address (Destination) */}
          <Text style={[styles.inputLabel, { marginTop: spacing.md }]}>
            Delivery Address (Destination)
          </Text>
          <TextInput
            style={[styles.textInput, { minHeight: 44 }]}
            multiline
            placeholder="Client delivery destination address..."
            placeholderTextColor={colors.textMuted}
            value={deliveryAddress}
            onChangeText={setDeliveryAddress}
          />

          {/* Client PO Ref & Date */}
          <View style={[styles.rowTwo, { marginTop: spacing.sm }]}>
            <View style={styles.colHalf}>
              <Text style={styles.inputLabel}>Client PO Ref #</Text>
              <TextInput
                style={styles.textInput}
                placeholder="PO/Ref Number"
                placeholderTextColor={colors.textMuted}
                value={poRefNo}
                onChangeText={setPoRefNo}
              />
            </View>

            <TouchableOpacity
              style={styles.colHalf}
              onPress={() => showDatePicker('clientPoDate')}
              activeOpacity={0.7}>
              <Text style={styles.inputLabel}>Client PO Date</Text>
              <View style={styles.pickerTrigger}>
                <Text style={styles.pickerTriggerText}>
                  {clientPoDate ? formatDate(clientPoDate) : 'Select Date'}
                </Text>
                <Text style={{ fontSize: 14 }}>📅</Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* 3. DATES & CURRENCY */}
        <View style={[styles.card, shadows.sm]}>
          <Text style={styles.cardSectionTitle}>ORDER SCHEDULE & INVOICING</Text>

          <View style={styles.rowTwo}>
            <TouchableOpacity
              style={styles.colHalf}
              onPress={() => showDatePicker('orderDate')}
              activeOpacity={0.7}>
              <Text style={styles.inputLabel}>Order Date</Text>
              <View style={styles.pickerTrigger}>
                <Text style={styles.pickerTriggerText}>{formatDate(orderDate) || 'Select Date'}</Text>
                <Text style={{ fontSize: 14 }}>📅</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.colHalf}
              onPress={() => showDatePicker('deliveryDate')}
              activeOpacity={0.7}>
              <Text style={styles.inputLabel}>Delivery Date</Text>
              <View style={styles.pickerTrigger}>
                <Text style={styles.pickerTriggerText}>{formatDate(deliveryDate) || 'Select Date'}</Text>
                <Text style={{ fontSize: 14 }}>📅</Text>
              </View>
            </TouchableOpacity>
          </View>

          <View style={[styles.rowTwo, { marginTop: spacing.sm }]}>
            <View style={styles.colHalf}>
              <Text style={styles.inputLabel}>Delivery Days</Text>
              <TextInput
                style={styles.textInput}
                keyboardType="numeric"
                value={deliveryDays}
                onChangeText={setDeliveryDays}
                placeholder="7"
              />
            </View>

            <View style={styles.colHalf}>
              <Text style={styles.inputLabel}>Currency</Text>
              <TouchableOpacity
                style={styles.pickerTrigger}
                onPress={() =>
                  setPickerModal({
                    visible: true,
                    title: 'Select Currency',
                    options: CURRENCIES,
                    field: 'currency',
                  })
                }>
                <Text style={styles.pickerTriggerText}>{currency}</Text>
                <Text style={styles.triggerChevron}>⌄</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* 4. PRODUCTS & ORDER LINES (Exact PO Form) */}
        <View style={[styles.card, shadows.sm]}>
          <View style={styles.linesHeaderRow}>
            <Text style={styles.cardSectionTitle}>ORDER PRODUCTS & QUANTITIES</Text>
            {linesEditable && (
              <TouchableOpacity style={styles.addLineBtn} onPress={handleAddLine}>
                <Text style={styles.addLineBtnText}>+ Add Item</Text>
              </TouchableOpacity>
            )}
          </View>

          {lines.map((l, index) => {
            const lineSubtotal = (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0);
            const lineDisc = lineSubtotal * ((Number(l.discount) || 0) / 100);
            const lineTaxable = lineSubtotal - lineDisc;
            const lineTaxAmount = previewLineTax(l, lineTaxable, l.quantity);

            if (!linesEditable) {
              const done = l.qtyToInvoice <= 0;
              return (
                <View key={l.id} style={styles.lineCard}>
                  <View style={styles.lineTop}>
                    <Text style={styles.lineIndex}>#{index + 1}</Text>
                    <Text style={[styles.productSelectText, { flex: 1 }]} numberOfLines={2}>
                      {l.productName}
                    </Text>
                    <Text style={styles.roLineAmount}>
                      {currency} {fmtMoney(lineTaxable + lineTaxAmount)}
                    </Text>
                  </View>
                  <Text style={styles.roLineMeta}>
                    {l.quantity} {l.uom} × {currency} {fmtMoney(l.unitPrice)}
                    {Number(l.discount) > 0 ? `  •  Disc ${Number(l.discount)}%` : ""}
                    {l.taxName ? `  •  ${l.taxName}` : ""}
                  </Text>
                  {isConfirmed && (
                    <View style={styles.qtyStatsRow}>
                      <View style={styles.qtyStat}>
                        <Text style={styles.qtyStatLabel}>Ordered</Text>
                        <Text style={styles.qtyStatValue}>{l.orderedQuantity}</Text>
                      </View>
                      <View style={styles.qtyStat}>
                        <Text style={styles.qtyStatLabel}>Delivered</Text>
                        <Text style={styles.qtyStatValue}>{l.deliveredQuantity}</Text>
                      </View>
                      <View style={styles.qtyStat}>
                        <Text style={styles.qtyStatLabel}>Invoiced</Text>
                        <Text style={styles.qtyStatValue}>{l.invoicedQuantity}</Text>
                      </View>
                      <View style={styles.qtyStat}>
                        <Text style={styles.qtyStatLabel}>To Invoice</Text>
                        <Text
                          style={[
                            styles.qtyStatValue,
                            { color: done ? "#15803D" : "#B45309" },
                          ]}>
                          {done ? "✓ 0" : l.qtyToInvoice}
                        </Text>
                      </View>
                    </View>
                  )}
                </View>
              );
            }

            return (
              <View key={l.id} style={styles.lineCard}>
                <View style={styles.lineTop}>
                  <Text style={styles.lineIndex}>#{index + 1}</Text>
                  <TouchableOpacity
                    style={styles.productSelectTrigger}
                    onPress={() =>
                      setPickerModal({
                        visible: true,
                        title: 'Select Product from Catalog',
                        relation: 'products',
                        field: 'product',
                        lineId: l.id,
                      })
                    }>
                    <Text
                      style={
                        l.productName
                          ? styles.productSelectText
                          : styles.productSelectPlaceholder
                      }
                      numberOfLines={1}>
                      {l.productName || 'Select Product...'}
                    </Text>
                    <Text style={styles.triggerChevron}>⌄</Text>
                  </TouchableOpacity>


                  {lines.length > 1 && (
                    <TouchableOpacity
                      onPress={() => handleRemoveLine(l.id)}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                      <Text style={styles.deleteIcon}>✕</Text>
                    </TouchableOpacity>
                  )}
                </View>

                <View style={styles.lineControlsRow}>
                  {/* Qty Stepper */}
                  <View style={styles.qtyControl}>
                    <Text style={styles.controlLabel}>Qty</Text>
                    <View style={styles.stepperBox}>
                      <TouchableOpacity
                        style={styles.stepBtn}
                        onPress={() => handleUpdateLineQty(l.id, -1)}>
                        <Text style={styles.stepBtnText}>−</Text>
                      </TouchableOpacity>
                      <TextInput
                        style={styles.qtyInput}
                        keyboardType="decimal-pad"
                        value={String(l.quantity ?? '')}
                        onChangeText={val => handleTypeLineQty(l.id, val)}
                        onBlur={() => handleBlurLineQty(l.id)}
                        selectTextOnFocus
                        maxLength={10}
                        accessibilityLabel="Quantity"
                      />
                      <TouchableOpacity
                        style={styles.stepBtn}
                        onPress={() => handleUpdateLineQty(l.id, 1)}>
                        <Text style={styles.stepBtnText}>+</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Unit Price Input */}
                  <View style={styles.priceControl}>
                    <Text style={styles.controlLabel}>Unit Price ({currency})</Text>
                    <TextInput
                      style={styles.priceInput}
                      keyboardType="numeric"
                      value={String(l.unitPrice)}
                      onChangeText={val => handleUpdateLinePrice(l.id, val)}
                    />
                  </View>

                  {/* Discount % Input */}
                  <View style={styles.discountControl}>
                    <Text style={styles.controlLabel}>Disc %</Text>
                    <TextInput
                      style={styles.priceInput}
                      keyboardType="numeric"
                      value={String(l.discount || 0)}
                      onChangeText={val => handleUpdateLineDiscount(l.id, val)}
                    />
                  </View>

                  {/* Subtotal */}
                  <View style={styles.subtotalControl}>
                    <Text style={styles.controlLabel}>Subtotal</Text>
                    <Text style={styles.subtotalVal}>
                      ₹{(lineTaxable + lineTaxAmount).toFixed(2)}
                    </Text>
                  </View>
                </View>

                {/* Tax Selector Row */}
                <View style={styles.lineTaxRow}>
                  <Text style={styles.controlLabel}>Tax</Text>
                  {l.taxId ? (
                    <View style={styles.selectedTaxBadge}>
                      <TouchableOpacity
                        style={styles.taxBadgeContent}
                        onPress={() =>
                          setPickerModal({
                            visible: true,
                            title: 'Select Tax',
                            relation: 'taxes',
                            field: 'lineTax',
                            lineId: l.id,
                            params: { typeTaxUse: 'sale' },
                          })
                        }>
                        <Text style={styles.selectedTaxText}>
                          🧾 {lineTaxLabel(l)}  ＋ add / remove
                        </Text>
                        <Text style={styles.selectedTaxSub}>
                          +{currency} {lineTaxAmount.toFixed(2)}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => handleClearLineTax(l.id)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        style={styles.clearTaxBtn}>
                        <Text style={styles.clearTaxBtnText}>✕</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <TouchableOpacity
                      style={styles.taxSelectBtn}
                      onPress={() =>
                        setPickerModal({
                          visible: true,
                          title: 'Select Tax',
                          relation: 'taxes',
                          field: 'lineTax',
                          lineId: l.id,
                          params: { typeTaxUse: 'sale' },
                        })
                      }>
                      <Text style={styles.taxSelectBtnText}>+ Select Taxes (None)</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          })}

          {/* Grand Totals */}
          <View style={styles.totalsBox}>
            <View style={styles.totalRow}>
              <Text style={styles.totalRowLabel}>Untaxed Amount:</Text>
              <Text style={styles.totalRowValue}>
                {currency} {totals.untaxed.toFixed(2)}
              </Text>
            </View>
            {totals.discount > 0 && (
              <View style={styles.totalRow}>
                <Text style={[styles.totalRowLabel, { color: '#059669' }]}>Total Discount:</Text>
                <Text style={[styles.totalRowValue, { color: '#059669' }]}>
                  -{currency} {totals.discount.toFixed(2)}
                </Text>
              </View>
            )}
            <View style={styles.totalRow}>
              <Text style={styles.totalRowLabel}>Tax Amount (GST):</Text>
              <Text style={styles.totalRowValue}>
                {currency} {totals.tax.toFixed(2)}
              </Text>
            </View>
            <View style={[styles.totalRow, styles.totalRowGrand]}>
              <Text style={styles.grandTotalLabel}>Total Amount:</Text>
              <Text style={styles.grandTotalValue}>
                {currency} {totals.total.toFixed(2)}
              </Text>
            </View>
          </View>
        </View>

        {/* 5. NOTES */}
        <View style={[styles.card, shadows.sm]}>
          <Text style={styles.cardSectionTitle}>TERMS & INTERNAL NOTES</Text>
          <TextInput
            style={styles.notesInput}
            multiline
            numberOfLines={3}
            placeholder="Add payment terms, dispatch instructions, or customer notes..."
            value={notes}
            onChangeText={setNotes}
          />
        </View>

        {/* ACTION BUTTONS (Exact PO Form Actions) */}
        <View style={styles.footerActions}>
          {!isEditing && (
            <View style={{ gap: spacing.sm }}>
              <Button
                title="Create Sales Order"
                loading={submitting}
                onPress={() => handleSave(false)}
              />
              <Button
                title="Save & Send for Approval →"
                variant="outline"
                loading={submitting}
                onPress={() => handleSave(true)}
              />
            </View>
          )}

          {isEditing && currentState === 'draft' && (
            <View style={{ gap: spacing.sm }}>
              <Button
                title="Send for Approval →"
                loading={actionLoading}
                onPress={handleSendForApproval}
              />
              <Button
                title="Save Draft Changes"
                variant="outline"
                loading={submitting}
                onPress={() => handleSave(false)}
              />
            </View>
          )}

          {isEditing && (currentState === 'to_approve' || currentState === 'sent_for_approval') && (
            <View style={{ gap: spacing.sm }}>
              {/* Only draft quotations can be edited, so no "Save" here */}
              <Button
                title="Approve & Confirm Order ✓"
                variant="secondary"
                loading={actionLoading}
                onPress={handleApproveOrder}
              />
            </View>
          )}

          {isEditing && currentState === 'approved' && (
            <View style={{ gap: spacing.sm }}>
              {currentOrder?.canCreateInvoice ? (
                <Button
                  title="🧾 Create Invoice"
                  variant="primary"
                  loading={creatingInvoice}
                  onPress={() => openInvoiceWizard()}
                />
              ) : (
                <View style={styles.receiptDoneBanner}>
                  <Text style={styles.receiptDoneBannerText}>
                    ✓ Fully Invoiced
                  </Text>
                </View>
              )}
            </View>
          )}

          {isEditing && currentState === 'done' && (
            <View style={styles.receiptDoneBanner}>
              <Text style={styles.receiptDoneBannerText}>
                ✓ Done — invoiced and delivered
              </Text>
            </View>
          )}
        </View>
      </ScrollView>

      {/* All Linked Customer Invoices Modal with List & Grid Mode */}
      <Modal
        visible={invoicesModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setInvoicesModalVisible(false)}>
        <SafeAreaView style={styles.modalSafe} edges={['top', 'bottom', 'left', 'right']}>
          {/* Modal Header */}
          <View style={styles.modalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalHeaderTitle}>
                Customer Bills ({billsList.length})
              </Text>
              <Text style={styles.modalSubtitle}>
                {currentOrder?.soNumber || currentOrder?.name || 'Sales Order'} • Linked Customer Bills
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setInvoicesModalVisible(false)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Text style={styles.modalCloseText}>✕ Done</Text>
            </TouchableOpacity>
          </View>

          {/* SO Invoicing Progress Banner */}
          <View style={styles.soBillingProgressCard}>
            <View style={styles.soProgressRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.soProgressTitle}>INVOICED (NET OF CREDIT NOTES)</Text>
                <Text style={styles.soProgressAmount}>
                  Billed: {currency}{' '}
                  {Number(currentOrder?.totalInvoicedAmount || 0).toLocaleString(
                    'en-IN',
                    { minimumFractionDigits: 2 },
                  )}{' '}
                  / {currency}{' '}
                  {Number(
                    currentOrder?.amountTotal || currentOrder?.totalAmount || 0,
                  ).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </Text>
              </View>
              <View>
                {currentOrder?.isFullyInvoiced ? (
                  <View style={styles.badgeDone}>
                    <Text style={styles.badgeDoneText}>✓ Fully Invoiced</Text>
                  </View>
                ) : (
                  <View style={styles.badgePending}>
                    <Text style={styles.badgePendingText}>
                      Rem: {currency}{' '}
                      {Number(
                        currentOrder?.remainingAmountToInvoice || 0,
                      ).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                      })}
                    </Text>
                  </View>
                )}
              </View>
            </View>
          </View>

          {/* View Mode Toggle Row */}
          <View style={styles.modalViewToggleRow}>
            <Text style={styles.modalViewCount}>
              {billsList.length}{' '}
              {billsList.length === 1 ? 'Customer Bill' : 'Customer Bills'}
            </Text>
            <View style={styles.toggleButtonGroup}>
              <TouchableOpacity
                style={[
                  styles.viewToggleBtn,
                  billsViewMode === 'list' && styles.viewToggleBtnActive,
                ]}
                onPress={() => setBillsViewMode('list')}>
                <Text
                  style={[
                    styles.viewToggleBtnText,
                    billsViewMode === 'list' && styles.viewToggleBtnTextActive,
                  ]}>
                  ☰ List
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.viewToggleBtn,
                  billsViewMode === 'grid' && styles.viewToggleBtnActive,
                ]}
                onPress={() => setBillsViewMode('grid')}>
                <Text
                  style={[
                    styles.viewToggleBtnText,
                    billsViewMode === 'grid' && styles.viewToggleBtnTextActive,
                  ]}>
                  ⊞ Grid
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <FlatList
            key={billsViewMode}
            data={billsList}
            keyExtractor={item => String(item.id)}
            contentContainerStyle={
              billsViewMode === 'list'
                ? styles.invoicesListContainer
                : styles.invoicesGridContainer
            }
            renderItem={
              billsViewMode === 'list' ? renderBillsListItem : renderBillsGridCard
            }
            ListFooterComponent={
              <View style={{ marginTop: spacing.md, paddingBottom: spacing.xl * 2 }}>
                {currentOrder?.canCreateInvoice ? (
                  <View style={styles.modalCreateNextBox}>
                    <Text style={styles.modalCreateNextTitle}>
                      Items Left to Invoice
                    </Text>
                    <Text style={styles.modalCreateNextDesc}>
                      Some ordered quantities are not invoiced yet.
                    </Text>
                    <Button
                      title="🧾 Create Invoice"
                      variant="primary"
                      onPress={() => {
                        setInvoicesModalVisible(false);
                        openInvoiceWizard();
                      }}
                    />
                  </View>
                ) : currentOrder?.isFullyInvoiced ? (
                  <View style={styles.modalCompleteBox}>
                    <Text style={styles.modalCompleteTitle}>
                      ✓ All Items Fully Invoiced
                    </Text>
                    <Text style={styles.modalCompleteDesc}>
                      Every ordered quantity is invoiced. To bill less, open an invoice and create a credit note.
                    </Text>
                  </View>
                ) : null}
              </View>
            }
          />
        </SafeAreaView>
      </Modal>

      {/* Create Invoice wizard (Odoo "Create invoices") */}
      <Modal
        visible={invoiceWizardVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setInvoiceWizardVisible(false)}>
        <SafeAreaView style={styles.modalSafe} edges={['top', 'bottom', 'left', 'right']}>
          <View style={styles.modalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalHeaderTitle}>Create Invoice</Text>
              <Text style={styles.modalSubtitle}>
                {currentOrder?.soNumber || currentOrder?.name || 'Sales Order'} • Left to invoice:{' '}
                {currency} {fmtMoney(amountLeftToInvoice)}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setInvoiceWizardVisible(false)}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
              <Text style={styles.modalCloseText}>✕ Close</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={styles.wizardScroll}
            keyboardShouldPersistTaps="handled">
            {/* 1. What to invoice */}
            <Text style={styles.wizardSectionTitle}>CREATE INVOICE</Text>
            {[
              {
                key: 'delivered',
                label: 'Regular invoice',
                desc: 'Bill the products on the order: all remaining quantities, or only some.',
              },
              // {
              //   key: 'percentage',
              //   label: 'Down payment (percentage)',
              //   desc: 'Advance invoice for a % of the order total. Deducted from later invoices.',
              // },
              // {
              //   key: 'fixed',
              //   label: 'Down payment (fixed amount)',
              //   desc: 'Advance invoice for a fixed amount (tax included). Deducted later.',
              // },
            ].map(opt => {
              const active = invoiceMethod === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[styles.methodOption, active && styles.methodOptionActive]}
                  activeOpacity={0.8}
                  onPress={() => setInvoiceMethod(opt.key)}>
                  <View style={[styles.radioOuter, active && styles.radioOuterActive]}>
                    {active && <View style={styles.radioInner} />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.methodLabel}>{opt.label}</Text>
                    <Text style={styles.methodDesc}>{opt.desc}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}

            {/* 2a. Regular invoice: full or partial bill */}
            {invoiceMethod === 'delivered' && (
              <>
                <View style={styles.billModeRow}>
                  {[
                    { key: 'full', label: 'Full Bill', sub: 'All remaining qty' },
                    { key: 'partial', label: 'Partial Bill', sub: 'Choose qty' },
                  ].map(m => {
                    const active = billMode === m.key;
                    return (
                      <TouchableOpacity
                        key={m.key}
                        style={[styles.billModeBtn, active && styles.billModeBtnActive]}
                        activeOpacity={0.8}
                        onPress={() => setBillMode(m.key)}>
                        <Text style={[styles.billModeText, active && styles.billModeTextActive]}>
                          {m.label}
                        </Text>
                        <Text style={[styles.billModeSub, active && styles.billModeTextActive]}>
                          {m.sub}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {wizardLines.map(item => {
                  const nothingLeft = item.qtyToInvoice <= 0;
                  const selected = billMode === 'full' ? !nothingLeft : item.selected && !nothingLeft;
                  const qtyNow =
                    billMode === 'full' ? item.qtyToInvoice : Number(item.invoicingQty) || 0;
                  const lineTotal =
                    qtyNow *
                    item.unitPrice *
                    (1 - (Number(item.discount) || 0) / 100) *
                    (1 + (Number(item.taxRate) || 0));

                  return (
                    <View
                      key={item.id}
                      style={[
                        styles.partialCard,
                        selected && styles.partialCardSelected,
                        nothingLeft && styles.partialCardDisabled,
                      ]}>
                      <View style={styles.partialCardHeader}>
                        {billMode === 'partial' && (
                          <TouchableOpacity
                            style={[
                              styles.partialCheckbox,
                              selected && styles.partialCheckboxActive,
                              nothingLeft && styles.partialCheckboxDisabled,
                            ]}
                            disabled={nothingLeft}
                            onPress={() => toggleWizardLine(item.id)}>
                            <Text style={styles.partialCheckboxTick}>{selected ? '✓' : ''}</Text>
                          </TouchableOpacity>
                        )}
                        <View style={{ flex: 1, marginLeft: billMode === 'partial' ? spacing.sm : 0 }}>
                          <Text style={styles.partialProductName} numberOfLines={1}>
                            {item.productName}
                          </Text>
                          <Text style={styles.partialUomText}>
                            {currency} {fmtMoney(item.unitPrice)} / {item.uom}
                            {Number(item.discount) > 0 ? ` • Disc ${Number(item.discount)}%` : ''}
                            {item.taxName ? ` • ${item.taxName}` : ''}
                          </Text>
                        </View>
                        {nothingLeft ? (
                          <View style={styles.badgeDone}>
                            <Text style={styles.badgeDoneText}>✓ Invoiced</Text>
                          </View>
                        ) : (
                          <Text style={styles.partialLineTotalValue}>
                            {currency} {fmtMoney(lineTotal)}
                          </Text>
                        )}
                      </View>

                      <View style={styles.partialStatsRow}>
                        <View style={styles.partialStatCol}>
                          <Text style={styles.partialStatLabel}>Ordered</Text>
                          <Text style={styles.partialStatValue}>{item.orderedQuantity}</Text>
                        </View>
                        <View style={styles.partialStatDivider} />
                        <View style={styles.partialStatCol}>
                          <Text style={styles.partialStatLabel}>Invoiced</Text>
                          <Text style={styles.partialStatValue}>{item.invoicedQuantity}</Text>
                        </View>
                        <View style={styles.partialStatDivider} />
                        <View style={styles.partialStatCol}>
                          <Text style={styles.partialStatLabel}>To Invoice</Text>
                          <Text style={[styles.partialStatValue, { color: nothingLeft ? '#059669' : '#B45309' }]}>
                            {item.qtyToInvoice}
                          </Text>
                        </View>
                      </View>

                      {item.onHandQuantity !== undefined && !nothingLeft && (
                        <View style={styles.wizardStockRow}>
                          <View
                            style={[
                              styles.wizardStockBadge,
                              Number(item.onHandQuantity) <
                              (billMode === 'full'
                                ? item.qtyToInvoice
                                : Number(item.invoicingQty || 0))
                                ? styles.wizardStockBadgeShort
                                : styles.wizardStockBadgeOk,
                            ]}>
                            <Text
                              style={[
                                styles.wizardStockBadgeText,
                                Number(item.onHandQuantity) <
                                (billMode === 'full'
                                  ? item.qtyToInvoice
                                  : Number(item.invoicingQty || 0))
                                  ? styles.wizardStockBadgeShortText
                                  : styles.wizardStockBadgeOkText,
                              ]}>
                              {Number(item.onHandQuantity) <
                              (billMode === 'full'
                                ? item.qtyToInvoice
                                : Number(item.invoicingQty || 0))
                                ? `⚠️ Stock: ${item.onHandQuantity} available (Insufficient)`
                                : `✓ Stock: ${item.onHandQuantity} available`}
                            </Text>
                          </View>
                        </View>
                      )}

                      {billMode === 'partial' && selected && (
                        <View style={styles.partialInputSection}>
                          <View style={styles.wizardQtyHeader}>
                            <Text style={styles.partialInputLabel}>Quantity to invoice now</Text>
                            <TouchableOpacity
                              style={styles.cartMaxBtn}
                              onPress={() => setWizardQty(item.id, String(item.qtyToInvoice))}>
                              <Text style={styles.cartMaxBtnText}>Max ({item.qtyToInvoice})</Text>
                            </TouchableOpacity>
                          </View>
                          <View style={styles.partialQtyRow}>
                            <TouchableOpacity
                              style={styles.qtyStepBtn}
                              onPress={() => stepWizardQty(item.id, -1)}>
                              <Text style={styles.qtyStepBtnText}>-</Text>
                            </TouchableOpacity>
                            <TextInput
                              style={styles.partialQtyInput}
                              keyboardType="numeric"
                              value={item.invoicingQty}
                              onChangeText={txt => setWizardQty(item.id, txt)}
                              selectTextOnFocus
                            />
                            <TouchableOpacity
                              style={styles.qtyStepBtn}
                              onPress={() => stepWizardQty(item.id, 1)}>
                              <Text style={styles.qtyStepBtnText}>+</Text>
                            </TouchableOpacity>
                          </View>
                          {Number(item.invoicingQty) > item.qtyToInvoice && (
                            <Text style={styles.wizardError}>
                              Only {item.qtyToInvoice} left to invoice
                            </Text>
                          )}
                        </View>
                      )}
                    </View>
                  );
                })}

                {downPaymentBalance > 0.005 && (
                  <TouchableOpacity
                    style={styles.checkboxRow}
                    activeOpacity={0.8}
                    onPress={() => setDeductDownPayments(v => !v)}>
                    <View
                      style={[
                        styles.partialCheckbox,
                        deductDownPayments && styles.partialCheckboxActive,
                      ]}>
                      <Text style={styles.partialCheckboxTick}>
                        {deductDownPayments ? '✓' : ''}
                      </Text>
                    </View>
                    <Text style={styles.checkboxLabel}>
                      Deduct down payments ({currency} {fmtMoney(downPaymentBalance)} available)
                    </Text>
                  </TouchableOpacity>
                )}
              </>
            )}

            {/* 2b. Down payment amount */}
            {invoiceMethod !== 'delivered' && (
              <View style={styles.dpBox}>
                <Text style={styles.partialInputLabel}>
                  {invoiceMethod === 'percentage'
                    ? 'Down payment (% of order total)'
                    : `Down payment amount (${currency}, tax included)`}
                </Text>
                <View style={styles.dpInputRow}>
                  <TextInput
                    style={styles.dpInput}
                    keyboardType="numeric"
                    placeholder={invoiceMethod === 'percentage' ? 'e.g. 30' : 'e.g. 50000'}
                    placeholderTextColor={colors.textMuted}
                    value={downPaymentAmount}
                    onChangeText={t => setDownPaymentAmount(t.replace(/[^0-9.]/g, ''))}
                  />
                  <Text style={styles.dpSuffix}>
                    {invoiceMethod === 'percentage' ? '%' : currency}
                  </Text>
                </View>
                {invoiceMethod === 'percentage' && (
                  <View style={styles.dpChipsRow}>
                    {[10, 25, 30, 50].map(p => (
                      <TouchableOpacity
                        key={p}
                        style={styles.dpChip}
                        onPress={() => setDownPaymentAmount(String(p))}>
                        <Text style={styles.dpChipText}>{p}%</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
                <Text style={styles.methodDesc}>
                  Order total {currency} {fmtMoney(orderTotal)} • Left to invoice {currency}{' '}
                  {fmtMoney(amountLeftToInvoice)}. Tax is split the same way as on the order lines.
                </Text>
              </View>
            )}

            {/* 3. Summary */}
            <View style={styles.partialFooterSummary}>
              <View style={styles.summaryHeader}>
                <Text style={styles.summaryHeaderTitle}>Invoice Summary</Text>
                {wizardPreview.qty > 0 && (
                  <View style={styles.summaryItemBadge}>
                    <Text style={styles.summaryItemBadgeText}>
                      {wizardPreview.qty} {wizardPreview.qty === 1 ? 'item' : 'items'}
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.summaryDetails}>
                {wizardPreview.untaxed !== null && (
                  <>
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>Untaxed Amount</Text>
                      <Text style={styles.summaryVal}>{currency} {fmtMoney(wizardPreview.untaxed)}</Text>
                    </View>
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>Taxes (GST)</Text>
                      <Text style={styles.summaryVal}>{currency} {fmtMoney(wizardPreview.tax)}</Text>
                    </View>
                  </>
                )}
                {wizardPreview.deduction > 0 && (
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Down payment deduction</Text>
                    <Text style={styles.summaryDeductionVal}>− {currency} {fmtMoney(wizardPreview.deduction)}</Text>
                  </View>
                )}
              </View>

              <View style={styles.summaryTotalBox}>
                <View>
                  <Text style={styles.summaryTotalLabel}>Invoice Total</Text>
                  <Text style={styles.summaryTotalSub}>Tax included</Text>
                </View>
                <Text style={styles.summaryTotalVal}>{currency} {fmtMoney(wizardPreview.total)}</Text>
              </View>

              <View style={styles.summaryNoticeBox}>
                <Text style={styles.summaryNoticeIcon}>ℹ️</Text>
                <Text style={styles.summaryNoticeText}>
                  The invoice is created as a draft. Validate it afterwards to post it to the ledger.
                </Text>
              </View>

              <View style={styles.summaryActionsWrap}>
                <Button
                  title="Create Draft Invoice"
                  variant="primary"
                  loading={creatingInvoice && creatingAction === 'draft'}
                  disabled={creatingInvoice}
                  onPress={() => submitInvoice(false)}
                />
                <Button
                  title="Create and View Invoice"
                  variant="outline"
                  loading={creatingInvoice && creatingAction === 'view'}
                  disabled={creatingInvoice}
                  onPress={() => submitInvoice(true)}
                />
                <Button
                  title="Cancel"
                  variant="ghost"
                  disabled={creatingInvoice}
                  textStyle={styles.summaryCancelText}
                  onPress={() => setInvoiceWizardVisible(false)}
                />
              </View>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Dynamic Master Data Picker Modal */}
      <PickerModal
        visible={pickerModal.visible}
        title={pickerModal.title}
        relation={pickerModal.relation}
        options={pickerModal.options}
        params={pickerModal.params}
        onClose={() => setPickerModal(p => ({ ...p, visible: false }))}
        onSelect={handlePickerSelect}
      />

      {/* Date Picker Modal */}
      <DateTimePickerModal
        isVisible={isDatePickerVisible}
        mode="date"
        date={parseSafeDate(
          activeDateField === 'deliveryDate'
            ? deliveryDate
            : activeDateField === 'clientPoDate'
            ? clientPoDate
            : orderDate,
        )}
        onConfirm={handleConfirmDate}
        onCancel={hideDatePicker}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scroll: {
    padding: spacing.md,
    paddingBottom: spacing.xxl * 2,
    gap: spacing.md,
  },
  stepperCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stepperTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  stepperTitle: {
    ...typography.h3,
    color: colors.text,
    fontWeight: '800',
  },
  stepTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xs,
    marginBottom: spacing.sm,
  },
  stepDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepActive: {
    backgroundColor: colors.primary,
  },
  stepActiveSuccess: {
    backgroundColor: '#16A34A',
  },
  stepDotNum: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  stepLabel: {
    ...typography.tiny,
    fontWeight: '700',
    color: colors.textSecondary,
    marginLeft: 6,
    marginRight: 8,
  },
  stepLine: {
    flex: 1,
    height: 2,
    backgroundColor: colors.border,
    marginHorizontal: 4,
  },
  stepLineActive: {
    backgroundColor: colors.primary,
  },
  linkedBillBtn: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#93C5FD',
    borderRadius: radius.xs,
    paddingVertical: 10,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  linkedBillBtnText: {
    color: '#1D4ED8',
    fontSize: 13,
    fontWeight: '700',
  },
  linkedReceiptBox: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: radius.xs,
    padding: spacing.sm,
    marginTop: spacing.xs,
  },
  linkedReceiptHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  linkedReceiptTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#166534',
  },
  linkedReceiptSub: {
    fontSize: 11,
    color: '#475569',
    marginTop: 2,
  },
  receiptDoneBanner: {
    backgroundColor: '#DCFCE7',
    paddingVertical: 8,
    borderRadius: radius.xs,
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  receiptDoneBannerText: {
    color: '#15803D',
    fontSize: 12,
    fontWeight: '700',
  },
  btnReceiveGoods: {
    backgroundColor: '#16A34A',
    paddingVertical: 9,
    borderRadius: radius.xs,
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  btnReceiveGoodsLocked: {
    backgroundColor: '#E2E8F0',
  },
  btnReceiveGoodsText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  btnReceiveGoodsTextLocked: {
    color: '#64748B',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardSectionTitle: {
    ...typography.caption,
    fontWeight: '800',
    color: colors.textSecondary,
    letterSpacing: 0.5,
    marginBottom: spacing.sm,
  },
  typeSegmentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  typeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  typeBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  typeText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text,
  },
  typeTextActive: {
    color: colors.textInverted,
    fontWeight: '700',
  },
  typeHelpText: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 4,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: 4,
  },
  pickerTrigger: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 9,
    minHeight: 40,
  },
  pickerTriggerText: {
    ...typography.body,
    color: colors.text,
    flex: 1,
  },
  pickerPlaceholder: {
    ...typography.body,
    color: colors.textMuted,
  },
  triggerChevron: {
    fontSize: 14,
    color: colors.textMuted,
    marginLeft: 6,
  },
  addressBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: radius.xs,
    padding: spacing.sm,
    marginTop: spacing.xs,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  addressBoxTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  addressBoxContent: {
    fontSize: 12,
    color: colors.text,
    marginTop: 2,
  },
  rowTwo: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  colHalf: {
    flex: 1,
  },
  textInput: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    fontSize: 13,
    color: colors.text,
  },
  linesHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  addLineBtn: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: radius.xs,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  addLineBtnText: {
    color: '#1D4ED8',
    fontSize: 12,
    fontWeight: '700',
  },
  lineCard: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  lineTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  lineIndex: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textMuted,
    width: 24,
  },
  productSelectTrigger: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  productSelectText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
    flex: 1,
  },
  productSelectPlaceholder: {
    fontSize: 12,
    color: colors.textMuted,
  },
  deleteIcon: {
    fontSize: 14,
    color: colors.danger,
    paddingHorizontal: 6,
    paddingVertical: 4,
    fontWeight: '800',
  },
  lineControlsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  qtyControl: {
    width: 80,
  },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
    height: 34,
  },
  stepBtn: {
    width: 24,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubtle,
  },
  stepBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  qtyVal: {
    flex: 1,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  qtyInput: {
    flex: 1,
    minWidth: 28,
    height: '100%',
    paddingVertical: 0,
    paddingHorizontal: 2,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  priceControl: {
    flex: 1.2,
  },
  discountControl: {
    width: 55,
  },
  controlLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    marginBottom: 2,
  },
  priceInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
    paddingHorizontal: 6,
    height: 34,
    fontSize: 12,
    color: colors.text,
    textAlign: 'right',
  },
  subtotalControl: {
    flex: 1,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  subtotalVal: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
    marginTop: 6,
  },
  lineTaxRow: {
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  selectedTaxBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: radius.xs,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginTop: 2,
  },
  taxBadgeContent: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  selectedTaxText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#166534',
  },
  selectedTaxSub: {
    fontSize: 11,
    fontWeight: '700',
    color: '#166534',
  },
  clearTaxBtn: {
    marginLeft: 8,
  },
  clearTaxBtnText: {
    fontSize: 11,
    color: colors.danger,
    fontWeight: '800',
  },
  taxSelectBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
    paddingVertical: 5,
    paddingHorizontal: 8,
    alignItems: 'center',
    marginTop: 2,
  },
  taxSelectBtnText: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '600',
  },
  totalsBox: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginTop: spacing.xs,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  totalRowLabel: {
    fontSize: 12,
    color: colors.textMuted,
  },
  totalRowValue: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  totalRowGrand: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 6,
    marginTop: 4,
  },
  grandTotalLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
  },
  grandTotalValue: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.primary,
  },
  notesInput: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: spacing.sm,
    fontSize: 12,
    color: colors.text,
    minHeight: 60,
    textAlignVertical: 'top',
  },
  footerActions: {
    marginTop: spacing.xs,
  },
  modalSafe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  modalHeaderTitle: {
    ...typography.h3,
    color: colors.text,
    fontWeight: '800',
  },
  modalCloseText: {
    color: colors.primary,
    fontSize: 15,
    fontWeight: '700',
  },
  invoicesListContainer: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  invoiceCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  invoiceCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.xs,
  },
  invoiceCardNum: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.text,
  },
  invoiceCardDate: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  invoiceCardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  invoiceCardAmount: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  invoiceCardArrow: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  invoicedBadgeWrap: {
    backgroundColor: '#F1F5F9',
    borderRadius: radius.xs,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  invoicedBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
  },
  invoicedBadgeComplete: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
    borderWidth: 1,
  },
  invoicedBadgePending: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderWidth: 1,
  },
  invoicedBadgeTextComplete: {
    color: '#059669',
    fontWeight: '800',
  },
  invoicedBadgeTextPending: {
    color: '#B45309',
    fontWeight: '800',
  },
  modalSubtitle: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  partialInfoBanner: {
    backgroundColor: '#EFF6FF',
    borderBottomWidth: 1,
    borderBottomColor: '#DBEAFE',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  partialInfoBannerText: {
    fontSize: 12,
    color: '#1E40AF',
    lineHeight: 16,
    fontWeight: '600',
  },
  partialListContainer: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  partialCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    ...shadows.xs,
  },
  partialCardSelected: {
    borderColor: colors.primary,
    backgroundColor: '#FAFCFF',
  },

  // --- Invoicing (Odoo style) -------------------------------------------
  docTypeChip: {
    alignSelf: 'flex-start',
    marginTop: 2,
    marginBottom: 2,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.pill,
    overflow: 'hidden',
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  docTypeChipCredit: { color: colors.danger, backgroundColor: colors.dangerSoft },
  docTypeChipDown: { color: colors.amberText, backgroundColor: colors.amberSoft },
  invoiceStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  invoiceStatusLabel: { ...typography.captionBold, color: colors.textMuted },
  invoiceStatusPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  invoiceStatusText: { fontSize: 12, fontWeight: '700' },
  smartButtonRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  smartButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
    paddingVertical: 8,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.surfaceSubtle,
  },
  smartButtonCount: { ...typography.bodyBold, color: colors.text },
  smartButtonLabel: { ...typography.caption, color: colors.textMuted },
  downPaymentNote: {
    ...typography.caption,
    color: colors.amberText,
    backgroundColor: colors.amberSoft,
    borderRadius: radius.xs,
    padding: spacing.xs,
    marginTop: spacing.sm,
  },
  roLineAmount: { ...typography.bodyBold, color: colors.text, marginLeft: spacing.sm },
  roLineMeta: { ...typography.caption, color: colors.textMuted, marginTop: 4 },
  qtyStatsRow: {
    flexDirection: 'row',
    marginTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.xs,
  },
  qtyStat: { flex: 1, alignItems: 'center' },
  qtyStatLabel: { fontSize: 10, fontWeight: '600', color: colors.textMuted },
  qtyStatValue: { ...typography.bodyBold, color: colors.text },
  wizardScroll: { padding: spacing.md, paddingBottom: spacing.xl * 2 },
  wizardSectionTitle: {
    ...typography.tiny,
    color: colors.textMuted,
    marginBottom: spacing.sm,
  },
  methodOption: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    backgroundColor: colors.surface,
  },
  methodOptionActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  radioOuterActive: { borderColor: colors.primary },
  radioInner: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
  methodLabel: { ...typography.bodyBold, color: colors.text },
  methodDesc: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  billModeRow: { flexDirection: 'row', gap: spacing.sm, marginVertical: spacing.sm },
  billModeBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  billModeBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  billModeText: { ...typography.bodyBold, color: colors.text },
  billModeSub: { ...typography.caption, color: colors.textMuted },
  billModeTextActive: { color: colors.textInverted },
  wizardQtyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  wizardError: { ...typography.caption, color: colors.danger, marginTop: 4 },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.amberSoft,
  },
  checkboxLabel: { ...typography.caption, color: colors.amberText, flex: 1 },
  dpBox: {
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  dpInputRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.xs },
  dpInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  dpSuffix: { ...typography.h3, color: colors.textMuted, marginLeft: spacing.sm },
  dpChipsRow: { flexDirection: 'row', gap: spacing.sm, marginVertical: spacing.sm },
  dpChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryLight,
  },
  dpChipText: { ...typography.captionBold, color: colors.primary },
  partialCardDisabled: {
    opacity: 0.6,
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  partialCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  partialCheckbox: {
    width: 24,
    height: 24,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  partialCheckboxActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  partialCheckboxDisabled: {
    backgroundColor: '#E2E8F0',
    borderColor: '#CBD5E1',
  },
  partialCheckboxTick: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
    lineHeight: 16,
  },
  partialProductName: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
  },
  partialUomText: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  badgeDone: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.xs,
  },
  badgeDoneText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#059669',
  },
  badgePending: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.xs,
  },
  badgePendingText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#B45309',
  },
  partialStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: radius.xs,
    paddingVertical: 6,
    paddingHorizontal: 8,
    marginTop: 6,
  },
  partialStatCol: {
    flex: 1,
    alignItems: 'center',
  },
  partialStatLabel: {
    fontSize: 10,
    color: colors.textMuted,
    fontWeight: '600',
  },
  partialStatValue: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
    marginTop: 1,
  },
  partialStatDivider: {
    width: 1,
    height: 18,
    backgroundColor: '#E2E8F0',
  },
  wizardStockRow: {
    marginTop: 6,
    flexDirection: 'row',
  },
  wizardStockBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.xs,
    borderWidth: 1,
  },
  wizardStockBadgeOk: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  wizardStockBadgeShort: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  wizardStockBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  wizardStockBadgeOkText: {
    color: '#15803D',
  },
  wizardStockBadgeShortText: {
    color: '#B91C1C',
  },
  partialInputSection: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  partialInputLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 4,
  },
  partialQtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  qtyStepBtn: {
    width: 34,
    height: 34,
    backgroundColor: '#F1F5F9',
    borderRadius: radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  qtyStepBtnText: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
    lineHeight: 20,
  },
  partialQtyInput: {
    width: 60,
    height: 34,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: radius.xs,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
    paddingVertical: 0,
  },
  partialLineTotalLabel: {
    fontSize: 10,
    color: colors.textMuted,
    fontWeight: '600',
  },
  partialLineTotalValue: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.primary,
  },
  partialFooterSummary: {
    marginTop: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: spacing.sm,
  },
  summaryHeaderTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  summaryItemBadge: {
    backgroundColor: colors.surfaceSubtle,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryItemBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  summaryDetails: {
    gap: 6,
    marginBottom: spacing.xs,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  summaryLabel: {
    fontSize: 13,
    color: colors.textMuted,
  },
  summaryVal: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  summaryDeductionVal: {
    fontSize: 13,
    fontWeight: '700',
    color: '#059669',
  },
  summaryRowTotal: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
    marginTop: 4,
  },
  summaryTotalBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.primaryLight,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: '#D4DCFB',
    marginTop: spacing.xs,
  },
  summaryTotalLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  summaryTotalSub: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 1,
  },
  summaryTotalVal: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.primary,
  },
  summaryNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surfaceSubtle,
    paddingHorizontal: spacing.sm,
    paddingVertical: 9,
    borderRadius: radius.xs,
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryNoticeIcon: {
    fontSize: 13,
  },
  summaryNoticeText: {
    flex: 1,
    fontSize: 11,
    color: colors.textMuted,
    lineHeight: 15,
  },
  summaryActionsWrap: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  summaryCancelText: {
    color: colors.textMuted,
    fontWeight: '600',
  },
  cartMaxBtn: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  cartMaxBtnText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#2563EB',
  },
  linkedBillBtnOutline: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderStyle: 'dashed',
    borderRadius: radius.xs,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  linkedBillBtnOutlineText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.primary,
  },
  soBillingProgressCard: {
    backgroundColor: '#EFF6FF',
    borderBottomWidth: 1,
    borderBottomColor: '#DBEAFE',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  soProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  soProgressTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: '#1E40AF',
    textTransform: 'uppercase',
  },
  soProgressAmount: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1E3A8A',
    marginTop: 2,
  },
  modalViewToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    backgroundColor: colors.surfaceSubtle,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalViewCount: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
  },
  billLockTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.xs,
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  billLockTagCompleted: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  billLockTagDraft: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  billLockTagText: {
    fontSize: 11,
    fontWeight: '800',
  },
  billLockTagTextCompleted: {
    color: '#15803D',
  },
  billLockTagTextDraft: {
    color: '#B45309',
  },
  billedItemsPreview: {
    backgroundColor: '#F8FAFC',
    borderRadius: radius.xs,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginTop: 6,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  billedItemsPreviewText: {
    fontSize: 11,
    color: colors.text,
    fontWeight: '600',
    lineHeight: 15,
  },
  invoiceGridCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  invoicesGridContainer: {
    padding: spacing.md,
  },
  modalCreateNextBox: {
    backgroundColor: '#EFF6FF',
    borderRadius: radius.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    gap: spacing.xs,
  },
  modalCreateNextTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1E3A8A',
  },
  modalCreateNextDesc: {
    fontSize: 12,
    color: '#1E40AF',
    marginBottom: 6,
  },
  modalCompleteBox: {
    backgroundColor: '#ECFDF5',
    borderRadius: radius.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    alignItems: 'center',
    gap: spacing.xs,
  },
  modalCompleteTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#065F46',
  },
  modalCompleteDesc: {
    fontSize: 12,
    color: '#047857',
    textAlign: 'center',
    marginBottom: 6,
  },
});
