/* Ponte do Estoque de Sêmen com o app integrado: substitui a ponte do Windows (window.pc) */
(function () {
  var KEY = 'jsrural-dados-v2';
  function dataHoje() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  window.pc = {
    carregar: async function () { return { dados: localStorage.getItem(KEY), semModelo: true }; },
    salvar: async function (t) { localStorage.setItem(KEY, t); },
    arquivo: async function (nome, txt) { var ok = await window.__salvarBlob(nome, new Blob([txt], { type: /\.json$/i.test(nome) ? 'application/json' : 'text/csv' })); return ok ? nome : ''; },
    pdf: async function (nome, html, deitado) { await window.__htmlParaPdf(nome, html, deitado); return nome; },
    imprimir: async function (html, deitado) { try { await window.__htmlParaPdf('impressao-' + dataHoje() + '.pdf', html, deitado); return ''; } catch (e) { return e.message; } },
    copias: async function () { try { parent.__aviso('As cópias automáticas diárias ficam no app instalado no computador. Aqui, use "Salvar backup".'); } catch (e) {} },
    info: async function () { return { versao: '3.0.1' }; }
  };
})();
