import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Product,
  Transaction,
  StoreConfig,
  InventorySession,
  StockMovement,
  Supplier,
} from '../types/pos';
import {
  calculateCMPCostPrice,
  sortLotsByFEFO,
  validateSaleStock,
  executeSaleStockDecrement,
  validateAndProcessReturn,
  verifyStockIntegrityAudit,
  validateInventorySession,
  generateStockAlerts,
  resetProcessedSaleKeysForTests,
  validateCartItemAddition,
  detectPostSaleStockTransitions,
  validatePreReceptionRules,
  computePostReceptionState,
  validateAndComputeSupplierReturn,
  buildAutoPurchaseOrders,
} from './stockEngine';

const TEST_STORE_CONFIG: StoreConfig = {
  name: 'Arcada POS Test',
  siret: '1284901/A/M/000',
  vatNumber: '1284901AM000',
  address: 'Tunis',
  city: 'Tunis',
  postalCode: '1000',
  phone: '+216 71 000 000',
  email: 'test@arcada.tn',
  receiptHeader: 'Enseigne Test',
  receiptFooter: 'Merci',
  currencySymbol: 'TND',
  country: 'Tunisie',
  posNumber: 1,
  applyStampDuty: true,
  preset: 'alimentaire',
  negativeStockMode: 'BLOQUER',
  valuationMethod: 'CMP',
};

const BASE_PRODUCT: Product = {
  id: 'prod_1',
  barcode: '619123456001',
  name: "Huile d'Olive Vierge 500ml",
  categoryId: 'cat_1',
  priceHT: 10.0,
  vatRate: 7,
  priceTTC: 10.7,
  costPrice: 7.0,
  stockQuantity: 10,
  minStockAlert: 2,
  unit: 'piece',
  active: true,
  isStockTracked: true,
};

test('1. Vente simple : stock - quantité, un seul mouvement lié au ticket', () => {
  resetProcessedSaleKeysForTests();
  const products: Product[] = [{ ...BASE_PRODUCT, stockQuantity: 10 }];
  const cart = [
    {
      id: 'c1',
      productId: 'prod_1',
      productName: BASE_PRODUCT.name,
      barcode: BASE_PRODUCT.barcode,
      unitPriceTTC: 10.7,
      appliedPriceTTC: 10.7,
      quantity: 3,
      vatRate: 7,
    },
  ];

  const validation = validateSaleStock(cart, products, TEST_STORE_CONFIG, 'TKT-1001');
  assert.equal(validation.valid, true);
  assert.equal(validation.decompositions?.length, 1);
  assert.equal(validation.decompositions?.[0].qtyToDecrement, 3);

  const mockTx: Transaction = {
    id: 'TKT-1001',
    seqNumber: 1,
    posNumber: 1,
    timestamp: new Date().toISOString(),
    cashierId: 'usr_1',
    cashierName: 'Caissier 1',
    items: cart,
    subtotalHT: 30,
    totalVAT: 2.1,
    vatBreakdown: { 7: { ht: 30, vat: 2.1, ttc: 32.1 } },
    discountTotal: 0,
    stampDuty: 0.1,
    totalTTC: 32.2,
    payments: [{ method: 'cash', amount: 32.2 }],
    amountTendered: 40,
    changeGiven: 7.8,
    status: 'completed',
    nf525Hash: 'hash_1',
    previousHash: 'GENESIS',
  };

  const { updatedProducts, movements } = executeSaleStockDecrement(
    mockTx,
    products,
    validation.decompositions!
  );

  assert.equal(updatedProducts[0].stockQuantity, 7);
  assert.equal(movements.length, 1);
  assert.equal(movements[0].quantityChange, -3);
  assert.equal(movements[0].previousStock, 10);
  assert.equal(movements[0].newStock, 7);
  assert.equal(movements[0].type, 'VENTE');
  assert.equal(movements[0].sourceDocument, 'TKT-1001');
});

