// O e-mail do Rittu, com a identidade do app. Puro, sem dependência: a função ritual-admin envia e o admin mostra a prévia com este mesmo arquivo.
// O texto vem do banco, aprovado por ela, e não muda aqui: esta parte só veste. Programa de e-mail pede tabela, estilo na própria marca e imagem pronta.
// As capas ficam em public/email e nascem de scripts/capas-email.mjs.

const APP = 'https://app.rittuapp.com.br', SITE = 'https://rittuapp.com.br';
const VINHO = '#3D130D', LARANJA = '#F2743E', CREME = '#F5EFEA', TINTA = '#6A5444';
const TITULO = "'Unbounded','Trebuchet MS',Verdana,sans-serif", TEXTO = "'Figtree','Segoe UI',Helvetica,Arial,sans-serif";

interface Veste { capa: 'entrada' | 'semana' | 'planos' | 'conta'; altura: number; botao?: [string, string] }
const ABRIR: [string, string] = ['Abrir o Rittu', `${APP}/`], PLANOS: [string, string] = ['Ver os planos', `${APP}/#/planos`];
const VESTE: Record<string, Veste> = {
  convite: { capa: 'entrada', altura: 320, botao: ['Entrar no Rittu', `${APP}/`] },
  boas_vindas: { capa: 'entrada', altura: 320, botao: ABRIR },
  meio_teste: { capa: 'semana', altura: 320, botao: ['Abrir Sua semana', `${APP}/#/semana`] },
  fim_teste: { capa: 'planos', altura: 200, botao: PLANOS },
  teste_acabou: { capa: 'planos', altura: 200, botao: PLANOS },
  pagamento_recusado: { capa: 'conta', altura: 160, botao: ['Atualizar o cartão', `${APP}/#/planos`] },
  cancelamento: { capa: 'conta', altura: 160, botao: ABRIR },
  pos_saida: { capa: 'conta', altura: 160, botao: ABRIR },
  novidade: { capa: 'conta', altura: 160, botao: ABRIR }
};
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Escapa primeiro e só então liga os endereços do próprio Rittu: nome de pessoa nunca vira marca nem link. */
const linha = (s: string) => esc(s).replace(/https:\/\/(?:app\.)?rittuapp\.com\.br(?:\/[\w#/-]*)?/g, (u) => `<a href="${u}" style="color:#974325;font-weight:600">${u.replace('https://', '')}</a>`).replace(/e-mail/g, '<span style="white-space:nowrap">e-mail</span>').replace(/\n/g, '<br>');
/** Os parágrafos, sem a assinatura que fecha o texto ("Nathalie" e "Rittu"): ela é desenhada. */
function partes(corpo: string): string[] {
  const p = corpo.replace(/\r/g, '').trim().split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
  if (/^Nathalie( Ribeiro)?\n.*Rittu$/.test(p[p.length - 1] ?? '')) p.pop();
  return p;
}

export function carta(tipo: string | undefined, assunto: string, corpo: string): { html: string; texto: string } {
  const v = VESTE[tipo ?? ''] ?? VESTE.novidade, p = partes(corpo), saudacao = /^Olá/.test(p[0] ?? '') ? p.shift()! : '';
  const quem = tipo === 'convite' ? 'Você recebeu este e-mail porque há um convite do Rittu para este endereço.' : 'Você recebeu este e-mail porque tem uma conta no Rittu.';
  const texto = [saudacao, ...p, ...(v.botao ? [`${v.botao[0]}: ${v.botao[1]}`] : []), 'Nathalie Ribeiro\nCEO do Rittu'].filter(Boolean).join('\n\n');
  const par = (x: string) => `<p style="margin:0 0 18px;font-family:${TEXTO};font-size:17px;line-height:1.6;color:${VINHO}">${linha(x)}</p>`;
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(assunto)}</title>
<style>@font-face{font-family:'Unbounded';font-weight:500;src:url(${APP}/fontes/titulos.woff2) format('woff2')}@font-face{font-family:'Figtree';font-weight:300 900;src:url(${APP}/fontes/texto.woff2) format('woff2')}
@media (max-width:480px){.miolo{padding:28px 22px 8px!important}.ass{padding:8px 22px 30px!important}.tit{font-size:23px!important}.bt a{display:block!important}}</style></head>
<body style="margin:0;padding:0;background:${CREME}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc((p[0] ?? '').replace(/\s+/g, ' ').slice(0, 140))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${CREME}"><tr><td align="center" style="padding:24px 12px 32px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="width:100%;max-width:600px;background:#FFFFFF;border-radius:26px;overflow:hidden">
<tr><td bgcolor="${VINHO}" style="background:${VINHO};border-radius:26px 26px 0 0;font-size:0;line-height:0"><a href="${APP}/" style="text-decoration:none"><img src="${APP}/email/${v.capa}.jpg" width="600" height="${v.altura}" alt="Rittu" style="display:block;width:100%;height:auto;border:0;border-radius:26px 26px 0 0;font-family:${TITULO};font-size:30px;line-height:80px;color:${CREME};text-align:center"></a></td></tr>
<tr><td class="miolo" style="padding:38px 44px 10px">
<h1 class="tit" style="margin:0 0 22px;font-family:${TITULO};font-weight:500;font-size:27px;line-height:1.25;letter-spacing:-.02em;color:${VINHO}">${esc(assunto)}</h1>
${saudacao ? par(saudacao) : ''}
${p.map(par).join('\n')}
${v.botao ? `<table role="presentation" class="bt" cellpadding="0" cellspacing="0" border="0" style="margin:10px 0 26px"><tr><td bgcolor="${LARANJA}" style="background:${LARANJA};border-radius:999px"><a href="${v.botao[1]}" style="display:inline-block;padding:15px 30px;font-family:${TEXTO};font-size:17px;font-weight:700;line-height:1.2;color:${VINHO};text-decoration:none;border-radius:999px;text-align:center">${esc(v.botao[0])}</a></td></tr></table>` : ''}
</td></tr>
<tr><td class="ass" style="padding:8px 44px 38px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #E8DDD5"><tr>
<td width="68" style="padding-top:24px"><img src="${APP}/email/simbolo.png" width="52" height="52" alt="" style="display:block;border:0"></td>
<td style="padding-top:24px"><div style="font-family:${TITULO};font-weight:500;font-size:17px;line-height:1.3;color:${VINHO}">Nathalie Ribeiro</div><div style="font-family:${TEXTO};font-size:15px;line-height:1.5;color:${TINTA}">CEO do Rittu</div></td>
</tr></table></td></tr></table>
<p style="margin:22px 0 0;font-family:${TEXTO};font-size:15px;font-weight:600;line-height:1.5;color:${VINHO}">Seu dia inteiro num app só.</p>
<p style="margin:6px 0 0;font-family:${TEXTO};font-size:14px;line-height:1.6;color:${TINTA}"><a href="${SITE}" style="color:${TINTA}">rittuapp.com.br</a> &nbsp; <a href="https://www.instagram.com/rittu.app" style="color:${TINTA}">@rittu.app</a></p>
<p style="margin:10px 0 0;max-width:460px;font-family:${TEXTO};font-size:13px;line-height:1.5;color:${TINTA}">${quem}</p>
</td></tr></table></body></html>`;
  return { html, texto };
}
