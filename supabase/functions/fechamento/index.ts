// Fecho mensal: gerar rascunhos (admin ou pg_cron no dia 1), ajustar, aprovar e enviar por WhatsApp.
import { chamadaAgendada, clienteServico, configWhatsApp, ErroHttp, exigirAdmin, json, servir } from "../_shared/http.ts";
import { calcularMes, fmtEuro, lisboa, NOMES_MESES } from "../_shared/calculo.ts";
import { carregarEntradaMes } from "../_shared/dados.ts";
import { gerarPdfFecho } from "../_shared/pdf.ts";
import { enviar, payloadModelo } from "../_shared/whatsapp.ts";

const EMPRESA = Deno.env.get("NOME_EMPRESA") ?? "Majoli Tiles";
// deno-lint-ignore no-explicit-any
type Sb = any;

function parseMes(s: unknown): { ano: number; mes: number; iso: string } {
  let ano: number, mes: number;
  if (typeof s === "string" && /^\d{4}-\d{2}$/.test(s)) {
    [ano, mes] = s.split("-").map(Number);
  } else {
    // por defeito: mês anterior (em Lisboa)
    const [a, m] = lisboa(new Date()).data.split("-").map(Number);
    ano = m === 1 ? a - 1 : a;
    mes = m === 1 ? 12 : m - 1;
  }
  if (mes < 1 || mes > 12) throw new ErroHttp(400, "Mês inválido.");
  return { ano, mes, iso: `${ano}-${String(mes).padStart(2, "0")}-01` };
}

async function gerarUm(sb: Sb, func: { id: string; nome: string; funcao: string; diaria: number | null; inicio_atividade?: string | null },
                       ano: number, mes: number) {
  const iso = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const { data: atual } = await sb.from("fechamentos").select("*")
    .eq("funcionario_id", func.id).eq("mes", iso).maybeSingle();
  if (atual && atual.estado !== "rascunho") return { id: atual.id, ignorado: `já ${atual.estado}` };

  const entrada = await carregarEntradaMes(sb, func, ano, mes, lisboa(new Date()).data);
  const resumo = calcularMes(entrada);
  const ajuste = Number(atual?.ajuste_valor ?? 0);
  const pdf = await gerarPdfFecho({
    empresa: EMPRESA, nome: func.nome, funcao: func.funcao, resumo,
    ajusteValor: ajuste, notaAjuste: atual?.nota_ajuste, geradoEm: new Date(),
  });
  const caminho = `${ano}-${String(mes).padStart(2, "0")}/${func.id}.pdf`;
  const up = await sb.storage.from("fechamentos").upload(caminho, pdf, { contentType: "application/pdf", upsert: true });
  if (up.error) throw new Error(`Upload do PDF: ${up.error.message}`);

  const valorFinal = Math.round((resumo.valor.total + ajuste) * 100) / 100;
  const { data, error } = await sb.from("fechamentos").upsert({
    funcionario_id: func.id, mes: iso, dados: resumo, valor_final: valorFinal,
    pdf_path: caminho, gerado_em: new Date().toISOString(), estado: "rascunho", erro: null,
  }, { onConflict: "funcionario_id,mes" }).select("id").single();
  if (error) throw new Error(error.message);
  return { id: data.id, valor_final: valorFinal, bloqueios: resumo.bloqueios };
}

async function funcionariosDoMes(sb: Sb, ano: number, mes: number) {
  const inicio = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const { data: todos } = await sb.from("funcionarios").select("id, nome, funcao, diaria, ativo, is_admin, inicio_atividade");
  const { data: comBatidas } = await sb.from("batidas_efetivas").select("funcionario_id")
    .gte("data", inicio).lt("data", mes === 12 ? `${ano + 1}-01-01` : `${ano}-${String(mes + 1).padStart(2, "0")}-01`);
  const ativosNoMes = new Set((comBatidas ?? []).map((b: { funcionario_id: string }) => b.funcionario_id));
  // deno-lint-ignore no-explicit-any
  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
  return (todos ?? []).filter((f: any) =>
    !f.is_admin && (ativosNoMes.has(f.id) || (f.ativo && f.inicio_atividade <= ultimoDia)));
}

