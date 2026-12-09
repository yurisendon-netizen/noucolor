// Festivos nacionales de Andorra (YYYY-MM-DD). Ese día nadie tiene que fichar:
// no se registran faltas y en el registro mensual sale como día no laborable.
// Mantener igual que src/lib/festivos.js
export const FESTIVOS: Record<string, string> = {
  '2026-01-01': 'Año Nuevo',
  '2026-01-06': 'Reyes',
  '2026-03-14': 'Día de la Constitución',
  '2026-04-03': 'Viernes Santo',
  '2026-04-06': 'Lunes de Pascua',
  '2026-05-01': 'Fiesta del Trabajo',
  '2026-05-25': 'Lunes de Pentecostés',
  '2026-08-15': 'Asunción',
  '2026-09-08': 'Meritxell',
  '2026-11-01': 'Todos los Santos',
  '2026-12-08': 'Inmaculada Concepción',
  '2026-12-25': 'Navidad',
  '2026-12-26': 'San Esteban',
  '2027-01-01': 'Año Nuevo',
  '2027-01-06': 'Reyes',
  '2027-03-14': 'Día de la Constitución',
  '2027-03-26': 'Viernes Santo',
  '2027-03-29': 'Lunes de Pascua',
  '2027-05-01': 'Fiesta del Trabajo',
  '2027-05-17': 'Lunes de Pentecostés',
  '2027-08-15': 'Asunción',
  '2027-09-08': 'Meritxell',
  '2027-11-01': 'Todos los Santos',
  '2027-12-08': 'Inmaculada Concepción',
  '2027-12-25': 'Navidad',
  '2027-12-26': 'San Esteban',
};

export const esFestivo = (date: string) => Boolean(FESTIVOS[String(date).slice(0, 10)]);
