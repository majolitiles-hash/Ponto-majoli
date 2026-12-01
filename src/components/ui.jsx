import { useCallback, useEffect, useState } from "react";
import { C, COR_ESTADO, ROTULO_ESTADO } from "../lib/helpers";

export const inputStyle = {
  width: "100%",
  boxSizing: "border-box",
  padding: "10px 12px",
  borderRadius: 8,
  border: `1px solid ${C.gray}`,
  fontSize: 15,
  background: C.white,
  color: C.text,
  fontFamily: "inherit",
};

export function Card({ children, style }) {
  return (
    <div style={{ background: C.white, borderRadius: 12, padding: 16, marginBottom: 12, boxShadow: "0 1px 3px rgba(27,58,107,.08)", ...style }}>
      {children}
    </div>
  );
}

export function Titulo({ children, extra }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "4px 0 10px" }}>
      <h2 style={{ fontSize: 16, color: C.navy, margin: 0 }}>{children}</h2>
      {extra}
    </div>
  );
}

const VARIANTES = {
  primario: { background: C.navy, color: C.white },
  destaque: { background: C.orange, color: C.navy },
  perigo: { background: C.red, color: C.white },
  sucesso: { background: C.green, color: C.white },
  neutro: { background: C.gray, color: C.text },
};

export function Btn({ children, variante = "primario", style, ...rest }) {
  return (
    <button
      {...rest}
      style={{
        border: "none",
        borderRadius: 8,
        padding: "10px 14px",
        fontWeight: 700,
        fontSize: 14,
        cursor: rest.disabled ? "default" : "pointer",
        opacity: rest.disabled ? 0.6 : 1,
        fontFamily: "inherit",
        ...VARIANTES[variante],
        ...style,
      }}
    >
      {children}
    </button>
  );
}

export function Campo({ rotulo, children, style }) {
  return (
    <label style={{ display: "block", marginBottom: 10, ...style }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: C.textLight, marginBottom: 4 }}>{rotulo}</div>
      {children}
    </label>
  );
}

export function Badge({ cor = C.grayMid, children }) {
  return (
    <span style={{ display: "inline-block", padding: "2px 8px", borderRadius: 999, fontSize: 11, fontWeight: 700, color: cor, background: `${cor}1A`, whiteSpace: "nowrap" }}>
      {children}
    </span>
  );
}

export const BadgeEstado = ({ estado }) => <Badge cor={COR_ESTADO[estado]}>{ROTULO_ESTADO[estado]}</Badge>;

export function Aviso({ tipo = "erro", children }) {
  if (!children) return null;
  const cor = tipo === "erro" ? C.red : tipo === "ok" ? C.green : C.yellow;
  return (
    <div style={{ background: `${cor}14`, color: cor, border: `1px solid ${cor}40`, borderRadius: 8, padding: "10px 12px", fontSize: 13, marginBottom: 12 }}>
      {children}
    </div>
  );
}

export function Abas({ abas, ativa, onChange }) {
  return (
    <div style={{ display: "flex", gap: 6, overflowX: "auto", padding: "10px 12px", background: C.white, borderBottom: `1px solid ${C.gray}`, position: "sticky", top: 0, zIndex: 5 }}>
      {abas.map(([id, rotulo]) => (
        <button
          key={id}
          onClick={() => onChange(id)}
          style={{
            border: "none",
            borderRadius: 999,
            padding: "7px 12px",
            fontSize: 13,
            fontWeight: 700,
            whiteSpace: "nowrap",
            cursor: "pointer",
            background: ativa === id ? C.navy : C.bg,
            color: ativa === id ? C.white : C.textLight,
            fontFamily: "inherit",
          }}
        >
          {rotulo}
        </button>
      ))}
    </div>
  );
}

export function Cabecalho({ nome, subtitulo, onSair }) {
  return (
    <div style={{ background: C.navy, color: C.white, padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <div>
        <div style={{ fontWeight: 800, fontSize: 16 }}>{nome}</div>
        <div style={{ fontSize: 12, color: "#B8C6E0" }}>{subtitulo}</div>
      </div>
      <Btn variante="neutro" onClick={onSair} style={{ padding: "6px 10px", fontSize: 12 }}>
        Sair
      </Btn>
    </div>
  );
}

/** Carrega dados assíncronos com estado de erro e recarga. */
export function useCarregar(fn, deps) {
  const [estado, setEstado] = useState({ dados: null, erro: null, aCarregar: true });
  const carregar = useCallback(async () => {
    setEstado((e) => ({ ...e, aCarregar: true }));
    try {
      setEstado({ dados: await fn(), erro: null, aCarregar: false });
    } catch (e) {
      setEstado({ dados: null, erro: e.message, aCarregar: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    carregar();
  }, [carregar]);
  return { ...estado, recarregar: carregar };
}

export function SeletorMes({ valor, onChange }) {
  return <input type="month" value={valor} onChange={(e) => e.target.value && onChange(e.target.value)} style={{ ...inputStyle, width: "auto" }} />;
}
