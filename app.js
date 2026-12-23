"use strict";

(() => {
  const STORAGE_KEY = "place-cards/v1";
  const NO_LOCATION_KEY = "place-cards/no-location";
  const RESORT_THRESHOLD_M = 25;
  // Place names appear on the map from this zoom level on (larger = closer).
  const LABEL_MIN_ZOOM = 14;
  // Side padding of .pin-label in style.css, in pixels.
  const LABEL_PADDING = 3;
  const RESULT_TEXT = { success: "Success", fail: "Failed" };
  const LEAFLET_JS = {
    src: "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js",
    integrity: "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=",
  };
  // Changing the tile host also requires updating img-src in index.html's CSP.
  const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  const TILE_ATTRIBUTION = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

  const { icon } = window;
  const $ = (id) => document.getElementById(id);

  /** Create an element. Children are always inserted as text or nodes, never as HTML. */
  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else if (key in node) node[key] = value;
      else node.setAttribute(key, value);
    }
    node.append(...children.filter((child) => child != null && child !== false));
    return node;
  }

  /** Button with an icon and a visible label. */
  function labelledButton(iconName, label, className, onclick) {
    return el("button", { type: "button", className: `button labelled ${className}`, onclick }, icon(iconName), label);
  }

  // ---------------------------------------------------------------- game data

  /** Validate places.js so that a typo shows up on screen instead of failing silently. */
  function loadPlaces() {
    const raw = window.GAME?.places;
    if (!Array.isArray(raw)) {
      return { places: [], problems: ["Could not read places.js. Check it for a missing comma or quote."] };
    }
    const problems = [];
    const seen = new Set();
    const places = [];
    raw.forEach((place, index) => {
      const label = `places.js, entry ${index + 1}${place?.name ? ` (${place.name})` : ""}`;
      if (!place?.id || !place.name) problems.push(`${label}: id or name is missing.`);
      else if (seen.has(place.id)) problems.push(`${label}: the id "${place.id}" is already used.`);
      else if (!place.anywhere && !(Math.abs(place.lat) <= 90 && Math.abs(place.lng) <= 180)) problems.push(`${label}: lat or lng is not valid.`);
      else if (!place.description) problems.push(`${label}: the description is missing.`);
      else {
        seen.add(place.id);
        places.push(place);
      }
    });
    return { places, problems };
  }

  const { places, problems } = loadPlaces();
  const placeById = new Map(places.map((place) => [place.id, place]));
  const mapPlaces = places.filter((place) => !place.anywhere);

  // ------------------------------------------------------- persisted progress

  // One running challenge per slot: "active" is tied to a place, "roaming" is not.
  const emptyState = () => ({ active: null, roaming: null, done: [] });
  const slotOf = (place) => (place.anywhere ? "roaming" : "active");
  const running = () => [state.active, state.roaming].filter(Boolean);
  const isRunning = (place) => state[slotOf(place)]?.id === place.id;

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!saved || !Array.isArray(saved.done)) return emptyState();
      // Entries whose place was removed from places.js are ignored.
      const inSlot = (slot) => {
        const place = placeById.get(saved[slot]?.id);
        return place && slotOf(place) === slot ? saved[slot] : null;
      };
      return {
        active: inSlot("active"),
        roaming: inSlot("roaming"),
        done: saved.done.filter((entry) => placeById.has(entry?.id)),
      };
    } catch {
      return emptyState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      showToast("This browser blocks storage. Progress will be lost when you close the page.");
    }
  }

  let state = loadState();

  // The position lives in memory only; it is never written to storage.
  let position = null;
  let geoStatus = "idle"; // idle | locating | ok | error | off
  let geoMessage = "";
  let watchId = null;

  let order = [];
  let sortedAt = null;

  // ---------------------------------------------------------------- distance

  const toRadians = (degrees) => (degrees * Math.PI) / 180;

  /** Great-circle distance in metres (haversine formula, spherical Earth). */
  function distanceBetween(a, b) {
    const dLat = toRadians(b.lat - a.lat);
    const dLng = toRadians(b.lng - a.lng);
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
    // Clamp guards against h exceeding 1 by rounding for antipodal points.
    return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function formatDistance(metres) {
    if (metres < 995) return `${Math.round(metres / 10) * 10} m`;
    const km = metres / 1000;
    return `${km < 100 ? km.toFixed(1) : Math.round(km).toLocaleString("en-US")} km`;
  }

  const distanceTo = (place) => (position && !place.anywhere ? distanceBetween(position, place) : null);

  const byName = (a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true });

  /**
   * Unsolved challenges: those without a place first, then the places, nearest
   * first (alphabetical while the position is unknown).
   */
  function computeOrder() {
    const done = new Set(state.done.map((entry) => entry.id));
    const open = places.filter((place) => !done.has(place.id) && !isRunning(place));
    const located = open.filter((place) => !place.anywhere);
    if (position) {
      const distance = new Map(located.map((place) => [place.id, distanceTo(place)]));
      located.sort((a, b) => distance.get(a.id) - distance.get(b.id));
    } else {
      located.sort(byName);
    }
    order = [...open.filter((place) => place.anywhere), ...located];
    sortedAt = position;
  }

  // ------------------------------------------------------------- geolocation

  function stopWatching() {
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }

  /** Remember the choice so that later visits do not ask for location again. */
  function rememberLocationChoice(playWithout) {
    try {
      if (playWithout) localStorage.setItem(NO_LOCATION_KEY, "1");
      else localStorage.removeItem(NO_LOCATION_KEY);
    } catch {
      // Storage is blocked: the choice simply lasts until the page closes.
    }
  }

  function prefersNoLocation() {
    try {
      return localStorage.getItem(NO_LOCATION_KEY) !== null;
    } catch {
      return false;
    }
  }

  function playWithoutLocation() {
    stopWatching();
    position = null;
    geoStatus = "off";
    rememberLocationChoice(true);
    renderGeo();
    drawPosition();
    renderList();
    renderMarkers();
  }

  function startLocating() {
    if (!window.isSecureContext || !navigator.geolocation) {
      setGeoError("Location needs an HTTPS address.");
      return;
    }
    stopWatching();
    geoStatus = position ? "ok" : "locating";
    renderGeo();
    watchId = navigator.geolocation.watchPosition(onPosition, onPositionError, {
      enableHighAccuracy: true,
      maximumAge: 5000,
      timeout: 20000,
    });
  }

  function onPosition({ coords }) {
    position = { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy };
    geoStatus = "ok";
    renderGeo();
    drawPosition();
    // Reorder only when the movement is larger than ordinary GPS jitter.
    const moved = sortedAt ? distanceBetween(sortedAt, position) : Infinity;
    if (moved > RESORT_THRESHOLD_M) renderList();
    else updateDistances();
  }

  function onPositionError(error) {
    if (error.code === error.PERMISSION_DENIED) {
      stopWatching();
      position = null;
      drawPosition();
      setGeoError("Location is off. Allow it in your browser settings.");
      renderList();
    } else if (!position) {
      setGeoError("No location signal right now.");
    }
  }

  function setGeoError(message) {
    geoStatus = "error";
    geoMessage = message;
    renderGeo();
  }

  function renderGeo() {
    $("geo-notice").hidden = geoStatus !== "error";
    $("geo-error").textContent = geoStatus === "error" ? geoMessage : "";
    $("geo-button").disabled = geoStatus === "locating";
  }

  $("geo-button").addEventListener("click", () => {
    if (geoStatus === "ok" && position) map?.setView([position.lat, position.lng], Math.max(map.getZoom(), 15));
    else {
      rememberLocationChoice(false);
      startLocating();
    }
  });

  $("no-location").addEventListener("click", playWithoutLocation);

  // --------------------------------------------------------------------- map

  let map = null;
  let positionLayer = null;
  const markers = new Map();

  function loadMap() {
    const script = el("script", { src: LEAFLET_JS.src, integrity: LEAFLET_JS.integrity, crossOrigin: "anonymous" });
    script.addEventListener("load", initMap);
    script.addEventListener("error", () => {
      $("map").replaceChildren(el("p", { className: "map-error" }, "The map could not load. You can still play from the list."));
    });
    document.head.append(script);
  }

  function initMap() {
    const L = window.L;
    map = L.map("map", { zoomControl: false });
    map.attributionControl.setPrefix(false);
    L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 19, opacity: 0.8 }).addTo(map);
    positionLayer = L.layerGroup().addTo(map);
    for (const place of mapPlaces) {
      const marker = L.marker([place.lat, place.lng], {
        icon: pinIcon(place),
        title: place.name,
        alt: place.name,
      }).addTo(map);
      marker.on("click", () => onMarkerClick(place));
      markers.set(place.id, marker);
    }
    fitAll();
    renderMarkers();
    drawPosition();
    map.on("zoomend", layoutLabels);
    new ResizeObserver(() => {
      map.invalidateSize();
      layoutLabels();
    }).observe($("map"));
  }

  function fitAll() {
    if (mapPlaces.length) map.fitBounds(mapPlaces.map((p) => [p.lat, p.lng]), { padding: [36, 36], maxZoom: 15 });
    else map.setView([23.7, 121], 7);
  }

  function markerStatus(place) {
    const entry = state.done.find((item) => item.id === place.id);
    if (entry) return entry.result;
    return isRunning(place) ? "active" : "open";
  }

  function pinIcon(place) {
    const status = markerStatus(place);
    const done = status === "success" || status === "fail";
    const size = done ? 28 : status === "open" ? 36 : 48;
    return window.L.divIcon({
      className: `pin pin-${status}`,
      html: el(
        "div",
        { className: "pin-content" },
        icon({ success: "check", fail: "x" }[status] ?? "map-pin"),
        el("span", { className: "pin-label", hidden: true }, place.name),
      ),
      iconSize: [size, size],
      // The tip of the pin sits at y = 22 of its 24-unit drawing.
      iconAnchor: [size / 2, done ? size / 2 : (size * 22) / 24],
    });
  }

  function renderMarkers() {
    if (!map) return;
    for (const place of mapPlaces) {
      const isActive = markerStatus(place) === "active";
      markers.get(place.id).setIcon(pinIcon(place)).setZIndexOffset(isActive ? 1000 : 0);
    }
    layoutLabels();
  }

  /**
   * Place each name next to its pin where it covers no pin and no other name.
   * A name with no free spot stays hidden until the player zooms in further.
   *
   * Greedy first fit: O(n^2) time and O(n) space for n places. An optimal
   * placement is NP-hard, and n is small. Relative positions only change with
   * the zoom level, so names do not jump while the map is being panned.
   */
  function layoutLabels() {
    // While the List page is hidden nothing can be measured; showing it triggers a resize.
    if (!map || !$("map").offsetWidth) return;
    const visible = map.getZoom() >= LABEL_MIN_ZOOM;
    const items = mapPlaces.map((place) => {
      const marker = markers.get(place.id);
      const { iconSize, iconAnchor } = marker.options.icon.options;
      const point = map.latLngToLayerPoint(marker.getLatLng());
      const element = marker.getElement();
      const label = element.querySelector(".pin-label");
      label.hidden = !visible;
      label.style.width = "";
      const size = iconSize[0];
      const left = point.x - iconAnchor[0];
      const top = point.y - iconAnchor[1];
      // The drawn pin is narrower than its square icon.
      const inset = size / 6;
      return {
        label,
        // Labels are positioned from inside the pin's border.
        left: left + element.clientLeft,
        top: top + element.clientTop,
        priority: { active: 0, open: 1 }[markerStatus(place)] ?? 2,
        pin: { x1: left + inset, y1: top, x2: left + size - inset, y2: top + size },
      };
    });
    if (!visible) return;

    // A wrapped name is narrower than its box; measure the text itself so that
    // the name sits right beside its pin. Read everything first, then write.
    const range = document.createRange();
    for (const item of items) {
      range.selectNodeContents(item.label);
      item.width = Math.ceil(range.getBoundingClientRect().width) + 2 * LABEL_PADDING + 1;
      item.height = item.label.offsetHeight;
    }
    for (const item of items) item.label.style.width = `${item.width}px`;
    const taken = items.map((item) => item.pin);
    const isFree = (box) =>
      taken.every((other) => box.x2 <= other.x1 || box.x1 >= other.x2 || box.y2 <= other.y1 || box.y1 >= other.y2);

    for (const { label, left, top, width, height, pin } of items.sort((a, b) => a.priority - b.priority)) {
      const gap = 1;
      const middleX = (pin.x1 + pin.x2 - width) / 2;
      const middleY = (pin.y1 + pin.y2 - height) / 2;
      const right = pin.x2 + gap;
      const before = pin.x1 - gap - width;
      const above = pin.y1 - gap - height;
      const below = pin.y2 + gap;
      const spot = [
        [right, middleY],
        [before, middleY],
        [middleX, below],
        [middleX, above],
        [right, pin.y1 - height / 2],
        [right, pin.y2 - height / 2],
        [before, pin.y1 - height / 2],
        [before, pin.y2 - height / 2],
      ]
        .map(([x, y]) => ({ x1: x, y1: y, x2: x + width, y2: y + height }))
        .find(isFree);
      label.hidden = !spot;
      if (!spot) continue;
      taken.push(spot);
      label.style.left = `${spot.x1 - left}px`;
      label.style.top = `${spot.y1 - top}px`;
    }
  }

  function drawPosition() {
    if (!map) return;
    positionLayer.clearLayers();
    if (!position) return;
    const at = [position.lat, position.lng];
    const style = { color: "#15171c", weight: 1, fillOpacity: 0.08, interactive: false };
    window.L.circle(at, { ...style, radius: position.accuracy }).addTo(positionLayer);
    window.L.circleMarker(at, {
      ...style,
      radius: 8,
      color: "#fff",
      weight: 3,
      fillColor: "#15171c",
      fillOpacity: 1,
    }).addTo(positionLayer);
  }

  function onMarkerClick(place) {
    const entry = state.done.find((item) => item.id === place.id);
    if (entry) openRecord(entry);
    else if (isRunning(place)) showRunning(place.id);
    else openPreview(place);
  }

  // ------------------------------------------------------------- places page

  /** Links to the given running challenges. */
  function banners(entries) {
    return entries.map(({ id }) =>
      el(
        "a",
        { className: "banner", href: "#card", onclick: () => showRunning(id) },
        el("span", {}, placeById.get(id).name),
        icon("playing-card"),
      ),
    );
  }

  function renderList() {
    computeOrder();
    $("active-banner").replaceChildren(...banners(running()));

    const focusedId = document.activeElement?.closest?.(".row")?.dataset.id;
    $("list").replaceChildren(...order.map(renderRow));
    if (focusedId) document.querySelector(`.row[data-id="${CSS.escape(focusedId)}"] .row-main`)?.focus();
    $("list-empty").hidden = order.length > 0 || running().length > 0 || places.length === 0;
    updateDistances();
  }

  function renderRow(place) {
    const row = el(
      "li",
      { className: "row" },
      el(
        "button",
        { className: "row-main", type: "button", onclick: () => openPreview(place) },
        el("strong", {}, place.name),
        el("span", { className: "row-distance" }),
      ),
    );
    row.dataset.id = place.id;
    return row;
  }

  function updateDistances() {
    for (const row of $("list").children) {
      const place = placeById.get(row.dataset.id);
      const metres = distanceTo(place);
      row.querySelector(".row-distance").textContent =
        metres !== null ? formatDistance(metres) : place.anywhere ? "Anywhere" : "";
    }
  }

  // ------------------------------------------------ preview (inside the List)

  const PREVIEW_PREFIX = "places/";
  let cameFromList = false;

  function openPreview(place) {
    cameFromList = true;
    location.hash = PREVIEW_PREFIX + encodeURIComponent(place.id);
  }

  /** The unsolved place named in the address, or null. */
  function previewPlace() {
    const hash = location.hash.slice(1);
    if (!hash.startsWith(PREVIEW_PREFIX)) return null;
    let id;
    try {
      id = decodeURIComponent(hash.slice(PREVIEW_PREFIX.length));
    } catch {
      return null;
    }
    const place = placeById.get(id);
    return place && markerStatus(place) === "open" ? place : null;
  }

  /** What the player should know before committing to a place. */
  function requirements(place) {
    const note = (iconName, text) => el("p", { className: "requirement" }, icon(iconName), el("span", {}, text));
    return [
      place.ticket && note("ticket", "This challenge requires a ticket to the museum."),
      place.purchase && note("shopping-bag", "This challenge requires purchasing items."),
    ].filter(Boolean);
  }

  function renderPreview(place) {
    const start = labelledButton("play", "Start", "primary", () => startPlace(place));
    // Only one challenge per slot; the banner leads to the one in the way.
    const blocking = state[slotOf(place)];
    start.disabled = blocking !== null;
    $("preview-banner").replaceChildren(...banners(blocking ? [blocking] : []));
    $("preview-view").replaceChildren(
      // The description stays out of the page until the challenge starts.
      el(
        "article",
        { className: "card card-front" },
        el("h2", {}, place.name),
        el("div", { className: "card-hidden", role: "img", "aria-label": "Hidden until you start" }, "?"),
        ...requirements(place),
      ),
      el("div", { className: "actions split" }, labelledButton("arrow-left", "Back", "", closePreview), start),
    );
  }

  function closePreview() {
    // Going back in history keeps the phone's own Back button in step.
    if (cameFromList) history.back();
    else location.replace("#places");
  }

  function startPlace(place) {
    const slot = slotOf(place);
    if (state[slot]) return;
    state[slot] = { id: place.id, startedAt: Date.now() };
    shownId = place.id;
    saveState();
    renderAll();
    // Replace the preview, so that Back from the challenge returns to the list.
    location.replace("#card");
    showPage();
    dealCard();
  }

  // --------------------------------------------------------------- card page

  /** Split text into strings and links; a link is written as [text](https://...). */
  function withLinks(text) {
    const parts = [];
    let end = 0;
    for (const match of text.matchAll(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g)) {
      const [source, label, href] = match;
      parts.push(text.slice(end, match.index), el("a", { href, target: "_blank", rel: "noopener noreferrer" }, label));
      end = match.index + source.length;
    }
    parts.push(text.slice(end));
    return parts;
  }

  function cardFront(place) {
    return el(
      "article",
      { className: "card card-front" },
      el("h2", {}, place.name),
      el("p", { className: "card-body" }, ...withLinks(place.description)),
    );
  }

  // Which running challenge the Challenge page shows when there are two.
  let shownId = null;

  function showRunning(id) {
    shownId = id;
    renderCard();
    location.hash = "card";
  }

  function renderCard() {
    const entries = running();
    const shown = entries.find((entry) => entry.id === shownId) ?? entries[0];
    if (!shown) {
      $("card-view").replaceChildren(
        el("div", { className: "card card-empty" }, el("h2", {}, "No challenge yet")),
      );
      return;
    }
    const switcher = el(
      "div",
      { className: "switcher", role: "group", "aria-label": "Running challenges" },
      ...entries.map(({ id }) =>
        el(
          "button",
          { type: "button", "aria-pressed": String(id === shown.id), onclick: () => showRunning(id) },
          placeById.get(id).name,
        ),
      ),
    );
    $("card-view").replaceChildren(
      ...(entries.length > 1 ? [switcher] : []),
      cardFront(placeById.get(shown.id)),
      el(
        "div",
        { className: "actions split" },
        labelledButton("x", RESULT_TEXT.fail, "fail", () => finish(shown.id, "fail")),
        labelledButton("check", RESULT_TEXT.success, "success", () => finish(shown.id, "success")),
      ),
    );
  }

  /** Turn the new card into view. */
  function dealCard() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const keyframes = [-90, 0].map((deg) => ({ transform: `perspective(1200px) rotateY(${deg}deg)` }));
    document.querySelector("#card-view .card").animate(keyframes, { duration: 320, easing: "ease-out" });
  }

  function finish(id, result) {
    const slot = slotOf(placeById.get(id));
    const entry = state[slot];
    if (entry?.id !== id) return;
    state.done.push({ ...entry, result, endedAt: Date.now() });
    state[slot] = null;
    saveState();
    renderAll();
    location.hash = "places";
  }

  // ------------------------------------------------------------ records page

  const timeFormat = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  function renderRecords() {
    const count = (result) => state.done.filter((entry) => entry.result === result).length;
    $("count-success").textContent = count("success");
    $("count-fail").textContent = count("fail");
    $("count-left").textContent = places.length - state.done.length;
    $("records").replaceChildren(
      ...[...state.done].reverse().map((entry) => {
        const place = placeById.get(entry.id);
        return el(
          "li",
          {},
          el(
            "button",
            { className: `record record-${entry.result}`, type: "button", onclick: () => openRecord(entry) },
            el("span", { className: "record-result" }, RESULT_TEXT[entry.result]),
            el("strong", {}, place.name),
            el("small", {}, timeFormat.format(entry.endedAt)),
          ),
        );
      }),
    );
    $("records-empty").hidden = state.done.length > 0;
    $("reset").hidden = state.done.length === 0 && running().length === 0;
  }

  function openRecord(entry) {
    const minutes = Math.max(1, Math.round((entry.endedAt - entry.startedAt) / 60000));
    $("record-content").replaceChildren(
      cardFront(placeById.get(entry.id)),
      el(
        "p",
        { className: `record-note record-note-${entry.result}` },
        `${RESULT_TEXT[entry.result]}, ${timeFormat.format(entry.endedAt)}, ${minutes} min`,
      ),
    );
    $("record-dialog").showModal();
  }

  $("reset").addEventListener("click", async () => {
    const ok = await confirmDialog("Restart the game?", "All progress on this device will be deleted. This cannot be undone.");
    if (!ok) return;
    state = emptyState();
    saveState();
    renderAll();
    location.hash = "places";
  });

  // ------------------------------------------------------- dialogs and toast

  function confirmDialog(title, body) {
    const dialog = $("confirm-dialog");
    $("confirm-title").textContent = title;
    $("confirm-body").textContent = body;
    dialog.returnValue = "";
    dialog.showModal();
    return new Promise((resolve) => {
      dialog.addEventListener("close", () => resolve(dialog.returnValue === "ok"), { once: true });
    });
  }

  let toastTimer = 0;

  function showToast(message) {
    clearTimeout(toastTimer);
    $("toast").textContent = message;
    $("toast").hidden = false;
    toastTimer = setTimeout(() => ($("toast").hidden = true), 8000);
  }

  // -------------------------------------------------------------- navigation

  const PAGES = ["places", "preview", "card", "records"];
  let listScroll = 0;

  function showPage() {
    const hash = location.hash.slice(1);
    const preview = previewPlace();
    const current = preview ? "preview" : ["card", "records"].includes(hash) ? hash : "places";
    const panel = document.querySelector(".panel");
    // Hidden elements lose their scroll offset, so keep the list's position here.
    if (!$("page-places").hidden) listScroll = panel.scrollTop;
    if (preview) renderPreview(preview);
    else cameFromList = false;
    for (const page of PAGES) $(`page-${page}`).hidden = page !== current;
    if (current === "places") panel.scrollTop = listScroll;

    const tab = preview ? "places" : current;
    for (const link of document.querySelectorAll("nav a")) {
      if (link.hash === `#${tab}`) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
  }

  function renderAll() {
    renderList();
    renderMarkers();
    renderCard();
    renderRecords();
    $("nav-dot").hidden = running().length === 0;
  }

  window.addEventListener("hashchange", showPage);
  // Keep several open tabs consistent: another tab may have changed the progress.
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    state = loadState();
    renderAll();
    showPage();
  });

  $("problems").replaceChildren(...problems.map((problem) => el("p", {}, problem)));
  renderGeo();
  renderAll();
  showPage();
  loadMap();

  if (prefersNoLocation()) geoStatus = "off";
  else startLocating();
})();
