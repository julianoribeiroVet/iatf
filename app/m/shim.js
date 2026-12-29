/* Ponte de cada módulo com o app integrado (carregado antes do código original do módulo) */
(function () {
  var P = null;
  try { if (window.parent && window.parent !== window && window.parent.__INTEGRADO) P = window.parent; } catch (e) {}
  window.__EMB = !!P;
  if (P) {
    document.documentElement.classList.add('emb');
    // Downloads passam pelo app integrado: PDFs abrem primeiro numa prévia na tela
    var real = null; try { real = P.claude || null; } catch (e) {}
    window.claude = {
      use: async function (nome) {
        var r = null; try { if (real && real.use) r = await real.use(nome); } catch (e) { r = null; }
        if (nome !== 'downloads') return r;
        return { save: async function (o) {
          var blob = o.data instanceof Blob ? o.data : new Blob([o.data], { type: /\.pdf$/i.test(o.filename) ? 'application/pdf' : 'application/octet-stream' });
          if (/\.pdf$/i.test(o.filename) && P.__previaPdf) {
            var ok = await P.__previaPdf(o.filename, blob);
            if (!ok) { var er = new Error('declined'); er.code = 'declined'; throw er; }
            return;
          }
          if (r) return r.save({ filename: o.filename, data: blob });
          var u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = o.filename; a.__direto = true; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 8000);
        } };
      }
    };
  }

  // Salvar arquivos: usa o recurso de downloads do Claude quando existir; senão, o download normal
  async function salvarBlob(nome, blob) {
    var dl = null;
    try { if (window.claude && window.claude.use) dl = await window.claude.use('downloads'); } catch (e) { dl = null; }
    if (dl) {
      try { await dl.save({ filename: nome, data: blob }); return true; }
      catch (e) { if (!(e && e.code === 'declined')) alertaPai('Não foi possível salvar o arquivo ' + nome + '.'); return false; }
    }
    var u = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = u; a.download = nome; a.__direto = true; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 8000); return true;
  }
  window.__salvarBlob = salvarBlob;
  function alertaPai(t) { try { if (P && P.__aviso) P.__aviso(t); } catch (e) {} }

  // Links de download criados pelo módulo passam pela mesma rota
  var clickOrig = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download && !this.__direto && window.claude && window.claude.use && /^(blob:|data:)/.test(this.href)) {
      var nome = this.download, href = this.href;
      fetch(href).then(function (r) { return r.blob(); }).then(function (b) { salvarBlob(nome, b); });
      return;
    }
    return clickOrig.apply(this, arguments);
  };

  // Gera PDF a partir de uma página HTML (usado pelos relatórios do estoque)
  function carregar(src) {
    return new Promise(function (ok, erro) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { erro(new Error('Não carregou ' + src)); }; document.head.appendChild(s); });
  }
  async function libs() {
    if (!window.html2canvas) await carregar('../../vendor/html2canvas.min.js');
    if (!(window.jspdf && window.jspdf.jsPDF)) await carregar('../../vendor/jspdf.umd.min.js');
  }
  window.__htmlParaPdf = async function (nome, html, deitado) {
    await libs();
    var larg = deitado ? 1123 : 794;
    var f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:-10000px;top:0;width:' + larg + 'px;height:1200px;border:0;visibility:hidden';
    document.body.appendChild(f);
    try {
      await new Promise(function (ok) { f.onload = ok; f.srcdoc = html; });
      await new Promise(function (ok) { setTimeout(ok, 350); });
      var d = f.contentDocument, alt = Math.max(d.documentElement.scrollHeight, d.body.scrollHeight);
      f.style.height = alt + 'px';
      var cv = await window.html2canvas(d.body, { scale: 2, backgroundColor: '#ffffff', windowWidth: larg, width: larg, height: alt });
      var J = window.jspdf.jsPDF, pdf = new J({ orientation: deitado ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
      var W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight();
      var pxPorPag = Math.floor(cv.width * H / W), y = 0, pag = 0;
      while (y < cv.height) {
        var h = Math.min(pxPorPag, cv.height - y), c = document.createElement('canvas');
        c.width = cv.width; c.height = h; var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, h);
        g.drawImage(cv, 0, y, cv.width, h, 0, 0, cv.width, h);
        if (pag++) pdf.addPage();
        pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, W, h * W / cv.width);
        y += h;
      }
      await salvarBlob(nome, pdf.output('blob'));
      return nome;
    } finally { f.remove(); }
  };
})();

