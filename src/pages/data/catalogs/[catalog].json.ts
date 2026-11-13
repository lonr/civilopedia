import type {APIRoute} from 'astro';
import {profiles} from '../../../lib/content';

import {profileCatalog} from '../../../lib/profile-catalog';

export const getStaticPaths=()=>profiles.filter(profile=>profile.directory!=='data').flatMap(profile=>profile.content.locales.map(locale=>({
 params:{catalog:`${profile.ruleset}-${locale.id}`},props:{profile,locale},
})));

export const GET:APIRoute=async({props})=>{
 const {profile,locale:language}=props as ReturnType<typeof getStaticPaths>[number]['props'];
 return Response.json(await profileCatalog(profile,language));
};
