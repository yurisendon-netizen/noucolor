import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';
import { verifySession } from '../../shared/employeeAuth.ts';
import { notifyAdminsPush } from '../../shared/cronMonitor.ts';
import { sendOneSignalPush } from '../../shared/onesignalPush.ts';

// Material: los trabajadores piden material y apuntan lo que recogen (taller / tienda).
// Cada trabajador solo ve lo suyo; los admins ven y gestionan todo.
// Los datos solo se tocan desde aquí (la entidad tiene RLS solo-admin).

function todayAndorra() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Andorra', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// Avisa al trabajador cuando el admin cambia el estado de su pedido.
async function avisarTrabajador(it, status, nota, adminId) {
  try {
    if (!it.employee_id || it.employee_id === adminId || status === 'pendiente') return;
    const que = String(it.descripcion || '').slice(0, 80);
    const [heading, texto] = ({
      entregado: ['✅ Material entregado', `Te han entregado: ${que}`],
      parcial: ['📦 Entrega parcial', `Te han entregado una parte de: ${que}`],
      comprando: ['🛒 Lo van a comprar', `Van a comprar: ${que}`],
      no_hay: ['❌ No hay material', `No hay: ${que}`],
    } as any)[status] || [];
    if (!heading) return;
    await sendOneSignalPush({
      externalUserIds: [it.employee_id],
      heading,
      content: nota ? `${texto} · ${nota}` : texto,
      data: { target_url: '/material' },
    });
  } catch (e) { console.error('push trabajador', e?.message); }
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    const { operation, sessionToken } = body;

    const session = await verifySession(base44, sessionToken);
    if (!session) return Response.json({ error: 'No autorizado' }, { status: 401 });
    const { employee, isAdmin } = session;
    const M = base44.asServiceRole.entities.MaterialPedido;

    switch (operation) {
      case 'list': {
        const items = isAdmin
          ? await M.filter({}, '-created_date', 500)
          : await M.filter({ employee_id: employee.id }, '-created_date', 200);
        return Response.json({ success: true, items });
      }

      case 'create': {
        const tipo = body.tipo === 'recogida' ? 'recogida' : 'pedido';
        const descripcion = clean(body.descripcion, 500);
        if (!descripcion) return Response.json({ success: false, error: 'Indica qué material.' }, { status: 400 });
        const rec: any = {
          employee_id: employee.id,
          employee_name: employee.full_name,
          tipo,
          descripcion,
          cantidad: clean(body.cantidad, 100),
          obra: clean(body.obra, 200),
          fecha: todayAndorra(),
          status: tipo === 'recogida' ? 'recogido' : 'pendiente',
        };
        const foto = clean(body.fotoUrl, 1000);
        if (/^https:\/\//i.test(foto)) rec.foto_url = foto;
        if (tipo === 'pedido') {
          rec.urgencia = ['hoy', 'semana'].includes(body.urgencia) ? body.urgencia : 'normal';
          rec.para_cuando = clean(body.paraCuando, 120);
        }
        if (tipo === 'recogida') {
          const origen = body.origen === 'tienda' ? 'tienda' : 'taller';
          rec.origen = origen;
          if (origen === 'tienda') {
            rec.tienda_nombre = clean(body.tiendaNombre, 200);
            const imp = Number(String(body.importe ?? '').replace(',', '.'));
            if (Number.isFinite(imp) && imp > 0 && imp < 100000) rec.importe = Math.round(imp * 100) / 100;
            const ticket = clean(body.ticketUrl, 1000);
            if (/^https:\/\//i.test(ticket)) rec.ticket_url = ticket;
          }
        }
        const created = await M.create(rec);
        // Aviso a los admins cuando un trabajador pide material (no por recogidas).
        if (tipo === 'pedido' && !isAdmin) {
          try {
            const cant = rec.cantidad ? ` (${rec.cantidad})` : '';
            const obra = rec.obra ? ` · ${rec.obra}` : '';
            const cuando = rec.para_cuando ? ` · para: ${rec.para_cuando}` : '';
            const titulo = rec.urgencia === 'hoy' ? '🚨 Pedido URGENTE (hoy)' : rec.urgencia === 'semana' ? '⏰ Pedido de material (esta semana)' : '📦 Pedido de material';
            await notifyAdminsPush(base44, titulo,
              `${employee.full_name} pide: ${rec.descripcion.slice(0, 120)}${cant}${obra}${cuando}`,
              { target_url: '/material' });
          } catch (e) { console.error('push material', e?.message); }
        }
        return Response.json({ success: true, item: created });
      }

      case 'deliver':
      case 'reopen': {
        if (!isAdmin) return Response.json({ error: 'Solo administradores' }, { status: 403 });
        const found = await M.filter({ id: String(body.id || '') });
        const it = found[0];
        if (!it) return Response.json({ success: false, error: 'No encontrado' }, { status: 404 });
        if (it.tipo !== 'pedido') return Response.json({ success: false, error: 'Solo los pedidos se entregan.' }, { status: 400 });
        const patch = operation === 'deliver'
          ? { status: 'entregado', entregado_por: employee.full_name, entregado_fecha: new Date().toISOString() }
          : { status: 'pendiente', entregado_por: '', entregado_fecha: '' };
        await M.update(it.id, patch);
        if (operation === 'deliver') await avisarTrabajador(it, 'entregado', '', employee.id);
        return Response.json({ success: true });
      }

      case 'setStatus': {
        if (!isAdmin) return Response.json({ error: 'Solo administradores' }, { status: 403 });
        const status = String(body.status || '');
        if (!['pendiente', 'parcial', 'comprando', 'no_hay', 'entregado'].includes(status)) {
          return Response.json({ success: false, error: 'Estado no válido' }, { status: 400 });
        }
        const found = await M.filter({ id: String(body.id || '') });
        const it = found[0];
        if (!it) return Response.json({ success: false, error: 'No encontrado' }, { status: 404 });
        if (it.tipo !== 'pedido') return Response.json({ success: false, error: 'Solo los pedidos tienen estado.' }, { status: 400 });
        const patch: any = { status, nota_admin: clean(body.nota, 300) };
        if (typeof body.albaranUrl === 'string') {
          const alb = clean(body.albaranUrl, 1000);
          patch.albaran_url = /^https:\/\//i.test(alb) ? alb : '';
        }
        if (status === 'entregado') {
          patch.entregado_por = employee.full_name;
          patch.entregado_fecha = new Date().toISOString();
        } else {
          patch.entregado_por = '';
          patch.entregado_fecha = '';
        }
        await M.update(it.id, patch);
        await avisarTrabajador(it, status, patch.nota_admin, employee.id);
        return Response.json({ success: true });
      }

      case 'remove': {
        const found = await M.filter({ id: String(body.id || '') });
        const it = found[0];
        if (!it) return Response.json({ success: false, error: 'No encontrado' }, { status: 404 });
        const own = it.employee_id === employee.id;
        // Un trabajador solo borra lo suyo y mientras no se haya entregado.
        if (!isAdmin && !(own && it.status !== 'entregado')) {
          return Response.json({ error: 'No autorizado' }, { status: 403 });
        }
        await M.delete(it.id);
        return Response.json({ success: true });
      }

      default:
        return Response.json({ error: 'Operación no válida' }, { status: 400 });
    }
  } catch (error) {
    console.error('materialApi', error?.message);
    return Response.json({ error: error?.message || 'Error' }, { status: 500 });
  }
});