test('2. Deux caisses vendent le dernier article (BLOQUER vs AUTORISER)', () => {
  resetProcessedSaleKeysForTests();
  const products: Product[] = [{ ...BASE_PRODUCT, stockQuantity: 1 }];
  const cart = [
    {
      id: 'c1',
      productId: 'prod_1',
      productName: BASE_PRODUCT.name,
      barcode: BASE_PRODUCT.barcode,
      unitPriceTTC: 10.7,
      appliedPriceTTC: 10.7,
      quantity: 1,
      vatRate: 7,
    },
  ];

  // Mode BLOQUER: 1st cashier succeeds, 2nd cashier blocked
  const validationCaisse1 = validateSaleStock(cart, products, TEST_STORE_CONFIG, 'TKT-C1');
  assert.equal(validationCaisse1.valid, true);

  const mockTx1: Transaction = {
    id: 'TKT-C1',
    seqNumber: 1,
    posNumber: 1,
    timestamp: new Date().toISOString(),
    cashierId: 'usr_1',
    cashierName: 'Caissier 1',
    items: cart,
    subtotalHT: 10,
    totalVAT: 0.7,
    vatBreakdown: {},
    discountTotal: 0,
    stampDuty: 0.1,
    totalTTC: 10.8,
    payments: [{ method: 'cash', amount: 10.8 }],
    amountTendered: 10.8,
    changeGiven: 0,
    status: 'completed',
    nf525Hash: 'h1',
    previousHash: 'p1',
  };

  const { updatedProducts: productsAfterC1 } = executeSaleStockDecrement(
    mockTx1,
    products,
    validationCaisse1.decompositions!
  );

  assert.equal(productsAfterC1[0].stockQuantity, 0);

  // Caisse 2 attempts to sell last item now that stock is 0
  const validationCaisse2 = validateSaleStock(cart, productsAfterC1, TEST_STORE_CONFIG, 'TKT-C2');
  assert.equal(validationCaisse2.valid, false);
  assert.match(validationCaisse2.error || '', /Stock insuffisant/);

  // Mode AUTORISER: sale allowed with warning
  const allowConfig: StoreConfig = { ...TEST_STORE_CONFIG, negativeStockMode: 'AUTORISER' };
  const validationAllow = validateSaleStock(cart, productsAfterC1, allowConfig, 'TKT-C3');
  assert.equal(validationAllow.valid, true);
  assert.equal(validationAllow.warnings?.length, 1);
});

test('3. Idempotence : Même requête de validation envoyée deux fois', () => {
  resetProcessedSaleKeysForTests();
  const products: Product[] = [{ ...BASE_PRODUCT, stockQuantity: 10 }];
  const cart = [
    {
      id: 'c1',
      productId: 'prod_1',
      productName: BASE_PRODUCT.name,
      barcode: BASE_PRODUCT.barcode,
      unitPriceTTC: 10.7,
      appliedPriceTTC: 10.7,
      quantity: 2,
      vatRate: 7,
    },
  ];

  const idempotencyKey = 'IDEMPOTENT_KEY_123';
  const mockTx: Transaction = {
    id: 'TKT-999',
    seqNumber: 1,
    posNumber: 1,
    timestamp: new Date().toISOString(),
    cashierId: 'usr_1',
    cashierName: 'Caissier 1',
    items: cart,
    subtotalHT: 20,
    totalVAT: 1.4,
    vatBreakdown: {},
    discountTotal: 0,
    stampDuty: 0.1,
    totalTTC: 21.5,
    payments: [{ method: 'cash', amount: 21.5 }],
    amountTendered: 21.5,
    changeGiven: 0,
    status: 'completed',
    nf525Hash: 'h1',
    previousHash: 'p1',
  };

  const v1 = validateSaleStock(cart, products, TEST_STORE_CONFIG, idempotencyKey);
  const res1 = executeSaleStockDecrement(mockTx, products, v1.decompositions!, idempotencyKey);
  assert.equal(res1.updatedProducts[0].stockQuantity, 8);
  assert.equal(res1.movements.length, 1);

  // Replay request with same key
  const v2 = validateSaleStock(cart, res1.updatedProducts, TEST_STORE_CONFIG, idempotencyKey);
  assert.equal(v2.valid, true);
  assert.equal(v2.idempotencyReplay, true);

  const res2 = executeSaleStockDecrement(
    mockTx,
    res1.updatedProducts,
    v1.decompositions!,
    idempotencyKey
  );
  assert.equal(res2.updatedProducts[0].stockQuantity, 8); // Stock unchanged!
  assert.equal(res2.movements.length, 0); // Zero duplicate movement created!
});

test('4. Vente d’un carton (Pack/Carton de 12)', () => {
  resetProcessedSaleKeysForTests();
  const packProduct: Product = {
    ...BASE_PRODUCT,
    id: 'prod_pack',
    name: 'Carton d’Eau Minérale 12x1.5L',
    unit: 'pack',
    packQuantity: 12,
    stockQuantity: 120, // 120 individual bottle units in stock
  };

  const cart = [
    {
      id: 'c1',
      productId: 'prod_pack',
      productName: packProduct.name,
      barcode: packProduct.barcode,
      unitPriceTTC: 15.0,
      appliedPriceTTC: 15.0,
      quantity: 2, // 2 cartons sold
      vatRate: 7,
    },
  ];

  const validation = validateSaleStock([cart[0]], [packProduct], TEST_STORE_CONFIG, 'TKT-PACK');
  assert.equal(validation.valid, true);
  assert.equal(validation.decompositions?.[0].qtyToDecrement, 24); // 2 cartons * 12 units = 24 units
});

