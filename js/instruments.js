/* ==========================================================================
   SmartBoard – Geometry Instruments Engine (Phase 1)
   Ruler, Compass, Protractor, 45° Set Square, 30°-60° Set Square
   ========================================================================== */

(function (global) {
  'use strict';

  const SmartBoard = (global.SmartBoard = global.SmartBoard || {});

  const PX_PER_CM = 40;
  const SQRT3 = Math.sqrt(3);

  const INSTRUMENTS_META = {
    ruler: { id: 'ruler', name: 'Ruler', shortName: 'Ruler', primaryActionLabel: 'Draw Line' },
    compass: { id: 'compass', name: 'Compass', shortName: 'Compass', primaryActionLabel: 'Draw Circle' },
    protractor: { id: 'protractor', name: 'Protractor', shortName: 'Protractor', primaryActionLabel: 'Mark Angle' },
    'set-square-45': { id: 'set-square-45', name: '45° Set Square', shortName: '45° Set Sq', primaryActionLabel: 'Trace Triangle' },
    'set-square-30-60': { id: 'set-square-30-60', name: '30°-60° Set Square', shortName: '30°-60° Sq', primaryActionLabel: 'Trace Triangle' }
  };

  const state = {
    ruler: { id: 'ruler', visible: false, initialized: false, x: 160, y: 220, angle: 0, length: 400, height: 56 },
    compass: { id: 'compass', visible: false, initialized: false, x: 420, y: 300, angle: -Math.PI / 6, radius: 120 },
    protractor: { id: 'protractor', visible: false, initialized: false, x: 420, y: 380, angle: 0, radius: 170, measureAngle: Math.PI / 4 },
    'set-square-45': { id: 'set-square-45', visible: false, initialized: false, x: 300, y: 420, angle: 0, size: 240 },
    'set-square-30-60': { id: 'set-square-30-60', visible: false, initialized: false, x: 320, y: 420, angle: 0, size: 180 }
  };

  let focusedId = null;
  let activeInteraction = null; // { id, action, offsetX, offsetY, startPointerAngle, startInstAngle, arcStart, arcSweep, lastAngle, brushConfig }
  let callbacks = {};
  let hoverInfo = null; // { id, action }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function normDeg(rad) {
    let deg = ((rad * 180) / Math.PI) % 360;
    if (deg < 0) deg += 360;
    return deg;
  }

  function toLocal(wx, wy, inst) {
    const dx = wx - inst.x;
    const dy = wy - inst.y;
    const c = Math.cos(-inst.angle);
    const s = Math.sin(-inst.angle);
    return {
      lx: dx * c - dy * s,
      ly: dx * s + dy * c
    };
  }

  function toWorld(lx, ly, inst) {
    const c = Math.cos(inst.angle);
    const s = Math.sin(inst.angle);
    return {
      x: inst.x + lx * c - ly * s,
      y: inst.y + lx * s + ly * c
    };
  }

  function dist(ax, ay, bx, by) {
    return Math.hypot(bx - ax, by - ay);
  }

  function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    if (l2 === 0) return { dist: Math.hypot(px - x1, py - y1), projX: x1, projY: y1, t: 0 };
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1);
    const projX = x1 + t * dx;
    const projY = y1 + t * dy;
    return { dist: Math.hypot(px - projX, py - projY), projX, projY, t };
  }

  function getSetSquareGeometry(inst) {
    const h = inst.size;
    const w = inst.id === 'set-square-30-60' ? inst.size * SQRT3 : inst.size;
    return { w, h };
  }

  function getSetSquareWorldVertices(inst) {
    const { w, h } = getSetSquareGeometry(inst);
    return [
      toWorld(0, 0, inst),
      toWorld(w, 0, inst),
      toWorld(0, -h, inst)
    ];
  }

  function getHandlePositionsLocal(inst, zoom) {
    const offset = 26 / Math.max(0.25, zoom || 1);
    if (inst.id === 'ruler') {
      return {
        rotate: { lx: inst.length, ly: -offset },
        length: { lx: inst.length, ly: inst.height * 0.5 }
      };
    }
    if (inst.id === 'compass') {
      return {
        pivot: { lx: 0, ly: 0 },
        drawTip: { lx: inst.radius, ly: 0 },
        armGrip: { lx: inst.radius + 32 / Math.max(0.25, zoom || 1), ly: 0 }
      };
    }
    if (inst.id === 'protractor') {
      return {
        rotate: { lx: inst.radius + offset, ly: 0 },
        measure: {
          lx: Math.cos(inst.measureAngle) * inst.radius,
          ly: -Math.sin(inst.measureAngle) * inst.radius
        }
      };
    }
    if (inst.id === 'set-square-45' || inst.id === 'set-square-30-60') {
      const { w, h } = getSetSquareGeometry(inst);
      return {
        rotate: { lx: w + offset, ly: 0 },
        size: { lx: 0, ly: -h - offset }
      };
    }
    return {};
  }

  function getDefaultPlacementForViewport(inst) {
    const vp = SmartBoard.Canvas.getViewportSize();
    const page = callbacks.getPage ? callbacks.getPage() : null;
    const cam = page?.camera || { panX: 0, panY: 0, zoom: 1 };
    const center = SmartBoard.Canvas.screenToWorld(vp.width * 0.5, vp.height * 0.5, cam);
    const z = cam.zoom || 1;
    const vwWorld = vp.width / z;
    const vhWorld = vp.height / z;

    if (inst.id === 'ruler') {
      inst.length = clamp(Math.round(Math.min(440, vwWorld * 0.65)), 180, 960);
      inst.x = center.x - inst.length * 0.5;
      inst.y = center.y - inst.height * 0.5;
      inst.angle = 0;
    } else if (inst.id === 'compass') {
      inst.radius = clamp(Math.round(Math.min(130, Math.min(vwWorld, vhWorld) * 0.24)), 50, 420);
      inst.x = center.x;
      inst.y = center.y;
      inst.angle = -Math.PI / 6;
    } else if (inst.id === 'protractor') {
      inst.radius = clamp(Math.round(Math.min(175, vwWorld * 0.36)), 120, 220);
      inst.x = center.x;
      inst.y = center.y + inst.radius * 0.35;
      inst.angle = 0;
      inst.measureAngle = Math.PI / 4;
    } else if (inst.id === 'set-square-45') {
      inst.size = clamp(Math.round(Math.min(240, Math.min(vwWorld, vhWorld) * 0.42)), 140, 440);
      inst.x = center.x - inst.size * 0.4;
      inst.y = center.y + inst.size * 0.4;
      inst.angle = 0;
    } else if (inst.id === 'set-square-30-60') {
      inst.size = clamp(Math.round(Math.min(180, Math.min(vwWorld, vhWorld) * 0.34)), 120, 340);
      inst.x = center.x - inst.size * SQRT3 * 0.35;
      inst.y = center.y + inst.size * 0.35;
      inst.angle = 0;
    }
    inst.initialized = true;
  }

  function isVisibleOutsideViewport(inst) {
    const vp = SmartBoard.Canvas.getViewportSize();
    const page = callbacks.getPage ? callbacks.getPage() : null;
    const cam = page?.camera;
    if (!cam) return false;
    const sc = SmartBoard.Canvas.worldToScreen(inst.x, inst.y, cam);
    return sc.x < -300 || sc.x > vp.width + 300 || sc.y < -300 || sc.y > vp.height + 300;
  }

  function getVisibleIds() {
    return Object.keys(state).filter((id) => state[id].visible);
  }

  function toggleInstrument(id, forceVisible = null) {
    const inst = state[id];
    if (!inst) return false;
    const next = forceVisible !== null ? Boolean(forceVisible) : !inst.visible;
    inst.visible = next;
    if (next) {
      if (!inst.initialized || isVisibleOutsideViewport(inst)) {
        getDefaultPlacementForViewport(inst);
      }
      focusedId = id;
    } else if (focusedId === id) {
      const rem = getVisibleIds();
      focusedId = rem.length > 0 ? rem[rem.length - 1] : null;
    }
    notifyChange();
    SmartBoard.Canvas.requestRender();
    return inst.visible;
  }

  function hideAll() {
    Object.values(state).forEach((inst) => {
      inst.visible = false;
    });
    focusedId = null;
    activeInteraction = null;
    notifyChange();
    SmartBoard.Canvas.requestRender();
  }

  function notifyChange() {
    if (typeof callbacks.onChange === 'function') {
      callbacks.onChange(getUIState());
    }
  }

  /* ------------------------------------------------------------------------
     Hit Testing (Handles + Instrument Bodies in World Coords)
     ------------------------------------------------------------------------ */

  function hitTestInstrument(inst, wx, wy, zoom) {
    const tol = 18 / Math.max(0.25, zoom || 1);
    const { lx, ly } = toLocal(wx, wy, inst);
    const handles = getHandlePositionsLocal(inst, zoom);

    if (inst.id === 'compass') {
      if (dist(lx, ly, handles.armGrip.lx, handles.armGrip.ly) <= tol) {
        return { id: inst.id, action: 'compass-arm' };
      }
      if (dist(lx, ly, handles.drawTip.lx, handles.drawTip.ly) <= tol) {
        return { id: inst.id, action: 'compass-draw' };
      }
      if (dist(lx, ly, handles.pivot.lx, handles.pivot.ly) <= tol * 1.25) {
        return { id: inst.id, action: 'move' };
      }
      // Hit test compass legs & hinge bridge (local triangle from (0,0), (r,0), (r/2, -52/zoom))
      const legY = -54 / Math.max(0.35, zoom || 1);
      const leg1 = distToSegment(lx, ly, 0, 0, inst.radius * 0.5, legY).dist;
      const leg2 = distToSegment(lx, ly, inst.radius, 0, inst.radius * 0.5, legY).dist;
      if (leg1 <= tol * 0.85 || leg2 <= tol * 0.85) {
        return { id: inst.id, action: 'move' };
      }
      return null;
    }

    if (inst.id === 'ruler') {
      if (dist(lx, ly, handles.rotate.lx, handles.rotate.ly) <= tol) {
        return { id: inst.id, action: 'rotate' };
      }
      if (dist(lx, ly, handles.length.lx, handles.length.ly) <= tol) {
        return { id: inst.id, action: 'ruler-length' };
      }
      if (lx >= -2 && lx <= inst.length + 2 && ly >= -1 && ly <= inst.height + 1) {
        return { id: inst.id, action: 'move' };
      }
      return null;
    }

    if (inst.id === 'protractor') {
      if (dist(lx, ly, handles.measure.lx, handles.measure.ly) <= tol) {
        return { id: inst.id, action: 'protractor-measure' };
      }
      if (dist(lx, ly, handles.rotate.lx, handles.rotate.ly) <= tol) {
        return { id: inst.id, action: 'rotate' };
      }
      const rFromOrigin = Math.hypot(lx, ly);
      if (rFromOrigin <= inst.radius + 2 && ly <= 4) {
        return { id: inst.id, action: 'move' };
      }
      return null;
    }

    if (inst.id === 'set-square-45' || inst.id === 'set-square-30-60') {
      if (dist(lx, ly, handles.rotate.lx, handles.rotate.ly) <= tol) {
        return { id: inst.id, action: 'rotate' };
      }
      if (dist(lx, ly, handles.size.lx, handles.size.ly) <= tol) {
        return { id: inst.id, action: 'square-size' };
      }
      const { w, h } = getSetSquareGeometry(inst);
      if (lx >= -2 && ly <= 2 && lx / w - ly / h <= 1.02) {
        return { id: inst.id, action: 'move' };
      }
      return null;
    }

    return null;
  }

  function findHit(wx, wy, zoom) {
    const visible = getVisibleIds();
    // Check focused instrument first so overlapping tools respect active focus
    const ordered = focusedId && state[focusedId]?.visible
      ? [...visible.filter((id) => id !== focusedId), focusedId]
      : visible;

    for (let i = ordered.length - 1; i >= 0; i--) {
      const hit = hitTestInstrument(state[ordered[i]], wx, wy, zoom);
      if (hit) return hit;
    }
    return null;
  }

  /* ------------------------------------------------------------------------
     Straightedge Magnetic Snap (for Pen / Chalk / Pencil / Highlighter)
     ------------------------------------------------------------------------ */

  function getStraightedgesWorld() {
    const edges = [];
    for (const id of getVisibleIds()) {
      const inst = state[id];
      if (id === 'ruler') {
        edges.push({ p1: toWorld(0, 0, inst), p2: toWorld(inst.length, 0, inst) });
        edges.push({ p1: toWorld(0, inst.height, inst), p2: toWorld(inst.length, inst.height, inst) });
      } else if (id === 'protractor') {
        edges.push({ p1: toWorld(-inst.radius, 0, inst), p2: toWorld(inst.radius, 0, inst) });
      } else if (id === 'set-square-45' || id === 'set-square-30-60') {
        const verts = getSetSquareWorldVertices(inst);
        edges.push({ p1: verts[0], p2: verts[1] });
        edges.push({ p1: verts[0], p2: verts[2] });
        edges.push({ p1: verts[1], p2: verts[2] });
      }
    }
    return edges;
  }

  function findSnapEdge(wx, wy, zoom) {
    const threshold = 18 / Math.max(0.25, zoom || 1);
    const edges = getStraightedgesWorld();
    let best = null;
    let bestDist = threshold;

    for (const edge of edges) {
      const info = distToSegment(wx, wy, edge.p1.x, edge.p1.y, edge.p2.x, edge.p2.y);
      if (info.dist <= bestDist) {
        bestDist = info.dist;
        best = {
          p1: edge.p1,
          p2: edge.p2,
          projX: info.projX,
          projY: info.projY
        };
      }
    }
    return best;
  }

  function projectPointToSnapEdge(wx, wy, snapEdge) {
    return distToSegment(wx, wy, snapEdge.p1.x, snapEdge.p1.y, snapEdge.p2.x, snapEdge.p2.y);
  }

  /* ------------------------------------------------------------------------
     Pointer Event Handlers (Called from canvas.js before ink drawing)
     ------------------------------------------------------------------------ */

  function handlePointerDown(wx, wy, camera) {
    const zoom = camera?.zoom || 1;
    const hit = findHit(wx, wy, zoom);
    if (!hit) return false;

    const inst = state[hit.id];
    focusedId = inst.id;

    if (hit.action === 'compass-draw') {
      const page = callbacks.getPage();
      const brushCfg = callbacks.getBrushConfig('pen', page?.mode || 'blackboard');
      activeInteraction = {
        id: inst.id,
        action: 'compass-draw',
        cx: inst.x,
        cy: inst.y,
        r: inst.radius,
        startAngle: inst.angle,
        lastAngle: inst.angle,
        sweep: 0,
        brushConfig: brushCfg
      };
    } else {
      activeInteraction = {
        id: inst.id,
        action: hit.action,
        offsetX: wx - inst.x,
        offsetY: wy - inst.y,
        startPointerAngle: Math.atan2(wy - inst.y, wx - inst.x),
        startInstAngle: inst.angle
      };
    }

    notifyChange();
    SmartBoard.Canvas.requestRender();
    return true;
  }

  function handlePointerMove(wx, wy, camera, shiftKey = false) {
    const zoom = camera?.zoom || 1;
    if (!activeInteraction) {
      hoverInfo = findHit(wx, wy, zoom);
      return false;
    }

    const inst = state[activeInteraction.id];
    if (!inst) return false;

    const act = activeInteraction.action;

    if (act === 'move') {
      inst.x = wx - activeInteraction.offsetX;
      inst.y = wy - activeInteraction.offsetY;
    } else if (act === 'rotate') {
      const curA = Math.atan2(wy - inst.y, wx - inst.x);
      let nextA = activeInteraction.startInstAngle + (curA - activeInteraction.startPointerAngle);
      if (shiftKey) {
        const snapRad = Math.PI / 12; // 15°
        nextA = Math.round(nextA / snapRad) * snapRad;
      }
      inst.angle = nextA;
    } else if (act === 'ruler-length') {
      const { lx } = toLocal(wx, wy, inst);
      inst.length = clamp(Math.round(lx), 160, 960);
    } else if (act === 'square-size') {
      const { ly } = toLocal(wx, wy, inst);
      const offset = 26 / Math.max(0.25, zoom);
      const minS = inst.id === 'set-square-30-60' ? 120 : 140;
      const maxS = inst.id === 'set-square-30-60' ? 340 : 440;
      inst.size = clamp(Math.round(-ly - offset), minS, maxS);
    } else if (act === 'compass-arm') {
      const gripOffset = 32 / Math.max(0.25, zoom);
      const d = Math.hypot(wx - inst.x, wy - inst.y);
      inst.radius = clamp(Math.round(d - gripOffset), 35, 420);
      let nextA = Math.atan2(wy - inst.y, wx - inst.x);
      if (shiftKey) {
        const snapRad = Math.PI / 12;
        nextA = Math.round(nextA / snapRad) * snapRad;
      }
      inst.angle = nextA;
    } else if (act === 'protractor-measure') {
      const { lx, ly } = toLocal(wx, wy, inst);
      let angle = Math.atan2(-ly, lx);
      if (angle < 0) {
        angle = lx >= 0 ? 0 : Math.PI;
      }
      if (shiftKey) {
        const snapRad = Math.PI / 36; // 5°
        angle = Math.round(angle / snapRad) * snapRad;
      }
      inst.measureAngle = clamp(angle, 0, Math.PI);
    } else if (act === 'compass-draw') {
      const curA = Math.atan2(wy - inst.y, wx - inst.x);
      const delta = Math.atan2(
        Math.sin(curA - activeInteraction.lastAngle),
        Math.cos(curA - activeInteraction.lastAngle)
      );
      activeInteraction.sweep += delta;
      activeInteraction.lastAngle = curA;
      inst.angle = curA;
    }

    notifyChange();
    SmartBoard.Canvas.requestRender();
    return true;
  }

  function handlePointerUp() {
    if (!activeInteraction) return false;

    if (activeInteraction.action === 'compass-draw') {
      const sweep = activeInteraction.sweep;
      if (Math.abs(sweep) >= 0.06) {
        const isFull = Math.abs(sweep) >= Math.PI * 2 - 0.1;
        const start = activeInteraction.startAngle;
        const end = isFull ? start + Math.PI * 2 : start + sweep;
        const shape = buildArcShape(
          activeInteraction.cx,
          activeInteraction.cy,
          activeInteraction.r,
          start,
          end,
          !isFull && sweep < 0,
          activeInteraction.brushConfig
        );
        callbacks.commitObject(shape);
      }
    }

    activeInteraction = null;
    notifyChange();
    SmartBoard.Canvas.requestRender();
    return true;
  }

  function buildArcShape(cx, cy, r, startAngle, endAngle, anticlockwise, cfg) {
    const obj = {
      id: SmartBoard.Storage.createId('shape'),
      type: 'shape',
      shape: 'arc',
      cx,
      cy,
      r,
      startAngle,
      endAngle,
      anticlockwise: Boolean(anticlockwise),
      color: cfg.color,
      adaptiveInk: Boolean(cfg.adaptiveInk),
      fillColor: cfg.color,
      adaptiveFill: Boolean(cfg.adaptiveInk),
      fillMode: 'none',
      size: Number(cfg.size || 4),
      opacity: Number(cfg.opacity ?? 1),
      x1: cx - r,
      y1: cy - r,
      x2: cx + r,
      y2: cy + r,
      points: null,
      bbox: null
    };
    obj.bbox = SmartBoard.Shapes.computeBBox(obj);
    return obj;
  }

  /* ------------------------------------------------------------------------
     Contextual Programmatic Actions (Draw Line / Draw Circle / Mark Angle / Trace)
     ------------------------------------------------------------------------ */

  function stampFocusedInstrument() {
    if (!focusedId || !state[focusedId]?.visible) return false;
    const inst = state[focusedId];
    const page = callbacks.getPage();
    const cfg = callbacks.getBrushConfig('pen', page?.mode || 'blackboard');

    if (inst.id === 'ruler') {
      const p1 = toWorld(0, 0, inst);
      const p2 = toWorld(inst.length, 0, inst);
      const lineObj = {
        id: SmartBoard.Storage.createId('shape'),
        type: 'shape',
        shape: 'line',
        x1: p1.x,
        y1: p1.y,
        x2: p2.x,
        y2: p2.y,
        color: cfg.color,
        adaptiveInk: Boolean(cfg.adaptiveInk),
        fillColor: cfg.color,
        adaptiveFill: Boolean(cfg.adaptiveInk),
        fillMode: 'none',
        size: Number(cfg.size || 4),
        opacity: Number(cfg.opacity ?? 1),
        points: null,
        bbox: null
      };
      lineObj.bbox = SmartBoard.Shapes.computeBBox(lineObj);
      callbacks.commitObject(lineObj);
      return true;
    }

    if (inst.id === 'compass') {
      const circle = buildArcShape(inst.x, inst.y, inst.radius, 0, Math.PI * 2, false, cfg);
      callbacks.commitObject(circle);
      return true;
    }

    if (inst.id === 'protractor') {
      const rayLen = Math.max(140, inst.radius * 0.95);
      const baseEnd = toWorld(rayLen, 0, inst);
      const armEnd = toWorld(Math.cos(inst.measureAngle) * rayLen, -Math.sin(inst.measureAngle) * rayLen, inst);
      const arcR = Math.max(36, Math.min(64, inst.radius * 0.34));
      const worldStart = inst.angle;
      const worldEnd = inst.angle - inst.measureAngle;
      const degStr = `${((inst.measureAngle * 180) / Math.PI).toFixed(1)}°`;

      const makeLine = (ax, ay, bx, by) => {
        const l = {
          id: SmartBoard.Storage.createId('shape'),
          type: 'shape',
          shape: 'line',
          x1: ax,
          y1: ay,
          x2: bx,
          y2: by,
          color: cfg.color,
          adaptiveInk: Boolean(cfg.adaptiveInk),
          fillColor: cfg.color,
          adaptiveFill: Boolean(cfg.adaptiveInk),
          fillMode: 'none',
          size: Number(cfg.size || 4),
          opacity: Number(cfg.opacity ?? 1),
          points: null,
          bbox: null
        };
        l.bbox = SmartBoard.Shapes.computeBBox(l);
        return l;
      };

      const objectsToAdd = [
        makeLine(inst.x, inst.y, baseEnd.x, baseEnd.y),
        makeLine(inst.x, inst.y, armEnd.x, armEnd.y)
      ];
      if (inst.measureAngle > 0.02) {
        objectsToAdd.push(buildArcShape(inst.x, inst.y, arcR, worldStart, worldEnd, true, { ...cfg, size: Math.max(2, (cfg.size || 4) * 0.7) }));
      }
      const midA = inst.measureAngle * 0.5;
      const lblPos = toWorld(Math.cos(midA) * (arcR + 28), -Math.sin(midA) * (arcR + 28), inst);
      const txtObj = {
        id: SmartBoard.Storage.createId('text'),
        type: 'text',
        text: degStr,
        x: lblPos.x - 18,
        y: lblPos.y - 10,
        fontSize: 20,
        bold: true,
        italic: false,
        color: cfg.color,
        adaptiveInk: Boolean(cfg.adaptiveInk),
        bbox: { minX: lblPos.x - 22, minY: lblPos.y - 14, maxX: lblPos.x + 48, maxY: lblPos.y + 18 }
      };
      objectsToAdd.push(txtObj);

      callbacks.commitObjects(objectsToAdd);
      return true;
    }

    if (inst.id === 'set-square-45' || inst.id === 'set-square-30-60') {
      const pts = getSetSquareWorldVertices(inst);
      const poly = {
        id: SmartBoard.Storage.createId('shape'),
        type: 'shape',
        shape: 'polygon',
        x1: pts[0].x,
        y1: pts[0].y,
        x2: pts[1].x,
        y2: pts[2].y,
        points: pts,
        color: cfg.color,
        adaptiveInk: Boolean(cfg.adaptiveInk),
        fillColor: cfg.color,
        adaptiveFill: Boolean(cfg.adaptiveInk),
        fillMode: 'none',
        size: Number(cfg.size || 4),
        opacity: Number(cfg.opacity ?? 1),
        bbox: null
      };
      poly.bbox = SmartBoard.Shapes.computeBBox(poly);
      callbacks.commitObject(poly);
      return true;
    }

    return false;
  }

  function updateFocusedProperty(prop, value) {
    if (!focusedId || !state[focusedId]) return;
    const inst = state[focusedId];
    const num = Number(value);
    if (!Number.isFinite(num)) return;

    if (prop === 'angleDeg') {
      inst.angle = (num * Math.PI) / 180;
    } else if (prop === 'rotateDeltaDeg') {
      inst.angle += (num * Math.PI) / 180;
    } else if (prop === 'primary') {
      if (inst.id === 'ruler') inst.length = clamp(Math.round(num), 160, 960);
      else if (inst.id === 'compass') inst.radius = clamp(Math.round(num), 35, 420);
      else if (inst.id === 'protractor') inst.measureAngle = clamp((num * Math.PI) / 180, 0, Math.PI);
      else if (inst.id === 'set-square-45') inst.size = clamp(Math.round(num), 140, 440);
      else if (inst.id === 'set-square-30-60') inst.size = clamp(Math.round(num), 120, 340);
    }
    notifyChange();
    SmartBoard.Canvas.requestRender();
  }

  function getUIState() {
    const visibleIds = getVisibleIds();
    const focused = focusedId && state[focusedId]?.visible ? state[focusedId] : null;
    let readout = '';
    let slider = null;

    if (focused) {
      const rotDeg = Math.round(normDeg(focused.angle));
      if (focused.id === 'ruler') {
        const cm = (focused.length / PX_PER_CM).toFixed(1);
        readout = `Ruler · ${cm} cm · ${rotDeg}°`;
        slider = { label: 'Length', min: 160, max: 960, value: focused.length, display: `${cm} cm` };
      } else if (focused.id === 'compass') {
        const cm = (focused.radius / PX_PER_CM).toFixed(1);
        readout = `Compass · r=${cm} cm`;
        slider = { label: 'Radius', min: 35, max: 420, value: focused.radius, display: `${cm} cm` };
      } else if (focused.id === 'protractor') {
        const meas = ((focused.measureAngle * 180) / Math.PI).toFixed(1);
        readout = `Protractor · ${meas}°`;
        slider = { label: 'Angle', min: 0, max: 180, value: Math.round(Number(meas)), display: `${meas}°` };
      } else if (focused.id === 'set-square-45') {
        readout = `45° Set Sq · ${rotDeg}°`;
        slider = { label: 'Size', min: 140, max: 440, value: focused.size, display: `${(focused.size / PX_PER_CM).toFixed(1)} cm` };
      } else if (focused.id === 'set-square-30-60') {
        readout = `30°-60° Sq · ${rotDeg}°`;
        slider = { label: 'Size', min: 120, max: 340, value: focused.size, display: `${(focused.size / PX_PER_CM).toFixed(1)} cm` };
      }
    }

    return {
      visibleIds,
      focusedId: focused ? focused.id : null,
      meta: focused ? INSTRUMENTS_META[focused.id] : null,
      readout,
      slider,
      instruments: {
        ruler: { ...state.ruler },
        compass: { ...state.compass },
        protractor: { ...state.protractor },
        'set-square-45': { ...state['set-square-45'] },
        'set-square-30-60': { ...state['set-square-30-60'] }
      }
    };
  }

  /* ------------------------------------------------------------------------
     Canvas Rendering (Respects Zoom & Pan, High-Contrast Blackboard & Whiteboard)
     ------------------------------------------------------------------------ */

  function getPalette(mode) {
    const isDark = mode !== 'whiteboard';
    return {
      isDark,
      fill: isDark ? 'rgba(248, 250, 252, 0.14)' : 'rgba(15, 23, 42, 0.085)',
      stroke: isDark ? 'rgba(226, 232, 240, 0.85)' : 'rgba(30, 41, 59, 0.82)',
      tick: isDark ? 'rgba(241, 245, 249, 0.82)' : 'rgba(15, 23, 42, 0.78)',
      tickSubtle: isDark ? 'rgba(241, 245, 249, 0.42)' : 'rgba(15, 23, 42, 0.38)',
      text: isDark ? '#f8fafc' : '#0f172a',
      accent: '#38bdf8',
      amber: '#fbbf24',
      focusRing: 'rgba(56, 189, 248, 0.55)'
    };
  }

  function drawHandleKnob(ctx, x, y, zoom, color, iconType, isHovered) {
    const inv = 1 / Math.max(0.25, zoom);
    const r = (isHovered ? 13 : 11) * inv;

    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2 * inv;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    ctx.strokeStyle = '#0f172a';
    ctx.fillStyle = '#0f172a';
    ctx.lineWidth = 1.6 * inv;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (iconType === 'rotate') {
      ctx.beginPath();
      ctx.arc(x, y, r * 0.45, -Math.PI * 0.75, Math.PI * 0.55);
      ctx.stroke();
      const ex = x + Math.cos(Math.PI * 0.55) * r * 0.45;
      const ey = y + Math.sin(Math.PI * 0.55) * r * 0.45;
      ctx.beginPath();
      ctx.moveTo(ex - 2.5 * inv, ey - 2.5 * inv);
      ctx.lineTo(ex, ey);
      ctx.lineTo(ex + 3 * inv, ey - 2 * inv);
      ctx.stroke();
    } else if (iconType === 'resize') {
      const a = r * 0.45;
      ctx.beginPath();
      ctx.moveTo(x - a, y);
      ctx.lineTo(x + a, y);
      ctx.moveTo(x - a + 2.5 * inv, y - 2.5 * inv);
      ctx.lineTo(x - a, y);
      ctx.lineTo(x - a + 2.5 * inv, y + 2.5 * inv);
      ctx.moveTo(x + a - 2.5 * inv, y - 2.5 * inv);
      ctx.lineTo(x + a, y);
      ctx.lineTo(x + a - 2.5 * inv, y + 2.5 * inv);
      ctx.stroke();
    } else if (iconType === 'pencil') {
      ctx.beginPath();
      ctx.arc(x, y, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (iconType === 'angle') {
      ctx.beginPath();
      ctx.arc(x, y, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function renderRuler(ctx, inst, pal, zoom, isFocused) {
    const inv = 1 / Math.max(0.25, zoom);
    const { length: L, height: H } = inst;

    ctx.save();
    ctx.translate(inst.x, inst.y);
    ctx.rotate(inst.angle);

    // Body
    ctx.fillStyle = pal.fill;
    ctx.strokeStyle = isFocused ? pal.accent : pal.stroke;
    ctx.lineWidth = (isFocused ? 2 : 1.4) * inv;
    ctx.beginPath();
    ctx.rect(0, 0, L, H);
    ctx.fill();
    ctx.stroke();

    // Centimeter & Millimeter Ticks along Top Straightedge
    const totalMm = Math.floor((L / PX_PER_CM) * 10);
    ctx.fillStyle = pal.text;
    ctx.font = `600 ${Math.max(8, 10.5 * inv)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    for (let mm = 0; mm <= totalMm; mm++) {
      const tx = (mm / 10) * PX_PER_CM;
      if (tx > L - 1) break;
      const isCm = mm % 10 === 0;
      const isHalf = mm % 5 === 0;
      const tickH = isCm ? 16 : isHalf ? 11 : 6.5;

      ctx.strokeStyle = isCm || isHalf ? pal.tick : pal.tickSubtle;
      ctx.lineWidth = (isCm ? 1.5 : 1) * inv;
      ctx.beginPath();
      ctx.moveTo(tx, 0);
      ctx.lineTo(tx, tickH);
      ctx.stroke();

      if (isCm && tx >= 2 && tx <= L - 8) {
        ctx.fillText(String(mm / 10), tx, 18);
      }
    }

    // Center badge showing total length & rotation
    const label = `${(L / PX_PER_CM).toFixed(1)} cm · ${Math.round(normDeg(inst.angle))}°`;
    ctx.font = `600 ${11 * inv}px system-ui, sans-serif`;
    ctx.fillStyle = pal.isDark ? 'rgba(255,255,255,0.75)' : 'rgba(15,23,42,0.75)';
    ctx.textBaseline = 'bottom';
    ctx.fillText(label, L * 0.5, H - 6);

    // Handles
    const hPos = getHandlePositionsLocal(inst, zoom);
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 1.3 * inv;
    ctx.beginPath();
    ctx.moveTo(L, 0);
    ctx.lineTo(hPos.rotate.lx, hPos.rotate.ly);
    ctx.stroke();

    drawHandleKnob(ctx, hPos.rotate.lx, hPos.rotate.ly, zoom, pal.accent, 'rotate', hoverInfo?.id === 'ruler' && hoverInfo.action === 'rotate');
    drawHandleKnob(ctx, hPos.length.lx, hPos.length.ly, zoom, pal.amber, 'resize', hoverInfo?.id === 'ruler' && hoverInfo.action === 'ruler-length');

    ctx.restore();
  }

  function renderCompass(ctx, inst, pal, zoom, isFocused) {
    const inv = 1 / Math.max(0.25, zoom);
    const r = inst.radius;
    const hPos = getHandlePositionsLocal(inst, zoom);

    // Live Arc preview if actively sweeping with pencil tip
    if (activeInteraction && activeInteraction.id === 'compass' && activeInteraction.action === 'compass-draw') {
      const cfg = activeInteraction.brushConfig;
      const color = SmartBoard.Canvas.resolveInkColor(cfg.color, cfg.adaptiveInk, pal.isDark ? 'blackboard' : 'whiteboard');
      const sweep = activeInteraction.sweep;
      if (Math.abs(sweep) > 0.01) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1, cfg.size || 4);
        ctx.lineCap = 'round';
        ctx.globalAlpha = cfg.opacity ?? 1;
        ctx.beginPath();
        if (Math.abs(sweep) >= Math.PI * 2 - 0.1) {
          ctx.arc(inst.x, inst.y, r, 0, Math.PI * 2);
        } else {
          ctx.arc(inst.x, inst.y, r, activeInteraction.startAngle, activeInteraction.startAngle + sweep, sweep < 0);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.save();
    ctx.translate(inst.x, inst.y);

    // Dashed circumference guide circle
    ctx.strokeStyle = isFocused ? 'rgba(56, 189, 248, 0.45)' : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.4 * inv;
    ctx.setLineDash([6 * inv, 5 * inv]);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.rotate(inst.angle);

    // Compass bridge arms from pivot (0,0) and pencil tip (r,0) to top hinge
    const hingeX = r * 0.5;
    const hingeY = -56 * inv;

    ctx.strokeStyle = pal.stroke;
    ctx.lineWidth = 4.5 * inv;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(hingeX, hingeY);
    ctx.lineTo(r, 0);
    ctx.stroke();

    // Inner metallic highlight
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 1.6 * inv;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(hingeX, hingeY);
    ctx.lineTo(r, 0);
    ctx.stroke();

    // Top Hinge Knob
    ctx.fillStyle = pal.stroke;
    ctx.beginPath();
    ctx.arc(hingeX, hingeY, 7 * inv, 0, Math.PI * 2);
    ctx.fill();

    // Radius bar readout
    const cmText = `r = ${(r / PX_PER_CM).toFixed(1)} cm`;
    ctx.save();
    ctx.translate(hingeX, hingeY - 14 * inv);
    ctx.rotate(-inst.angle); // Keep text upright regardless of arm rotation
    ctx.font = `600 ${11 * inv}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.text;
    ctx.fillText(cmText, 0, 0);
    ctx.restore();

    // Needle Pivot circle (Move Handle)
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, 0, 6.5 * inv, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6 * inv;
    ctx.stroke();

    // Stem to Arm Resize/Rotate grip
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 1.4 * inv;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(hPos.armGrip.lx, hPos.armGrip.ly);
    ctx.stroke();

    // Pencil Tip Draw Handle & Outer Arm Resize/Rotate Handle
    drawHandleKnob(ctx, hPos.drawTip.lx, hPos.drawTip.ly, zoom, pal.amber, 'pencil', hoverInfo?.id === 'compass' && hoverInfo.action === 'compass-draw');
    drawHandleKnob(ctx, hPos.armGrip.lx, hPos.armGrip.ly, zoom, pal.accent, 'resize', hoverInfo?.id === 'compass' && hoverInfo.action === 'compass-arm');

    ctx.restore();
  }

  function renderProtractor(ctx, inst, pal, zoom, isFocused) {
    const inv = 1 / Math.max(0.25, zoom);
    const R = inst.radius;
    const hPos = getHandlePositionsLocal(inst, zoom);

    ctx.save();
    ctx.translate(inst.x, inst.y);
    ctx.rotate(inst.angle);

    // Semicircular acrylic body
    ctx.fillStyle = pal.fill;
    ctx.strokeStyle = isFocused ? pal.accent : pal.stroke;
    ctx.lineWidth = (isFocused ? 2 : 1.4) * inv;
    ctx.beginPath();
    ctx.arc(0, 0, R, Math.PI, 0, false);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner cutout arc
    ctx.strokeStyle = pal.tickSubtle;
    ctx.lineWidth = 1 * inv;
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.42, Math.PI, 0, false);
    ctx.stroke();

    // Baseline & center crosshair
    ctx.beginPath();
    ctx.moveTo(-R, 0);
    ctx.lineTo(R, 0);
    ctx.moveTo(0, -10 * inv);
    ctx.lineTo(0, 5 * inv);
    ctx.stroke();

    // 1°, 5°, 10° tick marks & degree labels
    ctx.font = `600 ${Math.max(8, 9.5 * inv)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pal.text;

    for (let deg = 0; deg <= 180; deg += 1) {
      const a = (deg * Math.PI) / 180;
      const is10 = deg % 10 === 0;
      const is5 = deg % 5 === 0;
      if (!is5 && zoom < 0.6) continue;
      const innerR = is10 ? R - 15 : is5 ? R - 10 : R - 5.5;
      const ca = Math.cos(a);
      const sa = Math.sin(a);

      ctx.strokeStyle = is10 || is5 ? pal.tick : pal.tickSubtle;
      ctx.lineWidth = (is10 ? 1.4 : 0.9) * inv;
      ctx.beginPath();
      ctx.moveTo(ca * R, -sa * R);
      ctx.lineTo(ca * innerR, -sa * innerR);
      ctx.stroke();

      if (is10 && deg % 20 === 0) {
        const lblR = R - 26;
        ctx.fillText(`${deg}°`, ca * lblR, -sa * lblR);
      }
    }

    // Measured angle sector wedge & ray
    const mA = inst.measureAngle;
    ctx.fillStyle = 'rgba(251, 191, 36, 0.20)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(R, 0);
    ctx.arc(0, 0, R, 0, -mA, true);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = pal.amber;
    ctx.lineWidth = 2 * inv;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(hPos.measure.lx, hPos.measure.ly);
    ctx.stroke();

    // Angle readout centered above vertex
    const degVal = ((mA * 180) / Math.PI).toFixed(1);
    ctx.font = `700 ${13 * inv}px system-ui, sans-serif`;
    ctx.fillStyle = pal.amber;
    ctx.fillText(`${degVal}°`, 0, -R * 0.24);

    // Stem to Rotate Handle
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 1.4 * inv;
    ctx.beginPath();
    ctx.moveTo(R, 0);
    ctx.lineTo(hPos.rotate.lx, hPos.rotate.ly);
    ctx.stroke();

    drawHandleKnob(ctx, hPos.rotate.lx, hPos.rotate.ly, zoom, pal.accent, 'rotate', hoverInfo?.id === 'protractor' && hoverInfo.action === 'rotate');
    drawHandleKnob(ctx, hPos.measure.lx, hPos.measure.ly, zoom, pal.amber, 'angle', hoverInfo?.id === 'protractor' && hoverInfo.action === 'protractor-measure');

    ctx.restore();
  }

  function renderSetSquare(ctx, inst, pal, zoom, isFocused) {
    const inv = 1 / Math.max(0.25, zoom);
    const { w, h } = getSetSquareGeometry(inst);
    const hPos = getHandlePositionsLocal(inst, zoom);
    const is3060 = inst.id === 'set-square-30-60';

    ctx.save();
    ctx.translate(inst.x, inst.y);
    ctx.rotate(inst.angle);

    // Outer Triangle + Inner Cutout Triangle (evenodd fill)
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(0, -h);
    ctx.closePath();

    // Cutout triangle inset nicely
    const padX = Math.min(34, w * 0.2);
    const padY = Math.min(34, h * 0.2);
    if (w > 95 && h > 95) {
      ctx.moveTo(padX, -padY);
      ctx.lineTo(w - padX * 2.2, -padY);
      ctx.lineTo(padX, -h + padY * 2.1);
      ctx.closePath();
    }

    ctx.fillStyle = pal.fill;
    ctx.fill('evenodd');

    ctx.strokeStyle = isFocused ? pal.accent : pal.stroke;
    ctx.lineWidth = (isFocused ? 2 : 1.4) * inv;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(0, -h);
    ctx.closePath();
    ctx.stroke();

    // Centimeter ticks along horizontal base leg
    const maxCmX = Math.floor(w / PX_PER_CM);
    for (let cm = 1; cm < maxCmX; cm++) {
      const tx = cm * PX_PER_CM;
      ctx.strokeStyle = pal.tick;
      ctx.lineWidth = 1.2 * inv;
      ctx.beginPath();
      ctx.moveTo(tx, 0);
      ctx.lineTo(tx, -10);
      ctx.stroke();
    }

    // Centimeter ticks along vertical leg
    const maxCmY = Math.floor(h / PX_PER_CM);
    for (let cm = 1; cm < maxCmY; cm++) {
      const ty = -cm * PX_PER_CM;
      ctx.strokeStyle = pal.tick;
      ctx.lineWidth = 1.2 * inv;
      ctx.beginPath();
      ctx.moveTo(0, ty);
      ctx.lineTo(10, ty);
      ctx.stroke();
    }

    // Angle labels at corners
    ctx.font = `700 ${10.5 * inv}px system-ui, sans-serif`;
    ctx.fillStyle = pal.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText('90°', 8, -8);

    ctx.textAlign = 'right';
    ctx.fillText(is3060 ? '30°' : '45°', w - 18, -6);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(is3060 ? '60°' : '45°', 7, -h + 22);

    // Handle stems & knobs
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 1.3 * inv;
    ctx.beginPath();
    ctx.moveTo(w, 0);
    ctx.lineTo(hPos.rotate.lx, hPos.rotate.ly);
    ctx.moveTo(0, -h);
    ctx.lineTo(hPos.size.lx, hPos.size.ly);
    ctx.stroke();

    drawHandleKnob(ctx, hPos.rotate.lx, hPos.rotate.ly, zoom, pal.accent, 'rotate', hoverInfo?.id === inst.id && hoverInfo.action === 'rotate');
    drawHandleKnob(ctx, hPos.size.lx, hPos.size.ly, zoom, pal.amber, 'resize', hoverInfo?.id === inst.id && hoverInfo.action === 'square-size');

    ctx.restore();
  }

  function render(targetCtx, page, camera) {
    const visible = getVisibleIds();
    if (visible.length === 0) return;
    const zoom = camera?.zoom || 1;
    const pal = getPalette(page?.mode || 'blackboard');

    targetCtx.save();
    targetCtx.translate(camera.panX, camera.panY);
    targetCtx.scale(zoom, zoom);

    for (const id of visible) {
      const inst = state[id];
      const isFocused = id === focusedId;
      if (id === 'ruler') renderRuler(targetCtx, inst, pal, zoom, isFocused);
      else if (id === 'compass') renderCompass(targetCtx, inst, pal, zoom, isFocused);
      else if (id === 'protractor') renderProtractor(targetCtx, inst, pal, zoom, isFocused);
      else if (id === 'set-square-45' || id === 'set-square-30-60') renderSetSquare(targetCtx, inst, pal, zoom, isFocused);
    }

    targetCtx.restore();
  }

  function init(cb) {
    callbacks = cb || {};
  }

  SmartBoard.Instruments = {
    init,
    toggleInstrument,
    hideAll,
    stampFocusedInstrument,
    updateFocusedProperty,
    getUIState,
    getVisibleIds,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    findSnapEdge,
    projectPointToSnapEdge,
    render
  };
})(window);
