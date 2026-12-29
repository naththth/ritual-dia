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
| Dados técnicos | segurança e custo | legítimo interesse | Supabase | o mínimo necessário |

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
