# Ajustes da Rittu pelo Claude

O app se chama **Rittu** desde 26/12/2026 (antes, Ritual). Só mudou o que a pessoa vê: repositório, endereço, banco (`ritual`), funções `ritual-*`, chaves locais e o formato do backup continuam com o nome antigo, para ninguém perder dados nem a instalação. Pendente: `ritual-ai`, `ritual-svc`, `ritual-mind`, `ritual-food`, `ritual-news` e `ritual-plan` ainda dizem "Ritual" (não foram publicadas nesta troca: grandes demais ou barradas no envio por arquivo); enquanto isso o app manda o nome novo e o gênero da IA no contexto. "Ritual da manhã" e "Ritual da noite" são nomes das rotinas e ficam.

Como o Claude faz ajustes no Ritual. A Nathalie pede o ajuste direto na conversa com o Claude (no claude.ai ou no Claude Code), com texto e prints. As sessões de ajuste dentro do app foram encerradas: a aba lateral com a chave saiu. O que sobrou delas (registros `devreq`, ações `dev_ping` e `dev_finish` da `ritual-svc` e a seção de assistente em Ajustes) é legado e não faz parte do fluxo.

## Onde estão as coisas

- Código: este repositório (naththth/ritual-dia). React + TypeScript + Vite + Dexie; PWA. Siga o README: comentários em português, nada de dado pessoal no repositório, datas YYYY-MM-DD locais.
- App publicado em https://app.rittuapp.com.br: GitHub Pages, branch `gh-pages`, sem CI. O `CNAME` sai de `public/`; sem ele na `gh-pages`, o endereço cai. O endereço antigo (naththth.github.io/ritual-dia) só redireciona.
- Banco e servidor: Supabase, projeto `bgpnnlumyiqxgkqjicbn` (ferramentas do conector Supabase; carregue com ToolSearch se estiverem adiadas). Dados em `public.records` (discriminador `kind`, `data` em JSONB, exclusão lógica em `deleted`).
- Funções em `supabase/functions`:
  - `ritual-ai` (verify_jwt true): especialistas de treino, alimentação e pele.
  - `ritual-mind` (verify_jwt true): Mente, leitura semanal, rituais da manhã e da noite, Carreira e curadoria do Desenvolvimento.
  - `ritual-food` (verify_jwt true): busca de alimentos e fotos de produtos.
  - `ritual-gtasks` (verify_jwt true): Google Tasks na aba DBC.
  - `ritual-conexoes` (verify_jwt true): integrações por conta (conectar e desconectar com a chave da pessoa, Todoist, Hevy, agenda iCal).
  - `ritual-svc` (verify_jwt false, autenticação própria por `x-cron-secret`): cron, lembretes e intervals.icu. O campo personalizado de cafeína (`Caffeine`) é criado sozinho na conta da pessoa quando falta; campo personalizado novo segue o mesmo caminho (`enviarCafeina`).
  - `ritual-news` (verify_jwt false, autenticação própria: `x-cron-secret` ou login dela): a Pauta, 5 notícias do dia. O pg_cron (job `ritual-news`) chama a cada 15 min; a partir do horário dos Ajustes da Pauta, monta a edição `pauta:AAAA-MM-DD` em segundo plano. Sem busca paga: coleta nos feeds dos veículos (`FEEDS`) e no GDELT, que exige o crédito mostrado no fim da Pauta; o Haiku escolhe e o redator do plano escreve. Não usar Google News nem Bing News: os feeds são só para uso pessoal. Consumo em `ritual.ai_gasto` (fn `news`). Para conferir sem gravar a Pauta: `action: testar` com o segredo do agendador, `user_id` e `plano`; o resultado fica em `app_secrets` (`teste_pauta_<plano>`).
- App modular: `src/domain/modulos.ts` diz o que cada pessoa liga (`settings.modules`; ausente = tudo) e quem define cada plano (`settings.acomp`). Toda tela, lembrete ou aviso novo precisa respeitar isso (`useModulos()`). Cores só por token: há 5 paletas (Vinho, a padrão, de chave `terra`, em `app.css`; Mar, Mata, Ameixa e Grafite em `src/styles/paletas.css`). `--wine` é a cor de ação, usada como fundo; como cor de texto ou ícone, use `--wine-txt`. Títulos em Unbounded (`Rittu Titulos`, um peso só); o nome e o ícone da semana em roda têm desenho próprio em `src/ui/Brand.tsx` (26/12/2026). Preferência de uma pessoa nunca vai para prompt nem código: fica nos ajustes dela.
- Funções podem ser publicadas pelo workflow "Publicar funções" do GitHub.
- Acesso no claude.ai: o repositório é público e clona sem credencial; o push usa um token fine-grained (só este repositório) guardado em `public.app_secrets`, chave `github_pat`, legível só pelo conector do Supabase. Leia por SQL, grave em `~/.git-credentials` sem exibir e filtre `github_pat_` de toda saída. Se o push falhar por credencial, o token venceu: peça a ela um novo, gravado direto no Supabase.

## Passo a passo

1. Entenda o pedido. Se for ambíguo a ponto de um palpite errado dar retrabalho grande, ou se mudar dados dela de forma irreversível, traga uma proposta concreta para ela aprovar antes de construir.

2. Implemente com cuidado de produto: ela é exigente com clareza, estética e textos em português natural, sem clichês. Mantenha o estilo visual (tokens em `src/styles/app.css`). Em cards lado a lado, textos alinhados na mesma altura; texto em português nunca cortado no celular. Sem botão de salvar (regra dela, nov/2026): tocar ou marcar grava na hora e texto grava um instante depois de parar de digitar (use `useAutoSave` de `src/ui/autosave.ts`); o botão do rodapé vira "Pronto" e só fecha. Botão de ação fica apenas para criar algo novo, com o verbo da ação ("Adicionar tarefa"), nunca "Salvar". Prompts da IA ficam nas funções correspondentes.

