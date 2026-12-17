export type UserRole = 'caissier' | 'admin';

export type PosPermission =
  | 'sale.create'
  | 'sale.cancel'
  | 'sale.return'
  | 'sale.reprint.own_last'
  | 'sale.reprint.any'
  | 'discount.apply.limited'
  | 'discount.apply.unlimited'
  | 'drawer.open.manual'
  | 'stock.receive'
  | 'stock.adjust'
  | 'product.manage'
  | 'price.manage'
  | 'vat.manage'
  | 'user.manage'
  | 'terminal.manage'
  | 'shift.open.own'
  | 'shift.close.own'
  | 'shift.force_close'
  | 'session.view.all'
  | 'report.view.own_session'
  | 'report.view.all'
  | 'notification.manage';

export interface PosRoleDefinition {
  id: string;
  name: UserRole;
  labelFr: string;
  labelAr: string;
  description: string;
}

export interface PosPermissionDefinition {
  id: string;
  name: PosPermission;
  category:
    | 'sales'
    | 'discounts'
    | 'drawer'
    | 'stock'
    | 'catalog'
    | 'shifts'
    | 'reports'
    | 'admin';
  description: string;
}

export interface PosRolePermissionMapping {
  roleId: string;
  roleName: UserRole;
  permissionId: string;
  permissionName: PosPermission;
}

export type AuthorizationActionType =
  | 'SALE_CANCEL'
  | 'SALE_RETURN'
  | 'DISCOUNT_OVERRIDE'
  | 'PRICE_OVERRIDE'
  | 'DRAWER_OPEN_MANUAL'
  | 'TICKET_REPRINT';

export type AuthorizationStatus = 'PENDING' | 'GRANTED' | 'USED' | 'EXPIRED' | 'DENIED';

export interface AuthorizationRecord {
  id: string;
  action: AuthorizationActionType;
  payloadHash: string;
  payloadJson?: string;
  requestedBy: string;
  requestedByName?: string;
  terminalId: string;
  sessionId?: string | null;
  authorizedBy?: string | null;
  authorizedByName?: string | null;
  expiresAt?: string | null;
  usedAt?: string | null;
  status: AuthorizationStatus;
  createdAt: string;
}

export type DiscountReasonCode =
  | 'CLIENT_FIDELE'
  | 'ARTICLE_ABIME'
  | 'OFFRE_COMMERCIALE'
  | 'ALIGNEMENT_PRIX'
  | 'AUTRE';

export interface User {
  id: string;
  name: string;
  nameAr?: string;
  username?: string;
  email?: string;
  role: UserRole;
  pin?: string;
  pinHash?: string;
  passwordHash?: string;
  pinLength?: number;
  hasPassword?: boolean;
  failedLoginAttempts?: number;
  accountLocked?: boolean;
  lockedAt?: string | null;
  lockedReason?: string | null;
  lastLoginAt?: string | null;
  badgeCode?: string;
  active: boolean;
  posNumber?: number;
  avatarUrl?: string;
}

export interface TaxRate {
  id: string;
  code: string; // e.g. "TVA_19", "TVA_13", "TVA_7"
  name: string;
  rate: number; // percentage, e.g., 19, 13, 7, 0
  isDefault?: boolean;
}

export interface Category {
  id: string;
  name: string;
  nameAr?: string;
  nameEn?: string;
  icon?: string;
  color?: string;
  defaultVatRate?: number; // Taux TVA par défaut du rayon (7, 13, 19, 0)
  description?: string;
  active?: boolean;
}

export interface Supplier {
  id: string;
  name: string;
  matriculeFiscal?: string;
  contactName: string;
  email: string;
  phone: string;
  address?: string;
  balanceDueTND?: number; // Dettes fournisseur
}

export type CustomerType = 'particulier' | 'artisan' | 'entreprise';

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  customerType?: CustomerType;
  matriculeFiscal?: string;
  notes?: string;
  loyaltyPoints?: number;
  tier?: 'bronze' | 'argent' | 'or';
  creditBalance: number; // Encours crédit client actuel (TND)
  creditLimit: number; // Plafond crédit autorisé (TND)
  voucherBalance: number; // Avoirs disponibles (TND)
  gdprConsent: boolean;
  lastVisit?: string;
}

