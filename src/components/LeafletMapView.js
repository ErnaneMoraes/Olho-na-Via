import * as FileSystem from 'expo-file-system/legacy';
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useAppSettings } from '../context/AppSettingsContext';

const NativeWebView =
  Platform.OS === 'web' ? null : require('react-native-webview').WebView;

function buildLeafletHtml(initialLat, initialLng, palette) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link id="leaflet-css" rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    html, body, #map {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: #E8EAED;
      background-image:
        linear-gradient(to right, rgba(218, 220, 224, 0.45) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(218, 220, 224, 0.45) 1px, transparent 1px);
      background-size: 32px 32px;
      overflow: hidden;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .olho-user-dot-wrap {
      position: relative;
      width: 24px;
      height: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .olho-user-pulse {
      position: absolute;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background: rgba(26, 115, 232, 0.28);
      animation: olhoPulse 2s ease-out infinite;
    }
    .olho-user-dot {
      position: relative;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: ${palette.primary};
      border: 2.5px solid #FFFFFF;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
    }
    @keyframes olhoPulse {
      0% { transform: scale(0.8); opacity: 0.9; }
      75% { transform: scale(2.1); opacity: 0; }
      100% { transform: scale(2.1); opacity: 0; }
    }
    .olho-marker-wrap-far {
      position: relative;
      width: 26px;
      height: 26px;
      overflow: visible;
      cursor: pointer;
    }
    .olho-pin-far {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      border: 2px solid #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #FFFFFF;
      font-size: 12px;
      font-weight: 800;
      line-height: 1;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.28);
    }
    .olho-marker-wrap-close {
      position: relative;
      width: 48px;
      height: 48px;
      overflow: visible;
      cursor: pointer;
    }
    .olho-thumb-card {
      position: relative;
      width: 100%;
      height: 100%;
      border-radius: 12px;
      overflow: hidden;
      background: transparent;
      box-shadow: 0 3px 10px rgba(0, 0, 0, 0.28);
      display: block;
    }
    .olho-thumb-card-fallback {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      background: #FFFFFF;
    }
    .leaflet-container .leaflet-marker-pane .olho-thumb-card img,
    .olho-thumb-card img {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      width: 100% !important;
      height: 100% !important;
      min-width: 100% !important;
      min-height: 100% !important;
      max-width: none !important;
      max-height: none !important;
      object-fit: cover !important;
      object-position: center !important;
      display: block !important;
    }
    .olho-cluster-wrap {
      position: relative;
      width: 36px;
      height: 36px;
      overflow: visible;
      cursor: pointer;
    }
    .olho-cluster-wrap-lg {
      width: 40px;
      height: 40px;
    }
    .olho-cluster-pin {
      width: 36px;
      height: 36px;
      border-radius: 9999px;
      border: 2px solid #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #FFFFFF;
      font-size: 13px;
      font-weight: 800;
      line-height: 1;
      box-shadow: 0 3px 10px rgba(0, 0, 0, 0.32);
      overflow: hidden;
      cursor: pointer;
      user-select: none;
    }
    .olho-cluster-pin-lg {
      width: 40px;
      height: 40px;
      font-size: 14px;
    }
    .olho-cluster-pin-split {
      padding: 0;
      overflow: hidden;
    }
    .olho-cluster-half {
      flex: 1;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #FFFFFF;
      font-size: 11px;
      font-weight: 800;
      line-height: 1;
      letter-spacing: -0.3px;
    }
    .olho-cluster-half-compact {
      font-size: 10px;
      letter-spacing: -0.5px;
    }
    .olho-cluster-half-open {
      background: #DC2626;
      padding-left: 1px;
    }
    .olho-cluster-half-fixed {
      background: #16A34A;
      padding-right: 1px;
    }
    .olho-cluster-divider {
      width: 1.5px;
      height: 100%;
      background: #FFFFFF;
      flex-shrink: 0;
    }
    .olho-comment-badge {
      position: absolute;
      top: -4px;
      right: -4px;
      width: 16px;
      height: 16px;
      border-radius: 8px;
      background: #FFFFFF;
      border: 1px solid rgba(15, 23, 42, 0.16);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
      z-index: 6;
    }
    .olho-comment-badge-cluster {
      width: 18px;
      height: 18px;
      border-radius: 9px;
      top: -4px;
      right: -4px;
    }
    .olho-stack-wrap {
      position: relative;
      width: 48px;
      height: 48px;
      overflow: visible;
      cursor: pointer;
    }
    .olho-stack-back {
      position: absolute;
      top: 1px;
      left: 1px;
      width: 46px;
      height: 46px;
      border-radius: 10px;
      background: #E2E8F0;
      border: 1.5px solid rgba(100, 116, 139, 0.55);
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.22);
      pointer-events: none;
    }
    .olho-stack-back-1 {
      transform: rotate(-7deg) translate(-2px, 2px);
      z-index: 1;
    }
    .olho-stack-back-2 {
      transform: rotate(8deg) translate(3px, -2px);
      z-index: 2;
      background: #F1F5F9;
    }
    .olho-stack-front {
      position: relative;
      z-index: 3;
    }
    .olho-stack-count-badge {
      position: absolute;
      bottom: -6px;
      right: -6px;
      min-width: 24px;
      height: 20px;
      padding: 0 6px;
      border-radius: 10px;
      border: 2px solid #FFFFFF;
      color: #FFFFFF;
      font-size: 11px;
      font-weight: 800;
      line-height: 16px;
      text-align: center;
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.35);
      pointer-events: none;
      z-index: 8;
    }
    .olho-seed-pill {
      padding: 1px 4px;
      border-radius: 4px;
      color: #FFFFFF;
      font-size: 7.5px;
      font-weight: 800;
      letter-spacing: 0.2px;
      margin-top: 2px;
    }
    .olho-pending-pill {
      position: absolute;
      left: 2px;
      top: 2px;
      padding: 1px 4px;
      border-radius: 4px;
      background: #FEF3C7;
      border: 1px solid #F59E0B;
      color: #92400E;
      font-size: 7px;
      font-weight: 800;
      letter-spacing: 0.2px;
      line-height: 1.1;
      pointer-events: none;
    }
    .olho-cluster-pin-hotspot {
      box-shadow: 0 0 0 7px rgba(220, 38, 38, 0.24), 0 4px 12px rgba(15, 23, 42, 0.34);
    }
    .olho-cluster-pin-hotspot-fixed {
      box-shadow: 0 0 0 7px rgba(22, 163, 74, 0.24), 0 4px 12px rgba(15, 23, 42, 0.34);
    }
    .olho-heatmap-canvas {
      pointer-events: none;
      transition: opacity 0.16s ease;
    }
    .olho-heat-legend {
      position: fixed;
      left: 12px;
      bottom: 40px;
      z-index: 900;
      display: none;
      align-items: center;
      gap: 6px;
      padding: 4px 9px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.92);
      border: 1px solid #DADCE0;
      font-size: 10px;
      font-weight: 700;
      color: #334155;
      pointer-events: none;
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.12);
    }
    .olho-heat-swatch {
      width: 28px;
      height: 8px;
      border-radius: 999px;
      background: linear-gradient(90deg, #FACC15, #F97316, #DC2626);
      flex-shrink: 0;
    }
    .olho-attribution {
      position: fixed;
      left: 12px;
      bottom: 12px;
      z-index: 900;
      background: rgba(255, 255, 255, 0.92);
      color: #5F6368;
      border: 1px solid #DADCE0;
      border-radius: 8px;
      padding: 3px 7px;
      font-size: 10px;
      font-weight: 600;
      pointer-events: none;
    }
    .olho-div-marker {
      background: transparent;
      border: none;
      overflow: visible;
    }
    .leaflet-marker-icon.olho-div-marker {
      z-index: 400;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <div class="olho-attribution">© OpenStreetMap</div>
  <div id="heatLegend" class="olho-heat-legend"><span class="olho-heat-swatch"></span><span>Mapa de calor</span></div>

  <script>
    (function () {
      var INITIAL_LAT = ${Number(initialLat).toFixed(6)};
      var INITIAL_LNG = ${Number(initialLng).toFixed(6)};
      var COLOR_OPEN = '#DC2626';
      var COLOR_PENDING = '#D97706';
      var COLOR_FIXED = '#16A34A';
      var CLOCK_SVG = '<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>';
      var COMMENT_BUBBLE_SVG = '<svg width="10" height="10" viewBox="0 0 24 24" fill="#1F2937" aria-hidden="true"><path d="M12 3C6.48 3 2 6.82 2 11.5c0 2.38 1.15 4.53 3.01 6.06L4 21l3.92-1.45c1.27.42 2.65.65 4.08.65 5.52 0 10-3.82 10-8.5S17.52 3 12 3z"/><circle cx="8.5" cy="11.5" r="1.4" fill="#FFFFFF"/><circle cx="12" cy="11.5" r="1.4" fill="#FFFFFF"/><circle cx="15.5" cy="11.5" r="1.4" fill="#FFFFFF"/></svg>';

      var map = null;
      var spiderfyLayer = null;
      var markerLayer = null;
      var heatCanvas = null;
      var heatCtx = null;
      var heatLegendEl = document.getElementById('heatLegend');
      var markerInstances = {};
      var userMarker = null;
      var currentMarkers = [];
      var moveTimer = null;
      var lastIsCloseZoom = null;
      var lastModeTier = null;
      var lastZoom = null;
      var HEATMAP_MAX_ZOOM = 16;
      var HEATMAP_MACRO_ZOOM = 13;
      var HEATMAP_HOTSPOT_RADIUS_PX = 96;
      var HEATMAP_MAX_HOTSPOTS = 5;
      var INTERMEDIATE_CLUSTER_RADIUS_PX = 58;
      var CLOSE_CLUSTER_RADIUS_PX = 40;
      var STREET_DETAIL_ZOOM = 17;
      var STACK_RADIUS_PX = 56;
      var STACK_CLOSE_RADIUS_PX = 46;

      function initHeatmapCanvas() {
        if (!map || !window.L || heatCanvas) return;
        heatCanvas = document.createElement('canvas');
        heatCanvas.className = 'olho-heatmap-canvas';
        heatCanvas.style.position = 'absolute';
        heatCanvas.style.top = '0';
        heatCanvas.style.left = '0';
        heatCanvas.style.zIndex = '250';
        heatCanvas.style.display = 'none';
        var pane = map.getPanes && map.getPanes().overlayPane;
        if (pane) {
          pane.appendChild(heatCanvas);
          heatCtx = heatCanvas.getContext('2d');
        }
      }

      function drawHeatmapLayer() {
        if (!map || !heatCanvas || !heatCtx) return;
        var zoom = map.getZoom();
        if (zoom > HEATMAP_MAX_ZOOM || !currentMarkers || currentMarkers.length === 0) {
          heatCtx.clearRect(0, 0, heatCanvas.width, heatCanvas.height);
          heatCanvas.style.display = 'none';
          if (heatLegendEl) heatLegendEl.style.display = 'none';
          return;
        }

        var size = map.getSize();
        var dpr = Math.min(2, window.devicePixelRatio || 1);
        var topLeft = map.containerPointToLayerPoint([0, 0]);
        window.L.DomUtil.setPosition(heatCanvas, topLeft);

        var targetW = Math.round(size.x * dpr);
        var targetH = Math.round(size.y * dpr);
        if (heatCanvas.width !== targetW || heatCanvas.height !== targetH) {
          heatCanvas.width = targetW;
          heatCanvas.height = targetH;
        }
        heatCanvas.style.width = size.x + 'px';
        heatCanvas.style.height = size.y + 'px';
        heatCanvas.style.display = 'block';
        heatCanvas.style.opacity = '1';

        heatCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        heatCtx.clearRect(0, 0, size.x, size.y);

        var totalPts = currentMarkers.length;
        var zoomBoost = zoom <= HEATMAP_MACRO_ZOOM ? 1.0 : zoom === 14 ? 1.25 : zoom === 15 ? 1.38 : 1.5;
        var zoomOpacity = zoom <= HEATMAP_MACRO_ZOOM ? 1.0 : zoom === 14 ? 0.85 : zoom === 15 ? 0.65 : 0.42;
        var baseRadius = (totalPts > 600 ? 30 : totalPts > 180 ? 36 : 42) * zoomBoost;
        var alphaBase = totalPts > 600 ? 0.09 : totalPts > 180 ? 0.16 : totalPts > 40 ? 0.26 : 0.36;

        heatCanvas.style.opacity = String(zoomOpacity);

        for (var i = 0; i < totalPts; i++) {
          var m = currentMarkers[i];
          var pt = map.latLngToContainerPoint([m.latitude, m.longitude]);
          var margin = Math.ceil(baseRadius) + 20;
          if (pt.x < -margin || pt.x > size.x + margin || pt.y < -margin || pt.y > size.y + margin) continue;

          var sev = m.severity || 'medium';
          var weight = sev === 'high' ? 1.3 : sev === 'low' ? 0.75 : 1.0;
          var r = baseRadius * (m.status === 'fixed' ? 0.72 : 1.0);
          var a = Math.min(0.65, alphaBase * weight);
          var g = heatCtx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, r);
          if (m.status === 'fixed') {
            g.addColorStop(0, 'rgba(22, 163, 74, ' + (a * 0.72).toFixed(3) + ')');
            g.addColorStop(0.55, 'rgba(74, 222, 128, ' + (a * 0.28).toFixed(3) + ')');
            g.addColorStop(1, 'rgba(74, 222, 128, 0)');
          } else {
            g.addColorStop(0, 'rgba(220, 38, 38, ' + a.toFixed(3) + ')');
            g.addColorStop(0.48, 'rgba(249, 115, 22, ' + (a * 0.62).toFixed(3) + ')');
            g.addColorStop(0.82, 'rgba(250, 204, 21, ' + (a * 0.22).toFixed(3) + ')');
            g.addColorStop(1, 'rgba(250, 204, 21, 0)');
          }
          heatCtx.fillStyle = g;
          heatCtx.beginPath();
          heatCtx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
          heatCtx.fill();
        }

        if (heatLegendEl) heatLegendEl.style.display = 'inline-flex';
      }

      function postToNative(payload) {
        try {
          if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
            window.ReactNativeWebView.postMessage(JSON.stringify(payload));
          } else if (window.parent && window.parent !== window) {
            var out = Object.assign({ __olhoMap: true }, payload);
            window.parent.postMessage(JSON.stringify(out), '*');
          }
        } catch (e) {}
      }

      function createPinHtml(m, zoom) {
        var isFixed = m.status === 'fixed';
        var isPending = !isFixed && Number(m.pendingReviewCount || 0) > 0;
        var color = isFixed ? COLOR_FIXED : isPending ? COLOR_PENDING : COLOR_OPEN;
        var symbol = isFixed ? '&#10003;' : isPending ? CLOCK_SVG : '!';
        var borderWidth = m.isSelected ? 3.5 : 3;
        var commentBadge = m.hasComments
          ? '<div class="olho-comment-badge">' + COMMENT_BUBBLE_SVG + '</div>'
          : '';

        if (zoom < STREET_DETAIL_ZOOM) {
          var scale = m.isSelected ? ' style="transform: scale(1.15);"' : '';
          return (
            '<div class="olho-marker-wrap-far"' + scale + '>' +
              '<div class="olho-pin-far" style="background:' + color + ';">' + symbol + '</div>' +
              commentBadge +
            '</div>'
          );
        }

        if (m.thumbSrc) {
          return (
            '<div class="olho-marker-wrap-close">' +
              '<div class="olho-thumb-card" style="border:' + borderWidth + 'px solid ' + color + ';">' +
                '<img src="' + m.thumbSrc + '" alt="" />' +
                (isPending ? '<div class="olho-pending-pill">REVISÃO</div>' : '') +
              '</div>' +
              commentBadge +
            '</div>'
          );
        }

        var label = isFixed ? 'RESOLVIDO' : isPending ? 'REVISÃO' : 'EM ABERTO';
        return (
          '<div class="olho-marker-wrap-close">' +
            '<div class="olho-thumb-card olho-thumb-card-fallback" style="border:' + borderWidth + 'px solid ' + color + ';">' +
              '<div style="color:' + color + ';font-size:15px;font-weight:800;line-height:1;">' + symbol + '</div>' +
              '<div class="olho-seed-pill" style="background:' + color + ';">' + label + '</div>' +
            '</div>' +
            commentBadge +
          '</div>'
        );
      }

      function createClusterHtml(cluster) {
        var openCount = 0;
        var resolvedCount = 0;
        var hasComments = Boolean(cluster.hasComments);
        for (var i = 0; i < cluster.items.length; i++) {
          var item = cluster.items[i];
          if (item.status === 'fixed') {
            resolvedCount += 1;
          } else {
            openCount += 1;
          }
          if (!hasComments && (item.hasComments || Number(item.commentsCount || item.comments_count || 0) > 0)) {
            hasComments = true;
          }
        }
        var count = cluster.items.length;
        var wrapCls = count >= 10 ? 'olho-cluster-wrap olho-cluster-wrap-lg' : 'olho-cluster-wrap';
        var sizeCls = count >= 10 ? 'olho-cluster-pin olho-cluster-pin-lg' : 'olho-cluster-pin';
        if (cluster.isHeatmapHotspot) {
          sizeCls += openCount === 0 ? ' olho-cluster-pin-hotspot-fixed' : ' olho-cluster-pin-hotspot';
        }
        var commentBadge = hasComments
          ? '<div class="olho-comment-badge olho-comment-badge-cluster">' + COMMENT_BUBBLE_SVG + '</div>'
          : '';

        var pinHtml = '';
        if (openCount > 0 && resolvedCount === 0) {
          pinHtml = '<div class="' + sizeCls + '" style="background:' + COLOR_OPEN + ';">' + openCount + '</div>';
        } else if (resolvedCount > 0 && openCount === 0) {
          pinHtml = '<div class="' + sizeCls + '" style="background:' + COLOR_FIXED + ';">' + resolvedCount + '</div>';
        } else {
          var halfCls = (openCount >= 10 || resolvedCount >= 10)
            ? 'olho-cluster-half olho-cluster-half-compact'
            : 'olho-cluster-half';
          pinHtml =
            '<div class="' + sizeCls + ' olho-cluster-pin-split">' +
              '<div class="' + halfCls + ' olho-cluster-half-open">' + openCount + '</div>' +
              '<div class="olho-cluster-divider"></div>' +
              '<div class="' + halfCls + ' olho-cluster-half-fixed">' + resolvedCount + '</div>' +
            '</div>';
        }

        return '<div class="' + wrapCls + '">' + pinHtml + commentBadge + '</div>';
      }

      function pickStackCoverItem(items) {
        var sevRank = { high: 3, medium: 2, low: 1 };
        var sorted = items.slice().sort(function (a, b) {
          var aOpen = a.status === 'fixed' ? 0 : 1;
          var bOpen = b.status === 'fixed' ? 0 : 1;
          if (aOpen !== bOpen) return bOpen - aOpen;
          var aThumb = a.thumbSrc ? 1 : 0;
          var bThumb = b.thumbSrc ? 1 : 0;
          if (aThumb !== bThumb) return bThumb - aThumb;
          var aSev = sevRank[a.severity || 'medium'] || 2;
          var bSev = sevRank[b.severity || 'medium'] || 2;
          if (aSev !== bSev) return bSev - aSev;
          return String(a.id).localeCompare(String(b.id));
        });
        return sorted;
      }

      function createPhotoStackHtml(stack) {
        var cover = stack.items[0];
        var openCount = 0;
        var hasComments = Boolean(stack.hasComments);
        for (var i = 0; i < stack.items.length; i++) {
          var item = stack.items[i];
          if (item.status !== 'fixed') openCount += 1;
          if (!hasComments && (item.hasComments || Number(item.commentsCount || item.comments_count || 0) > 0)) {
            hasComments = true;
          }
        }
        var color = openCount > 0 ? COLOR_OPEN : COLOR_FIXED;
        var isPending = openCount > 0 && cover.status !== 'fixed' && Number(cover.pendingReviewCount || 0) > 0;
        var badge = '<div class="olho-stack-count-badge" style="background:' + color + ';">&#215;' + stack.items.length + '</div>';
        var commentBadge = hasComments
          ? '<div class="olho-comment-badge">' + COMMENT_BUBBLE_SVG + '</div>'
          : '';

        var frontInner = '';
        if (cover.thumbSrc) {
          frontInner =
            '<div class="olho-thumb-card olho-stack-front" style="border:3px solid ' + color + ';">' +
              '<img src="' + cover.thumbSrc + '" alt="" />' +
              (isPending ? '<div class="olho-pending-pill">REVISÃO</div>' : '') +
            '</div>';
        } else {
          var label = openCount > 0 ? 'EM ABERTO' : 'RESOLVIDO';
          var symbol = openCount > 0 ? '!' : '&#10003;';
          frontInner =
            '<div class="olho-thumb-card olho-thumb-card-fallback olho-stack-front" style="border:3px solid ' + color + ';">' +
              '<div style="color:' + color + ';font-size:15px;font-weight:800;line-height:1;">' + symbol + '</div>' +
              '<div class="olho-seed-pill" style="background:' + color + ';">' + label + '</div>' +
            '</div>';
        }

        return (
          '<div class="olho-stack-wrap">' +
            '<div class="olho-stack-back olho-stack-back-1"></div>' +
            '<div class="olho-stack-back olho-stack-back-2"></div>' +
            frontInner +
            badge +
            commentBadge +
          '</div>'
        );
      }

      function computePhotoStackEntries(markersList, zoom) {
        var stackRadius = zoom >= 19 ? STACK_CLOSE_RADIUS_PX : STACK_RADIUS_PX;
        var groups = buildClustersForRadius(markersList, zoom, stackRadius, 350);
        var entries = [];
        for (var i = 0; i < groups.length; i++) {
          var group = groups[i];
          if (!group.active) continue;
          if (group.items.length === 1) {
            var solo = group.items[0];
            entries.push({
              type: 'single',
              marker: solo,
              displayLat: solo.latitude,
              displayLng: solo.longitude,
              isSpiderfied: false,
            });
          } else {
            group.items = pickStackCoverItem(group.items);
            decorateGroupComments(group);
            entries.push({ type: 'stack', stack: group });
          }
        }
        return entries;
      }

      function buildClustersForRadius(markersList, zoom, radiusPx, gridThreshold) {
        var clusters = [];
        if (markersList.length > gridThreshold) {
          var cellSize = Math.max(24, radiusPx);
          var buckets = {};
          for (var gIdx = 0; gIdx < markersList.length; gIdx++) {
            var gm = markersList[gIdx];
            var gpt = map.project([gm.latitude, gm.longitude], zoom);
            var gx = Math.floor(gpt.x / cellSize);
            var gy = Math.floor(gpt.y / cellSize);
            var bKey = gx + ',' + gy;
            if (!buckets[bKey]) {
              buckets[bKey] = {
                active: true,
                items: [],
                x: 0,
                y: 0,
                lat: 0,
                lng: 0,
              };
            }
            var bk = buckets[bKey];
            bk.items.push(gm);
            bk.x += gpt.x;
            bk.y += gpt.y;
            bk.lat += gm.latitude;
            bk.lng += gm.longitude;
          }
          var bucketKeys = Object.keys(buckets);
          for (var bkIdx = 0; bkIdx < bucketKeys.length; bkIdx++) {
            var grp = buckets[bucketKeys[bkIdx]];
            var cnt = grp.items.length;
            grp.x /= cnt;
            grp.y /= cnt;
            grp.lat /= cnt;
            grp.lng /= cnt;
            clusters.push(grp);
          }
          return clusters;
        }

        // Agrupamento aglomerativo pelo par mais próximo (independente da ordem dos pontos)
        var maxRadiusSq = radiusPx * radiusPx;
        for (var i = 0; i < markersList.length; i++) {
          var m = markersList[i];
          var pt = map.project([m.latitude, m.longitude], zoom);
          clusters.push({
            active: true,
            items: [m],
            x: pt.x,
            y: pt.y,
            lat: m.latitude,
            lng: m.longitude,
          });
        }

        var totalClusters = clusters.length;
        var nnIdx = [];
        var nnDistSq = [];

        function recomputeNearest(idx) {
          if (!clusters[idx] || !clusters[idx].active) {
            nnIdx[idx] = -1;
            nnDistSq[idx] = Infinity;
            return;
          }
          var bestOther = -1;
          var bestDist = Infinity;
          var ca = clusters[idx];
          for (var j = 0; j < totalClusters; j++) {
            if (j === idx || !clusters[j].active) continue;
            var cb = clusters[j];
            var dx = ca.x - cb.x;
            var dy = ca.y - cb.y;
            var dSq = dx * dx + dy * dy;
            if (dSq < bestDist) {
              bestDist = dSq;
              bestOther = j;
            }
          }
          nnIdx[idx] = bestOther;
          nnDistSq[idx] = bestDist;
        }

        for (var initIdx = 0; initIdx < totalClusters; initIdx++) {
          recomputeNearest(initIdx);
        }

        while (true) {
          var bestA = -1;
          var bestB = -1;
          var minPairDistSq = Infinity;

          for (var a = 0; a < totalClusters; a++) {
            if (!clusters[a].active) continue;
            if (nnDistSq[a] <= maxRadiusSq && nnDistSq[a] < minPairDistSq) {
              var candB = nnIdx[a];
              if (candB >= 0 && clusters[candB] && clusters[candB].active) {
                minPairDistSq = nnDistSq[a];
                bestA = Math.min(a, candB);
                bestB = Math.max(a, candB);
              }
            }
          }

          if (bestA === -1 || bestB === -1) {
            break;
          }

          var clA = clusters[bestA];
          var clB = clusters[bestB];
          var countA = clA.items.length;
          var countB = clB.items.length;
          var totalCount = countA + countB;

          for (var bItemIdx = 0; bItemIdx < countB; bItemIdx++) {
            clA.items.push(clB.items[bItemIdx]);
          }
          clA.x = (clA.x * countA + clB.x * countB) / totalCount;
          clA.y = (clA.y * countA + clB.y * countB) / totalCount;
          clA.lat = (clA.lat * countA + clB.lat * countB) / totalCount;
          clA.lng = (clA.lng * countA + clB.lng * countB) / totalCount;

          clB.active = false;
          clB.items = [];
          nnIdx[bestB] = -1;
          nnDistSq[bestB] = Infinity;

          recomputeNearest(bestA);
          for (var u = 0; u < totalClusters; u++) {
            if (!clusters[u].active || u === bestA) continue;
            if (nnIdx[u] === bestA || nnIdx[u] === bestB) {
              recomputeNearest(u);
            } else {
              var cu = clusters[u];
              var udx = cu.x - clA.x;
              var udy = cu.y - clA.y;
              var udSq = udx * udx + udy * udy;
              if (udSq < nnDistSq[u]) {
                nnIdx[u] = bestA;
                nnDistSq[u] = udSq;
              }
            }
          }
        }
        return clusters;
      }

      function decorateGroupComments(group) {
        var totalCommentsCount = 0;
        var groupHasComments = false;
        for (var cIdx = 0; cIdx < group.items.length; cIdx++) {
          var gItem = group.items[cIdx];
          var itemComments = Number(gItem.commentsCount || gItem.comments_count || 0) || 0;
          totalCommentsCount += itemComments;
          if (Boolean(gItem.hasComments) || itemComments > 0) {
            groupHasComments = true;
          }
        }
        group.hasComments = groupHasComments;
        group.totalCommentsCount = totalCommentsCount;
      }

      function computeDisplayEntries(markersList, zoom) {
        if (!Array.isArray(markersList) || markersList.length === 0) {
          return [];
        }

        // Tier 1 — Modo Rua (zoom >= 17): pilhas de fotos por trecho (sem muro de miniaturas sobrepostas)
        if (zoom >= STREET_DETAIL_ZOOM) {
          return computePhotoStackEntries(markersList, zoom);
        }

        // Tier 2 — Modo Mapa de Calor Macro (zoom <= 13): até 5 principais polos clicáveis sobre o heatmap
        if (zoom <= HEATMAP_MACRO_ZOOM) {
          var macroRaw = buildClustersForRadius(
            markersList,
            zoom,
            HEATMAP_HOTSPOT_RADIUS_PX,
            250
          );
          var macroActive = [];
          for (var mIdx = 0; mIdx < macroRaw.length; mIdx++) {
            if (macroRaw[mIdx].active) {
              macroActive.push(macroRaw[mIdx]);
            }
          }
          macroActive.sort(function (a, b) {
            return b.items.length - a.items.length;
          });
          var hotspotLimit = Math.min(HEATMAP_MAX_HOTSPOTS, macroActive.length);
          var hotspotEntries = [];
          for (var hIdx = 0; hIdx < hotspotLimit; hIdx++) {
            var hg = macroActive[hIdx];
            hg.isHeatmapHotspot = true;
            if (hg.items.length === 1) {
              hotspotEntries.push({ type: 'single', marker: hg.items[0] });
            } else {
              decorateGroupComments(hg);
              hotspotEntries.push({ type: 'cluster', cluster: hg });
            }
          }
          return hotspotEntries;
        }

        // Tier 3 — Modo Bairro Progressivo (zoom 14..16): clusters amplos (56px em 14-15, 40px em 16)
        var tierRadiusPx = zoom <= 15 ? INTERMEDIATE_CLUSTER_RADIUS_PX : CLOSE_CLUSTER_RADIUS_PX;
        var clusters = buildClustersForRadius(markersList, zoom, tierRadiusPx, 350);

        var entries = [];
        for (var k = 0; k < clusters.length; k++) {
          var group = clusters[k];
          if (!group.active) continue;
          if (group.items.length === 1) {
            entries.push({ type: 'single', marker: group.items[0] });
          } else {
            decorateGroupComments(group);
            entries.push({ type: 'cluster', cluster: group });
          }
        }
        return entries;
      }

      function zoomIntoCluster(cluster) {
        if (!map || !window.L || !cluster || !cluster.items || cluster.items.length === 0) return;
        var currentZoom = map.getZoom();
        var latLngs = [];
        for (var i = 0; i < cluster.items.length; i++) {
          latLngs.push([cluster.items[i].latitude, cluster.items[i].longitude]);
        }
        var bounds = window.L.latLngBounds(latLngs);
        var ne = bounds.getNorthEast();
        var sw = bounds.getSouthWest();
        var latSpan = Math.abs(ne.lat - sw.lat);
        var lngSpan = Math.abs(ne.lng - sw.lng);

        // Relatos no mesmo ponto (ou quase idênticos): avança direto para zoom 19 para máximo espaçamento real
        if (latSpan < 0.0003 && lngSpan < 0.0003) {
          map.flyTo([cluster.lat, cluster.lng], 19, {
            duration: 0.35,
          });
          return;
        }

        var padded = bounds.pad(0.4);
        var fitZoom = map.getBoundsZoom(padded, false);

        // Sonda níveis intermediários (antes de STREET_DETAIL_ZOOM = 17) para revelar sub-clusters em cascata
        var firstSplitZoom = null;
        for (var probeZoom = Math.floor(currentZoom) + 1; probeZoom < STREET_DETAIL_ZOOM; probeZoom++) {
          var probeEntries = computeDisplayEntries(cluster.items, probeZoom);
          if (probeEntries.length > 1) {
            firstSplitZoom = probeZoom;
            break;
          }
        }

        if (firstSplitZoom !== null) {
          var minCascade = currentZoom <= HEATMAP_MACRO_ZOOM ? HEATMAP_MACRO_ZOOM + 1 : firstSplitZoom;
          var cascadeZoom = Math.min(
            STREET_DETAIL_ZOOM - 1,
            Math.max(minCascade, firstSplitZoom, Math.min(Math.floor(currentZoom) + 2, fitZoom))
          );
          if (fitZoom > currentZoom && fitZoom <= cascadeZoom) {
            map.flyToBounds(padded, { maxZoom: cascadeZoom, duration: 0.35 });
          } else {
            map.flyTo([cluster.lat, cluster.lng], cascadeZoom, { duration: 0.35 });
          }
          return;
        }

        if (currentZoom <= HEATMAP_MACRO_ZOOM) {
          map.flyTo([cluster.lat, cluster.lng], Math.min(STREET_DETAIL_ZOOM - 1, HEATMAP_MACRO_ZOOM + 1), {
            duration: 0.35,
          });
          return;
        }

        // Sem sub-clusters intermediários (ou já no último sub-cluster): dissolve para fotos em nível de rua (>= 17)
        var detailZoom = Math.min(18, Math.max(STREET_DETAIL_ZOOM, Math.floor(currentZoom) + 2));
        if (fitZoom >= STREET_DETAIL_ZOOM && fitZoom <= 18) {
          map.flyToBounds(padded, { maxZoom: Math.min(18, fitZoom), duration: 0.35 });
        } else {
          map.flyTo([cluster.lat, cluster.lng], detailZoom, { duration: 0.35 });
        }
      }

      function reconcileMarkers(forceIconUpdate) {
        if (!map || !markerLayer || !window.L) return;
        if (spiderfyLayer) {
          spiderfyLayer.clearLayers();
        }
        var zoom = map.getZoom();
        var isClose = zoom >= STREET_DETAIL_ZOOM;
        var modeTier = isClose ? 'street' : zoom <= HEATMAP_MACRO_ZOOM ? 'heatmap' : 'cluster';
        var tierChanged = lastModeTier !== modeTier || lastIsCloseZoom !== isClose;
        var zoomChanged = lastZoom !== zoom;
        lastIsCloseZoom = isClose;
        lastModeTier = modeTier;
        lastZoom = zoom;

        drawHeatmapLayer();

        var size = isClose ? [48, 48] : [26, 26];
        var anchor = isClose ? [24, 24] : [13, 13];
        var seenIds = {};
        var drawnAnchors = {};
        var entries = computeDisplayEntries(currentMarkers, zoom);

        for (var i = 0; i < entries.length; i++) {
          (function (entry) {
            if (entry.type === 'cluster') {
              var cl = entry.cluster;
              var sortedIds = cl.items
                .map(function (it) { return String(it.id); })
                .sort();
              var clusterKey = 'cluster:' + sortedIds.join(',');
              seenIds[clusterKey] = true;

              var dim = cl.items.length >= 10 ? 40 : 36;
              var half = Math.round(dim / 2);
              var clusterHtml = createClusterHtml(cl);
              var renderKeyCluster = clusterKey + '|' + clusterHtml;

              var existingCluster = markerInstances[clusterKey];
              if (existingCluster) {
                existingCluster.clusterData = cl;
                var clLatLng = existingCluster.marker.getLatLng();
                if (clLatLng.lat !== cl.lat || clLatLng.lng !== cl.lng) {
                  existingCluster.marker.setLatLng([cl.lat, cl.lng]);
                }
                if (forceIconUpdate || zoomChanged || existingCluster.renderKey !== renderKeyCluster) {
                  existingCluster.marker.setIcon(
                    window.L.divIcon({
                      className: 'olho-div-marker',
                      html: clusterHtml,
                      iconSize: [dim, dim],
                      iconAnchor: [half, half],
                    })
                  );
                  existingCluster.marker.setZIndexOffset(300);
                  existingCluster.renderKey = renderKeyCluster;
                }
                if (!markerLayer.hasLayer(existingCluster.marker)) {
                  markerLayer.addLayer(existingCluster.marker);
                }
                return;
              }

              var clIcon = window.L.divIcon({
                className: 'olho-div-marker',
                html: clusterHtml,
                iconSize: [dim, dim],
                iconAnchor: [half, half],
              });
              var clMarker = window.L.marker([cl.lat, cl.lng], {
                icon: clIcon,
                zIndexOffset: 300,
              });
              clMarker.on('click', function () {
                var instance = markerInstances[clusterKey];
                var targetCluster = instance ? instance.clusterData : cl;
                if (targetCluster && targetCluster.items && targetCluster.items.length === 1) {
                  postToNative({ type: 'MARKER_PRESS', id: targetCluster.items[0].id });
                } else {
                  zoomIntoCluster(targetCluster);
                }
              });
              markerLayer.addLayer(clMarker);
              markerInstances[clusterKey] = {
                marker: clMarker,
                renderKey: renderKeyCluster,
                clusterData: cl,
              };
              return;
            }

            if (entry.type === 'stack') {
              var st = entry.stack;
              var stSortedIds = st.items
                .map(function (it) { return String(it.id); })
                .sort();
              var stackKey = 'stack:' + stSortedIds.join(',');
              seenIds[stackKey] = true;

              var stackHtml = createPhotoStackHtml(st);
              var renderKeyStack = stackKey + '|' + stackHtml;

              var existingStack = markerInstances[stackKey];
              if (existingStack) {
                existingStack.stackData = st;
                var stLatLng = existingStack.marker.getLatLng();
                if (stLatLng.lat !== st.lat || stLatLng.lng !== st.lng) {
                  existingStack.marker.setLatLng([st.lat, st.lng]);
                }
                if (forceIconUpdate || zoomChanged || tierChanged || existingStack.renderKey !== renderKeyStack) {
                  existingStack.marker.setIcon(
                    window.L.divIcon({
                      className: 'olho-div-marker',
                      html: stackHtml,
                      iconSize: [48, 48],
                      iconAnchor: [24, 24],
                    })
                  );
                  existingStack.marker.setZIndexOffset(360);
                  existingStack.renderKey = renderKeyStack;
                }
                if (!markerLayer.hasLayer(existingStack.marker)) {
                  markerLayer.addLayer(existingStack.marker);
                }
                return;
              }

              var stIcon = window.L.divIcon({
                className: 'olho-div-marker',
                html: stackHtml,
                iconSize: [48, 48],
                iconAnchor: [24, 24],
              });
              var stMarker = window.L.marker([st.lat, st.lng], {
                icon: stIcon,
                zIndexOffset: 360,
              });
              stMarker.on('click', function () {
                var stInst = markerInstances[stackKey];
                var targetStack = stInst ? stInst.stackData : st;
                if (!targetStack || !targetStack.items) return;
                postToNative({
                  type: 'STACK_PRESS',
                  ids: targetStack.items.map(function (it) { return it.id; }),
                  lat: targetStack.lat,
                  lng: targetStack.lng,
                });
              });
              markerLayer.addLayer(stMarker);
              markerInstances[stackKey] = {
                marker: stMarker,
                renderKey: renderKeyStack,
                stackData: st,
              };
              return;
            }

            var m = entry.marker;
            var targetLat = typeof entry.displayLat === 'number' ? entry.displayLat : m.latitude;
            var targetLng = typeof entry.displayLng === 'number' ? entry.displayLng : m.longitude;

            if (entry.isSpiderfied && spiderfyLayer) {
              window.L.polyline(
                [
                  [entry.anchorLat, entry.anchorLng],
                  [targetLat, targetLng],
                ],
                {
                  color: '#64748B',
                  weight: 1.5,
                  opacity: 0.65,
                  dashArray: '4, 3',
                  interactive: false,
                  lineCap: 'round',
                }
              ).addTo(spiderfyLayer);

              var anchorKey = entry.anchorLat.toFixed(6) + ',' + entry.anchorLng.toFixed(6);
              if (!drawnAnchors[anchorKey]) {
                drawnAnchors[anchorKey] = true;
                window.L.circleMarker([entry.anchorLat, entry.anchorLng], {
                  radius: 3.5,
                  color: '#FFFFFF',
                  weight: 1.5,
                  fillColor: '#475569',
                  fillOpacity: 0.9,
                  interactive: false,
                }).addTo(spiderfyLayer);
              }
            }

            var idKey = 'pin:' + String(m.id);
            seenIds[idKey] = true;
            var isPending = m.status !== 'fixed' && Number(m.pendingReviewCount || 0) > 0;
            var zOffset = m.isSelected ? 500 : isPending ? 280 : 220;
            var renderKey = [
              m.status,
              Number(m.pendingReviewCount || 0),
              m.isSelected ? 1 : 0,
              m.hasComments ? 1 : 0,
              m.thumbSrc || '',
              isClose ? 'close' : 'far',
            ].join('|');

            var existing = markerInstances[idKey];
            if (existing) {
              var latLng = existing.marker.getLatLng();
              if (latLng.lat !== targetLat || latLng.lng !== targetLng) {
                existing.marker.setLatLng([targetLat, targetLng]);
              }
              if (forceIconUpdate || tierChanged || existing.renderKey !== renderKey) {
                var nextIcon = window.L.divIcon({
                  className: 'olho-div-marker',
                  html: createPinHtml(m, zoom),
                  iconSize: size,
                  iconAnchor: anchor,
                });
                existing.marker.setIcon(nextIcon);
                existing.marker.setZIndexOffset(zOffset);
                existing.renderKey = renderKey;
              }
              if (!markerLayer.hasLayer(existing.marker)) {
                markerLayer.addLayer(existing.marker);
              }
              return;
            }

            var icon = window.L.divIcon({
              className: 'olho-div-marker',
              html: createPinHtml(m, zoom),
              iconSize: size,
              iconAnchor: anchor,
            });
            var marker = window.L.marker([targetLat, targetLng], {
              icon: icon,
              zIndexOffset: zOffset,
            });
            marker.on('click', function () {
              postToNative({ type: 'MARKER_PRESS', id: m.id });
            });
            markerLayer.addLayer(marker);
            markerInstances[idKey] = { marker: marker, renderKey: renderKey };
          })(entries[i]);
        }

        var existingKeys = Object.keys(markerInstances);
        for (var j = 0; j < existingKeys.length; j++) {
          var key = existingKeys[j];
          if (!seenIds[key]) {
            markerLayer.removeLayer(markerInstances[key].marker);
            delete markerInstances[key];
          }
        }
      }

      function updateUserLocation(lat, lng, shouldCenter, zoomTarget) {
        if (!map || !window.L) return;
        if (!userMarker) {
          var userIcon = window.L.divIcon({
            className: '',
            html: '<div class="olho-user-dot-wrap"><div class="olho-user-pulse"></div><div class="olho-user-dot"></div></div>',
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          });
          userMarker = window.L.marker([lat, lng], {
            icon: userIcon,
            interactive: false,
            zIndexOffset: 150,
          }).addTo(map);
        } else {
          userMarker.setLatLng([lat, lng]);
        }

        if (shouldCenter) {
          var targetZoom = Math.max(map.getZoom(), zoomTarget || 16);
          map.setView([lat, lng], targetZoom, { animate: true });
        }
      }

      function emitRegionChange() {
        if (!map) return;
        var b = map.getBounds();
        var c = map.getCenter();
        postToNative({
          type: 'REGION_CHANGE',
          bounds: {
            minLat: b.getSouth(),
            maxLat: b.getNorth(),
            minLng: b.getWest(),
            maxLng: b.getEast(),
          },
          center: { lat: c.lat, lng: c.lng },
          zoom: map.getZoom(),
        });
      }

      function initLeafletMap() {
        if (!window.L || map) return;
        map = window.L.map('map', {
          zoomControl: false,
          attributionControl: false,
          zoomAnimation: true,
          markerZoomAnimation: true,
        }).setView([INITIAL_LAT, INITIAL_LNG], 16);

        var tileErrorCount = 0;
        var switchedToFallback = false;
        var primaryTiles = window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '© OpenStreetMap',
          crossOrigin: true,
        });

        primaryTiles.on('tileerror', function () {
          tileErrorCount += 1;
          if (!switchedToFallback && tileErrorCount >= 3) {
            switchedToFallback = true;
            try {
              map.removeLayer(primaryTiles);
            } catch (e) {}
            window.L.tileLayer('https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png', {
              subdomains: 'abc',
              maxZoom: 19,
              attribution: '© OpenStreetMap',
            }).addTo(map);
          }
        });

        primaryTiles.addTo(map);

        initHeatmapCanvas();
        spiderfyLayer = window.L.layerGroup().addTo(map);
        markerLayer = window.L.layerGroup().addTo(map);
        var initZoom = map.getZoom();
        lastIsCloseZoom = initZoom >= STREET_DETAIL_ZOOM;
        lastModeTier = lastIsCloseZoom ? 'street' : initZoom <= HEATMAP_MACRO_ZOOM ? 'heatmap' : 'cluster';
        lastZoom = initZoom;

        map.on('zoomstart', function () {
          if (heatCanvas) heatCanvas.style.opacity = '0';
        });

        map.on('zoomend', function () {
          var nextZoom = map.getZoom();
          if (nextZoom !== lastZoom) {
            reconcileMarkers(false);
          } else {
            drawHeatmapLayer();
          }
        });

        map.on('moveend', function () {
          if (map.getZoom() <= HEATMAP_MAX_ZOOM) {
            drawHeatmapLayer();
          }
          if (moveTimer) clearTimeout(moveTimer);
          moveTimer = setTimeout(emitRegionChange, 500);
        });

        map.on('resize', function () {
          drawHeatmapLayer();
        });

        map.on('click', function () {
          postToNative({ type: 'MAP_EMPTY_PRESS' });
        });

        updateUserLocation(INITIAL_LAT, INITIAL_LNG, false);
        if (currentMarkers.length > 0) {
          reconcileMarkers(true);
        }
        postToNative({ type: 'MAP_READY' });
      }

      window.__olhoReceive = function (msg) {
        if (!msg || !msg.type) return;
        if (msg.type === 'SET_USER') {
          updateUserLocation(msg.latitude, msg.longitude, Boolean(msg.center), msg.zoom);
        } else if (msg.type === 'CENTER_MAP') {
          if (map) {
            var nextZoom = Math.max(map.getZoom(), msg.zoom || 16);
            map.setView([msg.latitude, msg.longitude], nextZoom, { animate: true });
          }
        } else if (msg.type === 'SET_MARKERS') {
          currentMarkers = Array.isArray(msg.markers) ? msg.markers : [];
          reconcileMarkers(false);
        }
      };

      window.addEventListener('message', function (event) {
        try {
          var data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
          if (data && data.__olhoCmd) {
            window.__olhoReceive(data);
          }
        } catch (e) {}
      });

      function loadScript(src, onOk, onErr) {
        var s = document.createElement('script');
        s.src = src;
        s.onload = onOk;
        s.onerror = onErr;
        document.body.appendChild(s);
      }

      loadScript(
        'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
        initLeafletMap,
        function () {
          var cssEl = document.getElementById('leaflet-css');
          if (cssEl) cssEl.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
          loadScript(
            'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
            initLeafletMap,
            function () {
              postToNative({ type: 'MAP_LOAD_ERROR' });
            }
          );
        }
      );
    })();
  </script>
