/* Student photo: crop to a 3:4 portrait and shrink to at most 15 KB (JPEG),
   whatever size the student uploads. Returns a data: URL. */
window.RDSPhoto = (function () {
  'use strict';
  const MAX_BYTES = 15 * 1024;

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//.test(file.type)) { reject(new Error('Please choose a photo (JPG or PNG).')); return; }
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That photo could not be opened. Please try another one.')); };
      img.src = url;
    });
  }
  const bytesOf = (dataUrl) => Math.ceil((dataUrl.length - dataUrl.indexOf(',') - 1) * 3 / 4);

  async function toSmallJpeg(file) {
    const img = await loadImage(file);
    // Centre-crop to 3:4 (portrait, like a passport photo), biased slightly to the top where the face usually is.
    const ratio = 3 / 4;
    let sw = img.naturalWidth, sh = img.naturalHeight;
    if (sw / sh > ratio) sw = Math.round(sh * ratio); else sh = Math.round(sw / ratio);
    const sx = Math.round((img.naturalWidth - sw) / 2), sy = Math.round((img.naturalHeight - sh) * 0.3);
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    let width = 300, best = null;
    for (let round = 0; round < 6; round++) {
      canvas.width = width; canvas.height = Math.round(width / ratio);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      for (let q = 0.86; q >= 0.4; q -= 0.08) {
        const url = canvas.toDataURL('image/jpeg', q);
        best = url;
        if (bytesOf(url) <= MAX_BYTES) return { dataUrl: url, bytes: bytesOf(url), width: canvas.width, height: canvas.height };
      }
      width = Math.round(width * 0.82);
    }
    return { dataUrl: best, bytes: bytesOf(best), width: canvas.width, height: canvas.height };
  }

  return { toSmallJpeg, MAX_BYTES, bytesOf };
})();
