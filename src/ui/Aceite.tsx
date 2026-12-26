/** Consentimento para guardar dados de saúde, pedido em destaque antes de começar (LGPD, art. 11). */
export function Aceite({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return <>
    <label className="aceite"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} data-testid="wz-aceite" /><span>Tenho 18 anos ou mais, aceito os <a className="lk" href="termos.html" target="_blank" rel="noopener">termos de uso</a> e autorizo o Ritual a tratar o que eu registrar, inclusive dados de saúde, e a enviar o necessário aos serviços descritos na <a className="lk" href="privacidade.html" target="_blank" rel="noopener">política de privacidade</a>, alguns deles fora do Brasil.</span></label>
    <p className="field-hint">O app não substitui acompanhamento de saúde. Dá para desligar a IA ou apagar tudo quando quiser, em Ajustes.</p>
  </>;
}
