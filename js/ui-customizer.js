/* ==========================================================================
   SmartBoard – UI Customization, Drag-and-Drop Layout Editor & Element Resizing
   ========================================================================== */

(function (global) {
  'use strict';

  const SmartBoard = (global.SmartBoard = global.SmartBoard || {});

  const LIMITS = {
    width: { min: 28, max: 280 },
    height: { min: 26, max: 120 },
    iconSize: { min: 11, max: 36 },
    fontSize: { min: 8, max: 20 },
    gapBefore: { min: 0, max: 56 },
    groupGap: { min: 2, max: 24 },
    panelMaxWidth: { min: 260, max: 1080 }
  };

  let defaultLayout = null;
  let savedLayout = null;
  let workingLayout = null;
  let snapshotBeforeEdit = null;
  let editMode = false;
  let selectedTarget = null; // { kind: 'item'|'group'|'panel', id: string }

  let callbacks = {
    getUiScale: () => 1,
    onLayoutCommitted: null,
    openResetModal: null,
    closeResetModal: null,
    closePopovers: null,
    showToast: null
  };

  // Editor UI elements
  let editorBar = null;
  let dropIndicator = null;
  let resizeHandleEl = null;
  let dragGhostEl = null;
  let dragState = null;
  let resizeState = null;
  let suppressClickUntil = 0;

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function clampNum(v, min, max) {
    const n = Number(v);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, Math.round(n)));
  }

  function getTopBar() {
    return document.getElementById('top-bar');
  }

  function getToolDock() {
    return document.getElementById('tool-dock');
  }

  function getDockScroll() {
    return document.querySelector('#tool-dock .tool-dock-scroll');
  }

  function captureDefaultLayout() {
    const navbar = { left: [], center: [], right: [] };
    ['left', 'center', 'right'].forEach((zone) => {
      const container = document.querySelector(`#top-bar [data-layout-zone="${zone}"]`);
      if (!container) return;
      container.querySelectorAll('.custom-nav-item[data-layout-id]').forEach((el) => {
        navbar[zone].push(el.dataset.layoutId);
      });
    });

    const sidebar = { groupOrder: [], groups: {} };
    document.querySelectorAll('#tool-dock .sidebar-section[data-layout-group]').forEach((sec) => {
      const gid = sec.dataset.layoutGroup;
      sidebar.groupOrder.push(gid);
      sidebar.groups[gid] = [];
      sec.querySelectorAll('.custom-side-item[data-layout-id]').forEach((btn) => {
        sidebar.groups[gid].push(btn.dataset.layoutId);
      });
    });

    return {
      version: 1,
      navbar,
      sidebar,
      items: {},
      groupStyles: {},
      panels: {}
    };
  }

  function getKnownIds(def) {
    const navIds = new Set([...def.navbar.left, ...def.navbar.center, ...def.navbar.right]);
    const sideIds = new Set();
    const groupIds = new Set(def.sidebar.groupOrder);
    for (const gid of def.sidebar.groupOrder) {
      for (const id of def.sidebar.groups[gid] || []) sideIds.add(id);
    }
    const panelIds = new Set(['panel-quickbar', 'panel-zoom-hud']);
    return { navIds, sideIds, groupIds, panelIds };
  }

  function findDefaultNavZone(def, id) {
    if (def.navbar.left.includes(id)) return 'left';
    if (def.navbar.center.includes(id)) return 'center';
    return 'right';
  }

  function findDefaultSideGroup(def, id) {
    for (const gid of def.sidebar.groupOrder) {
      if ((def.sidebar.groups[gid] || []).includes(id)) return gid;
    }
    return def.sidebar.groupOrder[0];
  }

  function sanitizeLayout(raw) {
    const def = clone(defaultLayout || captureDefaultLayout());
    if (!raw || typeof raw !== 'object') return def;

    const { navIds, sideIds, groupIds, panelIds } = getKnownIds(def);
    const out = clone(def);

    // 1. Navbar zone order with dedup and missing-item self-healing
    if (raw.navbar && typeof raw.navbar === 'object') {
      const seenNav = new Set();
      out.navbar = { left: [], center: [], right: [] };
      ['left', 'center', 'right'].forEach((zone) => {
        const list = Array.isArray(raw.navbar[zone]) ? raw.navbar[zone] : [];
        for (const id of list) {
          if (typeof id === 'string' && navIds.has(id) && !seenNav.has(id)) {
            seenNav.add(id);
            out.navbar[zone].push(id);
          }
        }
      });
      for (const id of navIds) {
        if (!seenNav.has(id)) {
          out.navbar[findDefaultNavZone(def, id)].push(id);
        }
      }
    }

    // 2. Sidebar groups and cross-section item lists with dedup and recovery
    if (raw.sidebar && typeof raw.sidebar === 'object') {
      const seenGroups = new Set();
      const nextGroupOrder = [];
      const rawOrder = Array.isArray(raw.sidebar.groupOrder) ? raw.sidebar.groupOrder : [];
      for (const gid of rawOrder) {
        if (typeof gid === 'string' && groupIds.has(gid) && !seenGroups.has(gid)) {
          seenGroups.add(gid);
          nextGroupOrder.push(gid);
        }
      }
      for (const gid of def.sidebar.groupOrder) {
        if (!seenGroups.has(gid)) nextGroupOrder.push(gid);
      }

      const seenSide = new Set();
      const nextGroups = {};
      for (const gid of nextGroupOrder) nextGroups[gid] = [];
      const rawGroups = raw.sidebar.groups && typeof raw.sidebar.groups === 'object' ? raw.sidebar.groups : {};
      for (const gid of nextGroupOrder) {
        const list = Array.isArray(rawGroups[gid]) ? rawGroups[gid] : [];
        for (const id of list) {
          if (typeof id === 'string' && sideIds.has(id) && !seenSide.has(id)) {
            seenSide.add(id);
            nextGroups[gid].push(id);
          }
        }
      }
      for (const id of sideIds) {
        if (!seenSide.has(id)) {
          nextGroups[findDefaultSideGroup(def, id)].push(id);
        }
      }
      out.sidebar = { groupOrder: nextGroupOrder, groups: nextGroups };
    }

    // 3. Per-item custom dimensions / icon / font / spacing
    if (raw.items && typeof raw.items === 'object') {
      out.items = {};
      for (const [id, st] of Object.entries(raw.items)) {
        if (!st || typeof st !== 'object') continue;
        if (!navIds.has(id) && !sideIds.has(id)) continue;
        const clean = {};
        if (st.width != null && Number.isFinite(Number(st.width))) clean.width = clampNum(st.width, LIMITS.width.min, LIMITS.width.max);
        if (st.height != null && Number.isFinite(Number(st.height))) clean.height = clampNum(st.height, LIMITS.height.min, LIMITS.height.max);
        if (st.iconSize != null && Number.isFinite(Number(st.iconSize))) clean.iconSize = clampNum(st.iconSize, LIMITS.iconSize.min, LIMITS.iconSize.max);
        if (st.fontSize != null && Number.isFinite(Number(st.fontSize))) clean.fontSize = clampNum(st.fontSize, LIMITS.fontSize.min, LIMITS.fontSize.max);
        if (st.gapBefore != null && Number.isFinite(Number(st.gapBefore))) clean.gapBefore = clampNum(st.gapBefore, LIMITS.gapBefore.min, LIMITS.gapBefore.max);
        if (Object.keys(clean).length > 0) out.items[id] = clean;
      }
    }

    // 4. Per-group style overrides
    if (raw.groupStyles && typeof raw.groupStyles === 'object') {
      out.groupStyles = {};
      for (const [gid, gs] of Object.entries(raw.groupStyles)) {
        if (!groupIds.has(gid) || !gs || typeof gs !== 'object') continue;
        const clean = {};
        if (gs.gap != null && Number.isFinite(Number(gs.gap))) clean.gap = clampNum(gs.gap, LIMITS.groupGap.min, LIMITS.groupGap.max);
        if (gs.cols === 1 || gs.cols === 2) clean.cols = gs.cols;
        if (Object.keys(clean).length > 0) out.groupStyles[gid] = clean;
      }
    }

    // 5. Floating panel overrides
    if (raw.panels && typeof raw.panels === 'object') {
      out.panels = {};
      for (const [pid, ps] of Object.entries(raw.panels)) {
        if (!panelIds.has(pid) || !ps || typeof ps !== 'object') continue;
        const clean = {};
        if (ps.maxWidth != null && Number.isFinite(Number(ps.maxWidth))) clean.maxWidth = clampNum(ps.maxWidth, LIMITS.panelMaxWidth.min, LIMITS.panelMaxWidth.max);
        if (ps.height != null && Number.isFinite(Number(ps.height))) clean.height = clampNum(ps.height, LIMITS.height.min, LIMITS.height.max);
        if (ps.fontSize != null && Number.isFinite(Number(ps.fontSize))) clean.fontSize = clampNum(ps.fontSize, LIMITS.fontSize.min, LIMITS.fontSize.max);
        if (ps.iconSize != null && Number.isFinite(Number(ps.iconSize))) clean.iconSize = clampNum(ps.iconSize, LIMITS.iconSize.min, LIMITS.iconSize.max);
        if (Object.keys(clean).length > 0) out.panels[pid] = clean;
      }
    }

    return out;
  }

  function applyItemVars(el, st) {
    if (!el) return;
    el.classList.remove('has-custom-w', 'has-custom-h', 'has-custom-icon', 'has-custom-font', 'has-custom-gap');
    el.style.removeProperty('--item-w');
    el.style.removeProperty('--item-h');
    el.style.removeProperty('--item-icon');
    el.style.removeProperty('--item-font');
    el.style.removeProperty('--item-gap-before');
    if (!st) return;

    if (st.width != null) {
      el.classList.add('has-custom-w');
      el.style.setProperty('--item-w', `${st.width}px`);
    }
    if (st.height != null) {
      el.classList.add('has-custom-h');
      el.style.setProperty('--item-h', `${st.height}px`);
    }
    if (st.iconSize != null) {
      el.classList.add('has-custom-icon');
      el.style.setProperty('--item-icon', `${st.iconSize}px`);
    }
    if (st.fontSize != null) {
      el.classList.add('has-custom-font');
      el.style.setProperty('--item-font', `${st.fontSize}px`);
    }
    if (st.gapBefore && st.gapBefore > 0) {
      el.classList.add('has-custom-gap');
      el.style.setProperty('--item-gap-before', `${st.gapBefore}px`);
    }
  }

  function applyLayout(layout) {
    const clean = sanitizeLayout(layout);

    // 1. Reorder live navbar DOM elements within top-bar zones (preserves event listeners & IDs!)
    ['left', 'center', 'right'].forEach((zone) => {
      const container = document.querySelector(`#top-bar [data-layout-zone="${zone}"]`);
      if (!container) return;
      for (const id of clean.navbar[zone]) {
        const el = document.querySelector(`#top-bar .custom-nav-item[data-layout-id="${id}"]`);
        if (el) container.appendChild(el);
      }
      container.classList.toggle('is-empty-zone', container.querySelectorAll('.custom-nav-item').length === 0);
    });

    // 2. Reorder sidebar sections & move items across sections cleanly
    const dockScroll = getDockScroll();
    if (dockScroll) {
      for (const gid of clean.sidebar.groupOrder) {
        const sec = dockScroll.querySelector(`.sidebar-section[data-layout-group="${gid}"]`);
        if (!sec) continue;
        dockScroll.appendChild(sec);
        const itemsWrap = sec.querySelector('.sidebar-section-items');
        if (itemsWrap) {
          for (const id of clean.sidebar.groups[gid] || []) {
            const btn = document.querySelector(`#tool-dock .custom-side-item[data-layout-id="${id}"]`);
            if (btn) itemsWrap.appendChild(btn);
          }
        }
        sec.classList.toggle('is-empty-section', (clean.sidebar.groups[gid] || []).length === 0);

        const gs = clean.groupStyles[gid] || {};
        sec.classList.toggle('cols-2', gs.cols === 2);
        if (gs.gap != null) sec.style.setProperty('--group-gap', `${gs.gap}px`);
        else sec.style.removeProperty('--group-gap');
      }
    }

    // 3. Apply per-item sizes & gaps
    document.querySelectorAll('[data-layout-id]').forEach((el) => {
      const id = el.dataset.layoutId;
      if (id.startsWith('panel-')) return;
      applyItemVars(el, clean.items[id]);
    });

    // 4. Compute safe dynamic sidebar width when custom widths or 2-column groups are present
    const dock = getToolDock();
    if (dock) {
      let neededInnerW = 48;
      for (const gid of clean.sidebar.groupOrder) {
        const gs = clean.groupStyles[gid] || {};
        const cols = gs.cols === 2 ? 2 : 1;
        let maxBtnW = 48;
        for (const id of clean.sidebar.groups[gid] || []) {
          const w = clean.items[id]?.width;
          if (w && w > maxBtnW) maxBtnW = w;
        }
        const secW = cols === 2 ? Math.min(200, maxBtnW * 2 + (gs.gap || 6) + 4) : Math.min(200, maxBtnW);
        if (secW > neededInnerW) neededInnerW = secW;
      }
      if (neededInnerW > 49) {
        dock.style.setProperty('--dock-custom-width', `calc(${Math.min(220, neededInnerW + 14)}px * var(--ui-scale))`);
        dock.classList.add('has-custom-width');
      } else {
        dock.style.removeProperty('--dock-custom-width');
        dock.classList.remove('has-custom-width');
      }
    }

    // 5. Apply floating toolbar panels
    ['panel-quickbar', 'panel-zoom-hud'].forEach((pid) => {
      const el = document.querySelector(`[data-layout-id="${pid}"]`);
      if (!el) return;
      const ps = clean.panels[pid];
      el.style.removeProperty('--panel-max-w');
      el.style.removeProperty('--item-h');
      el.style.removeProperty('--item-font');
      el.style.removeProperty('--item-icon');
      el.classList.remove('has-custom-panel-w', 'has-custom-h', 'has-custom-font', 'has-custom-icon');
      if (ps) {
        if (ps.maxWidth != null) {
          el.classList.add('has-custom-panel-w');
          el.style.setProperty('--panel-max-w', `${ps.maxWidth}px`);
        }
        if (ps.height != null) {
          el.classList.add('has-custom-h');
          el.style.setProperty('--item-h', `${ps.height}px`);
        }
        if (ps.fontSize != null) {
          el.classList.add('has-custom-font');
          el.style.setProperty('--item-font', `${ps.fontSize}px`);
        }
        if (ps.iconSize != null) {
          el.classList.add('has-custom-icon');
          el.style.setProperty('--item-icon', `${ps.iconSize}px`);
        }
      }
    });

    if (editMode) {
      updateSelectionHighlight();
      positionResizeHandle();
    }
    return clean;
  }

  function getActiveLayout() {
    return workingLayout || savedLayout || defaultLayout;
  }

  function findElementForTarget(target) {
    if (!target) return null;
    if (target.kind === 'group') {
      return document.querySelector(`#tool-dock .sidebar-section[data-layout-group="${target.id}"]`);
    }
    return document.querySelector(`[data-layout-id="${target.id}"]`);
  }

  function ensureEditChrome() {
    if (!editorBar) editorBar = document.getElementById('layout-editor-bar');
    if (!dropIndicator) {
      dropIndicator = document.createElement('div');
      dropIndicator.id = 'ui-drop-indicator';
      dropIndicator.className = 'ui-drop-indicator hidden';
      document.body.appendChild(dropIndicator);
    }
    if (!resizeHandleEl) {
      resizeHandleEl = document.createElement('button');
      resizeHandleEl.type = 'button';
      resizeHandleEl.id = 'ui-resize-handle';
      resizeHandleEl.className = 'ui-resize-handle hidden';
      resizeHandleEl.title = 'Drag to resize selected UI element';
      resizeHandleEl.setAttribute('aria-label', 'Resize selected UI element');
      resizeHandleEl.addEventListener('pointerdown', onResizeHandlePointerDown);
      document.body.appendChild(resizeHandleEl);
    }
  }

  function updateSelectionHighlight() {
    document.querySelectorAll('.ui-custom-selected').forEach((el) => el.classList.remove('ui-custom-selected'));
    if (!editMode || !selectedTarget) {
      if (resizeHandleEl) resizeHandleEl.classList.add('hidden');
      syncInspectorUI();
      return;
    }
    const el = findElementForTarget(selectedTarget);
    if (el) {
      el.classList.add('ui-custom-selected');
    } else {
      selectedTarget = null;
    }
    syncInspectorUI();
    positionResizeHandle();
  }

  function positionResizeHandle() {
    if (!resizeHandleEl) return;
    if (!editMode || !selectedTarget || selectedTarget.kind === 'group') {
      resizeHandleEl.classList.add('hidden');
      return;
    }
    const el = findElementForTarget(selectedTarget);
    if (!el || el.offsetParent === null) {
      resizeHandleEl.classList.add('hidden');
      return;
    }
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) {
      resizeHandleEl.classList.add('hidden');
      return;
    }
    resizeHandleEl.classList.remove('hidden');
    resizeHandleEl.style.left = `${Math.round(Math.min(global.innerWidth - 16, r.right - 7))}px`;
    resizeHandleEl.style.top = `${Math.round(Math.min(global.innerHeight - 16, r.bottom - 7))}px`;
  }

  function syncInspectorUI() {
    const chip = document.getElementById('layout-selected-chip');
    const emptyHint = document.getElementById('layout-inspector-empty');
    const fields = document.getElementById('layout-item-fields');
    if (!chip || !emptyHint || !fields) return;

    if (!selectedTarget) {
      chip.textContent = 'Select any navbar, sidebar item, group, or toolbar';
      emptyHint.classList.remove('hidden');
      fields.classList.add('hidden');
      return;
    }

    const el = findElementForTarget(selectedTarget);
    const label = el?.dataset?.layoutLabel || selectedTarget.id;
    chip.textContent = label;
    emptyHint.classList.add('hidden');
    fields.classList.remove('hidden');

    const wrapW = document.getElementById('wrap-item-w');
    const wrapH = document.getElementById('wrap-item-h');
    const wrapIcon = document.getElementById('wrap-item-icon');
    const wrapFont = document.getElementById('wrap-item-font');
    const wrapGap = document.getElementById('wrap-item-gap');
    const wrapCols = document.getElementById('wrap-group-cols');
    const wrapPanelW = document.getElementById('wrap-panel-maxw');

    const inpW = document.getElementById('inp-item-w');
    const valW = document.getElementById('val-item-w');
    const inpH = document.getElementById('inp-item-h');
    const valH = document.getElementById('val-item-h');
    const inpIcon = document.getElementById('inp-item-icon');
    const valIcon = document.getElementById('val-item-icon');
    const inpFont = document.getElementById('inp-item-font');
    const valFont = document.getElementById('val-item-font');
    const inpGap = document.getElementById('inp-item-gap');
    const valGap = document.getElementById('val-item-gap');
    const btnCols = document.getElementById('btn-group-cols-toggle');
    const inpPanelW = document.getElementById('inp-panel-maxw');
    const valPanelW = document.getElementById('val-panel-maxw');

    const layout = getActiveLayout();
    const isGroup = selectedTarget.kind === 'group';
    const isPanel = selectedTarget.kind === 'panel';

    wrapW.classList.toggle('hidden', isGroup || isPanel);
    wrapH.classList.toggle('hidden', isGroup);
    wrapIcon.classList.toggle('hidden', isGroup);
    wrapFont.classList.toggle('hidden', isGroup);
    wrapGap.classList.toggle('hidden', isPanel);
    wrapCols.classList.toggle('hidden', !isGroup);
    wrapPanelW.classList.toggle('hidden', !isPanel);

    const uiScale = Math.max(0.5, callbacks.getUiScale ? callbacks.getUiScale() : 1);
    const rect = el ? el.getBoundingClientRect() : { width: 48, height: 36 };
    const compW = Math.round(rect.width / uiScale);
    const compH = Math.round(rect.height / uiScale);

    if (isGroup) {
      const gs = layout.groupStyles[selectedTarget.id] || {};
      const gap = gs.gap ?? 4;
      const cols = gs.cols === 2 ? 2 : 1;
      inpGap.value = String(gap);
      valGap.textContent = `${gap}px`;
      btnCols.textContent = `${cols} Col${cols > 1 ? 's' : ''}`;
    } else if (isPanel) {
      const ps = layout.panels[selectedTarget.id] || {};
      const mw = ps.maxWidth ?? clampNum(compW, LIMITS.panelMaxWidth.min, LIMITS.panelMaxWidth.max);
      inpPanelW.value = String(mw);
      valPanelW.textContent = ps.maxWidth != null ? `${ps.maxWidth}px` : 'Auto';
      inpH.value = String(ps.height ?? clampNum(compH, LIMITS.height.min, LIMITS.height.max));
      valH.textContent = ps.height != null ? `${ps.height}px` : 'Auto';
      inpIcon.value = String(ps.iconSize ?? 16);
      valIcon.textContent = `${ps.iconSize ?? 16}px`;
      inpFont.value = String(ps.fontSize ?? 12);
      valFont.textContent = `${ps.fontSize ?? 12}px`;
    } else {
      const st = layout.items[selectedTarget.id] || {};
      inpW.value = String(st.width ?? clampNum(compW, LIMITS.width.min, LIMITS.width.max));
      valW.textContent = st.width != null ? `${st.width}px` : 'Auto';
      inpH.value = String(st.height ?? clampNum(compH, LIMITS.height.min, LIMITS.height.max));
      valH.textContent = st.height != null ? `${st.height}px` : 'Auto';
      const defIcon = el?.classList?.contains('tool-btn') ? 19 : 18;
      const defFont = el?.classList?.contains('tool-btn') ? 10 : 12;
      inpIcon.value = String(st.iconSize ?? defIcon);
      valIcon.textContent = `${st.iconSize ?? defIcon}px`;
      inpFont.value = String(st.fontSize ?? defFont);
      valFont.textContent = `${st.fontSize ?? defFont}px`;
      inpGap.value = String(st.gapBefore ?? 0);
      valGap.textContent = `${st.gapBefore ?? 0}px`;
    }
  }

  function mutateItemStyle(patch) {
    if (!editMode || !selectedTarget) return;
    if (!workingLayout) return;

    if (selectedTarget.kind === 'group') {
      const gid = selectedTarget.id;
      const cur = workingLayout.groupStyles[gid] || {};
      workingLayout.groupStyles[gid] = { ...cur, ...patch };
    } else if (selectedTarget.kind === 'panel') {
      const pid = selectedTarget.id;
      const cur = workingLayout.panels[pid] || {};
      workingLayout.panels[pid] = { ...cur, ...patch };
    } else {
      const id = selectedTarget.id;
      const cur = workingLayout.items[id] || {};
      workingLayout.items[id] = { ...cur, ...patch };
    }
    workingLayout = applyLayout(workingLayout);
    syncInspectorUI();
    positionResizeHandle();
  }

  function scaleSelectedItem(deltaPx) {
    if (!editMode || !selectedTarget) return;
    const el = findElementForTarget(selectedTarget);
    if (!el) return;
    const uiScale = Math.max(0.5, callbacks.getUiScale ? callbacks.getUiScale() : 1);
    const r = el.getBoundingClientRect();
    const curW = Math.round(r.width / uiScale);
    const curH = Math.round(r.height / uiScale);

    if (selectedTarget.kind === 'group') {
      const curGap = workingLayout.groupStyles[selectedTarget.id]?.gap ?? 4;
      mutateItemStyle({ gap: clampNum(curGap + (deltaPx > 0 ? 2 : -2), LIMITS.groupGap.min, LIMITS.groupGap.max) });
      return;
    }

    if (selectedTarget.kind === 'panel') {
      const ps = workingLayout.panels[selectedTarget.id] || {};
      const nextMW = clampNum((ps.maxWidth ?? curW) + deltaPx * 4, LIMITS.panelMaxWidth.min, LIMITS.panelMaxWidth.max);
      const nextFont = clampNum((ps.fontSize ?? 12) + (deltaPx > 0 ? 1 : -1), LIMITS.fontSize.min, LIMITS.fontSize.max);
      const nextIcon = clampNum((ps.iconSize ?? 16) + (deltaPx > 0 ? 1 : -1), LIMITS.iconSize.min, LIMITS.iconSize.max);
      mutateItemStyle({ maxWidth: nextMW, fontSize: nextFont, iconSize: nextIcon });
      return;
    }

    const st = workingLayout.items[selectedTarget.id] || {};
    const defIcon = el.classList.contains('tool-btn') ? 19 : 18;
    const defFont = el.classList.contains('tool-btn') ? 10 : 12;
    const nextW = clampNum((st.width ?? curW) + deltaPx, LIMITS.width.min, LIMITS.width.max);
    const nextH = clampNum((st.height ?? curH) + Math.round(deltaPx * 0.75), LIMITS.height.min, LIMITS.height.max);
    const nextIcon = clampNum((st.iconSize ?? defIcon) + (deltaPx > 0 ? 2 : -2), LIMITS.iconSize.min, LIMITS.iconSize.max);
    const nextFont = clampNum((st.fontSize ?? defFont) + (deltaPx > 0 ? 1 : -1), LIMITS.fontSize.min, LIMITS.fontSize.max);
    mutateItemStyle({ width: nextW, height: nextH, iconSize: nextIcon, fontSize: nextFont });
  }

  function moveSelectedOrder(step) {
    if (!editMode || !selectedTarget || selectedTarget.kind === 'panel') return;
    if (selectedTarget.kind === 'group') {
      const order = workingLayout.sidebar.groupOrder;
      const idx = order.indexOf(selectedTarget.id);
      const nextIdx = idx + step;
      if (idx === -1 || nextIdx < 0 || nextIdx >= order.length) return;
      [order[idx], order[nextIdx]] = [order[nextIdx], order[idx]];
      workingLayout = applyLayout(workingLayout);
      return;
    }

    const id = selectedTarget.id;
    if (id.startsWith('nav-')) {
      const zones = ['left', 'center', 'right'];
      const flat = [];
      for (const z of zones) {
        for (const item of workingLayout.navbar[z]) flat.push({ zone: z, id: item });
      }
      const pos = flat.findIndex((x) => x.id === id);
      const targetPos = pos + step;
      if (pos === -1 || targetPos < 0 || targetPos >= flat.length) return;
      const curZone = flat[pos].zone;
      const curArr = workingLayout.navbar[curZone];
      const localIdx = curArr.indexOf(id);
      const targetEntry = flat[targetPos];
      if (targetEntry.zone === curZone) {
        const tgtIdx = curArr.indexOf(targetEntry.id);
        curArr.splice(localIdx, 1);
        curArr.splice(tgtIdx, 0, id);
      } else {
        curArr.splice(localIdx, 1);
        const destArr = workingLayout.navbar[targetEntry.zone];
        const tgtIdx = destArr.indexOf(targetEntry.id);
        destArr.splice(step < 0 ? tgtIdx : tgtIdx + 1, 0, id);
      }
      workingLayout = applyLayout(workingLayout);
      return;
    }

    if (id.startsWith('tool-')) {
      const order = workingLayout.sidebar.groupOrder;
      const flat = [];
      for (const g of order) {
        for (const item of workingLayout.sidebar.groups[g]) flat.push({ group: g, id: item });
      }
      const pos = flat.findIndex((x) => x.id === id);
      const targetPos = pos + step;
      if (pos === -1 || targetPos < 0 || targetPos >= flat.length) return;
      const curG = flat[pos].group;
      const tgt = flat[targetPos];
      const srcArr = workingLayout.sidebar.groups[curG];
      srcArr.splice(srcArr.indexOf(id), 1);
      const dstArr = workingLayout.sidebar.groups[tgt.group];
      if (curG === tgt.group) {
        const idxDst = dstArr.indexOf(tgt.id);
        dstArr.splice(step > 0 ? idxDst + 1 : idxDst, 0, id);
      } else {
        const idxDst = dstArr.indexOf(tgt.id);
        dstArr.splice(step > 0 ? 0 : dstArr.length, 0, id);
      }
      workingLayout = applyLayout(workingLayout);
    }
  }

  function resetSelectedItemStyle() {
    if (!editMode || !selectedTarget || !workingLayout) return;
    if (selectedTarget.kind === 'group') delete workingLayout.groupStyles[selectedTarget.id];
    else if (selectedTarget.kind === 'panel') delete workingLayout.panels[selectedTarget.id];
    else delete workingLayout.items[selectedTarget.id];
    workingLayout = applyLayout(workingLayout);
    syncInspectorUI();
    positionResizeHandle();
  }

  /* ------------------------------------------------------------------------
     Pointer Events Drag & Drop (Mouse, Touch & Stylus Safe + Strictly Contained)
     ------------------------------------------------------------------------ */

  function computeDropTarget(clientX, clientY) {
    if (!dragState) return null;

    if (dragState.kind === 'nav') {
      const topBar = getTopBar();
      const barRect = topBar.getBoundingClientRect();
      // Clamp pointer inside navbar bounds so item can NEVER drop outside navbar container
      const cx = Math.max(barRect.left + 2, Math.min(barRect.right - 2, clientX));
      const cy = Math.max(barRect.top + 2, Math.min(barRect.bottom - 2, clientY));

      const items = Array.from(topBar.querySelectorAll('.custom-nav-item')).filter((el) => el !== dragState.el);
      let best = null;
      let bestScore = Infinity;
      for (const item of items) {
        const r = item.getBoundingClientRect();
        const midX = r.left + r.width * 0.5;
        const midY = r.top + r.height * 0.5;
        // Strongly weight same-row items first
        const score = Math.abs(cy - midY) * 3.5 + Math.abs(cx - midX);
        if (score < bestScore) {
          bestScore = score;
          best = item;
        }
      }
      if (best) {
        const r = best.getBoundingClientRect();
        const before = cx < (r.left + r.width * 0.5);
        const zone = best.closest('[data-layout-zone]')?.dataset?.layoutZone || 'right';
        return {
          kind: 'nav',
          zone,
          refId: best.dataset.layoutId,
          before,
          indicator: {
            x: before ? Math.max(barRect.left + 2, r.left - 3) : Math.min(barRect.right - 5, r.right + 1),
            y: r.top,
            w: 3,
            h: Math.max(24, r.height)
          }
        };
      }
      return null;
    }

    if (dragState.kind === 'side-item') {
      const dockScroll = getDockScroll();
      const dockRect = dockScroll.getBoundingClientRect();
      const cx = Math.max(dockRect.left + 2, Math.min(dockRect.right - 2, clientX));
      const cy = Math.max(dockRect.top + 2, Math.min(dockRect.bottom - 2, clientY));
      const isHorizontal = document.body.classList.contains('layout-portrait');

      const items = Array.from(dockScroll.querySelectorAll('.custom-side-item')).filter((el) => el !== dragState.el);
      let best = null;
      let bestDist = Infinity;
      for (const item of items) {
        const r = item.getBoundingClientRect();
        const midX = r.left + r.width * 0.5;
        const midY = r.top + r.height * 0.5;
        const d = isHorizontal ? Math.abs(cx - midX) + Math.abs(cy - midY) * 2 : Math.abs(cy - midY) + Math.abs(cx - midX) * 2;
        if (d < bestDist) {
          bestDist = d;
          best = item;
        }
      }

      if (best) {
        const r = best.getBoundingClientRect();
        const groupId = best.closest('.sidebar-section')?.dataset?.layoutGroup;
        const before = isHorizontal ? (cx < r.left + r.width * 0.5) : (cy < r.top + r.height * 0.5);
        return {
          kind: 'side-item',
          groupId,
          refId: best.dataset.layoutId,
          before,
          indicator: isHorizontal
            ? { x: before ? r.left - 3 : r.right + 1, y: r.top, w: 3, h: Math.max(28, r.height) }
            : { x: r.left, y: before ? r.top - 3 : r.bottom + 1, w: Math.max(32, r.width), h: 3 }
        };
      }

      // Allow dropping into an empty sidebar section
      const secs = Array.from(dockScroll.querySelectorAll('.sidebar-section'));
      for (const sec of secs) {
        const sr = sec.getBoundingClientRect();
        if (cy >= sr.top && cy <= sr.bottom && cx >= sr.left && cx <= sr.right) {
          return {
            kind: 'side-item',
            groupId: sec.dataset.layoutGroup,
            refId: null,
            before: false,
            indicator: { x: sr.left + 4, y: sr.top + 16, w: Math.max(28, sr.width - 8), h: 3 }
          };
        }
      }
      return null;
    }

    if (dragState.kind === 'side-group') {
      const dockScroll = getDockScroll();
      const dockRect = dockScroll.getBoundingClientRect();
      const cx = Math.max(dockRect.left + 2, Math.min(dockRect.right - 2, clientX));
      const cy = Math.max(dockRect.top + 2, Math.min(dockRect.bottom - 2, clientY));
      const isHorizontal = document.body.classList.contains('layout-portrait');

      const secs = Array.from(dockScroll.querySelectorAll('.sidebar-section')).filter((el) => el !== dragState.el);
      let best = null;
      let bestDist = Infinity;
      for (const sec of secs) {
        const r = sec.getBoundingClientRect();
        const d = isHorizontal ? Math.abs(cx - (r.left + r.width * 0.5)) : Math.abs(cy - (r.top + r.height * 0.5));
        if (d < bestDist) {
          bestDist = d;
          best = sec;
        }
      }
      if (best) {
        const r = best.getBoundingClientRect();
        const before = isHorizontal ? (cx < r.left + r.width * 0.5) : (cy < r.top + r.height * 0.5);
        return {
          kind: 'side-group',
          refGroupId: best.dataset.layoutGroup,
          before,
          indicator: isHorizontal
            ? { x: before ? r.left - 3 : r.right + 1, y: r.top, w: 4, h: Math.max(40, r.height) }
            : { x: r.left + 2, y: before ? r.top - 3 : r.bottom + 1, w: Math.max(40, r.width - 4), h: 4 }
        };
      }
    }

    return null;
  }

  function showDropIndicator(drop) {
    if (!dropIndicator) return;
    if (!drop || !drop.indicator) {
      dropIndicator.classList.add('hidden');
      return;
    }
    const { x, y, w, h } = drop.indicator;
    dropIndicator.style.left = `${Math.round(x)}px`;
    dropIndicator.style.top = `${Math.round(y)}px`;
    dropIndicator.style.width = `${Math.round(w)}px`;
    dropIndicator.style.height = `${Math.round(h)}px`;
    dropIndicator.classList.remove('hidden');
  }

  function commitDrop(drop) {
    if (!dragState || !drop || !workingLayout) return;

    if (drop.kind === 'nav') {
      const id = dragState.id;
      for (const z of ['left', 'center', 'right']) {
        workingLayout.navbar[z] = workingLayout.navbar[z].filter((x) => x !== id);
      }
      const arr = workingLayout.navbar[drop.zone];
      if (drop.refId) {
        const idx = arr.indexOf(drop.refId);
        if (idx === -1) arr.push(id);
        else arr.splice(drop.before ? idx : idx + 1, 0, id);
      } else {
        arr.push(id);
      }
      workingLayout = applyLayout(workingLayout);
      return;
    }

    if (drop.kind === 'side-item') {
      const id = dragState.id;
      for (const gid of workingLayout.sidebar.groupOrder) {
        workingLayout.sidebar.groups[gid] = (workingLayout.sidebar.groups[gid] || []).filter((x) => x !== id);
      }
      const arr = workingLayout.sidebar.groups[drop.groupId] || workingLayout.sidebar.groups[workingLayout.sidebar.groupOrder[0]];
      if (drop.refId) {
        const idx = arr.indexOf(drop.refId);
        if (idx === -1) arr.push(id);
        else arr.splice(drop.before ? idx : idx + 1, 0, id);
      } else {
        arr.push(id);
      }
      workingLayout = applyLayout(workingLayout);
      return;
    }

    if (drop.kind === 'side-group') {
      const gid = dragState.id;
      const arr = workingLayout.sidebar.groupOrder.filter((x) => x !== gid);
      const idx = arr.indexOf(drop.refGroupId);
      if (idx === -1) arr.push(gid);
      else arr.splice(drop.before ? idx : idx + 1, 0, gid);
      workingLayout.sidebar.groupOrder = arr;
      workingLayout = applyLayout(workingLayout);
    }
  }

  function onEditPointerDown(e) {
    if (!editMode) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.target.closest('#layout-editor-bar') || e.target.closest('#btn-edit-layout') || e.target.closest('#ui-resize-handle') || e.target.closest('.modal-dialog')) {
      return;
    }

    const groupHandle = e.target.closest('.sidebar-group-handle');
    const navItem = e.target.closest('#top-bar .custom-nav-item');
    const sideItem = e.target.closest('#tool-dock .custom-side-item');
    const panelItem = e.target.closest('.custom-panel-item');

    if (groupHandle) {
      const sec = groupHandle.closest('.sidebar-section');
      if (!sec) return;
      e.preventDefault();
      e.stopPropagation();
      const gid = sec.dataset.layoutGroup;
      selectedTarget = { kind: 'group', id: gid };
      updateSelectionHighlight();
      dragState = {
        kind: 'side-group',
        id: gid,
        el: sec,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        started: false,
        drop: null
      };
      return;
    }

    if (navItem || sideItem) {
      const el = navItem || sideItem;
      const id = el.dataset.layoutId;
      e.preventDefault();
      e.stopPropagation();
      selectedTarget = { kind: 'item', id };
      updateSelectionHighlight();
      dragState = {
        kind: navItem ? 'nav' : 'side-item',
        id,
        el,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        started: false,
        drop: null
      };
      return;
    }

    if (panelItem) {
      e.preventDefault();
      e.stopPropagation();
      selectedTarget = { kind: 'panel', id: panelItem.dataset.layoutId };
      updateSelectionHighlight();
    }
  }

  function onGlobalPointerMove(e) {
    if (resizeState && e.pointerId === resizeState.pointerId) {
      e.preventDefault();
      const uiScale = Math.max(0.5, callbacks.getUiScale ? callbacks.getUiScale() : 1);
      const dx = (e.clientX - resizeState.startX) / uiScale;
      const dy = (e.clientY - resizeState.startY) / uiScale;
      if (resizeState.target.kind === 'panel') {
        const nextMW = clampNum(resizeState.baseW + dx, LIMITS.panelMaxWidth.min, LIMITS.panelMaxWidth.max);
        mutateItemStyle({ maxWidth: nextMW });
      } else {
        const nextW = clampNum(resizeState.baseW + dx, LIMITS.width.min, LIMITS.width.max);
        const nextH = clampNum(resizeState.baseH + dy, LIMITS.height.min, LIMITS.height.max);
        mutateItemStyle({ width: nextW, height: nextH });
      }
      return;
    }

    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const dist = Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY);
    if (!dragState.started) {
      if (dist < 6) return;
      dragState.started = true;
      dragState.el.classList.add('ui-dragging-source');
      dragGhostEl = document.createElement('div');
      dragGhostEl.className = 'ui-drag-ghost';
      dragGhostEl.textContent = dragState.el.dataset.layoutLabel || dragState.id;
      document.body.appendChild(dragGhostEl);
    }

    e.preventDefault();
    if (dragGhostEl) {
      dragGhostEl.style.left = `${Math.round(e.clientX + 12)}px`;
      dragGhostEl.style.top = `${Math.round(e.clientY + 12)}px`;
    }

    // Auto-scroll sidebar if dragging near edge
    if (dragState.kind !== 'nav') {
      const ds = getDockScroll();
      if (ds) {
        const r = ds.getBoundingClientRect();
        if (document.body.classList.contains('layout-portrait')) {
          if (e.clientX < r.left + 26) ds.scrollLeft -= 8;
          else if (e.clientX > r.right - 26) ds.scrollLeft += 8;
        } else {
          if (e.clientY < r.top + 26) ds.scrollTop -= 8;
          else if (e.clientY > r.bottom - 26) ds.scrollTop += 8;
        }
      }
    }

    dragState.drop = computeDropTarget(e.clientX, e.clientY);
    showDropIndicator(dragState.drop);
  }

  function finishPointerInteraction(e) {
    if (resizeState && (!e || e.pointerId === resizeState.pointerId)) {
      resizeState = null;
      suppressClickUntil = Date.now() + 180;
    }
    if (!dragState || (e && e.pointerId !== dragState.pointerId)) return;

    if (dragState.started) {
      dragState.el.classList.remove('ui-dragging-source');
      if (dragState.drop) {
        commitDrop(dragState.drop);
      }
      suppressClickUntil = Date.now() + 220;
    }
    if (dragGhostEl) {
      dragGhostEl.remove();
      dragGhostEl = null;
    }
    showDropIndicator(null);
    dragState = null;
  }

  function onResizeHandlePointerDown(e) {
    if (!editMode || !selectedTarget || selectedTarget.kind === 'group') return;
    const el = findElementForTarget(selectedTarget);
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    const uiScale = Math.max(0.5, callbacks.getUiScale ? callbacks.getUiScale() : 1);
    const r = el.getBoundingClientRect();
    resizeState = {
      pointerId: e.pointerId,
      target: { ...selectedTarget },
      startX: e.clientX,
      startY: e.clientY,
      baseW: Math.round(r.width / uiScale),
      baseH: Math.round(r.height / uiScale)
    };
  }

  function interceptEditClicks(e) {
    if (!editMode && Date.now() > suppressClickUntil) return;
    if (e.target.closest('#layout-editor-bar') || e.target.closest('#btn-edit-layout') || e.target.closest('.modal-dialog') || e.target.closest('#btn-exit-fullscreen-float')) {
      return;
    }
    if (e.target.closest('#top-bar') || e.target.closest('#tool-dock') || e.target.closest('.custom-panel-item')) {
      e.preventDefault();
      e.stopPropagation();
      if (editMode) {
        const groupHandle = e.target.closest('.sidebar-group-handle');
        const navItem = e.target.closest('#top-bar .custom-nav-item');
        const sideItem = e.target.closest('#tool-dock .custom-side-item');
        const panelItem = e.target.closest('.custom-panel-item');
        if (groupHandle) {
          const gid = groupHandle.closest('.sidebar-section')?.dataset?.layoutGroup;
          if (gid) { selectedTarget = { kind: 'group', id: gid }; updateSelectionHighlight(); }
        } else if (navItem || sideItem) {
          const id = (navItem || sideItem).dataset.layoutId;
          if (id) { selectedTarget = { kind: 'item', id }; updateSelectionHighlight(); }
        } else if (panelItem) {
          const id = panelItem.dataset.layoutId;
          if (id) { selectedTarget = { kind: 'panel', id }; updateSelectionHighlight(); }
        }
      }
    }
  }

  /* ------------------------------------------------------------------------
     Public Lifecycle (Enter / Save / Cancel / Reset)
     ------------------------------------------------------------------------ */

  function enterEditMode() {
    if (editMode) {
      cancelAndExit();
      return;
    }
    if (callbacks.closePopovers) callbacks.closePopovers();
    if (SmartBoard.Canvas?.cancelActiveGesture) SmartBoard.Canvas.cancelActiveGesture();

    ensureEditChrome();
    snapshotBeforeEdit = clone(savedLayout || defaultLayout);
    workingLayout = clone(snapshotBeforeEdit);
    selectedTarget = null;
    editMode = true;

    document.body.classList.add('ui-edit-mode');
    const triggerBtn = document.getElementById('btn-edit-layout');
    if (triggerBtn) {
      triggerBtn.classList.add('active');
      triggerBtn.setAttribute('aria-pressed', 'true');
    }
    if (editorBar) editorBar.classList.remove('hidden');
    syncInspectorUI();
  }

  function exitEditModeCleanly() {
    editMode = false;
    selectedTarget = null;
    dragState = null;
    resizeState = null;
    showDropIndicator(null);
    if (dragGhostEl) { dragGhostEl.remove(); dragGhostEl = null; }
    if (resizeHandleEl) resizeHandleEl.classList.add('hidden');
    document.querySelectorAll('.ui-custom-selected, .ui-dragging-source').forEach((el) => {
      el.classList.remove('ui-custom-selected', 'ui-dragging-source');
    });
    document.body.classList.remove('ui-edit-mode');
    const triggerBtn = document.getElementById('btn-edit-layout');
    if (triggerBtn) {
      triggerBtn.classList.remove('active');
      triggerBtn.setAttribute('aria-pressed', 'false');
    }
    if (editorBar) editorBar.classList.add('hidden');
  }

  function saveAndExit() {
    if (!editMode) return;
    savedLayout = sanitizeLayout(workingLayout || savedLayout || defaultLayout);
    SmartBoard.Storage.saveUiLayout(savedLayout);
    savedLayout = applyLayout(savedLayout);
    workingLayout = null;
    snapshotBeforeEdit = null;
    exitEditModeCleanly();
    if (callbacks.onLayoutCommitted) callbacks.onLayoutCommitted();
    if (callbacks.showToast) callbacks.showToast('Custom layout saved', 'success');
  }

  function cancelAndExit() {
    if (!editMode) return;
    savedLayout = applyLayout(snapshotBeforeEdit || savedLayout || defaultLayout);
    workingLayout = null;
    snapshotBeforeEdit = null;
    exitEditModeCleanly();
    if (callbacks.onLayoutCommitted) callbacks.onLayoutCommitted();
    if (callbacks.showToast) callbacks.showToast('Unsaved layout changes discarded');
  }

  function requestResetLayout() {
    if (callbacks.openResetModal) {
      callbacks.openResetModal();
    } else {
      resetToDefault();
    }
  }

  function resetToDefault() {
    savedLayout = clone(defaultLayout);
    SmartBoard.Storage.clearUiLayout();
    savedLayout = applyLayout(savedLayout);
    if (editMode) {
      workingLayout = clone(savedLayout);
      snapshotBeforeEdit = clone(savedLayout);
      selectedTarget = null;
      updateSelectionHighlight();
    }
    if (callbacks.closeResetModal) callbacks.closeResetModal();
    if (callbacks.onLayoutCommitted) callbacks.onLayoutCommitted();
    if (callbacks.showToast) callbacks.showToast('Layout reset to default', 'success');
  }

  function reapplySavedLayout() {
    savedLayout = applyLayout(savedLayout || defaultLayout);
  }

  function bindInspectorEvents() {
    const bindRange = (inputId, handler) => {
      const inp = document.getElementById(inputId);
      if (!inp) return;
      inp.addEventListener('input', () => handler(Number(inp.value)));
    };

    bindRange('inp-item-w', (v) => mutateItemStyle({ width: clampNum(v, LIMITS.width.min, LIMITS.width.max) }));
    bindRange('inp-item-h', (v) => mutateItemStyle({ height: clampNum(v, LIMITS.height.min, LIMITS.height.max) }));
    bindRange('inp-item-icon', (v) => mutateItemStyle({ iconSize: clampNum(v, LIMITS.iconSize.min, LIMITS.iconSize.max) }));
    bindRange('inp-item-font', (v) => mutateItemStyle({ fontSize: clampNum(v, LIMITS.fontSize.min, LIMITS.fontSize.max) }));
    bindRange('inp-item-gap', (v) => {
      if (selectedTarget?.kind === 'group') {
        mutateItemStyle({ gap: clampNum(v, LIMITS.groupGap.min, LIMITS.groupGap.max) });
      } else {
        mutateItemStyle({ gapBefore: clampNum(v, LIMITS.gapBefore.min, LIMITS.gapBefore.max) });
      }
    });
    bindRange('inp-panel-maxw', (v) => mutateItemStyle({ maxWidth: clampNum(v, LIMITS.panelMaxWidth.min, LIMITS.panelMaxWidth.max) }));

    document.getElementById('btn-item-scale-down')?.addEventListener('click', () => scaleSelectedItem(-8));
    document.getElementById('btn-item-scale-up')?.addEventListener('click', () => scaleSelectedItem(8));
    document.getElementById('btn-group-cols-toggle')?.addEventListener('click', () => {
      if (!selectedTarget || selectedTarget.kind !== 'group') return;
      const cur = workingLayout?.groupStyles[selectedTarget.id]?.cols === 2 ? 2 : 1;
      mutateItemStyle({ cols: cur === 2 ? 1 : 2 });
    });
    document.getElementById('btn-item-move-prev')?.addEventListener('click', () => moveSelectedOrder(-1));
    document.getElementById('btn-item-move-next')?.addEventListener('click', () => moveSelectedOrder(1));
    document.getElementById('btn-item-reset-one')?.addEventListener('click', resetSelectedItemStyle);

    document.getElementById('btn-layout-save')?.addEventListener('click', saveAndExit);
    document.getElementById('btn-layout-cancel')?.addEventListener('click', cancelAndExit);
    document.getElementById('btn-layout-reset')?.addEventListener('click', requestResetLayout);
    document.getElementById('btn-confirm-reset-layout')?.addEventListener('click', resetToDefault);
  }

  function init(opts = {}) {
    callbacks = { ...callbacks, ...opts };
    defaultLayout = captureDefaultLayout();
    const persisted = SmartBoard.Storage.loadUiLayout ? SmartBoard.Storage.loadUiLayout() : null;
    savedLayout = applyLayout(persisted || defaultLayout);
    ensureEditChrome();
    bindInspectorEvents();

    // Capture-phase listeners for Edit Mode drag-and-drop and click safety
    document.addEventListener('pointerdown', onEditPointerDown, true);
    global.addEventListener('pointermove', onGlobalPointerMove, { passive: false });
    global.addEventListener('pointerup', finishPointerInteraction, true);
    global.addEventListener('pointercancel', finishPointerInteraction, true);
    document.addEventListener('click', interceptEditClicks, true);
    global.addEventListener('resize', () => {
      if (editMode) positionResizeHandle();
    });
    const dockScroll = getDockScroll();
    if (dockScroll) {
      dockScroll.addEventListener('scroll', () => {
        if (editMode) positionResizeHandle();
      });
    }
  }

  SmartBoard.UICustomizer = {
    init,
    enterEditMode,
    saveAndExit,
    cancelAndExit,
    requestResetLayout,
    resetToDefault,
    reapplySavedLayout,
    selectLayoutItem: (kind, id) => {
      if (!editMode) return;
      selectedTarget = { kind, id };
      updateSelectionHighlight();
    },
    isEditMode: () => editMode,
    getLayout: () => clone(getActiveLayout()),
    getSavedLayout: () => clone(savedLayout || defaultLayout),
    getDefaultLayout: () => clone(defaultLayout),
    applyLayout: (l) => {
      const clean = applyLayout(l);
      if (editMode) workingLayout = clone(clean);
      else savedLayout = clone(clean);
      return clean;
    }
  };
})(window);
