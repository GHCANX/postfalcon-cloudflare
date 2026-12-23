// Admin Settings for the Workers runtime: site name, alert emails and customer
// sign-ups (added below; the Docker app has those on its Customers page).
// The Docker page's Logo, Public website and Customers sections have no
// backend in this profile (single owner, no public site, no logo upload), so
// they're removed before wiring the two forms that do work.

function hideUnsupportedSections() {
  document.querySelectorAll('section.admin-section').forEach((section) => {
    const title = section.querySelector('h2');
    if (!title) return;
    const name = title.textContent.trim();
    if (name === 'Logo' || name === 'Public website' || name === 'Sign-ups' || name === 'Customers') section.remove();
  });
  document.querySelectorAll('a[href="/admin/customers"]').forEach((a) => a.closest('p')?.remove() ?? a.remove());
}

function render(settings) {
  const nameInput = document.getElementById('site-name');
  nameInput.placeholder = settings.siteNameDefault;
  nameInput.value = settings.siteName === settings.siteNameDefault ? '' : settings.siteName;

  const alertSelect = document.getElementById('alert-emails');
  alertSelect.value = settings.alertEmails ? 'on' : 'off';
  alertSelect.disabled = false;

  const signups = document.getElementById('signup-mode');
  signups.value = settings.signupsOpen ? 'open' : 'closed';
  signups.disabled = !settings.billingConfigured;
  document.getElementById('signup-mode-save').disabled = !settings.billingConfigured;
  document.getElementById('signup-mode-status').textContent = settings.billingConfigured
    ? ''
    : 'Set up Stripe first (STRIPE_SECRET_KEY, see the README). Until then sign-ups stay closed.';
}

function addSignupsSection() {
  const section = document.createElement('section');
  section.className = 'admin-section';
  section.innerHTML = `
    <h2>Customer sign-ups</h2>
    <p class="hint">Whether anyone can create an account at <a href="/signup">/signup</a> and pick a plan at
      <a href="/pricing">/pricing</a>. Customers share this server's storage and Cloudflare limits.</p>
    <form id="signup-mode-form" class="admin-filter-bar is-plain">
      <div class="admin-filter-field">
        <label for="signup-mode">Sign-ups</label>
        <select id="signup-mode" disabled>
          <option value="closed">Closed</option>
          <option value="open">Open</option>
        </select>
      </div>
      <button type="submit" id="signup-mode-save" disabled>Save</button>
    </form>
    <p class="hint" id="signup-mode-status"></p>`;
  document.getElementById('alert-emails-form').closest('section').after(section);
  document.getElementById('signup-mode-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const value = document.getElementById('signup-mode').value;
    save({ signup_mode: value }, value === 'open' ? 'Sign-ups are open.' : 'Sign-ups are closed.');
  });
}

async function save(payload, message) {
  try {
    const settings = await apiJson('/api/admin/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    render(settings);
    showToast(message, 'success');
  } catch (err) {
    showToast(err.message);
  }
}

document.getElementById('site-name-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = document.getElementById('site-name').value.trim();
  save({ site_name: name || null }, name ? `Site name is now “${name}”.` : 'Site name reset to the default.');
});

document.getElementById('alert-emails-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const value = document.getElementById('alert-emails').value;
  save({ alert_emails: value }, value === 'on' ? 'Alert emails are on.' : 'Alert emails are off.');
});

hideUnsupportedSections();
addSignupsSection();
apiJson('/api/admin/settings')
  .then(render)
  .catch((err) => showToast(err.message));
