import { NodeIO } from '@gltf-transform/core';
import sharp from 'sharp';
import fs from 'fs';

const SRC = { sedan:'sedan', sports:'sedan-sports', hatch:'hatchback-sports', suv:'suv', van:'van', taxi:'taxi' };
const PLAN = [
  ['sedan',   [0.93,0.94,0.96]],   // white
  ['sedan',   [0.07,0.08,0.09]],   // black
  ['sedan',   [0.62,0.65,0.70]],   // silver
  ['sports',  [0.72,0.06,0.09]],   // red
  ['hatch',   [0.08,0.22,0.55]],   // blue
  ['suv',     [0.55,0.58,0.63]],   // silver suv
  ['suv',     [0.10,0.11,0.13]],   // dark suv
  ['van',     [0.90,0.91,0.93]],   // white van
  ['taxi',    [0.86,0.68,0.10]],   // taxi yellow
];
const BODY = [78,184,130];   // Kenney default green body swatch
const io = new NodeIO();

let idx = 0;
for (const [model, rgb] of PLAN) {
  const doc = await io.read(`vendor/traffic/${SRC[model]}.glb`);
  const root = doc.getRoot();
  const tex = root.listTextures()[0];
  const img = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const d = img.data;
  let hits = 0;
  for (let i=0;i<d.length;i+=img.info.channels){
    // match the body swatch (allow the shading variants Kenney bakes in)
    const r=d[i],g=d[i+1],b=d[i+2];
    if (Math.abs(r-BODY[0])<26 && Math.abs(g-BODY[1])<26 && Math.abs(b-BODY[2])<26){
      const lum = (g/184);            // keep the baked shading, swap the hue
      d[i]   = Math.min(255, Math.round(rgb[0]*255*lum));
      d[i+1] = Math.min(255, Math.round(rgb[1]*255*lum));
      d[i+2] = Math.min(255, Math.round(rgb[2]*255*lum));
      hits++;
    }
  }
  const out = await sharp(d, {raw:{width:img.info.width,height:img.info.height,channels:img.info.channels}}).png().toBuffer();
  tex.setImage(new Uint8Array(out)).setMimeType('image/png');
  const name = `t${idx}_${model}.glb`;
  fs.mkdirSync('vendor/traffic/baked', {recursive:true});
  await io.write(`vendor/traffic/baked/${name}`, doc);
  console.log(name, 'pixels swapped', hits, 'colour', rgb.map(v=>Math.round(v*255)).join(','));
  idx++;
}
