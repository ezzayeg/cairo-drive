import { NodeIO } from '@gltf-transform/core';
import fs from 'fs';
const io = new NodeIO();
const doc = await io.read('vendor/traffic/sedan.glb');
const tex = doc.getRoot().listTextures()[0];
fs.writeFileSync('/tmp/colormap.png', Buffer.from(tex.getImage()));
console.log('wrote', tex.getSize());
