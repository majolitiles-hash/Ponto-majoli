-- ═══════════════════════════════════════════════════════════════
-- PONTO MAJOLI v2 — schema seguro
-- Regras em docs/SPEC.md. Colar no SQL Editor do Supabase e "Run".
-- ═══════════════════════════════════════════════════════════════

-- ── 0. Legado (v1): renomeia e fecha as tabelas antigas ─────────
do $$
begin
  if to_regclass('public.registros') is not null then
    alter table public.registros rename to legacy_registros;
    drop policy if exists "permitir tudo registros" on public.legacy_registros;
  end if;
  if to_regclass('public.funcionarios') is not null
     and not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'funcionarios'
                       and column_name = 'username') then
    alter table public.funcionarios rename to legacy_funcionarios;
    drop policy if exists "permitir tudo funcionarios" on public.legacy_funcionarios;
  end if;
end $$;
-- Sem políticas + RLS ligado = ninguém (exceto service_role) acede ao legado.

-- ── 1. Definições ──────────────────────────────────────────────
create table public.config (
  id int primary key default 1 check (id = 1),
  hora_inicio time not null default '08:00',
  hora_fim time not null default '17:00',
  almoco_min int not null default 60 check (almoco_min between 0 and 180),
  tolerancia_min int not null default 10 check (tolerancia_min between 0 and 60),
  alerta_entrada time not null default '09:30',
  alerta_saida time not null default '17:30',
  feriado_municipal_mes int check (feriado_municipal_mes between 1 and 12),
  feriado_municipal_dia int check (feriado_municipal_dia between 1 and 31),
  feriado_municipal_nome text,
  multiplicador_extra numeric(4,2) not null default 1.00 check (multiplicador_extra >= 0),
  whatsapp_modo text not null default 'simulado' check (whatsapp_modo in ('simulado', 'real')),
  updated_at timestamptz not null default now()
);
insert into public.config default values;

-- ── 2. Funcionários (1:1 com auth.users) ───────────────────────
create table public.funcionarios (
  id uuid primary key references auth.users (id) on delete restrict,
  nome text not null check (length(trim(nome)) > 0),
  username text not null unique check (username ~ '^[a-z0-9._-]{3,32}$'),
  funcao text not null default 'Ladrilhador',
  telefone text check (telefone ~ '^\+[1-9][0-9]{7,14}$'),
  diaria numeric(10,2) check (diaria >= 0),
  is_admin boolean not null default false,
  ativo boolean not null default true,
  aviso_rgpd_aceite_em timestamptz,
  -- Dias anteriores não contam como falta (admissão a meio do mês).
  inicio_atividade date not null default ((now() at time zone 'Europe/Lisbon')::date),
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from funcionarios where id = auth.uid() and ativo), false)
$$;

-- ── 3. Obras ───────────────────────────────────────────────────
create table public.obras (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  raio_m int not null default 300 check (raio_m between 20 and 50000),
  ativa boolean not null default true,
  created_at timestamptz not null default now()
);

-- ── 4. Batidas (só inserção) e anulações ──────────────────────
create table public.batidas (
  id uuid primary key default gen_random_uuid(),
  funcionario_id uuid not null references public.funcionarios (id) on delete restrict,
  tipo text not null check (tipo in ('entrada', 'saida')),
  ts timestamptz not null default now(),
  data date generated always as ((ts at time zone 'Europe/Lisbon')::date) stored,
  lat double precision,
  lng double precision,
  precisao_m double precision,
  obra_id uuid references public.obras (id),
  distancia_m double precision,
  suspeita boolean not null default false,
  motivo_suspeita text,
  origem text not null default 'app' check (origem in ('app', 'admin', 'migracao')),
  motivo text,
  criado_por uuid,
  criado_em timestamptz not null default now(),
  constraint correcao_tem_motivo check (origem = 'app' or length(trim(coalesce(motivo, ''))) > 0)
);
create index batidas_func_data on public.batidas (funcionario_id, data);

create table public.anulacoes (
  batida_id uuid primary key references public.batidas (id) on delete restrict,
  motivo text not null check (length(trim(motivo)) > 0),
  anulado_por uuid not null,
  anulado_em timestamptz not null default now()
);

