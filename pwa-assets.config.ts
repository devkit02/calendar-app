// Icons are generated from public/icon.svg by `npm run icons`; the result lives in public/.
import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

export default defineConfig({
  preset: {
    ...minimal2023Preset,
    apple: { sizes: [180], padding: 0, resizeOptions: { background: '#2563eb' } },
    maskable: { sizes: [512], padding: 0, resizeOptions: { background: '#2563eb' } },
  },
  images: ['public/icon.svg'],
});
