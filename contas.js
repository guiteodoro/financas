/* =====================================================================
   Contas: fixas (todo mês) e parceladas (N parcelas, com início e fim).
   - Conta fixa = categoria marcada como "fixa" (valor = limite, dia de vencimento).
   - Parcelada = S.parcelas[{ id, nome, icone, valor, total, inicio (AAAA-MM), dia, jaPagas, cat, obs }].
     O pagamento de cada parcela vira um gasto { ref: { parcela, mes, n } }.
   ===================================================================== */
const parPorId = id => (S.parcelas || []).find(p => p.id === id);
const lancParcela = (p, m) => L().find(l => l.tipo === 'gasto' && l.ref && l.ref.parcela === p.id && l.ref.mes === m);

function parInfo(p) {
  const N = Number(p.total) || 0, v = Number(p.valor) || 0, ja = Math.min(N, Number(p.jaPagas) || 0);
  const lancs = L().filter(l => l.tipo === 'gasto' && l.ref && l.ref.parcela === p.id);
  const pagas = Math.min(N, ja + lancs.length);
  const pago = r2(ja * v + soma(lancs, l => l.valor));
  const falta = Math.max(0, N - pagas);
  const fim = p.inicio ? addMes(p.inicio, N - 1) : null;
  const atual = mesDe(hoje());
  const k = p.inicio ? difMeses(p.inicio, atual) + 1 : 0; // nº da parcela deste mês
  return { N, v, pagas, pago, falta, faltaValor: r2(falta * v), total: r2(N * v), fim, k, p: N ? pagas / N : 0, acabou: falta === 0 };
}
// parcelas que vencem no mês m (as já pagas antes de cadastrar não entram)
function parcelasDoMes(m) {
  return (S.parcelas || []).map(p => {
    if (!p.inicio) return null;
    const k = difMeses(p.inicio, m) + 1;
    if (k < 1 || k > Number(p.total) || k <= (Number(p.jaPagas) || 0)) return null;
    return { p, k, data: dataNoMes(m, p.dia || 1), lanc: lancParcela(p, m) };
  }).filter(Boolean).sort((a, b) => a.data.localeCompare(b.data));
}
const parcelasValorMes = m => soma(parcelasDoMes(m), x => Number(x.p.valor) || 0);
const parcelasPendMes = m => soma(parcelasDoMes(m).filter(x => !x.lanc), x => Number(x.p.valor) || 0);

/* ---------- tela ---------- */
function cardParcela(p) {
  const i = parInfo(p), m = mesDe(hoje());
  const desteMes = parcelasDoMes(m).find(x => x.p.id === p.id);
  let acao = '';
  if (desteMes) acao = desteMes.lanc
    ? `<p class="cof-mes pos">✓ Parcela ${desteMes.k}/${i.N} paga em ${dataBR(desteMes.lanc.data)} · <button class="link inline" data-a="conta-desfazer" data-id="${desteMes.lanc.id}">desfazer</button></p>`
    : `<div class="acoes2" style="margin-top:12px"><button class="btn primary" data-a="par-paguei" data-id="${p.id}">${ico('check')} Paguei ${desteMes.k}/${i.N}<br>${R(p.valor)}</button><button class="btn card-btn" data-a="par-outro" data-id="${p.id}">Outro valor</button></div>`;
  else if (!i.acabou && i.k < 1) acao = `<p class="cof-mes muted">Começa em ${nomeMesLongo(p.inicio)}</p>`;
  return `<section class="card cof parc ${i.acabou ? 'feita' : ''}">
    <div class="cof-top">${tile(esc(p.icone || '🧾'), 'par' + p.id)}
      <div class="cof-tx"><b>${esc(p.nome)}</b>${i.acabou ? '<span class="tag green">quitada</span>' : `<span class="tag">${i.pagas}/${i.N} pagas</span>`}<span class="small muted">${i.N}x de ${R(p.valor)} · vence dia ${p.dia || 1}</span></div>
      <button class="link" data-a="par-editar" data-id="${p.id}">Editar</button></div>
    <div class="bar" style="margin-top:12px"><i style="width:${(i.p * 100).toFixed(1)}%"></i></div>
    <div class="par-grid">
      <div><span class="small muted">Começou</span><b>${p.inicio ? nomeMesLongo(p.inicio) : '—'}</b></div>
      <div><span class="small muted">Termina</span><b>${i.fim ? nomeMesLongo(i.fim) : '—'}</b></div>
      <div><span class="small muted">Já pago</span><b class="num pos">${R(i.pago)}</b><small class="muted">${i.pagas} ${i.pagas === 1 ? 'parcela' : 'parcelas'}</small></div>
      <div><span class="small muted">Falta</span><b class="num">${R(i.faltaValor)}</b><small class="muted">${i.falta} ${i.falta === 1 ? 'parcela' : 'parcelas'}</small></div>
    </div>
    <p class="small muted" style="margin:6px 0 0">Total da compra: ${R(i.total)}${p.obs ? ' · ' + esc(p.obs) : ''}</p>
    ${acao}
  </section>`;
}

