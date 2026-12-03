'use strict';
/*
 * Finanças da Família — PWA offline.
 * Todos os dados ficam somente neste aparelho (localStorage + cópia no IndexedDB).
 */
const KEY = 'financas-familia-v1';
const VERSAO_APP = '1.0.4';

/* ================= utilidades ================= */
const $ = (s, el = document) => el.querySelector(s);
const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
const R = v => fmtBRL.format(r2(v));
const soma = (arr, f = x => x) => r2(arr.reduce((a, x) => a + (Number(f(x)) || 0), 0));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const numBR = v => (Number(v) || 0).toFixed(2).replace('.', ',');
function parseBR(s) {
  s = String(s ?? '').trim().replace(/[R$\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return isFinite(n) ? r2(n) : 0;
}

/* datas (sempre texto AAAA-MM-DD no fuso local) */
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const TESTE_HOJE = new URLSearchParams(location.search).get('hoje'); // só para testes: ?hoje=2026-12-15
const hoje = () => (TESTE_HOJE && /^\d{4}-\d\d-\d\d$/.test(TESTE_HOJE)) ? TESTE_HOJE : iso(new Date());
const mesDe = s => s.slice(0, 7);
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
const addDias = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const addMes = (m, n) => { const [y, mm] = m.split('-').map(Number); const d = new Date(y, mm - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const diasNoMes = m => { const [y, mm] = m.split('-').map(Number); return new Date(y, mm, 0).getDate(); };
const dataNoMes = (m, dia) => `${m}-${pad(Math.max(1, Math.min(Number(dia) || 1, diasNoMes(m))))}`;
const difDias = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_L = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const nomeMes = m => { const [y, mm] = m.split('-').map(Number); return `${MESES[mm - 1]}/${String(y).slice(2)}`; };
const nomeMesLongo = m => { const [y, mm] = m.split('-').map(Number); return `${MESES_L[mm - 1]} de ${y}`; };
const dataBR = s => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
const dataBRLonga = s => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
function quando(s) {
  const d = difDias(hoje(), s);
  if (d === 0) return 'hoje';
  if (d === 1) return 'amanhã';
  if (d === -1) return 'ontem';
  return `${SEMANA[parse(s).getDay()]} ${dataBR(s)}`;
}

/* ================= dados padrão ================= */
function padrao() {
  // Dados iniciais neutros. O plano da família é carregado pelo backup (Mais › Backup › Importar).
  const cat = (id, nome, icone) => ({ id, nome, icone, limite: 0, dia: null, acumula: false, fixa: ['energia', 'agua', 'celular'].includes(id), obs: '' });
  return {
    versao: 1,
    config: {
      caixaInicial: 0,
      dataInicial: iso(new Date()),
      reservaInicial: 0,
      metaReserva: 0,
      alertaPct: 80,
      taxaJuros: 25,
      adega: { diario: 0, dia1: 5, env1: 0, dia2: 20, env2: 0 },
      ultimoBackup: null
    },
    categorias: [
      cat('mercado', 'Mercado', '🛒'),
      cat('transporte', 'Transporte', '🚗'),
      cat('adega', 'Adega', '🍷'),
      cat('lazer', 'Lazer', '🎈'),
      cat('energia', 'Energia', '💡'),
      cat('agua', 'Água', '🚰'),
      cat('celular', 'Celular e internet', '📱'),
      cat('farmacia', 'Farmácia', '💊')
    ],
    entradas: [],
    dividas: [],
    lancamentos: [] // {id, tipo: gasto|entrada|divida|reserva|ajuste, valor, data, cat, obs, ref}
  };
}

/* ================= persistência ================= */
function migrar(s) {
  const p = padrao();
  if (!s || typeof s !== 'object') return p;
  s.config = { ...p.config, ...(s.config || {}), adega: { ...p.config.adega, ...((s.config || {}).adega || {}) } };
  for (const k of ['categorias', 'entradas', 'dividas', 'lancamentos']) if (!Array.isArray(s[k])) s[k] = p[k];
  s.dividas.forEach(d => { d.jurosPagos = d.jurosPagos || {}; });
  const FIXAS = ['cuidadora', 'energia', 'agua', 'celular'];
  s.categorias.forEach(c => { if (c.fixa === undefined) c.fixa = FIXAS.includes(c.id); });
  s.versao = 1;
  return s;
}
function carregar() {
  try { const raw = localStorage.getItem(KEY); if (raw) return migrar(JSON.parse(raw)); } catch (e) { console.warn(e); }
  return null;
}
let S = carregar() || padrao();
let primeiraVez = !localStorage.getItem(KEY);

let syncTimer = null;
function salvar() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast('Não consegui salvar. Libere espaço no celular e tente de novo.'); }
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sincronizarIDB, 400);
}

/* IndexedDB: cópia de segurança do estado + lista de lembretes para o service worker */
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('financas-familia', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbSet(k, v) {
  const db = await idb();
  return new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}
async function idbGet(k) {
  const db = await idb();
  return new Promise((res, rej) => { const rq = db.transaction('kv').objectStore('kv').get(k); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); });
}
async function sincronizarIDB() {
  try {
    await idbSet('estado', JSON.stringify(S));
    await idbSet('lembretes', lembretesParaNotificar());
  } catch (e) { /* IndexedDB indisponível: segue só com localStorage */ }
}

/* ================= cálculos ================= */
const catPorId = id => S.categorias.find(c => c.id === id);
const L = () => S.lancamentos;
const noMes = (l, m) => l.data.startsWith(m);

function caixa() {
  let c = Number(S.config.caixaInicial) || 0;
  for (const l of L()) {
    if (l.tipo === 'entrada' || l.tipo === 'ajuste') c += l.valor;
    else c -= l.valor; // gasto, divida, reserva (depósito positivo / retirada negativa)
  }
  return r2(c);
}
const reservaTotal = () => r2((Number(S.config.reservaInicial) || 0) + soma(L().filter(l => l.tipo === 'reserva'), l => l.valor));
const gastoCat = (cat, m) => soma(L().filter(l => l.tipo === 'gasto' && l.cat === cat && noMes(l, m)), l => l.valor);
const gastoCatPeriodo = (cat, ini, fim) => soma(L().filter(l => l.tipo === 'gasto' && l.cat === cat && l.data >= ini && l.data <= fim), l => l.valor);

/* limite do mês; categorias "acumula" (ex.: gás) somam o que sobrou dos meses anteriores */
function limiteEfetivo(c, m) {
  if (!c.acumula) return Number(c.limite) || 0;
  const m0 = mesDe(S.config.dataInicial);
  let meses = 0;
  for (let x = m0; x < m; x = addMes(x, 1)) meses++;
  const gastoAntes = soma(L().filter(l => l.tipo === 'gasto' && l.cat === c.id && l.data < m + '-01'), l => l.valor);
  return r2((Number(c.limite) || 0) * (meses + 1) - gastoAntes);
}

function entradasDoMes(m) {
  return S.entradas
    .filter(e => !e.mes || e.mes === m)
    .map(e => {
      const lanc = L().find(l => l.tipo === 'entrada' && l.ref && l.ref.entrada === e.id && l.ref.mes === m);
      return { e, data: dataNoMes(m, e.dia), lanc };
    })
    .sort((a, b) => a.data.localeCompare(b.data));
}

/* ---------- contas fixas ---------- */
function contasFixasDoMes(m) {
  return S.categorias.filter(c => c.fixa).map(c => {
    const lanc = L().find(l => l.tipo === 'gasto' && l.ref && l.ref.conta === c.id && l.ref.mes === m);
    return { c, lanc, data: c.dia ? dataNoMes(m, c.dia) : null };
  }).sort((a, b) => (a.data || '99').localeCompare(b.data || '99'));
}

/* ---------- dívidas ---------- */
const mesQuitacao = d => d.quitadaEm ? mesDe(d.quitadaEm) : (d.quitarEm || null);

function planoMes(m) {
  const atual = mesDe(hoje());
  const itens = [];
  for (const d of S.dividas) {
    if (d.quitadaEm && mesDe(d.quitadaEm) < m) continue;
    const mq = mesQuitacao(d);
    // projeção de meses futuros: considera que o plano foi cumprido
    if (!d.quitadaEm && mq && mq < m && m > atual) continue;
    const quitar = !!d.quitadaEm || (mq && mq <= m);
    const valor = quitar ? Number(d.valor) : Number(d.juros);
    const dia = quitar && mq === m && d.diaQuitacao ? d.diaQuitacao : d.dia;
    const feito = quitar ? !!d.quitadaEm : !!d.jurosPagos[m];
    itens.push({
      d, m, acao: quitar ? 'quitar' : 'juros', valor, data: dataNoMes(m, dia), feito,
      atrasada: quitar && !d.quitadaEm && mq < m
    });
  }
  return itens.sort((a, b) => a.data.localeCompare(b.data) || a.d.nome.localeCompare(b.d.nome));
}
function resumoDividas() {
  const total = soma(S.dividas, d => d.valor);
  const quitado = soma(S.dividas.filter(d => d.quitadaEm), d => d.valor);
  const abertas = S.dividas.filter(d => !d.quitadaEm);
  const jurosMes = soma(abertas, d => d.juros);
  let fim = null, semPrevisao = false;
  for (const d of S.dividas) {
    const mq = mesQuitacao(d);
    if (!d.quitadaEm && !mq) semPrevisao = true;
    if (mq && (!fim || mq > fim)) fim = mq;
  }
  return { total, quitado, falta: r2(total - quitado), jurosMes, abertas: abertas.length, fim: semPrevisao ? null : fim, semPrevisao };
}
function mesesDoPlano() {
  const ini = mesDe(S.config.dataInicial);
  let fim = ini;
  for (const d of S.dividas) { const mq = mesQuitacao(d); if (mq && mq > fim) fim = mq; }
  const out = [];
  for (let m = ini; m <= fim && out.length < 60; m = addMes(m, 1)) out.push(m);
  return out;
}

/* ---------- adega ---------- */
function adegaInfo() {
  const t = hoje(), m = mesDe(t), dia = Number(t.slice(8));
  const a = S.config.adega, c = catPorId('adega');
  let ini, fim, valor, nome;
  if (dia >= a.dia2) { ini = dataNoMes(m, a.dia2); fim = addDias(dataNoMes(addMes(m, 1), a.dia1), -1); valor = a.env2; nome = '2º envelope'; }
  else if (dia >= a.dia1) { ini = dataNoMes(m, a.dia1); fim = addDias(dataNoMes(m, a.dia2), -1); valor = a.env1; nome = '1º envelope'; }
  else { ini = dataNoMes(addMes(m, -1), a.dia2); fim = addDias(dataNoMes(m, a.dia1), -1); valor = a.env2; nome = '2º envelope'; }
  const gHoje = gastoCatPeriodo('adega', t, t);
  const gEnv = gastoCatPeriodo('adega', ini, fim);
  const gMes = gastoCat('adega', m);
  const limMes = c ? Number(c.limite) : r2(a.env1 + a.env2);
  const diasRest = difDias(t, fim) + 1;
  return {
    diario: a.diario, gHoje, restaHoje: r2(a.diario - gHoje),
    env: { nome, ini, fim, valor, gasto: gEnv, resta: r2(valor - gEnv), diasRest, porDia: diasRest > 0 ? r2(Math.max(0, valor - gEnv) / diasRest) : 0 },
    limMes, gMes, restaMes: r2(limMes - gMes)
  };
}

/* ---------- sobra prevista ---------- */
function sobraPrevista(m) {
  const cx = caixa();
  const ents = entradasDoMes(m);
  const aReceber = soma(ents.filter(x => !x.lanc), x => x.e.valor);
  let gastosRest = 0;
  for (const c of S.categorias) gastosRest += Math.max(0, limiteEfetivo(c, m) - gastoCat(c.id, m));
  const plano = planoMes(m);
  const divPend = soma(plano.filter(i => !i.feito), i => i.valor);
  const planejada = r2(soma(ents, x => x.e.valor) - soma(S.categorias, c => c.limite) - soma(plano, i => i.valor));
  return { sobra: r2(cx + aReceber - gastosRest - divPend), cx, aReceber, gastosRest: r2(gastosRest), divPend, planejada };
}

/* ---------- próximos compromissos ---------- */
function proximos(dias = 7) {
  const t = hoje(), fim = addDias(t, dias), atual = mesDe(t);
  const meses = [atual];
  for (let m = addMes(atual, 1); m <= mesDe(fim); m = addMes(m, 1)) meses.push(m);
  const out = [];
  for (const m of meses) {
    for (const i of planoMes(m)) {
      if (i.feito) continue;
      const vencido = i.data < t;
      if (vencido && m !== atual) continue;
      if (i.data > fim) continue;
      out.push({ data: i.data, tipo: 'divida', vencido, ic: '💳', valor: i.valor, titulo: `${i.acao === 'quitar' ? 'Quitar' : 'Juros'} ${i.d.nome}`, acao: i.acao, id: i.d.id, mes: m });
    }
    for (const c of S.categorias) {
      if (!c.dia) continue;
      const data = dataNoMes(m, c.dia);
      const falta = r2(limiteEfetivo(c, m) - gastoCat(c.id, m));
      if (falta <= 0 || data > fim || (data < t && m !== atual)) continue;
      if (data < t && m === atual) out.push({ data, tipo: 'conta', vencido: true, ic: c.icone, valor: falta, titulo: c.nome, cat: c.id });
      else if (data >= t) out.push({ data, tipo: 'conta', ic: c.icone, valor: falta, titulo: c.nome, cat: c.id });
    }
    const a = S.config.adega;
    for (const [dia, v] of [[a.dia1, a.env1], [a.dia2, a.env2]]) {
      const data = dataNoMes(m, dia);
      if (data >= t && data <= fim) out.push({ data, tipo: 'separar', ic: '✉️', valor: v, titulo: 'Separar dinheiro (envelope da adega e contas)' });
    }
    for (const x of entradasDoMes(m)) {
      if (!x.lanc && x.data >= t && x.data <= fim) out.push({ data: x.data, tipo: 'receber', ic: '💵', valor: x.e.valor, titulo: `Receber: ${x.e.nome}`, id: x.e.id, mes: m });
    }
  }
  return out.sort((a, b) => a.data.localeCompare(b.data) || (a.tipo === 'receber') - (b.tipo === 'receber'));
}
function lembretesParaNotificar() {
  return proximos(3).filter(p => p.tipo !== 'receber').map(p => ({ data: p.data, texto: `${p.titulo} — ${R(p.valor)}${p.vencido ? ' (vencido)' : ''}` }));
}

/* ================= operações ================= */
function addLanc(l) {
  const novo = { id: uid(), data: hoje(), cat: null, obs: '', ref: null, ...l, valor: r2(l.valor) };
  S.lancamentos.push(novo);
  return novo;
}
function removerLanc(id) {
  const i = S.lancamentos.findIndex(l => l.id === id);
  if (i < 0) return;
  const l = S.lancamentos[i];
  if (l.ref && l.ref.divida) {
    const d = S.dividas.find(x => x.id === l.ref.divida);
    if (d) {
      if (l.ref.acao === 'juros' && d.jurosPagos[l.ref.mes] === l.id) delete d.jurosPagos[l.ref.mes];
      if (l.ref.acao === 'quitar' && d.quitLanc === l.id) { d.quitadaEm = null; d.quitLanc = null; }
    }
  }
  S.lancamentos.splice(i, 1);
}
function desfazivel(msg, id) {
  salvar(); render();
  toast(msg, 'Desfazer', () => { removerLanc(id); salvar(); render(); toast('Desfeito'); });
}

/* ================= interface: navegação ================= */
const PAI = {
  reserva: 'mais', historico: 'mais', lembretes: 'mais', backup: 'mais', config: 'mais', instalar: 'mais',
  geral: 'config', categorias: 'config', 'cfg-entradas': 'config', 'cfg-dividas': 'config'
};
const rota = () => (location.hash.slice(1) || 'inicio').split('?')[0];
let estadoTela = { divMes: null, histMes: null };

function render() {
  const r = TELAS[rota()] ? rota() : 'inicio';
  const { titulo, html } = TELAS[r]();
  $('#titulo').textContent = titulo;
  document.title = `${titulo} · Finanças`;
  $('#voltar').hidden = !PAI[r];
  $('#main').innerHTML = html;
  document.querySelectorAll('.nav a').forEach(a => {
    const ativo = a.dataset.r === r || a.dataset.r === PAI[r] || a.dataset.r === PAI[PAI[r]];
    a.classList.toggle('ativo', ativo);
    if (ativo) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

/* ================= telas ================= */
function barraCat(c, m) {
  const lim = limiteEfetivo(c, m), g = gastoCat(c.id, m);
  const p = lim > 0 ? g / lim : (g > 0 ? 1 : 0);
  const cls = p > 1 ? 'over' : p >= S.config.alertaPct / 100 ? 'alert' : '';
  let nota = '';
  if (p > 1) nota = `<small>Passou ${R(g - lim)} do limite</small>`;
  else if (cls) nota = `<small>${Math.round(p * 100)}% usado — resta ${R(lim - g)}</small>`;
  else if (c.acumula) nota = `<small class="info">Guardado acumulado: ${R(lim - g)}</small>`;
  return `<button class="catrow ${cls}" data-a="novo-gasto" data-cat="${esc(c.id)}" aria-label="Lançar gasto em ${esc(c.nome)}">
    <div class="catrow-top"><span>${esc(c.icone)} ${esc(c.nome)}</span><span class="val"><b>${R(g)}</b> / ${R(lim)}</span></div>
    <div class="bar"><i style="width:${Math.min(100, p * 100).toFixed(1)}%"></i></div>${nota}</button>`;
}
function itemProximo(p) {
  const tag = p.vencido ? '<span class="tag red">vencido</span>' : p.tipo === 'receber' ? '<span class="tag green">entrada</span>' : p.tipo === 'separar' ? '<span class="tag warn">separar</span>' : '';
  let attrs = '';
  if (p.tipo === 'divida') attrs = `data-a="ir-divida" data-mes="${p.mes}"`;
  else if (p.tipo === 'conta') attrs = `data-a="novo-gasto" data-cat="${esc(p.cat)}"`;
  else if (p.tipo === 'receber') attrs = `data-a="nova-entrada"`;
  else attrs = `data-a="ir" data-r="adega"`;
  return `<li><button class="row" ${attrs}><span class="ic">${p.ic}</span>
    <span class="tx"><b>${esc(p.titulo)}</b><span>${quando(p.data)} ${tag}</span></span>
    <span class="vl ${p.tipo === 'receber' ? 'pos' : ''}">${R(p.valor)}</span></button></li>`;
}

function cardContasFixas(m) {
  const cs = contasFixasDoMes(m);
  if (!cs.length) return '';
  const tot = soma(cs, x => x.c.limite), pago = soma(cs.filter(x => x.lanc), x => x.lanc.valor);
  const pend = cs.filter(x => !x.lanc).length;
  return `<section class="card">
    <div class="card-head"><h2>Contas fixas do mês</h2><span class="small muted num">${pend ? `${pend} a pagar` : '✓ todas pagas'}</span></div>
    <ul class="lista">${cs.map(x => `<li style="flex-wrap:wrap">
      <span class="ic">${esc(x.c.icone)}</span>
      <span class="tx"><b>${esc(x.c.nome)}</b><span>${x.data ? 'vence ' + quando(x.data) : 'sem dia definido'} · ${R(x.c.limite)}</span></span>
      ${x.lanc
        ? `<div class="card-head" style="width:100%;align-items:center"><span class="tag green">✓ Pago ${R(x.lanc.valor)} em ${dataBR(x.lanc.data)}</span><button class="link" data-a="conta-desfazer" data-id="${x.lanc.id}">Desfazer</button></div>`
        : `<div class="acoes2" style="width:100%;margin:6px 0 0"><button class="btn primary" data-a="conta-paguei" data-id="${esc(x.c.id)}">Paguei ${R(x.c.limite)}</button><button class="btn" data-a="conta-outro" data-id="${esc(x.c.id)}">Outro valor</button></div>`}
    </li>`).join('')}</ul>
    <div class="kv" style="margin-top:6px"><span class="muted">Pago</span><b>${R(pago)} de ${R(tot)}</b></div>
  </section>`;
}

function telaInicio() {
  const t = hoje(), m = mesDe(t);
  const cx = caixa(), res = reservaTotal(), meta = Number(S.config.metaReserva) || 0;
  const prox = proximos(7);
  const sp = sobraPrevista(m);
  const ad = adegaInfo();
  const pRes = meta > 0 ? Math.min(1, res / meta) : 0;
  const totLim = soma(S.categorias, c => limiteEfetivo(c, m));
  const totGasto = soma(S.categorias, c => gastoCat(c.id, m));
  const ub = S.config.ultimoBackup;
  const precisaBackup = S.lancamentos.length >= 10 && (!ub || difDias(ub.slice(0, 10), t) > 30);

  return {
    titulo: 'Início',
    html: `
    ${planoVazio() ? (temPlano()
      ? `<section class="card aviso">Seu plano ainda não foi carregado neste aparelho.<button class="btn big primary full" data-a="abrir-plano" style="margin-top:10px">🔑 Carregar meu plano</button></section>`
      : `<section class="card aviso">Bem-vindo! Se você tem o arquivo de backup do seu plano, importe em <a class="link" href="#backup">Mais › Backup</a>. Ou cadastre tudo em Mais › Configurações.</section>`) : ''}
    <section class="card">
      <div class="lbl">Saldo atual em caixa</div>
      <div class="big ${cx < 0 ? 'neg' : ''}">${R(cx)}</div>
      <div class="hero-sub"><span class="lbl">Guardado na reserva</span><b class="num">${R(res)}</b></div>
    </section>
    <div class="acoes2">
      <button class="btn big gasto" data-a="novo-gasto">− Gasto</button>
      <button class="btn big entrada" data-a="nova-entrada">+ Entrada</button>
    </div>

    ${cardContasFixas(m)}

    <section class="card">
      <h2>Próximos 7 dias</h2>
      ${prox.length ? `<ul class="lista">${prox.map(itemProximo).join('')}</ul>` : '<p class="vazio">Nenhum vencimento nos próximos 7 dias.</p>'}
    </section>

    <section class="card">
      <div class="card-head"><h2>Sobra prevista em ${MESES_L[Number(m.slice(5)) - 1]}</h2></div>
      <div class="mid ${sp.sobra < 0 ? 'neg' : 'pos'}">${R(sp.sobra)}</div>
      <p class="small muted" style="margin:6px 0 0">Caixa ${R(sp.cx)} + a receber ${R(sp.aReceber)} − gastos previstos ${R(sp.gastosRest)} − dívidas do mês ${R(sp.divPend)}. Pelo plano do mês: ${R(sp.planejada)}.</p>
    </section>

    <section class="card">
      <div class="card-head"><h2>Gastos do mês</h2><span class="small muted num">${R(totGasto)} / ${R(totLim)}</span></div>
      ${S.categorias.map(c => barraCat(c, m)).join('')}
      <p class="small muted" style="margin:8px 0 0">Toque numa categoria para lançar um gasto nela.</p>
    </section>

    <section class="card">
      <div class="card-head"><h2>Adega</h2><a class="link" href="#adega">Ver</a></div>
      <div class="grid2">
        <div><div class="lbl">Resta hoje</div><div class="mid ${ad.restaHoje < 0 ? 'neg' : ''}">${R(ad.restaHoje)}</div></div>
        <div><div class="lbl">Resta no mês</div><div class="mid ${ad.restaMes < 0 ? 'neg' : ''}">${R(ad.restaMes)}</div></div>
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h2>Reserva</h2><a class="link" href="#reserva">Ver</a></div>
      <div class="card-head"><span class="mid">${R(res)}</span><span class="muted small">meta ${R(meta)}</span></div>
      <div class="bar thick"><i style="width:${(pRes * 100).toFixed(1)}%"></i></div>
      <p class="small muted" style="margin:6px 0 0">${Math.round(pRes * 100)}% da meta</p>
    </section>

    ${precisaBackup ? `<section class="card aviso">Faz tempo que você não salva um backup. <a class="link" href="#backup">Fazer backup agora</a></section>` : ''}
    `
  };
}

function telaDividas() {
  const atual = mesDe(hoje());
  const m = estadoTela.divMes || atual;
  const rs = resumoDividas();
  const plano = planoMes(m);
  const totMes = soma(plano, i => i.valor);
  const pago = soma(plano.filter(i => i.feito), i => i.valor);
  const pQuit = rs.total > 0 ? rs.quitado / rs.total : 0;

  const card = i => {
    const d = i.d;
    const tag = i.acao === 'quitar'
      ? `<span class="tag ${i.atrasada ? 'red' : 'green'}">${i.atrasada ? 'QUITAR (atrasada)' : 'QUITAR'}</span>`
      : '<span class="tag">só juros</span>';
    let corpo;
    if (i.feito) {
      const txt = i.acao === 'quitar' ? `✓ Quitada em ${dataBR(d.quitadaEm)}` : (d.jurosPagos[m] === 'pre' ? '✓ Juros já pagos' : '✓ Juros pagos');
      corpo = `<div class="card-head" style="margin-top:8px"><b class="pos">${txt}</b><button class="link" data-a="div-desfazer" data-id="${d.id}" data-acao="${i.acao}" data-mes="${m}">Desfazer</button></div>`;
    } else {
      const jurosPri = i.acao === 'juros';
      corpo = `<div class="acoes2">
        <button class="btn ${jurosPri ? 'primary' : ''}" data-a="div-juros" data-id="${d.id}" data-mes="${m}">Paguei juros<br>${R(d.juros)}</button>
        <button class="btn ${!jurosPri ? 'primary' : ''}" data-a="div-quitar" data-id="${d.id}">Quitei<br>${R(d.valor)}</button>
      </div>`;
    }
    return `<section class="card divitem ${i.acao} ${i.feito ? 'feito' : ''} ${i.atrasada ? 'atrasada' : ''}">
      <div class="top-l"><div><h3>${esc(d.nome)} ${tag}</h3><span class="muted small">vence ${quando(i.data)}${d.obs ? ' · ' + esc(d.obs) : ''}</span></div>
      <div class="mid num">${R(i.valor)}</div></div>${corpo}</section>`;
  };

  const linhas = mesesDoPlano().map(mm => {
    const p = planoMes(mm);
    const q = p.filter(i => i.acao === 'quitar').map(i => i.d.id).join(', ') || '—';
    const ok = p.length > 0 && p.every(i => i.feito);
    return `<tr class="${mm === m ? 'atual' : ''} ${ok ? 'ok' : ''}"><td>${nomeMes(mm)}</td><td>${esc(q)}</td><td>${R(soma(p, i => i.valor))}</td></tr>`;
  }).join('');

  return {
    titulo: 'Dívidas',
    html: `
    <section class="card">
      <div class="grid2">
        <div><div class="lbl">Já quitado</div><div class="mid pos">${R(rs.quitado)}</div></div>
        <div><div class="lbl">Falta quitar</div><div class="mid">${R(rs.falta)}</div></div>
      </div>
      <div class="bar thick"><i style="width:${(pQuit * 100).toFixed(1)}%"></i></div>
      <div class="kv" style="margin-top:10px"><span class="muted">Término previsto</span><b>${rs.abertas === 0 ? 'Tudo quitado! 🎉' : rs.fim ? nomeMesLongo(rs.fim) : 'sem previsão'}</b></div>
      <div class="kv"><span class="muted">Dívidas em aberto</span><b>${rs.abertas} de ${S.dividas.length}</b></div>
      <div class="kv"><span class="muted">Juros por mês hoje</span><b>${R(rs.jurosMes)}</b></div>
    </section>

    <div class="mesnav">
      <button data-a="div-mes" data-d="-1" aria-label="Mês anterior">‹</button>
      <b>${nomeMesLongo(m)}</b>
      <button data-a="div-mes" data-d="1" aria-label="Próximo mês">›</button>
    </div>
    <section class="card">
      <div class="kv"><span class="muted">Total do mês</span><b>${R(totMes)}</b></div>
      <div class="kv"><span class="muted">Já pago</span><b class="pos">${R(pago)}</b></div>
      <div class="kv"><span class="muted">Falta pagar</span><b>${R(totMes - pago)}</b></div>
    </section>
    ${plano.length ? plano.map(card).join('') : '<p class="vazio">Nenhuma dívida neste mês.</p>'}

    <h2 class="sec-t">Plano de quitação</h2>
    <section class="card">
      <table class="tabela"><thead><tr><th>Mês</th><th>Quitar</th><th>Total</th></tr></thead><tbody>${linhas}</tbody></table>
      <p class="small muted" style="margin:8px 0 0">Quitação sempre pelo valor cheio, no vencimento, no lugar dos juros. As demais pagam só juros. Para mudar o mês de quitação: Mais › Configurações › Dívidas.</p>
    </section>

    <h2 class="sec-t">Todas as dívidas</h2>
    <section class="card"><ul class="lista">${S.dividas.map(d => `<li><span class="ic">${d.quitadaEm ? '✅' : '💳'}</span>
      <span class="tx"><b>${esc(d.nome)}</b><span>dia ${d.dia} · juros ${R(d.juros)} · ${d.quitadaEm ? 'quitada em ' + dataBRLonga(d.quitadaEm) : d.quitarEm ? 'quitar em ' + nomeMes(d.quitarEm) : 'sem data de quitação'}</span></span>
      <span class="vl">${R(d.valor)}</span></li>`).join('')}</ul></section>
    `
  };
}

function telaAdega() {
  const a = adegaInfo();
  const lancs = L().filter(l => l.tipo === 'gasto' && l.cat === 'adega' && l.data >= a.env.ini && l.data <= a.env.fim).sort((x, y) => y.data.localeCompare(x.data));
  const pct = (g, lim) => lim > 0 ? Math.min(100, g / lim * 100) : 0;
  const cls = (g, lim) => lim > 0 && g / lim >= S.config.alertaPct / 100 ? 'red' : '';
  return {
    titulo: 'Adega',
    html: `
    <section class="card">
      <div class="lbl">Ainda pode gastar hoje</div>
      <div class="big ${a.restaHoje < 0 ? 'neg' : ''}">${R(a.restaHoje)}</div>
      <div class="bar thick ${cls(a.gHoje, a.diario)}"><i style="width:${pct(a.gHoje, a.diario)}%"></i></div>
      <p class="small muted" style="margin:6px 0 0">Gasto hoje ${R(a.gHoje)} de ${R(a.diario)} por dia${a.restaHoje < 0 ? ' — <b class="neg">passou do limite de hoje</b>' : ''}</p>
    </section>
    <button class="btn big primary full" data-a="novo-gasto" data-cat="adega" style="margin-bottom:12px">🍷 Lançar gasto na adega</button>
    <section class="card">
      <h2>${a.env.nome} (${dataBR(a.env.ini)} a ${dataBR(a.env.fim)})</h2>
      <div class="card-head"><span class="mid ${a.env.resta < 0 ? 'neg' : ''}">${R(a.env.resta)}</span><span class="muted small">de ${R(a.env.valor)}</span></div>
      <div class="bar thick ${cls(a.env.gasto, a.env.valor)}"><i style="width:${pct(a.env.gasto, a.env.valor)}%"></i></div>
      <p class="small muted" style="margin:6px 0 0">Restam ${a.env.diasRest} dia(s) neste envelope: dá ${R(a.env.porDia)} por dia.</p>
    </section>
    <section class="card">
      <h2>Mês</h2>
      <div class="card-head"><span class="mid ${a.restaMes < 0 ? 'neg' : ''}">${R(a.restaMes)}</span><span class="muted small">resta de ${R(a.limMes)}</span></div>
      <div class="bar thick ${cls(a.gMes, a.limMes)}"><i style="width:${pct(a.gMes, a.limMes)}%"></i></div>
      <p class="small muted" style="margin:6px 0 0">Separe ${R(S.config.adega.env1)} no dia ${S.config.adega.dia1} e ${R(S.config.adega.env2)} no dia ${S.config.adega.dia2}.</p>
    </section>
    <section class="card"><h2>Gastos deste envelope</h2>
      ${lancs.length ? `<ul class="lista">${lancs.map(itemLanc).join('')}</ul>` : '<p class="vazio">Nenhum gasto neste envelope ainda.</p>'}
    </section>`
  };
}

function telaMais() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const item = (href, ic, t, s) => `<li><a href="#${href}"><span class="ic">${ic}</span><span>${t}<small>${s}</small></span><span class="chev">›</span></a></li>`;
  return {
    titulo: 'Mais',
    html: `<ul class="menu">
      ${item('reserva', '🏦', 'Reserva', `${R(reservaTotal())} de ${R(S.config.metaReserva)}`)}
      ${item('historico', '📊', 'Histórico mensal', 'Entradas, gastos e lançamentos por mês')}
      ${item('lembretes', '🔔', 'Lembretes e notificações', 'Vencimentos e dias 5 e 20')}
      ${item('backup', '💾', 'Backup', 'Exportar e importar seus dados')}
      ${item('config', '⚙️', 'Configurações', 'Valores, categorias, entradas, dívidas')}
      ${standalone ? '' : item('instalar', '📲', 'Instalar no celular', 'Usar como aplicativo, sem internet')}
    </ul>
    <p class="small muted" style="text-align:center">Seus dados ficam só neste aparelho. Faça backup de vez em quando.<br>Versão ${VERSAO_APP}</p>`
  };
}

function telaReserva() {
  const res = reservaTotal(), meta = Number(S.config.metaReserva) || 0;
  const p = meta > 0 ? Math.min(1, res / meta) : 0;
  const sp = sobraPrevista(mesDe(hoje()));
  const movs = L().filter(l => l.tipo === 'reserva').sort((a, b) => b.data.localeCompare(a.data));
  return {
    titulo: 'Reserva',
    html: `
    <section class="card">
      <div class="lbl">Total guardado</div>
      <div class="big">${R(res)}</div>
      <div class="bar thick"><i style="width:${(p * 100).toFixed(1)}%"></i></div>
      <div class="kv" style="margin-top:10px"><span class="muted">Meta (2 meses de despesas)</span><b>${R(meta)}</b></div>
      <div class="kv"><span class="muted">Falta</span><b>${R(Math.max(0, meta - res))}</b></div>
      <div class="kv"><span class="muted">Progresso</span><b>${Math.round(p * 100)}%</b></div>
    </section>
    <div class="acoes2">
      <button class="btn big primary" data-a="reserva-dep">Depositar</button>
      <button class="btn big" data-a="reserva-ret">Retirar</button>
    </div>
    <section class="card"><div class="kv"><span class="muted">Sobra prevista deste mês</span><b class="${sp.sobra < 0 ? 'neg' : 'pos'}">${R(sp.sobra)}</b></div>
      <p class="small muted" style="margin:4px 0 0">Depósitos saem do caixa e entram na reserva.</p></section>
    <section class="card"><h2>Movimentações</h2>
      ${movs.length ? `<ul class="lista">${movs.map(itemLanc).join('')}</ul>` : '<p class="vazio">Nenhum depósito ainda. Toque em Depositar quando guardar dinheiro.</p>'}
    </section>`
  };
}

const TIPO_INFO = {
  entrada: { ic: '💵', nome: 'Entrada' },
  divida: { ic: '💳', nome: 'Dívida' },
  reserva: { ic: '🏦', nome: 'Reserva' },
  ajuste: { ic: '⚖️', nome: 'Ajuste de caixa' }
};
function itemLanc(l) {
  let ic, titulo, sinal, cls = '';
  if (l.tipo === 'gasto') { const c = catPorId(l.cat); ic = c ? c.icone : '•'; titulo = c ? c.nome : 'Sem categoria'; sinal = '−'; }
  else {
    const t = TIPO_INFO[l.tipo]; ic = t.ic;
    if (l.tipo === 'entrada') { titulo = l.obs || 'Entrada'; sinal = '+'; cls = 'pos'; }
    else if (l.tipo === 'divida') { titulo = l.obs || 'Pagamento de dívida'; sinal = '−'; }
    else if (l.tipo === 'reserva') { titulo = l.valor >= 0 ? 'Depósito na reserva' : 'Retirada da reserva'; sinal = l.valor >= 0 ? '' : '−'; cls = l.valor >= 0 ? 'pos' : ''; }
    else { titulo = 'Ajuste de caixa'; sinal = l.valor >= 0 ? '+' : '−'; }
  }
  const sub = [quando(l.data), l.tipo === 'gasto' || l.tipo === 'reserva' || l.tipo === 'ajuste' ? l.obs : ''].filter(Boolean).map(esc).join(' · ');
  return `<li><button class="row" data-a="editar" data-id="${l.id}"><span class="ic">${ic}</span>
    <span class="tx"><b>${esc(titulo)}</b><span>${sub}</span></span>
    <span class="vl ${cls}">${sinal}${R(Math.abs(l.valor))}</span></button></li>`;
}

function telaHistorico() {
  const m = estadoTela.histMes || mesDe(hoje());
  const ls = L().filter(l => noMes(l, m)).sort((a, b) => b.data.localeCompare(a.data) || b.id.localeCompare(a.id));
  const t = tp => soma(ls.filter(l => l.tipo === tp), l => l.valor);
  const ent = t('entrada'), gas = t('gasto'), div = t('divida'), res = t('reserva'), aj = t('ajuste');
  const resultado = r2(ent + aj - gas - div);
  const porDia = {};
  for (const l of ls) (porDia[l.data] = porDia[l.data] || []).push(l);
  const catsUsadas = S.categorias.filter(c => gastoCat(c.id, m) > 0);
  return {
    titulo: 'Histórico',
    html: `
    <div class="mesnav">
      <button data-a="hist-mes" data-d="-1" aria-label="Mês anterior">‹</button>
      <b>${nomeMesLongo(m)}</b>
      <button data-a="hist-mes" data-d="1" aria-label="Próximo mês">›</button>
    </div>
    <section class="card">
      <div class="kv"><span>💵 Entradas</span><b class="pos">${R(ent)}</b></div>
      <div class="kv"><span>🛒 Gastos</span><b>${R(gas)}</b></div>
      <div class="kv"><span>💳 Dívidas pagas</span><b>${R(div)}</b></div>
      ${aj ? `<div class="kv"><span>⚖️ Ajustes de caixa</span><b>${R(aj)}</b></div>` : ''}
      <div class="kv"><span><b>Sobrou no mês</b></span><b class="${resultado < 0 ? 'neg' : 'pos'}">${R(resultado)}</b></div>
      <div class="kv"><span>🏦 Guardado na reserva</span><b>${R(res)}</b></div>
    </section>
    <section class="card"><h2>Gastos por categoria</h2>
      ${catsUsadas.length ? catsUsadas.map(c => barraCat(c, m)).join('') : '<p class="vazio">Nenhum gasto neste mês.</p>'}
    </section>
    <h2 class="sec-t">Lançamentos (${ls.length})</h2>
    ${Object.keys(porDia).length ? Object.entries(porDia).map(([d, arr]) => `<section class="card"><h2>${dataBRLonga(d)}</h2><ul class="lista">${arr.map(itemLanc).join('')}</ul></section>`).join('')
      : '<section class="card"><p class="vazio">Nenhum lançamento neste mês.</p></section>'}
    <p class="small muted" style="text-align:center">Toque num lançamento para corrigir ou excluir.</p>`
  };
}

function telaLembretes() {
  const sup = 'Notification' in window;
  const perm = sup ? Notification.permission : 'indisponivel';
  const prox = proximos(30);
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  let estado;
  if (!sup) estado = ios && !standalone ? 'No iPhone, as notificações só funcionam depois de instalar o app na Tela de Início (iOS 16.4 ou mais novo).' : 'Este navegador não permite notificações. Use os lembretes na agenda abaixo.';
  else if (perm === 'granted') estado = '✓ Notificações ativadas. Você será avisado ao abrir o app (e, no Android, também em segundo plano quando o sistema permitir).';
  else if (perm === 'denied') estado = 'As notificações foram bloqueadas. Libere nas configurações do celular (Notificações › Finanças) ou use a agenda.';
  else estado = 'Ative para receber avisos dos vencimentos de hoje e amanhã.';
  return {
    titulo: 'Lembretes',
    html: `
    <section class="card">
      <h2>Notificações do app</h2>
      <p style="margin-top:0">${estado}</p>
      ${sup && perm === 'default' ? '<button class="btn big primary full" data-a="notif-ativar">🔔 Ativar notificações</button>' : ''}
      ${sup && perm === 'granted' ? '<button class="btn full" data-a="notif-teste">Enviar notificação de teste</button>' : ''}
    </section>
    <section class="card">
      <h2>Lembretes na agenda do celular</h2>
      <p style="margin-top:0">O jeito mais garantido: adiciona na agenda (Google Agenda ou Calendário do iPhone) todos os vencimentos dos próximos 12 meses e os dias de separar dinheiro, com alarme às 9h e na véspera às 20h.</p>
      <button class="btn big primary full" data-a="ics">📅 Adicionar na agenda</button>
      <p class="small muted">Se mudar o plano, gere de novo. Antes, apague os eventos antigos "Finanças" da agenda para não duplicar.</p>
    </section>
    <section class="card"><h2>Próximos 30 dias</h2>
      ${prox.length ? `<ul class="lista">${prox.map(itemProximo).join('')}</ul>` : '<p class="vazio">Nada nos próximos 30 dias.</p>'}
    </section>`
  };
}

function telaBackup() {
  const ub = S.config.ultimoBackup;
  return {
    titulo: 'Backup',
    html: `
    <section class="card">
      <h2>Exportar</h2>
      <p style="margin-top:0">Salva todos os dados num arquivo JSON. Guarde no Google Drive, iCloud, e-mail ou WhatsApp.</p>
      <p class="small muted">Último backup: ${ub ? dataBRLonga(ub.slice(0, 10)) : 'nunca'}</p>
      <div class="stack">
        <button class="btn big primary full" data-a="exportar-share">📤 Compartilhar backup</button>
        <button class="btn full" data-a="exportar">⬇️ Baixar arquivo</button>
      </div>
    </section>
    <section class="card">
      <h2>Importar</h2>
      <p style="margin-top:0">Restaura um backup. <b>Substitui</b> todos os dados atuais deste aparelho.</p>
      <label class="btn big full" for="arq-import">📥 Escolher arquivo de backup</label>
      <input type="file" id="arq-import" accept="application/json,.json" hidden>
    </section>
    <section class="card">
      <h2>Recomeçar</h2>
      <p style="margin-top:0">Apaga tudo e volta aos valores iniciais do plano.</p>
      <button class="btn full" style="color:var(--danger)" data-a="resetar">Apagar todos os dados</button>
    </section>`
  };
}

function telaInstalar() {
  return {
    titulo: 'Instalar',
    html: `
    ${deferredInstall ? '<button class="btn big primary full" data-a="instalar" style="margin-bottom:12px">📲 Instalar agora</button>' : ''}
    <section class="card"><h2>Android (Chrome)</h2>
      <ol class="passos"><li>Abra este site no <b>Chrome</b>.</li><li>Toque no menu <b>⋮</b> (canto superior direito).</li><li>Toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</li><li>Confirme. O ícone "Finanças" aparece com seus outros apps.</li></ol>
    </section>
    <section class="card"><h2>iPhone (Safari)</h2>
      <ol class="passos"><li>Abra este site no <b>Safari</b>.</li><li>Toque em <b>Compartilhar</b> (quadrado com seta para cima).</li><li>Role e toque em <b>Adicionar à Tela de Início</b>.</li><li>Toque em <b>Adicionar</b>.</li></ol>
      <p class="small muted">Importante no iPhone: os dados do app instalado são separados dos dados do Safari. Use sempre pelo ícone.</p>
    </section>`
  };
}

/* ---------- configurações ---------- */
function telaConfig() {
  const item = (href, ic, t, s) => `<li><a href="#${href}"><span class="ic">${ic}</span><span>${t}<small>${s}</small></span><span class="chev">›</span></a></li>`;
  return {
    titulo: 'Configurações',
    html: `<ul class="menu">
      ${item('geral', '🔧', 'Geral', 'Caixa, reserva, adega, alertas')}
      ${item('categorias', '🏷️', 'Categorias e limites', `${S.categorias.length} categorias · ${R(soma(S.categorias, c => c.limite))}/mês`)}
      ${item('cfg-entradas', '💵', 'Entradas fixas', `${R(soma(S.entradas.filter(e => !e.mes), e => e.valor))}/mês`)}
      ${item('cfg-dividas', '💳', 'Dívidas', `${S.dividas.length} dívidas · plano de quitação`)}
    </ul>`
  };
}
const fNum = (bind, v, label) => `<label class="fld">${label}<input class="in" inputmode="decimal" data-bind="${bind}" data-t="num" value="${numBR(v)}"></label>`;
const fInt = (bind, v, label) => `<label class="fld">${label}<input class="in" type="number" inputmode="numeric" min="1" max="31" data-bind="${bind}" data-t="int" value="${v ?? ''}"></label>`;
const fTxt = (bind, v, label, extra = '') => `<label class="fld">${label}<input class="in" data-bind="${bind}" value="${esc(v)}" ${extra}></label>`;

function telaGeral() {
  const c = S.config;
  return {
    titulo: 'Geral',
    html: `
    <section class="card stack">
      <h2>Caixa</h2>
      <div class="fgrid">${fNum('config.caixaInicial', c.caixaInicial, 'Caixa inicial (R$)')}
      <label class="fld">Data inicial<input class="in" type="date" data-bind="config.dataInicial" value="${esc(c.dataInicial)}"></label></div>
      <p class="small muted" style="margin:0">Saldo atual calculado: <b>${R(caixa())}</b></p>
      <button class="btn full" data-a="conferir-caixa">⚖️ Conferir caixa (ajustar ao valor real)</button>
    </section>
    <section class="card stack">
      <h2>Reserva</h2>
      <div class="fgrid">${fNum('config.metaReserva', c.metaReserva, 'Meta (R$)')}${fNum('config.reservaInicial', c.reservaInicial, 'Já guardado antes (R$)')}</div>
    </section>
    <section class="card stack">
      <h2>Adega</h2>
      ${fNum('config.adega.diario', c.adega.diario, 'Limite diário (R$)')}
      <div class="fgrid">${fInt('config.adega.dia1', c.adega.dia1, '1º envelope: dia')}${fNum('config.adega.env1', c.adega.env1, 'Valor (R$)')}</div>
      <div class="fgrid">${fInt('config.adega.dia2', c.adega.dia2, '2º envelope: dia')}${fNum('config.adega.env2', c.adega.env2, 'Valor (R$)')}</div>
      <p class="small muted" style="margin:0">O limite mensal da adega é o da categoria Adega (em Categorias).</p>
    </section>
    <section class="card stack">
      <h2>Alertas e juros</h2>
      <div class="fgrid">${fInt('config.alertaPct', c.alertaPct, 'Barra vermelha a partir de (%)').replace('max="31"', 'max="100"')}
      ${fNum('config.taxaJuros', c.taxaJuros, 'Juros padrão (% ao mês)')}</div>
    </section>`
  };
}

function telaCategorias() {
  return {
    titulo: 'Categorias',
    html: `
    <section class="card"><div class="kv"><span class="muted">Total dos limites</span><b id="tot-cfg">${R(soma(S.categorias, c => c.limite))}</b></div></section>
    <section class="card">
    ${S.categorias.map((c, i) => `<div class="cfg-item">
      <div class="head"><input class="in" aria-label="Ícone" data-bind="categorias.${i}.icone" value="${esc(c.icone)}"><input class="in" aria-label="Nome" data-bind="categorias.${i}.nome" value="${esc(c.nome)}"></div>
      <div class="fgrid">${fNum(`categorias.${i}.limite`, c.limite, 'Limite mensal (R$)')}${fInt(`categorias.${i}.dia`, c.dia, 'Dia de vencimento')}</div>
      <div class="rodape"><label class="chk"><input type="checkbox" data-bind="categorias.${i}.acumula" data-t="bool" ${c.acumula ? 'checked' : ''}> Acumula sobra (ex.: gás)</label>
      <label class="chk"><input type="checkbox" data-bind="categorias.${i}.fixa" data-t="bool" ${c.fixa ? 'checked' : ''}> Conta fixa (botão "Paguei")</label>
      ${c.id === 'adega' ? '<span class="small muted">usada na tela Adega</span>' : `<button class="link danger" data-a="del-item" data-list="categorias" data-i="${i}">Remover</button>`}</div>
    </div>`).join('')}
    </section>
    <button class="btn big full" data-a="add-cat">+ Nova categoria</button>`
  };
}

function telaCfgEntradas() {
  return {
    titulo: 'Entradas fixas',
    html: `
    <section class="card"><div class="kv"><span class="muted">Total fixo por mês</span><b id="tot-cfg">${R(soma(S.entradas.filter(e => !e.mes), e => e.valor))}</b></div>
    <p class="small muted" style="margin:4px 0 0">Preencha "Só no mês" para entradas extras de um mês específico.</p></section>
    <section class="card">
    ${S.entradas.map((e, i) => `<div class="cfg-item stack">
      ${fTxt(`entradas.${i}.nome`, e.nome, 'Nome')}
      <div class="fgrid">${fInt(`entradas.${i}.dia`, e.dia, 'Dia')}${fNum(`entradas.${i}.valor`, e.valor, 'Valor (R$)')}</div>
      <div class="fgrid"><label class="fld">Só no mês (opcional)<input class="in" type="month" data-bind="entradas.${i}.mes" data-null="1" value="${esc(e.mes || '')}"></label>
      ${fTxt(`entradas.${i}.obs`, e.obs || '', 'Observação')}</div>
      <div class="rodape"><span></span><button class="link danger" data-a="del-item" data-list="entradas" data-i="${i}">Remover</button></div>
    </div>`).join('')}
    </section>
    <button class="btn big full" data-a="add-ent">+ Nova entrada</button>`
  };
}

function telaCfgDividas() {
  return {
    titulo: 'Dívidas',
    html: `
    <section class="card"><div class="kv"><span class="muted">Total (valor cheio)</span><b id="tot-cfg">${R(soma(S.dividas, d => d.valor))}</b></div>
    <p class="small muted" style="margin:4px 0 0">"Quitar em" define o mês do plano. "Dia da quitação" é opcional (ex.: K e L no dia 15).</p></section>
    <section class="card">
    ${S.dividas.map((d, i) => `<div class="cfg-item stack">
      <div class="fgrid">${fTxt(`dividas.${i}.nome`, d.nome, 'Nome')}${fInt(`dividas.${i}.dia`, d.dia, 'Dia de vencimento')}</div>
      <div class="fgrid">${fNum(`dividas.${i}.valor`, d.valor, 'Valor cheio (R$)')}${fNum(`dividas.${i}.juros`, d.juros, 'Juros/mês (R$)')}</div>
      <div class="fgrid"><label class="fld">Quitar em<input class="in" type="month" data-bind="dividas.${i}.quitarEm" data-null="1" value="${esc(d.quitarEm || '')}"></label>${fInt(`dividas.${i}.diaQuitacao`, d.diaQuitacao, 'Dia da quitação')}</div>
      ${fTxt(`dividas.${i}.obs`, d.obs || '', 'Observação')}
      <div class="rodape">
        <button class="link" data-a="juros-auto" data-i="${i}">Juros = ${numBR(S.config.taxaJuros)}% do valor</button>
        ${d.quitadaEm ? `<button class="link" data-a="reabrir" data-i="${i}">Reabrir (quitada ${dataBR(d.quitadaEm)})</button>` : ''}
        <button class="link danger" data-a="del-item" data-list="dividas" data-i="${i}">Remover</button>
      </div>
    </div>`).join('')}
    </section>
    <button class="btn big full" data-a="add-div">+ Nova dívida</button>`
  };
}

const TELAS = {
  inicio: telaInicio, dividas: telaDividas, adega: telaAdega, mais: telaMais, reserva: telaReserva,
  historico: telaHistorico, lembretes: telaLembretes, backup: telaBackup, instalar: telaInstalar,
  config: telaConfig, geral: telaGeral, categorias: telaCategorias, 'cfg-entradas': telaCfgEntradas, 'cfg-dividas': telaCfgDividas
};

/* ================= folha inferior (sheet) ================= */
let ultimoFoco = null;
function abrirSheet(html) {
  if ($('#sheet').hidden) ultimoFoco = document.activeElement;
  $('#sheet').innerHTML = html;
  $('#sheet').hidden = false;
  $('#sheet-bg').hidden = false;
  document.body.style.overflow = 'hidden';
  const x = $('#sheet .x'); if (x) x.focus({ preventScroll: true });
}
function fecharSheet() {
  $('#sheet').hidden = true; $('#sheet-bg').hidden = true; $('#sheet').innerHTML = '';
  document.body.style.overflow = '';
  KP = null;
  if (ultimoFoco && ultimoFoco.focus) ultimoFoco.focus({ preventScroll: true });
}
document.addEventListener('keydown', e => {
  if ($('#sheet').hidden) return;
  if (e.key === 'Escape') fecharSheet();
  if (KP && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) {
    if (/^\d$/.test(e.key)) teclar(e.key);
    else if (e.key === 'Backspace') teclar('del');
    else if (e.key === 'Enter' && KP.modo !== 'gasto') salvarKP();
  }
});

/* ---------- teclado numérico ---------- */
let KP = null;
const TITULOS_KP = { gasto: 'Novo gasto', livre: 'Outra entrada', dep: 'Depositar na reserva', ret: 'Retirar da reserva', fixa: 'Valor recebido', conta: 'Valor pago' };
function abrirKeypad(opts) {
  KP = { cent: 0, modo: 'gasto', cat: null, ...opts };
  let acao;
  if (KP.modo === 'gasto') {
    const lista = KP.cat ? S.categorias.filter(c => c.id === KP.cat) : S.categorias;
    acao = `<p class="hint">${KP.cat ? 'Digite o valor e toque para salvar' : 'Digite o valor e toque na categoria para salvar'}</p>
      <div class="catgrid ${KP.cat ? 'one' : ''}">${lista.map(c => `<button class="catbtn" data-a="kp-salvar" data-cat="${esc(c.id)}"><span>${esc(c.icone)}</span>${KP.cat ? 'Salvar em ' : ''}${esc(c.nome)}</button>`).join('')}</div>
      ${KP.cat ? '<button class="link full" data-a="kp-todas" style="width:100%;margin:-6px 0 6px">Escolher outra categoria</button>' : ''}`;
  } else {
    acao = `<button class="btn big primary full" data-a="kp-salvar" style="margin-bottom:12px">${KP.modo === 'dep' ? 'Depositar' : KP.modo === 'ret' ? 'Retirar' : KP.modo === 'conta' ? 'Salvar pagamento' : 'Salvar entrada'}</button>`;
  }
  const obsPh = KP.modo === 'livre' ? 'De onde veio? (ex.: venda, bico)' : 'Observação (opcional)';
  abrirSheet(`
    <div class="kp-top"><div class="sheet-head"><h2>${KP.titulo || TITULOS_KP[KP.modo]}</h2><button class="x" data-a="fechar" aria-label="Fechar">✕</button></div>
    <div class="kp-valor num" id="kp-valor" aria-live="polite"></div></div>
    <div class="kp-meta">
      <input type="date" class="in" id="kp-data" aria-label="Data" value="${KP.data || hoje()}">
      <input class="in" id="kp-obs" placeholder="${obsPh}" aria-label="Observação" value="${esc(KP.obs || '')}" autocomplete="off">
    </div>
    ${acao}
    <div class="keypad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0'].map(k => `<button data-a="kp" data-k="${k}">${k}</button>`).join('')}<button data-a="kp" data-k="del" aria-label="Apagar">⌫</button></div>
  `);
  atualizarKP();
}
function atualizarKP() {
  const el = $('#kp-valor'); if (!el) return;
  el.textContent = R(KP.cent / 100);
  el.classList.toggle('zero', KP.cent === 0);
}
function teclar(k) {
  if (!KP) return;
  if (k === 'del') KP.cent = Math.floor(KP.cent / 10);
  else if (String(KP.cent).length < 9) KP.cent = KP.cent * (k === '00' ? 100 : 10) + (k === '00' ? 0 : Number(k));
  atualizarKP();
}
function salvarKP(cat) {
  const valor = KP.cent / 100;
  if (!valor) { const el = $('#kp-valor'); el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); toast('Digite o valor primeiro'); return; }
  const data = $('#kp-data').value || hoje();
  const obs = $('#kp-obs').value.trim();
  const k = KP;
  let l, msg;
  if (k.modo === 'gasto') {
    const c = catPorId(cat);
    l = addLanc({ tipo: 'gasto', valor, data, cat, obs });
    msg = `${R(valor)} em ${c ? c.nome : 'gasto'}`;
    if (c) {
      const m = mesDe(data), lim = limiteEfetivo(c, m), g = gastoCat(c.id, m);
      if (g > lim) msg += ' — passou do limite!';
      else if (lim > 0 && g / lim >= S.config.alertaPct / 100) msg += ` — ${Math.round(g / lim * 100)}% do limite`;
      if (c.id === 'adega' && data === hoje()) { const a = adegaInfo(); if (a.restaHoje < 0) msg += ' — passou do limite de hoje'; }
    }
  } else if (k.modo === 'livre') { l = addLanc({ tipo: 'entrada', valor, data, obs: obs || 'Entrada avulsa' }); msg = `Entrada de ${R(valor)}`; }
  else if (k.modo === 'dep') { l = addLanc({ tipo: 'reserva', valor, data, obs }); msg = `${R(valor)} guardado na reserva`; }
  else if (k.modo === 'ret') { l = addLanc({ tipo: 'reserva', valor: -valor, data, obs }); msg = `${R(valor)} retirado da reserva`; }
  else if (k.modo === 'conta') { const c = catPorId(k.cat); l = addLanc({ tipo: 'gasto', valor, data, cat: k.cat, obs: obs || 'Conta fixa', ref: { conta: k.cat, mes: k.mes } }); msg = `${c ? c.nome : 'Conta'} paga: ${R(valor)}`; }
  else if (k.modo === 'fixa') { const e = S.entradas.find(x => x.id === k.entrada); l = addLanc({ tipo: 'entrada', valor, data, obs: e ? e.nome : 'Entrada', ref: { entrada: k.entrada, mes: k.mes } }); msg = `Recebido ${R(valor)}`; }
  fecharSheet();
  desfazivel(msg, l.id);
}

/* ---------- entradas do mês ---------- */
function abrirEntradas() {
  const m = mesDe(hoje());
  const ents = entradasDoMes(m);
  const tot = soma(ents, x => x.e.valor), rec = soma(ents.filter(x => x.lanc), x => x.lanc.valor);
  abrirSheet(`
    <div class="sheet-head"><h2>Entradas de ${MESES_L[Number(m.slice(5)) - 1]}</h2><button class="x" data-a="fechar" aria-label="Fechar">✕</button></div>
    <p class="muted" style="margin:0 0 8px">Recebido ${R(rec)} de ${R(tot)} previstos</p>
    <ul class="lista">${ents.map(x => `<li style="flex-wrap:wrap">
      <span class="tx"><b>${esc(x.e.nome)}</b><span>dia ${x.e.dia} · ${R(x.e.valor)}${x.e.obs ? ' · ' + esc(x.e.obs) : ''}</span></span>
      ${x.lanc
        ? `<div class="card-head" style="width:100%;align-items:center"><span class="tag green">✓ ${R(x.lanc.valor)} em ${dataBR(x.lanc.data)}</span><button class="link" data-a="ent-desfazer" data-id="${x.lanc.id}">Desfazer</button></div>`
        : `<div class="acoes2" style="width:100%;margin:6px 0 0"><button class="btn primary" data-a="ent-receber" data-id="${esc(x.e.id)}">Recebido</button><button class="btn" data-a="ent-outro" data-id="${esc(x.e.id)}">Outro valor</button></div>`}
    </li>`).join('')}</ul>
    <button class="btn big full" data-a="ent-livre" style="margin-top:12px">+ Outra entrada (valor livre)</button>
  `);
}

/* ---------- editar lançamento ---------- */
function abrirEditar(id) {
  const l = L().find(x => x.id === id); if (!l) return;
  const nome = l.tipo === 'gasto' ? 'Gasto' : TIPO_INFO[l.tipo].nome;
  const assinado = l.tipo === 'reserva' || l.tipo === 'ajuste';
  abrirSheet(`
    <div class="sheet-head"><h2>Editar ${nome.toLowerCase()}</h2><button class="x" data-a="fechar" aria-label="Fechar">✕</button></div>
    <div class="stack">
      <label class="fld">Valor (R$)${assinado ? ' — negativo = retirada/saída' : ''}<input class="in" id="ed-valor" inputmode="decimal" value="${numBR(l.valor)}"></label>
      <label class="fld">Data<input class="in" type="date" id="ed-data" value="${l.data}"></label>
      ${l.tipo === 'gasto' ? `<label class="fld">Categoria<select class="in" id="ed-cat">${S.categorias.map(c => `<option value="${esc(c.id)}" ${c.id === l.cat ? 'selected' : ''}>${esc(c.icone)} ${esc(c.nome)}</option>`).join('')}</select></label>` : ''}
      <label class="fld">Observação<input class="in" id="ed-obs" value="${esc(l.obs || '')}"></label>
      ${l.ref && l.ref.divida ? '<p class="small muted" style="margin:0">Excluir este pagamento desmarca a dívida no plano.</p>' : ''}
      ${l.ref && l.ref.entrada ? '<p class="small muted" style="margin:0">Excluir desmarca a entrada como recebida.</p>' : ''}
      <button class="btn big primary full" data-a="ed-salvar" data-id="${l.id}">Salvar alterações</button>
      <button class="btn full" style="color:var(--danger)" data-a="ed-excluir" data-id="${l.id}">Excluir lançamento</button>
    </div>`);
}

/* ================= toast ================= */
let toastTimer;
function toast(msg, acaoTxt, fn) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${acaoTxt ? `<button type="button">${esc(acaoTxt)}</button>` : ''}`;
  el.hidden = false;
  if (acaoTxt) el.querySelector('button').onclick = () => { el.hidden = true; fn(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, acaoTxt ? 6000 : 2500);
}

/* ================= ações (cliques) ================= */
const ACOES = {
  voltar: () => { location.hash = PAI[rota()] || 'inicio'; },
  ir: el => { fecharSheet(); location.hash = el.dataset.r; },
  fechar: fecharSheet,
  'novo-gasto': el => abrirKeypad({ modo: 'gasto', cat: el.dataset.cat || null }),
  'nova-entrada': abrirEntradas,
  kp: el => teclar(el.dataset.k),
  'kp-salvar': el => salvarKP(el.dataset.cat),
  'kp-todas': () => { const obs = $('#kp-obs').value, data = $('#kp-data').value, cent = KP.cent; abrirKeypad({ modo: 'gasto', cent, obs, data }); },

  'ent-receber': el => {
    const m = mesDe(hoje()), e = S.entradas.find(x => x.id === el.dataset.id);
    const l = addLanc({ tipo: 'entrada', valor: e.valor, obs: e.nome, ref: { entrada: e.id, mes: m } });
    salvar(); render(); abrirEntradas();
    toast(`${e.nome}: ${R(e.valor)} recebido`, 'Desfazer', () => { removerLanc(l.id); salvar(); render(); if (!$('#sheet').hidden) abrirEntradas(); });
  },
  'ent-outro': el => { const e = S.entradas.find(x => x.id === el.dataset.id); abrirKeypad({ modo: 'fixa', entrada: e.id, mes: mesDe(hoje()), cent: Math.round(e.valor * 100), titulo: e.nome }); },
  'ent-desfazer': el => { removerLanc(el.dataset.id); salvar(); render(); abrirEntradas(); },
  'ent-livre': () => abrirKeypad({ modo: 'livre' }),
  'abrir-plano': () => abrirDesbloqueio(),
  'pular-plano': () => { try { localStorage.setItem('fin-plano-pulado', '1'); } catch (e) { } fecharSheet(); },
  'conta-paguei': el => {
    const c = catPorId(el.dataset.id), m = mesDe(hoje());
    const l = addLanc({ tipo: 'gasto', valor: c.limite, cat: c.id, obs: 'Conta fixa', ref: { conta: c.id, mes: m } });
    desfazivel(`${c.nome} paga: ${R(c.limite)}`, l.id);
  },
  'conta-outro': el => { const c = catPorId(el.dataset.id); abrirKeypad({ modo: 'conta', cat: c.id, mes: mesDe(hoje()), cent: Math.round(c.limite * 100), titulo: c.nome }); },
  'conta-desfazer': el => { removerLanc(el.dataset.id); salvar(); render(); toast('Desfeito'); },

  'div-mes': el => { estadoTela.divMes = addMes(estadoTela.divMes || mesDe(hoje()), Number(el.dataset.d)); render(); },
  'ir-divida': el => { estadoTela.divMes = el.dataset.mes; location.hash = 'dividas'; render(); },
  'div-juros': el => {
    const d = S.dividas.find(x => x.id === el.dataset.id), m = el.dataset.mes;
    const l = addLanc({ tipo: 'divida', valor: d.juros, obs: `Juros ${d.nome} (${nomeMes(m)})`, ref: { divida: d.id, mes: m, acao: 'juros' } });
    d.jurosPagos[m] = l.id;
    desfazivel(`Juros de ${d.nome} pagos: ${R(d.juros)}`, l.id);
  },
  'div-quitar': el => {
    const d = S.dividas.find(x => x.id === el.dataset.id);
    if (!confirm(`Confirmar quitação de ${d.nome} pelo valor cheio de ${R(d.valor)}?`)) return;
    const l = addLanc({ tipo: 'divida', valor: d.valor, obs: `Quitação ${d.nome}`, ref: { divida: d.id, acao: 'quitar' } });
    d.quitadaEm = l.data; d.quitLanc = l.id;
    desfazivel(`${d.nome} quitada! 🎉`, l.id);
  },
  'div-desfazer': el => {
    const d = S.dividas.find(x => x.id === el.dataset.id);
    if (el.dataset.acao === 'juros') {
      const ref = d.jurosPagos[el.dataset.mes];
      if (ref === 'pre') delete d.jurosPagos[el.dataset.mes]; else removerLanc(ref);
    } else if (d.quitLanc) removerLanc(d.quitLanc);
    else { d.quitadaEm = null; }
    salvar(); render(); toast('Desfeito');
  },

  'hist-mes': el => { estadoTela.histMes = addMes(estadoTela.histMes || mesDe(hoje()), Number(el.dataset.d)); render(); },
  editar: el => abrirEditar(el.dataset.id),
  'ed-salvar': el => {
    const l = L().find(x => x.id === el.dataset.id);
    let v = parseBR($('#ed-valor').value);
    if (l.tipo !== 'reserva' && l.tipo !== 'ajuste') v = Math.abs(v);
    if (!v) { toast('Informe um valor diferente de zero'); return; }
    l.valor = v;
    l.data = $('#ed-data').value || l.data;
    if ($('#ed-cat')) l.cat = $('#ed-cat').value;
    l.obs = $('#ed-obs').value.trim();
    if (l.ref && l.ref.acao === 'quitar') { const d = S.dividas.find(x => x.id === l.ref.divida); if (d) d.quitadaEm = l.data; }
    salvar(); fecharSheet(); render(); toast('Lançamento atualizado');
  },
  'ed-excluir': el => {
    if (!confirm('Excluir este lançamento?')) return;
    removerLanc(el.dataset.id); salvar(); fecharSheet(); render(); toast('Lançamento excluído');
  },

  'reserva-dep': () => abrirKeypad({ modo: 'dep' }),
  'reserva-ret': () => abrirKeypad({ modo: 'ret' }),

  'notif-ativar': async () => {
    try { await Notification.requestPermission(); } catch (e) { }
    if (Notification.permission === 'granted') { await registrarPeriodicSync(); notificarSePreciso(true); }
    render();
  },
  'notif-teste': async () => { await mostrarNotificacao('Finanças da Família', 'Notificações funcionando ✓'); },
  ics: () => baixarICS(),

  exportar: () => exportar(false),
  'exportar-share': () => exportar(true),
  resetar: () => {
    if (!confirm('Apagar TODOS os dados e voltar aos valores iniciais? Faça um backup antes.')) return;
    if (!confirm('Tem certeza? Isso não pode ser desfeito.')) return;
    S = padrao(); salvar(); location.hash = 'inicio'; render(); toast('Dados apagados');
  },
  instalar: async () => { if (!deferredInstall) return; deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; render(); },

  'conferir-caixa': () => {
    const atual = caixa();
    const resp = prompt(`Saldo calculado: ${R(atual)}.\nQuanto você tem de verdade em caixa agora? (R$)`, numBR(atual));
    if (resp === null) return;
    const real = parseBR(resp), dif = r2(real - atual);
    if (!dif) { toast('Caixa já está certo'); return; }
    const l = addLanc({ tipo: 'ajuste', valor: dif, obs: 'Conferência de caixa' });
    desfazivel(`Caixa ajustado em ${R(dif)}`, l.id);
  },
  'add-cat': () => { S.categorias.push({ id: uid(), nome: 'Nova categoria', icone: '🏷️', limite: 0, dia: null, acumula: false, obs: '' }); salvar(); render(); rolarFim(); },
  'add-ent': () => { S.entradas.push({ id: uid(), nome: 'Nova entrada', dia: 5, valor: 0, mes: null, obs: '' }); salvar(); render(); rolarFim(); },
  'add-div': () => {
    const letra = 'Dívida ' + (S.dividas.length + 1);
    S.dividas.push({ id: uid(), nome: letra, dia: 1, valor: 0, juros: 0, quitarEm: null, diaQuitacao: null, quitadaEm: null, quitLanc: null, jurosPagos: {}, obs: '' });
    salvar(); render(); rolarFim();
  },
  'del-item': el => {
    const lista = S[el.dataset.list], i = Number(el.dataset.i), it = lista[i];
    if (!confirm(`Remover "${it.nome}"? Os lançamentos já feitos continuam no histórico.`)) return;
    lista.splice(i, 1); salvar(); render(); toast('Removido');
  },
  'juros-auto': el => { const d = S.dividas[Number(el.dataset.i)]; d.juros = r2(d.valor * S.config.taxaJuros / 100); salvar(); render(); toast(`Juros de ${d.nome}: ${R(d.juros)}`); },
  reabrir: el => {
    const d = S.dividas[Number(el.dataset.i)];
    if (!confirm(`Reabrir ${d.nome}? O pagamento da quitação será excluído do histórico.`)) return;
    if (d.quitLanc) removerLanc(d.quitLanc); else d.quitadaEm = null;
    salvar(); render();
  }
};
function rolarFim() { setTimeout(() => window.scrollTo(0, document.body.scrollHeight), 50); }

document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (!el) return;
  const fn = ACOES[el.dataset.a];
  if (fn) { e.preventDefault(); fn(el, e); }
});

/* campos de configuração: salvam ao sair do campo */
function setPath(obj, path, v) {
  const ks = path.split('.');
  let o = obj;
  for (let i = 0; i < ks.length - 1; i++) o = o[/^\d+$/.test(ks[i]) ? Number(ks[i]) : ks[i]];
  o[ks[ks.length - 1]] = v;
}
document.addEventListener('change', e => {
  const el = e.target;
  if (el.id === 'arq-import') { importar(el.files[0]); el.value = ''; return; }
  if (!el.dataset.bind) return;
  const t = el.dataset.t;
  let v;
  if (t === 'num') { v = parseBR(el.value); el.value = numBR(v); }
  else if (t === 'int') { v = el.value === '' ? null : Math.max(1, parseInt(el.value, 10) || 1); }
  else if (t === 'bool') v = el.checked;
  else { v = el.value.trim(); if (el.dataset.null && !v) v = null; }
  if (el.dataset.bind === 'config.dataInicial' && !v) return;
  setPath(S, el.dataset.bind, v);
  salvar();
  const tot = $('#tot-cfg');
  if (tot) {
    const r = rota();
    tot.textContent = R(r === 'categorias' ? soma(S.categorias, c => c.limite) : r === 'cfg-entradas' ? soma(S.entradas.filter(x => !x.mes), x => x.valor) : soma(S.dividas, d => d.valor));
  }
  toast('Salvo ✓');
});

/* ================= plano trancado com senha ================= */
const planoVazio = () => S.lancamentos.length === 0 && S.dividas.length === 0 && S.entradas.length === 0;
const temPlano = () => !!window.PLANO_CRIPTO && !!(window.crypto && crypto.subtle);
function abrirDesbloqueio() {
  abrirSheet(`
    <div class="sheet-head"><h2>Carregar seu plano</h2><button class="x" data-a="fechar" aria-label="Fechar">✕</button></div>
    <p style="margin-top:0">Digite a senha da família <b>uma única vez</b>. Suas entradas, contas, adega, reserva e dívidas aparecem prontas.</p>
    <form id="form-senha" class="stack" autocomplete="off">
      <label class="fld">Senha<input class="in" id="senha-plano" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="palavra-palavra-palavra-0000"></label>
      <p id="senha-erro" class="small" style="color:var(--danger);margin:0" hidden></p>
      <button class="btn big primary full" type="submit">Carregar meu plano</button>
    </form>
    <button class="link full" data-a="pular-plano" style="width:100%">Agora não (começar vazio)</button>`);
  setTimeout(() => { const i = $('#senha-plano'); if (i) i.focus(); }, 250);
}
async function abrirPlano(senha) {
  const P = window.PLANO_CRIPTO;
  const de64 = s => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: de64(P.salt), iterations: P.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const txt = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: de64(P.iv) }, key, de64(P.dados)));
  return JSON.parse(txt);
}
document.addEventListener('submit', async e => {
  if (e.target.id !== 'form-senha') return;
  e.preventDefault();
  const senha = $('#senha-plano').value.trim().toLowerCase().replace(/\s+/g, '-');
  const btn = e.target.querySelector('button'), erro = $('#senha-erro');
  btn.disabled = true; btn.textContent = 'Abrindo...'; erro.hidden = true;
  try {
    const dados = await abrirPlano(senha);
    if (!planoVazio() && !confirm('Já existem dados neste aparelho. Substituir pelo plano?')) { btn.disabled = false; btn.textContent = 'Carregar meu plano'; return; }
    S = migrar(dados); salvar(); fecharSheet(); location.hash = 'inicio'; render();
    toast('Plano carregado ✓');
  } catch (err) {
    erro.textContent = 'Senha não confere. Confira as palavras e os números e tente de novo.'; erro.hidden = false;
    btn.disabled = false; btn.textContent = 'Carregar meu plano';
  }
});

/* ================= backup ================= */
async function exportar(compartilhar) {
  const json = JSON.stringify({ app: 'financas-familia', exportadoEm: new Date().toISOString(), dados: S }, null, 2);
  const nome = `financas-backup-${hoje()}.json`;
  const ok = await entregarArquivo(json, nome, 'application/json', compartilhar);
  if (ok) { S.config.ultimoBackup = new Date().toISOString(); salvar(); render(); toast('Backup salvo ✓'); }
}
async function entregarArquivo(conteudo, nome, tipo, compartilhar) {
  const blob = new Blob([conteudo], { type: tipo });
  if (compartilhar && navigator.canShare) {
    try {
      const file = new File([blob], nome, { type: tipo });
      if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: nome }); return true; }
    } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}
function importar(file) {
  if (!file) return;
  const fr = new FileReader();
  fr.onload = () => {
    try {
      const obj = JSON.parse(fr.result);
      const dados = obj && obj.dados ? obj.dados : obj;
      if (!dados || !Array.isArray(dados.lancamentos) || !Array.isArray(dados.dividas)) throw new Error('formato');
      const qtd = dados.lancamentos.length;
      if (!confirm(`Restaurar este backup (${qtd} lançamentos)? Os dados atuais serão substituídos.`)) return;
      S = migrar(dados); salvar(); location.hash = 'inicio'; render(); toast('Backup restaurado ✓');
    } catch (e) { toast('Este arquivo não parece um backup do app. Escolha o arquivo .json exportado.'); }
  };
  fr.readAsText(file);
}

/* ================= agenda (.ics) ================= */
function baixarICS() {
  const t = hoje(), m0 = mesDe(t);
  const evs = [];
  for (let k = 0; k < 12; k++) {
    const m = addMes(m0, k);
    for (const i of planoMes(m)) {
      if (i.feito || i.data < t) continue;
      evs.push({ data: i.data, titulo: `${i.acao === 'quitar' ? 'QUITAR' : 'Juros'} ${i.d.nome} – ${R(i.valor)}`, desc: i.acao === 'quitar' ? 'Quitação pelo valor cheio (no lugar dos juros).' : 'Pagar só os juros.' });
    }
    for (const c of S.categorias) if (c.dia) { const d = dataNoMes(m, c.dia); if (d >= t) evs.push({ data: d, titulo: `${c.nome} – ${R(c.limite)}`, desc: 'Vencimento' }); }
    const a = S.config.adega;
    for (const [dia, v] of [[a.dia1, a.env1], [a.dia2, a.env2]]) { const d = dataNoMes(m, dia); if (d >= t) evs.push({ data: d, titulo: `Separar dinheiro – envelope adega ${R(v)}`, desc: 'Dia de separar o dinheiro do envelope da adega e das contas.' }); }
  }
  const escIcs = s => String(s).replace(/[\\;,]/g, c => '\\' + c).replace(/\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const linhas = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Financas da Familia//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Finanças'];
  evs.forEach((e, n) => {
    const d = e.data.replace(/-/g, '');
    linhas.push('BEGIN:VEVENT', `UID:fin-${d}-${n}-${uid()}@financas-familia`, `DTSTAMP:${stamp}`,
      `DTSTART:${d}T090000`, `DTEND:${d}T091500`, `SUMMARY:${escIcs('Finanças: ' + e.titulo)}`, `DESCRIPTION:${escIcs(e.desc)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escIcs(e.titulo)}`, 'TRIGGER:PT0M', 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escIcs('Amanhã: ' + e.titulo)}`, 'TRIGGER:-PT13H', 'END:VALARM',
      'END:VEVENT');
  });
  linhas.push('END:VCALENDAR');
  entregarArquivo(linhas.join('\r\n'), 'financas-lembretes.ics', 'text/calendar', false);
  toast(`${evs.length} lembretes gerados. Abra o arquivo para adicionar à agenda.`);
}

