// Teste de ponta a ponta contra um Supabase local (`supabase start` + `supabase functions serve`).
// Uso: SUPABASE_URL=... ANON_KEY=... SERVICE_KEY=... CRON_SECRET=... node tests/e2e/fluxo.mjs
import { createClient } from "@supabase/supabase-js";
import assert from "node:assert/strict";

const { SUPABASE_URL: URL, ANON_KEY, SERVICE_KEY, CRON_SECRET } = process.env;
const svc = createClient(URL, SERVICE_KEY, { auth: { persistSession: false } });
const novo = () => createClient(URL, ANON_KEY, { auth: { persistSession: false } });
const passo = (s) => console.log(`✓ ${s}`);

async function funcao(cliente, nome, body, headers = {}) {
  const { data, error } = await cliente.functions.invoke(nome, { body, headers });
  if (error) {
    const j = await error.context.json().catch(() => ({}));
    return { erro: j.erro ?? error.message };
  }
  return data;
}

// 1. Primeiro admin (como no README)
const sufixo = Date.now().toString(36);
const adminUser = `admin${sufixo}`;
const { data: au, error: e1 } = await svc.auth.admin.createUser({ email: `${adminUser}@ponto-majoli.local`, password: "senha-admin-123", email_confirm: true });
assert.ifError(e1);
assert.ifError((await svc.from("funcionarios").insert({ id: au.user.id, nome: "Matheus", username: adminUser, is_admin: true })).error);
const admin = novo();
assert.ifError((await admin.auth.signInWithPassword({ email: `${adminUser}@ponto-majoli.local`, password: "senha-admin-123" })).error);
passo("admin entra com utilizador e senha");

// 2. Admin cria trabalhador pela Edge Function
const joaoUser = `joao${sufixo}`;
const criado = await funcao(admin, "admin-funcionarios", { acao: "criar", nome: "João Silva", username: joaoUser, senha: "senha-joao-1", telefone: "912 345 678", diaria: 100 });
assert.ok(criado.ok, JSON.stringify(criado));
const { data: jf } = await svc.from("funcionarios").select("*").eq("id", criado.id).single();
assert.equal(jf.telefone, "+351912345678");
passo("admin cria trabalhador (telefone normalizado para +351)");

// 3. Trabalhador: não consegue criar contas nem ver os outros
const joao = novo();
assert.ifError((await joao.auth.signInWithPassword({ email: `${joaoUser}@ponto-majoli.local`, password: "senha-joao-1" })).error);
assert.match((await funcao(joao, "admin-funcionarios", { acao: "criar", nome: "x", username: "hacker", senha: "12345678" })).erro, /administrador/);
assert.equal((await joao.from("funcionarios").select("*")).data.length, 1);
passo("trabalhador não cria contas nem vê colegas");

// 4. Anónimo (só com a chave pública) não vê nada
const anon = novo();
const { data: anonData, error: anonErr } = await anon.from("funcionarios").select("*");
assert.ok(anonErr || anonData.length === 0);
assert.ok((await anon.rpc("bater_ponto", {})).error);
passo("chave pública sozinha não lê nem escreve nada");

// 5. Batida com localização
assert.ifError((await admin.from("obras").insert({ nome: "Obra Teste", lat: 38.75, lng: -9.14, raio_m: 300 })).error);
assert.match((await joao.rpc("bater_ponto", { p_lat: 38.75, p_lng: -9.14, p_precisao: 10 })).error.message, /aviso/);
assert.ifError((await joao.rpc("aceitar_aviso_rgpd")).error);
const { data: b1, error: eb } = await joao.rpc("bater_ponto", { p_lat: 38.7502, p_lng: -9.1401, p_precisao: 12 });
assert.ifError(eb);
assert.equal(b1.tipo, "entrada");
assert.equal(b1.suspeita, false);
passo("trabalhador bate entrada dentro do raio");

// 6. Mês anterior com registos (inseridos como correções do admin) → fecho
const agora = new Date();
const anoAnt = agora.getUTCMonth() === 0 ? agora.getUTCFullYear() - 1 : agora.getUTCFullYear();
const mesAnt = agora.getUTCMonth() === 0 ? 12 : agora.getUTCMonth();
const mesIso = `${anoAnt}-${String(mesAnt).padStart(2, "0")}`;
const diasUteis = [];
for (let d = 1; d <= 28; d++) {
  const dt = new Date(Date.UTC(anoAnt, mesAnt - 1, d));
  if (dt.getUTCDay() !== 0 && dt.getUTCDay() !== 6) diasUteis.push(dt.toISOString().slice(0, 10));
}
const [d1, d2, d3] = diasUteis;
for (const [dia, hE, hS] of [[d1, "07:00", "16:00"], [d2, "07:00", "17:30"]]) {
  for (const [tipo, h] of [["entrada", hE], ["saida", hS]]) {
    // horas em UTC; para o teste basta serem consistentes
    assert.ifError((await admin.rpc("corrigir_batida", { p_funcionario: criado.id, p_tipo: tipo, p_ts: `${dia}T${h}:00Z`, p_motivo: "carga de teste" })).error);
  }
}
// d3: só entrada → bloqueia o fecho
assert.ifError((await admin.rpc("corrigir_batida", { p_funcionario: criado.id, p_tipo: "entrada", p_ts: `${d3}T08:00:00Z`, p_motivo: "carga de teste" })).error);

