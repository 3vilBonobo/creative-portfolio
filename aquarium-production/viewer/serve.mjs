import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const viewer = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(viewer, '../..');
const three = path.resolve(process.argv[2] || path.join(root, 'node_modules/three'));
const port = Number(process.argv[3] || 4178);
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const lock = await readJson(path.join(root, 'package-lock.json'));
const installed = await readJson(path.join(three, 'package.json'));
if (installed.name !== 'three' || installed.version !== lock.packages['node_modules/three'].version) {
  throw new Error('Supply the Three.js directory matching the portfolio npm lockfile.');
}

const routes = new Map([
  ['/', [path.join(viewer, 'index.html'), 'text/html; charset=utf-8']],
  ['/viewer.js', [path.join(viewer, 'viewer.js'), 'text/javascript']],
  ['/viewer.css', [path.join(viewer, 'viewer.css'), 'text/css']],
  ['/asset.glb', [path.join(viewer, '../runtime/representative.glb'), 'model/gltf-binary']],
  ['/environment.glb', [path.join(viewer, '../runtime/environment.glb'), 'model/gltf-binary']],
  ['/reference-camera.json', [path.join(viewer, '../runtime/reference-camera.json'), 'application/json']],
]);
for (const name of [
  'build/three.module.js', 'build/three.core.js',
  'examples/jsm/loaders/GLTFLoader.js', 'examples/jsm/controls/OrbitControls.js',
  'examples/jsm/utils/BufferGeometryUtils.js', 'examples/jsm/utils/SkeletonUtils.js',
]) {
  routes.set('/three/' + name, [path.join(three, name), 'text/javascript']);
}
createServer(async (req, res) => {
  const route = routes.get(new URL(req.url, 'http://localhost').pathname);
  if (!route || (req.method !== 'GET' && req.method !== 'HEAD')) {
    res.writeHead(404).end();
    return;
  }
  try {
    const {size} = await stat(route[0]);
    res.writeHead(200, {
      'Content-Type': route[1], 'Content-Length': size,
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') res.end();
    else createReadStream(route[0]).on('error', () => res.destroy()).pipe(res);
  } catch {
    res.writeHead(404).end('File unavailable');
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`Three.js ${installed.version} · http://127.0.0.1:${port}/`);
});
