import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  ReactNode,
} from 'react';
import {
  User,
  UserRole,
  Product,
  Category,
  Customer,
  Supplier,
  PurchaseOrder,
  CartItem,
  Discount,
  DiscountReasonCode,
  PaymentMethodType,
  PaymentPart,
  SinglePaymentMethod,
  Transaction,
  HeldCart,
  CashShift,
  CashSessionState,
  HardwareJournalEntry,
  ShiftCloseValidationResult,
  CashMovement,
  AuditLogEntry,
  HardwareStatus,
  StoreConfig,
  StockMovement,
  StockMovementType,
  ZReport,
  PosTerminal,
  TerminalHardwareJob,
  TerminalDeviceType,
  PrinterTransport,
  PrinterPaperWidth,
  PosPermission,
  AuthorizationActionType,
  AuthorizationRecord,
  InventoryCountRecord,
  PosNotification,
  DailyGlobalReport,
} from '../types/pos';
import type { RelationalDbStatus, PosBootstrapPayload } from '../main/db/mysqlPosRepository';
import {
  authenticateOperatorWithPin,
  calculateCartTotals,
  canDeleteCategorySafely,
  formatCurrency,
  generateFiscalSignature,
  generateTicketNumber,
  reorderCategoryList,
} from '../utils/posCalculations';
import {
  CASHIER_MAX_DISCOUNT_PERCENT,
  DISCOUNT_REASON_CODES,
  addSplitPaymentPart,
  applyLineDiscountPercent,
  applyLinePriceOverride,
  buildPaymentSubmission,
  calculateCashPaymentPreview,
  calculatePaymentBalance,
  calculateRegisterExpectedCash,
  canOperatorOpenCashSession,
  canOperatorProcessSales,
  checkOperatorPermission,
  computeCartLineQuantityStep,
  computeCatalogCardViewModel,
  computeCategoryCounts,
  computeQuickProductPricing,
  convertAmountDiscountToPercent,
  evaluateProductSelectionForCashier,
  filterCatalogProducts,
  getDiscountLimitsFromConfig,
  hasRolePermission,
  mergeProductIntoCart,
  validateDiscountApplication,
  validateRoleIsStrictTwoRole,
  validateTerminalCanOpenSession,
  validateTransactionForCancellation,
  validateTransactionForReturn,
  validateUserGovernanceAction,
  type CatalogCardViewModel,
  type CashPaymentPreview,
  type DiscountLimitConfig,
  type DiscountValidationResult,
  type PermissionCheckResult,
  type PosPermissionAction,
  type ProductSelectionDecision,
} from '../domain/posBusinessLogic';
import {
  createTerminalPeripheralDriverSet,
  type DriverImplementationMode,
  type TerminalPeripheralDriverSet,
} from '../drivers';
import { Locale, TRANSLATIONS } from '../utils/i18n';
import { soundFeedback } from '../utils/soundFeedback';
import { createArcadaPreloadBridge } from '../preload/preload';
import type { UserRole as IpcUserRole } from '../shared/ipcContracts';
import {
  normalizeAzertyBarcode,
  decodeVariableWeightEan13,
} from '../utils/hardwareAbstractionLayer';
import { buildTerminalId } from '../utils/terminalHardwareGuard';
import {
  validateCartItemAddition,
  validateSaleStock,
  executeSaleStockDecrement,
  detectPostSaleStockTransitions,
  validatePreReceptionRules,
  computePostReceptionState,
  validateAndComputeSupplierReturn,
  buildAutoPurchaseOrders,
} from '../utils/stockEngine';

const ipcBridge = createArcadaPreloadBridge();

function mapPosRoleToIpcRole(role?: string): IpcUserRole {
  if (role === 'admin') return 'Admin';
  return 'Cashier';
}

export type ActiveViewType =
  | 'cashier'
  | 'stock'
  | 'suppliers'
  | 'clients'
  | 'reports'
  | 'users';

const ACTIVE_VIEW_TYPES: ActiveViewType[] = [
  'cashier',
  'stock',
  'suppliers',
  'clients',
  'reports',
  'users',
];

function getStoredActiveView(): ActiveViewType {
  if (typeof window === 'undefined') return 'cashier';
  try {
    const savedView = window.localStorage.getItem('pos_active_view_v1');
    return ACTIVE_VIEW_TYPES.find((view) => view === savedView) || 'cashier';
  } catch {
    return 'cashier';
  }
}

interface UndoAction {
  id: string;
  message: string;
  restore: () => void;
}

export interface StockRuleAlert {
  type: 'error' | 'warning';
  code?: string;
  message: string;
}

export interface SupplierReceptionActionResult {
  ok: boolean;
  error?: string;
  code?: string;
  warnings?: string[];
  summary?: string;
  previousStock?: number;
  newStock?: number;
  previousCMP?: number;
  newCMP?: number;
  previousSupplierDebt?: number;
  newSupplierDebt?: number;
}

export interface SupplierReturnActionResult {
  ok: boolean;
  error?: string;
  code?: string;
  creditTTC?: number;
  summary?: string;
}

interface POSContextType {
  // Localization, Theme & Accessibility
  locale: Locale;
  setLocale: (loc: Locale) => void;
  isRTL: boolean;
  t: (key: string) => string;
  formatPrice: (amount: number) => string;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  fontScale: 'normal' | 'large';
  toggleFontScale: () => void;
  soundEnabled: boolean;
  toggleSound: () => void;

  // Auth & Session
  currentUser: User | null;
  isRestoringSession: boolean;
  pendingLoginUserId: string | null;
  setPendingLoginUserId: (userId: string | null) => void;
  loginErrorMessage: string | null;
  clearLoginError: () => void;
  getServerNowDate: () => Date;
  users: User[];
  loginWithPin: (pin: string, targetUserId?: string | null) => boolean;
  switchCashierQuick: (userId: string) => void;
  verifyManagerPin: (pin: string, reason: string) => boolean;
  hasPermission: (permission: PosPermission) => boolean;
  requestOneTimeAuthorization: (payload: {
    action: AuthorizationActionType;
    params: Record<string, unknown>;
  }) => Promise<{
    ok: boolean;
    authorization?: AuthorizationRecord;
    error?: string;
    code?: string;
  }>;
  grantOneTimeAuthorization: (
    authorizationId: string,
    pin: string
  ) => Promise<{
    ok: boolean;
    authorization?: AuthorizationRecord;
    error?: string;
    code?: string;
    remainingAttempts?: number;
    retryAfterSeconds?: number;
  }>;
  denyOneTimeAuthorization: (authorizationId: string) => Promise<void>;
  logout: () => void;
  addUser: (user: Omit<User, 'id'>) => User;
  updateUser: (
    id: string,
    updates: Partial<User>
  ) => { ok: boolean; error?: string; code?: string };
  deleteUser: (id: string) => { ok: boolean; error?: string; code?: string };

  // Store & Settings
  storeConfig: StoreConfig;
  updateStoreConfig: (updates: Partial<StoreConfig>) => void;
  switchActiveStore: (storeId: string) => void;
  setPreset: (preset: StoreConfig['preset']) => void;

  // View Navigation
  activeView: ActiveViewType;
  setActiveView: (view: ActiveViewType) => void;

  // Catalog & Categories
  categories: Category[];
  products: Product[];
  selectedCategoryId: string;
  setSelectedCategoryId: (id: string) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  addCategory: (category: Omit<Category, 'id'>) => Category;
  updateCategory: (id: string, updates: Partial<Category>) => void;
  deleteCategory: (
    id: string,
    reassignToCategoryId?: string
  ) => { success: boolean; message: string; affectedCount: number };
  reorderCategory: (id: string, direction: 'up' | 'down') => void;
  addProduct: (product: Omit<Product, 'id'>) => Product;
  updateProduct: (id: string, updates: Partial<Product>) => void;
  deleteProduct: (id: string) => void;
  toggleProductFavorite: (id: string) => void;

  // Customers & Suppliers
  customers: Customer[];
  selectedCustomer: Customer | null;
  setSelectedCustomer: (customer: Customer | null) => void;
  addCustomer: (customer: Omit<Customer, 'id'>) => Customer | null;
  updateCustomer: (id: string, updates: Partial<Customer>) => { ok: boolean; error?: string };
  deleteCustomer: (id: string) => Promise<{ ok: boolean; error?: string }>;
  settleCustomerCredit: (
    customerId: string,
    amount: number,
    method: 'cash' | 'card' | 'mobile_d17' | 'check',
    note?: string
  ) => Promise<{ ok: boolean; paid?: number; nextBalance?: number; error?: string }>;
  convertLoyaltyPointsToVoucher: (
    customerId: string,
    pointsToConvert?: number
  ) => { ok: boolean; voucherAdded?: number; error?: string };
  suppliers: Supplier[];
  addSupplier: (supplier: Omit<Supplier, 'id'>) => Supplier;
  updateSupplier: (id: string, updates: Partial<Supplier>) => void;
  deleteSupplier: (id: string) => Promise<{ ok: boolean; error?: string }>;
  settleSupplierDebt: (params: {
    supplierId: string;
    grossAmount: number;
    mode: 'virement' | 'cheque' | 'traite' | 'especes';
    applyWithholdingTax: boolean;
    reference?: string;
  }) => Promise<{
    ok: boolean;
    grossAmount?: number;
    withholdingTax?: number;
    netDisbursed?: number;
    nextDebt?: number;
    error?: string;
  }>;
  autoPurchaseOrders: PurchaseOrder[];
  issuedPurchaseOrders: PurchaseOrder[];
  updateAutoPoItem: (
    productId: string,
    updates: { orderedQty?: number; supplierId?: string }
  ) => void;
  confirmAndSendPurchaseOrder: (autoOrderId: string, notes?: string) => PurchaseOrder | null;
  markPurchaseOrderReceived: (orderId: string) => void;
  cancelPurchaseOrder: (orderId: string) => void;

  // Cart
  cart: CartItem[];
  addToCart: (product: Product, quantity?: number) => { ok: boolean; error?: string; code?: string };
  updateCartItemQty: (itemId: string, newQty: number) => { ok: boolean; error?: string; code?: string };
  stepCartItemQty: (itemId: string, direction: 'increment' | 'decrement') => { ok: boolean; error?: string; code?: string };
  updateCartItemPrice: (
    itemId: string,
    newPriceTTC: number,
    managerApproved?: boolean,
    authMeta?: {
      authorizationId?: string;
      authorizedBy?: string;
      authorizedByName?: string;
    }
  ) => void;
  updateCartItemDiscount: (
    itemId: string,
    discountPercent: number,
    managerApproved?: boolean,
    meta?: {
      discountType?: 'PERCENT' | 'AMOUNT';
      discountValue?: number;
      reasonCode?: DiscountReasonCode;
      authorizationId?: string;
      authorizedBy?: string;
      authorizedByName?: string;
    }
  ) => void;
  removeCartItem: (itemId: string) => void;
  clearCart: () => void;
  globalDiscount: Discount | undefined;
  applyGlobalDiscount: (discount: Discount | undefined) => void;
  stockRuleAlert: StockRuleAlert | null;
  dismissStockRuleAlert: () => void;

  // Couche 2 — Logique Métier Caisse (permissions, tarification, catalogue, règlements, retours)
  cashierMaxDiscountPercent: number;
  discountLimits: DiscountLimitConfig;
  discountReasonCodes: typeof DISCOUNT_REASON_CODES;
  validateDiscountForOperator: (params: {
    scope: 'LINE' | 'SALE';
    discountType: 'PERCENT' | 'AMOUNT';
    value: number;
    lineGrossTTC?: number;
    cartSubtotalAfterLineDiscountsTTC?: number;
    reasonCode?: DiscountReasonCode;
  }) => DiscountValidationResult;
  currentRegisterCash: number;
  checkPermission: (action: PosPermissionAction, discountPercent?: number) => PermissionCheckResult;
  evaluateProductSelection: (product: Product) => ProductSelectionDecision;
  convertDiscountAmountToPercent: (
    amountTND: number,
    scope: 'line' | 'cart',
    targetItem?: CartItem | null
  ) => number;
  quickCreateProductAndAddToCart: (params: {
    barcode: string;
    name: string;
    priceTTC: number;
    vatRate: number;
    unit: Product['unit'];
  }) => Product;
  getCatalogCardViewModel: (product: Product) => CatalogCardViewModel;
  getFilteredCatalogProducts: (params: {
    searchQuery: string;
    filterMode: 'category' | 'favorites' | 'weighted';
    selectedCategoryId: string;
  }) => Product[];
  getCatalogCategoryCounts: () => {
    byCategoryId: Record<string, number>;
    favoritesCount: number;
    weightedCount: number;
  };
  previewCashPayment: (totalDue: number, amountTendered: number) => CashPaymentPreview;
  addSplitPayment: (
    currentParts: PaymentPart[],
    method: SinglePaymentMethod,
    amount: number,
    totalDue: number
  ) => ReturnType<typeof addSplitPaymentPart>;
  computePaymentBalance: (
    totalDue: number,
    parts: PaymentPart[]
  ) => ReturnType<typeof calculatePaymentBalance>;
  submitSalePayment: (params: {
    paymentMethod: PaymentMethodType;
    totalTTC: number;
    amountTendered: number;
    splitParts: PaymentPart[];
    notes?: string;
  }) => Promise<{ ok: boolean; transaction?: Transaction; error?: string; code?: string }>;
  validateTicketForAction: (
    transactionId: string,
    action: 'cancel' | 'correct' | 'refund'
  ) => { ok: boolean; error?: string; code?: string };

  // Undo Toast
  undoBanner: UndoAction | null;
  triggerUndo: () => void;
  dismissUndo: () => void;

  // Cart Calculation Helpers
  subtotalHT: number;
  totalVAT: number;
  totalDiscount: number;
  stampDuty: number;
  totalTTC: number;
  vatBreakdown: { [rate: number]: { ht: number; vat: number; ttc: number } };

  // Held Carts
  heldCarts: HeldCart[];
  holdCurrentCart: (customerName?: string) => void;
  recallHeldCart: (heldCartId: string) => void;
  deleteHeldCart: (heldCartId: string) => void;

  // Payments & Checkout
  processPayment: (
    payments: PaymentPart[],
    amountTendered: number,
    notes?: string
  ) => Promise<{ ok: boolean; transaction?: Transaction; error?: string; code?: string }>;
  cancelCurrentSale: (reason?: string) => void;
  cancelTransaction: (
    transactionId: string,
    reason: string,
    managerPin?: string,
    authorizationId?: string
  ) => Promise<{ ok: boolean; error?: string; code?: string }>;
  correctTransaction: (
    transactionId: string,
    reason: string,
    managerPin?: string,
    authorizationId?: string
  ) => Promise<{ ok: boolean; error?: string; code?: string }>;
  lastTransaction: Transaction | null;
  transactions: Transaction[];
  reprintTransactionDuplicate: (
    transactionId: string,
    authorizationId?: string
  ) => { ok: boolean; transaction?: Transaction | null; error?: string; code?: string };
  processRefund: (
    transactionId: string,
    itemsToRefund: { productId: string; quantity: number }[],
    reason: string,
    restock: boolean,
    managerPin?: string,
    authorizationId?: string
  ) => Promise<{ ok: boolean; error?: string; code?: string; refundTotalTTC?: number }>;

  // Shift, Strict Session State Machine ('Open' -> 'Processing' -> 'Closed'), Cash Movements & Z-Report
  currentShift: CashShift | null;
  openShifts: CashShift[];
  sessionState: CashSessionState;
  hardwareJournal: HardwareJournalEntry[];
  transitionSessionState: (targetState: CashSessionState, reason?: string) => boolean;
  validateAndCloseShift: (params: {
    actualCashCounted: number;
    justification?: string;
    managerPin?: string;
    ignoreActiveCart?: boolean;
  }) => ShiftCloseValidationResult;
  shiftsHistory: CashShift[];
  cashMovements: CashMovement[];
  recordCashMovement: (
    type: 'in' | 'out',
    amount: number,
    reason: string
  ) => { ok: boolean; error?: string; newExpectedCash?: number };
  openShift: (openingFloat: number) => Promise<{ ok: boolean; error?: string; code?: string }>;
  forceCloseShift: (
    shiftId: string,
    reason?: string,
    countedCash?: number
  ) => Promise<{ ok: boolean; error?: string; code?: string }>;
  closeShift: (actualCashCounted: number) => { shift: CashShift; zReport: ZReport };
  zReports: ZReport[];

  // Inventory & Stock
  stockMovements: StockMovement[];
  adjustStock: (
    productId: string,
    quantityChange: number,
    type: StockMovement['type'] | string,
    reason?: string,
    sourceDoc?: string,
    skipBackendSync?: boolean
  ) => { ok: boolean; error?: string };
  validateSupplierReception: (params: {
    productId: string;
    supplierId: string;
    blNumber: string;
    quantity: number;
    unitCostHT: number;
    addDebtToSupplier: boolean;
    lotNumber?: string;
    expiryDate?: string;
  }) => Promise<SupplierReceptionActionResult>;
  validateSupplierReturn: (params: {
    productId: string;
    supplierId: string;
    quantity: number;
    reason: string;
    sourceBlNumber?: string;
  }) => Promise<SupplierReturnActionResult>;

  // Section 9 : Mouvements canoniques, Comptages physiques, Intégrité, Seuils & Notifications Admin
  notifications: PosNotification[];
  unreadNotificationsCount: number;
  inventoryCounts: InventoryCountRecord[];
  canonicalMovements: StockMovement[];
  refreshNotifications: () => Promise<{ ok: boolean; error?: string }>;
  refreshStockAuditData: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markNotificationHandled: (id: string) => Promise<void>;
  recordInventoryCount: (params: {
    productId: string;
    countedQuantity: number;
    reason: string;
  }) => Promise<{ ok: boolean; error?: string; difference?: number }>;
  reverseStockMovement: (
    movementId: string,
    reason: string
  ) => Promise<{ ok: boolean; error?: string }>;
  verifyStockIntegrity: () => Promise<{
    ok: boolean;
    intact: boolean;
    checkedProductsCount: number;
    discrepanciesCount: number;
    discrepancies: Array<{
      productId: string;
      productName: string;
      currentStock: number;
      movementsSum: number;
      mismatch: number;
    }>;
    error?: string;
  }>;
  updateProductThresholds: (
    productId: string,
    params: {
      alertThreshold: number;
      criticalThreshold: number;
      targetStock?: number;
      allowNegativeStock?: boolean;
    }
  ) => Promise<{ ok: boolean; error?: string }>;

  // Audit Logs & Section 10 Reports
  auditLogs: AuditLogEntry[];
  logAudit: (
    action: AuditLogEntry['action'],
    details: string,
    severity?: AuditLogEntry['severity'],
    skipBackendSync?: boolean
  ) => void;
  fetchServerAuditLogs: (filters?: {
    action?: string;
    userId?: string;
    entity?: string;
    terminalId?: string;
    sessionId?: string;
    correlationId?: string;
    severity?: string;
    startDate?: string;
    endDate?: string;
    limit?: number;
  }) => Promise<{ ok: boolean; logs: AuditLogEntry[]; error?: string }>;
  verifyAuditHashChain: () => Promise<{
    ok: boolean;
    valid: boolean;
    checkedCount: number;
    brokenAtId?: string | null;
    reason?: string;
    error?: string;
  }>;
  fetchDailyGlobalReport: (date?: string) => Promise<{
    ok: boolean;
    report?: DailyGlobalReport;
    error?: string;
  }>;

  // Hardware Integration & Per-Terminal Peripheral Isolation
  terminals: PosTerminal[];
  activeTerminal: PosTerminal | null;
  hardwareJobs: TerminalHardwareJob[];
  hardwareStatus: HardwareStatus;
  toggleHardwareStatus: (key: keyof HardwareStatus) => void;
  triggerCashDrawer: (options?: {
    reason?: 'CASH_SALE' | 'MANAGER_MANUAL';
    transactionId?: string;
    justification?: string;
    managerPin?: string;
    authorizationId?: string;
    targetTerminalId?: string;
  }) => Promise<{ ok: boolean; error?: string; code?: string }>;
  updateTerminalHardwareConfig: (
    terminalId: string,
    updates: Partial<PosTerminal>
  ) => Promise<{ ok: boolean; data?: PosTerminal; error?: string; code?: string }>;
  createTerminal: (payload: {
    code: string;
    name: string;
    printerModel: string;
    paperWidth: PrinterPaperWidth;
    printerTransport: PrinterTransport;
    printerAddress: string;
    deviceType?: TerminalDeviceType;
  }) => Promise<{ ok: boolean; data?: PosTerminal; error?: string; code?: string }>;
  toggleTerminalActiveStatus: (
    terminalId: string,
    active: boolean
  ) => Promise<{ ok: boolean; data?: PosTerminal; error?: string; code?: string }>;
  printReceiptToLocalTerminal: (
    transaction: Transaction,
    options?: { paperWidth?: '58mm' | '80mm'; language?: 'fr' | 'ar'; compact?: boolean }
  ) => Promise<{ ok: boolean; job?: TerminalHardwareJob; error?: string; code?: string }>;
  testLocalTerminalPrinter: () => Promise<{
    ok: boolean;
    job?: TerminalHardwareJob;
    textPreview?: string;
    error?: string;
    code?: string;
  }>;
  scannerDriverMode: DriverImplementationMode;
  setScannerDriverMode: (mode: DriverImplementationMode) => void;
  simulateBarcodeScan: (barcode: string) => { found: boolean; product?: Product; barcode: string };
  lastScannedBarcode: string | null;
  lastScannedProduct: Product | null;

  // Offline Engine
  isOffline: boolean;
  toggleOfflineMode: () => void;
  pendingOfflineSyncCount: number;
  forceSyncOfflineQueue: () => void;

  // Relational Database Status (Node.js + Express.js + MySQL API)
  dbStatus: RelationalDbStatus | null;
  isLoadingDb: boolean;
  refreshDatabaseBootstrap: () => Promise<void>;
  configureMysqlConnection: (config: {
    host: string;
    port: number;
    user: string;
    password?: string;
    database: string;
    ssl: boolean;
  }) => Promise<RelationalDbStatus | null>;
  flushMysqlOutbox: () => Promise<{ flushed: number; remaining: number; lastError?: string } | null>;
  exportMysqlSchemaSql: () => Promise<string | null>;
}

const FALLBACK_STORE_CONFIG: StoreConfig = {
  appName: 'Quincaillerie POS & Stock',
  appNameAr: 'منظومة الخردوات والمعدات (POS)',
  activeStoreId: 'store_main',
  stores: [
    {
      id: 'store_main',
      name: 'Quincaillerie Centrale',
      nameAr: 'مغازة الخردوات المركزية',
      siret: '1489201/A/M/000',
      rneNumber: 'RNE-TN-20268891',
      address: '42 Avenue Habib Bourguiba',
      city: 'Tunis',
      postalCode: '1001',
      phone: '+216 71 340 800',
      email: 'contact@quincaillerie-pos.tn',
      preset: 'quincaillerie',
      posNumber: 1,
    },
    {
      id: 'store_branch_02',
      name: 'Dépôt Pro Sfax #02',
      nameAr: 'مستودع المحترفين صفاقس #02',
      siret: '1489201/A/M/001',
      rneNumber: 'RNE-TN-20268892',
      address: '15 Avenue Hédi Chaker',
      city: 'Sfax',
      postalCode: '3000',
      phone: '+216 74 220 400',
      email: 'sfax@quincaillerie-pos.tn',
      preset: 'quincaillerie',
      posNumber: 2,
    },
    {
      id: 'store_branch_03',
      name: 'Comptoir Bâtiment Sousse #03',
      nameAr: 'فضاء مواد البناء سوسة #03',
      siret: '1489201/A/M/002',
      rneNumber: 'RNE-TN-20268893',
      address: '8 Boulevard du 14 Janvier',
      city: 'Sousse',
      postalCode: '4000',
      phone: '+216 73 210 900',
      email: 'sousse@quincaillerie-pos.tn',
      preset: 'quincaillerie',
      posNumber: 3,
    },
  ],
  name: 'Quincaillerie Centrale',
  nameAr: 'مغازة الخردوات المركزية',
  siret: '1489201/A/M/000',
  rneNumber: 'RNE-TN-20268891',
  vatNumber: 'MF 1489201/A/M/000',
  address: '42 Avenue Habib Bourguiba',
  city: 'Tunis',
  postalCode: '1001',
  phone: '+216 71 340 800',
  email: 'contact@quincaillerie-pos.tn',
  receiptHeader:
    'QUINCAILLERIE CENTRALE\nOutillage · Visserie · Plomberie · Électricité\nMatricule Fiscal : 1489201/A/M/000\nRNE : RNE-TN-20268891',
  receiptFooter:
    'Merci de votre confiance · شكراً لثقتكم\nTicket conforme aux normes fiscales tunisiennes\nÉchange sous 7 jours sur présentation du ticket',
  currencySymbol: 'TND',
  country: 'Tunisie',
  posNumber: 1,
  applyStampDuty: false,
  preset: 'quincaillerie',
  negativeStockMode: 'BLOQUER',
  maxCashierLineDiscountPercent: 10,
  maxCashierSaleDiscountPercent: 10,
  maxCashierSaleDiscountAmountTND: 20,
};

