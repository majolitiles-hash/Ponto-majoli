import { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import Login from "./components/Login";
import AvisoRGPD from "./components/AvisoRGPD";
import FuncionarioApp from "./components/FuncionarioApp";
import AdminApp from "./components/admin/AdminApp";
import { C } from "./lib/helpers";

export default function App() {
  const [sessao, setSessao] = useState(undefined);
  const [perfil, setPerfil] = useState(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSessao(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSessao(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const carregarPerfil = async () => {
    if (!sessao) return setPerfil(null);
    const { data, error } = await supabase.from("funcionarios").select("*").eq("id", sessao.user.id).maybeSingle();
    if (error || !data) {
      setErro("Esta conta não tem acesso ao ponto. Fale com o responsável.");
      return setPerfil(null);
    }
    setErro("");
    setPerfil(data);
  };

  useEffect(() => {
    carregarPerfil();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessao?.user?.id]);

  const sair = () => supabase.auth.signOut();

  if (sessao === undefined) return null;
  if (!sessao) return <Login />;
  if (erro)
    return (
      <div style={{ padding: 24, fontFamily: "system-ui", color: C.text }}>
        <p>{erro}</p>
        <button onClick={sair}>Sair</button>
      </div>
    );
  if (!perfil) return null;
  if (!perfil.is_admin && !perfil.aviso_rgpd_aceite_em) return <AvisoRGPD perfil={perfil} onAceite={carregarPerfil} onSair={sair} />;
  return perfil.is_admin ? <AdminApp perfil={perfil} onSair={sair} /> : <FuncionarioApp perfil={perfil} onSair={sair} />;
}