async function enviarFecho(sb: Sb, fechoId: string) {
  const { data: f } = await sb.from("fechamentos")
    .select("*, funcionarios(nome, telefone)").eq("id", fechoId).single();
  const { data: cfg } = await sb.from("config").select("whatsapp_modo").eq("id", 1).single();
  const [ano, mes] = String(f.mes).split("-").map(Number);
  const mesNome = `${NOMES_MESES[mes - 1]} de ${ano}`;

  if (!f.funcionarios?.telefone) {
    await sb.from("fechamentos").update({ estado: "erro_envio", erro: "Trabalhador sem telefone" }).eq("id", f.id);
    return { id: f.id, estado: "erro_envio", erro: "Trabalhador sem telefone" };
  }
  // A Meta descarrega o documento no momento do envio; 7 dias chega para reenvios.
  const { data: link, error: e1 } = await sb.storage.from("fechamentos").createSignedUrl(f.pdf_path, 7 * 24 * 3600);
  if (e1) throw new Error(e1.message);

  const nomeFicheiro = `Fecho-${ano}-${String(mes).padStart(2, "0")}-${String(f.funcionarios.nome).replace(/\s+/g, "_")}.pdf`;
  const wa = configWhatsApp(cfg.whatsapp_modo);
  const payload = payloadModelo(f.funcionarios.telefone, "fechamento", [
    String(f.funcionarios.nome).split(" ")[0], mesNome, String(f.dados.totais.diasTrabalhados), fmtEuro(Number(f.valor_final)),
  ], wa.idioma, { link: link.signedUrl, nomeFicheiro });

  const r = await enviar(wa, payload);
  await sb.from("mensagens").upsert({
    funcionario_id: f.funcionario_id, tipo: "fechamento", referencia: String(f.mes),
    payload: { ...payload, template: { ...payload.template, components: "[documento omitido]" } },
    estado: r.estado, resposta: r.resposta, criado_em: new Date().toISOString(),
  }, { onConflict: "funcionario_id,tipo,referencia" });

  const novo = r.ok ? "enviado" : "erro_envio";
  await sb.from("fechamentos").update({
    estado: novo, enviado_em: r.ok ? new Date().toISOString() : null,
    erro: r.ok ? (r.estado === "simulada" ? "Envio simulado (WhatsApp em modo simulado)" : null) : JSON.stringify(r.resposta),
  }).eq("id", f.id);
  return { id: f.id, estado: novo, whatsapp: r.estado };
}

servir(async (req) => {
  const sb = clienteServico();
  const body = await req.json().catch(() => ({}));
  let adminId: string | null = null;
  if (chamadaAgendada(req)) {
    if (body.acao !== "gerar") throw new ErroHttp(403, "Agendamento só pode gerar rascunhos.");
  } else {
    adminId = await exigirAdmin(req, sb);
  }

  if (body.acao === "gerar") {
    const { ano, mes } = parseMes(body.mes);
    const funcs = await funcionariosDoMes(sb, ano, mes);
    const resultados = [];
    for (const f of funcs) resultados.push({ nome: f.nome, ...(await gerarUm(sb, f, ano, mes)) });
    return json({ ok: true, mes: `${ano}-${String(mes).padStart(2, "0")}`, resultados });
  }

  if (body.acao === "ajustar") {
    const { data: fe } = await sb.from("fechamentos").select("*, funcionarios(id, nome, funcao, diaria, inicio_atividade)")
      .eq("id", body.id).single();
    if (!fe || fe.estado !== "rascunho") throw new ErroHttp(400, "Só é possível ajustar rascunhos.");
    const ajuste = Number(body.ajuste_valor);
    if (!Number.isFinite(ajuste)) throw new ErroHttp(400, "Ajuste inválido.");
    if (ajuste !== 0 && !String(body.nota ?? "").trim()) throw new ErroHttp(400, "Indique o motivo do ajuste.");
    await sb.from("fechamentos").update({ ajuste_valor: ajuste, nota_ajuste: body.nota || null }).eq("id", fe.id);
    const [ano, mes] = String(fe.mes).split("-").map(Number);
    return json({ ok: true, ...(await gerarUm(sb, fe.funcionarios, ano, mes)) });
  }

  if (body.acao === "aprovar") {
    // itens: [{ id, valor_visto }] — se os dados mudaram desde que o admin viu, não aprova.
    const resultados = [];
    for (const item of body.itens ?? []) {
      const { data: fe } = await sb.from("fechamentos").select("*, funcionarios(id, nome, funcao, diaria, inicio_atividade)")
        .eq("id", item.id).single();
      if (!fe || fe.estado !== "rascunho") { resultados.push({ id: item.id, erro: "Não está em rascunho" }); continue; }
      const [ano, mes] = String(fe.mes).split("-").map(Number);
      const novo = await gerarUm(sb, fe.funcionarios, ano, mes);
      if (novo.bloqueios?.length) {
        resultados.push({ id: fe.id, nome: fe.funcionarios.nome, erro: novo.bloqueios.join("; ") });
        continue;
      }
      if (Number(novo.valor_final) !== Number(item.valor_visto)) {
        resultados.push({ id: fe.id, nome: fe.funcionarios.nome,
          erro: `Os registos mudaram desde a revisão (agora ${fmtEuro(Number(novo.valor_final))}). Reveja e aprove de novo.` });
        continue;
      }
      await sb.from("fechamentos").update({ estado: "aprovado", aprovado_por: adminId, aprovado_em: new Date().toISOString() })
        .eq("id", fe.id);
      resultados.push({ nome: fe.funcionarios.nome, ...(await enviarFecho(sb, fe.id)) });
    }
    return json({ ok: true, resultados });
  }

  if (body.acao === "reenviar") {
    const { data: fe } = await sb.from("fechamentos").select("estado").eq("id", body.id).single();
    if (!fe || !["aprovado", "erro_envio", "enviado"].includes(fe.estado)) throw new ErroHttp(400, "Fecho não aprovado.");
    return json({ ok: true, ...(await enviarFecho(sb, body.id)) });
  }

  throw new ErroHttp(400, "Ação desconhecida.");
});
