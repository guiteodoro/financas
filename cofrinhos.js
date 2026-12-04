/* =====================================================================
   Cofrinhos: dinheiro guardado separado, com o nome que quiser.
   - Livres: só guardam (meta opcional).
   - Obrigatórios: têm meta e data limite; o app calcula quanto guardar por mês.
   Os depósitos são lançamentos { tipo: 'reserva', pote: 'cof', cofre: id }:
   saem do caixa, mas não contam na reserva de emergência.
   ===================================================================== */
const ehCof = l => l.tipo === 'reserva' && l.pote === 'cof';
const cofPorId = id => (S.cofrinhos || []).find(c => c.id === id);
const difMeses = (a, b) => { const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number); return (y2 * 12 + m2) - (y1 * 12 + m1); };

function cofInfo(c) {
  const movs = L().filter(l => ehCof(l) && l.cofre === c.id);
  const saldo = soma(movs, l => l.valor);
  const atual = mesDe(hoje());
  const meta = Number(c.meta) || 0;
  const guardadoMes = soma(movs.filter(l => noMes(l, atual) && l.valor > 0), l => l.valor);
  const prazoM = c.prazo ? mesDe(c.prazo) : null;
  const vencido = !!(c.prazo && hoje() > c.prazo);
  const meses = prazoM && !vencido ? Math.max(1, difMeses(atual, prazoM) + 1) : null;
  const falta = Math.max(0, r2(meta - saldo));
  // quanto guardar por mês: conta a partir do começo deste mês, para o que já foi guardado agora contar neste mês
  const faltaInicio = Math.max(0, r2(meta - (saldo - guardadoMes)));
  const porMes = meta > 0 && meses ? r2(faltaInicio / meses) : 0;
  return { saldo, meta, falta, prazoM, meses, porMes, guardadoMes, faltaMes: meta > 0 && meses ? Math.max(0, r2(Math.min(falta, porMes - guardadoMes))) : 0, vencido, ok: meta > 0 && falta <= 0, p: meta > 0 ? Math.min(1, saldo / meta) : 0 };
}
const cofTotal = () => soma(L().filter(ehCof), l => l.valor);
// Quanto os cofrinhos obrigatórios pedem no mês m (usado no plano de guardar da reserva)
function cofMensal(m) {
  if (m < mesDe(hoje())) return 0;
  return soma((S.cofrinhos || []).filter(c => c.obrigatorio && !c.pagoEm), c => { const i = cofInfo(c); return i.prazoM && m <= i.prazoM && !i.ok ? i.porMes : 0; });
}
const cofObrigMes = () => soma((S.cofrinhos || []).filter(c => c.obrigatorio && !c.pagoEm), c => cofInfo(c).faltaMes);

function cardCofrinho(c) {
  const i = cofInfo(c);
  let linhaPrazo = '';
  if (c.prazo) linhaPrazo = i.vencido
    ? `<span class="${i.ok ? 'pos' : 'neg'}">Prazo era ${dataBRLonga(c.prazo)}${i.ok ? '' : ` · faltaram ${R(i.falta)}`}</span>`
    : `até ${dataBRLonga(c.prazo)} · ${i.meses === 1 ? 'último mês' : `${i.meses} meses`}`;
  const desp = c.tipo === 'despesa';
  if (desp) linhaPrazo = c.pagoEm ? `<span class="pos">Pago em ${dataBRLonga(c.pagoEm)} ✓</span>` : i.vencido ? `<span class="neg">Era para pagar em ${dataBRLonga(c.prazo)}</span>` : `pagar em ${dataBRLonga(c.prazo)} · ${i.meses === 1 ? 'este mês' : `${i.meses} meses`}`;
  let mes = '';
  if (desp && c.pagoEm) mes = '';
  else if (i.meta > 0 && c.prazo && !i.vencido) mes = i.ok
    ? '<p class="cof-mes pos">✓ Meta completa</p>'
    : `<p class="cof-mes">Guardar <b>${R(i.porMes)}</b> por mês · este mês: ${i.faltaMes > 0 ? `falta <b>${R(i.faltaMes)}</b>` : '<b class="pos">em dia ✓</b>'}</p>`;
  return `<section class="card cof ${c.obrigatorio ? 'obrig' : ''}">
    <div class="cof-top">${tile(esc(c.icone || '🐷'), 'cof' + c.id)}
      <div class="cof-tx"><b>${esc(c.nome)}</b>${desp ? '<span class="tag red">despesa</span>' : c.obrigatorio ? '<span class="tag warn">obrigatório</span>' : ''}<span class="small muted">${linhaPrazo || (c.obs ? esc(c.obs) : 'Guardado')}</span></div>
      <button class="link" data-a="cof-editar" data-id="${c.id}">Editar</button></div>
    ${desp && c.pagoEm ? `<div class="cof-valor"><b class="num pos">${R(i.meta)}</b><span class="muted small"> pago</span></div>` : `<div class="cof-valor"><b class="num">${R(i.saldo)}</b>${i.meta > 0 ? `<span class="muted small"> de ${R(i.meta)}</span>` : ''}</div>`}
    ${i.meta > 0 && !(desp && c.pagoEm) ? `<div class="bar"><i style="width:${(i.p * 100).toFixed(1)}%"></i></div><span class="small muted">${i.ok ? 'Meta completa' : `faltam ${R(i.falta)}`}</span>` : ''}
    ${mes}
    ${desp ? (c.pagoEm
      ? `<div class="acoes2" style="margin-top:12px"><button class="btn card-btn" data-a="cof-desfazer" data-id="${c.id}">Desfazer pagamento</button><button class="btn card-btn" data-a="cof-repetir" data-id="${c.id}">Repetir (próximo ano)</button></div>`
      : `<button class="btn big full pagar" data-a="cof-pagar" data-id="${c.id}" style="margin-top:12px">${ico('check')} Paguei ${esc(c.nome)}: ${R(i.meta)}</button>`) : ''}
    ${desp && c.pagoEm ? '' : `<div class="acoes2" style="margin-top:12px">
      <button class="btn primary" data-a="cof-dep" data-id="${c.id}" data-cent="${Math.round(i.faltaMes * 100)}">${ico('guardar')} Guardar</button>
      <button class="btn card-btn" data-a="cof-ret" data-id="${c.id}">${ico('gasto')} Tirar</button>
    </div>`}
  </section>`;
}

