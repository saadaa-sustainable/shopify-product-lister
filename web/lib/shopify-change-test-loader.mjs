// Offline-only ESM resolver for extensionless sibling TS imports used by Next.
export async function resolve(specifier,context,next){if(["./shopify-change-contract","./shopify-change-theme","./shopify-change-rollout","./shopify-change-rollout-reader","./shopify-change-outbox"].includes(specifier))return next(specifier+".ts",context);return next(specifier,context);}
