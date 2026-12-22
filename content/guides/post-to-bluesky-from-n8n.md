---
title: "How to Post to Bluesky from n8n"
slug: post-to-bluesky-from-n8n
description: "Schedule Bluesky posts from any n8n workflow with the verified Postfalcon node: connect Bluesky, add the node, and map your text and media. What Bluesky needs and the errors to watch for."
date: 2026-12-21
author: nathan
tags: ["n8n", "Bluesky"]
group: "Post from n8n"
order: 8
heroGradient: ["#1185FE", "#0a4fa0"]
---

The Postfalcon node lets any n8n workflow publish or schedule Bluesky posts with text, links and up to 4 images, with links and hashtags made clickable. A typical use: new blog posts or RSS items become short Bluesky posts with the link.

You don't need a Bluesky developer app or API keys: Postfalcon holds the connection, and n8n
talks to Postfalcon with one token.

## What you need

- **n8n**, Cloud or self-hosted.
- A **Bluesky account**, and an **app password** for it (Bluesky's safe way to let an app post without your real password).
- **A Postfalcon account.** Bluesky is one of the free platforms on Postfalcon, so this works on any account, even without a paid plan.

## Step 1: connect Bluesky to Postfalcon

1. In Bluesky, open **Settings → Privacy and security → App passwords** and create one called "Postfalcon".
2. In Postfalcon, open **Accounts**, find Bluesky, enter your handle (like `you.bsky.social`) and the app password, and click **Connect**.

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

- **Account Names or IDs**: pick your Bluesky account. Pick several accounts to cross-post,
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

## What Bluesky accepts

- Bluesky is **free** on Postfalcon: it works on any account, with or without a paid plan.
- Posts are up to **300 characters**, links included. The composer counts for you.
- Up to 4 images per post. Video isn't supported on Bluesky through Postfalcon yet.
- Links and #hashtags are turned into real clickable links (Bluesky needs these marked up separately, which many tools skip). @mentions stay plain text for now.

## If something goes wrong

The node returns the post with its status. A post that fails later, at its scheduled time, shows
in red on Postfalcon's calendar with Bluesky's error, and you can retry it there. If your
workflow needs to know, Team and Pro plans can send a webhook on every publish or failure.

**"Bluesky login failed"**
The app password was deleted or mistyped. Create a new one in Bluesky and enter it again on the Accounts page. Don't use your main password.

**"Bluesky video posting is not supported yet"**
Attach images instead, or post the video elsewhere and share the link.

## Templates and other networks

Ready-made workflows you can import are on the [n8n templates page](/guides/n8n-templates). For
the same thing from a chat instead of a workflow, see
[how to post to Bluesky from Claude](/guides/post-to-bluesky-from-claude). All networks:
[posting to social media from n8n](/guides/post-to-social-media-from-n8n).
