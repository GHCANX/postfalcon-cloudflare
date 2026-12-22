---
title: "How to Post to Bluesky from Claude"
slug: post-to-bluesky-from-claude
description: "Let Claude write and schedule Bluesky posts for you: connect Bluesky to Postfalcon, add the Postfalcon connector in Claude, and ask. What Bluesky needs, what it refuses, and prompts that work."
date: 2026-12-21
author: nathan
tags: ["Claude", "Bluesky"]
group: "Post from Claude"
order: 8
heroGradient: ["#1185FE", "#0a4fa0"]
---

Claude can write a good Bluesky post. With the Postfalcon connector it can also put it there:
you ask, and the post is scheduled (or saved as a draft) on your Bluesky account. This works
for Bluesky posts with text, links and up to 4 images, with links and hashtags made clickable.

This page covers the Bluesky-specific parts. The general setup is in
[how to post to social media from Claude](/blog/post-to-social-media-from-claude).

## What you need

- **Claude**, on claude.ai, the desktop app or Claude Code.
- A **Bluesky account**, and an **app password** for it (Bluesky's safe way to let an app post without your real password).
- **A Postfalcon account.** Bluesky is one of the free platforms on Postfalcon, so this works on any account, even without a paid plan.

## Step 1: connect Bluesky to Postfalcon

1. In Bluesky, open **Settings → Privacy and security → App passwords** and create one called "Postfalcon".
2. In Postfalcon, open **Accounts**, find Bluesky, enter your handle (like `you.bsky.social`) and the app password, and click **Connect**.

## Step 2: add Postfalcon to Claude

1. In Claude, open **Settings → Connectors** and click **Add custom connector**.
2. Name it `Postfalcon`, paste `https://postfalcon.co/mcp`, and click **Add**, then **Connect**.
3. Log in to Postfalcon if asked and click **Allow**.

Claude never sees your Postfalcon password or your Bluesky login. In Claude Code, run
`claude mcp add --transport http postfalcon https://postfalcon.co/mcp` and then `/mcp` to log in.

## Step 3: ask Claude to post

Start a chat with the Postfalcon connector switched on and ask "which accounts can you post to?"
to check it sees your Bluesky account. Then ask for posts in plain words:

> Write a Bluesky post under 280 characters about this article, with the link, and post it at 9am: [link]

> Make a short Bluesky version of my LinkedIn post and schedule both for tomorrow 8am: [paste]

> Post these two screenshots to Bluesky now with the caption "Dark mode is finally here": [links]

Claude asks before it creates, changes or deletes anything, so you see each post first. If you
want to read them in the calendar before anything goes out, ask for **drafts**.

**Images and video:** give Claude a link to the file, such as an image on your website or a
Google Drive or Dropbox file shared with "anyone with the link". Postfalcon downloads it and
attaches it. A photo pasted into the chat can't be passed on, because Claude has no link for it.

## What Bluesky accepts

- Bluesky is **free** on Postfalcon: it works on any account, with or without a paid plan.
- Posts are up to **300 characters**, links included. The composer counts for you.
- Up to 4 images per post. Video isn't supported on Bluesky through Postfalcon yet.
- Links and #hashtags are turned into real clickable links (Bluesky needs these marked up separately, which many tools skip). @mentions stay plain text for now.

## If something goes wrong

A post that fails shows in red on the calendar with Bluesky's own error message, and you can
retry it with one click once it's fixed. The common ones:

**"Bluesky login failed"**
The app password was deleted or mistyped. Create a new one in Bluesky and enter it again on the Accounts page. Don't use your main password.

**"Bluesky video posting is not supported yet"**
Attach images instead, or post the video elsewhere and share the link.

More causes are in [why did my scheduled post fail?](/blog/why-did-my-scheduled-post-fail)

## Post to more than Bluesky

The same chat can post to several accounts at once: "post this to Bluesky and LinkedIn" gives
you one post per account, each with its own text if you ask for it. Guides for the others:
[Instagram](/guides/post-to-instagram-from-claude), [Facebook](/guides/post-to-facebook-from-claude), [LinkedIn](/guides/post-to-linkedin-from-claude), [TikTok](/guides/post-to-tiktok-from-claude), [YouTube](/guides/post-to-youtube-from-claude), [Threads](/guides/post-to-threads-from-claude), [Pinterest](/guides/post-to-pinterest-from-claude), [Mastodon](/guides/post-to-mastodon-from-claude), [Telegram](/guides/post-to-telegram-from-claude). Prefer automations to chat? See
[how to post to Bluesky from n8n](/guides/post-to-bluesky-from-n8n).
