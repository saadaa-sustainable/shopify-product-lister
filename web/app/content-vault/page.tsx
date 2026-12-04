import ContentVaultReview from '@/components/content-vault/ContentVaultReview'

export const dynamic = 'force-dynamic'

// Content Vault approvals: images the SAADAA Content Vault team approved arrive here for final
// approval before they are placed on the product gallery (see docs/content-vault-integration.md).
export default function ContentVaultPage() {
  return <ContentVaultReview />
}
