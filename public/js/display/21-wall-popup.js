// Wall popup: a camera or a photo on top of whatever the wall shows, for a while, then gone. Sent by Home Assistant (POST /api/automation/show) or by one of its
// rules (a doorbell, a motion sensor): the server's 'popup' screen command lands here (src/automation-api.js showPopup). A tap closes it sooner.
//   { camera: id, seconds }  the camera's live view, the same one a tap on a Camera widget opens
//   { photoFile, title, seconds }  a photo from the library, full screen, with its caption
let _wallPopupTimer = null, _wallPopupCam = '';
function wallPopupClear() {
  if (_wallPopupTimer) { clearTimeout(_wallPopupTimer); _wallPopupTimer = null; }
  if (_wallPopupCam) { _wallPopupCam = ''; try { closeCameraOverlay(); } catch (e) { /* already closed */ } }
  const el = document.getElementById('wall-popup');
  if (el) el.remove();
}
async function wallPopup(d) {
  wallPopupClear();
  const seconds = Math.max(5, Math.min(600, Number(d && d.seconds) || 30));
  if (d && d.camera != null && d.camera !== '') {
    if (!(state.cameras || []).some((c) => String(c.id) === String(d.camera))) { try { await fetchCameras(); } catch (e) { /* the list stays as it was */ } }
    openCameraOverlay(d.camera);
    const ov = document.getElementById('camera-overlay');
    if (!ov || ov.style.display !== 'flex') return;                      // that camera is not set up on this screen
    _wallPopupCam = String(d.camera);
  } else if (d && d.photoFile) {
    const el = document.createElement('div');
    el.id = 'wall-popup';
    el.innerHTML = '<img alt=""><div class="wp-title"></div>';
    el.querySelector('img').src = '/uploads/' + encodeURIComponent(d.photoFile);
    el.querySelector('.wp-title').textContent = d.title || '';
    el.querySelector('.wp-title').hidden = !d.title;
    el.addEventListener('click', wallPopupClear);
    (document.getElementById('rotate-wrap') || document.body).appendChild(el);   // inside the turning wrapper, so a rotated screen shows it upright
  } else return;
  _wallPopupTimer = setTimeout(wallPopupClear, seconds * 1000);
}
window.wallPopup = wallPopup;
window.wallPopupClear = wallPopupClear;
