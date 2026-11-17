import { interpretarLinha, lerQuadrosSima } from "./serial.js";

const porId = (id) => document.getElementById(id);
const el = {
  conectar: porId("conectar"),
  conexao: porId("estado-conexao"),
  textoConexao: porId("texto-conexao"),
  hora: porId("ultima-leitura"),
  mensagem: porId("mensagem"),
  ocupacao: porId("ocupacao"),
  entradas: porId("entradas"),
  saidas: porId("saidas"),
  alarme: porId("alarme"),
  eventos: porId("eventos"),
  eventosVazios: porId("eventos-vazios"),
  exportar: porId("exportar"),
  grafico: porId("grafico"),
  graficoVazio: porId("grafico-vazio"),
};

const formatoNumero = new Intl.NumberFormat("pt-BR");
const formatoHora = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});
const formatoData = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
});
const nomes = {
  INICIO: "Arduino iniciou",
  ENTRADA: "Entrada",
  SAIDA: "Saída",
  ALARME_ON: "Alarme armado",
  ALARME_OFF: "Alarme desarmado",
};
const CHAVE_HISTORICO = "sima.historico.usb.v1";
const LIMITE_HISTORICO = 1000;
const serialDisponivel = window.isSecureContext && "serial" in navigator;

let sessao = null;
let operando = false;
let ultimaLeitura = null;
let erroConexao = "";
let erroHistorico = "";
let pontos = [];
const eventos = carregarEventos();

function carregarEventos() {
  try {
    const itens = JSON.parse(localStorage.getItem(CHAVE_HISTORICO) ?? "[]");
    if (!Array.isArray(itens)) return [];
    const validados = [];
    for (const item of itens.slice(0, LIMITE_HISTORICO)) {
      if (!item || typeof item.horario !== "string" || !Number.isFinite(Date.parse(item.horario))) continue;
      if (item.evento === "STATUS" || typeof item.armado !== "boolean") continue;
      const campos = ["SIMA", item.evento, item.entradas, item.saidas, item.ocupacao, item.armado ? 1 : 0];
      const leitura = interpretarLinha(campos.join(","), new Date(item.horario).toISOString());
      if (leitura) validados.push(leitura);
    }
    return validados;
  } catch {
    return [];
  }
}

function mostrarMensagem() {
  const mensagem = erroConexao || erroHistorico;
  el.mensagem.textContent = mensagem;
  el.mensagem.hidden = !mensagem;
}

function atualizarControles() {
  el.conectar.disabled = operando || !serialDisponivel;
  el.conectar.textContent = operando ? "Aguarde…" : sessao ? "Desconectar" : "Conectar Arduino";
  el.conectar.classList.toggle("primario", !sessao);
  el.exportar.disabled = eventos.length === 0;
}

function mostrarConexao() {
  let estado = "desconectado";
  let texto = "Desconectado";
  if (operando) {
    estado = "aguardando";
    texto = sessao ? "Fechando porta" : "Abrindo porta USB";
  } else if (sessao && !ultimaLeitura) {
    estado = "aguardando";
    texto = "Aguardando dados";
  } else if (sessao) {
    const atrasado = Date.now() - Date.parse(ultimaLeitura.horario) > 4500;
    estado = atrasado ? "sem-dados" : "online";
    texto = atrasado ? "Sem dados recentes" : "Conectado";
  } else if (erroConexao) {
    estado = "erro";
    texto = "USB indisponível";
  }

  if (el.conexao.dataset.estado !== estado) el.conexao.dataset.estado = estado;
  if (el.textoConexao.textContent !== texto) el.textoConexao.textContent = texto;
}

function mostrarLeitura() {
  for (const campo of ["ocupacao", "entradas", "saidas"]) {
    el[campo].textContent = ultimaLeitura ? formatoNumero.format(ultimaLeitura[campo]) : "—";
  }
  el.alarme.textContent = ultimaLeitura
    ? (ultimaLeitura.armado ? "Armado" : "Desarmado")
    : "—";
  el.alarme.dataset.armado = String(Boolean(ultimaLeitura?.armado));
  el.hora.textContent = ultimaLeitura
    ? "Última leitura às " + formatoHora.format(new Date(ultimaLeitura.horario))
    : "Aguardando leitura do Arduino";
}

function mostrarHistorico() {
  montarEventos(eventos.slice(0, 60));
  pontos = eventos
    .filter(({ evento }) => evento === "ENTRADA" || evento === "SAIDA")
    .slice(0, 20).reverse().map(({ ocupacao }) => ocupacao);
  desenharFluxo();
}

function receber(leitura) {
  ultimaLeitura = leitura;
  if (leitura.evento !== "STATUS") {
    eventos.unshift(leitura);
    if (eventos.length > LIMITE_HISTORICO) eventos.pop();
    try {
      localStorage.setItem(CHAVE_HISTORICO, JSON.stringify(eventos));
      erroHistorico = "";
    } catch {
      erroHistorico = "O navegador não conseguiu salvar o histórico. Exporte o CSV antes de fechar a página.";
    }
    mostrarHistorico();
    atualizarControles();
    mostrarMensagem();
  }
  mostrarLeitura();
  mostrarConexao();
}

async function acompanhar(sessaoAtual) {
  try {
    await lerQuadrosSima(sessaoAtual.leitor, receber);
  } catch {
    // Cabo removido e falha de comunicação são tratados ao encerrar a sessão.
  } finally {
    sessaoAtual.leitor.releaseLock();
    try {
      await sessaoAtual.porta.close();
    } catch {
      // A porta pode já ter sido fechada pelo navegador.
    }
    if (!sessaoAtual.encerrando) {
      erroConexao = "A comunicação USB foi interrompida. Confira o cabo e conecte novamente.";
    }
    sessao = null;
    mostrarConexao();
    mostrarMensagem();
    atualizarControles();
  }
}