test('5. Kit / Panier-Cadeau avec un composant en rupture', () => {
  resetProcessedSaleKeysForTests();
  const comp1: Product = { ...BASE_PRODUCT, id: 'comp_1', name: 'Miel 500g', stockQuantity: 10 };
  const comp2: Product = {
    ...BASE_PRODUCT,
    id: 'comp_2',
    name: 'Harissa Cap Bon',
    stockQuantity: 1,
  }; // Only 1 in stock

  const kitProduct: Product = {
    ...BASE_PRODUCT,
    id: 'kit_1',
    name: 'Coffret Terroir Tunisien',
    components: [
      { productId: 'comp_1', quantity: 1 },
      { productId: 'comp_2', quantity: 2 }, // Needs 2 of comp_2 per kit!
    ],
  };

  const cart = [
    {
      id: 'c1',
      productId: 'kit_1',
      productName: kitProduct.name,
      barcode: kitProduct.barcode,
      unitPriceTTC: 45.0,
      appliedPriceTTC: 45.0,
      quantity: 1, // 1 kit requested
      vatRate: 7,
    },
  ];

  const validation = validateSaleStock(
    cart,
    [kitProduct, comp1, comp2],
    TEST_STORE_CONFIG,
    'TKT-KIT'
  );
  assert.equal(validation.valid, false); // Blocked because comp2 only has 1 in stock, needs 2
  assert.match(validation.error || '', /Rupture sur le composant/);
});

test('6. Vente d’un lot périmé vs FEFO', () => {
  resetProcessedSaleKeysForTests();
  const today = new Date().toISOString().slice(0, 10);
  const expiredLotDate = '2025-01-01'; // Past date
  const validLotDate = '2027-12-31'; // Future date

  const expiredProduct: Product = {
    ...BASE_PRODUCT,
    id: 'prod_lots',
    lots: [
      { lotNumber: 'LOT-EXP-01', expiryDate: expiredLotDate, quantity: 5 },
      { lotNumber: 'LOT-OK-02', expiryDate: validLotDate, quantity: 10 },
    ],
  };

  const cart = [
    {
      id: 'c1',
      productId: 'prod_lots',
      productName: expiredProduct.name,
      barcode: expiredProduct.barcode,
      unitPriceTTC: 10.7,
      appliedPriceTTC: 10.7,
      quantity: 2,
      vatRate: 7,
    },
  ];

  const validation = validateSaleStock(
    cart,
    [expiredProduct],
    TEST_STORE_CONFIG,
    'TKT-EXP',
    today
  );
  assert.equal(validation.valid, false);
  assert.match(validation.error || '', /est expiré depuis/);

  // FEFO sorting order check
  const sorted = sortLotsByFEFO([
    { lotNumber: 'L2', expiryDate: '2027-06-01', quantity: 5 },
    { lotNumber: 'L1', expiryDate: '2026-12-01', quantity: 5 },
  ]);
  assert.equal(sorted[0].lotNumber, 'L1');
});

test('7. Retour client avec vs sans remise en stock & contrôle de quantité max', () => {
  resetProcessedSaleKeysForTests();
  const products: Product[] = [{ ...BASE_PRODUCT, stockQuantity: 10 }];
  const mockTx: Transaction = {
    id: 'TKT-ORIG-01',
    seqNumber: 1,
    posNumber: 1,
    timestamp: new Date().toISOString(),
    cashierId: 'usr_1',
    cashierName: 'Caissier 1',
    items: [
      {
        id: 'c1',
        productId: 'prod_1',
        productName: BASE_PRODUCT.name,
        barcode: BASE_PRODUCT.barcode,
        unitPriceTTC: 10.7,
        appliedPriceTTC: 10.7,
        quantity: 5, // Sold 5 originally
        vatRate: 7,
      },
    ],
    subtotalHT: 50,
    totalVAT: 3.5,
    vatBreakdown: {},
    discountTotal: 0,
    stampDuty: 0.1,
    totalTTC: 53.6,
    payments: [{ method: 'cash', amount: 53.6 }],
    amountTendered: 60,
    changeGiven: 6.4,
    status: 'completed',
    nf525Hash: 'h1',
    previousHash: 'p1',
  };

  // Attempt to return 6 (> 5 sold) -> Blocked (RG-4.21)
  const invalidReturn = validateAndProcessReturn(
    mockTx,
    'prod_1',
    6,
    true,
    0,
    products,
    'usr_1',
    'Caissier'
  );
  assert.equal(invalidReturn.valid, false);
  assert.match(invalidReturn.error || '', /dépasse la quantité vendable/);

  // Valid return of 2 with restock
  const restockReturn = validateAndProcessReturn(
    mockTx,
    'prod_1',
    2,
    true,
    0,
    products,
    'usr_1',
    'Caissier'
  );
  assert.equal(restockReturn.valid, true);
  assert.equal(restockReturn.updatedProducts[0].stockQuantity, 12);
  assert.equal(restockReturn.movement?.type, 'RETOUR_CLIENT');

  // Valid return of 1 without restock (damaged/expired RG-4.23) -> stock stays 10
  const noRestockReturn = validateAndProcessReturn(
    mockTx,
    'prod_1',
    1,
    false,
    0,
    products,
    'usr_1',
    'Caissier'
  );
  assert.equal(noRestockReturn.valid, true);
  assert.equal(noRestockReturn.updatedProducts[0].stockQuantity, 10);
  assert.equal(noRestockReturn.movement?.type, 'CASSE');
});

