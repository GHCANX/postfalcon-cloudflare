---
title: "How to Post to Pinterest from Claude"
slug: post-to-pinterest-from-claude
description: "Let Claude write and schedule Pinterest posts for you: connect Pinterest to Postfalcon, add the Postfalcon connector in Claude, and ask. What Pinterest needs, what it refuses, and prompts that work."
date: 2026-12-21
author: nathan
tags: ["Claude", "Pinterest"]
group: "Post from Claude"
order: 7
heroGradient: ["#E60023", "#8c0015"]
---

Claude can write a good Pinterest post. With the Postfalcon connector it can also put it there:
you ask, and the post is scheduled (or saved as a draft) on your Pinterest account. This works
for Pins with an image, a title from your text, and an optional link, saved to the board you choose.

This page covers the Pinterest-specific parts. The general setup is in
[how to post to social media from Claude](/blog/post-to-social-media-from-claude).

## What you need

- **Claude**, on claude.ai, the desktop app or Claude Code.
- A **Pinterest account** with at least one board (Postfalcon creates one if you have none).
- **A Postfalcon account.** Postfalcon plans start at $29 a month with a 7-day free trial, no card needed. Bluesky, Mastodon and Telegram are free on any account.

## Step 1: connect Pinterest to Postfalcon

1. In Postfalcon, open **Accounts** and click **Connect** on Pinterest.
2. Log in with Pinterest and approve.
3. Back on Accounts, choose which **board** new Pins go to. Reconnecting later keeps your choice.

## Step 2: add Postfalcon to Claude

1. In Claude, open **Settings → Connectors** and click **Add custom connector**.
2. Name it `Postfalcon`, paste `https://postfalcon.co/mcp`, and click **Add**, then **Connect**.
3. Log in to Postfalcon if asked and click **Allow**.

Claude never sees your Postfalcon password or your Pinterest login. In Claude Code, run
`claude mcp add --transport http postfalcon https://postfalcon.co/mcp` and then `/mcp` to log in.

## Step 3: ask Claude to post

Start a chat with the Postfalcon connector switched on and ask "which accounts can you post to?"
to check it sees your Pinterest account. Then ask for posts in plain words:

> Make a Pin for this recipe with this photo and link back to the post, scheduled for 8pm: [photo link] [recipe link]

> Schedule one Pin a day for the next five days from these product photos, each linking to its product page: [links]

> Write a keyword-rich Pin description (under 400 characters) for this blog post and save it as a draft with its header image: [link]

Claude asks before it creates, changes or deletes anything, so you see each post first. If you
want to read them in the calendar before anything goes out, ask for **drafts**.

**Images and video:** give Claude a link to the file, such as an image on your website or a
Google Drive or Dropbox file shared with "anyone with the link". Postfalcon downloads it and
attaches it. A photo pasted into the chat can't be passed on, because Claude has no link for it.

## What Pinterest accepts

- Every Pin needs an image. There are no text-only Pins, and video Pins aren't supported yet.
- Text is up to 500 characters. A link in the post becomes the Pin's destination link.
- If Pinterest refuses the chosen board (it was deleted, or it's a sandbox leftover), Postfalcon tries your other boards, then creates one, and remembers what worked.

## If something goes wrong

A post that fails shows in red on the calendar with Pinterest's own error message, and you can
retry it with one click once it's fixed. The common ones:

**"Pinterest pins need an image attached"**
Add an image, or give Claude/n8n a public link to one. Pinterest is image-first, so a post without one can't be a Pin.

**Pins land on the wrong board**
Change the board on the Accounts page. It applies to every Pin from then on.

More causes are in [why did my scheduled post fail?](/blog/why-did-my-scheduled-post-fail)

## Post to more than Pinterest

The same chat can post to several accounts at once: "post this to Pinterest and LinkedIn" gives
you one post per account, each with its own text if you ask for it. Guides for the others:
[Instagram](/guides/post-to-instagram-from-claude), [Facebook](/guides/post-to-facebook-from-claude), [LinkedIn](/guides/post-to-linkedin-from-claude), [TikTok](/guides/post-to-tiktok-from-claude), [YouTube](/guides/post-to-youtube-from-claude), [Threads](/guides/post-to-threads-from-claude), [Bluesky](/guides/post-to-bluesky-from-claude), [Mastodon](/guides/post-to-mastodon-from-claude), [Telegram](/guides/post-to-telegram-from-claude). Prefer automations to chat? See
[how to post to Pinterest from n8n](/guides/post-to-pinterest-from-n8n).
