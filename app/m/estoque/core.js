// Regras do estoque de sêmen, sem nada de tela.
// O saldo nunca é gravado: é sempre a soma dos itens dos lançamentos.
// Tipos: E entrada, S saída, A ajuste, TB transferência de botijão, TC transferência de caneca, X estorno
const Core = (() => {
  const TIPOS = { E: 'Entrada', S: 'Saída', A: 'Ajuste', TB: 'Transf. botijão', TC: 'Transf. caneca', X: 'Estorno' };
  const chave = i => JSON.stringify([i.t, i.p, i.b, i.c]);
  const normP = p => String(p ?? '').trim().toUpperCase();
  // Código único mesmo quando dois aparelhos lançam ao mesmo tempo (horário + sorteio + sequência). Só letras e números, como antes.
  const id = (S, pre) => pre + Date.now() + String(Math.floor(Math.random() * 1e6)).padStart(6, '0') + (S.seq++);
  const idFixo = (S, pre) => pre + (S.seq++); // só para as listas iniciais
  const por = (l, i) => l.find(x => x.id === i);
  const touro = (S, i) => por(S.touros, i), bot = (S, i) => por(S.botijoes, i), can = (S, i) => por(S.canecas, i);
  const nome = (l, i) => por(l, i)?.nome ?? '';
  const onde = (S, i) => `${nome(S.botijoes, i.b)} · ${nome(S.canecas, i.c)}`;
  const igual = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  const docFmt = (n, l) => String(n).padStart(5, '0') + l;

  function vazio() {
    const S = { v: 2, seq: 1, cfg: { nome: 'JS | Rural', logo: 'padrao', min: 20, resp: '', dest: '', prox: { E: 1, S: 1, T: 1, A: 1 }, backup: null }, touros: [], botijoes: [], canecas: [], racas: [], destinos: [], notas: {}, movs: [] };
    for (const n of ['Botijão 01', 'Botijão 02', 'Botijão 03']) S.botijoes.push({ id: idFixo(S, 'b'), nome: n });
    for (let i = 1; i <= 6; i++) S.canecas.push({ id: idFixo(S, 'c'), nome: 'CN 0' + i });
    for (const n of ['Nelore', 'Angus', 'Girolando']) S.racas.push({ id: idFixo(S, 'r'), nome: n });
    for (const n of ['Uso Fazenda', 'Estoque', 'Semex']) S.destinos.push({ id: idFixo(S, 'd'), nome: n });
    S.cfg.dest = S.destinos[0].id;
    return S;
  }
  // Estoque mostrado no vídeo de 19/12/2026 (20 entradas, 8.496 doses)
  function inicial() {
    const S = vazio(); S.cfg.resp = 'Juliano';
    const L = `Pro Boemio,N,1,2,1,360|Lotus,N,13,2,1,2|Deere Alô Brasil,N,11,2,1,20|Tomahawk,N,12,2,1,3|Fidalgo,G,14,2,1,20|QLT Quimico,N,2,2,2,411|Essencial,N,8,2,2,288|Pajeu,N,3,2,3,438|Abusado Tul,N,4,2,3,475|Cia La Bambonera,N,5,2,4,472|Cayman,N,6,2,4,522|Paratudo,N,7,2,5,329|Gramado,N,9,2,6,103|Odin,N,10,2,6,53|Heat,A,15,1,1,1000|Breakout,A,16,1,2,1000|Incendent,A,17,1,3,1000|Breakpoint,A,18,1,4,1000|Diesel Bons,N,19,1,5,500|Turin,N,20,1,6,500`;
    for (const l of L.split('|')) {
      const [n, r, cod, b, c, q] = l.split(','), um = b === '1';
      const t = { id: idFixo(S, 't'), nome: n, raca: S.racas['NAG'.indexOf(r)].id, cod, partida: '', ativo: true, min: null, obs: '' }; S.touros.push(t);
      S.movs.push({ id: idFixo(S, 'm'), n: S.movs.length + 1, data: um ? '2026-09-23' : '2026-07-12', tipo: 'E', doc: um ? '00002E' : '00001E', resp: 'Juliano', obs: um ? 'Compra' : 'Estoque da fazenda', destino: S.destinos[um ? 2 : 1].id, itens: [{ t: t.id, p: '', b: S.botijoes[b - 1].id, c: S.canecas[c - 1].id, d: +q }] });
    }
    S.cfg.prox.E = 3; return S;
  }

  // f: {t,b,c,p,ate}
  function saldos(S, ate) {
    const m = new Map();
    for (const v of S.movs) { if (ate && v.data > ate) continue; for (const i of v.itens) { const k = chave(i), a = m.get(k); if (a) a.q += i.d; else m.set(k, { t: i.t, p: i.p, b: i.b, c: i.c, q: i.d }); } }
    return m;
  }
  const pos = (l, i) => l.findIndex(x => x.id === i);
  const lista = (S, f = {}) => [...saldos(S, f.ate).values()].filter(x => x.q !== 0 && ['t', 'b', 'c', 'p'].every(k => f[k] == null || f[k] === '' && k !== 'p' || x[k] === f[k]))
    .sort((a, b) => pos(S.botijoes, a.b) - pos(S.botijoes, b.b) || pos(S.canecas, a.c) - pos(S.canecas, b.c) || nome(S.touros, a.t).localeCompare(nome(S.touros, b.t), 'pt') || a.p.localeCompare(b.p));
  const saldo = (S, i) => saldos(S).get(chave(i))?.q ?? 0;
  const soma = l => l.reduce((s, x) => s + x.q, 0);
  const minimo = (S, t) => t.min ?? S.cfg.min;
  function situacao(S, t, q) { return q < 0 ? 'NEGATIVO' : q === 0 ? 'SEM ESTOQUE' : q < minimo(S, t) ? 'ESTOQUE BAIXO' : 'OK'; }
  function porTouro(S, f = {}) {
    const m = new Map(); for (const x of lista(S, f)) m.set(x.t, (m.get(x.t) ?? 0) + x.q);
    return m;
  }
  const alertas = S => { const m = porTouro(S); return S.touros.filter(t => t.ativo).map(t => ({ t, q: m.get(t.id) ?? 0 })).map(x => ({ ...x, sit: situacao(S, x.t, x.q) })).filter(x => x.sit !== 'OK').sort((a, b) => a.q - b.q || a.t.nome.localeCompare(b.t.nome, 'pt')); };

  // Confere o estado inteiro depois de qualquer mudança
  // Com "antes", só impede o que deixa um saldo negativo ou mais negativo: um negativo vindo de outro aparelho não trava o resto
  function checar(S, antes) {
    for (const [k, x] of saldos(S)) if (x.q < 0 && !(antes && x.q >= (antes.get(k)?.q ?? 0))) throw Error(`Saldo insuficiente: ${nome(S.touros, x.t)}${x.p ? ` (partida ${x.p})` : ''} ficaria com ${x.q} doses em ${onde(S, x)}.`);
    return S;
  }
  function limpar(S, itens) {
    const m = new Map();
    for (const i of itens) {
      if (!Number.isSafeInteger(i.d)) throw Error('A quantidade precisa ser um número inteiro de doses.');
      if (!touro(S, i.t)) throw Error('Escolha o touro.');
      if (!bot(S, i.b)) throw Error('Escolha o botijão.');
      if (!can(S, i.c)) throw Error('Escolha a caneca.');
      const k = chave(i), a = m.get(k); if (a) a.d += i.d; else m.set(k, { t: i.t, p: i.p, b: i.b, c: i.c, d: i.d });
    }
    const r = [...m.values()].filter(i => i.d); if (!r.length) throw Error('Nenhuma dose mudou.'); return r;
  }
  const dataOk = d => { if (!/^\d{4}-\d\d-\d\d$/.test(d ?? '') || isNaN(Date.parse(d + 'T12:00')) || d < '1990') throw Error('Informe a data.'); };
  // Grava tudo ou nada (chame sempre sobre uma cópia do estado)
  function registrar(S, mov) {
    dataOk(mov.data); const antes = saldos(S);
    const itens = limpar(S, mov.itens), l = { TB: 'T', TC: 'T' }[mov.tipo] ?? mov.tipo;
    let doc = mov.doc; if (!doc) { doc = docFmt(S.cfg.prox[l], l); S.cfg.prox[l]++; }
    const m = { ...mov, itens, doc, id: id(S, 'm'), n: Math.max(0, ...S.movs.map(x => x.n)) + 1 };
    S.movs.push(m); checar(S, antes); return m;
  }
  function editar(S, mid, campos, item) {
    const m = por(S.movs, mid); if (!m || !/^[ES]$/.test(m.tipo)) throw Error('Este lançamento não pode ser editado. Use o estorno.');
    dataOk(campos.data); const antes = saldos(S); Object.assign(m, campos); m.itens = limpar(S, [item]); checar(S, antes); return m;
  }
  function excluir(S, mid) {
    const m = por(S.movs, mid); if (!m || !/^[ES]$/.test(m.tipo)) throw Error('Ajustes e transferências são desfeitos pelo estorno.');
    const antes = saldos(S); S.movs = S.movs.filter(x => x !== m); checar(S, antes);
  }
  const estornoDe = (S, mid) => S.movs.find(m => m.ref === mid);
  function estornar(S, mid, extra) {
    const m = por(S.movs, mid); if (!m) throw Error('Lançamento não encontrado.');
    if (m.tipo === 'X') throw Error('Um estorno não pode ser estornado.');
    if (estornoDe(S, mid)) throw Error('Este lançamento já foi estornado.');
    return registrar(S, { ...extra, tipo: 'X', ref: mid, doc: m.doc + '-X', itens: m.itens.map(i => ({ ...i, d: -i.d })) });
  }
  // moves: [{t,p,b,c,b2,c2,q}]
  function itensTransf(S, moves) {
    if (!moves.length) throw Error('Não há doses para transferir na origem.');
    return moves.flatMap(m => {
      if (!can(S, m.c2)) throw Error('Escolha a caneca de destino.');
      if (!Number.isSafeInteger(m.q) || m.q < 1) throw Error('Informe quantas doses vão ser transferidas.');
      if (m.b === m.b2 && m.c === m.c2) throw Error('Origem e destino são iguais.');
      const q = saldo(S, m); if (m.q > q) throw Error(`Só há ${q} ${q === 1 ? 'dose' : 'doses'} na origem.`);
      return [{ t: m.t, p: m.p, b: m.b, c: m.c, d: -m.q }, { t: m.t, p: m.p, b: m.b2, c: m.c2, d: m.q }];
    });
  }
  const tudoBotijao = (S, b, b2, mapa) => lista(S, { b }).map(x => ({ ...x, b2, c2: mapa[x.c] ?? x.c }));
  const tudoCaneca = (S, b, c, c2) => lista(S, { b, c }).map(x => ({ ...x, b2: b, c2 }));
  const itensAjuste = (S, t, cont) => cont.map(x => {
    if (!Number.isSafeInteger(x.q) || x.q < 0) throw Error('A contagem precisa ser um número inteiro, zero ou mais.');
    const i = { t, p: normP(x.p), b: x.b, c: x.c }; return { ...i, d: x.q - saldo(S, i) };
  });
  function salvarTouro(S, f, tid) {
    const n = String(f.nome ?? '').trim(), min = String(f.min ?? '').trim() === '' ? null : Number(f.min);
    if (!n) throw Error('Digite o nome do touro.');
    if (S.touros.some(x => x.id !== tid && igual(x.nome, n))) throw Error('Já existe um touro com esse nome.');
    if (!por(S.racas, f.raca)) throw Error('Escolha a raça.');
    if (min !== null && (!Number.isSafeInteger(min) || min < 0)) throw Error('O estoque mínimo precisa ser zero ou mais.');
    let t = tid && touro(S, tid); if (!t) S.touros.push(t = { id: id(S, 't') });
    return Object.assign(t, { nome: n, raca: f.raca, cod: String(f.cod ?? '').trim(), partida: normP(f.partida), ativo: f.ativo !== 'nao', min, obs: String(f.obs ?? '').trim() });
  }
  const LISTAS = { botijoes: 'b', canecas: 'c', racas: 'r', destinos: 'd' };
  function usos(S, l, i) {
    if (l === 'racas') return S.touros.filter(t => t.raca === i).length;
    if (l === 'destinos') return S.movs.filter(m => m.destino === i).length;
    if (l === 'touros') return S.movs.filter(m => m.itens.some(x => x.t === i)).length;
    return S.movs.filter(m => m.itens.some(x => x[LISTAS[l]] === i)).length;
  }
  function nomeLista(S, l, n, i) {
    n = String(n ?? '').trim(); if (!n) throw Error('Digite o nome.');
    if (S[l].some(x => x.id !== i && igual(x.nome, n))) throw Error('Esse nome já existe na lista.');
    if (i) { por(S[l], i).nome = n; return i; }
    const x = { id: id(S, LISTAS[l]), nome: n }; S[l].push(x); return x.id;
  }
  function apagarLista(S, l, i) {
    const u = usos(S, l, i); if (u) throw Error(`Não dá para excluir: há ${u} uso(s).`);
    if ((l === 'botijoes' || l === 'canecas' || l === 'racas') && S[l].length === 1) throw Error('Deixe pelo menos um item na lista.');
    S[l] = S[l].filter(x => x.id !== i); if (S.cfg.dest === i) S.cfg.dest = '';
  }
  function valido(S) {
    try {
      if (!S || S.v !== 2 || !Number.isInteger(S.seq) || !S.cfg?.prox || !S.notas) return false;
      if (!['touros', 'botijoes', 'canecas', 'racas', 'destinos', 'movs'].every(k => Array.isArray(S[k]) && S[k].every(x => /^[a-z]\d+$/.test(x.id)))) return false;
      if (!['E', 'S', 'T', 'A'].every(k => Number.isInteger(S.cfg.prox[k]))) return false;
      if (S.cfg.logo && S.cfg.logo !== 'padrao' && !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(S.cfg.logo)) return false;
      if (!S.touros.every(t => por(S.racas, t.raca))) return false;
      if (!S.movs.every(m => TIPOS[m.tipo] && Number.isInteger(m.n) && /^\d{4}-\d\d-\d\d$/.test(m.data) && m.itens.length && m.itens.every(i => touro(S, i.t) && bot(S, i.b) && can(S, i.c) && Number.isSafeInteger(i.d) && typeof i.p === 'string'))) return false;
      return true; // saldo negativo não invalida os dados: aparece como aviso na tela
    } catch { return false; }
  }

  // ---------- Planilha de movimentações (CSV) ----------
  const semAc = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  function csv(txt) {
    txt = txt.replace(/^\ufeff/, ''); const cab = txt.split(/\r?\n/, 1)[0], sep = [';', '\t', ','].sort((a, b) => cab.split(b).length - cab.split(a).length)[0];
    const L = []; let l = [], c = '', asp = false;
    for (let i = 0; i < txt.length; i++) { const x = txt[i];
      if (asp) { if (x === '"') { if (txt[i + 1] === '"') { c += x; i++; } else asp = false; } else c += x; }
      else if (x === '"' && c === '') asp = true; else if (x === sep) { l.push(c); c = ''; } else if (x === '\n') { l.push(c); L.push(l); l = []; c = ''; } else if (x !== '\r') c += x; }
    if (c || l.length) { l.push(c); L.push(l); } return L.filter(r => r.some(v => v.trim()));
  }
  function lerMovs(txt) {
    const L = csv(txt), cab = (L[0] ?? []).map(semAc), col = (...n) => cab.findIndex(h => n.some(x => h.startsWith(x)));
    const C = { data: col('data'), tipo: col('tipo'), touro: col('touro', 'nome do touro'), partida: col('partida'), raca: col('raca'), bot: col('botij'), can: col('caneca'), q: col('dose', 'quant', 'qtd'), dest: col('destino', 'origem'), doc: col('doc'), resp: col('respons'), obs: col('observ') };
    const falta = ['data', 'tipo', 'touro', 'bot', 'can', 'q'].filter(k => C[k] < 0); if (falta.length) throw Error('O arquivo precisa ter as colunas Data, Tipo, Touro, Botijão, Caneca e Doses.');
    const ok = [], erros = [];
    L.slice(1).forEach((r, i) => {
      const g = k => C[k] < 0 ? '' : (r[C[k]] ?? '').trim().replace(/^'(?=[=+\-@])/, ''), d = g('data'), br = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/), iso = br ? `${br[3].length === 2 ? '20' + br[3] : br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}` : d.slice(0, 10);
      const tp = semAc(g('tipo')), tipo = tp.startsWith('e') && !tp.startsWith('est') ? 'E' : tp.startsWith('s') ? 'S' : tp.startsWith('aj') ? 'A' : tp.startsWith('est') ? 'X' : tp.startsWith('transf') ? (tp.includes('caneca') ? 'TC' : 'TB') : '';
      const q = Number(g('q').replace(/[.\s+]/g, '').replace(/,0+$/, '').replace('−', '-'));
      if (!tipo || !/^\d{4}-\d\d-\d\d$/.test(iso) || !g('touro') || !g('bot') || !g('can') || !Number.isSafeInteger(q) || !q) return erros.push(i + 2);
      ok.push({ data: iso, tipo, touro: g('touro'), p: normP(g('partida')), raca: g('raca'), bot: g('bot'), can: g('can'), d: tipo === 'E' ? Math.abs(q) : tipo === 'S' ? -Math.abs(q) : q, dest: g('dest'), doc: g('doc'), resp: g('resp'), obs: g('obs') });
    });
    return { ok, erros };
  }
  function importar(S, linhas, substituir) {
    const antes = substituir ? null : saldos(S); if (substituir) S.movs = [];
    const acha = (l, n, pre, cria = {}) => { let x = S[l].find(y => igual(y.nome, n)); if (!x) S[l].push(x = { id: id(S, pre), nome: n.trim(), ...cria }); return x.id; };
    const grupos = new Map();
    linhas.slice().sort((a, b) => a.data.localeCompare(b.data)).forEach((l, i) => { const k = /^[ES]$/.test(l.tipo) ? i : l.tipo + l.doc + l.data; (grupos.get(k) ?? grupos.set(k, []).get(k)).push(l); });
    for (const g of grupos.values()) { const a = g[0];
      const itens = g.map(l => ({ t: acha('touros', l.touro, 't', { raca: l.raca ? acha('racas', l.raca, 'r') : S.racas[0].id, cod: '', partida: '', ativo: true, min: null, obs: '' }), p: l.p, b: acha('botijoes', l.bot, 'b'), c: acha('canecas', l.can, 'c'), d: l.d }));
      S.movs.push({ id: id(S, 'm'), n: Math.max(0, ...S.movs.map(x => x.n)) + 1, data: a.data, tipo: a.tipo, doc: a.doc || '-', resp: a.resp, obs: a.obs, destino: a.dest && /^[ES]$/.test(a.tipo) ? acha('destinos', a.dest, 'd') : '', itens: limpar(S, itens) });
      const d = a.doc.match(/^(\d+)([ESTA])$/); if (d) S.cfg.prox[d[2]] = Math.max(S.cfg.prox[d[2]], +d[1] + 1);
    }
    checar(S, antes);
  }
  const negativos = S => [...saldos(S).values()].filter(x => x.q < 0);
  return { TIPOS, chave, normP, id, por, touro, bot, can, nome, onde, igual, docFmt, vazio, inicial, saldos, lista, saldo, soma, minimo, situacao, porTouro, alertas, negativos, checar, registrar, editar, excluir, estornoDe, estornar, itensTransf, tudoBotijao, tudoCaneca, itensAjuste, salvarTouro, usos, nomeLista, apagarLista, valido, lerMovs, importar };
})();
if (typeof module !== 'undefined') module.exports = Core;
