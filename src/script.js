const field = document.querySelector(".field");
const panel = document.querySelector(".secret-panel");
const panelCopy = document.querySelector(".secret-copy");
const panelVisual = document.querySelector(".secret-visual");
const closeButton = document.querySelector(".close-secret");
const completionToast = document.querySelector(".completion-toast");
const closeCompletionButton = document.querySelector(".close-completion");
const passwordScreen = document.querySelector(".password-screen");
const passwordForm = document.querySelector(".password-card");
const passwordInput = document.querySelector(".password-input");
const passwordError = document.querySelector(".password-error");
const introScreen = document.querySelector(".intro-screen");
const playButton = document.querySelector(".play-button");
const secretTriggers = document.querySelectorAll("[data-secret]");
const secretButtons = document.querySelectorAll(".mushroom[data-secret]");
const shopItems = document.querySelectorAll("[data-shop]");
const placementTargets = document.querySelectorAll("[data-target]");
const discoveredSecrets = new Set();
const placedSecrets = new Set();
const openedSecrets = new Set();
const closedSecrets = new Set();
const requiredSecretNames = [...new Set(Array.from(secretTriggers, (trigger) => trigger.dataset.secret))];
const mushroomSequence = ["sorry", "memory", "love", "promise", "final"];
const passwordHash = "2b562a83682df7281777905c02648a4e2be24b83715ef1b119fc91a832a86abd";
const unlockStorageKey = "my-chubby-fairy-unlocked";
let activeDrag = null;
let hasShownCompletion = false;
let currentMushroomIndex = 0;
const mushroomSpritePaths = ["pink", "blue", "green", "red"].map((color) => `assets/mushrooms/${color}/sprite.png`);

function preloadImage(src) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      if (image.decode) {
        image.decode().then(resolve).catch(resolve);
        return;
      }

      resolve();
    };
    image.onerror = resolve;
    image.src = src;
  });
}

Promise.all(mushroomSpritePaths.map(preloadImage)).then(() => {
  document.body.classList.add("mushroom-assets-ready");
});

