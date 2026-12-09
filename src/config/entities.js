import { todayIso } from '../utils/dateUtils';
import { hsnTaxesForToday } from '../utils/hsnTaxes';

/**
 * Central registry describing every Master Data entity: its REST endpoint,
 * how to render it in a list, and what fields its create/edit form has.
 * The generic EntityListScreen / EntityFormScreen read this config so we
 * don't need a bespoke screen per module.
 *
 * Field types understood by <FormField />:
 *   text | textarea | number | boolean | password | date
 *   select                -> static options: [{ value, label }]
 *   relation               -> picks one record from another entity (stores id)
 *   multiselect-relation    -> picks many records from another entity (stores id[])
 *   text-array              -> free-text tags (Enter / comma adds a chip), stored as string[]
 *   array                   -> repeatable group of sub-fields (itemFields), stored as object[]
 *
 * Optional field keys:
 *   visibleIf(values) -> boolean   hide the field unless this returns true
 *   params                          extra query params for relation pickers
 *   clearable                       (select) show ✕ to clear an optional choice
 *   readOnly                        display only (e.g. auto-filled); `suffix` is appended to the value
 *   fill(record)                    (relation) values for sibling fields when a record is picked
 *   default                         a value, or a function evaluated per form (e.g. todayIso)
 * Optional array-field keys:
 *   stampOnChange                   sub-field set to today whenever a row is edited
 *   tab                             id of the entity tab the field belongs to (see `tabs`);
 *                                   fields without a tab render above the tab bar
 * Optional entity keys:
 *   tabs: [{ key, label }]          split the form into tabs (Odoo-style notebook)
 *   sendNullWhenCleared             on edit, send null for emptied optional fields
 *                                   so the server clears them (instead of omitting them)
 *   hasImage                        show the image picker on the form and thumbnails in the list
 *   listSubtitle(item)              custom second line for the list row
 */

/**
 * Country → State → City dropdowns. Values are stored as plain names.
 * Changing a parent clears its children (`clears`, handled in EntityFormScreen).
 */
function addressGeoFields({ defaultCountry } = {}) {
  return [
    {
      name: 'country',
      label: 'Country',
      type: 'geo',
      geo: 'country',
      default: defaultCountry,
      clears: ['state', 'city'],
    },
    { name: 'state', label: 'State', type: 'geo', geo: 'state', clears: ['city'] },
    { name: 'city', label: 'City', type: 'geo', geo: 'city' },
  ];
}

