# Ponto Majoli v2 — Especificação

Estado: decisões fechadas em sessão de *grilling* (01/12/2026). Este ficheiro é a
fonte de verdade das regras; o código deve concordar com ele.

## Problema

A v1 guardava o ponto numa base de dados que qualquer pessoa com o link podia ler
e alterar (política RLS "permitir tudo", PIN de 4 dígitos verificado no browser).
Não havia faltas, feriados, alertas, nem fecho mensal enviado ao trabalhador.

## Solução

App web (PWA) + Supabase (Postgres, Auth, Storage, Edge Functions) + WhatsApp
Cloud API oficial. A base de dados do app é o quadro de horários oficial.

## Glossário

| Termo | Significado |
|---|---|
| **Batida** | Um registo de entrada ou saída, com hora do servidor e localização no momento. Nunca é alterada nem apagada. |
| **Anulação** | Registo que invalida uma batida errada (com motivo e autor). A batida original continua guardada. |
| **Batida efetiva** | Batida que não foi anulada. Só estas contam para cálculos. |
| **Correção** | Batida inserida pelo admin (`origem = admin`) com motivo obrigatório. |
| **Batida suspeita** | Batida sem localização, com precisão fraca ou fora do raio de todas as obras ativas. Não é bloqueada, só sinalizada. |
| **Obra** | Local de trabalho com coordenadas e raio (metros). |
| **Dia útil** | Segunda a sexta que não é feriado. |
| **Folga** | Sábado e domingo (automático). |
| **Ausência** | Férias, baixa ou outra ausência marcada pelo admin para um intervalo de datas. |
| **Justificação** | Pedido do trabalhador para justificar um dia útil sem registo (categorias do art. 249.º CT). Fica pendente até o admin aprovar ou rejeitar. |
| **Falta injustificada** | Dia útil passado, sem batidas, sem ausência e sem justificação aprovada. |
| **Diária** | Valor pago por dia trabalhado. Valor-hora = diária ÷ 8. |
| **Hora extra** | Tempo além da jornada de 8h. Só é paga se o admin aprovar os minutos. |
| **Fecho** | Resumo mensal por trabalhador (rascunho → aprovado → enviado). |

## Regras

1. Horário: seg–sex 08:00–17:00, almoço 60 min descontado automaticamente quando o dia tem mais de 5h entre entrada e saída. Jornada = 8h.
2. Duas batidas por dia (entrada, saída). O app escolhe o tipo: se a última batida efetiva de hoje for entrada, a próxima é saída.
3. Hora da batida = relógio do servidor (o telemóvel não a pode mudar). Datas sempre em Europe/Lisbon.
4. Tolerância de atraso: 10 min. Atraso é mostrado, nunca descontado (paga-se à diária).
5. Geolocalização: recolhida só no momento da batida, nunca de forma contínua. O trabalhador aceita um aviso RGPD antes da primeira batida.
6. Feriados nacionais automáticos (inclui Sexta-feira Santa e Corpo de Deus) + feriado municipal configurável.
7. Alertas WhatsApp em dias úteis: 09:30 se não há entrada; 17:30 se há entrada sem saída. Um de cada por dia, no máximo.
8. Valor do mês = dias trabalhados × diária + minutos extra aprovados × valor-hora × multiplicador (1,0 por defeito) + ajuste manual do admin.
9. Dias com entrada sem saída e justificações pendentes **bloqueiam** a aprovação do fecho até serem resolvidos.
10. Fecho: dia 1 às 07:00 gera rascunhos do mês anterior; o admin revê, ajusta se preciso e aprova; só então o PDF segue por WhatsApp.
11. Registos guardados pelo menos 5 anos (art. 202.º CT): batidas não são apagáveis, nem pelo admin, nem por apagar a conta.

## Atores e histórias

- Como **trabalhador**, quero entrar com utilizador e senha e bater o ponto num toque, para registar a minha jornada.
- Como trabalhador, quero ver o meu mês (dias, horas, faltas, valor), para saber o que vou receber.
- Como trabalhador, quero justificar uma falta com categoria e anexo, para não a ver contada como injustificada.
- Como trabalhador, quero ser avisado no WhatsApp quando me esqueci de bater o ponto.
- Como **admin**, quero ver hoje quem entrou, quem falta e que batidas são suspeitas.
- Como admin, quero corrigir batidas com motivo, sem perder o registo original.
- Como admin, quero marcar férias e baixas, aprovar justificações e horas extra.
- Como admin, quero rever os fechos do mês, ajustar e aprovar com um clique, e que o PDF siga para cada um.

## Decisões de implementação

- **Segurança**: RLS por utilizador. Trabalhadores só leem os próprios dados. Batidas só entram via RPC `bater_ponto` (security definer); correções via `corrigir_batida`/`anular_batida` (só admin). Triggers impedem UPDATE/DELETE em batidas e anulações.
- **Login**: Supabase Auth com email sintético `<utilizador>@ponto-majoli.local`. Contas criadas pelo admin via Edge Function `admin-funcionarios`.
- **Cálculo**: módulo puro `supabase/functions/_shared/calculo.ts`, usado no app e nas Edge Functions (mesmo resultado no ecrã e no PDF).
- **PDF**: `pdf-lib`, gerado na Edge Function `fechamento`, guardado no bucket privado `fechamentos`.
- **WhatsApp**: modo `simulado` (só regista na tabela `mensagens`) até a Meta aprovar a conta; depois `real`. Modelos de mensagem descritos no README.
- **Agendamento**: `pg_cron` + `pg_net` chamam `alertas` (a cada 15 min em dias úteis) e `fechamento` (dia 1).

## Testes

- `calculo.ts`: unitários (vitest) — é onde estão as regras de dinheiro.
- PDF e payload WhatsApp: testes de fumo em Node.
- SQL: RLS e imutabilidade testados contra Postgres real com `auth` simulado (`tests/sql`).

## Fora de âmbito

- Validação anti-GPS falso (o telemóvel pode mentir na localização; fica sinalizado só por raio).
- Contratos de trabalho e enquadramento legal dos trabalhadores (recibos verdes) — decisão do dono, fora do app.
- Certificação de software de ponto.

## Pontos em aberto (com valor por defeito)

- Dia trabalhado com menos de 8h paga diária completa (as horas em falta aparecem no PDF; o admin ajusta se quiser).
- Feriado municipal: não definido até o admin escolher em Definições.
