/* ==========================================================================
   SmartBoard – Keyboard Shortcuts Handler
   ========================================================================== */

(function (global) {
  'use strict';

  const SmartBoard = (global.SmartBoard = global.SmartBoard || {});

  function isEditableTarget(target) {
    if (!target) return false;
    const tag = (target.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (target.isContentEditable) return true;
    return false;
  }

  function init(actions) {
    global.addEventListener('keydown', (e) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = (e.key || '').toLowerCase();
      const inTextField = isEditableTarget(e.target);

      // Ctrl + S works everywhere (prevents browser Save dialog)
      if (mod && key === 's') {
        e.preventDefault();
        actions.saveBoard();
        return;
      }

      // Do not trigger board shortcuts while typing in any text field or input
      if (inTextField) {
        return;
      }

      // Undo / Redo
      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          actions.redo();
        } else {
          actions.undo();
        }
        return;
      }

      if (mod && key === 'y') {
        e.preventDefault();
        actions.redo();
        return;
      }

      // Selection clipboard & editing shortcuts
      if (mod && !e.altKey && key === 'a') {
        e.preventDefault();
        if (actions.selectAll) actions.selectAll();
        return;
      }
      if (mod && !e.altKey && key === 'c') {
        e.preventDefault();
        if (actions.copySelected) actions.copySelected();
        return;
      }
      if (mod && !e.altKey && key === 'x') {
        e.preventDefault();
        if (actions.cutSelected) actions.cutSelected();
        return;
      }
      if (mod && !e.altKey && key === 'v') {
        e.preventDefault();
        if (actions.pasteClipboard) actions.pasteClipboard();
        return;
      }
      if (mod && !e.altKey && key === 'd') {
        e.preventDefault();
        if (actions.duplicateSelected) actions.duplicateSelected();
        return;
      }

      // UI Zoom shortcuts (Ctrl/Cmd + Alt + = / - / 0)
      if (mod && e.altKey && (key === '=' || key === '+')) {
        e.preventDefault();
        if (actions.uiZoomIn) actions.uiZoomIn();
        return;
      }
      if (mod && e.altKey && key === '-') {
        e.preventDefault();
        if (actions.uiZoomOut) actions.uiZoomOut();
        return;
      }
      if (mod && e.altKey && key === '0') {
        e.preventDefault();
        if (actions.resetUiZoom) actions.resetUiZoom();
        return;
      }

      // Page Zoom shortcuts (Ctrl/Cmd + = / - / 0)
      if (mod && !e.altKey && (key === '=' || key === '+')) {
        e.preventDefault();
        actions.zoomIn();
        return;
      }
      if (mod && !e.altKey && key === '-') {
        e.preventDefault();
        actions.zoomOut();
        return;
      }
      if (mod && !e.altKey && key === '0') {
        e.preventDefault();
        actions.resetZoom();
        return;
      }

      if (mod || e.altKey) return;

      // Single-key tool & action shortcuts
      switch (key) {
        case 'p':
          e.preventDefault();
          actions.selectTool('pen');
          break;
        case 'e':
          e.preventDefault();
          actions.selectTool('eraser');
          break;
        case 'l':
          e.preventDefault();
          actions.selectShape('line');
          break;
        case 'c':
          e.preventDefault();
          actions.selectTool('chalk');
          break;
        case 'h':
          e.preventDefault();
          actions.selectTool('highlighter');
          break;
        case 't':
          e.preventDefault();
          actions.selectTool('text');
          break;
        case 'g':
          e.preventDefault();
          if (actions.toggleInstrumentsPopover) actions.toggleInstrumentsPopover();
          break;
        case 'v':
          e.preventDefault();
          actions.selectTool('select');
          break;
        case 'delete':
        case 'backspace':
          if (actions.hasSelection()) {
            e.preventDefault();
            actions.deleteSelected();
          }
          break;
        case 'escape':
          e.preventDefault();
          actions.handleEscape();
          break;
        case ' ':
          e.preventDefault();
          SmartBoard.Canvas.setSpacePanHeld(true);
          break;
        default:
          break;
      }
    });

    global.addEventListener('keyup', (e) => {
      if (e.key === ' ') {
        if (!isEditableTarget(e.target)) {
          e.preventDefault();
        }
        SmartBoard.Canvas.setSpacePanHeld(false);
      }
    });

    global.addEventListener('blur', () => {
      SmartBoard.Canvas.setSpacePanHeld(false);
    });
  }

  SmartBoard.Shortcuts = { init };
})(window);
