/**
 * Server/build-side asset helpers bound to public/assets/manifest.json.
 * Browser modules import ./assets-core instead and pass a fetched manifest.
 */
import manifestJson from '../../public/assets/manifest.json';
import * as core from './assets-core';
export { CATEGORIES, baseName } from './assets-core';
export type { Asset, Manifest, Category } from './assets-core';
import type { Manifest } from './assets-core';

export const manifest = manifestJson as unknown as Manifest;
export const resolveAsset = (name: string, m: Manifest = manifest) => core.resolveAsset(name, m);
export const assetUrl = (name: string, m: Manifest = manifest) => core.assetUrl(name, m);
export const assetsIn = (category: core.Category, m: Manifest = manifest) => core.assetsIn(category, m);
