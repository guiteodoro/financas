/* =====================================================================
   Sincronização entre aparelhos (celular ⇄ computador)
   Os dados vão CRIPTOGRAFADOS (AES-GCM 256, senha + PBKDF2) para um gist
   secreto no GitHub da própria pessoa. Sem a senha ninguém lê o conteúdo.
   Cada item (lançamento, categoria, entrada, dívida, configuração) guarda
   quando foi mudado; na hora de juntar, vale a mudança mais recente.
   ===================================================================== */
const SYNC_CFG = 'fin-sync';
const SYNC_ARQ = 'financas-familia.sync.json';
const SYNC_DESC = 'Finanças da Família: sincronização (criptografado)';
const SYNC_ITER = 300000;
const COLS = { c: 'categorias', e: 'entradas', d: 'dividas', l: 'lancamentos', k: 'cofrinhos', p: 'parcelas' };
const CFG_LOCAL = ['ultimoBackup']; // não sincroniza

let syncCfg = null;
try { syncCfg = JSON.parse(localStorage.getItem(SYNC_CFG) || 'null'); } catch (e) { }
const syncEstado = { configurando: false, rodando: false, erro: null, ultimo: syncCfg && syncCfg.ultimo || null };
let snap = null, snapRef = null, syncDebounce = null, chaveCache = null;

const salvarSyncCfg = () => { try { if (syncCfg) localStorage.setItem(SYNC_CFG, JSON.stringify(syncCfg)); else localStorage.removeItem(SYNC_CFG); } catch (e) { } };
const syncLigado = () => !!(syncCfg && syncCfg.token && syncCfg.senha);

/* ---------- JSON estável (ordem das chaves não importa) ---------- */
function est(v) {
  if (Array.isArray(v)) return '[' + v.map(est).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + est(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
const semT = o => { const { _t, ...r } = o; return est(r); };
const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
const partes = k => { const i = k.indexOf(':'); return [k.slice(0, i), k.slice(i + 1)]; };

function mapa(s) {
  const m = new Map();
  for (const [p, col] of Object.entries(COLS)) for (const it of s[col] || []) if (it && it.id != null) m.set(p + ':' + it.id, semT(it));
  for (const [k, v] of Object.entries(s.config || {})) if (!CFG_LOCAL.includes(k)) m.set('cfg:' + k, est(v));
  return m;
}

/* ---------- marca o que mudou a cada salvar() ---------- */
function syncAntesDeSalvar(s) {
  // estado trocado inteiro (plano, backup, recomeçar): não marca nada, só tira a foto
  if (snapRef !== s || !snap) { snapRef = s; snap = mapa(s); return false; }
  const agora = Date.now(), atual = mapa(s);
  s._tc = s._tc || {}; s._del = s._del || {};
  let mudou = false;
  for (const [k, v] of atual) if (snap.get(k) !== v) {
    mudou = true; delete s._del[k];
    const [p, id] = partes(k);
    if (p === 'cfg') s._tc[id] = agora;
    else { const it = s[COLS[p]].find(x => String(x.id) === id); if (it) it._t = agora; }
  }
  for (const k of snap.keys()) if (!atual.has(k)) { mudou = true; s._del[k] = agora; }
  snap = atual;
  return mudou;
}
function syncDepoisDeSalvar(mudou) {
  if (!mudou || !syncLigado()) return;
  clearTimeout(syncDebounce);
  syncDebounce = setTimeout(() => sincronizar(), 2500);
}

/* ---------- junta dois estados ---------- */
function unirDivida(a, b) { // mesmo "tempo": soma as marcações dos dois lados
  const r = clone(a);
  r.jurosPagos = { ...(b.jurosPagos || {}), ...(a.jurosPagos || {}) };
  if (!r.quitadaEm && b.quitadaEm) { r.quitadaEm = b.quitadaEm; r.quitLanc = b.quitLanc; }
  return r;
}
function mesclar(loc, rem) {
  const out = clone(loc);
  out._del = { ...(rem._del || {}) };
  for (const [k, t] of Object.entries(loc._del || {})) out._del[k] = Math.max(out._del[k] || 0, t);
  out._tc = { ...(loc._tc || {}) };
  out.config = out.config || {};
  const lc = loc.config || {}, rc = rem.config || {};
  for (const k of new Set([...Object.keys(lc), ...Object.keys(rc)])) {
    if (CFG_LOCAL.includes(k) || !(k in rc)) continue;
    const tl = (loc._tc || {})[k] || 0, tr = (rem._tc || {})[k] || 0;
    if (!(k in lc) || tr >= tl) { out.config[k] = clone(rc[k]); if (tr) out._tc[k] = tr; }
  }
  for (const [p, col] of Object.entries(COLS)) {
    const ls = loc[col] || [], rs = rem[col] || [];
    const rm = new Map(rs.filter(x => x && x.id != null).map(x => [String(x.id), x]));
    const res = [], vistos = new Set();
    const apagado = (id, t) => { const td = out._del[p + ':' + id]; return td && td >= (t || 0); };
    for (const it of ls) {
      if (!it || it.id == null) { res.push(it); continue; }
      const id = String(it.id); vistos.add(id);
      const r = rm.get(id);
      let esc = it;
      if (r) { const tl = it._t || 0, tr = r._t || 0; esc = tr > tl ? r : tl > tr ? it : p === 'd' ? unirDivida(r, it) : r; }
      if (!apagado(id, esc._t)) res.push(clone(esc));
    }
    for (const r of rs) {
      if (!r || r.id == null || vistos.has(String(r.id))) continue;
      if (!apagado(String(r.id), r._t)) res.push(clone(r));
    }
    out[col] = res;
  }
  return out;
}
function assinatura(s) {
  const a = [];
  for (const [p, col] of Object.entries(COLS)) for (const it of s[col] || []) if (it && it.id != null) a.push(p + ':' + it.id + '=' + est(it));
  for (const [k, v] of Object.entries(s.config || {})) if (!CFG_LOCAL.includes(k)) a.push('cfg:' + k + '=' + est(v) + '@' + ((s._tc || {})[k] || 0));
  a.sort();
  return a.join('\n') + '|' + est(s._del || {});
}

/* ---------- criptografia ---------- */
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const de64 = s => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));
async function chaveSync(senha, salt, iter) {
  if (chaveCache && chaveCache.senha === senha && chaveCache.salt === salt && chaveCache.iter === iter) return chaveCache.key;
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: de64(salt), iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  chaveCache = { senha, salt, iter, key };
  return key;
}
async function cifrar(dados, senha, salt) {
  salt = salt || b64(crypto.getRandomValues(new Uint8Array(16)));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await chaveSync(senha, salt, SYNC_ITER);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(dados))));
  return { v: 1, app: 'financas-familia', iter: SYNC_ITER, salt, iv: b64(iv), dados: b64(ct), em: new Date().toISOString() };
}
async function decifrar(env, senha) {
  const key = await chaveSync(senha, env.salt, env.iter);
  try {
    const txt = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: de64(env.iv) }, key, de64(env.dados)));
    return JSON.parse(txt);
  } catch (e) { const er = new Error('senha'); er.tipo = 'senha'; throw er; }
}

