// Utilidades de formato e montagem dos relatórios. O mesmo HTML serve para a tela, o PDF e a impressora.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (n, d = 0) => (n || 0).toLocaleString('pt-BR', { maximumFractionDigits: d });
const ds = n => `${nf(n)} ${Math.abs(n) === 1 ? 'dose' : 'doses'}`;
const dBR = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(2, 4) : '';
const iso = d => { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const hoje = () => iso(new Date());
const dia = s => new Date(s + 'T12:00'), maisDias = (s, n) => { const d = dia(s); d.setDate(d.getDate() + n); return iso(d); };
const agora = () => new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');

const Rel = (() => {
  const N = Core.nome;
  const TIPOS = { entradas: ['Entradas', 'Doses recebidas no período'], saidas: ['Saídas', 'Doses utilizadas/enviadas'], extrato: ['Entradas e saídas', 'Extrato com saldo por touro'], ajustes: ['Ajustes e transf.', 'Correções e trocas de lugar'], posicao: ['Posição de estoque', 'Saldo por touro e botijão'], baixo: ['Estoque baixo', 'Touros abaixo do mínimo'], mapa: ['Mapa dos botijões', 'Touros por caneca'] };
  const TIT = { entradas: 'Relatório de Entradas', saidas: 'Relatório de Saídas', extrato: 'Extrato de Entradas e Saídas', ajustes: 'Ajustes e Transferências', posicao: 'Posição de Estoque', baixo: 'Relatório de Estoque Baixo', mapa: 'Mapa dos Botijões' };
  const itemOk = (S, i, f) => (!f.t || i.t === f.t) && (!f.b || i.b === f.b) && (!f.c || i.c === f.c) && (!f.r || Core.touro(S, i.t).raca === f.r);
  const noPer = (m, f) => (!f.de || m.data >= f.de) && (!f.ate || m.data <= f.ate);
  // Uma linha por item, já filtrada
  const linhas = (S, f, tipos) => S.movs.filter(m => (!tipos || tipos.includes(m.tipo)) && noPer(m, f)).flatMap(m => m.itens.filter(i => itemOk(S, i, f)).map(i => ({ m, i }))).sort((a, b) => a.m.data.localeCompare(b.m.data) || a.m.n - b.m.n);
  const periodo = f => f.de || f.ate ? `${f.de ? dBR(f.de) : 'início'} a ${f.ate ? dBR(f.ate) : 'hoje'}` : 'Todo o período';
  const maior = (L, k) => { const m = {}; for (const x of L) { const n = k(x); if (n) m[n] = (m[n] ?? 0) + Math.abs(x.i.d); } return Object.entries(m).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '-'; };
  function montar(S, tipo, f) {
    const R = { tipo, titulo: TIT[tipo], meta: [], kpis: [], secs: [], paisagem: ['entradas', 'saidas', 'extrato', 'ajustes'].includes(tipo) }, fil = [f.t && 'Touro: ' + N(S.touros, f.t), f.r && 'Raça: ' + N(S.racas, f.r), f.b && 'Botijão: ' + N(S.botijoes, f.b)].filter(Boolean).join(' · ');
    const raca = t => N(S.racas, Core.touro(S, t).raca), tn = t => N(S.touros, t), sum = (L, k) => L.reduce((s, x) => s + k(x), 0);
    if (tipo === 'entradas' || tipo === 'saidas') {
      const L = linhas(S, f, [tipo === 'entradas' ? 'E' : 'S']), tot = sum(L, x => Math.abs(x.i.d)), O = tipo === 'entradas' ? 'Origem' : 'Destino';
      R.meta.push(['Período', periodo(f)]); R.kpis = [['Total de doses', nf(tot)], ['Lançamentos', L.length], ['Touros', new Set(L.map(x => x.i.t)).size], ['Principal ' + O.toLowerCase(), maior(L, x => N(S.destinos, x.m.destino))]];
      R.secs.push({ t: 'Lançamentos', c: ['Data', 'Touro', 'Partida', 'Raça', 'Botijão - Caneca', '#Doses', O, 'Doc.', 'Responsável', 'Observações'], l: L.map(({ m, i }) => [dBR(m.data), tn(i.t), i.p, raca(i.t), Core.onde(S, i), nf(Math.abs(i.d)), N(S.destinos, m.destino), m.doc, m.resp, m.obs]), tot: ['Total', '', '', '', '', nf(tot), '', '', '', ''] });
      const g = {}; for (const x of L) { const a = g[x.i.t] ??= [0, 0]; a[0]++; a[1] += Math.abs(x.i.d); }
      if (L.length) R.secs.push({ t: 'Resumo por touro', c: ['Touro', 'Raça', '#Lançamentos', '#Doses', '#% do total'], l: Object.entries(g).sort((a, b) => b[1][1] - a[1][1]).map(([t, [n, q]]) => [tn(t), raca(t), n, nf(q), (q / tot * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%']), tot: ['Total', '', L.length, nf(tot), '100%'] });
    }
    if (tipo === 'extrato') {
      const L = linhas(S, f, ['E', 'S']), e = sum(L, x => Math.max(0, x.i.d)), s = sum(L, x => Math.max(0, -x.i.d));
      const antes = f.de ? Core.porTouro(S, { ate: maisDias(f.de, -1), b: f.b }) : new Map(), g = {};
      for (const [t, q] of antes) if (itemOk(S, { t }, { t: f.t, r: f.r })) g[t] = [q, 0, 0, 0];
      for (const { m, i } of linhas(S, f)) { const a = g[i.t] ??= [0, 0, 0, 0]; if (m.tipo === 'E') a[1] += i.d; else if (m.tipo === 'S') a[2] -= i.d; else a[3] += i.d; }
      const G = Object.entries(g).sort((a, b) => tn(a[0]).localeCompare(tn(b[0]), 'pt')), T = [0, 1, 2, 3].map(k => G.reduce((x, y) => x + y[1][k], 0)), sg = n => (n > 0 ? '+' : '') + nf(n);
      R.meta.push(['Período', periodo(f)]); R.kpis = [['Entradas', nf(e)], ['Saídas', nf(s)], ['Saldo do período', sg(e - s + T[3])], ['Lançamentos', L.length]];
      R.secs.push({ t: 'Lançamentos', c: ['Data', 'Tipo', 'Touro', 'Partida', 'Raça', 'Botijão - Caneca', '#Entrada', '#Saída', 'Destino / Origem', 'Doc.', 'Responsável'], l: L.map(({ m, i }) => [dBR(m.data), Core.TIPOS[m.tipo], tn(i.t), i.p, raca(i.t), Core.onde(S, i), i.d > 0 ? nf(i.d) : '', i.d < 0 ? nf(-i.d) : '', N(S.destinos, m.destino), m.doc, m.resp]), tot: ['Total', '', '', '', '', '', nf(e), nf(s), '', '', ''] });
      R.secs.push({ t: 'Saldo por touro no período', c: ['Touro', 'Raça', '#Saldo inicial', '#Entradas', '#Saídas', f.b ? '#Ajustes e transf.' : '#Ajustes', '#Saldo final'], l: G.map(([t, a]) => [tn(t), raca(t), nf(a[0]), nf(a[1]), nf(a[2]), sg(a[3]), nf(a[0] + a[1] - a[2] + a[3])]), tot: ['Total', '', nf(T[0]), nf(T[1]), nf(T[2]), sg(T[3]), nf(T[0] + T[1] - T[2] + T[3])] });
    }
    if (tipo === 'ajustes') {
      const L = linhas(S, f, ['A', 'TB', 'TC', 'X']), M = new Set(L.map(x => x.m));
      R.meta.push(['Período', periodo(f)]); R.kpis = [['Ajustes', [...M].filter(m => m.tipo === 'A').length], ['Transf. de botijão', [...M].filter(m => m.tipo === 'TB').length], ['Transf. de caneca', [...M].filter(m => m.tipo === 'TC').length], ['Diferença nos ajustes', nf(sum(L.filter(x => x.m.tipo === 'A'), x => x.i.d))]];
      R.secs.push({ t: 'Lançamentos', c: ['Data', 'Doc.', 'Tipo', 'Touro', 'Partida', 'Botijão - Caneca', '#Doses', 'Motivo', 'Responsável', 'Observações'], l: L.map(({ m, i }) => [dBR(m.data), m.doc, Core.TIPOS[m.tipo] + (Core.estornoDe(S, m.id) ? ' (estornado)' : ''), tn(i.t), i.p, Core.onde(S, i), (i.d > 0 ? '+' : '') + nf(i.d), m.motivo ?? '', m.resp, m.obs]) });
    }
    if (tipo === 'posicao') {
      const ate = f.ate || hoje(), P = Core.lista(S, { ate, b: f.b }).filter(x => itemOk(S, x, f)), B = S.botijoes.filter(b => !f.b || b.id === f.b), tem = new Set(P.map(x => x.t));
      const Ts = S.touros.filter(t => itemOk(S, { t: t.id }, { t: f.t, r: f.r }) && (tem.has(t.id) || t.ativo && !f.b)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt')), q = (t, b) => Core.soma(P.filter(x => (!t || x.t === t) && (!b || x.b === b)));
      const geral = Core.porTouro(S, { ate }), sit = t => t.ativo ? Core.situacao(S, t, geral.get(t.id) ?? 0) : 'INATIVO';
      R.meta.push(['Posição em', dBR(ate)]); R.kpis = [['Estoque total', ds(q())], ['Touros com estoque', tem.size], ['Alertas', Ts.filter(t => !/OK|INATIVO/.test(sit(t))).length], ['Mínimo padrão', ds(S.cfg.min)]];
      R.secs.push({ t: 'Estoque por touro', c: ['Touro', 'Raça', 'Código', ...B.map(b => '#' + b.nome), '#Total', '#Mínimo', 'Situação'], l: Ts.map(t => Object.assign([t.nome, raca(t.id), t.cod, ...B.map(b => nf(q(t.id, b.id))), nf(q(t.id)), nf(Core.minimo(S, t)), sit(t)], { w: !/OK|INATIVO/.test(sit(t)) })), tot: ['Total', '', '', ...B.map(b => nf(q(null, b.id))), nf(q()), '', ''] });
      R.paisagem = B.length > 4;
    }
    if (tipo === 'baixo') {
      const A = Core.alertas(S);
      R.meta.push(['Posição em', dBR(hoje())], ['Critério', 'touros ativos abaixo do mínimo ou sem estoque']); R.kpis = [['Alertas', A.length], ['Sem estoque', A.filter(x => x.q === 0).length], ['Estoque baixo', A.filter(x => x.q > 0).length]];
      R.secs.push({ t: 'Touros em alerta', c: ['Touro', 'Raça', '#Estoque', '#Mínimo', '#Falta p/ mínimo', 'Situação', 'Onde está'], l: A.map(({ t, q, sit }) => Object.assign([t.nome, raca(t.id), nf(q), nf(Core.minimo(S, t)), nf(Core.minimo(S, t) - q), sit, Core.lista(S, { t: t.id }).map(x => `${Core.onde(S, x)}: ${nf(x.q)}`).join('; ')], { w: 1 })), vz: 'Nenhum touro em alerta.' });
    }
    if (tipo === 'mapa') {
      const B = S.botijoes.filter(b => !f.b || b.id === f.b), P = Core.lista(S, { b: f.b });
      R.meta.push(['Posição em', dBR(hoje())]); R.kpis = [['Total de doses', nf(Core.soma(P))], ['Botijões', B.length], ['Canecas ocupadas', new Set(P.map(x => x.b + x.c)).size], ['Touros', new Set(P.map(x => x.t)).size]];
      for (const b of B) { const L = P.filter(x => x.b === b.id); let ult; R.secs.push({ t: `${b.nome} - ${ds(Core.soma(L))}`, c: ['Caneca', 'Touro', 'Partida', 'Raça', '#Doses', 'Anotação'], l: L.map(x => { const novo = ult !== x.c; ult = x.c; return [novo ? N(S.canecas, x.c) : '', tn(x.t), x.p, raca(x.t), nf(x.q), novo ? S.notas[x.b + '|' + x.c] ?? '' : '']; }), tot: ['Total', '', '', '', nf(Core.soma(L)), ''], vz: 'Sem estoque neste botijão.' }); }
    }
    if (fil && tipo !== 'baixo') R.meta.push(['Filtros', fil]);
    return R;
  }
  function comprovante(S, m) {
    const R = { tipo: 'doc', titulo: `${{ E: 'Comprovante de Entrada', S: 'Comprovante de Saída', A: 'Comprovante de Ajuste', TB: 'Transferência de Botijão', TC: 'Transferência de Caneca', X: 'Estorno' }[m.tipo]} ${m.doc}`, meta: [['Documento', m.doc]], secs: [] };
    const M = S.movs.filter(x => x.doc === m.doc && x.tipo === m.tipo), L = M.flatMap(x => x.itens.map(i => ({ x, i }))), es = /^[ES]$/.test(m.tipo), q = L.reduce((s, y) => s + (es ? Math.abs(y.i.d) : m.tipo[0] === 'T' ? Math.max(0, y.i.d) : y.i.d), 0);
    R.kpis = [['Data', dBR(m.data)], [m.tipo[0] === 'T' ? 'Doses movidas' : 'Doses', nf(q)], es ? [m.tipo === 'E' ? 'Origem' : 'Destino', N(S.destinos, m.destino) || '-'] : ['Motivo', m.motivo || '-'], ['Responsável', m.resp || '-']];
    R.secs.push({ t: 'Itens', c: ['Touro', 'Raça', 'Partida', 'Botijão - Caneca', '#Doses', 'Observações'], l: L.map(({ x, i }) => [N(S.touros, i.t), N(S.racas, Core.touro(S, i.t).raca), i.p, Core.onde(S, i), es ? nf(Math.abs(i.d)) : (i.d > 0 ? '+' : '') + nf(i.d), x.obs]) });
    R.ass = true; return R;
  }
  const CSS = `.rl{font:13px/1.4 "Segoe UI",Arial,sans-serif;color:#1c1c1a}.rl .c{display:flex;align-items:center;gap:14px;border-bottom:3px solid #00003c;padding-bottom:10px}.rl .c img{height:44px;max-width:190px}.rl .c h1{font:700 22px/1.1 "Times New Roman",Times,serif;color:#00003c;margin:0}.rl .c p{margin:2px 0 0;font-weight:700;font-size:14.5px}.rl .c div:last-child{margin-left:auto;text-align:right;color:#55554e;font-size:12px}.rl .k{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:10px;margin:12px 0}.rl .k div{border:1px solid #dedcd2;border-radius:8px;background:#f9f8f4;padding:7px 11px}.rl .k small{display:block;text-transform:uppercase;font-size:10.5px;font-weight:700;color:#63635c}.rl .k b{font-size:17px}.rl h2{font-size:14.5px;color:#00003c;margin:14px 0 6px;break-after:avoid}.rl table{width:100%;border-collapse:collapse}.rl th{background:#f2f1ea;text-align:left;font-size:10.5px;text-transform:uppercase;color:#55554e;padding:6px 8px;border:0;border-bottom:1px solid #cfcdc2;white-space:normal}.rl td{padding:5px 8px;border-bottom:1px solid #e8e6dd}.rl tr{break-inside:avoid}.rl .n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.rl .w td{background:#fceedc}.rl .t td{font-weight:700;background:#f7f6f1;border-top:1px solid #cfcdc2}.rl .v{text-align:center;color:#63635c;padding:26px}.rl .as{display:flex;gap:60px;margin-top:70px}.rl .as div{flex:1;border-top:1px solid #333;text-align:center;padding-top:5px}`;
  const logo = S => S.cfg.logo === 'padrao' ? LOGO_PADRAO : S.cfg.logo;
  const cabeca = (S, t, meta) => `<div class="c">${logo(S) ? `<img src="${esc(logo(S))}" alt="">` : ''}<div><h1>${esc(S.cfg.nome)}</h1><p>${esc(t)}</p></div><div>Emitido em ${agora()}${meta.map(([a, b]) => `<br><b>${esc(a)}:</b> ${esc(b)}`).join('')}</div></div>`;
  const tabela = s => { const num = s.c.map(x => x[0] === '#'), td = (r, c) => `<tr${c ? ` class="${c}"` : ''}>${r.map((v, i) => `<td${num[i] ? ' class="n"' : ''}>${esc(v)}</td>`).join('')}</tr>`; return `<h2>${esc(s.t)}</h2>` + (s.l.length ? `<div style="overflow-x:auto"><table><thead><tr>${s.c.map((x, i) => `<th${num[i] ? ' class="n"' : ''}>${esc(x.replace(/^#/, ''))}</th>`).join('')}</tr></thead><tbody>${s.l.map(r => td(r, r.w && 'w')).join('')}${s.tot ? td(s.tot, 't') : ''}</tbody></table></div>` : `<div class="v">${esc(s.vz ?? 'Nenhum registro encontrado para os filtros escolhidos.')}</div>`); };
  const html = (S, R) => `<div class="rl">${cabeca(S, R.titulo, R.meta)}<div class="k">${R.kpis.map(([a, b]) => `<div><small>${esc(a)}</small><b>${esc(b)}</b></div>`).join('')}</div>${R.secs.map(tabela).join('')}${R.ass ? '<div class="as"><div>Responsável</div><div>Conferido por</div></div>' : ''}</div>`;
  const folha = (corpo, css = '', t = '') => `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';img-src data:"><title>${esc(t)}</title><style>*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:0}${CSS}${css}</style></head><body>${corpo}</body></html>`;
  // Quadro de gestão à vista: A4 deitado, para afixar na parede
  function quadro(S) {
    const q = Core.porTouro(S), Ts = S.touros.filter(t => t.ativo || q.get(t.id)).sort((a, b) => (q.get(b.id) ?? 0) - (q.get(a.id) ?? 0)), mx = Math.max(1, ...q.values()), mes = hoje().slice(0, 7), M = linhas(S, { de: mes + '-01', ate: hoje() }), so = (t, s) => M.filter(x => x.m.tipo === t).reduce((a, x) => a + s * x.i.d, 0), P = Core.lista(S), alvo = t => ({ OK: '#1d7442', 'ESTOQUE BAIXO': '#e0a020' }[Core.situacao(S, t, q.get(t.id) ?? 0)] ?? '#a3142b');
    const kp = [['Estoque atual', nf(Core.soma(P))], ['Entradas no mês', nf(so('E', 1))], ['Saídas no mês', nf(so('S', -1))], ['Alertas', Core.alertas(S).length]].map(([a, b]) => `<div><small>${a}</small><b>${b}</b></div>`).join('');
    const lin = t => `<div class="b"><i style="background:${alvo(t)}"></i><span>${esc(t.nome)}</span><em><u style="width:${(q.get(t.id) ?? 0) / mx * 100}%"></u></em><b>${nf(q.get(t.id) ?? 0)}</b></div>`, pg = [];
    for (let i = 0; i < Math.max(1, Ts.length); i += 30) pg.push(`<section class="rl pg">${cabeca(S, 'Gestão à vista: estoque por touro', [['Página', `${i / 30 + 1}`]])}${i ? '' : `<div class="k g">${kp}</div>`}<div class="co">${Ts.slice(i, i + 30).map(lin).join('')}</div><p class="le"><i style="background:#1d7442"></i>Acima do mínimo <i style="background:#e0a020"></i>Abaixo do mínimo <i style="background:#a3142b"></i>Sem estoque</p></section>`);
    const ra = S.racas.map(r => [r.nome, Core.soma(P.filter(x => Core.touro(S, x.t).raca === r.id))]).filter(x => x[1]), mr = Math.max(1, ...ra.map(x => x[1]));
    pg.push(`<section class="rl pg">${cabeca(S, 'Gestão à vista: mapa dos botijões', [])}<h2>Doses por raça</h2><div class="co">${ra.map(([n, v]) => `<div class="b"><i style="background:#00003c"></i><span>${esc(n)}</span><em><u style="width:${v / mr * 100}%"></u></em><b>${nf(v)}</b></div>`).join('')}</div>${S.botijoes.map(b => { const L = P.filter(x => x.b === b.id); return `<div class="bo"><h2>${esc(b.nome)}: ${ds(Core.soma(L))}</h2>${L.length ? `<div class="mp">${S.canecas.filter(c => L.some(x => x.c === c.id)).map(c => `<div><b>${esc(c.nome)}</b>${L.filter(x => x.c === c.id).map(x => `<p><span>${esc(N(S.touros, x.t))}${x.p ? ` (${esc(x.p)})` : ''}</span><b>${nf(x.q)}</b></p>`).join('')}</div>`).join('')}</div>` : '<p>Vazio</p>'}</div>`; }).join('')}</section>`);
    return folha(pg.join(''), `.pg{break-after:page}.pg:last-child{break-after:auto}.g b{font-size:26px!important}.co{columns:2;column-gap:30px;margin-top:12px}.b{display:grid;grid-template-columns:14px 165px 1fr 60px;gap:9px;align-items:center;padding:5.5px 0;border-bottom:1px solid #e8e6dd;font-size:15px;break-inside:avoid}.b i,.le i{width:14px;height:14px;border-radius:50%;display:inline-block}.b em{height:12px;background:#efede4;border-radius:9px;overflow:hidden}.b u{display:block;height:100%;background:#1b1b7b}.b>b{text-align:right;font-size:16px}.le{margin:12px 0 0}.le i{margin:0 6px 0 16px;vertical-align:-2px}.bo{break-inside:avoid}.mp{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}.mp>div{border:1px solid #cfcdc2;border-radius:8px;padding:7px 9px}.mp p{display:flex;justify-content:space-between;gap:6px;margin:3px 0 0;font-size:12.5px}`, 'Gestão à vista');
  }
  return { TIPOS, montar, comprovante, html, folha, quadro, linhas, itemOk, noPer, CSS, logo };
})();
