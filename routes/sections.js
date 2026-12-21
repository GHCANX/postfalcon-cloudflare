import { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logPageVisit } from '../lib/activityLog.js';
import { listPosts } from '../lib/blog.js';

// One router per content section in lib/blog.js's SECTIONS (/guides, /compare): an index page
// listing the section's pages under their `group` headings, and one page per Markdown file,
// rendered with the blog's post view. Mounted in app.js behind the same switch as the blog.
export function sectionRouter(section) {
  const router = Router();

  router.use(async (req, res, next) => {
    try {
      await logPageVisit(req);
    } catch (err) {
      req.log.error({ err }, 'failed to record page visit');
    }
    next();
  });

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const posts = await listPosts({ dir: section.dir });
      const byGroup = new Map();
      for (const post of [...posts].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title))) {
        const key = post.group || '';
        if (!byGroup.has(key)) byGroup.set(key, []);
        byGroup.get(key).push(post);
      }
      const groups = [...byGroup.entries()].map(([name, items]) => ({ name: name || null, posts: items }));
      res.render('section-index', { section, groups, loggedIn: req.isAuthenticated() });
    })
  );

  router.get(
    '/:slug',
    asyncHandler(async (req, res) => {
      const posts = await listPosts({ dir: section.dir, includeDrafts: true });
      const post = posts.find((p) => p.slug === req.params.slug);
      if (post && !post.draft) {
        return res.render('blog-post', { post, section, loggedIn: req.isAuthenticated() });
      }
      const renamed = posts.find((p) => !p.draft && p.redirects.includes(req.params.slug));
      if (renamed) return res.redirect(301, `${section.path}/${renamed.slug}`);
      res.status(404).render('404');
    })
  );

  return router;
}
