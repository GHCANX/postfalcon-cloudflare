---
title: "Post to Social Media from n8n: Every Network"
slug: post-to-social-media-from-n8n
description: "How to publish and schedule posts to Instagram, Facebook, LinkedIn, TikTok, YouTube, Threads, Pinterest, Bluesky, Mastodon and Telegram from n8n with one node, and what each network requires."
date: 2026-12-21
author: nathan
tags: ["n8n"]
group: "Start here"
order: 2
heroGradient: ["#EA4B71", "#ff9d5c"]
---

n8n has built-in nodes for a few social networks, but each one needs its own developer app,
review and API keys, and several networks (TikTok, Threads, Pinterest, Bluesky) have no node at
all. The Postfalcon node replaces all of that with one node and one token: you connect your
accounts once in Postfalcon, and any workflow can publish or schedule to them.

## Set up once

1. **Connect your accounts in Postfalcon.** Open **Accounts** and click **Connect** on each
   network. Bluesky, Mastodon and Telegram are free on any account; the rest need a plan, from
   $29 a month with a 7-day free trial and no card.
2. **Add the node.** On n8n Cloud, search for **Postfalcon** on the canvas (it's a verified
   community node). On self-hosted n8n, install `n8n-nodes-postfalcon` under **Settings →
   Community Nodes** if it isn't listed.
3. **Give it a token.** In Postfalcon open **Settings → API access → Generate token**, then paste
   it into a new Postfalcon credential in n8n, with **Base URL** `https://postfalcon.co` (or your
   own server if you self-host).

From then on, a post is **Post → Create** with an account, the text, and **Publish Now**,
**Schedule** or **Save as Draft**. Pick several accounts in one node to cross-post.

## Guides for each network

Each guide covers what that network needs from your account, the media and length rules, and the
errors you're most likely to see.

| Network | Needs | Guide |
| --- | --- | --- |
| Instagram | An image or video; professional account linked to a Facebook Page | [Post to Instagram from n8n](/blog/post-to-instagram-from-n8n) |
| YouTube | One video; title and visibility | [Upload to YouTube and TikTok from n8n](/blog/upload-videos-to-youtube-and-tiktok-from-n8n) |
| TikTok | One video; privacy level per post | [Upload to YouTube and TikTok from n8n](/blog/upload-videos-to-youtube-and-tiktok-from-n8n) |
| Facebook | A Facebook Page you manage | [Post to Facebook from n8n](/guides/post-to-facebook-from-n8n) |
| LinkedIn | Personal profile; up to 20 images or one video | [Post to LinkedIn from n8n](/guides/post-to-linkedin-from-n8n) |
| Threads | 500 characters; images and video supported | [Post to Threads from n8n](/guides/post-to-threads-from-n8n) |
| Pinterest | An image; a board | [Post to Pinterest from n8n](/guides/post-to-pinterest-from-n8n) |
| Bluesky | An app password; 300 characters; free | [Post to Bluesky from n8n](/guides/post-to-bluesky-from-n8n) |
| Mastodon | Any server; 500 characters; free | [Post to Mastodon from n8n](/guides/post-to-mastodon-from-n8n) |
| Telegram | Your own bot in your channel; free | [Post to Telegram from n8n](/guides/post-to-telegram-from-n8n) |

## Images and video

The node takes media two ways, under **Additional Fields**:

- **Media URLs:** public links to the files. Postfalcon downloads them, and turns Google Drive and
  Dropbox share links ("anyone with the link") into direct downloads.
- **Media Binary Fields:** files an earlier node already has, such as a form upload, a Google
  Drive download or an HTTP Request.

Instagram and Pinterest need at least one image, and YouTube and TikTok need a video. A post
without one fails with a clear message rather than posting something broken.

## Ready-made workflows

If you'd rather start from something that works, the [n8n templates](/guides/n8n-templates) page
has three: blog posts to AI-written social posts, a Google Sheets content calendar, and Instagram
from a form.

## Prefer to just ask?

The same accounts work from a chat. With the Postfalcon connector, Claude can write and schedule
posts for you: see [post to social media from Claude](/blog/post-to-social-media-from-claude) and
the [Claude guides](/guides) for each network.
