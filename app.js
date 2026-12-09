function applyFishMeta(meta) {
  document.querySelectorAll(".card").forEach(card => {
    const imgEl = card.querySelector("img");
    if (!imgEl) return;
    const filename = imgEl.src.split("/").pop();
    const m = meta[filename];
    if (!m) return;

    if (m.title) {
      card.dataset.title = m.title;
      const h3 = card.querySelector("h3");
      if (h3) h3.textContent = m.title;
    }
    if (m.species) {
      card.dataset.species = m.species;
      const badge = card.querySelector(".species-badge");
      if (badge) {
        badge.className = "species-badge " + m.species;
        badge.textContent = m.species.charAt(0).toUpperCase() + m.species.slice(1);
      }
    }

    card.dataset.img   = imgEl.src;
    card.dataset.size  = m.size  || "";
    card.dataset.fly   = m.fly   || "";
    card.dataset.river = m.river || "";
    card.dataset.year  = m.year  || "";

    const rows = card.querySelectorAll(".fish-meta tr");
    const fields = [
      { label: "Size",  val: m.size  },
      { label: "Fly",   val: m.fly   },
      { label: "River", val: m.river },
      { label: "Year",  val: m.year  },
    ];
    rows.forEach((row, i) => {
      if (!fields[i]) return;
      const cells = row.querySelectorAll("td");
      if (cells[0]) cells[0].textContent = fields[i].label;
      if (cells[1]) cells[1].textContent = fields[i].val || "";
    });

    // Append a notes row if notes provided
    if (m.notes) {
      const table = card.querySelector(".fish-meta");
      if (table) {
        const existing = table.querySelector(".notes-row");
        if (existing) existing.remove();
        const tr = document.createElement("tr");
        tr.className = "notes-row";
        tr.innerHTML = `<td class="meta-label">Notes</td><td>${m.notes}</td>`;
        table.appendChild(tr);
      }
    }
  });
}

function applyFlyMeta(meta) {
  document.querySelectorAll(".fly-card").forEach(card => {
    const imgEl = card.querySelector("img");
    if (!imgEl) return;
    const filename = imgEl.src.split("/").pop();
    const m = meta[filename];
    if (!m) return;

    if (m.title) {
      const h3 = card.querySelector("h3");
      if (h3) h3.textContent = m.title;
    }
    if (m.target) {
      const t = card.querySelector(".fly-target");
      if (t) t.textContent = m.target;
    }
    if (m.notes) {
      const n = card.querySelector(".fly-notes");
      if (n) n.textContent = m.notes;
    }

    // Rebuild the materials table from whatever keys are present
    const materialKeys = ["hook", "body", "rib", "tail", "wing", "hackle", "thread"];
    const table = card.querySelector(".fish-meta");
    if (table) {
      table.innerHTML = "";
      materialKeys.forEach(key => {
        if (!m[key]) return;
        const tr = document.createElement("tr");
        const label = key.charAt(0).toUpperCase() + key.slice(1);
        tr.innerHTML = `<td class="meta-label">${label}</td><td>${m[key]}</td>`;
        table.appendChild(tr);
      });
    }
  });
}

// ── Password ──────────────────────────────────────────────
const LOCATIONS_PASSWORD = "cosmo453";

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

// Images on the page are small thumbnails (images/thumbs/…); the lightbox
// shows the thumbnail instantly, then swaps in the full-size photo once it
// has downloaded. A thumbnail's full-size source is in data-full (or the
// fish card's data-img).
function thumbFor(src) {
  return src.replace("images/", "images/thumbs/").replace(/\.\w+$/, ".jpg");
}

// ── Lightbox ──────────────────────────────────────────────
const lightbox  = document.getElementById("lightbox");
const lbImg     = document.getElementById("lb-img");
const lbTitle   = document.getElementById("lb-title");
const lbDetails = document.getElementById("lb-details");

function getLightboxItems() {
  const items = [];

  document.querySelectorAll(".card:not(.hidden) .card-img-wrap").forEach(wrap => {
    const card = wrap.closest(".card");
    const img  = wrap.querySelector("img");
    items.push({
      src:     card.dataset.img || img?.src || "",
      thumb:   img?.src || "",
      alt:     img?.alt || "",
      title:   card.dataset.title || "",
      details: [card.dataset.size, card.dataset.fly, card.dataset.river, card.dataset.year]
                 .filter(Boolean).join("  ·  ")
    });
  });

  document.querySelectorAll(".strip-img-wrap").forEach(wrap => {
    const activeImg = wrap.querySelector("img.strip-img.active") || wrap.querySelector("img");
    items.push({
      src:     activeImg?.dataset.full || activeImg?.src || "",
      thumb:   activeImg?.src || "",
      alt:     activeImg?.alt || "",
      title:   activeImg?.alt || "",
      details: ""
    });
  });

  document.querySelectorAll(".fly-img-wrap").forEach(wrap => {
    const card = wrap.closest(".fly-card");
    const img  = wrap.querySelector("img");
    items.push({
      src:     img?.dataset.full || img?.src || "",
      thumb:   img?.src || "",
      alt:     img?.alt || "",
      title:   card.querySelector("h3")?.textContent || "",
      details: card.querySelector(".fly-target")?.textContent || ""
    });
  });

  return items;
}

let currentIndex = 0;
let currentItems = [];

