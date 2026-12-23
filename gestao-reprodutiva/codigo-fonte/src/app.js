{
'use strict';
/* =====================================================================
   GESTÃO REPRODUTIVA IATF — app PWA (Android, iPhone e computador)
   Modo local (dados no aparelho) ou Firebase (nuvem + offline + perfis)
   ===================================================================== */

// ---------------- utilidades ----------------
const $ = s => document.querySelector(s);
const h = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const fromD = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const hoje = () => fromD(new Date());
const toD = s => { if (!s) return null; const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); };
const addDias = (s, n) => { const d = toD(s); d.setDate(d.getDate() + n); return fromD(d); };
const difDias = (a, b) => Math.round((toD(a) - toD(b)) / 86400000);
const fD = s => s ? s.split('-').reverse().join('/') : '—';
const fDc = s => s ? s.slice(8,10) + '/' + s.slice(5,7) : '—';
// ---- campo de data no formato dd/mm/aa (o campo nativo mostra "7 de dez. de 2026" em alguns celulares)
const isoParaCurta = s => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(2, 4)}` : '';
function curtaParaIso(t) {
  const m = (t || '').match(/^(\d{2})\/(\d{2})\/(\d{2})$/); if (!m) return '';
  const y = 2000 + +m[3], d = new Date(y, +m[2] - 1, +m[1]);
  return d.getFullYear() === y && d.getMonth() === +m[2] - 1 && d.getDate() === +m[1] ? fromD(d) : '';
}
const ICO_TRAVA = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const ICO_CAL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>';
function campoData(nome, valor, extra = '') {
  return `<span class="dt"><input type="text" class="dt-txt" inputmode="numeric" placeholder="dd/mm/aa" maxlength="8" autocomplete="off" value="${h(isoParaCurta(valor))}"><span class="dt-ic" title="Escolher no calendário">${ICO_CAL}<input type="date" class="dt-nat" tabindex="-1" aria-label="Escolher no calendário" value="${h(valor || '')}"></span><input type="hidden"${nome ? ` name="${nome}"` : ''} value="${h(valor || '')}" ${extra}></span>`;
}
function setData(hid, iso) { hid.value = iso || ''; const w = hid.closest('.dt'); w.querySelector('.dt-txt').value = isoParaCurta(iso); w.querySelector('.dt-nat').value = iso || ''; w.querySelector('.dt-txt').classList.remove('inval'); }
const disparar = el => { el.dispatchEvent(new Event('input', {bubbles: true})); el.dispatchEvent(new Event('change', {bubbles: true})); };
const pct = (a, b) => b > 0 ? a / b * 100 : null;
const fP = v => v == null || isNaN(v) ? '—' : v.toFixed(1).replace('.', ',') + '%';
const fN = v => v == null || v === '' || isNaN(v) ? '—' : Number(v).toLocaleString('pt-BR');
const num = v => { const n = parseInt(v, 10); return isNaN(n) ? null : n; };
const soma = (arr, f) => arr.reduce((t, x) => t + (f(x) || 0), 0);
const uid = () => 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const agora = () => new Date().toISOString();
const natural = (a, b) => String(a).localeCompare(String(b), 'pt-BR', {numeric: true, sensitivity: 'base'});
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const VERSAO_APP = '1.12.0';
const DISPOSITIVO = 'd' + Math.random().toString(36).slice(2, 10);
const NO_ARTEFATO = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();

// ---------------- regras do negócio ----------------
const CATS = ['Novilhas', 'Primíparas', 'Multíparas', 'Solteiras', 'Outro'];
// [chave, texto, grupo] — "ver" esconde telas; "fazer" libera ações (estas também são conferidas no banco)
const PERMS = [['painel', 'Ver o painel e os indicadores', 'ver'], ['agenda', 'Ver a agenda de manejos', 'ver'], ['rel', 'Ver relatórios e exportar (PDF/Excel)', 'ver'],
  ['lote', 'Cadastrar lotes novos', 'fazer'], ['editar', 'Editar dados de lotes', 'fazer'],
  ['corrigir', 'Corrigir ou excluir lote com DG lançado', 'fazer'], ['ia', 'Registrar IA e faltou IA', 'fazer'], ['dg', 'Lançar DG1/DG2 e decidir ressincronização', 'fazer'],
  ['dgf', 'Lançar DG geral', 'fazer'], ['excluir', 'Excluir lotes', 'fazer'], ['enviar', 'Enviar resultados (WhatsApp, JPG, PDF)', 'fazer'],
  ['cfg', 'Alterar configurações (fazenda, prazos, retiros, protocolos)', 'fazer'], ['usu', 'Cadastrar usuários e definir senhas', 'fazer']];
const PERFIS = {
  'Administrador':    {painel:1, agenda:1, rel:1, lote:1, editar:1, corrigir:1, ia:1, dg:1, dgf:1, excluir:1, enviar:1, cfg:1, usu:1},
  'Veterinário':      {painel:1, agenda:1, rel:1, lote:1, editar:1, corrigir:0, ia:1, dg:1, dgf:1, excluir:1, enviar:1, cfg:0, usu:0},
  'Gerente':          {painel:1, agenda:1, rel:1, lote:1, editar:0, corrigir:0, ia:1, dg:0, dgf:0, excluir:0, enviar:1, cfg:0, usu:0},
  'Técnico de campo': {painel:1, agenda:1, rel:0, lote:1, editar:0, corrigir:0, ia:1, dg:0, dgf:0, excluir:0, enviar:1, cfg:0, usu:0}
};
const PERFIS_EDITAVEIS = ['Veterinário', 'Gerente', 'Técnico de campo'];
const permPadrao = p => Object.fromEntries(PERMS.map(([k]) => [k, !!(PERFIS[p] || PERFIS['Técnico de campo'])[k]]));
// Permissões do perfil: a tabela salva pelo Administrador em Configurações; sem ela, o padrão
// Tabela salva antes desta versão não tem "editar": segue o antigo "cadastrar e editar" (lote)
const valorPerm = (t, k) => k in t ? !!t[k] : k === 'editar' ? !!t.lote : false;
const permPerfil = p => { if (p === 'Administrador') return permPadrao(p); const t = S.cfg.perfis && S.cfg.perfis[p];
  return t ? Object.fromEntries(PERMS.map(([k]) => [k, valorPerm(t, k)])) : permPadrao(p); };
const CFG0 = {
  nomeFazenda: '', estacao: '26/27', diasRetirada: 8, diasIA: 10, diasDG: 30, diasDGFinal: 60, dataDGGeral: '', dgAntes: 2, dgDepois: 5,
  fazendas: [{sigla: 'AF', nome: 'Água Funda'}, {sigla: 'PO', nome: 'Pontal'}],
  protocolos: ['P4 + BE 8 dias', 'P4 + BE 9 dias', 'J-Synch 6 dias']
};
const ST = {
  protocolo: {t: 'Em protocolo', c: 's-pro'}, aguardando: {t: 'Aguardando DG', c: 's-agu'},
  decisao: {t: 'Decidir ressinc.', c: 's-dec'}, ressinc: {t: 'Ressincronizado', c: 's-res'},
  encerrado: {t: 'IATF encerrada', c: 's-enc'}, finalizado: {t: 'DG final feito', c: 's-fin'}
};
const ATIVOS = ['protocolo', 'aguardando', 'decisao'];

function status(l) {
  if (!(l.inseminadas > 0)) return 'protocolo';
  if (!l.dg) return 'aguardando';
  if (!l.ressinc) return 'decisao';
  if (l.dgFinal) return 'finalizado';
  return l.ressinc === 'sim' ? 'ressinc' : 'encerrado';
}
const rod = l => l.rodada || 1;
// Janela permitida para lançar DG1/DG2: de X dias antes até Y dias depois da data prevista (IA + dias do DG)
function janelaDG(l) {
  const ia = l.dataIA || addDias(l.d0, S.cfg.diasIA), prev = addDias(ia, S.cfg.diasDG);
  return {prev, ini: addDias(prev, -(S.cfg.dgAntes ?? 2)), fim: addDias(prev, S.cfg.dgDepois ?? 5)};
}
const situacaoDG = l => { const j = janelaDG(l), t = hoje(); return t < j.ini ? 'cedo' : t > j.fim ? 'fechado' : 'aberto'; };
const txtJanela = j => `${fD(j.ini)} a ${fD(j.fim)}`;
// DG geral (DG final): só a partir da data definida em Configurações
const dgGeralLiberado = () => !!S.cfg.dataDGGeral && hoje() >= S.cfg.dataDGGeral;
const txtDGGeral = () => S.cfg.dataDGGeral ? (dgGeralLiberado() ? `Liberado desde ${fD(S.cfg.dataDGGeral)}` : `Liberado a partir de ${fD(S.cfg.dataDGGeral)}`) : 'Data do DG geral ainda não definida em Configurações';
const dgNome = l => 'DG' + rod(l);
const rodNome = r => r === 1 ? 'IATF inicial' : (r === 2 ? 'Ressincronização' : (r - 1) + 'ª ressincronização');
const rodCurto = r => r === 1 ? 'IATF 1' : 'Ressinc. ' + (r - 1);

function analisarNome(nome) {
  const r = {}; const n = nome || '';
  const p = n.split(/\s+-\s+/);
  if (p.length >= 2 && /^[A-Za-zÀ-ú]{1,4}$/.test(p[1].trim())) r.fazenda = p[1].trim().toUpperCase();
  const c = n.match(/\bCr\s*(\d+)/i); if (c) r.carimbo = 'Cr' + c[1];
  const e = n.match(/\bEM\s*(\d{2}\/\d{2})/i); if (e) r.estacao = e[1];
  const low = n.toLowerCase();
  if (/novilh|\bnov\b/.test(low)) r.categoria = 'Novilhas';
  else if (/prim/.test(low)) r.categoria = 'Primíparas';
  else if (/mult/.test(low)) r.categoria = 'Multíparas';
  else if (/solt/.test(low)) r.categoria = 'Solteiras';
  return r;
}
// Regra: acrescentar apenas a letra R após o número do lote (Lt03 → Lt03R → Lt03RR)
function nomeRessinc(nome) {
  const m = (nome || '').match(/^(\s*[A-Za-zÀ-ú]+\s*\d+R*)/);
  return m ? m[1] + 'R' + nome.slice(m[1].length) : (nome || 'Lote') + ' R';
}
function curto(l) {
  const m = (l.nome || '').match(/^\s*([A-Za-zÀ-ú]+\s*\d+R*)/);
  const base = m ? m[1].replace(/\s+/g, '') : (l.nome || '').slice(0, 12);
  return l.fazenda ? base + ' ' + l.fazenda : base;
}
const nomeFazenda = () => String(S.cfg.nomeFazenda || '').trim();
const nomeFaz = s => { const f = S.cfg.fazendas.find(x => x.sigla === s); return f ? f.nome : (s || '—'); };

const porId = id => S.lotes.find(l => l.id === id);
const filhoDe = l => S.lotes.find(c => c.origemId === l.id);
function raiz(l) { let x = l, g = 0; while (x && x.origemId && porId(x.origemId) && g++ < 12) x = porId(x.origemId); return x; }
function cadeia(r) { const a = [r]; let x = r, g = 0, f; while ((f = filhoDe(x)) && g++ < 12) { a.push(f); x = f; } return a; }
const raizes = lotes => lotes.filter(l => !l.origemId || !porId(l.origemId));

function met(l) {
  const impl = +l.implantadas || 0, ins = +l.inseminadas || 0, dg = l.dg;
  const diag = dg ? +dg.diagnosticadas || 0 : 0, pr = dg ? +dg.prenhas || 0 : 0;
  const fd = l.dgFinal ? +l.dgFinal.diagnosticadas || 0 : 0, fp = l.dgFinal ? +l.dgFinal.prenhas || 0 : 0;
  const faltouIA = l.faltouIA == null ? null : +l.faltouIA, faltouDG = dg && dg.faltou != null ? +dg.faltou : null;
  return {impl, ins, diag, pr, faltouIA, faltouDG, vaz: dg ? diag - pr : null, servico: pct(ins, impl), concepcao: dg ? pct(pr, ins) : null,
    prenhez: dg ? pct(pr, diag) : null, pVaz: dg ? pct(diag - pr, diag) : null, fd, fp, final: l.dgFinal ? pct(fp, fd) : null};
}
function familia(r) {
  const ch = cadeia(r), ms = ch.map(met);
  const expostas = ms[0].impl, prIATF = soma(ms, m => m.pr);
  const fd = soma(ms, m => m.fd), fp = soma(ms, m => m.fp);
  return {r, ch, ms, expostas, prIATF, acumulada: ch.some(x => x.dg) ? pct(prIATF, expostas) : null, fd, fp, final: fd ? pct(fp, fd) : null};
}
// Agregado de qualquer conjunto de lotes (as fórmulas do prompt)
function agreg(lotes) {
  const ms = lotes.map(met), comDG = lotes.map((l, i) => l.dg ? ms[i] : null).filter(Boolean);
  const r1 = lotes.filter(l => rod(l) === 1).map(met);
  const expostas = soma(r1, m => m.impl), implTot = soma(ms, m => m.impl), insTot = soma(ms, m => m.ins);
  const diag = soma(comDG, m => m.diag), pr = soma(comDG, m => m.pr), insDG = soma(comDG, m => m.ins);
  const fd = soma(ms, m => m.fd), fp = soma(ms, m => m.fp);
  return {n: lotes.length, expostas, implTot, reimpl: implTot - expostas, insTot, insR1: soma(r1, m => m.ins), prR1: soma(lotes.filter(l => rod(l) === 1 && l.dg).map(met), m => m.pr),
    diag, pr, vaz: diag - pr, servico: pct(insTot, implTot), concepcao: pct(pr, insDG), prenhez: pct(pr, diag),
    acumulada: pct(pr, expostas), fd, fp, final: fd ? pct(fp, fd) : null};
}
function agrupar(lotes, chave) {
  const g = new Map();
  lotes.forEach(l => { const k = chave(l) || '—'; if (!g.has(k)) g.set(k, []); g.get(k).push(l); });
  return [...g.entries()].sort((a, b) => natural(a[0], b[0]));
}
function filtrar(f = {}) {
  return S.lotes.filter(l => {
    if (f.estacao && l.estacao !== f.estacao) return false;
    if (f.fazenda && l.fazenda !== f.fazenda) return false;
    if (f.categoria && l.categoria !== f.categoria) return false;
    if (f.lote && raiz(l).id !== f.lote) return false;
    if (f.de && (!l.d0 || l.d0 < f.de)) return false;
    if (f.ate && (!l.d0 || l.d0 > f.ate)) return false;
    return true;
  });
}
function ordenarFamilias(lotes) {
  const ids = new Set(lotes.map(l => l.id)), out = [];
  raizes(S.lotes).sort((a, b) => natural(a.fazenda + a.nome, b.fazenda + b.nome))
    .forEach(r => cadeia(r).forEach(l => { if (ids.has(l.id)) out.push(l); }));
  lotes.forEach(l => { if (!out.includes(l)) out.push(l); });
  return out;
}

// ---------------- agenda automática de manejos ----------------
const TIPOS = {
  D0: {t: 'D0 · Implante', c: '#1f7f99'}, D0R: {t: 'D0 Ressinc.', c: '#6a52b8'}, RET: {t: 'Retirada do implante', c: '#8a978d'},
  IA: {t: 'IATF', c: '#2a8a4a'}, DG: {t: 'DG', c: '#c98200'}, DGF: {t: 'DG final', c: '#b3261e'}
};
function eventos(lotes = S.lotes) {
  const ev = [], t = hoje(), c = S.cfg;
  for (const l of lotes) {
    if (!l.d0) continue;
    const r = rod(l) > 1, ia = l.dataIA || addDias(l.d0, c.diasIA);
    ev.push({data: l.d0, tipo: r ? 'D0R' : 'D0', lote: l, feito: l.d0 < t || l.inseminadas > 0});
    ev.push({data: addDias(l.d0, c.diasRetirada), tipo: 'RET', lote: l, feito: addDias(l.d0, c.diasRetirada) < t || l.inseminadas > 0});
    ev.push({data: ia, tipo: 'IA', lote: l, feito: l.inseminadas > 0});
    ev.push({data: l.dg ? l.dg.data : addDias(ia, c.diasDG), tipo: 'DG', nomeTipo: dgNome(l), lote: l, feito: !!l.dg});
  }
  for (const r of raizes(lotes)) {
    const ch = cadeia(r), ult = ch[ch.length - 1], fam = ch.some(x => x.dgFinal);
    const comFinal = ch.find(x => x.dgFinal);
    if (comFinal) ev.push({data: comFinal.dgFinal.data, tipo: 'DGF', lote: comFinal, feito: true});
    else if (ult.ressinc === 'nao' && ult.dataIA) ev.push({data: c.dataDGGeral || addDias(ult.dataIA, c.diasDGFinal), tipo: 'DGF', lote: r, feito: fam});
  }
  ev.forEach(e => { e.atraso = !e.feito && e.data < t; e.raiz = raiz(e.lote).id; });
  return ev.sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : natural(a.lote.nome, b.lote.nome));
}
// junta manejos do mesmo grupo no mesmo dia (ex.: DG1 + D0 Ressinc. viram um manejo só)
function juntar(evs) {
  const m = new Map();
  evs.forEach(e => { const k = e.data + '|' + e.raiz; if (!m.has(k)) m.set(k, []); m.get(k).push(e); });
  return [...m.values()].map(g => ({data: g[0].data, itens: g, atraso: g.some(e => e.atraso), feito: g.every(e => e.feito),
    titulo: g.map(e => e.nomeTipo || TIPOS[e.tipo].t).join(' + '), lote: g[0].lote, cor: TIPOS[g[0].tipo].c}));
}

// ---------------- estado ----------------
const S = {
  lotes: [], cfg: JSON.parse(JSON.stringify(CFG0)), user: null, modo: 'local', sync: {estado: 'local', pend: 0},
  view: 'inicio', param: null, pilha: [], busca: '', filtroSt: 'todos', fIni: {estacao: '', fazenda: ''},
  fRel: {estacao: '', fazenda: '', categoria: '', lote: '', de: '', ate: ''}, relTipo: 'lote', cal: null, exemplo: false,
  usuarios: [], mostrarTodosDGF: false
};
let charts = [];

// ---------------- persistência ----------------
const K_DADOS = 'giatf.dados.v1', K_CFG = 'giatf.cfg.v1', K_UI = 'giatf.ui.v1';
function carregarLocal() {
  const d = ls.get(K_DADOS, null);
  if (d) { S.lotes = d.lotes || []; S.exemplo = !!d.exemplo; }
  S.cfg = Object.assign(JSON.parse(JSON.stringify(CFG0)), ls.get(K_CFG, {}));
  const ui = ls.get(K_UI, {});
  S.user = {nome: 'Usuário deste aparelho', perfil: PERFIS[ui.perfil] ? ui.perfil : 'Administrador', local: true};
}
function gravarLocal() { if (S.modo === 'local') ls.set(K_DADOS, {lotes: S.lotes, exemplo: S.exemplo}); }
const limpar = o => JSON.parse(JSON.stringify(o));

const Dados = {
  salvar(lista) {
    lista.forEach(l => {
      l.atualizadoEm = agora(); if (!l.criadoEm) l.criadoEm = l.atualizadoEm;
      if (S.user && !l.criadoPor) l.criadoPor = S.user.nome;
      const i = S.lotes.findIndex(x => x.id === l.id); if (i >= 0) S.lotes[i] = l; else S.lotes.push(l);
    });
    if (S.modo === 'nuvem') { gravarCache(); enfileirar(lista.map(l => ({op: 'up', id: l.id, linha: paraLinha(l)}))); }
    else gravarLocal();
  },
  excluir(ids) {
    S.lotes = S.lotes.filter(l => !ids.includes(l.id));
    if (S.modo === 'nuvem') { gravarCache(); enfileirar(ids.map(id => ({op: 'del', id}))); }
    else gravarLocal();
  },
  salvarCfg(cfg) {
    S.cfg = cfg;
    if (S.modo === 'nuvem') { ls.set(K_CFGN, cfg); enfileirar([{op: 'cfg', id: 'cfg', cfg: limpar(cfg)}]); }
    else ls.set(K_CFG, cfg);
  }
};
const pode = k => { const u = S.user; if (!u) return false; if (u.perfil === 'Administrador') return true;
  if (u.permissoes && Object.keys(u.permissoes).length) return valorPerm(u.permissoes, k); return !!permPerfil(u.perfil)[k]; };
// Lote com DG1/DG2 ou DG geral lançado fica travado: só quem tem "corrigir" altera ou exclui
const travado = l => !!(l && (l.dg || l.dgFinal));
const podeAlterar = l => !travado(l) || pode('corrigir');
const podeExcluir = l => pode('excluir') && (pode('corrigir') || (!cadeia(l).some(travado) && !(l.origemId && porId(l.origemId))));
// Retiros liberados para o usuário (null = todos)
const meusRetiros = () => { const u = S.user; return S.modo === 'nuvem' && u && u.perfil !== 'Administrador' && u.retiros && u.retiros.length ? u.retiros : null; };
const veRetiro = f => { const r = meusRetiros(); return !r || r.includes(String(f || '').toUpperCase()); };
const filtrarRetiros = () => { if (meusRetiros()) S.lotes = S.lotes.filter(l => veRetiro(l.fazenda)); };
const TELA_PERM = {inicio: 'painel', agenda: 'agenda', relatorios: 'rel'};
const primeiraTela = () => pode('painel') ? 'inicio' : 'lotes';
const liberado = () => !!(S.user && S.user.ativo && !S.user.troca_senha);

// ---------------- interface: base ----------------
const TITULOS = {usuarios: 'Usuários e acessos', trocaSenha: 'Criar sua senha', espera: 'Acesso', inicio: 'Painel da estação', lotes: 'Lotes', manejos: 'Diagnósticos', agenda: 'Agenda reprodutiva', relatorios: 'Relatórios',
  config: 'Configurações', lote: 'Lote', loteForm: 'Lote', dg: 'Diagnóstico de gestação', dgfinal: 'Diagnóstico final', login: 'Entrar'};
const ABAS = ['inicio', 'lotes', 'manejos', 'agenda', 'relatorios'];

function go(view, param = null, empilhar = true) {
  if (empilhar && !ABAS.includes(view)) S.pilha.push({view: S.view, param: S.param});
  if (ABAS.includes(view)) S.pilha = [];
  S.view = view; S.param = param;
  if (!NO_ARTEFATO && empilhar) try { history.pushState({v: view}, ''); } catch (e) {}
  render(); window.scrollTo(0, 0);
}
function irPara(view, id) { const t = S.pilha[S.pilha.length - 1]; if (t && t.view === view && t.param === id) S.pilha.pop(); go(view, id, false); }
function voltar() {
  const p = S.pilha.pop();
  if (p) { S.view = p.view; S.param = p.param; } else S.view = 'inicio';
  render(); window.scrollTo(0, 0);
}
window.addEventListener('popstate', () => { if (!NO_ARTEFATO && $('#ov').hidden) voltar(); else fecharModal(); });

let tToast;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(tToast); tToast = setTimeout(() => t.hidden = true, 3800); }

let resolverModal = null;
function modal(html, onOpen) {
  $('#sheet').innerHTML = html; $('#ov').hidden = false;
  const f = $('#sheet').querySelector('input,button'); if (f) setTimeout(() => f.focus(), 30);
  if (onOpen) onOpen($('#sheet'));
  return new Promise(r => resolverModal = r);
}
function fecharModal(v = null) { $('#ov').hidden = true; $('#sheet').innerHTML = ''; if (resolverModal) { const r = resolverModal; resolverModal = null; r(v); } }
function confirmar(titulo, texto, ok = 'Confirmar', perigo = false) {
  return modal(`<h2>${h(titulo)}</h2><p class="sub">${h(texto)}</p><div class="acts">
    <button class="btn" data-modal="0">Cancelar</button><button class="btn ${perigo ? 'danger' : 'pri'}" data-modal="1">${h(ok)}</button></div>`);
}
$('#ov').addEventListener('click', e => { if (e.target.id === 'ov') fecharModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#ov').hidden) fecharModal(); });

function atualizarTopo() {
  const sub = !ABAS.includes(S.view) && S.view !== 'login';
  $('#btVoltar').hidden = !sub; $('#logo').hidden = sub;
  let t = TITULOS[S.view] || 'Gestão de Lotes IATF';
  if (S.view === 'lote' && porId(S.param)) t = curto(porId(S.param));
  $('#titulo').textContent = t;
  const nf = nomeFazenda(); $('#subtitulo').textContent = nf; $('#subtitulo').hidden = !nf;
  document.querySelectorAll('#nav button').forEach(b => { b.classList.toggle('on', b.dataset.go === S.view); b.hidden = !!TELA_PERM[b.dataset.go] && !pode(TELA_PERM[b.dataset.go]); });
  $('#nav').hidden = ['login', 'trocaSenha', 'espera'].includes(S.view);
  $('#btSync').hidden = S.modo !== 'nuvem' || !S.user || ['login', 'trocaSenha', 'espera'].includes(S.view);
  const p = $('#sync'), s = S.sync;
  p.className = 'pill ' + ({online: 'on', offline: 'off', pendente: 'pend'}[s.estado] || '');
  p.querySelector('span').textContent = {local: 'Modo local', online: 'Online', offline: 'Offline', pendente: 'Sincronizando ' + s.pend, conectando: 'Conectando…'}[s.estado] || s.estado;
}

function render() {
  if (TELA_PERM[S.view] && S.user && !['login', 'espera', 'trocaSenha'].includes(S.view) && !pode(TELA_PERM[S.view])) { S.view = 'lotes'; S.pilha = []; }
  charts.forEach(c => { try { c.destroy(); } catch (e) {} }); charts = [];
  atualizarTopo();
  const V = {inicio: vInicio, lotes: vLotes, lote: vLote, loteForm: vLoteForm, manejos: vManejos, dg: vDG, dgfinal: vDGFinal,
    agenda: vAgenda, relatorios: vRelatorios, config: vConfig, usuarios: vUsuarios, login: vLogin, espera: vEspera, trocaSenha: vTrocaSenha}[S.view] || vInicio;
  let html; try { html = V(); } catch (e) { console.error(e); html = `<div class="card"><h2>Algo deu errado nesta tela</h2><p class="sub">${h(e.message)}</p></div>`; }
  $('#main').innerHTML = html;
  const fab = (['lotes', 'inicio'].includes(S.view) && pode('lote') && S.lotes.length) ? '<button class="fab" data-act="novoLote">+ Novo lote</button>' : '';
  if (fab) $('#main').insertAdjacentHTML('beforeend', fab);
  if (posRender[S.view]) try { posRender[S.view](); } catch (e) { console.error(e); }
}
const posRender = {};

const opts = (lista, sel, vazio) => (vazio != null ? `<option value="">${h(vazio)}</option>` : '') +
  lista.map(o => { const v = typeof o === 'object' ? o.v : o, t = typeof o === 'object' ? o.t : o; return `<option value="${h(v)}"${String(v) === String(sel) ? ' selected' : ''}>${h(t)}</option>`; }).join('');
const estacoes = () => [...new Set(S.lotes.map(l => l.estacao).filter(Boolean).concat(S.cfg.estacao))].sort().reverse();
const fazendasUsadas = () => [...new Set(S.cfg.fazendas.map(f => f.sigla).concat(S.lotes.map(l => l.fazenda).filter(Boolean)))];
const tagSt = l => { const s = ST[status(l)]; return `<span class="tag ${s.c}">${h(s.t)}</span>`; };

function vVazio() {
  return `<div class="card vazio"><img src="icons/icon-192.png" width="72" height="72" alt="" style="border-radius:16px">
    <h2 style="margin-top:12px">Nenhum lote cadastrado</h2>
    <p>Cadastre o primeiro lote da estação de monta com nome, categoria, quantidade implantada e D0. O app calcula as datas de IA e DG e acompanha o lote até o DG final.</p>
    ${pode('lote') ? `<div class="acts" style="justify-content:center"><button class="btn pri" data-act="novoLote">Cadastrar lote</button>${S.modo === 'local' ? '<button class="btn" data-act="exemplo">Ver com dados de exemplo</button>' : ''}</div>` : ''}</div>`;
}
const bannerExemplo = () => S.exemplo ? `<div class="banner"><span>Você está vendo <b>dados de exemplo</b>. Apague quando for lançar os seus lotes.</span><button class="btn" data-act="apagarExemplo">Apagar exemplo</button></div>` : '';

// ---------------- PAINEL ----------------
function vInicio() {
  if (!S.lotes.length) return vVazio();
  const f = S.fIni, ls_ = filtrar(f), a = agreg(ls_);
  const st = ls_.map(status), ev = juntar(eventos(ls_).filter(e => !e.feito));
  const t = hoje(), em7 = addDias(t, 7);
  const prox = ev.filter(e => e.data >= t && e.data <= em7), atras = ev.filter(e => e.atraso);
  const decid = ls_.filter(l => status(l) === 'decisao');
  const emRess = ls_.filter(l => rod(l) > 1 && ATIVOS.includes(status(l))).length;
  const E = a.expostas || 1;
  const fun = [
    ['Matrizes expostas (implantadas na IATF inicial)', a.expostas, 'var(--acao)'],
    ['Inseminadas na IATF inicial', a.insR1, 'var(--pri2)'],
    ['Prenhas da IATF inicial (DG1)', a.prR1, 'var(--ok)'],
    ['Prenhas acumuladas na IATF (DG1 + ressinc.)', a.pr, 'var(--ress)']
  ];
  const linFun = fun.map(([lb, v, c]) => `<div class="fr"><span class="lb">${h(lb)}</span><span class="vl">${fN(v)} <small class="sub">${fP(pct(v, E))}</small></span><div class="bar"><i style="width:${Math.min(100, (v || 0) / E * 100).toFixed(1)}%;background:${c}"></i></div></div>`);
  if (a.fd) linFun.push(`<div class="fr"><span class="lb">Prenhez no DG final (${fN(a.fd)} diagnosticadas nos lotes com DG final)</span><span class="vl">${fN(a.fp)} <small class="sub">${fP(a.final)}</small></span><div class="bar"><i style="width:${(a.final || 0).toFixed(1)}%;background:var(--fin)"></i></div></div>`);
  const alerts = [
    ...decid.map(l => `<button class="alert bad" data-go="lote" data-id="${h(l.id)}"><b>Decidir</b><span>${h(curto(l))}: as vazias do ${dgNome(l)} vão para ressincronização?</span></button>`),
    ...atras.slice(0, 6).map(e => `<button class="alert bad" data-go="lote" data-id="${h(e.lote.id)}"><b>Atrasado</b><span>${h(e.titulo)} de ${h(curto(e.lote))} — previsto ${fD(e.data)} (${difDias(t, e.data)} dias)</span></button>`),
    ...prox.slice(0, 6).map(e => `<button class="alert" data-go="lote" data-id="${h(e.lote.id)}"><b>${e.data === t ? 'Hoje' : fDc(e.data)}</b><span>${h(e.titulo)} · ${h(curto(e.lote))}</span></button>`)
  ];
  return `${bannerExemplo()}
  <div class="filtros"><select id="fIniEst" aria-label="Estação">${opts(estacoes().map(e => ({v: e, t: 'Estação ' + e})), f.estacao, 'Estação: todas')}</select>
  <select id="fIniFaz" aria-label="Retiro">${opts(fazendasUsadas().map(s => ({v: s, t: nomeFaz(s)})), f.fazenda, 'Retiro: todos')}</select></div>
  <div class="card"><div class="hero"><div><span class="sub">Taxa acumulada da estação</span><div class="big">${fP(a.acumulada)}</div>
    <span class="sub">${fN(a.pr)} prenhas por IATF de ${fN(a.expostas)} expostas${a.final != null ? ` · DG final ${fP(a.final)}` : ''}</span></div>
    <div class="funil">${linFun.join('')}</div></div></div>
  ${painelRodadas(ls_)}
  <div class="kpis">
    <button class="kpi" data-go="lotes" data-st="ativos"><b>${st.filter(s => ATIVOS.includes(s)).length}</b><span>Lotes ativos</span><small>${ls_.length} lotes no total</small></button>
    <button class="kpi" data-go="lotes"><b>${fN(a.expostas)}</b><span>Matrizes implantadas</span><small>+${fN(a.reimpl)} reimplantadas na ressinc.</small></button>
    <button class="kpi" data-go="lotes"><b>${fN(a.insTot)}</b><span>Matrizes inseminadas</span><small>Taxa de serviço ${fP(a.servico)}</small></button>
    <button class="kpi" data-go="lotes"><b>${fN(a.pr)}</b><span>Matrizes prenhas</span><small>Concepção ${fP(a.concepcao)}</small></button>
    <button class="kpi" data-go="relatorios"><b>${fP(a.prenhez)}</b><span>Taxa média de prenhez</span><small>${fN(a.diag)} diagnosticadas</small></button>
    <button class="kpi ${st.filter(s => s === 'aguardando').length ? 'warn' : ''}" data-go="manejos"><b>${st.filter(s => s === 'aguardando').length}</b><span>Lotes aguardando DG</span><small>${decid.length} com decisão pendente</small></button>
    <button class="kpi" data-go="lotes" data-st="ressinc"><b>${emRess}</b><span>Lotes em ressincronização</span><small>${fN(soma(ls_.filter(l => rod(l) > 1 && ATIVOS.includes(status(l))), l => +l.implantadas))} matrizes</small></button>
    <button class="kpi" data-go="agenda"><b>${prox.length}</b><span>Próximos manejos (7 dias)</span><small>${atras.length ? atras.length + ' atrasado(s)' : 'Nada atrasado'}</small></button>
  </div>
  ${alerts.length ? `<div class="card"><h2>Alertas e próximos manejos</h2>${alerts.join('')}</div>` : ''}
  <div class="grid2">
    <div class="card"><h2>Taxa de prenhez por lote</h2><p class="sub">DG de cada rodada (IATF inicial e ressincronizações)</p><div class="chart tall" id="wc1"><canvas id="c1"></canvas></div></div>
    <div class="card"><h2>Prenhez por categoria</h2><p class="sub">IATF inicial, ressincronização e acumulada</p><div class="chart"><canvas id="c2"></canvas></div></div>
    <div class="card"><h2>Evolução da estação de monta</h2><p class="sub">Prenhez acumulada (% das expostas) a cada DG</p><div class="chart"><canvas id="c3"></canvas></div></div>
    <div class="card"><h2>IATF inicial × ressincronizações</h2><p class="sub">Serviço, concepção e prenhez por rodada</p><div class="chart"><canvas id="c4"></canvas></div></div>
  </div>
  ${painelAnalitico(ls_)}`;
}
// ---- Diagnósticos de gestação por IATF (1ª IATF = rodada 1, 2ª IATF = 1ª ressincronização, ...) ----
function resumoRodada(lotes) {
  const comDG = lotes.filter(l => l.dg), semDG = lotes.filter(l => !l.dg), ms = lotes.map(met), mDG = comDG.map(met);
  const impl = soma(ms, m => m.impl), ins = soma(ms, m => m.ins), insDG = soma(mDG, m => m.ins), diag = soma(mDG, m => m.diag), pr = soma(mDG, m => m.pr);
  const comIA = lotes.filter(l => +l.inseminadas > 0);
  return {n: lotes.length, nDG: comDG.length, impl, ins, naoIns: soma(comIA.map(met), m => m.impl - m.ins), implIA: soma(comIA.map(met), m => m.impl),
    insDG, diag, pr, vaz: diag - pr, faltou: Math.max(0, insDG - diag), aguard: soma(semDG.map(met), m => m.ins),
    nAguard: semDG.filter(l => +l.inseminadas > 0).length, nProt: semDG.filter(l => !(+l.inseminadas > 0)).length};
}
function cardRodada(r, lotes, expostas) {
  const x = resumoRodada(lotes), titulo = r === 1 ? '1ª IATF' : `${r}ª IATF`, sub = r === 1 ? 'IATF inicial · DG1' : `${r - 1}ª ressincronização · DG${r}`;
  if (!x.n) return `<div class="card dgr"><h2>${titulo}</h2><p class="sub">${sub}</p><p class="sub" style="margin-top:12px">Nenhum lote nesta rodada com os filtros escolhidos.</p></div>`;
  // Barra sobre as diagnosticadas (bate com a taxa de prenhez); sem DG ainda, mostra quantas aguardam
  const tot = x.diag || x.aguard || 1;
  const seg = (x.diag ? [[x.pr, 'var(--ok)', 'Prenhas'], [x.vaz, 'var(--bad)', 'Vazias']] : [[x.aguard, 'var(--vazia)', 'Aguardando DG']]).filter(z => z[0] > 0);
  const extra = x.diag ? [x.aguard ? `${fN(x.aguard)} aguardando DG` : '', x.faltou ? `${fN(x.faltou)} faltaram ao DG` : ''].filter(Boolean).join(' · ') : '';
  const lin = (lb, v, pc, nota) => `<div class="dgl"><span>${lb}${nota ? `<small>${nota}</small>` : ''}</span><b>${fN(v)}</b><em>${pc == null ? '' : fP(pc)}</em></div>`;
  const fazs = agrupar(lotes, l => l.fazenda), sem = !x.diag;
  const prev = lotes.filter(l => !l.dg && +l.inseminadas > 0).map(l => addDias(l.dataIA || addDias(l.d0, S.cfg.diasIA), S.cfg.diasDG)).sort()[0];
  const porRet = fazs.length > 1 && !sem ? `<div class="scroll" style="margin-top:12px"><table class="tb"><thead><tr><th>Retiro</th><th>Diagnost.</th><th>Prenhas</th><th>Vazias</th><th>Prenhez</th></tr></thead><tbody>${fazs.map(([f, ls]) => { const y = resumoRodada(ls);
      return `<tr><td>${h(nomeFaz(f))}</td><td>${fN(y.diag)}</td><td>${fN(y.pr)}</td><td>${fN(y.vaz)}</td><td><b>${y.diag ? fP(pct(y.pr, y.diag)) : '—'}</b></td></tr>`; }).join('')}
    <tr class="tot"><td>Total</td><td>${fN(x.diag)}</td><td>${fN(x.pr)}</td><td>${fN(x.vaz)}</td><td>${x.diag ? fP(pct(x.pr, x.diag)) : '—'}</td></tr></tbody></table></div>` : '';
  return `<div class="card dgr r${Math.min(r, 3)}"><div class="dgh"><div><h2>${titulo}</h2><p class="sub">${sub} · ${x.n} lote(s), ${x.nDG} com DG</p></div>
      <div class="dgbig">${sem ? `<span>Sem DG ainda</span>${prev ? `<b class="prev">${fDc(prev)}</b><span>1º DG previsto</span>` : ''}` : `<b>${fP(pct(x.pr, x.diag))}</b><span>taxa de prenhez</span>`}</div></div>
    <div class="dgbar" role="img" aria-label="${seg.map(z => `${z[2]} ${z[0]}`).join(', ')}">${seg.map(z => `<i style="width:${(z[0] / tot * 100).toFixed(2)}%;background:${z[1]}" title="${z[2]}: ${fN(z[0])} (${fP(z[0] / tot * 100)})"></i>`).join('')}</div>
    <div class="dgleg">${seg.map(z => `<span><i style="background:${z[1]}"></i>${z[2]} <b>${fN(z[0])}</b> (${fP(z[0] / tot * 100)})</span>`).join('')}${extra ? `<span>${extra}</span>` : ''}</div>
    <div class="dgt">
      ${lin(r === 1 ? 'Matrizes implantadas' : 'Matrizes reimplantadas', x.impl, null)}
      ${lin('Inseminadas', x.ins, pct(x.ins, x.impl), 'taxa de serviço')}
      ${x.naoIns ? lin('Não inseminadas', x.naoIns, pct(x.naoIns, x.implIA), 'das implantadas nos lotes com IA') : ''}
      ${sem ? '' : `${lin('Diagnosticadas', x.diag, pct(x.diag, x.insDG), 'das inseminadas nos lotes com DG')}
      ${lin('Prenhas', x.pr, pct(x.pr, x.diag), 'das diagnosticadas')}
      ${lin('Vazias', x.vaz, pct(x.vaz, x.diag), 'das diagnosticadas')}
      ${x.faltou ? lin('Faltou ao DG', x.faltou, pct(x.faltou, x.insDG), 'das inseminadas nos lotes com DG') : ''}
      ${lin('Concepção', x.pr, pct(x.pr, x.insDG), 'prenhas ÷ inseminadas com DG')}
      ${r > 1 && expostas ? lin('Acréscimo na estação', x.pr, pct(x.pr, expostas), `das ${fN(expostas)} expostas na 1ª IATF`) : ''}
      ${r === 1 && expostas ? lin('Prenhas sobre as expostas', x.pr, pct(x.pr, expostas), 'prenhas ÷ implantadas') : ''}`}
      ${x.aguard ? lin('Aguardando DG', x.aguard, null, `inseminadas em ${x.nAguard} lote(s) ainda sem DG`) : ''}
      ${x.nProt ? lin('Lotes em protocolo', x.nProt, null, 'ainda sem IA') : ''}
    </div>${porRet}</div>`;
}
function painelRodadas(lotes) {
  const maxR = Math.max(2, ...lotes.map(rod)), expostas = soma(lotes.filter(l => rod(l) === 1), l => +l.implantadas || 0);
  const cards = []; for (let r = 1; r <= maxR; r++) cards.push(cardRodada(r, lotes.filter(l => rod(l) === r), expostas));
  return `<div class="sec"><h2>Diagnósticos de gestação por IATF</h2></div><div class="grid2">${cards.join('')}</div>`;
}
function painelAnalitico(lotes) {
  const fazs = agrupar(lotes, l => l.fazenda), prots = agrupar(lotes, l => l.protocolo || 'Não informado');
  const rk = ranking(lotes).slice(0, 5);
  return `<div class="sec"><h2>Painel analítico</h2></div><div class="grid2">
    <div class="card"><h2>Resultado das matrizes expostas</h2><p class="sub">Destino das fêmeas da estação até agora</p><div class="chart"><canvas id="c5"></canvas></div></div>
    <div class="card"><h2>Comparação entre retiros</h2><div class="chart"><canvas id="c6"></canvas></div></div>
    <div class="card"><h2>Ranking dos melhores lotes</h2><p class="sub">Maior taxa de prenhez no DG (mínimo 10 diagnosticadas)</p>
      ${rk.length ? `<div class="rk">${rk.map((x, i) => `<div data-go="lote" data-id="${h(x.l.id)}" style="cursor:pointer"><i>${i + 1}º</i><span class="n">${h(x.l.nome)}<small>${h(x.l.categoria)} · ${rodCurto(rod(x.l))} · ${fN(x.m.pr)}/${fN(x.m.diag)}</small></span><b>${fP(x.m.prenhez)}</b></div>`).join('')}</div>` : '<p class="sub">Aparece após os primeiros diagnósticos.</p>'}</div>
    <div class="card"><h2>Eficiência de cada protocolo</h2><div class="scroll"><table class="tb"><thead><tr><th>Protocolo</th><th>Lotes</th><th>Insem.</th><th>Serviço</th><th>Concepção</th><th>Prenhez</th></tr></thead><tbody>
      ${prots.map(([k, g]) => { const a = agreg(g); return `<tr><td>${h(k)}</td><td>${g.length}</td><td>${fN(a.insTot)}</td><td>${fP(a.servico)}</td><td>${fP(a.concepcao)}</td><td>${fP(a.prenhez)}</td></tr>`; }).join('')}
      </tbody></table></div><p class="help">Concepção = prenhas ÷ inseminadas · Prenhez = prenhas ÷ diagnosticadas</p></div>
  </div>
  <div class="card" style="margin-top:14px"><h2>Comparação entre categorias</h2><div class="scroll"><table class="tb"><thead><tr><th>Categoria</th><th>Expostas</th><th>Serviço</th><th>Prenhez DG1</th><th>Prenhez ressinc.</th><th>Acumulada</th><th>DG final</th></tr></thead><tbody>
    ${agrupar(lotes, l => l.categoria).map(([k, g]) => { const a = agreg(g), r1 = agreg(g.filter(l => rod(l) === 1)), rr = agreg(g.filter(l => rod(l) > 1)); return `<tr><td>${h(k)}</td><td>${fN(a.expostas)}</td><td>${fP(a.servico)}</td><td>${fP(r1.prenhez)}</td><td>${fP(rr.prenhez)}</td><td>${fP(a.acumulada)}</td><td>${fP(a.final)}</td></tr>`; }).join('')}
    </tbody></table></div></div>`;
}
function ranking(lotes) {
  return lotes.filter(l => l.dg && (+l.dg.diagnosticadas || 0) >= 10).map(l => ({l, m: met(l)}))
    .sort((a, b) => b.m.prenhez - a.m.prenhez || b.m.diag - a.m.diag);
}

// ---------------- gráficos ----------------
function corVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#888'; }
function grafico(id, cfg) {
  const c = document.getElementById(id); if (!c || !window.Chart) return;
  Chart.defaults.color = corVar('--ink2'); Chart.defaults.borderColor = corVar('--line');
  Chart.defaults.font.family = 'system-ui,-apple-system,Segoe UI,Roboto,sans-serif'; Chart.defaults.font.size = 12;
  cfg.options = Object.assign({responsive: true, maintainAspectRatio: false, animation: {duration: 350}}, cfg.options || {});
  charts.push(new Chart(c, cfg));
}
const corRod = r => r === 1 ? corVar('--ok') : r === 2 ? corVar('--ress') : corVar('--ress2');
const eixoPct = (max = 100) => ({beginAtZero: true, max, ticks: {callback: v => v + '%'}});
const tipPct = {callbacks: {label: c => `${c.dataset.label ? c.dataset.label + ': ' : ''}${fP(c.parsed.y ?? c.parsed.x ?? c.parsed)}`}};
posRender.inicio = () => {
  const ls_ = filtrar(S.fIni); if (!ls_.length) return;
  const comDG = ordenarFamilias(ls_.filter(l => l.dg));
  const w1 = $('#wc1'); if (w1) w1.style.height = Math.max(160, comDG.length * 30 + 50) + 'px';
  grafico('c1', {type: 'bar', data: {labels: comDG.map(curto), datasets: [{data: comDG.map(l => +met(l).prenhez.toFixed(1)), backgroundColor: comDG.map(l => corRod(rod(l))), borderRadius: 5}]},
    options: {indexAxis: 'y', plugins: {legend: {display: false}, tooltip: {callbacks: {label: c => `${fP(c.parsed.x)} · ${dgNome(comDG[c.dataIndex])}`}}}, scales: {x: eixoPct()}}});
  const cats = agrupar(ls_, l => l.categoria);
  grafico('c2', {type: 'bar', data: {labels: cats.map(c => c[0]), datasets: [
    {label: 'IATF inicial', data: cats.map(([, g]) => r1(agreg(g.filter(l => rod(l) === 1)).prenhez)), backgroundColor: corVar('--ok'), borderRadius: 4},
    {label: 'Ressinc.', data: cats.map(([, g]) => r1(agreg(g.filter(l => rod(l) > 1)).prenhez)), backgroundColor: corVar('--ress'), borderRadius: 4},
    {label: 'Acumulada', data: cats.map(([, g]) => r1(agreg(g).acumulada)), backgroundColor: corVar('--pri2'), borderRadius: 4}]},
    options: {plugins: {tooltip: tipPct, legend: {position: 'bottom'}}, scales: {y: eixoPct()}}});
  const dgs = ls_.filter(l => l.dg).sort((a, b) => a.dg.data < b.dg.data ? -1 : 1), E = agreg(ls_).expostas;
  let acc = 0; const pts = [];
  dgs.forEach(l => { acc += +l.dg.prenhas || 0; const last = pts[pts.length - 1]; if (last && last.x === l.dg.data) last.y = acc; else pts.push({x: l.dg.data, y: acc}); });
  grafico('c3', {type: 'line', data: {labels: pts.map(p => fDc(p.x)), datasets: [{label: 'Prenhez acumulada', data: pts.map(p => r1(pct(p.y, E))), borderColor: corVar('--pri2'), backgroundColor: corVar('--pri2'), tension: .25, fill: false, pointRadius: 4}]},
    options: {plugins: {legend: {display: false}, tooltip: {callbacks: {label: c => `${fP(c.parsed.y)} · ${fN(pts[c.dataIndex].y)} prenhas`}}}, scales: {y: eixoPct()}}});
  const rods = agrupar(ls_, l => rod(l)).sort((a, b) => a[0] - b[0]);
  grafico('c4', {type: 'bar', data: {labels: rods.map(r => rodCurto(+r[0])), datasets: [
    {label: 'Serviço', data: rods.map(([, g]) => r1(agreg(g).servico)), backgroundColor: corVar('--vazia'), borderRadius: 4},
    {label: 'Concepção', data: rods.map(([, g]) => r1(agreg(g).concepcao)), backgroundColor: corVar('--ress'), borderRadius: 4},
    {label: 'Prenhez', data: rods.map(([, g]) => r1(agreg(g).prenhez)), backgroundColor: corVar('--ok'), borderRadius: 4}]},
    options: {plugins: {tooltip: tipPct, legend: {position: 'bottom'}}, scales: {y: eixoPct()}}});
  const a = agreg(ls_), pRess = a.pr - a.prR1;
  const aguard = soma(ls_.filter(l => !l.dg), l => +l.implantadas);
  const vaz = Math.max(0, a.expostas - a.pr - aguard);
  grafico('c5', {type: 'doughnut', data: {labels: ['Prenhas IATF inicial', 'Prenhas ressinc.', 'Em protocolo / aguardando DG', 'Vazias ou descarte'],
    datasets: [{data: [a.prR1, pRess, aguard, vaz], backgroundColor: [corVar('--ok'), corVar('--ress'), '#e0a526', corVar('--vazia')], borderWidth: 0}]},
    options: {cutout: '58%', plugins: {legend: {position: 'bottom'}, tooltip: {callbacks: {label: c => `${c.label}: ${fN(c.parsed)} (${fP(pct(c.parsed, a.expostas))})`}}}}});
  const fz = agrupar(ls_, l => l.fazenda);
  grafico('c6', {type: 'bar', data: {labels: fz.map(f => nomeFaz(f[0])), datasets: [
    {label: 'Prenhez DG1', data: fz.map(([, g]) => r1(agreg(g.filter(l => rod(l) === 1)).prenhez)), backgroundColor: corVar('--ok'), borderRadius: 4},
    {label: 'Acumulada', data: fz.map(([, g]) => r1(agreg(g).acumulada)), backgroundColor: corVar('--pri2'), borderRadius: 4},
    {label: 'DG final', data: fz.map(([, g]) => r1(agreg(g).final)), backgroundColor: corVar('--fin'), borderRadius: 4}]},
    options: {plugins: {tooltip: tipPct, legend: {position: 'bottom'}}, scales: {y: eixoPct()}}});
};
const r1 = v => v == null ? null : +v.toFixed(1);

// ---------------- LOTES ----------------
function vLotes() {
  if (!S.lotes.length) return vVazio();
  const q = S.busca.trim().toLowerCase(), fs = S.filtroSt;
  const FL = [['todos', 'Todos'], ['ativos', 'Ativos'], ['protocolo', 'Em protocolo'], ['aguardando', 'Aguardando DG'], ['decisao', 'Decidir'], ['ressinc', 'Em ressinc.'], ['encerrado', 'Encerrados']];
  let ls_ = S.lotes.filter(l => !q || [l.nome, l.categoria, l.fazenda, nomeFaz(l.fazenda), l.protocolo].join(' ').toLowerCase().includes(q));
  ls_ = ls_.filter(l => { const s = status(l);
    return fs === 'todos' || (fs === 'ativos' && ATIVOS.includes(s)) || (fs === 'ressinc' && rod(l) > 1 && ATIVOS.includes(s)) || (fs === 'encerrado' && ['encerrado', 'finalizado', 'ressinc'].includes(s)) || s === fs; });
  ls_ = ordenarFamilias(ls_);
  return `${bannerExemplo()}<input type="search" id="busca" placeholder="Buscar lote, retiro, categoria…" value="${h(S.busca)}" aria-label="Buscar" style="margin-bottom:10px">
  <div class="chips">${FL.map(([k, t]) => `<button data-act="filtroSt" data-v="${k}" class="${fs === k ? 'on' : ''}">${t}</button>`).join('')}</div>
  <div class="list">${ls_.length ? ls_.map(itemLote).join('') : '<p class="sub">Nenhum lote neste filtro.</p>'}</div>`;
}
function itemLote(l) {
  const m = met(l), r = rod(l);
  return `<button class="item ${r === 2 ? 'filho' : r > 2 ? 'neto' : ''}" data-go="lote" data-id="${h(l.id)}">
    <div class="nm">${h(l.nome)}</div>
    <div class="tags">${tagSt(l)}<span class="tag">${h(l.categoria)}</span><span class="tag">${h(nomeFaz(l.fazenda))}</span>${r > 1 ? `<span class="tag s-res">${rodNome(r)}</span>` : ''}</div>
    <div class="mini"><div><b>${fN(m.impl)}</b><span>Implant.</span></div><div><b>${l.inseminadas > 0 ? fN(m.ins) : '—'}</b><span>Insem.</span></div><div><b>${l.dg ? fN(m.pr) : '—'}</b><span>Prenhas</span></div><div><b>${fP(m.prenhez)}</b><span>${dgNome(l)}</span></div></div>
    <div class="meta">D0 ${fD(l.d0)} · IA ${fD(l.dataIA)}${l.dg ? ' · ' + dgNome(l) + ' ' + fD(l.dg.data) : ''}</div></button>`;
}

function vLote() {
  const l = porId(S.param); if (!l) return '<div class="card">Lote não encontrado.</div>';
  const s = status(l), m = met(l), r = raiz(l), fam = familia(r), filho = filhoDe(l), orig = l.origemId ? porId(l.origemId) : null;
  let passo = '';
  if (s === 'protocolo' && pode('ia')) passo = `<div class="card"><h2>Próximo passo: registrar a IA</h2><p class="sub">IA prevista para ${fD(l.dataIA || addDias(l.d0, S.cfg.diasIA))}.</p><div class="acts"><button class="btn pri" data-act="regIA" data-id="${h(l.id)}">Registrar IA</button></div></div>`;
  if (s === 'aguardando' && pode('dg')) { const j = janelaDG(l), sit = situacaoDG(l);
    passo = `<div class="card"><h2>Próximo passo: ${dgNome(l)}</h2><p class="sub">Previsto para ${fD(j.prev)}. Lançamento permitido de ${txtJanela(j)}.</p>
      ${sit === 'aberto' ? `<div class="acts"><button class="btn pri" data-go="dg" data-id="${h(l.id)}">Registrar ${dgNome(l)}</button></div>`
      : sit === 'cedo' ? `<p class="help"><b>${dgNome(l)} liberado a partir de ${fD(j.ini)}.</b></p>`
      : `<p class="err">Prazo do ${dgNome(l)} encerrado em ${fD(j.fim)}. Para lançar, o administrador precisa ampliar a janela do DG em Configurações.</p>`}</div>`; }
  if (s === 'decisao' && pode('dg')) passo = perguntaRessinc(l);
  if (s === 'decisao' && !pode('dg')) passo = `<div class="card"><p class="sub">Aguardando o veterinário decidir sobre a ressincronização das ${fN(m.vaz)} vazias.</p></div>`;
  if (s === 'ressinc' && filho) passo = `<div class="card"><h2>Vazias em ressincronização</h2><p class="sub">${fN(m.vaz)} vazias do ${dgNome(l)} foram para o lote ${h(filho.nome)}.</p><div class="acts"><button class="btn pri" data-go="lote" data-id="${h(filho.id)}">Abrir ${h(curto(filho))}</button></div></div>`;
  if (s === 'encerrado' && pode('dgf')) passo = `<div class="card"><h2>IATF encerrada</h2><p class="sub">As vazias não foram ressincronizadas. O DG geral (final) entra no fim da estação. ${txtDGGeral()}.</p>${dgGeralLiberado() ? `<div class="acts"><button class="btn pri" data-go="dgfinal" data-id="${h(r.id)}">Registrar DG geral</button></div>` : ''}</div>`;
  const aviso = travado(l) && !pode('corrigir') && (pode('editar') || pode('ia') || pode('dg') || pode('excluir'))
    ? `<p class="trava">${ICO_TRAVA}<span>Lote travado: já tem diagnóstico lançado. Para corrigir algum dado, fale com o administrador.</span></p>` : '';
  return `<div class="card"><h2 style="overflow-wrap:anywhere">${h(l.nome)}</h2>
    <div class="tags">${tagSt(l)}<span class="tag">${h(l.categoria)}</span>${rod(l) > 1 ? `<span class="tag s-res">${rodNome(rod(l))}</span>` : ''}${travado(l) ? `<span class="tag t-trava">${ICO_TRAVA}Travado</span>` : ''}</div>
    ${aviso}
    <div class="kv" style="margin-top:12px">
      <div><span>Retiro</span><b>${h(nomeFaz(l.fazenda))}</b></div><div><span>Estação de monta</span><b>${h(l.estacao || '—')}</b></div>
      <div><span>Carimbo</span><b>${h(l.carimbo || '—')}</b></div><div><span>Protocolo</span><b>${h(l.protocolo || '—')}</b></div>
      <div><span>D0${rod(l) > 1 ? ' ressinc.' : ''}</span><b>${fD(l.d0)}</b></div><div><span>Data da IA</span><b>${fD(l.dataIA)}</b></div>
      ${orig ? `<div><span>Lote de origem</span><b><a href="#" data-go="lote" data-id="${h(orig.id)}">${h(curto(orig))}</a></b></div>` : ''}
    </div></div>
  ${passo}
  <div class="card"><h2>Indicadores do lote</h2>
    <div class="res" style="margin-top:10px">
      <div><b>${fN(m.impl)}</b><span>Implantadas</span></div><div><b>${l.inseminadas > 0 ? fN(m.ins) : '—'}</b><span>Inseminadas</span></div>
      <div><b>${l.inseminadas > 0 ? fN(m.faltouIA || 0) : '—'}</b><span>Faltou IA</span></div><div><b>${l.dg ? fN(m.faltouDG || 0) : '—'}</b><span>Faltou ao ${dgNome(l)}</span></div>
      <div><b>${fP(m.servico)}</b><span>Taxa de serviço</span></div><div><b>${fP(m.concepcao)}</b><span>Taxa de concepção</span></div>
      <div class="p"><b>${l.dg ? fN(m.pr) : '—'}</b><span>Prenhas ${dgNome(l)}</span></div><div class="v"><b>${l.dg ? fN(m.vaz) : '—'}</b><span>Vazias ${dgNome(l)}</span></div>
      <div class="p"><b>${fP(m.prenhez)}</b><span>Taxa de prenhez ${dgNome(l)}</span></div><div class="v"><b>${fP(m.pVaz)}</b><span>% de vazias</span></div>
    </div>
    ${l.dg ? `<p class="help">${dgNome(l)} em ${fD(l.dg.data)} · ${fN(m.diag)} diagnosticadas</p>` : ''}
    ${l.dgFinal ? `<p class="help"><b>DG final</b> em ${fD(l.dgFinal.data)}: ${fN(m.fp)} prenhas de ${fN(m.fd)} (${fP(m.final)})</p>` : ''}
  </div>
  <div class="card"><h2>Histórico do grupo</h2><p class="sub">IATF inicial e ressincronizações · acumulada ${fP(fam.acumulada)} (${fN(fam.prIATF)} de ${fN(fam.expostas)} expostas)${fam.final != null ? ` · DG final ${fP(fam.final)}` : ''}</p>
    <div class="tl" style="margin-top:12px">${fam.ch.map((x, i) => { const mx = fam.ms[i]; return `<button class="ev ${x.id === l.id ? 'cur' : ''}" data-go="lote" data-id="${h(x.id)}">
      <b>${rodNome(rod(x))} · ${h(curto(x))}</b><div class="sub">D0 ${fD(x.d0)} · IA ${fD(x.dataIA)} · ${fN(mx.impl)} impl. · ${x.inseminadas > 0 ? fN(mx.ins) : '—'} insem.</div>
      <div class="sub">${x.dg ? `${dgNome(x)} ${fD(x.dg.data)}: <b>${fN(mx.pr)}/${fN(mx.diag)} = ${fP(mx.prenhez)}</b>` : `${dgNome(x)} pendente`}${x.ressinc ? ` · ressinc.: ${x.ressinc === 'sim' ? 'sim' : 'não'}` : ''}</div></button>`; }).join('')}</div></div>
  <div class="acts">
    ${pode('editar') && podeAlterar(l) ? `<button class="btn" data-go="loteForm" data-id="${h(l.id)}">Editar dados</button>` : ''}
    ${pode('ia') && l.inseminadas > 0 && podeAlterar(l) ? `<button class="btn" data-act="regIA" data-id="${h(l.id)}">Corrigir IA</button>` : ''}
    ${pode('dg') && l.dg && podeAlterar(l) ? `<button class="btn" data-go="dg" data-id="${h(l.id)}">Corrigir ${dgNome(l)}</button>` : ''}
    ${pode('dg') && l.ressinc && podeAlterar(l) && (!filhoDe(l) || pode('excluir')) ? `<button class="btn" data-act="mudarDecisao" data-id="${h(l.id)}">Alterar decisão de ressinc.</button>` : ''}
    ${pode('dgf') && rod(l) === 1 && l.dg && dgGeralLiberado() && (!l.dgFinal || pode('corrigir')) ? `<button class="btn" data-go="dgfinal" data-id="${h(l.id)}">DG geral</button>` : ''}
    ${pode('enviar') && l.inseminadas > 0 ? `<button class="btn ok" data-act="enviar" data-id="${h(l.id)}" data-v="ia">Enviar resultado da IATF</button>` : ''}
    ${pode('enviar') && l.dg ? `<button class="btn ok" data-act="enviar" data-id="${h(l.id)}" data-v="dg">Enviar resultado do ${dgNome(l)}</button>` : ''}
    ${pode('enviar') && l.dgFinal ? `<button class="btn ok" data-act="enviar" data-id="${h(l.id)}" data-v="dgf">Enviar resultado do DG geral</button>` : ''}
    ${podeExcluir(l) ? `<button class="btn danger" data-act="excluirLote" data-id="${h(l.id)}">Excluir lote</button>` : ''}
  </div>`;
}
function perguntaRessinc(l) {
  const m = met(l);
  return `<div class="ask"><h2>As matrizes vazias irão para ressincronização?</h2>
    <p>${dgNome(l)}: ${fN(m.pr)} prenhas e <b>${fN(m.vaz)} vazias</b>. Se sim, o app cria o lote <b>${h(nomeRessinc(l.nome))}</b> com as ${fN(m.vaz)} vazias, herdando categoria, retiro, estação e histórico.</p>
    <div class="acts"><button class="btn" data-act="ressinc" data-v="sim" data-id="${h(l.id)}">Sim, ressincronizar</button><button class="btn nao" data-act="ressinc" data-v="nao" data-id="${h(l.id)}">Não</button></div></div>`;
}

// ---------------- formulário de lote (inclui dados da ressincronização) ----------------
function selRetiro(val) {
  const lista = S.cfg.fazendas.filter(f => veRetiro(f.sigla)).map(f => ({v: f.sigla, t: `${f.nome} (${f.sigla})`}));
  if (val && !lista.some(x => x.v === val)) lista.push({v: val, t: val});
  return opts(lista, val || (meusRetiros() && lista.length === 1 ? lista[0].v : ''), 'Selecione o retiro');
}
function selProtocolo(val) {
  const lista = [...S.cfg.protocolos];
  if (val && !lista.includes(val)) lista.push(val);
  return opts(lista, val || '', 'Selecione o protocolo');
}
function vLoteForm() {
  const l = S.param ? porId(S.param) : null, novo = !l, rs = l && rod(l) > 1;
  if (novo ? !pode('lote') : !(pode('editar') && podeAlterar(l)))
    return `<div class="card"><h2>${novo ? 'Novo lote' : 'Editar lote'}</h2><p class="sub">${novo ? 'Seu usuário não tem permissão para cadastrar lotes.' : travado(l) ? 'Este lote já tem diagnóstico lançado e está travado. Para corrigir, fale com o administrador.' : 'Seu usuário não tem permissão para editar lotes.'}</p><div class="acts"><button class="btn" data-act="voltar">Voltar</button></div></div>`;
  const v = l || {nome: '', categoria: '', fazenda: '', estacao: S.cfg.estacao, carimbo: '', protocolo: '', implantadas: '', d0: hoje(), dataIA: addDias(hoje(), S.cfg.diasIA), inseminadas: ''};
  const orig = rs ? porId(l.origemId) : null;
  return `<form class="card" data-form="lote" novalidate>
    <h2>${novo ? 'Novo lote' : rs ? 'Dados da ressincronização' : 'Editar lote'}</h2>
    ${rs ? `<p class="sub">Herdado de ${h(orig ? orig.nome : 'lote de origem')}: ${h(l.categoria)} · ${h(nomeFaz(l.fazenda))} · estação ${h(l.estacao)}</p>` : '<p class="sub">Campos com * são obrigatórios. Datas de IA e DG são calculadas pelo D0 e podem ser ajustadas.</p>'}
    <div style="height:12px"></div>
    <label class="f"><span>Nome do lote <em>*</em></span><input type="text" name="nome" id="fNome" value="${h(v.nome)}" placeholder="Lt03 - AF - Mult. Cr10 EM 26/27" autocomplete="off" required>
      <small>${rs ? 'Lote de ressincronização: o R vem logo após o número.' : 'Ao digitar no padrão Lt03 - AF - Mult. Cr10 EM 26/27, o app preenche retiro, categoria, carimbo e estação.'}</small></label>
    ${rs ? '' : `
    <div class="f"><span>Categoria animal <em>*</em></span><div class="seg">${CATS.map(c => `<label><input type="radio" name="categoria" value="${h(c)}"${v.categoria === c ? ' checked' : ''}><span>${h(c)}</span></label>`).join('')}</div></div>
    <div class="row2"><label class="f"><span>Retiro</span><select name="fazenda" id="fFaz">${selRetiro(v.fazenda)}</select></label>
      <label class="f"><span>Estação de monta</span><input type="text" name="estacao" value="${h(v.estacao)}" placeholder="26/27"></label></div>
    <div class="row2"><label class="f"><span>Carimbo</span><input type="text" name="carimbo" value="${h(v.carimbo)}" placeholder="Cr10"></label>
      <label class="f"><span>Protocolo</span><select name="protocolo">${selProtocolo(v.protocolo)}</select></label></div>
    ${pode('cfg') ? '<p class="help" style="margin:-6px 0 14px">Para incluir ou renomear retiros e protocolos, use Configurações.</p>' : ''}`}
    ${rs ? `<label class="f"><span>Protocolo da ressincronização</span><select name="protocolo">${selProtocolo(v.protocolo)}</select></label>` : ''}
    <div class="row2"><label class="f"><span>${rs ? 'D0 ressinc.' : 'Data D0'} <em>*</em></span>${campoData('d0', v.d0, 'id="fD0"')}</label>
      <label class="f"><span>Qtd. implantada <em>*</em></span><input type="number" name="implantadas" inputmode="numeric" min="1" value="${h(v.implantadas)}">${rs && orig && orig.dg ? `<small>Vazias no ${dgNome(orig)}: ${fN(met(orig).vaz)}</small>` : ''}</label></div>
    <div class="row2"><label class="f"><span>${rs ? 'Data IA ressinc.' : 'Data da IA'}</span>${campoData('dataIA', v.dataIA, 'id="fIA"')}<small>Padrão: D0 + ${S.cfg.diasIA} dias</small></label>
      <label class="f"><span>Qtd. inseminada</span><input type="number" name="inseminadas" inputmode="numeric" min="0" value="${h(v.inseminadas)}"><small>Preencha no dia da IA</small></label></div>
    <div class="row2"><label class="f"><span>Faltou IA (qtd.)</span><input type="number" name="faltouIA" inputmode="numeric" min="0" value="${h(v.faltouIA ?? '')}"><small>Implantadas que não vieram à IATF</small></label><div></div></div>
    <div class="err" id="fErr"></div>
    <div class="acts"><button type="button" class="btn" data-act="voltar">Cancelar</button><button class="btn pri" type="submit">${novo ? 'Cadastrar lote' : 'Salvar'}</button></div>
  </form>`;
}
posRender.loteForm = () => {
  const n = $('#fNome'), d0 = $('#fD0'), ia = $('#fIA');
  let iaManual = !!(S.param && porId(S.param) && porId(S.param).dataIA && porId(S.param).d0 && difDias(porId(S.param).dataIA, porId(S.param).d0) !== S.cfg.diasIA);
  ia.addEventListener('input', () => iaManual = true);
  d0.addEventListener('input', () => { if (!iaManual && d0.value) setData(ia, addDias(d0.value, S.cfg.diasIA)); });
  if (!S.param) n.addEventListener('input', () => {
    const r = analisarNome(n.value), f = n.form;
    if (r.fazenda) { if (![...f.fazenda.options].some(o => o.value === r.fazenda)) f.fazenda.add(new Option(r.fazenda, r.fazenda)); f.fazenda.value = r.fazenda; } if (r.carimbo) f.carimbo.value = r.carimbo; if (r.estacao) f.estacao.value = r.estacao;
    if (r.categoria) { const x = f.querySelector(`input[name=categoria][value="${r.categoria}"]`); if (x) x.checked = true; }
  });
};
function salvarLoteForm(f) {
  const old = S.param ? porId(S.param) : null, fd = new FormData(f), err = $('#fErr');
  const v = k => (fd.get(k) || '').toString().trim();
  const o = Object.assign({}, old || {id: uid(), rodada: 1, origemId: null, dg: null, ressinc: null, dgFinal: null});
  o.nome = v('nome'); o.d0 = v('d0'); o.dataIA = v('dataIA') || (o.d0 ? addDias(o.d0, S.cfg.diasIA) : '');
  o.implantadas = num(v('implantadas')); o.inseminadas = num(v('inseminadas')); o.faltouIA = num(v('faltouIA')); o.protocolo = v('protocolo');
  if (rod(o) === 1) { o.categoria = v('categoria'); o.fazenda = v('fazenda').toUpperCase(); o.estacao = v('estacao'); o.carimbo = v('carimbo'); }
  const e = [];
  if (!o.nome) e.push('Informe o nome do lote.');
  if (!o.categoria) e.push('Escolha a categoria animal.');
  if (!(o.implantadas > 0)) e.push('Informe a quantidade implantada.');
  if (!o.d0) e.push('Informe a data D0.');
  if (o.inseminadas != null && o.inseminadas > o.implantadas) e.push('Inseminadas não pode ser maior que implantadas.');
  if ((o.inseminadas || 0) + (o.faltouIA || 0) > o.implantadas) e.push('Inseminadas + faltou IA não pode passar das implantadas.');
  if (o.dataIA && o.d0 && o.dataIA < o.d0) e.push('A data da IA não pode ser antes do D0.');
  if (S.lotes.some(x => x.id !== o.id && x.nome.trim().toLowerCase() === o.nome.toLowerCase())) e.push('Já existe um lote com esse nome.');
  if (!veRetiro(o.fazenda)) e.push(o.fazenda ? `Você não tem acesso ao retiro ${o.fazenda}. Seus retiros: ${meusRetiros().join(', ')}.` : 'Escolha o retiro.');
  if (e.length) { err.innerHTML = e.map(h).join('<br>'); err.scrollIntoView({block: 'center'}); return; }
  if (o.fazenda && !S.cfg.fazendas.some(x => x.sigla === o.fazenda) && pode('cfg')) Dados.salvarCfg(Object.assign({}, S.cfg, {fazendas: [...S.cfg.fazendas, {sigla: o.fazenda, nome: o.fazenda}]}));
  Dados.salvar([o]); toast(old ? 'Lote salvo.' : 'Lote cadastrado.');
  irPara('lote', o.id);
}

// ---------------- IA rápida ----------------
async function regIA(id) {
  if (!podeAlterar(porId(id))) { toast('Lote travado: já tem diagnóstico lançado.'); return; }
  const l = porId(id), prev = l.dataIA || addDias(l.d0, S.cfg.diasIA);
  const r = await modal(`<form data-form="ia"><h2>Registrar IA · ${h(curto(l))}</h2><p class="sub">${fN(l.implantadas)} matrizes implantadas em ${fD(l.d0)}</p><div style="height:10px"></div>
    <label class="f"><span>Data da IA</span>${campoData('data', prev)}</label>
    <div class="row2"><label class="f"><span>Qtd. inseminada</span><input type="number" name="qtd" inputmode="numeric" min="0" max="${h(l.implantadas)}" value="${h(l.inseminadas ?? l.implantadas)}"></label>
    <label class="f"><span>Faltou IA (qtd.)</span><input type="number" name="faltou" inputmode="numeric" min="0" value="${h(l.faltouIA ?? 0)}"></label></div>
    <p class="help" id="iaConta"></p>
    <div class="err" id="mErr"></div><div class="acts"><button type="button" class="btn" data-modal="0">Cancelar</button><button class="btn pri" type="submit">Salvar IA</button></div></form>`);
  if (!r) return;
  Dados.salvar([Object.assign({}, l, {dataIA: r.data, inseminadas: r.qtd, faltouIA: r.faltou})]); toast('IA registrada. Taxa de serviço ' + fP(pct(r.qtd, l.implantadas))); render();
  setTimeout(() => compartilhar([id], 'ia'), 250);
}

// ---------------- DG (DG1, DG2…) ----------------
function vDG() {
  const l = porId(S.param); if (!l) return '';
  const j = janelaDG(l), sit = situacaoDG(l);
  if (l.dg && !podeAlterar(l)) return `<div class="card"><h2>${dgNome(l)} já lançado</h2><p class="sub">${h(l.nome)}</p><p class="help">Lote travado. Para corrigir o diagnóstico, fale com o administrador.</p><div class="acts"><button class="btn" data-act="voltar">Voltar</button></div></div>`;
  if (!l.dg && sit !== 'aberto') return `<div class="card"><h2>${dgNome(l)} fora do prazo</h2><p class="sub">${h(l.nome)}</p><p class="${sit === 'cedo' ? 'help' : 'err'}">${sit === 'cedo' ? `${dgNome(l)} liberado a partir de ${fD(j.ini)} (previsto ${fD(j.prev)}).` : `Prazo encerrado em ${fD(j.fim)}. O administrador pode ampliar a janela do DG em Configurações.`}</p><div class="acts"><button class="btn" data-act="voltar">Voltar</button></div></div>`;
  const d = l.dg || {data: hoje(), diagnosticadas: l.inseminadas || l.implantadas, prenhas: '', faltou: 0};
  return `<form class="card" data-form="dg" novalidate><h2>Diagnóstico de gestação ${rod(l)} (${dgNome(l)})</h2><p class="sub" style="overflow-wrap:anywhere">${h(l.nome)} · ${fN(l.inseminadas)} inseminadas em ${fD(l.dataIA)}</p><div style="height:12px"></div>
    <label class="f"><span>Data do ${dgNome(l)}</span>${campoData('data', d.data)}<small>Permitido de ${txtJanela(j)} (previsto ${fD(j.prev)})</small></label>
    <div class="row2"><label class="f"><span>Matrizes diagnosticadas</span><input type="number" name="diag" id="dgD" inputmode="numeric" min="1" value="${h(d.diagnosticadas)}"></label>
    <label class="f"><span>Matrizes prenhas</span><input type="number" name="pr" id="dgP" inputmode="numeric" min="0" value="${h(d.prenhas)}"></label></div>
    <div class="row2"><label class="f"><span>Faltou ao ${dgNome(l)} (qtd.)</span><input type="number" name="faltou" id="dgF" inputmode="numeric" min="0" value="${h(d.faltou ?? 0)}" data-ins="${h(l.inseminadas || 0)}"><small>Inseminadas que não vieram ao diagnóstico</small></label><div></div></div>
    <div class="res" id="dgRes"></div>
    <p class="help">Taxa de prenhez ${dgNome(l)} = (prenhas ÷ diagnosticadas) × 100</p>
    <div class="err" id="fErr"></div>
    <div class="acts"><button type="button" class="btn" data-act="voltar">Cancelar</button><button class="btn pri" type="submit">Salvar ${dgNome(l)}</button></div></form>`;
}
posRender.dg = () => {
  const calc = () => { const d = num($('#dgD').value) || 0, p = num($('#dgP').value) || 0;
    $('#dgRes').innerHTML = `<div class="p"><b>${fN(p)}</b><span>Prenhas</span></div><div class="v"><b>${fN(Math.max(0, d - p))}</b><span>Vazias</span></div><div class="p"><b>${fP(pct(p, d))}</b><span>Taxa de prenhez</span></div><div class="v"><b>${fP(pct(d - p, d))}</b><span>% de vazias</span></div>`; };
  // ao informar quem faltou, as diagnosticadas se ajustam (inseminadas − faltou), enquanto não forem digitadas à mão
  let diagManual = !!porId(S.param).dg;
  $('#dgD').addEventListener('input', () => { diagManual = true; calc(); });
  $('#dgF').addEventListener('input', () => { const ins = +$('#dgF').dataset.ins, fa = num($('#dgF').value) || 0; if (!diagManual && ins) $('#dgD').value = Math.max(0, ins - fa); calc(); });
  $('#dgP').addEventListener('input', calc); calc();
};
async function salvarDG(f) {
  const l = porId(S.param), d = num(f.diag.value), p = num(f.pr.value), fa = num(f.faltou.value) || 0, err = $('#fErr');
  const e = [];
  const j = janelaDG(l);
  if (!f.data.value) e.push('Informe a data do DG.');
  else if (f.data.value < j.ini || f.data.value > j.fim) e.push(`A data do ${dgNome(l)} precisa estar entre ${fD(j.ini)} e ${fD(j.fim)}: de ${S.cfg.dgAntes ?? 2} dia(s) antes a ${S.cfg.dgDepois ?? 5} dia(s) depois do previsto (${fD(j.prev)}).`);
  else if (f.data.value > hoje()) e.push('A data do DG não pode ser futura.');
  if (!(d > 0)) e.push('Informe as matrizes diagnosticadas.');
  if (p == null || p < 0) e.push('Informe as matrizes prenhas.');
  if (d && p > d) e.push('Prenhas não pode ser maior que diagnosticadas.');
  if (fa < 0) e.push('Faltou ao DG não pode ser negativo.');
  if (e.length) { err.innerHTML = e.join('<br>'); return; }
  if (d > (l.implantadas || 0)) { if (!await confirmar('Conferir números', `Diagnosticadas (${d}) é maior que implantadas (${l.implantadas}). Salvar mesmo assim?`, 'Salvar')) return; }
  if (l.inseminadas && d + fa > l.inseminadas) { if (!await confirmar('Conferir números', `Diagnosticadas (${d}) + faltou ao DG (${fa}) = ${d + fa}, mais que as ${l.inseminadas} inseminadas. Salvar mesmo assim?`, 'Salvar')) return; }
  const novo = Object.assign({}, l, {dg: {data: f.data.value, diagnosticadas: d, prenhas: p, faltou: fa}});
  Dados.salvar([novo]); irPara('lote', l.id); setTimeout(() => compartilhar([l.id], 'dg'), 250);
  if (!l.ressinc) toast(`${dgNome(l)} salvo: ${fP(pct(p, d))} de prenhez.`);
  else { const fi = filhoDe(l); toast(fi && fi.implantadas !== d - p ? `${dgNome(l)} corrigido. Confira a quantidade implantada no lote ${curto(fi)}.` : `${dgNome(l)} corrigido.`); }
}
async function decidir(id, v) {
  const l = porId(id), m = met(l);
  if (v === 'nao') {
    Dados.salvar([Object.assign({}, l, {ressinc: 'nao'})]); toast('Decisão salva: as vazias não vão para ressincronização.'); render(); return;
  }
  const fi = {
    id: uid(), nome: nomeRessinc(l.nome), categoria: l.categoria, fazenda: l.fazenda, estacao: l.estacao, carimbo: l.carimbo, protocolo: l.protocolo,
    rodada: rod(l) + 1, origemId: l.id, raizId: raiz(l).id, implantadas: m.vaz, d0: l.dg.data, dataIA: addDias(l.dg.data, S.cfg.diasIA),
    inseminadas: null, dg: null, ressinc: null, dgFinal: null
  };
  Dados.salvar([Object.assign({}, l, {ressinc: 'sim', filhoId: fi.id}), fi]);
  if (pode('editar')) { toast(`Lote ${fi.nome.split(' - ')[0]} criado com ${m.vaz} matrizes. Confira os dados da ressincronização.`); go('loteForm', fi.id); }
  else { toast(`Lote ${fi.nome.split(' - ')[0]} criado com ${m.vaz} matrizes.`); irPara('lote', fi.id); }
}
async function mudarDecisao(id) {
  const l = porId(id), fi = filhoDe(l);
  if (!podeAlterar(l)) { toast('Lote travado: só o administrador muda a decisão.'); return; }
  if (fi) {
    const desc = cadeia(fi);
    if (!await confirmar('Desfazer ressincronização?', `Para mudar a decisão, o lote ${fi.nome}${desc.length > 1 ? ' e os seguintes' : ''} será excluído (${desc.length} lote(s)).`, 'Excluir e desfazer', true)) return;
    Dados.excluir(desc.map(x => x.id));
  }
  Dados.salvar([Object.assign({}, l, {ressinc: null, filhoId: null})]); render();
}
async function excluirLote(id) {
  const l = porId(id), desc = cadeia(l);
  if (!podeExcluir(l)) { toast('Lote travado: já tem diagnóstico lançado.'); return; }
  if (!await confirmar('Excluir lote?', desc.length > 1 ? `Serão excluídos ${l.nome} e ${desc.length - 1} lote(s) de ressincronização ligados a ele.` : `O lote ${l.nome} será excluído.`, 'Excluir', true)) return;
  const pai = l.origemId ? porId(l.origemId) : null;
  Dados.excluir(desc.map(x => x.id));
  if (pai) Dados.salvar([Object.assign({}, pai, {ressinc: null, filhoId: null})]);
  toast('Lote excluído.'); S.pilha = []; go('lotes');
}

// ---------------- DIAGNÓSTICOS (aba) ----------------
function vManejos() {
  if (!S.lotes.length) return vVazio();
  const t = hoje(), L = ordenarFamilias(S.lotes);
  const dec = L.filter(l => status(l) === 'decisao'), ag = L.filter(l => status(l) === 'aguardando'), pro = L.filter(l => status(l) === 'protocolo');
  const enc = raizes(S.lotes).filter(r => { const ch = cadeia(r), u = ch[ch.length - 1]; return u.ressinc === 'nao' && !ch.some(x => x.dgFinal); });
  const linha = (l, extra, bt) => `<div class="item" data-go="lote" data-id="${h(l.id)}"><div class="nm">${h(l.nome)}</div><div class="meta">${extra}</div>${bt ? `<div class="acts" style="margin-top:8px">${bt}</div>` : ''}</div>`;
  return `${bannerExemplo()}
  ${dec.length ? `<div class="sec"><h2>Decisão de ressincronização (${dec.length})</h2></div><div class="list">${dec.map(l => pode('dg') ? perguntaRessinc(l).replace('<div class="ask">', `<div class="ask"><div style="font-size:14px;opacity:.85;margin-bottom:4px;overflow-wrap:anywhere">${h(l.nome)}</div>`) : linha(l, 'Aguardando decisão do veterinário')).join('')}</div>` : ''}
  <div class="sec"><h2>Aguardando diagnóstico (${ag.length})</h2></div>
  <div class="list">${ag.length ? ag.map(l => { const j = janelaDG(l), sit = situacaoDG(l); return linha(l, `${dgNome(l)} previsto ${fD(j.prev)} · permitido de ${txtJanela(j)}${sit === 'fechado' ? ' · <b style="color:var(--bad)">prazo encerrado</b>' : sit === 'cedo' ? ` · liberado em ${difDias(j.ini, t)} dia(s)` : ' · <b style="color:var(--ok)">liberado</b>'} · ${fN(l.inseminadas)} inseminadas`, pode('dg') && sit === 'aberto' ? `<button class="btn pri" data-go="dg" data-id="${h(l.id)}">Registrar ${dgNome(l)}</button>` : ''); }).join('') : '<p class="sub">Nenhum lote aguardando DG.</p>'}</div>
  <div class="sec"><h2>DG geral (final)</h2></div>
  <div class="card"><p class="sub" style="margin:0"><b>${txtDGGeral()}.</b> ${enc.length ? `${enc.length} grupo(s) com IATF encerrada e sem DG geral.` : 'Lance o DG geral de um ou vários lotes de uma vez.'}</p>
    ${pode('dgf') && dgGeralLiberado() ? '<div class="acts"><button class="btn pri" data-go="dgfinal">Lançar DG geral</button></div>' : pode('cfg') && !S.cfg.dataDGGeral ? '<div class="acts"><button class="btn" data-go="config">Definir data em Configurações</button></div>' : ''}</div>
  <div class="sec"><h2>Em protocolo (${pro.length})</h2></div>
  <div class="list">${pro.length ? pro.map(l => linha(l, `D0 ${fD(l.d0)} · IA prevista ${fD(l.dataIA)} · ${fN(l.implantadas)} implantadas`, pode('ia') ? `<button class="btn" data-act="regIA" data-id="${h(l.id)}">Registrar IA</button>` : '')).join('') : '<p class="sub">Nenhum lote em protocolo.</p>'}</div>`;
}

// ---------------- DG FINAL (um ou vários lotes) ----------------
function vDGFinal() {
  if (!pode('dgf')) return '<div class="card"><h2>DG geral</h2><p class="sub">Seu usuário não tem permissão para lançar o DG geral.</p></div>';
  if (!dgGeralLiberado()) return `<div class="card"><h2>DG geral</h2><p class="sub">${txtDGGeral()}.</p><div class="acts"><button class="btn" data-act="voltar">Voltar</button>${pode('cfg') ? '<button class="btn pri" data-go="config">Ir para Configurações</button>' : ''}</div></div>`;
  const sel = S.param, todos = S.mostrarTodosDGF;
  let cand = raizes(S.lotes).filter(r => todos || r.id === sel || cadeia(r).some(x => x.dgFinal) || cadeia(r).slice(-1)[0].ressinc === 'nao');
  if (todos) cand = ordenarFamilias(S.lotes);
  cand = ordenarFamilias(cand);
  const dt = (cand.map(l => l.dgFinal && l.dgFinal.data).find(Boolean)) || hoje();  // já liberado: hoje >= data do DG geral
  return `<form data-form="dgfinal" novalidate><div class="card"><h2>Diagnóstico final</h2><p class="sub">Marque os lotes, informe diagnosticadas e prenhas. Normalmente feito no lote original, com todas as matrizes do grupo (IATF, ressincronização e repasse).</p><div style="height:10px"></div>
    <label class="f"><span>Data do DG geral</span>${campoData('data', dt)}<small>A partir de ${fD(S.cfg.dataDGGeral)}, até hoje</small></label>
    <label class="check"><input type="checkbox" id="dgfTodos" ${todos ? 'checked' : ''}> Mostrar todos os lotes</label></div>
    ${cand.length ? cand.map(l => { const fam = rod(l) === 1 ? familia(l) : null, on = !!l.dgFinal || l.id === sel, tr = !!l.dgFinal && !pode('corrigir'), dis = tr ? ' disabled' : '';
      return `<div class="dgf ${on ? 'on' : ''}${tr ? ' trv' : ''}" data-row="${h(l.id)}"><label class="check"><input type="checkbox" name="sel" value="${h(l.id)}" ${on ? 'checked' : ''}${dis}><b style="overflow-wrap:anywhere">${h(l.nome)}</b></label>
      <div class="sub">${fam ? `${fN(fam.expostas)} expostas · ${fN(fam.prIATF)} prenhas na IATF (${fP(fam.acumulada)})` : `${rodNome(rod(l))} · ${fN(l.implantadas)} implantadas`}${tr ? ` · <b>${ICO_TRAVA}já lançado (travado)</b>` : ''}</div>
      <div class="row3"><label><span class="sub">Diagnosticadas</span><input type="number" inputmode="numeric" name="d_${h(l.id)}" value="${h(l.dgFinal ? l.dgFinal.diagnosticadas : (fam ? fam.expostas : l.implantadas))}"${dis}></label>
      <label><span class="sub">Prenhas</span><input type="number" inputmode="numeric" name="p_${h(l.id)}" value="${h(l.dgFinal ? l.dgFinal.prenhas : '')}"${dis}></label>
      <div class="tx"><b data-tx="${h(l.id)}">—</b><span>Prenhez final</span></div></div></div>`; }).join('') : '<div class="card"><p class="sub">Nenhum grupo com IATF encerrada. Marque “Mostrar todos os lotes” para lançar mesmo assim.</p></div>'}
    <p class="help">Taxa de prenhez final = (prenhas finais ÷ diagnosticadas finais) × 100</p>
    <div class="err" id="fErr"></div>
    <div class="acts"><button type="button" class="btn" data-act="voltar">Cancelar</button><button class="btn pri" type="submit">Salvar DG final</button></div></form>`;
}
posRender.dgfinal = () => {
  const f = document.querySelector('form[data-form=dgfinal]');
  const calc = () => f.querySelectorAll('.dgf').forEach(r => { const id = r.dataset.row, d = num(f['d_' + id].value), p = num(f['p_' + id].value);
    r.querySelector('[data-tx]').textContent = d && p != null ? fP(pct(p, d)) : '—'; r.classList.toggle('on', r.querySelector('input[name=sel]').checked); });
  f.addEventListener('input', e => { const r = e.target.closest('.dgf'); if (r && e.target.type === 'number') r.querySelector('input[name=sel]').checked = true; calc(); });
  $('#dgfTodos').addEventListener('change', e => { S.mostrarTodosDGF = e.target.checked; render(); });
  calc();
};
function salvarDGFinal(f) {
  const ids = [...f.querySelectorAll('input[name=sel]:checked:not(:disabled)')].map(i => i.value).filter(id => !porId(id).dgFinal || pode('corrigir')), err = $('#fErr'), out = [];
  if (!dgGeralLiberado()) { err.textContent = txtDGGeral() + '.'; return; }
  if (!f.data.value) { err.textContent = 'Informe a data do DG geral.'; return; }
  if (f.data.value < S.cfg.dataDGGeral) { err.textContent = `O DG geral só pode ter data a partir de ${fD(S.cfg.dataDGGeral)}.`; return; }
  if (f.data.value > hoje()) { err.textContent = 'A data do DG geral não pode ser futura.'; return; }
  if (!ids.length) { err.textContent = 'Marque pelo menos um lote.'; return; }
  for (const id of ids) {
    const d = num(f['d_' + id].value), p = num(f['p_' + id].value), l = porId(id);
    if (!(d > 0) || p == null || p > d) { err.textContent = `Confira os números de ${l.nome}.`; return; }
    out.push(Object.assign({}, l, {dgFinal: {data: f.data.value, diagnosticadas: d, prenhas: p}}));
  }
  Dados.salvar(out); toast(`DG geral salvo em ${out.length} lote(s).`); voltar(); setTimeout(() => compartilhar(out.map(l => l.id), 'dgf'), 250);
}

// ---------------- AGENDA / CALENDÁRIO ----------------
function vAgenda() {
  if (!S.lotes.length) return vVazio();
  const t = hoje(); if (!S.cal) S.cal = {ano: toD(t).getFullYear(), mes: toD(t).getMonth(), dia: t};
  const {ano, mes} = S.cal, ini = new Date(ano, mes, 1), g = juntar(eventos());
  const porDia = new Map(); g.forEach(e => { if (!porDia.has(e.data)) porDia.set(e.data, []); porDia.get(e.data).push(e); });
  const start = new Date(ini); start.setDate(1 - ini.getDay());
  const cel = [];
  for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); const s = fromD(d), es = porDia.get(s) || [];
    cel.push(`<button data-act="dia" data-v="${s}" class="${d.getMonth() !== mes ? 'fora' : ''} ${s === t ? 'hoje' : ''} ${s === S.cal.dia ? 'sel' : ''}" aria-label="${fD(s)}, ${es.length} manejo(s)">${d.getDate()}<span class="dots">${es.slice(0, 4).map(e => `<i style="background:${e.atraso ? '#b3261e' : e.cor}"></i>`).join('')}</span></button>`); }
  const doDia = porDia.get(S.cal.dia) || [];
  const atras = g.filter(e => e.atraso), prox = g.filter(e => !e.feito && e.data >= t && e.data <= addDias(t, 30));
  const item = e => `<button class="agi" data-go="lote" data-id="${h(e.lote.id)}"><span class="dt">${fDc(e.data)}<small>${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][toD(e.data).getDay()]}</small></span>
    <span><span class="tp" style="color:${e.atraso ? 'var(--bad)' : 'inherit'}">${h(e.titulo)}${e.feito ? ' ✓' : ''}</span><span class="ln" style="display:block;overflow-wrap:anywhere">${h(e.itens.map(x => x.lote.nome).filter((v, i, a) => a.indexOf(v) === i).join(' · '))}</span></span></button>`;
  return `<div class="card"><div class="calhd"><button class="btn" data-act="mes" data-v="-1" aria-label="Mês anterior">‹</button><h2>${(m => m.charAt(0).toUpperCase() + m.slice(1))(ini.toLocaleDateString('pt-BR', {month: 'long', year: 'numeric'}))}</h2><button class="btn" data-act="mes" data-v="1" aria-label="Próximo mês">›</button></div>
    <div class="cal">${['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map(x => `<span class="dw">${x}</span>`).join('')}${cel.join('')}</div>
    <div class="legend">${Object.entries(TIPOS).map(([, v]) => `<span><i style="background:${v.c}"></i>${v.t}</span>`).join('')}</div></div>
  <div class="card"><h2>${fD(S.cal.dia)}</h2>${doDia.length ? doDia.map(item).join('') : '<p class="sub">Nenhum manejo neste dia.</p>'}</div>
  ${atras.length ? `<div class="card"><h2 style="color:var(--bad)">Atrasados (${atras.length})</h2>${atras.map(item).join('')}</div>` : ''}
  <div class="card"><h2>Próximos 30 dias</h2>${prox.length ? prox.map(item).join('') : '<p class="sub">Nada programado.</p>'}
  <p class="help">Datas calculadas pelo D0: retirada D${S.cfg.diasRetirada}, IATF D${S.cfg.diasIA}, DG ${S.cfg.diasDG} dias após a IA (lançamento de ${S.cfg.dgAntes ?? 2} dia(s) antes a ${S.cfg.dgDepois ?? 5} depois)${S.cfg.dataDGGeral ? `, DG geral a partir de ${fD(S.cfg.dataDGGeral)}` : ''}. DG e D0 da ressincronização no mesmo dia aparecem como um manejo só.</p></div>`;
}

// ---------------- RELATÓRIOS ----------------
const RELS = {lote: 'Resultado por lote', categoria: 'Resultado por categoria', estacao: 'Resultado da estação', ressinc: 'Resultado das ressincronizações', ranking: 'Ranking de lotes', fazenda: 'Comparação entre retiros'};
function relatorio(tipo, lotes) {
  const P = v => v == null ? '' : +v.toFixed(1);
  if (tipo === 'lote') {
    const rs = raizes(lotes).filter(r => lotes.includes(r)).sort((a, b) => natural(a.fazenda + a.nome, b.fazenda + b.nome));
    const maxR = Math.max(1, ...rs.map(r => cadeia(r).length));
    const cols = ['Lote', 'Retiro', 'Categoria', 'Implantadas', 'Inseminadas', 'T. serviço %', 'Prenhas DG1', 'Taxa DG1 %'];
    for (let i = 2; i <= maxR; i++) cols.push(`Implant. R${i - 1}`, `Insem. R${i - 1}`, `Prenhas DG${i}`, `Taxa DG${i} %`);
    cols.push('Prenhas acumuladas', 'Taxa acumulada %', 'Prenhas final', 'Taxa final %');
    const linhas = rs.map(r => { const f = familia(r), m0 = f.ms[0];
      const row = [r.nome, nomeFaz(r.fazenda), r.categoria, m0.impl, r.inseminadas || 0, P(m0.servico), r.dg ? m0.pr : '', P(m0.prenhez)];
      for (let i = 1; i < maxR; i++) { const x = f.ch[i], m = f.ms[i]; row.push(x ? m.impl : '', x ? (x.inseminadas || 0) : '', x && x.dg ? m.pr : '', x ? P(m.prenhez) : ''); }
      row.push(f.prIATF, P(f.acumulada), f.fd ? f.fp : '', P(f.final)); return row; });
    const a = agreg(lotes), tot = ['TOTAL', '', '', a.expostas, a.insR1, P(pct(a.insR1, a.expostas)), a.prR1, P(agreg(lotes.filter(l => rod(l) === 1)).prenhez)];
    for (let i = 2; i <= maxR; i++) { const g = agreg(lotes.filter(l => rod(l) === i)); tot.push(g.implTot, g.insTot, g.pr, P(g.prenhez)); }
    tot.push(a.pr, P(a.acumulada), a.fd ? a.fp : '', P(a.final));
    return {titulo: RELS.lote, cols, linhas, total: tot};
  }
  if (tipo === 'categoria' || tipo === 'fazenda' || tipo === 'estacao') {
    const chave = tipo === 'categoria' ? l => l.categoria : tipo === 'fazenda' ? l => nomeFaz(l.fazenda) : l => 'Estação ' + (l.estacao || '—');
    const cols = [tipo === 'categoria' ? 'Categoria' : tipo === 'fazenda' ? 'Retiro' : 'Estação', 'Lotes', 'Expostas', 'Implant. total', 'Inseminações', 'T. serviço %', 'Diagnosticadas', 'Prenhas', 'T. concepção %', 'T. prenhez %', 'Prenhez DG1 %', 'Prenhez ressinc. %', 'T. acumulada %', 'Prenhas final', 'T. final %'];
    const lin = g => { const a = agreg(g); return [a.n, a.expostas, a.implTot, a.insTot, P(a.servico), a.diag, a.pr, P(a.concepcao), P(a.prenhez), P(agreg(g.filter(l => rod(l) === 1)).prenhez), P(agreg(g.filter(l => rod(l) > 1)).prenhez), P(a.acumulada), a.fd ? a.fp : '', P(a.final)]; };
    return {titulo: RELS[tipo], cols, linhas: agrupar(lotes, chave).map(([k, g]) => [k, ...lin(g)]), total: ['TOTAL', ...lin(lotes)]};
  }
  if (tipo === 'ressinc') {
    const rs = ordenarFamilias(lotes.filter(l => rod(l) > 1));
    const cols = ['Lote ressincronizado', 'Lote de origem', 'Rodada', 'Vazias na origem', 'Implantadas', 'Aproveitamento %', 'D0', 'IA', 'Inseminadas', 'T. serviço %', 'Diagnosticadas', 'Prenhas', 'T. concepção %', 'T. prenhez %'];
    const linhas = rs.map(l => { const o = porId(l.origemId), mo = o ? met(o) : null, m = met(l);
      return [l.nome, o ? o.nome : '', rodNome(rod(l)), mo && mo.vaz != null ? mo.vaz : '', m.impl, P(mo ? pct(m.impl, mo.vaz) : null), fD(l.d0), fD(l.dataIA), l.inseminadas || 0, P(m.servico), l.dg ? m.diag : '', l.dg ? m.pr : '', P(m.concepcao), P(m.prenhez)]; });
    const a = agreg(rs);
    return {titulo: RELS.ressinc, cols, linhas, total: ['TOTAL', '', '', '', a.implTot, '', '', '', a.insTot, P(a.servico), a.diag, a.pr, P(a.concepcao), P(a.prenhez)]};
  }
  if (tipo === 'ranking') {
    return {titulo: RELS.ranking, cols: ['Posição', 'Lote', 'Rodada', 'Categoria', 'Retiro', 'Inseminadas', 'Diagnosticadas', 'Prenhas', 'T. concepção %', 'T. prenhez %'],
      linhas: ranking(lotes).map((x, i) => [i + 1 + 'º', x.l.nome, rodCurto(rod(x.l)), x.l.categoria, nomeFaz(x.l.fazenda), x.m.ins, x.m.diag, x.m.pr, P(x.m.concepcao), P(x.m.prenhez)])};
  }
}
const descFiltro = f => [f.fazenda && 'Retiro: ' + nomeFaz(f.fazenda), f.estacao && 'Estação: ' + f.estacao, f.categoria && 'Categoria: ' + f.categoria,
  f.lote && porId(f.lote) && 'Lote: ' + porId(f.lote).nome, (f.de || f.ate) && `D0 de ${f.de ? fD(f.de) : '...'} a ${f.ate ? fD(f.ate) : '...'}`].filter(Boolean).join(' · ') || 'Todos os lotes';

function vRelatorios() {
  if (!pode('rel')) return '<div class="card"><h2>Relatórios</h2><p class="sub">Seu usuário não tem permissão para ver relatórios. Peça ao administrador.</p></div>';
  if (!S.lotes.length) return vVazio();
  const f = S.fRel, lotes = filtrar(f), r = relatorio(S.relTipo, lotes), a = agreg(lotes);
  return `<div class="card"><h2>Filtros</h2><div style="height:8px"></div>
    <div class="row2"><label class="f"><span>Retiro</span><select data-fr="fazenda">${opts(fazendasUsadas().map(s => ({v: s, t: nomeFaz(s)})), f.fazenda, 'Todos')}</select></label>
    <label class="f"><span>Estação de monta</span><select data-fr="estacao">${opts(estacoes(), f.estacao, 'Todas')}</select></label></div>
    <div class="row2"><label class="f"><span>Categoria</span><select data-fr="categoria">${opts(CATS, f.categoria, 'Todas')}</select></label>
    <label class="f"><span>Lote</span><select data-fr="lote">${opts(ordenarFamilias(raizes(S.lotes)).map(l => ({v: l.id, t: curto(l)})), f.lote, 'Todos')}</select></label></div>
    <div class="row2"><label class="f"><span>Período (D0) de</span>${campoData('', f.de, 'data-fr="de"')}</label><label class="f"><span>até</span>${campoData('', f.ate, 'data-fr="ate"')}</label></div>
    <button class="btn" data-act="limparFiltros">Limpar filtros</button></div>
  <div class="card"><h2>Indicadores gerais</h2><p class="sub">${h(descFiltro(f))}</p>
    <div class="res" style="margin-top:10px"><div><b>${fP(a.servico)}</b><span>Taxa de serviço<br>(inseminadas ÷ implantadas)</span></div><div><b>${fP(a.concepcao)}</b><span>Taxa de concepção<br>(prenhas ÷ inseminadas)</span></div>
    <div><b>${fP(a.prenhez)}</b><span>Taxa de prenhez<br>(prenhas ÷ diagnosticadas)</span></div><div class="p"><b>${fP(a.acumulada)}</b><span>Taxa acumulada da estação<br>(prenhas ÷ expostas)</span></div></div></div>
  <div class="chips">${Object.entries(RELS).map(([k, t]) => `<button data-act="relTipo" data-v="${k}" class="${S.relTipo === k ? 'on' : ''}">${t}</button>`).join('')}</div>
  <div class="card"><h2>${h(r.titulo)}</h2><p class="sub">${lotes.length} lote(s) · ${r.linhas.length} linha(s)</p><div class="scroll" style="margin-top:10px;max-height:60vh">
    <table class="tb"><thead><tr>${r.cols.map(c => `<th>${h(c)}</th>`).join('')}</tr></thead><tbody>
    ${r.linhas.map(l => `<tr>${l.map((c, i) => `<td class="${i < 3 && typeof c === 'string' ? 't' : ''}">${h(typeof c === 'number' && r.cols[i].includes('%') ? fP(c) : typeof c === 'number' ? fN(c) : c)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${r.cols.length}">Sem dados para este filtro.</td></tr>`}
    ${r.total && r.linhas.length ? `<tr class="tot">${r.total.map((c, i) => `<td>${h(typeof c === 'number' && r.cols[i].includes('%') ? fP(c) : typeof c === 'number' ? fN(c) : c)}</td>`).join('')}</tr>` : ''}
    </tbody></table></div>
    <div class="acts"><button class="btn pri" data-act="excel">Baixar Excel (todos os relatórios)</button><button class="btn" data-act="pdf" data-v="um">PDF deste relatório</button><button class="btn" data-act="pdf" data-v="todos">PDF completo</button></div>
    <p class="help" id="expMsg"></p></div>`;
}

// ---------------- exportação ----------------
const carregados = {};
function carregar(src) {
  if (carregados[src]) return carregados[src];
  return carregados[src] = new Promise((ok, erro) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { delete carregados[src]; erro(new Error('Não foi possível carregar ' + src)); }; document.head.appendChild(s); });
}
async function salvarArquivo(nome, blob) {
  if (NO_ARTEFATO && window.claude && typeof window.claude.use === 'function') {
    const dl = await window.claude.use('downloads');
    if (dl) { try { await dl.save({filename: nome, data: blob}); return true; } catch (e) { if (e && e.code === 'declined') return false; throw new Error(e && e.message || 'download indisponível'); } }
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 2000); return true;
}
const nomeArq = ext => `IATF_${(S.fRel.estacao || 'estacao').replace('/', '-')}_${hoje()}.${ext}`;
async function exportarExcel() {
  const msg = $('#expMsg'); msg.textContent = 'Gerando planilha…';
  try {
    await carregar('vendor/xlsx.core.min.js');
    const lotes = filtrar(S.fRel), wb = XLSX.utils.book_new(), a = agreg(lotes);
    const add = (nome, aoa) => { const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = aoa[0].map((_, i) => ({wch: Math.min(42, Math.max(10, ...aoa.map(r => String(r[i] ?? '').length + 2)))})); XLSX.utils.book_append_sheet(wb, ws, nome); };
    add('Resumo', [['Gestão de Lotes IATF — Resumo'], ['Fazenda', nomeFazenda() || '—'], ['Filtros', descFiltro(S.fRel)], ['Gerado em', fD(hoje())], [],
      ['Indicador', 'Valor', 'Fórmula'], ['Lotes', a.n, ''], ['Matrizes expostas (implantadas IATF inicial)', a.expostas, ''], ['Implantações totais (com ressinc.)', a.implTot, ''],
      ['Inseminações', a.insTot, ''], ['Diagnosticadas', a.diag, ''], ['Prenhas', a.pr, ''],
      ['Taxa de serviço %', r1(a.servico), 'Inseminadas ÷ Implantadas × 100'], ['Taxa de concepção %', r1(a.concepcao), 'Prenhas ÷ Inseminadas × 100'],
      ['Taxa de prenhez %', r1(a.prenhez), 'Prenhas ÷ Diagnosticadas × 100'], ['Taxa acumulada da estação %', r1(a.acumulada), 'Prenhas totais ÷ Fêmeas expostas × 100'],
      ['Prenhas no DG final', a.fd ? a.fp : '', ''], ['Taxa de prenhez final %', r1(a.final), 'Prenhas finais ÷ Diagnosticadas finais × 100']]);
    const abas = {lote: 'Por lote', categoria: 'Por categoria', estacao: 'Estação', ressinc: 'Ressincronizações', ranking: 'Ranking', fazenda: 'Retiros'};
    for (const [k, nm] of Object.entries(abas)) { const r = relatorio(k, lotes); add(nm, [r.cols, ...r.linhas, ...(r.total && r.linhas.length ? [r.total] : [])]); }
    const L = ordenarFamilias(lotes);
    add('Lotes', [['id', 'nome_lote', 'retiro', 'estacao', 'categoria', 'carimbo', 'protocolo', 'rodada', 'lote_origem', 'quantidade_implantada', 'data_d0', 'data_ia', 'quantidade_inseminada', 'faltou_ia', 'status'],
      ...L.map(l => [l.id, l.nome, l.fazenda, l.estacao, l.categoria, l.carimbo, l.protocolo, rod(l), l.origemId ? (porId(l.origemId) || {}).nome || '' : '', l.implantadas, fD(l.d0), fD(l.dataIA), l.inseminadas ?? '', l.faltouIA ?? '', ST[status(l)].t])]);
    add('DG1', [['lote_id', 'lote', 'data_dg1', 'qtd_diagnosticada', 'qtd_prenha', 'qtd_vazia', 'taxa_prenhez_%', 'qtd_faltou'], ...L.filter(l => rod(l) === 1 && l.dg).map(l => { const m = met(l); return [l.id, l.nome, fD(l.dg.data), m.diag, m.pr, m.vaz, r1(m.prenhez), m.faltouDG ?? '']; })]);
    add('Ressincronizacao', [['id', 'lote_origem', 'lote_ressincronizado', 'data_d0', 'qtd_implantada', 'data_ia', 'qtd_inseminada'], ...L.filter(l => rod(l) > 1).map(l => [l.id, (porId(l.origemId) || {}).nome || '', l.nome, fD(l.d0), l.implantadas, fD(l.dataIA), l.inseminadas ?? ''])]);
    add('DG2', [['lote_ressincronizado', 'rodada', 'data_dg', 'qtd_diagnosticada', 'qtd_prenha', 'qtd_vazia', 'taxa_prenhez_%', 'qtd_faltou'], ...L.filter(l => rod(l) > 1 && l.dg).map(l => { const m = met(l); return [l.nome, dgNome(l), fD(l.dg.data), m.diag, m.pr, m.vaz, r1(m.prenhez), m.faltouDG ?? '']; })]);
    add('DGFinal', [['lote_id', 'lote', 'data_dg_final', 'qtd_diagnosticada', 'qtd_prenha', 'taxa_prenhez_final_%'], ...L.filter(l => l.dgFinal).map(l => { const m = met(l); return [l.id, l.nome, fD(l.dgFinal.data), m.fd, m.fp, r1(m.final)]; })]);
    const buf = XLSX.write(wb, {bookType: 'xlsx', type: 'array'});
    const ok = await salvarArquivo(nomeArq('xlsx'), new Blob([buf], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    msg.textContent = ok ? 'Planilha gerada.' : 'Download cancelado.';
  } catch (e) { msg.textContent = 'Erro ao gerar o Excel: ' + e.message; }
}
async function exportarPDF(todos) {
  const msg = $('#expMsg'); msg.textContent = 'Gerando PDF…';
  try {
    await carregar('vendor/jspdf.umd.min.js'); await carregar('vendor/jspdf.plugin.autotable.min.js');
    const {jsPDF} = window.jspdf, doc = new jsPDF({orientation: 'landscape', unit: 'mm', format: 'a4'});
    const lotes = filtrar(S.fRel), a = agreg(lotes), W = doc.internal.pageSize.getWidth();
    const cab = () => { doc.setFillColor(0, 0, 60); doc.rect(0, 0, W, 18, 'F'); doc.setTextColor(255); doc.setFontSize(14); doc.text('Gestão de Lotes IATF' + (nomeFazenda() ? '  ·  ' + nomeFazenda() : ''), 12, 11.5);
      doc.setFontSize(9); doc.text('Gerado em ' + fD(hoje()), W - 12, 11.5, {align: 'right'}); doc.setTextColor(20); };
    cab(); doc.setFontSize(10); doc.text(descFiltro(S.fRel), 12, 26);
    doc.autoTable({startY: 30, head: [['Taxa de serviço', 'Taxa de concepção', 'Taxa de prenhez', 'Taxa acumulada', 'Expostas', 'Inseminações', 'Prenhas', 'DG final']],
      body: [[fP(a.servico), fP(a.concepcao), fP(a.prenhez), fP(a.acumulada), fN(a.expostas), fN(a.insTot), fN(a.pr), fP(a.final)].map(x => x.replace('—', '-'))],
      styles: {fontSize: 11, halign: 'center'}, headStyles: {fillColor: [42, 58, 168]}, margin: {left: 12, right: 12}});
    const tipos = todos ? Object.keys(RELS) : [S.relTipo];
    for (const t of tipos) {
      const r = relatorio(t, lotes); let y = doc.lastAutoTable.finalY + 10;
      if (y > 170) { doc.addPage(); cab(); y = 28; }
      doc.setFontSize(12); doc.text(r.titulo, 12, y);
      const fmt = (c, i) => (typeof c === 'number' && r.cols[i].includes('%') ? fP(c) : typeof c === 'number' ? fN(c) : String(c ?? '')).replace('—', '-');
      doc.autoTable({startY: y + 3, head: [r.cols], body: [...r.linhas, ...(r.total && r.linhas.length ? [r.total] : [])].map(l => l.map(fmt)),
        styles: {fontSize: r.cols.length > 14 ? 6.5 : 8, cellPadding: 1.5}, headStyles: {fillColor: [0, 0, 60], fontSize: r.cols.length > 14 ? 6.5 : 8},
        columnStyles: {0: {cellWidth: r.cols.length > 12 ? 38 : 'auto'}}, margin: {left: 12, right: 12, top: 24}, didDrawPage: () => cab(),
        didParseCell: d => { if (d.section === 'body' && r.total && d.row.index === r.linhas.length) d.cell.styles.fontStyle = 'bold'; }});
    }
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(110); doc.text(`Página ${i} de ${n}`, W - 12, 205, {align: 'right'}); }
    const ok = await salvarArquivo(nomeArq('pdf'), doc.output('blob'));
    msg.textContent = ok ? 'PDF gerado.' : 'Download cancelado.';
  } catch (e) { msg.textContent = 'Erro ao gerar o PDF: ' + e.message; }
}

// ---------------- ENVIO DO RESULTADO (WhatsApp / PDF) ----------------
const nomeDG = (l, tipo) => tipo === 'dgf' ? 'DG geral' : tipo === 'ia' ? 'IATF' : dgNome(l);
const tituloRes = (l, tipo) => tipo === 'ia' ? 'Resultado da IATF' : `Resultado do ${nomeDG(l, tipo)}`;
const dataRes = (l, tipo) => tipo === 'dgf' ? l.dgFinal.data : tipo === 'ia' ? l.dataIA : l.dg.data;
const temRes = (l, tipo) => !!l && (tipo === 'dgf' ? !!l.dgFinal : tipo === 'ia' ? l.inseminadas > 0 : !!l.dg);
function linhasIndicadores(l, tipo) {
  const m = met(l), fam = familia(raiz(l));
  if (tipo === 'ia') {
    return [['Implantadas', fN(m.impl)], ['Inseminadas', fN(m.ins)], ['Faltou IA', fN(m.faltouIA || 0)], ['Taxa de serviço', fP(m.servico)],
      ['Não inseminadas (outros motivos)', fN(Math.max(0, m.impl - m.ins - (m.faltouIA || 0)))], ['% que faltou', fP(pct(m.faltouIA || 0, m.impl))]];
  }
  if (tipo === 'dgf') {
    const r = [['Diagnosticadas', fN(m.fd)], ['Prenhas', fN(m.fp)], ['Vazias', fN(m.fd - m.fp)], ['Taxa de prenhez final', fP(m.final)], ['% de vazias', fP(pct(m.fd - m.fp, m.fd))]];
    if (rod(l) === 1) r.push(['Prenhas na IATF (todas as rodadas)', `${fN(fam.prIATF)} de ${fN(fam.expostas)} = ${fP(fam.acumulada)}`]);
    return r;
  }
  const r = [['Implantadas', fN(m.impl)], ['Inseminadas', fN(m.ins)], ['Faltou IA', fN(m.faltouIA || 0)], ['Taxa de serviço', fP(m.servico)], ['Taxa de concepção', fP(m.concepcao)],
    [`Faltou ao ${dgNome(l)}`, fN(m.faltouDG || 0)], ['Diagnosticadas', fN(m.diag)], ['Prenhas', fN(m.pr)], ['Vazias', fN(m.vaz)], [`Taxa de prenhez ${dgNome(l)}`, fP(m.prenhez)], ['% de vazias', fP(m.pVaz)]];
  if (fam.ch.length > 1) r.push(['Prenhez acumulada do grupo', `${fN(fam.prIATF)} de ${fN(fam.expostas)} = ${fP(fam.acumulada)}`]);
  return r;
}
function textoResultado(ids, tipo) {
  const blocos = ids.map(porId).filter(Boolean).map(l => {
    const dt = dataRes(l, tipo);
    return [`*${tituloRes(l, tipo)} · ${l.nome}*`, `Retiro: ${nomeFaz(l.fazenda)} · ${l.categoria}${l.estacao ? ' · EM ' + l.estacao : ''}`, `Data: ${fD(dt)}`, '',
      ...linhasIndicadores(l, tipo).map(([k, v]) => `${k}: *${v}*`)].join('\n');
  });
  return ['*Gestão de Lotes IATF*', ...(nomeFazenda() ? [`Fazenda: *${nomeFazenda()}*`] : []), '', blocos.join('\n\n────────\n\n'), '', `Enviado por ${S.user ? S.user.nome : ''} em ${fD(hoje())}`].join('\n');
}
// O envio precisa chamar navigator.share() no mesmo instante do toque (o iPhone e o Chrome exigem).
// Por isso a imagem e o PDF são gerados ANTES, assim que a janela abre; o botão só libera quando estão prontos.
let envio = null;
function compartilhar(ids, tipo) {
  if (!pode('enviar')) return;
  const ls_ = ids.map(porId).filter(l => temRes(l, tipo)); if (!ls_.length) return;
  const idsOk = ls_.map(l => l.id), meu = envio = {ids: idsOk, tipo, jpg: null, pdf: null, texto: textoResultado(idsOk, tipo)};
  const wa = 'https://wa.me/?text=' + encodeURIComponent(meu.texto);
  const direto = podeCompartilharArquivos();
  modal(`<h2>Enviar resultado</h2><p class="sub" style="overflow-wrap:anywhere">${ls_.length === 1 ? `${tituloRes(ls_[0], tipo)} · ${h(ls_[0].nome)}` : `${tituloRes(ls_[0], tipo)} · ${ls_.length} lotes`}</p>
    <div style="display:grid;gap:10px;margin-top:14px"><button class="btn ok block" data-act="jpgLotes" disabled>Preparando imagem…</button>
    <button class="btn pri block" data-act="pdfLotes" disabled>Preparando PDF…</button>
    <a class="btn block" href="${h(wa)}" target="_blank" rel="noopener">Enviar como texto no WhatsApp</a>
    <button class="btn block" data-modal="0">Agora não</button></div>
    <p class="help" id="pdfMsg">${direto ? 'Ao tocar, abre a tela de compartilhar do celular: escolha o WhatsApp e depois o contato ou grupo.'
      : NO_ARTEFATO ? 'Nesta visualização dentro do Claude o celular não deixa abrir o WhatsApp com anexo: o arquivo será salvo. No app instalado (endereço do GitHub) o WhatsApp abre direto.'
      : 'Este navegador não abre o WhatsApp com anexo: o arquivo será salvo para você anexar.'}</p>
    <p id="waDepois" hidden><a class="btn block" href="https://wa.me/" target="_blank" rel="noopener">Abrir o WhatsApp</a></p>`);
  const pronto = (act, rot) => { if (envio !== meu) return; const b = document.querySelector(`#sheet [data-act=${act}]`); if (b) { b.disabled = false; b.textContent = rot; } };
  gerarJpg(idsOk, tipo).then(f => { meu.jpg = f; pronto('jpgLotes', 'Imagem (JPG) no WhatsApp'); }).catch(e => { const m = $('#pdfMsg'); if (m) m.textContent = 'Erro ao gerar a imagem: ' + e.message; });
  gerarPdf(idsOk, tipo).then(f => { meu.pdf = f; pronto('pdfLotes', 'PDF com os indicadores'); }).catch(e => { const m = $('#pdfMsg'); if (m) m.textContent = 'Erro ao gerar o PDF: ' + e.message; });
}
function podeCompartilharArquivos() {
  try { return !NO_ARTEFATO && !!navigator.canShare && navigator.canShare({files: [new File(['x'], 'teste.jpg', {type: 'image/jpeg'})]}); } catch (e) { return false; }
}
// Chamada direto do toque, sem nenhum await antes do navigator.share()
function enviarArquivos(files, oque) {
  const msg = $('#pdfMsg'); if (!files || !files.length) return;
  let ok = false; try { ok = !NO_ARTEFATO && !!navigator.canShare && navigator.canShare({files}); } catch (e) {}
  if (ok) {
    navigator.share({files}).then(() => { if (msg) msg.textContent = `${oque === 'PDF' ? 'PDF compartilhado' : 'Imagem compartilhada'}. Para mandar de novo, toque outra vez.`; })
      .catch(e => { if (e && e.name === 'AbortError') { if (msg) msg.textContent = 'Envio cancelado.'; } else salvarParaAnexar(files, oque, e); });
    return;
  }
  salvarParaAnexar(files, oque);
}
async function salvarParaAnexar(files, oque, erro) {
  const msg = $('#pdfMsg');
  let ok = true; for (const f of files) ok = (await salvarArquivo(f.name, f)) && ok;
  if (msg) msg.textContent = !ok ? 'Download cancelado.' : `${oque === 'PDF' ? 'O PDF foi salvo' : (files.length > 1 ? 'As imagens foram salvas' : 'A imagem foi salva')} no aparelho${erro ? ' (o celular não permitiu compartilhar direto)' : ''}. Abra o WhatsApp e anexe.`;
  const w = $('#waDepois'); if (w && ok) w.hidden = false;
}
// Desenha a mesma ficha do PDF numa imagem 1080 px de largura (boa para o WhatsApp)
function desenharResultado(l, tipo) {
  const W = 1080, P = 56, F = 'system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif';
  const m = met(l), fam = familia(raiz(l)), dt = dataRes(l, tipo);
  const cards = linhasIndicadores(l, tipo).filter(([, v]) => !String(v).includes(' de '));
  const med = document.createElement('canvas').getContext('2d');
  const quebra = (txt, fonte, larg) => { med.font = fonte; const pal = String(txt).split(' '), out = []; let ln = '';
    pal.forEach(p => { const t = ln ? ln + ' ' + p : p; if (med.measureText(t).width > larg && ln) { out.push(ln); ln = p; } else ln = t; }); if (ln) out.push(ln); return out; };
  const fTit = `700 50px ${F}`, tit = quebra(l.nome, fTit, W - 2 * P);
  const cols = 3, gap = 22, cw = (W - 2 * P - gap * (cols - 1)) / cols, ch = 156, linhasCards = Math.ceil(cards.length / cols);
  const yTit = 226, yInfo = yTit + tit.length * 60 + 6, yCards = yInfo + 92, yHist = yCards + linhasCards * (ch + gap) + 30;
  const H = yHist + 76 + fam.ch.length * 62 + 140 + (fam.fd ? 44 : 0);
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#00003C'; x.fillRect(0, 0, W, 150);
  x.fillStyle = '#ffffff'; x.font = `700 40px ${F}`; x.fillText('Gestão de Lotes IATF', P, 68);
  if (nomeFazenda()) { const larg = W - 2 * P - x.measureText('Gestão de Lotes IATF').width - 40; let tam = 34; x.font = `700 ${tam}px ${F}`;
    while (x.measureText(nomeFazenda()).width > larg && tam > 20) { tam -= 2; x.font = `700 ${tam}px ${F}`; }
    x.textAlign = 'right'; x.fillText(nomeFazenda(), W - P, 66, larg); x.textAlign = 'left'; }
  x.font = `400 28px ${F}`; x.fillText(`${tituloRes(l, tipo)} · ${fD(dt)}`, P, 116);
  x.textAlign = 'right'; x.fillText(`EM ${l.estacao || ''}`, W - P, 116); x.textAlign = 'left';
  x.fillStyle = '#14172B'; x.font = fTit; tit.forEach((t, i) => x.fillText(t, P, yTit + i * 60));
  x.fillStyle = '#5A5F78'; x.font = `400 28px ${F}`;
  x.fillText(`Retiro: ${nomeFaz(l.fazenda)}   ·   ${l.categoria}   ·   ${l.protocolo || 'Protocolo não informado'}`, P, yInfo);
  x.fillText(`D0 ${fD(l.d0)}   ·   IA ${fD(l.dataIA)}   ·   ${rodNome(rod(l))}`, P, yInfo + 40);
  const ret = (rx, ry, rw, rh, r) => { x.beginPath(); x.moveTo(rx + r, ry); x.arcTo(rx + rw, ry, rx + rw, ry + rh, r); x.arcTo(rx + rw, ry + rh, rx, ry + rh, r); x.arcTo(rx, ry + rh, rx, ry, r); x.arcTo(rx, ry, rx + rw, ry, r); x.closePath(); x.fill(); };
  cards.forEach(([k, v], j) => {
    const cx = P + (j % cols) * (cw + gap), cy = yCards + Math.floor(j / cols) * (ch + gap), dest = /prenhez/i.test(k);
    x.fillStyle = dest ? '#E3F3E8' : '#ECEEF5'; ret(cx, cy, cw, ch, 18);
    x.fillStyle = dest ? '#1E783C' : '#14172B'; x.font = `700 58px ${F}`; x.fillText(String(v), cx + 26, cy + 78);
    x.fillStyle = '#5A5F78'; x.font = `400 26px ${F}`; quebra(k, x.font, cw - 44).slice(0, 2).forEach((t, i) => x.fillText(t, cx + 26, cy + 116 + i * 30));
  });
  x.fillStyle = '#14172B'; x.font = `700 32px ${F}`; x.fillText('Histórico do grupo', P, yHist);
  // x de cada coluna: as 3 primeiras alinhadas à esquerda, os números alinhados à direita
  const colX = [P + 14, P + 188, P + 358, P + 594, P + 714, P + 834, W - P - 14], cab = ['Rodada', 'D0', 'IA', 'Impl.', 'Insem.', 'Prenhas', 'Prenhez'];
  const escreve = (t, i, yy) => { x.textAlign = i >= 3 ? 'right' : 'left'; x.fillText(String(t), colX[i], yy); };
  const yT = yHist + 24; x.fillStyle = '#00003C'; x.fillRect(P, yT, W - 2 * P, 52);
  x.fillStyle = '#ffffff'; x.font = `700 24px ${F}`;
  cab.forEach((t, i) => escreve(t, i, yT + 35));
  fam.ch.forEach((y, k) => { const my = fam.ms[k], ry = yT + 52 + k * 62, atual = y.id === l.id;
    x.fillStyle = k % 2 ? '#F6F7FB' : '#ffffff'; x.fillRect(P, ry, W - 2 * P, 62);
    x.fillStyle = '#14172B'; x.font = `${atual ? 700 : 400} 26px ${F}`;
    const cel = [curto(y), fD(y.d0).slice(0, 6) + fD(y.d0).slice(8), fD(y.dataIA).slice(0, 6) + fD(y.dataIA).slice(8), fN(my.impl), y.inseminadas > 0 ? fN(my.ins) : '-', y.dg ? fN(my.pr) : '-', fP(my.prenhez)];
    cel.forEach((t, i) => escreve(t, i, ry + 40)); });
  x.textAlign = 'left';
  let yb = yT + 52 + fam.ch.length * 62 + 52; x.fillStyle = '#14172B'; x.font = `600 28px ${F}`;
  if (tipo !== 'ia') x.fillText(`Prenhez acumulada na IATF: ${fN(fam.prIATF)} de ${fN(fam.expostas)} expostas = ${fP(fam.acumulada)}`, P, yb);
  if (fam.fd) { yb += 40; x.fillText(`DG geral: ${fN(fam.fp)} de ${fN(fam.fd)} diagnosticadas = ${fP(fam.final)}`, P, yb); }
  x.fillStyle = '#8A8FA6'; x.font = `400 22px ${F}`; x.fillText(`Gerado em ${fD(hoje())}${S.user && S.user.nome ? ' por ' + S.user.nome : ''}`, P, H - 30);
  return c;
}
async function gerarJpg(ids, tipo) {
  const files = [];
  for (const l of ids.map(porId).filter(Boolean)) {
    const blob = await new Promise((ok, erro) => desenharResultado(l, tipo).toBlob(b => b ? ok(b) : erro(new Error('falha ao gerar JPG')), 'image/jpeg', 0.92));
    files.push(new File([blob], `${nomeDG(l, tipo).replace(' ', '_')}_${curto(l).replace(/[^\wÀ-ú-]+/g, '_')}_${hoje()}.jpg`, {type: 'image/jpeg'}));
  }
  return files;
}
async function gerarPdf(ids, tipo) {
  await carregar('vendor/jspdf.umd.min.js'); await carregar('vendor/jspdf.plugin.autotable.min.js');
    const {jsPDF} = window.jspdf, doc = new jsPDF({unit: 'mm', format: 'a4'}), W = doc.internal.pageSize.getWidth(), sem = x => String(x).replace(/—/g, '-');
    ids.map(porId).filter(Boolean).forEach((l, i) => {
      if (i) doc.addPage();
      const m = met(l), fam = familia(raiz(l)), dt = dataRes(l, tipo);
      doc.setFillColor(0, 0, 60); doc.rect(0, 0, W, 22, 'F'); doc.setTextColor(255); doc.setFontSize(15); doc.text('Gestão de Lotes IATF', 14, 10); if (nomeFazenda()) { doc.setFontSize(12); doc.text(nomeFazenda(), W - 14, 10, {align: 'right'}); }
      doc.setFontSize(10); doc.text(`${tituloRes(l, tipo)} · ${fD(dt)}`, 14, 17); doc.text('Gerado em ' + fD(hoje()), W - 14, 17, {align: 'right'});
      doc.setTextColor(20); doc.setFontSize(15); const tl = doc.splitTextToSize(l.nome, W - 28); doc.text(tl, 14, 33);
      let y = 33 + tl.length * 6.5; doc.setFontSize(10); doc.setTextColor(90);
      doc.text(sem(`Retiro: ${nomeFaz(l.fazenda)}   Categoria: ${l.categoria}   Estação: ${l.estacao || '—'}   Protocolo: ${l.protocolo || '—'}`), 14, y);
      doc.text(sem(`D0: ${fD(l.d0)}   IA: ${fD(l.dataIA)}   ${rodNome(rod(l))}`), 14, y + 5.5); y += 13;
      const cards = linhasIndicadores(l, tipo).filter(([, v]) => !String(v).includes(' de '));
      const cw = (W - 28 - 3 * 4) / 4, ch = 22;
      cards.forEach(([k, v], j) => { const cx = 14 + (j % 4) * (cw + 4), cy = y + Math.floor(j / 4) * (ch + 4);
        const destaque = /prenhez/i.test(k); doc.setFillColor(...(destaque ? [232, 245, 236] : [236, 238, 245])); doc.roundedRect(cx, cy, cw, ch, 2.5, 2.5, 'F');
        doc.setTextColor(...(destaque ? [30, 120, 60] : [20, 23, 43])); doc.setFontSize(16); doc.text(sem(v), cx + 4, cy + 10);
        doc.setTextColor(90); doc.setFontSize(8.5); doc.text(doc.splitTextToSize(k, cw - 6), cx + 4, cy + 16); });
      y += Math.ceil(cards.length / 4) * (ch + 4) + 6;
      doc.setTextColor(20); doc.setFontSize(12); doc.text('Histórico do grupo', 14, y);
      const linhas = fam.ch.map((x, k) => { const mx = fam.ms[k]; return [rodNome(rod(x)), x.nome, fD(x.d0), fD(x.dataIA), fN(mx.impl), x.inseminadas > 0 ? fN(mx.ins) : '-', x.dg ? fN(mx.diag) : '-', x.dg ? fN(mx.pr) : '-', fP(mx.prenhez)].map(sem); });
      doc.autoTable({startY: y + 3, head: [['Rodada', 'Lote', 'D0', 'IA', 'Implant.', 'Insem.', 'Diag.', 'Prenhas', 'Prenhez']], body: linhas, margin: {left: 14, right: 14},
        styles: {fontSize: 8.5, cellPadding: 1.8}, headStyles: {fillColor: [0, 0, 60]}, columnStyles: {1: {cellWidth: 52}},
        didParseCell: d => { if (d.section === 'body' && fam.ch[d.row.index] && fam.ch[d.row.index].id === l.id) d.cell.styles.fontStyle = 'bold'; }});
      y = doc.lastAutoTable.finalY + 7; doc.setFontSize(10); doc.setTextColor(40);
      if (tipo !== 'ia') doc.text(sem(`Prenhez acumulada na IATF: ${fN(fam.prIATF)} prenhas de ${fN(fam.expostas)} expostas = ${fP(fam.acumulada)}`), 14, y);
      if (fam.fd) doc.text(sem(`DG geral: ${fN(fam.fp)} prenhas de ${fN(fam.fd)} diagnosticadas = ${fP(fam.final)}`), 14, y + 6);
      doc.setFontSize(8); doc.setTextColor(120); doc.text('Taxa de serviço = inseminadas ÷ implantadas · Concepção = prenhas ÷ inseminadas · Prenhez = prenhas ÷ diagnosticadas', 14, 287);
    });
  const l0 = porId(ids[0]), nome = `${nomeDG(l0, tipo).replace(' ', '_')}_${(curto(l0) + (ids.length > 1 ? '_e_outros' : '')).replace(/[^\wÀ-ú-]+/g, '_')}_${hoje()}.pdf`;
  return [new File([doc.output('blob')], nome, {type: 'application/pdf'})];
}

// ---------------- CONFIGURAÇÕES ----------------
function matrizPerfis() {
  const linha = ([k, t]) => `<tr><td>${h(t)}</td>${PERFIS_EDITAVEIS.map(p => `<td><input type="checkbox" name="${h(p)}|${k}" aria-label="${h(p)}: ${h(t)}" ${permPerfil(p)[k] ? 'checked' : ''}></td>`).join('')}</tr>`;
  const grupo = (g, tit) => `<tr class="grp"><td colspan="${PERFIS_EDITAVEIS.length + 1}">${tit}</td></tr>` + PERMS.filter(x => x[2] === g).map(linha).join('');
  return `<form class="card" data-form="perfis"><h2>Perfis de acesso</h2>
    <p class="sub">Marque o que cada perfil pode <b>ver</b> e <b>fazer</b>. Vale para todos os usuários do perfil, exceto quem foi personalizado em Usuários e acessos. O Administrador sempre pode tudo.</p>
    <div class="scroll" style="margin-top:10px"><table class="tb matriz"><thead><tr><th>Permissão</th>${PERFIS_EDITAVEIS.map(p => `<th>${h(p === 'Técnico de campo' ? 'Técnico' : p === 'Veterinário' ? 'Veterin.' : p)}</th>`).join('')}</tr></thead>
    <tbody>${grupo('ver', 'Ver')}${grupo('fazer', 'Fazer')}</tbody></table></div>
    <p class="help">${S.cfg.perfis ? 'Usando a tabela salva por você.' : 'Usando o padrão do app (ainda não salvo).'}</p>
    <div class="acts"><button type="button" class="btn" data-act="perfisPadrao">Marcar o padrão</button><button class="btn pri" type="submit">Salvar perfis</button></div></form>`;
}
function salvarPerfis(f) {
  const perfis = Object.fromEntries(PERFIS_EDITAVEIS.map(p => [p, Object.fromEntries(PERMS.map(([k]) => [k, !!f.elements[p + '|' + k].checked]))]));
  Dados.salvarCfg(Object.assign({}, S.cfg, {perfis})); toast('Perfis de acesso salvos.' + (S.modo === 'nuvem' ? ' Valem para a equipe na próxima sincronização.' : '')); render();
}
function vConfig() {
  const c = S.cfg, nuvemCfg = window.SUPABASE_CONFIG;
  const conta = S.modo === 'nuvem' && S.user
    ? `<p><b>${h(S.user.nome)}</b> · ${h(S.user.login || S.user.email || '')}<br><span class="tag">${h(S.user.perfil)}</span> <span class="tag">${meusRetiros() ? 'Retiros: ' + h(meusRetiros().map(nomeFaz).join(', ')) : 'Todos os retiros'}</span></p><div class="acts">${pode('usu') ? '<button class="btn pri" data-go="usuarios">Usuários e acessos</button>' : ''}<button class="btn" data-act="trocarMinhaSenha">Trocar minha senha</button><button class="btn" data-act="sair">Sair</button></div>`
    : `<p class="sub">Modo local: os dados ficam só neste aparelho. Para testar os perfis de acesso, escolha um perfil abaixo.</p>
       <label class="f"><span>Perfil de teste</span><select id="perfilTeste">${opts(Object.keys(PERFIS), S.user.perfil)}</select><small>${h(PERFIS[S.user.perfil].d)}</small></label>`;
  return `<div class="card"><h2>Conta e perfil</h2>${conta}</div>
  ${S.user && S.user.perfil === 'Administrador' ? matrizPerfis() : ''}
  ${pode('cfg') ? `<form class="card" data-form="cfg"><h2>Fazenda, estação e protocolo</h2><div style="height:10px"></div>
    <label class="f"><span>Nome da fazenda</span><input type="text" name="nomeFazenda" maxlength="60" value="${h(c.nomeFazenda || '')}" placeholder="Ex.: Fazenda JS Rural"><small>Aparece no topo do app, nos PDFs, nas imagens JPG e nas mensagens.</small></label>
    <div class="row2"><label class="f"><span>Estação de monta atual</span><input type="text" name="estacao" value="${h(c.estacao)}"></label>
    <label class="f"><span>Retirada do implante (dia)</span><input type="number" name="diasRetirada" value="${h(c.diasRetirada)}"></label></div>
    <div class="row2"><label class="f"><span>IATF (dias após D0)</span><input type="number" name="diasIA" value="${h(c.diasIA)}"></label>
    <label class="f"><span>DG (dias após a IA)</span><input type="number" name="diasDG" value="${h(c.diasDG)}"></label></div>
    <h3 style="margin:6px 0 10px">Prazos dos diagnósticos</h3>
    <label class="f"><span>Data do DG geral (DG final)</span>${campoData('dataDGGeral', c.dataDGGeral)}<small>O DG geral só pode ser lançado a partir desta data.</small></label>
    <div class="row2"><label class="f"><span>DG1/DG2: dias antes do previsto</span><input type="number" name="dgAntes" min="0" value="${h(c.dgAntes ?? 2)}"></label>
    <label class="f"><span>DG1/DG2: dias depois do previsto</span><input type="number" name="dgDepois" min="0" value="${h(c.dgDepois ?? 5)}"></label></div>
    <p class="help" style="margin:-6px 0 14px">DG1 e DG2 só podem ser lançados dentro desta janela em volta da data prevista (IA + ${h(c.diasDG)} dias).</p>
    <label class="f"><span>DG geral previsto, se não houver data (dias após a última IA)</span><input type="number" name="diasDGFinal" value="${h(c.diasDGFinal)}"></label>
    <label class="f"><span>Retiros (um por linha: SIGLA = Nome)</span><textarea name="fazendas">${h(c.fazendas.map(f => f.sigla + ' = ' + f.nome).join('\n'))}</textarea></label>
    <label class="f"><span>Protocolos (um por linha)</span><textarea name="protocolos">${h(c.protocolos.join('\n'))}</textarea></label>
    <button class="btn pri" type="submit">Salvar configurações</button></form>` : ''}
  <div class="card"><h2>Nuvem (Supabase)</h2>
    ${S.modo === 'nuvem' ? `<p class="sub">Conectado ao Supabase (${h((nuvemCfg.url || '').replace('https://', '').split('.')[0])}). Tudo é salvo primeiro neste aparelho e enviado sozinho quando houver internet.</p>
      <p class="sub">${S.sync.pend ? `<b>${S.sync.pend} alteração(ões) aguardando envio.</b>` : 'Nenhuma alteração pendente.'}</p>
      <div class="acts"><button class="btn" data-act="sincronizar">Sincronizar agora</button>${pode('usu') && ls.get(K_DADOS, {lotes: []}).lotes.length ? '<button class="btn" data-act="migrar">Enviar dados do modo local para a nuvem</button>' : ''}</div>`
    : NO_ARTEFATO ? `<p class="sub">Esta é a versão de teste, só com os dados deste aparelho. Login, perfis e sincronização entre a equipe funcionam no endereço publicado (GitHub Pages + Supabase).</p>`
    : `<p class="sub">Modo local: o arquivo supabase-config.js está vazio, então os dados ficam só neste aparelho.</p>`}
  </div>
  <div class="card"><h2>Backup e dados</h2><p class="sub">${S.lotes.length} lote(s) cadastrados.</p>
    <div class="acts"><button class="btn" data-act="backup">Baixar backup (.json)</button>
    ${pode('cfg') ? `<label class="btn" style="cursor:pointer">Restaurar backup<input type="file" accept=".json,application/json" id="fImport" hidden></label>` : ''}
    ${pode('cfg') && !S.lotes.length && S.modo === 'local' ? '<button class="btn" data-act="exemplo">Carregar dados de exemplo</button>' : ''}
    ${pode('cfg') && S.modo === 'local' && S.lotes.length ? '<button class="btn danger" data-act="apagarTudo">Apagar todos os dados</button>' : ''}</div></div>
  <div class="card" id="cardInstalar"><h2>Instalar no celular</h2><p class="sub"><b>Android (Chrome):</b> menu ⋮ → “Instalar app” ou “Adicionar à tela inicial”.<br><b>iPhone (Safari):</b> botão Compartilhar → “Adicionar à Tela de Início”.<br><b>Computador (Chrome/Edge):</b> ícone de instalar na barra de endereço.</p>
    <div class="acts" id="btInstWrap" hidden><button class="btn pri" data-act="instalar">Instalar agora</button></div></div>
  <p class="help" style="text-align:center">Gestão de Lotes IATF · versão ${VERSAO_APP}</p>`;
}
posRender.login = () => { const f = document.querySelector('form[data-form=login]'); if (f && f.usuario.value) f.senha.focus(); else if (f) f.usuario.focus(); };
posRender.config = () => {
  const p = $('#perfilTeste'); if (p) p.addEventListener('change', () => { S.user.perfil = p.value; ls.set(K_UI, Object.assign(ls.get(K_UI, {}), {perfil: p.value})); toast('Perfil de teste: ' + p.value); render(); });
  const fi = $('#fImport'); if (fi) fi.addEventListener('change', importar);
  if (instalarEvt) $('#btInstWrap').hidden = false;
};
function salvarCfgForm(f) {
  const n = k => num(f[k].value);
  const cfg = Object.assign({}, S.cfg, {nomeFazenda: f.nomeFazenda.value.trim(), estacao: f.estacao.value.trim(), diasRetirada: n('diasRetirada') ?? 8, diasIA: n('diasIA') ?? 10, diasDG: n('diasDG') ?? 30, diasDGFinal: n('diasDGFinal') ?? 60, dataDGGeral: f.dataDGGeral.value, dgAntes: n('dgAntes') ?? 2, dgDepois: n('dgDepois') ?? 5,
    fazendas: f.fazendas.value.split('\n').map(x => x.trim()).filter(Boolean).map(x => { const [s, ...r] = x.split('='); return {sigla: s.trim().toUpperCase(), nome: (r.join('=').trim() || s.trim())}; }),
    protocolos: f.protocolos.value.split('\n').map(x => x.trim()).filter(Boolean)});
  Dados.salvarCfg(cfg); toast('Configurações salvas.'); render();
}
async function backup() {
  const ok = await salvarArquivo(`IATF_backup_${hoje()}.json`, new Blob([JSON.stringify({app: 'gestao-reprodutiva-iatf', versao: 1, exportadoEm: agora(), cfg: S.cfg, lotes: S.lotes}, null, 1)], {type: 'application/json'}));
  if (ok) toast('Backup gerado.');
}
async function importar(e) {
  const file = e.target.files[0]; if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (!Array.isArray(d.lotes)) throw new Error('arquivo não é um backup deste app');
    if (!await confirmar('Restaurar backup?', `${d.lotes.length} lote(s) serão adicionados ou atualizados (mesmo id substitui).`, 'Restaurar')) return;
    S.exemplo = false; Dados.salvar(d.lotes); if (d.cfg) Dados.salvarCfg(Object.assign({}, S.cfg, d.cfg)); toast('Backup restaurado.'); render();
  } catch (err) { toast('Não foi possível ler o backup: ' + err.message); }
}

// ---------------- dados de exemplo (datas relativas a hoje) ----------------
function exemplo() {
  const T = hoje(), d = n => addDias(T, n);
  const L = [];
  const mk = (o) => { const l = Object.assign({id: uid(), rodada: 1, origemId: null, dg: null, ressinc: null, dgFinal: null, estacao: S.cfg.estacao, protocolo: 'P4 + BE 8 dias'}, o); L.push(l); return l; };
  const ress = (pai, o) => { const f = mk(Object.assign({nome: nomeRessinc(pai.nome), categoria: pai.categoria, fazenda: pai.fazenda, carimbo: pai.carimbo, rodada: rod(pai) + 1, origemId: pai.id, protocolo: pai.protocolo}, o)); pai.ressinc = 'sim'; pai.filhoId = f.id; return f; };
  const a1 = mk({nome: 'Lt01 - AF - Mult. Cr8 EM 26/27', categoria: 'Multíparas', fazenda: 'AF', carimbo: 'Cr8', implantadas: 120, d0: d(-66), dataIA: d(-56), inseminadas: 118, dg: {data: d(-26), diagnosticadas: 118, prenhas: 66}});
  ress(a1, {implantadas: 50, d0: d(-26), dataIA: d(-16), inseminadas: 49});
  const a2 = mk({nome: 'Lt02 - AF - Prim. Cr9 EM 26/27', categoria: 'Primíparas', fazenda: 'AF', carimbo: 'Cr9', implantadas: 85, d0: d(-59), dataIA: d(-49), inseminadas: 83, dg: {data: d(-19), diagnosticadas: 83, prenhas: 41}});
  ress(a2, {implantadas: 40, d0: d(-19), dataIA: d(-9), inseminadas: 40});
  mk({nome: 'Lt03 - AF - Mult. Cr10 EM 26/27', categoria: 'Multíparas', fazenda: 'AF', carimbo: 'Cr10', implantadas: 130, d0: d(-47), dataIA: d(-37), inseminadas: 127, dg: {data: d(-7), diagnosticadas: 127, prenhas: 71}});
  const p1 = mk({nome: 'Lt01 - PO - Nov. Cr8 EM 26/27', categoria: 'Novilhas', fazenda: 'PO', carimbo: 'Cr8', protocolo: 'P4 + BE 9 dias', implantadas: 95, d0: d(-96), dataIA: d(-86), inseminadas: 90, dg: {data: d(-56), diagnosticadas: 90, prenhas: 46}});
  const p1r = ress(p1, {implantadas: 42, d0: d(-56), dataIA: d(-46), inseminadas: 41, dg: {data: d(-16), diagnosticadas: 41, prenhas: 20}});
  ress(p1r, {implantadas: 20, d0: d(-16), dataIA: d(-6), inseminadas: 20});
  const p2 = mk({nome: 'Lt02 - PO - Solt. Cr9 EM 26/27', categoria: 'Solteiras', fazenda: 'PO', carimbo: 'Cr9', protocolo: 'J-Synch 6 dias', implantadas: 60, d0: d(-92), dataIA: d(-82), inseminadas: 58, dg: {data: d(-52), diagnosticadas: 58, prenhas: 30}, dgFinal: {data: d(-3), diagnosticadas: 60, prenhas: 49}});
  const p2r = ress(p2, {implantadas: 27, d0: d(-52), dataIA: d(-42), inseminadas: 27, dg: {data: d(-12), diagnosticadas: 27, prenhas: 13}}); p2r.ressinc = 'nao';
  mk({nome: 'Lt04 - AF - Mult. Cr10 EM 26/27', categoria: 'Multíparas', fazenda: 'AF', carimbo: 'Cr10', implantadas: 110, d0: d(-5), dataIA: d(5), inseminadas: null});
  mk({nome: 'Lt05 - AF - Nov. Cr10 EM 26/27', categoria: 'Novilhas', fazenda: 'AF', carimbo: 'Cr10', implantadas: 70, d0: d(4), dataIA: d(14), inseminadas: null});
  S.exemplo = true; Dados.salvar(L); toast('Dados de exemplo carregados.'); render();
}

// ---------------- LOGIN E USUÁRIOS ----------------
function vLogin() {
  return `<div class="card" style="max-width:440px;margin:20px auto"><div style="text-align:center"><img src="icons/icon-192.png" width="76" height="76" alt="" style="border-radius:18px"><h2 style="margin-top:10px">Gestão de Lotes IATF</h2>${nomeFazenda() ? `<p style="margin:4px 0 0;font-weight:600">${h(nomeFazenda())}</p>` : ''}<p class="sub">Entre com seu usuário e senha</p></div>
    <form data-form="login" novalidate><label class="f"><span>Usuário (ou e-mail)</span><input type="text" name="usuario" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required value="${h(ls.get(K_ULTIMO, ''))}"></label>
    <label class="f"><span>Senha</span><input type="password" name="senha" autocomplete="current-password" required minlength="6"></label>
    <p class="err" id="lErr"></p>
    <button class="btn pri block" type="submit" id="btLogin">Entrar</button>
    <div class="acts"><button type="button" class="btn" data-act="esqueci">Esqueci a senha</button></div></form>
    <p class="help">O administrador cria o seu usuário com uma senha provisória. No primeiro acesso você cria a sua própria senha. O primeiro acesso precisa de internet; depois o app funciona offline.</p></div>`;
}
function vEspera() {
  return `<div class="card" style="max-width:460px;margin:20px auto;text-align:center"><h2>Acesso bloqueado</h2><p class="sub">O usuário ${h(S.user && (S.user.login || S.user.email))} está sem acesso liberado. Fale com o administrador.</p><div class="acts"><button class="btn" data-act="sair">Sair</button></div></div>`;
}
function vTrocaSenha() {
  return `<form class="card" data-form="trocaSenha" style="max-width:460px;margin:20px auto" novalidate><h2>Crie a sua senha</h2>
    <p class="sub">Olá, ${h(S.user ? S.user.nome : '')}. Você entrou com a senha provisória. Para continuar, escolha uma senha só sua, com pelo menos 6 caracteres.</p><div style="height:10px"></div>
    <label class="f"><span>Nova senha</span><input type="password" name="nova" autocomplete="new-password" minlength="6"></label>
    <label class="f"><span>Repita a nova senha</span><input type="password" name="conf" autocomplete="new-password" minlength="6"></label>
    <p class="err" id="tErr"></p><button class="btn pri block" type="submit" id="btTroca">Salvar e entrar</button>
    <div class="acts"><button type="button" class="btn" data-act="sair">Sair</button></div></form>`;
}
async function trocarSenhaObrigatoria(f) {
  const err = $('#tErr'), nova = f.nova.value, conf = f.conf.value; err.textContent = '';
  if (nova.length < 6) { err.textContent = 'A senha precisa ter pelo menos 6 caracteres.'; return; }
  if (nova !== conf) { err.textContent = 'As duas senhas não são iguais.'; return; }
  if (S._senhaLogin && nova === S._senhaLogin) { err.textContent = 'Escolha uma senha diferente da provisória.'; return; }
  if (!navigator.onLine) { err.textContent = 'Sem internet. Conecte-se para criar a sua senha.'; return; }
  $('#btTroca').disabled = true;
  try {
    const a = await sb.auth.updateUser({password: nova}); if (a.error) throw a.error;
    const {data, error} = await sb.rpc('gr_senha_trocada'); if (error) throw error;
    S._senhaLogin = null; await guardarTrava(S.user.email, nova); definirUsuario(S.user.uid, S.user.email, data); toast('Senha criada. Bem-vindo!');
    S.view = 'inicio'; iniciarDados();
  } catch (e) { err.textContent = /different from the old/i.test(e.message || '') ? 'Escolha uma senha diferente da provisória.' : 'Não foi possível salvar: ' + e.message; }
  finally { const b = $('#btTroca'); if (b) b.disabled = false; }
}
const urlApp = () => location.origin + location.pathname.replace(/index\.html$/, '');
function msgAcesso(u, senha) {
  return `*Gestão de Lotes IATF*${nomeFazenda() ? ' · ' + nomeFazenda() : ''}\nOlá, ${u.nome}! Seu acesso ao app:\n\nLink: ${urlApp()}\nUsuário: *${u.login || u.email}*\n${senha ? `Senha provisória: *${senha}*\n\nNo primeiro acesso o app pede para você criar a sua senha.` : 'Use a senha que você criou.'}\n\nDica: no celular, abra o link e use "Adicionar à tela inicial" para instalar o app.`;
}
function mostrarAcesso(u, senha) {
  const t = msgAcesso(u, senha);
  modal(`<h2>Enviar acesso para ${h(u.nome)}</h2><p class="sub" style="white-space:pre-line">${h(t.replace(/\*/g, ''))}</p>
    <div style="display:grid;gap:10px;margin-top:14px"><a class="btn ok block" href="${h('https://wa.me/?text=' + encodeURIComponent(t))}" target="_blank" rel="noopener">Enviar pelo WhatsApp</a>
    <button class="btn block" data-act="copiarAcesso">Copiar mensagem</button><button class="btn block" data-modal="0">Fechar</button></div>`);
  S._msgAcesso = t;
}
function checksPerm(perms, perfil, personalizado) {
  const trava = perfil === 'Administrador' || !personalizado;
  return `<label class="check"><input type="checkbox" name="personalizar" ${personalizado ? 'checked' : ''} ${perfil === 'Administrador' ? 'disabled' : ''}> <b>Personalizar para esta pessoa</b></label>
    <p class="help" style="margin:-4px 0 6px">${perfil === 'Administrador' ? 'O Administrador pode tudo.' : 'Desmarcado: segue o perfil (Configurações → Perfis de acesso).'}</p>
    <div class="perms">${PERMS.map(([k, t]) => `<label class="check"><input type="checkbox" name="p_${k}" ${perfil === 'Administrador' || perms[k] ? 'checked' : ''} ${trava ? 'disabled' : ''}> ${h(t)}</label>`).join('')}</div>`;
}
function checksRetiros(sel, perfil) {
  const todos = !sel || !sel.length, adm = perfil === 'Administrador';
  return `<label class="check"><input type="checkbox" name="rTodos" ${todos || adm ? 'checked' : ''} ${adm ? 'disabled' : ''}> <b>Todos os retiros</b></label>
    <p class="help" style="margin:-4px 0 6px">${adm ? 'O Administrador vê todos os retiros.' : 'Desmarque para escolher só alguns. A pessoa só vê e lança os lotes desses retiros.'}</p>
    <div class="perms">${S.cfg.fazendas.map(f => `<label class="check"><input type="checkbox" name="r_${h(f.sigla)}" ${!todos && sel.includes(f.sigla) ? 'checked' : ''} ${todos || adm ? 'disabled' : ''}> ${h(f.nome)} (${h(f.sigla)})</label>`).join('')}</div>`;
}
const lerRetiros = f => f.perfil.value === 'Administrador' || f.rTodos.checked ? [] : S.cfg.fazendas.filter(x => f.elements['r_' + x.sigla] && f.elements['r_' + x.sigla].checked).map(x => x.sigla);
function marcarRetiros(f) {
  const adm = f.perfil.value === 'Administrador'; f.rTodos.disabled = adm; if (adm) f.rTodos.checked = true;
  S.cfg.fazendas.forEach(x => { const c = f.elements['r_' + x.sigla]; if (c) c.disabled = adm || f.rTodos.checked; });
}
const lerPerms = f => !f.personalizar.checked || f.perfil.value === 'Administrador' ? {} : Object.fromEntries(PERMS.map(([k]) => [k, !!f.elements['p_' + k].checked]));
function marcarPerms(f) {
  const adm = f.perfil.value === 'Administrador', pers = f.personalizar.checked && !adm, pp = permPerfil(f.perfil.value);
  f.personalizar.disabled = adm; if (adm) f.personalizar.checked = false;
  PERMS.forEach(([k]) => { const c = f.elements['p_' + k]; if (!c) return; if (!pers) c.checked = adm || pp[k]; c.disabled = !pers; });
}
function vUsuarios() {
  if (!pode('usu')) return '<div class="card">Somente quem tem permissão de cadastrar usuários acessa esta tela.</div>';
  if (S.modo !== 'nuvem') return '<div class="card"><h2>Usuários e acessos</h2><p class="sub">O cadastro de usuários com senha funciona no app publicado (com nuvem). Nesta versão de teste os dados ficam só neste aparelho; use "Perfil de teste" em Configurações para ver como cada perfil enxerga o app.</p></div>';
  if (!S._usuCarregado) { S._usuCarregado = true; carregarUsuarios().then(() => { if (S.view === 'usuarios') render(); }); }
  const lista = [...S.usuarios].sort((a, b) => (b.id === S.user.uid) - (a.id === S.user.uid) || natural(a.nome, b.nome));
  return `<form class="card" data-form="novoUsu" novalidate><h2>Novo usuário</h2><p class="sub">A pessoa entra com o usuário e a senha provisória e cria a própria senha no primeiro acesso.</p><div style="height:10px"></div>
    <div class="row2"><label class="f"><span>Nome</span><input type="text" name="nome" placeholder="Ex.: João da Silva"></label>
    <label class="f"><span>Usuário (para entrar)</span><input type="text" name="login" placeholder="Ex.: joao" autocapitalize="none" autocorrect="off" spellcheck="false"></label></div>
    <div class="row2"><label class="f"><span>Perfil</span><select name="perfil" data-preset>${opts(Object.keys(PERFIS).filter(p => p !== 'Administrador').concat('Administrador'), 'Técnico de campo')}</select></label>
    <label class="f"><span>Senha provisória</span><input type="text" name="senha" autocomplete="off" placeholder="mínimo 6 caracteres"></label></div>
    <div class="f"><span>O que pode ver e fazer</span>${checksPerm(permPerfil('Técnico de campo'), 'Técnico de campo', false)}</div>
    <div class="f"><span>Retiros que pode acessar</span>${checksRetiros([], 'Técnico de campo')}</div>
    <p class="err" id="nErr"></p><button class="btn pri" type="submit">Criar usuário</button></form>
  <div class="sec"><h2>Usuários cadastrados (${lista.length})</h2></div>
  <div class="list">${lista.length ? lista.map(cartaoUsuario).join('') : '<p class="sub">Carregando…</p>'}</div>`;
}
function cartaoUsuario(u) {
  const eu = u.id === S.user.uid, pers = Object.keys(u.permissoes || {}).length > 0, perms = pers ? u.permissoes : permPerfil(u.perfil);
  return `<form class="card" style="margin:0" data-form="usu" data-id="${h(u.id)}" novalidate>
    <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><div><b>${h(u.nome)}</b><div class="sub">${u.login ? `Usuário: <b>${h(u.login)}</b>` : h(u.email || '')} · ${h(u.perfil)} · ${u.perfil === 'Administrador' || !(u.retiros || []).length ? 'todos os retiros' : 'retiros ' + h(u.retiros.join(', '))}</div></div>
    <div class="tags">${eu ? '<span class="tag">Você</span>' : ''}<span class="tag ${u.ativo ? 's-fin' : 's-dec'}">${u.ativo ? 'Acesso liberado' : 'Bloqueado'}</span>${u.troca_senha ? '<span class="tag s-agu">Ainda não fez o 1º acesso</span>' : ''}</div></div>
    ${eu ? '<p class="help">Seu próprio acesso não é alterado aqui, para você não se trancar fora. Para mudar a sua senha, use "Trocar minha senha" em Configurações.</p>' : `
    <div class="row2" style="margin-top:12px"><label class="f"><span>Nome</span><input type="text" name="nome" value="${h(u.nome)}"></label>
    <label class="f"><span>Perfil</span><select name="perfil" data-preset>${opts(Object.keys(PERFIS), u.perfil)}</select></label></div>
    <div class="f"><span>O que pode ver e fazer</span>${checksPerm(perms, u.perfil, pers)}</div>
    <div class="f"><span>Retiros que pode acessar</span>${checksRetiros(u.retiros || [], u.perfil)}</div>
    <label class="check"><input type="checkbox" name="ativo" ${u.ativo ? 'checked' : ''}> <b>Acesso liberado</b></label>
    <div class="acts"><button class="btn pri" type="submit">Salvar alterações</button><button type="button" class="btn" data-act="redefinirSenha" data-id="${h(u.id)}">Nova senha provisória</button><button type="button" class="btn" data-act="enviarAcesso" data-id="${h(u.id)}">Enviar link do app</button></div>`}
  </form>`;
}
async function criarUsuario(f) {
  const err = $('#nErr'); err.textContent = '';
  const nome = f.nome.value.trim(), login = f.login.value.trim().toLowerCase(), senha = f.senha.value, perfil = f.perfil.value;
  if (!nome) { err.textContent = 'Informe o nome.'; return; }
  if (!/^[a-z0-9._-]{3,30}$/.test(login)) { err.textContent = 'Usuário: de 3 a 30 letras minúsculas, números, ponto, traço ou sublinhado (sem espaço e sem acento).'; return; }
  if (senha.length < 6) { err.textContent = 'A senha provisória precisa ter pelo menos 6 caracteres.'; return; }
  const retiros = lerRetiros(f);
  if (perfil !== 'Administrador' && !f.rTodos.checked && !retiros.length) { err.textContent = 'Marque pelo menos um retiro, ou "Todos os retiros".'; return; }
  if (!navigator.onLine) { err.textContent = 'Sem internet. O cadastro de usuários precisa de conexão.'; return; }
  const {data, error} = await sb.rpc('gr_criar_usuario', {p_login: login, p_nome: nome, p_perfil: perfil, p_permissoes: lerPerms(f), p_senha: senha, p_retiros: retiros});
  if (error) { err.textContent = error.message; return; }
  await carregarUsuarios(); render(); toast(`Usuário ${login} criado.`); mostrarAcesso(data, senha);
}
async function salvarUsuario(f) {
  const id = f.dataset.id, val = {nome: f.nome.value.trim(), perfil: f.perfil.value, permissoes: lerPerms(f), ativo: f.ativo.checked, retiros: lerRetiros(f)};
  if (val.perfil !== 'Administrador' && !f.rTodos.checked && !val.retiros.length) { toast('Marque pelo menos um retiro, ou "Todos os retiros".'); return; }
  if (!navigator.onLine) { toast('Sem internet. Alterar usuários precisa de conexão.'); return; }
  const {data, error} = await sb.from('gr_usuarios').update(val).eq('id', id).select();
  if (error || !data || !data.length) { toast('Não foi possível salvar: ' + (error ? error.message : 'sem permissão')); return; }
  await carregarUsuarios(); render(); toast('Acesso de ' + val.nome + ' atualizado.');
}
async function redefinirSenha(id) {
  const u = S.usuarios.find(x => x.id === id); if (!u) return;
  const r = await modal(`<form data-form="senhaProv"><h2>Nova senha provisória</h2><p class="sub">${h(u.nome)} (${h(u.login || u.email)}) vai entrar com esta senha e criar uma nova no próximo acesso.</p>
    <label class="f"><span>Senha provisória</span><input type="text" name="senha" autocomplete="off" minlength="6"></label><p class="err" id="mErr"></p>
    <div class="acts"><button type="button" class="btn" data-modal="0">Cancelar</button><button class="btn pri" type="submit">Definir senha</button></div></form>`);
  if (!r) return;
  const {error} = await sb.rpc('gr_redefinir_senha', {p_id: id, p_senha: r.senha});
  if (error) { toast('Não foi possível: ' + error.message); return; }
  await carregarUsuarios(); render(); toast('Senha provisória definida.'); mostrarAcesso(u, r.senha);
}
// ---------------- NUVEM (Supabase) ----------------
// Local-first: tudo é gravado no aparelho na hora; uma fila envia ao Supabase quando há internet.
const K_CACHE = 'giatf.nuvem.lotes.v1', K_FILA = 'giatf.nuvem.fila.v1', K_PERFIL = 'giatf.nuvem.perfil.v1', K_CFGN = 'giatf.nuvem.cfg.v1';
let sb = null, canal = null, enviando = false, tPull = null;
const nulo = v => v === '' || v === undefined ? null : v;
const paraLinha = l => ({
  id: l.id, nome: l.nome, fazenda: nulo(l.fazenda), categoria: l.categoria, estacao: nulo(l.estacao), carimbo: nulo(l.carimbo), protocolo: nulo(l.protocolo),
  rodada: rod(l), origem_id: l.origemId || null, implantadas: l.implantadas, d0: nulo(l.d0), data_ia: nulo(l.dataIA), inseminadas: l.inseminadas ?? null,
  faltou_ia: l.faltouIA ?? null, dg_faltou: l.dg ? (l.dg.faltou ?? null) : null,
  dg_data: l.dg ? nulo(l.dg.data) : null, dg_diagnosticadas: l.dg ? l.dg.diagnosticadas : null, dg_prenhas: l.dg ? l.dg.prenhas : null, ressinc: l.ressinc || null,
  dgf_data: l.dgFinal ? nulo(l.dgFinal.data) : null, dgf_diagnosticadas: l.dgFinal ? l.dgFinal.diagnosticadas : null, dgf_prenhas: l.dgFinal ? l.dgFinal.prenhas : null,
  criado_em: l.criadoEm || null, atualizado_em: l.atualizadoEm || agora(), criado_por: l.criadoPor || null});
const deLinha = r => ({
  id: r.id, nome: r.nome, fazenda: r.fazenda || '', categoria: r.categoria, estacao: r.estacao || '', carimbo: r.carimbo || '', protocolo: r.protocolo || '',
  rodada: r.rodada || 1, origemId: r.origem_id || null, implantadas: r.implantadas, d0: r.d0 || '', dataIA: r.data_ia || '', inseminadas: r.inseminadas,
  faltouIA: r.faltou_ia ?? null, dg: r.dg_prenhas != null ? {data: r.dg_data, diagnosticadas: r.dg_diagnosticadas, prenhas: r.dg_prenhas, faltou: r.dg_faltou ?? null} : null, ressinc: r.ressinc || null,
  dgFinal: r.dgf_prenhas != null ? {data: r.dgf_data, diagnosticadas: r.dgf_diagnosticadas, prenhas: r.dgf_prenhas} : null,
  criadoEm: r.criado_em, atualizadoEm: r.atualizado_em, criadoPor: r.criado_por});
const fila = () => ls.get(K_FILA, []);
function enfileirar(itens) {
  // várias edições do mesmo lote viram uma só (vale a última); excluir cancela envio pendente
  const f = fila().filter(x => !itens.some(n => n.id === x.id && n.op !== 'cfg' && x.op !== 'cfg') && !(itens.some(n => n.op === 'cfg') && x.op === 'cfg'));
  ls.set(K_FILA, f.concat(itens.map(x => Object.assign({seq: Date.now() + Math.random()}, x))));
  estadoSync(); enviar();
}
const gravarCache = () => { ls.set(K_CACHE, S.lotes); };
async function enviar() {
  if (!sb || enviando || !navigator.onLine || !liberado()) { estadoSync(); return; }
  const f = fila(); if (!f.length) { estadoSync(); return; }
  enviando = true; estadoSync();
  const feitos = new Set(); let erroRede = false, recusado = null;
  try {
    const ups = f.filter(x => x.op === 'up').sort((a, b) => (a.linha.rodada || 1) - (b.linha.rodada || 1));
    if (ups.length) { const {error} = await sb.from('gr_lotes').upsert(ups.map(x => x.linha)); if (error) throw error; ups.forEach(x => feitos.add(x.seq)); }
    const dels = f.filter(x => x.op === 'del');
    if (dels.length) { const {error} = await sb.from('gr_lotes').delete().in('id', dels.map(x => x.id)); if (error) throw error; dels.forEach(x => feitos.add(x.seq)); }
    const cfg = f.filter(x => x.op === 'cfg').pop();
    if (cfg) { const {error} = await sb.from('gr_config').update({cfg: cfg.cfg, atualizado_em: agora()}).eq('id', 1); if (error) throw error; f.filter(x => x.op === 'cfg').forEach(x => feitos.add(x.seq)); }
  } catch (e) {
    if (e && (e.code || '').match(/^(42501|23|22|P0001|PGRST)/)) recusado = e; else erroRede = true;
    console.warn('envio', e);
  }
  if (recusado) { // o servidor recusou (permissão ou dado inválido): descarta e recarrega a versão da nuvem
    f.forEach(x => feitos.add(x.seq));
    toast('A nuvem recusou a alteração: ' + (recusado.message || recusado.code) + '. Os dados foram recarregados.');
  }
  ls.set(K_FILA, fila().filter(x => !feitos.has(x.seq)));
  enviando = false; estadoSync();
  if (recusado) puxar();
  if (erroRede) setTimeout(enviar, 30000);
}
async function puxar() {
  if (!sb || !navigator.onLine || !liberado()) return;
  const {data, error} = await sb.from('gr_lotes').select('*').order('nome');
  if (error) { console.warn('puxar', error); return; }
  const pend = fila(), ups = new Map(pend.filter(x => x.op === 'up').map(x => [x.id, x])), dels = new Set(pend.filter(x => x.op === 'del').map(x => x.id));
  const serv = data.map(deLinha).filter(l => !dels.has(l.id) && !ups.has(l.id));
  const locais = S.lotes.filter(l => ups.has(l.id));
  S.lotes = serv.concat(locais); filtrarRetiros(); gravarCache();
  const c = await sb.from('gr_config').select('cfg').eq('id', 1).maybeSingle();
  if (c.data && c.data.cfg && !pend.some(x => x.op === 'cfg')) { S.cfg = Object.assign(JSON.parse(JSON.stringify(CFG0)), c.data.cfg); ls.set(K_CFGN, S.cfg); }
  if (pode('usu')) await carregarUsuarios();
  redesenhar();
}
// Botão Sincronizar: envia o que está pendente, baixa tudo e avisa os outros aparelhos conectados
let sincronizando = false;
function outrosAparelhos() {
  try { return Object.entries(canal.presenceState()).filter(([k]) => k !== DISPOSITIVO).map(([, v]) => (v && v[0] && v[0].nome) || 'Usuário'); } catch (e) { return []; }
}
async function versaoNova() {
  if (NO_ARTEFATO || !navigator.onLine) return null;
  try { const t = await (await fetch('sw.js?v=' + Date.now(), {cache: 'no-store'})).text(); const m = t.match(/giatf-v([\d.]+)/);
    return m && m[1] !== VERSAO_APP ? m[1] : null; } catch (e) { return null; }
}
async function oferecerAtualizacao(v) {
  if (S._ofereceu === v) return; S._ofereceu = v;
  if (!$('#ov').hidden || ['loteForm', 'dg', 'dgfinal'].includes(S.view)) { toast(`Nova versão ${v} do app disponível. Feche e abra o app para atualizar.`); return; }
  if (await confirmar('Nova versão do app', `A versão ${v} já está publicada (este aparelho está na ${VERSAO_APP}). O app vai reabrir e pedir sua senha.`, 'Atualizar agora')) location.reload();
}
function girarSync(on) { const b = $('#btSync'); if (b) { b.classList.toggle('gira', on); b.disabled = on; } }
async function sincronizarTodos() {
  if (S.modo !== 'nuvem') { toast('Na versão de teste os dados ficam só neste aparelho.'); return; }
  if (!navigator.onLine) { toast('Sem internet. As alterações ficam guardadas e vão sozinhas quando o sinal voltar.'); return; }
  if (sincronizando) return; sincronizando = true; girarSync(true);
  try {
    await enviar(); await puxar();
    let avisou = false;
    if (canal) try { const r = await canal.send({type: 'broadcast', event: 'sincronizar', payload: {nome: S.user.nome, uid: S.user.uid}}); avisou = r === 'ok'; } catch (e) {}
    const outros = outrosAparelhos(), pend = fila().length;
    const lista = [...new Set(outros)].join(', ');
    toast(pend ? `${pend} alteração(ões) ainda não chegaram à nuvem. Tente de novo em instantes.`
      : outros.length && avisou ? `Sincronizado. ${outros.length === 1 ? '1 aparelho conectado foi atualizado' : outros.length + ' aparelhos conectados foram atualizados'}: ${lista}.`
      : 'Sincronizado. Nenhum outro aparelho está com o app aberto agora; eles recebem tudo assim que abrirem.');
    const v = await versaoNova(); if (v) oferecerAtualizacao(v);
  } finally { sincronizando = false; girarSync(false); }
}
async function receberSync(p) {
  if (!S.user || !liberado()) return;
  await enviar(); await puxar();
  toast(`${(p && p.nome) || 'Um colega'} sincronizou: dados atualizados neste aparelho.`);
  const v = await versaoNova(); if (v) oferecerAtualizacao(v);
}
async function carregarUsuarios() {
  const {data} = await sb.from('gr_usuarios').select('*'); if (data) S.usuarios = data;
}
function redesenhar() {
  const ativo = document.activeElement;
  if (!$('#ov').hidden || (ativo && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ativo.tagName))) return;
  if (['lote', 'loteForm', 'dg', 'dgfinal'].includes(S.view) && S.param && !porId(S.param)) { S.pilha = []; S.view = 'lotes'; }
  if (['loteForm', 'dg', 'dgfinal'].includes(S.view)) return; // não apaga formulário aberto
  render();
}
const puxarLogo = () => { clearTimeout(tPull); tPull = setTimeout(puxar, 500); };
function estadoSync() {
  if (S.modo !== 'nuvem') return;
  S.sync.pend = fila().length;
  S.sync.estado = !navigator.onLine ? 'offline' : S.sync.pend ? 'pendente' : 'online'; atualizarTopo();
}
async function iniciarNuvem(cfg) {
  S.modo = 'nuvem'; S.exemplo = false; S.sync = {estado: 'conectando', pend: 0};
  S.cfg = Object.assign(JSON.parse(JSON.stringify(CFG0)), ls.get(K_CFGN, {})); atualizarTopo();
  await carregar('vendor/supabase.js');
  sb = window.supabase.createClient(cfg.url, cfg.chave, {auth: {persistSession: true, autoRefreshToken: true, storageKey: 'giatf-auth', detectSessionInUrl: true}});
  window.addEventListener('online', () => { estadoSync(); enviar(); puxar(); });
  window.addEventListener('offline', estadoSync);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { enviar(); puxarLogo(); } });
  sb.auth.onAuthStateChange((ev, sessao) => {
    if (ev === 'PASSWORD_RECOVERY') return novaSenha();
    if (ev === 'SIGNED_OUT') { S.user = null; S.lotes = []; S.view = 'login'; render(); return; }
    if (ev === 'SIGNED_IN' && sessao && S._desbloqueado && (!S.user || S.user.uid !== sessao.user.id)) setTimeout(() => entrarComSessao(sessao), 0);
  });
  // A tela de login aparece sempre que o app é aberto, mesmo com sessão guardada no aparelho
  S.view = 'login'; render();
}
async function entrarComSessao(sessao) {
  const u = sessao.user, salvo = ls.get(K_PERFIL, null);
  S.lotes = ls.get(K_CACHE, []); S.cfg = Object.assign(JSON.parse(JSON.stringify(CFG0)), ls.get(K_CFGN, {}));
  if (salvo && salvo.id === u.id) definirUsuario(u.id, u.email, salvo);
  if (navigator.onLine) {
    const {data, error} = await sb.rpc('gr_registrar', {p_nome: (u.user_metadata && u.user_metadata.nome) || ''});
    if (!error && data) definirUsuario(u.id, u.email, data);
    else if (error && !S.user) { S.view = 'login'; render(); toast('Não foi possível confirmar o acesso: ' + error.message); return; }
  }
  if (!S.user) { S.view = 'login'; render(); toast('Sem internet: o primeiro acesso precisa de conexão.'); return; }
  filtrarRetiros();
  if (!S.user.ativo) { S.view = 'espera'; render(); return; }
  if (S.user.troca_senha) { S.view = 'trocaSenha'; render(); return; }
  iniciarDados();
}
function definirUsuario(uid, email, d) {
  S.user = {uid, email, nome: d.nome, login: d.login, perfil: d.perfil, ativo: d.ativo, troca_senha: !!d.troca_senha, permissoes: d.permissoes || {}, retiros: d.retiros || []};
  ls.set(K_PERFIL, Object.assign({}, d, {id: uid}));
}
function iniciarDados() {
  if (['login', 'espera', 'trocaSenha'].includes(S.view)) S.view = primeiraTela();
  render(); estadoSync();
  if (!canal) canal = sb.channel('gr-mudancas', {config: {presence: {key: DISPOSITIVO}, broadcast: {self: false}}})
    .on('broadcast', {event: 'sincronizar'}, m => receberSync(m && m.payload))
    .on('presence', {event: 'sync'}, () => {})
    .on('postgres_changes', {event: '*', schema: 'public', table: 'gr_lotes'}, puxarLogo)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'gr_config'}, puxarLogo)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'gr_usuarios'}, async p => {
      if (p.new && p.new.id === S.user.uid) { const antes = JSON.stringify([S.user.perfil, S.user.ativo, S.user.troca_senha, S.user.permissoes, S.user.retiros]), retAntes = JSON.stringify(S.user.retiros);
        definirUsuario(S.user.uid, S.user.email, p.new);
        if (retAntes !== JSON.stringify(S.user.retiros)) { filtrarRetiros(); puxar(); }
        if (antes !== JSON.stringify([S.user.perfil, S.user.ativo, S.user.troca_senha, S.user.permissoes, S.user.retiros])) {
          S.view = !S.user.ativo ? 'espera' : S.user.troca_senha ? 'trocaSenha' : (['espera', 'trocaSenha'].includes(S.view) ? 'inicio' : S.view); S.pilha = []; render(); toast('Seu acesso foi atualizado pelo administrador.'); } }
      if (pode('usu')) { await carregarUsuarios(); if (S.view === 'usuarios') render(); } })
    .subscribe(st => { if (st === 'SUBSCRIBED' && S.user) canal.track({nome: S.user.nome, perfil: S.user.perfil, desde: agora()}).catch(() => {}); });
  enviar(); puxar();
}
async function novaSenha() {
  const r = await modal(`<form data-form="senha"><h2>Nova senha</h2><label class="f"><span>Nova senha</span><input type="password" name="senha" minlength="6" autocomplete="new-password"></label><label class="f"><span>Repita a nova senha</span><input type="password" name="conf" minlength="6" autocomplete="new-password"></label><p class="err" id="mErr"></p><div class="acts"><button type="button" class="btn" data-modal="0">Cancelar</button><button class="btn pri" type="submit">Salvar senha</button></div></form>`);
  if (!r) return;
  const {error} = await sb.auth.updateUser({password: r.senha}); if (!error && S.user) await guardarTrava(S.user.email, r.senha); toast(error ? 'Erro: ' + error.message : 'Senha alterada.');
}
const emailDoUsuario = u => u.includes('@') ? u.trim() : u.trim().toLowerCase() + '@iatf.local';
// Senha conferida sem internet: o aparelho guarda só uma impressão (PBKDF2) da última senha usada
const K_TRAVA = 'giatf.trava.v1', K_ULTIMO = 'giatf.ultimo-usuario.v1';
const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a)));
async function impressao(senha, sal) {
  const enc = new TextEncoder(), chave = await crypto.subtle.importKey('raw', enc.encode(senha), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({name: 'PBKDF2', salt: enc.encode(sal), iterations: 150000, hash: 'SHA-256'}, chave, 256));
}
async function guardarTrava(email, senha) {
  try { const sal = b64(crypto.getRandomValues(new Uint8Array(16))); ls.set(K_TRAVA, {email: email.toLowerCase(), sal, hash: await impressao(senha, sal)}); } catch (e) {}
}
async function conferirTrava(email, senha) {
  const t = ls.get(K_TRAVA, null); if (!t || t.email !== email.toLowerCase()) return false;
  try { return (await impressao(senha, t.sal)) === t.hash; } catch (e) { return false; }
}
async function login(f) {
  const err = $('#lErr'); err.textContent = ''; const usuario = f.usuario.value.trim(), senha = f.senha.value, email = emailDoUsuario(usuario);
  if (!usuario || senha.length < 6) { err.textContent = 'Informe usuário e senha (mínimo 6 caracteres).'; return; }
  $('#btLogin').disabled = true;
  try {
    let sessao = null;
    if (navigator.onLine) {
      try {
        const {data, error} = await sb.auth.signInWithPassword({email, password: senha});
        if (error) { if (/fetch|network|Failed/i.test(error.message || '') && !error.status) throw new TypeError('rede'); throw error; }
        sessao = data.session; await guardarTrava(email, senha);
      } catch (e) { if (!(e instanceof TypeError)) throw e; }   // sem conexão de verdade: cai para a conferência no aparelho
    }
    if (!sessao) {
      if (!await conferirTrava(email, senha)) {
        const t = ls.get(K_TRAVA, null);
        err.textContent = !t ? 'Sem internet. O primeiro acesso neste aparelho precisa de conexão.'
          : t.email !== email.toLowerCase() ? 'Sem internet, só entra quem usou este aparelho por último. Conecte-se para entrar com outro usuário.'
          : 'Usuário ou senha incorretos.'; return; }
      const {data: {session}} = await sb.auth.getSession();
      if (!session || (session.user.email || '').toLowerCase() !== email.toLowerCase()) { err.textContent = 'Sem internet. Este usuário ainda não entrou neste aparelho; conecte-se para entrar.'; return; }
      sessao = session; toast('Entrou sem internet. Os lançamentos serão enviados quando a conexão voltar.');
    }
    ls.set(K_ULTIMO, usuario); S._desbloqueado = true; S._senhaLogin = senha;
    await entrarComSessao(sessao);
  } catch (e) { err.textContent = /invalid login credentials/i.test(e.message || '') ? 'Usuário ou senha incorretos.' : e.message; }
  finally { const b = $('#btLogin'); if (b) b.disabled = false; }
}

