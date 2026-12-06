// Offline-only ESM resolver for the extensionless sibling TS imports used by Next.
export async function resolve(specifier,context,next){if(["./shopify-change-contract","./shopify-change-theme"].includes(specifier))return next(specifier+".ts",context);return next(specifier,context);}
