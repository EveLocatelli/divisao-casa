/* Protótipo: divisão de contas da casa + fatura do cartão.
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
const catOf = (id) => CATS.find((c) => c.id === id) || CATS[CATS.length - 1];
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const fmt = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const uid = () => Math.random().toString(36).slice(2, 9);
const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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

/* ---------- dados ---------- *
 * Modelo:
 *  expense = { id, source: 'conta' | 'fatura', month: 'AAAA-MM', title, category, amount,
 *              mode: 'igual' | 'fixo', participants: [{ id, fixed? }] }
 *  - sem participantes  => tudo é seu
 *  - mode 'igual'       => o valor é dividido entre você e os participantes
 *  - mode 'fixo'        => cada participante paga o valor fixo dele; o resto é seu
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
  const add = (o) => expenses.push({ id: uid(), ...o });

  SEED_MONTHS.forEach((m, i) => {
    add({ source: 'conta', month: m, title: 'Água', category: 'casa', amount: 110 + i * 4, mode: 'igual', participants: [{ id: 'casa' }] });
    add({ source: 'conta', month: m, title: 'Luz', category: 'casa', amount: 250 + i * 12, mode: 'igual', participants: [{ id: 'casa' }] });
    add({ source: 'conta', month: m, title: 'Condomínio', category: 'casa', amount: 600, mode: 'fixo', participants: [{ id: 'casa', fixed: 100 }] });
    add({ source: 'conta', month: m, title: 'Internet', category: 'casa', amount: 110, mode: 'igual', participants: [{ id: 'casa' }] });

    add({ source: 'fatura', month: m, title: 'Netflix', category: 'entret', amount: 55.9, mode: 'igual', participants: [] });
    add({ source: 'fatura', month: m, title: 'Spotify', category: 'apps', amount: 21.9, mode: 'igual', participants: [] });
    add({ source: 'fatura', month: m, title: 'Mercado', category: 'mercado', amount: 360 + i * 15, mode: 'igual', participants: [{ id: 'casa' }] });
    add({ source: 'fatura', month: m, title: 'Farmácia', category: 'saude', amount: 89.5, mode: 'fixo', participants: [{ id: 'adic', fixed: 89.5 }] });
    add({ source: 'fatura', month: m, title: 'Jantar com as meninas', category: 'restaurante', amount: 480, mode: 'igual', participants: ['ana', 'bia', 'carla', 'duda'].map((id) => ({ id })) });
    add({ source: 'fatura', month: m, title: 'Uber', category: 'transporte', amount: 38 + i * 2, mode: 'igual', participants: [] });
    add({ source: 'fatura', month: m, title: 'iFood', category: 'restaurante', amount: 75, mode: 'fixo', participants: [{ id: 'adic', fixed: 75 }] });
    add({ source: 'fatura', month: m, title: 'Academia', category: 'saude', amount: 120, mode: 'igual', participants: [] });
  });

  return { people, expenses };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) { /* ignora */ }
  return seedState();
}

let state = loadState();
const save = () => localStorage.setItem(STORE_KEY, JSON.stringify(state));

/* ---------- cálculos ---------- */
function shareMap(e) {
  const map = {};
  const ps = e.participants || [];
  if (!ps.length) return map;
  if (e.mode === 'fixo') {
    ps.forEach((p) => (map[p.id] = r2(p.fixed)));
  } else {
    const each = e.amount / (ps.length + 1);
    ps.forEach((p) => (map[p.id] = r2(each)));
  }
  return map;
}

const mineOf = (e) => r2(e.amount - Object.values(shareMap(e)).reduce((a, b) => a + b, 0));
const personName = (id) => (state.people.find((p) => p.id === id) || { name: 'Pessoa removida' }).name;
const expensesOf = (m) => state.expenses.filter((e) => e.month === m);

function summarize(list) {
  let total = 0, mine = 0, contas = 0, fatura = 0;
  const owed = {};
  list.forEach((e) => {
    total += e.amount;
    mine += mineOf(e);
    if (e.source === 'conta') contas += e.amount; else fatura += e.amount;
    Object.entries(shareMap(e)).forEach(([id, v]) => (owed[id] = r2((owed[id] || 0) + v)));
  });
  return {
    total: r2(total), mine: r2(mine), contas: r2(contas), fatura: r2(fatura),
    owed, owedTotal: r2(Object.values(owed).reduce((a, b) => a + b, 0)),
  };
}

