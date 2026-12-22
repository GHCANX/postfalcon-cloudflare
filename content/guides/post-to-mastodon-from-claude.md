---
title: "How to Post to Mastodon from Claude"
slug: post-to-mastodon-from-claude
description: "Let Claude write and schedule Mastodon posts for you: connect Mastodon to Postfalcon, add the Postfalcon connector in Claude, and ask. What Mastodon needs, what it refuses, and prompts that work."
date: 2026-12-21
author: nathan
tags: ["Claude", "Mastodon"]
group: "Post from Claude"
order: 9
heroGradient: ["#6364FF", "#3b3cc4"]
---

Claude can write a good Mastodon post. With the Postfalcon connector it can also put it there:
you ask, and the post is scheduled (or saved as a draft) on your Mastodon account. This works
for Mastodon posts on any server, with text and up to 4 images or videos.

This page covers the Mastodon-specific parts. The general setup is in
[how to post to social media from Claude](/blog/post-to-social-media-from-claude).

## What you need

- **Claude**, on claude.ai, the desktop app or Claude Code.
- A **Mastodon account** on any server (mastodon.social, fosstodon.org, your own, and so on).
- **A Postfalcon account.** Mastodon is one of the free platforms on Postfalcon, so this works on any account, even without a paid plan.

## Step 1: connect Mastodon to Postfalcon

1. In Postfalcon, open **Accounts**, find Mastodon, type your server's address (for example `mastodon.social`) and click **Connect**.
2. Log in on your server and click **Authorize**.

## Step 2: add Postfalcon to Claude

1. In Claude, open **Settings → Connectors** and click **Add custom connector**.
2. Name it `Postfalcon`, paste `https://postfalcon.co/mcp`, and click **Add**, then **Connect**.
3. Log in to Postfalcon if asked and click **Allow**.

Claude never sees your Postfalcon password or your Mastodon login. In Claude Code, run
`claude mcp add --transport http postfalcon https://postfalcon.co/mcp` and then `/mcp` to log in.

## Step 3: ask Claude to post

Start a chat with the Postfalcon connector switched on and ask "which accounts can you post to?"
to check it sees your Mastodon account. Then ask for posts in plain words:

> Post a short Mastodon update about the new release with the changelog link, and add #opensource: [link]

> Schedule a Mastodon post and a Bluesky post for 9am tomorrow saying we're closed for the holidays from the 24th to the 2nd.

> Post this chart to Mastodon tonight at 7pm with a one-line summary of what it shows: [link]

Claude asks before it creates, changes or deletes anything, so you see each post first. If you
want to read them in the calendar before anything goes out, ask for **drafts**.

**Images and video:** give Claude a link to the file, such as an image on your website or a
Google Drive or Dropbox file shared with "anyone with the link". Postfalcon downloads it and
attaches it. A photo pasted into the chat can't be passed on, because Claude has no link for it.

## What Mastodon accepts

- Mastodon is **free** on Postfalcon: it works on any account, with or without a paid plan.
- Posts are up to **500 characters** on most servers (some allow more).
- Up to 4 images or videos per post.
- Any server works, because Postfalcon registers itself with your server when you connect.

## If something goes wrong

A post that fails shows in red on the calendar with Mastodon's own error message, and you can
retry it with one click once it's fixed. The common ones:

**My server isn't found**
Type just the domain, like `fosstodon.org`, without https:// or your username.

**The post was too long**
Most servers stop at 500 characters. Ask for a shorter version, or check your server's limit.

More causes are in [why did my scheduled post fail?](/blog/why-did-my-scheduled-post-fail)

## Post to more than Mastodon

The same chat can post to several accounts at once: "post this to Mastodon and LinkedIn" gives
you one post per account, each with its own text if you ask for it. Guides for the others:
[Instagram](/guides/post-to-instagram-from-claude), [Facebook](/guides/post-to-facebook-from-claude), [LinkedIn](/guides/post-to-linkedin-from-claude), [TikTok](/guides/post-to-tiktok-from-claude), [YouTube](/guides/post-to-youtube-from-claude), [Threads](/guides/post-to-threads-from-claude), [Pinterest](/guides/post-to-pinterest-from-claude), [Bluesky](/guides/post-to-bluesky-from-claude), [Telegram](/guides/post-to-telegram-from-claude). Prefer automations to chat? See
[how to post to Mastodon from n8n](/guides/post-to-mastodon-from-n8n).
