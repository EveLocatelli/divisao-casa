/* Importação da fatura do cartão.
 * Recebe o TEXTO já extraído do PDF e devolve os lançamentos separados por cartão/titular.
 * Funções puras (sem DOM), para poder testar em Node.
 *
 * Formato esperado (Itaú e similares):
 *   "Lançamentos no cartão (final 7227) NOME DO TITULAR(final 1586)"  -> inicia a seção do cartão 1586
 *   "10/02 ESTABELECIMENTO 10/10 200,00"                            -> lançamento (valor na mesma linha)
 *   "30/09 ESTABELECIMENTO 02/02"  + linha seguinte "77,50"          -> valor na linha de baixo
 *   "- 0,01" / "DESC ANTECIPA PARCELAS - 0,37"                        -> crédito (ignorado na importação)
 *   "2.043,86" logo após um cabeçalho                                -> subtotal da seção anterior
 *   "Compras parceladas - próximas faturas" ... "Total para próximas faturas" -> ignorado
 */

const VALOR_SRC = '(?:R\\$\\s*)?-?\\s?\\d{1,3}(?:\\.\\d{3})*,\\d{2}-?';
const VALOR_FIM = new RegExp('(' + VALOR_SRC + ')\\s*$');
const SO_VALOR = new RegExp('^' + VALOR_SRC + '$');
const FINAL_RE = /\(final\s*(\d{4})\)/gi;
const PARCELA_RE = /(?<!\d)(\d{1,2})\/(\d{1,2})(?!\d)/g;

function brToNumber(txt) {
  const neg = /-/.test(txt);
  const digits = String(txt).replace(/[^\d,]/g, '').replace(',', '.');
  const v = parseFloat(digits) || 0;
  return { value: neg ? -v : v, neg };
}

function normName(s) {
  return String(s).toUpperCase().replace(/\s+/g, ' ').trim();
}

// separa "P 02/10" (ou "IM10/10") do nome do estabelecimento
function separaParcela(texto) {
  let achado = null;
  for (const m of texto.matchAll(PARCELA_RE)) {
    const n = Number(m[1]), tot = Number(m[2]);
    if (n >= 1 && tot >= 2 && n <= tot) achado = { idx: m.index, len: m[0].length, n, total: tot };
  }
  if (!achado) return { merchant: texto.replace(/\s+/g, ' ').trim(), inst: null };
  const merchant = (texto.slice(0, achado.idx) + ' ' + texto.slice(achado.idx + achado.len)).replace(/\s+/g, ' ').trim();
  return { merchant, inst: { n: achado.n, total: achado.total } };
}


/* Agrupa os trechos do PDF em linhas visuais, por coluna e altura.
 * item = { page, width, x, y, text }  (x/y em pontos; width = largura da página)
 * A fatura do Itaú tem duas colunas por página: sem separar por coluna, valores caem em linhas erradas.
 */
function montaLinhas(itens, tolerancia = 6) {
  const comColuna = itens
    .filter((it) => it.text && it.text.trim())
    .map((it) => ({ ...it, col: it.x >= it.width * 0.59 ? 1 : 0 }));
  comColuna.sort((a, b) => a.page - b.page || a.col - b.col || b.y - a.y || a.x - b.x);

  const linhas = [];
  let atual = null;
  for (const it of comColuna) {
    const mesmaLinha = atual && atual.page === it.page && atual.col === it.col && Math.abs(atual.y - it.y) <= tolerancia;
    if (mesmaLinha) {
      atual.partes.push(it);
    } else {
      atual = { page: it.page, col: it.col, y: it.y, partes: [it] };
      linhas.push(atual);
    }
  }
  return linhas.map((l) => l.partes.sort((a, b) => a.x - b.x).map((p) => p.text.trim()).join(' ').replace(/\s+/g, ' ').trim());
}

function parseFaturaItens(itens) {
  return parseFaturaText(montaLinhas(itens).join('\n'));
}

