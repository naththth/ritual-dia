// Relatório do mês do plano Começo: números, cruzamentos, conferência da leitura da IA, e-mail e links assinados. Só dados fictícios.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { achadosDoMes, assinar, assuntoDe, calcular, conferirLeitura, dadosDeExemplo, emailHtml, emailTexto, escolherPlano, fatosParaIA, lerClique, lerSair, leituraDeRegra, limites, linksDoEmail, mesAnterior, MIN_DIAS, PLANOS, SISTEMA_IA } from '../../src/domain/relatorio';
import { CATALOGO } from '../../src/domain/planos';

const MES = '2027-02';
const dia = (n: number) => `${MES}-${String(n).padStart(2, '0')}`;
const NOME = 'Ana';

/** Um mês de uma pessoa fictícia: treino em 10 dias, refeições em 14, água em 14, hábitos em 12. */
function mes(): any[] {
  const r: any[] = [
    { id: 'mod1', kind: 'modality', name: 'Musculação' }, { id: 'mod2', kind: 'modality', name: 'Corrida' },
    { id: 'f1', kind: 'food', name: 'Arroz', n: { kcal: 130, p: 2.5, c: 28, f: 0.3 }, measures: [{ label: '1 colher', grams: 25 }] },
    { id: 'f2', kind: 'food', name: 'Frango', n: { kcal: 165, p: 31, c: 0, f: 3.6 } },
    { id: 'h1', kind: 'habit', title: 'Alongar', archived: false }, { id: 'h2', kind: 'habit', title: 'Ler 10 min' }
  ];
  for (let d = 1; d <= 14; d++) {
    const treina = d % 2 === 0 && d <= 20;
    if (treina) r.push({ id: `w${d}`, kind: 'workout', date: dia(d), modalityId: d % 4 === 0 ? 'mod2' : 'mod1', duration: 60, rpe: 7, distanceKm: d % 4 === 0 ? 5 : undefined });
    r.push({ id: `m${d}`, kind: 'meal', date: dia(d), mealType: 'almoco', items: [{ foodId: 'f2', portion: '200 g' }, { foodId: 'f1', portion: '4 colheres' }] });
    // Dias de treino comem mais: o cruzamento precisa enxergar isso.
    if (treina) r.push({ id: `m2${d}`, kind: 'meal', date: dia(d), mealType: 'jantar', items: [{ foodId: 'f2', portion: '100 g' }] });
    r.push({ id: `a${d}`, kind: 'water', date: dia(d), ml: treina ? 2500 : 1500 });
  }
  for (let d = 1; d <= 12; d++) r.push({ id: `hl${d}`, kind: 'hlog', date: dia(d), habitId: d % 3 ? 'h1' : 'h2', done: true });
  r.push({ id: 'hlx', kind: 'hlog', date: dia(13), habitId: 'h1', done: false });
  // Fora do mês, apagado e de Mente: nada disso pode entrar.
  r.push({ id: 'w0', kind: 'workout', date: '2027-01-30', modalityId: 'mod1', duration: 600 });
  r.push({ id: 'wd', kind: 'workout', date: dia(3), modalityId: 'mod1', duration: 600, deleted: 1 });
  r.push({ id: 'mo1', kind: 'mood', date: dia(5), mood: -3 }, { id: 'we1', kind: 'wellness', date: dia(5), weight: 70, sleep: 4 }, { id: 'cy1', kind: 'cycle', date: dia(5) });
  return r;
}

describe('datas do mês', () => {
  it('o mês anterior, a virada de ano e os limites', () => {
    expect(mesAnterior('2027-03-01')).toBe('2027-02'); expect(mesAnterior('2027-01-01')).toBe('2026-12');
    expect(limites('2027-02')).toEqual({ de: '2027-02-01', ate: '2027-02-28' }); expect(limites('2028-02').ate).toBe('2028-02-29');
  });
});

