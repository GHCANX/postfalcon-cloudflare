
// Worker-only: the Worker's /mcp endpoint takes API tokens (Bearer) only, so no app can connect
// by signing in, and /api/oauth/apps exists only in the Docker app. Hide Settings' "Connected apps"
// note and list instead of showing "Failed to load connected apps". Appended by scripts/build-ui.mjs.
{
  const oauthAppsList = document.getElementById('oauth-apps-list');
  if (oauthAppsList) {
    oauthAppsList.hidden = true;
    const note = oauthAppsList.previousElementSibling;
    if (note && note.matches('p.hint') && /Connected apps/.test(note.textContent)) note.hidden = true;
  }
}
