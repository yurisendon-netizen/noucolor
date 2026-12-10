import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Clock, FileText, ShieldCheck, Users,
  CalendarCheck, Receipt, MapPin, BookOpen, LogOut, X, ChevronLeft, Timer, BarChart3, TrendingUp, User, Bell, PiggyBank, CalendarDays, ClipboardList, Calendar, Palmtree, Package
} from 'lucide-react';
import { useCustomAuth } from '@/lib/CustomAuthContext';

const navItems = [
  { path: '/', label: 'Inicio', icon: LayoutDashboard, adminOnly: false },
  { path: '/control-horario', label: 'Control Horario', icon: Clock, adminOnly: false },
  { path: '/horas-extras', label: 'Horas Extras', icon: Timer, adminOnly: false },
  { path: '/material', label: 'Material', icon: Package, adminOnly: false },
  { path: '/partes-diarios', label: 'Partes diarios', icon: ClipboardList, adminOnly: false },
  { path: '/calendario', label: 'Calendario', icon: Calendar, adminOnly: false },
  { path: '/partes-trabajo', label: 'Partes de Trabajo', icon: FileText, adminOnly: false },
  { path: '/vacaciones', label: 'Vacaciones', icon: Palmtree, adminOnly: false },
  { path: '/justificantes', label: 'Justificantes', icon: ShieldCheck, adminOnly: false },

  // Solo para Administradores
  { path: '/nominas', label: 'Nóminas', icon: Receipt, adminOnly: false },
  { path: '/informes', label: 'Informes', icon: BarChart3, adminOnly: true },
  { path: '/registro-fichajes', label: 'Registro de fichajes', icon: CalendarDays, adminOnly: true },
  { path: '/estadisticas', label: 'Estadísticas', icon: TrendingUp, adminOnly: true },
  { path: '/balance-obras', label: 'Balance de Obras', icon: PiggyBank, adminOnly: true },
  { path: '/revision-jornadas', label: 'Revisión Jornadas', icon: CalendarCheck, adminOnly: true },
  { path: '/geolocalizacion', label: 'Geolocalización', icon: MapPin, adminOnly: true },
  { path: '/empleados', label: 'Empleados', icon: Users, adminOnly: true },
  { path: '/estado-notificaciones', label: 'Notificaciones', icon: Bell, adminOnly: true },

  { path: '/normas', label: 'Normas Empresa', icon: BookOpen, adminOnly: false },

  { path: '/perfil', label: 'Perfil', icon: User, adminOnly: false },
];

export default function Sidebar({ isOpen, onClose, collapsed, onToggleCollapse }) {
  const location = useLocation();
  const { logout, isAdmin, employee } = useCustomAuth();

  // Filtrar según rol
  const filteredItems = navItems.filter(item => {
    if (item.adminOnly) {
      return isAdmin;
    }
    return true;
  });

  return (
    <>
      {isOpen && (
        <div className="fixed inset-0 bg-black/60 z-[1050] lg:hidden" onClick={onClose} />
      )}

      <aside className={`
        fixed top-0 bottom-0 left-0 z-[1100] 
        bg-sidebar border-r border-border
        transition-all duration-300 ease-in-out
        ${isOpen ? 'translate-x-0' : '-translate-x-full'} 
        lg:translate-x-0 lg:static lg:h-screen
        ${collapsed ? 'w-[72px]' : 'w-64'}
        flex flex-col
      `}>
        <div className={`flex items-center h-16 border-b border-border px-4 ${collapsed ? 'justify-center' : 'justify-between'}`}>
          {!collapsed && (
            <img src="https://media.base44.com/images/public/6a477a12854ad64ff8bd1b46/7e1a8455e_image.png" alt="Noucolor" className="h-9 w-auto" />
          )}
          {collapsed && (
            <img src="https://media.base44.com/images/public/6a477a12854ad64ff8bd1b46/7e1a8455e_image.png" alt="Noucolor" className="h-9 w-auto" />
          )}

          <div className="flex items-center gap-1">
            <button onClick={onClose} className="lg:hidden text-muted-foreground hover:text-foreground">
              <X size={20} />
            </button>
            <button onClick={onToggleCollapse} className="hidden lg:block text-muted-foreground hover:text-foreground">
              <ChevronLeft size={18} className={`transition-transform ${collapsed ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden" style={{ WebkitOverflowScrolling: 'touch' }}>
          <nav className="py-4 px-2 space-y-1">
            {filteredItems.map(item => {
              const Icon = item.icon;
              const active = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={onClose}
                  title={collapsed ? item.label : undefined}
                  className={`
                    relative flex items-center gap-3 px-3 py-3.5 rounded-lg text-sm font-medium
                    transition-colors duration-150
                    ${active
                      ? 'text-primary'
                      : 'text-muted-foreground hover:text-foreground hover:bg-secondary/40'
                    }
                    ${collapsed ? 'justify-center' : ''}
                  `}
                >
                  {active && !collapsed && (
                    <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-full bg-primary" aria-hidden="true" />
                  )}
                  <Icon size={20} className="shrink-0" strokeWidth={active ? 2.25 : 2} />
                  {!collapsed && <span>{item.label}</span>}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="p-2 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] border-t border-border">
          <button
            onClick={logout}
            className={`
              flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium w-full
              text-muted-foreground hover:text-foreground hover:bg-secondary/40 transition-colors
              ${collapsed ? 'justify-center' : ''}
            `}
          >
            <LogOut size={20} className="shrink-0" />
            {!collapsed && <span>Cerrar Sesión</span>}
          </button>
        </div>
      </aside>
    </>
  );
}