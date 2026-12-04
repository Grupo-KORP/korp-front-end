/**
 * services/api.js
 */

import axios from "axios";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  withCredentials: true,
  xsrfCookieName: "XSRF-TOKEN",
  xsrfHeaderName: "X-XSRF-TOKEN",
  withXSRFToken: true,
  headers: {
    "Content-Type": "application/json",
  },
});

let csrfRequest = null;

// O cookie pode desaparecer após logout ou expirar com a página ainda aberta.
// Obtenha o token antes de enviar alterações, sem repetir operações de escrita.
api.interceptors.request.use(async (config) => {
  const method = (config.method || "get").toLowerCase();
  const requiresCsrf = !["get", "head", "options"].includes(method);
  const hasCsrfCookie = typeof document !== "undefined" && document.cookie
    .split(";")
    .some((cookie) => /^XSRF-TOKEN=.+/.test(cookie.trim()));

  if (requiresCsrf && !hasCsrfCookie) {
    await initializeCsrf();
  }

  return config;
});

// Interceptor: trata erros HTTP de forma centralizada
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const message = error.response?.data?.message || `Erro HTTP ${status}`;

    if (status === 401 && typeof window !== "undefined") {
      window.dispatchEvent(new Event("korp:session-expired"));
    }

    const err = new Error(message);
    err.status = status;
    err.codigo = error.response?.data?.codigo;
    throw err;
  },
);

// ─── Auth ────────────────────────────────────────────────────────────────────

export async function login({ email, senha }) {
  const { data } = await api.post("/auth/login", { email, senha });
  return data;
}

export async function initializeCsrf() {
  if (!csrfRequest) {
    csrfRequest = api.get("/auth/csrf").finally(() => {
      csrfRequest = null;
    });
  }
  await csrfRequest;
}

export async function loadSession() {
  const { data } = await api.get("/auth/session");
  return data.usuario;
}

export async function logout() {
  await api.post("/auth/logout");
}

export async function verificarPrimeiroAcesso(usuario) {
  const sessao = usuario || await loadSession();
  if (!sessao?.id) throw new Error("Sessão não encontrada");

  const { data } = await api.get(`/usuario/${sessao.id}`);
  if (!data) throw new Error("Usuário não encontrado");

  const primeiroAcesso = Boolean(data.primeiroAcesso);

  return primeiroAcesso;
}

// ─── Troca de Senha ───────────────────────────────────────────────────────

export async function alterarSenha({ novaSenha }) {
  const { data } = await api.post(`/usuario/trocar-senha-primeiro-acesso`, {
    novaSenha,
  });
  return data;
}

export async function solicitarRecuperacaoSenha(email) {
  const { data } = await api.post('/usuario/esqueci-senha', { email });
  return data;
}

export async function redefinirSenha({ token, novaSenha, confirmaSenha }) {
  const { data } = await api.patch('/usuario/troca-senha', 
    { novaSenha, confirmaSenha },           
    { params: { token } }    
  );
  return data;
}
// ─── Colaboradores ───────────────────────────────────────────────────────────

export async function cadastrarColaborador(dados) {
  const payload = {
    idUsuario: "",
    nome: dados.nome,
    email: dados.email,
    telefone: dados.telefone.replace(/\D/g, ""), // envia só números
    senha: "12345678", // mockado
    role: 1, // mockado
    percentualComissao: 6.0,
  };

  const { data } = await api.post("/usuario", payload);
  return data;
}

// export async function listarColaboradores() {
//   await new Promise(r => setTimeout(r, 500))
//   return []
// }

// ─── Clientes ────────────────────────────────────────────────────────

export async function fetchClientesPedido() {
  const { data } = await api.get("/cliente/pedido-dto");
  return data;
}

export async function cadastrarCliente(payload) {
  const { data } = await api.post("/cliente", payload);
  return data;
}

export async function cadastrarContato(payload) {
  const { data } = await api.post("/contatos", payload);
  return data;
}

// ─── Distribuidores ──────────────────────────────────────────────────

export async function fetchDistribuidoresPedido() {
  const { data } = await api.get("/distribuidor/pedido-dto");
  return data;
}

export async function cadastrarDistribuidor(payload) {
  const { data } = await api.post("/distribuidor", payload);
  return data;
}

// ─── Produtos ────────────────────────────────────────────────────────

export async function fetchProdutos() {
  const { data } = await api.get("/produto");
  return data;
}

export async function cadastrarProduto(produto) {
  const { data } = await api.post("/produto/cadastrar", produto);
  return data;
}

// ─── Pedidos ─────────────────────────────────────────────────────────

export async function cadastrarPedido(pedidoRequest) {
  const { data } = await api.post("/pedidos/cadastrar", pedidoRequest);
  return data;
}

// ─── Rascunhos de pedido ─────────────────────────────────────────────

export async function listarRascunhos() {
  const { data } = await api.get("/pedidos/rascunhos");
  return data;
}

export async function buscarRascunho(id) {
  const { data } = await api.get(`/pedidos/rascunhos/${id}`);
  return data;
}

