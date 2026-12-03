import { basicSetup, EditorView } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { javascript } from '@codemirror/lang-javascript';

// A shadow root makes CodeMirror adopt constructable stylesheets, which the
// page's `style-src 'self'` policy allows; a <style> element in <head> is blocked.
const host = document.querySelector('[data-code-editor]');
const source = document.querySelector('[data-code-source]');
if (host && source) {
  const root = host.attachShadow({ mode: 'open' });
  const parent = document.createElement('div');
  root.append(parent);
  new EditorView({
    root,
    parent,
    state: EditorState.create({
      doc: source.textContent ?? '',
      extensions: [
        basicSetup,
        javascript(),
        EditorState.readOnly.of(true),
        EditorView.editable.of(false),
        EditorView.theme({
          '&': { fontSize: '0.8rem', backgroundColor: '#f8f5ed', maxHeight: '28rem' },
          '.cm-scroller': { fontFamily: "'Cascadia Mono', 'SFMono-Regular', Consolas, monospace" },
          '.cm-gutters': { backgroundColor: '#f8f5ed', color: '#68675f', border: 'none' },
        }),
      ],
    }),
  });
  source.hidden = true;
}
