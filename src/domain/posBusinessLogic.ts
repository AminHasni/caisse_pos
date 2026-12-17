/**
 * COUCHE 2 — LOGIQUE MÉTIER PURE (AUCUNE DÉPENDANCE UI / REACT / DOM / SQL)
 * ---------------------------------------------------------------------------
 * Regroupe exclusivement les règles métier du système POS :
 * - Panier (ajout, fusion, incréments unités/poids/mètres/litres)
 * - Tarification, prix HT/TTC, remises ligne/panier, TVA tunisienne (7% / 13% / 19%)
 * - Règlements (Espèces, Carte, Mixte/Split, Crédit client RG-04, rendu monnaie)
 * - Annulations tracées, retours / remboursements (contrôle délai 14j, anti-double retour)
 * - Contrôles d'autorisations & seuils caissier/administrateur
 */

import type {
  AuthorizationActionType,
  CartItem,
  CashShift,
  Category,
  Customer,
  Discount,
  DiscountReasonCode,
  PaymentMethodType,
  PaymentPart,
  PosPermission,
  PosPermissionDefinition,
  PosRoleDefinition,
  Product,
  SinglePaymentMethod,
  StockThresholdState,
  StoreConfig,
  Transaction,
  User,
  UserRole,
} from '../types/pos';
import {
  CASHIER_MAX_DISCOUNT_PERCENT,
  authenticateOperatorWithPin,
  calculateCartTotals,
  calculatePaymentBalance,
  requiresManagerApproval,
} from '../utils/posCalculations';

function roundTND(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Number((Math.round((value + Number.EPSILON) * 1000) / 1000).toFixed(3));
}

export {
  CASHIER_MAX_DISCOUNT_PERCENT,
  authenticateOperatorWithPin,
  calculateCartTotals,
  calculatePaymentBalance,
  requiresManagerApproval,
};

// ============================================================================
// SECTION 5 : RÔLES ET PERMISSIONS (STRICTEMENT DEUX RÔLES : CAISSIER & ADMIN)
// ============================================================================

export const POS_ROLES: readonly PosRoleDefinition[] = [
  {
    id: 'role_caissier',
    name: 'caissier',
    labelFr: 'Caissier',
    labelAr: 'أمين الصندوق',
    description:
      'Ouvre/ferme sa propre session, encaisse des ventes, applique des remises dans la limite configurée, réimprime son dernier ticket et consulte ses ventes de session.',
  },
  {
    id: 'role_admin',
    name: 'admin',
    labelFr: 'Administrateur',
    labelAr: 'المدير / المسؤول',
    description:
      'Gère utilisateurs, terminaux, catalogue, prix, TVA, stock, rapports globaux, fermetures forcées et approuve les opérations sensibles. Ne traite jamais de ventes en caisse.',
  },
] as const;

export const POS_PERMISSIONS: readonly PosPermissionDefinition[] = [
  { id: 'perm_sale_create', name: 'sale.create', category: 'sales', description: 'Créer et encaisser une vente en caisse' },
  { id: 'perm_sale_cancel', name: 'sale.cancel', category: 'sales', description: 'Annuler une vente validée' },
  { id: 'perm_sale_return', name: 'sale.return', category: 'sales', description: 'Effectuer un retour / remboursement client' },
  { id: 'perm_sale_reprint_own_last', name: 'sale.reprint.own_last', category: 'sales', description: 'Réimprimer son propre dernier ticket de la session en cours' },
  { id: 'perm_sale_reprint_any', name: 'sale.reprint.any', category: 'sales', description: 'Réimprimer tout ticket historique' },
  { id: 'perm_discount_limited', name: 'discount.apply.limited', category: 'discounts', description: 'Appliquer des remises dans les limites configurées du magasin' },
  { id: 'perm_discount_unlimited', name: 'discount.apply.unlimited', category: 'discounts', description: 'Approuver / appliquer des remises exceptionnelles au-delà des plafonds' },
  { id: 'perm_drawer_open_manual', name: 'drawer.open.manual', category: 'drawer', description: 'Ouvrir manuellement le tiroir-caisse hors vente (motif obligatoire)' },
  { id: 'perm_stock_receive', name: 'stock.receive', category: 'stock', description: 'Enregistrer les réceptions fournisseurs et bons de livraison' },
  { id: 'perm_stock_adjust', name: 'stock.adjust', category: 'stock', description: 'Ajuster les stocks, inventaires et pertes' },
  { id: 'perm_product_manage', name: 'product.manage', category: 'catalog', description: 'Créer, modifier et désactiver produits et catégories' },
  { id: 'perm_price_manage', name: 'price.manage', category: 'catalog', description: 'Modifier les tarifs et approuver des écarts de prix' },
  { id: 'perm_vat_manage', name: 'vat.manage', category: 'catalog', description: 'Configurer les taux de TVA' },
  { id: 'perm_user_manage', name: 'user.manage', category: 'admin', description: 'Gérer les comptes utilisateurs et PIN' },
  { id: 'perm_terminal_manage', name: 'terminal.manage', category: 'admin', description: 'Gérer les terminaux, imprimantes et paramètres magasin' },
  { id: 'perm_shift_open_own', name: 'shift.open.own', category: 'shifts', description: 'Ouvrir sa propre session de caisse' },
  { id: 'perm_shift_close_own', name: 'shift.close.own', category: 'shifts', description: 'Fermer sa propre session de caisse' },
  { id: 'perm_shift_force_close', name: 'shift.force_close', category: 'shifts', description: 'Forcer la fermeture de toute session ouverte' },
  { id: 'perm_session_view_all', name: 'session.view.all', category: 'shifts', description: 'Consulter toutes les sessions de tous les caissiers' },
  { id: 'perm_report_view_own_session', name: 'report.view.own_session', category: 'reports', description: 'Consulter ses propres ventes de sa session active' },
  { id: 'perm_report_view_all', name: 'report.view.all', category: 'reports', description: 'Consulter tous les rapports globaux, X/Z et journaux d audit' },
  { id: 'perm_notification_manage', name: 'notification.manage', category: 'admin', description: 'Gérer les alertes et notifications système' },
] as const;

