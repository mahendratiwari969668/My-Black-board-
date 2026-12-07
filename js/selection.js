/* ==========================================================================
   SmartBoard – Advanced Selection System (Rectangle, Freeform Lasso, Groups)
   ========================================================================== */

(function (global) {
  'use strict';

  const SmartBoard = (global.SmartBoard = global.SmartBoard || {});

  function isSelectable(obj) {
    if (!obj) return false;
    if (obj.type === 'stroke' && obj.tool === 'eraser') return false;
    if (obj.locked === true) return false;
    return true;
  }

  function bboxesOverlap(a, b, pad = 0) {
    if (!a || !b) return true;
    return !(
      a.maxX + pad < b.minX ||
      a.minX - pad > b.maxX ||
      a.maxY + pad < b.minY ||
      a.minY - pad > b.maxY
    );
  }

  function pointInRect(px, py, r, pad = 0) {
    return px >= r.minX - pad && px <= r.maxX + pad && py >= r.minY - pad && py <= r.maxY + pad;
  }

  function pointToSegDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-9) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function orientation(ax, ay, bx, by, cx, cy) {
    const v = (by - ay) * (cx - bx) - (bx - ax) * (cy - by);
    if (Math.abs(v) < 1e-9) return 0;
    return v > 0 ? 1 : 2;
  }

  function onSegment(ax, ay, bx, by, px, py) {
    return (
      px >= Math.min(ax, bx) - 1e-6 &&
      px <= Math.max(ax, bx) + 1e-6 &&
      py >= Math.min(ay, by) - 1e-6 &&
      py <= Math.max(ay, by) + 1e-6
    );
  }

  function segmentsIntersect(a1x, a1y, a2x, a2y, b1x, b1y, b2x, b2y) {
    const o1 = orientation(a1x, a1y, a2x, a2y, b1x, b1y);
    const o2 = orientation(a1x, a1y, a2x, a2y, b2x, b2y);
    const o3 = orientation(b1x, b1y, b2x, b2y, a1x, a1y);
    const o4 = orientation(b1x, b1y, b2x, b2y, a2x, a2y);
    if (o1 !== o2 && o3 !== o4) return true;
    if (o1 === 0 && onSegment(a1x, a1y, a2x, a2y, b1x, b1y)) return true;
    if (o2 === 0 && onSegment(a1x, a1y, a2x, a2y, b2x, b2y)) return true;
    if (o3 === 0 && onSegment(b1x, b1y, b2x, b2y, a1x, a1y)) return true;
    if (o4 === 0 && onSegment(b1x, b1y, b2x, b2y, a2x, a2y)) return true;
    return false;
  }

  function segmentIntersectsRect(x1, y1, x2, y2, r, pad = 0) {
    if (pointInRect(x1, y1, r, pad) || pointInRect(x2, y2, r, pad)) return true;
    const minX = r.minX - pad;
    const maxX = r.maxX + pad;
    const minY = r.minY - pad;
    const maxY = r.maxY + pad;
    return (
      segmentsIntersect(x1, y1, x2, y2, minX, minY, maxX, minY) ||
      segmentsIntersect(x1, y1, x2, y2, maxX, minY, maxX, maxY) ||
      segmentsIntersect(x1, y1, x2, y2, maxX, maxY, minX, maxY) ||
      segmentsIntersect(x1, y1, x2, y2, minX, maxY, minX, minY)
    );
  }

  function pointInPolygon(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x;
      const yi = poly[i].y;
      const xj = poly[j].x;
      const yj = poly[j].y;
      const hit = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi);
      if (hit) inside = !inside;
    }
    return inside;
  }

  function pointNearPolygonEdge(px, py, poly, tol) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      if (pointToSegDist(px, py, a.x, a.y, b.x, b.y) <= tol) return true;
    }
    return false;
  }

  function segmentIntersectsPolygon(x1, y1, x2, y2, poly, tol = 2) {
    if (
      pointInPolygon(x1, y1, poly) ||
      pointInPolygon(x2, y2, poly) ||
      pointInPolygon((x1 + x2) * 0.5, (y1 + y2) * 0.5, poly)
    ) {
      return true;
    }
    if (tol > 0) {
      if (pointNearPolygonEdge(x1, y1, poly, tol) || pointNearPolygonEdge(x2, y2, poly, tol)) {
        return true;
      }
      for (const vp of poly) {
        if (pointToSegDist(vp.x, vp.y, x1, y1, x2, y2) <= tol) return true;
      }
    }
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      if (segmentsIntersect(x1, y1, x2, y2, a.x, a.y, b.x, b.y)) return true;
    }
    return false;
  }

  function sampleCirclePts(cx, cy, r, count = 32, rot = 0, ry = null) {
    const rY = ry === null ? r : ry;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const pts = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const lx = Math.cos(a) * r;
      const ly = Math.sin(a) * rY;
      pts.push({ x: cx + lx * c - ly * s, y: cy + lx * s + ly * c });
    }
    return pts;
  }

  function sampleArcPts(cx, cy, r, startA, endA, anticlockwise = false, steps = 28) {
    let sweep = endA - startA;
    if (anticlockwise) {
      if (sweep > 0) sweep -= Math.PI * 2;
      if (Math.abs(sweep) < 1e-5) sweep = -Math.PI * 2;
    } else {
      if (sweep < 0) sweep += Math.PI * 2;
      if (Math.abs(sweep) < 1e-5) sweep = Math.PI * 2;
    }
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const a = startA + (sweep * i) / steps;
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    return pts;
  }

  function extractPrimitives(obj, page) {
    const polylines = [];
    const points = [];
    const circles = [];
    const filledRects = [];
    if (!obj) return { polylines, points, circles, filledRects };

    if (obj.type === 'stroke') {
      const hw = obj.tool === 'highlighter'
        ? Math.max(6, (obj.size || 4) * 1.1)
        : Math.max(2, (obj.size || 4) * 0.6);
      const pts = obj.points || [];
      if (pts.length === 1) {
        points.push({ x: pts[0].x, y: pts[0].y, r: hw });
      } else if (pts.length > 1) {
        polylines.push({ pts, closed: false, filled: false, halfWidth: hw });
      }
      return { polylines, points, circles, filledRects };
    }

    if (obj.type === 'text') {
      if (obj.bbox) {
        if (obj.rotation && obj.textWidth && obj.textHeight) {
          const cx = obj.x + obj.textWidth * 0.5;
          const cy = obj.y + obj.textHeight * 0.5;
          const x1 = obj.x, y1 = obj.y, x2 = obj.x + obj.textWidth, y2 = obj.y + obj.textHeight;
          polylines.push({
            pts: [
              rotatePoint(x1, y1, cx, cy, obj.rotation),
              rotatePoint(x2, y1, cx, cy, obj.rotation),
              rotatePoint(x2, y2, cx, cy, obj.rotation),
              rotatePoint(x1, y2, cx, cy, obj.rotation)
            ],
            closed: true,
            filled: true,
            halfWidth: 2
          });
        } else {
          filledRects.push(obj.bbox);
        }
      }
      return { polylines, points, circles, filledRects };
    }

    if (obj.type === 'shape') {
      const filled = Boolean(obj.fillMode && obj.fillMode !== 'none');
      const hw = Math.max(2, (obj.size || 4) * 0.55);
      const k = obj.shape;
      const rot = obj.rotation || 0;
      const rotList = (arr, rcx, rcy) => (rot ? arr.map((p) => rotatePoint(p.x, p.y, rcx, rcy, rot)) : arr);
      if (k === 'line' || k === 'arrow') {
        polylines.push({
          pts: [{ x: obj.x1, y: obj.y1 }, { x: obj.x2, y: obj.y2 }],
          closed: false,
          filled: false,
          halfWidth: hw
        });
      } else if (k === 'freehand-shape' || k === 'polygon') {
        if ((obj.points || []).length > 0) {
          polylines.push({ pts: obj.points, closed: true, filled, halfWidth: hw });
        }
      } else if (k === 'triangle') {
        const mx = (obj.x1 + obj.x2) * 0.5;
        const rcx = (obj.x1 + obj.x2) * 0.5;
        const rcy = (obj.y1 + obj.y2) * 0.5;
        polylines.push({
          pts: rotList([{ x: mx, y: obj.y1 }, { x: obj.x2, y: obj.y2 }, { x: obj.x1, y: obj.y2 }], rcx, rcy),
          closed: true,
          filled,
          halfWidth: hw
        });
      } else if (k === 'rect' || k === 'filled-rect') {
        const minX = Math.min(obj.x1, obj.x2);
        const maxX = Math.max(obj.x1, obj.x2);
        const minY = Math.min(obj.y1, obj.y2);
        const maxY = Math.max(obj.y1, obj.y2);
        const rcx = (minX + maxX) * 0.5;
        const rcy = (minY + maxY) * 0.5;
        polylines.push({
          pts: rotList([{ x: minX, y: minY }, { x: maxX, y: minY }, { x: maxX, y: maxY }, { x: minX, y: maxY }], rcx, rcy),
          closed: true,
          filled: filled || k === 'filled-rect',
          halfWidth: hw
        });
      } else if (k === 'circle') {
        const cx = (obj.x1 + obj.x2) * 0.5;
        const cy = (obj.y1 + obj.y2) * 0.5;
        const r = Math.hypot(obj.x2 - obj.x1, obj.y2 - obj.y1) * 0.5;
        circles.push({ cx, cy, r, filled, halfWidth: hw });
      } else if (k === 'ellipse') {
        const cx = (obj.x1 + obj.x2) * 0.5;
        const cy = (obj.y1 + obj.y2) * 0.5;
        const rx = Math.abs(obj.x2 - obj.x1) * 0.5;
        const ry = Math.abs(obj.y2 - obj.y1) * 0.5;
        polylines.push({ pts: sampleCirclePts(cx, cy, rx, 32, rot, ry), closed: true, filled, halfWidth: hw });
      } else if (k === 'arc') {
        const pts = sampleArcPts(obj.cx, obj.cy, obj.r, obj.startAngle || 0, obj.endAngle || Math.PI, Boolean(obj.anticlockwise));
        polylines.push({ pts, closed: false, filled: false, halfWidth: hw });
      }
      return { polylines, points, circles, filledRects };
    }

    if (obj.type === 'geometry' && SmartBoard.Geometry) {
      const cat = SmartBoard.Geometry.getCategory(obj.kind);
      const filled = Boolean(obj.fillMode && obj.fillMode !== 'none');
      const hw = Math.max(2, (obj.size || 4) * 0.55);
      if (obj.kind === 'point' && obj.p) {
        points.push({ x: obj.p.x, y: obj.p.y, r: Math.max(8, hw + 4) });
      } else if (cat === 'lines') {
        const segs = SmartBoard.Geometry.getDerivedLineSegments(obj);
        for (const s of segs) {
          polylines.push({ pts: [s.p1, s.p2], closed: false, filled: false, halfWidth: hw });
        }
        if ((obj.kind === 'tangent-line' || obj.kind === 'secant-line') && obj.showCircle !== false) {
          circles.push({ cx: obj.cx, cy: obj.cy, r: obj.r || 60, filled: false, halfWidth: hw });
        }
      } else if (cat === 'angles' && obj.v && obj.a && obj.b) {
        polylines.push({ pts: [obj.a, obj.v, obj.b], closed: false, filled: false, halfWidth: hw });
      } else if (cat === 'circular') {
        if (obj.kind === 'circ-ellipse') {
          polylines.push({
            pts: sampleCirclePts(obj.cx, obj.cy, obj.rx || 60, 32, obj.rotation || 0, obj.ry || 40),
            closed: true,
            filled,
            halfWidth: hw
          });
        } else if (obj.kind === 'circ-semicircle') {
          const rot = obj.rotation || 0;
          const r = obj.r || 60;
          const arcPts = sampleArcPts(0, 0, r, Math.PI, 0, false, 20);
          const c = Math.cos(rot);
          const s = Math.sin(rot);
          const worldPts = arcPts.map((p) => ({
            x: obj.cx + p.x * c - p.y * s,
            y: obj.cy + p.x * s + p.y * c
          }));
          polylines.push({ pts: worldPts, closed: true, filled, halfWidth: hw });
        } else {
          circles.push({ cx: obj.cx, cy: obj.cy, r: obj.r || 60, filled, halfWidth: hw });
        }
      } else {
        const pts = SmartBoard.Geometry.getClosedPolygonVertices(obj);
        if (pts.length > 0) {
          polylines.push({ pts, closed: true, filled, halfWidth: hw });
        }
      }
      return { polylines, points, circles, filledRects };
    }

    if (obj.type === 'geometry3d' && SmartBoard.Geometry3D) {
      const filled = Boolean(obj.fillMode && obj.fillMode !== 'none');
      const hw = Math.max(2, (obj.size || 3) * 0.6);
      if (obj.kind === 'sphere') {
        circles.push({ cx: obj.cx, cy: obj.cy, r: obj.radius || 70, filled, halfWidth: hw });
      } else {
        const ext = SmartBoard.Geometry3D.getProjectedExtents(obj);
        const c = Math.cos(obj.rotation || 0);
        const s = Math.sin(obj.rotation || 0);
        const rot = (lx, ly) => ({ x: obj.cx + lx * c - ly * s, y: obj.cy + lx * s + ly * c });
        polylines.push({
          pts: [rot(-ext.hw, -ext.hh), rot(ext.hw, -ext.hh), rot(ext.hw, ext.hh), rot(-ext.hw, ext.hh)],
          closed: true,
          filled,
          halfWidth: hw
        });
      }
      return { polylines, points, circles, filledRects };
    }

    if (obj.type === 'media') {
      if (obj.visible === false) return { polylines, points, circles, filledRects };
      const hw = (obj.width || 100) * 0.5;
      const hh = (obj.height || 100) * 0.5;
      const c = Math.cos(obj.rotation || 0);
      const s = Math.sin(obj.rotation || 0);
      const rot = (lx, ly) => ({ x: obj.cx + lx * c - ly * s, y: obj.cy + lx * s + ly * c });
      polylines.push({
        pts: [rot(-hw, -hh), rot(hw, -hh), rot(hw, hh), rot(-hw, hh)],
        closed: true,
        filled: true,
        halfWidth: 2
      });
      return { polylines, points, circles, filledRects };
    }

    if (obj.type === 'graph' && SmartBoard.Graphing) {
      if (obj.visible === false) return { polylines, points, circles, filledRects };
      const pCtx = SmartBoard.Graphing.getPlaneContext(obj, page);
      const hw = Math.max(3, (obj.size || 3.5) * 0.7);
      if (obj.kind === 'plane') {
        const hwB = (obj.width || 640) * 0.5;
        const hhB = (obj.height || 440) * 0.5;
        const pts = [
          { x: obj.cx - hwB, y: obj.cy - hhB },
          { x: obj.cx + hwB, y: obj.cy - hhB },
          { x: obj.cx + hwB, y: obj.cy + hhB },
          { x: obj.cx - hwB, y: obj.cy + hhB }
        ];
        // Test only perimeter + center axes so selecting inside empty quadrants doesn't grab plane unintentionally
        polylines.push({ pts, closed: true, filled: false, halfWidth: 5 });
        polylines.push({ pts: [{ x: obj.cx - hwB, y: obj.cy }, { x: obj.cx + hwB, y: obj.cy }], closed: false, filled: false, halfWidth: 5 });
        polylines.push({ pts: [{ x: obj.cx, y: obj.cy - hhB }, { x: obj.cx, y: obj.cy + hhB }], closed: false, filled: false, halfWidth: 5 });
      } else if (obj.kind === 'plot-point') {
        const w = SmartBoard.Graphing.mathToWorld(obj.mx, obj.my, pCtx);
        points.push({ x: w.x, y: w.y, r: Math.max(8, (obj.size || 5) * 1.4) });
      } else if (obj.kind === 'line-graph') {
        const p = obj.parsed || SmartBoard.Graphing.parseLinearEquation(obj.equation);
        if (p.ok) {
          const dom = SmartBoard.Graphing.getPlaneDomainBounds(pCtx);
          const clipped = SmartBoard.Graphing.clipLineToBox(p.A, p.B, p.C, dom);
          if (clipped) {
            const w1 = SmartBoard.Graphing.mathToWorld(clipped[0].mx, clipped[0].my, pCtx);
            const w2 = SmartBoard.Graphing.mathToWorld(clipped[1].mx, clipped[1].my, pCtx);
            polylines.push({ pts: [w1, w2], closed: false, filled: false, halfWidth: hw });
          }
        }
      } else if (obj.kind === 'function-graph') {
        const branches = SmartBoard.Graphing.sampleFunctionSegments(obj, pCtx);
        for (const br of branches) {
          if (br.length > 0) polylines.push({ pts: br, closed: false, filled: false, halfWidth: hw });
        }
      }
      return { polylines, points, circles, filledRects };
    }

    if (obj.bbox) filledRects.push(obj.bbox);
    return { polylines, points, circles, filledRects };
  }

  function intersectsRect(obj, rect, page) {
    if (!isSelectable(obj)) return false;
    if (obj.bbox && !bboxesOverlap(obj.bbox, rect, 2)) return false;

    const prim = extractPrimitives(obj, page);

    for (const rBox of prim.filledRects) {
      if (bboxesOverlap(rBox, rect, 0)) return true;
    }

    for (const pt of prim.points) {
      if (pointInRect(pt.x, pt.y, rect, pt.r)) return true;
    }

    for (const c of prim.circles) {
      if (c.filled) {
        const closestX = Math.max(rect.minX, Math.min(c.cx, rect.maxX));
        const closestY = Math.max(rect.minY, Math.min(c.cy, rect.maxY));
        if (Math.hypot(c.cx - closestX, c.cy - closestY) <= c.r + c.halfWidth) return true;
      } else {
        const ringPts = sampleCirclePts(c.cx, c.cy, c.r, 32);
        for (let i = 0; i < ringPts.length; i++) {
          const a = ringPts[i];
          const b = ringPts[(i + 1) % ringPts.length];
          if (segmentIntersectsRect(a.x, a.y, b.x, b.y, rect, c.halfWidth)) return true;
        }
      }
    }

    for (const pl of prim.polylines) {
      const pts = pl.pts;
      if (!pts || pts.length === 0) continue;
      if (pts.length === 1) {
        if (pointInRect(pts[0].x, pts[0].y, rect, pl.halfWidth)) return true;
        continue;
      }
      const n = pl.closed ? pts.length : pts.length - 1;
      for (let i = 0; i < n; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        if (segmentIntersectsRect(a.x, a.y, b.x, b.y, rect, pl.halfWidth)) return true;
      }
      // Check if selection rectangle sits strictly inside a filled polygon
      if (pl.filled && pointInPolygon((rect.minX + rect.maxX) * 0.5, (rect.minY + rect.maxY) * 0.5, pts)) {
        return true;
      }
    }

    return false;
  }

  function intersectsLasso(obj, lassoPts, page) {
    if (!isSelectable(obj) || !lassoPts || lassoPts.length < 3) return false;
    let lMinX = Infinity, lMinY = Infinity, lMaxX = -Infinity, lMaxY = -Infinity;
    for (const p of lassoPts) {
      if (p.x < lMinX) lMinX = p.x;
      if (p.y < lMinY) lMinY = p.y;
      if (p.x > lMaxX) lMaxX = p.x;
      if (p.y > lMaxY) lMaxY = p.y;
    }
    const lassoBBox = { minX: lMinX, minY: lMinY, maxX: lMaxX, maxY: lMaxY };
    if (obj.bbox && !bboxesOverlap(obj.bbox, lassoBBox, 4)) return false;

    const prim = extractPrimitives(obj, page);

    for (const rBox of prim.filledRects) {
      const rPoly = [
        { x: rBox.minX, y: rBox.minY },
        { x: rBox.maxX, y: rBox.minY },
        { x: rBox.maxX, y: rBox.maxY },
        { x: rBox.minX, y: rBox.maxY }
      ];
      for (const lp of lassoPts) {
        if (pointInRect(lp.x, lp.y, rBox, 0)) return true;
      }
      for (let i = 0; i < 4; i++) {
        const a = rPoly[i];
        const b = rPoly[(i + 1) % 4];
        if (segmentIntersectsPolygon(a.x, a.y, b.x, b.y, lassoPts, 1)) return true;
      }
    }

    for (const pt of prim.points) {
      if (pointInPolygon(pt.x, pt.y, lassoPts) || pointNearPolygonEdge(pt.x, pt.y, lassoPts, pt.r)) {
        return true;
      }
    }

    for (const c of prim.circles) {
      const ringPts = sampleCirclePts(c.cx, c.cy, c.r, 32);
      for (let i = 0; i < ringPts.length; i++) {
        const a = ringPts[i];
        const b = ringPts[(i + 1) % ringPts.length];
        if (segmentIntersectsPolygon(a.x, a.y, b.x, b.y, lassoPts, c.halfWidth)) return true;
      }
      if (c.filled) {
        for (const lp of lassoPts) {
          if (Math.hypot(lp.x - c.cx, lp.y - c.cy) <= c.r + c.halfWidth) return true;
        }
      }
    }

    for (const pl of prim.polylines) {
      const pts = pl.pts;
      if (!pts || pts.length === 0) continue;
      if (pts.length === 1) {
        if (pointInPolygon(pts[0].x, pts[0].y, lassoPts) || pointNearPolygonEdge(pts[0].x, pts[0].y, lassoPts, pl.halfWidth)) {
          return true;
        }
        continue;
      }
      const n = pl.closed ? pts.length : pts.length - 1;
      for (let i = 0; i < n; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        if (segmentIntersectsPolygon(a.x, a.y, b.x, b.y, lassoPts, pl.halfWidth)) return true;
      }
      if (pl.filled) {
        for (const lp of lassoPts) {
          if (pointInPolygon(lp.x, lp.y, pts)) return true;
        }
      }
    }

    return false;
  }

  function expandGroupIds(page, initialIds) {
    if (!page || !Array.isArray(page.objects)) return [];
    const out = new Set();
    const groupIds = new Set();
    for (const id of initialIds || []) {
      const obj = page.objects.find((o) => o.id === id);
      if (!isSelectable(obj)) continue;
      out.add(obj.id);
      if (obj.groupId) groupIds.add(obj.groupId);
    }
    if (groupIds.size > 0) {
      for (const obj of page.objects) {
        if (isSelectable(obj) && obj.groupId && groupIds.has(obj.groupId)) {
          out.add(obj.id);
        }
      }
    }
    return Array.from(out);
  }

  function findObjectsInRect(page, rect) {
    if (!page || !Array.isArray(page.objects)) return [];
    const hits = [];
    for (const obj of page.objects) {
      if (intersectsRect(obj, rect, page)) hits.push(obj.id);
    }
    return expandGroupIds(page, hits);
  }

  function findObjectsInLasso(page, lassoPts) {
    if (!page || !Array.isArray(page.objects)) return [];
    const hits = [];
    for (const obj of page.objects) {
      if (intersectsLasso(obj, lassoPts, page)) hits.push(obj.id);
    }
    return expandGroupIds(page, hits);
  }

  function selectAllIds(page) {
    if (!page || !Array.isArray(page.objects)) return [];
    const set = new Set();
    for (const obj of page.objects) {
      if (isSelectable(obj)) set.add(obj.id);
    }
    return Array.from(set);
  }

  function computeCombinedBBox(objs) {
    if (!objs || objs.length === 0) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let valid = false;
    for (const obj of objs) {
      const b = obj?.bbox;
      if (!b) continue;
      valid = true;
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    }
    return valid ? { minX, minY, maxX, maxY } : null;
  }

  function cloneObjects(objs, dx, dy, translateFn) {
    const groupMap = new Map();
    return (objs || []).map((orig) => {
      const copy = JSON.parse(JSON.stringify(orig));
      const prefix = copy.type === 'stroke'
        ? 'stroke'
        : copy.type === 'shape'
          ? 'shape'
          : copy.type === 'geometry'
            ? 'geom'
            : copy.type === 'geometry3d'
              ? 'solid3d'
              : copy.type === 'media'
                ? 'media'
                : copy.type === 'graph'
                  ? 'graph'
                  : 'text';
      copy.id = SmartBoard.Storage.createId(prefix);
      if (copy.groupId) {
        if (!groupMap.has(copy.groupId)) {
          groupMap.set(copy.groupId, SmartBoard.Storage.createId('grp'));
        }
        copy.groupId = groupMap.get(copy.groupId);
      }
      return translateFn ? translateFn(copy, dx, dy) : copy;
    });
  }

  function getMultiResizeHandleAt(bbox, wx, wy, zoom = 1) {
    if (!bbox) return null;
    const pad = 6 / zoom;
    const x1 = bbox.minX - pad;
    const y1 = bbox.minY - pad;
    const x2 = bbox.maxX + pad;
    const y2 = bbox.maxY + pad;
    const tol = 14 / Math.max(0.25, zoom);
    const corners = [
      { id: 'nw', x: x1, y: y1 },
      { id: 'ne', x: x2, y: y1 },
      { id: 'se', x: x2, y: y2 },
      { id: 'sw', x: x1, y: y2 }
    ];
    for (const c of corners) {
      if (Math.hypot(wx - c.x, wy - c.y) <= tol) return c;
    }
    return null;
  }

  function scaleObjectInGroup(origObj, origBox, newBox, page) {
    const ow = Math.max(10, origBox.maxX - origBox.minX);
    const oh = Math.max(10, origBox.maxY - origBox.minY);
    const sx = Math.max(0.15, (newBox.maxX - newBox.minX) / ow);
    const sy = Math.max(0.15, (newBox.maxY - newBox.minY) / oh);
    const mapX = (x) => newBox.minX + (x - origBox.minX) * sx;
    const mapY = (y) => newBox.minY + (y - origBox.minY) * sy;
    const avgScale = (sx + sy) * 0.5;

    if (origObj.type === 'stroke') {
      const scaled = {
        ...origObj,
        points: origObj.points.map((p) => ({ x: mapX(p.x), y: mapY(p.y), p: p.p }))
      };
      scaled.bbox = SmartBoard.DrawingTools.computeBBox(scaled);
      return scaled;
    }
    if (origObj.type === 'shape') {
      const scaled = {
        ...origObj,
        x1: origObj.x1 !== undefined ? mapX(origObj.x1) : undefined,
        y1: origObj.y1 !== undefined ? mapY(origObj.y1) : undefined,
        x2: origObj.x2 !== undefined ? mapX(origObj.x2) : undefined,
        y2: origObj.y2 !== undefined ? mapY(origObj.y2) : undefined,
        cx: origObj.cx !== undefined ? mapX(origObj.cx) : undefined,
        cy: origObj.cy !== undefined ? mapY(origObj.cy) : undefined,
        r: origObj.r !== undefined ? origObj.r * avgScale : undefined,
        points: origObj.points ? origObj.points.map((p) => ({ x: mapX(p.x), y: mapY(p.y) })) : null
      };
      scaled.bbox = SmartBoard.Shapes.computeBBox(scaled);
      return scaled;
    }
    if (origObj.type === 'text') {
      const next = SmartBoard.TextTools.resizeTextObject(origObj, (origObj.fontSize || 26) * avgScale);
      const dx = mapX(origObj.x) - origObj.x;
      const dy = mapY(origObj.y) - origObj.y;
      next.x += dx;
      next.y += dy;
      if (next.bbox) {
        next.bbox = {
          minX: next.bbox.minX + dx,
          minY: next.bbox.minY + dy,
          maxX: next.bbox.maxX + dx,
          maxY: next.bbox.maxY + dy
        };
      }
      return next;
    }
    if (origObj.type === 'geometry' && SmartBoard.Geometry) {
      const next = { ...origObj };
      if (origObj.p) next.p = { x: mapX(origObj.p.x), y: mapY(origObj.p.y) };
      if (origObj.p1) next.p1 = { x: mapX(origObj.p1.x), y: mapY(origObj.p1.y) };
      if (origObj.p2) next.p2 = { x: mapX(origObj.p2.x), y: mapY(origObj.p2.y) };
      if (origObj.v) next.v = { x: mapX(origObj.v.x), y: mapY(origObj.v.y) };
      if (origObj.a) next.a = { x: mapX(origObj.a.x), y: mapY(origObj.a.y) };
      if (origObj.b) next.b = { x: mapX(origObj.b.x), y: mapY(origObj.b.y) };
      if (origObj.cx !== undefined) next.cx = mapX(origObj.cx);
      if (origObj.cy !== undefined) next.cy = mapY(origObj.cy);
      if (origObj.w !== undefined) next.w = origObj.w * sx;
      if (origObj.h !== undefined) next.h = origObj.h * sy;
      if (origObj.r !== undefined) next.r = origObj.r * avgScale;
      if (origObj.rx !== undefined) next.rx = origObj.rx * sx;
      if (origObj.ry !== undefined) next.ry = origObj.ry * sy;
      if (origObj.vertices) next.vertices = origObj.vertices.map((p) => ({ x: mapX(p.x), y: mapY(p.y) }));
      next.bbox = SmartBoard.Geometry.computeBBox(next);
      return next;
    }
    if (origObj.type === 'geometry3d' && SmartBoard.Geometry3D) {
      const next = { ...origObj, cx: mapX(origObj.cx), cy: mapY(origObj.cy) };
      if (next.edge !== undefined) next.edge = Math.round(next.edge * avgScale);
      if (next.length !== undefined) next.length = Math.round(next.length * sx);
      if (next.height !== undefined) next.height = Math.round(next.height * sy);
      if (next.depth !== undefined) next.depth = Math.round(next.depth * avgScale);
      if (next.radius !== undefined) next.radius = Math.round(next.radius * avgScale);
      if (next.baseWidth !== undefined) next.baseWidth = Math.round(next.baseWidth * sx);
      if (next.baseHeight !== undefined) next.baseHeight = Math.round(next.baseHeight * sy);
      if (next.prismLength !== undefined) next.prismLength = Math.round(next.prismLength * avgScale);
      if (next.baseSize !== undefined) next.baseSize = Math.round(next.baseSize * avgScale);
      next.bbox = SmartBoard.Geometry3D.computeBBox(next);
      return next;
    }
    if (origObj.type === 'media' && SmartBoard.Media) {
      const next = {
        ...origObj,
        cx: mapX(origObj.cx),
        cy: mapY(origObj.cy),
        width: Math.max(36, Math.round((origObj.width || 100) * avgScale)),
        height: Math.max(24, Math.round((origObj.height || 100) * avgScale))
      };
      next.bbox = SmartBoard.Media.computeBBox(next);
      return next;
    }
    if (origObj.type === 'graph' && SmartBoard.Graphing && origObj.kind === 'plane') {
      const next = {
        ...origObj,
        cx: mapX(origObj.cx),
        cy: mapY(origObj.cy),
        width: Math.max(180, origObj.width * sx),
        height: Math.max(140, origObj.height * sy)
      };
      next.bbox = SmartBoard.Graphing.computeBBox(next, page);
      return next;
    }
    return origObj;
  }

  function rotatePoint(px, py, cx, cy, angle) {
    if (!angle) return { x: px, y: py };
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const dx = px - cx;
    const dy = py - cy;
    return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c };
  }

  function getRotateHandlePos(bbox, zoom = 1) {
    if (!bbox) return null;
    const inv = 1 / Math.max(0.25, zoom);
    const pad = 6 * inv;
    const hx = (bbox.minX + bbox.maxX) * 0.5;
    const stemY = bbox.minY - pad;
    const hy = stemY - 26 * inv;
    return {
      x: hx,
      y: hy,
      stemY,
      cx: hx,
      cy: (bbox.minY + bbox.maxY) * 0.5
    };
  }

  function hitTestRotateHandle(bbox, wx, wy, zoom = 1) {
    const h = getRotateHandlePos(bbox, zoom);
    if (!h) return false;
    const tol = 20 / Math.max(0.25, zoom);
    return Math.hypot(wx - h.x, wy - h.y) <= tol;
  }

  function renderRotateHandle(ctx, bbox, zoom = 1) {
    const h = getRotateHandlePos(bbox, zoom);
    if (!h) return;
    const inv = 1 / Math.max(0.25, zoom);
    const r = 8.5 * inv;

    ctx.save();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.6 * inv;
    ctx.beginPath();
    ctx.moveTo(h.x, h.stemY);
    ctx.lineTo(h.x, h.y);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();
    ctx.lineWidth = 1.8 * inv;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    // Subtle circular rotation arrow inside knob
    ctx.beginPath();
    ctx.arc(h.x, h.y, r * 0.52, -Math.PI * 0.8, Math.PI * 0.55);
    ctx.lineWidth = 1.5 * inv;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();
    ctx.restore();
  }

  let textMeasureCtx = null;
  function getTextMeasureCtx() {
    if (!textMeasureCtx && typeof document !== 'undefined') {
      textMeasureCtx = document.createElement('canvas').getContext('2d');
    }
    return textMeasureCtx;
  }

  function rotateObject(origObj, pivotX, pivotY, deltaAngle, page) {
    if (!origObj || !deltaAngle) return origObj;
    const rotPt = (p) => rotatePoint(p.x, p.y, pivotX, pivotY, deltaAngle);

    if (origObj.type === 'stroke') {
      const next = {
        ...origObj,
        points: (origObj.points || []).map((p) => {
          const rp = rotPt(p);
          return { x: rp.x, y: rp.y, p: p.p };
        })
      };
      next.bbox = SmartBoard.DrawingTools.computeBBox(next);
      return next;
    }

    if (origObj.type === 'shape') {
      const k = origObj.shape;
      if ((k === 'freehand-shape' || k === 'polygon') && Array.isArray(origObj.points)) {
        const next = { ...origObj, points: origObj.points.map(rotPt) };
        next.bbox = SmartBoard.Shapes.computeBBox(next);
        return next;
      }
      if (k === 'line' || k === 'arrow') {
        const p1 = rotPt({ x: origObj.x1, y: origObj.y1 });
        const p2 = rotPt({ x: origObj.x2, y: origObj.y2 });
        const next = { ...origObj, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
        next.bbox = SmartBoard.Shapes.computeBBox(next);
        return next;
      }
      if (k === 'arc') {
        const nc = rotPt({ x: origObj.cx, y: origObj.cy });
        const next = {
          ...origObj,
          cx: nc.x,
          cy: nc.y,
          startAngle: (origObj.startAngle || 0) + deltaAngle,
          endAngle: (origObj.endAngle || 0) + deltaAngle
        };
        next.bbox = SmartBoard.Shapes.computeBBox(next);
        return next;
      }
      const ocx = (origObj.x1 + origObj.x2) * 0.5;
      const ocy = (origObj.y1 + origObj.y2) * 0.5;
      const nc = rotPt({ x: ocx, y: ocy });
      const dx = nc.x - ocx;
      const dy = nc.y - ocy;
      const next = {
        ...origObj,
        x1: origObj.x1 + dx,
        y1: origObj.y1 + dy,
        x2: origObj.x2 + dx,
        y2: origObj.y2 + dy,
        rotation: (origObj.rotation || 0) + deltaAngle
      };
      next.bbox = SmartBoard.Shapes.computeBBox(next);
      return next;
    }

    if (origObj.type === 'text' && SmartBoard.TextTools) {
      const mCtx = getTextMeasureCtx();
      const size = mCtx && SmartBoard.TextTools.measureTextBlock
        ? SmartBoard.TextTools.measureTextBlock(mCtx, origObj)
        : { width: origObj.textWidth || (origObj.bbox ? origObj.bbox.maxX - origObj.bbox.minX : 60), height: origObj.textHeight || (origObj.bbox ? origObj.bbox.maxY - origObj.bbox.minY : 32) };
      const ocx = origObj.x + size.width * 0.5;
      const ocy = origObj.y + size.height * 0.5;
      const nc = rotPt({ x: ocx, y: ocy });
      const next = {
        ...origObj,
        x: origObj.x + (nc.x - ocx),
        y: origObj.y + (nc.y - ocy),
        textWidth: size.width,
        textHeight: size.height,
        rotation: (origObj.rotation || 0) + deltaAngle
      };
      if (mCtx) next.bbox = SmartBoard.TextTools.computeBBox(mCtx, next);
      return next;
    }

    if (origObj.type === 'geometry' && SmartBoard.Geometry) {
      const next = { ...origObj };
      if (origObj.p) next.p = rotPt(origObj.p);
      if (origObj.p1) next.p1 = rotPt(origObj.p1);
      if (origObj.p2) next.p2 = rotPt(origObj.p2);
      if (origObj.v) next.v = rotPt(origObj.v);
      if (origObj.a) next.a = rotPt(origObj.a);
      if (origObj.b) next.b = rotPt(origObj.b);
      if (origObj.cx !== undefined && origObj.cy !== undefined) {
        const nc = rotPt({ x: origObj.cx, y: origObj.cy });
        next.cx = nc.x;
        next.cy = nc.y;
      }
      if (Array.isArray(origObj.pts)) next.pts = origObj.pts.map(rotPt);
      if (origObj.rotation !== undefined || origObj.cx !== undefined) {
        next.rotation = (origObj.rotation || 0) + deltaAngle;
      }
      next.bbox = SmartBoard.Geometry.computeBBox(next);
      return next;
    }

    if (origObj.type === 'geometry3d' && SmartBoard.Geometry3D) {
      const nc = rotPt({ x: origObj.cx, y: origObj.cy });
      const next = { ...origObj, cx: nc.x, cy: nc.y, rotation: (origObj.rotation || 0) + deltaAngle };
      next.bbox = SmartBoard.Geometry3D.computeBBox(next);
      return next;
    }

    if (origObj.type === 'media' && SmartBoard.Media) {
      const nc = rotPt({ x: origObj.cx, y: origObj.cy });
      const next = { ...origObj, cx: nc.x, cy: nc.y, rotation: (origObj.rotation || 0) + deltaAngle };
      next.bbox = SmartBoard.Media.computeBBox(next);
      return next;
    }

    return origObj;
  }

  function renderMultiSelection(ctx, selectedObjs, zoom = 1) {
    const combo = computeCombinedBBox(selectedObjs);
    if (!combo) return;

    ctx.save();
    // Subtle individual highlights
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1 / zoom;
    ctx.setLineDash([3 / zoom, 3 / zoom]);
    for (const o of selectedObjs) {
      if (!o.bbox) continue;
      const b = o.bbox;
      ctx.strokeRect(b.minX - 2 / zoom, b.minY - 2 / zoom, b.maxX - b.minX + 4 / zoom, b.maxY - b.minY + 4 / zoom);
    }

    // Unified selection boundary box
    const pad = 6 / zoom;
    const x = combo.minX - pad;
    const y = combo.minY - pad;
    const w = combo.maxX - combo.minX + pad * 2;
    const h = combo.maxY - combo.minY + pad * 2;
    const allGrouped = selectedObjs.every((o) => o.groupId && o.groupId === selectedObjs[0].groupId);

    ctx.strokeStyle = allGrouped ? '#a78bfa' : '#38bdf8';
    ctx.lineWidth = 1.8 / zoom;
    ctx.setLineDash([6 / zoom, 4 / zoom]);
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);

    // 4 Corner resize handles
    const hs = 7 / zoom;
    ctx.fillStyle = allGrouped ? '#a78bfa' : '#38bdf8';
    for (const [cx, cy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
      ctx.fillRect(cx - hs / 2, cy - hs / 2, hs, hs);
    }
    if (!selectedObjs.every((o) => o.type === 'graph' && o.kind === 'plane')) {
      renderRotateHandle(ctx, combo, zoom);
    }
    ctx.restore();
  }

  function renderMarquee(ctx, marquee, zoom = 1) {
    if (!marquee) return;
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.lineWidth = 1.7 / zoom;
    ctx.setLineDash([6 / zoom, 4 / zoom]);

    if (marquee.mode === 'rectangle') {
      const x = Math.min(marquee.startX, marquee.curX);
      const y = Math.min(marquee.startY, marquee.curY);
      const w = Math.abs(marquee.curX - marquee.startX);
      const h = Math.abs(marquee.curY - marquee.startY);
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      // Small corner handles preview on the marquee box
      ctx.setLineDash([]);
      const hs = 5 / zoom;
      ctx.fillStyle = '#38bdf8';
      for (const [cx, cy] of [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]) {
        ctx.fillRect(cx - hs / 2, cy - hs / 2, hs, hs);
      }
    } else if (marquee.mode === 'lasso' && marquee.points && marquee.points.length > 1) {
      const pts = marquee.points;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  SmartBoard.Selection = {
    isSelectable,
    extractPrimitives,
    intersectsRect,
    intersectsLasso,
    expandGroupIds,
    findObjectsInRect,
    findObjectsInLasso,
    selectAllIds,
    computeCombinedBBox,
    cloneObjects,
    getMultiResizeHandleAt,
    scaleObjectInGroup,
    rotatePoint,
    getRotateHandlePos,
    hitTestRotateHandle,
    renderRotateHandle,
    rotateObject,
    renderMultiSelection,
    renderMarquee
  };
})(window);
