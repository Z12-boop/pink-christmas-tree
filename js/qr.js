/**
 * Generates a print-quality QR card for the current deployment URL and offers
 * it as a PNG download. The QR itself is drawn from the vendored qrcode-generator.
 */

function roundedRect(ctx, x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSpacedText(ctx, text, x, y, spacing) {
  const chars = [...text];
  const total = chars.reduce((sum, char) => sum + ctx.measureText(char).width, 0) + spacing * (chars.length - 1);
  let cursor = x - total / 2;
  for (const char of chars) {
    const width = ctx.measureText(char).width;
    ctx.fillText(char, cursor + width / 2, y);
    cursor += width + spacing;
  }
}

function drawSparkle(ctx, x, y, size, color, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.quadraticCurveTo(x + size * 0.18, y - size * 0.18, x + size, y);
  ctx.quadraticCurveTo(x + size * 0.18, y + size * 0.18, x, y + size);
  ctx.quadraticCurveTo(x - size * 0.18, y + size * 0.18, x - size, y);
  ctx.quadraticCurveTo(x - size * 0.18, y - size * 0.18, x, y - size);
  ctx.fill();
  ctx.restore();
}

export function buildQrCard(url, size = 1024) {
  if (!window.qrcode) throw new Error('QR library failed to load');
  const card = document.createElement('canvas');
  card.width = card.height = size;
  const ctx = card.getContext('2d');
  const s = size / 1024;

  // Deep plum card with a rose-gold hairline.
  const bg = ctx.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, '#170812');
  bg.addColorStop(0.55, '#220b1b');
  bg.addColorStop(1, '#0f0713');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  const halo = ctx.createRadialGradient(size * 0.5, size * 0.38, 30, size * 0.5, size * 0.38, size * 0.68);
  halo.addColorStop(0, 'rgba(255,112,174,0.20)');
  halo.addColorStop(0.55, 'rgba(205,104,190,0.06)');
  halo.addColorStop(1, 'rgba(20,5,18,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255,190,219,0.30)';
  ctx.lineWidth = 1.4 * s;
  roundedRect(ctx, 30 * s, 30 * s, size - 60 * s, size - 60 * s, 38 * s);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,190,219,0.10)';
  roundedRect(ctx, 44 * s, 44 * s, size - 88 * s, size - 88 * s, 30 * s);
  ctx.stroke();

  // Header.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fbe9f2';
  ctx.font = `400 ${56 * s}px "Great Vibes", "Cormorant Garamond", cursive`;
  ctx.fillText('Merry Christmas', size * 0.5, 128 * s);

  ctx.fillStyle = 'rgba(255,189,218,0.82)';
  ctx.font = `400 ${18 * s}px "Cormorant Garamond", serif`;
  drawSpacedText(ctx, 'PINK PARTICLE TREE  ·  2026', size * 0.5, 190 * s, 5 * s);

  drawSparkle(ctx, 245 * s, 129 * s, 16 * s, '#ffc7df', 0.8);
  drawSparkle(ctx, 779 * s, 129 * s, 16 * s, '#ffc7df', 0.8);

  // QR quiet-zone card.
  const panel = { x: 168 * s, y: 238 * s, w: 688 * s, h: 688 * s };
  ctx.save();
  ctx.shadowColor = 'rgba(255,100,165,0.22)';
  ctx.shadowBlur = 50 * s;
  ctx.fillStyle = '#fff8fb';
  roundedRect(ctx, panel.x, panel.y, panel.w, panel.h, 36 * s);
  ctx.fill();
  ctx.restore();

  const qr = window.qrcode(0, 'H');
  qr.addData(url);
  qr.make();
  const count = qr.getModuleCount();
  const quiet = 4;
  const moduleSize = Math.floor((panel.w - 78 * s) / (count + quiet * 2));
  const rendered = moduleSize * (count + quiet * 2);
  const startX = panel.x + (panel.w - rendered) / 2 + quiet * moduleSize;
  const startY = panel.y + (panel.h - rendered) / 2 + quiet * moduleSize;

  ctx.fillStyle = '#311125';
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) {
        ctx.fillRect(
          Math.round(startX + col * moduleSize),
          Math.round(startY + row * moduleSize),
          moduleSize,
          moduleSize,
        );
      }
    }
  }

  // Tiny heart in the QR quiet zone, not over the modules.
  ctx.save();
  ctx.translate(size * 0.5, 965 * s);
  ctx.scale(1.1 * s, 1.1 * s);
  ctx.fillStyle = 'rgba(255,150,198,0.9)';
  ctx.beginPath();
  ctx.moveTo(0, 4);
  ctx.bezierCurveTo(-11, -7, -20, 3, 0, 16);
  ctx.bezierCurveTo(20, 3, 11, -7, 0, 4);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#f6dbe8';
  ctx.font = `400 ${23 * s}px "Cormorant Garamond", serif`;
  const pretty = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const maxWidth = 760 * s;
  let shown = pretty;
  while (ctx.measureText(shown).width > maxWidth && shown.length > 12) {
    shown = shown.slice(0, -2);
  }
  if (shown !== pretty) shown = `${shown}…`;
  drawSpacedText(ctx, shown.toUpperCase(), size * 0.5, 946 * s, 1.2 * s);

  return card;
}

export class QrPanel {
  constructor({ root, canvas, urlEl, downloadBtn, copyBtn, closeBtn, onToast }) {
    this.root = root;
    this.canvas = canvas;
    this.urlEl = urlEl;
    this.downloadBtn = downloadBtn;
    this.copyBtn = copyBtn;
    this.closeBtn = closeBtn;
    this.onToast = onToast;
    this.url = window.location.href;
    this.renderedUrl = '';
    this.lastFocused = null;

    closeBtn.addEventListener('click', () => this.close());
    root.addEventListener('pointerdown', (event) => {
      if (event.target === root) this.close();
    });
    downloadBtn.addEventListener('click', () => this.download());
    copyBtn.addEventListener('click', () => this.copy());
  }

  async open(url = window.location.href) {
    this.lastFocused = document.activeElement;
    this.url = url;
    this.urlEl.textContent = url.replace(/^https?:\/\//, '');
    this.root.classList.add('is-open');
    this.root.setAttribute('aria-hidden', 'false');
    try {
      await document.fonts.ready;
    } catch {
      /* Canvas can fall back to serif. */
    }
    this.render();
    setTimeout(() => this.closeBtn.focus({ preventScroll: true }), 80);
  }

  close() {
    this.root.classList.remove('is-open');
    this.root.setAttribute('aria-hidden', 'true');
    this.lastFocused?.focus?.({ preventScroll: true });
  }

  isOpen() {
    return this.root.classList.contains('is-open');
  }

  render() {
    if (this.renderedUrl === this.url) return;
    try {
      const card = buildQrCard(this.url);
      const ctx = this.canvas.getContext('2d');
      this.canvas.width = card.width;
      this.canvas.height = card.height;
      ctx.drawImage(card, 0, 0);
      this.card = card;
      this.renderedUrl = this.url;
    } catch (error) {
      console.error(error);
      this.onToast?.('二维码生成失败，请刷新后重试');
    }
  }

  download() {
    if (!this.card) return;
    this.card.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'pink-christmas-tree-qr.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      this.onToast?.('二维码 PNG 已下载');
    }, 'image/png');
  }

  async copy() {
    try {
      await navigator.clipboard.writeText(this.url);
      this.onToast?.('链接已复制');
    } catch {
      const input = document.createElement('textarea');
      input.value = this.url;
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      input.remove();
      this.onToast?.('链接已复制');
    }
  }
}
