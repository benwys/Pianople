type Listener = (msg: string | null) => void;

const listeners = new Set<Listener>();
let timer: ReturnType<typeof setTimeout> | undefined;

export function toast(msg: string, ms = 3800): void {
  for (const l of listeners) l(msg);
  clearTimeout(timer);
  timer = setTimeout(() => {
    for (const l of listeners) l(null);
  }, ms);
}

export function onToast(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