3. Verifique antes de publicar: `npm ci`, `npx tsc --noEmit`, `npm test`, `npm run build` e `npx playwright test` completo, sem filtro (roda contra o build, em preview). Tire print da tela mudada (`SHOTS=1`) e confira. Se o Chromium do Playwright não bater com a versão esperada, aponte `CHROME_PATH` ou crie um link simbólico em `/opt/pw-browsers/`. Escreva ou ajuste um teste quando a mudança tiver lógica, sempre com dados fictícios.

4. Publique (ela pediu publicação direta quando os testes passam):
   - Commit direto em `main`, mensagem em português, e push normal.
   - App: `npm run build`; clone a branch `gh-pages` numa pasta temporária (`git clone --branch gh-pages --single-branch`), apague tudo nela (`git rm -rq .`), copie o conteúdo de `dist` e garanta `.nojekyll`; confira que os arquivos fora de `assets/` são os mesmos da publicação anterior; commit e `git push` normal. Nunca use push forçado.
   - Mais de uma sessão pode publicar ao mesmo tempo. Só publique o `gh-pages` depois que o push do `main` entrou e o `HEAD` local for idêntico a `origin/main` (confira de novo logo antes do push do `gh-pages`); se o `main` andou, faça rebase, verifique de novo e só então publique. Encadeie com `set -e` ou `&&`, para um push recusado parar tudo: um build sem o commit mais novo apaga do app o que a outra sessão publicou.
   - Função alterada: antes, confira com `get_edge_function` que a versão publicada bate com a do repositório (se não bater, não sobrescreva: avise). Publique com `deploy_edge_function`, conteúdo completo e o verify_jwt de sempre. Depois, baixe a publicada e compare byte a byte com o repositório.
   - Estrutura do banco só com `apply_migration` e só se indispensável. Dados grandes demais para SQL: tabela temporária só de entrada, apagada na mesma operação, com aprovação dela.

5. Valide contra os dados reais dela (SQL em `public.records`) quando fizer sentido, não só contra dados de teste.

6. Conte a ela, em português e sem jargão: o que mudou e onde ela vê, o que não deu para testar e o que depende dela no celular (em geral, atualizar o app quando aparecer o aviso de versão nova).

## Site de apresentação (`site/`)
Página de fora do app, para o domínio próprio: apresentação, pedido de convite. Sem React; textos repetidos em `site/conteudo.mjs`, o resto em `site/index.html`.
- `npm run site` gera `dist-site/`; `npm run site:e2e` gera e testa. `SITE_NO_AR=1 npm run site` é a montagem do domínio (CNAME, robots, sitemap, aberta a buscadores). Sem isso sai com `noindex`.
- O site no domínio é publicado no repositório `naththth/rittu-site` (branch `main`, raiz): rode `SITE_NO_AR=1 npm run site`, troque o conteúdo de lá pelo de `dist-site/` (com `CNAME` e `.nojekyll`) e faça push. Não há mais cópia do site na `gh-pages`.
- O formulário de convite só aparece a partir de 18/01/2027, 8h (`ABRE` em `site/src/inicio.ts`); antes, a página mostra a data.
- O site e o app ficam em repositórios diferentes: cada um publica em um domínio só.
- Entrar: o site só tem o link; a porta de entrada é a primeira tela do app (`Start`, em `Onboarding.tsx`). A contratação abre o app com `?entrar=google&plano=&ciclo=`, que segue direto para o Google (`pediuEntrada`, em `sync.ts`). `APP_URL` na montagem muda o endereço do app. O app só abre com conta: os botões de entrar sem ela aparecem apenas em `localhost`, para os testes. No endereço publicado, o login vai direto ao Google e volta para o app (`src/sync/google.ts`), para a tela do Google mostrar o domínio da Rittu; a conexão com o Google Tasks ainda passa pelo Supabase. Endereço novo precisa ser autorizado em três lugares: Supabase (Authentication, URL Configuration), Google Cloud (Clientes, URIs de redirecionamento, com a barra final) e `CASA`, em `google.ts`.
- Pedidos: `pedir_convite` grava em `ritual.pedidos` (`supabase/sql/pedidos.sql`); a conta que administra vê a fila e convida em Admin, Convites. Mudou o que o formulário pede, mude a seção "Se você pediu convite pelo site" da política.
- Telas e vídeos são do app de verdade com uma pessoa fictícia: `site/gravar/` (app em 4174: `gravar.mjs`; imagem do link, com o site em 4180: `previa.mjs`). Mudou uma tela que aparece lá, grave de novo.
- Páginas curtas, uma por item do menu (`PAGINAS` e `MENU`), sem rolagem longa: pedido dela em 28/12/2026. O teste limita a altura e confere que o essencial cabe na primeira tela do computador.
- Desenho: cor em campo cheio, Unbounded com o peso contando a história, e um só ponto laranja (o hoje) que anda entre as âncoras `data-hoje` e termina no pingo do nome, no rodapé. Planos com valores, em tabela comparativa (pedido dela em 28/12/2026), e sem prometer versão de loja. Nunca dizer que o app está em teste ou em ajuste (regra dela, 28/12/2026): são sete por vez para ouvir todo mundo.

## Protótipo do primeiro acesso (`demo/`)
O app de verdade com um servidor de mentira (`demo/servidor.ts`), para testar como uma pessoa nova entra, sem conta e sem dados reais. `npm run demo` gera `dist-demo/`; `npm run demo:e2e` gera e testa. As funções de IA (`ritual-ai`, `ritual-mind`, `ritual-plan`) rodam como estão, com o Claude da própria página no lugar da chave. Fica numa página privada do claude.ai ("Ritual: primeiro acesso"); depois de mudar a entrada do app, gere de novo e atualize a mesma página. Não vai para o `gh-pages`.

