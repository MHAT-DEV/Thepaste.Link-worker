import '@fontsource-variable/anuphan';
import '@fontsource-variable/jetbrains-mono';
import './styles/index.css';
import './styles/docs.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { BrowserRouter } from 'react-router';
import App from './App';
import i18n from './i18n';

const rootElement = document.getElementById('root');
if (!rootElement) {
	throw new Error('Root element #root was not found.');
}

createRoot(rootElement).render(
	<StrictMode>
		<I18nextProvider i18n={i18n}>
			<BrowserRouter>
				<App />
			</BrowserRouter>
		</I18nextProvider>
	</StrictMode>,
);