export type CanonicalStockMovementType =
  | 'SALE'
  | 'CUSTOMER_RETURN'
  | 'SALE_CANCELLATION'
  | 'RECEIPT'
  | 'DAMAGE_LOSS'
  | 'INVENTORY'
  | 'CORRECTION';

export type StockMovementType =
  | CanonicalStockMovementType
  | 'VENTE'
  | 'RETOUR_CLIENT'
  | 'RECEPTION'
  | 'RETOUR_FOURNISSEUR'
  | 'AJUSTEMENT'
  | 'CASSE'
  | 'PEREMPTION'
  | 'VOL_PERTE'
  | 'TRANSFERT_SORTIE'
  | 'TRANSFERT_ENTREE'
  | 'INVENTAIRE'
  | 'STOCK_INITIAL';

export type StockThresholdState = 'OK' | 'LOW' | 'CRITICAL' | 'OUT_OF_STOCK';

export interface ProductLot {
  lotNumber: string;
  expiryDate: string; // YYYY-MM-DD
  quantity: number;
}

export interface KitComponent {
  productId: string;
  quantity: number;
}

export interface ProductVariant {
  id: string;
  name: string;
  sku: string;
  stockQuantity: number;
}

export interface Product {
  id: string;
  barcode: string;
  secondaryBarcodes?: string[];
  name: string;
  nameAr?: string;
  nameEn?: string;
  brand?: string;
  categoryId: string;
  priceHT: number;
  vatRate: number; // e.g. 19, 13, 7, 0
  priceTTC: number;
  promoPriceTTC?: number;
  costPrice: number; // Prix d'achat HT (ou CMP)
  cmpCostPrice?: number; // Coût Moyen Pondéré HT
  stockQuantity: number;
  minStockAlert: number;
  alertThreshold?: number; // Section 9.3: alert_threshold (défaut = minStockAlert ou 5)
  criticalThreshold?: number; // Section 9.3: critical_threshold (<= alert_threshold, défaut 2)
  targetStock?: number; // Section 9.3: stock cible pour réapprovisionnement suggéré
  unit: 'piece' | 'kg' | 'liter' | 'pack' | 'meter';
  isFavorite?: boolean;
  isWeighted?: boolean; // Vente au poids (balance) ou mesure (kg / mètre)
  isStockTracked?: boolean; // RG-4.10: If false (service, article libre), no stock decrement or alerts
  allowNegativeStock?: boolean; // Section 9.2: Option par produit activable par l'Admin
  negativeStockMode?: 'BLOQUER' | 'AUTORISER' | 'DEFAULT'; // RG-4.11
  packQuantity?: number; // RG-4.15: e.g. 12 units per carton
  components?: KitComponent[]; // RG-4.16: Kit / Panier-Cadeau
  variants?: ProductVariant[]; // RG-4.17: Variantes (taille, couleur)
  lots?: ProductLot[]; // RG-4.18: Suivi FEFO
  lotNumber?: string;
  expiryDate?: string; // Date de péremption YYYY-MM-DD
  supplierId?: string;
  imageUrl?: string;
  description?: string;
  active: boolean;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  quantityChange: number; // Signed: negative for sales, positive for receptions
  quantity?: number; // Section 9.1: alias signed quantity
  previousStock: number;
  stockBefore?: number; // Section 9.1: alias stock_before
  newStock: number;
  stockAfter?: number; // Section 9.1: alias stock_after
  type: StockMovementType;
  sourceDocument?: string; // e.g. TKT-2026-C01-000101, REC-2026-004, INV-2026-01, INIT
  reference?: string; // Section 9.1: reference (ex: BL fournisseur pour RECEIPT)
  reason?: string;
  timestamp: string; // ISO UTC
  createdAt?: string; // Section 9.1: alias created_at
  userId: string;
  userName: string;
  authorizedBy?: string | null; // Section 9.1: authorized_by (Admin)
  sessionId?: string | null; // Section 9.1: session_id
  terminalId?: string | null; // Section 9.1: terminal_id
  posNumber?: number;
  costPrice?: number;
  lotNumber?: string;
  warehouseId?: string;
  idempotencyKey?: string; // RG-4.8: Prevents double processing
}