function telaCofrinhos() {
  const cs = S.cofrinhos || [];
  const dp = cs.filter(c => c.tipo === 'despesa'), ob = cs.filter(c => c.tipo !== 'despesa' && c.obrigatorio), lv = cs.filter(c => c.tipo !== 'despesa' && !c.obrigatorio);
  const tot = cofTotal(), mes = cofObrigMes();
  return {
    titulo: 'Cofrinhos',
    html: `
    <section class="card hero-cof">
      <span class="small muted">Total guardado nos cofrinhos</span>
      <b class="num big2">${R(tot)}</b>
      ${ob.length + dp.length ? `<div class="kv" style="margin-top:8px"><span>Despesas e obrigatórios: falta guardar este mês</span><b class="num ${mes > 0 ? '' : 'pos'}">${mes > 0 ? R(mes) : 'em dia ✓'}</b></div>` : ''}
    </section>
    ${dp.length ? `<h2 class="sec-t">Despesas</h2>${dp.map(cardCofrinho).join('')}` : ''}
    ${ob.length ? `<h2 class="sec-t">Obrigatórios</h2>${ob.map(cardCofrinho).join('')}` : ''}
    ${lv.length ? `<h2 class="sec-t">Livres</h2>${lv.map(cardCofrinho).join('')}` : ''}
    ${cs.length ? '' : `<section class="card"><p class="vazio">Nenhum cofrinho ainda. Crie um para separar dinheiro para o que quiser: IPTU, material escolar, viagem, presente...</p></section>`}
    <button class="btn big primary full" data-a="cof-novo">+ Novo cofrinho</button>
    <section class="card">
      <h2>Como funciona</h2>
      <ul class="explica-l">
        <li><b>Despesa:</b> uma conta que vai chegar (ex.: IPTU, matrícula). Coloque o nome, o valor e a data de pagar. Ela aparece sozinha nos próximos vencimentos e, quando pagar, toque em <b>Paguei</b>: o gasto entra nas despesas (em Outros, com o nome da caixinha) e o dinheiro sai do cofrinho.</li>
        <li><b>Livre:</b> é só um lugar para separar dinheiro, com o nome que você quiser. A meta é opcional.</li>
        <li><b>Obrigatório:</b> tem um valor e uma data limite. O app divide o que falta pelos meses até a data e mostra quanto guardar por mês.</li>
        <li>O dinheiro que você guarda num cofrinho sai do saldo em caixa, mas não entra na reserva de emergência.</li>
        <li>O valor mensal dos obrigatórios já é descontado da sobra do mês no plano da reserva.</li>
      </ul>
    </section>`
  };
}

