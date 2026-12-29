# LGPD no Ritual

## O que mantém o app em dia
- Mudou o que é guardado ou quem recebe: atualizar `public/privacidade.html`, a versão `POLITICA` (`src/domain/jornada.ts`) e, se preciso, o texto do aceite (`src/ui/Aceite.tsx`). Quem já usa confirma de novo.
- Integração nova entra também na lista de `retirarConsentimento` (`src/domain/consentimento.ts`).
- Dado novo de saúde só com o consentimento já dado para a mesma finalidade.

## Registro das operações (art. 37)
| Dado | Finalidade | Base | Onde | Prazo |
|---|---|---|---|---|
| Conta | acesso e convite | contrato | Supabase (São Paulo) | enquanto houver conta |
| Pedido de convite (e-mail, áreas, quem indicou) | organizar a fila e avisar | consentimento | Supabase | até criar a conta ou 12 meses |
| Registros | funcionamento do app | contrato | Supabase e aparelho | enquanto houver conta |
| Saúde | funcionamento do app | consentimento específico | Supabase, aparelho, provedor de IA | enquanto houver conta |
| Plano do profissional (texto e aplicativo de origem) | passar o plano ao app; origem somada, para decidir integrações | consentimento | Supabase, aparelho, provedor de IA (arquivo só na leitura) | enquanto houver conta |
| Integrações | reunir dados | consentimento | Supabase e o serviço | até desconectar |
| Assinatura | cobrança | contrato e obrigação legal | Stripe e Supabase | prazos fiscais |
| Uso do app (áreas abertas, etapas da entrada, da assinatura e do cancelamento, sexo, idade e estado) | entender o uso e o cancelamento; a pessoa pode desligar | legítimo interesse | Supabase | 12 meses |
| E-mails da conta | avisos e novidades | contrato; novidades, legítimo interesse com recusa | Supabase e Zoho | enquanto houver conta |
| Relatório do mês (números das áreas abertas do plano, leitura da IA, cliques nos botões do e-mail) | mostrar o uso e o que a IA faria; medir cliques e conversão | consentimento (aceite de 29/12/2026, versão 2026-12-29.2); sair a qualquer momento | Supabase, provedor de IA, Zoho | enquanto houver conta |
| Dados técnicos | segurança e custo | legítimo interesse | Supabase | o mínimo necessário |

O relatório do mês nunca leva Mente, ciclo, peso, sono, exames nem o que a IA aprendeu: só as áreas do plano da pessoa (`src/domain/relatorio.ts`). Quem retira o consentimento ou desliga a IA não recebe; quem pede para sair das novidades também não.

## Quem recebe dados (lista completa)
Desde 29/12/2026 a política traz só os principais nomes e os tipos de serviço, em duas frases (pedido dela, para enxugar). Esta lista responde a quem pedir por e-mail (art. 18, VII). Serviço novo entra aqui; de tipo novo, entra também na política.
- Supabase hospeda a conta, os registros e os arquivos, em servidores em São Paulo. Cada conta só acessa o que é dela.
- Anthropic, Google ou OpenAI recebem o necessário para responder quando a IA é usada. A leitura do dia, a Pauta e a semana de treino rodam sozinhas se estiverem ligadas.
- Stripe recebe nome, e-mail e dados do cartão, se você assinar um plano. O número do cartão não passa pelo Rittu.
- Zoho recebe nome, e-mail e o texto das mensagens enviadas sobre a conta.
- Open-Meteo recebe a posição da cidade informada, para o clima.
- Open Food Facts recebe o nome ou o código de barras do alimento pesquisado.
- Google Books e Open Library recebem o título, o autor ou o ISBN do livro pesquisado.
- Amazon e Open Library entregam imagens de capas de livros e, para isso, veem o ISBN e o endereço de internet do aparelho.
- Microsoft Bing recebe o nome do produto na busca de fotos, enviado pelo servidor, sem seu nome ou e-mail.
- GDELT recebe os temas da Pauta na busca de notícias, enviados pelo servidor, sem seu nome ou e-mail.
- GitHub hospeda as páginas do app e registra o endereço de internet de quem acessa.
- O serviço de notificações do navegador (Google, Apple ou Mozilla, conforme o aparelho) entrega os lembretes, se você os ligar.
- Os serviços que você conectar (intervals.icu, Google Tasks, Todoist, Hevy, agendas) trocam dados com a sua conta neles. O intervals.icu também recebe alimentação, água, café, peso, check-in e ciclo registrados.
- Quem te acompanha, só se você criar um link: vê o resumo que você escolheu, até a data marcada. Dá para cancelar quando quiser.
- Autoridades, quando houver obrigação legal ou ordem judicial.

## Se houver incidente
1. Conter: trocar as chaves afetadas, fechar o acesso (cadastro e funções) e guardar os registros do servidor.
2. Avaliar: quais dados, de quantas pessoas, desde quando, e se há dado sensível.
3. Se houver risco ou dano relevante, comunicar a ANPD e as pessoas em até 3 dias úteis (Resolução CD/ANPD 15/2024). Agente de pequeno porte pode ter prazo em dobro: confirmar o enquadramento com advogado.
4. Na comunicação: o que aconteceu, quais dados, riscos, o que foi feito, o que a pessoa pode fazer e o contato.
5. Registrar o incidente, mesmo sem comunicação, e guardar por 5 anos.

## Pedidos de titulares
Chegam em contato@rittuapp.com.br. Confirmar que é a dona do e-mail da conta, responder em até 15 dias e anotar data e resposta.

## Falta
- Revisão da política e dos termos por advogado.
- Contrato ou termo de tratamento com os provedores (Supabase, Anthropic, Google, OpenAI, Stripe): aceitar e guardar.