export const ENTITIES = {
  'product-categories': {
    key: 'product-categories',
    endpoint: '/product-categories',
    title: 'Product Categories',
    singular: 'Category',
    icon: '📁',
    primaryField: 'name',
    secondaryField: 'completeName',
    sendNullWhenCleared: true, // an emptied Prefix / Sequence is cleared on the server
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      {
        name: 'parentId',
        label: 'Parent Category',
        type: 'relation',
        relation: 'product-categories',
      },
      // Product reference sequence (Odoo): products of this category get
      // "<Display Code>/<next number>" as Internal Reference.
      {
        name: 'prefixSequence',
        label: 'Prefix',
        type: 'text',
        placeholder: 'e.g. FLT (max 5)',
        autoCapitalize: 'characters',
      },
      {
        name: 'sequenceCode',
        label: 'Sequence',
        type: 'text',
        placeholder: 'e.g. 1000 (digits, max 6)',
        // Only the top category holds the counter.
        visibleIf: values => !values.parentId?.id,
      },
      { name: 'categSeqCode', label: 'Display Code', type: 'text', readOnly: true, placeholder: 'Set after save' },
    ],
  },

  'uom-categories': {
    key: 'uom-categories',
    endpoint: '/uom-categories',
    title: 'UoM Categories',
    singular: 'UoM Category',
    icon: '📏',
    primaryField: 'name',
    capitalizeLabel: true,
    fields: [{ name: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. Weight' }],
  },

  uqcs: {
    key: 'uqcs',
    endpoint: '/uqcs',
    title: 'UQC',
    singular: 'UQC',
    icon: '🔖',
    primaryField: 'name', // "KGS-KILOGRAMS"
    fields: [
      { name: 'code', label: 'UQC Code', type: 'text', required: true, placeholder: 'e.g. KGS' },
      { name: 'description', label: 'Description', type: 'text', required: true, placeholder: 'e.g. KILOGRAMS' },
    ],
  },

  uoms: {
    key: 'uoms',
    endpoint: '/uoms',
    title: 'Units of Measure',
    singular: 'Unit of Measure',
    icon: '⚖️',
    primaryField: 'name',
    capitalizeLabel: true,
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. KG', autoCapitalize: 'characters' },
      {
        name: 'categoryId',
        label: 'UoM Category',
        type: 'relation',
        relation: 'uom-categories',
        required: true,
      },
      {
        name: 'uqcId',
        label: 'UQC Name',
        type: 'relation',
        relation: 'uqcs',
        placeholder: 'Select UQC (e.g. KGS-KILOGRAMS)',
      },
      {
        name: 'uomType',
        label: 'Type',
        type: 'select',
        options: [
          { value: 'reference', label: 'Reference unit of this category (factor = 1)' },
          { value: 'bigger', label: 'Bigger than the reference unit' },
          { value: 'smaller', label: 'Smaller than the reference unit' },
        ],
        default: 'reference',
      },
      {
        // Reference unit's factor is always 1 (set by the server), so it's hidden.
        name: 'factor',
        label: 'Ratio: reference units in 1 of this unit',
        type: 'number',
        default: 1,
        required: true,
        visibleIf: values => values.uomType && values.uomType !== 'reference',
        placeholder: 'Bigger: e.g. Dozen = 12 · Smaller: e.g. Gram = 0.001',
      },
      {
        name: 'rounding',
        label: 'Rounding Precision',
        type: 'number',
        default: 0.01,
        placeholder: '1 = whole numbers, 0.01 = two decimals',
      },
    ],
  },

  products: {
    key: 'products',
    endpoint: '/products',
    title: 'Products',
    singular: 'Product',
    icon: '📦',
    primaryField: 'name',
    secondaryField: 'sku',
    hasImage: true,
    sendNullWhenCleared: true,
    // Odoo product form notebook.
    tabs: [
      { key: 'general', label: 'General' },
      { key: 'inventory', label: 'Inventory' },
      { key: 'accounting', label: 'Accounting' },
    ],
    fields: [
      // ── Header (above the tabs, like Odoo) ──
      { name: 'name', label: 'Product Name', type: 'text', required: true },
      { name: 'canBeSold', label: 'Can be Sold', type: 'boolean', default: true },
      { name: 'canBePurchased', label: 'Can be Purchased', type: 'boolean', default: true },

      // ── General Information ──
      {
        name: 'type',
        label: 'Product Type',
        type: 'select',
        tab: 'general',
        options: [
          { value: 'goods', label: 'Goods (storable)' },
          { value: 'consumable', label: 'Consumable' },
          { value: 'service', label: 'Service' },
        ],
        default: 'goods',
      },
      {
        name: 'categoryId',
        label: 'Product Category',
        type: 'relation',
        relation: 'product-categories',
        tab: 'general',
      },
      {
        name: 'sku',
        label: 'Internal Reference',
        type: 'text',
        tab: 'general',
        placeholder: 'Blank = auto from category sequence',
      },
      { name: 'barcode', label: 'Barcode', type: 'text', tab: 'general', hidden: true }, // hidden for now
      {
        name: 'hsnCodeId',
        label: 'HSN / SAC Code',
        type: 'relation',
        relation: 'hsn-codes',
        tab: 'general',
        params: { active: true, strict: true },
        description: 'Taxes are applied automatically from the HSN Master',
        // HSN → taxes in effect today (latest From Date per scope).
        fill: hsn => hsnTaxesForToday(hsn),
      },
      { name: 'uomId', label: 'Unit of Measure', type: 'relation', relation: 'uoms', required: true, tab: 'general' },
      {
        name: 'purchaseUomId',
        label: 'Purchase UoM',
        type: 'relation',
        relation: 'uoms',
        placeholder: 'Same as Unit of Measure',
        tab: 'general',
      },
      { name: 'salesPrice', label: 'Sales Price', type: 'number', default: 0, tab: 'general' },
      {
        name: 'salesTaxIds',
        label: 'Customer Taxes',
        type: 'multiselect-relation',
        relation: 'taxes',
        params: { typeTaxUse: 'sale', strict: true },
        tab: 'general',
        hidden: true, // not shown for now; still filled from the HSN code and saved
      },
      { name: 'costPrice', label: 'Cost', type: 'number', default: 0, tab: 'general' },
      { name: 'description', label: 'Internal Notes', type: 'textarea', tab: 'general' },

      // ── Sales ──
      {
        name: 'invoicePolicy',
        label: 'Invoicing Policy',
        type: 'select',
        tab: 'sales',
        hidden: true, // Sales tab hidden for now; default still saved
        options: [
          { value: 'order', label: 'Ordered quantities' },
          { value: 'delivery', label: 'Delivered quantities' },
        ],
        default: 'order',
      },
      {
        name: 'descriptionSale',
        label: 'Sales Description',
        type: 'textarea',
        tab: 'sales',
        hidden: true,
        placeholder: 'This note is added to sales orders and invoices',
      },

      // ── Purchase ──
      {
        name: 'purchaseTaxIds',
        label: 'Vendor Taxes',
        type: 'multiselect-relation',
        relation: 'taxes',
        params: { typeTaxUse: 'purchase', strict: true },
        tab: 'purchase',
        hidden: true, // Purchase tab hidden for now; still filled from the HSN code and saved
      },
      {
        name: 'purchaseMethod',
        label: 'Control Policy',
        type: 'select',
        tab: 'purchase',
        hidden: true,
        options: [
          { value: 'purchase', label: 'On ordered quantities' },
          { value: 'receive', label: 'On received quantities' },
        ],
        default: 'receive',
      },
      {
        name: 'descriptionPurchase',
        label: 'Purchase Description',
        type: 'textarea',
        tab: 'purchase',
        hidden: true,
        placeholder: 'This note is added to purchase orders',
      },

      // ── Inventory ──
      {
        // Like Odoo, only storable goods can be tracked by lot / serial.
        name: 'tracking',
        label: 'Tracking (Traceability)',
        type: 'select',
        tab: 'inventory',
        hidden: true, // Traceability hidden for now; default 'none' still saved
        options: [
          { value: 'none', label: 'No Tracking' },
          { value: 'lot', label: 'By Lots' },
          { value: 'serial', label: 'By Unique Serial Number' },
        ],
        default: 'none',
        visibleIf: values => (values.type ?? 'goods') === 'goods',
      },
      {
        name: 'lotNumber',
        label: 'Lot / Serial Number',
        type: 'text',
        tab: 'inventory',
        placeholder: 'e.g. LOT-2026-001 or SN-88231',
        hidden: true, // goes with Tracking
        visibleIf: values => !!values.tracking && values.tracking !== 'none',
      },
      { name: 'weight', label: 'Weight (kg)', type: 'number', tab: 'inventory' },
      { name: 'volume', label: 'Volume (m³)', type: 'number', tab: 'inventory' },
      { name: 'saleDelay', label: 'Customer Lead Time (days)', type: 'number', default: 0, tab: 'inventory' },
      {
        name: 'descriptionPicking',
        label: 'Description for Receipts / Deliveries',
        type: 'textarea',
        tab: 'inventory',
      },

      // ── Accounting ──
      {
        name: 'incomeAccountId',
        label: 'Income Account',
        type: 'relation',
        relation: 'account-accounts',
        tab: 'accounting',
        placeholder: 'From product category',
      },
      {
        name: 'expenseAccountId',
        label: 'Expense Account',
        type: 'relation',
        relation: 'account-accounts',
        tab: 'accounting',
        placeholder: 'From product category',
      },
    ],
  },

  partners: {
    key: 'partners',
    endpoint: '/partners',
    title: 'Partners & Contacts',
    singular: 'Partner',
    icon: '👥',
    primaryField: 'name',
    secondaryField: 'email',
    fields: null, // filled in below
  },

  customers: {
    key: 'customers',
    endpoint: '/partners',
    defaultParams: { isCustomer: true },
    defaultValues: { isCustomer: true, isVendor: false, companyType: 'company', companyStructure: 'pvt_ltd' },
    title: 'Customers',
    singular: 'Customer',
    icon: '🧑‍💼',
    primaryField: 'name',
    secondaryField: 'email',
    fields: null, // filled in below (shared with vendors)
  },

  vendors: {
    key: 'vendors',
    endpoint: '/partners',
    defaultParams: { isVendor: true },
    defaultValues: { isCustomer: false, isVendor: true, companyType: 'company', companyStructure: 'pvt_ltd' },
    title: 'Vendors',
    singular: 'Vendor',
    icon: '🚚',
    primaryField: 'name',
    secondaryField: 'email',
    fields: null,
  },

  warehouses: {
    key: 'warehouses',
    endpoint: '/warehouses',
    title: 'Warehouses',
    singular: 'Warehouse',
    icon: '🏬',
    primaryField: 'name',
    secondaryField: 'code',
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'code', label: 'Code', type: 'text', required: true, placeholder: 'e.g. WH1' },
      { name: 'address', label: 'Address', type: 'text' },
      ...addressGeoFields({ defaultCountry: 'India' }),
      { name: 'phone', label: 'Phone', type: 'text' },
    ],
  },

  locations: {
    key: 'locations',
    endpoint: '/locations',
    title: 'Locations',
    singular: 'Location',
    icon: '📍',
    primaryField: 'name',
    secondaryField: 'completeName',
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'parentId', label: 'Parent Location', type: 'relation', relation: 'locations' },
      { name: 'warehouseId', label: 'Warehouse', type: 'relation', relation: 'warehouses' },
      {
        name: 'usage',
        label: 'Usage',
        type: 'select',
        options: [
          { value: 'view', label: 'View (organizational)' },
          { value: 'internal', label: 'Internal' },
          { value: 'customer', label: 'Customer' },
          { value: 'vendor', label: 'Vendor' },
          { value: 'inventory', label: 'Inventory adjustment' },
          { value: 'transit', label: 'Transit' },
          { value: 'production', label: 'Production' },
        ],
        default: 'internal',
      },
      { name: 'barcode', label: 'Barcode', type: 'text' },
    ],
  },

  'operation-types': {
    key: 'operation-types',
    endpoint: '/operation-types',
    title: 'Operation Types',
    singular: 'Operation Type',
    icon: '⚡',
    primaryField: 'name',
    secondaryField: 'sequencePrefix',
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. Main WH: Receipts' },
      {
        name: 'pickingType',
        label: 'Type of Operation',
        type: 'select',
        required: true,
        options: [
          { value: 'receipt', label: 'Receipt (Vendor → Stock)' },
          { value: 'delivery', label: 'Delivery (Stock → Customer)' },
          { value: 'internal', label: 'Internal Transfer (Stock → Stock)' },
          { value: 'return', label: 'Return' },
        ],
        default: 'receipt',
      },
      {
        name: 'warehouseId',
        label: 'Warehouse',
        type: 'relation',
        relation: 'warehouses',
        required: true,
      },
      {
        name: 'defaultSourceLocationId',
        label: 'Default Source Location',
        type: 'relation',
        relation: 'locations',
        required: true,
      },
      {
        name: 'defaultDestLocationId',
        label: 'Default Destination Location',
        type: 'relation',
        relation: 'locations',
        required: true,
      },
      {
        name: 'sequencePrefix',
        label: 'Sequence Prefix',
        type: 'text',
        placeholder: 'e.g. IN, OUT, INT',
      },
    ],
  },

  taxes: {
    key: 'taxes',
    endpoint: '/taxes',
    title: 'Taxes',
    singular: 'Tax',
    icon: '🧾',
    primaryField: 'name',
    secondaryField: 'amount',
    // Sale and purchase taxes often share a name ("GST 18%"); show which one it is in pickers.
    labelSuffix: tax =>
      ({ sale: 'Sale', purchase: 'Purchase', none: 'None' })[tax?.typeTaxUse] || null,
    sendNullWhenCleared: true,
    tabs: [
      { key: 'definition', label: 'Definition' },
      { key: 'advanced', label: 'Advanced Options' },
    ],
    fields: [
      // ── Header ──
      { name: 'name', label: 'Tax Name', type: 'text', required: true, placeholder: 'e.g. GST 18%' },
      {
        name: 'typeTaxUse',
        label: 'Tax Scope',
        type: 'select',
        required: true,
        options: [
          { value: 'sale', label: 'Sales' },
          { value: 'purchase', label: 'Purchases' },
          { value: 'none', label: 'None' },
        ],
        default: 'sale',
      },
      {
        name: 'incomeAccountId',
        label: 'Income Account',
        type: 'relation',
        relation: 'account-accounts',
      },

      // ── Definition tab ──
      {
        name: 'amountType',
        label: 'Tax Computation',
        type: 'select',
        required: true,
        tab: 'definition',
        options: [
          { value: 'percent', label: 'Percentage of Price' },
          { value: 'fixed', label: 'Fixed' },
          { value: 'group', label: 'Group of Taxes' },
        ],
        default: 'percent',
      },
      { name: 'amount', label: 'Amount', type: 'number', required: true, tab: 'definition' },
      {
        name: 'childrenTaxIds',
        label: 'Child Taxes',
        type: 'multiselect-relation',
        relation: 'taxes',
        tab: 'definition',
        visibleIf: v => v.amountType === 'group',
        description: 'Group of Taxes: e.g. GST 18% = CGST 9% + SGST 9% (same Tax Scope)',
      },
      {
        name: 'taxAccountId',
        label: 'Tax Account',
        type: 'relation',
        relation: 'account-accounts',
        tab: 'definition',
        description: 'Account the tax amount is posted to',
      },

      // ── Advanced Options tab ──
      {
        name: 'taxGroup',
        label: 'Tax Group',
        type: 'select',
        tab: 'advanced',
        clearable: true,
        description: 'CGST / SGST (same state) or IGST (other state) decides which taxes a customer or vendor gets',
        options: [
          { value: 'GST', label: 'GST' },
          { value: 'CGST', label: 'CGST' },
          { value: 'SGST', label: 'SGST' },
          { value: 'IGST', label: 'IGST' },
          { value: 'CESS', label: 'CESS' },
          { value: 'TDS', label: 'TDS' },
          { value: 'TCS', label: 'TCS' },
          { value: 'Exempt', label: 'Exempt' },
          { value: 'Nil Rated', label: 'Nil Rated' },
        ],
      },
      { name: 'tags', label: 'Tags', type: 'text-array', tab: 'advanced', default: [] },
      { name: 'code', label: 'Code', type: 'text', tab: 'advanced' },
      { name: 'priceIncluded', label: 'Included in Price', type: 'boolean', default: false, tab: 'advanced' },
      { name: 'sequence', label: 'Sequence', type: 'number', default: 10, tab: 'advanced' },
      { name: 'description', label: 'Label on Invoices', type: 'textarea', tab: 'advanced' },
    ],
  },

  'hsn-codes': {
    key: 'hsn-codes',
    endpoint: '/hsn-codes',
    title: 'HSN Master',
    singular: 'HSN Code',
    icon: '🔢',
    subtitle: 'HSN / SAC codes with their taxes',
    primaryField: 'code',
    secondaryField: 'description',
    sendNullWhenCleared: true,
    tabs: [{ key: 'taxDetails', label: 'Tax Details' }],
    fields: [
      { name: 'code', label: 'HSN Code', type: 'text', required: true, placeholder: 'e.g. 8481', autoCapitalize: 'characters' },
      { name: 'createdDate', label: 'Created Date', type: 'date', required: true, default: todayIso },
      { name: 'description', label: 'Description', type: 'textarea' },
      {
        name: 'taxLines',
        label: 'Tax Details',
        type: 'array',
        tab: 'taxDetails',
        itemLabel: 'Tax',
        default: [],
        stampOnChange: 'updateDate',
        itemFields: [
          { name: 'id', type: 'hidden' }, // keeps the row's identity on edit
          {
            name: 'taxId',
            label: 'Tax Name',
            type: 'relation',
            relation: 'taxes',
            required: true,
            // Picking a tax fills its type, percentage and scope (and income account, if set).
            fill: tax => ({
              taxType: tax.amountType,
              percentage: Number(tax.amount),
              taxScope: tax.typeTaxUse,
              ...(tax.incomeAccount
                ? { incomeAccountId: { id: tax.incomeAccount.id, label: tax.incomeAccount.name } }
                : {}),
            }),
          },
          {
            name: 'taxType',
            label: 'Tax Type',
            type: 'select',
            readOnly: true,
            placeholder: 'Auto-filled from tax',
            options: [
              { value: 'percent', label: 'Percentage of Price' },
              { value: 'fixed', label: 'Fixed' },
              { value: 'group', label: 'Group of Taxes' },
            ],
          },
          { name: 'percentage', label: 'Percentage', type: 'number', readOnly: true, suffix: '%', placeholder: 'Auto-filled from tax' },
          {
            name: 'taxScope',
            label: 'Tax Scope',
            type: 'select',
            readOnly: true,
            placeholder: 'Auto-filled from tax',
            options: [
              { value: 'sale', label: 'Sales' },
              { value: 'purchase', label: 'Purchases' },
              { value: 'none', label: 'None' },
            ],
          },
          { name: 'fromDate', label: 'From Date', type: 'date', default: todayIso },
          { name: 'toDate', label: 'To Date', type: 'date', description: 'Empty = open ended' },
          { name: 'updateDate', label: 'Update Date', type: 'date', readOnly: true, default: todayIso },
          { name: 'incomeAccountId', label: 'Income Account', type: 'relation', relation: 'account-accounts' },
          {
            name: 'incomeExportAccountId',
            label: 'Income Account Export',
            type: 'relation',
            relation: 'account-accounts',
            description: 'Used for Export / LUT invoices',
          },
          { name: 'expenseAccountId', label: 'Expense Account', type: 'relation', relation: 'account-accounts' },
          { name: 'active', label: 'Active', type: 'boolean', default: true },
          { name: 'inactiveFrom', label: 'In-active From', type: 'date', description: 'Set when Active is off (defaults to today)' },
        ],
      },
    ],
  },

  'payment-terms': {
    key: 'payment-terms',
    endpoint: '/payment-terms',
    title: 'Payment Terms',
    singular: 'Payment Term',
    icon: '💳',
    primaryField: 'name',
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'note', label: 'Note', type: 'textarea' },
      {
        name: 'lines',
        label: 'Installments',
        type: 'array',
        itemLabel: 'Installment',
        default: [],
        itemFields: [
          {
            name: 'valueType',
            label: 'Type',
            type: 'select',
            options: [
              { value: 'percent', label: 'Percent' },
              { value: 'fixed', label: 'Fixed amount' },
              { value: 'balance', label: 'Balance (remainder)' },
            ],
            default: 'balance',
          },
          { name: 'value', label: 'Value (% or amount)', type: 'number', default: 0 },
          { name: 'daysDue', label: 'Days Due', type: 'number', default: 0 },
          { name: 'endOfMonth', label: 'End of Month', type: 'boolean', default: false },
          { name: 'sequence', label: 'Sequence', type: 'number', default: 10 },
        ],
      },
    ],
  },

  pricelists: {
    key: 'pricelists',
    endpoint: '/pricelists',
    title: 'Pricelists',
    singular: 'Pricelist',
    icon: '💲',
    primaryField: 'name',
    secondaryField: 'currency',
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'currency', label: 'Currency', type: 'geo', geo: 'currency', default: 'USD' },
      {
        name: 'items',
        label: 'Pricing Rules',
        type: 'array',
        itemLabel: 'Rule',
        default: [],
        itemFields: [
          {
            name: 'appliedOn',
            label: 'Applies On',
            type: 'select',
            options: [
              { value: 'all_products', label: 'All Products' },
              { value: 'category', label: 'Product Category' },
              { value: 'product', label: 'Specific Product' },
            ],
            default: 'all_products',
          },
          { name: 'productId', label: 'Product (if specific)', type: 'relation', relation: 'products' },
          {
            name: 'categoryId',
            label: 'Category (if category rule)',
            type: 'relation',
            relation: 'product-categories',
          },
          {
            name: 'computeType',
            label: 'Compute Type',
            type: 'select',
            options: [
              { value: 'fixed', label: 'Fixed Price' },
              { value: 'percentage', label: 'Percentage (+/- off sales price)' },
              { value: 'formula', label: 'Formula (markup on cost)' },
            ],
            default: 'fixed',
          },
          { name: 'fixedPrice', label: 'Fixed Price', type: 'number' },
          { name: 'percentage', label: 'Percentage', type: 'number' },
          { name: 'minQuantity', label: 'Min. Quantity', type: 'number', default: 0 },
          { name: 'dateStart', label: 'Start Date', type: 'date' },
          { name: 'dateEnd', label: 'End Date', type: 'date' },
          { name: 'sequence', label: 'Sequence', type: 'number', default: 10 },
        ],
      },
    ],
  },

  users: {
    key: 'users',
    endpoint: '/users',
    title: 'Users',
    singular: 'User',
    icon: '👤',
    primaryField: 'name',
    secondaryField: 'email',
    fields: [
      { name: 'name', label: 'Full Name', type: 'text', required: true },
      { name: 'email', label: 'Email', type: 'text', required: true },
      {
        name: 'password',
        label: 'Password',
        type: 'password',
        required: true,
        createOnly: true, // hidden when editing
      },
      { name: 'phone', label: 'Phone', type: 'text' },
    ],
  },
  'account-types': {
    key: 'account-types',
    endpoint: '/account-types',
    title: 'Account Types',
    singular: 'Account Type',
    icon: '🏷️',
    primaryField: 'name',
    secondaryField: 'type',
    fields: [
      { name: 'name', label: 'Type Name', type: 'text', required: true, placeholder: 'e.g. Asset, Liability, Income, Expense, Receivable' },
      {
        name: 'internalGroup',
        label: 'Primary Head (Internal Group)',
        type: 'select',
        required: true,
        options: [
          { value: 'asset', label: 'Asset (Primary)' },
          { value: 'liability', label: 'Liability (Primary)' },
          { value: 'income', label: 'Income (Primary)' },
          { value: 'expense', label: 'Expense (Primary)' },
          { value: 'equity', label: 'Equity' },
          { value: 'off_balance', label: 'Off-Balance Sheet' },
        ],
        default: 'asset',
      },
      {
        name: 'type',
        label: 'Type Category',
        type: 'select',
        required: true,
        options: [
          { value: 'regular', label: 'Regular' },
          { value: 'receivable', label: 'Receivable' },
          { value: 'payable', label: 'Payable' },
          { value: 'liquidity', label: 'Liquidity' },
        ],
        default: 'regular',
      },
      {
        name: 'includeInitialBalance',
        label: 'Include Initial Balance',
        type: 'boolean',
        default: true,
      },
      { name: 'notes', label: 'Notes', type: 'textarea', placeholder: 'Optional description or notes' },
    ],
  },

  'account-groups': {
    key: 'account-groups',
    endpoint: '/account-groups',
    title: 'Account Groups',
    singular: 'Account Group',
    icon: '🗂️',
    primaryField: 'name',
    secondaryField: 'codePrefix',
    fields: [
      { name: 'name', label: 'Group Name', type: 'text', required: true, placeholder: 'e.g. Current Assets, Current Liabilities' },
      { name: 'codePrefix', label: 'Code Prefix', type: 'text', required: true, placeholder: 'e.g. 10, 11, 20' },
      {
        name: 'accountTypeId',
        label: 'Account Type',
        type: 'relation',
        relation: 'account-types',
      },
      {
        name: 'parentId',
        label: 'Parent Group',
        type: 'relation',
        relation: 'account-groups',
        placeholder: 'Select parent group (optional)',
      },
    ],
  },

  'account-accounts': {
    key: 'account-accounts',
    endpoint: '/account-accounts',
    title: 'Chart of Accounts',
    singular: 'Account',
    icon: '📚',
    primaryField: 'name',
    secondaryField: 'code',
    fields: [
      { name: 'code', label: 'Account Code', type: 'text', required: true, placeholder: 'e.g. 101000' },
      { name: 'name', label: 'Account Name', type: 'text', required: true, placeholder: 'e.g. Bank Current Account' },
      {
        name: 'accountTypeId',
        label: 'Account Type',
        type: 'relation',
        relation: 'account-types',
        required: true,
      },
      {
        name: 'groupId',
        label: 'Account Group',
        type: 'relation',
        relation: 'account-groups',
      },
      {
        name: 'currency',
        label: 'Currency',
        type: 'geo',
        geo: 'currency',
        default: 'INR',
      },
      {
        name: 'reconcile',
        label: 'Allow Reconciliation',
        type: 'boolean',
        default: false,
        description: 'Allow matching of journal entries (e.g. bills vs payments)',
      },
    ],
  },

  'account-journals': {
    key: 'account-journals',
    endpoint: '/account-journals',
    title: 'Journals',
    singular: 'Journal',
    icon: '📒',
    subtitle: 'Sale, Purchase, Returns, Cash, Bank & Payment journals',
    primaryField: 'name',
    secondaryField: 'code',
    hideCodeInLabel: true, // pickers show "Miscellaneous", not "[MISC] Miscellaneous"
    fields: [
      { name: 'name', label: 'Journal Name', type: 'text', required: true, placeholder: 'e.g. Customer Invoices, Vendor Bills, Bank' },
      {
        name: 'type',
        label: 'Journal Type',
        type: 'select',
        required: true,
        options: [
          { value: 'sale', label: 'Sale' },
          { value: 'purchase', label: 'Purchase' },
          { value: 'sale_return', label: 'Sale Return' },
          { value: 'purchase_return', label: 'Purchase Return' },
          { value: 'general', label: 'Miscellaneous' },
          { value: 'cash', label: 'Cash' },
          { value: 'bank', label: 'Bank' },
          { value: 'cash_payment', label: 'Cash Payment' },
          { value: 'bank_payment', label: 'Bank Payment' },
        ],
        default: 'general',
      },
      { name: 'code', label: 'Short Code', type: 'text', required: true, placeholder: 'e.g. INV, BILL, BNK, CSH' },
    ],
  },

  'bank-accounts': {
    key: 'bank-accounts',
    endpoint: '/bank-accounts',
    title: 'Bank Accounts',
    singular: 'Bank Account',
    icon: '🏦',
    primaryField: 'name',
    secondaryField: 'accountNumber',
    fields: [
      {
        name: 'name',
        label: 'Bank Account Name',
        type: 'text',
        required: true,
        placeholder: 'e.g. HDFC Bank Current Account',
      },
      {
        name: 'bankName',
        label: 'Bank Name',
        type: 'text',
        placeholder: 'e.g. HDFC Bank, State Bank of India',
      },
      {
        name: 'accountNumber',
        label: 'Account Number',
        type: 'text',
        required: true,
        placeholder: 'e.g. 50200012345678',
      },
      {
        name: 'shortCode',
        label: 'Bank Short Code',
        type: 'text',
        required: true,
        placeholder: 'e.g. HDFC, BNK1',
      },
      {
        name: 'receivable',
        label: 'Receivable',
        type: 'boolean',
        default: true,
        description: 'Manual tick: Enable for incoming customer receipts',
      },
      {
        name: 'payable',
        label: 'Payable',
        type: 'boolean',
        default: true,
        description: 'Manual tick: Enable for outgoing vendor bill payments',
      },
      {
        name: 'currency',
        label: 'Currency',
        type: 'geo',
        geo: 'currency',
        default: 'INR',
      },
    ],
  },
};

