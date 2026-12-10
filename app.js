// ── Password ──────────────────────────────────────────────
const LOCATIONS_PASSWORD = "scoobydooby";

function checkPassword(e) {
  e.preventDefault();
  const input = document.getElementById("pw-input").value.trim();
  const errEl = document.getElementById("pw-error");
  if (input === LOCATIONS_PASSWORD) {
    document.getElementById("lock-screen").style.display = "none";
    document.getElementById("locations-content").style.display = "block";
    document.getElementById("pw-input").value = "";
    errEl.style.display = "none";
    renderUnmappedList();
    // The map container is hidden (display:none) until now, and Leaflet
    // can't measure a hidden container — init/resize only once it's shown.
    requestAnimationFrame(() => {
      initSecretMap();
      if (secretMap) secretMap.invalidateSize();
    });
  } else {
    errEl.style.display = "block";
    document.getElementById("pw-input").select();
  }
}

function lockLocations() {
  document.getElementById("lock-screen").style.display = "flex";
  document.getElementById("locations-content").style.display = "none";
}

// ── Secret spots map ──────────────────────────────────────
let secretMap = null;

function buildPopupContent(spot) {
  const wrap = document.createElement("div");
  if (spot.name) {
    const h = document.createElement("h4");
    h.textContent = spot.name;
    wrap.appendChild(h);
  }
  if (spot.note) {
    const p = document.createElement("p");
    p.textContent = spot.note;
    wrap.appendChild(p);
  }
  if (spot.url) {
    const a = document.createElement("a");
    a.href = spot.url;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = "Open in Google Maps";
    wrap.appendChild(a);
  }
  return wrap;
}

function initSecretMap() {
  if (secretMap || typeof L === "undefined") return;

  secretMap = L.map("secret-map", { scrollWheelZoom: false });

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
  }).addTo(secretMap);

  const pinIcon = L.divIcon({
    className: "",
    html: '<div class="spot-pin"></div>',
    iconSize: [14, 14],
    popupAnchor: [0, -6]
  });

  const clusterGroup = L.markerClusterGroup({ maxClusterRadius: 50 });
  const bounds = [];       // used to fit the initial view — main cluster only
  const spots = typeof SECRET_SPOTS !== "undefined" ? SECRET_SPOTS : [];

  spots.forEach(spot => {
    const marker = L.marker([spot.lat, spot.lng], { icon: pinIcon });
    marker.bindPopup(buildPopupContent(spot));
    clusterGroup.addLayer(marker);
    // A couple of spots are in Japan — fitting bounds to everything would
    // zoom the map out to the whole Pacific and crush the ~190 US pins
    // down to a single dot. Keep those pins on the map (reachable by
    // panning/zooming) but don't let them drive the initial view.
    if (spot.lng < -50) bounds.push([spot.lat, spot.lng]);
  });

  secretMap.addLayer(clusterGroup);

  if (bounds.length) {
    secretMap.fitBounds(bounds, { padding: [30, 30] });
  } else {
    secretMap.setView([45, -121], 5);
  }
}

function renderUnmappedList() {
  const list = document.getElementById("unmapped-list");
  const summary = document.querySelector("#unmapped-details summary");
  if (!list || list.dataset.rendered) return;

  const items = typeof SECRET_SPOTS_UNMAPPED !== "undefined" ? SECRET_SPOTS_UNMAPPED : [];
  summary.textContent = `${items.length} more spot${items.length === 1 ? "" : "s"} without a plotted pin`;

  items.forEach(spot => {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = spot.url;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = spot.name || "Unnamed spot";
    li.appendChild(a);
    if (spot.note) {
      const span = document.createElement("span");
      span.className = "u-note";
      span.textContent = " — " + spot.note;
      li.appendChild(span);
    }
    list.appendChild(li);
  });

  list.dataset.rendered = "true";
}

// ── Content ───────────────────────────────────────────────
// Fish, flies and river photos come from content.json, which
// scripts/build.py makes from the lists in content/ (edited by hand or with
// the form editor at /admin). Each photo has a small `thumb` for the page;
// the full-size `photo` only loads when someone opens it in the lightbox.

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === "") continue;
    if (k === "class") node.className = v;
    else if (k === "style") node.style.cssText = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

function overlay() {
  return el("div", { class: "card-overlay" }, el("span", {}, "View"));
}

