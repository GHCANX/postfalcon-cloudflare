// Worker-only: composer panels for Reddit (subreddit, title, link, flair) and Google Business
// Profile (button), which the Docker app doesn't publish to. The panels hook into the shared
// composer by wrapping its panel functions, and their choices are added to the post request here.
// Appended by scripts/build-ui.mjs.
Object.assign(PLATFORM_DISPLAY_OVERRIDES, { google_business: 'Google Business Profile' });
Object.assign(PLATFORM_CHAR_LIMITS, { reddit: 40000, google_business: 1500 });

document.getElementById('youtube-panel').insertAdjacentHTML(
  'afterend',
  `<div class="composer-field platform-panel" id="reddit-panel" hidden>
    <div class="platform-panel-header"><span class="composer-label">Reddit settings</span></div>
    <label class="platform-field">
      <span>Subreddit</span>
      <input type="text" id="reddit-subreddit" maxlength="30" placeholder="Leave empty to post to your own profile" autocapitalize="off" spellcheck="false">
    </label>
    <p class="hint tiktok-disclose-label" id="reddit-subreddit-note" hidden></p>
    <label class="platform-field">
      <span>Title</span>
      <input type="text" id="reddit-title" maxlength="300" placeholder="Defaults to the first line of the post">
    </label>
    <label class="platform-field">
      <span>Link</span>
      <input type="text" id="reddit-url" maxlength="2000" placeholder="Optional: makes this a link post">
    </label>
    <label class="platform-field" id="reddit-flair-field" hidden>
      <span>Flair</span>
      <select id="reddit-flair"></select>
    </label>
    <fieldset class="platform-field">
      <legend>Mark as</legend>
      <label><input type="checkbox" id="reddit-nsfw"> NSFW</label>
      <label><input type="checkbox" id="reddit-spoiler"> Spoiler</label>
    </fieldset>
    <p class="hint">Check the subreddit's rules before scheduling: many limit self-promotion and remove posts that break them.</p>
  </div>
  <div class="composer-field platform-panel" id="google-business-panel" hidden>
    <div class="platform-panel-header"><span class="composer-label">Google Business Profile settings</span></div>
    <label class="platform-field">
      <span>Button</span>
      <select id="google-business-action">
        <option value="">No button</option>
        <option value="LEARN_MORE">Learn more</option>
        <option value="BOOK">Book</option>
        <option value="ORDER">Order online</option>
        <option value="SHOP">Buy</option>
        <option value="SIGN_UP">Sign up</option>
        <option value="CALL">Call now</option>
      </select>
    </label>
    <label class="platform-field" id="google-business-url-field" hidden>
      <span>Button link</span>
      <input type="text" id="google-business-url" maxlength="2000" placeholder="https://…">
    </label>
    <p class="hint">Takes text and one JPEG or PNG photo.</p>
  </div>`
);

const redditEls = {
  panel: document.getElementById('reddit-panel'),
  subreddit: document.getElementById('reddit-subreddit'),
  note: document.getElementById('reddit-subreddit-note'),
  title: document.getElementById('reddit-title'),
  url: document.getElementById('reddit-url'),
  flairField: document.getElementById('reddit-flair-field'),
  flair: document.getElementById('reddit-flair'),
  nsfw: document.getElementById('reddit-nsfw'),
  spoiler: document.getElementById('reddit-spoiler'),
};
const businessEls = {
  panel: document.getElementById('google-business-panel'),
  action: document.getElementById('google-business-action'),
  urlField: document.getElementById('google-business-url-field'),
  url: document.getElementById('google-business-url'),
};
let redditSubredditInfo = null;
// The saved flair, kept until its subreddit's list has loaded (or can't be).
let redditSavedFlair = null;
let redditLookupSeq = 0;

function selectedOn(platform) {
  const ids = selectedAccountIds();
  return accountsCache.filter((a) => a.platform === platform && ids.includes(String(a.id)));
}

