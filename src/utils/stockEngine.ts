/**
 * Moteur de Stock RG-4 (Arcada POS Tunisie)
 * Implémentation stricte des règles RG-4.1 à RG-4.48
 */

import {
  Product,
  StockMovement,
  StockMovementType,
  CanonicalStockMovementType,
  StockThresholdState,
  PosNotificationType,
  InventoryCountRecord,
  CartItem,
  Transaction,
  InventorySession,
  InventoryItemVariance,
  SupplierReception,
  Supplier,
  PurchaseOrder,
  PurchaseOrderItem,
  StockAlert,
  StoreConfig,
  ProductLot,
} from '../types/pos';

export interface SaleValidationResult {
  valid: boolean;
  error?: string;
  idempotencyReplay?: boolean;
  warnings?: string[];
  decompositions?: Array<{
    productId: string;
    productName: string;
    qtyToDecrement: number;
    costPrice: number;
    lotNumber?: string;
  }>;
}

/**
 * Audit / Idempotency Registry to guarantee RG-4.8 (single processing)
 */
const processedSaleKeys = new Set<string>();

export function resetProcessedSaleKeysForTests(): void {
  processedSaleKeys.clear();
}

/**
 * RG-4.40: Recalcul du Coût Moyen Pondéré (CMP) lors d'une réception
 * CMP_new = (valeur_existante + valeur_recue) / (quantite_existante + quantite_recue)
 */
export function calculateCMPCostPrice(
  currentStock: number,
  currentCostHT: number,
  receivedQty: number,
  receivedCostHT: number
): number {
  const safeCurrentStock = Math.max(0, currentStock);
  const safeCurrentCost = Math.max(0, currentCostHT);
  const safeReceivedQty = Math.max(0, receivedQty);
  const safeReceivedCost = Math.max(0, receivedCostHT);

  const totalQty = safeCurrentStock + safeReceivedQty;
  if (totalQty <= 0) return safeReceivedCost;

  const totalValuation = safeCurrentStock * safeCurrentCost + safeReceivedQty * safeReceivedCost;
  return Number((totalValuation / totalQty).toFixed(3));
}

/**
 * RG-4.18: Suivi FEFO (First Expired First Out)
 * Trie les lots par date de péremption croissante
 */
export function sortLotsByFEFO(lots: ProductLot[]): ProductLot[] {
  return [...lots].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
}

/**
 * RG-4B / 4C / 4D: Validation avant décrémentation de vente
 */
export function validateSaleStock(
  cart: CartItem[],
  products: Product[],
  storeConfig: StoreConfig,
  idempotencyKey?: string,
  currentDateIso: string = new Date().toISOString()
): SaleValidationResult {
  // RG-4.8: Idempotence check
  if (idempotencyKey && processedSaleKeys.has(idempotencyKey)) {
    return {
      valid: true,
      idempotencyReplay: true,
      decompositions: [],
    };
  }

  const todayStr = currentDateIso.slice(0, 10);
  const warnings: string[] = [];
  const decompositions: Array<{
    productId: string;
    productName: string;
    qtyToDecrement: number;
    costPrice: number;
    lotNumber?: string;
  }> = [];

  const globalNegMode = storeConfig.negativeStockMode || 'BLOQUER';

  for (const item of cart) {
    const product = products.find((p) => p.id === item.productId);
    if (!product) {
      return {
        valid: false,
        error: `Article introuvable en base (ID: ${item.productId})`,
      };
    }

    // RG-4.19: Produit désactivé non vendable
    if (product.active === false) {
      return {
        valid: false,
        error: `L'article « ${product.name} » est désactivé et ne peut pas être vendu.`,
      };
    }

    // RG-4.10: Service / article libre non stocké
    if (product.isStockTracked === false) {
      continue;
    }

    const effectiveNegMode =
      product.allowNegativeStock === true
        ? 'AUTORISER'
        : product.allowNegativeStock === false
        ? 'BLOQUER'
        : product.negativeStockMode || globalNegMode;

    // RG-4.16: Produit composé (Kit / Panier-Cadeau)
    if (product.components && product.components.length > 0) {
      for (const comp of product.components) {
        const compProd = products.find((p) => p.id === comp.productId);
        if (!compProd) {
          return {
            valid: false,
            error: `Composant du kit « ${product.name} » introuvable (ID: ${comp.productId})`,
          };
        }
        if (compProd.active === false) {
          return {
            valid: false,
            error: `Le composant « ${compProd.name} » du kit « ${product.name} » est désactivé.`,
          };
        }

        const requiredQty = Number((item.quantity * comp.quantity).toFixed(3));
        if (compProd.stockQuantity < requiredQty && effectiveNegMode === 'BLOQUER') {
          return {
            valid: false,
            error: `Rupture sur le composant « ${compProd.name} » du kit « ${product.name} » (Stock dispo : ${compProd.stockQuantity} ${compProd.unit}, requis : ${requiredQty})`,
          };
        }

        if (compProd.stockQuantity < requiredQty) {
          warnings.push(
            `Avertissement stock négatif sur composant « ${compProd.name} » (${compProd.stockQuantity - requiredQty} ${compProd.unit})`
          );
        }

        decompositions.push({
          productId: compProd.id,
          productName: compProd.name,
          qtyToDecrement: requiredQty,
          costPrice: compProd.costPrice || compProd.priceHT * 0.7,
        });
      }
      continue;
    }

    // RG-4.15: Conditionnement (Pack / Carton)
    let neededUnits = item.quantity;
    if (product.packQuantity && product.packQuantity > 1) {
      neededUnits = Number((item.quantity * product.packQuantity).toFixed(3));
    }

    // RG-4.18: Contrôle FEFO & Lots périmés
    if (product.lots && product.lots.length > 0) {
      const sortedLots = sortLotsByFEFO(product.lots);
      let remainingToCover = neededUnits;

      for (const lot of sortedLots) {
        if (lot.expiryDate < todayStr && lot.quantity > 0) {
          return {
            valid: false,
            error: `Vente bloquée : le lot « ${lot.lotNumber} » de « ${product.name} » est expiré depuis le ${lot.expiryDate} (RG-4.18).`,
          };
        }
        if (remainingToCover <= 0) break;
        const takeFromLot = Math.min(lot.quantity, remainingToCover);
        remainingToCover -= takeFromLot;

        decompositions.push({
          productId: product.id,
          productName: product.name,
          qtyToDecrement: takeFromLot,
          costPrice: product.costPrice || product.priceHT * 0.7,
          lotNumber: lot.lotNumber,
        });
      }

      if (remainingToCover > 0) {
        if (effectiveNegMode === 'BLOQUER') {
          return {
            valid: false,
            error: `Stock insuffisant sur les lots de « ${product.name} » (Manque : ${remainingToCover} ${product.unit})`,
          };
        } else {
          decompositions.push({
            productId: product.id,
            productName: product.name,
            qtyToDecrement: remainingToCover,
            costPrice: product.costPrice || product.priceHT * 0.7,
          });
        }
      }

      continue;
    }

    // Standard Product Stock Check (RG-4C)
    if (product.stockQuantity < neededUnits) {
      if (effectiveNegMode === 'BLOQUER') {
        return {
          valid: false,
          error: `Stock insuffisant pour « ${product.name} » (Stock dispo : ${product.stockQuantity} ${product.unit}, demandé : ${neededUnits})`,
        };
      } else {
        warnings.push(
          `Stock négatif autorisé sur « ${product.name} » (Nouveau stock : ${(
            product.stockQuantity - neededUnits
          ).toFixed(3)} ${product.unit})`
        );
      }
    }

    decompositions.push({
      productId: product.id,
      productName: product.name,
      qtyToDecrement: neededUnits,
      costPrice: product.costPrice || product.priceHT * 0.7,
    });
  }

  return {
    valid: true,
    warnings,
    decompositions,
  };
}

/**
 * RG-4.5 / 4.6 / 4.7 / 4.8: Décrémentation atomique idempotente de vente
 */
