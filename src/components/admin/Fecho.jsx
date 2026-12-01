import { useState } from "react";
import { supabase } from "../../supabaseClient";
import { chamarFuncao, ok, urlAssinado } from "../../lib/api";
import { C, NOMES_MESES, fmtEuro, fmtHoras, mesAnterior } from "../../lib/helpers";
import { Aviso, Badge, Btn, Card, SeletorMes, Titulo, useCarregar } from "../ui";

const COR = { rascunho: C.yellow, aprovado: C.navyLight, enviado: C.green, erro_envio: C.red };
const ROTULO = { rascunho: "Rascunho", aprovado: "Aprovado", enviado: "Enviado", erro_envio: "Erro no envio" };

export default function Fecho() {
  const [mes, setMes] = useState(mesAnterior());
  const [sel, setSel] = useState({});
  const [aTrabalhar, setATrabalhar] = useState(false);
  const [erro, setErro] = useState("");
  const [relatorio, setRelatorio] = useState(null);
  const { dados: lista, recarregar } = useCarregar(
    async () => ok(await supabase.from("fechamentos").select("*, funcionarios(nome, telefone)").eq("mes", `${mes}-01`).order("gerado_em")),
    [mes]
  );
  const [ano, m] = mes.split("-").map(Number);

  const correr = async (fn) => {
    setErro("");
    setRelatorio(null);
    setATrabalhar(true);
    try {
      await fn();
    } catch (e) {
      setErro(e.message);
    } finally {
      setATrabalhar(false);
      recarregar();
    }
  };

  const gerar = () => correr(async () => setRelatorio((await chamarFuncao("fechamento", { acao: "gerar", mes })).resultados));

  const ajustar = (f) =>
    correr(async () => {
      const v = prompt(`Ajuste para ${f.funcionarios.nome} em € (negativo desconta, ex.: -50 adiantamento):`, String(f.ajuste_valor));
      if (v === null) return;
      const nota = Number(v) !== 0 ? prompt("Motivo do ajuste (aparece no PDF):", f.nota_ajuste ?? "") : "";
      if (Number(v) !== 0 && !nota) return;
      await chamarFuncao("fechamento", { acao: "ajustar", id: f.id, ajuste_valor: Number(String(v).replace(",", ".")), nota });
    });

  const aprovar = () => {
    const itens = (lista ?? []).filter((f) => sel[f.id] && f.estado === "rascunho").map((f) => ({ id: f.id, valor_visto: Number(f.valor_final) }));
    if (!itens.length) return setErro("Selecione pelo menos um rascunho.");
    if (!confirm(`Aprovar e enviar ${itens.length} fecho(s) por WhatsApp? Depois de aprovado não pode ser alterado.`)) return;
    correr(async () => {
      setRelatorio((await chamarFuncao("fechamento", { acao: "aprovar", itens })).resultados);
      setSel({});
    });
  };

  const reenviar = (f) => correr(async () => setRelatorio([{ nome: f.funcionarios.nome, ...(await chamarFuncao("fechamento", { acao: "reenviar", id: f.id })) }]));
  const verPdf = async (f) => {
    try {
      window.open(await urlAssinado("fechamentos", f.pdf_path), "_blank");
    } catch (e) {
      setErro(e.message);
    }
  };

  const rascunhos = (lista ?? []).filter((f) => f.estado === "rascunho");
  const total = (lista ?? []).reduce((a, f) => a + Number(f.valor_final), 0);

  return (
    <>
      <Titulo extra={<SeletorMes valor={mes} onChange={setMes} />}>
        Fecho de {NOMES_MESES[m - 1]} {ano}
      </Titulo>
      <Card>
        <p style={{ fontSize: 13, color: C.textLight, marginTop: 0 }}>
          1. Gere (ou atualize) os rascunhos · 2. Reveja cada PDF e ajuste se preciso · 3. Selecione e aprove — só então o PDF segue por WhatsApp. Faltas de saída e justificações pendentes bloqueiam a aprovação.
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          <Btn onClick={gerar} disabled={aTrabalhar}>
            {aTrabalhar ? "A processar…" : lista?.length ? "Atualizar rascunhos" : "Gerar rascunhos"}
          </Btn>
          <Btn variante="sucesso" onClick={aprovar} disabled={aTrabalhar || !rascunhos.length}>
            Aprovar e enviar selecionados
          </Btn>
        </div>
      </Card>
      <Aviso>{erro}</Aviso>
      {relatorio && (
        <Card>
          {relatorio.map((r, i) => (
            <div key={i} style={{ fontSize: 13, color: r.erro ? C.red : C.text }}>
              • {r.nome ?? r.id}: {r.erro ?? r.ignorado ?? (r.estado ? `${ROTULO[r.estado] ?? r.estado}${r.whatsapp === "simulada" ? " (WhatsApp simulado)" : ""}` : r.bloqueios?.length ? `rascunho com ${r.bloqueios.length} pendência(s)` : "rascunho pronto")}
            </div>
          ))}
        </Card>
      )}
      {lista?.length > 0 && (
        <div style={{ fontSize: 13, color: C.textLight, margin: "0 0 8px" }}>
          Total do mês: <b style={{ color: C.navy }}>{fmtEuro(total)}</b>
          {rascunhos.length > 0 && (
            <>
              {" · "}
              <a href="#" onClick={(e) => (e.preventDefault(), setSel(Object.fromEntries(rascunhos.filter((f) => !f.dados.bloqueios.length).map((f) => [f.id, true]))))}>
                selecionar todos sem pendências
              </a>
            </>
          )}
        </div>
      )}
      {lista?.map((f) => {
        const t = f.dados.totais;
        const bloq = f.dados.bloqueios ?? [];
        return (
          <Card key={f.id}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
              <label style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                {f.estado === "rascunho" && <input type="checkbox" checked={!!sel[f.id]} disabled={bloq.length > 0} onChange={(e) => setSel({ ...sel, [f.id]: e.target.checked })} style={{ marginTop: 4 }} />}
                <div>
                  <b>{f.funcionarios.nome}</b>
                  <div style={{ fontSize: 12, color: C.textLight }}>
                    {t.diasTrabalhados} dias · {fmtHoras(t.minutosTrabalhados)} · {t.faltasInjustificadas} faltas inj. · {t.faltasJustificadas} just. · extra {fmtHoras(t.minutosExtraAprovados)}
                  </div>
                </div>
              </label>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontWeight: 900, fontSize: 18, color: C.navy }}>{fmtEuro(Number(f.valor_final))}</div>
                <Badge cor={COR[f.estado]}>{ROTULO[f.estado]}</Badge>
              </div>
            </div>
            {Number(f.ajuste_valor) !== 0 && (
              <div style={{ fontSize: 12, color: C.textLight, marginTop: 6 }}>
                Ajuste {fmtEuro(Number(f.ajuste_valor))}: {f.nota_ajuste}
              </div>
            )}
            {bloq.length > 0 && f.estado === "rascunho" && (
              <div style={{ marginTop: 8 }}>
                <Aviso tipo="alerta">
                  {bloq.map((b) => (
                    <div key={b}>• {b}</div>
                  ))}
                  <div style={{ marginTop: 4 }}>Resolva em Registos/Justificações e depois "Atualizar rascunhos".</div>
                </Aviso>
              </div>
            )}
            {f.erro && <div style={{ fontSize: 12, color: f.estado === "erro_envio" ? C.red : C.textLight, marginTop: 6, wordBreak: "break-word" }}>{f.erro}</div>}
            {!f.funcionarios.telefone && <div style={{ fontSize: 12, color: C.red, marginTop: 6 }}>Sem telefone: o PDF não poderá ser enviado.</div>}
            <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
              <Btn variante="neutro" style={{ fontSize: 12, padding: "6px 10px" }} onClick={() => verPdf(f)}>
                Ver PDF
              </Btn>
              {f.estado === "rascunho" && (
                <Btn variante="neutro" style={{ fontSize: 12, padding: "6px 10px" }} onClick={() => ajustar(f)} disabled={aTrabalhar}>
                  Ajustar valor
                </Btn>
              )}
              {f.estado !== "rascunho" && (
                <Btn variante="neutro" style={{ fontSize: 12, padding: "6px 10px" }} onClick={() => reenviar(f)} disabled={aTrabalhar}>
                  Reenviar WhatsApp
                </Btn>
              )}
            </div>
          </Card>
        );
      })}
    </>
  );
}
