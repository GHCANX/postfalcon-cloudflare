import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import app from '../app.js';
import { SECTIONS, listPosts } from '../lib/blog.js';
import { pool } from '../db/pool.js';

// /guides and /compare (routes/sections.js): same Markdown pipeline as the blog, other folders.
// Fixtures go straight into the real content folder with a distinctive prefix, as in blog.test.js.
const FIXTURE_PREFIX = '__test-fixture-';
const written = [];
const justNow = () => new Date(Date.now() - 60_000).toISOString();

async function writeFixture(section, name, content) {
  const file = path.join(SECTIONS[section].dir, `${FIXTURE_PREFIX}${name}.md`);
  await fs.writeFile(file, content, 'utf8');
  written.push(file);
}

afterEach(async () => {
  await Promise.all(written.splice(0).map((f) => fs.unlink(f).catch(() => {})));
});

describe('content sections', () => {
  it('serves each section index', async () => {
    for (const section of Object.values(SECTIONS)) {
      const res = await request(app).get(section.path);
      expect(res.status).toBe(200);
      expect(res.text).toContain(`<link rel="canonical" href="${process.env.BASE_URL}${section.path}">`);
    }
  });

  it('renders a guide with its own canonical URL and a link back to the section', async () => {
    await writeFixture(
      'guides',
      'guide',
      `---\ntitle: "Fixture guide"\nslug: __fixture-guide\ndescription: "d"\ndate: ${justNow()}\ngroup: "Fixture group"\n---\n\n## Hello\n\nBody.\n`
    );
    const res = await request(app).get('/guides/__fixture-guide');
    expect(res.status).toBe(200);
    expect(res.text).toContain(`<link rel="canonical" href="${process.env.BASE_URL}/guides/__fixture-guide">`);
    expect(res.text).toContain('<a href="/guides">Guides</a>');
    expect(res.text).not.toContain('/blog/__fixture-guide');
    const json = JSON.parse(res.text.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    expect(json['@type']).toBe('TechArticle');

    const index = await request(app).get('/guides');
    expect(index.text).toContain('Fixture group');
    expect(index.text).toContain('href="/guides/__fixture-guide"');
  });

  it('hides drafts, 301s an old slug and 404s an unknown one', async () => {
    await writeFixture('compare', 'draft', `---\ntitle: "D"\nslug: __fixture-draft\ndescription: "d"\ndate: ${justNow()}\ndraft: true\n---\nx\n`);
    await writeFixture(
      'compare',
      'renamed',
      `---\ntitle: "R"\nslug: __fixture-new\ndescription: "d"\ndate: ${justNow()}\nredirects:\n  - __fixture-old\n---\nx\n`
    );
    expect((await request(app).get('/compare/__fixture-draft')).status).toBe(404);
    const moved = await request(app).get('/compare/__fixture-old');
    expect(moved.status).toBe(301);
    expect(moved.headers.location).toBe('/compare/__fixture-new');
    expect((await request(app).get('/compare/__fixture-nothing')).status).toBe(404);
  });

  it('does not mix section pages into the blog', async () => {
    await writeFixture('guides', 'notblog', `---\ntitle: "G"\nslug: __fixture-notblog\ndescription: "d"\ndate: ${justNow()}\n---\nx\n`);
    expect((await request(app).get('/blog/__fixture-notblog')).status).toBe(404);
    expect((await listPosts()).some((p) => p.slug === '__fixture-notblog')).toBe(false);
  });

  it('lists section pages in the sitemap', async () => {
    const res = await request(app).get('/sitemap.xml');
    expect(res.text).toContain(`${process.env.BASE_URL}/guides</loc>`);
    expect(res.text).toContain(`${process.env.BASE_URL}/compare</loc>`);
    expect(res.text).toContain('/compare/blotato-alternative</loc>');
    expect(res.text).toContain('/guides/post-to-linkedin-from-claude</loc>');
  });

  it('every real section page parses and links only to pages that exist', async () => {
    const blogSlugs = new Set((await listPosts()).map((p) => `/blog/${p.slug}`));
    const known = new Set(blogSlugs);
    const pages = [];
    for (const section of Object.values(SECTIONS)) {
      known.add(section.path);
      for (const p of await listPosts({ dir: section.dir })) {
        known.add(`${section.path}/${p.slug}`);
        pages.push(p);
      }
    }
    expect(pages.length).toBeGreaterThan(15);
    for (const p of pages) {
      for (const [, href] of p.html.matchAll(/href="(\/(?:blog|guides|compare)[^"#?]*)"/g)) {
        expect(known.has(href), `${p.slug} links to missing ${href}`).toBe(true);
      }
    }
  });

  it('404s the sections when the blog is switched off', async () => {
    await pool.query(`UPDATE instance_settings SET value = '"off"' WHERE key = 'public_site'`);
    try {
      expect((await request(app).get('/guides')).status).toBe(404);
      expect((await request(app).get('/compare/blotato-alternative')).status).toBe(404);
    } finally {
      await pool.query(`UPDATE instance_settings SET value = '"on"' WHERE key = 'public_site'`);
    }
  });
});
