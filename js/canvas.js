/* ==========================================================================
   SmartBoard – Core Canvas Engine, Camera, Backgrounds & Pointer Router
   ========================================================================== */

(function (global) {
  'use strict';

  const SmartBoard = (global.SmartBoard = global.SmartBoard || {});

  const BLACKBOARD_INK = '#f5f7f2';
  const WHITEBOARD_INK = '#1a1d24';
  const MIN_ZOOM = 0.15;
  const MAX_ZOOM = 5.0;

  let canvas = null;
  let ctx = null;
  let stage = null;

  // Offscreen caches
  let inkCanvas = null;
  let inkCtx = null;
  let activeStrokeCanvas = null;
  let activeStrokeCtx = null;
  let chalkGrainPattern = null;

  let dpr = 1;
  let viewWidth = 800;
  let viewHeight = 600;
  let prevViewWidth = 0;
  let prevViewHeight = 0;
  let inkDirty = true;
  let inkCacheCam = { panX: 0, panY: 0, zoom: 1 };
  let inkRebuildTimer = null;
  let renderRequested = false;

  // Hooks provided by app.js
  let callbacks = {};

  // Pointer & Navigation State
  const activePointers = new Map();
  let activePenPointerId = null;
  let gestureMode = 'none'; // 'none' | 'tool' | 'pan' | 'pinch' | 'drag-object' | 'stroke-erase'
  let panStart = null;
  let pinchStart = null;
  let hoverScreenPos = null;
  let spacePanHeld = false;

  // Active drag state for object moving in Select tool, Geometry edit handles, Stroke Eraser & Snap
  let dragObjState = null;
  let editGeomState = null;
  let marqueeState = null;
  let strokeEraseState = null;
  let activeSnapEdge = null;

  // Deterministic chalkboard grain pattern (256x256)
  function getChalkboardPattern(targetCtx) {
    if (chalkGrainPattern) return chalkGrainPattern;
    const pCanvas = document.createElement('canvas');
    pCanvas.width = 256;
    pCanvas.height = 256;
    const pCtx = pCanvas.getContext('2d');
    let seed = 918273;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // Subtle chalk dust smudges & micro-specks
    for (let i = 0; i < 1800; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const r = 0.5 + rand() * 1.4;
      const alpha = 0.012 + rand() * 0.025;
      pCtx.fillStyle = rand() > 0.4 ? `rgba(255, 255, 255, ${alpha})` : `rgba(0, 0, 0, ${alpha * 1.4})`;
      pCtx.beginPath();
      pCtx.arc(x, y, r, 0, Math.PI * 2);
      pCtx.fill();
    }

    chalkGrainPattern = targetCtx.createPattern(pCanvas, 'repeat');
    return chalkGrainPattern;
  }

  function resolveInkColor(color, adaptiveInk, mode) {
    if (adaptiveInk) {
      return mode === 'whiteboard' ? WHITEBOARD_INK : BLACKBOARD_INK;
    }
    return color || (mode === 'whiteboard' ? WHITEBOARD_INK : BLACKBOARD_INK);
  }

  function clampZoom(z) {
    return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
  }

  function screenToWorld(sx, sy, camera) {
    const cam = camera || callbacks.getPage().camera;
    return {
      x: (sx - cam.panX) / cam.zoom,
      y: (sy - cam.panY) / cam.zoom
    };
  }

  function worldToScreen(wx, wy, camera) {
    const cam = camera || callbacks.getPage().camera;
    return {
      x: wx * cam.zoom + cam.panX,
      y: wy * cam.zoom + cam.panY
    };
  }

  function getEventStageCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      sx: e.clientX - rect.left,
      sy: e.clientY - rect.top
    };
  }

  function drawBackground(targetCtx, w, h, page, camera) {
    const mode = page.mode === 'whiteboard' ? 'whiteboard' : 'blackboard';
    const bg = page.background || 'plain';
    const zoom = camera.zoom || 1;

    targetCtx.save();

    if (mode === 'blackboard') {
      const grad = targetCtx.createRadialGradient(w * 0.5, h * 0.45, Math.min(w, h) * 0.1, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
      grad.addColorStop(0, '#193f2d');
      grad.addColorStop(1, '#10291d');
      targetCtx.fillStyle = grad;
      targetCtx.fillRect(0, 0, w, h);

      const grain = getChalkboardPattern(targetCtx);
      if (grain) {
        targetCtx.fillStyle = grain;
        targetCtx.fillRect(0, 0, w, h);
      }
    } else {
      targetCtx.fillStyle = '#fcfcfd';
      targetCtx.fillRect(0, 0, w, h);
    }

    if (bg === 'plain') {
      targetCtx.restore();
      return;
    }

    // Visible world bounds
    const left = -camera.panX / zoom;
    const top = -camera.panY / zoom;
    const right = (w - camera.panX) / zoom;
    const bottom = (h - camera.panY) / zoom;

    targetCtx.translate(camera.panX, camera.panY);
    targetCtx.scale(zoom, zoom);

    const pxLine = 1 / zoom;
    const isDark = mode === 'blackboard';

    if (bg === 'small-grid' || bg === 'large-grid') {
      const step = bg === 'small-grid' ? 24 : 48;
      // Avoid ultra-dense lines when zoomed far out
      const effectiveStep = step * zoom < 6 ? step * 4 : step;
      targetCtx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.095)' : 'rgba(148, 163, 184, 0.34)';
      targetCtx.lineWidth = pxLine;
      targetCtx.beginPath();

      const startX = Math.floor(left / effectiveStep) * effectiveStep;
      for (let x = startX; x <= right; x += effectiveStep) {
        targetCtx.moveTo(x, top);
        targetCtx.lineTo(x, bottom);
      }
      const startY = Math.floor(top / effectiveStep) * effectiveStep;
      for (let y = startY; y <= bottom; y += effectiveStep) {
        targetCtx.moveTo(left, y);
        targetCtx.lineTo(right, y);
      }
      targetCtx.stroke();
    } else if (bg === 'ruled') {
      const step = 36;
      const effectiveStep = step * zoom < 8 ? step * 2 : step;
      targetCtx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(56, 189, 248, 0.35)';
      targetCtx.lineWidth = pxLine;
      targetCtx.beginPath();
      const startY = Math.floor(top / effectiveStep) * effectiveStep;
      for (let y = startY; y <= bottom; y += effectiveStep) {
        targetCtx.moveTo(left, y);
        targetCtx.lineTo(right, y);
      }
      targetCtx.stroke();

      // Classic vertical notebook margin line
      const marginX = 110;
      if (marginX >= left - 4 && marginX <= right + 4) {
        targetCtx.strokeStyle = isDark ? 'rgba(248, 113, 113, 0.34)' : 'rgba(239, 68, 68, 0.38)';
        targetCtx.lineWidth = pxLine * 1.4;
        targetCtx.beginPath();
        targetCtx.moveTo(marginX, top);
        targetCtx.lineTo(marginX, bottom);
        targetCtx.stroke();
      }
    } else if (bg === 'dotted') {
      const step = 28;
      const effectiveStep = step * zoom < 8 ? step * 2 : step;
      targetCtx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.25)' : 'rgba(100, 116, 139, 0.45)';
      const radius = Math.max(0.8 / zoom, 1.35);
      const startX = Math.floor(left / effectiveStep) * effectiveStep;
      const startY = Math.floor(top / effectiveStep) * effectiveStep;
      for (let x = startX; x <= right; x += effectiveStep) {
        for (let y = startY; y <= bottom; y += effectiveStep) {
          targetCtx.beginPath();
          targetCtx.arc(x, y, radius, 0, Math.PI * 2);
          targetCtx.fill();
        }
      }
    } else if (bg === 'graph') {
      const minor = 20;
      const major = 100;

      if (minor * zoom >= 5) {
        targetCtx.strokeStyle = isDark ? 'rgba(74, 222, 128, 0.08)' : 'rgba(14, 165, 233, 0.16)';
        targetCtx.lineWidth = pxLine;
        targetCtx.beginPath();
        const startX = Math.floor(left / minor) * minor;
        for (let x = startX; x <= right; x += minor) {
          targetCtx.moveTo(x, top);
          targetCtx.lineTo(x, bottom);
        }
        const startY = Math.floor(top / minor) * minor;
        for (let y = startY; y <= bottom; y += minor) {
          targetCtx.moveTo(left, y);
          targetCtx.lineTo(right, y);
        }
        targetCtx.stroke();
      }

      targetCtx.strokeStyle = isDark ? 'rgba(74, 222, 128, 0.2)' : 'rgba(14, 165, 233, 0.38)';
      targetCtx.lineWidth = pxLine * 1.35;
      targetCtx.beginPath();
      const startMX = Math.floor(left / major) * major;
      for (let x = startMX; x <= right; x += major) {
        targetCtx.moveTo(x, top);
        targetCtx.lineTo(x, bottom);
      }
      const startMY = Math.floor(top / major) * major;
      for (let y = startMY; y <= bottom; y += major) {
        targetCtx.moveTo(left, y);
        targetCtx.lineTo(right, y);
      }
      targetCtx.stroke();
    }

    targetCtx.restore();
  }

  function isBBoxVisible(bbox, left, top, right, bottom) {
    if (!bbox) return true;
    return bbox.maxX >= left && bbox.minX <= right && bbox.maxY >= top && bbox.minY <= bottom;
  }

  function renderInkObjects(targetCtx, w, h, page, camera, scratchCtx, pixelRatio) {
    targetCtx.save();
    targetCtx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    targetCtx.clearRect(0, 0, w, h);
    targetCtx.translate(camera.panX, camera.panY);
    targetCtx.scale(camera.zoom, camera.zoom);

    const zoom = camera.zoom || 1;
    const pad = 40 / zoom;
    const left = -camera.panX / zoom - pad;
    const top = -camera.panY / zoom - pad;
    const right = (w - camera.panX) / zoom + pad;
    const bottom = (h - camera.panY) / zoom + pad;

    const mode = page.mode;
    const objects = page.objects || [];

    // Pass 1: Coordinate planes underneath ink & curves
    if (SmartBoard.Graphing) {
      for (let i = 0; i < objects.length; i++) {
        const obj = objects[i];
        if (obj.type === 'graph' && obj.kind === 'plane' && isBBoxVisible(obj.bbox, left, top, right, bottom)) {
          SmartBoard.Graphing.renderGraphObject(targetCtx, obj, mode, page);
        }
      }
    }

    // Pass 2: Strokes, Shapes, Geometry, Plot Points & Function/Line Graphs
    for (let i = 0; i < objects.length; i++) {
      const obj = objects[i];
      if (obj.type === 'graph' && obj.kind === 'plane') continue;
      if (!isBBoxVisible(obj.bbox, left, top, right, bottom)) continue;
      if (obj.type === 'stroke') {
        if (obj.tool === 'highlighter' || (obj.opacity < 0.99 && obj.tool !== 'eraser')) {
          // Render uniform translucent strokes cleanly via scratch canvas to prevent joint blotches
          if (scratchCtx) {
            renderStrokeIsolated(targetCtx, obj, mode, w, h, camera, scratchCtx, pixelRatio);
          } else {
            SmartBoard.DrawingTools.renderStroke(targetCtx, obj, mode);
          }
        } else {
          SmartBoard.DrawingTools.renderStroke(targetCtx, obj, mode);
        }
      } else if (obj.type === 'shape') {
        SmartBoard.Shapes.renderShape(targetCtx, obj, mode);
      } else if (obj.type === 'geometry' && SmartBoard.Geometry) {
        SmartBoard.Geometry.renderGeometry(targetCtx, obj, mode);
      } else if (obj.type === 'geometry3d' && SmartBoard.Geometry3D) {
        SmartBoard.Geometry3D.renderSolid3D(targetCtx, obj, mode);
      } else if (obj.type === 'graph' && SmartBoard.Graphing) {
        SmartBoard.Graphing.renderGraphObject(targetCtx, obj, mode, page);
      }
    }

    targetCtx.restore();
  }

  function renderStrokeIsolated(destCtx, obj, mode, w, h, camera, scratchCtx, pixelRatio) {
    scratchCtx.save();
    scratchCtx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    scratchCtx.clearRect(0, 0, w, h);
    scratchCtx.translate(camera.panX, camera.panY);
    scratchCtx.scale(camera.zoom, camera.zoom);
    SmartBoard.DrawingTools.renderStroke(scratchCtx, obj, mode, true);
    scratchCtx.restore();

    destCtx.save();
    destCtx.setTransform(1, 0, 0, 1, 0, 0);
    const baseAlpha = obj.tool === 'highlighter' ? 0.34 * (obj.opacity ?? 1) : (obj.opacity ?? 1);
    destCtx.globalAlpha = baseAlpha;
    destCtx.drawImage(scratchCtx.canvas, 0, 0);
    destCtx.restore();
  }

  function renderMediaLayer(targetCtx, page, layerName, cullBounds = null) {
    if (!SmartBoard.Media) return;
    const objects = page.objects || [];
    for (let i = 0; i < objects.length; i++) {
      const obj = objects[i];
      if (obj.type !== 'media' || obj.visible === false) continue;
      const objLayer = obj.layer === 'front' ? 'front' : 'back';
      if (objLayer !== layerName) continue;
      if (cullBounds && !isBBoxVisible(obj.bbox, cullBounds.left, cullBounds.top, cullBounds.right, cullBounds.bottom)) {
        continue;
      }
      SmartBoard.Media.renderMediaObject(targetCtx, obj);
    }
  }

  function renderTextObjects(targetCtx, page, editingObjectId, cullBounds = null) {
    const objects = page.objects || [];
    for (let i = 0; i < objects.length; i++) {
      const obj = objects[i];
      if (obj.type === 'text' && obj.id !== editingObjectId) {
        if (cullBounds && !isBBoxVisible(obj.bbox, cullBounds.left, cullBounds.top, cullBounds.right, cullBounds.bottom)) {
          continue;
        }
        SmartBoard.TextTools.renderTextObject(targetCtx, obj, page.mode);
      }
    }
  }

  function renderSelectionOutline(targetCtx, obj, camera, page) {
    if (!obj || !obj.bbox) return;
    const pad = 6 / camera.zoom;
    const b = obj.bbox;
    const x = b.minX - pad;
    const y = b.minY - pad;
    const w = b.maxX - b.minX + pad * 2;
    const h = b.maxY - b.minY + pad * 2;

    targetCtx.save();
    targetCtx.strokeStyle = '#38bdf8';
    targetCtx.lineWidth = 1.6 / camera.zoom;
    targetCtx.setLineDash([5 / camera.zoom, 4 / camera.zoom]);
    targetCtx.strokeRect(x, y, w, h);
    targetCtx.setLineDash([]);

    // Corner handles
    const hs = 6 / camera.zoom;
    targetCtx.fillStyle = '#38bdf8';
    const corners = [
      [x, y],
      [x + w, y],
      [x, y + h],
      [x + w, y + h]
    ];
    for (const [cx, cy] of corners) {
      targetCtx.fillRect(cx - hs / 2, cy - hs / 2, hs, hs);
    }
    if (obj.type === 'geometry' && SmartBoard.Geometry) {
      SmartBoard.Geometry.renderSelectionHandles(targetCtx, obj, camera.zoom);
      const hasNativeRotate = SmartBoard.Geometry.getEditHandles(obj, camera.zoom).some((h) => h.kind === 'shape-rotate');
      if (!hasNativeRotate && SmartBoard.Selection) {
        SmartBoard.Selection.renderRotateHandle(targetCtx, obj.bbox, camera.zoom);
      }
    } else if (obj.type === 'geometry3d' && SmartBoard.Geometry3D) {
      SmartBoard.Geometry3D.renderSelectionHandles(targetCtx, obj, camera.zoom);
    } else if (obj.type === 'media' && SmartBoard.Media) {
      SmartBoard.Media.renderSelectionHandles(targetCtx, obj, camera.zoom);
    } else if (obj.type === 'graph' && SmartBoard.Graphing) {
      SmartBoard.Graphing.renderSelectionHandles(targetCtx, obj, camera.zoom);
    } else if (SmartBoard.Selection) {
      SmartBoard.Selection.renderRotateHandle(targetCtx, obj.bbox, camera.zoom);
    }
    targetCtx.restore();
  }

  function render() {
    renderRequested = false;
    if (!canvas || !ctx) return;

    const page = callbacks.getPage();
    if (!page) return;
    const camera = page.camera;

    if (inkDirty) {
      renderInkObjects(inkCtx, viewWidth, viewHeight, page, camera, activeStrokeCtx, dpr);
      inkCacheCam = { panX: camera.panX, panY: camera.panY, zoom: camera.zoom };
      inkDirty = false;
    }

    const z = camera.zoom || 1;
    const tPad = 60 / z;
    const viewBounds = {
      left: -camera.panX / z - tPad,
      top: -camera.panY / z - tPad,
      right: (viewWidth - camera.panX) / z + tPad,
      bottom: (viewHeight - camera.panY) / z + tPad
    };

    // 1. Background (never erased) + Default Back Media Layer (under ink/eraser)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawBackground(ctx, viewWidth, viewHeight, page, camera);
    ctx.save();
    ctx.translate(camera.panX, camera.panY);
    ctx.scale(camera.zoom, camera.zoom);
    renderMediaLayer(ctx, page, 'back', viewBounds);
    ctx.restore();

    // 2. Cached committed ink + shapes (blitted smoothly with relative transform during active pan/zoom)
    const relScale = camera.zoom / (inkCacheCam.zoom || 1);
    const relTx = (camera.panX - inkCacheCam.panX * relScale) * dpr;
    const relTy = (camera.panY - inkCacheCam.panY * relScale) * dpr;

    ctx.save();
    ctx.setTransform(relScale, 0, 0, relScale, relTx, relTy);
    ctx.drawImage(inkCanvas, 0, 0);
    ctx.restore();

    // 3. Active freehand stroke or live shape preview
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const activeStroke = SmartBoard.DrawingTools.getActiveStroke();
    if (activeStroke) {
      if (activeStroke.tool === 'eraser') {
        // Incremental O(1) eraser preview onto cached inkCanvas
        inkCtx.save();
        inkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        inkCtx.translate(camera.panX, camera.panY);
        inkCtx.scale(camera.zoom, camera.zoom);
        SmartBoard.DrawingTools.renderLastEraserSegment(inkCtx, activeStroke);
        inkCtx.restore();
        // Re-draw background + back media + updated inkCanvas cleanly
        drawBackground(ctx, viewWidth, viewHeight, page, camera);
        ctx.save();
        ctx.translate(camera.panX, camera.panY);
        ctx.scale(camera.zoom, camera.zoom);
        renderMediaLayer(ctx, page, 'back', viewBounds);
        ctx.restore();
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(inkCanvas, 0, 0);
        ctx.restore();
      } else if (activeStroke.tool === 'highlighter' || activeStroke.opacity < 0.99) {
        activeStrokeCtx.save();
        activeStrokeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        activeStrokeCtx.clearRect(0, 0, viewWidth, viewHeight);
        activeStrokeCtx.translate(camera.panX, camera.panY);
        activeStrokeCtx.scale(camera.zoom, camera.zoom);
        SmartBoard.DrawingTools.renderStroke(activeStrokeCtx, activeStroke, page.mode, true);
        activeStrokeCtx.restore();

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = activeStroke.tool === 'highlighter'
          ? 0.34 * (activeStroke.opacity ?? 1)
          : (activeStroke.opacity ?? 1);
        ctx.drawImage(activeStrokeCanvas, 0, 0);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(camera.panX, camera.panY);
        ctx.scale(camera.zoom, camera.zoom);
        SmartBoard.DrawingTools.renderStroke(ctx, activeStroke, page.mode);
        ctx.restore();
      }
    }

    const activeShape = SmartBoard.Shapes.getActiveShape();
    if (activeShape) {
      ctx.save();
      ctx.translate(camera.panX, camera.panY);
      ctx.scale(camera.zoom, camera.zoom);
      SmartBoard.Shapes.renderShape(ctx, activeShape, page.mode, true);
      ctx.restore();
    }

    const activeGeom = SmartBoard.Geometry ? SmartBoard.Geometry.getActiveGeometry() : null;
    if (activeGeom) {
      ctx.save();
      ctx.translate(camera.panX, camera.panY);
      ctx.scale(camera.zoom, camera.zoom);
      SmartBoard.Geometry.renderGeometry(ctx, activeGeom, page.mode);
      ctx.restore();
    }

    const activeSolid3D = SmartBoard.Geometry3D ? SmartBoard.Geometry3D.getActiveSolid() : null;
    if (activeSolid3D) {
      ctx.save();
      ctx.translate(camera.panX, camera.panY);
      ctx.scale(camera.zoom, camera.zoom);
      SmartBoard.Geometry3D.renderSolid3D(ctx, activeSolid3D, page.mode);
      ctx.restore();
    }

    // 4. Vector Text & Math Objects + Selection Outline
    ctx.save();
    ctx.translate(camera.panX, camera.panY);
    ctx.scale(camera.zoom, camera.zoom);
    const editingId = SmartBoard.TextTools.getEditingObjectId();
    renderTextObjects(ctx, page, editingId, viewBounds);
    renderMediaLayer(ctx, page, 'front', viewBounds);

    const selectedIds = callbacks.getSelectedIds ? callbacks.getSelectedIds() : (callbacks.getSelectedObjectId() ? [callbacks.getSelectedObjectId()] : []);
    if (selectedIds.length === 1) {
      const selObj = page.objects.find((o) => o.id === selectedIds[0]);
      if (selObj) {
        renderSelectionOutline(ctx, selObj, camera, page);
      }
    } else if (selectedIds.length > 1 && SmartBoard.Selection) {
      const selObjs = selectedIds.map((id) => page.objects.find((o) => o.id === id)).filter(Boolean);
      if (selObjs.length > 1) {
        SmartBoard.Selection.renderMultiSelection(ctx, selObjs, camera.zoom);
      } else if (selObjs.length === 1) {
        renderSelectionOutline(ctx, selObjs[0], camera, page);
      }
    }
    if (marqueeState && SmartBoard.Selection) {
      SmartBoard.Selection.renderMarquee(ctx, marqueeState, camera.zoom);
    }
    ctx.restore();

    // 4.5 Interactive Geometry Instruments (world-space overlay with zoom-invariant handles)
    if (SmartBoard.Instruments) {
      SmartBoard.Instruments.render(ctx, page, camera);
    }

    // 5. Eraser cursor preview (Circle or Square, visually distinct for Area vs Stroke mode)
    const currentTool = callbacks.getTool();
    if (currentTool === 'eraser' && hoverScreenPos && gestureMode !== 'pan' && gestureMode !== 'pinch') {
      const eraserScreenSize = Math.max(5, callbacks.getEraserSize() * camera.zoom);
      const eraserHalf = eraserScreenSize / 2;
      const eraserShape = callbacks.getEraserShape ? callbacks.getEraserShape() : 'circle';
      const eraserMode = callbacks.getEraserMode ? callbacks.getEraserMode() : 'area';

      ctx.save();
      ctx.strokeStyle = page.mode === 'whiteboard' ? 'rgba(15, 23, 42, 0.72)' : 'rgba(255, 255, 255, 0.82)';
      ctx.lineWidth = 1.6;
      if (eraserMode === 'stroke') {
        ctx.setLineDash([4, 3]);
        ctx.fillStyle = page.mode === 'whiteboard' ? 'rgba(239, 68, 68, 0.08)' : 'rgba(248, 113, 113, 0.12)';
      } else {
        ctx.fillStyle = page.mode === 'whiteboard' ? 'rgba(15, 23, 42, 0.05)' : 'rgba(255, 255, 255, 0.06)';
      }

      ctx.beginPath();
      if (eraserShape === 'square') {
        ctx.rect(hoverScreenPos.x - eraserHalf, hoverScreenPos.y - eraserHalf, eraserScreenSize, eraserScreenSize);
      } else {
        ctx.arc(hoverScreenPos.x, hoverScreenPos.y, Math.max(2.5, eraserHalf), 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();

      // Subtle crosshair dot in Stroke Eraser mode so Area vs Stroke is clear at a glance
      if (eraserMode === 'stroke') {
        ctx.setLineDash([]);
        ctx.strokeStyle = '#f87171';
        ctx.lineWidth = 1.4;
        const c = 4;
        ctx.beginPath();
        ctx.moveTo(hoverScreenPos.x - c, hoverScreenPos.y - c);
        ctx.lineTo(hoverScreenPos.x + c, hoverScreenPos.y + c);
        ctx.moveTo(hoverScreenPos.x + c, hoverScreenPos.y - c);
        ctx.lineTo(hoverScreenPos.x - c, hoverScreenPos.y + c);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  function requestRender() {
    if (!renderRequested) {
      renderRequested = true;
      global.requestAnimationFrame(render);
    }
  }

  function markInkDirty() {
    if (inkRebuildTimer) {
      clearTimeout(inkRebuildTimer);
      inkRebuildTimer = null;
    }
    inkDirty = true;
    requestRender();
  }

  function scheduleInkRebuild() {
    if (inkRebuildTimer) clearTimeout(inkRebuildTimer);
    inkRebuildTimer = setTimeout(() => {
      inkRebuildTimer = null;
      inkDirty = true;
      requestRender();
    }, 95);
  }

  /**
   * Renders any page cleanly onto an arbitrary Canvas2D context (for thumbnails & PNG/PDF exports).
   */
  function renderPageToContext(targetCtx, width, height, page, cameraOverride, pixelRatio = 1) {
    const cam = cameraOverride || page.camera || { panX: 0, panY: 0, zoom: 1 };
    targetCtx.save();
    targetCtx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    drawBackground(targetCtx, width, height, page, cam);

    // Default Back Media Layer (under annotations)
    targetCtx.save();
    targetCtx.translate(cam.panX, cam.panY);
    targetCtx.scale(cam.zoom, cam.zoom);
    renderMediaLayer(targetCtx, page, 'back', null);
    targetCtx.restore();

    // Offscreen ink layer so eraser destination-out NEVER touches the background or media
    const offInk = document.createElement('canvas');
    offInk.width = Math.max(1, Math.round(width * pixelRatio));
    offInk.height = Math.max(1, Math.round(height * pixelRatio));
    const offInkCtx = offInk.getContext('2d');

    const offScratch = document.createElement('canvas');
    offScratch.width = offInk.width;
    offScratch.height = offInk.height;
    const offScratchCtx = offScratch.getContext('2d');

    renderInkObjects(offInkCtx, width, height, page, cam, offScratchCtx, pixelRatio);

    targetCtx.setTransform(1, 0, 0, 1, 0, 0);
    targetCtx.drawImage(offInk, 0, 0);

    targetCtx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    targetCtx.translate(cam.panX, cam.panY);
    targetCtx.scale(cam.zoom, cam.zoom);
    renderTextObjects(targetCtx, page, null);
    renderMediaLayer(targetCtx, page, 'front', null);
    targetCtx.restore();
  }

  function getContentBounds(page) {
    const objects = page.objects || [];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let hasVisible = false;

    for (const obj of objects) {
      if (obj.type === 'stroke' && obj.tool === 'eraser') continue;
      const b = obj.bbox;
      if (!b) continue;
      hasVisible = true;
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    }

    if (!hasVisible) return null;
    return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
  }

  function getPdfContentBounds(page) {
    const objects = page?.objects || [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let found = false;
    for (const obj of objects) {
      if (obj.type !== 'media' || obj.mediaKind !== 'pdf-page' || obj.visible === false || !obj.bbox) continue;
      found = true;
      if (obj.bbox.minX < minX) minX = obj.bbox.minX;
      if (obj.bbox.minY < minY) minY = obj.bbox.minY;
      if (obj.bbox.maxX > maxX) maxX = obj.bbox.maxX;
      if (obj.bbox.maxY > maxY) maxY = obj.bbox.maxY;
    }
    return found ? { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY } : null;
  }

  function fitPdfCameraToViewport(page) {
    if (!page || viewWidth < 40 || viewHeight < 40) return false;
    const pdfBounds = getPdfContentBounds(page);
    if (!pdfBounds) return false;
    const availW = Math.max(80, viewWidth * 0.94);
    const availH = Math.max(80, viewHeight * 0.92);
    const bw = Math.max(40, pdfBounds.width);
    const bh = Math.max(40, pdfBounds.height);
    const zoom = clampZoom(Math.min(availW / bw, availH / bh, 4.0));
    const cx = pdfBounds.minX + pdfBounds.width * 0.5;
    const cy = pdfBounds.minY + pdfBounds.height * 0.5;
    page.camera = {
      zoom,
      panX: viewWidth * 0.5 - cx * zoom,
      panY: viewHeight * 0.5 - cy * zoom,
      autoFitPdf: true
    };
    return true;
  }

  function syncPdfViewportOnSwitch(page) {
    if (!page) return;
    const cam = page.camera || { panX: 0, panY: 0, zoom: 1 };
    const isDefaultCam = Math.abs((cam.zoom || 1) - 1) < 0.005 && Math.abs(cam.panX || 0) < 1 && Math.abs(cam.panY || 0) < 1;
    if (cam.autoFitPdf === true || (cam.autoFitPdf !== false && isDefaultCam)) {
      if (fitPdfCameraToViewport(page)) {
        inkDirty = true;
        requestRender();
        callbacks.onCameraChange(page.camera);
      }
    }
  }

  function zoomBy(factor, anchorX, anchorY) {
    const page = callbacks.getPage();
    if (!page) return;
    const cam = page.camera;
    const ax = anchorX ?? viewWidth / 2;
    const ay = anchorY ?? viewHeight / 2;

    const oldZoom = cam.zoom;
    const newZoom = clampZoom(oldZoom * factor);
    if (Math.abs(newZoom - oldZoom) < 0.0001) return;

    const wx = (ax - cam.panX) / oldZoom;
    const wy = (ay - cam.panY) / oldZoom;
    cam.zoom = newZoom;
    cam.panX = ax - wx * newZoom;
    cam.panY = ay - wy * newZoom;
    cam.autoFitPdf = false;

    inkDirty = true;
    requestRender();
    callbacks.onCameraChange(cam);
  }

  function resetZoom() {
    const page = callbacks.getPage();
    if (!page) return;
    page.camera = { panX: 0, panY: 0, zoom: 1, autoFitPdf: false };
    inkDirty = true;
    requestRender();
    callbacks.onCameraChange(page.camera);
  }

  function fitToScreen() {
    const page = callbacks.getPage();
    if (!page) return;
    const pdfBounds = getPdfContentBounds(page);
    if (pdfBounds && page.objects.every((o) => o.type === 'media' || !o.bbox)) {
      fitPdfCameraToViewport(page);
      inkDirty = true;
      requestRender();
      callbacks.onCameraChange(page.camera);
      return;
    }
    const bounds = getContentBounds(page);
    if (!bounds) {
      resetZoom();
      return;
    }

    const padding = pdfBounds ? 16 : 48;
    const availW = Math.max(120, viewWidth - padding * 2);
    const availH = Math.max(120, viewHeight - padding * 2);
    const bw = Math.max(40, bounds.width);
    const bh = Math.max(40, bounds.height);
    const zoom = clampZoom(Math.min(availW / bw, availH / bh, 2.2));
    const cx = bounds.minX + bounds.width / 2;
    const cy = bounds.minY + bounds.height / 2;

    page.camera = {
      zoom,
      panX: viewWidth / 2 - cx * zoom,
      panY: viewHeight / 2 - cy * zoom,
      autoFitPdf: Boolean(pdfBounds)
    };
    inkDirty = true;
    requestRender();
    callbacks.onCameraChange(page.camera);
  }

  function hitTestSingle(page, obj, wx, wy, tol) {
    if (!obj || (SmartBoard.Selection && !SmartBoard.Selection.isSelectable(obj))) return false;
    const b = obj.bbox;
    if (!b) return false;
    if (wx < b.minX - tol || wx > b.maxX + tol || wy < b.minY - tol || wy > b.maxY + tol) return false;
    if (obj.type === 'text') {
      if (obj.rotation && SmartBoard.Selection && obj.textWidth && obj.textHeight) {
        const lp = SmartBoard.Selection.rotatePoint(wx, wy, obj.x + obj.textWidth * 0.5, obj.y + obj.textHeight * 0.5, -obj.rotation);
        return lp.x >= obj.x - tol && lp.x <= obj.x + obj.textWidth + tol && lp.y >= obj.y - tol && lp.y <= obj.y + obj.textHeight + tol;
      }
      return true;
    }
    if (obj.type === 'shape') return SmartBoard.Shapes.hitTest(obj, wx, wy, tol);
    if (obj.type === 'geometry' && SmartBoard.Geometry) return SmartBoard.Geometry.hitTest(obj, wx, wy, tol);
    if (obj.type === 'geometry3d' && SmartBoard.Geometry3D) return SmartBoard.Geometry3D.hitTest(obj, wx, wy, tol);
    if (obj.type === 'media' && SmartBoard.Media) return SmartBoard.Media.hitTest(obj, wx, wy, tol);
    if (obj.type === 'graph' && SmartBoard.Graphing) return SmartBoard.Graphing.hitTest(obj, wx, wy, tol, page);
    if (obj.type === 'stroke') return SmartBoard.DrawingTools.hitTest(obj, wx, wy, tol);
    return false;
  }

  function hitTestObject(page, wx, wy) {
    const objects = page.objects || [];
    const tol = 8 / (page.camera?.zoom || 1);

    // Pass 0: Annotations & front media, Pass 1: Back media (behind annotations), Pass 2: Coordinate plane
    for (let pass = 0; pass < 3; pass++) {
      for (let i = objects.length - 1; i >= 0; i--) {
        const obj = objects[i];
        if (obj.type === 'stroke' && obj.tool === 'eraser') continue;
        const isPlane = obj.type === 'graph' && obj.kind === 'plane';
        const isBackMedia = obj.type === 'media' && obj.layer !== 'front';
        const match =
          (pass === 0 && !isPlane && !isBackMedia) ||
          (pass === 1 && isBackMedia) ||
          (pass === 2 && isPlane);
        if (!match) continue;
        if (hitTestSingle(page, obj, wx, wy, tol)) return obj;
      }
    }
    return null;
  }

  function translateObject(obj, dx, dy, page = null) {
    if (obj.type === 'text') {
      return {
        ...obj,
        x: obj.x + dx,
        y: obj.y + dy,
        bbox: {
          minX: obj.bbox.minX + dx,
          minY: obj.bbox.minY + dy,
          maxX: obj.bbox.maxX + dx,
          maxY: obj.bbox.maxY + dy
        }
      };
    }
    if (obj.type === 'shape') {
      const moved = {
        ...obj,
        x1: obj.x1 + dx,
        y1: obj.y1 + dy,
        x2: obj.x2 + dx,
        y2: obj.y2 + dy,
        cx: obj.cx !== undefined ? obj.cx + dx : undefined,
        cy: obj.cy !== undefined ? obj.cy + dy : undefined,
        points: obj.points ? obj.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) : null
      };
      moved.bbox = SmartBoard.Shapes.computeBBox(moved);
      return moved;
    }
    if (obj.type === 'geometry' && SmartBoard.Geometry) {
      return SmartBoard.Geometry.translateGeometry(obj, dx, dy);
    }
    if (obj.type === 'geometry3d' && SmartBoard.Geometry3D) {
      return SmartBoard.Geometry3D.translateSolid(obj, dx, dy);
    }
    if (obj.type === 'media' && SmartBoard.Media) {
      return SmartBoard.Media.translateMedia(obj, dx, dy);
    }
    if (obj.type === 'graph' && SmartBoard.Graphing) {
      return SmartBoard.Graphing.translateGraphObject(obj, dx, dy, page);
    }
    if (obj.type === 'stroke') {
      const moved = {
        ...obj,
        points: obj.points.map((p) => ({ x: p.x + dx, y: p.y + dy, p: p.p }))
      };
      moved.bbox = SmartBoard.DrawingTools.computeBBox(moved);
      return moved;
    }
    return obj;
  }

  function resize() {
    if (!canvas || !stage) return;
    const rect = stage.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    const nextDpr = Math.min(global.devicePixelRatio || 1, 2.5);

    const oldW = prevViewWidth || viewWidth;
    const oldH = prevViewHeight || viewHeight;
    const sizeChanged = prevViewWidth > 0 && prevViewHeight > 0 && (prevViewWidth !== w || prevViewHeight !== h);

    viewWidth = w;
    viewHeight = h;
    prevViewWidth = w;
    prevViewHeight = h;
    dpr = nextDpr;

    if (sizeChanged && callbacks.getPage) {
      const page = callbacks.getPage();
      if (page && getPdfContentBounds(page)) {
        const cam = page.camera || { panX: 0, panY: 0, zoom: 1 };
        const isDefaultCam = Math.abs((cam.zoom || 1) - 1) < 0.005 && Math.abs(cam.panX || 0) < 1 && Math.abs(cam.panY || 0) < 1;
        if (cam.autoFitPdf === true || (cam.autoFitPdf !== false && isDefaultCam)) {
          fitPdfCameraToViewport(page);
          inkDirty = true;
          if (callbacks.onCameraChange) callbacks.onCameraChange(page.camera);
        } else {
          cam.panX += (w - oldW) * 0.5;
          cam.panY += (h - oldH) * 0.5;
          inkDirty = true;
          if (callbacks.onCameraChange) callbacks.onCameraChange(cam);
        }
      }
    }

    const pxW = Math.round(w * dpr);
    const pxH = Math.round(h * dpr);

    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
      inkCanvas.width = pxW;
      inkCanvas.height = pxH;
      activeStrokeCanvas.width = pxW;
      activeStrokeCanvas.height = pxH;
      inkDirty = true;
    }

    requestRender();
  }

  function eraseWholeStrokesAt(page, wx, wy) {
    const eraserSize = callbacks.getEraserSize();
    const eraserShape = callbacks.getEraserShape ? callbacks.getEraserShape() : 'circle';
    const zoom = page.camera?.zoom || 1;
    const objects = page.objects || [];

    // Check top-most matching stroke or freehand-shape at (wx, wy)
    for (let i = objects.length - 1; i >= 0; i--) {
      const obj = objects[i];
      const isErasableStroke =
        (obj.type === 'stroke' && obj.tool !== 'eraser') ||
        (obj.type === 'shape' && obj.shape === 'freehand-shape');
      if (!isErasableStroke) continue;

      if (SmartBoard.DrawingTools.hitTestForEraser(obj, wx, wy, eraserSize, eraserShape, zoom)) {
        if (strokeEraseState && !strokeEraseState.snapshotPushed) {
          callbacks.pushUndoSnapshot();
          strokeEraseState.snapshotPushed = true;
        }
        objects.splice(i, 1);
        if (callbacks.getSelectedObjectId() === obj.id) {
          callbacks.setSelectedObjectId(null);
        }
        if (strokeEraseState) {
          strokeEraseState.removedAny = true;
        }
        inkDirty = true;
        return true;
      }
    }
    return false;
  }

  function sweepStrokeEraser(page, x0, y0, x1, y1) {
    const eraserSize = callbacks.getEraserSize();
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const step = Math.max(2, eraserSize * 0.3);
    const steps = Math.max(1, Math.ceil(dist / step));
    let anyRemoved = false;
    for (let s = 0; s <= steps; s++) {
      const t = steps === 0 ? 1 : s / steps;
      const wx = x0 + (x1 - x0) * t;
      const wy = y0 + (y1 - y0) * t;
      while (eraseWholeStrokesAt(page, wx, wy)) {
        anyRemoved = true;
        // On a single static click without drag, remove only the topmost stroke at that point
        if (dist < 1) break;
      }
    }
    return anyRemoved;
  }

  function handlePointerDown(e) {
    // Ignore if interacting with UI overlay
    if (e.target !== canvas) return;

    // Ensure ink cache matches current camera before starting any new stroke/eraser
    if (inkRebuildTimer) {
      clearTimeout(inkRebuildTimer);
      inkRebuildTimer = null;
      inkDirty = true;
      render();
    }

    // Palm rejection: if active stylus pen is in contact, ignore simultaneous touch events
    if (e.pointerType === 'pen') {
      activePenPointerId = e.pointerId;
    } else if (e.pointerType === 'touch' && activePenPointerId !== null) {
      return;
    }

    const { sx, sy } = getEventStageCoords(e);
    hoverScreenPos = { x: sx, y: sy };
    activePointers.set(e.pointerId, { sx, sy, type: e.pointerType });

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (_err) {
      // Safe fallback if pointer capture unavailable
    }

    // Two-finger pinch-to-zoom & pan on touch devices
    if (activePointers.size === 2) {
      // Cancel any stray accidental 1-finger stroke that just began before 2nd finger landed
      if (gestureMode === 'stroke-erase') {
        strokeEraseState = null;
      }
      if (gestureMode === 'marquee') {
        marqueeState = null;
      }
      if (gestureMode === 'edit-geometry') {
        editGeomState = null;
      }
      if (gestureMode === 'tool') {
        SmartBoard.DrawingTools.cancelStroke();
        SmartBoard.Shapes.cancelShape();
        if (SmartBoard.Geometry) SmartBoard.Geometry.cancelGeometry();
        inkDirty = true;
      }

      const pts = Array.from(activePointers.values());
      const cx = (pts[0].sx + pts[1].sx) / 2;
      const cy = (pts[0].sy + pts[1].sy) / 2;
      const dist = Math.hypot(pts[1].sx - pts[0].sx, pts[1].sy - pts[0].sy) || 1;
      const cam = callbacks.getPage().camera;

      gestureMode = 'pinch';
      pinchStart = {
        dist,
        cx,
        cy,
        zoom: cam.zoom,
        panX: cam.panX,
        panY: cam.panY
      };
      requestRender();
      return;
    }

    if (activePointers.size > 2) return;

    const tool = callbacks.getTool();
    const isPanRequest = e.button === 1 || spacePanHeld || tool === 'pan';

    if (isPanRequest) {
      const cam = callbacks.getPage().camera;
      gestureMode = 'pan';
      stage.classList.add('panning');
      panStart = { sx, sy, panX: cam.panX, panY: cam.panY };
      return;
    }

    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const page = callbacks.getPage();
    const world = screenToWorld(sx, sy, page.camera);

    // Check interactive geometry instruments first (handles & bodies prevent accidental ink while positioning)
    if (SmartBoard.Instruments && SmartBoard.Instruments.handlePointerDown(world.x, world.y, page.camera)) {
      gestureMode = 'instrument';
      requestRender();
      return;
    }

    if (tool === 'select') {
      const selIds = callbacks.getSelectedIds ? callbacks.getSelectedIds() : (callbacks.getSelectedObjectId() ? [callbacks.getSelectedObjectId()] : []);
      const selObjs = selIds.map((id) => page.objects.find((o) => o.id === id)).filter((o) => o && (!SmartBoard.Selection || SmartBoard.Selection.isSelectable(o)));
      const selMode = callbacks.getSelectionMode ? callbacks.getSelectionMode() : 'rectangle';
      const tol = 8 / (page.camera?.zoom || 1);

      if (selObjs.length === 1) {
        const currentSel = selObjs[0];
        if (currentSel.type === 'text' && currentSel.bbox) {
          const pad = 6 / page.camera.zoom;
          const tw = currentSel.textWidth || (currentSel.bbox.maxX - currentSel.bbox.minX);
          const th = currentSel.textHeight || (currentSel.bbox.maxY - currentSel.bbox.minY);
          let hx = currentSel.x + tw + pad;
          let hy = currentSel.y + th + pad;
          if (currentSel.rotation && SmartBoard.Selection) {
            const rp = SmartBoard.Selection.rotatePoint(hx, hy, currentSel.x + tw * 0.5, currentSel.y + th * 0.5, currentSel.rotation);
            hx = rp.x;
            hy = rp.y;
          }
          if (Math.hypot(world.x - hx, world.y - hy) <= 18 / Math.max(0.25, page.camera.zoom)) {
            callbacks.pushUndoSnapshot();
            editGeomState = {
              id: currentSel.id,
              engineType: 'text-resize',
              origObj: currentSel,
              startWorldX: world.x,
              startWorldY: world.y,
              moved: false
            };
            gestureMode = 'edit-geometry';
            requestRender();
            return;
          }
        }
        const engine = currentSel.type === 'geometry'
          ? SmartBoard.Geometry
          : currentSel.type === 'geometry3d'
            ? SmartBoard.Geometry3D
            : currentSel.type === 'media'
              ? SmartBoard.Media
              : currentSel.type === 'graph'
                ? SmartBoard.Graphing
                : null;
        if (engine) {
          const handleHit = engine.hitTestHandle(currentSel, world.x, world.y, page.camera.zoom);
          if (handleHit) {
            callbacks.pushUndoSnapshot();
            editGeomState = {
              id: currentSel.id,
              engineType: currentSel.type,
              origObj: currentSel,
              handle: handleHit,
              moved: false
            };
            gestureMode = 'edit-geometry';
            requestRender();
            return;
          }
        }
        // Universal interactive rotation handle for strokes, shapes, text, and non-rotated geometry objects
        const hasOwnRotate = currentSel.type === 'geometry3d' || currentSel.type === 'media' || (currentSel.type === 'geometry' && SmartBoard.Geometry && SmartBoard.Geometry.getEditHandles(currentSel, page.camera.zoom).some((h) => h.kind === 'shape-rotate'));
        if (!hasOwnRotate && !(currentSel.type === 'graph' && currentSel.kind === 'plane') && SmartBoard.Selection && SmartBoard.Selection.hitTestRotateHandle(currentSel.bbox, world.x, world.y, page.camera.zoom)) {
          const cb = currentSel.bbox;
          const pivotX = (cb.minX + cb.maxX) * 0.5;
          const pivotY = (cb.minY + cb.maxY) * 0.5;
          callbacks.pushUndoSnapshot();
          editGeomState = {
            engineType: 'group-rotate',
            pivotX,
            pivotY,
            startAngle: Math.atan2(world.y - pivotY, world.x - pivotX),
            origObjs: [JSON.parse(JSON.stringify(currentSel))],
            moved: false
          };
          gestureMode = 'edit-geometry';
          requestRender();
          return;
        }
      } else if (selObjs.length > 1 && SmartBoard.Selection) {
        const comboBox = SmartBoard.Selection.computeCombinedBBox(selObjs);
        if (!selObjs.every((o) => o.type === 'graph' && o.kind === 'plane') && SmartBoard.Selection.hitTestRotateHandle(comboBox, world.x, world.y, page.camera.zoom)) {
          const pivotX = (comboBox.minX + comboBox.maxX) * 0.5;
          const pivotY = (comboBox.minY + comboBox.maxY) * 0.5;
          callbacks.pushUndoSnapshot();
          editGeomState = {
            engineType: 'group-rotate',
            pivotX,
            pivotY,
            startAngle: Math.atan2(world.y - pivotY, world.x - pivotX),
            origObjs: selObjs.map((o) => JSON.parse(JSON.stringify(o))),
            moved: false
          };
          gestureMode = 'edit-geometry';
          requestRender();
          return;
        }
        const cornerHit = SmartBoard.Selection.getMultiResizeHandleAt(comboBox, world.x, world.y, page.camera.zoom);
        if (cornerHit) {
          callbacks.pushUndoSnapshot();
          editGeomState = {
            engineType: 'multi-resize',
            cornerId: cornerHit.id,
            origBox: comboBox,
            origObjs: selObjs.map((o) => ({ ...o })),
            moved: false
          };
          gestureMode = 'edit-geometry';
          requestRender();
          return;
        }
      }

      // If pointer lands on an already-selected object or anywhere inside its dashed selection box, drag selected object(s)
      const hitSelected = selObjs.some((o) => hitTestSingle(page, o, world.x, world.y, tol));
      const isOnlyBackgroundPlane = selObjs.length > 0 && selObjs.every((o) => o.type === 'graph' && o.kind === 'plane');
      const boxPad = Math.max(tol, 16 / Math.max(0.25, page.camera?.zoom || 1));
      const inComboBox = selObjs.length >= 1 && !isOnlyBackgroundPlane && SmartBoard.Selection && (() => {
        const cb = SmartBoard.Selection.computeCombinedBBox(selObjs);
        return cb && world.x >= cb.minX - boxPad && world.x <= cb.maxX + boxPad && world.y >= cb.minY - boxPad && world.y <= cb.maxY + boxPad;
      })();
      if (hitSelected || inComboBox) {
        callbacks.pushUndoSnapshot();
        dragObjState = {
          items: selObjs.map((o) => ({ id: o.id, origObj: o })),
          startWorldX: world.x,
          startWorldY: world.y,
          lastWorldX: world.x,
          lastWorldY: world.y,
          moved: false
        };
        gestureMode = 'drag-object';
        requestRender();
        return;
      }

      const hit = hitTestObject(page, world.x, world.y);
      if (selMode === 'lasso') {
        marqueeState = {
          mode: 'lasso',
          startX: world.x,
          startY: world.y,
          curX: world.x,
          curY: world.y,
          points: [{ x: world.x, y: world.y }],
          hitFallbackId: hit ? hit.id : null
        };
        gestureMode = 'marquee';
        requestRender();
        return;
      }

      // Rectangle mode: foreground unselected object selects & drags immediately (preserving single-click workflow & groups)
      if (hit && !(hit.type === 'graph' && hit.kind === 'plane')) {
        const nextIds = SmartBoard.Selection
          ? SmartBoard.Selection.expandGroupIds(page, [hit.id])
          : [hit.id];
        if (callbacks.setSelectedIds) callbacks.setSelectedIds(nextIds);
        else callbacks.setSelectedObjectId(hit.id);
        const dragObjs = nextIds.map((id) => page.objects.find((o) => o.id === id)).filter(Boolean);
        callbacks.pushUndoSnapshot();
        dragObjState = {
          items: dragObjs.map((o) => ({ id: o.id, origObj: o })),
          startWorldX: world.x,
          startWorldY: world.y,
          lastWorldX: world.x,
          lastWorldY: world.y,
          moved: false
        };
        gestureMode = 'drag-object';
        requestRender();
        return;
      }

      // Empty canvas or background plane -> start Rectangle Selection Box
      marqueeState = {
        mode: 'rectangle',
        startX: world.x,
        startY: world.y,
        curX: world.x,
        curY: world.y,
        points: null,
        hitFallbackId: hit ? hit.id : null
      };
      gestureMode = 'marquee';
      requestRender();
      return;
    }

    if (tool === 'plot-point' && SmartBoard.Graphing && callbacks.placePlotPointAt) {
      callbacks.placePlotPointAt(world.x, world.y);
      return;
    }

    if (tool === 'text') {
      const hit = hitTestObject(page, world.x, world.y);
      if (hit && hit.type === 'text') {
        callbacks.setSelectedObjectId(hit.id);
        SmartBoard.TextTools.openEditorForObject(hit);
      } else {
        SmartBoard.TextTools.openEditorAt(world.x, world.y);
      }
      return;
    }

    if (tool === 'shape') {
      gestureMode = 'tool';
      const shapeCfg = callbacks.getShapeConfig(page.mode);
      activeSnapEdge = shapeCfg.shape === 'line' && SmartBoard.Instruments
        ? SmartBoard.Instruments.findSnapEdge(world.x, world.y, page.camera.zoom)
        : null;
      const sxw = activeSnapEdge ? activeSnapEdge.projX : world.x;
      const syw = activeSnapEdge ? activeSnapEdge.projY : world.y;
      SmartBoard.Shapes.startShape(sxw, syw, shapeCfg);
      requestRender();
      return;
    }

    if (tool === 'geometry' && SmartBoard.Geometry) {
      gestureMode = 'tool';
      SmartBoard.Geometry.startGeometry(world.x, world.y, callbacks.getGeometryConfig(page.mode), page);
      requestRender();
      return;
    }

    if (tool === 'geometry3d' && SmartBoard.Geometry3D) {
      gestureMode = 'tool';
      SmartBoard.Geometry3D.startSolid(world.x, world.y, callbacks.getSolid3DConfig(page.mode));
      requestRender();
      return;
    }

    if (tool === 'eraser' && callbacks.getEraserMode && callbacks.getEraserMode() === 'stroke') {
      gestureMode = 'stroke-erase';
      strokeEraseState = {
        snapshotPushed: false,
        removedAny: false,
        lastWorldX: world.x,
        lastWorldY: world.y
      };
      eraseWholeStrokesAt(page, world.x, world.y);
      requestRender();
      return;
    }

    // Freehand tools: pen, chalk, pencil, highlighter, area eraser
    gestureMode = 'tool';
    activeSnapEdge = (tool !== 'eraser' && SmartBoard.Instruments)
      ? SmartBoard.Instruments.findSnapEdge(world.x, world.y, page.camera.zoom)
      : null;
    const startX = activeSnapEdge ? activeSnapEdge.projX : world.x;
    const startY = activeSnapEdge ? activeSnapEdge.projY : world.y;
    const initPressure = e.pointerType === 'pen' ? (e.pressure > 0 ? e.pressure : 0.5) : 0.5;
    SmartBoard.DrawingTools.startStroke(
      tool,
      startX,
      startY,
      initPressure,
      callbacks.getBrushConfig(tool, page.mode)
    );
    requestRender();
  }

  function handlePointerMove(e) {
    const { sx, sy } = getEventStageCoords(e);
    hoverScreenPos = { x: sx, y: sy };

    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { sx, sy, type: e.pointerType });
    }

    if (gestureMode === 'pinch' && activePointers.size >= 2 && pinchStart) {
      const pts = Array.from(activePointers.values());
      const cx = (pts[0].sx + pts[1].sx) / 2;
      const cy = (pts[0].sy + pts[1].sy) / 2;
      const dist = Math.hypot(pts[1].sx - pts[0].sx, pts[1].sy - pts[0].sy) || 1;
      const page = callbacks.getPage();
      const newZoom = clampZoom(pinchStart.zoom * (dist / pinchStart.dist));
      const wx = (pinchStart.cx - pinchStart.panX) / pinchStart.zoom;
      const wy = (pinchStart.cy - pinchStart.panY) / pinchStart.zoom;

      page.camera.zoom = newZoom;
      page.camera.panX = cx - wx * newZoom;
      page.camera.panY = cy - wy * newZoom;
      page.camera.autoFitPdf = false;
      requestRender();
      callbacks.onCameraChange(page.camera);
      return;
    }

    if (gestureMode === 'pan' && panStart) {
      const page = callbacks.getPage();
      page.camera.panX = panStart.panX + (sx - panStart.sx);
      page.camera.panY = panStart.panY + (sy - panStart.sy);
      page.camera.autoFitPdf = false;
      requestRender();
      return;
    }

    const page = callbacks.getPage();
    const world = screenToWorld(sx, sy, page.camera);

    if (gestureMode === 'instrument' && SmartBoard.Instruments) {
      SmartBoard.Instruments.handlePointerMove(world.x, world.y, page.camera, e.shiftKey);
      return;
    }

    if (gestureMode === 'marquee' && marqueeState) {
      marqueeState.curX = world.x;
      marqueeState.curY = world.y;
      if (marqueeState.mode === 'lasso' && marqueeState.points) {
        const lastPt = marqueeState.points[marqueeState.points.length - 1];
        const minStep = 2.5 / Math.max(0.25, page.camera.zoom || 1);
        if (Math.hypot(world.x - lastPt.x, world.y - lastPt.y) >= minStep) {
          marqueeState.points.push({ x: world.x, y: world.y });
        }
      }
      requestRender();
      return;
    }

    if (gestureMode === 'edit-geometry' && editGeomState) {
      if (editGeomState.engineType === 'group-rotate' && SmartBoard.Selection) {
        const curAng = Math.atan2(world.y - editGeomState.pivotY, world.x - editGeomState.pivotX);
        let delta = curAng - editGeomState.startAngle;
        if (e.shiftKey) {
          delta = Math.round(delta / (Math.PI / 12)) * (Math.PI / 12);
        }
        editGeomState.moved = true;
        for (const orig of editGeomState.origObjs) {
          const iObj = page.objects.findIndex((o) => o.id === orig.id);
          if (iObj !== -1) {
            page.objects[iObj] = SmartBoard.Selection.rotateObject(orig, editGeomState.pivotX, editGeomState.pivotY, delta, page);
          }
        }
        SmartBoard.Graphing?.refreshLinkedBBoxes?.(page);
        inkDirty = true;
        if (callbacks.onSelectionMutated) callbacks.onSelectionMutated();
        requestRender();
        return;
      }
      if (editGeomState.engineType === 'multi-resize' && SmartBoard.Selection) {
        const ob = editGeomState.origBox;
        const nb = { ...ob };
        const cid = editGeomState.cornerId;
        const minSpan = 20;
        if (cid.includes('e')) nb.maxX = Math.max(ob.minX + minSpan, world.x);
        if (cid.includes('w')) nb.minX = Math.min(ob.maxX - minSpan, world.x);
        if (cid.includes('s')) nb.maxY = Math.max(ob.minY + minSpan, world.y);
        if (cid.includes('n')) nb.minY = Math.min(ob.maxY - minSpan, world.y);
        editGeomState.moved = true;
        for (const orig of editGeomState.origObjs) {
          const iObj = page.objects.findIndex((o) => o.id === orig.id);
          if (iObj !== -1) {
            page.objects[iObj] = SmartBoard.Selection.scaleObjectInGroup(orig, ob, nb, page);
          }
        }
        SmartBoard.Graphing?.refreshLinkedBBoxes?.(page);
        inkDirty = true;
        if (callbacks.onSelectionMutated) callbacks.onSelectionMutated();
        requestRender();
        return;
      }
      const idx = page.objects.findIndex((o) => o.id === editGeomState.id);
      if (idx !== -1 && editGeomState.engineType === 'text-resize') {
        const orig = editGeomState.origObj;
        const origW = Math.max(20, orig.bbox.maxX - orig.bbox.minX);
        const origH = Math.max(20, orig.bbox.maxY - orig.bbox.minY);
        const curW = Math.max(20, world.x - orig.x);
        const curH = Math.max(20, world.y - orig.y);
        const scale = Math.max(curW / origW, curH / origH);
        const nextSize = (orig.fontSize || 26) * scale;
        editGeomState.moved = true;
        page.objects[idx] = SmartBoard.TextTools.resizeTextObject(orig, nextSize);
        if (callbacks.onSelectionMutated) callbacks.onSelectionMutated();
        requestRender();
        return;
      }
      const engine = editGeomState.engineType === 'graph'
        ? SmartBoard.Graphing
        : editGeomState.engineType === 'geometry3d'
          ? SmartBoard.Geometry3D
          : editGeomState.engineType === 'media'
            ? SmartBoard.Media
            : SmartBoard.Geometry;
      if (idx !== -1 && engine) {
        editGeomState.moved = true;
        page.objects[idx] = engine.applyHandleDrag(
          editGeomState.origObj,
          editGeomState.handle,
          world.x,
          world.y,
          e.shiftKey
        );
        if (editGeomState.engineType === 'graph' && page.objects[idx].kind === 'plane') {
          SmartBoard.Graphing.refreshLinkedBBoxes(page);
        }
        inkDirty = true;
        if (callbacks.onSelectionMutated) callbacks.onSelectionMutated();
        requestRender();
      }
      return;
    }

    if (gestureMode === 'drag-object' && dragObjState && Array.isArray(dragObjState.items)) {
      const items = dragObjState.items;
      if (items.length === 1) {
        const single = items[0];
        const idx = page.objects.findIndex((o) => o.id === single.id);
        if (idx === -1) return;
        const target = page.objects[idx];
        if (target.type === 'graph' && target.kind === 'plot-point' && SmartBoard.Graphing) {
          const totalDx = world.x - dragObjState.startWorldX;
          const totalDy = world.y - dragObjState.startWorldY;
          if (Math.hypot(totalDx, totalDy) > 0.5) {
            dragObjState.moved = true;
            const pCtx = SmartBoard.Graphing.getPlaneContext(single.origObj, page);
            const rawMx = single.origObj.mx + totalDx / pCtx.pxPerUnitX;
            const rawMy = single.origObj.my - totalDy / pCtx.pxPerUnitY;
            const coords = pCtx.snapToGrid
              ? SmartBoard.Graphing.snapMathCoords(rawMx, rawMy, pCtx)
              : { mx: Number(rawMx.toFixed(2)), my: Number(rawMy.toFixed(2)) };
            const updated = { ...single.origObj, mx: coords.mx, my: coords.my };
            updated.bbox = SmartBoard.Graphing.computeBBox(updated, page, pCtx);
            page.objects[idx] = updated;
            inkDirty = true;
            if (callbacks.onSelectionMutated) callbacks.onSelectionMutated();
            requestRender();
          }
          return;
        }
      }

      const dx = world.x - dragObjState.lastWorldX;
      const dy = world.y - dragObjState.lastWorldY;
      if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
        dragObjState.moved = true;
        dragObjState.lastWorldX = world.x;
        dragObjState.lastWorldY = world.y;
        let planeMoved = false;
        let nonTextMoved = false;
        for (const item of items) {
          const idx = page.objects.findIndex((o) => o.id === item.id);
          if (idx === -1) continue;
          const movedObj = translateObject(page.objects[idx], dx, dy, page);
          page.objects[idx] = movedObj;
          if (movedObj.type === 'graph' && movedObj.kind === 'plane') planeMoved = true;
          if (movedObj.type !== 'text') nonTextMoved = true;
        }
        if (planeMoved && SmartBoard.Graphing) {
          SmartBoard.Graphing.refreshLinkedBBoxes(page);
        }
        if (nonTextMoved) inkDirty = true;
        if (callbacks.onSelectionMutated) callbacks.onSelectionMutated();
        requestRender();
      }
      return;
    }

    if (gestureMode === 'stroke-erase' && strokeEraseState) {
      sweepStrokeEraser(page, strokeEraseState.lastWorldX, strokeEraseState.lastWorldY, world.x, world.y);
      strokeEraseState.lastWorldX = world.x;
      strokeEraseState.lastWorldY = world.y;
      requestRender();
      return;
    }

    if (gestureMode === 'tool') {
      const tool = callbacks.getTool();
      let wx = world.x;
      let wy = world.y;
      if (activeSnapEdge && SmartBoard.Instruments) {
        const snapped = SmartBoard.Instruments.projectPointToSnapEdge(wx, wy, activeSnapEdge);
        wx = snapped.projX;
        wy = snapped.projY;
      }
      if (tool === 'shape') {
        SmartBoard.Shapes.updateShape(wx, wy, e.shiftKey);
      } else if (tool === 'geometry' && SmartBoard.Geometry) {
        SmartBoard.Geometry.updateGeometry(wx, wy, e.shiftKey);
      } else if (tool === 'geometry3d' && SmartBoard.Geometry3D) {
        SmartBoard.Geometry3D.updateSolid(wx, wy, e.shiftKey);
      } else {
        const movePressure = e.pointerType === 'pen' ? (e.pressure > 0 ? e.pressure : 0.5) : 0.5;
        SmartBoard.DrawingTools.moveStroke(
          wx,
          wy,
          movePressure,
          page.camera.zoom
        );
      }
      requestRender();
      return;
    }

    if (SmartBoard.Instruments && SmartBoard.Instruments.getVisibleIds().length > 0) {
      SmartBoard.Instruments.handlePointerMove(world.x, world.y, page.camera, e.shiftKey);
    }

    if (callbacks.getTool() === 'eraser') {
      requestRender();
    }
  }

  function handlePointerUpOrCancel(e) {
    if (e.pointerId === activePenPointerId) {
      activePenPointerId = null;
    }
    activePointers.delete(e.pointerId);
    if (e.pointerType === 'touch') {
      hoverScreenPos = null;
    }

    try {
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    } catch (_err) {
      // Ignore
    }

    if (gestureMode === 'pinch') {
      if (activePointers.size < 2) {
        gestureMode = 'none';
        pinchStart = null;
        markInkDirty();
        callbacks.scheduleAutoSave();
      }
      return;
    }

    if (gestureMode === 'instrument') {
      if (SmartBoard.Instruments) {
        SmartBoard.Instruments.handlePointerUp();
      }
      gestureMode = 'none';
      inkDirty = true;
      requestRender();
      return;
    }

    if (gestureMode === 'pan') {
      gestureMode = 'none';
      panStart = null;
      stage.classList.remove('panning');
      markInkDirty();
      callbacks.scheduleAutoSave();
      return;
    }

    if (gestureMode === 'marquee' && marqueeState) {
      const page = callbacks.getPage();
      const zoom = page?.camera?.zoom || 1;
      const setSel = (ids) => {
        if (callbacks.setSelectedIds) callbacks.setSelectedIds(ids);
        else callbacks.setSelectedObjectId(ids.length > 0 ? ids[0] : null);
      };
      if (SmartBoard.Selection) {
        if (marqueeState.mode === 'rectangle') {
          const w = Math.abs(marqueeState.curX - marqueeState.startX);
          const h = Math.abs(marqueeState.curY - marqueeState.startY);
          if (w < 5 / zoom && h < 5 / zoom) {
            if (marqueeState.hitFallbackId) {
              setSel(SmartBoard.Selection.expandGroupIds(page, [marqueeState.hitFallbackId]));
            } else {
              setSel([]);
            }
          } else {
            const rect = {
              minX: Math.min(marqueeState.startX, marqueeState.curX),
              minY: Math.min(marqueeState.startY, marqueeState.curY),
              maxX: Math.max(marqueeState.startX, marqueeState.curX),
              maxY: Math.max(marqueeState.startY, marqueeState.curY)
            };
            setSel(SmartBoard.Selection.findObjectsInRect(page, rect));
          }
        } else if (marqueeState.mode === 'lasso') {
          const pts = marqueeState.points || [];
          let maxSpan = 0;
          for (const p of pts) {
            maxSpan = Math.max(maxSpan, Math.hypot(p.x - marqueeState.startX, p.y - marqueeState.startY));
          }
          if (pts.length < 3 || maxSpan < 6 / zoom) {
            if (marqueeState.hitFallbackId) {
              setSel(SmartBoard.Selection.expandGroupIds(page, [marqueeState.hitFallbackId]));
            } else {
              setSel([]);
            }
          } else {
            setSel(SmartBoard.Selection.findObjectsInLasso(page, pts));
          }
        }
      }
      marqueeState = null;
      gestureMode = 'none';
      requestRender();
      return;
    }

    if (gestureMode === 'edit-geometry') {
      if (editGeomState && !editGeomState.moved) {
        callbacks.discardLastUndoSnapshot();
      } else if (editGeomState && editGeomState.moved) {
        markInkDirty();
        if (callbacks.onSelectionMutated) callbacks.onSelectionMutated();
        callbacks.scheduleAutoSave();
      }
      editGeomState = null;
      gestureMode = 'none';
      requestRender();
      return;
    }

    if (gestureMode === 'drag-object') {
      if (dragObjState && !dragObjState.moved) {
        // Revert unused undo snapshot if object wasn't actually dragged
        callbacks.discardLastUndoSnapshot();
      } else if (dragObjState && dragObjState.moved) {
        callbacks.scheduleAutoSave();
      }
      dragObjState = null;
      gestureMode = 'none';
      requestRender();
      return;
    }

    if (gestureMode === 'stroke-erase') {
      if (strokeEraseState && strokeEraseState.removedAny) {
        markInkDirty();
        callbacks.scheduleAutoSave();
      }
      strokeEraseState = null;
      gestureMode = 'none';
      requestRender();
      return;
    }

    if (gestureMode === 'tool') {
      const tool = callbacks.getTool();
      if (tool === 'shape') {
        const finishedShape = SmartBoard.Shapes.finishShape();
        if (finishedShape) {
          callbacks.commitObject(finishedShape);
        }
      } else if (tool === 'geometry' && SmartBoard.Geometry) {
        const finishedGeom = SmartBoard.Geometry.finishGeometry();
        if (finishedGeom) {
          callbacks.commitObject(finishedGeom);
        }
      } else if (tool === 'geometry3d' && SmartBoard.Geometry3D) {
        const finishedSolid = SmartBoard.Geometry3D.finishSolid();
        if (finishedSolid) {
          callbacks.commitObject(finishedSolid);
        }
      } else {
        const finishedStroke = SmartBoard.DrawingTools.finishStroke();
        if (finishedStroke) {
          callbacks.commitObject(finishedStroke);
        }
      }
      activeSnapEdge = null;
      gestureMode = 'none';
      inkDirty = true;
      requestRender();
    }
  }

  function handleDoubleClick(e) {
    if (e.target !== canvas) return;
    const { sx, sy } = getEventStageCoords(e);
    const page = callbacks.getPage();
    const world = screenToWorld(sx, sy, page.camera);
    const hit = hitTestObject(page, world.x, world.y);
    if (hit && hit.type === 'text') {
      callbacks.setSelectedObjectId(hit.id);
      SmartBoard.TextTools.openEditorForObject(hit);
    }
  }

  function handleWheel(e) {
    e.preventDefault();
    const { sx, sy } = getEventStageCoords(e);

    if (e.ctrlKey || !e.shiftKey) {
      const page = callbacks.getPage();
      if (!page) return;
      const cam = page.camera;
      const factor = Math.max(0.78, Math.min(1.28, Math.exp(-e.deltaY * 0.0022)));
      const oldZoom = cam.zoom;
      const newZoom = clampZoom(oldZoom * factor);
      if (Math.abs(newZoom - oldZoom) < 0.0001) return;

      const wx = (sx - cam.panX) / oldZoom;
      const wy = (sy - cam.panY) / oldZoom;
      cam.zoom = newZoom;
      cam.panX = sx - wx * newZoom;
      cam.panY = sy - wy * newZoom;
      cam.autoFitPdf = false;

      requestRender();
      scheduleInkRebuild();
      callbacks.onCameraChange(cam);
    } else {
      const page = callbacks.getPage();
      page.camera.panX -= e.deltaX || e.deltaY;
      page.camera.autoFitPdf = false;
      requestRender();
      scheduleInkRebuild();
      callbacks.scheduleAutoSave();
    }
  }

  function init(canvasEl, stageEl, cb) {
    canvas = canvasEl;
    stage = stageEl;
    callbacks = cb;
    ctx = canvas.getContext('2d');

    inkCanvas = document.createElement('canvas');
    inkCtx = inkCanvas.getContext('2d');

    activeStrokeCanvas = document.createElement('canvas');
    activeStrokeCtx = activeStrokeCanvas.getContext('2d');

    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerup', handlePointerUpOrCancel);
    canvas.addEventListener('pointercancel', handlePointerUpOrCancel);
    canvas.addEventListener('pointerleave', () => {
      hoverScreenPos = null;
      if (callbacks.getTool() === 'eraser') requestRender();
    });
    canvas.addEventListener('dblclick', handleDoubleClick);
    canvas.addEventListener('wheel', handleWheel, { passive: false });

    // Prevent context menu & native drag/touch gestures on canvas
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    if ('ResizeObserver' in global) {
      const observer = new global.ResizeObserver(() => resize());
      observer.observe(stage);
    }
    global.addEventListener('resize', resize);

    resize();
  }

  function setSpacePanHeld(held) {
    spacePanHeld = held;
    if (stage) {
      stage.classList.toggle('tool-pan', held || callbacks.getTool() === 'pan');
    }
  }

  function cancelActiveGesture() {
    SmartBoard.DrawingTools.cancelStroke();
    SmartBoard.Shapes.cancelShape();
    if (SmartBoard.Geometry) {
      SmartBoard.Geometry.cancelGeometry();
    }
    if (SmartBoard.Geometry3D) {
      SmartBoard.Geometry3D.cancelSolid();
    }
    if (SmartBoard.Instruments) {
      SmartBoard.Instruments.handlePointerUp();
    }
    activeSnapEdge = null;
    editGeomState = null;
    marqueeState = null;
    gestureMode = 'none';
    dragObjState = null;
    strokeEraseState = null;
    inkDirty = true;
    requestRender();
  }

  SmartBoard.Canvas = {
    init,
    resize,
    requestRender,
    markInkDirty,
    renderPageToContext,
    getContentBounds,
    translateObject,
    screenToWorld,
    worldToScreen,
    zoomBy,
    resetZoom,
    fitToScreen,
    syncPdfViewportOnSwitch,
    resolveInkColor,
    setSpacePanHeld,
    cancelActiveGesture,
    getViewportSize: () => ({ width: viewWidth, height: viewHeight })
  };
})(window);