test('8. Recalcul du CMP (Coût Moyen Pondéré) sur 3 réceptions', () => {
  // Existing: 10 units at 5.000 DT HT
  let stock = 10;
  let cmp = 5.0;

  // Reception 1: 10 units at 6.000 DT HT
  // CMP = (10*5 + 10*6) / 20 = 110/20 = 5.500 DT
  cmp = calculateCMPCostPrice(stock, cmp, 10, 6.0);
  stock += 10;
  assert.equal(cmp, 5.5);

  // Reception 2: 20 units at 7.000 DT HT
  // CMP = (20*5.5 + 20*7.0) / 40 = (110 + 140) / 40 = 250 / 40 = 6.250 DT
  cmp = calculateCMPCostPrice(stock, cmp, 20, 7.0);
  stock += 20;
  assert.equal(cmp, 6.25);

  // Reception 3: 10 units at 4.000 DT HT
  // CMP = (40*6.25 + 10*4.0) / 50 = (250 + 40) / 50 = 290 / 50 = 5.800 DT
  cmp = calculateCMPCostPrice(stock, cmp, 10, 4.0);
  assert.equal(cmp, 5.8);
});

test('9. Inventaire avec ventes pendant le comptage & validation des écarts', () => {
  const products: Product[] = [{ ...BASE_PRODUCT, id: 'prod_inv', stockQuantity: 50 }];

  const session: InventorySession = {
    id: 'INV-2026-001',
    openedAt: new Date().toISOString(),
    status: 'draft',
    openedBy: 'usr_1',
    openedByName: 'Admin',
    frozenSnapshot: { prod_inv: 50 }, // Frozen theoretical = 50
    counted: { prod_inv: 42 }, // Counted = 42
    salesDuring: { prod_inv: 5 }, // 5 sold while counting
    variances: {},
  };

  // Adjusted theoretical = 50 - 5 = 45. Counted = 42. Variance = 42 - 45 = -3.
  const result = validateInventorySession(session, products, 'usr_1', 'Admin');
  assert.equal(result.updatedSession.status, 'validated');
  assert.equal(result.updatedProducts[0].stockQuantity, 47); // 50 + (-3) = 47
  assert.equal(result.movements.length, 1);
  assert.equal(result.movements[0].type, 'INVENTAIRE');
  assert.equal(result.movements[0].quantityChange, -3);
});

test('10. Audit d’intégrité : sum(mouvements) == stock affiché sur 10 000 mouvements aléatoires', () => {
  const numMovements = 10000;
  const initialStock = 500;
  let runningStock = initialStock;
  const movements: StockMovement[] = [];

  const types: StockMovement['type'][] = [
    'VENTE',
    'RECEPTION',
    'RETOUR_CLIENT',
    'AJUSTEMENT',
    'CASSE',
    'INVENTAIRE',
  ];

  for (let i = 0; i < numMovements; i++) {
    const type = types[i % types.length];
    let change = Math.floor(Math.random() * 10) + 1;
    if (type === 'VENTE' || type === 'CASSE') change = -change;

    const prev = runningStock;
    runningStock = Number((runningStock + change).toFixed(3));

    movements.push({
      id: `m_${i}`,
      productId: 'prod_benchmark',
      productName: 'Produit Benchmark 10k',
      quantityChange: change,
      previousStock: prev,
      newStock: runningStock,
      type,
      sourceDocument: `DOC_${i}`,
      timestamp: new Date().toISOString(),
      userId: 'usr_bench',
      userName: 'Benchmark Bot',
      posNumber: 1,
    });
  }

  const testProduct: Product = {
    ...BASE_PRODUCT,
    id: 'prod_benchmark',
    stockQuantity: runningStock,
  };

  const audit = verifyStockIntegrityAudit([testProduct], movements, {
    prod_benchmark: initialStock,
  });
  assert.equal(audit.isIntact, true);
  assert.equal(audit.discrepancies.length, 0);
});

test('11. Alertes de stock automatiques et suggestions de commande', () => {
  const pLow: Product = {
    ...BASE_PRODUCT,
    id: 'p_low',
    stockQuantity: 2,
    minStockAlert: 5,
    packQuantity: 12,
  };
  const pZero: Product = { ...BASE_PRODUCT, id: 'p_zero', stockQuantity: 0, minStockAlert: 5 };
  const pNeg: Product = { ...BASE_PRODUCT, id: 'p_neg', stockQuantity: -3, minStockAlert: 5 };

  const { alerts, reorderSuggestions } = generateStockAlerts([pLow, pZero, pNeg]);

  assert.equal(alerts.length, 3);
  assert.equal(alerts.some((a) => a.type === 'NEGATIVE_STOCK'), true);
  assert.equal(alerts.some((a) => a.type === 'OUT_OF_STOCK'), true);
  assert.equal(alerts.some((a) => a.type === 'LOW_STOCK'), true);

  // Suggestion check: target = minStockAlert * 3 = 15. Raw needed for pLow = 15 - 2 = 13.
  // Rounded to packQuantity (12) = 24 units.
  const sugg = reorderSuggestions.find((s) => s.productId === 'p_low');
  assert.ok(sugg);
  assert.equal(sugg?.suggestedOrderQty, 24);
});