export function executeSaleStockDecrement(
  transaction: Transaction,
  products: Product[],
  decompositions: Array<{
    productId: string;
    productName: string;
    qtyToDecrement: number;
    costPrice: number;
    lotNumber?: string;
  }>,
  idempotencyKey?: string,
  userId: string = 'usr_01',
  userName: string = 'Caissier',
  posNumber: number = 1
): { updatedProducts: Product[]; movements: StockMovement[] } {
  const effectiveKey = idempotencyKey || transaction.id;

  if (processedSaleKeys.has(effectiveKey)) {
    return { updatedProducts: products, movements: [] };
  }

  processedSaleKeys.add(effectiveKey);

  const updatedProducts = [...products];
  const movements: StockMovement[] = [];
  const timestamp = new Date().toISOString();

  decompositions.forEach((decomp, idx) => {
    const pIndex = updatedProducts.findIndex((p) => p.id === decomp.productId);
    if (pIndex < 0) return;

    const prod = updatedProducts[pIndex];
    const prevStock = prod.stockQuantity;
    const newStock = Number((prevStock - decomp.qtyToDecrement).toFixed(3));

    // Update lots if applicable
    let updatedLots = prod.lots;
    if (prod.lots && decomp.lotNumber) {
      updatedLots = prod.lots.map((l) =>
        l.lotNumber === decomp.lotNumber
          ? { ...l, quantity: Number((l.quantity - decomp.qtyToDecrement).toFixed(3)) }
          : l
      );
    }

    updatedProducts[pIndex] = {
      ...prod,
      stockQuantity: newStock,
      lots: updatedLots,
    };

    const mov: StockMovement = {
      id: `mov_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 5)}`,
      productId: prod.id,
      productName: prod.name,
      quantityChange: -decomp.qtyToDecrement,
      previousStock: prevStock,
      newStock,
      type: 'VENTE',
      sourceDocument: transaction.id,
      reason: `Vente ${transaction.id}${decomp.lotNumber ? ` (Lot: ${decomp.lotNumber})` : ''}`,
      timestamp,
      userId,
      userName,
      posNumber,
      costPrice: decomp.costPrice,
      lotNumber: decomp.lotNumber,
      idempotencyKey: effectiveKey,
    };

    movements.push(mov);
  });

  return { updatedProducts, movements };
}

/**
 * RG-4.20 / 4.21 / 4.22 / 4.23: Traitement des Retours Clients
 */
