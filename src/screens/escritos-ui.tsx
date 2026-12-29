// "O que você escreveu", em Sua semana: o fio que a IA encontrou, a manhã ao lado da noite e a nuvem das últimas semanas.
import { useState } from 'react';
import { Check, Dumbbell, Moon, PenLine, Sun, Target } from 'lucide-react';
import { isoWeekday, shortLabel, WEEKDAY_LONG, type DateKey } from '../lib/dates';
import { emNuvem, SEMANAS_NUVEM, type dadosEscritos, type Escrito, type Fio, type ManhaNoite, type PalavraNuvem } from '../domain/escritos';

const ONDE = { am: 'de manhã', pm: 'à noite', checkin: 'no check-in' };
const diaInteiro = (d: DateKey) => `${WEEKDAY_LONG[isoWeekday(d)]}, ${d.slice(8)}/${d.slice(5, 7)}`;
const plural = (n: number, um: string, mais: string) => `${n} ${n === 1 ? um : mais}`;

function Fala({ icone, quando, e }: { icone: JSX.Element; quando: string; e?: Escrito }) {
  return (
    <div className="es-fala">
      <span className="es-quando">{icone} {quando}</span>
      {e ? <>{e.pergunta && <span className="es-q">{e.pergunta}</span>}<p>{e.texto}</p></> : <p className="es-vazio">Sem resposta</p>}
    </div>
  );
}

function Dia({ d }: { d: ManhaNoite }) {
  const temFato = d.treinoMin > 0 || d.foco.length > 0 || d.feitas.length > 0;
  return (
    <article className="es-dia" data-testid="es-dia">
      <h3>{diaInteiro(d.date)}</h3>
      <Fala icone={<Sun size={15} />} quando="De manhã" e={d.manha} />
      {temFato && <div className="es-fatos">
        {d.treinoMin > 0 && <span><Dumbbell size={14} /> Treinou {Math.round(d.treinoMin)} min</span>}
        {d.foco.map((f) => <span key={f.titulo} className={f.feita ? 'ok' : ''}>{f.feita ? <Check size={14} strokeWidth={3} /> : <Target size={14} />} {f.titulo}{f.feita ? '' : ' - em aberto'}</span>)}
        {d.feitas.length > 0 && <span className="ok"><Check size={14} strokeWidth={3} /> {plural(d.feitas.length, d.foco.length ? 'outra tarefa concluída' : 'tarefa concluída', d.foco.length ? 'outras tarefas concluídas' : 'tarefas concluídas')}</span>}
      </div>}
      <Fala icone={<Moon size={15} />} quando="À noite" e={d.noite} />
    </article>
  );
}

function Nuvem({ palavras }: { palavras: PalavraNuvem[] }) {
  const [sel, setSel] = useState<string>();
  const max = palavras[0].n, min = palavras[palavras.length - 1].n;
  // Palavra comprida não passa da largura do celular mais estreito.
  const corpo = (p: PalavraNuvem) => Math.min(16 + (max === min ? 6 : ((p.n - min) / (max - min)) * 20), 300 / p.palavra.length);
  const aberta = palavras.find((p) => p.chave === sel);
  return (
    <section className="block b-paper es-nuvem anim-rise" data-testid="es-nuvem">
      <div className="bh"><h2>Palavras que voltaram</h2></div>
      <p className="small">Nas suas respostas das últimas {SEMANAS_NUVEM} semanas. Toque numa palavra para ver onde ela apareceu.</p>
      <div className="es-palavras">
        {emNuvem(palavras).map((p) => (
          <button key={p.chave} className={`es-p p${palavras.indexOf(p) % 3}`} style={{ fontSize: corpo(p) }} aria-pressed={sel === p.chave} aria-label={`${p.palavra}, em ${p.n} respostas`} onClick={() => setSel(sel === p.chave ? undefined : p.chave)} data-testid="es-palavra">{p.palavra}</button>
        ))}
      </div>
      {aberta && <div className="es-onde" data-testid="es-onde">
        <b>Em {aberta.n} respostas</b>
        <ul>{[...aberta.onde].reverse().map((e, i) => <li key={i}><span className="small">{shortLabel(e.date)}, {ONDE[e.origem]}</span><p>{e.texto}</p></li>)}</ul>
      </div>}
    </section>
  );
}

const A_VISTA = 2;
export function EscritosDaSemana({ dados, fio }: { dados: Awaited<ReturnType<typeof dadosEscritos>>; fio?: Fio }) {
  const [todos, setTodos] = useState(false);
  const { dias, nuvem } = dados;
  const temNuvem = nuvem.length >= 3;
  if (!dias.length && !temNuvem) return null;
  const vista = todos ? dias : dias.slice(-A_VISTA);
  return (
    <section data-testid="week-escritos">
      <h2 className="section-title es-titulo"><PenLine size={19} /> O que você escreveu</h2>
      {fio && <div className="block es-fio anim-rise" data-testid="es-fio">
        <span className="label">O fio da semana</span>
        <p className="wk-text">{fio.texto}</p>
        {fio.citacoes.map((c) => <blockquote key={c.data + c.trecho}>“{c.trecho}”<cite>{diaInteiro(c.data)}</cite></blockquote>)}
      </div>}
      {vista.map((d) => <Dia key={d.date} d={d} />)}
      {dias.length > A_VISTA && <button className="pill-act pa-ghost es-mais" onClick={() => setTodos(!todos)} data-testid="es-todos">{todos ? 'Mostrar menos' : `Ver os ${dias.length} dias`}</button>}
      {temNuvem && <Nuvem palavras={nuvem} />}
    </section>
  );
}