/* ================= notificações ================= */
async function mostrarNotificacao(titulo, corpo) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  const opts = { body: corpo, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'financas-vencimentos' };
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.ready : null;
    if (reg) await reg.showNotification(titulo, opts); else new Notification(titulo, opts);
    return true;
  } catch (e) { try { new Notification(titulo, opts); return true; } catch (e2) { return false; } }
}
async function notificarSePreciso(forcar) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const t = hoje(), amanha = addDias(t, 1);
  let ultimo = null;
  try { ultimo = await idbGet('notificadoEm'); } catch (e) { ultimo = localStorage.getItem('fin-notificadoEm'); }
  if (ultimo === t && !forcar) return;
  const itens = lembretesParaNotificar().filter(x => x.data <= amanha);
  if (!itens.length) return;
  const corpo = itens.map(x => `${x.data === t ? 'Hoje' : x.data < t ? 'Vencido' : 'Amanhã'}: ${x.texto}`).join('\n');
  if (await mostrarNotificacao('Vencimentos', corpo)) {
    try { await idbSet('notificadoEm', t); } catch (e) { localStorage.setItem('fin-notificadoEm', t); }
  }
}
async function registrarPeriodicSync() {
  try {
    const reg = await navigator.serviceWorker.ready;
    if (!('periodicSync' in reg)) return;
    const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
    if (st.state === 'granted') await reg.periodicSync.register('lembretes', { minInterval: 6 * 60 * 60 * 1000 });
  } catch (e) { /* não suportado */ }
}

