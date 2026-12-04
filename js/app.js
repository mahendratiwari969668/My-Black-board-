/* ==========================================================================
   SmartBoard – Main Application Controller
   ========================================================================== */

(function (global) {
  'use strict';

  const SmartBoard = (global.SmartBoard = global.SmartBoard || {});

  const PALETTE = [
    { id: 'adaptive', label: 'Board Default Ink (Chalk White / Marker Black)', color: '#f5f7f2', adaptive: true },
    { id: 'yellow', label: 'Chalk Yellow', color: '#eab308', adaptive: false },
    { id: 'coral', label: 'Red', color: '#ef4444', adaptive: false },
    { id: 'sky', label: 'Blue', color: '#0ea5e9', adaptive: false },
    { id: 'mint', label: 'Green', color: '#22c55e', adaptive: false },
    { id: 'orange', label: 'Orange', color: '#f97316', adaptive: false },
    { id: 'violet', label: 'Violet', color: '#a855f7', adaptive: false },
    { id: 'pink', label: 'Pink', color: '#ec4899', adaptive: false },
    { id: 'teal', label: 'Teal', color: '#14b8a6', adaptive: false },
    { id: 'cobalt', label: 'Deep Blue', color: '#2563eb', adaptive: false },
    { id: 'white', label: 'Pure White', color: '#ffffff', adaptive: false },
    { id: 'black', label: 'Pure Black', color: '#111827', adaptive: false }
  ];

  const SHAPE_LABELS = {
    line: 'Line',
    arrow: 'Arrow',
    rect: 'Rectangle',
    'filled-rect': 'Filled Rect',
    circle: 'Circle',
    ellipse: 'Ellipse',
    triangle: 'Triangle',
    'freehand-shape': 'Freehand'
  };

  let board = null;
  let prefs = null;
  let selectedObjectId = null;
  const pageHistory = new Map(); // pageId -> { undoStack: [], redoStack: [] }
  let autoSaveTimer = null;
  let isDirty = false;
  let isSaving = false;
  let saveQueued = false;
  let pendingConfirmAction = null;
  let promptResolveCallback = null;
  let openPopoverId = null;
  let deferredInstallPrompt = null;
  let swRegistered = false;

  // DOM Cache
  const dom = {};

  function cacheDom() {
    dom.appShell = document.querySelector('.app-shell');
    dom.stage = document.getElementById('canvas-stage');
    dom.canvas = document.getElementById('board-canvas');

    dom.activeBoardName = document.getElementById('active-board-name');
    dom.saveBtn = document.getElementById('btn-save');
    dom.saveStatusText = document.getElementById('save-status-text');

    dom.pageIndicator = document.getElementById('page-indicator');
    dom.btnPrevPage = document.getElementById('btn-prev-page');
    dom.btnNextPage = document.getElementById('btn-next-page');
    dom.btnPages = document.getElementById('btn-pages');
    dom.btnAddPageQuick = document.getElementById('btn-add-page-quick');

    dom.btnModeBlackboard = document.getElementById('btn-mode-blackboard');
    dom.btnModeWhiteboard = document.getElementById('btn-mode-whiteboard');

    dom.btnUndo = document.getElementById('btn-undo');
    dom.btnRedo = document.getElementById('btn-redo');

    dom.btnBackground = document.getElementById('btn-background');
    dom.btnExport = document.getElementById('btn-export');
    dom.btnClear = document.getElementById('btn-clear');
    dom.btnShortcuts = document.getElementById('btn-shortcuts');
    dom.btnInstallApp = document.getElementById('btn-install-app');
    dom.btnFullscreen = document.getElementById('btn-fullscreen');
    dom.btnExitFsFloat = document.getElementById('btn-exit-fullscreen-float');
    dom.btnBoards = document.getElementById('btn-boards');

    dom.toolButtons = document.querySelectorAll('.tool-btn[data-tool]');
    dom.btnToolEraser = document.getElementById('btn-tool-eraser');
    dom.eraserShapeBadge = document.getElementById('eraser-shape-badge');
    dom.btnToolShapes = document.getElementById('btn-tool-shapes');
    dom.btnToolInstruments = document.getElementById('btn-tool-instruments');
    dom.instrumentsActiveBadge = document.getElementById('instruments-active-badge');
    dom.btnStylePopover = document.getElementById('btn-style-popover');
    dom.styleSwatchDot = document.getElementById('style-swatch-dot');
    dom.styleSizeBadge = document.getElementById('style-size-badge');

    dom.quickBrushControls = document.getElementById('quick-brush-controls');
    dom.quickSwatches = document.getElementById('quick-color-swatches');
    dom.quickCustomColor = document.getElementById('quick-custom-color');
    dom.quickSizeSlider = document.getElementById('quick-size-slider');
    dom.quickSizeValue = document.getElementById('quick-size-value');
    dom.quickOpacitySlider = document.getElementById('quick-opacity-slider');
    dom.quickOpacityValue = document.getElementById('quick-opacity-value');
    dom.quickEraserControls = document.getElementById('quick-eraser-controls');
    dom.quickEraserSizeSlider = document.getElementById('quick-eraser-size-slider');
    dom.quickEraserSizeValue = document.getElementById('quick-eraser-size-value');
    dom.quickShapeControls = document.getElementById('quick-shape-controls');
    dom.quickShapeName = document.getElementById('quick-shape-name');
    dom.quickGeometryControls = document.getElementById('quick-geometry-controls');
    dom.quickGeomName = document.getElementById('quick-geom-name');
    dom.quickGeomMeasure = document.getElementById('quick-geom-measure');
    dom.lblGeomW = document.getElementById('lbl-geom-w');
    dom.quickGeomW = document.getElementById('quick-geom-w');
    dom.wrapGeomH = document.getElementById('wrap-geom-h');
    dom.quickGeomH = document.getElementById('quick-geom-h');
    dom.wrapGeomAngle = document.getElementById('wrap-geom-angle');
    dom.quickGeomAngle = document.getElementById('quick-geom-angle');
    dom.wrapGeomArcR = document.getElementById('wrap-geom-arc-r');
    dom.quickGeomArcR = document.getElementById('quick-geom-arc-r');
    dom.wrapGeomSides = document.getElementById('wrap-geom-sides');
    dom.quickGeomSides = document.getElementById('quick-geom-sides');
    dom.geomPolySides = document.getElementById('geom-poly-sides');
    dom.btnGeomApply = document.getElementById('btn-geom-apply');
    dom.btnGeomRotate = document.getElementById('btn-geom-rotate');
    dom.btnGeomLabels = document.getElementById('btn-geom-labels');
    dom.quickInstrumentControls = document.getElementById('quick-instrument-controls');
    dom.quickInstReadout = document.getElementById('quick-inst-readout');
    dom.quickInstSliderLabel = document.getElementById('quick-inst-slider-label');
    dom.quickInstSlider = document.getElementById('quick-inst-slider');
    dom.quickInstSliderVal = document.getElementById('quick-inst-slider-val');
    dom.btnInstRotateStep = document.getElementById('btn-inst-rotate-step');
    dom.btnInstStamp = document.getElementById('btn-inst-stamp');
    dom.btnInstHideFocused = document.getElementById('btn-inst-hide-focused');
    dom.quickSelectionActions = document.getElementById('quick-selection-actions');
    dom.btnEditSelectedText = document.getElementById('btn-edit-selected-text');
    dom.btnDeleteSelected = document.getElementById('btn-delete-selected');
    dom.btnDockDelete = document.getElementById('btn-dock-delete');

    dom.popoverBackdrop = document.getElementById('popover-backdrop');
    dom.popoverStyle = document.getElementById('popover-style');
    dom.popoverSwatches = document.getElementById('popover-color-swatches');
    dom.popoverCustomColor = document.getElementById('popover-custom-color');
    dom.popoverSizeSlider = document.getElementById('popover-size-slider');
    dom.popoverSizeValue = document.getElementById('popover-size-value');
    dom.popoverOpacitySlider = document.getElementById('popover-opacity-slider');
    dom.popoverOpacityValue = document.getElementById('popover-opacity-value');
    dom.popoverEraser = document.getElementById('popover-eraser');
    dom.popoverEraserSizeSlider = document.getElementById('popover-eraser-size-slider');
    dom.popoverEraserSizeValue = document.getElementById('popover-eraser-size-value');
    dom.popoverShapes = document.getElementById('popover-shapes');
    dom.popoverInstruments = document.getElementById('popover-instruments');
    dom.popoverInstFocusedSection = document.getElementById('popover-inst-focused-section');
    dom.popoverInstTitle = document.getElementById('popover-inst-title');
    dom.popoverInstReadout = document.getElementById('popover-inst-readout');
    dom.btnPopoverInstStamp = document.getElementById('btn-popover-inst-stamp');
    dom.btnPopoverInstResetAngle = document.getElementById('btn-popover-inst-reset-angle');
    dom.btnPopoverInstHideAll = document.getElementById('btn-popover-inst-hide-all');
    dom.shapeFillColor = document.getElementById('shape-fill-color');
    dom.popoverBackgrounds = document.getElementById('popover-backgrounds');
    dom.popoverExport = document.getElementById('popover-export');

    dom.zoomReadout = document.getElementById('btn-zoom-reset');
    dom.btnZoomIn = document.getElementById('btn-zoom-in');
    dom.btnZoomOut = document.getElementById('btn-zoom-out');
    dom.btnFitScreen = document.getElementById('btn-fit-screen');

    dom.modalBackdrop = document.getElementById('modal-backdrop');
    dom.modalPages = document.getElementById('modal-pages');
    dom.pagesGrid = document.getElementById('pages-grid');
    dom.btnModalNewPage = document.getElementById('btn-modal-new-page');

    dom.modalBoards = document.getElementById('modal-boards');
    dom.boardsList = document.getElementById('boards-list');
    dom.btnNewBoard = document.getElementById('btn-new-board');

    dom.modalConfirmClear = document.getElementById('modal-confirm-clear');
    dom.modalClearTitle = document.getElementById('modal-clear-title');
    dom.confirmModalBody = document.getElementById('confirm-modal-body');
    dom.clearPageName = document.getElementById('clear-page-name');
    dom.btnConfirmClear = document.getElementById('btn-confirm-clear');

    dom.modalInstall = document.getElementById('modal-install');
    dom.pwaStatusPill = document.getElementById('pwa-status-pill');
    dom.btnPwaPrompt = document.getElementById('btn-pwa-prompt');
    dom.btnExportInstallGuide = document.getElementById('btn-export-install-guide');

    dom.modalShortcuts = document.getElementById('modal-shortcuts');
    dom.modalPrompt = document.getElementById('modal-prompt');
    dom.modalPromptTitle = document.getElementById('modal-prompt-title');
    dom.modalPromptForm = document.getElementById('modal-prompt-form');
    dom.modalPromptInput = document.getElementById('modal-prompt-input');

    dom.exportPageSelect = document.getElementById('export-page-select');
    dom.btnExportCurrentPng = document.getElementById('btn-export-current-png');
    dom.btnExportAllPdf = document.getElementById('btn-export-all-pdf');
    dom.btnExportCurrentPdf = document.getElementById('btn-export-current-pdf');
    dom.btnExportIndividualPng = document.getElementById('btn-export-individual-png');

    dom.toastContainer = document.getElementById('toast-container');
  }

  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    dom.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 180ms ease';
      setTimeout(() => toast.remove(), 200);
    }, 2400);
  }

  function getActivePageIndex() {
    if (!board || !board.pages || board.pages.length === 0) return 0;
    const idx = board.pages.findIndex((p) => p.id === board.activePageId);
    return idx >= 0 ? idx : 0;
  }

  function getActivePage() {
    if (!board || !board.pages || board.pages.length === 0) return null;
    const idx = getActivePageIndex();
    board.activePageId = board.pages[idx].id;
    return board.pages[idx];
  }

  function getHistory(pageId) {
    if (!pageHistory.has(pageId)) {
      pageHistory.set(pageId, { undoStack: [], redoStack: [] });
    }
    return pageHistory.get(pageId);
  }

  function pushUndoSnapshot() {
    const page = getActivePage();
    if (!page) return;
    const hist = getHistory(page.id);
    hist.undoStack.push(page.objects.slice());
    if (hist.undoStack.length > 100) hist.undoStack.shift();
    hist.redoStack = [];
    syncUndoRedoButtons();
  }

  function discardLastUndoSnapshot() {
    const page = getActivePage();
    if (!page) return;
    const hist = getHistory(page.id);
    hist.undoStack.pop();
    syncUndoRedoButtons();
  }

  function commitObjects(objs) {
    const page = getActivePage();
    if (!page || !Array.isArray(objs) || objs.length === 0) return;
    pushUndoSnapshot();
    for (const obj of objs) {
      page.objects.push(obj);
    }
    SmartBoard.Canvas.markInkDirty();
    scheduleAutoSave();
    syncSelectionUI();
  }

  function commitObject(obj) {
    if (obj) commitObjects([obj]);
  }

  function updateObject(updatedObj) {
    const page = getActivePage();
    if (!page) return;
    const idx = page.objects.findIndex((o) => o.id === updatedObj.id);
    if (idx === -1) return;
    pushUndoSnapshot();
    page.objects[idx] = updatedObj;
    SmartBoard.Canvas.markInkDirty();
    scheduleAutoSave();
    syncSelectionUI();
  }

  function deleteObjectById(id) {
    const page = getActivePage();
    if (!page) return;
    const idx = page.objects.findIndex((o) => o.id === id);
    if (idx === -1) return;
    pushUndoSnapshot();
    page.objects.splice(idx, 1);
    if (selectedObjectId === id) {
      selectedObjectId = null;
    }
    SmartBoard.Canvas.markInkDirty();
    scheduleAutoSave();
    syncSelectionUI();
  }

  function undo() {
    const page = getActivePage();
    if (!page) return;
    const hist = getHistory(page.id);
    if (hist.undoStack.length === 0) return;

    SmartBoard.TextTools.cancelEditor();
    hist.redoStack.push(page.objects.slice());
    page.objects = hist.undoStack.pop();
    if (selectedObjectId && !page.objects.some((o) => o.id === selectedObjectId)) {
      selectedObjectId = null;
    }
    SmartBoard.Canvas.markInkDirty();
    syncUndoRedoButtons();
    syncSelectionUI();
    scheduleAutoSave();
  }

  function redo() {
    const page = getActivePage();
    if (!page) return;
    const hist = getHistory(page.id);
    if (hist.redoStack.length === 0) return;

    SmartBoard.TextTools.cancelEditor();
    hist.undoStack.push(page.objects.slice());
    page.objects = hist.redoStack.pop();
    if (selectedObjectId && !page.objects.some((o) => o.id === selectedObjectId)) {
      selectedObjectId = null;
    }
    SmartBoard.Canvas.markInkDirty();
    syncUndoRedoButtons();
    syncSelectionUI();
    scheduleAutoSave();
  }

  /* ------------------------------------------------------------------------
     Saving & Session Management
     ------------------------------------------------------------------------ */

  function setSaveUiState(state) {
    dom.saveBtn.classList.remove('unsaved', 'saving', 'saved', 'save-error');
    if (state === 'unsaved') {
      dom.saveBtn.classList.add('unsaved');
      dom.saveStatusText.textContent = 'Unsaved';
    } else if (state === 'saving') {
      dom.saveBtn.classList.add('saving');
      dom.saveStatusText.textContent = 'Saving...';
    } else if (state === 'save-error') {
      dom.saveBtn.classList.add('save-error');
      dom.saveStatusText.textContent = 'Save Error';
    } else {
      dom.saveBtn.classList.add('saved');
      dom.saveStatusText.textContent = 'Saved';
    }
  }

  function scheduleAutoSave() {
    isDirty = true;
    setSaveUiState('unsaved');

    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => {
      saveBoardNow(false);
    }, 200);
  }

  async function saveBoardNow(showFeedback = true) {
    if (autoSaveTimer) {
      clearTimeout(autoSaveTimer);
      autoSaveTimer = null;
    }
    if (!board) return false;

    if (isSaving) {
      saveQueued = true;
      return true;
    }

    if (!isDirty && !showFeedback) {
      setSaveUiState('saved');
      return true;
    }

    isSaving = true;
    isDirty = false;
    setSaveUiState('saving');

    let succeeded = false;
    try {
      await SmartBoard.Storage.saveBoard(board);
      SmartBoard.Storage.setActiveBoardId(board.id);
      succeeded = true;
      if (!isDirty) {
        setSaveUiState('saved');
      }
      if (showFeedback) {
        showToast(`Saved "${board.name}"`, 'success');
      }
    } catch (err) {
      isDirty = true;
      setSaveUiState('save-error');
      const isQuota = err && (err.name === 'QuotaExceededError' || String(err.message).includes('quota'));
      if (showFeedback || isQuota) {
        showToast(
          isQuota
            ? 'Storage quota exceeded! Export PNG/PDF to back up your board.'
            : 'Could not save to local storage',
          'error'
        );
      }
    } finally {
      isSaving = false;
      if (saveQueued || (succeeded && isDirty)) {
        saveQueued = false;
        saveBoardNow(false);
      }
    }
    return succeeded;
  }

  /* ------------------------------------------------------------------------
     UI Synchronization
     ------------------------------------------------------------------------ */

  function syncUndoRedoButtons() {
    const page = getActivePage();
    const hist = page ? getHistory(page.id) : { undoStack: [], redoStack: [] };
    dom.btnUndo.disabled = hist.undoStack.length === 0;
    dom.btnRedo.disabled = hist.redoStack.length === 0;
  }

  function syncModeAndBackgroundUI() {
    const page = getActivePage();
    if (!page) return;
    const isBlackboard = page.mode !== 'whiteboard';

    dom.btnModeBlackboard.classList.toggle('active', isBlackboard);
    dom.btnModeBlackboard.setAttribute('aria-pressed', String(isBlackboard));
    dom.btnModeWhiteboard.classList.toggle('active', !isBlackboard);
    dom.btnModeWhiteboard.setAttribute('aria-pressed', String(!isBlackboard));

    dom.stage.style.background = isBlackboard ? '#153626' : '#fcfcfd';

    // Update adaptive default swatch appearance to match board mode
    const adaptiveHex = isBlackboard ? '#f5f7f2' : '#1a1d24';
    document.querySelectorAll('.color-swatch-btn[data-adaptive="true"]').forEach((btn) => {
      btn.style.background = adaptiveHex;
    });

    // Update active background option highlights
    dom.popoverBackgrounds.querySelectorAll('.bg-option-btn').forEach((btn) => {
      const targetMode = btn.dataset.bgMode;
      const targetPattern = btn.dataset.bgPattern;
      const active = targetMode
        ? page.mode === targetMode && page.background === targetPattern
        : page.background === targetPattern;
      btn.classList.toggle('active', active);
    });

    syncStyleUI();
  }

  function syncPageNavUI() {
    const idx = getActivePageIndex();
    const total = board.pages.length;
    const page = getActivePage();
    dom.activeBoardName.textContent = board.name;
    dom.pageIndicator.textContent = `${idx + 1} / ${total}`;
    dom.btnPrevPage.disabled = idx === 0;
    dom.btnNextPage.disabled = idx >= total - 1;
    dom.btnPages.title = `${page?.name || 'Page'} (${idx + 1} of ${total}) – Manage Pages`;

    // Sync individual page export selector
    if (dom.exportPageSelect) {
      dom.exportPageSelect.innerHTML = '';
      board.pages.forEach((p, i) => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `${i + 1}. ${p.name}`;
        if (p.id === page.id) opt.selected = true;
        dom.exportPageSelect.appendChild(opt);
      });
    }
  }

  function syncCameraUI() {
    const page = getActivePage();
    const zoomPct = Math.round(((page?.camera?.zoom) || 1) * 100);
    dom.zoomReadout.textContent = `${zoomPct}%`;
  }

  function syncToolUI() {
    const tool = prefs.tool;
    dom.toolButtons.forEach((btn) => {
      const isMatch = btn.dataset.tool === tool;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-pressed', String(isMatch));
    });

    dom.stage.classList.remove('tool-select', 'tool-pan', 'tool-text', 'tool-eraser');
    if (tool === 'select') dom.stage.classList.add('tool-select');
    else if (tool === 'pan') dom.stage.classList.add('tool-pan');
    else if (tool === 'text') dom.stage.classList.add('tool-text');
    else if (tool === 'eraser') dom.stage.classList.add('tool-eraser');

    dom.quickBrushControls.classList.toggle('hidden', tool === 'eraser');
    dom.quickEraserControls.classList.toggle('hidden', tool !== 'eraser');
    dom.quickShapeControls.classList.toggle('hidden', tool !== 'shape');
    dom.quickShapeName.textContent = SHAPE_LABELS[prefs.shape] || 'Shape';

    // Sync shape popover buttons
    dom.popoverShapes.querySelectorAll('.shape-option-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.shape === prefs.shape);
    });

    // Sync fill mode buttons
    document.querySelectorAll('.fill-opt-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.fill === prefs.fillMode);
    });

    syncStyleUI();
    syncEraserUI();
    syncSelectionUI();
    syncGeometryUI();
  }

  function syncGeometryUI() {
    if (!SmartBoard.Geometry || !dom.quickGeometryControls) return;
    const page = getActivePage();
    const selObj = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
    const isSelGeom = selObj && selObj.type === 'geometry';
    const show = prefs.tool === 'geometry' || isSelGeom;

    const activeKind = isSelGeom ? selObj.kind : (prefs.geometryKind || 'segment');
    const meta = SmartBoard.Geometry.TOOL_CATALOG[activeKind] || { category: 'lines', label: 'Geometry' };
    const cat = meta.category;

    if (dom.popoverInstruments) {
      dom.popoverInstruments.querySelectorAll('.geom-option-btn').forEach((btn) => {
        const match = prefs.tool === 'geometry' && btn.dataset.geomTool === (prefs.geometryKind || 'segment');
        btn.classList.toggle('active', match);
        btn.setAttribute('aria-pressed', String(match));
      });
    }
    if (dom.btnToolInstruments) {
      const hasInst = SmartBoard.Instruments && SmartBoard.Instruments.getVisibleIds().length > 0;
      dom.btnToolInstruments.classList.toggle('has-active-inst', hasInst || prefs.tool === 'geometry');
    }

    dom.quickGeometryControls.classList.toggle('hidden', !show);
    if (!show) return;

    dom.quickGeomName.textContent = meta.label;
    dom.wrapGeomAngle.classList.toggle('hidden', cat !== 'angles' && activeKind !== 'line' && activeKind !== 'ray' && activeKind !== 'segment' && activeKind !== 'tangent-line');
    dom.wrapGeomArcR.classList.toggle('hidden', cat !== 'angles');
    dom.wrapGeomSides.classList.toggle('hidden', activeKind !== 'poly-regular');
    dom.wrapGeomH.classList.toggle('hidden', cat === 'angles' || activeKind === 'point' || activeKind === 'quad-square' || activeKind === 'tri-equilateral' || activeKind === 'circ-circle' || activeKind === 'circ-semicircle' || cat === 'polygons' || activeKind === 'horizontal-line' || activeKind === 'vertical-line' || activeKind === 'segment' || activeKind === 'line' || activeKind === 'ray' || activeKind === 'perpendicular-lines' || activeKind === 'tangent-line' || activeKind === 'secant-line');
    dom.lblGeomW.textContent = (cat === 'polygons' || activeKind === 'circ-circle' || activeKind === 'circ-semicircle' || activeKind === 'tangent-line' || activeKind === 'secant-line') ? 'R' : cat === 'lines' ? 'L' : 'W';
    dom.btnGeomRotate.classList.toggle('hidden', cat === 'lines' || cat === 'angles' || activeKind === 'tri-general' || activeKind === 'tri-scalene');

    const labelsOn = isSelGeom ? selObj.showLabels !== false : (prefs.geomLabels !== false);
    dom.btnGeomLabels.classList.toggle('active', labelsOn);
    dom.btnGeomLabels.setAttribute('aria-pressed', String(labelsOn));

    if (isSelGeom) {
      if (cat === 'angles') {
        const m = SmartBoard.Geometry.computeAngleMetrics(selObj);
        dom.quickGeomMeasure.textContent = `${m.degrees.toFixed(1)}°`;
        dom.quickGeomAngle.value = Math.round(m.degrees);
        dom.quickGeomArcR.value = selObj.arcRadius || 42;
      } else if (cat === 'circular') {
        const rx = selObj.kind === 'circ-ellipse' ? Math.round(selObj.rx * 2) : Math.round(selObj.r);
        dom.quickGeomW.value = rx;
        if (selObj.kind === 'circ-ellipse') dom.quickGeomH.value = Math.round(selObj.ry * 2);
        dom.quickGeomMeasure.textContent = selObj.kind === 'circ-ellipse' ? `${rx}×${Math.round(selObj.ry * 2)}px` : `r=${rx}px`;
      } else if (cat === 'polygons') {
        dom.quickGeomW.value = Math.round(selObj.r || 80);
        dom.quickGeomSides.value = selObj.sides || 5;
        dom.quickGeomMeasure.textContent = `${selObj.sides || 5}-gon`;
      } else if (cat === 'lines') {
        const len = selObj.p1 && selObj.p2 ? Math.round(Math.hypot(selObj.p2.x - selObj.p1.x, selObj.p2.y - selObj.p1.y)) : Math.round(selObj.r || 120);
        dom.quickGeomW.value = len;
        dom.quickGeomMeasure.textContent = `${len}px`;
      } else {
        dom.quickGeomW.value = Math.round(selObj.w || 140);
        dom.quickGeomH.value = Math.round(selObj.h || 100);
        dom.quickGeomMeasure.textContent = `${Math.round(selObj.w || 140)}×${Math.round(selObj.h || 100)}px`;
      }
      const effFill = selObj.fillMode || 'none';
      dom.quickGeometryControls.querySelectorAll('.fill-opt-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.fill === effFill);
      });
    } else {
      dom.quickGeomMeasure.textContent = '';
      dom.quickGeomSides.value = prefs.polySides || 8;
    }
  }

  function syncEraserUI() {
    const eMode = prefs.eraserMode === 'stroke' ? 'stroke' : 'area';
    const eShape = prefs.eraserShape === 'square' ? 'square' : 'circle';
    const eSize = Math.max(5, Math.min(150, Number(prefs.eraserSize) || 30));

    if (dom.eraserShapeBadge) {
      dom.eraserShapeBadge.classList.toggle('square', eShape === 'square');
      dom.eraserShapeBadge.classList.toggle('circle', eShape !== 'square');
    }
    if (dom.btnToolEraser) {
      dom.btnToolEraser.title = `Eraser: ${eMode === 'stroke' ? 'Stroke' : 'Area'} (${eShape}, ${eSize}px) (E)`;
    }

    document.querySelectorAll('.eraser-mode-btn').forEach((btn) => {
      const active = btn.dataset.eraserMode === eMode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    document.querySelectorAll('.eraser-shape-btn').forEach((btn) => {
      const active = btn.dataset.eraserShape === eShape;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (dom.quickEraserSizeSlider) {
      dom.quickEraserSizeSlider.value = eSize;
      dom.quickEraserSizeValue.textContent = `${eSize}px`;
    }
    if (dom.popoverEraserSizeSlider) {
      dom.popoverEraserSizeSlider.value = eSize;
      dom.popoverEraserSizeValue.textContent = `${eSize}px`;
    }
    if (dom.popoverEraser) {
      dom.popoverEraser.querySelectorAll('.eraser-preset-btn').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.eraserSize) === eSize);
      });
    }
  }

  function syncStyleUI() {
    const page = getActivePage();
    const mode = page ? page.mode : 'blackboard';
    const isEraser = prefs.tool === 'eraser';
    const size = isEraser ? prefs.eraserSize : prefs.size;
    const opacityPct = Math.round((prefs.opacity ?? 1) * 100);
    const resolvedColor = SmartBoard.Canvas.resolveInkColor(prefs.color, prefs.adaptiveInk, mode);

    dom.styleSwatchDot.style.background = isEraser ? 'transparent' : resolvedColor;
    dom.styleSwatchDot.style.borderStyle = isEraser ? 'dashed' : 'solid';
    dom.styleSwatchDot.classList.toggle('shape-square', isEraser && prefs.eraserShape === 'square');
    dom.styleSizeBadge.textContent = `${size}px`;

    dom.quickSizeSlider.value = Math.min(48, prefs.size || 4);
    dom.quickSizeValue.textContent = `${prefs.size || 4}px`;
    dom.popoverSizeSlider.value = Math.min(48, prefs.size || 4);
    dom.popoverSizeValue.textContent = `${prefs.size || 4}px`;

    dom.quickOpacitySlider.value = opacityPct;
    dom.quickOpacityValue.textContent = `${opacityPct}%`;
    dom.popoverOpacitySlider.value = opacityPct;
    dom.popoverOpacityValue.textContent = `${opacityPct}%`;

    dom.quickCustomColor.value = resolvedColor;
    dom.popoverCustomColor.value = resolvedColor;
    dom.shapeFillColor.value = prefs.fillColor || resolvedColor;

    // Swatch active states
    document.querySelectorAll('.color-swatch-btn').forEach((btn) => {
      const isAdp = btn.dataset.adaptive === 'true';
      const active = prefs.adaptiveInk ? isAdp : (!isAdp && btn.dataset.color === prefs.color);
      btn.classList.toggle('active', active);
    });

    // Size presets active state
    dom.popoverStyle.querySelectorAll('.size-preset-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.size) === Number(size));
    });
  }

  function syncSelectionUI() {
    const page = getActivePage();
    const obj = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
    if (!obj) {
      selectedObjectId = null;
      dom.quickSelectionActions.classList.add('hidden');
      dom.btnEditSelectedText.classList.add('hidden');
      if (dom.btnDockDelete) dom.btnDockDelete.disabled = true;
      return;
    }
    dom.quickSelectionActions.classList.remove('hidden');
    dom.btnEditSelectedText.classList.toggle('hidden', obj.type !== 'text');
    if (dom.btnDockDelete) dom.btnDockDelete.disabled = false;
    syncGeometryUI();
  }

  /* ------------------------------------------------------------------------
     Color Swatches Builder
     ------------------------------------------------------------------------ */

  function buildColorSwatches() {
    const quickSubset = PALETTE.slice(0, 8);

    const createBtn = (item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch-btn';
      btn.dataset.color = item.color;
      btn.dataset.adaptive = String(item.adaptive);
      btn.style.background = item.color;
      btn.title = item.label;
      btn.setAttribute('aria-label', item.label);
      btn.addEventListener('click', () => {
        prefs.color = item.color;
        prefs.adaptiveInk = item.adaptive;
        if (prefs.tool === 'eraser') {
          selectTool('pen');
        }
        SmartBoard.Storage.savePrefs(prefs);
        syncStyleUI();
      });
      return btn;
    };

    dom.quickSwatches.innerHTML = '';
    quickSubset.forEach((item) => dom.quickSwatches.appendChild(createBtn(item)));

    dom.popoverSwatches.innerHTML = '';
    PALETTE.forEach((item) => dom.popoverSwatches.appendChild(createBtn(item)));
  }

  /* ------------------------------------------------------------------------
     Popovers & Modals
     ------------------------------------------------------------------------ */

  function syncInstrumentsUI(uiState) {
    if (!SmartBoard.Instruments) return;
    const st = uiState || SmartBoard.Instruments.getUIState();
    const hasActive = st.visibleIds.length > 0;

    if (dom.btnToolInstruments) {
      dom.btnToolInstruments.classList.toggle('has-active-inst', hasActive);
    }
    if (dom.instrumentsActiveBadge) {
      dom.instrumentsActiveBadge.classList.toggle('hidden', !hasActive);
    }

    if (dom.popoverInstruments) {
      dom.popoverInstruments.querySelectorAll('.inst-option-btn').forEach((btn) => {
        const isVis = st.visibleIds.includes(btn.dataset.instrument);
        btn.classList.toggle('active', isVis);
        btn.setAttribute('aria-pressed', String(isVis));
      });
    }

    const focused = st.focusedId && st.meta;
    if (dom.quickInstrumentControls) {
      dom.quickInstrumentControls.classList.toggle('hidden', !focused);
      if (focused) {
        dom.quickInstReadout.textContent = st.readout;
        dom.btnInstStamp.textContent = st.meta.primaryActionLabel || 'Draw';
        if (st.slider) {
          dom.quickInstSliderLabel.textContent = st.slider.label;
          dom.quickInstSlider.min = st.slider.min;
          dom.quickInstSlider.max = st.slider.max;
          dom.quickInstSlider.value = st.slider.value;
          dom.quickInstSliderVal.textContent = st.slider.display;
        }
      }
    }

    if (dom.popoverInstFocusedSection) {
      dom.popoverInstFocusedSection.classList.toggle('hidden', !focused);
      if (focused) {
        dom.popoverInstTitle.textContent = st.meta.name;
        dom.popoverInstReadout.textContent = st.readout;
        dom.btnPopoverInstStamp.textContent = st.meta.primaryActionLabel || 'Draw';
      }
    }
  }

  function closePopovers() {
    openPopoverId = null;
    dom.popoverBackdrop.classList.add('hidden');
    [dom.popoverStyle, dom.popoverEraser, dom.popoverShapes, dom.popoverInstruments, dom.popoverBackgrounds, dom.popoverExport].forEach((el) => {
      if (el) el.classList.add('hidden');
    });
    [dom.btnStylePopover, dom.btnToolEraser, dom.btnToolShapes, dom.btnToolInstruments, dom.btnBackground, dom.btnExport].forEach((btn) => {
      if (btn) btn.setAttribute('aria-expanded', 'false');
    });
  }

  function togglePopover(popoverEl, anchorEl) {
    const id = popoverEl.id;
    const isAlreadyOpen = openPopoverId === id;
    closePopovers();
    if (isAlreadyOpen) return;

    openPopoverId = id;
    dom.popoverBackdrop.classList.remove('hidden');
    popoverEl.classList.remove('hidden');
    if (anchorEl) anchorEl.setAttribute('aria-expanded', 'true');

    // Smart viewport-safe positioning
    const anchorRect = anchorEl.getBoundingClientRect();
    const popRect = popoverEl.getBoundingClientRect();
    const vw = global.innerWidth;
    const vh = global.innerHeight;
    const margin = 8;

    let left = anchorRect.left;
    let top = anchorRect.bottom + 8;

    // On mobile bottom dock or side dock near bottom
    if (anchorRect.top > vh * 0.6) {
      top = anchorRect.top - popRect.height - 8;
    } else if (anchorEl.closest('.tool-dock') && vw > 768) {
      left = anchorRect.right + 10;
      top = anchorRect.top;
    }

    // Clamp cleanly within viewport
    left = Math.max(margin, Math.min(left, vw - popRect.width - margin));
    top = Math.max(margin, Math.min(top, vh - popRect.height - margin));

    popoverEl.style.left = `${left}px`;
    popoverEl.style.top = `${top}px`;
  }

  function closeAllModals() {
    dom.modalBackdrop.classList.add('hidden');
    [dom.modalPages, dom.modalBoards, dom.modalConfirmClear, dom.modalInstall, dom.modalShortcuts, dom.modalPrompt].forEach((m) => {
      if (m) m.classList.add('hidden');
    });
    promptResolveCallback = null;
    pendingConfirmAction = null;
  }

  function askConfirm({ title, bodyText, confirmLabel, onConfirm }) {
    dom.modalClearTitle.textContent = title;
    dom.confirmModalBody.textContent = bodyText;
    dom.btnConfirmClear.textContent = confirmLabel || 'Confirm';
    openModal(dom.modalConfirmClear);
    pendingConfirmAction = onConfirm;
  }

  function openModal(modalEl) {
    closePopovers();
    closeAllModals();
    dom.modalBackdrop.classList.remove('hidden');
    modalEl.classList.remove('hidden');
  }

  function askPrompt(title, defaultValue) {
    return new Promise((resolve) => {
      dom.modalPromptTitle.textContent = title;
      dom.modalPromptInput.value = defaultValue || '';
      openModal(dom.modalPrompt);
      promptResolveCallback = resolve;
      setTimeout(() => {
        dom.modalPromptInput.focus();
        dom.modalPromptInput.select();
      }, 20);
    });
  }

  /* ------------------------------------------------------------------------
     Pages & Boards Operations
     ------------------------------------------------------------------------ */

  function switchToPage(pageId) {
    SmartBoard.TextTools.commitEditor();
    const target = board.pages.find((p) => p.id === pageId);
    if (!target) return;
    board.activePageId = target.id;
    selectedObjectId = null;
    SmartBoard.Canvas.markInkDirty();
    syncModeAndBackgroundUI();
    syncPageNavUI();
    syncUndoRedoButtons();
    syncCameraUI();
    syncSelectionUI();
    scheduleAutoSave();
  }

  function createNewPage() {
    SmartBoard.TextTools.commitEditor();
    const current = getActivePage();
    const newPage = SmartBoard.Storage.createDefaultPage(
      board.pages.length + 1,
      current ? current.mode : 'blackboard',
      current ? current.background : 'plain'
    );
    board.pages.push(newPage);
    switchToPage(newPage.id);
    showToast(`Created ${newPage.name}`);
  }

  function duplicatePage(pageId) {
    const srcIdx = board.pages.findIndex((p) => p.id === pageId);
    if (srcIdx === -1) return;
    const src = board.pages[srcIdx];
    const clone = JSON.parse(JSON.stringify(src));
    clone.id = SmartBoard.Storage.createId('page');
    clone.name = `${src.name} (Copy)`;
    clone.objects = clone.objects.map((o) => ({
      ...o,
      id: SmartBoard.Storage.createId(o.type || 'obj')
    }));
    board.pages.splice(srcIdx + 1, 0, clone);
    switchToPage(clone.id);
    renderPagesManager();
    showToast(`Duplicated "${src.name}"`);
  }

  async function renamePage(pageId) {
    const page = board.pages.find((p) => p.id === pageId);
    if (!page) return;
    const nextName = await askPrompt('Rename Page', page.name);
    if (nextName && nextName.trim()) {
      page.name = nextName.trim();
      syncPageNavUI();
      scheduleAutoSave();
      showToast('Page renamed');
    }
  }

  function deletePage(pageId) {
    if (board.pages.length <= 1) {
      // Replace single remaining page with a fresh blank page so Delete always works cleanly
      const current = board.pages[0];
      const fresh = SmartBoard.Storage.createDefaultPage(1, current.mode, 'plain');
      board.pages = [fresh];
      pageHistory.delete(pageId);
      switchToPage(fresh.id);
      renderPagesManager();
      showToast('Reset to fresh Page 1');
      return;
    }

    const idx = board.pages.findIndex((p) => p.id === pageId);
    if (idx === -1) return;
    const removed = board.pages.splice(idx, 1)[0];
    pageHistory.delete(removed.id);

    if (board.activePageId === removed.id) {
      const nextIdx = Math.min(idx, board.pages.length - 1);
      switchToPage(board.pages[nextIdx].id);
    } else {
      syncPageNavUI();
      scheduleAutoSave();
    }
    renderPagesManager();
    showToast(`Deleted "${removed.name}"`);
  }

  function renderPagesManager() {
    dom.pagesGrid.innerHTML = '';
    const activeId = board.activePageId;

    board.pages.forEach((p, idx) => {
      const card = document.createElement('div');
      card.className = `page-card ${p.id === activeId ? 'active' : ''}`;

      const thumb = document.createElement('canvas');
      thumb.className = 'page-card-thumb';
      thumb.title = `Switch to ${p.name}`;
      thumb.addEventListener('click', () => {
        switchToPage(p.id);
        closeAllModals();
      });

      const meta = document.createElement('div');
      meta.className = 'page-card-meta';

      const titleRow = document.createElement('div');
      titleRow.className = 'page-card-title-row';

      const nameEl = document.createElement('span');
      nameEl.className = 'page-card-name';
      nameEl.textContent = `${idx + 1}. ${p.name}`;
      nameEl.addEventListener('click', () => {
        switchToPage(p.id);
        closeAllModals();
      });

      const badge = document.createElement('span');
      badge.className = 'page-card-badge';
      badge.textContent = p.mode;

      titleRow.append(nameEl, badge);

      const actions = document.createElement('div');
      actions.className = 'page-card-actions';

      const renameBtn = document.createElement('button');
      renameBtn.type = 'button';
      renameBtn.textContent = 'Rename';
      renameBtn.addEventListener('click', () => renamePage(p.id));

      const dupBtn = document.createElement('button');
      dupBtn.type = 'button';
      dupBtn.textContent = 'Duplicate';
      dupBtn.addEventListener('click', () => duplicatePage(p.id));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'danger';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', () => {
        askConfirm({
          title: board.pages.length <= 1 ? 'Reset Page?' : 'Delete Page?',
          bodyText: board.pages.length <= 1
            ? `Reset "${p.name}" to a fresh blank page?`
            : `Delete "${p.name}" permanently from this board?`,
          confirmLabel: board.pages.length <= 1 ? 'Reset Page' : 'Delete Page',
          onConfirm: () => {
            deletePage(p.id);
            openModal(dom.modalPages);
            renderPagesManager();
          }
        });
      });

      actions.append(renameBtn, dupBtn, delBtn);
      meta.append(titleRow, actions);
      card.append(thumb, meta);
      dom.pagesGrid.appendChild(card);

      // Render thumbnail crisply
      SmartBoard.Export.renderPageThumbnail(thumb, p);
    });
  }

  async function renderBoardsManager() {
    const boards = await SmartBoard.Storage.listBoards();
    dom.boardsList.innerHTML = '';

    for (const b of boards) {
      const row = document.createElement('div');
      row.className = `board-item ${b.id === board.id ? 'active' : ''}`;

      const info = document.createElement('div');
      info.className = 'board-item-info';
      const nameEl = document.createElement('div');
      nameEl.className = 'board-item-name';
      nameEl.textContent = b.name;

      const subEl = document.createElement('div');
      subEl.className = 'board-item-sub';
      const pageCount = (b.pages || []).length;
      const updated = new Date(b.updatedAt || Date.now()).toLocaleString();
      subEl.textContent = `${pageCount} ${pageCount === 1 ? 'page' : 'pages'} • Updated ${updated}`;

      info.append(nameEl, subEl);
      info.addEventListener('click', async () => {
        if (b.id !== board.id) {
          await saveBoardNow(false);
          const loaded = await SmartBoard.Storage.getBoard(b.id);
          if (loaded) {
            loadBoardIntoApp(loaded);
            showToast(`Loaded "${loaded.name}"`);
          }
        }
        closeAllModals();
      });

      const actions = document.createElement('div');
      actions.className = 'board-item-actions';

      const renameBtn = document.createElement('button');
      renameBtn.type = 'button';
      renameBtn.className = 'fmt-btn';
      renameBtn.textContent = 'Rename';
      renameBtn.addEventListener('click', async () => {
        const nextName = await askPrompt('Rename Board', b.name);
        if (nextName && nextName.trim()) {
          if (b.id === board.id) {
            board.name = nextName.trim();
            await saveBoardNow(false);
            syncPageNavUI();
          } else {
            b.name = nextName.trim();
            await SmartBoard.Storage.saveBoard(b);
          }
          openModal(dom.modalBoards);
          renderBoardsManager();
          showToast('Board renamed');
        }
      });

      const dupBtn = document.createElement('button');
      dupBtn.type = 'button';
      dupBtn.className = 'fmt-btn';
      dupBtn.textContent = 'Duplicate';
      dupBtn.addEventListener('click', async () => {
        const src = b.id === board.id ? board : await SmartBoard.Storage.getBoard(b.id);
        if (!src) return;
        const clone = JSON.parse(JSON.stringify(src));
        clone.id = SmartBoard.Storage.createId('board');
        clone.name = `${src.name} (Copy)`;
        clone.createdAt = Date.now();
        clone.updatedAt = Date.now();
        clone.pages = (clone.pages || []).map((pg, idx) => {
          const newPid = SmartBoard.Storage.createId('page');
          if (pg.id === src.activePageId || idx === 0) {
            clone.activePageId = newPid;
          }
          return {
            ...pg,
            id: newPid,
            objects: (pg.objects || []).map((o) => ({
              ...o,
              id: SmartBoard.Storage.createId(o.type || 'obj')
            }))
          };
        });
        await SmartBoard.Storage.saveBoard(clone);
        await renderBoardsManager();
        showToast(`Duplicated "${src.name}"`, 'success');
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'fmt-btn danger';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', () => {
        askConfirm({
          title: 'Delete Board?',
          bodyText: `Delete "${b.name}" and all of its pages permanently?`,
          confirmLabel: 'Delete Board',
          onConfirm: async () => {
            await SmartBoard.Storage.deleteBoard(b.id);
            const remaining = await SmartBoard.Storage.listBoards();
            if (b.id === board.id) {
              if (remaining.length > 0) {
                loadBoardIntoApp(remaining[0]);
              } else {
                const fresh = SmartBoard.Storage.createDefaultBoard('Class Notes 1');
                await SmartBoard.Storage.saveBoard(fresh);
                loadBoardIntoApp(fresh);
              }
            }
            openModal(dom.modalBoards);
            await renderBoardsManager();
            showToast(`Deleted "${b.name}"`);
          }
        });
      });

      actions.append(renameBtn, dupBtn, delBtn);
      row.append(info, actions);
      dom.boardsList.appendChild(row);
    }
  }

  function loadBoardIntoApp(loadedBoard) {
    SmartBoard.TextTools.cancelEditor();
    board = loadedBoard;
    if (!board.pages || board.pages.length === 0) {
      board.pages = [SmartBoard.Storage.createDefaultPage(1, 'blackboard', 'plain')];
    }
    if (!board.pages.some((p) => p.id === board.activePageId)) {
      board.activePageId = board.pages[0].id;
    }
    selectedObjectId = null;
    SmartBoard.Storage.setActiveBoardId(board.id);
    SmartBoard.Canvas.markInkDirty();
    syncModeAndBackgroundUI();
    syncPageNavUI();
    syncUndoRedoButtons();
    syncCameraUI();
    syncSelectionUI();
    isDirty = false;
    setSaveUiState('saved');
  }

  /* ------------------------------------------------------------------------
     Tool, Mode, Background & Fullscreen Controls
     ------------------------------------------------------------------------ */

  function selectTool(toolName) {
    if (SmartBoard.TextTools.isEditing() && toolName !== 'text') {
      SmartBoard.TextTools.commitEditor();
    }
    if (toolName !== 'select') {
      selectedObjectId = null;
    }
    prefs.tool = toolName;
    SmartBoard.Storage.savePrefs(prefs);
    syncToolUI();
    SmartBoard.Canvas.requestRender();
  }

  function selectShape(shapeName) {
    prefs.shape = shapeName;
    prefs.tool = 'shape';
    if (shapeName === 'filled-rect' && prefs.fillMode === 'none') {
      prefs.fillMode = 'solid';
    }
    SmartBoard.Storage.savePrefs(prefs);
    syncToolUI();
    SmartBoard.Canvas.requestRender();
  }

  function setBoardMode(mode) {
    const page = getActivePage();
    if (!page || page.mode === mode) return;
    page.mode = mode === 'whiteboard' ? 'whiteboard' : 'blackboard';
    SmartBoard.Canvas.markInkDirty();
    syncModeAndBackgroundUI();
    scheduleAutoSave();
    showToast(`${page.mode === 'blackboard' ? 'Blackboard' : 'Whiteboard'} mode`);
  }

  function setBackgroundPattern(pattern, optionalMode) {
    const page = getActivePage();
    if (!page) return;
    if (optionalMode) {
      page.mode = optionalMode;
    }
    page.background = pattern;
    SmartBoard.Canvas.requestRender();
    syncModeAndBackgroundUI();
    scheduleAutoSave();
  }

  function updateSize(val) {
    if (prefs.tool === 'eraser') {
      updateEraserSize(val);
      return;
    }
    const num = Math.max(1, Math.min(48, Number(val) || 4));
    prefs.size = num;
    SmartBoard.Storage.savePrefs(prefs);
    syncStyleUI();
    SmartBoard.Canvas.requestRender();
  }

  function updateEraserSize(val) {
    const num = Math.max(5, Math.min(150, Number(val) || 30));
    prefs.eraserSize = num;
    SmartBoard.Storage.savePrefs(prefs);
    syncStyleUI();
    syncEraserUI();
    SmartBoard.Canvas.requestRender();
  }

  function setEraserMode(mode) {
    prefs.eraserMode = mode === 'stroke' ? 'stroke' : 'area';
    SmartBoard.Storage.savePrefs(prefs);
    syncEraserUI();
    SmartBoard.Canvas.requestRender();
  }

  function setEraserShape(shape) {
    prefs.eraserShape = shape === 'square' ? 'square' : 'circle';
    SmartBoard.Storage.savePrefs(prefs);
    syncStyleUI();
    syncEraserUI();
    SmartBoard.Canvas.requestRender();
  }

  function updateOpacity(pct) {
    const clamped = Math.max(10, Math.min(100, Number(pct) || 100));
    prefs.opacity = clamped / 100;
    SmartBoard.Storage.savePrefs(prefs);
    syncStyleUI();
  }

  async function toggleFullscreen() {
    const doc = document;
    const isNativeFs = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
    const isZenFs = dom.appShell.classList.contains('zen-fullscreen');

    try {
      if (!isNativeFs && !isZenFs) {
        if (doc.documentElement.requestFullscreen) {
          await doc.documentElement.requestFullscreen();
        } else {
          dom.appShell.classList.add('zen-fullscreen');
        }
      } else {
        if (isNativeFs && doc.exitFullscreen) {
          await doc.exitFullscreen();
        }
        dom.appShell.classList.remove('zen-fullscreen');
      }
    } catch (_err) {
      // Graceful fallback if browser blocks Fullscreen API (e.g. restricted iframe)
      dom.appShell.classList.toggle('zen-fullscreen');
    }
    syncFullscreenUI();
  }

  function syncFullscreenUI() {
    const active = Boolean(
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      dom.appShell.classList.contains('zen-fullscreen')
    );
    dom.btnFullscreen.setAttribute('aria-pressed', String(active));
    dom.btnFullscreen.querySelector('.icon-enter-fs').classList.toggle('hidden', active);
    dom.btnFullscreen.querySelector('.icon-exit-fs').classList.toggle('hidden', !active);
    dom.btnExitFsFloat.classList.toggle('hidden', !active);
    setTimeout(() => SmartBoard.Canvas.resize(), 60);
  }

  function handleEscape() {
    if (!dom.modalBackdrop.classList.contains('hidden')) {
      closeAllModals();
      return;
    }
    if (openPopoverId) {
      closePopovers();
      return;
    }
    if (SmartBoard.TextTools.isEditing()) {
      SmartBoard.TextTools.cancelEditor();
      return;
    }
    SmartBoard.Canvas.cancelActiveGesture();
    if (selectedObjectId) {
      selectedObjectId = null;
      syncSelectionUI();
      SmartBoard.Canvas.requestRender();
      return;
    }
    if (prefs.tool !== 'select') {
      selectTool('select');
    }
  }

  /* ------------------------------------------------------------------------
     Event Wiring
     ------------------------------------------------------------------------ */

  function bindEvents() {
    // Tools
    dom.toolButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const tool = btn.dataset.tool;
        if (tool === 'shape') {
          if (prefs.tool !== 'shape') {
            selectTool('shape');
          }
          togglePopover(dom.popoverShapes, btn);
        } else if (tool === 'eraser') {
          if (prefs.tool !== 'eraser') {
            selectTool('eraser');
          }
          togglePopover(dom.popoverEraser, btn);
        } else {
          closePopovers();
          selectTool(tool);
        }
      });
    });

    dom.btnStylePopover.addEventListener('click', () => {
      if (prefs.tool === 'eraser') {
        togglePopover(dom.popoverEraser, dom.btnStylePopover);
      } else {
        togglePopover(dom.popoverStyle, dom.btnStylePopover);
      }
    });

    // Geometry Instruments Popover & Quick Contextual Controls
    if (dom.btnToolInstruments && dom.popoverInstruments) {
      dom.btnToolInstruments.addEventListener('click', () => {
        togglePopover(dom.popoverInstruments, dom.btnToolInstruments);
      });
      dom.popoverInstruments.querySelectorAll('.inst-option-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.instrument;
          if (SmartBoard.Instruments) {
            SmartBoard.Instruments.toggleInstrument(id);
            closePopovers();
          }
        });
      });
      dom.popoverInstruments.querySelectorAll('.geom-option-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          prefs.geometryKind = btn.dataset.geomTool;
          closePopovers();
          selectTool('geometry');
        });
      });
    }
    if (dom.geomPolySides) {
      dom.geomPolySides.addEventListener('input', (e) => {
        const val = Math.max(3, Math.min(20, Number(e.target.value) || 8));
        prefs.polySides = val;
        if (dom.quickGeomSides) dom.quickGeomSides.value = val;
        SmartBoard.Storage.savePrefs(prefs);
      });
    }
    if (dom.quickGeomSides) {
      dom.quickGeomSides.addEventListener('input', (e) => {
        const val = Math.max(3, Math.min(20, Number(e.target.value) || 8));
        prefs.polySides = val;
        if (dom.geomPolySides) dom.geomPolySides.value = val;
        const page = getActivePage();
        const sel = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
        if (sel && sel.type === 'geometry' && sel.kind === 'poly-regular') {
          const updated = { ...sel, sides: val };
          updated.bbox = SmartBoard.Geometry.computeBBox(updated);
          updateObject(updated);
        }
        SmartBoard.Storage.savePrefs(prefs);
      });
    }
    if (dom.btnGeomRotate) {
      dom.btnGeomRotate.addEventListener('click', () => {
        const page = getActivePage();
        const sel = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
        if (sel && sel.type === 'geometry' && SmartBoard.Geometry) {
          const updated = { ...sel, rotation: (sel.rotation || 0) + Math.PI / 12 };
          updated.bbox = SmartBoard.Geometry.computeBBox(updated);
          updateObject(updated);
        }
      });
    }
    if (dom.btnGeomLabels) {
      dom.btnGeomLabels.addEventListener('click', () => {
        const page = getActivePage();
        const sel = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
        if (sel && sel.type === 'geometry' && SmartBoard.Geometry) {
          const updated = { ...sel, showLabels: sel.showLabels === false };
          updateObject(updated);
        } else {
          prefs.geomLabels = prefs.geomLabels === false;
          SmartBoard.Storage.savePrefs(prefs);
          syncGeometryUI();
        }
      });
    }
    if (dom.btnGeomApply) {
      dom.btnGeomApply.addEventListener('click', () => {
        if (!SmartBoard.Geometry) return;
        const page = getActivePage();
        const sel = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
        const dims = {
          width: Number(dom.quickGeomW.value) || 140,
          height: Number(dom.quickGeomH.value) || 100,
          radius: Number(dom.quickGeomW.value) || 80,
          angleDeg: Number(dom.quickGeomAngle.value) || 45,
          arcRadius: Number(dom.quickGeomArcR.value) || 42,
          sides: Number(dom.quickGeomSides.value) || prefs.polySides || 8
        };
        if (sel && sel.type === 'geometry') {
          const cat = SmartBoard.Geometry.getCategory(sel.kind);
          let updated = { ...sel };
          if (cat === 'angles') {
            const len = sel.a && sel.v ? Math.max(50, Math.hypot(sel.a.x - sel.v.x, sel.a.y - sel.v.y)) : 140;
            const rad = (dims.angleDeg * Math.PI) / 180;
            const baseA = Math.atan2(sel.a.y - sel.v.y, sel.a.x - sel.v.x);
            updated.b = { x: sel.v.x + Math.cos(baseA - rad) * len, y: sel.v.y + Math.sin(baseA - rad) * len };
            updated.arcRadius = Math.max(18, Math.min(160, dims.arcRadius));
            updated.reflex = dims.angleDeg > 180 || sel.kind === 'reflex-angle';
          } else if (cat === 'circular') {
            if (sel.kind === 'circ-ellipse') {
              updated.rx = Math.max(12, dims.width * 0.5);
              updated.ry = Math.max(12, dims.height * 0.5);
            } else {
              updated.r = Math.max(12, dims.radius);
            }
          } else if (cat === 'polygons') {
            updated.r = Math.max(16, dims.radius);
            if (sel.kind === 'poly-regular') updated.sides = Math.max(3, Math.min(20, Math.round(dims.sides)));
          } else if (cat === 'lines' && sel.p1 && sel.p2) {
            const ang = Math.atan2(sel.p2.y - sel.p1.y, sel.p2.x - sel.p1.x);
            updated.p2 = { x: sel.p1.x + Math.cos(ang) * dims.width, y: sel.p1.y + Math.sin(ang) * dims.width };
          } else {
            updated.w = Math.max(20, dims.width);
            updated.h = (sel.kind === 'quad-square' || sel.kind === 'tri-equilateral') ? updated.w : Math.max(20, dims.height);
          }
          updated.bbox = SmartBoard.Geometry.computeBBox(updated);
          updateObject(updated);
        } else {
          const vp = SmartBoard.Canvas.getViewportSize();
          const center = SmartBoard.Canvas.screenToWorld(vp.width * 0.5, vp.height * 0.5, page.camera);
          const created = SmartBoard.Geometry.createByDimensions(
            prefs.geometryKind || 'segment',
            dims,
            center,
            {
              color: SmartBoard.Canvas.resolveInkColor(prefs.color, prefs.adaptiveInk, page.mode),
              adaptiveInk: prefs.adaptiveInk,
              fillColor: prefs.fillColor || prefs.color,
              adaptiveFill: false,
              fillMode: prefs.fillMode || 'none',
              size: prefs.size || 4,
              opacity: prefs.opacity ?? 1,
              showLabels: prefs.geomLabels !== false
            }
          );
          commitObject(created);
          syncSelectionUI();
        }
      });
    }
    if (dom.quickInstSlider) {
      dom.quickInstSlider.addEventListener('input', (e) => {
        if (SmartBoard.Instruments) {
          SmartBoard.Instruments.updateFocusedProperty('primary', e.target.value);
        }
      });
    }
    if (dom.btnInstRotateStep) {
      dom.btnInstRotateStep.addEventListener('click', () => {
        if (SmartBoard.Instruments) SmartBoard.Instruments.updateFocusedProperty('rotateDeltaDeg', 15);
      });
    }
    if (dom.btnInstStamp) {
      dom.btnInstStamp.addEventListener('click', () => {
        if (SmartBoard.Instruments && SmartBoard.Instruments.stampFocusedInstrument()) {
          showToast('Drawn from instrument', 'success');
        }
      });
    }
    if (dom.btnInstHideFocused) {
      dom.btnInstHideFocused.addEventListener('click', () => {
        if (!SmartBoard.Instruments) return;
        const st = SmartBoard.Instruments.getUIState();
        if (st.focusedId) SmartBoard.Instruments.toggleInstrument(st.focusedId, false);
      });
    }
    if (dom.btnPopoverInstStamp) {
      dom.btnPopoverInstStamp.addEventListener('click', () => {
        if (SmartBoard.Instruments && SmartBoard.Instruments.stampFocusedInstrument()) {
          closePopovers();
          showToast('Drawn from instrument', 'success');
        }
      });
    }
    if (dom.btnPopoverInstResetAngle) {
      dom.btnPopoverInstResetAngle.addEventListener('click', () => {
        if (SmartBoard.Instruments) SmartBoard.Instruments.updateFocusedProperty('angleDeg', 0);
      });
    }
    if (dom.btnPopoverInstHideAll) {
      dom.btnPopoverInstHideAll.addEventListener('click', () => {
        if (SmartBoard.Instruments) SmartBoard.Instruments.hideAll();
        closePopovers();
      });
    }

    // Eraser controls (shared between Quick Bar and Popover)
    document.querySelectorAll('.eraser-mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => setEraserMode(btn.dataset.eraserMode));
    });
    document.querySelectorAll('.eraser-shape-btn').forEach((btn) => {
      btn.addEventListener('click', () => setEraserShape(btn.dataset.eraserShape));
    });
    [dom.quickEraserSizeSlider, dom.popoverEraserSizeSlider].forEach((slider) => {
      if (slider) {
        slider.addEventListener('input', (e) => updateEraserSize(e.target.value));
      }
    });
    if (dom.popoverEraser) {
      dom.popoverEraser.querySelectorAll('.eraser-preset-btn').forEach((btn) => {
        btn.addEventListener('click', () => updateEraserSize(btn.dataset.eraserSize));
      });
    }

    // Shape selection & fill options
    dom.popoverShapes.querySelectorAll('.shape-option-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectShape(btn.dataset.shape);
        closePopovers();
      });
    });

    document.querySelectorAll('.fill-opt-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        prefs.fillMode = btn.dataset.fill;
        SmartBoard.Storage.savePrefs(prefs);
        const page = getActivePage();
        const sel = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
        if (sel && sel.type === 'geometry') {
          updateObject({ ...sel, fillMode: prefs.fillMode });
        }
        syncToolUI();
      });
    });

    dom.shapeFillColor.addEventListener('input', (e) => {
      prefs.fillColor = e.target.value;
      SmartBoard.Storage.savePrefs(prefs);
      const page = getActivePage();
      const sel = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
      if (sel && sel.type === 'geometry') {
        updateObject({ ...sel, fillColor: prefs.fillColor, adaptiveFill: false });
      }
    });

    // Color & Brush controls
    [dom.quickCustomColor, dom.popoverCustomColor].forEach((input) => {
      input.addEventListener('input', (e) => {
        prefs.color = e.target.value;
        prefs.adaptiveInk = false;
        if (prefs.tool === 'eraser') selectTool('pen');
        SmartBoard.Storage.savePrefs(prefs);
        syncStyleUI();
      });
    });

    [dom.quickSizeSlider, dom.popoverSizeSlider].forEach((slider) => {
      slider.addEventListener('input', (e) => updateSize(e.target.value));
    });

    [dom.quickOpacitySlider, dom.popoverOpacitySlider].forEach((slider) => {
      slider.addEventListener('input', (e) => updateOpacity(e.target.value));
    });

    dom.popoverStyle.querySelectorAll('.size-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => updateSize(btn.dataset.size));
    });

    // Mode switch
    dom.btnModeBlackboard.addEventListener('click', () => setBoardMode('blackboard'));
    dom.btnModeWhiteboard.addEventListener('click', () => setBoardMode('whiteboard'));

    // Undo / Redo
    dom.btnUndo.addEventListener('click', undo);
    dom.btnRedo.addEventListener('click', redo);

    // Selection actions (Delete Selected Elements)
    dom.btnDeleteSelected.addEventListener('click', () => {
      if (selectedObjectId) deleteObjectById(selectedObjectId);
    });
    if (dom.btnDockDelete) {
      dom.btnDockDelete.addEventListener('click', () => {
        if (selectedObjectId) deleteObjectById(selectedObjectId);
      });
    }
    dom.btnEditSelectedText.addEventListener('click', () => {
      const page = getActivePage();
      const obj = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
      if (obj && obj.type === 'text') {
        SmartBoard.TextTools.openEditorForObject(obj);
      }
    });

    // Backgrounds popover
    dom.btnBackground.addEventListener('click', () => {
      togglePopover(dom.popoverBackgrounds, dom.btnBackground);
    });
    dom.popoverBackgrounds.querySelectorAll('.bg-option-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        setBackgroundPattern(btn.dataset.bgPattern, btn.dataset.bgMode || null);
        closePopovers();
      });
    });

    // Export popover
    dom.btnExport.addEventListener('click', () => {
      syncPageNavUI();
      togglePopover(dom.popoverExport, dom.btnExport);
    });
    dom.btnExportCurrentPng.addEventListener('click', async () => {
      closePopovers();
      SmartBoard.TextTools.commitEditor();
      const file = await SmartBoard.Export.exportPagePng(board, getActivePage());
      showToast(`Exported ${file}`, 'success');
    });
    dom.btnExportAllPdf.addEventListener('click', async () => {
      closePopovers();
      SmartBoard.TextTools.commitEditor();
      const file = await SmartBoard.Export.exportPagesPdf(board, board.pages);
      showToast(`Exported ${file}`, 'success');
    });
    dom.btnExportCurrentPdf.addEventListener('click', async () => {
      closePopovers();
      SmartBoard.TextTools.commitEditor();
      const page = getActivePage();
      const file = await SmartBoard.Export.exportPagesPdf(board, [page], page.name);
      showToast(`Exported ${file}`, 'success');
    });
    dom.btnExportIndividualPng.addEventListener('click', async () => {
      const targetId = dom.exportPageSelect.value;
      const targetPage = board.pages.find((p) => p.id === targetId) || getActivePage();
      closePopovers();
      const file = await SmartBoard.Export.exportPagePng(board, targetPage);
      showToast(`Exported ${file}`, 'success');
    });

    // Pages navigation & modal
    dom.btnPrevPage.addEventListener('click', () => {
      const idx = getActivePageIndex();
      if (idx > 0) switchToPage(board.pages[idx - 1].id);
    });
    dom.btnNextPage.addEventListener('click', () => {
      const idx = getActivePageIndex();
      if (idx < board.pages.length - 1) switchToPage(board.pages[idx + 1].id);
    });
    dom.btnAddPageQuick.addEventListener('click', createNewPage);
    dom.btnPages.addEventListener('click', () => {
      SmartBoard.TextTools.commitEditor();
      openModal(dom.modalPages);
      renderPagesManager();
    });
    dom.btnModalNewPage.addEventListener('click', () => {
      createNewPage();
      renderPagesManager();
    });

    // Boards manager & save
    dom.btnBoards.addEventListener('click', async () => {
      SmartBoard.TextTools.commitEditor();
      await saveBoardNow(false);
      openModal(dom.modalBoards);
      await renderBoardsManager();
    });
    dom.btnNewBoard.addEventListener('click', async () => {
      const title = await askPrompt('Create New Board', `Class Notes ${new Date().toLocaleDateString()}`);
      if (title && title.trim()) {
        await saveBoardNow(false);
        const fresh = SmartBoard.Storage.createDefaultBoard(title.trim());
        await SmartBoard.Storage.saveBoard(fresh);
        loadBoardIntoApp(fresh);
        closeAllModals();
        showToast(`Created "${fresh.name}"`, 'success');
      }
    });
    dom.saveBtn.addEventListener('click', () => saveBoardNow(true));

    // Clear Entire Page with confirmation
    dom.btnClear.addEventListener('click', () => {
      const page = getActivePage();
      askConfirm({
        title: 'Clear Entire Page?',
        bodyText: 'This will remove all drawings, handwriting, text, equations, and shapes from this page. This action can be undone.',
        confirmLabel: 'Clear Everything',
        onConfirm: async () => {
          SmartBoard.TextTools.cancelEditor();
          if (page && page.objects.length > 0) {
            pushUndoSnapshot();
            page.objects = [];
            selectedObjectId = null;
            SmartBoard.Canvas.markInkDirty();
            syncSelectionUI();
            syncUndoRedoButtons();
            isDirty = true;
            await saveBoardNow(false);
          }
          showToast('Cleared entire page');
        }
      });
    });
    dom.btnConfirmClear.addEventListener('click', async () => {
      const action = pendingConfirmAction;
      closeAllModals();
      if (action) await action();
    });

    // Shortcuts modal, PWA Install modal & Fullscreen
    dom.btnShortcuts.addEventListener('click', () => openModal(dom.modalShortcuts));
    const openInstallDialog = () => {
      updatePwaModalStatus();
      openModal(dom.modalInstall);
    };
    dom.btnInstallApp.addEventListener('click', openInstallDialog);
    if (dom.btnExportInstallGuide) {
      dom.btnExportInstallGuide.addEventListener('click', openInstallDialog);
    }
    dom.btnPwaPrompt.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        showToast('SmartBoard installed!', 'success');
      }
      deferredInstallPrompt = null;
      updatePwaModalStatus();
    });
    dom.btnFullscreen.addEventListener('click', toggleFullscreen);
    dom.btnExitFsFloat.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', syncFullscreenUI);

    // Zoom controls
    dom.btnZoomIn.addEventListener('click', () => SmartBoard.Canvas.zoomBy(1.2));
    dom.btnZoomOut.addEventListener('click', () => SmartBoard.Canvas.zoomBy(1 / 1.2));
    dom.zoomReadout.addEventListener('click', () => {
      SmartBoard.Canvas.resetZoom();
      scheduleAutoSave();
    });
    dom.btnFitScreen.addEventListener('click', () => {
      SmartBoard.Canvas.fitToScreen();
      scheduleAutoSave();
    });

    // Backdrops & Modal Closes
    dom.popoverBackdrop.addEventListener('click', closePopovers);
    dom.modalBackdrop.addEventListener('click', () => {
      if (promptResolveCallback) {
        const cb = promptResolveCallback;
        closeAllModals();
        cb(null);
      } else {
        closeAllModals();
      }
    });
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (promptResolveCallback) {
          const cb = promptResolveCallback;
          closeAllModals();
          cb(null);
        } else {
          closeAllModals();
        }
      });
    });

    dom.modalPromptForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = dom.modalPromptInput.value;
      const cb = promptResolveCallback;
      closeAllModals();
      if (cb) cb(val);
    });

    // Save only when unsaved changes exist before unload or tab hide
    global.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && board && isDirty) {
        saveBoardNow(false);
      }
    });
    global.addEventListener('pagehide', () => {
      if (board && isDirty) {
        saveBoardNow(false);
      }
    });
    global.addEventListener('beforeunload', (e) => {
      if (board && isDirty) {
        saveBoardNow(false);
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }

  /* ------------------------------------------------------------------------
     PWA Registration & Install Handling
     ------------------------------------------------------------------------ */

  function updatePwaModalStatus() {
    if (!dom.pwaStatusPill) return;
    const isStandalone = global.matchMedia('(display-mode: standalone)').matches || global.navigator.standalone === true;
    const isSecureHost = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';

    dom.pwaStatusPill.classList.toggle('ready', swRegistered || isStandalone);
    if (isStandalone) {
      dom.pwaStatusPill.textContent = 'Running as installed app (Offline ready)';
    } else if (!isSecureHost) {
      dom.pwaStatusPill.textContent = 'Opened via local file — serve over localhost or HTTPS to install as PWA';
    } else if (swRegistered) {
      dom.pwaStatusPill.textContent = deferredInstallPrompt
        ? 'Ready to install and work offline'
        : 'Offline shell cached (Service Worker active)';
    } else {
      dom.pwaStatusPill.textContent = 'Initializing offline cache...';
    }

    if (dom.btnPwaPrompt) {
      dom.btnPwaPrompt.classList.toggle('hidden', !deferredInstallPrompt);
    }
  }

  function initPwa() {
    global.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      updatePwaModalStatus();
    });

    global.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      updatePwaModalStatus();
      showToast('SmartBoard installed successfully', 'success');
    });

    const isSecureHost = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (isSecureHost && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('./sw.js')
        .then(() => {
          swRegistered = true;
          updatePwaModalStatus();
        })
        .catch(() => {
          swRegistered = false;
          updatePwaModalStatus();
        });
    } else {
      updatePwaModalStatus();
    }
  }

  /* ------------------------------------------------------------------------
     Bootstrap
     ------------------------------------------------------------------------ */

  async function init() {
    cacheDom();
    prefs = SmartBoard.Storage.loadPrefs();
    buildColorSwatches();

    await SmartBoard.Storage.init();
    const lastId = SmartBoard.Storage.getActiveBoardId();
    let initialBoard = lastId ? await SmartBoard.Storage.getBoard(lastId) : null;

    if (!initialBoard) {
      const existing = await SmartBoard.Storage.listBoards();
      if (existing.length > 0) {
        initialBoard = existing[0];
      } else {
        initialBoard = SmartBoard.Storage.createDefaultBoard('Class Notes 1');
        await SmartBoard.Storage.saveBoard(initialBoard);
      }
    }

    board = initialBoard;
    if (!board.pages || board.pages.length === 0) {
      board.pages = [SmartBoard.Storage.createDefaultPage(1, 'blackboard', 'plain')];
    }
    if (!board.pages.some((p) => p.id === board.activePageId)) {
      board.activePageId = board.pages[0].id;
    }
    SmartBoard.Storage.setActiveBoardId(board.id);

    // Init Canvas Engine
    SmartBoard.Canvas.init(dom.canvas, dom.stage, {
      getPage: getActivePage,
      getTool: () => prefs.tool,
      getEraserSize: () => Math.max(5, Math.min(150, Number(prefs.eraserSize) || 30)),
      getEraserMode: () => (prefs.eraserMode === 'stroke' ? 'stroke' : 'area'),
      getEraserShape: () => (prefs.eraserShape === 'square' ? 'square' : 'circle'),
      getSelectedObjectId: () => selectedObjectId,
      setSelectedObjectId: (id) => {
        selectedObjectId = id;
        syncSelectionUI();
      },
      getBrushConfig: (tool, mode) => ({
        color: SmartBoard.Canvas.resolveInkColor(prefs.color, prefs.adaptiveInk, mode),
        adaptiveInk: prefs.adaptiveInk,
        size: tool === 'eraser' ? Math.max(5, Math.min(150, Number(prefs.eraserSize) || 30)) : (prefs.size || 4),
        eraserShape: prefs.eraserShape === 'square' ? 'square' : 'circle',
        opacity: prefs.opacity ?? 1
      }),
      getShapeConfig: (mode) => ({
        shape: prefs.shape || 'line',
        color: SmartBoard.Canvas.resolveInkColor(prefs.color, prefs.adaptiveInk, mode),
        adaptiveInk: prefs.adaptiveInk,
        fillColor: prefs.fillColor || prefs.color,
        adaptiveFill: false,
        fillMode: prefs.fillMode || 'none',
        size: prefs.size || 4,
        opacity: prefs.opacity ?? 1
      }),
      getGeometryConfig: (mode) => ({
        kind: prefs.geometryKind || 'segment',
        sides: prefs.polySides || 8,
        color: SmartBoard.Canvas.resolveInkColor(prefs.color, prefs.adaptiveInk, mode),
        adaptiveInk: prefs.adaptiveInk,
        fillColor: prefs.fillColor || prefs.color,
        adaptiveFill: false,
        fillMode: prefs.fillMode || 'none',
        size: prefs.size || 4,
        opacity: prefs.opacity ?? 1,
        showLabels: prefs.geomLabels !== false
      }),
      onSelectionMutated: () => {
        syncGeometryUI();
      },
      commitObject,
      pushUndoSnapshot,
      discardLastUndoSnapshot,
      scheduleAutoSave,
      onCameraChange: () => {
        syncCameraUI();
        scheduleAutoSave();
      }
    });

    // Init Geometry Instruments Engine
    if (SmartBoard.Instruments) {
      SmartBoard.Instruments.init({
        getPage: getActivePage,
        getBrushConfig: (tool, mode) => ({
          color: SmartBoard.Canvas.resolveInkColor(prefs.color, prefs.adaptiveInk, mode),
          adaptiveInk: prefs.adaptiveInk,
          size: prefs.size || 4,
          opacity: prefs.opacity ?? 1
        }),
        commitObject,
        commitObjects,
        onChange: syncInstrumentsUI
      });
    }

    // Init Text & Math Editor
    SmartBoard.TextTools.init({
      getPage: getActivePage,
      getPrefs: () => prefs,
      commitObject,
      updateObject,
      deleteObjectById,
      setSelectedObjectId: (id) => {
        selectedObjectId = id;
        syncSelectionUI();
      },
      updateTextPrefs: (tp) => {
        prefs.fontSize = tp.fontSize;
        prefs.bold = tp.bold;
        prefs.italic = tp.italic;
        SmartBoard.Storage.savePrefs(prefs);
      }
    });

    // Init Keyboard Shortcuts
    SmartBoard.Shortcuts.init({
      undo,
      redo,
      saveBoard: () => saveBoardNow(true),
      selectTool,
      selectShape,
      toggleInstrumentsPopover: () => {
        if (dom.btnToolInstruments && dom.popoverInstruments) {
          togglePopover(dom.popoverInstruments, dom.btnToolInstruments);
        }
      },
      hasSelection: () => Boolean(selectedObjectId),
      deleteSelected: () => {
        if (selectedObjectId) deleteObjectById(selectedObjectId);
      },
      handleEscape,
      zoomIn: () => SmartBoard.Canvas.zoomBy(1.2),
      zoomOut: () => SmartBoard.Canvas.zoomBy(1 / 1.2),
      resetZoom: () => {
        SmartBoard.Canvas.resetZoom();
        scheduleAutoSave();
      }
    });

    bindEvents();
    initPwa();
    syncModeAndBackgroundUI();
    syncPageNavUI();
    syncUndoRedoButtons();
    syncCameraUI();
    syncToolUI();
    syncInstrumentsUI();
    setSaveUiState('saved');
    SmartBoard.Canvas.markInkDirty();

    // Expose read-only debug hook for automated browser inspection
    SmartBoard.getState = () => ({
      board,
      activePage: getActivePage(),
      prefs,
      selectedObjectId,
      instruments: SmartBoard.Instruments ? SmartBoard.Instruments.getUIState() : null,
      isDirty,
      swRegistered
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
