/** Verkleint een afbeelding tot hooguit maxSize pixels breed of hoog, als JPEG-data-URL. */
export function resizeImage(image: Blob, maxSize = 800, quality = 0.8): Promise<string> {
	return new Promise((resolve, reject) => {
		const objectUrl = URL.createObjectURL(image);
		const img = new Image();
		img.onload = () => {
			URL.revokeObjectURL(objectUrl);
			let { width, height } = img;
			if (width > maxSize || height > maxSize) {
				const scale = maxSize / Math.max(width, height);
				width *= scale;
				height *= scale;
			}
			const canvas = document.createElement('canvas');
			// Canvasmaten moeten hele getallen zijn.
			canvas.width = Math.max(1, Math.floor(width));
			canvas.height = Math.max(1, Math.floor(height));
			const ctx = canvas.getContext('2d');
			if (!ctx) {
				reject(new Error('Geen canvas beschikbaar'));
				return;
			}
			// Witte achtergrond, zodat doorzichtige PNG's niet zwart worden in JPEG.
			ctx.fillStyle = '#fff';
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
			resolve(canvas.toDataURL('image/jpeg', quality));
		};
		img.onerror = () => {
			URL.revokeObjectURL(objectUrl);
			reject(new Error('Afbeelding kon niet worden gelezen'));
		};
		img.src = objectUrl;
	});
}
