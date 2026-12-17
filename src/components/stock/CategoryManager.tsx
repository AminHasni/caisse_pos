import React, { useState } from 'react';
import { usePOS } from '../../context/POSContext';
import { Category } from '../../types/pos';
import {
  FolderKanban,
  Plus,
  Edit,
  Trash2,
  ArrowUp,
  ArrowDown,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Layers,
  Package,
  RefreshCw,
  X,
  ArrowRightLeft,
  ShieldCheck,
} from 'lucide-react';

const CATEGORY_COLOR_PRESETS = [
  { id: 'bg-blue-800', labelFr: 'Marine (Outillage)', labelAr: 'أزرق بحري (معدات)', hex: '#1e40af' },
  { id: 'bg-amber-600', labelFr: 'Ambre (Visserie & Vrac)', labelAr: 'كهرماني (براغي)', hex: '#d97706' },
  { id: 'bg-sky-600', labelFr: 'Bleu Azur (Plomberie)', labelAr: 'أزرق سماوي (سباكة)', hex: '#0284c7' },
  { id: 'bg-emerald-600', labelFr: 'Émeraude (Électricité)', labelAr: 'أخضر زمردي (كهرباء)', hex: '#059669' },
  { id: 'bg-indigo-600', labelFr: 'Indigo (Peinture & Serrurerie)', labelAr: 'نيلي (دهن وأقفال)', hex: '#4f46e5' },
  { id: 'bg-orange-600', labelFr: 'Orange (Sécurité & EPI)', labelAr: 'برتقالي (سلامة مهنية)', hex: '#ea580c' },
  { id: 'bg-rose-600', labelFr: 'Rubis (Soudure & Coupe)', labelAr: 'أحمر ياقوتي', hex: '#e11d48' },
  { id: 'bg-teal-600', labelFr: 'Turquoise (Jardin & Irrigation)', labelAr: 'تركواز', hex: '#0d9488' },
  { id: 'bg-slate-800', labelFr: 'Ardoise (Matériaux & Général)', labelAr: 'رمادي داكن', hex: '#1e293b' },
];

const TUNISIAN_VAT_RATES = [
  { rate: 19, labelFr: '19% (Standard / Outillage & Quincaillerie)', labelAr: '19% (أداء عادي / خردوات)' },
  { rate: 13, labelFr: '13% (Intermédiaire / Équipements & Services)', labelAr: '13% (نسبة متوسطة)' },
  { rate: 7, labelFr: '7% (Réduit / Articles spécifiques)', labelAr: '7% (نسبة مخفضة)' },
  { rate: 0, labelFr: '0% (Exonéré / Export & Pro)', labelAr: '0% (معفى)' },
];

interface CategoryManagerProps {
  onSelectCategoryForCatalog?: (categoryId: string) => void;
  onCloseModal?: () => void;
  isModal?: boolean;
}

