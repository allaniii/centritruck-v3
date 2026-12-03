const maxEdge = 1600;
const targetBytes = 500_000;
export const maxOriginalPhotoMegabytes = 20;

export async function compressPhoto(file, image) {
  const edge = Math.max(image.naturalWidth, image.naturalHeight);
  if (edge <= maxEdge && file.size <= targetBytes) return file;

  const scale = Math.min(1, maxEdge / edge);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Photo compression is unavailable. Try another browser.');

  // JPEG has no transparency. White keeps transparent areas readable.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  let smallest;
  for (const quality of [0.86, 0.76, 0.66]) {
    const photo = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!photo) throw new Error('Could not compress this photo. Choose another image.');
    if (!smallest || photo.size < smallest.size) smallest = photo;
    if (photo.size <= targetBytes) break;
  }
  return edge <= maxEdge && file.size <= smallest.size ? file : smallest;
}