export function validateAndProcessReturn(
  sourceTransaction: Transaction,
  productId: string,
  returnedQty: number,
  restock: boolean,
  previousReturnedQtyForProduct: number,
  products: Product[],
  userId: string,
  userName: string,
  posNumber: number = 1
): { valid: boolean; error?: string; updatedProducts: Product[]; movement?: StockMovement } {
  const lineItem = sourceTransaction.items.find((i) => i.productId === productId);
  if (!lineItem) {
    return {
      valid: false,
      error: `Produit introuvable dans le ticket source ${sourceTransaction.id}`,
      updatedProducts: products,
    };
  }

  const maxReturnable = Number((lineItem.quantity - previousReturnedQtyForProduct).toFixed(3));
  if (returnedQty > maxReturnable) {
    return {
      valid: false,
      error: `RG-4.21: La quantité retournée (${returnedQty}) dépasse la quantité vendable restante (${maxReturnable})`,
      updatedProducts: products,
    };
  }

  const pIndex = products.findIndex((p) => p.id === productId);
  if (pIndex < 0) {
    return {
      valid: false,
      error: 'Produit introuvable au catalogue',
      updatedProducts: products,
    };
  }

  const prod = products[pIndex];
  const updatedProducts = [...products];
  const prevStock = prod.stockQuantity;
  const movementType: StockMovementType = restock ? 'RETOUR_CLIENT' : 'CASSE';
  const qtyChange = restock ? returnedQty : 0; // If not restocked, sellable stock is NOT incremented (RG-4.23)
  const newStock = Number((prevStock + qtyChange).toFixed(3));

  updatedProducts[pIndex] = {
    ...prod,
    stockQuantity: newStock,
  };

  const movement: StockMovement = {
    id: `mov_ret_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
    productId: prod.id,
    productName: prod.name,
    quantityChange: restock ? returnedQty : -returnedQty,
    previousStock: prevStock,
    newStock,
    type: movementType,
    sourceDocument: sourceTransaction.id,
    reason: `Retour ticket ${sourceTransaction.id} (${restock ? 'Remise en stock' : 'Rebut/Casse'})`,
    timestamp: new Date().toISOString(),
    userId,
    userName,
    posNumber,
    costPrice: prod.costPrice,
  };

  return {
    valid: true,
    updatedProducts,
    movement,
  };
}

/**
 * RG-4.4 / RG-4.48: Contrôle d'intégrité automatique du stock (Somme des mouvements = Stock affiché)
 */
export function verifyStockIntegrityAudit(
  products: Product[],
  movements: StockMovement[],
  initialStocks: { [productId: string]: number } = {}
): {
  isIntact: boolean;
  discrepancies: Array<{
    productId: string;
    productName: string;
    displayedStock: number;
    calculatedStock: number;
    diff: number;
  }>;
} {
  const discrepancies: Array<{
    productId: string;
    productName: string;
    displayedStock: number;
    calculatedStock: number;
    diff: number;
  }> = [];

  for (const prod of products) {
    if (prod.isStockTracked === false) continue;

    const baseStock = initialStocks[prod.id] !== undefined ? initialStocks[prod.id] : 0;
    const prodMovements = movements.filter((m) => m.productId === prod.id);
    const sumChanges = prodMovements.reduce((sum, m) => sum + m.quantityChange, 0);
    const calculatedStock = Number((baseStock + sumChanges).toFixed(3));
    const diff = Number((prod.stockQuantity - calculatedStock).toFixed(3));

    if (Math.abs(diff) > 0.0001) {
      discrepancies.push({
        productId: prod.id,
        productName: prod.name,
        displayedStock: prod.stockQuantity,
        calculatedStock,
        diff,
      });
    }
  }

  return {
    isIntact: discrepancies.length === 0,
    discrepancies,
  };
}

/**
 * RG-4.31 / RG-4.32 / RG-4.33: Clôture et validation d'une session d'inventaire
 */
export function validateInventorySession(
  session: InventorySession,
  products: Product[],
  userId: string,
  userName: string,
  posNumber: number = 1
): {
  updatedSession: InventorySession;
  updatedProducts: Product[];
  movements: StockMovement[];
} {
  const updatedProducts = [...products];
  const movements: StockMovement[] = [];
  const timestamp = new Date().toISOString();
  const calculatedVariances: { [productId: string]: InventoryItemVariance } = {};

  for (const prod of products) {
    if (prod.isStockTracked === false) continue;

    const theoretical = session.frozenSnapshot[prod.id] ?? prod.stockQuantity;
    const salesDuring = session.salesDuring[prod.id] ?? 0;
    const adjustedTheoretical = Number((theoretical - salesDuring).toFixed(3));

    if (session.counted[prod.id] === undefined) {
      // RG-4.33: Uncounted items stay NON_COMPTE and are NEVER zeroed automatically
      calculatedVariances[prod.id] = {
        productId: prod.id,
        productName: prod.name,
        theoreticalStock: theoretical,
        countedStock: adjustedTheoretical,
        salesDuringInventory: salesDuring,
        netVariance: 0,
        unitCostHT: prod.costPrice,
        status: 'NON_COMPTE',
      };
      continue;
    }

    const counted = session.counted[prod.id];
    const netVariance = Number((counted - adjustedTheoretical).toFixed(3));

    calculatedVariances[prod.id] = {
      productId: prod.id,
      productName: prod.name,
      theoreticalStock: theoretical,
      countedStock: counted,
      salesDuringInventory: salesDuring,
      netVariance,
      unitCostHT: prod.costPrice,
      status: 'COUNTED',
    };

    if (Math.abs(netVariance) > 0.0001) {
      const pIndex = updatedProducts.findIndex((p) => p.id === prod.id);
      if (pIndex >= 0) {
        const prevStock = updatedProducts[pIndex].stockQuantity;
        const newStock = Number((prevStock + netVariance).toFixed(3));
        updatedProducts[pIndex] = {
          ...updatedProducts[pIndex],
          stockQuantity: newStock,
        };

        movements.push({
          id: `mov_inv_${session.id}_${prod.id}`,
          productId: prod.id,
          productName: prod.name,
          quantityChange: netVariance,
          previousStock: prevStock,
          newStock,
          type: 'INVENTAIRE',
          sourceDocument: session.id,
          reason: `Ajustement inventaire ${session.id} (Écart : ${netVariance > 0 ? '+' : ''}${netVariance})`,
          timestamp,
          userId,
          userName,
          posNumber,
          costPrice: prod.costPrice,
        });
      }
    }
  }

  const updatedSession: InventorySession = {
    ...session,
    closedAt: timestamp,
    status: 'validated',
    variances: calculatedVariances,
  };

  return {
    updatedSession,
    updatedProducts,
    movements,
  };
}

/**
 * RG-4.35 / 4.36 / 4.37 / 4.38: Génération automatique des alertes de stock
 */
export function generateStockAlerts(
  products: Product[],
  currentDateIso: string = new Date().toISOString()
): {
  alerts: StockAlert[];
  reorderSuggestions: Array<{
    productId: string;
    productName: string;
    currentStock: number;
    targetStock: number;
    suggestedOrderQty: number;
    packQuantity: number;
  }>;
} {
  const alerts: StockAlert[] = [];
  const reorderSuggestions: Array<{
    productId: string;
    productName: string;
    currentStock: number;
    targetStock: number;
    suggestedOrderQty: number;
    packQuantity: number;
  }> = [];

  const todayStr = currentDateIso.slice(0, 10);
  const in7DaysStr = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10);

  for (const prod of products) {
    if (prod.active === false || prod.isStockTracked === false) continue;

    // RG-4.36: Alert Types
    if (prod.stockQuantity < 0) {
      alerts.push({
        id: `alt_neg_${prod.id}`,
        productId: prod.id,
        productName: prod.name,
        type: 'NEGATIVE_STOCK',
        message: `Stock négatif détecté sur « ${prod.name} » (${prod.stockQuantity} ${prod.unit}). Régularisation requise sous 7 jours (RG-4.12).`,
        severity: 'critical',
        timestamp: currentDateIso,
      });
    } else if (prod.stockQuantity === 0) {
      alerts.push({
        id: `alt_zero_${prod.id}`,
        productId: prod.id,
        productName: prod.name,
        type: 'OUT_OF_STOCK',
        message: `Rupture totale de stock sur « ${prod.name} » (0 ${prod.unit}).`,
        severity: 'critical',
        timestamp: currentDateIso,
      });
    } else if (prod.stockQuantity <= prod.minStockAlert) {
      alerts.push({
        id: `alt_low_${prod.id}`,
        productId: prod.id,
        productName: prod.name,
        type: 'LOW_STOCK',
        message: `Seuil minimum atteint sur « ${prod.name} » (${prod.stockQuantity} ${prod.unit} ≤ seuil ${prod.minStockAlert}).`,
        severity: 'warning',
        timestamp: currentDateIso,
      });
    }

    // Lot expiry alerts
    if (prod.lots) {
      for (const lot of prod.lots) {
        if (lot.expiryDate < todayStr && lot.quantity > 0) {
          alerts.push({
            id: `alt_exp_${prod.id}_${lot.lotNumber}`,
            productId: prod.id,
            productName: prod.name,
            type: 'EXPIRED_LOT',
            message: `Lot périmé « ${lot.lotNumber} » de « ${prod.name} » (${lot.quantity} ${prod.unit}, expiré le ${lot.expiryDate}). Vente bloquée !`,
            severity: 'critical',
            timestamp: currentDateIso,
          });
        } else if (lot.expiryDate <= in7DaysStr && lot.quantity > 0) {
          alerts.push({
            id: `alt_soon_${prod.id}_${lot.lotNumber}`,
            productId: prod.id,
            productName: prod.name,
            type: 'EXPIRING_SOON',
            message: `Lot proche de la péremption « ${lot.lotNumber} » de « ${prod.name} » (Expire le ${lot.expiryDate}).`,
            severity: 'warning',
            timestamp: currentDateIso,
          });
        }
      }
    }

    // RG-4.37: Suggestion de commande = max(0, target - current), arrondie au conditionnement
    const targetStock = prod.minStockAlert * 3;
    if (prod.stockQuantity <= prod.minStockAlert) {
      const rawNeeded = Math.max(0, targetStock - prod.stockQuantity);
      const packSize = prod.packQuantity && prod.packQuantity > 1 ? prod.packQuantity : 1;
      const suggestedOrderQty = Math.ceil(rawNeeded / packSize) * packSize;

      reorderSuggestions.push({
        productId: prod.id,
        productName: prod.name,
        currentStock: prod.stockQuantity,
        targetStock,
        suggestedOrderQty,
        packQuantity: packSize,
      });
    }
  }

  return { alerts, reorderSuggestions };
}

/**
 * Création et mise à jour automatique des Bons de Commande Fournisseurs :
 * Tout produit actif et suivi en stock tombant au seuil minimum (stockQuantity <= minStockAlert)
 * est automatiquement inclus dans le Bon de Commande de son fournisseur.
 */
export function buildAutoPurchaseOrders(params: {
  products: Product[];
  suppliers: Supplier[];
  existingOverrides?: Record<string, { supplierId?: string; orderedQty?: number }>;
  nowIso?: string;
}): PurchaseOrder[] {
  const { products, suppliers, existingOverrides = {}, nowIso = new Date().toISOString() } = params;
  const groups = new Map<string, { supplier?: Supplier; items: PurchaseOrderItem[] }>();

  for (const prod of products) {
    if (prod.active === false || prod.isStockTracked === false) continue;
    const minStockAlert = prod.alertThreshold ?? prod.minStockAlert ?? 5;
    if (prod.stockQuantity > minStockAlert) continue;

    const override = existingOverrides[prod.id];
    const packSize = prod.packQuantity && prod.packQuantity > 1 ? prod.packQuantity : 1;
    const targetStock =
      prod.targetStock && prod.targetStock > 0
        ? prod.targetStock
        : minStockAlert > 0
        ? minStockAlert * 3
        : Math.max(packSize, 5);
    const rawNeeded = Math.max(packSize, targetStock - prod.stockQuantity);
    const suggestedQty = Math.ceil(rawNeeded / packSize) * packSize;
    const orderedQty =
      override?.orderedQty && override.orderedQty > 0 ? override.orderedQty : suggestedQty;

    const preferredSupId = override?.supplierId || prod.supplierId || suppliers[0]?.id || 'sup_unassigned';
    const matchedSupplier =
      suppliers.find((s) => s.id === preferredSupId) || suppliers[0];
    const groupKey = matchedSupplier ? matchedSupplier.id : 'sup_unassigned';

    const unitCostHT = Number((prod.cmpCostPrice ?? prod.costPrice ?? 0).toFixed(3));
    const vatRate = Number(prod.vatRate ?? 19);
    const totalHT = Number((unitCostHT * orderedQty).toFixed(3));
    const totalTTC = Number((totalHT * (1 + vatRate / 100)).toFixed(3));

    const item: PurchaseOrderItem = {
      productId: prod.id,
      productName: prod.name,
      barcode: prod.barcode,
      unit: prod.unit,
      currentStock: prod.stockQuantity,
      minStockAlert,
      orderedQty,
      unitCostHT,
      vatRate,
      totalHT,
      totalTTC,
      autoIncluded: true,
    };

    const existingGroup = groups.get(groupKey);
    if (existingGroup) {
      existingGroup.items.push(item);
    } else {
      groups.set(groupKey, { supplier: matchedSupplier, items: [item] });
    }
  }

  const orders: PurchaseOrder[] = [];
  let seq = 1;
  for (const [supId, group] of groups.entries()) {
    const totalHT = Number(
      group.items.reduce((sum, it) => sum + it.totalHT, 0).toFixed(3)
    );
    const totalTTC = Number(
      group.items.reduce((sum, it) => sum + it.totalTTC, 0).toFixed(3)
    );
    orders.push({
      id: `po_auto_${supId}`,
      orderNumber: `BC-AUTO-${String(seq).padStart(2, '0')}`,
      supplierId: supId,
      supplierName: group.supplier?.name || 'Fournisseur à affecter',
      supplierMatricule: group.supplier?.matriculeFiscal,
      status: 'auto_draft',
      isAutoGenerated: true,
      createdAt: nowIso,
      updatedAt: nowIso,
      items: group.items,
      totalHT,
      totalTTC,
    });
    seq += 1;
  }

  return orders;
}

// ============================================================================
// RÈGLES STRICTES AVANT / APRÈS LA VENTE & AVANT / APRÈS LA RÉCEPTION
// ============================================================================

export interface CartItemStockCheckResult {
  allowed: boolean;
  code?:
    | 'PRODUCT_INACTIVE'
    | 'INVALID_QUANTITY'
    | 'EXPIRED_LOT'
    | 'INSUFFICIENT_STOCK'
    | 'KIT_COMPONENT_MISSING'
    | 'LOW_STOCK';
  error?: string;
  warning?: string;
  neededUnits: number;
  availableStock: number;
}

/**
 * Règles strictes AVANT LA VENTE (ajout panier, scan code-barres, modification quantité) :
 * - Bloque article désactivé (RG-4.19)
 * - Ignore les limites de stock sur les services / articles non stockés (RG-4.10)
 * - Applique le multiplicateur de conditionnement / pack (RG-4.15)
 * - Vérifie les composants d'un kit (RG-4.16)
 * - Bloque tout lot FEFO périmé avec stock > 0 (RG-4.18)
 * - Bloque dépassement de stock disponible selon politique produit/magasin (RG-06 / RG-4.11)
 */
export function validateCartItemAddition(params: {
  product: Product;
  requestedTotalQty: number;
  allProducts: Product[];
  storeConfig: StoreConfig;
  currentDateIso?: string;
}): CartItemStockCheckResult {
  const {
    product,
    requestedTotalQty,
    allProducts,
    storeConfig,
    currentDateIso = new Date().toISOString(),
  } = params;

  const todayStr = currentDateIso.slice(0, 10);

  if (product.active === false) {
    return {
      allowed: false,
      code: 'PRODUCT_INACTIVE',
      error: `Article désactivé : « ${product.name} » ne peut pas être vendu (RG-4.19).`,
      neededUnits: 0,
      availableStock: product.stockQuantity,
    };
  }

  if (!Number.isFinite(requestedTotalQty) || requestedTotalQty <= 0) {
    return {
      allowed: false,
      code: 'INVALID_QUANTITY',
      error: `Quantité invalide pour « ${product.name} » (doit être > 0).`,
      neededUnits: 0,
      availableStock: product.stockQuantity,
    };
  }

  // RG-4.10: Service ou article libre non suivi en stock
  if (product.isStockTracked === false) {
    return {
      allowed: true,
      neededUnits: 0,
      availableStock: Infinity,
    };
  }

  const effectiveNegMode =
    product.allowNegativeStock === true
      ? 'AUTORISER'
      : product.allowNegativeStock === false
      ? 'BLOQUER'
      : product.negativeStockMode && product.negativeStockMode !== 'DEFAULT'
      ? product.negativeStockMode
      : storeConfig.negativeStockMode || 'BLOQUER';

  // RG-4.16: Vérification des composants si Kit / Panier
  if (product.components && product.components.length > 0) {
    for (const comp of product.components) {
      const compProd = allProducts.find((p) => p.id === comp.productId);
      if (!compProd) {
        return {
          allowed: false,
          code: 'KIT_COMPONENT_MISSING',
          error: `Composant introuvable dans le kit « ${product.name} » (ID: ${comp.productId}).`,
          neededUnits: requestedTotalQty,
          availableStock: 0,
        };
      }
      if (compProd.active === false) {
        return {
          allowed: false,
          code: 'PRODUCT_INACTIVE',
          error: `Le composant « ${compProd.name} » du kit « ${product.name} » est désactivé.`,
          neededUnits: requestedTotalQty * comp.quantity,
          availableStock: compProd.stockQuantity,
        };
      }
      const requiredComp = Number((requestedTotalQty * comp.quantity).toFixed(3));
      if (compProd.isStockTracked !== false && compProd.stockQuantity < requiredComp - 0.0001) {
        if (effectiveNegMode === 'BLOQUER') {
          return {
            allowed: false,
            code: 'INSUFFICIENT_STOCK',
            error: `Stock insuffisant sur composant « ${compProd.name} » du kit « ${product.name} » (Dispo : ${compProd.stockQuantity} ${compProd.unit}, Requis : ${requiredComp}).`,
            neededUnits: requiredComp,
            availableStock: compProd.stockQuantity,
          };
        }
      }
    }
    return {
      allowed: true,
      neededUnits: requestedTotalQty,
      availableStock: product.stockQuantity,
    };
  }

  // RG-4.15: Multiplicateur Pack / Carton
  const packFactor = product.packQuantity && product.packQuantity > 1 ? product.packQuantity : 1;
  const neededUnits = Number((requestedTotalQty * packFactor).toFixed(3));

  // RG-4.18: Contrôle strict des lots FEFO périmés
  if (product.lots && product.lots.length > 0) {
    const expiredLot = sortLotsByFEFO(product.lots).find(
      (lot) => lot.expiryDate < todayStr && lot.quantity > 0
    );
    if (expiredLot) {
      return {
        allowed: false,
        code: 'EXPIRED_LOT',
        error: `Vente bloquée (FEFO) : le lot « ${expiredLot.lotNumber} » de « ${product.name} » est expiré depuis le ${expiredLot.expiryDate}.`,
        neededUnits,
        availableStock: product.stockQuantity,
      };
    }
  }

  // RG-06 / RG-4.11: Contrôle du stock disponible
  if (product.stockQuantity < neededUnits - 0.0001) {
    if (effectiveNegMode === 'BLOQUER') {
      const maxSellableCartQty =
        packFactor > 1
          ? Math.floor(Math.max(0, product.stockQuantity) / packFactor)
          : Math.max(0, product.stockQuantity);
      return {
        allowed: false,
        code: 'INSUFFICIENT_STOCK',
        error: `Stock insuffisant pour « ${product.name} » : disponible ${product.stockQuantity} ${product.unit} (max vendable : ${maxSellableCartQty}), demandé : ${neededUnits}.`,
        neededUnits,
        availableStock: product.stockQuantity,
      };
    }
    return {
      allowed: true,
      warning: `Attention : « ${product.name} » passera en stock négatif (${Number(
        (product.stockQuantity - neededUnits).toFixed(3)
      )} ${product.unit}).`,
      neededUnits,
      availableStock: product.stockQuantity,
    };
  }

  const alertTh = Math.max(0, Number(product.alertThreshold ?? product.minStockAlert ?? 5));
  const projectedRemaining = Number((product.stockQuantity - neededUnits).toFixed(3));
  if (projectedRemaining <= alertTh) {
    return {
      allowed: true,
      code: 'LOW_STOCK',
      warning: `Stock bas : « ${product.name} » (${projectedRemaining} ${product.unit} restant).`,
      neededUnits,
      availableStock: product.stockQuantity,
    };
  }

  return {
    allowed: true,
    neededUnits,
    availableStock: product.stockQuantity,
  };
}

export interface PostSaleStockTransition {
  productId: string;
  productName: string;
  unit: Product['unit'];
  previousStock: number;
  newStock: number;
  minStockAlert: number;
  crossedOutOfStock: boolean;
  crossedLowStock: boolean;
  isNegativeStock: boolean;
}

/**
 * Règles strictes APRÈS LA VENTE :
 * Analyse chaque article impacté pour journaliser l'état Avant -> Après et détecter
 * immédiatement les franchissements de seuil (stock bas, rupture, stock négatif).
 */
export function detectPostSaleStockTransitions(
  beforeProducts: Product[],
  afterProducts: Product[],
  impactedProductIds: string[]
): {
  transitions: PostSaleStockTransition[];
  auditStockSummary: string;
  triggeredAlerts: Array<{
    productId: string;
    productName: string;
    severity: 'warning' | 'critical';
    message: string;
  }>;
} {
  const uniqueIds = Array.from(new Set(impactedProductIds));
  const transitions: PostSaleStockTransition[] = [];
  const triggeredAlerts: Array<{
    productId: string;
    productName: string;
    severity: 'warning' | 'critical';
    message: string;
  }> = [];

  for (const pid of uniqueIds) {
    const before = beforeProducts.find((p) => p.id === pid);
    const after = afterProducts.find((p) => p.id === pid);
    if (!before || !after || after.isStockTracked === false) continue;

    const prevQty = Number(before.stockQuantity.toFixed(3));
    const nextQty = Number(after.stockQuantity.toFixed(3));
    if (Math.abs(prevQty - nextQty) < 0.0001) continue;

    const minAlert = Number(after.minStockAlert || 0);
    const crossedOutOfStock = prevQty > 0 && nextQty <= 0;
    const crossedLowStock = prevQty > minAlert && nextQty > 0 && nextQty <= minAlert;
    const isNegativeStock = nextQty < 0;

    transitions.push({
      productId: pid,
      productName: after.name,
      unit: after.unit,
      previousStock: prevQty,
      newStock: nextQty,
      minStockAlert: minAlert,
      crossedOutOfStock,
      crossedLowStock,
      isNegativeStock,
    });

    if (isNegativeStock) {
      triggeredAlerts.push({
        productId: pid,
        productName: after.name,
        severity: 'critical',
        message: `ALERTE POST-VENTE [STOCK NÉGATIF] : « ${after.name} » (${prevQty} -> ${nextQty} ${after.unit}). Régularisation BL/Inventaire exigée.`,
      });
    } else if (crossedOutOfStock) {
      triggeredAlerts.push({
        productId: pid,
        productName: after.name,
        severity: 'critical',
        message: `ALERTE POST-VENTE [RUPTURE TOTALE] : « ${after.name} » (${prevQty} -> ${nextQty} ${after.unit}). Réapprovisionnement requis.`,
      });
    } else if (crossedLowStock) {
      triggeredAlerts.push({
        productId: pid,
        productName: after.name,
        severity: 'warning',
        message: `ALERTE POST-VENTE [SEUIL BAS] : « ${after.name} » (${prevQty} -> ${nextQty} ${after.unit}, seuil ≤ ${minAlert}).`,
      });
    }
  }

  const auditStockSummary = transitions
    .map((t) => `${t.productName}: ${t.previousStock} -> ${t.newStock} ${t.unit}`)
    .join(', ');

  return {
    transitions,
    auditStockSummary,
    triggeredAlerts,
  };
}

export interface PreReceptionValidationResult {
  valid: boolean;
  code?:
    | 'MISSING_PRODUCT'
    | 'PRODUCT_INACTIVE'
    | 'UNTRACKED_PRODUCT'
    | 'MISSING_SUPPLIER'
    | 'INVALID_BL'
    | 'DUPLICATE_RECEPTION'
    | 'INVALID_QUANTITY'
    | 'FRACTIONAL_PIECE_QTY'
    | 'INVALID_COST'
    | 'EXPIRED_LOT_RECEPTION';
  error?: string;
  warnings: string[];
}

/**
 * Règles strictes AVANT LA RÉCEPTION (Contrôle Bon de Livraison RG-4.8 / RG-4.24 / RG-4.18) :
 * - Article existant, actif et suivi en stock
 * - Fournisseur identifié
 * - N° BL obligatoire (min 3 caractères) et unicité stricte BL + Produit (anti-doublon)
 * - Quantité > 0 (et strictement entière si unité 'piece' non pesée)
 * - Coût d'achat unitaire HT > 0 (avertissement si PA HT >= PV HT)
 * - Interdiction stricte d'entrer un lot déjà expiré (expiryDate < today)
 */
export function validatePreReceptionRules(params: {
  product?: Product;
  supplier?: { id: string; name: string; balanceDueTND?: number };
  blNumber: string;
  quantity: number;
  unitCostHT: number;
  existingMovements: StockMovement[];
  lotNumber?: string;
  expiryDate?: string;
  currentDateIso?: string;
}): PreReceptionValidationResult {
  const {
    product,
    supplier,
    blNumber,
    quantity,
    unitCostHT,
    existingMovements,
    expiryDate,
    currentDateIso = new Date().toISOString(),
  } = params;

  const warnings: string[] = [];
  const todayStr = currentDateIso.slice(0, 10);
  const in7DaysStr = new Date(new Date(todayStr + 'T00:00:00Z').getTime() + 7 * 86400 * 1000)
    .toISOString()
    .slice(0, 10);

  if (!product) {
    return {
      valid: false,
      code: 'MISSING_PRODUCT',
      error: 'Article introuvable : sélectionnez un produit valide du catalogue avant réception.',
      warnings,
    };
  }

  if (product.active === false) {
    return {
      valid: false,
      code: 'PRODUCT_INACTIVE',
      error: `Réception refusée : l'article « ${product.name} » est désactivé.`,
      warnings,
    };
  }

  if (product.isStockTracked === false) {
    return {
      valid: false,
      code: 'UNTRACKED_PRODUCT',
      error: `Réception impossible : « ${product.name} » est un service / article non suivi en stock.`,
      warnings,
    };
  }

  if (!supplier) {
    return {
      valid: false,
      code: 'MISSING_SUPPLIER',
      error: 'Fournisseur obligatoire : sélectionnez le fournisseur émetteur du BL.',
      warnings,
    };
  }

  const cleanBl = String(blNumber || '').trim();
  if (cleanBl.length < 3) {
    return {
      valid: false,
      code: 'INVALID_BL',
      error: 'Numéro de Bon de Livraison (BL) obligatoire (minimum 3 caractères).',
      warnings,
    };
  }

  const cleanBlUpper = cleanBl.toUpperCase();
  const duplicateMovement = existingMovements.find((mov) => {
    const movType = String(mov.type || '');
    const isReception = movType === 'RECEPTION' || movType === 'restock';
    const movDoc = String(mov.sourceDocument || '').trim().toUpperCase();
    return isReception && mov.productId === product.id && movDoc === cleanBlUpper;
  });

  if (duplicateMovement) {
    return {
      valid: false,
      code: 'DUPLICATE_RECEPTION',
      error: `Doublon bloqué (RG-4.8 / RG-4.24) : le BL « ${cleanBl} » a déjà été réceptionné pour « ${product.name} ». Utilisez un nouveau N° BL ou un ajustement/retour tracé.`,
      warnings,
    };
  }

  if (!Number.isFinite(quantity) || quantity <= 0) {
    return {
      valid: false,
      code: 'INVALID_QUANTITY',
      error: 'Quantité réceptionnée invalide : doit être strictement supérieure à 0.',
      warnings,
    };
  }

  if (
    product.unit === 'piece' &&
    !product.isWeighted &&
    Math.abs(quantity - Math.round(quantity)) > 0.0001
  ) {
    return {
      valid: false,
      code: 'FRACTIONAL_PIECE_QTY',
      error: `Quantité fractionnaire interdite (${quantity}) pour l'article unitaire « ${product.name} » (${product.unit}). Saisissez un nombre entier.`,
      warnings,
    };
  }

  if (!Number.isFinite(unitCostHT) || unitCostHT <= 0) {
    return {
      valid: false,
      code: 'INVALID_COST',
      error: "Prix d'achat unitaire HT invalide : doit être strictement supérieur à 0.000 TND.",
      warnings,
    };
  }

  if (expiryDate && expiryDate.trim()) {
    const cleanExpiry = expiryDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanExpiry)) {
      return {
        valid: false,
        code: 'EXPIRED_LOT_RECEPTION',
        error: `Format de date de péremption invalide (${cleanExpiry}) : format YYYY-MM-DD exigé.`,
        warnings,
      };
    }
    if (cleanExpiry < todayStr) {
      return {
        valid: false,
        code: 'EXPIRED_LOT_RECEPTION',
        error: `Réception bloquée (RG-4.18) : la DLC du lot (${cleanExpiry}) est déjà expirée par rapport à aujourd'hui (${todayStr}).`,
        warnings,
      };
    }
    if (cleanExpiry <= in7DaysStr) {
      warnings.push(
        `Alerte DLC courte : le lot expire dans ≤ 7 jours (${cleanExpiry}). Vérifiez la rotation rayon.`
      );
    }
  }

  if (product.priceHT > 0 && unitCostHT >= product.priceHT) {
    warnings.push(
      `Alerte Marge : Prix d'achat HT (${unitCostHT.toFixed(3)} TND) ≥ Prix de vente HT (${product.priceHT.toFixed(3)} TND).`
    );
  }

  return {
    valid: true,
    warnings,
  };
}

