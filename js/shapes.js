/* ==========================================================================
   SmartBoard – Shape Tools (Line, Arrow, Rect, Filled Rect, Circle, Ellipse, Triangle, Freehand Shape)
   ========================================================================== */

(function (global) {
  'use strict';

  const SmartBoard = (global.SmartBoard = global.SmartBoard || {});

  let activeShape = null;

  function getCircleBounds(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const diameter = Math.max(Math.abs(dx), Math.abs(dy));
    const sx = dx >= 0 ? 1 : -1;
    const sy = dy >= 0 ? 1 : -1;
    const bx1 = x1;
    const by1 = y1;
    const bx2 = x1 + sx * diameter;
    const by2 = y1 + sy * diameter;
    const left = Math.min(bx1, bx2);
    const top = Math.min(by1, by2);
    return {
      cx: left + diameter / 2,
      cy: top + diameter / 2,
      r: diameter / 2,
      left,
      top,
      size: diameter
    };
  }

  function getShapeCenter(shape) {
    if (shape.shape === 'arc') {
      return { x: shape.cx || 0, y: shape.cy || 0 };
    }
    if (shape.shape === 'circle') {
      const c = getCircleBounds(shape.x1, shape.y1, shape.x2, shape.y2);
      return { x: c.cx, y: c.cy };
    }
    if ((shape.shape === 'freehand-shape' || shape.shape === 'polygon') && Array.isArray(shape.points) && shape.points.length > 0) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of shape.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      return { x: (minX + maxX) * 0.5, y: (minY + maxY) * 0.5 };
    }
    return {
      x: ((shape.x1 || 0) + (shape.x2 || 0)) * 0.5,
      y: ((shape.y1 || 0) + (shape.y2 || 0)) * 0.5
    };
  }

  function toLocalPoint(wx, wy, cx, cy, rotation) {
    if (!rotation) return { x: wx, y: wy };
    const c = Math.cos(-rotation);
    const s = Math.sin(-rotation);
    const dx = wx - cx;
    const dy = wy - cy;
    return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c };
  }

  function rotatedRectBBox(minX, minY, maxX, maxY, cx, cy, rotation, pad) {
    if (!rotation) {
      return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
    }
    const c = Math.cos(rotation);
    const s = Math.sin(rotation);
    let rMinX = Infinity, rMinY = Infinity, rMaxX = -Infinity, rMaxY = -Infinity;
    for (const [px, py] of [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]]) {
      const dx = px - cx;
      const dy = py - cy;
      const rx = cx + dx * c - dy * s;
      const ry = cy + dx * s + dy * c;
      if (rx < rMinX) rMinX = rx;
      if (ry < rMinY) rMinY = ry;
      if (rx > rMaxX) rMaxX = rx;
      if (ry > rMaxY) rMaxY = ry;
    }
    return { minX: rMinX - pad, minY: rMinY - pad, maxX: rMaxX + pad, maxY: rMaxY + pad };
  }

  function computeBBox(shape) {
    const pad = Math.max(4, (shape.size || 4) * 0.7);
    if (shape.shape === 'freehand-shape' || shape.shape === 'polygon') {
      const pts = shape.points || [];
      if (pts.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of pts) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
    }

    if (shape.shape === 'arc') {
      const r = Math.max(1, shape.r || 1);
      return {
        minX: shape.cx - r - pad,
        minY: shape.cy - r - pad,
        maxX: shape.cx + r + pad,
        maxY: shape.cy + r + pad
      };
    }

    if (shape.shape === 'circle') {
      const c = getCircleBounds(shape.x1, shape.y1, shape.x2, shape.y2);
      return {
        minX: c.left - pad,
        minY: c.top - pad,
        maxX: c.left + c.size + pad,
        maxY: c.top + c.size + pad
      };
    }

    const minX = Math.min(shape.x1, shape.x2);
    const minY = Math.min(shape.y1, shape.y2);
    const maxX = Math.max(shape.x1, shape.x2);
    const maxY = Math.max(shape.y1, shape.y2);
    const extraPad = shape.shape === 'arrow' ? Math.max(pad, shape.size * 2.5) : pad;
    if (shape.rotation && (shape.shape === 'rect' || shape.shape === 'filled-rect' || shape.shape === 'ellipse' || shape.shape === 'triangle')) {
      return rotatedRectBBox(minX, minY, maxX, maxY, (minX + maxX) * 0.5, (minY + maxY) * 0.5, shape.rotation, extraPad);
    }
    return {
      minX: minX - extraPad,
      minY: minY - extraPad,
      maxX: maxX + extraPad,
      maxY: maxY + extraPad
    };
  }

  function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    if (l2 === 0) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function hitTest(shape, wx, wy, tol) {
    const hitTol = tol + (shape.size || 4) / 2 + 4;
    if (shape.shape === 'line' || shape.shape === 'arrow') {
      return distToSegment(wx, wy, shape.x1, shape.y1, shape.x2, shape.y2) <= hitTol;
    }

    if (shape.shape === 'arc') {
      const dist = Math.hypot(wx - shape.cx, wy - shape.cy);
      if (Math.abs(dist - shape.r) <= hitTol) {
        const sweep = Math.abs((shape.endAngle || 0) - (shape.startAngle || 0));
        if (sweep >= Math.PI * 2 - 0.02) return true;
        const norm = (a) => {
          const tau = Math.PI * 2;
          return ((a % tau) + tau) % tau;
        };
        const ptA = norm(Math.atan2(wy - shape.cy, wx - shape.cx));
        const sA = norm(shape.startAngle);
        const eA = norm(shape.endAngle);
        if (shape.anticlockwise) {
          return norm(sA - ptA) <= norm(sA - eA) + 0.15;
        }
        return norm(ptA - sA) <= norm(eA - sA) + 0.15;
      }
      return false;
    }

    if (shape.shape === 'polygon') {
      const pts = shape.points || [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        if (distToSegment(wx, wy, a.x, a.y, b.x, b.y) <= hitTol) return true;
      }
      return false;
    }

    if (shape.rotation && (shape.shape === 'rect' || shape.shape === 'filled-rect' || shape.shape === 'ellipse' || shape.shape === 'triangle')) {
      const minX = Math.min(shape.x1, shape.x2);
      const minY = Math.min(shape.y1, shape.y2);
      const maxX = Math.max(shape.x1, shape.x2);
      const maxY = Math.max(shape.y1, shape.y2);
      const lp = toLocalPoint(wx, wy, (minX + maxX) * 0.5, (minY + maxY) * 0.5, shape.rotation);
      return lp.x >= minX - hitTol && lp.x <= maxX + hitTol && lp.y >= minY - hitTol && lp.y <= maxY + hitTol;
    }

    // For closed shapes, check bbox (if filled, inside counts; if outline, near border or inside bounding region is intuitive)
    const b = shape.bbox || computeBBox(shape);
    if (wx < b.minX || wx > b.maxX || wy < b.minY || wy > b.maxY) return false;
    return true;
  }

  function startShape(wx, wy, config) {
    const kind = config.shape || 'line';
    const effectiveFillMode = kind === 'filled-rect'
      ? (config.fillMode === 'none' ? 'solid' : config.fillMode)
      : (config.fillMode || 'none');

    activeShape = {
      id: SmartBoard.Storage.createId('shape'),
      type: 'shape',
      shape: kind,
      color: config.color,
      adaptiveInk: Boolean(config.adaptiveInk),
      fillColor: config.fillColor || config.color,
      adaptiveFill: Boolean(config.adaptiveFill ?? config.adaptiveInk),
      fillMode: effectiveFillMode,
      size: Number(config.size || 4),
      opacity: Number(config.opacity ?? 1),
      x1: wx,
      y1: wy,
      x2: wx,
      y2: wy,
      points: kind === 'freehand-shape' ? [{ x: wx, y: wy }] : null,
      bbox: null
    };
  }

  function updateShape(wx, wy, shiftKey = false) {
    if (!activeShape) return;

    if (activeShape.shape === 'freehand-shape') {
      const pts = activeShape.points;
      const last = pts[pts.length - 1];
      if (Math.hypot(wx - last.x, wy - last.y) >= 2.5) {
        pts.push({ x: wx, y: wy });
      }
      activeShape.x2 = wx;
      activeShape.y2 = wy;
      return;
    }

    let nx = wx;
    let ny = wy;

    if (shiftKey) {
      const dx = wx - activeShape.x1;
      const dy = wy - activeShape.y1;
      if (activeShape.shape === 'line' || activeShape.shape === 'arrow') {
        const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(dx, dy);
        nx = activeShape.x1 + Math.cos(angle) * len;
        ny = activeShape.y1 + Math.sin(angle) * len;
      } else if (activeShape.shape === 'rect' || activeShape.shape === 'filled-rect' || activeShape.shape === 'ellipse') {
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        nx = activeShape.x1 + (dx >= 0 ? side : -side);
        ny = activeShape.y1 + (dy >= 0 ? side : -side);
      }
    }

    activeShape.x2 = nx;
    activeShape.y2 = ny;
  }

  function finishShape() {
    if (!activeShape) return null;
    const done = activeShape;
    activeShape = null;

    if (done.shape === 'freehand-shape') {
      if (!done.points || done.points.length < 3) return null;
    } else {
      const dist = Math.hypot(done.x2 - done.x1, done.y2 - done.y1);
      if (dist < 3) return null;
    }

    done.bbox = computeBBox(done);
    return done;
  }

  function cancelShape() {
    activeShape = null;
  }

  function applyFillAndStroke(ctx, shape, mode, closed = true) {
    const strokeColor = SmartBoard.Canvas.resolveInkColor(shape.color, shape.adaptiveInk, mode);
    const fillColor = SmartBoard.Canvas.resolveInkColor(shape.fillColor, shape.adaptiveFill, mode);
    const opacity = shape.opacity ?? 1;

    if (closed && shape.fillMode && shape.fillMode !== 'none') {
      ctx.save();
      ctx.fillStyle = fillColor;
      ctx.globalAlpha = shape.fillMode === 'tinted' ? opacity * 0.28 : opacity;
      ctx.fill();
      ctx.restore();
    }

    // For filled-rect with solid fill, still outline cleanly unless same color
    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = Math.max(1, shape.size || 4);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = opacity;
    ctx.stroke();
    ctx.restore();
  }

  function renderShape(ctx, shape, mode, isPreview = false) {
    const { x1, y1, x2, y2 } = shape;
    const strokeColor = SmartBoard.Canvas.resolveInkColor(shape.color, shape.adaptiveInk, mode);
    const size = Math.max(1, shape.size || 4);
    const opacity = shape.opacity ?? 1;

    ctx.save();
    if (shape.rotation && (shape.shape === 'rect' || shape.shape === 'filled-rect' || shape.shape === 'ellipse' || shape.shape === 'triangle')) {
      const rc = getShapeCenter(shape);
      ctx.translate(rc.x, rc.y);
      ctx.rotate(shape.rotation);
      ctx.translate(-rc.x, -rc.y);
    }

    if (shape.shape === 'line') {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = size;
      ctx.lineCap = 'round';
      ctx.globalAlpha = opacity;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (shape.shape === 'arrow') {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      const headLen = Math.min(len * 0.45, Math.max(12, size * 3.2));
      const headAngle = Math.PI / 6.5;

      ctx.strokeStyle = strokeColor;
      ctx.fillStyle = strokeColor;
      ctx.lineWidth = size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = opacity;

      // Shorten shaft slightly so tip stays sharp
      const shaftEndX = len > headLen ? x2 - Math.cos(angle) * (headLen * 0.55) : x2;
      const shaftEndY = len > headLen ? y2 - Math.sin(angle) * (headLen * 0.55) : y2;

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(shaftEndX, shaftEndY);
      ctx.stroke();

      if (len >= 4) {
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - headLen * Math.cos(angle - headAngle), y2 - headLen * Math.sin(angle - headAngle));
        ctx.lineTo(x2 - headLen * Math.cos(angle + headAngle), y2 - headLen * Math.sin(angle + headAngle));
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
      return;
    }

    if (shape.shape === 'rect' || shape.shape === 'filled-rect') {
      const left = Math.min(x1, x2);
      const top = Math.min(y1, y2);
      const w = Math.abs(x2 - x1);
      const h = Math.abs(y2 - y1);

      ctx.beginPath();
      ctx.rect(left, top, w, h);
      applyFillAndStroke(ctx, shape, mode, true);
      ctx.restore();
      return;
    }

    if (shape.shape === 'circle') {
      const c = getCircleBounds(x1, y1, x2, y2);
      ctx.beginPath();
      ctx.arc(c.cx, c.cy, Math.max(0.5, c.r), 0, Math.PI * 2);
      applyFillAndStroke(ctx, shape, mode, true);
      ctx.restore();
      return;
    }

    if (shape.shape === 'ellipse') {
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2;
      const rx = Math.max(0.5, Math.abs(x2 - x1) / 2);
      const ry = Math.max(0.5, Math.abs(y2 - y1) / 2);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      applyFillAndStroke(ctx, shape, mode, true);
      ctx.restore();
      return;
    }

    if (shape.shape === 'triangle') {
      const left = Math.min(x1, x2);
      const right = Math.max(x1, x2);
      const top = Math.min(y1, y2);
      const bottom = Math.max(y1, y2);
      const midX = (left + right) / 2;
      const apexY = y2 >= y1 ? top : bottom;
      const baseY = y2 >= y1 ? bottom : top;

      ctx.beginPath();
      ctx.moveTo(midX, apexY);
      ctx.lineTo(right, baseY);
      ctx.lineTo(left, baseY);
      ctx.closePath();
      applyFillAndStroke(ctx, shape, mode, true);
      ctx.restore();
      return;
    }

    if (shape.shape === 'arc') {
      const r = Math.max(0.5, shape.r || 1);
      const start = Number(shape.startAngle || 0);
      const end = Number(shape.endAngle || 0);
      const isFull = Math.abs(end - start) >= Math.PI * 2 - 0.015;
      ctx.beginPath();
      if (isFull) {
        ctx.arc(shape.cx, shape.cy, r, 0, Math.PI * 2);
        applyFillAndStroke(ctx, shape, mode, true);
      } else {
        ctx.arc(shape.cx, shape.cy, r, start, end, Boolean(shape.anticlockwise));
        applyFillAndStroke(ctx, shape, mode, false);
      }
      ctx.restore();
      return;
    }

    if (shape.shape === 'polygon') {
      const pts = shape.points || [];
      if (pts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.closePath();
        applyFillAndStroke(ctx, shape, mode, true);
      }
      ctx.restore();
      return;
    }

    if (shape.shape === 'freehand-shape') {
      const pts = shape.points || [];
      if (pts.length === 0) {
        ctx.restore();
        return;
      }

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      if (pts.length === 2) {
        ctx.lineTo(pts[1].x, pts[1].y);
      } else if (pts.length > 2) {
        for (let i = 1; i < pts.length - 1; i++) {
          const midX = (pts[i].x + pts[i + 1].x) / 2;
          const midY = (pts[i].y + pts[i + 1].y) / 2;
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x, last.y);
      }

      if (!isPreview) {
        ctx.closePath();
        applyFillAndStroke(ctx, shape, mode, true);
      } else {
        // Live outline + subtle dashed closing guide back to start
        ctx.save();
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = size;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.globalAlpha = opacity;
        ctx.stroke();

        if (pts.length > 2) {
          const last = pts[pts.length - 1];
          ctx.beginPath();
          ctx.setLineDash([5, 5]);
          ctx.globalAlpha = opacity * 0.55;
          ctx.moveTo(last.x, last.y);
          ctx.lineTo(pts[0].x, pts[0].y);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore();
      return;
    }

    ctx.restore();
  }

  SmartBoard.Shapes = {
    startShape,
    updateShape,
    finishShape,
    cancelShape,
    getActiveShape: () => activeShape,
    renderShape,
    computeBBox,
    hitTest
  };
})(window);