/* ---------- GitHub (gist secreto) ---------- */
async function gh(caminho, opts = {}) {
  let r;
  try {
    r = await fetch('https://api.github.com' + caminho, {
      ...opts, cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + syncCfg.token, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) }
    });
  } catch (e) { const er = new Error('rede'); er.tipo = 'rede'; throw er; }
  if (r.status === 401) { const er = new Error('token'); er.tipo = 'token'; throw er; }
  if (r.status === 403 || r.status === 422) { const er = new Error('permissao'); er.tipo = r.headers.get('x-ratelimit-remaining') === '0' ? 'limite' : 'permissao'; throw er; }
  if (r.status === 404) { const er = new Error('404'); er.tipo = '404'; throw er; }
  if (!r.ok) { const er = new Error('http ' + r.status); er.tipo = 'rede'; throw er; }
  return r.status === 204 ? null : r.json();
}
// Todos os cofres do app nesta conta, do mais antigo para o mais novo.
// (Se por acaso dois aparelhos criaram cofres separados, eles são juntados no mais antigo.)
async function listarGists() {
  const out = [];
  for (let pag = 1; pag <= 5; pag++) {
    const lista = await gh(`/gists?per_page=100&page=${pag}`);
    lista.filter(x => x.files && x.files[SYNC_ARQ]).forEach(x => out.push({ id: x.id, criado: x.created_at || '' }));
    if (lista.length < 100) break;
  }
  return out.sort((x, y) => x.criado.localeCompare(y.criado) || x.id.localeCompare(y.id));
}
async function lerGist(id) {
  const g = await gh('/gists/' + id);
  const f = g.files && g.files[SYNC_ARQ];
  if (!f) return null;
  let txt = f.content;
  if (f.truncated) txt = await (await fetch(f.raw_url, { cache: 'no-store' })).text();
  return JSON.parse(txt);
}
async function escreverGist(env) {
  const files = { [SYNC_ARQ]: { content: JSON.stringify(env) } };
  if (syncCfg.gistId) {
    try { await gh('/gists/' + syncCfg.gistId, { method: 'PATCH', body: JSON.stringify({ files }) }); return; }
    catch (e) { if (e.tipo !== '404') throw e; syncCfg.gistId = null; }
  }
  const g = await gh('/gists', { method: 'POST', body: JSON.stringify({ description: SYNC_DESC, public: false, files }) });
  syncCfg.gistId = g.id; salvarSyncCfg();
}