/* Cores do layout definidas em Configurações (valem para todas as telas) */
(function () {
  var KT = 'integrado.tema.v1', PAD = { pri: '#00003C', dest: '#5b7a1e', fundo: '#ffffff', menu: '#ffffff' };
  var p = location.pathname, mod = /\/m\/lotes\//.test(p) ? 'lotes' : /\/m\/gav\//.test(p) ? 'gav' : /\/m\/estacao\//.test(p) ? 'estacao' : /\/m\/estoque\//.test(p) ? 'estoque' : '';
  function tema() { var t = {}; try { t = JSON.parse(localStorage.getItem(KT) || '{}') || {}; } catch (e) {} return Object.assign({}, PAD, t); }
  function css(t) {
    var P = t.pri, D = t.dest, F = t.fundo, v = { '--tema-pri': P, '--tema-dest': D, '--tema-fundo': F };
    if (mod === 'lotes') Object.assign(v, { '--bg': F, '--pri': P, '--acao': P });
    if (mod === 'gav') Object.assign(v, { '--bg': F, '--band': P, '--brand': P, '--accent': D });
    if (mod === 'estacao') Object.assign(v, { '--bg': F, '--accent': P, '--s1': P });
    if (mod === 'estoque') Object.assign(v, { '--bg': F, '--navy': P, '--pri': P });
    v['color-scheme'] = 'light';
    var r = ':root{' + Object.keys(v).map(function (k) { return k + ':' + v[k] + ' !important'; }).join(';') + '}';
    r += 'html,body{background:' + F + ' !important}';
    if (mod === 'estacao') r += 'header.top{background:' + P + ' !important}';
    return r;
  }
  function aplicar() {
    // o app integrado é sempre claro, mesmo com o Windows ou o celular no modo escuro
    document.documentElement.setAttribute('data-theme', 'light');
    var s = document.getElementById('tema-integrado');
    if (!s) { s = document.createElement('style'); s.id = 'tema-integrado'; (document.head || document.documentElement).appendChild(s); }
    s.textContent = css(tema());
    // mantém o estilo do tema por último, para vencer o CSS do módulo
    if (document.head && s !== document.head.lastElementChild) document.head.appendChild(s);
  }
  window.__aplicarTema = aplicar;
  aplicar();
  document.addEventListener('DOMContentLoaded', aplicar);
  window.addEventListener('storage', function (e) { if (e.key === KT) aplicar(); });
})();