export async function criarRascunho(dados) {
  const { data } = await api.post("/pedidos/rascunhos", { dados });
  return data;
}

export async function atualizarRascunho(id, dados, versao) {
  const { data } = await api.put(`/pedidos/rascunhos/${id}`, { dados, versao });
  return data;
}

export async function excluirRascunho(id) {
  await api.delete(`/pedidos/rascunhos/${id}`);
}

export async function criarComissao(idPedido, pagamentoDTO) {
  const { data } = await api.post(`/pedidos/${idPedido}/comissao`, pagamentoDTO);
  return data;
}

export async function atualizarPedido(idPedido, pedidoEditRequest) {
  const { data } = await api.put(`/pedidos/atualizar/${idPedido}`, pedidoEditRequest);
  return data;
}

// ─── Painel do vendedor ─────────────────────────────────────────────────────
// Substitui a função buscarPainelVendedor atual em services/api.js e adiciona buscarDetalheVenda.

/**
 * @param pagina  1-based (o Spring é 0-based, a conversão fica aqui)
 * @param status  "TODAS" | "LIBERADAS" | "PENDENTES"
 */
export async function buscarPainelVendedor({ ano, mes, dia, status, pagina = 1, tamanho = 5 } = {}) {
  const params = { page: Math.max(pagina, 1) - 1, size: tamanho };
  if (ano !== null && ano !== undefined) params.ano = ano;
  if (mes !== null && mes !== undefined) params.mes = mes;
  if (dia !== null && dia !== undefined) params.dia = dia;
  if (status) params.status = status;

  try {
    const { data } = await api.get("/vendedor/home", { params });
    return data;
  } catch (err) {
    const httpStatus = err?.status ?? err?.response?.status;

    if (httpStatus === 404) throw new Error("Painel do vendedor sem dados.");
    if (httpStatus === 403) throw new Error("Sem permissão para acessar o painel.");
    if (httpStatus === 401) throw new Error("Sessão expirada. Faça login novamente.");

    throw new Error("Erro ao carregar o painel. Tente novamente.");
  }
}

export async function buscarDetalheVenda(idPedido) {
  try {
    const { data } = await api.get(`/vendedor/home/vendas/${idPedido}`);
    return data;
  } catch (err) {
    const httpStatus = err?.status ?? err?.response?.status;

    if (httpStatus === 404) throw new Error("Pedido de venda não encontrado.");
    if (httpStatus === 403) throw new Error("Sem permissão para ver este pedido de venda.");
    if (httpStatus === 401) throw new Error("Sessão expirada. Faça login novamente.");

    throw new Error("Erro ao carregar os detalhes do pedido de venda. Tente novamente.");
  }
}

// ─── Painel financeiro ──────────────────────────────────────────────────────
// Um endpoint por bloco da tela; todos aceitam o mesmo filtro { ano, mes }.

async function buscarBlocoFinanceiro(caminho, params, options = {}) {
  const filtrados = Object.fromEntries(
    Object.entries(params).filter(([, valor]) => valor !== null && valor !== undefined),
  );

  try {
    const { data } = await api.get(`/financeiro/home/${caminho}`, { params: filtrados, ...options });
    return data;
  } catch (err) {
    if (options.signal?.aborted) throw err;
    const httpStatus = err?.status ?? err?.response?.status;

    if (httpStatus === 403) throw new Error("Sem permissão para acessar o painel financeiro.");
    if (httpStatus === 401) throw new Error("Sessão expirada. Faça login novamente.");

    throw new Error("Erro ao carregar o painel financeiro. Tente novamente.");
  }
}

export function buscarResumoFinanceiro({ ano, mes } = {}) {
  return buscarBlocoFinanceiro("resumo", { ano, mes });
}

export function buscarEvolucaoVendasFinanceiro({ ano, mes } = {}) {
  return buscarBlocoFinanceiro("evolucao-vendas", { ano, mes });
}

export function buscarRankingVendedoresFinanceiro({ ano, mes, limite } = {}) {
  return buscarBlocoFinanceiro("ranking-vendedores", { ano, mes, limite });
}

export function buscarComissoesFinanceiro({ ano, mes, busca, status, pagina = 0, tamanho = 10, signal } = {}) {
  return buscarBlocoFinanceiro("comissoes", { ano, mes, busca, status, pagina, tamanho }, { signal });
}

export async function atualizarStatusComissao(idComissao, status, notaFiscalVendedor) {
  const body = { status };
  if (notaFiscalVendedor !== undefined) body.notaFiscalVendedor = notaFiscalVendedor;
  const { data } = await api.patch(`/financeiro/home/comissoes/${idComissao}/status`, body);
  return data;
}

/** @param pagina 1-based (o Spring é 0-based, a conversão fica aqui) */
export function buscarPedidosFinanceiro({ ano, mes, pagina = 1, tamanho = 5 } = {}) {
  return buscarBlocoFinanceiro("pedidos", {
    ano,
    mes,
    page: Math.max(pagina, 1) - 1,
    size: tamanho,
  });
}
