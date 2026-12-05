import { formatarStatusPagamento } from "../services/statusPagamento.js";
import React, { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import StatusComissaoCell from "../components/ui/StatusComissaoCell.jsx";
import { confirmDelete } from "../components/modal/DeleteConfirmation.jsx";
import ModalDetalheVenda from "../components/modal/Modaldetalhevenda.jsx";
import NavbarFinanceiro from "../layout/NavbarFinanceiro.jsx";
import logoTnd from "../assets/logo-tnd.webp";
import DatePickerCalendar from "../components/ui/DatePickerCalendar.jsx";
import { useDarkMode } from "../hooks/useDarkMode.jsx";
import "./ComissoesPage.css";
import { atualizarStatusComissao, buscarComissoesFinanceiro, buscarDetalheComissoes } from "../services/api.js";
import Pagination from "../components/pagination/pagination.jsx";

const STATUS = {
  pendente: "Pendente",
  liberada: "Liberada",
  paga: "Paga",
  cancelada: "Cancelada",
};

const STATUS_COMISSAO_OPTIONS = [
  { value: "PENDENTE", label: STATUS.pendente },
  { value: "LIBERADA", label: STATUS.liberada },
  { value: "PAGA", label: STATUS.paga },
  { value: "CANCELADA", label: STATUS.cancelada },
];

const hoje = new Date();

const formatarData = (dateISO) =>
  new Date(`${dateISO}T12:00:00`).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

const formatarMoeda = (valor) =>
  Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

const normalizar = (texto) =>
  texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

const filtrosKpi = [
  { chave: STATUS.paga, rotulo: "Parcelas Pagas" },
  { chave: STATUS.liberada, rotulo: "Parcelas Liberadas" },
  { chave: STATUS.pendente, rotulo: "Parcelas Pendentes" },
];

function Icone({ tipo }) {
  const paths = {
    paga: "M9 12l2 2 4-4m5 2a8 8 0 11-16 0 8 8 0 0116 0z",
    liberada: "M12 8v4l3 2m6-2a9 9 0 11-18 0 9 9 0 0118 0z",
    pendente: "M12 9v3.75m0 3h.008v.008H12v-.008zM10.3 4.3L2.8 17.2A2 2 0 004.5 20h15a2 2 0 001.7-2.8L13.7 4.3a2 2 0 00-3.4 0z",
    busca: "M21 21l-4.35-4.35M17 11A6 6 0 105 11a6 6 0 0012 0z",
    fechar: "M6 18L18 6M6 6l12 12",
  };

  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[tipo]} />
    </svg>
  );
}

const TAMANHO_PAGINA = 10;
const TAMANHO_PAGINA_PDF = 100;

const rotuloStatus = (codigo) => STATUS_COMISSAO_OPTIONS.find((option) => option.value === codigo)?.label || codigo;

/* Parcela de comissão da API -> formato da tabela, do modal e do PDF */
const converterParcela = (parcela) => ({
  id: `${parcela.idPedido}-${parcela.numeroParcela}`,
  idComissao: parcela.idComissao,
  numero: `${parcela.numeroParcela}/${parcela.totalParcelas}`,
  valor: parcela.valorComissao,
  previsao: parcela.dataVencimento,
  status: rotuloStatus(parcela.status),
  notaFiscal: parcela.notaFiscalVendedor || "",
  venda: {
    id: parcela.codigoPedido,
    idPedido: parcela.idPedido,
    venda: parcela.produto,
    cliente: parcela.cliente,
    vendedor: parcela.vendedor,
  },
});

const formatarProduto = (produto) => ({
  ...produto,
  valorUnitario: formatarMoeda(produto.valorUnitario),
  valorTotal: formatarMoeda(produto.valorTotal),
  valorUnitarioFaturado: formatarMoeda(produto.valorUnitarioFaturado),
  totalFaturado: formatarMoeda(produto.totalFaturado),
});

function totalComissao(parcelas) {
  return parcelas
    .filter((parcela) => parcela.status !== STATUS.cancelada)
    .reduce((total, parcela) => total + Number(parcela.valor || 0), 0);
}

function statusPedido(parcelas) {
  const ativas = parcelas.filter((parcela) => parcela.status !== STATUS.cancelada);
  if (ativas.length === 0) return STATUS.cancelada;
  if (ativas.every((parcela) => parcela.status === STATUS.paga)) return STATUS.paga;
  if (ativas.some((parcela) => parcela.status === STATUS.liberada)) return STATUS.liberada;
  return STATUS.pendente;
}