export interface PostReceptionComputation {
  previousStock: number;
  newStock: number;
  previousCMP: number;
  newCMP: number;
  lineTotalHT: number;
  lineTotalTTC: number;
  previousSupplierDebt: number;
  newSupplierDebt: number;
  updatedLots?: ProductLot[];
  movement: StockMovement;
  auditSummary: string;
}

/**
 * Règles strictes APRÈS LA RÉCEPTION :
 * - Incrémente le stock réel (previousStock -> newStock)
 * - Recalcule le CMP HT exact au millime près (RG-4.26 / RG-4.40)
 * - Met à jour ou fusionne les lots FEFO si N° lot + DLC fournis
 * - Calcule la nouvelle dette TTC fournisseur si achat à échéance
 * - Produit le mouvement RECEPTION et la trace Avant -> Après complète (RG-08)
 */
export function computePostReceptionState(params: {
  product: Product;
  supplier: { id: string; name: string; balanceDueTND?: number };
  blNumber: string;
  quantity: number;
  unitCostHT: number;
  addDebtToSupplier: boolean;
  lotNumber?: string;
  expiryDate?: string;
  userId: string;
  userName: string;
  posNumber?: number;
  timestamp?: string;
}): PostReceptionComputation {
  const {
    product,
    supplier,
    blNumber,
    quantity,
    unitCostHT,
    addDebtToSupplier,
    lotNumber,
    expiryDate,
    userId,
    userName,
    posNumber = 1,
    timestamp = new Date().toISOString(),
  } = params;

  const cleanBl = blNumber.trim();
  const previousStock = Number(product.stockQuantity.toFixed(3));
  const newStock = Number((previousStock + quantity).toFixed(3));
  const previousCMP = Number(
    (product.cmpCostPrice ?? product.costPrice ?? unitCostHT).toFixed(3)
  );
  const newCMP = calculateCMPCostPrice(previousStock, previousCMP, quantity, unitCostHT);

  const lineTotalHT = Number((quantity * unitCostHT).toFixed(3));
  const lineTotalTTC = Number((lineTotalHT * (1 + (product.vatRate || 0) / 100)).toFixed(3));
  const previousSupplierDebt = Number((supplier.balanceDueTND || 0).toFixed(3));
  const newSupplierDebt = addDebtToSupplier
    ? Number((previousSupplierDebt + lineTotalTTC).toFixed(3))
    : previousSupplierDebt;

  let updatedLots = product.lots ? [...product.lots] : undefined;
  const cleanLot = lotNumber?.trim();
  const cleanExpiry = expiryDate?.trim();
  if (cleanLot && cleanExpiry) {
    const baseLots = updatedLots ? [...updatedLots] : [];
    const existingIdx = baseLots.findIndex(
      (l) => l.lotNumber === cleanLot && l.expiryDate === cleanExpiry
    );
    if (existingIdx >= 0) {
      baseLots[existingIdx] = {
        ...baseLots[existingIdx],
        quantity: Number((baseLots[existingIdx].quantity + quantity).toFixed(3)),
      };
    } else {
      baseLots.push({
        lotNumber: cleanLot,
        expiryDate: cleanExpiry,
        quantity: Number(quantity.toFixed(3)),
      });
    }
    updatedLots = sortLotsByFEFO(baseLots);
  }

  const movement: StockMovement = {
    id: `mov_rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    productId: product.id,
    productName: product.name,
    quantityChange: Number(quantity.toFixed(3)),
    previousStock,
    newStock,
    type: 'RECEPTION',
    sourceDocument: cleanBl,
    reason: `BL ${cleanBl} · ${supplier.name} · PA HT: ${unitCostHT.toFixed(
      3
    )} TND -> CMP: ${newCMP.toFixed(3)} TND${cleanLot ? ` · Lot: ${cleanLot}` : ''}`,
    timestamp,
    userId,
    userName,
    posNumber,
    costPrice: unitCostHT,
    lotNumber: cleanLot,
  };

  const auditSummary = `Réception BL ${cleanBl} (${supplier.name}) · Article: ${
    product.name
  } · Avant: [stock=${previousStock} ${product.unit}, CMP=${previousCMP.toFixed(
    3
  )} TND, dette=${previousSupplierDebt.toFixed(3)} TND] -> Après: [stock=${newStock} ${
    product.unit
  }, CMP=${newCMP.toFixed(3)} TND, dette=${newSupplierDebt.toFixed(3)} TND] (+${quantity} × ${unitCostHT.toFixed(
    3
  )} TND HT)`;

  return {
    previousStock,
    newStock,
    previousCMP,
    newCMP,
    lineTotalHT,
    lineTotalTTC,
    previousSupplierDebt,
    newSupplierDebt,
    updatedLots,
    movement,
    auditSummary,
  };
}

export interface SupplierReturnValidationResult {
  valid: boolean;
  code?:
    | 'MISSING_PRODUCT'
    | 'UNTRACKED_PRODUCT'
    | 'MISSING_SUPPLIER'
    | 'INVALID_QUANTITY'
    | 'INSUFFICIENT_STOCK';
  error?: string;
  previousStock?: number;
  newStock?: number;
  creditTTC?: number;
  previousSupplierDebt?: number;
  newSupplierDebt?: number;
  movement?: StockMovement;
  auditSummary?: string;
}

/**
 * Règles strictes AVANT / APRÈS Retour Fournisseur (RETOUR_FOURNISSEUR)
 */
export function validateAndComputeSupplierReturn(params: {
  product?: Product;
  supplier?: { id: string; name: string; balanceDueTND?: number };
  quantity: number;
  reason: string;
  sourceBlNumber?: string;
  userId: string;
  userName: string;
  posNumber?: number;
  timestamp?: string;
}): SupplierReturnValidationResult {
  const {
    product,
    supplier,
    quantity,
    reason,
    sourceBlNumber,
    userId,
    userName,
    posNumber = 1,
    timestamp = new Date().toISOString(),
  } = params;

  if (!product) {
    return { valid: false, code: 'MISSING_PRODUCT', error: 'Article introuvable au catalogue.' };
  }
  if (product.isStockTracked === false) {
    return {
      valid: false,
      code: 'UNTRACKED_PRODUCT',
      error: `Impossible d'effectuer un retour stock sur l'article non suivi « ${product.name} ».`,
    };
  }
  if (!supplier) {
    return { valid: false, code: 'MISSING_SUPPLIER', error: 'Fournisseur introuvable.' };
  }
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return {
      valid: false,
      code: 'INVALID_QUANTITY',
      error: 'Quantité de retour invalide (doit être > 0).',
    };
  }

  const previousStock = Number(product.stockQuantity.toFixed(3));
  if (quantity > previousStock + 0.0001) {
    return {
      valid: false,
      code: 'INSUFFICIENT_STOCK',
      error: `Retour fournisseur refusé : le stock réel (${previousStock} ${product.unit}) est inférieur à la quantité demandée (${quantity}).`,
    };
  }

  const newStock = Math.max(0, Number((previousStock - quantity).toFixed(3)));
  const unitCost = product.cmpCostPrice ?? product.costPrice ?? 0;
  const creditTTC = Number((quantity * unitCost * (1 + (product.vatRate || 0) / 100)).toFixed(3));
  const previousSupplierDebt = Number((supplier.balanceDueTND || 0).toFixed(3));
  const newSupplierDebt = Math.max(0, Number((previousSupplierDebt - creditTTC).toFixed(3)));
  const cleanReason = String(reason || 'Retour marchandise non conforme').trim();
  const docRef = sourceBlNumber?.trim() || `RET-FOUR-${Date.now()}`;

  const movement: StockMovement = {
    id: `mov_retf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    productId: product.id,
    productName: product.name,
    quantityChange: -Number(quantity.toFixed(3)),
    previousStock,
    newStock,
    type: 'RETOUR_FOURNISSEUR',
    sourceDocument: docRef,
    reason: `Retour fournisseur ${supplier.name} : ${cleanReason} (-${quantity} ${product.unit})`,
    timestamp,
    userId,
    userName,
    posNumber,
    costPrice: unitCost,
  };

  const auditSummary = `Retour fournisseur (${supplier.name}) · Article: ${
    product.name
  } · Avant: [stock=${previousStock} ${product.unit}, dette=${previousSupplierDebt.toFixed(
    3
  )} TND] -> Après: [stock=${newStock} ${product.unit}, dette=${newSupplierDebt.toFixed(
    3
  )} TND] (Avoir TTC: -${creditTTC.toFixed(3)} TND · Motif: ${cleanReason})`;

  return {
    valid: true,
    previousStock,
    newStock,
    creditTTC,
    previousSupplierDebt,
    newSupplierDebt,
    movement,
    auditSummary,
  };
}

