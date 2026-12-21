---
title: "How to Post to Telegram from n8n"
slug: post-to-telegram-from-n8n
description: "Schedule Telegram posts from any n8n workflow with the verified Postfalcon node: connect a Telegram channel, add the node, and map your text and media. What Telegram needs and the errors to watch for."
date: 2026-12-21
author: nathan
tags: ["n8n", "Telegram"]
group: "Post from n8n"
order: 10
heroGradient: ["#2AABEE", "#1e6fa8"]
---

The Postfalcon node lets any n8n workflow publish or schedule posts to a Telegram channel or group through your own bot: text, or up to 10 photos and videos. A typical use: alerts, new blog posts, price changes or daily summaries go to your Telegram channel.

n8n has its own Telegram node, which sends messages straight away. Postfalcon is useful when you want the message **scheduled** for a set time, kept on a calendar next to your other networks, or sent to Telegram and other networks from one node.

You don't need a Telegram developer app or API keys: Postfalcon holds the connection, and n8n
talks to Postfalcon with one token.

## What you need

- **n8n**, Cloud or self-hosted.
- A **Telegram channel** (or group) you own.
- A **bot** of your own, made with @BotFather in two minutes, and added to the channel **as an admin**.
- **A Postfalcon account.** Telegram is one of the free platforms on Postfalcon, so this works on any account, even without a paid plan.

## Step 1: connect Telegram to Postfalcon

1. In Telegram, message **@BotFather**, send `/newbot`, and follow the prompts. Copy the token it gives you.
2. Add the bot to your channel as an admin with permission to post.
3. In Postfalcon, open **Accounts**, find Telegram, paste the bot token and the channel (for example `@yourchannel`, or a `-100…` id for a private one), and click **Connect**.

## Step 2: add the Postfalcon node to n8n

The Postfalcon node is a verified community node. On n8n Cloud, click **+** on the canvas and
search for **Postfalcon**. On self-hosted n8n you can also install it under **Settings →
Community Nodes → Install** with the package name `n8n-nodes-postfalcon`.

Then give it a credential:

1. In Postfalcon, open **Settings → API access** and click **Generate token**. Copy it (it's shown
   once).
2. In the node, choose **Create new credential**, paste the token, and set **Base URL** to
   `https://postfalcon.co` (or your own server).

## Step 3: set up the post

In the Postfalcon node choose **Post → Create**, then:

- **Account Names or IDs**: pick your Telegram account. Pick several accounts to cross-post,
  one post per account.
- **Content**: the post text, usually an expression from an earlier node such as
  `{{ $json.title }} {{ $json.link }}`.
- **When**: **Publish Now**, **Schedule** (with **Scheduled For**), or **Save as Draft**.
- **Additional Fields → Media URLs** for images or video at public links (several can be separated
  by commas), or **Media Binary Fields** to attach files an earlier node downloaded. **Alt Texts**
  sets image descriptions.
- **Repeat** makes the post recur daily, weekly or monthly.

Run the node once with **Save as Draft** and check the post in Postfalcon's calendar before you
switch the workflow on.

## What Telegram accepts

- Telegram is **free** on Postfalcon: it works on any account, with or without a paid plan.
- A post can carry up to 10 photos, videos or GIFs, sent as one album.
- Posts come from your own bot, so they show your bot's name and picture, not Postfalcon's.

## If something goes wrong

The node returns the post with its status. A post that fails later, at its scheduled time, shows
in red on Postfalcon's calendar with Telegram's error, and you can retry it there. If your
workflow needs to know, Team and Pro plans can send a webhook on every publish or failure.

**"chat not found" or "bot is not a member"**
The bot hasn't been added to the channel, or the channel name is wrong. Add it as an admin and check the @name (private channels need the -100… id).

**Posts stopped after I changed the bot**
Revoking a token in @BotFather breaks the old one. Paste the new token on the Accounts page.

## Templates and other networks

Ready-made workflows you can import are on the [n8n templates page](/guides/n8n-templates). For
the same thing from a chat instead of a workflow, see
[how to post to Telegram from Claude](/guides/post-to-telegram-from-claude). All networks:
[posting to social media from n8n](/guides/post-to-social-media-from-n8n).
