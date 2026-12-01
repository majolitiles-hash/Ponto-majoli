// WhatsApp Cloud API (oficial, Meta). Os nomes dos modelos têm de existir e estar aprovados
// no WhatsApp Manager com exatamente estas variáveis (ver README, "Modelos de mensagem").

export const MODELOS = {
  alerta_entrada: "ponto_alerta_entrada", // {{1}} nome, {{2}} data
  alerta_saida: "ponto_alerta_saida", // {{1}} nome, {{2}} hora de entrada
  fechamento: "ponto_fechamento", // cabeçalho: documento; {{1}} nome, {{2}} mês, {{3}} dias, {{4}} total
} as const;

export type TipoMensagem = keyof typeof MODELOS;

export interface ConfigWhatsApp {
  modo: "simulado" | "real";
  token?: string;
  phoneNumberId?: string;
  idioma?: string; // código do idioma dos modelos (pt_PT)
  versaoApi?: string;
}

export const numeroParaApi = (e164: string) => e164.replace(/[^0-9]/g, "");

export function payloadModelo(
  telefone: string,
  tipo: TipoMensagem,
  variaveis: string[],
  idioma = "pt_PT",
  documento?: { link: string; nomeFicheiro: string },
) {
  const components: unknown[] = [];
  if (documento) {
    components.push({
      type: "header",
      parameters: [{ type: "document", document: { link: documento.link, filename: documento.nomeFicheiro } }],
    });
  }
  components.push({ type: "body", parameters: variaveis.map((text) => ({ type: "text", text })) });
  return {
    messaging_product: "whatsapp",
    to: numeroParaApi(telefone),
    type: "template",
    template: { name: MODELOS[tipo], language: { code: idioma }, components },
  };
}

export interface ResultadoEnvio { ok: boolean; estado: "enviada" | "simulada" | "erro"; resposta: unknown }

export async function enviar(cfg: ConfigWhatsApp, payload: ReturnType<typeof payloadModelo>): Promise<ResultadoEnvio> {
  if (cfg.modo !== "real") return { ok: true, estado: "simulada", resposta: { simulado: true } };
  if (!cfg.token || !cfg.phoneNumberId) {
    return { ok: false, estado: "erro", resposta: { erro: "WHATSAPP_TOKEN ou WHATSAPP_PHONE_NUMBER_ID em falta" } };
  }
  const url = `https://graph.facebook.com/${cfg.versaoApi ?? "v21.0"}/${cfg.phoneNumberId}/messages`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const corpo = await res.json().catch(() => ({}));
    return { ok: res.ok, estado: res.ok ? "enviada" : "erro", resposta: corpo };
  } catch (err) {
    return { ok: false, estado: "erro", resposta: { erro: String(err) } };
  }
}