function parseFaturaText(text) {
  const lines = String(text)
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const sections = [];
  let totalInformado = null;   // "Total dos lançamentos atuais", usado para conferir a soma
  const naoLidas = [];
  let cur = null;          // seção atual
  let anterior = null;     // seção que acabou de fechar (o subtotal dela costuma vir logo após o cabeçalho)
  let futuro = false;      // bloco "Compras parceladas - próximas faturas"
  let futurasIgnoradas = 0;
  let pendente = null;     // lançamento sem valor, esperando a linha de valor
  let logoAposCabecalho = false;

  const fechaPendente = () => {
    if (pendente) { naoLidas.push(pendente.raw); pendente = null; }
  };

  const adiciona = (it) => {
    if (!cur) { naoLidas.push(it.raw); return; }
    const sep = separaParcela(it.rest);
    const v = brToNumber(it.valTxt);
    cur.items.push({
      date: it.date,
      merchant: sep.merchant,
      inst: sep.inst,
      amount: Math.abs(v.value),
      credit: v.neg,
      raw: it.raw,
    });
  };

  for (let line of lines) {
    // o fim dos lançamentos atuais: depois disso vem só a tabela de parcelas futuras e textos da fatura
    if (/total dos lan[çc]amentos atuais/i.test(line)) {
      const v = line.match(VALOR_FIM);
      if (v) totalInformado = brToNumber(v[1]).value;
      fechaPendente();
      break;
    }
    // bloco de parcelas futuras: já é lido pela tabela da própria fatura, não entra na importação
    if ((/pr[oó]ximas faturas/i.test(line) || /compras parceladas/i.test(line)) && !/^total/i.test(line)) { futuro = true; fechaPendente(); continue; }
    if (/total para pr[oó]ximas/i.test(line)) { futuro = false; continue; }
    if (futuro) { if (/^\d{2}\/\d{2}\s/.test(line)) futurasIgnoradas++; continue; }

    if (/^DATA\s+ESTABELECIMENTO/i.test(line)) continue;

    // cabeçalhos de seção: "... (final XXXX)" com ou sem nome do titular
    const finais = [...line.matchAll(FINAL_RE)];
    if (finais.length && !/^\d{2}\/\d{2}\s/.test(line)) {
      fechaPendente();
      const ultimo = finais[finais.length - 1];
      const anteriorFim = finais.length > 1 ? finais[finais.length - 2].index + finais[finais.length - 2][0].length : 0;
      // o nome do titular é a sequência de palavras em MAIÚSCULAS no fim do trecho.
      // Rótulos como "Lançamentos no cartão" (que o pdf.js pode trazer com espaços: "cart ã o") não entram.
      const trecho = line.slice(anteriorFim, ultimo.index);
      const nomeMatch = trecho.match(/([A-ZÀ-Ú]{2,}(?:\s+[A-ZÀ-Ú]{1,})*)\s*$/);
      let nome = nomeMatch ? nomeMatch[1].trim() : '';
      // cabeçalho só com subtotal, ex.: "Lançamentos no cartão (final 9143) 199,70"
      const subMatch = line.match(VALOR_FIM);
      if (!nome || !/[A-Za-zÀ-ú]/.test(nome)) {
        if (cur && subMatch) cur.subtotal = brToNumber(subMatch[1]).value;
        anterior = cur;
        cur = null;
        logoAposCabecalho = false;
        continue;
      }
      // novo titular: o subtotal da seção que acabou aparece na linha seguinte
      anterior = cur;
      cur = { card: ultimo[1], holder: nome, holderKey: normName(nome), items: [], subtotal: undefined };
      sections.push(cur);
      logoAposCabecalho = true;
      continue;
    }

    // lançamento: data no início da linha (ignora o prefixo "Lançamentos: compras e saques")
    const semPrefixo = line.replace(/^Lançamentos:?\s*compras e saques\s*/i, '');
    const tm = semPrefixo.match(/^(\d{2}\/\d{2})(?:\/\d{2,4})?\s+(.*)$/);
    if (tm) {
      fechaPendente();
      let rest = tm[2];
      const mv = rest.match(VALOR_FIM);
      const it = { date: tm[1], rest, valTxt: null, raw: line };
      if (mv) {
        it.valTxt = mv[1];
        it.rest = rest.slice(0, mv.index).trim();
        adiciona(it);
      } else {
        pendente = it;
      }
      logoAposCabecalho = false;
      continue;
    }

    // linha só com valor
    if (SO_VALOR.test(line)) {
      if (pendente) {
        pendente.valTxt = line;
        adiciona(pendente);
        pendente = null;
      } else if (logoAposCabecalho && anterior && anterior.subtotal === undefined) {
        anterior.subtotal = brToNumber(line).value;
      }
      logoAposCabecalho = false;
      continue;
    }

    // repasse de IOF das compras internacionais: faz parte do total da fatura
    const iof = line.match(/^Repasse de IOF em R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})$/i);
    if (iof && cur) {
      const data = cur.items.length ? cur.items[cur.items.length - 1].date : '';
      cur.items.push({ date: data, merchant: 'Repasse de IOF (internacional)', inst: null, amount: brToNumber(iof[1]).value, credit: false, raw: line });
      logoAposCabecalho = false;
      continue;
    }

    // demais linhas (estabelecimento, categoria, cidade, avisos) não trazem valor: ignoradas
    logoAposCabecalho = false;
  }
  fechaPendente();

  return { sections, naoLidas, futurasIgnoradas, totalInformado };
}

