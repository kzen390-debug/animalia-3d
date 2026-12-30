// Animalia 3D — Cloudflare Workers In-App Updater
(function initAnimaliaUpdater() {
  const APP_VERSION = '1.0.24';
  const APP_VERSION_CODE = 24;
  const UPDATER_URL = 'https://animalia-3d-updater.kaelbuilds-apps.workers.dev/version';

  let latestManifest = null;
  let checking = false;

  function setStatus(text, isUpdate) {
    const el = document.getElementById('menu-update-status');
    if (el) {
      el.textContent = text;
      el.style.color = isUpdate ? '#15803d' : '#6b7280';
    }
  }

  function showUpdateModal(manifest) {
    const modal = document.getElementById('update-modal');
    if (!modal) return;
    const verEl = document.getElementById('update-version-text');
    const notesEl = document.getElementById('update-notes-text');
    const dlBtn = document.getElementById('btn-update-download');
    if (verEl) verEl.textContent = `v${APP_VERSION} → v${manifest.version}`;
    if (notesEl) notesEl.textContent = manifest.notes || 'New improvements and bug fixes are ready!';
    if (dlBtn) {
      dlBtn.onclick = () => {
        const url = manifest.apkUrl || 'https://animalia-3d-updater.kaelbuilds-apps.workers.dev/download';
        window.open(url, '_blank', 'noopener');
      };
    }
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
    getLatest: () => latestManifest
  };

  function wireUI() {
    const verBadge = document.getElementById('menu-version-badge');
    if (verBadge) verBadge.textContent = `v${APP_VERSION}`;
    const btnCheck = document.getElementById('btn-menu-check-update');
    if (btnCheck) btnCheck.addEventListener('click', () => checkForUpdates(true));
    const modal = document.getElementById('update-modal');
    const btnLater = document.getElementById('btn-update-later');
    if (btnLater && modal) {
      btnLater.addEventListener('click', () => modal.classList.remove('open'));
    }
    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.classList.remove('open');
      });
    }
    // Silent non-blocking update check shortly after game boot
    setTimeout(() => checkForUpdates(false), 3200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireUI);
  } else {
    wireUI();
  }
})();
