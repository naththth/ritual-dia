// Entrega o arquivo com os dados dela (portabilidade): compartilha no celular ou baixa.
import { setMeta } from '../db/db';
import { backupFileName, buildBackup } from './backup';

export async function levarDados(comFotos: boolean): Promise<boolean> {
  const b = await buildBackup(comFotos);
  const file = new File([JSON.stringify(b)], backupFileName(), { type: 'application/json' });
  await setMeta('lastBackup', Date.now());
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Backup do Ritual' }); return false; } catch { /* cancelado: baixa o arquivo */ }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}
