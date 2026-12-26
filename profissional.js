// Página do profissional: sem conta, sem cookie e sem guardar nada no aparelho. A chave fica depois do # e não vai para o servidor que hospeda a página.
(function () {
  var API = 'https://bgpnnlumyiqxgkqjicbn.supabase.co/functions/v1/ritual-link';
  var $ = function (id) { return document.getElementById(id); };
  var chave = location.hash.slice(1);
  function chamar(corpo) {
    return fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo), referrerPolicy: 'no-referrer' })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Não consegui agora.'); return j; }); },
        function () { throw new Error('Sem conexão. Confira a internet e abra de novo.'); });
  }
  function aviso(t, s) { $('aviso').textContent = ''; var h = document.createElement('h1'); h.textContent = t; $('aviso').append(h); if (s) { var p = document.createElement('p'); p.textContent = s; $('aviso').append(p); } }
  function enviado(quando) { $('form').hidden = true; $('envio').textContent = 'Plano enviado'; $('retorno').textContent = 'Enviado em ' + new Date(quando).toLocaleDateString('pt-BR') + '. Para mandar outro, peça um link novo.'; }
  chamar({ acao: 'ver', chave: chave }).then(function (d) {
    $('aviso').hidden = true; $('corpo').hidden = false;
    $('titulo').textContent = d.resumo.titulo; document.title = d.resumo.titulo;
    $('periodo').textContent = d.resumo.periodo + (d.para ? '. Preparado para ' + d.para : '') + '. O link vale até ' + new Date(d.expira_em).toLocaleDateString('pt-BR') + '.';
    d.resumo.secoes.forEach(function (s) {
      var sec = document.createElement('section'), h = document.createElement('h2'), ul = document.createElement('ul');
      h.textContent = s.titulo;
      s.linhas.forEach(function (l) { var li = document.createElement('li'); li.textContent = l; ul.append(li); });
      sec.append(h, ul); $('secoes').append(sec);
    });
    if (d.devolvido_em) enviado(d.devolvido_em);
  }).catch(function (e) { aviso('Não deu para abrir', e.message); });
  $('form').addEventListener('submit', function (ev) {
    ev.preventDefault(); $('enviar').disabled = true; $('retorno').textContent = 'Enviando…';
    chamar({ acao: 'devolver', chave: chave, nome: $('nome').value, texto: $('texto').value }).then(function () { enviado(Date.now()); })
      .catch(function (e) { $('retorno').textContent = e.message; $('enviar').disabled = false; });
  });
})();
