import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';

export const shellLanguage = StreamLanguage.define(shell);

export const editorTheme = EditorView.theme(
  {
    '&': {
      color: '#fafafa',
      backgroundColor: 'transparent',
      height: '100%',
    },
    '.cm-content': {
      caretColor: '#fafafa',
      padding: '18px 0 96px',
    },
    '.cm-line': {
      padding: '0 22px 0 6px',
      lineHeight: '1.7',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#fafafa',
    },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
      {
        backgroundColor: 'rgba(255, 255, 255, 0.16)',
      },
    '.cm-gutters': {
      backgroundColor: 'transparent',
      color: '#525252',
      border: 'none',
      paddingLeft: '12px',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'transparent',
      color: '#fafafa',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(255, 255, 255, 0.035)',
    },
    '.cm-scroller': {
      fontFamily: '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace',
      lineHeight: '1.7',
    },
    '.cm-foldGutter': {
      width: '10px',
    },
  },
  { dark: true },
);

const highlightStyle = HighlightStyle.define([
  { tag: tags.comment, color: '#737373', fontStyle: 'italic' },
  { tag: [tags.keyword, tags.controlKeyword, tags.operatorKeyword, tags.moduleKeyword], color: '#c4b5fd' },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], color: '#86efac' },
  { tag: [tags.variableName, tags.special(tags.variableName)], color: '#93c5fd' },
  { tag: [tags.definition(tags.variableName), tags.function(tags.variableName)], color: '#fcd34d' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: '#fca5a5' },
  { tag: [tags.operator, tags.punctuation, tags.separator, tags.bracket], color: '#a3a3a3' },
  { tag: [tags.propertyName, tags.attributeName], color: '#e5e5e5' },
  { tag: tags.meta, color: '#8a8a8a' },
  { tag: tags.invalid, color: '#f87171', textDecoration: 'underline' },
]);

export const shellHighlighting = syntaxHighlighting(highlightStyle);