function abrirFormCofrinho(id) {
  const c = id ? cofPorId(id) : { nome: '', icone: '🐷', tipo: 'guardar', obrigatorio: false, meta: 0, prazo: '', obs: '' };
  const desp = c.tipo === 'despesa';
  if (!c) return;
  const saldo = id ? cofInfo(c).saldo : 0;
  abrirSheet(`
    <div class="sheet-head"><h2>${id ? 'Editar cofrinho' : 'Novo cofrinho'}</h2><button class="x" data-a="fechar" aria-label="Fechar">✕</button></div>
    <form id="form-cof" class="stack ${desp ? 'despesa' : ''}" autocomplete="off" data-id="${id || ''}">
      <div class="seg" role="radiogroup" aria-label="Tipo">
        <label><input type="radio" name="cof-tipo" value="guardar" ${desp ? '' : 'checked'}><span>Guardar</span></label>
        <label><input type="radio" name="cof-tipo" value="despesa" ${desp ? 'checked' : ''}><span>Despesa</span></label>
      </div>
      <p class="small muted so-guardar" style="margin:0">Para juntar dinheiro, com ou sem meta.</p>
      <p class="small muted so-despesa" style="margin:0">Uma conta que vai chegar. Ela aparece nos vencimentos e, quando pagar, vira um gasto com este nome.</p>
      <div class="fgrid cof-nome"><label class="fld">Ícone<input class="in" id="cof-icone" value="${esc(c.icone || '🐷')}" maxlength="4"></label>
      <label class="fld"><span class="so-guardar">Nome</span><span class="so-despesa">Nome da despesa</span><input class="in" id="cof-nome" value="${esc(c.nome)}" placeholder="Ex.: IPTU, Natal, Viagem" required></label></div>
      <label class="chk so-guardar"><input type="checkbox" id="cof-obrig" ${c.obrigatorio ? 'checked' : ''}> Obrigatório (tem valor e data para juntar)</label>
      <div class="fgrid">
        <label class="fld"><span class="so-guardar">Valor a juntar (R$)</span><span class="so-despesa">Valor da despesa (R$)</span><input class="in" id="cof-meta" inputmode="decimal" value="${c.meta ? numBR(c.meta) : ''}" placeholder="0,00"></label>
        <label class="fld"><span class="so-guardar">Juntar até</span><span class="so-despesa">Data de pagar</span><input class="in" type="date" id="cof-prazo" value="${esc(c.prazo || '')}"></label>
      </div>
      <p class="small muted so-guardar" style="margin:0" id="cof-dica">No obrigatório, o valor e a data são necessários. No livre, são opcionais.</p>
      <p class="small muted so-despesa" style="margin:0">O app mostra quanto guardar por mês até a data.</p>
      <label class="fld">Observação<input class="in" id="cof-obs" value="${esc(c.obs || '')}" placeholder="Opcional"></label>
      <p id="cof-erro" class="small neg" hidden></p>
      <button class="btn big primary full" type="submit">${id ? 'Salvar' : 'Criar cofrinho'}</button>
      ${id ? `<button class="btn full" type="button" style="color:var(--danger)" data-a="cof-excluir" data-id="${id}">Excluir cofrinho${saldo ? ` (o saldo de ${R(saldo)} volta para o caixa)` : ''}</button>` : ''}
    </form>`);
  if (!id) setTimeout(() => { const n = $('#cof-nome'); if (n) n.focus(); }, 300);
}

document.addEventListener('submit', e => {
  if (e.target.id !== 'form-cof') return;
  e.preventDefault();
  const id = e.target.dataset.id;
  const nome = $('#cof-nome').value.trim(), icone = $('#cof-icone').value.trim() || '🐷';
  const tipo = (e.target.querySelector('input[name=cof-tipo]:checked') || {}).value || 'guardar';
  const obrigatorio = tipo === 'despesa' || $('#cof-obrig').checked, meta = parseBR($('#cof-meta').value) || 0, prazo = $('#cof-prazo').value || null;
  const erro = $('#cof-erro');
  const falha = t => { erro.textContent = t; erro.hidden = false; };
  if (!nome) return falha('Dê um nome para o cofrinho.');
  if (tipo === 'despesa' && !(meta > 0)) return falha('Informe o valor da despesa.');
  if (tipo === 'despesa' && !prazo) return falha('Informe a data de pagar.');
  if (obrigatorio && !(meta > 0)) return falha('No obrigatório, informe o valor a juntar.');
  if (obrigatorio && !prazo) return falha('No obrigatório, informe até quando juntar.');
  if (obrigatorio && prazo < hoje() && !(id && cofPorId(id).pagoEm)) return falha('A data limite já passou. Escolha uma data futura.');
  S.cofrinhos = S.cofrinhos || [];
  const dados = { tipo, nome, icone, obrigatorio, meta: r2(meta), prazo, obs: $('#cof-obs').value.trim() };
  if (id) Object.assign(cofPorId(id), dados);
  else S.cofrinhos.push({ id: uid(), ...dados });
  salvar(); fecharSheet(); render();
  toast(id ? 'Cofrinho salvo ✓' : `Cofrinho "${nome}" criado ✓`);
});