export const ROLE_PERMISSIONS: Readonly<Record<UserRole, readonly PosPermission[]>> = {
  caissier: [
    'sale.create',
    'sale.reprint.own_last',
    'discount.apply.limited',
    'shift.open.own',
    'shift.close.own',
    'report.view.own_session',
  ],
  admin: [
    'sale.cancel',
    'sale.return',
    'sale.reprint.any',
    'discount.apply.unlimited',
    'drawer.open.manual',
    'stock.receive',
    'stock.adjust',
    'product.manage',
    'price.manage',
    'vat.manage',
    'user.manage',
    'terminal.manage',
    'shift.force_close',
    'session.view.all',
    'report.view.all',
    'notification.manage',
  ],
};

export function validateRoleIsStrictTwoRole(role: unknown): {
  valid: boolean;
  role?: UserRole;
  error?: string;
} {
  if (role === 'caissier' || role === 'admin') {
    return { valid: true, role };
  }
  return {
    valid: false,
    error:
      "Rôle invalide : seuls deux rôles existent dans le système ('caissier' et 'admin'). Aucun rôle superviseur n'est autorisé.",
  };
}

export function hasRolePermission(
  role: UserRole | string | undefined | null,
  permission: PosPermission
): boolean {
  if (role !== 'caissier' && role !== 'admin') return false;
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function getAllPermissionsForRole(
  role: UserRole | string | undefined | null
): PosPermission[] {
  if (role !== 'caissier' && role !== 'admin') return [];
  return [...ROLE_PERMISSIONS[role]];
}

export function canOperatorProcessSales(role: UserRole | string | undefined | null): {
  allowed: boolean;
  code?: 'ADMIN_CANNOT_PROCESS_SALES' | 'INVALID_ROLE';
  error?: string;
} {
  if (role === 'admin') {
    return {
      allowed: false,
      code: 'ADMIN_CANNOT_PROCESS_SALES',
      error:
        'Action interdite : un compte Administrateur ne possède pas de session de caisse et ne peut pas encaisser de vente.',
    };
  }
  if (role !== 'caissier') {
    return {
      allowed: false,
      code: 'INVALID_ROLE',
      error: 'Rôle opérateur non autorisé à traiter une vente.',
    };
  }
  return { allowed: true };
}

export function canOperatorOpenCashSession(role: UserRole | string | undefined | null): {
  allowed: boolean;
  code?: 'ADMIN_HAS_NO_CASH_SESSION' | 'INVALID_ROLE';
  error?: string;
} {
  if (role === 'admin') {
    return {
      allowed: false,
      code: 'ADMIN_HAS_NO_CASH_SESSION',
      error:
        'Action interdite : un Administrateur ne peut pas ouvrir de session de caisse (rôle réservé aux Caissiers).',
    };
  }
  if (role !== 'caissier') {
    return {
      allowed: false,
      code: 'INVALID_ROLE',
      error: 'Rôle opérateur non autorisé à ouvrir une session de caisse.',
    };
  }
  return { allowed: true };
}

export type PosPermissionAction =
  | 'sale_create'
  | 'discount'
  | 'price_override'
  | 'refund'
  | 'cancel_ticket'
  | 'correct_ticket'
  | 'void_cart'
  | 'cash_out'
  | 'manage_terminals'
  | 'manage_catalog';

export interface PermissionCheckResult {
  authorizedWithoutPin: boolean;
  requiresManagerPin: boolean;
  maxCashierDiscountPercent: number;
  reasonCode: string;
}

export function checkOperatorPermission(
  role: UserRole | undefined,
  action: PosPermissionAction,
  discountPercent: number = 0,
  maxCashierDiscountPercent: number = CASHIER_MAX_DISCOUNT_PERCENT
): PermissionCheckResult {
  const effectiveRole: UserRole = role === 'admin' ? 'admin' : 'caissier';
  if (effectiveRole === 'admin') {
    if (action === 'sale_create') {
      return {
        authorizedWithoutPin: false,
        requiresManagerPin: false,
        maxCashierDiscountPercent: 0,
        reasonCode: 'ADMIN_CANNOT_PROCESS_SALES',
      };
    }
    return {
      authorizedWithoutPin: true,
      requiresManagerPin: false,
      maxCashierDiscountPercent: 100,
      reasonCode: 'ADMIN_ROLE',
    };
  }

  if (action === 'sale_create') {
    return {
      authorizedWithoutPin: true,
      requiresManagerPin: false,
      maxCashierDiscountPercent,
      reasonCode: 'CASHIER_SALE_CREATE',
    };
  }

  if (action === 'discount') {
    const overCeiling = discountPercent > maxCashierDiscountPercent;
    return {
      authorizedWithoutPin: !overCeiling,
      requiresManagerPin: overCeiling,
      maxCashierDiscountPercent,
      reasonCode: overCeiling ? 'DISCOUNT_ABOVE_CASHIER_CEILING' : 'WITHIN_CASHIER_CEILING',
    };
  }

  return {
    authorizedWithoutPin: false,
    requiresManagerPin: true,
    maxCashierDiscountPercent,
    reasonCode: `MANAGER_PIN_REQUIRED_${action.toUpperCase()}`,
  };
}

// ============================================================================
// SÉLECTION PRODUIT, PANIER, PRIX & REMISES
// ============================================================================
export interface ProductSelectionDecision {
  action: 'ADD_DIRECT' | 'PROMPT_MEASUREMENT' | 'BLOCKED_PRE_SALE';
  defaultQuantity: number;
  defaultMeasurementInput: string;
  unitSuffix: string;
}

export function evaluateProductSelectionForCashier(
  product: Product,
  storeConfig: StoreConfig,
  nowDateStr: string = new Date().toISOString().slice(0, 10)
): ProductSelectionDecision {
  const needsMeasurement =
    Boolean(product.isWeighted) ||
    product.unit === 'kg' ||
    product.unit === 'meter' ||
    product.unit === 'liter';

  const unitSuffix =
    product.unit === 'meter'
      ? 'm'
      : product.unit === 'liter'
      ? 'L'
      : product.unit === 'kg'
      ? 'kg'
      : 'u';

  if (!needsMeasurement) {
    return {
      action: 'ADD_DIRECT',
      defaultQuantity: 1,
      defaultMeasurementInput: '1',
      unitSuffix,
    };
  }

  const effectiveNegMode =
    product.negativeStockMode && product.negativeStockMode !== 'DEFAULT'
      ? product.negativeStockMode
      : storeConfig.negativeStockMode || 'BLOQUER';

  const hasExpiredLot = Boolean(
    product.lots?.some((l) => l.expiryDate < nowDateStr && l.quantity > 0)
  );
  const blockedStock =
    hasExpiredLot ||
    (product.isStockTracked !== false &&
      product.stockQuantity <= 0 &&
      effectiveNegMode === 'BLOQUER');

  if (blockedStock) {
    return {
      action: 'BLOCKED_PRE_SALE',
      defaultQuantity: product.unit === 'meter' || product.unit === 'liter' ? 1.0 : 0.25,
      defaultMeasurementInput: '0.250',
      unitSuffix,
    };
  }

  const defaultInput =
    product.unit === 'meter' ? '2.50' : product.unit === 'liter' ? '1.00' : '0.750';

  return {
    action: 'PROMPT_MEASUREMENT',
    defaultQuantity: Number(defaultInput),
    defaultMeasurementInput: defaultInput,
    unitSuffix,
  };
}

export function computeCartLineQuantityStep(
  item: Pick<CartItem, 'quantity' | 'unit'>,
  direction: 'increment' | 'decrement'
): number {
  const sign = direction === 'increment' ? 1 : -1;
  if (item.unit === 'kg') {
    return Number((item.quantity + sign * 0.25).toFixed(3));
  }
  if (item.unit === 'meter') {
    return Number((item.quantity + sign * 0.5).toFixed(2));
  }
  if (item.unit === 'liter') {
    return Number((item.quantity + sign * 0.25).toFixed(2));
  }
  return item.quantity + sign;
}

export function mergeProductIntoCart(
  cart: CartItem[],
  product: Product,
  quantity: number
): CartItem[] {
  const cleanQty = Number(quantity.toFixed(3));
  const existingIndex = cart.findIndex(
    (i) => i.productId === product.id && i.appliedPriceTTC === product.priceTTC
  );
  if (existingIndex >= 0) {
    const updated = [...cart];
    updated[existingIndex] = {
      ...updated[existingIndex],
      quantity: Number((updated[existingIndex].quantity + cleanQty).toFixed(3)),
    };
    return updated;
  }

  const newItem: CartItem = {
    id: 'cart_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5),
    productId: product.id,
    productName: product.name,
    productNameAr: product.nameAr,
    barcode: product.barcode,
    unitPriceTTC: product.priceTTC,
    appliedPriceTTC: product.priceTTC,
    quantity: cleanQty,
    unit: product.unit,
    vatRate: product.vatRate,
    imageUrl: product.imageUrl,
  };
  return [...cart, newItem];
}

export function applyLinePriceOverride(
  cart: CartItem[],
  itemId: string,
  newPriceTTC: number
): CartItem[] {
  const safePrice = Math.max(0, Number(newPriceTTC.toFixed(3)));
  return cart.map((item) =>
    item.id === itemId ? { ...item, appliedPriceTTC: safePrice } : item
  );
}

export function applyLineDiscountPercent(
  cart: CartItem[],
  itemId: string,
  discountPercent: number
): CartItem[] {
  const safePct = Math.min(100, Math.max(0, discountPercent));
  return cart.map((item) => {
    if (item.id !== itemId) return item;
    const newPrice = Number((item.unitPriceTTC * (1 - safePct / 100)).toFixed(3));
    return {
      ...item,
      discountPercent: safePct,
      appliedPriceTTC: Math.max(0, newPrice),
    };
  });
}

export function convertAmountDiscountToPercent(
  amountTND: number,
  cart: CartItem[],
  scope: 'line' | 'cart',
  targetLine?: CartItem | null
): number {
  const safeAmt = Math.max(0, Number(amountTND || 0));
  const baseTotal =
    scope === 'cart'
      ? cart.reduce((s, i) => s + i.unitPriceTTC * i.quantity, 0)
      : targetLine
      ? targetLine.unitPriceTTC * targetLine.quantity
      : 0;
  if (baseTotal <= 0) return 0;
  return Math.min(100, Number(((safeAmt / baseTotal) * 100).toFixed(2)));
}

export function computeQuickProductPricing(
  priceTTCInput: number,
  vatRate: number
): { priceTTC: number; priceHT: number; costPrice: number } {
  const priceTTC = Math.max(0.001, Number((priceTTCInput || 1.0).toFixed(3)));
  const priceHT = Number((priceTTC / (1 + vatRate / 100)).toFixed(3));
  const costPrice = Number((priceHT * 0.65).toFixed(3));
  return { priceTTC, priceHT, costPrice };
}

// ============================================================================
// RÈGLEMENTS (ESPÈCES, CARTE, SPLIT, CRÉDIT RG-04) & SOLDE TIROIR
// ============================================================================
export interface CashPaymentPreview {
  amountTendered: number;
  remainingDue: number;
  changeGiven: number;
  isSufficient: boolean;
  isHighChangeWarning: boolean;
}

export function calculateCashPaymentPreview(
  totalTTC: number,
  amountTenderedInput: number
): CashPaymentPreview {
  const safeTendered = Number.isFinite(amountTenderedInput) ? Math.max(0, amountTenderedInput) : 0;
  const diff = Number((safeTendered - totalTTC).toFixed(3));
  const isSufficient = safeTendered >= totalTTC - 0.0005;
  const remainingDue = isSufficient ? 0 : Math.max(0, Number((totalTTC - safeTendered).toFixed(3)));
  const changeGiven = diff > 0 ? diff : 0;
  return {
    amountTendered: safeTendered,
    remainingDue,
    changeGiven,
    isSufficient,
    isHighChangeWarning: changeGiven > 200,
  };
}

export function addSplitPaymentPart(
  currentParts: PaymentPart[],
  method: SinglePaymentMethod,
  amount: number,
  totalTTC: number
): {
  nextParts: PaymentPart[];
  balance: ReturnType<typeof calculatePaymentBalance>;
  nextSuggestedAmount: string;
} {
  if (!Number.isFinite(amount) || amount <= 0) {
    const balance = calculatePaymentBalance(totalTTC, currentParts);
    return {
      nextParts: currentParts,
      balance,
      nextSuggestedAmount: balance.remainingDue > 0 ? balance.remainingDue.toFixed(3) : '',
    };
  }
  const nextParts = [...currentParts, { method, amount: Number(amount.toFixed(3)) }];
  const balance = calculatePaymentBalance(totalTTC, nextParts);
  return {
    nextParts,
    balance,
    nextSuggestedAmount: balance.remainingDue > 0 ? balance.remainingDue.toFixed(3) : '',
  };
}

export function buildPaymentSubmission(params: {
  paymentMethod: PaymentMethodType;
  totalTTC: number;
  amountTendered: number;
  splitParts: PaymentPart[];
  selectedCustomer: Customer | null;
}): {
  ok: boolean;
  code?: string;
  error?: string;
  payments?: PaymentPart[];
  amountTendered?: number;
  changeGiven?: number;
} {
  const { paymentMethod, totalTTC, amountTendered, splitParts, selectedCustomer } = params;

  if (paymentMethod === 'credit' && !selectedCustomer) {
    return {
      ok: false,
      code: 'CUSTOMER_REQUIRED',
      error:
        'La vente à crédit exige un client identifié (RG-04). Veuillez sélectionner un client avant d’encaisser.',
    };
  }

  let finalPayments: PaymentPart[];
  let tendered = amountTendered;

  if (paymentMethod === 'split') {
    const balance = calculatePaymentBalance(totalTTC, splitParts);
    if (!balance.isComplete) {
      return {
        ok: false,
        code: 'INSUFFICIENT_SPLIT_PAYMENT',
        error: `Règlement mixte incomplet : reste ${balance.remainingDue.toFixed(3)} TND à encaisser.`,
      };
    }
    const hasCreditPart = splitParts.some((p) => p.method === 'credit' && p.amount > 0);
    if (hasCreditPart && !selectedCustomer) {
      return {
        ok: false,
        code: 'CUSTOMER_REQUIRED',
        error: 'Une part à crédit dans un règlement mixte exige un client identifié (RG-04).',
      };
    }
    finalPayments = splitParts;
    tendered = balance.totalPaid;
  } else {
    if (paymentMethod === 'cash') {
      const cashCheck = calculateCashPaymentPreview(totalTTC, amountTendered);
      if (!cashCheck.isSufficient) {
        return {
          ok: false,
          code: 'INSUFFICIENT_CASH_TENDERED',
          error: `Montant espèces insuffisant (${cashCheck.amountTendered.toFixed(3)} TND sur ${totalTTC.toFixed(3)} TND).`,
        };
      }
    } else {
      tendered = totalTTC;
    }
    finalPayments = [{ method: paymentMethod, amount: Number(totalTTC.toFixed(3)) }];
  }

  return {
    ok: true,
    payments: finalPayments,
    amountTendered: Number(tendered.toFixed(3)),
    changeGiven: Math.max(0, Number((tendered - totalTTC).toFixed(3))),
  };
}

export function calculateRegisterExpectedCash(shift: CashShift | null | undefined): number {
  if (!shift) return 0;
  return Number(
    (
      shift.openingFloat +
      shift.cashSalesTotal +
      (shift.cashInTotal || 0) -
      (shift.cashOutTotal || 0)
    ).toFixed(3)
  );
}

// ============================================================================
// ANNULATIONS, RETOURS & RESTAURATION STOCK
// ============================================================================
export const LEGAL_RETURN_WINDOW_DAYS = 14;

export function validateTransactionForCancellation(
  transaction: Transaction | undefined | null
): { ok: boolean; code?: string; error?: string } {
  if (!transaction) {
    return {
      ok: false,
      code: 'TRANSACTION_NOT_FOUND',
      error: 'Sélectionnez un ticket validé éligible (ni remboursé ni annulé).',
    };
  }
  if (transaction.status === 'cancelled') {
    return {
      ok: false,
      code: 'ALREADY_CANCELLED',
      error: `Le ticket ${transaction.id} est déjà annulé.`,
    };
  }
  if (transaction.status === 'refunded') {
    return {
      ok: false,
      code: 'ALREADY_REFUNDED',
      error: `Le ticket ${transaction.id} est déjà remboursé.`,
    };
  }
  if (transaction.status !== 'completed') {
    return {
      ok: false,
      code: 'INVALID_STATUS',
      error: `Le ticket ${transaction.id} n'est pas éligible à l'annulation (statut : ${transaction.status}).`,
    };
  }
  return { ok: true };
}

export function validateTransactionForReturn(params: {
  transaction: Transaction | undefined | null;
  itemsToRefund?: Array<{ productId: string; quantity: number }>;
  now?: Date;
  maxReturnDays?: number;
}): {
  ok: boolean;
  code?: string;
  error?: string;
  refundTotalTTC: number;
  refundItems: Array<{ productId: string; productName: string; quantity: number; unitPriceTTC: number }>;
} {
  const {
    transaction,
    itemsToRefund,
    now = new Date(),
    maxReturnDays = LEGAL_RETURN_WINDOW_DAYS,
  } = params;

  if (!transaction) {
    return {
      ok: false,
      code: 'TRANSACTION_NOT_FOUND',
      error: 'Ticket introuvable pour le retour client.',
      refundTotalTTC: 0,
      refundItems: [],
    };
  }

  if (transaction.status === 'refunded' || transaction.status === 'cancelled') {
    return {
      ok: false,
      code: transaction.status === 'refunded' ? 'ALREADY_REFUNDED' : 'ALREADY_CANCELLED',
      error: `Retour bloqué : le ticket ${transaction.id} est déjà ${
        transaction.status === 'refunded' ? 'remboursé' : 'annulé'
      } (anti-double remboursement).`,
      refundTotalTTC: 0,
      refundItems: [],
    };
  }

  const txTimeMs = new Date(transaction.timestamp).getTime();
  if (Number.isFinite(txTimeMs)) {
    const elapsedDays = (now.getTime() - txTimeMs) / (1000 * 60 * 60 * 24);
    if (elapsedDays > maxReturnDays) {
      return {
        ok: false,
        code: 'RETURN_WINDOW_EXPIRED',
        error: `Délai légal de retour dépassé (${Math.floor(elapsedDays)} jours > ${maxReturnDays} jours max).`,
        refundTotalTTC: 0,
        refundItems: [],
      };
    }
  }

  const requestedList =
    itemsToRefund && itemsToRefund.length > 0
      ? itemsToRefund
      : transaction.items.map((i) => ({ productId: i.productId, quantity: i.quantity }));

  const refundItems: Array<{
    productId: string;
    productName: string;
    quantity: number;
    unitPriceTTC: number;
  }> = [];
  let refundTotalTTC = 0;

  for (const req of requestedList) {
    const line = transaction.items.find((i) => i.productId === req.productId);
    if (!line) continue;
    const cappedQty = Math.min(Math.max(0, Number(req.quantity || 0)), line.quantity);
    if (cappedQty <= 0) continue;
    refundItems.push({
      productId: line.productId,
      productName: line.productName,
      quantity: Number(cappedQty.toFixed(3)),
      unitPriceTTC: line.appliedPriceTTC,
    });
    refundTotalTTC += line.appliedPriceTTC * cappedQty;
  }

  if (refundItems.length === 0) {
    return {
      ok: false,
      code: 'NO_ELIGIBLE_RETURN_ITEMS',
      error: 'Aucun article éligible sélectionné pour le retour.',
      refundTotalTTC: 0,
      refundItems: [],
    };
  }

  return {
    ok: true,
    refundTotalTTC: Number(refundTotalTTC.toFixed(3)),
    refundItems,
  };
}

export function computeStockRestorationTargets(
  items: Array<{ productId: string; productName?: string; quantity: number }>,
  allProducts: Product[]
): Array<{ productId: string; productName: string; delta: number }> {
  const targets: Array<{ productId: string; productName: string; delta: number }> = [];
  for (const item of items) {
    const prodMeta = allProducts.find((p) => p.id === item.productId);
    if (!prodMeta || prodMeta.isStockTracked === false) continue;
    if (prodMeta.components && prodMeta.components.length > 0) {
      for (const comp of prodMeta.components) {
        const compMeta = allProducts.find((p) => p.id === comp.productId);
        if (!compMeta || compMeta.isStockTracked === false) continue;
        targets.push({
          productId: compMeta.id,
          productName: compMeta.name,
          delta: Number((Math.abs(item.quantity) * comp.quantity).toFixed(3)),
        });
      }
    } else {
      const factor = prodMeta.packQuantity && prodMeta.packQuantity > 1 ? prodMeta.packQuantity : 1;
      targets.push({
        productId: item.productId,
        productName: item.productName || prodMeta.name,
        delta: Number((Math.abs(item.quantity) * factor).toFixed(3)),
      });
    }
  }
  return targets;
}

// ============================================================================
// SÉLECTEURS CATALOGUE POUR COUCHE 1 (SANS LOGIQUE DANS LA VUE CAISSIER)
// ============================================================================
export interface CatalogCardViewModel {
  isUntracked: boolean;
  isLowStock: boolean;
  isCriticalStock: boolean;
  isOutOfStock: boolean;
  hasExpiredLot: boolean;
  isBlockedCard: boolean;
  thresholdState: StockThresholdState;
}

export function computeCatalogCardViewModel(
  product: Product,
  storeConfig: StoreConfig,
  todayStr: string = new Date().toISOString().slice(0, 10)
): CatalogCardViewModel {
  const isUntracked = product.isStockTracked === false;
  const effectiveNegMode =
    product.allowNegativeStock === true
      ? 'AUTORISER'
      : product.allowNegativeStock === false
      ? 'BLOQUER'
      : product.negativeStockMode && product.negativeStockMode !== 'DEFAULT'
      ? product.negativeStockMode
      : storeConfig.negativeStockMode || 'BLOQUER';
  const hasExpiredLot = Boolean(
    product.lots?.some((l) => l.expiryDate < todayStr && l.quantity > 0)
  );
  const alertTh = Math.max(0, Number(product.alertThreshold ?? product.minStockAlert ?? 5));
  const critTh = Math.max(0, Math.min(alertTh, Number(product.criticalThreshold ?? Math.min(2, alertTh))));
  const stock = Number(product.stockQuantity || 0);

  let thresholdState: StockThresholdState = 'OK';
  if (!isUntracked) {
    if (stock <= 0) thresholdState = 'OUT_OF_STOCK';
    else if (stock <= critTh) thresholdState = 'CRITICAL';
    else if (stock <= alertTh) thresholdState = 'LOW';
  }

  const isCriticalStock = !isUntracked && thresholdState === 'CRITICAL';
  const isLowStock = !isUntracked && (thresholdState === 'LOW' || thresholdState === 'CRITICAL');
  const isOutOfStock =
    !isUntracked && stock <= 0 && effectiveNegMode === 'BLOQUER';

  return {
    isUntracked,
    isLowStock,
    isCriticalStock,
    isOutOfStock,
    hasExpiredLot,
    isBlockedCard: isOutOfStock || hasExpiredLot,
    thresholdState,
  };
}

export function filterCatalogProducts(
  products: Product[],
  params: {
    searchQuery: string;
    filterMode: 'category' | 'favorites' | 'weighted';
    selectedCategoryId: string;
  }
): Product[] {
  const q = params.searchQuery.trim().toLowerCase();
  return products.filter((product) => {
    if (!product.active) return false;
    const matchesSearch =
      !q ||
      product.name.toLowerCase().includes(q) ||
      Boolean(product.nameAr && product.nameAr.includes(params.searchQuery)) ||
      product.barcode.includes(params.searchQuery);

    if (!matchesSearch) return false;

    if (params.filterMode === 'favorites') return Boolean(product.isFavorite);
    if (params.filterMode === 'weighted') {
      return Boolean(
        product.isWeighted ||
          product.unit === 'kg' ||
          product.unit === 'meter' ||
          product.unit === 'liter'
      );
    }
    return params.selectedCategoryId === 'cat_all' || product.categoryId === params.selectedCategoryId;
  });
}

export function computeCategoryCounts(
  categories: Category[],
  products: Product[]
): {
  byCategoryId: Record<string, number>;
  favoritesCount: number;
  weightedCount: number;
} {
  const activeProducts = products.filter((p) => p.active !== false);
  const byCategoryId: Record<string, number> = {};
  for (const cat of categories) {
    byCategoryId[cat.id] =
      cat.id === 'cat_all'
        ? activeProducts.length
        : activeProducts.filter((p) => p.categoryId === cat.id).length;
  }
  const favoritesCount = activeProducts.filter((p) => Boolean(p.isFavorite)).length;
  const weightedCount = activeProducts.filter(
    (p) => p.isWeighted || p.unit === 'kg' || p.unit === 'meter' || p.unit === 'liter'
  ).length;
  return { byCategoryId, favoritesCount, weightedCount };
}

// ============================================================================
// MULTI-TERMINAL NETWORK ARCHITECTURE GUARDS (COUCHE 2 - LOGIQUE MÉTIER)
// ============================================================================
export interface TerminalSessionEligibilityResult {
  allowed: boolean;
  code?: 'TERMINAL_NOT_FOUND' | 'TERMINAL_DEACTIVATED';
  error?: string;
}

/**
 * Enforces multi-terminal session policy in business logic:
 * - Unknown terminals cannot open a cash session.
 * - Deactivated terminals (active === false) CANNOT open a cash session.
 * - Multiple distinct active terminals may hold concurrent open sessions.
 */
export function validateTerminalCanOpenSession(
  terminal: Pick<import('../types/pos').PosTerminal, 'id' | 'code' | 'label' | 'active'> | null | undefined
): TerminalSessionEligibilityResult {
  if (!terminal) {
    return {
      allowed: false,
      code: 'TERMINAL_NOT_FOUND',
      error: 'Terminal introuvable dans le registre réseau central. Ouverture de session refusée.',
    };
  }
  if (!terminal.active) {
    return {
      allowed: false,
      code: 'TERMINAL_DEACTIVATED',
      error: `Le terminal ${terminal.code} (${terminal.label}) est désactivé. Un terminal désactivé ne peut jamais ouvrir de session.`,
    };
  }
  return { allowed: true };
}

export const TERMINAL_PHYSICAL_DELETE_ERROR = {
  code: 'TERMINAL_PHYSICAL_DELETE_FORBIDDEN',
  error:
    'Suppression physique de terminal interdite pour la traçabilité multi-terminaux. Désactivez le terminal (active = false) à la place.',
} as const;

// ============================================================================
// SECTION 5.1 — PROTOCOLE D'AUTORISATION PONCTUELLE (CANONICALISATION PAYLOAD)
// ============================================================================

export const AUTHORIZATION_TTL_MS = 60_000; // 60 secondes exactement

function sortCanonicalValue(val: unknown): unknown {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? Number(val.toFixed(6)) : null;
  }
  if (Array.isArray(val)) {
    return val.map((item) => sortCanonicalValue(item));
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      const v = obj[key];
      if (v !== undefined) {
        sorted[key] = sortCanonicalValue(v);
      }
    }
    return sorted;
  }
  return val;
}

