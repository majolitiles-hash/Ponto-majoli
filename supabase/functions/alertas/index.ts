// Chamada pelo pg_cron a cada 15 min em dias úteis. Envia no máximo um alerta de cada tipo
// por trabalhador por dia (garantido pela restrição única em `mensagens`).
import { chamadaAgendada, clienteServico, configWhatsApp, ErroHttp, json, servir } from "../_shared/http.ts";
import { lisboa, fmtData } from "../_shared/calculo.ts";
import { enviar, payloadModelo, type TipoMensagem } from "../_shared/whatsapp.ts";

const minutos = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

servir(async (req) => {
  if (!chamadaAgendada(req)) throw new ErroHttp(401, "Não autorizado.");
  const sb = clienteServico();
  const agora = lisboa(new Date());
  if (agora.diaSemana === 0 || agora.diaSemana === 6) return json({ ok: true, motivo: "fim de semana" });

  const { data: feriado } = await sb.from("feriados").select("nome").eq("data", agora.data).maybeSingle();
  if (feriado) return json({ ok: true, motivo: `feriado: ${feriado.nome}` });

  const { data: cfg } = await sb.from("config").select("*").eq("id", 1).single();
  const deEntrada = agora.minutos >= minutos(String(cfg.alerta_entrada).slice(0, 5));
  const deSaida = agora.minutos >= minutos(String(cfg.alerta_saida).slice(0, 5));
  if (!deEntrada && !deSaida) return json({ ok: true, motivo: "ainda cedo" });

  const [{ data: funcs }, { data: ausentes }, { data: justificados }, { data: batidas }] = await Promise.all([
    sb.from("funcionarios").select("id, nome, telefone").eq("ativo", true).eq("is_admin", false).not("telefone", "is", null),
    sb.from("ausencias").select("funcionario_id").lte("inicio", agora.data).gte("fim", agora.data),
    sb.from("justificacoes").select("funcionario_id").eq("data", agora.data),
    sb.from("batidas_efetivas").select("funcionario_id, tipo, ts").eq("data", agora.data).order("ts"),
  ]);
  const dispensados = new Set([...(ausentes ?? []), ...(justificados ?? [])].map((a) => a.funcionario_id));
  const ultima = new Map<string, { tipo: string; ts: string }>();
  for (const b of batidas ?? []) ultima.set(b.funcionario_id, b);

  const wa = configWhatsApp(cfg.whatsapp_modo);
  const enviados: string[] = [];
  for (const f of funcs ?? []) {
    if (dispensados.has(f.id)) continue;
    const u = ultima.get(f.id);
    const primeiroNome = String(f.nome).split(" ")[0];
    let tipo: TipoMensagem | null = null;
    let vars: string[] = [];
    if (!u && deEntrada) {
      tipo = "alerta_entrada";
      vars = [primeiroNome, fmtData(agora.data)];
    } else if (u?.tipo === "entrada" && deSaida) {
      tipo = "alerta_saida";
      vars = [primeiroNome, lisboa(u.ts).hora];
    }
    if (!tipo) continue;

    const payload = payloadModelo(f.telefone, tipo, vars, wa.idioma);
    const { data: reservado } = await sb.from("mensagens")
      .upsert({ funcionario_id: f.id, tipo, referencia: agora.data, payload },
        { onConflict: "funcionario_id,tipo,referencia", ignoreDuplicates: true })
      .select("id");
    if (!reservado?.length) continue; // já enviado hoje

    const r = await enviar(wa, payload);
    await sb.from("mensagens").update({ estado: r.estado, resposta: r.resposta }).eq("id", reservado[0].id);
    enviados.push(`${f.nome}: ${tipo} (${r.estado})`);
  }
  return json({ ok: true, hora: agora.hora, enviados });
});
