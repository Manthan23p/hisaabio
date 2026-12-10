import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/plus-jakarta-sans';
import './styles/index.css';
import './hooks/usePWA'; // capture the install prompt as early as possible
import App from './App';
import { DataProvider } from './hooks/useData';
import { ThemeProvider } from './hooks/useTheme';
import { FeedbackProvider } from './components/feedback';
import { isNativeApp, setupNativeBackButton } from './lib/platform';
import { LaunchIntro } from './components/LaunchIntro';

void setupNativeBackButton();

// The launch animation is for the Android app only (`?intro` previews it in dev).
const showIntro = isNativeApp() || (import.meta.env.DEV && new URLSearchParams(location.search).has('intro'));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {showIntro && <LaunchIntro />}
    <ThemeProvider>
      <FeedbackProvider>
        <DataProvider>
          <App />
        </DataProvider>
      </FeedbackProvider>
    </ThemeProvider>
  </StrictMode>,
);
