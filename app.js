/* Protótipo: divisão de contas da casa, fatura do cartão e saldo por pessoa.
 * Tudo roda no navegador (localStorage). Sem backend, sem dependências.
 */

const STORE_KEY = 'divisao-casa-proto-v1';

const CATS = [
  { id: 'casa',        label: 'Casa',               color: '#F4A6A6' },
  { id: 'mercado',     label: 'Mercado',            color: '#FFC98B' },
  { id: 'entret',      label: 'Entretenimento',     color: '#C3B3F2' },
  { id: 'apps',        label: 'Apps e assinaturas', color: '#9FE3C8' },
  { id: 'transporte',  label: 'Transporte',         color: '#A9D4F5' },
  { id: 'saude',       label: 'Saúde',              color: '#FFB8DC' },
  { id: 'restaurante', label: 'Restaurantes',       color: '#FFE08A' },
  { id: 'outros',      label: 'Outros',             color: '#C9C9D6' },
];

const SEED_MONTHS = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];

/* ---------- utilidades ---------- */
const PALETA_NOVAS = ['#F7C6E0', '#BDE0FE', '#CDEAC0', '#FCD5B5', '#D7C9F7', '#FFF1A8'];
const todasCategorias = () => [...CATS, ...((state && state.customCats) || [])];
const catOf = (id) => todasCategorias().find((c) => c.id === id) || CATS[CATS.length - 1];
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const fmt = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const uid = () => Math.random().toString(36).slice(2, 9);
const todayISO = () => new Date().toISOString().slice(0, 10);
const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function parseMoney(s) {
  let t = String(s ?? '').trim();
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  return r2(Number(t)) || 0;
}

function shiftMonth(m, delta) {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(m) {
  const [y, mo] = m.split('-').map(Number);
  const s = new Date(y, mo - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function monthShort(m) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo - 1, 1).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
}

/* ---------- modelo ----------
 * expense = { id, source: 'conta' | 'fatura', month, title, category, amount, paid,
 *             participants: [{ id, fixed? }] }
 *  - sem participantes  => tudo é seu
 *  - participante com `fixed` => paga esse valor fixo
 *  - participante sem `fixed` => divide por igual (entre os sem fixo e você)
 *  - o que sobra depois dos fixos é dividido por igual entre os "por igual" e você
 *
 * payment = { id, personId, amount, date, note }  => a pessoa pagou você
 */
function seedState() {
  const people = [
    { id: 'casa', name: 'Colega de casa' },
    { id: 'adic', name: 'Adicional do cartão' },
    { id: 'ana', name: 'Ana' },
    { id: 'bia', name: 'Bia' },
    { id: 'carla', name: 'Carla' },
    { id: 'duda', name: 'Duda' },
  ];
  const expenses = [];
  const add = (o) => expenses.push({ id: uid(), paid: false, ...o });

  SEED_MONTHS.forEach((m, i) => {
    const past = m !== '2026-11';
    add({ source: 'conta', month: m, paid: past, title: 'Água', category: 'casa', amount: 110 + i * 4, participants: [{ id: 'casa' }] });
    add({ source: 'conta', month: m, paid: past, title: 'Luz', category: 'casa', amount: 250 + i * 12, participants: [{ id: 'casa' }] });
    add({ source: 'conta', month: m, paid: past, title: 'Condomínio', category: 'casa', amount: 600, participants: [{ id: 'casa', fixed: 100 }] });
    add({ source: 'conta', month: m, paid: past, title: 'Internet', category: 'casa', amount: 110, participants: [{ id: 'casa' }] });

    add({ source: 'fatura', month: m, paid: past, title: 'Netflix', category: 'entret', amount: 55.9, participants: [] });
    add({ source: 'fatura', month: m, paid: past, title: 'Spotify', category: 'apps', amount: 21.9, participants: [] });
    add({ source: 'fatura', month: m, paid: past, title: 'Mercado', category: 'mercado', amount: 360 + i * 15, participants: [{ id: 'casa' }] });
    add({ source: 'fatura', month: m, paid: past, title: 'Farmácia', category: 'saude', amount: 89.5, participants: [{ id: 'adic', fixed: 89.5 }] });
    add({ source: 'fatura', month: m, paid: past, title: 'Jantar com as meninas', category: 'restaurante', amount: 480, participants: ['ana', 'bia', 'carla', 'duda'].map((id) => ({ id })) });
    add({ source: 'fatura', month: m, paid: past, title: 'Uber', category: 'transporte', amount: 38 + i * 2, participants: [] });
    add({ source: 'fatura', month: m, paid: past, title: 'iFood', category: 'restaurante', amount: 75, participants: [{ id: 'adic', fixed: 75 }] });
    add({ source: 'fatura', month: m, paid: past, title: 'Academia', category: 'saude', amount: 120, participants: [] });
  });

  // exemplo de divisão mista: a adicional paga um valor fixo e o resto é dividido com a Ana
  add({ source: 'fatura', month: '2026-11', paid: false, title: 'Presente da Bia', category: 'outros', amount: 300, participants: [{ id: 'adic', fixed: 50 }, { id: 'ana' }] });

  const payments = [
    { id: uid(), personId: 'ana', amount: 96, date: '2026-07-10', note: 'Jantar de junho' },
    { id: uid(), personId: 'casa', amount: 500, date: '2026-10-05', note: 'Acerto de setembro' },
  ];

  return { people, expenses, payments };
}

function loadState() {
  let s = null;
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) s = JSON.parse(raw);
  } catch (_) { /* ignora */ }
  if (!s) return seedState();
  // migração: dados antigos do protótipo podem não ter estes campos
  s.payments = s.payments || [];
  s.expenses.forEach((e) => { if (e.paid === undefined) e.paid = false; });
  return s;
}

let state = loadState();
const save = () => localStorage.setItem(STORE_KEY, JSON.stringify(state));

/* ---------- cálculos ---------- */
// quanto cada pessoa deve neste lançamento
// Reparte o valor em centavos exatos. O que sobra de centavo vai para uma pessoa só
// (por padrão, você; pode ser trocado na tela). Assim a soma sempre fecha.
function dividePartes({ amount, fixedSum, meFixed, autoIds, meAuto, centavoPara }) {
  const restC = Math.round((amount - fixedSum - (meFixed || 0)) * 100);
  const grupo = [...autoIds, ...(meAuto ? ['me'] : [])];
  const out = {};
  if (!grupo.length) return { out, restC, grupo, dono: null, extraC: 0 };
  const base = Math.floor(restC / grupo.length);
  const extraC = restC - base * grupo.length;
  grupo.forEach((k) => (out[k] = base));
  // padrão: o centavo vai para a outra pessoa do grupo (não para você); pode ser trocado na tela
  const outraPessoa = grupo.find((k) => k !== 'me');
  const dono = grupo.includes(centavoPara) ? centavoPara : (outraPessoa || 'me');
  out[dono] += extraC;
  Object.keys(out).forEach((k) => (out[k] = out[k] / 100));
  return { out, restC, grupo, dono, extraC };
}

function shareMap(e) {
  const map = {};
  const ps = e.participants || [];
  if (!ps.length) return map;
  const fixedPs = ps.filter((p) => p.fixed !== undefined && p.fixed !== null);
  const eqPs = ps.filter((p) => p.fixed === undefined || p.fixed === null);
  fixedPs.forEach((p) => (map[p.id] = r2(p.fixed)));
  const meFixo = e.meFixed !== undefined && e.meFixed !== null;
  const fixedSum = fixedPs.reduce((a, p) => a + r2(p.fixed), 0);
  const { out } = dividePartes({
    amount: e.amount, fixedSum, meFixed: meFixo ? e.meFixed : 0,
    autoIds: eqPs.map((p) => p.id), meAuto: !meFixo, centavoPara: e.centavoPara,
  });
  eqPs.forEach((p) => (map[p.id] = out[p.id]));
  return map;
}

