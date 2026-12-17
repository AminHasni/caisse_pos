import { CartItem, Discount, PaymentPart, UserRole } from '../types/pos';

export const FISCAL_STAMP_TND = 0.000; // Timbre fiscal désactivé (0.000 TND)
export const CASHIER_MAX_DISCOUNT_PERCENT = 10; // Plafond remise caissier sans code administrateur

/**
 * Formats an amount in TND (3 decimals: millimes) or other currency.
 */
export function formatCurrency(
  amount: number,
  currency: string = 'TND',
  locale: 'fr' | 'ar' | 'en' = 'fr'
): string {
  const decimals = currency === 'TND' ? 3 : 2;
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const formattedNumber = safeAmount.toFixed(decimals);

  if (locale === 'ar') {
    return `${formattedNumber} ${currency === 'TND' ? 'د.ت' : currency}`;
  }
  return `${formattedNumber} ${currency}`;
}

/**
 * Checks whether an action requires manager PIN authorization.
 */
export function requiresManagerApproval(
  role: UserRole,
  actionType: 'discount' | 'price_override' | 'refund' | 'void_cart' | 'cash_out',
  discountPercent: number = 0
): boolean {
  if (role === 'admin') {
    return false;
  }
  if (actionType === 'discount') {
    return discountPercent > CASHIER_MAX_DISCOUNT_PERCENT;
  }
  // Price override, refund, full cart void, or cash withdrawal require manager approval for cashiers
  return true;
}

export interface CartTotalsResult {
  subtotalHT: number;
  totalVAT: number;
  lineDiscountsTotal: number;
  globalDiscountAmount: number;
  totalDiscount: number;
  stampDuty: number;
  totalTTC: number;
  vatBreakdown: { [rate: number]: { ht: number; vat: number; ttc: number } };
}

/**
 * Pure calculation of cart totals, VAT breakdown by Tunisian rates (7%, 13%, 19%),
 * discounts, and optional Tunisian fiscal stamp (Timbre fiscal 0.100 TND).
 */
export function calculateCartTotals(
  cart: CartItem[],
  globalDiscount?: Discount,
  applyStampDuty: boolean = true
): CartTotalsResult {
  let rawSubtotalHT = 0;
  let rawTotalVAT = 0;
  let lineDiscountsTotal = 0;
  const vatMap: { [rate: number]: { ht: number; vat: number; ttc: number } } = {};

  for (const item of cart) {
    const lineTTC = item.appliedPriceTTC * item.quantity;
    const vatRateDecimal = item.vatRate / 100;
    const lineHT = lineTTC / (1 + vatRateDecimal);
    const lineVAT = lineTTC - lineHT;

    rawSubtotalHT += lineHT;
    rawTotalVAT += lineVAT;

    if (item.unitPriceTTC > item.appliedPriceTTC) {
      lineDiscountsTotal += (item.unitPriceTTC - item.appliedPriceTTC) * item.quantity;
    }

    if (!vatMap[item.vatRate]) {
      vatMap[item.vatRate] = { ht: 0, vat: 0, ttc: 0 };
    }
    vatMap[item.vatRate].ht += lineHT;
    vatMap[item.vatRate].vat += lineVAT;
    vatMap[item.vatRate].ttc += lineTTC;
  }

  const totalBeforeGlobal = rawSubtotalHT + rawTotalVAT;
  let globalDiscountAmount = 0;

  if (globalDiscount && globalDiscount.value > 0 && totalBeforeGlobal > 0) {
    if (globalDiscount.type === 'percent') {
      globalDiscountAmount = (totalBeforeGlobal * Math.min(100, globalDiscount.value)) / 100;
    } else {
      globalDiscountAmount = Math.min(globalDiscount.value, totalBeforeGlobal);
    }
  }

  const discountedItemsTTC = Math.max(0, totalBeforeGlobal - globalDiscountAmount);
  const ratio = totalBeforeGlobal > 0 ? discountedItemsTTC / totalBeforeGlobal : 1;

  // Adjust VAT breakdown proportionally if a global discount is applied
  const adjustedVatMap: { [rate: number]: { ht: number; vat: number; ttc: number } } = {};
  for (const [rateStr, vals] of Object.entries(vatMap)) {
    const rate = Number(rateStr);
    adjustedVatMap[rate] = {
      ht: Number((vals.ht * ratio).toFixed(3)),
      vat: Number((vals.vat * ratio).toFixed(3)),
      ttc: Number((vals.ttc * ratio).toFixed(3)),
    };
  }

  const finalSubtotalHT = Number((rawSubtotalHT * ratio).toFixed(3));
  const finalTotalVAT = Number((rawTotalVAT * ratio).toFixed(3));
  const stampDuty = cart.length > 0 && applyStampDuty ? FISCAL_STAMP_TND : 0;
  const finalTotalTTC = Number((discountedItemsTTC + stampDuty).toFixed(3));
  const totalDiscount = Number((lineDiscountsTotal + globalDiscountAmount).toFixed(3));

  return {
    subtotalHT: finalSubtotalHT,
    totalVAT: finalTotalVAT,
    lineDiscountsTotal: Number(lineDiscountsTotal.toFixed(3)),
    globalDiscountAmount: Number(globalDiscountAmount.toFixed(3)),
    totalDiscount,
    stampDuty,
    totalTTC: finalTotalTTC,
    vatBreakdown: adjustedVatMap,
  };
}