// Label/value rows; rows with no value are left out.
function metaTable(rows) {
  const table = el("table", { class: "fish-meta" });
  rows.forEach(([label, value]) => {
    if (value) table.append(el("tr", {}, el("td", { class: "meta-label" }, label), el("td", {}, value)));
  });
  return table;
}

// Notes allow *italic* (for book titles and the like) and nothing else.
function notesNode(text) {
  const p = el("p", { class: "fly-notes" });
  text.split(/(\*[^*]+\*)/).forEach(part => {
    p.append(/^\*[^*]+\*$/.test(part) ? el("em", {}, part.slice(1, -1)) : part);
  });
  return p;
}

function fishDetails(f) {
  return [f.size, f.fly, f.river, f.date].filter(Boolean).join("  ·  ");
}

function renderFish(list) {
  const grid = document.getElementById("gallery-grid");
  list.forEach(f => {
    const wrap = el("div", { class: "card-img-wrap", tabindex: "0", role: "button", "aria-label": `View ${f.name}` },
      el("img", { src: f.thumb, alt: f.river ? `${f.name}, ${f.river}` : f.name, loading: "lazy",
                  style: f.focus ? `object-position: ${f.focus}` : "" }),
      overlay());
    wrap.lightboxItem = { src: f.photo, thumb: f.thumb, alt: f.name, title: f.name, details: fishDetails(f) };
    grid.append(el("article", { class: "card", "data-species": f.type },
      wrap,
      el("div", { class: "card-body" },
        el("h3", {}, f.name),
        metaTable([["Size", f.size], ["Fly", f.fly], ["River", f.river], ["Date", f.date]]))));
  });
}

const FLY_PARTS = ["hook", "tag", "butt", "tail", "body", "rib", "hackle", "collar", "throat", "wing", "eyes", "head"];

function renderFlies(list) {
  const grid = document.querySelector(".fly-grid");
  list.forEach(f => {
    const wrap = el("div", { class: "fly-img-wrap", tabindex: "0", role: "button", "aria-label": `View ${f.name}` },
      el("img", { src: f.thumb, alt: f.name, loading: "lazy" }),
      overlay());
    // Fly photos are shown whole (object-fit: contain); fill the leftover
    // space with a blurred copy of the same photo instead of flat bars.
    wrap.style.setProperty("--fly-bg", `url("${f.thumb}")`);
    wrap.lightboxItem = { src: f.photo, thumb: f.thumb, alt: f.name, title: f.name, details: f.type || "" };
    grid.append(el("article", { class: "fly-card" },
      wrap,
      el("div", { class: "fly-body" },
        el("h3", {}, f.name),
        f.type ? el("p", { class: "fly-target" }, f.type) : null,
        metaTable(FLY_PARTS.map(k => [k[0].toUpperCase() + k.slice(1), f[k]])),
        f.notes ? notesNode(f.notes) : null)));
  });
}

// ── Photo strip ───────────────────────────────────────────
// Three slots show three different river photos; every 10s the next slot
// crossfades to the next photo in the list.
function riverItem(p) {
  return { src: p.photo, thumb: p.thumb, alt: p.caption || "", title: p.caption || "", details: "" };
}

function setStripImg(img, p) {
  img.src = p.thumb;
  img.alt = p.caption || "";
  img.style.objectPosition = p.focus || "";
  img.lightboxItem = riverItem(p);
}

function renderRiver(list) {
  const grid = document.querySelector(".strip-grid");
  const slots = list.slice(0, 3).map(p => {
    const front = el("img", { class: "strip-img active" });
    setStripImg(front, p);
    const wrap = el("div", { class: "strip-img-wrap", tabindex: "0", role: "button", "aria-label": "View photo" },
      front, overlay());
    grid.append(wrap);
    return wrap;
  });
  if (list.length <= slots.length) return;

  const STAGGER_MS = 10000;
  const layers = slots.map(slot => {
    const front = slot.querySelector("img.strip-img");
    const back  = el("img", { class: "strip-img" });
    front.after(back);
    return { front, back, showingFront: true };
  });

  // One shared pointer feeds the slots round-robin, so the photos on screen
  // are always three consecutive (and so different) entries of the list.
  let next = slots.length % list.length;
  let turn = 0;
  setInterval(() => {
    const layer = layers[turn];
    const p = list[next];
    next = (next + 1) % list.length;
    turn = (turn + 1) % layers.length;
    const incoming = layer.showingFront ? layer.back : layer.front;
    const outgoing = layer.showingFront ? layer.front : layer.back;
    incoming.onload = () => {
      incoming.classList.add("active");
      outgoing.classList.remove("active");
      layer.showingFront = !layer.showingFront;
    };
    setStripImg(incoming, p);
  }, STAGGER_MS);
}