export const CategoryManager: React.FC<CategoryManagerProps> = ({
  onSelectCategoryForCatalog,
  onCloseModal,
  isModal = false,
}) => {
  const {
    locale,
    categories,
    products,
    addCategory,
    updateCategory,
    deleteCategory,
    reorderCategory,
    updateProduct,
    currentUser,
    verifyManagerPin,
  } = usePOS();

  const isAr = locale === 'ar';
  const tr = (fr: string, ar: string) => (isAr ? ar : fr);

  // Form state for create/edit
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [nameFr, setNameFr] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [selectedColor, setSelectedColor] = useState('bg-blue-800');
  const [defaultVatRate, setDefaultVatRate] = useState<number>(19);
  const [description, setDescription] = useState('');
  const [applyVatToExistingProducts, setApplyVatToExistingProducts] = useState(false);

  // Deletion & Reassignment state
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState<string>('');
  const [managerPin, setManagerPin] = useState<string>('');

  // Feedback banner
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setFeedback({ type, message });
    setTimeout(() => setFeedback(null), 4000);
  };

  const resetForm = () => {
    setEditingCategory(null);
    setNameFr('');
    setNameAr('');
    setSelectedColor('bg-blue-800');
    setDefaultVatRate(19);
    setDescription('');
    setApplyVatToExistingProducts(false);
  };

  const handleStartEdit = (cat: Category) => {
    if (cat.id === 'cat_all') return;
    setEditingCategory(cat);
    setNameFr(cat.name);
    setNameAr(cat.nameAr || '');
    setSelectedColor(cat.color || 'bg-blue-800');
    setDefaultVatRate(cat.defaultVatRate ?? 19);
    setDescription(cat.description || '');
    setApplyVatToExistingProducts(false);
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNameFr = nameFr.trim();
    if (!cleanNameFr) {
      showToast(
        tr('Veuillez saisir le nom du rayon en français.', 'الرجاء إدخال اسم الصنف بالفرنسية.'),
        'error'
      );
      return;
    }

    const duplicate = categories.find(
      (c) =>
        c.id !== editingCategory?.id &&
        c.name.trim().toLowerCase() === cleanNameFr.toLowerCase()
    );
    if (duplicate) {
      showToast(
        tr(
          `Un rayon nommé « ${cleanNameFr} » existe déjà dans le catalogue.`,
          `يوجد صنف بنفس الاسم « ${cleanNameFr} » في الكاتالوج.`
        ),
        'error'
      );
      return;
    }

    if (editingCategory) {
      updateCategory(editingCategory.id, {
        name: cleanNameFr,
        nameAr: nameAr.trim() || undefined,
        color: selectedColor,
        defaultVatRate,
        description: description.trim() || undefined,
      });

      // Optionally cascade default VAT rate to all products in this category
      if (applyVatToExistingProducts) {
        const catProducts = products.filter((p) => p.categoryId === editingCategory.id);
        catProducts.forEach((prod) => {
          const newHT = Number((prod.priceTTC / (1 + defaultVatRate / 100)).toFixed(3));
          updateProduct(prod.id, {
            vatRate: defaultVatRate,
            priceHT: newHT,
          });
        });
        showToast(
          tr(
            `Rayon « ${cleanNameFr} » mis à jour + TVA ${defaultVatRate}% appliquée à ${catProducts.length} produit(s).`,
            `تم تحيين الصنف « ${cleanNameFr} » وتطبيق أداء ${defaultVatRate}% على ${catProducts.length} سلعة.`
          )
        );
      } else {
        showToast(
          tr(
            `Rayon « ${cleanNameFr} » mis à jour avec succès.`,
            `تم تحيين الصنف « ${cleanNameFr} » بنجاح.`
          )
        );
      }
      resetForm();
    } else {
      const created = addCategory({
        name: cleanNameFr,
        nameAr: nameAr.trim() || undefined,
        color: selectedColor,
        defaultVatRate,
        description: description.trim() || undefined,
        active: true,
      });
      showToast(
        tr(
          `Nouveau rayon « ${created.name} » créé et disponible sur l'écran Caisse.`,
          `تمت إضافة الصنف الجديد « ${created.name} » وهو متوفر الآن في شاشة الصندوق.`
        )
      );
      resetForm();
    }
  };

  const openDeleteDialog = (cat: Category) => {
    if (cat.id === 'cat_all') return;
    const fallbackCategories = categories.filter((c) => c.id !== 'cat_all' && c.id !== cat.id);
    setCategoryToDelete(cat);
    setReassignTargetId(fallbackCategories[0]?.id || '');
    setManagerPin('');
  };

  const handleConfirmDelete = (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryToDelete) return;

    const needsPin = currentUser?.role === 'caissier';
    if (needsPin) {
      const approved = verifyManagerPin(
        managerPin,
        `Suppression du rayon ${categoryToDelete.name}`
      );
      if (!approved) {
        showToast(
          tr(
            'Code PIN Administrateur invalide. Suppression refusée.',
            'الرقم السري للمسؤول غير صحيح. تم رفض الحذف.'
          ),
          'error'
        );
        return;
      }
    }

    const res = deleteCategory(categoryToDelete.id, reassignTargetId || undefined);
    if (!res.success) {
      showToast(res.message, 'error');
      return;
    }

    showToast(res.message, 'success');
    if (editingCategory?.id === categoryToDelete.id) {
      resetForm();
    }
    setCategoryToDelete(null);
  };

  // Global Category KPIs
  const customCategories = categories.filter((c) => c.id !== 'cat_all');
  const activeProducts = products.filter((p) => p.active !== false);
  const orphanProducts = activeProducts.filter(
    (p) => !categories.some((c) => c.id === p.categoryId)
  );

  return (
    <div className="space-y-6">
      {/* En-tête si affiché en fenêtre modale */}
      {isModal && (
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <FolderKanban className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[11px] font-mono uppercase tracking-widest text-emerald-600 dark:text-emerald-400 font-bold">
                {tr('ORGANISATION DU CATALOGUE & RAYONS MAGASIN', 'تنظيم الكاتالوج وأصناف المغازة')}
              </span>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {tr(
                  'Gestionnaire des Catégories, Ordre Tactile & TVA par Rayon',
                  'إدارة الأصناف، الترتيب اللمسي ونسب الأداء TVA'
                )}
              </h2>
            </div>
          </div>
          {onCloseModal && (
            <button
              type="button"
              onClick={onCloseModal}
              className="min-w-[48px] min-h-[48px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 ds-transition"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      )}

      {/* Toast Notification */}
      {feedback && (
        <div
          className={`min-h-[48px] px-4 py-3 rounded-xl text-xs font-semibold flex items-center justify-between gap-3 ds-card-shadow ${
            feedback.type === 'error'
              ? 'bg-rose-600 text-white'
              : 'bg-emerald-600 text-white'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 hover:bg-white/20 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 3 Cartes de synthèse Rayons & Intégrité Référentielle */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 tabular-nums">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 ds-card-shadow">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
            <span className="font-medium">
              {tr('Rayons / Catégories Configurés', 'الأصناف المبرمجة في الصندوق')}
            </span>
            <FolderKanban className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-slate-900 dark:text-slate-100">
            {customCategories.length}{' '}
            <span className="text-xs font-normal text-slate-500">
              {tr('rayons actifs (+ vue « Tous »)', 'أصناف نشطة (+ عرض « الكل »)')}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 ds-card-shadow">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
            <span className="font-medium">
              {tr('Répartition des Références Actives', 'توزيع السلع النشطة')}
            </span>
            <Package className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400">
            {activeProducts.length}{' '}
            <span className="text-xs font-normal text-slate-500">
              {tr('articles rattachés aux rayons', 'سلعة مرتبطة بالأصناف')}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 ds-card-shadow">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
            <span className="font-medium">
              {tr('Intégrité Référentielle Catalogue', 'سلامة ترابط الكاتالوج')}
            </span>
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 mt-1">
            {orphanProducts.length === 0 ? (
              <>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                <span>
                  {tr('100% Conforme (0 produit orphelin)', '100% سليم (0 سلعة بدون صنف)')}
                </span>
              </>
            ) : (
              <>
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                <span className="text-amber-600 dark:text-amber-400">
                  {orphanProducts.length} {tr('produit(s) non classé(s)', 'سلعة غير مصنفة')}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Grille Principale : Formulaire Création/Édition (Gauche) + Liste & Ordonnancement (Droite) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* COLONNE GAUCHE (5 col) : Formulaire Création / Modification d'un Rayon */}
        <form
          onSubmit={handleSubmitForm}
          className="lg:col-span-5 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 ds-card-shadow space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-bold">
                {editingCategory
                  ? tr('MODIFICATION DU RAYON', 'تعديل الصنف')
                  : tr('NOUVEAU RAYON MAGASIN', 'إضافة صنف جديد')}
              </span>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {editingCategory
                  ? `${tr('Éditer', 'تعديل')} « ${editingCategory.name} »`
                  : tr('Créer une Catégorie Produits', 'إنشاء صنف سلع جديد')}
              </h3>
            </div>
            {editingCategory && (
              <button
                type="button"
                onClick={resetForm}
                className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                {tr('Annuler', 'إلغاء')}
              </button>
            )}
          </div>

          <div className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {tr('Intitulé du Rayon (Français) *', 'اسم الصنف (بالفرنسية) *')}
              </label>
              <input
                type="text"
                required
                placeholder={tr(
                  'Ex: Produits Laitiers & Crèmerie',
                  'مثال: Produits Laitiers & Crèmerie'
                )}
                value={nameFr}
                onChange={(e) => setNameFr(e.target.value)}
                className="w-full min-h-[48px] px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {tr('Intitulé Bilingue (Arabe Tunisien)', 'اسم الصنف (بالعربية)')}
              </label>
              <input
                type="text"
                dir="rtl"
                placeholder="مثال: أجبان وحليب ومشتقاته"
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                className="w-full min-h-[48px] px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {tr('Taux de TVA Tunisien par Défaut', 'نسبة الأداء على القيمة المضافة TVA الافتراضية')}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {TUNISIAN_VAT_RATES.map((v) => {
                  const active = defaultVatRate === v.rate;
                  return (
                    <button
                      key={v.rate}
                      type="button"
                      onClick={() => setDefaultVatRate(v.rate)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-start text-xs font-semibold ds-transition flex items-center justify-between ${
                        active
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-emerald-500'
                      }`}
                    >
                      <span className="truncate">{isAr ? v.labelAr : v.labelFr}</span>
                      <span className="font-mono font-bold ms-1 shrink-0">{v.rate}%</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Option d'application en lot de la TVA lors d'une modification */}
            {editingCategory && (
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={applyVatToExistingProducts}
                  onChange={(e) => setApplyVatToExistingProducts(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-emerald-600 rounded"
                />
                <span className="text-amber-900 dark:text-amber-200 font-medium leading-snug">
                  {tr(
                    `Appliquer automatiquement la TVA ${defaultVatRate}% à tous les produits déjà rattachés à ce rayon (recalcul du HT à TTC constant).`,
                    `تطبيق نسبة TVA ${defaultVatRate}% آلياً على جميع السلع الموجودة في هذا الصنف.`
                  )}
                </span>
              </label>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Couleur Distinctive du Rayon', 'اللون المميز للصنف')}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {CATEGORY_COLOR_PRESETS.map((preset) => {
                  const isSelected = selectedColor === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setSelectedColor(preset.id)}
                      className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ds-transition ${
                        isSelected
                          ? 'border-slate-900 dark:border-white bg-slate-100 dark:bg-slate-800 font-bold'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-full shrink-0 ${preset.id}`}
                        style={{ backgroundColor: preset.hex }}
                      />
                      <span className="truncate text-[11px]">
                        {isAr ? preset.labelAr : preset.labelFr.split(' ')[0]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {tr('Description / Note Interne du Rayon', 'وصف الصنف / ملاحظة داخلية')}
              </label>
              <input
                type="text"
                placeholder={tr(
                  'Ex: Rayon réfrigéré +4°C, contrôle DLC quotidien...',
                  'مثال: جناح مبرد +4 درجات، مراقبة تاريخ الصلوحية يومياً...'
                )}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full min-h-[48px] px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] px-5 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 ds-card-shadow ds-transition"
          >
            {editingCategory ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {tr('Enregistrer les Modifications du Rayon', 'حفظ التغييرات على الصنف')}
                </span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" />
                <span>{tr('Ajouter le Rayon au Catalogue', 'إضافة الصنف إلى الكاتالوج')}</span>
              </>
            )}
          </button>
        </form>

        {/* COLONNE DROITE (7 col) : Liste des Rayons, Statistiques & Réorganisation Tactile */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 ds-card-shadow overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60 dark:bg-slate-950/50">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {tr(
                  'Ordre d’Affichage Caisse & Valorisation par Rayon',
                  'ترتيب العرض في الصندوق وقيمة المخزون لكل صنف'
                )}
              </h3>
              <p className="text-xs text-slate-500">
                {tr(
                  'Utilisez les flèches ↑ ↓ pour prioriser les rayons les plus vendus sur l’écran tactile du caissier.',
                  'استعمل الأسهم ↑ ↓ لترتيب الأصناف الأكثر مبيعاً في شاشة القباضة.'
                )}
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {categories.map((cat, idx) => {
              const isSystemAll = cat.id === 'cat_all';
              const catProducts = isSystemAll
                ? activeProducts
                : activeProducts.filter((p) => p.categoryId === cat.id);
              const totalUnits = catProducts.reduce(
                (sum, p) => sum + Math.max(0, p.stockQuantity),
                0
              );
              const totalValueTTC = catProducts.reduce(
                (sum, p) => sum + Math.max(0, p.stockQuantity) * p.priceTTC,
                0
              );
              const lowStockCount = catProducts.filter(
                (p) => p.stockQuantity <= p.minStockAlert
              ).length;
              const isBeingEdited = editingCategory?.id === cat.id;

              return (
                <div
                  key={cat.id}
                  className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ds-transition ${
                    isBeingEdited
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/30'
                      : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                  }`}
                >
                  {/* Infos Rayon */}
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <div
                      className={`w-11 h-11 rounded-2xl ${
                        cat.color || 'bg-emerald-600'
                      } text-white flex items-center justify-center font-mono font-bold text-xs shrink-0 shadow-xs`}
                    >
                      {isSystemAll ? 'ALL' : `#${idx}`}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                          {cat.name}
                        </span>
                        {cat.nameAr && (
                          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                            · {cat.nameAr}
                          </span>
                        )}
                        {isSystemAll && (
                          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                            {tr('Système Verrouillé', 'صنف نظام محمي')}
                          </span>
                        )}
                        {!isSystemAll && cat.defaultVatRate !== undefined && (
                          <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                            · TVA {cat.defaultVatRate}%
                          </span>
                        )}
                      </div>

                      {cat.description && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {cat.description}
                        </p>
                      )}

                      {/* Métriques Tabulaires du Rayon */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 mt-1.5">
                        <span>
                          <strong className="text-slate-900 dark:text-slate-200">
                            {catProducts.length}
                          </strong>{' '}
                          {tr('réf.', 'سلعة')}
                        </span>
                        <span>·</span>
                        <span>
                          {tr('Stock:', 'الكمية:')} <strong>{Number(totalUnits.toFixed(2))}</strong>
                        </span>
                        <span>·</span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                          {totalValueTTC.toFixed(3)} TND
                        </span>
                        {lowStockCount > 0 && !isSystemAll && (
                          <>
                            <span>·</span>
                            <span className="text-amber-600 dark:text-amber-400 font-semibold">
                              {lowStockCount} {tr('en alerte', 'نقص مخزون')}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Actions Tactiles (Ordonnancement, Filtre, Édition, Suppression sécurisée) */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onSelectCategoryForCatalog && (
                      <button
                        type="button"
                        onClick={() => onSelectCategoryForCatalog(isSystemAll ? 'all' : cat.id)}
                        className="min-h-[44px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-slate-700 dark:text-slate-200 text-xs font-semibold ds-transition"
                      >
                        {tr('Voir Produits', 'عرض السلع')}
                      </button>
                    )}

                    {!isSystemAll && (
                      <>
                        <button
                          type="button"
                          disabled={idx <= 1}
                          title={tr('Monter ce rayon', 'تحريك للأعلى')}
                          onClick={() => reorderCategory(cat.id, 'up')}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-300 hover:border-emerald-600 disabled:opacity-35 disabled:pointer-events-none ds-transition"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          disabled={idx === categories.length - 1}
                          title={tr('Descendre ce rayon', 'تحريك للأسفل')}
                          onClick={() => reorderCategory(cat.id, 'down')}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-300 hover:border-emerald-600 disabled:opacity-35 disabled:pointer-events-none ds-transition"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          title={tr('Modifier ce rayon', 'تعديل الصنف')}
                          onClick={() => handleStartEdit(cat)}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-300 hover:border-emerald-600 hover:text-emerald-600 ds-transition"
                        >
                          <Edit className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          title={tr('Supprimer ou fusionner ce rayon', 'حذف أو دمج الصنف')}
                          onClick={() => openDeleteDialog(cat)}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-300 hover:border-rose-600 hover:text-rose-600 ds-transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Modale de Suppression Sécurisée avec Réaffectation Automatique des Produits (Intégrité Référentielle) */}
      {categoryToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmDelete}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-5 ds-card-shadow"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[11px] font-mono uppercase tracking-wider text-rose-600 dark:text-rose-400 font-bold">
                    {tr('PROTECTION D’INTÉGRITÉ RÉFÉRENTIELLE', 'حماية ترابط المخزون')}
                  </span>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {tr('Supprimer le rayon', 'حذف الصنف')} « {categoryToDelete.name} »
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCategoryToDelete(null)}
                className="min-w-[42px] min-h-[42px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(() => {
              const attachedProducts = products.filter(
                (p) => p.categoryId === categoryToDelete.id
              );
              const availableTargets = categories.filter(
                (c) => c.id !== 'cat_all' && c.id !== categoryToDelete.id
              );

              return (
                <div className="space-y-4">
                  {attachedProducts.length > 0 ? (
                    <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-3">
                      <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                        <ArrowRightLeft className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold">
                            {tr(
                              `${attachedProducts.length} produit(s) sont actuellement rattachés à ce rayon.`,
                              `يوجد ${attachedProducts.length} سلع مرتبطة حالياً بهذا الصنف.`
                            )}
                          </p>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-amber-950 dark:text-amber-100 mb-1">
                          {tr('Rayon de destination (Transfert automatique) *', 'الصنف البديل لنقل السلع *')}
                        </label>
                        <select
                          required
                          value={reassignTargetId}
                          onChange={(e) => setReassignTargetId(e.target.value)}
                          className="w-full min-h-[48px] px-3.5 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-xl text-xs font-semibold"
                        >
                          {availableTargets.map((target) => (
                            <option key={target.id} value={target.id}>
                              {target.name} {target.nameAr ? `(${target.nameAr})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                      {tr(
                        'Aucun produit n’est rattaché à ce rayon. Il peut être supprimé immédiatement sans impact sur le stock.',
                        'لا توجد أي سلعة مرتبطة بهذا الصنف. يمكن حذفه فوراً دون تأثير على المخزون.'
                      )}
                    </p>
                  )}

                  {currentUser?.role === 'caissier' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-amber-600" />
                        <span>
                          {tr(
                            'Autorisation Administrateur requise (Code PIN requis)',
                            'مطلوب ترخيص المسؤول (الرمز السري مطلوب)'
                          )}
                        </span>
                      </label>
                      <input
                        type="password"
                        required
                        placeholder="••••"
                        value={managerPin}
                        onChange={(e) => setManagerPin(e.target.value)}
                        className="w-full min-h-[48px] px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-center font-mono text-base tracking-widest"
                      />
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setCategoryToDelete(null)}
                className="min-h-[48px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold"
              >
                {tr('Annuler', 'إلغاء')}
              </button>
              <button
                type="submit"
                className="min-h-[48px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-2 ds-card-shadow"
              >
                <Trash2 className="w-4 h-4" />
                <span>
                  {tr('Confirmer la Suppression', 'تأكيد الحذف والنقل')}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
