import './index.css';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import { probe } from './app/probe.ts';
import { loadPrintFonts } from './engine/renderer/hardwareLibrary.ts';

// Labels on the hardware are drawn once into a texture; the typefaces have to be there first.
await loadPrintFonts();
window.__aeroforge = probe;
createRoot(document.getElementById('root')!).render(<App />);
