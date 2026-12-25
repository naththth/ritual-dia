// Protótipo do primeiro acesso: o app de verdade (src/), com um servidor de mentira (servidor.ts) e nenhum dado real.
import './demo.css';
import { recomecar } from './servidor';
import '../src/main';

const faixa = document.getElementById('faixa')!;
faixa.innerHTML = '<span>Protótipo: pessoa nova, sem dados reais</span><button type="button">Recomeçar</button>';
const b = faixa.querySelector('button')!;
let armado = 0;
b.addEventListener('click', () => {
  // Dois toques: o primeiro só pergunta, para um toque sem querer não apagar o teste.
  if (Date.now() - armado < 4000) { b.disabled = true; void recomecar(); return; }
  armado = Date.now();
  b.textContent = 'Apagar e recomeçar?';
  setTimeout(() => { b.textContent = 'Recomeçar'; }, 4000);
});