</body>
</html>`;
}

export const LeafletMapView = forwardRef(function LeafletMapView(
  {
    initialCenter,
    userLocation,
    markers = [],
    selectedId = null,
    onMarkerPress,
    onStackPress,
    onMapEmptyPress,
    onRegionChange,
  },
  ref
) {
  const { colors } = useAppSettings();
  const webViewRef = useRef(null);
  const iframeRef = useRef(null);
  const [mapReady, setMapReady] = useState(false);
  const initialCenterRef = useRef(initialCenter);
  const initialColorsRef = useRef(colors);
  const base64CacheRef = useRef(new Map());

  const htmlSource = useMemo(
    () =>
      buildLeafletHtml(
        initialCenterRef.current.latitude,
        initialCenterRef.current.longitude,
        initialColorsRef.current
      ),
    []
  );

  const sendCommand = useCallback((payload) => {
    if (Platform.OS === 'web') {
      const win = iframeRef.current?.contentWindow;
      if (win) {
        win.postMessage(JSON.stringify({ __olhoCmd: true, ...payload }), '*');
      }
      return;
    }

    if (!webViewRef.current) return;
    const js = `window.__olhoReceive && window.__olhoReceive(${JSON.stringify(payload)}); true;`;
    webViewRef.current.injectJavaScript(js);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      centerOn(latitude, longitude, zoom = 16) {
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
        sendCommand({ type: 'CENTER_MAP', latitude, longitude, zoom });
      },
    }),
    [sendCommand]
  );

  const pushMarkersToWebView = useCallback(async () => {
    if (!mapReady) return;
    const serialized = await Promise.all(
      markers.map(async (item) => {
        let thumbSrc = null;
        const remote = item.remoteThumbUrl;
        const localOrRemote = item.thumbUri;

        if (remote && typeof remote === 'string' && remote.startsWith('http')) {
          thumbSrc = remote;
        } else if (
          localOrRemote &&
          typeof localOrRemote === 'string' &&
          (localOrRemote.startsWith('http') ||
            localOrRemote.startsWith('data:') ||
            localOrRemote.startsWith('blob:'))
        ) {
          thumbSrc = localOrRemote;
        } else if (
          Platform.OS !== 'web' &&
          localOrRemote &&
          typeof localOrRemote === 'string' &&
          localOrRemote.startsWith('file://')
        ) {
          if (base64CacheRef.current.has(localOrRemote)) {
            thumbSrc = base64CacheRef.current.get(localOrRemote);
          } else {
            try {
              const b64 = await FileSystem.readAsStringAsync(localOrRemote, {
                encoding: 'base64',
              });
              const dataUri = `data:image/jpeg;base64,${b64}`;
              base64CacheRef.current.set(localOrRemote, dataUri);
              thumbSrc = dataUri;
            } catch {
              thumbSrc = null;
            }
          }
        }

        const commentsCount = Number(item.commentsCount ?? item.comments_count ?? 0) || 0;
        const hasComments = commentsCount > 0;

        return {
          id: item.id,
          latitude: item.latitude,
          longitude: item.longitude,
          status: item.status === 'fixed' ? 'fixed' : 'open',
          severity: item.severity || 'medium',
          pendingReviewCount: Number(item.pendingReviewCount) || 0,
          isSelected: selectedId === item.id,
          commentsCount,
          hasComments,
          thumbSrc,
        };
      })
    );

    sendCommand({ type: 'SET_MARKERS', markers: serialized });
  }, [mapReady, markers, selectedId, sendCommand]);

  useEffect(() => {
    if (!mapReady || !userLocation) return;
    sendCommand({
      type: 'SET_USER',
      latitude: userLocation.latitude,
      longitude: userLocation.longitude,
      center: false,
    });
  }, [mapReady, userLocation, sendCommand]);

  useEffect(() => {
    pushMarkersToWebView();
  }, [pushMarkersToWebView]);

  const dispatchBridgePayload = useCallback(
    (msg) => {
      if (!msg || !msg.type) return;
      if (msg.type === 'MAP_READY') {
        setMapReady(true);
      } else if (msg.type === 'MARKER_PRESS' && msg.id) {
        onMarkerPress?.(msg.id);
      } else if (msg.type === 'STACK_PRESS' && Array.isArray(msg.ids)) {
        onStackPress?.(msg);
      } else if (msg.type === 'MAP_EMPTY_PRESS') {
        onMapEmptyPress?.();
      } else if (msg.type === 'REGION_CHANGE') {
        onRegionChange?.(msg);
      }
    },
    [onMarkerPress, onStackPress, onMapEmptyPress, onRegionChange]
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;

    const onWindowMessage = (event) => {
      try {
        const parsed =
          typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (parsed && parsed.__olhoMap) {
          dispatchBridgePayload(parsed);
        }
      } catch {
        // Ignora mensagens externas da página
      }
    };

    window.addEventListener('message', onWindowMessage);
    return () => window.removeEventListener('message', onWindowMessage);
  }, [dispatchBridgePayload]);

  const handleNativeMessage = useCallback(
    (event) => {
      try {
        const msg = JSON.parse(event.nativeEvent.data);
        dispatchBridgePayload(msg);
      } catch {
        // Ignora mensagens malformadas
      }
    },
    [dispatchBridgePayload]
  );

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        {React.createElement('iframe', {
          ref: iframeRef,
          srcDoc: htmlSource,
          title: 'Mapa Olho na Via',
          style: {
            width: '100%',
            height: '100%',
            border: 'none',
            display: 'block',
          },
        })}
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <NativeWebView
        ref={webViewRef}
        originWhitelist={['*']}
        source={{ html: htmlSource, baseUrl: 'https://olhonavia.app/' }}
        applicationNameForUserAgent="OlhoNaVia/1.5.0"
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
        mixedContentMode="compatibility"
        onMessage={handleNativeMessage}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  webview: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});

export default LeafletMapView;
