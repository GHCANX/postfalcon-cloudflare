---
title: "How to Post to Threads from Claude"
slug: post-to-threads-from-claude
description: "Let Claude write and schedule Threads posts for you: connect Threads to Postfalcon, add the Postfalcon connector in Claude, and ask. What Threads needs, what it refuses, and prompts that work."
date: 2026-12-21
author: nathan
tags: ["Claude", "Threads"]
group: "Post from Claude"
order: 6
heroGradient: ["#111111", "#555555"]
---

Claude can write a good Threads post. With the Postfalcon connector it can also put it there:
you ask, and the post is scheduled (or saved as a draft) on your Threads account. This works
for Threads posts with text, an image, a video, or a carousel.

This page covers the Threads-specific parts. The general setup is in
[how to post to social media from Claude](/blog/post-to-social-media-from-claude).

## What you need

- **Claude**, on claude.ai, the desktop app or Claude Code.
- A **Threads account** (it's created from your Instagram account in the Threads app).
- **A Postfalcon account.** Postfalcon plans start at $29 a month with a 7-day free trial, no card needed. Bluesky, Mastodon and Telegram are free on any account.

## Step 1: connect Threads to Postfalcon

1. In Postfalcon, open **Accounts** and click **Connect** on Threads.
2. Log in with Threads (Instagram credentials) and approve. That's it.

## Step 2: add Postfalcon to Claude

1. In Claude, open **Settings → Connectors** and click **Add custom connector**.
2. Name it `Postfalcon`, paste `https://postfalcon.co/mcp`, and click **Add**, then **Connect**.
3. Log in to Postfalcon if asked and click **Allow**.

Claude never sees your Postfalcon password or your Threads login. In Claude Code, run
`claude mcp add --transport http postfalcon https://postfalcon.co/mcp` and then `/mcp` to log in.

## Step 3: ask Claude to post

Start a chat with the Postfalcon connector switched on and ask "which accounts can you post to?"
to check it sees your Threads account. Then ask for posts in plain words:

> Write a short Threads post (under 400 characters) about why we stopped doing weekly newsletters, and schedule it for 7pm today.

> Take this LinkedIn post and make a punchier Threads version, then schedule both for Tuesday 9am: [paste]

> Post this screenshot to Threads with the caption "Shipped it." right now: [link]

Claude asks before it creates, changes or deletes anything, so you see each post first. If you
want to read them in the calendar before anything goes out, ask for **drafts**.

**Images and video:** give Claude a link to the file, such as an image on your website or a
Google Drive or Dropbox file shared with "anyone with the link". Postfalcon downloads it and
attaches it. A photo pasted into the chat can't be passed on, because Claude has no link for it.

## What Threads accepts

- Text is up to 500 characters. The composer shows a counter so you can see if a post written for LinkedIn is too long.
- Threads requires every image and video to be at a public web address it can fetch. Postfalcon serves your uploaded files for it, so you don't need to host them anywhere.
- Several files become a carousel.
- The connection uses a long-lived token that Postfalcon renews itself, so you shouldn't need to reconnect every couple of months the way some tools ask.

## If something goes wrong

A post that fails shows in red on the calendar with Threads's own error message, and you can
retry it with one click once it's fixed. The common ones:

**A post failed with "Timed out waiting for Threads"**
Threads processes media before it publishes, and large videos can take a while. Retry the post from the calendar; if it keeps failing, try a smaller or shorter video.

**My post was cut off**
Threads allows 500 characters. Ask Claude for a shorter version, or keep a separate short text for Threads in n8n.

More causes are in [why did my scheduled post fail?](/blog/why-did-my-scheduled-post-fail)

## Post to more than Threads

The same chat can post to several accounts at once: "post this to Threads and LinkedIn" gives
you one post per account, each with its own text if you ask for it. Guides for the others:
[Instagram](/guides/post-to-instagram-from-claude), [Facebook](/guides/post-to-facebook-from-claude), [LinkedIn](/guides/post-to-linkedin-from-claude), [TikTok](/guides/post-to-tiktok-from-claude), [YouTube](/guides/post-to-youtube-from-claude), [Pinterest](/guides/post-to-pinterest-from-claude), [Bluesky](/guides/post-to-bluesky-from-claude), [Mastodon](/guides/post-to-mastodon-from-claude), [Telegram](/guides/post-to-telegram-from-claude). Prefer automations to chat? See
[how to post to Threads from n8n](/guides/post-to-threads-from-n8n).
