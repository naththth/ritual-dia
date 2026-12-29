/** Consentimento para guardar dados de saúde, pedido em destaque antes de começar (LGPD, art. 11). */
export function Aceite({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return <>
    <label className="aceite"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} data-testid="wz-aceite" /><span>Tenho 18 anos ou mais, aceito os <a className="lk" href="termos.html" target="_blank" rel="noopener">termos de uso</a> e autorizo a Rittu a tratar meus dados, inclusive os de saúde, com uso de IA e de serviços fora do Brasil, e a me enviar o relatório mensal, como explica a <a className="lk" href="privacidade.html" target="_blank" rel="noopener">política de privacidade</a>.</span></label>
    <p className="field-hint">O app não substitui acompanhamento de saúde. Você pode retirar a autorização em Ajustes.</p>
  </>;
}
