'use client';

export interface CompressedUpload {
  blob: Blob;
  filename: string;
  mimeType: 'image/png' | 'image/jpeg';
  originalBytes: number;
  compressedBytes: number;
}

const MAX_BYTES = 5 * 1024 * 1024;
const TARGET_MAX_BYTES = 1.6 * 1024 * 1024;
const MAX_DIMENSION = 1800;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode image file. Make sure it is a valid PNG or JPG.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/jpeg',
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Failed to compress image in browser canvas.'));
        else resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

/**
 * Compresses/resizes a PNG or JPG in the browser before upload so all uploads
 * stay fast, crisp on A4 (~1800px max edge), and strictly <= 5 MB.
 */
export async function compressImageForUpload(file: File): Promise<CompressedUpload> {
  const nameLower = file.name.toLowerCase();
  const isPng = file.type === 'image/png' || nameLower.endsWith('.png');
  const isJpg =
    file.type === 'image/jpeg' || nameLower.endsWith('.jpg') || nameLower.endsWith('.jpeg');

  if (!isPng && !isJpg) {
    throw new Error('Only PNG and JPG/JPEG images are supported.');
  }

  const img = await loadImage(file);
  const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height, 1));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  // Keep small crisp PNGs as-is when dimensions don't need scaling
  if (isPng && scale === 1 && file.size <= TARGET_MAX_BYTES) {
    return {
      blob: file,
      filename: file.name,
      mimeType: 'image/png',
      originalBytes: file.size,
      compressedBytes: file.size,
    };
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }

  if (!isPng) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);

  if (isPng) {
    const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
    if (pngBlob.size <= TARGET_MAX_BYTES) {
      return {
        blob: pngBlob,
        filename: file.name.replace(/\.[^.]+$/, '') + '.png',
        mimeType: 'image/png',
        originalBytes: file.size,
        compressedBytes: pngBlob.size,
      };
    }
    // Large PNG screenshot -> encode cleanly as high-quality JPEG
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }

  let quality = 0.88;
  let jpegBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
  while (jpegBlob.size > TARGET_MAX_BYTES && quality > 0.45) {
    quality -= 0.1;
    jpegBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
  }

  if (jpegBlob.size > MAX_BYTES) {
    throw new Error('Compressed image still exceeds 5 MB. Please upload a smaller image.');
  }

  return {
    blob: jpegBlob,
    filename: file.name.replace(/\.[^.]+$/, '') + '.jpg',
    mimeType: 'image/jpeg',
    originalBytes: file.size,
    compressedBytes: jpegBlob.size,
  };
}
