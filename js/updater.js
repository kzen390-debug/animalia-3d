// Animalia 3D — Cloudflare Workers Native In-App Updater (Android + Web)
(function initAnimaliaUpdater() {
  const APP_VERSION = '1.0.64';
  const APP_VERSION_CODE = 61;
  const UPDATER_URL = 'https://animalia-3d-updater.kaelbuilds-apps.workers.dev/version';

  let latestManifest = null;
  let checking = false;
  let downloading = false;

  function isNativeAndroid() {
    try {
      return !!(window.Capacitor && (
        (typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()) ||
        (window.Capacitor.Plugins && window.Capacitor.Plugins.AppUpdater)
      ));
    } catch (_) {
      return false;
    }
  }

  function setStatus(text, isUpdate) {
    const el = document.getElementById('menu-update-status');
    if (el) {
      el.textContent = text;
      el.style.color = isUpdate ? '#15803d' : '#6b7280';
    }
  }

  function setProgress(pct, label) {
    const wrap = document.getElementById('update-progress-wrap');
    const bar = document.getElementById('update-progress-bar');
    const lbl = document.getElementById('update-progress-label');
    if (wrap) wrap.classList.remove('hidden');
    if (bar) bar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    if (lbl) lbl.textContent = label || `Downloading update... ${Math.round(pct)}%`;
  }

  async function startInAppUpdate(manifest) {
    if (downloading) return;
    const apkUrl = manifest.apkUrl || 'https://animalia-3d-updater.kaelbuilds-apps.workers.dev/download';
    const dlBtn = document.getElementById('btn-update-download');
    const nativeUpdater = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AppUpdater;

    if (nativeUpdater && typeof nativeUpdater.downloadAndInstall === 'function') {
      downloading = true;
      if (dlBtn) { dlBtn.disabled = true; dlBtn.textContent = 'Updating...'; }
      setProgress(2, 'Connecting to Cloudflare update server...');
      let listener = null;
      try {
        if (typeof nativeUpdater.addListener === 'function') {
          listener = await nativeUpdater.addListener('downloadProgress', (ev) => {
            const p = ev && typeof ev.progress === 'number' ? ev.progress : 0;
            setProgress(p, p >= 100 ? 'Opening Android installer...' : `Downloading APK in app... ${p}%`);
          });
        }
        const res = await nativeUpdater.downloadAndInstall({ url: apkUrl, version: manifest.version || 'latest' });
        if (res && res.needsPermission) {
          setProgress(0, 'Allow "Install unknown apps" for Animalia 3D, then tap Update Now again.');
        } else {
          setProgress(100, 'Installer opened! Tap Update to finish.');
        }
      } catch (err) {
        const msg = (err && err.message) ? err.message : 'Network error';
        setProgress(0, `In-app update failed (${msg}). Tap Update Now to retry.`);
      } finally {
        if (listener && typeof listener.remove === 'function') listener.remove();
        downloading = false;
        if (dlBtn) { dlBtn.disabled = false; dlBtn.textContent = 'Update Now'; }
      }
    } else if (!isNativeAndroid()) {
      // Web browser fallback only (never opens browser when running inside the Android APK!)
      window.open(apkUrl, '_blank', 'noopener');
    } else {
      setProgress(0, 'Native updater unavailable in this build. Please install v1.0.43 APK once.');
    }
  }

  function showUpdateModal(manifest) {
    const modal = document.getElementById('update-modal');
    if (!modal) return;
    const verEl = document.getElementById('update-version-text');
    const notesEl = document.getElementById('update-notes-text');
    const dlBtn = document.getElementById('btn-update-download');
    const wrap = document.getElementById('update-progress-wrap');
    if (wrap) wrap.classList.add('hidden');
    if (verEl) verEl.textContent = `v${APP_VERSION} → v${manifest.version}`;
    if (notesEl) notesEl.textContent = manifest.notes || 'New improvements and fixes are ready!';
    if (dlBtn) dlBtn.onclick = () => startInAppUpdate(manifest);
    modal.classList.add('open');
  }

  async function checkForUpdates(manual = false) {
    if (checking) return;
    checking = true;
    if (manual) setStatus('Checking Cloudflare...', false);
    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 7000) : null;
      const res = await fetch(`${UPDATER_URL}?t=${Date.now()}`, {
        cache: 'no-store',
        signal: controller ? controller.signal : undefined
      });
      if (timer) clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      latestManifest = data;
      const remoteCode = parseInt(data.versionCode, 10) || 0;
      if (remoteCode > APP_VERSION_CODE) {
        setStatus(`Update v${data.version} ready`, true);
        showUpdateModal(data);
      } else {
        setStatus(`Up to date (v${APP_VERSION})`, false);
        if (manual && typeof showToast === 'function') {
          showToast(`Animalia 3D is up to date (v${APP_VERSION})`);
        }
      }
    } catch (err) {
      setStatus(`v${APP_VERSION} (offline)`, false);
      if (manual && typeof showToast === 'function') {
        showToast('Could not reach update server');
      }
    } finally {
      checking = false;
    }
  }

  window.ANIMALIA_UPDATER = {
    version: APP_VERSION,
    versionCode: APP_VERSION_CODE,
    endpoint: UPDATER_URL,
    check: checkForUpdates,
    install: startInAppUpdate,
    getLatest: () => latestManifest
  };

  function wireUI() {
    const verBadge = document.getElementById('menu-version-badge');
    if (verBadge) verBadge.textContent = `v${APP_VERSION}`;
    const btnCheck = document.getElementById('btn-menu-check-update');
    if (btnCheck) btnCheck.addEventListener('click', () => checkForUpdates(true));
    const modal = document.getElementById('update-modal');
    const btnLater = document.getElementById('btn-update-later');
    if (btnLater && modal) btnLater.addEventListener('click', () => { if (!downloading) modal.classList.remove('open'); });
    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal && !downloading) modal.classList.remove('open');
      });
    }
    setTimeout(() => checkForUpdates(false), 3000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireUI);
  } else {
    wireUI();
  }
})();