// ============================================================================
// SECTION 9 : STOCK (MOUVEMENTS, SEUILS, NOTIFICATIONS & COMPTAGE)
// ============================================================================

/**
 * Section 9.3 : Calcule l'état de stock normalisé pour un article donné :
 * - OK: stock > alert_threshold
 * - LOW: critical_threshold < stock <= alert_threshold
 * - CRITICAL: 0 < stock <= critical_threshold
 * - OUT_OF_STOCK: stock <= 0 (ou stock = 0)
 */
export function computeStockThresholdState(
  stockQuantity: number,
  alertThreshold: number = 5,
  criticalThreshold: number = 2
): StockThresholdState {
  const stock = Number(stockQuantity);
  const alert = Number(alertThreshold >= 0 ? alertThreshold : 5);
  const critical = Number(criticalThreshold >= 0 && criticalThreshold <= alert ? criticalThreshold : Math.min(2, alert));

  if (stock <= 0.0001) {
    return 'OUT_OF_STOCK';
  }
  if (stock <= critical) {
    return 'CRITICAL';
  }
  if (stock <= alert) {
    return 'LOW';
  }
  return 'OK';
}

/**
 * Section 9.3 : Quantité de réapprovisionnement suggérée :
 * target_stock - stock_actuel, arrondie au multiple du conditionnement si applicable.
 */
