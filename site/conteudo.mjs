// Textos que se repetem em estrutura: páginas, áreas, dúvidas e planos. Viram HTML na montagem (vite.config.mjs), para a página existir sem script.
// Os planos seguem src/domain/planos.ts, com valores (decisão dela em 28/12/2026).
export const AREAS = [
  { id: 'treino', nome: 'treino', cor: 'salvia', titulo: 'treino não é print.', texto: 'A semana fica à vista e cada série tem o planejado de um lado e o que você fez do outro.', itens: ['Força, corrida e descanso no mesmo lugar', 'Recebe arquivo .fit do relógio e treinos do intervals.icu', 'Tem treinador? O plano é o que essa pessoa passou'], alt: 'Tela Treino, com a semana, o tempo treinado e o treino de força do dia' },
  { id: 'dieta', nome: 'dieta', cor: 'caramelo', titulo: 'a dieta cabe no prato.', texto: 'Um anel mostra quanto já foi e quanto falta. A água soma com um toque.', itens: ['Calorias, proteína, carboidrato e gordura pela tabela TACO', 'A próxima refeição já mostra o que cabe nela', 'Com a IA, dá para fotografar o prato e conferir antes de gravar'], alt: 'Tela Dieta, com o anel de calorias, os macros e a água do dia' },
  { id: 'cuidados', nome: 'cuidados', cor: 'rosa', titulo: 'a ordem importa.', texto: 'O que você já tem no banheiro aparece na sequência de aplicação, com o modo de usar de cada um.', itens: ['Rosto, corpo e cabelo, de manhã e à noite', 'Pele irritada? Um toque troca por uma rotina mais simples', 'Tem dermatologista? A rotina é a que ela passou'], alt: 'Tela Cuidados, com a rotina da noite em passos' },
  { id: 'mente', nome: 'mente', cor: 'uva', titulo: 'como você está?', texto: 'Humor, energia e sono em cerca de trinta segundos. Zero é o seu normal, não o dos outros.', itens: ['Com o tempo, dá para ver o que se repete', 'Remédios e vitaminas com horário', 'Respiração guiada para quando o dia aperta'], nota: 'A Rittu não substitui acompanhamento profissional. Se estiver difícil agora, ligue para o CVV no 188: é gratuito e funciona 24 horas.', alt: 'Tela Mente, com o humor do dia e as horas de sono' },
  { id: 'habitos', nome: 'hábitos', cor: 'laranja', titulo: 'conta o que quiser.', texto: 'Xícaras de chá, páginas, alongamento. Se dá para contar, dá para acompanhar.', itens: ['Sim ou não, número, escala ou soma', 'Meta para alcançar ou teto para não passar', 'Hábitos e metas vêm em todos os planos'], alt: 'Tela Rastreadores, com leitura, xícaras de chá e alongamento' },
  { id: 'tarefas', nome: 'tarefas', cor: 'creme2', titulo: 'a lista que cabe no dia.', texto: 'Você escolhe o que entra hoje. O resto espera a vez.', itens: ['Conversa com Google Tasks e Todoist, nos dois sentidos', 'Marcou lá, aparece aqui', 'Lembrete na hora que você escolher'], alt: 'Tela Tarefas, com as tarefas abertas e as do dia' },
  { id: 'pauta', nome: 'pauta', cor: 'salvia', titulo: 'cinco notícias. depois, acabou.', texto: 'Uma edição por dia, dos assuntos que você escolheu, com o que cada notícia muda na sua vida.', itens: ['Pronta no horário que você marcar', 'Você diz quais veículos prefere e quais evita', 'A partir do plano Ritmo'], alt: 'Tela Pauta, com uma notícia de exemplo na capa' },
  { id: 'carreira', nome: 'carreira', cor: 'caramelo', titulo: 'carreira também é rotina.', texto: 'O curso que você começou, a meta que comentou uma vez e o post que ficou no rascunho.', itens: ['Quero, fazendo e feito', 'Seus posts do LinkedIn com os números de cada um', 'Não é assunto para agora? Deixe desligada'], alt: 'Tela Carreira, com cursos, metas e competências em andamento' },
  { id: 'leitura', nome: 'leitura', cor: 'rosa', titulo: 'parei na página 142.', texto: 'A estante lembra por você: lendo, quero ler, lidos e parados.', itens: ['Dez páginas já movem a meta do ano', 'A meta pode ser de doze livros ou de um', 'Sem culpa pelos parados'], alt: 'Tela Leitura, com o livro em andamento e a meta do ano' },
  { id: 'ciclo', nome: 'ciclo', cor: 'uva', titulo: 'nem todo ciclo tem 28 dias.', texto: 'O anel mostra em que dia você está e a fase estimada, a partir do que você registra.', itens: ['Com a IA, a fase entra na conta do treino e da dieta', 'Só aparece para quem ligar', 'É estimativa: não serve como contraceptivo nem diagnóstico'], alt: 'Tela Ciclo, com o dia do ciclo e a fase estimada' }
];

