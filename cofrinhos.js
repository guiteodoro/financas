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
  return soma((S.cofrinhos || []).filter(c => c.obrigatorio), c => { const i = cofInfo(c); return i.prazoM && m <= i.prazoM && !i.ok ? i.porMes : 0; });
}
const cofObrigMes = () => soma((S.cofrinhos || []).filter(c => c.obrigatorio), c => cofInfo(c).faltaMes);

function cardCofrinho(c) {
  const i = cofInfo(c);
  let linhaPrazo = '';
  if (c.prazo) linhaPrazo = i.vencido
    ? `<span class="${i.ok ? 'pos' : 'neg'}">Prazo era ${dataBRLonga(c.prazo)}${i.ok ? '' : ` · faltaram ${R(i.falta)}`}</span>`
    : `até ${dataBRLonga(c.prazo)} · ${i.meses === 1 ? 'último mês' : `${i.meses} meses`}`;
  let mes = '';
  if (i.meta > 0 && c.prazo && !i.vencido) mes = i.ok
    ? '<p class="cof-mes pos">✓ Meta completa</p>'
    : `<p class="cof-mes">Guardar <b>${R(i.porMes)}</b> por mês · este mês: ${i.faltaMes > 0 ? `falta <b>${R(i.faltaMes)}</b>` : '<b class="pos">em dia ✓</b>'}</p>`;
  return `<section class="card cof ${c.obrigatorio ? 'obrig' : ''}">
    <div class="cof-top">${tile(esc(c.icone || '🐷'), 'cof' + c.id)}
      <div class="cof-tx"><b>${esc(c.nome)}</b>${c.obrigatorio ? '<span class="tag warn">obrigatório</span>' : ''}<span class="small muted">${linhaPrazo || (c.obs ? esc(c.obs) : 'Guardado')}</span></div>
      <button class="link" data-a="cof-editar" data-id="${c.id}">Editar</button></div>
    <div class="cof-valor"><b class="num">${R(i.saldo)}</b>${i.meta > 0 ? `<span class="muted small"> de ${R(i.meta)}</span>` : ''}</div>
    ${i.meta > 0 ? `<div class="bar"><i style="width:${(i.p * 100).toFixed(1)}%"></i></div><span class="small muted">${i.ok ? 'Meta completa' : `faltam ${R(i.falta)}`}</span>` : ''}
    ${mes}
    <div class="acoes2" style="margin-top:12px">
      <button class="btn primary" data-a="cof-dep" data-id="${c.id}" data-cent="${Math.round(i.faltaMes * 100)}">${ico('guardar')} Guardar</button>
      <button class="btn card-btn" data-a="cof-ret" data-id="${c.id}">${ico('gasto')} Tirar</button>
    </div>
  </section>`;
}

function telaCofrinhos() {
  const cs = S.cofrinhos || [];
  const ob = cs.filter(c => c.obrigatorio), lv = cs.filter(c => !c.obrigatorio);
  const tot = cofTotal(), mes = cofObrigMes();
  return {
    titulo: 'Cofrinhos',
    html: `
    <section class="card hero-cof">
      <span class="small muted">Total guardado nos cofrinhos</span>
      <b class="num big2">${R(tot)}</b>
      ${ob.length ? `<div class="kv" style="margin-top:8px"><span>Obrigatórios: falta guardar este mês</span><b class="num ${mes > 0 ? '' : 'pos'}">${mes > 0 ? R(mes) : 'em dia ✓'}</b></div>` : ''}
    </section>
    ${ob.length ? `<h2 class="sec-t">Obrigatórios</h2>${ob.map(cardCofrinho).join('')}` : ''}
    ${lv.length ? `<h2 class="sec-t">Livres</h2>${lv.map(cardCofrinho).join('')}` : ''}
    ${cs.length ? '' : `<section class="card"><p class="vazio">Nenhum cofrinho ainda. Crie um para separar dinheiro para o que quiser: IPTU, material escolar, viagem, presente...</p></section>`}
    <button class="btn big primary full" data-a="cof-novo">+ Novo cofrinho</button>
    <section class="card">
      <h2>Como funciona</h2>
      <ul class="explica-l">
        <li><b>Livre:</b> é só um lugar para separar dinheiro, com o nome que você quiser. A meta é opcional.</li>
        <li><b>Obrigatório:</b> tem um valor e uma data limite. O app divide o que falta pelos meses até a data e mostra quanto guardar por mês.</li>
        <li>O dinheiro que você guarda num cofrinho sai do saldo em caixa, mas não entra na reserva de emergência.</li>
        <li>O valor mensal dos obrigatórios já é descontado da sobra do mês no plano da reserva.</li>
      </ul>
    </section>`
  };
}

