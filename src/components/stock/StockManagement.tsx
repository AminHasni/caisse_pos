import React, { useState, useRef } from 'react';
import { usePOS } from '../../context/POSContext';
import { Product, StockMovement, StockMovementType } from '../../types/pos';
import {
  validatePreReceptionRules,
  computePostReceptionState,
  computeStockThresholdState,
  computeSuggestedRestockQuantity,
} from '../../utils/stockEngine';
import {
  Package,
  Plus,
  AlertTriangle,
  Search,
  Barcode,
  Layers,
  Edit,
  RefreshCw,
  X,
  Star,
  Upload,
  Download,
  CheckCircle2,
  Power,
  FileWarning,
  ScanLine,
  Copy,
  Truck,
  FolderKanban,
  ShieldCheck,
  RotateCcw,
  ClipboardCheck,
} from 'lucide-react';
import { CategoryManager } from './CategoryManager';

interface CsvRowAnalysis {
  lineNumber: number;
  raw: string;
  name: string;
  nameAr: string;
  barcode: string;
  categoryId: string;
  priceTTC: number;
  vatRate: number;
  unit: Product['unit'];
  stockQuantity: number;
  valid: boolean;
  errors: string[];
}

const DEFAULT_SAMPLE_CSV = `nom;nom_ar;code_barres;categorie;prix_ttc;tva;unite;stock
Disque Diamant 125mm Béton;قرص قطع الماس 125 مم;619123456088;cat_outillage;14.500;19;piece;45
Chevilles Nylon 8x40mm (Boîte 100);خابور تثبيت بلاستيك 8 مم;619123456089;cat_visserie;7.800;19;pack;60
Câble Souple H07V-K 2.5mm² (m);كابل كهربائي مرن بالمتر;619123456090;cat_electricite;2.950;15;meter;120
Tube PVC Évacuation Ø40;أنبوب صرف صحي PVC;619123456091;;12.400;19;piece;25
Mastic Silicone Sanitaire Blanc;سيليكون أبيض للسباكة;619123456092;cat_plomberie;-18.000;19;piece;15`;

const CLEAN_SAMPLE_CSV = `nom;nom_ar;code_barres;categorie;prix_ttc;tva;unite;stock
Disque Meuleuse Métal 115mm;قرص قص حديد 115 مم;619123456095;cat_outillage;4.500;19;piece;50
Tiges Filetées Acier M10 (m);قضيب ملولب فولاذ بالمتر;619123456096;cat_visserie;11.200;19;meter;35
Boulons & Écrous Inox M8 (kg);براغي وصواميل إينوكس بالميزان;619123456097;cat_visserie;28.500;19;kg;20
Diluant Cellulosique Pro (L);مخفف دهن احترافي باللتر;619123456098;cat_peinture;12.500;19;liter;40`;

