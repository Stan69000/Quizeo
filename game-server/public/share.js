/** Shares a text, or copies it where the browser cannot share. Used by the phone pages. */
async function shareText(text, button) {
  const label = button.textContent;
  const say = (message) => {
    button.textContent = message;
    setTimeout(() => { button.textContent = label; }, 2000);
  };
  if (navigator.share) {
    try { await navigator.share({ text }); } catch { /* closed by the user */ }
    return;
  }
  // navigator.clipboard only exists over HTTPS, not on a home network address.
  const area = document.createElement('textarea');
  area.value = text;
  area.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(area);
  area.select();
  say(document.execCommand('copy') ? 'Copié !' : 'Copie impossible');
  area.remove();
}

/** Shares the results as a picture. See result-image.js. */
async function shareResult(result, button) {
  const label = button.textContent;
  let message;
  try { message = await quizeoResult.share(result); } catch { message = 'Image impossible à créer'; }
  if (!message) return;
  button.textContent = message;
  setTimeout(() => { button.textContent = label; }, 2000);
}
