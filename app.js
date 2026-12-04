'use strict';
/*
 * Finanças da Família — PWA offline.
 * Todos os dados ficam somente neste aparelho (localStorage + cópia no IndexedDB).
 */
const KEY = 'financas-familia-v1';
const VERSAO_APP = '1.9.0';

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
      guardarMensal: 0, // 0 = automático: sobra do plano de cada mês
      miniReserva: 0,      // fase 1: reserva inicial antes de acelerar dívidas
      metaReserva2: 0,     // meta 2: reserva completa (ex.: 6 meses de despesas)
      investirMensal: 0,   // depois da meta 1: quanto vai para investimentos por mês
      folgaCaixa: 0,       // depois da meta 1: quanto fica de folga no caixa por mês
      limiteDividas: 0,    // valor fixo por mês para dívidas (juros + quitações). 0 = meses escolhidos à mão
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
      cat('farmacia', 'Farmácia', '💊'),
      { id: 'outros', nome: 'Outros', icone: '📦', limite: 0, dia: null, acumula: false, fixa: false, obs: 'Gastos avulsos: a descrição é obrigatória' }
    ],
    entradas: [],
    dividas: [],
    cofrinhos: [],
    parcelas: [],
    lancamentos: [] // {id, tipo: gasto|entrada|divida|reserva|ajuste, valor, data, cat, obs, ref}
  };
}

/* ================= persistência ================= */
function migrar(s) {
  const p = padrao();
  if (!s || typeof s !== 'object') return p;
  s.config = { ...p.config, ...(s.config || {}), adega: { ...p.config.adega, ...((s.config || {}).adega || {}) } };
  for (const k of ['categorias', 'entradas', 'dividas', 'lancamentos']) if (!Array.isArray(s[k])) s[k] = p[k];
  if (!Array.isArray(s.cofrinhos)) s.cofrinhos = [];
  if (!Array.isArray(s.parcelas)) s.parcelas = [];
  s.dividas.forEach(d => { d.jurosPagos = d.jurosPagos || {}; });
  const FIXAS = ['cuidadora', 'energia', 'agua', 'celular'];
  s.categorias.forEach(c => { if (c.fixa === undefined) c.fixa = FIXAS.includes(c.id); });
  if (!s.categorias.some(c => c.id === 'outros')) s.categorias.push({ id: 'outros', nome: 'Outros', icone: '📦', limite: 0, dia: null, acumula: false, fixa: false, obs: 'Gastos avulsos: a descrição é obrigatória' });
  // entradas extras de um mês só (ex.: vendas) não são garantidas: só contam quando recebidas
  s.entradas.forEach(e => { if (e.incerta === undefined) e.incerta = !!e.mes; });
  aplicarPlanoAcelerado(s);
  ajustePlanoAcelerado2(s);
  ajustePlanoLimite(s);
  s.versao = 1;
  return s;
}
// Plano acelerado (dez/2026): quitar as dívidas até mar/27, reserva inicial,
// "viver bem" no orçamento e divisão reserva/investimento depois da meta.
function aplicarPlanoAcelerado(s) {
  const ids = s.dividas.map(d => d.id).sort().join('');
  if (s.config.planoAcelerado || ids !== 'ABCDEFGHIJKLMNO') return;
  const NOVO = { K: '2026-12', L: '2026-12', G: '2027-01', H: '2027-01', I: '2027-02', O: '2027-01',
    E: '2027-02', F: '2027-02', J: '2027-02', M: '2027-02', N: '2027-02', A: '2027-03', B: '2027-03', C: '2027-03', D: '2027-03' };
  s.dividas.forEach(d => {
    if (d.quitadaEm) return;
    d.quitarEm = NOVO[d.id];
    if (/vendas/i.test(d.obs || '')) { d.diaQuitacao = null; d.obs = ''; }
  });
  s.entradas.forEach(e => { if (e.mes && /dívidas/i.test(e.obs || '')) e.obs = 'Não é garantida: só conta quando receber'; });
  if (!s.categorias.some(c => c.id === 'viverbem'))
    s.categorias.push({ id: 'viverbem', nome: 'Viver bem', icone: '🌟', limite: 300, dia: null, acumula: false, fixa: false, obs: 'Dinheiro livre do mês, sem culpa' });
  const desp = s.categorias.filter(c => c.id !== 'viverbem').reduce((a, c) => a + (Number(c.limite) || 0), 0);
  Object.assign(s.config, { miniReserva: 1000, metaReserva2: Math.round(desp * 6), investirMensal: 700, folgaCaixa: 300, planoAcelerado: true, planoAcelerado2: true });
}
// Ajuste (dez/2026): dívida I passa de jan/27 para fev/27, para janeiro ficar mais leve.
function ajustePlanoAcelerado2(s) {
  if (!s.config.planoAcelerado || s.config.planoAcelerado2) return;
  const i = s.dividas.find(d => d.id === 'I');
  if (i && !i.quitadaEm && i.quitarEm === '2027-01') i.quitarEm = '2027-02';
  s.config.planoAcelerado2 = true;
}

// Ajuste (dez/2026): em vez de meses fixos, um limite fixo por mês para as dívidas.
function ajustePlanoLimite(s) {
  if (!s.config.planoAcelerado || s.config.planoLimite) return;
  s.config.limiteDividas = 1431;
  s.config.planoLimite = true;
}

function carregar() {
  try { const raw = localStorage.getItem(KEY); if (raw) return migrar(JSON.parse(raw)); } catch (e) { console.warn(e); }
  return null;
}
let S = carregar() || padrao();
let primeiraVez = !localStorage.getItem(KEY);

let syncTimer = null;
function salvar() {
  const mudou = typeof syncAntesDeSalvar === 'function' ? syncAntesDeSalvar(S) : false;
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast('Não consegui salvar. Libere espaço no celular e tente de novo.'); }
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sincronizarIDB, 400);
  if (typeof syncDepoisDeSalvar === 'function') syncDepoisDeSalvar(mudou);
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
const ehInv = l => l.tipo === 'reserva' && l.pote === 'inv';
const ehRes = l => l.tipo === 'reserva' && l.pote !== 'inv' && l.pote !== 'cof';
const reservaTotal = () => r2((Number(S.config.reservaInicial) || 0) + soma(L().filter(ehRes), l => l.valor));
const investTotal = () => soma(L().filter(ehInv), l => l.valor);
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

