import React, { useState, useEffect, useMemo } from 'react';
import { authInvoke } from '@/lib/authInvoke';
import { Plus, Check, Undo2, Trash2, Package, Store, Warehouse, Camera, X, ShoppingCart, Copy, Share2, FileSpreadsheet, FileText } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import useEmployeeProfile from '@/hooks/useEmployeeProfile';
import PageHeader from '@/components/shared/PageHeader';
import moment from 'moment';

const EMPTY = { descripcion: '', cantidad: '', obra: '', origen: 'taller', tiendaNombre: '', urgencia: 'normal', fotoUrl: '', importe: '', ticketUrl: '', paraCuando: '' };

// Reduce la foto (máx. 1280 px, JPEG) para que suba rápido con datos móviles.
async function compressImage(file, max = 1280, quality = 0.8) {
  if (!file.type.startsWith('image/')) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', quality));
    return blob ? new File([blob], 'material.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}
const URG_ORDER = { hoy: 0, semana: 1, normal: 2 };

// Lista de la compra: pedidos abiertos (sin los "no hay") agrupados por obra.
function buildCompra(pedidos) {
  const abiertos = pedidos.filter(i => ['pendiente', 'parcial', 'comprando'].includes(i.status));
  const grupos = {};
  abiertos.forEach(i => {
    const k = (i.obra || '').trim() || 'Sin obra';
    (grupos[k] = grupos[k] || []).push(i);
  });
  return Object.keys(grupos)
    .sort((a, b) => (a === 'Sin obra') - (b === 'Sin obra') || a.localeCompare(b))
    .map(obra => ({
      obra,
      items: grupos[obra].slice().sort((a, b) => (URG_ORDER[a.urgencia] ?? 2) - (URG_ORDER[b.urgencia] ?? 2)),
    }));
}
function compraTexto(grupos) {
  const hoy = new Date().toLocaleDateString('es-ES');
  let t = `🛒 Lista de la compra (${hoy})\n`;
  grupos.forEach(g => {
    t += `\n📍 ${g.obra}\n`;
    g.items.forEach(i => {
      const urg = i.urgencia === 'hoy' ? ' 🚨 HOY' : i.urgencia === 'semana' ? ' ⏰ esta semana' : '';
      t += `- ${i.descripcion}${i.cantidad ? ` (${i.cantidad})` : ''} — ${i.employee_name}${urg}${i.para_cuando ? ` (para: ${i.para_cuando})` : ''}\n`;
    });
  });
  return t.trim();
}
// ---- Exportar (Excel/CSV y PDF) lo que se está viendo ----
const ESTADO_TXT = { pendiente: 'Pendiente', parcial: 'Entrega parcial', comprando: 'Lo compro', no_hay: 'No hay', entregado: 'Entregado', recogido: 'Recogido' };
const URG_TXT = { hoy: 'Hoy', semana: 'Esta semana', normal: 'Normal' };
function fechaTxt(it) {
  const d = String(it.fecha || it.created_date || '').slice(0, 10);
  const [y, m, dd] = d.split('-');
  return y && m && dd ? `${dd}/${m}/${y}` : d;
}
function exportTabla(lista, tab) {
  if (tab === 'pedidos') {
    return {
      cab: ['Fecha', 'Trabajador', 'Material', 'Cantidad', 'Obra', 'Urgencia', 'Para cuándo', 'Estado', 'Nota', 'Entregado por'],
      filas: lista.map(i => [fechaTxt(i), i.employee_name || '', i.descripcion || '', i.cantidad || '', i.obra || '', URG_TXT[i.urgencia] || 'Normal', i.para_cuando || '', ESTADO_TXT[i.status] || i.status || '', i.nota_admin || '', i.entregado_por || '']),
    };
  }
  return {
    cab: ['Fecha', 'Trabajador', 'Material', 'Cantidad', 'Obra', 'Origen', 'Tienda', 'Importe (€)', 'Ticket'],
    filas: lista.map(i => [fechaTxt(i), i.employee_name || '', i.descripcion || '', i.cantidad || '', i.obra || '', i.origen === 'tienda' ? 'Tienda' : 'Taller', i.tienda_nombre || '', i.importe > 0 ? Number(i.importe).toFixed(2).replace('.', ',') : '', i.ticket_url || '']),
  };
}
function descargarCsv(lista, tab, obra) {
  const { cab, filas } = exportTabla(lista, tab);
  const esc = v => `"${String(v).replace(/"/g, '""')}"`;
  const csv = '﻿' + [cab, ...filas].map(r => r.map(esc).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `material-${tab}${obra ? '-' + obra.replace(/[^\w]+/g, '_') : ''}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function imprimirPdf(lista, tab, obra) {
  const t = exportTabla(lista, tab);
  const drop = t.cab.indexOf('Ticket'); // la URL del ticket no aporta en papel
  const cab = t.cab.filter((_, i) => i !== drop);
  const filas = t.filas.map(r => r.filter((_, i) => i !== drop));
  const h = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const total = tab === 'recogidas' ? lista.reduce((s, i) => s + (Number(i.importe) || 0), 0) : 0;
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Material</title><style>body{font-family:Arial,sans-serif;margin:24px;color:#111}h1{font-size:20px;margin:0}.sub{color:#666;font-size:12px;margin:4px 0 16px}table{border-collapse:collapse;width:100%;font-size:12px}th,td{border:1px solid #bbb;padding:5px 7px;text-align:left;vertical-align:top}th{background:#eee}.tot{margin-top:14px;font-weight:bold}</style></head><body><h1>Material · ${tab === 'pedidos' ? 'Pedidos' : 'Recogidas'}${obra ? ' · ' + h(obra) : ''}</h1><p class="sub">${new Date().toLocaleDateString('es-ES')} · ${lista.length} registros</p><table><thead><tr>${cab.map(c => `<th>${h(c)}</th>`).join('')}</tr></thead><tbody>${filas.map(r => `<tr>${r.map(c => `<td>${h(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>${total > 0 ? `<p class="tot">Total gastado en tienda: ${total.toFixed(2).replace('.', ',')} €</p>` : ''}<script>window.onload=function(){window.print()}<\/script></body></html>`);
  w.document.close();
  return true;
}
// Estados de un pedido: abiertos = todavía hay que atenderlos.
const OPEN = ['pendiente', 'parcial', 'comprando'];
const ESTADOS = [
  { value: 'entregado', label: 'Entregado' },
  { value: 'parcial', label: 'Entrega parcial' },
  { value: 'comprando', label: 'Lo compro' },
  { value: 'no_hay', label: 'No hay' },
  { value: 'pendiente', label: 'Pendiente' },
];
const STATUS_BADGE = {
  pendiente: { label: 'Pendiente', cls: 'bg-yellow-500/15 text-yellow-400' },
  parcial: { label: 'Entrega parcial', cls: 'bg-sky-500/15 text-sky-400' },
  comprando: { label: 'Lo compro', cls: 'bg-indigo-500/15 text-indigo-400' },
  no_hay: { label: 'No hay', cls: 'bg-red-500/15 text-red-400' },
  entregado: { label: 'Entregado', cls: 'bg-emerald-500/15 text-emerald-400' },
};
const URG_OPTS = [
  { value: 'normal', label: 'Normal' },
  { value: 'semana', label: 'Esta semana' },
  { value: 'hoy', label: 'Hoy' },
];

function Badge({ children, cls }) {
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${cls}`}>{children}</span>;
}

export default function Material() {
  const { isAdmin } = useEmployeeProfile();
  const { toast } = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('pedidos'); // pedidos | recogidas
  const [dialog, setDialog] = useState(null); // 'pedido' | 'recogida' | null
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [filtro, setFiltro] = useState('pendiente'); // pendiente | todos
  const [uploading, setUploading] = useState(false);
  const [verFoto, setVerFoto] = useState(null);
  const [estadoDlg, setEstadoDlg] = useState(null); // pedido al que se le cambia el estado
  const [estadoSel, setEstadoSel] = useState('pendiente');
  const [nota, setNota] = useState('');
  const [albaran, setAlbaran] = useState('');
  const [compraOpen, setCompraOpen] = useState(false);
  const [obraFiltro, setObraFiltro] = useState('');

  useEffect(() => { load(); }, []);

  async function copiarCompra(texto) {
    try { await navigator.clipboard.writeText(texto); toast({ variant: 'success', title: 'Lista copiada' }); }
    catch { toast({ title: 'No se ha podido copiar', variant: 'destructive' }); }
  }
  function compartirCompra(texto) {
    if (navigator.share) { navigator.share({ text: texto }).catch(() => {}); return; }
    window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank');
  }

  async function load() {
    try {
      const res = await authInvoke('materialApi', { operation: 'list' });
      setItems(res?.data?.items || []);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }

  async function call(operation, extra = {}) {
    const res = await authInvoke('materialApi', { operation, ...extra });
    if (res?.data?.error || res?.data?.success === false) throw new Error(res?.data?.error || 'Error');
    return res;
  }

  async function handleFoto(e, campo = 'fotoUrl') {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const small = await compressImage(file);
      const res = await base44.integrations.Core.UploadFile({ file: small });
      if (campo === 'albaran') setAlbaran(res.file_url);
      else setForm(f => ({ ...f, [campo]: res.file_url }));
    } catch (err) {
      toast({ title: 'No se ha podido subir la foto', variant: 'destructive' });
    } finally { setUploading(false); }
  }

  function openEstado(it) {
    setEstadoDlg(it);
    setEstadoSel(STATUS_BADGE[it.status] ? it.status : 'pendiente');
    setNota(it.nota_admin || '');
    setAlbaran(it.albaran_url || '');
  }

  async function saveEstado() {
    if (!estadoDlg) return;
    try {
      await call('setStatus', { id: estadoDlg.id, status: estadoSel, nota, albaranUrl: albaran });
      toast({ variant: 'success', title: 'Estado actualizado' });
      setEstadoDlg(null);
      load();
    } catch (e) { toast({ title: 'Error al cambiar el estado', variant: 'destructive' }); }
  }

  function open(tipo) {
    setForm({ ...EMPTY });
    setDialog(tipo);
  }

  async function save() {
    if (!form.descripcion.trim()) return;
    if (dialog === 'recogida' && form.origen === 'tienda' && !form.tiendaNombre.trim()) {
      toast({ title: 'Indica en qué tienda', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      await call('create', { tipo: dialog, ...form });
      toast({ variant: 'success', title: dialog === 'pedido' ? 'Material solicitado' : 'Recogida apuntada' });
      setDialog(null);
      load();
    } catch (e) {
      toast({ title: e.message || 'Error al guardar', variant: 'destructive' });
    } finally { setSaving(false); }
  }

  async function deliver(id, reopen = false) {
    try {
      await call(reopen ? 'reopen' : 'deliver', { id });
      toast({ variant: 'success', title: reopen ? 'Vuelve a pendiente' : 'Marcado como entregado' });
      load();
    } catch (e) { toast({ title: 'Error', variant: 'destructive' }); }
  }

  async function remove(id) {
    if (!confirm('¿Eliminar este registro?')) return;
    const prev = items;
    setItems(items.filter(i => i.id !== id));
    try { await call('remove', { id }); }
    catch (e) { setItems(prev); toast({ title: 'No se ha podido eliminar', variant: 'destructive' }); }
  }

  const pedidos = useMemo(() => items.filter(i => i.tipo === 'pedido'), [items]);
  const recogidas = useMemo(() => items.filter(i => i.tipo === 'recogida'), [items]);
  // Los pendientes urgentes van primero (hoy, esta semana, normal); los entregados al final.
  const pedidosVista = (filtro === 'pendiente' ? pedidos.filter(i => OPEN.includes(i.status)) : pedidos)
    .slice()
    .sort((a, b) => {
      const ea = OPEN.includes(a.status) ? 0 : 1, eb = OPEN.includes(b.status) ? 0 : 1;
      if (ea !== eb) return ea - eb;
      return (URG_ORDER[a.urgencia] ?? 2) - (URG_ORDER[b.urgencia] ?? 2);
    });
  const pendientes = pedidos.filter(i => OPEN.includes(i.status)).length;
  // Obras usadas hasta ahora (para filtrar y para autocompletar al escribir).
  const obras = useMemo(() => [...new Set(items.map(i => (i.obra || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [items]);

  // Materiales frecuentes: lo que más se ha pedido/recogido, con la última cantidad usada.
  // Si aún hay poco historial, se completa con material típico de pintura.
  const frecuentes = useMemo(() => {
    const mapa = {};
    items.slice().sort((a, b) => String(a.created_date || '').localeCompare(String(b.created_date || ''))).forEach(i => {
      const d = (i.descripcion || '').trim();
      if (!d || d.length > 60) return;
      const k = d.toLowerCase();
      mapa[k] = { descripcion: d, cantidad: (i.cantidad || '').trim(), n: (mapa[k]?.n || 0) + 1 };
    });
    const lista = Object.values(mapa).sort((a, b) => b.n - a.n).slice(0, 8);
    const base = ['Cinta de carrocero', 'Plástico protector', 'Masilla', 'Lija', 'Rodillo', 'Brocha'];
    base.forEach(b => { if (lista.length < 8 && !lista.some(x => x.descripcion.toLowerCase() === b.toLowerCase())) lista.push({ descripcion: b, cantidad: '', n: 0 }); });
    return lista;
  }, [items]);

  if (loading) {
    return <div className="flex items-center justify-center h-64"><div className="w-6 h-6 border-2 border-muted border-t-primary rounded-full animate-spin" /></div>;
  }

  const listaBase = tab === 'pedidos' ? pedidosVista : recogidas;
  const lista = obraFiltro ? listaBase.filter(i => (i.obra || '').trim() === obraFiltro) : listaBase;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto">
      <PageHeader
        title="Material"
        subtitle={isAdmin ? 'Pedidos de material y recogidas de todos' : 'Pide material y apunta lo que recoges'}
        actions={
          <div className="flex gap-2 flex-wrap">
            {isAdmin && <Button onClick={() => setCompraOpen(true)} variant="secondary" className="gap-2"><ShoppingCart size={18} /> Lista de la compra</Button>}
            <Button onClick={() => open('pedido')} className="gap-2"><Plus size={18} /> Pedir material</Button>
            <Button onClick={() => open('recogida')} variant="secondary" className="gap-2"><Package size={18} /> Apuntar recogida</Button>
          </div>
        }
      />

      <div className="flex gap-2 mb-4">
        <Button variant={tab === 'pedidos' ? 'default' : 'secondary'} onClick={() => setTab('pedidos')}>
          Pedidos{pendientes > 0 ? ` (${pendientes} pendientes)` : ''}
        </Button>
        <Button variant={tab === 'recogidas' ? 'default' : 'secondary'} onClick={() => setTab('recogidas')}>
          Recogidas
        </Button>
        {tab === 'pedidos' && (
          <Button variant="ghost" className="ml-auto text-muted-foreground" onClick={() => setFiltro(filtro === 'pendiente' ? 'todos' : 'pendiente')}>
            {filtro === 'pendiente' ? 'Ver también entregados' : 'Solo pendientes'}
          </Button>
        )}
      </div>

      {obras.length > 0 && (
        <div className="flex items-center gap-2 mb-4">
          <select value={obraFiltro} onChange={e => setObraFiltro(e.target.value)} className="h-10 flex-1 rounded-md border border-border bg-secondary px-3 text-sm">
            <option value="">Todas las obras</option>
            {obras.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
          {obraFiltro && <Button variant="ghost" size="sm" onClick={() => setObraFiltro('')}><X size={16} className="mr-1" /> Quitar</Button>}
        </div>
      )}

      {isAdmin && lista.length > 0 && (
        <div className="flex gap-2 mb-3 justify-end">
          <Button variant="secondary" size="sm" className="gap-2" onClick={() => descargarCsv(lista, tab, obraFiltro)}><FileSpreadsheet size={16} /> Excel</Button>
          <Button variant="secondary" size="sm" className="gap-2" onClick={() => { if (!imprimirPdf(lista, tab, obraFiltro)) toast({ title: 'El navegador ha bloqueado la ventana', variant: 'destructive' }); }}><FileText size={16} /> PDF</Button>
        </div>
      )}

      {tab === 'recogidas' && (() => {
        const total = lista.reduce((s, i) => s + (Number(i.importe) || 0), 0);
        return total > 0 ? (
          <p className="text-sm mb-3 px-3 py-2 rounded-lg bg-secondary/60">💶 Gastado en tienda{obraFiltro ? ` (${obraFiltro})` : ''}: <span className="font-semibold">{total.toFixed(2).replace('.', ',')} €</span></p>
        ) : null;
      })()}

      {lista.length === 0 ? (
        <div className="bg-card rounded-xl border border-border p-10 text-center text-muted-foreground">
          {tab === 'pedidos' ? 'No hay pedidos de material.' : 'No hay recogidas apuntadas.'}
        </div>
      ) : (
        <div className="space-y-3">
          {lista.map(it => (
            <div key={it.id} className="bg-card rounded-xl border border-border p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold break-words">{it.descripcion}{it.cantidad ? ` · ${it.cantidad}` : ''}</p>
                  {it.foto_url && (
                    <button type="button" onClick={() => setVerFoto(it.foto_url)} className="mt-2 block">
                      <img src={it.foto_url} alt="Foto del material" loading="lazy" className="h-20 w-20 object-cover rounded-lg border border-border" />
                    </button>
                  )}
                  <p className="text-sm text-muted-foreground mt-1">
                    {isAdmin && <span className="text-foreground">{it.employee_name} · </span>}
                    {moment(it.fecha || it.created_date).format('DD/MM/YYYY')}
                    {it.obra ? ` · ${it.obra}` : ''}
                  </p>
                </div>
                <div className="shrink-0 flex flex-col items-end gap-1">
                  {it.tipo === 'pedido' && OPEN.includes(it.status) && it.urgencia === 'hoy' && <Badge cls="bg-red-500/20 text-red-400">URGENTE · HOY</Badge>}
                  {it.tipo === 'pedido' && OPEN.includes(it.status) && it.urgencia === 'semana' && <Badge cls="bg-orange-500/20 text-orange-400">Esta semana</Badge>}
                  {it.tipo === 'pedido' && (STATUS_BADGE[it.status] || STATUS_BADGE.pendiente) && (
                    <Badge cls={(STATUS_BADGE[it.status] || STATUS_BADGE.pendiente).cls}>{(STATUS_BADGE[it.status] || STATUS_BADGE.pendiente).label}</Badge>
                  )}
                  {it.tipo === 'recogida' && (it.origen === 'tienda'
                    ? <Badge cls="bg-blue-500/15 text-blue-400"><Store size={12} className="mr-1" />{it.tienda_nombre || 'Tienda'}</Badge>
                    : <Badge cls="bg-purple-500/15 text-purple-400"><Warehouse size={12} className="mr-1" />Taller</Badge>)}
                </div>
              </div>
              {it.status === 'entregado' && it.entregado_fecha && (
                <p className="text-xs text-muted-foreground mt-2">
                  Entregado el {moment(it.entregado_fecha).format('DD/MM/YYYY HH:mm')}{it.entregado_por ? ` por ${it.entregado_por}` : ''}
                </p>
              )}
              {it.tipo === 'pedido' && it.para_cuando && (
                <p className="text-sm mt-2">🕒 Para: <span className="font-medium">{it.para_cuando}</span></p>
              )}
              {it.tipo === 'pedido' && it.albaran_url && (
                <button type="button" onClick={() => setVerFoto(it.albaran_url)} className="text-sm underline text-muted-foreground mt-2 block">🧾 Ver albarán</button>
              )}
              {it.tipo === 'recogida' && (it.importe > 0 || it.ticket_url) && (
                <div className="flex items-center gap-3 mt-2">
                  {it.importe > 0 && <span className="text-sm font-semibold">💶 {Number(it.importe).toFixed(2).replace('.', ',')} €</span>}
                  {it.ticket_url && <button type="button" onClick={() => setVerFoto(it.ticket_url)} className="text-sm underline text-muted-foreground">Ver ticket</button>}
                </div>
              )}
              {it.tipo === 'pedido' && it.nota_admin && (
                <p className="text-sm mt-2 px-3 py-2 rounded-lg bg-secondary/60"><span className="text-muted-foreground">Nota: </span>{it.nota_admin}</p>
              )}
              <div className="flex gap-2 mt-3 justify-end">
                {isAdmin && it.tipo === 'pedido' && it.status !== 'entregado' && (
                  <Button size="sm" onClick={() => deliver(it.id)} className="gap-1"><Check size={16} /> Marcar entregado</Button>
                )}
                {isAdmin && it.tipo === 'pedido' && it.status === 'entregado' && (
                  <Button size="sm" variant="ghost" onClick={() => deliver(it.id, true)} className="gap-1 text-muted-foreground"><Undo2 size={16} /> Deshacer</Button>
                )}
                {isAdmin && it.tipo === 'pedido' && (
                  <Button size="sm" variant="secondary" onClick={() => openEstado(it)}>Estado…</Button>
                )}
                {(isAdmin || it.status !== 'entregado') && (
                  <Button size="sm" variant="ghost" onClick={() => remove(it.id)} className="text-red-400 hover:bg-red-500/10"><Trash2 size={16} /></Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={!!estadoDlg} onOpenChange={(o) => !o && setEstadoDlg(null)}>
        <DialogContent className="bg-card border-border max-w-md w-[calc(100vw-1.5rem)] p-4 sm:p-6">
          <DialogHeader><DialogTitle>Estado del pedido</DialogTitle></DialogHeader>
          {estadoDlg && <p className="text-sm text-muted-foreground">{estadoDlg.employee_name}: {estadoDlg.descripcion}</p>}
          <div className="grid grid-cols-2 gap-2">
            {ESTADOS.map(o => (
              <Button key={o.value} type="button" variant={estadoSel === o.value ? 'default' : 'secondary'} onClick={() => setEstadoSel(o.value)}>{o.label}</Button>
            ))}
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-2">🧾 El albarán sirve para dejar constancia de lo que se ha comprado o recogido.</p>
            <input id="material-albaran" type="file" accept="image/*" capture="environment" onChange={(e) => handleFoto(e, 'albaran')} className="hidden" />
            {albaran ? (
              <div className="flex items-center gap-3">
                <img src={albaran} alt="Albarán" className="h-20 w-20 object-cover rounded-lg border border-border" />
                <Button type="button" variant="ghost" size="sm" onClick={() => setAlbaran('')} className="text-red-400"><X size={16} className="mr-1" /> Quitar albarán</Button>
              </div>
            ) : (
              <Button type="button" variant="secondary" disabled={uploading} onClick={() => document.getElementById('material-albaran')?.click()} className="w-full gap-2">
                <Camera size={18} /> {uploading ? 'Subiendo...' : 'Foto del albarán (opcional)'}
              </Button>
            )}
          </div>
          <Textarea placeholder="Nota para el trabajador (opcional): ej. llega el viernes" value={nota} onChange={e => setNota(e.target.value)} className="bg-secondary border-border" />
          <Button onClick={saveEstado} className="w-full h-11">Guardar</Button>
        </DialogContent>
      </Dialog>

      <datalist id="material-obras">{obras.map(o => <option key={o} value={o} />)}</datalist>

      <Dialog open={compraOpen} onOpenChange={setCompraOpen}>
        <DialogContent className="bg-card border-border max-w-lg w-[calc(100vw-1.5rem)] max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader><DialogTitle>Lista de la compra</DialogTitle></DialogHeader>
          {(() => {
            const grupos = buildCompra(pedidos);
            if (grupos.length === 0) return <p className="text-sm text-muted-foreground">No hay nada pendiente de comprar.</p>;
            const texto = compraTexto(grupos);
            return (
              <div className="space-y-4">
                {grupos.map(g => (
                  <div key={g.obra}>
                    <p className="font-semibold mb-1">📍 {g.obra}</p>
                    <ul className="space-y-1 text-sm">
                      {g.items.map(i => (
                        <li key={i.id} className="flex flex-wrap items-center gap-x-2">
                          <span>• {i.descripcion}{i.cantidad ? ` (${i.cantidad})` : ''}</span>
                          <span className="text-muted-foreground">— {i.employee_name}</span>
                          {i.para_cuando && <span className="text-muted-foreground">· {i.para_cuando}</span>}
                          {i.urgencia === 'hoy' && <Badge cls="bg-red-500/20 text-red-400">HOY</Badge>}
                          {i.urgencia === 'semana' && <Badge cls="bg-orange-500/20 text-orange-400">Esta semana</Badge>}
                          {i.status !== 'pendiente' && STATUS_BADGE[i.status] && <Badge cls={STATUS_BADGE[i.status].cls}>{STATUS_BADGE[i.status].label}</Badge>}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                <div className="grid grid-cols-2 gap-2 pt-2">
                  <Button variant="secondary" onClick={() => copiarCompra(texto)} className="gap-2"><Copy size={16} /> Copiar</Button>
                  <Button onClick={() => compartirCompra(texto)} className="gap-2"><Share2 size={16} /> Compartir</Button>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      <Dialog open={!!verFoto} onOpenChange={(o) => !o && setVerFoto(null)}>
        <DialogContent className="bg-card border-border max-w-lg w-[calc(100vw-1.5rem)] p-2">
          <DialogHeader><DialogTitle className="sr-only">Foto del material</DialogTitle></DialogHeader>
          {verFoto && <img src={verFoto} alt="Foto del material" className="w-full max-h-[80dvh] object-contain rounded-lg" />}
        </DialogContent>
      </Dialog>

      <Dialog open={!!dialog} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="bg-card border-border max-w-lg w-[calc(100vw-1.5rem)] max-h-[90dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>{dialog === 'pedido' ? 'Pedir material' : 'Apuntar recogida'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-2">
            {dialog === 'recogida' && (
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant={form.origen === 'taller' ? 'default' : 'secondary'} onClick={() => setForm({ ...form, origen: 'taller' })} className="gap-2">
                  <Warehouse size={16} /> Taller
                </Button>
                <Button type="button" variant={form.origen === 'tienda' ? 'default' : 'secondary'} onClick={() => setForm({ ...form, origen: 'tienda' })} className="gap-2">
                  <Store size={16} /> Tienda
                </Button>
              </div>
            )}
            {dialog === 'recogida' && form.origen === 'tienda' && (
              <div className="space-y-3">
                <Input placeholder="¿En qué tienda?" value={form.tiendaNombre} onChange={e => setForm({ ...form, tiendaNombre: e.target.value })} className="bg-secondary border-border" />
                <Input type="text" inputMode="decimal" placeholder="Importe pagado en € (opcional)" value={form.importe} onChange={e => setForm({ ...form, importe: e.target.value })} className="bg-secondary border-border" />
                <p className="text-xs text-muted-foreground">🧾 La foto del ticket sirve para justificar el gasto y que se pueda comprobar el importe.</p>
                <input id="material-ticket" type="file" accept="image/*" capture="environment" onChange={(e) => handleFoto(e, 'ticketUrl')} className="hidden" />
                {form.ticketUrl ? (
                  <div className="flex items-center gap-3">
                    <img src={form.ticketUrl} alt="Ticket" className="h-20 w-20 object-cover rounded-lg border border-border" />
                    <Button type="button" variant="ghost" size="sm" onClick={() => setForm({ ...form, ticketUrl: '' })} className="text-red-400"><X size={16} className="mr-1" /> Quitar ticket</Button>
                  </div>
                ) : (
                  <Button type="button" variant="secondary" disabled={uploading} onClick={() => document.getElementById('material-ticket')?.click()} className="w-full gap-2">
                    <Camera size={18} /> {uploading ? 'Subiendo...' : 'Foto del ticket (opcional)'}
                  </Button>
                )}
              </div>
            )}
            {dialog === 'pedido' && (
              <div>
                <p className="text-sm font-medium mb-2">¿Cuándo lo necesitas?</p>
                <div className="grid grid-cols-3 gap-2">
                  {URG_OPTS.map(o => (
                    <Button key={o.value} type="button" variant={form.urgencia === o.value ? 'default' : 'secondary'} onClick={() => setForm({ ...form, urgencia: o.value })}
                      className={form.urgencia === o.value && o.value === 'hoy' ? 'bg-red-600 hover:bg-red-600/90 text-white' : ''}>
                      {o.label}
                    </Button>
                  ))}
                </div>
                <Input placeholder="O escribe para cuándo (ej. viernes a primera hora)" maxLength={120} value={form.paraCuando} onChange={e => setForm({ ...form, paraCuando: e.target.value })} className="mt-2 bg-secondary border-border" />
              </div>
            )}
            <div>
              <p className="text-xs text-muted-foreground mb-2">📷 {dialog === 'pedido' ? 'La foto del material sirve para saber exactamente qué hay que comprar (marca, color, medida) y no equivocarse.' : 'La foto sirve para dejar constancia de qué material has cogido.'}</p>
              <input id="material-foto" type="file" accept="image/*" capture="environment" onChange={handleFoto} className="hidden" />
              {form.fotoUrl ? (
                <div className="flex items-center gap-3">
                  <img src={form.fotoUrl} alt="Foto" className="h-20 w-20 object-cover rounded-lg border border-border" />
                  <Button type="button" variant="ghost" size="sm" onClick={() => setForm({ ...form, fotoUrl: '' })} className="text-red-400"><X size={16} className="mr-1" /> Quitar foto</Button>
                </div>
              ) : (
                <Button type="button" variant="secondary" disabled={uploading} onClick={() => document.getElementById('material-foto')?.click()} className="w-full gap-2">
                  <Camera size={18} /> {uploading ? 'Subiendo...' : 'Añadir foto (opcional)'}
                </Button>
              )}
            </div>
            {dialog === 'pedido' && frecuentes.length > 0 && (
              <div>
                <p className="text-sm font-medium mb-2">Material frecuente</p>
                <div className="flex flex-wrap gap-2">
                  {frecuentes.map(f => (
                    <Button key={f.descripcion} type="button" size="sm" variant="secondary" className="h-8"
                      onClick={() => setForm(prev => ({ ...prev, descripcion: f.descripcion, cantidad: prev.cantidad || f.cantidad }))}>
                      {f.descripcion}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            <Textarea
              placeholder={dialog === 'pedido' ? '¿Qué material necesitas?' : '¿Qué material has cogido?'}
              value={form.descripcion}
              onChange={e => setForm({ ...form, descripcion: e.target.value })}
              className="bg-secondary border-border"
            />
            <div className="grid grid-cols-2 gap-3">
              <Input placeholder="Cantidad (ej. 3 botes)" value={form.cantidad} onChange={e => setForm({ ...form, cantidad: e.target.value })} className="bg-secondary border-border" />
              <Input placeholder="Obra" list="material-obras" value={form.obra} onChange={e => setForm({ ...form, obra: e.target.value })} className="bg-secondary border-border" />
            </div>
            <Button onClick={save} disabled={saving || uploading || !form.descripcion.trim()} className="w-full h-11">
              {dialog === 'pedido' ? 'Enviar petición' : 'Apuntar'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
