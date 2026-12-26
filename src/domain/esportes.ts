// Esportes que a pessoa pratica: escolhe da lista, quantos quiser. Cada um vira modalidade no registro de treino
// e vai no perfil, para a treinadora montar a semana em volta do que ela faz de verdade.
import type { ModalityExtra } from '../db/types';
import { all, create, update } from '../db/db';

/** [nome, como mais as pessoas procuram, o que se registra]. Os 12 primeiros aparecem sem procurar. */
type E = [string, string?, ModalityExtra?];
const LISTA: E[] = [
  ['Musculação', 'academia peso hipertrofia', 'muscle'], ['Corrida', 'correr rua esteira cooper', 'distance'], ['Caminhada', 'andar', 'distance'], ['Ciclismo', 'bike bicicleta pedal mtb speed mywhoosh zwift', 'distance'],
  ['Natação', 'nadar piscina', 'distance'], ['Yoga', 'ioga'], ['Pilates', 'reformer'], ['CrossFit', 'cross funcional wod'],
  ['Futebol', 'fut7 society campo pelada'], ['Beach tennis', 'praia raquete'], ['Dança', 'zumba ritmos fitdance'], ['Treino funcional', 'circuito hiit'],
  ['Triathlon', 'triatlo ironman', 'combo'], ['Duathlon', 'duatlo', 'combo'], ['Corrida de trilha', 'trail montanha', 'distance'], ['Trilha', 'hiking trekking caminhada montanha', 'distance'],
  ['LPO', 'levantamento olimpico arranco arremesso'], ['Powerlifting', 'levantamento basico terra supino agachamento forca', 'muscle'], ['Calistenia', 'peso do corpo barra'], ['HIIT', 'intervalado tabata'],
  ['Spinning', 'bike indoor aula'], ['Mobilidade e alongamento', 'flexibilidade'], ['Hyrox', 'corrida funcional'], ['Kettlebell', 'girya'],
  ['Futsal', 'futebol de salao quadra'], ['Vôlei', 'volei volleyball quadra'], ['Vôlei de praia', 'volei areia'], ['Futevôlei', 'futevolei praia areia'], ['Basquete', 'basketball'], ['Handebol', 'handball'], ['Rugby', 'rugbi'], ['Futebol americano', 'flag football'], ['Beisebol', 'baseball softbol'],
  ['Tênis', 'tennis raquete'], ['Padel', 'paddle raquete'], ['Pickleball', 'raquete'], ['Squash', 'raquete'], ['Badminton', 'peteca raquete'], ['Tênis de mesa', 'pingue-pongue ping pong'], ['Golfe', 'golf'],
  ['Jiu-jitsu', 'bjj luta'], ['Muay thai', 'luta boxe tailandes'], ['Boxe', 'boxing luta'], ['Kickboxing', 'luta'], ['Judô', 'judo luta'], ['Karatê', 'karate luta'], ['Taekwondo', 'luta'], ['MMA', 'luta livre'], ['Capoeira', 'roda'], ['Krav maga', 'defesa pessoal'], ['Esgrima', 'espada'],
  ['Balé', 'ballet danca'], ['Pole dance', 'danca'], ['Ginástica artística', 'olimpica acrobacia'], ['Barre', 'ballet fitness'],
  ['Escalada', 'climbing boulder'], ['Surfe', 'surf onda prancha'], ['Stand up paddle', 'sup remo prancha'], ['Remo', 'rowing canoagem ergometro', 'distance'], ['Canoagem', 'caiaque canoa havaiana', 'distance'], ['Hidroginástica', 'agua piscina'], ['Polo aquático', 'piscina'], ['Mergulho', 'scuba apneia'], ['Kitesurf', 'windsurf vela'],
  ['Skate', 'longboard'], ['Patinação', 'patins inline gelo'], ['Hipismo', 'equitacao cavalo'], ['Tiro com arco', 'arco e flecha'], ['Esqui e snowboard', 'ski neve']
];
export const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const ESPORTES = LISTA.map(([nome, busca = '', extra = null]) => ({ nome, extra, chave: semAcento(`${nome} ${busca}`) }));
export const POPULARES = ESPORTES.slice(0, 12).map((e) => e.nome);

