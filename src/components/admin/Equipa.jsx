import { useState } from "react";
import { supabase } from "../../supabaseClient";
import { chamarFuncao, ok } from "../../lib/api";
import { C, fmtEuro, hoje } from "../../lib/helpers";
import { Aviso, Badge, Btn, Campo, Card, Titulo, inputStyle, useCarregar } from "../ui";

const VAZIO = { nome: "", username: "", senha: "", funcao: "Ladrilhador", telefone: "", diaria: "", is_admin: false, inicio_atividade: hoje() };

function Formulario({ inicial, onFeito, onCancelar }) {
  const editar = !!inicial?.id;
  const [f, setF] = useState(inicial ?? VAZIO);
  const [erro, setErro] = useState("");
  const [aGuardar, setAGuardar] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  const guardar = async (e) => {
    e.preventDefault();
    setErro("");
    setAGuardar(true);
    try {
      if (editar) {
        await chamarFuncao("admin-funcionarios", {
          acao: "atualizar",
          id: f.id,
          nome: f.nome,
          funcao: f.funcao,
          telefone: f.telefone,
          diaria: f.diaria,
          is_admin: f.is_admin,
          inicio_atividade: f.inicio_atividade,
        });
      } else {
        await chamarFuncao("admin-funcionarios", { acao: "criar", ...f });
      }
      onFeito();
    } catch (err) {
      setErro(err.message);
    } finally {
      setAGuardar(false);
    }
  };

  return (
    <Card style={{ border: `2px solid ${C.orange}` }}>
      <form onSubmit={guardar}>
        <Titulo>{editar ? `Editar ${inicial.nome}` : "Novo trabalhador"}</Titulo>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
          <Campo rotulo="Nome completo">
            <input style={inputStyle} value={f.nome} onChange={set("nome")} required />
          </Campo>
          <Campo rotulo="Função">
            <input style={inputStyle} value={f.funcao} onChange={set("funcao")} />
          </Campo>
          {!editar && (
            <>
              <Campo rotulo="Utilizador (para entrar)">
                <input style={inputStyle} value={f.username} onChange={set("username")} placeholder="ex.: joao.silva" autoCapitalize="none" required />
              </Campo>
              <Campo rotulo="Senha inicial (mín. 8)">
                <input style={inputStyle} value={f.senha} onChange={set("senha")} minLength={8} required />
              </Campo>
            </>
          )}
          <Campo rotulo="Telemóvel WhatsApp">
            <input style={inputStyle} value={f.telefone ?? ""} onChange={set("telefone")} placeholder="+351912345678" inputMode="tel" />
          </Campo>
          <Campo rotulo="Início de atividade">
            <input type="date" style={inputStyle} value={f.inicio_atividade ?? ""} onChange={set("inicio_atividade")} />
          </Campo>
          <Campo rotulo="Diária (€)">
            <input style={inputStyle} type="number" step="0.01" min="0" value={f.diaria ?? ""} onChange={set("diaria")} />
          </Campo>
        </div>
        <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center", marginBottom: 10 }}>
          <input type="checkbox" checked={f.is_admin} onChange={set("is_admin")} /> Administrador (vê e corrige tudo)
        </label>
        <Aviso>{erro}</Aviso>
        <div style={{ display: "flex", gap: 8 }}>
          <Btn type="submit" disabled={aGuardar}>
            {aGuardar ? "A guardar…" : "Guardar"}
          </Btn>
          <Btn type="button" variante="neutro" onClick={onCancelar}>
            Cancelar
          </Btn>
        </div>
      </form>
    </Card>
  );
}

export default function Equipa({ perfil }) {
  const [form, setForm] = useState(null);
  const [erro, setErro] = useState("");
  const [msg, setMsg] = useState("");
  const { dados: lista, recarregar } = useCarregar(async () => ok(await supabase.from("funcionarios").select("*").order("ativo", { ascending: false }).order("nome")), []);

  const alternarAtivo = async (f) => {
    if (!confirm(f.ativo ? `Desativar ${f.nome}? Deixa de conseguir entrar (o histórico fica guardado).` : `Reativar ${f.nome}?`)) return;
    try {
      await chamarFuncao("admin-funcionarios", { acao: "atualizar", id: f.id, ativo: !f.ativo });
      recarregar();
    } catch (e) {
      setErro(e.message);
    }
  };
  const redefinirSenha = async (f) => {
    const senha = prompt(`Nova senha para ${f.nome} (mín. 8 caracteres):`);
    if (!senha) return;
    try {
      await chamarFuncao("admin-funcionarios", { acao: "senha", id: f.id, senha });
      setMsg(`Senha de ${f.nome} alterada.`);
    } catch (e) {
      setErro(e.message);
    }
  };

  return (
    <>
      <Titulo extra={<Btn variante="destaque" onClick={() => setForm({})}>+ Trabalhador</Btn>}>Equipa</Titulo>
      <Aviso>{erro}</Aviso>
      <Aviso tipo="ok">{msg}</Aviso>
      {form && (
        <Formulario
          inicial={form.id ? form : null}
          onCancelar={() => setForm(null)}
          onFeito={() => {
            setForm(null);
            recarregar();
          }}
        />
      )}
      <Card style={{ padding: 0 }}>
        {lista?.map((f) => (
          <div key={f.id} style={{ padding: "12px 14px", borderBottom: `1px solid ${C.gray}`, opacity: f.ativo ? 1 : 0.55 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
              <div>
                <b>{f.nome}</b> {f.is_admin && <Badge cor={C.navy}>admin</Badge>} {!f.ativo && <Badge>inativo</Badge>}
                <div style={{ fontSize: 12, color: C.textLight }}>
                  @{f.username} · {f.funcao} · {f.diaria != null ? `${fmtEuro(Number(f.diaria))}/dia` : <span style={{ color: C.red }}>sem diária</span>} ·{" "}
                  {f.telefone ?? <span style={{ color: C.red }}>sem telefone</span>}
                  {!f.is_admin && !f.aviso_rgpd_aceite_em && " · ainda não entrou"}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
              <Btn variante="neutro" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => setForm(f)}>
                Editar
              </Btn>
              <Btn variante="neutro" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => redefinirSenha(f)}>
                Nova senha
              </Btn>
              {f.id !== perfil.id && (
                <Btn variante="neutro" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => alternarAtivo(f)}>
                  {f.ativo ? "Desativar" : "Reativar"}
                </Btn>
              )}
            </div>
          </div>
        ))}
      </Card>
    </>
  );
}