function telaContas() {
  const m = mesDe(hoje());
  const fixas = S.categorias.filter(c => c.fixa);
  const ps = S.parcelas || [];
  const ativas = ps.filter(p => !parInfo(p).acabou), feitas = ps.filter(p => parInfo(p).acabou);
  const totFixas = soma(fixas, c => c.limite), totPar = parcelasValorMes(m);
  const faltaTudo = soma(ativas, p => parInfo(p).faltaValor);
  return {
    titulo: 'Contas',
    html: `
    <section class="card">
      <div class="kv"><span>Contas fixas por mês</span><b class="num">${R(totFixas)}</b></div>
      <div class="kv"><span>Parcelas deste mês</span><b class="num">${R(totPar)}</b></div>
      <div class="kv total"><span><b>Total do mês</b></span><b class="num big2">${R(totFixas + totPar)}</b></div>
      ${ativas.length ? `<p class="small muted" style="margin:8px 0 0">Falta pagar de todas as parceladas: <b>${R(faltaTudo)}</b></p>` : ''}
    </section>

    <h2 class="sec-t">Contas fixas</h2>
    <section class="card">
      ${fixas.length ? `<ul class="lista">${fixas.map(c => `<li><button class="row" data-a="fixa-editar" data-id="${esc(c.id)}">${tile(esc(c.icone), c.id)}
        <span class="tx"><b>${esc(c.nome)}</b><span>${c.dia ? `todo dia ${c.dia}` : 'sem dia definido'}${c.obs ? ' · ' + esc(c.obs) : ''}</span></span>
        <span class="vl">${R(c.limite)}</span></button></li>`).join('')}</ul>` : '<p class="vazio">Nenhuma conta fixa ainda.</p>'}
      <button class="btn full" data-a="fixa-nova" style="margin-top:10px">+ Nova conta fixa</button>
      <p class="small muted" style="margin:8px 0 0">Contas fixas são as que vêm todo mês (luz, água, internet, aluguel...). Elas aparecem no Início com o botão <b>Paguei</b>.</p>
    </section>

    <h2 class="sec-t">Contas parceladas</h2>
    ${ativas.map(cardParcela).join('') || '<section class="card"><p class="vazio">Nenhuma conta parcelada. Cadastre compras no cartão, carnês e financiamentos para ver quanto já pagou e quanto falta.</p></section>'}
    <button class="btn big primary full" data-a="par-nova">+ Nova conta parcelada</button>
    ${feitas.length ? `<h2 class="sec-t">Parceladas quitadas</h2>${feitas.map(cardParcela).join('')}` : ''}`
  };
}

