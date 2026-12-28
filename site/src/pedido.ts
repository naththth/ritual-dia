// Pedido de convite: grava pela função pedir_convite (supabase/sql/pedidos.sql). A resposta é igual para e-mail novo ou já na lista.
declare const __BANCO__: string, __CHAVE__: string;
export const emailValido = (e: string) => /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]{2,}$/.test(e) && e.length <= 200;
/** Deslizes comuns de digitação no fim do e-mail. */
export function sugestao(e: string): string | undefined {
  const m = /^(.+)@(gmial|gmai|gmal|gnail|gamil|gmail)\.(com|con|cm|co|com\.br)$/i.exec(e.trim());
  return m && m[0].toLowerCase() !== `${m[1]}@gmail.com`.toLowerCase() ? `${m[1]}@gmail.com` : undefined;
}
export async function enviar(d: { email: string; areas: string[]; indicado: string }): Promise<void> {
  let r: Response;
  try { r = await fetch(`${__BANCO__}/rest/v1/rpc/pedir_convite`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: __CHAVE__ }, body: JSON.stringify({ p_email: d.email, p_areas: d.areas, p_indicado: d.indicado || null, p_contato: true }), signal: AbortSignal.timeout(15000) }); }
  catch { throw new Error('Sem conexão agora. O que você preencheu continua aqui: tente de novo.'); }
  if (r.ok) return;
  const b = await r.json().catch(() => null);
  // P0001 é a mensagem escrita por nós no banco; o resto é erro técnico.
  throw new Error(b?.code === 'P0001' ? b.message : 'Não consegui registrar o pedido. Tente de novo em alguns minutos.');
}
export function iniciarPedido() {
  const f = document.querySelector<HTMLFormElement>('#pedido')!, feito = document.querySelector<HTMLElement>('#feito')!, id = <T extends HTMLElement>(x: string) => document.getElementById(x) as T;
  const email = id<HTMLInputElement>('email'), aceite = f.elements.namedItem('contato') as HTMLInputElement, bt = f.querySelector<HTMLButtonElement>('[type=submit]')!;
  const erro = (x: string, t = '', campo?: HTMLElement) => { const e = id(x); e.hidden = !t; e.textContent = t; if (campo) t ? campo.setAttribute('aria-invalid', 'true') : campo.removeAttribute('aria-invalid'); };
  const conferir = () => { const v = email.value.trim(), s = sugestao(v); if (s) { erro('email-e', '', email); const e = id('email-e'); e.hidden = false; const b = document.createElement('button'); b.type = 'button'; b.style.textDecoration = 'underline'; b.textContent = `Era ${s}?`; b.onclick = () => { email.value = s; erro('email-e', '', email); }; e.replaceChildren(b); } else if (v && !emailValido(v)) erro('email-e', 'Confira o e-mail: falta alguma parte.', email); else erro('email-e', '', email); };
  email.addEventListener('blur', conferir); email.addEventListener('input', () => email.hasAttribute('aria-invalid') && erro('email-e', '', email)); aceite.addEventListener('change', () => erro('contato-e', '', aceite));
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault(); erro('geral-e');
    const v = email.value.trim(), okE = emailValido(v);
    erro('email-e', okE ? '' : v ? 'Confira o e-mail: falta alguma parte.' : 'Escreva o seu e-mail Google.', email);
    erro('contato-e', aceite.checked ? '' : 'Marque a autorização para a gente poder escrever para você.', aceite);
    if (!okE) return email.focus(); if (!aceite.checked) return aceite.focus();
    const d = new FormData(f); bt.disabled = true; bt.textContent = 'Enviando…';
    try {
      if (!d.get('site')) await enviar({ email: v, areas: d.getAll('areas') as string[], indicado: String(d.get('indicado') ?? '').trim() });
      id('feito-email').textContent = v; f.hidden = true; feito.hidden = false; feito.focus({ preventScroll: true }); feito.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch (e) { erro('geral-e', (e as Error).message); } finally { bt.disabled = false; bt.textContent = 'Pedir convite'; }
  });
  feito.querySelector('svg')!.innerHTML = Array.from({ length: 7 }, (_, i) => { const a = (-90 + i * 360 / 7) * Math.PI / 180; return `<circle cx="${50 + 36 * Math.cos(a)}" cy="${52 + 36 * Math.sin(a)}" r="${i ? 8 : 12}" fill="${i ? '#3D130D' : '#F2743E'}"/>`; }).join('');
  const chamar = id<HTMLButtonElement>('chamar'); chamar.addEventListener('click', async () => {
    const url = location.href.split('#')[0].split('?')[0], text = 'Pedi meu convite para o Rittu, um app que junta treino, comida, cuidados e tarefas no mesmo dia.';
    try { if (navigator.share) await navigator.share({ title: 'Rittu', text, url }); else { await navigator.clipboard.writeText(`${text} ${url}`); chamar.textContent = 'Link copiado'; } } catch { /* a pessoa fechou */ }
  });
}
