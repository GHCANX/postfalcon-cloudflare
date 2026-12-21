---
title: "How to Post to Mastodon from n8n"
slug: post-to-mastodon-from-n8n
description: "Schedule Mastodon posts from any n8n workflow with the verified Postfalcon node: connect Mastodon, add the node, and map your text and media. What Mastodon needs and the errors to watch for."
date: 2026-12-21
author: nathan
tags: ["n8n", "Mastodon"]
group: "Post from n8n"
order: 9
heroGradient: ["#6364FF", "#3b3cc4"]
---

The Postfalcon node lets any n8n workflow publish or schedule Mastodon posts on any server, with text and up to 4 images or videos. A typical use: releases, blog posts or RSS items become Mastodon posts.

You don't need a Mastodon developer app or API keys: Postfalcon holds the connection, and n8n
talks to Postfalcon with one token.

## What you need

- **n8n**, Cloud or self-hosted.
- A **Mastodon account** on any server (mastodon.social, fosstodon.org, your own, and so on).
- **A Postfalcon account.** Mastodon is one of the free platforms on Postfalcon, so this works on any account, even without a paid plan.

## Step 1: connect Mastodon to Postfalcon

1. In Postfalcon, open **Accounts**, find Mastodon, type your server's address (for example `mastodon.social`) and click **Connect**.
2. Log in on your server and click **Authorize**.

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

- **Account Names or IDs**: pick your Mastodon account. Pick several accounts to cross-post,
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

## What Mastodon accepts

- Mastodon is **free** on Postfalcon: it works on any account, with or without a paid plan.
- Posts are up to **500 characters** on most servers (some allow more).
- Up to 4 images or videos per post.
- Any server works, because Postfalcon registers itself with your server when you connect.

## If something goes wrong

The node returns the post with its status. A post that fails later, at its scheduled time, shows
in red on Postfalcon's calendar with Mastodon's error, and you can retry it there. If your
workflow needs to know, Team and Pro plans can send a webhook on every publish or failure.

**My server isn't found**
Type just the domain, like `fosstodon.org`, without https:// or your username.

**The post was too long**
Most servers stop at 500 characters. Ask for a shorter version, or check your server's limit.

## Templates and other networks

Ready-made workflows you can import are on the [n8n templates page](/guides/n8n-templates). For
the same thing from a chat instead of a workflow, see
[how to post to Mastodon from Claude](/guides/post-to-mastodon-from-claude). All networks:
[posting to social media from n8n](/guides/post-to-social-media-from-n8n).