const mineOf = (e) => {
  if (e.reembolsoDe) return r2(e.minhaParte || 0); // cartão de outra pessoa: só a parte que é minha
  return r2(e.amount - Object.values(shareMap(e)).reduce((a, b) => a + b, 0));
};
const personName = (id) => (state.people.find((p) => p.id === id) || { name: 'Pessoa removida' }).name;
const expensesOf = (m) => state.expenses.filter((e) => e.month === m);

// saldo acumulado: positivo = a pessoa te deve; negativo = você deve a ela
function balances() {
  const owed = {};
  state.expenses.forEach((e) => {
    Object.entries(shareMap(e)).forEach(([id, v]) => (owed[id] = r2((owed[id] || 0) + v)));
  });
  const received = {};
  state.payments.filter((p) => p.kind !== 'fatura').forEach((p) => (received[p.personId] = r2((received[p.personId] || 0) + p.amount)));
  // gasto no cartão dela que ela divide comigo: eu devo minha parte a ela
  state.expenses.forEach((e) => {
    if (e.reembolsoDe && e.minhaParte) owed[e.reembolsoDe] = r2((owed[e.reembolsoDe] || 0) - e.minhaParte);
  });
  const bal = {};
  state.people.forEach((p) => (bal[p.id] = r2((owed[p.id] || 0) - (received[p.id] || 0))));
  return bal;
}

// fatura do cartão de uma pessoa (os gastos no cartão dela): quanto ela ainda deve no mês
function cartaoPendente(personId, month) {
  const devido = state.expenses
    .filter((e) => e.reembolsoDe === personId && e.month === month)
    .reduce((a, e) => a + e.amount, 0);
  const pago = state.payments
    .filter((p) => p.kind === 'fatura' && p.personId === personId && p.month === month)
    .reduce((a, p) => a + p.amount, 0);
  return r2(devido - pago);
}

function mesesComCartao(personId) {
  return [...new Set(state.expenses.filter((e) => e.reembolsoDe === personId).map((e) => e.month))].sort();
}

function summarize(list) {
  let total = 0, mine = 0, contas = 0, fatura = 0, pago = 0;
  list.forEach((e) => {
    total += e.amount;
    mine += mineOf(e);
    if (e.source === 'conta') contas += e.amount; else fatura += e.amount;
    if (e.paid) pago += e.amount;
  });
  return { total: r2(total), mine: r2(mine), contas: r2(contas), fatura: r2(fatura), pago: r2(pago), falta: r2(total - pago) };
}

function participantsLabel(e) {
  if (e.reembolsoDe) return `cartão de ${personName(e.reembolsoDe).split(' ')[0]} · ela paga a fatura`;
  if (!e.participants.length) return 'Só seu';
  return e.participants.map((p) => {
    const nome = personName(p.id).split(' ')[0];
    return p.fixed !== undefined && p.fixed !== null ? `${nome} ${fmt(p.fixed)}` : `${nome} igual`;
  }).join(' · ');
}

/* ---------- estado de tela ---------- */
const ui = { month: '2026-11', tab: 'home', lancSub: 'conta', chartMode: 'total', draft: null, pdraft: null, idraft: null, fatFiltro: 'todos', fatStatus: 'todos', fatOrdem: 'data' };
state.holderOwners = state.holderOwners || {};
state.cardOwners = state.cardOwners || {};

/* ---------- render: início ---------- */
function renderHome() {
  const list = expensesOf(ui.month);
  const s = summarize(list);
  const bal = balances();
  const devendo = state.people.filter((p) => bal[p.id] > 0.009).sort((a, b) => bal[b.id] - bal[a.id]);
  const aReceber = r2(devendo.reduce((a, p) => a + bal[p.id], 0));
  const eVoce = state.people.filter((p) => bal[p.id] < -0.009);
  const recentes = list.slice(-4).reverse();

  return `
    <h1>Oi! 👋</h1>
    <p class="sub">Resumo de ${monthLabel(ui.month).toLowerCase()}</p>

    <div class="hero">
      <small>Total do mês</small>
      <div class="big">${fmt(s.total)}</div>
      <div class="hint">Pago ${fmt(s.pago)} · Falta pagar ${fmt(s.falta)}</div>
    </div>

    <div class="grid" style="margin-top:12px">
      <div class="stat lav"><span class="ico">🧾</span><div><small>Meu gasto no mês</small><strong>${fmt(s.mine)}</strong></div></div>
      <div class="stat mint"><span class="ico">💸</span><div><small>Te devem (saldo)</small><strong>${fmt(aReceber)}</strong></div></div>
    </div>

    <h2>Saldos <button class="link" data-tab="people">ver todos</button></h2>
    <div class="card-list">
      ${devendo.length || eVoce.length
        ? [...devendo.map((p) => saldoItem(p, bal[p.id], 'te deve')), ...eVoce.map((p) => saldoItem(p, bal[p.id], 'você deve'))].join('')
        : '<div class="empty">Ninguém com saldo em aberto 🌸</div>'}
    </div>

    ${(() => {
      const cartoes = state.people.map((p) => ({ p, v: cartaoPendente(p.id, ui.month) })).filter((x) => x.v > 0.009);
      if (!cartoes.length) return '';
      return `<h2>Faturas de cartão deste mês</h2>
        <div class="card-list">
          ${cartoes.map(({ p, v }) => `
            <div class="item">
              <div class="dot" style="background:var(--lav)">${esc(initials(p.name))}</div>
              <div class="info"><b>${esc(p.name)}</b><span>fatura do cartão</span></div>
              <div class="amt"><b>${fmt(v)}</b></div>
            </div>`).join('')}
        </div>`;
    })()}

    <h2>Últimos lançamentos</h2>
    <div class="card-list">
      ${recentes.length ? recentes.map(itemHTML).join('') : '<div class="empty">Nenhum lançamento neste mês.</div>'}
    </div>
  `;
}

function saldoItem(p, valor, legenda) {
  return `
    <div class="item">
      <div class="dot" style="background:${valor > 0 ? 'var(--pink)' : 'var(--lav)'}">${esc(initials(p.name))}</div>
      <div class="info"><b>${esc(p.name)}</b><span>${legenda}</span></div>
      <div class="amt"><b>${fmt(Math.abs(valor))}</b></div>
    </div>`;
}

// dono do lançamento: o titular do cartão (se veio de fatura importada) ou você
function donoDoLancamento(e) {
  return (e.card && state.cardOwners[e.card]) || (e.holder && state.holderOwners[e.holder]) || 'eu';
}
function donoOk(e, filtro) {
  return filtro === 'todos' || donoDoLancamento(e) === filtro;
}

// data para ordenar: a data da compra; se não tiver, o começo do mês da fatura
function dataDaCompra(e) {
  if (e.data) return e.data;
  if (e.purchaseDate) return isoDeDiaMes(e.purchaseDate, e.month);
  return `${e.month}-01`;
}

function comparadorFatura(a, b) {
  switch (ui.fatOrdem) {
    case 'recente': return dataDaCompra(b).localeCompare(dataDaCompra(a));
    case 'revisados': return (b.revisado ? 1 : 0) - (a.revisado ? 1 : 0) || dataDaCompra(a).localeCompare(dataDaCompra(b));
    case 'naorevisados': return (a.revisado ? 1 : 0) - (b.revisado ? 1 : 0) || dataDaCompra(a).localeCompare(dataDaCompra(b));
    default: return dataDaCompra(a).localeCompare(dataDaCompra(b));
  }
}