function participantsLabel(e) {
  if (!e.participants.length) return 'Só seu';
  const names = e.participants.map((p) => personName(p.id).split(' ')[0]);
  const how = e.mode === 'fixo' ? 'valor fixo' : 'igual';
  return `${names.join(', ')} · ${how}`;
}

/* ---------- estado de tela ---------- */
const ui = { month: '2026-11', tab: 'home', lancSub: 'conta', chartMode: 'total', draft: null };
// Se o mês atual não tiver dados, cai no último mês com lançamentos
(function initMonth() {
  const months = [...new Set(state.expenses.map((e) => e.month))].sort();
  if (months.length && !months.includes(ui.month)) ui.month = months[months.length - 1];
})();

/* ---------- render: início ---------- */
function renderHome() {
  const s = summarize(expensesOf(ui.month));
  const pendentes = Object.entries(s.owed).filter(([, v]) => v > 0);
  const recentes = expensesOf(ui.month).slice(-4).reverse();

  return `
    <h1>Oi! 👋</h1>
    <p class="sub">Resumo de ${monthLabel(ui.month).toLowerCase()}</p>

    <div class="hero">
      <small>Total do mês</small>
      <div class="big">${fmt(s.total)}</div>
      <div class="hint">Contas da casa ${fmt(s.contas)} · Fatura ${fmt(s.fatura)}</div>
    </div>

    <div class="grid" style="margin-top:12px">
      <div class="stat lav"><span class="ico">🧾</span><div><small>Meu gasto</small><strong>${fmt(s.mine)}</strong></div></div>
      <div class="stat mint"><span class="ico">💸</span><div><small>A receber</small><strong>${fmt(s.owedTotal)}</strong></div></div>
    </div>

    <h2>Quem me deve <button class="link" data-tab="people">ver todos</button></h2>
    <div class="card-list">
      ${pendentes.length
        ? pendentes.map(([id, v]) => `
          <div class="item">
            <div class="dot" style="background:var(--pink)">${esc(initials(personName(id)))}</div>
            <div class="info"><b>${esc(personName(id))}</b><span>deve neste mês</span></div>
            <div class="amt"><b>${fmt(v)}</b></div>
          </div>`).join('')
        : '<div class="empty">Ninguém pendente neste mês 🌸</div>'}
    </div>

    <h2>Últimos lançamentos</h2>
    <div class="card-list">
      ${recentes.length ? recentes.map(itemHTML).join('') : '<div class="empty">Nenhum lançamento neste mês.</div>'}
    </div>
  `;
}

/* ---------- render: lançamentos ---------- */
function itemHTML(e) {
  const cat = catOf(e.category);
  const mine = mineOf(e);
  return `
    <button class="item" data-open="${e.id}">
      <div class="dot" style="background:${cat.color};color:#2B2B3A">${esc(e.title.charAt(0).toUpperCase())}</div>
      <div class="info">
        <b>${esc(e.title)}</b>
        <span>${esc(cat.label)} · ${esc(participantsLabel(e))}</span>
      </div>
      <div class="amt">
        <b>${fmt(e.amount)}</b>
        <span class="${mine === e.amount ? 'neutral' : ''}">sua parte ${fmt(mine)}</span>
      </div>
    </button>`;
}

function renderLancamentos() {
  const list = expensesOf(ui.month).filter((e) => e.source === ui.lancSub);
  const s = summarize(list);
  const label = ui.lancSub === 'conta' ? 'Contas da casa' : 'Fatura do cartão';
  const isConta = ui.lancSub === 'conta';
  const addLabel = isConta ? 'nenhuma conta' : 'nenhum gasto';
  const novo = isConta ? '+ Nova conta' : '+ Novo gasto';

  return `
    <h1>Lançamentos</h1>
    <p class="sub">${esc(label)} · total ${fmt(s.total)} · sua parte ${fmt(s.mine)}</p>

    <div class="seg">
      <button data-sub="conta" class="${isConta ? 'on' : ''}">Contas da casa</button>
      <button data-sub="fatura" class="${!isConta ? 'on' : ''}">Fatura</button>
    </div>

    <div class="card-list">
      ${list.length ? list.map(itemHTML).join('') : `<div class="empty">Ainda ${addLabel} neste mês. Toque em + para adicionar.</div>`}
    </div>

    <button class="fab" data-new="${ui.lancSub}">${novo}</button>
  `;
}

