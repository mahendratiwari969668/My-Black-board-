/* ==========================================================================
   SmartBoard – Text & Mathematics Notation Engine (Parser, Renderer & Editor)
   ========================================================================== */

(function (global) {
  'use strict';

  const SmartBoard = (global.SmartBoard = global.SmartBoard || {});

  const MATH_SYMBOLS = [
    '+', '−', '×', '÷', '±', '∓', '=', '≠', '≈', '≡',
    '<', '>', '≤', '≥', '∞', 'π', 'θ', 'α', 'β', 'γ',
    'δ', 'ε', 'λ', 'μ', 'ρ', 'σ', 'φ', 'ω', 'Δ', 'Σ',
    'Ω', '∫', '∑', '∏', '∂', '√', '∛', '∇', '∈', '∉',
    '⊂', '⊆', '∪', '∩', '∀', '∃', '→', '⇒', '⇔', '∴',
    '°', '′', '″', '²', '³', 'ⁿ'
  ];

  const LATEX_MACRO_MAP = {
    '\\pm': '±',
    '\\mp': '∓',
    '\\times': '×',
    '\\div': '÷',
    '\\cdot': '·',
    '\\neq': '≠',
    '\\ne': '≠',
    '\\approx': '≈',
    '\\equiv': '≡',
    '\\leq': '≤',
    '\\le': '≤',
    '\\geq': '≥',
    '\\ge': '≥',
    '\\propto': '∝',
    '\\infty': '∞',
    '\\pi': 'π',
    '\\theta': 'θ',
    '\\alpha': 'α',
    '\\beta': 'β',
    '\\gamma': 'γ',
    '\\delta': 'δ',
    '\\epsilon': 'ε',
    '\\lambda': 'λ',
    '\\mu': 'μ',
    '\\rho': 'ρ',
    '\\sigma': 'σ',
    '\\phi': 'φ',
    '\\omega': 'ω',
    '\\Delta': 'Δ',
    '\\Sigma': 'Σ',
    '\\Omega': 'Ω',
    '\\int': '∫',
    '\\iint': '∬',
    '\\oint': '∮',
    '\\sum': '∑',
    '\\prod': '∏',
    '\\partial': '∂',
    '\\nabla': '∇',
    '\\in': '∈',
    '\\notin': '∉',
    '\\subset': '⊂',
    '\\subseteq': '⊆',
    '\\cup': '∪',
    '\\cap': '∩',
    '\\emptyset': '∅',
    '\\forall': '∀',
    '\\exists': '∃',
    '\\rightarrow': '→',
    '\\to': '→',
    '\\Rightarrow': '⇒',
    '\\Leftrightarrow': '⇔',
    '\\therefore': '∴',
    '\\angle': '∠',
    '\\perp': '⊥',
    '\\parallel': '∥',
    '\\triangle': '△',
    '\\circ': '○',
    '\\degree': '°',
    '\\,': ' '
  };

  const BIG_OPS = {
    '\\sum': '∑',
    '\\prod': '∏',
    '\\int': '∫',
    '\\iint': '∬',
    '\\oint': '∮',
    '\\lim': 'lim',
    '∑': '∑',
    '∏': '∏',
    '∫': '∫',
    '∬': '∬',
    '∮': '∮'
  };

  let callbacks = {};
  let editingState = null; // { mode: 'new'|'edit', id: string|null, worldX, worldY, adaptiveInk }

  // DOM refs
  let overlayEl = null;
  let inputEl = null;
  let fontSizeEl = null;
  let boldBtn = null;
  let italicBtn = null;
  let colorInputEl = null;
  let colorSwatchEl = null;
  let mathToggleBtn = null;
  let mathPanelEl = null;
  let mathGridEl = null;
  let mathPreviewCanvas = null;
  let deleteBtn = null;
  let doneBtn = null;
  let cancelBtn = null;

  /* ------------------------------------------------------------------------
     Math Expression Parser -> AST
     Supports: \frac{num}{den}, \sqrt{expr}, √(expr), ^{sup}, _{sub}, macros
     ------------------------------------------------------------------------ */

  function readDelimitedGroup(str, idx, openCh, closeCh) {
    if (idx >= str.length || str[idx] !== openCh) return null;
    let depth = 0;
    const start = idx + 1;
    for (let i = idx; i < str.length; i++) {
      if (str[i] === openCh) depth++;
      else if (str[i] === closeCh) {
        depth--;
        if (depth === 0) {
          return { content: str.slice(start, i), nextIdx: i + 1 };
        }
      }
    }
    return { content: str.slice(start), nextIdx: str.length };
  }

  function readBracedGroup(str, idx) {
    return readDelimitedGroup(str, idx, '{', '}');
  }

  function readParenGroup(str, idx) {
    return readDelimitedGroup(str, idx, '(', ')');
  }

  function readBracketGroup(str, idx) {
    return readDelimitedGroup(str, idx, '[', ']');
  }

  function parseMathLine(str) {
    const nodes = [];
    let i = 0;
    let textBuf = '';

    const flushText = () => {
      if (textBuf.length > 0) {
        nodes.push({ type: 'text', value: textBuf });
        textBuf = '';
      }
    };

    while (i < str.length) {
      // Check \frac{num}{den}
      if (str.startsWith('\\frac', i)) {
        const afterCmd = i + 5;
        let p = afterCmd;
        while (p < str.length && str[p] === ' ') p++;
        const numGroup = readBracedGroup(str, p);
        if (numGroup) {
          let p2 = numGroup.nextIdx;
          while (p2 < str.length && str[p2] === ' ') p2++;
          const denGroup = readBracedGroup(str, p2);
          if (denGroup) {
            flushText();
            nodes.push({
              type: 'frac',
              num: parseMathLine(numGroup.content),
              den: parseMathLine(denGroup.content)
            });
            i = denGroup.nextIdx;
            continue;
          }
        }
      }

      // Check \sqrt[n]{expr}, \sqrt{expr}, √(expr), ∛(expr), √x, ∛x
      if (str.startsWith('\\sqrt', i) || str[i] === '√' || str[i] === '∛') {
        const isCube = str[i] === '∛';
        const cmdLen = str.startsWith('\\sqrt', i) ? 5 : 1;
        let p = i + cmdLen;
        while (p < str.length && str[p] === ' ') p++;
        let rootIndex = isCube ? [{ type: 'text', value: '3' }] : null;
        if (!isCube) {
          const idxGrp = readBracketGroup(str, p);
          if (idxGrp) {
            rootIndex = parseMathLine(idxGrp.content);
            p = idxGrp.nextIdx;
            while (p < str.length && str[p] === ' ') p++;
          }
        }
        const braceGrp = readBracedGroup(str, p) || readParenGroup(str, p);
        if (braceGrp) {
          flushText();
          nodes.push({
            type: 'sqrt',
            index: rootIndex,
            body: parseMathLine(braceGrp.content)
          });
          i = braceGrp.nextIdx;
          continue;
        } else if (p < str.length && str[p] !== ' ') {
          flushText();
          nodes.push({
            type: 'sqrt',
            index: rootIndex,
            body: [{ type: 'text', value: str[p] }]
          });
          i = p + 1;
          continue;
        }
      }

      // Check Big Operators: \sum, \prod, \int, \iint, \oint, \lim (or bare lim_{...}) with optional _{lower} / ^{upper}
      let bigMatch = null;
      if (str[i] === '\\') {
        const m = str.slice(i).match(/^(\\(?:sum|prod|iint|oint|int|lim))(?![A-Za-z])/);
        if (m) bigMatch = { len: m[1].length, op: BIG_OPS[m[1]] };
      } else if (BIG_OPS[str[i]]) {
        bigMatch = { len: 1, op: BIG_OPS[str[i]] };
      } else if (str.startsWith('lim', i) && (i === 0 || !/[A-Za-z]/.test(str[i - 1])) && str.slice(i + 3).match(/^\s*[_^]/)) {
        bigMatch = { len: 3, op: 'lim' };
      }
      if (bigMatch) {
        let p = i + bigMatch.len;
        let lower = null;
        let upper = null;
        for (let pass = 0; pass < 2; pass++) {
          while (p < str.length && str[p] === ' ') p++;
          if (str[p] === '_' || str[p] === '^') {
            const isSup = str[p] === '^';
            const grp = readBracedGroup(str, p + 1);
            const content = grp ? grp.content : (str[p + 1] || '');
            p = grp ? grp.nextIdx : p + 2;
            const parsed = parseMathLine(content);
            if (isSup) upper = parsed;
            else lower = parsed;
          }
        }
        if (lower || upper || bigMatch.op === 'lim' || str[i] === '\\') {
          flushText();
          nodes.push({ type: 'bigop', op: bigMatch.op, lower, upper });
          i = p;
          continue;
        }
      }

      // Check LaTeX symbol macros like \pm, \pi, \int
      if (str[i] === '\\') {
        const macroMatch = str.slice(i).match(/^(\\[A-Za-z]+|\\,)/);
        if (macroMatch) {
          const macro = macroMatch[1];
          if (LATEX_MACRO_MAP[macro]) {
            textBuf += LATEX_MACRO_MAP[macro];
            i += macro.length;
            continue;
          }
        }
      }

      // Superscript / Subscript: ^{...} or _{...} or ^x / _x
      if ((str[i] === '^' || str[i] === '_') && i + 1 < str.length) {
        const isSup = str[i] === '^';
        const grp = readBracedGroup(str, i + 1);
        const contentStr = grp ? grp.content : str[i + 1];
        const nextIdx = grp ? grp.nextIdx : i + 2;
        const scriptNodes = parseMathLine(contentStr);

        // Attach to previous node or last char of textBuf
        if (textBuf.length > 0) {
          const baseChar = textBuf.slice(-1);
          textBuf = textBuf.slice(0, -1);
          flushText();
          nodes.push({
            type: 'script',
            base: { type: 'text', value: baseChar },
            sup: isSup ? scriptNodes : null,
            sub: !isSup ? scriptNodes : null
          });
        } else if (nodes.length > 0) {
          const prev = nodes[nodes.length - 1];
          if (prev.type === 'script') {
            if (isSup) prev.sup = scriptNodes;
            else prev.sub = scriptNodes;
          } else {
            nodes[nodes.length - 1] = {
              type: 'script',
              base: prev,
              sup: isSup ? scriptNodes : null,
              sub: !isSup ? scriptNodes : null
            };
          }
        } else {
          nodes.push({
            type: 'script',
            base: { type: 'text', value: '' },
            sup: isSup ? scriptNodes : null,
            sub: !isSup ? scriptNodes : null
          });
        }
        i = nextIdx;
        continue;
      }

      textBuf += str[i];
      i++;
    }

    flushText();
    return nodes;
  }

  function makeFont(fontSize, bold, italic) {
    const style = italic ? 'italic ' : '';
    const weight = bold ? '700 ' : '500 ';
    return `${style}${weight}${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif`;
  }

  function measureNodes(ctx, nodes, fontSize, bold, italic) {
    let width = 0;
    let ascent = fontSize * 0.82;
    let descent = fontSize * 0.24;

    for (let i = 0; i < nodes.length; i++) {
      const m = measureNode(ctx, nodes[i], fontSize, bold, italic);
      width += m.width;
      if (m.ascent > ascent) ascent = m.ascent;
      if (m.descent > descent) descent = m.descent;
    }

    return { width, ascent, descent, height: ascent + descent };
  }

  function measureNode(ctx, node, fontSize, bold, italic) {
    if (node.type === 'text') {
      ctx.font = makeFont(fontSize, bold, italic);
      const w = ctx.measureText(node.value).width;
      return {
        width: w,
        ascent: fontSize * 0.82,
        descent: fontSize * 0.24
      };
    }

    if (node.type === 'frac') {
      const childSize = Math.max(9, fontSize * 0.72);
      const numM = measureNodes(ctx, node.num, childSize, bold, italic);
      const denM = measureNodes(ctx, node.den, childSize, bold, italic);
      const padX = fontSize * 0.28;
      const gapY = Math.max(2, fontSize * 0.14);
      const barAxis = fontSize * 0.30; // height above baseline
      return {
        width: Math.max(numM.width, denM.width) + padX,
        ascent: barAxis + gapY + numM.ascent + numM.descent,
        descent: Math.max(fontSize * 0.24, (denM.ascent + denM.descent + gapY) - barAxis),
        numM,
        denM,
        childSize
      };
    }

    if (node.type === 'sqrt') {
      const bodyM = measureNodes(ctx, node.body, fontSize, bold, italic);
      const indexSize = Math.max(8, fontSize * 0.50);
      const indexM = node.index ? measureNodes(ctx, node.index, indexSize, bold, italic) : null;
      const radW = Math.max(fontSize * 0.56, indexM ? indexM.width + fontSize * 0.34 : 0);
      const topPad = Math.max(3, fontSize * 0.22);
      const rightPad = fontSize * 0.14;
      return {
        width: radW + bodyM.width + rightPad,
        ascent: Math.max(bodyM.ascent + topPad, indexM ? fontSize * 0.45 + indexM.ascent : 0),
        descent: bodyM.descent,
        bodyM,
        indexM,
        indexSize,
        radW,
        topPad
      };
    }

    if (node.type === 'bigop') {
      const isLim = node.op === 'lim';
      const opSize = isLim ? fontSize : fontSize * 1.25;
      ctx.font = makeFont(opSize, bold, italic);
      const opW = ctx.measureText(node.op).width + fontSize * 0.16;
      const limSize = Math.max(8, fontSize * 0.58);
      const lowerM = node.lower ? measureNodes(ctx, node.lower, limSize, bold, italic) : { width: 0, ascent: 0, descent: 0, height: 0 };
      const upperM = node.upper ? measureNodes(ctx, node.upper, limSize, bold, italic) : { width: 0, ascent: 0, descent: 0, height: 0 };
      const w = Math.max(opW, lowerM.width, upperM.width) + fontSize * 0.18;
      const opAsc = isLim ? fontSize * 0.78 : fontSize * 0.92;
      const opDesc = isLim ? fontSize * 0.22 : fontSize * 0.32;
      return {
        width: w,
        ascent: opAsc + (node.upper ? upperM.height + 2 : 0),
        descent: opDesc + (node.lower ? lowerM.height + 2 : 0),
        opW,
        opSize,
        opAsc,
        opDesc,
        limSize,
        lowerM,
        upperM
      };
    }

    if (node.type === 'script') {
      const baseM = measureNode(ctx, node.base, fontSize, bold, italic);
      const scriptSize = Math.max(8, fontSize * 0.65);
      const supM = node.sup ? measureNodes(ctx, node.sup, scriptSize, bold, italic) : { width: 0, ascent: 0, descent: 0 };
      const subM = node.sub ? measureNodes(ctx, node.sub, scriptSize, bold, italic) : { width: 0, ascent: 0, descent: 0 };
      const extraW = Math.max(supM.width, subM.width);
      const supAscent = node.sup ? fontSize * 0.36 + supM.ascent : 0;
      const subDescent = node.sub ? fontSize * 0.18 + subM.descent : 0;
      return {
        width: baseM.width + extraW,
        ascent: Math.max(baseM.ascent, supAscent),
        descent: Math.max(baseM.descent, subDescent),
        baseM,
        supM,
        subM,
        scriptSize
      };
    }

    return { width: 0, ascent: fontSize * 0.8, descent: fontSize * 0.2 };
  }

  function drawNodes(ctx, nodes, x, baselineY, fontSize, bold, italic, color) {
    let cursorX = x;
    for (let i = 0; i < nodes.length; i++) {
      cursorX += drawNode(ctx, nodes[i], cursorX, baselineY, fontSize, bold, italic, color);
    }
    return cursorX - x;
  }

  function drawNode(ctx, node, x, baselineY, fontSize, bold, italic, color) {
    if (node.type === 'text') {
      ctx.font = makeFont(fontSize, bold, italic);
      ctx.fillStyle = color;
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(node.value, x, baselineY);
      return ctx.measureText(node.value).width;
    }

    if (node.type === 'frac') {
      const m = measureNode(ctx, node, fontSize, bold, italic);
      const barY = baselineY - fontSize * 0.30;
      const gapY = Math.max(2, fontSize * 0.14);
      const numX = x + (m.width - m.numM.width) / 2;
      const denX = x + (m.width - m.denM.width) / 2;
      const numBaseline = barY - gapY - m.numM.descent;
      const denBaseline = barY + gapY + m.denM.ascent;

      drawNodes(ctx, node.num, numX, numBaseline, m.childSize, bold, italic, color);
      drawNodes(ctx, node.den, denX, denBaseline, m.childSize, bold, italic, color);

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.2, fontSize * 0.068);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + fontSize * 0.06, barY);
      ctx.lineTo(x + m.width - fontSize * 0.06, barY);
      ctx.stroke();
      ctx.restore();

      return m.width;
    }

    if (node.type === 'sqrt') {
      const m = measureNode(ctx, node, fontSize, bold, italic);
      const topY = baselineY - m.ascent + Math.max(1, fontSize * 0.06);
      const bottomY = baselineY + m.descent * 0.45;
      const midY = (topY + bottomY) * 0.54;
      const radLeft = x + m.radW - fontSize * 0.56;
      const x0 = Math.max(x + 1, radLeft + fontSize * 0.05);
      const x1 = radLeft + fontSize * 0.17;
      const x2 = radLeft + fontSize * 0.31;
      const x3 = x + m.radW * 0.96;
      const x4 = x + m.width - fontSize * 0.04;

      if (node.index && m.indexM) {
        drawNodes(ctx, node.index, x + 1, midY - fontSize * 0.16, m.indexSize, bold, italic, color);
      }

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.3, fontSize * 0.07);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, midY);
      ctx.lineTo(x1, midY - fontSize * 0.04);
      ctx.lineTo(x2, bottomY);
      ctx.lineTo(x3, topY);
      ctx.lineTo(x4, topY);
      ctx.stroke();
      ctx.restore();

      drawNodes(ctx, node.body, x + m.radW, baselineY, fontSize, bold, italic, color);
      return m.width;
    }

    if (node.type === 'bigop') {
      const m = measureNode(ctx, node, fontSize, bold, italic);
      const centerX = x + m.width * 0.5;
      ctx.save();
      ctx.font = makeFont(m.opSize, bold, italic);
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(node.op, centerX, baselineY);
      ctx.restore();

      if (node.upper) {
        const uy = baselineY - m.opAsc - m.upperM.descent - 2;
        drawNodes(ctx, node.upper, centerX - m.upperM.width * 0.5, uy, m.limSize, bold, italic, color);
      }
      if (node.lower) {
        const ly = baselineY + m.opDesc + m.lowerM.ascent + 2;
        drawNodes(ctx, node.lower, centerX - m.lowerM.width * 0.5, ly, m.limSize, bold, italic, color);
      }
      return m.width;
    }

    if (node.type === 'script') {
      const m = measureNode(ctx, node, fontSize, bold, italic);
      drawNode(ctx, node.base, x, baselineY, fontSize, bold, italic, color);
      const sx = x + m.baseM.width;
      if (node.sup) {
        drawNodes(ctx, node.sup, sx, baselineY - fontSize * 0.36, m.scriptSize, bold, italic, color);
      }
      if (node.sub) {
        drawNodes(ctx, node.sub, sx, baselineY + fontSize * 0.18, m.scriptSize, bold, italic, color);
      }
      return m.width;
    }

    return 0;
  }

  function measureTextBlock(ctx, textObj) {
    const lines = String(textObj.text || '').split('\n');
    const fontSize = Number(textObj.fontSize || 26);
    const bold = Boolean(textObj.bold);
    const italic = Boolean(textObj.italic);
    const lineGap = fontSize * 0.35;

    let maxW = 24;
    let totalH = 0;

    for (let i = 0; i < lines.length; i++) {
      const ast = parseMathLine(lines[i]);
      const m = measureNodes(ctx, ast, fontSize, bold, italic);
      if (m.width > maxW) maxW = m.width;
      totalH += m.height;
      if (i < lines.length - 1) totalH += lineGap;
    }

    return {
      width: maxW,
      height: Math.max(fontSize * 1.1, totalH)
    };
  }

  function computeBBox(ctx, textObj) {
    const size = measureTextBlock(ctx, textObj);
    textObj.textWidth = size.width;
    textObj.textHeight = size.height;
    const minX = textObj.x;
    const minY = textObj.y;
    const maxX = textObj.x + size.width;
    const maxY = textObj.y + size.height;
    const rot = textObj.rotation || 0;
    if (!rot) {
      return { minX, minY, maxX, maxY };
    }
    const cx = minX + size.width * 0.5;
    const cy = minY + size.height * 0.5;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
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
    return { minX: rMinX, minY: rMinY, maxX: rMaxX, maxY: rMaxY };
  }

  function renderTextObject(ctx, textObj, mode) {
    const lines = String(textObj.text || '').split('\n');
    const fontSize = Number(textObj.fontSize || 26);
    const bold = Boolean(textObj.bold);
    const italic = Boolean(textObj.italic);
    const color = SmartBoard.Canvas.resolveInkColor(textObj.color, textObj.adaptiveInk, mode);
    const lineGap = fontSize * 0.35;

    ctx.save();
    ctx.globalAlpha = textObj.opacity ?? 1;
    if (textObj.rotation) {
      const size = measureTextBlock(ctx, textObj);
      const cx = textObj.x + size.width * 0.5;
      const cy = textObj.y + size.height * 0.5;
      ctx.translate(cx, cy);
      ctx.rotate(textObj.rotation);
      ctx.translate(-cx, -cy);
    }

    let cursorY = textObj.y;
    for (let i = 0; i < lines.length; i++) {
      const ast = parseMathLine(lines[i]);
      const m = measureNodes(ctx, ast, fontSize, bold, italic);
      const baselineY = cursorY + m.ascent;
      drawNodes(ctx, ast, textObj.x, baselineY, fontSize, bold, italic, color);
      cursorY += m.height + lineGap;
    }

    ctx.restore();
  }

  /* ------------------------------------------------------------------------
     Inline Text & Math Editor UI
     ------------------------------------------------------------------------ */

  function renderMathExpressionToCanvas(canvasEl, rawText, opts = {}) {
    if (!canvasEl) return;
    const pCtx = canvasEl.getContext('2d');
    const dpr = Math.min(global.devicePixelRatio || 1, 2);
    const cssW = canvasEl.clientWidth || opts.fallbackWidth || 300;
    const cssH = opts.height || 54;
    if (canvasEl.width !== Math.round(cssW * dpr) || canvasEl.height !== Math.round(cssH * dpr)) {
      canvasEl.width = Math.round(cssW * dpr);
      canvasEl.height = Math.round(cssH * dpr);
    }

    pCtx.save();
    pCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pCtx.clearRect(0, 0, cssW, cssH);

    const lines = String(rawText || '').split('\n');
    const previewSize = opts.fontSize || 19;
    const bold = Boolean(opts.bold);
    const italic = Boolean(opts.italic);
    const color = opts.color || '#f1f5f9';
    const firstLine = lines[0] || '\\frac{a}{b} + \\sqrt{x}';
    const ast = parseMathLine(firstLine);
    const m = measureNodes(pCtx, ast, previewSize, bold, italic);
    const scale = m.width > cssW - 16 ? (cssW - 16) / m.width : 1;
    const fitH = m.height * scale > cssH - 8 ? Math.min(scale, (cssH - 8) / Math.max(1, m.height)) : scale;
    pCtx.translate(8, 0);
    pCtx.scale(fitH, fitH);
    const baseline = (cssH / fitH) * 0.54 + (m.ascent - m.descent) * 0.35;
    drawNodes(pCtx, ast, 0, baseline, previewSize, bold, italic, color);
    pCtx.restore();
  }

  function updatePreviewCanvas() {
    if (!mathPreviewCanvas || mathPanelEl.classList.contains('hidden')) return;
    renderMathExpressionToCanvas(mathPreviewCanvas, inputEl.value, {
      fallbackWidth: 300,
      height: 44,
      fontSize: 18,
      bold: boldBtn.classList.contains('active'),
      italic: italicBtn.classList.contains('active'),
      color: '#f1f5f9'
    });
  }

  function applyEditorTextareaStyles() {
    if (!inputEl) return;
    const size = Math.min(34, Math.max(14, Number(fontSizeEl.value) * 0.72));
    inputEl.style.fontSize = `${size}px`;
    inputEl.style.fontWeight = boldBtn.classList.contains('active') ? '700' : '400';
    inputEl.style.fontStyle = italicBtn.classList.contains('active') ? 'italic' : 'normal';
    colorSwatchEl.style.background = colorInputEl.value;
    updatePreviewCanvas();
  }

  function positionEditor(worldX, worldY) {
    const stageRect = overlayEl.parentElement.getBoundingClientRect();
    const screen = SmartBoard.Canvas.worldToScreen(worldX, worldY);
    const vv = global.visualViewport;
    const visibleBottom = vv ? Math.min(stageRect.height, (vv.offsetTop + vv.height) - stageRect.top) : stageRect.height;
    const overlayW = Math.min(440, stageRect.width - 16);
    const actualH = Math.max(150, overlayEl.offsetHeight || 200);
    const maxTop = Math.max(8, visibleBottom - actualH - 8);
    const left = Math.max(8, Math.min(screen.x, stageRect.width - overlayW - 8));
    const top = Math.max(8, Math.min(screen.y, maxTop));

    overlayEl.style.left = `${left}px`;
    overlayEl.style.top = `${top}px`;
  }

  function openEditorAt(worldX, worldY) {
    if (editingState) commitEditor();
    const prefs = callbacks.getPrefs();
    const page = callbacks.getPage();
    const resolvedColor = SmartBoard.Canvas.resolveInkColor(prefs.color, prefs.adaptiveInk, page.mode);

    editingState = {
      mode: 'new',
      id: null,
      worldX,
      worldY,
      adaptiveInk: Boolean(prefs.adaptiveInk)
    };

    inputEl.value = '';
    fontSizeEl.value = String(prefs.fontSize || 26);
    boldBtn.classList.toggle('active', Boolean(prefs.bold));
    boldBtn.setAttribute('aria-pressed', String(Boolean(prefs.bold)));
    italicBtn.classList.toggle('active', Boolean(prefs.italic));
    italicBtn.setAttribute('aria-pressed', String(Boolean(prefs.italic)));
    colorInputEl.value = resolvedColor;
    deleteBtn.classList.add('hidden');

    overlayEl.classList.remove('hidden');
    positionEditor(worldX, worldY);
    applyEditorTextareaStyles();
    setTimeout(() => inputEl.focus(), 10);
    SmartBoard.Canvas.requestRender();
  }

  function openEditorForObject(obj) {
    if (editingState && editingState.id === obj.id) return;
    if (editingState) commitEditor();

    const page = callbacks.getPage();
    const resolvedColor = SmartBoard.Canvas.resolveInkColor(obj.color, obj.adaptiveInk, page.mode);

    editingState = {
      mode: 'edit',
      id: obj.id,
      worldX: obj.x,
      worldY: obj.y,
      adaptiveInk: Boolean(obj.adaptiveInk)
    };

    inputEl.value = obj.text || '';
    fontSizeEl.value = String(obj.fontSize || 26);
    boldBtn.classList.toggle('active', Boolean(obj.bold));
    boldBtn.setAttribute('aria-pressed', String(Boolean(obj.bold)));
    italicBtn.classList.toggle('active', Boolean(obj.italic));
    italicBtn.setAttribute('aria-pressed', String(Boolean(obj.italic)));
    colorInputEl.value = resolvedColor;
    deleteBtn.classList.remove('hidden');

    overlayEl.classList.remove('hidden');
    positionEditor(obj.x, obj.y);
    applyEditorTextareaStyles();
    setTimeout(() => {
      inputEl.focus();
      inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
    }, 10);
    SmartBoard.Canvas.requestRender();
  }

  function commitEditor() {
    if (!editingState) return;
    const rawText = inputEl.value.trimEnd();
    const state = editingState;
    editingState = null;
    overlayEl.classList.add('hidden');

    if (!rawText.trim()) {
      if (state.mode === 'edit' && state.id) {
        callbacks.deleteObjectById(state.id);
      }
      SmartBoard.Canvas.requestRender();
      return;
    }

    const measureCanvas = document.createElement('canvas');
    const measureCtx = measureCanvas.getContext('2d');

    const textObj = {
      id: state.id || SmartBoard.Storage.createId('text'),
      type: 'text',
      text: rawText,
      x: state.worldX,
      y: state.worldY,
      fontSize: Number(fontSizeEl.value || 26),
      bold: boldBtn.classList.contains('active'),
      italic: italicBtn.classList.contains('active'),
      color: colorInputEl.value,
      adaptiveInk: state.adaptiveInk,
      opacity: 1,
      bbox: null
    };
    textObj.bbox = computeBBox(measureCtx, textObj);

    if (state.mode === 'edit') {
      callbacks.updateObject(textObj);
    } else {
      callbacks.commitObject(textObj);
      callbacks.setSelectedObjectId(textObj.id);
    }

    callbacks.updateTextPrefs({
      fontSize: textObj.fontSize,
      bold: textObj.bold,
      italic: textObj.italic
    });
    SmartBoard.Canvas.requestRender();
  }

  function cancelEditor() {
    if (!editingState) return;
    editingState = null;
    overlayEl.classList.add('hidden');
    SmartBoard.Canvas.requestRender();
  }

  function insertIntoField(field, snippetText, selectStartOffset = null, selectEndOffset = null) {
    if (!field) return;
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? field.value.length;
    const val = field.value || '';
    field.value = val.slice(0, start) + snippetText + val.slice(end);
    field.focus();
    if (selectStartOffset !== null && selectEndOffset !== null) {
      field.setSelectionRange(start + selectStartOffset, start + selectEndOffset);
    } else {
      const pos = start + snippetText.length;
      field.setSelectionRange(pos, pos);
    }
    field.dispatchEvent(new Event('input'));
  }

  function insertAtCursor(snippetText, selectStartOffset = null, selectEndOffset = null) {
    insertIntoField(inputEl, snippetText, selectStartOffset, selectEndOffset);
  }

  function handleSnippetInsert(kind) {
    switch (kind) {
      case 'frac':
        insertAtCursor('\\frac{a}{b}', 6, 7);
        break;
      case 'sqrt':
        insertAtCursor('\\sqrt{x}', 6, 7);
        break;
      case 'sup':
        insertAtCursor('^{2}', 2, 3);
        break;
      case 'sub':
        insertAtCursor('_{n}', 2, 3);
        break;
      case 'quad':
        insertAtCursor('x = \\frac{-b \\pm \\sqrt{b^{2} - 4ac}}{2a}');
        break;
      case 'pyth':
        insertAtCursor('a^{2} + b^{2} = c^{2}');
        break;
      case 'integral':
        insertAtCursor('\\int_{a}^{b} f(x) dx');
        break;
      default:
        break;
    }
  }

  function init(cb) {
    callbacks = cb;
    overlayEl = document.getElementById('text-editor-overlay');
    inputEl = document.getElementById('text-editor-input');
    fontSizeEl = document.getElementById('text-font-size');
    boldBtn = document.getElementById('btn-text-bold');
    italicBtn = document.getElementById('btn-text-italic');
    colorInputEl = document.getElementById('text-color-input');
    colorSwatchEl = document.getElementById('text-color-swatch');
    mathToggleBtn = document.getElementById('btn-toggle-math-panel');
    mathPanelEl = document.getElementById('math-palette-panel');
    mathGridEl = document.getElementById('math-symbols-grid');
    mathPreviewCanvas = document.getElementById('math-preview-canvas');
    deleteBtn = document.getElementById('btn-text-delete');
    doneBtn = document.getElementById('btn-text-done');
    cancelBtn = document.getElementById('btn-text-cancel');

    // Populate symbol grid
    mathGridEl.innerHTML = '';
    for (const sym of MATH_SYMBOLS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'math-sym-btn';
      btn.textContent = sym;
      btn.title = `Insert ${sym}`;
      btn.addEventListener('click', () => insertAtCursor(sym));
      mathGridEl.appendChild(btn);
    }

    // Equation template builders
    mathPanelEl.querySelectorAll('.math-insert-btn').forEach((btn) => {
      btn.addEventListener('click', () => handleSnippetInsert(btn.dataset.snippet));
    });

    fontSizeEl.addEventListener('change', applyEditorTextareaStyles);
    boldBtn.addEventListener('click', () => {
      const next = !boldBtn.classList.contains('active');
      boldBtn.classList.toggle('active', next);
      boldBtn.setAttribute('aria-pressed', String(next));
      applyEditorTextareaStyles();
    });
    italicBtn.addEventListener('click', () => {
      const next = !italicBtn.classList.contains('active');
      italicBtn.classList.toggle('active', next);
      italicBtn.setAttribute('aria-pressed', String(next));
      applyEditorTextareaStyles();
    });
    colorInputEl.addEventListener('input', () => {
      if (editingState) editingState.adaptiveInk = false;
      applyEditorTextareaStyles();
    });

    mathToggleBtn.addEventListener('click', () => {
      const hidden = mathPanelEl.classList.toggle('hidden');
      mathToggleBtn.classList.toggle('active', !hidden);
      mathToggleBtn.setAttribute('aria-expanded', String(!hidden));
      updatePreviewCanvas();
    });

    inputEl.addEventListener('input', updatePreviewCanvas);
    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cancelEditor();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        commitEditor();
      }
    });

    doneBtn.addEventListener('click', commitEditor);
    cancelBtn.addEventListener('click', cancelEditor);
    deleteBtn.addEventListener('click', () => {
      if (editingState && editingState.id) {
        const idToDelete = editingState.id;
        editingState = null;
        overlayEl.classList.add('hidden');
        callbacks.deleteObjectById(idToDelete);
      } else {
        cancelEditor();
      }
    });

    // Keep text editor visible above mobile soft keyboard via visualViewport
    if (global.visualViewport) {
      global.visualViewport.addEventListener('resize', () => {
        if (editingState) {
          positionEditor(editingState.worldX, editingState.worldY);
        }
      });
    }
  }

  function createTextObject(rawText, worldX, worldY, opts = {}) {
    const measureCanvas = document.createElement('canvas');
    const measureCtx = measureCanvas.getContext('2d');
    const obj = {
      id: opts.id || SmartBoard.Storage.createId('text'),
      type: 'text',
      text: String(rawText || ''),
      x: worldX,
      y: worldY,
      fontSize: Number(opts.fontSize || 28),
      bold: Boolean(opts.bold),
      italic: Boolean(opts.italic),
      color: opts.color || '#f5f7f2',
      adaptiveInk: Boolean(opts.adaptiveInk),
      isEquation: Boolean(opts.isEquation),
      opacity: Number(opts.opacity ?? 1),
      bbox: null
    };
    obj.bbox = computeBBox(measureCtx, obj);
    return obj;
  }

  function resizeTextObject(obj, newFontSize) {
    const clamped = Math.max(12, Math.min(120, Math.round(newFontSize)));
    const measureCanvas = document.createElement('canvas');
    const measureCtx = measureCanvas.getContext('2d');
    const next = { ...obj, fontSize: clamped };
    next.bbox = computeBBox(measureCtx, next);
    return next;
  }

  SmartBoard.TextTools = {
    init,
    openEditorAt,
    openEditorForObject,
    commitEditor,
    cancelEditor,
    isEditing: () => Boolean(editingState),
    getEditingObjectId: () => (editingState ? editingState.id : null),
    renderTextObject,
    computeBBox,
    measureTextBlock,
    parseMathLine,
    renderMathExpressionToCanvas,
    insertIntoField,
    insertAtCursor,
    createTextObject,
    resizeTextObject
  };
})(window);