document.addEventListener('change', e => {
  if (e.target.name === 'cof-tipo') e.target.form.classList.toggle('despesa', e.target.value === 'despesa');
});

Object.assign(TELAS, { cofrinhos: telaCofrinhos });
PAI.cofrinhos = 'mais';
Object.assign(ACOES, {
  'cof-novo': () => abrirFormCofrinho(),
  'cof-editar': el => abrirFormCofrinho(el.dataset.id),
  'cof-dep': el => { const c = cofPorId(el.dataset.id); abrirKeypad({ modo: 'cdep', cofre: c.id, titulo: `Guardar em ${c.nome}`, cent: Number(el.dataset.cent) || 0 }); },
  'cof-pagar': el => { const c = cofPorId(el.dataset.id); if (!c) return; abrirKeypad({ modo: 'cpag', cofre: c.id, titulo: `Pagar ${c.nome}`, cent: Math.round((Number(c.meta) || 0) * 100), obs: c.nome, data: hoje() }); },
  'cof-desfazer': el => { const c = cofPorId(el.dataset.id); if (!c || !c.gastoId) return; if (!confirm(`Desfazer o pagamento de ${c.nome}? O gasto sai das despesas e o dinheiro volta para o cofrinho.`)) return; removerLanc(c.gastoId); c.pagoEm = null; c.gastoId = null; salvar(); render(); toast('Pagamento desfeito'); },
  'cof-repetir': el => { const c = cofPorId(el.dataset.id); if (!c || !c.prazo) return; const [y, m, d] = c.prazo.split('-'); c.prazo = `${Number(y) + 1}-${m}-${d}`; c.pagoEm = null; c.gastoId = null; salvar(); render(); toast(`${c.nome}: próxima em ${dataBRLonga(c.prazo)}`); },
  'cof-ret': el => { const c = cofPorId(el.dataset.id); abrirKeypad({ modo: 'cret', cofre: c.id, titulo: `Tirar de ${c.nome}` }); },
  'cof-excluir': el => {
    const c = cofPorId(el.dataset.id); if (!c) return;
    const saldo = cofInfo(c).saldo;
    if (!confirm(`Excluir o cofrinho "${c.nome}"?${saldo ? ` O saldo de ${R(saldo)} volta para o caixa.` : ''}`)) return;
    if (saldo) addLanc({ tipo: 'reserva', pote: 'cof', cofre: c.id, valor: -saldo, obs: `Cofrinho ${c.nome} excluído` });
    S.cofrinhos = S.cofrinhos.filter(x => x.id !== c.id);
    salvar(); fecharSheet(); render(); toast('Cofrinho excluído');
  }
});

// Bloco no Início
function blocoCofrinhosInicio() {
  const cs = S.cofrinhos || [];
  if (!cs.length) return `<a class="card cof-ini" href="#cofrinhos"><span class="mini-top">${tile('🐷', 'cofrinhos')}<span><b>Cofrinhos</b><span class="small muted" style="display:block">Separe dinheiro para o que quiser</span></span></span><span class="chev">›</span></a>`;
  const mes = cofObrigMes();
  const lim = addDias(hoje(), 45);
  const desp = cs.filter(c => c.tipo === 'despesa' && !c.pagoEm && c.prazo && c.prazo <= lim).sort((a, b) => a.prazo.localeCompare(b.prazo));
  const lista = desp.length ? `<section class="card"><h2>Despesas dos cofrinhos</h2><ul class="lista">${desp.map(c => { const i = cofInfo(c); return `<li><button class="row" data-a="cof-pagar" data-id="${c.id}">${dataChip(c.prazo)}
      <span class="tx"><b>${esc(c.nome)}</b><span>${quando(c.prazo)} · guardado ${R(Math.max(0, i.saldo))}${c.prazo < hoje() ? ' <span class="tag red">vencido</span>' : ''}</span></span>
      <span class="vl">${R(c.meta)}</span></button></li>`; }).join('')}</ul><p class="small muted" style="margin:6px 0 0">Toque para lançar como paga.</p></section>` : '';
  return lista + `<a class="card cof-ini" href="#cofrinhos"><span class="mini-top">${tile('🐷', 'cofrinhos')}<span><b>Cofrinhos · ${R(cofTotal())}</b><span class="small muted" style="display:block">${cs.filter(c => c.obrigatorio).length ? (mes > 0 ? `Obrigatórios: guardar ${R(mes)} este mês` : 'Obrigatórios em dia ✓') : `${cs.length} ${cs.length === 1 ? 'cofrinho' : 'cofrinhos'}`}</span></span></span><span class="chev">›</span></a>`;
}
if (rota() === 'cofrinhos') render();
