import { useEffect, useState } from 'react';
import RemotePosOperations from './RemotePosOperations';

type ResourceName = 'products' | 'categories' | 'customers' | 'suppliers';
type ApiUser = { id: string; name: string; role: 'admin' | 'caissier' };
type ApiResult = { ok: boolean; status?: number; data?: any; error?: string; code?: string };

interface DesktopBridge {
  apiLogin(credentials: { identifier: string; password: string }): Promise<ApiResult & { user?: ApiUser }>;
  apiRestoreSession?(): Promise<ApiResult & { user?: ApiUser }>;
  apiBootstrap(credentials: { name: string; username: string; email?: string; password: string; adminUserId?: string }, setupToken: string): Promise<ApiResult>;
  apiRequest(path: string, options?: { method?: string; body?: unknown }): Promise<ApiResult>;
  apiLogout(): Promise<ApiResult>;
  getTerminalBinding(): Promise<{ terminalId: string; posNumber: number }>;
}

declare global {
  interface Window {
    electronDesktop?: DesktopBridge;
  }
}

const RESOURCE_LABELS: Record<ResourceName, string> = {
  products: 'Produits',
  categories: 'Catégories',
  customers: 'Clients',
  suppliers: 'Fournisseurs',
};

const RESOURCE_FIELDS: Record<ResourceName, Array<{ key: string; label: string; type?: string }>> = {
  products: [
    { key: 'barcode', label: 'Code-barres' },
    { key: 'name', label: 'Nom' },
    { key: 'category_id', label: 'ID catégorie' },
    { key: 'price_ht', label: 'Prix HT', type: 'number' },
  ],
  categories: [{ key: 'name', label: 'Nom' }],
  customers: [
    { key: 'name', label: 'Nom' },
    { key: 'phone', label: 'Téléphone' },
    { key: 'email', label: 'E-mail' },
  ],
  suppliers: [
    { key: 'name', label: 'Nom' },
    { key: 'contact_name', label: 'Contact' },
    { key: 'phone', label: 'Téléphone' },
  ],
};

