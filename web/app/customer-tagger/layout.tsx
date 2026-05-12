export default function CustomerTaggerLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b px-6 py-4">
        <h1 className="text-xl font-bold text-gray-800">Customer Tagger</h1>
        <p className="text-sm text-gray-500">Compute and apply property-based tags to customers</p>
      </header>
      {children}
    </div>
  )
}
