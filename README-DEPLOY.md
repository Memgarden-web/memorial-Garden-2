# Sweet Solace — Memorial Garden Plot (Updated)

The 3D Memorial Plot page and the 3D Memorial Viewing Hall page, now wired
into the whole Sweet Solace family.

## What's new in this update

1. **Host passcode auto-fill & auto-remember** — when a creator arrives from
   the Memorial Wall Dashboard (or any other Sweet Solace space) with
   `?pass=MEM-XXXX` in the link, Host mode unlocks automatically as before.
   The passcode is now **also remembered on this device** (localStorage), so
   the creator auto-unlocks the next time they visit their own Plot or Hall
   without re-typing it. "Exit & Lock Admin" clears it again.

2. **Passcode travels between spaces** — the links from the Plot page to the
   Extension Garden, the Memorial Hall and Pets Paradise (in the "Expand"
   modal), and the link from the Hall page back to the Garden Plot, now
   carry the Host passcode (and the memorial's category) in the URL, so the
   creator stays unlocked across all their spaces — no re-typing anywhere.

3. **Memorial Shop link** — the "Visit the Memorial Shop" step in the Expand
   modal is now an actual link that opens the central Shop with the right
   stock compartment pre-selected for this memorial (Kids for child
   memorials, Pets for pet memorials, Adult for everyone else). Every
   payment there goes through the one HandyPay arrangement and lands in the
   Shop's central accounting.

## Deploy (same as before)

Push / drag-and-drop this folder to your
`sweetsolace-memorial-garden-2` Netlify site. No build command. Publish
directory: `.`

A `netlify.toml` is now included that makes the `netlify/functions` folder
explicit — it changes nothing about how the site deploys.

## Environment variables (unchanged)

| Variable | Required | Notes |
|---|---|---|
| `SUPABASE_URL` | YES | Your Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | YES | Service role key |
| `SITE_ADMIN_PASSCODE` | Recommended | Master passcode (defaults to `SOLACE-ADMIN-2026`) |
| `GARDEN_PASSCODE_SECRET` | Recommended | Same shared secret as the Memorial Wall — keeps MEM-XXXX passcodes private |
| `MAIN_SITE_URL` | Optional | Defaults to `https://sweetsolace-memorial-garden-1.netlify.app` |
