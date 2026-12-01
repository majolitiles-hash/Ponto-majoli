# Ponto Majoli v2

App de registo de tempos de trabalho da Majoli Tiles. Cada trabalhador entra com
**utilizador e senha** e bate o ponto no telemóvel. O app regista a hora (do servidor) e a
localização no momento. No fim do mês gera um **PDF por trabalhador** (dias, horas,
faltas, extra, valor). Esse PDF só segue por **WhatsApp** depois de o admin o aprovar.

As regras de cálculo estão em [`docs/SPEC.md`](docs/SPEC.md).

> **Se usava a v1 (PIN de 4 dígitos):** a v1 deixava qualquer pessoa com o link ler e
> alterar todos os registos e PINs. A migração abaixo fecha isso, e as tabelas antigas
> ficam guardadas como `legacy_*`, sem acesso. Os PINs deixam de funcionar: é preciso
> criar contas novas (passo 4).

---

## Instalação (uma vez, ~45 min)

Vai precisar de: conta no Supabase, conta no Vercel e um computador com
[Node.js](https://nodejs.org) instalado (para publicar as funções).

### 1. Base de dados
1. Em **supabase.com**, abra o projeto (ou crie um novo, região Frankfurt/Irlanda).
2. **SQL Editor → New query**: cole todo o ficheiro
   `supabase/migrations/20261201000000_ponto_v2.sql` e clique **Run**.

### 2. Autenticação (importante)
Em **Authentication → Sign In / Providers → Email**:
- **Desligue "Allow new users to sign up"**. Só o admin cria contas.
- Desligue "Confirm email" (os emails são internos, `@ponto-majoli.local`).
- Mínimo de senha: 8.

Em **Authentication → Rate Limits**, confirme o limite de tentativas de login (o
padrão serve).

### 3. Funções (servidor) e segredos
No terminal, dentro da pasta do projeto:
```bash
npx supabase login
npx supabase link --project-ref SEU_ID_DO_PROJETO
npx supabase secrets set CRON_SECRET="$(openssl rand -hex 24)" NOME_EMPRESA="Majoli Tiles"
npx supabase functions deploy admin-funcionarios
npx supabase functions deploy alertas
npx supabase functions deploy fechamento
```
Guarde o valor de `CRON_SECRET` (`npx supabase secrets list` mostra só o hash, por
isso anote-o antes; se o perder, gere outro e repita o passo 5).

### 4. Primeiro administrador
1. **Authentication → Users → Add user → Create new user**
   - Email: `matheus@ponto-majoli.local` (o que está antes do `@` é o utilizador do login)
   - Senha forte, marque "Auto Confirm User".
2. No SQL Editor:
   ```sql
   insert into funcionarios (id, nome, username, funcao, is_admin)
   select id, 'Matheus', 'matheus', 'Dono', true
   from auth.users where email = 'matheus@ponto-majoli.local';
   ```
Os restantes trabalhadores são criados no próprio app (aba **Equipa**).

### 5. Agendamentos (alertas e fecho automático)
1. **Database → Extensions**: ative `pg_cron` e `pg_net`.
2. Abra `supabase/cron.sql`, substitua os dois valores marcados `<<< >>>` (ID do
   projeto e o `CRON_SECRET`), cole no SQL Editor e corra.

### 6. Publicar o app (Vercel)
Ligue o repositório no Vercel e defina em **Settings → Environment Variables**:
- `VITE_SUPABASE_URL`: Project URL (Supabase → Settings → API)
- `VITE_SUPABASE_ANON_KEY`: chave `anon public`

A chave `anon` é pública por natureza. O que protege os dados são as políticas RLS
da base de dados. Nunca ponha a `service_role` no Vercel.

### 7. Telemóveis dos trabalhadores
Envie o link do Vercel. No Android (Chrome): menu ⋮ → "Adicionar ao ecrã principal".
No iPhone (Safari): partilhar → "Adicionar ao ecrã principal". Na primeira entrada,
cada um lê e aceita o aviso de privacidade.

---

## WhatsApp (API oficial da Meta)

Até a Meta aprovar, o app funciona em **modo simulado**: tudo corre, as mensagens ficam
registadas em *Definições → Últimas mensagens*, mas nada é enviado.

1. Em **business.facebook.com**, verifique a empresa (NIF, documentos). Demora dias.
2. Em **developers.facebook.com** → crie uma app do tipo *Business* → adicione **WhatsApp**.
3. Adicione um **número dedicado**. Esse número deixa de funcionar na app WhatsApp normal.
4. Crie um **utilizador de sistema** com token permanente (permissões
   `whatsapp_business_messaging` e `whatsapp_business_management`).
5. No WhatsApp Manager → **Modelos de mensagem**, crie em **Português (PT)**, categoria
   **Utilidade**, exatamente estes três:

   | Nome | Cabeçalho | Corpo |
   |---|---|---|
   | `ponto_alerta_entrada` | — | `Olá {{1}}, ainda não registaste a entrada hoje ({{2}}). Abre o Ponto Majoli para bater o ponto ou justificar a ausência.` |
   | `ponto_alerta_saida` | — | `Olá {{1}}, registaste a entrada às {{2}} mas ainda não a saída. Não te esqueças de bater o ponto ao sair.` |
   | `ponto_fechamento` | **Documento** | `Olá {{1}}, segue o teu fecho de {{2}}: {{3}} dias trabalhados, total {{4}}. Qualquer dúvida, fala connosco.` |

6. Quando os modelos estiverem aprovados:
   ```bash
   npx supabase secrets set WHATSAPP_TOKEN="..." WHATSAPP_PHONE_NUMBER_ID="..."
   ```
   e no app: **Definições → WhatsApp → Real**.

Custos: a Meta cobra por mensagem de modelo (cêntimos). Com uma equipa pequena, contas
com poucos euros por mês. Confirme na tabela de preços da Meta para Portugal.

---

## Dia a dia

**Trabalhador**: abre o app e toca em *Registar ENTRADA* / *SAÍDA*. Em *O meu mês* vê
dias, horas, faltas e valor estimado, e pode **justificar** uma falta (motivo +
atestado opcional).

**Alertas automáticos** (dias úteis, fora de férias, baixas e feriados):
- 09:30: quem ainda não entrou recebe um lembrete.
- 17:30: quem entrou e não saiu recebe um lembrete.

**Admin**:
- **Hoje**: quem está a trabalhar, quem falta e batidas com localização suspeita (com mapa).
- **Registos**: corrigir ou anular batidas (motivo obrigatório; o original fica guardado) e aprovar horas extra.
- **Justificações**: aprovar ou rejeitar. Só as rejeitadas contam como falta injustificada.
- **Férias/Baixas**: marcar intervalos.
- **Fecho do mês**: no dia 1 os rascunhos aparecem sozinhos. Veja cada PDF, ajuste o valor se preciso (ex.: adiantamento) e clique **Aprovar e enviar**. Dias sem saída e justificações pendentes bloqueiam a aprovação até serem resolvidos. Depois de aprovado, o fecho não muda.
- **Equipa / Obras / Definições**: contas, diárias, telefones, locais e raio, horários, feriado municipal.

### Regras de cálculo (resumo)
- Seg–sex, 08:00–17:00, 1h de almoço descontada nos dias com mais de 5h. Jornada = 8h.
- Valor = dias trabalhados × diária + horas extra **aprovadas** × (diária ÷ 8) + ajuste.
- Atraso acima de 10 min é mostrado, mas não desconta.
- Feriados nacionais automáticos; o municipal define-se em Definições.

### Migrar registos da v1
Depois de criar a conta nova de cada trabalhador, no SQL Editor:
```sql
select id, nome from legacy_funcionarios;          -- id antigo
select id, nome from funcionarios;                 -- id novo
-- ligar (correr como admin no app não é possível; no SQL Editor use o id do admin):
set request.jwt.claim.sub = '<id do admin>';
select migrar_legado('<id antigo>', '<id novo>');
```

---

## Para quem mantém o código

```
supabase/migrations/   schema, RLS, RPCs (bater_ponto, corrigir_batida, …)
supabase/functions/    Edge Functions (Deno): admin-funcionarios, alertas, fechamento
  _shared/calculo.ts   regras do mês (usado no app E no PDF)
supabase/cron.sql      agendamentos pg_cron
src/                   app React (Vite)
tests/                 vitest (cálculo, PDF, WhatsApp) + tests/sql (RLS contra Postgres real)
```

```bash
npm install
npm test                                   # cálculo, PDF, payload WhatsApp
PGHOST=... PGPORT=... npm run test:sql     # RLS e imutabilidade (precisa de Postgres 15+)
npm run dev                                # app local (precisa de .env, ver .env.example)
```

Teste de ponta a ponta com Supabase local (Docker): `npx supabase start`, servir as funções
(`npx supabase functions serve` ou `tests/e2e/servir_funcao.ts` + `tests/e2e/router.mjs`) e
correr `tests/e2e/fluxo.mjs` (API) e `tests/e2e/ui.cjs` (app no telemóvel emulado).

## Limitações conhecidas
- **GPS falso**: um telemóvel com uma app de localização falsa consegue enganar o raio. As batidas são sinalizadas, não provadas.
- **Enquadramento legal**: o app regista tempos. Não substitui contratos nem aconselhamento jurídico sobre o vínculo dos trabalhadores.
- Sem internet, não é possível bater o ponto (de propósito: a hora vem do servidor).
