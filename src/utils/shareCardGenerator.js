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
 * Gera HTML autossuficiente (sem depender de Function.toString no Hermes) para renderizar
 * o cartão Pódio Épico Dourado em Canvas 2D dentro de um WebView nativo.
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
      function drawRoundedRect(ctx, x, y, width, height, radius) {
        var r = Math.min(radius, width / 2, height / 2);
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
        var trimmed = text;
        while (trimmed.length > 3 && ctx.measureText(trimmed + '...').width > maxWidth) {
          trimmed = trimmed.slice(0, -1);
        }
        return trimmed + '...';
      }

      try {
        var data = ${safeJson};
        var canvas = document.getElementById('c');
        var ctx = canvas.getContext('2d');
        var W = 1080;
        var H = 1080;

        var badgeText = String(data.badgeText || 'RANKING SEMANAL').toUpperCase();
        var crownSymbol = String(data.crownSymbol || '👑');
        var titleName = String(data.titleName || 'Cidadão');
        var subtitle = String(data.subtitle || 'Olho na Via');
        var metrics = Array.isArray(data.metrics) ? data.metrics.slice(0, 3) : [];
        var levelLabel = data.levelLabel ? String(data.levelLabel) : '';
        var medalIcons = Array.isArray(data.medalIcons) ? data.medalIcons.slice(0, 6) : [];
        var hasLevelOrMedals = Boolean(levelLabel || medalIcons.length > 0);
        var footerLine = String(data.footerLine || 'Olho na Via • ernanemoraes.github.io/Olho-na-Via');

        var bgGrad = ctx.createLinearGradient(0, 0, W, H);
        bgGrad.addColorStop(0, '#111827');
        bgGrad.addColorStop(0.55, '#1e1b4b');
        bgGrad.addColorStop(1, '#312e81');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, H);

        var glowGrad = ctx.createRadialGradient(W / 2, 200, 20, W / 2, 200, 300);
        glowGrad.addColorStop(0, 'rgba(251, 191, 36, 0.28)');
        glowGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = glowGrad;
        ctx.fillRect(0, 0, W, H);

        var pad = 44;
        drawRoundedRect(ctx, pad, pad, W - pad * 2, H - pad * 2, 44);
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
        ctx.stroke();

        var crownCenterY = hasLevelOrMedals ? 186 : 214;
        ctx.save();
        ctx.shadowColor = 'rgba(251, 191, 36, 0.45)';
        ctx.shadowBlur = 42;
        var crownGrad = ctx.createLinearGradient(W / 2 - 78, crownCenterY - 78, W / 2 + 78, crownCenterY + 78);
        crownGrad.addColorStop(0, '#f59e0b');
        crownGrad.addColorStop(1, '#fbbf24');
        ctx.fillStyle = crownGrad;
        ctx.beginPath();
        ctx.arc(W / 2, crownCenterY, 78, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '72px sans-serif';
        ctx.fillStyle = '#111827';
        ctx.fillText(crownSymbol, W / 2, crownCenterY + 4);

        ctx.font = '800 26px sans-serif';
        var pillTextW = ctx.measureText(badgeText).width;
        var pillW = Math.min(W - 160, pillTextW + 68);
        var pillH = 54;
        var pillX = (W - pillW) / 2;
        var pillY = hasLevelOrMedals ? 298 : 342;
        drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 27);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.16)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
        ctx.stroke();

        ctx.fillStyle = '#fcd34d';
        ctx.fillText(badgeText, W / 2, pillY + pillH / 2 + 2);

        var nameY = hasLevelOrMedals ? 414 : 470;
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 58px sans-serif';
        ctx.fillText(fitText(ctx, titleName, W - 160), W / 2, nameY);

        var subY = hasLevelOrMedals ? 474 : 536;
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 30px sans-serif';
        ctx.fillText(fitText(ctx, subtitle, W - 160), W / 2, subY);

        var boxX = 96;
        var boxY = hasLevelOrMedals ? 536 : 612;
        var boxW = W - boxX * 2;
        var boxH = hasLevelOrMedals ? 210 : 236;
        drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 34);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.stroke();

        var cols = Math.max(1, metrics.length);
        var colW = boxW / cols;
        for (var i = 0; i < metrics.length; i++) {
          var item = metrics[i] || {};
          var cx = boxX + colW * i + colW / 2;
          if (i > 0) {
            ctx.beginPath();
            ctx.moveTo(boxX + colW * i, boxY + 38);
            ctx.lineTo(boxX + colW * i, boxY + boxH - 38);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.lineWidth = 2;
            ctx.stroke();
          }
          ctx.fillStyle = '#fbbf24';
          ctx.font = '900 60px sans-serif';
          ctx.fillText(fitText(ctx, String(item.value !== undefined ? item.value : '0'), colW - 28), cx, boxY + boxH * 0.41);

          ctx.fillStyle = '#cbd5e1';
          ctx.font = '600 26px sans-serif';
          ctx.fillText(fitText(ctx, String(item.label || ''), colW - 24), cx, boxY + boxH * 0.72);
        }

        if (hasLevelOrMedals) {
          var barX = 96;
          var barY = 774;
          var barW = W - barX * 2;
          var barH = 104;
          drawRoundedRect(ctx, barX, barY, barW, barH, 26);
          ctx.fillStyle = 'rgba(59, 130, 246, 0.18)';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = 'rgba(96, 165, 250, 0.45)';
          ctx.stroke();

          var medalSlotSize = 54;
          var medalGap = 12;
          var totalMedalsWidth = medalIcons.length > 0
            ? medalIcons.length * medalSlotSize + (medalIcons.length - 1) * medalGap
            : 0;

          if (levelLabel) {
            ctx.textAlign = medalIcons.length > 0 ? 'left' : 'center';
            ctx.fillStyle = '#ffffff';
            ctx.font = '800 30px sans-serif';
            var maxLevelW = barW - 64 - (totalMedalsWidth > 0 ? totalMedalsWidth + 24 : 0);
            var levelX = medalIcons.length > 0 ? barX + 32 : W / 2;
            ctx.fillText(fitText(ctx, levelLabel, maxLevelW), levelX, barY + barH / 2 + 2);
          }

          if (medalIcons.length > 0) {
            var startX = levelLabel
              ? barX + barW - 32 - totalMedalsWidth + medalSlotSize / 2
              : W / 2 - totalMedalsWidth / 2 + medalSlotSize / 2;
            var centerY = barY + barH / 2;
            ctx.textAlign = 'center';
            for (var j = 0; j < medalIcons.length; j++) {
              var mcx = startX + j * (medalSlotSize + medalGap);
              ctx.beginPath();
              ctx.arc(mcx, centerY, medalSlotSize / 2, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
              ctx.fill();
              ctx.lineWidth = 2;
              ctx.strokeStyle = 'rgba(251, 191, 36, 0.6)';
              ctx.stroke();

              ctx.font = '28px sans-serif';
              ctx.fillStyle = '#ffffff';
              ctx.fillText(medalIcons[j], mcx, centerY + 2);
            }
          }
        }

        ctx.textAlign = 'center';
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 26px sans-serif';
        ctx.fillText(fitText(ctx, footerLine, W - 140), W / 2, 960);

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

function getReportStatusPalette(statusKey) {
  if (statusKey === 'fixed') {
    return {
      pin: '#16A34A',
      halo: 'rgba(22, 163, 74, 0.28)',
      pillBg: '#DCFCE7',
      pillText: '#15803D',
      symbol: '✓',
      prefix: '✓ ',
      defaultLabel: 'Resolvido',
    };
  }
  if (statusKey === 'pending_review') {
    return {
      pin: '#D97706',
      halo: 'rgba(217, 119, 6, 0.28)',
      pillBg: '#FEF3C7',
      pillText: '#92400E',
      symbol: '!',
      prefix: '⚠ ',
      defaultLabel: 'Revisão Solicitada',
    };
  }
  return {
    pin: '#DC2626',
    halo: 'rgba(220, 38, 38, 0.28)',
    pillBg: '#FEE2E2',
    pillText: '#B91C1C',
    symbol: '!',
    prefix: '⚠ ',
    defaultLabel: 'Em Aberto',
  };
}

function wrapTextLines(ctx, text, maxWidth, maxLines) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else if (current) {
      lines.push(current);
      if (lines.length === maxLines) {
        lines[maxLines - 1] = fitText(ctx, `${lines[maxLines - 1]} ${word}`, maxWidth);
        return lines;
      }
      current = word;
    } else {
      lines.push(fitText(ctx, word, maxWidth));
      if (lines.length === maxLines) return lines;
      current = '';
    }
  }
  if (current) {
    lines.push(lines.length === maxLines - 1 ? fitText(ctx, current, maxWidth) : current);
  }
  return lines.slice(0, maxLines);
}

