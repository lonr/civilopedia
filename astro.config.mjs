// @ts-check
import {defineConfig} from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
export default defineConfig({
 output:'server',
 adapter:cloudflare({imageService: 'passthrough',}),
 session: false,
 trailingSlash:'always',
 site:process.env.SITE_URL || undefined,
});
