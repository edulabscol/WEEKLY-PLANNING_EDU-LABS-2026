// Formato de texto con negrita: se guarda como texto plano con **negrita**.

export type RichPart = { text: string; bold: boolean } | 'br';

/** Texto guardado → partes (texto normal, negrita y saltos de línea). */
export function parseRich(value: string): RichPart[] {
  const parts: RichPart[] = [];
  const push = (text: string, bold: boolean): void => {
    text.split('\n').forEach((line, i) => {
      if (i > 0) parts.push('br');
      if (line) parts.push({ text: line, bold });
    });
  };
  const re = /\*\*([\s\S]+?)\*\*/g;
  let last = 0;
  for (let m = re.exec(value); m; m = re.exec(value)) {
    push(value.slice(last, m.index), false);
    push(m[1] ?? '', true);
    last = m.index + m[0].length;
  }
  push(value.slice(last), false);
  return parts;
}