/* ---------- ciclo de sincronização ---------- */
const MSG_ERRO = {
  token: 'A chave do GitHub não vale mais (venceu ou foi apagada). Crie outra e ligue de novo.',
  permissao: 'A chave do GitHub não tem permissão de "gist". Crie a chave pelo botão desta tela.',
  limite: 'O GitHub pediu para esperar um pouco. Tento de novo sozinho.',
  senha: 'A senha não confere com a dos outros aparelhos.',
  rede: 'Sem internet agora. Assim que voltar, sincronizo sozinho.'
};
let syncFila = false;
async function sincronizar(manual) {
  if (!syncLigado()) return false;
  if (syncEstado.rodando) { syncFila = true; return false; }
  syncEstado.rodando = true; syncEstado.erro = null; atualizarSyncUI();
  let ok = false;
  try {
    const lista = await listarGists();
    syncCfg.gistId = lista.length ? lista[0].id : null; salvarSyncCfg();
    let env = null, remoto = null, base = null;
    const extras = [];
    if (syncCfg.gistId) {
      env = await lerGist(syncCfg.gistId);
      if (env) remoto = base = await decifrar(env, syncCfg.senha);
      for (const g of lista.slice(1)) {
        try {
          const e2 = await lerGist(g.id); if (!e2) continue;
          const r2 = await decifrar(e2, syncCfg.senha);
          remoto = remoto ? mesclar(remoto, r2) : r2; extras.push(g.id);
        } catch (e) { if (e.tipo !== 'senha' && e.tipo !== '404') throw e; }
      }
    }
    syncEstado.cofres = lista.length;
    if (!syncCfg.login) { try { const u = await gh('/user'); syncCfg.login = u && u.login; salvarSyncCfg(); } catch (e) { } }
    // junta com o estado ATUAL (sem await entre juntar e aplicar)
    const junto = remoto ? mesclar(S, remoto) : S;
    if (remoto && assinatura(junto) !== assinatura(S)) {
      S = migrar(junto); salvar();
      const ocupado = !$('#sheet').hidden || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
      if (!ocupado) render();
    }
    if (!base || extras.length || assinatura(S) !== assinatura(base)) await escreverGist(await cifrar(S, syncCfg.senha, env && env.salt));
    for (const id of extras) { try { await gh('/gists/' + id, { method: 'DELETE' }); } catch (e) { } }
    syncEstado.ultimo = new Date().toISOString(); syncCfg.ultimo = syncEstado.ultimo; salvarSyncCfg();
    ok = true;
    if (manual) toast('Sincronizado ✓');
  } catch (e) {
    console.warn('sync', e);
    syncEstado.erro = e.tipo || 'rede';
    if (manual) toast(MSG_ERRO[syncEstado.erro] || 'Não consegui sincronizar agora.');
  }
  syncEstado.rodando = false; atualizarSyncUI();
  if (syncFila) { syncFila = false; setTimeout(() => sincronizar(), 300); }
  return ok;
}

