import { DicaDaArea } from '../ui/Guia';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, Droplet, Utensils, Dumbbell, Target, Repeat2, Tags, CalendarRange, Sparkles, BookmarkCheck } from 'lucide-react';
import { useAll, useSettings } from '../db/hooks';
import { useApp } from '../state/store';
import { TopBar } from './common';
import { Chip, Empty, ArtLeaf, UndoSlot } from '../ui/ui';
import { TaskRow, TaskSheet } from './tasks';
import { GTasksStatus } from './career';
import { matchesSearch } from '../domain/rules';
import { PRIORITIES, type Priority, type Task, type TaskStatus } from '../db/types';
import { shortLabel, todayKey } from '../lib/dates';

type Sort = 'prioridade' | 'recentes' | 'custo' | 'tempo';

export function ListsScreen() {
  const nav = useNavigate();
  return (
    <div className="screen" data-testid="lists-screen">
      <TopBar />
      <div className="row between" style={{ margin: '8px 0 14px', alignItems: 'center' }}>
        <h1 className="page-title page-big" style={{ margin: 0 }}>Tarefas</h1>
        <button className="link" onClick={() => nav('/biblioteca/categorias')} data-testid="task-categories"><Tags size={15} style={{ marginRight: 6, verticalAlign: '-2px' }} />Categorias</button>
      </div>
      <DicaDaArea area="tarefas" />
      <GTasksStatus />
      <UndoSlot scope="task" />
      <Tasks />
    </div>
  );
}

function Tasks() {
  const tasks = useAll('task');
  const cats = useAll('category');
  const settings = useSettings();
  const date = useApp((s) => s.date);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [prio, setPrio] = useState<Priority | ''>('');
  const [status, setStatus] = useState<TaskStatus>('pendente');
  const [owner, setOwner] = useState('');
  const [sort, setSort] = useState<Sort>('prioridade');
  const [edit, setEdit] = useState<Task | undefined>();
  const [creating, setCreating] = useState(false);
  const list = (tasks ?? [])
    .filter((t) => t.status === status && (!cat || t.categoryId === cat) && (!prio || t.priority === prio) && (!owner || (t.owner ?? 'Eu') === owner) && matchesSearch(t, q))
    .sort((a, b) => {
      if (sort === 'recentes') return b.createdAt - a.createdAt;
      if (sort === 'custo') return (a.costEst ?? Infinity) - (b.costEst ?? Infinity);
      if (sort === 'tempo') return (a.minutes ?? Infinity) - (b.minutes ?? Infinity);
      return PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) || a.title.localeCompare(b.title);
    });
  // Resumo no topo: o que está aberto, o que está no dia, o que é urgente e o que ficou para trás.
  const today = todayKey();
  const open = (tasks ?? []).filter((t) => t.status === 'pendente');
  const inDay = open.filter((t) => t.plannedDate === date).length;
  const high = open.filter((t) => t.priority === 'alta').length;
  const late = open.filter((t) => t.plannedDate && t.plannedDate < today).length;
  return (
    <section style={{ marginTop: 14 }}>
      <div className="tk-sum" data-testid="tasks-summary">
        <button className="tk-s t-ink" onClick={() => { setPrio(''); setStatus('pendente'); }}><b className="num">{open.length}</b><span>abertas</span></button>
        <button className="tk-s t-honey" onClick={() => setSort('prioridade')}><b className="num">{inDay}</b><span>no dia</span></button>
        <button className={`tk-s t-wine ${prio === 'alta' ? 'on' : ''}`} onClick={() => setPrio(prio === 'alta' ? '' : 'alta')}><b className="num">{high}</b><span>alta prioridade</span></button>
        <div className={`tk-s ${late ? 't-rose' : 't-paper'}`}><b className="num">{late}</b><span>atrasadas</span></div>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Search size={18} style={{ position: 'absolute', left: 14, top: 15, color: 'var(--ink-2)' }} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar tarefas" style={{ paddingLeft: 40 }} aria-label="Buscar tarefas" data-testid="lists-search" />
        </div>
        <button className="btn btn-ink" style={{ padding: '0 14px' }} aria-label="Nova tarefa" onClick={() => setCreating(true)}><Plus size={20} /></button>
      </div>
      <div className="chips scroll" style={{ margin: '10px -16px 0' }}>
        <Chip on={!cat} onClick={() => setCat('')}>Todas</Chip>
        {cats?.filter((c) => !c.archived).sort((a, b) => a.order - b.order).map((c) => <Chip key={c.id} on={cat === c.id} onClick={() => setCat(cat === c.id ? '' : c.id)}>{c.name}</Chip>)}
      </div>
      <div className="chips scroll" style={{ margin: '8px -16px 0' }}>
        {PRIORITIES.map((p) => <Chip key={p} color="wine" on={prio === p} onClick={() => setPrio(prio === p ? '' : p)}>{{ alta: 'Alta', media: 'Média', baixa: 'Baixa' }[p]}</Chip>)}
        {(settings?.owners ?? []).map((o) => <Chip key={o} on={owner === o} onClick={() => setOwner(owner === o ? '' : o)}>{o}</Chip>)}
      </div>
      <div className="row between" style={{ margin: '10px 0 2px', gap: 8 }}>
        <select value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)} aria-label="Situação" style={{ width: 'auto', minHeight: 40, padding: '6px 10px' }}>
          <option value="pendente">Pendentes</option><option value="concluida">Concluídas</option><option value="arquivada">Arquivadas</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Ordenar" style={{ width: 'auto', minHeight: 40, padding: '6px 10px' }}>
          <option value="prioridade">Por prioridade</option><option value="recentes">Mais recentes</option><option value="custo">Menor custo</option><option value="tempo">Menor tempo</option>
        </select>
      </div>
      <p className="tiny muted" style={{ margin: '6px 0 0' }}>{list.length} {list.length === 1 ? 'tarefa' : 'tarefas'}. O ícone de calendário adiciona a {shortLabel(date)}.</p>
      <div className="list">
        {list.map((t) => <TaskRow key={t.id} t={t} cats={cats} date={date} onOpen={() => setEdit(t)} showPlan />)}
      </div>
      {list.length === 0 && <Empty art={<ArtLeaf />} text={q ? 'Nada encontrado com essa busca.' : 'Nenhuma tarefa aqui.'} action={<button className="btn btn-ink" onClick={() => setCreating(true)}>Nova tarefa</button>} />}
      <TaskSheet open={!!edit} onClose={() => setEdit(undefined)} task={edit} />
      <TaskSheet open={creating} onClose={() => setCreating(false)} defaults={cat ? { categoryId: cat } : undefined} />
    </section>
  );
}

