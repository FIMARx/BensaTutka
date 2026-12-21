# Security Policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Report privately via GitHub: <https://github.com/FIMARx/BensaTutka/security/advisories/new>

Include what you found, steps to reproduce, and the potential impact. You will get an acknowledgement as soon as possible, and credit in the fix if you want it.

## Scope

In scope: `bensatutka.fi`, the Supabase Auth/RPC rules (reporting, voting, moderation), account/email verification, and this repository's code.

Out of scope: social engineering, spam or load testing, findings that need a rooted/jailbroken device, and third-party services (Supabase, Cloudflare, OpenStreetMap).

## What is public by design

The Supabase project URL, the **publishable** key, and the Turnstile **site** key are public and shipped to every browser. Data access is protected by Postgres Row Level Security and verified-email checks inside the database functions. Service-role keys and the Turnstile secret are never stored in this repository.
