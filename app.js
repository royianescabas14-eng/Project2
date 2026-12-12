/* global ALBION_WEAPONS, ALBION_ZONES */
(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // Constants and tiny helpers
  // ---------------------------------------------------------------------------

  const STORAGE_KEY = "albionZergBoard.v1";
  const WEAPONS = Array.isArray(window.ALBION_WEAPONS) ? window.ALBION_WEAPONS : [];
  const WEAPON_MAP = new Map(WEAPONS.map((weapon) => [weapon.identifier, weapon]));
  const ZONES = Array.isArray(window.ALBION_ZONES) ? window.ALBION_ZONES : [];
  const ZONE_MAP = new Map(ZONES.map((zone) => [zone.id, zone]));
  const DEFAULT_ZONE_ID = ZONE_MAP.has("0305") ? "0305" : ZONES[0]?.id || null;
  const CLASSES = [
    "Tank",
    "Healer",
    "Support",
    "Melee DPS",
    "Ranged DPS",
    "Battlemount",
    "Scout",
    "Other",
  ];
  const COLORS = [
    "#d7a85b",
    "#6fa8c9",
    "#b47ad1",
    "#6fbf8b",
    "#d87878",
    "#c9c35b",
    "#7d8fe0",
    "#d18f5a",
    "#8fd0c2",
    "#c77fa8",
  ];

  const $ = (id) => document.getElementById(id);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const round2 = (value) => Math.round(value * 100) / 100;
  const uid = (prefix) =>
    `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  const escapeHtml = (value) =>
    String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");

  const escapeAttr = (value) => escapeHtml(value);

  const getWeapon = (identifier) => WEAPON_MAP.get(identifier) || null;
  const getZone = (identifier) => ZONE_MAP.get(identifier) || null;

  const ZONE_BAND_LABELS = {
    black: "Black zone",
    red: "Red zone",
    yellow: "Yellow zone",
    safe: "Blue zone",
    city: "City",
  };

  const zoneBandLabel = (zone) => ZONE_BAND_LABELS[zone?.band] || "Zone";

  const zoneMeta = (zone) => {
    if (!zone) return "";
    const pieces = [
      `T${zone.tier}`,
      zoneBandLabel(zone),
      zone.continent === "outlands" ? "Outlands" : "Royal",
    ];
    if (zone.quality) pieces.push(zone.quality);
    return pieces.join(" · ");
  };

  const initialsOf = (name) => {
    const parts = String(name || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!parts.length) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const sentenceCase = (text) => {
    const value = String(text || "");
    return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
  };

  const formatRelativeTime = (timestamp) => {
    const time = Number(timestamp) || 0;
    const diff = Date.now() - time;
    if (diff < 60_000) return "just now";
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
    if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
    return new Date(time).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
  };

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  function defaultMapView() {
    return DEFAULT_ZONE_ID
      ? { kind: "zone", zoneId: DEFAULT_ZONE_ID }
      : { kind: "world", zoneId: null };
  }

  function defaultState() {
    return {
      version: 1,
      members: [],
      signups: [],
      regridHistory: [],
      ui: { activeTab: "planner", mapView: defaultMapView() },
      updatedAt: Date.now(),
    };
  }

  function normalizePath(rawPath) {
    if (!Array.isArray(rawPath)) return [];
    return rawPath
      .map((point) => {
        if (!point || typeof point !== "object") return null;
        const x = Number(point.x);
        const y = Number(point.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        return { x: round2(clamp(x, 0, 100)), y: round2(clamp(y, 0, 100)) };
      })
      .filter(Boolean);
  }

  function normalizeZonePlacements(rawPlacements) {
    const placements = {};
    if (!rawPlacements || typeof rawPlacements !== "object") return placements;
    Object.entries(rawPlacements).forEach(([zoneId, raw]) => {
      if (!/^\d{4}$/.test(zoneId) || !raw || typeof raw !== "object") return;
      const x = Number(raw.x);
      const y = Number(raw.y);
      placements[zoneId] = {
        x: Number.isFinite(x) ? round2(clamp(x, 2, 98)) : 50,
        y: Number.isFinite(y) ? round2(clamp(y, 2, 98)) : 42,
        path: normalizePath(raw.path),
        note: String(raw.note || "").slice(0, 240),
      };
    });
    return placements;
  }

  function normalizeMapView(raw) {
    if (!raw || typeof raw !== "object") return defaultMapView();
    const zoneId = getZone(raw.zoneId) ? raw.zoneId : DEFAULT_ZONE_ID;
    if (raw.kind === "world") return { kind: "world", zoneId };
    return { kind: "zone", zoneId };
  }

  function normalizeMember(raw, index) {
    if (!raw || typeof raw !== "object") return null;
    const weaponId = getWeapon(raw.weaponId) ? raw.weaponId : null;
    const regridWeaponId = getWeapon(raw.regridWeaponId) ? raw.regridWeaponId : null;
    const x = Number(raw.x);
    const y = Number(raw.y);
    const memberClass = CLASSES.includes(raw.class) ? raw.class : "Ranged DPS";
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : uid("m"),
      name: String(raw.name || "Unnamed").slice(0, 40),
      weaponId,
      regridWeaponId,
      class: memberClass,
      task: String(raw.task || "").slice(0, 80),
      x: Number.isFinite(x) ? round2(clamp(x, 2, 98)) : round2(50 + (Math.random() * 8 - 4)),
      y: Number.isFinite(y) ? round2(clamp(y, 2, 98)) : round2(30 + (Math.random() * 8 - 4)),
      path: normalizePath(raw.path),
      kiteNote: String(raw.kiteNote || "").slice(0, 240),
      zones: normalizeZonePlacements(raw.zones),
      color:
        typeof raw.color === "string" && /^#[0-9a-f]{6}$/i.test(raw.color)
          ? raw.color
          : COLORS[index % COLORS.length],
      createdAt: Number(raw.createdAt) || Date.now(),
    };
  }

  function normalizeSignup(raw, index) {
    if (!raw || typeof raw !== "object") return null;
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : uid("s"),
      name: String(raw.name || "Unnamed").slice(0, 40),
      weaponId: getWeapon(raw.weaponId) ? raw.weaponId : null,
      class: CLASSES.includes(raw.class) ? raw.class : "Ranged DPS",
      task: String(raw.task || "").slice(0, 80),
      availability: String(raw.availability || "").slice(0, 120),
      notes: String(raw.notes || "").slice(0, 500),
      addedMemberId: typeof raw.addedMemberId === "string" ? raw.addedMemberId : null,
      createdAt: Number(raw.createdAt) || Date.now(),
      color: COLORS[(index + 3) % COLORS.length],
    };
  }

  function normalizeState(raw) {
    const base = defaultState();
    if (!raw || typeof raw !== "object") return base;

    base.members = (Array.isArray(raw.members) ? raw.members : [])
      .map((member, index) => normalizeMember(member, index))
      .filter(Boolean);
    base.signups = (Array.isArray(raw.signups) ? raw.signups : [])
      .map((signup, index) => normalizeSignup(signup, index))
      .filter(Boolean);
    base.regridHistory = (Array.isArray(raw.regridHistory) ? raw.regridHistory : [])
      .filter((entry) => entry && typeof entry === "object")
      .map((entry) => ({
        id: typeof entry.id === "string" ? entry.id : uid("h"),
        memberId: String(entry.memberId || ""),
        memberName: String(entry.memberName || "Unknown"),
        fromId: getWeapon(entry.fromId) ? entry.fromId : null,
        toId: getWeapon(entry.toId) ? entry.toId : null,
        at: Number(entry.at) || Date.now(),
      }));
    if (raw.ui && typeof raw.ui === "object" && typeof raw.ui.activeTab === "string") {
      base.ui.activeTab = ["planner", "weapons", "regrid", "signup"].includes(raw.ui.activeTab)
        ? raw.ui.activeTab
        : "planner";
    }
    if (raw.ui && typeof raw.ui === "object") {
      base.ui.mapView = normalizeMapView(raw.ui.mapView);
    }
    base.updatedAt = Number(raw.updatedAt) || Date.now();
    return base;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      return normalizeState(JSON.parse(raw));
    } catch (error) {
      console.warn("Could not load board from localStorage.", error);
      return defaultState();
    }
  }

  function saveState() {
    state.updatedAt = Date.now();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      console.warn("Could not save board to localStorage.", error);
    }
  }

  let state = loadState();
  let selectedMemberId = null;
  let dragState = null;
  let mapZoom = 1;
  let mapView = { ...state.ui.mapView };
  let zonePickerSearch = "";
  let zonePickerFilter = "All";
  let librarySearch = "";
  let libraryFilter = "All";
  let signupWeaponId = null;
  let weaponPickerState = { onSelect: null, selectedId: null, search: "", filter: "All" };
  let toastTimer = null;
  let drawRaf = null;
  let drawState = { active: false, memberId: null, points: [], cursor: null };

  function getMember(id) {
    return state.members.find((member) => member.id === id) || null;
  }

  function getSignup(id) {
    return state.signups.find((signup) => signup.id === id) || null;
  }

  // ---------------------------------------------------------------------------
  // Map boards (world overview + per-zone tactical maps)
  // ---------------------------------------------------------------------------

  const isZoneView = () => mapView.kind === "zone" && Boolean(getZone(mapView.zoneId));
  const currentZone = () => (isZoneView() ? getZone(mapView.zoneId) : null);

  function defaultZonePlacement(member) {
    const index = Math.max(0, state.members.indexOf(member));
    const total = Math.max(1, state.members.length);
    const columns = Math.max(3, Math.ceil(Math.sqrt(total)));
    const rows = Math.max(1, Math.ceil(total / columns));
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = columns === 1 ? 50 : 28 + (column * 44) / (columns - 1);
    const y = rows === 1 ? 50 : 32 + (row * 36) / (rows - 1);
    return {
      x: round2(clamp(x, 4, 96)),
      y: round2(clamp(y, 4, 96)),
      path: [],
      note: "",
    };
  }

  function ensureZonePlacement(member, zoneId) {
    if (!member || !zoneId) return null;
    let placement = member.zones[zoneId];
    if (!placement) {
      placement = defaultZonePlacement(member);
      member.zones[zoneId] = placement;
    }
    return placement;
  }

  function getPlacement(member) {
    if (!isZoneView()) {
      return {
        x: member.x,
        y: member.y,
        path: member.path,
        note: member.kiteNote,
      };
    }
    return ensureZonePlacement(member, mapView.zoneId);
  }

  function setPlacementPosition(member, x, y) {
    if (!isZoneView()) {
      member.x = x;
      member.y = y;
      return;
    }
    const placement = ensureZonePlacement(member, mapView.zoneId);
    placement.x = x;
    placement.y = y;
  }

  function getCurrentPath(member) {
    if (!isZoneView()) return member.path;
    const placement = member.zones[mapView.zoneId];
    return placement ? placement.path : [];
  }

  function getCurrentNote(member) {
    if (!isZoneView()) return member.kiteNote;
    const placement = member.zones[mapView.zoneId];
    return placement ? placement.note : "";
  }

  function setCurrentNote(member, note) {
    if (!isZoneView()) {
      member.kiteNote = note;
      return;
    }
    ensureZonePlacement(member, mapView.zoneId).note = note;
  }

  function saveCurrentPath(member, points) {
    const path = points.map((point) => ({ x: round2(point.x), y: round2(point.y) }));
    const note = generateKiteNote(path);
    if (!isZoneView()) {
      member.path = path;
      member.kiteNote = note;
      return;
    }
    const placement = ensureZonePlacement(member, mapView.zoneId);
    placement.path = path;
    placement.note = note;
  }

  function syncZonePlacements() {
    if (!isZoneView()) return false;
    let changed = false;
    state.members.forEach((member) => {
      if (!member.zones[mapView.zoneId]) {
        ensureZonePlacement(member, mapView.zoneId);
        changed = true;
      }
    });
    return changed;
  }

  // ---------------------------------------------------------------------------
  // DOM
  // ---------------------------------------------------------------------------

  const dom = {
    tabs: Array.from(document.querySelectorAll(".tab")),
    views: {
      planner: $("view-planner"),
      weapons: $("view-weapons"),
      regrid: $("view-regrid"),
      signup: $("view-signup"),
    },

    rosterSummary: $("rosterSummary"),
    rosterEmpty: $("rosterEmpty"),
    rosterList: $("rosterList"),
    addMemberBtn: $("addMemberBtn"),
    emptyAddMemberBtn: $("emptyAddMemberBtn"),
    loadDemoBtn: $("loadDemoBtn"),

    mapStage: $("mapStage"),
    mapImage: $("mapImage"),
    mapViewport: $("mapViewport"),
    mapCanvas: $("mapCanvas"),
    mapTokens: $("mapTokens"),
    mapSelection: $("mapSelection"),
    mapSubtitle: $("mapSubtitle"),
    mapRegionLabels: Array.from(document.querySelectorAll(".map-region-label")),
    zoneStageLabel: $("zoneStageLabel"),
    zoneStageName: $("zoneStageName"),
    zoneStageMeta: $("zoneStageMeta"),
    zoneStageBand: $("zoneStageBand"),
    worldViewBtn: $("worldViewBtn"),
    zoneViewBtn: $("zoneViewBtn"),
    zonePickerBtn: $("zonePickerBtn"),
    zonePickerName: $("zonePickerName"),
    zonePickerMeta: $("zonePickerMeta"),
    zonePickerDot: $("zonePickerDot"),
    zoneCount: $("zoneCount"),
    zoomOutBtn: $("zoomOutBtn"),
    zoomInBtn: $("zoomInBtn"),
    zoomLabel: $("zoomLabel"),
    resetViewBtn: $("resetViewBtn"),
    drawSelectedBtn: $("drawSelectedBtn"),

    drawBanner: $("drawBanner"),
    drawBannerTitle: $("drawBannerTitle"),
    drawBannerHint: $("drawBannerHint"),
    undoPointBtn: $("undoPointBtn"),
    clearPointsBtn: $("clearPointsBtn"),
    cancelDrawBtn: $("cancelDrawBtn"),
    finishDrawBtn: $("finishDrawBtn"),

    librarySearch: $("librarySearch"),
    libraryFilters: $("libraryFilters"),
    libraryGrid: $("libraryGrid"),
    weaponCount: $("weaponCount"),

    regridEmpty: $("regridEmpty"),
    regridPanel: $("regridPanel"),
    regridBody: $("regridBody"),
    applyAllRegridBtn: $("applyAllRegridBtn"),
    clearRegridBtn: $("clearRegridBtn"),
    clearHistoryBtn: $("clearHistoryBtn"),
    regridHistory: $("regridHistory"),

    signupForm: $("signupForm"),
    signupName: $("signupName"),
    signupWeaponBtn: $("signupWeaponBtn"),
    signupClass: $("signupClass"),
    signupTask: $("signupTask"),
    signupAvailability: $("signupAvailability"),
    signupNotes: $("signupNotes"),
    signupList: $("signupList"),
    signupEmpty: $("signupEmpty"),
    signupCount: $("signupCount"),
    signupSummary: $("signupSummary"),
    addAllSignupsBtn: $("addAllSignupsBtn"),
    clearSignupsBtn: $("clearSignupsBtn"),

    memberModal: $("memberModal"),
    memberForm: $("memberForm"),
    newMemberName: $("newMemberName"),
    newMemberClass: $("newMemberClass"),
    newMemberTask: $("newMemberTask"),

    weaponModal: $("weaponModal"),
    weaponModalTitle: $("weaponModalTitle"),
    weaponModalSubtitle: $("weaponModalSubtitle"),
    weaponSearch: $("weaponSearch"),
    weaponFilters: $("weaponFilters"),
    weaponPickerGrid: $("weaponPickerGrid"),
    weaponClearBtn: $("weaponClearBtn"),

    zoneModal: $("zoneModal"),
    zoneSearch: $("zoneSearch"),
    zoneFilters: $("zoneFilters"),
    zoneList: $("zoneList"),

    exportBtn: $("exportBtn"),
    importBtn: $("importBtn"),
    importFile: $("importFile"),
    toast: $("toast"),
  };

  // ---------------------------------------------------------------------------
  // Tabs, modals and toast
  // ---------------------------------------------------------------------------

  function showModal(modal) {
    modal.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function hideModal(modal) {
    if (!modal) return;
    modal.hidden = true;
    const anyOpen = Array.from(document.querySelectorAll(".modal")).some(
      (candidate) => !candidate.hidden
    );
    if (!anyOpen) document.body.style.overflow = "";
  }

  function showToast(message, type = "info") {
    clearTimeout(toastTimer);
    dom.toast.textContent = message;
    dom.toast.className = `toast${type === "warn" ? " is-warn" : ""}${
      type === "success" ? " is-success" : ""
    }`;
    dom.toast.hidden = false;
    toastTimer = setTimeout(() => {
      dom.toast.hidden = true;
    }, 3400);
  }

  function setTab(tab, options = {}) {
    const validTab = dom.views[tab] ? tab : "planner";
    if (validTab !== "planner" && drawState.active) cancelDrawing(false);

    state.ui.activeTab = validTab;
    if (options.persist !== false) saveState();

    dom.tabs.forEach((button) => {
      const active = button.dataset.tab === validTab;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
    });
    Object.entries(dom.views).forEach(([key, view]) => {
      view.classList.toggle("is-active", key === validTab);
    });

    if (validTab === "weapons") renderWeaponLibrary();
    if (validTab === "regrid") renderRegrid();
    if (validTab === "signup") renderSignups();
    if (validTab === "planner") {
      requestAnimationFrame(() => {
        requestAnimationFrame(drawPaths);
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Weapon helpers
  // ---------------------------------------------------------------------------

  function weaponButtonContent(weapon) {
    if (!weapon) {
      return '<span class="weapon-button-empty">Pick a weapon</span>';
    }
    return `<img src="${escapeAttr(weapon.icon)}" alt="" loading="lazy"><span>${escapeHtml(
      weapon.shortName
    )}</span>`;
  }

  function weaponInline(weapon) {
    if (!weapon) return '<span class="muted">Not set</span>';
    return `<span class="weapon-inline"><img src="${escapeAttr(
      weapon.icon
    )}" alt="" loading="lazy"><span>${escapeHtml(weapon.shortName)}</span></span>`;
  }

  function filterWeapons(search, filter) {
    let result = WEAPONS;
    if (filter && filter !== "All") {
      result = result.filter((weapon) => weapon.category.name === filter);
    }
    const query = String(search || "").trim().toLowerCase();
    if (query) {
      result = result.filter((weapon) => {
        const haystack = [
          weapon.name,
          weapon.shortName,
          weapon.identifier,
          weapon.category.name,
          weapon.subcategory.name,
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(query);
      });
    }
    return result;
  }

  function renderWeaponGroups(weapons, selectedId, options = {}) {
    const interactive = options.interactive !== false;
    if (!weapons.length) {
      return '<div class="library-empty">No weapons match that search.</div>';
    }

    const groups = new Map();
    weapons.forEach((weapon) => {
      const key = weapon.subcategory.id;
      if (!groups.has(key)) {
        groups.set(key, {
          id: weapon.subcategory.id,
          name: weapon.subcategory.name,
          category: weapon.category.name,
          items: [],
        });
      }
      groups.get(key).items.push(weapon);
    });

    return Array.from(groups.values())
      .sort((a, b) => a.id - b.id)
      .map((group) => {
        const cards = group.items
          .map((weapon) => {
            const selected = weapon.identifier === selectedId;
            if (!interactive) {
              return `<div class="weapon-card" title="${escapeAttr(weapon.name)}">
                <img src="${escapeAttr(weapon.icon)}" alt="" loading="lazy">
                <span class="weapon-card-text">
                  <strong>${escapeHtml(weapon.shortName)}</strong>
                  <small>${escapeHtml(weapon.subcategory.name)}</small>
                </span>
              </div>`;
            }
            return `<button class="weapon-card${selected ? " is-selected" : ""}" type="button" data-weapon-id="${escapeAttr(
              weapon.identifier
            )}" title="${escapeAttr(weapon.name)}">
              <img src="${escapeAttr(weapon.icon)}" alt="" loading="lazy">
              <span class="weapon-card-text">
                <strong>${escapeHtml(weapon.shortName)}</strong>
                <small>${escapeHtml(weapon.subcategory.name)}</small>
              </span>
            </button>`;
          })
          .join("");

        return `<section class="weapon-group">
          <div class="weapon-group-heading">
            <h3>${escapeHtml(group.name)}</h3>
            <span>${escapeHtml(group.category.replace(" Weapons", ""))} &middot; ${
          group.items.length
        }</span>
          </div>
          <div class="weapon-grid">${cards}</div>
        </section>`;
      })
      .join("");
  }

  function setActiveChip(container, value) {
    if (!container) return;
    container.querySelectorAll("[data-filter]").forEach((chip) => {
      const active = chip.dataset.filter === value;
      chip.classList.toggle("is-active", active);
      chip.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function openWeaponPicker(options = {}) {
    weaponPickerState = {
      onSelect: typeof options.onSelect === "function" ? options.onSelect : null,
      selectedId: options.selectedId || null,
      search: "",
      filter: "All",
    };
    dom.weaponModalTitle.textContent = options.title || "Choose weapon";
    dom.weaponModalSubtitle.textContent =
      options.subtitle || `${WEAPONS.length} Tier 8 weapon lines`;
    dom.weaponSearch.value = "";
    setActiveChip(dom.weaponFilters, "All");
    renderWeaponPicker();
    showModal(dom.weaponModal);
    setTimeout(() => dom.weaponSearch.focus(), 30);
  }

  function renderWeaponPicker() {
    const filtered = filterWeapons(weaponPickerState.search, weaponPickerState.filter);
    dom.weaponPickerGrid.innerHTML = renderWeaponGroups(
      filtered,
      weaponPickerState.selectedId
    );
  }

  // ---------------------------------------------------------------------------
  // Roster
  // ---------------------------------------------------------------------------

  function renderRoster() {
    const hasMembers = state.members.length > 0;
    dom.rosterEmpty.hidden = hasMembers;
    dom.rosterList.hidden = !hasMembers;
    dom.rosterList.innerHTML = state.members
      .map((member) => memberCardHTML(member))
      .join("");
    updateRosterSummary();
    updateSelectionUI();
  }

  function memberCardHTML(member) {
    const weapon = getWeapon(member.weaponId);
    const regrid = getWeapon(member.regridWeaponId);
    const selected = selectedMemberId === member.id;
    const currentPath = getCurrentPath(member);
    const currentNote = getCurrentNote(member);
    const classOptions = CLASSES.map(
      (className) =>
        `<option value="${escapeAttr(className)}"${
          className === member.class ? " selected" : ""
        }>${escapeHtml(className)}</option>`
    ).join("");

    return `<article class="member-card${selected ? " is-selected" : ""}" data-member-id="${escapeAttr(
      member.id
    )}" style="--member-color:${escapeAttr(member.color)}">
      <div class="member-card-top">
        <span class="member-color-dot" aria-hidden="true"></span>
        <input class="member-name" data-field="name" type="text" maxlength="40" value="${escapeAttr(
          member.name
        )}" aria-label="Member name" autocomplete="off">
        <button class="icon-btn" type="button" data-action="focus" title="Focus on map" aria-label="Focus ${escapeAttr(
          member.name
        )} on map">⌖</button>
        <button class="icon-btn danger" type="button" data-action="remove" title="Remove member" aria-label="Remove ${escapeAttr(
          member.name
        )}">×</button>
      </div>

      <button class="weapon-button" type="button" data-action="weapon" title="${
        weapon ? escapeAttr(weapon.name) : "Choose a weapon"
      }">
        ${weaponButtonContent(weapon)}
        <span class="chev" aria-hidden="true">⌄</span>
      </button>

      <div class="member-fields">
        <label class="field">
          <span>Class</span>
          <select data-field="class">${classOptions}</select>
        </label>
        <label class="field">
          <span>Task</span>
          <input data-field="task" type="text" maxlength="80" value="${escapeAttr(
            member.task
          )}" placeholder="e.g. Bomb" list="taskOptions" autocomplete="off">
        </label>
      </div>

      <label class="field kite-field">
        <span>Kite instruction</span>
        <div class="kite-row">
          <input data-field="kiteNote" type="text" maxlength="240" value="${escapeAttr(
            currentNote
          )}" placeholder="Draw a path or write an instruction" autocomplete="off">
          <button class="btn btn-small" type="button" data-action="draw">${
            currentPath.length >= 2 ? "Edit path" : "Draw path"
          }</button>
        </div>
      </label>

      <div class="member-meta">
        <span class="meta-chip path-chip">${
          currentPath.length >= 2 ? `${currentPath.length} waypoints` : "No kite path"
        }</span>
        ${
          regrid
            ? `<span class="meta-chip regrid-chip">Regrid: ${escapeHtml(
                regrid.shortName
              )}</span>`
            : ""
        }
      </div>
    </article>`;
  }

  function updateRosterSummary() {
    const zone = currentZone();
    const onMap = state.members.filter((member) => {
      const placement = isZoneView() ? member.zones[mapView.zoneId] : member;
      return placement && Number.isFinite(placement.x) && Number.isFinite(placement.y);
    }).length;
    const scope = zone ? `in ${zone.name}` : "on world map";
    dom.rosterSummary.textContent = `${state.members.length} member${
      state.members.length === 1 ? "" : "s"
    } · ${onMap} ${scope}`;
  }

  // ---------------------------------------------------------------------------
  // Map tokens and selection
  // ---------------------------------------------------------------------------

  function renderMapTokens() {
    dom.mapTokens.innerHTML = state.members
      .map((member) => {
        const weapon = getWeapon(member.weaponId);
        const selected = selectedMemberId === member.id;
        const placement = getPlacement(member);
        return `<div class="map-token${selected ? " is-selected" : ""}" data-member-id="${escapeAttr(
          member.id
        )}" style="left:${placement.x}%;top:${placement.y}%;--member-color:${escapeAttr(
          member.color
        )}" title="${escapeAttr(member.name)}">
          <div class="token-icon">${
            weapon
              ? `<img src="${escapeAttr(weapon.icon)}" alt="" draggable="false">`
              : `<span class="token-initials">${escapeHtml(initialsOf(member.name))}</span>`
          }</div>
          <span class="token-label">${escapeHtml(member.name)}</span>
        </div>`;
      })
      .join("");
  }

  function updateSelectionUI() {
    const selected = selectedMemberId ? getMember(selectedMemberId) : null;

    dom.rosterList.querySelectorAll(".member-card").forEach((card) => {
      card.classList.toggle("is-selected", card.dataset.memberId === selectedMemberId);
    });
    dom.mapTokens.querySelectorAll(".map-token").forEach((token) => {
      token.classList.toggle("is-selected", token.dataset.memberId === selectedMemberId);
    });
    dom.drawSelectedBtn.disabled = !selected;

    if (!selected) {
      dom.mapSelection.textContent = "Click a token or roster card to select a member.";
      return;
    }

    const weapon = getWeapon(selected.weaponId);
    const task = selected.task ? ` · ${escapeHtml(selected.task)}` : "";
    const waypoints = getCurrentPath(selected);
    const waypointChip =
      waypoints.length >= 2
        ? `<span class="selection-muted">${waypoints.length} waypoints</span>`
        : "";
    dom.mapSelection.innerHTML = `<span class="selection-inner">
      <span class="selection-dot" style="background:${escapeAttr(selected.color)}"></span>
      <strong>${escapeHtml(selected.name)}</strong>
      <span class="selection-muted">${escapeHtml(selected.class)}${task}</span>
      ${
        weapon
          ? `<img src="${escapeAttr(weapon.icon)}" alt=""><span>${escapeHtml(
              weapon.shortName
            )}</span>`
          : '<span class="selection-muted">No weapon</span>'
      }
      ${waypointChip}
    </span>`;
  }

  function selectMember(memberId) {
    selectedMemberId = memberId;
    updateSelectionUI();
  }

  function updateTokenName(member) {
    const token = dom.mapTokens.querySelector(
      `.map-token[data-member-id="${CSS.escape(member.id)}"] .token-label`
    );
    if (token) token.textContent = member.name;
  }

  // ---------------------------------------------------------------------------
  // Zone map view
  // ---------------------------------------------------------------------------

  function renderMapView() {
    const zone = currentZone();
    const onZone = Boolean(zone);

    dom.mapStage.classList.toggle("is-zone", onZone);
    dom.mapStage.classList.toggle("is-world", !onZone);
    dom.mapImage.src = onZone ? zone.image : "assets/map.webp";
    dom.mapImage.alt = onZone ? `${zone.name} zone map` : "Albion world map";

    dom.mapRegionLabels.forEach((label) => {
      label.hidden = onZone;
    });
    dom.zoneStageLabel.hidden = !onZone;

    if (zone) {
      dom.zoneStageName.textContent = zone.name;
      dom.zoneStageMeta.textContent = zoneMeta(zone);
      dom.zoneStageBand.dataset.band = zone.band;
      dom.zonePickerName.textContent = zone.name;
      dom.zonePickerMeta.textContent = zoneMeta(zone);
      dom.zonePickerDot.dataset.band = zone.band;
      dom.mapSubtitle.textContent = `${zone.name} · ${zoneMeta(
        zone
      )} · drag tokens and draw kite routes on this zone.`;
    } else {
      dom.zonePickerName.textContent = "Choose a fight zone";
      dom.zonePickerMeta.textContent = `${ZONES.length} zone maps available`;
      dom.zonePickerDot.dataset.band = "";
      dom.mapSubtitle.textContent =
        "World overview · drag a token to place it, or open a fight zone for close tactics.";
    }

    dom.worldViewBtn.classList.toggle("is-active", !onZone);
    dom.worldViewBtn.setAttribute("aria-pressed", String(!onZone));
    dom.zoneViewBtn.classList.toggle("is-active", onZone);
    dom.zoneViewBtn.setAttribute("aria-pressed", String(onZone));
    dom.zonePickerBtn.disabled = false;
    dom.zoneCount.textContent = `${ZONES.length} zone maps`;
  }

  function setMapView(kind, zoneId) {
    if (drawState.active) cancelDrawing(false);
    if (kind === "world") {
      mapView = { kind: "world", zoneId: mapView.zoneId || DEFAULT_ZONE_ID };
    } else {
      const nextId = getZone(zoneId) ? zoneId : DEFAULT_ZONE_ID;
      if (!nextId) return;
      mapView = { kind: "zone", zoneId: nextId };
    }

    state.ui.mapView = { ...mapView };
    syncZonePlacements();
    saveState();
    renderMapView();
    renderRoster();
    renderMapTokens();
    updateSelectionUI();
    setMapZoom(1);
    dom.mapViewport.scrollTo({ top: 0, left: 0 });
    requestAnimationFrame(drawPaths);
  }

  function zoneMatchesFilter(zone) {
    const filter = zonePickerFilter;
    if (filter === "outlands" || filter === "royal") return zone.continent === filter;
    if (filter === "All") return true;
    return zone.band === filter;
  }

  function renderZonePicker() {
    const query = zonePickerSearch.trim().toLowerCase();
    const filtered = ZONES.filter((zone) => {
      if (!zoneMatchesFilter(zone)) return false;
      if (!query) return true;
      const haystack = `${zone.name} ${zone.id} t${zone.tier} ${zone.band} ${zone.quality || ""} ${
        zone.continent
      }`.toLowerCase();
      return haystack.includes(query);
    });

    const groups = [
      {
        key: "outlands",
        title: "The Outlands",
        items: filtered.filter((zone) => zone.continent === "outlands"),
      },
      {
        key: "royal",
        title: "Royal Continent",
        items: filtered.filter((zone) => zone.continent === "royal"),
      },
    ].filter((group) => group.items.length);

    if (!groups.length) {
      dom.zoneList.innerHTML = `<p class="zone-empty">No zones match that search.</p>`;
      return;
    }

    dom.zoneList.innerHTML = groups
      .map(
        (group) => `<section class="zone-group">
          <div class="zone-group-heading">
            <h3>${group.title}</h3>
            <span>${group.items.length}</span>
          </div>
          <div class="zone-rows">
            ${group.items
              .map((zone) => {
                const selected = isZoneView() && mapView.zoneId === zone.id;
                return `<button class="zone-row${selected ? " is-selected" : ""}" type="button" data-zone-id="${escapeAttr(
                  zone.id
                )}" aria-pressed="${selected}">
                  <span class="zone-band-dot" data-band="${escapeAttr(zone.band)}"></span>
                  <span class="zone-row-text">
                    <strong>${escapeHtml(zone.name)}</strong>
                    <small>${escapeHtml(zone.id)} · ${escapeHtml(zoneBandLabel(zone))}${
                      zone.quality ? ` · ${escapeHtml(zone.quality)}` : ""
                    }</small>
                  </span>
                  <span class="zone-row-side">
                    <span class="zone-tier">T${zone.tier}</span>
                    <span class="zone-continent">${
                      zone.continent === "outlands" ? "Outlands" : "Royal"
                    }</span>
                  </span>
                </button>`;
              })
              .join("")}
          </div>
        </section>`
      )
      .join("");
  }

  function openZonePicker() {
    zonePickerSearch = "";
    zonePickerFilter = "All";
    dom.zoneSearch.value = "";
    setActiveChip(dom.zoneFilters, "All");
    renderZonePicker();
    showModal(dom.zoneModal);
    setTimeout(() => dom.zoneSearch.focus(), 40);
  }

  // ---------------------------------------------------------------------------
  // Drawing
  // ---------------------------------------------------------------------------

  function getMapPoint(event) {
    const rect = dom.mapStage.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };
    return {
      x: round2(clamp(((event.clientX - rect.left) / rect.width) * 100, 0, 100)),
      y: round2(clamp(((event.clientY - rect.top) / rect.height) * 100, 0, 100)),
    };
  }

  function compassLabel(x, y) {
    const ns = y < 38 ? "north" : y > 62 ? "south" : "";
    const ew = x < 38 ? "west" : x > 62 ? "east" : "";
    if (ns && ew) return `${ns}-${ew}`;
    return ns || ew || "centre";
  }

  function generateKiteNote(points) {
    if (!Array.isArray(points) || points.length < 2) return "";
    const start = compassLabel(points[0].x, points[0].y);
    const end = compassLabel(points[points.length - 1].x, points[points.length - 1].y);
    const via =
      points.length > 2
        ? ` via ${points.length - 2} waypoint${points.length - 2 === 1 ? "" : "s"}`
        : "";
    if (start === end) return sentenceCase(`kite around ${start}${via}.`);
    return sentenceCase(`kite from ${start} to ${end}${via}.`);
  }

  function startDrawing(memberId) {
    const member = getMember(memberId);
    if (!member) return;
    selectMember(member.id);
    drawState = {
      active: true,
      memberId,
      points: getCurrentPath(member).map((point) => ({ ...point })),
      cursor: null,
    };
    dom.mapStage.classList.add("is-drawing");
    dom.drawBanner.hidden = false;
    dom.drawSelectedBtn.disabled = true;
    updateDrawBanner();
    drawPaths();
    dom.mapViewport.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function updateDrawBanner() {
    const member = drawState.memberId ? getMember(drawState.memberId) : null;
    dom.drawBannerTitle.textContent = `Drawing kite path${
      member ? ` for ${member.name}` : ""
    }`;
    dom.drawBannerHint.textContent = `${drawState.points.length} waypoint${
      drawState.points.length === 1 ? "" : "s"
    } placed. Click the map to add more.`;
    dom.finishDrawBtn.disabled = drawState.points.length < 2;
  }

  function cancelDrawing(showMessage = false) {
    drawState = { active: false, memberId: null, points: [], cursor: null };
    dom.mapStage.classList.remove("is-drawing");
    dom.drawBanner.hidden = true;
    dom.finishDrawBtn.disabled = false;
    drawPaths();
    updateSelectionUI();
    if (showMessage) showToast("Kite path cancelled.");
  }

  function finishDrawing() {
    if (!drawState.active) return;
    const member = getMember(drawState.memberId);
    if (!member) {
      cancelDrawing(false);
      return;
    }
    if (drawState.points.length < 2) {
      showToast("Add at least two waypoints before finishing.", "warn");
      return;
    }
    saveCurrentPath(member, drawState.points);
    saveState();
    const memberName = member.name;
    cancelDrawing(false);
    renderRoster();
    renderMapTokens();
    selectMember(member.id);
    showToast(`Kite path saved for ${memberName}.`, "success");
  }

  function undoDrawPoint() {
    if (!drawState.active || !drawState.points.length) return;
    drawState.points.pop();
    updateDrawBanner();
    drawPaths();
  }

  function clearDrawPoints() {
    if (!drawState.active) return;
    drawState.points = [];
    updateDrawBanner();
    drawPaths();
  }

  function scheduleDrawPaths() {
    if (drawRaf !== null) return;
    drawRaf = requestAnimationFrame(() => {
      drawRaf = null;
      drawPaths();
    });
  }

  function drawKitePath(ctx, points, color, width, height, draft = false) {
    if (!Array.isArray(points) || points.length === 0) return;
    const px = points.map((point) => ({
      x: (point.x / 100) * width,
      y: (point.y / 100) * height,
    }));

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (px.length > 1) {
      // Dark underlay keeps the line readable on top of the map's light terrain.
      ctx.beginPath();
      ctx.moveTo(px[0].x, px[0].y);
      for (let index = 1; index < px.length; index += 1) {
        ctx.lineTo(px[index].x, px[index].y);
      }
      ctx.strokeStyle = "rgba(4, 9, 11, 0.64)";
      ctx.lineWidth = draft ? 8 : 7;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(px[0].x, px[0].y);
      for (let index = 1; index < px.length; index += 1) {
        ctx.lineTo(px[index].x, px[index].y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = draft ? 3.2 : 2.6;
      ctx.setLineDash(draft ? [9, 6] : [7, 5]);
      ctx.shadowColor = color;
      ctx.shadowBlur = draft ? 15 : 9;
      ctx.stroke();
      ctx.setLineDash([]);

      drawArrowHead(ctx, px[px.length - 2], px[px.length - 1], color, draft);
    }

    px.forEach((point) => {
      ctx.beginPath();
      ctx.arc(point.x, point.y, draft ? 4 : 3.4, 0, Math.PI * 2);
      ctx.fillStyle = "#0a1317";
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.shadowColor = color;
      ctx.shadowBlur = draft ? 10 : 5;
      ctx.stroke();
    });

    ctx.restore();
  }

  function drawArrowHead(ctx, from, to, color, draft) {
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const size = draft ? 11 : 9.5;
    ctx.save();
    ctx.translate(to.x, to.y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-size, size * 0.55);
    ctx.lineTo(-size, -size * 0.55);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = draft ? 14 : 8;
    ctx.fill();
    ctx.restore();
  }

  function drawPaths() {
    const rect = dom.mapStage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.max(1, Math.round(rect.width * dpr));
    const pixelHeight = Math.max(1, Math.round(rect.height * dpr));
    if (dom.mapCanvas.width !== pixelWidth || dom.mapCanvas.height !== pixelHeight) {
      dom.mapCanvas.width = pixelWidth;
      dom.mapCanvas.height = pixelHeight;
    }

    const ctx = dom.mapCanvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    state.members.forEach((member) => {
      const path = getCurrentPath(member);
      if (path.length >= 2) {
        drawKitePath(ctx, path, member.color, rect.width, rect.height, false);
      }
    });

    if (drawState.active) {
      const member = drawState.memberId ? getMember(drawState.memberId) : null;
      const color = member ? member.color : "#e2c07f";
      if (drawState.points.length) {
        drawKitePath(ctx, drawState.points, color, rect.width, rect.height, true);

        if (drawState.cursor && drawState.points.length) {
          const last = drawState.points[drawState.points.length - 1];
          const lastX = (last.x / 100) * rect.width;
          const lastY = (last.y / 100) * rect.height;
          const cursorX = (drawState.cursor.x / 100) * rect.width;
          const cursorY = (drawState.cursor.y / 100) * rect.height;
          ctx.save();
          ctx.beginPath();
          ctx.setLineDash([5, 5]);
          ctx.strokeStyle = "rgba(235, 248, 255, 0.55)";
          ctx.lineWidth = 1.4;
          ctx.moveTo(lastX, lastY);
          ctx.lineTo(cursorX, cursorY);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Regrid
  // ---------------------------------------------------------------------------

  function renderRegrid() {
    const hasMembers = state.members.length > 0;
    dom.regridEmpty.hidden = hasMembers;
    dom.regridPanel.hidden = !hasMembers;

    dom.regridBody.innerHTML = state.members
      .map((member) => {
        const current = getWeapon(member.weaponId);
        const planned = getWeapon(member.regridWeaponId);
        const ready = Boolean(planned && member.weaponId !== member.regridWeaponId);
        return `<tr data-member-id="${escapeAttr(member.id)}" style="--member-color:${escapeAttr(
          member.color
        )}" class="${planned ? "has-plan" : ""}">
          <td>
            <div class="regrid-member">
              <span class="regrid-member-dot"></span>
              <div class="regrid-member-copy">
                <strong>${escapeHtml(member.name)}</strong>
                <small>${escapeHtml(member.class)}${
          member.task ? ` · ${escapeHtml(member.task)}` : ""
        }</small>
              </div>
            </div>
          </td>
          <td>${weaponInline(current)}</td>
          <td>
            <button class="weapon-button compact" type="button" data-action="pick-regrid">
              ${
                planned
                  ? weaponButtonContent(planned)
                  : '<span class="weapon-button-empty">Choose new weapon</span>'
              }
              <span class="chev" aria-hidden="true">⌄</span>
            </button>
          </td>
          <td>${
            planned
              ? ready
                ? '<span class="badge badge-gold">Ready</span>'
                : '<span class="badge">No change</span>'
              : '<span class="badge">—</span>'
          }</td>
          <td>${
            ready
              ? '<button class="btn btn-small btn-primary" type="button" data-action="apply-regrid">Apply</button>'
              : ""
          }</td>
        </tr>`;
      })
      .join("");

    updateRegridButtons();
    renderRegridHistory();
  }

  function updateRegridButtons() {
    const readyCount = state.members.filter(
      (member) => member.regridWeaponId && member.regridWeaponId !== member.weaponId
    ).length;
    const plannedCount = state.members.filter((member) => member.regridWeaponId).length;
    dom.applyAllRegridBtn.disabled = readyCount === 0;
    dom.clearRegridBtn.disabled = plannedCount === 0;
  }

  function renderRegridHistory() {
    if (!state.regridHistory.length) {
      dom.regridHistory.innerHTML =
        '<div class="history-empty">No regrids applied yet. Planned swaps show up here after you apply them.</div>';
      dom.clearHistoryBtn.disabled = true;
      return;
    }

    dom.clearHistoryBtn.disabled = false;
    dom.regridHistory.innerHTML = state.regridHistory
      .slice()
      .reverse()
      .slice(0, 25)
      .map((entry) => {
        const from = getWeapon(entry.fromId);
        const to = getWeapon(entry.toId);
        return `<div class="history-item">
          <span class="history-time">${escapeHtml(formatRelativeTime(entry.at))}</span>
          <span class="history-member">${escapeHtml(entry.memberName)}</span>
          <span class="history-arrow">→</span>
          <span class="history-weapon">${
            from
              ? `<img src="${escapeAttr(from.icon)}" alt="" loading="lazy">${escapeHtml(
                  from.shortName
                )}`
              : "—"
          }</span>
          <span class="history-arrow">→</span>
          <span class="history-weapon">${
            to
              ? `<img src="${escapeAttr(to.icon)}" alt="" loading="lazy">${escapeHtml(
                  to.shortName
                )}`
              : "—"
          }</span>
        </div>`;
      })
      .join("");
  }

  function applyRegrid(memberId, options = {}) {
    const member = getMember(memberId);
    if (
      !member ||
      !member.regridWeaponId ||
      member.regridWeaponId === member.weaponId
    ) {
      return false;
    }
    const from = getWeapon(member.weaponId);
    const to = getWeapon(member.regridWeaponId);
    state.regridHistory.push({
      id: uid("h"),
      memberId: member.id,
      memberName: member.name,
      fromId: member.weaponId,
      toId: member.regridWeaponId,
      at: Date.now(),
    });
    state.regridHistory = state.regridHistory.slice(-100);
    member.weaponId = member.regridWeaponId;
    member.regridWeaponId = null;

    if (!options.silent) {
      saveState();
      renderRoster();
      renderMapTokens();
      renderRegrid();
      selectMember(member.id);
      showToast(
        `${member.name} regridded${from ? ` from ${from.shortName}` : ""}${
          to ? ` to ${to.shortName}` : ""
        }.`,
        "success"
      );
    }
    return true;
  }

  // ---------------------------------------------------------------------------
  // Sign-ups
  // ---------------------------------------------------------------------------

  function updateSignupWeaponButton() {
    const weapon = getWeapon(signupWeaponId);
    dom.signupWeaponBtn.innerHTML = `${weaponButtonContent(weapon)}<span class="chev" aria-hidden="true">⌄</span>`;
  }

  function resetSignupForm() {
    dom.signupForm.reset();
    signupWeaponId = null;
    dom.signupClass.value = "Ranged DPS";
    updateSignupWeaponButton();
  }

  function createMember(data, index = state.members.length) {
    const x = Number(data.x);
    const y = Number(data.y);
    return {
      id: uid("m"),
      name: String(data.name || "New member").slice(0, 40),
      weaponId: getWeapon(data.weaponId) ? data.weaponId : null,
      regridWeaponId: null,
      class: CLASSES.includes(data.class) ? data.class : "Ranged DPS",
      task: String(data.task || "").slice(0, 80),
      x: Number.isFinite(x) ? round2(clamp(x, 2, 98)) : round2(50 + (Math.random() * 10 - 5)),
      y: Number.isFinite(y) ? round2(clamp(y, 2, 98)) : round2(30 + (Math.random() * 8 - 4)),
      path: normalizePath(data.path),
      kiteNote: String(data.kiteNote || "").slice(0, 240),
      zones: normalizeZonePlacements(data.zones),
      color:
        typeof data.color === "string" && /^#[0-9a-f]{6}$/i.test(data.color)
          ? data.color
          : COLORS[index % COLORS.length],
      createdAt: Date.now(),
    };
  }

  function addSignupToRoster(signup, options = {}) {
    if (!signup) return null;
    if (signup.addedMemberId && getMember(signup.addedMemberId)) return null;
    const member = createMember({
      name: signup.name,
      weaponId: signup.weaponId,
      class: signup.class,
      task: signup.task,
    });
    state.members.push(member);
    signup.addedMemberId = member.id;

    if (!options.silent) {
      saveState();
      renderRoster();
      renderMapTokens();
      renderSignups();
      renderRegrid();
      selectMember(member.id);
      showToast(`${member.name} added to the roster.`, "success");
    }
    return member;
  }

  function renderSignups() {
    const total = state.signups.length;
    const waiting = state.signups.filter(
      (signup) => !signup.addedMemberId || !getMember(signup.addedMemberId)
    ).length;

    dom.signupCount.textContent = `${total} sign-up${total === 1 ? "" : "s"}`;
    dom.signupSummary.textContent = `${waiting} player${
      waiting === 1 ? "" : "s"
    } waiting`;
    dom.addAllSignupsBtn.disabled = waiting === 0;
    dom.clearSignupsBtn.disabled = total === 0;
    dom.signupEmpty.hidden = total > 0;
    dom.signupList.hidden = total === 0;

    dom.signupList.innerHTML = state.signups
      .map((signup) => {
        const weapon = getWeapon(signup.weaponId);
        const added = Boolean(signup.addedMemberId && getMember(signup.addedMemberId));
        return `<article class="signup-card" data-signup-id="${escapeAttr(signup.id)}">
          <div class="signup-top">
            <div class="signup-icon">${
              weapon
                ? `<img src="${escapeAttr(weapon.icon)}" alt="" loading="lazy">`
                : `<span class="token-initials">${escapeHtml(initialsOf(signup.name))}</span>`
            }</div>
            <div class="signup-main">
              <strong>${escapeHtml(signup.name)}</strong>
              <small>${escapeHtml(signup.class)}${
          signup.task ? ` · ${escapeHtml(signup.task)}` : ""
        }</small>
            </div>
            <span class="badge ${added ? "badge-green" : ""}">${
          added ? "On roster" : "Pending"
        }</span>
          </div>

          <div class="signup-meta">
            ${
              weapon
                ? `<span class="weapon-inline"><img src="${escapeAttr(
                    weapon.icon
                  )}" alt="" loading="lazy"><span>${escapeHtml(
                    weapon.shortName
                  )}</span></span>`
                : '<span class="muted">No weapon chosen</span>'
            }
            ${
              signup.availability
                ? `<span>◷ ${escapeHtml(signup.availability)}</span>`
                : ""
            }
          </div>

          ${
            signup.notes
              ? `<p class="signup-notes">${escapeHtml(signup.notes)}</p>`
              : ""
          }

          <div class="signup-actions">
            ${
              added
                ? '<button class="btn btn-small" type="button" disabled>Already on roster</button>'
                : '<button class="btn btn-small btn-primary" type="button" data-action="add-to-roster">Add to roster</button>'
            }
            <button class="btn btn-small btn-danger-ghost" type="button" data-action="delete-signup">Delete</button>
          </div>
        </article>`;
      })
      .join("");
  }

  // ---------------------------------------------------------------------------
  // Weapon library
  // ---------------------------------------------------------------------------

  function renderWeaponLibrary() {
    const filtered = filterWeapons(librarySearch, libraryFilter);
    dom.libraryGrid.innerHTML = renderWeaponGroups(filtered, null, { interactive: false });
    dom.weaponCount.textContent = `${filtered.length} of ${WEAPONS.length} weapon lines`;
  }

  // ---------------------------------------------------------------------------
  // Map zoom
  // ---------------------------------------------------------------------------

  function setMapZoom(nextZoom) {
    const viewport = dom.mapViewport;
    const oldWidth = dom.mapStage.offsetWidth || 1;
    const oldHeight = dom.mapStage.offsetHeight || 1;
    const centerX = (viewport.scrollLeft + viewport.clientWidth / 2) / oldWidth;
    const centerY = (viewport.scrollTop + viewport.clientHeight / 2) / oldHeight;

    mapZoom = clamp(nextZoom, 1, 2.6);
    dom.mapStage.style.width = `${Math.round(mapZoom * 100)}%`;
    dom.zoomLabel.textContent = `${Math.round(mapZoom * 100)}%`;

    requestAnimationFrame(() => {
      const newWidth = dom.mapStage.offsetWidth || 1;
      const newHeight = dom.mapStage.offsetHeight || 1;
      viewport.scrollLeft = Math.max(0, centerX * newWidth - viewport.clientWidth / 2);
      viewport.scrollTop = Math.max(0, centerY * newHeight - viewport.clientHeight / 2);
      scheduleDrawPaths();
    });
  }

  // ---------------------------------------------------------------------------
  // Render everything
  // ---------------------------------------------------------------------------

  function renderAll() {
    const addedZonePlacements = syncZonePlacements();
    if (addedZonePlacements) saveState();
    renderMapView();
    renderRoster();
    renderMapTokens();
    updateSelectionUI();
    renderRegrid();
    renderSignups();
    updateSignupWeaponButton();
    if (state.ui.activeTab === "weapons") renderWeaponLibrary();
    requestAnimationFrame(() => {
      requestAnimationFrame(drawPaths);
    });
  }

  // ---------------------------------------------------------------------------
  // Demo board
  // ---------------------------------------------------------------------------

  function loadDemoBoard() {
    if (
      (state.members.length || state.signups.length) &&
      !window.confirm("Replace the current board with a demo zerg?")
    ) {
      return;
    }

    const demoMembers = [
      {
        name: "Aurelia",
        weaponId: "T8_MAIN_HOLYSTAFF",
        class: "Healer",
        task: "Heal anchor",
        x: 50,
        y: 27,
      },
      {
        name: "Bran",
        weaponId: "T8_2H_HAMMER",
        class: "Tank",
        task: "Engage",
        x: 45,
        y: 33,
      },
      {
        name: "Cael",
        weaponId: "T8_2H_CLAYMORE",
        class: "Melee DPS",
        task: "Bomb",
        x: 41,
        y: 39,
        path: [
          { x: 44, y: 38 },
          { x: 50, y: 32 },
          { x: 57, y: 27 },
        ],
      },
      {
        name: "Dara",
        weaponId: "T8_2H_LONGBOW",
        class: "Ranged DPS",
        task: "Kite",
        x: 58,
        y: 31,
        path: [
          { x: 55, y: 29 },
          { x: 63, y: 35 },
          { x: 70, y: 44 },
        ],
      },
      {
        name: "Ewan",
        weaponId: "T8_2H_FIRESTAFF",
        class: "Ranged DPS",
        task: "Bomb",
        x: 60,
        y: 37,
      },
      {
        name: "Faye",
        weaponId: "T8_2H_NATURESTAFF",
        class: "Healer",
        task: "Peel",
        x: 38,
        y: 28,
        path: [
          { x: 35, y: 31 },
          { x: 42, y: 34 },
          { x: 48, y: 30 },
        ],
      },
      {
        name: "Galen",
        weaponId: "T8_2H_MACE",
        class: "Support",
        task: "Peel",
        x: 64,
        y: 29,
      },
      {
        name: "Hale",
        weaponId: "T8_2H_SPEAR",
        class: "Melee DPS",
        task: "Flank",
        x: 33,
        y: 35,
      },
    ];

    state = defaultState();
    const demoZoneId = state.ui.mapView.zoneId;
    mapView = { ...state.ui.mapView };
    state.members = demoMembers.map((data, index) =>
      createMember(
        {
          ...data,
          kiteNote: data.path ? generateKiteNote(data.path) : "",
          zones: demoZoneId
            ? {
                [demoZoneId]: {
                  x: data.x,
                  y: data.y,
                  path: data.path || [],
                  note: data.path ? generateKiteNote(data.path) : "",
                },
              }
            : {},
        },
        index
      )
    );
    state.signups = [
      normalizeSignup(
        {
          id: uid("s"),
          name: "Iris",
          weaponId: "T8_MAIN_FIRESTAFF",
          class: "Ranged DPS",
          task: "Bomb",
          availability: "Saturday 20:00 UTC",
          notes: "Can bring a battlemount if needed.",
        },
        0
      ),
      normalizeSignup(
        {
          id: uid("s"),
          name: "Jory",
          weaponId: "T8_2H_HOLYSTAFF",
          class: "Healer",
          task: "Heal",
          availability: "Saturday 20:00 UTC",
          notes: "",
        },
        1
      ),
      normalizeSignup(
        {
          id: uid("s"),
          name: "Kael",
          weaponId: "T8_2H_SPEAR",
          class: "Melee DPS",
          task: "Flank",
          availability: "Saturday 21:00 UTC",
          notes: "Late — can join for the second fight.",
        },
        2
      ),
    ].filter(Boolean);
    state.ui.activeTab = "planner";
    selectedMemberId = state.members[0]?.id || null;
    saveState();
    renderAll();
    setTab("planner");
    showToast("Demo zerg loaded. Drag a token and try drawing a kite path.", "success");
  }

  // ---------------------------------------------------------------------------
  // Import / export
  // ---------------------------------------------------------------------------

  function exportBoard() {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `albion-zerg-board-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("Board exported as JSON.", "success");
  }

  async function importBoard(file) {
    if (!file) return;
    let raw;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      showToast("That file is not valid JSON.", "warn");
      return;
    }

    if (
      !raw ||
      typeof raw !== "object" ||
      !Array.isArray(raw.members) ||
      !Array.isArray(raw.signups)
    ) {
      showToast("That does not look like an Albion Zerg Board export.", "warn");
      return;
    }

    if (
      (state.members.length || state.signups.length) &&
      !window.confirm("Replace the current board with the imported data?")
    ) {
      return;
    }

    state = normalizeState(raw);
    selectedMemberId = null;
    cancelDrawing(false);
    saveState();
    renderAll();
    setTab(state.ui.activeTab || "planner");
    showToast("Board imported.", "success");
  }

  // ---------------------------------------------------------------------------
  // Event wiring
  // ---------------------------------------------------------------------------

  function populateClassSelects() {
    const options = CLASSES.map(
      (className) => `<option value="${escapeAttr(className)}">${escapeHtml(className)}</option>`
    ).join("");
    dom.signupClass.innerHTML = options;
    dom.newMemberClass.innerHTML = options;
    dom.signupClass.value = "Ranged DPS";
    dom.newMemberClass.value = "Ranged DPS";
  }

  function wireTabs() {
    dom.tabs.forEach((button) => {
      button.addEventListener("click", () => setTab(button.dataset.tab));
    });
  }

  function wireModals() {
    document.addEventListener("click", (event) => {
      const closeButton = event.target.closest("[data-close]");
      if (closeButton) {
        hideModal($(closeButton.dataset.close));
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      if (!dom.weaponModal.hidden) {
        hideModal(dom.weaponModal);
      } else if (!dom.zoneModal.hidden) {
        hideModal(dom.zoneModal);
      } else if (!dom.memberModal.hidden) {
        hideModal(dom.memberModal);
      } else if (drawState.active) {
        cancelDrawing(true);
      }
    });
  }

  function wireMemberModal() {
    const open = () => {
      dom.memberForm.reset();
      dom.newMemberClass.value = "Ranged DPS";
      showModal(dom.memberModal);
      setTimeout(() => dom.newMemberName.focus(), 40);
    };

    dom.addMemberBtn.addEventListener("click", open);
    dom.emptyAddMemberBtn.addEventListener("click", open);

    dom.memberForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = dom.newMemberName.value.trim();
      if (!name) {
        dom.newMemberName.focus();
        showToast("Enter a name for the member.", "warn");
        return;
      }
      const member = createMember({
        name,
        class: dom.newMemberClass.value,
        task: dom.newMemberTask.value.trim(),
      });
      state.members.push(member);
      saveState();
      hideModal(dom.memberModal);
      renderAll();
      selectMember(member.id);
      showToast(`${member.name} added to the board.`, "success");
      setTimeout(() => {
        const input = dom.rosterList.querySelector(
          `.member-card[data-member-id="${CSS.escape(member.id)}"] .member-name`
        );
        if (input) input.focus();
      }, 50);
    });
  }

  function wireRoster() {
    dom.rosterList.addEventListener("click", (event) => {
      const actionEl = event.target.closest("[data-action]");
      if (!actionEl) return;
      const card = actionEl.closest("[data-member-id]");
      if (!card) return;
      const member = getMember(card.dataset.memberId);
      if (!member) return;

      const action = actionEl.dataset.action;
      if (action === "weapon") {
        openWeaponPicker({
          selectedId: member.weaponId,
          title: `Weapon for ${member.name}`,
          subtitle: "Select a Tier 8 weapon line for this member",
          onSelect: (weaponId) => {
            member.weaponId = weaponId;
            saveState();
            renderRoster();
            renderMapTokens();
            renderRegrid();
            selectMember(member.id);
            showToast(
              weaponId
                ? `${member.name} equipped ${getWeapon(weaponId).shortName}.`
                : `${member.name}'s weapon cleared.`,
              "success"
            );
          },
        });
        return;
      }

      if (action === "draw") {
        startDrawing(member.id);
        return;
      }

      if (action === "focus") {
        selectMember(member.id);
        dom.mapViewport.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }

      if (action === "remove") {
        if (!window.confirm(`Remove ${member.name} from the board?`)) return;
        state.members = state.members.filter((candidate) => candidate.id !== member.id);
        if (selectedMemberId === member.id) selectedMemberId = null;
        saveState();
        renderAll();
        showToast(`${member.name} removed.`);
      }
    });

    dom.rosterList.addEventListener("input", (event) => {
      const input = event.target.closest("[data-field]");
      if (!input) return;
      const card = input.closest("[data-member-id]");
      if (!card) return;
      const member = getMember(card.dataset.memberId);
      if (!member) return;

      if (input.dataset.field === "name") {
        member.name = input.value.slice(0, 40);
        updateTokenName(member);
        if (selectedMemberId === member.id) updateSelectionUI();
      } else if (input.dataset.field === "task") {
        member.task = input.value.slice(0, 80);
        if (selectedMemberId === member.id) updateSelectionUI();
      } else if (input.dataset.field === "kiteNote") {
        setCurrentNote(member, input.value.slice(0, 240));
      } else {
        return;
      }
      saveState();
    });

    dom.rosterList.addEventListener("change", (event) => {
      const select = event.target.closest('[data-field="class"]');
      if (!select) return;
      const card = select.closest("[data-member-id]");
      const member = card ? getMember(card.dataset.memberId) : null;
      if (!member) return;
      member.class = CLASSES.includes(select.value) ? select.value : "Other";
      saveState();
      if (selectedMemberId === member.id) updateSelectionUI();
    });
  }

  function wireMap() {
    dom.worldViewBtn.addEventListener("click", () => setMapView("world"));
    dom.zoneViewBtn.addEventListener("click", () => {
      if (isZoneView()) {
        openZonePicker();
      } else {
        setMapView("zone", mapView.zoneId || DEFAULT_ZONE_ID);
      }
    });
    dom.zonePickerBtn.addEventListener("click", () => {
      openZonePicker();
    });

    dom.mapTokens.addEventListener("pointerdown", (event) => {
      if (drawState.active) return;
      const token = event.target.closest(".map-token");
      if (!token) return;
      const member = getMember(token.dataset.memberId);
      if (!member) return;

      event.preventDefault();
      selectMember(member.id);
      dragState = { member, token, pointerId: event.pointerId };
      token.classList.add("is-dragging");
      document.addEventListener("pointermove", onMapPointerMove);
      document.addEventListener("pointerup", onMapPointerUp);
      document.addEventListener("pointercancel", onMapPointerUp);
    });

    dom.mapStage.addEventListener("click", (event) => {
      if (!drawState.active) {
        if (!event.target.closest(".map-token")) selectMember(null);
        return;
      }
      const point = getMapPoint(event);
      drawState.points.push(point);
      updateDrawBanner();
      drawPaths();
    });

    dom.mapStage.addEventListener("pointermove", (event) => {
      if (!drawState.active) return;
      drawState.cursor = getMapPoint(event);
      scheduleDrawPaths();
    });

    dom.mapStage.addEventListener("pointerleave", () => {
      if (!drawState.active) return;
      drawState.cursor = null;
      drawPaths();
    });

    dom.zoomInBtn.addEventListener("click", () => setMapZoom(mapZoom + 0.25));
    dom.zoomOutBtn.addEventListener("click", () => setMapZoom(mapZoom - 0.25));
    dom.resetViewBtn.addEventListener("click", () => {
      setMapZoom(1);
      dom.mapViewport.scrollTo({ top: 0, left: 0, behavior: "smooth" });
    });

    dom.drawSelectedBtn.addEventListener("click", () => {
      const member = selectedMemberId ? getMember(selectedMemberId) : null;
      if (!member) {
        showToast("Select a member first, then draw their kite path.", "warn");
        return;
      }
      startDrawing(member.id);
    });

    dom.mapViewport.addEventListener(
      "wheel",
      (event) => {
        if (!event.ctrlKey) return;
        event.preventDefault();
        setMapZoom(mapZoom + (event.deltaY < 0 ? 0.15 : -0.15));
      },
      { passive: false }
    );

    dom.undoPointBtn.addEventListener("click", undoDrawPoint);
    dom.clearPointsBtn.addEventListener("click", clearDrawPoints);
    dom.cancelDrawBtn.addEventListener("click", () => cancelDrawing(true));
    dom.finishDrawBtn.addEventListener("click", finishDrawing);

    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(() => drawPaths());
      observer.observe(dom.mapStage);
    }
    window.addEventListener("resize", () => drawPaths());
  }

  function onMapPointerMove(event) {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    event.preventDefault();
    const point = getMapPoint(event);
    const x = round2(clamp(point.x, 2, 98));
    const y = round2(clamp(point.y, 2, 98));
    setPlacementPosition(dragState.member, x, y);
    dragState.token.style.left = `${x}%`;
    dragState.token.style.top = `${y}%`;
    updateSelectionUI();
  }

  function onMapPointerUp(event) {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    dragState.token.classList.remove("is-dragging");
    document.removeEventListener("pointermove", onMapPointerMove);
    document.removeEventListener("pointerup", onMapPointerUp);
    document.removeEventListener("pointercancel", onMapPointerUp);
    dragState = null;
    saveState();
    updateRosterSummary();
  }

  function wireWeaponPicker() {
    dom.weaponFilters.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-filter]");
      if (!chip) return;
      weaponPickerState.filter = chip.dataset.filter;
      setActiveChip(dom.weaponFilters, weaponPickerState.filter);
      renderWeaponPicker();
    });

    dom.weaponSearch.addEventListener("input", () => {
      weaponPickerState.search = dom.weaponSearch.value;
      renderWeaponPicker();
    });

    dom.weaponPickerGrid.addEventListener("click", (event) => {
      const card = event.target.closest("[data-weapon-id]");
      if (!card) return;
      const weaponId = card.dataset.weaponId;
      const callback = weaponPickerState.onSelect;
      hideModal(dom.weaponModal);
      if (callback) callback(weaponId);
    });

    dom.weaponClearBtn.addEventListener("click", () => {
      const callback = weaponPickerState.onSelect;
      hideModal(dom.weaponModal);
      if (callback) callback(null);
    });
  }

  function wireZonePicker() {
    dom.zoneFilters.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-zone-filter]");
      if (!chip) return;
      zonePickerFilter = chip.dataset.zoneFilter;
      setActiveChip(dom.zoneFilters, zonePickerFilter);
      renderZonePicker();
    });

    dom.zoneSearch.addEventListener("input", () => {
      zonePickerSearch = dom.zoneSearch.value;
      renderZonePicker();
    });

    dom.zoneList.addEventListener("click", (event) => {
      const row = event.target.closest("[data-zone-id]");
      if (!row) return;
      hideModal(dom.zoneModal);
      setMapView("zone", row.dataset.zoneId);
      const zone = getZone(row.dataset.zoneId);
      if (zone) showToast(`${zone.name} (${zoneBandLabel(zone)}) loaded.`, "success");
    });
  }

  function wireWeaponLibrary() {
    dom.librarySearch.addEventListener("input", () => {
      librarySearch = dom.librarySearch.value;
      renderWeaponLibrary();
    });

    dom.libraryFilters.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-filter]");
      if (!chip) return;
      libraryFilter = chip.dataset.filter;
      setActiveChip(dom.libraryFilters, libraryFilter);
      renderWeaponLibrary();
    });
  }

  function wireRegrid() {
    dom.regridBody.addEventListener("click", (event) => {
      const actionEl = event.target.closest("[data-action]");
      if (!actionEl) return;
      const row = actionEl.closest("[data-member-id]");
      if (!row) return;
      const member = getMember(row.dataset.memberId);
      if (!member) return;

      if (actionEl.dataset.action === "pick-regrid") {
        openWeaponPicker({
          selectedId: member.regridWeaponId,
          title: `New weapon for ${member.name}`,
          subtitle: "Plan the next weapon. Apply the swap when you are ready.",
          onSelect: (weaponId) => {
            member.regridWeaponId = weaponId;
            saveState();
            renderRoster();
            renderRegrid();
            showToast(
              weaponId
                ? `Regrid planned: ${member.name} → ${getWeapon(weaponId).shortName}.`
                : `Regrid plan cleared for ${member.name}.`,
              "success"
            );
          },
        });
        return;
      }

      if (actionEl.dataset.action === "apply-regrid") {
        applyRegrid(member.id);
      }
    });

    dom.applyAllRegridBtn.addEventListener("click", () => {
      const ready = state.members.filter(
        (member) => member.regridWeaponId && member.regridWeaponId !== member.weaponId
      );
      if (!ready.length) {
        showToast("No regrids are ready to apply.", "warn");
        return;
      }
      if (!window.confirm(`Apply ${ready.length} regrid${ready.length === 1 ? "" : "s"}?`)) {
        return;
      }
      ready.forEach((member) => applyRegrid(member.id, { silent: true }));
      saveState();
      renderRoster();
      renderMapTokens();
      renderRegrid();
      showToast(`${ready.length} regrid${ready.length === 1 ? "" : "s"} applied.`, "success");
    });

    dom.clearRegridBtn.addEventListener("click", () => {
      const planned = state.members.filter((member) => member.regridWeaponId);
      if (!planned.length) {
        showToast("There are no regrid plans to clear.");
        return;
      }
      if (!window.confirm(`Clear ${planned.length} planned regrid${planned.length === 1 ? "" : "s"}?`)) {
        return;
      }
      state.members.forEach((member) => {
        member.regridWeaponId = null;
      });
      saveState();
      renderRoster();
      renderRegrid();
      showToast("Regrid plans cleared.");
    });

    dom.clearHistoryBtn.addEventListener("click", () => {
      if (!state.regridHistory.length) return;
      if (!window.confirm("Clear the applied regrid history?")) return;
      state.regridHistory = [];
      saveState();
      renderRegridHistory();
      updateRegridButtons();
    });
  }

  function wireSignups() {
    dom.signupWeaponBtn.addEventListener("click", () => {
      openWeaponPicker({
        selectedId: signupWeaponId,
        title: "Sign-up weapon",
        subtitle: "Weapon this player plans to bring",
        onSelect: (weaponId) => {
          signupWeaponId = weaponId;
          updateSignupWeaponButton();
        },
      });
    });

    dom.signupForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = dom.signupName.value.trim();
      if (!name) {
        dom.signupName.focus();
        showToast("Enter the player's in-game name.", "warn");
        return;
      }
      const signup = normalizeSignup(
        {
          id: uid("s"),
          name,
          weaponId: signupWeaponId,
          class: dom.signupClass.value,
          task: dom.signupTask.value.trim(),
          availability: dom.signupAvailability.value.trim(),
          notes: dom.signupNotes.value.trim(),
        },
        state.signups.length
      );
      if (!signup) return;
      state.signups.push(signup);
      saveState();
      resetSignupForm();
      renderSignups();
      showToast(`${signup.name} signed up.`, "success");
      setTimeout(() => dom.signupName.focus(), 30);
    });

    dom.signupList.addEventListener("click", (event) => {
      const actionEl = event.target.closest("[data-action]");
      if (!actionEl) return;
      const card = actionEl.closest("[data-signup-id]");
      if (!card) return;
      const signup = getSignup(card.dataset.signupId);
      if (!signup) return;

      if (actionEl.dataset.action === "add-to-roster") {
        addSignupToRoster(signup);
        return;
      }

      if (actionEl.dataset.action === "delete-signup") {
        if (!window.confirm(`Delete ${signup.name}'s sign-up?`)) return;
        state.signups = state.signups.filter((candidate) => candidate.id !== signup.id);
        saveState();
        renderSignups();
        showToast("Sign-up deleted.");
      }
    });

    dom.addAllSignupsBtn.addEventListener("click", () => {
      const pending = state.signups.filter(
        (signup) => !signup.addedMemberId || !getMember(signup.addedMemberId)
      );
      if (!pending.length) {
        showToast("Every sign-up is already on the roster.");
        return;
      }
      pending.forEach((signup) => addSignupToRoster(signup, { silent: true }));
      saveState();
      renderRoster();
      renderMapTokens();
      renderSignups();
      renderRegrid();
      showToast(`${pending.length} sign-up${pending.length === 1 ? "" : "s"} added to the roster.`, "success");
    });

    dom.clearSignupsBtn.addEventListener("click", () => {
      if (!state.signups.length) return;
      if (!window.confirm("Clear all sign-ups? Members already added to the roster will stay.")) {
        return;
      }
      state.signups = [];
      saveState();
      renderSignups();
      showToast("Sign-up sheet cleared.");
    });
  }

  function wireDataActions() {
    dom.exportBtn.addEventListener("click", exportBoard);
    dom.importBtn.addEventListener("click", () => dom.importFile.click());
    dom.importFile.addEventListener("change", async () => {
      const file = dom.importFile.files?.[0];
      await importBoard(file);
      dom.importFile.value = "";
    });
    dom.loadDemoBtn.addEventListener("click", loadDemoBoard);
  }

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------

  function init() {
    populateClassSelects();
    wireTabs();
    wireModals();
    wireMemberModal();
    wireRoster();
    wireMap();
    wireWeaponPicker();
    wireZonePicker();
    wireWeaponLibrary();
    wireRegrid();
    wireSignups();
    wireDataActions();

    // Keep any legacy/normalizable coordinates in a safe range on boot.
    state.members.forEach((member) => {
      member.x = round2(clamp(member.x, 2, 98));
      member.y = round2(clamp(member.y, 2, 98));
    });

    if (state.ui.activeTab === "planner") {
      selectedMemberId = state.members[0]?.id || null;
    }

    setMapZoom(1);
    renderAll();
    setTab(state.ui.activeTab || "planner", { persist: false });
    updateSelectionUI();

    // Give the hidden/visible layout a frame to settle before drawing paths.
    requestAnimationFrame(() => {
      requestAnimationFrame(drawPaths);
    });
  }

  init();
})();