// valor que entra nas previsões: o recebido, ou o previsto se for garantida (incerta = 0 até receber)
const valorPrevisto = x => x.lanc ? x.lanc.valor : (x.e.incerta ? 0 : Number(x.e.valor) || 0);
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
// Plano automático pelo limite: todo mês paga os juros das abertas e usa o que sobra do
// limite para quitar as menores que couberem (quitar custa valor − juros, porque substitui os juros).
let cacheAuto = null;
function planoAuto() {
  const lim = Number(S.config.limiteDividas) || 0;
  if (!lim) return null;
  const k = lim + '|' + hoje() + '|' + JSON.stringify(S.dividas.map(d => [d.id, d.valor, d.juros, d.quitadaEm, d.jurosPagos]));
  if (cacheAuto && cacheAuto.k === k) return cacheAuto.r;
  const r = {};
  let abertas = S.dividas.filter(d => !d.quitadaEm), m = mesDe(hoje());
  for (let n = 0; abertas.length && n < 60; n++, m = addMes(m, 1)) {
    const jaQuitadas = n === 0 ? soma(S.dividas.filter(d => d.quitadaEm && mesDe(d.quitadaEm) === m), d => d.valor) : 0;
    let disp = lim - soma(abertas, d => d.juros) - jaQuitadas;
    const cand = abertas.filter(d => !(n === 0 && d.jurosPagos[m])).sort((a, b) => Number(a.valor) - Number(b.valor) || String(a.id).localeCompare(String(b.id)));
    for (const d of cand) { const custo = Number(d.valor) - Number(d.juros); if (custo <= disp + 0.001) { r[d.id] = m; disp -= custo; } }
    abertas = abertas.filter(d => !r[d.id]);
  }
  cacheAuto = { k, r };
  return r;
}
const modoLimite = () => (Number(S.config.limiteDividas) || 0) > 0;
function mesQuitacao(d) {
  if (d.quitadaEm) return mesDe(d.quitadaEm);
  const a = planoAuto();
  return a ? (a[d.id] || null) : (d.quitarEm || null);
}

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
    const dia = quitar && mq === m && d.diaQuitacao && !modoLimite() ? d.diaQuitacao : d.dia;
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
/* ---------- plano de guardar (reserva + investimentos) ---------- */
// Sobra do mês pelo plano: entradas garantidas − limites das categorias (inclui "Viver bem") − dívidas do mês.
function sobraPlanoMes(m) {
  const fixo = Number(S.config.guardarMensal) || 0;
  if (fixo > 0) return fixo;
  const ents = soma(entradasDoMes(m), valorPrevisto);
  const cof = typeof cofMensal === 'function' ? cofMensal(m) : 0;
  const par = typeof parcelasValorMes === 'function' ? parcelasValorMes(m) : 0;
  return Math.max(0, r2(ents - soma(S.categorias, c => c.limite) - soma(planoMes(m), i => i.valor) - cof - par));
}
// Divide a sobra conforme a fase: até a meta 1 tudo vai para a reserva; depois,
// investimento mensal + folga no caixa + o resto completa a meta 2 (e depois vai para investir).
function dividirSobra(sobra, reservaAntes) {
  const c = S.config, meta1 = Number(c.metaReserva) || 0, meta2 = Number(c.metaReserva2) || 0;
  if (!meta1 || reservaAntes < meta1) return { reserva: sobra, investir: 0, folga: 0 };
  const investir = Math.min(sobra, Number(c.investirMensal) || 0);
  const folga = Math.min(sobra - investir, Number(c.folgaCaixa) || 0);
  let reserva = r2(sobra - investir - folga);
  if (!meta2 || reservaAntes >= meta2) return { reserva: 0, investir: r2(investir + reserva), folga };
  reserva = Math.min(reserva, r2(meta2 - reservaAntes));
  return { reserva, investir: r2(sobra - folga - reserva), folga };
}
const guardadoNoMes = m => soma(L().filter(l => ehRes(l) && noMes(l, m)), l => l.valor);
const investidoNoMes = m => soma(L().filter(l => ehInv(l) && noMes(l, m)), l => l.valor);
function reservaAte(m) { // reserva no início do mês m
  return r2((Number(S.config.reservaInicial) || 0) + soma(L().filter(l => ehRes(l) && l.data < m + '-01'), l => l.valor));
}
function metaDoMes(m) { return dividirSobra(sobraPlanoMes(m), reservaAte(m)); }
function planoGuardar() {
  const atual = mesDe(hoje()), c = S.config;
  const ini = [mesDe(c.dataInicial), atual].sort()[0];
  const meta = Number(c.metaReserva) || 0, meta2 = Number(c.metaReserva2) || 0, mini = Number(c.miniReserva) || 0;
  let acc = Number(c.reservaInicial) || 0, inv = 0;
  const marcos = { mini: null, meta: null, meta2: null };
  const rd = resumoDividas();
  const fimDiv = rd.abertas ? (rd.fim || null) : null;
  const linhas = []; let mostrouTudo = false;
  for (let m = ini, n = 0; n < 72; m = addMes(m, 1), n++) {
    const sobra = sobraPlanoMes(m), div = dividirSobra(sobra, acc);
    const realR = guardadoNoMes(m), realI = investidoNoMes(m);
    let dR, dI;
    if (m < atual) { dR = realR; dI = realI; }
    else if (m === atual) { dR = Math.max(realR, div.reserva); dI = Math.max(realI, div.investir); }
    else { dR = div.reserva; dI = div.investir; }
    acc = r2(acc + dR); inv = r2(inv + dI);
    if (!marcos.mini && mini > 0 && acc >= mini) marcos.mini = m;
    if (!marcos.meta && meta > 0 && acc >= meta) marcos.meta = m;
    if (!marcos.meta2 && meta2 > 0 && acc >= meta2) marcos.meta2 = m;
    const fimTabela = m >= atual && ((marcos.meta && m > marcos.meta && (!fimDiv || m > fimDiv)) || (!marcos.meta && n >= 24));
    if (!mostrouTudo) linhas.push({ m, reserva: dR, investir: dI, folga: div.folga, acc, inv, passado: m < atual, atual: m === atual });
    if (fimTabela) mostrouTudo = true;
    if (mostrouTudo && (!meta2 || marcos.meta2)) break; // continua calculando só para achar o mês da meta 2
  }
  return { linhas, marcos, meta, meta2, mini, fimDiv, atinge: marcos.meta };
}
function fasesPlano(pg) {
  const c = S.config, f = [];
  const res = reservaTotal(), rd = resumoDividas();
  if (pg.mini) f.push({ t: 'Reserva inicial', d: `Juntar ${R(pg.mini)} para imprevistos`, quando: pg.marcos.mini, ok: res >= pg.mini });
  if (S.dividas.length) f.push({ t: 'Quitar as dívidas', d: 'Sobra vai para quitar mais rápido (juros de 25% ao mês)', quando: rd.abertas ? rd.fim : null, ok: rd.abertas === 0 });
  if (pg.meta) f.push({ t: 'Reserva de emergência', d: `Completar ${R(pg.meta)}`, quando: pg.marcos.meta, ok: res >= pg.meta });
  if (pg.meta2) f.push({ t: 'Reserva completa + investir', d: `Chegar a ${R(pg.meta2)} e investir ${R(c.investirMensal)}/mês`, quando: pg.marcos.meta2, ok: res >= pg.meta2 });
  if (Number(c.investirMensal) > 0) f.push({ t: 'Investir e viver bem', d: 'Investimentos de longo prazo todo mês', quando: null, ok: false });
  const i = f.findIndex(x => !x.ok);
  f.forEach((x, k) => { x.atual = k === i; });
  return f;
}

