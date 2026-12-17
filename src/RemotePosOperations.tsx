import { useCallback, useEffect, useMemo, useState } from 'react';

type ApiResult = { ok: boolean; data?: any; error?: string; code?: string };
type ApiRequest = (path: string, options?: { method?: string; body?: unknown }) => Promise<ApiResult>;
type RemoteProduct = {
  id: string;
  name: string;
  barcode: string;
  price_ttc: number | string;
  stock_quantity: number | string;
  is_stock_tracked: boolean | number;
};
type CurrentShift = {
  id: string;
  state: string;
  expected_cash_millimes: number | string;
  register_code: string;
};

interface RemotePosOperationsProps {
  request: ApiRequest;
  role: 'admin' | 'caissier';
  terminalId: string;
  posNumber: number;
}

const TABS = [
  { id: 'cashier', label: 'Caisse' },
  { id: 'stock', label: 'Stock' },
  { id: 'reports', label: 'Rapports' },
] as const;

type TabId = (typeof TABS)[number]['id'];

function responseData<T>(result: ApiResult): T | undefined {
  return result.data?.data as T | undefined;
}

function currency(millimes: number | string | undefined) {
  const amount = Number(millimes || 0) / 1000;
  return `${amount.toFixed(3)} TND`;
}

export default function RemotePosOperations({
  request,
  role,
  terminalId,
  posNumber,
}: RemotePosOperationsProps) {
  const [tab, setTab] = useState<TabId>('cashier');
  const [products, setProducts] = useState<RemoteProduct[]>([]);
  const [shift, setShift] = useState<CurrentShift | null>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'check' | 'other'>('cash');
  const [openingFloat, setOpeningFloat] = useState('0');
  const [countedCash, setCountedCash] = useState('0');
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [adjustmentProductId, setAdjustmentProductId] = useState('');
  const [adjustmentQuantity, setAdjustmentQuantity] = useState('');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [movements, setMovements] = useState<Array<Record<string, unknown>>>([]);
  const [report, setReport] = useState<unknown>(null);
  const [reportFrom, setReportFrom] = useState(new Date().toISOString().slice(0, 10));
  const [reportTo, setReportTo] = useState(new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const productsById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const cartTotal = useMemo(
    () => Object.entries(cart).reduce((sum, [productId, quantity]) => {
      const product = productsById.get(productId);
      return sum + (product ? Math.round(Number(product.price_ttc) * 1000) * quantity : 0);
    }, 0),
    [cart, productsById]
  );

  const loadProducts = useCallback(async () => {
    const result = await request('/api/v1/catalog/products?limit=500');
    if (!result.ok) throw new Error(result.error || 'Impossible de charger les produits.');
    const data = responseData<RemoteProduct[]>(result);
    if (!Array.isArray(data)) throw new Error('Réponse produits invalide.');
    setProducts(data);
  }, [request]);

  const loadShift = useCallback(async () => {
    const result = await request('/api/v1/pos/shifts/current');
    if (!result.ok) throw new Error(result.error || 'Impossible de charger la session de caisse.');
    setShift(responseData<CurrentShift | null>(result) || null);
  }, [request]);

  const refresh = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      await loadProducts();
      if (tab === 'cashier') await loadShift();
      if (tab === 'stock') {
        const result = await request('/api/v1/pos/stock/movements?limit=100');
        if (!result.ok) throw new Error(result.error || 'Impossible de charger les mouvements de stock.');
        const data = responseData<Array<Record<string, unknown>>>(result);
        if (!Array.isArray(data)) throw new Error('Réponse des mouvements invalide.');
        setMovements(data);
      }
      if (tab === 'reports' && role === 'admin') {
        const result = await request(`/api/v1/pos/reports/daily?from=${reportFrom}&to=${reportTo}`);
        if (!result.ok) throw new Error(result.error || 'Impossible de charger le rapport.');
        setReport(responseData(result));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Erreur lors du chargement.');
    } finally {
      setBusy(false);
    }
  }, [loadProducts, loadShift, request, tab, role, reportFrom, reportTo]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  function addToCart(productId: string) {
    setCart((current) => ({ ...current, [productId]: (current[productId] || 0) + 1 }));
    setSuccess('');
  }

  async function openShift(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await request('/api/v1/pos/shifts/open', {
        method: 'POST',
        body: { terminalId, openingFloat: Number(openingFloat) },
      });
      if (!result.ok) throw new Error(result.error || 'Ouverture de caisse refusée.');
      await loadShift();
      setSuccess('Session de caisse ouverte.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Ouverture de caisse impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function submitSale() {
    if (!shift || Object.keys(cart).length === 0) return;
    const key = idempotencyKey || window.crypto.randomUUID();
    setIdempotencyKey(key);
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await request('/api/v1/pos/sales', {
        method: 'POST',
        body: {
          idempotencyKey: key,
          shiftId: shift.id,
          terminalId,
          posNumber,
          paymentMethod,
          items: Object.entries(cart).map(([productId, quantity]) => ({ productId, quantity })),
        },
      });
      if (!result.ok) throw new Error(result.error || 'Vente refusée.');
      const sale = responseData<{ receiptNumber?: string; totalMillimes?: number }>(result);
      setCart({});
      setIdempotencyKey(null);
      setSuccess(`Vente enregistrée${sale?.receiptNumber ? ` · Ticket ${sale.receiptNumber}` : ''}.`);
      await Promise.all([loadProducts(), loadShift()]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enregistrement de la vente impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function closeShift() {
    if (!shift) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await request(`/api/v1/pos/shifts/${encodeURIComponent(shift.id)}/close`, {
        method: 'POST',
        body: { countedCash: Number(countedCash) },
      });
      if (!result.ok) throw new Error(result.error || 'Clôture de caisse refusée.');
      setShift(null);
      setCart({});
      setSuccess('Session de caisse clôturée.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Clôture de caisse impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function adjustStock(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await request('/api/v1/pos/stock/adjustments', {
        method: 'POST',
        body: {
          productId: adjustmentProductId,
          quantityChange: Number(adjustmentQuantity),
          reason: adjustmentReason,
        },
      });
      if (!result.ok) throw new Error(result.error || 'Ajustement refusé.');
      setAdjustmentQuantity('');
      setAdjustmentReason('');
      await refresh();
      setSuccess('Ajustement de stock enregistré.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Ajustement de stock impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function loadReport(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await request(`/api/v1/pos/reports/daily?from=${reportFrom}&to=${reportTo}`);
      if (!result.ok) throw new Error(result.error || 'Impossible de charger le rapport.');
      setReport(responseData(result));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chargement du rapport impossible.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <nav className="flex flex-wrap gap-2" aria-label="Opérations POS">
        {TABS.filter((item) => role === 'admin' || item.id === 'cashier').map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === item.id ? 'bg-blue-700 text-white' : 'bg-white text-slate-700'}`}
          >
            {item.label}
          </button>
        ))}
        <button onClick={() => void refresh()} disabled={busy} className="ml-auto rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm">
          Actualiser
        </button>
      </nav>

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {success && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{success}</p>}

      {tab === 'cashier' && (
        <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
          <section className="space-y-4 rounded-xl bg-white p-4 shadow-sm">
            <h2 className="text-lg font-bold">Vente</h2>
            {!shift ? (
              <form onSubmit={openShift} className="flex flex-wrap items-end gap-3">
                <label className="text-sm">Fond de caisse (TND)
                  <input required type="number" min="0" step="0.001" value={openingFloat} onChange={(event) => setOpeningFloat(event.target.value)} className="mt-1 block rounded-md border border-slate-300 px-3 py-2" />
                </label>
                <button disabled={busy} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Ouvrir la caisse</button>
                <p className="w-full text-xs text-slate-500">Terminal : {terminalId}</p>
              </form>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-sm">
                  <span>Session {shift.register_code} · {shift.state}</span>
                  <span>Espèces attendues : {currency(shift.expected_cash_millimes)}</span>
                </div>
                <div className="max-h-72 overflow-auto divide-y divide-slate-100">
                  {products.map((product) => (
                    <div key={product.id} className="flex items-center justify-between gap-3 py-2">
                      <div>
                        <p className="font-medium">{product.name}</p>
                        <p className="text-xs text-slate-500">{product.barcode} · {Number(product.price_ttc).toFixed(3)} TND · stock {product.stock_quantity}</p>
                      </div>
                      <button onClick={() => addToCart(product.id)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">Ajouter</button>
                    </div>
                  ))}
                  {products.length === 0 && <p className="py-6 text-center text-sm text-slate-500">Aucun produit actif.</p>}
                </div>
              </>
            )}
          </section>

          <section className="space-y-4 rounded-xl bg-white p-4 shadow-sm">
            <h2 className="text-lg font-bold">Panier</h2>
            {Object.entries(cart).map(([productId, quantity]) => {
              const product = productsById.get(productId);
              if (!product) return null;
              return (
                <div key={productId} className="flex items-center justify-between gap-3 border-b border-slate-100 py-2">
                  <span className="min-w-0 flex-1 truncate">{product.name}</span>
                  <input aria-label={`Quantité ${product.name}`} type="number" min="0.001" step="0.001" value={quantity} onChange={(event) => {
                    const next = Number(event.target.value);
                    setCart((current) => {
                      const updated = { ...current };
                      if (next > 0) updated[productId] = next;
                      else delete updated[productId];
                      return updated;
                    });
                  }} className="w-24 rounded-md border border-slate-300 px-2 py-1" />
                  <button onClick={() => setCart((current) => {
                    const updated = { ...current };
                    delete updated[productId];
                    return updated;
                  })} className="text-sm text-red-700">Retirer</button>
                </div>
              );
            })}
            <p className="text-right text-lg font-bold">Total : {currency(cartTotal)}</p>
            <label className="block text-sm">Paiement
              <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as typeof paymentMethod)} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2">
                <option value="cash">Espèces</option><option value="card">Carte</option><option value="check">Chèque</option><option value="other">Autre</option>
              </select>
            </label>
            <button disabled={busy || !shift || Object.keys(cart).length === 0} onClick={() => void submitSale()} className="w-full rounded-lg bg-blue-700 px-4 py-3 font-semibold text-white disabled:opacity-50">
              {busy ? 'Enregistrement…' : 'Valider la vente'}
            </button>
            {shift && (
              <div className="flex items-end gap-2 border-t border-slate-100 pt-4">
                <label className="flex-1 text-sm">Espèces comptées (TND)
                  <input type="number" min="0" step="0.001" value={countedCash} onChange={(event) => setCountedCash(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2" />
                </label>
                <button disabled={busy} onClick={() => void closeShift()} className="rounded-lg border border-red-300 px-4 py-2 text-sm text-red-700 disabled:opacity-50">Clôturer</button>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'stock' && role === 'admin' && (
        <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
          <section className="rounded-xl bg-white p-4 shadow-sm">
            <h2 className="mb-4 text-lg font-bold">Ajuster le stock</h2>
            <form onSubmit={adjustStock} className="space-y-3">
              <label className="block text-sm">Produit
                <select required value={adjustmentProductId} onChange={(event) => setAdjustmentProductId(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2">
                  <option value="">Choisir un produit</option>
                  {products.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.stock_quantity}</option>)}
                </select>
              </label>
              <label className="block text-sm">Variation (positive ou négative)
                <input required type="number" step="0.001" value={adjustmentQuantity} onChange={(event) => setAdjustmentQuantity(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2" />
              </label>
              <label className="block text-sm">Motif
                <input required maxLength={255} value={adjustmentReason} onChange={(event) => setAdjustmentReason(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2" />
              </label>
              <button disabled={busy} className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-50">Enregistrer l’ajustement</button>
            </form>
          </section>
          <section className="overflow-auto rounded-xl bg-white p-4 shadow-sm">
            <h2 className="mb-4 text-lg font-bold">Mouvements récents</h2>
            <table className="w-full min-w-[500px] text-left text-sm">
              <thead><tr className="text-xs uppercase text-slate-500"><th className="py-2">Date</th><th>Produit</th><th>Écart</th><th>Motif</th></tr></thead>
              <tbody>{movements.map((movement) => <tr key={String(movement.id)} className="border-t border-slate-100"><td className="py-2">{String(movement.timestamp)}</td><td>{String(movement.product_name)}</td><td>{String(movement.quantity_change)}</td><td>{String(movement.reason)}</td></tr>)}</tbody>
            </table>
          </section>
        </div>
      )}

      {tab === 'reports' && role === 'admin' && (
        <section className="space-y-4 rounded-xl bg-white p-4 shadow-sm">
          <h2 className="text-lg font-bold">Rapport des ventes</h2>
          <form onSubmit={loadReport} className="flex flex-wrap items-end gap-3">
            <label className="text-sm">Du<input required type="date" value={reportFrom} onChange={(event) => setReportFrom(event.target.value)} className="mt-1 block rounded-md border border-slate-300 px-3 py-2" /></label>
            <label className="text-sm">Au<input required type="date" value={reportTo} onChange={(event) => setReportTo(event.target.value)} className="mt-1 block rounded-md border border-slate-300 px-3 py-2" /></label>
            <button disabled={busy} className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-50">Générer</button>
          </form>
          <pre className="overflow-auto rounded-lg bg-slate-900 p-4 text-xs text-slate-100">{report ? JSON.stringify(report, null, 2) : 'Aucun rapport chargé.'}</pre>
        </section>
      )}
    </div>
  );
}