function abrirFormCofrinho(id) {
  const c = id ? cofPorId(id) : { nome: '', icone: '🐷', obrigatorio: false, meta: 0, prazo: '', obs: '' };
  if (!c) return;
  const saldo = id ? cofInfo(c).saldo : 0;
  abrirSheet(`
    <div class="sheet-head"><h2>${id ? 'Editar cofrinho' : 'Novo cofrinho'}</h2><button class="x" data-a="fechar" aria-label="Fechar">✕</button></div>
    <form id="form-cof" class="stack" autocomplete="off" data-id="${id || ''}">
      <div class="fgrid cof-nome"><label class="fld">Ícone<input class="in" id="cof-icone" value="${esc(c.icone || '🐷')}" maxlength="4"></label>
      <label class="fld">Nome<input class="in" id="cof-nome" value="${esc(c.nome)}" placeholder="Ex.: IPTU, Natal, Viagem" required></label></div>
      <label class="chk"><input type="checkbox" id="cof-obrig" ${c.obrigatorio ? 'checked' : ''}> Obrigatório (tem valor e data para juntar)</label>
      <div class="fgrid">
        <label class="fld">Valor a juntar (R$)<input class="in" id="cof-meta" inputmode="decimal" value="${c.meta ? numBR(c.meta) : ''}" placeholder="0,00"></label>
        <label class="fld">Juntar até<input class="in" type="date" id="cof-prazo" value="${esc(c.prazo || '')}"></label>
      </div>
      <p class="small muted" style="margin:0" id="cof-dica">No obrigatório, o valor e a data são necessários. No livre, são opcionais.</p>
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
  const obrigatorio = $('#cof-obrig').checked, meta = parseBR($('#cof-meta').value) || 0, prazo = $('#cof-prazo').value || null;
  const erro = $('#cof-erro');
  const falha = t => { erro.textContent = t; erro.hidden = false; };
  if (!nome) return falha('Dê um nome para o cofrinho.');
  if (obrigatorio && !(meta > 0)) return falha('No obrigatório, informe o valor a juntar.');
  if (obrigatorio && !prazo) return falha('No obrigatório, informe até quando juntar.');
  if (obrigatorio && prazo < hoje()) return falha('A data limite já passou. Escolha uma data futura.');
  S.cofrinhos = S.cofrinhos || [];
  const dados = { nome, icone, obrigatorio, meta: r2(meta), prazo, obs: $('#cof-obs').value.trim() };
  if (id) Object.assign(cofPorId(id), dados);
  else S.cofrinhos.push({ id: uid(), ...dados });
  salvar(); fecharSheet(); render();
  toast(id ? 'Cofrinho salvo ✓' : `Cofrinho "${nome}" criado ✓`);
});

Object.assign(TELAS, { cofrinhos: telaCofrinhos });
PAI.cofrinhos = 'mais';
Object.assign(ACOES, {
  'cof-novo': () => abrirFormCofrinho(),
  'cof-editar': el => abrirFormCofrinho(el.dataset.id),
  'cof-dep': el => { const c = cofPorId(el.dataset.id); abrirKeypad({ modo: 'cdep', cofre: c.id, titulo: `Guardar em ${c.nome}`, cent: Number(el.dataset.cent) || 0 }); },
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
  return `<a class="card cof-ini" href="#cofrinhos"><span class="mini-top">${tile('🐷', 'cofrinhos')}<span><b>Cofrinhos · ${R(cofTotal())}</b><span class="small muted" style="display:block">${cs.filter(c => c.obrigatorio).length ? (mes > 0 ? `Obrigatórios: guardar ${R(mes)} este mês` : 'Obrigatórios em dia ✓') : `${cs.length} ${cs.length === 1 ? 'cofrinho' : 'cofrinhos'}`}</span></span></span><span class="chev">›</span></a>`;
}
if (rota() === 'cofrinhos') render();