// Aliases for singular keys so getEntity('account-account') always works
ENTITIES['account-account'] = ENTITIES['account-accounts'];
ENTITIES['account-group'] = ENTITIES['account-groups'];
ENTITIES['account-type'] = ENTITIES['account-types'];
ENTITIES['account-journal'] = ENTITIES['account-journals'];
ENTITIES['bank-account'] = ENTITIES['bank-accounts'];
ENTITIES['partner'] = ENTITIES['partners'];
ENTITIES['customer'] = ENTITIES['customers'];
ENTITIES['vendor'] = ENTITIES['vendors'];

// Partners, Customers & Vendors share the same comprehensive partner field-set.
const PARTNER_FIELDS = [
  // 1. Identification & Type
  {
    name: 'name',
    label: 'Partner / Company Name',
    type: 'text',
    required: true,
    placeholder: 'e.g. Acme Corp or John Doe',
  },
  {
    name: 'companyType',
    label: 'Company Type',
    type: 'select',
    required: true,
    options: [
      { value: 'company', label: 'Company' },
      { value: 'individual', label: 'Individual' },
    ],
    default: 'company',
  },
  {
    name: 'companyStructure',
    label: 'Company Structure / Legal Type',
    type: 'select',
    options: [
      { value: 'pvt_ltd', label: 'Private Limited (Pvt Ltd)' },
      { value: 'public_ltd', label: 'Public Limited (Public Ltd)' },
      { value: 'llc', label: 'Limited Liability Company (LLC)' },
      { value: 'proprietorship', label: 'Sole Proprietorship (Prop)' },
      { value: 'partnership', label: 'Partnership Firm' },
      { value: 'other', label: 'Other' },
    ],
    default: 'pvt_ltd',
  },
  {
    name: 'parentId',
    label: 'Company',
    type: 'relation',
    relation: 'customers',
    params: { companyType: 'company', strict: true },
    placeholder: 'Select company for this individual...',
    description: 'Select the company this individual contact belongs to',
  },
  {
    name: 'isCustomer',
    label: 'Is a Customer',
    type: 'boolean',
    default: false,
    description: 'Check if this partner purchases products/services',
  },
  {
    name: 'isVendor',
    label: 'Is a Vendor',
    type: 'boolean',
    default: false,
    description: 'Check if this partner supplies goods/services',
  },

  // 2. Tax & Compliance (GSTIN & PAN)
  {
    name: 'hasGstin',
    label: 'GST Registered?',
    type: 'boolean',
    default: false,
    description: 'Toggle if business has GST registration',
  },
  {
    name: 'gstin',
    label: 'GSTIN Number',
    type: 'text',
    placeholder: 'e.g. 27AAAAA0000A1Z5 (15 digits)',
    autoCapitalize: 'characters',
    description: 'First 2 digits = state code: decides CGST+SGST (same state) or IGST',
  },
  {
    name: 'sezCustomer',
    label: 'SEZ Customer',
    type: 'boolean',
    default: false,
    description: 'Special Economic Zone: GSTR-1 8A, e-invoice SEZWP / SEZWOP',
  },
  {
    name: 'hasPan',
    label: 'Has PAN?',
    type: 'boolean',
    default: false,
    description: 'Toggle if PAN is available',
  },
  {
    name: 'pan',
    label: 'PAN Number',
    type: 'text',
    placeholder: 'e.g. ABCDE1234F (10 digits)',
  },

  // 3. Warehouse & Stock Locations
  // {
  //   name: 'warehouseId',
  //   label: 'Default Warehouse',
  //   type: 'relation',
  //   relation: 'warehouses',
  // },
  {
    name: 'customerLocationId',
    label: 'Customer Location (Drop-off)',
    type: 'relation',
    relation: 'locations',
    params: { usage: 'customer' },
  },
  {
    name: 'vendorLocationId',
    label: 'Vendor Location (Source)',
    type: 'relation',
    relation: 'locations',
    params: { usage: 'vendor' },
  },

  // 4. Invoicing & Accounting
  {
    name: 'accountReceivableId',
    label: 'Account Receivable',
    type: 'relation',
    relation: 'account-accounts',
    params: { type: 'receivable' },
  },
  {
    name: 'accountPayableId',
    label: 'Account Payable',
    type: 'relation',
    relation: 'account-accounts',
    params: { type: 'payable' },
  },
  {
    name: 'paymentTermId',
    label: 'Payment Term',
    type: 'relation',
    relation: 'payment-terms',
  },
  {
    name: 'pricelistId',
    label: 'Pricelist',
    type: 'relation',
    relation: 'pricelists',
  },
  {
    name: 'currency',
    label: 'Currency',
    type: 'geo',
    geo: 'currency',
    default: 'INR',
  },

  // 5. Contact & Address Details
  {
    name: 'email',
    label: 'Email',
    type: 'text',
    placeholder: 'e.g. contact@example.com',
  },
  {
    name: 'phone',
    label: 'Phone',
    type: 'text',
    placeholder: 'e.g. +91 9876543210',
  },
  {
    name: 'mobile',
    label: 'Mobile',
    type: 'text',
    placeholder: 'e.g. +91 9876543211',
  },
  {
    name: 'website',
    label: 'Website',
    type: 'text',
    placeholder: 'e.g. https://www.example.com',
  },
  { name: 'street', label: 'Street', type: 'text' },
  { name: 'street2', label: 'Street 2', type: 'text' },
  ...addressGeoFields({ defaultCountry: 'India' }),
  { name: 'zip', label: 'PIN / Postal Code', type: 'text' },
  { name: 'notes', label: 'Internal Notes', type: 'textarea' },
];

