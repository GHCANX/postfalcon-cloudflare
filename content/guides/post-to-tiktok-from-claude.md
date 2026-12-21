---
title: "How to Post to TikTok from Claude"
slug: post-to-tiktok-from-claude
description: "Let Claude write and schedule TikTok posts for you: connect TikTok to Postfalcon, add the Postfalcon connector in Claude, and ask. What TikTok needs, what it refuses, and prompts that work."
date: 2026-12-21
author: nathan
tags: ["Claude", "TikTok"]
group: "Post from Claude"
order: 4
heroGradient: ["#25F4EE", "#FE2C55"]
---

Claude can write a good TikTok post. With the Postfalcon connector it can also put it there:
you ask, and the post is scheduled (or saved as a draft) on your TikTok account. This works
for TikTok videos with a caption, with TikTok's required privacy and interaction choices made per post.

This page covers the TikTok-specific parts. The general setup is in
[how to post to social media from Claude](/blog/post-to-social-media-from-claude).

## What you need

- **Claude**, on claude.ai, the desktop app or Claude Code.
- A **TikTok account**. Videos post directly to it (not to drafts in the app).
- **A Postfalcon account.** Postfalcon plans start at $29 a month with a 7-day free trial, no card needed. Bluesky, Mastodon and Telegram are free on any account.

## Step 1: connect TikTok to Postfalcon

1. In Postfalcon, open **Accounts** and click **Connect** on TikTok.
2. Log in with TikTok and approve.

## Step 2: add Postfalcon to Claude

1. In Claude, open **Settings → Connectors** and click **Add custom connector**.
2. Name it `Postfalcon`, paste `https://postfalcon.co/mcp`, and click **Add**, then **Connect**.
3. Log in to Postfalcon if asked and click **Allow**.

Claude never sees your Postfalcon password or your TikTok login. In Claude Code, run
`claude mcp add --transport http postfalcon https://postfalcon.co/mcp` and then `/mcp` to log in.

## Step 3: ask Claude to post

Start a chat with the Postfalcon connector switched on and ask "which accounts can you post to?"
to check it sees your TikTok account. Then ask for posts in plain words:

> Post this video to TikTok tomorrow at 6pm, public, comments on, with a short caption and three hashtags: [Drive link]

> Schedule these three clips to TikTok, one a day at 7pm starting Monday, public, duets and stitches off: [links]

> Upload this video to TikTok as private so I can check it first: [link]

Claude asks before it creates, changes or deletes anything, so you see each post first. If you
want to read them in the calendar before anything goes out, ask for **drafts**.

**Images and video:** give Claude a link to the file, such as an image on your website or a
Google Drive or Dropbox file shared with "anyone with the link". Postfalcon downloads it and
attaches it. A photo pasted into the chat can't be passed on, because Claude has no link for it.

## What TikTok accepts

- Every TikTok post needs one video.
- TikTok requires a **privacy level for each post**: everyone, friends, followers, or only you. If none is given, Postfalcon posts as **only you**, so nothing goes public by accident. Tell Claude "public" or set it in the n8n node.
- Comments, duets and stitches are off unless you switch them on for the post, also a TikTok rule.
- Captions are up to 2,200 characters.
- A private TikTok account can't post publicly. TikTok only offers the privacy levels your account allows, and Postfalcon tells you which ones if it refuses.

## If something goes wrong

A post that fails shows in red on the calendar with TikTok's own error message, and you can
retry it with one click once it's fixed. The common ones:

**My video posted but only I can see it**
No privacy level was chosen, so it went up as "only you". Set the privacy level to public on the next post (in the composer, Claude's request, or the n8n node), and change this one in the TikTok app.

**"TikTok won't post this publicly"**
The TikTok account itself is set to private. Make it public in TikTok (Settings and privacy → Privacy), or choose a different privacy level.

More causes are in [why did my scheduled post fail?](/blog/why-did-my-scheduled-post-fail)

## Post to more than TikTok

The same chat can post to several accounts at once: "post this to TikTok and LinkedIn" gives
you one post per account, each with its own text if you ask for it. Guides for the others:
[Instagram](/guides/post-to-instagram-from-claude), [Facebook](/guides/post-to-facebook-from-claude), [LinkedIn](/guides/post-to-linkedin-from-claude), [YouTube](/guides/post-to-youtube-from-claude), [Threads](/guides/post-to-threads-from-claude), [Pinterest](/guides/post-to-pinterest-from-claude), [Bluesky](/guides/post-to-bluesky-from-claude), [Mastodon](/guides/post-to-mastodon-from-claude), [Telegram](/guides/post-to-telegram-from-claude). Prefer automations to chat? See
[how to post to TikTok from n8n](/blog/upload-videos-to-youtube-and-tiktok-from-n8n).