async function mudarConexao() {
  if (operando || !serialDisponivel) return;
  operando = true;
  erroConexao = "";
  atualizarControles();
  mostrarConexao();
  mostrarMensagem();

  try {
    if (sessao) {
      const atual = sessao;
      atual.encerrando = true;
      await atual.leitor.cancel().catch(() => {});
      await atual.leitura;
      return;
    }

    let porta;
    try {
      porta = await navigator.serial.requestPort();
      await porta.open({ baudRate: 9600 });
    } catch (erro) {
      if (erro.name !== "NotFoundError") {
        erroConexao = "Não foi possível abrir a porta. Feche o Monitor Serial e o painel anterior. No Linux, confira a permissão USB.";
      }
      return;
    }

    if (!porta.readable) {
      await porta.close().catch(() => {});
      erroConexao = "A porta USB perdeu a conexão. Confira o cabo e tente de novo.";
      return;
    }

    ultimaLeitura = null;
    sessao = { porta, leitor: porta.readable.getReader(), encerrando: false };
    sessao.leitura = acompanhar(sessao);
    mostrarLeitura();
  } finally {
    operando = false;
    mostrarConexao();
    mostrarMensagem();
    atualizarControles();
  }
}
function montarEventos(eventos) {
  const linhas = document.createDocumentFragment();
  for (const evento of eventos) {
    const linha = document.createElement("tr");
    const quando = document.createElement("td");
    const data = new Date(evento.horario);
    quando.textContent = formatoData.format(data);
    const tipo = document.createElement("td");
    tipo.className = "evento";
    tipo.dataset.tipo = evento.evento;
    tipo.textContent = nomes[evento.evento] ?? evento.evento;
    const total = document.createElement("td");
    total.textContent = formatoNumero.format(evento.ocupacao);
    linha.append(quando, tipo, total);
    linhas.append(linha);
  }
  el.eventos.replaceChildren(linhas);
  el.eventosVazios.hidden = eventos.length > 0;
}

function desenharFluxo() {
  el.graficoVazio.hidden = pontos.length > 0;
  const { width: largura, height: altura } = el.grafico.getBoundingClientRect();
  if (!largura || !altura) return;
  const escala = Math.min(window.devicePixelRatio || 1, 2);
  el.grafico.width = Math.round(largura * escala);
  el.grafico.height = Math.round(altura * escala);
  const ctx = el.grafico.getContext("2d");
  ctx.scale(escala, escala);

  const maximo = Math.max(4, Math.ceil(Math.max(...pontos, 0) / 4) * 4);
  const digitos = String(maximo).length;
  const esquerda = Math.max(36, digitos * 7 + 10);
  const direita = largura - 12;
  const topo = 12;
  const base = altura - 15;
  const y = (valor) => base - (valor / maximo) * (base - topo);
  ctx.font = "11px monospace";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";

  for (const valor of [0, maximo / 2, maximo]) {
    const alturaLinha = y(valor);
    ctx.beginPath();
    ctx.moveTo(esquerda, alturaLinha);
    ctx.lineTo(direita, alturaLinha);
    ctx.strokeStyle = "#35423f";
    ctx.lineWidth = 1;
    ctx.stroke();
    if (pontos.length) {
      ctx.fillStyle = "#a5b4af";
      ctx.fillText(String(valor), esquerda - 8, alturaLinha);
    }
  }

  if (!pontos.length) {
    el.grafico.setAttribute("aria-label", "Gráfico de ocupação sem passagens registradas");
    return;
  }

  const x = (indice) => pontos.length === 1
    ? (esquerda + direita) / 2
    : esquerda + (indice / (pontos.length - 1)) * (direita - esquerda);

  ctx.beginPath();
  pontos.forEach((valor, i) => i === 0 ? ctx.moveTo(x(i), y(valor)) : ctx.lineTo(x(i), y(valor)));
  ctx.strokeStyle = "#b9f2bd";
  ctx.lineWidth = 2.5;
  ctx.lineJoin = "round";
  ctx.stroke();

  for (const [i, valor] of pontos.entries()) {
    ctx.beginPath();
    ctx.arc(x(i), y(valor), i === pontos.length - 1 ? 4 : 2.4, 0, Math.PI * 2);
    ctx.fillStyle = "#b9f2bd";
    ctx.fill();
  }
  el.grafico.setAttribute("aria-label", "Ocupação nas últimas passagens: " + pontos.join(", "));
}

function baixarCsv() {
  const cabecalho = "data_hora,evento,entradas,saidas,ocupacao,alarme";
  const linhas = [...eventos].reverse().map(({ horario, evento, entradas, saidas, ocupacao, armado }) =>
    [horario, evento, entradas, saidas, ocupacao, armado ? 1 : 0].join(","));
  const arquivo = new Blob([[cabecalho, ...linhas].join("\r\n") + "\r\n"], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(arquivo);
  const link = document.createElement("a");
  link.href = url;
  link.download = "sima_eventos.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

if (!serialDisponivel) {
  erroConexao = "Para acessar a USB, abra este link no Chrome ou no Edge de um computador.";
}

el.conectar.addEventListener("click", mudarConexao);
el.exportar.addEventListener("click", baixarCsv);
new ResizeObserver(desenharFluxo).observe(el.grafico);
setInterval(mostrarConexao, 1000);
mostrarHistorico();
mostrarConexao();
mostrarMensagem();
atualizarControles();
