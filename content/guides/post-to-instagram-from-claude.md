---
title: "How to Post to Instagram from Claude"
slug: post-to-instagram-from-claude
description: "Let Claude write and schedule Instagram posts for you: connect Instagram to Postfalcon, add the Postfalcon connector in Claude, and ask. What Instagram needs, what it refuses, and prompts that work."
date: 2026-12-21
author: nathan
tags: ["Claude", "Instagram"]
group: "Post from Claude"
order: 1
heroGradient: ["#F58529", "#DD2A7B"]
---

Claude can write a good Instagram post. With the Postfalcon connector it can also put it there:
you ask, and the post is scheduled (or saved as a draft) on your Instagram account. This works
for Instagram feed posts with one photo, a carousel of several photos or videos, or a Reel (a single video).

This page covers the Instagram-specific parts. The general setup is in
[how to post to social media from Claude](/blog/post-to-social-media-from-claude).

## What you need

- **Claude**, on claude.ai, the desktop app or Claude Code.
- An **Instagram professional account** (Business or Creator, both free to switch to in the Instagram app).
- That account **linked to a Facebook Page**. Instagram's publishing API only works through a Page, which is why you log in with Facebook to connect it.
- **A Postfalcon account.** Postfalcon plans start at $29 a month with a 7-day free trial, no card needed. Bluesky, Mastodon and Telegram are free on any account.

## Step 1: connect Instagram to Postfalcon

1. In Postfalcon, open **Accounts** and click **Connect** on Instagram.
2. Log in with Facebook and tick the Page your Instagram account is linked to. The Instagram account appears in Postfalcon as its own account.

## Step 2: add Postfalcon to Claude

1. In Claude, open **Settings → Connectors** and click **Add custom connector**.
2. Name it `Postfalcon`, paste `https://postfalcon.co/mcp`, and click **Add**, then **Connect**.
3. Log in to Postfalcon if asked and click **Allow**.

Claude never sees your Postfalcon password or your Instagram login. In Claude Code, run
`claude mcp add --transport http postfalcon https://postfalcon.co/mcp` and then `/mcp` to log in.

## Step 3: ask Claude to post

Start a chat with the Postfalcon connector switched on and ask "which accounts can you post to?"
to check it sees your Instagram account. Then ask for posts in plain words:

> Post this photo to Instagram tomorrow at 9am with a short caption about our winter blend, and three hashtags: [Drive link]

> Make a carousel post for Instagram from these four photos of the renovation, oldest first, scheduled for Friday at 6pm: [links]

> Post this video to Instagram as a Reel on Sunday at 11am with the caption "Behind the scenes at the shoot": [Dropbox link]

Claude asks before it creates, changes or deletes anything, so you see each post first. If you
want to read them in the calendar before anything goes out, ask for **drafts**.

**Images and video:** give Claude a link to the file, such as an image on your website or a
Google Drive or Dropbox file shared with "anyone with the link". Postfalcon downloads it and
attaches it. A photo pasted into the chat can't be passed on, because Claude has no link for it.

## What Instagram accepts

- Every Instagram post needs an image or a video. There are no text-only posts.
- One video on its own is published as a **Reel**. Two or more files become a **carousel**.
- Instagram only accepts photos between 4:5 (portrait) and 1.91:1 (landscape). Postfalcon fits anything outside that, such as a tall phone screenshot, onto a blurred copy of itself so it isn't rejected or cropped, and converts it to JPEG.
- Captions are up to 2,200 characters. Links in captions aren't clickable on Instagram, so say "link in bio" instead.

## If something goes wrong

A post that fails shows in red on the calendar with Instagram's own error message, and you can
retry it with one click once it's fixed. The common ones:

**Instagram doesn't appear after I log in with Facebook**
Almost always the account is still a personal account, or it isn't linked to the Page you ticked. In the Instagram app, switch to a professional account, link it to your Facebook Page (Settings → Accounts Center or Page settings → Linked accounts), then click Connect again.

**"Instagram requires an image or video"**
The post had no media. Attach a photo or video, or give Claude/n8n a public link to one.

More causes are in [why did my scheduled post fail?](/blog/why-did-my-scheduled-post-fail)

## Post to more than Instagram

The same chat can post to several accounts at once: "post this to Instagram and LinkedIn" gives
you one post per account, each with its own text if you ask for it. Guides for the others:
[Facebook](/guides/post-to-facebook-from-claude), [LinkedIn](/guides/post-to-linkedin-from-claude), [TikTok](/guides/post-to-tiktok-from-claude), [YouTube](/guides/post-to-youtube-from-claude), [Threads](/guides/post-to-threads-from-claude), [Pinterest](/guides/post-to-pinterest-from-claude), [Bluesky](/guides/post-to-bluesky-from-claude), [Mastodon](/guides/post-to-mastodon-from-claude), [Telegram](/guides/post-to-telegram-from-claude). Prefer automations to chat? See
[how to post to Instagram from n8n](/blog/post-to-instagram-from-n8n).