/** Procura pelo nome ou pelo jeito que as pessoas chamam. Quem começa igual vem antes. */
export function procurarEsporte(texto: string, max = 8): string[] {
  const q = semAcento(texto);
  if (!q) return [];
  const nota = (e: (typeof ESPORTES)[number]) => { const n = semAcento(e.nome); return n === q ? 0 : n.startsWith(q) ? 1 : e.chave.split(' ').some((p) => p.startsWith(q)) ? 2 : e.chave.includes(q) ? 3 : 9; };
  return ESPORTES.map((e) => [nota(e), e.nome] as const).filter(([n]) => n < 9).sort((a, b) => a[0] - b[0]).slice(0, max).map(([, n]) => n);
}
/** Nome que não está na lista: entra como ela escreveu, com a primeira letra maiúscula. */
export const nomeLivre = (t: string) => { const x = t.trim().replace(/\s+/g, ' ').slice(0, 40); return x && x[0].toUpperCase() + x.slice(1); };
export const mesmoEsporte = (a: string, b: string) => semAcento(a) === semAcento(b);

/** Cada esporte escolhido aparece como modalidade no registro. O que já existe não é duplicado; tirar da lista não apaga nada. */
export async function garantirModalidades(nomes: string[]) {
  const mods = await all('modality');
  let ordem = Math.max(10, ...mods.map((m) => m.order ?? 0));
  for (const nome of nomes) {
    const m = mods.find((x) => mesmoEsporte(x.name, nome));
    if (m) { if (m.archived) await update<'modality'>(m.id, { archived: false }); continue; }
    const id = `mod:${semAcento(nome).replace(/ /g, '-')}`;
    if (!id.slice(4) || mods.some((x) => x.id === id)) continue;
    await create('modality', { id, name: nome, extra: ESPORTES.find((e) => mesmoEsporte(e.nome, nome))?.extra ?? null, order: ++ordem } as Parameters<typeof create<'modality'>>[1]);
  }
}

/** Nome que o relógio dá ao esporte. Mesma tabela em ritual-svc (conferida em tests/unit/esportes.test.ts). */
export const DO_RELOGIO: Record<string, string> = {
  tennis: 'Tênis', tabletennis: 'Tênis de mesa', padel: 'Padel', pickleball: 'Pickleball', squash: 'Squash', badminton: 'Badminton', golf: 'Golfe',
  soccer: 'Futebol', football: 'Futebol', basketball: 'Basquete', volleyball: 'Vôlei', handball: 'Handebol', rugby: 'Rugby', americanfootball: 'Futebol americano', baseball: 'Beisebol',
  rowing: 'Remo', virtualrow: 'Remo', kayaking: 'Canoagem', canoeing: 'Canoagem', standuppaddling: 'Stand up paddle', standuppaddleboarding: 'Stand up paddle', surfing: 'Surfe', kitesurf: 'Kitesurf', kitesurfing: 'Kitesurf',
  rockclimbing: 'Escalada', boxing: 'Boxe', mixedmartialarts: 'MMA', crossfit: 'CrossFit', pilates: 'Pilates', highintensityintervaltraining: 'HIIT', hiit: 'HIIT', dance: 'Dança',
  skateboard: 'Skate', inlineskate: 'Patinação', inlineskating: 'Patinação', iceskate: 'Patinação', iceskating: 'Patinação', horsebackriding: 'Hipismo', alpineski: 'Esqui e snowboard', alpineskiing: 'Esqui e snowboard', snowboard: 'Esqui e snowboard', snowboarding: 'Esqui e snowboard',
  trailrun: 'Corrida de trilha', hike: 'Trilha', hiking: 'Trilha'
};
/** Modalidade do treino que veio do relógio. Só usa um esporte que a pessoa já tem na lista; senão, vale o padrão. */
export function modalidadeDoRelogio(tipo: string | undefined, mods: { id: string; name: string; archived?: boolean }[]): string | undefined {
  const nome = DO_RELOGIO[String(tipo ?? '').toLowerCase().replace(/[^a-z]/g, '')];
  return nome && mods.find((m) => !m.archived && mesmoEsporte(m.name, nome))?.id;
}