// Agendamento sem segredo é recusado; com segredo gera
assert.match((await funcao(anon, "fechamento", { acao: "gerar", mes: mesIso })).erro ?? "", /sessão|Sessão/);
const gerado = await funcao(anon, "fechamento", { acao: "gerar", mes: mesIso }, { "x-cron-secret": CRON_SECRET });
assert.ok(gerado.ok, JSON.stringify(gerado));
const meu = gerado.resultados.find((r) => r.nome === "João Silva");
assert.ok(meu.bloqueios.some((b) => /saída/.test(b)));
passo(`pg_cron gera rascunho de ${mesIso}; dia sem saída fica como bloqueio`);

// Aprovar com bloqueio é recusado
const { data: fe1 } = await admin.from("fechamentos").select("*").eq("id", meu.id).single();
let ap = await funcao(admin, "fechamento", { acao: "aprovar", itens: [{ id: fe1.id, valor_visto: Number(fe1.valor_final) }] });
assert.match(ap.resultados[0].erro, /saída/);
passo("aprovação recusada enquanto houver dia sem saída");

// Corrige, ajusta e aprova
const { data: aberta } = await admin.from("batidas_efetivas").select("id").eq("funcionario_id", criado.id).eq("data", d3).single();
assert.ifError((await admin.rpc("anular_batida", { p_batida: aberta.id, p_motivo: "não trabalhou, entrada por engano" })).error);
assert.ifError((await admin.from("extras_aprovadas").upsert({ funcionario_id: criado.id, data: d2, minutos: 30 })).error);
await funcao(admin, "fechamento", { acao: "gerar", mes: mesIso });
const aj = await funcao(admin, "fechamento", { acao: "ajustar", id: fe1.id, ajuste_valor: -20, nota: "Adiantamento" });
assert.ok(aj.ok, JSON.stringify(aj));
const { data: fe2 } = await admin.from("fechamentos").select("*").eq("id", fe1.id).single();
// 2 dias × 100 + 30 min × 12,50 − 20 = 186,25
assert.equal(Number(fe2.valor_final), 186.25);
// Valor visto desatualizado é recusado
ap = await funcao(admin, "fechamento", { acao: "aprovar", itens: [{ id: fe2.id, valor_visto: 999 }] });
assert.match(ap.resultados[0].erro, /mudaram/);
ap = await funcao(admin, "fechamento", { acao: "aprovar", itens: [{ id: fe2.id, valor_visto: 186.25 }] });
assert.equal(ap.resultados[0].estado, "enviado", JSON.stringify(ap));
assert.equal(ap.resultados[0].whatsapp, "simulada");
passo("fecho ajustado (186,25 €), aprovado e enviado (WhatsApp simulado)");

// Depois de aprovado: imutável, trabalhador vê o seu e consegue o registo da mensagem
assert.match((await funcao(admin, "fechamento", { acao: "ajustar", id: fe2.id, ajuste_valor: 0 })).erro, /rascunho/);
assert.equal((await joao.from("fechamentos").select("*")).data.length, 1);
const { data: msg } = await svc.from("mensagens").select("*").eq("funcionario_id", criado.id).eq("tipo", "fechamento").single();
assert.equal(msg.estado, "simulada");
assert.equal(msg.payload.to, "351912345678");
const { data: pdf } = await svc.storage.from("fechamentos").download(fe2.pdf_path);
assert.equal(new TextDecoder().decode((await pdf.arrayBuffer()).slice(0, 5)), "%PDF-");
passo("fecho aprovado é imutável; PDF guardado; mensagem registada");

// 7. Alertas: só com segredo
assert.ok((await funcao(anon, "alertas", {})).erro);
const al = await funcao(anon, "alertas", {}, { "x-cron-secret": CRON_SECRET });
assert.ok(al.ok, JSON.stringify(al));
passo(`alertas correm com o segredo (${al.motivo ?? `${al.enviados.length} enviados`})`);

// 8. Desativar trabalhador bloqueia o login
assert.ok((await funcao(admin, "admin-funcionarios", { acao: "atualizar", id: criado.id, ativo: false })).ok);
assert.ok((await novo().auth.signInWithPassword({ email: `${joaoUser}@ponto-majoli.local`, password: "senha-joao-1" })).error);
passo("trabalhador desativado deixa de entrar");

console.log("\nFLUXO COMPLETO OK");
