/* Integração dos dados: um cadastro de lotes único, entregue a cada módulo no formato dele.
   Fonte principal: o cadastro do Gestão à Vista (gav-iatf-v1). Lotes/Diagnósticos (giatf.*) e
   Calendário (estacao-lotes-v1) são convertidos na entrada e devolvidos na saída de cada tela. */
var Ponte = (function () {
  var K = { gav: 'gav-iatf-v1', gdl: 'giatf.dados.v1', gdlCfg: 'giatf.cfg.v1', em: 'estacao-lotes-v1', est: 'jsrural-dados-v2', ok: 'integrado.v1', snap: 'integrado.snap.v1' };
  var ls = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    raw: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); return true; } catch (e) { return false; } }
  };
  var SIG = { 'Água Funda': 'AF', 'Pontal': 'PO', 'Seringa': 'SE', 'Placa': 'PL' };
  var CAT_EM = { 'Multíparas': 'Multípara', 'Primíparas': 'Primípara', 'Novilhas': 'Novilha', 'Secundíparas': 'Secundípara', 'Solteiras': 'Solteira', 'Novilhas precoces': 'Novilha precoce' };
  var CAT_GAV = {}; Object.keys(CAT_EM).forEach(function (k) { CAT_GAV[CAT_EM[k]] = k; });
  var PER = { 'Placa': ['Manhã', '06:30'], 'Pontal': ['Manhã', '07:00'], 'Água Funda': ['Tarde', '13:30'], 'Seringa': ['Tarde', '14:00'] };
  var ESTACAO_EM = 'em2627';
  var RK = ['d0_1', 'ia1', 'ia2', 'ia3', 'ia4', 'iatf1', 'iatf2', 'iatf3', 'iatf4', 'd0r1', 'd0r2', 'd0r3', 'diag1', 'diag2', 'diag3', 'pren1', 'pren2', 'pren3', 'ressinc1', 'ressinc2', 'ressinc3', 'dataDG', 'totalDG', 'prenDG'];
  var GDL_MAP = ['id', 'nome', 'rodada', 'origemId', 'd0', 'dataIA', 'implantadas', 'inseminadas', 'dg', 'ressinc', 'dgFinal', 'categoria', 'fazenda', 'carimbo', 'estacao', 'filhoId', 'extras', 'atualizadoEm', 'criadoEm', 'criadoPor'];
  var EM_MAP = ['id', 'estacaoId', 'numero', 'retiro', 'categoria', 'qtd', 'carimbo', 'ecc', 'd0'];

  function vazio(v) { return v == null || v === ''; }
  function n(v) { var x = +v; return isFinite(x) ? x : 0; }
  function addDias(s, d) { if (!s) return ''; var t = new Date(s + 'T12:00:00'); t.setDate(t.getDate() + d); return t.toISOString().slice(0, 10); }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function sigla(ret, faz) { if (SIG[ret]) return SIG[ret]; var f = (faz || []).find(function (x) { return x.nome === ret; }); return f ? f.sigla : String(ret || '').slice(0, 2).toUpperCase(); }
  function nomeRet(sg, faz) { var f = (faz || []).find(function (x) { return x.sigla === sg; }); if (f) return f.nome; for (var k in SIG) if (SIG[k] === sg) return k; return sg || ''; }
  function nomeRessinc(nome) { var m = (nome || '').match(/^(\s*[A-Za-zÀ-ú]+\s*\d+[A-Z]?R*)/); return m ? m[1] + 'R' + nome.slice(m[1].length) : (nome || 'Lote') + ' R'; }
  function numeroDe(nome) { var m = String(nome || '').match(/\b(?:Lt|Lote)\s*0*(\d+[A-Za-z]?)/i); return m ? (m[1].length < 2 ? '0' + m[1] : m[1]) : ''; }
  function extras(o, mapa) { var r = {}; Object.keys(o).forEach(function (k) { if (mapa.indexOf(k) < 0) r[k] = o[k]; }); return r; }
  var fonte = null; // janela do módulo Lotes (motor de dados com login e nuvem)
  function gdl() { return fonte && fonte.__IATF ? fonte.__IATF : null; }
  function fazendasGdl() { var g = gdl(); return (g && g.S.cfg && g.S.cfg.fazendas) || []; }
  function gav() { return ls.get(K.gav, { cfg: {}, lotes: [] }); }

  /* ---------- Gestão à Vista → Lotes / Diagnósticos ---------- */
  function paraGdl(L) {
    var out = [], faz = fazendasGdl();
    L.forEach(function (c) {
      var g = c._gdl || {}, gr = g.r || {}, rods = [];
      for (var i = 1; i <= 4; i++) {
        var impl = i === 1 ? n(vazio(c.implant) ? c.vacas : c.implant) : n(c['ressinc' + (i - 1)]);
        if (i > 1 && !(impl > 0)) break;
        var x = gr[i] || {}, ant = rods[i - 2];
        var r = Object.assign({}, x, {
          id: i === 1 ? c.id : (x.id || c.id + '-r' + i),
          nome: i === 1 ? (c.lote || 'Lote') : (x.nome || nomeRessinc(ant.nome)),
          rodada: i, origemId: i === 1 ? null : ant.id,
          categoria: c.categoria || '', fazenda: sigla(c.retiro, faz), carimbo: c.carimbo || '', estacao: g.estacao || '26/27',
          d0: (i === 1 ? c.d0_1 : c['d0r' + (i - 1)]) || '', dataIA: c['ia' + i] || '',
          implantadas: impl, inseminadas: vazio(c['iatf' + i]) ? null : n(c['iatf' + i]), dg: null, ressinc: null, dgFinal: null
        });
        delete r.dgData;
        if (i <= 3 && !vazio(c['diag' + i])) {
          r.dg = Object.assign({}, x.dgX || {}, { data: x.dgData || c['d0r' + i] || addDias(r.dataIA || r.d0, 30), diagnosticadas: n(c['diag' + i]), prenhas: n(c['pren' + i]) });
          var rs = c['ressinc' + i];
          r.ressinc = n(rs) > 0 ? 'sim' : (!vazio(rs) || x.ressincNao) ? 'nao' : null;
        }
        delete r.dgX; delete r.ressincNao;
        if (ant) ant.filhoId = r.id;
        rods.push(r);
      }
      if (!vazio(c.totalDG) || c.dataDG) rods[rods.length - 1].dgFinal = { data: c.dataDG || '', diagnosticadas: n(c.totalDG), prenhas: n(c.prenDG) };
      out.push.apply(out, rods);
    });
    return out;
  }
  /* ---------- Lotes / Diagnósticos → Gestão à Vista ---------- */
  function deGdl(G, L) {
    var faz = fazendasGdl(), porId = {}, filhos = {}, antigo = {};
    G.forEach(function (l) { porId[l.id] = l; if (l.origemId) filhos[l.origemId] = l; });
    L.forEach(function (c) { antigo[c.id] = c; });
    var maxN = L.reduce(function (a, c) { return Math.max(a, n(c.n)); }, 0);
    var raizes = G.filter(function (l) { return !l.origemId || !porId[l.origemId]; });
    return raizes.map(function (r0) {
      var cad = [r0], x = r0, guard = 0; while (filhos[x.id] && guard++ < 6) { x = filhos[x.id]; cad.push(x); }
      var c = Object.assign({}, antigo[r0.id] || { id: r0.id, n: ++maxN, calendario: 'Sim' });
      RK.forEach(function (k) { delete c[k]; });
      c.lote = r0.nome; c.categoria = r0.categoria; c.retiro = nomeRet(r0.fazenda, faz); c.carimbo = r0.carimbo || '';
      c.implant = r0.implantadas; if (vazio(c.vacas)) c.vacas = r0.implantadas;
      if (r0.d0) c.d0_1 = r0.d0;
      var g = { estacao: r0.estacao || '26/27', r: {} };
      cad.forEach(function (r, ix) {
        var i = ix + 1, x = extras(r, GDL_MAP), filho = cad[ix + 1];
        if (r.dataIA) c['ia' + i] = r.dataIA;
        if (r.inseminadas != null && r.inseminadas !== '') c['iatf' + i] = r.inseminadas;
        if (i > 1 && r.d0) c['d0r' + (i - 1)] = r.d0;
        if (r.dg && i <= 3) {
          c['diag' + i] = r.dg.diagnosticadas; c['pren' + i] = r.dg.prenhas;
          if (!c['d0r' + i]) c['d0r' + i] = r.dg.data;
          var dx = extras(r.dg, ['data', 'diagnosticadas', 'prenhas']); if (Object.keys(dx).length) x.dgX = dx;
          if (filho && filho.d0 && filho.d0 !== r.dg.data) x.dgData = r.dg.data;
          if (!filho && r.ressinc === 'nao') { c['ressinc' + i] = 0; x.ressincNao = true; }
        }
        if (filho && i <= 3) c['ressinc' + i] = filho.implantadas; // o lote R conta na IATF seguinte mesmo antes do DG do lote de origem
        if (i > 1) { x.id = r.id; x.nome = r.nome; }
        if (r.dgFinal) { c.dataDG = r.dgFinal.data; c.totalDG = r.dgFinal.diagnosticadas; c.prenDG = r.dgFinal.prenhas; }
        g.r[i] = x;
      });
      c._gdl = g;
      return c;
    });
  }
  /* ---------- Gestão à Vista → Calendário (Estação de Monta) ---------- */
  // Datas reais (D0, IATF, DG/D0 da ressinc.) viram ajustes de data no calendário; o que já foi feito vira manejo confirmado
  function estacaoPadrao() { var o = ls.get(K.em, null) || {}; return (o.config && o.config.estacaoAtiva) || ((o.estacoes || [])[0] || {}).id || ESTACAO_EM; }
  function emCfg() { var o = ls.get(K.em, {}) || {}; return o.config || {}; }
  function numEm(v, d) { var x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(x) ? x : d; }
  // Mesmo cronograma planejado do Estação de Monta (protocolos cadastrados, dias do DG e da ressinc. precoce)
  function protEm(id) { var ps = emCfg().protocolos || []; for (var i = 0; i < ps.length; i++) if (ps[i].id === id) return ps[i]; return ps[0] || null; }
  function offs(p, nov) { return p && p.manejos && p.manejos.length ? p.manejos.map(function (m) { return numEm(m.d, 0); }) : (nov ? [0, 7, 9] : [0, 8, 10]); }
  function planoEm(e) {
    var c = emCfg(), P1 = offs(protEm(e.protR1), e.protR1 === 'pt-novilha'), ps = emCfg().protocolos || [], pr = null;
    for (var i = 0; i < ps.length; i++) if (ps[i].id === e.protRess) pr = ps[i];
    var PR = pr ? offs(pr) : (ps.length ? offs(ps[0]) : P1);
    var R = Math.max(1, Math.min(3, +e.rodadas || 1)), prec = e.ressinc !== 'convencional', dg = numEm(c.dgDias, 30), rd = numEm(c.ressDia, 22);
    var pad = {}, ul = function (a) { return a[a.length - 1]; };
    P1.forEach(function (d, i) { pad['R1-' + i] = addDias(e.d0, d); });
    var ia = addDias(e.d0, ul(P1));
    for (var r = 2; r <= R; r++) {
      pad['DG' + (r - 1)] = addDias(ia, dg); var d0 = addDias(ia, prec ? rd : dg);
      PR.forEach(function (d, i) { pad['R' + r + '-' + i] = addDias(d0, d); }); ia = addDias(d0, ul(PR));
    }
    pad['DG' + R] = addDias(ia, dg);
    return { pad: pad, R: R, P1: P1, PR: PR, prec: prec, dg: dg, rd: rd };
  }
  // mantém o número como está no calendário (ex.: "1" e não "01") quando é o mesmo lote
  function numeroLote(c) { var a = numeroDe(c.lote), b = c._em && c._em.numeroEm, z = function (x) { return String(x || '').trim().toUpperCase().replace(/^0+(?=.)/, ''); };
    return (b && (!a || z(a) === z(b))) ? b : (a || b || String(c.n || '')); }
  // Protocolo de ressincronização das novilhas, quando cadastrado em Configurações do calendário
  function ressNovilha() { var p = (emCfg().protocolos || []).filter(function (x) { return /ress/i.test(x.nome || '') && /novilh/i.test(x.nome || ''); })[0]; return p ? p.id : 'pt-ress'; }
  function iaKey(p, r) { return 'R' + r + '-' + ((r === 1 ? p.P1 : p.PR).length - 1); }
  function paraEm(L) {
    return L.map(function (c) {
      var nov = /novilh/i.test(c.categoria || ''), per = PER[c.retiro] || ['Manhã', ''];
      var e = Object.assign({ protR1: nov ? 'pt-novilha' : 'pt-vaca', rodadas: nov ? 3 : 2, ressinc: 'convencional', protRess: nov ? ressNovilha() : 'pt-ress', periodo: per[0], hora: per[1], repasse: true, touros: '', obs: '' },
        clone(c._em) || {}, {
          id: c.id, estacaoId: (c._em && c._em.estacaoId) || estacaoPadrao(), numero: numeroLote(c), retiro: c.retiro || '',
          categoria: CAT_EM[c.categoria] || c.categoria || '', qtd: n(vazio(c.implant) ? c.vacas : c.implant), carimbo: c.carimbo || '', ecc: c.ecc1 || ''
        });
      // o que já está no cadastro manda: lote com 2ª ou 3ª rodada lançada aparece inteiro no calendário
      e.rodadas = Math.max(+e.rodadas || 1, n(c.ressinc2) > 0 ? 3 : n(c.ressinc1) > 0 ? 2 : 1);
      if (n(c.ressinc1) === 0 && !vazio(c.ressinc1)) e.rodadas = 1; else if (n(c.ressinc2) === 0 && !vazio(c.ressinc2)) e.rodadas = Math.min(e.rodadas, 2);
      var D = e.datas = Object.assign({}, e.datas || {}), F = e.feitos = Object.assign({}, e.feitos || {});
      var base = c._em && c._em.d0Base;
      if (base) {
        e.d0 = base;
        if (c.d0_1 && c.d0_1 !== (D['R1-0'] || base)) { // o D0 mudou no cadastro: o protocolo da 1ª rodada segue o novo D0
          e.d0 = c.d0_1; Object.keys(D).forEach(function (k) { if (/^R1-/.test(k)) delete D[k]; });
        }
      } else e.d0 = c.d0_1 || '';
      if (!e.d0) return e;
      var p = planoEm(e), eff = function (k) { return D[k] || p.pad[k]; };
      var put = function (k, v) { if (v === p.pad[k]) delete D[k]; else D[k] = v; };
      var muda = function (k, v) { return v && v !== eff(k) && !(F[k] && F[k].data === v); };
      var dgReg = function (r) { return (r === p.R || !p.prec) ? c['d0r' + r] : null; };
      // datas do cadastro (D0, IA, DG/D0 da ressinc.) viram datas do calendário; sem mudança, o calendário fica como está
      var moveu = false, ant = eff('R1-0');
      for (var r = 1; r <= p.R; r++) {
        var O = r === 1 ? p.P1 : p.PR, kIa = iaKey(p, r);
        if (r > 1) {
          var kDg = 'DG' + (r - 1), k0 = 'R' + r + '-0', reg = c['d0r' + (r - 1)];
          var dgN = dgReg(r - 1) || (moveu ? addDias(ant, p.dg) : null);
          if (muda(kDg, dgN)) put(kDg, dgN);
          var d0N = reg || (moveu ? addDias(ant, p.prec ? p.rd : p.dg) : null);
          if (muda(k0, d0N)) { put(k0, d0N); for (var i = 1; i < O.length - 1; i++) put('R' + r + '-' + i, addDias(d0N, O[i])); moveu = true; } else moveu = false;
          ant = eff(k0);
        }
        var iaN = c['ia' + r] || (moveu ? addDias(ant, O[O.length - 1]) : null);
        if (muda(kIa, iaN)) { put(kIa, iaN); moveu = true; } else moveu = false;
        ant = eff(kIa);
      }
      var dgF = dgReg(p.R) || (moveu ? addDias(ant, p.dg) : null);
      if (muda('DG' + p.R, dgF)) put('DG' + p.R, dgF);
      // o que já foi feito vira manejo confirmado (números do cadastro)
      var impl = n(vazio(c.implant) ? c.vacas : c.implant);
      for (r = 1; r <= p.R; r++) {
        var O2 = r === 1 ? p.P1 : p.PR, kI = iaKey(p, r), ins = c['iatf' + r], qb = r === 1 ? impl : n(c['ressinc' + (r - 1)]);
        if (!vazio(ins)) {
          for (var j = 0; j < O2.length - 1; j++) { var kk = 'R' + r + '-' + j; if (!F[kk]) F[kk] = { data: eff(kk), n: qb, movs: [] }; }
          F[kI] = Object.assign({}, F[kI] || { movs: [] }, { data: c['ia' + r] || (F[kI] && F[kI].data) || eff(kI), n: n(ins) });
        }
        if (r <= 3 && !vazio(c['diag' + r])) F['DG' + r] = Object.assign({}, F['DG' + r] || { movs: [] }, { data: dgReg(r) || (F['DG' + r] && F['DG' + r].data) || eff('DG' + r), n: n(c['diag' + r]), prenhes: n(c['pren' + r]) });
      }
      if (!vazio(c.totalDG)) F.DGF = Object.assign({}, F.DGF || { movs: [] }, { data: c.dataDG || '', n: n(c.totalDG), prenhes: n(c.prenDG) });
      return e;
    });
  }
  function deEm(E, L) {
    var antigo = {}; L.forEach(function (c) { antigo[c.id] = c; });
    var maxN = L.reduce(function (a, c) { return Math.max(a, n(c.n)); }, 0);
    return E.map(function (e) {
      var c = Object.assign({}, antigo[e.id] || { id: e.id, n: ++maxN, calendario: 'Sim' });
      var cat = CAT_GAV[e.categoria] || e.categoria;
      if (!c.lote) c.lote = 'Lt ' + (e.numero || '?') + ' - ' + sigla(e.retiro) + ' - ' + (cat || '').slice(0, 4) + '. ' + (e.carimbo || '') + ' EM 26/27';
      else if (e.numero && numeroDe(c.lote) !== e.numero) c.lote = c.lote.replace(/\b(Lt|Lote)\s*0*\d+[A-Za-z]?/i, 'Lt ' + e.numero);
      c.retiro = e.retiro; c.categoria = cat; c.carimbo = e.carimbo || '';
      if (n(e.qtd) !== n(vazio(c.implant) ? c.vacas : c.implant)) { c.implant = n(e.qtd); if (vazio(c.vacas)) c.vacas = n(e.qtd); }
      if (!vazio(e.ecc)) c.ecc1 = e.ecc; else delete c.ecc1;
      if (!e.d0) delete c.d0_1;
      // datas e manejos confirmados no calendário voltam para o cadastro
      if (e.d0) {
        var p = planoEm(e), D = e.datas || {}, f = e.feitos || {}, eff = function (k) { return D[k] || p.pad[k]; };
        c.d0_1 = eff('R1-0');
        for (var r = 1; r <= p.R; r++) {
          var kIa = iaKey(p, r), kDg = 'DG' + r, k0 = 'R' + r + '-0';
          if (r > 1 && (f[k0] || D[k0] || c['d0r' + (r - 1)])) c['d0r' + (r - 1)] = (f[k0] && f[k0].data) || eff(k0);
          if (f[kIa]) { c['ia' + r] = f[kIa].data || eff(kIa); if (f[kIa].n != null) c['iatf' + r] = n(f[kIa].n); }
          else if (D[kIa] || c['ia' + r]) c['ia' + r] = eff(kIa);
          var dgDoCad = r === p.R || !p.prec;
          if (r <= 3 && f[kDg]) { c['diag' + r] = n(f[kDg].n); c['pren' + r] = n(f[kDg].prenhes); if (dgDoCad) c['d0r' + r] = f[kDg].data || eff(kDg); }
          else if (dgDoCad && (D[kDg] || c['d0r' + r])) c['d0r' + r] = eff(kDg);
        }
        if (f.DGF) { c.dataDG = f.DGF.data; c.totalDG = n(f.DGF.n); c.prenDG = n(f.DGF.prenhes); }
      }
      c._em = extras(e, EM_MAP); c._em.estacaoId = e.estacaoId; c._em.d0Base = e.d0 || ''; if (e.numero) c._em.numeroEm = e.numero;
      return c;
    });
  }

  /* ---------- cadastro único a partir dos lotes (nuvem) ---------- */
  var DONO = ['id', 'lote', 'categoria', 'retiro', 'carimbo', 'implant', '_gdl', '_em'];
  function gavExtras(c) { var o = {}; Object.keys(c).forEach(function (k) { if (RK.indexOf(k) < 0 && DONO.indexOf(k) < 0) o[k] = c[k]; }); return o; }
  function lotesG() { var g = gdl(); return g ? (g.S.lotes || []) : []; }
  function canon() {
    var G = lotesG(), base = [];
    G.forEach(function (l) { if (!l.origemId) { var x = l.extras || {}; var c = Object.assign({ id: l.id }, clone(x.gav) || {}); if (x.em) c._em = clone(x.em); base.push(c); } });
    return deGdl(G, base);
  }
  var SEM = ['atualizadoEm', 'criadoEm', 'criadoPor', 'filhoId'];
  function estavel(v) { if (Array.isArray(v)) return '[' + v.map(estavel).join(',') + ']'; if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined && v[k] !== null; }).map(function (k) { return JSON.stringify(k) + ':' + estavel(v[k]); }).join(',') + '}'; return JSON.stringify(v === undefined ? null : v); }
  function assinaturaLote(l) { var o = {}; Object.keys(l).forEach(function (k) { if (SEM.indexOf(k) < 0) o[k] = l[k]; }); return estavel(o); }
  // Grava nos lotes (e na nuvem) o que mudou no Gestão à Vista ou no Calendário
  // Segurança: o Calendário e o Gestão à Vista nunca excluem lotes, e não criam lotes em massa
  var avisoPonte = null;
  function aplicar(Lnovo, opc) {
    opc = opc || {}; var g = gdl(); if (!g) return 0;
    var G = lotesG(), porId = {}; G.forEach(function (l) { porId[l.id] = l; });
    var Gn = paraGdl(Lnovo), cPor = {}; Lnovo.forEach(function (c) { cPor[c.id] = c; });
    var salvar = [], vistos = {};
    Gn.forEach(function (r) {
      var ant = porId[r.id], novo = Object.assign({}, ant || {}, r);
      if (!r.origemId) {
        var c = cPor[r.id], ex = Object.assign({}, (ant && ant.extras) || {});
        ex.gav = gavExtras(c); if (c._em) ex.em = c._em; else delete ex.em;
        novo.extras = ex;
      }
      Object.keys(novo).forEach(function (k) { if (novo[k] === undefined) delete novo[k]; });
      vistos[r.id] = true;
      if (!ant || assinaturaLote(ant) !== assinaturaLote(novo)) salvar.push(novo);
    });
    var novosRaiz = salvar.filter(function (l) { return !porId[l.id] && !l.origemId; });
    var limite = opc.maxNovos == null ? 3 : opc.maxNovos;
    if (novosRaiz.length > limite) {
      var bloq = {}; novosRaiz.forEach(function (l) { bloq[l.id] = 1; });
      salvar = salvar.filter(function (l) { return !bloq[l.id] && !(l.origemId && bloq[l.origemId]) && porId[l.id]; });
      avisoPonte = novosRaiz.length + ' lotes novos não foram criados. Cadastre lotes novos na tela Lotes.';
    }
    var excluir = [];
    if (opc.excluir) { var ids = new Set(Lnovo.map(function (c) { return c.id; }));
      G.forEach(function (l) { if (!vistos[l.id]) { var r = l, k = 0; while (r.origemId && porId[r.origemId] && k++ < 6) r = porId[r.origemId]; if (!ids.has(r.id) || r !== l) excluir.push(l.id); } }); }
    salvar.sort(function (a, b) { return (a.rodada || 1) - (b.rodada || 1); });
    if (salvar.length) g.Dados.salvar(salvar);
    if (excluir.length) g.Dados.excluir(excluir);
    return salvar.length + excluir.length;
  }

  /* ---------- entrega e recolhimento por módulo ---------- */
  var snap = {};
  function gav() { return ls.get(K.gav, { cfg: {}, lotes: [] }); }
  function cfgEm(o) {
    var g = gdl(), c = (g && g.S.cfg) || {}, faz = c.fazendas || [];
    o.config = o.config || {};
    if (!o.config.fazenda) o.config.fazenda = c.nomeFazenda || '';
    if (faz.length && !(o.config.retiros || []).length) o.config.retiros = faz.map(function (f) { return f.nome; });
    if (o.config.dgDias == null && c.diasDG) o.config.dgDias = c.diasDG;
    if (!(o.estacoes || []).length) o.estacoes = [{ id: ESTACAO_EM, nome: c.estacao || '26/27', inicio: '2026-10-05', fim: '2027-02-28', meta: 80 }];
    if (!o.config.estacaoAtiva || !o.estacoes.some(function (e) { return e.id === o.config.estacaoAtiva; })) o.config.estacaoAtiva = o.estacoes[0].id;
    return o;
  }
  function recolher(mod) {
    if (mod === 'gav') {
      var L = gav().lotes || [], sig = JSON.stringify(L);
      if (snap.gav == null || sig === snap.gav) return false;
      snap.gav = sig; return aplicar(L) > 0;
    }
    if (mod === 'estacao') {
      var o = ls.get(K.em, null); if (!o) return false;
      var sigE = JSON.stringify(o.lotes || []);
      if (snap.estacao == null || sigE === snap.estacao) return false;
      // só os lotes que mudaram no calendário voltam para o cadastro
      var antes = {}; (JSON.parse(snap.estacao) || []).forEach(function (e) { antes[e.id] = estavel(e); });
      var C = canon(), mud = (o.lotes || []).filter(function (e) { return antes[e.id] !== estavel(e); }), idsAgora = {};
      (o.lotes || []).forEach(function (e) { idsAgora[e.id] = true; });
      var conv = {}; deEm(mud, C).forEach(function (c) { conv[c.id] = c; });
      var L = C.map(function (c) { return conv[c.id] || c; });
      Object.keys(conv).forEach(function (id) { if (!C.some(function (c) { return c.id === id; })) L.push(conv[id]); });
      snap.estacao = sigE; return aplicar(L) > 0;
    }
    return false;
  }
  function entregar(mod) {
    if (mod === 'gav') {
      var d = gav(), L = canon(), g = gdl();
      if (g && g.S.cfg && g.S.cfg.nomeFazenda) d.cfg = Object.assign(d.cfg || {}, { fazenda: g.S.cfg.nomeFazenda });
      d.lotes = L; var antes = ls.raw(K.gav); ls.set(K.gav, d); snap.gav = JSON.stringify(L); return ls.raw(K.gav) !== antes;
    }
    if (mod === 'estacao') {
      var o = cfgEm(ls.get(K.em, null) || { config: {}, estacoes: [], lotes: [], produtos: [], semen: [], botijoes: [], movs: [] });
      o.lotes = paraEm(canon()); var a2 = ls.raw(K.em); ls.set(K.em, o); snap.estacao = JSON.stringify(o.lotes); return ls.raw(K.em) !== a2;
    }
    return false;
  }
  async function iniciar(janelaLotes) {
    fonte = janelaLotes;
    if (!ls.raw(K.gav)) ls.set(K.gav, { cfg: {}, lotes: [] });
    var em = cfgEm(ls.get(K.em, null) || { config: {}, estacoes: [], lotes: [], produtos: [], semen: [], botijoes: [], movs: [] });
    ls.set(K.em, em);
  }
  function dadosFazenda() {
    var g = gdl(), c = (g && g.S.cfg) || {};
    return { nome: c.nomeFazenda || (gav().cfg || {}).fazenda || '', estacao: 'EM ' + (c.estacao || '26/27'), fazendas: c.fazendas || [] };
  }
  function salvarFazenda(nome, estacao, fazendas) {
    var g = gdl(), est = String(estacao || '').replace(/^EM\s*/i, '');
    if (g) g.Dados.salvarCfg(Object.assign({}, g.S.cfg, { nomeFazenda: nome, estacao: est, fazendas: fazendas }));
    var d = gav(); d.cfg = Object.assign(d.cfg || {}, { fazenda: nome, estacao: 'EM ' + est, retiros: fazendas.map(function (f) { return f.nome; }) }); ls.set(K.gav, d);
    var em = ls.get(K.em, {}); em.config = Object.assign(em.config || {}, { fazenda: nome, retiros: fazendas.map(function (f) { return f.nome; }) });
    (em.estacoes || []).forEach(function (e) { if (e.id === ESTACAO_EM) e.nome = est; }); ls.set(K.em, em);
    var s = ls.get(K.est, null); if (s && s.cfg) { s.cfg.nome = nome; ls.set(K.est, s); }
  }
  // Importa o backup do app Estação de Monta: configuração, protocolos, hormônios e o calendário de cada lote
  function importarEm(d) {
    var nn = function (x) { x = String(x || '').trim().toUpperCase(); return x.replace(/^0+(?=.)/, ''); };
    var C = canon(), porChave = {};
    C.forEach(function (c) { var k = nn(numeroDe(c.lote)) + '|' + c.retiro; if (!porChave[k]) porChave[k] = c; });
    var casados = 0, novos = [], usados = {};
    (d.lotes || []).forEach(function (e) {
      var c = porChave[nn(e.numero) + '|' + e.retiro];
      if (c && !usados[c.id]) { usados[c.id] = true; casados++; c._em = extras(e, EM_MAP); c._em.estacaoId = e.estacaoId; c._em.d0Base = e.d0 || ''; if (e.numero) c._em.numeroEm = e.numero; }
      else novos.push(e);
    });
    var L = C.concat(deEm(novos, C));
    var o = { config: d.config || {}, estacoes: d.estacoes || [], produtos: d.produtos || [], semen: d.semen || [], botijoes: d.botijoes || [], movs: d.movs || [], lotes: [] };
    ls.set(K.em, cfgEm(o));
    var n = aplicar(L, { maxNovos: 10 });
    entregar('estacao');
    return { casados: casados, novos: novos.map(function (e) { return 'Lote ' + e.numero + ' · ' + e.retiro; }), gravados: n };
  }

  function backup() {
    var g = gdl(), o = { app: 'Gestão Reprodutiva IATF (integrado)', versao: 2, gerado: new Date().toISOString(), lotes: lotesG(), cfg: (g && g.S.cfg) || null, recusados: ls.get('giatf.nuvem.recusados.v1', []), dados: {} };
    [K.gav, K.em, K.est, 'integrado.tema.v1'].forEach(function (k) { var v = ls.raw(k); if (v != null) o.dados[k] = v; });
    return o;
  }
  // Confere um arquivo de backup e diz o que há nele (nada é gravado aqui)
  function lerBackup(o) {
    if (!o || !/integrado/.test(o.app || '') || !Array.isArray(o.lotes) || !o.dados || typeof o.dados !== 'object') throw new Error('Este arquivo não é um backup do app integrado.');
    if (!o.lotes.every(function (l) { return l && l.id && l.nome; })) throw new Error('O backup tem lotes com problema e não foi restaurado.');
    var d = {}; Object.keys(o.dados).forEach(function (k) { try { d[k] = typeof o.dados[k] === 'string' ? JSON.parse(o.dados[k]) : o.dados[k]; } catch (e) { throw new Error('O backup está danificado e não foi restaurado.'); } });
    var est = d[K.est], em = d[K.em];
    if (est && !(est.v === 2 && Array.isArray(est.movs) && Array.isArray(est.touros))) throw new Error('O estoque de sêmen deste backup está com problema.');
    return { gerado: o.gerado || '', lotes: o.lotes, cfg: o.cfg || null, est: est || null, em: em || null, gavcfg: (d[K.gav] && d[K.gav].cfg) || null, tema: d['integrado.tema.v1'] || null };
  }
  // Volta calendário, hormônios, estoque, metas e cores ao que está no backup e regrava os lotes dele. Lotes criados depois não são apagados.
  async function restaurar(o) {
    var b = lerBackup(o), g = gdl(), r = null;
    if (!g || g.S.modo !== 'nuvem' || !g.S.user || g.S.user.perfil !== 'Administrador') throw new Error('Só o Administrador pode restaurar um backup.');
    if (!navigator.onLine) throw new Error('Sem internet. Conecte o aparelho para restaurar o backup.');
    for (var i = 0; i < 20 && !(r && r.ok); i++) { if (i) await new Promise(function (ok) { setTimeout(ok, 500); }); r = await sincronizar(); if (r.erro) break; }
    if (!r || !r.ok || r.reset) throw new Error('Não consegui falar com a nuvem. Nada foi restaurado; tente de novo.');
    if (b.em) DOCS.em.gravar(b.em);
    if (b.est) DOCS.est.gravar(b.est);
    if (b.gavcfg) DOCS.gavcfg.gravar(b.gavcfg);
    if (b.tema) DOCS.tema.gravar(b.tema);
    if (b.cfg) g.Dados.salvarCfg(Object.assign({}, g.S.cfg, clone(b.cfg), { perfis: g.S.cfg.perfis })); // as permissões atuais ficam
    if (b.lotes.length) g.Dados.salvar(clone(b.lotes));
    var f = await sincronizar();
    return { lotes: b.lotes.length, enviado: !!(f && f.ok) };
  }

  /* ---------- nuvem: documentos compartilhados (calendário, hormônios, estoque, metas, cores) ---------- */
  var DOCS = {
    em: { ler: function () { var o = ls.get(K.em, null); if (!o) return null; o = clone(o); delete o.lotes; return o; },
          gravar: function (v) { var o = ls.get(K.em, {}) || {}; var l = o.lotes; o = clone(v); o.lotes = l || []; ls.set(K.em, o); }, mod: 'estacao', mesclar: function (b, l, r) { return mesclarEm(b, l, r); }, perm: ['estoque', 'cfg'] },
    est: { ler: function () { return ls.get(K.est, null); }, gravar: function (v) { ls.set(K.est, v); }, mod: 'estoque', mesclar: function (b, l, r) { return mesclarEst(b, l, r); }, perm: ['estoque'] },
    gavcfg: { ler: function () { return (gav().cfg) || null; }, gravar: function (v) { var d = gav(); d.cfg = v; ls.set(K.gav, d); }, mod: 'gav', cfg: true },
    tema: { ler: function () { return ls.get('integrado.tema.v1', null); }, gravar: function (v) { ls.set('integrado.tema.v1', v); }, mod: null, cfg: true }
  };
  // A nuvem devolve os campos em outra ordem: compara o conteúdo, não a ordem
  function iguais(a, b) { if (a === undefined || b === undefined) return a === b; return estavel(a) === estavel(b); }
  function temIds(a) { return Array.isArray(a) && a.length > 0 && a.every(function (x) { return x && typeof x === 'object' && x.id != null; }); }
  // Mescla em 3 vias: o que mudou só aqui vale; o que mudou só na nuvem vale; listas com id se mesclam item a item
  function mesclar(b, l, r) {
    if (iguais(l, b)) return clone(r);
    if (iguais(r, b) || r === undefined) return clone(l);
    if (l === undefined) return clone(r);
    var lista = (temIds(l) || temIds(r) || temIds(b)) && Array.isArray(l) && Array.isArray(r);
    if (lista) {
      var bi = {}, li = {}, ri = {}, ordem = [];
      (b || []).forEach(function (x) { bi[x.id] = x; }); l.forEach(function (x) { li[x.id] = x; }); r.forEach(function (x) { ri[x.id] = x; });
      r.forEach(function (x) { ordem.push(x.id); }); l.forEach(function (x) { if (!(x.id in ri)) ordem.push(x.id); });
      var out = [];
      ordem.forEach(function (id) {
        var B = bi[id], Lx = li[id], Rx = ri[id];
        if (Lx === undefined && B !== undefined) { if (!iguais(Rx, B)) out.push(Rx); return; }
        if (Rx === undefined && B !== undefined) { if (!iguais(Lx, B)) out.push(Lx); return; }
        out.push(B === undefined ? (Lx !== undefined ? Lx : Rx) : mesclar(B, Lx, Rx));
      });
      return out;
    }
    if (l && r && typeof l === 'object' && typeof r === 'object' && !Array.isArray(l) && !Array.isArray(r)) {
      var o = {}, bb = (b && typeof b === 'object' && !Array.isArray(b)) ? b : {};
      Object.keys(Object.assign({}, bb, l, r)).forEach(function (k) {
        var v = mesclar(bb[k], l[k], r[k]);
        if (v !== undefined && !(k in l && !(k in r) && false)) o[k] = v;
        if (!(k in l) && (k in bb) && iguais(r[k], bb[k])) delete o[k];
        if (!(k in r) && (k in bb) && iguais(l[k], bb[k])) delete o[k];
      });
      return o;
    }
    return clone(l);
  }
  function idx(a) { var o = {}; (a || []).forEach(function (x) { o[x.id] = x; }); return o; }
  // Hormônios e produtos: o saldo é refeito pelos lançamentos dos dois aparelhos (e pelos acertos feitos direto no cadastro)
  function efeito(doc, alvoSemen, id) {
    return ((doc && doc.movs) || []).reduce(function (s, m) { return (m.estornado || m.itemId !== id || (m.alvo === 'semen') !== alvoSemen) ? s : s + n(m.qtd); }, 0);
  }
  function mesclarEm(b, l, r) {
    var m = mesclar(b, l, r); if (iguais(l, b) || iguais(r, b)) return m;
    [['produtos', 'estoque', false], ['semen', 'doses', true]].forEach(function (t) {
      var B = idx(b[t[0]]), L = idx(l[t[0]]), R = idx(r[t[0]]), c = t[1];
      (m[t[0]] || []).forEach(function (x) {
        var bi = B[x.id], li = L[x.id], ri = R[x.id]; if (!bi || !li || !ri) return;
        var acerto = (n(li[c]) - n(bi[c])) - (efeito(l, t[2], x.id) - efeito(b, t[2], x.id));
        var v = Math.round((n(ri[c]) + efeito(m, t[2], x.id) - efeito(r, t[2], x.id) + acerto) * 10) / 10;
        if (v !== n(x[c])) x[c] = v;
      });
    });
    return m;
  }
  // Estoque de sêmen: junta os lançamentos; se os dois aparelhos usaram o mesmo número de documento, o deste aparelho recebe o próximo
  function mesclarEst(b, l, r) {
    var m = mesclar(b, l, r); if (iguais(l, b) || iguais(r, b)) return m;
    var B = idx(b.movs), R = idx(r.movs), docs = {}, ns = {}, maxN = 0, prox = (m.cfg && m.cfg.prox) || {};
    m.seq = Math.max(n(l.seq), n(r.seq));
    Object.keys(prox).forEach(function (k) { prox[k] = Math.max(n(l.cfg.prox[k]), n(r.cfg.prox[k])); });
    (r.movs || []).forEach(function (x) { if (!B[x.id]) docs[x.doc] = 1; ns[x.n] = 1; });
    (m.movs || []).forEach(function (x) { maxN = Math.max(maxN, n(x.n)); });
    (m.movs || []).forEach(function (x) {
      if (B[x.id] || R[x.id]) return; // só os lançados neste aparelho
      if (ns[x.n]) x.n = ++maxN; ns[x.n] = 1;
      var d = String(x.doc || '').match(/^\d{5}([ESTA])$/);
      if (d && docs[x.doc]) { x.doc = String(prox[d[1]]++).padStart(5, '0') + d[1]; }
      docs[x.doc] = 1;
    });
    return m;
  }
  // Calendário/hormônios num documento só: cada parte só muda com a sua permissão (o banco confere de novo)
  function soPermitido(m, nuvem, g) {
    var o = Object.assign({}, m);
    if (!g.pode('cfg')) ['config', 'estacoes'].forEach(function (k) { if (nuvem[k] !== undefined) o[k] = clone(nuvem[k]); });
    if (!g.pode('estoque')) ['produtos', 'semen', 'botijoes', 'movs'].forEach(function (k) { if (nuvem[k] !== undefined) o[k] = clone(nuvem[k]); });
    return o;
  }
  var sincronizando = false, ultimaSinc = null;
  async function sincronizar(opc) {
    var g = gdl(); if (!g || sincronizando || !navigator.onLine) return { ok: false };
    var sb = g.sb && g.sb(); if (!sb || g.S.modo !== 'nuvem' || !g.S.user) return { ok: false };
    sincronizando = true; var mudou = {};
    try {
      var r = await sb.from('gi_docs').select('chave,valor,versao'); if (r.error) throw r.error;
      var rem = {}; (r.data || []).forEach(function (x) { rem[x.chave] = x; });
      // O administrador zerou os dados na nuvem: limpa este aparelho antes de enviar qualquer coisa
      var rz = rem.reset && rem.reset.valor && rem.reset.valor.em;
      if (rz && rz !== ls.raw('gi.reset')) return { ok: true, reset: rz };
      for (var chave in DOCS) {
        var aberta = !!(opc && opc.pular && DOCS[chave].mod === opc.pular);
        var D = DOCS[chave], local = D.ler(), baseRaw = ls.raw('gi.base.' + chave), base = baseRaw ? JSON.parse(baseRaw) : undefined, rr = rem[chave];
        // sem permissão de ver o estoque: nada dele fica neste aparelho
        if (chave === 'est' && !g.pode('verest')) { ['gi.base.est', 'gi.base.envio.est', K.est].forEach(function (k) { if (ls.raw(k) != null) { localStorage.removeItem(k); mudou.estoque = true; } }); continue; }
        var podeGravar = D.cfg ? g.pode('cfg') : !D.perm || D.perm.some(function (p) { return g.pode(p); });
        // resposta perdida na rodada anterior: se a nuvem já tem o que este aparelho enviou, ele vira a base
        var env = ls.get('gi.base.envio.' + chave, null);
        if (env && rr && rr.versao === env.v && iguais(rr.valor, env.m)) base = env.m;
        if (!rr) {
          if (local != null && podeGravar) { var ins = await sb.from('gi_docs').insert({ chave: chave, valor: local, versao: 1, atualizado_por: g.S.user.nome }); if (!ins.error) ls.set('gi.base.' + chave, JSON.stringify(local)); }
          continue;
        }
        // Tela aberta: envia o que foi lançado nela, sem mexer no que está na tela. Se outro aparelho também mudou, junta ao sair dela
        if (aberta) {
          if (local == null || base === undefined || !podeGravar || !iguais(base, rr.valor) || iguais(local, base)) continue;
          if (chave === 'em') local = soPermitido(local, rr.valor, g);
          if (iguais(local, rr.valor)) continue;
          ls.set('gi.base.envio.' + chave, { v: rr.versao + 1, m: local });
          var ua = await sb.from('gi_docs').update({ valor: local, versao: rr.versao + 1, atualizado_em: new Date().toISOString(), atualizado_por: g.S.user.nome }).eq('chave', chave).eq('versao', rr.versao).select('versao');
          if (!ua.error && ua.data && ua.data.length) { ls.set('gi.base.' + chave, JSON.stringify(local)); localStorage.removeItem('gi.base.envio.' + chave); }
          continue;
        }
        // primeira vez neste aparelho: vale o que está na nuvem
        var m = (local == null || base === undefined || (D.perm && !podeGravar)) ? clone(rr.valor) : (D.mesclar || mesclar)(base, local, rr.valor);
        if (chave === 'em') m = soPermitido(m, rr.valor, g);
        if (!iguais(m, local)) { D.gravar(m); if (D.mod) mudou[D.mod] = true; }
        ls.set('gi.base.' + chave, JSON.stringify(rr.valor)); // o que já veio da nuvem não conta de novo se o envio falhar
        if (!iguais(m, rr.valor) && podeGravar) {
          ls.set('gi.base.envio.' + chave, { v: rr.versao + 1, m: m });
          var up = await sb.from('gi_docs').update({ valor: m, versao: rr.versao + 1, atualizado_em: new Date().toISOString(), atualizado_por: g.S.user.nome }).eq('chave', chave).eq('versao', rr.versao).select('versao');
          if (up.error || !up.data || !up.data.length) { if (up.error) console.warn('envio ' + chave, up.error); continue; } // outro aparelho gravou antes: tenta de novo na próxima rodada
        }
        ls.set('gi.base.' + chave, JSON.stringify(podeGravar ? m : rr.valor)); localStorage.removeItem('gi.base.envio.' + chave);
      }
      ultimaSinc = new Date();
      return { ok: true, mudou: mudou };
    } catch (e) { console.warn('sincronizar', e); return { ok: false, erro: e }; }
    finally { sincronizando = false; }
  }

  function zerarAparelho(marca) {
    var fixos = [K.gav, K.em, K.est, 'integrado.tema.v1', 'giatf.nuvem.lotes.v1', 'giatf.nuvem.fila.v1', 'giatf.dados.v1', 'gav-view', 'gav-last-backup', 'gav-backup-snooze'];
    try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf('gi.base.') === 0 || fixos.indexOf(k) >= 0) localStorage.removeItem(k); }); } catch (e) {}
    ls.set('gi.reset', marca);
  }
  return { K: K, iniciar: iniciar, recolher: recolher, entregar: entregar, canon: canon, aplicar: aplicar, paraGdl: paraGdl, deGdl: deGdl, paraEm: paraEm, deEm: deEm, mesclar: mesclar, mesclarEm: mesclarEm, mesclarEst: mesclarEst, lerBackup: lerBackup, restaurar: restaurar,
    dadosFazenda: dadosFazenda, importarEm: importarEm, aviso: function () { var a = avisoPonte; avisoPonte = null; return a; }, salvarFazenda: salvarFazenda, backup: backup, sincronizar: sincronizar, zerarAparelho: zerarAparelho, gav: gav, ls: ls, gdl: gdl, ultimaSinc: function () { return ultimaSinc; } };
})();
