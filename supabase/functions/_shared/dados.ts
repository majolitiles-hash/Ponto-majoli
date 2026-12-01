// Carrega da base de dados tudo o que o cálculo do mês precisa. Usado no app (com a sessão
// do utilizador, sujeito a RLS) e nas Edge Functions (com service role).
import type { Config, EntradaMes } from "./calculo.ts";

const pad = (n: number) => String(n).padStart(2, "0");

// deno-lint-ignore no-explicit-any
type Cliente = any;

export function configDaBd(row: Record<string, unknown>): Config {
  return {
    horaInicio: String(row.hora_inicio).slice(0, 5),
    horaFim: String(row.hora_fim).slice(0, 5),
    almocoMin: Number(row.almoco_min),
    toleranciaMin: Number(row.tolerancia_min),
    multiplicadorExtra: Number(row.multiplicador_extra),
  };
}

export function limitesDoMes(ano: number, mes: number) {
  const inicio = `${ano}-${pad(mes)}-01`;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return { inicio, fim: `${ano}-${pad(mes)}-${pad(ultimo)}` };
}

// deno-lint-ignore no-explicit-any
const ok = (r: { data: any; error: { message: string } | null }): any => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

export async function carregarEntradaMes(
  sb: Cliente, funcionario: { id: string; diaria: number | null; inicio_atividade?: string | null }, ano: number, mes: number, hoje: string,
): Promise<EntradaMes> {
  const { inicio, fim } = limitesDoMes(ano, mes);
  const [cfg, feriados, batidas, ausencias, justificacoes, extras] = await Promise.all([
    sb.from("config").select("*").eq("id", 1).single(),
    sb.from("feriados").select("data, nome").gte("data", inicio).lte("data", fim),
    sb.from("batidas_efetivas").select("id, tipo, ts, suspeita, motivo_suspeita, origem")
      .eq("funcionario_id", funcionario.id).gte("data", inicio).lte("data", fim).order("ts"),
    sb.from("ausencias").select("inicio, fim, tipo").eq("funcionario_id", funcionario.id)
      .lte("inicio", fim).gte("fim", inicio),
    sb.from("justificacoes").select("data, categoria, estado").eq("funcionario_id", funcionario.id)
      .gte("data", inicio).lte("data", fim),
    sb.from("extras_aprovadas").select("data, minutos").eq("funcionario_id", funcionario.id)
      .gte("data", inicio).lte("data", fim),
  ]);
  return {
    ano, mes, hoje,
    inicioAtividade: funcionario.inicio_atividade ?? null,
    diaria: funcionario.diaria == null ? null : Number(funcionario.diaria),
    config: configDaBd(ok(cfg)),
    feriados: ok(feriados),
    // deno-lint-ignore no-explicit-any
    batidas: ok(batidas).map((b: any) => ({
      id: b.id, tipo: b.tipo, ts: b.ts, suspeita: b.suspeita, motivoSuspeita: b.motivo_suspeita, origem: b.origem,
    })),
    ausencias: ok(ausencias),
    justificacoes: ok(justificacoes),
    extras: ok(extras),
  };
}