function ComissaoKpi({ filtro, valor, ativo, onClick }) {
  const tipo = filtro.chave.toLowerCase();

  return (
    <button className={`comissoes-kpi ${ativo ? "is-active" : ""}`} onClick={onClick}>
      <span className="comissoes-kpi-top">
        <span>{filtro.rotulo}</span>
        <span className="comissoes-kpi-icon">
          <Icone tipo={tipo} />
        </span>
      </span>
      <strong>{valor}</strong>
      <small>{ativo ? "Filtro aplicado" : "Clique para filtrar"}</small>
    </button>
  );
}

function StatusBadge({ status, children }) {
  return <span className={`comissoes-status status-${normalizar(status)}`}>{children || formatarStatusPagamento(status)}</span>;
}

function VendaModal({ pedido, onClose, onSaved, escuro }) {
  const [rascunho, setRascunho] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const editando = rascunho !== null;
  const { venda, detalhes, parcelas } = pedido;
  const pagamentoAVista = detalhes.pedido?.metodoPagamento === "AVISTA" && parcelas.length === 1;
  const status = statusPedido(parcelas);

  const alteradas = (rascunho || []).filter((parcela) => {
    const original = parcelas.find((item) => item.idComissao === parcela.idComissao);
    return original && (parcela.status !== original.status || parcela.notaFiscal !== original.notaFiscal);
  });

  const editarPagamento = (id, campo, valor) => {
    setRascunho((atuais) => atuais.map((parcela) => parcela.id !== id
      ? parcela
      : {
        ...parcela,
        [campo]: valor,
        ...(campo === "status" && valor !== STATUS.paga ? { notaFiscal: "" } : {}),
      }));
  };

  // Cancelamento é definitivo: o back recusa qualquer mudança depois dele
  const estaCancelada = (idComissao) => parcelas.some((parcela) => parcela.idComissao === idComissao && parcela.status === STATUS.cancelada);

  const salvarPagamentos = async () => {
    const canceladas = alteradas.filter((parcela) => parcela.status === STATUS.cancelada);
    if (canceladas.length > 0 && !await confirmDelete({
      action: "Cancelar",
      entityLabel: "comissão",
      name: `a comissão da parcela ${canceladas.map((parcela) => parcela.numero).join(", ")}`,
      description: "A parcela do pedido também será cancelada, e isso não pode ser desfeito.",
      confirmLabel: "Sim, cancelar",
      cancelLabel: "Voltar",
    })) return;

    setSalvando(true);
    let salvas = 0;
    try {
      for (const parcela of alteradas) {
        const codigo = STATUS_COMISSAO_OPTIONS.find((option) => option.label === parcela.status).value;
        await atualizarStatusComissao(parcela.idComissao, codigo, parcela.notaFiscal);
        salvas += 1;
      }
      setRascunho(null);
      toast.success("Pagamento atualizado.");
    } catch (erro) {
      // As parcelas que faltaram continuam no rascunho para tentar de novo
      toast.error(erro.message || "Não foi possível atualizar o status da comissão.");
    } finally {
      if (salvas > 0) await onSaved();
      setSalvando(false);
    }
  };

  return (
    <ModalDetalheVenda
      venda={{ ...venda, nome: venda.id, status, tipo: normalizar(status), comissao: formatarMoeda(totalComissao(parcelas)) }}
      mes="financeiro"
      detalhes={detalhes}
      aoFechar={onClose}
      escuro={escuro}
      somenteLeitura
      parcelasConteudo={(
          <section className="comissoes-home-modal-section">
            <div className="comissoes-home-payment-header">
            <div className="comissoes-home-section-title comissoes-home-section-title-green">
              <span />
              <h3>Pagamentos</h3>
            </div>
            <div className="flex flex-wrap gap-2">
              {editando ? (
                <>
                  <button data-ui-action type="button" disabled={salvando} onClick={() => setRascunho(null)}
                    className={`px-5 py-2 rounded-xl text-xs font-bold tracking-wider uppercase transition-all border ${escuro ? "bg-gray-800 border-gray-600 text-gray-200 hover:bg-gray-700" : "bg-white border-gray-200 text-gray-600 hover:bg-gray-100"}`}>
                    Cancelar
                  </button>
                  <button data-ui-action type="button" disabled={alteradas.length === 0 || salvando} onClick={salvarPagamentos}
                    className="modal-save-button px-5 py-2 rounded-xl text-xs font-bold tracking-wider uppercase transition-all bg-blue-600 text-white hover:bg-blue-700">
                    {salvando ? "Salvando..." : "Salvar"}
                  </button>
                </>
              ) : (
                <button data-ui-action type="button" onClick={() => setRascunho(parcelas)}
                  className={`px-5 py-2 rounded-xl text-xs font-bold tracking-wider uppercase transition-all border ${escuro ? "bg-blue-500/10 border-blue-400 text-blue-400 hover:bg-blue-500/20" : "bg-blue-50 border-blue-500 text-blue-600 hover:bg-blue-100"}`}>
                  Editar
                </button>
              )}
            </div>
            </div>

            <div className="comissoes-home-parcelas">
              {(rascunho || parcelas).map((parcela) => (
                <div className="comissoes-home-parcela" key={parcela.id}>
                  <div className="comissoes-home-parcela-info">
                    <strong>{pagamentoAVista ? "Pagamento à vista" : `Pagamento ${parcela.numero}`}</strong>
                    <span>{formatarMoeda(parcela.valor)} - prevista para {formatarData(parcela.previsao)}</span>
                  </div>

                  <fieldset className="comissoes-status-options">
                    <legend>Status</legend>
                    {STATUS_COMISSAO_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        className={`comissoes-status-choice comissoes-status status-${normalizar(option.label)}${parcela.status === option.label ? " is-selected" : ""}`}
                        aria-pressed={parcela.status === option.label}
                        disabled={!editando || salvando || estaCancelada(parcela.idComissao)}
                        onClick={() => editarPagamento(parcela.id, "status", option.label)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </fieldset>

                  {parcela.status === STATUS.paga && (
                    <label>
                      Nota Fiscal do Vendedor
                      <input
                        type="text"
                        disabled={!editando || salvando}
                        maxLength={100}
                        value={parcela.notaFiscal}
                        onChange={(event) => editarPagamento(parcela.id, "notaFiscal", event.target.value)}
                        placeholder="Ex: NF-0000"
                      />
                    </label>
                  )}

                  <StatusBadge status={parcela.status} />
                </div>
              ))}
            </div>
          </section>
      )}
    />
  );
}

/* Mesmos filtros para a tabela e para o PDF */
const montarFiltro = (selecao, busca, status) => ({
  ano: selecao?.y ?? hoje.getFullYear(),
  mes: (selecao?.m ?? hoje.getMonth()) + 1,
  dia: selecao?.type === "day" ? selecao.d : undefined,
  busca: busca.trim() || undefined,
  status: status ? status.toUpperCase() : undefined,
});

export default function ComissoesPage() {
  const { darkMode: modoEscuro } = useDarkMode();
  const [dadosComissoes, setDadosComissoes] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erroCarregamento, setErroCarregamento] = useState("");
  const [pagina, setPagina] = useState(0);
  const [filtroAtivo, setFiltroAtivo] = useState(null);
  const [busca, setBusca] = useState("");
  const [selecao, setSelecao] = useState(() => ({ type: "month", y: hoje.getFullYear(), m: hoje.getMonth() }));
  const [emitindoRelatorio, setEmitindoRelatorio] = useState(false);
  const [atualizacaoComissoes, setAtualizacaoComissoes] = useState(0);
  const [pedidoSelecionado, setPedidoSelecionado] = useState(null);
  const abrindoPedido = useRef(false);
  const relatorioEmAndamento = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setCarregando(true);
      setErroCarregamento("");
      try {
        const resposta = await buscarComissoesFinanceiro({
          ...montarFiltro(selecao, busca, filtroAtivo),
          pagina,
          tamanho: TAMANHO_PAGINA,
          signal: controller.signal,
        });
        setDadosComissoes(resposta);
      } catch (erro) {
        if (!controller.signal.aborted) {
          setErroCarregamento(erro.message || "Não foi possível carregar as comissões.");
        }
      } finally {
        if (!controller.signal.aborted) setCarregando(false);
      }
    }, busca.trim() ? 250 : 0);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [atualizacaoComissoes, busca, filtroAtivo, pagina, selecao]);

  const parcelasFiltradas = (dadosComissoes?.pagamentosPeriodo || []).map(converterParcela);
  const proximasLiberacoes = (dadosComissoes?.proximasLiberacoes || []).map(converterParcela);
  const contadores = {
    [STATUS.paga]: dadosComissoes?.parcelasPagas ?? 0,
    [STATUS.liberada]: dadosComissoes?.parcelasLiberadas ?? 0,
    [STATUS.pendente]: dadosComissoes?.parcelasPendentes ?? 0,
  };
  const totalPaginas = dadosComissoes?.totalPaginas ?? 0;
  const tituloTabela = filtrosKpi.find((filtro) => filtro.chave === filtroAtivo)?.rotulo || "Pagamentos do período";

  async function carregarPedido(idPedido) {
    const { detalhe, parcelas } = await buscarDetalheComissoes(idPedido);
    const convertidas = parcelas.map(converterParcela);
    setPedidoSelecionado({
      venda: convertidas[0].venda,
      parcelas: convertidas,
      detalhes: {
        ...detalhe,
        produto: formatarProduto(detalhe.produto || {}),
        produtos: (detalhe.produtos || []).map(formatarProduto),
      },
    });
  }

  async function abrirPedido(idPedido) {
    if (abrindoPedido.current) return;
    abrindoPedido.current = true;
    try {
      await carregarPedido(idPedido);
    } catch (erro) {
      toast.error(erro.message || "Não foi possível carregar os detalhes do pedido de venda.");
    } finally {
      abrindoPedido.current = false;
    }
  }

  async function atualizarAposSalvar() {
    setAtualizacaoComissoes((atual) => atual + 1);
    try {
      await carregarPedido(pedidoSelecionado.venda.idPedido);
    } catch {
      setPedidoSelecionado(null);
    }
  }

  /* PDF: precisa de TODAS as parcelas do filtro, não só da página atual */
  async function buscarTodasParcelas() {
    const parcelas = [];
    let proxima = 0;
    let total = 1;
    while (proxima < total) {
      const resposta = await buscarComissoesFinanceiro({
        ...montarFiltro(selecao, busca, filtroAtivo), pagina: proxima, tamanho: TAMANHO_PAGINA_PDF,
      });
      parcelas.push(...resposta.pagamentosPeriodo.map(converterParcela));
      total = resposta.totalPaginas;
      proxima += 1;
    }
    return parcelas;
  }

  async function emitirRelatorio() {
    if (relatorioEmAndamento.current) return;
    relatorioEmAndamento.current = true;
    setEmitindoRelatorio(true);
    try {
      const filtro = selecao || { type: "month", y: hoje.getFullYear(), m: hoje.getMonth() };
      const data = new Date(filtro.y, filtro.m, filtro.type === "day" ? filtro.d : 1);
      const periodo = data.toLocaleDateString("pt-BR", { ...(filtro.type === "day" ? { day: "2-digit" } : {}), month: "long", year: "numeric" });
      const { criarRelatorioComissoes } = await import("../services/relatorioComissoes.js");
      const indicadores = filtrosKpi.map(({ chave, rotulo }) => ({ rotulo, valor: contadores[chave] || 0 }));
      const doc = await criarRelatorioComissoes({ parcelas: await buscarTodasParcelas(), proximasLiberacoes, periodo, status: filtroAtivo, busca, indicadores });
      const sufixo = `${filtro.y}-${String(filtro.m + 1).padStart(2, "0")}${filtro.type === "day" ? `-${String(filtro.d).padStart(2, "0")}` : ""}`;
      await doc.save(`relatorio-comissoes-${sufixo}.pdf`, { returnPromise: true });
      toast.success("Relatório PDF gerado com sucesso!");
    } catch {
      toast.error("Não foi possível gerar o relatório. Tente novamente.");
    } finally {
      relatorioEmAndamento.current = false;
      setEmitindoRelatorio(false);
    }
  }

  return (
    <div className={`comissoes-page ${modoEscuro ? "comissoes-page-dark" : ""}`}>
      <NavbarFinanceiro />
      {pedidoSelecionado && (
        <VendaModal
          key={pedidoSelecionado.venda.idPedido}
          pedido={pedidoSelecionado}
          escuro={modoEscuro}
          onClose={() => setPedidoSelecionado(null)}
          onSaved={atualizarAposSalvar}
        />
      )}

      <main className="comissoes-content">
        <div className="comissoes-print-brand">
          <img src={logoTnd} alt="TND Brasil" />
        </div>
        <header className="comissoes-header">
          <div>
            <p data-page-eyebrow>Operações Financeiras</p>
            <h1>Gestão de Comissões</h1>
          </div>

          <div className="comissoes-actions">
            <label className="comissoes-search">
              <Icone tipo="busca" />
              <input
                type="text"
                value={busca}
                onChange={(event) => { setBusca(event.target.value); setPagina(0); }}
                placeholder="Vendedor, cliente, produto ou pedido"
                aria-label="Pesquisar vendedor, cliente, produto ou pedido"
              />
            </label>
            <DatePickerCalendar selecao={selecao} aoSelecionar={(valor) => { setSelecao(valor); setPagina(0); }} dark={modoEscuro} />
          </div>
        </header>

        <div className="comissoes-main">
          <div className="comissoes-left">
            <section className="comissoes-kpis" aria-label="Filtros de comissões">
              {filtrosKpi.map((filtro) => (
                <ComissaoKpi
                  key={filtro.chave}
                  filtro={filtro}
                  valor={contadores[filtro.chave] || 0}
                  ativo={filtroAtivo === filtro.chave}
                  onClick={() => {
                    setFiltroAtivo((atual) => (atual === filtro.chave ? null : filtro.chave));
                    setPagina(0);
                  }}
                />
              ))}
            </section>

            <section className="comissoes-table-card">
              <div className="comissoes-table-title">
                <div className="comissoes-card-title">
                  <span />
                  <h2>{tituloTabela}</h2>
                </div>
              </div>

              <div className="comissoes-table-wrap">
                <table className="comissoes-table">
                  <thead>
                    <tr>
                      <th>Pedido de venda</th>
                      <th>Cliente</th>
                      <th>Vendedor</th>
                      <th>Comissão</th>
                      <th>Parcela / Vencimento</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parcelasFiltradas.map(({ venda, ...parcela }) => (
                      <tr key={`${venda.id}-${parcela.id}`} onClick={() => abrirPedido(venda.idPedido)}>
                        <td>
                          <button
                            type="button"
                            className="comissoes-order-button"
                            aria-label={`Abrir detalhes do pedido ${venda.id}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              abrirPedido(venda.idPedido);
                            }}
                          >
                            <strong>{venda.id}</strong>
                            <span>{venda.venda}</span>
                          </button>
                        </td>
                        <td>{venda.cliente}</td>
                        <td>{venda.vendedor}</td>
                        <td>{formatarMoeda(parcela.valor)}</td>
                        <td>
                          <div className="comissoes-parcela-vencimento">
                            <strong>{parcela.numero}</strong>
                            <span>{formatarData(parcela.previsao)}</span>
                          </div>
                        </td>
                        <td>
                          <StatusComissaoCell
                            status={parcela.status}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                    {parcelasFiltradas.length === 0 && !carregando && !erroCarregamento && (
                      <p className="comissoes-empty">Nenhuma parcela encontrada para os filtros selecionados.</p>
                    )}
                    {carregando && <p className="comissoes-empty">Carregando comissões...</p>}
                    {erroCarregamento && <p className="comissoes-empty" role="alert">{erroCarregamento}</p>}
              </div>
              <Pagination currentPage={pagina + 1} totalPages={totalPaginas} onPageChange={(paginaVisual) => setPagina(paginaVisual - 1)} />
            </section>
          </div>

          <aside className="comissoes-side">
            <section className="comissoes-liberacoes">
              <div className="comissoes-card-title">
                <span />
                <h2>Próximas liberações</h2>
              </div>
              <div className="comissoes-liberacoes-list">
                {proximasLiberacoes.map((parcela) => (
                  <article className="comissoes-liberacao-item" key={`${parcela.venda.id}-${parcela.id}`}>
                    <div>
                      <strong>{parcela.venda.vendedor}</strong>
                      <span>{parcela.venda.cliente}</span>
                    </div>
                    <div>
                      <span>Pedido</span>
                      <strong>{parcela.venda.id}</strong>
                    </div>
                    <div>
                      <span>Parcela {parcela.numero}</span>
                      <strong>{formatarMoeda(parcela.valor)}</strong>
                    </div>
                    <time dateTime={parcela.previsao}>{formatarData(parcela.previsao)}</time>
                  </article>
                ))}
                {proximasLiberacoes.length === 0 && (
                  <p className="comissoes-empty">Nenhuma próxima liberação encontrada.</p>
                )}
              </div>
            </section>

            <button data-ui-action className="comissoes-report-button" type="button" onClick={emitirRelatorio} disabled={emitindoRelatorio} aria-busy={emitindoRelatorio}>
              {emitindoRelatorio ? "Gerando PDF..." : "Emitir relatório"}
            </button>
          </aside>
        </div>
      </main>

    </div>
  );
}
