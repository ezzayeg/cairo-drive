import { NodeIO } from '@gltf-transform/core';
const io = new NodeIO();
for (const f of ['sedan','van']) {
  const doc = await io.read(`vendor/traffic/${f}.glb`);
  const root = doc.getRoot();
  console.log('=== '+f);
  for (const m of root.listMeshes()) console.log('  mesh:', m.getName(), 'prims:', m.listPrimitives().length);
  const scene = root.getDefaultScene() || root.listScenes()[0];
  const walk = (n, d=0) => {
    const mesh = n.getMesh();
    console.log('  '.repeat(d+1) + 'node: ' + n.getName() + (mesh? ' -> mesh '+mesh.getName():'') + ' scale:'+n.getScale().join(',') + ' rot:'+n.getRotation().map(v=>+v.toFixed(2)).join(','));
    n.listChildren().forEach(c=>walk(c,d+1));
  };
  scene.listChildren().forEach(c=>walk(c,0));
  const tex = root.listTextures()[0];
  console.log('  tex size', tex.getSize(), 'mime', tex.getMimeType());
}