export interface InventoryCountRecord {
  id: string;
  productId: string;
  productName?: string;
  countedQuantity: number;
  theoreticalQuantity: number;
  difference: number;
  userId: string;
  userName?: string;
  sessionId?: string | null;
  reason: string;
  createdAt: string;
}

export type PosNotificationType =
  | 'LOW_STOCK'
  | 'CRITICAL_STOCK'
  | 'OUT_OF_STOCK'
  | 'CASH_DIFFERENCE'
  | 'INACTIVE_SESSION'
  | 'STOCK_INTEGRITY'
  | 'PRINTER_ERROR'
  | 'OTHER';

export type PosNotificationLevel = 'INFO' | 'WARNING' | 'CRITICAL';
export type PosNotificationStatus = 'NEW' | 'READ' | 'HANDLED';

export interface PosNotification {
  id: string;
  type: PosNotificationType;
  productId?: string | null;
  productName?: string | null;
  sessionId?: string | null;
  terminalId?: string | null;
  message: string;
  level: PosNotificationLevel;
  createdAt: string;
  readBy?: string | null;
  readAt?: string | null;
  handledBy?: string | null;
  handledAt?: string | null;
  status: PosNotificationStatus;
  cashierId?: string | null;
  cashierName?: string | null;
  activeKey?: string | null;
}

export interface InventoryItemVariance {
  productId: string;
  productName: string;
  theoreticalStock: number;
  countedStock: number;
  salesDuringInventory: number;
  netVariance: number; // counted - (theoretical - sales)
  unitCostHT: number;
  status: 'COUNTED' | 'NON_COMPTE';
}

export interface InventorySession {
  id: string; // e.g. INV-2026-001
  openedAt: string;
  closedAt?: string;
  status: 'draft' | 'validated' | 'cancelled';
  openedBy: string;
  openedByName: string;
  frozenSnapshot: { [productId: string]: number };
  counted: { [productId: string]: number };
  salesDuring: { [productId: string]: number };
  variances: { [productId: string]: InventoryItemVariance };
  notes?: string;
}

export interface SupplierReceptionItem {
  productId: string;
  productName: string;
  orderedQty: number;
  receivedQty: number;
  unitCostHT: number;
}

export interface SupplierReception {
  id: string; // e.g. REC-2026-001
  supplierId: string;
  supplierName: string;
  receptionNumber: string; // e.g. BL-2026-104
  status: 'draft' | 'validated' | 'cancelled';
  items: SupplierReceptionItem[];
  createdAt: string;
  validatedAt?: string;
  validatedBy?: string;
  notes?: string;
}

export interface PurchaseOrderItem {
  productId: string;
  productName: string;
  barcode?: string;
  unit: Product['unit'];
  currentStock: number;
  minStockAlert: number;
  orderedQty: number;
  unitCostHT: number;
  vatRate: number;
  totalHT: number;
  totalTTC: number;
  autoIncluded: boolean;
}

export interface PurchaseOrder {
  id: string;
  orderNumber: string;
  supplierId: string;
  supplierName: string;
  supplierMatricule?: string;
  status: 'auto_draft' | 'sent' | 'received' | 'cancelled';
  isAutoGenerated: boolean;
  createdAt: string;
  updatedAt: string;
  sentAt?: string;
  receivedAt?: string;
  items: PurchaseOrderItem[];
  totalHT: number;
  totalTTC: number;
  notes?: string;
}

export interface StockAlert {
  id: string;
  productId: string;
  productName: string;
  type: 'LOW_STOCK' | 'OUT_OF_STOCK' | 'NEGATIVE_STOCK' | 'EXPIRING_SOON' | 'EXPIRED_LOT';
  message: string;
  severity: 'warning' | 'critical';
  timestamp: string;
  daysNegative?: number;
}