/**
 * Validates split or single payments and computes remaining balance and change given.
 */
export function calculatePaymentBalance(
  totalTTC: number,
  payments: PaymentPart[]
): {
  totalPaid: number;
  remainingDue: number;
  changeGiven: number;
  isComplete: boolean;
} {
  const totalPaid = Number(
    payments.reduce((sum, p) => sum + (Number.isFinite(p.amount) ? p.amount : 0), 0).toFixed(3)
  );
  const diff = Number((totalPaid - totalTTC).toFixed(3));
  const remainingDue = diff < 0 ? Math.abs(diff) : 0;
  const changeGiven = diff > 0 ? diff : 0;

  return {
    totalPaid,
    remainingDue,
    changeGiven,
    isComplete: totalPaid >= Number(totalTTC.toFixed(3)) - 0.0005,
  };
}

/**
 * Generates collision-free sequential ticket number per POS terminal (caisse).
 */
export function generateTicketNumber(posNumber: number, seqNumber: number, year: number = 2026): string {
  const posPrefix = `C${posNumber.toString().padStart(2, '0')}`;
  const seqStr = seqNumber.toString().padStart(6, '0');
  return `TKT-${year}-${posPrefix}-${seqStr}`;
}

/**
 * Generates an unalterable chained fiscal signature hash.
 */
