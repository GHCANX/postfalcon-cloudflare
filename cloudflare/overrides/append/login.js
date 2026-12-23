// Worker-only: "Continue with Google" comes back here with ?error=<code> when it can't sign
// someone in (cloudflare/src/routes/auth.ts). Appended by scripts/build-ui.mjs.
{
  const messages = {
    google_expired: 'That Google sign-in attempt expired. Please try again.',
    google_cancelled: 'Google sign-in was cancelled.',
    google_failed: "Google sign-in didn't work. Please try again, or log in with your password.",
    google_unverified: "That Google account's email address isn't verified.",
    google_no_account:
      "That Google account doesn't match an account here. Choose the Google account that uses your login email, or log in with your password.",
    google_verify_first:
      "There is an account with that email, but its address isn't verified yet. Log in with your password and verify it first.",
    suspended: 'This account is suspended. Contact the site admin.',
  };
  const code = new URLSearchParams(window.location.search).get('error');
  if (code && Object.hasOwn(messages, code)) document.getElementById('error').textContent = messages[code];
}
