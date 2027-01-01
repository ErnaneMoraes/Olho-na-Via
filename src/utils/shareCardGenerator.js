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

function drawImageCover(ctx, img, x, y, w, h) {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const targetRatio = w / h;
  const imgRatio = iw / ih;
  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;
  if (imgRatio > targetRatio) {
    sw = ih * targetRatio;
    sx = (iw - sw) / 2;
  } else {
    sh = iw / targetRatio;
    sy = (ih - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

/**
 * Gera PNG 1080x1350 (4:5) no navegador para Opção 1 — Cartão Dividido Clássico (50/50 Limpo).
 */
export async function generateReportShareCardPngBlobWeb(reportData) {
  if (typeof document === 'undefined') return null;
  const W = 1080;
  const H = 1350;
  const mapH = 560;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const data = reportData || {};
  const palette = getReportStatusPalette(data.statusKey);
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

  // Base branca
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Metade superior: Mapa fallback
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, mapH);
  ctx.clip();
  ctx.fillStyle = '#EFECE6';
  ctx.fillRect(0, 0, W, mapH);

  // Malha sutil de vias atrás dos tiles
  ctx.strokeStyle = '#E2DDD3';
  ctx.lineWidth = 10;
  for (let gx = 90; gx < W; gx += 180) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx - 28, mapH);
    ctx.stroke();
  }
  for (let gy = 80; gy < mapH; gy += 140) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy - 22);
    ctx.stroke();
  }

  const pinX = W / 2;
  const pinY = mapH / 2 + 18;

  // Tiles reais OpenStreetMap zoom 17
  if (hasCoords) {
    const zoom = 17;
    const n = Math.pow(2, zoom);
    const exactX = ((lng + 180) / 360) * n;
    const latRad = (lat * Math.PI) / 180;
    const exactY =
      ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
    const baseTileX = Math.floor(exactX);
    const baseTileY = Math.floor(exactY);
    const tileDraw = 320;
    const jobs = [];

    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        const tx = ((baseTileX + dx) % n + n) % n;
        const ty = baseTileY + dy;
        if (ty < 0 || ty >= n) continue;
        const drawX = pinX + (baseTileX + dx - exactX) * tileDraw;
        const drawY = pinY + (baseTileY + dy - exactY) * tileDraw;
        if (drawX + tileDraw < 0 || drawX > W || drawY + tileDraw < 0 || drawY > mapH) continue;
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

  // Halo + Pino no ponto exato
  ctx.fillStyle = palette.halo;
  ctx.beginPath();
  ctx.arc(pinX, pinY, 54, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = palette.pin;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(pinX, pinY + 34);
  ctx.bezierCurveTo(pinX - 38, pinY + 2, pinX - 36, pinY - 46, pinX, pinY - 46);
  ctx.bezierCurveTo(pinX + 36, pinY - 46, pinX + 38, pinY + 2, pinX, pinY + 34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 32px ${fontFamily}`;
  ctx.fillText(palette.symbol, pinX, pinY - 12);

  // Pill de status no canto superior esquerdo (Em Aberto / Revisão Solicitada / Resolvido)
  const pillDisplay = `${palette.prefix}${statusLabel}`;
  ctx.font = `800 26px ${fontFamily}`;
  const statusPillW = Math.min(540, ctx.measureText(pillDisplay).width + 48);
  const pillH = 58;
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  drawRoundedRect(ctx, 32, 32, statusPillW, pillH, 29);
  ctx.fillStyle = palette.pillBg;
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = palette.pillText;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitText(ctx, pillDisplay, statusPillW - 40), 56, 32 + pillH / 2 + 1);

  // Pill da marca no canto superior direito
  const brandLabel = 'Olho na Via';
  ctx.font = `800 25px ${fontFamily}`;
  const brandW = ctx.measureText(brandLabel).width + 80;
  const brandX = W - 32 - brandW;
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  drawRoundedRect(ctx, brandX, 32, brandW, pillH, 29);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.fill();
  ctx.restore();
  drawSmallPinIcon(ctx, brandX + 34, 32 + pillH / 2, 28, '#1A73E8');
  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(brandLabel, brandX + 58, 32 + pillH / 2 + 1);
  ctx.restore();

  // Divisor fino
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(0, mapH, W, 4);

  // Metade inferior: Foto em alta qualidade
  const padX = 36;
  const contentW = W - padX * 2;
  const photoY = mapH + 34;
  const photoH = hasComment ? 404 : 528;

  let photoImg = null;
  if (data.photoUrl) {
    photoImg = await loadImageWithTimeoutWeb(data.photoUrl, 5000);
  }
  if (!photoImg && data.fallbackPhotoUrl && data.fallbackPhotoUrl !== data.photoUrl) {
    photoImg = await loadImageWithTimeoutWeb(data.fallbackPhotoUrl, 4000);
  }

  ctx.save();
  drawRoundedRect(ctx, padX, photoY, contentW, photoH, 28);
  ctx.clip();
  if (photoImg) {
    drawImageCover(ctx, photoImg, padX, photoY, contentW, photoH);
  } else {
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(padX, photoY, contentW, photoH);
    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 28px ${fontFamily}`;
    ctx.fillText('Foto indisponível', W / 2, photoY + photoH / 2);
  }

  // Pill de categoria + gravidade dentro da foto
  const catText = `${categoryLabel} • ${severityLabel}`;
  ctx.font = `700 22px ${fontFamily}`;
  const catPillW = Math.min(contentW - 44, ctx.measureText(catText).width + 40);
  const catPillH = 46;
  const catPillX = padX + 20;
  const catPillY = photoY + photoH - 20 - catPillH;
  drawRoundedRect(ctx, catPillX, catPillY, catPillW, catPillH, 23);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitText(ctx, catText, catPillW - 32), catPillX + 20, catPillY + catPillH / 2 + 1);
  ctx.restore();

  // Borda arredondada da foto
  drawRoundedRect(ctx, padX, photoY, contentW, photoH, 28);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Endereço geolocalizado
  let cursorY = photoY + photoH + 34;
  drawSmallPinIcon(ctx, padX + 14, cursorY + 14, 28, '#1A73E8');
  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `700 29px ${fontFamily}`;
  const addrLines = wrapTextLines(ctx, address, contentW - 42, 2);
  for (let a = 0; a < addrLines.length; a += 1) {
    ctx.fillText(addrLines[a], padX + 38, cursorY + a * 37);
  }
  cursorY += Math.max(1, addrLines.length) * 37 + 16;

  // Comentário opcional do autor ou linha simples de metadados
  const metaText = dateLabel ? `${authorLabel} • ${dateLabel}` : authorLabel;
  if (hasComment) {
    ctx.font = `500 24px ${fontFamily}`;
    const maxQuoteW = contentW - 44;
    const quoteLines = wrapTextLines(ctx, `“${comment}”`, maxQuoteW, 3);
    const boxH = 18 + quoteLines.length * 32 + 12 + 24 + 18;
    const maxBoxH = Math.max(88, 1244 - cursorY);
    const finalBoxH = Math.min(boxH, maxBoxH);

    drawRoundedRect(ctx, padX, cursorY, contentW, finalBoxH, 20);
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.font = `500 24px ${fontFamily}`;
    ctx.textBaseline = 'top';
    let qy = cursorY + 16;
    for (let q = 0; q < quoteLines.length; q += 1) {
      if (qy + 30 > cursorY + finalBoxH - 34) break;
      ctx.fillText(quoteLines[q], padX + 22, qy);
      qy += 32;
    }

    ctx.fillStyle = '#64748B';
    ctx.font = `600 21px ${fontFamily}`;
    ctx.textBaseline = 'bottom';
    ctx.fillText(fitText(ctx, `— ${metaText}`, maxQuoteW), padX + 22, cursorY + finalBoxH - 15);
  } else {
    ctx.fillStyle = '#64748B';
    ctx.font = `600 23px ${fontFamily}`;
    ctx.textBaseline = 'top';
    ctx.fillText(fitText(ctx, metaText, contentW - 42), padX + 38, cursorY);
  }

  // Rodapé fixo
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(padX, 1264, contentW, 2);

  ctx.textBaseline = 'middle';
  ctx.font = `600 23px ${fontFamily}`;
  ctx.fillStyle = '#64748B';
  ctx.textAlign = 'left';
  ctx.fillText(confText, padX, 1306);

  ctx.font = `700 23px ${fontFamily}`;
  ctx.fillStyle = '#1A73E8';
  ctx.textAlign = 'right';
  ctx.fillText(footerUrl, W - padX, 1306);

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
 * o cartão de relato Opção 1 (1080x1350) em Canvas 2D dentro do WebView nativo.
 */
export function buildReportShareCardHtml(reportData) {
  const safeJson = JSON.stringify(reportData || {}).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:0;background:transparent;">
  <canvas id="c" width="1080" height="1350"></canvas>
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

      function drawImageCover(ctx, img, x, y, w, h) {
        var iw = img.naturalWidth || img.width || 1;
        var ih = img.naturalHeight || img.height || 1;
        var targetRatio = w / h;
        var imgRatio = iw / ih;
        var sx = 0, sy = 0, sw = iw, sh = ih;
        if (imgRatio > targetRatio) {
          sw = ih * targetRatio;
          sx = (iw - sw) / 2;
        } else {
          sh = iw / targetRatio;
          sy = (ih - sh) / 2;
        }
        ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
      }

      function getPalette(statusKey) {
        if (statusKey === 'fixed') {
          return {
            pin: '#16A34A', halo: 'rgba(22, 163, 74, 0.28)',
            pillBg: '#DCFCE7', pillText: '#15803D',
            symbol: '✓', prefix: '✓ ', defaultLabel: 'Resolvido'
          };
        }
        if (statusKey === 'pending_review') {
          return {
            pin: '#D97706', halo: 'rgba(217, 119, 6, 0.28)',
            pillBg: '#FEF3C7', pillText: '#92400E',
            symbol: '!', prefix: '⚠ ', defaultLabel: 'Revisão Solicitada'
          };
        }
        return {
          pin: '#DC2626', halo: 'rgba(220, 38, 38, 0.28)',
          pillBg: '#FEE2E2', pillText: '#B91C1C',
          symbol: '!', prefix: '⚠ ', defaultLabel: 'Em Aberto'
        };
      }

      (async function () {
        try {
          var data = ${safeJson};
          var W = 1080;
          var H = 1350;
          var mapH = 560;
          var canvas = document.getElementById('c');
          var ctx = canvas.getContext('2d');
          var palette = getPalette(data.statusKey);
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

          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, W, H);

          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, W, mapH);
          ctx.clip();
          ctx.fillStyle = '#EFECE6';
          ctx.fillRect(0, 0, W, mapH);

          ctx.strokeStyle = '#E2DDD3';
          ctx.lineWidth = 10;
          for (var gx = 90; gx < W; gx += 180) {
            ctx.beginPath();
            ctx.moveTo(gx, 0);
            ctx.lineTo(gx - 28, mapH);
            ctx.stroke();
          }
          for (var gy = 80; gy < mapH; gy += 140) {
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.lineTo(W, gy - 22);
            ctx.stroke();
          }

          var pinX = W / 2;
          var pinY = mapH / 2 + 18;

          if (hasCoords) {
            var zoom = 17;
            var n = Math.pow(2, zoom);
            var exactX = ((lng + 180) / 360) * n;
            var latRad = (lat * Math.PI) / 180;
            var exactY = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
            var baseTileX = Math.floor(exactX);
            var baseTileY = Math.floor(exactY);
            var tileDraw = 320;
            var jobs = [];

            for (var dx = -2; dx <= 2; dx++) {
              for (var dy = -1; dy <= 1; dy++) {
                var tx = ((baseTileX + dx) % n + n) % n;
                var ty = baseTileY + dy;
                if (ty < 0 || ty >= n) continue;
                var drawX = pinX + (baseTileX + dx - exactX) * tileDraw;
                var drawY = pinY + (baseTileY + dy - exactY) * tileDraw;
                if (drawX + tileDraw < 0 || drawX > W || drawY + tileDraw < 0 || drawY > mapH) continue;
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

          ctx.fillStyle = palette.halo;
          ctx.beginPath();
          ctx.arc(pinX, pinY, 54, 0, Math.PI * 2);
          ctx.fill();

          ctx.save();
          ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
          ctx.shadowBlur = 16;
          ctx.shadowOffsetY = 6;
          ctx.fillStyle = palette.pin;
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(pinX, pinY + 34);
          ctx.bezierCurveTo(pinX - 38, pinY + 2, pinX - 36, pinY - 46, pinX, pinY - 46);
          ctx.bezierCurveTo(pinX + 36, pinY - 46, pinX + 38, pinY + 2, pinX, pinY + 34);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = '800 32px ' + fontFamily;
          ctx.fillText(palette.symbol, pinX, pinY - 12);

          var pillDisplay = palette.prefix + statusLabel;
          ctx.font = '800 26px ' + fontFamily;
          var statusPillW = Math.min(540, ctx.measureText(pillDisplay).width + 48);
          var pillH = 58;
          ctx.save();
          ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
          ctx.shadowBlur = 14;
          ctx.shadowOffsetY = 4;
          drawRoundedRect(ctx, 32, 32, statusPillW, pillH, 29);
          ctx.fillStyle = palette.pillBg;
          ctx.fill();
          ctx.restore();
          ctx.fillStyle = palette.pillText;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(fitText(ctx, pillDisplay, statusPillW - 40), 56, 32 + pillH / 2 + 1);

          var brandLabel = 'Olho na Via';
          ctx.font = '800 25px ' + fontFamily;
          var brandW = ctx.measureText(brandLabel).width + 80;
          var brandX = W - 32 - brandW;
          ctx.save();
          ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
          ctx.shadowBlur = 14;
          ctx.shadowOffsetY = 4;
          drawRoundedRect(ctx, brandX, 32, brandW, pillH, 29);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
          ctx.fill();
          ctx.restore();
          drawSmallPinIcon(ctx, brandX + 34, 32 + pillH / 2, 28, '#1A73E8');
          ctx.fillStyle = '#0F172A';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(brandLabel, brandX + 58, 32 + pillH / 2 + 1);
          ctx.restore();

          ctx.fillStyle = '#E2E8F0';
          ctx.fillRect(0, mapH, W, 4);

          var padX = 36;
          var contentW = W - padX * 2;
          var photoY = mapH + 34;
          var photoH = hasComment ? 404 : 528;

          var photoImg = data.photoUrl ? await loadImage(data.photoUrl, 5000) : null;
          if (!photoImg && data.fallbackPhotoUrl && data.fallbackPhotoUrl !== data.photoUrl) {
            photoImg = await loadImage(data.fallbackPhotoUrl, 4000);
          }

          ctx.save();
          drawRoundedRect(ctx, padX, photoY, contentW, photoH, 28);
          ctx.clip();
          if (photoImg) {
            drawImageCover(ctx, photoImg, padX, photoY, contentW, photoH);
          } else {
            ctx.fillStyle = '#F1F5F9';
            ctx.fillRect(padX, photoY, contentW, photoH);
            ctx.fillStyle = '#64748B';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = '600 28px ' + fontFamily;
            ctx.fillText('Foto indisponível', W / 2, photoY + photoH / 2);
          }

          var catText = categoryLabel + ' • ' + severityLabel;
          ctx.font = '700 22px ' + fontFamily;
          var catPillW = Math.min(contentW - 44, ctx.measureText(catText).width + 40);
          var catPillH = 46;
          var catPillX = padX + 20;
          var catPillY = photoY + photoH - 20 - catPillH;
          drawRoundedRect(ctx, catPillX, catPillY, catPillW, catPillH, 23);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(fitText(ctx, catText, catPillW - 32), catPillX + 20, catPillY + catPillH / 2 + 1);
          ctx.restore();

          drawRoundedRect(ctx, padX, photoY, contentW, photoH, 28);
          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 2;
          ctx.stroke();

          var cursorY = photoY + photoH + 34;
          drawSmallPinIcon(ctx, padX + 14, cursorY + 14, 28, '#1A73E8');
          ctx.fillStyle = '#0F172A';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.font = '700 29px ' + fontFamily;
          var addrLines = wrapTextLines(ctx, address, contentW - 42, 2);
          for (var a = 0; a < addrLines.length; a++) {
            ctx.fillText(addrLines[a], padX + 38, cursorY + a * 37);
          }
          cursorY += Math.max(1, addrLines.length) * 37 + 16;

          var metaText = dateLabel ? authorLabel + ' • ' + dateLabel : authorLabel;
          if (hasComment) {
            ctx.font = '500 24px ' + fontFamily;
            var maxQuoteW = contentW - 44;
            var quoteLines = wrapTextLines(ctx, '“' + comment + '”', maxQuoteW, 3);
            var boxH = 18 + quoteLines.length * 32 + 12 + 24 + 18;
            var maxBoxH = Math.max(88, 1244 - cursorY);
            var finalBoxH = Math.min(boxH, maxBoxH);

            drawRoundedRect(ctx, padX, cursorY, contentW, finalBoxH, 20);
            ctx.fillStyle = '#F8FAFC';
            ctx.fill();
            ctx.strokeStyle = '#E2E8F0';
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.fillStyle = '#334155';
            ctx.font = '500 24px ' + fontFamily;
            ctx.textBaseline = 'top';
            var qy = cursorY + 16;
            for (var q = 0; q < quoteLines.length; q++) {
              if (qy + 30 > cursorY + finalBoxH - 34) break;
              ctx.fillText(quoteLines[q], padX + 22, qy);
              qy += 32;
            }

            ctx.fillStyle = '#64748B';
            ctx.font = '600 21px ' + fontFamily;
            ctx.textBaseline = 'bottom';
            ctx.fillText(fitText(ctx, '— ' + metaText, maxQuoteW), padX + 22, cursorY + finalBoxH - 15);
          } else {
            ctx.fillStyle = '#64748B';
            ctx.font = '600 23px ' + fontFamily;
            ctx.textBaseline = 'top';
            ctx.fillText(fitText(ctx, metaText, contentW - 42), padX + 38, cursorY);
          }

          ctx.fillStyle = '#F1F5F9';
          ctx.fillRect(padX, 1264, contentW, 2);

          ctx.textBaseline = 'middle';
          ctx.font = '600 23px ' + fontFamily;
          ctx.fillStyle = '#64748B';
          ctx.textAlign = 'left';
          ctx.fillText(confText, padX, 1306);

          ctx.font = '700 23px ' + fontFamily;
          ctx.fillStyle = '#1A73E8';
          ctx.textAlign = 'right';
          ctx.fillText(footerUrl, W - padX, 1306);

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