export const StockManagement: React.FC = () => {
  const {
    locale,
    products,
    categories,
    suppliers,
    addProduct,
    updateProduct,
    toggleProductFavorite,
    adjustStock,
    validateSupplierReception,
    stockMovements,
    canonicalMovements,
    inventoryCounts,
    recordInventoryCount,
    reverseStockMovement,
    verifyStockIntegrity,
    refreshStockAuditData,
    currentUser,
    autoPurchaseOrders,
    setActiveView,
  } = usePOS();
  const isAr = locale === 'ar';
  const tr = (fr: string, ar: string) => (isAr ? ar : fr);

  const [activeSubTab, setActiveSubTab] = useState<
    'inventory' | 'reception' | 'movements' | 'counts'
  >('inventory');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [showInactive, setShowInactive] = useState(true);

  // S2: Direct Barcode / Quick Reception State (règles strictes pré/post réception)
  const scanFormRef = useRef<HTMLFormElement>(null);
  const [scanReceptionBarcode, setScanReceptionBarcode] = useState('');
  const [scanReceptionQty, setScanReceptionQty] = useState<string>('12');
  const [scanReceptionSlip, setScanReceptionSlip] = useState<string>('BL-2026-104');
  const [scanReceptionCostHT, setScanReceptionCostHT] = useState<string>('');
  const [scanReceptionLot, setScanReceptionLot] = useState<string>('');
  const [scanReceptionExpiry, setScanReceptionExpiry] = useState<string>('');
  const [scanReceptionAddDebt, setScanReceptionAddDebt] = useState<boolean>(true);
  const [isSubmittingScanReception, setIsSubmittingScanReception] = useState<boolean>(false);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>(
    suppliers[0]?.id || 'sup_01'
  );

  // S4: Movements Filter State
  const [movementFilterType, setMovementFilterType] = useState<string>('all');
  const [movementSearch, setMovementSearch] = useState<string>('');

  // Section 9 : Comptage physique, Intégrité & Contre-passation
  const [countProductId, setCountProductId] = useState<string>(products[0]?.id || '');
  const [countQuantity, setCountQuantity] = useState<string>('0');
  const [countReason, setCountReason] = useState<string>('Comptage physique périodique');
  const [isSubmittingCount, setIsSubmittingCount] = useState<boolean>(false);
  const [isCheckingIntegrity, setIsCheckingIntegrity] = useState<boolean>(false);
  const [integrityReport, setIntegrityReport] = useState<{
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
  } | null>(null);
  const [reversingMovement, setReversingMovement] = useState<StockMovement | null>(null);
  const [reverseReason, setReverseReason] = useState<string>('');
  const [isReversing, setIsReversing] = useState<boolean>(false);

  // Modals
  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [showCategoryManagerModal, setShowCategoryManagerModal] = useState(false);
  const [showAdjustStockModal, setShowAdjustStockModal] = useState(false);
  const [showCsvImportModal, setShowCsvImportModal] = useState(false);
  const [csvText, setCsvText] = useState(DEFAULT_SAMPLE_CSV);
  const [csvReport, setCsvReport] = useState<CsvRowAnalysis[] | null>(null);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [quickToast, setQuickToast] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const triggerToast = (message: string, type: 'success' | 'error' = 'success') => {
    setQuickToast({ type, message });
    setTimeout(() => setQuickToast(null), 3500);
  };

  const [newProd, setNewProd] = useState({
    name: '',
    nameAr: '',
    barcode: '',
    brand: '',
    categoryId: categories[1]?.id || 'cat_outillage',
    priceHT: 10,
    vatRate: 19,
    priceTTC: 11.9,
    costPrice: 6.5,
    stockQuantity: 20,
    minStockAlert: 5,
    alertThreshold: 5,
    criticalThreshold: 2,
    targetStock: 20,
    allowNegativeStock: false,
    unit: 'piece' as Product['unit'],
    isWeighted: false,
    isFavorite: false,
    lotNumber: 'LOT-2026-10',
    expiryDate: '2027-12-31',
    description: '',
  });

  const [adjustQty, setAdjustQty] = useState<number>(10);
  const [adjustType, setAdjustType] = useState<StockMovementType>('RECEPTION');
  const [adjustReason, setAdjustReason] = useState<string>(
    'Réception bon de livraison fournisseur'
  );

  const activeProducts = products.filter((p) => p.active !== false);
  const lowStockProducts = activeProducts.filter(
    (p) =>
      p.isStockTracked !== false &&
      p.stockQuantity <= (p.alertThreshold ?? p.minStockAlert ?? 5)
  );
  const outOfStockCount = lowStockProducts.filter((p) => p.stockQuantity <= 0.0001).length;

  const filteredProducts = products.filter((p) => {
    const matchActive = showInactive ? true : p.active !== false;
    const matchCat = selectedCategory === 'all' || p.categoryId === selectedCategory;
    const matchLow =
      !onlyLowStock ||
      (p.active !== false &&
        p.isStockTracked !== false &&
        p.stockQuantity <= (p.alertThreshold ?? p.minStockAlert ?? 5));
    const matchQuery =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.nameAr && p.nameAr.includes(searchQuery)) ||
      p.barcode.includes(searchQuery);
    return matchActive && matchCat && matchLow && matchQuery;
  });

  const displayedMovements = canonicalMovements.length > 0 ? canonicalMovements : stockMovements;

  const matchesMovementCategory = (movType: string, filter: string): boolean => {
    if (filter === 'all') return true;
    const t = String(movType || '');
    if (filter === 'restock')
      return t === 'RECEIPT' || t === 'RECEPTION' || t === 'restock' || t === 'TRANSFERT_ENTREE';
    if (filter === 'sale') return t === 'SALE' || t === 'VENTE' || t === 'sale';
    if (filter === 'adjustment')
      return (
        t === 'INVENTORY' ||
        t === 'CORRECTION' ||
        t === 'AJUSTEMENT' ||
        t === 'INVENTAIRE' ||
        t === 'adjustment'
      );
    if (filter === 'loss')
      return (
        t === 'DAMAGE_LOSS' ||
        t === 'CASSE' ||
        t === 'PEREMPTION' ||
        t === 'VOL_PERTE' ||
        t === 'loss'
      );
    if (filter === 'return')
      return (
        t === 'CUSTOMER_RETURN' ||
        t === 'SALE_CANCELLATION' ||
        t === 'RETOUR_CLIENT' ||
        t === 'RETOUR_FOURNISSEUR' ||
        t === 'return'
      );
    return t === filter;
  };

  const filteredMovements = displayedMovements.filter((mov) => {
    const matchType = matchesMovementCategory(mov.type, movementFilterType);
    const matchQuery =
      mov.productName.toLowerCase().includes(movementSearch.toLowerCase()) ||
      (mov.reason && mov.reason.toLowerCase().includes(movementSearch.toLowerCase())) ||
      (mov.reference && mov.reference.toLowerCase().includes(movementSearch.toLowerCase())) ||
      (mov.sourceDocument && mov.sourceDocument.toLowerCase().includes(movementSearch.toLowerCase())) ||
      mov.userName.toLowerCase().includes(movementSearch.toLowerCase());
    return matchType && matchQuery;
  });

  const handleQuickAdjust = (product: Product, delta: number) => {
    if (delta < 0 && currentUser?.role === 'caissier') {
      triggerToast(
        tr(
          'Accès refusé (Anti-Vol) : Seul l’Administrateur peut décrémenter le stock manuellement.',
          'مرفوض (حماية من السرقة) : المسؤول برك ينجم ينقص من الستوك يدوياً.'
        ),
        'error'
      );
      return;
    }
    if (delta < 0 && product.stockQuantity + delta < 0) {
      triggerToast(
        tr(
          `Action bloquée (RG-4.11) : Le stock de « ${product.name} » ne peut pas être négatif.`,
          `مرفوض (RG-4.11) : ستوك « ${product.name} » ما ينجمش يكون بالسالب.`
        ),
        'error'
      );
      return;
    }
    const type: StockMovementType = delta > 0 ? 'RECEPTION' : 'AJUSTEMENT';
    const reason = delta > 0 ? `Entrée rapide (+${delta})` : `Ajustement rapide (${delta})`;
    adjustStock(product.id, delta, type, reason);
    triggerToast(
      `${product.name} : ${delta > 0 ? '+' : ''}${delta} ${product.unit} (Nouveau stock : ${Number(
        (product.stockQuantity + delta).toFixed(3)
      )})`
    );
  };

  const prepareSuggestedReception = (product: Product, quantity: number) => {
    if (currentUser?.role !== 'admin') return;
    if (quantity <= 0) {
      triggerToast(tr('Quantité de réapprovisionnement invalide.', 'كمية التزوّد غير صالحة.'), 'error');
      return;
    }
    if (suppliers.length === 0) {
      triggerToast(tr('Ajoutez un fournisseur avant de préparer la réception.', 'أضف مزوّداً قبل تحضير الاستلام.'), 'error');
      return;
    }

    const preferredSupplier = suppliers.find((supplier) => supplier.id === product.supplierId);
    setSelectedSupplierId(preferredSupplier?.id || suppliers[0].id);
    setScanReceptionBarcode(product.barcode || product.name);
    setScanReceptionQty(String(quantity));
    setScanReceptionCostHT(product.costPrice.toFixed(3));
    setScanReceptionSlip(`BL-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`);
    setScanReceptionLot('');
    setScanReceptionExpiry('');
    setActiveSubTab('reception');
    window.setTimeout(() => {
      scanFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 0);
    triggerToast(
      tr(
        `Réception préparée : ${product.name} · ${quantity} ${product.unit}`,
        `تم تحضير استلام ${product.name} · ${quantity} ${product.unit}`
      )
    );
  };

  const openAutoPurchaseOrders = () => {
    setActiveView('suppliers');
    window.setTimeout(() => {
      window.dispatchEvent(new Event('open-auto-purchase-orders'));
    }, 0);
  };

  const cleanScanCode = scanReceptionBarcode.trim();
  const matchedScanProduct = cleanScanCode
    ? products.find(
        (p) =>
          p.barcode === cleanScanCode ||
          p.name.toLowerCase() === cleanScanCode.toLowerCase() ||
          (p.secondaryBarcodes && p.secondaryBarcodes.includes(cleanScanCode))
      )
    : undefined;
  const matchedScanSupplier = suppliers.find((s) => s.id === selectedSupplierId);
  const effectiveScanCostHT =
    scanReceptionCostHT.trim() !== ''
      ? parseFloat(scanReceptionCostHT)
      : matchedScanProduct?.costPrice || 0;
  const parsedScanQty = parseFloat(scanReceptionQty);

  const liveScanPreCheck = matchedScanProduct
    ? validatePreReceptionRules({
        product: matchedScanProduct,
        supplier: matchedScanSupplier,
        blNumber: scanReceptionSlip,
        quantity: Number.isFinite(parsedScanQty) ? parsedScanQty : 0,
        unitCostHT: Number.isFinite(effectiveScanCostHT) ? effectiveScanCostHT : 0,
        existingMovements: stockMovements.filter((m) => m.productId === matchedScanProduct.id),
        lotNumber: scanReceptionLot || undefined,
        expiryDate: scanReceptionExpiry || undefined,
      })
    : null;

  const liveScanPostPreview =
    liveScanPreCheck?.valid && matchedScanProduct && matchedScanSupplier
      ? computePostReceptionState({
          product: matchedScanProduct,
          supplier: matchedScanSupplier,
          blNumber: scanReceptionSlip,
          quantity: parsedScanQty,
          unitCostHT: effectiveScanCostHT,
          addDebtToSupplier: scanReceptionAddDebt,
          lotNumber: scanReceptionLot || undefined,
          expiryDate: scanReceptionExpiry || undefined,
          userId: currentUser?.id || 'usr_03',
          userName: currentUser?.name || 'Administrateur',
        })
      : null;

  // S2: Direct Barcode Scan Reception Handler (règles strictes pré/post réception)
  const handleScanReceptionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingScanReception) return;
    if (!cleanScanCode) {
      triggerToast('Veuillez scanner un code-barres ou saisir un article.', 'error');
      return;
    }
    if (!matchedScanProduct) {
      triggerToast(
        `Aucun article trouvé pour le code « ${cleanScanCode} ». Créez la fiche produit d'abord.`,
        'error'
      );
      return;
    }

    setIsSubmittingScanReception(true);
    try {
      const res = await validateSupplierReception({
        productId: matchedScanProduct.id,
        supplierId: selectedSupplierId,
        blNumber: scanReceptionSlip.trim(),
        quantity: Number.isFinite(parsedScanQty) ? parsedScanQty : 0,
        unitCostHT: Number.isFinite(effectiveScanCostHT) ? effectiveScanCostHT : 0,
        addDebtToSupplier: scanReceptionAddDebt,
        lotNumber: scanReceptionLot.trim() || undefined,
        expiryDate: scanReceptionExpiry.trim() || undefined,
      });

      if (!res.ok) {
        triggerToast(res.error || 'Réception refusée par les règles de contrôle.', 'error');
        return;
      }

      setScanReceptionBarcode('');
      setScanReceptionCostHT('');
      setScanReceptionLot('');
      setScanReceptionExpiry('');
      triggerToast(
        `Réception ${scanReceptionSlip} validée : ${matchedScanProduct.name} (${res.previousStock} -> ${res.newStock} ${matchedScanProduct.unit}, CMP: ${res.newCMP?.toFixed(3)} TND)`
      );
    } finally {
      setIsSubmittingScanReception(false);
    }
  };

  const handleToggleProductActive = (product: Product) => {
    const nextActive = product.active === false ? true : false;
    updateProduct(product.id, { active: nextActive });
    triggerToast(
      nextActive
        ? `Article « ${product.name} » réactivé à la vente`
        : `Article « ${product.name} » désactivé (historique fiscal conservé)`
    );
  };

  const handleDuplicateProduct = (product: Product) => {
    const newCode = '619' + Math.floor(100000000 + Math.random() * 900000000).toString();
    setSelectedProduct(null);
    setNewProd({
      name: `${product.name} (Copie)`,
      nameAr: product.nameAr || '',
      barcode: newCode,
      brand: product.brand || 'Arcada Tunisie',
      categoryId: product.categoryId,
      priceHT: product.priceHT,
      vatRate: product.vatRate,
      priceTTC: product.priceTTC,
      costPrice: product.costPrice,
      stockQuantity: product.stockQuantity,
      minStockAlert: product.minStockAlert,
      alertThreshold: product.alertThreshold ?? product.minStockAlert ?? 5,
      criticalThreshold:
        product.criticalThreshold ?? Math.min(2, product.alertThreshold ?? product.minStockAlert ?? 5),
      targetStock: product.targetStock ?? Math.max((product.alertThreshold ?? product.minStockAlert ?? 5) * 3, 15),
      allowNegativeStock: Boolean(product.allowNegativeStock),
      unit: product.unit,
      isWeighted: Boolean(product.isWeighted),
      isFavorite: false,
      lotNumber: product.lotNumber || 'LOT-2026-11',
      expiryDate: product.expiryDate || '2027-12-31',
      description: product.description || '',
    });
    setShowAddProductModal(true);
  };

  const handleExportCatalogCsv = () => {
    const headers = [
      'ID',
      'Nom_FR',
      'Nom_AR',
      'Code_Barres',
      'Categorie',
      'Prix_HT_TND',
      'TVA_Pct',
      'Prix_TTC_TND',
      'Cout_Achat_TND',
      'Stock_Actuel',
      'Seuil_Alerte',
      'Unite',
      'Statut',
    ];
    const rows = products.map((p) => [
      p.id,
      `"${p.name.replace(/"/g, '""')}"`,
      `"${(p.nameAr || '').replace(/"/g, '""')}"`,
      p.barcode,
      p.categoryId,
      p.priceHT.toFixed(3),
      p.vatRate,
      p.priceTTC.toFixed(3),
      p.costPrice.toFixed(3),
      p.stockQuantity,
      p.minStockAlert,
      p.unit,
      p.active !== false ? 'ACTIF' : 'DESACTIVE',
    ]);
    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `catalogue_stock_arcada_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    triggerToast(`Catalogue exporté (${products.length} références)`);
  };

  const handleExportMovementsCsv = () => {
    const headers = [
      'ID_Mouvement',
      'Date_Heure',
      'Produit',
      'Type',
      'Stock_Avant',
      'Variation',
      'Stock_Apres',
      'Operateur',
      'Motif',
    ];
    const rows = filteredMovements.map((m) => [
      m.id,
      new Date(m.timestamp).toLocaleString('fr-TN'),
      `"${m.productName.replace(/"/g, '""')}"`,
      m.type,
      m.previousStock,
      m.quantityChange,
      m.newStock,
      `"${m.userName}"`,
      `"${(m.reason || '').replace(/"/g, '""')}"`,
    ]);
    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `mouvements_stock_arcada_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    triggerToast(`Historique des mouvements exporté (${filteredMovements.length} lignes)`);
  };

  const handleAnalyzeCsv = (rawContent: string) => {
    const lines = rawContent
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const dataLines = lines.slice(1);
    const existingBarcodes = new Set(products.map((p) => p.barcode));

    const results: CsvRowAnalysis[] = dataLines.map((line, idx) => {
      const cols = line.split(';').map((c) => c.trim());
      const [
        name = '',
        nameAr = '',
        barcode = '',
        categoryId = 'cat_outillage',
        priceStr = '',
        vatStr = '',
        unitStr = 'piece',
        stockStr = '0',
      ] = cols;

      const errors: string[] = [];
      const priceTTC = parseFloat(priceStr);
      const vatRate = parseFloat(vatStr);
      const stockQuantity = parseFloat(stockStr);
      const allowedVat = [0, 7, 13, 19];
      const allowedUnits: Product['unit'][] = ['piece', 'kg', 'liter', 'pack', 'meter'];

      if (!name || name.length < 2) {
        errors.push('Nom du produit manquant ou trop court (< 2 caractères)');
      }
      if (!barcode || !/^\d{8,14}$/.test(barcode)) {
        errors.push('Code-barres EAN invalide ou manquant (attendu: 8 à 14 chiffres)');
      } else if (existingBarcodes.has(barcode)) {
        errors.push(`Code-barres ${barcode} déjà existant en base`);
      }
      if (Number.isNaN(priceTTC) || priceTTC <= 0) {
        errors.push(`Prix TTC invalide (${priceStr || 'vide'}) : doit être > 0.000 TND`);
      }
      if (Number.isNaN(vatRate) || !allowedVat.includes(vatRate)) {
        errors.push(
          `Taux de TVA tunisien invalide (${vatStr}%) : valeurs légales autorisées = 0%, 7%, 13%, 19%`
        );
      }
      if (!allowedUnits.includes(unitStr as Product['unit'])) {
        errors.push(`Unité inconnue (${unitStr}) : attendu piece, kg, liter, pack ou meter`);
      }
      if (Number.isNaN(stockQuantity) || stockQuantity < 0) {
        errors.push(`Stock initial invalide (${stockStr})`);
      }

      return {
        lineNumber: idx + 2,
        raw: line,
        name,
        nameAr,
        barcode,
        categoryId: categoryId || 'cat_outillage',
        priceTTC: Number.isNaN(priceTTC) ? 0 : priceTTC,
        vatRate: Number.isNaN(vatRate) ? 19 : vatRate,
        unit: allowedUnits.includes(unitStr as Product['unit'])
          ? (unitStr as Product['unit'])
          : 'piece',
        stockQuantity: Number.isNaN(stockQuantity) ? 0 : stockQuantity,
        valid: errors.length === 0,
        errors,
      };
    });

    setCsvReport(results);
  };

  const handleImportValidCsvRows = () => {
    if (!csvReport) return;
    const validRows = csvReport.filter((r) => r.valid);
    validRows.forEach((row) => {
      const priceHT = Number((row.priceTTC / (1 + row.vatRate / 100)).toFixed(3));
      addProduct({
        name: row.name,
        nameAr: row.nameAr,
        barcode: row.barcode,
        brand: 'Import CSV',
        categoryId: row.categoryId,
        priceHT,
        vatRate: row.vatRate,
        priceTTC: row.priceTTC,
        costPrice: Number((priceHT * 0.72).toFixed(3)),
        stockQuantity: row.stockQuantity,
        minStockAlert: 5,
        unit: row.unit,
        isWeighted: row.unit === 'kg',
        isFavorite: false,
        imageUrl: '/src/assets/images/hardware_power_drill_1796310456643.jpg',
        active: true,
      });
    });
    triggerToast(
      `Import CSV terminé : ${validRows.length} produit(s) importé(s), ${
        csvReport.length - validRows.length
      } ligne(s) rejetée(s)`
    );
    setShowCsvImportModal(false);
    setCsvReport(null);
  };

  const handleGenerateBarcode = () => {
    const code = '619' + Math.floor(100000000 + Math.random() * 900000000).toString();
    setNewProd((prev) => ({ ...prev, barcode: code }));
  };

  const handleSaveProductSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const alertTh = Math.max(0, Number(newProd.alertThreshold ?? newProd.minStockAlert ?? 5));
    const critTh = Math.max(0, Number(newProd.criticalThreshold ?? 2));
    if (critTh > alertTh) {
      triggerToast(
        tr(
          'Le seuil critique doit être inférieur ou égal au seuil d’alerte.',
          'الحد الحرج يجب أن يكون أقل أو يساوي حد التنبيه.'
        ),
        'error'
      );
      return;
    }

    const calculatedHT = Number((newProd.priceTTC / (1 + newProd.vatRate / 100)).toFixed(3));
    const negMode = newProd.allowNegativeStock ? 'AUTORISER' : 'BLOQUER';
    if (selectedProduct) {
      updateProduct(selectedProduct.id, {
        ...newProd,
        minStockAlert: alertTh,
        alertThreshold: alertTh,
        criticalThreshold: critTh,
        targetStock: Number(newProd.targetStock ?? Math.max(alertTh * 2, 10)),
        allowNegativeStock: Boolean(newProd.allowNegativeStock),
        negativeStockMode: negMode,
        priceHT: calculatedHT,
        isWeighted: newProd.unit === 'kg',
      });
    } else {
      addProduct({
        ...newProd,
        minStockAlert: alertTh,
        alertThreshold: alertTh,
        criticalThreshold: critTh,
        targetStock: Number(newProd.targetStock ?? Math.max(alertTh * 2, 10)),
        allowNegativeStock: Boolean(newProd.allowNegativeStock),
        negativeStockMode: negMode,
        priceHT: calculatedHT,
        isWeighted: newProd.unit === 'kg',
        barcode:
          newProd.barcode || '619' + Math.floor(100000000 + Math.random() * 900000000).toString(),
        imageUrl: '/src/assets/images/hardware_power_drill_1796310456643.jpg',
        active: true,
      });
    }
    setShowAddProductModal(false);
    setSelectedProduct(null);
    triggerToast('Fiche produit enregistrée avec succès');
  };

  const handleInventoryCountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!countProductId) return;
    if (!countReason.trim()) {
      triggerToast(tr('Un motif est obligatoire pour le comptage physique.', 'السبب إجباري للجرد.'), 'error');
      return;
    }
    const qty = Number(countQuantity);
    if (!Number.isFinite(qty) || qty < 0) {
      triggerToast(tr('Quantité comptée invalide (>= 0).', 'الكمية غير صالحة.'), 'error');
      return;
    }
    setIsSubmittingCount(true);
    const res = await recordInventoryCount({
      productId: countProductId,
      countedQuantity: qty,
      reason: countReason.trim(),
    });
    setIsSubmittingCount(false);
    if (!res.ok) {
      triggerToast(res.error || 'Erreur comptage.', 'error');
      return;
    }
    const diffStr = (res.difference ?? 0) >= 0 ? `+${res.difference}` : `${res.difference}`;
    triggerToast(tr(`Comptage enregistré (Écart: ${diffStr})`, `تم تسجيل الجرد (الفارق: ${diffStr})`));
  };

  const handleVerifyIntegrityClick = async () => {
    setIsCheckingIntegrity(true);
    const res = await verifyStockIntegrity();
    setIsCheckingIntegrity(false);
    if (!res.ok) {
      triggerToast(res.error || 'Erreur contrôle intégrité.', 'error');
      return;
    }
    setIntegrityReport({
      intact: res.intact,
      checkedProductsCount: res.checkedProductsCount,
      discrepanciesCount: res.discrepanciesCount,
      discrepancies: res.discrepancies,
    });
    triggerToast(
      res.intact
        ? tr(
            `Intégrité validée sur ${res.checkedProductsCount} article(s) : SUM(mouvements) = Stock`,
            `تم التحقق من ${res.checkedProductsCount} سلعة: السجل متطابق`
          )
        : tr(
            `Anomalie détectée sur ${res.discrepanciesCount} article(s) — Notification créée`,
            `تم اكتشاف خلل في ${res.discrepanciesCount} سلعة`
          ),
      res.intact ? 'success' : 'error'
    );
  };

  const handleReverseMovementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversingMovement || !reverseReason.trim()) return;
    setIsReversing(true);
    const res = await reverseStockMovement(reversingMovement.id, reverseReason.trim());
    setIsReversing(false);
    if (!res.ok) {
      triggerToast(res.error || 'Contre-passation refusée.', 'error');
      return;
    }
    setReversingMovement(null);
    setReverseReason('');
    triggerToast(tr('Mouvement contre-passé (CORRECTION enregistrée).', 'تم عكس الحركة بنجاح.'));
  };

  const handleAdjustSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;
    const change =
      adjustType === 'CASSE' || adjustType === 'PEREMPTION' || adjustType === 'VOL_PERTE'
        ? -Math.abs(adjustQty)
        : Math.abs(adjustQty);

    if (change < 0 && currentUser?.role === 'caissier') {
      triggerToast(
        tr(
          'Accès refusé (Anti-Vol) : Seul l’Administrateur peut valider une sortie pour casse, perte ou péremption.',
          'مرفوض : المسؤول برك ينجم يصادق على إخراج سلعة تالفة أو ضايعة.'
        ),
        'error'
      );
      return;
    }
    if (selectedProduct.stockQuantity + change < 0) {
      triggerToast(
        tr(
          `Sortie refusée : Stock disponible (${selectedProduct.stockQuantity} ${selectedProduct.unit}) insuffisant.`,
          `مرفوض : الستوك المتوفر (${selectedProduct.stockQuantity}) غير كافي.`
        ),
        'error'
      );
      return;
    }

    adjustStock(selectedProduct.id, change, adjustType, adjustReason);
    setShowAdjustStockModal(false);
    setSelectedProduct(null);
    triggerToast('Mouvement de stock enregistré et journalisé');
  };

  const totalStockValueTTC = activeProducts.reduce(
    (sum, p) => sum + Math.max(0, p.stockQuantity) * p.priceTTC,
    0
  );

  const totalStockValueCost = activeProducts.reduce(
    (sum, p) => sum + Math.max(0, p.stockQuantity) * (p.costPrice || p.priceHT * 0.7),
    0
  );

  return (
    <div className="flex-1 p-6 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-y-auto space-y-6 select-none">
      {/* En-tête Atelier Marine & Craie */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5 ps-36">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-emerald-600 dark:text-emerald-400 font-semibold">
            {tr(
              'CATALOGUE PRODUITS (P1–P3) & GESTION DE STOCK (S1–S4)',
              'كاتالوج السلع (P1–P3) والتصرّف في المخزون (S1–S4)'
            )}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mt-0.5">
            {tr(
              'Produits, Réceptions par Scan & Mouvements',
              'السلع، استلام البضاعة بالكود بار وتاريخ الحركات'
            )}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {quickToast && (
            <div
              className={`min-h-[48px] px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 ds-card-shadow ${
                quickToast.type === 'error'
                  ? 'bg-rose-600 text-white'
                  : 'bg-emerald-600 text-white'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{quickToast.message}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleExportCatalogCsv}
            className="min-h-[48px] px-4 py-2.5 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 font-semibold rounded-xl text-xs flex items-center gap-2 ds-transition"
          >
            <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{tr('Exporter CSV', 'تصدير CSV')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowCsvImportModal(true);
              handleAnalyzeCsv(csvText);
            }}
            className="min-h-[48px] px-4 py-2.5 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-800 font-semibold rounded-xl text-xs flex items-center gap-2 ds-transition"
          >
            <Upload className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{tr('Importer CSV (P3)', 'استيراد CSV (P3)')}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCategoryManagerModal(true)}
            className="min-h-[48px] px-4 py-2.5 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 border-2 border-emerald-600/80 dark:border-emerald-500/80 font-semibold rounded-xl text-xs flex items-center gap-2 ds-card-shadow ds-transition"
          >
            <FolderKanban className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{tr('Gestion des Catégories', 'إدارة الأصناف')}</span>
            <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-mono text-[11px] font-bold tabular-nums">
              {categories.filter((c) => c.id !== 'cat_all').length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedProduct(null);
              setNewProd({
                name: '',
                nameAr: '',
                barcode: '619' + Math.floor(100000000 + Math.random() * 900000000).toString(),
                brand: 'Quincaillerie Pro TN',
                categoryId: categories[1]?.id || 'cat_outillage',
                priceHT: 10,
                vatRate: 19,
                priceTTC: 11.9,
                costPrice: 6.5,
                stockQuantity: 20,
                minStockAlert: 5,
                alertThreshold: 5,
                criticalThreshold: 2,
                targetStock: 20,
                allowNegativeStock: false,
                unit: 'piece',
                isWeighted: false,
                isFavorite: false,
                lotNumber: 'LOT-2026-11',
                expiryDate: '2027-10-28',
                description: '',
              });
              setShowAddProductModal(true);
            }}
            className="min-h-[48px] px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-xs flex items-center gap-2 ds-card-shadow ds-transition"
          >
            <Plus className="w-4 h-4" />
            <span>{tr('Nouvelle Fiche Produit (P1)', 'إضافة سلعة جديدة (P1)')}</span>
          </button>
        </div>
      </div>

      {/* 4 Cartes KPI (Règle d'élévation simple, chiffres tabulaires) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 ds-card-shadow">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span className="font-medium">
              {tr('Références Actives / Total', 'السلع النشطة / الجملي')}
            </span>
            <Layers className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-slate-900 dark:text-slate-100">
            {activeProducts.length} / {products.length}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {products.length - activeProducts.length}{' '}
            {tr('réf. désactivée(s) (historique conservé)', 'سلعة موقّفة (الأرشيف محفوظ)')}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 ds-card-shadow">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span className="font-medium">
              {tr('Valorisation Stock (Vente TTC)', 'قيمة المخزون (سعر البيع TTC)')}
            </span>
            <Package className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400">
            {totalStockValueTTC.toFixed(3)} <span className="text-xs font-semibold">TND</span>
          </div>
          <p className="text-xs text-slate-500 font-mono mt-1">
            {tr('Coût d’achat HT', 'كلفة الشراء HT')} : {totalStockValueCost.toFixed(3)} TND
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveSubTab('inventory');
            const nextOnlyLowStock = !onlyLowStock;
            setOnlyLowStock(nextOnlyLowStock);
            if (nextOnlyLowStock) {
              setSearchQuery('');
              setSelectedCategory('all');
              setShowInactive(false);
            }
          }}
          className={`p-5 rounded-2xl border text-start ds-card-shadow ds-transition ${
            onlyLowStock
              ? 'bg-emerald-600 text-white border-emerald-600'
              : lowStockProducts.length > 0
              ? 'bg-white dark:bg-slate-900 border-amber-300 dark:border-amber-700'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between text-xs mb-2">
            <span className={onlyLowStock ? 'text-white/90 font-medium' : 'text-slate-500 font-medium'}>
              {tr('Alertes Seuil Bas (S3)', 'تنبيهات نقص المخزون (S3)')}
            </span>
            <AlertTriangle
              className={`w-4 h-4 ${
                onlyLowStock ? 'text-white' : 'text-amber-600 dark:text-amber-400'
              }`}
            />
          </div>
          <div
            className={`text-2xl font-extrabold font-mono ${
              onlyLowStock
                ? 'text-white'
                : lowStockProducts.length > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {lowStockProducts.length} {tr('article(s)', 'سلعة')}
          </div>
          <p className={`text-xs mt-1 ${onlyLowStock ? 'text-white/80' : 'text-slate-500'}`}>
            {tr(
              `${outOfStockCount} en rupture · ${lowStockProducts.length - outOfStockCount} sous seuil`,
              `${outOfStockCount} نفدت · ${lowStockProducts.length - outOfStockCount} تحت الحد`
            )}
          </p>
        </button>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 ds-card-shadow">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span className="font-medium">
              {tr('Mouvements Journalisés (S4)', 'حركات المخزون المسجلة (S4)')}
            </span>
            <RefreshCw className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-slate-900 dark:text-slate-100">
            {stockMovements.length}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {tr('Traçabilité complète (date, opérateur, motif)', 'تتبّع كامل (التاريخ، الخدّام، السبب)')}
          </p>
        </div>
      </div>

      {currentUser?.role === 'admin' && (
        <div
          data-testid="stock-replenishment-panel"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/70 dark:bg-amber-950/30"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {tr('Réapprovisionnement nécessaire', 'يلزم إعادة التزوّد')}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {tr(
                  `${lowStockProducts.length} article(s) actif(s) sous seuil · ${outOfStockCount} en rupture`,
                  `${lowStockProducts.length} سلعة نشيطة تحت الحد · ${outOfStockCount} نفدت`
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveSubTab('inventory');
                setOnlyLowStock(true);
                setSearchQuery('');
                setSelectedCategory('all');
                setShowInactive(false);
              }}
              className="min-h-[42px] rounded-xl border border-amber-300 bg-white px-3.5 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200"
            >
              {tr('Voir les articles à réapprovisionner', 'عرض السلع التي يلزم تزويدها')}
            </button>
            <button
              type="button"
              onClick={openAutoPurchaseOrders}
              className="min-h-[42px] rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <span className="inline-flex items-center gap-1.5">
                <Truck className="h-4 w-4" />
                {tr(`Bons de commande (${autoPurchaseOrders.length})`, `طلبات التزوّد (${autoPurchaseOrders.length})`)}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Navigation par onglets tactiles (≥ 48px) */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveSubTab('inventory')}
          className={`min-h-[48px] px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ds-transition ${
            activeSubTab === 'inventory'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>
            {tr(
              `1. Catalogue & Ajustement Rapide (${products.length})`,
              `1. الكاتالوج والتعديل السريع (${products.length})`
            )}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('reception')}
          className={`min-h-[48px] px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ds-transition ${
            activeSubTab === 'reception'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100'
          }`}
        >
          <ScanLine className="w-4 h-4" />
          <span>
            {tr('2. Réception Marchandises par Scan / BL (S2)', '2. استلام السلعة بالكود بار / BL (S2)')}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveSubTab('movements');
            void refreshStockAuditData();
          }}
          className={`min-h-[48px] px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ds-transition ${
            activeSubTab === 'movements'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100'
          }`}
        >
          <RefreshCw className="w-4 h-4" />
          <span>
            {tr(
              `3. Journal Immuable des Mouvements (${displayedMovements.length})`,
              `3. سجل الحركات غير القابل للتعديل (${displayedMovements.length})`
            )}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveSubTab('counts');
            void refreshStockAuditData();
          }}
          className={`min-h-[48px] px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ds-transition ${
            activeSubTab === 'counts'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100'
          }`}
        >
          <ClipboardCheck className="w-4 h-4" />
          <span>
            {tr(
              `4. Comptage Physique & Intégrité (${inventoryCounts.length})`,
              `4. الجرد الفعلي وسلامة المخزون (${inventoryCounts.length})`
            )}
          </span>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* ONGLET 1 : CATALOGUE PRODUITS & AJUSTEMENT EN 1 CLIC                  */}
      {/* ===================================================================== */}
      {activeSubTab === 'inventory' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 ds-card-shadow">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder={tr(
                  'Rechercher par nom, référence arabe ou code-barres EAN (619...)...',
                  'لوّج بالاسم، الاسم بالعربي ولا الكود بار EAN (619...)...'
                )}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full min-h-[48px] ps-10 pe-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs focus:outline-none focus:border-emerald-600"
              />
            </div>

            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="min-h-[48px] px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold"
            >
              <option value="all">{tr('Toutes les catégories', 'كل الأصناف')}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {isAr && c.nameAr ? c.nameAr : c.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setOnlyLowStock((v) => !v)}
              className={`min-h-[48px] px-4 rounded-xl text-xs font-semibold border ds-transition ${
                onlyLowStock
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {onlyLowStock
                ? tr('Afficher Tout', 'إظهار الكل')
                : tr('Seuil Bas Uniquement', 'السلع الناقصة برك')}
            </button>

            <button
              type="button"
              onClick={() => setShowInactive((v) => !v)}
              className="min-h-[48px] px-4 rounded-xl text-xs font-semibold border bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
            >
              {showInactive
                ? tr('Masquer Désactivés', 'إخفاء السلع الموقّفة')
                : tr('Afficher Désactivés', 'إظهار السلع الموقّفة')}
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden ds-card-shadow">
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase font-semibold text-[11px] border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3.5 text-start">{tr('Article & Désignation', 'السلعة والتسمية')}</th>
                    <th className="p-3.5 text-start">{tr('Code-Barres EAN', 'الكود بار EAN')}</th>
                    <th className="p-3.5 text-center">{tr('TVA', 'الأداء TVA')}</th>
                    <th className="p-3.5 text-end">{tr('Prix HT', 'السعر HT')}</th>
                    <th className="p-3.5 text-end">{tr('Prix Vente TTC', 'سعر البيع TTC')}</th>
                    <th className="p-3.5 text-center">{tr('En Stock', 'المخزون')}</th>
                    <th className="p-3.5 text-center">{tr('Ajustement Tactile (S2)', 'تعديل سريع (S2)')}</th>
                    <th className="p-3.5 text-end">{tr('Fiche & Statut (P2)', 'البطاقة والحالة')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {filteredProducts.map((p) => {
                    const alertTh = p.alertThreshold ?? p.minStockAlert ?? 5;
                    const critTh = p.criticalThreshold ?? Math.min(2, alertTh);
                    const stState = computeStockThresholdState(p.stockQuantity, alertTh, critTh);
                    const restockQty = computeSuggestedRestockQuantity(
                      p.stockQuantity,
                      alertTh,
                      p.targetStock,
                      p.packQuantity
                    );
                    const isInactive = p.active === false;

                    return (
                      <tr
                        key={p.id}
                        className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ds-transition ${
                          isInactive ? 'opacity-55 bg-slate-50 dark:bg-slate-950/50' : ''
                        }`}
                      >
                        <td className="p-3.5 font-semibold flex items-center gap-3">
                          <button
                            type="button"
                            aria-label={`Favori ${p.name}`}
                            onClick={() => toggleProductFavorite(p.id)}
                            className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg ${
                              p.isFavorite
                                ? 'text-amber-500'
                                : 'text-slate-300 dark:text-slate-700 hover:text-slate-400'
                            }`}
                          >
                            <Star className="w-4 h-4 fill-current" />
                          </button>
                          <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-950 overflow-hidden shrink-0 border border-slate-200 dark:border-slate-800">
                            <img
                              src={
                                p.imageUrl || '/src/assets/images/pos_logo_brand_1793219968194.jpg'
                              }
                              alt=""
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div>
                            <div className="text-slate-900 dark:text-slate-100 font-semibold flex items-center gap-2">
                              <span>{isAr && p.nameAr ? p.nameAr : p.name}</span>
                              {isInactive && (
                                <span className="text-[10px] font-mono uppercase font-bold text-rose-600 dark:text-rose-400">
                                  [{tr('Désactivé', 'موقّف')}]
                                </span>
                              )}
                            </div>
                            {p.nameAr && (
                              <div className="text-[11px] text-slate-400 font-normal">
                                {isAr ? p.name : p.nameAr}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="p-3.5 font-mono text-slate-500">{p.barcode}</td>
                        <td className="p-3.5 text-center font-mono text-slate-500">{p.vatRate}%</td>
                        <td className="p-3.5 text-end font-mono text-slate-500">
                          {p.priceHT.toFixed(3)}
                        </td>
                        <td className="p-3.5 text-end font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          {p.priceTTC.toFixed(3)} TND
                        </td>
                        <td className="p-3.5 text-center font-mono font-bold text-xs">
                          <span
                            className={
                              stState === 'OUT_OF_STOCK' || stState === 'CRITICAL'
                                ? 'text-rose-600 dark:text-rose-400'
                                : stState === 'LOW'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }
                          >
                            {p.stockQuantity}{' '}
                            {p.unit === 'meter' ? 'm' : p.unit === 'liter' ? 'L' : p.unit}
                          </span>
                          {stState !== 'OK' && (
                            <span
                              className={`block text-[10px] font-mono ${
                                stState === 'OUT_OF_STOCK' || stState === 'CRITICAL'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {stState === 'OUT_OF_STOCK'
                                ? tr('Rupture', 'نفاد')
                                : stState === 'CRITICAL'
                                ? tr(`Critique ≤ ${critTh}`, `حرج ≤ ${critTh}`)
                                : tr(`Bas ≤ ${alertTh}`, `ناقص ≤ ${alertTh}`)}
                              {restockQty > 0 ? ` · +${restockQty}` : ''}
                            </span>
                          )}
                          {currentUser?.role === 'admin' && stState !== 'OK' && (
                            <button
                              type="button"
                              disabled={restockQty <= 0 || suppliers.length === 0}
                              onClick={() => prepareSuggestedReception(p, restockQty)}
                              className="mt-2 inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[10px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
                              title={tr(
                                'Préremplir une réception de fournisseur',
                                'تحضير استلام من المزوّد'
                              )}
                            >
                              <Truck className="h-3.5 w-3.5" />
                              {tr(`Réceptionner +${restockQty}`, `استلام +${restockQty}`)}
                            </button>
                          )}
                          {p.allowNegativeStock && (
                            <span className="block text-[10px] font-mono text-slate-400">
                              {tr('Négatif autorisé', 'سالب مسموح')}
                            </span>
                          )}
                        </td>
                        <td className="p-3.5">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleQuickAdjust(p, -1)}
                              className="min-w-[44px] min-h-[42px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-rose-500 hover:text-rose-600 font-mono font-bold text-xs ds-transition"
                            >
                              -1
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickAdjust(p, 1)}
                              className="min-w-[44px] min-h-[42px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-emerald-600 hover:text-emerald-600 font-mono font-bold text-xs ds-transition"
                            >
                              +1
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickAdjust(p, 10)}
                              className="min-w-[48px] min-h-[42px] px-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-600 hover:text-white font-mono font-bold text-xs ds-transition"
                            >
                              +10
                            </button>
                          </div>
                        </td>
                        <td className="p-3.5 text-end">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedProduct(p);
                                setAdjustQty(10);
                                setShowAdjustStockModal(true);
                              }}
                              className="min-h-[42px] px-3 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold"
                            >
                              {tr('Mouv.', 'حركة')}
                            </button>
                            <button
                              type="button"
                              title={tr('Dupliquer la fiche', 'نسخ البطاقة')}
                              onClick={() => handleDuplicateProduct(p)}
                              className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-emerald-600"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Modifier ${p.name}`}
                              onClick={() => {
                                setSelectedProduct(p);
                                setNewProd({
                                  name: p.name,
                                  nameAr: p.nameAr || '',
                                  barcode: p.barcode,
                                  brand: p.brand || '',
                                  categoryId: p.categoryId,
                                  priceHT: p.priceHT,
                                  vatRate: p.vatRate,
                                  priceTTC: p.priceTTC,
                                  costPrice: p.costPrice,
                                  stockQuantity: p.stockQuantity,
                                  minStockAlert: p.minStockAlert,
                                  alertThreshold: p.alertThreshold ?? p.minStockAlert ?? 5,
                                  criticalThreshold: p.criticalThreshold ?? Math.min(2, p.alertThreshold ?? p.minStockAlert ?? 5),
                                  targetStock: p.targetStock ?? Math.max((p.alertThreshold ?? p.minStockAlert ?? 5) * 2, 10),
                                  allowNegativeStock: Boolean(p.allowNegativeStock),
                                  unit: p.unit,
                                  isWeighted: Boolean(p.isWeighted),
                                  isFavorite: Boolean(p.isFavorite),
                                  lotNumber: p.lotNumber || '',
                                  expiryDate: p.expiryDate || '',
                                  description: p.description || '',
                                });
                                setShowAddProductModal(true);
                              }}
                              className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-emerald-600"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title={
                                isInactive
                                  ? tr('Réactiver le produit', 'تفعيل المنتوج')
                                  : tr('Désactiver (ne jamais supprimer pour garder l’historique)', 'توقيف (من غير فسخ لحفظ السجل)')
                              }
                              onClick={() => handleToggleProductActive(p)}
                              className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border ${
                                isInactive
                                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 border-emerald-200'
                                  : 'bg-white dark:bg-slate-900 text-rose-600 border-slate-200 dark:border-slate-700 hover:border-rose-500'
                              }`}
                            >
                              <Power className="w-3.5 h-3.5" />
                              <span>{isInactive ? tr('Activer', 'تفعيل') : tr('Désactiver', 'توقيف')}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ONGLET 2 : RÉCEPTION MARCHANDISES PAR SCAN / SAISIE & FOURNISSEURS    */}
      {/* ===================================================================== */}
      {activeSubTab === 'reception' && (
        <div className="space-y-6">
          {/* Terminal de Réception par Scan Code-barres (S2) */}
          <form
            ref={scanFormRef}
            onSubmit={handleScanReceptionSubmit}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 ds-card-shadow space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <ScanLine className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {tr(
                      "S2 · Terminal d'Entrée de Marchandises par Scan ou Saisie",
                      'S2 · محطة دخول السلعة بالسكانير ولا الإدخال المباشر'
                    )}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tr(
                    'Contrôle strict pré/post réception : unicité BL, DLC valide, quantité entière/unité, CMP HT et traçabilité Avant → Après.',
                    'مراقبة صارمة قبل وبعد الاستلام: منع تكرار BL، مراقبة الصلاحية، الكلفة الوسطية CMP والتتبع.'
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-slate-400">{tr('Codes rapides de test :', 'كودات سريعة للتجربة :')}</span>
                {products.slice(0, 3).map((prod) => (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => {
                      setScanReceptionBarcode(prod.barcode);
                      setScanReceptionCostHT(prod.costPrice.toFixed(3));
                    }}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono hover:border-emerald-600"
                  >
                    {prod.barcode} ({(isAr && prod.nameAr ? prod.nameAr : prod.name).split(' ')[0]})
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-4">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 block mb-1.5">
                  {tr("Code-Barres EAN ou Nom de l'article", 'كود بار EAN ولا اسم السلعة')}
                </label>
                <div className="relative">
                  <Barcode className="absolute start-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <input
                    type="text"
                    required
                    value={scanReceptionBarcode}
                    onChange={(e) => {
                      const val = e.target.value;
                      setScanReceptionBarcode(val);
                      const foundProd = products.find(
                        (p) =>
                          p.barcode === val.trim() ||
                          p.name.toLowerCase() === val.trim().toLowerCase()
                      );
                      if (foundProd) {
                        setScanReceptionCostHT(foundProd.costPrice.toFixed(3));
                      }
                    }}
                    placeholder="Ex: 619123456001..."
                    className="w-full min-h-[48px] ps-10 pe-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono"
                  />
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 block mb-1.5">
                  {tr('Quantité reçue', 'الكمية المستلمة')}
                </label>
                <input
                  type="number"
                  step="0.001"
                  required
                  value={scanReceptionQty}
                  onChange={(e) => setScanReceptionQty(e.target.value)}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono font-bold tabular-nums"
                />
              </div>

              <div className="md:col-span-2">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 block mb-1.5">
                  {tr('Prix Achat HT (TND)', 'سعر الشراء HT')}
                </label>
                <input
                  type="number"
                  step="0.001"
                  required
                  value={
                    scanReceptionCostHT !== ''
                      ? scanReceptionCostHT
                      : matchedScanProduct
                      ? matchedScanProduct.costPrice.toFixed(3)
                      : ''
                  }
                  onChange={(e) => setScanReceptionCostHT(e.target.value)}
                  placeholder="0.000"
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono font-bold tabular-nums"
                />
              </div>

              <div className="md:col-span-2">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 block mb-1.5">
                  {tr('N° Bon de Livraison', 'نومرو وصل التسليم BL')}
                </label>
                <input
                  type="text"
                  required
                  value={scanReceptionSlip}
                  onChange={(e) => setScanReceptionSlip(e.target.value)}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono"
                />
              </div>

              <div className="md:col-span-2">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 block mb-1.5">
                  {tr('Fournisseur', 'المزوّد')}
                </label>
                <select
                  value={selectedSupplierId}
                  onChange={(e) => setSelectedSupplierId(e.target.value)}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-3">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 block mb-1.5">
                  {tr('N° Lot FEFO (Optionnel)', 'رقم الدفعة (اختياري)')}
                </label>
                <input
                  type="text"
                  value={scanReceptionLot}
                  onChange={(e) => setScanReceptionLot(e.target.value)}
                  placeholder="Ex: LOT-2026-12"
                  className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono"
                />
              </div>

              <div className="md:col-span-3">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 block mb-1.5">
                  {tr('DLC / Péremption (Optionnel)', 'تاريخ انتهاء الصلاحية')}
                </label>
                <input
                  type="date"
                  value={scanReceptionExpiry}
                  onChange={(e) => setScanReceptionExpiry(e.target.value)}
                  className="w-full min-h-[44px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono"
                />
              </div>

              <div className="md:col-span-4 flex items-center min-h-[44px]">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scanReceptionAddDebt}
                    onChange={(e) => setScanReceptionAddDebt(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  <span>{tr('Imputer au solde fournisseur (TTC)', 'تسجيل في دين المزوّد')}</span>
                </label>
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={
                    isSubmittingScanReception ||
                    Boolean(matchedScanProduct && liveScanPreCheck && !liveScanPreCheck.valid)
                  }
                  className="w-full min-h-[48px] px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold rounded-xl text-xs flex items-center justify-center gap-2 ds-card-shadow ds-transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {isSubmittingScanReception
                      ? tr('Validation...', 'جاري التأكيد...')
                      : tr('Valider Entrée', 'تأكيد الدخول')}
                  </span>
                </button>
              </div>
            </div>

            {matchedScanProduct && liveScanPreCheck && !liveScanPreCheck.valid && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700 text-xs text-rose-900 dark:text-rose-200 font-semibold flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{liveScanPreCheck.error}</span>
              </div>
            )}

            {matchedScanProduct &&
              liveScanPreCheck?.valid &&
              liveScanPreCheck.warnings.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-xs text-amber-900 dark:text-amber-200 font-semibold space-y-1">
                  {liveScanPreCheck.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

            {matchedScanProduct && liveScanPostPreview && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums">
                <span className="font-sans font-bold text-slate-700 dark:text-slate-300">
                  {matchedScanProduct.name}
                </span>
                <span>
                  Stock :{' '}
                  <strong className="text-emerald-600">
                    {liveScanPostPreview.previousStock} → {liveScanPostPreview.newStock}{' '}
                    {matchedScanProduct.unit}
                  </strong>
                </span>
                <span>
                  CMP HT :{' '}
                  <strong className="text-blue-900 dark:text-blue-400">
                    {liveScanPostPreview.previousCMP.toFixed(3)} →{' '}
                    {liveScanPostPreview.newCMP.toFixed(3)} TND
                  </strong>
                </span>
                <span>
                  Dette TTC :{' '}
                  <strong className="text-amber-600">
                    {liveScanPostPreview.previousSupplierDebt.toFixed(3)} →{' '}
                    {liveScanPostPreview.newSupplierDebt.toFixed(3)} TND
                  </strong>
                </span>
              </div>
            )}
          </form>

          {/* Grille des Fournisseurs & Réception Rapide */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {suppliers.map((sup) => (
              <div
                key={sup.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 ds-card-shadow flex flex-col justify-between"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                      {sup.name}
                    </span>
                    <Truck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <div className="text-xs font-mono text-slate-500">
                    {tr('M.F. :', 'المعرف الجبائي :')} {sup.matriculeFiscal || '1284901/B/M/000'}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {tr('Contact :', 'المسؤول :')} {sup.contactName} · {sup.phone}
                  </div>
                  <div className="text-xs text-slate-400">{sup.address}</div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] text-slate-400 block">{tr('Solde fournisseur', 'دين المزوّد')}</span>
                    <span className="text-xs font-mono font-bold tabular-nums text-slate-800 dark:text-slate-200">
                      {(sup.balanceDueTND || 0).toFixed(3)} TND
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSupplierId(sup.id);
                      setScanReceptionQty('24');
                      setScanReceptionSlip(`BL-2026-${Math.floor(1000 + Math.random() * 9000)}`);
                      scanFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      triggerToast(
                        tr(
                          `Fournisseur « ${sup.name} » sélectionné`,
                          `تم اختيار « ${sup.name} »`
                        )
                      );
                    }}
                    className="min-h-[48px] px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold ds-transition"
                  >
                    {tr('+ Réceptionner Colis (+24)', '+ قبول طرد سلعة (+24)')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ONGLET 3 : HISTORIQUE DES MOUVEMENTS DE STOCK (S4)                    */}
      {/* ===================================================================== */}
      {activeSubTab === 'movements' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 ds-card-shadow">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={movementSearch}
                onChange={(e) => setMovementSearch(e.target.value)}
                placeholder={tr(
                  'Filtrer par produit, motif, BL ou opérateur...',
                  'تصفية بالمنتوج، السبب، BL ولا العون...'
                )}
                className="w-full min-h-[48px] ps-10 pe-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: 'all', label: tr('Tous les mouvements', 'كل الحركات') },
                { id: 'restock', label: tr('Réceptions (+)', 'دخول سلعة (+)') },
                { id: 'sale', label: tr('Ventes (-)', 'مبيعات (-)') },
                { id: 'adjustment', label: tr('Inventaire (+/-)', 'جرد (+/-)') },
                { id: 'loss', label: tr('Pertes / Casse (-)', 'خسائر / تكسير (-)') },
                { id: 'return', label: tr('Retours clients (+)', 'ترجيع حرفاء (+)') },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMovementFilterType(t.id)}
                  className={`min-h-[48px] px-3.5 rounded-xl text-xs font-semibold border ds-transition ${
                    movementFilterType === t.id
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {t.label}
                </button>
              ))}

              <button
                type="button"
                onClick={handleExportMovementsCsv}
                className="min-h-[48px] px-4 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold flex items-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>{tr('Exporter Mouvements CSV', 'تصدير الحركات CSV')}</span>
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2 ds-card-shadow">
            {filteredMovements.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                {tr(
                  'Aucun mouvement de stock ne correspond à vos critères.',
                  'ما فما حتى حركة ستوك تطابق البحث متاعك.'
                )}
              </p>
            ) : (
              filteredMovements.map((mov) => (
                <div
                  key={mov.id}
                  className="p-3.5 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs tabular-nums"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {mov.productName}
                      </span>
                      <span className="text-[11px] font-mono uppercase font-semibold text-emerald-700 dark:text-emerald-400">
                        [{mov.type}]
                      </span>
                      {(mov.reference || mov.sourceDocument) && (
                        <span className="text-[11px] font-mono text-slate-500">
                          Ref: {mov.reference || mov.sourceDocument}
                        </span>
                      )}
                      {mov.terminalId && (
                        <span className="text-[11px] font-mono text-slate-400">
                          · {mov.terminalId}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                      {new Date(mov.createdAt || mov.timestamp).toLocaleString('fr-TN')} · {tr('Opérateur :', 'العون :')} {mov.userName}{' '}
                      {mov.authorizedBy ? `· Auth: ${mov.authorizedBy} ` : ''}
                      · {tr('Motif :', 'السبب :')} {mov.reason}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="font-mono font-bold text-end">
                      <span className="text-slate-500">
                        {mov.stockBefore ?? mov.previousStock} → {mov.stockAfter ?? mov.newStock}
                      </span>{' '}
                      <span
                        className={`ms-2 ${
                          (mov.quantity ?? mov.quantityChange) > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {(mov.quantity ?? mov.quantityChange) > 0
                          ? `+${mov.quantity ?? mov.quantityChange}`
                          : mov.quantity ?? mov.quantityChange}
                      </span>
                    </div>
                    {currentUser?.role === 'admin' && mov.type !== 'CORRECTION' && (
                      <button
                        type="button"
                        onClick={() => {
                          setReversingMovement(mov);
                          setReverseReason('');
                        }}
                        title={tr('Corriger par contre-passation (jamais de suppression)', 'تصحيح بحركة عكسية')}
                        className="min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-amber-500 text-slate-600 dark:text-slate-300 hover:text-amber-600 font-semibold text-[11px] inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{tr('Contre-passer', 'عكس')}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ONGLET 4 : COMPTAGE PHYSIQUE D'INVENTAIRE & VÉRIFICATION D'INTÉGRITÉ */}
      {/* ===================================================================== */}
      {activeSubTab === 'counts' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Formulaire de Comptage Physique (Section 9.2) */}
            <form
              onSubmit={handleInventoryCountSubmit}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 ds-card-shadow space-y-4"
            >
              <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <ClipboardCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  <span>{tr('Saisie de Comptage Physique (Inventaire)', 'جرد المخزون الفعلي')}</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tr(
                    'Verrouille l’article, calcule l’écart vs stock théorique, journalise un mouvement INVENTORY et archive dans inventory_counts.',
                    'حساب الفارق آلياً وتسجيل حركة جرد INVENTORY في السجل.'
                  )}
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                    {tr('Article suivi en stock', 'السلعة')}
                  </label>
                  <select
                    value={countProductId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setCountProductId(nextId);
                      const prod = products.find((p) => p.id === nextId);
                      if (prod) setCountQuantity(String(prod.stockQuantity));
                    }}
                    className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-semibold"
                  >
                    {products
                      .filter((p) => p.isStockTracked !== false)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({tr('Théorique', 'النظري')}: {p.stockQuantity} {p.unit})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                    {tr('Quantité physique comptée', 'الكمية المعدودة فعلياً')}
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    required
                    value={countQuantity}
                    onChange={(e) => setCountQuantity(e.target.value)}
                    className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                    {tr('Motif du comptage (obligatoire)', 'سبب الجرد (إجباري)')}
                  </label>
                  <input
                    type="text"
                    required
                    value={countReason}
                    onChange={(e) => setCountReason(e.target.value)}
                    className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmittingCount}
                className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>
                  {isSubmittingCount
                    ? tr('Enregistrement...', 'جاري التسجيل...')
                    : tr('Enregistrer le Comptage Physique', 'تأكيد الجرد الفعلي')}
                </span>
              </button>
            </form>

            {/* Contrôle d'intégrité SUM(stock_movements) = stock_quantity (Section 9.2) */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 ds-card-shadow space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    <span>{tr('Vérification d’Intégrité du Stock (Job 9.2)', 'مراقبة سلامة المخزون (9.2)')}</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {tr(
                      'Contrôle SUM(stock_movements.quantity) = products.stock_quantity. Ne corrige jamais automatiquement : déclenche une alerte STOCK_INTEGRITY en cas d’écart.',
                      'يتحقق من مطابقة مجموع الحركات للمخزون دون تعديل آلي.'
                    )}
                  </p>
                </div>

                {integrityReport && (
                  <div
                    className={`p-4 rounded-xl border text-xs space-y-2 ${
                      integrityReport.intact
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                        : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                    }`}
                  >
                    <div className="font-bold font-mono">
                      {integrityReport.intact
                        ? tr(
                            `INTÈGRE (${integrityReport.checkedProductsCount} articles vérifiés, 0 écart)`,
                            `سليم (${integrityReport.checkedProductsCount} سلعة متطابقة)`
                          )
                        : tr(
                            `ANOMALIE : ${integrityReport.discrepanciesCount} divergence(s) détectée(s)`,
                            `خلل: ${integrityReport.discrepanciesCount} فارق مكتشف`
                          )}
                    </div>
                    {integrityReport.discrepancies.length > 0 && (
                      <div className="max-h-40 overflow-y-auto space-y-1 font-mono text-[11px]">
                        {integrityReport.discrepancies.map((d) => (
                          <div key={d.productId}>
                            {d.productName} : Affiché={d.currentStock} vs Mouvements={d.movementsSum} (Écart {d.mismatch})
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={isCheckingIntegrity}
                onClick={handleVerifyIntegrityClick}
                className="w-full min-h-[48px] rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>
                  {isCheckingIntegrity
                    ? tr('Vérification en cours...', 'جاري التحقق...')
                    : tr('Lancer la Vérification d’Intégrité', 'تشغيل فحص سلامة المخزون')}
                </span>
              </button>
            </div>
          </div>

          {/* Historique des comptages physiques */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 ds-card-shadow space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {tr(`Journal de Traçabilité des Comptages (${inventoryCounts.length})`, `سجل عمليات الجرد (${inventoryCounts.length})`)}
            </h3>
            {inventoryCounts.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                {tr('Aucun comptage physique enregistré pour le moment.', 'لا توجد عمليات جرد مسجلة حالياً.')}
              </p>
            ) : (
              <div className="space-y-2">
                {inventoryCounts.map((cnt) => {
                  const prod = products.find((p) => p.id === cnt.productId);
                  return (
                    <div
                      key={cnt.id}
                      className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums"
                    >
                      <div>
                        <span className="font-bold text-slate-900 dark:text-slate-100">
                          {prod?.name || cnt.productName || cnt.productId}
                        </span>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {new Date(cnt.createdAt).toLocaleString('fr-TN')} · {cnt.reason}
                        </div>
                      </div>
                      <div className="font-mono font-bold text-end">
                        <span className="text-slate-500">
                          {tr('Théorique', 'النظري')}: {cnt.theoreticalQuantity} → {tr('Compté', 'الفعلي')}: {cnt.countedQuantity}
                        </span>
                        <span
                          className={`ms-2 ${
                            cnt.difference === 0
                              ? 'text-slate-500'
                              : cnt.difference > 0
                              ? 'text-emerald-600'
                              : 'text-rose-600'
                          }`}
                        >
                          ({cnt.difference >= 0 ? `+${cnt.difference}` : cnt.difference})
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALE : GESTIONNAIRE DES CATÉGORIES & RAYONS MAGASIN                 */}
      {/* ===================================================================== */}
      {showCategoryManagerModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Gestionnaire des Catégories"
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-6xl max-h-[90vh] overflow-y-auto ds-modal-shadow">
            <CategoryManager
              isModal
              onCloseModal={() => setShowCategoryManagerModal(false)}
              onSelectCategoryForCatalog={(catId) => {
                setSelectedCategory(catId);
                setActiveSubTab('inventory');
                setShowCategoryManagerModal(false);
              }}
            />
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALE P3 : IMPORT CSV EN MASSE AVEC RAPPORT D'ERREURS LIGNE PAR LIGNE*/}
      {/* ===================================================================== */}
      {showCsvImportModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Import CSV en masse avec rapport d'erreurs"
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-3xl ds-modal-shadow space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="font-bold text-lg text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Upload className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {tr(
                      'Import CSV en Masse avec Rapport d’Erreurs Ligne par Ligne (P3)',
                      'توريد ملف CSV بالجملة مع تقرير الأخطاء سطر بسطر (P3)'
                    )}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  Format : nom;nom_ar;code_barres;categorie;prix_ttc;tva;unite;stock
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCsvImportModal(false)}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  {tr('Contenu CSV à analyser (modifiable en direct) :', 'محتوى CSV للتحليل (قابل للتعديل مباشرة) :')}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCsvText(CLEAN_SAMPLE_CSV);
                      handleAnalyzeCsv(CLEAN_SAMPLE_CSV);
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold hover:bg-slate-200"
                  >
                    {tr('Charger Exemple 100% Valide', 'تحميل مثال صحيح 100%')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCsvText(DEFAULT_SAMPLE_CSV);
                      handleAnalyzeCsv(DEFAULT_SAMPLE_CSV);
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold hover:bg-slate-200"
                  >
                    {tr('Charger Exemple avec Erreurs', 'تحميل مثال فيه أغلاط')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAnalyzeCsv(csvText)}
                    className="min-h-[38px] px-3.5 bg-emerald-600 text-white rounded-xl text-xs font-semibold"
                  >
                    {tr('Analyser les Lignes', 'تحليل الأسطر')}
                  </button>
                </div>
              </div>
              <textarea
                rows={6}
                value={csvText}
                onChange={(e) => {
                  setCsvText(e.target.value);
                  handleAnalyzeCsv(e.target.value);
                }}
                className="w-full p-3.5 bg-slate-950 text-slate-100 font-mono text-xs rounded-xl border border-slate-800"
              />
            </div>

            {csvReport && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    {csvReport.filter((r) => r.valid).length} {tr('ligne(s) valide(s) prête(s) à l’import', 'سطر صحيح حاضر للتوريد')}
                  </span>
                  <span className="text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                    <FileWarning className="w-4 h-4" />
                    {csvReport.filter((r) => !r.valid).length} {tr('ligne(s) en erreur bloquée(s)', 'سطر فيه غلطة وموقّف')}
                  </span>
                </div>

                <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                  {csvReport.map((row) => (
                    <div
                      key={row.lineNumber}
                      className={`p-3 rounded-xl border text-xs flex flex-col gap-1 ${
                        row.valid
                          ? 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                          : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800'
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span className="font-mono">
                          {tr('Ligne', 'سطر')} #{row.lineNumber} · {row.name || '(Sans nom)'} (
                          {row.barcode || 'EAN manquant'})
                        </span>
                        <span
                          className={`text-[11px] font-mono uppercase font-bold ${
                            row.valid ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'
                          }`}
                        >
                          {row.valid ? tr('VALIDE', 'صحيح') : tr('ERREUR', 'غلطة')}
                        </span>
                      </div>
                      {row.valid ? (
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {tr('Prix TTC:', 'السوم TTC:')} {row.priceTTC.toFixed(3)} TND · TVA: {row.vatRate}% · {tr('Unité:', 'الوحدة:')}{' '}
                          {row.unit} · {tr('Stock initial:', 'الستوك الأولي:')} {row.stockQuantity}
                        </div>
                      ) : (
                        <ul className="list-disc list-inside text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                          {row.errors.map((err, i) => (
                            <li key={i}>{err}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowCsvImportModal(false)}
                    className="min-h-[48px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
                  >
                    {tr('Annuler', 'إلغاء')}
                  </button>
                  <button
                    type="button"
                    disabled={csvReport.filter((r) => r.valid).length === 0}
                    onClick={handleImportValidCsvRows}
                    className="min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold"
                  >
                    {tr(
                      `Importer les ${csvReport.filter((r) => r.valid).length} ligne(s) valide(s)`,
                      `توريد ${csvReport.filter((r) => r.valid).length} أسطر صحيحة`
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALE P1 / P2 : CRÉATION & MODIFICATION DE FICHE PRODUIT             */}
      {/* ===================================================================== */}
      {showAddProductModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Fiche Produit"
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
        >
          <form
            onSubmit={handleSaveProductSubmit}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-xl ds-modal-shadow space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-bold text-lg">
                {selectedProduct
                  ? tr('Modifier la Fiche Produit (P1/P2)', 'تعديل بطاقة المنتوج (P1/P2)')
                  : tr('Nouvelle Fiche Produit (P1)', 'بطاقة منتوج جديدة (P1)')}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddProductModal(false)}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                  {tr('Désignation (Français)', 'اسم المنتوج (فرنسية)')}
                </label>
                <input
                  type="text"
                  required
                  value={newProd.name}
                  onChange={(e) => setNewProd({ ...newProd, name: e.target.value })}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                  الاسم بالعربية (Arabe)
                </label>
                <input
                  type="text"
                  dir="rtl"
                  value={newProd.nameAr}
                  onChange={(e) => setNewProd({ ...newProd, nameAr: e.target.value })}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                  {tr('Code-Barres EAN-13 (619...)', 'كود بار EAN-13 (619...)')}
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    required
                    value={newProd.barcode}
                    onChange={(e) => setNewProd({ ...newProd, barcode: e.target.value })}
                    className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono"
                  />
                  <button
                    type="button"
                    title={tr('Générer un code-barres tunisien 619', 'توليد كود بار تونسي 619')}
                    onClick={handleGenerateBarcode}
                    className="min-w-[48px] min-h-[48px] bg-slate-100 dark:bg-slate-800 rounded-xl flex items-center justify-center"
                  >
                    <Barcode className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                  {tr('Catégorie / Rayon', 'الصنف')}
                </label>
                <select
                  value={newProd.categoryId}
                  onChange={(e) => {
                    const nextCatId = e.target.value;
                    const matchedCat = categories.find((c) => c.id === nextCatId);
                    setNewProd({
                      ...newProd,
                      categoryId: nextCatId,
                      vatRate:
                        matchedCat?.defaultVatRate !== undefined
                          ? matchedCat.defaultVatRate
                          : newProd.vatRate,
                    });
                  }}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                >
                  {categories
                    .filter((c) => c.id !== 'cat_all')
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {isAr && c.nameAr ? c.nameAr : c.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                  {tr('Prix de Vente TTC (TND)', 'سوم البيع TTC (د.ت)')}
                </label>
                <input
                  type="number"
                  step="0.001"
                  required
                  value={newProd.priceTTC}
                  onChange={(e) =>
                    setNewProd({ ...newProd, priceTTC: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                  {tr('Taux de TVA Tunisien', 'نسبة الأداء على القيمة المضافة TVA')}
                </label>
                <select
                  value={newProd.vatRate}
                  onChange={(e) =>
                    setNewProd({ ...newProd, vatRate: parseInt(e.target.value, 10) })
                  }
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono"
                >
                  <option value={19}>{tr('19 % (Standard / Quincaillerie & Outillage)', '19 % (النسبة العادية / خردوات)')}</option>
                  <option value={13}>{tr('13 % (Équipements / Services)', '13 % (مواد محوّلة / خدمات)')}</option>
                  <option value={7}>{tr('7 % (Taux réduit spécifique)', '7 % (نسبة مخفضة)')}</option>
                  <option value={0}>{tr('0 % (Exonéré)', '0 % (معفى)')}</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                  {tr('Unité de vente (C3)', 'وحدة البيع (C3)')}
                </label>
                <select
                  value={newProd.unit}
                  onChange={(e) =>
                    setNewProd({ ...newProd, unit: e.target.value as Product['unit'] })
                  }
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                >
                  <option value="piece">{tr('Pièce (Unité)', 'كعبة (وحدة)')}</option>
                  <option value="kg">{tr('Kilogramme (Vrac / Balance)', 'كيلوغرام (ميزان)')}</option>
                  <option value="meter">{tr('Mètre linéaire (Coupe câble / tuyau)', 'متر خطي (قص كوابل / أنابيب)')}</option>
                  <option value="liter">{tr('Litre (Peinture / Solvant)', 'لتر (دهن / سوائل)')}</option>
                  <option value="pack">{tr('Colis / Coffret / Boîte', 'طرد / علبة / باك')}</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                  {tr('Stock Actuel & Seuil d’Alerte', 'الستوك الحالي وحد التنبيه')}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="0.001"
                    value={newProd.stockQuantity}
                    onChange={(e) =>
                      setNewProd({ ...newProd, stockQuantity: parseFloat(e.target.value) || 0 })
                    }
                    placeholder={tr('Stock', 'الستوك')}
                    className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono"
                  />
                  <input
                    type="number"
                    min="0"
                    value={newProd.alertThreshold}
                    onChange={(e) => {
                      const v = Math.max(0, parseInt(e.target.value, 10) || 0);
                      setNewProd({
                        ...newProd,
                        alertThreshold: v,
                        minStockAlert: v,
                        criticalThreshold: Math.min(newProd.criticalThreshold, v),
                      });
                    }}
                    placeholder={tr('Seuil Alerte', 'حد التنبيه')}
                    className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                  {tr('Seuil Critique (≤ Alerte) & Stock Cible', 'الحد الحرج والمخزون المستهدف')}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min="0"
                    max={newProd.alertThreshold}
                    value={newProd.criticalThreshold}
                    onChange={(e) =>
                      setNewProd({
                        ...newProd,
                        criticalThreshold: Math.max(0, parseInt(e.target.value, 10) || 0),
                      })
                    }
                    placeholder={tr('Critique', 'حرج')}
                    className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono"
                  />
                  <input
                    type="number"
                    min="0"
                    value={newProd.targetStock}
                    onChange={(e) =>
                      setNewProd({
                        ...newProd,
                        targetStock: Math.max(0, parseInt(e.target.value, 10) || 0),
                      })
                    }
                    placeholder={tr('Stock cible', 'المستهدف')}
                    className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono"
                  />
                </div>
              </div>
              <div className="sm:col-span-2 flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div>
                  <span className="font-semibold text-slate-700 dark:text-slate-200 block">
                    {tr('Autoriser le stock négatif (ADMIN)', 'السماح بالمخزون السالب (للمسؤول)')}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {tr('Désactivé par défaut : bloque la vente en rupture.', 'معطّل افتراضياً لمنع البيع عند النفاد.')}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(newProd.allowNegativeStock)}
                  onChange={(e) =>
                    setNewProd({ ...newProd, allowNegativeStock: e.target.checked })
                  }
                  className="w-5 h-5 accent-emerald-600"
                />
              </div>
            </div>

            {/* Aperçu fiscal HT / TVA automatique */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="text-slate-500">
                {tr('Prix HT calculé :', 'السوم HT المحسوب :')}{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {(newProd.priceTTC / (1 + newProd.vatRate / 100)).toFixed(3)} TND
                </strong>
              </span>
              <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                TVA ({newProd.vatRate}%) :{' '}
                {(newProd.priceTTC - newProd.priceTTC / (1 + newProd.vatRate / 100)).toFixed(3)} TND
              </span>
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowAddProductModal(false)}
                className="min-h-[48px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                {tr('Annuler', 'إلغاء')}
              </button>
              <button
                type="submit"
                className="min-h-[48px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
              >
                {tr('Enregistrer la Fiche Produit', 'تسجيل بطاقة المنتوج')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALE S2 / S4 : MOUVEMENT DE STOCK MANUEL MOTIVÉ                     */}
      {/* ===================================================================== */}
      {showAdjustStockModal && selectedProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mouvement de Stock"
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleAdjustSubmit}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-md ds-modal-shadow space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-bold text-base">
                {tr('Mouvement de Stock :', 'حركة ستوك :')} {isAr && selectedProduct.nameAr ? selectedProduct.nameAr : selectedProduct.name}
              </h3>
              <button
                type="button"
                onClick={() => setShowAdjustStockModal(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Nature du mouvement', 'نوعية الحركة')}
                </label>
                <select
                  value={adjustType}
                  onChange={(e) => setAdjustType(e.target.value as StockMovementType)}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-semibold"
                >
                  <option value="RECEPTION">{tr('Réception Marchandise (+)', 'دخول سلعة (+)')}</option>
                  <option value="AJUSTEMENT">{tr('Correction / Inventaire (+)', 'تعديل / جرد (+)')}</option>
                  <option value="CASSE">{tr('Perte / Casse (-)', 'خسارة / تكسير (-)')}</option>
                  <option value="PEREMPTION">{tr('Péremption (-)', 'نهاية صلوحية (-)')}</option>
                  <option value="VOL_PERTE">{tr('Vol / Perte (-)', 'سرقة / ضياع (-)')}</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Quantité', 'الكمية')} ({selectedProduct.unit})
                </label>
                <input
                  type="number"
                  step="0.001"
                  required
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(parseFloat(e.target.value) || 0)}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono font-bold"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-500 block mb-1">
                  {tr('Motif obligatoire (Journal S4)', 'السبب إجباري (سجل S4)')}
                </label>
                <input
                  type="text"
                  required
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAdjustStockModal(false)}
                className="min-h-[48px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                {tr('Annuler', 'إلغاء')}
              </button>
              <button
                type="submit"
                className="min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
              >
                {tr('Valider le Mouvement', 'تأكيد الحركة')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALE : CONTRE-PASSATION D'UN MOUVEMENT (IMMUTABILITÉ SECTION 9.2)   */}
      {/* ===================================================================== */}
      {reversingMovement && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Contre-passer un mouvement"
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-md flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleReverseMovementSubmit}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 w-full max-w-md ds-modal-shadow space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-bold text-base flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-amber-600" />
                <span>{tr('Contre-passer le Mouvement', 'عكس حركة المخزون')}</span>
              </h3>
              <button
                type="button"
                onClick={() => setReversingMovement(null)}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1 font-mono">
              <div className="font-bold text-slate-900 dark:text-slate-100">
                {reversingMovement.productName} [{reversingMovement.type}]
              </div>
              <div className="text-slate-500">
                {tr('Quantité d’origine', 'الكمية الأصلية')}: {reversingMovement.quantity ?? reversingMovement.quantityChange}
              </div>
              <div className="text-amber-600 dark:text-amber-400">
                {tr('Mouvement immuable : une ligne CORRECTION inverse sera ajoutée.', 'الحركة الأصلية تبقى محفوظة ويضاف سجل تصحيح عكسي.')}
              </div>
            </div>

            <div className="text-xs">
              <label className="font-semibold text-slate-500 block mb-1">
                {tr('Motif de la contre-passation (obligatoire)', 'سبب العكس (إجباري)')}
              </label>
              <input
                type="text"
                required
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
                placeholder={tr('Ex: Erreur de saisie quantité lors du BL', 'مثال: خطأ في كمية وصل التسليم')}
                className="w-full min-h-[48px] px-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReversingMovement(null)}
                className="min-h-[48px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                {tr('Annuler', 'إلغاء')}
              </button>
              <button
                type="submit"
                disabled={isReversing}
                className="min-h-[48px] px-5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {isReversing ? tr('Traitement...', 'جاري التنفيذ...') : tr('Créer la Contre-passation', 'تسجيل الحركة العكسية')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