create or replace function public.bloquear_alteracao() returns trigger
language plpgsql as $$
begin
  raise exception 'Registos de ponto não podem ser alterados nem apagados (use anulação/correção).';
end $$;

create trigger batidas_imutaveis before update or delete on public.batidas
  for each row execute function public.bloquear_alteracao();
create trigger anulacoes_imutaveis before update or delete on public.anulacoes
  for each row execute function public.bloquear_alteracao();

create view public.batidas_efetivas with (security_invoker = true) as
  select b.* from public.batidas b
  where not exists (select 1 from public.anulacoes a where a.batida_id = b.id);

-- ── 5. Ausências, justificações, extras, feriados ─────────────
create table public.ausencias (
  id uuid primary key default gen_random_uuid(),
  funcionario_id uuid not null references public.funcionarios (id) on delete restrict,
  inicio date not null,
  fim date not null,
  tipo text not null check (tipo in ('ferias', 'baixa', 'outra')),
  notas text,
  criado_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (fim >= inicio)
);

create table public.justificacoes (
  id uuid primary key default gen_random_uuid(),
  funcionario_id uuid not null references public.funcionarios (id) on delete restrict,
  data date not null,
  categoria text not null check (categoria in (
    'doenca', 'acidente', 'assistencia_familiar', 'falecimento_familiar',
    'casamento', 'provas_escolares', 'obrigacao_legal', 'outro')),
  texto text not null check (length(trim(texto)) > 0),
  anexo_path text,
  estado text not null default 'pendente' check (estado in ('pendente', 'aprovada', 'rejeitada')),
  decidido_por uuid,
  decidido_em timestamptz,
  nota_decisao text,
  created_at timestamptz not null default now(),
  unique (funcionario_id, data)
);

create table public.extras_aprovadas (
  funcionario_id uuid not null references public.funcionarios (id) on delete restrict,
  data date not null,
  minutos int not null check (minutos between 0 and 960),
  aprovado_por uuid default auth.uid(),
  aprovado_em timestamptz not null default now(),
  primary key (funcionario_id, data)
);

create table public.feriados (
  data date primary key,
  nome text not null,
  tipo text not null check (tipo in ('nacional', 'municipal'))
);

create or replace function public.pascoa(ano int) returns date
language plpgsql immutable as $$
declare a int; b int; c int; d int; e int; f int; g int; h int; i int; k int; l int; m int; mes int; dia int;
begin
  a := ano % 19; b := ano / 100; c := ano % 100; d := b / 4; e := b % 4;
  f := (b + 8) / 25; g := (b - f + 1) / 3; h := (19 * a + b - d - g + 15) % 30;
  i := c / 4; k := c % 4; l := (32 + 2 * e + 2 * i - h - k) % 7;
  m := (a + 11 * h + 22 * l) / 451;
  mes := (h + l - 7 * m + 114) / 31; dia := ((h + l - 7 * m + 114) % 31) + 1;
  return make_date(ano, mes, dia);
end $$;

create or replace function public.gerar_feriados(ano int) returns void
language plpgsql security definer set search_path = public as $$
declare p date := pascoa(ano); cfg config;
begin
  insert into feriados (data, nome, tipo) values
    (make_date(ano, 1, 1), 'Ano Novo', 'nacional'),
    (p - 2, 'Sexta-feira Santa', 'nacional'),
    (p, 'Páscoa', 'nacional'),
    (make_date(ano, 4, 25), 'Dia da Liberdade', 'nacional'),
    (make_date(ano, 5, 1), 'Dia do Trabalhador', 'nacional'),
    (p + 60, 'Corpo de Deus', 'nacional'),
    (make_date(ano, 6, 10), 'Dia de Portugal', 'nacional'),
    (make_date(ano, 8, 15), 'Assunção de Nossa Senhora', 'nacional'),
    (make_date(ano, 10, 5), 'Implantação da República', 'nacional'),
    (make_date(ano, 11, 1), 'Dia de Todos os Santos', 'nacional'),
    (make_date(ano, 12, 1), 'Restauração da Independência', 'nacional'),
    (make_date(ano, 12, 8), 'Imaculada Conceição', 'nacional'),
    (make_date(ano, 12, 25), 'Natal', 'nacional')
  on conflict (data) do nothing;

  select * into cfg from config where id = 1;
  delete from feriados where tipo = 'municipal' and extract(year from data) = ano;
  if cfg.feriado_municipal_mes is not null and cfg.feriado_municipal_dia is not null then
    insert into feriados (data, nome, tipo)
    values (make_date(ano, cfg.feriado_municipal_mes, cfg.feriado_municipal_dia),
            coalesce(cfg.feriado_municipal_nome, 'Feriado municipal'), 'municipal')
    on conflict (data) do nothing;
  end if;
