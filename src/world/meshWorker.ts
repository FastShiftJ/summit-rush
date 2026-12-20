import { World } from './worldgen';
import { meshChunk } from './mesher';
let world: World | null = null;
self.onmessage = (e: MessageEvent) => {
  const m = e.data;
  if (m.type === 'init') { world = new World(m.seed); (self as any).postMessage({ type: 'ready' }); return; }
  if (m.type === 'chunk' && world) {
    const r = meshChunk(world, m.cx, m.cz, m.n);
    if (!r) { (self as any).postMessage({ type: 'chunk', cx: m.cx, cz: m.cz, empty: true, gen: m.gen }); return; }
    (self as any).postMessage({ type: 'chunk', gen: m.gen, ...r }, [r.pos.buffer, r.nor.buffer, r.col.buffer, r.idx.buffer]);
  }
};
