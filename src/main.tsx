import { createRoot } from 'react-dom/client';
import './styles/app.css';
import './styles/vida.css';
import { App } from './App';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { paletaDoAparelho } from './domain/paletas';
import { vigiarErros } from './sync/erros';

vigiarErros();
paletaDoAparelho();

createRoot(document.getElementById('root')!).render(<ErrorBoundary><App /></ErrorBoundary>);
