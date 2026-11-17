const EVENTOS = new Set(["INICIO", "STATUS", "ENTRADA", "SAIDA", "ALARME_ON", "ALARME_OFF"]);
const UINT32_MAX = 4_294_967_295;
const LIMITE_LINHA = 256;

export function interpretarLinha(linha, horario = new Date().toISOString()) {
  const [prefixo, evento, entrada, saida, ocupada, alarme, ...extras] = linha.trim().split(",");
  if (prefixo !== "SIMA" || !EVENTOS.has(evento) || extras.length || !["0", "1"].includes(alarme)) {
    return null;
  }
  const numeros = [entrada, saida, ocupada];
  if (!numeros.every((valor) => /^\d{1,10}$/.test(valor) && Number(valor) <= UINT32_MAX)) {
    return null;
  }
  const [entradas, saidas, ocupacao] = numeros.map(Number);
  return { horario, evento, entradas, saidas, ocupacao, armado: alarme === "1" };
}

export async function lerQuadrosSima(leitor, receber) {
  const decoder = new TextDecoder();
  let pendente = "";
  while (true) {
    const { value, done } = await leitor.read();
    if (done) return;
    const linhas = (pendente + decoder.decode(value, { stream: true })).split("\n");
    pendente = linhas.pop();
    if (pendente.length > LIMITE_LINHA) pendente = "";

    for (const linha of linhas) {
      if (linha.length <= LIMITE_LINHA) {
        const leitura = interpretarLinha(linha);
        if (leitura) receber(leitura);
      }
    }
  }
}