describe('os números do mês', () => {
  const d = calcular(mes(), ['treino', 'dieta'], MES, NOME);
  const linha = (a: string, r: string) => d.areas.find((x) => x.id === a)?.linhas.find((l) => l.rotulo === r)?.valor;
  it('conta só o mês, sem apagados', () => {
    expect(linha('treino', 'Treinos')).toBe('7'); expect(linha('treino', 'Tempo em treino')).toBe('7 h 00 min'); // os 600 min de fora e de apagado não entram
    expect(linha('treino', 'Modalidade mais frequente')).toBe('Musculação'); expect(linha('treino', 'Esforço médio')).toBe('7 de 10'); expect(linha('treino', 'Distância')).toBe('15 km');
  });
  it('dieta: calorias pela mesma conta de porções do app e água só dos dias registrados', () => {
    expect(linha('dieta', 'Dias com refeição registrada')).toBe('14');
    // dia sem treino: 200 g de frango (330) + 4 colheres de arroz = 100 g (130) = 460 kcal; com treino soma +165
    expect(linha('dieta', 'Calorias, média dos dias registrados')).toBe(`${Math.round((7 * 460 + 7 * 625) / 14)} kcal`);
    expect(linha('dieta', 'Água, média dos dias registrados')).toBe('2 L');
  });
  it('hábitos entram em qualquer plano, e o que está fora do plano aparece só como "fora"', () => {
    expect(d.areas.map((a) => a.id)).toEqual(['treino', 'dieta', 'habitos']);
    expect(linha('habitos', 'Marcações concluídas')).toBe('12'); expect(linha('habitos', 'Mais constante')).toBe('Alongar (8 vezes)');
    const so = calcular(mes(), ['dieta'], MES, NOME);
    expect(so.areas.map((a) => a.id)).toEqual(['dieta', 'habitos']); expect(so.fora).toEqual([{ id: 'treino', titulo: 'Treino', dias: 7 }]);
  });
  it('Mente, ciclo, peso e sono não aparecem em lugar nenhum, nem nos fatos que vão à IA', () => {
    const tudo = JSON.stringify(d) + fatosParaIA(d);
    expect(tudo).not.toMatch(/humor|sono|peso|ciclo|mente|wellness|-3/i);
  });
  it('conta os dias do mês com registro nas áreas do relatório', () => {
    expect(d.dias).toBeGreaterThanOrEqual(MIN_DIAS); expect(d.dias).toBe(14);
  });
  it('o cruzamento só existe com dias dos dois lados e vira leitura completa quando as áreas são do plano', () => {
    expect(d.cruzamento?.id).toBe('treino-dieta');
    expect(d.cruzamento?.fato).toBe('Nos 7 dias com treino e refeições registradas, a média foi de 625 kcal; nos 7 dias sem treino, 460 kcal.');
    // água também cruza treino e dieta, mas só um é a leitura completa: o outro vira título de "o que mais a IA lê"
    expect(d.teasers.map((t) => t.id)).toContain('treino-agua'); expect(JSON.stringify(d.teasers)).not.toMatch(/\d/);
    // sem dias de treino suficientes, nenhum cruzamento
    expect(calcular(mes().filter((r) => !(r.kind === 'workout' && r.id !== 'w2' && r.id !== 'w4')), ['treino', 'dieta'], MES, NOME).cruzamento).toBeUndefined();
  });
  it('cruzamento com área fora do plano não é mostrado: vira só um título', () => {
    const so = calcular(mes(), ['dieta'], MES, NOME);
    expect(so.cruzamento).toBeUndefined(); expect(so.teasers.length).toBeGreaterThan(0); expect(so.teasers.every((t) => !/\d/.test(t.titulo))).toBe(true);
  });
});

