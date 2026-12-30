// رسم الشهادة (طولية A4: 1240×1754)، مشترك بين الطالب ولوحة التحكم
const CERT = { w: 1240, h: 1754, styles: { classic: ['كلاسيكي', '#fffdf6', '#0f1d3d', '#c99a2e'], modern: ['عصري', '#ffffff', '#1e1b4b', '#4f46e5'], tech: ['برمجي', '#0f1535', '#ffffff', '#2dd4bf'] } };
async function drawCert(cv, cfg = {}, data) {
  cv.width = CERT.w; cv.height = CERT.h; const x = cv.getContext('2d'), [, bg, ink, ac] = CERT.styles[cfg.style] || CERT.styles.classic;
  await document.fonts.ready;
  const text = (t, y, size, color, weight = 700) => { x.fillStyle = color; x.font = `${weight} ${size}px 'IBM Plex Sans Arabic',Tahoma`; x.textAlign = 'center'; x.direction = 'rtl'; x.fillText(t, 620, y, 1000); };
  const color = cfg.image ? cfg.color || '#111a3a' : ink;
  if (cfg.image) { const img = new Image(); img.crossOrigin = 'anonymous'; img.src = cfg.image; await img.decode(); x.drawImage(img, 0, 0, CERT.w, CERT.h); }
  else {
    x.fillStyle = bg; x.fillRect(0, 0, CERT.w, CERT.h); x.strokeStyle = ac;
    x.lineWidth = 18; x.strokeRect(45, 45, 1150, 1664); x.lineWidth = 3; x.strokeRect(78, 78, 1084, 1598);
    x.fillStyle = ac; for (const [a, b] of [[45, 45], [1195, 45], [45, 1709], [1195, 1709]]) { x.beginPath(); x.arc(a, b, 34, 0, 7); x.fill(); }
    text('</>', 270, 110, ac); text('أكاديمية البرمجة', 370, 46, color); text('شهادة إتمام', 560, 110, color); text('تشهد الأكاديمية بأن', 700, 40, color, 400);
    text('أتم بنجاح دورة', 1000, 40, color, 400); x.fillStyle = ac; x.fillRect(320, 870, 600, 4);
    x.beginPath(); x.arc(620, 1430, 95, 0, 7); x.fill(); text('★', 1465, 100, bg);
  }
  const Y = p => CERT.h * p / 100;
  text(data.name, Y(cfg.nameY ?? 48), 76, color); text(data.course, Y(cfg.courseY ?? 63), 60, cfg.image ? color : ac); text(data.date, Y(cfg.dateY ?? 91), 34, color, 400);
}