// ---------------- eventos ----------------
document.addEventListener('click', async e => {
  const m = e.target.closest('[data-modal]');
  if (m) { e.preventDefault(); fecharModal(m.dataset.modal === '1'); return; }
  const t = e.target.closest('[data-go],[data-act]'); if (!t) return;
  if (t.tagName === 'A') e.preventDefault();
  if (t.dataset.go) {
    if (t.dataset.st) S.filtroSt = t.dataset.st;
    if (t.dataset.go === 'config' && S.view === 'config') return;
    return go(t.dataset.go, t.dataset.id || null);
  }
  const id = t.dataset.id, v = t.dataset.v;
  switch (t.dataset.act) {
    case 'voltar': return voltar();
    case 'novoLote': return go('loteForm', null);
    case 'filtroSt': S.filtroSt = v; return render();
    case 'regIA': return regIA(id);
    case 'enviar': return compartilhar([id], v);
    case 'pdfLotes': return envio && envio.pdf && enviarArquivos(envio.pdf, 'PDF');
    case 'jpgLotes': return envio && envio.jpg && enviarArquivos(envio.jpg, 'Imagem');
    case 'ressinc': return decidir(id, v);
    case 'mudarDecisao': return mudarDecisao(id);
    case 'excluirLote': return excluirLote(id);
    case 'dia': S.cal.dia = v; { const d = toD(v); S.cal.ano = d.getFullYear(); S.cal.mes = d.getMonth(); } return render();
    case 'mes': { const d = new Date(S.cal.ano, S.cal.mes + +v, 1); S.cal.ano = d.getFullYear(); S.cal.mes = d.getMonth(); return render(); }
    case 'relTipo': S.relTipo = v; return render();
    case 'limparFiltros': S.fRel = {estacao: '', fazenda: '', categoria: '', lote: '', de: '', ate: ''}; return render();
    case 'excel': return exportarExcel();
    case 'pdf': return exportarPDF(v === 'todos');
    case 'exemplo': return exemplo();
    case 'apagarExemplo': if (await confirmar('Apagar dados de exemplo?', 'Todos os lotes de exemplo serão removidos.', 'Apagar', true)) { S.exemplo = false; Dados.excluir(S.lotes.map(l => l.id)); render(); } return;
    case 'apagarTudo': if (await confirmar('Apagar todos os dados?', 'Esta ação não pode ser desfeita. Baixe um backup antes, se precisar.', 'Apagar tudo', true)) { S.exemplo = false; Dados.excluir(S.lotes.map(l => l.id)); toast('Dados apagados.'); render(); } return;
    case 'backup': return backup();
    case 'instalar': if (instalarEvt) { instalarEvt.prompt(); instalarEvt = null; } return;
    case 'sair': { const n = fila().length;
      if (n && !await confirmar('Sair com alterações não enviadas?', `${n} alteração(ões) ainda não chegaram à nuvem e serão perdidas.`, 'Sair mesmo assim', true)) return;
      ls.del(K_CACHE); ls.del(K_FILA); ls.del(K_PERFIL); ls.del(K_TRAVA); S._desbloqueado = false; if (sb) await sb.auth.signOut(); return; }
    case 'sincronizar': case 'sincronizarTodos': return sincronizarTodos();
    case 'redefinirSenha': return redefinirSenha(id);
    case 'enviarAcesso': { const u = S.usuarios.find(x => x.id === id); if (u) mostrarAcesso(u, ''); return; }
    case 'copiarAcesso': try { await navigator.clipboard.writeText(S._msgAcesso || ''); toast('Mensagem copiada.'); } catch (x) { toast('Não foi possível copiar aqui; use o WhatsApp.'); } return;
    case 'trocarMinhaSenha': return novaSenha();
    case 'perfisPadrao': { const f = t.form; PERFIS_EDITAVEIS.forEach(p => PERMS.forEach(([k]) => { f.elements[p + '|' + k].checked = !!PERFIS[p][k]; })); toast('Padrão marcado. Toque em Salvar perfis para aplicar.'); return; }
    case 'esqueci': { const em = document.querySelector('form[data-form=login]').usuario.value.trim();
      if (!em.includes('@')) { $('#lErr').textContent = 'Peça ao administrador para definir uma nova senha provisória para o seu usuário.'; return; }
      const {error} = await sb.auth.resetPasswordForEmail(em, {redirectTo: location.origin + location.pathname}); if (error) $('#lErr').textContent = error.message; else toast('Enviamos um e-mail para redefinir a senha.'); return; }
    case 'migrar': { const d = ls.get(K_DADOS, {lotes: []}); if (await confirmar('Enviar dados locais?', `${d.lotes.length} lote(s) deste aparelho serão enviados para a nuvem.`, 'Enviar')) { Dados.salvar(d.lotes); toast('Dados enviados.'); } return; }
  }
});
document.addEventListener('submit', e => {
  const f = e.target; e.preventDefault();
  const k = f.dataset.form;
  if (k === 'lote') salvarLoteForm(f);
  else if (k === 'dg') salvarDG(f);
  else if (k === 'dgfinal') salvarDGFinal(f);
  else if (k === 'cfg') salvarCfgForm(f);
  else if (k === 'login') login(f);
  else if (k === 'trocaSenha') trocarSenhaObrigatoria(f);
  else if (k === 'novoUsu') criarUsuario(f);
  else if (k === 'perfis') salvarPerfis(f);
  else if (k === 'usu') salvarUsuario(f);
  else if (k === 'senhaProv') { if ((f.senha.value || '').length < 6) { $('#mErr').textContent = 'Mínimo 6 caracteres.'; return; } fecharModal({senha: f.senha.value}); }
  else if (k === 'senha') { if ((f.senha.value || '').length < 6) { $('#mErr').textContent = 'Mínimo 6 caracteres.'; return; } if (f.senha.value !== f.conf.value) { $('#mErr').textContent = 'As duas senhas não são iguais.'; return; } fecharModal({senha: f.senha.value}); }
  else if (k === 'ia') { const d = f.data.value, q = num(f.qtd.value), fa = num(f.faltou.value) || 0, max = +f.qtd.max, er = $('#mErr');
    if (!d || q == null || q < 0) { er.textContent = 'Informe data e quantidade.'; return; } if (q > max) { er.textContent = 'Inseminadas não pode passar de ' + max + '.'; return; }
    if (fa < 0 || q + fa > max) { er.textContent = `Inseminadas + faltou IA (${q + fa}) não pode passar das ${max} implantadas.`; return; }
    fecharModal({data: d, qtd: q, faltou: fa}); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.classList && t.classList.contains('dt-nat')) { const hid = t.closest('.dt').querySelector('input[type=hidden]'); setData(hid, t.value); disparar(hid); return; }
  if (t.id === 'fIniEst') { S.fIni.estacao = t.value; render(); }
  if (t.id === 'fIniFaz') { S.fIni.fazenda = t.value; render(); }
  if (t.dataset.fr) { S.fRel[t.dataset.fr] = t.value; render(); }
  if ((t.dataset.preset !== undefined || t.name === 'personalizar') && t.form && t.form.elements.personalizar) marcarPerms(t.form);
  if ((t.dataset.preset !== undefined || t.name === 'rTodos') && t.form && t.form.elements.rTodos) marcarRetiros(t.form);
});
document.addEventListener('input', e => {
  const t = e.target; if (!t.classList || !t.classList.contains('dt-txt')) return;
  const n = t.value.replace(/\D/g, '').slice(0, 6);
  const v = n.length > 4 ? `${n.slice(0, 2)}/${n.slice(2, 4)}/${n.slice(4)}` : n.length > 2 ? `${n.slice(0, 2)}/${n.slice(2)}` : n;
  if (t.value !== v) t.value = v;
  const w = t.closest('.dt'), hid = w.querySelector('input[type=hidden]'), iso = v.length === 8 ? curtaParaIso(v) : '';
  t.classList.toggle('inval', v.length === 8 && !iso);
  if (hid.value !== iso && (iso || !v)) { hid.value = iso; w.querySelector('.dt-nat').value = iso; disparar(hid); }
  else if (!iso) hid.value = '';
});
document.addEventListener('input', e => { const f = e.target.form; if (!f || f.dataset.form !== 'ia') return;
  const q = num(f.qtd.value) || 0, fa = num(f.faltou.value) || 0, max = +f.qtd.max, o = $('#iaConta');
  if (o) o.textContent = `Implantadas ${max} · inseminadas ${q} · faltou IA ${fa} · outras não inseminadas ${Math.max(0, max - q - fa)} · taxa de serviço ${fP(pct(q, max))}`; });
document.addEventListener('click', e => { const n = e.target.closest && e.target.closest('.dt-nat'); if (n && n.showPicker) try { n.showPicker(); } catch (x) {} });
document.addEventListener('input', e => { if (e.target.id === 'busca') { S.busca = e.target.value; const pos = e.target.selectionStart; render(); const b = $('#busca'); b.focus(); try { b.setSelectionRange(pos, pos); } catch (x) {} } });
$('#btVoltar').addEventListener('click', voltar);

let instalarEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); instalarEvt = e; });

// ---------------- início ----------------
(async function iniciar() {
  carregarLocal();
  if (!NO_ARTEFATO && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost'))
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW:', err));
  const cfg = window.SUPABASE_CONFIG;
  if (cfg && cfg.url && cfg.chave && !NO_ARTEFATO) {
    try { S.view = 'login'; await iniciarNuvem(cfg); return; }
    catch (e) { S.modo = 'local'; carregarLocal(); toast('Falha ao conectar à nuvem: ' + e.message); }
  }
  S.sync = {estado: 'local', pend: 0};
  render();
})();
window.__IATF = {S, met, agreg, familia, nomeRessinc, analisarNome, relatorio, eventos, juntar, go};
}
