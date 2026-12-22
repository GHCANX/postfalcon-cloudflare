---
title: "How to Post to Telegram from Claude"
slug: post-to-telegram-from-claude
description: "Let Claude write and schedule Telegram posts for you: connect a Telegram channel to Postfalcon, add the Postfalcon connector in Claude, and ask. What Telegram needs, what it refuses, and prompts that work."
date: 2026-12-21
author: nathan
tags: ["Claude", "Telegram"]
group: "Post from Claude"
order: 10
heroGradient: ["#2AABEE", "#1e6fa8"]
---

Claude can write a good Telegram post. With the Postfalcon connector it can also put it there:
you ask, and the post is scheduled (or saved as a draft) on your Telegram account. This works
for posts to a Telegram channel or group through your own bot: text, or up to 10 photos and videos.

This page covers the Telegram-specific parts. The general setup is in
[how to post to social media from Claude](/blog/post-to-social-media-from-claude).

## What you need

- **Claude**, on claude.ai, the desktop app or Claude Code.
- A **Telegram channel** (or group) you own.
- A **bot** of your own, made with @BotFather in two minutes, and added to the channel **as an admin**.
- **A Postfalcon account.** Telegram is one of the free platforms on Postfalcon, so this works on any account, even without a paid plan.

## Step 1: connect Telegram to Postfalcon

1. In Telegram, message **@BotFather**, send `/newbot`, and follow the prompts. Copy the token it gives you.
2. Add the bot to your channel as an admin with permission to post.
3. In Postfalcon, open **Accounts**, find Telegram, paste the bot token and the channel (for example `@yourchannel`, or a `-100…` id for a private one), and click **Connect**.

## Step 2: add Postfalcon to Claude

1. In Claude, open **Settings → Connectors** and click **Add custom connector**.
2. Name it `Postfalcon`, paste `https://postfalcon.co/mcp`, and click **Add**, then **Connect**.
3. Log in to Postfalcon if asked and click **Allow**.

Claude never sees your Postfalcon password or your Telegram login. In Claude Code, run
`claude mcp add --transport http postfalcon https://postfalcon.co/mcp` and then `/mcp` to log in.

## Step 3: ask Claude to post

Start a chat with the Postfalcon connector switched on and ask "which accounts can you post to?"
to check it sees your Telegram account. Then ask for posts in plain words:

> Post today's deals to our Telegram channel at 9am as a short list with prices: [paste]

> Send these four photos to the Telegram channel as one album tonight at 8pm with the caption "New stock is in": [links]

> Every weekday next week at 7am, post one of these five tips to Telegram: [paste]

Claude asks before it creates, changes or deletes anything, so you see each post first. If you
want to read them in the calendar before anything goes out, ask for **drafts**.

**Images and video:** give Claude a link to the file, such as an image on your website or a
Google Drive or Dropbox file shared with "anyone with the link". Postfalcon downloads it and
attaches it. A photo pasted into the chat can't be passed on, because Claude has no link for it.

## What Telegram accepts

- Telegram is **free** on Postfalcon: it works on any account, with or without a paid plan.
- A post can carry up to 10 photos, videos or GIFs, sent as one album.
- Posts come from your own bot, so they show your bot's name and picture, not Postfalcon's.

## If something goes wrong

A post that fails shows in red on the calendar with Telegram's own error message, and you can
retry it with one click once it's fixed. The common ones:

**"chat not found" or "bot is not a member"**
The bot hasn't been added to the channel, or the channel name is wrong. Add it as an admin and check the @name (private channels need the -100… id).

**Posts stopped after I changed the bot**
Revoking a token in @BotFather breaks the old one. Paste the new token on the Accounts page.

More causes are in [why did my scheduled post fail?](/blog/why-did-my-scheduled-post-fail)

## Post to more than Telegram

The same chat can post to several accounts at once: "post this to Telegram and LinkedIn" gives
you one post per account, each with its own text if you ask for it. Guides for the others:
[Instagram](/guides/post-to-instagram-from-claude), [Facebook](/guides/post-to-facebook-from-claude), [LinkedIn](/guides/post-to-linkedin-from-claude), [TikTok](/guides/post-to-tiktok-from-claude), [YouTube](/guides/post-to-youtube-from-claude), [Threads](/guides/post-to-threads-from-claude), [Pinterest](/guides/post-to-pinterest-from-claude), [Bluesky](/guides/post-to-bluesky-from-claude), [Mastodon](/guides/post-to-mastodon-from-claude). Prefer automations to chat? See
[how to post to Telegram from n8n](/guides/post-to-telegram-from-n8n).
