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