/* ---------- formulários ---------- */
function abrirFormFixa(id) {
  const c = id ? catPorId(id) : { nome: '', icone: '📄', limite: 0, dia: null, obs: '' };
  if (!c) return;
  abrirSheet(`
    <div class="sheet-head"><h2>${id ? 'Editar conta fixa' : 'Nova conta fixa'}</h2><button class="x" data-a="fechar" aria-label="Fechar">✕</button></div>
    <form id="form-fixa" class="stack" autocomplete="off" data-id="${id || ''}">
      <div class="fgrid cof-nome"><label class="fld">Ícone<input class="in" id="fx-icone" value="${esc(c.icone || '📄')}" maxlength="4"></label>
      <label class="fld">Nome da conta<input class="in" id="fx-nome" value="${esc(c.nome)}" placeholder="Ex.: Aluguel, Internet" required></label></div>
      <div class="fgrid">
        <label class="fld">Valor por mês (R$)<input class="in" id="fx-valor" inputmode="decimal" value="${c.limite ? numBR(c.limite) : ''}" placeholder="0,00"></label>
        <label class="fld">Dia de vencimento<input class="in" id="fx-dia" type="number" inputmode="numeric" min="1" max="31" value="${c.dia || ''}"></label>
      </div>
      <label class="fld">Observação<input class="in" id="fx-obs" value="${esc(c.obs || '')}" placeholder="Opcional"></label>
      <p id="fx-erro" class="small neg" hidden></p>
      <button class="btn big primary full" type="submit">${id ? 'Salvar' : 'Adicionar conta fixa'}</button>
      ${id ? `<button class="btn full" type="button" data-a="fixa-tirar" data-id="${esc(id)}">Não é mais fixa</button>` : ''}
    </form>`);
}
function abrirFormParcela(id) {
  const atual = mesDe(hoje());
  const p = id ? parPorId(id) : { nome: '', icone: '🧾', valor: 0, total: '', inicio: atual, dia: '', jaPagas: 0, cat: 'outros', obs: '' };
  if (!p) return;
  abrirSheet(`
    <div class="sheet-head"><h2>${id ? 'Editar parcelada' : 'Nova conta parcelada'}</h2><button class="x" data-a="fechar" aria-label="Fechar">✕</button></div>
    <form id="form-par" class="stack" autocomplete="off" data-id="${id || ''}">
      <div class="fgrid cof-nome"><label class="fld">Ícone<input class="in" id="pr-icone" value="${esc(p.icone || '🧾')}" maxlength="4"></label>
      <label class="fld">O que é<input class="in" id="pr-nome" value="${esc(p.nome)}" placeholder="Ex.: Geladeira, Celular" required></label></div>
      <div class="fgrid">
        <label class="fld">Valor da parcela (R$)<input class="in" id="pr-valor" inputmode="decimal" value="${p.valor ? numBR(p.valor) : ''}" placeholder="0,00"></label>
        <label class="fld">Nº de parcelas<input class="in" id="pr-total" type="number" inputmode="numeric" min="1" max="360" value="${p.total || ''}" placeholder="Ex.: 10"></label>
      </div>
      <div class="fgrid">
        <label class="fld">1ª parcela em<input class="in" id="pr-inicio" type="month" value="${esc(p.inicio || atual)}"></label>
        <label class="fld">Dia de vencimento<input class="in" id="pr-dia" type="number" inputmode="numeric" min="1" max="31" value="${p.dia || ''}"></label>
      </div>
      <label class="fld">Parcelas já pagas antes de cadastrar<input class="in" id="pr-ja" type="number" inputmode="numeric" min="0" value="${Number(p.jaPagas) || 0}"></label>
      <p class="small muted" style="margin:-4px 0 0" id="pr-dica">Se a compra começou antes, coloque quantas parcelas você já pagou. O app sugere pelo mês da 1ª parcela.</p>
      <label class="fld">Categoria do gasto<select class="in" id="pr-cat">${S.categorias.map(c => `<option value="${esc(c.id)}" ${c.id === (p.cat || 'outros') ? 'selected' : ''}>${esc(c.icone)} ${esc(c.nome)}</option>`).join('')}</select></label>
      <label class="fld">Observação<input class="in" id="pr-obs" value="${esc(p.obs || '')}" placeholder="Opcional (ex.: cartão Nubank)"></label>
      <p class="small" id="pr-resumo" style="margin:0"></p>
      <p id="pr-erro" class="small neg" hidden></p>
      <button class="btn big primary full" type="submit">${id ? 'Salvar' : 'Adicionar parcelada'}</button>
      ${id ? `<button class="btn full" type="button" style="color:var(--danger)" data-a="par-excluir" data-id="${p.id}">Excluir (os pagamentos já lançados continuam)</button>` : ''}
    </form>`);
  resumoFormParcela(!id);
}
function resumoFormParcela(sugerir) {
  const f = $('#form-par'); if (!f) return;
  const v = parseBR($('#pr-valor').value) || 0, N = Number($('#pr-total').value) || 0, ini = $('#pr-inicio').value;
  if (sugerir && ini && N) $('#pr-ja').value = Math.max(0, Math.min(N, difMeses(ini, mesDe(hoje()))));
  const ja = Math.min(N, Number($('#pr-ja').value) || 0);
  $('#pr-resumo').innerHTML = v && N && ini ? `Total <b>${R(v * N)}</b> · termina em <b>${nomeMesLongo(addMes(ini, N - 1))}</b> · falta <b>${R(v * (N - ja))}</b> (${N - ja} de ${N})` : '';
}
document.addEventListener('input', e => {
  if (!e.target.closest || !e.target.closest('#form-par')) return;
  resumoFormParcela(['pr-total', 'pr-inicio'].includes(e.target.id) && !$('#form-par').dataset.id);
});

