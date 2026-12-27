import * as monaco from 'monaco-editor/editor/editor.api';
import 'monaco-editor/features/register.all';
import 'monaco-editor/languages/definitions/typescript/register';
import { ModuleKind, ModuleResolutionKind, ScriptTarget, typescriptDefaults } from 'monaco-editor/languages/features/typescript/register';
import sdk from '../engine/firmware/sdk.d.ts?raw';

globalThis.MonacoEnvironment = {
  getWorker: (_, label) =>
    label === 'typescript'
      ? new Worker(new URL('./types.worker.ts', import.meta.url), { type: 'module', name: 'aeroforge-types' })
      : new Worker(new URL('./editor.worker.ts', import.meta.url), { type: 'module', name: 'aeroforge-editor' }),
};

/** TypeScript's own number for `force`; Monaco has no name for it. */
const EVERY_FILE_IS_A_MODULE = 3;

// The same rules as src/engine/firmware/templates/tsconfig.json: a program sees the language and the SDK, no browser.
typescriptDefaults.setCompilerOptions({
  target: ScriptTarget.ESNext,
  lib: ['es2022'],
  module: ModuleKind.ESNext,
  moduleResolution: ModuleResolutionKind.NodeJs,
  moduleDetection: EVERY_FILE_IS_A_MODULE,
  types: [],
  strict: true,
  noUncheckedIndexedAccess: true,
  noImplicitReturns: true,
  noFallthroughCasesInSwitch: true,
  allowNonTsExtensions: true,
  noEmit: true,
});
typescriptDefaults.setDiagnosticsOptions({ onlyVisible: true });
typescriptDefaults.setExtraLibs([{ content: sdk, filePath: 'file:///sdk.d.ts' }]);

monaco.editor.defineTheme('aeroforge', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: '', foreground: 'd3dadd' },
    { token: 'comment', foreground: '8e9ba2' },
    { token: 'keyword', foreground: '8fc1e3' },
    { token: 'string', foreground: 'e0bd84' },
    { token: 'regexp', foreground: 'e0bd84' },
    // Gains and limits are what people change most, so they stand out.
    { token: 'number', foreground: 'd6f04a' },
    { token: 'type.identifier', foreground: '9ad9c4' },
    { token: 'delimiter', foreground: 'b4bfc4' },
  ],
  colors: {
    'editor.background': '#14181a',
    'editor.foreground': '#d3dadd',
    'editorLineNumber.foreground': '#6d7b82',
    'editorLineNumber.activeForeground': '#eaeeef',
    'editor.lineHighlightBackground': '#1a1f22',
    'editor.lineHighlightBorder': '#00000000',
    'editor.selectionBackground': '#4a5a2a',
    'editor.inactiveSelectionBackground': '#343f22',
    'editor.wordHighlightBackground': '#2f373b',
    'editor.wordHighlightStrongBackground': '#3a454a',
    'editor.findMatchBackground': '#7a5a16',
    'editor.findMatchHighlightBackground': '#4d3c18',
    'editorCursor.foreground': '#d6f04a',
    'editorIndentGuide.background1': '#262d31',
    'editorIndentGuide.activeBackground1': '#455056',
    'editorBracketMatch.background': '#2f373b',
    'editorBracketMatch.border': '#6d7b82',
    'editorError.foreground': '#ff6a5e',
    'editorWarning.foreground': '#f5a524',
    'editorInfo.foreground': '#8fc1e3',
    'editorWidget.background': '#1a1f22',
    'editorWidget.border': '#455056',
    'editorHoverWidget.background': '#1a1f22',
    'editorHoverWidget.border': '#455056',
    'editorSuggestWidget.background': '#1a1f22',
    'editorSuggestWidget.border': '#455056',
    'editorSuggestWidget.selectedBackground': '#2f373b',
    'editorSuggestWidget.highlightForeground': '#d6f04a',
    'editorOverviewRuler.border': '#00000000',
    'scrollbar.shadow': '#00000000',
    'scrollbarSlider.background': '#6d7b8255',
    'scrollbarSlider.hoverBackground': '#6d7b82aa',
    'scrollbarSlider.activeBackground': '#8e9ba2cc',
    'list.hoverBackground': '#22282b',
    'list.focusBackground': '#2f373b',
    'input.background': '#0e1112',
    'input.border': '#455056',
    'inputOption.activeBackground': '#455056',
    focusBorder: '#d6f04a',
  },
});

export { monaco };