function bytesToHex(buffer) {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hashPassword(password) {
  const encodedPassword = new TextEncoder().encode(password);
  const digest = await crypto.subtle.digest("SHA-256", encodedPassword);
  return bytesToHex(digest);
}

function unlockSite() {
  document.body.classList.remove("auth-locked");
  passwordScreen.classList.add("is-hidden");
  passwordScreen.setAttribute("aria-hidden", "true");
}

if (sessionStorage.getItem(unlockStorageKey) === "true") {
  unlockSite();
} else {
  passwordInput.focus();
}

function floatCharm(x, y, symbol = "♡") {
  const charm = document.createElement("span");
  charm.className = "floating-charm";
  charm.textContent = symbol;
  charm.style.left = `${x}px`;
  charm.style.top = `${y}px`;
  document.body.appendChild(charm);
  charm.addEventListener("animationend", () => charm.remove(), { once: true });
}

function burstCharms(sourceButton) {
  const rect = sourceButton.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const symbols = ["♡", "✦", "♡", "✧", "♡"];

  symbols.forEach((symbol, index) => {
    window.setTimeout(() => {
      const x = centerX + (index - 2) * 13;
      const y = centerY + (index % 2 === 0 ? -10 : 6);
      floatCharm(x, y, symbol);
    }, index * 35);
  });
}

function clearTargetFocus() {
  placementTargets.forEach((target) => target.classList.remove("is-current", "is-wrong"));
}

function getCurrentMushroomName() {
  return mushroomSequence[currentMushroomIndex] || null;
}

function canPlantMushroom(secretName) {
  return secretName === getCurrentMushroomName() && !placedSecrets.has(secretName);
}

function syncMushroomSequence() {
  const currentMushroom = getCurrentMushroomName();

  shopItems.forEach((item) => {
    const secretName = item.dataset.shop;
    const isPlaced = placedSecrets.has(secretName);
    const isCurrent = secretName === currentMushroom && !isPlaced;
    const isLocked = !isCurrent && !isPlaced;

    item.classList.toggle("is-sequence-current", isCurrent);
    item.classList.toggle("is-sequence-locked", isLocked);
    item.setAttribute("aria-disabled", String(!isCurrent));
    item.tabIndex = isCurrent ? 0 : -1;
  });

  placementTargets.forEach((target) => {
    const secretName = target.dataset.target;
    const isCurrent = secretName === currentMushroom && !placedSecrets.has(secretName);
    const isLocked = !isCurrent && !placedSecrets.has(secretName);

    target.classList.toggle("is-next", isCurrent);
    target.classList.toggle("is-locked", isLocked);
  });
}

function advanceMushroomSequence(secretName) {
  if (secretName !== getCurrentMushroomName() || !placedSecrets.has(secretName) || !closedSecrets.has(secretName)) {
    return;
  }

  currentMushroomIndex += 1;
  syncMushroomSequence();
}

function createDragGhost(shopItem) {
  const ghost = shopItem.cloneNode(true);
  ghost.className = "drag-ghost";
  ghost.removeAttribute("role");
  ghost.removeAttribute("tabindex");
  ghost.setAttribute("aria-hidden", "true");
  document.body.appendChild(ghost);
  return ghost;
}

function moveDragGhost(x, y) {
  if (!activeDrag) {
    return;
  }

  activeDrag.ghost.style.left = `${x}px`;
  activeDrag.ghost.style.top = `${y}px`;
}

function releaseDragCapture(shopItem, pointerId) {
  try {
    shopItem.releasePointerCapture?.(pointerId);
  } catch {
    // The pointer may already be released if the browser ended the drag outside the item.
  }
}

function findPlantTarget(x, y, secretName) {
  const target = document.querySelector(`[data-target="${secretName}"]`);

  if (!canPlantMushroom(secretName) || !target || target.classList.contains("is-filled")) {
    return null;
  }

  const rect = target.getBoundingClientRect();
  const fieldRect = field.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const distance = Math.hypot(x - centerX, y - centerY);
  const forgivingRadius = Math.min(
    220,
    Math.max(120, Math.max(rect.width, rect.height) * 1.25, Math.min(fieldRect.width, fieldRect.height) * 0.12)
  );

  return distance <= forgivingRadius ? target : null;
}

function placeMushroom(secretName) {
  if (!canPlantMushroom(secretName)) {
    return;
  }

  const mushroom = document.querySelector(`.mushroom[data-secret="${secretName}"]`);
  const shopItem = document.querySelector(`[data-shop="${secretName}"]`);
  const target = document.querySelector(`[data-target="${secretName}"]`);

  if (!mushroom || !shopItem || !target) {
    return;
  }

  placedSecrets.add(secretName);
  mushroom.classList.add("is-placed");
  shopItem.classList.add("is-placed");
  shopItem.setAttribute("aria-disabled", "true");
  target.classList.add("is-filled");
  syncMushroomSequence();
  burstCharms(mushroom);
}

function startDrag(event, shopItem) {
  const secretName = shopItem.dataset.shop;

  if (!canPlantMushroom(secretName)) {
    return;
  }

  event.preventDefault();
  shopItem.setPointerCapture?.(event.pointerId);
  clearTargetFocus();

  const target = document.querySelector(`[data-target="${secretName}"]`);
  target?.classList.add("is-current");

  activeDrag = {
    ghost: createDragGhost(shopItem),
    pointerId: event.pointerId,
    secretName,
    shopItem,
  };

  shopItem.classList.add("is-dragging");
  document.body.classList.add("is-dragging-mushroom");
  document.addEventListener("pointermove", updateDrag);
  document.addEventListener("pointerup", endDrag);
  document.addEventListener("pointercancel", cancelDrag);
  moveDragGhost(event.clientX, event.clientY);
}

function updateDrag(event) {
  if (!activeDrag || event.pointerId !== activeDrag.pointerId) {
    return;
  }

  moveDragGhost(event.clientX, event.clientY);
}

function endDrag(event) {
  if (!activeDrag || event.pointerId !== activeDrag.pointerId) {
    return;
  }

  finishDrag(findPlantTarget(event.clientX, event.clientY, activeDrag.secretName));
}

function cancelDrag(event) {
  if (!activeDrag || event.pointerId !== activeDrag.pointerId) {
    return;
  }

  finishDrag(null);
}

function finishDrag(plantTarget) {
  if (!activeDrag) {
    return;
  }

  const { ghost, secretName, shopItem } = activeDrag;

  if (plantTarget) {
    placeMushroom(secretName);
  }

  releaseDragCapture(shopItem, activeDrag.pointerId);
  ghost.remove();
  shopItem.classList.remove("is-dragging");
  document.body.classList.remove("is-dragging-mushroom");
  document.removeEventListener("pointermove", updateDrag);
  document.removeEventListener("pointerup", endDrag);
  document.removeEventListener("pointercancel", cancelDrag);
  clearTargetFocus();
  activeDrag = null;
}

function syncDiscovery(secretName, sourceButton) {
  if (!sourceButton.classList.contains("mushroom")) {
    return;
  }

  discoveredSecrets.add(secretName);

  secretButtons.forEach((button) => {
    const isCurrent = button === sourceButton;
    button.classList.toggle("is-selected", isCurrent);
    button.classList.toggle("was-opened", discoveredSecrets.has(button.dataset.secret));
  });

  shopItems.forEach((item) => {
    const matches = item.dataset.shop === secretName;
    item.classList.toggle("is-active", matches);
    item.classList.toggle("is-found", discoveredSecrets.has(item.dataset.shop));
  });
}

function maybeShowCompletion() {
  const hasFinishedEveryNote = requiredSecretNames.every(
    (secretName) => openedSecrets.has(secretName) && closedSecrets.has(secretName)
  );

  if (!hasShownCompletion && hasFinishedEveryNote) {
    hasShownCompletion = true;
    completionToast.classList.add("is-visible");
    completionToast.setAttribute("aria-hidden", "false");
  }
}

function openSecret(secretName, sourceButton) {
  const template = document.querySelector(`#secret-${secretName}`);

  if (!template) {
    return;
  }

  panelCopy.replaceChildren(template.content.cloneNode(true));
  panel.dataset.secret = secretName;
  panel.setAttribute("aria-hidden", "false");
  panel.classList.add("is-open");
  openedSecrets.add(secretName);
  panelVisual.classList.remove("is-twinkling");
  window.requestAnimationFrame(() => panelVisual.classList.add("is-twinkling"));

  syncDiscovery(secretName, sourceButton);
}

function closeSecret() {
  if (!panel.classList.contains("is-open")) {
    return false;
  }

  const secretName = panel.dataset.secret;

  panel.classList.remove("is-open");
  panel.setAttribute("aria-hidden", "true");

  if (secretName && openedSecrets.has(secretName)) {
    closedSecrets.add(secretName);
  }

  advanceMushroomSequence(secretName);
  maybeShowCompletion();
  return true;
}

secretTriggers.forEach((button) => {
  button.addEventListener("click", (event) => {
    if (button.classList.contains("mushroom") && !button.classList.contains("is-placed")) {
      return;
    }

    openSecret(button.dataset.secret, button);
    burstCharms(button);
  });
});

shopItems.forEach((shopItem) => {
  shopItem.addEventListener("pointerdown", (event) => startDrag(event, shopItem));
  shopItem.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }

    event.preventDefault();
    placeMushroom(shopItem.dataset.shop);
  });
});

syncMushroomSequence();

closeButton.addEventListener("click", closeSecret);
closeCompletionButton.addEventListener("click", () => {
  completionToast.classList.remove("is-visible");
  completionToast.setAttribute("aria-hidden", "true");
});

passwordForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  passwordError.textContent = "";

  const enteredHash = await hashPassword(passwordInput.value.trim());

  if (enteredHash !== passwordHash) {
    passwordError.textContent = "Not yet, try the hint.";
    passwordInput.select();
    return;
  }

  sessionStorage.setItem(unlockStorageKey, "true");
  unlockSite();
  playButton.focus();
});

playButton.addEventListener("click", () => {
  introScreen.classList.add("is-hidden");
  introScreen.setAttribute("aria-hidden", "true");
  document.querySelector(".shop-item.is-sequence-current")?.focus();
});

field.addEventListener("pointermove", (event) => {
  const rect = field.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width - 0.5) * 10;
  const y = ((event.clientY - rect.top) / rect.height - 0.5) * 10;
  field.style.setProperty("--look-x", `${x}px`);
  field.style.setProperty("--look-y", `${y}px`);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!closeSecret()) {
      completionToast.classList.remove("is-visible");
      completionToast.setAttribute("aria-hidden", "true");
    }
  }
});