export function canonicalizeAuthorizationPayload(
  action: AuthorizationActionType | string,
  params: Record<string, unknown> = {}
): string {
  return JSON.stringify({
    action: String(action).trim().toUpperCase(),
    params: sortCanonicalValue(params),
  });
}

// ============================================================================
// SECTION 5.2 — LIMITES DE REMISES CONFIGURABLES & GARDE-FOUS UTILISATEURS
// ============================================================================

export const DEFAULT_DISCOUNT_LIMITS = {
  maxCashierLineDiscountPercent: 10,
  maxCashierSaleDiscountPercent: 10,
  maxCashierSaleDiscountAmountTND: 20,
} as const;

export const DISCOUNT_REASON_CODES: ReadonlyArray<{
  code: DiscountReasonCode;
  labelFr: string;
  labelAr: string;
}> = [
  { code: 'CLIENT_FIDELE', labelFr: 'Client fidèle / Pro', labelAr: 'حريف وفي' },
  { code: 'ARTICLE_ABIME', labelFr: 'Article légèrement abîmé / Emballage', labelAr: 'سلعة متضررة قليلاً' },
  { code: 'OFFRE_COMMERCIALE', labelFr: 'Offre commerciale / Promotion', labelAr: 'عرض تجاري' },
  { code: 'ALIGNEMENT_PRIX', labelFr: 'Alignement prix / Geste commercial', labelAr: 'تعديل السعر' },
  { code: 'AUTRE', labelFr: 'Autre motif justifié', labelAr: 'سبب آخر مبرر' },
];

