import { useState } from "react";
import { supabase } from "../supabaseClient";
import { emailDe } from "../lib/api";
import { C } from "../lib/helpers";
import { Aviso, Btn, Campo, inputStyle } from "./ui";

export default function Login() {
  const [utilizador, setUtilizador] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [aEntrar, setAEntrar] = useState(false);

  const entrar = async (e) => {
    e.preventDefault();
    setErro("");
    setAEntrar(true);
    const { error } = await supabase.auth.signInWithPassword({ email: emailDe(utilizador), password: senha });
    setAEntrar(false);
    if (error) {
      setErro(error.status === 429 ? "Demasiadas tentativas. Aguarde alguns minutos." : "Utilizador ou senha incorretos.");
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: C.navy, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <form onSubmit={entrar} style={{ width: "100%", maxWidth: 340, background: C.white, borderRadius: 16, padding: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
          <div style={{ background: C.orange, borderRadius: 12, width: 48, height: 48, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 18, color: C.navy }}>
            MJ
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 18, color: C.navy }}>Ponto Majoli</div>
            <div style={{ fontSize: 12, color: C.textLight }}>Registo de tempos de trabalho</div>
          </div>
        </div>
        <Campo rotulo="Utilizador">
          <input style={inputStyle} value={utilizador} onChange={(e) => setUtilizador(e.target.value)} autoCapitalize="none" autoComplete="username" required />
        </Campo>
        <Campo rotulo="Senha">
          <input style={inputStyle} type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" required />
        </Campo>
        <Aviso>{erro}</Aviso>
        <Btn type="submit" variante="destaque" disabled={aEntrar} style={{ width: "100%", padding: 12, fontSize: 15 }}>
          {aEntrar ? "A entrar…" : "Entrar"}
        </Btn>
        <p style={{ fontSize: 12, color: C.textLight, textAlign: "center", marginTop: 16 }}>Esqueceu a senha? Peça ao responsável para a redefinir.</p>
      </form>
    </div>
  );
}
