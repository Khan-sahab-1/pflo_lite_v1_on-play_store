/**
 * Central place for module-level access checks.
 *
 * Each user has `accessRights` like:
 *   { sale: 'user', inventory: 'manager', purchase: 'none', accounting: 'management' }
 * Levels (lowest → highest): none < user < manager < management.
 * Admins / company admins always get full management access.
 */
import {
  INVENTORY_MENU,
  INVENTORY_CONFIG_MENU,
  PURCHASE_MENU,
  SALES_MENU,
  ACCOUNTING_MENU,
} from '../config/entities';

export const MODULES = {
  SALE: 'sale',
  INVENTORY: 'inventory',
  PURCHASE: 'purchase',
  ACCOUNTING: 'accounting',
};

export const ACCESS_LEVELS = ['none', 'user', 'manager', 'management'];

// Mirrors the backend fallback (auth.service.ts) used when a user has no accessRights saved.
const DEFAULT_RIGHTS = {
  sale: 'user',
  inventory: 'user',
  purchase: 'user',
  accounting: 'none',
};

const rank = level => {
  const idx = ACCESS_LEVELS.indexOf(String(level || 'none').toLowerCase());
  return idx === -1 ? 0 : idx;
};

export function isAdminUser(user) {
  return Boolean(
    user?.isAdmin ||
      user?.role === 'admin' ||
      user?.role === 'company_admin' ||
      // started by jamshed ali - 2026-12-17 treat super_admin as full admin
      user?.userType === 'company_admin' ||
      user?.userType === 'super_admin',
      // end by jamshed ali - 2026-12-17
  );
}

export function getAccessLevel(user, module) {
  if (!user) return 'none';
  if (isAdminUser(user)) return 'management';
  const rights = user.accessRights;
  const raw = rights ? rights[module] : DEFAULT_RIGHTS[module];
  const level = String(raw ?? 'none').toLowerCase();
  return ACCESS_LEVELS.includes(level) ? level : 'none';
}

/** True if the user's level on `module` is at least `minLevel`. */
export function hasAccess(user, module, minLevel = 'user') {
  return rank(getAccessLevel(user, module)) >= rank(minLevel);
}

/** True if the user can access at least one of the given modules. */
export function hasAnyAccess(user, modules, minLevel = 'user') {
  return modules.some(m => hasAccess(user, m, minLevel));
}

/** Management = admin, explicit 'management' role, or management level on any module. */
export function isManagementUser(user) {
  if (!user) return false;
  if (isAdminUser(user) || user.role === 'management') return true;
  return Object.values(MODULES).some(m => getAccessLevel(user, m) === 'management');
}

/* ------------------------------------------------------------------ */
/* Screen / entity → required module(s)                                */
/* ------------------------------------------------------------------ */

const { SALE, INVENTORY, PURCHASE, ACCOUNTING } = MODULES;

/** Stack screens and which module(s) unlock them (any one is enough). */
export const SCREEN_MODULES = {
  // Inventory
  InventoryMenu: [INVENTORY],
  StockQuants: [INVENTORY],
  PickingList: [INVENTORY],
  PickingForm: [INVENTORY],
  PickingDetail: [INVENTORY],
  InventoryAdjustmentList: [INVENTORY],
  InventoryAdjustmentForm: [INVENTORY],
  InventoryAdjustmentDetail: [INVENTORY],
  StockValuation: [INVENTORY],

  // Sales
  SalesMenu: [SALE],
  SalesOrdersList: [SALE],
  SalesOrderForm: [SALE],
  SalesOrderDetail: [SALE],

  // Purchase
  Purchasedashboard: [PURCHASE],
  PurchaseOrder: [PURCHASE],
  PurchaseOrderform: [PURCHASE],

  // Accounting (+ documents shared with Sales / Purchase)
  AccountingMenu: [ACCOUNTING],
  ChartOfAccounts: [ACCOUNTING],
  JournalEntries: [ACCOUNTING],
  JournalEntryForm: [ACCOUNTING],
  JournalEntryDetail: [ACCOUNTING],
  CustomerInvoices: [SALE, ACCOUNTING],
  CustomerInvoiceDetail: [SALE, ACCOUNTING],
  VendorsBills: [PURCHASE, ACCOUNTING],
  VendorBillDetail: [PURCHASE, ACCOUNTING],
  VoucherScreen: [SALE, PURCHASE, ACCOUNTING],
};

/** Generic EntityList / EntityForm keys → module(s). */
const ENTITY_MODULES = {};
const addEntities = (keys, modules) =>
  keys.forEach(k => {
    ENTITY_MODULES[k] = [...new Set([...(ENTITY_MODULES[k] || []), ...modules])];
  });
addEntities(INVENTORY_MENU, [INVENTORY]);
addEntities(INVENTORY_CONFIG_MENU, [INVENTORY]);
addEntities(SALES_MENU, [SALE]);
addEntities(PURCHASE_MENU, [PURCHASE]);
addEntities(ACCOUNTING_MENU, [ACCOUNTING]);
// Partners and products are needed by sales / purchase too.
addEntities(['partners'], [SALE, PURCHASE, ACCOUNTING]);
addEntities(['products'], [SALE, PURCHASE]);

/** Screens that require management (Users & Access). */
const MANAGEMENT_SCREENS = new Set(['UsersList', 'UserForm']);
const MANAGEMENT_ENTITIES = new Set(['users']);

export function canAccessEntity(user, entityKey) {
  if (!entityKey) return true;
  if (MANAGEMENT_ENTITIES.has(entityKey)) return isManagementUser(user);
  const modules = ENTITY_MODULES[entityKey];
  return modules ? hasAnyAccess(user, modules) : true;
}

export function canAccessScreen(user, screen, params) {
  if (!user) return false;
  if (MANAGEMENT_SCREENS.has(screen)) return isManagementUser(user);
  if (screen === 'EntityList' || screen === 'EntityForm') {
    return canAccessEntity(user, params?.entityKey);
  }
  const modules = SCREEN_MODULES[screen];
  return modules ? hasAnyAccess(user, modules) : true;
}
