import { useState } from "react";
import { supabase } from "../supabaseClient";
import { ok, posicaoAtual } from "../lib/api";
import { resumoDoMes } from "../lib/mes";
import { C, CATEGORIAS_JUSTIFICACAO, fmtDataLonga, hoje, horaDe, mesAnterior, mesAtual } from "../lib/helpers";
import ResumoMes from "./ResumoMes";
import { Abas, Aviso, Btn, Cabecalho, Campo, Card, SeletorMes, Titulo, inputStyle, useCarregar } from "./ui";

function Bater({ perfil }) {
  const [msg, setMsg] = useState(null);
  const [aBater, setABater] = useState(false);
  const { dados: batidas, recarregar } = useCarregar(
    async () =>
      ok(await supabase.from("batidas_efetivas").select("id, tipo, ts, suspeita, motivo_suspeita").eq("funcionario_id", perfil.id).eq("data", hoje()).order("ts")),
    [perfil.id]
  );
  const ultima = batidas?.[batidas.length - 1];
  const proxima = ultima?.tipo === "entrada" ? "saida" : "entrada";

  const bater = async () => {
    setMsg(null);
    setABater(true);
    const pos = await posicaoAtual();
    const { data, error } = await supabase.rpc("bater_ponto", { p_lat: pos?.lat ?? null, p_lng: pos?.lng ?? null, p_precisao: pos?.precisao ?? null });
    setABater(false);
    if (error) return setMsg({ tipo: "erro", texto: error.message });
    setMsg({
      tipo: data.suspeita ? "alerta" : "ok",
      texto: `${data.tipo === "entrada" ? "Entrada" : "Saída"} registada às ${horaDe(data.ts)}.${data.suspeita ? ` Atenção: ${data.motivo_suspeita}. O responsável vai verificar.` : ""}`,
    });
    recarregar();
  };

  return (
    <>
      <Card style={{ textAlign: "center", padding: 24 }}>
        <div style={{ fontSize: 13, color: C.textLight }}>{fmtDataLonga(hoje())}</div>
        <Btn
          variante={proxima === "entrada" ? "sucesso" : "destaque"}
          onClick={bater}
          disabled={aBater || !batidas}
          style={{ width: "100%", maxWidth: 320, padding: "22px 0", fontSize: 20, marginTop: 14, borderRadius: 14 }}
        >
          {aBater ? "A obter localização…" : proxima === "entrada" ? "Registar ENTRADA" : "Registar SAÍDA"}
        </Btn>
        <div style={{ fontSize: 11, color: C.textLight, marginTop: 10 }}>A localização é lida só neste momento.</div>
      </Card>
      <Aviso tipo={msg?.tipo}>{msg?.texto}</Aviso>
      <Card>
        <Titulo>Hoje</Titulo>
        {!batidas?.length && <div style={{ fontSize: 14, color: C.textLight }}>Ainda sem registos hoje.</div>}
        {batidas?.map((b) => (
          <div key={b.id} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: `1px solid ${C.gray}`, fontSize: 15 }}>
            <span>{b.tipo === "entrada" ? "Entrada" : "Saída"}</span>
            <span style={{ fontWeight: 800 }}>
              {horaDe(b.ts)} {b.suspeita && <span title={b.motivo_suspeita} style={{ color: C.red }}>⚠</span>}
            </span>
          </div>
        ))}
      </Card>
    </>
  );
}

