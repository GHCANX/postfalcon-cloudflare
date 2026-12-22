---
title: "How to Post to LinkedIn from Claude"
slug: post-to-linkedin-from-claude
description: "Let Claude write and schedule LinkedIn posts for you: connect LinkedIn to Postfalcon, add the Postfalcon connector in Claude, and ask. What LinkedIn needs, what it refuses, and prompts that work."
date: 2026-12-21
author: nathan
tags: ["Claude", "LinkedIn"]
group: "Post from Claude"
order: 3
heroGradient: ["#0A66C2", "#004182"]
---

Claude can write a good LinkedIn post. With the Postfalcon connector it can also put it there:
you ask, and the post is scheduled (or saved as a draft) on your LinkedIn account. This works
for posts on your personal LinkedIn profile, with text, up to 20 images, or one video.

This page covers the LinkedIn-specific parts. The general setup is in
[how to post to social media from Claude](/blog/post-to-social-media-from-claude).

## What you need

- **Claude**, on claude.ai, the desktop app or Claude Code.
- A **LinkedIn account**. Postfalcon posts to your personal profile (where most people's reach is), not to a Company Page.
- **A Postfalcon account.** Postfalcon plans start at $29 a month with a 7-day free trial, no card needed. Bluesky, Mastodon and Telegram are free on any account.

## Step 1: connect LinkedIn to Postfalcon

1. In Postfalcon, open **Accounts** and click **Connect** on LinkedIn.
2. Log in with LinkedIn and click **Allow**.

## Step 2: add Postfalcon to Claude

1. In Claude, open **Settings → Connectors** and click **Add custom connector**.
2. Name it `Postfalcon`, paste `https://postfalcon.co/mcp`, and click **Add**, then **Connect**.
3. Log in to Postfalcon if asked and click **Allow**.

Claude never sees your Postfalcon password or your LinkedIn login. In Claude Code, run
`claude mcp add --transport http postfalcon https://postfalcon.co/mcp` and then `/mcp` to log in.

## Step 3: ask Claude to post

Start a chat with the Postfalcon connector switched on and ask "which accounts can you post to?"
to check it sees your LinkedIn account. Then ask for posts in plain words:

> Here are my notes from this week. Turn them into three LinkedIn posts in my voice, no hashtags, and schedule them Tuesday, Wednesday and Thursday at 8am.

> Write a LinkedIn post about the release we just tagged, with these two screenshots attached, and save it as a draft: [links]

> Post this 40-second video to LinkedIn tomorrow at noon with a two-line intro: [Drive link]

Claude asks before it creates, changes or deletes anything, so you see each post first. If you
want to read them in the calendar before anything goes out, ask for **drafts**.

**Images and video:** give Claude a link to the file, such as an image on your website or a
Google Drive or Dropbox file shared with "anyone with the link". Postfalcon downloads it and
attaches it. A photo pasted into the chat can't be passed on, because Claude has no link for it.

## What LinkedIn accepts

- Text is up to 3,000 characters. The first two or three lines show before "see more", so put the point there.
- A post can carry **up to 20 images**, or **one video**, but not both. Images in formats LinkedIn won't take (WebP, HEIC) are converted to JPEG for you.
- Videos are uploaded in parts and LinkedIn processes them before the post goes live, so a video post can take a minute or two longer than a text one.
- LinkedIn connections expire after about 60 days and can't be renewed silently. When that happens Postfalcon marks the account **Reconnect** and emails you; one click and a LinkedIn login fixes it.

## If something goes wrong

A post that fails shows in red on the calendar with LinkedIn's own error message, and you can
retry it with one click once it's fixed. The common ones:

**"LinkedIn posts take one video, or up to 20 images, not both"**
LinkedIn won't mix them. Split it into two posts, or drop the video or the images.

**It worked for two months, then stopped**
The 60-day token ran out. Open Accounts and click Reconnect on LinkedIn.

More causes are in [why did my scheduled post fail?](/blog/why-did-my-scheduled-post-fail)

## Post to more than LinkedIn

The same chat can post to several accounts at once: "post this to LinkedIn and LinkedIn" gives
you one post per account, each with its own text if you ask for it. Guides for the others:
[Instagram](/guides/post-to-instagram-from-claude), [Facebook](/guides/post-to-facebook-from-claude), [TikTok](/guides/post-to-tiktok-from-claude), [YouTube](/guides/post-to-youtube-from-claude), [Threads](/guides/post-to-threads-from-claude), [Pinterest](/guides/post-to-pinterest-from-claude), [Bluesky](/guides/post-to-bluesky-from-claude), [Mastodon](/guides/post-to-mastodon-from-claude), [Telegram](/guides/post-to-telegram-from-claude). Prefer automations to chat? See
[how to post to LinkedIn from n8n](/guides/post-to-linkedin-from-n8n).
