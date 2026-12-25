import { createRoot } from 'react-dom/client';
import './styles/app.css';
import { App } from './App';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { vigiarErros } from './sync/erros';

vigiarErros();

createRoot(document.getElementById('root')!).render(<ErrorBoundary><App /></ErrorBoundary>);
