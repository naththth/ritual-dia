// Registrar numa frase: fala ou escreve, confere e grava. Fica no alto do Registrar.
import { Acao } from '../ui/acao';
import { useState } from 'react';
import { Send, Sparkles, X } from 'lucide-react';
import { aiAvailable } from '../domain/ai';
import { entender, gravar, type Registro } from '../domain/captura';
import { valorTexto } from '../domain/rastreadores';
import { MicButton, appendText } from '../ui/Dictation';
import { shortLabel, todayKey, type DateKey } from '../lib/dates';
import { haptic, toast } from '../state/store';
import { useModulos } from '../db/hooks';

const n1 = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
export function linha(r: Registro, aberto: DateKey = todayKey()): { t: string; s: string } {
  const dia = 'data' in r && r.data && r.data !== todayKey() ? shortLabel(r.data) : aberto !== todayKey() ? 'hoje' : '';
  const j = (...x: (string | number | false | undefined)[]) => x.filter(Boolean).join(', ');
  switch (r.tipo) {
    case 'agua': return { t: `Água, ${r.ml} mL`, s: dia };
    case 'refeicao': return { t: r.rotulo, s: j(...r.itens.map((i) => `${i.nome} ${i.gramas} g${i.foodId ? '' : ' (estimado)'}`), dia) };
    case 'treino': return { t: r.nome, s: j(r.minutos && `${r.minutos} min`, r.km && `${n1(r.km)} km`, r.esforco && `esforço ${r.esforco}`, r.nota, dia) };
    case 'tarefa': return { t: r.titulo, s: j('Tarefa', r.data ? (r.data === todayKey() ? 'hoje' : shortLabel(r.data)) : 'sem dia', r.hora) };
    case 'habito': return { t: r.habito.title, s: j('Hábito feito', dia) };
    case 'rastreador': return { t: r.tracker.nome, s: j(valorTexto(r.tracker, r.valor), dia) };
    case 'cafe': return { t: r.rotulo, s: j(`${r.mg} mg de cafeína`, r.hora, dia) };
    case 'peso': return { t: `Peso, ${n1(r.kg)} kg`, s: dia };
  }
}

export function CapturaBox({ date, onDone }: { date: DateKey; onDone: () => void }) {
  const on = useModulos();
  const [txt, setTxt] = useState('');
  const [busy, setBusy] = useState(false);
  const [lista, setLista] = useState<Registro[] | null>(null);
  const [aviso, setAviso] = useState('');
  if (!aiAvailable()) return null;
  const enviar = async () => {
    if (!txt.trim() || busy) return;
    setBusy(true); setAviso(''); setLista(null);
    try {
      const r = await entender(txt.trim(), date);
      setLista(r.registros.length ? r.registros : null);
      setAviso(r.duvida ?? (r.registros.length ? '' : 'Não encontrei nada para registrar nessa frase. Diga o que fez, com quantidade se souber.'));
    } catch (e: any) { setAviso(e.message); } finally { setBusy(false); }
  };
  const confirmar = async () => {
    if (!lista) return;
    setBusy(true);
    try { await gravar(lista); haptic(); setTxt(''); setLista(null); onDone(); }
    catch (e: any) { toast(e?.message ?? 'Não consegui registrar.', undefined, 'error'); } finally { setBusy(false); }
  };
  const exemplo = on.has('dieta') ? 'Ex.: almocei arroz, feijão e frango, bebi 500 mL de água' : on.has('treino') ? 'Ex.: corri 5 km em 32 minutos, foi puxado' : on.has('tarefas') ? 'Ex.: ligar para o contador na sexta às 10h' : 'Conte o que fez hoje';
  return (
    <div className="cap" data-testid="captura">
      <div className="composer">
        <textarea rows={2} value={txt} onChange={(e) => setTxt(e.target.value)} placeholder={exemplo} aria-label="Conte o que fez" data-testid="captura-texto" />
        <MicButton compact label="Falar" onText={(t) => setTxt((x) => appendText(x, t))} />
        <Acao className="composer-send" onClick={enviar} disabled={!txt.trim() || busy} aria-label="Entender" data-testid="captura-enviar"><Send size={18} /></Acao>
      </div>
      {busy && !lista && <p className="small cap-msg"><Sparkles size={15} />Lendo o que você contou…</p>}
      {aviso && <p className="small cap-msg" role="status">{aviso}</p>}
      {lista && (
        <div className="cap-lista" data-testid="captura-lista">
          <b className="small">Confira antes de registrar</b>
          {lista.map((r, i) => { const l = linha(r, date); return (
            <div key={i} className="cap-item"><span className="grow"><b>{l.t}</b>{l.s && <span className="small">{l.s}</span>}</span>
              <button className="icon-btn" aria-label={`Tirar ${l.t}`} onClick={() => { const n = lista.filter((_, k) => k !== i); setLista(n.length ? n : null); }}><X size={18} /></button></div>
          ); })}
          <Acao className="btn btn-ink btn-block" onClick={confirmar} disabled={busy} data-testid="captura-ok">{lista.length === 1 ? 'Registrar' : `Registrar os ${lista.length}`}</Acao>
        </div>
      )}
    </div>
  );
}