export interface DiscountLimitConfig {
  maxCashierLineDiscountPercent: number;
  maxCashierSaleDiscountPercent: number;
  maxCashierSaleDiscountAmountTND: number;
}

export function getDiscountLimitsFromConfig(
  storeConfig?: Partial<StoreConfig> | null
): DiscountLimitConfig {
  const linePct = Number(storeConfig?.maxCashierLineDiscountPercent);
  const salePct = Number(storeConfig?.maxCashierSaleDiscountPercent);
  const saleAmt = Number(storeConfig?.maxCashierSaleDiscountAmountTND);
  return {
    maxCashierLineDiscountPercent:
      Number.isFinite(linePct) && linePct >= 0 && linePct <= 100
        ? linePct
        : DEFAULT_DISCOUNT_LIMITS.maxCashierLineDiscountPercent,
    maxCashierSaleDiscountPercent:
      Number.isFinite(salePct) && salePct >= 0 && salePct <= 100
        ? salePct
        : DEFAULT_DISCOUNT_LIMITS.maxCashierSaleDiscountPercent,
    maxCashierSaleDiscountAmountTND:
      Number.isFinite(saleAmt) && saleAmt >= 0
        ? roundTND(saleAmt)
        : DEFAULT_DISCOUNT_LIMITS.maxCashierSaleDiscountAmountTND,
  };
}