export default function RemoteApp() {
  const [user, setUser] = useState<ApiUser | null>(null);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [setupMode, setSetupMode] = useState(false);
  const [setupToken, setSetupToken] = useState('');
  const [setupName, setSetupName] = useState('');
  const [setupUsername, setSetupUsername] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupAdminId, setSetupAdminId] = useState('');
  const [resource, setResource] = useState<ResourceName>('products');
  const [section, setSection] = useState<'catalog' | 'operations'>('catalog');
  const [terminalBinding, setTerminalBinding] = useState({ terminalId: 'TERM-C01', posNumber: 1 });
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [form, setForm] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [isRestoringSession, setIsRestoringSession] = useState(true);
  const [error, setError] = useState('');

  const bridge = window.electronDesktop;

  useEffect(() => {
    if (bridge?.getTerminalBinding) {
      void bridge.getTerminalBinding().then((binding) => {
        if (binding.terminalId && Number.isFinite(binding.posNumber)) setTerminalBinding(binding);
      }).catch((cause) => {
        setError(cause instanceof Error ? cause.message : 'Configuration du terminal indisponible.');
      });
    }
  }, [bridge]);

  async function loadResource(target: ResourceName) {
    if (!bridge) return;
    setBusy(true);
    setError('');
    try {
      const result = await bridge.apiRequest(`/api/v1/catalog/${target}?limit=200`);
      if (!result.ok) throw new Error(result.error || 'API indisponible.');
      const payload = result.data?.data;
      setRows(Array.isArray(payload) ? payload : []);
    } catch (cause) {
      setRows([]);
      setError(cause instanceof Error ? cause.message : 'Impossible de charger les données.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!bridge?.apiRestoreSession) {
      setIsRestoringSession(false);
      return;
    }
    let active = true;
    void bridge.apiRestoreSession().then(async (result) => {
      if (!active) return;
      if (!result.ok || !result.user) {
        if (result.code !== 'NO_STORED_SESSION') {
          setError(result.error || 'La session précédente n’a pas pu être rétablie.');
        }
        return;
      }
      setUser(result.user);
      setError('');
      const catalog = await bridge.apiRequest('/api/v1/catalog/products?limit=200');
      if (!active) return;
      if (!catalog.ok) {
        setError(catalog.error || 'Session rétablie, mais le catalogue est indisponible.');
        return;
      }
      const payload = catalog.data?.data;
      setRows(Array.isArray(payload) ? payload : []);
    }).catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Reconnexion impossible.');
    }).finally(() => {
      if (active) setIsRestoringSession(false);
    });
    return () => {
      active = false;
    };
  }, [bridge]);

  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bridge) {
      setError('Cette interface doit être lancée dans l’application Electron.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await bridge.apiLogin({ identifier, password });
      if (!result.ok || !result.user) throw new Error(result.error || 'Connexion refusée.');
      setUser(result.user);
      setPassword('');
      await loadResource(resource);
    } catch (cause) {
      setUser(null);
      setError(cause instanceof Error ? cause.message : 'Connexion impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function bootstrap(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bridge) {
      setError('Cette interface doit être lancée dans l’application Electron.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await bridge.apiBootstrap({
        name: setupName,
        username: setupUsername,
        ...(setupEmail ? { email: setupEmail } : {}),
        password,
        ...(setupAdminId ? { adminUserId: setupAdminId } : {}),
      }, setupToken);
      if (!result.ok) throw new Error(result.error || 'Configuration initiale refusée.');
      setSetupToken('');
      const loginResult = await bridge.apiLogin({ identifier: setupUsername, password });
      if (!loginResult.ok || !loginResult.user) throw new Error(loginResult.error || 'Administrateur créé; connexion à refaire.');
      setUser(loginResult.user);
      setPassword('');
      await loadResource(resource);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Configuration initiale impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function addRecord(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bridge || !user) return;
    setBusy(true);
    setError('');
    const payload: Record<string, unknown> = {};
    for (const field of RESOURCE_FIELDS[resource]) {
      const value = form[field.key]?.trim();
      if (value) payload[field.key] = field.type === 'number' ? Number(value) : value;
    }
    try {
      const result = await bridge.apiRequest(`/api/v1/catalog/${resource}`, { method: 'POST', body: payload });
      if (!result.ok) throw new Error(result.error || 'Création refusée.');
      setForm({});
      await loadResource(resource);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Création impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function renameRecord(row: Record<string, unknown>) {
    if (!bridge || !user || typeof row.id !== 'string' || typeof row.name !== 'string') return;
    const name = window.prompt('Nouveau nom', row.name);
    if (!name?.trim()) return;
    const result = await bridge.apiRequest(`/api/v1/catalog/${resource}/${encodeURIComponent(row.id)}`, {
      method: 'PATCH',
      body: { name: name.trim() },
    });
    if (!result.ok) setError(result.error || 'Modification refusée.');
    else await loadResource(resource);
  }

  async function deactivateRecord(row: Record<string, unknown>) {
    if (!bridge || !user || typeof row.id !== 'string') return;
    if (!window.confirm('Désactiver cet élément ?')) return;
    const result = await bridge.apiRequest(`/api/v1/catalog/${resource}/${encodeURIComponent(row.id)}`, { method: 'DELETE' });
    if (!result.ok) setError(result.error || 'Désactivation refusée.');
    else await loadResource(resource);
  }

  async function logout() {
    await bridge?.apiLogout();
    setUser(null);
    setRows([]);
    setIdentifier('');
  }

  if (isRestoringSession) {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <section className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-xl">
          <p className="text-sm font-semibold uppercase tracking-widest text-blue-700">Quincaillerie POS</p>
          <h1 className="mt-2 text-xl font-bold text-slate-900">Connexion sécurisée…</h1>
          <p className="mt-2 text-sm text-slate-600">Restauration de la session et connexion à l’API MySQL.</p>
        </section>
      </main>
    );
  }

  if (!user && setupMode) {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <form onSubmit={bootstrap} className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl space-y-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-blue-700">Quincaillerie POS</p>
            <h1 className="mt-2 text-2xl font-bold text-slate-900">Configuration initiale</h1>
            <p className="mt-2 text-sm text-slate-600">Le jeton est fourni par l’administrateur du serveur et n’est pas enregistré.</p>
          </div>
          <input required type="password" minLength={32} placeholder="Jeton initial serveur" value={setupToken} onChange={(event) => setSetupToken(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <input required placeholder="Nom administrateur" value={setupName} onChange={(event) => setSetupName(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <input required minLength={3} placeholder="Nom d’utilisateur" value={setupUsername} onChange={(event) => setSetupUsername(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <input type="email" placeholder="E-mail (facultatif)" value={setupEmail} onChange={(event) => setSetupEmail(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <input placeholder="ID admin existant (facultatif)" value={setupAdminId} onChange={(event) => setSetupAdminId(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <input required minLength={12} type="password" autoComplete="new-password" placeholder="Nouveau mot de passe (12 caractères min.)" value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <button disabled={busy} className="w-full rounded-lg bg-blue-700 px-4 py-3 font-semibold text-white disabled:opacity-50">{busy ? 'Configuration…' : 'Créer le compte administrateur'}</button>
          <button type="button" onClick={() => { setSetupMode(false); setError(''); }} className="w-full text-sm text-slate-600">Retour à la connexion</button>
        </form>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <form onSubmit={login} className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl space-y-5">
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-blue-700">Quincaillerie POS</p>
            <h1 className="mt-2 text-2xl font-bold text-slate-900">Connexion MySQL</h1>
            <p className="mt-2 text-sm text-slate-600">Connectez-vous à l’API sécurisée pour gérer le catalogue.</p>
          </div>
          <label className="block text-sm font-medium text-slate-700">
            Identifiant ou e-mail
            <input required autoComplete="username" value={identifier} onChange={(event) => setIdentifier(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Mot de passe
            <input required minLength={12} type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <button disabled={busy} className="w-full rounded-lg bg-blue-700 px-4 py-3 font-semibold text-white disabled:opacity-50">
            {busy ? 'Connexion…' : 'Se connecter'}
          </button>
          <button type="button" onClick={() => { setSetupMode(true); setError(''); }} className="w-full text-sm text-slate-600">Première installation / définir le mot de passe administrateur</button>
        </form>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900">
      <header className="mx-auto flex max-w-7xl items-center justify-between rounded-xl bg-white p-5 shadow-sm">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-700">Quincaillerie POS · MySQL</p>
          <h1 className="text-xl font-bold">{section === 'catalog' ? 'Catalogue' : 'Opérations'}</h1>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span>{user.name} · {user.role}</span>
          <button onClick={() => void logout()} className="rounded-lg border border-slate-300 px-3 py-2">Déconnexion</button>
        </div>
      </header>

      <section className="mx-auto mt-5 max-w-7xl space-y-5">
        <nav className="flex flex-wrap gap-2">
          <button onClick={() => setSection('catalog')} className={`rounded-lg px-4 py-2 text-sm font-semibold ${section === 'catalog' ? 'bg-blue-700 text-white' : 'bg-white text-slate-700'}`}>Catalogue</button>
          <button onClick={() => setSection('operations')} className={`rounded-lg px-4 py-2 text-sm font-semibold ${section === 'operations' ? 'bg-blue-700 text-white' : 'bg-white text-slate-700'}`}>Caisse, stock et rapports</button>
        </nav>

        {section === 'operations' && bridge && (
          <RemotePosOperations
            request={bridge.apiRequest}
            role={user.role}
            terminalId={terminalBinding.terminalId}
            posNumber={terminalBinding.posNumber}
          />
        )}

        {section === 'catalog' && <>
        <nav className="flex flex-wrap gap-2">
          {(Object.keys(RESOURCE_LABELS) as ResourceName[]).map((item) => (
            <button key={item} onClick={() => { setResource(item); void loadResource(item); }} className={`rounded-lg px-4 py-2 text-sm font-semibold ${resource === item ? 'bg-blue-700 text-white' : 'bg-white text-slate-700'}`}>
              {RESOURCE_LABELS[item]}
            </button>
          ))}
        </nav>

        {user.role === 'admin' && (
          <form onSubmit={addRecord} className="flex flex-wrap items-end gap-3 rounded-xl bg-white p-4 shadow-sm">
            {RESOURCE_FIELDS[resource].map((field) => (
              <label key={field.key} className="min-w-40 flex-1 text-xs font-semibold text-slate-600">
                {field.label}
                <input required={['name', 'barcode', 'category_id', 'phone', 'contact_name'].includes(field.key)} type={field.type || 'text'} value={form[field.key] || ''} onChange={(event) => setForm((previous) => ({ ...previous, [field.key]: event.target.value }))} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </label>
            ))}
            <button disabled={busy} className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Ajouter</button>
          </form>
        )}

        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div className="overflow-auto rounded-xl bg-white shadow-sm">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">ID</th>
                {RESOURCE_FIELDS[resource].map((field) => <th key={field.key} className="px-4 py-3">{field.label}</th>)}
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={String(row.id)} className="border-t border-slate-100">
                  <td className="px-4 py-3 font-mono text-xs">{String(row.id)}</td>
                  {RESOURCE_FIELDS[resource].map((field) => <td key={field.key} className="px-4 py-3">{String(row[field.key] ?? '—')}</td>)}
                  <td className="flex gap-2 px-4 py-3">
                    {user.role === 'admin' && typeof row.name === 'string' && <button onClick={() => void renameRecord(row)} className="text-blue-700">Modifier</button>}
                    {user.role === 'admin' && <button onClick={() => void deactivateRecord(row)} className="text-red-700">Désactiver</button>}
                  </td>
                </tr>
              ))}
              {!busy && rows.length === 0 && <tr><td colSpan={RESOURCE_FIELDS[resource].length + 2} className="px-4 py-10 text-center text-slate-500">Aucun élément à afficher.</td></tr>}
            </tbody>
          </table>
        </div>
        </>}
      </section>
    </main>
  );
}
