import { useEffect, useRef, type CSSProperties } from 'react';
import { parseRich } from '../lib/rich.ts';
import { C } from './ui.tsx';

// Texto con negrita. Se guarda como texto plano con **negrita** (sin HTML), así el dato
// sigue siendo legible, seguro y compatible con las descripciones existentes.

/** Pinta el texto en el editor creando nodos (nunca HTML a partir del texto). */
function renderInto(el: HTMLElement, value: string): void {
  const nodes = parseRich(value).map((part) => {
    if (part === 'br') return document.createElement('br');
    if (!part.bold) return document.createTextNode(part.text);
    const strong = document.createElement('strong');
    strong.textContent = part.text;
    return strong;
  });
  el.replaceChildren(...nodes);
}

/** Contenido editable → texto guardado con **negrita**. */
export function richFromDom(root: Node): string {
  let out = '';
  const walk = (node: Node, bold: boolean): void => {
    node.childNodes.forEach((child, i) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = (child.textContent ?? '').replace(/ /g, ' ');
        out += text;
        return;
      }
      if (!(child instanceof HTMLElement)) return;
      const tag = child.tagName;
      if (tag === 'BR') {
        out += '\n';
        return;
      }
      const block = tag === 'DIV' || tag === 'P';
      if (block && i > 0 && !out.endsWith('\n')) out += '\n';
      const isBold = !bold && (tag === 'B' || tag === 'STRONG' || Number(child.style.fontWeight) >= 600 || child.style.fontWeight === 'bold');
      if (isBold) {
        const start = out.length;
        walk(child, true);
        const inner = out.slice(start);
        out = out.slice(0, start);
        // Los espacios de los extremos quedan fuera de la marca para que "**texto**" se reconozca.
        const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
        if (m && m[2]) out += `${m[1]}**${m[2]}**${m[3]}`;
        else out += inner;
      } else {
        walk(child, bold);
      }
    });
  };
  walk(root, false);
  return out.replace(/\n$/, '');
}

interface Props {
  id?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  maxLength: number;
  minHeight?: number;
  style?: CSSProperties;
}

/** Cuadro de texto con negrita: botón B o Ctrl/⌘ + B. Pegar siempre inserta texto sin formato. */
export function RichText({ id, label, value, onChange, onBlur, placeholder, maxLength, minHeight = 96, style }: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const last = useRef<string | null>(null);

  // Solo se reescribe el contenido cuando el valor cambia desde fuera (no mientras se escribe).
  useEffect(() => {
    const el = ref.current;
    if (!el || value === last.current) return;
    renderInto(el, value);
    last.current = value;
  }, [value]);

  const emit = (): void => {
    const el = ref.current;
    if (!el) return;
    const next = richFromDom(el);
    last.current = next;
    onChange(next);
  };

  const bold = (): void => {
    ref.current?.focus();
    document.execCommand('bold');
    emit();
  };

  const over = value.length > maxLength;
  return (
    <div style={{ border: `1px solid ${over ? C.pinkDark : C.line}`, borderRadius: 10, background: '#fff', ...style }}>
      <div role="toolbar" aria-label="Barra de formato" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 6px', borderBottom: `1px solid ${C.line2}` }}>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={bold}
          aria-label="Negrita (Ctrl + B)"
          title="Negrita (Ctrl + B)"
          style={{ width: 28, height: 26, border: 0, borderRadius: 6, background: C.soft, fontWeight: 900, cursor: 'pointer', color: C.ink, fontFamily: 'Georgia, serif' }}
        >
          B
        </button>
        <span style={{ fontSize: 11, color: C.muted2 }}>Selecciona texto y pulsa B o Ctrl + B</span>
        <span style={{ flex: 1 }} />
        {value.length > maxLength * 0.9 && (
          <span style={{ fontSize: 11, fontWeight: 700, color: over ? C.pinkDark : C.muted }}>
            {value.length}/{maxLength}
          </span>
        )}
      </div>
      <div
        ref={ref}
        id={id}
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        aria-invalid={over}
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        className="rich-text"
        onInput={emit}
        onBlur={() => onBlur?.()}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'B')) {
            e.preventDefault();
            bold();
          }
        }}
        onPaste={(e) => {
          e.preventDefault();
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
        }}
        style={{ minHeight, padding: 10, lineHeight: 1.5, fontSize: 13, color: C.ink, outline: 'none', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
      />
      {over && (
        <div role="alert" style={{ color: C.pinkDark, fontSize: 12, fontWeight: 700, padding: '0 10px 8px' }}>
          Supera el máximo de {maxLength} caracteres; no se guardará hasta acortarlo.
        </div>
      )}
    </div>
  );
}
