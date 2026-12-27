import { createRoot } from 'react-dom/client';
import './styles/app.css';
import './styles/vida.css';
import './styles/jogo.css';
import './styles/web.css';
import './styles/escuro.css';
import './styles/escuro-ajustes.css';
import './ui/Instalar'; // escuta o convite de instalação desde o começo
import { App } from './App';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { paletaDoAparelho } from './domain/paletas';
import { vigiarErros } from './sync/erros';

vigiarErros();
paletaDoAparelho();

createRoot(document.getElementById('root')!).render(<ErrorBoundary><App /></ErrorBoundary>);