describe('plano destacado', () => {
  it('sempre com um motivo tirado do que a pessoa registrou', () => {
    const base = { fora: [], dias: 12, nomeMes: 'fevereiro de 2027', areas: [] };
    expect(escolherPlano({ ...base, fora: [{ id: 'treino', titulo: 'Treino', dias: 7 }] }, 0)).toMatchObject({ plano: 'ia', motivo: expect.stringContaining('treino') });
    expect(escolherPlano(base, 3).motivo).toContain('3 cruzamentos');
    expect(escolherPlano({ ...base, dias: 22 }, 0).motivo).toContain('22 dias');
    expect(escolherPlano(base, 0).plano).toBe('completo');
  });
});

describe('leitura da IA', () => {
  const d = calcular(mes(), ['treino', 'dieta'], MES, NOME);
  it('aceita texto que só usa os números recebidos', () => {
    const ok = ['Em fevereiro de 2027 você treinou em 7 dias e registrou refeições em 14.', 'Nos dias com treino a média foi de 625 kcal; nos outros, 460 kcal.'];
    expect(conferirLeitura(ok, d)).toEqual(ok);
    expect(conferirLeitura(['Você treinou 7 vezes e registrou 2.040 kcal por dia, o que é bastante.'], d)).toBeNull(); // 2.040 não existe nos fatos
  });
  it('recusa número inventado, emoji, exclamação, lista e formato errado', () => {
    for (const t of [['Você treinou 9 vezes neste mês, um bom ritmo de trabalho.'], ['Seu mês foi muito bom, continue assim, que ótimo ritmo!'], ['Bom ritmo de 7 treinos 💪 neste mês de muito esforço.'], ['• Treinou 7 vezes e registrou refeições em 14 dias.'], 'texto solto', [], ['curto'], ['a'.repeat(800)]])
      expect(conferirLeitura(t, d)).toBeNull();
  });
  it('sem IA, a leitura sai por regra, só com os números', () => {
    expect(leituraDeRegra(d)[0]).toBe('Em fevereiro de 2027, você registrou em 14 dias: treino em 7 dias, dieta em 14 dias e hábitos e metas em 12 dias.');
  });
});

describe('o e-mail', () => {
  const links = { app: 'https://x/app', planos: 'https://x/planos', seumes: 'https://x/mes' };
  const o = { assunto: 'Seu fevereiro na Rittu', abertura: 'Olá, {nome}! Este é o resumo do seu mês.', links, sair: 'https://x/sair#abc', contato: 'contato@rittuapp.com.br' };
  const d = dadosDeExemplo('Ana <b>');
  const h = emailHtml(d, o), t = emailTexto(d, o);
  it('escapa o que vem da pessoa, traz os cinco planos e os links', () => {
    expect(h).toContain('Ana &lt;b&gt;'); expect(h).not.toContain('Ana <b>');
    for (const p of PLANOS) expect(h).toContain(`>${p.nome}`);
    expect(h).toContain('https://x/planos'); expect(h).toContain('https://x/sair#abc'); expect(t).toContain('https://x/sair#abc');
  });
  it('destaca um plano só, com o motivo', () => {
    expect((h.match(/Combina com o seu uso/g) ?? []).length).toBe(1); expect(h).toContain(d.recomendado.motivo);
  });
  it('mostra só o título do que mais a IA lê, nunca o resultado', () => {
    expect(h).toContain('Treino e hidratação'); expect(h).toContain('Treino e hábitos');
    expect(h).not.toMatch(/Treino e hidratação[^<]*\d/);
  });
  it('sem faixa colorida na lateral e sem falar em desistir', () => {
    expect(h).not.toMatch(/border-(left|right)|inset/i); expect(h + t).not.toMatch(/desist|reembols|arrepend/i);
  });
  it('o texto não usa ponto médio, e o assunto troca {mes}', () => {
    expect(h + t).not.toContain('·'); expect(assuntoDe('Seu {mes} na Rittu', d)).toBe('Seu fevereiro na Rittu');
  });
});

