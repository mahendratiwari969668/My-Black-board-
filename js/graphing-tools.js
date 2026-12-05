/* ==========================================================================
   SmartBoard – Graphing & Coordinate Geometry Engine (Phase 3)
   Cartesian Plane, Grid Settings, Plot Points, Linear Equations,
   Function Graphing (Safe AST Parser + Asymptote Handling) & Graph Analysis
   ========================================================================== */

(function (global) {
  'use strict';

  const SmartBoard = (global.SmartBoard = global.SmartBoard || {});

  const TAU = Math.PI * 2;
  const ALLOWED_FUNCS = new Set(['sin', 'cos', 'tan', 'sqrt', 'abs']);
  const CONSTANTS = { pi: Math.PI, e: Math.E };

  /* ------------------------------------------------------------------------
     Safe Lexer & Recursive-Descent Mathematical Expression Parser (No eval!)
     Supported: +, -, *, /, ^, (), |...|, x, y, pi, e, sin, cos, tan, sqrt, abs
     Unsupported: arbitrary JS, unknown variables, factorials, summations, piecewise
     ------------------------------------------------------------------------ */

  function normalizeMathInput(raw) {
    let s = String(raw || '').trim();
    if (!s) return '';
    s = s
      .replace(/−/g, '-')
      .replace(/×/g, '*')
      .replace(/÷/g, '/')
      .replace(/²/g, '^2')
      .replace(/³/g, '^3')
      .replace(/π/g, 'pi')
      .replace(/\\sqrt\s*\{([^}]+)\}/g, 'sqrt($1)')
      .replace(/√\s*\(/g, 'sqrt(')
      .replace(/√\s*([a-zA-Z0-9_.]+)/g, 'sqrt($1)');
    return s;
  }

  function tokenizeExpression(expr) {
    const raw = [];
    let i = 0;
    while (i < expr.length) {
      const ch = expr[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      if ((ch >= '0' && ch <= '9') || (ch === '.' && i + 1 < expr.length && expr[i + 1] >= '0' && expr[i + 1] <= '9')) {
        let j = i;
        let dots = 0;
        while (j < expr.length && ((expr[j] >= '0' && expr[j] <= '9') || expr[j] === '.')) {
          if (expr[j] === '.') dots++;
          if (dots > 1) throw new Error('Invalid number format');
          j++;
        }
        raw.push({ type: 'num', value: parseFloat(expr.slice(i, j)) });
        i = j;
        continue;
      }
      if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) {
        let j = i;
        while (j < expr.length && ((expr[j] >= 'a' && expr[j] <= 'z') || (expr[j] >= 'A' && expr[j] <= 'Z'))) {
          j++;
        }
        const ident = expr.slice(i, j).toLowerCase();
        // Split implicit multiplication chains like "ax" only if not a function or constant; reject unknown multi-char vars
        if (ALLOWED_FUNCS.has(ident)) {
          raw.push({ type: 'func', value: ident });
        } else if (ident === 'pi' || ident === 'e') {
          raw.push({ type: 'num', value: CONSTANTS[ident] });
        } else if (ident === 'x' || ident === 'y') {
          raw.push({ type: 'var', value: ident });
        } else if (/^[xy]+$/.test(ident) && ident.length <= 2) {
          for (const c of ident) raw.push({ type: 'var', value: c });
        } else if (ident.endsWith('sin') || ident.endsWith('cos') || ident.endsWith('tan') || ident.endsWith('abs') || ident.endsWith('sqrt')) {
          // Handle e.g. "xsin" if ever glued
          throw new Error(`Unsupported symbol "${ident}"`);
        } else {
          throw new Error(`Unsupported symbol "${ident}"`);
        }
        i = j;
        continue;
      }
      if ('+-*/^()|'.includes(ch)) {
        raw.push({ type: 'op', value: ch });
        i++;
        continue;
      }
      throw new Error(`Unsupported character "${ch}"`);
    }

    // Track closing vs opening '|' pairs using paren-style balance
    const tokens = [];
    let absOpenCount = 0;
    const isValueEnd = (t) =>
      t && (t.type === 'num' || t.type === 'var' || (t.type === 'op' && (t.value === ')' || t.value === '|close')));

    for (let k = 0; k < raw.length; k++) {
      let tok = raw[k];
      const prev = tokens[tokens.length - 1];

      if (tok.type === 'op' && tok.value === '|') {
        if (absOpenCount > 0 && isValueEnd(prev)) {
          absOpenCount--;
          tok = { type: 'op', value: '|close' };
        } else {
          absOpenCount++;
          tok = { type: 'op', value: '|open' };
        }
      }

      // Insert implicit '*' (e.g. 2x, 2sin(x), 2(x+1), x(y), )(, 2|x|)
      const startsValue =
        tok.type === 'num' ||
        tok.type === 'var' ||
        tok.type === 'func' ||
        (tok.type === 'op' && (tok.value === '(' || tok.value === '|open'));

      if (isValueEnd(prev) && startsValue) {
        tokens.push({ type: 'op', value: '*' });
      }
      tokens.push(tok);
    }

    if (absOpenCount !== 0) throw new Error('Unmatched absolute value bars |...|');
    return tokens;
  }

  function parseExpressionAST(rawExpr) {
    const cleaned = normalizeMathInput(rawExpr);
    if (!cleaned) throw new Error('Empty expression');
    const tokens = tokenizeExpression(cleaned);
    let pos = 0;

    const peek = () => tokens[pos] || null;
    const consume = () => tokens[pos++];

    function parseAddSub() {
      let node = parseMulDiv();
      while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = consume().value;
        const right = parseMulDiv();
        node = { kind: 'bin', op, left: node, right };
      }
      return node;
    }

    function parseMulDiv() {
      let node = parseUnary();
      while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
        const op = consume().value;
        const right = parseUnary();
        node = { kind: 'bin', op, left: node, right };
      }
      return node;
    }

    function parseUnary() {
      if (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = consume().value;
        return { kind: 'unary', op, arg: parseUnary() };
      }
      return parsePower();
    }

    function parsePower() {
      const base = parsePrimary();
      if (peek() && peek().type === 'op' && peek().value === '^') {
        consume();
        const exp = parseUnary();
        return { kind: 'bin', op: '^', left: base, right: exp };
      }
      return base;
    }

    function parsePrimary() {
      const t = peek();
      if (!t) throw new Error('Unexpected end of expression');

      if (t.type === 'num') {
        consume();
        return { kind: 'num', value: t.value };
      }
      if (t.type === 'var') {
        consume();
        return { kind: 'var', name: t.value };
      }
      if (t.type === 'func') {
        const fnName = consume().value;
        if (!peek() || peek().type !== 'op' || peek().value !== '(') {
          throw new Error(`Expected "(" after ${fnName}`);
        }
        consume();
        const arg = parseAddSub();
        if (!peek() || peek().type !== 'op' || peek().value !== ')') {
          throw new Error(`Expected ")" after ${fnName}(...)`);
        }
        consume();
        return { kind: 'call', name: fnName, arg };
      }
      if (t.type === 'op' && t.value === '(') {
        consume();
        const inner = parseAddSub();
        if (!peek() || peek().type !== 'op' || peek().value !== ')') {
          throw new Error('Missing closing ")"');
        }
        consume();
        return inner;
      }
      if (t.type === 'op' && t.value === '|open') {
        consume();
        const inner = parseAddSub();
        if (!peek() || peek().type !== 'op' || peek().value !== '|close') {
          throw new Error('Missing closing "|"');
        }
        consume();
        return { kind: 'call', name: 'abs', arg: inner };
      }
      throw new Error(`Unexpected token "${t.value}"`);
    }

    const ast = parseAddSub();
    if (pos < tokens.length) {
      throw new Error(`Unexpected "${tokens[pos].value}"`);
    }
    return ast;
  }

  function evalAST(node, vars, angleMode = 'rad') {
    if (!node) return NaN;
    if (node.kind === 'num') return node.value;
    if (node.kind === 'var') return vars[node.name] ?? NaN;
    if (node.kind === 'unary') {
      const v = evalAST(node.arg, vars, angleMode);
      return node.op === '-' ? -v : v;
    }
    if (node.kind === 'bin') {
      const l = evalAST(node.left, vars, angleMode);
      const r = evalAST(node.right, vars, angleMode);
      if (node.op === '+') return l + r;
      if (node.op === '-') return l - r;
      if (node.op === '*') return l * r;
      if (node.op === '/') return r === 0 ? NaN : l / r;
      if (node.op === '^') return Math.pow(l, r);
      return NaN;
    }
    if (node.kind === 'call') {
      const a = evalAST(node.arg, vars, angleMode);
      if (!Number.isFinite(a)) return NaN;
      if (node.name === 'abs') return Math.abs(a);
      if (node.name === 'sqrt') return a < 0 ? NaN : Math.sqrt(a);
      const rad = angleMode === 'deg' ? (a * Math.PI) / 180 : a;
      if (node.name === 'sin') return Math.sin(rad);
      if (node.name === 'cos') return Math.cos(rad);
      if (node.name === 'tan') {
        const c = Math.cos(rad);
        if (Math.abs(c) < 1e-6) return NaN;
        return Math.tan(rad);
      }
    }
    return NaN;
  }

  function compileFunctionExpr(rawEquation, angleMode = 'rad') {
    try {
      let body = String(rawEquation || '').trim();
      const eqIdx = body.indexOf('=');
      if (eqIdx !== -1) {
        const lhs = body.slice(0, eqIdx).trim().toLowerCase();
        const rhs = body.slice(eqIdx + 1).trim();
        if (lhs !== 'y' && lhs !== 'f(x)' && lhs !== 'f') {
          return { ok: false, error: 'Function must start with y = ... or f(x) = ...' };
        }
        body = rhs;
      }
      const ast = parseExpressionAST(body);
      // Verify no y variable remains on RHS
      const fn = (x) => evalAST(ast, { x, y: NaN }, angleMode);
      // Smoke check syntax determinism
      fn(0);
      return { ok: true, ast, body, fn };
    } catch (err) {
      return { ok: false, error: err.message || 'Invalid expression' };
    }
  }

  function parseLinearEquation(rawEquation) {
    try {
      const str = String(rawEquation || '').trim();
      if (!str) return { ok: false, error: 'Empty equation' };
      const parts = str.split('=');
      if (parts.length > 2) return { ok: false, error: 'Multiple "=" signs not supported' };

      const lhsStr = parts.length === 2 ? parts[0].trim() : 'y';
      const rhsStr = parts.length === 2 ? parts[1].trim() : parts[0].trim();

      const lhsAst = parseExpressionAST(lhsStr);
      const rhsAst = parseExpressionAST(rhsStr);
      const f = (x, y) => evalAST(lhsAst, { x, y }, 'rad') - evalAST(rhsAst, { x, y }, 'rad');

      const C = f(0, 0);
      const A = f(1, 0) - C;
      const B = f(0, 1) - C;
      const check = f(2.5, -1.75);
      if (!Number.isFinite(A) || !Number.isFinite(B) || !Number.isFinite(C) || Math.abs(check - (A * 2.5 + B * -1.75 + C)) > 1e-5) {
        return { ok: false, error: 'Must be a linear equation in x and/or y (e.g. y = 2x + 3 or x = 3)' };
      }
      if (Math.abs(A) < 1e-9 && Math.abs(B) < 1e-9) {
        return { ok: false, error: 'Equation has no variable terms (x or y)' };
      }

      const isVertical = Math.abs(B) < 1e-9;
      const slope = isVertical ? null : -A / B;
      const yIntercept = isVertical ? null : -C / B;
      const xIntercept = Math.abs(A) < 1e-9 ? null : -C / A;

      return {
        ok: true,
        A,
        B,
        C,
        isVertical,
        slope: slope !== null && Math.abs(slope) < 1e-10 ? 0 : slope,
        yIntercept: yIntercept !== null && Math.abs(yIntercept) < 1e-10 ? 0 : yIntercept,
        xIntercept: xIntercept !== null && Math.abs(xIntercept) < 1e-10 ? 0 : xIntercept
      };
    } catch (err) {
      return { ok: false, error: err.message || 'Invalid equation' };
    }
  }

  /* ------------------------------------------------------------------------
     Coordinate Plane Helpers & Factory
     ------------------------------------------------------------------------ */

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, valOr(v, min)));
  }
  function valOr(v, fb) {
    return Number.isFinite(v) ? v : fb;
  }

  function createPlane(centerWorld, opts = {}) {
    const obj = {
      id: SmartBoard.Storage.createId('plane'),
      type: 'graph',
      kind: 'plane',
      cx: centerWorld.x,
      cy: centerWorld.y,
      width: clamp(Number(opts.width || 640), 220, 2200),
      height: clamp(Number(opts.height || 440), 180, 1600),
      pxPerUnitX: clamp(Number(opts.pxPerUnitX || 40), 12, 160),
      pxPerUnitY: clamp(Number(opts.pxPerUnitY || 40), 12, 160),
      unitStepX: clamp(Number(opts.unitStepX || 1), 0.1, 100),
      unitStepY: clamp(Number(opts.unitStepY || 1), 0.1, 100),
      minorDivisions: clamp(Math.round(opts.minorDivisions ?? 2), 1, 10),
      showGrid: opts.showGrid !== false,
      showLabels: opts.showLabels !== false,
      showQuadrants: Boolean(opts.showQuadrants),
      snapToGrid: Boolean(opts.snapToGrid),
      axisColor: opts.axisColor || '',
      gridColor: opts.gridColor || '',
      visible: true,
      bbox: null
    };
    obj.bbox = computeBBox(obj);
    return obj;
  }

  function findActivePlane(page) {
    const objects = page?.objects || [];
    for (let i = objects.length - 1; i >= 0; i--) {
      if (objects[i].type === 'graph' && objects[i].kind === 'plane') {
        return objects[i];
      }
    }
    return null;
  }

  function getPlaneContext(obj, page) {
    const plane = findActivePlane(page);
    if (plane) {
      return {
        cx: plane.cx,
        cy: plane.cy,
        width: plane.width,
        height: plane.height,
        pxPerUnitX: plane.pxPerUnitX,
        pxPerUnitY: plane.pxPerUnitY,
        unitStepX: plane.unitStepX || 1,
        unitStepY: plane.unitStepY || 1,
        minorDivisions: plane.minorDivisions || 2,
        snapToGrid: Boolean(plane.snapToGrid)
      };
    }
    return {
      cx: obj?.originX ?? 500,
      cy: obj?.originY ?? 320,
      width: 640,
      height: 440,
      pxPerUnitX: obj?.pxPerUnitX ?? 40,
      pxPerUnitY: obj?.pxPerUnitY ?? 40,
      unitStepX: 1,
      unitStepY: 1,
      minorDivisions: 2,
      snapToGrid: false
    };
  }

  function mathToWorld(mx, my, ctxPlane) {
    return {
      x: ctxPlane.cx + mx * ctxPlane.pxPerUnitX,
      y: ctxPlane.cy - my * ctxPlane.pxPerUnitY
    };
  }

  function worldToMath(wx, wy, ctxPlane) {
    return {
      mx: (wx - ctxPlane.cx) / ctxPlane.pxPerUnitX,
      my: (ctxPlane.cy - wy) / ctxPlane.pxPerUnitY
    };
  }

  function snapMathCoords(mx, my, ctxPlane) {
    const sx = (ctxPlane.unitStepX || 1) / Math.max(1, ctxPlane.minorDivisions || 1);
    const sy = (ctxPlane.unitStepY || 1) / Math.max(1, ctxPlane.minorDivisions || 1);
    return {
      mx: Number((Math.round(mx / sx) * sx).toFixed(4)),
      my: Number((Math.round(my / sy) * sy).toFixed(4))
    };
  }

  function getPlaneDomainBounds(ctxPlane) {
    const halfX = (ctxPlane.width * 0.5) / ctxPlane.pxPerUnitX;
    const halfY = (ctxPlane.height * 0.5) / ctxPlane.pxPerUnitY;
    return { xMin: -halfX, xMax: halfX, yMin: -halfY, yMax: halfY };
  }

  function createPlotPoint(mx, my, planeCtx, cfg = {}) {
    const numX = Number(mx);
    const numY = Number(my);
    const obj = {
      id: SmartBoard.Storage.createId('pt'),
      type: 'graph',
      kind: 'plot-point',
      mx: Number.isFinite(numX) ? numX : 0,
      my: Number.isFinite(numY) ? numY : 0,
      label: String(cfg.label || ''),
      showLabels: cfg.showLabels !== false,
      visible: true,
      color: cfg.color || '#38bdf8',
      adaptiveInk: Boolean(cfg.adaptiveInk),
      size: Number(cfg.size || 5),
      opacity: Number(cfg.opacity ?? 1),
      originX: planeCtx.cx,
      originY: planeCtx.cy,
      pxPerUnitX: planeCtx.pxPerUnitX,
      pxPerUnitY: planeCtx.pxPerUnitY,
      bbox: null
    };
    obj.bbox = computeBBox(obj, null, planeCtx);
    return obj;
  }

  function createLineGraph(equation, planeCtx, cfg = {}) {
    const parsed = parseLinearEquation(equation);
    if (!parsed.ok) return { error: parsed.error };
    const obj = {
      id: SmartBoard.Storage.createId('lineg'),
      type: 'graph',
      kind: 'line-graph',
      equation: String(equation).trim(),
      parsed,
      visible: true,
      showLabels: cfg.showLabels !== false,
      color: cfg.color || '#fbbf24',
      adaptiveInk: Boolean(cfg.adaptiveInk),
      size: Number(cfg.size || 3.5),
      opacity: Number(cfg.opacity ?? 1),
      originX: planeCtx.cx,
      originY: planeCtx.cy,
      pxPerUnitX: planeCtx.pxPerUnitX,
      pxPerUnitY: planeCtx.pxPerUnitY,
      planeWidth: planeCtx.width,
      planeHeight: planeCtx.height,
      bbox: null
    };
    obj.bbox = computeBBox(obj, null, planeCtx);
    return { object: obj, parsed };
  }

  function createFunctionGraph(equation, planeCtx, cfg = {}) {
    const angleMode = cfg.angleMode === 'deg' ? 'deg' : 'rad';
    const compiled = compileFunctionExpr(equation, angleMode);
    if (!compiled.ok) return { error: compiled.error };
    const dom = getPlaneDomainBounds(planeCtx);
    const obj = {
      id: SmartBoard.Storage.createId('funcg'),
      type: 'graph',
      kind: 'function-graph',
      equation: String(equation).trim(),
      angleMode,
      xMin: cfg.xMin !== undefined && cfg.xMin !== '' && Number.isFinite(Number(cfg.xMin)) ? Number(cfg.xMin) : Number(dom.xMin.toFixed(2)),
      xMax: cfg.xMax !== undefined && cfg.xMax !== '' && Number.isFinite(Number(cfg.xMax)) ? Number(cfg.xMax) : Number(dom.xMax.toFixed(2)),
      customRange: Boolean(cfg.customRange),
      visible: true,
      showLabels: cfg.showLabels !== false,
      color: cfg.color || '#34d399',
      adaptiveInk: Boolean(cfg.adaptiveInk),
      size: Number(cfg.size || 3.5),
      opacity: Number(cfg.opacity ?? 1),
      originX: planeCtx.cx,
      originY: planeCtx.cy,
      pxPerUnitX: planeCtx.pxPerUnitX,
      pxPerUnitY: planeCtx.pxPerUnitY,
      planeWidth: planeCtx.width,
      planeHeight: planeCtx.height,
      bbox: null
    };
    obj.bbox = computeBBox(obj, null, planeCtx);
    return { object: obj };
  }

  /* ------------------------------------------------------------------------
     Bounding Box, Hit Testing, Translation & Handle Editing
     ------------------------------------------------------------------------ */

  function computeBBox(obj, page = null, ctxOverride = null) {
    if (obj.kind === 'plane') {
      const hw = obj.width * 0.5;
      const hh = obj.height * 0.5;
      return {
        minX: obj.cx - hw - 10,
        minY: obj.cy - hh - 10,
        maxX: obj.cx + hw + 10,
        maxY: obj.cy + hh + 10
      };
    }

    const pCtx = ctxOverride || getPlaneContext(obj, page);
    if (obj.kind === 'plot-point') {
      const w = mathToWorld(obj.mx, obj.my, pCtx);
      const pad = Math.max(16, (obj.size || 5) * 2.5);
      return { minX: w.x - pad, minY: w.y - pad, maxX: w.x + pad + 40, maxY: w.y + pad };
    }

    const hw = (pCtx.width || obj.planeWidth || 640) * 0.5;
    const hh = (pCtx.height || obj.planeHeight || 440) * 0.5;
    return {
      minX: pCtx.cx - hw,
      minY: pCtx.cy - hh,
      maxX: pCtx.cx + hw,
      maxY: pCtx.cy + hh
    };
  }

  function refreshLinkedBBoxes(page) {
    if (!page || !Array.isArray(page.objects)) return;
    const pCtx = getPlaneContext(null, page);
    for (let i = 0; i < page.objects.length; i++) {
      const o = page.objects[i];
      if (o.type === 'graph' && o.kind !== 'plane') {
        page.objects[i] = { ...o, bbox: computeBBox(o, page, pCtx) };
      }
    }
  }

  function distToSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    if (l2 === 0) return Math.hypot(px - x1, py - y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function clipLineToBox(A, B, C, dom) {
    const pts = [];
    if (Math.abs(B) > 1e-9) {
      const yAtMin = (-C - A * dom.xMin) / B;
      if (yAtMin >= dom.yMin - 1e-5 && yAtMin <= dom.yMax + 1e-5) pts.push({ mx: dom.xMin, my: yAtMin });
      const yAtMax = (-C - A * dom.xMax) / B;
      if (yAtMax >= dom.yMin - 1e-5 && yAtMax <= dom.yMax + 1e-5) pts.push({ mx: dom.xMax, my: yAtMax });
    }
    if (Math.abs(A) > 1e-9) {
      const xAtMin = (-C - B * dom.yMin) / A;
      if (xAtMin > dom.xMin + 1e-5 && xAtMin < dom.xMax - 1e-5) pts.push({ mx: xAtMin, my: dom.yMin });
      const xAtMax = (-C - B * dom.yMax) / A;
      if (xAtMax > dom.xMin + 1e-5 && xAtMax < dom.xMax - 1e-5) pts.push({ mx: xAtMax, my: dom.yMax });
    }
    if (pts.length < 2) return null;
    // Pick two farthest endpoints
    let bestA = pts[0], bestB = pts[1], bestD = -1;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const d = Math.hypot(pts[j].mx - pts[i].mx, pts[j].my - pts[i].my);
        if (d > bestD) { bestD = d; bestA = pts[i]; bestB = pts[j]; }
      }
    }
    return bestD > 1e-5 ? [bestA, bestB] : null;
  }

  function hitTest(obj, wx, wy, tol = 8, page = null) {
    if (obj.visible === false) return false;
    const pCtx = getPlaneContext(obj, page);

    if (obj.kind === 'plane') {
      const hw = obj.width * 0.5;
      const hh = obj.height * 0.5;
      return wx >= obj.cx - hw - tol && wx <= obj.cx + hw + tol && wy >= obj.cy - hh - tol && wy <= obj.cy + hh + tol;
    }

    if (obj.kind === 'plot-point') {
      const w = mathToWorld(obj.mx, obj.my, pCtx);
      return Math.hypot(wx - w.x, wy - w.y) <= tol + Math.max(10, (obj.size || 5) * 2);
    }

    if (obj.kind === 'line-graph') {
      const p = obj.parsed || parseLinearEquation(obj.equation);
      if (!p.ok) return false;
      const dom = getPlaneDomainBounds(pCtx);
      const clipped = clipLineToBox(p.A, p.B, p.C, dom);
      if (!clipped) return false;
      const w1 = mathToWorld(clipped[0].mx, clipped[0].my, pCtx);
      const w2 = mathToWorld(clipped[1].mx, clipped[1].my, pCtx);
      return distToSeg(wx, wy, w1.x, w1.y, w2.x, w2.y) <= tol + (obj.size || 3.5);
    }

    if (obj.kind === 'function-graph') {
      const comp = compileFunctionExpr(obj.equation, obj.angleMode);
      if (!comp.ok) return false;
      const { mx, my } = worldToMath(wx, wy, pCtx);
      const dom = getPlaneDomainBounds(pCtx);
      const xMin = obj.customRange ? Math.max(dom.xMin, obj.xMin) : dom.xMin;
      const xMax = obj.customRange ? Math.min(dom.xMax, obj.xMax) : dom.xMax;
      if (mx < xMin - 0.5 || mx > xMax + 0.5) return false;
      const fy = comp.fn(mx);
      if (!Number.isFinite(fy)) return false;
      const ptW = mathToWorld(mx, fy, pCtx);
      return Math.abs(wy - ptW.y) <= tol + 10 + (obj.size || 3.5);
    }

    return false;
  }

  function translateGraphObject(obj, dx, dy, page = null) {
    if (obj.kind === 'plane') {
      const next = { ...obj, cx: obj.cx + dx, cy: obj.cy + dy };
      next.bbox = computeBBox(next);
      return next;
    }
    if (obj.kind === 'plot-point') {
      const pCtx = getPlaneContext(obj, page);
      let dmx = dx / pCtx.pxPerUnitX;
      let dmy = -dy / pCtx.pxPerUnitY;
      let nextMx = Number((obj.mx + dmx).toFixed(2));
      let nextMy = Number((obj.my + dmy).toFixed(2));
      const next = { ...obj, mx: nextMx, my: nextMy };
      next.bbox = computeBBox(next, page, pCtx);
      return next;
    }
    // Line / Function graphs are anchored mathematically to their coordinate plane;
    // if no plane exists on the page, shift their fallback origin
    if (!findActivePlane(page)) {
      const next = {
        ...obj,
        originX: (obj.originX ?? 500) + dx,
        originY: (obj.originY ?? 320) + dy
      };
      next.bbox = computeBBox(next, page);
      return next;
    }
    return obj;
  }

  function getEditHandles(obj, zoom = 1) {
    if (obj.kind !== 'plane') return [];
    const hw = obj.width * 0.5;
    const hh = obj.height * 0.5;
    return [
      { kind: 'plane-resize', x: obj.cx + hw, y: obj.cy + hh, color: '#fbbf24' }
    ];
  }

  function hitTestHandle(obj, wx, wy, zoom = 1) {
    if (!obj || obj.type !== 'graph') return null;
    const tol = 16 / Math.max(0.25, zoom);
    for (const h of getEditHandles(obj, zoom)) {
      if (Math.hypot(wx - h.x, wy - h.y) <= tol) return h;
    }
    return null;
  }

  function applyHandleDrag(origObj, handle, wx, wy) {
    if (origObj.kind === 'plane' && handle.kind === 'plane-resize') {
      const next = {
        ...origObj,
        width: clamp(Math.round(Math.abs(wx - origObj.cx) * 2), 220, 2200),
        height: clamp(Math.round(Math.abs(wy - origObj.cy) * 2), 180, 1600)
      };
      next.bbox = computeBBox(next);
      return next;
    }
    return origObj;
  }

  /* ------------------------------------------------------------------------
     Graph Sampling & Discontinuity-Safe Polyline Segments
     ------------------------------------------------------------------------ */

  function sampleFunctionSegments(compFn, dom, xStart, xEnd, samplesCount) {
    const segments = [];
    let current = [];
    const ySpan = Math.max(1, dom.yMax - dom.yMin);
    const clipMinY = dom.yMin - ySpan * 0.05;
    const clipMaxY = dom.yMax + ySpan * 0.05;
    const jumpLimit = ySpan * 0.65;

    let prevX = null;
    let prevY = null;

    const pushGap = () => {
      if (current.length >= 2) segments.push(current);
      current = [];
    };

    for (let i = 0; i <= samplesCount; i++) {
      const t = i / samplesCount;
      const x = xStart + (xEnd - xStart) * t;
      const y = compFn(x);

      if (!Number.isFinite(y)) {
        pushGap();
        prevX = x;
        prevY = null;
        continue;
      }

      const inBounds = y >= clipMinY && y <= clipMaxY;
      // Detect vertical asymptotes & violent sign flips across undefined poles (1/x, tan(x))
      const hugeJump = prevY !== null && (Math.abs(y - prevY) > jumpLimit || (y * prevY < 0 && Math.abs(y - prevY) > ySpan * 0.35));

      if (hugeJump) {
        pushGap();
      }

      if (inBounds) {
        // If re-entering frame smoothly from out of bounds without asymptote jump, clip entry point cleanly
        if (!hugeJump && prevY !== null && (prevY < clipMinY || prevY > clipMaxY) && current.length === 0) {
          const edgeY = prevY < clipMinY ? dom.yMin : dom.yMax;
          const denom = y - prevY;
          const frac = Math.abs(denom) > 1e-9 ? clamp((edgeY - prevY) / denom, 0, 1) : 0;
          current.push({ mx: prevX + (x - prevX) * frac, my: edgeY });
        }
        current.push({ mx: x, my: y });
      } else {
        // Leaving bounds smoothly -> clip exit point to frame border
        if (!hugeJump && prevY !== null && prevY >= clipMinY && prevY <= clipMaxY && current.length > 0) {
          const edgeY = y < clipMinY ? dom.yMin : dom.yMax;
          const denom = y - prevY;
          const frac = Math.abs(denom) > 1e-9 ? clamp((edgeY - prevY) / denom, 0, 1) : 1;
          current.push({ mx: prevX + (x - prevX) * frac, my: edgeY });
        }
        pushGap();
      }

      prevX = x;
      prevY = y;
    }

    pushGap();
    return segments;
  }

  /* ------------------------------------------------------------------------
     Canvas Rendering (Respects Zoom, Pan, Clip & Grid Scale)
     ------------------------------------------------------------------------ */

  function renderPlane(ctx, plane, mode) {
    if (plane.visible === false) return;
    const isDark = mode !== 'whiteboard';
    const hw = plane.width * 0.5;
    const hh = plane.height * 0.5;
    const left = plane.cx - hw;
    const top = plane.cy - hh;
    const dom = getPlaneDomainBounds(plane);

    const bgTint = isDark ? 'rgba(10, 26, 19, 0.45)' : 'rgba(241, 245, 249, 0.6)';
    const gridMajor = plane.gridColor || (isDark ? 'rgba(148, 163, 184, 0.24)' : 'rgba(100, 116, 139, 0.26)');
    const gridMinor = plane.gridColor ? 'rgba(148, 163, 184, 0.10)' : (isDark ? 'rgba(148, 163, 184, 0.10)' : 'rgba(148, 163, 184, 0.13)');
    const axisCol = plane.axisColor || (isDark ? '#e2e8f0' : '#1e293b');
    const lblCol = isDark ? 'rgba(226, 232, 240, 0.85)' : '#334155';

    ctx.save();
    // Plane background frame
    ctx.fillStyle = bgTint;
    ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.35)' : 'rgba(100, 116, 139, 0.4)';
    ctx.lineWidth = 1.4;
    ctx.fillRect(left, top, plane.width, plane.height);
    ctx.strokeRect(left, top, plane.width, plane.height);

    ctx.beginPath();
    ctx.rect(left, top, plane.width, plane.height);
    ctx.clip();

    const stepX = plane.unitStepX || 1;
    const stepY = plane.unitStepY || 1;
    const minor = Math.max(1, plane.minorDivisions || 2);

    if (plane.showGrid !== false) {
      // Minor grid lines
      if (minor > 1) {
        const mStepX = stepX / minor;
        const mStepY = stepY / minor;
        ctx.strokeStyle = gridMinor;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let mx = Math.ceil(dom.xMin / mStepX) * mStepX; mx <= dom.xMax + 1e-6; mx += mStepX) {
          const wx = plane.cx + mx * plane.pxPerUnitX;
          ctx.moveTo(wx, top);
          ctx.lineTo(wx, top + plane.height);
        }
        for (let my = Math.ceil(dom.yMin / mStepY) * mStepY; my <= dom.yMax + 1e-6; my += mStepY) {
          const wy = plane.cy - my * plane.pxPerUnitY;
          ctx.moveTo(left, wy);
          ctx.lineTo(left + plane.width, wy);
        }
        ctx.stroke();
      }

      // Major grid lines
      ctx.strokeStyle = gridMajor;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      for (let mx = Math.ceil(dom.xMin / stepX) * stepX; mx <= dom.xMax + 1e-6; mx += stepX) {
        const wx = plane.cx + mx * plane.pxPerUnitX;
        ctx.moveTo(wx, top);
        ctx.lineTo(wx, top + plane.height);
      }
      for (let my = Math.ceil(dom.yMin / stepY) * stepY; my <= dom.yMax + 1e-6; my += stepY) {
        const wy = plane.cy - my * plane.pxPerUnitY;
        ctx.moveTo(left, wy);
        ctx.lineTo(left + plane.width, wy);
      }
      ctx.stroke();
    }

    // Main X & Y Axes
    ctx.strokeStyle = axisCol;
    ctx.fillStyle = axisCol;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left + 4, plane.cy);
    ctx.lineTo(left + plane.width - 4, plane.cy);
    ctx.moveTo(plane.cx, top + 4);
    ctx.lineTo(plane.cx, top + plane.height - 4);
    ctx.stroke();

    // Axis Arrowheads (+X, -X, +Y, -Y)
    const drawTriArrow = (x, y, ang) => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - Math.cos(ang - 0.45) * 9, y - Math.sin(ang - 0.45) * 9);
      ctx.lineTo(x - Math.cos(ang + 0.45) * 9, y - Math.sin(ang + 0.45) * 9);
      ctx.closePath();
      ctx.fill();
    };
    drawTriArrow(left + plane.width - 2, plane.cy, 0);
    drawTriArrow(left + 2, plane.cy, Math.PI);
    drawTriArrow(plane.cx, top + 2, -Math.PI * 0.5);
    drawTriArrow(plane.cx, top + plane.height - 2, Math.PI * 0.5);

    // Axis labels X, Y, O
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillStyle = axisCol;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText('X', left + plane.width - 10, plane.cy - 8);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('Y', plane.cx + 10, top + 8);

    if (plane.showLabels !== false) {
      ctx.font = '600 10.5px system-ui, sans-serif';
      ctx.fillStyle = lblCol;
      // Origin (0,0)
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText('0', plane.cx - 5, plane.cy + 4);

      const fmtNum = (n) => Number(n.toFixed(2)).toString();
      // X numbers
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let mx = Math.ceil(dom.xMin / stepX) * stepX; mx <= dom.xMax - 0.2 * stepX; mx += stepX) {
        if (Math.abs(mx) < 1e-6) continue;
        const wx = plane.cx + mx * plane.pxPerUnitX;
        if (wx < left + 16 || wx > left + plane.width - 18) continue;
        ctx.fillText(fmtNum(mx), wx, plane.cy + 5);
      }

      // Y numbers
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (let my = Math.ceil(dom.yMin / stepY) * stepY; my <= dom.yMax - 0.2 * stepY; my += stepY) {
        if (Math.abs(my) < 1e-6) continue;
        const wy = plane.cy - my * plane.pxPerUnitY;
        if (wy < top + 14 || wy > top + plane.height - 14) continue;
        ctx.fillText(fmtNum(my), plane.cx - 6, wy);
      }
    }

    if (plane.showQuadrants) {
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillStyle = isDark ? 'rgba(56, 189, 248, 0.35)' : 'rgba(14, 116, 144, 0.32)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('I', plane.cx + hw * 0.5, plane.cy - hh * 0.5);
      ctx.fillText('II', plane.cx - hw * 0.5, plane.cy - hh * 0.5);
      ctx.fillText('III', plane.cx - hw * 0.5, plane.cy + hh * 0.5);
      ctx.fillText('IV', plane.cx + hw * 0.5, plane.cy + hh * 0.5);
    }

    ctx.restore();
  }

  function renderGraphObject(ctx, obj, mode, page = null) {
    if (obj.visible === false) return;
    if (obj.kind === 'plane') {
      renderPlane(ctx, obj, mode);
      return;
    }

    const pCtx = getPlaneContext(obj, page);
    const color = SmartBoard.Canvas.resolveInkColor(obj.color, obj.adaptiveInk, mode);
    const size = Math.max(1.5, obj.size || 3.5);
    const op = obj.opacity ?? 1;

    ctx.save();
    ctx.globalAlpha = op;

    if (obj.kind === 'plot-point') {
      const w = mathToWorld(obj.mx, obj.my, pCtx);
      // Faint guide projections onto axes when within plane bounds
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = color;
      ctx.globalAlpha = op * 0.35;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(w.x, w.y);
      ctx.lineTo(w.x, pCtx.cy);
      ctx.moveTo(w.x, w.y);
      ctx.lineTo(pCtx.cx, w.y);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(w.x, w.y, Math.max(4.5, size * 1.25), 0, TAU);
      ctx.fill();
      ctx.strokeStyle = mode === 'whiteboard' ? '#ffffff' : '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      if (obj.showLabels !== false) {
        const text = `${obj.label ? obj.label + ' ' : ''}(${Number(obj.mx.toFixed(2))}, ${Number(obj.my.toFixed(2))})`;
        ctx.font = '600 12px system-ui, sans-serif';
        ctx.fillStyle = mode === 'whiteboard' ? 'rgba(255,255,255,0.88)' : 'rgba(13,28,22,0.86)';
        const tw = ctx.measureText(text).width + 8;
        ctx.fillRect(w.x + 8, w.y - 22, tw, 18);
        ctx.fillStyle = color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, w.x + 12, w.y - 13);
      }
      ctx.restore();
      return;
    }

    // Clip plotted graphs inside the coordinate frame cleanly
    const hw = pCtx.width * 0.5;
    const hh = pCtx.height * 0.5;
    ctx.beginPath();
    ctx.rect(pCtx.cx - hw, pCtx.cy - hh, pCtx.width, pCtx.height);
    ctx.clip();

    const dom = getPlaneDomainBounds(pCtx);

    if (obj.kind === 'line-graph') {
      const p = obj.parsed || parseLinearEquation(obj.equation);
      if (p.ok) {
        const clipped = clipLineToBox(p.A, p.B, p.C, dom);
        if (clipped) {
          const w1 = mathToWorld(clipped[0].mx, clipped[0].my, pCtx);
          const w2 = mathToWorld(clipped[1].mx, clipped[1].my, pCtx);
          ctx.strokeStyle = color;
          ctx.lineWidth = size;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(w1.x, w1.y);
          ctx.lineTo(w2.x, w2.y);
          ctx.stroke();

          if (obj.showLabels !== false) {
            const mx = (w1.x + w2.x) * 0.5;
            const my = (w1.y + w2.y) * 0.5 - 12;
            ctx.font = '600 12px system-ui, sans-serif';
            ctx.fillStyle = mode === 'whiteboard' ? 'rgba(255,255,255,0.9)' : 'rgba(13,28,22,0.88)';
            const tw = ctx.measureText(obj.equation).width + 8;
            ctx.fillRect(mx - tw * 0.5, my - 9, tw, 18);
            ctx.fillStyle = color;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(obj.equation, mx, my);
          }
        }
      }
      ctx.restore();
      return;
    }

    if (obj.kind === 'function-graph') {
      const comp = compileFunctionExpr(obj.equation, obj.angleMode);
      if (comp.ok) {
        const xStart = obj.customRange ? Math.max(dom.xMin, obj.xMin) : dom.xMin;
        const xEnd = obj.customRange ? Math.min(dom.xMax, obj.xMax) : dom.xMax;
        if (xEnd > xStart) {
          const samplesCount = Math.max(480, Math.round(pCtx.width * 1.5));
          const segs = sampleFunctionSegments(comp.fn, dom, xStart, xEnd, samplesCount);
          ctx.strokeStyle = color;
          ctx.lineWidth = size;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          for (const seg of segs) {
            ctx.beginPath();
            const first = mathToWorld(seg[0].mx, seg[0].my, pCtx);
            ctx.moveTo(first.x, first.y);
            for (let k = 1; k < seg.length; k++) {
              const pt = mathToWorld(seg[k].mx, seg[k].my, pCtx);
              ctx.lineTo(pt.x, pt.y);
            }
            ctx.stroke();
          }

          if (obj.showLabels !== false && segs.length > 0) {
            const sampleSeg = segs[Math.floor(segs.length * 0.5)];
            const midPt = sampleSeg[Math.min(sampleSeg.length - 1, Math.floor(sampleSeg.length * 0.7))];
            const lblW = mathToWorld(midPt.mx, midPt.my, pCtx);
            ctx.font = '600 12px system-ui, sans-serif';
            const lbl = obj.angleMode === 'deg' && /(sin|cos|tan)/i.test(obj.equation) ? `${obj.equation} [deg]` : obj.equation;
            const tw = ctx.measureText(lbl).width + 8;
            ctx.fillStyle = mode === 'whiteboard' ? 'rgba(255,255,255,0.9)' : 'rgba(13,28,22,0.88)';
            ctx.fillRect(lblW.x - tw * 0.5, lblW.y - 22, tw, 18);
            ctx.fillStyle = color;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(lbl, lblW.x, lblW.y - 13);
          }
        }
      }
      ctx.restore();
      return;
    }

    ctx.restore();
  }

  function renderSelectionHandles(ctx, obj, zoom) {
    const handles = getEditHandles(obj, zoom);
    if (handles.length === 0) return;
    const inv = 1 / Math.max(0.25, zoom);
    const r = 7 * inv;
    ctx.save();
    for (const h of handles) {
      ctx.beginPath();
      ctx.arc(h.x, h.y, r, 0, TAU);
      ctx.fillStyle = h.color || '#fbbf24';
      ctx.fill();
      ctx.lineWidth = 1.8 * inv;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ------------------------------------------------------------------------
     Graph Analysis Engine (Intercepts, Two-Point Metrics & Intersections)
     ------------------------------------------------------------------------ */

  function refineRootBisection(fn, a, b) {
    let lo = a;
    let hi = b;
    let flo = fn(lo);
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) * 0.5;
      const fmid = fn(mid);
      if (!Number.isFinite(fmid)) return null;
      if (Math.abs(fmid) < 1e-8) return mid;
      if (flo * fmid <= 0) {
        hi = mid;
      } else {
        lo = mid;
        flo = fmid;
      }
    }
    return (lo + hi) * 0.5;
  }

  function findFunctionZeros(fn, xMin, xMax, ySpan) {
    const roots = [];
    const steps = 400;
    let px = xMin;
    let py = fn(px);

    const addRoot = (xr) => {
      if (!Number.isFinite(xr)) return;
      if (roots.some((existing) => Math.abs(existing - xr) < 1e-3)) return;
      roots.push(Number(xr.toFixed(3)));
    };

    for (let i = 1; i <= steps; i++) {
      const x = xMin + ((xMax - xMin) * i) / steps;
      const y = fn(x);
      if (Number.isFinite(py) && Number.isFinite(y)) {
        const jump = Math.abs(y - py);
        if (Math.abs(y) < 1e-5) addRoot(x);
        else if (py * y < 0 && jump < ySpan * 0.6) {
          addRoot(refineRootBisection(fn, px, x));
        }
      }
      px = x;
      py = y;
    }
    return roots;
  }

  function evalGraphYAtX(gObj, x) {
    if (gObj.kind === 'line-graph') {
      const p = gObj.parsed || parseLinearEquation(gObj.equation);
      if (!p.ok || p.isVertical) return NaN;
      return (-p.C - p.A * x) / p.B;
    }
    if (gObj.kind === 'function-graph') {
      const comp = compileFunctionExpr(gObj.equation, gObj.angleMode);
      return comp.ok ? comp.fn(x) : NaN;
    }
    return NaN;
  }

  function analyzePage(page, selectedId = null) {
    const objects = page?.objects || [];
    const pCtx = getPlaneContext(null, page);
    const dom = getPlaneDomainBounds(pCtx);
    const ySpan = dom.yMax - dom.yMin;

    const points = objects.filter((o) => o.type === 'graph' && o.kind === 'plot-point' && o.visible !== false);
    const graphs = objects.filter((o) => o.type === 'graph' && (o.kind === 'line-graph' || o.kind === 'function-graph') && o.visible !== false);
    const sel = objects.find((o) => o.id === selectedId);

    const selectedPoint = sel && sel.kind === 'plot-point' ? { label: sel.label || 'P', mx: sel.mx, my: sel.my } : null;

    // Two-point analysis (use last 2 points, or selected + neighbor)
    let twoPoint = null;
    if (points.length >= 2) {
      const p1 = points[points.length - 2];
      const p2 = points[points.length - 1];
      const dx = p2.mx - p1.mx;
      const dy = p2.my - p1.my;
      twoPoint = {
        p1: { mx: p1.mx, my: p1.my },
        p2: { mx: p2.mx, my: p2.my },
        slope: Math.abs(dx) < 1e-9 ? null : Number((dy / dx).toFixed(4)),
        distance: Number(Math.hypot(dx, dy).toFixed(4)),
        midpoint: {
          mx: Number(((p1.mx + p2.mx) * 0.5).toFixed(4)),
          my: Number(((p1.my + p2.my) * 0.5).toFixed(4))
        }
      };
    }

    // Intercepts for active selected graph or most recent graph
    const targetGraph = (sel && (sel.kind === 'line-graph' || sel.kind === 'function-graph'))
      ? sel
      : graphs[graphs.length - 1] || null;

    let intercepts = null;
    if (targetGraph) {
      if (targetGraph.kind === 'line-graph') {
        const p = targetGraph.parsed || parseLinearEquation(targetGraph.equation);
        intercepts = {
          equation: targetGraph.equation,
          xIntercepts: p.xIntercept !== null ? [Number(p.xIntercept.toFixed(3))] : [],
          yIntercept: p.yIntercept !== null ? Number(p.yIntercept.toFixed(3)) : null,
          slope: p.slope !== null ? Number(p.slope.toFixed(3)) : null
        };
      } else {
        const comp = compileFunctionExpr(targetGraph.equation, targetGraph.angleMode);
        if (comp.ok) {
          const x0 = targetGraph.customRange ? Math.max(dom.xMin, targetGraph.xMin) : dom.xMin;
          const x1 = targetGraph.customRange ? Math.min(dom.xMax, targetGraph.xMax) : dom.xMax;
          const y0 = comp.fn(0);
          intercepts = {
            equation: targetGraph.equation,
            xIntercepts: findFunctionZeros(comp.fn, x0, x1, ySpan),
            yIntercept: Number.isFinite(y0) ? Number(y0.toFixed(3)) : null,
            slope: null
          };
        }
      }
    }

    // Pairwise graph intersections (across visible graph pairs)
    const intersections = [];
    for (let i = 0; i < graphs.length; i++) {
      for (let j = i + 1; j < graphs.length; j++) {
        const g1 = graphs[i];
        const g2 = graphs[j];
        if (g1.kind === 'line-graph' && g2.kind === 'line-graph') {
          const p1 = g1.parsed || parseLinearEquation(g1.equation);
          const p2 = g2.parsed || parseLinearEquation(g2.equation);
          const det = p1.A * p2.B - p2.A * p1.B;
          if (Math.abs(det) > 1e-8) {
            const ix = (p1.B * p2.C - p2.B * p1.C) / det;
            const iy = (p2.A * p1.C - p1.A * p2.C) / det;
            if (Number.isFinite(ix) && Number.isFinite(iy)) {
              intersections.push({ mx: Number(ix.toFixed(3)), my: Number(iy.toFixed(3)), between: [g1.equation, g2.equation] });
            }
          }
        } else {
          // Handle vertical line x = k vs another graph directly
          const vert = [g1, g2].find((g) => g.kind === 'line-graph' && (g.parsed || parseLinearEquation(g.equation)).isVertical);
          const other = vert === g1 ? g2 : g1;
          if (vert) {
            const pv = vert.parsed || parseLinearEquation(vert.equation);
            const xv = pv.xIntercept;
            const yv = evalGraphYAtX(other, xv);
            if (Number.isFinite(yv)) {
              intersections.push({ mx: Number(xv.toFixed(3)), my: Number(yv.toFixed(3)), between: [g1.equation, g2.equation] });
            }
          } else {
            const xs = findFunctionZeros((x) => evalGraphYAtX(g1, x) - evalGraphYAtX(g2, x), dom.xMin, dom.xMax, ySpan);
            for (const ix of xs) {
              const iy = evalGraphYAtX(g1, ix);
              if (Number.isFinite(iy) && Math.abs(iy) <= Math.max(Math.abs(dom.yMin), Math.abs(dom.yMax)) * 1.5) {
                intersections.push({ mx: ix, my: Number(iy.toFixed(3)), between: [g1.equation, g2.equation] });
              }
            }
          }
        }
      }
    }

    return {
      pointCount: points.length,
      graphCount: graphs.length,
      selectedPoint,
      twoPoint,
      intercepts,
      intersections
    };
  }

  SmartBoard.Graphing = {
    compileFunctionExpr,
    parseLinearEquation,
    createPlane,
    findActivePlane,
    getPlaneContext,
    mathToWorld,
    worldToMath,
    snapMathCoords,
    getPlaneDomainBounds,
    createPlotPoint,
    createLineGraph,
    createFunctionGraph,
    computeBBox,
    refreshLinkedBBoxes,
    hitTest,
    translateGraphObject,
    getEditHandles,
    hitTestHandle,
    applyHandleDrag,
    sampleFunctionSegments,
    clipLineToBox,
    renderGraphObject,
    renderSelectionHandles,
    analyzePage
  };
})(window);
