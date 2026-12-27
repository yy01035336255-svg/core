/* أكاديمية مستر يوسف — سطح المكتب (Electron)
   بيفتح نفس ملفات الموقع المحلية (web/index.html) في نافذة تطبيق.
   مفيش أي نت مطلوب: الأوفلاين شغال من الملفات نفسها. */
const { app, BrowserWindow, shell, Menu } = require("electron");
const path = require("path");

const ENTRY = path.join(__dirname, "web", "index.html");

function createWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 840,
    minWidth: 360,
    minHeight: 480,
    backgroundColor: "#FDFBF2",
    title: "أكاديمية مستر يوسف",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  win.loadFile(ENTRY);

  /* أي لينك برّه التطبيق يفتح في المتصفح، مش جوه النافذة */
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://")) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });

  return win;
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