export interface DiscountValidationInput {
  role: UserRole;
  scope: 'LINE' | 'SALE';
  discountType: 'PERCENT' | 'AMOUNT';
  value: number;
  baseAmountTTC: number;
  storeConfig?: Partial<StoreConfig> | null;
  reasonCode?: string;
  hasAuthorization?: boolean;
}

export interface DiscountValidationResult {
  valid: boolean;
  requiresAuthorization: boolean;
  discountAmountTND: number;
  effectivePercent: number;
  newTotalTTC: number;
  code?:
    | 'INVALID_DISCOUNT_VALUE'
    | 'PERCENT_OVER_100'
    | 'NEGATIVE_TOTAL_FORBIDDEN'
    | 'REASON_CODE_REQUIRED'
    | 'DISCOUNT_LIMIT_EXCEEDED';
  error?: string;
}

export function validateDiscountApplication(
  input: DiscountValidationInput
): DiscountValidationResult {
  const base = roundTND(Math.max(0, Number(input.baseAmountTTC || 0)));
  const val = Number(input.value);
  if (!Number.isFinite(val) || val < 0) {
    return {
      valid: false,
      requiresAuthorization: false,
      discountAmountTND: 0,
      effectivePercent: 0,
      newTotalTTC: base,
      code: 'INVALID_DISCOUNT_VALUE',
      error: 'La valeur de la remise doit être un nombre positif ou nul.',
    };
  }

  if (input.discountType === 'PERCENT' && val > 100) {
    return {
      valid: false,
      requiresAuthorization: false,
      discountAmountTND: 0,
      effectivePercent: val,
      newTotalTTC: base,
      code: 'PERCENT_OVER_100',
      error: 'Le pourcentage de remise ne peut pas dépasser 100%.',
    };
  }

  const discountAmountTND =
    input.discountType === 'PERCENT' ? roundTND((base * val) / 100) : roundTND(val);

  if (discountAmountTND > base + 0.0005) {
    return {
      valid: false,
      requiresAuthorization: false,
      discountAmountTND,
      effectivePercent: base > 0 ? roundTND((discountAmountTND / base) * 100) : 100,
      newTotalTTC: roundTND(base - discountAmountTND),
      code: 'NEGATIVE_TOTAL_FORBIDDEN',
      error:
        'Une remise ne peut jamais rendre le total d une ligne ou de la vente inférieur à 0,000 TND.',
    };
  }

  const newTotalTTC = Math.max(0, roundTND(base - discountAmountTND));
  const effectivePercent =
    input.discountType === 'PERCENT'
      ? val
      : base > 0
      ? Number(((discountAmountTND / base) * 100).toFixed(4))
      : 0;

  if (val > 0 && input.reasonCode !== undefined && !String(input.reasonCode).trim()) {
    return {
      valid: false,
      requiresAuthorization: false,
      discountAmountTND,
      effectivePercent,
      newTotalTTC,
      code: 'REASON_CODE_REQUIRED',
      error: 'Un code motif de remise est obligatoire.',
    };
  }

  const limits = getDiscountLimitsFromConfig(input.storeConfig);
  const exceedsLimit =
    input.role === 'caissier' &&
    (input.scope === 'LINE'
      ? effectivePercent > limits.maxCashierLineDiscountPercent + 0.0001
      : effectivePercent > limits.maxCashierSaleDiscountPercent + 0.0001 ||
        discountAmountTND > limits.maxCashierSaleDiscountAmountTND + 0.0005);

  if (exceedsLimit && !input.hasAuthorization) {
    const limitDesc =
      input.scope === 'LINE'
        ? `${limits.maxCashierLineDiscountPercent}% par ligne`
        : `${limits.maxCashierSaleDiscountPercent}% ou ${limits.maxCashierSaleDiscountAmountTND.toFixed(3)} TND sur la vente`;
    return {
      valid: true,
      requiresAuthorization: true,
      discountAmountTND,
      effectivePercent,
      newTotalTTC,
      code: 'DISCOUNT_LIMIT_EXCEEDED',
      error: `Remise supérieure au plafond caissier (${limitDesc}). Autorisation ponctuelle PIN Administrateur requise.`,
    };
  }

  return {
    valid: true,
    requiresAuthorization: false,
    discountAmountTND,
    effectivePercent,
    newTotalTTC,
  };
}

