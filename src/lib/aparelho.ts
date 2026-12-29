// Em que aparelho o app está aberto, para as orientações falarem do que a pessoa tem na mão, e gestos que o Safari trata de outro jeito.
export type Aparelho = 'iphone' | 'android' | 'computador';

export function aparelhoDe(ua: string, plataforma = '', toques = 0): Aparelho {
  // O iPad se apresenta como Mac; o toque na tela o denuncia.
  if (/iphone|ipad|ipod/i.test(ua) || (plataforma === 'MacIntel' && toques > 1)) return 'iphone';
  return /android/i.test(ua) ? 'android' : 'computador';
}
export const aparelho = () => aparelhoDe(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);

/** Por que a notificação não liga aqui e o que fazer. No iPhone, ela só existe com o app na Tela de Início. */
export function semNotificacao(a: Aparelho, instalado: boolean): string {
  if (a === 'iphone') return instalado
    ? 'As notificações pedem o iOS 16.4 ou mais novo. Atualize o iPhone em Ajustes, Geral, Atualização de Software.'
    : 'No iPhone, as notificações funcionam com a Rittu na Tela de Início: no Safari, toque em Compartilhar, depois em Adicionar à Tela de Início, e abra o app por lá.';
  return a === 'android' ? 'Abra a Rittu pelo app instalado no Android para ativar as notificações.' : 'Este navegador não aceita notificações. Abra a Rittu no Chrome, no Edge ou no Safari.';
}
export function notificacaoBloqueada(a: Aparelho): string {
  if (a === 'iphone') return 'As notificações estão bloqueadas. Libere em Ajustes do iPhone, Notificações, Rittu.';
  return a === 'android' ? 'As notificações estão bloqueadas. Libere em Configurações do Android, Apps, Rittu, Notificações.'
    : 'As notificações estão bloqueadas. Libere nas permissões do site, no ícone ao lado do endereço.';
}

/** Ao tocar num campo de número, o valor fica selecionado e o que se digita entra no lugar.
 *  O Safari desfaz a seleção quando o dedo (ou o mouse) solta; por isso ela é refeita uma vez, logo depois. */
export function selecionarTudo(e: { currentTarget: HTMLInputElement }) {
  const el = e.currentTarget;
  el.select();
  const refaz = () => setTimeout(() => {
    if (document.activeElement === el && el.selectionStart === el.selectionEnd) el.setSelectionRange(0, el.value.length);
  }, 0);
  el.addEventListener('mouseup', refaz, { once: true });
  el.addEventListener('blur', () => el.removeEventListener('mouseup', refaz), { once: true });
}

/** Data escondida sob um botão: com mouse, o clique só abriria o calendário se acertasse o ícone invisível. No celular, o toque já abre. */
export function abrirCalendario(e: { currentTarget: HTMLInputElement }) {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  try { e.currentTarget.showPicker?.(); } catch { /* navegador sem suporte: vale o clique comum */ }
}
