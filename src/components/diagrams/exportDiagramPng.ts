import { CANVAS_H, CANVAS_W } from './junctionGeometry';

export interface ExportPngOptions {
  filename: string;
  title?: string;
  subtitle?: string;
  scale?: number;
  excludeUnderlay?: boolean;
}

export async function exportSvgToPng(
  svgEl: SVGSVGElement,
  options: ExportPngOptions,
): Promise<void> {
  const { filename, title, subtitle, scale = 2.5, excludeUnderlay = false } = options;

  const cloned = svgEl.cloneNode(true) as SVGSVGElement;
  if (excludeUnderlay) {
    cloned.querySelectorAll('[data-diagram-underlay="true"]').forEach((node) => node.remove());
  }
  cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  cloned.setAttribute('width', String(CANVAS_W));
  cloned.setAttribute('height', String(CANVAS_H));

  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(cloned);
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to load serialized SVG image for PNG export'));
      image.src = svgUrl;
    });

    const headerPx = title ? 56 : 16;
    const footerPx = 42;
    const totalW = Math.round(CANVAS_W * scale);
    const totalH = Math.round((CANVAS_H + headerPx + footerPx) * scale);

    const canvas = document.createElement('canvas');
    canvas.width = totalW;
    canvas.height = totalH;

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    ctx.scale(scale, scale);

    // Crisp white engineering background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H + headerPx + footerPx);

    // Optional Title Header Bar
    if (title) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, CANVAS_W, headerPx);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, headerPx);
      ctx.lineTo(CANVAS_W, headerPx);
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 15px Inter, Noto Sans TC, system-ui, sans-serif';
      ctx.fillText(title, 20, 24);

      if (subtitle) {
        ctx.fillStyle = '#475569';
        ctx.font = '600 11.5px Inter, Noto Sans TC, system-ui, sans-serif';
        ctx.fillText(subtitle, 20, 42);
      }
    }

    // Draw Diagram SVG
    ctx.drawImage(img, 0, headerPx, CANVAS_W, CANVAS_H);

    // Bottom Saturation Legend Strip
    const legY = headerPx + CANVAS_H;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, legY, CANVAS_W, footerPx);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, legY);
    ctx.lineTo(CANVAS_W, legY);
    ctx.stroke();

    const legendItems = [
      { color: '#15803d', label: 'X <= 0.90' },
      { color: '#c26d0b', label: '0.90 < X < 1.0' },
      { color: '#c52828', label: 'X >= 1.0' },
      { color: '#64748b', label: 'Unassigned' },
    ];

    let lx = 20;
    const ly = legY + 25;
    ctx.textAlign = 'left';
    ctx.font = '600 10.5px Inter, Noto Sans TC, system-ui, sans-serif';
    for (const item of legendItems) {
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(lx + 4.5, ly - 3.5, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.fillText(item.label, lx + 12, ly);
      lx += ctx.measureText(item.label).width + 24;
    }

    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'right';
    ctx.font = '500 10.5px Inter, Noto Sans TC, system-ui, sans-serif';
    ctx.fillText('Width ∝ Flow · HK Left-Hand Traffic', CANVAS_W - 20, ly);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), 'image/png'),
    );

    const safeName = filename.toLowerCase().endsWith('.png') ? filename : `${filename}.png`;
    if (pngBlob) {
      const pngUrl = URL.createObjectURL(pngBlob);
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = safeName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
    } else {
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = safeName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export interface ExportDs2PngOptions {
  filename: string;
  width: number;
  height: number;
  title?: string;
  subtitle?: string;
  scale?: number;
}

export async function exportDs2SvgToPng(
  svgEl: SVGSVGElement,
  options: ExportDs2PngOptions,
): Promise<void> {
  const { filename, width, height, title, subtitle, scale = 2.5 } = options;

  const cloned = svgEl.cloneNode(true) as SVGSVGElement;
  cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  cloned.setAttribute('width', String(width));
  cloned.setAttribute('height', String(height));

  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(cloned);
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to load serialized DS2 SVG for PNG export'));
      image.src = svgUrl;
    });

    const headerPx = title ? 52 : 10;
    const totalW = Math.round(width * scale);
    const totalH = Math.round((height + headerPx + 8) * scale);

    const canvas = document.createElement('canvas');
    canvas.width = totalW;
    canvas.height = totalH;

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    ctx.scale(scale, scale);

    // Pure monochrome white engineering sheet
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height + headerPx + 8);

    if (title) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, headerPx);
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(12, headerPx - 1);
      ctx.lineTo(width - 12, headerPx - 1);
      ctx.stroke();

      ctx.fillStyle = '#111827';
      ctx.textAlign = 'left';
      ctx.font = '700 14px Inter, Noto Sans TC, system-ui, sans-serif';
      ctx.fillText(title, 14, 22);

      if (subtitle) {
        ctx.fillStyle = '#334155';
        ctx.font = '600 11px Inter, Noto Sans TC, system-ui, sans-serif';
        ctx.fillText(subtitle, 14, 40);
      }

      ctx.fillStyle = '#111827';
      ctx.textAlign = 'right';
      ctx.font = '700 10.5px Inter, Noto Sans TC, system-ui, sans-serif';
      ctx.fillText('CYCLE TIME DIAGRAM (TPDM DS2 STYLE)', width - 14, 22);
    }

    ctx.drawImage(img, 0, headerPx, width, height);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), 'image/png'),
    );

    const safeName = filename.toLowerCase().endsWith('.png') ? filename : `${filename}.png`;
    if (pngBlob) {
      const pngUrl = URL.createObjectURL(pngBlob);
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = safeName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
    } else {
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = safeName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}
