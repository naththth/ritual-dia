// Perguntas frequentes, termos e privacidade. Sem este arquivo, Voltar leva ao início e o resto funciona igual.
// Voltar: retoma a tela de onde a pessoa veio. Aberta em janela própria (o aceite da entrada), fecha a janela.
document.querySelector('[data-voltar]').addEventListener('click', (e) => {
  if (!document.referrer.startsWith(location.origin + '/')) return;
  e.preventDefault();
  if (history.length > 1) return history.back();
  window.close();
  setTimeout(() => { location.href = './'; }, 300);
});
// Link para um tema (privacidade.html#lista, por exemplo): abre e mostra.
const abrir = () => {
  const alvo = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
  const tema = alvo && alvo.closest('details');
  if (tema) { tema.open = true; tema.scrollIntoView(); }
};
addEventListener('hashchange', abrir);
abrir();
// Tocar de novo no mesmo atalho, com o endereço já nele, não dispara hashchange.
document.querySelectorAll('.fato').forEach((a) => a.addEventListener('click', () => { if (a.hash === location.hash) abrir(); }));
const tudo = document.querySelector('[data-tudo]');
if (tudo) {
  const temas = [...document.querySelectorAll('details')];
  const rotulo = () => { tudo.textContent = temas.every((t) => t.open) ? 'Fechar tudo' : 'Abrir tudo'; };
  tudo.hidden = false;
  tudo.addEventListener('click', () => { const abre = !temas.every((t) => t.open); temas.forEach((t) => { t.open = abre; }); rotulo(); });
  temas.forEach((t) => t.addEventListener('toggle', rotulo));
}
