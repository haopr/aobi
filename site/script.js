const speech = document.querySelector(".speech");
const closeButton = document.querySelector(".dialog-close");
const dialog = document.querySelector(".dialog");
const dialogText = document.querySelector(".dialog-text");
const brandLogo = document.querySelector(".brand-logo");
const primaryButton = document.querySelector("[data-dialog-primary]");
const secondaryButton = document.querySelector("[data-dialog-secondary]");
const primaryLabel = document.querySelector("[data-dialog-primary-label]");
const secondaryLabel = document.querySelector("[data-dialog-secondary-label]");
const mapButton = document.querySelector("[data-open-map]");

const WELCOME_TEXT =
  "《奥比岛仓库》由玩家 @极限的哥哥 发起，并由所有热爱奥比岛的玩家共同维护。仓库中的所有内容均来自互联网公开信息。本仓库将永久保存有关“奥比岛”的一切，无论何时，小奥比们都可以来到仓库重温岛上的快乐时光。";
const MAP_TEXT = "惊喜筹备中，敬请期待！\n请关注小红书 @极限的哥哥";
const XHS_URL = "https://www.xiaohongshu.com/user/profile/6196249f000000002102ada2";

let speechTimer;
let dialogMode = "welcome";
let welcomeDismissed = false;

const showSpeech = (message) => {
  speech.textContent = message;
  speech.classList.add("is-visible");
  clearTimeout(speechTimer);
  speechTimer = setTimeout(() => {
    speech.classList.remove("is-visible");
  }, 2600);
};

const hideSpeech = () => {
  speech.classList.remove("is-visible");
  clearTimeout(speechTimer);
};

const setDialogMode = (mode) => {
  dialogMode = mode;
  hideSpeech();
  dialog.classList.toggle("is-map", mode === "map");
  if (mode === "map") {
    dialogText.textContent = MAP_TEXT;
    primaryLabel.textContent = "知道了";
    secondaryLabel.textContent = "马上关注";
    dialog.setAttribute("aria-label", "地图筹备提示框");
    return;
  }
  dialogText.textContent = WELCOME_TEXT;
  primaryLabel.textContent = "知道了";
  secondaryLabel.textContent = "立即前往";
  dialog.setAttribute("aria-label", "奥比岛仓库提示框");
};

const showDialog = () => {
  dialog.hidden = false;
  dialog.classList.remove("is-dismissed");
};

const hideDialog = () => {
  dialog.classList.add("is-dismissed");
  dialog.addEventListener(
    "transitionend",
    () => {
      if (dialog.classList.contains("is-dismissed")) {
        dialog.hidden = true;
      }
    },
    { once: true }
  );
};

const dismissWelcome = () => {
  welcomeDismissed = true;
  hideDialog();
  document.body.classList.add("is-home-ready");
  brandLogo.src = "logo-2.svg";
};

const closeMapDialog = () => {
  if (!welcomeDismissed) {
    setDialogMode("welcome");
    showDialog();
    return;
  }
  hideDialog();
};

const shouldRotateMobile = () => {
  const width = window.innerWidth;
  const height = window.innerHeight;
  return Math.min(width, height) <= 700 && height > width;
};

const updateMobileRotation = () => {
  document.documentElement.classList.toggle("is-mobile-rotated", shouldRotateMobile());
};

closeButton.addEventListener("click", () => {
  if (dialogMode === "map") {
    closeMapDialog();
    return;
  }
  showSpeech("不可关闭，W阿姨会一直盯着你一直盯着你一直盯着你一直盯着你……");
});

primaryButton.addEventListener("click", (event) => {
  event.currentTarget.animate(
    [{ transform: "translateY(3px) scale(.96)" }, { transform: "translateY(0) scale(1)" }],
    { duration: 180, easing: "ease-out" }
  );
  if (dialogMode === "map") {
    closeMapDialog();
    return;
  }
  dismissWelcome();
});

secondaryButton.addEventListener("click", () => {
  if (dialogMode === "map") {
    window.location.href = XHS_URL;
    return;
  }
  window.location.href = "/aobi/wiki/";
});

mapButton.addEventListener("click", () => {
  setDialogMode("map");
  showDialog();
});

updateMobileRotation();
window.addEventListener("resize", updateMobileRotation);
window.addEventListener("orientationchange", updateMobileRotation);
