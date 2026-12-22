type Child = Node | string | null | undefined;

/** Small element builder: el('button.primary', { onclick }, 'Text'). */
export function el<K extends keyof HTMLElementTagNameMap>(
  spec: K | `${K}.${string}`, props: Record<string, unknown> = {}, ...children: Child[]
): HTMLElementTagNameMap[K] {
  const [tag, ...classes] = spec.split('.');
  const node = document.createElement(tag as K);
  if (classes.length) node.className = classes.join(' ');
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('aria-') || key.startsWith('data-') || key === 'role' || key === 'for') node.setAttribute(key, String(value));
    else (node as unknown as Record<string, unknown>)[key] = value;
  }
  node.append(...children.filter((c): c is Node | string => c != null));
  return node;
}
