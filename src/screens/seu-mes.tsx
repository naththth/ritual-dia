// Seu mês: o relatório que chega por e-mail no dia 1, para quem está no Começo, com os números das áreas, a leitura da IA e o que cada plano abre.
// A tela mostra o relatório guardado; nada aqui pede à IA. Quem decide o plano a destacar é o servidor (src/domain/relatorio.ts).
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Lock, Sparkles } from 'lucide-react';
import { PLANOS } from '../domain/relatorio';
import { useMeuRelatorio } from '../sync/relatorio';
import { PageHead } from './common';

export function SeuMesScreen() {
  const d = useMeuRelatorio();
  const nav = useNavigate();
  return <div className="screen no-nav sm-tela" data-testid="seu-mes">
    <PageHead title="Seu mês" withDate={false} back={() => nav('/indicadores')} />
    {d === undefined && <p className="muted">Abrindo…</p>}
    {d === null && <section className="block b-paper" data-testid="sm-vazio"><h2>Ainda não há relatório</h2><p className="small" style={{ margin: '8px 0 0' }}>O relatório do mês chega no dia 1, para quem registrou em pelo menos 10 dias do mês anterior.</p></section>}
    {d && <>
      <p className="sm-sub">{d.nomeMes.charAt(0).toUpperCase() + d.nomeMes.slice(1)}, em {d.dias} {d.dias === 1 ? 'dia com registro' : 'dias com registro'}</p>
      {d.areas.map((a) => <section key={a.id} className="block b-paper sm-area" data-testid={`sm-area-${a.id}`}>
        <div className="bh"><h2>{a.titulo}</h2></div>
        <dl className="sm-linhas">{a.linhas.map((l) => <div key={l.rotulo}><dt>{l.rotulo}</dt><dd className="num">{l.valor}</dd></div>)}</dl>
      </section>)}
      <section className="block b-honey sm-leitura" data-testid="sm-leitura">
        <div className="bh"><h2>Como a IA lê o seu mês</h2></div>
        <p className="small sm-rotulo">{d.leituraDe === 'ia' ? 'Escrita pela IA da Rittu' : 'O mês em poucas palavras'}</p>
        {d.cruzamento && <p className="sm-cruz"><b>{d.cruzamento.titulo}.</b> {d.cruzamento.fato}</p>}
        {d.leitura.map((p, i) => <p key={i}>{p}</p>)}
      </section>
      {d.teasers.length > 0 && <section className="block b-paper" data-testid="sm-teasers">
        <div className="bh"><h2>O que mais a IA lê</h2></div>
        <p className="small">Cruzamentos que o seu mês já permite. A leitura completa de cada um fica nos planos com IA.</p>
        <ul className="sm-teasers">{d.teasers.map((t) => <li key={t.id}><span>{t.titulo}</span><span className="sm-trava"><Lock size={13} aria-hidden /> Planos com IA</span></li>)}</ul>
      </section>}
      <section className="sm-planos" data-testid="sm-planos">
        <h2 className="sm-h">O que cada plano abre</h2>
        <p className="small">Cada plano inclui o que está listado, até o máximo de cada item. Para ter mais, é só passar para o seguinte.</p>
        {PLANOS.map((p) => {
          const rec = p.id === d.recomendado.plano;
          return <article key={p.id} className={`block ${rec ? 'b-honey' : 'b-paper'} sm-plano`} data-testid={`sm-plano-${p.id}`}>
            {rec && <p className="small sm-combina"><Sparkles size={14} aria-hidden /> Combina com o seu uso: {d.recomendado.motivo}</p>}
            <h3>{p.nome}{p.id === 'gratis' && <span className="small muted"> (o seu plano agora)</span>}</h3>
            <ul>{p.tem.map((t) => <li key={t}>{t}</li>)}</ul>
          </article>;
        })}
      </section>
      <button className="btn btn-ink btn-block" onClick={() => nav('/planos')} data-testid="sm-ver-planos">Ver os planos<ChevronRight size={18} aria-hidden /></button>
    </>}
  </div>;
}