export interface UserGovernanceValidationInput {
  actorId?: string | null;
  actorRole?: UserRole | string | null;
  targetUser?: User | null;
  action: 'create' | 'update' | 'delete';
  nextRole?: UserRole | string;
  nextActive?: boolean;
  allUsers: User[];
}

export interface UserGovernanceValidationResult {
  allowed: boolean;
  code?:
    | 'FORBIDDEN_USER_MANAGE'
    | 'INVALID_ROLE'
    | 'ADMIN_SELF_ROLE_CHANGE_FORBIDDEN'
    | 'ADMIN_SELF_DEACTIVATE_FORBIDDEN'
    | 'ADMIN_SELF_DELETE_FORBIDDEN'
    | 'LAST_ADMIN_PROTECTED';
  error?: string;
  activeAdminCountAfter: number;
  recommendTwoAdmins: boolean;
}

export function validateUserGovernanceAction(
  input: UserGovernanceValidationInput
): UserGovernanceValidationResult {
  if (input.actorRole && input.actorRole !== 'admin') {
    const activeAdminsNow = input.allUsers.filter((u) => u.active && u.role === 'admin').length;
    return {
      allowed: false,
      code: 'FORBIDDEN_USER_MANAGE',
      error: 'Seul un Administrateur peut gérer les comptes utilisateurs.',
      activeAdminCountAfter: activeAdminsNow,
      recommendTwoAdmins: activeAdminsNow < 2,
    };
  }

  if (input.nextRole !== undefined) {
    const roleCheck = validateRoleIsStrictTwoRole(input.nextRole);
    if (!roleCheck.valid) {
      const activeAdminsNow = input.allUsers.filter((u) => u.active && u.role === 'admin').length;
      return {
        allowed: false,
        code: 'INVALID_ROLE',
        error: roleCheck.error,
        activeAdminCountAfter: activeAdminsNow,
        recommendTwoAdmins: activeAdminsNow < 2,
      };
    }
  }

  const activeAdmins = input.allUsers.filter((u) => u.active && u.role === 'admin');
  const activeAdminsCount = activeAdmins.length;

  const targetIsCurrentlyActiveAdmin = Boolean(
    input.targetUser && input.targetUser.role === 'admin' && input.targetUser.active
  );

  let activeAdminCountAfter = activeAdminsCount;
  if (input.action === 'create') {
    const isNewActiveAdmin =
      (input.nextRole === 'admin') && (input.nextActive !== false);
    if (isNewActiveAdmin) {
      activeAdminCountAfter = activeAdminsCount + 1;
    }
  } else if (input.targetUser) {
    const willBeActiveAdmin =
      input.action !== 'delete' &&
      (input.nextRole ?? input.targetUser.role) === 'admin' &&
      (input.nextActive ?? input.targetUser.active) === true;

    if (targetIsCurrentlyActiveAdmin && !willBeActiveAdmin) {
      activeAdminCountAfter = activeAdminsCount - 1;
      if (activeAdminCountAfter < 1) {
        return {
          allowed: false,
          code: 'LAST_ADMIN_PROTECTED',
          error:
            'Sauvegarde critique : impossible de désactiver, rétrograder ou supprimer le DERNIER compte Administrateur actif. Créez un second Administrateur avant cette opération (recommandé : au moins 2 comptes Administrateur actifs).',
          activeAdminCountAfter: activeAdminsCount,
          recommendTwoAdmins: true,
        };
      }
    } else if (!targetIsCurrentlyActiveAdmin && willBeActiveAdmin) {
      activeAdminCountAfter = activeAdminsCount + 1;
    }
  }

  if (input.targetUser && input.actorId && input.actorId === input.targetUser.id) {
    if (input.action === 'delete') {
      return {
        allowed: false,
        code: 'ADMIN_SELF_DELETE_FORBIDDEN',
        error: 'Un administrateur ne peut pas supprimer son propre compte.',
        activeAdminCountAfter,
        recommendTwoAdmins: activeAdminCountAfter < 2,
      };
    }
    if (input.nextRole && input.nextRole !== input.targetUser.role) {
      return {
        allowed: false,
        code: 'ADMIN_SELF_ROLE_CHANGE_FORBIDDEN',
        error: 'Un administrateur ne peut pas modifier son propre rôle.',
        activeAdminCountAfter,
        recommendTwoAdmins: activeAdminCountAfter < 2,
      };
    }
    if (input.nextActive === false) {
      return {
        allowed: false,
        code: 'ADMIN_SELF_DEACTIVATE_FORBIDDEN',
        error: 'Un administrateur ne peut pas désactiver son propre compte.',
        activeAdminCountAfter,
        recommendTwoAdmins: activeAdminCountAfter < 2,
      };
    }
  }

  return {
    allowed: true,
    activeAdminCountAfter,
    recommendTwoAdmins: activeAdminCountAfter < 2,
  };
}