/* Resumo para conferência: soma das linhas x subtotal informado pelo PDF, por seção */
function conferir(parsed) {
  return parsed.sections.map((s) => {
    const soma = s.items.reduce((a, it) => a + (it.credit ? -it.amount : it.amount), 0);
    const soma2 = Math.round(soma * 100) / 100;
    return {
      holder: s.holder,
      card: s.card,
      count: s.items.length,
      soma: soma2,
      subtotal: s.subtotal,
      ok: s.subtotal === undefined ? null : Math.abs(soma2 - s.subtotal) < 0.01,
    };
  });
}

/* Chave para não duplicar ao importar a mesma fatura ou a mesma parcela de outra fatura */
function chaveParcela(it, holderKey) {
  return `P|${normName(it.merchant)}|${it.inst.total}|${it.inst.n}|${it.date}|${holderKey}`;
}
function chaveUnica(it, holderKey) {
  return `S|${normName(it.merchant)}|${it.date}|${it.amount.toFixed(2)}|${holderKey}`;
}

/* Lista o que será importado, sem alterar nada */
function planejaImportacao(parsed, expenses, month, holderOwners, cardOwners = {}) {
  const plano = [];
  const contaExistente = {};
  expenses.forEach((e) => {
    if (e.importKey && e.month === month) contaExistente[e.importKey] = (contaExistente[e.importKey] || 0) + 1;
  });
  const parcelasExistentes = new Set(expenses.filter((e) => e.importKey && e.inst).map((e) => e.importKey));
  const contaArquivo = {};

  parsed.sections.forEach((s) => {
    const owner = cardOwners[s.card] || holderOwners[s.holderKey] || 'eu';
    s.items.forEach((it) => {
      if (it.inst) {
        const key = chaveParcela(it, s.holderKey);
        if (parcelasExistentes.has(key)) { plano.push({ status: 'ja', it, s, owner, key }); return; }
        plano.push({ status: 'novo', it, s, owner, key });
        return;
      }
      const key = chaveUnica(it, s.holderKey);
      contaArquivo[key] = (contaArquivo[key] || 0) + 1;
      const jaTem = contaExistente[key] || 0;
      const status = contaArquivo[key] <= jaTem ? 'ja' : 'novo';
      plano.push({ status, it, s, owner, key });
    });
  });
  return plano;
}

const CATEGORIAS_PALAVRAS = [
  [/farmac|drogaria|droga|pague ?menos|ultrafarma|raia|miyafarma|clinica|hospital|laborat/i, 'saude'],
  [/mercad|carrefour|supermerc|best market|assai|atacad|hortifruti|pao de acucar|minimercado|mercadinho/i, 'mercado'],
  [/ifood|99food|ifd\*|restaur|cafe|lanch|pizza|burger|padaria|panific|doceria|outback|quiosque|pastel|grao gourmet/i, 'restaurante'],
  [/uber|posto|auto posto|sem\*parar|estacion|park|combust/i, 'transporte'],
  [/netflix|spotify|hbo|disney|cinema|ingresso|tiktok|amazon.*prime/i, 'entret'],
  [/apple|google|microsoft|adobe|icloud|openai|anthropic|claude|vivo|shopee|shein/i, 'apps'],
];
function guessCategoria(merchant) {
  const hit = CATEGORIAS_PALAVRAS.find(([re]) => re.test(merchant));
  return hit ? hit[1] : 'outros';
}

if (typeof module !== 'undefined') {
  module.exports = { parseFaturaText, parseFaturaItens, montaLinhas, conferir, planejaImportacao, guessCategoria, brToNumber };
}
