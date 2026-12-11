let createClient = null;
const SUPABASE_LIBRARY_URL = "https://esm.sh/@supabase/supabase-js@2";

/*
  Configuración:
  1. Copiá la URL del proyecto y la clave publicable desde Supabase.
  2. Pegalas abajo. Nunca uses la clave service_role en el navegador.
*/
const SUPABASE_URL = "https://kfgpsyqvbhnyjmjrgnjf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_hZgLsToxVTBPB-zwFU4OfA_nQLL-vxT";
const PHOTO_BUCKET = "private-memories";

const configured = SUPABASE_URL.startsWith("https://") &&
  !SUPABASE_URL.includes("PEGAR_") &&
  SUPABASE_ANON_KEY.length > 20 &&
  !SUPABASE_ANON_KEY.includes("PEGAR_");

let client = null;
let currentUser = null;
let recoveryMode = false;
const storagePaths = new Map();
const localId = (table, id) => `${table}:${id}`;

function message(text) {
  const el = document.getElementById("authMessage");
  if (el) el.textContent = text || "";
}
function setAuthMode(mode) {
  const register = mode === "register";
  document.getElementById("authTitle").innerHTML = register
    ? "Creá tu <em>espacio.</em>" : "Entrá a <em>Mi archivo.</em>";
  document.getElementById("authDescription").textContent = register
    ? "Hacé tu cuenta y empezá a guardar tus cosas." 
    : "Iniciá sesión para encontrar todas tus cosas guardadas.";
  document.getElementById("nameField").hidden = !register;
  document.getElementById("authName").required = register;
  document.getElementById("authPassword").autocomplete = register ? "new-password" : "current-password";
  document.getElementById("authSubmit").textContent = register ? "Crear mi cuenta" : "Iniciar sesión";
  document.getElementById("authSwitch").textContent = register
    ? "¿Ya tenés cuenta? Iniciá sesión" : "¿No tenés cuenta? Registrate";
  document.getElementById("forgotPassword").hidden = register;
  document.getElementById("loginForm").dataset.mode = mode;
  message("");
}
function showApp() {
  document.getElementById("authGate").hidden = true;
  document.getElementById("siteShell").classList.add("open");
  document.getElementById("siteShell").setAttribute("aria-hidden", "false");
  const intro = document.getElementById("intro");
  if (intro) intro.style.display = "none";
  const logout = document.getElementById("logoutButton");
  if (logout) logout.hidden = false;
}
function showAuth() {
  document.getElementById("authGate").hidden = false;
  document.getElementById("siteShell").classList.remove("open");
  document.getElementById("siteShell").setAttribute("aria-hidden", "true");
  const logout = document.getElementById("logoutButton");
  if (logout) logout.hidden = true;
}
function requireConfigured() {
  if (!configured) throw new Error("Falta configurar Supabase. Abrí cloud.js y completá la URL y la clave publicable.");
}
async function signedImage(path) {
  if (!path || !client) return null;
  const { data, error } = await client.storage.from(PHOTO_BUCKET).createSignedUrl(path, 60 * 60);
  if (error) throw error;
  return data.signedUrl;
}
async function uploadImage(id, dataUrl, oldPath) {
  if (!dataUrl || !dataUrl.startsWith("data:")) return oldPath || null;
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  const extension = (blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
  const path = `${currentUser.id}/${id}-${crypto.randomUUID()}.${extension}`;
  const { error } = await client.storage.from(PHOTO_BUCKET).upload(path, blob, {
    contentType: blob.type || "image/jpeg", upsert: false
  });
  if (error) throw error;
  if (oldPath) await client.storage.from(PHOTO_BUCKET).remove([oldPath]);
  return path;
}
async function loadRows(table) {
  requireConfigured();
  if (!currentUser) throw new Error("Iniciá sesión para cargar tus datos.");
  if (table === "entries") {
    const { data, error } = await client.from("journal_pages").select("*")
      .eq("user_id", currentUser.id).order("page_number", { ascending: false });
    if (error) throw error;
    return Promise.all((data || []).map(async row => {
      storagePaths.set(localId("entries", row.id), row.photo_path);
      return {
        id: row.id, pageNumber: row.page_number, date: row.page_date,
        title: row.title || "", body: row.body || "",
        photo: await signedImage(row.photo_path), _photoPath: row.photo_path,
        createdAt: row.created_at, updatedAt: row.updated_at
      };
    }));
  }
  if (table === "books") {
    const { data, error } = await client.from("books").select("*")
      .eq("user_id", currentUser.id).order("created_at", { ascending: false });
    if (error) throw error;
    return Promise.all((data || []).map(async row => {
      storagePaths.set(localId("books", row.id), row.cover_path);
      return {
        id: row.id, name: row.name, author: row.author, genre: row.genre,
        opinion: row.opinion, notes: row.notes || "", quote: row.quote, rating: row.rating,
        status: row.status, cover: await signedImage(row.cover_path),
        _coverPath: row.cover_path, createdAt: row.created_at
      };
    }));
  }
  if (table === "photos") {
    const { data, error } = await client.from("photos").select("*")
      .eq("user_id", currentUser.id).order("created_at", { ascending: false });
    if (error) throw error;
    return Promise.all((data || []).map(async row => {
      storagePaths.set(localId("photos", row.id), row.storage_path);
      return {
        id: row.id, image: await signedImage(row.storage_path),
        _storagePath: row.storage_path, title: row.title,
        description: row.description, date: row.photo_date,
        createdAt: row.created_at
      };
    }));
  }
  return [];
}
async function saveRow(table, value) {
  requireConfigured();
  if (!currentUser) throw new Error("Iniciá sesión para guardar tus datos.");
  const now = new Date().toISOString();
  if (table === "entries") {
    const oldPath = value._photoPath || storagePaths.get(localId(table, value.id)) || null;
    let path = oldPath;
    if (value.photo?.startsWith("data:")) path = await uploadImage(value.id, value.photo, oldPath);
    else if (!value.photo && oldPath) {
      await client.storage.from(PHOTO_BUCKET).remove([oldPath]);
      path = null;
    }
    const row = {
      id: value.id, user_id: currentUser.id,
      page_number: Number(value.pageNumber) || 1,
      page_date: value.date || new Date().toISOString().slice(0, 10),
      title: value.title || "", body: value.body || "",
      photo_path: path, updated_at: now
    };
    const { error } = await client.from("journal_pages").upsert(row, { onConflict: "id" });
    if (error) throw error;
    value._photoPath = path;
    value.photo = path ? await signedImage(path) : null;
    storagePaths.set(localId(table, value.id), path);
    return value;
  }
  if (table === "books") {
    const oldPath = value._coverPath || storagePaths.get(localId(table, value.id)) || null;
    const path = value.cover?.startsWith("data:") ? await uploadImage(value.id, value.cover, oldPath) : oldPath;
    const row = {
      id: value.id, user_id: currentUser.id, name: value.name,
      author: value.author || "", genre: value.genre || "",
      opinion: value.opinion || "", notes: value.notes || "", quote: value.quote || "",
      rating: value.rating ? Number(value.rating) : null,
      status: value.status || "Quiero leerlo", cover_path: path
    };
    const { error } = await client.from("books").upsert(row, { onConflict: "id" });
    if (error) throw error;
    value._coverPath = path;
    value.cover = path ? await signedImage(path) : null;
    storagePaths.set(localId(table, value.id), path);
    return value;
  }
  if (table === "photos") {
    const oldPath = value._storagePath || storagePaths.get(localId(table, value.id)) || null;
    const path = value.image?.startsWith("data:") ? await uploadImage(value.id, value.image, oldPath) : oldPath;
    if (!path) throw new Error("No se encontró la imagen para guardar.");
    const row = {
      id: value.id, user_id: currentUser.id, storage_path: path,
      title: value.title || "", description: value.description || "",
      photo_date: value.date || new Date().toISOString().slice(0, 10)
    };
    const { error } = await client.from("photos").upsert(row, { onConflict: "id" });
    if (error) throw error;
    value._storagePath = path;
    value.image = await signedImage(path);
    storagePaths.set(localId(table, value.id), path);
    return value;
  }
}
async function deleteRow(table, id) {
  requireConfigured();
  if (!currentUser) throw new Error("Iniciá sesión.");
  const tableName = { entries: "journal_pages", books: "books", photos: "photos" }[table];
  const path = storagePaths.get(localId(table, id));
  const { error } = await client.from(tableName).delete().eq("id", id).eq("user_id", currentUser.id);
  if (error) throw error;
  if (path) await client.storage.from(PHOTO_BUCKET).remove([path]);
  storagePaths.delete(localId(table, id));
}
async function loadNotes() {
  requireConfigured();
  if (!currentUser) throw new Error("Iniciá sesión para cargar tus notas.");
  const { data, error } = await client.from("personal_notes").select("note_key,content")
    .eq("user_id", currentUser.id);
  if (error) throw error;
  return Object.fromEntries((data || []).map(row => [row.note_key, row.content]));
}
async function saveNote(key, content) {
  requireConfigured();
  if (!currentUser) throw new Error("Tu sesión terminó. Iniciá sesión nuevamente para guardar.");
  const { error } = await client.from("personal_notes").upsert({
    user_id: currentUser.id,
    note_key: String(key),
    content: String(content ?? ""),
    updated_at: new Date().toISOString()
  }, { onConflict: "user_id,note_key" });
  if (error) throw error;
}
async function handleAuth(event) {
  event.preventDefault();
  const mode = document.getElementById("loginForm").dataset.mode || "login";
  const email = document.getElementById("authEmail").value.trim();
  const password = document.getElementById("authPassword").value;
  const submit = document.getElementById("authSubmit");
  submit.disabled = true;
  message("Un segundo...");
  try {
    requireConfigured();
    if (mode === "register") {
      const name = document.getElementById("authName").value.trim();
      const { data, error } = await client.auth.signUp({
        email, password, options: { data: { display_name: name } }
      });
      if (error) throw error;
      if (!data.session) {
        message("¡Cuenta creada! Revisá tu correo para confirmar el registro y después iniciá sesión.");
      } else {
        currentUser = data.user;
        showApp();
        window.dispatchEvent(new CustomEvent("miarchivo:authenticated"));
      }
    } else {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      currentUser = data.user;
      showApp();
      window.dispatchEvent(new CustomEvent("miarchivo:authenticated"));
    }
  } catch (error) {
    message(error.message || "No se pudo completar la operación.");
  } finally {
    submit.disabled = false;
  }
}
async function boot() {
  const form = document.getElementById("loginForm");
  document.getElementById("authSwitch").addEventListener("click", () => {
    setAuthMode(form.dataset.mode === "register" ? "login" : "register");
  });
  form.addEventListener("submit", handleAuth);

  const recoveryForm = document.getElementById("recoveryForm");
  recoveryForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = document.getElementById("newPassword").value;
    const confirmation = document.getElementById("confirmPassword").value;
    const submit = document.getElementById("recoverySubmit");
    try {
      requireConfigured();
      if (password.length < 8) throw new Error("La contraseña debe tener al menos 8 caracteres.");
      if (password !== confirmation) throw new Error("Las contraseñas no coinciden.");
      submit.disabled = true;
      const { error } = await client.auth.updateUser({ password });
      if (error) throw error;
      recoveryMode = false;
      recoveryForm.hidden = true;
      form.hidden = false;
      document.getElementById("authTitle").innerHTML = "Contraseña <em>actualizada.</em>";
      document.getElementById("authDescription").textContent = "Ya podés iniciar sesión con tu nueva contraseña.";
      document.getElementById("authSwitch").hidden = false;
      document.getElementById("forgotPassword").hidden = false;
      recoveryForm.reset();
      await client.auth.signOut();
      currentUser = null;
      showAuth();
      message("Tu contraseña se cambió correctamente. Iniciá sesión.");
    } catch (error) {
      message(error.message || "No se pudo cambiar la contraseña.");
    } finally {
      submit.disabled = false;
    }
  });

  document.getElementById("forgotPassword").addEventListener("click", async () => {
    try {
      requireConfigured();
      const email = document.getElementById("authEmail").value.trim();
      if (!email) throw new Error("Escribí tu correo electrónico primero.");
      // Usa la dirección exacta de esta página. Funciona tanto en GitHub Pages
      // (incluyendo el nombre del repositorio) como en un servidor local.
      const redirectTo = `${location.origin}${location.pathname}`;
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo
      });
      if (error) throw error;
      message("Te enviamos un correo con los pasos para recuperar tu contraseña.");
    } catch (error) { message(error.message); }
  });
  document.getElementById("logoutButton").addEventListener("click", async () => {
    if (!confirm("¿Querés cerrar sesión?")) return;
    await client.auth.signOut();
    currentUser = null;
    showAuth();
    window.dispatchEvent(new CustomEvent("miarchivo:signedout"));
  });
  setAuthMode("login");
  if (!configured) {
    message("Primero configurá la URL y la clave publicable en cloud.js. Después recargá esta página.");
    return;
  }
  try {
    ({ createClient } = await import(SUPABASE_LIBRARY_URL));
  } catch (error) {
    message("No se pudo cargar la librería de Supabase. Revisá tu conexión a internet y volvé a cargar la página.");
    console.error("Error cargando Supabase:", error);
    return;
  }
  client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  // Supabase activa PASSWORD_RECOVERY al volver desde el enlace del correo.
  client.auth.onAuthStateChange((event) => {
    if (event === "PASSWORD_RECOVERY") {
      recoveryMode = true;
      currentUser = null;
      document.getElementById("loginForm").hidden = true;
      document.getElementById("recoveryForm").hidden = false;
      document.getElementById("authSwitch").hidden = true;
      document.getElementById("forgotPassword").hidden = true;
      document.getElementById("authTitle").innerHTML = "Elegí tu <em>nueva contraseña.</em>";
      document.getElementById("authDescription").textContent = "Creá una contraseña nueva para volver a entrar a Mi archivo.";
      showAuth();
      message("El enlace es válido. Ahora elegí tu nueva contraseña.");
    }
  });

  const { data, error } = await client.auth.getSession();
  if (error) message(error.message);
  currentUser = data?.session?.user || null;
  if (currentUser && !recoveryMode) {
    showApp();
    window.dispatchEvent(new CustomEvent("miarchivo:authenticated"));
  } else {
    showAuth();
  }
}
const ready = boot();
window.miArchivoReady = ready;
window.miArchivoCloud = {
  getAll: loadRows, put: saveRow, remove: deleteRow,
  loadNotes, saveNote,
  get user() { return currentUser; },
  get configured() { return configured; }
};
