/* ==========================================================================
   SmartBoard – Phase 5: 3D Geometry Solids (Editable 2D Projections)
   Cube, Cuboid, Cylinder, Cone, Sphere, Triangular Prism & Square Pyramid
   ========================================================================== */

(function (global) {
  'use strict';

  const SmartBoard = (global.SmartBoard = global.SmartBoard || {});

  const PX_PER_CM = 40;
  const TAU = Math.PI * 2;
  const DEPTH_COS = Math.cos(-Math.PI / 5); // ~0.809 oblique depth angle
  const DEPTH_SIN = Math.sin(-Math.PI / 5); // ~-0.588

  const SOLID_CATALOG = {
    cube: { label: 'Cube', d1Label: 'Edge', d2Label: null, d3Label: null },
    cuboid: { label: 'Cuboid', d1Label: 'L', d2Label: 'H', d3Label: 'W' },
    cylinder: { label: 'Cylinder', d1Label: 'R', d2Label: 'H', d3Label: null },
    cone: { label: 'Cone', d1Label: 'R', d2Label: 'H', d3Label: null },
    sphere: { label: 'Sphere', d1Label: 'R', d2Label: null, d3Label: null },
    'triangular-prism': { label: 'Tri Prism', d1Label: 'Base', d2Label: 'H', d3Label: 'Len' },
    'square-pyramid': { label: 'Sq Pyramid', d1Label: 'Base', d2Label: 'H', d3Label: null }
  };

  let activeSolid = null;

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));
  }

  function rotPt(lx, ly, cx, cy, angle) {
    const c = Math.cos(angle || 0);
    const s = Math.sin(angle || 0);
    return { x: cx + lx * c - ly * s, y: cy + lx * s + ly * c };
  }

  function toLocalPt(wx, wy, cx, cy, angle) {
    const dx = wx - cx;
    const dy = wy - cy;
    const c = Math.cos(-(angle || 0));
    const s = Math.sin(-(angle || 0));
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }

  /* ------------------------------------------------------------------------
     2D Projection Footprint Dimensions
     ------------------------------------------------------------------------ */

  function getProjectedExtents(obj) {
    const k = obj.kind;
    if (k === 'cube') {
      const a = obj.edge || 110;
      const d = a * 0.55;
      return {
        hw: a * 0.5 + d * Math.abs(DEPTH_COS) * 0.5,
        hh: a * 0.5 + d * Math.abs(DEPTH_SIN) * 0.5
      };
    }
    if (k === 'cuboid') {
      const l = obj.length || 150;
      const h = obj.height || 100;
      const d = (obj.depth || 90) * 0.55;
      return {
        hw: l * 0.5 + d * Math.abs(DEPTH_COS) * 0.5,
        hh: h * 0.5 + d * Math.abs(DEPTH_SIN) * 0.5
      };
    }
    if (k === 'cylinder') {
      const r = obj.radius || 55;
      const h = obj.height || 140;
      const ry = Math.max(10, r * 0.34);
      return { hw: r, hh: h * 0.5 + ry };
    }
    if (k === 'cone') {
      const r = obj.radius || 60;
      const h = obj.height || 140;
      const ry = Math.max(10, r * 0.34);
      return { hw: r, hh: h * 0.5 + ry };
    }
    if (k === 'sphere') {
      const r = obj.radius || 70;
      return { hw: r, hh: r };
    }
    if (k === 'triangular-prism') {
      const b = obj.baseWidth || 110;
      const bh = obj.baseHeight || 95;
      const d = (obj.prismLength || 110) * 0.65;
      return {
        hw: b * 0.5 + d * Math.abs(DEPTH_COS) * 0.5,
        hh: bh * 0.5 + d * Math.abs(DEPTH_SIN) * 0.5
      };
    }
    if (k === 'square-pyramid') {
      const b = obj.baseSize || 130;
      const h = obj.height || 145;
      const offX = b * 0.24;
      const offY = b * 0.22;
      return { hw: b * 0.5 + offX, hh: h * 0.5 + offY };
    }
    return { hw: 70, hh: 70 };
  }

  function computeBBox(obj) {
    const ext = getProjectedExtents(obj);
    const pad = Math.max(14, (obj.size || 3) * 2);
    const pts = [
      rotPt(-ext.hw, -ext.hh, obj.cx, obj.cy, obj.rotation),
      rotPt(ext.hw, -ext.hh, obj.cx, obj.cy, obj.rotation),
      rotPt(ext.hw, ext.hh, obj.cx, obj.cy, obj.rotation),
      rotPt(-ext.hw, ext.hh, obj.cx, obj.cy, obj.rotation)
    ];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
  }

  function hitTest(obj, wx, wy, tol = 8) {
    const lp = toLocalPt(wx, wy, obj.cx, obj.cy, obj.rotation || 0);
    const ext = getProjectedExtents(obj);
    const hitPad = tol + Math.max(4, (obj.size || 3) * 0.6);
    if (obj.kind === 'sphere') {
      const r = obj.radius || 70;
      return Math.hypot(lp.x, lp.y) <= r + hitPad;
    }
    return Math.abs(lp.x) <= ext.hw + hitPad && Math.abs(lp.y) <= ext.hh + hitPad;
  }

  function translateSolid(obj, dx, dy) {
    const next = { ...obj, cx: obj.cx + dx, cy: obj.cy + dy };
    next.bbox = computeBBox(next);
    return next;
  }

  /* ------------------------------------------------------------------------
     Selection Handles (Rotate Top + Resize Bottom-Right)
     ------------------------------------------------------------------------ */

  function getEditHandles(obj, zoom = 1) {
    const ext = getProjectedExtents(obj);
    const inv = 1 / Math.max(0.25, zoom);
    const rotPtW = rotPt(0, -ext.hh - 26 * inv, obj.cx, obj.cy, obj.rotation || 0);
    const resPtW = rotPt(ext.hw, ext.hh, obj.cx, obj.cy, obj.rotation || 0);
    return [
      { kind: '3d-rotate', x: rotPtW.x, y: rotPtW.y, color: '#38bdf8' },
      { kind: '3d-resize', x: resPtW.x, y: resPtW.y, color: '#fbbf24' }
    ];
  }

  function hitTestHandle(obj, wx, wy, zoom = 1) {
    if (!obj || obj.type !== 'geometry3d') return null;
    const tol = 18 / Math.max(0.25, zoom);
    for (const h of getEditHandles(obj, zoom)) {
      if (Math.hypot(wx - h.x, wy - h.y) <= tol) return h;
    }
    return null;
  }

  function applyHandleDrag(origObj, handle, wx, wy, shiftKey = false) {
    const next = { ...origObj };
    if (handle.kind === '3d-rotate') {
      let ang = Math.atan2(wy - next.cy, wx - next.cx) + Math.PI * 0.5;
      if (shiftKey) ang = Math.round(ang / (Math.PI / 12)) * (Math.PI / 12);
      next.rotation = ang;
    } else if (handle.kind === '3d-resize') {
      const lp = toLocalPt(wx, wy, next.cx, next.cy, next.rotation || 0);
      const ext0 = getProjectedExtents(origObj);
      const sx = clamp(Math.abs(lp.x) / Math.max(20, ext0.hw), 0.3, 4);
      const sy = clamp(Math.abs(lp.y) / Math.max(20, ext0.hh), 0.3, 4);
      const k = next.kind;
      if (k === 'cube') {
        next.edge = clamp(Math.round((origObj.edge || 110) * Math.max(sx, sy)), 36, 420);
      } else if (k === 'sphere') {
        next.radius = clamp(Math.round((origObj.radius || 70) * Math.max(sx, sy)), 24, 320);
      } else if (k === 'cuboid') {
        next.length = clamp(Math.round((origObj.length || 150) * sx), 40, 520);
        next.height = clamp(Math.round((origObj.height || 100) * sy), 36, 460);
      } else if (k === 'cylinder' || k === 'cone') {
        next.radius = clamp(Math.round((origObj.radius || 55) * sx), 20, 280);
        next.height = clamp(Math.round((origObj.height || 140) * sy), 40, 520);
      } else if (k === 'triangular-prism') {
        next.baseWidth = clamp(Math.round((origObj.baseWidth || 110) * sx), 36, 420);
        next.baseHeight = clamp(Math.round((origObj.baseHeight || 95) * sy), 36, 420);
      } else if (k === 'square-pyramid') {
        next.baseSize = clamp(Math.round((origObj.baseSize || 130) * sx), 40, 440);
        next.height = clamp(Math.round((origObj.height || 145) * sy), 40, 520);
      }
    }
    next.bbox = computeBBox(next);
    return next;
  }

  /* ------------------------------------------------------------------------
     Object Creation (Canvas Drag or Exact Dimensions)
     ------------------------------------------------------------------------ */

  function createDefaultSolid(kind, center, cfg = {}) {
    const dims = cfg.dims || {};
    const obj = {
      id: SmartBoard.Storage.createId('solid3d'),
      type: 'geometry3d',
      kind,
      cx: center.x,
      cy: center.y,
      rotation: 0,
      label: cfg.label || '',
      showLabels: cfg.showLabels !== false,
      showHiddenEdges: cfg.showHiddenEdges !== false,
      strokeStyle: cfg.strokeStyle || 'solid', // 'solid' | 'dashed' | 'dotted'
      color: cfg.color || '#f5f7f2',
      adaptiveInk: Boolean(cfg.adaptiveInk),
      fillColor: cfg.fillColor || '#38bdf8',
      adaptiveFill: false,
      fillMode: cfg.fillMode || 'tinted',
      size: Number(cfg.size || 3),
      opacity: Number(cfg.opacity ?? 1),
      bbox: null
    };

    if (kind === 'cube') {
      obj.edge = clamp(Number(dims.d1 || 110), 36, 420);
    } else if (kind === 'cuboid') {
      obj.length = clamp(Number(dims.d1 || 150), 40, 520);
      obj.height = clamp(Number(dims.d2 || 100), 36, 460);
      obj.depth = clamp(Number(dims.d3 || 90), 24, 340);
    } else if (kind === 'cylinder') {
      obj.radius = clamp(Number(dims.d1 || 55), 20, 280);
      obj.height = clamp(Number(dims.d2 || 140), 40, 520);
    } else if (kind === 'cone') {
      obj.radius = clamp(Number(dims.d1 || 60), 20, 280);
      obj.height = clamp(Number(dims.d2 || 140), 40, 520);
    } else if (kind === 'sphere') {
      obj.radius = clamp(Number(dims.d1 || 70), 24, 320);
    } else if (kind === 'triangular-prism') {
      obj.baseWidth = clamp(Number(dims.d1 || 110), 36, 420);
      obj.baseHeight = clamp(Number(dims.d2 || 95), 36, 420);
      obj.prismLength = clamp(Number(dims.d3 || 110), 24, 340);
    } else if (kind === 'square-pyramid') {
      obj.baseSize = clamp(Number(dims.d1 || 130), 40, 440);
      obj.height = clamp(Number(dims.d2 || 145), 40, 520);
    }

    obj.bbox = computeBBox(obj);
    return obj;
  }

  function startSolid(wx, wy, config) {
    const obj = createDefaultSolid(config.kind || 'cube', { x: wx, y: wy }, config);
    obj.startX = wx;
    obj.startY = wy;
    if (obj.kind === 'cube') obj.edge = 40;
    else if (obj.kind === 'sphere') obj.radius = 28;
    else if (obj.kind === 'cuboid') { obj.length = 48; obj.height = 40; }
    else if (obj.kind === 'cylinder' || obj.kind === 'cone') { obj.radius = 24; obj.height = 48; }
    else if (obj.kind === 'triangular-prism') { obj.baseWidth = 44; obj.baseHeight = 40; }
    else if (obj.kind === 'square-pyramid') { obj.baseSize = 48; obj.height = 48; }
    activeSolid = obj;
  }

  function updateSolid(wx, wy) {
    if (!activeSolid) return;
    const obj = activeSolid;
    const dx = Math.abs(wx - obj.startX);
    const dy = Math.abs(wy - obj.startY);
    const span = Math.max(dx, dy);
    obj.cx = (obj.startX + wx) * 0.5;
    obj.cy = (obj.startY + wy) * 0.5;

    if (obj.kind === 'cube') {
      obj.edge = clamp(Math.round(span * 0.78), 36, 420);
    } else if (obj.kind === 'cuboid') {
      obj.length = clamp(Math.round(dx * 0.8), 40, 520);
      obj.height = clamp(Math.round(dy * 0.8), 36, 460);
    } else if (obj.kind === 'cylinder' || obj.kind === 'cone') {
      obj.radius = clamp(Math.round(dx * 0.5), 20, 280);
      obj.height = clamp(Math.round(dy * 0.82), 40, 520);
    } else if (obj.kind === 'sphere') {
      obj.cx = obj.startX;
      obj.cy = obj.startY;
      obj.radius = clamp(Math.round(Math.hypot(wx - obj.startX, wy - obj.startY)), 24, 320);
    } else if (obj.kind === 'triangular-prism') {
      obj.baseWidth = clamp(Math.round(dx * 0.75), 36, 420);
      obj.baseHeight = clamp(Math.round(dy * 0.75), 36, 420);
    } else if (obj.kind === 'square-pyramid') {
      obj.baseSize = clamp(Math.round(dx * 0.8), 40, 440);
      obj.height = clamp(Math.round(dy * 0.85), 40, 520);
    }
    obj.bbox = computeBBox(obj);
  }

  function finishSolid() {
    if (!activeSolid) return null;
    const done = activeSolid;
    activeSolid = null;
    delete done.startX;
    delete done.startY;
    done.bbox = computeBBox(done);
    return done;
  }

  function cancelSolid() {
    activeSolid = null;
  }

  /* ------------------------------------------------------------------------
     Canvas Projection Rendering (Visible + Hidden Edges, Fill & Labels)
     ------------------------------------------------------------------------ */

  function setOuterDash(ctx, strokeStyle, lw) {
    if (strokeStyle === 'dashed') ctx.setLineDash([lw * 3, lw * 2]);
    else if (strokeStyle === 'dotted') ctx.setLineDash([lw * 0.8, lw * 2]);
    else ctx.setLineDash([]);
  }

  function drawLineSeg(ctx, p1, p2) {
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }

  function drawLabelChip(ctx, text, x, y, color, mode) {
    ctx.save();
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + 10;
    ctx.fillStyle = mode === 'whiteboard' ? 'rgba(255,255,255,0.88)' : 'rgba(13,28,22,0.86)';
    ctx.fillRect(x - w * 0.5, y - 9, w, 18);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  function renderBoxSolid(ctx, w, h, d, strokeCol, fillCol, obj, mode) {
    const dVecX = d * 0.55 * DEPTH_COS;
    const dVecY = d * 0.55 * DEPTH_SIN;
    // Center projected footprint symmetrically at local (0,0)
    const ox = -dVecX * 0.5;
    const oy = -dVecY * 0.5;
    const fTL = { x: ox - w * 0.5, y: oy - h * 0.5 };
    const fTR = { x: ox + w * 0.5, y: oy - h * 0.5 };
    const fBR = { x: ox + w * 0.5, y: oy + h * 0.5 };
    const fBL = { x: ox - w * 0.5, y: oy + h * 0.5 };

    const bTL = { x: fTL.x + dVecX, y: fTL.y + dVecY };
    const bTR = { x: fTR.x + dVecX, y: fTR.y + dVecY };
    const bBR = { x: fBR.x + dVecX, y: fBR.y + dVecY };
    const bBL = { x: fBL.x + dVecX, y: fBL.y + dVecY };

    const lw = Math.max(1.2, obj.size || 3);

    // Optional shaded fill (front, top, right faces)
    if (obj.fillMode && obj.fillMode !== 'none') {
      const baseAlpha = obj.fillMode === 'tinted' ? 0.22 : 0.72;
      ctx.save();
      ctx.fillStyle = fillCol;
      ctx.globalAlpha = (obj.opacity ?? 1) * baseAlpha;
      ctx.beginPath();
      ctx.moveTo(fTL.x, fTL.y); ctx.lineTo(fTR.x, fTR.y); ctx.lineTo(fBR.x, fBR.y); ctx.lineTo(fBL.x, fBL.y);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = (obj.opacity ?? 1) * (baseAlpha * 0.75);
      ctx.beginPath();
      ctx.moveTo(fTL.x, fTL.y); ctx.lineTo(bTL.x, bTL.y); ctx.lineTo(bTR.x, bTR.y); ctx.lineTo(fTR.x, fTR.y);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = (obj.opacity ?? 1) * (baseAlpha * 0.55);
      ctx.beginPath();
      ctx.moveTo(fTR.x, fTR.y); ctx.lineTo(bTR.x, bTR.y); ctx.lineTo(bBR.x, bBR.y); ctx.lineTo(fBR.x, fBR.y);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Hidden back edges (dashed) meeting back-bottom-left corner bBL
    if (obj.showHiddenEdges !== false) {
      ctx.save();
      ctx.strokeStyle = strokeCol;
      ctx.globalAlpha = (obj.opacity ?? 1) * 0.5;
      ctx.lineWidth = Math.max(1, lw * 0.78);
      ctx.setLineDash([5, 4]);
      drawLineSeg(ctx, fBL, bBL);
      drawLineSeg(ctx, bTL, bBL);
      drawLineSeg(ctx, bBL, bBR);
      ctx.restore();
    }

    // Visible edges
    ctx.save();
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    setOuterDash(ctx, obj.strokeStyle, lw);
    // Front face
    ctx.beginPath();
    ctx.moveTo(fTL.x, fTL.y); ctx.lineTo(fTR.x, fTR.y); ctx.lineTo(fBR.x, fBR.y); ctx.lineTo(fBL.x, fBL.y);
    ctx.closePath();
    ctx.stroke();
    // Top & right back frame
    drawLineSeg(ctx, fTL, bTL);
    drawLineSeg(ctx, fTR, bTR);
    drawLineSeg(ctx, fBR, bBR);
    drawLineSeg(ctx, bTL, bTR);
    drawLineSeg(ctx, bTR, bBR);
    ctx.restore();

    if (obj.showLabels !== false) {
      const txt = obj.kind === 'cube'
        ? `${obj.label ? obj.label + ' · ' : ''}a=${(w / PX_PER_CM).toFixed(1)} cm`
        : `${obj.label ? obj.label + ' · ' : ''}${(w / PX_PER_CM).toFixed(1)}×${(h / PX_PER_CM).toFixed(1)}×${(d / PX_PER_CM).toFixed(1)} cm`;
      drawLabelChip(ctx, txt, 0, Math.max(fBR.y, bBR.y) + 16, strokeCol, mode);
    }
  }

  function renderSolid3D(ctx, obj, mode) {
    const strokeCol = SmartBoard.Canvas.resolveInkColor(obj.color, obj.adaptiveInk, mode);
    const fillCol = SmartBoard.Canvas.resolveInkColor(obj.fillColor, obj.adaptiveFill, mode);
    const lw = Math.max(1.2, obj.size || 3);
    const op = obj.opacity ?? 1;
    const k = obj.kind;

    ctx.save();
    ctx.translate(obj.cx, obj.cy);
    ctx.rotate(obj.rotation || 0);
    ctx.globalAlpha = op;

    if (k === 'cube') {
      const e = obj.edge || 110;
      renderBoxSolid(ctx, e, e, e, strokeCol, fillCol, obj, mode);
      ctx.restore();
      return;
    }

    if (k === 'cuboid') {
      renderBoxSolid(ctx, obj.length || 150, obj.height || 100, obj.depth || 90, strokeCol, fillCol, obj, mode);
      ctx.restore();
      return;
    }

    if (k === 'cylinder') {
      const r = obj.radius || 55;
      const h = obj.height || 140;
      const ry = Math.max(10, r * 0.34);
      const topY = -h * 0.5;
      const botY = h * 0.5;

      if (obj.fillMode && obj.fillMode !== 'none') {
        const baseAlpha = obj.fillMode === 'tinted' ? 0.22 : 0.72;
        ctx.save();
        ctx.fillStyle = fillCol;
        ctx.globalAlpha = op * baseAlpha;
        ctx.beginPath();
        ctx.moveTo(-r, topY);
        ctx.lineTo(-r, botY);
        ctx.ellipse(0, botY, r, ry, 0, Math.PI, 0, true);
        ctx.lineTo(r, topY);
        ctx.ellipse(0, topY, r, ry, 0, 0, Math.PI, true);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = op * (baseAlpha * 1.25);
        ctx.beginPath();
        ctx.ellipse(0, topY, r, ry, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      if (obj.showHiddenEdges !== false) {
        ctx.save();
        ctx.strokeStyle = strokeCol;
        ctx.globalAlpha = op * 0.5;
        ctx.lineWidth = Math.max(1, lw * 0.78);
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.ellipse(0, botY, r, ry, 0, Math.PI, TAU, false);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = lw;
      setOuterDash(ctx, obj.strokeStyle, lw);
      ctx.beginPath();
      ctx.ellipse(0, topY, r, ry, 0, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, botY, r, ry, 0, 0, Math.PI, false);
      ctx.stroke();
      drawLineSeg(ctx, { x: -r, y: topY }, { x: -r, y: botY });
      drawLineSeg(ctx, { x: r, y: topY }, { x: r, y: botY });
      ctx.restore();

      if (obj.showLabels !== false) {
        const lbl = `${obj.label ? obj.label + ' · ' : ''}r=${(r / PX_PER_CM).toFixed(1)}, h=${(h / PX_PER_CM).toFixed(1)} cm`;
        drawLabelChip(ctx, lbl, 0, botY + ry + 16, strokeCol, mode);
      }
      ctx.restore();
      return;
    }

    if (k === 'cone') {
      const r = obj.radius || 60;
      const h = obj.height || 140;
      const ry = Math.max(10, r * 0.34);
      const apexY = -h * 0.5;
      const botY = h * 0.5;

      if (obj.fillMode && obj.fillMode !== 'none') {
        const baseAlpha = obj.fillMode === 'tinted' ? 0.24 : 0.72;
        ctx.save();
        ctx.fillStyle = fillCol;
        ctx.globalAlpha = op * baseAlpha;
        ctx.beginPath();
        ctx.moveTo(0, apexY);
        ctx.lineTo(-r, botY);
        ctx.ellipse(0, botY, r, ry, 0, Math.PI, 0, true);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      if (obj.showHiddenEdges !== false) {
        ctx.save();
        ctx.strokeStyle = strokeCol;
        ctx.globalAlpha = op * 0.5;
        ctx.lineWidth = Math.max(1, lw * 0.78);
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.ellipse(0, botY, r, ry, 0, Math.PI, TAU, false);
        ctx.stroke();
        drawLineSeg(ctx, { x: 0, y: apexY }, { x: 0, y: botY });
        drawLineSeg(ctx, { x: 0, y: botY }, { x: r, y: botY });
        ctx.restore();
      }

      ctx.save();
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = lw;
      setOuterDash(ctx, obj.strokeStyle, lw);
      ctx.beginPath();
      ctx.moveTo(0, apexY);
      ctx.lineTo(-r, botY);
      ctx.moveTo(0, apexY);
      ctx.lineTo(r, botY);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, botY, r, ry, 0, 0, Math.PI, false);
      ctx.stroke();
      ctx.restore();

      if (obj.showLabels !== false) {
        const lbl = `${obj.label ? obj.label + ' · ' : ''}r=${(r / PX_PER_CM).toFixed(1)}, h=${(h / PX_PER_CM).toFixed(1)} cm`;
        drawLabelChip(ctx, lbl, 0, botY + ry + 16, strokeCol, mode);
      }
      ctx.restore();
      return;
    }

    if (k === 'sphere') {
      const r = obj.radius || 70;
      const eqRy = Math.max(10, r * 0.32);

      if (obj.fillMode && obj.fillMode !== 'none') {
        const baseAlpha = obj.fillMode === 'tinted' ? 0.24 : 0.72;
        ctx.save();
        ctx.fillStyle = fillCol;
        ctx.globalAlpha = op * baseAlpha;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      if (obj.showHiddenEdges !== false) {
        ctx.save();
        ctx.strokeStyle = strokeCol;
        ctx.globalAlpha = op * 0.48;
        ctx.lineWidth = Math.max(1, lw * 0.78);
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.ellipse(0, 0, r, eqRy, 0, Math.PI, TAU, false);
        ctx.stroke();
        drawLineSeg(ctx, { x: 0, y: 0 }, { x: r, y: 0 });
        ctx.restore();
      }

      ctx.save();
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = lw;
      setOuterDash(ctx, obj.strokeStyle, lw);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, r, eqRy, 0, 0, Math.PI, false);
      ctx.stroke();
      ctx.restore();

      if (obj.showLabels !== false) {
        const lbl = `${obj.label ? obj.label + ' · ' : ''}r=${(r / PX_PER_CM).toFixed(1)} cm`;
        drawLabelChip(ctx, lbl, 0, r + 16, strokeCol, mode);
      }
      ctx.restore();
      return;
    }

    if (k === 'triangular-prism') {
      const b = obj.baseWidth || 110;
      const bh = obj.baseHeight || 95;
      const d = obj.prismLength || 110;
      const dVecX = d * 0.65 * DEPTH_COS;
      const dVecY = d * 0.65 * DEPTH_SIN;
      const ox = -dVecX * 0.5;
      const oy = -dVecY * 0.5;

      const fTop = { x: ox, y: oy - bh * 0.5 };
      const fR = { x: ox + b * 0.5, y: oy + bh * 0.5 };
      const fL = { x: ox - b * 0.5, y: oy + bh * 0.5 };

      const bTop = { x: fTop.x + dVecX, y: fTop.y + dVecY };
      const bR = { x: fR.x + dVecX, y: fR.y + dVecY };
      const bL = { x: fL.x + dVecX, y: fL.y + dVecY };

      if (obj.fillMode && obj.fillMode !== 'none') {
        const baseAlpha = obj.fillMode === 'tinted' ? 0.24 : 0.72;
        ctx.save();
        ctx.fillStyle = fillCol;
        ctx.globalAlpha = op * baseAlpha;
        ctx.beginPath();
        ctx.moveTo(fTop.x, fTop.y); ctx.lineTo(fR.x, fR.y); ctx.lineTo(fL.x, fL.y);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = op * (baseAlpha * 0.7);
        ctx.beginPath();
        ctx.moveTo(fTop.x, fTop.y); ctx.lineTo(bTop.x, bTop.y); ctx.lineTo(bR.x, bR.y); ctx.lineTo(fR.x, fR.y);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      if (obj.showHiddenEdges !== false) {
        ctx.save();
        ctx.strokeStyle = strokeCol;
        ctx.globalAlpha = op * 0.5;
        ctx.lineWidth = Math.max(1, lw * 0.78);
        ctx.setLineDash([5, 4]);
        drawLineSeg(ctx, fL, bL);
        drawLineSeg(ctx, bTop, bL);
        drawLineSeg(ctx, bL, bR);
        ctx.restore();
      }

      ctx.save();
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = lw;
      setOuterDash(ctx, obj.strokeStyle, lw);
      ctx.beginPath();
      ctx.moveTo(fTop.x, fTop.y); ctx.lineTo(fR.x, fR.y); ctx.lineTo(fL.x, fL.y);
      ctx.closePath();
      ctx.stroke();
      drawLineSeg(ctx, fTop, bTop);
      drawLineSeg(ctx, fR, bR);
      drawLineSeg(ctx, bTop, bR);
      ctx.restore();

      if (obj.showLabels !== false) {
        const lbl = `${obj.label ? obj.label + ' · ' : ''}b=${(b / PX_PER_CM).toFixed(1)}, l=${(d / PX_PER_CM).toFixed(1)} cm`;
        drawLabelChip(ctx, lbl, 0, Math.max(fL.y, bL.y) + 16, strokeCol, mode);
      }
      ctx.restore();
      return;
    }

    if (k === 'square-pyramid') {
      const b = obj.baseSize || 130;
      const h = obj.height || 145;
      const offX = b * 0.24;
      const offY = b * 0.22;
      const botY = h * 0.5;
      const apex = { x: 0, y: -h * 0.5 };
      const pFL = { x: -b * 0.5, y: botY };
      const pFR = { x: b * 0.5 - offX * 0.4, y: botY };
      const pBR = { x: pFR.x + offX, y: botY - offY };
      const pBL = { x: pFL.x + offX, y: botY - offY };

      if (obj.fillMode && obj.fillMode !== 'none') {
        const baseAlpha = obj.fillMode === 'tinted' ? 0.24 : 0.72;
        ctx.save();
        ctx.fillStyle = fillCol;
        ctx.globalAlpha = op * baseAlpha;
        ctx.beginPath();
        ctx.moveTo(apex.x, apex.y); ctx.lineTo(pFR.x, pFR.y); ctx.lineTo(pFL.x, pFL.y);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = op * (baseAlpha * 0.65);
        ctx.beginPath();
        ctx.moveTo(apex.x, apex.y); ctx.lineTo(pBR.x, pBR.y); ctx.lineTo(pFR.x, pFR.y);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      if (obj.showHiddenEdges !== false) {
        ctx.save();
        ctx.strokeStyle = strokeCol;
        ctx.globalAlpha = op * 0.5;
        ctx.lineWidth = Math.max(1, lw * 0.78);
        ctx.setLineDash([5, 4]);
        drawLineSeg(ctx, pFL, pBL);
        drawLineSeg(ctx, pBL, pBR);
        drawLineSeg(ctx, apex, pBL);
        drawLineSeg(ctx, apex, { x: (pFL.x + pBR.x) * 0.5, y: (pFL.y + pBR.y) * 0.5 });
        ctx.restore();
      }

      ctx.save();
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = lw;
      setOuterDash(ctx, obj.strokeStyle, lw);
      drawLineSeg(ctx, pFL, pFR);
      drawLineSeg(ctx, pFR, pBR);
      drawLineSeg(ctx, apex, pFL);
      drawLineSeg(ctx, apex, pFR);
      drawLineSeg(ctx, apex, pBR);
      ctx.restore();

      if (obj.showLabels !== false) {
        const lbl = `${obj.label ? obj.label + ' · ' : ''}b=${(b / PX_PER_CM).toFixed(1)}, h=${(h / PX_PER_CM).toFixed(1)} cm`;
        drawLabelChip(ctx, lbl, 0, botY + 16, strokeCol, mode);
      }
      ctx.restore();
    }
  }

  function renderSelectionHandles(ctx, obj, zoom) {
    const handles = getEditHandles(obj, zoom);
    const inv = 1 / Math.max(0.25, zoom);
    const r = 7 * inv;
    ctx.save();
    for (const h of handles) {
      ctx.beginPath();
      ctx.arc(h.x, h.y, r, 0, TAU);
      ctx.fillStyle = h.color;
      ctx.fill();
      ctx.lineWidth = 1.8 * inv;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
    }
    ctx.restore();
  }

  SmartBoard.Geometry3D = {
    SOLID_CATALOG,
    getProjectedExtents,
    createDefaultSolid,
    startSolid,
    updateSolid,
    finishSolid,
    cancelSolid,
    getActiveSolid: () => activeSolid,
    computeBBox,
    hitTest,
    translateSolid,
    getEditHandles,
    hitTestHandle,
    applyHandleDrag,
    renderSolid3D,
    renderSelectionHandles
  };
})(window);