function drawSmallPinIcon(ctx, cx, cy, size, fillColor) {
  const r = size * 0.42;
  ctx.save();
  ctx.fillStyle = fillColor;
  ctx.beginPath();
  ctx.arc(cx, cy - size * 0.14, r, Math.PI * 0.18, Math.PI * 0.82, true);
  ctx.lineTo(cx, cy + size * 0.48);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(cx, cy - size * 0.14, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function loadImageWithTimeoutWeb(src, timeoutMs) {
  return new Promise((resolve) => {
    if (!src || typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    let settled = false;
    const done = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = src;
  });
}

export const REPORT_CARD_PHOTO_ASPECT_WITH_COMMENT = 952 / 404;
export const REPORT_CARD_PHOTO_ASPECT_NO_COMMENT = 952 / 476;

function drawImageCover(ctx, img, x, y, w, h, photoTransform) {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const imgRatio = iw / ih;
  const targetRatio = w / h;
  let baseW;
  let baseH;
  if (imgRatio > targetRatio) {
    baseH = h;
    baseW = h * imgRatio;
  } else {
    baseW = w;
    baseH = w / imgRatio;
  }
  const zoom = Math.max(1, Math.min(3, Number(photoTransform?.zoom) || 1));
  const panNormX = Number(photoTransform?.panNormX) || 0;
  const panNormY = Number(photoTransform?.panNormY) || 0;
  const scaledW = baseW * zoom;
  const scaledH = baseH * zoom;
  const maxPanX = Math.max(0, (scaledW - w) / 2);
  const maxPanY = Math.max(0, (scaledH - h) / 2);
  const tx = Math.max(-maxPanX, Math.min(maxPanX, panNormX * w));
  const ty = Math.max(-maxPanY, Math.min(maxPanY, panNormY * h));
  const drawX = x + (w - scaledW) / 2 + tx;
  const drawY = y + (h - scaledH) / 2 + ty;
  ctx.drawImage(img, drawX, drawY, scaledW, scaledH);
}

function drawMapPinMarker(ctx, tipX, tipY, palette) {
  const headR = 38;
  const headCY = tipY - 64;

  // Radar / halo GPS centrado exatamente na ponta do pino (coordenada real)
  ctx.fillStyle = palette.haloSoft || palette.halo;
  ctx.beginPath();
  ctx.arc(tipX, tipY, 64, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = palette.halo;
  ctx.beginPath();
  ctx.arc(tipX, tipY, 34, 0, Math.PI * 2);
  ctx.fill();

  // Sombra de contato no chão
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.ellipse(tipX, tipY + 2, 22, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Corpo gota moderno (arco circular verdadeiro + ponta precisa)
  const angle = Math.asin(headR / (tipY - headCY));
  const startAngle = Math.PI - angle;
  const endAngle = angle;

  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.30)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.beginPath();
  ctx.arc(tipX, headCY, headR, startAngle, endAngle, false);
  ctx.lineTo(tipX, tipY);
  ctx.closePath();

  const grad = ctx.createLinearGradient(tipX, headCY - headR, tipX, tipY);
  grad.addColorStop(0, palette.pinTop || palette.pin);
  grad.addColorStop(1, palette.pin);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.lineWidth = 7;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();

  // Miolo circular branco com ícone vetorial centralizado
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(tipX, headCY, 20, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = palette.pin;
  ctx.fillStyle = palette.pin;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (palette.symbol === '✓') {
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(tipX - 9, headCY + 1);
    ctx.lineTo(tipX - 2, headCY + 8);
    ctx.lineTo(tipX + 10, headCY - 6);
    ctx.stroke();
  } else {
    // Exclamação vetorial sem desalinhamento de fonte
    drawRoundedRect(ctx, tipX - 3.2, headCY - 12, 6.4, 15, 3.2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(tipX, headCY + 8.5, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function getReportSeverityPalette(severityKey) {
  if (severityKey === 'fixed' || severityKey === 'low') {
    return { bg: '#DCFCE7', text: '#15803D' };
  }
  if (severityKey === 'high') {
    return { bg: '#FEE2E2', text: '#B91C1C' };
  }
  return { bg: '#FEF3C7', text: '#92400E' };
}

/**
 * Gera PNG 1080x1920 (9:16 — Instagram Stories / WhatsApp Status)
 * no navegador para Opção A — Mapa Tela Cheia + Modal Flutuante do App.
 */
export async function generateReportShareCardPngBlobWeb(reportData) {
  if (typeof document === 'undefined') return null;
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const data = reportData || {};
  const palette = getReportStatusPalette(data.statusKey);
  palette.pinTop =
    data.statusKey === 'fixed'
      ? '#22C55E'
      : data.statusKey === 'pending_review'
        ? '#F59E0B'
        : '#EF4444';
  palette.haloSoft =
    data.statusKey === 'fixed'
      ? 'rgba(22, 163, 74, 0.14)'
      : data.statusKey === 'pending_review'
        ? 'rgba(217, 119, 6, 0.14)'
        : 'rgba(220, 38, 38, 0.14)';

  const sevPalette = getReportSeverityPalette(data.severityKey);
  const statusLabel = String(data.statusLabel || palette.defaultLabel);
  const lat = Number(data.latitude);
  const lng = Number(data.longitude);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);
  const address = String(data.address || 'Localização detectada por GPS');
  const comment = String(data.comment || '').trim();
  const hasComment = Boolean(comment);
  const categoryLabel = String(data.categoryLabel || 'Buraco');
  const severityLabel = String(data.severityLabel || 'Gravidade Média');
  const authorLabel = String(data.authorLabel || 'Cidadão');
  const dateLabel = String(data.dateLabel || '');
  const confirmations = Number(data.confirmations) || 1;
  const confText = confirmations === 1 ? '1 confirmação' : `${confirmations} confirmações`;
  const footerUrl = 'ernanemoraes.github.io/Olho-na-Via';
  const fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  // Pré-cálculo dinâmico da altura do modal flutuante para centralizar o pino acima dele
  const modalX = 40;
  const modalW = W - modalX * 2;
  const modalPad = 24;
  const innerW = modalW - modalPad * 2;
  const cardGap = 18;
  const modalBottom = 1680;
  const handleBlockH = 44;
  const photoH = hasComment ? 404 : 476;

  ctx.font = `700 31px ${fontFamily}`;
  const addrLines = wrapTextLines(ctx, address, innerW - 86, 2);
  const addrLineCount = Math.max(1, addrLines.length);
  const metaCardH = 24 + 44 + 18 + addrLineCount * 40 + 18 + 2 + 16 + 26 + 22;

  let quoteLines = [];
  let commentCardH = 0;
  if (hasComment) {
    ctx.font = `500 25px ${fontFamily}`;
    quoteLines = wrapTextLines(ctx, `“${comment}”`, innerW - 44, 3);
    commentCardH = 20 + quoteLines.length * 34 + 20;
  }

  const brandCardH = 76;
  const modalH =
    handleBlockH +
    photoH +
    cardGap +
    metaCardH +
    (hasComment ? cardGap + commentCardH : 0) +
    cardGap +
    brandCardH +
    modalPad;
  const modalY = Math.max(580, modalBottom - modalH);

  // Ponta do pino centralizada opticamente entre a pill de status e o topo do modal
  const pinX = W / 2;
  const pinY = Math.round(Math.max(450, Math.min(565, (324 + modalY) / 2 + 26)));

  // Fundo mapa em tela cheia (0, 0, W, H)
  ctx.fillStyle = '#EFECE6';
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = '#E2DDD3';
  ctx.lineWidth = 10;
  for (let gx = 90; gx < W; gx += 180) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx - 56, H);
    ctx.stroke();
  }
  for (let gy = 90; gy < H; gy += 160) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy - 32);
    ctx.stroke();
  }

  // Tiles reais OpenStreetMap zoom 17 cobrindo 100% da tela (inclusive atrás/abaixo do modal)
  if (hasCoords) {
    const zoom = 17;
    const n = Math.pow(2, zoom);
    const exactX = ((lng + 180) / 360) * n;
    const latRad = (lat * Math.PI) / 180;
    const exactY =
      ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
    const baseTileX = Math.floor(exactX);
    const baseTileY = Math.floor(exactY);
    const tileDraw = 340;
    const jobs = [];

    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dy = -2; dy <= 3; dy += 1) {
        const tx = ((baseTileX + dx) % n + n) % n;
        const ty = baseTileY + dy;
        if (ty < 0 || ty >= n) continue;
        const drawX = pinX + (baseTileX + dx - exactX) * tileDraw;
        const drawY = pinY + (baseTileY + dy - exactY) * tileDraw;
        if (drawX + tileDraw < 0 || drawX > W || drawY + tileDraw < 0 || drawY > H) continue;
        const primaryUrl = `https://tile.openstreetmap.org/${zoom}/${tx}/${ty}.png`;
        const fallbackUrl = `https://a.tile.openstreetmap.fr/osmfr/${zoom}/${tx}/${ty}.png`;
        jobs.push(
          loadImageWithTimeoutWeb(primaryUrl, 3500)
            .then((img) => img || loadImageWithTimeoutWeb(fallbackUrl, 3000))
            .then((img) => ({ img, drawX, drawY }))
        );
      }
    }

    const tileResults = await Promise.all(jobs);
    for (let i = 0; i < tileResults.length; i += 1) {
      const tr = tileResults[i];
      if (tr && tr.img) {
        ctx.drawImage(tr.img, tr.drawX, tr.drawY, tileDraw, tileDraw);
      }
    }
  }

  // Scrims suaves no topo e na base para contraste com UI do Instagram Stories
  const topScrim = ctx.createLinearGradient(0, 0, 0, 220);
  topScrim.addColorStop(0, 'rgba(15, 23, 42, 0.24)');
  topScrim.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, W, 220);

  const bottomScrim = ctx.createLinearGradient(0, 1560, 0, H);
  bottomScrim.addColorStop(0, 'rgba(15, 23, 42, 0)');
  bottomScrim.addColorStop(1, 'rgba(15, 23, 42, 0.34)');
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, 1560, W, H - 1560);

  // Pino moderno ancorado exatamente na coordenada real
  drawMapPinMarker(ctx, pinX, pinY, palette);

  // Balão de convite no topo da imagem (safe zone Instagram Stories)
  const ctaText = 'Confira este relato no Olho na Via!';
  ctx.font = `800 26px ${fontFamily}`;
  const ctaBalloonH = 64;
  const ctaBalloonW = Math.min(720, ctx.measureText(ctaText).width + 96);
  const ctaBalloonX = Math.round((W - ctaBalloonW) / 2);
  const ctaBalloonY = 176;
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  drawRoundedRect(ctx, ctaBalloonX, ctaBalloonY, ctaBalloonW, ctaBalloonH, 32);
  ctx.fillStyle = '#EFF6FF';
  ctx.fill();
  ctx.strokeStyle = '#BFDBFE';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Ponteiro discreto do balão apontando para baixo
  const tailY = ctaBalloonY + ctaBalloonH;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 11, tailY - 2);
  ctx.lineTo(W / 2, tailY + 10);
  ctx.lineTo(W / 2 + 11, tailY - 2);
  ctx.closePath();
  ctx.fillStyle = '#EFF6FF';
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.moveTo(W / 2 - 11, tailY - 1);
  ctx.lineTo(W / 2, tailY + 10);
  ctx.lineTo(W / 2 + 11, tailY - 1);
  ctx.strokeStyle = '#BFDBFE';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  drawSmallPinIcon(ctx, ctaBalloonX + 38, ctaBalloonY + ctaBalloonH / 2, 28, '#1A73E8');
  ctx.fillStyle = '#1E3A8A';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `800 26px ${fontFamily}`;
  ctx.fillText(
    fitText(ctx, ctaText, ctaBalloonW - 88),
    ctaBalloonX + 64,
    ctaBalloonY + ctaBalloonH / 2 + 1
  );

  // Pill de status no canto superior esquerdo logo abaixo do balão
  const pillH = 58;
  const pillY = 262;
  const pillDisplay = `${palette.prefix}${statusLabel}`;
  ctx.font = `800 26px ${fontFamily}`;
  const statusPillW = Math.min(540, ctx.measureText(pillDisplay).width + 48);
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.20)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;
  drawRoundedRect(ctx, 44, pillY, statusPillW, pillH, 29);
  ctx.fillStyle = palette.pillBg;
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = palette.pillText;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitText(ctx, pillDisplay, statusPillW - 40), 68, pillY + pillH / 2 + 1);

  // Modal flutuante no padrão exato do app (#F1F3F4 + sub-cards brancos)
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 12;
  drawRoundedRect(ctx, modalX, modalY, modalW, modalH, 42);
  ctx.fillStyle = '#F1F3F4';
  ctx.fill();
  ctx.restore();
  drawRoundedRect(ctx, modalX, modalY, modalW, modalH, 42);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.90)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // 1. Alça superior (drag handle)
  drawRoundedRect(ctx, W / 2 - 48, modalY + 17, 96, 10, 5);
  ctx.fillStyle = '#CBD5E1';
  ctx.fill();

  const innerX = modalX + modalPad;
  let cy = modalY + handleBlockH;

  // 2. Sub-card da Foto
  let photoImg = null;
  if (data.photoUrl) {
    photoImg = await loadImageWithTimeoutWeb(data.photoUrl, 5000);
  }
  if (!photoImg && data.fallbackPhotoUrl && data.fallbackPhotoUrl !== data.photoUrl) {
    photoImg = await loadImageWithTimeoutWeb(data.fallbackPhotoUrl, 4000);
  }

  ctx.save();
  drawRoundedRect(ctx, innerX, cy, innerW, photoH, 28);
  ctx.clip();
  if (photoImg) {
    drawImageCover(ctx, photoImg, innerX, cy, innerW, photoH, data.photoTransform);
  } else {
    ctx.fillStyle = '#E8EAED';
    ctx.fillRect(innerX, cy, innerW, photoH);
    ctx.fillStyle = '#5F6368';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 28px ${fontFamily}`;
    ctx.fillText('Foto indisponível', W / 2, cy + photoH / 2);
  }
  ctx.restore();

  drawRoundedRect(ctx, innerX, cy, innerW, photoH, 28);
  ctx.strokeStyle = '#DADCE0';
  ctx.lineWidth = 2;
  ctx.stroke();

  cy += photoH + cardGap;

  // 3. Sub-card de Metadados (pills + endereço + autor/confirmações)
  drawRoundedRect(ctx, innerX, cy, innerW, metaCardH, 28);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#DADCE0';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Linha 1: Pills de Categoria e Gravidade
  const pillRowY = cy + 24;
  ctx.font = `700 22px ${fontFamily}`;
  const catW = Math.min(400, ctx.measureText(categoryLabel).width + 40);
  drawRoundedRect(ctx, innerX + 24, pillRowY, catW, 44, 22);
  ctx.fillStyle = '#E8EAED';
  ctx.fill();
  ctx.fillStyle = '#202124';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitText(ctx, categoryLabel, catW - 32), innerX + 44, pillRowY + 23);

  const sevX = innerX + 24 + catW + 12;
  const sevW = Math.min(innerW - 48 - catW - 12, ctx.measureText(severityLabel).width + 40);
  if (sevW > 60) {
    drawRoundedRect(ctx, sevX, pillRowY, sevW, 44, 22);
    ctx.fillStyle = sevPalette.bg;
    ctx.fill();
    ctx.fillStyle = sevPalette.text;
    ctx.fillText(fitText(ctx, severityLabel, sevW - 32), sevX + 20, pillRowY + 23);
  }

  // Linha 2: Endereço geolocalizado
  const addrY = pillRowY + 44 + 18;
  drawSmallPinIcon(ctx, innerX + 38, addrY + 18, 30, '#1A73E8');
  ctx.fillStyle = '#202124';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `700 31px ${fontFamily}`;
  for (let a = 0; a < addrLines.length; a += 1) {
    ctx.fillText(addrLines[a], innerX + 64, addrY + a * 40);
  }

  // Linha 3: Divisor + Autor/Data + Confirmações
  const divY = addrY + addrLineCount * 40 + 18;
  ctx.fillStyle = '#E8EAED';
  ctx.fillRect(innerX + 24, divY, innerW - 48, 2);

  const metaRowY = divY + 16;
  const metaLeft = dateLabel ? `${authorLabel} • ${dateLabel}` : authorLabel;
  ctx.textBaseline = 'top';
  ctx.font = `600 23px ${fontFamily}`;
  ctx.fillStyle = '#5F6368';
  ctx.textAlign = 'left';
  ctx.fillText(fitText(ctx, metaLeft, innerW - 280), innerX + 24, metaRowY);

  ctx.font = `700 23px ${fontFamily}`;
  ctx.fillStyle = '#1A73E8';
  ctx.textAlign = 'right';
  ctx.fillText(confText, innerX + innerW - 24, metaRowY);

  cy += metaCardH + cardGap;

  // 4. Sub-card Opcional de Comentário
  if (hasComment) {
    drawRoundedRect(ctx, innerX, cy, innerW, commentCardH, 26);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#DADCE0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.font = `500 25px ${fontFamily}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    let qy = cy + 20;
    for (let q = 0; q < quoteLines.length; q += 1) {
      ctx.fillText(quoteLines[q], innerX + 22, qy);
      qy += 34;
    }
    cy += commentCardH + cardGap;
  }

  // 5. Sub-card Rodapé da Marca
  drawRoundedRect(ctx, innerX, cy, innerW, brandCardH, 26);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#DADCE0';
  ctx.lineWidth = 2;
  ctx.stroke();

  const brandMidY = cy + brandCardH / 2;
  drawSmallPinIcon(ctx, innerX + 40, brandMidY, 30, '#1A73E8');
  ctx.fillStyle = '#202124';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `800 26px ${fontFamily}`;
  ctx.fillText('Olho na Via', innerX + 66, brandMidY + 1);

  ctx.fillStyle = '#1A73E8';
  ctx.textAlign = 'right';
  ctx.font = `700 23px ${fontFamily}`;
  ctx.fillText(footerUrl, innerX + innerW - 26, brandMidY + 1);

  try {
    return await new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob || null), 'image/png', 1.0);
    });
  } catch {
    return null;
  }
}