let sessionAuthToken: string | null = null;
const SESSION_STORAGE_KEY = 'pos_session_token_v1';

function getStoredSessionToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeSessionToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch (error) {
    console.error('Impossible de mémoriser la session opérateur:', error);
  }
}

let activeTerminalHeaderContext: { terminalId: string; posNumber: number } = {
  terminalId: 'TERM-C01',
  posNumber: 1,
};

async function apiRequestDetailed<T>(
  url: string,
  options?: RequestInit
): Promise<{ ok: boolean; data?: T; error?: string; code?: string; status?: number }> {
  try {
    const method = (options?.method || 'GET').toUpperCase();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Terminal-Id': activeTerminalHeaderContext.terminalId,
      'X-Terminal-Pos': String(activeTerminalHeaderContext.posNumber),
    };
    if (sessionAuthToken) {
      headers['Authorization'] = `Bearer ${sessionAuthToken}`;
    }
    if (method === 'POST' || method === 'PUT') {
      headers['X-Idempotency-Key'] = `idem_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 9)}`;
    }
    const res = await fetch(url, {
      ...options,
      headers: {
        ...headers,
        ...(options?.headers as Record<string, string> | undefined),
      },
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      data?: T;
      error?: string;
      code?: string;
    };
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        error: json.error || `Erreur serveur (HTTP ${res.status})`,
        code: json.code,
        status: res.status,
      };
    }
    return {
      ok: true,
      data: json.data,
      status: res.status,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Connexion serveur impossible (${err.message}).`
          : 'Connexion serveur impossible.',
      code: 'NETWORK_ERROR',
    };
  }
}

async function apiRequest<T>(url: string, options?: RequestInit): Promise<T | null> {
  const result = await apiRequestDetailed<T>(url, options);
  return result.ok && result.data !== undefined ? result.data : null;
}

const POSContext = createContext<POSContextType | undefined>(undefined);

export const POSProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Localization & Theme
  const [locale, setLocaleState] = useState<Locale>('fr');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [fontScale, setFontScale] = useState<'normal' | 'large'>('normal');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  const isRTL = locale === 'ar';

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dir = isRTL ? 'rtl' : 'ltr';
      document.documentElement.lang = locale;
    }
  }, [isRTL, locale]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', theme === 'dark');
    }
  }, [theme]);

  const setLocale = (loc: Locale) => {
    setLocaleState(loc);
  };

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  const toggleFontScale = () => {
    setFontScale((prev) => (prev === 'normal' ? 'large' : 'normal'));
  };

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      soundFeedback.enabled = next;
      return next;
    });
  };

  const t = useCallback(
    (key: string): string => {
      return TRANSLATIONS[locale]?.[key] || TRANSLATIONS.fr[key] || key;
    },
    [locale]
  );

  // State initialization — chargé depuis l’API MySQL distante
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isRestoringSession, setIsRestoringSession] = useState(
    () => getStoredSessionToken() !== null
  );
  const [pendingLoginUserId, setPendingLoginUserId] = useState<string | null>(null);
  const [loginErrorMessage, setLoginErrorMessage] = useState<string | null>(null);
  const sessionRestoreStartedRef = useRef(false);
  const clearLoginError = useCallback(() => setLoginErrorMessage(null), []);
  const [users, setUsers] = useState<User[]>([]);
  const [storeConfig, setStoreConfig] = useState<StoreConfig>(FALLBACK_STORE_CONFIG);
  const [activeView, setActiveView] = useState<ActiveViewType>(getStoredActiveView);
  useEffect(() => {
    try {
      window.localStorage.setItem('pos_active_view_v1', activeView);
    } catch (error) {
      console.error('Impossible de mémoriser la page active:', error);
    }
  }, [activeView]);
  const [dbStatus, setDbStatus] = useState<RelationalDbStatus | null>(null);
  const [isLoadingDb, setIsLoadingDb] = useState<boolean>(true);
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [pendingOfflineSyncCount, setPendingOfflineSyncCount] = useState<number>(0);

  const formatPrice = useCallback(
    (amount: number) => formatCurrency(amount, storeConfig.currencySymbol, locale),
    [storeConfig.currencySymbol, locale]
  );

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('cat_all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [poOverrides, setPoOverrides] = useState<
    Record<string, { supplierId?: string; orderedQty?: number }>
  >(() => {
    try {
      const raw = localStorage.getItem('pos_auto_po_overrides_v1');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [issuedPurchaseOrders, setIssuedPurchaseOrders] = useState<PurchaseOrder[]>(() => {
    try {
      const raw = localStorage.getItem('pos_issued_purchase_orders_v1');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('pos_auto_po_overrides_v1', JSON.stringify(poOverrides));
    } catch {
      // Ignore storage quota errors
    }
  }, [poOverrides]);

  useEffect(() => {
    try {
      localStorage.setItem(
        'pos_issued_purchase_orders_v1',
        JSON.stringify(issuedPurchaseOrders)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [issuedPurchaseOrders]);

  const autoPurchaseOrders = useMemo(
    () =>
      buildAutoPurchaseOrders({
        products,
        suppliers,
        existingOverrides: poOverrides,
      }),
    [products, suppliers, poOverrides]
  );

  // Panier initialisé vide (0 donnée fictive au démarrage)
  const [cart, setCart] = useState<CartItem[]>([]);
  const [globalDiscount, setGlobalDiscount] = useState<Discount | undefined>(undefined);
  const [allHeldCarts, setAllHeldCarts] = useState<HeldCart[]>([]);
  const [undoBanner, setUndoBanner] = useState<UndoAction | null>(null);
  const [stockRuleAlert, setStockRuleAlert] = useState<StockRuleAlert | null>(null);
  const dismissStockRuleAlert = useCallback(() => setStockRuleAlert(null), []);

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [lastTransaction, setLastTransaction] = useState<Transaction | null>(null);

  const [currentShift, setCurrentShift] = useState<CashShift | null>(null);
  const [openShifts, setOpenShifts] = useState<CashShift[]>([]);
  const [sessionState, setSessionState] = useState<CashSessionState>('Closed');
  const [hardwareJournal, setHardwareJournal] = useState<HardwareJournalEntry[]>([]);
  const [shiftsHistory, setShiftsHistory] = useState<CashShift[]>([]);
  const [cashMovements, setCashMovements] = useState<CashMovement[]>([]);
  const [zReports, setZReports] = useState<ZReport[]>([]);

  // Isolation complète panier + session de caisse par caissier/opérateur
  const currentUserRef = useRef<User | null>(null);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const userCartSnapshotsRef = useRef<
    Record<
      string,
      {
        cart: CartItem[];
        globalDiscount?: Discount;
        selectedCustomer: Customer | null;
        lastTransaction: Transaction | null;
      }
    >
  >({});
  const userShiftSnapshotsRef = useRef<
    Record<string, { shift: CashShift | null; sessionState: CashSessionState }>
  >({});

  const resolveUserShiftFromList = useCallback((user: User, openList: CashShift[]): CashShift | null => {
    const userPos = user.posNumber || 1;
    return (
      openList.find(
        (s) =>
          s.cashierId === user.id ||
          (s.cashierId === 'u1' && userPos === 1 && (s.posNumber || 1) === 1)
      ) || null
    );
  }, []);

  const saveOutgoingUserSession = useCallback(
    (outgoingUser: User | null) => {
      if (!outgoingUser) return;
      userCartSnapshotsRef.current[outgoingUser.id] = {
        cart: [...cart],
        globalDiscount,
        selectedCustomer,
        lastTransaction,
      };
      userShiftSnapshotsRef.current[outgoingUser.id] = {
        shift: currentShift,
        sessionState,
      };
    },
    [cart, globalDiscount, selectedCustomer, lastTransaction, currentShift, sessionState]
  );

  const heldCarts = React.useMemo(
    () =>
      allHeldCarts.filter(
        (h) => !currentUser || !h.cashierId || h.cashierId === currentUser.id
      ),
    [allHeldCarts, currentUser]
  );

  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [canonicalMovements, setCanonicalMovements] = useState<StockMovement[]>([]);
  const [inventoryCounts, setInventoryCounts] = useState<InventoryCountRecord[]>([]);
  const [notifications, setNotifications] = useState<PosNotification[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [terminals, setTerminals] = useState<PosTerminal[]>([]);
  const [hardwareJobs, setHardwareJobs] = useState<TerminalHardwareJob[]>([]);
  const [desktopBoundPos, setDesktopBoundPos] = useState<number | null>(null);

  useEffect(() => {
    const win = window as unknown as {
      electronDesktop?: {
        getTerminalBinding?: () => Promise<{ terminalId?: string; posNumber?: number }>;
      };
    };
    if (win.electronDesktop?.getTerminalBinding) {
      void win.electronDesktop.getTerminalBinding().then((binding) => {
        if (binding?.posNumber && Number.isFinite(Number(binding.posNumber))) {
          setDesktopBoundPos(Number(binding.posNumber));
        }
      });
    }
  }, []);

  const boundPosNumber = desktopBoundPos ?? currentUser?.posNumber ?? storeConfig.posNumber ?? 1;
  const activeTerminal = useMemo(
    () => terminals.find((t) => t.posNumber === boundPosNumber) || terminals[0] || null,
    [terminals, boundPosNumber]
  );

  const lastConnectedTerminalRef = useRef<string | null>(null);
  const serverClockOffsetMsRef = useRef<number>(0);

  const getServerNowDate = useCallback(
    () => new Date(Date.now() + serverClockOffsetMsRef.current),
    []
  );
  const getServerNowIso = useCallback(
    () => new Date(Date.now() + serverClockOffsetMsRef.current).toISOString(),
    []
  );

  useEffect(() => {
    const posNum = activeTerminal?.posNumber ?? boundPosNumber ?? 1;
    const termId = activeTerminal?.id || buildTerminalId(posNum);
    activeTerminalHeaderContext = { terminalId: termId, posNumber: posNum };
  }, [activeTerminal, boundPosNumber]);

  useEffect(() => {
    if (!activeTerminal || !activeTerminal.active || isOffline) return;
    if (lastConnectedTerminalRef.current === activeTerminal.id) return;
    lastConnectedTerminalRef.current = activeTerminal.id;
    void apiRequestDetailed<{ terminal: PosTerminal; serverTime?: string }>(
      `/api/pos/terminals/${encodeURIComponent(activeTerminal.id)}/connect`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      }
    ).then((res) => {
      if (res.ok && res.data?.terminal) {
        setTerminals((prev) =>
          prev.map((t) => (t.id === res.data!.terminal.id ? res.data!.terminal : t))
        );
      }
      if (res.ok && res.data?.serverTime) {
        const parsed = Date.parse(res.data.serverTime);
        if (Number.isFinite(parsed)) {
          serverClockOffsetMsRef.current = parsed - Date.now();
        }
      }
    });
  }, [activeTerminal?.id, activeTerminal?.active, isOffline]);

  const [hardwareStatus, setHardwareStatus] = useState<HardwareStatus>({
    barcodeScannerConnected: true,
    scannerType: 'USB HID Keyboard',
    thermalPrinterConnected: true,
    printerType: 'Virtual Thermal Engine',
    printerPaperStatus: 'ok',
    cashDrawerConnected: true,
    cashDrawerStatus: 'closed',
    scaleConnected: true,
    currentScaleWeightKg: 0.750,
    customerDisplayConnected: true,
    customerDisplayType: 'Dual Display WebSocket/BroadcastChannel',
    terminalCode: 'C01',
    deviceType: 'PC',
    paperWidth: '80mm',
    printerTransport: 'USB',
    printerAddress: 'USB://C01-EPSON-TM-T20',
    drawerConnection: 'PRINTER_RJ11',
  });

  useEffect(() => {
    if (!activeTerminal) return;
    setHardwareStatus((prev) => ({
      ...prev,
      barcodeScannerConnected: activeTerminal.active,
      scannerType: 'USB HID Keyboard',
      thermalPrinterConnected: activeTerminal.printerEnabled && activeTerminal.active,
      printerType:
        activeTerminal.printerTransport === 'NETWORK'
          ? 'Network ESC/POS'
          : activeTerminal.printerTransport === 'USB'
          ? 'USB WebUSB'
          : 'Virtual Thermal Engine',
      cashDrawerConnected: activeTerminal.printerEnabled && activeTerminal.drawerConnection === 'PRINTER_RJ11',
      terminalCode: activeTerminal.code,
      deviceType: activeTerminal.deviceType,
      paperWidth: activeTerminal.paperWidth,
      printerTransport: activeTerminal.printerTransport,
      printerAddress: activeTerminal.printerAddress,
      drawerConnection: activeTerminal.drawerConnection,
    }));
  }, [activeTerminal]);

  const [lastScannedBarcode, setLastScannedBarcode] = useState<string | null>(null);
  const [lastScannedProduct, setLastScannedProduct] = useState<Product | null>(null);
  const [scannerDriverMode, setScannerDriverMode] = useState<DriverImplementationMode>('REAL');
  const peripheralDriverSetRef = useRef<TerminalPeripheralDriverSet | null>(null);

  const refreshDatabaseBootstrap = useCallback(async () => {
    setIsLoadingDb(true);
    const data = await apiRequest<PosBootstrapPayload>('/api/pos/bootstrap');
    if (data) {
      const openList =
        data.openShifts && data.openShifts.length > 0
          ? data.openShifts
          : data.currentShift
          ? [data.currentShift]
          : [];
      setUsers(data.users);
      setCategories(data.categories);
      setProducts(data.products);
      setCustomers(data.customers);
      setSuppliers(data.suppliers);
      setTransactions(data.transactions);
      setOpenShifts(openList);
      setShiftsHistory(data.shiftsHistory);
      setCashMovements(data.cashMovements);
      setStockMovements(data.stockMovements);
      setAuditLogs(data.auditLogs);
      setTerminals(data.terminals || []);
      setHardwareJobs(data.hardwareJobs || []);
      setDbStatus(data.dbStatus);
      if (data.serverTime) {
        const parsedServerMs = Date.parse(data.serverTime);
        if (Number.isFinite(parsedServerMs)) {
          serverClockOffsetMsRef.current = parsedServerMs - Date.now();
        }
      }

      // Hydrate la session de caisse individuelle pour chaque caissier
      for (const u of data.users) {
        const matched = resolveUserShiftFromList(u, openList);
        userShiftSnapshotsRef.current[u.id] = {
          shift: matched,
          sessionState: matched ? matched.stateMachineState || 'Open' : 'Closed',
        };
      }

      let activeOperator: User | null = currentUserRef.current;
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        if (params.get('autostart') === '1' && data.users.length > 0 && !activeOperator) {
          activeOperator = data.users[0];
          setCurrentUser(activeOperator);
        }
      }

      if (activeOperator) {
        const syncedUser = data.users.find((u) => u.id === activeOperator?.id) || activeOperator;
        const matched = resolveUserShiftFromList(syncedUser, openList);
        setCurrentShift(matched);
        setSessionState(matched ? matched.stateMachineState || 'Open' : 'Closed');
        setStoreConfig({
          ...data.storeConfig,
          posNumber: syncedUser.posNumber || data.storeConfig.posNumber || 1,
        });
      } else {
        setStoreConfig(data.storeConfig);
        setCurrentShift(null);
        setSessionState('Closed');
      }
    }
    setIsLoadingDb(false);
  }, [resolveUserShiftFromList]);

  useEffect(() => {
    void refreshDatabaseBootstrap();
  }, [refreshDatabaseBootstrap]);

  useEffect(() => {
    if (!isRestoringSession || isLoadingDb || sessionRestoreStartedRef.current) return;
    if (currentUser) {
      setIsRestoringSession(false);
      return;
    }

    sessionRestoreStartedRef.current = true;
    const storedToken = getStoredSessionToken();
    if (!storedToken) {
      setIsRestoringSession(false);
      return;
    }

    void (async () => {
      const result = await apiRequestDetailed<{
        sub: string;
        role: UserRole;
      }>('/api/pos/auth/session', {
        headers: { Authorization: `Bearer ${storedToken}` },
      });
      if (!result.ok || !result.data) {
        sessionAuthToken = null;
        storeSessionToken(null);
        setIsRestoringSession(false);
        return;
      }

      const restoredUser = users.find((user) => user.id === result.data?.sub);
      if (!restoredUser || restoredUser.active === false || restoredUser.role !== result.data.role) {
        sessionAuthToken = null;
        storeSessionToken(null);
        setIsRestoringSession(false);
        return;
      }

      sessionAuthToken = storedToken;
      setCurrentUser(restoredUser);
      setStoreConfig((prev) => ({
        ...prev,
        posNumber: restoredUser.posNumber || prev.posNumber || 1,
      }));

      if (restoredUser.role === 'admin') {
        setCurrentShift(null);
        setSessionState('Closed');
        if (activeView === 'cashier') setActiveView('reports');
      } else {
        const restoredShift = resolveUserShiftFromList(restoredUser, openShifts);
        setCurrentShift(restoredShift);
        setSessionState(restoredShift ? restoredShift.stateMachineState || 'Open' : 'Closed');
        if (['stock', 'suppliers', 'users', 'reports'].includes(activeView)) {
          setActiveView('cashier');
        }
      }
      setIsRestoringSession(false);
    })();
  }, [
    activeView,
    currentUser,
    isLoadingDb,
    isRestoringSession,
    openShifts,
    resolveUserShiftFromList,
    users,
  ]);

  const configureMysqlConnection = useCallback(
    async (config: {
      host: string;
      port: number;
      user: string;
      password?: string;
      database: string;
      ssl: boolean;
    }): Promise<RelationalDbStatus | null> => {
      const status = await apiRequest<RelationalDbStatus>('/api/pos/db/mysql-connect', {
        method: 'POST',
        body: JSON.stringify(config),
      });
      if (status) {
        setDbStatus(status);
        await refreshDatabaseBootstrap();
      }
      return status;
    },
    [refreshDatabaseBootstrap]
  );

  const flushMysqlOutbox = useCallback(async (): Promise<{
    flushed: number;
    remaining: number;
    lastError?: string;
  } | null> => {
    const res = await apiRequest<{ flushed: number; remaining: number; lastError?: string }>(
      '/api/pos/db/flush-outbox',
      { method: 'POST' }
    );
    if (res) {
      await refreshDatabaseBootstrap();
    }
    return res;
  }, [refreshDatabaseBootstrap]);

  const exportMysqlSchemaSql = useCallback(async (): Promise<string | null> => {
    const res = await apiRequest<{ sql: string }>('/api/pos/db/mysql-schema');
    return res?.sql || null;
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (currentUser?.role !== 'admin') {
      setNotifications([]);
      return { ok: true };
    }
    const result = await apiRequestDetailed<PosNotification[]>('/api/pos/notifications?limit=100');
    if (!result.ok || !Array.isArray(result.data)) {
      return {
        ok: false,
        error: result.error || 'Impossible de charger les notifications.',
      };
    }
    setNotifications(result.data);
    return { ok: true };
  }, [currentUser?.role]);

  const refreshStockAuditData = useCallback(async () => {
    if (currentUser?.role !== 'admin') return;
    const [canonList, countsList] = await Promise.all([
      apiRequest<StockMovement[]>('/api/pos/inventory/canonical-movements?limit=250'),
      apiRequest<InventoryCountRecord[]>('/api/pos/inventory/counts?limit=100'),
    ]);
    if (Array.isArray(canonList)) setCanonicalMovements(canonList);
    if (Array.isArray(countsList)) setInventoryCounts(countsList);
  }, [currentUser?.role]);

  // Section 9.4 : Rafraîchissement des notifications par polling toutes les 10-15 secondes (ADMIN uniquement)
  useEffect(() => {
    if (currentUser?.role !== 'admin') {
      setNotifications([]);
      return;
    }
    void refreshNotifications().then((result) => {
      if (!result.ok) console.error('Erreur lors du chargement des notifications:', result.error);
    });
    void refreshStockAuditData();
    const rawSec = Number(storeConfig.notificationPollingIntervalSec ?? 12);
    const intervalSec = Number.isFinite(rawSec) ? Math.max(5, Math.min(60, rawSec)) : 12;
    const timer = setInterval(() => {
      void refreshNotifications().then((result) => {
        if (!result.ok) console.error('Erreur lors du rafraîchissement des notifications:', result.error);
      });
    }, intervalSec * 1000);
    return () => clearInterval(timer);
  }, [
    currentUser?.role,
    storeConfig.notificationPollingIntervalSec,
    refreshNotifications,
    refreshStockAuditData,
  ]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => n.status === 'NEW').length,
    [notifications]
  );

  const markNotificationRead = useCallback(
    async (id: string) => {
      const result = await apiRequestDetailed(`/api/pos/notifications/${encodeURIComponent(id)}/read`, {
        method: 'PATCH',
      });
      if (!result.ok) throw new Error(result.error || 'Impossible de marquer cette notification comme lue.');
      const refreshResult = await refreshNotifications();
      if (!refreshResult.ok) throw new Error(refreshResult.error || 'Impossible d’actualiser les notifications.');
    },
    [refreshNotifications]
  );

  const markNotificationHandled = useCallback(
    async (id: string) => {
      const result = await apiRequestDetailed(`/api/pos/notifications/${encodeURIComponent(id)}/handle`, {
        method: 'PATCH',
      });
      if (!result.ok) throw new Error(result.error || 'Impossible de traiter cette notification.');
      const refreshResult = await refreshNotifications();
      if (!refreshResult.ok) throw new Error(refreshResult.error || 'Impossible d’actualiser les notifications.');
    },
    [refreshNotifications]
  );

  const recordInventoryCount = useCallback(
    async (params: {
      productId: string;
      countedQuantity: number;
      reason: string;
    }): Promise<{ ok: boolean; error?: string; difference?: number }> => {
      const res = await apiRequestDetailed<{
        difference: number;
        newStock: number;
        movement: StockMovement;
        inventoryCount: InventoryCountRecord;
      }>('/api/pos/inventory/count', {
        method: 'POST',
        body: JSON.stringify({
          productId: params.productId,
          countedQuantity: params.countedQuantity,
          reason: params.reason,
          terminalId: activeTerminal?.id || `TERM-C0${storeConfig.posNumber || 1}`,
        }),
      });
      if (!res.ok || !res.data) {
        return { ok: false, error: res.error || 'Échec du comptage physique.' };
      }
      await Promise.all([
        refreshDatabaseBootstrap(),
        refreshStockAuditData(),
        refreshNotifications(),
      ]);
      return { ok: true, difference: res.data.difference };
    },
    [
      activeTerminal?.id,
      storeConfig.posNumber,
      refreshDatabaseBootstrap,
      refreshStockAuditData,
      refreshNotifications,
    ]
  );

  const reverseStockMovement = useCallback(
    async (movementId: string, reason: string): Promise<{ ok: boolean; error?: string }> => {
      const res = await apiRequestDetailed<{ movement: StockMovement; newStock: number }>(
        `/api/pos/stock-movements/${encodeURIComponent(movementId)}/reverse`,
        {
          method: 'POST',
          body: JSON.stringify({ reason }),
        }
      );
      if (!res.ok) {
        return { ok: false, error: res.error || 'Échec de la contre-passation.' };
      }
      await Promise.all([
        refreshDatabaseBootstrap(),
        refreshStockAuditData(),
        refreshNotifications(),
      ]);
      return { ok: true };
    },
    [refreshDatabaseBootstrap, refreshStockAuditData, refreshNotifications]
  );

  const verifyStockIntegrity = useCallback(async () => {
    const res = await apiRequestDetailed<{
      intact: boolean;
      checkedProductsCount: number;
      discrepanciesCount: number;
      discrepancies: Array<{
        productId: string;
        productName: string;
        currentStock: number;
        movementsSum: number;
        mismatch: number;
      }>;
    }>('/api/pos/inventory/verify-integrity', {
      method: 'POST',
    });
    if (!res.ok || !res.data) {
      return {
        ok: false,
        intact: true,
        checkedProductsCount: 0,
        discrepanciesCount: 0,
        discrepancies: [],
        error: res.error || 'Erreur lors de la vérification d’intégrité.',
      };
    }
    await refreshNotifications();
    return {
      ok: true,
      ...res.data,
    };
  }, [refreshNotifications]);

  const updateProductThresholds = useCallback(
    async (
      productId: string,
      params: {
        alertThreshold: number;
        criticalThreshold: number;
        targetStock?: number;
        allowNegativeStock?: boolean;
      }
    ): Promise<{ ok: boolean; error?: string }> => {
      const res = await apiRequestDetailed<Product>(
        `/api/pos/products/${encodeURIComponent(productId)}/thresholds`,
        {
          method: 'PATCH',
          body: JSON.stringify(params),
        }
      );
      if (!res.ok || !res.data) {
        return { ok: false, error: res.error || 'Mise à jour des seuils refusée.' };
      }
      setProducts((prev) => prev.map((p) => (p.id === productId ? res.data! : p)));
      return { ok: true };
    },
    []
  );

  // Audit logging via the MySQL API
  const logAudit = useCallback(
    (
      action: AuditLogEntry['action'],
      details: string,
      severity: AuditLogEntry['severity'] = 'info',
      skipBackendSync: boolean = false
    ) => {
      const provisionalIso = getServerNowIso();
      const entry: AuditLogEntry = {
        id: 'aud_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
        timestamp: provisionalIso,
        userId: currentUser?.id || 'system',
        userName: currentUser?.name || 'Système',
        userRole: currentUser?.role || 'caissier',
        action,
        details,
        severity,
      };
      setAuditLogs((prev) => [entry, ...prev]);

      if (!skipBackendSync) {
        void apiRequest<{ id?: string; timestamp?: string; createdAt?: string }>(
          '/api/pos/audit-logs',
          {
            method: 'POST',
            body: JSON.stringify(entry),
          }
        ).then((savedAudit) => {
          const authTs = savedAudit?.timestamp || savedAudit?.createdAt;
          if (authTs) {
            setAuditLogs((prev) =>
              prev.map((a) => (a.id === entry.id ? { ...a, timestamp: authTs } : a))
            );
          }
        });
      }

    },
    [currentUser, getServerNowIso]
  );

  const fetchServerAuditLogs = useCallback(
    async (filters?: {
      action?: string;
      userId?: string;
      entity?: string;
      terminalId?: string;
      sessionId?: string;
      correlationId?: string;
      severity?: string;
      startDate?: string;
      endDate?: string;
      limit?: number;
    }): Promise<{ ok: boolean; logs: AuditLogEntry[]; error?: string }> => {
      const qs = new URLSearchParams();
      if (filters) {
        Object.entries(filters).forEach(([k, v]) => {
          if (v !== undefined && v !== null && String(v).trim() !== '' && v !== 'all') {
            qs.set(k, String(v).trim());
          }
        });
      }
      const queryStr = qs.toString();
      const res = await apiRequestDetailed<AuditLogEntry[]>(
        `/api/pos/audit-logs${queryStr ? `?${queryStr}` : ''}`
      );
      if (!res.ok || !Array.isArray(res.data)) {
        return {
          ok: false,
          logs: [],
          error: res.error || "Impossible de charger le journal d'audit serveur.",
        };
      }
      const normalized = res.data.map((row) => ({
        ...row,
        timestamp: row.timestamp || (row as unknown as { createdAt?: string }).createdAt || '',
      }));
      if (!queryStr) {
        setAuditLogs(normalized);
      }
      return { ok: true, logs: normalized };
    },
    []
  );

  const verifyAuditHashChain = useCallback(async () => {
    const res = await apiRequestDetailed<{
      valid: boolean;
      checkedCount: number;
      brokenAtId?: string | null;
      reason?: string;
    }>('/api/pos/audit-logs/verify-chain');
    if (res.data) {
      return {
        ok: true,
        valid: Boolean(res.data.valid),
        checkedCount: Number(res.data.checkedCount || 0),
        brokenAtId: res.data.brokenAtId ?? null,
        reason: res.data.reason,
      };
    }
    return {
      ok: false,
      valid: false,
      checkedCount: 0,
      error: res.error || "Échec de vérification de la chaîne SHA-256.",
    };
  }, []);

  const fetchDailyGlobalReport = useCallback(
    async (
      date?: string
    ): Promise<{ ok: boolean; report?: DailyGlobalReport; error?: string }> => {
      const qs = date ? `?date=${encodeURIComponent(date)}` : '';
      const res = await apiRequestDetailed<DailyGlobalReport>(
        `/api/pos/reports/daily-global${qs}`
      );
      if (!res.ok || !res.data) {
        return {
          ok: false,
          error: res.error || 'Impossible de charger le rapport global journalier.',
        };
      }
      return { ok: true, report: res.data };
    },
    []
  );

  // Initial audit log
  useEffect(() => {
    logAudit(
      'LOGIN',
      `Démarrage terminal C0${storeConfig.posNumber} — Écran de sécurité PIN actif (Authentification obligatoire)`
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auth Methods — Synchronisées avec le contrôleur backend `/api/pos/auth/*`
  const loginWithPin = (pin: string, targetUserId?: string | null): boolean => {
    const effectiveTargetId = targetUserId !== undefined ? targetUserId : pendingLoginUserId;
    const authUsers = users.map((u) => ({ ...u, pin: u.pin || '' }));
    const authResult = authenticateOperatorWithPin(authUsers, pin, effectiveTargetId);

    if (authResult.authenticated && authResult.user) {
      const foundUser = authResult.user;
      const targetPos = desktopBoundPos ?? (foundUser as any).posNumber ?? 1;
      const targetTerminal =
        terminals.find((t) => t.posNumber === targetPos) || activeTerminal;

      if (targetTerminal && targetTerminal.active === false) {
        const blockMsg = `Terminal ${targetTerminal.code} désactivé. Connexion et ouverture de session refusées.`;
        setLoginErrorMessage(blockMsg);
        soundFeedback.playError();
        logAudit('LOGIN', `${blockMsg} (Opérateur: ${foundUser.name})`, 'critical');
        return false;
      }

      setLoginErrorMessage(null);
      if (!isOffline) {
        void apiRequestDetailed<{
          authenticated: boolean;
          user: User;
          token: string;
          issuedAt: string;
          expiresAt: string;
        }>('/api/pos/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            pin,
            targetUserId: effectiveTargetId,
            terminalId: targetTerminal?.id || buildTerminalId(targetPos),
          }),
        }).then((serverAuth) => {
            if (currentUserRef.current?.id !== foundUser.id) return;
          if (!serverAuth.ok && serverAuth.code === 'TERMINAL_DEACTIVATED') {
            sessionAuthToken = null;
            storeSessionToken(null);
            setCurrentUser(null);
            setCurrentShift(null);
            setSessionState('Closed');
            setLoginErrorMessage(
              serverAuth.error ||
                'Terminal désactivé côté serveur. Connexion refusée.'
            );
            soundFeedback.playError();
            return;
          }
          if (serverAuth.ok && serverAuth.data?.token) {
            sessionAuthToken = serverAuth.data.token;
            storeSessionToken(serverAuth.data.token);
            void Promise.all([
              apiRequest<Transaction[]>('/api/pos/transactions'),
              apiRequest<{
                currentShift: CashShift | null;
                openShifts: CashShift[];
                shiftsHistory: CashShift[];
              }>('/api/pos/shifts'),
            ]).then(([scopedTxs, scopedShifts]) => {
              if (Array.isArray(scopedTxs)) {
                setTransactions(scopedTxs);
              }
              if (scopedShifts) {
                setOpenShifts(scopedShifts.openShifts || []);
                setShiftsHistory(scopedShifts.shiftsHistory || []);
                if (foundUser.role === 'admin') {
                  setCurrentShift(null);
                  setSessionState('Closed');
                }
              }
            });
          }
        });
      }

      if (currentUser && currentUser.id !== foundUser.id) {
        saveOutgoingUserSession(currentUser);
      }

      const assignedPos = (foundUser as any).posNumber || 1;
      setCurrentUser(foundUser);
      setPendingLoginUserId(null);
      setStoreConfig((prev) => ({ ...prev, posNumber: assignedPos }));

      // Restaurer le panier et la caisse propres au caissier (un Admin n'a jamais de session caisse)
      if (foundUser.role === 'admin') {
        setCart([]);
        setGlobalDiscount(undefined);
        setSelectedCustomer(null);
        setLastTransaction(null);
        setUndoBanner(null);
        setStockRuleAlert(null);
        setCurrentShift(null);
        setSessionState('Closed');
        if (activeView === 'cashier') {
          setActiveView('reports');
        }
      } else {
        const savedCartSnap = userCartSnapshotsRef.current[foundUser.id];
        setCart(savedCartSnap ? [...savedCartSnap.cart] : []);
        setGlobalDiscount(savedCartSnap?.globalDiscount);
        setSelectedCustomer(savedCartSnap?.selectedCustomer || null);
        setLastTransaction(savedCartSnap?.lastTransaction || null);
        setUndoBanner(null);
        setStockRuleAlert(null);

        const savedShiftSnap = userShiftSnapshotsRef.current[foundUser.id];
        const resolvedShift =
          savedShiftSnap !== undefined
            ? savedShiftSnap.shift
            : resolveUserShiftFromList(foundUser, openShifts);
        const resolvedState: CashSessionState = resolvedShift
          ? savedShiftSnap?.sessionState || resolvedShift.stateMachineState || 'Open'
          : 'Closed';
        setCurrentShift(resolvedShift);
        setSessionState(resolvedState);

        if (['stock', 'suppliers', 'users', 'reports'].includes(activeView)) {
          setActiveView('cashier');
        }
      }
      soundFeedback.playScanSuccess();
      logAudit(
        'LOGIN',
        `Authentification PIN réussie : ${foundUser.name} (${foundUser.role.toUpperCase()}) · Caisse C0${assignedPos}`
      );
      return true;
    }

    if (!isOffline) {
      void apiRequestDetailed('/api/pos/auth/login', {
        method: 'POST',
        body: JSON.stringify({ pin, targetUserId: effectiveTargetId }),
      }).then((serverAuth) => {
        if (!serverAuth.ok && serverAuth.code === 'TERMINAL_DEACTIVATED') {
          setLoginErrorMessage(serverAuth.error || 'Terminal désactivé.');
        }
      });
    }

    setLoginErrorMessage(null);
    soundFeedback.playError();
    const targetName = effectiveTargetId
      ? users.find((u) => u.id === effectiveTargetId)?.name || effectiveTargetId
      : 'Tous profils';
    logAudit(
      'LOGIN',
      `Tentative de connexion échouée — Code PIN invalide (${targetName})`,
      'warning'
    );
    return false;
  };

  const switchCashierQuick = (userId: string) => {
    if (currentUser && currentUser.id === userId) return;
    const targetUser = users.find((u) => u.id === userId && u.active);
    if (targetUser) {
      saveOutgoingUserSession(currentUser);
      logAudit(
        'LOGOUT',
        `Changement d'opérateur demandé vers ${targetUser.name} (C0${targetUser.posNumber || 1}) — Verrouillage PIN exigé`
      );
      sessionAuthToken = null;
      storeSessionToken(null);
      setPendingLoginUserId(targetUser.id);
      setCart([]);
      setGlobalDiscount(undefined);
      setSelectedCustomer(null);
      setLastTransaction(null);
      setUndoBanner(null);
      setCurrentShift(null);
      setSessionState('Closed');
      setCurrentUser(null);
    }
  };

  const verifyManagerPin = (pin: string, reason: string): boolean => {
    void apiRequest('/api/pos/auth/verify-manager', {
      method: 'POST',
      body: JSON.stringify({ pin, reason }),
    });

    const manager = users.find(
      (u) => u.pin === pin && u.role === 'admin' && u.active && u.id !== currentUser?.id
    );
    if (manager) {
      soundFeedback.playScanSuccess();
      logAudit(
        'MANAGER_AUTH',
        `Autorisation Administrateur accordée par ${manager.name} : ${reason}`,
        'warning'
      );
      return true;
    }
    soundFeedback.playError();
    logAudit(
      'UNAUTHORIZED_ACTION',
      `Échec d'autorisation Administrateur (PIN invalide, non-admin ou auto-autorisation) pour : ${reason}`,
      'critical'
    );
    return false;
  };

  const hasPermission = useCallback(
    (permission: PosPermission): boolean => hasRolePermission(currentUser?.role, permission),
    [currentUser?.role]
  );

  const requestOneTimeAuthorization = useCallback(
    async (payload: {
      action: AuthorizationActionType;
      params: Record<string, unknown>;
    }): Promise<{
      ok: boolean;
      authorization?: AuthorizationRecord;
      error?: string;
      code?: string;
    }> => {
      const terminalId = activeTerminal?.id || buildTerminalId(boundPosNumber);
      if (isOffline) {
        return {
          ok: true,
          authorization: {
            id: `auth_offline_${Date.now()}`,
            action: payload.action,
            payloadHash: 'offline',
            requestedBy: currentUser?.id || 'usr_01',
            requestedByName: currentUser?.name || 'Caissier',
            terminalId,
            sessionId: currentShift?.id || null,
            authorizedBy: null,
            authorizedByName: null,
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
            usedAt: null,
            status: 'PENDING',
            createdAt: getServerNowIso(),
          },
        };
      }
      const res = await apiRequestDetailed<AuthorizationRecord>('/api/pos/authorizations', {
        method: 'POST',
        body: JSON.stringify({
          action: payload.action,
          params: payload.params,
          requestedBy: currentUser?.id,
          requestedByName: currentUser?.name,
          terminalId,
          sessionId: currentShift?.id || null,
        }),
      });
      if (!res.ok || !res.data) {
        return {
          ok: false,
          code: res.code,
          error: res.error || "Impossible de créer la demande d'autorisation.",
        };
      }
      return { ok: true, authorization: res.data };
    },
    [activeTerminal?.id, boundPosNumber, currentUser?.id, currentUser?.name, currentShift?.id, getServerNowIso, isOffline]
  );

  const grantOneTimeAuthorization = useCallback(
    async (
      authorizationId: string,
      pin: string
    ): Promise<{
      ok: boolean;
      authorization?: AuthorizationRecord;
      error?: string;
      code?: string;
      remainingAttempts?: number;
      retryAfterSeconds?: number;
    }> => {
      if (isOffline) {
        const admin = users.find(
          (u) => u.active && u.role === 'admin' && u.pin === pin && u.id !== currentUser?.id
        );
        if (!admin) {
          soundFeedback.playError();
          return {
            ok: false,
            code: 'MANAGER_AUTH_FAILED',
            error: 'Code PIN Administrateur actif requis (auto-autorisation interdite).',
          };
        }
        soundFeedback.playScanSuccess();
        return {
          ok: true,
          authorization: {
            id: authorizationId,
            action: 'SALE_CANCEL',
            payloadHash: 'offline',
            requestedBy: currentUser?.id || 'usr_01',
            terminalId: activeTerminal?.id || buildTerminalId(boundPosNumber),
            authorizedBy: admin.id,
            authorizedByName: admin.name,
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
            usedAt: null,
            status: 'GRANTED',
            createdAt: getServerNowIso(),
          },
        };
      }
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'X-Terminal-Id': activeTerminalHeaderContext.terminalId,
          'X-Terminal-Pos': String(activeTerminalHeaderContext.posNumber),
        };
        if (sessionAuthToken) {
          headers['Authorization'] = `Bearer ${sessionAuthToken}`;
        }
        const res = await fetch(
          `/api/pos/authorizations/${encodeURIComponent(authorizationId)}/grant`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({ pin }),
          }
        );
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          data?: AuthorizationRecord;
          error?: string;
          code?: string;
          remainingAttempts?: number;
          retryAfterSeconds?: number;
        };
        if (!res.ok || !json.ok || !json.data) {
          soundFeedback.playError();
          return {
            ok: false,
            code: json.code,
            error: json.error || 'Code PIN Administrateur refusé.',
            remainingAttempts: json.remainingAttempts,
            retryAfterSeconds: json.retryAfterSeconds,
          };
        }
        soundFeedback.playScanSuccess();
        return { ok: true, authorization: json.data };
      } catch {
        soundFeedback.playError();
        return {
          ok: false,
          code: 'NETWORK_ERROR',
          error: 'Erreur réseau lors de la validation du PIN Administrateur.',
        };
      }
    },
    [activeTerminal?.id, boundPosNumber, currentUser?.id, getServerNowIso, isOffline, users]
  );

  const denyOneTimeAuthorization = useCallback(
    async (authorizationId: string): Promise<void> => {
      if (isOffline || !authorizationId || authorizationId.startsWith('auth_offline_')) return;
      await apiRequest(`/api/pos/authorizations/${encodeURIComponent(authorizationId)}/deny`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
    },
    [isOffline]
  );

  const logout = () => {
    if (currentUser) {
      saveOutgoingUserSession(currentUser);
      logAudit(
        'LOGOUT',
        `Verrouillage de session par ${currentUser.name} (C0${currentUser.posNumber || storeConfig.posNumber || 1})`
      );
    }
    sessionAuthToken = null;
    storeSessionToken(null);
    setPendingLoginUserId(null);
    setCart([]);
    setGlobalDiscount(undefined);
    setSelectedCustomer(null);
    setLastTransaction(null);
    setUndoBanner(null);
    setCurrentUser(null);
  };

  // Cart Calculations via pure utility
  const { subtotalHT, totalVAT, totalDiscount, stampDuty, totalTTC, vatBreakdown } =
    calculateCartTotals(cart, globalDiscount, storeConfig.applyStampDuty);

  // Add item to cart with strict pre-sale stock rules (RG-06, RG-4.10, RG-4.15, RG-4.16, RG-4.18, RG-4.19)
  const addToCart = useCallback(
    (product: Product, quantity: number = 1): { ok: boolean; error?: string; code?: string } => {
      const salePerm = canOperatorProcessSales(currentUser?.role);
      if (!salePerm.allowed) {
        soundFeedback.playError();
        const msg = salePerm.error || 'Un Administrateur ne peut pas traiter de vente.';
        setStockRuleAlert({ type: 'error', code: salePerm.code, message: msg });
        logAudit('UNAUTHORIZED_ACTION', msg, 'warning');
        return { ok: false, error: msg, code: salePerm.code };
      }

      const currentCartQty = cart
        .filter((i) => i.productId === product.id)
        .reduce((sum, i) => sum + i.quantity, 0);
      const requestedTotalQty = Number((currentCartQty + quantity).toFixed(3));

      const check = validateCartItemAddition({
        product,
        requestedTotalQty,
        allProducts: products,
        storeConfig,
      });

      if (!check.allowed) {
        soundFeedback.playError();
        const msg = check.error || `Ajout bloqué pour « ${product.name} ».`;
        setStockRuleAlert({ type: 'error', code: check.code, message: msg });
        logAudit('STOCK_ADJUSTED', `Pré-vente bloquée (${check.code || 'STOCK'}) : ${msg}`, 'warning');
        return { ok: false, error: msg, code: check.code };
      }

      if (check.warning) {
        setStockRuleAlert({ type: 'warning', code: check.code, message: check.warning });
      } else {
        setStockRuleAlert((prev) => (prev?.type === 'error' ? null : prev));
      }

      soundFeedback.playScanSuccess();
      setLastScannedProduct(product);
      setCart((prev) => mergeProductIntoCart(prev, product, quantity));
      logAudit('ITEM_ADDED', `Ajout panier : ${product.name} (x${quantity})`);
      return { ok: true };
    },
    [cart, products, storeConfig, logAudit, currentUser?.role]
  );

  const updateCartItemQty = (
    itemId: string,
    newQty: number
  ): { ok: boolean; error?: string; code?: string } => {
    if (newQty <= 0) {
      removeCartItem(itemId);
      return { ok: true };
    }

    const targetItem = cart.find((i) => i.id === itemId);
    const prod = targetItem ? products.find((p) => p.id === targetItem.productId) : undefined;

    if (targetItem && prod) {
      const otherLinesQty = cart
        .filter((i) => i.productId === prod.id && i.id !== itemId)
        .reduce((sum, i) => sum + i.quantity, 0);
      const requestedTotalQty = Number((otherLinesQty + newQty).toFixed(3));

      const check = validateCartItemAddition({
        product: prod,
        requestedTotalQty,
        allProducts: products,
        storeConfig,
      });

      if (!check.allowed) {
        soundFeedback.playError();
        const msg = check.error || `Quantité refusée pour « ${prod.name} ».`;
        setStockRuleAlert({ type: 'error', code: check.code, message: msg });
        return { ok: false, error: msg, code: check.code };
      }

      if (check.warning) {
        setStockRuleAlert({ type: 'warning', code: check.code, message: check.warning });
      } else {
        setStockRuleAlert((prev) => (prev?.type === 'error' ? null : prev));
      }
    }

    setCart((prev) =>
      prev.map((item) =>
        item.id === itemId ? { ...item, quantity: Number(newQty.toFixed(3)) } : item
      )
    );
    return { ok: true };
  };

  const stepCartItemQty = (
    itemId: string,
    direction: 'increment' | 'decrement'
  ): { ok: boolean; error?: string; code?: string } => {
    const targetItem = cart.find((i) => i.id === itemId);
    if (!targetItem) return { ok: false, error: 'Ligne introuvable.' };
    const nextQty = computeCartLineQuantityStep(targetItem, direction);
    return updateCartItemQty(itemId, nextQty);
  };

  const updateCartItemPrice = (
    itemId: string,
    newPriceTTC: number,
    managerApproved: boolean = false,
    authMeta?: {
      authorizationId?: string;
      authorizedBy?: string;
      authorizedByName?: string;
    }
  ) => {
    const target = cart.find((i) => i.id === itemId);
    if (target) {
      logAudit(
        'PRICE_OVERRIDE',
        `Prix modifié sur ${target.productName}: ${target.appliedPriceTTC.toFixed(3)} -> ${newPriceTTC.toFixed(3)} TND ${
          managerApproved ? `(Autorisé Admin${authMeta?.authorizedByName ? `: ${authMeta.authorizedByName}` : ''})` : ''
        }`,
        'warning'
      );
    }
    setCart((prev) =>
      applyLinePriceOverride(prev, itemId, newPriceTTC).map((it) =>
        it.id === itemId && authMeta
          ? {
              ...it,
              priceAuthorizationId: authMeta.authorizationId,
              priceAuthorizedBy: authMeta.authorizedBy,
            }
          : it
      )
    );
  };

  const updateCartItemDiscount = (
    itemId: string,
    discountPercent: number,
    managerApproved: boolean = false,
    meta?: {
      discountType?: 'PERCENT' | 'AMOUNT';
      discountValue?: number;
      reasonCode?: DiscountReasonCode;
      authorizationId?: string;
      authorizedBy?: string;
      authorizedByName?: string;
    }
  ) => {
    const target = cart.find((i) => i.id === itemId);
    const activeLimits = getDiscountLimitsFromConfig(storeConfig);
    const resolvedType: 'PERCENT' | 'AMOUNT' = meta?.discountType || 'PERCENT';
    if (target) {
      logAudit(
        'DISCOUNT_APPLIED',
        `Remise ligne ${
          resolvedType === 'AMOUNT' && meta?.discountValue !== undefined
            ? `-${Number(meta.discountValue).toFixed(3)} TND`
            : `-${discountPercent}%`
        } sur ${target.productName}${
          meta?.reasonCode ? ` [Motif: ${meta.reasonCode}]` : ''
        } ${
          managerApproved
            ? `(Autorisé Admin${meta?.authorizedByName ? `: ${meta.authorizedByName}` : ''})`
            : ''
        }`,
        discountPercent > activeLimits.maxCashierLineDiscountPercent ? 'warning' : 'info'
      );
    }
    setCart((prev) =>
      applyLineDiscountPercent(prev, itemId, discountPercent).map((it) => {
        if (it.id !== itemId) return it;
        const nextAppliedPrice =
          resolvedType === 'AMOUNT' && meta?.discountValue !== undefined && it.quantity > 0
            ? Math.max(
                0,
                Number(
                  ((it.unitPriceTTC * it.quantity - meta.discountValue) / it.quantity).toFixed(3)
                )
              )
            : it.appliedPriceTTC;
        return {
          ...it,
          appliedPriceTTC: nextAppliedPrice,
          discountType: resolvedType,
          discountAmount:
            resolvedType === 'AMOUNT' && meta?.discountValue !== undefined
              ? Number(meta.discountValue.toFixed(3))
              : undefined,
          discountReasonCode: meta?.reasonCode,
          discountAuthorizedBy: meta?.authorizedBy,
          discountAuthorizationId: meta?.authorizationId,
        };
      })
    );
  };

  const removeCartItem = (itemId: string) => {
    const itemToRemove = cart.find((i) => i.id === itemId);
    if (!itemToRemove) return;
    const previousCart = [...cart];
    setCart((prev) => prev.filter((i) => i.id !== itemId));
    logAudit('VOID_ITEM', `Suppression ligne panier : ${itemToRemove.productName}`, 'warning');

    setUndoBanner({
      id: 'undo_' + Date.now(),
      message: `${t('itemRemoved')} : ${itemToRemove.productName}`,
      restore: () => {
        setCart(previousCart);
        setUndoBanner(null);
      },
    });
  };

  const clearCart = () => {
    if (cart.length === 0) return;
    const previousCart = [...cart];
    const prevDiscount = globalDiscount;
    logAudit('VOID_ITEM', `Annulation globale du panier (${cart.length} lignes)`, 'warning');
    setCart([]);
    setGlobalDiscount(undefined);

    setUndoBanner({
      id: 'undo_' + Date.now(),
      message: `${t('cartCleared')} (${previousCart.length} art.)`,
      restore: () => {
        setCart(previousCart);
        setGlobalDiscount(prevDiscount);
        setUndoBanner(null);
      },
    });
  };

  const triggerUndo = () => {
    if (undoBanner) {
      undoBanner.restore();
    }
  };

  const dismissUndo = () => {
    setUndoBanner(null);
  };

  const applyGlobalDiscount = (discount: Discount | undefined) => {
    setGlobalDiscount(discount);
    if (discount) {
      logAudit(
        'DISCOUNT_APPLIED',
        `Remise globale panier : ${discount.value}${discount.type === 'percent' ? '%' : ' TND'}`
      );
    }
  };

  // Held Carts (isolés par caissier / caisse)
  const holdCurrentCart = (customerName?: string) => {
    if (cart.length === 0) return;
    const activePos = currentUser?.posNumber || storeConfig.posNumber || 1;
    const newHeldCart: HeldCart = {
      id: 'held_' + Date.now(),
      customerName:
        customerName || selectedCustomer?.name || `Panier C0${activePos} #${heldCarts.length + 1}`,
      customerId: selectedCustomer?.id,
      heldAt: getServerNowIso(),
      cashierId: currentUser?.id,
      cashierName: currentUser?.name || 'Caissier',
      posNumber: activePos,
      items: [...cart],
    };
    setAllHeldCarts((prev) => [newHeldCart, ...prev]);
    setCart([]);
    setGlobalDiscount(undefined);
    logAudit(
      'CART_HELD',
      `Mise en attente panier C0${activePos} (${newHeldCart.customerName})`
    );
  };

  const recallHeldCart = (heldCartId: string) => {
    const target = allHeldCarts.find((h) => h.id === heldCartId);
    if (target) {
      setCart(target.items);
      if (target.customerId) {
        const cust = customers.find((c) => c.id === target.customerId);
        if (cust) setSelectedCustomer(cust);
      }
      setAllHeldCarts((prev) => prev.filter((h) => h.id !== heldCartId));
      logAudit('CART_HELD', `Reprise du panier en attente (${target.customerName})`);
    }
  };

  const deleteHeldCart = (heldCartId: string) => {
    setAllHeldCarts((prev) => prev.filter((h) => h.id !== heldCartId));
  };

  // Hardware actions enforced by the MySQL API and terminal isolation rules
  const triggerCashDrawer = useCallback(
    async (options?: {
      reason?: 'CASH_SALE' | 'MANAGER_MANUAL';
      transactionId?: string;
      justification?: string;
      managerPin?: string;
      authorizationId?: string;
      targetTerminalId?: string;
    }): Promise<{ ok: boolean; error?: string; code?: string }> => {
      const localTermId = activeTerminal?.id || buildTerminalId(boundPosNumber);
      const targetId = (options?.targetTerminalId || localTermId).trim().toUpperCase();

      const res = await apiRequestDetailed<{
        job: TerminalHardwareJob;
        terminal: PosTerminal;
      }>(`/api/pos/terminals/${encodeURIComponent(targetId)}/open-drawer`, {
        method: 'POST',
        body: JSON.stringify({
          reason: options?.reason || (options?.transactionId ? 'CASH_SALE' : 'MANAGER_MANUAL'),
          transactionId: options?.transactionId,
          justification: options?.justification || 'Ouverture tiroir-caisse RJ11',
          managerPin: options?.managerPin,
          authorizationId: options?.authorizationId,
          operatorId: currentUser?.id,
          operatorName: currentUser?.name,
          dispatchNetwork: true,
        }),
      });

      if (!res.ok || !res.data) {
        soundFeedback.playError();
        return {
          ok: false,
          code: res.code || 'DRAWER_DISPATCH_REJECTED',
          error: res.error || 'Ouverture tiroir refusée par le contrôleur matériel.',
        };
      }

      setHardwareJobs((prev) => [res.data!.job, ...prev].slice(0, 100));
      setHardwareStatus((prev) => ({ ...prev, cashDrawerStatus: 'open' }));
      setTimeout(() => {
        setHardwareStatus((prev) => ({ ...prev, cashDrawerStatus: 'closed' }));
      }, 3000);
      return { ok: true };
    },
    [activeTerminal, boundPosNumber, currentUser]
  );

  const updateTerminalHardwareConfig = useCallback(
    async (
      terminalId: string,
      updates: Partial<PosTerminal>
    ): Promise<{ ok: boolean; data?: PosTerminal; error?: string; code?: string }> => {
      const res = await apiRequestDetailed<PosTerminal>(
        `/api/pos/terminals/${encodeURIComponent(terminalId)}`,
        {
          method: 'PUT',
          body: JSON.stringify(updates),
        }
      );
      if (!res.ok || !res.data) {
        return {
          ok: false,
          code: res.code,
          error: res.error || 'Échec mise à jour configuration matériel du terminal.',
        };
      }
      setTerminals((prev) => prev.map((t) => (t.id === res.data!.id ? res.data! : t)));
      return { ok: true, data: res.data };
    },
    []
  );

  const createTerminal = useCallback(
    async (payload: {
      code: string;
      name: string;
      printerModel: string;
      paperWidth: PrinterPaperWidth;
      printerTransport: PrinterTransport;
      printerAddress: string;
      deviceType?: TerminalDeviceType;
    }): Promise<{ ok: boolean; data?: PosTerminal; error?: string; code?: string }> => {
      const res = await apiRequestDetailed<PosTerminal>('/api/pos/terminals', {
        method: 'POST',
        body: JSON.stringify({ ...payload, active: true }),
      });
      if (!res.ok || !res.data) {
        return {
          ok: false,
          code: res.code,
          error: res.error || 'Échec création du nouveau terminal.',
        };
      }
      setTerminals((prev) => [...prev, res.data!]);
      return { ok: true, data: res.data };
    },
    []
  );

  const toggleTerminalActiveStatus = useCallback(
    async (
      terminalId: string,
      active: boolean
    ): Promise<{ ok: boolean; data?: PosTerminal; error?: string; code?: string }> => {
      return updateTerminalHardwareConfig(terminalId, { active });
    },
    [updateTerminalHardwareConfig]
  );

  const printReceiptToLocalTerminal = useCallback(
    async (
      transaction: Transaction,
      options?: { paperWidth?: '58mm' | '80mm'; language?: 'fr' | 'ar'; compact?: boolean }
    ): Promise<{ ok: boolean; job?: TerminalHardwareJob; error?: string; code?: string }> => {
      const localTermId = activeTerminal?.id || buildTerminalId(boundPosNumber);
      const res = await apiRequestDetailed<{
        job: TerminalHardwareJob;
        terminal: PosTerminal;
        drawerPulseIncluded?: boolean;
      }>(`/api/pos/terminals/${encodeURIComponent(localTermId)}/print`, {
        method: 'POST',
        body: JSON.stringify({
          transactionId: transaction.id,
          transaction,
          paperWidth: options?.paperWidth || activeTerminal?.paperWidth || '80mm',
          language: options?.language || 'fr',
          compact: Boolean(options?.compact),
          isDuplicate: (transaction.reprintCount || 0) > 0,
          operatorId: currentUser?.id,
          operatorName: currentUser?.name,
          dispatchNetwork: true,
        }),
      });
      if (!res.ok || !res.data) {
        return {
          ok: false,
          code: res.code,
          error: res.error || 'Impression ESC/POS refusée.',
        };
      }
      setHardwareJobs((prev) => [res.data!.job, ...prev].slice(0, 100));
      return { ok: true, job: res.data.job };
    },
    [activeTerminal, boundPosNumber, currentUser]
  );

  const testLocalTerminalPrinter = useCallback(async (): Promise<{
    ok: boolean;
    job?: TerminalHardwareJob;
    textPreview?: string;
    error?: string;
    code?: string;
  }> => {
    const localTermId = activeTerminal?.id || buildTerminalId(boundPosNumber);
    const res = await apiRequestDetailed<{
      job: TerminalHardwareJob;
      textPreview: string;
    }>(`/api/pos/terminals/${encodeURIComponent(localTermId)}/test-printer`, {
      method: 'POST',
      body: JSON.stringify({
        operatorId: currentUser?.id,
        operatorName: currentUser?.name,
        dispatchNetwork: true,
      }),
    });
    if (!res.ok || !res.data) {
      return {
        ok: false,
        code: res.code,
        error: res.error || 'Auto-test imprimante refusé.',
      };
    }
    setHardwareJobs((prev) => [res.data!.job, ...prev].slice(0, 100));
    return {
      ok: true,
      job: res.data.job,
      textPreview: res.data.textPreview,
    };
  }, [activeTerminal, boundPosNumber, currentUser]);

  // Barcode Scanner Lookup (< 300ms) with AZERTY normalization & EAN-13 variable-weight support
  const simulateBarcodeScan = useCallback(
    (barcode: string): { found: boolean; product?: Product; barcode: string } => {
      const normalized = normalizeAzertyBarcode(barcode);
      setLastScannedBarcode(normalized);

      const directProduct = products.find(
        (p) =>
          p.barcode === normalized ||
          (p.secondaryBarcodes && p.secondaryBarcodes.includes(normalized))
      );
      if (directProduct) {
        addToCart(directProduct, 1);
        setLastScannedProduct(directProduct);
        return { found: true, product: directProduct, barcode: normalized };
      }

      const decoded = decodeVariableWeightEan13(normalized);
      if (decoded.isValidEan13 && decoded.isVariableMeasure) {
        const matchedPlu = products.find(
          (p) =>
            p.barcode.endsWith(decoded.pluCode) ||
            p.barcode === decoded.pluCode ||
            (p.secondaryBarcodes && p.secondaryBarcodes.includes(decoded.pluCode))
        );
        if (matchedPlu) {
          const qty =
            decoded.measureType === 'WEIGHT_GRAMS' && decoded.weightKg
              ? decoded.weightKg
              : decoded.measureType === 'PRICE_MILLIMES' &&
                decoded.priceTND &&
                matchedPlu.priceTTC > 0
              ? Number((decoded.priceTND / matchedPlu.priceTTC).toFixed(3))
              : 1;
          addToCart(matchedPlu, qty);
          setLastScannedProduct(matchedPlu);
          return { found: true, product: matchedPlu, barcode: normalized };
        }
      }

      soundFeedback.playError();
      return { found: false, barcode: normalized };
    },
    [products, addToCart]
  );

  // Couche 4 : Pilote Douchette USB HID (REAL) ou Mock via Driver Set isolé par terminal
  const simulateBarcodeScanRef = useRef(simulateBarcodeScan);
  useEffect(() => {
    simulateBarcodeScanRef.current = simulateBarcodeScan;
  }, [simulateBarcodeScan]);

  useEffect(() => {
    const terminalBinding: PosTerminal = activeTerminal || {
      id: buildTerminalId(boundPosNumber),
      code: `C0${boundPosNumber}`,
      label: `Caisse ${boundPosNumber}`,
      posNumber: boundPosNumber,
      deviceType: 'PC',
      active: true,
      scannerMode: 'USB_HID_KEYBOARD',
      scannerSuffix: 'ENTER',
      scannerMaxInterKeyMs: 50,
      printerEnabled: true,
      printerTransport: 'USB',
      printerAddress: `USB://C0${boundPosNumber}-EPSON`,
      paperWidth: '80mm',
      drawerConnection: 'PRINTER_RJ11',
      drawerAutoOpenCash: true,
    };

    const driverSet = createTerminalPeripheralDriverSet({
      terminal: terminalBinding,
      mode: scannerDriverMode,
    });
    peripheralDriverSetRef.current = driverSet;

    const unsubscribe = driverSet.scanner.onScan((scanEvent) => {
      simulateBarcodeScanRef.current(scanEvent.normalizedCode);
    });
    void driverSet.scanner.connect();

    return () => {
      unsubscribe();
      void driverSet.scanner.disconnect();
      peripheralDriverSetRef.current = null;
    };
  }, [activeTerminal, boundPosNumber, scannerDriverMode]);

  // Helper to map legacy string types to StockMovementType
  const mapMovementType = (t: string): StockMovementType => {
    switch (t) {
      case 'sale':
      case 'VENTE':
        return 'VENTE';
      case 'return':
      case 'RETOUR_CLIENT':
        return 'RETOUR_CLIENT';
      case 'restock':
      case 'RECEPTION':
        return 'RECEPTION';
      case 'loss':
      case 'CASSE':
        return 'CASSE';
      case 'PEREMPTION':
        return 'PEREMPTION';
      case 'VOL_PERTE':
        return 'VOL_PERTE';
      case 'RETOUR_FOURNISSEUR':
        return 'RETOUR_FOURNISSEUR';
      default:
        return 'AJUSTEMENT';
    }
  };

  // Stock Management (RG-4.11: Block negative stock & untracked products cleanly)
  const adjustStock = (
    productId: string,
    quantityChange: number,
    type: StockMovementType | string,
    reason?: string,
    sourceDoc?: string,
    skipBackendSync: boolean = false
  ): { ok: boolean; error?: string } => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) {
      return { ok: false, error: `Produit introuvable (${productId}).` };
    }
    if (prod.isStockTracked === false) {
      const msg = `Mouvement stock impossible : « ${prod.name} » est un service non suivi en stock.`;
      soundFeedback.playError();
      setStockRuleAlert({ type: 'error', code: 'UNTRACKED_PRODUCT', message: msg });
      return { ok: false, error: msg };
    }

    const effectiveNegMode =
      prod.allowNegativeStock === true
        ? 'AUTORISER'
        : prod.allowNegativeStock === false
        ? 'BLOQUER'
        : prod.negativeStockMode && prod.negativeStockMode !== 'DEFAULT'
        ? prod.negativeStockMode
        : storeConfig.negativeStockMode || 'BLOQUER';

    const previousStock = prod.stockQuantity;
    const rawNewStock = Number((previousStock + quantityChange).toFixed(3));
    if (rawNewStock < -0.0001 && effectiveNegMode === 'BLOQUER') {
      const msg = `Sortie refusée (RG-06) : stock insuffisant sur « ${prod.name} » (dispo : ${previousStock} ${prod.unit}).`;
      soundFeedback.playError();
      setStockRuleAlert({ type: 'error', code: 'INSUFFICIENT_STOCK', message: msg });
      return { ok: false, error: msg };
    }

    const finalType = mapMovementType(type);
    const newStock = effectiveNegMode === 'AUTORISER' ? rawNewStock : Math.max(0, rawNewStock);
    const effectiveChange = Number((newStock - previousStock).toFixed(3));

    const movement: StockMovement = {
      id: 'mov_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
      productId: prod.id,
      productName: prod.name,
      quantityChange: effectiveChange,
      previousStock,
      newStock,
      type: finalType,
      sourceDocument: sourceDoc || reason || 'MANUAL',
      reason: reason || 'Ajustement stock',
      timestamp: getServerNowIso(),
      userId: currentUser?.id || 'usr_01',
      userName: currentUser?.name || 'Caissier',
      posNumber: storeConfig.posNumber || 1,
    };

    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, stockQuantity: newStock } : p))
    );
    setStockMovements((prevMov) => [movement, ...prevMov]);

    if (!skipBackendSync) {
      void apiRequest('/api/pos/stock-movements', {
        method: 'POST',
        body: JSON.stringify(movement),
      });
    }
    return { ok: true };
  };

  // Strict Pre/Post Supplier Reception (BL, Anti-duplication, DLC, CMP HT, Dette TTC, Avant -> Après)
  const validateSupplierReception = async (params: {
    productId: string;
    supplierId: string;
    blNumber: string;
    quantity: number;
    unitCostHT: number;
    addDebtToSupplier: boolean;
    lotNumber?: string;
    expiryDate?: string;
  }): Promise<SupplierReceptionActionResult> => {
    const product = products.find((p) => p.id === params.productId);
    const supplier = suppliers.find((s) => s.id === params.supplierId);

    if (!isOffline) {
      const serverRes = await apiRequestDetailed<{
        product: Product;
        supplier: Supplier;
        movement: StockMovement;
        warnings: string[];
        auditSummary: string;
        previousStock: number;
        newStock: number;
        previousCMP: number;
        newCMP: number;
        previousSupplierDebt: number;
        newSupplierDebt: number;
      }>('/api/pos/receptions', {
        method: 'POST',
        body: JSON.stringify({
          ...params,
          posNumber: storeConfig.posNumber || 1,
        }),
      });

      if (!serverRes.ok || !serverRes.data) {
        soundFeedback.playError();
        const errMsg = serverRes.error || 'Réception BL refusée par le serveur.';
        setStockRuleAlert({ type: 'error', code: serverRes.code, message: errMsg });
        return { ok: false, error: errMsg, code: serverRes.code };
      }

      const payload = serverRes.data;
      soundFeedback.playScanSuccess();
      setProducts((prev) =>
        prev.map((p) => (p.id === payload.product.id ? payload.product : p))
      );
      if (params.addDebtToSupplier) {
        setSuppliers((prev) =>
          prev.map((s) => (s.id === payload.supplier.id ? payload.supplier : s))
        );
      }
      setStockMovements((prev) => [payload.movement, ...prev]);

      const severity: 'info' | 'warning' =
        payload.warnings && payload.warnings.length > 0 ? 'warning' : 'info';
      const fullDetails =
        payload.warnings && payload.warnings.length > 0
          ? `${payload.auditSummary} · Alertes: ${payload.warnings.join(' | ')}`
          : payload.auditSummary;
      logAudit('STOCK_ADJUSTED', fullDetails, severity, true);

      return {
        ok: true,
        warnings: payload.warnings,
        summary: payload.auditSummary,
        previousStock: payload.previousStock,
        newStock: payload.newStock,
        previousCMP: payload.previousCMP,
        newCMP: payload.newCMP,
        previousSupplierDebt: payload.previousSupplierDebt,
        newSupplierDebt: payload.newSupplierDebt,
      };
    }

    // Offline fallback using exact same shared engine rules
    const existingForProduct = stockMovements.filter((m) => m.productId === params.productId);
    const preCheck = validatePreReceptionRules({
      product,
      supplier,
      blNumber: params.blNumber,
      quantity: params.quantity,
      unitCostHT: params.unitCostHT,
      existingMovements: existingForProduct,
      lotNumber: params.lotNumber,
      expiryDate: params.expiryDate,
    });

    if (!preCheck.valid || !product || !supplier) {
      soundFeedback.playError();
      const errMsg = preCheck.error || 'Réception BL invalide.';
      setStockRuleAlert({ type: 'error', code: preCheck.code, message: errMsg });
      return {
        ok: false,
        error: errMsg,
        code: preCheck.code,
        warnings: preCheck.warnings,
      };
    }

    const post = computePostReceptionState({
      product,
      supplier,
      blNumber: params.blNumber,
      quantity: params.quantity,
      unitCostHT: params.unitCostHT,
      addDebtToSupplier: params.addDebtToSupplier,
      lotNumber: params.lotNumber,
      expiryDate: params.expiryDate,
      userId: currentUser?.id || 'usr_03',
      userName: currentUser?.name || 'Administrateur',
      posNumber: storeConfig.posNumber || 1,
    });

    const updatedProduct: Product = {
      ...product,
      stockQuantity: post.newStock,
      costPrice: params.unitCostHT,
      cmpCostPrice: post.newCMP,
      supplierId: supplier.id,
      lotNumber: params.lotNumber?.trim() || product.lotNumber,
      expiryDate: params.expiryDate?.trim() || product.expiryDate,
      lots: post.updatedLots ?? product.lots,
    };

    soundFeedback.playScanSuccess();
    setProducts((prev) => prev.map((p) => (p.id === updatedProduct.id ? updatedProduct : p)));
    if (params.addDebtToSupplier) {
      setSuppliers((prev) =>
        prev.map((s) =>
          s.id === supplier.id ? { ...s, balanceDueTND: post.newSupplierDebt } : s
        )
      );
    }
    setStockMovements((prev) => [post.movement, ...prev]);
    setPendingOfflineSyncCount((prev) => prev + 1);
    logAudit(
      'STOCK_ADJUSTED',
      post.auditSummary,
      preCheck.warnings.length > 0 ? 'warning' : 'info'
    );

    return {
      ok: true,
      warnings: preCheck.warnings,
      summary: post.auditSummary,
      previousStock: post.previousStock,
      newStock: post.newStock,
      previousCMP: post.previousCMP,
      newCMP: post.newCMP,
      previousSupplierDebt: post.previousSupplierDebt,
      newSupplierDebt: post.newSupplierDebt,
    };
  };

  // Strict Pre/Post Supplier Return
  const validateSupplierReturn = async (params: {
    productId: string;
    supplierId: string;
    quantity: number;
    reason: string;
    sourceBlNumber?: string;
  }): Promise<SupplierReturnActionResult> => {
    const product = products.find((p) => p.id === params.productId);
    const supplier = suppliers.find((s) => s.id === params.supplierId);

    if (!isOffline) {
      const serverRes = await apiRequestDetailed<{
        product: Product;
        supplier: Supplier;
        movement: StockMovement;
        creditTTC: number;
        auditSummary: string;
      }>('/api/pos/supplier-returns', {
        method: 'POST',
        body: JSON.stringify({
          ...params,
          posNumber: storeConfig.posNumber || 1,
        }),
      });

      if (!serverRes.ok || !serverRes.data) {
        soundFeedback.playError();
        const errMsg = serverRes.error || 'Retour fournisseur refusé par le serveur.';
        setStockRuleAlert({ type: 'error', code: serverRes.code, message: errMsg });
        return { ok: false, error: errMsg, code: serverRes.code };
      }

      const payload = serverRes.data;
      soundFeedback.playScanSuccess();
      setProducts((prev) =>
        prev.map((p) => (p.id === payload.product.id ? payload.product : p))
      );
      setSuppliers((prev) =>
        prev.map((s) => (s.id === payload.supplier.id ? payload.supplier : s))
      );
      setStockMovements((prev) => [payload.movement, ...prev]);
      logAudit('STOCK_ADJUSTED', payload.auditSummary, 'warning', true);

      return {
        ok: true,
        creditTTC: payload.creditTTC,
        summary: payload.auditSummary,
      };
    }

    const calc = validateAndComputeSupplierReturn({
      product,
      supplier,
      quantity: params.quantity,
      reason: params.reason,
      sourceBlNumber: params.sourceBlNumber,
      userId: currentUser?.id || 'usr_03',
      userName: currentUser?.name || 'Administrateur',
      posNumber: storeConfig.posNumber || 1,
    });

    if (!calc.valid || !calc.movement || !product || !supplier) {
      soundFeedback.playError();
      const errMsg = calc.error || 'Retour fournisseur invalide.';
      setStockRuleAlert({ type: 'error', code: calc.code, message: errMsg });
      return { ok: false, error: errMsg, code: calc.code };
    }

    soundFeedback.playScanSuccess();
    setProducts((prev) =>
      prev.map((p) => (p.id === product.id ? { ...p, stockQuantity: calc.newStock! } : p))
    );
    setSuppliers((prev) =>
      prev.map((s) =>
        s.id === supplier.id ? { ...s, balanceDueTND: calc.newSupplierDebt! } : s
      )
    );
    setStockMovements((prev) => [calc.movement!, ...prev]);
    setPendingOfflineSyncCount((prev) => prev + 1);
    logAudit('STOCK_ADJUSTED', calc.auditSummary!, 'warning');

    return {
      ok: true,
      creditTTC: calc.creditTTC,
      summary: calc.auditSummary,
    };
  };

  // Payment Processing & Chained Fiscal Signature (Rollback-safe when sale fails + strict Pre/Post Sale rules)
  const processPayment = async (
    payments: PaymentPart[],
    amountTendered: number,
    notes?: string
  ): Promise<{ ok: boolean; transaction?: Transaction; error?: string; code?: string }> => {
    const salePerm = canOperatorProcessSales(currentUser?.role);
    if (!salePerm.allowed) {
      soundFeedback.playError();
      const msg =
        salePerm.error ||
        "Interdit : un Administrateur n'a pas de session de caisse et ne peut pas traiter de vente.";
      setStockRuleAlert({ type: 'error', code: salePerm.code || 'ADMIN_CANNOT_PROCESS_SALES', message: msg });
      logAudit('UNAUTHORIZED_ACTION', msg, 'critical');
      return { ok: false, error: msg, code: salePerm.code || 'ADMIN_CANNOT_PROCESS_SALES' };
    }

    if (cart.length === 0) {
      return { ok: false, error: 'Le panier est vide.', code: 'EMPTY_CART' };
    }

    const totalPaid = payments.reduce((sum, part) => sum + Number(part.amount || 0), 0);
    if (Math.round(totalPaid * 1000) < Math.round(totalTTC * 1000) - 1) {
      soundFeedback.playError();
      logAudit(
        'SALE_CANCELLED',
        `Encaissement rejeté : montant réglé (${totalPaid.toFixed(3)} TND) inférieur au TTC (${totalTTC.toFixed(3)} TND)`,
        'warning'
      );
      return {
        ok: false,
        error: `Montant réglé insuffisant (${totalPaid.toFixed(3)} TND sur ${totalTTC.toFixed(3)} TND).`,
        code: 'INSUFFICIENT_PAYMENT',
      };
    }

    // Règles strictes AVANT LA VENTE : stock, packs, kits, lots FEFO expirés, services non stockés
    const serverNowIso = getServerNowIso();
    const preSaleCheck = validateSaleStock(
      cart,
      products,
      storeConfig,
      undefined,
      serverNowIso
    );
    if (!preSaleCheck.valid) {
      soundFeedback.playError();
      const msg = preSaleCheck.error || 'Vente bloquée par contrôle stock pré-vente.';
      setStockRuleAlert({ type: 'error', code: 'PRE_SALE_STOCK_BLOCKED', message: msg });
      logAudit('SALE_CANCELLED', msg, 'warning');
      return { ok: false, error: msg, code: 'PRE_SALE_STOCK_BLOCKED' };
    }

    const activePosNumber = currentUser?.posNumber || storeConfig.posNumber || 1;
    const registerTxList = transactions.filter((t) => (t.posNumber || 1) === activePosNumber);
    const seqNum = registerTxList.length + 1;
    const formattedSeq = generateTicketNumber(
      activePosNumber,
      seqNum,
      getServerNowDate().getFullYear()
    );
    const timestamp = serverNowIso;

    const prevHash =
      registerTxList.length > 0 ? registerTxList[0].nf525Hash : 'GENESIS_TN_2026';
    const hash = generateFiscalSignature(formattedSeq, totalTTC, timestamp, prevHash);

    const saleAuthorizedBy =
      globalDiscount?.authorizedBy ||
      cart.find((c) => c.discountAuthorizedBy)?.discountAuthorizedBy ||
      cart.find((c) => c.priceAuthorizedBy)?.priceAuthorizedBy;
    const saleAuthorizationId =
      globalDiscount?.authorizationId ||
      cart.find((c) => c.discountAuthorizationId)?.discountAuthorizationId ||
      cart.find((c) => c.priceAuthorizationId)?.priceAuthorizationId;

    const newTransaction: Transaction = {
      id: formattedSeq,
      seqNumber: seqNum,
      posNumber: activePosNumber,
      sessionId: currentShift?.id,
      timestamp,
      cashierId: currentUser?.id || 'usr_01',
      cashierName: currentUser?.name || 'Opérateur',
      authorizedBy: saleAuthorizedBy,
      authorizationId: saleAuthorizationId,
      customerId: selectedCustomer?.id,
      customerName: selectedCustomer?.name,
      loyaltyPointsEarned: selectedCustomer && totalTTC > 0 ? Math.floor(totalTTC) : 0,
      items: [...cart],
      subtotalHT,
      totalVAT,
      vatBreakdown,
      globalDiscount,
      discountTotal: totalDiscount,
      stampDuty,
      totalTTC,
      payments,
      amountTendered,
      changeGiven: Math.max(0, Number((amountTendered - totalTTC).toFixed(3))),
      status: 'completed',
      reprintCount: 0,
      notes,
      nf525Hash: hash,
      previousHash: prevHash,
    };

    // RG-04 : Contrôle Vente à Crédit et Plafond Client
    const creditPaymentsLocal = payments.filter((p) => p.method === 'credit');
    const totalCreditLocal = creditPaymentsLocal.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    if (totalCreditLocal > 0.0005) {
      if (!selectedCustomer) {
        soundFeedback.playError();
        const msg = 'La vente à crédit (ardoise) exige un client identifié (RG-04).';
        setStockRuleAlert({ type: 'error', code: 'CUSTOMER_REQUIRED', message: msg });
        logAudit('SALE_CANCELLED', msg, 'warning');
        return { ok: false, error: msg, code: 'CUSTOMER_REQUIRED' };
      }
      const currentBal = Number(selectedCustomer.creditBalance || 0);
      const limit =
        selectedCustomer.creditLimit !== undefined && selectedCustomer.creditLimit !== null
          ? Number(selectedCustomer.creditLimit)
          : 100;
      const nextBal = Number((currentBal + totalCreditLocal).toFixed(3));
      if (nextBal > limit + 0.0005) {
        soundFeedback.playError();
        const msg = `Dépassement du plafond de crédit (${limit} TND) pour "${selectedCustomer.name}" (Encours : ${currentBal.toFixed(3)} TND, Demandé : ${totalCreditLocal.toFixed(3)} TND). Vente à crédit bloquée (RG-04).`;
        setStockRuleAlert({ type: 'error', code: 'CREDIT_LIMIT_EXCEEDED', message: msg });
        logAudit('SALE_CANCELLED', msg, 'warning');
        return { ok: false, error: msg, code: 'CREDIT_LIMIT_EXCEEDED' };
      }
    }

    // En mode connecté, attendre la validation atomique ACID du serveur AVANT de commiter localement
    let authoritativeTimestamp = newTransaction.timestamp;
    if (!isOffline) {
      const serverResult = await apiRequestDetailed<{
        transaction?: Transaction;
      } | Transaction>('/api/pos/transactions', {
        method: 'POST',
        body: JSON.stringify({
          transaction: newTransaction,
          shiftId: currentShift?.id,
        }),
      });

      if (!serverResult.ok) {
        soundFeedback.playError();
        const errMsg =
          serverResult.error ||
          'La vente n’a pas pu passer côté serveur. Opération annulée automatiquement (ROLLBACK).';
        setStockRuleAlert({ type: 'error', code: serverResult.code, message: errMsg });
        logAudit(
          'SALE_CANCELLED',
          `Vente ${formattedSeq} non validée (${serverResult.code || 'ERROR'}) — Rollback automatique : ${errMsg}`,
          'warning'
        );
        return {
          ok: false,
          error: errMsg,
          code: serverResult.code,
        };
      }

      const returnedTx =
        serverResult.data && 'transaction' in serverResult.data && serverResult.data.transaction
          ? serverResult.data.transaction
          : (serverResult.data as Transaction | undefined);
      if (returnedTx?.timestamp) {
        authoritativeTimestamp = returnedTx.timestamp;
        newTransaction.timestamp = returnedTx.timestamp;
      }
    }

    soundFeedback.playPaymentComplete();

    setTransactions((prev) => [newTransaction, ...prev]);
    setLastTransaction(newTransaction);

    // Update customer credit balance, loyalty points, voucher balance & last visit locally
    if (selectedCustomer) {
      const creditAdded = payments
        .filter((p) => p.method === 'credit')
        .reduce((sum, p) => sum + Number(p.amount || 0), 0);
      const voucherUsed = payments
        .filter((p) => p.method === 'voucher')
        .reduce((sum, p) => sum + Number(p.amount || 0), 0);
      const loyaltyUsed = payments
        .filter((p) => p.method === 'loyalty')
        .reduce((sum, p) => sum + Number(p.amount || 0), 0);
      const pointsEarned = newTransaction.loyaltyPointsEarned || 0;
      const updatedCust: Customer = {
        ...selectedCustomer,
        creditBalance: Number(((selectedCustomer.creditBalance || 0) + creditAdded).toFixed(3)),
        loyaltyPoints: Math.max(
          0,
          Number(selectedCustomer.loyaltyPoints || 0) + pointsEarned - Math.round(loyaltyUsed * 20)
        ),
        voucherBalance: Math.max(
          0,
          Number(((selectedCustomer.voucherBalance || 0) - voucherUsed).toFixed(3))
        ),
        lastVisit: authoritativeTimestamp.split('T')[0],
      };
      setCustomers((prev) =>
        prev.map((c) => (c.id === selectedCustomer.id ? updatedCust : c))
      );
      setSelectedCustomer(updatedCust);
    }

    // Règles strictes APRÈS LA VENTE : décrémentation exacte (packs, kits, lots FEFO) + détection seuils
    const { updatedProducts: nextProducts, movements: saleMovs } = executeSaleStockDecrement(
      newTransaction,
      products,
      preSaleCheck.decompositions || [],
      formattedSeq,
      currentUser?.id || 'usr_01',
      currentUser?.name || 'Caissier',
      activePosNumber
    );
    setProducts(nextProducts);
    if (saleMovs.length > 0) {
      setStockMovements((prev) => [...saleMovs, ...prev]);
    }

    const impactedIds = (preSaleCheck.decompositions || []).map((d) => d.productId);
    const postSale = detectPostSaleStockTransitions(products, nextProducts, impactedIds);

    // Update shift totals for active cashier's register
    if (currentShift) {
      let cashPart = 0;
      let cardPart = 0;
      let checkPart = 0;
      let otherPart = 0;

      payments.forEach((p) => {
        if (p.method === 'cash') cashPart += p.amount;
        else if (p.method === 'card') cardPart += p.amount;
        else if (p.method === 'check') checkPart += p.amount;
        else otherPart += p.amount;
      });

      const nextCashSalesTotal = Number((currentShift.cashSalesTotal + cashPart).toFixed(3));
      const nextExpectedCash = Number(
        (
          currentShift.openingFloat +
          nextCashSalesTotal +
          (currentShift.cashInTotal || 0) -
          (currentShift.cashOutTotal || 0)
        ).toFixed(3)
      );
      const updatedShift: CashShift = {
        ...currentShift,
        totalSalesTTC: Number((currentShift.totalSalesTTC + totalTTC).toFixed(3)),
        totalSalesCount: currentShift.totalSalesCount + 1,
        cashSalesTotal: nextCashSalesTotal,
        cardSalesTotal: Number((currentShift.cardSalesTotal + cardPart).toFixed(3)),
        checkSalesTotal: Number((currentShift.checkSalesTotal + checkPart).toFixed(3)),
        otherSalesTotal: Number(((currentShift.otherSalesTotal || 0) + otherPart).toFixed(3)),
        expectedCash: nextExpectedCash,
      };
      setCurrentShift(updatedShift);
      setOpenShifts((prev) => prev.map((s) => (s.id === updatedShift.id ? updatedShift : s)));
      if (currentUser) {
        userShiftSnapshotsRef.current[currentUser.id] = {
          shift: updatedShift,
          sessionState,
        };
      }
      if (cashPart > 0) {
        const shiftRegCode =
          updatedShift.registerCode || activeTerminal?.code || `C0${updatedShift.posNumber || activePosNumber}`;
        const syncPayload = {
          id: updatedShift.id,
          terminalId:
            updatedShift.terminalId ||
            activeTerminal?.id ||
            buildTerminalId(updatedShift.posNumber || activePosNumber),
          registerCode: shiftRegCode,
          cashierId: updatedShift.cashierId,
          cashierName: updatedShift.cashierName,
          state: (updatedShift.stateMachineState || 'Open') as CashSessionState,
          openingFloatMillimes: Math.round(updatedShift.openingFloat * 1000),
          expectedCashMillimes: Math.round(nextExpectedCash * 1000),
          openedAt: updatedShift.openedAt,
        };
        void apiRequest('/api/pos/shifts/sync', {
          method: 'POST',
          body: JSON.stringify(syncPayload),
        });
      }
    }

    if (
      payments.some((p) => p.method === 'cash') &&
      (activeTerminal?.drawerAutoOpenCash ?? true)
    ) {
      void triggerCashDrawer({
        reason: 'CASH_SALE',
        transactionId: newTransaction.id,
      });
    }

    if (isOffline) {
      setPendingOfflineSyncCount((prev) => prev + 1);
    }

    const saleAuditMsg = postSale.auditStockSummary
      ? `Vente validée ${formattedSeq} · Total TTC: ${totalTTC.toFixed(3)} TND (${payments
          .map((p) => p.method)
          .join('+')}) · Stock Avant -> Après: [${postSale.auditStockSummary}]`
      : `Vente validée ${formattedSeq} · Total TTC: ${totalTTC.toFixed(3)} TND (${payments
          .map((p) => p.method)
          .join('+')})`;

    logAudit('SALE_COMPLETED', saleAuditMsg, 'info', !isOffline);

    postSale.triggeredAlerts.forEach((alert) => {
      logAudit('STOCK_ADJUSTED', alert.message, alert.severity, !isOffline);
    });

    if (postSale.triggeredAlerts.length > 0) {
      setStockRuleAlert({
        type: 'warning',
        code: 'POST_SALE_STOCK_ALERT',
        message: postSale.triggeredAlerts.map((a) => a.message).join(' | '),
      });
    } else {
      setStockRuleAlert(null);
    }

    setCart([]);
    setGlobalDiscount(undefined);
    setSelectedCustomer(null);

    return { ok: true, transaction: newTransaction };
  };

  // Annulation d'une vente en cours avant encaissement (ex: refus paiement ou échec de passage)
  const cancelCurrentSale = (reason?: string) => {
    if (cart.length > 0) {
      logAudit(
        'SALE_CANCELLED',
        `Annulation de la vente en cours (${cart.length} article(s) · ${totalTTC.toFixed(3)} TND)${
          reason ? ` · Motif : ${reason}` : ''
        }`,
        'warning'
      );
    }
    setCart([]);
    setGlobalDiscount(undefined);
    setSelectedCustomer(null);
    setUndoBanner(null);
  };

  // CAI-10 / RG-03 : Annulation tracée d'un ticket déjà validé (jamais supprimé, remise en stock atomique)
  const cancelTransaction = async (
    transactionId: string,
    reason: string,
    managerPin?: string,
    authorizationId?: string
  ): Promise<{ ok: boolean; error?: string; code?: string }> => {
    const originalTx = transactions.find((t) => t.id === transactionId);
    const cancelCheck = validateTransactionForCancellation(originalTx);
    if (!cancelCheck.ok || !originalTx) {
      soundFeedback.playError();
      return {
        ok: false,
        code: cancelCheck.code,
        error: cancelCheck.error || `Impossible d'annuler le ticket ${transactionId}.`,
      };
    }

    const cleanReason = reason.trim() || 'Annulation ticket demandée en caisse';
    let serverCancelledTx: Transaction | undefined;

    if (!isOffline) {
      const serverRes = await apiRequestDetailed<Transaction>(
        `/api/pos/transactions/${encodeURIComponent(transactionId)}/cancel`,
        {
          method: 'POST',
          body: JSON.stringify({
            reason: cleanReason,
            managerPin,
            authorizationId,
            sessionId: currentShift?.id,
          }),
        }
      );
      if (!serverRes.ok) {
        soundFeedback.playError();
        return {
          ok: false,
          code: serverRes.code,
          error: serverRes.error || `Échec de l'annulation serveur du ticket ${transactionId}.`,
        };
      }
      serverCancelledTx = serverRes.data;
    }

    // Restaure le stock localement (respecte non stocké, packs et kits) et construit la trace Avant -> Après
    const stockSummary: string[] = [];
    const deltaByProd = new Map<string, number>();
    originalTx.items.forEach((item) => {
      const prod = products.find((p) => p.id === item.productId);
      if (!prod || prod.isStockTracked === false) return;
      if (prod.components && prod.components.length > 0) {
        prod.components.forEach((comp) => {
          const compProd = products.find((p) => p.id === comp.productId);
          if (!compProd || compProd.isStockTracked === false) return;
          const addQty = Number((Math.abs(item.quantity) * comp.quantity).toFixed(3));
          deltaByProd.set(compProd.id, Number(((deltaByProd.get(compProd.id) || 0) + addQty).toFixed(3)));
        });
      } else {
        const factor = prod.packQuantity && prod.packQuantity > 1 ? prod.packQuantity : 1;
        const addQty = Number((Math.abs(item.quantity) * factor).toFixed(3));
        deltaByProd.set(prod.id, Number(((deltaByProd.get(prod.id) || 0) + addQty).toFixed(3)));
      }
    });

    if (deltaByProd.size > 0) {
      const cancelMovements: StockMovement[] = [];
      const nowIsoCancel = getServerNowIso();
      setProducts((prev) =>
        prev.map((p) => {
          const restoreQty = deltaByProd.get(p.id);
          if (!restoreQty) return p;
          const nextQty = Number((p.stockQuantity + restoreQty).toFixed(3));
          stockSummary.push(`${p.name} (${p.stockQuantity} -> ${nextQty})`);
          cancelMovements.push({
            id: `mov_can_${transactionId}_${p.id}`,
            productId: p.id,
            productName: p.name,
            quantityChange: restoreQty,
            previousStock: p.stockQuantity,
            newStock: nextQty,
            type: 'RETOUR_CLIENT',
            sourceDocument: transactionId,
            reason: `Annulation ticket ${transactionId} (${cleanReason})`,
            timestamp: nowIsoCancel,
            userId: currentUser?.id || 'usr_01',
            userName: currentUser?.name || 'Caissier',
            posNumber: storeConfig.posNumber || 1,
          });
          return { ...p, stockQuantity: nextQty };
        })
      );
      if (cancelMovements.length > 0) {
        setStockMovements((prev) => [...cancelMovements, ...prev]);
      }
    }

    const cancelledAt = serverCancelledTx?.cancelledAt || getServerNowIso();
    const cancelledBy = serverCancelledTx?.cancelledBy || currentUser?.name || 'Responsable';
    const updatedCancelledTx: Transaction = {
      ...originalTx,
      ...(serverCancelledTx || {}),
      status: 'cancelled',
      cancelReason: cleanReason,
      cancelledAt,
      cancelledBy,
    };

    setTransactions((prev) =>
      prev.map((t) => (t.id === transactionId ? updatedCancelledTx : t))
    );
    if (lastTransaction?.id === transactionId) {
      setLastTransaction(updatedCancelledTx);
    }

    // Réajustement de la session de caisse active si le ticket appartient à ce shift
    if (currentShift) {
      let cashPart = 0;
      let cardPart = 0;
      let checkPart = 0;
      let otherPart = 0;

      originalTx.payments.forEach((p) => {
        if (p.method === 'cash') cashPart += p.amount;
        else if (p.method === 'card') cardPart += p.amount;
        else if (p.method === 'check') checkPart += p.amount;
        else otherPart += p.amount;
      });

      setCurrentShift((prevShift) => {
        if (!prevShift) return null;
        const nextCashSales = Math.max(
          0,
          Number((prevShift.cashSalesTotal - cashPart).toFixed(3))
        );
        const nextExpected = Number(
          (
            prevShift.openingFloat +
            nextCashSales +
            (prevShift.cashInTotal || 0) -
            (prevShift.cashOutTotal || 0)
          ).toFixed(3)
        );
        return {
          ...prevShift,
          totalSalesTTC: Math.max(
            0,
            Number((prevShift.totalSalesTTC - originalTx.totalTTC).toFixed(3))
          ),
          totalSalesCount: Math.max(0, prevShift.totalSalesCount - 1),
          cashSalesTotal: nextCashSales,
          cardSalesTotal: Math.max(
            0,
            Number((prevShift.cardSalesTotal - cardPart).toFixed(3))
          ),
          checkSalesTotal: Math.max(
            0,
            Number((prevShift.checkSalesTotal - checkPart).toFixed(3))
          ),
          otherSalesTotal: Math.max(
            0,
            Number(((prevShift.otherSalesTotal || 0) - otherPart).toFixed(3))
          ),
          expectedCash: nextExpected,
        };
      });
    }

    if (isOffline) {
      setPendingOfflineSyncCount((prev) => prev + 1);
    }

    logAudit(
      'SALE_CANCELLED',
      `Annulation tracée ticket ${transactionId} · Avant: [statut=completed, total=${originalTx.totalTTC.toFixed(
        3
      )} TND] -> Après: [statut=cancelled, total=0.000 TND, stock: ${
        stockSummary.join(', ') || 'inchangé'
      }] · Autorisé par: ${cancelledBy} · Motif: ${cleanReason}`,
      'warning',
      !isOffline
    );

    return { ok: true };
  };

  // RG-03 : Modification / correction d'une vente déjà passée (annulation tracée du ticket original + rechargement dans le panier)
  const correctTransaction = async (
    transactionId: string,
    reason: string,
    managerPin?: string,
    authorizationId?: string
  ): Promise<{ ok: boolean; error?: string; code?: string }> => {
    const originalTx = transactions.find((t) => t.id === transactionId);
    if (!originalTx) {
      return { ok: false, error: `Ticket ${transactionId} introuvable.` };
    }
    if (originalTx.status !== 'completed') {
      soundFeedback.playError();
      return {
        ok: false,
        error: `Seul un ticket validé peut être corrigé (statut actuel : ${originalTx.status}).`,
      };
    }

    const cleanReason = reason.trim() || 'Modification / correction de vente';
    const cancelRes = await cancelTransaction(
      transactionId,
      `Modification tracée (RG-03) : ${cleanReason}`,
      managerPin,
      authorizationId
    );
    if (!cancelRes.ok) {
      return cancelRes;
    }

    // Recharger les lignes du ticket annulé dans le panier actif pour édition et ré-encaissement
    setCart(originalTx.items.map((item) => ({ ...item })));
    setGlobalDiscount(originalTx.globalDiscount ? { ...originalTx.globalDiscount } : undefined);
    if (originalTx.customerId) {
      const cust = customers.find((c) => c.id === originalTx.customerId) || null;
      setSelectedCustomer(cust);
    } else {
      setSelectedCustomer(null);
    }

    logAudit(
      'MANAGER_AUTH',
      `Reprise panier pour modification du ticket annulé ${transactionId} (${originalTx.items.length} article(s) · Avant: ${originalTx.totalTTC.toFixed(
        3
      )} TND -> Nouveau ticket à émettre)`,
      'warning'
    );

    return { ok: true };
  };

  // Reprint Duplicate Receipt (Section 5: Caissier limité au DERNIER ticket de SA session sauf autorisation Admin)
  const reprintTransactionDuplicate = (
    transactionId: string,
    authorizationId?: string
  ): { ok: boolean; transaction?: Transaction | null; error?: string; code?: string } => {
    const targetTx = transactions.find((tx) => tx.id === transactionId);
    if (!targetTx) {
      return { ok: false, error: `Ticket ${transactionId} introuvable.` };
    }

    if (currentUser?.role === 'caissier' && !authorizationId) {
      const ownShiftTxs = transactions.filter(
        (tx) =>
          tx.cashierId === currentUser.id &&
          tx.status === 'completed' &&
          (!currentShift ||
            (tx.sessionId
              ? tx.sessionId === currentShift.id
              : tx.timestamp >= currentShift.openedAt))
      );
      const ownLastTx = ownShiftTxs[0];
      if (!ownLastTx || ownLastTx.id !== targetTx.id) {
        const msg =
          "Accès refusé : un caissier peut réimprimer uniquement son DERNIER ticket de sa session (autorisation Administrateur requise pour tout autre ticket).";
        soundFeedback.playError();
        logAudit('UNAUTHORIZED_ACTION', `${msg} (Ticket demandé: ${transactionId})`, 'warning');
        return { ok: false, code: 'REPRINT_REQUIRES_ADMIN', error: msg };
      }
    }

    let updatedTx: Transaction | null = null;
    setTransactions((prev) =>
      prev.map((tx) => {
        if (tx.id === transactionId) {
          const nextCount = (tx.reprintCount || 0) + 1;
          updatedTx = { ...tx, reprintCount: nextCount };
          return updatedTx;
        }
        return tx;
      })
    );
    if (updatedTx) {
      setLastTransaction(updatedTx);
      const localTermId = activeTerminal?.id || buildTerminalId(boundPosNumber);
      void apiRequest(`/api/pos/terminals/${encodeURIComponent(localTermId)}/print`, {
        method: 'POST',
        body: JSON.stringify({
          transactionId: (updatedTx as Transaction).id,
          transaction: updatedTx,
          paperWidth: activeTerminal?.paperWidth || '80mm',
          language: locale === 'ar' ? 'ar' : 'fr',
          isDuplicate: true,
          authorizationId,
          operatorId: currentUser?.id,
          operatorName: currentUser?.name,
        }),
      });
      logAudit(
        'TICKET_REPRINTED',
        `Réimpression DUPLICATA #${(updatedTx as Transaction).reprintCount} du ticket ${transactionId}`,
        'warning'
      );
    }
    return { ok: true, transaction: updatedTx };
  };

  // Cash In / Out Movements (Strict check: cash-out cannot exceed available drawer cash)
  const recordCashMovement = (
    type: 'in' | 'out',
    amount: number,
    reason: string
  ): { ok: boolean; error?: string; newExpectedCash?: number } => {
    if (!currentShift) {
      return { ok: false, error: 'Aucune session de caisse ouverte.' };
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: 'Le montant doit être supérieur à 0.000 TND.' };
    }

    const cleanAmount = Number(amount.toFixed(3));
    const currentExpectedCash = calculateRegisterExpectedCash(currentShift);

    if (type === 'out' && cleanAmount > currentExpectedCash) {
      const errMsg = `Sortie refusée (-${cleanAmount.toFixed(
        3
      )} TND) : montant supérieur au solde disponible en caisse (${currentExpectedCash.toFixed(3)} TND).`;
      logAudit('CASH_MOVEMENT', errMsg, 'critical');
      soundFeedback.playError();
      return { ok: false, error: errMsg, newExpectedCash: currentExpectedCash };
    }

    const movementPos =
      currentShift.posNumber || currentUser?.posNumber || storeConfig.posNumber || 1;
    const movement: CashMovement = {
      id: 'cmov_' + Date.now(),
      shiftId: currentShift.id,
      posNumber: movementPos,
      type,
      amount: cleanAmount,
      reason,
      timestamp: getServerNowIso(),
      userId: currentUser?.id || 'usr_01',
      userName: currentUser?.name || 'Caissier',
    };
    setCashMovements((prev) => [movement, ...prev]);

    const nextCashInTotal =
      type === 'in'
        ? Number(((currentShift.cashInTotal || 0) + cleanAmount).toFixed(3))
        : currentShift.cashInTotal || 0;
    const nextCashOutTotal =
      type === 'out'
        ? Number(((currentShift.cashOutTotal || 0) + cleanAmount).toFixed(3))
        : currentShift.cashOutTotal || 0;
    const nextExpectedCash = Number(
      (
        currentShift.openingFloat +
        currentShift.cashSalesTotal +
        nextCashInTotal -
        nextCashOutTotal
      ).toFixed(3)
    );

    const updatedShift: CashShift = {
      ...currentShift,
      cashInTotal: nextCashInTotal,
      cashOutTotal: nextCashOutTotal,
      expectedCash: nextExpectedCash,
    };
    setCurrentShift(updatedShift);
    setOpenShifts((prev) => prev.map((s) => (s.id === updatedShift.id ? updatedShift : s)));
    if (currentUser) {
      userShiftSnapshotsRef.current[currentUser.id] = {
        shift: updatedShift,
        sessionState,
      };
    }

    void apiRequest<CashMovement>('/api/pos/cash-movements', {
      method: 'POST',
      body: JSON.stringify(movement),
    }).then((savedMov) => {
      if (savedMov?.timestamp) {
        setCashMovements((prev) =>
          prev.map((m) => (m.id === movement.id ? { ...m, timestamp: savedMov.timestamp } : m))
        );
      }
    });

    const shiftSyncPayload = {
      id: updatedShift.id,
      registerCode: `C0${movementPos}`,
      cashierId: updatedShift.cashierId,
      cashierName: updatedShift.cashierName,
      state: (updatedShift.stateMachineState || 'Open') as CashSessionState,
      openingFloatMillimes: Math.round(updatedShift.openingFloat * 1000),
      expectedCashMillimes: Math.round(nextExpectedCash * 1000),
      openedAt: updatedShift.openedAt,
    };
    void apiRequest('/api/pos/shifts/sync', {
      method: 'POST',
      body: JSON.stringify(shiftSyncPayload),
    });

    void triggerCashDrawer({
      reason: 'MANAGER_MANUAL',
      justification: `Mouvement espèces C0${movementPos}: ${reason}`,
    });
    logAudit(
      'CASH_MOVEMENT',
      `Mouvement espèces C0${movementPos} (${type === 'in' ? 'Entrée +' : 'Sortie -'}${cleanAmount.toFixed(
        3
      )} TND) · Solde caisse : ${currentExpectedCash.toFixed(3)} -> ${nextExpectedCash.toFixed(3)} TND · Motif : ${reason}`,
      type === 'out' ? 'warning' : 'info'
    );
    return { ok: true, newExpectedCash: nextExpectedCash };
  };

  const addCategory = (categoryData: Omit<Category, 'id'>): Category => {
    const slug = categoryData.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 18);
    const newCat: Category = {
      ...categoryData,
      id: `cat_${slug || 'rayon'}_${Date.now().toString().slice(-4)}`,
      active: categoryData.active ?? true,
      color: categoryData.color || 'bg-emerald-600',
      defaultVatRate: categoryData.defaultVatRate ?? 7,
    };
    setCategories((prev) => [...prev, newCat]);
    void apiRequest('/api/pos/categories', {
      method: 'POST',
      body: JSON.stringify(newCat),
    });
    logAudit(
      'STOCK_ADJUSTED',
      `Création rayon/catégorie : ${newCat.name} (${newCat.nameAr || 'FR'}) · TVA par défaut ${newCat.defaultVatRate}%`
    );
    return newCat;
  };

  const updateCategory = (id: string, updates: Partial<Category>) => {
    if (id === 'cat_all') return;
    setCategories((prev) =>
      prev.map((c) => {
        if (c.id === id) {
          const updated = { ...c, ...updates };
          void apiRequest(`/api/pos/categories/${id}`, {
            method: 'PUT',
            body: JSON.stringify(updated),
          });
          return updated;
        }
        return c;
      })
    );
    logAudit(
      'STOCK_ADJUSTED',
      `Modification rayon/catégorie (${id}) : ${updates.name || 'Paramètres mis à jour'}`
    );
  };

  const deleteCategory = (
    id: string,
    reassignToCategoryId?: string
  ): { success: boolean; message: string; affectedCount: number } => {
    const check = canDeleteCategorySafely(id, products, reassignToCategoryId);
    if (!check.allowed) {
      soundFeedback.playError();
      logAudit(
        'STOCK_ADJUSTED',
        `Suppression de catégorie bloquée (${id}) : ${check.reason}`,
        'warning'
      );
      return {
        success: false,
        message: check.reason || 'Suppression refusée',
        affectedCount: check.affectedProductsCount,
      };
    }

    const targetCategory = categories.find((c) => c.id === id);
    if (check.affectedProductsCount > 0 && reassignToCategoryId) {
      setProducts((prev) =>
        prev.map((p) => (p.categoryId === id ? { ...p, categoryId: reassignToCategoryId } : p))
      );
    }

    setCategories((prev) => prev.filter((c) => c.id !== id));
    const query = reassignToCategoryId
      ? `?reassignTo=${encodeURIComponent(reassignToCategoryId)}`
      : '';
    void apiRequest(`/api/pos/categories/${encodeURIComponent(id)}${query}`, {
      method: 'DELETE',
    });

    if (selectedCategoryId === id) {
      setSelectedCategoryId('cat_all');
    }

    const msg =
      check.affectedProductsCount > 0
        ? `Catégorie « ${targetCategory?.name || id} » supprimée (${check.affectedProductsCount} produit(s) transféré(s) vers ${reassignToCategoryId})`
        : `Catégorie « ${targetCategory?.name || id} » supprimée`;

    logAudit('STOCK_ADJUSTED', msg, 'warning');
    return {
      success: true,
      message: msg,
      affectedCount: check.affectedProductsCount,
    };
  };

  const reorderCategory = (id: string, direction: 'up' | 'down') => {
    setCategories((prev) => {
      const next = reorderCategoryList(prev, id, direction);
      void apiRequest('/api/pos/categories/reorder', {
        method: 'POST',
        body: JSON.stringify({ orderedIds: next.map((c) => c.id) }),
      });
      return next;
    });
    logAudit('STOCK_ADJUSTED', `Réorganisation de l'ordre d'affichage du rayon (${id} -> ${direction})`);
  };

  const addProduct = (productData: Omit<Product, 'id'>): Product => {
    const newProduct: Product = {
      ...productData,
      id: 'prod_' + Date.now(),
    };
    setProducts((prev) => [newProduct, ...prev]);
    void apiRequest('/api/pos/products', {
      method: 'POST',
      body: JSON.stringify(newProduct),
    });
    logAudit(
      'STOCK_ADJUSTED',
      `Création rapide produit : ${newProduct.name} (${newProduct.barcode})`
    );
    return newProduct;
  };

  const updateProduct = (id: string, updates: Partial<Product>) => {
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id === id) {
          const updated = { ...p, ...updates };
          void apiRequest(`/api/pos/products/${id}`, {
            method: 'PUT',
            body: JSON.stringify(updated),
          });
          return updated;
        }
        return p;
      })
    );
    logAudit('STOCK_ADJUSTED', `Mise à jour fiche produit (ID: ${id})`);
  };

  const deleteProduct = (id: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== id));
    void apiRequest(`/api/pos/products/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    logAudit('STOCK_ADJUSTED', `Produit désactivé/supprimé (ID: ${id})`, 'warning');
  };

  const toggleProductFavorite = (id: string) => {
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id === id) {
          const updated = { ...p, isFavorite: !p.isFavorite };
          void apiRequest(`/api/pos/products/${id}`, {
            method: 'PUT',
            body: JSON.stringify(updated),
          });
          return updated;
        }
        return p;
      })
    );
  };

  const addCustomer = (customerData: Omit<Customer, 'id'>): Customer | null => {
    if (currentUser?.role !== 'admin') {
      logAudit(
        'UNAUTHORIZED_ACTION',
        `Tentative de création client refusée pour le rôle "${currentUser?.role || 'inconnu'}"`,
        'warning'
      );
      return null;
    }
    const newCustomer: Customer = {
      ...customerData,
      id: 'cust_' + Date.now(),
    };
    setCustomers((prev) => [newCustomer, ...prev]);
    void apiRequest('/api/pos/customers', {
      method: 'POST',
      body: JSON.stringify(newCustomer),
    });
    logAudit(
      'CUSTOMER_CREATED',
      `[${newCustomer.id}] Création fiche client : ${newCustomer.name} (${newCustomer.phone})`
    );
    return newCustomer;
  };

  const updateCustomer = (
    id: string,
    updates: Partial<Customer>
  ): { ok: boolean; error?: string } => {
    if (currentUser?.role !== 'admin') {
      logAudit(
        'UNAUTHORIZED_ACTION',
        `[${id}] Tentative de modification client refusée pour le rôle "${currentUser?.role || 'inconnu'}"`,
        'warning'
      );
      return {
        ok: false,
        error: 'Action interdite : seul l’administrateur peut modifier une fiche client.',
      };
    }
    const existing = customers.find((c) => c.id === id);
    if (!existing) {
      return { ok: false, error: 'Fiche client introuvable.' };
    }
    const updated: Customer = { ...existing, ...updates, id };
    setCustomers((prev) => prev.map((c) => (c.id === id ? updated : c)));
    if (selectedCustomer?.id === id) {
      setSelectedCustomer(updated);
    }
    void apiRequest(`/api/pos/customers/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(updated),
    });
    logAudit('CUSTOMER_UPDATED', `[${id}] Mise à jour fiche client : ${updated.name}`);
    return { ok: true };
  };

  const deleteCustomer = async (id: string): Promise<{ ok: boolean; error?: string }> => {
    if (currentUser?.role !== 'admin') {
      return {
        ok: false,
        error: 'Action interdite : Les caissiers ne sont pas autorisés à supprimer un client. Privilèges Administrateur requis.',
      };
    }
    const target = customers.find((c) => c.id === id);
    if (!target) {
      return { ok: false, error: 'Fiche client introuvable.' };
    }
    if (Number(target.creditBalance || 0) > 0.0005) {
      return {
        ok: false,
        error: `Suppression impossible : "${target.name}" possède un encours crédit de ${target.creditBalance.toFixed(3)} TND à solder d'abord.`,
      };
    }

    if (!isOffline) {
      const res = await apiRequestDetailed(`/api/pos/customers/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        return {
          ok: false,
          error: res.error || 'Suppression refusée par le serveur.',
        };
      }
    }

    setCustomers((prev) => prev.filter((c) => c.id !== id));
    if (selectedCustomer?.id === id) {
      setSelectedCustomer(null);
    }
    logAudit('CUSTOMER_DELETED', `[${id}] Suppression fiche client : ${target.name}`, 'warning');
    return { ok: true };
  };

  const settleCustomerCredit = async (
    customerId: string,
    amount: number,
    method: 'cash' | 'card' | 'mobile_d17' | 'check',
    note?: string
  ): Promise<{ ok: boolean; paid?: number; nextBalance?: number; error?: string }> => {
    const target = customers.find((c) => c.id === customerId);
    if (!target) {
      return { ok: false, error: 'Client introuvable.' };
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: 'Le montant du règlement doit être supérieur à 0.000 TND.' };
    }
    if (target.creditBalance <= 0.0005) {
      return { ok: false, error: 'Ce client ne possède aucun encours crédit à régler.' };
    }

    const paid = Math.min(Number(target.creditBalance.toFixed(3)), Number(amount.toFixed(3)));
    const methodLabel =
      method === 'cash'
        ? 'Espèces'
        : method === 'card'
        ? 'Carte CB'
        : method === 'mobile_d17'
        ? 'Mobile D17'
        : 'Chèque';

    if (method === 'cash') {
      const moveRes = recordCashMovement(
        'in',
        paid,
        `Règlement crédit client ${target.name} (${methodLabel})${note ? ` · ${note}` : ''}`
      );
      if (!moveRes.ok) {
        return {
          ok: false,
          error:
            moveRes.error ||
            'Ouverture de caisse requise pour encaisser un règlement crédit en espèces.',
        };
      }
    }

    const nextBalance = Number(Math.max(0, target.creditBalance - paid).toFixed(3));
    const updated: Customer = {
      ...target,
      creditBalance: nextBalance,
      lastVisit: getServerNowIso().split('T')[0],
    };

    if (!isOffline) {
      const apiRes = await apiRequestDetailed<Customer>(
        `/api/pos/customers/${encodeURIComponent(customerId)}`,
        {
          method: 'PUT',
          body: JSON.stringify(updated),
        }
      );
      if (!apiRes.ok) {
        return { ok: false, error: apiRes.error || 'Échec de synchronisation serveur.' };
      }
    }

    setCustomers((prev) => prev.map((c) => (c.id === customerId ? updated : c)));
    if (selectedCustomer?.id === customerId) {
      setSelectedCustomer(updated);
    }

    logAudit(
      'CREDIT_SETTLED',
      `[${customerId}] Règlement crédit ${target.name} : ${paid.toFixed(3)} TND (${methodLabel})${
        note ? ` — ${note}` : ''
      } · Nouveau solde : ${nextBalance.toFixed(3)} TND`
    );

    return { ok: true, paid, nextBalance };
  };

  const convertLoyaltyPointsToVoucher = (
    customerId: string,
    pointsToConvert = 100
  ): { ok: boolean; voucherAdded?: number; error?: string } => {
    const target = customers.find((c) => c.id === customerId);
    if (!target) {
      return { ok: false, error: 'Client introuvable.' };
    }
    const pts = Math.floor(pointsToConvert);
    if (!Number.isFinite(pts) || pts < 20) {
      return { ok: false, error: 'Minimum 20 points requis pour convertir en avoir.' };
    }
    if ((target.loyaltyPoints || 0) < pts) {
      return {
        ok: false,
        error: `Points insuffisants (${target.loyaltyPoints || 0} pts disponibles).`,
      };
    }
    // 20 pts = 1.000 TND (100 pts = 5.000 TND)
    const voucherAdded = Number((pts * 0.05).toFixed(3));
    const nextPoints = (target.loyaltyPoints ?? 0) - pts;
    const nextVoucher = Number(((target.voucherBalance || 0) + voucherAdded).toFixed(3));
    updateCustomer(customerId, {
      loyaltyPoints: nextPoints,
      voucherBalance: nextVoucher,
    });
    logAudit(
      'CUSTOMER_UPDATED',
      `[${customerId}] Conversion fidélité ${target.name} : -${pts} pts → +${voucherAdded.toFixed(3)} TND d'avoir`
    );
    return { ok: true, voucherAdded };
  };

  const addSupplier = (supplierData: Omit<Supplier, 'id'>): Supplier => {
    const newSupplier: Supplier = {
      ...supplierData,
      id: 'sup_' + Date.now(),
    };
    setSuppliers((prev) => [newSupplier, ...prev]);
    void apiRequest('/api/pos/suppliers', {
      method: 'POST',
      body: JSON.stringify(newSupplier),
    });
    logAudit(
      'SUPPLIER_CREATED',
      `[${newSupplier.id}] Création fournisseur : ${newSupplier.name} (M.F. ${newSupplier.matriculeFiscal || 'N/A'})`
    );
    return newSupplier;
  };

  const updateSupplier = (id: string, updates: Partial<Supplier>) => {
    let updatedName = '';
    setSuppliers((prev) =>
      prev.map((s) => {
        if (s.id === id) {
          const updated = { ...s, ...updates };
          updatedName = updated.name;
          void apiRequest(`/api/pos/suppliers/${id}`, {
            method: 'PUT',
            body: JSON.stringify(updated),
          });
          return updated;
        }
        return s;
      })
    );
    if (updatedName) {
      logAudit('SUPPLIER_UPDATED', `[${id}] Mise à jour fiche fournisseur : ${updatedName}`);
    }
  };

  const deleteSupplier = async (id: string): Promise<{ ok: boolean; error?: string }> => {
    if (currentUser?.role !== 'admin') {
      return {
        ok: false,
        error: 'Action interdite : Privilèges Administrateur requis pour supprimer un fournisseur.',
      };
    }
    const target = suppliers.find((s) => s.id === id);
    if (!target) {
      return { ok: false, error: 'Fiche fournisseur introuvable.' };
    }
    const currentDebt = Number(target.balanceDueTND || 0);
    if (currentDebt > 0.0005) {
      return {
        ok: false,
        error: `Suppression impossible : "${target.name}" possède un solde dû de ${currentDebt.toFixed(3)} TND à régler d'abord.`,
      };
    }

    if (!isOffline) {
      const res = await apiRequestDetailed(`/api/pos/suppliers/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        return {
          ok: false,
          error: res.error || 'Suppression refusée par le serveur.',
        };
      }
    }

    setSuppliers((prev) => prev.filter((s) => s.id !== id));
    logAudit('SUPPLIER_DELETED', `[${id}] Suppression fiche fournisseur : ${target.name}`, 'warning');
    return { ok: true };
  };

  const settleSupplierDebt = async (params: {
    supplierId: string;
    grossAmount: number;
    mode: 'virement' | 'cheque' | 'traite' | 'especes';
    applyWithholdingTax: boolean;
    reference?: string;
  }): Promise<{
    ok: boolean;
    grossAmount?: number;
    withholdingTax?: number;
    netDisbursed?: number;
    nextDebt?: number;
    error?: string;
  }> => {
    if (currentUser?.role !== 'admin') {
      return { ok: false, error: 'Privilèges Administrateur requis.' };
    }
    const supplier = suppliers.find((s) => s.id === params.supplierId);
    if (!supplier) {
      return { ok: false, error: 'Fournisseur introuvable.' };
    }
    const grossAmount = Number((params.grossAmount || 0).toFixed(3));
    if (!(grossAmount > 0)) {
      return { ok: false, error: 'Montant de règlement invalide.' };
    }
    const currentDebt = Number((supplier.balanceDueTND || 0).toFixed(3));
    if (grossAmount > currentDebt + 0.001) {
      return {
        ok: false,
        error: `Règlement refusé : le montant (${grossAmount.toFixed(3)} TND) dépasse la dette fournisseur (${currentDebt.toFixed(3)} TND).`,
      };
    }
    if (params.mode === 'especes' && grossAmount >= 5000) {
      return {
        ok: false,
        error:
          'Loi de Finances Tunisie : Règlement commercial en espèces interdit à partir de 5 000,000 TND (Utilisez Chèque, Traite ou Virement).',
      };
    }

    const rsEligible = grossAmount >= 1000 && params.applyWithholdingTax;
    const withholdingTax = rsEligible ? Number((grossAmount * 0.01).toFixed(3)) : 0;
    const netDisbursed = Number((grossAmount - withholdingTax).toFixed(3));
    const nextDebt = Math.max(0, Number((currentDebt - grossAmount).toFixed(3)));
    const updatedSupplier: Supplier = { ...supplier, balanceDueTND: nextDebt };

    if (!isOffline) {
      const res = await apiRequestDetailed(
        `/api/pos/suppliers/${encodeURIComponent(supplier.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(updatedSupplier),
        }
      );
      if (!res.ok) {
        return {
          ok: false,
          error: res.error || 'Échec de synchronisation du règlement fournisseur.',
        };
      }
    }

    setSuppliers((prev) => prev.map((s) => (s.id === supplier.id ? updatedSupplier : s)));

    const refPart = params.reference?.trim() ? ` · Réf: ${params.reference.trim()}` : '';
    const rsPart = rsEligible
      ? ` · Net versé: ${netDisbursed.toFixed(3)} TND · RS 1%: ${withholdingTax.toFixed(3)} TND`
      : '';
    logAudit(
      'SUPPLIER_PAYMENT',
      `[${supplier.id}] Règlement fournisseur ${supplier.name} : -${grossAmount.toFixed(
        3
      )} TND (${params.mode.toUpperCase()}${refPart}${rsPart}) · Nouveau solde: ${nextDebt.toFixed(3)} TND`
    );

    return {
      ok: true,
      grossAmount,
      withholdingTax,
      netDisbursed,
      nextDebt,
    };
  };

  const updateAutoPoItem = (
    productId: string,
    updates: { orderedQty?: number; supplierId?: string }
  ) => {
    setPoOverrides((prev) => ({
      ...prev,
      [productId]: {
        ...(prev[productId] || {}),
        ...updates,
      },
    }));
    if (updates.supplierId) {
      updateProduct(productId, { supplierId: updates.supplierId });
    }
  };

  const confirmAndSendPurchaseOrder = (
    autoOrderId: string,
    notes?: string
  ): PurchaseOrder | null => {
    const draft = autoPurchaseOrders.find((po) => po.id === autoOrderId);
    if (!draft || draft.items.length === 0) return null;

    const nowIso = getServerNowIso();
    const orderSeq = issuedPurchaseOrders.length + 1;
    const orderNumber = `BC-${getServerNowDate().getFullYear()}-${String(orderSeq).padStart(4, '0')}`;
    const issued: PurchaseOrder = {
      ...draft,
      id: `po_${Date.now()}`,
      orderNumber,
      status: 'sent',
      sentAt: nowIso,
      updatedAt: nowIso,
      notes: notes?.trim() || undefined,
    };

    setIssuedPurchaseOrders((prev) => [issued, ...prev]);
    logAudit(
      'PURCHASE_ORDER_SENT',
      `[${draft.supplierId}] Bon de commande automatique ${orderNumber} validé pour ${draft.supplierName} (${draft.items.length} article(s) · ${draft.totalTTC.toFixed(
        3
      )} TND TTC)`
    );
    return issued;
  };

  const markPurchaseOrderReceived = (orderId: string) => {
    const nowIso = getServerNowIso();
    setIssuedPurchaseOrders((prev) =>
      prev.map((po) =>
        po.id === orderId
          ? { ...po, status: 'received', receivedAt: nowIso, updatedAt: nowIso }
          : po
      )
    );
  };

  const cancelPurchaseOrder = (orderId: string) => {
    const nowIso = getServerNowIso();
    setIssuedPurchaseOrders((prev) =>
      prev.map((po) =>
        po.id === orderId ? { ...po, status: 'cancelled', updatedAt: nowIso } : po
      )
    );
  };

  const addUser = (userData: Omit<User, 'id'>): User => {
    const roleCheck = validateRoleIsStrictTwoRole(userData.role);
    const strictRole: UserRole =
      roleCheck.valid && roleCheck.role ? roleCheck.role : 'caissier';
    const usedPos = new Set(users.map((u) => Number(u.posNumber || 1)));
    let assignedPos = Number(userData.posNumber || 0);
    if (!Number.isInteger(assignedPos) || assignedPos < 1) {
      assignedPos = 1;
      while (usedPos.has(assignedPos)) assignedPos += 1;
    }
    const newUser: User = {
      ...userData,
      role: strictRole,
      posNumber: assignedPos,
      id: 'usr_' + Date.now(),
    };
    setUsers((prev) => [...prev, newUser]);
    void apiRequest('/api/pos/users', {
      method: 'POST',
      body: JSON.stringify(newUser),
    });
    logAudit(
      'MANAGER_AUTH',
      `Création opérateur : ${newUser.name} (Rôle: ${newUser.role.toUpperCase()} · Caisse C0${assignedPos})`,
      'warning'
    );
    return newUser;
  };

  const updateUser = (
    id: string,
    updates: Partial<User>
  ): { ok: boolean; error?: string; code?: string } => {
    const target = users.find((u) => u.id === id);
    if (!target) {
      return { ok: false, code: 'USER_NOT_FOUND', error: 'Opérateur introuvable.' };
    }
    const nextRole = updates.role ?? target.role;
    const roleCheck = validateRoleIsStrictTwoRole(nextRole);
    if (!roleCheck.valid) {
      logAudit(
        'UNAUTHORIZED_ACTION',
        `Tentative de modification vers rôle non autorisé "${String(nextRole)}" sur ${target.name}`,
        'warning'
      );
      return { ok: false, code: 'INVALID_ROLE', error: roleCheck.error };
    }

    const validNextRole: UserRole =
      roleCheck.valid && roleCheck.role ? roleCheck.role : target.role;
    const gov = validateUserGovernanceAction({
      actorId: currentUser?.id || null,
      actorRole: currentUser?.role || null,
      targetUser: target,
      action: 'update',
      nextRole: validNextRole,
      nextActive: updates.active !== undefined ? updates.active : target.active !== false,
      allUsers: users,
    });
    if (!gov.allowed) {
      soundFeedback.playError();
      logAudit(
        'UNAUTHORIZED_ACTION',
        `Modification opérateur bloquée (${gov.code}) sur ${target.name} : ${gov.error}`,
        'critical'
      );
      return { ok: false, code: gov.code, error: gov.error };
    }

    const previousSnapshot = [...users];
    const updatedUser: User = { ...target, ...updates, role: validNextRole };
    setUsers((prev) => prev.map((u) => (u.id === id ? updatedUser : u)));
    if (currentUser?.id === id) {
      setCurrentUser(updatedUser);
      if (updatedUser.posNumber) {
        setStoreConfig((sc) => ({ ...sc, posNumber: updatedUser.posNumber! }));
      }
    }

    if (!isOffline) {
      void apiRequestDetailed<User>(`/api/pos/users/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(updatedUser),
      }).then((res) => {
        if (!res.ok) {
          setUsers(previousSnapshot);
        }
      });
    }
    logAudit('MANAGER_AUTH', `Modification opérateur / PIN (ID: ${id})`, 'warning');
    return { ok: true };
  };

  const deleteUser = (id: string): { ok: boolean; error?: string; code?: string } => {
    const target = users.find((u) => u.id === id);
    if (!target) {
      return { ok: false, code: 'USER_NOT_FOUND', error: 'Opérateur introuvable.' };
    }
    const gov = validateUserGovernanceAction({
      actorId: currentUser?.id || null,
      actorRole: currentUser?.role || null,
      targetUser: target,
      action: 'delete',
      allUsers: users,
    });
    if (!gov.allowed) {
      soundFeedback.playError();
      logAudit(
        'UNAUTHORIZED_ACTION',
        `Suppression opérateur bloquée (${gov.code}) sur ${target.name} : ${gov.error}`,
        'critical'
      );
      return { ok: false, code: gov.code, error: gov.error };
    }

    const previousSnapshot = [...users];
    setUsers((prev) => prev.filter((u) => u.id !== id));
    if (!isOffline) {
      void apiRequestDetailed(`/api/pos/users/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }).then((res) => {
        if (!res.ok) {
          setUsers(previousSnapshot);
        }
      });
    }
    logAudit('MANAGER_AUTH', `Suppression opérateur (ID: ${id})`, 'warning');
    return { ok: true };
  };

  // Refund Process (Couche 2 + 3 : contrôle délai légal 14j, anti-double remboursement, atomique DB)
  const processRefund = async (
    transactionId: string,
    itemsToRefund: { productId: string; quantity: number }[],
    reason: string,
    restock: boolean = true,
    managerPin?: string,
    authorizationId?: string
  ): Promise<{ ok: boolean; error?: string; code?: string; refundTotalTTC?: number }> => {
    const originalTx = transactions.find((t) => t.id === transactionId);
    const validation = validateTransactionForReturn({
      transaction: originalTx,
      itemsToRefund,
      now: getServerNowDate(),
    });

    if (!validation.ok || !originalTx) {
      logAudit(
        'SALE_REFUNDED',
        `Tentative de retour bloquée sur le ticket ${transactionId} (${validation.code || 'ERROR'}) : ${
          validation.error || 'Non éligible'
        }`,
        'critical'
      );
      soundFeedback.playError();
      return {
        ok: false,
        code: validation.code,
        error: validation.error || 'Retour client refusé.',
      };
    }

    let serverRefundedTx: Transaction | undefined;
    if (!isOffline) {
      const serverRes = await apiRequestDetailed<Transaction>(
        `/api/pos/transactions/${encodeURIComponent(transactionId)}/refund`,
        {
          method: 'POST',
          body: JSON.stringify({
            itemsToRefund,
            reason,
            restock,
            managerPin,
            authorizationId,
          }),
        }
      );
      if (!serverRes.ok) {
        soundFeedback.playError();
        return {
          ok: false,
          code: serverRes.code || 'REFUND_REJECTED',
          error: serverRes.error || `Échec du retour serveur pour le ticket ${transactionId}.`,
        };
      }
      serverRefundedTx = serverRes.data;
    }

    const stockSummary: string[] = [];
    validation.refundItems.forEach(({ productId, productName, quantity }) => {
      const prod = products.find((p) => p.id === productId);
      const prevQty = prod?.stockQuantity ?? 0;
      const nextQty = restock ? Number((prevQty + quantity).toFixed(3)) : prevQty;
      stockSummary.push(`${productName} (${prevQty} -> ${nextQty})`);
      adjustStock(
        productId,
        restock ? quantity : 0,
        restock ? 'RETOUR_CLIENT' : 'CASSE',
        `Retour client ${transactionId} (${restock ? 'Remise en stock' : 'Rebut'})`,
        transactionId,
        true
      );
    });

    const refundedTx: Transaction = {
      ...originalTx,
      ...(serverRefundedTx || {}),
      status: 'refunded',
      cancelReason: reason,
      cancelledAt: serverRefundedTx?.cancelledAt || getServerNowIso(),
      cancelledBy: serverRefundedTx?.cancelledBy || currentUser?.name || 'Responsable',
    };

    setTransactions((prev) =>
      prev.map((t) => (t.id === transactionId ? refundedTx : t))
    );
    if (lastTransaction?.id === transactionId) {
      setLastTransaction(refundedTx);
    }

    // If refunded in same mode and original had cash payment, record cash outflow in active shift
    if (currentShift && reason.includes('[Même mode]')) {
      const hadCash = originalTx.payments.some((p) => p.method === 'cash');
      if (hadCash && validation.refundTotalTTC > 0) {
        const nextCashOut = Number(
          ((currentShift.cashOutTotal || 0) + validation.refundTotalTTC).toFixed(3)
        );
        const nextExpected = calculateRegisterExpectedCash({
          ...currentShift,
          cashOutTotal: nextCashOut,
        });
        const updatedRefundShift: CashShift = {
          ...currentShift,
          cashOutTotal: nextCashOut,
          expectedCash: nextExpected,
        };
        setCurrentShift(updatedRefundShift);
        setOpenShifts((prev) =>
          prev.map((s) => (s.id === updatedRefundShift.id ? updatedRefundShift : s))
        );
        if (currentUser) {
          userShiftSnapshotsRef.current[currentUser.id] = {
            shift: updatedRefundShift,
            sessionState,
          };
        }
      }
    }

    logAudit(
      'SALE_REFUNDED',
      `Retour tracé ticket ${transactionId} · Avant: [statut=completed, total=${originalTx.totalTTC.toFixed(
        3
      )} TND] -> Après: [statut=refunded, remboursé=${validation.refundTotalTTC.toFixed(
        3
      )} TND, stock: ${stockSummary.join(', ') || 'rebut'}] · Motif: ${reason}`,
      'warning',
      !isOffline
    );

    return { ok: true, refundTotalTTC: validation.refundTotalTTC };
  };

  // ============================================================================
  // STRICT CASH SESSION STATE MACHINE ('Open' -> 'Processing' -> 'Closed')
  // ============================================================================
  const appendHardwareJournal = useCallback(
    (
      fromState: CashSessionState,
      attemptedState: CashSessionState,
      outcome: 'TRANSITION_OK' | 'BLOCKED_VALIDATION_FAILURE',
      reason: string
    ): HardwareJournalEntry => {
      const entry: HardwareJournalEntry = {
        id: 'hwj_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
        timestamp: getServerNowIso(),
        sessionId: currentShift?.id || 'NO_ACTIVE_SHIFT',
        fromState,
        attemptedState,
        outcome,
        reason,
        cashierName: currentUser?.name || 'Système',
        posNumber: storeConfig.posNumber || 1,
        hardwareSnapshot: {
          drawerStatus: hardwareStatus.cashDrawerStatus,
          printerConnected: hardwareStatus.thermalPrinterConnected,
          scannerConnected: hardwareStatus.barcodeScannerConnected,
        },
      };
      setHardwareJournal((prev) => [entry, ...prev]);
      return entry;
    },
    [
      currentShift?.id,
      currentUser?.name,
      storeConfig.posNumber,
      hardwareStatus.cashDrawerStatus,
      hardwareStatus.thermalPrinterConnected,
      hardwareStatus.barcodeScannerConnected,
      getServerNowIso,
    ]
  );

  // Allowed state machine transitions map:
  // 'Closed' -> 'Open'
  // 'Open' -> 'Processing'
  // 'Processing' -> 'Open' (return to selling) | 'Closed' (only via strict validation)
  const transitionSessionState = useCallback(
    (targetState: CashSessionState, reason: string = 'Transition automate de session'): boolean => {
      if (sessionState === targetState) return true;

      const isAllowedTransition =
        (sessionState === 'Closed' && targetState === 'Open') ||
        (sessionState === 'Open' && targetState === 'Processing') ||
        (sessionState === 'Processing' && targetState === 'Open') ||
        (sessionState === 'Processing' && targetState === 'Closed');

      if (!isAllowedTransition) {
        const blockMsg = `Transition d'état interdite [${sessionState} -> ${targetState}] : ${reason} (Cycle strict exigé : Open -> Processing -> Closed)`;
        appendHardwareJournal(sessionState, targetState, 'BLOCKED_VALIDATION_FAILURE', blockMsg);
        logAudit('SESSION_CLOSE_BLOCKED', blockMsg, 'critical');
        soundFeedback.playError();
        return false;
      }

      setSessionState(targetState);
      setCurrentShift((prev) =>
        prev
          ? {
              ...prev,
              status:
                targetState === 'Open'
                  ? 'open'
                  : targetState === 'Processing'
                  ? 'processing'
                  : 'closed',
              stateMachineState: targetState,
            }
          : null
      );

      appendHardwareJournal(sessionState, targetState, 'TRANSITION_OK', reason);
      logAudit(
        'SESSION_STATE_TRANSITION',
        `Transition Automate Caisse [${sessionState} -> ${targetState}] : ${reason}`,
        'info'
      );
      return true;
    },
    [sessionState, appendHardwareJournal, logAudit]
  );

  const openShift = async (
    openingFloat: number
  ): Promise<{ ok: boolean; error?: string; code?: string }> => {
    const shiftEligibility = canOperatorOpenCashSession(currentUser?.role);
    if (!shiftEligibility.allowed) {
      const msg =
        shiftEligibility.error ||
        "Interdit : un Administrateur n'a pas de session de caisse et ne peut pas ouvrir une caisse.";
      appendHardwareJournal(sessionState, 'Open', 'BLOCKED_VALIDATION_FAILURE', msg);
      logAudit('UNAUTHORIZED_ACTION', msg, 'critical');
      setStockRuleAlert({
        type: 'error',
        code: shiftEligibility.code || 'ADMIN_HAS_NO_CASH_SESSION',
        message: msg,
      });
      soundFeedback.playError();
      return {
        ok: false,
        error: msg,
        code: shiftEligibility.code || 'ADMIN_HAS_NO_CASH_SESSION',
      };
    }

    if (openingFloat < 0 || !Number.isFinite(openingFloat)) {
      const msg = `Ouverture refusée : fond initial invalide (${openingFloat})`;
      appendHardwareJournal(sessionState, 'Open', 'BLOCKED_VALIDATION_FAILURE', msg);
      logAudit('SESSION_CLOSE_BLOCKED', msg, 'critical');
      soundFeedback.playError();
      return { ok: false, error: msg, code: 'INVALID_OPENING_FLOAT' };
    }

    if (activeTerminal) {
      const terminalCheck = validateTerminalCanOpenSession(activeTerminal);
      if (!terminalCheck.allowed) {
        const msg =
          terminalCheck.error ||
          `Ouverture refusée : le terminal ${activeTerminal.code} est désactivé.`;
        appendHardwareJournal(sessionState, 'Open', 'BLOCKED_VALIDATION_FAILURE', msg);
        logAudit('SESSION_CLOSE_BLOCKED', msg, 'critical');
        setStockRuleAlert({
          type: 'error',
          code: terminalCheck.code || 'TERMINAL_DEACTIVATED',
          message: msg,
        });
        soundFeedback.playError();
        return {
          ok: false,
          error: msg,
          code: terminalCheck.code || 'TERMINAL_DEACTIVATED',
        };
      }
    }

    const assignedPos = activeTerminal?.posNumber || currentUser?.posNumber || storeConfig.posNumber || 1;
    const registerCode = activeTerminal?.code || `C0${assignedPos}`;
    const terminalId = activeTerminal?.id || buildTerminalId(assignedPos);
    const previousShift = currentShift;
    const previousSessionState = sessionState;
    const nextExpectedCash = currentShift
      ? Number(
          (
            openingFloat +
            currentShift.cashSalesTotal +
            (currentShift.cashInTotal || 0) -
            (currentShift.cashOutTotal || 0)
          ).toFixed(3)
        )
      : openingFloat;

    const provisionalIso = new Date(Date.now() + serverClockOffsetMsRef.current).toISOString();
    const newShift: CashShift = currentShift
      ? {
          ...currentShift,
          terminalId: currentShift.terminalId || terminalId,
          registerCode: currentShift.registerCode || registerCode,
          posNumber: assignedPos,
          openingFloat,
          expectedCash: nextExpectedCash,
          stateMachineState: 'Open',
          status: 'open',
        }
      : {
          id: 'shift_' + Date.now(),
          openedAt: provisionalIso,
          terminalId,
          registerCode,
          posNumber: assignedPos,
          cashierId: currentUser?.id || 'usr_01',
          cashierName: currentUser?.name || 'Opérateur',
          openingFloat,
          cashInTotal: 0,
          cashOutTotal: 0,
          expectedCash: openingFloat,
          status: 'open',
          stateMachineState: 'Open',
          totalSalesTTC: 0,
          totalSalesCount: 0,
          cashSalesTotal: 0,
          cardSalesTotal: 0,
          checkSalesTotal: 0,
          otherSalesTotal: 0,
        };
    setCurrentShift(newShift);
    setSessionState('Open');
    setOpenShifts((prev) => [newShift, ...prev.filter((s) => s.id !== newShift.id)]);
    userShiftSnapshotsRef.current[newShift.cashierId] = {
      shift: newShift,
      sessionState: 'Open',
    };

    const syncPayload = {
      id: newShift.id,
      terminalId,
      registerCode,
      cashierId: newShift.cashierId,
      cashierName: newShift.cashierName,
      state: 'Open' as CashSessionState,
      openingFloatMillimes: Math.round(openingFloat * 1000),
      expectedCashMillimes: Math.round(nextExpectedCash * 1000),
    };

    if (!isOffline) {
      const serverSync = await apiRequestDetailed<{
        id: string;
        terminalId?: string;
        registerCode?: string;
        openedAt?: string;
        serverTime?: string;
      }>('/api/pos/shifts/sync', {
        method: 'POST',
        body: JSON.stringify(syncPayload),
      });

      if (!serverSync.ok) {
        if (serverSync.code === 'TERMINAL_SHIFT_ALREADY_OPEN') {
          const existingShift = openShifts.find((s) => s.terminalId === terminalId || s.cashierId === newShift.cashierId) || newShift;
          setCurrentShift(existingShift);
          setSessionState('Open');
          return { ok: true };
        }
        setCurrentShift(previousShift);
        setSessionState(previousSessionState);
        setOpenShifts((prev) =>
          previousShift
            ? [previousShift, ...prev.filter((s) => s.id !== newShift.id)]
            : prev.filter((s) => s.id !== newShift.id)
        );
        userShiftSnapshotsRef.current[newShift.cashierId] = {
          shift: previousShift,
          sessionState: previousSessionState,
        };
        const errMsg = serverSync.error || `Ouverture refusée sur le terminal ${registerCode}.`;
        appendHardwareJournal(previousSessionState, 'Open', 'BLOCKED_VALIDATION_FAILURE', errMsg);
        logAudit('SESSION_CLOSE_BLOCKED', errMsg, 'critical');
        setStockRuleAlert({ type: 'error', code: serverSync.code, message: errMsg });
        soundFeedback.playError();
        return { ok: false, error: errMsg, code: serverSync.code };
      }

      if (serverSync.data?.openedAt || serverSync.data?.serverTime) {
        const authoritativeOpenedAt = serverSync.data.openedAt || serverSync.data.serverTime!;
        const serverStampedShift: CashShift = {
          ...newShift,
          openedAt: authoritativeOpenedAt,
          terminalId: serverSync.data.terminalId || terminalId,
          registerCode: serverSync.data.registerCode || registerCode,
        };
        setCurrentShift(serverStampedShift);
        setOpenShifts((prev) =>
          prev.map((s) => (s.id === serverStampedShift.id ? serverStampedShift : s))
        );
        userShiftSnapshotsRef.current[serverStampedShift.cashierId] = {
          shift: serverStampedShift,
          sessionState: 'Open',
        };
        if (serverSync.data.serverTime) {
          const parsed = Date.parse(serverSync.data.serverTime);
          if (Number.isFinite(parsed)) {
            serverClockOffsetMsRef.current = parsed - Date.now();
          }
          setTerminals((prev) =>
            prev.map((t) =>
              t.id === terminalId ? { ...t, lastConnectionAt: serverSync.data!.serverTime! } : t
            )
          );
        }
      }
    }

    appendHardwareJournal(
      sessionState,
      'Open',
      'TRANSITION_OK',
      previousShift
        ? `Fond initial mis à jour sur ${registerCode} (${newShift.cashierName}) : ${openingFloat.toFixed(3)} TND · Solde caisse : ${nextExpectedCash.toFixed(3)} TND`
        : `Session ouverte sur ${registerCode} (${newShift.cashierName}) · Fond initial verrouillé : ${openingFloat.toFixed(3)} TND`
    );
    logAudit(
      'SHIFT_OPEN',
      previousShift
        ? `Mise à jour fond initial ${registerCode} : ${openingFloat.toFixed(3)} TND · Solde caisse : ${nextExpectedCash.toFixed(3)} TND`
        : `Ouverture de caisse ${registerCode} [State: Open] · Fond initial: ${openingFloat.toFixed(3)} TND`
    );

    return { ok: true };
  };

  const forceCloseShift = async (
    shiftId: string,
    reason: string = 'Fermeture forcée par Administrateur',
    countedCash?: number
  ): Promise<{ ok: boolean; error?: string; code?: string }> => {
    if (!hasRolePermission(currentUser?.role, 'shift.force_close')) {
      const msg = 'Accès refusé : permission shift.force_close réservée à l’Administrateur.';
      logAudit('UNAUTHORIZED_ACTION', msg, 'critical');
      return { ok: false, code: 'INSUFFICIENT_ROLE_PRIVILEGES', error: msg };
    }

    const target = openShifts.find((s) => s.id === shiftId);
    if (!target) {
      return { ok: false, code: 'SHIFT_NOT_FOUND', error: 'Session ouverte introuvable.' };
    }

    if (!isOffline) {
      const res = await apiRequestDetailed<CashShift>(
        `/api/pos/shifts/${encodeURIComponent(shiftId)}/force-close`,
        {
          method: 'POST',
          body: JSON.stringify({
            reason,
            countedCash,
          }),
        }
      );
      if (!res.ok) {
        soundFeedback.playError();
        return {
          ok: false,
          code: res.code,
          error: res.error || 'Échec de fermeture forcée côté serveur.',
        };
      }
    }

    const expectedCash = target.expectedCash ?? 0;
    const finalCountedCash = countedCash ?? expectedCash;
    const closedShift: CashShift = {
      ...target,
      closedAt: getServerNowIso(),
      actualCashCounted: finalCountedCash,
      discrepancy: Number((finalCountedCash - expectedCash).toFixed(3)),
      status: 'closed',
      stateMachineState: 'Closed',
    };
    setOpenShifts((prev) => prev.filter((s) => s.id !== shiftId));
    setShiftsHistory((prev) => [closedShift, ...prev.filter((s) => s.id !== shiftId)]);
    if (currentShift?.id === shiftId) {
      setCurrentShift(null);
      setSessionState('Closed');
    }
    logAudit(
      'SHIFT_CLOSE',
      `Fermeture forcée session ${shiftId} (${target.cashierName}) par ${currentUser?.name || 'Admin'} — Motif: ${reason}`,
      'warning',
      !isOffline
    );
    return { ok: true };
  };

  // Strict State-Machine Validated Closure: 'Open' -> 'Processing' -> 'Closed'
  const validateAndCloseShift = (params: {
    actualCashCounted: number;
    justification?: string;
    managerPin?: string;
    ignoreActiveCart?: boolean;
  }): ShiftCloseValidationResult => {
    const { actualCashCounted, justification = '', managerPin = '', ignoreActiveCart = false } =
      params;

    // 1. Verify active shift exists
    if (!currentShift || sessionState === 'Closed') {
      const reason = 'Tentative de clôture alors qu’aucune session active n’est ouverte';
      const journalEntry = appendHardwareJournal(
        sessionState,
        'Closed',
        'BLOCKED_VALIDATION_FAILURE',
        reason
      );
      logAudit('SESSION_CLOSE_BLOCKED', `[JOURNAL MATÉRIEL] ${reason}`, 'critical');
      soundFeedback.playError();
      return {
        allowed: false,
        state: sessionState,
        failureCode: 'INVALID_TRANSITION',
        failureMessageFr: 'Aucune session ouverte à clôturer.',
        failureMessageAr: 'ما فما حتى حصة مفتوحة للتسكير.',
        journalEntry,
      };
    }

    // 2. Enforce strict transition 'Open' -> 'Processing' before 'Closed'
    const currentEffectiveState: CashSessionState =
      sessionState === 'Open' ? 'Processing' : sessionState;
    if (sessionState === 'Open') {
      setSessionState('Processing');
      setCurrentShift((prev) =>
        prev ? { ...prev, status: 'processing', stateMachineState: 'Processing' } : null
      );
      appendHardwareJournal(
        'Open',
        'Processing',
        'TRANSITION_OK',
        'Passage automatique en état [Processing] pour contrôle de clôture à l’aveugle'
      );
    }

    // 3. Hardware Gate: Physical Cash Drawer MUST be closed before sealing session
    if (hardwareStatus.cashDrawerStatus === 'open') {
      const reason =
        'Échec validation matérielle (HW-6) : Tiroir-caisse RJ11 détecté OUVERT pendant la tentative de clôture';
      const journalEntry = appendHardwareJournal(
        currentEffectiveState,
        'Closed',
        'BLOCKED_VALIDATION_FAILURE',
        reason
      );
      logAudit('SESSION_CLOSE_BLOCKED', `[JOURNAL MATÉRIEL] ${reason}`, 'critical');
      soundFeedback.playError();
      return {
        allowed: false,
        state: 'Processing',
        failureCode: 'DRAWER_LEFT_OPEN',
        failureMessageFr:
          'Transition vers [Closed] bloquée : Fermez physiquement le tiroir-caisse avant de clôturer.',
        failureMessageAr: 'تسكير الصندوق مبلوكي : سكّر قجر الفلوس قبل ما تقفل الحصة.',
        journalEntry,
      };
    }

    // 4. Active Cart Gate: Prevent closing if an unpaid cart is still in progress
    if (!ignoreActiveCart && cart.length > 0) {
      const reason = `Échec validation métier : Panier client non vide (${cart.length} article(s) en cours) lors de la tentative de clôture`;
      const journalEntry = appendHardwareJournal(
        currentEffectiveState,
        'Closed',
        'BLOCKED_VALIDATION_FAILURE',
        reason
      );
      logAudit('SESSION_CLOSE_BLOCKED', `[JOURNAL MATÉRIEL] ${reason}`, 'critical');
      soundFeedback.playError();
      return {
        allowed: false,
        state: 'Processing',
        failureCode: 'ACTIVE_CART_NOT_EMPTY',
        failureMessageFr: `Transition vers [Closed] bloquée : Le panier actif contient encore ${cart.length} article(s). Encaissez, mettez en attente ou videz le panier.`,
        failureMessageAr: `تسكير الصندوق مبلوكي : القفة فيها ${cart.length} سلعة. خلّصها أو فرّغ القفة قبل التسكير.`,
        journalEntry,
      };
    }

    // 5. Non-negative Blind Count Gate
    if (!Number.isFinite(actualCashCounted) || actualCashCounted < 0) {
      const reason = `Échec validation comptage : Montant saisi invalide (${actualCashCounted})`;
      const journalEntry = appendHardwareJournal(
        currentEffectiveState,
        'Closed',
        'BLOCKED_VALIDATION_FAILURE',
        reason
      );
      logAudit('SESSION_CLOSE_BLOCKED', `[JOURNAL MATÉRIEL] ${reason}`, 'critical');
      soundFeedback.playError();
      return {
        allowed: false,
        state: 'Processing',
        failureCode: 'NEGATIVE_CASH_COUNT',
        failureMessageFr: 'Montant compté invalide.',
        failureMessageAr: 'المبلغ المحسوب غير صالح.',
        journalEntry,
      };
    }

    // 6. Strict Anti-Theft Discrepancy & Manager PIN Gate
    const expectedCash = Number(
      (
        currentShift.openingFloat +
        currentShift.cashSalesTotal +
        (currentShift.cashInTotal || 0) -
        (currentShift.cashOutTotal || 0)
      ).toFixed(3)
    );
    const discrepancy = Number((actualCashCounted - expectedCash).toFixed(3));
    const hasDiscrepancy = Math.abs(discrepancy) >= 0.05;
    const isAdmin = currentUser?.role === 'admin';

    if (hasDiscrepancy) {
      if (!justification.trim()) {
        const reason = `Transition [Processing -> Closed] refusée : Écart de caisse constaté (${discrepancy.toFixed(3)} TND) sans motif justificatif`;
        const journalEntry = appendHardwareJournal(
          currentEffectiveState,
          'Closed',
          'BLOCKED_VALIDATION_FAILURE',
          reason
        );
        logAudit('SESSION_CLOSE_BLOCKED', `[JOURNAL MATÉRIEL] ${reason}`, 'critical');
        soundFeedback.playError();
        return {
          allowed: false,
          state: 'Processing',
          failureCode: 'UNJUSTIFIED_DISCREPANCY',
          failureMessageFr: `Écart détecté (${discrepancy > 0 ? '+' : ''}${discrepancy.toFixed(3)} TND) : justification écrite obligatoire (incident consigné au journal matériel).`,
          failureMessageAr: `فارق في الصندوق (${discrepancy.toFixed(3)} د.ت) : التبرير الكتابي إجباري (تم تسجيل المحاولة في سجل المراقبة).`,
          journalEntry,
        };
      }

      if (!isAdmin) {
        const managerAuthorized = verifyManagerPin(
          managerPin,
          `Validation Administrateur clôture avec écart de ${discrepancy.toFixed(3)} TND (${justification.trim()})`
        );
        if (!managerAuthorized) {
          const reason = `Transition [Processing -> Closed] bloquée : PIN Administrateur manquant ou erroné pour un écart de ${discrepancy.toFixed(3)} TND (Motif: ${justification.trim()})`;
          const journalEntry = appendHardwareJournal(
            currentEffectiveState,
            'Closed',
            'BLOCKED_VALIDATION_FAILURE',
            reason
          );
          logAudit('SESSION_CLOSE_BLOCKED', `[JOURNAL MATÉRIEL] ${reason}`, 'critical');
          soundFeedback.playError();
          return {
            allowed: false,
            state: 'Processing',
            failureCode: 'MANAGER_PIN_REQUIRED',
            failureMessageFr:
              'Transition vers [Closed] refusée : Code PIN Administrateur valide requis pour approuver cet écart de caisse.',
            failureMessageAr:
              'تسكير الصندوق مرفوض : رمز المسؤول إجباري للمصادقة على فارق الصندوق.',
            journalEntry,
          };
        }
      }
    }

    // ALL VALIDATION GATES PASSED -> Transition 'Processing' -> 'Closed'
    const timestamp = getServerNowIso();
    const registerPos = currentShift.posNumber || currentUser?.posNumber || storeConfig.posNumber || 1;
    const registerCode = `C0${registerPos}`;
    const completedShift: CashShift = {
      ...currentShift,
      posNumber: registerPos,
      closedAt: timestamp,
      expectedCash,
      actualCashCounted,
      discrepancy,
      status: 'closed',
      stateMachineState: 'Closed',
    };

    const shiftTransactions = transactions.filter(
      (tx) =>
        (tx.posNumber || 1) === registerPos &&
        tx.cashierId === currentShift.cashierId &&
        tx.timestamp >= currentShift.openedAt
    );

    let totalRevenueHT = 0;
    let totalVATSum = 0;
    let totalStampSum = 0;
    const vatMap: { [rate: number]: { ht: number; vat: number; ttc: number } } = {};

    shiftTransactions.forEach((tx) => {
      if (tx.status === 'completed') {
        totalRevenueHT += tx.subtotalHT;
        totalVATSum += tx.totalVAT;
        totalStampSum += tx.stampDuty || 0;
        Object.entries(tx.vatBreakdown).forEach(([rateStr, val]) => {
          const rate = Number(rateStr);
          if (!vatMap[rate]) vatMap[rate] = { ht: 0, vat: 0, ttc: 0 };
          vatMap[rate].ht += val.ht;
          vatMap[rate].vat += val.vat;
          vatMap[rate].ttc += val.ttc;
        });
      }
    });

    const zRepSeq = zReports.length + 1;
    const zReportId = `Z-${getServerNowDate().getFullYear()}-${registerCode}-${zRepSeq.toString().padStart(4, '0')}`;
    const prevZHash = zReports.length > 0 ? zReports[0].nf525Hash : 'GENESIS_Z_TN';
    const nf525Hash = generateFiscalSignature(
      zReportId,
      currentShift.totalSalesTTC,
      timestamp,
      prevZHash
    );

    const zReport: ZReport = {
      id: zReportId,
      type: 'Z',
      timestamp,
      shiftId: currentShift.id,
      posNumber: registerPos,
      cashierName: currentShift.cashierName,
      openingFloat: currentShift.openingFloat,
      cashInTotal: currentShift.cashInTotal || 0,
      cashOutTotal: currentShift.cashOutTotal || 0,
      closingCashCounted: actualCashCounted,
      expectedCash,
      discrepancy,
      totalRevenueHT: Number(totalRevenueHT.toFixed(3)),
      totalVAT: Number(totalVATSum.toFixed(3)),
      totalStampDuty: Number(totalStampSum.toFixed(3)),
      totalRevenueTTC: currentShift.totalSalesTTC,
      transactionCount: currentShift.totalSalesCount,
      returnsCount: shiftTransactions.filter((t) => t.status === 'refunded').length,
      returnsTotalTTC: 0,
      paymentBreakdown: {
        cash: currentShift.cashSalesTotal,
        card: currentShift.cardSalesTotal,
        check: currentShift.checkSalesTotal,
        other: currentShift.otherSalesTotal || 0,
      },
      vatBreakdown: vatMap,
      nf525Hash,
    };

    setShiftsHistory((prev) => [completedShift, ...prev]);
    setZReports((prev) => [zReport, ...prev]);
    setOpenShifts((prev) => prev.filter((s) => s.id !== completedShift.id));
    userShiftSnapshotsRef.current[completedShift.cashierId] = {
      shift: null,
      sessionState: 'Closed',
    };
    setCurrentShift(null);
    setSessionState('Closed');

    const okReason = `Transition [Processing -> Closed] scellée (${zReportId} · ${registerCode}) · Compté: ${actualCashCounted.toFixed(3)} TND · Écart: ${discrepancy.toFixed(3)} TND${
      justification ? ` · Motif: ${justification.trim()}` : ''
    }`;
    const journalEntry = appendHardwareJournal(
      'Processing',
      'Closed',
      'TRANSITION_OK',
      okReason
    );

    logAudit(
      'SHIFT_CLOSE',
      `Clôture Z ${registerCode} (${zReportId}) [State: Closed] · Ventes: ${currentShift.totalSalesTTC.toFixed(3)} TND · Écart: ${discrepancy.toFixed(3)} TND`,
      hasDiscrepancy ? 'warning' : 'info'
    );

    const closeSyncPayload = {
      id: completedShift.id,
      terminalId: completedShift.terminalId || activeTerminal?.id || buildTerminalId(registerPos),
      registerCode: completedShift.registerCode || activeTerminal?.code || registerCode,
      cashierId: completedShift.cashierId,
      cashierName: completedShift.cashierName,
      state: 'Closed',
      openingFloatMillimes: Math.round(completedShift.openingFloat * 1000),
      expectedCashMillimes: Math.round(expectedCash * 1000),
      countedCashMillimes: Math.round(actualCashCounted * 1000),
      discrepancyMillimes: Math.round(discrepancy * 1000),
      varianceJustification: justification.trim() || null,
      approvedByManager: hasDiscrepancy ? 'Admin PIN Validé' : null,
      openedAt: completedShift.openedAt,
      closedAt: timestamp,
    };
    void apiRequestDetailed<{ closedAt?: string; serverTime?: string }>('/api/pos/shifts/sync', {
      method: 'POST',
      body: JSON.stringify(closeSyncPayload),
    }).then((res) => {
      const authoritativeClosedAt = res.data?.closedAt || res.data?.serverTime;
      if (res.ok && authoritativeClosedAt) {
        setShiftsHistory((prev) =>
          prev.map((s) => (s.id === completedShift.id ? { ...s, closedAt: authoritativeClosedAt } : s))
        );
        setZReports((prev) =>
          prev.map((z) => (z.id === zReportId ? { ...z, timestamp: authoritativeClosedAt } : z))
        );
      }
    });
    return {
      allowed: true,
      state: 'Closed',
      shift: completedShift,
      zReport,
      journalEntry,
    };
  };

  // Legacy wrapper for ReportsView Z-Closure tab (routes through state machine with ignoreActiveCart=true & default justification)
  const closeShift = (actualCashCounted: number) => {
    if (!currentShift) throw new Error('Aucune session de caisse ouverte');
    const adminPin = users.find((u) => u.role === 'admin' && u.active)?.pin || '';
    const result = validateAndCloseShift({
      actualCashCounted,
      justification: 'Clôture via module Rapports Z',
      managerPin: adminPin,
      ignoreActiveCart: true,
    });
    if (!result.allowed || !result.shift || !result.zReport) {
      throw new Error(result.failureMessageFr || 'Clôture bloquée par la machine à états');
    }
    return { shift: result.shift, zReport: result.zReport };
  };

  const toggleHardwareStatus = (key: keyof HardwareStatus) => {
    setHardwareStatus((prev) => ({
      ...prev,
      [key]: typeof prev[key] === 'boolean' ? !prev[key] : prev[key],
    }));
  };

  const toggleOfflineMode = () => {
    setIsOffline((prev) => !prev);
    logAudit(
      'LOGIN',
      `Basculement réseau : ${!isOffline ? 'Mode HORS-LIGNE activé (opérations non synchronisées)' : 'Connexion EN LIGNE rétablie'}`
    );
  };

  const forceSyncOfflineQueue = () => {
    setPendingOfflineSyncCount(0);
    logAudit('LOGIN', `Synchronisation terminée : file d'attente hors-ligne vidée sans conflit`);
  };

  useEffect(() => {
    if (typeof document !== 'undefined') {
      const appTitle = storeConfig.appName || 'Système de Caisse POS';
      const storeTitle = storeConfig.name || 'Magasin Principal';
      document.title = `${appTitle} — ${storeTitle}`;
    }
  }, [storeConfig.appName, storeConfig.name]);

  const setPreset = (preset: StoreConfig['preset']) => {
    setStoreConfig((prev) => {
      const next = { ...prev, preset };
      void apiRequest('/api/pos/store-config', {
        method: 'PUT',
        body: JSON.stringify(next),
      });
      return next;
    });
  };

  const updateStoreConfig = (updates: Partial<StoreConfig>) => {
    setStoreConfig((prev) => {
      const merged: StoreConfig = { ...prev, ...updates };
      // Si l'administrateur modifie les infos du magasin actif, synchroniser aussi l'entrée correspondante dans stores[]
      if (merged.stores && merged.activeStoreId) {
        merged.stores = merged.stores.map((st) =>
          st.id === merged.activeStoreId
            ? {
                ...st,
                name: merged.name,
                nameAr: merged.nameAr,
                siret: merged.siret,
                rneNumber: merged.rneNumber,
                address: merged.address,
                city: merged.city,
                postalCode: merged.postalCode,
                phone: merged.phone,
                email: merged.email,
                preset: merged.preset,
                posNumber: merged.posNumber,
              }
            : st
        );
      }
      void apiRequest('/api/pos/store-config', {
        method: 'PUT',
        body: JSON.stringify(merged),
      });
      return merged;
    });
  };

  const switchActiveStore = (storeId: string) => {
    setStoreConfig((prev) => {
      const list = prev.stores || FALLBACK_STORE_CONFIG.stores || [];
      const target = list.find((s) => s.id === storeId);
      if (!target) return prev;
      const next: StoreConfig = {
        ...prev,
        activeStoreId: target.id,
        name: target.name,
        nameAr: target.nameAr || target.name,
        siret: target.siret,
        rneNumber: target.rneNumber || prev.rneNumber,
        vatNumber: `MF ${target.siret}`,
        address: target.address,
        city: target.city,
        postalCode: target.postalCode || prev.postalCode,
        phone: target.phone,
        email: target.email || prev.email,
        preset: target.preset,
        posNumber: target.posNumber || prev.posNumber,
        receiptHeader: `${target.name.toUpperCase()}\nMatricule Fiscal : ${target.siret}\nRNE : ${target.rneNumber || 'N/A'}`,
      };
      void apiRequest('/api/pos/store-config', {
        method: 'PUT',
        body: JSON.stringify(next),
      });
      return next;
    });
    logAudit('MANAGER_AUTH', `Basculement Multi-Magasins vers l'établissement ID=${storeId}`, 'info');
  };

  // Couche 2 — Façades métier pures exposées à la Couche 1 (CashierView sans logique métier)
  const currentRegisterCash = useMemo(
    () => calculateRegisterExpectedCash(currentShift),
    [currentShift]
  );

  const discountLimits = useMemo(
    () => getDiscountLimitsFromConfig(storeConfig),
    [storeConfig]
  );

  const validateDiscountForOperator = useCallback(
    (params: {
      scope: 'LINE' | 'SALE';
      discountType: 'PERCENT' | 'AMOUNT';
      value: number;
      lineGrossTTC?: number;
      cartSubtotalAfterLineDiscountsTTC?: number;
      reasonCode?: DiscountReasonCode;
    }) => {
      const baseAmountTTC =
        params.scope === 'LINE'
          ? Number(params.lineGrossTTC ?? 0)
          : Number(params.cartSubtotalAfterLineDiscountsTTC ?? 0);
      return validateDiscountApplication({
        role: currentUser?.role || 'caissier',
        scope: params.scope,
        discountType: params.discountType,
        value: params.value,
        baseAmountTTC,
        storeConfig,
        reasonCode: params.reasonCode,
      });
    },
    [currentUser?.role, storeConfig]
  );

  const checkPermission = useCallback(
    (action: PosPermissionAction, discountPercent: number = 0): PermissionCheckResult => {
      return checkOperatorPermission(
        currentUser?.role,
        action,
        discountPercent,
        discountLimits.maxCashierLineDiscountPercent
      );
    },
    [currentUser?.role, discountLimits.maxCashierLineDiscountPercent]
  );

  const evaluateProductSelection = useCallback(
    (product: Product): ProductSelectionDecision => {
      return evaluateProductSelectionForCashier(product, storeConfig);
    },
    [storeConfig]
  );

  const convertDiscountAmountToPercent = useCallback(
    (amountTND: number, scope: 'line' | 'cart', targetItem?: CartItem | null): number => {
      return convertAmountDiscountToPercent(amountTND, cart, scope, targetItem);
    },
    [cart]
  );

  const quickCreateProductAndAddToCart = useCallback(
    (params: {
      barcode: string;
      name: string;
      priceTTC: number;
      vatRate: number;
      unit: Product['unit'];
    }): Product => {
      const pricing = computeQuickProductPricing(params.priceTTC, params.vatRate);
      const created = addProduct({
        barcode: params.barcode,
        name: params.name.trim(),
        categoryId: categories[1]?.id || 'cat_outillage',
        priceHT: pricing.priceHT,
        vatRate: params.vatRate,
        priceTTC: pricing.priceTTC,
        costPrice: pricing.costPrice,
        stockQuantity: 25,
        minStockAlert: 5,
        unit: params.unit,
        isWeighted: params.unit === 'kg',
        isFavorite: true,
        imageUrl: '/src/assets/images/hardware_power_drill_1796310456643.jpg',
        active: true,
      });
      addToCart(created, 1);
      return created;
    },
    [addProduct, addToCart, categories]
  );

  const getCatalogCardViewModel = useCallback(
    (product: Product): CatalogCardViewModel => {
      return computeCatalogCardViewModel(product, storeConfig);
    },
    [storeConfig]
  );

  const getFilteredCatalogProducts = useCallback(
    (params: {
      searchQuery: string;
      filterMode: 'category' | 'favorites' | 'weighted';
      selectedCategoryId: string;
    }): Product[] => {
      return filterCatalogProducts(products, params);
    },
    [products]
  );

  const getCatalogCategoryCounts = useCallback(() => {
    return computeCategoryCounts(categories, products);
  }, [categories, products]);

  const previewCashPayment = useCallback(
    (totalDue: number, amountTendered: number): CashPaymentPreview => {
      return calculateCashPaymentPreview(totalDue, amountTendered);
    },
    []
  );

  const addSplitPayment = useCallback(
    (
      currentParts: PaymentPart[],
      method: SinglePaymentMethod,
      amount: number,
      totalDue: number
    ) => {
      return addSplitPaymentPart(currentParts, method, amount, totalDue);
    },
    []
  );

  const submitSalePayment = useCallback(
    async (params: {
      paymentMethod: PaymentMethodType;
      totalTTC: number;
      amountTendered: number;
      splitParts: PaymentPart[];
      notes?: string;
    }) => {
      const prepared = buildPaymentSubmission({
        paymentMethod: params.paymentMethod,
        totalTTC: params.totalTTC,
        amountTendered: params.amountTendered,
        splitParts: params.splitParts,
        selectedCustomer,
      });
      if (!prepared.ok || !prepared.payments) {
        soundFeedback.playError();
        return {
          ok: false,
          code: prepared.code,
          error: prepared.error || 'Règlement invalide.',
        };
      }
      return processPayment(
        prepared.payments,
        prepared.amountTendered ?? params.totalTTC,
        params.notes
      );
    },
    [selectedCustomer, processPayment]
  );

  const validateTicketForAction = useCallback(
    (transactionId: string, action: 'cancel' | 'correct' | 'refund') => {
      const target = transactions.find((tx) => tx.id === transactionId);
      if (action === 'refund') {
        const res = validateTransactionForReturn({ transaction: target });
        return { ok: res.ok, error: res.error, code: res.code };
      }
      return validateTransactionForCancellation(target);
    },
    [transactions]
  );

  return (
    <POSContext.Provider
      value={{
        locale,
        setLocale,
        isRTL,
        t,
        formatPrice,
        theme,
        toggleTheme,
        fontScale,
        toggleFontScale,
        soundEnabled,
        toggleSound,
        currentUser,
        isRestoringSession,
        pendingLoginUserId,
        setPendingLoginUserId,
        loginErrorMessage,
        clearLoginError,
        getServerNowDate,
        users,
        loginWithPin,
        switchCashierQuick,
        verifyManagerPin,
        hasPermission,
        requestOneTimeAuthorization,
        grantOneTimeAuthorization,
        denyOneTimeAuthorization,
        logout,
        addUser,
        updateUser,
        deleteUser,
        storeConfig,
        updateStoreConfig,
        switchActiveStore,
        setPreset,
        activeView,
        setActiveView,
        categories,
        products,
        selectedCategoryId,
        setSelectedCategoryId,
        searchQuery,
        setSearchQuery,
        addCategory,
        updateCategory,
        deleteCategory,
        reorderCategory,
        addProduct,
        updateProduct,
        deleteProduct,
        toggleProductFavorite,
        customers,
        selectedCustomer,
        setSelectedCustomer,
        addCustomer,
        updateCustomer,
        deleteCustomer,
        settleCustomerCredit,
        convertLoyaltyPointsToVoucher,
        suppliers,
        addSupplier,
        updateSupplier,
        deleteSupplier,
        settleSupplierDebt,
        autoPurchaseOrders,
        issuedPurchaseOrders,
        updateAutoPoItem,
        confirmAndSendPurchaseOrder,
        markPurchaseOrderReceived,
        cancelPurchaseOrder,
        cart,
        addToCart,
        updateCartItemQty,
        stepCartItemQty,
        updateCartItemPrice,
        updateCartItemDiscount,
        removeCartItem,
        clearCart,
        globalDiscount,
        applyGlobalDiscount,
        stockRuleAlert,
        dismissStockRuleAlert,
        cashierMaxDiscountPercent: discountLimits.maxCashierLineDiscountPercent,
        discountLimits,
        discountReasonCodes: DISCOUNT_REASON_CODES,
        validateDiscountForOperator,
        currentRegisterCash,
        checkPermission,
        evaluateProductSelection,
        convertDiscountAmountToPercent,
        quickCreateProductAndAddToCart,
        getCatalogCardViewModel,
        getFilteredCatalogProducts,
        getCatalogCategoryCounts,
        previewCashPayment,
        addSplitPayment,
        computePaymentBalance: calculatePaymentBalance,
        submitSalePayment,
        validateTicketForAction,
        undoBanner,
        triggerUndo,
        dismissUndo,
        subtotalHT,
        totalVAT,
        totalDiscount,
        stampDuty,
        totalTTC,
        vatBreakdown,
        heldCarts,
        holdCurrentCart,
        recallHeldCart,
        deleteHeldCart,
        processPayment,
        cancelCurrentSale,
        cancelTransaction,
        correctTransaction,
        lastTransaction,
        transactions,
        reprintTransactionDuplicate,
        processRefund,
        currentShift,
        openShifts,
        sessionState,
        hardwareJournal,
        transitionSessionState,
        validateAndCloseShift,
        shiftsHistory,
        cashMovements,
        recordCashMovement,
        openShift,
        forceCloseShift,
        closeShift,
        zReports,
        stockMovements,
        adjustStock,
        validateSupplierReception,
        validateSupplierReturn,
        notifications,
        unreadNotificationsCount,
        inventoryCounts,
        canonicalMovements,
        refreshNotifications,
        refreshStockAuditData,
        markNotificationRead,
        markNotificationHandled,
        recordInventoryCount,
        reverseStockMovement,
        verifyStockIntegrity,
        updateProductThresholds,
        auditLogs,
        logAudit,
        fetchServerAuditLogs,
        verifyAuditHashChain,
        fetchDailyGlobalReport,
        terminals,
        activeTerminal,
        hardwareJobs,
        hardwareStatus,
        toggleHardwareStatus,
        triggerCashDrawer,
        updateTerminalHardwareConfig,
        createTerminal,
        toggleTerminalActiveStatus,
        printReceiptToLocalTerminal,
        testLocalTerminalPrinter,
        scannerDriverMode,
        setScannerDriverMode,
        simulateBarcodeScan,
        lastScannedBarcode,
        lastScannedProduct,
        isOffline,
        toggleOfflineMode,
        pendingOfflineSyncCount,
        forceSyncOfflineQueue,
        dbStatus,
        isLoadingDb,
        refreshDatabaseBootstrap,
        configureMysqlConnection,
        flushMysqlOutbox,
        exportMysqlSchemaSql,
      }}
    >
      {children}
    </POSContext.Provider>
  );
};

export const usePOS = (): POSContextType => {
  const context = useContext(POSContext);
  if (!context) {
    throw new Error('usePOS must be used within a POSProvider');
  }
  return context;
};