/* ---------- tela ---------- */
const horaBR = iso => { const d = new Date(iso); const hj = new Date().toDateString() === d.toDateString(); return (hj ? 'hoje' : dataBR(iso.slice(0, 10))) + ' às ' + d.toTimeString().slice(0, 5); };
function syncResumo() {
  if (!syncLigado()) return 'Ver os mesmos dados no celular e no computador';
  if (syncEstado.rodando) return 'Sincronizando...';
  if (syncEstado.erro && syncEstado.erro !== 'rede') return 'Precisa de atenção';
  return syncEstado.ultimo ? 'Sincronizado ' + horaBR(syncEstado.ultimo) : 'Ligado';
}
function atualizarSyncUI() {
  const pe = document.querySelector('.side-foot');
  if (pe) pe.textContent = syncLigado() ? syncResumo() : 'Dados salvos só neste aparelho';
  if (rota() === 'sincronizar' && !syncEstado.configurando && $('#sheet').hidden && !(document.activeElement && document.activeElement.tagName === 'INPUT')) render();
}
function telaSync() {
  const LINK = 'https://github.com/settings/tokens/new?scopes=gist&description=' + encodeURIComponent('Finanças da Família');
  if (syncLigado()) {
    const e = syncEstado.erro;
    return {
      titulo: 'Sincronizar',
      html: `
      <section class="card sync-ok ${e && e !== 'rede' ? 'erro' : ''}">
        <div class="sync-st">${ico('sync')}<div><b>${e && e !== 'rede' ? 'Precisa de atenção' : 'Sincronização ligada'}</b><span class="small muted">${syncResumo()}</span></div></div>
        ${e ? `<p class="small ${e === 'rede' ? 'muted' : 'neg'}" style="margin:10px 0 0">${MSG_ERRO[e] || ''}</p>` : ''}
        <button class="btn big primary full" data-a="sync-agora" style="margin-top:14px" ${syncEstado.rodando ? 'disabled' : ''}>${ico('sync')} ${syncEstado.rodando ? 'Sincronizando...' : 'Sincronizar agora'}</button>
      </section>
      <section class="card">
        <h2>Como funciona</h2>
        <ul class="explica-l">
          <li>Sempre que você lança ou muda algo, o app manda a mudança em poucos segundos.</li>
          <li>Quando você abre o app (ou volta para ele), ele busca o que mudou nos outros aparelhos.</li>
          <li>Funciona sem internet também: as mudanças vão quando a internet voltar.</li>
          <li>Os dados vão <b>trancados com a sua senha</b> para um arquivo secreto no seu GitHub. Sem a senha ninguém consegue ler.</li>
        </ul>
      </section>
      <section class="card">
        <h2>Ligar em outro aparelho</h2>
        <p style="margin-top:0">No outro aparelho, abra <b>Mais › Sincronizar</b> e cole a mesma chave e a mesma senha.</p>
        <button class="btn full" data-a="sync-copiar">${ico('chave')} Copiar a chave</button>
        <p class="small muted" style="margin:8px 0 0">Mande a chave para você mesmo (WhatsApp, e-mail) e apague a mensagem depois de usar.</p>
      </section>
      <section class="card">
        <h2>Detalhes</h2>
        <div class="kv"><span class="muted">Cofre</span><b>${syncCfg.gistId ? syncCfg.gistId.slice(0, 6).toUpperCase() : 'ainda não criado'}</b></div>
        <div class="kv"><span class="muted">Lançamentos neste aparelho</span><b>${S.lancamentos.length}</b></div>
        <div class="kv"><span class="muted">Última sincronização</span><b>${syncEstado.ultimo ? horaBR(syncEstado.ultimo) : 'nunca'}</b></div>
        <div class="kv"><span class="muted">Conta do GitHub</span><b>${syncCfg.login ? esc(syncCfg.login) : '...'}</b></div>
        <div class="kv"><span class="muted">Versão do app</span><b>${VERSAO_APP}</b></div>
        <p class="small muted" style="margin:8px 0 0">A conta e o código do cofre têm que ser iguais nos dois aparelhos.</p>
      </section>
      <section class="card">
        <h2>Este aparelho está certo?</h2>
        <p style="margin-top:0">Se este aparelho tem os dados certos e o outro está diferente, toque abaixo. Tudo daqui passa a valer nos outros aparelhos (os lançamentos que só existem lá continuam).</p>
        <button class="btn full" data-a="sync-mandar">${ico('sync')} Mandar os dados daqui para os outros</button>
      </section>
      <button class="btn full" data-a="sync-desligar" style="color:var(--danger)">Desligar neste aparelho</button>`
    };
  }
  return {
    titulo: 'Sincronizar',
    html: `
    <section class="card">
      <h2>Mesmos dados no celular e no computador</h2>
      <p style="margin-top:0">Ligue aqui <b>e no outro aparelho</b>, com a mesma chave e a mesma senha. Depois disso tudo o que você lançar num aparece no outro.</p>
      <p class="small muted" style="margin:0"><b>Comece pelo aparelho que tem os lançamentos mais recentes.</b></p>
    </section>
    <section class="card">
      <h2>1. Criar a chave no GitHub</h2>
      <p style="margin-top:0">Só precisa fazer uma vez. A mesma chave serve para todos os aparelhos.</p>
      <a class="btn big primary full" href="${LINK}" target="_blank" rel="noopener">${ico('chave')} Criar a chave no GitHub</a>
      <ol class="passos">
        <li>Entre na sua conta do GitHub, se pedir.</li>
        <li>Em <b>Expiration</b>, escolha <b>No expiration</b>.</li>
        <li>Deixe marcado só o <b>gist</b> (já vem marcado).</li>
        <li>Role até o fim e toque em <b>Generate token</b>.</li>
        <li>Copie o código que aparece (começa com <b>ghp_</b>). Ele só aparece uma vez.</li>
      </ol>
    </section>
    <form class="card" id="form-sync" autocomplete="off">
      <h2>2. Ligar neste aparelho</h2>
      <label class="fld" style="margin-bottom:12px">Chave do GitHub<input class="in" id="sync-token" type="text" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="ghp_..." required></label>
      <label class="fld" style="margin-bottom:8px">Senha da sincronização<input class="in" id="sync-senha" type="password" inputmode="text" required minlength="6"></label>
      <p class="small muted" style="margin:0 0 12px">Use a <b>mesma senha em todos os aparelhos</b>. Pode ser a mesma senha do plano.</p>
      <p id="sync-erro" class="small neg" hidden></p>
      <button class="btn big primary full" type="submit">${ico('sync')} Ligar sincronização</button>
    </form>`
  };
}