describe('links assinados', () => {
  const U = '00000000-0000-4000-8000-000000000001';
  it('o clique confere com o segredo, e adulterar um campo invalida', async () => {
    const { links, sair, saiUmClique } = await linksDoEmail('segredo', 'https://f/ritual-relatorio', U, MES);
    const tok = new URL(links.planos).searchParams.get('c')!;
    expect(await lerClique('segredo', tok)).toEqual({ user: U, mes: MES, destino: 'planos' });
    expect(await lerClique('outro', tok)).toBeNull(); expect(await lerClique('segredo', tok.replace('.planos.', '.app.'))).toBeNull(); expect(await lerClique('segredo', 'lixo')).toBeNull();
    const s = sair.split('#')[1]; expect(await lerSair('segredo', s)).toBe(U); expect(await lerSair('outro', s)).toBeNull();
    expect(new URL(saiUmClique).searchParams.get('s')).toBe(s);
    expect(await assinar('a', 'x')).toHaveLength(32);
  });
});

describe('cópias e catálogo', () => {
  it('as duas funções usam o mesmo módulo do app, byte a byte', () => {
    const app = fs.readFileSync('src/domain/relatorio.ts', 'utf8');
    for (const f of ['ritual-relatorio', 'ritual-admin']) expect(fs.readFileSync(`supabase/functions/${f}/relatorio.ts`, 'utf8')).toBe(app);
  });
  it('o que cada plano abre é o catálogo da tela Planos, sem o preço', () => {
    expect(PLANOS.map((p) => ({ id: p.id, nome: p.nome, tem: p.tem }))).toEqual(CATALOGO.map((c) => ({ id: c.id, nome: c.nome, tem: c.tem })));
  });
  it('o módulo não importa nada: as funções o levam como está', () => {
    expect(fs.readFileSync('src/domain/relatorio.ts', 'utf8')).not.toMatch(/^import /m);
  });
});

describe('achados do mês', () => {
  const dias = (...ns: number[]) => new Set(ns.map(dia));
  it('não há achado com menos dias do que o mínimo', () => {
    expect(achadosDoMes(dias(1, 2, 3), MES)).toEqual([]);
  });
  it('acha a maior sequência e a diferença entre as quinzenas', () => {
    // 1 a 9 seguidos, mais o dia 12: 10 dias, todos na primeira quinzena.
    const a = achadosDoMes(dias(1, 2, 3, 4, 5, 6, 7, 8, 9, 12), MES);
    expect(a).toContain('A maior sequência de dias seguidos com registro foi de 9 dias, a partir do dia 1.');
    expect(a).toContain('Primeira quinzena: registros em 10 dos 15 primeiros dias. Segunda quinzena: registros em 0 dos 13 últimos.');
  });
  it('acha o dia da semana mais e menos constante, só com contagens do próprio mês', () => {
    // Fevereiro de 2027 começa numa segunda: segundas 4 de 4, sextas 0 de 4, sem empate nas pontas.
    const a = achadosDoMes(dias(1, 8, 15, 22, 2, 9, 16, 3, 10, 4, 6, 13, 7, 14), MES);
    expect(a).toContain('Dia da semana mais constante: você registrou em 4 das 4 segundas-feiras do mês. O menos constante: 0 das 4 sextas-feiras.');
  });
  it('empate no topo ou na base não vira frase sobre um dia só', () => {
    // segundas e sábados com 4 de 4, e várias com 0: empate nas duas pontas.
    const a = achadosDoMes(dias(1, 8, 15, 22, 6, 13, 20, 27, 2, 3), MES);
    expect(a.some((x) => x.startsWith('Dia da semana'))).toBe(false);
  });
  it('mês de 31 dias e bissexto contam as ocorrências certas', () => {
    const jan = new Set(Array.from({ length: 31 }, (_, i) => `2027-01-${String(i + 1).padStart(2, '0')}`));
    expect(achadosDoMes(jan, '2027-01')).toContain('A maior sequência de dias seguidos com registro foi de 31 dias, a partir do dia 1.');
    const bis = new Set(Array.from({ length: 10 }, (_, i) => `2028-02-${String(i + 1).padStart(2, '0')}`));
    expect(achadosDoMes(bis, '2028-02').some((x) => x.includes('dos 14 últimos'))).toBe(true); // 29 dias: 15 + 14
  });
  it('os achados contam só as áreas que o plano abre', () => {
    const r = mes();
    for (let d = 15; d <= 28; d++) r.push({ id: `l${d}`, kind: 'readlog', date: dia(d), pages: 10 });
    const fechada = calcular(r, ['treino', 'dieta'], MES, NOME);
    expect((fechada.achados ?? []).join(' ')).not.toContain('28');
    expect(fechada.dias).toBeLessThan(calcular(r, ['treino', 'dieta', 'leitura'], MES, NOME).dias + 1);
  });
  it('relatório antigo, sem achados, continua válido', () => {
    const d = dadosDeExemplo('Ana'); delete d.achados;
    expect(fatosParaIA(d)).not.toContain('achado:');
    expect(emailHtml(d, { assunto: 'x', abertura: 'Olá, {nome}!', links: { app: 'a', planos: 'b', seumes: 'c' }, sair: 's', contato: 'c@x.com' })).toContain('Olá, Ana!');
  });
  it('vai aos fatos da IA e a leitura passa a aceitar só até 2 insights', () => {
    const d = calcular(mes(), ['treino', 'dieta'], MES, NOME);
    expect(d.achados?.length).toBeGreaterThan(0);
    expect(fatosParaIA(d)).toContain('achado: ');
    const um = 'Nos dias com treino a média foi de 625 kcal; nos outros, 460 kcal, uma diferença que vale observar.';
    expect(conferirLeitura([um, um, um], d)).toBeNull();
  });
  it('o prompt manda não julgar calorias nem peso', () => {
    expect(SISTEMA_IA).toMatch(/Não julgue o corpo, o peso nem as calorias/);
  });
});