export function computeSuggestedRestockQuantity(
  currentStock: number,
  alertThreshold: number = 5,
  targetStock?: number,
  packQuantity?: number
): number {
  const resolvedTarget = targetStock && targetStock > 0 ? targetStock : Math.max(alertThreshold * 3, 10);
  const rawNeeded = Math.max(0, resolvedTarget - currentStock);
  if (rawNeeded <= 0) return 0;

  const packSize = packQuantity && packQuantity > 1 ? packQuantity : 1;
  return Number((Math.ceil(rawNeeded / packSize) * packSize).toFixed(3));
}

/**
 * Section 9.1 : Normalisation des types de mouvements vers l'ENUM canonique
 */
export function mapToCanonicalMovementType(
  type: StockMovementType | string
): CanonicalStockMovementType {
  const upper = String(type || '').trim().toUpperCase();
  switch (upper) {
    case 'SALE':
    case 'VENTE':
      return 'SALE';
    case 'CUSTOMER_RETURN':
    case 'RETOUR_CLIENT':
      return 'CUSTOMER_RETURN';
    case 'SALE_CANCELLATION':
    case 'ANNULATION_VENTE':
      return 'SALE_CANCELLATION';
    case 'RECEIPT':
    case 'RECEPTION':
      return 'RECEIPT';
    case 'DAMAGE_LOSS':
    case 'CASSE':
    case 'PEREMPTION':
    case 'VOL_PERTE':
      return 'DAMAGE_LOSS';
    case 'INVENTORY':
    case 'INVENTAIRE':
      return 'INVENTORY';
    case 'CORRECTION':
    case 'AJUSTEMENT':
    case 'STOCK_INITIAL':
    default:
      return 'CORRECTION';
  }
}