function controlesRevisadoHTML() {
  return `<div class="chips" style="margin-bottom:8px">
    ${[['todos', 'Todos'], ['revisados', 'Revisados'], ['nao', 'Não revisados']].map(([id, label]) =>
      `<button class="chip ${ui.fatStatus === id ? 'on' : ''}" data-fstatus="${id}">${label}</button>`).join('')}
  </div>
  <label class="field" style="margin-bottom:12px">Ordenar por
    <select data-ford>
      <option value="data" ${ui.fatOrdem === 'data' ? 'selected' : ''}>Data da compra (mais antiga primeiro)</option>
      <option value="recente" ${ui.fatOrdem === 'recente' ? 'selected' : ''}>Data da compra (mais recente primeiro)</option>
      <option value="revisados" ${ui.fatOrdem === 'revisados' ? 'selected' : ''}>Revisados primeiro</option>
      <option value="naorevisados" ${ui.fatOrdem === 'naorevisados' ? 'selected' : ''}>Não revisados primeiro</option>
    </select>
  </label>`;
}

/* ---------- render: lançamentos ---------- */
// nome do lançamento; se for parcela, mostra "· 7/12"
// "28/10" da fatura -> "2026-10-28"; se a compra for de mês posterior ao da fatura, é do ano anterior
function isoDeDiaMes(ddmm, mesFatura) {
  const [dd, mm] = String(ddmm).split('/');
  const [y, m] = mesFatura.split('-').map(Number);
  const ano = Number(mm) > m ? y - 1 : y;
  return `${ano}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

function tituloComParcela(e) {
  const base = e.local || e.title;
  return e.inst ? `${base} · ${e.inst.n}/${e.inst.total}` : base;
}

function itemHTML(e) {
  const cat = catOf(e.category);
  const mine = mineOf(e);
  return `
    <button class="item ${e.revisado ? 'revisado' : ''}" data-open="${e.id}">
      <div class="dot" style="background:${cat.color};color:#2B2B3A">${esc(e.title.charAt(0).toUpperCase())}</div>
      <div class="info">
        <b>${esc(tituloComParcela(e))}</b>
        <span>${esc(cat.label)} · ${esc(participantsLabel(e))} ${e.paid ? '<em class="pill">pago</em>' : ''} ${e.revisado ? '<em class="pill">✓ revisado</em>' : ''}</span>
      </div>
      <div class="amt">
        <b>${fmt(e.amount)}</b>
        <span class="${mine === e.amount ? 'neutral' : ''}">sua parte ${fmt(mine)}</span>
      </div>
    </button>`;
}

function renderLancamentos() {
  const isConta = ui.lancSub === 'conta';
  const base = expensesOf(ui.month).filter((e) => e.source === ui.lancSub);
  let list = base.filter((e) => donoOk(e, ui.fatFiltro));
  if (!isConta) {
    if (ui.fatStatus === 'revisados') list = list.filter((e) => e.revisado);
    if (ui.fatStatus === 'nao') list = list.filter((e) => !e.revisado);
    list = [...list].sort(comparadorFatura);
  }
  const s = summarize(list);
  const todasPagas = list.length > 0 && list.every((e) => e.paid);
  const nomeGrupo = isConta ? 'Contas da casa' : 'Fatura do cartão';
  const revisados = list.filter((e) => e.revisado).length;
  const addLabel = isConta ? 'nenhuma conta' : 'nenhum gasto';
  const novo = isConta ? '+ Nova conta' : '+ Novo gasto';

  return `
    <h1>Lançamentos</h1>
    <p class="sub">${nomeGrupo} · total ${fmt(s.total)} · pago ${fmt(s.pago)}${list.length ? ` · ${revisados} de ${list.length} revisados` : ''}</p>

    <div class="seg">
      <button data-sub="conta" class="${isConta ? 'on' : ''}">Contas da casa</button>
      <button data-sub="fatura" class="${!isConta ? 'on' : ''}">Fatura</button>
    </div>

    ${!isConta ? filtroFaturaHTML(base) : ''}
    ${!isConta ? controlesRevisadoHTML() : ''}

    ${list.length ? `<button class="btn soft" data-markgroup="${ui.lancSub}" data-value="${todasPagas ? '0' : '1'}">${todasPagas ? 'Desmarcar tudo como não pago' : (isConta ? 'Marcar contas do mês como pagas' : 'Marcar fatura do mês como paga')}</button>` : ''}
    ${!isConta ? '<button class="btn soft" data-import>📄 Importar fatura (PDF)</button>' : ''}

    <div class="card-list" style="margin-top:12px">
      ${list.length ? list.map(itemHTML).join('') : `<div class="empty">Ainda ${addLabel} neste mês. Toque em + para adicionar.</div>`}
    </div>

    <button class="fab" data-new="${ui.lancSub}">${novo}</button>
  `;
}

function filtroFaturaHTML(base) {
  const donos = [...new Set(base.map(donoDoLancamento))];
  const opcoes = [{ id: 'todos', label: 'Todos' }];
  if (donos.includes('eu')) opcoes.push({ id: 'eu', label: 'Meu cartão' });
  donos.filter((d) => d !== 'eu').forEach((id) => opcoes.push({ id, label: `Cartão de ${personName(id)}` }));
  return `<div class="chips" style="margin-bottom:8px">
    ${opcoes.map((o) => `<button class="chip ${ui.fatFiltro === o.id ? 'on' : ''}" data-ffiltro="${esc(o.id)}">${esc(o.label)}</button>`).join('')}
  </div>`;
}

/* ---------- render: gráficos ---------- */
function renderCharts() {
  const list = expensesOf(ui.month);
  const byCat = {};
  list.forEach((e) => {
    const v = ui.chartMode === 'total' ? e.amount : mineOf(e);
    byCat[e.category] = r2((byCat[e.category] || 0) + v);
  });
  const rows = todasCategorias().map((c) => ({ ...c, value: byCat[c.id] || 0 })).filter((c) => c.value > 0).sort((a, b) => b.value - a.value);
  const sum = rows.reduce((a, b) => a + b.value, 0);
  const max = rows[0] ? rows[0].value : 1;

  const allMonths = [...new Set(state.expenses.map((e) => e.month))].sort().filter((m) => m <= ui.month).slice(-6);
  const series = allMonths.map((m) => {
    const s = summarize(expensesOf(m));
    return ui.chartMode === 'total' ? s.total : s.mine;
  });

  return `
    <h1>Gráficos</h1>
    <p class="sub">${ui.chartMode === 'total' ? 'Quanto saiu no total' : 'Quanto foi sua parte'}</p>

    <div class="seg">
      <button data-chart="total" class="${ui.chartMode === 'total' ? 'on' : ''}">Total</button>
      <button data-chart="mine" class="${ui.chartMode === 'mine' ? 'on' : ''}">Minha parte</button>
    </div>

    <h2>Por categoria</h2>
    <div class="bars">
      ${rows.length ? rows.map((r) => `
        <div class="bar-row">
          <div class="top-line"><b>${esc(r.label)}</b><span>${fmt(r.value)} · ${Math.round((r.value / sum) * 100)}%</span></div>
          <div class="track"><div class="fill" style="width:${(r.value / max) * 100}%;background:${r.color}"></div></div>
        </div>`).join('') : '<div class="empty">Sem dados neste mês.</div>'}
    </div>

    <h2>Evolução</h2>
    <div class="chart-card">${lineChartSVG(allMonths, series)}</div>
  `;
}

function lineChartSVG(months, values) {
  if (values.length < 2) return '<div class="empty">Precisa de pelo menos 2 meses para o gráfico de evolução.</div>';
  const W = 320, H = 170, PAD_X = 24, PAD_TOP = 26, PAD_BOTTOM = 26;
  const max = Math.max(...values) * 1.1 || 1;
  const step = (W - PAD_X * 2) / (values.length - 1);
  const pts = values.map((v, i) => ({
    x: PAD_X + i * step,
    y: H - PAD_BOTTOM - (v / max) * (H - PAD_TOP - PAD_BOTTOM),
    v,
  }));
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = `${d} L${pts[pts.length - 1].x},${H - PAD_BOTTOM} L${pts[0].x},${H - PAD_BOTTOM} Z`;
  return `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução mensal">
      <defs>
        <linearGradient id="g" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stop-color="#F4A6A6" stop-opacity=".45"/>
          <stop offset="100%" stop-color="#F4A6A6" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <path d="${area}" fill="url(#g)"/>
      <path d="${d}" fill="none" stroke="#E9807F" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      ${pts.map((p, i) => `
        <circle cx="${p.x}" cy="${p.y}" r="4.5" fill="#fff" stroke="#E9807F" stroke-width="2.5"/>
        <text x="${p.x}" y="${p.y - 10}" text-anchor="middle" font-size="10" fill="#2B2B3A">${Math.round(p.v)}</text>
        <text x="${p.x}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#9A9AAB">${monthShort(months[i])}</text>
      `).join('')}
    </svg>`;
}

/* ---------- render: pessoas ---------- */
function renderPeople() {
  const bal = balances();
  const pays = [...state.payments].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return `
    <h1>Pessoas</h1>
    <p class="sub">Saldo acumulado: quem te deve e quem você deve</p>

    <div class="card-list">
      ${state.people.map((p) => {
        const v = bal[p.id] || 0;
        const legenda = Math.abs(v) < 0.01 ? 'divisão em dia' : v > 0 ? `divisão: te deve ${fmt(v)}` : `divisão: você deve ${fmt(-v)}`;
        const cp = cartaoPendente(p.id, ui.month);
        const cartaoTxt = cp > 0.009 ? `<br><small>fatura do cartão de ${monthLabel(ui.month).toLowerCase()}: deve ${fmt(cp)}</small>` : '';
        return `
          <div class="person">
            <div class="avatar">${esc(initials(p.name))}</div>
            <div class="info"><b>${esc(p.name)}</b><span>${legenda}${cartaoTxt}</span></div>
            <div style="display:flex;flex-direction:column;gap:6px">
              <button class="chip" data-pay="${p.id}">+ pagamento</button>
              ${cp > 0.009 ? `<button class="chip on" data-payfatura="${p.id}">pagar fatura</button>` : ''}
            </div>
          </div>`;
      }).join('')}
    </div>

    <h2>Pagamentos recebidos</h2>
    <div class="card-list">
      ${pays.length ? pays.map((p) => `
        <div class="item">
          <div class="dot" style="background:var(--mint)">✓</div>
          <div class="info"><b>${esc(personName(p.personId))} · ${fmt(p.amount)}</b><span>${p.kind === 'fatura' ? 'fatura do cartão de ' + monthLabel(p.month).toLowerCase() : 'divisão de contas'} · ${formatDate(p.date)}${p.note ? ' · ' + esc(p.note) : ''}</span></div>
          <button class="icon-btn" data-pdel="${p.id}" aria-label="Excluir pagamento">×</button>
        </div>`).join('') : '<div class="empty">Nenhum pagamento registrado.</div>'}
    </div>

    <button class="btn soft" data-addperson>+ Adicionar pessoa</button>
    <button class="btn ghost" data-reset>Restaurar dados de exemplo</button>
    <button class="btn danger" data-zero>Apagar tudo (lançamentos, pagamentos e pessoas)</button>
  `;
}

function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

/* ---------- sheet: lançamento ---------- *
 * d.sel = { [personId]: null (divide por igual) | string (valor fixo, pode ser '') }
 */
function openEditor(id, source) {
  if (id) {
    const e = state.expenses.find((x) => x.id === id);
    if (!e) return;
    const sel = {};
    e.participants.forEach((p) => (sel[p.id] = p.fixed === undefined || p.fixed === null ? null : String(p.fixed)));
    const meVal = e.meFixed !== undefined && e.meFixed !== null ? String(e.meFixed) : null;
    ui.draft = { id: e.id, source: e.source, month: e.month, title: e.title, amount: String(e.amount), category: e.category, paid: !!e.paid, sel, meVal, inst: e.inst || null, centavoPara: e.centavoPara || 'me', local: e.local || '', origem: e.origem || null, revisado: !!e.revisado, reembolsoDe: e.reembolsoDe || null, minhaParte: e.minhaParte != null ? String(e.minhaParte) : null, data: e.data || (e.purchaseDate ? isoDeDiaMes(e.purchaseDate, e.month) : '') };
  } else {
    const src = source || ui.lancSub;
    ui.draft = { id: null, source: src, month: ui.month, title: '', amount: '', category: src === 'conta' ? 'casa' : 'outros', paid: false, sel: {}, meVal: null, local: '', origem: null, revisado: false, data: '' };
  }
  ui.pdraft = null;
  if (ui.draft) ui.draft.snapshot = assinaturaRascunho(ui.draft);
  renderSheet();
}

// qualquer alteração no editor já marca como revisado, sem esperar o Salvar
function marcaSeAlterou() {
  const d = ui.draft;
  if (!d || d.snapshot === undefined) return;
  if (!d.revisado && assinaturaRascunho(d) !== d.snapshot) d.revisado = true;
  document.querySelectorAll('[data-revisado]').forEach((b) => {
    b.classList.toggle('on', !!d.revisado);
    b.textContent = d.revisado ? '✓ Revisado' : 'Marcar como revisado';
  });
}

// campos que contam como "mudança" (a marcação de revisado não entra)
function assinaturaRascunho(d) {
  return JSON.stringify({ t: d.title, a: d.amount, c: d.category, l: d.local, dt: d.data, sel: d.sel, mv: d.meVal, p: d.paid, cp: d.centavoPara, mp: d.minhaParte });
}

// Regra única de divisão (a mesma usada para salvar):
//  - outras pessoas: valor fixo (sel = string) ou igual (sel = null)
//  - você: igual (meVal = null) ou valor fixo (meVal = string)
//  - o que sobra depois dos fixos é dividido por igual entre os "igual" (e você, se estiver em igual)
// Regra única de divisão (a mesma usada para salvar)
function computeDraft(d) {
  const amount = parseMoney(d.amount);
  const ids = Object.keys(d.sel);
  const autoIds = ids.filter((id) => d.sel[id] === null);
  const fixedVals = ids.filter((id) => d.sel[id] !== null).map((id) => [id, parseMoney(d.sel[id])]);
  const somaFixos = r2(fixedVals.reduce((a, [, v]) => a + v, 0));
  const meAuto = d.meVal === null || d.meVal === undefined;
  const meFixo = meAuto ? 0 : parseMoney(d.meVal);
  const part = dividePartes({ amount, fixedSum: somaFixos, meFixed: meFixo, autoIds, meAuto, centavoPara: d.centavoPara });
  const mine = meAuto ? (part.out.me !== undefined ? part.out.me : r2(amount - somaFixos)) : meFixo;
  const rest = r2(amount - somaFixos - meFixo);
  const semGrupo = part.grupo.length === 0;
  const sobra = semGrupo ? r2(amount - somaFixos - meFixo) : 0;
  return {
    amount, ids, autoIds, fixedVals, meAuto, meFixo, mine, rest, sobra,
    eachVal: part.out, grupo: part.grupo, centavoDono: part.dono, extraC: part.extraC,
    divisores: part.grupo.length, somaFixos,
    warn: amount < 0 ? false : (rest < -0.009 || (semGrupo && Math.abs(sobra) > 0.009)),
  };
}

function draftPreviewHTML() {
  const d = ui.draft;
  const c = computeDraft(d);
  if (c.amount === 0) return { html: 'Digite o valor para ver a divisão.', warn: false };
  if (c.amount < 0) return { html: 'Estorno ou desconto: entra como valor negativo e não é dividido.', warn: false };
  if (c.rest < -0.009) return { html: `Os valores fixos passam do total em <b>${fmt(-c.rest)}</b>.`, warn: true };
  if (c.divisores === 0 && Math.abs(c.sobra) > 0.009) return { html: `Faltam <b>${fmt(c.sobra)}</b> para fechar o total.`, warn: true };
  let html = `✓ Fecha com o total de <b>${fmt(c.amount)}</b>`;
  if (c.extraC) {
    const nome = c.centavoDono === 'me' ? 'Você' : personName(c.centavoDono);
    html += `<br>1 centavo de arredondamento fica com <b>${esc(nome)}</b> <button class="mini" data-centavo>trocar</button>`;
  }
  return { html, warn: false };
}

function renderSheet() {
  const root = document.getElementById('sheetRoot');
  if (ui.draft && ui.draft.snapshot !== undefined && !ui.draft.revisado && assinaturaRascunho(ui.draft) !== ui.draft.snapshot) {
    ui.draft.revisado = true;
  }
  if (ui.idraft) return root.innerHTML = importSheetHTML(ui.idraft);
  if (ui.draft) return root.innerHTML = expenseSheetHTML(ui.draft);
  if (ui.pdraft) return root.innerHTML = paymentSheetHTML(ui.pdraft);
  root.innerHTML = '';
}


function titleCase(s) {
  return String(s).toLowerCase().replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase());
}

/* ---------- importação de fatura (PDF) ---------- */
let pdfjsPromise = null;
function carregaPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (pdfjsPromise) return pdfjsPromise;
  const base = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  pdfjsPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = base + 'pdf.min.js';
    s.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js';
      resolve(window.pdfjsLib);
    };
    s.onerror = () => reject(new Error('Não consegui carregar o leitor de PDF. Verifique a conexão.'));
    document.head.appendChild(s);
  });
  return pdfjsPromise;
}

async function lePdfItens(file) {
  const lib = await carregaPdfJs();
  const pdf = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
  const itens = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const width = page.getViewport({ scale: 1 }).width;
    const tc = await page.getTextContent();
    tc.items.forEach((it) => {
      if (it.str && it.str.trim()) itens.push({ page: p, width, x: it.transform[4], y: it.transform[5], text: it.str });
    });
  }
  return itens;
}

async function onPdfEscolhido(file) {
  if (!file) return;
  toast('Lendo a fatura…');
  try {
    const itens = await lePdfItens(file);
    const parsed = parseFaturaItens(itens);
    if (!parsed.sections.length) {
      return toast('Não encontrei lançamentos. Se o PDF for uma imagem escaneada, não dá para ler.');
    }
    ui.idraft = { parsed, month: ui.month, fileName: file.name };
    renderSheet();
  } catch (err) {
    toast(err.message || 'Erro ao ler o PDF.');
  }
}

function importSheetHTML(d) {
  const plano = planejaImportacao(d.parsed, state.expenses, d.month, state.holderOwners, state.cardOwners);
  const novos = plano.filter((p) => p.status === 'novo');
  const ja = plano.filter((p) => p.status === 'ja').length;
  const creditos = novos.filter((p) => p.it.credit).length;
  const totalNovo = r2(novos.reduce((a, p) => a + (p.it.credit ? -p.it.amount : p.it.amount), 0));

  // uma linha por cartão (final): cada cartão escolhe quem é o dono
  const cartoes = {};
  d.parsed.sections.forEach((sec) => {
    const c = cartoes[sec.card] || (cartoes[sec.card] = { card: sec.card, holder: sec.holder, holderKey: sec.holderKey, count: 0, total: 0 });
    c.count += sec.items.filter((i) => !i.credit).length;
    c.total += sec.items.filter((i) => !i.credit).reduce((a, i) => a + i.amount, 0);
  });
  const donoAtual = (c) => state.cardOwners[c.card] || state.holderOwners[c.holderKey] || 'eu';
  const conf = conferir(d.parsed).filter((c) => c.subtotal !== undefined);
  const confOk = conf.filter((c) => c.ok).length;

  return `
    <div class="sheet-backdrop" data-close></div>
    <div class="sheet" role="dialog" aria-modal="true">
      <div class="grip"></div>
      <h3>Importar fatura</h3>
      <p class="sub" style="margin-top:-6px">${esc(d.fileName)} · entra em ${monthLabel(d.month).toLowerCase()}</p>

      <div class="label">De quem é cada titular?</div>
      ${Object.values(cartoes).filter((c) => c.count > 0).map((c) => `
        <div class="fixed-row">
          <span><b>Cartão final ${esc(c.card)}</b><br><small style="color:var(--muted)">${esc(c.holder)} · ${c.count} lançamentos · ${fmt(c.total)}</small></span>
          <select data-owner="${esc(c.card)}" data-holder="${esc(c.holderKey)}" class="owner-select">
            <option value="eu" ${donoAtual(c) === 'eu' ? 'selected' : ''}>Eu</option>
            ${state.people.map((p) => `<option value="${p.id}" ${donoAtual(c) === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
            <option value="__nova__">+ Adicionar pessoa…</option>
          </select>
        </div>`).join('')}

      <div class="preview" style="margin-top:14px">
        <b>${novos.length}</b> novos (${fmt(totalNovo)}) · <b>${ja}</b> já importados · <b>${creditos}</b> estornos/descontos (entram negativos)<br>
        Conferência: ${confOk} de ${conf.length} cartões batem com o subtotal da fatura<br>
        ${(() => {
          const soma = r2(d.parsed.sections.reduce((a, sec) => a + sec.items.reduce((b, it) => b + (it.credit ? -it.amount : it.amount), 0), 0));
          const info = d.parsed.totalInformado;
          if (info === null || info === undefined) return `Soma das compras lidas: <b>${fmt(soma)}</b>`;
          const bate = Math.abs(soma - info) < 0.01;
          return `Soma das compras lidas: <b>${fmt(soma)}</b> · total da fatura: <b>${fmt(info)}</b> ${bate ? '✓' : '<span style="color:#B25A00">não bate</span>'}`;
        })()}
        ${conf.length && confOk < conf.length ? '<br><span style="color:#B25A00">Algum cartão não bateu: confira antes de importar.</span>' : ''}
      </div>

      ${d.parsed.naoLidas.length ? `<details class="label"><summary>${d.parsed.naoLidas.length} linhas que não consegui ler</summary><small>${d.parsed.naoLidas.map(esc).join('<br>')}</small></details>` : ''}

      <button class="btn primary" data-import-go ${novos.length ? '' : 'disabled'}>Importar ${novos.length} lançamentos</button>
      <button class="btn ghost" data-close>Cancelar</button>
    </div>`;
}

function importarFatura() {
  const d = ui.idraft;
  const plano = planejaImportacao(d.parsed, state.expenses, d.month, state.holderOwners, state.cardOwners);
  let n = 0;
  plano.filter((p) => p.status === 'novo').forEach((p) => {
    // estornos e descontos entram como valor negativo: reduzem o gasto
    const amount = r2(p.it.credit ? -Math.abs(p.it.amount) : p.it.amount);
    state.expenses.push({
      id: uid(),
      source: 'fatura',
      month: d.month,
      title: p.it.merchant || 'Compra',
      origem: p.it.merchant || 'Compra',
      local: (state.merchantNames || {})[normName(p.it.merchant || '')] || undefined,
      category: guessCategoria(p.it.merchant),
      amount,
      paid: false,
      participants: [],
      reembolsoDe: p.owner !== 'eu' ? p.owner : undefined,
      importKey: p.key,
      inst: p.it.inst,
      holder: p.s.holderKey,
      card: p.s.card,
      purchaseDate: p.it.date,
    });
    n++;
  });
  save();
  ui.idraft = null;
  renderSheet();
  render();
  toast(`${n} lançamentos importados ✨`);
}

function expenseSheetHTML(d) {
  if (d.reembolsoDe) return expenseSheetCartaoOutraHTML(d);
  const isConta = d.source === 'conta';
  const title = d.id ? 'Editar' : 'Novo';
  const kind = isConta ? 'conta da casa' : 'gasto do cartão';
  const selIds = Object.keys(d.sel);
  const c = computeDraft(d);
  const pv = draftPreviewHTML();
  const primeiroNome = (id) => personName(id).split(' ')[0];

  // linha de uma pessoa (ou de você) com valor fixo ou calculado
  // só sobra um campo para preencher (ex.: divisão entre duas pessoas): oferece o valor que falta
  const sobraSo = c.grupo.length === 1 && (c.fixedVals.length > 0 || !c.meAuto);
  const sugestao = (key) => sobraSo && c.grupo[0] === key;
  const btnPreencher = (key) => key === 'me'
    ? `<button class="mini on" data-fillme>preencher ${fmt(c.mine)}</button>`
    : `<button class="mini on" data-fill="${key}">preencher ${fmt(c.eachVal[key])}</button>`;
  const linha = (nome, fixo, valorFixo, dataAttr, valorCalc, autoKey) => `
    <div class="pay-row">
      <span class="pay-name">${esc(nome)}</span>
      <span class="pay-val">
        ${fixo
          ? `<input ${dataAttr} inputmode="decimal" value="${esc(valorFixo)}" placeholder="0,00" />`
          : `${sugestao(autoKey) ? btnPreencher(autoKey) : ''}<span class="auto" data-autoval="${autoKey}">${fmt(valorCalc)}</span>`}
        <button class="mini ${fixo ? 'on' : ''}" ${dataAttr.replace('data-fixed', 'data-kind').replace('data-mefixed', 'data-mekind')}>${fixo ? 'fixo' : 'igual'}</button>
      </span>
    </div>`;

  return `
    <div class="sheet-backdrop" data-close></div>
    <div class="sheet" role="dialog" aria-modal="true">
      <div class="grip"></div>
      <h3>${title} ${kind}</h3>

      ${d.inst ? `<p class="sub" style="margin:0 0 8px">Parcela <b>${d.inst.n}</b> de <b>${d.inst.total}</b></p>` : ''}
      <label class="field">Descrição
        <input data-field="title" value="${esc(d.title)}" placeholder="${isConta ? 'Ex.: Conta de água' : 'Ex.: Jantar com as meninas'}" />
      </label>
      <label class="field">Onde foi <span style="color:var(--muted)">(o nome que você reconhece)</span>
        <input data-field="local" value="${esc(d.local || '')}" placeholder="Ex.: Cabeleireiro da Ellen" />
      </label>
      ${d.origem ? `<p class="sub" style="margin:-6px 0 10px">Na fatura aparece como: <b>${esc(d.origem)}</b></p>` : ''}
      <label class="field">Valor (R$)
        <input data-field="amount" inputmode="decimal" value="${esc(d.amount)}" placeholder="0,00" />
      </label>
      <label class="field">Data da compra
        <input type="date" data-field="data" value="${esc(d.data || '')}" />
      </label>
      <label class="field">Categoria
        <select data-field="category">
          ${todasCategorias().map((x) => `<option value="${x.id}" ${x.id === d.category ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}
          <option value="__nova__">+ Nova categoria…</option>
        </select>
      </label>

      <div class="label">Quem divide com você</div>
      <div class="chips">
        ${state.people.map((p) => `
          <button class="chip ${selIds.includes(p.id) ? 'on' : ''}" data-person="${p.id}">${esc(p.name)}</button>`).join('')}
        <button class="chip" data-newperson>+ Adicionar pessoa</button>
      </div>

      ${selIds.length || d.meVal !== null ? `
      <div class="label">Quem paga quanto</div>
      <div class="pay-table">
        ${linha('Você', d.meVal !== null, d.meVal || '', 'data-mefixed', c.mine, 'me')}
        ${selIds.map((id) => linha(personName(id), d.sel[id] !== null, d.sel[id] || '', `data-fixed="${id}"`, c.eachVal[id], id)).join('')}
      </div>` : ''}

      ${(() => {
        const meAutoAgora = d.meVal === null || d.meVal === undefined;
        const soMeu = selIds.length === 0 && meAutoAgora;
        const igualTudo = selIds.length > 0 && meAutoAgora && selIds.every((id) => d.sel[id] === null);
        const soDe = (id) => selIds.length === 1 && selIds[0] === id && d.sel[id] !== null
          && parseMoney(d.sel[id]) === parseMoney(d.amount) && !meAutoAgora && parseMoney(d.meVal) === 0;
        return `<div class="quick">
        <button class="chip ${igualTudo ? 'on' : ''}" data-equal>Dividir igual</button>
        <button class="chip ${soMeu ? 'on' : ''}" data-onlymine>Só meu</button>
        ${selIds.map((id) => `<button class="chip ${soDe(id) ? 'on' : ''}" data-only="${id}">Só ${esc(primeiroNome(id))}</button>`).join('')}
      </div>`;
      })()}

      <div class="preview ${pv.warn ? 'warn' : ''}" id="preview">${pv.html}</div>

      <div class="label">Situação</div>
      <div class="chips">
        <button class="chip ${d.paid ? 'on' : ''}" data-paid>${d.paid ? '✓ Pago' : 'Marcar como pago'}</button>
        <button class="chip ${d.revisado ? 'on' : ''}" data-revisado>${d.revisado ? '✓ Revisado' : 'Marcar como revisado'}</button>
      </div>

      <button class="btn primary" data-save>Salvar</button>
      ${d.id ? '<button class="btn danger" data-delete>Excluir</button>' : ''}
      <button class="btn ghost" data-close>Cancelar</button>
    </div>`;
}

// gasto no cartão de outra pessoa: não é seu; só importa se ela divide com você
function expenseSheetCartaoOutraHTML(d) {
  const dona = personName(d.reembolsoDe);
  const dividido = d.minhaParte !== null && d.minhaParte !== undefined;
  const metade = Math.round((parseMoney(d.amount) / 2) * 100) / 100;
  return `
    <div class="sheet-backdrop" data-close></div>
    <div class="sheet" role="dialog" aria-modal="true">
      <div class="grip"></div>
      <h3>Gasto no cartão de ${esc(dona)}</h3>
      <p class="sub" style="margin:-6px 0 12px">Não é seu. Só importa se ela divide este gasto com você.</p>

      <label class="field">Descrição
        <input data-field="title" value="${esc(d.title)}" />
      </label>
      <label class="field">Onde foi <span style="color:var(--muted)">(o nome que você reconhece)</span>
        <input data-field="local" value="${esc(d.local || '')}" placeholder="Ex.: Cabeleireiro da Ellen" />
      </label>
      <p class="sub" style="margin:0 0 12px">Valor: <b>${fmt(parseMoney(d.amount))}</b> · ${esc(d.data || '')}</p>

      <div class="label">${esc(dona)} divide este gasto com você?</div>
      <div class="chips">
        <button class="chip ${!dividido ? 'on' : ''}" data-semdivisao>Não, é só dela</button>
        <button class="chip ${dividido ? 'on' : ''}" data-comdivisao>Sim, divide comigo</button>
      </div>

      ${dividido ? `
        <label class="field" style="margin-top:12px">Minha parte (R$)
          <input data-field="minhaParte" inputmode="decimal" value="${esc(d.minhaParte)}" placeholder="0,00" />
        </label>
        <div class="quick"><button class="chip" data-metade>metade (${fmt(metade)})</button></div>
        <div class="preview" id="previewCartao">${parseMoney(d.minhaParte) > 0
          ? `Você deve <b>${fmt(parseMoney(d.minhaParte))}</b> para ${esc(dona)}. Entra nas contas de vocês.`
          : 'Informe a sua parte.'}</div>` : `
        <div class="preview">Não entra nas contas de vocês. Só a fatura dela.</div>`}

      <div class="label">Situação</div>
      <div class="chips">
        <button class="chip ${d.revisado ? 'on' : ''}" data-revisado>${d.revisado ? '✓ Revisado' : 'Marcar como revisado'}</button>
      </div>

      <button class="btn primary" data-save>Salvar</button>
      <button class="btn ghost" data-close>Cancelar</button>
    </div>`;
}

function paymentSheetHTML(p) {
  return `
    <div class="sheet-backdrop" data-close></div>
    <div class="sheet" role="dialog" aria-modal="true">
      <div class="grip"></div>
      <h3>Registrar pagamento</h3>
      <label class="field">Quem pagou
        <select data-pfield="personId">
          ${state.people.map((x) => `<option value="${x.id}" ${x.id === p.personId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}
        </select>
      </label>
      <label class="field">O que está sendo pago
        <select data-pfield="kind">
          <option value="divisao" ${p.kind !== 'fatura' ? 'selected' : ''}>Divisão de contas</option>
          <option value="fatura" ${p.kind === 'fatura' ? 'selected' : ''}>Fatura do cartão dela</option>
        </select>
      </label>
      ${p.kind === 'fatura' ? `
      <label class="field">Mês da fatura
        <select data-pfield="month">
          ${[...new Set([...mesesComCartao(p.personId), p.month])].sort().map((m) => `<option value="${m}" ${m === p.month ? 'selected' : ''}>${monthLabel(m)}</option>`).join('')}
        </select>
      </label>` : ''}
      <label class="field">Valor (R$)
        <input data-pfield="amount" inputmode="decimal" value="${esc(p.amount)}" placeholder="0,00" />
      </label>
      <label class="field">Data
        <input data-pfield="date" type="date" value="${esc(p.date)}" />
      </label>
      <label class="field">Observação (opcional)
        <input data-pfield="note" value="${esc(p.note)}" placeholder="Ex.: acerto de outubro" />
      </label>
      <button class="btn primary" data-psave>Salvar pagamento</button>
      <button class="btn ghost" data-close>Cancelar</button>
    </div>`;
}

function updatePreview() {
  const d = ui.draft;
  if (!d) return;
  marcaSeAlterou();
  if (d.reembolsoDe) {
    const el = document.getElementById('previewCartao');
    const v = parseMoney(d.minhaParte);
    if (el) el.innerHTML = v > 0 ? `Você deve <b>${fmt(v)}</b> para ${esc(personName(d.reembolsoDe))}. Entra nas contas de vocês.` : 'Informe a sua parte.';
    return;
  }
  const pv = draftPreviewHTML();
  const el = document.getElementById('preview');
  if (el) { el.innerHTML = pv.html; el.classList.toggle('warn', pv.warn); }
  // atualiza os valores calculados (cinza) sem re-renderizar a tela inteira
  const c = computeDraft(d);
  document.querySelectorAll('[data-autoval]').forEach((span) => {
    const k = span.dataset.autoval;
    span.textContent = fmt(k === 'me' ? c.mine : c.eachVal[k]);
  });
}

function closeSheet() {
  ui.draft = null;
  ui.pdraft = null;
  ui.idraft = null;
  renderSheet();
}

function saveDraft() {
  const d = ui.draft;
  const c = computeDraft(d);
  const title = d.title.trim();
  if (!title) return toast('Dê um nome para o lançamento.');
  if (c.amount === 0) return toast('Digite um valor diferente de zero.');
  if (c.warn && !d.reembolsoDe) return toast('Os valores não fecham com o total. Confira a divisão.');

  // estorno/desconto (valor negativo) não é dividido: fica como gasto só seu
  const estorno = c.amount < 0;
  const participants = estorno ? [] : c.ids.map((id) => (d.sel[id] === null ? { id } : { id, fixed: parseMoney(d.sel[id]) }));
  const meFixed = estorno || d.meVal === null || d.meVal === undefined ? undefined : parseMoney(d.meVal);
  const local = (d.local || '').trim() || undefined;
  // editou algo num gasto já existente: marca como revisado automaticamente
  const mudou = d.id && d.snapshot !== undefined && d.snapshot !== assinaturaRascunho(d);
  const revisado = mudou ? true : !!d.revisado;
  const data = { source: d.source, month: d.month, title, category: d.category, amount: c.amount, paid: d.paid, participants, meFixed, centavoPara: d.centavoPara || undefined, local, revisado, data: d.data || undefined };
  if (d.reembolsoDe) {
    // cartão de outra pessoa: só guarda a parte que é sua (se ela dividir com você)
    data.participants = [];
    data.meFixed = undefined;
    data.minhaParte = d.minhaParte === null || d.minhaParte === undefined ? undefined : parseMoney(d.minhaParte);
    if (data.minhaParte && data.minhaParte > c.amount) return toast('Sua parte não pode ser maior que o valor.');
  }
  if (local && d.origem) {
    // lembra o nome desse estabelecimento e aplica aos outros gastos com o mesmo nome na fatura
    const k = normName(d.origem);
    state.merchantNames = state.merchantNames || {};
    state.merchantNames[k] = local;
    state.expenses.forEach((e) => { if (e.origem && normName(e.origem) === k && !e.local) e.local = local; });
  }

  if (d.id) {
    const idx = state.expenses.findIndex((e) => e.id === d.id);
    if (idx >= 0) state.expenses[idx] = { ...state.expenses[idx], ...data, id: d.id };
  } else {
    state.expenses.push({ id: uid(), ...data });
  }
  save();
  ui.draft = null;
  renderSheet();
  render();
  toast('Salvo ✨');
}

function deleteDraft() {
  if (!ui.draft || !ui.draft.id) return;
  if (!confirm('Excluir este lançamento?')) return;
  state.expenses = state.expenses.filter((e) => e.id !== ui.draft.id);
  save();
  ui.draft = null;
  renderSheet();
  render();
}

/* ---------- sheet: pagamento ---------- */
function openPayment(personId, kind = 'divisao') {
  ui.draft = null;
  const month = ui.month;
  const amount = kind === 'fatura' ? String(cartaoPendente(personId, month)) : '';
  ui.pdraft = { personId, amount, date: todayISO(), note: '', kind, month };
  renderSheet();
}

function savePayment() {
  const p = ui.pdraft;
  const amount = parseMoney(p.amount);
  if (!(amount > 0)) return toast('Digite um valor maior que zero.');
  if (!p.date) return toast('Escolha a data do pagamento.');
  state.payments.push({ id: uid(), personId: p.personId, amount, date: p.date, note: p.note.trim(), kind: p.kind || 'divisao', month: p.kind === 'fatura' ? p.month : undefined });
  save();
  ui.pdraft = null;
  renderSheet();
  render();
  toast('Pagamento registrado ✨');
}

/* ---------- ações em grupo ---------- */
function markGroup(source, value) {
  state.expenses.forEach((e) => {
    if (e.month === ui.month && e.source === source) e.paid = value;
  });
  save();
  render();
}

/* ---------- toast ---------- */
let toastTimer;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 2200);
}

/* ---------- render principal ---------- */
function render() {
  document.getElementById('monthLabel').textContent = monthLabel(ui.month);
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === ui.tab));
  const view = document.getElementById('view');
  const map = { home: renderHome, lanc: renderLancamentos, charts: renderCharts, people: renderPeople };
  view.innerHTML = (map[ui.tab] || renderHome)();
}

/* ---------- eventos ---------- */
document.addEventListener('click', (ev) => {
  const t = ev.target.closest('button, [data-close]');
  if (!t) return;

  if (t.dataset.tab) { ui.tab = t.dataset.tab; return render(); }
  if (t.dataset.m) { ui.month = shiftMonth(ui.month, Number(t.dataset.m)); return render(); }
  if (t.dataset.sub) { ui.lancSub = t.dataset.sub; return render(); }
  if (t.dataset.chart) { ui.chartMode = t.dataset.chart; return render(); }
  if (t.dataset.markgroup) return markGroup(t.dataset.markgroup, t.dataset.value === '1');
  if (t.dataset.ffiltro) { ui.fatFiltro = t.dataset.ffiltro; return render(); }
  if (t.dataset.fstatus) { ui.fatStatus = t.dataset.fstatus; return render(); }
  if (t.dataset.open) return openEditor(t.dataset.open);
  if (t.dataset.new) return openEditor(null, t.dataset.new);
  if (t.dataset.pay) return openPayment(t.dataset.pay);
  if (t.dataset.payfatura) return openPayment(t.dataset.payfatura, 'fatura');
  if (t.dataset.pdel) {
    if (!confirm('Excluir este pagamento?')) return;
    state.payments = state.payments.filter((p) => p.id !== t.dataset.pdel);
    save();
    return render();
  }
  if (t.hasAttribute('data-close')) return closeSheet();
  if (t.hasAttribute('data-psave')) return savePayment();
  if (t.hasAttribute('data-import')) return document.getElementById('pdfInput').click();
  if (t.hasAttribute('data-import-go')) return importarFatura();

  if (ui.draft) {
    if (t.hasAttribute('data-newperson')) {
      const nome = (prompt('Nome da pessoa:') || '').trim();
      if (!nome) return;
      // reaproveita o cadastro se o nome já existe (mesma pessoa, sem duplicar)
      let pessoa = state.people.find((p) => normName(p.name) === normName(nome));
      if (!pessoa) {
        pessoa = { id: uid(), name: nome };
        state.people.push(pessoa);
        save();
      }
      ui.draft.sel[pessoa.id] = null; // entra como "igual" por padrão
      return renderSheet();
    }
    if (t.dataset.person) {
      const id = t.dataset.person;
      if (id in ui.draft.sel) delete ui.draft.sel[id];
      else ui.draft.sel[id] = null; // começa como "igual"
      return renderSheet();
    }
    if (t.dataset.kind) {
      const id = t.dataset.kind;
      ui.draft.sel[id] = ui.draft.sel[id] === null ? '' : null;
      return renderSheet();
    }
    if (t.hasAttribute('data-mekind')) {
      ui.draft.meVal = ui.draft.meVal === null ? '' : null;
      return renderSheet();
    }
    if (t.hasAttribute('data-fillme')) {
      const c = computeDraft(ui.draft);
      ui.draft.meVal = String(c.mine);
      return renderSheet();
    }
    if (t.dataset.fill) {
      const c = computeDraft(ui.draft);
      ui.draft.sel[t.dataset.fill] = String(c.eachVal[t.dataset.fill]);
      return renderSheet();
    }
    if (t.hasAttribute('data-centavo')) {
      const c = computeDraft(ui.draft);
      const fila = c.grupo;
      const i = fila.indexOf(c.centavoDono);
      ui.draft.centavoPara = fila[(i + 1) % fila.length];
      return renderSheet();
    }
    if (t.hasAttribute('data-equal')) {
      Object.keys(ui.draft.sel).forEach((id) => (ui.draft.sel[id] = null));
      ui.draft.meVal = null;
      return renderSheet();
    }
    if (t.hasAttribute('data-onlymine')) {
      ui.draft.sel = {};
      ui.draft.meVal = null;
      return renderSheet();
    }
    if (t.dataset.only) {
      // "Só da Ana": a pessoa paga o gasto inteiro e você não paga nada
      const total = parseMoney(ui.draft.amount);
      ui.draft.sel = { [t.dataset.only]: String(total) };
      ui.draft.meVal = '0';
      return renderSheet();
    }
    if (t.hasAttribute('data-paid')) { ui.draft.paid = !ui.draft.paid; return renderSheet(); }
    if (t.hasAttribute('data-revisado')) { ui.draft.revisado = !ui.draft.revisado; return renderSheet(); }
    if (t.hasAttribute('data-semdivisao')) { ui.draft.minhaParte = null; return renderSheet(); }
    if (t.hasAttribute('data-comdivisao')) { ui.draft.minhaParte = String(Math.round((parseMoney(ui.draft.amount) / 2) * 100) / 100); return renderSheet(); }
    if (t.hasAttribute('data-metade')) { ui.draft.minhaParte = String(Math.round((parseMoney(ui.draft.amount) / 2) * 100) / 100); return renderSheet(); }
    if (t.hasAttribute('data-save')) return saveDraft();
    if (t.hasAttribute('data-delete')) return deleteDraft();
  }

  if (t.hasAttribute('data-addperson')) {
    const name = (prompt('Nome da pessoa:') || '').trim();
    if (!name) return;
    state.people.push({ id: uid(), name });
    save();
    return render();
  }
  if (t.hasAttribute('data-zero')) {
    if (!confirm('Apagar TUDO: lançamentos, pagamentos, escolhas de titular e pessoas cadastradas? Não tem como desfazer.')) return;
    state.expenses = [];
    state.payments = [];
    state.holderOwners = {};
    state.people = [];
    save();
    return render();
  }
  if (t.hasAttribute('data-reset')) {
    if (!confirm('Apagar tudo e voltar aos dados de exemplo?')) return;
    state = seedState();
    save();
    ui.month = '2026-11';
    return render();
  }
});

document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (ui.draft) {
    if (el.dataset.field) ui.draft[el.dataset.field] = el.value;
    if (el.dataset.fixed) ui.draft.sel[el.dataset.fixed] = el.value;
    if (el.dataset.mefixed !== undefined) ui.draft.meVal = el.value;
    if (el.dataset.field || el.dataset.fixed || el.dataset.mefixed !== undefined) updatePreview();
  }
  if (ui.pdraft && el.dataset.pfield) ui.pdraft[el.dataset.pfield] = el.value;
});

