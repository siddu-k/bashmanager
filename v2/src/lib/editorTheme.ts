import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';

export const shellLanguage = StreamLanguage.define(shell);

export const editorTheme = EditorView.theme(
  {
    '&': {
      color: '#eef1e6',
      backgroundColor: 'transparent',
      height: '100%',
    },
    '.cm-content': {
      caretColor: '#d6f25a',
      padding: '18px 0 96px',
    },
    '.cm-line': {
      padding: '0 22px 0 6px',
      lineHeight: '1.7',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#d6f25a',
    },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
      {
        backgroundColor: 'rgba(214, 242, 90, 0.2)',
      },
    '.cm-gutters': {
      backgroundColor: 'transparent',
      color: '#3f4d46',
      border: 'none',
      paddingLeft: '12px',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'transparent',
      color: '#d6f25a',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(238, 241, 230, 0.028)',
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
  { tag: tags.comment, color: '#5f6e65', fontStyle: 'italic' },
  { tag: [tags.keyword, tags.controlKeyword, tags.operatorKeyword, tags.moduleKeyword], color: '#ffb454' },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], color: '#b8dc72' },
  { tag: [tags.variableName, tags.special(tags.variableName)], color: '#74c7ec' },
  { tag: [tags.definition(tags.variableName), tags.function(tags.variableName)], color: '#d6f25a' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: '#ff9480' },
  { tag: [tags.operator, tags.punctuation, tags.separator, tags.bracket], color: '#93a198' },
  { tag: [tags.propertyName, tags.attributeName], color: '#eef1e6' },
  { tag: tags.meta, color: '#7e8f85' },
  { tag: tags.invalid, color: '#ff7356', textDecoration: 'underline' },
]);

export const shellHighlighting = syntaxHighlighting(highlightStyle);