export interface CashMovement {
  id: string;
  shiftId: string;
  posNumber?: number;
  type: 'in' | 'out'; // Entrée ou sortie d'espèces
  amount: number;
  reason: string;
  timestamp: string;
  userId: string;
  userName: string;
}

export interface CartItem {
  id: string;
  productId: string;
  productName: string;
  productNameAr?: string;
  barcode: string;
  unitPriceTTC: number;
  appliedPriceTTC: number;
  quantity: number; // Can be decimal for weighted items (e.g. 0.750 kg)
  unit?: Product['unit'];
  vatRate: number;
  discountPercent?: number;
  discountAmount?: number;
  discountType?: 'PERCENT' | 'AMOUNT';
  discountReasonCode?: DiscountReasonCode | string;
  discountAuthorizedBy?: string;
  discountAuthorizationId?: string;
  priceAuthorizedBy?: string;
  priceAuthorizationId?: string;
  notes?: string;
  imageUrl?: string;
}

export interface Discount {
  type: 'percent' | 'fixed';
  discountType?: 'PERCENT' | 'AMOUNT';
  value: number;
  reason?: string;
  reasonCode?: DiscountReasonCode | string;
  approvedByManager?: string;
  authorizedBy?: string;
  authorizationId?: string;
}

export type SinglePaymentMethod = 'cash' | 'card' | 'check' | 'voucher' | 'loyalty' | 'mobile' | 'credit';
export type PaymentMethodType = SinglePaymentMethod | 'split';

export interface PaymentPart {
  method: SinglePaymentMethod;
  amount: number;
  reference?: string;
}

export interface Transaction {
  id: string; // e.g., TKT-2026-C01-000101
  seqNumber: number;
  posNumber: number;
  timestamp: string;
  cashierId: string;
  cashierName: string;
  customerId?: string;
  customerName?: string;
  loyaltyPointsEarned?: number;
  items: CartItem[];
  subtotalHT: number;
  totalVAT: number;
  vatBreakdown: { [rate: number]: { ht: number; vat: number; ttc: number } };
  globalDiscount?: Discount;
  discountTotal: number;
  stampDuty: number; // Timbre fiscal Tunisien (0.100 TND)
  totalTTC: number;
  payments: PaymentPart[];
  amountTendered: number;
  changeGiven: number;
  status: 'completed' | 'refunded' | 'partially_refunded' | 'cancelled';
  reprintCount?: number;
  notes?: string;
  cancelReason?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  authorizedBy?: string;
  authorizedByName?: string;
  authorizationId?: string;
  sessionId?: string;
  ticketNumber?: string;
  receiptNumber?: string;
  reversalDocumentNumber?: string;
  returnDocumentNumber?: string;
  nf525Hash: string;
  previousHash: string;
}

export interface HeldCart {
  id: string;
  customerName?: string;
  customerId?: string;
  heldAt: string;
  cashierId?: string;
  cashierName: string;
  posNumber?: number;
  items: CartItem[];
  notes?: string;
}

export type CashSessionState = 'Open' | 'Processing' | 'Closed';

export interface CashShift {
  id: string;
  openedAt: string;
  closedAt?: string;
  terminalId?: string;
  registerCode?: string;
  posNumber?: number;
  cashierId: string;
  cashierName: string;
  openingFloat: number;
  cashInTotal?: number;
  cashOutTotal?: number;
  expectedCash?: number;
  actualCashCounted?: number;
  discrepancy?: number;
  status: 'open' | 'processing' | 'closed';
  stateMachineState?: CashSessionState;
  totalSalesTTC: number;
  totalSalesCount: number;
  cashSalesTotal: number;
  cardSalesTotal: number;
  checkSalesTotal: number;
  otherSalesTotal?: number;
}

export interface HardwareJournalEntry {
  id: string;
  timestamp: string;
  sessionId: string;
  fromState: CashSessionState;
  attemptedState: CashSessionState;
  outcome: 'TRANSITION_OK' | 'BLOCKED_VALIDATION_FAILURE';
  reason: string;
  cashierName: string;
  posNumber: number;
  hardwareSnapshot: {
    drawerStatus: 'open' | 'closed';
    printerConnected: boolean;
    scannerConnected: boolean;
  };
}

