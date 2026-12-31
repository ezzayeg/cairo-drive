import { NodeIO } from '@gltf-transform/core';
import sharp from 'sharp';
const io = new NodeIO();
for (const f of ['sedan','van','suv','hatchback-sports','taxi','sedan-sports']) {
  const doc = await io.read(`vendor/traffic/${f}.glb`);
  const root = doc.getRoot();
  const tex = root.listTextures()[0];
  const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const W=info.width,H=info.height,ch=info.channels;
  const mesh = root.listMeshes().find(m=>m.getName()==='body');
  const prim = mesh.listPrimitives()[0];
  const uv = prim.getAttribute('TEXCOORD_0').getArray();
  const counts = new Map();
  for(let i=0;i<uv.length;i+=2){
    const u=uv[i], v=uv[i+1];
    const px=Math.min(W-1,Math.max(0,Math.round(u*W))), py=Math.min(H-1,Math.max(0,Math.round((1-v)*H)));
    const o=(py*W+px)*ch;
    const key=`${data[o]},${data[o+1]},${data[o+2]}`;
    counts.set(key,(counts.get(key)||0)+1);
  }
  const top=[...counts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,4);
  console.log(f, JSON.stringify(top));
}
