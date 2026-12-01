import { C, SEMANA, fmtData, fmtEuro, fmtHoras, hoje } from "../lib/helpers";
import { Aviso, BadgeEstado, Card } from "./ui";

function Numero({ rotulo, valor, cor = C.navy }) {
  return (
    <div style={{ background: C.bg, borderRadius: 10, padding: "10px 12px" }}>
      <div style={{ fontSize: 11, color: C.textLight }}>{rotulo}</div>
      <div style={{ fontSize: 18, fontWeight: 800, color: cor }}>{valor}</div>
    </div>
  );
}

/** Mostra o resultado de calcularMes(). `acaoDia(dia)` permite pôr botões por dia (ex.: justificar, aprovar extra). */
export default function ResumoMes({ resumo, acaoDia, mostrarFuturo = false }) {
  const t = resumo.totais;
  const h = hoje();
  const dias = resumo.dias.filter((d) => mostrarFuturo || (d.estado !== "fora_periodo" && (d.data <= h || d.entrada)));
  return (
    <>
      <Card>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 }}>
          <Numero rotulo="Dias trabalhados" valor={t.diasTrabalhados} />
          <Numero rotulo="Horas" valor={fmtHoras(t.minutosTrabalhados)} />
          <Numero rotulo="Faltas injustificadas" valor={t.faltasInjustificadas} cor={t.faltasInjustificadas ? C.red : C.navy} />
          <Numero rotulo="Faltas justificadas" valor={t.faltasJustificadas} />
          <Numero rotulo="Férias / Baixa" valor={`${t.ferias} / ${t.baixa}`} />
          <Numero rotulo="Extra aprovado" valor={fmtHoras(t.minutosExtraAprovados)} />
          <Numero rotulo="Valor estimado" valor={fmtEuro(resumo.valor.total)} cor={C.green} />
        </div>
        {resumo.bloqueios.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <Aviso tipo="alerta">
              {resumo.bloqueios.map((b) => (
                <div key={b}>• {b}</div>
              ))}
            </Aviso>
          </div>
        )}
      </Card>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        {dias.map((d) => (
          <div key={d.data} style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 14px", borderBottom: `1px solid ${C.gray}` }}>
            <div style={{ width: 52, flexShrink: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 14, color: C.text }}>{fmtData(d.data)}</div>
              <div style={{ fontSize: 11, color: C.textLight }}>{SEMANA[d.diaSemana]}</div>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <BadgeEstado estado={d.estado} />
                {d.entrada && (
                  <span style={{ fontSize: 13, color: C.text }}>
                    {d.entrada} – {d.saida ?? "…"} · {fmtHoras(d.minutosTrabalhados)}
                  </span>
                )}
              </div>
              {(d.feriado || d.minutosAtraso > 0 || d.minutosExtra > 0 || d.notas.length > 0) && (
                <div style={{ fontSize: 11, color: d.suspeita ? C.red : C.textLight, marginTop: 3 }}>
                  {[d.feriado, d.minutosAtraso ? `Atraso ${d.minutosAtraso} min` : "", d.minutosExtra ? `Extra ${fmtHoras(d.minutosExtra)} (aprovado ${fmtHoras(d.minutosExtraAprovados)})` : "", ...d.notas]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              )}
            </div>
            {acaoDia && <div style={{ flexShrink: 0 }}>{acaoDia(d)}</div>}
          </div>
        ))}
      </Card>
    </>
  );
}