document.addEventListener('submit', e => {
  if (e.target.id === 'form-fixa') {
    e.preventDefault();
    const id = e.target.dataset.id, nome = $('#fx-nome').value.trim(), valor = parseBR($('#fx-valor').value) || 0;
    const dia = Number($('#fx-dia').value) || null, erro = $('#fx-erro');
    if (!nome) { erro.textContent = 'Dê um nome para a conta.'; erro.hidden = false; return; }
    if (!(valor > 0)) { erro.textContent = 'Informe o valor por mês.'; erro.hidden = false; return; }
    if (dia && (dia < 1 || dia > 31)) { erro.textContent = 'O dia precisa ser de 1 a 31.'; erro.hidden = false; return; }
    const dados = { nome, icone: $('#fx-icone').value.trim() || '📄', limite: r2(valor), dia, obs: $('#fx-obs').value.trim(), fixa: true };
    if (id) Object.assign(catPorId(id), dados);
    else S.categorias.push({ id: uid(), acumula: false, ...dados });
    salvar(); fecharSheet(); render(); toast(id ? 'Conta salva ✓' : `${nome} adicionada às contas fixas ✓`);
  }
  if (e.target.id === 'form-par') {
    e.preventDefault();
    const id = e.target.dataset.id, erro = $('#pr-erro');
    const falha = t => { erro.textContent = t; erro.hidden = false; };
    const nome = $('#pr-nome').value.trim(), valor = parseBR($('#pr-valor').value) || 0, total = Number($('#pr-total').value) || 0;
    const inicio = $('#pr-inicio').value, dia = Number($('#pr-dia').value) || 1, jaPagas = Number($('#pr-ja').value) || 0;
    if (!nome) return falha('Diga o que é a compra ou conta.');
    if (!(valor > 0)) return falha('Informe o valor da parcela.');
    if (!(total >= 1)) return falha('Informe o número de parcelas.');
    if (!inicio) return falha('Informe o mês da 1ª parcela.');
    if (jaPagas < 0 || jaPagas > total) return falha('As parcelas já pagas não podem passar do total.');
    const dados = { nome, icone: $('#pr-icone').value.trim() || '🧾', valor: r2(valor), total, inicio, dia, jaPagas, cat: $('#pr-cat').value || 'outros', obs: $('#pr-obs').value.trim() };
    S.parcelas = S.parcelas || [];
    if (id) Object.assign(parPorId(id), dados);
    else S.parcelas.push({ id: uid(), ...dados });
    salvar(); fecharSheet(); render(); toast(id ? 'Parcelada salva ✓' : `${nome} adicionada ✓`);
  }
});

function pagarParcela(p, valor, data) {
  const m = mesDe(hoje()), x = parcelasDoMes(m).find(y => y.p.id === p.id);
  if (!x) { toast('Não tem parcela desta conta neste mês'); return null; }
  return addLanc({ tipo: 'gasto', valor, data: data || hoje(), cat: p.cat || 'outros', obs: `${p.nome} (${x.k}/${p.total})`, ref: { parcela: p.id, mes: m, n: x.k } });
}

Object.assign(TELAS, { contas: telaContas });
PAI.contas = 'mais';
Object.assign(ACOES, {
  'fixa-nova': () => abrirFormFixa(),
  'fixa-editar': el => abrirFormFixa(el.dataset.id),
  'fixa-tirar': el => { const c = catPorId(el.dataset.id); if (!c) return; c.fixa = false; salvar(); fecharSheet(); render(); toast(`${c.nome} não é mais conta fixa (continua como categoria)`); },
  'par-nova': () => abrirFormParcela(),
  'par-editar': el => abrirFormParcela(el.dataset.id),
  'par-excluir': el => { const p = parPorId(el.dataset.id); if (!p || !confirm(`Excluir "${p.nome}"? Os pagamentos já lançados continuam no histórico.`)) return; S.parcelas = S.parcelas.filter(x => x.id !== p.id); salvar(); fecharSheet(); render(); toast('Parcelada excluída'); },
  'par-paguei': el => { const p = parPorId(el.dataset.id); const l = p && pagarParcela(p, Number(p.valor)); if (l) desfazivel(`${p.nome}: parcela ${l.ref.n}/${p.total} paga`, l.id); },
  'par-outro': el => { const p = parPorId(el.dataset.id); if (p) abrirKeypad({ modo: 'parc', parcela: p.id, titulo: `Parcela de ${p.nome}`, cent: Math.round(Number(p.valor) * 100) }); }
});
if (rota() === 'contas') render();
