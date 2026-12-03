export async function prepareProductImage(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {
    throw new Error('Selecciona una imagen JPG, PNG o WebP de hasta 12 MB.');
  }
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('No se pudo leer la imagen seleccionada.');
  });
  try {
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.65, 0.45]) {
      const source = canvas.toDataURL('image/webp', quality);
      if (source.startsWith('data:image/webp;base64,') &&
          source.length <= 'data:image/webp;base64,'.length + Math.floor(512 * 1024 / 3) * 4) return source;
    }
    throw new Error('No se pudo generar una imagen WebP de hasta 512 KB.');
  } finally {
    bitmap.close();
  }
}