function openLightbox(index) {
  currentItems = getLightboxItems();
  currentIndex = index;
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

document.querySelectorAll(".card-img-wrap").forEach(wrap => {
  const handler = () => {
    const visible = Array.from(document.querySelectorAll(".card:not(.hidden) .card-img-wrap"));
    openLightbox(visible.indexOf(wrap));
  };
  wrap.addEventListener("click", handler);
  wrap.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handler(); } });
});

document.querySelectorAll(".strip-img-wrap").forEach(wrap => {
  const fishCount  = document.querySelectorAll(".card:not(.hidden) .card-img-wrap").length;
  const stripWraps = Array.from(document.querySelectorAll(".strip-img-wrap"));
  const handler = () => openLightbox(fishCount + stripWraps.indexOf(wrap));
  wrap.addEventListener("click", handler);
  wrap.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handler(); } });
});

// ── Photo strip cycling ───────────────────────────────────
// The strip always shows 3 photos at once. To add more photos to the
// rotation, just add them here (and drop the file in images/photo_strip/) —
// nothing else needs to change. Add `pos` (a CSS object-position) to
// reframe a photo whose subject would otherwise be cropped out.
const PHOTO_STRIP_IMAGES = [
  { src: "images/photo_strip/Skagit_swing.jpeg",       alt: "Standing in the Skagit River, swinging a fly" },
  { src: "images/photo_strip/Skagit_winter.jpeg",      alt: "Walking the riverbank in winter" },
  { src: "images/photo_strip/Steel_Tail.jpeg",         alt: "Tailing a steelhead" },
  { src: "images/photo_strip/Flathead_float.jpeg",     alt: "Floating the Flathead, rod rigged" },
  { src: "images/photo_strip/Skagit_Dolly.jpeg",       alt: "Releasing a Dolly Varden on the Skagit", pos: "center 85%" },
  { src: "images/photo_strip/Skagit_cast.JPG",         alt: "Swinging flies on the Skagit" },
  { src: "images/photo_strip/Stonefly_threeway.jpeg",  alt: "A stonefly hatch along the river" },
  { src: "images/photo_strip/Lincod.jpeg",             alt: "A lingcod, caught offshore" },
  { src: "images/photo_strip/McCloud_redband.jpeg",    alt: "A McCloud River redband trout", pos: "center 85%" },
];

(function initPhotoStripCycle() {
  const slots = Array.from(document.querySelectorAll(".strip-img-wrap"));
  // Need at least as many photos as slots, or a "no duplicates on screen"
  // rotation isn't possible.
  if (slots.length < 2 || PHOTO_STRIP_IMAGES.length < slots.length) return;

  const STAGGER_MS = 10000; // one slot advances to a fresh photo every 10s

  // Give each slot a second stacked <img> layer to crossfade into.
  const layers = slots.map(slot => {
    const front = slot.querySelector("img.strip-img");
    const back  = document.createElement("img");
    back.className = "strip-img";
    front.after(back);
    return { front, back, showingFront: true };
  });

  // A single shared pointer feeds every slot in round-robin order, so the
  // photos on screen are always PHOTO_STRIP_IMAGES[n], [n-1], [n-2] (mod
  // pool length) for whatever n we're at — three consecutive, always-distinct
  // photos. That's what guarantees no repeat is ever visible at once, even
  // as the pool grows.
  let nextPoolIndex = slots.length % PHOTO_STRIP_IMAGES.length;
  let turn = 0;

  function advanceSlot(slotIndex) {
    const layer = layers[slotIndex];
    const photo = PHOTO_STRIP_IMAGES[nextPoolIndex];
    nextPoolIndex = (nextPoolIndex + 1) % PHOTO_STRIP_IMAGES.length;

    const incoming = layer.showingFront ? layer.back : layer.front;
    const outgoing = layer.showingFront ? layer.front : layer.back;
    incoming.onload = () => {
      incoming.classList.add("active");
      outgoing.classList.remove("active");
      layer.showingFront = !layer.showingFront;
    };
    incoming.style.objectPosition = photo.pos || "";
    incoming.dataset.full = photo.src;
    incoming.src = thumbFor(photo.src);
    incoming.alt = photo.alt;
  }

  // setInterval's first tick fires after STAGGER_MS, so the cycle naturally
  // starts 10s after the page loads.
  setInterval(() => {
    advanceSlot(turn);
    turn = (turn + 1) % slots.length;
  }, STAGGER_MS);
})();

// Fly photos are shown whole (object-fit: contain); fill the leftover
// space with a blurred copy of the same photo instead of flat bars.
document.querySelectorAll(".fly-img-wrap img").forEach(img => {
  img.closest(".fly-img-wrap").style.setProperty("--fly-bg", `url("${img.getAttribute("src")}")`);
});

document.querySelectorAll(".fly-img-wrap").forEach(wrap => {
  const fishCount  = document.querySelectorAll(".card:not(.hidden) .card-img-wrap").length;
  const stripCount = document.querySelectorAll(".strip-img-wrap").length;
  const flyWraps   = Array.from(document.querySelectorAll(".fly-img-wrap"));
  const handler = () => openLightbox(fishCount + stripCount + flyWraps.indexOf(wrap));
  wrap.addEventListener("click", handler);
  wrap.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handler(); } });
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