## Entrada de uma pessoa nova
`src/domain/jornada.ts` diz quais telas aparecem (`passosDe`) e `src/screens/jornada.tsx` mostra e grava cada resposta no lugar em que o app já procura. Regra: toda área que precise de um dado para funcionar pergunta isso aqui, avisa na própria tela quando falta e aparece em `src/screens/informacoes.tsx` (o resumo dentro do Perfil), com o caminho para mudar. O que a entrada grava em `records` entra em `DA_ENTRADA` (`src/sync/sync.ts`), para não passar por cima de uma conta que já existe.

Básico primeiro (pedido dela em 29/12/2026): a entrada pede só nome, aceite e áreas; a tela `quando` pergunta se configura as áreas agora ou depois. "Depois" abre o Hoje na hora, sem passar por cores e integrações (ficam em Ajustes). Quem começa e cansa usa "Configurar o resto depois". O que ficou vai para `settings.setup.pendentes` e aparece no selo `SeloDasAreas`, ao lado dos dias do convite, que abre `/configurar` (`src/screens/configurar.tsx`): as mesmas telas, uma por vez, cada uma gravada por `gravarAreas`. Sai da lista o que foi concluído, preenchido por outro caminho (`useInformacoes`) ou de área desligada. Enquanto houver pendência, o cartão "Primeiros passos" espera: um lembrete só. Tela de área nova entra em `telasDasAreas` e no resumo de `informacoes.tsx`, com o mesmo id.

Tour e dicas (pedido dela em 29/12/2026): ao terminar a entrada, `settings.guia.tour = 'novo'` abre o tour do Hoje (`TourDoHoje`, em `src/ui/Guia.tsx`), uma vez, com saída em toda parada (botão, Voltar do aparelho ou Esc) e "Rever o tour" em Ajustes. É a única exceção à regra de nada flutuar à espera de um toque. As paradas e as dicas estão em `src/domain/guia.ts`: parada sem elemento visível é pulada, e a da IA só entra para quem tem IA. Na primeira visita a cada área, `DicaDaArea` mostra por onde começar, dentro da página, com o lugar destacado (`data-guia-alvo`); sai com o primeiro registro ou ao fechar. Quem já usava o app não tem `guia` e não vê nada disso sem pedir. Área nova precisa de uma entrada em `DICAS`. Nos testes o tour fica desligado (`rittu-sem-tour`, no config do Playwright); `guia.spec.ts` liga de novo.

## Limites da IA
- `ritual-ai`, `ritual-mind` e `ritual-plan` levam o texto `LIMITES` em toda instrução. Nas conversas livres, `falaParaTriagem` manda a fala a uma triagem separada, em paralelo com a resposta; se ela barra, a pessoa recebe um texto fixo de `recusa()`, sem ações. O que cada especialista atende está em `CAMPO`. Os blocos `guarda`, `fila` e `json` são iguais nas funções (testes em `tests/unit/guarda.test.ts`).
- Conversa nova com texto livre entra em `AREA_DA_TAREFA`.
- Duas IAs: a principal responde; se demorar 15 s (30 s com foto, 5 s na triagem), a outra é chamada em paralelo e vale a primeira resposta.
- Modelo do Gemini: `gemini-4-hydrogen` primeiro (pedido dela em 25/12/2026, para ganhar velocidade); se falhar, `GEMINI_MODEL` ou `gemini-flash-latest` e depois as versões Flash. O log das funções traz modelo, status e tempo de cada chamada. Para medir um modelo sozinho: `ritual-ai` com o segredo do agendador e `medir: "<modelo>"`.
  Resultado medido em 25/12/2026: não ficou mais rápido. O Google devolveu 503 (sobrecarga) em todas as versões testadas, e o Hydrogen levou cerca de 30 s nas duas respostas que chegaram.

## Fotos e prints nas conversas
- Todas as conversas com as IAs aceitam até 4 imagens por mensagem (`src/ui/anexos.tsx`). Print comprido é cortado em pedaços, na ordem (`fotosParaIA`, em `src/lib/image.ts`): reduzido inteiro, o texto fica ilegível. O servidor aceita 10 pedaços nas tarefas de `AREA_DA_TAREFA`. A imagem só vai na mensagem em que foi enviada; nas seguintes, a treinadora lê a proposta que já fez.
- Treino do treinador por print: `propor_treino` com `exercicios` (`src/domain/treino-print.ts`). No card ela escolhe o dia e se vale só nele ou toda semana (`approveWeekly`, que troca no plano e no ciclo). Um print com vários treinos vira uma proposta para cada.

## Desenho e movimento
Tudo em `src/styles/vida.css`, carregado depois do `app.css`. Regras:
- O movimento responde a um toque e mostra o que mudou. Só transform, opacity e traço; as curvas são `--mola` e `--sai`. A regra de "reduzir movimento" vale para tudo.
- Anel do dia: `src/domain/anel.ts` diz quais áreas entram (só o que faz sentido naquele dia) e `AREA_COR` é a cor de cada área no app. Área nova entra nos dois.
- Entrada: cada tela tem um desenho em `src/ui/cenas.tsx` que muda com a resposta. Tela nova precisa do seu.
- Acabamento: sombra e transparência saem dos tokens (`color-mix`), nunca de um rgba fixo, para seguir a paleta; nada abaixo de 12 px e letra pequena com peso 500 ou mais; botão curto numa linha só; tela cheia em `svh`; hífen em vez de ponto médio; chave e código com `data-cod` (zero cortado); campo sempre com anel de foco.
- Sem faixa colorida na lateral de card, aviso ou citação (pedido dela em 27/12/2026: "muito IA"). Destaque com fundo suave, ícone ou o ponto da categoria; o aviso da semana segue a cabeça da Pauta. Linha de recuo de até 2 px, como a do menu, pode. `semFaixaLateral.test.ts` confere.
- A prévia do link é `public/icons/previa.png`.
- O rótulo da área e o desenho (`.cena-d`) ficam em blocos separados, um abaixo do outro: nunca posicionar o rótulo por cima do desenho.

