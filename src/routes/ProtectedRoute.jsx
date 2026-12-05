import { Navigate, Outlet, useLocation } from "react-router-dom";
import { toast } from "sonner";
import ModalAlterarSenha from "../components/modal/ModalAlterarSenha";
import { useAuth } from "../context/AuthContext";
import { alterarSenha } from "../services/api";

/** Exige login e, se "perfis" for informado, um deles. Com senha provisória, obriga a troca antes de usar o sistema. */
export default function ProtectedRoute({ perfis }) {
  const { usuario, initialized, isAuthenticated, hasRole, loadSession } = useAuth();
  const location = useLocation();

  if (!initialized) {
    return <div className="min-h-screen flex items-center justify-center text-gray-500">Carregando sessão...</div>;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (perfis && !perfis.some(hasRole)) {
    return <Navigate to={hasRole("ROLE_VEND") ? "/vendedores/home" : "/financeiro/home"} replace />;
  }

  async function trocarSenhaProvisoria({ novaSenha }) {
    try {
      await alterarSenha({ novaSenha });
      await loadSession();
      toast.success("Senha alterada com sucesso!");
    } catch (erro) {
      toast.error(erro.message || "Erro ao alterar a senha.");
    }
  }

  return (
    <>
      <Outlet />
      {usuario.primeiroAcesso && <ModalAlterarSenha obrigatorio aoConfirmar={trocarSenhaProvisoria} />}
    </>
  );
}