ENTITIES.partners.fields = PARTNER_FIELDS;
ENTITIES.customers.fields = PARTNER_FIELDS;
ENTITIES.vendors.fields = PARTNER_FIELDS;

/** Modules shown on the Inventory hub screen, in display order. */
export const INVENTORY_MENU = [
  'products',
  'product-categories',
  'uoms',
  'uom-categories',
];

/** Configuration modules shown on the Inventory hub screen, in display order. */
export const INVENTORY_CONFIG_MENU = [
  'uqcs',
  'warehouses',
  'locations',
  'operation-types',
];

/** Modules shown on the Purchase hub screen, in display order. */
export const PURCHASE_MENU = [
  'vendors',
];

/** Modules shown on the Sales hub screen, in display order. */
export const SALES_MENU = [
  'customers',
];

/** Modules shown on the Accounting hub screen, in display order. */
export const ACCOUNTING_MENU = [
  'bank-accounts',
  'account-journals',
  'account-accounts',
  'account-groups',
  'account-types',
  'taxes',
  'hsn-codes',
  'payment-terms',
  'pricelists'
];

/** Modules shown on the Settings hub screen, in display order. */
export const SETTINGS_MENU = [
  {
    title: 'Users & Access',
    data: ['users'],
  },
];

export const getEntity = key => {
  if (!key) return null;
  if (ENTITIES[key]) return ENTITIES[key];
  const lower = String(key).toLowerCase().trim();
  if (ENTITIES[lower]) return ENTITIES[lower];
  if (lower.endsWith('s') && ENTITIES[lower.slice(0, -1)]) return ENTITIES[lower.slice(0, -1)];
  if (!lower.endsWith('s') && ENTITIES[`${lower}s`]) return ENTITIES[`${lower}s`];
  return null;
};

