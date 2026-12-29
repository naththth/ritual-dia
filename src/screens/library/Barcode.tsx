// Leitor de código de barras pela câmera: o do navegador, quando existe (Chrome no Android), ou o nosso (iPhone e computador). Sem câmera, dá para digitar.
import { Acao } from '../../ui/acao';
import { useEffect, useRef, useState } from 'react';
import { ScanBarcode } from 'lucide-react';
import { Sheet } from '../../ui/ui';
import { toast } from '../../state/store';
import { lookupBarcode, temTabela, type OffFood } from '../../domain/nutrition';

export function BarcodeButton({ onFound, label, tile, semTabela }: { onFound: (o: OffFood) => void; label?: string; tile?: boolean; /** Aceita produto sem tabela nutricional (o cadastro completa). */ semTabela?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {tile ? (
        <button className="add-mode" onClick={() => setOpen(true)} data-testid="barcode-tile"><ScanBarcode size={22} strokeWidth={1.8} /><span>Código de barras</span></button>
      ) : (
        <button className={label ? 'btn btn-soft btn-sm' : 'icon-btn'} aria-label="Ler código de barras" onClick={() => setOpen(true)} data-testid="barcode-open">
          <ScanBarcode size={20} />{label}
        </button>
      )}
      <BarcodeSheet open={open} semTabela={semTabela} onClose={() => setOpen(false)} onFound={(o) => { setOpen(false); onFound(o); }} />
    </>
  );
}

function BarcodeSheet({ open, onClose, onFound, semTabela }: { open: boolean; semTabela?: boolean; onClose: () => void; onFound: (o: OffFood) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const supported = typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

  const find = async (c: string) => {
    const clean = c.replace(/\D/g, '');
    if (clean.length < 8) { toast('Código incompleto.', undefined, 'error'); return; }
    setBusy(true); setStatus(`Procurando ${clean}…`);
    try {
      const o = await lookupBarcode(clean);
      if (o && o.name && (semTabela || temTabela(o))) onFound(o);
      else if (o && o.name) setStatus(`Achei ${o.name}, mas a base não tem a tabela nutricional dele. Toque em "Rótulo ou nome" para ler a tabela da embalagem ou usar os valores de um parecido.`);
      else setStatus('Esse produto ainda não está na base. Cadastre pelo "Novo alimento" e leia a tabela nutricional pela foto.');
    } catch { setStatus('Não consegui buscar agora. Confira a internet.'); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    if (!open || !supported) return;
    let stream: MediaStream | undefined;
    let stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } });
        if (stop || !video.current) { stream.getTracks().forEach((t) => t.stop()); return; }
        video.current.srcObject = stream;
        await video.current.play();
        const v = video.current;
        let ler: () => Promise<string | undefined>;
        if ('BarcodeDetector' in window) {
          const det = new (window as any).BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
          ler = async () => (await det.detect(v))?.[0]?.rawValue;
        } else {
          const m = await import('../../lib/codigoDeBarras').catch(() => undefined);
          if (!m) { stream.getTracks().forEach((t) => t.stop()); if (!stop) setStatus('Não consegui abrir o leitor. Confira a internet ou digite o código.'); return; }
          ler = async () => m.lerQuadro(v);
        }
        if (stop) return;
        setStatus('Aponte para o código de barras.');
        const loop = async () => {
          if (stop || !video.current) return;
          try {
            const lido = await ler();
            if (lido && !stop) { stop = true; navigator.vibrate?.(60); await find(lido); return; }
          } catch { /* quadro ruim */ }
          setTimeout(loop, 250);
        };
        loop();
      } catch { setStatus('Sem acesso à câmera. Libere a câmera para o Rittu ou digite o código.'); }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [open]);

  return (
    <Sheet open={open} onClose={onClose} title="Código de barras" testId="barcode-sheet">
      {supported && <video ref={video} playsInline muted style={{ width: '100%', borderRadius: 16, background: '#000', aspectRatio: '4 / 3', objectFit: 'cover' }} />}
      {status && <p className="small" style={{ marginTop: 10 }}>{status}</p>}
      <span className="label">{supported ? 'Ou digite o código' : 'Digite o número embaixo das barras'}</span>
      <div className="row" style={{ gap: 8 }}>
        <input type="tel" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} placeholder="7896..." aria-label="Código de barras" />
        <Acao className="btn btn-ink" disabled={busy} onClick={() => find(code)}>Buscar</Acao>
      </div>
    </Sheet>
  );
}
