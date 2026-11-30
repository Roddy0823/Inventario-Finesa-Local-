/** Normaliza una imagen elegida por el técnico al PNG validado por el servidor. */
export async function prepararImagenFirma(file: File): Promise<string> {
  if (!(["image/png", "image/jpeg"] as string[]).includes(file.type)) {
    throw new Error("Seleccione una imagen PNG o JPG.");
  }
  if (file.size > 8_000_000) throw new Error("La imagen original no puede superar 8 MB.");

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("No se pudo leer la imagen de la firma."));
      image.src = objectUrl;
    });
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height || width > 4096 || height > 4096 || width * height > 4_000_000) {
      throw new Error("La imagen supera 4096 píxeles por lado o 4 millones de píxeles.");
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("El navegador no pudo procesar la imagen.");
    context.drawImage(image, 0, 0);
    const png = canvas.toDataURL("image/png");
    if (png.length > 3_000_000) {
      throw new Error("La firma convertida supera 2 MB. Use una imagen más pequeña.");
    }
    return png;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