// ── Gallery filter ────────────────────────────────────────
document.querySelectorAll(".filter-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".filter-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    const filter = btn.dataset.filter;
    document.querySelectorAll(".card").forEach(card => {
      card.classList.toggle("hidden", filter !== "all" && card.dataset.species !== filter);
    });
  });
});

// ── Lightbox ──────────────────────────────────────────────
// Shows the small version instantly, then swaps in the full-size photo once
// it has downloaded. Arrows step through every visible photo on the page.
const lightbox  = document.getElementById("lightbox");
const lbImg     = document.getElementById("lb-img");
const lbTitle   = document.getElementById("lb-title");
const lbDetails = document.getElementById("lb-details");

const VIEWABLE = ".card:not(.hidden) .card-img-wrap, .strip-img-wrap, .fly-img-wrap";

function itemFor(wrap) {
  if (wrap.classList.contains("strip-img-wrap")) {
    const img = wrap.querySelector("img.strip-img.active") || wrap.querySelector("img");
    return img.lightboxItem;
  }
  return wrap.lightboxItem;
}

let currentIndex = 0;
let currentItems = [];

function openLightbox(wrap) {
  const wraps = Array.from(document.querySelectorAll(VIEWABLE));
  currentItems = wraps.map(itemFor);
  currentIndex = wraps.indexOf(wrap);
  showItem(currentIndex);
  lightbox.style.display = "flex";
  document.body.style.overflow = "hidden";
  document.getElementById("lb-close").focus();
}

function closeLightbox() {
  lightbox.style.display = "none";
  document.body.style.overflow = "";
}

function showItem(i) {
  const item = currentItems[i];
  if (!item) return;
  lbImg.src = item.thumb || item.src;
  lbImg.alt = item.alt;
  if (item.thumb && item.src !== item.thumb) {
    const full = new Image();
    full.onload = () => { if (currentItems[currentIndex] === item) lbImg.src = item.src; };
    full.src = item.src;
  }
  lbTitle.textContent   = item.title;
  lbDetails.textContent = item.details;
  document.getElementById("lb-prev").style.visibility = i > 0 ? "visible" : "hidden";
  document.getElementById("lb-next").style.visibility = i < currentItems.length - 1 ? "visible" : "hidden";
}

// One listener for every photo, including ones added after load.
document.addEventListener("click", e => {
  const wrap = e.target.closest(VIEWABLE);
  if (wrap) openLightbox(wrap);
});
document.addEventListener("keydown", e => {
  if ((e.key === "Enter" || e.key === " ") && e.target.matches?.(VIEWABLE)) {
    e.preventDefault();
    openLightbox(e.target);
  }
});

document.getElementById("lb-close").addEventListener("click", closeLightbox);
document.getElementById("lb-prev").addEventListener("click", () => { if (currentIndex > 0) showItem(--currentIndex); });
document.getElementById("lb-next").addEventListener("click", () => { if (currentIndex < currentItems.length - 1) showItem(++currentIndex); });

lightbox.addEventListener("click", e => { if (e.target === lightbox) closeLightbox(); });

document.addEventListener("keydown", e => {
  if (lightbox.style.display === "none") return;
  if (e.key === "Escape")      closeLightbox();
  if (e.key === "ArrowLeft"  && currentIndex > 0)                       showItem(--currentIndex);
  if (e.key === "ArrowRight" && currentIndex < currentItems.length - 1) showItem(++currentIndex);
});

// ── Load ──────────────────────────────────────────────────
fetch("content.json")
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(c => {
    renderFish(c.fish || []);
    renderRiver(c.river || []);
    renderFlies(c.flies || []);
  })
  .catch(err => {
    console.error("Couldn't load content.json — preview the built site with " +
                  "`python3 scripts/build.py --serve`, not by opening index.html directly.", err);
  });