## Botão que espera a resposta
Pedido dela em 29/12/2026: botão que chama IA, integração, servidor ou grava algo novo não aceita segundo toque até a resposta voltar.
- Use `Acao` (`src/ui/acao.tsx`) no lugar de `button` e devolva a promessa no `onClick` (sem `void`). `botaoEspera.test.ts` acusa quem ficou de fora. Ficam livres só os toques que se repetem de propósito (somar água, marcar e desmarcar).
- Pedido demorado, que a pessoa pode deixar rodando ao trocar de tela: `useOcupado(chave)` no lugar de `useState`, para o botão continuar esperando na volta.
- `askAI` junta pedidos idênticos em andamento (`src/lib/emVoo.ts`).
- `Sheet`: toque no fundo não fecha a folha nos primeiros 600 ms, nem enquanto ela espera (`firme`). Foi assim que toques repetidos em montar a dieta fechavam e reabriam a conversa, com um pedido novo a cada vez.

## Rolagem ao abrir telas
Tela aberta por toque começa em cima (`src/ui/topo.ts`, ligado no `Shell`); voltar devolve ao ponto anterior. Tela com passos na mesma rota, como o ritual, chama `irAoTopo` a cada passo. `topo.spec.ts` confere.

## Voltar de tela
Pedido dela em 29/12/2026: voltar suave, como no aplicativo do Claude. `src/ui/Roteador.tsx` (no lugar do `HashRouter`) desliza a tela atual para fora e mostra a anterior por baixo, no ponto em que estava, com a transição de telas do navegador; o desenho está no fim de `vida.css` (`.voltando`). Vale para o botão Voltar e o do aparelho. Não anima ao fechar folha, com "reduzir movimento", nem quando o próprio navegador já anima o gesto. A rolagem de cada tela é guardada ali (`scrollRestoration` manual). `voltar.spec.ts` confere.

## Menu
No celular, Áreas fica sempre aberta; Organizar e Você abrem um por vez (o grupo da tela atual já vem aberto). No computador o menu fica todo à vista. Personalizar, Integrações e Planos ficam dentro de Ajustes. "Suas informações" virou o primeiro bloco do Perfil (`/informacoes` redireciona).

## Esportes
`src/domain/esportes.ts` tem a lista e a busca (por nome ou apelido). O que a pessoa escolhe fica em `profile.training.sports`, vai à IA junto com o perfil e vira modalidade no registro de treino (`garantirModalidades`). Tirar da lista não apaga modalidade nem treino.
Treino que vem do relógio com um desses esportes entra na modalidade certa se a pessoa o tem na lista (`DO_RELOGIO`, repetida em `ritual-svc` e conferida por teste).

## LinkedIn
Não há conexão direta: a permissão de ler posts de uma pessoa está fechada (`r_member_social`) e a de números depende de aprovação e de empresa com uso comercial. Nada de robô ou leitura da página. `src/domain/marca.ts` diz o que perguntar: se o post programado saiu e os números com 2 e 7 dias, por print (`post_read`) ou digitados. O lembrete no celular sai de `lembretesDePosts`, em `ritual-svc`, com a mesma regra.

## Tema escuro
`src/styles/escuro.css` é gerado: mude a regra em `scripts/paletas-escuras.mjs` e rode `node scripts/paletas-escuras.mjs`. Claro e escuro trocam de lugar em cada par (fundo e tinta), então cor nova só por token; literal no CSS quebra num dos temas. Peça escura nos dois temas entra na lista `FIXAS` do gerador. O teste `acessibilidade.spec.ts` percorre as telas nos dois temas com o axe e um medidor de contraste próprio (`fixtures/contraste.ts`), porque o axe ignora fundo em degradê.

## Barras do celular
A de notificações segue a meta `theme-color`, trocada na hora por `corDaBarra` (`src/domain/paletas.ts`): a mesma cor da barra de baixo do app, em cada paleta e tema. A de botões do Android usa o `theme_color` do manifesto, gravado na instalação: é sempre o vinho da paleta padrão e só muda reinstalando ou quando o Chrome atualiza o app. Por isso, na Vinho, o menu do app fica nesse mesmo vinho também no tema escuro (pedido dela em 29/12/2026).

## Computador e tablet
`src/styles/web.css`: de 600 a 999 px, uma coluna mais larga; a partir de 1000 px, menu fixo ao lado (`Lateral`, em `drawer.tsx`), janelas no centro e o Hoje em duas colunas. O corte de 1000 px também está em `src/ui/largura.ts`. O celular não passa por esse arquivo. `web.spec.ts` confere de 820 a 1920 px. Instalação pelo navegador: `src/ui/Instalar.tsx`.

## Ajuste da semana
`src/domain/ajuste-semana.ts`: treino planejado que passou sem resposta vai para um dia que comporte, no máximo dois por vez, sem encostar treino forte em treino forte. Sem IA; só muda com aprovação. "Hoje não" não volta a ser proposto.

## O que você escreveu (Sua semana)
Pedido dela em 29/12/2026: o que se responde nos rituais volta na leitura da semana. Regras em `src/domain/escritos.ts`, tela em `src/screens/escritos-ui.tsx`.
- Fio (IA, campo `fio` de `week_cross`, em `ritual-mind`): só com 3 respostas ou mais. Citação que não bate com o texto do dia é descartada (`conferirFio`); sem nenhuma válida, o fio não aparece.
- Manhã e noite lado a lado, com treino e tarefas do dia, e a nuvem não usam IA: valem em todos os planos.
- Nuvem: 4 semanas até o fim da semana aberta, contando respostas (não repetições), só o que voltou em 2 ou mais. Junta a família da palavra (treino, treinar, treinei). Aparece com 3 palavras ou mais.