export const LIBRARY = [
  { id: 'produtos', label: 'Produtos de cuidados', icon: <Droplet size={20} />, c: 'var(--rose)' },
  { id: 'plano-pele', label: 'Rotina de cuidados', icon: <Sparkles size={20} />, c: 'var(--rose)', path: '/plano/skin' },
  { id: 'alimentos', label: 'Alimentos', icon: <Utensils size={20} />, c: 'var(--honey)' },
  { id: 'refeicoes', label: 'Refeições favoritas', icon: <BookmarkCheck size={20} />, c: 'var(--honey)' },
  { id: 'plano-alimentacao', label: 'Plano de alimentação', icon: <CalendarRange size={20} />, c: 'var(--honey)', path: '/plano/food' },
  { id: 'modalidades', label: 'Modalidades de treino', icon: <Dumbbell size={20} />, c: 'var(--blue)' },
  { id: 'treinos', label: 'Sessões de treino', icon: <Repeat2 size={20} />, c: 'var(--blue)' },
  { id: 'plano-treino', label: 'Plano de treino', icon: <CalendarRange size={20} />, c: 'var(--blue)', path: '/plano/training' },
  { id: 'habitos', label: 'Hábitos', icon: <Repeat2 size={20} />, c: 'var(--olive)' },
  { id: 'metas', label: 'Metas', icon: <Target size={20} />, c: 'var(--olive)' },
  { id: 'categorias', label: 'Categorias de tarefas', icon: <Tags size={20} />, c: 'var(--wine-ink)' }
];