/** Preço em centavos, no mensal. O anual é cobrado de uma vez, com 10% a menos até o Carnaval. */
export const PLANOS = [
  { nome: 'começo', peso: 300, dias: 1, preco: 0, frase: 'Para começar por duas áreas.' },
  { nome: 'rotina', id: 'completo', peso: 450, dias: 3, preco: 4990, frase: 'O dia inteiro, sem IA.' },
  { nome: 'ritmo', id: 'ia', peso: 600, dias: 5, preco: 7990, frase: 'A IA entra na conversa.' },
  { nome: 'rito', id: 'ia_mais', peso: 750, dias: 6, preco: 11990, frase: 'Mais fotos e mais conversa.' },
  { nome: 'rito livre', id: 'ilimitado', peso: 900, dias: 7, preco: 20990, frase: 'Sem contar nada.' }
];
export const reais = (c) => `R$ ${(c / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')}`;
/** true quando a venda abrir no app (ritual.abertura.venda): a contratação passa a levar ao login e ao pagamento. */
export const VENDA = globalThis.process?.env.SITE_VENDA === '1' || false;
/** Fim dos 10% do anual: terça de Carnaval, 09/02/2027, inclusive. Igual ao do app (`FIM_DO_ANUAL`) e a `PROMO`, em src/inicio.ts, que troca os valores na página sozinha. */
export const FIM_DO_ANUAL = Date.parse('2027-02-10T00:00:00-03:00');
export const anual = (c, comDesconto = true) => Math.round(c * 12 * (comDesconto ? 0.9 : 1));
/** Quem veio por convite: 20% em 3 meses, no mensal, ou no primeiro ano inteiro, no anual. */
export const comConvite = (c, noAno, comDesconto = true) => Math.round((noAno ? anual(c, comDesconto) : c) * 0.8);
/** As duas versões vão na página; o script mostra a que vale hoje. Sem script, vale a do dia da montagem (vite.config.mjs esconde a outra). */
export const promo = (com, sem = '') => `<span data-promo="sim">${com}</span>${sem && `<span data-promo="nao">${sem}</span>`}`;
/** O que muda de um plano para o outro. true = tem; false = não tem. */
export const COMPARA = [
  ['Áreas de registro', ['2, à sua escolha', '9', '9', '9', '9']],
  ['Hábitos e metas', [true, true, true, true, true]],
  ['Trocar de área', ['1 por mês', 'Quando quiser', 'Quando quiser', 'Quando quiser', 'Quando quiser']],
  ['Prêmios e loja de ritos', [false, true, true, true, true]],
  ['Treino e dieta montados pela IA', ['1 vez, nas áreas que você escolheu', '1 vez cada, de cortesia', 'Até 10 por mês', 'Até 20 por mês', 'Sem limite']],
  ['Mensagens à IA', [false, false, 'Até 60 por mês', 'Até 150 por mês', 'Sem limite']],
  ['Fotos de refeição lidas pela IA', [false, false, 'Até 60 por mês', 'Até 120 por mês', 'Sem limite']],
  ['Treinos comentados', [false, false, 'Até 12 por mês', 'Até 30 por mês', 'Sem limite']],
  ['Pauta com 5 notícias por dia', [false, false, true, 'Com análise aprofundada', 'Com análise aprofundada']]
];

export const DUVIDAS = [
  ['Tem na App Store ou na Play Store?', 'Não. A Rittu abre no navegador, e dá para instalar na tela inicial do iPhone e do Android em poucos toques.'],
  ['Quanto custa?', 'Quem entra por convite usa tudo, com IA, por 14 dias, sem pagar e sem informar cartão. Depois segue no Começo, que é grátis. Se quiser assinar, os <a href="{raiz}planos/">planos pagos</a> vão de R$ 49,90 a R$ 209,90 por mês.' + promo(' Até o Carnaval, 9 de fevereiro, o anual sai 10% mais barato.') + ' Quem veio por convite tem 20% de desconto na primeira assinatura: nos 3 primeiros meses, no mensal, ou no primeiro ano inteiro, no anual.'],
  ['Posso cancelar quando quiser?', 'Sim, no próprio app. A assinatura deixa de renovar, e você usa até o fim do mês ou do ano que já pagou.'],
  ['Preciso ter conta Google?', 'Sim. O convite vale para um e-mail, e é com a conta Google desse e-mail que você entra. Serve Gmail ou e-mail próprio que use o Google.'],
  ['Funciona sem internet?', 'Funciona para registrar e consultar: uma cópia fica no seu aparelho e sobe quando a conexão volta. O que depende de IA precisa de rede.'],
  ['Com o que ele se conecta?', 'Com intervals.icu (que recebe Garmin e outros relógios), Hevy com assinatura Pro, Google Tasks, Todoist e as agendas do Google, Outlook e Apple, só para leitura. Também lê arquivos .fit e o CSV do MyFitnessPal, Cronometer e Lose It.'],
  ['Quem vê os meus dados?', 'Eles ficam na sua conta. Não há anúncio e nada é vendido. Quando você usa a IA, ela recebe só o necessário para responder, e dá para desligá-la. Está tudo na <a href="{raiz}privacidade.html">política de privacidade</a>.'],
  ['A Rittu substitui nutricionista, treinador ou médico?', 'Não. Ela organiza, mostra e sugere. Quem decide sobre a sua saúde é você, com quem acompanha você.'],
  // Sempre a última e sem falar em desistir (pedido dela em 28/12/2026); o prazo de 7 dias a lei manda informar.
  ['Como excluo minha conta ou peço reembolso?', 'A conta é excluída no app, em Ajustes, Privacidade, e os registros são apagados na hora. Antes, dá para baixar tudo. O reembolso de uma assinatura pode ser pedido em até 7 dias da contratação, sem explicar o motivo, pelo e-mail <a href="mailto:contato@rittuapp.com.br?subject=Reembolso%20da%20Rittu">contato@rittuapp.com.br</a>. Peça antes de excluir a conta. Passar do mensal para o anual não abre um prazo novo.']
];

