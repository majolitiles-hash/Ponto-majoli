-- ═══════════════════════════════════════════════════════════════
-- AGENDAMENTOS (correr UMA vez no SQL Editor, depois de publicar as Edge Functions)
-- Antes: Database → Extensions → ativar "pg_cron" e "pg_net".
-- Troque os dois valores marcados com <<< >>>.
-- ═══════════════════════════════════════════════════════════════

-- 1) Guardar o URL do projeto e o segredo no cofre (não ficam visíveis no código).
select vault.create_secret('https://<<<ID-DO-PROJETO>>>.supabase.co', 'ponto_url');
select vault.create_secret('<<<O MESMO VALOR QUE PÔS EM CRON_SECRET>>>', 'ponto_cron_secret');

create or replace function public.chamar_funcao(nome text, corpo jsonb default '{}')
returns bigint language sql security definer set search_path = public as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'ponto_url') || '/functions/v1/' || nome,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'ponto_cron_secret')),
    body := corpo,
    timeout_milliseconds := 60000)
$$;
revoke execute on function public.chamar_funcao(text, jsonb) from public, anon, authenticated;

-- 2) Alertas: a cada 15 min, seg–sex, das 07:00 às 19:45 UTC (cobre horário de verão e inverno).
--    A função decide pela hora de Lisboa e nunca envia o mesmo alerta duas vezes no mesmo dia.
select cron.schedule('ponto-alertas', '*/15 7-19 * * 1-5', $$ select public.chamar_funcao('alertas') $$);

-- 3) Fecho: dia 1 de cada mês às 06:00 UTC (07:00 em Lisboa no inverno) gera os rascunhos do mês anterior.
select cron.schedule('ponto-fecho', '0 6 1 * *', $$ select public.chamar_funcao('fechamento', '{"acao":"gerar"}') $$);

-- Ver o que correu:  select * from cron.job_run_details order by start_time desc limit 20;
-- Respostas HTTP:    select * from net._http_response order by created desc limit 20;