/* ---------- render: gráficos ---------- */
function renderCharts() {
  const list = expensesOf(ui.month);
  const byCat = {};
  list.forEach((e) => {
    const v = ui.chartMode === 'total' ? e.amount : mineOf(e);
    byCat[e.category] = r2((byCat[e.category] || 0) + v);
  });
  const rows = CATS.map((c) => ({ ...c, value: byCat[c.id] || 0 })).filter((c) => c.value > 0).sort((a, b) => b.value - a.value);
  const sum = rows.reduce((a, b) => a + b.value, 0);
  const max = rows[0] ? rows[0].value : 1;

  // evolução: meses com lançamentos até o mês selecionado (últimos 6)
  const allMonths = [...new Set(state.expenses.map((e) => e.month))].sort().filter((m) => m <= ui.month).slice(-6);
  const series = allMonths.map((m) => {
    const l = expensesOf(m);
    return ui.chartMode === 'total' ? summarize(l).total : summarize(l).mine;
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
  const pts = values.map((v, i) => {
    const x = PAD_X + i * step;
    const y = H - PAD_BOTTOM - (v / max) * (H - PAD_TOP - PAD_BOTTOM);
    return { x, y, v };
  });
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

function monthShort(m) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo - 1, 1).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
}

/* ---------- render: pessoas ---------- */
function renderPeople() {
  const s = summarize(expensesOf(ui.month));
  return `
    <h1>Pessoas</h1>
    <p class="sub">Quanto cada pessoa deve a você em ${monthLabel(ui.month).toLowerCase()}</p>

    <div class="card-list">
      ${state.people.map((p) => `
        <div class="person">
          <div class="avatar">${esc(initials(p.name))}</div>
          <div class="info"><b>${esc(p.name)}</b><span>${s.owed[p.id] ? 'deve ' + fmt(s.owed[p.id]) : 'sem pendência'}</span></div>
        </div>`).join('')}
    </div>

    <button class="btn soft" data-addperson>+ Adicionar pessoa</button>
    <button class="btn ghost" data-reset>Restaurar dados de exemplo</button>
  `;
}

/* ---------- sheet: criar/editar lançamento ---------- */
function openEditor(id, source) {
  if (id) {
    const e = state.expenses.find((x) => x.id === id);
    if (!e) return;
    const sel = {};
    e.participants.forEach((p) => (sel[p.id] = e.mode === 'fixo' ? String(p.fixed) : ''));
    ui.draft = { id: e.id, source: e.source, month: e.month, title: e.title, amount: String(e.amount), category: e.category, mode: e.mode || 'igual', sel };
  } else {
    const src = source || ui.lancSub;
    ui.draft = { id: null, source: src, month: ui.month, title: '', amount: '', category: src === 'conta' ? 'casa' : 'outros', mode: 'igual', sel: {} };
  }
  renderSheet();
}

function draftPreviewHTML() {
  const d = ui.draft;
  const amount = parseMoney(d.amount);
  const ids = Object.keys(d.sel);
  if (!(amount > 0)) return { html: 'Digite o valor para ver a divisão.', warn: false };
  if (!ids.length) return { html: `Tudo é seu: <b>${fmt(amount)}</b>`, warn: false };

  if (d.mode === 'igual') {
    const each = amount / (ids.length + 1);
    const lines = [`Você: <b>${fmt(each)}</b>`, ...ids.map((id) => `${esc(personName(id))}: <b>${fmt(each)}</b>`)];
    return { html: lines.join('<br>'), warn: false };
  }

  const fixed = ids.map((id) => [id, parseMoney(d.sel[id])]);
  const soma = fixed.reduce((a, [, v]) => a + v, 0);
  const mine = r2(amount - soma);
  if (mine < 0) return { html: 'A soma dos valores fixos é maior que o total.', warn: true };
  const lines = [`Você: <b>${fmt(mine)}</b>`, ...fixed.map(([id, v]) => `${esc(personName(id))}: <b>${fmt(v)}</b>`)];
  return { html: lines.join('<br>'), warn: false };
}

function renderSheet() {
  const root = document.getElementById('sheetRoot');
  if (!ui.draft) { root.innerHTML = ''; return; }
  const d = ui.draft;
  const isConta = d.source === 'conta';
  const title = d.id ? 'Editar' : 'Novo';
  const kind = isConta ? 'conta da casa' : 'gasto do cartão';
  const selIds = Object.keys(d.sel);
  const pv = draftPreviewHTML();

  root.innerHTML = `
    <div class="sheet-backdrop" data-close></div>
    <div class="sheet" role="dialog" aria-modal="true">
      <div class="grip"></div>
      <h3>${title} ${kind}</h3>

      <label class="field">Descrição
        <input data-field="title" value="${esc(d.title)}" placeholder="${isConta ? 'Ex.: Conta de água' : 'Ex.: Jantar com as meninas'}" />
      </label>
      <label class="field">Valor (R$)
        <input data-field="amount" inputmode="decimal" value="${esc(d.amount)}" placeholder="0,00" />
      </label>
      <label class="field">Categoria
        <select data-field="category">
          ${CATS.map((c) => `<option value="${c.id}" ${c.id === d.category ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
        </select>
      </label>

      <div class="label">Quem divide com você? <span style="color:var(--muted)">(não selecionar ninguém = só seu)</span></div>
      <div class="chips">
        ${state.people.map((p) => `
          <button class="chip ${selIds.includes(p.id) ? 'on' : ''}" data-person="${p.id}">${esc(p.name)}</button>`).join('')}
      </div>

      ${selIds.length ? `
        <div class="label">Como dividir</div>
        <div class="seg">
          <button data-mode="igual" class="${d.mode === 'igual' ? 'on' : ''}">Dividir por igual</button>
          <button data-mode="fixo" class="${d.mode === 'fixo' ? 'on' : ''}">Valor fixo</button>
        </div>
        ${d.mode === 'fixo' ? `
          <div>
            ${selIds.map((id) => `
              <div class="fixed-row">
                <span>${esc(personName(id))} paga</span>
                <input data-fixed="${id}" inputmode="decimal" value="${esc(d.sel[id])}" placeholder="0,00" />
              </div>`).join('')}
          </div>` : ''}
      ` : ''}

      <div class="preview ${pv.warn ? 'warn' : ''}" id="preview">${pv.html}</div>

      <button class="btn primary" data-save>Salvar</button>
      ${d.id ? '<button class="btn danger" data-delete>Excluir</button>' : ''}
      <button class="btn ghost" data-close>Cancelar</button>
    </div>`;
}

function updatePreview() {
  const el = document.getElementById('preview');
  if (!el || !ui.draft) return;
  const pv = draftPreviewHTML();
  el.innerHTML = pv.html;
  el.classList.toggle('warn', pv.warn);
}

function closeSheet() {
  ui.draft = null;
  renderSheet();
}

function saveDraft() {
  const d = ui.draft;
  const amount = parseMoney(d.amount);
  const title = d.title.trim();
  if (!title) return toast('Dê um nome para o lançamento.');
  if (!(amount > 0)) return toast('Digite um valor maior que zero.');

  const ids = Object.keys(d.sel);
  const mode = ids.length ? d.mode : 'igual';
  const participants = ids.map((id) => (mode === 'fixo' ? { id, fixed: parseMoney(d.sel[id]) } : { id }));

  if (mode === 'fixo') {
    const soma = participants.reduce((a, p) => a + p.fixed, 0);
    if (soma > amount) return toast('A soma dos valores fixos passa do total.');
  }

  const data = { source: d.source, month: d.month, title, category: d.category, amount, mode, participants };
  if (d.id) {
    const idx = state.expenses.findIndex((e) => e.id === d.id);
    if (idx >= 0) state.expenses[idx] = { id: d.id, ...data };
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
  if (t.dataset.open) return openEditor(t.dataset.open);
  if (t.dataset.new) return openEditor(null, t.dataset.new);
  if (t.hasAttribute('data-close')) return closeSheet();

  if (ui.draft) {
    if (t.dataset.person) {
      const id = t.dataset.person;
      if (id in ui.draft.sel) delete ui.draft.sel[id];
      else ui.draft.sel[id] = '';
      return renderSheet();
    }
    if (t.dataset.mode) { ui.draft.mode = t.dataset.mode; return renderSheet(); }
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
  if (t.hasAttribute('data-reset')) {
    if (!confirm('Apagar tudo e voltar aos dados de exemplo?')) return;
    state = seedState();
    save();
    ui.month = '2026-11';
    return render();
  }
});

document.addEventListener('input', (ev) => {
  if (!ui.draft) return;
  const f = ev.target.dataset.field;
  const fx = ev.target.dataset.fixed;
  if (f) ui.draft[f] = ev.target.value;
  if (fx) ui.draft.sel[fx] = ev.target.value;
  if (f || fx) updatePreview();
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && ui.draft) closeSheet();
});

render();
