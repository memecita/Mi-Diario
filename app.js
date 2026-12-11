const DB_NAME = "MiPequenoUniverso";
const DB_VERSION = 1;
let db;
let entries = [];
let currentEntry = 0;
let books = [];
let photos = [];
let activeBookId = null;
let activePhotoIndex = 0;
let pendingEntryPhoto = null;
let pendingBookCover = null;
let pendingPhotoImage = null;
let toastTimer;

const $ = (id) => document.getElementById(id);
const stores = ["entries", "books", "photos", "settings"];

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      for (const name of stores) {
        if (!database.objectStoreNames.contains(name)) {
          database.createObjectStore(name, { keyPath: "id" });
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function store(name, mode = "readonly") { return db.transaction(name, mode).objectStore(name); }
async function getAll(name) {
  return window.miArchivoCloud.getAll(name);
}
async function put(name, value) {
  return window.miArchivoCloud.put(name, value);
}
async function remove(name, id) {
  return window.miArchivoCloud.remove(name, id);
}

function uid() { return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`; }
function today() { return new Date().toISOString().slice(0, 10); }
function formatDate(date) {
  if (!date) return "SIN FECHA";
  return new Date(`${date}T12:00:00`).toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" });
}
function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2500);
}
function emptyState(icon, title, description) {
  return `<div class="empty-state"><span>${icon}</span><h3>${title}</h3><p>${description}</p></div>`;
}
function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;" }[char]));
}
function readImage(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    if (!file.type.startsWith("image/")) return reject(new Error("Elegí un archivo de imagen."));
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.readAsDataURL(file);
  });
}

async function initialize() {
  try {
    [entries, books, photos] = await Promise.all([
      getAll("entries"), getAll("books"), getAll("photos")
    ]);
    entries.sort((a,b) => (Number(b.pageNumber) || 0) - (Number(a.pageNumber) || 0));
    books.sort((a,b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    photos.sort((a,b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    if (!entries.length) {
      throw new Error("Tu diario todavía no tiene páginas. Revisá que se haya ejecutado el SQL de Supabase.");
    }
    currentEntry = 0;
    renderEntry();
    renderBooks();
    renderPhotos();
    await loadPersonalNotes();
  } catch (error) {
    console.error(error);
    toast(error.message || "No se pudieron cargar tus datos.");
  }
}
function setupIntro() {
  const date = new Date();
  $("todayIntro").textContent = date.toLocaleDateString("es-AR", { month: "long", year: "numeric" }).toUpperCase();
  $("todayLong").textContent = date.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });
  $("footerYear").textContent = `© ${date.getFullYear()}`;
  $("enterButton").addEventListener("click", () => {
    $("intro").classList.add("hide");
    $("siteShell").classList.add("open");
    $("siteShell").setAttribute("aria-hidden", "false");
    setTimeout(() => $("intro").style.display = "none", 750);
  });
  const ambient = $("ambient");
  const symbols = ["✧", "✿", "♡", "⋆", "✳"];
  for (let i = 0; i < 15; i++) {
    const s = document.createElement("span");
    s.textContent = symbols[i % symbols.length];
    s.style.left = `${(i * 37) % 100}%`;
    s.style.top = `${(i * 23) % 100}%`;
    s.style.fontSize = `${10 + (i % 4) * 5}px`;
    s.style.animationDelay = `${(i % 7) * -1.5}s`;
    ambient.appendChild(s);
  }
}
function setupNavigation() {
  document.querySelectorAll("[data-section]").forEach(link => link.addEventListener("click", event => {
    event.preventDefault();
    const id = link.dataset.section;
    document.querySelectorAll(".view").forEach(view => view.classList.toggle("active-view", view.id === id));
    document.querySelectorAll(".nav-link").forEach(nav => nav.classList.toggle("active", nav.dataset.section === id));
    $("mobileMenu").classList.remove("open");
    $("menuToggle").setAttribute("aria-expanded", "false");
    history.replaceState(null, "", `#${id}`);
    window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }));
  $("menuToggle").addEventListener("click", () => {
    const open = $("mobileMenu").classList.toggle("open");
    $("menuToggle").setAttribute("aria-expanded", String(open));
  });
}

