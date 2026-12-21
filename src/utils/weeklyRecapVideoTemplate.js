/**
 * Gera o HTML autocontido do player interativo 9:16 (1080x1920) e exportador
 * sob demanda via HTML5 Canvas + MediaRecorder (Web e WebView Android).
 *
 * Arquitetura de áudio já preparada via `data.audioConfig` para futura trilha/TTS.
 */
export function buildWeeklyRecapVideoHtml(data) {
  const safeJson = JSON.stringify(data || {}).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      background: #0b1220;
      overflow: hidden;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      user-select: none;
      -webkit-user-select: none;
    }
    .stage {
      position: relative;
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    canvas {
      width: 100%;
      height: 100%;
      max-width: 100vw;
      max-height: 100vh;
      object-fit: contain;
      border-radius: 16px;
      background: #0f172a;
      box-shadow: 0 18px 48px rgba(0, 0, 0, 0.55);
      cursor: pointer;
      display: block;
    }
    .hud {
      position: absolute;
      bottom: 12px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      gap: 8px;
      z-index: 10;
    }
    .hud button {
      background: rgba(15, 23, 42, 0.78);
      color: #f8fafc;
      border: 1px solid rgba(255, 255, 255, 0.22);
      border-radius: 999px;
      padding: 6px 12px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      backdrop-filter: blur(6px);
    }
  </style>
</head>
<body>
  <div class="stage">
    <canvas id="recapCanvas" width="1080" height="1920"></canvas>
    <div class="hud" id="hudControls">
      <button id="btnPlayPause" type="button">Pausar</button>
      <button id="btnRestart" type="button">Reiniciar</button>
      <button id="btnMute" type="button">Som: Mudo</button>
    </div>
  </div>

  <script>
    (function () {
      const DATA = ${safeJson};
      const W = 1080;
      const H = 1920;
      const canvas = document.getElementById('recapCanvas');
      const ctx = canvas.getContext('2d');
      const btnPlayPause = document.getElementById('btnPlayPause');
      const btnRestart = document.getElementById('btnRestart');
      const btnMute = document.getElementById('btnMute');
      const hudControls = document.getElementById('hudControls');

      const spots = Array.isArray(DATA.spots) ? DATA.spots : [];
      const topNeighborhoods = Array.isArray(DATA.topNeighborhoods) ? DATA.topNeighborhoods : [];
      const hasHotspots = Boolean(DATA.mostAffectedCity || topNeighborhoods.length > 0);
      const INTRO_MS = 3000;
      const SPOT_MS = 2600;
      const STATS_MS = 3400;
      const HOTSPOTS_MS = hasHotspots ? 3400 : 0;
      const OUTRO_MS = 2400;
      const SPOTS_TOTAL_MS = spots.length * SPOT_MS;
      const TOTAL_MS = INTRO_MS + SPOTS_TOTAL_MS + STATS_MS + HOTSPOTS_MS + OUTRO_MS;

      const tileCache = new Map();
      const photoCache = new Map();

      function postToHost(payload) {
        try {
          if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
            window.ReactNativeWebView.postMessage(JSON.stringify(payload));
          } else if (window.parent && window.parent !== window) {
            window.parent.postMessage(payload, '*');
          }
        } catch (_e) {}
      }

      function easeInOutCubic(t) {
        const x = Math.max(0, Math.min(1, t));
        return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
      }

      function easeOutCubic(t) {
        const x = Math.max(0, Math.min(1, t));
        return 1 - Math.pow(1 - x, 3);
      }

      function latLngToWorldPx(lat, lng, zoom) {
        const scale = 256 * Math.pow(2, zoom);
        const x = ((lng + 180) / 360) * scale;
        const sinLat = Math.sin((lat * Math.PI) / 180);
        const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
        return { x, y };
      }

      function getTileImage(z, x, y) {
        const n = Math.pow(2, z);
        const wrapX = ((x % n) + n) % n;
        if (y < 0 || y >= n) return null;
        const key = z + '/' + wrapX + '/' + y;
        if (tileCache.has(key)) return tileCache.get(key);
        const img = new Image();
        img.crossOrigin = 'anonymous';
        const entry = { img, loaded: false, failed: false };
        img.onload = function () { entry.loaded = true; };
        img.onerror = function () {
          if (!entry.triedFallback) {
            entry.triedFallback = true;
            img.src = 'https://a.tile.openstreetmap.fr/osmfr/' + z + '/' + wrapX + '/' + y + '.png';
            return;
          }
          entry.failed = true;
        };
        img.src = 'https://tile.openstreetmap.org/' + z + '/' + wrapX + '/' + y + '.png';
        tileCache.set(key, entry);
        return entry;
      }

      function preloadPhoto(url) {
        if (!url) return null;
        if (photoCache.has(url)) return photoCache.get(url);
        const img = new Image();
        img.crossOrigin = 'anonymous';
        const entry = { img, loaded: false, failed: false };
        img.onload = function () { entry.loaded = true; };
        img.onerror = function () { entry.failed = true; };
        img.src = url;
        photoCache.set(url, entry);
        return entry;
      }

      function preloadAllAssets() {
        const promises = [];
        const zoom = 15;
        spots.forEach(function (sp) {
          if (sp.photoUrl) {
            const pEntry = preloadPhoto(sp.photoUrl);
            if (pEntry && !pEntry.loaded && !pEntry.failed) {
              promises.push(new Promise(function (res) {
                pEntry.img.addEventListener('load', res, { once: true });
                pEntry.img.addEventListener('error', res, { once: true });
                setTimeout(res, 3500);
              }));
            }
          }
          const world = latLngToWorldPx(sp.latitude, sp.longitude, zoom);
          const cx = Math.floor(world.x / 256);
          const cy = Math.floor(world.y / 256);
          for (let dx = -2; dx <= 2; dx++) {
            for (let dy = -3; dy <= 3; dy++) {
              const tEntry = getTileImage(zoom, cx + dx, cy + dy);
              if (tEntry && !tEntry.loaded && !tEntry.failed) {
                promises.push(new Promise(function (res) {
                  tEntry.img.addEventListener('load', res, { once: true });
                  tEntry.img.addEventListener('error', res, { once: true });
                  setTimeout(res, 3000);
                }));
              }
            }
          }
        });
        return Promise.all(promises);
      }

      spots.forEach(function (s) {
        if (s.photoUrl) preloadPhoto(s.photoUrl);
      });

      const centroid = spots.length > 0
        ? {
            lat: spots.reduce(function (a, b) { return a + b.latitude; }, 0) / spots.length,
            lng: spots.reduce(function (a, b) { return a + b.longitude; }, 0) / spots.length,
          }
        : { lat: -19.4658, lng: -42.5367 };

      function drawRoundedRect(x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
      }

      function drawWrappedText(text, x, y, maxWidth, lineHeight, maxLines) {
        const words = String(text || '').split(/\s+/);
        let line = '';
        let linesDrawn = 0;
        for (let i = 0; i < words.length; i++) {
          const testLine = line ? line + ' ' + words[i] : words[i];
          if (ctx.measureText(testLine).width > maxWidth && line) {
            linesDrawn++;
            if (maxLines && linesDrawn >= maxLines) {
              ctx.fillText(line + '...', x, y);
              return;
            }
            ctx.fillText(line, x, y);
            y += lineHeight;
            line = words[i];
          } else {
            line = testLine;
          }
        }
        if (line) ctx.fillText(line, x, y);
      }

      function drawMapBackground(centerLat, centerLng, zoom, extraScale, targetY) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, W, H);

        const worldCenter = latLngToWorldPx(centerLat, centerLng, zoom);
        const s = extraScale || 1;
        const anchorY = typeof targetY === 'number' ? targetY : H / 2;
        ctx.save();
        ctx.translate(W / 2, anchorY);
        ctx.scale(s, s);

        const halfW = W / (2 * s) + 256;
        const halfTop = anchorY / s + 256;
        const halfBottom = (H - anchorY) / s + 256;
        const minTx = Math.floor((worldCenter.x - halfW) / 256);
        const maxTx = Math.floor((worldCenter.x + halfW) / 256);
        const minTy = Math.floor((worldCenter.y - halfTop) / 256);
        const maxTy = Math.floor((worldCenter.y + halfBottom) / 256);

        for (let tx = minTx; tx <= maxTx; tx++) {
          for (let ty = minTy; ty <= maxTy; ty++) {
            const tile = getTileImage(zoom, tx, ty);
            const drawX = tx * 256 - worldCenter.x;
            const drawY = ty * 256 - worldCenter.y;
            if (tile && tile.loaded && !tile.failed) {
              ctx.drawImage(tile.img, drawX, drawY, 256.5, 256.5);
            } else {
              ctx.fillStyle = '#1e293b';
              ctx.fillRect(drawX, drawY, 256, 256);
              ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
              ctx.lineWidth = 1;
              ctx.strokeRect(drawX, drawY, 256, 256);
            }
          }
        }

        // Rota tracejada entre os pontos do usuário
        if (spots.length > 1) {
          ctx.beginPath();
          spots.forEach(function (sp, idx) {
            const wp = latLngToWorldPx(sp.latitude, sp.longitude, zoom);
            const px = wp.x - worldCenter.x;
            const py = wp.y - worldCenter.y;
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.strokeStyle = 'rgba(26, 115, 232, 0.72)';
          ctx.lineWidth = 6;
          ctx.setLineDash([14, 10]);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Pinos no mapa
        spots.forEach(function (sp) {
          const wp = latLngToWorldPx(sp.latitude, sp.longitude, zoom);
          const px = wp.x - worldCenter.x;
          const py = wp.y - worldCenter.y;
          ctx.beginPath();
          ctx.arc(px, py, 20, 0, Math.PI * 2);
          ctx.fillStyle = sp.status === 'fixed' ? '#16A34A' : '#DC2626';
          ctx.fill();
          ctx.lineWidth = 5;
          ctx.strokeStyle = '#FFFFFF';
          ctx.stroke();
        });

        ctx.restore();
      }

      function drawStoriesProgressBar(elapsedMs) {
        const segments = [];
        segments.push({ start: 0, dur: INTRO_MS });
        spots.forEach(function (_s, idx) {
          segments.push({ start: INTRO_MS + idx * SPOT_MS, dur: SPOT_MS });
        });
        segments.push({ start: INTRO_MS + SPOTS_TOTAL_MS, dur: STATS_MS });
        if (HOTSPOTS_MS > 0) {
          segments.push({ start: INTRO_MS + SPOTS_TOTAL_MS + STATS_MS, dur: HOTSPOTS_MS });
        }
        segments.push({
          start: INTRO_MS + SPOTS_TOTAL_MS + STATS_MS + HOTSPOTS_MS,
          dur: OUTRO_MS,
        });

        const padX = 48;
        const gap = 10;
        const totalW = W - padX * 2;
        const segW = (totalW - gap * (segments.length - 1)) / segments.length;

        segments.forEach(function (seg, idx) {
          const x = padX + idx * (segW + gap);
          const y = 52;
          const pct = Math.max(0, Math.min(1, (elapsedMs - seg.start) / seg.dur));
          drawRoundedRect(x, y, segW, 8, 4);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
          ctx.fill();
          if (pct > 0) {
            drawRoundedRect(x, y, Math.max(8, segW * pct), 8, 4);
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();
          }
        });
      }

      function drawHeaderWatermark() {
        drawRoundedRect(48, 84, 330, 58, 29);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#60A5FA';
        ctx.beginPath();
        ctx.arc(84, 113, 12, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 26px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('OLHO NA VIA', 110, 114);
      }

      function renderFrame(elapsedMs) {
        const clamped = Math.max(0, Math.min(TOTAL_MS, elapsedMs));

        // 1. Cena de Abertura
        if (clamped < INTRO_MS) {
          const p = easeOutCubic(clamped / INTRO_MS);
          drawMapBackground(centroid.lat, centroid.lng, 15, 1.0 + 0.14 * p);

          const grad = ctx.createLinearGradient(0, 0, 0, H);
          grad.addColorStop(0, 'rgba(15, 23, 42, 0.55)');
          grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.35)');
          grad.addColorStop(1, 'rgba(15, 23, 42, 0.92)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, W, H);

          const cardY = 660 + (1 - p) * 50;
          ctx.save();
          ctx.globalAlpha = Math.min(1, p * 1.4);

          drawRoundedRect(72, cardY, W - 144, 580, 40);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(96, 165, 250, 0.45)';
          ctx.lineWidth = 3;
          ctx.stroke();

          ctx.textAlign = 'center';
          ctx.fillStyle = '#93C5FD';
          ctx.font = '700 28px sans-serif';
          ctx.fillText('RESUMO DA SEMANA', W / 2, cardY + 95);

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 58px sans-serif';
          ctx.fillText(String(DATA.displayName || 'Cidadão').slice(0, 22), W / 2, cardY + 185);

          ctx.fillStyle = '#CBD5E1';
          ctx.font = '600 32px sans-serif';
          ctx.fillText((DATA.cityName || 'Sua Cidade') + ' • ' + (DATA.rangeLabel || ''), W / 2, cardY + 255);

          drawRoundedRect(W / 2 - 220, cardY + 335, 440, 120, 28);
          ctx.fillStyle = 'rgba(26, 115, 232, 0.25)';
          ctx.fill();
          ctx.strokeStyle = '#3B82F6';
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.fillStyle = '#FBBF24';
          ctx.font = '800 44px sans-serif';
          const rankTxt = DATA.rank ? '#' + DATA.rank + 'º Lugar' : 'Colaborador Ativo';
          ctx.fillText(rankTxt, W / 2, cardY + 382);

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 28px sans-serif';
          ctx.fillText((DATA.totalPoints || 0) + ' pontos acumulados', W / 2, cardY + 428);

          ctx.restore();
        }
        // 2. Tour pelos pontos e fotos no mapa
        else if (clamped < INTRO_MS + SPOTS_TOTAL_MS && spots.length > 0) {
          const rel = clamped - INTRO_MS;
          const idx = Math.min(spots.length - 1, Math.floor(rel / SPOT_MS));
          const localP = (rel - idx * SPOT_MS) / SPOT_MS;
          const curr = spots[idx];
          const prev = idx > 0 ? spots[idx - 1] : centroid;
          const prevLat = prev.latitude !== undefined ? prev.latitude : prev.lat;
          const prevLng = prev.longitude !== undefined ? prev.longitude : prev.lng;

          const moveP = easeInOutCubic(Math.min(1, localP / 0.38));
          const camLat = prevLat + (curr.latitude - prevLat) * moveP;
          const camLng = prevLng + (curr.longitude - prevLng) * moveP;
          const mapTargetY = Math.round(H * 0.27);

          drawMapBackground(camLat, camLng, 15, 1.15, mapTargetY);

          // Destaque pulsante no pino ativo centralizado na metade superior do mapa
          const worldCenter = latLngToWorldPx(camLat, camLng, 15);
          const wp = latLngToWorldPx(curr.latitude, curr.longitude, 15);
          const px = W / 2 + (wp.x - worldCenter.x) * 1.15;
          const py = mapTargetY + (wp.y - worldCenter.y) * 1.15;
          const pulse = 26 + Math.sin(localP * Math.PI * 4) * 10;
          ctx.beginPath();
          ctx.arc(px, py, pulse, 0, Math.PI * 2);
          ctx.strokeStyle = curr.status === 'fixed' ? 'rgba(22, 163, 74, 0.85)' : 'rgba(220, 38, 38, 0.85)';
          ctx.lineWidth = 6;
          ctx.stroke();

          // Gradiente inferior para o cartão da foto (mantendo a metade superior do mapa limpa)
          const grad = ctx.createLinearGradient(0, 820, 0, H);
          grad.addColorStop(0, 'rgba(15, 23, 42, 0)');
          grad.addColorStop(0.32, 'rgba(15, 23, 42, 0.72)');
          grad.addColorStop(1, 'rgba(15, 23, 42, 0.96)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 820, W, H - 820);

          const cardAlpha = easeOutCubic(Math.min(1, localP / 0.25));
          const cardX = 64;
          const cardW = W - 128;
          const cardY = 920 + (1 - cardAlpha) * 40;
          const cardH = 850;

          ctx.save();
          ctx.globalAlpha = cardAlpha;

          drawRoundedRect(cardX, cardY, cardW, cardH, 36);
          ctx.fillStyle = '#0F172A';
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
          ctx.lineWidth = 3;
          ctx.stroke();

          // Área da foto com Ken Burns
          const photoX = cardX + 24;
          const photoY = cardY + 24;
          const photoW = cardW - 48;
          const photoH = 610;
          ctx.save();
          drawRoundedRect(photoX, photoY, photoW, photoH, 26);
          ctx.clip();

          const photoEntry = curr.photoUrl ? photoCache.get(curr.photoUrl) : null;
          if (photoEntry && photoEntry.loaded && !photoEntry.failed) {
            const img = photoEntry.img;
            const kbScale = 1.0 + 0.08 * localP;
            const ratio = Math.max(photoW / img.width, photoH / img.height) * kbScale;
            const dw = img.width * ratio;
            const dh = img.height * ratio;
            ctx.drawImage(img, photoX + (photoW - dw) / 2, photoY + (photoH - dh) / 2, dw, dh);
          } else {
            ctx.fillStyle = '#1E293B';
            ctx.fillRect(photoX, photoY, photoW, photoH);
            ctx.fillStyle = '#94A3B8';
            ctx.font = '700 30px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Registro no Mapa', photoX + photoW / 2, photoY + photoH / 2);
          }
          ctx.restore();

          // Selo de tipo + data
          drawRoundedRect(photoX + 20, photoY + 20, 320, 52, 26);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 24px sans-serif';
          ctx.textAlign = 'left';
          const kindLabel = (curr.kind === 'verification' ? 'Verificação' : 'Novo Registro') + (curr.dateLabel ? ' • ' + curr.dateLabel : '');
          ctx.fillText(kindLabel, photoX + 42, photoY + 47);

          // Selo de status
          const isFixed = curr.status === 'fixed';
          drawRoundedRect(photoX + photoW - 230, photoY + 20, 210, 52, 26);
          ctx.fillStyle = isFixed ? '#16A34A' : '#DC2626';
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 24px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(isFixed ? 'Resolvido' : 'Em Aberto', photoX + photoW - 125, photoY + 47);

          // Endereço
          ctx.fillStyle = '#93C5FD';
          ctx.font = '700 24px sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText('LOCAL DA OCORRÊNCIA (' + (idx + 1) + '/' + spots.length + ')', cardX + 36, cardY + 690);

          ctx.fillStyle = '#F8FAFC';
          ctx.font = '700 34px sans-serif';
          drawWrappedText(curr.streetAddress || 'Via monitorada', cardX + 36, cardY + 745, cardW - 72, 44, 2);

          ctx.restore();
        }
        // 3. Cena de Métricas / Impacto
        else if (clamped < INTRO_MS + SPOTS_TOTAL_MS + STATS_MS) {
          const rel = clamped - (INTRO_MS + SPOTS_TOTAL_MS);
          const p = easeOutCubic(Math.min(1, rel / 900));
          drawMapBackground(centroid.lat, centroid.lng, 14, 1.0);

          ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
          ctx.fillRect(0, 0, W, H);

          const boxY = 480 + (1 - p) * 40;
          ctx.save();
          ctx.globalAlpha = p;

          ctx.textAlign = 'center';
          ctx.fillStyle = '#60A5FA';
          ctx.font = '800 30px sans-serif';
          ctx.fillText('SEU IMPACTO NA SEMANA', W / 2, boxY);

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 52px sans-serif';
          ctx.fillText(String(DATA.displayName || 'Cidadão').slice(0, 22), W / 2, boxY + 74);

          const metrics = [
            { label: 'Novos Relatos', val: Math.round((DATA.reportsCount || 0) * p), color: '#EF4444' },
            { label: 'Verificações', val: Math.round((DATA.verificationsCount || 0) * p), color: '#22C55E' },
            { label: 'Comentários', val: Math.round((DATA.commentsCount || 0) * p), color: '#38BDF8' },
            { label: 'Pontos na Semana', val: Math.round((DATA.totalPoints || 0) * p), color: '#FBBF24' },
          ];

          metrics.forEach(function (m, i) {
            const col = i % 2;
            const row = Math.floor(i / 2);
            const mw = 430;
            const mh = 250;
            const mx = 86 + col * (mw + 48);
            const my = boxY + 170 + row * (mh + 40);

            drawRoundedRect(mx, my, mw, mh, 32);
            ctx.fillStyle = 'rgba(30, 41, 59, 0.92)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.fillStyle = m.color;
            ctx.font = '800 84px sans-serif';
            ctx.fillText(String(m.val), mx + mw / 2, my + 112);

            ctx.fillStyle = '#CBD5E1';
            ctx.font = '700 28px sans-serif';
            ctx.fillText(m.label, mx + mw / 2, my + 188);
          });

          ctx.restore();
        }
        // 4. Cidade e Bairros mais afetados
        else if (HOTSPOTS_MS > 0 && clamped < INTRO_MS + SPOTS_TOTAL_MS + STATS_MS + HOTSPOTS_MS) {
          const rel = clamped - (INTRO_MS + SPOTS_TOTAL_MS + STATS_MS);
          const p = easeOutCubic(Math.min(1, rel / 850));
          drawMapBackground(centroid.lat, centroid.lng, 13, 1.04);

          ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
          ctx.fillRect(0, 0, W, H);

          const topY = 390 + (1 - p) * 36;
          ctx.save();
          ctx.globalAlpha = p;

          ctx.textAlign = 'center';
          ctx.fillStyle = '#FBBF24';
          ctx.font = '800 30px sans-serif';
          ctx.fillText('SEUS DESTAQUES DA SEMANA', W / 2, topY);

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 46px sans-serif';
          ctx.fillText('Onde você mais atuou', W / 2, topY + 68);

          let nextY = topY + 145;
          if (DATA.mostAffectedCity) {
            drawRoundedRect(72, nextY, W - 144, 210, 32);
            ctx.fillStyle = 'rgba(220, 38, 38, 0.16)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
            ctx.lineWidth = 2.5;
            ctx.stroke();

            ctx.fillStyle = '#FCA5A5';
            ctx.font = '700 24px sans-serif';
            ctx.fillText('SUA CIDADE MAIS ATUANTE', W / 2, nextY + 56);

            ctx.fillStyle = '#FFFFFF';
            ctx.font = '800 48px sans-serif';
            ctx.fillText(String(DATA.mostAffectedCity.name || '').slice(0, 26), W / 2, nextY + 118);

            ctx.fillStyle = '#FECACA';
            ctx.font = '700 28px sans-serif';
            const cityCnt = DATA.mostAffectedCity.count || 0;
            ctx.fillText(
              cityCnt === 1 ? '1 ocorrência registrada por você' : cityCnt + ' ocorrências registradas por você',
              W / 2,
              nextY + 168
            );

            nextY += 250;
          }

          if (topNeighborhoods.length > 0) {
            ctx.fillStyle = '#93C5FD';
            ctx.font = '800 26px sans-serif';
            ctx.fillText('SEUS BAIRROS COM MAIS REGISTROS', W / 2, nextY + 20);
            nextY += 60;

            const maxCnt = Math.max(1, topNeighborhoods[0].count || 1);
            topNeighborhoods.forEach(function (nb, i) {
              const rowY = nextY + i * 165;
              const barW = Math.round(((W - 220) * (nb.count / maxCnt)) * p);

              drawRoundedRect(72, rowY, W - 144, 138, 28);
              ctx.fillStyle = 'rgba(30, 41, 59, 0.92)';
              ctx.fill();
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
              ctx.lineWidth = 2;
              ctx.stroke();

              ctx.textAlign = 'left';
              ctx.fillStyle = '#FFFFFF';
              ctx.font = '800 32px sans-serif';
              ctx.fillText((i + 1) + 'º ' + String(nb.name || '').slice(0, 24), 108, rowY + 48);

              ctx.textAlign = 'right';
              ctx.fillStyle = '#F87171';
              ctx.font = '800 30px sans-serif';
              ctx.fillText(nb.count === 1 ? '1 relato' : nb.count + ' relatos', W - 108, rowY + 48);

              drawRoundedRect(108, rowY + 86, W - 216, 18, 9);
              ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
              ctx.fill();

              if (barW > 12) {
                drawRoundedRect(108, rowY + 86, barW, 18, 9);
                ctx.fillStyle = i === 0 ? '#EF4444' : i === 1 ? '#F97316' : '#FBBF24';
                ctx.fill();
              }
            });
          }

          ctx.restore();
        }
        // 5. Encerramento
        else {
          const rel = clamped - (INTRO_MS + SPOTS_TOTAL_MS + STATS_MS + HOTSPOTS_MS);
          const p = easeOutCubic(Math.min(1, rel / 700));
          drawMapBackground(centroid.lat, centroid.lng, 13, 1.0 + 0.08 * p);

          ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
          ctx.fillRect(0, 0, W, H);

          ctx.save();
          ctx.globalAlpha = p;
          ctx.textAlign = 'center';

          ctx.fillStyle = '#60A5FA';
          ctx.font = '800 34px sans-serif';
          ctx.fillText('OLHO NA VIA', W / 2, 820);

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 54px sans-serif';
          drawWrappedText('Obrigado por ajudar a melhorar as vias da sua cidade!', W / 2, 920, 860, 68, 3);

          drawRoundedRect(W / 2 - 260, 1140, 520, 82, 41);
          ctx.fillStyle = '#1A73E8';
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 30px sans-serif';
          ctx.fillText(DATA.cityName || 'Sua Cidade', W / 2, 1182);

          ctx.restore();
        }

        drawStoriesProgressBar(clamped);
        drawHeaderWatermark();
      }

      function safeRenderFrame(ms) {
        try {
          renderFrame(ms);
        } catch (_err) {}
      }

      // 4 faixas musicais animadas livres de direitos autorais (Web Audio API)
      const TRACKS = [
        {
          name: 'Energia Urbana',
          bpm: 120,
          bass: [130.81, 110.0, 87.31, 98.0], // C3, A2, F2, G2
          chords: [
            [261.63, 329.63, 392.0],
            [220.0, 261.63, 329.63],
            [174.61, 220.0, 261.63],
            [196.0, 246.94, 293.66],
          ],
          lead: [523.25, 659.25, 783.99, 659.25, 880.0, 783.99, 659.25, 587.33],
        },
        {
          name: 'Ritmo na Via',
          bpm: 124,
          bass: [98.0, 82.41, 65.41, 73.42], // G2, E2, C2, D2
          chords: [
            [196.0, 246.94, 293.66],
            [164.81, 196.0, 246.94],
            [130.81, 164.81, 196.0],
            [146.83, 185.0, 220.0],
          ],
          lead: [392.0, 493.88, 587.33, 659.25, 587.33, 493.88, 440.0, 587.33],
        },
        {
          name: 'Sol na Estrada',
          bpm: 116,
          bass: [87.31, 73.42, 116.54, 130.81], // F2, D2, Bb2, C3
          chords: [
            [174.61, 220.0, 261.63],
            [146.83, 174.61, 220.0],
            [233.08, 293.66, 349.23],
            [261.63, 329.63, 392.0],
          ],
          lead: [349.23, 440.0, 523.25, 698.46, 587.33, 523.25, 440.0, 523.25],
        },
        {
          name: 'Impulso Cidadão',
          bpm: 122,
          bass: [146.83, 123.47, 98.0, 110.0], // D3, B2, G2, A2
          chords: [
            [293.66, 369.99, 440.0],
            [246.94, 293.66, 369.99],
            [196.0, 246.94, 293.66],
            [220.0, 277.18, 329.63],
          ],
          lead: [587.33, 739.99, 880.0, 739.99, 987.77, 880.0, 739.99, 659.25],
        },
      ];

      let currentTrackIdx = Math.floor(Math.random() * TRACKS.length);

      function getTrackBarMs(track) {
        return (60 / (track.bpm || 120)) * 4 * 1000;
      }

      function scheduleKick(audioCtx, dest, t, vol) {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(145, t);
        osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);
        g.gain.setValueAtTime(vol * 0.9, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.18);
      }

      function scheduleHat(audioCtx, dest, t, vol, accent) {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(accent ? 6400 : 4800, t);
        g.gain.setValueAtTime(vol * (accent ? 0.11 : 0.055), t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.045);
      }

      function scheduleUpbeatBar(audioCtx, destNode, startTime, barIdx, vol, trackIdx) {
        const track = TRACKS[trackIdx % TRACKS.length];
        const beatDur = 60 / track.bpm;
        const chord = track.chords[barIdx % track.chords.length];
        const bassFreq = track.bass[barIdx % track.bass.length];

        // 4 tempos por compasso: Bumbo + Chimbal + Baixo + Acorde rítmico
        for (let b = 0; b < 4; b++) {
          const bt = startTime + b * beatDur;
          scheduleKick(audioCtx, destNode, bt, vol);
          scheduleHat(audioCtx, destNode, bt + beatDur * 0.5, vol, b % 2 === 1);

          // Baixo pulsante no contratempo
          const bassOsc = audioCtx.createOscillator();
          const bassGain = audioCtx.createGain();
          bassOsc.type = 'triangle';
          bassOsc.frequency.setValueAtTime(bassFreq, bt);
          bassGain.gain.setValueAtTime(0.0001, bt);
          bassGain.gain.exponentialRampToValueAtTime(vol * 0.45, bt + 0.02);
          bassGain.gain.exponentialRampToValueAtTime(0.0001, bt + beatDur * 0.78);
          bassOsc.connect(bassGain);
          bassGain.connect(destNode);
          bassOsc.start(bt);
          bassOsc.stop(bt + beatDur * 0.8);

          // Acorde curto animado nos tempos 1 e 3 (e síncope no 2.5)
          if (b === 0 || b === 2) {
            chord.forEach(function (freq) {
              const osc = audioCtx.createOscillator();
              const g = audioCtx.createGain();
              osc.type = 'triangle';
              osc.frequency.setValueAtTime(freq, bt);
              g.gain.setValueAtTime(0.0001, bt);
              g.gain.exponentialRampToValueAtTime(vol * 0.14, bt + 0.02);
              g.gain.exponentialRampToValueAtTime(0.0001, bt + beatDur * 0.65);
              osc.connect(g);
              g.connect(destNode);
              osc.start(bt);
              osc.stop(bt + beatDur * 0.7);
            });
          }
        }

        // Melodia cativante em colcheias (8 notas por compasso)
        for (let s = 0; s < 8; s++) {
          const nt = startTime + s * (beatDur * 0.5);
          const noteFreq = track.lead[(barIdx * 2 + s) % track.lead.length];
          const osc = audioCtx.createOscillator();
          const g = audioCtx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(noteFreq, nt);
          g.gain.setValueAtTime(0.0001, nt);
          g.gain.exponentialRampToValueAtTime(vol * 0.22, nt + 0.018);
          g.gain.exponentialRampToValueAtTime(0.0001, nt + beatDur * 0.42);
          osc.connect(g);
          g.connect(destNode);
          osc.start(nt);
          osc.stop(nt + beatDur * 0.45);
        }
      }

      let previewAudioCtx = null;
      let previewAudioTimer = null;
      let previewSoundOn = false;
      let previewBarIdx = 0;

      function stopPreviewMusic() {
        if (previewAudioTimer) {
          clearInterval(previewAudioTimer);
          previewAudioTimer = null;
        }
        if (previewAudioCtx) {
          try { previewAudioCtx.close(); } catch (_e) {}
          previewAudioCtx = null;
        }
      }

      function startPreviewMusic() {
        try {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (!AudioCtx) return;
          stopPreviewMusic();
          previewAudioCtx = new AudioCtx();
          if (previewAudioCtx.state === 'suspended') {
            previewAudioCtx.resume().catch(function () {});
          }
          const track = TRACKS[currentTrackIdx % TRACKS.length];
          const barMs = getTrackBarMs(track);
          const vol = (DATA.audioConfig && DATA.audioConfig.volume) || 0.26;
          const playNext = function () {
            if (!previewAudioCtx || !previewSoundOn) return;
            scheduleUpbeatBar(
              previewAudioCtx,
              previewAudioCtx.destination,
              previewAudioCtx.currentTime + 0.04,
              previewBarIdx++,
              vol,
              currentTrackIdx
            );
          };
          playNext();
          previewAudioTimer = setInterval(playNext, Math.max(800, barMs - 40));
        } catch (_e) {}
      }

      function cycleMusicTrack() {
        currentTrackIdx = (currentTrackIdx + 1) % TRACKS.length;
        previewBarIdx = 0;
        const activeTrack = TRACKS[currentTrackIdx];
        postToHost({
          type: 'TRACK_CHANGED',
          trackIndex: currentTrackIdx,
          trackName: activeTrack.name,
        });
        if (previewSoundOn && isPlaying && !isExporting) {
          startPreviewMusic();
        }
      }
      window.cycleMusicTrack = cycleMusicTrack;

      let isPlaying = true;
      let isExporting = false;
      let elapsedMs = 0;
      let lastTs = 0;

      function tick(ts) {
        if (!lastTs) lastTs = ts;
        const dt = Math.min(100, ts - lastTs);
        lastTs = ts;
        if (isPlaying && !isExporting) {
          elapsedMs = (elapsedMs + dt) % TOTAL_MS;
          safeRenderFrame(elapsedMs);
        }
        requestAnimationFrame(tick);
      }

      btnPlayPause.addEventListener('click', function () {
        if (isExporting) return;
        isPlaying = !isPlaying;
        btnPlayPause.textContent = isPlaying ? 'Pausar' : 'Reproduzir';
        if (!isPlaying && previewSoundOn) {
          stopPreviewMusic();
        } else if (isPlaying && previewSoundOn) {
          startPreviewMusic();
        }
      });

      btnRestart.addEventListener('click', function () {
        if (isExporting) return;
        elapsedMs = 0;
        isPlaying = true;
        btnPlayPause.textContent = 'Pausar';
        safeRenderFrame(0);
      });

      btnMute.addEventListener('click', function () {
        if (isExporting) return;
        previewSoundOn = !previewSoundOn;
        btnMute.textContent = previewSoundOn ? 'Som: Ligado' : 'Som: Mudo';
        if (previewSoundOn && isPlaying) {
          startPreviewMusic();
        } else {
          stopPreviewMusic();
        }
      });

      canvas.addEventListener('click', function () {
        if (isExporting) return;
        isPlaying = !isPlaying;
        btnPlayPause.textContent = isPlaying ? 'Pausar' : 'Reproduzir';
      });

      function pickSupportedMimeType() {
        if (typeof MediaRecorder === 'undefined') return null;
        const candidates = [
          'video/mp4;codecs=avc1.42E01E',
          'video/mp4',
          'video/webm;codecs=vp9',
          'video/webm;codecs=vp8',
          'video/webm',
        ];
        for (let i = 0; i < candidates.length; i++) {
          if (MediaRecorder.isTypeSupported(candidates[i])) {
            return candidates[i];
          }
        }
        return null;
      }

      async function startVideoExport() {
        if (isExporting) return;
        const mimeType = pickSupportedMimeType();
        if (!mimeType || typeof canvas.captureStream !== 'function') {
          postToHost({
            type: 'EXPORT_ERROR',
            message: 'Este navegador/dispositivo não suporta gravação de vídeo via Canvas.',
          });
          return;
        }

        isExporting = true;
        stopPreviewMusic();
        hudControls.style.display = 'none';
        postToHost({ type: 'EXPORT_PROGRESS', progress: 2 });

        let exportAudioCtx = null;
        try {
          await preloadAllAssets();
          const fps = 30;
          const stream = canvas.captureStream(fps);

          // Música de fundo instrumental livre de direitos autorais embutida no MP4
          if (!DATA.audioConfig || DATA.audioConfig.enabled !== false) {
            try {
              const AudioCtx = window.AudioContext || window.webkitAudioContext;
              if (AudioCtx) {
                exportAudioCtx = new AudioCtx();
                if (exportAudioCtx.state === 'suspended') {
                  await exportAudioCtx.resume().catch(function () {});
                }
                const dest = exportAudioCtx.createMediaStreamDestination();
                const vol = (DATA.audioConfig && DATA.audioConfig.volume) || 0.28;
                const track = TRACKS[currentTrackIdx % TRACKS.length];
                const barSec = getTrackBarMs(track) / 1000;
                const totalBars = Math.ceil(TOTAL_MS / 1000 / barSec) + 1;
                const baseT = exportAudioCtx.currentTime + 0.05;
                for (let b = 0; b < totalBars; b++) {
                  scheduleUpbeatBar(exportAudioCtx, dest, baseT + b * barSec, b, vol, currentTrackIdx);
                }
                const audioTrack = dest.stream.getAudioTracks()[0];
                if (audioTrack) stream.addTrack(audioTrack);
              }
            } catch (_audioErr) {}
          }

          const chunks = [];
          const recorder = new MediaRecorder(stream, {
            mimeType: mimeType,
            videoBitsPerSecond: 3500000,
          });
          recorder.ondataavailable = function (ev) {
            if (ev.data && ev.data.size > 0) chunks.push(ev.data);
          };

          const donePromise = new Promise(function (resolve) {
            recorder.onstop = resolve;
          });

          recorder.start(250);
          const stepMs = 1000 / fps;
          let curMs = 0;
          let lastReportedPct = 0;

          await new Promise(function (resolveLoop) {
            function stepExport() {
              renderFrame(curMs);
              const pct = Math.min(96, Math.round((curMs / TOTAL_MS) * 95) + 2);
              if (pct >= lastReportedPct + 5) {
                lastReportedPct = pct;
                postToHost({ type: 'EXPORT_PROGRESS', progress: pct });
              }
              curMs += stepMs;
              if (curMs <= TOTAL_MS) {
                setTimeout(stepExport, stepMs);
              } else {
                resolveLoop();
              }
            }
            stepExport();
          });

          recorder.stop();
          await donePromise;
          stream.getTracks().forEach(function (t) { t.stop(); });
          if (exportAudioCtx) {
            try { exportAudioCtx.close(); } catch (_e) {}
          }

          const blob = new Blob(chunks, { type: mimeType });
          const ext = mimeType.indexOf('mp4') >= 0 ? 'mp4' : 'webm';
          const reader = new FileReader();
          reader.onloadend = function () {
            const dataUrl = String(reader.result || '');
            const base64 = dataUrl.split(',')[1] || '';
            postToHost({
              type: 'EXPORT_COMPLETE',
              mimeType: mimeType,
              extension: ext,
              base64: base64,
            });
            isExporting = false;
            hudControls.style.display = 'flex';
            elapsedMs = 0;
            renderFrame(0);
          };
          reader.readAsDataURL(blob);
        } catch (err) {
          isExporting = false;
          hudControls.style.display = 'flex';
          postToHost({
            type: 'EXPORT_ERROR',
            message: (err && err.message) || 'Falha ao exportar vídeo.',
          });
        }
      }

      window.startVideoExport = startVideoExport;
      window.addEventListener('message', function (ev) {
        if (!ev || !ev.data) return;
        if (ev.data.type === 'EXPORT_VIDEO') {
          startVideoExport();
        } else if (ev.data.type === 'CYCLE_TRACK') {
          cycleMusicTrack();
        }
      });

      postToHost({
        type: 'TRACK_CHANGED',
        trackIndex: currentTrackIdx,
        trackName: TRACKS[currentTrackIdx].name,
      });

      safeRenderFrame(0);
      requestAnimationFrame(tick);
    })();
  </script>
</body>
</html>`;
}
