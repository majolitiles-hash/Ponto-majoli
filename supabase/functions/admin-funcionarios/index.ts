// Gestão de contas dos trabalhadores (só admin). Usa a service role para criar utilizadores
// no Supabase Auth — nunca expor esta chave no app.
import { clienteServico, ErroHttp, exigirAdmin, json, servir } from "../_shared/http.ts";

const DOMINIO = "ponto-majoli.local";
const USERNAME = /^[a-z0-9._-]{3,32}$/;

function normalizarTelefone(t: unknown): string | null {
  if (t == null || String(t).trim() === "") return null;
  let s = String(t).replace(/[\s().-]/g, "");
  if (s.startsWith("00")) s = "+" + s.slice(2);
  if (/^9\d{8}$/.test(s)) s = "+351" + s; // telemóvel português sem indicativo
  if (!/^\+[1-9]\d{7,14}$/.test(s)) throw new ErroHttp(400, "Telefone inválido. Use o formato +351912345678.");
  return s;
}

function validarSenha(s: unknown) {
  if (typeof s !== "string" || s.length < 8) throw new ErroHttp(400, "A senha tem de ter pelo menos 8 caracteres.");
  return s;
}

function diaria(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new ErroHttp(400, "Diária inválida.");
  return Math.round(n * 100) / 100;
}

const dataValida = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

servir(async (req) => {
  const sb = clienteServico();
  const adminId = await exigirAdmin(req, sb);
  const body = await req.json();

  if (body.acao === "criar") {
    const username = String(body.username ?? "").trim().toLowerCase();
    if (!USERNAME.test(username)) {
      throw new ErroHttp(400, "Utilizador: 3–32 caracteres, só letras minúsculas, números, ponto, hífen ou _.");
    }
    if (!String(body.nome ?? "").trim()) throw new ErroHttp(400, "Nome obrigatório.");
    const senha = validarSenha(body.senha);
    const telefone = normalizarTelefone(body.telefone);

    const { data: criado, error } = await sb.auth.admin.createUser({
      email: `${username}@${DOMINIO}`, password: senha, email_confirm: true,
    });
    if (error) throw new ErroHttp(400, error.message.includes("already") ? "Esse utilizador já existe." : error.message);

    const { error: e2 } = await sb.from("funcionarios").insert({
      id: criado.user.id, nome: String(body.nome).trim(), username,
      funcao: body.funcao || "Ladrilhador", telefone, diaria: diaria(body.diaria), is_admin: !!body.is_admin,
      ...(dataValida(body.inicio_atividade) ? { inicio_atividade: body.inicio_atividade } : {}),
    });
    if (e2) {
      await sb.auth.admin.deleteUser(criado.user.id);
      throw new ErroHttp(400, e2.message);
    }
    return json({ ok: true, id: criado.user.id });
  }

  if (body.acao === "atualizar") {
    const id = String(body.id);
    if (id === adminId && (body.ativo === false || body.is_admin === false)) {
      throw new ErroHttp(400, "Não pode desativar nem retirar o seu próprio acesso de admin.");
    }
    const campos: Record<string, unknown> = {};
    if (body.nome !== undefined) campos.nome = String(body.nome).trim();
    if (body.funcao !== undefined) campos.funcao = body.funcao;
    if (body.telefone !== undefined) campos.telefone = normalizarTelefone(body.telefone);
    if (body.diaria !== undefined) campos.diaria = diaria(body.diaria);
    if (body.is_admin !== undefined) campos.is_admin = !!body.is_admin;
    if (body.ativo !== undefined) campos.ativo = !!body.ativo;
    if (dataValida(body.inicio_atividade)) campos.inicio_atividade = body.inicio_atividade;
    const { error } = await sb.from("funcionarios").update(campos).eq("id", id);
    if (error) throw new ErroHttp(400, error.message);
    if (body.ativo !== undefined) {
      // Conta desativada deixa de conseguir entrar (o histórico fica guardado).
      await sb.auth.admin.updateUserById(id, { ban_duration: body.ativo ? "none" : "876000h" });
    }
    return json({ ok: true });
  }

  if (body.acao === "senha") {
    const { error } = await sb.auth.admin.updateUserById(String(body.id), { password: validarSenha(body.senha) });
    if (error) throw new ErroHttp(400, error.message);
    return json({ ok: true });
  }

  throw new ErroHttp(400, "Ação desconhecida.");
});