function currentEntryData() { return entries[currentEntry]; }
function renderEntry() {
  const entry = currentEntryData();
  if (!entry) return;
  $("entryDate").value = entry.date || today();
  $("entryTitle").value = entry.title || "";
  $("entryBody").value = entry.body || "";
  const pageNumber = Number(entry.pageNumber) || (entries.length - currentEntry);
  $("entryNumber").textContent = `PÁGINA ${String(pageNumber).padStart(3,"0")} / ${String(entries.length).padStart(3,"0")}`;
  $("pageCount").textContent = `PÁGINA ${String(pageNumber).padStart(3,"0")} DE ${String(entries.length).padStart(3,"0")}`;
  $("pageDots").textContent = `✧ ${currentEntry + 1} / ${entries.length} ✧`;
  $("entryPhotoPreview").innerHTML = entry.photo ? `<img src="${entry.photo}" alt="Foto adjunta a la entrada">` : "";
  $("prevEntry").disabled = currentEntry >= entries.length - 1;
  $("nextEntry").disabled = currentEntry === 0;
  $("book").classList.add("opened");
  $("saveStatus").textContent = "● Guardado en tu cuenta";
}
let saveDebounce;
function scheduleEntrySave() {
  $("saveStatus").textContent = "○ Guardando...";
  clearTimeout(saveDebounce);
  saveDebounce = setTimeout(saveCurrentEntry, 450);
}
async function saveCurrentEntry() {
  clearTimeout(saveDebounce);
  const entry = currentEntryData();
  if (!entry) return false;

  entry.date = $("entryDate").value || today();
  entry.title = $("entryTitle").value;
  entry.body = $("entryBody").value;
  if (pendingEntryPhoto !== null) entry.photo = pendingEntryPhoto;
  entry.updatedAt = new Date().toISOString();

  $("saveStatus").textContent = "○ Guardando...";
  try {
    await put("entries", entry);
    pendingEntryPhoto = null;
    $("saveStatus").textContent = "● Guardado en tu cuenta";
    return true;
  } catch (error) {
    console.error("Error guardando la página:", error);
    $("saveStatus").textContent = "No se pudo guardar";
    toast(error.message || "No se pudo guardar la página. Revisá tu conexión.");
    return false;
  }
}
async function createEntry() {
  const saved = await saveCurrentEntry();
  if (!saved) return;
  const pageNumber = Math.max(0, ...entries.map(item => Number(item.pageNumber) || 0)) + 1;
  const entry = { id: uid(), pageNumber, date: today(), title: "", body: "", photo: null, updatedAt: new Date().toISOString() };
  await put("entries", entry);
  entries.unshift(entry);
  currentEntry = 0;
  pendingEntryPhoto = null;
  renderEntry();
  $("entryTitle").focus();
  toast("Nueva página creada.");
}
async function deleteCurrentEntry() {
  if (entries.length <= 100) {
    if (!confirm("El diario tiene un mínimo de 100 páginas. ¿Querés vaciar esta página sin eliminarla?")) return;
    const entry = currentEntryData();
    entry.title = "";
    entry.body = "";
    entry.photo = null;
    entry.date = today();
    await put("entries", entry);
    pendingEntryPhoto = null;
    renderEntry();
    toast("Se vació el contenido. La página sigue guardada.");
    return;
  }
  if (!confirm("¿Querés eliminar esta página del diario?")) return;
  await remove("entries", currentEntryData().id);
  entries.splice(currentEntry, 1);
  currentEntry = Math.min(currentEntry, entries.length - 1);
  pendingEntryPhoto = null;
  renderEntry();
  toast("La página se eliminó.");
}
function setupJournal() {
  ["entryDate", "entryTitle", "entryBody"].forEach(id => $(id).addEventListener("input", scheduleEntrySave));
  $("newEntry").addEventListener("click", createEntry);
  $("deleteEntry").addEventListener("click", deleteCurrentEntry);
  $("prevEntry").addEventListener("click", async () => {
    await saveCurrentEntry();
    if (currentEntry < entries.length - 1) { currentEntry++; pendingEntryPhoto = null; renderEntry(); }
  });
  $("nextEntry").addEventListener("click", async () => {
    await saveCurrentEntry();
    if (currentEntry > 0) { currentEntry--; pendingEntryPhoto = null; renderEntry(); }
  });
  $("bookCover").addEventListener("click", () => $("book").classList.toggle("opened"));
  $("entryPhoto").addEventListener("change", async event => {
    try {
      pendingEntryPhoto = await readImage(event.target.files[0]);
      $("entryPhotoPreview").innerHTML = pendingEntryPhoto ? `<img src="${pendingEntryPhoto}" alt="Foto adjunta">` : "";
      scheduleEntrySave();
    } catch (error) { toast(error.message); }
    event.target.value = "";
  });
  let touchStartX = 0;
  $("book").addEventListener("touchstart", event => { touchStartX = event.changedTouches[0].clientX; }, { passive: true });
  $("book").addEventListener("touchend", async event => {
    const delta = event.changedTouches[0].clientX - touchStartX;
    if (Math.abs(delta) < 65) return;
    await saveCurrentEntry();
    if (delta < 0 && currentEntry < entries.length - 1) currentEntry++;
    else if (delta > 0 && currentEntry > 0) currentEntry--;
    pendingEntryPhoto = null;
    renderEntry();
  }, { passive: true });
}