/**
 * Gera HTML autossuficiente (sem depender de Function.toString no Hermes) para renderizar
 * o cartão de relato Opção A (1080x1920 — Mapa Tela Cheia + Modal Flutuante) no WebView nativo.
 */
export function buildReportShareCardHtml(reportData) {
  const safeJson = JSON.stringify(reportData || {}).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:0;background:transparent;">
  <canvas id="c" width="1080" height="1920"></canvas>
  <script>
    (function () {
      function postResult(val) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(val);
        }
      }

      function drawRoundedRect(ctx, x, y, width, height, radius) {
        var r = Math.min(radius, width / 2, height / 2);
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
        var trimmed = text;
        while (trimmed.length > 3 && ctx.measureText(trimmed + '...').width > maxWidth) {
          trimmed = trimmed.slice(0, -1);
        }
        return trimmed + '...';
      }

      function wrapTextLines(ctx, text, maxWidth, maxLines) {
        var clean = String(text || '').replace(/\\s+/g, ' ').trim();
        if (!clean) return [];
        var words = clean.split(' ');
        var lines = [];
        var current = '';
        for (var i = 0; i < words.length; i++) {
          var word = words[i];
          var candidate = current ? current + ' ' + word : word;
          if (ctx.measureText(candidate).width <= maxWidth) {
            current = candidate;
          } else if (current) {
            lines.push(current);
            if (lines.length === maxLines) {
              lines[maxLines - 1] = fitText(ctx, lines[maxLines - 1] + ' ' + word, maxWidth);
              return lines;
            }
            current = word;
          } else {
            lines.push(fitText(ctx, word, maxWidth));
            if (lines.length === maxLines) return lines;
            current = '';
          }
        }
        if (current) {
          lines.push(lines.length === maxLines - 1 ? fitText(ctx, current, maxWidth) : current);
        }
        return lines.slice(0, maxLines);
      }

      function drawSmallPinIcon(ctx, cx, cy, size, fillColor) {
        var r = size * 0.42;
        ctx.save();
        ctx.fillStyle = fillColor;
        ctx.beginPath();
        ctx.arc(cx, cy - size * 0.14, r, Math.PI * 0.18, Math.PI * 0.82, true);
        ctx.lineTo(cx, cy + size * 0.48);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(cx, cy - size * 0.14, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      function drawMapPinMarker(ctx, tipX, tipY, palette) {
        var headR = 38;
        var headCY = tipY - 64;

        ctx.fillStyle = palette.haloSoft;
        ctx.beginPath();
        ctx.arc(tipX, tipY, 64, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = palette.halo;
        ctx.beginPath();
        ctx.arc(tipX, tipY, 34, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
        ctx.beginPath();
        ctx.ellipse(tipX, tipY + 2, 22, 8, 0, 0, Math.PI * 2);
        ctx.fill();

        var angle = Math.asin(headR / (tipY - headCY));
        var startAngle = Math.PI - angle;
        var endAngle = angle;

        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.30)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 6;
        ctx.beginPath();
        ctx.arc(tipX, headCY, headR, startAngle, endAngle, false);
        ctx.lineTo(tipX, tipY);
        ctx.closePath();

        var grad = ctx.createLinearGradient(tipX, headCY - headR, tipX, tipY);
        grad.addColorStop(0, palette.pinTop);
        grad.addColorStop(1, palette.pin);
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.lineWidth = 7;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(tipX, headCY, 20, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = palette.pin;
        ctx.fillStyle = palette.pin;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        if (palette.symbol === '✓') {
          ctx.lineWidth = 5.5;
          ctx.beginPath();
          ctx.moveTo(tipX - 9, headCY + 1);
          ctx.lineTo(tipX - 2, headCY + 8);
          ctx.lineTo(tipX + 10, headCY - 6);
          ctx.stroke();
        } else {
          drawRoundedRect(ctx, tipX - 3.2, headCY - 12, 6.4, 15, 3.2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(tipX, headCY + 8.5, 3.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      function loadImage(src, timeoutMs) {
        return new Promise(function (resolve) {
          if (!src) { resolve(null); return; }
          var img = new Image();
          var settled = false;
          function done(res) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(res);
          }
          var timer = setTimeout(function () { done(null); }, timeoutMs);
          if (/^https?:\\/\\//i.test(src)) {
            img.crossOrigin = 'anonymous';
          }
          img.onload = function () { done(img); };
          img.onerror = function () { done(null); };
          img.src = src;
        });
      }

      function drawImageCover(ctx, img, x, y, w, h, photoTransform) {
        var iw = img.naturalWidth || img.width || 1;
        var ih = img.naturalHeight || img.height || 1;
        var imgRatio = iw / ih;
        var targetRatio = w / h;
        var baseW, baseH;
        if (imgRatio > targetRatio) {
          baseH = h;
          baseW = h * imgRatio;
        } else {
          baseW = w;
          baseH = w / imgRatio;
        }
        var pt = photoTransform || {};
        var zoom = Math.max(1, Math.min(3, Number(pt.zoom) || 1));
        var panNormX = Number(pt.panNormX) || 0;
        var panNormY = Number(pt.panNormY) || 0;
        var scaledW = baseW * zoom;
        var scaledH = baseH * zoom;
        var maxPanX = Math.max(0, (scaledW - w) / 2);
        var maxPanY = Math.max(0, (scaledH - h) / 2);
        var tx = Math.max(-maxPanX, Math.min(maxPanX, panNormX * w));
        var ty = Math.max(-maxPanY, Math.min(maxPanY, panNormY * h));
        var drawX = x + (w - scaledW) / 2 + tx;
        var drawY = y + (h - scaledH) / 2 + ty;
        ctx.drawImage(img, drawX, drawY, scaledW, scaledH);
      }

      function getPalette(statusKey) {
        if (statusKey === 'fixed') {
          return {
            pin: '#16A34A', pinTop: '#22C55E',
            halo: 'rgba(22, 163, 74, 0.28)', haloSoft: 'rgba(22, 163, 74, 0.14)',
            pillBg: '#DCFCE7', pillText: '#15803D',
            symbol: '✓', prefix: '✓ ', defaultLabel: 'Resolvido'
          };
        }
        if (statusKey === 'pending_review') {
          return {
            pin: '#D97706', pinTop: '#F59E0B',
            halo: 'rgba(217, 119, 6, 0.28)', haloSoft: 'rgba(217, 119, 6, 0.14)',
            pillBg: '#FEF3C7', pillText: '#92400E',
            symbol: '!', prefix: '⚠ ', defaultLabel: 'Revisão Solicitada'
          };
        }
        return {
          pin: '#DC2626', pinTop: '#EF4444',
          halo: 'rgba(220, 38, 38, 0.28)', haloSoft: 'rgba(220, 38, 38, 0.14)',
          pillBg: '#FEE2E2', pillText: '#B91C1C',
          symbol: '!', prefix: '⚠ ', defaultLabel: 'Em Aberto'
        };
      }

      function getSeverityPalette(severityKey) {
        if (severityKey === 'fixed' || severityKey === 'low') {
          return { bg: '#DCFCE7', text: '#15803D' };
        }
        if (severityKey === 'high') {
          return { bg: '#FEE2E2', text: '#B91C1C' };
        }
        return { bg: '#FEF3C7', text: '#92400E' };
      }

      (async function () {
        try {
          var data = ${safeJson};
          var W = 1080;
          var H = 1920;
          var canvas = document.getElementById('c');
          var ctx = canvas.getContext('2d');
          var palette = getPalette(data.statusKey);
          var sevPalette = getSeverityPalette(data.severityKey);
          var statusLabel = String(data.statusLabel || palette.defaultLabel);
          var lat = Number(data.latitude);
          var lng = Number(data.longitude);
          var hasCoords = isFinite(lat) && isFinite(lng);
          var address = String(data.address || 'Localização detectada por GPS');
          var comment = String(data.comment || '').replace(/^\\s+|\\s+$/g, '');
          var hasComment = Boolean(comment);
          var categoryLabel = String(data.categoryLabel || 'Buraco');
          var severityLabel = String(data.severityLabel || 'Gravidade Média');
          var authorLabel = String(data.authorLabel || 'Cidadão');
          var dateLabel = String(data.dateLabel || '');
          var confirmations = Number(data.confirmations) || 1;
          var confText = confirmations === 1 ? '1 confirmação' : confirmations + ' confirmações';
          var footerUrl = 'ernanemoraes.github.io/Olho-na-Via';
          var fontFamily = 'sans-serif';

          var modalX = 40;
          var modalW = W - modalX * 2;
          var modalPad = 24;
          var innerW = modalW - modalPad * 2;
          var cardGap = 18;
          var modalBottom = 1680;
          var handleBlockH = 44;
          var photoH = hasComment ? 404 : 476;

          ctx.font = '700 31px ' + fontFamily;
          var addrLines = wrapTextLines(ctx, address, innerW - 86, 2);
          var addrLineCount = Math.max(1, addrLines.length);
          var metaCardH = 24 + 44 + 18 + addrLineCount * 40 + 18 + 2 + 16 + 26 + 22;

          var quoteLines = [];
          var commentCardH = 0;
          if (hasComment) {
            ctx.font = '500 25px ' + fontFamily;
            quoteLines = wrapTextLines(ctx, '“' + comment + '”', innerW - 44, 3);
            commentCardH = 20 + quoteLines.length * 34 + 20;
          }

          var brandCardH = 76;
          var modalH =
            handleBlockH +
            photoH +
            cardGap +
            metaCardH +
            (hasComment ? cardGap + commentCardH : 0) +
            cardGap +
            brandCardH +
            modalPad;
          var modalY = Math.max(580, modalBottom - modalH);

          var pinX = W / 2;
          var pinY = Math.round(Math.max(450, Math.min(565, (324 + modalY) / 2 + 26)));

          ctx.fillStyle = '#EFECE6';
          ctx.fillRect(0, 0, W, H);

          ctx.strokeStyle = '#E2DDD3';
          ctx.lineWidth = 10;
          for (var gx = 90; gx < W; gx += 180) {
            ctx.beginPath();
            ctx.moveTo(gx, 0);
            ctx.lineTo(gx - 56, H);
            ctx.stroke();
          }
          for (var gy = 90; gy < H; gy += 160) {
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.lineTo(W, gy - 32);
            ctx.stroke();
          }

          if (hasCoords) {
            var zoom = 17;
            var n = Math.pow(2, zoom);
            var exactX = ((lng + 180) / 360) * n;
            var latRad = (lat * Math.PI) / 180;
            var exactY = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
            var baseTileX = Math.floor(exactX);
            var baseTileY = Math.floor(exactY);
            var tileDraw = 340;
            var jobs = [];

            for (var dx = -2; dx <= 2; dx++) {
              for (var dy = -2; dy <= 3; dy++) {
                var tx = ((baseTileX + dx) % n + n) % n;
                var ty = baseTileY + dy;
                if (ty < 0 || ty >= n) continue;
                var drawX = pinX + (baseTileX + dx - exactX) * tileDraw;
                var drawY = pinY + (baseTileY + dy - exactY) * tileDraw;
                if (drawX + tileDraw < 0 || drawX > W || drawY + tileDraw < 0 || drawY > H) continue;
                (function (ux, uy, px, py) {
                  var primaryUrl = 'https://tile.openstreetmap.org/' + zoom + '/' + ux + '/' + uy + '.png';
                  var fallbackUrl = 'https://a.tile.openstreetmap.fr/osmfr/' + zoom + '/' + ux + '/' + uy + '.png';
                  jobs.push(
                    loadImage(primaryUrl, 3500)
                      .then(function (img) { return img || loadImage(fallbackUrl, 3000); })
                      .then(function (img) { return { img: img, drawX: px, drawY: py }; })
                  );
                })(tx, ty, drawX, drawY);
              }
            }

            var tileResults = await Promise.all(jobs);
            for (var t = 0; t < tileResults.length; t++) {
              var tr = tileResults[t];
              if (tr && tr.img) {
                ctx.drawImage(tr.img, tr.drawX, tr.drawY, tileDraw, tileDraw);
              }
            }
          }

          var topScrim = ctx.createLinearGradient(0, 0, 0, 220);
          topScrim.addColorStop(0, 'rgba(15, 23, 42, 0.24)');
          topScrim.addColorStop(1, 'rgba(15, 23, 42, 0)');
          ctx.fillStyle = topScrim;
          ctx.fillRect(0, 0, W, 220);

          var bottomScrim = ctx.createLinearGradient(0, 1560, 0, H);
          bottomScrim.addColorStop(0, 'rgba(15, 23, 42, 0)');
          bottomScrim.addColorStop(1, 'rgba(15, 23, 42, 0.34)');
          ctx.fillStyle = bottomScrim;
          ctx.fillRect(0, 1560, W, H - 1560);

          drawMapPinMarker(ctx, pinX, pinY, palette);

          var ctaText = 'Confira este relato no Olho na Via!';
          ctx.font = '800 26px ' + fontFamily;
          var ctaBalloonH = 64;
          var ctaBalloonW = Math.min(720, ctx.measureText(ctaText).width + 96);
          var ctaBalloonX = Math.round((W - ctaBalloonW) / 2);
          var ctaBalloonY = 176;
          ctx.save();
          ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
          ctx.shadowBlur = 18;
          ctx.shadowOffsetY = 6;
          drawRoundedRect(ctx, ctaBalloonX, ctaBalloonY, ctaBalloonW, ctaBalloonH, 32);
          ctx.fillStyle = '#EFF6FF';
          ctx.fill();
          ctx.strokeStyle = '#BFDBFE';
          ctx.lineWidth = 2.5;
          ctx.stroke();

          var tailY = ctaBalloonY + ctaBalloonH;
          ctx.beginPath();
          ctx.moveTo(W / 2 - 11, tailY - 2);
          ctx.lineTo(W / 2, tailY + 10);
          ctx.lineTo(W / 2 + 11, tailY - 2);
          ctx.closePath();
          ctx.fillStyle = '#EFF6FF';
          ctx.fill();
          ctx.restore();

          ctx.beginPath();
          ctx.moveTo(W / 2 - 11, tailY - 1);
          ctx.lineTo(W / 2, tailY + 10);
          ctx.lineTo(W / 2 + 11, tailY - 1);
          ctx.strokeStyle = '#BFDBFE';
          ctx.lineWidth = 2.5;
          ctx.stroke();

          drawSmallPinIcon(ctx, ctaBalloonX + 38, ctaBalloonY + ctaBalloonH / 2, 28, '#1A73E8');
          ctx.fillStyle = '#1E3A8A';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.font = '800 26px ' + fontFamily;
          ctx.fillText(
            fitText(ctx, ctaText, ctaBalloonW - 88),
            ctaBalloonX + 64,
            ctaBalloonY + ctaBalloonH / 2 + 1
          );

          var pillH = 58;
          var pillY = 262;
          var pillDisplay = palette.prefix + statusLabel;
          ctx.font = '800 26px ' + fontFamily;
          var statusPillW = Math.min(540, ctx.measureText(pillDisplay).width + 48);
          ctx.save();
          ctx.shadowColor = 'rgba(15, 23, 42, 0.20)';
          ctx.shadowBlur = 16;
          ctx.shadowOffsetY = 4;
          drawRoundedRect(ctx, 44, pillY, statusPillW, pillH, 29);
          ctx.fillStyle = palette.pillBg;
          ctx.fill();
          ctx.restore();
          ctx.fillStyle = palette.pillText;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(fitText(ctx, pillDisplay, statusPillW - 40), 68, pillY + pillH / 2 + 1);

          ctx.save();
          ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
          ctx.shadowBlur = 34;
          ctx.shadowOffsetY = 12;
          drawRoundedRect(ctx, modalX, modalY, modalW, modalH, 42);
          ctx.fillStyle = '#F1F3F4';
          ctx.fill();
          ctx.restore();
          drawRoundedRect(ctx, modalX, modalY, modalW, modalH, 42);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.90)';
          ctx.lineWidth = 3;
          ctx.stroke();

          drawRoundedRect(ctx, W / 2 - 48, modalY + 17, 96, 10, 5);
          ctx.fillStyle = '#CBD5E1';
          ctx.fill();

          var innerX = modalX + modalPad;
          var cy = modalY + handleBlockH;

          var photoImg = data.photoUrl ? await loadImage(data.photoUrl, 5000) : null;
          if (!photoImg && data.fallbackPhotoUrl && data.fallbackPhotoUrl !== data.photoUrl) {
            photoImg = await loadImage(data.fallbackPhotoUrl, 4000);
          }

          ctx.save();
          drawRoundedRect(ctx, innerX, cy, innerW, photoH, 28);
          ctx.clip();
          if (photoImg) {
            drawImageCover(ctx, photoImg, innerX, cy, innerW, photoH, data.photoTransform);
          } else {
            ctx.fillStyle = '#E8EAED';
            ctx.fillRect(innerX, cy, innerW, photoH);
            ctx.fillStyle = '#5F6368';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = '600 28px ' + fontFamily;
            ctx.fillText('Foto indisponível', W / 2, cy + photoH / 2);
          }
          ctx.restore();

          drawRoundedRect(ctx, innerX, cy, innerW, photoH, 28);
          ctx.strokeStyle = '#DADCE0';
          ctx.lineWidth = 2;
          ctx.stroke();

          cy += photoH + cardGap;

          drawRoundedRect(ctx, innerX, cy, innerW, metaCardH, 28);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.strokeStyle = '#DADCE0';
          ctx.lineWidth = 2;
          ctx.stroke();

          var pillRowY = cy + 24;
          ctx.font = '700 22px ' + fontFamily;
          var catW = Math.min(400, ctx.measureText(categoryLabel).width + 40);
          drawRoundedRect(ctx, innerX + 24, pillRowY, catW, 44, 22);
          ctx.fillStyle = '#E8EAED';
          ctx.fill();
          ctx.fillStyle = '#202124';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(fitText(ctx, categoryLabel, catW - 32), innerX + 44, pillRowY + 23);

          var sevX = innerX + 24 + catW + 12;
          var sevW = Math.min(innerW - 48 - catW - 12, ctx.measureText(severityLabel).width + 40);
          if (sevW > 60) {
            drawRoundedRect(ctx, sevX, pillRowY, sevW, 44, 22);
            ctx.fillStyle = sevPalette.bg;
            ctx.fill();
            ctx.fillStyle = sevPalette.text;
            ctx.fillText(fitText(ctx, severityLabel, sevW - 32), sevX + 20, pillRowY + 23);
          }

          var addrY = pillRowY + 44 + 18;
          drawSmallPinIcon(ctx, innerX + 38, addrY + 18, 30, '#1A73E8');
          ctx.fillStyle = '#202124';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.font = '700 31px ' + fontFamily;
          for (var a = 0; a < addrLines.length; a++) {
            ctx.fillText(addrLines[a], innerX + 64, addrY + a * 40);
          }

          var divY = addrY + addrLineCount * 40 + 18;
          ctx.fillStyle = '#E8EAED';
          ctx.fillRect(innerX + 24, divY, innerW - 48, 2);

          var metaRowY = divY + 16;
          var metaLeft = dateLabel ? authorLabel + ' • ' + dateLabel : authorLabel;
          ctx.textBaseline = 'top';
          ctx.font = '600 23px ' + fontFamily;
          ctx.fillStyle = '#5F6368';
          ctx.textAlign = 'left';
          ctx.fillText(fitText(ctx, metaLeft, innerW - 280), innerX + 24, metaRowY);

          ctx.font = '700 23px ' + fontFamily;
          ctx.fillStyle = '#1A73E8';
          ctx.textAlign = 'right';
          ctx.fillText(confText, innerX + innerW - 24, metaRowY);

          cy += metaCardH + cardGap;

          if (hasComment) {
            drawRoundedRect(ctx, innerX, cy, innerW, commentCardH, 26);
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();
            ctx.strokeStyle = '#DADCE0';
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.fillStyle = '#334155';
            ctx.font = '500 25px ' + fontFamily;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            var qy = cy + 20;
            for (var q = 0; q < quoteLines.length; q++) {
              ctx.fillText(quoteLines[q], innerX + 22, qy);
              qy += 34;
            }
            cy += commentCardH + cardGap;
          }

          drawRoundedRect(ctx, innerX, cy, innerW, brandCardH, 26);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.strokeStyle = '#DADCE0';
          ctx.lineWidth = 2;
          ctx.stroke();

          var brandMidY = cy + brandCardH / 2;
          drawSmallPinIcon(ctx, innerX + 40, brandMidY, 30, '#1A73E8');
          ctx.fillStyle = '#202124';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.font = '800 26px ' + fontFamily;
          ctx.fillText('Olho na Via', innerX + 66, brandMidY + 1);

          ctx.fillStyle = '#1A73E8';
          ctx.textAlign = 'right';
          ctx.font = '700 23px ' + fontFamily;
          ctx.fillText(footerUrl, innerX + innerW - 26, brandMidY + 1);

          postResult(canvas.toDataURL('image/png', 1.0));
        } catch (e) {
          postResult('ERROR:' + (e && e.message ? e.message : 'render'));
        }
      })();
    })();
  </script>
</body>
</html>`;
}
