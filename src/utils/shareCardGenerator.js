/**
 * Gerador do cartão visual "Opção 2 — Pódio Épico Dourado" em Canvas 2D.
 * Produz imagem PNG 1080x1080 para compartilhamento em redes sociais e WhatsApp.
 */

function escapeJsString(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, ' ')
    .replace(/\r/g, '');
}

/**
 * Desenha o cartão Pódio Épico Dourado em um contexto Canvas 2D (1080x1080).
 * Funciona tanto no navegador (Web/PWA) quanto dentro de WebView (nativo).
 */
export function drawEpicGoldCardOnContext(ctx, data) {
  const W = 1080;
  const H = 1080;

  const badgeText = String(data?.badgeText || 'RANKING SEMANAL').toUpperCase();
  const crownSymbol = String(data?.crownSymbol || '👑');
  const titleName = String(data?.titleName || 'Cidadão');
  const subtitle = String(data?.subtitle || 'Olho na Via');
  const metrics = Array.isArray(data?.metrics) ? data.metrics.slice(0, 3) : [];
  const footerLine = String(
    data?.footerLine || 'Olho na Via • ernanemoraes.github.io/Olho-na-Via'
  );

  // Fundo gradiente escuro índigo/roxo (#111827 -> #1e1b4b -> #312e81)
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#111827');
  bgGrad.addColorStop(0.55, '#1e1b4b');
  bgGrad.addColorStop(1, '#312e81');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Brilho radial dourado sutil atrás da coroa
  const glowGrad = ctx.createRadialGradient(W / 2, 230, 20, W / 2, 230, 320);
  glowGrad.addColorStop(0, 'rgba(251, 191, 36, 0.28)');
  glowGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = glowGrad;
  ctx.fillRect(0, 0, W, H);

  // Borda externa dourada
  const pad = 44;
  const cardW = W - pad * 2;
  const cardH = H - pad * 2;
  drawRoundedRect(ctx, pad, pad, cardW, cardH, 44);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
  ctx.stroke();

  // Círculo dourado da coroa/troféu
  ctx.save();
  ctx.shadowColor = 'rgba(251, 191, 36, 0.45)';
  ctx.shadowBlur = 42;
  const crownGrad = ctx.createLinearGradient(W / 2 - 84, 130, W / 2 + 84, 298);
  crownGrad.addColorStop(0, '#f59e0b');
  crownGrad.addColorStop(1, '#fbbf24');
  ctx.fillStyle = crownGrad;
  ctx.beginPath();
  ctx.arc(W / 2, 214, 84, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Símbolo central (coroa/troféu/medalha)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '76px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  ctx.fillStyle = '#111827';
  ctx.fillText(crownSymbol, W / 2, 218);

  // Pill dourada (ex.: TOP #1 DA SEMANA)
  ctx.font = '800 28px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const pillTextW = ctx.measureText(badgeText).width;
  const pillW = Math.min(W - 160, pillTextW + 72);
  const pillH = 58;
  const pillX = (W - pillW) / 2;
  const pillY = 342;
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 29);
  ctx.fillStyle = 'rgba(251, 191, 36, 0.16)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
  ctx.stroke();

  ctx.fillStyle = '#fcd34d';
  ctx.fillText(badgeText, W / 2, pillY + pillH / 2 + 2);

  // Nome / Título principal
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 62px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const truncatedName = fitText(ctx, titleName, W - 160);
  ctx.fillText(truncatedName, W / 2, 470);

  // Subtítulo
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 32px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const truncatedSub = fitText(ctx, subtitle, W - 160);
  ctx.fillText(truncatedSub, W / 2, 536);

  // Caixa translúcida com até 3 métricas
  const boxX = 96;
  const boxY = 612;
  const boxW = W - boxX * 2;
  const boxH = 236;
  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 34);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.stroke();

  const cols = Math.max(1, metrics.length);
  const colW = boxW / cols;
  metrics.forEach((item, index) => {
    const cx = boxX + colW * index + colW / 2;
    if (index > 0) {
      ctx.beginPath();
      ctx.moveTo(boxX + colW * index, boxY + 42);
      ctx.lineTo(boxX + colW * index, boxY + boxH - 42);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.fillStyle = '#fbbf24';
    ctx.font = '900 64px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(fitText(ctx, String(item?.value ?? '0'), colW - 28), cx, boxY + 98);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 28px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(fitText(ctx, String(item?.label ?? ''), colW - 24), cx, boxY + 168);
  });

  // Rodapé
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 26px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(fitText(ctx, footerLine, W - 140), W / 2, 954);
}

function drawRoundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 3 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

/**
 * Gera um arquivo PNG (Blob) no navegador usando Canvas 2D offscreen.
 */
export async function generateEpicGoldPngBlobWeb(cardData) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  drawEpicGoldCardOnContext(ctx, cardData);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob || null), 'image/png', 1.0);
  });
}

/**
 * Helper de serialização segura caso seja necessário renderizar em WebView nativo.
 */
export function buildEpicGoldSafePayload(cardData) {
  return {
    badgeText: escapeJsString(cardData?.badgeText),
    crownSymbol: escapeJsString(cardData?.crownSymbol),
    titleName: escapeJsString(cardData?.titleName),
    subtitle: escapeJsString(cardData?.subtitle),
    footerLine: escapeJsString(cardData?.footerLine),
    metrics: (cardData?.metrics || []).slice(0, 3).map((m) => ({
      value: escapeJsString(m?.value),
      label: escapeJsString(m?.label),
    })),
  };
}
