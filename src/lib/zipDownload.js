import JSZip from 'jszip';

// Mete varios PDFs en una sola carpeta (.zip) y la descarga.
// archivos: [{ nombre: 'Nomina_Juan.pdf', blob }]  ·  carpeta: nombre de la carpeta dentro del zip
export async function descargarCarpetaZip(archivos, carpeta) {
  const limpio = (s) => String(s || 'archivo').replace(/[\\/:*?"<>|]+/g, '_').trim();
  const dir = limpio(carpeta || 'Descarga');
  const zip = new JSZip();
  const usados = new Set();
  for (const a of archivos) {
    let nombre = limpio(a.nombre);
    // Si dos archivos se llaman igual, se numera el segundo para que no se pise
    let n = 2;
    while (usados.has(nombre.toLowerCase())) nombre = limpio(a.nombre).replace(/(\.[^.]+)?$/, `_${n++}$1`);
    usados.add(nombre.toLowerCase());
    zip.file(`${dir}/${nombre}`, a.blob);
  }
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${dir}.zip`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export const fechaHoyTxt = () => new Date().toISOString().slice(0, 10);