function isWebLink(value) {
  try {
    return /^https?:$/.test(new URL(value).protocol);
  } catch {
    return false;
  }
}

function redditSubredditName() {
  return redditEls.subreddit.value.trim().replace(/^\/?r\//i, '').replace(/\/+$/, '');
}

function setRedditNote(message, warning = false) {
  redditEls.note.hidden = !message;
  redditEls.note.textContent = message || '';
  redditEls.note.classList.toggle('is-warning', warning);
}

// Looks the subreddit up: does it exist, what does it take, and which flairs can be picked.
async function loadRedditSubreddit() {
  const seq = ++redditLookupSeq;
  redditSubredditInfo = null;
  redditEls.flair.innerHTML = '';
  redditEls.flairField.hidden = true;
  setRedditNote('');
  updateSubmitBlocked();
  const name = redditSubredditName();
  const account = selectedOn('reddit')[0];
  if (!name || !account || /^\/?u(ser)?[/_]/i.test(name)) return;
  setRedditNote('Checking the subreddit…');
  let info;
  try {
    info = await apiJson(`/api/reddit/accounts/${account.id}/subreddits/${encodeURIComponent(name)}`);
  } catch (err) {
    if (seq === redditLookupSeq) setRedditNote(err.message, true);
    return;
  }
  if (seq !== redditLookupSeq || !info) return;
  redditSubredditInfo = info;
  const takes = info.submission_type === 'self' ? ' Text posts only.' : info.submission_type === 'link' ? ' Links and images only.' : '';
  setRedditNote(`Posting to r/${info.name}: ${info.title}.${takes}${info.flair_required ? ' Posts need a flair.' : ''}`);
  if (info.flairs.length) {
    redditEls.flairField.hidden = false;
    redditEls.flair.innerHTML =
      `<option value="">${info.flair_required ? 'Choose a flair' : 'No flair'}</option>` +
      info.flairs.map((f) => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.text || 'Untitled flair')}</option>`).join('');
    if (redditSavedFlair && info.flairs.some((f) => f.id === redditSavedFlair.id)) redditEls.flair.value = redditSavedFlair.id;
  }
  redditSavedFlair = null;
  updateSubmitBlocked();
}

function redditPublishProblem() {
  if (redditEls.panel.hidden || !isPublishing()) return null;
  const url = redditEls.url.value.trim();
  const media = composerMediaItems();
  if (url && !isWebLink(url)) return 'The Reddit link must start with http:// or https://.';
  if (url && media.length) return 'A Reddit post carries either a link or images, not both.';
  if (media.some((m) => m.video)) return "Reddit video posts aren't supported yet.";
  const info = redditSubredditInfo;
  if (info?.submission_type === 'self' && (url || media.length)) return `r/${info.name} only takes text posts.`;
  if (info?.submission_type === 'link' && !url && !media.length) return `r/${info.name} only takes links and images.`;
  if (info && !info.allow_images && media.length) return `r/${info.name} doesn't take images.`;
  if (info?.flair_required && info.flairs.length && !redditEls.flair.value) return `Choose a flair: r/${info.name} requires one.`;
  return null;
}

function businessPublishProblem() {
  if (businessEls.panel.hidden) return null;
  // Checked for drafts too: the server refuses a button without its link.
  const action = businessEls.action.value;
  if (action && action !== 'CALL' && !isWebLink(businessEls.url.value.trim())) return 'Add the link the Google Business Profile button opens.';
  if (!isPublishing()) return null;
  const media = composerMediaItems();
  if (media.some((m) => m.video)) return 'Google Business Profile posts take a photo, not a video.';
  if (media.length > 1) return 'Google Business Profile posts take one photo.';
  return null;
}

function extraPlatformOptions() {
  const options = {};
  if (!redditEls.panel.hidden) {
    const flair = redditEls.flair.value
      ? { id: redditEls.flair.value, text: redditEls.flair.selectedOptions[0].textContent }
      : redditSavedFlair;
    const subreddit = redditSubredditName();
    const title = redditEls.title.value.trim();
    const url = redditEls.url.value.trim();
    options.reddit_options = {
      ...(subreddit ? { subreddit } : {}),
      ...(title ? { title } : {}),
      ...(url ? { url } : {}),
      ...(flair?.id ? { flair_id: flair.id, ...(flair.text ? { flair_text: flair.text.slice(0, 64) } : {}) } : {}),
      nsfw: redditEls.nsfw.checked,
      spoiler: redditEls.spoiler.checked,
    };
  }
  if (!businessEls.panel.hidden) {
    const action = businessEls.action.value;
    options.google_business_options = action
      ? { action_type: action, ...(action !== 'CALL' ? { url: businessEls.url.value.trim() } : {}) }
      : {};
  }
  return options;
}

function syncBusinessLink() {
  businessEls.urlField.hidden = !businessEls.action.value || businessEls.action.value === 'CALL';
}

const sharedPreparePlatformPanels = preparePlatformPanels;
preparePlatformPanels = function preparePlatformPanels(post) {
  sharedPreparePlatformPanels(post);
  const reddit = post?.platform_options?.reddit || {};
  redditEls.panel.hidden = true;
  redditEls.subreddit.value = reddit.subreddit || '';
  redditEls.title.value = reddit.title || '';
  redditEls.url.value = reddit.url || '';
  redditEls.nsfw.checked = Boolean(reddit.nsfw);
  redditEls.spoiler.checked = Boolean(reddit.spoiler);
  redditSavedFlair = reddit.flair_id ? { id: reddit.flair_id, text: reddit.flair_text } : null;
  const business = post?.platform_options?.google_business || {};
  businessEls.panel.hidden = true;
  businessEls.action.value = business.action_type || '';
  businessEls.url.value = business.url || '';
  syncBusinessLink();
};

// Runs on every channel change.
const sharedRefreshYouTubePanel = refreshYouTubePanel;
refreshYouTubePanel = function refreshYouTubePanel() {
  const redditWasHidden = redditEls.panel.hidden;
  redditEls.panel.hidden = selectedOn('reddit').length === 0;
  businessEls.panel.hidden = selectedOn('google_business').length === 0;
  if (redditWasHidden && !redditEls.panel.hidden) loadRedditSubreddit();
  sharedRefreshYouTubePanel();
};

const sharedPlatformPublishProblem = platformPublishProblem;
platformPublishProblem = function platformPublishProblem() {
  return sharedPlatformPublishProblem() || redditPublishProblem() || businessPublishProblem();
};

// Only the composer sends a post's content, so other requests (retry, calendar drag) pass through.
function withExtraOptions(path, body) {
  if (!path.startsWith('/api/v1/posts') || !document.getElementById('post-dialog').open) return body;
  if (body instanceof FormData) {
    if (body.has('content')) Object.entries(extraPlatformOptions()).forEach(([key, value]) => body.set(key, JSON.stringify(value)));
    return body;
  }
  if (typeof body !== 'string') return body;
  const payload = JSON.parse(body);
  return payload.content === undefined ? body : JSON.stringify({ ...payload, ...extraPlatformOptions() });
}

const sharedApiJson = apiJson;
apiJson = function apiJson(path, options) {
  return sharedApiJson(path, options?.body ? { ...options, body: withExtraOptions(path, options.body) } : options);
};
const sharedApiUpload = apiUpload;
apiUpload = function apiUpload(path, formData, onProgress) {
  return sharedApiUpload(path, withExtraOptions(path, formData), onProgress);
};

redditEls.subreddit.addEventListener('change', () => {
  redditSavedFlair = null;
  loadRedditSubreddit();
});
businessEls.action.addEventListener('change', syncBusinessLink);
[redditEls.panel, businessEls.panel].forEach((panel) =>
  ['input', 'change'].forEach((type) => panel.addEventListener(type, () => updateSubmitBlocked()))
);
