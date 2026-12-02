import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { EditorView } from '@codemirror/view';

export const draculaHighlightStyle = HighlightStyle.define([
  { tag: t.keyword, color: '#ff79c6', fontWeight: 'bold' },
  { tag: t.function(t.variableName), color: '#50fa7b' },
  { tag: t.typeName, color: '#8be9fd', fontWeight: 'bold' },
  { tag: t.className, color: '#8be9fd' },
  { tag: t.bool, color: '#bd93f9' },
  { tag: t.null, color: '#bd93f9' },
  { tag: t.number, color: '#bd93f9' },
  { tag: t.string, color: '#f1fa8c' },
  { tag: t.escape, color: '#ff79c6' },
  { tag: t.comment, color: '#6272a4', fontStyle: 'italic' },
  { tag: t.propertyName, color: '#f8f8f2' },
  { tag: t.punctuation, color: '#f8f8f2' },
  { tag: t.bracket, color: '#f8f8f2' },
  { tag: t.name, color: '#f8f8f2' },
]);

export const draculaEditorTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: '#1e1f29',
      color: '#f8f8f2',
      height: '100%',
      fontSize: '13px',
    },
    '.cm-content': {
      caretColor: '#f8f8f2',
      fontFamily: 'var(--font-mono, "JetBrains Mono", monospace)',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#f8f8f2',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: '#44475a',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(255, 255, 255, 0.04)',
    },
    '.cm-gutters': {
      backgroundColor: '#1e1f29',
      color: '#6272a4',
      borderRight: '1px solid #363946',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'rgba(255, 255, 255, 0.06)',
      color: '#f8f8f2',
    },
  },
  { dark: true },
);

export const mongoShellHighlightStyle = HighlightStyle.define([
  { tag: t.keyword, color: '#ff79c6', fontWeight: 'bold' },
  { tag: t.function(t.variableName), color: '#50fa7b' },
  { tag: t.typeName, color: '#8be9fd', fontWeight: 'bold' },
  { tag: t.className, color: '#8be9fd' },
  { tag: t.bool, color: '#bd93f9' },
  { tag: t.null, color: '#bd93f9' },
  { tag: t.number, color: '#bd93f9' },
  { tag: t.string, color: '#f1fa8c' },
  { tag: t.escape, color: '#ff79c6' },
  { tag: t.comment, color: '#6272a4', fontStyle: 'italic' },
  { tag: t.propertyName, color: '#f8f8f2' },
  { tag: t.punctuation, color: '#8be9fd' },
  { tag: t.bracket, color: '#8be9fd' },
  { tag: t.name, color: '#f8f8f2' },
]);

export const mongoShellTheme = [draculaEditorTheme, syntaxHighlighting(mongoShellHighlightStyle)];

export const vsDarkTheme = [draculaEditorTheme, syntaxHighlighting(draculaHighlightStyle)];

export const bracketMatchingTheme = EditorView.theme({
  '.cm-matchingBracket': {
    backgroundColor: 'rgba(189, 147, 249, 0.25)',
    outline: '1px solid #bd93f9',
  },
  '.cm-nonmatchingBracket': {
    backgroundColor: 'rgba(255, 85, 85, 0.25)',
    outline: '1px solid #ff5555',
  },
});
