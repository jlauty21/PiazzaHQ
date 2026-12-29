// Live video of an ordinary camera (an RTSP / ONVIF / MJPEG address), played by the vendored go2rtc <video-stream> element. Used by the wall's big camera view and by the /tablet page.
//
//   phqCamStop(el)            really hang up a <video-stream>. Ours run with `background` on, so taking one out of the page does NOT end its stream: it would go on receiving and decoding.
//   phqCamTestText(out, r)   what the Test button in the settings (app and wall) says
//   phqCamBig(box, cam, cb)   the big view. Plays the camera's normal picture in `box` at once. When the camera has a second, sharper address for full screen (cam.hd_set), that one starts
//                             out of sight and takes over as soon as it has a picture; if it has none after 20 s (a wrong address, or a format this browser cannot play, H.265 often is
//                             one) it is dropped and the normal picture stays. cb() runs whenever there is a new <video> to set up (sound, controls). Returns { stop() }.
const PHQ_CAM_HD_WAIT = 20000;
function phqCamStop(el) {
  if (!el) return;
  try { el.wsURL = ''; clearTimeout(el.reconnectTID); el.reconnectTID = 0; if (el.video) el.ondisconnect(); } catch { /* it never started */ }
}
// A picture is on show: video that plays, or the still-by-still kind (MJPEG), which arrives as the poster.
function phqCamHasPicture(el) {
  const v = el && el.video;
  return !!v && ((v.readyState >= 2 && v.videoWidth > 0) || String(v.poster || '').startsWith('data:'));
}
function phqCamBig(box, cam, cb) {
  const base = `/api/camera/${encodeURIComponent(cam.id)}`;
  const make = (query) => {
    const vs = document.createElement('video-stream');
    vs.background = true; vs.media = 'video,audio'; vs.mode = 'webrtc,mse,mjpeg';
    box.appendChild(vs);
    vs.src = base + '/ws' + query;
    return vs;
  };
  const tell = () => { try { if (cb) cb(); } catch { /* the caller's own trouble */ } };
  const quiet = (vs) => { if (vs.video) { vs.video.controls = false; vs.video.muted = true; vs.video.setAttribute('playsinline', ''); } };
  let low = make(''), hd = null, timer = null;
  const drop = (vs) => { phqCamStop(vs); vs.remove(); };
  setTimeout(() => { if (!low) return; quiet(low); if (low.video && !low.video.poster) low.video.poster = base + '/frame.jpeg'; tell(); }, 0);
  if (cam.hd_set) {
    hd = make('?q=hd'); hd.classList.add('cam-hd-wait');
    setTimeout(() => { if (hd) quiet(hd); }, 0);
    const until = Date.now() + PHQ_CAM_HD_WAIT;
    timer = setInterval(() => {
      if (phqCamHasPicture(hd)) { clearInterval(timer); hd.classList.remove('cam-hd-wait'); drop(low); low = null; tell(); }
      else if (Date.now() > until) { clearInterval(timer); drop(hd); hd = null; }
    }, 250);
  }
  return { stop() { clearInterval(timer); [low, hd].forEach((vs) => { if (vs) drop(vs); }); low = hd = null; } };
}
// What the Test button says ({ ok, note } or { error } from /api/cameras/:id/test). The mark and each sentence are elements of their own, so the page translator finds them.
function phqCamTestText(out, r) {
  const parts = r && r.ok ? ['✓', 'The camera answers.', r.note] : ['✗', (r && r.error) || 'The camera did not answer at this address.'];
  out.replaceChildren(...parts.filter(Boolean).flatMap((t) => { const e = document.createElement('span'); e.textContent = t; return [e, document.createTextNode(' ')]; }));
}