describe('os planos do e-mail falam de resultado', () => {
  it('cada plano tem uma frase de resultado, sem a palavra amostra nem exemplo, e o e-mail mostra só ela', () => {
    const o = { assunto: 'x', abertura: 'Olá', links: { app: 'a', planos: 'b', seumes: 'c' }, sair: 's', contato: 'c@x.com' };
    const h = emailHtml(dadosDeExemplo('Ana'), o);
    for (const p of PLANOS) {
      expect(p.resultado.length).toBeGreaterThan(30);
      expect(p.resultado).not.toMatch(/amostra|exemplo/i);
      expect(h).toContain(p.resultado);
      expect(h).not.toContain(p.tem[0] === 'Todas as 9 áreas de registro' ? 'Liberdade para ligar e desligar áreas' : '2 áreas à sua escolha');
    }
  });
});

describe('relatório com leitura da IA', () => {
  const o = { assunto: 'x', abertura: 'Olá', links: { app: 'a', planos: 'b', seumes: 'c' }, sair: 's', contato: 'c@x.com' };
  it('mostra o rótulo da IA, mantém o cartão do cruzamento e escapa o texto', () => {
    const d = dadosDeExemplo('Ana'); d.leituraDe = 'ia'; d.leitura = ['Texto com <b>tag</b> e 12 dias, e outro parágrafo bem escrito.'];
    const h = emailHtml(d, o);
    expect(h).toContain('Escrito pela IA da Rittu'); expect(h).toContain(d.cruzamento!.fato);
    expect(h).toContain('&lt;b&gt;tag'); expect(h).not.toContain('<b>tag');
    expect(emailTexto(d, o)).toContain(d.cruzamento!.fato);
  });
  it('recusa parágrafo que começa com traço ou usa travessão', () => {
    const d = calcular(mes(), ['treino', 'dieta'], MES, NOME);
    expect(conferirLeitura(['- Você treinou em 7 dias neste mês de fevereiro de 2027.'], d)).toBeNull();
    expect(conferirLeitura(['Você treinou em 7 dias — um mês de fevereiro de 2027 constante.'], d)).toBeNull();
  });
});