/**
 * Section 9.1 & 9.2 : Validation stricte avant enregistrement d'un mouvement de stock :
 * - Rôles et autorisations exigés
 * - stock_after = stock_before + quantity
 * - Raison obligatoire pour tout mouvement hors SALE
 * - Référence de bon de livraison obligatoire pour RECEIPT
 * - Blocage stock négatif par défaut
 * - Quantités entières (hors produits vendus au poids / mesure)
 */
export function validateStockMovementCreation(params: {
  type: StockMovementType | string;
  quantity: number;
  stockBefore: number;
  stockAfter: number;
  reason?: string;
  reference?: string;
  userRole: 'caissier' | 'admin' | string;
  hasAdminAuthorization?: boolean;
  allowNegativeStock?: boolean;
  unit?: Product['unit'];
  isWeighted?: boolean;
}): { valid: boolean; error?: string; normalizedType: CanonicalStockMovementType } {
  const normalizedType = mapToCanonicalMovementType(params.type);
  const qty = Number(params.quantity);
  const before = Number(params.stockBefore);
  const after = Number(params.stockAfter);
  const cleanReason = String(params.reason || '').trim();
  const cleanRef = String(params.reference || '').trim();
  const isAdmin = params.userRole === 'admin';

  // 1. Contrôle mathématique strict : stock_after = stock_before + quantity
  const expectedAfter = Number((before + qty).toFixed(3));
  if (Math.abs(after - expectedAfter) > 0.001) {
    return {
      valid: false,
      error: `Incohérence mathématique du mouvement : stock_after (${after}) ≠ stock_before (${before}) + quantity (${qty})`,
      normalizedType,
    };
  }

  // 2. Contrôle des rôles et autorisations (Section 9.1)
  if (normalizedType === 'SALE') {
    // Vente automatique par le caissier
    if (qty > 0) {
      return {
        valid: false,
        error: 'Un mouvement de vente (SALE) doit obligatoirement avoir une quantité sortante (négative).',
        normalizedType,
      };
    }
  } else {
    // Tout mouvement autre que SALE exige une raison non vide et une identité authentifiée
    if (!cleanReason) {
      return {
        valid: false,
        error: `Le motif (reason) est obligatoire pour tout mouvement de stock de type ${normalizedType}.`,
        normalizedType,
      };
    }

    if (normalizedType === 'CUSTOMER_RETURN' || normalizedType === 'SALE_CANCELLATION') {
      if (!isAdmin && !params.hasAdminAuthorization) {
        return {
          valid: false,
          error: `Le mouvement ${normalizedType} exige impérativement une autorisation Administrateur.`,
          normalizedType,
        };
      }
    } else {
      // RECEIPT, DAMAGE_LOSS, INVENTORY, CORRECTION : réservés aux Administrateurs
      if (!isAdmin) {
        return {
          valid: false,
          error: `Seul un Administrateur est habilité à enregistrer un mouvement de type ${normalizedType}.`,
          normalizedType,
        };
      }
    }

    if (normalizedType === 'RECEIPT' && !cleanRef) {
      return {
        valid: false,
        error: 'La référence du bon de livraison (reference) est obligatoire pour toute réception de stock.',
        normalizedType,
      };
    }
  }

  // 3. Interdiction du stock négatif par défaut (Section 9.2)
  if (!params.allowNegativeStock && after < -0.0001) {
    return {
      valid: false,
      error: `Stock négatif interdit (stock résultant : ${after}). Activez l'option produit ou effectuez une réception préalable.`,
      normalizedType,
    };
  }

  // 4. Quantités entières pour les pièces/packs, décimales autorisées pour pesée/mesure
  const isWeighedOrMeasured = params.isWeighted || params.unit === 'kg' || params.unit === 'liter' || params.unit === 'meter';
  if (!isWeighedOrMeasured && Math.round(qty) !== qty) {
    return {
      valid: false,
      error: `Quantité fractionnaire (${qty}) interdite pour un article compté à l'unité (${params.unit || 'piece'}).`,
      normalizedType,
    };
  }

  return { valid: true, normalizedType };
}