test('12. Règles strictes AVANT LA VENTE : produit inactif, service non suivi, pack, kit et FEFO', () => {
  const inactiveProd: Product = { ...BASE_PRODUCT, id: 'p_inact', active: false, stockQuantity: 20 };
  const checkInactive = validateCartItemAddition({
    product: inactiveProd,
    requestedTotalQty: 1,
    allProducts: [inactiveProd],
    storeConfig: TEST_STORE_CONFIG,
  });
  assert.equal(checkInactive.allowed, false);
  assert.equal(checkInactive.code, 'PRODUCT_INACTIVE');

  // Service non suivi en stock : vendable même à stock 0
  const serviceProd: Product = {
    ...BASE_PRODUCT,
    id: 'p_srv',
    name: 'Livraison Express',
    isStockTracked: false,
    stockQuantity: 0,
  };
  const checkService = validateCartItemAddition({
    product: serviceProd,
    requestedTotalQty: 3,
    allProducts: [serviceProd],
    storeConfig: TEST_STORE_CONFIG,
  });
  assert.equal(checkService.allowed, true);
  assert.equal(checkService.neededUnits, 0);

  // Pack x6 avec stock 10 : 1 pack (6) autorisé, 2 packs (12) bloqué
  const packProd: Product = {
    ...BASE_PRODUCT,
    id: 'p_pack6',
    unit: 'pack',
    packQuantity: 6,
    stockQuantity: 10,
  };
  assert.equal(
    validateCartItemAddition({
      product: packProd,
      requestedTotalQty: 1,
      allProducts: [packProd],
      storeConfig: TEST_STORE_CONFIG,
    }).neededUnits,
    6
  );
  const packBlocked = validateCartItemAddition({
    product: packProd,
    requestedTotalQty: 2,
    allProducts: [packProd],
    storeConfig: TEST_STORE_CONFIG,
  });
  assert.equal(packBlocked.allowed, false);
  assert.equal(packBlocked.code, 'INSUFFICIENT_STOCK');

  // Kit avec composant en stock insuffisant
  const compA: Product = { ...BASE_PRODUCT, id: 'c_a', stockQuantity: 2 };
  const kitProd: Product = {
    ...BASE_PRODUCT,
    id: 'p_kit',
    components: [{ productId: 'c_a', quantity: 3 }],
  };
  const kitBlocked = validateCartItemAddition({
    product: kitProd,
    requestedTotalQty: 1,
    allProducts: [kitProd, compA],
    storeConfig: TEST_STORE_CONFIG,
  });
  assert.equal(kitBlocked.allowed, false);
  assert.equal(kitBlocked.code, 'INSUFFICIENT_STOCK');

  // Lot FEFO expiré bloqué + Mode AUTORISER émet un avertissement sans bloquer
  const expiredLotProd: Product = {
    ...BASE_PRODUCT,
    id: 'p_fefo_exp',
    stockQuantity: 5,
    lots: [{ lotNumber: 'L-OLD', expiryDate: '2025-01-01', quantity: 5 }],
  };
  const expCheck = validateCartItemAddition({
    product: expiredLotProd,
    requestedTotalQty: 1,
    allProducts: [expiredLotProd],
    storeConfig: TEST_STORE_CONFIG,
    currentDateIso: '2026-12-01T10:00:00Z',
  });
  assert.equal(expCheck.allowed, false);
  assert.equal(expCheck.code, 'EXPIRED_LOT');

  const allowNegConfig: StoreConfig = { ...TEST_STORE_CONFIG, negativeStockMode: 'AUTORISER' };
  const lowStdProd: Product = { ...BASE_PRODUCT, id: 'p_neg_ok', stockQuantity: 1 };
  const allowCheck = validateCartItemAddition({
    product: lowStdProd,
    requestedTotalQty: 3,
    allProducts: [lowStdProd],
    storeConfig: allowNegConfig,
  });
  assert.equal(allowCheck.allowed, true);
  assert.match(allowCheck.warning || '', /stock négatif/i);
});