function sobraPrevista(m) {
  const cx = caixa();
  const ents = entradasDoMes(m);
  const aReceber = soma(ents.filter(x => !x.lanc), valorPrevisto);
  let gastosRest = 0;
  for (const c of S.categorias) gastosRest += Math.max(0, limiteEfetivo(c, m) - gastoCat(c.id, m));
  const plano = planoMes(m);
  const divPend = soma(plano.filter(i => !i.feito), i => i.valor);
  const parPend = typeof parcelasPendMes === 'function' ? parcelasPendMes(m) : 0;
  const parTot = typeof parcelasValorMes === 'function' ? parcelasValorMes(m) : 0;
  const planejada = r2(soma(ents, valorPrevisto) - soma(S.categorias, c => c.limite) - soma(plano, i => i.valor) - parTot);
  return { sobra: r2(cx + aReceber - gastosRest - divPend - parPend), cx, aReceber, gastosRest: r2(gastosRest), divPend, parPend, planejada };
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
      if (!x.lanc && x.data >= t && x.data <= fim) out.push({ data: x.data, tipo: 'receber', ic: '💵', valor: x.e.valor, titulo: `${x.e.incerta ? 'Talvez receber' : 'Receber'}: ${x.e.nome}`, id: x.e.id, mes: m, incerta: !!x.e.incerta });
    }
  }
  if (typeof parcelasDoMes === 'function') for (const m of meses) for (const x of parcelasDoMes(m)) {
    if (x.lanc || x.data > fim || (x.data < t && m !== atual)) continue;
    out.push({ data: x.data, tipo: 'parcela', vencido: x.data < t, ic: x.p.icone || '🧾', valor: Number(x.p.valor), titulo: `${x.p.nome} (${x.k}/${x.p.total})`, id: x.p.id });
  }
  for (const c of S.cofrinhos || []) {
    if (c.tipo !== 'despesa' || c.pagoEm || !c.prazo || c.prazo > fim) continue;
    out.push({ data: c.prazo, tipo: 'cofre', vencido: c.prazo < t, ic: c.icone || '🐷', valor: Number(c.meta) || 0, titulo: `Pagar ${c.nome}`, id: c.id });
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
  if (l.ref && l.ref.cofre) { // pagamento de despesa de cofrinho: desfaz a baixa e devolve ao cofrinho
    const c = (S.cofrinhos || []).find(x => x.id === l.ref.cofre);
    if (c && c.gastoId === l.id) { c.pagoEm = null; c.gastoId = null; }
    S.lancamentos = S.lancamentos.filter(x => !(x.ref && x.ref.cofrePag === l.id) && x.id !== l.id);
    return;
  }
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
  document.body.dataset.tela = r;
  $('#main').innerHTML = html;
  document.querySelectorAll('.nav a, .side a').forEach(a => {
    const ativo = a.dataset.r === r || a.dataset.r === PAI[r] || a.dataset.r === PAI[PAI[r]];
    a.classList.toggle('ativo', ativo);
    if (ativo) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

/* ================= peças visuais ================= */
const IC = {
  gasto: '<path d="M7 17L17 7M9 7h8v8"/>',
  entrada: '<path d="M17 7L7 17M15 17H7V9"/>',
  guardar: '<path d="M12 3v11m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  cartao: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/>',
  cofre: '<path d="M4 10a8 7 0 0 1 14.5-3.5L21 6v4l-1.5 1A8 7 0 0 1 16 16v3h-3v-2h-2v2H8v-3.5A7 7 0 0 1 4 10z"/><path d="M15 9h.01"/>',
  grafico: '<path d="M4 20V11M10 20V5M16 20v-7M21 20H3"/>',
  sino: '<path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2 2 0 0 0 4 0"/>',
  nuvem: '<path d="M7 18h10.5a3.5 3.5 0 0 0 .4-7A6 6 0 0 0 6.3 12 3 3 0 0 0 7 18z"/><path d="M12 11v5m-2.5-2.5L12 16l2.5-2.5"/>',
  ajustes: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  celular: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18h2"/>',
  taca: '<path d="M7 3h10l-1 7a4 4 0 0 1-8 0zM12 14v6M8 21h8"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  sync: '<path d="M20 11a8 8 0 0 0-14.6-4.5M4 13a8 8 0 0 0 14.6 4.5"/><path d="M5 3v4h4M19 21v-4h-4"/>',
  chave: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/>'
};
const ico = (n, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
function matiz(s) { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; }
const tile = (conteudo, chave) => `<span class="ic" style="--h:${matiz(chave)}">${conteudo}</span>`;
function anel(p, tam = 112, esp = 11, cls = '') {
  const r = (tam - esp) / 2, c = 2 * Math.PI * r, d = Math.max(0, Math.min(1, p)) * c;
  return `<svg class="anel ${cls}" viewBox="0 0 ${tam} ${tam}" width="${tam}" height="${tam}" aria-hidden="true">
    <circle cx="${tam / 2}" cy="${tam / 2}" r="${r}" class="anel-bg" stroke-width="${esp}"/>
    <circle cx="${tam / 2}" cy="${tam / 2}" r="${r}" class="anel-fg" stroke-width="${esp}" stroke-linecap="round" stroke-dasharray="${d.toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 ${tam / 2} ${tam / 2})"/></svg>`;
}
const pctTxt = p => `${Math.round(Math.max(0, p) * 100)}%`;
function saudacao() { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; }
function dataChip(s) {
  const d = parse(s);
  return `<span class="datachip"><b>${s.slice(8, 10)}</b><small>${SEMANA[d.getDay()]}</small></span>`;
}

/* ================= telas ================= */
function barraCat(c, m) {
  const lim = limiteEfetivo(c, m), g = gastoCat(c.id, m);
  const p = lim > 0 ? g / lim : (g > 0 ? 1 : 0);
  const cls = lim <= 0 ? '' : p > 1 ? 'over' : p >= S.config.alertaPct / 100 ? 'alert' : '';
  let nota;
  if (lim <= 0) nota = c.id === 'outros' ? 'gastos avulsos, sem limite' : 'sem limite definido';
  else if (p > 1) nota = `passou ${R(g - lim)}`;
  else if (c.acumula) nota = `guardado ${R(lim - g)}`;
  else nota = `resta ${R(lim - g)}`;
  return `<button class="cat ${cls}" data-a="novo-gasto" data-cat="${esc(c.id)}" aria-label="Lançar gasto em ${esc(c.nome)}">
    ${tile(esc(c.icone), c.id)}
    <span class="cat-mid">
      <span class="cat-l1"><b>${esc(c.nome)}</b><span class="num"><b>${R(g)}</b><small> / ${R(lim)}</small></span></span>
      <span class="bar"><i style="width:${lim > 0 ? Math.min(100, p * 100).toFixed(1) : 0}%"></i></span>
      <small class="cat-nota">${nota}${cls ? ` · ${pctTxt(p)}` : ''}</small>
    </span></button>`;
}
function itemProximo(p) {
  const tag = p.vencido ? '<span class="tag red">vencido</span>' : p.tipo === 'cofre' ? '<span class="tag warn">cofrinho</span>' : p.tipo === 'parcela' ? '<span class="tag">parcela</span>' : p.tipo === 'receber' ? (p.incerta ? '<span class="tag warn">incerta</span>' : '<span class="tag green">entrada</span>') : p.tipo === 'separar' ? '<span class="tag warn">separar</span>' : '';
  let attrs = '';
  if (p.tipo === 'divida') attrs = `data-a="ir-divida" data-mes="${p.mes}"`;
  else if (p.tipo === 'cofre') attrs = `data-a="cof-pagar" data-id="${esc(p.id)}"`;
  else if (p.tipo === 'parcela') attrs = `data-a="ir" data-r="contas"`;
  else if (p.tipo === 'conta') attrs = `data-a="novo-gasto" data-cat="${esc(p.cat)}"`;
  else if (p.tipo === 'receber') attrs = `data-a="nova-entrada"`;
  else attrs = `data-a="ir" data-r="adega"`;
  return `<li><button class="row" ${attrs}>${dataChip(p.data)}
    <span class="tx"><b>${esc(p.titulo)}</b><span>${quando(p.data)} ${tag}</span></span>
    <span class="vl ${p.tipo === 'receber' ? 'pos' : ''}">${p.tipo === 'receber' ? '+' : ''}${R(p.valor)}</span></button></li>`;
}

function cardContasFixas(m) {
  const cs = contasFixasDoMes(m);
  const ps = typeof parcelasDoMes === 'function' ? parcelasDoMes(m) : [];
  if (!cs.length && !ps.length) return '';
  const tot = soma(cs, x => x.c.limite) + soma(ps, x => Number(x.p.valor)), pago = soma(cs.filter(x => x.lanc), x => x.lanc.valor) + soma(ps.filter(x => x.lanc), x => x.lanc.valor);
  const pend = cs.filter(x => !x.lanc).length + ps.filter(x => !x.lanc).length;
  return `<section class="card">
    <div class="card-head"><h2>${ps.length ? 'Contas do mês' : 'Contas fixas'}</h2><span class="tag ${pend ? 'warn' : 'green'}">${pend ? `${pend} a pagar` : 'todas pagas'}</span></div>
    <div class="bar"><i style="width:${tot > 0 ? Math.min(100, pago / tot * 100).toFixed(1) : 0}%"></i></div>
    <p class="small muted" style="margin:6px 0 4px">${R(pago)} pagos de ${R(tot)}</p>
    <ul class="lista">${cs.map(x => `<li>
      ${tile(esc(x.c.icone), x.c.id)}
      <span class="tx"><b>${esc(x.c.nome)}</b><span>${x.lanc ? `pago ${dataBR(x.lanc.data)} · <button class="link inline" data-a="conta-desfazer" data-id="${x.lanc.id}">desfazer</button>` : `${x.data ? 'vence ' + quando(x.data) : 'sem dia definido'} · <button class="link inline" data-a="conta-outro" data-id="${esc(x.c.id)}">outro valor</button>`}</span></span>
      ${x.lanc
        ? `<span class="pago">${ico('check')}${R(x.lanc.valor)}</span>`
        : `<button class="pill" data-a="conta-paguei" data-id="${esc(x.c.id)}">Paguei<b>${R(x.c.limite)}</b></button>`}
    </li>`).join('')}${ps.map(x => `<li>
      ${tile(esc(x.p.icone || '🧾'), 'par' + x.p.id)}
      <span class="tx"><b>${esc(x.p.nome)} <span class="muted">${x.k}/${x.p.total}</span></b><span>${x.lanc ? `pago ${dataBR(x.lanc.data)} · <button class="link inline" data-a="conta-desfazer" data-id="${x.lanc.id}">desfazer</button>` : `vence ${quando(x.data)} · <button class="link inline" data-a="par-outro" data-id="${esc(x.p.id)}">outro valor</button>`}</span></span>
      ${x.lanc ? `<span class="pago">${ico('check')}${R(x.lanc.valor)}</span>` : `<button class="pill" data-a="par-paguei" data-id="${esc(x.p.id)}">Paguei<b>${R(x.p.valor)}</b></button>`}
    </li>`).join('')}</ul>
    <a class="link" href="#contas" style="display:inline-block;margin-top:6px">Ver e adicionar contas ›</a>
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
  const pAdHoje = ad.diario > 0 ? ad.gHoje / ad.diario : 0;
  const mesNome = MESES_L[Number(m.slice(5)) - 1];

  return {
    titulo: `${saudacao()}!`,
    html: `
    <div class="dash">
     <div class="col">
      <div class="o1">
    <section class="hero">
      <div class="hero-lbl">Saldo em caixa</div>
      <div class="hero-valor num ${cx < 0 ? 'neg' : ''}">${R(cx)}</div>
      <div class="hero-stats">
        <div><span>Sobra prevista</span><b class="num">${R(sp.sobra)}</b></div>
        <div><span>Reserva</span><b class="num">${R(res)}</b></div>
      </div>
    </section>
    <nav class="atalhos" aria-label="Ações rápidas">
      <button data-a="novo-gasto"><span class="at gasto">${ico('gasto')}</span>Gasto</button>
      <button data-a="nova-entrada"><span class="at entrada">${ico('entrada')}</span>Entrada</button>
      <button data-a="reserva-dep"><span class="at">${ico('guardar')}</span>Guardar</button>
      <button data-a="ir" data-r="dividas"><span class="at">${ico('cartao')}</span>Dívidas</button>
    </nav>
      </div>
      <div class="o2">
    ${planoVazio() ? (temPlano()
      ? `<section class="card aviso"><b>Seu plano ainda não foi carregado neste aparelho.</b><button class="btn big primary full" data-a="abrir-plano" style="margin-top:12px">${ico('chave')} Carregar meu plano</button></section>`
      : `<section class="card aviso">Bem-vindo! Se você tem o arquivo de backup do seu plano, importe em <a class="link" href="#backup">Mais › Backup</a>. Ou cadastre tudo em Mais › Configurações.</section>`) : ''}
      </div>
      <div class="o3">
    ${cardContasFixas(m)}
      </div>
      <div class="o4">
    <section class="card">
      <div class="card-head"><h2>Próximos 7 dias</h2><a class="link" href="#lembretes">Ver mais</a></div>
      ${prox.length ? `<ul class="lista">${prox.slice(0, 5).map(itemProximo).join('')}</ul>${prox.length > 5 ? `<a class="btn full" href="#lembretes" style="margin-top:8px">Ver todos (${prox.length})</a>` : ''}` : '<p class="vazio">Nenhum vencimento nos próximos 7 dias.</p>'}
    </section>
      </div>
      <div class="o7">
    <section class="card">
      <h2>Previsão de ${mesNome}</h2>
      <div class="kv"><span class="muted">Caixa agora</span><b class="num">${R(sp.cx)}</b></div>
      <div class="kv"><span class="muted">+ Ainda a receber</span><b class="num pos">${R(sp.aReceber)}</b></div>
      <div class="kv"><span class="muted">− Gastos previstos</span><b class="num">${R(sp.gastosRest)}</b></div>
      <div class="kv"><span class="muted">− Dívidas do mês</span><b class="num">${R(sp.divPend)}</b></div>
      ${sp.parPend ? `<div class="kv"><span class="muted">− Parcelas do mês</span><b class="num">${R(sp.parPend)}</b></div>` : ''}
      <div class="kv total"><span>Sobra prevista</span><b class="num ${sp.sobra < 0 ? 'neg' : 'pos'}">${R(sp.sobra)}</b></div>
    </section>
      </div>
      <div class="o8">
    ${precisaBackup ? `<section class="card aviso">Faz tempo que você não salva um backup. <a class="link" href="#backup">Fazer backup agora</a></section>` : ''}
      </div>
     </div>
     <div class="col">
      <div class="o5">
    <section class="card">
      <div class="card-head"><h2>Gastos de ${mesNome}</h2><span class="small muted num">${pctTxt(totLim ? totGasto / totLim : 0)} usado</span></div>
      <div class="resumo-gasto"><span class="mid num">${R(totGasto)}</span><span class="muted small num">de ${R(totLim)}</span></div>
      <div class="bar thick"><i style="width:${totLim ? Math.min(100, totGasto / totLim * 100).toFixed(1) : 0}%"></i></div>
      <div class="cats">${S.categorias.map(c => barraCat(c, m)).join('')}</div>
      <p class="small muted" style="margin:4px 0 0;text-align:center">Toque numa categoria para lançar um gasto nela</p>
    </section>
      </div>
      <div class="o6">
    <div class="grid2 mini">
      <a class="card mini-card" href="#adega">
        <span class="mini-top">${tile(ico('taca'), 'adega')}<span class="small muted">Adega hoje</span></span>
        <span class="mid num ${ad.restaHoje < 0 ? 'neg' : ''}">${R(ad.restaHoje)}</span>
        <span class="bar ${pAdHoje >= S.config.alertaPct / 100 ? 'red' : ''}"><i style="width:${Math.min(100, pAdHoje * 100).toFixed(1)}%"></i></span>
        <span class="small muted">mês: resta ${R(ad.restaMes)}</span>
      </a>
      <a class="card mini-card" href="#reserva">
        <span class="mini-top">${tile(ico('cofre'), 'reserva')}<span class="small muted">Reserva</span></span>
        <span class="mid num">${pctTxt(pRes)}</span>
        <span class="bar"><i style="width:${(pRes * 100).toFixed(1)}%"></i></span>
        <span class="small muted">mês: ${R(guardadoNoMes(m))} de ${R(metaDoMes(m).reserva)}</span>
      </a>
    </div>
    ${typeof blocoCofrinhosInicio === 'function' ? blocoCofrinhosInicio() : ''}
      </div>
     </div>
    </div>
    `
  };
}

/* ---------- dívidas: detalhe do mês ---------- */
function contaDividasMes(m) {
  const p = planoMes(m);
  const quitar = p.filter(i => i.acao === 'quitar'), juros = p.filter(i => i.acao === 'juros');
  const ents = soma(entradasDoMes(m), valorPrevisto);
  const orc = soma(S.categorias, c => c.limite);
  const livre = r2(ents - orc), total = soma(p, i => i.valor);
  const lim = Number(S.config.limiteDividas) || 0;
  return { p, quitar, juros, totQ: soma(quitar, i => i.valor), totJ: soma(juros, i => i.valor), total, ents, orc, livre, sobra: r2(livre - total), lim };
}
function detalheDividasMes(m) {
  const c = contaDividasMes(m);
  if (!c.p.length) return '<section class="card"><p class="vazio">Nenhuma dívida para pagar neste mês.</p></section>';
  const letra = d => esc(String(d.nome).replace(/^Dívida\s*/i, '').slice(0, 2) || '•');
  const linha = i => `<li class="${i.feito ? 'feito' : ''}"><span class="letra ${i.feito ? 'ok' : ''}">${i.feito ? ico('check') : letra(i.d)}</span>
    <span class="tx"><b>${esc(i.d.nome)}</b><span>dia ${Number(i.data.slice(8))}${i.acao === 'quitar' ? ` · valor cheio no lugar de ${R(i.d.juros)} de juros (custa ${R(i.d.valor - i.d.juros)} a mais) · depois acaba` : ` · só juros (25% de ${R(i.d.valor)})`}${i.feito ? ' · pago ✓' : ''}</span></span>
    <span class="vl">${R(i.valor)}</span></li>`;
  // calendário do mês: entradas e pagamentos na ordem dos dias
  const evs = [
    ...entradasDoMes(m).filter(x => valorPrevisto(x) > 0).map(x => ({ dia: Number(x.data.slice(8)), tipo: 'ent', v: valorPrevisto(x), nome: x.e.nome })),
    ...c.p.map(i => ({ dia: Number(i.data.slice(8)), tipo: i.acao, v: i.valor, nome: i.d.nome }))
  ].sort((a, b) => a.dia - b.dia || (a.tipo === 'ent' ? -1 : 1));
  const dias = [...new Set(evs.map(e => e.dia))];
  const antesRenda = c.p.filter(i => Number(i.data.slice(8)) < 5);
  const economia = soma(c.quitar, i => i.d.juros);
  return `
    <section class="card conta-mes">
      <h2>Quanto sai em ${MESES_L[Number(m.slice(5)) - 1]}</h2>
      <div class="kv"><span>Quitar (valor cheio) · ${c.quitar.length} ${c.quitar.length === 1 ? 'dívida' : 'dívidas'}</span><b class="num">${R(c.totQ)}</b></div>
      <div class="kv"><span>Só juros · ${c.juros.length} ${c.juros.length === 1 ? 'dívida' : 'dívidas'}</span><b class="num">${R(c.totJ)}</b></div>
      <div class="kv total"><span><b>Total de dívidas no mês</b></span><b class="num big2">${R(c.total)}</b></div>
    </section>

    ${c.lim ? `<section class="card">
      <h2>Dentro do seu limite?</h2>
      <div class="kv"><span>Seu limite para dívidas por mês</span><b class="num">${R(c.lim)}</b></div>
      <div class="kv"><span>− Juros das que continuam</span><b class="num">${R(c.totJ)}</b></div>
      <div class="kv"><span>− Quitações (valor cheio)</span><b class="num">${R(c.totQ)}</b></div>
      <div class="kv total"><span><b>Fica do limite</b></span><b class="num ${c.lim - c.total < 0 ? 'neg' : 'pos'}">${R(c.lim - c.total)}</b></div>
      <p class="small ${c.lim - c.total < 0 ? 'neg' : 'muted'}" style="margin:8px 0 0">${c.lim - c.total < 0
        ? 'Este mês passou do limite porque já foram feitos pagamentos além do plano.'
        : c.quitar.length ? `Primeiro pagam-se os juros. Com o que sobrou do limite (${R(c.lim - c.totJ - soma(c.quitar, i => i.d.juros))} depois dos juros de todas), deu para quitar ${c.quitar.length === 1 ? 'a dívida abaixo' : `as ${c.quitar.length} dívidas abaixo`}. O que fica do limite vai para a reserva.`
        : 'Este mês só dá para pagar os juros. O que fica do limite vai para a reserva.'}</p>
      <button class="link" data-a="ir" data-r="cfg-dividas" style="margin-top:8px">Mudar o limite</button>
    </section>` : ''}

    <section class="card">
      <h2>Cabe no orçamento?</h2>
      <div class="kv"><span>Entradas garantidas do mês</span><b class="num pos">${R(c.ents)}</b></div>
      <div class="kv"><span>− Gastos do orçamento (categorias)</span><b class="num">${R(c.orc)}</b></div>
      <div class="kv"><span>= Livre para dívidas</span><b class="num">${R(c.livre)}</b></div>
      <div class="kv"><span>− Dívidas do mês</span><b class="num">${R(c.total)}</b></div>
      <div class="kv total"><span><b>Sobra (vai para a reserva)</b></span><b class="num ${c.sobra < 0 ? 'neg' : 'pos'}">${R(c.sobra)}</b></div>
      <p class="small ${c.sobra < 0 ? 'neg' : 'muted'}" style="margin:8px 0 0">${c.sobra < 0
        ? `Não cabe: faltam ${R(-c.sobra)}. Mude o mês de quitação de alguma dívida em Configurações › Dívidas.`
        : `Cabe sem cortar nada do orçamento: você usa ${pctTxt(c.total / c.livre)} do que fica livre depois dos gastos do mês.`}</p>
    </section>

    ${c.quitar.length ? `<section class="card"><h2>Pagar inteira (quitar)</h2>
      <p class="small muted" style="margin:-4px 0 8px">Paga o valor cheio no vencimento, no lugar dos juros. Depois disso ela acaba.</p>
      <ul class="lista">${c.quitar.map(linha).join('')}</ul>
      <div class="kv total"><span>Total para quitar</span><b class="num">${R(c.totQ)}</b></div>
      <p class="small pos" style="margin:6px 0 0;font-weight:600">A partir do mês seguinte, ${R(economia)} a menos de juros todo mês.</p></section>` : ''}

    ${c.juros.length ? `<section class="card"><h2>Pagar só os juros</h2>
      <p class="small muted" style="margin:-4px 0 8px">Paga só 25% para a dívida não crescer. O valor da dívida continua o mesmo até o mês de quitar.</p>
      <ul class="lista">${c.juros.map(linha).join('')}</ul>
      <div class="kv total"><span>Total de juros</span><b class="num">${R(c.totJ)}</b></div></section>` : ''}

    <section class="card"><h2>Dia a dia do mês</h2>
      <ul class="agenda">${dias.map(dia => `<li><span class="ag-dia">${String(dia).padStart(2, '0')}</span><div>${evs.filter(e => e.dia === dia).map(e =>
        `<div class="ag-l ${e.tipo}"><span>${e.tipo === 'ent' ? '↓ Entra' : e.tipo === 'quitar' ? 'Quitar' : 'Juros'} · ${esc(e.nome)}</span><b class="num">${e.tipo === 'ent' ? '+' : '−'}${R(e.v)}</b></div>`).join('')}</div></li>`).join('')}</ul>
      ${antesRenda.length ? `<p class="small aviso-txt">⚠️ ${antesRenda.map(i => esc(i.d.nome)).join(', ')} ${antesRenda.length > 1 ? 'vencem' : 'vence'} antes do dia 5: separe ${R(soma(antesRenda, i => i.valor))} do dinheiro que entra no fim do mês anterior.</p>` : ''}
    </section>`;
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
      ? `<span class="tag ${i.atrasada ? 'red' : 'green'}">${i.atrasada ? 'Quitar · atrasada' : 'Quitar este mês'}</span>`
      : '<span class="tag">só juros</span>';
    let corpo;
    if (i.feito) {
      const txt = i.acao === 'quitar' ? `✓ Quitada em ${dataBR(d.quitadaEm)}` : (d.jurosPagos[m] === 'pre' ? '✓ Juros já pagos' : '✓ Juros pagos');
      corpo = `<div class="card-head feito-linha"><b class="pos">${txt}</b><button class="link" data-a="div-desfazer" data-id="${d.id}" data-acao="${i.acao}" data-mes="${m}">Desfazer</button></div>`;
    } else {
      const jurosPri = i.acao === 'juros';
      corpo = `<div class="acoes2">
        <button class="btn ${jurosPri ? 'primary' : ''}" data-a="div-juros" data-id="${d.id}" data-mes="${m}">Paguei juros<br>${R(d.juros)}</button>
        <button class="btn ${!jurosPri ? 'primary' : ''}" data-a="div-quitar" data-id="${d.id}">Quitei<br>${R(d.valor)}</button>
      </div>`;
    }
    return `<section class="card divitem ${i.acao} ${i.feito ? 'feito' : ''} ${i.atrasada ? 'atrasada' : ''}">
      <div class="top-l"><span class="letra">${esc(String(d.nome).replace(/^Dívida\s*/i, '').slice(0, 2) || '•')}</span><div class="top-tx"><h3>${esc(d.nome)}</h3><span class="muted small">vence ${quando(i.data)}${d.obs ? ' · ' + esc(d.obs) : ''}</span><div>${tag}</div></div>
      <div class="mid num">${R(i.valor)}</div></div>${corpo}</section>`;
  };

  let jurosPlano = 0;
  const linhas = mesesDoPlano().filter(mm => mm >= atual || planoMes(mm).length).map(mm => {
    const c = contaDividasMes(mm);
    const q = c.quitar.map(i => String(i.d.nome).replace(/^Dívida\s*/i, '')).join(', ') || '—';
    const ok = c.p.length > 0 && c.p.every(i => i.feito);
    jurosPlano += c.totJ;
    return `<tr class="clic ${mm === m ? 'atual' : ''} ${ok ? 'ok' : ''}" data-a="ir-divida" data-mes="${mm}"><td>${nomeMes(mm)}</td><td>${esc(q)}<br><span class="muted small">${R(c.totQ)}</span></td><td class="num">${R(c.totJ)}</td><td class="num"><b>${R(c.total)}</b></td><td class="num ${c.sobra < 0 ? 'neg' : 'pos'}">${R(c.sobra)}</td></tr>`;
  }).join('');

  return {
    titulo: 'Dívidas',
    html: `
    <div class="dash">
     <div class="col">
      <div class="o1">
    <section class="card resumo-anel">
      <div class="anel-box">${anel(pQuit)}<div class="anel-txt"><b>${pctTxt(pQuit)}</b><small>quitado</small></div></div>
      <div class="anel-info">
        <div><span class="small muted">Já quitado</span><b class="num pos">${R(rs.quitado)}</b></div>
        <div><span class="small muted">Falta quitar</span><b class="num">${R(rs.falta)}</b></div>
        <div><span class="small muted">Término previsto</span><b>${rs.abertas === 0 ? 'Tudo quitado! 🎉' : rs.fim ? nomeMesLongo(rs.fim) : 'sem previsão'}</b></div>
      </div>
    </section>
      </div>
      <div class="o2">
    <div class="grid2 chips2">
      <div class="card stat"><span class="small muted">Em aberto</span><b>${rs.abertas} de ${S.dividas.length}</b></div>
      <div class="card stat"><span class="small muted">Juros/mês hoje</span><b class="num">${R(rs.jurosMes)}</b></div>
    </div>
      </div>
      <div class="o4">
    <h2 class="sec-t">Plano de quitação</h2>
    <section class="card">
      <div class="tabela-wrap"><table class="tabela tab-res tab-div"><thead><tr><th>Mês</th><th>Quitar</th><th>Juros</th><th>Total</th><th>Sobra</th></tr></thead><tbody>${linhas}</tbody></table></div>
      ${modoLimite() ? `<p class="small" style="margin:8px 0 0">Limite: <b>${R(S.config.limiteDividas)} por mês</b>. Nenhum mês passa disso.</p>` : ''}
      <p class="small muted" style="margin:8px 0 0">Toque num mês para ver o detalhe. <b>Total</b> = dívidas quitadas pelo valor cheio + juros das outras. <b>Sobra</b> = o que fica depois do orçamento e das dívidas (vai para a reserva). Juros pagos daqui até o fim: <b>${R(jurosPlano)}</b>.</p>
    </section>
    <section class="card explica">
      <h2>Como funciona o plano</h2>
      ${modoLimite() ? `<ol>
        <li>Você define <b>quanto pode pagar de dívidas por mês</b> (hoje: <b>${R(S.config.limiteDividas)}</b>). O app nunca passa desse valor.</li>
        <li>Primeiro vêm os <b>juros (25%)</b> de todas as dívidas abertas. Eles não diminuem a dívida, só impedem que ela cresça.</li>
        <li>O que sobra do limite é usado para <b>quitar as dívidas menores que couberem</b>. Quitar é pagar o valor cheio <b>no lugar</b> dos juros dela, então custa só a diferença. Exemplo: uma dívida de R$ 125,00 paga R$ 31,25 de juros; para quitar você paga R$ 125,00, ou seja, R$ 93,75 a mais.</li>
        <li>Cada dívida quitada para de cobrar juros. Com isso sobra mais do mesmo limite no mês seguinte, e dá para quitar mais, <b>sem aumentar o que você paga</b>.</li>
        <li>Se o que você pode pagar mudar, mude o limite em Configurações › Dívidas. O plano se refaz sozinho. Se quitar alguma antes, ele também se ajusta.</li>
        <li>Entradas incertas (como as vendas) não entram na conta.</li>
      </ol>` : `<ol>
        <li>Todo mês, cada dívida em aberto paga <b>25% de juros</b>. Isso não diminui a dívida, só impede que ela cresça.</li>
        <li>No mês de quitar, você paga o <b>valor cheio</b> no vencimento, <b>no lugar</b> dos juros (não paga os dois).</li>
        <li>Cada dívida quitada tira os juros dela das contas dos meses seguintes. Por isso o total por mês cai com o tempo e a sobra aumenta.</li>
        <li>O orçamento das categorias não muda: as dívidas saem só do que fica livre depois dos gastos do mês.</li>
        <li>Entradas incertas (como as vendas) não entram na conta. Se entrarem, adiante uma quitação.</li>
      </ol>`}
      <p class="small muted" style="margin:6px 0 0">Para mudar: Mais › Configurações › Dívidas.</p>
    </section>
      </div>
      <div class="o5">
    <h2 class="sec-t">Todas as dívidas</h2>
    <section class="card"><ul class="lista">${S.dividas.map(d => `<li><span class="letra ${d.quitadaEm ? 'ok' : ''}">${d.quitadaEm ? ico('check') : esc(String(d.nome).replace(/^Dívida\s*/i, '').slice(0, 2) || '•')}</span>
      <span class="tx"><b>${esc(d.nome)}</b><span>dia ${d.dia} · juros ${R(d.juros)} · ${d.quitadaEm ? 'quitada em ' + dataBRLonga(d.quitadaEm) : mesQuitacao(d) ? 'quitar em ' + nomeMes(mesQuitacao(d)) : 'sem data de quitação'}</span></span>
      <span class="vl">${R(d.valor)}</span></li>`).join('')}</ul></section>
      </div>
     </div>
     <div class="col">
      <div class="o3">
    <div class="mesnav">
      <button data-a="div-mes" data-d="-1" aria-label="Mês anterior">‹</button>
      <b>${nomeMesLongo(m)}</b>
      <button data-a="div-mes" data-d="1" aria-label="Próximo mês">›</button>
    </div>
    <section class="card">
      <div class="card-head"><span class="muted">Pago no mês</span><span class="num"><b>${R(pago)}</b> <span class="muted small">de ${R(totMes)}</span></span></div>
      <div class="bar thick"><i style="width:${totMes > 0 ? Math.min(100, pago / totMes * 100).toFixed(1) : 0}%"></i></div>
      <p class="small muted" style="margin:6px 0 0">Falta pagar ${R(totMes - pago)}</p>
    </section>
    ${detalheDividasMes(m)}
    ${plano.some(i => !i.feito) ? '<h2 class="sec-t">Marcar pagamentos</h2>' : ''}
    ${plano.filter(i => !i.feito).map(card).join('')}
    ${plano.length && plano.every(i => i.feito) ? '<section class="card aviso">Tudo pago neste mês ✓</section>' : ''}
    ${!plano.length ? '<p class="vazio">Nenhuma dívida neste mês.</p>' : ''}
    ${plano.some(i => i.feito) ? `<section class="card"><h2>Pagas neste mês</h2><ul class="lista">${plano.filter(i => i.feito).map(i => {
      const d = i.d, txt = i.acao === 'quitar' ? `quitada ${dataBR(d.quitadaEm)}` : (d.jurosPagos[m] === 'pre' ? 'juros já pagos' : 'juros pagos');
      return `<li><span class="letra ok">${ico('check')}</span><span class="tx"><b>${esc(d.nome)}</b><span>${txt} · <button class="link inline" data-a="div-desfazer" data-id="${d.id}" data-acao="${i.acao}" data-mes="${m}">desfazer</button></span></span><span class="vl">${R(i.valor)}</span></li>`;
    }).join('')}</ul></section>` : ''}
      </div>
     </div>
    </div>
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
    <section class="card resumo-anel">
      <div class="anel-box">${anel(a.diario > 0 ? a.gHoje / a.diario : 0, 112, 11, cls(a.gHoje, a.diario))}<div class="anel-txt"><b>${pct(a.gHoje, a.diario).toFixed(0)}%</b><small>usado hoje</small></div></div>
      <div class="anel-info">
        <div><span class="small muted">Ainda pode gastar hoje</span><b class="num big2 ${a.restaHoje < 0 ? 'neg' : ''}">${R(a.restaHoje)}</b></div>
        <div><span class="small muted">Gasto hoje</span><b class="num">${R(a.gHoje)} <span class="muted small">de ${R(a.diario)}</span></b></div>
      </div>
    </section>
    ${a.restaHoje < 0 ? '<section class="card alerta">Passou do limite de hoje. Amanhã o limite volta.</section>' : ''}
    <button class="btn big primary full" data-a="novo-gasto" data-cat="adega" style="margin-bottom:12px">${ico('taca')} Lançar gasto na adega</button>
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
  const item = (href, ic, t, s) => `<li><a href="#${href}">${tile(ico(ic), href)}<span class="menu-tx">${t}<small>${s}</small></span><span class="chev">›</span></a></li>`;
  return {
    titulo: 'Mais',
    html: `<ul class="menu card">
      ${item('reserva', 'cofre', 'Reserva', `${R(reservaTotal())} de ${R(S.config.metaReserva)}`)}
      ${item('contas', 'cartao', 'Contas fixas e parceladas', typeof parcelasValorMes === 'function' ? `${R(soma(S.categorias.filter(c => c.fixa), c => c.limite) + parcelasValorMes(mesDe(hoje())))} neste mês` : '')}
      ${item('cofrinhos', 'guardar', 'Cofrinhos', typeof cofTotal === 'function' ? `${R(cofTotal())} guardado` : '')}
      ${item('historico', 'grafico', 'Histórico mensal', 'Entradas, gastos e lançamentos')}
      ${item('lembretes', 'sino', 'Lembretes', 'Vencimentos e dias de separar')}
    </ul>
    <ul class="menu card">
      ${item('sincronizar', 'sync', 'Sincronizar aparelhos', typeof syncResumo === 'function' ? syncResumo() : '')}
      ${item('backup', 'nuvem', 'Backup', 'Exportar e importar seus dados')}
      ${item('config', 'ajustes', 'Configurações', 'Valores, categorias, entradas, dívidas')}
      ${standalone ? '' : item('instalar', 'celular', 'Instalar no celular', 'Usar como aplicativo, sem internet')}
    </ul>
    <p class="small muted" style="text-align:center">${typeof syncLigado === 'function' && syncLigado() ? 'Sincronização ligada: os dados vão trancados com a sua senha.' : 'Seus dados ficam só neste aparelho. Faça backup de vez em quando.'}<br>Versão ${VERSAO_APP}</p>`
  };
}

function telaReserva() {
  const res = reservaTotal(), meta = Number(S.config.metaReserva) || 0, meta2 = Number(S.config.metaReserva2) || 0;
  const alvo = meta2 && res >= meta ? meta2 : meta;
  const p = alvo > 0 ? Math.min(1, res / alvo) : 0;
  const mA = mesDe(hoje()), nomeM = MESES_L[Number(mA.slice(5)) - 1];
  const dm = metaDoMes(mA), guardMes = guardadoNoMes(mA), invMes = investidoNoMes(mA);
  const faltaRes = r2(dm.reserva - guardMes), faltaInv = r2(dm.investir - invMes);
  const pg = planoGuardar(), fases = fasesPlano(pg);
  const inv = investTotal(), temInv = inv > 0 || Number(S.config.investirMensal) > 0;
  const vb = catPorId('viverbem');
  const movs = L().filter(l => l.tipo === 'reserva' && l.pote !== 'cof').sort((a, b) => b.data.localeCompare(a.data));
  return {
    titulo: 'Reserva',
    html: `
    <section class="card resumo-anel">
      <div class="anel-box">${anel(p)}<div class="anel-txt"><b>${pctTxt(p)}</b><small>${alvo === meta2 ? 'da meta 2' : 'da meta'}</small></div></div>
      <div class="anel-info">
        <div><span class="small muted">Reserva de emergência</span><b class="num big2">${R(res)}</b></div>
        <div><span class="small muted">${alvo === meta2 ? 'Meta 2 (6 meses)' : 'Meta'}</span><b class="num">${R(alvo)}</b></div>
        ${temInv ? `<div><span class="small muted">Investimentos</span><b class="num">${R(inv)}</b></div>` : `<div><span class="small muted">Falta</span><b class="num">${R(Math.max(0, alvo - res))}</b></div>`}
      </div>
    </section>

    ${fases.length ? `<section class="card"><h2>Seu plano</h2><ol class="fases">${fases.map((f, k) => `
      <li class="${f.ok ? 'ok' : ''} ${f.atual ? 'atual' : ''}"><span class="fase-n">${f.ok ? ico('check') : k + 1}</span>
      <span class="fase-tx"><b>${f.t}</b><small>${f.d}</small></span>
      <span class="fase-q">${f.ok ? 'feito' : f.quando ? nomeMes(f.quando) : ''}</span></li>`).join('')}</ol></section>` : ''}

    <section class="card">
      <h2>Este mês (${nomeM})</h2>
      <div class="kv"><span>${ico('guardar')} Reserva</span><b class="num">${R(guardMes)} <span class="muted small">de ${R(dm.reserva)}</span></b></div>
      ${dm.investir > 0 || invMes > 0 ? `<div class="kv"><span>${ico('grafico')} Investir</span><b class="num">${R(invMes)} <span class="muted small">de ${R(dm.investir)}</span></b></div>` : ''}
      ${dm.folga > 0 ? `<div class="kv"><span class="muted">Folga no caixa</span><b class="num">${R(dm.folga)}</b></div>` : ''}
      ${vb ? `<div class="kv"><span>🌟 Viver bem</span><b class="num">${R(gastoCat('viverbem', mA))} <span class="muted small">de ${R(vb.limite)}</span></b></div>` : ''}
      ${faltaRes > 0 ? `<button class="btn primary full" data-a="reserva-dep" data-cent="${Math.round(faltaRes * 100)}" style="margin-top:12px">${ico('guardar')} Guardar o que falta: ${R(faltaRes)}</button>` : dm.reserva > 0 ? '<p class="pos" style="margin:10px 0 0;font-weight:600">✓ Reserva do mês guardada</p>' : ''}
      ${faltaInv > 0 ? `<button class="btn full" data-a="invest-dep" data-cent="${Math.round(faltaInv * 100)}" style="margin-top:10px">${ico('grafico')} Investir o que falta: ${R(faltaInv)}</button>` : ''}
      <p class="small muted" style="margin:10px 0 0">${Number(S.config.guardarMensal) > 0 ? `Valor fixo de ${R(S.config.guardarMensal)}/mês.` : 'Pelo plano: entradas garantidas − limites das categorias − dívidas do mês.'} Entradas incertas só contam quando chegam.</p>
    </section>

    <div class="acoes2">
      <button class="btn big primary" data-a="reserva-dep">${ico('guardar')} Depositar</button>
      <button class="btn big card-btn" data-a="reserva-ret">${ico('gasto')} Retirar</button>
    </div>
    ${temInv ? `<div class="acoes2">
      <button class="btn card-btn" data-a="invest-dep">${ico('grafico')} Investir</button>
      <button class="btn card-btn" data-a="invest-ret">${ico('gasto')} Resgatar investimento</button>
    </div>` : ''}

    <section class="card">
      <h2>Mês a mês</h2>
      <p style="margin:-4px 0 10px">${pg.marcos.meta ? `Reserva de <b>${R(meta)}</b> completa em <b>${nomeMesLongo(pg.marcos.meta)}</b>${pg.marcos.meta2 ? `; reserva de 6 meses (<b>${R(meta2)}</b>) em <b>${nomeMesLongo(pg.marcos.meta2)}</b>` : ''}.` : meta > 0 ? 'No ritmo atual, a meta ainda não é atingida nos próximos anos.' : 'Defina a meta em Configurações › Geral.'}</p>
      <div class="tabela-wrap"><table class="tabela tab-res"><thead><tr><th>Mês</th><th>Reserva</th>${temInv ? '<th>Investir</th>' : ''}<th>Total</th></tr></thead><tbody>
      ${pg.linhas.map(x => `<tr class="${x.atual ? 'atual' : ''}"><td>${nomeMes(x.m)}${x.m === pg.marcos.meta || x.m === pg.marcos.meta2 ? ' 🎯' : ''}</td><td class="num">${R(x.reserva)}</td>${temInv ? `<td class="num">${R(x.investir)}</td>` : ''}<td class="num">${R(x.acc)}</td></tr>`).join('')}
      </tbody></table></div>
    </section>

    <section class="card">
      <h2>Onde deixar o dinheiro</h2>
      <div class="kv"><span><b>Reserva</b><br><span class="small muted">Tesouro Selic / Tesouro Reserva ou CDB com liquidez diária ≥ 100% do CDI (banco grande, FGC)</span></span></div>
      <div class="kv"><span><b>Investimentos</b><br><span class="small muted">Longo prazo: Tesouro IPCA+ ou CDB/LCI de prazo maior. Ações e cripto só depois da reserva completa.</span></span></div>
      <div class="kv"><span><b>Evitar</b><br><span class="small muted">Poupança (rende menos) e deixar a reserva parada na conta.</span></span></div>
    </section>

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
  if (l.tipo === 'gasto') { const c = catPorId(l.cat); ic = c ? c.icone : '•'; titulo = c ? (c.id === 'outros' && l.obs ? l.obs : c.nome) : 'Sem categoria'; sinal = '−'; }
  else {
    const t = TIPO_INFO[l.tipo]; ic = t.ic;
    if (l.tipo === 'entrada') { titulo = l.obs || 'Entrada'; sinal = '+'; cls = 'pos'; }
    else if (l.tipo === 'divida') { titulo = l.obs || 'Pagamento de dívida'; sinal = '−'; }
    else if (l.tipo === 'reserva' && l.pote === 'cof') { const cf = typeof cofPorId === 'function' && cofPorId(l.cofre); titulo = `${l.valor >= 0 ? 'Guardado em' : 'Tirado de'} ${cf ? cf.nome : 'cofrinho'}`; ic = cf ? cf.icone : '🐷'; sinal = l.valor >= 0 ? '' : '−'; cls = l.valor >= 0 ? 'pos' : ''; }
    else if (l.tipo === 'reserva') { titulo = l.pote === 'inv' ? (l.valor >= 0 ? 'Investimento' : 'Resgate de investimento') : l.valor >= 0 ? 'Depósito na reserva' : 'Retirada da reserva'; ic = l.pote === 'inv' ? '📈' : ic; sinal = l.valor >= 0 ? '' : '−'; cls = l.valor >= 0 ? 'pos' : ''; }
    else { titulo = 'Ajuste de caixa'; sinal = l.valor >= 0 ? '+' : '−'; }
  }
  const sub = [quando(l.data), l.tipo === 'gasto' || l.tipo === 'reserva' || l.tipo === 'ajuste' ? l.obs : ''].filter(Boolean).map(esc).join(' · ');
  return `<li><button class="row" data-a="editar" data-id="${l.id}">${tile(ic, l.tipo === 'gasto' ? l.cat : l.tipo)}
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
  const item = (href, ic, t, s) => `<li><a href="#${href}">${tile(ic, href)}<span class="menu-tx">${t}<small>${s}</small></span><span class="chev">›</span></a></li>`;
  return {
    titulo: 'Configurações',
    html: `<ul class="menu card">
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
    </section>
    <section class="card stack">
      <h2>Plano de guardar</h2>
      ${fNum('config.guardarMensal', c.guardarMensal, 'Valor fixo por mês (R$)')}
      <p class="small muted" style="margin:0">Deixe 0,00 para o app calcular sozinho: entradas garantidas − limites das categorias − dívidas do mês.</p>
      <div class="fgrid">${fNum('config.miniReserva', c.miniReserva, 'Reserva inicial (R$)')}${fNum('config.metaReserva2', c.metaReserva2, 'Meta 2: reserva completa (R$)')}</div>
      <div class="fgrid">${fNum('config.investirMensal', c.investirMensal, 'Investir por mês após a meta (R$)')}${fNum('config.folgaCaixa', c.folgaCaixa, 'Folga no caixa após a meta (R$)')}</div>
      <p class="small muted" style="margin:0">Até a meta da reserva, toda a sobra vai para ela. Depois, vai o valor de investir e a folga, e o resto completa a meta 2. Com a meta 2 completa, o resto também vai para investimentos.</p>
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
      <label class="chk"><input type="checkbox" data-bind="entradas.${i}.incerta" data-t="bool" ${e.incerta ? 'checked' : ''}> Incerta (só conta quando receber)</label>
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
    ${fNum('config.limiteDividas', S.config.limiteDividas, 'Quanto posso pagar de dívidas por mês (R$)')}
    <p class="small muted" style="margin:4px 0 0">${modoLimite() ? `O app escolhe sozinho quais dívidas quitar em cada mês, sem passar desse valor (juros + quitações). Os juros de hoje somam ${R(soma(S.dividas.filter(d => !d.quitadaEm), d => d.juros))}: o limite precisa ser maior que isso. Deixe 0,00 para escolher os meses à mão.` : 'Com 0,00 você escolhe à mão o mês de quitar de cada dívida ("Quitar em"). Coloque um valor para o app montar o plano sozinho.'}</p></section>
    <section class="card">
    ${S.dividas.map((d, i) => `<div class="cfg-item stack">
      <div class="fgrid">${fTxt(`dividas.${i}.nome`, d.nome, 'Nome')}${fInt(`dividas.${i}.dia`, d.dia, 'Dia de vencimento')}</div>
      <div class="fgrid">${fNum(`dividas.${i}.valor`, d.valor, 'Valor cheio (R$)')}${fNum(`dividas.${i}.juros`, d.juros, 'Juros/mês (R$)')}</div>
      ${modoLimite() ? `<p class="small muted" style="margin:0">Quitar em: <b>${d.quitadaEm ? 'já quitada' : mesQuitacao(d) ? nomeMesLongo(mesQuitacao(d)) : 'não cabe no limite'}</b> (automático pelo limite)</p>` : `<div class="fgrid"><label class="fld">Quitar em<input class="in" type="month" data-bind="dividas.${i}.quitarEm" data-null="1" value="${esc(d.quitarEm || '')}"></label>${fInt(`dividas.${i}.diaQuitacao`, d.diaQuitacao, 'Dia da quitação')}</div>`}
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
  $('#sheet').innerHTML = '<div class="grab" aria-hidden="true"></div>' + html;
  $('#sheet').hidden = false;
  $('#sheet').scrollTop = 0;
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
const TITULOS_KP = { gasto: 'Novo gasto', livre: 'Outra entrada', dep: 'Depositar na reserva', ret: 'Retirar da reserva', idep: 'Investir', iret: 'Resgatar investimento', cdep: 'Guardar no cofrinho', cret: 'Tirar do cofrinho', cpag: 'Pagar despesa', parc: 'Pagar parcela', fixa: 'Valor recebido', conta: 'Valor pago' };
function abrirKeypad(opts) {
  KP = { cent: 0, modo: 'gasto', cat: null, ...opts };
  let acao;
  if (KP.modo === 'gasto') {
    const lista = KP.cat ? S.categorias.filter(c => c.id === KP.cat) : S.categorias;
    acao = `<p class="hint">${KP.cat ? 'Digite o valor e toque para salvar' : 'Digite o valor e toque na categoria para salvar'}</p>
      <div class="catgrid ${KP.cat ? 'one' : ''}">${lista.map(c => `<button class="catbtn" data-a="kp-salvar" data-cat="${esc(c.id)}"><span>${esc(c.icone)}</span>${KP.cat ? 'Salvar em ' : ''}${esc(c.nome)}</button>`).join('')}</div>
      ${KP.cat ? '<button class="link full" data-a="kp-todas" style="width:100%;margin:-6px 0 6px">Escolher outra categoria</button>' : ''}`;
  } else {
    acao = `<button class="btn big primary full" data-a="kp-salvar" style="margin-bottom:12px">${KP.modo === 'dep' ? 'Depositar' : KP.modo === 'ret' ? 'Retirar' : KP.modo === 'idep' ? 'Investir' : KP.modo === 'iret' ? 'Resgatar' : KP.modo === 'cdep' ? 'Guardar' : KP.modo === 'cret' ? 'Tirar' : KP.modo === 'cpag' ? 'Lançar despesa paga' : KP.modo === 'parc' ? 'Salvar parcela paga' : KP.modo === 'conta' ? 'Salvar pagamento' : 'Salvar entrada'}</button>`;
  }
  const obsPh = KP.modo === 'livre' ? 'De onde veio? (ex.: venda, bico)' : KP.cat === 'outros' ? 'O que foi? (obrigatório)' : 'Descrição (opcional)';
  abrirSheet(`
    <div class="kp-top"><div class="sheet-head"><h2>${KP.titulo || TITULOS_KP[KP.modo]}</h2><button class="x" data-a="fechar" aria-label="Fechar">✕</button></div>
    <div class="kp-valor num" id="kp-valor" aria-live="polite"></div></div>
    <div class="kp-meta">
      <input type="date" class="in" id="kp-data" aria-label="Data" value="${KP.data || hoje()}">
      <input class="in" id="kp-obs" oninput="this.classList.remove('erro')" placeholder="${obsPh}" aria-label="Observação" value="${esc(KP.obs || '')}" autocomplete="off">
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
  if (k.modo === 'gasto' && cat === 'outros' && !obs) {
    const o = $('#kp-obs'); o.classList.add('erro'); o.placeholder = 'O que foi? (obrigatório)'; o.focus({ preventScroll: true }); o.scrollIntoView({ block: 'center' });
    toast('Em "Outros", escreva o que foi no campo de descrição');
    return;
  }
  if (k.modo === 'gasto') {
    const c = catPorId(cat);
    l = addLanc({ tipo: 'gasto', valor, data, cat, obs });
    msg = `${R(valor)} em ${c ? c.nome : 'gasto'}`;
    if (c) {
      const m = mesDe(data), lim = limiteEfetivo(c, m), g = gastoCat(c.id, m);
      if (lim <= 0) { }
      else if (g > lim) msg += ' — passou do limite!';
      else if (lim > 0 && g / lim >= S.config.alertaPct / 100) msg += ` — ${Math.round(g / lim * 100)}% do limite`;
      if (c.id === 'adega' && data === hoje()) { const a = adegaInfo(); if (a.restaHoje < 0) msg += ' — passou do limite de hoje'; }
    }
  } else if (k.modo === 'livre') { l = addLanc({ tipo: 'entrada', valor, data, obs: obs || 'Entrada avulsa' }); msg = `Entrada de ${R(valor)}`; }
  else if (k.modo === 'dep') { l = addLanc({ tipo: 'reserva', valor, data, obs }); msg = `${R(valor)} guardado na reserva`; }
  else if (k.modo === 'ret') { l = addLanc({ tipo: 'reserva', valor: -valor, data, obs }); msg = `${R(valor)} retirado da reserva`; }
  else if (k.modo === 'idep') { l = addLanc({ tipo: 'reserva', pote: 'inv', valor, data, obs }); msg = `${R(valor)} investido`; }
  else if (k.modo === 'cdep') { l = addLanc({ tipo: 'reserva', pote: 'cof', cofre: k.cofre, valor, data, obs }); msg = `${R(valor)} guardado no cofrinho`; }
  else if (k.modo === 'cret') { l = addLanc({ tipo: 'reserva', pote: 'cof', cofre: k.cofre, valor: -valor, data, obs }); msg = `${R(valor)} tirado do cofrinho`; }
  else if (k.modo === 'parc') { const p = parPorId(k.parcela); l = pagarParcela(p, valor, data); if (!l) return; msg = `${p.nome}: parcela ${l.ref.n}/${p.total} paga`; }
  else if (k.modo === 'cpag') {
    const c = cofPorId(k.cofre), usar = Math.min(Math.max(0, cofInfo(c).saldo), valor);
    l = addLanc({ tipo: 'gasto', valor, data, cat: 'outros', obs: obs || c.nome, ref: { cofre: c.id } });
    if (usar > 0) addLanc({ tipo: 'reserva', pote: 'cof', cofre: c.id, valor: -usar, data, obs: `Pagamento: ${c.nome}`, ref: { cofrePag: l.id } });
    c.pagoEm = data; c.gastoId = l.id;
    msg = `${c.nome} pago: ${R(valor)}${usar ? ` (${R(usar)} saiu do cofrinho)` : ''}`;
  }
  else if (k.modo === 'iret') { l = addLanc({ tipo: 'reserva', pote: 'inv', valor: -valor, data, obs }); msg = `${R(valor)} resgatado`; }
  else if (k.modo === 'conta') { const c = catPorId(k.cat); l = addLanc({ tipo: 'gasto', valor, data, cat: k.cat, obs: obs || 'Conta fixa', ref: { conta: k.cat, mes: k.mes } }); msg = `${c ? c.nome : 'Conta'} paga: ${R(valor)}`; }
  else if (k.modo === 'fixa') { const e = S.entradas.find(x => x.id === k.entrada); l = addLanc({ tipo: 'entrada', valor, data, obs: e ? e.nome : 'Entrada', ref: { entrada: k.entrada, mes: k.mes } }); msg = `Recebido ${R(valor)}`; }
  fecharSheet();
  desfazivel(msg, l.id);
}

/* ---------- entradas do mês ---------- */
function abrirEntradas() {
  const m = mesDe(hoje());
  const ents = entradasDoMes(m);
  const tot = soma(ents.filter(x => !x.e.incerta), x => x.e.valor), rec = soma(ents.filter(x => x.lanc), x => x.lanc.valor);
  abrirSheet(`
    <div class="sheet-head"><h2>Entradas de ${MESES_L[Number(m.slice(5)) - 1]}</h2><button class="x" data-a="fechar" aria-label="Fechar">✕</button></div>
    <p class="muted" style="margin:0 0 8px">Recebido ${R(rec)} de ${R(tot)} previstos</p>
    <ul class="lista">${ents.map(x => `<li style="flex-wrap:wrap">${tile('💵', x.e.id)}
      <span class="tx"><b>${esc(x.e.nome)}${x.e.incerta ? ' <span class="tag warn">incerta</span>' : ''}</b><span>dia ${x.e.dia} · ${R(x.e.valor)}${x.e.obs ? ' · ' + esc(x.e.obs) : ''}</span></span>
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

  'reserva-dep': el => abrirKeypad({ modo: 'dep', cent: Number(el.dataset.cent) || 0 }),
  'reserva-ret': () => abrirKeypad({ modo: 'ret' }),
  'invest-dep': el => abrirKeypad({ modo: 'idep', cent: Number(el.dataset.cent) || 0 }),
  'invest-ret': () => abrirKeypad({ modo: 'iret' }),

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
      <label class="fld">Senha<input class="in" id="senha-plano" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="Digite a senha"></label>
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
    erro.textContent = 'Senha não confere. Confira e tente de novo.'; erro.hidden = false;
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
    if (typeof parcelasDoMes === 'function') for (const x of parcelasDoMes(m)) if (!x.lanc && x.data >= t) evs.push({ data: x.data, titulo: `${x.p.nome} ${x.k}/${x.p.total} – ${R(x.p.valor)}`, desc: 'Parcela' });
    if (k === 0) for (const c of S.cofrinhos || []) if (c.tipo === 'despesa' && !c.pagoEm && c.prazo && c.prazo >= t) evs.push({ data: c.prazo, titulo: `Pagar ${c.nome} – ${R(c.meta)}`, desc: 'Despesa do cofrinho' });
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