end $$;

select public.gerar_feriados(y) from generate_series(2025, 2035) as y;

-- ── 6. Fechos e mensagens ──────────────────────────────────────
create table public.fechamentos (
  id uuid primary key default gen_random_uuid(),
  funcionario_id uuid not null references public.funcionarios (id) on delete restrict,
  mes date not null check (extract(day from mes) = 1),
  dados jsonb not null,
  ajuste_valor numeric(10,2) not null default 0,
  nota_ajuste text,
  valor_final numeric(10,2) not null,
  pdf_path text,
  estado text not null default 'rascunho'
    check (estado in ('rascunho', 'aprovado', 'enviado', 'erro_envio')),
  gerado_em timestamptz not null default now(),
  aprovado_por uuid,
  aprovado_em timestamptz,
  enviado_em timestamptz,
  erro text,
  unique (funcionario_id, mes)
);

create or replace function public.proteger_fecho_aprovado() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.estado <> 'rascunho' then
      raise exception 'Fecho já aprovado não pode ser apagado.';
    end if;
    return old;
  end if;
  if old.estado <> 'rascunho' and (
       new.dados is distinct from old.dados or new.valor_final is distinct from old.valor_final
    or new.ajuste_valor is distinct from old.ajuste_valor or new.pdf_path is distinct from old.pdf_path
    or new.estado = 'rascunho') then
    raise exception 'Fecho já aprovado não pode ser alterado.';
  end if;
  return new;
end $$;
create trigger fecho_protegido before update or delete on public.fechamentos
  for each row execute function public.proteger_fecho_aprovado();

create table public.mensagens (
  id uuid primary key default gen_random_uuid(),
  funcionario_id uuid references public.funcionarios (id) on delete restrict,
  tipo text not null check (tipo in ('alerta_entrada', 'alerta_saida', 'fechamento')),
  referencia text not null,
  estado text not null default 'pendente' check (estado in ('pendente', 'enviada', 'simulada', 'erro')),
  payload jsonb,
  resposta jsonb,
  criado_em timestamptz not null default now(),
  unique (funcionario_id, tipo, referencia)
);

-- ── 7. RLS ─────────────────────────────────────────────────────
alter table public.config enable row level security;
alter table public.funcionarios enable row level security;
alter table public.obras enable row level security;
alter table public.batidas enable row level security;
alter table public.anulacoes enable row level security;
alter table public.ausencias enable row level security;
alter table public.justificacoes enable row level security;
alter table public.extras_aprovadas enable row level security;
alter table public.feriados enable row level security;
alter table public.fechamentos enable row level security;
alter table public.mensagens enable row level security;
do $$ begin
  if to_regclass('public.legacy_funcionarios') is not null then
    execute 'alter table public.legacy_funcionarios enable row level security';
  end if;
  if to_regclass('public.legacy_registros') is not null then
    execute 'alter table public.legacy_registros enable row level security';
  end if;
end $$;

-- Nada para anónimos.
revoke all on all tables in schema public from anon;
-- Escritas diretas fechadas; só o que as políticas abaixo permitem.
revoke insert, update, delete on public.batidas, public.anulacoes, public.funcionarios,
  public.fechamentos, public.mensagens, public.feriados from authenticated;

create policy config_ler on public.config for select to authenticated using (true);
create policy config_admin on public.config for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy func_ler on public.funcionarios for select to authenticated
  using (id = auth.uid() or public.is_admin());

create policy obras_admin on public.obras for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy batidas_ler on public.batidas for select to authenticated
  using (funcionario_id = auth.uid() or public.is_admin());
create policy anulacoes_ler on public.anulacoes for select to authenticated
  using (public.is_admin() or exists (
    select 1 from public.batidas b where b.id = batida_id and b.funcionario_id = auth.uid()));