document.addEventListener('submit', async e => {
  if (e.target.id !== 'form-sync') return;
  e.preventDefault();
  const token = $('#sync-token').value.trim().replace(/\s+/g, ''), senha = $('#sync-senha').value.trim();
  const btn = e.target.querySelector('button[type=submit]'), erro = $('#sync-erro');
  erro.hidden = true;
  if (!/^(ghp_|github_pat_|gho_)[A-Za-z0-9_]{20,}$/.test(token)) { erro.textContent = 'Essa chave não parece certa. Ela começa com ghp_ e é bem comprida.'; erro.hidden = false; return; }
  btn.disabled = true; btn.textContent = 'Ligando...';
  syncCfg = { token, senha, gistId: null, ultimo: null };
  syncEstado.configurando = true;
  const ok = await sincronizar();
  syncEstado.configurando = false;
  if (!ok) {
    erro.textContent = MSG_ERRO[syncEstado.erro] || 'Não consegui ligar agora. Tente de novo.'; erro.hidden = false;
    syncCfg = null; syncEstado.erro = null;
    btn.disabled = false; btn.textContent = 'Ligar sincronização';
    return;
  }
  salvarSyncCfg(); render(); toast('Sincronização ligada ✓');
});

Object.assign(TELAS, { sincronizar: telaSync });
PAI.sincronizar = 'mais';
Object.assign(ACOES, {
  'sync-agora': () => sincronizar(true),
  'sync-mandar': () => {
    if (!confirm('Os dados deste aparelho vão valer nos outros aparelhos. Continuar?')) return;
    const t = Date.now();
    for (const col of Object.values(COLS)) for (const it of S[col] || []) if (it && it.id != null) it._t = t;
    S._tc = S._tc || {};
    for (const k of Object.keys(S.config || {})) if (!CFG_LOCAL.includes(k)) S._tc[k] = t;
    S._del = {};
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { }
    snap = mapa(S); snapRef = S;
    sincronizar(true);
  },
  'sync-copiar': async () => {
    try { await navigator.clipboard.writeText(syncCfg.token); toast('Chave copiada ✓'); }
    catch (e) { prompt('Copie a chave:', syncCfg.token); }
  },
  'sync-desligar': () => {
    if (!confirm('Desligar a sincronização neste aparelho? Os dados continuam aqui, só param de ir e vir.')) return;
    syncCfg = null; salvarSyncCfg(); syncEstado.erro = null; syncEstado.ultimo = null; render(); atualizarSyncUI(); toast('Sincronização desligada');
  }
});

/* gatilhos: ao abrir, ao voltar para o app, ao voltar a internet e a cada minuto */
snapRef = S; snap = mapa(S);
atualizarSyncUI();
if (syncLigado()) setTimeout(() => sincronizar(), 800);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizar(); });
window.addEventListener('online', () => sincronizar());
setInterval(() => { if (document.visibilityState === 'visible') sincronizar(); }, 60000);
if (rota() === 'sincronizar') render();