## Privacidade
Regras da LGPD, registro das operações e roteiro de incidente em `docs/lgpd.md`. Termos em `public/termos.html`.
Perguntas frequentes, termos e privacidade (`public/faq.html`, `termos.html`, `privacidade.html`) têm o mesmo desenho (29/12/2026): temas que abrem ao toque (`details`), com `public/paginas.css`, `public/paginas.js` e as letras em `public/fontes/`. O site copia tudo na montagem. Toda página solta tem Voltar fixo no topo. O app as abre na mesma janela, para o Voltar do celular também funcionar; só o aceite da entrada abre em outra, para não perder as respostas. Nas perguntas, cancelar, excluir a conta e reembolso ficam só na última, sem destaque nem a palavra desistir (pedido dela em 28/12/2026).
Aceite obrigatório na entrada e na importação (`src/ui/Aceite.tsx`), gravado em `settings.consent` com a versão da política (`POLITICA`, em `jornada.ts`). Mudou o que é guardado ou quem recebe: atualizar `public/privacidade.html` e a versão. `settings.semIA` desliga a IA no app e nas funções (`liberada`).

## Convites, plano e link do profissional
- Tudo se liga rodando `supabase/sql/liberar.sql` no SQL Editor (é `convites.sql` + `links.sql`; a função `recursos()` está em `planos.sql`; ao mudar um dos dois, refaça o `liberar.sql`). O app pergunta `recursos()` ao entrar (`src/sync/recursos.ts`): sem a função, convites, plano e link simplesmente não aparecem.
- Convites: Admin, Convites, só para a conta mais antiga. É preciso também permitir novos cadastros no painel (Authentication, Sign In / Providers); quem barra quem não foi convidado é o gatilho `ritual.uma_conta`.
- Nomes dos planos desde 28/12/2026: Começo (`gratis`), Rotina (`completo`), Ritmo (`ia`), Rito (`ia_mais`) e Rito Livre (`ilimitado`). Os ids não mudam; recado antigo do servidor é trocado em `nomeAntigo.ts`.
- Quem entra por convite (28/12/2026): 14 dias com tudo, contados da entrada (`ritual.convite_ate`), depois Começo, e 20% na primeira assinatura: 3 meses no mensal, primeiro ano inteiro no anual (`DESCONTO` em `planos.ts`, `CUPOM` em `ritual-pagar`). O Hoje avisa nos 3 últimos dias e quando acaba (`AvisoDoConvite`).
- Preços desde 28/12/2026: Rotina R$ 49,90, Ritmo R$ 79,90, Rito R$ 119,90 e Rito Livre R$ 209,90 por mês; no anual, cobrado de uma vez, 10% a menos só até o Carnaval (09/02/2027, inclusive); depois, 12 mensalidades. A data está em `FIM_DO_ANUAL` (`planos.ts`, `ritual-pagar` e `site/conteudo.mjs`) e em `PROMO` (`site/src/inicio.ts`): na virada, app, site, cobrança e portal trocam sozinhos. Os valores da página Planos do site levam a `site/assinar/`, a página de contratação, que abre o app com `?entrar=google&plano=&ciclo=` (`src/sync/escolha.ts`). Ao ligar a venda, mude `VENDA` para `true` em `site/conteudo.mjs` (`SITE_VENDA=1 npm run site` mostra como fica): até lá, o botão da contratação é o do convite. Mudou o preço, mude em `PRECOS`, `CATALOGO` e `site/conteudo.mjs` (testes comparam os três). Estes valores substituem os do item abaixo.
- Planos (aprovados em 26/12/2026): Grátis (2 áreas à escolha + hábitos, sem IA, 1 troca de área por mês), Completo R$ 39,90 (todas menos a Pauta, sem IA), IA R$ 69,90 (200 usos), IA Mais R$ 109,90 (400 usos), Ilimitado R$ 199,90 (trava de 900 contra abuso). Pauta diária em todos os planos com IA; o Haiku escreve no IA, convite e dona, o Sonnet no IA Mais e no Ilimitado (`redator` em `ritual-news`, decisão dela em 26/12/2026). Nos pagos a edição não é refeita. Os cards mostram o que cada plano inclui, sem falar em usos. A dona tem tudo. Regras em `supabase/sql/planos.sql` (`ritual.plano`, `pode_usar`, `teto_mes`, `escolher_areas`, `recursos`), que roda depois dos outros: rodou `pessoas.sql`, `liberar.sql` ou `limites.sql` de novo, rode `planos.sql` e depois `jogo.sql`. No app: `src/domain/planos.ts` (catálogo e corte), `definirLimite` em `modulos.ts`, tela `src/screens/planos.tsx`. O corte só esconde: `settings.modules` guarda a escolha da pessoa e nenhum registro é apagado.
- Pagamento: `ritual-pagar` (Stripe, só cartão, mensal ou anual, `--no-verify-jwt`). Desligado até existirem o segredo `STRIPE_SECRET_KEY` e `update ritual.abertura set venda = true`. Para ligar: guardar a chave de teste, chamar `{"action":"preparar"}` com o segredo do agendador (cria preços, portal e avisos), comprar e cancelar com cartão de teste, inclusive um que recusa na troca de plano; depois repetir `preparar` com a chave real. Preço muda em três lugares: `PRECOS` (a chave sai do valor), `CATALOGO` e `site/conteudo.mjs`; depois, rode `preparar` de novo, que atualiza também o portal. Mensal e anual são produtos separados na Stripe, cada um com o seu cupom do convite. Apagar a conta apaga o cliente na Stripe antes.
- Modelo mais barato (`LEVE`, Claude Haiku 5.5): triagem das conversas e as tarefas de `SIMPLES` em `ritual-ai`. Se falhar ou vier fora do formato, segue a fila normal. Comparado em 26/12/2026 com o Sonnet em 7 pedidos fictícios (captura, 3 da IA pessoal, aprender, sugestão de refeição, leitura de treino) e 25 falas de triagem: respostas equivalentes. Planos, fotos, exames, conversas com as especialistas e Pauta seguem no principal. Para acrescentar uma tarefa, compare antes com `medir`, no máximo 3 pedidos por vez (a Anthropic limita os simultâneos).
- Abrir o cadastro a todos: `update ritual.abertura set aberto = true;`. A cobrança existe (`ritual-pagar`, Stripe) e está desligada: `ritual.abertura.venda` é `false` até ela ativar a conta real.
- Ativar a cobrança real (estado em 30/12/2026: Stripe em modo teste, `ritual.abertura.venda = false`, `aberto = false`). Nesta ordem:
  1. Conta Stripe ativada (CPF ou CNPJ, decisão dela) e rodapé do app e do site com nome, CPF/CNPJ, endereço e contato (Decreto 7.962).
  2. Teste ponta a ponta com a chave de teste: assinar mensal e anual com o cartão 4242, trocar de plano no portal (inclusive com um cartão que recusa), cancelar, e conferir `ritual.assinaturas` e `ritual.stripe_espelho`. O estorno do arrependimento é à mão no painel.
  3. Guardar a chave real em `STRIPE_SECRET_KEY` (segredo da função) e chamar `{"action":"preparar"}` com o `x-cron-secret`: `modo()` troca os segredos para `stripe_portal`, `stripe_portal_anual` e `stripe_aviso` (sem `_teste`) e cria preços, cupons, portal e aviso no modo real.
  4. Ligar o e-mail de recibos e de reembolso na Stripe (contato@rittuapp.com.br).
  5. `update ritual.abertura set venda = true;` e `VENDA = true` em `site/conteudo.mjs`; publicar o app e o site.
  Em aberto: quem está nos 14 dias do convite não pode assinar (a função devolve 409 até acabarem), e quem entrar a partir de 27/01 só termina os 14 dias depois do Carnaval e perde os 10% do anual.
