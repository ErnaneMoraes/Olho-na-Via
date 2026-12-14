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

const BADGE_EMOJI_MAP = {
  first_sentinel: '🏁',
  sharp_eye: '🔭',
  safe_path: '✅',
  night_owl: '🌙',
  explorer: '🗺️',
  streak_3: '🔥',
};

/**
 * Converte a lista de medalhas desbloqueadas em emojis para o Canvas 2D.
 */
export function mapUnlockedBadgesToEmojis(badges = []) {
  return (Array.isArray(badges) ? badges : [])
    .filter((b) => b && b.unlocked)
    .map((b) => BADGE_EMOJI_MAP[b.id] || '🏅');
}

/**
 * Desenha o cartão Pódio Épico Dourado (com Barra de Patente e Medalhas) em Canvas 2D (1080x1080).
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
  const levelLabel = data?.levelLabel ? String(data.levelLabel) : '';
  const medalIcons = Array.isArray(data?.medalIcons) ? data.medalIcons.slice(0, 6) : [];
  const hasLevelOrMedals = Boolean(levelLabel || medalIcons.length > 0);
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
  const glowGrad = ctx.createRadialGradient(W / 2, 200, 20, W / 2, 200, 300);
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
  const crownCenterY = hasLevelOrMedals ? 186 : 214;
  ctx.save();
  ctx.shadowColor = 'rgba(251, 191, 36, 0.45)';
  ctx.shadowBlur = 42;
  const crownGrad = ctx.createLinearGradient(
    W / 2 - 78,
    crownCenterY - 78,
    W / 2 + 78,
    crownCenterY + 78
  );
  crownGrad.addColorStop(0, '#f59e0b');
  crownGrad.addColorStop(1, '#fbbf24');
  ctx.fillStyle = crownGrad;
  ctx.beginPath();
  ctx.arc(W / 2, crownCenterY, 78, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Símbolo central (coroa/troféu/medalha)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '72px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  ctx.fillStyle = '#111827';
  ctx.fillText(crownSymbol, W / 2, crownCenterY + 4);

  // Pill dourada (ex.: TOP #1 DA SEMANA)
  ctx.font = '800 26px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const pillTextW = ctx.measureText(badgeText).width;
  const pillW = Math.min(W - 160, pillTextW + 68);
  const pillH = 54;
  const pillX = (W - pillW) / 2;
  const pillY = hasLevelOrMedals ? 298 : 342;
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 27);
  ctx.fillStyle = 'rgba(251, 191, 36, 0.16)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
  ctx.stroke();

  ctx.fillStyle = '#fcd34d';
  ctx.fillText(badgeText, W / 2, pillY + pillH / 2 + 2);

  // Nome / Título principal
  const nameY = hasLevelOrMedals ? 414 : 470;
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 58px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(fitText(ctx, titleName, W - 160), W / 2, nameY);

  // Subtítulo
  const subY = hasLevelOrMedals ? 474 : 536;
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 30px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(fitText(ctx, subtitle, W - 160), W / 2, subY);

  // Caixa translúcida com até 3 métricas
  const boxX = 96;
  const boxY = hasLevelOrMedals ? 536 : 612;
  const boxW = W - boxX * 2;
  const boxH = hasLevelOrMedals ? 210 : 236;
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
      ctx.moveTo(boxX + colW * index, boxY + 38);
      ctx.lineTo(boxX + colW * index, boxY + boxH - 38);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.fillStyle = '#fbbf24';
    ctx.font = '900 60px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(fitText(ctx, String(item?.value ?? '0'), colW - 28), cx, boxY + boxH * 0.41);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 26px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(fitText(ctx, String(item?.label ?? ''), colW - 24), cx, boxY + boxH * 0.72);
  });

  // Barra de Patente e Medalhas (Modelo 1 escolhido)
  if (hasLevelOrMedals) {
    const barX = 96;
    const barY = 774;
    const barW = W - barX * 2;
    const barH = 104;
    drawRoundedRect(ctx, barX, barY, barW, barH, 26);
    ctx.fillStyle = 'rgba(59, 130, 246, 0.18)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.45)';
    ctx.stroke();

    const medalSlotSize = 54;
    const medalGap = 12;
    const totalMedalsWidth =
      medalIcons.length > 0
        ? medalIcons.length * medalSlotSize + (medalIcons.length - 1) * medalGap
        : 0;

    if (levelLabel) {
      ctx.textAlign = medalIcons.length > 0 ? 'left' : 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 30px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      const maxLevelW = barW - 64 - (totalMedalsWidth > 0 ? totalMedalsWidth + 24 : 0);
      const levelX = medalIcons.length > 0 ? barX + 32 : W / 2;
      ctx.fillText(fitText(ctx, levelLabel, maxLevelW), levelX, barY + barH / 2 + 2);
    }

    if (medalIcons.length > 0) {
      const startX =
        levelLabel
          ? barX + barW - 32 - totalMedalsWidth + medalSlotSize / 2
          : W / 2 - totalMedalsWidth / 2 + medalSlotSize / 2;
      const centerY = barY + barH / 2;
      ctx.textAlign = 'center';
      medalIcons.forEach((emoji, idx) => {
        const cx = startX + idx * (medalSlotSize + medalGap);
        ctx.beginPath();
        ctx.arc(cx, centerY, medalSlotSize / 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.6)';
        ctx.stroke();

        ctx.font = '28px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(emoji, cx, centerY + 2);
      });
    }
  }

  // Rodapé
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 26px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(fitText(ctx, footerLine, W - 140), W / 2, 960);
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
 * Gera HTML autossuficiente para renderizar o mesmo Canvas 2D dentro de um WebView nativo.
 */
export function buildEpicGoldCardHtml(cardData) {
  const safeJson = JSON.stringify(cardData || {}).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:0;background:transparent;">
  <canvas id="c" width="1080" height="1080"></canvas>
  <script>
    (function () {
      try {
        ${drawRoundedRect.toString()}
        ${fitText.toString()}
        ${drawEpicGoldCardOnContext.toString()}
        var canvas = document.getElementById('c');
        var ctx = canvas.getContext('2d');
        var data = ${safeJson};
        drawEpicGoldCardOnContext(ctx, data);
        var dataUrl = canvas.toDataURL('image/png', 1.0);
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(dataUrl);
        }
      } catch (e) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage('ERROR:' + (e && e.message ? e.message : 'render'));
        }
      }
    })();
  </script>
</body>
</html>`;
}

let nativeRendererImpl = null;

export function registerNativeShareCardRenderer(fn) {
  nativeRendererImpl = typeof fn === 'function' ? fn : null;
}

export async function renderEpicGoldPngBase64Native(cardData) {
  if (!nativeRendererImpl) return null;
  return nativeRendererImpl(cardData);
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
