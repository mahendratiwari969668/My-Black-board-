/* ==========================================================================
   SmartBoard – Geometry Tools Engine (Phase 2)
   Lines, Angles, Triangles, Quadrilaterals, Polygons & Circular Shapes
   ========================================================================== */

(function (global) {
  'use strict';

  const SmartBoard = (global.SmartBoard = global.SmartBoard || {});

  const PX_PER_CM = 40;
  const TAU = Math.PI * 2;

  const TOOL_CATALOG = {
    // 1. Lines
    point: { category: 'lines', label: 'Point', mode: 'single' },
    line: { category: 'lines', label: 'Line', mode: 'two-point' },
    segment: { category: 'lines', label: 'Segment', mode: 'two-point' },
    ray: { category: 'lines', label: 'Ray', mode: 'two-point' },
    'horizontal-line': { category: 'lines', label: 'Horizontal', mode: 'two-point' },
    'vertical-line': { category: 'lines', label: 'Vertical', mode: 'two-point' },
    'parallel-lines': { category: 'lines', label: 'Parallel', mode: 'two-point' },
    'perpendicular-lines': { category: 'lines', label: 'Perpendicular', mode: 'two-point' },
    'tangent-line': { category: 'lines', label: 'Tangent', mode: 'circle-attach' },
    'secant-line': { category: 'lines', label: 'Secant', mode: 'circle-attach' },

    // 2. Angles
    'acute-angle': { category: 'angles', label: 'Acute Angle', mode: 'angle' },
    'right-angle': { category: 'angles', label: 'Right 90°', mode: 'angle' },
    'obtuse-angle': { category: 'angles', label: 'Obtuse Angle', mode: 'angle' },
    'straight-angle': { category: 'angles', label: 'Straight 180°', mode: 'angle' },
    'reflex-angle': { category: 'angles', label: 'Reflex Angle', mode: 'angle' },
    'angle-arc': { category: 'angles', label: 'Angle Arc', mode: 'angle' },
    'angle-bisector': { category: 'angles', label: 'Bisector', mode: 'angle' },

    // 3. Triangles
    'tri-general': { category: 'triangles', label: 'General', mode: 'shape' },
    'tri-equilateral': { category: 'triangles', label: 'Equilateral', mode: 'shape' },
    'tri-isosceles': { category: 'triangles', label: 'Isosceles', mode: 'shape' },
    'tri-scalene': { category: 'triangles', label: 'Scalene', mode: 'shape' },
    'tri-right': { category: 'triangles', label: 'Right Tri', mode: 'shape' },

    // 4. Quadrilaterals
    'quad-square': { category: 'quads', label: 'Square', mode: 'shape' },
    'quad-rectangle': { category: 'quads', label: 'Rectangle', mode: 'shape' },
    'quad-rhombus': { category: 'quads', label: 'Rhombus', mode: 'shape' },
    'quad-parallelogram': { category: 'quads', label: 'Parallelogram', mode: 'shape' },
    'quad-trapezium': { category: 'quads', label: 'Trapezium', mode: 'shape' },

    // 5. Polygons
    'poly-pentagon': { category: 'polygons', label: 'Pentagon', mode: 'shape', sides: 5 },
    'poly-hexagon': { category: 'polygons', label: 'Hexagon', mode: 'shape', sides: 6 },
    'poly-regular': { category: 'polygons', label: 'N-Gon', mode: 'shape', sides: 8 },

    // 6. Circular Shapes
    'circ-circle': { category: 'circular', label: 'Circle', mode: 'circular' },
    'circ-ellipse': { category: 'circular', label: 'Ellipse', mode: 'circular' },
    'circ-semicircle': { category: 'circular', label: 'Semicircle', mode: 'circular' }
  };

  let activeGeometry = null;

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function normAngle(a) {
    return ((a % TAU) + TAU) % TAU;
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

  function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    if (l2 === 0) return Math.hypot(px - x1, py - y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function distToInfLine(px, py, x1, y1, x2, y2) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 0.001) return Math.hypot(px - x1, py - y1);
    return Math.abs((x2 - x1) * (y1 - py) - (x1 - px) * (y2 - y1)) / len;
  }

  function getCategory(kind) {
    return TOOL_CATALOG[kind]?.category || 'lines';
  }

  /* ------------------------------------------------------------------------
     Angle Calculation & Sweeps
     ------------------------------------------------------------------------ */

  function computeAngleMetrics(obj) {
    const v = obj.v;
    const a = obj.a;
    const b = obj.b;
    const a1 = Math.atan2(a.y - v.y, a.x - v.x);
    const a2 = Math.atan2(b.y - v.y, b.x - v.x);
    const cwDiff = normAngle(a2 - a1); // 0..TAU clockwise (screen Y down)
    const ccwDiff = cwDiff === 0 ? 0 : TAU - cwDiff;

    let sweep;
    let anticlockwise;
    if (obj.kind === 'reflex-angle' || obj.reflex) {
      if (cwDiff >= Math.PI - 0.001) {
        sweep = cwDiff === 0 ? TAU : cwDiff;
        anticlockwise = false;
      } else {
        sweep = TAU - cwDiff;
        anticlockwise = true;
      }
    } else if (cwDiff <= Math.PI + 0.0005) {
      sweep = cwDiff;
      anticlockwise = false;
    } else {
      sweep = ccwDiff;
      anticlockwise = true;
    }

    const midAngle = anticlockwise ? a1 - sweep * 0.5 : a1 + sweep * 0.5;
    const degrees = (sweep * 180) / Math.PI;
    const isRight = Math.abs(degrees - 90) < 0.6;

    return { v, a, b, a1, a2, sweep, anticlockwise, midAngle, degrees, isRight };
  }

  /* ------------------------------------------------------------------------
     Polygon / Triangle / Quad Vertex Computation
     ------------------------------------------------------------------------ */

  function getClosedPolygonVertices(obj) {
    const k = obj.kind;
    if ((k === 'tri-general' || k === 'tri-scalene') && Array.isArray(obj.pts)) {
      return obj.pts;
    }

    const cx = obj.cx;
    const cy = obj.cy;
    const r = obj.rotation || 0;
    const hw = (obj.w || 120) * 0.5;
    const hh = (obj.h || 100) * 0.5;

    if (k === 'tri-equilateral') {
      const side = Math.max(20, obj.w || 140);
      const R = side / Math.sqrt(3);
      return [
        rotPt(0, -R, cx, cy, r),
        rotPt(side * 0.5, R * 0.5, cx, cy, r),
        rotPt(-side * 0.5, R * 0.5, cx, cy, r)
      ];
    }

    if (k === 'tri-isosceles') {
      return [
        rotPt(0, -hh, cx, cy, r),
        rotPt(hw, hh, cx, cy, r),
        rotPt(-hw, hh, cx, cy, r)
      ];
    }

    if (k === 'tri-right') {
      return [
        rotPt(-hw, hh, cx, cy, r),
        rotPt(hw, hh, cx, cy, r),
        rotPt(-hw, -hh, cx, cy, r)
      ];
    }

    if (k === 'quad-square' || k === 'quad-rectangle') {
      const w2 = k === 'quad-square' ? hw : hw;
      const h2 = k === 'quad-square' ? hw : hh;
      return [
        rotPt(-w2, -h2, cx, cy, r),
        rotPt(w2, -h2, cx, cy, r),
        rotPt(w2, h2, cx, cy, r),
        rotPt(-w2, h2, cx, cy, r)
      ];
    }

    if (k === 'quad-rhombus') {
      return [
        rotPt(0, -hh, cx, cy, r),
        rotPt(hw, 0, cx, cy, r),
        rotPt(0, hh, cx, cy, r),
        rotPt(-hw, 0, cx, cy, r)
      ];
    }

    if (k === 'quad-parallelogram') {
      const skew = obj.skew !== undefined ? obj.skew : hw * 0.35;
      return [
        rotPt(-hw + skew, -hh, cx, cy, r),
        rotPt(hw + skew, -hh, cx, cy, r),
        rotPt(hw - skew, hh, cx, cy, r),
        rotPt(-hw - skew, hh, cx, cy, r)
      ];
    }

    if (k === 'quad-trapezium') {
      const topRatio = clamp(obj.topRatio ?? 0.54, 0.2, 0.9);
      const thw = hw * topRatio;
      return [
        rotPt(-thw, -hh, cx, cy, r),
        rotPt(thw, -hh, cx, cy, r),
        rotPt(hw, hh, cx, cy, r),
        rotPt(-hw, hh, cx, cy, r)
      ];
    }

    if (k === 'poly-pentagon' || k === 'poly-hexagon' || k === 'poly-regular') {
      const sides = clamp(Math.round(obj.sides || TOOL_CATALOG[k]?.sides || 5), 3, 20);
      const rad = Math.max(12, obj.r || 80);
      const pts = [];
      const baseAngle = -Math.PI * 0.5 + r;
      for (let i = 0; i < sides; i++) {
        const a = baseAngle + (TAU * i) / sides;
        pts.push({ x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad });
      }
      return pts;
    }

    return [];
  }

  function getDerivedLineSegments(obj) {
    const k = obj.kind;
    if (k === 'segment' || k === 'horizontal-line' || k === 'vertical-line' || k === 'line' || k === 'ray') {
      return [{ p1: obj.p1, p2: obj.p2 }];
    }
    if (k === 'parallel-lines') {
      const dx = obj.p2.x - obj.p1.x;
      const dy = obj.p2.y - obj.p1.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const sp = obj.spacing ?? 56;
      return [
        { p1: obj.p1, p2: obj.p2 },
        { p1: { x: obj.p1.x + nx * sp, y: obj.p1.y + ny * sp }, p2: { x: obj.p2.x + nx * sp, y: obj.p2.y + ny * sp } }
      ];
    }
    if (k === 'perpendicular-lines') {
      const dx = obj.p2.x - obj.p1.x;
      const dy = obj.p2.y - obj.p1.y;
      const len = Math.hypot(dx, dy) || 1;
      const crossHalf = Math.max(40, (obj.crossLen ?? len) * 0.5);
      const mx = (obj.p1.x + obj.p2.x) * 0.5;
      const my = (obj.p1.y + obj.p2.y) * 0.5;
      const ux = -dy / len;
      const uy = dx / len;
      return [
        { p1: obj.p1, p2: obj.p2 },
        { p1: { x: mx - ux * crossHalf, y: my - uy * crossHalf }, p2: { x: mx + ux * crossHalf, y: my + uy * crossHalf }, crossPt: { x: mx, y: my } }
      ];
    }
    if (k === 'tangent-line') {
      const tx = obj.cx + Math.cos(obj.contactAngle) * obj.r;
      const ty = obj.cy + Math.sin(obj.contactAngle) * obj.r;
      const ux = -Math.sin(obj.contactAngle);
      const uy = Math.cos(obj.contactAngle);
      const half = Math.max(60, (obj.lineLength || 180) * 0.5);
      return [{
        p1: { x: tx - ux * half, y: ty - uy * half },
        p2: { x: tx + ux * half, y: ty + uy * half },
        contact: { x: tx, y: ty }
      }];
    }
    if (k === 'secant-line') {
      const a1 = obj.angleA ?? -Math.PI * 0.78;
      const a2 = obj.angleB ?? -Math.PI * 0.15;
      const c1 = { x: obj.cx + Math.cos(a1) * obj.r, y: obj.cy + Math.sin(a1) * obj.r };
      const c2 = { x: obj.cx + Math.cos(a2) * obj.r, y: obj.cy + Math.sin(a2) * obj.r };
      const dx = c2.x - c1.x;
      const dy = c2.y - c1.y;
      const len = Math.hypot(dx, dy) || 1;
      const ext = Math.max(36, obj.r * 0.45);
      return [{
        p1: { x: c1.x - (dx / len) * ext, y: c1.y - (dy / len) * ext },
        p2: { x: c2.x + (dx / len) * ext, y: c2.y + (dy / len) * ext },
        c1,
        c2
      }];
    }
    return [];
  }

  /* ------------------------------------------------------------------------
     Bounding Box & Hit Testing
     ------------------------------------------------------------------------ */

  function bboxFromPoints(pts, pad) {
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
    if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
  }

  function computeBBox(obj) {
    const pad = Math.max(12, (obj.size || 4) * 1.5);
    const cat = getCategory(obj.kind);

    if (obj.kind === 'point') {
      return bboxFromPoints([obj.p], pad + 10);
    }

    if (cat === 'lines') {
      const segs = getDerivedLineSegments(obj);
      const pts = [];
      for (const s of segs) pts.push(s.p1, s.p2);
      if ((obj.kind === 'tangent-line' || obj.kind === 'secant-line') && obj.showCircle !== false) {
        pts.push({ x: obj.cx - obj.r, y: obj.cy - obj.r }, { x: obj.cx + obj.r, y: obj.cy + obj.r });
      }
      return bboxFromPoints(pts, pad + (obj.kind === 'line' || obj.kind === 'ray' ? 36 : 10));
    }

    if (cat === 'angles') {
      const pts = [obj.v, obj.a, obj.b];
      if (obj.kind === 'angle-bisector') {
        const m = computeAngleMetrics(obj);
        const bl = Math.max(Math.hypot(obj.a.x - obj.v.x, obj.a.y - obj.v.y), Math.hypot(obj.b.x - obj.v.x, obj.b.y - obj.v.y));
        pts.push({ x: obj.v.x + Math.cos(m.midAngle) * bl, y: obj.v.y + Math.sin(m.midAngle) * bl });
      }
      const rPad = Math.max(pad, (obj.arcRadius || 42) + 20);
      return bboxFromPoints(pts, rPad);
    }

    if (cat === 'circular') {
      const r = obj.r || 60;
      const rx = obj.kind === 'circ-ellipse' ? (obj.rx || r) : r;
      const ry = obj.kind === 'circ-ellipse' ? (obj.ry || r) : r;
      const bound = Math.max(rx, ry);
      return {
        minX: obj.cx - bound - pad,
        minY: obj.cy - bound - pad,
        maxX: obj.cx + bound + pad,
        maxY: obj.cy + bound + pad
      };
    }

    return bboxFromPoints(getClosedPolygonVertices(obj), pad);
  }

  function hitTest(obj, wx, wy, tol = 8) {
    const hitTol = tol + Math.max(4, (obj.size || 4) * 0.6);
    const cat = getCategory(obj.kind);

    if (obj.kind === 'point') {
      return Math.hypot(wx - obj.p.x, wy - obj.p.y) <= hitTol + 8;
    }

    if (cat === 'lines') {
      const segs = getDerivedLineSegments(obj);
      for (const s of segs) {
        if (obj.kind === 'line' || obj.kind === 'horizontal-line' || obj.kind === 'vertical-line') {
          if (distToSegment(wx, wy, s.p1.x, s.p1.y, s.p2.x, s.p2.y) <= hitTol + 8) return true;
        } else {
          if (distToSegment(wx, wy, s.p1.x, s.p1.y, s.p2.x, s.p2.y) <= hitTol + 4) return true;
        }
      }
      if ((obj.kind === 'tangent-line' || obj.kind === 'secant-line') && obj.showCircle !== false) {
        if (Math.abs(Math.hypot(wx - obj.cx, wy - obj.cy) - obj.r) <= hitTol) return true;
      }
      return false;
    }

    if (cat === 'angles') {
      if (distToSegment(wx, wy, obj.v.x, obj.v.y, obj.a.x, obj.a.y) <= hitTol) return true;
      if (distToSegment(wx, wy, obj.v.x, obj.v.y, obj.b.x, obj.b.y) <= hitTol) return true;
      const dV = Math.hypot(wx - obj.v.x, wy - obj.v.y);
      return Math.abs(dV - (obj.arcRadius || 42)) <= hitTol + 6;
    }

    if (cat === 'circular') {
      const lp = toLocalPt(wx, wy, obj.cx, obj.cy, obj.rotation || 0);
      if (obj.kind === 'circ-ellipse') {
        const rx = Math.max(4, obj.rx || 60);
        const ry = Math.max(4, obj.ry || 40);
        const norm = (lp.x * lp.x) / (rx * rx) + (lp.y * lp.y) / (ry * ry);
        return obj.fillMode && obj.fillMode !== 'none' ? norm <= 1.15 : Math.abs(Math.sqrt(norm) - 1) * Math.min(rx, ry) <= hitTol;
      }
      const r = Math.max(4, obj.r || 60);
      if (obj.kind === 'circ-semicircle') {
        if (distToSegment(lp.x, lp.y, -r, 0, r, 0) <= hitTol) return true;
        const d = Math.hypot(lp.x, lp.y);
        if (lp.y <= 4 && (obj.fillMode && obj.fillMode !== 'none' ? d <= r + hitTol : Math.abs(d - r) <= hitTol)) return true;
        return false;
      }
      const d = Math.hypot(lp.x, lp.y);
      return obj.fillMode && obj.fillMode !== 'none' ? d <= r + hitTol : Math.abs(d - r) <= hitTol;
    }

    // Closed Polygon / Triangle / Quad
    const pts = getClosedPolygonVertices(obj);
    for (let i = 0; i < pts.length; i++) {
      const p1 = pts[i];
      const p2 = pts[(i + 1) % pts.length];
      if (distToSegment(wx, wy, p1.x, p1.y, p2.x, p2.y) <= hitTol) return true;
    }
    // Check inside point-in-polygon if filled or inside bbox for easy grab
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x, yi = pts[i].y;
      const xj = pts[j].x, yj = pts[j].y;
      const intersect = ((yi > wy) !== (yj > wy)) && (wx < ((xj - xi) * (wy - yi)) / (yj - yi + 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  /* ------------------------------------------------------------------------
     Translation & Immutable Transform Helpers
     ------------------------------------------------------------------------ */

  function translateGeometry(obj, dx, dy) {
    const shiftPt = (p) => ({ x: p.x + dx, y: p.y + dy });
    const next = { ...obj };
    if (obj.p) next.p = shiftPt(obj.p);
    if (obj.p1) next.p1 = shiftPt(obj.p1);
    if (obj.p2) next.p2 = shiftPt(obj.p2);
    if (obj.v) next.v = shiftPt(obj.v);
    if (obj.a) next.a = shiftPt(obj.a);
    if (obj.b) next.b = shiftPt(obj.b);
    if (obj.cx !== undefined) next.cx = obj.cx + dx;
    if (obj.cy !== undefined) next.cy = obj.cy + dy;
    if (Array.isArray(obj.pts)) next.pts = obj.pts.map(shiftPt);
    next.bbox = computeBBox(next);
    return next;
  }

  /* ------------------------------------------------------------------------
     Interactive Edit Handles (For Selected Geometry Objects)
     ------------------------------------------------------------------------ */

  function getEditHandles(obj, zoom = 1) {
    const handles = [];
    const cat = getCategory(obj.kind);
    const inv = 1 / Math.max(0.25, zoom);

    if (obj.kind === 'point') {
      handles.push({ kind: 'vertex', key: 'p', x: obj.p.x, y: obj.p.y, color: '#38bdf8' });
      return handles;
    }

    if (cat === 'lines') {
      if (obj.kind === 'tangent-line') {
        const seg = getDerivedLineSegments(obj)[0];
        handles.push({ kind: 'tangent-contact', key: 'contact', x: seg.contact.x, y: seg.contact.y, color: '#fbbf24' });
        handles.push({ kind: 'circle-radius', key: 'radius', x: obj.cx + obj.r, y: obj.cy, color: '#38bdf8' });
        return handles;
      }
      if (obj.kind === 'secant-line') {
        const seg = getDerivedLineSegments(obj)[0];
        handles.push({ kind: 'secant-a', key: 'angleA', x: seg.c1.x, y: seg.c1.y, color: '#fbbf24' });
        handles.push({ kind: 'secant-b', key: 'angleB', x: seg.c2.x, y: seg.c2.y, color: '#fbbf24' });
        handles.push({ kind: 'circle-radius', key: 'radius', x: obj.cx + obj.r, y: obj.cy, color: '#38bdf8' });
        return handles;
      }
      handles.push({ kind: 'line-p1', key: 'p1', x: obj.p1.x, y: obj.p1.y, color: '#38bdf8' });
      handles.push({ kind: 'line-p2', key: 'p2', x: obj.p2.x, y: obj.p2.y, color: '#38bdf8' });
      if (obj.kind === 'parallel-lines') {
        const segs = getDerivedLineSegments(obj);
        const mx = (segs[1].p1.x + segs[1].p2.x) * 0.5;
        const my = (segs[1].p1.y + segs[1].p2.y) * 0.5;
        handles.push({ kind: 'parallel-spacing', key: 'spacing', x: mx, y: my, color: '#fbbf24' });
      }
      return handles;
    }

    if (cat === 'angles') {
      const m = computeAngleMetrics(obj);
      const ar = obj.arcRadius || 42;
      handles.push({ kind: 'angle-v', key: 'v', x: obj.v.x, y: obj.v.y, color: '#ef4444' });
      handles.push({ kind: 'angle-a', key: 'a', x: obj.a.x, y: obj.a.y, color: '#38bdf8' });
      handles.push({ kind: 'angle-b', key: 'b', x: obj.b.x, y: obj.b.y, color: '#38bdf8' });
      handles.push({
        kind: 'angle-arc-r',
        key: 'arcRadius',
        x: obj.v.x + Math.cos(m.midAngle) * ar,
        y: obj.v.y + Math.sin(m.midAngle) * ar,
        color: '#fbbf24'
      });
      return handles;
    }

    if (obj.kind === 'tri-general' || obj.kind === 'tri-scalene') {
      (obj.pts || []).forEach((pt, idx) => {
        handles.push({ kind: 'poly-vertex', index: idx, x: pt.x, y: pt.y, color: '#38bdf8' });
      });
      return handles;
    }

    // Center-anchored Shapes & Circular Shapes: Rotate handle + Resize handle
    const cx = obj.cx;
    const cy = obj.cy;
    const r = obj.rotation || 0;
    const rotRad = cat === 'circular'
      ? (obj.kind === 'circ-ellipse' ? obj.ry : obj.r) + 28 * inv
      : ((obj.r || (obj.h || 100) * 0.5) + 28 * inv);
    const rotPos = rotPt(0, -rotRad, cx, cy, r);
    handles.push({ kind: 'shape-rotate', key: 'rotation', x: rotPos.x, y: rotPos.y, color: '#38bdf8' });

    if (cat === 'circular') {
      const rx = obj.kind === 'circ-ellipse' ? obj.rx : obj.r;
      const ry = obj.kind === 'circ-ellipse' ? obj.ry : obj.r;
      const rxPos = rotPt(rx, 0, cx, cy, r);
      handles.push({ kind: 'shape-resize-x', key: 'rx', x: rxPos.x, y: rxPos.y, color: '#fbbf24' });
      if (obj.kind === 'circ-ellipse') {
        const ryPos = rotPt(0, ry, cx, cy, r);
        handles.push({ kind: 'shape-resize-y', key: 'ry', x: ryPos.x, y: ryPos.y, color: '#fbbf24' });
      }
      return handles;
    }

    if (obj.kind === 'poly-pentagon' || obj.kind === 'poly-hexagon' || obj.kind === 'poly-regular') {
      const radPos = rotPt(obj.r || 80, 0, cx, cy, r);
      handles.push({ kind: 'shape-resize-r', key: 'r', x: radPos.x, y: radPos.y, color: '#fbbf24' });
      return handles;
    }

    const hw = (obj.w || 120) * 0.5;
    const hh = (obj.h || 100) * 0.5;
    const corner = rotPt(hw, obj.kind === 'quad-square' || obj.kind === 'tri-equilateral' ? hw : hh, cx, cy, r);
    handles.push({ kind: 'shape-resize-wh', key: 'wh', x: corner.x, y: corner.y, color: '#fbbf24' });
    return handles;
  }

  function hitTestHandle(obj, wx, wy, zoom = 1) {
    if (!obj || obj.type !== 'geometry') return null;
    const tol = 15 / Math.max(0.25, zoom);
    const handles = getEditHandles(obj, zoom);
    for (const h of handles) {
      if (Math.hypot(wx - h.x, wy - h.y) <= tol) {
        return h;
      }
    }
    return null;
  }

  function applyHandleDrag(origObj, handle, wx, wy, shiftKey = false) {
    const next = { ...origObj };
    const k = next.kind;

    if (handle.kind === 'vertex') {
      next.p = { x: wx, y: wy };
    } else if (handle.kind === 'line-p1' || handle.kind === 'line-p2') {
      const isP1 = handle.kind === 'line-p1';
      let nx = wx;
      let ny = wy;
      if (k === 'horizontal-line') {
        ny = isP1 ? origObj.p2.y : origObj.p1.y;
      } else if (k === 'vertical-line') {
        nx = isP1 ? origObj.p2.x : origObj.p1.x;
      }
      if (isP1) next.p1 = { x: nx, y: ny };
      else next.p2 = { x: nx, y: ny };
    } else if (handle.kind === 'parallel-spacing') {
      const dx = next.p2.x - next.p1.x;
      const dy = next.p2.y - next.p1.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const proj = (wx - next.p1.x) * nx + (wy - next.p1.y) * ny;
      next.spacing = Math.abs(proj) < 10 ? (proj >= 0 ? 10 : -10) : proj;
    } else if (handle.kind === 'tangent-contact') {
      next.contactAngle = Math.atan2(wy - next.cy, wx - next.cx);
    } else if (handle.kind === 'circle-radius') {
      next.r = clamp(Math.hypot(wx - next.cx, wy - next.cy), 20, 480);
    } else if (handle.kind === 'secant-a') {
      next.angleA = Math.atan2(wy - next.cy, wx - next.cx);
    } else if (handle.kind === 'secant-b') {
      next.angleB = Math.atan2(wy - next.cy, wx - next.cx);
    } else if (handle.kind === 'angle-v') {
      next.v = { x: wx, y: wy };
    } else if (handle.kind === 'angle-a') {
      next.a = { x: wx, y: wy };
      if (k === 'right-angle' || k === 'straight-angle') {
        const a1 = Math.atan2(next.a.y - next.v.y, next.a.x - next.v.x);
        const lenB = Math.hypot(next.b.x - next.v.x, next.b.y - next.v.y);
        const target = k === 'right-angle' ? a1 - Math.PI * 0.5 : a1 + Math.PI;
        next.b = { x: next.v.x + Math.cos(target) * lenB, y: next.v.y + Math.sin(target) * lenB };
      }
    } else if (handle.kind === 'angle-b') {
      let bx = wx;
      let by = wy;
      if (k === 'right-angle' || k === 'straight-angle') {
        const a1 = Math.atan2(next.a.y - next.v.y, next.a.x - next.v.x);
        const lenB = Math.max(30, Math.hypot(wx - next.v.x, wy - next.v.y));
        const target = k === 'right-angle' ? a1 - Math.PI * 0.5 : a1 + Math.PI;
        bx = next.v.x + Math.cos(target) * lenB;
        by = next.v.y + Math.sin(target) * lenB;
      }
      next.b = { x: bx, y: by };
    } else if (handle.kind === 'angle-arc-r') {
      next.arcRadius = clamp(Math.round(Math.hypot(wx - next.v.x, wy - next.v.y)), 18, 160);
    } else if (handle.kind === 'poly-vertex') {
      const pts = (origObj.pts || []).map((p) => ({ ...p }));
      pts[handle.index] = { x: wx, y: wy };
      next.pts = pts;
    } else if (handle.kind === 'shape-rotate') {
      let ang = Math.atan2(wy - next.cy, wx - next.cx) + Math.PI * 0.5;
      if (shiftKey) ang = Math.round(ang / (Math.PI / 12)) * (Math.PI / 12);
      next.rotation = ang;
    } else if (handle.kind === 'shape-resize-x') {
      const lp = toLocalPt(wx, wy, next.cx, next.cy, next.rotation || 0);
      const val = clamp(Math.abs(lp.x), 16, 480);
      if (k === 'circ-ellipse') next.rx = val;
      else next.r = val;
    } else if (handle.kind === 'shape-resize-y') {
      const lp = toLocalPt(wx, wy, next.cx, next.cy, next.rotation || 0);
      next.ry = clamp(Math.abs(lp.y), 16, 480);
    } else if (handle.kind === 'shape-resize-r') {
      next.r = clamp(Math.hypot(wx - next.cx, wy - next.cy), 18, 480);
    } else if (handle.kind === 'shape-resize-wh') {
      const lp = toLocalPt(wx, wy, next.cx, next.cy, next.rotation || 0);
      const w = clamp(Math.abs(lp.x) * 2, 28, 800);
      const h = clamp(Math.abs(lp.y) * 2, 28, 800);
      if (k === 'quad-square' || k === 'tri-equilateral') {
        const s = Math.max(w, h);
        next.w = s;
        next.h = s;
      } else {
        next.w = w;
        next.h = h;
      }
    }

    next.bbox = computeBBox(next);
    return next;
  }

  /* ------------------------------------------------------------------------
     Creation Flow (Drag on Canvas OR Place by Exact Dimensions)
     ------------------------------------------------------------------------ */

  function findNearbyCircleOnPage(page, wx, wy) {
    if (!page || !Array.isArray(page.objects)) return null;
    for (let i = page.objects.length - 1; i >= 0; i--) {
      const o = page.objects[i];
      if (o.type === 'shape' && (o.shape === 'circle' || o.shape === 'arc')) {
        const r = o.shape === 'arc' ? o.r : Math.max(Math.abs(o.x2 - o.x1), Math.abs(o.y2 - o.y1)) * 0.5;
        const cx = o.shape === 'arc' ? o.cx : Math.min(o.x1, o.x2) + (o.x2 >= o.x1 ? r : -r) + (o.x2 >= o.x1 ? 0 : Math.abs(o.x2 - o.x1));
        const cy = o.shape === 'arc' ? o.cy : Math.min(o.y1, o.y2) + r;
        if (Math.abs(Math.hypot(wx - cx, wy - cy) - r) <= 120) {
          return { cx, cy, r };
        }
      } else if (o.type === 'geometry' && (o.kind === 'circ-circle' || o.kind === 'circ-semicircle')) {
        if (Math.abs(Math.hypot(wx - o.cx, wy - o.cy) - o.r) <= 120) {
          return { cx: o.cx, cy: o.cy, r: o.r };
        }
      }
    }
    return null;
  }

  function buildBaseObject(kind, cfg) {
    return {
      id: SmartBoard.Storage.createId('geom'),
      type: 'geometry',
      kind,
      color: cfg.color,
      adaptiveInk: Boolean(cfg.adaptiveInk),
      fillColor: cfg.fillColor || cfg.color,
      adaptiveFill: Boolean(cfg.adaptiveFill ?? false),
      fillMode: cfg.fillMode || 'none',
      size: Number(cfg.size || 4),
      opacity: Number(cfg.opacity ?? 1),
      showLabels: cfg.showLabels !== false,
      bbox: null
    };
  }

  function startGeometry(wx, wy, config, page) {
    const k = config.kind || 'segment';
    const obj = buildBaseObject(k, config);
    const cat = getCategory(k);

    if (k === 'point') {
      obj.p = { x: wx, y: wy };
      obj.label = 'P';
    } else if (k === 'tangent-line' || k === 'secant-line') {
      const snappedCircle = findNearbyCircleOnPage(page, wx, wy);
      if (snappedCircle) {
        obj.cx = snappedCircle.cx;
        obj.cy = snappedCircle.cy;
        obj.r = snappedCircle.r;
        obj.showCircle = false;
      } else {
        obj.cx = wx;
        obj.cy = wy;
        obj.r = 75;
        obj.showCircle = true;
      }
      obj.contactAngle = snappedCircle ? Math.atan2(wy - obj.cy, wx - obj.cx) : -Math.PI * 0.25;
      obj.lineLength = 190;
      obj.angleA = -Math.PI * 0.78;
      obj.angleB = -Math.PI * 0.16;
    } else if (cat === 'lines') {
      obj.p1 = { x: wx, y: wy };
      obj.p2 = { x: wx, y: wy };
      if (k === 'parallel-lines') obj.spacing = 56;
      if (k === 'perpendicular-lines') obj.crossLen = 140;
    } else if (cat === 'angles') {
      obj.v = { x: wx, y: wy };
      obj.a = { x: wx + 130, y: wy };
      const defDeg = k === 'right-angle' ? 90 : k === 'obtuse-angle' ? 120 : k === 'straight-angle' ? 180 : k === 'reflex-angle' ? 240 : k === 'angle-bisector' ? 60 : 45;
      const rad = (defDeg * Math.PI) / 180;
      obj.b = { x: wx + Math.cos(-rad) * 130, y: wy + Math.sin(-rad) * 130 };
      obj.arcRadius = 42;
      obj.reflex = k === 'reflex-angle';
    } else if (cat === 'circular') {
      obj.cx = wx;
      obj.cy = wy;
      obj.startX = wx;
      obj.startY = wy;
      obj.r = 1;
      obj.rx = 1;
      obj.ry = 1;
      obj.rotation = 0;
    } else {
      obj.startX = wx;
      obj.startY = wy;
      obj.cx = wx;
      obj.cy = wy;
      obj.w = 2;
      obj.h = 2;
      obj.r = 2;
      obj.rotation = 0;
      if (k === 'poly-pentagon' || k === 'poly-hexagon' || k === 'poly-regular') {
        obj.sides = k === 'poly-pentagon' ? 5 : k === 'poly-hexagon' ? 6 : clamp(Math.round(config.sides || 8), 3, 20);
      }
      if (k === 'tri-general' || k === 'tri-scalene') {
        obj.pts = [{ x: wx, y: wy }, { x: wx, y: wy }, { x: wx, y: wy }];
      }
    }

    activeGeometry = obj;
  }

  function updateGeometry(wx, wy, shiftKey = false) {
    if (!activeGeometry) return;
    const obj = activeGeometry;
    const k = obj.kind;
    const cat = getCategory(k);

    if (k === 'point') {
      obj.p = { x: wx, y: wy };
      return;
    }

    if (k === 'tangent-line') {
      if (obj.showCircle === false) {
        obj.contactAngle = Math.atan2(wy - obj.cy, wx - obj.cx);
      } else {
        const d = Math.hypot(wx - obj.cx, wy - obj.cy);
        if (d > 15) {
          obj.r = clamp(d, 24, 320);
          obj.contactAngle = Math.atan2(wy - obj.cy, wx - obj.cx);
        }
      }
      return;
    }

    if (k === 'secant-line') {
      if (obj.showCircle === false) {
        obj.angleB = Math.atan2(wy - obj.cy, wx - obj.cx);
      } else {
        const d = Math.hypot(wx - obj.cx, wy - obj.cy);
        if (d > 15) {
          obj.r = clamp(d, 28, 320);
          obj.angleB = Math.atan2(wy - obj.cy, wx - obj.cx);
          obj.angleA = obj.angleB - Math.PI * 0.65;
        }
      }
      return;
    }

    if (cat === 'lines') {
      if (k === 'horizontal-line') {
        obj.p2 = { x: wx, y: obj.p1.y };
      } else if (k === 'vertical-line') {
        obj.p2 = { x: obj.p1.x, y: wy };
      } else if (shiftKey) {
        const dx = wx - obj.p1.x;
        const dy = wy - obj.p1.y;
        const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(dx, dy);
        obj.p2 = { x: obj.p1.x + Math.cos(a) * len, y: obj.p1.y + Math.sin(a) * len };
      } else {
        obj.p2 = { x: wx, y: wy };
      }
      if (k === 'perpendicular-lines') {
        obj.crossLen = Math.max(80, Math.hypot(obj.p2.x - obj.p1.x, obj.p2.y - obj.p1.y) * 0.85);
      }
      return;
    }

    if (cat === 'angles') {
      const dx = wx - obj.v.x;
      const dy = wy - obj.v.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 14) return;
      const armLen = Math.max(70, dist);
      obj.a = { x: obj.v.x + armLen, y: obj.v.y };
      let ang = Math.atan2(dy, dx);
      if (k === 'right-angle') {
        ang = -Math.PI * 0.5;
      } else if (k === 'straight-angle') {
        ang = Math.PI;
      } else if (k === 'acute-angle') {
        let deg = normAngle(-ang) * (180 / Math.PI);
        deg = clamp(deg, 5, 85);
        ang = -(deg * Math.PI) / 180;
      } else if (k === 'obtuse-angle') {
        let deg = normAngle(-ang) * (180 / Math.PI);
        deg = clamp(deg, 95, 175);
        ang = -(deg * Math.PI) / 180;
      } else if (k === 'reflex-angle') {
        let deg = normAngle(-ang) * (180 / Math.PI);
        if (deg <= 185) deg = 240;
        ang = -(clamp(deg, 185, 350) * Math.PI) / 180;
      }
      obj.b = { x: obj.v.x + Math.cos(ang) * armLen, y: obj.v.y + Math.sin(ang) * armLen };
      return;
    }

    const dx = wx - obj.startX;
    const dy = wy - obj.startY;

    if (cat === 'circular') {
      if (k === 'circ-ellipse') {
        obj.cx = (obj.startX + wx) * 0.5;
        obj.cy = (obj.startY + wy) * 0.5;
        obj.rx = Math.max(4, Math.abs(dx) * 0.5);
        obj.ry = Math.max(4, Math.abs(dy) * 0.5);
      } else {
        obj.cx = obj.startX;
        obj.cy = obj.startY;
        obj.r = Math.max(4, Math.hypot(dx, dy));
      }
      return;
    }

    if (k === 'tri-general' || k === 'tri-scalene') {
      const left = Math.min(obj.startX, wx);
      const right = Math.max(obj.startX, wx);
      const top = Math.min(obj.startY, wy);
      const bottom = Math.max(obj.startY, wy);
      const w = right - left;
      const apexFrac = k === 'tri-scalene' ? 0.28 : 0.48;
      obj.pts = [
        { x: left + w * apexFrac, y: top },
        { x: right, y: bottom },
        { x: left, y: bottom - (k === 'tri-scalene' ? (bottom - top) * 0.14 : 0) }
      ];
      return;
    }

    if (k === 'poly-pentagon' || k === 'poly-hexagon' || k === 'poly-regular') {
      obj.cx = obj.startX;
      obj.cy = obj.startY;
      obj.r = Math.max(8, Math.hypot(dx, dy));
      return;
    }

    // Center-anchored box shapes
    obj.cx = (obj.startX + wx) * 0.5;
    obj.cy = (obj.startY + wy) * 0.5;
    const aw = Math.max(10, Math.abs(dx));
    const ah = Math.max(10, Math.abs(dy));
    if (k === 'quad-square' || k === 'tri-equilateral') {
      const s = Math.max(aw, ah);
      obj.w = s;
      obj.h = s;
    } else {
      obj.w = aw;
      obj.h = ah;
    }
  }

  function finishGeometry() {
    if (!activeGeometry) return null;
    const done = activeGeometry;
    activeGeometry = null;
    const k = done.kind;
    const cat = getCategory(k);

    if (k === 'point') {
      done.bbox = computeBBox(done);
      return done;
    }

    if (k === 'tangent-line' || k === 'secant-line') {
      done.bbox = computeBBox(done);
      return done;
    }

    if (cat === 'lines') {
      if (Math.hypot(done.p2.x - done.p1.x, done.p2.y - done.p1.y) < 5) {
        // Provide clean default extent on tap
        if (k === 'vertical-line') done.p2 = { x: done.p1.x, y: done.p1.y + 140 };
        else done.p2 = { x: done.p1.x + 160, y: done.p1.y };
      }
      done.bbox = computeBBox(done);
      return done;
    }

    if (cat === 'angles') {
      done.bbox = computeBBox(done);
      return done;
    }

    if (cat === 'circular') {
      if (k === 'circ-ellipse' && done.rx < 8 && done.ry < 8) {
        done.rx = 85;
        done.ry = 52;
      } else if (k !== 'circ-ellipse' && done.r < 8) {
        done.r = 70;
      }
      done.bbox = computeBBox(done);
      return done;
    }

    if (k === 'tri-general' || k === 'tri-scalene') {
      const pts = done.pts || [];
      if (pts.length < 3 || Math.hypot(pts[1].x - pts[2].x, pts[1].y - pts[2].y) < 10) {
        const sx = done.startX;
        const sy = done.startY;
        done.pts = k === 'tri-scalene'
          ? [{ x: sx - 25, y: sy - 95 }, { x: sx + 85, y: sy + 55 }, { x: sx - 75, y: sy + 35 }]
          : [{ x: sx, y: sy - 85 }, { x: sx + 75, y: sy + 55 }, { x: sx - 75, y: sy + 55 }];
      }
      done.bbox = computeBBox(done);
      return done;
    }

    if ((done.r || 0) < 12 && (k === 'poly-pentagon' || k === 'poly-hexagon' || k === 'poly-regular')) {
      done.r = 72;
    }
    if ((done.w || 0) < 12) {
      done.w = 130;
      done.h = (k === 'quad-square' || k === 'tri-equilateral') ? 130 : 95;
    }
    done.bbox = computeBBox(done);
    return done;
  }

  function cancelGeometry() {
    activeGeometry = null;
  }

  function createByDimensions(kind, dims, centerWorld, cfg) {
    const obj = buildBaseObject(kind, cfg);
    const cat = getCategory(kind);
    const cx = centerWorld.x;
    const cy = centerWorld.y;

    if (kind === 'point') {
      obj.p = { x: cx, y: cy };
      obj.label = 'P';
    } else if (kind === 'tangent-line' || kind === 'secant-line') {
      obj.cx = cx;
      obj.cy = cy;
      obj.r = clamp(Number(dims.radius || 75), 20, 420);
      obj.showCircle = true;
      obj.contactAngle = ((Number(dims.angleDeg ?? -45)) * Math.PI) / 180;
      obj.lineLength = clamp(Number(dims.width || 190), 60, 600);
      obj.angleA = -Math.PI * 0.78;
      obj.angleB = -Math.PI * 0.16;
    } else if (cat === 'lines') {
      const len = clamp(Number(dims.width || 180), 20, 800);
      const ang = kind === 'horizontal-line' ? 0 : kind === 'vertical-line' ? Math.PI * 0.5 : ((Number(dims.angleDeg || 0)) * Math.PI) / 180;
      obj.p1 = { x: cx - Math.cos(ang) * len * 0.5, y: cy - Math.sin(ang) * len * 0.5 };
      obj.p2 = { x: cx + Math.cos(ang) * len * 0.5, y: cy + Math.sin(ang) * len * 0.5 };
      if (kind === 'parallel-lines') obj.spacing = clamp(Number(dims.spacing || 56), 12, 240);
      if (kind === 'perpendicular-lines') obj.crossLen = len * 0.85;
    } else if (cat === 'angles') {
      const armLen = clamp(Number(dims.width || 140), 40, 450);
      const defDeg = kind === 'right-angle' ? 90 : kind === 'obtuse-angle' ? 120 : kind === 'straight-angle' ? 180 : kind === 'reflex-angle' ? 240 : kind === 'angle-bisector' ? 60 : 45;
      const deg = kind === 'right-angle' ? 90 : kind === 'straight-angle' ? 180 : clamp(Number(dims.angleDeg || defDeg), 1, 355);
      const rad = (deg * Math.PI) / 180;
      obj.v = { x: cx - 35, y: cy + 25 };
      obj.a = { x: obj.v.x + armLen, y: obj.v.y };
      obj.b = { x: obj.v.x + Math.cos(-rad) * armLen, y: obj.v.y + Math.sin(-rad) * armLen };
      obj.arcRadius = clamp(Number(dims.arcRadius || 42), 18, 160);
      obj.reflex = kind === 'reflex-angle' || deg > 180;
    } else if (cat === 'circular') {
      obj.cx = cx;
      obj.cy = cy;
      obj.rotation = ((Number(dims.rotationDeg || 0)) * Math.PI) / 180;
      if (kind === 'circ-ellipse') {
        obj.rx = clamp(Number(dims.width || 160) * 0.5, 16, 420);
        obj.ry = clamp(Number(dims.height || 100) * 0.5, 16, 420);
      } else {
        obj.r = clamp(Number(dims.radius || (dims.width ? dims.width * 0.5 : 80)), 16, 420);
      }
    } else if (kind === 'poly-pentagon' || kind === 'poly-hexagon' || kind === 'poly-regular') {
      obj.cx = cx;
      obj.cy = cy;
      obj.r = clamp(Number(dims.radius || 85), 18, 420);
      obj.sides = kind === 'poly-pentagon' ? 5 : kind === 'poly-hexagon' ? 6 : clamp(Math.round(dims.sides || 8), 3, 20);
      obj.rotation = ((Number(dims.rotationDeg || 0)) * Math.PI) / 180;
    } else if (kind === 'tri-general' || kind === 'tri-scalene') {
      const w = clamp(Number(dims.width || 150), 30, 600);
      const h = clamp(Number(dims.height || 120), 30, 600);
      obj.pts = kind === 'tri-scalene'
        ? [{ x: cx - w * 0.22, y: cy - h * 0.5 }, { x: cx + w * 0.5, y: cy + h * 0.45 }, { x: cx - w * 0.5, y: cy + h * 0.25 }]
        : [{ x: cx, y: cy - h * 0.5 }, { x: cx + w * 0.5, y: cy + h * 0.5 }, { x: cx - w * 0.5, y: cy + h * 0.5 }];
    } else {
      obj.cx = cx;
      obj.cy = cy;
      obj.w = clamp(Number(dims.width || 140), 28, 700);
      obj.h = (kind === 'quad-square' || kind === 'tri-equilateral') ? obj.w : clamp(Number(dims.height || 100), 28, 700);
      obj.rotation = ((Number(dims.rotationDeg || 0)) * Math.PI) / 180;
    }

    obj.bbox = computeBBox(obj);
    return obj;
  }

  /* ------------------------------------------------------------------------
     Canvas Rendering Helpers
     ------------------------------------------------------------------------ */

  function drawArrowHead(ctx, tipX, tipY, dirAngle, headLen, color) {
    const spread = Math.PI / 6.5;
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - Math.cos(dirAngle - spread) * headLen, tipY - Math.sin(dirAngle - spread) * headLen);
    ctx.lineTo(tipX - Math.cos(dirAngle + spread) * headLen, tipY - Math.sin(dirAngle + spread) * headLen);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawRightAngleMarker(ctx, vx, vy, a1, a2, markerSize, color, lineWidth) {
    const d1 = { x: Math.cos(a1) * markerSize, y: Math.sin(a1) * markerSize };
    const d2 = { x: Math.cos(a2) * markerSize, y: Math.sin(a2) * markerSize };
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.2, lineWidth * 0.6);
    ctx.beginPath();
    ctx.moveTo(vx + d1.x, vy + d1.y);
    ctx.lineTo(vx + d1.x + d2.x, vy + d1.y + d2.y);
    ctx.lineTo(vx + d2.x, vy + d2.y);
    ctx.stroke();
    ctx.restore();
  }

  function drawLabelTag(ctx, text, x, y, color, mode) {
    ctx.save();
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + 10;
    ctx.fillStyle = mode === 'whiteboard' ? 'rgba(255,255,255,0.88)' : 'rgba(13,28,22,0.84)';
    ctx.fillRect(x - w * 0.5, y - 10, w, 20);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  function applyShapeFillAndStroke(ctx, obj, strokeColor, mode) {
    const fillColor = SmartBoard.Canvas.resolveInkColor(obj.fillColor, obj.adaptiveFill, mode);
    const op = obj.opacity ?? 1;
    if (obj.fillMode && obj.fillMode !== 'none') {
      ctx.save();
      ctx.fillStyle = fillColor;
      ctx.globalAlpha = obj.fillMode === 'tinted' ? op * 0.28 : op;
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = Math.max(1, obj.size || 4);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = op;
    ctx.stroke();
    ctx.restore();
  }

  function renderGeometry(ctx, obj, mode) {
    const strokeColor = SmartBoard.Canvas.resolveInkColor(obj.color, obj.adaptiveInk, mode);
    const size = Math.max(1, obj.size || 4);
    const op = obj.opacity ?? 1;
    const cat = getCategory(obj.kind);
    const headLen = Math.max(12, size * 3);

    ctx.save();
    ctx.globalAlpha = op;
    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = strokeColor;
    ctx.lineWidth = size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (obj.kind === 'point') {
      ctx.beginPath();
      ctx.arc(obj.p.x, obj.p.y, Math.max(4, size * 1.4), 0, TAU);
      ctx.fill();
      if (obj.showLabels) {
        drawLabelTag(ctx, obj.label || 'P', obj.p.x + 14, obj.p.y - 14, strokeColor, mode);
      }
      ctx.restore();
      return;
    }

    if (cat === 'lines') {
      const segs = getDerivedLineSegments(obj);

      if ((obj.kind === 'tangent-line' || obj.kind === 'secant-line') && obj.showCircle !== false) {
        ctx.save();
        ctx.lineWidth = Math.max(1.5, size * 0.75);
        ctx.globalAlpha = op * 0.78;
        ctx.beginPath();
        ctx.arc(obj.cx, obj.cy, obj.r, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }

      for (const s of segs) {
        const ang = Math.atan2(s.p2.y - s.p1.y, s.p2.x - s.p1.x);
        const ux = Math.cos(ang);
        const uy = Math.sin(ang);
        const isInf = obj.kind === 'line';
        const isRay = obj.kind === 'ray';
        const aX = isInf ? s.p1.x - ux * 28 : s.p1.x;
        const aY = isInf ? s.p1.y - uy * 28 : s.p1.y;
        const bX = isInf || isRay ? s.p2.x + ux * 28 : s.p2.x;
        const bY = isInf || isRay ? s.p2.y + uy * 28 : s.p2.y;

        ctx.beginPath();
        ctx.moveTo(aX, aY);
        ctx.lineTo(bX, bY);
        ctx.stroke();

        if (isInf) {
          drawArrowHead(ctx, aX, aY, ang + Math.PI, headLen, strokeColor);
          drawArrowHead(ctx, bX, bY, ang, headLen, strokeColor);
        } else if (isRay) {
          ctx.beginPath();
          ctx.arc(s.p1.x, s.p1.y, Math.max(3.5, size * 1.1), 0, TAU);
          ctx.fill();
          drawArrowHead(ctx, bX, bY, ang, headLen, strokeColor);
        } else if (obj.kind === 'segment' || obj.kind === 'horizontal-line' || obj.kind === 'vertical-line') {
          ctx.beginPath();
          ctx.arc(s.p1.x, s.p1.y, Math.max(3, size * 0.9), 0, TAU);
          ctx.arc(s.p2.x, s.p2.y, Math.max(3, size * 0.9), 0, TAU);
          ctx.fill();
        }
        if (s.contact) {
          drawRightAngleMarker(ctx, s.contact.x, s.contact.y, obj.contactAngle + Math.PI, Math.atan2(uy, ux), 12, strokeColor, size);
          ctx.beginPath();
          ctx.arc(s.contact.x, s.contact.y, Math.max(4, size * 1.15), 0, TAU);
          ctx.fill();
        }
        if (s.c1 && s.c2) {
          ctx.beginPath();
          ctx.arc(s.c1.x, s.c1.y, Math.max(4, size * 1.15), 0, TAU);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(s.c2.x, s.c2.y, Math.max(4, size * 1.15), 0, TAU);
          ctx.fill();
        }
        if (s.crossPt) {
          drawRightAngleMarker(ctx, s.crossPt.x, s.crossPt.y, ang, ang - Math.PI * 0.5, 14, strokeColor, size);
        }
      }

      if (obj.kind === 'parallel-lines') {
        const ang = Math.atan2(segs[0].p2.y - segs[0].p1.y, segs[0].p2.x - segs[0].p1.x);
        for (const s of segs) {
          drawArrowHead(ctx, (s.p1.x + s.p2.x) * 0.5, (s.p1.y + s.p2.y) * 0.5, ang, Math.max(9, size * 2.2), strokeColor);
        }
      }

      if (obj.showLabels && (obj.kind === 'segment' || obj.kind === 'horizontal-line' || obj.kind === 'vertical-line')) {
        const d = Math.hypot(obj.p2.x - obj.p1.x, obj.p2.y - obj.p1.y);
        drawLabelTag(ctx, `${(d / PX_PER_CM).toFixed(1)} cm`, (obj.p1.x + obj.p2.x) * 0.5, (obj.p1.y + obj.p2.y) * 0.5 - 16, strokeColor, mode);
      }

      ctx.restore();
      return;
    }

    if (cat === 'angles') {
      const m = computeAngleMetrics(obj);
      const isArcOnly = obj.kind === 'angle-arc';

      ctx.save();
      if (isArcOnly) {
        ctx.setLineDash([5, 5]);
        ctx.globalAlpha = op * 0.55;
      }
      ctx.beginPath();
      ctx.moveTo(m.a.x, m.a.y);
      ctx.lineTo(m.v.x, m.v.y);
      ctx.lineTo(m.b.x, m.b.y);
      ctx.stroke();
      ctx.restore();

      if (!isArcOnly) {
        drawArrowHead(ctx, m.a.x, m.a.y, m.a1, headLen * 0.85, strokeColor);
        drawArrowHead(ctx, m.b.x, m.b.y, m.a2, headLen * 0.85, strokeColor);
      }

      // Vertex dot
      ctx.beginPath();
      ctx.arc(m.v.x, m.v.y, Math.max(3.5, size * 1.05), 0, TAU);
      ctx.fill();

      const ar = obj.arcRadius || 42;
      if (m.isRight) {
        drawRightAngleMarker(ctx, m.v.x, m.v.y, m.a1, m.a2, Math.min(26, ar * 0.55), strokeColor, size);
      } else {
        ctx.save();
        ctx.lineWidth = Math.max(1.5, size * 0.6);
        ctx.beginPath();
        ctx.arc(m.v.x, m.v.y, ar, m.a1, m.a2, m.anticlockwise);
        ctx.stroke();
        ctx.restore();
      }

      if (obj.kind === 'angle-bisector') {
        const bLen = Math.max(Math.hypot(m.a.x - m.v.x, m.a.y - m.v.y), Math.hypot(m.b.x - m.v.x, m.b.y - m.v.y));
        const bx = m.v.x + Math.cos(m.midAngle) * bLen;
        const by = m.v.y + Math.sin(m.midAngle) * bLen;
        ctx.save();
        ctx.setLineDash([7, 5]);
        ctx.lineWidth = Math.max(1.5, size * 0.75);
        ctx.beginPath();
        ctx.moveTo(m.v.x, m.v.y);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.restore();
        drawArrowHead(ctx, bx, by, m.midAngle, headLen * 0.75, strokeColor);
      }

      if (obj.showLabels !== false) {
        const lr = ar + 22;
        const lx = m.v.x + Math.cos(m.midAngle) * lr;
        const ly = m.v.y + Math.sin(m.midAngle) * lr;
        const labelStr = obj.kind === 'angle-bisector'
          ? `${m.degrees.toFixed(1)}° (${(m.degrees * 0.5).toFixed(1)}° × 2)`
          : `${m.degrees.toFixed(1)}°`;
        drawLabelTag(ctx, labelStr, lx, ly, strokeColor, mode);
      }

      ctx.restore();
      return;
    }

    if (cat === 'circular') {
      ctx.save();
      ctx.translate(obj.cx, obj.cy);
      ctx.rotate(obj.rotation || 0);
      ctx.beginPath();
      if (obj.kind === 'circ-ellipse') {
        ctx.ellipse(0, 0, Math.max(1, obj.rx || 60), Math.max(1, obj.ry || 40), 0, 0, TAU);
      } else if (obj.kind === 'circ-semicircle') {
        const r = Math.max(1, obj.r || 60);
        ctx.arc(0, 0, r, Math.PI, 0, false);
        ctx.closePath();
      } else {
        ctx.arc(0, 0, Math.max(1, obj.r || 60), 0, TAU);
      }
      ctx.restore();
      applyShapeFillAndStroke(ctx, obj, strokeColor, mode);

      if (obj.showLabels) {
        if (obj.kind === 'circ-ellipse') {
          drawLabelTag(ctx, `${((obj.rx * 2) / PX_PER_CM).toFixed(1)}×${((obj.ry * 2) / PX_PER_CM).toFixed(1)} cm`, obj.cx, obj.cy, strokeColor, mode);
        } else {
          drawLabelTag(ctx, `r=${(obj.r / PX_PER_CM).toFixed(1)} cm`, obj.cx, obj.cy - 14, strokeColor, mode);
        }
      }
      ctx.restore();
      return;
    }

    // Triangles, Quadrilaterals & Regular Polygons
    const pts = getClosedPolygonVertices(obj);
    if (pts.length >= 3) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.closePath();
      applyShapeFillAndStroke(ctx, obj, strokeColor, mode);

      if (obj.kind === 'tri-right') {
        const a1 = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
        const a2 = Math.atan2(pts[2].y - pts[0].y, pts[2].x - pts[0].x);
        drawRightAngleMarker(ctx, pts[0].x, pts[0].y, a1, a2, 16, strokeColor, size);
      }

      if (obj.showLabels) {
        if (obj.kind === 'poly-pentagon' || obj.kind === 'poly-hexagon' || obj.kind === 'poly-regular') {
          const sides = pts.length;
          const intAng = ((sides - 2) * 180) / sides;
          drawLabelTag(ctx, `${sides}-gon · ${intAng.toFixed(1)}°`, obj.cx, obj.cy, strokeColor, mode);
        } else if (obj.kind === 'quad-square' || obj.kind === 'quad-rectangle') {
          const wCm = (obj.w / PX_PER_CM).toFixed(1);
          const hCm = ((obj.kind === 'quad-square' ? obj.w : obj.h) / PX_PER_CM).toFixed(1);
          drawLabelTag(ctx, `${wCm}×${hCm} cm`, obj.cx, obj.cy, strokeColor, mode);
        }
      }
    }

    ctx.restore();
  }

  function renderSelectionHandles(ctx, obj, zoom) {
    if (!obj || obj.type !== 'geometry') return;
    const handles = getEditHandles(obj, zoom);
    const inv = 1 / Math.max(0.25, zoom);
    const r = 6.5 * inv;

    ctx.save();
    for (const h of handles) {
      ctx.beginPath();
      ctx.arc(h.x, h.y, r, 0, TAU);
      ctx.fillStyle = h.color || '#38bdf8';
      ctx.fill();
      ctx.lineWidth = 1.8 * inv;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
    }
    ctx.restore();
  }

  SmartBoard.Geometry = {
    TOOL_CATALOG,
    getCategory,
    computeAngleMetrics,
    getClosedPolygonVertices,
    getDerivedLineSegments,
    computeBBox,
    hitTest,
    translateGeometry,
    getEditHandles,
    hitTestHandle,
    applyHandleDrag,
    startGeometry,
    updateGeometry,
    finishGeometry,
    cancelGeometry,
    createByDimensions,
    getActiveGeometry: () => activeGeometry,
    renderGeometry,
    renderSelectionHandles
  };
})(window);