create policy ausencias_ler on public.ausencias for select to authenticated
  using (funcionario_id = auth.uid() or public.is_admin());
create policy ausencias_admin on public.ausencias for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy just_ler on public.justificacoes for select to authenticated
  using (funcionario_id = auth.uid() or public.is_admin());
create policy just_criar on public.justificacoes for insert to authenticated
  with check (funcionario_id = auth.uid() and estado = 'pendente'
              and decidido_por is null and decidido_em is null);
create policy just_editar_pendente on public.justificacoes for update to authenticated
  using (funcionario_id = auth.uid() and estado = 'pendente')
  with check (funcionario_id = auth.uid() and estado = 'pendente' and decidido_por is null);
create policy just_admin on public.justificacoes for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy extras_ler on public.extras_aprovadas for select to authenticated
  using (funcionario_id = auth.uid() or public.is_admin());
create policy extras_admin on public.extras_aprovadas for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy feriados_ler on public.feriados for select to authenticated using (true);

create policy fechos_ler on public.fechamentos for select to authenticated
  using (public.is_admin() or (funcionario_id = auth.uid() and estado in ('aprovado', 'enviado')));

create policy mensagens_ler on public.mensagens for select to authenticated
  using (public.is_admin());

-- ── 8. RPCs ────────────────────────────────────────────────────
create or replace function public.distancia_m(lat1 float8, lng1 float8, lat2 float8, lng2 float8)
returns float8 language sql immutable as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;

create or replace function public.aceitar_aviso_rgpd() returns void
language sql security definer set search_path = public as $$
  update funcionarios set aviso_rgpd_aceite_em = now()
  where id = auth.uid() and aviso_rgpd_aceite_em is null;
$$;

create or replace function public.bater_ponto(p_lat float8 default null, p_lng float8 default null,
                                              p_precisao float8 default null)
returns public.batidas
language plpgsql security definer set search_path = public as $$
declare
  f funcionarios;
  ultima batidas;
  v_tipo text;
  v_obra obras;
  v_dist float8;
  v_susp boolean := false;
  v_motivo text;
  res batidas;
begin
  select * into f from funcionarios where id = auth.uid() and ativo;
  if f.id is null then raise exception 'Utilizador sem acesso.'; end if;
  if f.aviso_rgpd_aceite_em is null then raise exception 'Aceite o aviso de privacidade antes de bater o ponto.'; end if;

  -- serializa batidas do mesmo trabalhador (evita duplo toque concorrente)
  perform pg_advisory_xact_lock(hashtext(f.id::text));

  select b.* into ultima from batidas_efetivas b
  where b.funcionario_id = f.id order by b.ts desc limit 1;

  if ultima.id is not null and ultima.ts > now() - interval '1 minute' then
    raise exception 'Já registou uma batida há menos de 1 minuto.';
  end if;

  if ultima.id is not null and ultima.tipo = 'entrada'
     and ultima.data = (now() at time zone 'Europe/Lisbon')::date then
    v_tipo := 'saida';
  else
    v_tipo := 'entrada';
  end if;

  if p_lat is null or p_lng is null then
    v_susp := true; v_motivo := 'Sem localização';
  else
    select o.* into v_obra
    from obras o where o.ativa order by distancia_m(p_lat, p_lng, o.lat, o.lng) limit 1;
    if v_obra.id is null then
      v_susp := true; v_motivo := 'Nenhuma obra ativa registada';
    else
      v_dist := distancia_m(p_lat, p_lng, v_obra.lat, v_obra.lng);
      if v_dist > v_obra.raio_m then
        v_susp := true;
        v_motivo := format('Fora do raio: %s m de %s (raio %s m)', round(v_dist::numeric), v_obra.nome, v_obra.raio_m);
      elsif p_precisao is not null and p_precisao > greatest(v_obra.raio_m, 200) then
        v_susp := true;
        v_motivo := format('Localização imprecisa (±%s m)', round(p_precisao::numeric));
      end if;
    end if;
  end if;

  insert into batidas (funcionario_id, tipo, lat, lng, precisao_m, obra_id, distancia_m,
                       suspeita, motivo_suspeita, origem, criado_por)
  values (f.id, v_tipo, p_lat, p_lng, p_precisao, v_obra.id, v_dist, v_susp, v_motivo, 'app', f.id)
  returning * into res;
  return res;
