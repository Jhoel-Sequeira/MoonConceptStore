import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BrowserQRCodeReader } from '@zxing/browser';
import brandConfig from '../brandConfig';
import { inventarioService } from '../services/inventarioService';
import { SplashScreen } from '../components/ui/FeedbackProvider';

const TIPOS = {
  INGRESO: { label: 'Ingreso', style: 'bg-emerald-100 text-emerald-800' },
  ENTRADA: { label: 'Entrada', style: 'bg-emerald-100 text-emerald-800' },
  AJUSTE_POSITIVO: { label: 'Ajuste (+) / Devolución', style: 'bg-sky-100 text-sky-800' },
  AJUSTE_NEGATIVO: { label: 'Ajuste (−)', style: 'bg-amber-100 text-amber-800' },
  VENTA: { label: 'Venta', style: 'bg-primary/10 text-primary' },
  RETIRO: { label: 'Retiro', style: 'bg-error-container text-on-error-container' },
  BAJA: { label: 'Baja', style: 'bg-error-container text-on-error-container' },
  SALIDA: { label: 'Salida', style: 'bg-error-container text-on-error-container' },
};
const tipoInfo = (tipo) => TIPOS[tipo] || { label: tipo, style: 'bg-surface-container-high text-on-surface' };

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('es-NI', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Managua' });
};

