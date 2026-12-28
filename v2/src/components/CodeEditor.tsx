import { useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { editorTheme, shellHighlighting, shellLanguage } from '../lib/editorTheme';

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  fontSize: number;
  wordWrap: boolean;
  readOnly?: boolean;
}

export function CodeEditor({
  value,
  onChange,
  fontSize,
  wordWrap,
  readOnly = false,
}: CodeEditorProps) {
  const extensions = useMemo(
    () => [
      shellLanguage,
      editorTheme,
      shellHighlighting,
      EditorState.tabSize.of(2),
      ...(wordWrap ? [EditorView.lineWrapping] : []),
    ],
    [wordWrap],
  );

  return (
    <div className="bm-editor h-full w-full overflow-hidden">
      <CodeMirror
        value={value}
        onChange={onChange}
        extensions={extensions}
        theme="none"
        height="100%"
        readOnly={readOnly}
        style={{ height: '100%', fontSize: `${fontSize}px` }}
        basicSetup={{
          lineNumbers: true,
          foldGutter: false,
          highlightActiveLine: true,
          highlightActiveLineGutter: true,
          autocompletion: false,
          bracketMatching: true,
          closeBrackets: true,
          highlightSelectionMatches: false,
          indentOnInput: true,
          tabSize: 2,
        }}
      />
    </div>
  );
}