end $$;

create or replace function public.anular_batida(p_batida uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Só o administrador pode anular batidas.'; end if;
  insert into anulacoes (batida_id, motivo, anulado_por) values (p_batida, p_motivo, auth.uid());
end $$;

create or replace function public.corrigir_batida(p_funcionario uuid, p_tipo text, p_ts timestamptz,
                                                  p_motivo text, p_substitui uuid default null)
returns public.batidas
language plpgsql security definer set search_path = public as $$
declare res batidas;
begin
  if not is_admin() then raise exception 'Só o administrador pode corrigir batidas.'; end if;
  if p_ts > now() then raise exception 'Não é possível registar batidas no futuro.'; end if;
  if p_substitui is not null then
    insert into anulacoes (batida_id, motivo, anulado_por) values (p_substitui, p_motivo, auth.uid());
  end if;
  insert into batidas (funcionario_id, tipo, ts, origem, motivo, criado_por)
  values (p_funcionario, p_tipo, p_ts, 'admin', p_motivo, auth.uid())
  returning * into res;
  return res;
end $$;

create or replace function public.decidir_justificacao(p_id uuid, p_aprovar boolean, p_nota text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Só o administrador pode decidir justificações.'; end if;
  update justificacoes
     set estado = case when p_aprovar then 'aprovada' else 'rejeitada' end,
         decidido_por = auth.uid(), decidido_em = now(), nota_decisao = p_nota
   where id = p_id;
end $$;

create or replace function public.atualizar_feriado_municipal(p_mes int, p_dia int, p_nome text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Só o administrador.'; end if;
  update config set feriado_municipal_mes = p_mes, feriado_municipal_dia = p_dia,
                    feriado_municipal_nome = p_nome, updated_at = now() where id = 1;
  perform gerar_feriados(y) from generate_series(2025, 2035) as y;
end $$;

-- Migração de registos da v1: liga um funcionário antigo a uma conta nova.
create or replace function public.migrar_legado(p_legacy_id uuid, p_novo_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0;
begin
  if not is_admin() then raise exception 'Só o administrador.'; end if;
  if to_regclass('public.legacy_registros') is null then return 0; end if;
  execute $q$
    with r as (select * from legacy_registros where funcionario_id = $1),
    ins as (
      insert into batidas (funcionario_id, tipo, ts, origem, motivo, criado_por)
      select $2, 'entrada', (r.data + r.entrada) at time zone 'Europe/Lisbon', 'migracao', 'Importado da v1', $3
        from r where r.entrada is not null
      union all
      select $2, 'saida', (r.data + r.saida) at time zone 'Europe/Lisbon', 'migracao', 'Importado da v1', $3
        from r where r.saida is not null
      returning 1)
    select count(*) from ins $q$ into n using p_legacy_id, p_novo_id, auth.uid();
  return n;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.is_admin(), public.aceitar_aviso_rgpd(), public.bater_ponto(float8, float8, float8),
  public.anular_batida(uuid, text), public.corrigir_batida(uuid, text, timestamptz, text, uuid),
  public.decidir_justificacao(uuid, boolean, text), public.atualizar_feriado_municipal(int, int, text),
  public.migrar_legado(uuid, uuid), public.distancia_m(float8, float8, float8, float8), public.pascoa(int)
  to authenticated;
grant select on public.batidas_efetivas to authenticated;

-- ── 9. Storage (só no Supabase real) ───────────────────────────
do $$
begin
  if to_regclass('storage.buckets') is null then return; end if;
  insert into storage.buckets (id, name, public) values
    ('fechamentos', 'fechamentos', false), ('justificacoes', 'justificacoes', false)
  on conflict (id) do nothing;

  execute $p$create policy "just anexos enviar" on storage.objects for insert to authenticated
    with check (bucket_id = 'justificacoes' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  execute $p$create policy "just anexos ler" on storage.objects for select to authenticated
    using (bucket_id = 'justificacoes' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()))$p$;
  execute $p$create policy "fechos ler" on storage.objects for select to authenticated
    using (bucket_id = 'fechamentos' and public.is_admin())$p$;
end $$;