export default function KardexPage() {
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [kardex, setKardex] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [tipoFilter, setTipoFilter] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef(null);
  const resolveCodeRef = useRef(null);

  // Cámara: lee un QR y lo resuelve a un producto (mismo patrón que Bajas y retiros).
  useEffect(() => {
    if (!cameraOpen) return undefined;
    let stopped = false;
    let controls;
    const startCamera = async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('La cámara requiere HTTPS y permiso para acceder al dispositivo.');
        return;
      }
      try {
        const reader = new BrowserQRCodeReader();
        const activeControls = await reader.decodeFromVideoDevice(undefined, videoRef.current, (result) => {
          if (result && !stopped) {
            stopped = true;
            setCameraOpen(false);
            resolveCodeRef.current?.(result.getText());
          }
        });
        if (stopped) activeControls.stop();
        else controls = activeControls;
      } catch (err) {
        setCameraError(err.name === 'NotAllowedError'
          ? 'No se concedió permiso para usar la cámara.'
          : 'No se pudo iniciar la cámara. Verifica que el dispositivo tenga una cámara disponible.');
      }
    };
    setCameraError('');
    startCamera();
    return () => { stopped = true; controls?.stop(); };
  }, [cameraOpen]);

  // Búsqueda con debounce por SKU / nombre / QR (misma que el inventario).
  useEffect(() => {
    const term = search.trim();
    if (term.length < 2) { setResults([]); return undefined; }
    let active = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const data = await inventarioService.getAll({ search: term });
        if (active) setResults(data.slice(0, 8));
      } catch {
        if (active) setResults([]);
      } finally {
        if (active) setSearching(false);
      }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [search]);

  const selectProduct = async (product) => {
    setSearch('');
    setResults([]);
    setTipoFilter('');
    setError('');
    setLoading(true);
    try {
      setKardex(await inventarioService.getKardex(product.id));
    } catch (err) {
      setKardex(null);
      setError(err.response?.data?.detail || 'No se pudo cargar el kardex de este producto.');
    } finally {
      setLoading(false);
    }
  };

  // Código escaneado (cámara o lector USB + Enter): coincidencia exacta por SKU/QR, o único resultado.
  const resolveCode = async (value) => {
    const code = String(value || '').trim();
    if (!code) return;
    setError('');
    try {
      const data = await inventarioService.getAll({ search: code });
      const lower = code.toLocaleLowerCase();
      const exact = data.find((p) => [p.sku, p.codigo_qr].some((c) => String(c || '').trim().toLocaleLowerCase() === lower));
      const product = exact || (data.length === 1 ? data[0] : null);
      if (product) await selectProduct(product);
      else setError(`No se encontró un producto para el código “${code}”.`);
    } catch {
      setError('No se pudo buscar el producto escaneado.');
    }
  };
  resolveCodeRef.current = resolveCode;

  const tiposPresentes = useMemo(
    () => [...new Set((kardex?.movimientos || []).map((m) => m.tipo))],
    [kardex],
  );
  const rows = useMemo(
    () => (kardex?.movimientos || []).filter((m) => !tipoFilter || m.tipo === tipoFilter),
    [kardex, tipoFilter],
  );

  return (
    <div className="flex w-full flex-col gap-5">
      <header className="rounded-2xl bg-surface-container-lowest p-6 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{brandConfig.name} · Inventario</p>
        <h1 className="mt-1 text-2xl font-bold text-on-surface">Kardex de producto</h1>
        <p className="mt-1 text-sm text-on-surface-variant">Busca un producto y consulta cada entrada y salida con su saldo.</p>

        <div className="relative mt-4 max-w-xl">
          <div className="flex gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-surface-container-high bg-white px-3 py-2.5 focus-within:border-primary">
            <span className="material-symbols-outlined text-lg text-on-surface-variant">search</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); resolveCode(search); } }}
              placeholder="SKU, nombre o código QR del producto"
              className="w-full bg-transparent outline-none"
            />
            {searching && <span className="text-xs text-on-surface-variant">Buscando…</span>}
          </label>
          <button type="button" onClick={() => setCameraOpen(true)} title="Escanear código QR" aria-label="Escanear código QR" className="flex shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-90">
            <span className="material-symbols-outlined text-lg">qr_code_scanner</span><span className="hidden sm:inline">Escanear QR</span>
          </button>
          </div>
          {results.length > 0 && (
            <ul className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-surface-container-high bg-white shadow-lg">
              {results.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => selectProduct(p)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-surface-container-low">
                    <span className="min-w-0"><span className="block truncate font-semibold text-on-surface">{p.nombre}</span><span className="block truncate text-xs text-on-surface-variant">{p.sku} · {p.marca_nombre || ''}</span></span>
                    <span className="shrink-0 text-xs text-on-surface-variant">Stock {p.stock_actual}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl bg-error-container px-4 py-3 text-sm text-on-error-container">{error}</div>}
      {loading && <SplashScreen compact message="Cargando kardex..." />}

      {!loading && !kardex && !error && (
        <div className="rounded-2xl bg-surface-container-lowest p-12 text-center text-sm text-on-surface-variant shadow-sm">
          <span className="material-symbols-outlined mb-2 text-4xl">manage_search</span>
          <p>Selecciona un producto para ver su trazabilidad.</p>
        </div>
      )}

      {!loading && kardex && (
        <>
          <section className="rounded-2xl bg-surface-container-lowest p-5 shadow-sm">
            <h2 className="text-lg font-bold text-on-surface">{kardex.producto.nombre}</h2>
            <p className="text-sm text-on-surface-variant">{kardex.producto.sku} · {kardex.producto.marca || 'Sin marca'}</p>
          </section>

          <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              { label: 'Saldo inicial', value: kardex.saldo_inicial, icon: 'flag' },
              { label: 'Total entradas', value: kardex.total_entradas, icon: 'south_west', tone: 'text-emerald-700' },
              { label: 'Total salidas', value: kardex.total_salidas, icon: 'north_east', tone: 'text-error' },
              { label: 'Stock actual', value: Math.max(0, kardex.stock_actual), icon: 'inventory_2', tone: 'text-primary' },
            ].map((card) => (
              <div key={card.label} className="flex items-center gap-3 rounded-2xl bg-surface-container-lowest p-4 shadow-sm">
                <span className={`material-symbols-outlined ${card.tone || 'text-on-surface-variant'}`}>{card.icon}</span>
                <div><p className="text-xs text-on-surface-variant">{card.label}</p><p className="text-xl font-bold tabular-nums text-on-surface">{card.value.toLocaleString('es-NI')}</p></div>
              </div>
            ))}
          </section>

          <section className="overflow-hidden rounded-2xl bg-surface-container-lowest shadow-sm">
            <div className="flex flex-wrap items-center gap-2 border-b border-surface-container-low p-4">
              <h2 className="mr-auto font-semibold text-on-surface">Movimientos</h2>
              <select value={tipoFilter} onChange={(event) => setTipoFilter(event.target.value)} aria-label="Filtrar por tipo" className="rounded-lg border border-surface-container-high bg-white px-3 py-2 text-sm outline-none focus:border-primary">
                <option value="">Todos los tipos</option>
                {tiposPresentes.map((t) => <option key={t} value={t}>{tipoInfo(t).label}</option>)}
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="bg-surface-container-low text-xs uppercase tracking-wide text-on-surface-variant"><tr>
                  <th className="px-4 py-3">Fecha</th><th className="px-4 py-3">Movimiento</th><th className="px-4 py-3">Detalle</th><th className="px-4 py-3 text-right">Entrada</th><th className="px-4 py-3 text-right">Salida</th><th className="px-4 py-3 text-right">Saldo</th><th className="px-4 py-3">Usuario</th>
                </tr></thead>
                <tbody className="divide-y divide-surface-container-low">
                  {rows.length === 0
                    ? <tr><td colSpan="7" className="px-4 py-12 text-center text-on-surface-variant">Este producto no tiene movimientos registrados.</td></tr>
                    : rows.map((m) => (
                      <tr key={m.id}>
                        <td className="whitespace-nowrap px-4 py-3 text-on-surface-variant">{formatDateTime(m.fecha)}</td>
                        <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${tipoInfo(m.tipo).style}`}>{tipoInfo(m.tipo).label}</span></td>
                        <td className="max-w-72 px-4 py-3 text-on-surface-variant" title={m.motivo || ''}>{m.motivo || '—'}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-emerald-700">{m.entrada ? `+${m.entrada}` : ''}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-error">{m.salida ? `-${m.salida}` : ''}</td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums text-on-surface">{m.saldo}</td>
                        <td className="px-4 py-3 text-on-surface-variant">{m.usuario || '—'}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-surface-container-low px-4 py-3 text-xs text-on-surface-variant">Mostrando {rows.length} de {kardex.movimientos.length} movimientos</div>
          </section>
        </>
      )}

      {cameraOpen && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setCameraOpen(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="kardex-qr-title" className="w-full max-w-md overflow-hidden rounded-2xl bg-surface-container-lowest shadow-2xl">
          <header className="flex items-center justify-between border-b border-surface-container-low p-4">
            <div><h2 id="kardex-qr-title" className="font-bold text-on-surface">Escanear producto</h2><p className="text-xs text-on-surface-variant">Enfoca el código QR del producto</p></div>
            <button type="button" onClick={() => setCameraOpen(false)} aria-label="Cerrar escáner" className="rounded-lg p-2 hover:bg-surface-container-low"><span className="material-symbols-outlined">close</span></button>
          </header>
          <div className="space-y-3 p-4">
            <video ref={videoRef} className="aspect-video w-full rounded-xl bg-black object-cover" muted playsInline />
            {cameraError && <p role="alert" className="rounded-lg bg-error-container p-3 text-sm text-on-error-container">{cameraError}</p>}
          </div>
        </section>
      </div>}
    </div>
  );
}
