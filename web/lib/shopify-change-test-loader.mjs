// Offline Node test resolver for extensionless sibling TS imports.
export async function resolve(specifier,context,next){if(specifier==="./shopify-change-contract")return next(specifier+".ts",context);return next(specifier,context);}