test('13. Règles strictes APRÈS LA VENTE : traçabilité Avant -> Après et franchissements de seuils', () => {
  const before: Product[] = [
    { ...BASE_PRODUCT, id: 'p_low_cross', name: 'Lait 1L', stockQuantity: 4, minStockAlert: 2 },
    { ...BASE_PRODUCT, id: 'p_zero_cross', name: 'Pain', stockQuantity: 2, minStockAlert: 1 },
    { ...BASE_PRODUCT, id: 'p_neg_cross', name: 'Sucre', stockQuantity: 1, minStockAlert: 2 },
  ];
  const after: Product[] = [
    { ...before[0], stockQuantity: 2 }, // crossed LOW_STOCK (4 -> 2 <= 2)
    { ...before[1], stockQuantity: 0 }, // crossed OUT_OF_STOCK (2 -> 0)
    { ...before[2], stockQuantity: -1 }, // NEGATIVE_STOCK (1 -> -1)
  ];

  const post = detectPostSaleStockTransitions(before, after, [
    'p_low_cross',
    'p_zero_cross',
    'p_neg_cross',
  ]);
  assert.equal(post.transitions.length, 3);
  assert.match(post.auditStockSummary, /Lait 1L: 4 -> 2 piece/);
  assert.match(post.auditStockSummary, /Pain: 2 -> 0 piece/);
  assert.match(post.auditStockSummary, /Sucre: 1 -> -1 piece/);
  assert.equal(post.triggeredAlerts.length, 3);
  assert.ok(post.triggeredAlerts.some((a) => a.message.includes('SEUIL BAS')));
  assert.ok(post.triggeredAlerts.some((a) => a.message.includes('RUPTURE TOTALE')));
  assert.ok(post.triggeredAlerts.some((a) => a.message.includes('STOCK NÉGATIF')));
});

test('14. Règles strictes AVANT LA RÉCEPTION : anti-doublon BL, DLC expirée, quantité fractionnaire, service non suivi et alertes', () => {
  const supplier = { id: 'sup_1', name: 'Fournisseur Test', balanceDueTND: 100 };
  const existingMovements: StockMovement[] = [
    {
      id: 'm1',
      productId: BASE_PRODUCT.id,
      productName: BASE_PRODUCT.name,
      quantityChange: 10,
      previousStock: 0,
      newStock: 10,
      type: 'RECEPTION',
      sourceDocument: 'BL-2026-001',
      timestamp: '2026-11-30T10:00:00Z',
      userId: 'u1',
      userName: 'Admin',
      posNumber: 1,
    },
    {
      id: 'm2',
      productId: BASE_PRODUCT.id,
      productName: BASE_PRODUCT.name,
      quantityChange: 5,
      previousStock: 10,
      newStock: 15,
      type: 'restock' as unknown as StockMovement['type'],
      sourceDocument: 'BL-2026-002',
      timestamp: '2026-11-30T11:00:00Z',
      userId: 'u1',
      userName: 'Admin',
      posNumber: 1,
    },
  ];

  // Doublon BL sur type 'RECEPTION' ou 'restock'
  const dup1 = validatePreReceptionRules({
    product: BASE_PRODUCT,
    supplier,
    blNumber: 'bl-2026-001',
    quantity: 5,
    unitCostHT: 7,
    existingMovements,
    currentDateIso: '2026-12-01T10:00:00Z',
  });
  assert.equal(dup1.valid, false);
  assert.equal(dup1.code, 'DUPLICATE_RECEPTION');

  const dup2 = validatePreReceptionRules({
    product: BASE_PRODUCT,
    supplier,
    blNumber: 'BL-2026-002',
    quantity: 5,
    unitCostHT: 7,
    existingMovements,
    currentDateIso: '2026-12-01T10:00:00Z',
  });
  assert.equal(dup2.valid, false);
  assert.equal(dup2.code, 'DUPLICATE_RECEPTION');

  // DLC déjà expirée bloquée
  const expRec = validatePreReceptionRules({
    product: BASE_PRODUCT,
    supplier,
    blNumber: 'BL-NEW-01',
    quantity: 5,
    unitCostHT: 7,
    existingMovements,
    expiryDate: '2026-11-15',
    currentDateIso: '2026-12-01T10:00:00Z',
  });
  assert.equal(expRec.valid, false);
  assert.equal(expRec.code, 'EXPIRED_LOT_RECEPTION');

  // Quantité fractionnaire sur article 'piece' non pesé bloquée
  const fracRec = validatePreReceptionRules({
    product: BASE_PRODUCT,
    supplier,
    blNumber: 'BL-NEW-02',
    quantity: 2.5,
    unitCostHT: 7,
    existingMovements,
    currentDateIso: '2026-12-01T10:00:00Z',
  });
  assert.equal(fracRec.valid, false);
  assert.equal(fracRec.code, 'FRACTIONAL_PIECE_QTY');

  // Article non suivi en stock bloqué
  const untrackedRec = validatePreReceptionRules({
    product: { ...BASE_PRODUCT, isStockTracked: false },
    supplier,
    blNumber: 'BL-NEW-03',
    quantity: 2,
    unitCostHT: 7,
    existingMovements,
    currentDateIso: '2026-12-01T10:00:00Z',
  });
  assert.equal(untrackedRec.valid, false);
  assert.equal(untrackedRec.code, 'UNTRACKED_PRODUCT');

  // Réception valide avec DLC <= 7 jours et PA HT >= PV HT -> valid=true + 2 avertissements
  const warnRec = validatePreReceptionRules({
    product: BASE_PRODUCT,
    supplier,
    blNumber: 'BL-NEW-04',
    quantity: 10,
    unitCostHT: 10.5, // >= priceHT (10.0)
    existingMovements,
    expiryDate: '2026-12-05', // <= 7 days from 2026-12-01
    currentDateIso: '2026-12-01T10:00:00Z',
  });
  assert.equal(warnRec.valid, true);
  assert.equal(warnRec.warnings.length, 2);
});

