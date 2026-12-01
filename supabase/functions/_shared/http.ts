// Utilitários comuns às Edge Functions (só Deno).
import { createClient } from "@supabase/supabase-js";
import type { ConfigWhatsApp } from "./whatsapp.ts";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

export class ErroHttp extends Error {
  constructor(public status: number, msg: string) { super(msg); }
}

export const clienteServico = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

// deno-lint-ignore no-explicit-any
export async function exigirAdmin(req: Request, sb: any): Promise<string> {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) throw new ErroHttp(401, "Sem sessão.");
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data?.user) throw new ErroHttp(401, "Sessão inválida.");
  const { data: f } = await sb.from("funcionarios").select("is_admin, ativo").eq("id", data.user.id).maybeSingle();
  if (!f?.is_admin || !f.ativo) throw new ErroHttp(403, "Só o administrador.");
  return data.user.id as string;
}

/** Chamadas agendadas (pg_cron) autenticam-se com um segredo partilhado. */
export function chamadaAgendada(req: Request): boolean {
  const segredo = Deno.env.get("CRON_SECRET");
  const enviado = req.headers.get("x-cron-secret");
  if (!segredo || !enviado || segredo.length !== enviado.length) return false;
  let dif = 0;
  for (let i = 0; i < segredo.length; i++) dif |= segredo.charCodeAt(i) ^ enviado.charCodeAt(i);
  return dif === 0;
}

export const configWhatsApp = (modo: string): ConfigWhatsApp => ({
  modo: modo === "real" ? "real" : "simulado",
  token: Deno.env.get("WHATSAPP_TOKEN"),
  phoneNumberId: Deno.env.get("WHATSAPP_PHONE_NUMBER_ID"),
  idioma: Deno.env.get("WHATSAPP_IDIOMA") ?? "pt_PT",
});

export function servir(handler: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (req.method !== "POST") return json({ erro: "Use POST." }, 405);
    try {
      return await handler(req);
    } catch (e) {
      if (e instanceof ErroHttp) return json({ erro: e.message }, e.status);
      console.error(e);
      return json({ erro: e instanceof Error ? e.message : String(e) }, 500);
    }
  });
}
