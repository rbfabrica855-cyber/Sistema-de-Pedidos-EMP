export interface PaqueteLeptonLeido {
  carpetaOrigen: string;
  xmlNombre: string;
  xmlContenido: string;
  tempTxt: string;
  archivosEmf: { nombre: string; base64: string }[];
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

/**
 * Lee archivos seleccionados (.xml, .emf y temp.txt) para importación o re-importación de un pedido.
 */
export async function leerPaqueteLeptonUnico(files: File[]): Promise<PaqueteLeptonLeido | null> {
  let xmlFile: File | undefined;
  let tempFile: File | undefined;
  const emfFiles: File[] = [];
  let carpetaOrigen = '';

  for (const f of files) {
    const ext = f.name.split('.').pop()?.toLowerCase() || '';
    if (!['xml', 'emf', 'txt'].includes(ext)) continue;

    if (!carpetaOrigen) {
      const rel = (f as any).webkitRelativePath || '';
      const parts = rel.split('/').filter(Boolean);
      if (parts.length > 1) {
        carpetaOrigen = parts.slice(0, -1).join('/');
      }
    }

    if (ext === 'xml') {
      if (!xmlFile || f.name.toUpperCase() !== 'LEPTON.XML') {
        xmlFile = f;
      }
    } else if (ext === 'txt' && f.name.toLowerCase() === 'temp.txt') {
      tempFile = f;
    } else if (ext === 'emf') {
      emfFiles.push(f);
    }
  }

  if (!xmlFile && emfFiles.length === 0) {
    return null;
  }

  const xmlContenido = xmlFile ? await xmlFile.text() : '';
  const tempTxt = tempFile ? await tempFile.text() : '';
  const archivosEmf = await Promise.all(
    emfFiles.map(async (ef) => ({
      nombre: ef.name,
      base64: await fileToBase64(ef),
    }))
  );

  return {
    carpetaOrigen,
    xmlNombre: xmlFile ? xmlFile.name : '',
    xmlContenido,
    tempTxt,
    archivosEmf,
  };
}