test('15. Règles strictes APRÈS LA RÉCEPTION : Stock, CMP millimes, fusion FEFO et dette TTC fournisseur', () => {
  const prodWithLot: Product = {
    ...BASE_PRODUCT,
    stockQuantity: 10,
    costPrice: 7.0,
    cmpCostPrice: 7.0,
    vatRate: 19,
    lots: [{ lotNumber: 'LOT-LATE', expiryDate: '2027-06-01', quantity: 10 }],
  };
  const supplier = { id: 'sup_1', name: 'Sotubi', balanceDueTND: 50.0 };

  const post = computePostReceptionState({
    product: prodWithLot,
    supplier,
    blNumber: 'BL-2026-999',
    quantity: 10,
    unitCostHT: 9.0,
    addDebtToSupplier: true,
    lotNumber: 'LOT-EARLY',
    expiryDate: '2027-01-15',
    userId: 'usr_03',
    userName: 'Mehdi Gharbi',
    timestamp: '2026-12-01T12:00:00Z',
  });

  assert.equal(post.previousStock, 10);
  assert.equal(post.newStock, 20);
  assert.equal(post.previousCMP, 7);
  assert.equal(post.newCMP, 8); // (10*7 + 10*9)/20 = 8.000
  assert.equal(post.lineTotalHT, 90);
  assert.equal(post.lineTotalTTC, 107.1); // 90 * 1.19
  assert.equal(post.newSupplierDebt, 157.1); // 50 + 107.1
  assert.equal(post.updatedLots?.[0].lotNumber, 'LOT-EARLY'); // Trié FEFO en premier
  assert.equal(post.movement.type, 'RECEPTION');
  assert.equal(post.movement.sourceDocument, 'BL-2026-999');
  assert.match(post.auditSummary, /Avant: \[stock=10/);
  assert.match(post.auditSummary, /Après: \[stock=20/);
});

test('16. Règles strictes AVANT / APRÈS Retour Fournisseur : blocage excès et calcul avoir TTC', () => {
  const prod: Product = { ...BASE_PRODUCT, stockQuantity: 8, cmpCostPrice: 5.0, vatRate: 19 };
  const supplier = { id: 'sup_1', name: 'Grossiste Tunis', balanceDueTND: 200.0 };

  // Blocage si quantité > stock réel
  const tooMuch = validateAndComputeSupplierReturn({
    product: prod,
    supplier,
    quantity: 12,
    reason: 'Colis abîmé',
    userId: 'usr_03',
    userName: 'Mehdi Gharbi',
  });
  assert.equal(tooMuch.valid, false);
  assert.equal(tooMuch.code, 'INSUFFICIENT_STOCK');

  // Blocage si produit non suivi
  const untracked = validateAndComputeSupplierReturn({
    product: { ...prod, isStockTracked: false },
    supplier,
    quantity: 1,
    reason: 'Test',
    userId: 'usr_03',
    userName: 'Mehdi Gharbi',
  });
  assert.equal(untracked.valid, false);
  assert.equal(untracked.code, 'UNTRACKED_PRODUCT');

  // Retour valide de 3 unités -> avoir TTC = 3 * 5.0 * 1.19 = 17.850 TND
  const validRet = validateAndComputeSupplierReturn({
    product: prod,
    supplier,
    quantity: 3,
    reason: 'Fuite flacon',
    sourceBlNumber: 'BL-OLD-12',
    userId: 'usr_03',
    userName: 'Mehdi Gharbi',
  });
  assert.equal(validRet.valid, true);
  assert.equal(validRet.newStock, 5);
  assert.equal(validRet.creditTTC, 17.85);
  assert.equal(validRet.newSupplierDebt, 182.15);
  assert.equal(validRet.movement?.type, 'RETOUR_FOURNISSEUR');
  assert.match(validRet.auditSummary || '', /Avant: \[stock=8/);
  assert.match(validRet.auditSummary || '', /Après: \[stock=5/);
});

test('17. Création automatique des Bons de Commande dès qu’un produit atteint ou passe sous son seuil', () => {
  const suppliers: Supplier[] = [
    {
      id: 'sup_a',
      name: 'SOTUAC Quincaillerie',
      matriculeFiscal: '1111111/A/M/000',
      contactName: 'Ali',
      phone: '+216 71 100 100',
      email: 'ali@sotuac.tn',
      balanceDueTND: 0,
    },
    {
      id: 'sup_b',
      name: 'Peinture Carthage',
      matriculeFiscal: '2222222/B/M/000',
      contactName: 'Sami',
      phone: '+216 71 200 200',
      email: 'sami@carthage.tn',
      balanceDueTND: 0,
    },
  ];

  const pAbove: Product = {
    ...BASE_PRODUCT,
    id: 'p_above',
    name: 'Marteau 500g',
    supplierId: 'sup_a',
    stockQuantity: 10,
    minStockAlert: 5,
    costPrice: 12,
    cmpCostPrice: 12,
    vatRate: 19,
  };
  const pAtThreshold: Product = {
    ...BASE_PRODUCT,
    id: 'p_at',
    name: 'Vis Inox 6x40',
    supplierId: 'sup_a',
    stockQuantity: 4,
    minStockAlert: 4,
    packQuantity: 6,
    costPrice: 5,
    cmpCostPrice: 5,
    vatRate: 19,
  };
  const pOutSupplierB: Product = {
    ...BASE_PRODUCT,
    id: 'p_b',
    name: 'Vernis Satiné',
    supplierId: 'sup_b',
    stockQuantity: 0,
    minStockAlert: 0,
    costPrice: 20,
    cmpCostPrice: 20,
    vatRate: 19,
  };
  const pInactive: Product = {
    ...BASE_PRODUCT,
    id: 'p_inact',
    supplierId: 'sup_a',
    active: false,
    stockQuantity: 0,
    minStockAlert: 5,
  };
  const pUntracked: Product = {
    ...BASE_PRODUCT,
    id: 'p_srv',
    supplierId: 'sup_a',
    isStockTracked: false,
    stockQuantity: 0,
    minStockAlert: 5,
  };

  // pAbove est au-dessus du seuil -> exclu ; pAtThreshold & pOutSupplierB inclus ; inactif/non-suivi exclus
  const orders = buildAutoPurchaseOrders({
    products: [pAbove, pAtThreshold, pOutSupplierB, pInactive, pUntracked],
    suppliers,
  });

  assert.equal(orders.length, 2);
  const poA = orders.find((o) => o.supplierId === 'sup_a');
  const poB = orders.find((o) => o.supplierId === 'sup_b');
  assert.ok(poA);
  assert.ok(poB);
  assert.equal(poA?.isAutoGenerated, true);
  assert.equal(poA?.status, 'auto_draft');
  assert.equal(poA?.items.length, 1);
  assert.equal(poA?.items[0].productId, 'p_at');
  // targetStock = 4 * 3 = 12 -> rawNeeded = 12 - 4 = 8 -> arrondi au pack (6) = 12
  assert.equal(poA?.items[0].orderedQty, 12);
  assert.equal(poA?.totalHT, 60);
  assert.equal(poA?.totalTTC, 71.4);

  // Produit à stock 0 et seuil 0 reçoit quand même une quantité positive (5)
  assert.equal(poB?.items.length, 1);
  assert.equal(poB?.items[0].orderedQty, 5);

  const customizedThresholdOrder = buildAutoPurchaseOrders({
    products: [
      {
        ...pAbove,
        id: 'p_custom_threshold',
        stockQuantity: 4,
        minStockAlert: 2,
        alertThreshold: 5,
        targetStock: 9,
      },
    ],
    suppliers,
  });
  assert.equal(customizedThresholdOrder[0].items[0].minStockAlert, 5);
  assert.equal(customizedThresholdOrder[0].items[0].orderedQty, 5);

  // Simulation d'une vente faisant tomber pAbove au seuil (stock=5 <= 5) -> rejoint le BC de sup_a
  const ordersAfterSale = buildAutoPurchaseOrders({
    products: [{ ...pAbove, stockQuantity: 5 }, pAtThreshold],
    suppliers,
    existingOverrides: {
      p_at: { orderedQty: 18 },
    },
  });
  assert.equal(ordersAfterSale.length, 1);
  assert.equal(ordersAfterSale[0].items.length, 2);
  assert.equal(
    ordersAfterSale[0].items.find((i) => i.productId === 'p_at')?.orderedQty,
    18
  );

  // Simulation d'une réaffectation de fournisseur sur p_at vers sup_b
  const reassigned = buildAutoPurchaseOrders({
    products: [{ ...pAbove, stockQuantity: 5 }, pAtThreshold],
    suppliers,
    existingOverrides: {
      p_at: { supplierId: 'sup_b', orderedQty: 10 },
    },
  });
  assert.equal(reassigned.length, 2);
  assert.equal(reassigned.find((o) => o.supplierId === 'sup_b')?.items[0].productId, 'p_at');

  // Réapprovisionnement au-dessus du seuil -> suppression automatique du BC
  const restocked = buildAutoPurchaseOrders({
    products: [{ ...pAbove, stockQuantity: 20 }, { ...pAtThreshold, stockQuantity: 15 }],
    suppliers,
  });
  assert.equal(restocked.length, 0);
});
