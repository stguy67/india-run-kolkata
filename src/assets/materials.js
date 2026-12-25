import * as THREE from 'three';
import * as TX from './textures.js';
import { memo } from './cache.js';

// Every material is created once and shared. Nothing per-block allocates materials.

const std = (opts) => new THREE.MeshStandardMaterial(opts);

// ----- architecture -----
export const facadeMat = (variant, color) =>
  memo(`facade:${variant}:${color}`, () =>
    std({ map: memo(`tex:facade:${variant}`, () => TX.facadeTexture(variant)), color, roughness: 0.9 }));

export const roofMat = (color) => memo(`roof:${color}`, () => std({ color, roughness: 0.95 }));
export const tankMat = (color) => memo(`tank:${color}`, () => std({ color, roughness: 0.6 }));
export const concreteMat = () => memo('mat:concrete', () => std({ color: '#a39d92', roughness: 0.95 }));
export const stoneMat = () => paintMat('#efe7d4');

export const glassMat = (color = '#222b33') =>
  memo(`glass:${color}`, () => std({ color, roughness: 0.12, metalness: 0.25 }));

export const shutterMat = (color) =>
  memo(`shutter:${color}`, () => std({ color, roughness: 0.6, metalness: 0.3 }));

// ----- road & footpath -----
export const roadMat = () =>
  memo('mat:road', () => {
    const map = memo('tex:road', () => TX.asphaltTexture());
    map.repeat.set(1, 4); // 4 x 12 m tiles per 48 m block
    return std({ map, roughness: 0.94, metalness: 0 });
  });

export const sidewalkMat = () =>
  memo('mat:sidewalk', () => std({ map: memo('tex:sidewalk', () => TX.sidewalkTexture()), color: '#d6cbb5', roughness: 0.9 }));

export const kerbMat = () => memo('mat:kerb', () => std({ color: '#b9b09e', roughness: 0.9 }));
export const puddleMat = () =>
  memo('mat:puddle', () => std({ color: '#2a2622', roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.8 }));

export const paintMat = (color) => memo(`paint:${color}`, () => std({ color, roughness: 0.5, metalness: 0.08 }));
export const awningMat = (a, b) =>
  memo(`awn:${a}:${b}`, () => std({ map: memo(`tex:awn:${a}:${b}`, () => TX.stripeTexture(a, b)), roughness: 0.8 }));

export const signMat = (sig) =>
  memo(`sign:${sig.bn}`, () => std({ map: memo(`tex:sign:${sig.bn}`, () => TX.signTexture(sig)), roughness: 0.6 }));

// ----- props & people -----
export const darkMat = () => memo('mat:dark', () => std({ color: '#1d1f22', roughness: 0.7 }));
export const wheelMat = () => memo('mat:wheel', () => std({ color: '#131313', roughness: 0.9 }));
export const skinMat = () => memo('mat:skin', () => std({ color: '#b57a4e', roughness: 0.7 }));
export const steelMat = () => memo('mat:steel', () => std({ color: '#8d9399', metalness: 0.7, roughness: 0.4 }));
export const woodMat = () => memo('mat:wood', () => std({ color: '#7a5233', roughness: 0.85 }));
export const barkMat = () => memo('mat:bark', () => std({ color: '#5b4632', roughness: 0.95 }));
export const leafMat = (color) => memo(`leaf:${color}`, () => std({ color, roughness: 0.85 }));
export const fruitMat = (color) => memo(`fruit:${color}`, () => std({ color, roughness: 0.6 }));
export const lampMat = () =>
  memo('mat:lamp', () => std({ color: '#fff2d0', emissive: '#ffc978', emissiveIntensity: 2.4, roughness: 0.3 }));

export const lineMat = () => memo('mat:line', () => new THREE.LineBasicMaterial({ color: '#1a1a1a' }));
export const festoonMat = () =>
  memo('mat:festoon', () => new THREE.PointsMaterial({ color: '#ffc46b', size: 0.22, sizeAttenuation: true }));