export interface ShiftCloseValidationResult {
  allowed: boolean;
  state: CashSessionState;
  shift?: CashShift;
  zReport?: ZReport;
  failureCode?:
    | 'INVALID_TRANSITION'
    | 'DRAWER_LEFT_OPEN'
    | 'ACTIVE_CART_NOT_EMPTY'
    | 'UNJUSTIFIED_DISCREPANCY'
    | 'MANAGER_PIN_REQUIRED'
    | 'NEGATIVE_CASH_COUNT';
  failureMessageFr?: string;
  failureMessageAr?: string;
  journalEntry: HardwareJournalEntry;
}

export interface ZReport {
  id: string;
  type?: 'X' | 'Z';
  timestamp: string;
  shiftId: string;
  posNumber?: number;
  cashierName: string;
  openingFloat: number;
  cashInTotal?: number;
  cashOutTotal?: number;
  closingCashCounted: number;
  expectedCash: number;
  discrepancy: number;
  totalRevenueHT: number;
  totalVAT: number;
  totalStampDuty?: number;
  totalRevenueTTC: number;
  transactionCount: number;
  returnsCount: number;
  returnsTotalTTC: number;
  paymentBreakdown: {
    cash: number;
    card: number;
    check: number;
    other?: number;
  };
  vatBreakdown: { [rate: number]: { ht: number; vat: number; ttc: number } };
  nf525Hash: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  authorizedBy?: string | null;
  sessionId?: string | null;
  terminalId?: string | null;
  entity?: string | null;
  entityId?: string | null;
  oldValue?: unknown;
  newValue?: unknown;
  correlationId?: string | null;
  prevHash?: string;
  entryHash?: string;
  action:
    | 'LOGIN'
    | 'LOGOUT'
    | 'ITEM_ADDED'
    | 'VOID_ITEM'
    | 'PRICE_OVERRIDE'
    | 'PRICE_CHANGED'
    | 'THRESHOLD_CHANGED'
    | 'DISCOUNT_APPLIED'
    | 'MANAGER_AUTH'
    | 'AUTHORIZATION_EXPIRED'
    | 'SALE_COMPLETED'
    | 'SALE_REFUNDED'
    | 'SALE_RETURN'
    | 'SALE_CANCELLED'
    | 'TICKET_REPRINTED'
    | 'CART_HELD'
    | 'CASH_MOVEMENT'
    | 'SHIFT_OPEN'
    | 'SHIFT_CLOSE'
    | 'SHIFT_FORCE_CLOSED'
    | 'CASH_DISCREPANCY_ALERT'
    | 'SESSION_STATE_TRANSITION'
    | 'SESSION_CLOSE_BLOCKED'
    | 'DRAWER_OPENED'
    | 'STOCK_ADJUSTED'
    | 'HARDWARE_BOOT_CHECK'
    | 'HARDWARE_TEST'
    | 'MANUAL_RECEIPT_ISSUED'
    | 'HARDWARE_CONTRACT_SUITE'
    | 'TERMINAL_CREATED'
    | 'TERMINAL_UPDATED'
    | 'CUSTOMER_CREATED'
    | 'CUSTOMER_UPDATED'
    | 'CUSTOMER_DELETED'
    | 'CREDIT_SETTLED'
    | 'SUPPLIER_CREATED'
    | 'SUPPLIER_UPDATED'
    | 'SUPPLIER_DELETED'
    | 'SUPPLIER_PAYMENT'
    | 'PURCHASE_ORDER_SENT'
    | 'UNAUTHORIZED_ACTION'
    | 'ACCOUNT_LOCKED'
    | 'ACCOUNT_UNLOCKED'
    | 'SESSION_LOCKED'
    | 'PIN_BRUTEFORCE_LOCKOUT'
    | 'USER_CREATED'
    | 'USER_UPDATED'
    | 'USER_DEACTIVATED';
  details: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface DailyGlobalSessionSummary {
  id: string;
  terminalId: string;
  userId: string;
  userName: string;
  status: 'OPEN' | 'CLOSED' | 'FORCE_CLOSED';
  openedAt: string;
  closedAt: string | null;
  openingFloat: number;
  expectedCash: number;
  countedCash: number | null;
  difference: number | null;
  salesCount: number;
  salesTotalTTC: number;
  closedBy: string | null;
  closeReason: string | null;
}

export interface DailyGlobalReport {
  date: string;
  generatedAt: string;
  durationMs: number;
  readOnlySnapshot: boolean;
  totals: {
    salesCount: number;
    grossRevenueTTC: number;
    netRevenueHT: number;
    totalVAT: number;
    totalStampDuty: number;
    cancelledCount: number;
    cancelledTotalTTC: number;
    returnsCount: number;
    returnsTotalTTC: number;
    netCollectedTTC: number;
    openSessionsCount: number;
    closedSessionsCount: number;
    totalCashDiscrepancy: number;
  };
  openSessions: DailyGlobalSessionSummary[];
  closedSessions: DailyGlobalSessionSummary[];
  byTerminal: Array<{
    terminalId: string;
    code: string;
    name: string;
    active: boolean;
    openSessionsCount: number;
    closedSessionsCount: number;
    salesCount: number;
    totalHT: number;
    totalVAT: number;
    totalTTC: number;
  }>;
  byCashier: Array<{
    cashierId: string;
    cashierName: string;
    openSessionsCount: number;
    closedSessionsCount: number;
    salesCount: number;
    totalTTC: number;
    cashDifferenceTotal: number;
  }>;
  byPaymentMethod: Array<{
    method: string;
    count: number;
    totalTTC: number;
  }>;
  vatBreakdown: Array<{
    vatRate: number;
    baseHT: number;
    vatAmount: number;
    totalTTC: number;
  }>;
  cashDifferences: Array<{
    sessionId: string;
    terminalId: string;
    cashierName: string;
    status: string;
    expectedCash: number;
    countedCash: number | null;
    difference: number;
    closeReason: string | null;
  }>;
  cancellationsAndReturns: Array<{
    id: string;
    receiptNumber: string;
    status: 'cancelled' | 'refunded' | 'partially_refunded';
    cashierName: string;
    posNumber: number;
    totalTTC: number;
    createdAt: string;
  }>;
  productsInAlert: Array<{
    id: string;
    name: string;
    barcode: string;
    stockQuantity: number;
    alertThreshold: number;
    criticalThreshold: number;
    targetStock: number;
    suggestedRestock: number;
    state: 'OUT_OF_STOCK' | 'CRITICAL' | 'LOW';
  }>;
  topProducts: Array<{
    productId: string;
    productName: string;
    quantitySold: number;
    revenueTTC: number;
  }>;
  salesByHour: Array<{
    hour: string;
    salesCount: number;
    totalTTC: number;
  }>;
  stockValuation: {
    totalUnits: number;
    totalCostHT: number;
    totalRetailTTC: number;
    trackedProductsCount: number;
  };
}

export interface HardwareStatus {
  barcodeScannerConnected: boolean;
  scannerType: 'USB HID Keyboard' | 'Camera Scan' | 'Emulation';
  thermalPrinterConnected: boolean;
  printerType: 'USB WebUSB' | 'Network ESC/POS' | 'Virtual Thermal Engine';
  printerPaperStatus: 'ok' | 'low' | 'out';
  cashDrawerConnected: boolean;
  cashDrawerStatus: 'closed' | 'open';
  scaleConnected?: boolean;
  currentScaleWeightKg?: number;
  customerDisplayConnected: boolean;
  customerDisplayType: 'Dual Display WebSocket/BroadcastChannel';
  terminalCode?: string;
  deviceType?: TerminalDeviceType;
  paperWidth?: PrinterPaperWidth;
  printerTransport?: PrinterTransport;
  printerAddress?: string;
  drawerConnection?: 'PRINTER_RJ11';
}

export type TerminalDeviceType = 'PC' | 'MINI_PC' | 'TABLET';
export type PrinterTransport = 'USB' | 'SERIAL' | 'NETWORK';
export type PrinterPaperWidth = '58mm' | '80mm';

export interface PosTerminal {
  id: string; // e.g. 'TERM-C01'
  posNumber: number; // Unique 1..99
  code: string; // e.g. 'C01'
  label: string;
  deviceType: TerminalDeviceType;
  touchscreenEnabled: boolean;
  scannerMode: 'USB_HID_KEYBOARD';
  scannerSuffix: 'ENTER';
  scannerMaxInterKeyMs: number;
  printerEnabled: boolean;
  printerModel: string;
  printerTransport: PrinterTransport;
  printerAddress: string;
  paperWidth: PrinterPaperWidth;
  printerBaudRate: number;
  printerAutoCut: boolean;
  drawerConnection: 'PRINTER_RJ11';
  drawerRj11Pin: 2 | 5;
  drawerPulseOnMs: number;
  drawerPulseOffMs: number;
  drawerAutoOpenCash: boolean;
  active: boolean;
  lastConnectionAt: string | null;
  updatedAt: string;
}

export interface TerminalHardwareJob {
  id: string;
  sourceTerminalId: string;
  targetTerminalId: string;
  posNumber: number;
  operatorId: string;
  operatorName: string;
  jobType:
    | 'PRINT_RECEIPT'
    | 'PRINT_DUPLICATE'
    | 'PRINT_TEST'
    | 'PRINT_Z'
    | 'DRAWER_PULSE_SALE'
    | 'DRAWER_PULSE_MANUAL';
  viaPrinterTransport: PrinterTransport;
  viaPrinterAddress: string;
  paperWidth: PrinterPaperWidth;
  drawerConnection: 'PRINTER_RJ11';
  drawerPulseIncluded: boolean;
  escposBytesCount: number;
  escposSha256: string;
  transactionId?: string | null;
  reason?: string | null;
  status: 'DISPATCHED' | 'QUEUED_OFFLINE' | 'REJECTED';
  createdAt: string;
}

export interface StoreBranch {
  id: string;
  name: string;
  nameAr?: string;
  siret: string;
  rneNumber?: string;
  address: string;
  city: string;
  postalCode?: string;
  phone: string;
  email?: string;
  preset: 'quincaillerie' | 'alimentaire' | 'vetements' | 'boulangerie' | 'hightech';
  posNumber?: number;
}

export interface StoreConfig {
  appName?: string; // Nom générique ou personnalisé de l'application (défini par l'Admin)
  appNameAr?: string; // Nom de l'application en arabe
  activeStoreId?: string; // Identifiant du magasin actif dans un déploiement multi-magasins
  stores?: StoreBranch[]; // Liste des magasins configurés par l'Admin
  name: string;
  nameAr?: string;
  siret: string; // Matricule Fiscal en Tunisie (ex: 1489201/A/M/000)
  rneNumber?: string; // Registre National des Entreprises
  vatNumber: string;
  address: string;
  city: string;
  postalCode: string;
  phone: string;
  email: string;
  receiptHeader: string;
  receiptFooter: string;
  currencySymbol: string; // 'TND'
  country: string; // 'Tunisie'
  posNumber: number;
  applyStampDuty: boolean;
  preset: 'quincaillerie' | 'alimentaire' | 'vetements' | 'boulangerie' | 'hightech';
  negativeStockMode?: 'BLOQUER' | 'AUTORISER'; // RG-4.11 (default BLOQUER)
  valuationMethod?: 'CMP'; // RG-4.39 (Coût Moyen Pondéré)
  maxCashierLineDiscountPercent?: number; // Section 5.2 (default 10%)
  maxCashierSaleDiscountPercent?: number; // Section 5.2 (default 10%)
  maxCashierSaleDiscountAmountTND?: number; // Section 5.2 (default 20.000 TND)
  inactivityLockMinutes?: number; // Section 6 (default 5 min)
  pricesIncludeVat?: boolean; // Section 8 / ADR-001 (défaut true en TTC)
  notificationPollingIntervalSec?: number; // Section 9.4 (défaut 10s-15s)
}
