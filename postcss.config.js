import globalData from '@csstools/postcss-global-data';
import customMedia from 'postcss-custom-media';
import { fileURLToPath } from 'node:url';
import hoverNeedsAMouse from './scripts/zobel/postcss-hover.mjs';

export default {
  plugins: [
    globalData({ files: [fileURLToPath(new URL('./src/lib/ui/media.css', import.meta.url))] }),
    customMedia(),
    hoverNeedsAMouse(),
  ],
};
