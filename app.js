import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://cxncmewzrfttdrmgshcm.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_FYPzIxy7bRSv3M55H9P4dw_X7yt47-Y";

const $ = (id) => document.getElementById(id);
const registerPanel = $("register-panel");
const revealPanel = $("reveal-panel");
const closedCard = $("closed-card");
const toast = $("toast");
let supabase = null;
let toastTimer = null;
let currentCapacity = 8;
let currentCount = 0;
let capacityLocked = false;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3500);
}
function setMessage(id, message, isError = false) {
  const node = $(id);
  node.textContent = message;
  node.style.color = isError ? "#f0aaa0" : "#e8c98d";
}
function cleanName(value) { return value.trim().replace(/\s+/g, " "); }
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[ch]));
}
function updateCapacityUI() {
  $("counter").innerHTML = `${currentCount} <span>/ ${currentCapacity}</span>`;
  $("progress").style.width = `${Math.min(100, currentCount / currentCapacity * 100)}%`;
  $("capacity-input").value = currentCapacity;
  $("capacity-input").disabled = capacityLocked;
  $("capacity-button").disabled = capacityLocked;
  $("capacity-settings").classList.toggle("locked", capacityLocked);
  if (capacityLocked) {
    setMessage("capacity-message", "Le nombre de participants est verrouillé car les inscriptions ont commencé.");
  }
}
async function refreshStatus() {
  if (!supabase) return;
  const { data, error } = await supabase.rpc("get_room_status");
  if (error) {
    showToast("Impossible de charger le groupe. Réessaie dans un instant.");
    return;
  }
  currentCount = Number(data.count || 0);
  currentCapacity = Number(data.capacity || 8);
  capacityLocked = currentCount > 0 || Boolean(data.drawn);
  const names = Array.isArray(data.participants) ? data.participants : [];
  updateCapacityUI();
  $("progress-caption").textContent = data.drawn
    ? "Le tirage est terminé. Les résultats sont prêts !"
    : currentCount >= currentCapacity ? "Tout le monde est inscrit. Le tirage est en cours de finalisation…"
    : `Encore ${currentCapacity - currentCount} inscription${currentCapacity - currentCount > 1 ? "s" : ""} avant le tirage automatique.`;
  $("participants").innerHTML = names.length
    ? names.map(name => `<span class="name-chip">${escapeHtml(name)}</span>`).join("")
    : '<div class="empty-state">Les prénoms apparaîtront ici au fur et à mesure des inscriptions.</div>';

  if (data.drawn) {
    registerPanel.classList.add("hidden");
    revealPanel.classList.remove("hidden");
    closedCard.classList.remove("hidden");
  } else {
    registerPanel.classList.remove("hidden");
    revealPanel.classList.add("hidden");
    closedCard.classList.add("hidden");
  }
}

$("capacity-button").addEventListener("click", async () => {
  if (!supabase || capacityLocked) return;
  const capacity = Number($("capacity-input").value);
  if (!Number.isInteger(capacity) || capacity < 2 || capacity > 100) {
    setMessage("capacity-message", "Choisis un nombre entier entre 2 et 100.", true);
    return;
  }
  $("capacity-button").disabled = true;
  const { data, error } = await supabase.rpc("set_room_capacity", { p_capacity: capacity });
  $("capacity-button").disabled = false;
  if (error) {
    setMessage("capacity-message", "Impossible de modifier le nombre. Vérifie que personne ne s'est encore inscrit.", true);
    await refreshStatus();
    return;
  }
  currentCapacity = Number(data.capacity || capacity);
  capacityLocked = Boolean(data.locked);
  updateCapacityUI();
  setMessage("capacity-message", `Le groupe est réglé pour ${currentCapacity} participants.`);
  await refreshStatus();
});

$("register-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabase) return;
  const name = cleanName($("register-name").value);
  const pin = $("register-pin").value.trim();
  if (!name || !/^\d{4}$/.test(pin)) {
    setMessage("register-message", "Entre un prénom et un code composé de 4 chiffres.", true);
    return;
  }
  const button = $("register-button");
  button.disabled = true;
  button.textContent = "Inscription…";
  setMessage("register-message", "");
  const { data, error } = await supabase.rpc("register_participant", { p_name: name, p_pin: pin });
  button.disabled = false;
  button.innerHTML = 'Je participe <span>→</span>';
  if (error) {
    setMessage("register-message", readableError(error.message), true);
    return;
  }
  $("register-form").reset();
  if (data.drawn) {
    setMessage("register-message", "Le groupe est complet ! Le tirage a été effectué.", false);
    await refreshStatus();
    showToast("Le tirage des Tuches est prêt ! 🎁");
  } else {
    setMessage("register-message", `Inscription confirmée pour ${name}. Ton code est à garder précieusement !`, false);
    await refreshStatus();
  }
});

$("reveal-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabase) return;
  const name = cleanName($("reveal-name").value);
  const pin = $("reveal-pin").value.trim();
  if (!name || !/^\d{4}$/.test(pin)) {
    setMessage("reveal-message", "Vérifie ton prénom et ton code à 4 chiffres.", true);
    return;
  }
  const button = $("reveal-button");
  button.disabled = true;
  button.textContent = "Vérification…";
  $("result").classList.add("hidden");
  setMessage("reveal-message", "");
  const { data, error } = await supabase.rpc("get_my_draw", { p_name: name, p_pin: pin });
  button.disabled = false;
  button.innerHTML = 'Révéler mon destinataire <span>→</span>';
  if (error) {
    setMessage("reveal-message", "Une erreur est survenue. Réessaie dans un instant.", true);
    return;
  }
  if (data.status === "pending") {
    setMessage("reveal-message", "Le tirage n'est pas encore disponible.", true);
  } else if (data.status === "locked") {
    setMessage("reveal-message", "Trop de tentatives. Réessaie dans 15 minutes.", true);
  } else if (data.status !== "ok") {
    setMessage("reveal-message", "Prénom ou code incorrect. Vérifie les informations utilisées lors de ton inscription.", true);
  } else {
    $("recipient-name").textContent = data.recipient;
    $("result").classList.remove("hidden");
    $("reveal-pin").value = "";
    setMessage("reveal-message", "");
  }
});

function readableError(message) {
  if (message.includes("NAME_TAKEN")) return "Ce prénom est déjà inscrit. Vérifie avec le groupe pour éviter les doublons.";
  if (message.includes("GROUP_FULL")) return "Toutes les places sont déjà prises : le tirage est terminé.";
  if (message.includes("DRAW_ALREADY_DONE")) return "Le tirage a déjà été effectué. Utilise la partie découverte.";
  if (message.includes("INVALID_INPUT")) return "Le prénom doit contenir entre 2 et 30 caractères et le code doit avoir 4 chiffres.";
  if (message.includes("CAPACITY_NOT_SET")) return "Définis d'abord le nombre de participants.";
  return "L'inscription n'a pas fonctionné. Vérifie les informations ou réessaie.";
}

if (SUPABASE_URL.startsWith("https://") && SUPABASE_ANON_KEY.length > 20) {
  supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  refreshStatus();
  setInterval(refreshStatus, 7000);
} else {
  registerPanel.classList.remove("hidden");
  setMessage("register-message", "La connexion à la base de données doit être configurée.", true);
  $("register-button").disabled = true;
}
