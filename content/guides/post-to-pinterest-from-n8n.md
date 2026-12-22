---
title: "How to Post to Pinterest from n8n"
slug: post-to-pinterest-from-n8n
description: "Schedule Pinterest posts from any n8n workflow with the verified Postfalcon node: connect Pinterest, add the node, and map your text and media. What Pinterest needs and the errors to watch for."
date: 2026-12-21
author: nathan
tags: ["n8n", "Pinterest"]
group: "Post from n8n"
order: 7
heroGradient: ["#E60023", "#8c0015"]
---

The Postfalcon node lets any n8n workflow publish or schedule Pins with an image, a title from your text, and an optional link, saved to the board you choose. A typical use: each new product, recipe or blog post becomes a Pin linking back to it.

You don't need a Pinterest developer app or API keys: Postfalcon holds the connection, and n8n
talks to Postfalcon with one token.

## What you need

- **n8n**, Cloud or self-hosted.
- A **Pinterest account** with at least one board (Postfalcon creates one if you have none).
- **A Postfalcon account.** Postfalcon plans start at $29 a month with a 7-day free trial, no card needed. Bluesky, Mastodon and Telegram are free on any account.

## Step 1: connect Pinterest to Postfalcon

1. In Postfalcon, open **Accounts** and click **Connect** on Pinterest.
2. Log in with Pinterest and approve.
3. Back on Accounts, choose which **board** new Pins go to. Reconnecting later keeps your choice.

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

- **Account Names or IDs**: pick your Pinterest account. Pick several accounts to cross-post,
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

## What Pinterest accepts

- Every Pin needs an image. There are no text-only Pins, and video Pins aren't supported yet.
- Text is up to 500 characters. A link in the post becomes the Pin's destination link.
- If Pinterest refuses the chosen board (it was deleted, or it's a sandbox leftover), Postfalcon tries your other boards, then creates one, and remembers what worked.

## If something goes wrong

The node returns the post with its status. A post that fails later, at its scheduled time, shows
in red on Postfalcon's calendar with Pinterest's error, and you can retry it there. If your
workflow needs to know, Team and Pro plans can send a webhook on every publish or failure.

**"Pinterest pins need an image attached"**
Add an image, or give Claude/n8n a public link to one. Pinterest is image-first, so a post without one can't be a Pin.

**Pins land on the wrong board**
Change the board on the Accounts page. It applies to every Pin from then on.

## Templates and other networks

Ready-made workflows you can import are on the [n8n templates page](/guides/n8n-templates). For
the same thing from a chat instead of a workflow, see
[how to post to Pinterest from Claude](/guides/post-to-pinterest-from-claude). All networks:
[posting to social media from n8n](/guides/post-to-social-media-from-n8n).
