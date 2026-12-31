import { NodeIO } from '@gltf-transform/core';
const io = new NodeIO();
for (const f of ['sedan','van','suv','hatchback-sports','taxi']) {
  const doc = await io.read(`vendor/traffic/${f}.glb`);
  const root = doc.getRoot();
  const meshes = root.listMeshes();
  let tris = 0;
  for (const m of meshes) for (const p of m.listPrimitives()) { const idx = p.getIndices(); tris += (idx ? idx.getCount() : p.getAttribute('POSITION').getCount())/3; }
  console.log(f, 'meshes', meshes.length, 'tris', Math.round(tris), 'mats', root.listMaterials().map(m=>m.getName()+':'+(m.getBaseColorTexture()?'tex':'flat')).join(','), 'textures', root.listTextures().length, 'images', root.listTextures().map(t=>t.getMimeType()).join(','));
  // bbox
  const scene = root.getDefaultScene() || root.listScenes()[0];
}