- Teto mensal: contado em `ai_allow_user` (`limites.sql`), com os números em `ritual.teto_mes` (`planos.sql`). A conta que administra só tem o teto diário de cada função. A busca de alimento não usa IA e tem teto próprio (`pode_buscar`).
- Custo da IA: `select * from ritual.ai_gasto` (tokens por dia e modelo; a triagem e a reserva também contam).

## Constância (gamificação)
- Regras em `src/domain/jogo.ts` (puro); `supabase/functions/ritual-jogo/jogo.ts` é cópia idêntica, conferida por teste: mudou um, copie para o outro e publique a função (verify_jwt true).
- Pedidos dela (26/12/2026): premiar constância; telas "Minha constância" (`/minha-constancia`) e "Loja" (`/loja`), com movimento. Prêmio (ritos, fotos, metas, trocas, dia de IA) só em plano pago e na conta que administra (`PLANOS_COM_PREMIO`); no grátis ficam sequência e selos, contados pelo que foi marcado. Prêmio tem de demorar.
- Moeda: ritos. Selos: três por área (`AREAS_SELO`), os de ouro dão um dia de IA livre. Troca: 12.000 ritos + 14 selos (com o de prata da área) ou 36.000 ritos, até 2 por ano. Vales: um por área (`PRODUTOS`), a Loja mostra só o preço em ritos, sem valor em reais (pedido dela em 26/12/2026); a conta que administra envia o código em Admin, Cupons da Loja.
- Comprovação: foto do dia, treino do relógio ou de arquivo, check-in respondido e Pauta pelo próprio app. Sequência que dá prêmio pede dias com três itens ou mais. Só hoje e ontem são aceitos. O teor das fotos não é analisado e as do dia são apagadas em 14 dias: conferência antes do vale é limitada.
- Servidor: `ritual.jogo`, `ritual.dia_livre`, `ritual.resgate` (`supabase/sql/jogo.sql`, roda por último). Fluxo com conta testado em `tests/e2e/jogo-conta.spec.ts`, com a função real e banco simulado.

## Planos sem IA
Tela, botão ou texto que dependa de IA usa `useSemIA()` (`src/ui/semia.ts`): no Grátis e no Completo, ou some, ou tem versão sem IA (metas pela fórmula em `src/domain/metas.ts`, exame só guardado, avisos por `semEspecialista`). `tests/e2e/sem-ia.spec.ts` abre todas as telas nos dois planos e acusa promessa de IA, pedido à IA e botão apagado; tela nova entra na lista `ROTAS`.

## Trazer o plano do profissional
- `src/ui/TrazerPlano.tsx` serve na entrada e na aba Plano de cada área: pergunta de que aplicativo o plano vem (`src/domain/apps-plano.ts`, só com orientação conferida na ajuda de cada um), lê até 10 arquivos por vez (`plano-ler.ts`; o servidor aceita 10 só em `plano_ler`) e mostra o texto para conferir. A escolha fica em `settings.acomp[area].app` e `appNome`.
- Que integrações as pessoas mais pedem: `select * from ritual.apps_dos_planos` (somado, sem dizer quem).
- Cortesia (aprovada por ela em 27/12/2026): Grátis e Completo podem ler um plano e passá-lo para o app, uma vez por área (2 áreas no grátis), pago por ela. Regras em `supabase/sql/cortesia.sql` (`cortesia_usar`: 3 leituras e 6 etapas de montagem por área, 300 no dia somando todos; `cortesia_fechar` encerra ao usar o plano). Ordem dos arquivos: `planos.sql`, `cortesia.sql`, `jogo.sql`. No app, `cortesiaPara` e `iaPara` em `ai.ts`. Qualquer outra tarefa de IA continua recusada nesses planos. Quem não tem plano pode, com a mesma cortesia, pedir que a IA monte treino e dieta (`SO_MONTAR`; `useCortesia` em `src/ui/semia.ts`): aí vai também o perfil, para respeitar restrições e limitações.
- Na cortesia vai à IA só o plano e o necessário para montá-lo (sem perfil, saúde nem registros), com a instrução `SO_PASSAR`. Fala barrada pela triagem também conta, para ninguém repetir pedido sem fim por conta dela. Testes com a função real em `tests/unit/cortesiaFuncao.test.ts`.