const bookColors = ["#7b806c","#a4776f","#788b8a","#9a8467","#77728b","#9a8b70","#6f8271"];
function renderBooks() {
  $("bookTotal").textContent = `${books.length} ${books.length === 1 ? "LIBRO" : "LIBROS"}`;
  const shelf = $("bookshelf");
  if (!books.length) {
    shelf.innerHTML = emptyState("▤", "Esta estantería espera historias.", "Agregá tu primer libro cuando quieras.");
    return;
  }
  shelf.innerHTML = books.map((book, index) => `
    <button class="book-object ${book.cover ? "has-cover" : ""}" style="--tilt:${[-2,1,2,-1,1.5,-2.5][index%6]}deg;--book-color:${bookColors[index%bookColors.length]}" data-book-id="${book.id}" aria-label="Abrir ${escapeHTML(book.name)}">
      ${book.cover ? `<img src="${book.cover}" alt="">` : ""}
      <span>${escapeHTML(book.name)}</span>
    </button>`).join("");
  shelf.querySelectorAll("[data-book-id]").forEach(button => button.addEventListener("click", () => openBookDetail(button.dataset.bookId)));
}
function clearBookForm() {
  $("bookForm").reset();
  $("bookId").value = "";
  pendingBookCover = null;
  $("bookModalTitle").textContent = "Agregar un libro";
}
function openBookForm(book = null) {
  clearBookForm();
  if (book) {
    $("bookModalTitle").textContent = "Editar libro";
    $("bookId").value = book.id;
    $("bookName").value = book.name || "";
    $("bookAuthor").value = book.author || "";
    $("bookGenre").value = book.genre || "";
    $("bookOpinion").value = book.opinion || "";
    $("bookNotes").value = book.notes || "";
    $("bookQuote").value = book.quote || "";
    $("bookRating").value = book.rating || "";
    $("bookStatus").value = book.status || "Quiero leerlo";
    pendingBookCover = book.cover || null;
  }
  $("bookModal").showModal();
}
async function saveBook(event) {
  event.preventDefault();

  const id = $("bookId").value || uid();
  const previous = books.find(book => book.id === id);
  const book = {
    id,
    name: $("bookName").value.trim(),
    author: $("bookAuthor").value.trim(),
    genre: $("bookGenre").value.trim(),
    opinion: $("bookOpinion").value.trim(),
    notes: $("bookNotes").value.trim(),
    quote: $("bookQuote").value.trim(),
    rating: $("bookRating").value,
    status: $("bookStatus").value,
    cover: pendingBookCover ?? previous?.cover ?? null,
    createdAt: previous?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  if (!book.name) {
    $("bookName").focus();
    return;
  }

  const submit = $("bookForm").querySelector('button[type="submit"]');
  if (submit) submit.disabled = true;

  try {
    await put("books", book);
    pendingBookCover = book.cover || null;
    books = books.filter(item => item.id !== id);
    books.unshift(book);
    $("bookModal").close();
    renderBooks();
    toast("Libro y notas guardados en tu cuenta.");
  } catch (error) {
    console.error("Error guardando libro:", error);
    toast(error.message || "No se pudo guardar el libro. Revisá tu conexión y la configuración de Supabase.");
  } finally {
    if (submit) submit.disabled = false;
  }
}
function openBookDetail(id) {
  const book = books.find(item => item.id === id);
  if (!book) return;
  activeBookId = id;
  const cover = book.cover ? `<img class="detail-cover" src="${book.cover}" alt="Portada de ${escapeHTML(book.name)}">` : `<div class="detail-cover-placeholder">${escapeHTML(book.name)}</div>`;
  $("bookDetailContent").innerHTML = `${cover}<span class="eyebrow">FICHA DE LECTURA</span><h2>${escapeHTML(book.name)}</h2><p class="detail-meta">${escapeHTML(book.author || "Autor/a sin indicar")} · ${escapeHTML(book.genre || "Sin género")}<br>${escapeHTML(book.status || "")} ${book.rating ? " · " + "★".repeat(Number(book.rating)) : ""}</p><div class="detail-copy">${escapeHTML(book.opinion || "Todavía no escribiste tu opinión.").replace(/\n/g,"<br>")}</div>${book.notes ? `<span class="eyebrow">MIS NOTAS</span><div class="detail-copy">${escapeHTML(book.notes).replace(/\n/g,"<br>")}</div>` : ""}${book.quote ? `<blockquote class="detail-quote">“${escapeHTML(book.quote)}”</blockquote>` : ""}`;
  $("bookDetailModal").showModal();
}
function setupLibrary() {
  $("addBook").addEventListener("click", () => openBookForm());
  $("bookForm").addEventListener("submit", saveBook);
  $("cancelBook").addEventListener("click", () => $("bookModal").close());
  $("bookCoverFile").addEventListener("change", async event => {
    try { pendingBookCover = await readImage(event.target.files[0]); }
    catch (error) { toast(error.message); }
  });
  $("closeBookDetail").addEventListener("click", () => $("bookDetailModal").close());
  $("editBook").addEventListener("click", () => {
    const book = books.find(item => item.id === activeBookId);
    $("bookDetailModal").close();
    if (book) openBookForm(book);
  });
  $("removeBook").addEventListener("click", async () => {
    if (!confirm("¿Querés quitar este libro de tu biblioteca?")) return;
    await remove("books", activeBookId);
    books = books.filter(book => book.id !== activeBookId);
    $("bookDetailModal").close(); renderBooks(); toast("Libro eliminado.");
  });
}

function renderPhotos() {
  $("photoTotal").textContent = `${photos.length} ${photos.length === 1 ? "RECUERDO" : "RECUERDOS"}`;
  const wall = $("photoWall");
  if (!photos.length) {
    wall.innerHTML = emptyState("▧", "Todavía hay espacio para recuerdos.", "Subí fotos desde tu dispositivo para empezar el álbum.");
    return;
  }
  wall.innerHTML = photos.map((photo, index) => `
    <article class="polaroid" style="--tilt:${[-2,1.5,-1,2][index%4]}deg" data-photo-index="${index}">
      <span class="photo-tape"></span>
      <img src="${photo.image}" alt="${escapeHTML(photo.title || "Recuerdo")}" loading="lazy">
      <h3>${escapeHTML(photo.title || "sin título")}</h3>
      <small>${formatDate(photo.date)}</small>
      <button class="photo-menu" data-photo-edit="${photo.id}" aria-label="Editar fotografía">···</button>
    </article>`).join("");
  wall.querySelectorAll(".polaroid").forEach(card => card.addEventListener("click", event => {
    if (event.target.closest("[data-photo-edit]")) return;
    openLightbox(Number(card.dataset.photoIndex));
  }));
  wall.querySelectorAll("[data-photo-edit]").forEach(button => button.addEventListener("click", event => {
    event.stopPropagation();
    openPhotoForm(photos.find(photo => photo.id === button.dataset.photoEdit));
  }));
}
function openPhotoForm(photo = null, image = null) {
  $("photoForm").reset();
  $("photoId").value = photo?.id || "";
  $("photoTitle").value = photo?.title || "";
  $("photoDescription").value = photo?.description || "";
  $("photoDate").value = photo?.date || today();
  pendingPhotoImage = image || photo?.image || null;
  $("photoEditPreview").innerHTML = pendingPhotoImage ? `<img src="${pendingPhotoImage}" alt="Vista previa">` : "";
  $("photoUploadLabel").style.display = photo ? "block" : "none";
  $("deletePhoto").hidden = !photo;
  $("photoModal").showModal();
}
async function savePhoto(event) {
  event.preventDefault();
  const id = $("photoId").value || uid();
  const previous = photos.find(photo => photo.id === id);
  const image = pendingPhotoImage ?? previous?.image;
  if (!image) {
    toast("Elegí una fotografía antes de guardar.");
    return;
  }

  const photo = {
    id,
    image,
    title: $("photoTitle").value.trim(),
    description: $("photoDescription").value.trim(),
    date: $("photoDate").value || today(),
    createdAt: previous?.createdAt || new Date().toISOString()
  };

  const submit = $("photoForm").querySelector('button[type="submit"]');
  if (submit) submit.disabled = true;

  try {
    await put("photos", photo);
    pendingPhotoImage = photo.image;
    photos = photos.filter(item => item.id !== id);
    photos.unshift(photo);
    $("photoModal").close();
    renderPhotos();
    toast("Recuerdo guardado en tu álbum.");
  } catch (error) {
    console.error("Error guardando fotografía:", error);
    toast(error.message || "No se pudo guardar la fotografía. Revisá tu conexión y el espacio de almacenamiento.");
  } finally {
    if (submit) submit.disabled = false;
  }
}
function openLightbox(index) {
  activePhotoIndex = index;
  updateLightbox();
  $("lightbox").showModal();
}
function updateLightbox() {
  const photo = photos[activePhotoIndex];
  if (!photo) return;
  $("lightboxImage").src = photo.image;
  $("lightboxImage").alt = photo.title || "Fotografía";
  $("lightboxCaption").textContent = `${photo.title || "Un recuerdo"} · ${formatDate(photo.date)}${photo.description ? " — " + photo.description : ""}`;
}
function setupPhotos() {
  $("addPhotos").addEventListener("click", () => $("photoFiles").click());
  $("photoFiles").addEventListener("change", async event => {
    const selected = [...event.target.files];
    event.target.value = "";
    if (!selected.length) return;
    if (selected.length === 1) {
      try {
        const image = await readImage(selected[0]);
        openPhotoForm(null, image);
      } catch (error) { toast(error.message); }
      return;
    }
    let added = 0;
    for (const file of selected) {
      try {
        const image = await readImage(file);
        const photo = { id: uid(), image, title: "", description: "", date: today(), createdAt: new Date().toISOString() };
        await put("photos", photo);
        photos.unshift(photo);
        added++;
      } catch (error) { toast(error.message); }
    }
    renderPhotos();
    toast(`${added} fotografías agregadas. Podés editar cada una para completar sus datos.`);
  });
  $("photoForm").addEventListener("submit", savePhoto);
  $("cancelPhoto").addEventListener("click", () => $("photoModal").close());
  $("deletePhoto").addEventListener("click", async () => {
    const id = $("photoId").value;
    if (!id || !confirm("¿Querés eliminar esta fotografía del álbum?")) return;
    await remove("photos", id);
    photos = photos.filter(photo => photo.id !== id);
    $("photoModal").close();
    renderPhotos();
    toast("Fotografía eliminada.");
  });
  $("photoReplacement").addEventListener("change", async event => {
    try {
      pendingPhotoImage = await readImage(event.target.files[0]);
      $("photoEditPreview").innerHTML = pendingPhotoImage ? `<img src="${pendingPhotoImage}" alt="Vista previa">` : "";
    } catch (error) { toast(error.message); }
  });
  $("closeLightbox").addEventListener("click", () => $("lightbox").close());
  $("lightboxPrev").addEventListener("click", () => { activePhotoIndex = (activePhotoIndex - 1 + photos.length) % photos.length; updateLightbox(); });
  $("lightboxNext").addEventListener("click", () => { activePhotoIndex = (activePhotoIndex + 1) % photos.length; updateLightbox(); });
  $("lightbox").addEventListener("keydown", event => {
    if (event.key === "ArrowLeft") $("lightboxPrev").click();
    if (event.key === "ArrowRight") $("lightboxNext").click();
  });
}

const noteTimers = new Map();
const noteSaveQueues = new Map();

function sanitizeNoteHTML(html) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(String(html || ""), "text/html");
  const allowed = new Set(["P", "BR", "B", "STRONG", "I", "EM", "U", "S", "UL", "OL", "LI", "BLOCKQUOTE", "A"]);

  const cleanNode = node => {
    [...node.childNodes].forEach(child => {
      if (child.nodeType === Node.TEXT_NODE) return;
      if (child.nodeType !== Node.ELEMENT_NODE) {
        child.remove();
        return;
      }
      cleanNode(child);
      if (!allowed.has(child.tagName)) {
        child.replaceWith(...child.childNodes);
        return;
      }
      [...child.attributes].forEach(attribute => {
        if (child.tagName === "A" && attribute.name === "href") {
          const url = child.getAttribute("href") || "";
          if (!/^https:\/\//i.test(url)) child.removeAttribute("href");
        } else {
          child.removeAttribute(attribute.name);
        }
      });
      if (child.tagName === "A") {
        child.setAttribute("rel", "noopener noreferrer");
        child.setAttribute("target", "_blank");
      }
    });
  };

  cleanNode(doc.body);
  return doc.body.innerHTML;
}

async function savePersonalNote(key, content) {
  const safeContent = sanitizeNoteHTML(content);
  localStorage.setItem(`universe-note-${key}`, safeContent);
  localStorage.setItem(`universe-note-pending-${key}`, "1");

  const previous = noteSaveQueues.get(key) || Promise.resolve();
  const saving = previous
    .catch(() => {})
    .then(() => window.miArchivoCloud.saveNote(key, safeContent));

  noteSaveQueues.set(key, saving);
  await saving;
  localStorage.removeItem(`universe-note-pending-${key}`);
  return true;
}

async function loadPersonalNotes() {
  let cloudNotes = {};

  try {
    cloudNotes = await window.miArchivoCloud.loadNotes() || {};
  } catch (error) {
    console.error("No se pudieron cargar las notas de Supabase:", error);
    toast("No se pudieron sincronizar las notas. Se mostrarán las copias locales disponibles.");
  }

  document.querySelectorAll("[data-note]").forEach(element => {
    const key = element.dataset.note;
    const localKey = `universe-note-${key}`;
    const hasCloudValue = Object.prototype.hasOwnProperty.call(cloudNotes, key);
    const hasPendingLocal = localStorage.getItem(`universe-note-pending-${key}`) === "1";
    const saved = hasPendingLocal
      ? localStorage.getItem(localKey)
      : (hasCloudValue ? cloudNotes[key] : localStorage.getItem(localKey));

    if (saved !== null && saved !== undefined) {
      element.innerHTML = sanitizeNoteHTML(saved);
    }

    if (element.dataset.noteInitialized === "true") return;
    element.dataset.noteInitialized = "true";

    element.addEventListener("input", () => {
      const content = sanitizeNoteHTML(element.innerHTML);
      localStorage.setItem(localKey, content);
      localStorage.setItem(`universe-note-pending-${key}`, "1");
      clearTimeout(noteTimers.get(key));

      noteTimers.set(key, setTimeout(() => {
        savePersonalNote(key, content).catch(error => {
          console.error("Error guardando nota:", error);
          toast("La nota quedó en este dispositivo, pero no se pudo sincronizar con tu cuenta.");
        });
      }, 500));
    });

    element.addEventListener("blur", () => {
      clearTimeout(noteTimers.get(key));
      savePersonalNote(key, element.innerHTML).catch(error => {
        console.error("Error guardando nota al salir:", error);
        toast("No se pudo sincronizar la nota. Revisá tu conexión.");
      });
    });
  });
}

async function flushPersonalNotes() {
  const elements = [...document.querySelectorAll("[data-note]")];
  await Promise.all(elements.map(async element => {
    const key = element.dataset.note;
    clearTimeout(noteTimers.get(key));
    try {
      await savePersonalNote(key, element.innerHTML);
    } catch (error) {
      console.error(`No se pudo guardar la nota ${key}:`, error);
    }
  }));
}

let appStarted = false;
let appUIInitialized = false;
async function startAuthenticatedApp() {
  if (appStarted || !window.miArchivoCloud?.user) return;
  appStarted = true;
  if (!appUIInitialized) {
    setupIntro();
    setupNavigation();
    setupJournal();
    setupLibrary();
    setupPhotos();
    appUIInitialized = true;
  }
  await initialize();
}
window.addEventListener("miarchivo:authenticated", startAuthenticatedApp);
window.addEventListener("miarchivo:signedout", () => {
  appStarted = false;
  entries = [];
  books = [];
  photos = [];
  currentEntry = 0;
  pendingEntryPhoto = null;
  activeBookId = null;
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && window.miArchivoCloud?.user) {
    flushPersonalNotes();
    saveCurrentEntry();
  }
});

window.addEventListener("pagehide", () => {
  if (window.miArchivoCloud?.user) {
    flushPersonalNotes();
    saveCurrentEntry();
  }
});

document.addEventListener("DOMContentLoaded", async () => {
  await window.miArchivoReady;
  await startAuthenticatedApp();
});