document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (ui.pdraft && el.dataset.pfield) {
    ui.pdraft[el.dataset.pfield] = el.value;
    if (el.dataset.pfield === 'kind' || el.dataset.pfield === 'month') {
      if (ui.pdraft.kind === 'fatura') ui.pdraft.amount = String(cartaoPendente(ui.pdraft.personId, ui.pdraft.month));
      else ui.pdraft.amount = '';
      renderSheet();
    }
  }
  if (ui.draft && el.dataset.field === 'category') {
    if (el.value === '__nova__') {
      const nome = (prompt('Nome da nova categoria:') || '').trim();
      if (!nome) return renderSheet();
      let cat = todasCategorias().find((c) => normName(c.label) === normName(nome));
      if (!cat) {
        cat = { id: 'c_' + uid(), label: nome, color: PALETA_NOVAS[(state.customCats || []).length % PALETA_NOVAS.length] };
        state.customCats = [...(state.customCats || []), cat];
        save();
        toast(`Categoria "${nome}" criada ✨`);
      }
      ui.draft.category = cat.id;
      return renderSheet();
    }
    ui.draft.category = el.value;
  }
  if (el.hasAttribute('data-ford')) { ui.fatOrdem = el.value; return render(); }
  if (ui.draft) marcaSeAlterou();
  if (el.id === 'pdfInput') {
    const file = el.files && el.files[0];
    el.value = '';
    onPdfEscolhido(file);
  }
  if (el.dataset.owner) {
    const card = el.dataset.owner;
    if (el.value === '__nova__') {
      // cria a pessoa no cadastro único, ou reaproveita se o nome já existe
      const sugerido = titleCase(el.dataset.holder || '');
      const nome = (prompt('Nome da pessoa:', sugerido) || '').trim();
      if (!nome) return renderSheet(); // cancelou: volta para a escolha anterior
      let pessoa = state.people.find((p) => normName(p.name) === normName(nome));
      if (!pessoa) {
        pessoa = { id: uid(), name: nome };
        state.people.push(pessoa);
        toast(`${nome} adicionada às pessoas ✨`);
      }
      state.cardOwners[card] = pessoa.id;
      save();
      return renderSheet();
    }
    // guarda a escolha do cartão para as próximas importações
    state.cardOwners[card] = el.value;
    save();
    return renderSheet();
  }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && (ui.draft || ui.pdraft || ui.idraft)) closeSheet();
});

render();