## IA pessoal
- Tela `/ia` (`src/screens/ia.tsx`), botão no Hoje (`FalarComIA` em `specchat.tsx`), regras em `src/domain/iapessoal.ts`, conversa em `src/domain/pessoalchat.ts`, tarefas `ia_pessoal` e `ia_aprender` em `ritual-ai`.
- O que ela sabe são registros `iafato`, visíveis e apagáveis. `aprender()` roda no máximo a cada 3 dias e só com 3 dias novos de registro. Fato que a pessoa contou ou corrigiu (`origem: contou`) nunca é mexido pela leitura; o que ela apagou não volta.
- `askAI` manda o que ela sabe e o jeito de falar a todas as especialistas. Fato da Mente só vai à Mente e à IA pessoal.
- Ela não muda plano: encaminha à especialista. Registro só entra depois de conferido.

## Encaixe nas telas
`tests/e2e/responsivo.spec.ts` abre todas as telas em sete tamanhos (320 a 844 px) e acusa texto cortado, sobreposto ou fora da tela (`fixtures/encaixe.ts`). Tela nova entra na lista `ROTAS`.

`npm run e2e:iphone` (config `playwright.iphone.config.ts`) repete o encaixe no motor do Safari, com medidas de iPhone, tablet e Mac. Instale uma vez com `npx playwright install --with-deps webkit`. `aparelhos.spec.ts` confere o que muda entre aparelhos. Regras: campo com menos de 16 px faz o iPhone dar zoom; campo de número usa `selecionarTudo` (o Safari desfaz `select()`); aba nova abre no próprio toque, antes de esperar o servidor; orientação que cita aparelho passa por `src/lib/aparelho.ts`. O leitor de código de barras próprio (`src/lib/codigoDeBarras.ts`) entra onde o navegador não tem um.
- Nada flutua por cima do conteúdo à espera de um toque (pedido dela em 28/12/2026): aviso que espera a pessoa (`sticky`, como a versão nova) sai em `AvisoFixo`, no topo e dentro da página. Aviso passageiro (`Toasts`) mede o que está preso no pé da tela (`NO_PE`, em `ui.tsx`) e fica acima; barra nova no rodapé entra nessa lista. O mesmo texto nunca aparece duas vezes. `avisos.spec.ts` confere em sete tamanhos, com atualização de verdade.

- Loja (27/12/2026): um produto Rittu por área, desenhado em `src/screens/produto.tsx` (prévias; não há fornecedor definido), com favoritos em `settings.jogo.quero`. A troca gera um cupom. Selo e produto só avançam com a área ligada (`areaLigada`).

## Cancelamento e arrependimento (decisão dela, 28/12/2026)
- O app tem um só botão, Cancelar assinatura: desliga a renovação e o plano continua até o fim do mês ou do ano pago, em qualquer dia, sem estorno (`cancelar` em `ritual-pagar`; resposta só com `ate`). Como nos SaaS, não há botão de desistir.
- O direito de arrependimento do art. 49 do CDC continua nos termos e no FAQ: 7 dias da contratação, pedido por e-mail (contato@rittuapp.com.br, assunto "Reembolso da Rittu"), plano encerrado e valor devolvido em até 5 dias. O estorno é feito à mão no painel da Stripe (e o plano é encerrado lá, cancelando a assinatura). Não escreva "sem reembolso" nos textos: contradiz o CDC.

## Check-in: versão geral e oscilações de humor (aprovado por ela em 28/12/2026)
- O padrão é a versão geral (`src/domain/checkin.ts`, `src/screens/checkin-geral.tsx`): energia, corpo, mente, um momento com sentido à noite e perguntas das áreas ligadas em rodízio (uma de manhã, no máximo duas à noite). Pergunta nova entra em `PERGUNTAS`.
- `settings.mind.oscila` (Mente, Ajustes) liga a escala de -3 a +3, com as perguntas e os avisos próprios. É opcional para qualquer pessoa e nunca pede diagnóstico.
- As escalas ficam em campos separados do registro `mood`: `mente` e `corpo` (1 a 5) na geral, `mood` (-3 a +3) na outra. Tela, gráfico, padrão ou contexto de IA novo lê por `leituraDe`, `estadoParaIA` e `legendaIA`; nunca converta uma na outra nos registros.
- Na versão geral, nenhum texto fala em fase, aceleração ou psiquiatra. Cinco registros difíceis seguidos geram um aviso neutro (`dias-dificeis`). As orientações de crise valem para todos.

## Ciclo menstrual só para mulheres (pedido dela em 28/12/2026)
`temCiclo` e `modulosPara`, em `src/domain/modulos.ts`, decidem no app inteiro: vale o sexo do Perfil, perguntado na primeira tela da entrada; sem ele, o tratamento no feminino ou o ciclo já acompanhado. Tela, etiqueta ou pergunta nova sobre ciclo olha `useModulos().has('ciclo')`; lista de áreas para escolher usa `modulosPara`.

