
import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { initPublicConfig } from './lib/supabase';
import { initReadingTheme } from './lib/readingTheme';

initReadingTheme();

async function bootstrap() {
  await initPublicConfig();
  const { default: App } = await import('./App');

  const rootElement = document.getElementById('root');
  if (!rootElement) {
    throw new Error('Could not find root element to mount to');
  }

  const root = ReactDOM.createRoot(rootElement);
  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

bootstrap();
