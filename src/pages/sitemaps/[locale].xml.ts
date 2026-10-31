import {getContent} from '../../lib/content';
// Keep legacy URLs usable by sitemap clients: static XML cannot preserve Response redirects.
export {GET} from '../[locale].xml';
export const getStaticPaths=()=>import.meta.env.SITE
 ? getContent().locales.map(locale=>({params:{locale:locale.slug}}))
 : [];
