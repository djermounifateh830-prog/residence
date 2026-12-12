import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {I18nProvider} from './lib/i18n.tsx';
import {ThemeProvider} from './lib/theme.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </I18nProvider>
);
