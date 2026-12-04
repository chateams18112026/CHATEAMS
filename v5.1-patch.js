(async function initChateamsV51() {
  let cfg = {};
  try {
    const res = await fetch('./chateams-config.json');
    cfg = await res.json();
  } catch (e) {
    console.warn('Config fallback active');
  }

  const style = document.createElement('style');
  style.textContent = `
    #call-screen, #incoming-call-screen {
      position: fixed !important; inset: 0 !important;
      width: 100vw !important; height: 100dvh !important;
      max-width: none !important; max-height: none !important;
      border-radius: 0 !important; margin: 0 !important;
      padding: calc(env(safe-area-inset-top) + 20px) 20px calc(env(safe-area-inset-bottom) + 24px) !important;
      background: ${cfg?.callScreen?.gradient || 'linear-gradient(155deg, #0f172a 0%, #3b0764 48%, #be185d 100%)'} !important;
      display: flex; flex-direction: column; justify-content: space-between;
      z-index: 99999 !important;
    }
    .call-avatar-stage {
      flex: 1; display: flex; align-items: center; justify-content: center;
      gap: 28px; background: transparent !important; border: none !important; box-shadow: none !important;
    }
    @keyframes ctFloat { 0% { transform: translateY(0) scale(1); } 100% { transform: translateY(-10px) scale(1.04); } }
    .call-avatar-stage img {
      width: 128px; height: 128px; border-radius: 50%; object-fit: cover;
      border: 3px solid rgba(255,255,255,.35); box-shadow: 0 18px 40px rgba(0,0,0,.45);
      animation: ctFloat 2.2s ease-in-out infinite alternate;
    }
  `;
  document.head.appendChild(style);

  if (cfg?.splash?.enabled !== false && !document.getElementById('pixar-splash')) {
    const sp = document.createElement('div');
    sp.id = 'pixar-splash';
    sp.style.cssText = `position:fixed;inset:0;z-index:100000;background:${cfg?.splash?.gradient || 'linear-gradient(135deg,#4f46e5,#9333ea,#ec4899)'};display:flex;flex-direction:column;align-items:center;justify-content:center;transition:opacity .45s ease;`;
    sp.innerHTML = `
      <img src="${cfg?.splash?.avatar || './avatars/m1.jpg'}" onerror="this.style.display='none'" style="width:148px;height:148px;border-radius:50%;object-fit:cover;border:4px solid rgba(255,255,255,.4);box-shadow:0 24px 60px rgba(0,0,0,.4);animation:ctFloat 1.2s ease-in-out infinite alternate;" />
      <h1 style="color:#fff;font-size:30px;font-weight:900;margin:18px 0 4px;letter-spacing:2px;font-family:sans-serif;">${cfg?.splash?.title || 'CHATEAMS'}</h1>
      <p style="color:rgba(255,255,255,.85);font-size:13px;margin:0;">${cfg?.splash?.subtitle || '3D Live Connect'} · v5.1.0</p>
    `;
    document.body.prepend(sp);
    setTimeout(() => {
      sp.style.opacity = '0';
      setTimeout(() => sp.remove(), 450);
    }, cfg?.splash?.durationMs || 1800);
  }

  window.addEventListener('error', (e) => {
    if (e.target && e.target.tagName === 'IMG' && !e.target.dataset.fixed) {
      e.target.dataset.fixed = '1';
      e.target.src = './avatars/m1.jpg';
    }
  }, true);
})();
