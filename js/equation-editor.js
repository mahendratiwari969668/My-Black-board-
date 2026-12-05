/* ==========================================================================
   SmartBoard – Phase 4: Mathematical Symbols & Equation Editor Module
   Searchable Symbol Palette (7 Categories), Fraction Editor, Powers/Indices,
   Roots/Radicals, Live Preview, Compact Math Keyboard & Board Placement
   ========================================================================== */

(function (global) {
  'use strict';

  const SmartBoard = (global.SmartBoard = global.SmartBoard || {});

  const SYMBOL_CATALOG = [
    // Greek Letters
    { sym: 'α', ins: 'α', cat: 'greek', name: 'alpha' },
    { sym: 'β', ins: 'β', cat: 'greek', name: 'beta' },
    { sym: 'γ', ins: 'γ', cat: 'greek', name: 'gamma' },
    { sym: 'δ', ins: 'δ', cat: 'greek', name: 'delta' },
    { sym: 'ε', ins: 'ε', cat: 'greek', name: 'epsilon' },
    { sym: 'θ', ins: 'θ', cat: 'greek', name: 'theta angle' },
    { sym: 'λ', ins: 'λ', cat: 'greek', name: 'lambda wavelength' },
    { sym: 'μ', ins: 'μ', cat: 'greek', name: 'mu micro mean' },
    { sym: 'π', ins: 'π', cat: 'greek', name: 'pi circle' },
    { sym: 'ρ', ins: 'ρ', cat: 'greek', name: 'rho density' },
    { sym: 'σ', ins: 'σ', cat: 'greek', name: 'sigma std dev' },
    { sym: 'φ', ins: 'φ', cat: 'greek', name: 'phi golden' },
    { sym: 'ω', ins: 'ω', cat: 'greek', name: 'omega frequency' },
    { sym: 'Δ', ins: 'Δ', cat: 'greek', name: 'Delta change' },
    { sym: 'Ω', ins: 'Ω', cat: 'greek', name: 'Omega ohm' },

    // Arithmetic & Comparison
    { sym: '+', ins: '+', cat: 'arith', name: 'plus add' },
    { sym: '−', ins: '−', cat: 'arith', name: 'minus subtract' },
    { sym: '×', ins: '×', cat: 'arith', name: 'times multiply' },
    { sym: '÷', ins: '÷', cat: 'arith', name: 'divide' },
    { sym: '±', ins: '±', cat: 'arith', name: 'plus minus' },
    { sym: '∓', ins: '∓', cat: 'arith', name: 'minus plus' },
    { sym: '=', ins: '=', cat: 'arith', name: 'equals' },
    { sym: '≠', ins: '≠', cat: 'arith', name: 'not equal' },
    { sym: '≈', ins: '≈', cat: 'arith', name: 'approx approximate' },
    { sym: '<', ins: '<', cat: 'arith', name: 'less than' },
    { sym: '>', ins: '>', cat: 'arith', name: 'greater than' },
    { sym: '≤', ins: '≤', cat: 'arith', name: 'less equal' },
    { sym: '≥', ins: '≥', cat: 'arith', name: 'greater equal' },
    { sym: '∝', ins: '∝', cat: 'arith', name: 'proportional' },

    // Algebra
    { sym: 'x²', ins: 'x^{2}', cat: 'algebra', name: 'x squared power' },
    { sym: 'x³', ins: 'x^{3}', cat: 'algebra', name: 'x cubed power' },
    { sym: 'xⁿ', ins: 'x^{n}', cat: 'algebra', name: 'x power n exponent' },
    { sym: '√x', ins: '\\sqrt{x}', cat: 'algebra', name: 'square root radical' },
    { sym: '∛x', ins: '\\sqrt[3]{x}', cat: 'algebra', name: 'cube root radical' },
    { sym: '|x|', ins: '|x|', cat: 'algebra', name: 'absolute value' },
    { sym: '∞', ins: '∞', cat: 'algebra', name: 'infinity' },
    { sym: '%', ins: '%', cat: 'algebra', name: 'percent' },

    // Calculus
    { sym: '∫', ins: '\\int_{a}^{b} ', cat: 'calculus', name: 'integral' },
    { sym: '∬', ins: '∬ ', cat: 'calculus', name: 'double integral' },
    { sym: '∮', ins: '∮ ', cat: 'calculus', name: 'contour integral' },
    { sym: '∑', ins: '\\sum_{i=1}^{n} ', cat: 'calculus', name: 'summation sigma' },
    { sym: '∏', ins: '\\prod_{k=1}^{n} ', cat: 'calculus', name: 'product pi' },
    { sym: '∂', ins: '∂', cat: 'calculus', name: 'partial derivative' },
    { sym: '∇', ins: '∇', cat: 'calculus', name: 'nabla gradient del' },
    { sym: 'lim', ins: '\\lim_{x \\to 0} ', cat: 'calculus', name: 'limit approach' },
    { sym: 'dx', ins: 'dx', cat: 'calculus', name: 'differential dx' },
    { sym: 'dy', ins: 'dy', cat: 'calculus', name: 'differential dy' },

    // Set Theory & Logic
    { sym: '∈', ins: '∈', cat: 'sets', name: 'element in member' },
    { sym: '∉', ins: '∉', cat: 'sets', name: 'not in member' },
    { sym: '⊂', ins: '⊂', cat: 'sets', name: 'subset proper' },
    { sym: '⊆', ins: '⊆', cat: 'sets', name: 'subset equal' },
    { sym: '∪', ins: '∪', cat: 'sets', name: 'union' },
    { sym: '∩', ins: '∩', cat: 'sets', name: 'intersection' },
    { sym: '∅', ins: '∅', cat: 'sets', name: 'empty set null' },
    { sym: '∀', ins: '∀', cat: 'sets', name: 'for all universal' },
    { sym: '∃', ins: '∃', cat: 'sets', name: 'exists existential' },
    { sym: '⇒', ins: '⇒', cat: 'sets', name: 'implies rightarrow' },
    { sym: '⇔', ins: '⇔', cat: 'sets', name: 'iff equivalent' },

    // Geometry
    { sym: '∠', ins: '∠', cat: 'geom', name: 'angle' },
    { sym: '⊥', ins: '⊥', cat: 'geom', name: 'perpendicular' },
    { sym: '∥', ins: '∥', cat: 'geom', name: 'parallel' },
    { sym: '△', ins: '△', cat: 'geom', name: 'triangle' },
    { sym: '○', ins: '○', cat: 'geom', name: 'circle' },
    { sym: '°', ins: '°', cat: 'geom', name: 'degree' },
    { sym: 'π', ins: 'π', cat: 'geom', name: 'pi constant' },

    // Statistics & Probability
    { sym: 'x̄', ins: 'x̄', cat: 'stats', name: 'x bar sample mean' },
    { sym: 'μ', ins: 'μ', cat: 'stats', name: 'mu population mean' },
    { sym: 'σ', ins: 'σ', cat: 'stats', name: 'sigma std deviation' },
    { sym: 'σ²', ins: 'σ^{2}', cat: 'stats', name: 'sigma squared variance' },
    { sym: 'P(A)', ins: 'P(A)', cat: 'stats', name: 'probability event' },
    { sym: 'P(A|B)', ins: 'P(A|B)', cat: 'stats', name: 'conditional probability' },
    { sym: 'Σ', ins: 'Σ', cat: 'stats', name: 'capital sigma sum' }
  ];

  const MATH_KEYPAD_KEYS = [
    { label: '( )', ins: '()', sel: [1, 1], title: 'Parentheses' },
    { label: '[ ]', ins: '[]', sel: [1, 1], title: 'Brackets' },
    { label: '|x|', ins: '|x|', sel: [1, 2], title: 'Absolute value' },
    { label: 'a/b', ins: '\\frac{a}{b}', sel: [6, 7], title: 'Fraction' },
    { label: '√', ins: '\\sqrt{x}', sel: [6, 7], title: 'Square root' },
    { label: '∛', ins: '\\sqrt[3]{x}', sel: [9, 10], title: 'Cube root' },
    { label: 'ⁿ√', ins: '\\sqrt[n]{x}', sel: [6, 7], title: 'Nth root' },
    { label: 'xᵃ', ins: '^{n}', sel: [2, 3], title: 'Superscript' },
    { label: 'xᵢ', ins: '_{n}', sel: [2, 3], title: 'Subscript' },
    { label: '∑', ins: '\\sum_{i=1}^{n} ', title: 'Summation' },
    { label: '∫', ins: '\\int_{a}^{b} ', title: 'Integral' },
    { label: 'lim', ins: '\\lim_{x \\to 0} ', title: 'Limit' },
    { label: '=', ins: ' = ', title: 'Equals' },
    { label: '≠', ins: ' ≠ ', title: 'Not equal' },
    { label: '≤', ins: ' ≤ ', title: 'Less or equal' },
    { label: '≥', ins: ' ≥ ', title: 'Greater or equal' },
    { label: '±', ins: ' ± ', title: 'Plus minus' },
    { label: 'π', ins: 'π', title: 'Pi' },
    { label: '+', ins: ' + ', title: 'Plus' },
    { label: '−', ins: ' − ', title: 'Minus' },
    { label: '×', ins: '×', title: 'Multiply' },
    { label: '÷', ins: '÷', title: 'Divide' },
    { label: '←', action: 'left', title: 'Move cursor left' },
    { label: '→', action: 'right', title: 'Move cursor right' },
    { label: '⌫', action: 'backspace', title: 'Backspace' }
  ];

  let callbacks = {};
  let activeCategory = 'all';
  let lastFocusedField = null;

  const dom = {};

  function getTargetInput() {
    if (SmartBoard.TextTools.isEditing()) {
      return document.getElementById('text-editor-input');
    }
    if (lastFocusedField && document.body.contains(lastFocusedField)) {
      return lastFocusedField;
    }
    return dom.eqInput;
  }

  function insertTextAtActiveTarget(snippet, selStart = null, selEnd = null) {
    const target = getTargetInput();
    if (!target) return;
    SmartBoard.TextTools.insertIntoField(target, snippet, selStart, selEnd);
    renderLivePreview();
  }

  function renderSymbolGrid() {
    if (!dom.symbolGrid) return;
    const query = String(dom.symbolSearch?.value || '').trim().toLowerCase();
    dom.symbolGrid.innerHTML = '';

    const filtered = SYMBOL_CATALOG.filter((item) => {
      const catMatch = activeCategory === 'all' || item.cat === activeCategory;
      if (!catMatch) return false;
      if (!query) return true;
      return (
        item.sym.toLowerCase().includes(query) ||
        item.ins.toLowerCase().includes(query) ||
        item.name.toLowerCase().includes(query) ||
        item.cat.toLowerCase().includes(query)
      );
    });

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'eq-sym-empty';
      empty.textContent = 'No matching symbols';
      dom.symbolGrid.appendChild(empty);
      return;
    }

    for (const item of filtered) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'eq-sym-btn';
      btn.textContent = item.sym;
      btn.title = `${item.name} (${item.sym})`;
      btn.dataset.symCat = item.cat;
      btn.addEventListener('pointerdown', (e) => e.preventDefault());
      btn.addEventListener('click', () => {
        insertTextAtActiveTarget(item.ins);
      });
      dom.symbolGrid.appendChild(btn);
    }
  }

  function renderKeypad() {
    if (!dom.keypad) return;
    dom.keypad.innerHTML = '';
    for (const k of MATH_KEYPAD_KEYS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'eq-key-btn';
      btn.textContent = k.label;
      btn.title = k.title;
      btn.addEventListener('pointerdown', (e) => e.preventDefault());
      btn.addEventListener('click', () => {
        const target = getTargetInput();
        if (!target) return;
        if (k.action === 'left' || k.action === 'right') {
          const cur = target.selectionStart ?? 0;
          const next = Math.max(0, Math.min(target.value.length, cur + (k.action === 'left' ? -1 : 1)));
          target.focus();
          target.setSelectionRange(next, next);
        } else if (k.action === 'backspace') {
          const s = target.selectionStart ?? 0;
          const ePos = target.selectionEnd ?? 0;
          const v = target.value;
          if (s !== ePos) {
            target.value = v.slice(0, s) + v.slice(ePos);
            target.focus();
            target.setSelectionRange(s, s);
          } else if (s > 0) {
            target.value = v.slice(0, s - 1) + v.slice(s);
            target.focus();
            target.setSelectionRange(s - 1, s - 1);
          }
          renderLivePreview();
        } else {
          insertTextAtActiveTarget(k.ins, k.sel?.[0] ?? null, k.sel?.[1] ?? null);
        }
      });
      dom.keypad.appendChild(btn);
    }
  }

  function renderLivePreview() {
    if (!dom.previewCanvas || !dom.eqInput) return;
    const page = callbacks.getPage ? callbacks.getPage() : null;
    const color = page?.mode === 'whiteboard' ? '#0f172a' : '#f1f5f9';
    SmartBoard.TextTools.renderMathExpressionToCanvas(dom.previewCanvas, dom.eqInput.value, {
      fallbackWidth: 310,
      height: 58,
      fontSize: 19,
      bold: false,
      italic: false,
      color
    });
  }

  function placeOrUpdateEquation() {
    if (!dom.eqInput) return;
    const raw = dom.eqInput.value.trim();
    if (!raw) return;

    // If inline text editor is active, sync back directly
    if (SmartBoard.TextTools.isEditing()) {
      const inlineEl = document.getElementById('text-editor-input');
      inlineEl.value = raw;
      SmartBoard.TextTools.commitEditor();
      return;
    }

    const page = callbacks.getPage();
    const selId = callbacks.getSelectedObjectId ? callbacks.getSelectedObjectId() : null;
    const selObj = selId ? (page?.objects || []).find((o) => o.id === selId) : null;
    const fontSize = Number(dom.fontSize?.value || 28);

    if (selObj && selObj.type === 'text') {
      const updated = SmartBoard.TextTools.createTextObject(raw, selObj.x, selObj.y, {
        id: selObj.id,
        fontSize,
        bold: selObj.bold,
        italic: selObj.italic,
        color: selObj.color,
        adaptiveInk: selObj.adaptiveInk,
        isEquation: true
      });
      callbacks.updateObject(updated);
    } else {
      const vp = SmartBoard.Canvas.getViewportSize();
      const center = SmartBoard.Canvas.screenToWorld(vp.width * 0.42, vp.height * 0.45, page.camera);
      const prefs = callbacks.getPrefs();
      const resolved = SmartBoard.Canvas.resolveInkColor(prefs.color, prefs.adaptiveInk, page.mode);
      const created = SmartBoard.TextTools.createTextObject(raw, center.x, center.y, {
        fontSize,
        bold: Boolean(prefs.bold),
        italic: Boolean(prefs.italic),
        color: resolved,
        adaptiveInk: Boolean(prefs.adaptiveInk),
        isEquation: true
      });
      callbacks.commitObject(created);
      if (callbacks.setSelectedObjectId) callbacks.setSelectedObjectId(created.id);
    }

    if (callbacks.closePopovers) callbacks.closePopovers();
    SmartBoard.Canvas.requestRender();
  }

  function syncWithSelection() {
    if (!dom.eqInput || !dom.placeBtn) return;
    const page = callbacks.getPage ? callbacks.getPage() : null;
    const selId = callbacks.getSelectedObjectId ? callbacks.getSelectedObjectId() : null;
    const selObj = selId ? (page?.objects || []).find((o) => o.id === selId) : null;
    if (selObj && selObj.type === 'text') {
      dom.eqInput.value = selObj.text || '';
      if (dom.fontSize) dom.fontSize.value = String(selObj.fontSize || 28);
      dom.placeBtn.textContent = 'Update Selected';
    } else {
      dom.placeBtn.textContent = 'Place on Board';
    }
    renderLivePreview();
  }

  function buildFractionFromInputs() {
    const num = (dom.fracNum?.value || 'a').trim() || 'a';
    const den = (dom.fracDen?.value || 'b').trim() || 'b';
    return `\\frac{${num}}{${den}}`;
  }

  function buildScriptFromInputs() {
    const base = dom.powBase?.value ?? 'x';
    const sub = (dom.powSub?.value || '').trim();
    const sup = (dom.powSup?.value || '').trim();
    let out = base;
    if (sub) out += `_{${sub}}`;
    if (sup) out += `^{${sup}}`;
    return out;
  }

  function buildRootFromInputs() {
    const idx = (dom.rootIndex?.value || '').trim();
    const body = (dom.rootBody?.value || 'x').trim() || 'x';
    if (!idx || idx === '2') return `\\sqrt{${body}}`;
    return `\\sqrt[${idx}]{${body}}`;
  }

  function init(cb) {
    callbacks = cb || {};
    dom.eqInput = document.getElementById('eq-editor-input');
    dom.previewCanvas = document.getElementById('eq-live-preview');
    dom.fontSize = document.getElementById('eq-font-size');
    dom.placeBtn = document.getElementById('btn-eq-place');
    dom.clearBtn = document.getElementById('btn-eq-clear');
    dom.symbolSearch = document.getElementById('eq-symbol-search');
    dom.symbolGrid = document.getElementById('eq-symbol-palette-grid');
    dom.catTabs = document.querySelectorAll('.eq-cat-tab');
    dom.keypad = document.getElementById('eq-compact-keypad');

    dom.fracNum = document.getElementById('frac-num-input');
    dom.fracDen = document.getElementById('frac-den-input');
    dom.btnNestNum = document.getElementById('btn-frac-nest-num');
    dom.btnNestDen = document.getElementById('btn-frac-nest-den');
    dom.btnInsertFrac = document.getElementById('btn-insert-fraction');

    dom.powBase = document.getElementById('pow-base-input');
    dom.powSub = document.getElementById('pow-sub-input');
    dom.powSup = document.getElementById('pow-sup-input');
    dom.btnInsertScript = document.getElementById('btn-insert-script');

    dom.rootIndex = document.getElementById('root-index-input');
    dom.rootBody = document.getElementById('root-body-input');
    dom.btnInsertRoot = document.getElementById('btn-insert-root');

    lastFocusedField = dom.eqInput;
    [dom.eqInput, dom.fracNum, dom.fracDen, dom.powBase, dom.powSub, dom.powSup, dom.rootIndex, dom.rootBody].forEach((el) => {
      if (el) {
        el.addEventListener('focus', () => {
          lastFocusedField = el;
        });
      }
    });

    dom.catTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        activeCategory = tab.dataset.symCat || 'all';
        dom.catTabs.forEach((t) => {
          const active = t === tab;
          t.classList.toggle('active', active);
          t.setAttribute('aria-pressed', String(active));
        });
        renderSymbolGrid();
      });
    });

    if (dom.symbolSearch) {
      dom.symbolSearch.addEventListener('input', renderSymbolGrid);
    }

    if (dom.eqInput) {
      dom.eqInput.addEventListener('input', renderLivePreview);
    }

    // Visual Fraction Editor keyboard navigation & nesting
    if (dom.fracNum && dom.fracDen) {
      dom.fracNum.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || (e.key === 'Enter' && !e.shiftKey)) {
          e.preventDefault();
          dom.fracDen.focus();
          dom.fracDen.select();
        }
      });
      dom.fracDen.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          dom.fracNum.focus();
          dom.fracNum.select();
        } else if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          if (dom.btnInsertFrac) dom.btnInsertFrac.click();
        }
      });
    }
    if (dom.btnNestNum && dom.fracNum) {
      dom.btnNestNum.addEventListener('click', () => {
        SmartBoard.TextTools.insertIntoField(dom.fracNum, '\\frac{c}{d}', 6, 7);
      });
    }
    if (dom.btnNestDen && dom.fracDen) {
      dom.btnNestDen.addEventListener('click', () => {
        SmartBoard.TextTools.insertIntoField(dom.fracDen, '\\frac{c}{d}', 6, 7);
      });
    }
    if (dom.btnInsertFrac) {
      dom.btnInsertFrac.addEventListener('pointerdown', (e) => e.preventDefault());
      dom.btnInsertFrac.addEventListener('click', () => {
        lastFocusedField = dom.eqInput;
        insertTextAtActiveTarget(buildFractionFromInputs());
      });
    }

    // Powers & Indices quick buttons & custom insert
    document.querySelectorAll('[data-script-preset]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => e.preventDefault());
      btn.addEventListener('click', () => {
        lastFocusedField = dom.eqInput;
        insertTextAtActiveTarget(btn.dataset.scriptPreset);
      });
    });
    if (dom.btnInsertScript) {
      dom.btnInsertScript.addEventListener('pointerdown', (e) => e.preventDefault());
      dom.btnInsertScript.addEventListener('click', () => {
        lastFocusedField = dom.eqInput;
        insertTextAtActiveTarget(buildScriptFromInputs());
      });
    }

    // Roots & Radicals quick buttons & custom insert
    document.querySelectorAll('[data-root-preset]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => e.preventDefault());
      btn.addEventListener('click', () => {
        lastFocusedField = dom.eqInput;
        insertTextAtActiveTarget(btn.dataset.rootPreset);
      });
    });
    if (dom.btnInsertRoot) {
      dom.btnInsertRoot.addEventListener('pointerdown', (e) => e.preventDefault());
      dom.btnInsertRoot.addEventListener('click', () => {
        lastFocusedField = dom.eqInput;
        insertTextAtActiveTarget(buildRootFromInputs());
      });
    }

    if (dom.placeBtn) {
      dom.placeBtn.addEventListener('click', placeOrUpdateEquation);
    }
    if (dom.clearBtn && dom.eqInput) {
      dom.clearBtn.addEventListener('click', () => {
        dom.eqInput.value = '';
        dom.eqInput.focus();
        renderLivePreview();
      });
    }

    // Adjust mobile popover bottom-sheet height cleanly when virtual keyboard resizes visualViewport
    if (global.visualViewport) {
      global.visualViewport.addEventListener('resize', () => {
        const panel = document.getElementById('popover-instruments');
        if (panel && !panel.classList.contains('hidden')) {
          panel.style.maxHeight = `${Math.max(220, Math.round(global.visualViewport.height - 16))}px`;
          renderLivePreview();
        }
      });
    }

    renderSymbolGrid();
    renderKeypad();
    renderLivePreview();
  }

  SmartBoard.EquationEditor = {
    init,
    SYMBOL_CATALOG,
    renderSymbolGrid,
    renderLivePreview,
    syncWithSelection,
    placeOrUpdateEquation,
    insertTextAtActiveTarget
  };
})(window);