## Admin (28/12/2026)
- Um segundo aplicativo, só para a conta mais antiga: `/admin`, pelo menu, no celular e no computador. Telas em `src/screens/admin.tsx` (carregadas à parte), contas em `src/domain/admin.ts`, chamadas em `src/sync/admin.ts`, banco em `supabase/sql/admin.sql` (roda por último). Quem barra é o servidor: toda função confere `ritual.dona()`.
- Regra dela: nada de conversa, registro nem do que a IA sabe de alguém. O painel lê de `records` só o cadastro (`settings`); o último acesso vem da sessão; `admin.test.ts` confere. Campo novo passa por essa lista.
- Medição de uso (`src/sync/uso.ts`): área aberta e quantas vezes, passos da entrada, dos planos e do cancelamento. Cuidados, Mente, Ciclo e Peso viram uma área só ainda no aparelho e nunca são gravadas separadas. Fica desligada (`ritual.abertura.medicao`) até a política de privacidade contar dela; sexo, idade e estado dependem da mesma chave. Para ligar: publicar o trecho da política, mudar `POLITICA`, atualizar `docs/lgpd.md` e só então `update ritual.abertura set medicao = true`. A pessoa desliga em Ajustes, Privacidade.
- E-mails: `ritual.fila_montar()` põe na fila (de hora em hora e ao abrir o painel); nada sai sem o texto aprovado e o toque dela. `ritual-admin` (verify_jwt false, autenticação própria) envia pelo Zoho na porta 465, com o segredo `ZOHO_SENHA` (senha de aplicativo). E-mail novo: uma linha em `email_modelo` e a regra em `fila_montar`, na entrada, e a validade em `email_vale`, conferida de novo no envio. Regras testadas em `tests/sql/admin.sql` (`scripts/testar-sql.sh`, Postgres local).
- Visual dos e-mails (29/12/2026, pedido dela): `supabase/functions/ritual-admin/carta.ts` veste o texto aprovado (capa com logo, título, botão, assinatura "Nathalie Ribeiro, CEO da Rittu"). A função envia e o admin mostra a prévia com o mesmo arquivo. Capas em `public/email`, feitas por `scripts/capas-email.mjs`; publique o gh-pages antes da função, porque o e-mail busca as imagens lá, e não apague nem renomeie capa já usada: e-mail antigo aponta para ela. A função agora tem dois arquivos no deploy.
- Stripe: `ritual-admin` relê as assinaturas e guarda um retrato sem dado de cartão em `ritual.stripe_espelho`. Quem libera plano continua sendo `ritual-pagar`.

## Tabelas de alimentos
Pedido dela em 28/12/2026: bases mais completas que a TACO e nada sem tabela nutricional.
- `loadTabelas` (`src/domain/nutrition.ts`) junta TACO, IBGE e USDA, tudo offline. `COMUNS` é o que sobe na busca; `GRAFIAS`, as escritas equivalentes (hommus, esfiha, mussarela). A foto do prato recebe `paraFoto`, um recorte, para o pedido à IA não crescer demais.
- Marcas: `marcas.json` fica fora da instalação e chega na primeira busca (guardado no aparelho). Gerou de novo, mude `MARCAS_VERSAO`. A busca pela internet só completa.
- `scripts/alimentos/marcas.py` tira produto sem energia ou macros, com calorias que não batem com os macros ou com os valores da porção no lugar dos de 100 g (`FAIXA`). Os códigos errados vão em `errados`, para o app também os recusar na busca pela internet e no leitor.
- TBCA (USP): consulta livre, mas usar a base em outra ferramenta exige licença paga. Não copiar sem a licença.

## Em que dia o registro entra
O que sai do "+" grava no dia aberto na tela (`useApp.date`), o mesmo escrito no título da folha, nunca no do relógio. A frase sem dia segue essa regra (`dia`, em `Base` de `captura.ts`). Os rituais recebem `?d=`; sem ele, `diaDoRitual` usa hoje e, até as 4h, o da noite é o do dia que acabou. O "Dia leve" saiu do app a pedido dela (29/12/2026): não recriar. A leitura de `diaLeve` que resta em `ritual-svc` está inerte; tire no próximo deploy da função.

## Semana da dieta
`src/domain/semana-dieta.ts`: a IA às vezes devolve a semana sem o dia em que a pessoa não treina (29/12/2026, domingo vazio). A regra dos 7 dias vai no contexto (`regra_da_semana`) e `completarSemana` preenche o dia vazio antes do rascunho, com o de dois dias antes. Dia livre só a pedido (`dias_livres`). Ajuste junta dia a dia (`juntarAjuste`). Plano de profissional passa como está, sem completar.

## Relatório do mês (plano Começo)

Pedido dela em 29/12/2026: uma vez por mês, quem está no Começo recebe por e-mail os números do próprio mês e uma leitura da IA, com a comparação dos planos.

- **Domínio:** `src/domain/relatorio.ts` (sem imports; cópia idêntica em `supabase/functions/ritual-relatorio/` e `ritual-admin/`, conferida por `tests/unit/relatorio.test.ts`). Nunca entram Mente, ciclo, peso, sono, exames nem o que a IA aprendeu.
- **Geração:** cron dia 1 (6h20 em Brasília) chama `ritual-relatorio` (`verify_jwt` false). Haiku lê só os fatos; todo número do texto precisa existir nos fatos (`conferirLeitura`), senão sai o texto por regra. Quem registrou em menos de 10 dias do mês é pulado.
- **Banco:** `supabase/sql/relatorio.sql`, roda depois de `admin.sql` e de novo sempre que `admin.sql` rodar (refaz `email_vale`, `fila_montar`, `email_pronto`, `email_reservar`). Para o apply_migration, que pede confirmação que não aparece no celular, mande o .sql para ela rodar no SQL Editor.
- **Envio:** entra na fila existente de e-mails; só sai com o texto "Relatório do mês" aprovado em Admin, E-mails, Textos e com o toque dela. O HTML é montado por pessoa no envio (`ritual-admin`).
- **Consentimento:** aceite único e destacado (`POLITICA` 2026-12-29.2); só recebe quem aceitou essa versão, não desligou a IA e não saiu das novidades. Saída: link do e-mail (`public/relatorio-sair.html`) ou Ajustes, Privacidade.
- **Rastreio:** só clique e conversão (links assinados por HMAC, sem pixel de abertura). Painel em Admin, E-mails.
- **App:** tela `/seu-mes` (atalho em Indicadores quando há relatório). Fica de fora de `sem-ia.spec.ts` de propósito: lê um relatório pronto e não chama IA.
- Primeiro envio real: 1º/03/2027 (relatório de fevereiro).

## A Rittu é feminina (decisão dela, 29/12/2026)
Em todo texto: a Rittu, na Rittu, da Rittu, sua Rittu, inclusive a Rittu da manhã e da noite. "O app" e "o aplicativo" continuam no masculino. `tests/unit/rittuFeminina.test.ts` confere app, site, páginas, e-mails e SQL.