// ============================================================================
// SECTION 8 : BILLETS, MONNAIE ET CONCURRENCE
// ============================================================================
export { Money } from './Money';

/**
 * Formate un numéro de ticket ou de document séquentiel sans trou (Section 8.1)
 * Exemple : REGISTER-01-20261210-000123 / RET-REGISTER-01-20261210-000001 / CAN-REGISTER-01-20261210-000001
 */
export function formatSequentialTicketNumber(
  terminalCode: string,
  dateYmd: string,
  counterNumber: number,
  docType: 'SALE' | 'RETURN' | 'CANCEL' = 'SALE'
): string {
  const cleanCode = String(terminalCode || 'REGISTER-01').trim().toUpperCase();
  const cleanDate = String(dateYmd || '').replace(/[^0-9]/g, '').slice(0, 8);
  const formattedSeq = String(Math.max(1, counterNumber)).padStart(6, '0');

  if (docType === 'RETURN') {
    return `RET-${cleanCode}-${cleanDate}-${formattedSeq}`;
  }
  if (docType === 'CANCEL') {
    return `CAN-${cleanCode}-${cleanDate}-${formattedSeq}`;
  }
  return `${cleanCode}-${cleanDate}-${formattedSeq}`;
}

/**
 * Valide les transitions autorisées du statut d'une vente (Section 8.4) :
 * COMPLETED -> CANCELLED, COMPLETED -> PARTIALLY_RETURNED -> RETURNED.
 * Toute autre transition est strictement interdite.
 */
