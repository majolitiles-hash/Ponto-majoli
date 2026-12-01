\set ON_ERROR_STOP 1
\o /dev/null
-- Helpers de asserção
create or replace function pg_temp.falha_esperada(sql text, padrao text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm !~* padrao then raise exception 'Erro inesperado em [%]: %', sql, sqlerrm; end if;
    return;
  end;
  raise exception 'Devia ter falhado: %', sql;
end $$;
create or replace function pg_temp.igual(obtido anyelement, esperado anyelement, msg text) returns void language plpgsql as $$
begin
  if obtido is distinct from esperado then raise exception 'FALHOU %: obtido %, esperado %', msg, obtido, esperado; end if;
end $$;
grant execute on all functions in schema pg_temp to public;

-- Dados: admin, dois trabalhadores, uma obra em Lisboa
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@ponto-majoli.local'),
  ('00000000-0000-0000-0000-000000000001', 'joao@ponto-majoli.local'),
  ('00000000-0000-0000-0000-000000000002', 'ana@ponto-majoli.local');
insert into funcionarios (id, nome, username, is_admin, telefone, diaria) values
  ('00000000-0000-0000-0000-00000000000a', 'Admin', 'admin', true, null, null),
  ('00000000-0000-0000-0000-000000000001', 'João', 'joao', false, '+351912345678', 100),
  ('00000000-0000-0000-0000-000000000002', 'Ana', 'ana', false, '+351912345679', 90);
insert into obras (nome, lat, lng, raio_m) values ('Obra Alvalade', 38.7500, -9.1400, 300);

-- ── Feriados
select pg_temp.igual((select count(*) from feriados where extract(year from data) = 2026 and tipo = 'nacional')::int, 13, 'feriados 2026');
select pg_temp.igual((select data from feriados where nome = 'Sexta-feira Santa' and extract(year from data) = 2026), date '2026-04-03', 'sexta santa 2026');
select pg_temp.igual((select data from feriados where nome = 'Corpo de Deus' and extract(year from data) = 2026), date '2026-06-04', 'corpo de deus 2026');

-- ── Anónimo não vê nada
set role anon;
select pg_temp.falha_esperada('select * from funcionarios', 'permission denied');
select pg_temp.falha_esperada('select * from batidas', 'permission denied');
select pg_temp.falha_esperada($q$select bater_ponto(38.75, -9.14, 10)$q$, 'permission denied');
reset role;

-- ── João sem aviso RGPD não bate ponto
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select pg_temp.falha_esperada($q$select bater_ponto(38.75, -9.14, 10)$q$, 'aviso de privacidade');
select aceitar_aviso_rgpd();

-- Primeira batida = entrada, dentro do raio, não suspeita
select pg_temp.igual((select tipo from bater_ponto(38.7501, -9.1401, 15)), 'entrada', 'primeira é entrada');
select pg_temp.igual((select suspeita from batidas order by criado_em desc limit 1), false, 'dentro do raio');
-- Duplo toque bloqueado
select pg_temp.falha_esperada($q$select bater_ponto(38.75, -9.14, 10)$q$, 'menos de 1 minuto');

-- Não consegue alterar, apagar nem inserir diretamente
select pg_temp.falha_esperada($q$update batidas set ts = now() - interval '3 hours'$q$, 'permission denied');
select pg_temp.falha_esperada($q$delete from batidas$q$, 'permission denied');
select pg_temp.falha_esperada($q$insert into batidas (funcionario_id, tipo) values (auth.uid(), 'entrada')$q$, 'permission denied');
-- Não consegue virar admin nem ver colegas
select pg_temp.falha_esperada($q$update funcionarios set is_admin = true$q$, 'permission denied');
select pg_temp.igual((select count(*) from funcionarios)::int, 1, 'só se vê a si próprio');
select pg_temp.falha_esperada($q$select anular_batida((select id from batidas limit 1), 'x')$q$, 'administrador');
select pg_temp.falha_esperada($q$select corrigir_batida(auth.uid(), 'saida', now(), 'x')$q$, 'administrador');
select pg_temp.falha_esperada($q$select decidir_justificacao(gen_random_uuid(), true)$q$, 'administrador');
update config set tolerancia_min = 60 where id = 1;
select pg_temp.igual((select tolerancia_min from config), 10, 'config intacta');
select pg_temp.igual((select count(*) from mensagens)::int, 0, 'não lê mensagens');

-- Justificações: só pendente e só própria
select pg_temp.falha_esperada($q$insert into justificacoes (funcionario_id, data, categoria, texto, estado) values (auth.uid(), '2026-11-03', 'doenca', 'x', 'aprovada')$q$, 'row-level security');
select pg_temp.falha_esperada($q$insert into justificacoes (funcionario_id, data, categoria, texto) values ('00000000-0000-0000-0000-000000000002', '2026-11-03', 'doenca', 'x')$q$, 'row-level security');
insert into justificacoes (funcionario_id, data, categoria, texto) values (auth.uid(), '2026-11-03', 'doenca', 'Febre');
select pg_temp.falha_esperada($q$update justificacoes set estado = 'aprovada'$q$, 'row-level security');
select pg_temp.igual((select estado from justificacoes), 'pendente', 'não se auto-aprova');
reset role;

-- ── Ana fora do raio e sem localização = suspeita
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
select aceitar_aviso_rgpd();
select pg_temp.igual((select suspeita from bater_ponto(38.80, -9.14, 10)), true, 'fora do raio é suspeita');
select pg_temp.igual((select count(*) from batidas)::int, 1, 'Ana só vê as suas');
reset role;
-- Simula que a batida da Ana foi há 2h (como superuser, desligando o trigger só no teste)
alter table batidas disable trigger batidas_imutaveis;
update batidas set ts = ts - interval '2 hours';
alter table batidas enable trigger batidas_imutaveis;
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
select pg_temp.igual((select tipo from bater_ponto(null, null, null)), 'saida', 'segunda é saída');
select pg_temp.igual((select motivo_suspeita from batidas order by ts desc limit 1), 'Sem localização', 'sem gps');
reset role;

-- ── Admin: vê tudo, corrige com rasto
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.igual((select count(*) from funcionarios)::int, 3, 'admin vê todos');
select pg_temp.igual((select count(*) from batidas)::int, 3, 'admin vê todas as batidas');
select pg_temp.falha_esperada($q$select corrigir_batida('00000000-0000-0000-0000-000000000001', 'saida', now() - interval '1 hour', '')$q$, 'correcao_tem_motivo');
select pg_temp.falha_esperada($q$select corrigir_batida('00000000-0000-0000-0000-000000000001', 'saida', now() + interval '1 hour', 'x')$q$, 'futuro');
select corrigir_batida('00000000-0000-0000-0000-000000000002', 'saida', now() - interval '30 minutes', 'Saiu às 16h30, esqueceu',
  (select id from batidas where funcionario_id = '00000000-0000-0000-0000-000000000002' and tipo = 'saida'));
select pg_temp.igual((select count(*) from batidas where funcionario_id = '00000000-0000-0000-0000-000000000002')::int, 3, 'original continua guardada');
select pg_temp.igual((select count(*) from batidas_efetivas where funcionario_id = '00000000-0000-0000-0000-000000000002')::int, 2, 'anulada não conta');
-- Admin também não apaga
select pg_temp.falha_esperada($q$delete from batidas$q$, 'permission denied');
select decidir_justificacao((select id from justificacoes), true, 'ok');
select pg_temp.igual((select estado from justificacoes), 'aprovada', 'admin aprova');
select atualizar_feriado_municipal(6, 13, 'Santo António');
select pg_temp.igual((select nome from feriados where data = '2026-06-13'), 'Santo António', 'feriado municipal');
reset role;

-- ── Nem o superuser/service_role apaga batidas (trigger)
select pg_temp.falha_esperada($q$delete from batidas$q$, 'não podem ser alterados');
select pg_temp.falha_esperada($q$update anulacoes set motivo = 'x'$q$, 'não podem ser alterados');

-- ── Fecho aprovado é intocável
insert into fechamentos (funcionario_id, mes, dados, valor_final) values ('00000000-0000-0000-0000-000000000001', '2026-11-01', '{}', 100);
update fechamentos set valor_final = 120;
update fechamentos set estado = 'aprovado';
select pg_temp.falha_esperada($q$update fechamentos set valor_final = 999$q$, 'não pode ser alterado');
select pg_temp.falha_esperada($q$delete from fechamentos$q$, 'não pode ser apagado');
update fechamentos set estado = 'enviado', enviado_em = now();
-- Trabalhador vê o seu fecho aprovado, não o dos outros
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select pg_temp.igual((select count(*) from fechamentos)::int, 1, 'joão vê o seu fecho');
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
select pg_temp.igual((select count(*) from fechamentos)::int, 0, 'ana não vê o do joão');
reset role;

\echo 'TODOS OS TESTES SQL PASSARAM'