/**
 * Section 9.4 : Détecte les franchissements de seuils vers le bas (downward)
 * et vers le haut (upward) pour émettre ou clore des notifications :
 * - Évalué à l'intérieur de la transaction
 * - Une seule notification active par produit et par état
 * - Clôture automatique quand le stock remonte au-dessus du seuil
 * - Quand l'état s'aggrave (LOW -> CRITICAL -> OUT_OF_STOCK), l'ancienne est close et une nouvelle est créée
 */
export function computeStockStateTransition(
  stockBefore: number,
  stockAfter: number,
  alertThreshold: number = 5,
  criticalThreshold: number = 2
): {
  stateBefore: StockThresholdState;
  stateAfter: StockThresholdState;
  isDownwardCross: boolean;
  isUpwardRecovery: boolean;
  newNotificationType?: PosNotificationType;
  notificationLevel?: 'INFO' | 'WARNING' | 'CRITICAL';
  shouldCloseActiveNotification: boolean;
} {
  const stateBefore = computeStockThresholdState(stockBefore, alertThreshold, criticalThreshold);
  const stateAfter = computeStockThresholdState(stockAfter, alertThreshold, criticalThreshold);

  const severityRank: Record<StockThresholdState, number> = {
    OK: 0,
    LOW: 1,
    CRITICAL: 2,
    OUT_OF_STOCK: 3,
  };

  const rankBefore = severityRank[stateBefore];
  const rankAfter = severityRank[stateAfter];

  const isDownwardCross = rankAfter > rankBefore;
  const isUpwardRecovery = rankAfter < rankBefore;

  let newNotificationType: PosNotificationType | undefined;
  let notificationLevel: 'INFO' | 'WARNING' | 'CRITICAL' | undefined;

  if (isDownwardCross) {
    if (stateAfter === 'OUT_OF_STOCK') {
      newNotificationType = 'OUT_OF_STOCK';
      notificationLevel = 'CRITICAL';
    } else if (stateAfter === 'CRITICAL') {
      newNotificationType = 'CRITICAL_STOCK';
      notificationLevel = 'WARNING';
    } else if (stateAfter === 'LOW') {
      newNotificationType = 'LOW_STOCK';
      notificationLevel = 'WARNING';
    }
  }

  // Si le stock s'améliore (remonte vers le haut), ou si l'état s'aggrave (remplacé par une notification plus sévère),
  // l'ancienne notification active doit être close.
  const shouldCloseActiveNotification = isUpwardRecovery || isDownwardCross;

  return {
    stateBefore,
    stateAfter,
    isDownwardCross,
    isUpwardRecovery,
    newNotificationType,
    notificationLevel,
    shouldCloseActiveNotification,
  };
}

/**
 * Section 9.2 : Job d'intégrité du stock (nocturne & bouton Admin) :
 * Vérifie pour chaque produit : SUM(stock_movements.quantity) = products.stock_quantity.
 * Tout écart déclenche une notification STOCK_INTEGRITY et est tracé en audit.
 * Ne corrige JAMAIS automatiquement.
 */
export function verifyStockIntegritySum(
  products: Array<{
    id: string;
    name: string;
    stockQuantity: number;
    isStockTracked?: boolean;
    active?: boolean;
  }>,
  movements: Array<{
    productId: string;
    quantityChange?: number;
    quantity?: number;
  }>
): {
  intact: boolean;
  checkedProductsCount: number;
  discrepancies: Array<{
    productId: string;
    productName: string;
    currentStock: number;
    movementsSum: number;
    mismatch: number;
  }>;
} {
  const discrepancies: Array<{
    productId: string;
    productName: string;
    currentStock: number;
    movementsSum: number;
    mismatch: number;
  }> = [];

  const trackedProducts = products.filter((p) => p.isStockTracked !== false);

  for (const prod of trackedProducts) {
    const prodMovements = movements.filter((m) => m.productId === prod.id);
    const sumQty = Number(
      prodMovements
        .reduce((sum, m) => sum + Number(m.quantity ?? m.quantityChange ?? 0), 0)
        .toFixed(3)
    );
    const displayed = Number(prod.stockQuantity.toFixed(3));
    const mismatch = Number((displayed - sumQty).toFixed(3));

    if (Math.abs(mismatch) > 0.001) {
      discrepancies.push({
        productId: prod.id,
        productName: prod.name,
        currentStock: displayed,
        movementsSum: sumQty,
        mismatch,
      });
    }
  }

  return {
    intact: discrepancies.length === 0,
    checkedProductsCount: trackedProducts.length,
    discrepancies,
  };
}

/**
 * Section 9.2 : Création d'un mouvement de contre-passation (reversing movement)
 * pour corriger une erreur sans jamais modifier ni supprimer un mouvement existant.
 */
export function createReversingMovement(
  originalMovement: StockMovement,
  currentStock: number,
  reason: string,
  adminUserId: string,
  adminUserName: string,
  nowIso: string = new Date().toISOString()
): {
  movement: StockMovement;
  newStock: number;
} {
  const origQty = Number(originalMovement.quantity ?? originalMovement.quantityChange ?? 0);
  const reversingQty = -origQty;
  const before = Number(currentStock.toFixed(3));
  const after = Number((before + reversingQty).toFixed(3));
  const cleanReason = String(reason || 'Correction suite à erreur de saisie').trim();

  const movement: StockMovement = {
    id: `sm_rev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    productId: originalMovement.productId,
    productName: originalMovement.productName,
    quantityChange: reversingQty,
    quantity: reversingQty,
    previousStock: before,
    stockBefore: before,
    newStock: after,
    stockAfter: after,
    type: 'CORRECTION',
    sourceDocument: originalMovement.sourceDocument || originalMovement.id,
    reference: originalMovement.reference || originalMovement.id,
    reason: `Contre-passation du mouvement #${originalMovement.id} : ${cleanReason}`,
    timestamp: nowIso,
    createdAt: nowIso,
    userId: adminUserId,
    userName: adminUserName,
    authorizedBy: adminUserId,
    sessionId: originalMovement.sessionId,
    terminalId: originalMovement.terminalId,
  };

  return {
    movement,
    newStock: after,
  };
}

/**
 * Section 9.2 : Inventaire (comptage physique de stock) :
 * L'Admin saisit la quantité comptée. Le système calcule la différence
 * par rapport au stock courant, génère un mouvement INVENTORY pour l'écart,
 * et enregistre le comptage dans inventory_counts pour traçabilité.
 */
export function computeInventoryCountAdjustment(params: {
  product: Product;
  countedQuantity: number;
  reason: string;
  userId: string;
  userName: string;
  sessionId?: string | null;
  terminalId?: string | null;
  nowIso?: string;
}): {
  difference: number;
  newStock: number;
  movement: StockMovement;
  inventoryCount: InventoryCountRecord;
} {
  const nowIso = params.nowIso || new Date().toISOString();
  const counted = Number(params.countedQuantity.toFixed(3));
  const current = Number(params.product.stockQuantity.toFixed(3));
  const diff = Number((counted - current).toFixed(3));
  const cleanReason = String(params.reason || 'Comptage physique périodique').trim();

  const countId = `inv_cnt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const movId = `sm_inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const inventoryCount: InventoryCountRecord = {
    id: countId,
    productId: params.product.id,
    productName: params.product.name,
    countedQuantity: counted,
    theoreticalQuantity: current,
    difference: diff,
    userId: params.userId,
    userName: params.userName,
    sessionId: params.sessionId ?? null,
    reason: cleanReason,
    createdAt: nowIso,
  };

  const movement: StockMovement = {
    id: movId,
    productId: params.product.id,
    productName: params.product.name,
    quantityChange: diff,
    quantity: diff,
    previousStock: current,
    stockBefore: current,
    newStock: counted,
    stockAfter: counted,
    type: 'INVENTORY',
    sourceDocument: countId,
    reference: `COUNT-${countId.slice(-8).toUpperCase()}`,
    reason: `Inventaire physique : ${cleanReason} (Écart : ${diff >= 0 ? '+' : ''}${diff} ${params.product.unit})`,
    timestamp: nowIso,
    createdAt: nowIso,
    userId: params.userId,
    userName: params.userName,
    authorizedBy: params.userId,
    sessionId: params.sessionId ?? null,
    terminalId: params.terminalId ?? null,
  };

  return {
    difference: diff,
    newStock: counted,
    movement,
    inventoryCount,
  };
}

