import React, { useState, useEffect, useMemo } from 'react';
import { authInvoke } from '@/lib/authInvoke';
import { Plus, Check, Undo2, Trash2, Package, Store, Warehouse } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import useEmployeeProfile from '@/hooks/useEmployeeProfile';
import PageHeader from '@/components/shared/PageHeader';
import moment from 'moment';

const EMPTY = { descripcion: '', cantidad: '', obra: '', origen: 'taller', tiendaNombre: '', urgencia: 'normal' };
const URG_ORDER = { hoy: 0, semana: 1, normal: 2 };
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

  useEffect(() => { load(); }, []);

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
  const pedidosVista = (filtro === 'pendiente' ? pedidos.filter(i => i.status === 'pendiente') : pedidos)
    .slice()
    .sort((a, b) => {
      const ea = a.status === 'entregado' ? 1 : 0, eb = b.status === 'entregado' ? 1 : 0;
      if (ea !== eb) return ea - eb;
      return (URG_ORDER[a.urgencia] ?? 2) - (URG_ORDER[b.urgencia] ?? 2);
    });
  const pendientes = pedidos.filter(i => i.status === 'pendiente').length;

  if (loading) {
    return <div className="flex items-center justify-center h-64"><div className="w-6 h-6 border-2 border-muted border-t-primary rounded-full animate-spin" /></div>;
  }

  const lista = tab === 'pedidos' ? pedidosVista : recogidas;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto">
      <PageHeader
        title="Material"
        subtitle={isAdmin ? 'Pedidos de material y recogidas de todos' : 'Pide material y apunta lo que recoges'}
        actions={
          <div className="flex gap-2 flex-wrap">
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
                  <p className="text-sm text-muted-foreground mt-1">
                    {isAdmin && <span className="text-foreground">{it.employee_name} · </span>}
                    {moment(it.fecha || it.created_date).format('DD/MM/YYYY')}
                    {it.obra ? ` · ${it.obra}` : ''}
                  </p>
                </div>
                <div className="shrink-0 flex flex-col items-end gap-1">
                  {it.tipo === 'pedido' && it.status !== 'entregado' && it.urgencia === 'hoy' && <Badge cls="bg-red-500/20 text-red-400">URGENTE · HOY</Badge>}
                  {it.tipo === 'pedido' && it.status !== 'entregado' && it.urgencia === 'semana' && <Badge cls="bg-orange-500/20 text-orange-400">Esta semana</Badge>}
                  {it.tipo === 'pedido' && (it.status === 'entregado'
                    ? <Badge cls="bg-emerald-500/15 text-emerald-400">Entregado</Badge>
                    : <Badge cls="bg-yellow-500/15 text-yellow-400">Pendiente</Badge>)}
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
              <div className="flex gap-2 mt-3 justify-end">
                {isAdmin && it.tipo === 'pedido' && it.status === 'pendiente' && (
                  <Button size="sm" onClick={() => deliver(it.id)} className="gap-1"><Check size={16} /> Marcar entregado</Button>
                )}
                {isAdmin && it.tipo === 'pedido' && it.status === 'entregado' && (
                  <Button size="sm" variant="ghost" onClick={() => deliver(it.id, true)} className="gap-1 text-muted-foreground"><Undo2 size={16} /> Deshacer</Button>
                )}
                {(isAdmin || it.status !== 'entregado') && (
                  <Button size="sm" variant="ghost" onClick={() => remove(it.id)} className="text-red-400 hover:bg-red-500/10"><Trash2 size={16} /></Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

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
              <Input placeholder="¿En qué tienda?" value={form.tiendaNombre} onChange={e => setForm({ ...form, tiendaNombre: e.target.value })} className="bg-secondary border-border" />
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
              <Input placeholder="Obra" value={form.obra} onChange={e => setForm({ ...form, obra: e.target.value })} className="bg-secondary border-border" />
            </div>
            <Button onClick={save} disabled={saving || !form.descripcion.trim()} className="w-full h-11">
              {dialog === 'pedido' ? 'Enviar petición' : 'Apuntar'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