function FormJustificacao({ perfil, data, onFeito, onCancelar }) {
  const [categoria, setCategoria] = useState("doenca");
  const [texto, setTexto] = useState("");
  const [ficheiro, setFicheiro] = useState(null);
  const [erro, setErro] = useState("");
  const [aEnviar, setAEnviar] = useState(false);

  const enviar = async (e) => {
    e.preventDefault();
    setErro("");
    setAEnviar(true);
    try {
      let anexo_path = null;
      if (ficheiro) {
        if (ficheiro.size > 8 * 1024 * 1024) throw new Error("Anexo demasiado grande (máx. 8 MB).");
        const ext = (ficheiro.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
        anexo_path = `${perfil.id}/${data}-${crypto.randomUUID()}.${ext}`;
        ok(await supabase.storage.from("justificacoes").upload(anexo_path, ficheiro));
      }
      ok(await supabase.from("justificacoes").insert({ funcionario_id: perfil.id, data, categoria, texto, anexo_path }));
      onFeito();
    } catch (err) {
      setErro(err.message.includes("duplicate") ? "Já existe uma justificação para este dia." : err.message);
    } finally {
      setAEnviar(false);
    }
  };

  return (
    <Card>
      <form onSubmit={enviar}>
        <Titulo>Justificar {fmtDataLonga(data)}</Titulo>
        <Campo rotulo="Motivo">
          <select style={inputStyle} value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            {Object.entries(CATEGORIAS_JUSTIFICACAO).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Campo>
        <Campo rotulo="Explicação">
          <textarea style={{ ...inputStyle, minHeight: 70 }} value={texto} onChange={(e) => setTexto(e.target.value)} required />
        </Campo>
        <Campo rotulo="Anexo (atestado, declaração…) — opcional">
          <input type="file" accept="image/*,application/pdf" onChange={(e) => setFicheiro(e.target.files?.[0] ?? null)} />
        </Campo>
        <Aviso>{erro}</Aviso>
        <div style={{ display: "flex", gap: 8 }}>
          <Btn type="submit" disabled={aEnviar}>
            {aEnviar ? "A enviar…" : "Enviar justificação"}
          </Btn>
          <Btn type="button" variante="neutro" onClick={onCancelar}>
            Cancelar
          </Btn>
        </div>
      </form>
    </Card>
  );
}

function MeuMes({ perfil }) {
  const [mes, setMes] = useState(mesAtual());
  const [justificar, setJustificar] = useState(null);
  const { dados: resumo, erro, recarregar } = useCarregar(() => resumoDoMes(perfil, mes), [perfil.id, mes]);
  return (
    <>
      <Titulo extra={<SeletorMes valor={mes} onChange={setMes} />}>O meu mês</Titulo>
      {mes === mesAtual() && (
        <div style={{ marginBottom: 10 }}>
          <Btn variante="neutro" onClick={() => setMes(mesAnterior())} style={{ fontSize: 12, padding: "6px 10px" }}>
            Ver mês anterior
          </Btn>
        </div>
      )}
      <Aviso>{erro}</Aviso>
      {justificar && (
        <FormJustificacao
          perfil={perfil}
          data={justificar}
          onCancelar={() => setJustificar(null)}
          onFeito={() => {
            setJustificar(null);
            recarregar();
          }}
        />
      )}
      {resumo && (
        <ResumoMes
          resumo={resumo}
          acaoDia={(d) =>
            (d.estado === "falta_injustificada" || d.estado === "sem_registo") && (
              <Btn variante="neutro" style={{ fontSize: 12, padding: "6px 10px" }} onClick={() => setJustificar(d.data)}>
                Justificar
              </Btn>
            )
          }
        />
      )}
    </>
  );
}

export default function FuncionarioApp({ perfil, onSair }) {
  const [aba, setAba] = useState("bater");
  return (
    <div style={{ minHeight: "100vh", background: C.bg }}>
      <Cabecalho nome={perfil.nome} subtitulo={perfil.funcao} onSair={onSair} />
      <Abas abas={[["bater", "Ponto"], ["mes", "O meu mês"]]} ativa={aba} onChange={setAba} />
      <div style={{ maxWidth: 640, margin: "0 auto", padding: 16 }}>{aba === "bater" ? <Bater perfil={perfil} /> : <MeuMes perfil={perfil} />}</div>
    </div>
  );
}
