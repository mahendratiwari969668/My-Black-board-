/* ==========================================================================
   SmartBoard – Freehand Drawing Tools (Pen, Chalk, Pencil, Highlighter, Eraser)
   ========================================================================== */

(function (global) {
  'use strict';

  const SmartBoard = (global.SmartBoard = global.SmartBoard || {});

  let activeStroke = null;

  function createPRNG(seed) {
    let s = (seed >>> 0) || 1234567;
    return function nextRand() {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function computeBBox(stroke) {
    const pts = stroke.points || [];
    if (pts.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const pad = (stroke.tool === 'highlighter' ? Math.max(12, stroke.size * 2.2) : stroke.size) * 0.6;

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }

    return {
      minX: minX - pad,
      minY: minY - pad,
      maxX: maxX + pad,
      maxY: maxY + pad
    };
  }

  function distToSegmentSq(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return (px - x1) * (px - x1) + (py - y1) * (py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const projX = x1 + t * dx;
    const projY = y1 + t * dy;
    return (px - projX) * (px - projX) + (py - projY) * (py - projY);
  }

  function hitTest(stroke, wx, wy, tol) {
    const pts = stroke.points || [];
    if (pts.length === 0) return false;
    const radius = ((stroke.tool === 'highlighter' ? Math.max(12, stroke.size * 2.2) : stroke.size) / 2) + tol;
    const rSq = radius * radius;

    if (pts.length === 1) {
      const dx = wx - pts[0].x;
      const dy = wy - pts[0].y;
      return dx * dx + dy * dy <= rSq;
    }

    for (let i = 1; i < pts.length; i++) {
      if (distToSegmentSq(wx, wy, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y) <= rSq) {
        return true;
      }
    }
    return false;
  }

  function startStroke(tool, wx, wy, pressure, config) {
    activeStroke = {
      id: SmartBoard.Storage.createId('stroke'),
      type: 'stroke',
      tool,
      color: config.color,
      adaptiveInk: Boolean(config.adaptiveInk),
      size: Number(config.size || 4),
      eraserShape: tool === 'eraser' ? (config.eraserShape || 'circle') : undefined,
      opacity: Number(config.opacity ?? 1),
      seed: Math.floor(Math.random() * 0xffffffff),
      points: [{ x: wx, y: wy, p: pressure || 0.5 }],
      bbox: null
    };
  }

  function moveStroke(wx, wy, pressure, zoom = 1) {
    if (!activeStroke) return;
    const pts = activeStroke.points;
    const last = pts[pts.length - 1];
    const dx = wx - last.x;
    const dy = wy - last.y;
    // Screen-space-scaled filter keeps lines accurate at high zoom while avoiding dense clutter zoomed out
    const minDist = 0.85 / Math.max(0.25, zoom);
    if (dx * dx + dy * dy < minDist * minDist) return;
    pts.push({ x: wx, y: wy, p: pressure > 0 ? pressure : 0.5 });
  }

  function finishStroke() {
    if (!activeStroke) return null;
    const done = activeStroke;
    activeStroke = null;
    done.bbox = computeBBox(done);
    return done;
  }

  function cancelStroke() {
    activeStroke = null;
  }

  function traceSmoothPath(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    if (pts.length === 1) {
      ctx.lineTo(pts[0].x + 0.01, pts[0].y + 0.01);
      return;
    }
    if (pts.length === 2) {
      ctx.lineTo(pts[1].x, pts[1].y);
      return;
    }

    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) / 2;
      const midY = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
  }

  function renderChalkStroke(ctx, stroke, color, baseAlpha) {
    const pts = stroke.points;
    const size = Math.max(2, stroke.size);
    const rand = createPRNG(stroke.seed);

    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Subtle soft dusty backbone
    ctx.globalAlpha = baseAlpha * 0.32;
    ctx.lineWidth = size * 0.85;
    traceSmoothPath(ctx, pts);
    ctx.stroke();

    // Chalk textured stippling along segments
    const stepLen = Math.max(1.4, size * 0.3);
    const particlesPerStep = Math.max(4, Math.min(14, Math.round(size * 0.9)));

    for (let i = 0; i < pts.length; i++) {
      const p0 = pts[i];
      const p1 = i + 1 < pts.length ? pts[i + 1] : p0;
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const dist = Math.hypot(dx, dy);
      const steps = Math.max(1, Math.ceil(dist / stepLen));

      for (let s = 0; s < steps; s++) {
        const t = steps === 1 ? 0 : s / steps;
        const cx = p0.x + dx * t;
        const cy = p0.y + dy * t;
        const pressureScale = 0.7 + (p0.p || 0.5) * 0.6;
        const rad = (size * pressureScale) / 2;

        for (let k = 0; k < particlesPerStep; k++) {
          const angle = rand() * Math.PI * 2;
          const r = Math.sqrt(rand()) * rad;
          const px = cx + Math.cos(angle) * r;
          const py = cy + Math.sin(angle) * r;
          const speck = Math.max(0.55, (0.35 + rand() * 0.75) * (size * 0.16));
          ctx.globalAlpha = baseAlpha * (0.28 + rand() * 0.52);
          ctx.fillRect(px - speck * 0.5, py - speck * 0.5, speck, speck);
        }
      }
    }

    ctx.restore();
  }

  function renderPencilStroke(ctx, stroke, color, baseAlpha) {
    const pts = stroke.points;
    const size = Math.max(1, stroke.size * 0.78);
    const rand = createPRNG(stroke.seed);

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Crisp graphite core
    ctx.globalAlpha = baseAlpha * 0.76;
    ctx.lineWidth = size;
    traceSmoothPath(ctx, pts);
    ctx.stroke();

    // Fine graphite tooth grain
    const stepLen = Math.max(2, size * 0.8);
    ctx.globalAlpha = baseAlpha * 0.34;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const steps = Math.max(1, Math.ceil(dist / stepLen));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const gx = p0.x + (p1.x - p0.x) * t + (rand() - 0.5) * size * 1.1;
        const gy = p0.y + (p1.y - p0.y) * t + (rand() - 0.5) * size * 1.1;
        const dot = Math.max(0.6, size * 0.32);
        ctx.fillRect(gx, gy, dot, dot);
      }
    }
    ctx.restore();
  }

  function renderPenStroke(ctx, stroke, color, baseAlpha) {
    const pts = stroke.points;
    const baseSize = Math.max(1, stroke.size);

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = baseAlpha;

    // Check if stylus pressure varies meaningfully
    let hasPressureVariance = false;
    for (let i = 0; i < pts.length; i++) {
      if (Math.abs((pts[i].p ?? 0.5) - 0.5) > 0.04) {
        hasPressureVariance = true;
        break;
      }
    }

    if (!hasPressureVariance || pts.length < 3) {
      ctx.lineWidth = baseSize;
      traceSmoothPath(ctx, pts);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Smooth quadratic pressure-sensitive curves for stylus
    let prevMidX = pts[0].x;
    let prevMidY = pts[0].y;
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const midX = i < pts.length - 1 ? (p0.x + p1.x) * 0.5 : p1.x;
      const midY = i < pts.length - 1 ? (p0.y + p1.y) * 0.5 : p1.y;
      const avgP = ((p0.p || 0.5) + (p1.p || 0.5)) * 0.5;
      ctx.lineWidth = Math.max(0.8, baseSize * (0.45 + avgP * 1.1));
      ctx.beginPath();
      ctx.moveTo(prevMidX, prevMidY);
      ctx.quadraticCurveTo(p0.x, p0.y, midX, midY);
      ctx.stroke();
      prevMidX = midX;
      prevMidY = midY;
    }

    ctx.restore();
  }

  function renderStroke(ctx, stroke, mode, ignoreAlpha = false) {
    const pts = stroke.points || [];
    if (pts.length === 0) return;

    const color = SmartBoard.Canvas.resolveInkColor(stroke.color, stroke.adaptiveInk, mode);
    const baseAlpha = ignoreAlpha ? 1 : (stroke.opacity ?? 1);

    if (stroke.tool === 'eraser') {
      const size = Math.max(5, stroke.size || 30);
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      if (stroke.eraserShape === 'square') {
        ctx.fillStyle = 'rgba(0,0,0,1)';
        stampSquareEraserPath(ctx, pts, size);
      } else {
        ctx.strokeStyle = 'rgba(0,0,0,1)';
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = size;
        traceSmoothPath(ctx, pts);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (stroke.tool === 'highlighter') {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = ignoreAlpha ? 1 : 0.34 * (stroke.opacity ?? 1);
      ctx.lineWidth = Math.max(12, stroke.size * 2.2);
      traceSmoothPath(ctx, pts);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (stroke.tool === 'chalk') {
      renderChalkStroke(ctx, stroke, color, baseAlpha);
      return;
    }

    if (stroke.tool === 'pencil') {
      renderPencilStroke(ctx, stroke, color, baseAlpha);
      return;
    }

    // Default: Pen
    renderPenStroke(ctx, stroke, color, baseAlpha);
  }

  function stampSquareEraserSegment(ctx, x1, y1, x2, y2, size) {
    const half = size * 0.5;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    const step = Math.max(1, size * 0.15);
    const steps = Math.max(1, Math.ceil(dist / step));
    for (let s = 0; s <= steps; s++) {
      const t = steps === 0 ? 0 : s / steps;
      const cx = x1 + dx * t;
      const cy = y1 + dy * t;
      ctx.fillRect(cx - half, cy - half, size, size);
    }
  }

  function stampSquareEraserPath(ctx, pts, size) {
    if (pts.length === 1) {
      const half = size * 0.5;
      ctx.fillRect(pts[0].x - half, pts[0].y - half, size, size);
      return;
    }
    for (let i = 1; i < pts.length; i++) {
      stampSquareEraserSegment(ctx, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y, size);
    }
  }

  function renderLastEraserSegment(ctx, stroke) {
    const pts = stroke?.points;
    if (!pts || pts.length === 0) return;
    const size = Math.max(5, stroke.size || 30);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    if (stroke.eraserShape === 'square') {
      ctx.fillStyle = 'rgba(0,0,0,1)';
      if (pts.length === 1) {
        const half = size * 0.5;
        ctx.fillRect(pts[0].x - half, pts[0].y - half, size, size);
      } else {
        const prev = pts[pts.length - 2];
        const curr = pts[pts.length - 1];
        stampSquareEraserSegment(ctx, prev.x, prev.y, curr.x, curr.y, size);
      }
      ctx.restore();
      return;
    }

    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size;
    ctx.beginPath();
    if (pts.length === 1) {
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[0].x + 0.01, pts[0].y + 0.01);
    } else if (pts.length === 2) {
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
    } else {
      const a = pts[pts.length - 3];
      const b = pts[pts.length - 2];
      const c = pts[pts.length - 1];
      ctx.moveTo((a.x + b.x) * 0.5, (a.y + b.y) * 0.5);
      ctx.quadraticCurveTo(b.x, b.y, (b.x + c.x) * 0.5, (b.y + c.y) * 0.5);
      ctx.lineTo(c.x, c.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function segmentIntersectsAABB(x1, y1, x2, y2, minX, minY, maxX, maxY) {
    let t0 = 0;
    let t1 = 1;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const checks = [
      [-dx, x1 - minX],
      [dx, maxX - x1],
      [-dy, y1 - minY],
      [dy, maxY - y1]
    ];
    for (let i = 0; i < 4; i++) {
      const p = checks[i][0];
      const q = checks[i][1];
      if (p === 0) {
        if (q < 0) return false;
      } else {
        const r = q / p;
        if (p < 0) {
          if (r > t1) return false;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return false;
          if (r < t1) t1 = r;
        }
      }
    }
    return t0 <= t1;
  }

  function getStrokeVisualHalfWidth(obj) {
    if (obj.type === 'shape') return Math.max(1, obj.size || 4) * 0.5;
    if (obj.tool === 'highlighter') return Math.max(12, (obj.size || 4) * 2.2) * 0.5;
    if (obj.tool === 'pencil') return Math.max(1, (obj.size || 4) * 0.78) * 0.5;
    return Math.max(1, obj.size || 4) * 0.5;
  }

  /**
   * Accurate geometric hit-testing for Stroke Eraser (Circle or Square eraser vs stroke segments).
   */
  function hitTestForEraser(obj, wx, wy, eraserSize, eraserShape, zoom = 1) {
    const pts = obj.points;
    if (!pts || pts.length === 0) return false;

    const eraserHalf = Math.max(2.5, eraserSize * 0.5);
    const strokeHalf = getStrokeVisualHalfWidth(obj);
    const edgeTol = 2 / Math.max(0.25, zoom);
    const expand = strokeHalf + edgeTol;

    // Fast bounding-box rejection
    const b = obj.bbox;
    if (b) {
      const pad = eraserHalf + edgeTol;
      if (wx < b.minX - pad || wx > b.maxX + pad || wy < b.minY - pad || wy > b.maxY + pad) {
        return false;
      }
    }

    if (eraserShape === 'square') {
      const minX = wx - eraserHalf - expand;
      const maxX = wx + eraserHalf + expand;
      const minY = wy - eraserHalf - expand;
      const maxY = wy + eraserHalf + expand;

      if (pts.length === 1) {
        return pts[0].x >= minX && pts[0].x <= maxX && pts[0].y >= minY && pts[0].y <= maxY;
      }
      for (let i = 1; i < pts.length; i++) {
        if (segmentIntersectsAABB(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y, minX, minY, maxX, maxY)) {
          return true;
        }
      }
      return false;
    }

    // Circle eraser vs stroke segments
    const totalR = eraserHalf + expand;
    const totalRSq = totalR * totalR;
    if (pts.length === 1) {
      const dx = wx - pts[0].x;
      const dy = wy - pts[0].y;
      return dx * dx + dy * dy <= totalRSq;
    }
    for (let i = 1; i < pts.length; i++) {
      if (distToSegmentSq(wx, wy, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y) <= totalRSq) {
        return true;
      }
    }
    return false;
  }

  SmartBoard.DrawingTools = {
    startStroke,
    moveStroke,
    finishStroke,
    cancelStroke,
    getActiveStroke: () => activeStroke,
    renderStroke,
    renderLastEraserSegment,
    computeBBox,
    hitTest,
    hitTestForEraser
  };
})(window);