export const PALETAS = [['vinho', '#D8DCBA', '#3D130D', '#F2743E'], ['mar', '#5CC8C0', '#0F2A36', '#0F2A36'], ['mata', '#C9E45A', '#1F2A17', '#1F2A17'], ['ameixa', '#F08CA0', '#321A3A', '#321A3A'], ['grafite', '#B7C4CF', '#17191B', '#FF7A45'], ['escuro', '#1D0906', '#F5EFEA', '#F2743E']];

export const TONS = [['direta', 'Hoje pede treino leve. Você dormiu 5 horas.'], ['acolhedora', 'A noite foi curta, tudo bem ir com calma. Que tal um treino leve?'], ['animada', 'Dormiu pouco, mas dá jogo! Bora de treino leve hoje.'], ['técnica', 'Sono de 5 h reduz a recuperação. Prefira zona 2 por 30 min.']];

export const AVISOS = [['Sono', 'Você dormiu 5h06.', '#3A4020'], ['Agenda', 'Reunião às 10h.', '#93BDB0'], ['Vitamina', 'Hora de tomar.', '#E3A857'], ['Treino', 'Hoje tem perna. Carga alta.', '#F2743E'], ['Dieta', 'Registre o café da manhã.', '#D9A491'], ['Água', 'Você está atrás da meta.', '#5E9A88'], ['Leitura', '12 dias sem aparecer.', '#3D130D'], ['Treino', 'Não quebre a sequência!', '#F2743E'], ['Dieta', 'Registre o almoço.', '#D9A491'], ['Agenda', 'Reunião em 5 minutos.', '#93BDB0']];

export const CLIPES = [['manha', 'Gravação da Rittu da manhã: como acordou, humor e o básico do dia'], ['almoco', 'Gravação da Dieta: água somada com um toque e as refeições do dia'], ['treino', 'Gravação do Treino: séries marcadas uma a uma'], ['noite', 'Gravação da Rittu da noite: humor do dia e resumo'], ['semana', 'Gravação dos Indicadores: sono, humor, treino e peso da semana']];

/** pasta: [título da aba, descrição, nome no menu] */
export const PAGINAS = {
  '': ['Rittu - seu dia inteiro num app só', 'Treino, comida, pele, sono, tarefas e hábitos no mesmo lugar. A Rittu abre por convite: peça o seu.', 'O aplicativo'],
  'como-funciona': ['Como funciona - Rittu', 'Um dia na Rittu: abre de manhã, registra com um toque, treina, fecha à noite e vê a semana no domingo.', 'Como funciona'],
  areas: ['Áreas - Rittu', 'Treino, dieta, cuidados, mente, hábitos, tarefas, pauta, carreira, leitura e ciclo. Ligue só as que quiser.', 'Áreas'],
  ia: ['IA - Rittu', 'A IA da Rittu olha o dia inteiro, fala do seu jeito, mostra o que sabe e pode ser desligada.', 'IA'],
  planos: ['Planos - Rittu', 'Começo, Rotina, Ritmo, Rito e Rito Livre: o que cada plano da Rittu inclui e o que vem com o convite.', 'Planos'],
  duvidas: ['Dúvidas - Rittu', 'Instalação, preço, conta Google, internet, integrações e dados: as perguntas antes de pedir o convite.', 'Dúvidas'],
  convite: ['Peça o seu convite - Rittu', 'Deixe o seu e-mail Google e entre na lista da Rittu.', 'Pedir convite'],
  assinar: ['Assinar - Rittu', 'Confira o plano, o valor mensal ou anual e as regras de cancelamento antes de assinar a Rittu.', 'Assinar']
};