export function generateFiscalSignature(
  ticketId: string,
  totalTTC: number,
  timestamp: string,
  previousHash: string
): string {
  const payload = `${ticketId}|${totalTTC.toFixed(3)}|${timestamp}|${previousHash}`;
  let h1 = 0xdeadbeef ^ payload.length;
  let h2 = 0x41c6ce57 ^ payload.length;
  for (let i = 0, ch; i < payload.length; i++) {
    ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `TN-FISC-${(hex1 + hex2).toUpperCase()}`;
}

/**
 * Validates whether a category can be safely deleted without leaving orphan products.
 * System category 'cat_all' can never be deleted.
 * If products are attached to the category, a valid reassignToCategoryId is required.
 */
export function canDeleteCategorySafely(
  categoryId: string,
  products: { id: string; categoryId: string }[],
  reassignToCategoryId?: string
): {
  allowed: boolean;
  affectedProductsCount: number;
  reason?: string;
} {
  if (!categoryId || categoryId === 'cat_all') {
    return {
      allowed: false,
      affectedProductsCount: 0,
      reason: 'La catégorie système « Tous » (cat_all) est verrouillée et ne peut pas être supprimée.',
    };
  }

  const affectedProductsCount = products.filter((p) => p.categoryId === categoryId).length;

  if (affectedProductsCount > 0) {
    if (
      !reassignToCategoryId ||
      reassignToCategoryId === 'cat_all' ||
      reassignToCategoryId === categoryId
    ) {
      return {
        allowed: false,
        affectedProductsCount,
        reason: `Intégrité référentielle : ${affectedProductsCount} produit(s) appartiennent à ce rayon. Veuillez sélectionner une catégorie de réaffectation valide avant la suppression.`,
      };
    }
  }

  return {
    allowed: true,
    affectedProductsCount,
  };
}

/**
 * Reorders categories up or down while keeping 'cat_all' locked at index 0.
 */
export function reorderCategoryList<T extends { id: string }>(
  categories: T[],
  categoryId: string,
  direction: 'up' | 'down'
): T[] {
  if (categoryId === 'cat_all') return categories;
  const index = categories.findIndex((c) => c.id === categoryId);
  if (index <= 0) return categories;

  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  // Index 0 is reserved for 'cat_all'
  if (targetIndex < 1 || targetIndex >= categories.length) {
    return categories;
  }

  const next = [...categories];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}

/**
 * Authenticates a system operator using a mandatory 4-digit PIN code.
 * - Requires a 4-digit PIN string.
 * - Rejects inactive users (`active === false`).
 * - If `targetUserId` is specified, the PIN must match that specific user.
 * - Otherwise, matches any active user whose `pin` equals the input.
 */
export function authenticateOperatorWithPin<
  T extends { id: string; name: string; role: UserRole; pin: string; active: boolean }
>(
  users: T[],
  pinInput: string,
  targetUserId?: string | null
): {
  authenticated: boolean;
  user?: T;
  errorReason?: 'INVALID_FORMAT' | 'USER_NOT_FOUND' | 'USER_INACTIVE' | 'WRONG_PIN';
} {
  const cleanPin = (pinInput || '').trim();
  if (!/^\d{4}$/.test(cleanPin)) {
    return { authenticated: false, errorReason: 'INVALID_FORMAT' };
  }

  if (targetUserId) {
    const targetUser = users.find((u) => u.id === targetUserId);
    if (!targetUser) {
      return { authenticated: false, errorReason: 'USER_NOT_FOUND' };
    }
    if (!targetUser.active) {
      return { authenticated: false, errorReason: 'USER_INACTIVE' };
    }
    if (targetUser.pin !== cleanPin) {
      return { authenticated: false, errorReason: 'WRONG_PIN' };
    }
    return { authenticated: true, user: targetUser };
  }

  const matchedUser = users.find((u) => u.active && u.pin === cleanPin);
  if (!matchedUser) {
    const inactiveMatch = users.find((u) => !u.active && u.pin === cleanPin);
    if (inactiveMatch) {
      return { authenticated: false, errorReason: 'USER_INACTIVE' };
    }
    return { authenticated: false, errorReason: 'WRONG_PIN' };
  }

  return { authenticated: true, user: matchedUser };
}

/**
 * EK-9 · Multi-Display Topology Evaluator (Electron `screen.getAllDisplays()`)
 * - Window 1 (Cashier POS): Always placed on primary display in full-screen kiosk mode.
 * - Window 2 (Customer Display): Placed ONLY on a distinct external display (`display.id !== primary.id`).
 * - Anti-collision rule (EK-9): Never open the Customer Display on the primary display over the Cashier window.
 * - Hotplug support: Automatically spawns/repositions on `display-added` and closes gracefully on `display-removed`.
 */
export interface PhysicalDisplaySpec {
  id: number;
  label: string;
  bounds: { x: number; y: number; width: number; height: number };
  isPrimary: boolean;
  touchSupport?: 'available' | 'unavailable';
}

export interface DualDisplayTopologyResult {
  cashierDisplay: PhysicalDisplaySpec;
  customerDisplay: PhysicalDisplaySpec | null;
  customerWindowActive: boolean;
  collisionPrevented: boolean;
  mode: 'DUAL_SCREEN_INDEPENDENT' | 'SINGLE_SCREEN_CASHIER_ONLY' | 'COLLISION_BLOCKED';
  statusMessageFr: string;
}

export function evaluateDualDisplayTopology(
  displays: PhysicalDisplaySpec[],
  requestedCustomerDisplayId?: number | null
): DualDisplayTopologyResult {
  const primary =
    displays.find((d) => d.isPrimary) ||
    displays[0] || {
      id: 1,
      label: 'Écran Tactile Principal Caisse (1920×1080)',
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      isPrimary: true,
      touchSupport: 'available',
    };

  // EK-9 Anti-collision check: if someone tries to force customer screen onto primary display ID
  if (
    requestedCustomerDisplayId !== undefined &&
    requestedCustomerDisplayId !== null &&
    requestedCustomerDisplayId === primary.id
  ) {
    return {
      cashierDisplay: primary,
      customerDisplay: null,
      customerWindowActive: false,
      collisionPrevented: true,
      mode: 'COLLISION_BLOCKED',
      statusMessageFr:
        'EK-9 ANTI-COLLISION : Ouverture de l’écran client bloquée sur l’écran principal pour ne jamais masquer la caisse.',
    };
  }

  const secondaryDisplays = displays.filter(
    (d) =>
      d.id !== primary.id &&
      (d.bounds.x !== primary.bounds.x || d.bounds.y !== primary.bounds.y)
  );

  if (secondaryDisplays.length === 0) {
    return {
      cashierDisplay: primary,
      customerDisplay: null,
      customerWindowActive: false,
      collisionPrevented: false,
      mode: 'SINGLE_SCREEN_CASHIER_ONLY',
      statusMessageFr:
        'EK-9 MONO-ÉCRAN : Aucun second écran physique détecté. La caisse fonctionne normalement sur l’écran principal.',
    };
  }

  const targetSecondary =
    (requestedCustomerDisplayId
      ? secondaryDisplays.find((d) => d.id === requestedCustomerDisplayId)
      : undefined) || secondaryDisplays[0];

  return {
    cashierDisplay: primary,
    customerDisplay: targetSecondary,
    customerWindowActive: true,
    collisionPrevented: false,
    mode: 'DUAL_SCREEN_INDEPENDENT',
    statusMessageFr: `EK-9 MULTI-ÉCRANS ACTIF : Caisse sur [${primary.label}] (${primary.bounds.width}×${primary.bounds.height}) · Écran Client indépendant sur [${targetSecondary.label}] (x=${targetSecondary.bounds.x}, ${targetSecondary.bounds.width}×${targetSecondary.bounds.height}).`,
  };
}

/**
 * EK-1 / EK-5 / EK-9 · Sanitizes POS state before sending over IPC / BroadcastChannel
 * to the independent Read-Only Customer Display.
 * - Strips all sensitive back-office fields (costPrice, supplierId, stockQuantity, cashier PINs).
 * - Masks customer last name and strips phone/email/credit balance for privacy at 1–2m distance (INPDP / RGPD).
 */
export interface SanitizedCustomerScreenPayload {
  seqId: number;
  updatedAt: string;
  storeName: string;
  storeNameAr?: string;
  posNumber: number;
  screenState: 'IDLE' | 'ACTIVE_SALE' | 'PAYMENT' | 'THANK_YOU';
  cart: {
    id: string;
    productId: string;
    productName: string;
    productNameAr?: string;
    quantity: number;
    unit: 'piece' | 'kg' | 'liter' | 'box' | 'pack' | 'meter';
    unitPriceTTC: number;
    appliedPriceTTC: number;
    lineTotalTTC: number;
    discountPercent?: number;
    vatRate: number;
    imageUrl?: string;
  }[];
  lastScannedItem: {
    name: string;
    nameAr?: string;
    unitPriceTTC: number;
    appliedPriceTTC: number;
    quantity: number;
    unit: string;
    lineTotalTTC: number;
    imageUrl?: string;
  } | null;
  totals: {
    subtotalHT: number;
    totalVAT: number;
    totalDiscount: number;
    stampDuty: number;
    totalTTC: number;
    totalItemsQty: number;
  };
  paymentStatus?: {
    inProgress: boolean;
    totalPaid: number;
    remainingDue: number;
    changeGiven: number;
    parts: { method: string; amount: number }[];
  };
  customerBadge: {
    maskedName: string;
    loyaltyPoints: number;
    pointsEarnedThisSale: number;
    tier: 'bronze' | 'argent' | 'or';
  } | null;
  lastCompletedTicket?: {
    ticketId: string;
    totalTTC: number;
    changeGiven: number;
    pointsEarned: number;
    timestamp: string;
  } | null;
}

export function buildSanitizedCustomerScreenPayload(input: {
  seqId: number;
  storeName: string;
  storeNameAr?: string;
  posNumber: number;
  cart: CartItem[];
  subtotalHT: number;
  totalVAT: number;
  totalDiscount: number;
  stampDuty: number;
  totalTTC: number;
  selectedCustomer?: {
    name: string;
    loyaltyPoints?: number;
    tier?: 'bronze' | 'argent' | 'or';
    phone?: string;
    email?: string;
    creditBalance?: number;
  } | null;
  paymentStatus?: {
    inProgress: boolean;
    totalPaid: number;
    remainingDue: number;
    changeGiven: number;
    parts: { method: string; amount: number }[];
  };
  lastCompletedTicket?: {
    id: string;
    totalTTC: number;
    changeGiven: number;
    loyaltyPointsEarned?: number;
    timestamp: string;
  } | null;
  forcedScreenState?: 'IDLE' | 'ACTIVE_SALE' | 'PAYMENT' | 'THANK_YOU' | null;
}): SanitizedCustomerScreenPayload {
  const sanitizedCart = input.cart.map((item) => ({
    id: item.id,
    productId: item.productId,
    productName: item.productName,
    productNameAr: item.productNameAr,
    quantity: item.quantity,
    unit: item.unit || 'piece',
    unitPriceTTC: Number(item.unitPriceTTC.toFixed(3)),
    appliedPriceTTC: Number(item.appliedPriceTTC.toFixed(3)),
    lineTotalTTC: Number((item.appliedPriceTTC * item.quantity).toFixed(3)),
    discountPercent: item.discountPercent,
    vatRate: item.vatRate,
    imageUrl: item.imageUrl,
  }));

  const lastLine = sanitizedCart.length > 0 ? sanitizedCart[sanitizedCart.length - 1] : null;
  const totalItemsQty = Number(
    sanitizedCart.reduce((acc, item) => acc + item.quantity, 0).toFixed(3)
  );

  let maskedCustomer: SanitizedCustomerScreenPayload['customerBadge'] = null;
  if (input.selectedCustomer && input.selectedCustomer.name) {
    const cleanName = input.selectedCustomer.name.split('(')[0].trim();
    const parts = cleanName.split(/\s+/);
    const firstName = parts[0] || 'Client';
    const lastInitial = parts[1] ? `${parts[1][0].toUpperCase()}.` : '';
    maskedCustomer = {
      maskedName: `${firstName} ${lastInitial}`.trim(),
      loyaltyPoints: input.selectedCustomer.loyaltyPoints ?? 0,
      pointsEarnedThisSale: Math.floor(input.totalTTC),
      tier: input.selectedCustomer.tier ?? 'bronze',
    };
  }

  let computedState: SanitizedCustomerScreenPayload['screenState'] = 'IDLE';
  if (input.forcedScreenState) {
    computedState = input.forcedScreenState;
  } else if (input.paymentStatus?.inProgress) {
    computedState = 'PAYMENT';
  } else if (sanitizedCart.length > 0) {
    computedState = 'ACTIVE_SALE';
  } else if (input.lastCompletedTicket) {
    computedState = 'THANK_YOU';
  }

  return {
    seqId: input.seqId,
    updatedAt: new Date().toISOString(),
    storeName: input.storeName,
    storeNameAr: input.storeNameAr,
    posNumber: input.posNumber,
    screenState: computedState,
    cart: sanitizedCart,
    lastScannedItem: lastLine
      ? {
          name: lastLine.productName,
          nameAr: lastLine.productNameAr,
          unitPriceTTC: lastLine.unitPriceTTC,
          appliedPriceTTC: lastLine.appliedPriceTTC,
          quantity: lastLine.quantity,
          unit: lastLine.unit || 'piece',
          lineTotalTTC: lastLine.lineTotalTTC,
          imageUrl: lastLine.imageUrl,
        }
      : null,
    totals: {
      subtotalHT: Number(input.subtotalHT.toFixed(3)),
      totalVAT: Number(input.totalVAT.toFixed(3)),
      totalDiscount: Number(input.totalDiscount.toFixed(3)),
      stampDuty: Number(input.stampDuty.toFixed(3)),
      totalTTC: Number(input.totalTTC.toFixed(3)),
      totalItemsQty,
    },
    paymentStatus: input.paymentStatus,
    customerBadge: maskedCustomer,
    lastCompletedTicket: input.lastCompletedTicket
      ? {
          ticketId: input.lastCompletedTicket.id,
          totalTTC: Number(input.lastCompletedTicket.totalTTC.toFixed(3)),
          changeGiven: Number(input.lastCompletedTicket.changeGiven.toFixed(3)),
          pointsEarned:
            input.lastCompletedTicket.loyaltyPointsEarned ??
            Math.floor(input.lastCompletedTicket.totalTTC),
          timestamp: input.lastCompletedTicket.timestamp,
        }
      : null,
  };
}


