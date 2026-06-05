// Client-side image helpers. Browser-only (uses canvas / createImageBitmap).

export async function fileToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve((reader.result as string).split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

export async function convertToWebP(
  file: File,
  maxBytes = 100 * 1024,
): Promise<{ blob: Blob; filename: string }> {
  const webpName = file.name.replace(/\.[^.]+$/, '.webp')
  const toBlob = (canvas: HTMLCanvasElement, q: number) =>
    new Promise<Blob>(res => canvas.toBlob(b => res(b!), 'image/webp', q))

  function drawToCanvas(bitmap: ImageBitmap, maxDim: number): HTMLCanvasElement {
    let { width, height } = bitmap
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height)
      width = Math.round(width * ratio)
      height = Math.round(height * ratio)
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height)
    return canvas
  }

  const bitmap = await createImageBitmap(file)
  // Draw all sizes upfront while bitmap is open
  const canvases: [HTMLCanvasElement, number][] = [
    [drawToCanvas(bitmap, 2000), 0.5],
    [drawToCanvas(bitmap, 1200), 0.4],
    [drawToCanvas(bitmap, 800), 0.3],
  ]
  bitmap.close()

  for (const [canvas, minQ] of canvases) {
    for (let q = 0.85; q >= minQ; q = Math.round((q - 0.05) * 100) / 100) {
      const blob = await toBlob(canvas, q)
      if (blob.size <= maxBytes) return { blob, filename: webpName }
    }
  }

  // Absolute fallback: 800px at lowest quality
  const blob = await toBlob(canvases[2][0], 0.3)
  return { blob, filename: webpName }
}
