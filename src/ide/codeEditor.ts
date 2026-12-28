import { programs, sourceOf, usePrograms } from '../app/programs.ts';
import { useFirmware } from '../app/firmwareStore.ts';
import { t } from '../i18n/index.ts';
import type { Problem } from './ideStore.ts';
import { ide, useIde } from './ideStore.ts';
import { monaco } from './monaco.ts';

type Model = monaco.editor.ITextModel;

const OWNER = 'aeroforge';
const FOLDER = '/programs/';

const uriOf = (name: string): monaco.Uri => monaco.Uri.from({ scheme: 'file', path: FOLDER + name });

/** Files keep their undo history and their scroll position while other files or workspaces are open. */
const views = new Map<string, monaco.editor.ICodeEditorViewState>();

const modelOf = (name: string): Model => {
  const uri = uriOf(name);
  const text = sourceOf(name);
  const model = monaco.editor.getModel(uri);
  if (!model) return monaco.editor.createModel(text, 'typescript', uri);
  // Restored, or deleted and created again under the same name.
  if (model.getValue(monaco.editor.EndOfLinePreference.LF) !== text) model.pushEditOperations(null, [{ range: model.getFullModelRange(), text }], () => null);
  return model;
};

const { MarkerSeverity } = monaco;

/** TypeScript's advice to load the browser's or Node's types does not apply to a flight controller. */
const plain = (message: string): string => message.replace(/ Do you need to (change your target library|install type definitions)\?[^]*$/, () => ` ${t('A program on the flight controller has the SDK and plain JavaScript, nothing else.')}`);

/** The text editor of the IDE. It follows the stores and writes what the user types back into them. */
export class CodeEditor {
  private readonly editor: monaco.editor.IStandaloneCodeEditor;
  private readonly marks: monaco.editor.IEditorDecorationsCollection;
  private readonly off: (() => void)[] = [];
  private name = '';

  constructor(box: HTMLElement) {
    this.editor = monaco.editor.create(box, {
      model: null,
      theme: 'aeroforge',
      ariaLabel: t('Program. Ctrl+M switches whether the Tab key leaves the editor.'),
      automaticLayout: true,
      fontFamily: "'JetBrains Mono', ui-monospace, 'Cascadia Mono', monospace",
      fontSize: 13,
      lineHeight: 20,
      fontLigatures: false,
      tabSize: 2,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      stickyScroll: { enabled: false },
      bracketPairColorization: { enabled: false },
      // Hints and suggestions may reach over the neighbouring panes.
      fixedOverflowWidgets: true,
      padding: { top: 10, bottom: 10 },
      renderLineHighlight: 'line',
      lineNumbersMinChars: 4,
      overviewRulerBorder: false,
      unicodeHighlight: { ambiguousCharacters: false },
    });
    this.marks = this.editor.createDecorationsCollection();
    this.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => void ide.flash());
    this.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => void ide.flash());

    const typing = this.editor.onDidChangeModelContent((e) => {
      const model = this.editor.getModel();
      if (!model || e.isFlush) return;
      programs.edit(this.name, model.getValue(monaco.editor.EndOfLinePreference.LF));
      // The marks of the last attempt point at text that has moved on.
      if (useIde.getState().rejected?.file === this.name) useIde.setState({ rejected: null });
    });
    const markers = monaco.editor.onDidChangeMarkers((changed) => {
      const uri = this.editor.getModel()?.uri.toString();
      if (changed.some((u) => u.toString() === uri)) this.publish();
    });
    this.off.push(
      () => typing.dispose(),
      () => markers.dispose(),
      usePrograms.subscribe((s, before) => {
        if (s.open !== this.name) this.show(s.open);
        // Restored to its original by a button.
        else if (s.edits !== before.edits && sourceOf(this.name) !== this.text()) modelOf(this.name);
        for (const gone of Object.keys(before.edits)) if (sourceOf(gone) === '' && !(gone in s.edits)) this.forget(gone);
      }),
      useIde.subscribe((s, before) => {
        if (s.rejected !== before.rejected || s.crash !== before.crash) this.mark();
        if (s.target && s.target !== before.target) this.go(s.target);
      }),
    );
    this.show(usePrograms.getState().open);
    const { target } = useIde.getState();
    if (target) this.go(target);
  }

  private text(): string {
    return this.editor.getModel()?.getValue(monaco.editor.EndOfLinePreference.LF) ?? '';
  }

  private keepView(): void {
    const view = this.name && this.editor.saveViewState();
    if (view) views.set(this.name, view);
  }

  private show(name: string): void {
    this.keepView();
    this.name = name;
    this.editor.setModel(modelOf(name));
    const view = views.get(name);
    if (view) this.editor.restoreViewState(view);
    this.mark();
    this.publish();
  }

  private forget(name: string): void {
    views.delete(name);
    monaco.editor.getModel(uriOf(name))?.dispose();
  }

  private go(target: { file: string; line: number; column: number }): void {
    if (target.file !== this.name) return;
    this.editor.setPosition({ lineNumber: target.line, column: target.column });
    this.editor.revealLineInCenter(target.line);
    this.editor.focus();
  }

  /** Underlines what the compiler and the flight controller complained about. */
  private mark(): void {
    const model = this.editor.getModel();
    if (!model) return;
    const { rejected, crash } = useIde.getState();
    const errors = rejected?.file === this.name ? rejected.errors : [];
    monaco.editor.setModelMarkers(model, OWNER, errors.map((e) => ({
      severity: MarkerSeverity.Error, message: e.message, source: 'compiler',
      startLineNumber: e.line, startColumn: e.column, endLineNumber: e.line, endColumn: e.column + e.length,
    })));
    // After an edit the line may be another one, so the mark goes with the flashed text.
    const live = crash?.file === this.name && useFirmware.getState().source === this.text();
    this.marks.set(live && crash.line <= model.getLineCount() ? [{
      range: new monaco.Range(crash.line, 1, crash.line, model.getLineMaxColumn(crash.line)),
      options: {
        isWholeLine: true, className: 'crash-line', linesDecorationsClassName: 'crash-edge',
        after: { content: `   ${crash.message.slice(0, 160)}`, inlineClassName: 'crash-note', cursorStops: monaco.editor.InjectedTextCursorStops.None },
        overviewRuler: { color: '#ff6a5e', position: monaco.editor.OverviewRulerLane.Full },
        stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
      },
    }] : []);
  }

  /** Copies the editor's list of problems to the store. */
  private publish(): void {
    const model = this.editor.getModel();
    if (!model) return;
    const all = monaco.editor.getModelMarkers({ resource: model.uri });
    const typed = new Set(all.filter((m) => m.owner !== OWNER && m.severity === MarkerSeverity.Error).map((m) => m.startLineNumber));
    const problems: Problem[] = all
      .filter((m) => m.severity >= MarkerSeverity.Warning)
      // Both compilers see the same syntax error; one line about it is enough.
      .filter((m) => m.owner !== OWNER || !typed.has(m.startLineNumber))
      .map((m) => ({
        severity: m.severity === MarkerSeverity.Error ? 'error' as const : 'warning' as const,
        message: plain(m.message), line: m.startLineNumber, column: m.startColumn, source: m.owner === OWNER ? 'compiler' as const : 'types' as const,
      }))
      .sort((a, b) => a.line - b.line || a.column - b.column);
    useIde.setState({ problems });
  }

  dispose(): void {
    this.keepView();
    for (const f of this.off.splice(0)) f();
    this.marks.clear();
    this.editor.dispose();
  }
}