export function validateTransactionStatusTransition(
  currentStatus: string,
  nextStatus: string
): { valid: boolean; error?: string } {
  const curr = String(currentStatus || '').toLowerCase().trim();
  const next = String(nextStatus || '').toLowerCase().trim();

  if (curr === next) {
    return { valid: true };
  }

  if (curr === 'cancelled') {
    return {
      valid: false,
      error: 'Un ticket déjà annulé ne peut plus changer de statut (immuabilité).',
    };
  }

  if (curr === 'refunded') {
    return {
      valid: false,
      error: 'Un ticket totalement remboursé ne peut plus changer de statut.',
    };
  }

  if (curr === 'completed') {
    if (next === 'cancelled' || next === 'partially_refunded' || next === 'refunded') {
      return { valid: true };
    }
    return {
      valid: false,
      error: `Transition invalide depuis "completed" vers "${next}".`,
    };
  }

  if (curr === 'partially_refunded') {
    if (next === 'partially_refunded' || next === 'refunded') {
      return { valid: true };
    }
    return {
      valid: false,
      error: `Transition invalide depuis "partially_refunded" vers "${next}".`,
    };
  }

  return {
    valid: false,
    error: `Statut de départ inconnu ou transition invalide : ${curr} -> ${next}.`,
  };
}

/**
 * Vérifie que les quantités retournées ne dépassent pas les quantités vendues (Section 8.4)
 */
export function validateReturnLineQuantities(
  originalLines: Array<{ productId: string; quantity: number; returnedQuantity?: number }>,
  refundItems: Array<{ productId: string; quantity: number }>
): { valid: boolean; error?: string } {
  for (const item of refundItems) {
    const qtyToRefund = Number(item.quantity);
    if (!Number.isFinite(qtyToRefund) || qtyToRefund <= 0) {
      return {
        valid: false,
        error: `Quantité retournée invalide pour le produit ${item.productId}.`,
      };
    }

    const originalLine = originalLines.find((l) => l.productId === item.productId);
    if (!originalLine) {
      return {
        valid: false,
        error: `Produit ${item.productId} non présent sur le ticket d'origine.`,
      };
    }

    const alreadyReturned = Number(originalLine.returnedQuantity || 0);
    const maxAllowed = Number((originalLine.quantity - alreadyReturned).toFixed(3));

    if (qtyToRefund > maxAllowed + 1e-4) {
      return {
        valid: false,
        error: `Quantité retournée en excès pour ${item.productId} : demandée ${qtyToRefund}, disponible ${maxAllowed}.`,
      };
    }
  }

  return { valid: true };
}

