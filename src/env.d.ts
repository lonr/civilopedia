declare namespace App {
 interface Locals {cfContext:{waitUntil(promise:Promise<unknown>):void};}
}
declare module 'cloudflare:workers' {
 export const env:{ASSETS:{fetch(input:RequestInfo|URL,init?:RequestInit):Promise<Response>}};
}