/* ================= instalação / service worker ================= */
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; if (rota() === 'instalar') render(); });

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    const tinhaControle = !!navigator.serviceWorker.controller;
    let recarregou = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!tinhaControle || recarregou) return;
      recarregou = true;
      sessionStorage.setItem('fin-atualizado', '1');
      location.reload();
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
      if ('Notification' in window && Notification.permission === 'granted') registrarPeriodicSync();
    }).catch(e => console.warn('SW:', e));
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { render(); notificarSePreciso(); }
});

/* ================= início ================= */
(async function iniciar() {
  if (!localStorage.getItem(KEY)) {
    // tenta recuperar a cópia do IndexedDB (caso o localStorage tenha sido limpo)
    try {
      const raw = await idbGet('estado');
      if (raw) { S = migrar(JSON.parse(raw)); primeiraVez = false; toast('Dados recuperados da cópia de segurança'); }
    } catch (e) { }
  }
  salvar();
  render();
  let pulado = null; try { pulado = localStorage.getItem('fin-plano-pulado'); } catch (e) { }
  if (planoVazio() && temPlano() && !pulado) abrirDesbloqueio();
  if (sessionStorage.getItem('fin-atualizado')) { sessionStorage.removeItem('fin-atualizado'); toast(`App atualizado (versão ${VERSAO_APP}) ✓`); }
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { }
  setTimeout(() => notificarSePreciso(), 1500);
  setTimeout(() => { primeiraVez = false; }, 100);
})();