/* Salvar → prévia → Confirmar ou Refazer, em todas as movimentações */
(function () {
  var P = null; try { if (window.parent !== window && window.parent.__previaLanc) P = window.parent; } catch (e) {}
  if (!P) return;
  var p = location.pathname, mod = /\/m\/lotes\//.test(p) ? 'lotes' : /\/m\/estacao\//.test(p) ? 'estacao' : /\/m\/estoque\//.test(p) ? 'estoque' : '';
  function elegivel(f, botao) {
    var txt = ((botao && botao.textContent) || '').trim();
    if (/Apagar|Importar|Restaurar|Entrar|senha/i.test(txt)) return false;
    if (mod === 'lotes') return ['lote', 'dg', 'dgfinal', 'ia'].indexOf(f.dataset.form) >= 0;
    if (mod === 'estacao') return ['fConf', 'fMov', 'fAjuste', 'fLote'].indexOf(f.id) >= 0;
    if (mod === 'estoque') return !!f.closest('#dlg');
    return false;
  }
  function limpa(t) { return String(t || '').replace(/\s+/g, ' ').replace(/\s*\*\s*$/, '').trim(); }
  function rotulo(el) { var r0 = rotulo0(el); return r0.split(/\s\*|\s\+\s/)[0].replace(/[↑↓]\s*/g, '').trim(); }
  function rotulo0(el) {
    var lb = el.closest('label');
    if (lb) { var t = ''; for (var i = 0; i < lb.childNodes.length && !t; i++) { var n = lb.childNodes[i]; if (n.nodeType === 3) t = limpa(n.textContent); else if (n.nodeType === 1 && !/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(n.tagName) && !n.querySelector('input,select,textarea')) t = limpa(n.textContent); } if (t) return t; }
    if (el.id) { var l2 = el.ownerDocument.querySelector('label[for="' + el.id + '"]'); if (l2) return limpa(l2.textContent); }
    var td = el.closest('td'); if (td) { var tr = td.parentNode, i = [].indexOf.call(tr.children, td), tb = td.closest('table'), th = tb && tb.querySelector('thead tr') && tb.querySelector('thead tr').children[i]; var lin = tr.querySelector('td'); if (th) return limpa(th.textContent) + (lin && lin !== td ? ' · ' + limpa(lin.textContent).slice(0, 40) : ''); }
    return limpa(el.getAttribute('aria-label') || el.placeholder || el.name || '');
  }
  function valor(el) {
    if (el.tagName === 'SELECT') { var o = el.options[el.selectedIndex]; return o ? limpa(o.textContent) : ''; }
    if (el.type === 'checkbox') return el.checked ? 'Sim' : 'Não';
    if (el.type === 'radio') return el.checked ? (rotulo(el) || el.value) : '';
    var v = String(el.value || '').trim();
    if (el.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v)) v = v.slice(8, 10) + '/' + v.slice(5, 7) + '/' + v.slice(2, 4);
    return v;
  }
  function resumo(f) {
    var linhas = [], vistos = {};
    f.querySelectorAll('input,select,textarea').forEach(function (el) {
      if (el.type === 'hidden' || el.type === 'submit' || el.type === 'button' || el.type === 'file' || el.disabled) return;
      if (!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)) return;
      if (el.type === 'radio' && !el.checked) return;
      var r = rotulo(el), v = valor(el); if (!v || !r) return;
      if (vistos[r]) return; vistos[r] = 1; linhas.push([r, v]);
    });
    var caixa = f.closest('#dlg, .modal, #sheet, [role=dialog], .card') || f, h = caixa.querySelector('h1,h2,h3') || (f.ownerDocument.querySelector('#sheet h2'));
    var titulo = h ? limpa(h.textContent) : 'Lançamento';
    var info = []; caixa.querySelectorAll('.sub, .small.muted, .muted').forEach(function (x, i) { if (i < 2 && x.textContent.trim().length < 140 && !x.querySelector('input,select')) info.push(limpa(x.textContent)); });
    var dest = []; f.querySelectorAll('[data-previa]').forEach(function (x) { if (!x.hidden && x.textContent.trim()) dest.push(limpa(x.textContent)); });
    return { titulo: titulo, info: dest.concat(info.filter(Boolean)).slice(0, 2), linhas: linhas };
  }
  document.addEventListener('submit', function (e) {
    var f = e.target, b = e.submitter || null;
    if (f.__ok) { f.__ok = false; return; }
    if (!elegivel(f, b)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    P.__previaLanc(resumo(f)).then(function (ok) {
      if (!ok) { var x = f.querySelector('input:not([type=hidden]),select,textarea'); if (x) try { x.focus(); } catch (er) {} return; }
      f.__ok = true;
      if (f.requestSubmit) { try { b ? f.requestSubmit(b) : f.requestSubmit(); return; } catch (er) {} }
      f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
  }, true);
})();

/* Tela do celular dentro do app integrado: um cabeçalho só, menos espaço perdido no topo e campos que não dão zoom no iPhone */
(function () {
  if (!window.__EMB) return;
  var p = location.pathname, mod = /\/m\/lotes\//.test(p) ? 'lotes' : /\/m\/gav\//.test(p) ? 'gav' : /\/m\/estacao\//.test(p) ? 'estacao' : /\/m\/estoque\//.test(p) ? 'estoque' : '';
  var css = 'html.emb input:not([type=checkbox]):not([type=radio]):not([type=color]),html.emb select,html.emb textarea{font-size:16px !important}';
  // iPhone: o campo de data nativo ignora a largura da coluna e passa por cima do vizinho; sem a aparência nativa ele respeita o espaço
  if (mod !== 'lotes') css += 'html.emb input[type=date],html.emb input[type=time]{-webkit-appearance:none;appearance:none;box-sizing:border-box;display:block;width:100%;min-width:0;max-width:100%;padding-inline:8px;text-align:left}' +
    'html.emb input[type=date]::-webkit-date-and-time-value,html.emb input[type=time]::-webkit-date-and-time-value{margin:0;text-align:left;min-height:1.3em}';
  if (mod === 'lotes') css += 'html.emb .fab{bottom:16px}html.emb header.top button.menu[data-go=config]{display:none}';
  if (mod === 'estacao') css += 'html.emb header.top .brand{padding-block:8px;gap:0}html.emb header.top .brand .logo,html.emb header.top .brand .titles{display:none}' +
    'html.emb header.top .brand .acts{display:flex;flex-wrap:nowrap;gap:8px;flex:1 1 100%}html.emb header.top .brand .acts select{flex:1 1 0;min-width:0;width:auto}html.emb header.top .brand .acts .btn{flex:none;padding-inline:12px}' +
    'html.emb header.top .brand [data-act=pdf] span,html.emb header.top .brand [data-act=jpgCal] span{font-size:0}html.emb header.top .brand [data-act=pdf] span::after{content:"PDF";font-size:15px}html.emb header.top .brand [data-act=jpgCal] span::after{content:"JPG";font-size:15px}html.emb .wrap{padding-block:4px 32px}';
  if (mod === 'gav') css += 'html.emb #logoBox,html.emb .band-title .eyebrow,html.emb .band-title h1{display:none}html.emb .band-in{padding:8px 16px;gap:4px 18px}html.emb .band-title{flex:1 1 100%}html.emb .band-title .sub{font-size:15px}html.emb .band-meta{gap:18px}html.emb .band-meta div{flex-direction:row;align-items:baseline;gap:6px}html.emb .band-meta b{font-size:15px}' +
    'html.emb .toolbar .seg{display:flex;flex-wrap:nowrap;overflow-x:auto;max-width:100%;scrollbar-width:none}html.emb .toolbar .seg button{flex:none}html.emb main *{min-width:0}html.emb main table,html.emb main table *{min-width:revert}';
  if (mod === 'estoque') css += 'html.emb header{height:56px;padding:7px 12px}html.emb header .lg,html.emb header>div:not(.ac){display:none}html.emb header .ac{margin:0;width:100%}html.emb header .ac .bt{flex:1 1 0;padding:6px 8px}html.emb header .ac .bt.al{flex:0 0 68px}' +
    'html.emb nav{top:56px;scrollbar-width:none}html.emb main{padding:14px 14px 32px}html.emb .hero .lg,html.emb .hero h1{display:none}html.emb .hero{gap:10px}html.emb .hero .row .bt{flex:1 1 auto}' +
    'html.emb .cn .bt,html.emb .br .bt,html.emb .cd .bt.s{padding-inline:6px;white-space:normal}html.emb .fl label,html.emb .fl label.g{flex:1 1 calc(50% - 5px)}html.emb .fl label:has(select):has(+ label input[type=date]){flex:1 1 100%}html.emb dialog .g2 label:has(input[type=date]),html.emb dialog .g3 label:has(input[type=date]),html.emb dialog .g2>*:has(.lk),html.emb dialog .g2 label:has([name=obs]){grid-column:1/-1}html.emb .kp b{font-size:24px}html.emb .df{flex-wrap:wrap;padding:10px 12px}html.emb .df p:empty{display:none}html.emb .df p{flex:1 1 100%}html.emb .df .bt{flex:1 1 auto;padding:6px 10px}';
  var s = document.createElement('style'); s.id = 'celular-integrado'; s.textContent = '@media (max-width:820px){' + css + '}' + (mod === 'estoque' ? 'html.emb nav button{flex:none}' : '');
  document.head.appendChild(s);
  // Estoque: a aba aberta fica sempre à vista na fileira de abas
  if (mod === 'estoque') document.addEventListener('DOMContentLoaded', function () {
    var nav = document.getElementById('nav'); if (!nav) return;
    new MutationObserver(function () { var b = nav.querySelector('[aria-current]'); if (b) nav.scrollLeft = b.offsetLeft - (nav.clientWidth - b.offsetWidth) / 2; }).observe(nav, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-current'] });
  });
})();

/* Datas como 28/12/26 nos campos do celular (o iPhone escreve "28 de dez. de 2026"). O campo continua sendo o do aparelho:
   só o texto mostrado é desenhado por cima, então tocar nele abre o calendário normalmente. A tela de lotes já tem campo próprio. */
(function () {
  if (!window.__EMB || /\/m\/lotes\//.test(location.pathname) || !window.matchMedia('(pointer:coarse)').matches) return;
  var s = document.createElement('style');
  s.textContent = 'html.emb input[type=date].dcurta{color:transparent !important;-webkit-text-fill-color:transparent;caret-color:transparent;background-repeat:no-repeat;background-position:left 10px center,right 9px center;background-size:auto 20px,18px 18px}' +
    'html.emb input[type=date].dcurta::-webkit-date-and-time-value,html.emb input[type=date].dcurta::-webkit-datetime-edit{opacity:0}html.emb input[type=date].dcurta::-webkit-calendar-picker-indicator{opacity:0}';
  document.head.appendChild(s);
  function svg(w, h, dentro) { return 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">' + dentro + '</svg>') + '")'; }
  var ICO = svg(24, 24, '<g fill="none" stroke="#63635c" stroke-width="2"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></g>');
  function pintar(i) {
    var v = i.value, ok = /^\d{4}-\d{2}-\d{2}$/.test(v), t = ok ? v.slice(8, 10) + '/' + v.slice(5, 7) + '/' + v.slice(2, 4) : 'dd/mm/aa';
    if (i.__dc === t && i.classList.contains('dcurta')) return;
    i.__dc = t; i.classList.add('dcurta');
    i.style.backgroundImage = svg(84, 20, '<text x="0" y="15.5" font-family="-apple-system,system-ui,Segoe UI,Roboto,Arial,sans-serif" font-size="16" fill="' + (ok ? '#1c1c1a' : '#8a8a84') + '">' + t + '</text>') + ',' + ICO;
  }
  function todos(r) { if (r.matches && r.matches('input[type=date]')) pintar(r); if (r.querySelectorAll) r.querySelectorAll('input[type=date]').forEach(pintar); }
  // valor trocado pelo próprio app (ex.: escolher "Este mês") também atualiza o texto
  var d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(HTMLInputElement.prototype, 'value', { configurable: true, enumerable: d.enumerable, get: d.get, set: function (v) { d.set.call(this, v); if (this.type === 'date' && this.isConnected) pintar(this); } });
  ['input', 'change'].forEach(function (ev) { document.addEventListener(ev, function (e) { if (e.target.type === 'date') pintar(e.target); }, true); });
  document.addEventListener('reset', function (e) { setTimeout(function () { todos(e.target); }, 0); }, true);
  new MutationObserver(function (ms) { ms.forEach(function (m) { m.addedNodes.forEach(function (x) { if (x.nodeType === 1) todos(x); }); }); }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', function () { todos(document); });
})();

/* Usuários e acessos valem em todas as telas: calendário, hormônios, Gestão à Vista e estoque de sêmen.
   Esconde o botão que o usuário não pode usar e, se a ação chegar por outro caminho, não deixa seguir. O banco confere de novo ao salvar. */
(function () {
  if (!window.__EMB) return;
  var p = location.pathname, mod = /\/m\/gav\//.test(p) ? 'gav' : /\/m\/estacao\//.test(p) ? 'estacao' : /\/m\/estoque\//.test(p) ? 'estoque' : '';
  if (!mod) return;
  function pode(k) { try { return !window.parent.__pode || window.parent.__pode(k); } catch (e) { return false; } }
  function lista(o) { var r = {}; Object.keys(o).forEach(function (k) { o[k].split(' ').forEach(function (a) { r[a] = k; }); }); return r; }
  // ação do botão -> permissão necessária ("a|b" = uma das duas)
  var ACOES = {
    estacao: lista({
      'lote': 'novoLote dupLote importarLotes ilPrev ilOk', 'editar': 'editLote sugPlano', 'cal': 'confirmar ajustar desfazer ajDesfazer', 'excluir': 'del:lote',
      'estoque': 'abastecer novoBotijao editBotijao novoSemen editSemen entSemen saiSemen ajSemen togSemen novoProduto editProd entProd saiProd ajProd togProd abrirCatalogo addCat carregarCatalogo del:prod del:sem del:bot',
      'cfg': 'cfgSave cfgReset addRegra rmRegra addProt rmProt addMan rmMan addItem rmItem rmLogo novaEstacao editEstacao ativarEst demo rmDemo impOk backup del:est', 'enviar': 'waSemana waDia waGo waCopiar', 'rel|enviar': 'pdf jpgCal xls'
    }),
    gav: lista({ 'lote': 'new-lote dup-lote', 'editar': 'save-lote import-xlsx imp-yes', 'excluir': 'del-lote del-lote-yes', 'cfg': 'rm-logo logo-bg rm-cow reset-colors reset-metas export-json', 'rel|enviar': 'pdf export-xlsx' }),
    estoque: lista({ 'estoque': 'mov editaMov duplica apagaMov estorna touro touroRapido ativo apagaTouro ajustar tbot tcan sobe apagaL logo semLogo logoPad desfazer executar', 'cfg': 'backup restaura importa recarrega zera' })
  }[mod];
  var FORMS = { fLote: 'lote|editar', fConf: 'cal', fAjuste: 'cal', fProd: 'estoque', fSem: 'estoque', fBot: 'estoque', fMov: 'estoque', fEst: 'cfg' };
  function tem(ks) { return !ks || ks.split('|').some(pode); }
  function precisa(a, el) {
    if (mod === 'estacao' && a === 'del') return ACOES['del:' + (el && el.dataset.k)];
    var k = ACOES[a];
    if (mod === 'estacao' && a === 'confirmar' && el) {
      var id = el.dataset.id, ev = el.dataset.k || '', t = ''; try { t = window.__tipoEv ? window.__tipoEv(id, ev) : ''; } catch (e) {}
      if (/^DGF/.test(ev)) return 'dgf'; if (t === 'dg' || /^DG/.test(ev)) return 'dg'; if (t === 'iatf') return 'ia|editar';
    }
    return k;
  }
  window.__podeAcao = function (a, el) { return tem(precisa(a, el)); };
  var ult = 0;
  function negar(e) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (Date.now() - ult > 1500) { ult = Date.now(); try { window.parent.__aviso('Seu usuário não tem permissão para esta alteração. Peça ao administrador em Usuários e acessos.'); } catch (x) {} }
  }
  var attr = mod === 'estoque' ? 'data-a' : 'data-act';
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[' + attr + ']'); if (b && !tem(precisa(b.getAttribute(attr), b))) return negar(e);
    if (mod === 'gav') { var g = e.target.closest('[data-liberar],[data-liberar-ok],[data-usepv]'); if (g && !pode('editar')) return negar(e); var c = e.target.closest('[data-rm],[data-up],[data-add]'); if (c && !pode('cfg')) return negar(e); }
  }, true);
  document.addEventListener('submit', function (e) {
    var f = e.target, md = mod === 'estacao' && f.id === 'fConf' && window.__MOD && window.__MOD.st.modal;
    if (md) { if (!tem(precisa('confirmar', { dataset: { id: md.lote, k: md.evk } }))) return negar(e); return; }
    if (mod === 'estacao' && FORMS[f.id] && !tem(FORMS[f.id])) return negar(e);
    if (mod === 'estoque' && f.dataset && f.dataset.add && !pode('estoque')) return negar(e);
  }, true);
  ['input', 'change'].forEach(function (ev) { document.addEventListener(ev, function (e) {
    var d = e.target.dataset || {}, k = '';
    if (mod === 'estacao') { if (d.uso !== undefined) k = 'cal'; else if (d.cfg || d.cfgn || d.cfgl || d.pt != null || d.rg != null || d.cr != null || e.target.id === 'cf-logo' || e.target.id === 'cf-imp') k = 'cfg'; }
    if (mod === 'gav' && (d.c || d.p || d.meta || d.list)) k = 'cfg';
    if (mod === 'gav' && d.k && !d.c) k = 'editar|lote';
    if (mod === 'estoque' && (d.nota || d.cfg || d.prox || d.nome)) k = 'estoque';
    if (k && !tem(k)) { negar(e); if (e.target.defaultValue !== undefined && e.target.type !== 'file') e.target.value = e.target.defaultValue; }
  }, true); });
  var st = document.createElement('style'); st.id = 'permissoes'; document.head.appendChild(st);
  window.__aplicarPerm = function () {
    var sel = []; Object.keys(ACOES).forEach(function (a) {
      if (tem(ACOES[a])) return; var x = a.split(':');
      sel.push('[' + attr + '="' + x[0] + '"]' + (x[1] ? '[data-k="' + x[1] + '"]' : ''));
    });
    // confirmar DG pede a permissão de DG, mesmo para quem não confirma os outros manejos
    if (mod === 'estacao' && (pode('dg') || pode('dgf') || pode('ia'))) sel = sel.filter(function (s) { return s !== '[data-act="confirmar"]'; });
    if (mod === 'gav' && !pode('editar')) sel.push('[data-liberar]');
    var css = sel.length ? sel.join(',') + '{display:none !important}' : '';
    if (mod === 'estoque' && !pode('estoque')) css += '#nav [data-v="config"]{display:none !important}[data-nota]{pointer-events:none}';
    st.textContent = css;
  };
  window.__aplicarPerm();
})();
