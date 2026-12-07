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

  const UI_ZOOM_MIN = 0.7;
  const UI_ZOOM_MAX = 1.5;
  const UI_ZOOM_STEP = 0.1;
  const UI_ZOOM_DEFAULT = 1.0;

  let board = null;
  let prefs = null;
  let selectedObjectId = null;
  let selectedIds = [];
  let clipboardObjects = [];
  let pasteOffsetCount = 0;
  const pageHistory = new Map(); // pageId -> { undoStack: [], redoStack: [] }
  let autoSaveTimer = null;
  let isDirty = false;
  let isSaving = false;
  let saveQueued = false;
  let pendingConfirmAction = null;
  let promptResolveCallback = null;
  let openPopoverId = null;
  let lastPopoverOpenedAt = 0;
  let backdropPointerDown = false;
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
    dom.fsFloatingToolbar = document.getElementById('fullscreen-floating-toolbar');
    dom.btnFsColor = document.getElementById('btn-fs-color');
    dom.fsColorSwatch = document.getElementById('fs-color-swatch');
    dom.btnFsEraser = document.getElementById('btn-fs-eraser');
    dom.fsEraserShapeBadge = document.getElementById('fs-eraser-shape-badge');
    dom.btnFsSelect = document.getElementById('btn-fs-select');
    dom.btnFsUndo = document.getElementById('btn-fs-undo');
    dom.btnFsRedo = document.getElementById('btn-fs-redo');
    dom.btnCloseStylePopover = document.getElementById('btn-close-style-popover');
    dom.btnEditLayout = document.getElementById('btn-edit-layout');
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
    dom.quickGraphControls = document.getElementById('quick-graph-controls');
    dom.quickGraphName = document.getElementById('quick-graph-name');
    dom.quickGraphEq = document.getElementById('quick-graph-eq');
    dom.quickGraphPtWrap = document.getElementById('quick-graph-pt-wrap');
    dom.quickGraphPtX = document.getElementById('quick-graph-pt-x');
    dom.quickGraphPtY = document.getElementById('quick-graph-pt-y');
    dom.btnGraphQuickApply = document.getElementById('btn-graph-quick-apply');
    dom.btnGraphQuickVis = document.getElementById('btn-graph-quick-vis');

    dom.quickGeom3DControls = document.getElementById('quick-geom3d-controls');
    dom.quick3DName = document.getElementById('quick-3d-name');
    dom.wrap3DD1 = document.getElementById('wrap-3d-d1');
    dom.lbl3DD1 = document.getElementById('lbl-3d-d1');
    dom.q3dD1 = document.getElementById('q3d-d1');
    dom.wrap3DD2 = document.getElementById('wrap-3d-d2');
    dom.lbl3DD2 = document.getElementById('lbl-3d-d2');
    dom.q3dD2 = document.getElementById('q3d-d2');
    dom.wrap3DD3 = document.getElementById('wrap-3d-d3');
    dom.lbl3DD3 = document.getElementById('lbl-3d-d3');
    dom.q3dD3 = document.getElementById('q3d-d3');
    dom.q3dLabel = document.getElementById('q3d-label');
    dom.btn3DApply = document.getElementById('btn-3d-apply');
    dom.btn3DRotate = document.getElementById('btn-3d-rotate');
    dom.btn3DLabels = document.getElementById('btn-3d-labels');
    dom.btn3DHiddenEdges = document.getElementById('btn-3d-hidden-edges');
    dom.q3dStrokeStyle = document.getElementById('q3d-stroke-style');

    dom.btnGraphPlacePlane = document.getElementById('btn-graph-place-plane');
    dom.btnGraphTogglePlane = document.getElementById('btn-graph-toggle-plane');
    dom.gridScaleX = document.getElementById('grid-scale-x');
    dom.gridScaleY = document.getElementById('grid-scale-y');
    dom.gridStep = document.getElementById('grid-step');
    dom.gridMinor = document.getElementById('grid-minor');
    dom.gridPlaneW = document.getElementById('grid-plane-w');
    dom.gridPlaneH = document.getElementById('grid-plane-h');
    dom.chkGridShow = document.getElementById('chk-grid-show');
    dom.chkGridLabels = document.getElementById('chk-grid-labels');
    dom.chkGridQuadrants = document.getElementById('chk-grid-quadrants');
    dom.chkGridSnap = document.getElementById('chk-grid-snap');
    dom.gridAxisColor = document.getElementById('grid-axis-color');
    dom.gridLineColor = document.getElementById('grid-line-color');
    dom.btnGridApplySettings = document.getElementById('btn-grid-apply-settings');

    dom.plotPtX = document.getElementById('plot-pt-x');
    dom.plotPtY = document.getElementById('plot-pt-y');
    dom.plotPtLabel = document.getElementById('plot-pt-label');
    dom.btnPlotPoint = document.getElementById('btn-plot-point');
    dom.btnPlotPointTool = document.getElementById('btn-plot-point-tool');

    dom.lineEqMeta = document.getElementById('line-eq-meta');
    dom.lineEqInput = document.getElementById('line-eq-input');
    dom.btnPlotLine = document.getElementById('btn-plot-line');

    dom.funcEqInput = document.getElementById('func-eq-input');
    dom.funcXmin = document.getElementById('func-xmin');
    dom.funcXmax = document.getElementById('func-xmax');
    dom.btnPlotFunc = document.getElementById('btn-plot-func');
    dom.btnRefreshAnalysis = document.getElementById('btn-refresh-analysis');
    dom.graphAnalysisResults = document.getElementById('graph-analysis-results');
    dom.graphObjectsList = document.getElementById('graph-objects-list');
    dom.quickSelectModeControls = document.getElementById('quick-select-mode-controls');
    dom.btnSelAll = document.getElementById('btn-sel-all');
    dom.btnSelPasteQuick = document.getElementById('btn-sel-paste-quick');
    dom.quickSelectionActions = document.getElementById('quick-selection-actions');
    dom.selCountChip = document.getElementById('sel-count-chip');
    dom.btnEditSelectedText = document.getElementById('btn-edit-selected-text');
    dom.btnSelCopy = document.getElementById('btn-sel-copy');
    dom.btnSelCut = document.getElementById('btn-sel-cut');
    dom.btnSelPaste = document.getElementById('btn-sel-paste');
    dom.btnSelDuplicate = document.getElementById('btn-sel-duplicate');
    dom.btnSelRotate = document.getElementById('btn-sel-rotate');
    dom.btnSelGroup = document.getElementById('btn-sel-group');
    dom.btnSelUngroup = document.getElementById('btn-sel-ungroup');
    dom.btnSelClear = document.getElementById('btn-sel-clear');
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
    dom.popoverImport = document.getElementById('popover-import');
    dom.btnImport = document.getElementById('btn-import');
    dom.fileInputImage = document.getElementById('file-input-image');
    dom.fileInputPdf = document.getElementById('file-input-pdf');
    dom.btnImportImage = document.getElementById('btn-import-image');
    dom.btnImportPdf = document.getElementById('btn-import-pdf');
    dom.chkImportLock = document.getElementById('chk-import-lock');
    dom.importProgressWrap = document.getElementById('import-progress-wrap');
    dom.importProgressText = document.getElementById('import-progress-text');
    dom.importProgressBar = document.getElementById('import-progress-bar');
    dom.mediaLayersList = document.getElementById('media-layers-list');
    dom.dropZoneOverlay = document.getElementById('drop-zone-overlay');

    dom.quickMediaControls = document.getElementById('quick-media-controls');
    dom.quickMediaName = document.getElementById('quick-media-name');
    dom.pdfNavWrap = document.getElementById('pdf-nav-wrap');
    dom.btnPdfPrev = document.getElementById('btn-pdf-prev');
    dom.pdfPageInput = document.getElementById('pdf-page-input');
    dom.pdfTotalPages = document.getElementById('pdf-total-pages');
    dom.btnPdfNext = document.getElementById('btn-pdf-next');
    dom.btnPdfZoomOut = document.getElementById('btn-pdf-zoom-out');
    dom.pdfZoomReadout = document.getElementById('pdf-zoom-readout');
    dom.btnPdfZoomIn = document.getElementById('btn-pdf-zoom-in');
    dom.btnMediaFitPage = document.getElementById('btn-media-fit-page');
    dom.btnMediaFitWidth = document.getElementById('btn-media-fit-width');
    dom.btnMediaOrigSize = document.getElementById('btn-media-orig-size');
    dom.btnMediaCenter = document.getElementById('btn-media-center');
    dom.btnMediaRotate = document.getElementById('btn-media-rotate');
    dom.btnMediaForward = document.getElementById('btn-media-forward');
    dom.btnMediaBackward = document.getElementById('btn-media-backward');
    dom.btnMediaLock = document.getElementById('btn-media-lock');
    dom.btnMediaVis = document.getElementById('btn-media-vis');
    dom.btnMediaDelete = document.getElementById('btn-media-delete');

    dom.popoverExport = document.getElementById('popover-export');
    dom.btnExportOriginalPdf = document.getElementById('btn-export-original-pdf');

    dom.zoomReadout = document.getElementById('btn-zoom-reset');
    dom.btnZoomIn = document.getElementById('btn-zoom-in');
    dom.btnZoomOut = document.getElementById('btn-zoom-out');
    dom.btnFitScreen = document.getElementById('btn-fit-screen');

    dom.uiZoomGroup = document.getElementById('ui-zoom-group');
    dom.uiZoomReadout = document.getElementById('btn-ui-zoom-reset');
    dom.btnUiZoomIn = document.getElementById('btn-ui-zoom-in');
    dom.btnUiZoomOut = document.getElementById('btn-ui-zoom-out');

    dom.btnOrientation = document.getElementById('btn-orientation');
    dom.btnOrientationAuto = document.getElementById('btn-orientation-auto');
    dom.orientationLabel = document.getElementById('orientation-label');
    dom.iconOrientPortrait = document.querySelector('.icon-orient-portrait');
    dom.iconOrientLandscape = document.querySelector('.icon-orient-landscape');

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
    selectedIds = selectedIds.filter((sid) => sid !== id);
    selectedObjectId = selectedIds.length === 1 ? selectedIds[0] : null;
    SmartBoard.Canvas.markInkDirty();
    scheduleAutoSave();
    syncSelectionUI();
  }

  function setSelectedIds(ids) {
    const page = getActivePage();
    const seen = new Set();
    const clean = [];
    if (page && Array.isArray(page.objects)) {
      for (const id of ids || []) {
        if (seen.has(id)) continue;
        const obj = page.objects.find((o) => o.id === id);
        if (obj && (!SmartBoard.Selection || SmartBoard.Selection.isSelectable(obj))) {
          seen.add(id);
          clean.push(id);
        }
      }
    }
    selectedIds = clean;
    selectedObjectId = clean.length === 1 ? clean[0] : null;
    syncSelectionUI();
    SmartBoard.Canvas.requestRender();
  }

  function getSelectedObjects(page = getActivePage()) {
    if (!page || !Array.isArray(page.objects)) return [];
    const idSet = new Set(selectedIds);
    return page.objects.filter((o) => idSet.has(o.id) && (!SmartBoard.Selection || SmartBoard.Selection.isSelectable(o)));
  }

  function deleteSelectedObjects() {
    const page = getActivePage();
    if (!page || selectedIds.length === 0) return;
    const targets = getSelectedObjects(page);
    if (targets.length === 0) return;
    const removeSet = new Set(targets.map((o) => o.id));
    pushUndoSnapshot();
    page.objects = page.objects.filter((o) => !removeSet.has(o.id));
    selectedIds = [];
    selectedObjectId = null;
    SmartBoard.Canvas.markInkDirty();
    scheduleAutoSave();
    syncSelectionUI();
  }

  function copySelectedObjects() {
    const objs = getSelectedObjects();
    if (objs.length === 0) return false;
    clipboardObjects = JSON.parse(JSON.stringify(objs));
    pasteOffsetCount = 0;
    syncSelectionUI();
    showToast(`Copied ${objs.length} ${objs.length === 1 ? 'item' : 'items'}`, 'success');
    return true;
  }

  function cutSelectedObjects() {
    if (!copySelectedObjects()) return false;
    deleteSelectedObjects();
    return true;
  }

  function pasteClipboardObjects() {
    const page = getActivePage();
    if (!page || !clipboardObjects.length || !SmartBoard.Selection) return false;
    pasteOffsetCount += 1;
    const shift = 24 * pasteOffsetCount;
    const clones = SmartBoard.Selection.cloneObjects(
      clipboardObjects,
      shift,
      shift,
      (obj, dx, dy) => SmartBoard.Canvas.translateObject(obj, dx, dy, page)
    );
    commitObjects(clones);
    if (prefs.tool !== 'select') selectTool('select');
    setSelectedIds(clones.map((c) => c.id));
    return true;
  }

  function duplicateSelectedObjects() {
    const page = getActivePage();
    const objs = getSelectedObjects(page);
    if (!page || objs.length === 0 || !SmartBoard.Selection) return false;
    const clones = SmartBoard.Selection.cloneObjects(
      objs,
      24,
      24,
      (obj, dx, dy) => SmartBoard.Canvas.translateObject(obj, dx, dy, page)
    );
    commitObjects(clones);
    setSelectedIds(clones.map((c) => c.id));
    return true;
  }

  function groupSelectedObjects() {
    const page = getActivePage();
    const objs = getSelectedObjects(page);
    if (!page || objs.length < 2) return false;
    const gid = SmartBoard.Storage.createId('grp');
    const idSet = new Set(objs.map((o) => o.id));
    pushUndoSnapshot();
    page.objects = page.objects.map((o) => (idSet.has(o.id) ? { ...o, groupId: gid } : o));
    SmartBoard.Canvas.markInkDirty();
    scheduleAutoSave();
    syncSelectionUI();
    return true;
  }

  function ungroupSelectedObjects() {
    const page = getActivePage();
    const objs = getSelectedObjects(page);
    if (!page || !objs.some((o) => o.groupId)) return false;
    const idSet = new Set(objs.map((o) => o.id));
    pushUndoSnapshot();
    page.objects = page.objects.map((o) => {
      if (!idSet.has(o.id)) return o;
      const next = { ...o };
      delete next.groupId;
      return next;
    });
    SmartBoard.Canvas.markInkDirty();
    scheduleAutoSave();
    syncSelectionUI();
    return true;
  }

  function selectAllCurrentPage() {
    const page = getActivePage();
    if (!page || !SmartBoard.Selection) return;
    if (prefs.tool !== 'select') {
      selectTool('select');
    }
    const ids = SmartBoard.Selection.selectAllIds(page);
    setSelectedIds(ids);
  }

  function setSelectionMode(mode) {
    prefs.selectionMode = mode === 'lasso' ? 'lasso' : 'rectangle';
    SmartBoard.Storage.savePrefs(prefs);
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
    setSelectedIds(selectedIds);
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
    setSelectedIds(selectedIds);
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
    const canUndo = hist.undoStack.length > 0;
    const canRedo = hist.redoStack.length > 0;
    dom.btnUndo.disabled = !canUndo;
    dom.btnRedo.disabled = !canRedo;
    if (dom.btnFsUndo) dom.btnFsUndo.disabled = !canUndo;
    if (dom.btnFsRedo) dom.btnFsRedo.disabled = !canRedo;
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

  function clampUiScale(val) {
    const n = Math.round((Number(val) || UI_ZOOM_DEFAULT) * 10) / 10;
    return Math.max(UI_ZOOM_MIN, Math.min(UI_ZOOM_MAX, n));
  }

  function syncUiZoomUI() {
    const scale = clampUiScale(prefs?.uiScale ?? UI_ZOOM_DEFAULT);
    const pct = Math.round(scale * 100);
    if (dom.uiZoomReadout) dom.uiZoomReadout.textContent = `${pct}%`;
    if (dom.btnUiZoomOut) dom.btnUiZoomOut.disabled = scale <= UI_ZOOM_MIN + 0.001;
    if (dom.btnUiZoomIn) dom.btnUiZoomIn.disabled = scale >= UI_ZOOM_MAX - 0.001;
  }

  function applyUiScale(nextScale, { save = true } = {}) {
    const scale = clampUiScale(nextScale);
    if (prefs) prefs.uiScale = scale;
    document.documentElement.style.setProperty('--ui-scale', String(scale));
    syncUiZoomUI();
    if (save && prefs) SmartBoard.Storage.savePrefs(prefs);
    if (openPopoverId) closePopovers();
    requestAnimationFrame(() => {
      if (SmartBoard.Canvas) SmartBoard.Canvas.resize();
    });
  }

  function resolveOrientation(mode = prefs?.orientationMode || 'auto') {
    if (mode === 'portrait' || mode === 'landscape') return mode;
    return global.innerWidth >= global.innerHeight ? 'landscape' : 'portrait';
  }

  function syncOrientationUI(mode, resolved) {
    const isPortrait = resolved === 'portrait';
    const isAuto = mode === 'auto';
    if (dom.iconOrientPortrait) dom.iconOrientPortrait.classList.toggle('hidden', !isPortrait);
    if (dom.iconOrientLandscape) dom.iconOrientLandscape.classList.toggle('hidden', isPortrait);
    if (dom.orientationLabel) dom.orientationLabel.textContent = isPortrait ? 'Portrait' : 'Landscape';
    if (dom.btnOrientation) {
      const nextLabel = isPortrait ? 'Landscape' : 'Portrait';
      dom.btnOrientation.title = `Current: ${isPortrait ? 'Portrait' : 'Landscape'}${isAuto ? ' (Auto)' : ' (Locked)'} – Switch to ${nextLabel}`;
      dom.btnOrientation.setAttribute('aria-label', `Orientation: ${isPortrait ? 'Portrait' : 'Landscape'}. Switch to ${nextLabel}`);
    }
    if (dom.btnOrientationAuto) {
      dom.btnOrientationAuto.classList.toggle('active', isAuto);
      dom.btnOrientationAuto.setAttribute('aria-pressed', String(isAuto));
    }
  }

  function applyOrientationLayout({ save = false } = {}) {
    const mode = prefs?.orientationMode || 'auto';
    const resolved = resolveOrientation(mode);
    document.body.classList.toggle('layout-portrait', resolved === 'portrait');
    document.body.classList.toggle('layout-landscape', resolved === 'landscape');
    document.body.classList.toggle('orientation-manual', mode !== 'auto');
    document.body.dataset.orientation = resolved;
    syncOrientationUI(mode, resolved);
    if (save && prefs) SmartBoard.Storage.savePrefs(prefs);
    if (openPopoverId) closePopovers();
    requestAnimationFrame(() => {
      if (SmartBoard.Canvas) SmartBoard.Canvas.resize();
    });
  }

  function setOrientationMode(mode) {
    prefs.orientationMode = (mode === 'portrait' || mode === 'landscape') ? mode : 'auto';
    applyOrientationLayout({ save: true });
  }

  function syncToolUI() {
    const tool = prefs.tool;
    dom.toolButtons.forEach((btn) => {
      const isMatch = btn.dataset.tool === tool;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-pressed', String(isMatch));
    });
    if (dom.btnFsColor) {
      const isDrawingBrush = !['eraser', 'select', 'pan', 'text'].includes(tool);
      dom.btnFsColor.classList.toggle('active', isDrawingBrush);
    }
    if (dom.btnFsEraser) {
      dom.btnFsEraser.classList.toggle('active', tool === 'eraser');
      dom.btnFsEraser.setAttribute('aria-pressed', String(tool === 'eraser'));
    }
    if (dom.btnFsSelect) {
      dom.btnFsSelect.classList.toggle('active', tool === 'select');
      dom.btnFsSelect.setAttribute('aria-pressed', String(tool === 'select'));
    }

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
    syncGeom3DUI();
    syncGraphingUI();
  }

  function getSolidDimValues(obj) {
    if (!obj) return { d1: 110, d2: 100, d3: 90 };
    switch (obj.kind) {
      case 'cube': return { d1: Math.round(obj.edge || 110), d2: 100, d3: 90 };
      case 'cuboid': return { d1: Math.round(obj.length || 150), d2: Math.round(obj.height || 100), d3: Math.round(obj.depth || 90) };
      case 'cylinder': return { d1: Math.round(obj.radius || 55), d2: Math.round(obj.height || 140), d3: 90 };
      case 'cone': return { d1: Math.round(obj.radius || 60), d2: Math.round(obj.height || 140), d3: 90 };
      case 'sphere': return { d1: Math.round(obj.radius || 70), d2: 100, d3: 90 };
      case 'triangular-prism': return { d1: Math.round(obj.baseWidth || 110), d2: Math.round(obj.baseHeight || 95), d3: Math.round(obj.prismLength || 110) };
      case 'square-pyramid': return { d1: Math.round(obj.baseSize || 130), d2: Math.round(obj.height || 145), d3: 90 };
      default: return { d1: 110, d2: 100, d3: 90 };
    }
  }

  function applySolidDimValues(obj, d1, d2, d3) {
    const next = { ...obj };
    const k = next.kind;
    const clampV = (v, min, max) => Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));
    if (k === 'cube') {
      next.edge = clampV(d1, 36, 420);
    } else if (k === 'cuboid') {
      next.length = clampV(d1, 40, 520);
      next.height = clampV(d2, 36, 460);
      next.depth = clampV(d3, 24, 340);
    } else if (k === 'cylinder' || k === 'cone') {
      next.radius = clampV(d1, 20, 280);
      next.height = clampV(d2, 40, 520);
    } else if (k === 'sphere') {
      next.radius = clampV(d1, 24, 320);
    } else if (k === 'triangular-prism') {
      next.baseWidth = clampV(d1, 36, 420);
      next.baseHeight = clampV(d2, 36, 420);
      next.prismLength = clampV(d3, 24, 340);
    } else if (k === 'square-pyramid') {
      next.baseSize = clampV(d1, 40, 440);
      next.height = clampV(d2, 40, 520);
    }
    return next;
  }

  function syncGeom3DUI() {
    if (!SmartBoard.Geometry3D || !dom.quickGeom3DControls) return;
    const page = getActivePage();
    const selObj = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
    const isSel3D = Boolean(selObj && selObj.type === 'geometry3d');
    const show = prefs.tool === 'geometry3d' || isSel3D;
    const activeKind = isSel3D ? selObj.kind : (prefs.solid3dKind || 'cube');
    const meta = SmartBoard.Geometry3D.SOLID_CATALOG[activeKind] || SmartBoard.Geometry3D.SOLID_CATALOG.cube;

    if (dom.popoverInstruments) {
      dom.popoverInstruments.querySelectorAll('.geom3d-option-btn').forEach((btn) => {
        const match = prefs.tool === 'geometry3d' && btn.dataset.geom3dTool === (prefs.solid3dKind || 'cube');
        btn.classList.toggle('active', match);
        btn.setAttribute('aria-pressed', String(match));
      });
    }
    if (dom.btnToolInstruments) {
      const hasInst = SmartBoard.Instruments && SmartBoard.Instruments.getVisibleIds().length > 0;
      dom.btnToolInstruments.classList.toggle('has-active-inst', hasInst || prefs.tool === 'geometry' || prefs.tool === 'geometry3d');
    }

    dom.quickGeom3DControls.classList.toggle('hidden', !show);
    if (!show) return;

    dom.quick3DName.textContent = meta.label;
    dom.wrap3DD1.classList.toggle('hidden', !meta.d1Label);
    if (meta.d1Label) dom.lbl3DD1.textContent = meta.d1Label;
    dom.wrap3DD2.classList.toggle('hidden', !meta.d2Label);
    if (meta.d2Label) dom.lbl3DD2.textContent = meta.d2Label;
    dom.wrap3DD3.classList.toggle('hidden', !meta.d3Label);
    if (meta.d3Label) dom.lbl3DD3.textContent = meta.d3Label;

    const refObj = isSel3D ? selObj : SmartBoard.Geometry3D.createDefaultSolid(activeKind, { x: 0, y: 0 }, {});
    const dims = getSolidDimValues(refObj);
    if (document.activeElement !== dom.q3dD1) dom.q3dD1.value = dims.d1;
    if (document.activeElement !== dom.q3dD2) dom.q3dD2.value = dims.d2;
    if (document.activeElement !== dom.q3dD3) dom.q3dD3.value = dims.d3;
    if (document.activeElement !== dom.q3dLabel) dom.q3dLabel.value = isSel3D ? (selObj.label || '') : (prefs.solid3dLabel || '');

    const labelsOn = isSel3D ? selObj.showLabels !== false : (prefs.geomLabels !== false);
    dom.btn3DLabels.classList.toggle('active', labelsOn);
    dom.btn3DLabels.setAttribute('aria-pressed', String(labelsOn));

    const hiddenOn = isSel3D ? selObj.showHiddenEdges !== false : (prefs.solid3dHiddenEdges !== false);
    dom.btn3DHiddenEdges.classList.toggle('active', hiddenOn);
    dom.btn3DHiddenEdges.setAttribute('aria-pressed', String(hiddenOn));

    dom.q3dStrokeStyle.value = isSel3D ? (selObj.strokeStyle || 'solid') : (prefs.solid3dStrokeStyle || 'solid');
    const effFill = isSel3D ? (selObj.fillMode || 'tinted') : (prefs.fillMode || 'tinted');
    dom.quickGeom3DControls.querySelectorAll('.fill-opt-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.fill === effFill);
    });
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
    if (dom.fsEraserShapeBadge) {
      dom.fsEraserShapeBadge.classList.toggle('square', eShape === 'square');
      dom.fsEraserShapeBadge.classList.toggle('circle', eShape !== 'square');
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
    if (dom.fsColorSwatch) dom.fsColorSwatch.style.background = resolvedColor;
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

  function readGridSettingsFromUI() {
    return {
      pxPerUnitX: Number(dom.gridScaleX?.value || 40),
      pxPerUnitY: Number(dom.gridScaleY?.value || 40),
      unitStepX: Number(dom.gridStep?.value || 1),
      unitStepY: Number(dom.gridStep?.value || 1),
      minorDivisions: Number(dom.gridMinor?.value || 2),
      width: Number(dom.gridPlaneW?.value || 640),
      height: Number(dom.gridPlaneH?.value || 440),
      showGrid: dom.chkGridShow ? dom.chkGridShow.checked : true,
      showLabels: dom.chkGridLabels ? dom.chkGridLabels.checked : true,
      showQuadrants: dom.chkGridQuadrants ? dom.chkGridQuadrants.checked : false,
      snapToGrid: dom.chkGridSnap ? dom.chkGridSnap.checked : false,
      axisColor: dom.gridAxisColor?.value || '',
      gridColor: dom.gridLineColor?.value || ''
    };
  }

  function ensurePlaneContext(page) {
    const existing = SmartBoard.Graphing.findActivePlane(page);
    if (existing) {
      return { plane: existing, pCtx: SmartBoard.Graphing.getPlaneContext(null, page), autoCreatedPlane: null };
    }
    const vp = SmartBoard.Canvas.getViewportSize();
    const center = SmartBoard.Canvas.screenToWorld(vp.width * 0.5, vp.height * 0.5, page.camera);
    const createdPlane = SmartBoard.Graphing.createPlane(center, readGridSettingsFromUI());
    return { plane: createdPlane, pCtx: createdPlane, autoCreatedPlane: createdPlane };
  }

  function commitGraphItem(obj, autoCreatedPlane) {
    if (autoCreatedPlane) {
      commitObjects([autoCreatedPlane, obj]);
    } else {
      commitObject(obj);
    }
    syncGraphingUI();
  }

  function syncGraphingUI() {
    if (!SmartBoard.Graphing) return;
    const page = getActivePage();
    if (!page) return;
    const plane = SmartBoard.Graphing.findActivePlane(page);

    if (plane && dom.gridScaleX) {
      dom.gridScaleX.value = plane.pxPerUnitX;
      dom.gridScaleY.value = plane.pxPerUnitY;
      dom.gridStep.value = plane.unitStepX;
      dom.gridMinor.value = plane.minorDivisions;
      dom.gridPlaneW.value = plane.width;
      dom.gridPlaneH.value = plane.height;
      dom.chkGridShow.checked = plane.showGrid !== false;
      dom.chkGridLabels.checked = plane.showLabels !== false;
      dom.chkGridQuadrants.checked = Boolean(plane.showQuadrants);
      dom.chkGridSnap.checked = Boolean(plane.snapToGrid);
    }

    // Angle mode toggle buttons
    const curAngleMode = prefs.funcAngleMode === 'deg' ? 'deg' : 'rad';
    document.querySelectorAll('.func-angle-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.angleMode === curAngleMode);
    });
    if (dom.btnPlotPointTool) {
      dom.btnPlotPointTool.classList.toggle('active', prefs.tool === 'plot-point');
    }

    // Live linear eq meta preview
    if (dom.lineEqInput && dom.lineEqMeta) {
      const lp = SmartBoard.Graphing.parseLinearEquation(dom.lineEqInput.value);
      dom.lineEqMeta.textContent = !lp.ok
        ? 'invalid'
        : lp.isVertical
          ? `x=${Number(lp.xIntercept.toFixed(2))}`
          : `m=${Number(lp.slope.toFixed(2))}, b=${Number(lp.yIntercept.toFixed(2))}`;
    }

    // Plotted graph objects list
    if (dom.graphObjectsList) {
      const items = (page.objects || []).filter((o) => o.type === 'graph');
      dom.graphObjectsList.innerHTML = '';
      for (const item of items) {
        const row = document.createElement('div');
        row.className = 'graph-obj-item';
        const title = document.createElement('span');
        title.className = 'graph-obj-item-title';
        title.textContent = item.kind === 'plane'
          ? `Plane (${item.width}×${item.height})`
          : item.kind === 'plot-point'
            ? `${item.label || 'Pt'} (${item.mx}, ${item.my})`
            : item.equation || item.kind;
        const actions = document.createElement('div');
        actions.className = 'graph-obj-item-actions';

        const selBtn = document.createElement('button');
        selBtn.type = 'button';
        selBtn.className = 'mini-action-btn';
        selBtn.textContent = 'Select';
        selBtn.addEventListener('click', () => {
          selectTool('select');
          selectedObjectId = item.id;
          syncSelectionUI();
          SmartBoard.Canvas.requestRender();
        });

        const visBtn = document.createElement('button');
        visBtn.type = 'button';
        visBtn.className = 'mini-action-btn';
        visBtn.textContent = item.visible === false ? 'Show' : 'Hide';
        visBtn.addEventListener('click', () => {
          updateObject({ ...item, visible: item.visible === false });
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'mini-action-btn danger';
        delBtn.textContent = 'Del';
        delBtn.addEventListener('click', () => {
          deleteObjectById(item.id);
        });

        actions.appendChild(selBtn);
        actions.appendChild(visBtn);
        actions.appendChild(delBtn);
        row.appendChild(title);
        row.appendChild(actions);
        dom.graphObjectsList.appendChild(row);
      }
    }

    // Graph analysis summary
    const analysis = SmartBoard.Graphing.analyzePage(page, selectedObjectId);
    if (dom.graphAnalysisResults) {
      const lines = [];
      if (analysis.selectedPoint) {
        lines.push(`Selected: ${analysis.selectedPoint.label} (${analysis.selectedPoint.mx}, ${analysis.selectedPoint.my})`);
      }
      if (analysis.intercepts) {
        const xi = analysis.intercepts.xIntercepts.length > 0 ? analysis.intercepts.xIntercepts.map((x) => `(${x}, 0)`).join(', ') : 'None';
        const yi = analysis.intercepts.yIntercept !== null ? `(0, ${analysis.intercepts.yIntercept})` : 'None';
        const slopePart = analysis.intercepts.slope !== null ? ` · Slope m=${analysis.intercepts.slope}` : '';
        lines.push(`${analysis.intercepts.equation}: X-int ${xi} · Y-int ${yi}${slopePart}`);
      }
      if (analysis.twoPoint) {
        const tp = analysis.twoPoint;
        const sl = tp.slope !== null ? tp.slope : 'Undef';
        lines.push(`2-Pt: Slope=${sl} · Dist=${tp.distance} · Mid=(${tp.midpoint.mx}, ${tp.midpoint.my})`);
      }
      if (analysis.intersections.length > 0) {
        lines.push(`Intersections: ${analysis.intersections.map((it) => `(${it.mx}, ${it.my})`).join(', ')}`);
      }
      dom.graphAnalysisResults.innerHTML = '';
      if (lines.length === 0) {
        dom.graphAnalysisResults.textContent = 'Place a plane, plot points or graphs to inspect intercepts, slope, distance, midpoint & intersections.';
      } else {
        for (const l of lines) {
          const d = document.createElement('div');
          d.textContent = l;
          dom.graphAnalysisResults.appendChild(d);
        }
      }
    }

    // Contextual Quick Graph Controls for selected graph object
    const selObj = selectedObjectId ? (page.objects || []).find((o) => o.id === selectedObjectId) : null;
    const isSelGraph = selObj && selObj.type === 'graph';
    if (dom.quickGraphControls) {
      dom.quickGraphControls.classList.toggle('hidden', !isSelGraph);
      if (isSelGraph) {
        const isPt = selObj.kind === 'plot-point';
        const isEq = selObj.kind === 'line-graph' || selObj.kind === 'function-graph';
        dom.quickGraphName.textContent = selObj.kind === 'plane'
          ? 'Plane'
          : isPt
            ? `${selObj.label || 'P'}(${selObj.mx}, ${selObj.my})`
            : selObj.equation;
        dom.quickGraphEq.classList.toggle('hidden', !isEq);
        dom.quickGraphPtWrap.classList.toggle('hidden', !isPt);
        dom.btnGraphQuickApply.classList.toggle('hidden', !isPt && !isEq);
        dom.btnGraphQuickVis.textContent = selObj.visible === false ? 'Show' : 'Hide';
        if (isEq) dom.quickGraphEq.value = selObj.equation || '';
        if (isPt) {
          dom.quickGraphPtX.value = selObj.mx;
          dom.quickGraphPtY.value = selObj.my;
        }
      }
    }
  }

  function syncSelectionUI() {
    const page = getActivePage();
    const selMode = prefs.selectionMode === 'lasso' ? 'lasso' : 'rectangle';
    const hasClipboard = clipboardObjects.length > 0;

    if (dom.quickSelectModeControls) {
      dom.quickSelectModeControls.classList.toggle('hidden', prefs.tool !== 'select');
      dom.quickSelectModeControls.querySelectorAll('.sel-mode-btn').forEach((btn) => {
        const match = btn.dataset.selMode === selMode;
        btn.classList.toggle('active', match);
        btn.setAttribute('aria-pressed', String(match));
      });
      if (dom.btnSelPasteQuick) {
        dom.btnSelPasteQuick.classList.toggle('hidden', !hasClipboard || selectedIds.length > 0);
      }
    }

    const selObjs = getSelectedObjects(page);
    if (selObjs.length !== selectedIds.length) {
      selectedIds = selObjs.map((o) => o.id);
    }
    selectedObjectId = selObjs.length === 1 ? selObjs[0].id : null;

    if (selObjs.length === 0) {
      dom.quickSelectionActions.classList.add('hidden');
      dom.btnEditSelectedText.classList.add('hidden');
      if (dom.btnDockDelete) dom.btnDockDelete.disabled = true;
      syncGeometryUI();
      syncGeom3DUI();
      syncGraphingUI();
      syncMediaUI();
      return;
    }

    const allGroupedSame = selObjs.length >= 2 && selObjs.every((o) => o.groupId && o.groupId === selObjs[0].groupId);
    const anyGrouped = selObjs.some((o) => Boolean(o.groupId));

    dom.quickSelectionActions.classList.remove('hidden');
    if (dom.selCountChip) {
      dom.selCountChip.textContent = allGroupedSame
        ? `Group (${selObjs.length})`
        : `${selObjs.length} selected`;
    }
    dom.btnEditSelectedText.classList.toggle('hidden', !(selObjs.length === 1 && selObjs[0].type === 'text'));
    if (dom.btnSelPaste) dom.btnSelPaste.classList.toggle('hidden', !hasClipboard);
    if (dom.btnSelGroup) dom.btnSelGroup.classList.toggle('hidden', !(selObjs.length >= 2 && !allGroupedSame));
    if (dom.btnSelUngroup) dom.btnSelUngroup.classList.toggle('hidden', !anyGrouped);
    if (dom.btnDockDelete) dom.btnDockDelete.disabled = false;
    syncGeometryUI();
    syncGeom3DUI();
    syncGraphingUI();
    syncMediaUI();
  }

  function getActiveMediaTarget(page = getActivePage()) {
    if (!page || !Array.isArray(page.objects)) return null;
    if (selectedIds.length === 1) {
      const sel = page.objects.find((o) => o.id === selectedIds[0]);
      if (sel && sel.type === 'media') return sel;
    }
    const pdfItem = page.objects.find((o) => o.type === 'media' && o.mediaKind === 'pdf-page');
    if (pdfItem) return pdfItem;
    return page.objects.find((o) => o.type === 'media') || null;
  }

  function renderMediaLayersList(page) {
    if (!dom.mediaLayersList) return;
    dom.mediaLayersList.innerHTML = '';
    const mediaItems = (page?.objects || []).filter((o) => o.type === 'media');
    if (mediaItems.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'popover-hint';
      empty.textContent = 'No imported images or PDFs on this page.';
      dom.mediaLayersList.appendChild(empty);
      return;
    }
    for (let i = mediaItems.length - 1; i >= 0; i--) {
      const m = mediaItems[i];
      const row = document.createElement('div');
      row.className = 'media-layer-item';

      const nameEl = document.createElement('span');
      nameEl.className = 'media-layer-name';
      nameEl.textContent = m.mediaKind === 'pdf-page' ? `${m.name} (p.${m.pageNum})` : (m.name || 'Image');
      row.appendChild(nameEl);

      const acts = document.createElement('div');
      acts.className = 'media-layer-actions';

      const mkBtn = (txt, title, cls, handler) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `mini-action-btn ${cls || ''}`.trim();
        b.textContent = txt;
        b.title = title;
        b.addEventListener('click', handler);
        return b;
      };

      if (!m.locked && m.visible !== false) {
        acts.appendChild(mkBtn('Sel', 'Select Object', '', () => {
          closePopovers();
          if (prefs.tool !== 'select') selectTool('select');
          setSelectedIds([m.id]);
        }));
      }
      acts.appendChild(mkBtn(m.locked ? 'Unlock' : 'Lock', 'Toggle Lock', m.locked ? 'active' : '', () => {
        updateObject({ ...m, locked: !m.locked });
        if (!m.locked && selectedIds.includes(m.id)) {
          setSelectedIds(selectedIds.filter((id) => id !== m.id));
        }
      }));
      acts.appendChild(mkBtn(m.visible === false ? 'Show' : 'Hide', 'Toggle Visibility', '', () => {
        updateObject({ ...m, visible: m.visible === false });
      }));
      acts.appendChild(mkBtn('Del', 'Delete Imported Media Only', 'danger', () => {
        deleteObjectById(m.id);
      }));
      row.appendChild(acts);
      dom.mediaLayersList.appendChild(row);
    }
  }

  function syncMediaUI() {
    const page = getActivePage();
    renderMediaLayersList(page);
    if (!dom.quickMediaControls) return;

    const sel = selectedIds.length === 1 && page ? page.objects.find((o) => o.id === selectedIds[0]) : null;
    const activeMedia = getActiveMediaTarget(page);
    const hasPdfOnPage = Boolean(activeMedia && activeMedia.mediaKind === 'pdf-page');
    const show = Boolean((sel && sel.type === 'media') || hasPdfOnPage);

    dom.quickMediaControls.classList.toggle('hidden', !show);
    if (!show || !activeMedia) return;

    const isPdf = activeMedia.mediaKind === 'pdf-page';
    if (dom.quickMediaName) {
      dom.quickMediaName.textContent = isPdf
        ? `PDF p.${activeMedia.pageNum}/${activeMedia.totalPages}`
        : (activeMedia.name || 'Image').slice(0, 14);
    }
    if (dom.pdfNavWrap) {
      dom.pdfNavWrap.classList.toggle('hidden', !isPdf);
      if (isPdf) {
        dom.pdfPageInput.value = activeMedia.pageNum || 1;
        dom.pdfPageInput.max = activeMedia.totalPages || 1;
        dom.pdfTotalPages.textContent = `/ ${activeMedia.totalPages || 1}`;
        dom.pdfZoomReadout.textContent = `${Math.round((activeMedia.pdfScale || 1) * 100)}%`;
        dom.btnPdfPrev.disabled = (activeMedia.pageNum || 1) <= 1;
        dom.btnPdfNext.disabled = (activeMedia.pageNum || 1) >= (activeMedia.totalPages || 1);
      }
    }
    if (dom.btnMediaLock) {
      dom.btnMediaLock.textContent = activeMedia.locked ? 'Unlock' : 'Lock';
      dom.btnMediaLock.classList.toggle('active', Boolean(activeMedia.locked));
      dom.btnMediaLock.setAttribute('aria-pressed', String(Boolean(activeMedia.locked)));
    }
    if (dom.btnMediaVis) {
      dom.btnMediaVis.textContent = activeMedia.visible === false ? 'Show' : 'Hide';
    }
    if (dom.btnMediaForward) {
      dom.btnMediaForward.classList.toggle('active', activeMedia.layer === 'front');
    }
  }

  function setImportProgress(visible, pct = 0, text = '') {
    if (!dom.importProgressWrap) return;
    dom.importProgressWrap.classList.toggle('hidden', !visible);
    if (dom.importProgressBar) dom.importProgressBar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    if (dom.importProgressText && text) dom.importProgressText.textContent = text;
  }

  let pdfImportModePref = 'pages';

  async function handleImportFiles(fileList) {
    if (!SmartBoard.Media || !fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const images = [];
    const pdfs = [];
    const unsupported = [];

    for (const f of files) {
      if (SmartBoard.Media.isSupportedImageFile(f)) images.push(f);
      else if (SmartBoard.Media.isSupportedPdfFile(f)) pdfs.push(f);
      else unsupported.push(f.name);
    }

    if (unsupported.length > 0) {
      showToast(`Unsupported file format: ${unsupported.join(', ')}. Supported: PNG, JPG, WEBP, GIF, PDF.`, 'error');
    }

    const page = getActivePage();
    const vp = SmartBoard.Canvas.getViewportSize();
    const center = SmartBoard.Canvas.screenToWorld(vp.width * 0.5, vp.height * 0.5, page.camera);
    const lockNew = Boolean(dom.chkImportLock?.checked);

    if (images.length > 0) {
      setImportProgress(true, 20, `Importing ${images.length} image(s)...`);
      const res = await SmartBoard.Media.importImageFiles(images, {
        center,
        maxWidth: Math.max(320, (vp.width || 900) * 0.68),
        maxHeight: Math.max(240, (vp.height || 600) * 0.68),
        locked: lockNew,
        onProgress: (p) => setImportProgress(true, Math.round((p.current / p.total) * 100), p.label)
      });
      setImportProgress(false);
      if (res.errors.length > 0) {
        showToast(res.errors[0], 'error');
      }
      if (res.objects.length > 0) {
        commitObjects(res.objects);
        if (!lockNew) {
          selectTool('select');
          setSelectedIds(res.objects.map((o) => o.id));
        }
        closePopovers();
        showToast(`Imported ${res.objects.length} image(s)`, 'success');
      }
    }

    for (const pdfFile of pdfs) {
      try {
        setImportProgress(true, 10, `Loading ${pdfFile.name}...`);
        const curCam = page?.camera || { panX: 0, panY: 0, zoom: 1 };
        const camZoom = Math.max(0.1, curCam.zoom || 1);
        const isPagesMode = pdfImportModePref === 'pages';
        // Mode A creates fresh pages with {panX:0, panY:0, zoom:1}; Mode B places inside current camera view
        const pdfCenter = isPagesMode
          ? { x: (vp.width || 960) * 0.5, y: (vp.height || 620) * 0.5 }
          : SmartBoard.Canvas.screenToWorld((vp.width || 960) * 0.5, (vp.height || 620) * 0.5, curCam);
        const pdfMaxWidth = isPagesMode
          ? Math.max(120, (vp.width || 960) * 0.94)
          : Math.max(120, ((vp.width || 960) / camZoom) * 0.94);
        const pdfMaxHeight = isPagesMode
          ? Math.max(120, (vp.height || 620) * 0.92)
          : Math.max(120, ((vp.height || 620) / camZoom) * 0.92);

        const res = await SmartBoard.Media.importPdfFile(pdfFile, {
          importMode: pdfImportModePref,
          pageNum: 1,
          center: pdfCenter,
          maxWidth: pdfMaxWidth,
          maxHeight: pdfMaxHeight,
          locked: lockNew,
          onProgress: (p) => setImportProgress(true, p.total ? Math.round((p.current / p.total) * 100) : 30, p.label)
        });
        setImportProgress(false);
        if (res.importMode === 'object' && res.objects?.length > 0) {
          commitObjects(res.objects);
          if (!page.camera) page.camera = { panX: 0, panY: 0, zoom: 1 };
          if (Math.abs((page.camera.zoom || 1) - 1) < 0.005 && Math.abs(page.camera.panX || 0) < 1 && Math.abs(page.camera.panY || 0) < 1) {
            page.camera.autoFitPdf = true;
          }
          if (!lockNew) {
            selectTool('select');
            setSelectedIds([res.objects[0].id]);
          }
          closePopovers();
          showToast(`Imported PDF page (${res.totalPages} pages available)`, 'success');
        } else if (res.importMode === 'pages' && res.pages?.length > 0) {
          const curMode = getActivePage()?.mode || 'blackboard';
          let firstPageId = null;
          res.pages.forEach((desc) => {
            const np = SmartBoard.Storage.createDefaultPage(board.pages.length + 1, curMode, 'plain');
            np.name = desc.pageName;
            np.camera = { panX: 0, panY: 0, zoom: 1, autoFitPdf: true };
            np.objects = [desc.mediaObj];
            board.pages.push(np);
            if (!firstPageId) firstPageId = np.id;
          });
          if (firstPageId) {
            switchToPage(firstPageId);
          }
          isDirty = true;
          await saveBoardNow(false);
          closePopovers();
          showToast(`Imported ${res.pages.length} PDF pages`, 'success');
        }
      } catch (err) {
        setImportProgress(false);
        showToast(err?.message || 'Failed to import PDF file.', 'error');
      }
    }
  }

  async function navigatePdfTarget(deltaOrPageNum, isAbsolute = false) {
    const page = getActivePage();
    const target = getActiveMediaTarget(page);
    if (!target || target.mediaKind !== 'pdf-page') return;
    const total = target.totalPages || 1;
    const nextNum = Math.max(1, Math.min(total, isAbsolute ? Math.round(Number(deltaOrPageNum) || 1) : (target.pageNum || 1) + deltaOrPageNum));
    if (nextNum === target.pageNum) {
      syncMediaUI();
      return;
    }

    // Check if imported in "Board Pages" mode (another page in board.pages matches same assetId + pageNum)
    const boardMatch = board.pages.find((p) =>
      p.id !== page.id && (p.objects || []).some((o) => o.type === 'media' && o.assetId === target.assetId && o.pageNum === nextNum)
    );
    if (boardMatch) {
      if (page.camera) {
        boardMatch.camera = {
          panX: page.camera.panX || 0,
          panY: page.camera.panY || 0,
          zoom: page.camera.zoom || 1,
          ...(typeof page.camera.autoFitPdf === 'boolean' ? { autoFitPdf: page.camera.autoFitPdf } : {})
        };
      }
      switchToPage(boardMatch.id);
      return;
    }

    // Otherwise Single Canvas Object PDF: switch rendered page inside object cleanly
    if (SmartBoard.Media) {
      const updated = await SmartBoard.Media.setPdfObjectPage(target, nextNum);
      updateObject(updated);
    }
  }

  function shiftMediaLayer(obj, dir) {
    const page = getActivePage();
    if (!page || !obj) return;
    const idx = page.objects.findIndex((o) => o.id === obj.id);
    if (idx === -1) return;
    pushUndoSnapshot();
    const next = page.objects.slice();
    if (dir === 'forward') {
      // Find next media object above idx; if none, toggle layer from 'back' to 'front' (in front of ink)
      const nextMediaIdx = next.findIndex((o, k) => k > idx && o.type === 'media');
      if (nextMediaIdx !== -1) {
        const [item] = next.splice(idx, 1);
        next.splice(nextMediaIdx, 0, item);
      } else {
        next[idx] = { ...next[idx], layer: 'front' };
      }
    } else {
      if (next[idx].layer === 'front') {
        next[idx] = { ...next[idx], layer: 'back' };
      } else {
        let prevMediaIdx = -1;
        for (let k = idx - 1; k >= 0; k--) {
          if (next[k].type === 'media') { prevMediaIdx = k; break; }
        }
        if (prevMediaIdx !== -1) {
          const [item] = next.splice(idx, 1);
          next.splice(prevMediaIdx, 0, item);
        }
      }
    }
    page.objects = next;
    SmartBoard.Canvas.markInkDirty();
    syncMediaUI();
    scheduleAutoSave();
  }

  /* ------------------------------------------------------------------------
     Color Swatches Builder
     ------------------------------------------------------------------------ */

  function applyInkColorChoice(color, adaptive) {
    prefs.color = color;
    prefs.adaptiveInk = Boolean(adaptive);
    const page = getActivePage();
    const sel = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
    const isRecolorableGeom = Boolean(sel && (sel.type === 'graph' || sel.type === 'geometry' || sel.type === 'geometry3d') && sel.kind !== 'plane');
    if (isRecolorableGeom) {
      updateObject({ ...sel, color: prefs.color, adaptiveInk: prefs.adaptiveInk });
    }
    if (prefs.tool === 'eraser' || (prefs.tool === 'select' && (!isRecolorableGeom || dom.appShell.classList.contains('zen-fullscreen')))) {
      selectTool('pen');
    }
    SmartBoard.Storage.savePrefs(prefs);
    syncStyleUI();
  }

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
        applyInkColorChoice(item.color, item.adaptive);
        if (openPopoverId === 'popover-style' && dom.appShell.classList.contains('zen-fullscreen')) {
          closePopovers();
        }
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
    [dom.popoverStyle, dom.popoverEraser, dom.popoverShapes, dom.popoverInstruments, dom.popoverBackgrounds, dom.popoverImport, dom.popoverExport].forEach((el) => {
      if (el) el.classList.add('hidden');
    });
    [dom.btnStylePopover, dom.btnFsColor, dom.btnToolEraser, dom.btnToolShapes, dom.btnToolInstruments, dom.btnBackground, dom.btnImport, dom.btnExport].forEach((btn) => {
      if (btn) btn.setAttribute('aria-expanded', 'false');
    });
  }

  function togglePopover(popoverEl, anchorEl) {
    const id = popoverEl.id;
    const isAlreadyOpen = openPopoverId === id;
    closePopovers();
    if (isAlreadyOpen) return;

    openPopoverId = id;
    lastPopoverOpenedAt = performance.now();
    backdropPointerDown = false;
    dom.popoverBackdrop.classList.remove('hidden');
    popoverEl.classList.remove('hidden');
    if (anchorEl) anchorEl.setAttribute('aria-expanded', 'true');

    // Smart viewport-safe positioning (use layout offsetWidth/offsetHeight so CSS scale animation doesn't skew edges)
    const anchorRect = anchorEl.getBoundingClientRect();
    const popRect = popoverEl.getBoundingClientRect();
    const popW = Math.max(popoverEl.offsetWidth || 0, popRect.width);
    const popH = Math.max(popoverEl.offsetHeight || 0, popRect.height);
    const vw = global.innerWidth;
    const vh = global.innerHeight;
    const margin = 8;

    let left = anchorRect.left;
    let top = anchorRect.bottom + 8;

    // Right-side floating fullscreen toolbar: open cleanly to the LEFT of the toolbar container
    const isPortraitLayout = document.body.classList.contains('layout-portrait');
    const fsToolbar = anchorEl.closest('#fullscreen-floating-toolbar');
    if (fsToolbar) {
      const tbRect = fsToolbar.getBoundingClientRect();
      left = tbRect.left - popW - 10;
      top = anchorRect.top + (anchorRect.height - popH) * 0.5;
    } else if (anchorRect.top > vh * 0.6) {
      top = anchorRect.top - popH - 8;
    } else if (anchorEl.closest('.tool-dock') && !isPortraitLayout) {
      left = anchorRect.right + 10;
      top = anchorRect.top;
    }

    // Clamp cleanly within viewport
    left = Math.max(margin, Math.min(left, vw - popW - margin));
    top = Math.max(margin, Math.min(top, vh - popH - margin));

    popoverEl.style.left = `${left}px`;
    popoverEl.style.top = `${top}px`;
  }

  function closeAllModals() {
    dom.modalBackdrop.classList.add('hidden');
    [dom.modalPages, dom.modalBoards, dom.modalConfirmClear, dom.modalInstall, dom.modalShortcuts, dom.modalPrompt, document.getElementById('modal-confirm-reset-layout')].forEach((m) => {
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
    const prev = getActivePage();
    const target = board.pages.find((p) => p.id === pageId);
    if (!target) return;
    if (prev && prev.id !== target.id && prev.camera) {
      const prevPdf = (prev.objects || []).find((o) => o.type === 'media' && o.mediaKind === 'pdf-page');
      const nextPdf = (target.objects || []).find((o) => o.type === 'media' && o.mediaKind === 'pdf-page');
      if (prevPdf && nextPdf && prevPdf.assetId === nextPdf.assetId) {
        target.camera = {
          panX: prev.camera.panX || 0,
          panY: prev.camera.panY || 0,
          zoom: prev.camera.zoom || 1,
          ...(typeof prev.camera.autoFitPdf === 'boolean' ? { autoFitPdf: prev.camera.autoFitPdf } : {})
        };
      }
    }
    board.activePageId = target.id;
    selectedIds = [];
    selectedObjectId = null;
    if (SmartBoard.Canvas.syncPdfViewportOnSwitch) {
      SmartBoard.Canvas.syncPdfViewportOnSwitch(target);
    }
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
      selectedIds = [];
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
    const page = getActivePage();
    const sel = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
    if (sel && (sel.type === 'graph' || sel.type === 'geometry' || sel.type === 'geometry3d') && sel.kind !== 'plane') {
      updateObject({ ...sel, size: num });
    }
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

  let wasNativeFullscreen = false;

  async function enterFullscreenMode() {
    const doc = document;
    if (SmartBoard.UICustomizer?.isEditMode()) {
      SmartBoard.UICustomizer.cancelAndExit();
    }
    if (openPopoverId) closePopovers();
    dom.appShell.classList.add('zen-fullscreen');
    syncFullscreenUI();
    try {
      if (doc.documentElement.requestFullscreen && !doc.fullscreenElement) {
        await doc.documentElement.requestFullscreen();
        wasNativeFullscreen = true;
      }
    } catch (_err) {
      // Distraction-free Zen fullscreen works even if browser blocks native Fullscreen API
    }
    syncFullscreenUI();
  }

  async function exitFullscreenMode() {
    const doc = document;
    if (openPopoverId) closePopovers();
    dom.appShell.classList.remove('zen-fullscreen');
    wasNativeFullscreen = false;
    try {
      if ((doc.fullscreenElement || doc.webkitFullscreenElement) && doc.exitFullscreen) {
        await doc.exitFullscreen();
      }
    } catch (_err) {
      // Ignore native exit errors cleanly
    }
    if (SmartBoard.UICustomizer?.reapplySavedLayout) {
      SmartBoard.UICustomizer.reapplySavedLayout();
    }
    syncFullscreenUI();
  }

  async function toggleFullscreen() {
    const isActive = Boolean(
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      dom.appShell.classList.contains('zen-fullscreen')
    );
    if (!isActive) {
      await enterFullscreenMode();
    } else {
      await exitFullscreenMode();
    }
  }

  function handleNativeFullscreenChange() {
    const nowNative = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    if (wasNativeFullscreen && !nowNative) {
      dom.appShell.classList.remove('zen-fullscreen');
      wasNativeFullscreen = false;
      if (SmartBoard.UICustomizer?.reapplySavedLayout) {
        SmartBoard.UICustomizer.reapplySavedLayout();
      }
    } else if (nowNative) {
      wasNativeFullscreen = true;
      dom.appShell.classList.add('zen-fullscreen');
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
    if (dom.fsFloatingToolbar) {
      dom.fsFloatingToolbar.classList.toggle('hidden', !active);
    }
    syncToolUI();
    syncUndoRedoButtons();
    requestAnimationFrame(() => SmartBoard.Canvas.resize());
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
    if (dom.appShell.classList.contains('zen-fullscreen') || document.fullscreenElement || document.webkitFullscreenElement) {
      exitFullscreenMode();
      return;
    }
    if (SmartBoard.UICustomizer?.isEditMode()) {
      SmartBoard.UICustomizer.cancelAndExit();
      return;
    }
    if (SmartBoard.TextTools.isEditing()) {
      SmartBoard.TextTools.cancelEditor();
      return;
    }
    SmartBoard.Canvas.cancelActiveGesture();
    if (selectedIds.length > 0 || selectedObjectId) {
      setSelectedIds([]);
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
        syncGraphingUI();
        if (SmartBoard.EquationEditor) SmartBoard.EquationEditor.syncWithSelection();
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
      dom.popoverInstruments.querySelectorAll('.geom3d-option-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          prefs.solid3dKind = btn.dataset.geom3dTool;
          selectedObjectId = null;
          closePopovers();
          selectTool('geometry3d');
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
    if (dom.btn3DApply) {
      dom.btn3DApply.addEventListener('click', () => {
        if (!SmartBoard.Geometry3D) return;
        const page = getActivePage();
        const sel = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
        const d1 = Number(dom.q3dD1?.value);
        const d2 = Number(dom.q3dD2?.value);
        const d3 = Number(dom.q3dD3?.value);
        const label = dom.q3dLabel ? dom.q3dLabel.value.trim() : '';
        if (sel && sel.type === 'geometry3d') {
          const updated = applySolidDimValues({ ...sel, label }, d1, d2, d3);
          updated.bbox = SmartBoard.Geometry3D.computeBBox(updated);
          updateObject(updated);
        } else {
          const vp = SmartBoard.Canvas.getViewportSize();
          const center = SmartBoard.Canvas.screenToWorld(vp.width * 0.5, vp.height * 0.5, page.camera);
          const created = SmartBoard.Geometry3D.createDefaultSolid(prefs.solid3dKind || 'cube', center, {
            dims: { d1, d2, d3 },
            label,
            color: SmartBoard.Canvas.resolveInkColor(prefs.color, prefs.adaptiveInk, page.mode),
            adaptiveInk: prefs.adaptiveInk,
            fillColor: prefs.fillColor || '#38bdf8',
            adaptiveFill: false,
            fillMode: prefs.fillMode || 'tinted',
            size: prefs.size || 3,
            opacity: prefs.opacity ?? 1,
            showLabels: prefs.geomLabels !== false,
            showHiddenEdges: prefs.solid3dHiddenEdges !== false,
            strokeStyle: prefs.solid3dStrokeStyle || 'solid'
          });
          commitObject(created);
          setSelectedIds([created.id]);
        }
      });
    }
    if (dom.q3dLabel) {
      dom.q3dLabel.addEventListener('input', (e) => {
        const val = e.target.value;
        prefs.solid3dLabel = val;
        const page = getActivePage();
        const sel = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
        if (sel && sel.type === 'geometry3d') {
          updateObject({ ...sel, label: val });
        }
      });
    }
    if (dom.btn3DRotate) {
      dom.btn3DRotate.addEventListener('click', () => {
        const page = getActivePage();
        const sel = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
        if (sel && sel.type === 'geometry3d' && SmartBoard.Geometry3D) {
          const updated = { ...sel, rotation: (sel.rotation || 0) + Math.PI / 12 };
          updated.bbox = SmartBoard.Geometry3D.computeBBox(updated);
          updateObject(updated);
        }
      });
    }
    if (dom.btn3DLabels) {
      dom.btn3DLabels.addEventListener('click', () => {
        const page = getActivePage();
        const sel = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
        if (sel && sel.type === 'geometry3d') {
          updateObject({ ...sel, showLabels: sel.showLabels === false });
        } else {
          prefs.geomLabels = prefs.geomLabels === false;
          SmartBoard.Storage.savePrefs(prefs);
          syncGeom3DUI();
        }
      });
    }
    if (dom.btn3DHiddenEdges) {
      dom.btn3DHiddenEdges.addEventListener('click', () => {
        const page = getActivePage();
        const sel = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
        if (sel && sel.type === 'geometry3d') {
          updateObject({ ...sel, showHiddenEdges: sel.showHiddenEdges === false });
        } else {
          prefs.solid3dHiddenEdges = prefs.solid3dHiddenEdges === false;
          SmartBoard.Storage.savePrefs(prefs);
          syncGeom3DUI();
        }
      });
    }
    if (dom.q3dStrokeStyle) {
      dom.q3dStrokeStyle.addEventListener('change', (e) => {
        const style = e.target.value || 'solid';
        prefs.solid3dStrokeStyle = style;
        SmartBoard.Storage.savePrefs(prefs);
        const page = getActivePage();
        const sel = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
        if (sel && sel.type === 'geometry3d') {
          updateObject({ ...sel, strokeStyle: style });
        }
        syncGeom3DUI();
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

    // Phase 3: Graphing & Coordinate Geometry UI Controls
    if (dom.btnGraphPlacePlane) {
      dom.btnGraphPlacePlane.addEventListener('click', () => {
        const page = getActivePage();
        const vp = SmartBoard.Canvas.getViewportSize();
        const center = SmartBoard.Canvas.screenToWorld(vp.width * 0.5, vp.height * 0.5, page.camera);
        const existing = SmartBoard.Graphing.findActivePlane(page);
        if (existing) {
          const updated = { ...existing, ...readGridSettingsFromUI(), cx: center.x, cy: center.y, visible: true };
          updated.bbox = SmartBoard.Graphing.computeBBox(updated);
          updateObject(updated);
          SmartBoard.Graphing.refreshLinkedBBoxes(page);
        } else {
          const plane = SmartBoard.Graphing.createPlane(center, readGridSettingsFromUI());
          commitObject(plane);
        }
        syncGraphingUI();
        closePopovers();
      });
    }
    if (dom.btnGraphTogglePlane) {
      dom.btnGraphTogglePlane.addEventListener('click', () => {
        const page = getActivePage();
        const existing = SmartBoard.Graphing.findActivePlane(page);
        if (existing) {
          updateObject({ ...existing, visible: existing.visible === false });
          syncGraphingUI();
        }
      });
    }
    if (dom.btnGridApplySettings) {
      dom.btnGridApplySettings.addEventListener('click', () => {
        const page = getActivePage();
        const existing = SmartBoard.Graphing.findActivePlane(page);
        if (existing) {
          const updated = { ...existing, ...readGridSettingsFromUI() };
          updated.bbox = SmartBoard.Graphing.computeBBox(updated);
          updateObject(updated);
          SmartBoard.Graphing.refreshLinkedBBoxes(page);
          syncGraphingUI();
        } else {
          dom.btnGraphPlacePlane.click();
        }
      });
    }
    if (dom.chkGridSnap) {
      dom.chkGridSnap.addEventListener('change', () => {
        const page = getActivePage();
        const existing = SmartBoard.Graphing.findActivePlane(page);
        if (existing) {
          updateObject({ ...existing, snapToGrid: dom.chkGridSnap.checked });
          syncGraphingUI();
        }
      });
    }
    if (dom.btnPlotPoint) {
      dom.btnPlotPoint.addEventListener('click', () => {
        const page = getActivePage();
        const { pCtx, autoCreatedPlane } = ensurePlaneContext(page);
        const mx = Number(dom.plotPtX.value);
        const my = Number(dom.plotPtY.value);
        const cfg = {
          label: dom.plotPtLabel.value || 'P',
          color: SmartBoard.Canvas.resolveInkColor(prefs.color, prefs.adaptiveInk, page.mode),
          adaptiveInk: prefs.adaptiveInk,
          size: Math.max(4, prefs.size || 5),
          opacity: prefs.opacity ?? 1
        };
        const pt = SmartBoard.Graphing.createPlotPoint(mx, my, pCtx, cfg);
        commitGraphItem(pt, autoCreatedPlane);
        closePopovers();
      });
    }
    if (dom.btnPlotPointTool) {
      dom.btnPlotPointTool.addEventListener('click', () => {
        closePopovers();
        selectTool('plot-point');
        syncGraphingUI();
      });
    }
    if (dom.lineEqInput) {
      dom.lineEqInput.addEventListener('input', () => syncGraphingUI());
    }
    document.querySelectorAll('[data-line-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (dom.lineEqInput) dom.lineEqInput.value = btn.dataset.linePreset;
        syncGraphingUI();
      });
    });
    if (dom.btnPlotLine) {
      dom.btnPlotLine.addEventListener('click', () => {
        const page = getActivePage();
        const { pCtx, autoCreatedPlane } = ensurePlaneContext(page);
        const res = SmartBoard.Graphing.createLineGraph(dom.lineEqInput.value, pCtx, {
          color: prefs.adaptiveInk ? '#fbbf24' : prefs.color,
          adaptiveInk: false,
          size: Math.max(2.5, prefs.size || 3.5),
          opacity: prefs.opacity ?? 1
        });
        if (res.error) {
          showToast(res.error);
          return;
        }
        commitGraphItem(res.object, autoCreatedPlane);
        closePopovers();
      });
    }
    document.querySelectorAll('.func-angle-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        prefs.funcAngleMode = btn.dataset.angleMode === 'deg' ? 'deg' : 'rad';
        SmartBoard.Storage.savePrefs(prefs);
        syncGraphingUI();
      });
    });
    document.querySelectorAll('[data-func-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (dom.funcEqInput) dom.funcEqInput.value = btn.dataset.funcPreset;
      });
    });
    if (dom.btnPlotFunc) {
      dom.btnPlotFunc.addEventListener('click', () => {
        const page = getActivePage();
        const { pCtx, autoCreatedPlane } = ensurePlaneContext(page);
        const xMinVal = dom.funcXmin?.value;
        const xMaxVal = dom.funcXmax?.value;
        const res = SmartBoard.Graphing.createFunctionGraph(dom.funcEqInput.value, pCtx, {
          angleMode: prefs.funcAngleMode === 'deg' ? 'deg' : 'rad',
          xMin: xMinVal,
          xMax: xMaxVal,
          customRange: Boolean((xMinVal !== '' && xMinVal !== undefined) || (xMaxVal !== '' && xMaxVal !== undefined)),
          color: prefs.adaptiveInk ? '#34d399' : prefs.color,
          adaptiveInk: false,
          size: Math.max(2.5, prefs.size || 3.5),
          opacity: prefs.opacity ?? 1
        });
        if (res.error) {
          showToast(res.error);
          return;
        }
        commitGraphItem(res.object, autoCreatedPlane);
        closePopovers();
      });
    }
    if (dom.btnRefreshAnalysis) {
      dom.btnRefreshAnalysis.addEventListener('click', () => syncGraphingUI());
    }
    if (dom.btnGraphQuickApply) {
      dom.btnGraphQuickApply.addEventListener('click', () => {
        const page = getActivePage();
        const sel = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
        if (!sel || sel.type !== 'graph') return;
        const pCtx = SmartBoard.Graphing.getPlaneContext(sel, page);
        if (sel.kind === 'plot-point') {
          const updated = { ...sel, mx: Number(dom.quickGraphPtX.value), my: Number(dom.quickGraphPtY.value) };
          updated.bbox = SmartBoard.Graphing.computeBBox(updated, page, pCtx);
          updateObject(updated);
        } else if (sel.kind === 'line-graph') {
          const parsed = SmartBoard.Graphing.parseLinearEquation(dom.quickGraphEq.value);
          if (!parsed.ok) { showToast(parsed.error); return; }
          const updated = { ...sel, equation: dom.quickGraphEq.value.trim(), parsed };
          updated.bbox = SmartBoard.Graphing.computeBBox(updated, page, pCtx);
          updateObject(updated);
        } else if (sel.kind === 'function-graph') {
          const comp = SmartBoard.Graphing.compileFunctionExpr(dom.quickGraphEq.value, sel.angleMode);
          if (!comp.ok) { showToast(comp.error); return; }
          const updated = { ...sel, equation: dom.quickGraphEq.value.trim() };
          updated.bbox = SmartBoard.Graphing.computeBBox(updated, page, pCtx);
          updateObject(updated);
        }
        syncGraphingUI();
      });
    }
    if (dom.btnGraphQuickVis) {
      dom.btnGraphQuickVis.addEventListener('click', () => {
        const page = getActivePage();
        const sel = page && selectedObjectId ? page.objects.find((o) => o.id === selectedObjectId) : null;
        if (sel && sel.type === 'graph') {
          updateObject({ ...sel, visible: sel.visible === false });
          syncGraphingUI();
        }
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
        if (sel && (sel.type === 'geometry' || sel.type === 'geometry3d')) {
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
      if (sel && (sel.type === 'geometry' || sel.type === 'geometry3d')) {
        updateObject({ ...sel, fillColor: prefs.fillColor, adaptiveFill: false });
      }
    });

    // Color & Brush controls
    const handleCustomColorPick = (e) => {
      applyInkColorChoice(e.target.value, false);
    };
    [dom.quickCustomColor, dom.popoverCustomColor].filter(Boolean).forEach((input) => {
      input.addEventListener('input', handleCustomColorPick);
      input.addEventListener('change', handleCustomColorPick);
    });

    if (dom.btnCloseStylePopover) {
      dom.btnCloseStylePopover.addEventListener('click', closePopovers);
    }

    if (dom.fsFloatingToolbar) {
      ['pointerdown', 'mousedown', 'touchstart'].forEach((evtName) => {
        dom.fsFloatingToolbar.addEventListener(evtName, (e) => e.stopPropagation());
      });
    }
    const bindFsButtonAction = (btn, handler) => {
      if (!btn) return;
      let downPt = null;
      btn.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'mouse') {
          downPt = { id: e.pointerId, x: e.clientX, y: e.clientY };
        }
      });
      btn.addEventListener('pointercancel', () => { downPt = null; });
      btn.addEventListener('pointerup', (e) => {
        if (e.pointerType !== 'mouse' && downPt && downPt.id === e.pointerId) {
          const dist = Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y);
          downPt = null;
          if (dist <= 20) {
            e.preventDefault();
            e.stopPropagation();
            btn._lastTouchAct = performance.now();
            handler();
          }
        }
      });
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.detail !== 0 && performance.now() - (btn._lastTouchAct || 0) < 600) {
          return;
        }
        handler();
      });
    };

    bindFsButtonAction(dom.btnFsColor, () => {
      if (prefs.tool === 'select' || prefs.tool === 'eraser') {
        selectTool('pen');
      }
      togglePopover(dom.popoverStyle, dom.btnFsColor);
    });
    bindFsButtonAction(dom.btnFsEraser, () => {
      closePopovers();
      selectTool('eraser');
    });
    bindFsButtonAction(dom.btnFsSelect, () => {
      closePopovers();
      setSelectionMode('lasso');
      selectTool('select');
    });
    bindFsButtonAction(dom.btnFsUndo, () => {
      closePopovers();
      undo();
    });
    bindFsButtonAction(dom.btnFsRedo, () => {
      closePopovers();
      redo();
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

    // Selection actions & mode switcher
    if (dom.quickSelectModeControls) {
      dom.quickSelectModeControls.querySelectorAll('.sel-mode-btn').forEach((btn) => {
        btn.addEventListener('click', () => setSelectionMode(btn.dataset.selMode));
      });
    }
    if (dom.btnSelAll) dom.btnSelAll.addEventListener('click', selectAllCurrentPage);
    if (dom.btnSelCopy) dom.btnSelCopy.addEventListener('click', copySelectedObjects);
    if (dom.btnSelCut) dom.btnSelCut.addEventListener('click', cutSelectedObjects);
    if (dom.btnSelPaste) dom.btnSelPaste.addEventListener('click', pasteClipboardObjects);
    if (dom.btnSelPasteQuick) dom.btnSelPasteQuick.addEventListener('click', pasteClipboardObjects);
    if (dom.btnSelDuplicate) dom.btnSelDuplicate.addEventListener('click', duplicateSelectedObjects);
    if (dom.btnSelRotate) {
      dom.btnSelRotate.addEventListener('click', () => {
        const page = getActivePage();
        if (!page || !SmartBoard.Selection) return;
        const selObjs = getSelectedObjects(page).filter((o) => !(o.type === 'graph' && o.kind === 'plane'));
        if (selObjs.length === 0) return;
        const cb = SmartBoard.Selection.computeCombinedBBox(selObjs);
        if (!cb) return;
        const px = (cb.minX + cb.maxX) * 0.5;
        const py = (cb.minY + cb.maxY) * 0.5;
        const delta = Math.PI / 12;
        pushUndoSnapshot();
        for (const orig of selObjs) {
          const iObj = page.objects.findIndex((o) => o.id === orig.id);
          if (iObj !== -1) {
            page.objects[iObj] = SmartBoard.Selection.rotateObject(orig, px, py, delta, page);
          }
        }
        SmartBoard.Graphing?.refreshLinkedBBoxes?.(page);
        SmartBoard.Canvas.markInkDirty();
        syncSelectionUI();
        scheduleAutoSave();
      });
    }
    if (dom.btnSelGroup) dom.btnSelGroup.addEventListener('click', groupSelectedObjects);
    if (dom.btnSelUngroup) dom.btnSelUngroup.addEventListener('click', ungroupSelectedObjects);
    if (dom.btnSelClear) dom.btnSelClear.addEventListener('click', () => setSelectedIds([]));

    dom.btnDeleteSelected.addEventListener('click', () => {
      if (selectedIds.length > 0) deleteSelectedObjects();
    });
    if (dom.btnDockDelete) {
      dom.btnDockDelete.addEventListener('click', () => {
        if (selectedIds.length > 0) deleteSelectedObjects();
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

    // Import popover, file inputs & drag-and-drop handlers
    if (dom.btnImport && dom.popoverImport) {
      dom.btnImport.addEventListener('click', () => {
        renderMediaLayersList(getActivePage());
        togglePopover(dom.popoverImport, dom.btnImport);
      });
      dom.popoverImport.querySelectorAll('.pdf-mode-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          pdfImportModePref = btn.dataset.pdfMode === 'object' ? 'object' : 'pages';
          dom.popoverImport.querySelectorAll('.pdf-mode-btn').forEach((b) => {
            const act = b.dataset.pdfMode === pdfImportModePref;
            b.classList.toggle('active', act);
            b.setAttribute('aria-pressed', String(act));
          });
        });
      });
      if (dom.btnImportImage && dom.fileInputImage) {
        dom.btnImportImage.addEventListener('click', () => dom.fileInputImage.click());
        dom.fileInputImage.addEventListener('change', async (e) => {
          if (e.target.files?.length) await handleImportFiles(e.target.files);
          e.target.value = '';
        });
      }
      if (dom.btnImportPdf && dom.fileInputPdf) {
        dom.btnImportPdf.addEventListener('click', () => dom.fileInputPdf.click());
        dom.fileInputPdf.addEventListener('change', async (e) => {
          if (e.target.files?.length) await handleImportFiles(e.target.files);
          e.target.value = '';
        });
      }
    }

    // Drag & Drop files onto board stage
    if (dom.stage) {
      let dragDepth = 0;
      dom.stage.addEventListener('dragenter', (e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          dragDepth++;
          if (dom.dropZoneOverlay) dom.dropZoneOverlay.classList.remove('hidden');
        }
      });
      dom.stage.addEventListener('dragover', (e) => {
        if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
      });
      dom.stage.addEventListener('dragleave', () => {
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0 && dom.dropZoneOverlay) dom.dropZoneOverlay.classList.add('hidden');
      });
      dom.stage.addEventListener('drop', async (e) => {
        e.preventDefault();
        dragDepth = 0;
        if (dom.dropZoneOverlay) dom.dropZoneOverlay.classList.add('hidden');
        if (e.dataTransfer?.files?.length) {
          await handleImportFiles(e.dataTransfer.files);
        }
      });
    }

    // Quick Media / PDF Controls
    if (dom.btnPdfPrev) dom.btnPdfPrev.addEventListener('click', () => navigatePdfTarget(-1, false));
    if (dom.btnPdfNext) dom.btnPdfNext.addEventListener('click', () => navigatePdfTarget(1, false));
    if (dom.pdfPageInput) {
      dom.pdfPageInput.addEventListener('change', (e) => navigatePdfTarget(e.target.value, true));
    }
    if (dom.btnPdfZoomIn) {
      dom.btnPdfZoomIn.addEventListener('click', () => {
        const m = getActiveMediaTarget();
        if (m && SmartBoard.Media) updateObject(SmartBoard.Media.setPdfZoom(m, (m.pdfScale || 1) + 0.2));
      });
    }
    if (dom.btnPdfZoomOut) {
      dom.btnPdfZoomOut.addEventListener('click', () => {
        const m = getActiveMediaTarget();
        if (m && SmartBoard.Media) updateObject(SmartBoard.Media.setPdfZoom(m, (m.pdfScale || 1) - 0.2));
      });
    }
    if (dom.btnMediaFitPage) {
      dom.btnMediaFitPage.addEventListener('click', () => {
        const m = getActiveMediaTarget();
        const vp = SmartBoard.Canvas.getViewportSize();
        if (m && SmartBoard.Media) updateObject(SmartBoard.Media.fitObjectToPage(m, vp.width, vp.height, getActivePage().camera));
      });
    }
    if (dom.btnMediaFitWidth) {
      dom.btnMediaFitWidth.addEventListener('click', () => {
        const m = getActiveMediaTarget();
        const vp = SmartBoard.Canvas.getViewportSize();
        if (m && SmartBoard.Media) updateObject(SmartBoard.Media.fitObjectToWidth(m, vp.width, getActivePage().camera, vp.height));
      });
    }
    if (dom.btnMediaOrigSize) {
      dom.btnMediaOrigSize.addEventListener('click', () => {
        const m = getActiveMediaTarget();
        if (m && SmartBoard.Media) updateObject(SmartBoard.Media.resetObjectToOriginalSize(m));
      });
    }
    if (dom.btnMediaCenter) {
      dom.btnMediaCenter.addEventListener('click', () => {
        const m = getActiveMediaTarget();
        const vp = SmartBoard.Canvas.getViewportSize();
        if (m && SmartBoard.Media) updateObject(SmartBoard.Media.centerObjectInView(m, vp.width, vp.height, getActivePage().camera));
      });
    }
    if (dom.btnMediaRotate) {
      dom.btnMediaRotate.addEventListener('click', () => {
        const m = getActiveMediaTarget();
        if (m && SmartBoard.Media) {
          const next = { ...m, rotation: (m.rotation || 0) + Math.PI / 12 };
          next.bbox = SmartBoard.Media.computeBBox(next);
          updateObject(next);
        }
      });
    }
    if (dom.btnMediaForward) {
      dom.btnMediaForward.addEventListener('click', () => shiftMediaLayer(getActiveMediaTarget(), 'forward'));
    }
    if (dom.btnMediaBackward) {
      dom.btnMediaBackward.addEventListener('click', () => shiftMediaLayer(getActiveMediaTarget(), 'backward'));
    }
    if (dom.btnMediaLock) {
      dom.btnMediaLock.addEventListener('click', () => {
        const m = getActiveMediaTarget();
        if (m) {
          updateObject({ ...m, locked: !m.locked });
          if (!m.locked && selectedIds.includes(m.id)) {
            setSelectedIds(selectedIds.filter((id) => id !== m.id));
          }
        }
      });
    }
    if (dom.btnMediaVis) {
      dom.btnMediaVis.addEventListener('click', () => {
        const m = getActiveMediaTarget();
        if (m) updateObject({ ...m, visible: m.visible === false });
      });
    }
    if (dom.btnMediaDelete) {
      dom.btnMediaDelete.addEventListener('click', () => {
        const m = getActiveMediaTarget();
        if (m) deleteObjectById(m.id);
      });
    }

    // Export popover
    dom.btnExport.addEventListener('click', () => {
      syncPageNavUI();
      if (dom.btnExportOriginalPdf) {
        const page = getActivePage();
        const pdfObj = (page?.objects || []).find((o) => o.type === 'media' && o.mediaKind === 'pdf-page')
          || board.pages.flatMap((p) => p.objects || []).find((o) => o.type === 'media' && o.mediaKind === 'pdf-page');
        dom.btnExportOriginalPdf.classList.toggle('hidden', !pdfObj);
        dom.btnExportOriginalPdf.dataset.assetId = pdfObj?.assetId || '';
      }
      togglePopover(dom.popoverExport, dom.btnExport);
    });
    if (dom.btnExportOriginalPdf) {
      dom.btnExportOriginalPdf.addEventListener('click', async () => {
        const assetId = dom.btnExportOriginalPdf.dataset.assetId;
        closePopovers();
        if (!assetId || !SmartBoard.Media) return;
        const name = await SmartBoard.Media.downloadOriginalPdfAsset(assetId);
        showToast(`Downloaded ${name}`, 'success');
      });
    }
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
            selectedIds = [];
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
    dom.btnExitFsFloat.addEventListener('click', exitFullscreenMode);
    document.addEventListener('fullscreenchange', handleNativeFullscreenChange);
    if (dom.btnEditLayout) {
      dom.btnEditLayout.addEventListener('click', () => {
        if (SmartBoard.UICustomizer) SmartBoard.UICustomizer.enterEditMode();
      });
    }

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

    // Independent Application UI Zoom controls
    if (dom.btnUiZoomIn) {
      dom.btnUiZoomIn.addEventListener('click', () => applyUiScale((prefs.uiScale ?? UI_ZOOM_DEFAULT) + UI_ZOOM_STEP));
    }
    if (dom.btnUiZoomOut) {
      dom.btnUiZoomOut.addEventListener('click', () => applyUiScale((prefs.uiScale ?? UI_ZOOM_DEFAULT) - UI_ZOOM_STEP));
    }
    if (dom.uiZoomReadout) {
      dom.uiZoomReadout.addEventListener('click', () => applyUiScale(UI_ZOOM_DEFAULT));
    }

    // Orientation Toggle & Auto Mode
    if (dom.btnOrientation) {
      dom.btnOrientation.addEventListener('click', () => {
        const currentResolved = resolveOrientation(prefs?.orientationMode || 'auto');
        setOrientationMode(currentResolved === 'portrait' ? 'landscape' : 'portrait');
      });
    }
    if (dom.btnOrientationAuto) {
      dom.btnOrientationAuto.addEventListener('click', () => {
        setOrientationMode('auto');
      });
    }
    global.addEventListener('resize', () => {
      if ((prefs?.orientationMode || 'auto') === 'auto') {
        applyOrientationLayout({ save: false });
      }
    });
    if (global.screen && global.screen.orientation && typeof global.screen.orientation.addEventListener === 'function') {
      global.screen.orientation.addEventListener('change', () => {
        if ((prefs?.orientationMode || 'auto') === 'auto') {
          applyOrientationLayout({ save: false });
        }
      });
    }

    // Backdrops & Modal Closes
    dom.popoverBackdrop.addEventListener('pointerdown', () => {
      backdropPointerDown = true;
    });
    dom.popoverBackdrop.addEventListener('click', () => {
      if (!backdropPointerDown && performance.now() - lastPopoverOpenedAt < 450) {
        return;
      }
      backdropPointerDown = false;
      closePopovers();
    });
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

    // Init Media Import Engine (Image + PDF.js progressive rendering)
    if (SmartBoard.Media) {
      SmartBoard.Media.init({
        onBitmapReady: () => {
          SmartBoard.Canvas.requestRender();
        }
      });
    }

    // Init Canvas Engine
    SmartBoard.Canvas.init(dom.canvas, dom.stage, {
      getPage: getActivePage,
      getTool: () => prefs.tool,
      getEraserSize: () => Math.max(5, Math.min(150, Number(prefs.eraserSize) || 30)),
      getEraserMode: () => (prefs.eraserMode === 'stroke' ? 'stroke' : 'area'),
      getEraserShape: () => (prefs.eraserShape === 'square' ? 'square' : 'circle'),
      getSelectedObjectId: () => selectedObjectId,
      setSelectedObjectId: (id) => {
        setSelectedIds(id ? [id] : []);
      },
      getSelectedIds: () => selectedIds,
      setSelectedIds,
      getSelectionMode: () => (prefs.selectionMode === 'lasso' ? 'lasso' : 'rectangle'),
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
      getSolid3DConfig: (mode) => ({
        kind: prefs.solid3dKind || 'cube',
        label: prefs.solid3dLabel || '',
        color: SmartBoard.Canvas.resolveInkColor(prefs.color, prefs.adaptiveInk, mode),
        adaptiveInk: prefs.adaptiveInk,
        fillColor: prefs.fillColor || '#38bdf8',
        adaptiveFill: false,
        fillMode: prefs.fillMode || 'tinted',
        size: prefs.size || 3,
        opacity: prefs.opacity ?? 1,
        showLabels: prefs.geomLabels !== false,
        showHiddenEdges: prefs.solid3dHiddenEdges !== false,
        strokeStyle: prefs.solid3dStrokeStyle || 'solid'
      }),
      placePlotPointAt: (wx, wy) => {
        const page = getActivePage();
        const { pCtx, autoCreatedPlane } = ensurePlaneContext(page);
        let { mx, my } = SmartBoard.Graphing.worldToMath(wx, wy, pCtx);
        if (pCtx.snapToGrid) {
          ({ mx, my } = SmartBoard.Graphing.snapMathCoords(mx, my, pCtx));
        } else {
          mx = Number(mx.toFixed(2));
          my = Number(my.toFixed(2));
        }
        const pt = SmartBoard.Graphing.createPlotPoint(mx, my, pCtx, {
          label: dom.plotPtLabel?.value || 'P',
          color: SmartBoard.Canvas.resolveInkColor(prefs.color, prefs.adaptiveInk, page.mode),
          adaptiveInk: prefs.adaptiveInk,
          size: Math.max(4, prefs.size || 5),
          opacity: prefs.opacity ?? 1
        });
        commitGraphItem(pt, autoCreatedPlane);
      },
      onSelectionMutated: () => {
        syncGeometryUI();
        syncGeom3DUI();
        syncGraphingUI();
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
        setSelectedIds(id ? [id] : []);
      },
      updateTextPrefs: (tp) => {
        prefs.fontSize = tp.fontSize;
        prefs.bold = tp.bold;
        prefs.italic = tp.italic;
        SmartBoard.Storage.savePrefs(prefs);
      }
    });

    // Init Equation Editor & Symbol Palette
    if (SmartBoard.EquationEditor) {
      SmartBoard.EquationEditor.init({
        getPage: getActivePage,
        getPrefs: () => prefs,
        getSelectedObjectId: () => selectedObjectId,
        setSelectedObjectId: (id) => {
          setSelectedIds(id ? [id] : []);
        },
        commitObject,
        updateObject,
        closePopovers
      });
    }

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
      hasSelection: () => selectedIds.length > 0,
      deleteSelected: deleteSelectedObjects,
      selectAll: selectAllCurrentPage,
      copySelected: copySelectedObjects,
      cutSelected: cutSelectedObjects,
      pasteClipboard: pasteClipboardObjects,
      duplicateSelected: duplicateSelectedObjects,
      handleEscape,
      zoomIn: () => SmartBoard.Canvas.zoomBy(1.2),
      zoomOut: () => SmartBoard.Canvas.zoomBy(1 / 1.2),
      resetZoom: () => {
        SmartBoard.Canvas.resetZoom();
        scheduleAutoSave();
      },
      uiZoomIn: () => applyUiScale((prefs.uiScale ?? UI_ZOOM_DEFAULT) + UI_ZOOM_STEP),
      uiZoomOut: () => applyUiScale((prefs.uiScale ?? UI_ZOOM_DEFAULT) - UI_ZOOM_STEP),
      resetUiZoom: () => applyUiScale(UI_ZOOM_DEFAULT)
    });

    bindEvents();
    if (SmartBoard.UICustomizer) {
      SmartBoard.UICustomizer.init({
        getUiScale: () => clampUiScale(prefs?.uiScale ?? UI_ZOOM_DEFAULT),
        onLayoutCommitted: () => {
          requestAnimationFrame(() => SmartBoard.Canvas.resize());
        },
        openResetModal: () => {
          const el = document.getElementById('modal-confirm-reset-layout');
          if (el) openModal(el);
        },
        closeResetModal: closeAllModals,
        closePopovers,
        showToast
      });
    }
    applyUiScale(prefs.uiScale ?? UI_ZOOM_DEFAULT, { save: false });
    applyOrientationLayout({ save: false });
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
      uiScale: clampUiScale(prefs?.uiScale ?? UI_ZOOM_DEFAULT),
      isFullscreen: Boolean(document.fullscreenElement || document.webkitFullscreenElement || dom.appShell.classList.contains('zen-fullscreen')),
      uiEditMode: Boolean(SmartBoard.UICustomizer?.isEditMode()),
      uiLayout: SmartBoard.UICustomizer ? SmartBoard.UICustomizer.getSavedLayout() : null,
      orientationMode: prefs?.orientationMode || 'auto',
      resolvedOrientation: resolveOrientation(prefs?.orientationMode || 'auto'),
      selectedObjectId,
      selectedIds: selectedIds.slice(),
      selectionMode: prefs.selectionMode === 'lasso' ? 'lasso' : 'rectangle',
      clipboardCount: clipboardObjects.length,
      instruments: SmartBoard.Instruments ? SmartBoard.Instruments.getUIState() : null,
      graphAnalysis: SmartBoard.Graphing ? SmartBoard.Graphing.analyzePage(getActivePage(), selectedObjectId) : null,
      isDirty,
      swRegistered
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
